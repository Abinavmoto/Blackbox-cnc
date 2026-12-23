import {
  createEffect,
  createSignal,
  createMemo,
  For,
  Show,
  onCleanup,
  createUniqueId,
} from "solid-js";
import {
  Button,
  Dialog,
  Icon,
  Badge,
  Disclosure,
  LiveRegion,
  Meter,
  Notice,
  Table,
  Row,
} from "../vendor/overprint/src/core";
import {
  ApprovalPrompt,
  ToolCall,
  type Decision,
} from "../vendor/overprint/src/conversation";
import { TraceWaterfall } from "../vendor/overprint/src/telemetry";
import { NetworkGraph } from "../vendor/overprint/src/graph";
import { RankedBars } from "../vendor/overprint/src/charts";
import { incidents, firstAlert, type Incident, type Signal } from "./recorder";
import type { Session } from "./data-types";
import { Dashboard } from "./dashboard";
import { ImportView } from "./import-view";
import { Deck } from "./deck";
import { Spindle } from "./spindle";

const channels = [
  ["pressure", "Coolant pressure", "bar", 0, 6, "cyan"],
  ["load", "Spindle load", "%", 35, 135, "orange"],
  ["vibration", "Vibration RMS", "mm/s", 0, 6, "violet"],
  ["temperature", "Motor temp.", "°C", 46, 49, "green"],
] as const;
const ticks = [0, 10, 20, 30, 40, 50, 60];
const marker = (t: number) => (t / 60) * 100 + "%";
const offset = (t: number) => (t === 60 ? "Trip" : "−" + (60 - t) + " s");
const fmt = (signal: Signal, n: number) =>
  signal === "load" || signal === "rpm" ? String(n) : n.toFixed(1);

type Playback = {
  record: Incident;
  time: number;
  seek: (t: number) => void;
  playing: boolean;
  playingChange: (play: boolean) => void;
  advance: () => void;
  pin: number | undefined;
  setPin: (t: number | undefined) => void;
  slider: (e: HTMLInputElement) => void;
};
function Signals(p: Playback) {
  const [speed, setSpeed] = createSignal(2);
  const delta = (key: Signal) => {
    const pin = p.pin;
    if (pin === undefined) return "";
    const change = Number(fmt(key, sample()[key] - p.record.samples[pin][key]));
    return (
      (change > 0 ? "+" : "") + fmt(key, change) + (key === "load" ? " pp" : "")
    );
  };
  const current = createMemo(
    () => p.record.events.filter((e) => e.t <= p.time).at(-1)!,
  );
  createEffect(() => {
    if (!p.playing) return;
    const timer = window.setInterval(p.advance, 1000 / speed());
    onCleanup(() => window.clearInterval(timer));
  });
  function play() {
    if (!p.playing && p.time === 60) p.seek(0);
    p.playingChange(!p.playing);
  }
  const sample = () => p.record.samples[p.time];
  const onset = 60 - p.record.lead;
  const rows = channels.map(([key, label, unit, min, max, color]) => {
    const top = key === "vibration" && p.record.id === "vibration" ? 13 : max;
    const y = (t: number) =>
      90 - (80 * (p.record.samples[t][key] - min)) / (top - min);
    const line = p.record.samples
      .map(({ t }) => t * 10 + "," + y(t).toFixed(2))
      .join(" ");
    return {
      key,
      label,
      unit,
      color,
      y,
      line,
      top,
      min,
      fill: createUniqueId(),
    };
  });
  const description = () =>
    sample().time +
    ", " +
    offset(p.time) +
    ". " +
    rows
      .map((r) => r.label + " " + fmt(r.key, sample()[r.key]) + " " + r.unit)
      .join(", ");
  return (
    <section class="op-panel bb-signals" aria-label="Recorded telemetry">
      <div class="bb-strip">
        <h2>
          <Icon name="pulse" />
          Signals
        </h2>
        <Button
          class="bb-pin-toggle"
          tone="quiet"
          aria-pressed={p.pin !== undefined}
          title="Pin a sample, then drag to compare"
          onClick={() => {
            p.playingChange(false);
            p.setPin(p.pin === undefined ? p.time : undefined);
          }}
        >
          <Icon name={p.pin === undefined ? "plus" : "close"} size={15} />
          {p.pin === undefined ? "Pin reading" : "Unpin " + offset(p.pin)}
        </Button>
      </div>
      <div class="bb-plot">
        <For each={rows}>
          {(r) => (
            <div
              class="bb-channel"
              style={{ "--line-color": "var(--op-" + r.color + ")" }}
            >
              <div class="bb-reading">
                <span>{r.label}</span>
                <div>
                  {fmt(r.key, sample()[r.key])} <small>{r.unit}</small>
                </div>
                <Show when={p.pin !== undefined}>
                  <small class="bb-delta">{delta(r.key)}</small>
                </Show>
              </div>
              <div class="bb-wave">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 600 100"
                  preserveAspectRatio="none"
                >
                  <defs>
                    <linearGradient id={r.fill} x1="0" y1="0" x2="0" y2="1">
                      <stop stop-color="currentColor" stop-opacity=".22" />
                      <stop
                        offset="1"
                        stop-color="currentColor"
                        stop-opacity=".02"
                      />
                    </linearGradient>
                  </defs>
                  <polygon
                    fill={"url(#" + r.fill + ")"}
                    points={"0,100 " + r.line + " 600,100"}
                  />
                  <polyline
                    points={r.line}
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linejoin="round"
                    vector-effect="non-scaling-stroke"
                  />
                </svg>
                <i style={{ left: marker(p.time), top: r.y(p.time) + "%" }} />
                <div class="bb-ticks">
                  <span>{r.top}</span>
                  <span>{r.min}</span>
                </div>
              </div>
            </div>
          )}
        </For>
        <div class="bb-grid">
          <For each={ticks}>
            {(t) => (
              <span style={{ left: marker(t) }}>
                <small>{t === 60 ? "0" : "−" + (60 - t)}</small>
              </span>
            )}
          </For>
          <div class="bb-window" style={{ left: marker(onset) }} />
          <Show when={p.pin !== undefined}>
            <div class="bb-pin" style={{ left: marker(p.pin!) }} />
          </Show>
          <div class="bb-cursor" style={{ left: marker(p.time) }} />
          <div
            class="bb-time"
            style={{
              left:
                "clamp(0px, calc(" + marker(p.time) + " - 33px), 100% - 66px)",
            }}
          >
            {offset(p.time)}
          </div>
          <input
            type="range"
            ref={p.slider}
            title="Drag to scrub or use the arrow keys"
            min="0"
            max="60"
            step="1"
            aria-label="Replay position"
            aria-valuetext={
              description() +
              (p.pin === undefined
                ? ""
                : ". Change from pin " +
                  rows.map((r) => r.label + " " + delta(r.key)).join(", "))
            }
            onKeyDown={(e) => {
              if (e.key === " ") {
                e.preventDefault();
                if (!e.repeat) play();
              }
            }}
            value={p.time}
            onInput={(e) => p.seek(+e.currentTarget.value)}
          />
        </div>
      </div>
      <div class="bb-moment">
        <span data-level={current().severity}>{current().title}</span>
        <time>{sample().time}</time>
      </div>
      <div class="bb-transport">
        <div>
          <Button
            aria-label="−5s, back five seconds"
            onClick={() => p.seek(p.time - 5)}
          >
            −5s
          </Button>
          <Button
            tone="primary"
            class="bb-play"
            aria-label={p.playing ? "Pause" : "Play"}
            onClick={play}
          >
            <Icon name={p.playing ? "pause" : "play"} />
          </Button>
          <Button
            aria-label="+5s, forward five seconds"
            onClick={() => p.seek(p.time + 5)}
          >
            +5s
          </Button>
          <select
            class="op-input"
            aria-label="Playback speed"
            value={speed()}
            onChange={(e) => {
              setSpeed(+e.currentTarget.value);
            }}
          >
            <For each={[1, 2, 4, 8]}>
              {(s) => (
                <option value={s} selected={s === speed()}>
                  {s}×
                </option>
              )}
            </For>
          </select>
        </div>
        <span class="op-meta">
          {p.pin === undefined ? "Drag chart" : "Δ from pin"}
        </span>
      </div>
    </section>
  );
}

function RuleLab(p: {
  record: Incident;
  jump: (t: number) => void;
  threshold: number;
  count: number;
  setThreshold: (n: number) => void;
  setCount: (n: number) => void;
}) {
  const channel = p.record.id === "coolant" ? "pressure" : "vibration";
  const low = channel === "pressure";
  const threshold = () => p.threshold;
  const count = () => p.count;
  const alert = (r: Incident) => firstAlert(r, channel, threshold(), count());
  const here = createMemo(() => alert(p.record));
  const caption = () =>
    here()
      ? (here()!.t === 60 ? "At trip" : 60 - here()!.t + " s before trip") +
        " · " +
        here()!.time
      : "No alert in this minute";
  return (
    <>
      <p>How much warning would you get?</p>
      <label class="bb-rule">
        {low ? "Pressure below" : "Vibration above"}{" "}
        <b>
          {threshold().toFixed(1)} {low ? "bar" : "mm/s"}
        </b>
        <input
          type="range"
          aria-label={low ? "Pressure below" : "Vibration above"}
          min="1"
          max={low ? 6 : 12}
          step="0.1"
          value={threshold()}
          onInput={(e) => p.setThreshold(+e.currentTarget.value)}
        />
      </label>
      <label class="bb-rule">
        Consecutive samples <b>{count()}</b>
        <input
          type="range"
          aria-label="Consecutive samples"
          min="1"
          max="12"
          value={count()}
          onInput={(e) => p.setCount(+e.currentTarget.value)}
        />
      </label>
      <RankedBars
        label="Warning before trip"
        unit="seconds"
        items={incidents.map((r) => ({
          label: r.machine + (alert(r) ? "" : " · no alert"),
          value: 60 - (alert(r)?.t ?? 60),
          history: r.samples.map((f) => f[channel]),
        }))}
      />
      <strong role="status">
        {p.record.machine} · {caption()}
      </strong>
      <Show when={here()}>
        {(frame) => (
          <Button onClick={() => p.jump(frame().t)}>
            Jump to {frame().time}
          </Button>
        )}
      </Show>
    </>
  );
}

function Case(p: { record: Incident }) {
  const r = p.record;
  const onset = 60 - r.lead;
  const [threshold, setThreshold] = createSignal(4);
  const [count, setCount] = createSignal(1);
  const [pin, setPin] = createSignal<number>();
  const [time, setTime] = createSignal(onset);
  const [playing, setPlaying] = createSignal(false);
  const sample = () => r.samples[time()];
  const event = createMemo(() => r.events.filter((e) => e.t <= time()).at(-1)!);
  const [stage, setStage] = createSignal(-1);
  const [retried, setRetried] = createSignal(false);
  const [modal, setModal] = createSignal<"map" | "trace" | "report" | "rule">();
  const [decision, decide] = createSignal<Decision>();
  const [selected, setSelected] = createSignal("0");
  const [node, setNode] = createSignal("1");
  const failed = () => stage() === 1 && r.id === "vibration" && !retried();
  const done = () => stage() === r.checks.length;
  const busy = () => stage() >= 0 && !done() && !failed();
  let timer: number | undefined;
  let investigation!: HTMLElement;
  let invoke!: HTMLButtonElement;
  let approval!: HTMLDivElement;
  onCleanup(() => window.clearTimeout(timer));
  function seek(t: number) {
    setPlaying(false);
    setTime(Math.min(60, Math.max(0, t)));
  }
  let playhead!: HTMLInputElement;
  function jump(t: number) {
    setModal(undefined);
    seek(t);
    playhead.focus({ preventScroll: true });
    playhead.closest(".bb-signals")?.scrollIntoView({ block: "nearest" });
  }
  function open(kind: "map" | "trace" | "report" | "rule") {
    setPlaying(false);
    setModal(kind);
  }
  function run(i: number) {
    window.clearTimeout(timer);
    setStage(i);
    // The review reads the recording independently of playback. A scrub,
    // pin or modal during review always belongs to the person using it.
    if (!done() && !failed()) timer = window.setTimeout(() => run(i + 1), 850);
  }
  function clearReview() {
    window.clearTimeout(timer);
    setStage(-1);
    setRetried(false);
    setSelected("0");
    decide(undefined);
    invoke.focus({ preventScroll: true });
  }
  function investigate() {
    if (stage() >= 0) return clearReview();
    setPlaying(false);
    run(0);
    investigation.focus({ preventScroll: true });
    investigation.scrollIntoView({ block: "nearest" });
  }
  function replay() {
    if (playing()) {
      setPlaying(false);
      return;
    }
    seek(onset);
    setPlaying(true);
  }
  const trace = createMemo(() => {
    const spans = r.checks.map((c, i) => ({
      id: String(i),
      label: c.tool,
      start: 0,
      duration: [320, 710, 440][i],
      failed: false,
    }));
    if (retried())
      spans.splice(1, 0, {
        id: "timeout",
        label: "scan_signals",
        start: 0,
        duration: 500,
        failed: true,
      });
    let ms = 0;
    for (const s of spans) {
      s.start = ms;
      ms += s.duration;
    }
    return spans;
  });
  const report = () =>
    [
      "BLACKBOX / Synthetic incident report",
      r.machine + " / " + r.title + " / " + r.start + " – " + r.end,
      "",
      ...r.events.map((e) => e.time + "  " + e.title + " — " + e.detail),
      "",
      r.finding,
      r.next,
      "",
      "Approved locally for this simulation. No machine commands issued.",
    ].join("\n");
  function download() {
    if (decision() !== "approved") return;
    const href = URL.createObjectURL(
      new Blob([report()], { type: "text/plain;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = href;
    a.download = "BLACKBOX-" + r.machine + ".txt";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(href), 1000);
  }
  const status = () =>
    failed()
      ? "Signal check timed out. Retry from the recording."
      : done()
        ? r.finding
        : busy()
          ? r.checks[stage()].title
          : "Ready to investigate";
  return (
    <>
      <div class="bb-title">
        <div class="bb-incident">
          <div class="op-meta">
            {r.machine} · Trip at {r.end}
          </div>
          <h1 class="op-title">{r.title}</h1>
        </div>
        <Deck time={time()} record={r} playing={playing()} />
        <Row>
          <Button tone="primary" onClick={replay}>
            <Icon name={playing() ? "pause" : "play"} size={16} />
            {playing() ? "Pause replay" : "Replay last " + r.lead + " s"}
          </Button>
          <Button ref={invoke} onClick={investigate}>
            <Icon name={stage() >= 0 ? "close" : "search"} size={16} />
            {busy()
              ? "Stop analysis"
              : done()
                ? "Reset"
                : failed()
                  ? "Cancel analysis"
                  : "Investigate"}
          </Button>
        </Row>
      </div>
      <LiveRegion message={status()} />
      <Show when={stage() >= 0}>
        <section
          class="op-panel bb-agent"
          aria-label="Investigation"
          tabIndex={-1}
          ref={investigation}
        >
          <Show
            when={done()}
            fallback={
              <>
                <div class="bb-process">
                  <span class="op-meta">Simulated checks</span>
                  <Show
                    when={!failed()}
                    fallback={<Notice status="error">{status()}</Notice>}
                  >
                    <Meter
                      label={r.checks[stage()]?.title ?? ""}
                      value={stage() + 1}
                      max={r.checks.length}
                    />
                  </Show>
                </div>
                <ToolCall
                  name={r.checks[stage()]?.tool ?? ""}
                  input={r.machine + " / " + r.start + " – " + r.end}
                  state={failed() ? "error" : "running"}
                  onRetry={() => {
                    setRetried(true);
                    run(1);
                    investigation.focus({ preventScroll: true });
                  }}
                />
              </>
            }
          >
            <div>
              <div class="op-meta">First warning · {r.lead} s before trip</div>
              <h2>{r.events[1].title}</h2>
            </div>
            <Row>
              <Button tone="quiet" onClick={() => open("trace")}>
                Tool trace <Icon name="up" size={14} />
              </Button>
              <Button onClick={() => open("rule")}>Test a rule</Button>
              <Button tone="primary" onClick={() => open("report")}>
                Review report
              </Button>
            </Row>
          </Show>
        </section>
      </Show>
      <div class="bb-layout">
        <Signals
          record={r}
          time={time()}
          playing={playing()}
          seek={seek}
          pin={pin()}
          setPin={setPin}
          slider={(e) => (playhead = e)}
          playingChange={setPlaying}
          advance={() => {
            if (time() >= 59) seek(60);
            else setTime((t) => t + 1);
          }}
        />
        <section class="op-panel bb-diagram">
          <div class="bb-strip">
            <h2>
              <Icon name="layers" />
              Spindle
            </h2>
            <Button
              tone="quiet"
              onClick={() => {
                setNode(String(Math.max(1, r.events.indexOf(event()))));
                open("map");
              }}
            >
              Signal map <Icon name="up" size={14} />
            </Button>
          </div>
          <div class="bb-drawing" data-playing={playing()}>
            <Spindle sample={sample()} incident={r} />
          </div>
          <p class="bb-caption">{event().detail}</p>
        </section>
      </div>
      <nav class="bb-log" aria-label="Jump to event">
        <For each={r.events}>
          {(e) => (
            <button
              type="button"
              class="bb-event"
              aria-pressed={event() === e}
              onClick={() => jump(e.t)}
            >
              <time>{e.time}</time>
              <span data-level={e.severity}>{e.title}</span>
              <small>{offset(e.t)}</small>
            </button>
          )}
        </For>
      </nav>
      <Show when={modal()}>
        {(kind) => (
          <Dialog
            open
            title={
              kind() === "rule"
                ? "Test a rule"
                : kind() === "report"
                  ? "Incident report"
                  : kind() === "trace"
                    ? "Tool trace"
                    : "Signal map"
            }
            onClose={() => setModal(undefined)}
          >
            <Show when={kind() === "rule"}>
              <RuleLab
                record={r}
                jump={jump}
                threshold={threshold()}
                count={count()}
                setThreshold={setThreshold}
                setCount={setCount}
              />
            </Show>
            <Show when={kind() === "report"}>
              <strong>
                {r.machine} / {r.title} · {r.end}
              </strong>
              <p>{r.finding}</p>
              <Disclosure label="Review the evidence">
                <Table
                  caption="Recorded events"
                  columns={["Time", "Observation"]}
                  rows={r.events.slice(1).map((e) => [e.time, e.detail])}
                  rowHeaders
                />
              </Disclosure>
              <p>{r.next}</p>
              <div ref={approval}>
                <ApprovalPrompt
                  label="Approve this local report?"
                  detail="Download a text file. Nothing is sent to the machine."
                  decision={decision()}
                  onDecide={decide}
                />
              </div>
              <Show when={decision() === "approved"}>
                <Button onClick={download}>
                  <Icon name="download" />
                  Download report
                </Button>
              </Show>
              <Show when={decision() === "declined"}>
                <Button
                  onClick={() => {
                    decide(undefined);
                    approval
                      .querySelector<HTMLElement>(".op-approval")
                      ?.focus();
                  }}
                >
                  Reconsider
                </Button>
              </Show>
            </Show>
            <Show when={kind() === "trace"}>
              <TraceWaterfall
                label="Simulated tool durations"
                spans={trace()}
                value={selected()}
                onChange={setSelected}
              />
              <Show
                when={r.checks[+selected()]}
                fallback={<p>The retry used the saved recording.</p>}
              >
                {(check) => (
                  <>
                    <ToolCall
                      name={check().tool}
                      state="done"
                      input={r.machine + " / " + r.start + " – " + r.end}
                      output={check().detail}
                    />
                    <p>{check().detail}</p>
                    <Button onClick={() => jump(check().t)}>
                      Jump to {r.samples[check().t].time}
                    </Button>
                  </>
                )}
              </Show>
            </Show>
            <Show when={kind() === "map"}>
              <p>Pick an event to jump to its reading.</p>
              <NetworkGraph
                label="Recorded sequence"
                nodes={r.events.slice(1).map((e, i) => ({
                  id: String(i + 1),
                  label: [
                    r.id === "coolant" ? "Pressure ↓" : "Vibration ↑",
                    r.id === "coolant" ? "Load ↑" : "Pressure =",
                    r.id === "coolant" ? "Speed ↓" : "Load ↑",
                    "Trip",
                  ][i],
                  detail: e.time,
                  state: i === 3 ? "failed" : "done",
                }))}
                edges={[1, 2, 3].map((i) => ({
                  from: String(i),
                  to: String(i + 1),
                }))}
                value={node()}
                onChange={setNode}
              />
              <p>{r.events[+node()].detail}</p>
              <Button onClick={() => jump(r.events[+node()].t)}>
                Jump to {r.events[+node()].time}
              </Button>
            </Show>
          </Dialog>
        )}
      </Show>
    </>
  );
}

export function Blackbox() {
  const [record, choose] = createSignal(incidents[0]);
  const [session, update] = createSignal<Session>();
  const [flow, change] = createSignal<"new" | "edit" | undefined>(
    location.hash === "#import" ? "new" : undefined,
  );
  let hasNotes = false;
  function top() {
    window.scrollTo(0, 0);
    queueMicrotask(() =>
      document
        .querySelector<HTMLElement>(".bb-step h1")
        ?.focus({ preventScroll: true }),
    );
  }
  function replace(next?: Session) {
    if (
      hasNotes &&
      !window.confirm(
        "Changing this recording will clear your notes. Continue?",
      )
    )
      return;
    hasNotes = false;
    update(next);
    change(undefined);
    top();
  }
  function start(mode?: "edit" | "new") {
    change(mode);
    top();
  }

  return (
    <div class="bb">
      <div class="bb-head">
        <div class="bb-brand">
          <i aria-hidden="true" />
          BLACKBOX{" "}
          <Badge>
            {flow() ? "Import" : (session()?.source.kind ?? "Simulation")}
          </Badge>
        </div>
        <div class="bb-select">
          <select
            id="bb-theme"
            class="op-input"
            aria-label="Theme"
            onChange={(e) => {
              document.documentElement.dataset.theme = e.currentTarget.value;
            }}
          >
            <For each={["Pop", "Ink", "Night", "Mono"]}>
              {(theme) => (
                <option value={"overprint-" + theme.toLowerCase()}>
                  {theme}
                </option>
              )}
            </For>
          </select>
          <Show when={!flow()}>
            <Show
              when={session()}
              fallback={
                <select
                  class="op-input"
                  aria-label="Recording"
                  value={record().id}
                  onChange={(e) =>
                    choose(
                      incidents.find((r) => r.id === e.currentTarget.value)!,
                    )
                  }
                >
                  <For each={incidents}>
                    {(r) => (
                      <option value={r.id}>
                        {r.machine} · {r.title}
                      </option>
                    )}
                  </For>
                </select>
              }
            >
              <Button onClick={() => start("edit")}>Edit tags</Button>
              <Button tone="quiet" onClick={() => replace()}>
                Close log
              </Button>
            </Show>
            <Button
              class="bx-import"
              tone="primary"
              onClick={() => start("new")}
            >
              <Icon name="plus" />
              Import CSV
            </Button>
          </Show>
        </div>
      </div>
      <Show when={flow()}>
        {(mode) => (
          <ImportView
            edit={mode() === "edit"}
            previous={session()}
            close={() => start()}
            accept={replace}
          />
        )}
      </Show>
      <Show
        when={session()}
        keyed
        fallback={
          <Show when={!flow()}>
            <Show when={record()} keyed>
              {(r) => <Case record={r} />}
            </Show>
          </Show>
        }
      >
        {(current) => (
          <div hidden={!!flow()}>
            <Dashboard
              session={current}
              active={!flow()}
              dirty={(v) => (hasNotes = v)}
            />
          </div>
        )}
      </Show>
    </div>
  );
}
