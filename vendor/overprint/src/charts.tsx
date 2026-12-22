import { ChartData, chartNumber } from "./chart-data.js";
import { bindRange } from "./chart-range.js";
import { createMemo, createSelector, createSignal, For, Show } from "solid-js";
import { stacks, type StackSample } from "./composition.js";
import { Table, Sparkline } from "./core.js";
export type { StackSample };

const percent = /* @__PURE__ */ new Intl.NumberFormat("en-US", {
  style: "percent",
  maximumFractionDigits: 1,
});
const read = (value: number | null) =>
  value === null ? "Missing" : chartNumber.format(value);
const inks = ["blue", "orange", "green", "lilac", "yellow"];
const colour = (i: number) => "var(--op-" + inks[i % inks.length] + ")";

export function StackedChart(p: {
  label: string;
  unit: string;
  series: readonly string[];
  points: readonly StackSample[];
  mode?: "count" | "share";
  value?: number;
  onChange?: (index: number) => void;
}) {
  const share = () => p.mode === "share";
  const data = createMemo(() => stacks(p.series, p.points, share()));
  const rows = () => data()?.rows ?? [];
  const last = () => rows().length - 1;
  const [cursor, move] = createSignal<number>();
  const [solo, highlight] = createSignal<string>();
  const index = () =>
    Math.max(0, Math.min(last(), Math.round(p.value ?? cursor() ?? last())));
  const isSelected = createSelector(index);
  function pick(i: number) {
    if (i === index()) return;
    move(i);
    p.onChange?.(i);
  }
  const active = () => rows()[index()];
  const step = () => 100 / Math.max(1, rows().length);
  const scale = () => (share() ? "100%" : read(data()?.max ?? 0));
  const emphasis = createMemo(() => p.series.indexOf(solo() ?? ""));
  const amount = (i: number) => {
    const row = active();
    if (!row) return "";
    const n = row.values[i];
    return share()
      ? row.total && n !== null
        ? percent.format(n / row.total)
        : "—"
      : read(n);
  };
  const description = () =>
    active()
      ? [
          active().label,
          read(active().total) + " " + p.unit,
          ...p.series.map((s, i) => s + " " + amount(i)),
        ].join(", ")
      : "";
  return (
    <figure class="op-chart op-composition">
      <figcaption>
        <strong>{p.label}</strong>
        <Show when={active()}>
          {(row) => (
            <span class="op-reading">
              {row().label} · {read(row().total)} {p.unit}
            </span>
          )}
        </Show>
      </figcaption>
      <Show
        when={data() && rows().length}
        fallback={
          <p>
            {data()
              ? "No samples yet."
              : "Check series names, counts and missing values."}
          </p>
        }
      >
        <div class="op-series" role="group" aria-label={p.label + " series"}>
          <For each={p.series}>
            {(name, i) => (
              <button
                type="button"
                aria-pressed={solo() === name}
                aria-label={name + " " + amount(i()) + " · Highlight series"}
                onClick={() => highlight(solo() === name ? undefined : name)}
              >
                <i aria-hidden="true" style={{ background: colour(i()) }} />
                {name} <b>{amount(i())}</b>
              </button>
            )}
          </For>
        </div>
        <div class="op-plot">
          <div class="op-scale" aria-hidden="true">
            <span>{scale()}</span>
            <span>0</span>
          </div>
          <div class="op-graph">
            <svg aria-hidden="true" width="100%">
              <For each={[0, 25, 50, 75, 100]}>
                {(y) => (
                  <line
                    x1="0"
                    x2="100%"
                    y1={y + "%"}
                    y2={y + "%"}
                    stroke="var(--op-edge)"
                    stroke-dasharray={y === 100 ? undefined : "2 4"}
                  />
                )}
              </For>
              <For each={rows()}>
                {(r, i) => {
                  const x = () => step() * (i() + 0.09) + "%";
                  const w = () => step() * 0.82 + "%";
                  return (
                    <g>
                      <Show when={isSelected(i())}>
                        <rect
                          x={i() * step() + "%"}
                          width={step() + "%"}
                          height="100%"
                          fill="var(--op-highlight)"
                        />
                      </Show>
                      <Show when={r.total === null}>
                        <line
                          x1={x()}
                          y1="92%"
                          x2={(i() + 0.91) * step() + "%"}
                          y2="84%"
                          stroke="var(--op-muted)"
                        />
                      </Show>
                      <For each={r.segments}>
                        {(s, j) => (
                          <Show when={s.height > 0}>
                            <rect
                              x={x()}
                              width={w()}
                              y={(1 - s.bottom - s.height) * 100 + "%"}
                              height={s.height * 100 + "%"}
                              fill={colour(j())}
                              stroke="var(--op-panel)"
                              stroke-width=".8"
                              opacity={
                                emphasis() >= 0 && emphasis() !== j() ? 0.24 : 1
                              }
                            />
                          </Show>
                        )}
                      </For>
                    </g>
                  );
                }}
              </For>
              <line
                x1={(index() + 0.5) * step() + "%"}
                x2={(index() + 0.5) * step() + "%"}
                y1="0"
                y2="100%"
                stroke="var(--op-ink)"
                stroke-width="1.5"
                stroke-dasharray="3 3"
              />
            </svg>
            <Show when={last() > 0}>
              <input
                type="range"
                min="0"
                ref={(el) => bindRange(el, last, index)}
                aria-label={p.label + " sample"}
                aria-valuetext={description()}
                onInput={(e) => pick(e.currentTarget.valueAsNumber)}
                onPointerMove={(e) => {
                  if (e.pointerType !== "mouse" || e.buttons) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  pick(
                    Math.max(
                      0,
                      Math.min(
                        last(),
                        Math.floor(
                          ((e.clientX - rect.left) / rect.width) *
                            rows().length,
                        ),
                      ),
                    ),
                  );
                }}
              />
            </Show>
            <div class="op-ticks" aria-hidden="true">
              <span>{rows()[0]?.label}</span>
              <Show when={last() > 4}>
                <span
                  style={{
                    "--tick": (Math.floor(last() / 2) + 0.5) * step() + "%",
                  }}
                >
                  {rows()[Math.floor(last() / 2)]?.label}
                </span>
              </Show>
              <Show when={last() > 0}>
                <span>{rows()[last()]?.label}</span>
              </Show>
            </div>
          </div>
        </div>
        <ChartData unit={p.unit}>
          <Table
            caption={p.label}
            rowHeaders
            numericColumns={Array.from(
              { length: p.series.length + 1 },
              (_, i) => i + 1,
            )}
            columns={["Sample", ...p.series, "Total"]}
            rows={rows().map((r) => [
              r.label,
              ...r.values.map(read),
              read(r.total),
            ])}
          />
        </ChartData>
      </Show>
    </figure>
  );
}
export type RankItem = {
  label: string;
  value: number;
  previous?: number;
  history?: number[];
};
export function RankedBars(p: {
  label: string;
  unit: string;
  items: readonly RankItem[];
}) {
  const sorted = createMemo(() =>
    p.items
      .map((item, source) => ({ ...item, source }))
      .sort((a, b) => b.value - a.value),
  );
  const peak = createMemo(() =>
    p.items.reduce((n, v) => Math.max(n, v.value, v.previous ?? 0), 0),
  );
  const valid = () =>
    p.items.every((r) =>
      [r.value, r.previous ?? 0, ...(r.history ?? [])].every(
        (v) => Number.isFinite(v) && v >= 0,
      ),
    );
  const span = (v: number) => (peak() ? (v / peak()) * 100 : 0) + "%";
  return (
    <figure class="op-chart op-ranks">
      <figcaption>
        <strong>{p.label}</strong>
        <span class="op-meta">{p.unit}</span>
      </figcaption>
      <Show when={valid()} fallback={<p>Supply nonnegative counts.</p>}>
        <ol>
          <For each={sorted()} fallback={<li>No counts yet.</li>}>
            {(item, i) => (
              <li>
                <span class="op-meta">{String(i() + 1).padStart(2, "0")}</span>
                <span>{item.label}</span>
                <Show when={item.history?.length}>
                  <Sparkline
                    label={
                      item.label +
                      " trend, " +
                      item.history!.map(read).join(", ")
                    }
                    values={item.history!}
                  />
                </Show>
                <strong>{read(item.value)}</strong>
                <div aria-hidden="true" class="op-track">
                  <b
                    style={{
                      width: span(item.value),
                      background: colour(item.source),
                    }}
                  />
                  <Show when={item.previous !== undefined}>
                    <i style={{ left: span(item.previous!) }} />
                  </Show>
                </div>
                <Show when={item.previous !== undefined}>
                  <small>Previous {read(item.previous!)}</small>
                </Show>
              </li>
            )}
          </For>
        </ol>
      </Show>
    </figure>
  );
}
export type Interval = {
  label: string;
  low: number;
  median: number;
  high: number;
};
export function RangePlot(p: {
  label: string;
  unit: string;
  items: readonly Interval[];
}) {
  const bounds = createMemo(() => {
    if (!p.items.length) return;
    let min = Infinity,
      max = -Infinity;
    for (const { low, median, high } of p.items) {
      if (
        ![low, median, high].every(Number.isFinite) ||
        low > median ||
        median > high
      )
        return;
      min = Math.min(min, low);
      max = Math.max(max, high);
    }
    if (!Number.isFinite(max - min)) return;
    return { min, max };
  });
  const position = (v: number) => {
    const { min, max } = bounds()!;
    return min === max ? 50 : ((v - min) / (max - min)) * 100;
  };
  return (
    <figure class="op-chart op-range">
      <figcaption>
        <strong>{p.label}</strong>
        <span class="op-meta">{p.unit}</span>
      </figcaption>
      <Show
        when={bounds()}
        fallback={
          <p>
            {p.items.length
              ? "Check each low, median and high value."
              : "No ranges yet."}
          </p>
        }
      >
        <div class="op-reading">Low · Median · High</div>
        <For each={p.items}>
          {(item, i) => (
            <div class="op-interval">
              <span>{item.label}</span>
              <span>
                {read(item.low)} · <b>{read(item.median)}</b> ·{" "}
                {read(item.high)}
              </span>
              <div class="op-track" aria-hidden="true">
                <b
                  style={{
                    background: colour(i()),
                    "margin-left": position(item.low) + "%",
                    width: position(item.high) - position(item.low) + "%",
                  }}
                />
                <i style={{ left: position(item.median) + "%" }} />
              </div>
            </div>
          )}
        </For>
      </Show>
    </figure>
  );
}
