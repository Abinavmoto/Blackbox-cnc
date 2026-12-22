import { ChartData, chartNumber } from "./chart-data.js";
import { bindRange } from "./chart-range.js";
import {
  children,
  createEffect,
  createMemo,
  createSelector,
  createSignal,
  createUniqueId,
  For,
  Show,
  onCleanup,
  splitProps,
  type JSX,
} from "solid-js";
type Children = { children: JSX.Element };
type Status = "neutral" | "success" | "error" | "pending";
type Option = { label: string; value: string };
export type Theme =
  "overprint-pop" | "overprint-mono" | "overprint-night" | "overprint-ink";
export type Density = "compact" | "comfortable" | "editorial";
export function Surface(
  p: Children & {
    theme?: Theme;
    finish?: "paper" | "flat";
    motion?: "system" | "reduce";
    density?: Density;
  },
) {
  return (
    <div
      class="op"
      data-theme={p.theme}
      data-finish={p.finish}
      data-motion={p.motion}
      data-density={p.density}
    >
      {p.children}
    </div>
  );
}
export function Stack(p: Children) {
  return <div class="op-stack">{p.children}</div>;
}
export function Row(p: Children) {
  return <div class="op-row">{p.children}</div>;
}
export function Grid(p: Children) {
  return <div class="op-grid">{p.children}</div>;
}
export function Panel(p: Children) {
  return <div class="op-panel">{p.children}</div>;
}
const paths = {
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  printer: "M6 8V3h12v5M6 17H3V8h18v9h-3M6 13h12v8H6zM17 10h1",
  pulse: "M2 12h5l3-9 4 18 3-9h5",
  flow: "M2 9h6v6H2zM16 3h6v6h-6zM16 15h6v6h-6zM8 12h4M16 6h-4v12h4",
  conversation: "M3 4h18v13H9l-6 4zM7 9h10M7 13h6",
  layers: "M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5",
  blocks:
    "M3 4h7v7H3zM14 7l4-4 4 4-4 4zM3 15h7v6H3zM21 18a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0Z",
  swatches:
    "M3 3h7v15a3.5 3.5 0 0 1-7 0zM10 11l7-7 4 4-11 11M6 21h15v-6h-6M6 18h1",
  book: "M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4q-6-1-10 2v15",
  sidebar: "M2 4h20v16H2zM9 4v16",
  arrow: "M4 12h16m-7-7 7 7-7 7",
  up: "M5 19 19 5M6 5h13v13",
  close: "M5 5l14 14M19 5 5 19",
  plus: "M12 4v16M4 12h16",
  minus: "M4 12h16",
  search: "M17 10a7 7 0 1 0-14 0 7 7 0 1 0 14 0Zm-2 5 6 6",
  check: "m4 12 5 5L20 6",
  heart: "M12 21 3 12C-3 4 7 0 12 7c5-7 15-3 9 5Z",
  calendar: "M3 5h18v16H3zM7 3v4m10-4v4M3 10h18",
  clock: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 3",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
  bell: "M5 10a7 7 0 0 1 14 0v4l2 3H3l2-3zM10 20a2.3 2.3 0 0 0 4 0",
  menu: "M3 6h18M3 12h18M3 18h18",
  play: "M6 3v18l15-9Z",
  pause: "M8 4v16m8-16v16",
  copy: "M8 8h13v13H8zM4 16H3V3h13v1",
  back: "M20 12H4m7 7-7-7 7-7",
};
export function Icon(p: { name: keyof typeof paths; size?: number }) {
  return (
    <svg
      class="op-icon"
      aria-hidden="true"
      width={p.size ?? 18}
      height={p.size ?? 18}
      viewBox="0 0 24 24"
      stroke="currentColor"
      fill="none"
      stroke-width="1.8"
      stroke-linejoin="round"
      stroke-linecap="round"
    >
      <path d={paths[p.name]} />
    </svg>
  );
}
export function Button(
  props: JSX.ButtonHTMLAttributes<HTMLButtonElement> & {
    tone?: "primary" | "quiet" | "outline";
    pending?: boolean;
  },
) {
  const [p, rest] = splitProps(props, [
    "tone",
    "pending",
    "children",
    "class",
    "disabled",
    "type",
  ]);
  return (
    <button
      {...rest}
      type={p.type ?? "button"}
      class={"op-button " + (p.class ?? "")}
      disabled={p.disabled || p.pending}
      aria-busy={p.pending}
      data-tone={p.tone}
    >
      {p.children}
    </button>
  );
}
type Label = { label: string; help?: string; error?: string };
function Field(
  p: Label & { control: (id: string, help: string) => JSX.Element },
) {
  const id = createUniqueId();
  return (
    <div class="op-field">
      <label for={id}>{p.label}</label>
      {p.control(id, id + "-help")}
      <span
        id={id + "-help"}
        class={p.error ? "op-error" : "op-help"}
        aria-live="polite"
        aria-atomic="true"
      >
        {p.error || p.help}
      </span>
    </div>
  );
}
export function Input(
  props: Label &
    Omit<JSX.InputHTMLAttributes<HTMLInputElement>, "id" | "class">,
) {
  const [p, rest] = splitProps(props, ["label", "help", "error"]);
  return (
    <Field
      {...p}
      control={(id, desc) => (
        <input
          {...rest}
          id={id}
          class="op-input"
          aria-invalid={!!p.error}
          aria-describedby={[desc, rest["aria-describedby"]]
            .filter(Boolean)
            .join(" ")}
        />
      )}
    />
  );
}
export function Select(
  p: Label & {
    value: string;
    options: Option[];
    onChange: (key: string) => void;
    disabled?: boolean;
  },
) {
  return (
    <Field
      {...p}
      control={(id, desc) => (
        <select
          class="op-input"
          id={id}
          aria-invalid={!!p.error}
          aria-describedby={desc}
          disabled={p.disabled}
          onChange={(e) => p.onChange(e.currentTarget.value)}
        >
          <For each={p.options}>
            {(o) => (
              <option value={o.value} selected={p.value === o.value}>
                {o.label}
              </option>
            )}
          </For>
        </select>
      )}
    />
  );
}
type Toggle = {
  checked: boolean;
  label: string;
  onChange: (v: boolean) => void;
  disabled?: boolean;
};
export function Checkbox(p: Toggle & { switch?: boolean }) {
  return (
    <label class="op-check">
      <input
        type="checkbox"
        role={p.switch ? "switch" : undefined}
        disabled={p.disabled}
        checked={p.checked}
        onChange={(e) => {
          const input = e.currentTarget;
          p.onChange(input.checked);
          // Permission prompts can reject or defer a change without touching the signal.
          input.checked = p.checked;
        }}
      />
      {p.label}
    </label>
  );
}
export function Switch(p: Toggle) {
  return <Checkbox {...p} switch />;
}
export function Badge(p: Children & { status?: Status }) {
  return (
    <span class="op-badge" data-status={p.status}>
      {p.children}
    </span>
  );
}
export function LiveRegion(p: {
  message: string;
  priority?: "polite" | "assertive";
}) {
  // Leave the region mounted before text changes so assistive technology can subscribe.
  return (
    <div
      class="op-sr-only"
      role={p.priority === "assertive" ? "alert" : "status"}
      aria-atomic="true"
    >
      {p.message}
    </div>
  );
}

export function Notice(p: Children & { status?: Status }) {
  return (
    <div
      class="op-notice"
      role={p.status === "error" ? "alert" : "status"}
      data-status={p.status}
    >
      {p.children}
    </div>
  );
}
export function Skeleton(p: { label: string }) {
  return (
    <div role="status">
      <span class="op-skeleton" aria-hidden="true" />
      <span class="op-help">{p.label}</span>
    </div>
  );
}
export function Tabs(p: {
  label: string;
  items: (Option & { panel: () => JSX.Element })[];
  value: string;
  onChange: (v: string) => void;
}) {
  const id = createUniqueId();
  const active = () =>
    Math.max(
      0,
      p.items.findIndex((o) => o.value === p.value),
    );
  function key(e: KeyboardEvent, i: number) {
    const n = p.items.length;
    const next = (
      {
        ArrowLeft: (n + i - 1) % n,
        ArrowRight: (i + 1) % n,
        Home: 0,
        End: n - 1,
      } as Record<string, number>
    )[e.key];
    if (next === undefined) return;
    e.preventDefault();
    p.onChange(p.items[next].value);
    document.getElementById(id + "-tab-" + next)?.focus();
  }
  return (
    <Stack>
      <div class="op-tablist" role="tablist" aria-label={p.label}>
        <For each={p.items}>
          {(o, i) => (
            <button
              type="button"
              class="op-tab"
              role="tab"
              id={id + "-tab-" + i()}
              aria-controls={id + "-panel-" + i()}
              aria-selected={active() === i()}
              tabIndex={active() === i() ? 0 : -1}
              onClick={() => p.onChange(o.value)}
              onKeyDown={(e) => key(e, i())}
            >
              {o.label}
            </button>
          )}
        </For>
      </div>
      <For each={p.items}>
        {(o, i) => (
          <div
            hidden={active() !== i()}
            role="tabpanel"
            tabIndex={0}
            id={id + "-panel-" + i()}
            aria-labelledby={id + "-tab-" + i()}
          >
            <Show when={active() === i()}>{o.panel()}</Show>
          </div>
        )}
      </For>
    </Stack>
  );
}
type Overlay = Children & { title: string; open: boolean; onClose: () => void };
export function Dialog(p: Overlay & { drawer?: boolean }) {
  let node!: HTMLDialogElement;
  const id = createUniqueId();
  createEffect(() => {
    if (p.open && !node.open) node.showModal();
    else if (!p.open && node.open) node.close();
  });
  onCleanup(() => node.close());
  return (
    <dialog
      class={"op-dialog" + (p.drawer ? " op-drawer" : "")}
      ref={node}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        p.onClose();
      }}
    >
      <Stack>
        <div class="op-row" style={{ "justify-content": "space-between" }}>
          <h2 id={id}>{p.title}</h2>
          <Button onClick={p.onClose} aria-label="Close">
            <Icon name="close" />
          </Button>
        </div>
        {p.children}
      </Stack>
    </dialog>
  );
}
export function Drawer(p: Overlay) {
  return <Dialog {...p} drawer />;
}
export function Pagination(p: {
  page: number;
  total: number;
  onChange: (v: number) => void;
}) {
  return (
    <nav class="op-row" aria-label="Pagination">
      <Button disabled={p.page <= 1} onClick={() => p.onChange(p.page - 1)}>
        Previous
      </Button>
      <span role="status" aria-atomic="true">
        <span class="op-sr-only">Page </span>
        {p.page} of {p.total}
      </span>
      <Button
        disabled={p.page >= p.total}
        onClick={() => p.onChange(p.page + 1)}
      >
        Next
      </Button>
    </nav>
  );
}
export function Table(p: {
  caption: string;
  columns: string[];
  rows: JSX.Element[][];
  rowHeaders?: boolean;
  numericColumns?: readonly number[];
  empty?: string;
}) {
  const numeric = createMemo(() => new Set(p.numericColumns));
  const cellClass = (index: number) => ({
    "op-key": p.rowHeaders && index === 0,
    "op-number": numeric().has(index),
  });
  return (
    <div class="op-scroll" role="region" tabIndex={0} aria-label={p.caption}>
      <table class="op-table">
        <caption>{p.caption}</caption>
        <thead>
          <tr>
            <For each={p.columns}>
              {(c, i) => (
                <th scope="col" classList={cellClass(i())}>
                  {c}
                </th>
              )}
            </For>
          </tr>
        </thead>
        <tbody>
          <For
            each={p.rows}
            fallback={
              <tr>
                <td colSpan={p.columns.length}>
                  {p.empty ?? "No results. Change your filters."}
                </td>
              </tr>
            }
          >
            {(row) => (
              <tr>
                <For each={row}>
                  {(cell, i) => (
                    <Show
                      when={p.rowHeaders && i() === 0}
                      fallback={
                        <td classList={cellClass(i())}>{cell ?? "—"}</td>
                      }
                    >
                      <th scope="row" classList={cellClass(i())}>
                        {cell ?? "—"}
                      </th>
                    </Show>
                  )}
                </For>
              </tr>
            )}
          </For>
        </tbody>
      </table>
    </div>
  );
}
export function Meter(p: { label: string; value: number; max: number }) {
  const ratio = () => Math.max(0, Math.min(1, p.value / p.max));
  const valid = () =>
    Number.isFinite(p.max) && p.max > 0 && Number.isFinite(p.value);
  return (
    <Show
      when={valid()}
      fallback={
        <Notice>
          Meter unavailable. Use a positive limit and a finite value.
        </Notice>
      }
    >
      <div class="op-stack">
        <div class="op-row">
          {p.label}{" "}
          <span class="op-meta">
            {p.value} / {p.max}
          </span>
        </div>
        <div
          class="op-meter"
          role="meter"
          aria-label={p.label}
          aria-valuemin={0}
          aria-valuemax={p.max}
          aria-valuenow={Math.max(0, Math.min(p.max, p.value))}
          aria-valuetext={p.value + " of " + p.max}
        >
          <span style={{ width: ratio() * 100 + "%" }} />
        </div>
      </div>
    </Show>
  );
}

type Series = {
  label: string;
  unit: string;
  points: { label: string; value: number | null; previous?: number | null }[];
};
type Sample = number | null | undefined;
// Close each filled segment at the baseline. Missing samples must stay empty.
function trace(
  values: Sample[],
  x: (i: number) => number,
  y: (n: number) => number,
  fill = false,
) {
  let path = "";
  values.forEach((v, i) => {
    if (v == null) return;
    const start = values[i - 1] == null;
    const end = values[i + 1] == null;
    if (start && fill) path += "M" + x(i) + " " + y(0);
    path += (start && !fill ? "M" : "L") + x(i) + " " + y(v);
    if (end && fill) path += "L" + x(i) + " " + y(0) + "Z";
  });
  return path;
}
export function Sparkline(p: { values: number[]; label: string }) {
  const path = createMemo(() => {
    const lo = Math.min(...p.values),
      hi = Math.max(...p.values);
    return trace(
      p.values,
      (i) => 2 + (96 * i) / (p.values.length - 1 || 1),
      (v) => (hi === lo ? 16 : 29 - (26 * (v - lo)) / (hi - lo)),
    );
  });
  return (
    <svg role="img" aria-label={p.label} class="op-spark" viewBox="0 0 100 32">
      <path
        class="op-stroke"
        d={path()}
        pathLength="1"
        stroke="currentColor"
        fill="none"
        stroke-width="2"
        stroke-linejoin="round"
      />
      <Show when={p.values.length === 1}>
        <circle cx="50" cy="16" r="2" fill="currentColor" />
      </Show>
    </svg>
  );
}
export function Chart(
  p: Series & { mode?: "line" | "bar"; legend?: JSX.Element },
) {
  const legend = children(() => p.legend);
  const gradient = createUniqueId();
  const [cursor, setCursor] = createSignal<number>();
  const last = () => p.points.length - 1;
  const selected = () => Math.min(cursor() ?? last(), last());
  const isSelected = createSelector(selected);
  const compare = createMemo(() =>
    p.points.some((v) => v.previous !== undefined),
  );
  const limits = createMemo(() => {
    let low = 0,
      high = 0;
    for (const { value, previous } of p.points) {
      low = Math.min(low, value ?? 0, previous ?? 0);
      high = Math.max(high, value ?? 0, previous ?? 0);
    }
    return { low, high: high === low ? 1 : high };
  });
  const bars = () => p.mode === "bar";
  const gap = () => 600 / Math.max(p.points.length, 1);
  const x = (i: number) =>
    last() === 0 ? 300 : bars() ? (i + 0.5) * gap() : 6 + (588 * i) / last();
  const y = (n: number) =>
    168 - (158 * (n - limits().low)) / (limits().high - limits().low);
  // Scale the traces to the plot, but draw the cursor in CSS pixels.
  const cx = (i: number) => (100 * x(i)) / 600 + "%";
  const cy = (value: number) => (100 * y(value)) / 178 + "%";
  const mark = (i: number, key: "value" | "previous") =>
    isSelected(i) ||
    (p.points[i - 1]?.[key] == null && p.points[i + 1]?.[key] == null);
  const current = createMemo(() => p.points.map((a) => a.value));
  const read = (v: Sample) => (v == null ? "n/a" : chartNumber.format(v));
  const summary = createMemo(() => {
    const item = p.points[selected()];
    if (!item) return "";
    return (
      item.label +
      " · " +
      read(item.value) +
      " " +
      p.unit +
      (compare() ? " · Previous " + read(item.previous) : "")
    );
  });
  const ticks = createMemo(() => {
    const count = Math.min(p.points.length, p.points.length < 7 ? 3 : 4);
    return Array.from({ length: count }, (_, i) =>
      Math.round((i * last()) / Math.max(1, count - 1)),
    );
  });
  return (
    <figure class="op-chart">
      <figcaption>
        <strong classList={{ "op-sr-only": legend() != null }}>
          {p.label}
        </strong>
        {legend()}
        <span class="op-reading">{summary()}</span>
      </figcaption>
      <Show
        when={p.points.some((v) => v.value !== null || v.previous != null)}
        fallback={<span>No readings available.</span>}
      >
        <div class="op-plot">
          <div class="op-scale" aria-hidden="true">
            <span>{read(limits().high)}</span>
            <span>{read(limits().low)}</span>
          </div>
          <div class="op-graph">
            <svg class="op-trend" aria-hidden="true">
              <svg viewBox="0 0 600 178" preserveAspectRatio="none">
                <defs>
                  <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                    <stop stop-color="currentColor" stop-opacity=".3" />
                    <stop
                      offset="1"
                      stop-color="currentColor"
                      stop-opacity=".015"
                    />
                  </linearGradient>
                </defs>
                <For each={[10, 49.5, 89, 128.5, 168]}>
                  {(v) => (
                    <path
                      d={"M0 " + v + "h600"}
                      stroke="var(--op-rule)"
                      stroke-dasharray="3 4"
                    />
                  )}
                </For>
                <path d={"M0 " + y(0) + "h600"} stroke="var(--op-edge)" />
                <Show when={!bars()}>
                  <path
                    d={trace(current(), x, y, true)}
                    fill={"url(#" + gradient + ")"}
                  />
                  <path
                    class="op-trace"
                    d={trace(current(), x, y)}
                    stroke="currentColor"
                    stroke-width="2.5"
                    stroke-linejoin="round"
                    fill="none"
                  />
                </Show>
                <Show when={bars()}>
                  <For each={p.points}>
                    {(a, i) => (
                      <Show when={a.value !== null}>
                        <rect
                          class="op-column"
                          x={x(i()) - gap() * 0.34}
                          y={Math.min(y(a.value!), y(0))}
                          width={gap() * 0.68}
                          height={Math.max(1, Math.abs(y(a.value!) - y(0)))}
                          fill="currentColor"
                          opacity={isSelected(i()) ? 1 : 0.78}
                        />
                      </Show>
                    )}
                  </For>
                </Show>
                <Show when={compare()}>
                  <path
                    d={trace(
                      p.points.map((a) => a.previous),
                      x,
                      y,
                    )}
                    stroke="var(--op-comparison, var(--op-violet))"
                    stroke-width="1.75"
                    stroke-dasharray="5 4"
                    fill="none"
                  />
                </Show>
                <path
                  d={"M" + x(selected()) + " 6v164"}
                  stroke="var(--op-muted)"
                  stroke-dasharray="3 4"
                />
              </svg>
              <For each={p.points}>
                {(a, i) => (
                  <>
                    <Show when={a.previous != null && mark(i(), "previous")}>
                      <rect
                        x={cx(i())}
                        y={cy(a.previous!)}
                        transform="translate(-3 -3)"
                        width="6"
                        height="6"
                        fill="var(--op-comparison, var(--op-violet))"
                      />
                    </Show>
                    <Show
                      when={!bars() && a.value !== null && mark(i(), "value")}
                    >
                      <circle
                        cx={cx(i())}
                        cy={cy(a.value!)}
                        r="4"
                        fill="var(--op-panel)"
                        stroke="currentColor"
                        stroke-width="2.5"
                      />
                    </Show>
                  </>
                )}
              </For>
            </svg>
            <Show when={last() > 0}>
              <input
                type="range"
                min="0"
                ref={(el) => bindRange(el, last, selected)}
                aria-label={p.label + " sample"}
                aria-valuetext={summary()}
                onInput={(e) => setCursor(e.currentTarget.valueAsNumber)}
                onPointerMove={(e) => {
                  if (e.pointerType !== "mouse" || e.buttons) return;
                  const ratio = e.offsetX / e.currentTarget.clientWidth;
                  setCursor(
                    Math.max(
                      0,
                      Math.min(
                        last(),
                        bars()
                          ? Math.floor(ratio * p.points.length)
                          : Math.round(ratio * last()),
                      ),
                    ),
                  );
                }}
                onPointerLeave={(e) => {
                  if (!e.currentTarget.matches(":focus-visible"))
                    setCursor(undefined);
                }}
                onBlur={() => setCursor(undefined)}
              />
            </Show>
            <div class="op-ticks" aria-hidden="true">
              <For each={ticks()}>
                {(i) => (
                  <span style={{ "--tick": cx(i) }}>{p.points[i]?.label}</span>
                )}
              </For>
            </div>
          </div>
        </div>
      </Show>
      <ChartData unit={p.unit}>
        <Table
          caption={p.label}
          rowHeaders
          numericColumns={compare() ? [1, 2] : [1]}
          columns={
            compare() ? ["Sample", "Current", "Previous"] : ["Sample", "Value"]
          }
          rows={p.points.map((a) => [
            a.label,
            read(a.value),
            ...(compare() ? [read(a.previous)] : []),
          ])}
        />
      </ChartData>
    </figure>
  );
}

export function Heatmap(p: Series) {
  const high = createMemo(() =>
    p.points.reduce((max, point) => Math.max(max, point.value ?? 0), 1),
  );
  return (
    <figure class="op-chart">
      <figcaption>
        {p.label} · {p.unit}
      </figcaption>
      <div class="op-heat">
        <For each={p.points}>
          {(a) => (
            <span
              style={{
                "border-color":
                  a.value === null
                    ? "transparent"
                    : "color-mix(in srgb,var(--op-blue) " +
                      (a.value / high()) * 100 +
                      "%,var(--op-well))",
              }}
            >
              {a.label}
              <b>{a.value ?? "n/a"}</b>
            </span>
          )}
        </For>
      </div>
    </figure>
  );
}
export function Metric(p: {
  label: string;
  value: number | null;
  unit: string;
  note?: string;
}) {
  return (
    <dl class="op-metric">
      <dt>{p.label}</dt>
      <dd>
        {p.value === null ? (
          "No reading"
        ) : (
          <>
            {p.value} <small>{p.unit}</small>
          </>
        )}
      </dd>
      <Show when={p.note}>
        <dd class="op-help">{p.note}</dd>
      </Show>
    </dl>
  );
}
export function Timeline(p: {
  label: string;
  events: { time: string; label: string }[];
}) {
  return (
    <ol class="op-timeline" aria-label={p.label}>
      <For each={p.events}>
        {(e) => (
          <li>
            <span class="op-meta">{e.time}</span> {e.label}
          </li>
        )}
      </For>
    </ol>
  );
}
export function Log(p: { label: string; lines: string[] }) {
  return (
    <div class="op-stack">
      <strong>{p.label}</strong>
      <pre class="op-log" role="log" aria-label={p.label} tabIndex={0}>
        {p.lines.join("\n")}
      </pre>
    </div>
  );
}
export function Breadcrumbs(p: {
  ancestors: { href: string; label: string }[];
  current: string;
}) {
  return (
    <nav class="op-row" aria-label="Breadcrumb">
      <For each={p.ancestors}>
        {(a) => (
          <>
            <a href={a.href}>{a.label}</a>
            <span aria-hidden="true">/</span>
          </>
        )}
      </For>
      <span aria-current="page">{p.current}</span>
    </nav>
  );
}
export type NotificationItem = {
  id: number;
  label: string;
  time: string;
  read: boolean;
};
export function NotificationList(p: {
  items: readonly NotificationItem[];
  onRead: () => void;
  onClear: () => void;
}) {
  const unread = () => p.items.filter((n) => !n.read).length;
  return (
    <section class="op-inbox" aria-label="Notification history">
      <Row>
        <strong role="status" aria-atomic="true">
          {unread()} unread
        </strong>
        <Button disabled={!unread()} onClick={() => p.onRead()}>
          Mark all read
        </Button>
        <Button
          tone="quiet"
          disabled={!p.items.length}
          onClick={() => p.onClear()}
        >
          Clear all
        </Button>
      </Row>
      <Show
        when={p.items.length}
        fallback={<p class="op-help">No notifications yet.</p>}
      >
        <ol>
          <For each={p.items}>
            {(item) => (
              <li data-unread={!item.read}>
                <div class="op-meta">
                  {item.read ? "Read" : "Unread"} · {item.time}
                </div>
                {item.label}
              </li>
            )}
          </For>
        </ol>
      </Show>
    </section>
  );
}
export function Toast(p: Children & { open: boolean; onDismiss: () => void }) {
  return (
    <div role="status" aria-live="polite">
      <Show when={p.open}>
        <div class="op-toast op-row">
          {p.children}
          <Button onClick={p.onDismiss}>Dismiss</Button>
        </div>
      </Show>
    </div>
  );
}
export function Popover(p: Children & { label: string }) {
  const id = createUniqueId();
  return (
    <>
      <button class="op-button" type="button" popovertarget={id}>
        {p.label}
      </button>
      <div id={id} class="op-popover" popover="auto">
        {p.children}
      </div>
    </>
  );
}
export function Tooltip(p: { label: string; hint: string }) {
  const id = createUniqueId();
  const [visible, setVisible] = createSignal(false);
  let pending: number | undefined;
  function escape(event: KeyboardEvent) {
    if (event.key === "Escape") hide();
  }
  function hide() {
    window.clearTimeout(pending);
    window.removeEventListener("keydown", escape);
    setVisible(false);
  }
  function show() {
    window.clearTimeout(pending);
    window.addEventListener("keydown", escape);
    setVisible(true);
  }
  onCleanup(hide);
  return (
    <span
      class="op-tip"
      onPointerEnter={(event) => {
        if (event.pointerType === "touch" || visible()) return;
        // Hover can start without keyboard focus. Escape also cancels the wait.
        window.addEventListener("keydown", escape);
        window.clearTimeout(pending);
        pending = window.setTimeout(show, 280);
      }}
      onPointerLeave={(event) => {
        if (!event.currentTarget.matches(":focus-within")) hide();
      }}
      onFocusIn={show}
      onFocusOut={hide}
    >
      <button
        type="button"
        aria-describedby={id}
        class="op-button"
        onClick={(event) => {
          event.currentTarget.focus({ preventScroll: true });
          show();
        }}
      >
        {p.label}
      </button>
      <span role="tooltip" id={id} hidden={!visible()}>
        {p.hint}
      </span>
    </span>
  );
}
export function Disclosure(p: Children & { label: string }) {
  return (
    <details class="op-details">
      <summary>{p.label}</summary>
      {p.children}
    </details>
  );
}

export type IdentityProps = {
  label: string;
  subtitle?: string;
  avatar?: string;
  image?: string;
};
export function Identity(p: IdentityProps) {
  return (
    <span class="op-identity">
      <Show when={p.avatar || p.image}>
        <span
          class="op-initials"
          aria-hidden="true"
          data-mark={p.avatar ?? p.label.slice(0, 2)}
        >
          <Show when={p.image} keyed>
            {(src) => (
              <img
                src={src}
                alt=""
                loading="lazy"
                onError={(e) => (e.currentTarget.hidden = true)}
              />
            )}
          </Show>
        </span>
      </Show>
      <span>
        {p.label}
        <Show when={p.subtitle}>
          <small>{p.subtitle}</small>
        </Show>
      </span>
    </span>
  );
}

export type Command = IdentityProps & {
  group: string;
  keywords?: string;
  run: () => void;
};
export function CommandPalette(p: {
  open: boolean;
  commands: readonly Command[];
  grouped?: boolean;
  onClose: () => void;
}) {
  const id = createUniqueId();
  let input!: HTMLInputElement, list!: HTMLDivElement;
  const [query, setQuery] = createSignal("");
  const [index, setIndex] = createSignal(0);
  const commands = createMemo(() => {
    if (!p.open) return [];
    if (!p.grouped) return p.commands;
    const groups = new Map<string, Command[]>();
    for (const item of p.commands) {
      if (!groups.has(item.group)) groups.set(item.group, []);
      groups.get(item.group)!.push(item);
    }
    return Array.from(groups.values()).flat();
  });
  const matches = createMemo(() => {
    const search = query().trim().toLowerCase();
    if (!search) return commands();
    const terms = search.split(/\s+/);
    return commands().filter((item) => {
      const text = [item.label, item.subtitle, item.group, item.keywords]
        .join(" ")
        .toLowerCase();
      return terms.every((term) => text.includes(term));
    });
  });
  const active = () => Math.min(index(), matches().length - 1);
  function reset(value: string) {
    setIndex(0);
    setQuery(value);
    list.scrollTop = 0;
  }
  createEffect(() => {
    if (p.open) {
      reset("");
      // Let the native dialog finish moving focus to its first control.
      queueMicrotask(() => {
        if (p.open) input.focus();
      });
    }
  });
  function run(command: Command) {
    p.onClose();
    command.run();
  }
  function key(e: KeyboardEvent) {
    if (e.isComposing || !matches().length) return;
    if (e.key === "Enter") {
      e.preventDefault();
      run(matches()[active()]);
      return;
    }
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    const n = matches().length;
    setIndex((active() + (e.key === "ArrowDown" ? 1 : -1) + n) % n);
    document
      .getElementById(id + "-" + active())
      ?.scrollIntoView({ block: "nearest" });
  }
  return (
    <Dialog title="Command palette" open={p.open} onClose={p.onClose}>
      <div class="op-commands">
        <div class="op-command-input">
          <Icon name="search" />
          <input
            ref={input}
            role="combobox"
            aria-label="Search commands"
            autocomplete="off"
            spellcheck={false}
            aria-controls={id}
            aria-describedby={id + "-keys"}
            aria-expanded={p.open}
            aria-autocomplete="list"
            aria-activedescendant={
              active() >= 0 ? id + "-" + active() : undefined
            }
            placeholder="Search commands…"
            value={query()}
            onInput={(e) => reset(e.currentTarget.value)}
            onKeyDown={key}
          />
        </div>
        <div ref={list} id={id} role="listbox" aria-label="Commands">
          <For each={matches()}>
            {(item, i) => (
              <>
                <Show
                  when={
                    p.grouped &&
                    (i() === 0 || matches()[i() - 1]?.group !== item.group)
                  }
                >
                  <div class="op-meta op-group-label" aria-hidden="true">
                    {item.group}
                  </div>
                </Show>
                <div
                  id={id + "-" + i()}
                  role="option"
                  aria-selected={active() === i()}
                  onPointerMove={() => setIndex(i())}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => run(item)}
                >
                  <Identity
                    label={item.label}
                    avatar={item.avatar}
                    image={item.image}
                    subtitle={item.subtitle}
                  />
                  <small classList={{ "op-sr-only": p.grouped }}>
                    {item.group}
                  </small>
                </div>
              </>
            )}
          </For>
        </div>
        <Show when={p.open && !matches().length}>
          <p role="status">No matches. Try a shorter search.</p>
        </Show>
        <LiveRegion
          message={
            query() && matches().length
              ? matches().length +
                (matches().length === 1
                  ? " matching command"
                  : " matching commands")
              : ""
          }
        />
        <div class="op-help" aria-hidden="true">
          ↑ ↓ Move　 ↵ Run　 Esc Close
        </div>
        <span class="op-sr-only" id={id + "-keys"}>
          Use the up and down arrow keys to choose a command, Enter to run it
          and Escape to close.
        </span>
      </div>
    </Dialog>
  );
}

export function FrostPanel(p: Children & { blur?: number }) {
  return (
    <div
      class="op-frost"
      style={{ "--op-blur": Math.min(24, Math.max(0, p.blur ?? 10)) + "px" }}
    >
      {p.children}
    </div>
  );
}
