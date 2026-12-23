import {
  createMemo,
  createSignal,
  For,
  Index,
  Show,
  onCleanup,
  batch,
} from "solid-js";
import { Button, Icon } from "../vendor/overprint/src/core";
import type {
  DataSource,
  Mapping,
  Session,
  RawTable,
  Pivot,
  Tag,
  TimeMode,
} from "./data-types";
import { parseTable, suggestMapping, toRecording } from "./importer";
import {
  LIMIT,
  limitMessage,
  decode,
  apiURL,
  snapshot,
  problem,
  exportMap,
  readMap,
  saveFile,
  suggestPivot,
  pivotTable,
} from "./sources";
import { exampleFile } from "./example";

type Props = {
  previous?: Session;
  edit: boolean;
  close: () => void;
  accept: (s: Session) => void;
};
function Column(p: {
  headers: string[];
  label: string;
  value: number | null;
  set: (n: number) => void;
  optional?: boolean;
}) {
  return (
    <label class="op-field">
      {p.label}
      <select
        class="op-input"
        aria-label={p.label}
        onChange={(e) => p.set(Number(e.currentTarget.value))}
      >
        <Show when={p.optional}>
          <option selected={p.value === null} value="-1">
            None
          </option>
        </Show>
        <For each={p.headers}>
          {(v, i) => (
            <option value={i()} selected={i() === p.value}>
              {v}
            </option>
          )}
        </For>
      </select>
    </label>
  );
}
const jumpTop = () => {
  window.scrollTo(0, 0);
  document
    .querySelector<HTMLElement>(".bb-step h1")
    ?.focus({ preventScroll: true });
};
function normal(table: RawTable, pivot: Pivot | null) {
  const m = suggestMapping(table);
  if (pivot) {
    m.time = 0;
    m.machine = pivot.machine === null ? null : 1;
    m.event = pivot.event === null ? null : pivot.machine === null ? 1 : 2;
    m.tags = m.tags.filter(
      (t) => ![m.time, m.machine, m.event].includes(t.column),
    );
  }
  return m;
}
export function ImportView(p: Props) {
  const initial = p.edit ? p.previous : undefined;
  const [source, setSource] = createSignal<DataSource | undefined>(
    initial?.source,
  );
  const [tab, setTab] = createSignal<"file" | "paste" | "api">("file");
  const [paste, setPaste] = createSignal("");
  const [url, setUrl] = createSignal(p.previous?.source.endpoint ?? "");
  const [error, fail] = createSignal("");
  const [delim, delimiter] = createSignal("");
  const [pending, busy] = createSignal(false);
  const [over, dragging] = createSignal(false);
  const [pivot, setPivot] = createSignal<Pivot | null>(initial?.pivot ?? null);
  const [mapping, map] = createSignal<Mapping | undefined>(initial?.mapping);
  const [machine, setMachine] = createSignal(initial?.recording.machine ?? "");
  const [more, advanced] = createSignal(
    !!initial?.mapping.tags.some((t) => t.scale !== 1 || t.offset !== 0),
  );
  let picker!: HTMLInputElement, profiles!: HTMLInputElement;
  let request: AbortController | undefined;
  let disposed = false;
  onCleanup(() => {
    disposed = true;
    request?.abort();
  });
  function warn(e: unknown) {
    fail(problem(e));
    requestAnimationFrame(() =>
      document
        .querySelector(".bb-step [role=alert]")
        ?.scrollIntoView({ block: "nearest" }),
    );
  }
  const wide = createMemo(() => {
    const src = source();
    if (!src) return;
    try {
      return pivot()
        ? pivotTable(src.input, pivot()!)
        : { table: src.input, duplicate: 0 };
    } catch {
      return;
    }
  });
  const table = () => wide()!.table;
  function open(s: DataSource) {
    const suggested = suggestPivot(s.input);
    batch(() => {
      fail("");
      setMachine("");
      setSource(s);
      setPivot(suggested);
      advanced(false);
      if (suggested && !wide()) {
        setPivot(null);
        fail(
          "Couldn’t group these tag rows automatically. Check the layout and column names.",
        );
      }
      map(normal(table(), pivot()));
    });
    queueMicrotask(jumpTop);
  }
  function parse(
    name: string,
    raw: string,
    kind: DataSource["kind"],
    endpoint?: string,
  ) {
    try {
      open({ name, input: parseTable(raw, delim()), kind, endpoint });
    } catch (e) {
      warn(e);
    }
  }
  async function loadFile(file?: File) {
    if (!file || pending()) return;
    busy(true);
    fail("");
    try {
      if (file.size > LIMIT) throw Error(limitMessage);
      const bytes = await file.arrayBuffer();
      if (!disposed) parse(file.name, decode(new Uint8Array(bytes)), "File");
    } catch (e) {
      warn(e);
    } finally {
      busy(false);
    }
  }
  async function fetchAPI() {
    if (pending()) return;
    busy(true);
    fail("");
    request = new AbortController();
    const timeout = window.setTimeout(() => request?.abort(), 15000);
    try {
      const address = apiURL(url());
      const text = await snapshot(address, request.signal);
      if (!disposed) parse(address.origin, text, "API", address.href);
    } catch (e) {
      if (!disposed) warn(e);
    } finally {
      clearTimeout(timeout);
      busy(false);
    }
  }
  function pivotChange(next: Pivot | null) {
    batch(() => {
      setPivot(next);
      setMachine("");
      fail("");
      if (wide()) map(normal(table(), next));
      else
        try {
          pivotTable(source()!.input, next!);
        } catch (e) {
          warn(e);
        }
    });
  }
  const roles = () => mapping()!;
  function patch(update: Partial<Mapping>) {
    fail("");
    map({ ...roles(), ...update });
  }
  function changeRole(key: "time" | "event" | "machine", i: number) {
    const value = i < 0 ? null : i;
    const next = {
      ...roles(),
      [key]: value,
      tags: roles().tags.filter((t) => t.column !== value),
    };
    if (key === "machine") setMachine("");
    if (key !== "machine" && next.machine === value) {
      next.machine = null;
      setMachine("");
    }
    if (key !== "event" && next.event === value) next.event = null;
    patch(next);
  }
  function changeTag(index: number, props: Partial<Tag>) {
    patch({
      tags: roles().tags.map((tag, j) =>
        index === j ? { ...tag, ...props } : tag,
      ),
    });
  }
  const machineCol = createMemo(() => mapping()?.machine);
  const names = createMemo(() => {
    const col = machineCol();
    if (col == null || !wide()) return [];
    return [
      ...new Set(
        table()
          .rows.map((r) => r[col].trim())
          .filter(Boolean),
      ),
    ];
  });
  const selectedMachine = createMemo(() =>
    machineCol() == null
      ? machine().trim()
      : names().includes(machine())
        ? machine()
        : names().length === 1
          ? names()[0]
          : "",
  );
  const identity = createMemo(() =>
    mapping()
      ? [
          roles().time,
          roles().machine,
          roles().event,
          ...roles().tags.map((t) => t.column),
        ]
      : [],
  );
  const available = () =>
    table()
      .headers.map((_, i) => i)
      .filter((i) => !identity().includes(i));
  function add(i: number) {
    if (!available().includes(i) || roles().tags.length >= 12) return;
    patch({
      tags: [
        ...roles().tags,
        {
          column: i,
          name: table().headers[i].slice(0, 120),
          unit: "",
          scale: 1,
          offset: 0,
        },
      ],
    });
  }
  function validate() {
    if (!wide()) throw Error("Check the column layout.");
    const chosen = selectedMachine();
    if (roles().machine !== null && !chosen)
      throw Error(
        "Choose a machine to investigate. Its signals must be reviewed separately.",
      );
    const unique = identity().filter((i) => i !== null);
    if (new Set(unique).size !== unique.length)
      throw Error("Choose a different column for each role.");
    const data = toRecording(table(), roles(), source()!.name, chosen);
    if (wide()!.duplicate)
      data.quality.warnings.push(
        wide()!.duplicate +
          " repeated tag readings at the same timestamp. Last non-empty field used.",
      );
    return data;
  }
  function accept() {
    try {
      const recording = validate();
      p.accept({
        recording,
        mapping: roles(),
        pivot: pivot(),
        source: source()!,
      });
    } catch (e) {
      warn(e);
    }
  }
  function save() {
    try {
      validate();
      saveFile(
        "blackbox-tags.json",
        exportMap(table().headers, roles(), source()!.input.headers, pivot()),
        "application/json",
      );
    } catch (e) {
      warn(e);
    }
  }
  async function apply(file?: File) {
    if (!file) return;
    try {
      if (file.size > 256 * 1024)
        throw Error("Choose a tag map under 256 KiB.");
      const original = source();
      const raw = await file.text();
      if (disposed || !original || original !== source()) return;
      const data = readMap(raw, original.input);
      batch(() => {
        setPivot(data.pivot);
        map(data.mapping);
        setMachine("");
        fail("");
        advanced(
          data.mapping.tags.some((t) => t.scale !== 1 || t.offset !== 0),
        );
      });
    } catch (e) {
      warn(e);
    }
  }
  return (
    <div class="bb-step">
      <Show
        when={source()}
        keyed
        fallback={
          <>
            <div class="bx-heading">
              <div>
                <div class="op-meta">01 / Source</div>
                <h1 tabindex="-1">Open a recording</h1>
              </div>
              <Button tone="quiet" onClick={p.close}>
                <Icon name="close" />
                Cancel
              </Button>
            </div>
            <div class="bx-connect">
              <div class="op-panel bx-load">
                <div class="bx-tabs" role="group" aria-label="Source type">
                  <For each={["file", "paste", "api"] as const}>
                    {(v, i) => (
                      <Button
                        disabled={pending()}
                        aria-pressed={tab() === v}
                        onClick={() => {
                          setTab(v);
                          fail("");
                        }}
                      >
                        {["File", "Paste data", "API snapshot"][i()]}
                      </Button>
                    )}
                  </For>
                </div>
                <Show when={tab() === "file"}>
                  <input
                    type="file"
                    hidden
                    accept=".csv,.tsv,.txt,.json"
                    aria-label="Machine export"
                    ref={picker}
                    onChange={(e) => {
                      void loadFile(e.currentTarget.files?.[0]);
                      e.currentTarget.value = "";
                    }}
                  />
                  <button
                    class="bx-drop"
                    disabled={pending()}
                    data-over={over()}
                    onClick={() => picker.click()}
                    onDragOver={(e) => {
                      e.preventDefault();
                      dragging(true);
                    }}
                    onDragLeave={() => dragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      dragging(false);
                      if (e.dataTransfer?.files.length !== 1)
                        return fail("Choose one file at a time.");
                      void loadFile(e.dataTransfer.files[0]);
                    }}
                  >
                    <svg
                      width="100"
                      height="80"
                      viewBox="0 0 100 80"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2.4"
                      stroke-linejoin="round"
                      aria-hidden="true"
                    >
                      <path
                        fill="var(--op-orange)"
                        d="M12 17h29l6 7h41v45H12Z"
                      />
                      <path fill="var(--op-panel)" d="M21 8h51l9 10v40H21Z" />
                      <path d="M72 9v10h8M29 19h22M29 26h13" />
                      <path
                        d="M29 39h11l4-7 5 12 6-19 6 14h12"
                        stroke="var(--op-action)"
                      />
                      <path
                        fill="var(--op-yellow)"
                        d="M5 48h36l5 5h49l-6 17H12Z"
                      />
                    </svg>
                    <strong>Drop a machine export here</strong>
                    <span>CSV, TSV or JSON · Up to 10 MiB</span>
                    <span class="op-button" data-tone="primary">
                      {pending() ? "Reading…" : "Choose file"}
                    </span>
                  </button>
                </Show>
                <Show when={tab() === "paste"}>
                  <label class="op-field">
                    Paste a table with column headers
                    <textarea
                      class="op-input"
                      rows="7"
                      spellcheck={false}
                      placeholder={
                        "Time,Pressure [bar],RPM,Alarm\n08:30:00,5.2,3400,\n08:30:01,3.1,3180,Warning"
                      }
                      value={paste()}
                      onInput={(e) => setPaste(e.currentTarget.value)}
                    />
                  </label>
                  <Button
                    tone="primary"
                    onClick={() => parse("Pasted data", paste(), "Pasted")}
                  >
                    Preview data <Icon name="arrow" />
                  </Button>
                </Show>
                <Show when={tab() === "api"}>
                  <label class="op-field">
                    HTTPS endpoint
                    <input
                      type="url"
                      class="op-input"
                      placeholder="https://example.com/readings.json"
                      autocomplete="off"
                      spellcheck={false}
                      value={url()}
                      disabled={pending()}
                      onInput={(e) => setUrl(e.currentTarget.value)}
                    />
                  </label>
                  <p class="bx-muted">
                    One read-only GET for CSV or JSON. Use an endpoint that
                    allows browser access (CORS). No cookies, login or polling.
                    Keep tokens and secrets out of the URL.
                  </p>
                  <div class="op-row">
                    <Button
                      tone="primary"
                      disabled={pending()}
                      onClick={fetchAPI}
                    >
                      {pending() ? "Fetching…" : "Fetch snapshot"}{" "}
                      <Icon name="arrow" />
                    </Button>
                    <Show when={pending()}>
                      <Button onClick={() => request?.abort()}>Stop</Button>
                    </Show>
                    <Show when={location.protocol === "https:"}>
                      <Button
                        disabled={pending()}
                        tone="quiet"
                        onClick={() =>
                          setUrl(new URL("./sample.csv", location.href).href)
                        }
                      >
                        Use example URL
                      </Button>
                    </Show>
                  </div>
                </Show>
                <div class="bx-separator">
                  <label class="op-field">
                    Format
                    <select
                      class="op-input"
                      onChange={(e) => delimiter(e.currentTarget.value)}
                    >
                      <option value="">Auto-detect</option>
                      <option value=",">Comma</option>
                      <option value=";">Semicolon</option>
                      <option value={"\t"}>Tab</option>
                      <option value="|">Pipe</option>
                      <option value="json">JSON</option>
                    </select>
                  </label>
                  <span class="bx-muted">Local files stay in this tab.</span>
                </div>
                <Show when={error()}>
                  <p role="alert">{error()}</p>
                </Show>
              </div>
              <aside class="bx-advice">
                <h2>What to export</h2>
                <p>
                  Include a timestamp and at least one numeric tag. Add the
                  alarm column to jump directly to a stop. Include normal
                  operation before the fault.
                </p>
                <div class="bx-sample">
                  <div class="op-meta">Example · Press 04</div>
                  <pre>
                    {
                      "Time       bar    A     Alarm\n08:31:59    74   27\n08:32:00    75   27    Overload\n08:32:01     0    0"
                    }
                  </pre>
                  <div class="op-row">
                    <Button
                      disabled={pending()}
                      onClick={() => {
                        try {
                          open({
                            name: "Sample press · simulated",
                            kind: "Example",
                            input: parseTable(exampleFile()),
                          });
                        } catch (e) {
                          warn(e);
                        }
                      }}
                    >
                      Try sample
                    </Button>
                    <Button
                      tone="quiet"
                      onClick={() =>
                        saveFile("sample.csv", exampleFile(), "text/csv")
                      }
                    >
                      <Icon name="download" />
                      Sample CSV
                    </Button>
                  </div>
                </div>
                <p class="bx-muted">
                  Up to 100,000 rows, 256 columns and 1 million cells. View up
                  to 12 signals together. Supports a column per tag or one tag
                  per row.
                </p>
              </aside>
            </div>
          </>
        }
      >
        {(s) => (
          <>
            <div class="bx-heading">
              <div>
                <div class="op-meta">
                  02 / {s.kind} · {s.input.rows.length.toLocaleString()} rows
                </div>
                <h1 tabindex="-1">Map your tags</h1>
                <p class="bx-muted">{s.name}</p>
              </div>
              <div class="op-row">
                <Button
                  tone="quiet"
                  onClick={() => {
                    setSource(undefined);
                    map(undefined);
                    setPivot(null);
                    fail("");
                    queueMicrotask(jumpTop);
                  }}
                >
                  <Icon name="back" />
                  Source
                </Button>
                <Button onClick={p.close}>Cancel</Button>
              </div>
            </div>
            <div class="op-panel bx-stack">
              <div class="bx-row">
                <h2>Source columns</h2>
                <div class="op-row">
                  <label class="op-field">
                    Layout
                    <select
                      aria-label="Layout"
                      class="op-input"
                      onChange={(e) =>
                        pivotChange(
                          e.currentTarget.value === "long"
                            ? (suggestPivot(s.input) ?? {
                                time: 0,
                                tag: 1,
                                value: 2,
                                machine: null,
                                event: null,
                              })
                            : null,
                        )
                      }
                    >
                      <option value="wide" selected={!pivot()}>
                        One column per tag
                      </option>
                      <option value="long" selected={!!pivot()}>
                        One tag per row
                      </option>
                    </select>
                  </label>
                  <input
                    hidden
                    type="file"
                    accept=".json"
                    ref={profiles}
                    aria-label="Saved tag map"
                    onChange={(e) => {
                      void apply(e.currentTarget.files?.[0]);
                      e.currentTarget.value = "";
                    }}
                  />
                  <Button onClick={() => profiles.click()}>
                    <Icon name="layers" />
                    Load map
                  </Button>
                </div>
              </div>
              <details class="bx-preview" open={s.input.headers.length <= 10}>
                <summary>
                  Preview first {Math.min(3, s.input.rows.length)} source rows
                </summary>
                <div class="bx-scroll">
                  <table>
                    <thead>
                      <tr>
                        <For each={s.input.headers}>{(h) => <th>{h}</th>}</For>
                      </tr>
                    </thead>
                    <tbody>
                      <For each={s.input.rows.slice(0, 3)}>
                        {(r) => (
                          <tr>
                            <Index each={r}>
                              {(v) => <td title={v()}>{v() || "—"}</td>}
                            </Index>
                          </tr>
                        )}
                      </For>
                    </tbody>
                  </table>
                </div>
              </details>
              <Show when={pivot()}>
                {(pv) => (
                  <div class="bx-fields">
                    <For
                      each={
                        ["time", "tag", "value", "machine", "event"] as const
                      }
                    >
                      {(key, i) => (
                        <Column
                          label={
                            [
                              "Time field",
                              "Tag field",
                              "Value field",
                              "Machine field",
                              "Event field",
                            ][i()]
                          }
                          headers={s.input.headers}
                          value={pv()[key]}
                          optional={i() > 2}
                          set={(n) =>
                            pivotChange({ ...pv(), [key]: n < 0 ? null : n })
                          }
                        />
                      )}
                    </For>
                  </div>
                )}
              </Show>
              <Show when={wide() && mapping()}>
                <div class="bx-fields">
                  <Show when={!pivot()}>
                    <Column
                      headers={table().headers}
                      value={roles().time}
                      label="Timestamp"
                      set={(i) => changeRole("time", i)}
                    />
                  </Show>
                  <label class="op-field">
                    Time format
                    <select
                      class="op-input"
                      aria-label="Time format"
                      onChange={(e) =>
                        patch({ mode: e.currentTarget.value as TimeMode })
                      }
                    >
                      <For
                        each={
                          [
                            "auto",
                            "iso",
                            "dmy",
                            "mdy",
                            "seconds",
                            "milliseconds",
                          ] as const
                        }
                      >
                        {(v, i) => (
                          <option selected={v === roles().mode} value={v}>
                            {
                              [
                                "Auto-detect",
                                "ISO / clock",
                                "Day / month / year",
                                "Month / day / year",
                                "Seconds",
                                "Milliseconds",
                              ][i()]
                            }
                          </option>
                        )}
                      </For>
                    </select>
                  </label>
                  <Show when={!pivot()}>
                    <Column
                      headers={table().headers}
                      label="Alarm or event"
                      optional
                      value={roles().event}
                      set={(i) => changeRole("event", i)}
                    />
                    <Column
                      headers={table().headers}
                      label="Machine ID"
                      optional
                      value={roles().machine}
                      set={(i) => changeRole("machine", i)}
                    />
                  </Show>
                  <label class="op-field">
                    {names().length > 500 ? "Machine · exact ID" : "Machine"}
                    <Show
                      when={roles().machine !== null}
                      fallback={
                        <input
                          class="op-input"
                          aria-label="Machine name"
                          maxlength="80"
                          value={machine()}
                          placeholder="Machine 1"
                          onInput={(e) => {
                            setMachine(e.currentTarget.value);
                            fail("");
                          }}
                        />
                      }
                    >
                      <Show
                        when={names().length <= 500}
                        fallback={
                          <input
                            class="op-input"
                            aria-label="Machine ID to review"
                            placeholder="Type exact machine ID"
                            value={machine()}
                            onInput={(e) => {
                              setMachine(e.currentTarget.value);
                              fail("");
                            }}
                          />
                        }
                      >
                        <select
                          class="op-input"
                          aria-label="Choose machine"
                          onChange={(e) => {
                            setMachine(e.currentTarget.value);
                            fail("");
                          }}
                        >
                          <option value="" selected={!selectedMachine()}>
                            Select a machine
                          </option>
                          <For each={names()}>
                            {(name) => (
                              <option
                                value={name}
                                selected={name === selectedMachine()}
                              >
                                {name}
                              </option>
                            )}
                          </For>
                        </select>
                      </Show>
                    </Show>
                  </label>
                </div>
              </Show>
            </div>
            <Show when={wide() && mapping()}>
              <div class="op-panel bx-stack">
                <div class="bx-row">
                  <h2>
                    Signal mapping <small>{roles().tags.length} / 12</small>
                  </h2>
                  <div class="op-row">
                    <Button
                      aria-pressed={more()}
                      onClick={() => advanced(!more())}
                    >
                      Scale &amp; offset
                    </Button>
                    <Button
                      tone="quiet"
                      onClick={() => {
                        map(normal(table(), pivot()));
                        setMachine("");
                        fail("");
                      }}
                    >
                      Reset map
                    </Button>
                  </div>
                </div>
                <Show
                  when={
                    more() ||
                    roles().tags.some((t) => t.scale !== 1 || t.offset !== 0)
                  }
                >
                  <p class="bx-muted">
                    Displayed value = source × scale + offset. Changing the unit
                    label alone does not convert readings.
                  </p>
                </Show>
                <Index each={roles().tags}>
                  {(t, i) => (
                    <div class="bx-tag" classList={{ "bx-scaled": more() }}>
                      <div class="bx-col">
                        <span>Source tag</span>
                        <strong title={table().headers[t().column]}>
                          {table().headers[t().column]}
                        </strong>
                      </div>
                      <label class="op-field">
                        Display name
                        <input
                          class="op-input"
                          aria-label={"Signal " + (i + 1) + " name"}
                          maxlength="120"
                          value={t().name}
                          onInput={(e) =>
                            changeTag(i, { name: e.currentTarget.value })
                          }
                        />
                      </label>
                      <label class="op-field">
                        Unit
                        <input
                          class="op-input"
                          aria-label={"Signal " + (i + 1) + " unit"}
                          maxlength="48"
                          placeholder="—"
                          value={t().unit}
                          onInput={(e) =>
                            changeTag(i, { unit: e.currentTarget.value })
                          }
                        />
                      </label>
                      <Show when={more()}>
                        <For each={["scale", "offset"] as const}>
                          {(key) => (
                            <label class="op-field">
                              {key === "scale" ? "Scale" : "Offset"}
                              <input
                                class="op-input"
                                type="number"
                                step="any"
                                aria-label={"Signal " + (i + 1) + " " + key}
                                value={
                                  Number.isFinite(t()[key]) ? t()[key] : ""
                                }
                                onChange={(e) =>
                                  changeTag(i, {
                                    [key]: e.currentTarget.valueAsNumber,
                                  })
                                }
                              />
                            </label>
                          )}
                        </For>
                      </Show>
                      <Button
                        class="bx-remove"
                        aria-label={"Remove " + table().headers[t().column]}
                        tone="quiet"
                        onClick={() =>
                          patch({
                            tags: roles().tags.filter((_, j) => j !== i),
                          })
                        }
                      >
                        <Icon name="close" />
                      </Button>
                    </div>
                  )}
                </Index>
                <Show when={available().length}>
                  <label class="op-field bx-add">
                    Add a signal
                    <select
                      class="op-input"
                      aria-label="Add a signal"
                      disabled={roles().tags.length >= 12}
                      onChange={(e) => {
                        const i = Number(e.currentTarget.value);
                        e.currentTarget.value = "-1";
                        add(i);
                      }}
                    >
                      <option value="-1">Choose a source tag…</option>
                      <For each={available()}>
                        {(i) => <option value={i}>{table().headers[i]}</option>}
                      </For>
                    </select>
                  </label>
                </Show>
                <Show when={!roles().tags.length}>
                  <p class="bx-muted">
                    Select at least one numeric signal. Check that the timestamp
                    or machine column hasn’t taken its place.
                  </p>
                </Show>
              </div>
            </Show>
            <div class="bx-finish">
              <Show when={error()}>
                <p role="alert">{error()}</p>
              </Show>
              <div class="bx-row">
                <div class="bx-muted">
                  Save a reusable map of column names and units. No readings or
                  URLs.
                </div>
                <div class="op-row">
                  <Button onClick={save}>
                    <Icon name="download" />
                    Save map
                  </Button>
                  <Button tone="primary" onClick={accept}>
                    Open dashboard <Icon name="arrow" />
                  </Button>
                </div>
              </div>
            </div>
          </>
        )}
      </Show>
    </div>
  );
}
