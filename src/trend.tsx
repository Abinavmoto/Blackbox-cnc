import { createMemo, createUniqueId, For, Show } from "solid-js";
import type { Recording } from "./data-types";

interface TrendProps {
  data: Recording;
  start: number;
  end: number;
  cursor: number;
  pin?: number;
  incident: number;
  hit?: number;
  visible: number[];
  onSeek: (index: number) => void;
}

type Values = Recording["channels"][number]["values"];
const colors = ["cyan", "orange", "violet", "good", "blue", "danger"];
const sign = (n: number) => (n < 0 ? "−" : n > 0 ? "+" : "");
function number(n: number | null) {
  if (n == null || !Number.isFinite(n)) return "—";
  if (n === 0) return "0";
  const short = String(Number(n.toPrecision(7)));
  return Math.abs(n) < 0.0001 || Math.abs(n) >= 1e7 || short.length > 11
    ? n.toExponential(3)
    : short;
}
function offset(ms: number) {
  if (!ms) return "0 s";
  return (
    sign(ms) +
    (Math.abs(ms) < 1000
      ? number(Math.abs(ms)) + " ms"
      : number(Math.abs(ms) / 1000) + " s")
  );
}

// Nearest real sample, including on irregularly spaced recordings.
function nearest(times: number[], start: number, end: number, at: number) {
  let lo = start,
    hi = end;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (times[mid] < at) lo = mid + 1;
    else hi = mid;
  }
  return lo > start && at - times[lo - 1] < times[lo] - at ? lo - 1 : lo;
}

// Keep first, minimum, maximum and last per horizontal bucket in source
// order. Carry a run identifier so downsampling never joins across gaps.
function trace(data: Recording, values: Values, start: number, end: number) {
  const { times, cadence } = data;
  const span = times[end] - times[start];
  const x = (index: number) =>
    span > 0 ? (times[index] - times[start]) / span : 0.5;
  const points: { index: number; run: number }[] = [];
  let low = Infinity,
    high = -Infinity,
    run = 0;
  let bucket = -1;
  let first = -1,
    min = -1,
    max = -1,
    last = -1;
  let firstRun = 0,
    minRun = 0,
    maxRun = 0,
    lastRun = 0;
  function add(index: number, id: number) {
    if (index >= 0 && points.at(-1)?.index !== index)
      points.push({ index, run: id });
  }
  function flush() {
    add(first, firstRun);
    if (min < max) {
      add(min, minRun);
      add(max, maxRun);
    } else {
      add(max, maxRun);
      add(min, minRun);
    }
    add(last, lastRun);
  }
  for (let i = start; i <= end; i++) {
    const v = values[i];
    if (v == null || !Number.isFinite(v)) {
      run++;
      continue;
    }
    if (i > start && cadence > 0 && times[i] - times[i - 1] > 3 * cadence)
      run++;
    low = Math.min(low, v);
    high = Math.max(high, v);
    const col = Math.floor(x(i) * 1200);
    if (col !== bucket) {
      flush();
      bucket = col;
      first = min = max = i;
      firstRun = minRun = maxRun = run;
    }
    if (v < values[min]!) {
      min = i;
      minRun = run;
    }
    if (v > values[max]!) {
      max = i;
      maxRun = run;
    }
    last = i;
    lastRun = run;
  }
  flush();

  function y(v: number) {
    if (high === low) return 50;
    // Preserve the shape even when the full signed range overflows.
    const fraction = Number.isFinite(high - low)
      ? (v - low) / (high - low)
      : (v / 2 - low / 2) / (high / 2 - low / 2);
    return 88 - fraction * 76;
  }
  let stroke = "",
    area = "",
    from = "";
  for (let i = 0; i < points.length; i++) {
    const point = points[i];
    const left = (x(point.index) * 1200).toFixed(3);
    const begins = point.run !== points[i - 1]?.run;
    const ends = point.run !== points[i + 1]?.run;
    const segment =
      (begins ? "M" : "L") + left + " " + y(values[point.index]!).toFixed(2);
    // A single isolated reading still needs a visible dot.
    stroke += segment + (begins && ends ? "h.001" : "");
    if (begins) from = left;
    area += segment + (ends ? "L" + left + " 100H" + from + "Z" : "");
  }
  return { low, high, stroke, area, y };
}

export function Trend(p: TrendProps) {
  let slider!: HTMLDivElement;
  const inView = (i?: number) => i != null && i >= p.start && i <= p.end;
  const begin = () => p.data.times[p.start];
  const span = () => p.data.times[p.end] - begin();
  const relative = (i: number) => p.data.times[i] - p.data.times[p.incident];
  const position = (i: number) =>
    (span() > 0 ? (100 * (p.data.times[i] - begin())) / span() : 50) + "%";
  const delta = (values: Values, unit: string) => {
    const now = values[p.cursor];
    const pinned = p.pin == null ? null : values[p.pin];
    if (now == null || pinned == null) return "Δ —";
    const change = now - pinned;
    return Number.isFinite(change)
      ? "Δ " +
          sign(change) +
          number(Math.abs(change)) +
          (unit === "%" ? " pp" : "")
      : "Δ —";
  };
  const describe = () =>
    [
      p.data.labels[p.cursor],
      offset(relative(p.cursor)) + " from incident",
      ...p.visible.map((i) => {
        const { name, values, unit } = p.data.channels[i];
        return (
          name +
          " " +
          (values[p.cursor] == null
            ? "missing"
            : number(values[p.cursor]) + " " + unit) +
          (p.pin == null ? "" : " " + delta(values, unit))
        );
      }),
    ].join(", ");
  const axis = createMemo(() => {
    const total = span();
    // Use the window origin for extreme zoom far from the incident so
    // adjacent ticks remain distinguishable on a narrow screen.
    const elapsed = Math.abs(relative(p.start)) > 100 * total;
    const base = elapsed ? 0 : relative(p.start);
    const [divisor, unit] =
      total < 2000
        ? ([1, "ms"] as const)
        : total < 600000
          ? ([1000, "s"] as const)
          : total < 36000000
            ? ([60000, "min"] as const)
            : ([3600000, "h"] as const);
    const decimals = Math.max(
      2,
      Math.min(6, Math.ceil(-Math.log10(total / divisor / 4)) + 1),
    );
    const ticks = (total > 0 ? [0, 1, 2, 3, 4] : [2]).map((i) => {
      const value = Number(
        ((base + (i / 4) * total) / divisor).toFixed(decimals),
      );
      return {
        x: i * 25 + "%",
        text: sign(value) + number(Math.abs(value)) + " " + unit,
      };
    });
    return { ticks, elapsed };
  });
  function key(e: KeyboardEvent) {
    const page = Math.max(1, Math.round((p.end - p.start) / 10));
    const targets: Record<string, number> = {
      ArrowLeft: p.cursor - 1,
      ArrowDown: p.cursor - 1,
      ArrowRight: p.cursor + 1,
      ArrowUp: p.cursor + 1,
      PageDown: p.cursor - page,
      PageUp: p.cursor + page,
      Home: p.start,
      End: p.end,
    };
    if (!Object.hasOwn(targets, e.key)) return;
    e.preventDefault();
    p.onSeek(Math.max(p.start, Math.min(p.end, targets[e.key])));
  }
  function seek(e: PointerEvent & { currentTarget: HTMLDivElement }) {
    const wave = e.currentTarget;
    if (!e.isPrimary || !wave.hasPointerCapture(e.pointerId)) return;
    const { left, width } = wave.getBoundingClientRect();
    const target = begin() + span() * ((e.clientX - left) / Math.max(1, width));
    p.onSeek(nearest(p.data.times, p.start, p.end, target));
  }
  return (
    <div class="bt">
      <div class="bt-head">
        <div class="bt-at">
          <time>{p.data.labels[p.cursor]}</time>
          <b>{offset(relative(p.cursor))}</b>
        </div>
        <div class="bt-key">
          <span class="bt-event">Incident</span>
          <Show when={p.pin != null}>
            <span class="bt-reference">Pin</span>
          </Show>
          <Show when={p.hit != null}>
            <span class="bt-hit">Rule hit</span>
          </Show>
        </div>
      </div>
      <div
        class="bt-slider"
        ref={slider}
        role="slider"
        tabIndex={0}
        aria-label="Reading position"
        aria-valuemin={p.start}
        aria-valuemax={p.end}
        aria-valuenow={p.cursor}
        aria-valuetext={describe()}
        onKeyDown={key}
      >
        <For each={p.visible}>
          {(i) => {
            const tag = () => p.data.channels[i];
            const chart = createMemo(() =>
              trace(p.data, tag().values, p.start, p.end),
            );
            const value = () => tag().values[p.cursor];
            const id = createUniqueId();
            return (
              <div
                class="bt-row"
                style={{
                  "--bt-line": "var(--op-" + colors[i % colors.length] + ")",
                }}
              >
                <div class="bt-label">
                  <span
                    class="bt-name"
                    title={tag().name + " · " + tag().header}
                  >
                    {tag().name}
                  </span>
                  <div
                    class="bt-value"
                    title={
                      value() == null
                        ? "Missing reading"
                        : String(value()) + " " + tag().unit
                    }
                  >
                    {number(value())} <small>{tag().unit}</small>
                  </div>
                  <Show when={p.pin != null}>
                    <div class="bt-change">
                      {delta(tag().values, tag().unit)}
                    </div>
                  </Show>
                </div>
                <div
                  class="bt-plot"
                  onPointerDown={(e) => {
                    if (!e.isPrimary || e.button !== 0) return;
                    slider.focus({ preventScroll: true });
                    e.currentTarget.setPointerCapture(e.pointerId);
                    if (e.pointerType !== "touch") seek(e);
                  }}
                  onPointerMove={seek}
                  onPointerUp={seek}
                >
                  <Show
                    when={chart().stroke}
                    fallback={<span class="bt-empty">No readings</span>}
                  >
                    <svg
                      viewBox="0 0 1200 100"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                    >
                      <defs>
                        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
                          <stop stop-color="currentColor" stop-opacity=".18" />
                          <stop
                            offset="1"
                            stop-color="currentColor"
                            stop-opacity="0"
                          />
                        </linearGradient>
                      </defs>
                      <path d={chart().area} fill={"url(#" + id + ")"} />
                      <path
                        d={chart().stroke}
                        stroke="currentColor"
                        fill="none"
                        stroke-width="1.8"
                        stroke-linejoin="round"
                        stroke-linecap="round"
                        vector-effect="non-scaling-stroke"
                      />
                    </svg>
                  </Show>
                  <Show when={inView(p.incident)}>
                    <i
                      class="bt-marker bt-event"
                      style={{ left: position(p.incident) }}
                    />
                  </Show>
                  <Show when={inView(p.pin)}>
                    <i
                      class="bt-marker bt-reference"
                      style={{ left: position(p.pin!) }}
                    />
                  </Show>
                  <Show when={inView(p.hit)}>
                    <i
                      class="bt-marker bt-hit"
                      style={{ left: position(p.hit!) }}
                    />
                  </Show>
                  <Show when={inView(p.cursor)}>
                    <i
                      class="bt-marker bt-cursor"
                      style={{ left: position(p.cursor) }}
                      classList={{
                        "bt-overlap": [p.incident, p.pin, p.hit].includes(
                          p.cursor,
                        ),
                      }}
                    >
                      <Show when={value() != null}>
                        <i style={{ top: chart().y(value()!) + "%" }} />
                      </Show>
                    </i>
                  </Show>
                </div>
                <div class="bt-scale">
                  <Show when={chart().stroke}>
                    <span
                      title={String(chart().high)}
                      classList={{ "bt-long": number(chart().high).length > 9 }}
                    >
                      {number(chart().high)}
                    </span>
                    <Show when={chart().low !== chart().high}>
                      <span
                        title={String(chart().low)}
                        classList={{
                          "bt-long": number(chart().low).length > 9,
                        }}
                      >
                        {number(chart().low)}
                      </span>
                    </Show>
                  </Show>
                </div>
              </div>
            );
          }}
        </For>
      </div>
      <div class="bt-axis" aria-hidden="true">
        <div class="bt-label">
          {axis().elapsed ? "From start" : "From incident"}
        </div>
        <div class="bt-ruler">
          <For each={axis().ticks}>
            {(tick) => <span style={{ left: tick.x }}>{tick.text}</span>}
          </For>
        </div>
      </div>
    </div>
  );
}
