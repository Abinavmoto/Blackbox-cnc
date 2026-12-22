import { createMemo, createSelector, createSignal, For, Show } from "solid-js";

export type TraceSpan = {
  id: string;
  label: string;
  start: number;
  duration: number;
  failed?: boolean;
};
const decimal = /* @__PURE__ */ new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 2,
});
const number = (value: number) => decimal.format(value);
export function TraceWaterfall(p: {
  label: string;
  spans: readonly TraceSpan[];
  value?: string;
  onChange?: (id: string) => void;
  elapsed?: number;
}) {
  const [choice, setChoice] = createSignal<string>();
  const end = createMemo(() =>
    p.spans.reduce((max, s) => Math.max(max, s.start + s.duration), 0),
  );
  const percent = (n: number) =>
    Math.min(100, Math.max(0, (n / (end() || 1)) * 100)) + "%";
  const selected = createMemo(() => {
    const id = p.value ?? choice();
    return p.spans.find((s) => s.id === id) ?? p.spans[0];
  });
  const isSelected = createSelector(() => selected()?.id);
  const elapsed = () => p.elapsed ?? end();
  const valid = createMemo(() =>
    p.spans.every(
      (s) =>
        s.duration >= 0 &&
        s.start >= 0 &&
        Number.isFinite(s.start + s.duration),
    ),
  );
  return (
    <figure class="op-trace">
      <figcaption>
        <strong>{p.label}</strong>
        <span>{valid() ? number(end()) + " ms" : ""}</span>
      </figcaption>
      <Show
        when={valid() && p.spans.length}
        fallback={
          <span role="status">
            {valid()
              ? "No spans recorded."
              : "Use nonnegative times in milliseconds."}
          </span>
        }
      >
        <div class="op-span-ticks" aria-hidden="true">
          <span>0</span>
          <span>{number(end() / 2)}</span>
          <span>{number(end())}</span>
        </div>
        <For each={p.spans}>
          {(s, i) => {
            const state = createMemo(() =>
              elapsed() < s.start
                ? "waiting"
                : elapsed() < s.start + s.duration
                  ? "running"
                  : s.failed
                    ? "failed"
                    : "done",
            );
            return (
              <button
                type="button"
                class="op-span"
                data-state={state()}
                aria-pressed={isSelected(s.id)}
                aria-description={
                  state() + ", starts at " + number(s.start) + " ms"
                }
                onClick={() => {
                  setChoice(s.id);
                  p.onChange?.(s.id);
                }}
              >
                <span>{s.label}</span>
                <span class="op-span-track" aria-hidden="true">
                  <i
                    style={{
                      left: percent(s.start),
                      width: percent(s.duration),
                      "animation-delay": Math.min(200, 24 * i()) + "ms",
                    }}
                  >
                    <b
                      style={{
                        width: s.duration
                          ? Math.max(
                              0,
                              Math.min(1, (elapsed() - s.start) / s.duration),
                            ) *
                              100 +
                            "%"
                          : "100%",
                      }}
                    />
                  </i>
                </span>
                <span>
                  {s.failed ? "! " : ""}
                  {number(s.duration)} ms
                </span>
              </button>
            );
          }}
        </For>
        <div class="op-trace-note" aria-live="polite">
          {selected().label} · {number(selected().start)} →{" "}
          {number(selected().start + selected().duration)} ms
          {selected().failed ? " · Failed" : ""}
        </div>
      </Show>
    </figure>
  );
}
export type TokenSection = { label: string; tokens: number };
const inks = ["blue", "lilac", "orange", "green", "yellow", "ink"];
export function ContextMeter(p: {
  label: string;
  limit: number;
  sections: readonly TokenSection[];
}) {
  const total = createMemo(() =>
    p.sections.reduce((sum, s) => sum + s.tokens, 0),
  );
  const valid = createMemo(
    () =>
      Number.isSafeInteger(p.limit) &&
      p.limit > 0 &&
      p.sections.every((s) => Number.isSafeInteger(s.tokens) && s.tokens >= 0),
  );
  const remaining = () => p.limit - total();
  return (
    <figure class="op-context">
      <figcaption>
        <strong>{p.label}</strong>
        <Show when={valid()}>
          <span>
            {number(total())} / {number(p.limit)}
          </span>
        </Show>
      </figcaption>
      <Show
        when={valid()}
        fallback={
          <p role="status">Use whole token counts and a positive limit.</p>
        }
      >
        <div class="op-budget" aria-hidden="true">
          <For each={p.sections}>
            {(s, i) => (
              <i
                style={{
                  width: (100 * s.tokens) / Math.max(total(), p.limit) + "%",
                  background: "var(--op-" + inks[i() % inks.length] + ")",
                }}
              />
            )}
          </For>
        </div>
        <dl>
          <For each={p.sections}>
            {(s, i) => (
              <div>
                <dt>
                  <i
                    style={{
                      background: "var(--op-" + inks[i() % inks.length] + ")",
                    }}
                  />
                  {s.label}
                </dt>
                <dd>{number(s.tokens)}</dd>
              </div>
            )}
          </For>
        </dl>
        <div
          class="op-budget-note"
          data-status={remaining() < 0 ? "error" : undefined}
          aria-live="polite"
        >
          {number(Math.abs(remaining()))} tokens{" "}
          {remaining() < 0 ? "over limit" : "remaining"}
        </div>
      </Show>
    </figure>
  );
}

export type EvalRow = {
  id: string;
  label: string;
  scores: readonly (number | null)[];
};
export function EvalMatrix(p: {
  label: string;
  columns: readonly string[];
  rows: readonly EvalRow[];
  value?: { row: string; column: number };
  onChange?: (id: string, column: number) => void;
}) {
  const [choice, setChoice] = createSignal<{ row: string; column: number }>();
  const selected = () => p.value ?? choice();
  const valid = createMemo(() =>
    p.rows.every(
      (row) =>
        row.scores.length === p.columns.length &&
        row.scores.every(
          (s) => s === null || (Number.isFinite(s) && s >= 0 && s <= 1),
        ),
    ),
  );
  const read = (score: number | null) =>
    score === null ? "—" : number(score * 100) + "%";
  function select(row: string, column: number) {
    setChoice({ row, column });
    p.onChange?.(row, column);
  }
  function move(
    e: KeyboardEvent & { currentTarget: HTMLButtonElement },
    r: number,
    c: number,
  ) {
    const step = (
      {
        ArrowLeft: [0, -1],
        ArrowRight: [0, 1],
        ArrowUp: [-1, 0],
        ArrowDown: [1, 0],
      } as Record<string, number[]>
    )[e.key];
    if (!step) return;
    e.preventDefault();
    const y = r + step[0],
      x = c + step[1];
    if (x >= 0 && x < p.columns.length && p.rows[y]) {
      e.currentTarget
        .closest("table")
        ?.rows[y + 1].cells[x + 1].querySelector("button")
        ?.focus();
    }
  }
  return (
    <div class="op-score-wrap" role="region" aria-label={p.label} tabindex="0">
      <Show
        when={valid() && p.rows.length && p.columns.length}
        fallback={
          <p role="status">
            {valid()
              ? "No evaluations yet."
              : "Provide one score from 0 to 1 or null per column."}
          </p>
        }
      >
        <table class="op-scores">
          <caption>{p.label}</caption>
          <thead>
            <tr>
              <th scope="col">Case</th>
              <For each={p.columns}>
                {(name) => <th scope="col">{name}</th>}
              </For>
            </tr>
          </thead>
          <tbody>
            <For each={p.rows}>
              {(row, i) => (
                <tr>
                  <th scope="row">{row.label}</th>
                  <For each={row.scores}>
                    {(score, j) => (
                      <td>
                        <button
                          type="button"
                          class="op-score"
                          data-missing={score === null}
                          style={{
                            "--intensity":
                              Math.round(4 + 17 * (score ?? 0)) + "%",
                          }}
                          aria-pressed={
                            selected()?.row === row.id &&
                            selected()?.column === j()
                          }
                          aria-label={[
                            row.label,
                            p.columns[j()],
                            score === null ? "Not scored" : read(score),
                          ].join(" · ")}
                          onKeyDown={(e) => move(e, i(), j())}
                          onClick={() => select(row.id, j())}
                        >
                          {read(score)}
                        </button>
                      </td>
                    )}
                  </For>
                </tr>
              )}
            </For>
          </tbody>
        </table>
        <Show when={p.rows.some((row) => row.scores.includes(null))}>
          <span class="op-help">— Not scored</span>
        </Show>
      </Show>
    </div>
  );
}
