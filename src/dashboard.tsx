import {
  batch,
  createEffect,
  createMemo,
  createSignal,
  For,
  onCleanup,
  Show,
  untrack,
} from "solid-js";
import type { Session } from "./data-types";
import { Button, Icon } from "../vendor/overprint/src/core";
import { investigate, makeReport, testRule, type Rule } from "./investigate";
import { duration, saveFile } from "./sources";
import { Trend } from "./trend";

const windows = [
  [0, "Full recording"],
  [10, "10 s before"],
  [30, "30 s before"],
  [60, "1 min before"],
  [300, "5 min before"],
  [900, "15 min before"],
  [3600, "1 h before"],
  [28800, "8 h before"],
] as const;
const fmt = (n: number | null) =>
  n === null ? "—" : String(Number(n.toPrecision(7)));
function firstAt(times: number[], at: number) {
  let left = 0,
    right = times.length;
  while (left < right) {
    const mid = (left + right) >>> 1;
    if (times[mid] < at) left = mid + 1;
    else right = mid;
  }
  return left;
}
export function Dashboard(p: {
  session: Session;
  active: boolean;
  dirty: (value: boolean) => void;
}) {
  const r = p.session.recording;
  const { times, labels, events, channels, quality: q } = r;
  const last = times.length - 1;
  const all = channels.map((_, i) => i);
  const first = events.at(-1)?.index ?? last;
  const [cursor, move] = createSignal(first);
  const [incident, at] = createSignal(first);
  const [choice, select] = createSignal(events.length ? events.length - 1 : -1);
  const [filter, search] = createSignal("");
  const [period, span] = createSignal(0);
  const [custom, from] = createSignal(0);
  const [visible, show] = createSignal(all);
  const [pin, reference] = createSignal<number>();
  const [playing, play] = createSignal(false);
  const [speed, rate] = createSignal(1);
  const [signal, channel] = createSignal(0);
  const [op, compare] = createSignal<Rule["op"]>("<");
  const [threshold, setLimit] = createSignal("");
  const [count, repeat] = createSignal("3");
  const [review, toggle] = createSignal(false);
  const [notes, write] = createSignal("");
  const start = createMemo(() =>
    period() < 0
      ? custom()
      : period()
        ? firstAt(times, times[incident()] - 1000 * period())
        : 0,
  );
  const end = createMemo(() => (period() ? incident() : last));
  const analysis = createMemo(() => investigate(r, start(), incident()));
  const rule = createMemo<Rule | undefined>(() => {
    const n = Number(count()),
      v = Number(threshold());
    if (
      !threshold().trim() ||
      !Number.isFinite(v) ||
      !(n > 0 && Number.isInteger(n))
    )
      return;
    return { channel: signal(), op: op(), count: n, threshold: v };
  });
  const match = createMemo(() =>
    rule() ? testRule(r, start(), incident(), rule()!) : null,
  );
  const report = () => makeReport(r, analysis(), notes(), rule());
  const eventOptions = createMemo(() => {
    const query = filter().trim().toLowerCase(),
      result: number[] = [];
    for (let i = events.length - 1; i >= 0 && result.length < 100; i--) {
      const e = events[i];
      if (
        !query ||
        (e.text + " " + labels[e.index]).toLowerCase().includes(query)
      )
        result.push(i);
    }
    if (choice() >= 0 && !result.includes(choice())) result.unshift(choice());
    return result;
  });
  const when = (ms: number) => (ms ? duration(ms) + " before" : "At incident");
  const qualityLabel = () =>
    [
      q.skipped + " rows skipped",
      q.duplicates + " merged",
      q.missing + " missing values",
      ...(q.reordered ? ["sorted by time"] : []),
    ].join(" · ");
  function seek(i: number) {
    play(false);
    move(i);
  }
  function setIncident(i: number, id: number) {
    batch(() => {
      seek(i);
      at(i);
      select(id);
      reference(undefined);
      if (period() < 0) span(0);
    });
  }
  function windowSize(n: number) {
    batch(() => {
      play(false);
      if (n < 0) from(cursor());
      span(n);
      reference(undefined);
      move(incident());
    });
  }
  function focus(i: number, c: number) {
    seek(i);
    if (!visible().includes(c)) show([...visible(), c].sort((a, b) => a - b));
    const target = document.querySelector<HTMLElement>(".bt-slider");
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "nearest" });
  }
  function toggleSignal(i: number) {
    show(
      visible().includes(i)
        ? visible().filter((j) => j !== i)
        : [...visible(), i].sort((a, b) => a - b),
    );
  }
  createEffect(() => {
    if (!p.active) play(false);
  });
  // Replay according to elapsed time. Never interpolate values across a dropout.
  createEffect(() => {
    if (!playing()) return;
    const speedNow = speed(),
      stop = end(),
      origin = performance.now();
    let index = untrack(cursor);
    if (index >= stop) {
      index = start();
      move(index);
    }
    const originMs = times[index];
    let frame: number;
    function tick(now: number) {
      const target = originMs + (now - origin) * speedNow;
      while (index < stop && times[index + 1] <= target) index++;
      move(index);
      if (index >= stop) play(false);
      else frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    onCleanup(() => cancelAnimationFrame(frame));
  });
  const save = () => {
    saveFile("blackbox-incident.txt", report());
  };
  return (
    <div class="bb-step bx-dash">
      <div class="bx-heading">
        <div>
          <div class="op-meta">Incident review · {r.source}</div>
          <h1 tabindex="-1">{r.machine}</h1>
          <p class="bx-muted">
            {times.length.toLocaleString()} readings · {channels.length} signals
            · {duration(times[last] - times[0])} recorded ·{" "}
            {duration(r.cadence)} median interval
          </p>
        </div>
        <div class="bx-target">
          <Show when={events.length > 100}>
            <label class="op-field">
              Find an event
              <input
                class="op-input"
                type="search"
                placeholder="Latest 100 matches"
                value={filter()}
                onInput={(e) => search(e.currentTarget.value)}
              />
            </label>
          </Show>
          <label class="op-field">
            Incident
            <select
              class="op-input"
              aria-label="Incident"
              onChange={(e) => {
                const i = +e.currentTarget.value;
                setIncident(i < 0 ? last : events[i].index, i);
              }}
            >
              <Show when={choice() === -2}>
                <option value="-2" selected>
                  Marked · {labels[incident()]}
                </option>
              </Show>
              <For each={eventOptions()}>
                {(i) => (
                  <option selected={choice() === i} value={i}>
                    {events[i].text} · {labels[events[i].index]}
                  </option>
                )}
              </For>
              <option value="-1" selected={choice() === -1}>
                End of recording · {labels[last]}
              </option>
            </select>
          </label>
          <label class="op-field">
            Window
            <select
              class="op-input"
              aria-label="Window"
              onChange={(e) => windowSize(+e.currentTarget.value)}
            >
              <Show when={period() < 0}>
                <option value="-1" selected>
                  Custom start
                </option>
              </Show>
              <For each={windows}>
                {(v) => (
                  <option selected={period() === v[0]} value={v[0]}>
                    {v[1]}
                  </option>
                )}
              </For>
            </select>
          </label>
        </div>
      </div>
      <Show when={choice() === -1}>
        <div class="bx-info">
          Using the last reading as a reference. Move the cursor to a breakdown
          and choose <b>Mark incident</b>.
        </div>
      </Show>
      <details class="bx-quality">
        <summary>Import checks · {qualityLabel()}</summary>
        <p>
          {labels[0]} → {labels[last]}
        </p>
        <For each={q.warnings}>{(w) => <p>{w}</p>}</For>
        <p>
          Check the units and timestamps before interpreting a shift. A gap
          longer than three median intervals breaks a run.
        </p>
      </details>
      <div class="bx-work">
        <section class="op-panel bx-traces">
          <div class="bx-row">
            <h2>Signal replay</h2>
            <div class="op-row">
              <Button
                disabled={start() === end()}
                tone="primary"
                onClick={() => play(!playing())}
              >
                <Icon name={playing() ? "pause" : "play"} />
                {playing() ? "Pause" : "Play"}
              </Button>
              <select
                class="op-input"
                aria-label="Playback speed"
                onChange={(e) => rate(+e.currentTarget.value)}
              >
                <For each={[1, 5, 30, 120, 600]}>
                  {(v) => <option value={v}>{v}×</option>}
                </For>
              </select>
              <Button
                aria-pressed={pin() !== undefined}
                onClick={() =>
                  reference(pin() === undefined ? cursor() : undefined)
                }
              >
                {pin() === undefined ? "Pin reading" : "Clear pin"}
              </Button>
            </div>
          </div>
          <Trend
            data={r}
            start={start()}
            end={end()}
            cursor={cursor()}
            pin={pin()}
            incident={incident()}
            hit={match() ?? undefined}
            visible={visible()}
            onSeek={seek}
          />
          <div class="bx-row bx-seek">
            <label class="op-field">
              Reading
              <input
                class="op-input"
                type="number"
                aria-label="Go to reading"
                min={start() + 1}
                max={end() + 1}
                value={cursor() + 1}
                onChange={(e) => {
                  const n = e.currentTarget.valueAsNumber;
                  if (Number.isInteger(n) && n > start() && n <= end() + 1)
                    seek(n - 1);
                  e.currentTarget.value = String(cursor() + 1);
                }}
              />
            </label>
            <div class="op-row">
              <Button
                disabled={cursor() >= incident()}
                onClick={() => windowSize(-1)}
              >
                Start here
              </Button>
              <Button onClick={() => setIncident(cursor(), -2)}>
                Mark incident
              </Button>
            </div>
          </div>
          <details>
            <summary>
              Visible signals · {visible().length} / {channels.length}
            </summary>
            <div class="bx-checks">
              <For each={channels}>
                {(c, i) => (
                  <label>
                    <input
                      type="checkbox"
                      checked={visible().includes(i())}
                      disabled={visible().length === 1 && visible()[0] === i()}
                      onChange={() => toggleSignal(i())}
                    />
                    {c.name}
                  </label>
                )}
              </For>
            </div>
            <p class="bx-muted">
              All mapped tags are included in the analysis and report.
            </p>
          </details>
        </section>
        <aside class="op-panel bx-insights">
          <div class="op-meta">Through the incident</div>
          <h2>What changed first?</h2>
          <p class="bx-muted">
            {incident() - start() + 1} readings · {analysis().gaps.length} time
            gaps
          </p>
          <div class="bx-changes">
            <For
              each={analysis().changes}
              fallback={
                <p>
                  {incident() - start() < 7
                    ? "Need at least 8 readings to check for a shift. Try a longer window."
                    : "No sustained change identified. Check coverage and the starting baseline below."}
                </p>
              }
            >
              {(c) => (
                <button
                  class="bx-change"
                  onClick={() => focus(c.index, c.channel)}
                >
                  <span class="op-meta">
                    {when(c.leadMs)} <Icon name="arrow" />
                  </span>
                  <strong>{channels[c.channel].name}</strong>
                  <span>
                    {fmt(c.baseline)} → {fmt(c.value)}{" "}
                    {channels[c.channel].unit}
                  </span>
                  <small>
                    Confirmed{" "}
                    {when(times[incident()] - times[c.confirmed]).toLowerCase()}
                  </small>
                </button>
              )}
            </For>
          </div>
          <details>
            <summary>How this works</summary>
            <p>
              The reference uses the opening 20% of the selected time up to the
              incident, with at least five readings. The band is the larger of
              2% of the absolute median or four times the scaled median absolute
              deviation.
            </p>
            <p>
              Three consecutive readings beyond the same edge confirm a shift.
              Select one to jump to its first reading. Missing data and time
              gaps reset the count.
            </p>
          </details>
          <p class="bx-muted">
            A shift can be a normal cycle change. Timing alone can’t establish
            the cause.
          </p>
        </aside>
      </div>
      <section class="op-panel bx-stack">
        <div class="bx-row">
          <h2>Test a warning rule</h2>
          <Show when={threshold()}>
            <Button tone="quiet" onClick={() => setLimit("")}>
              Clear rule
            </Button>
          </Show>
        </div>
        <div class="bx-rule">
          <label class="op-field">
            Signal
            <select
              class="op-input"
              aria-label="Rule signal"
              onChange={(e) => {
                channel(+e.currentTarget.value);
                setLimit("");
              }}
            >
              <For each={channels}>
                {(c, i) => <option value={i()}>{c.name}</option>}
              </For>
            </select>
          </label>
          <label class="op-field">
            Condition
            <select
              class="op-input"
              onChange={(e) => compare(e.currentTarget.value as Rule["op"])}
            >
              <For each={["<", ">", "<=", ">="]}>
                {(v, i) => (
                  <option value={v}>
                    {["Below", "Above", "At or below", "At or above"][i()]}
                  </option>
                )}
              </For>
            </select>
          </label>
          <label class="op-field">
            Threshold {channels[signal()].unit}
            <input
              class="op-input"
              type="number"
              aria-label="Threshold"
              placeholder="Enter a value"
              step="any"
              value={threshold()}
              onInput={(e) => setLimit(e.currentTarget.value)}
            />
          </label>
          <label class="op-field">
            Consecutive readings
            <input
              type="number"
              class="op-input"
              min="1"
              step="1"
              value={count()}
              onInput={(e) => repeat(e.currentTarget.value)}
            />
          </label>
        </div>
        <div aria-live="polite" class="bx-row bx-muted">
          <Show
            when={rule()}
            fallback={
              <span>
                {threshold()
                  ? "Enter a positive whole number of readings."
                  : "Test a threshold against the readings up to the incident. Gaps reset the count."}
              </span>
            }
          >
            <Show
              when={match() !== null}
              fallback={<span>No match in the selected window.</span>}
            >
              <strong>
                First confirmed · {when(times[incident()] - times[match()!])} ·{" "}
                {labels[match()!]}
              </strong>
              <Button onClick={() => focus(match()!, signal())}>
                Jump to match <Icon name="arrow" />
              </Button>
            </Show>
          </Show>
        </div>
      </section>
      <section class="op-panel bx-stack">
        <div class="bx-row">
          <h2>Signal summary</h2>
          <span class="bx-muted">
            {labels[start()]} → {labels[incident()]}
          </span>
        </div>
        <div class="bx-scroll" tabindex="0" aria-label="Signal statistics">
          <table>
            <thead>
              <tr>
                <For
                  each={[
                    "Signal",
                    "Min",
                    "Mean",
                    "Max",
                    "At incident",
                    "Missing",
                    "Baseline ± band",
                    "Review",
                  ]}
                >
                  {(h) => <th>{h}</th>}
                </For>
              </tr>
            </thead>
            <tbody>
              <For each={analysis().stats}>
                {(s) => (
                  <tr>
                    <td>
                      <strong>
                        {channels[s.channel].name} {channels[s.channel].unit}
                      </strong>
                      <small>{channels[s.channel].header}</small>
                    </td>
                    <td>{fmt(s.min)}</td>
                    <td>{fmt(s.mean)}</td>
                    <td>{fmt(s.max)}</td>
                    <td>{fmt(channels[s.channel].values[incident()])}</td>
                    <td>{s.missing}</td>
                    <td>
                      {s.baseline === null
                        ? "—"
                        : fmt(s.baseline) + " ± " + fmt(s.tolerance)}
                    </td>
                    <td>{s.reason || "Sustained shift"}</td>
                  </tr>
                )}
              </For>
            </tbody>
          </table>
        </div>
      </section>
      <section class="op-panel bx-stack">
        <h2>Incident report</h2>
        <label class="op-field">
          Notes for this recording
          <textarea
            class="op-input"
            rows="3"
            maxlength="8000"
            spellcheck={false}
            placeholder="What did the operator see? What needs checking next?"
            value={notes()}
            onInput={(e) => {
              write(e.currentTarget.value);
              p.dirty(!!notes().trim());
            }}
          />
        </label>
        <p class="bx-muted">
          Download the selected window’s findings, tag settings, events, rule
          and notes. Your notes stay with this recording until you close it or
          reload the page.
        </p>
        <div class="op-row">
          <Button aria-expanded={review()} onClick={() => toggle(!review())}>
            {review() ? "Hide report" : "Review report"}
          </Button>
          <Button tone="primary" onClick={save}>
            <Icon name="download" />
            Download report
          </Button>
        </div>
        <Show when={review()}>
          <pre class="bx-report">{report()}</pre>
        </Show>
      </section>
    </div>
  );
}
