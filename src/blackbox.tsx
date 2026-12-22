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
  LiveRegion,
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
  slider: (e: HTMLInputElement) => void;
};
function Signals(p: Playback) {
  const [speed, setSpeed] = createSignal(4);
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
    <section class="bb-box bb-signals" aria-label="Recorded telemetry">
      <div class="bb-strip">
        <h2>
          <Icon name="pulse" />
          Signal replay
        </h2>
        <span class="bb-meta">60 s / 1 Hz</span>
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
            aria-valuetext={description()}
            value={p.time}
            onInput={(e) => p.seek(+e.currentTarget.value)}
          />
        </div>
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
        <time>
          {sample().time} <span>/ {p.record.end}</span>
        </time>
      </div>
    </section>
  );
}

function RuleLab(p: { record: Incident; jump: (t: number) => void }) {
  const channel = p.record.id === "coolant" ? "pressure" : "vibration";
  const low = channel === "pressure";
  const [threshold, setThreshold] = createSignal(4);
  const [count, setCount] = createSignal(1);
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
      <p>
        Try the same rule on both recordings. Only consecutive samples count.
        This changes the simulation only.
      </p>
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
          onInput={(e) => setThreshold(+e.currentTarget.value)}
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
          onInput={(e) => setCount(+e.currentTarget.value)}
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
    if (done()) {
      seek(onset);
      return;
    }
    seek(r.checks[i].t);
    if (!failed()) timer = window.setTimeout(() => run(i + 1), 850);
  }
  function investigate() {
    if (busy() || failed()) {
      window.clearTimeout(timer);
      setStage(-1);
      setRetried(false);
      invoke.focus();
      return;
    }
    if (!done()) run(0);
    investigation.focus({ preventScroll: true });
    investigation.scrollIntoView({ block: "nearest" });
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
      ? "Signal query timed out. Retry with the local buffer."
      : done()
        ? r.finding
        : busy()
          ? r.checks[stage()].title
          : "Ready to investigate";
  return (
    <>
      <div class="bb-title">
        <div>
          <div class="bb-kicker">
            <b>{r.machine}</b>
            <span> / </span> {r.end} <span> / </span> <strong>TRIPPED</strong>
          </div>
          <h1>{r.title}</h1>
        </div>
        <Button class="bb-action" ref={invoke} onClick={investigate}>
          <Icon name={busy() ? "pause" : done() ? "check" : "flow"} />
          {busy()
            ? "Stop analysis"
            : done()
              ? "See findings"
              : failed()
                ? "Cancel analysis"
                : "Investigate"}
        </Button>
      </div>
      <div class="bb-layout">
        <Signals
          record={r}
          time={time()}
          playing={playing()}
          seek={seek}
          slider={(e) => (playhead = e)}
          playingChange={setPlaying}
          advance={() => {
            if (time() >= 59) seek(60);
            else setTime((t) => t + 1);
          }}
        />
        <section class="bb-box bb-diagram">
          <div class="bb-strip">
            <h2>
              <Icon name="layers" />
              Spindle assembly
            </h2>
            <button class="bb-link" onClick={() => open("map")}>
              Signal map <Icon name="up" size={14} />
            </button>
          </div>
          <div class="bb-drawing">
            <Spindle sample={sample()} incident={r} />
          </div>
          <div class="bb-caption">
            <span data-level={event().severity}>{event().title}</span>
            <p>{event().detail}</p>
          </div>
        </section>
        <section class="bb-box bb-log">
          <div class="bb-strip">
            <h2>
              <Icon name="clock" />
              Event log
            </h2>
            <span class="bb-meta">05 events</span>
          </div>
          <For each={r.events}>
            {(e) => (
              <button
                class="bb-event"
                aria-pressed={event() === e}
                onClick={() => jump(e.t)}
              >
                <time>{e.time}</time>
                <i data-level={e.severity} />
                <span>{e.title}</span>
                <small>{offset(e.t)}</small>
                <Icon name="arrow" size={15} />
              </button>
            )}
          </For>
        </section>
        <section
          class="bb-box bb-agent"
          aria-label="Investigation"
          tabIndex={-1}
          ref={investigation}
        >
          <LiveRegion message={status()} />
          <div class="bb-strip">
            <h2>
              <Icon name="flow" />
              Investigation
            </h2>
            <Show
              when={done()}
              fallback={<span class="bb-meta">Scripted agent</span>}
            >
              <button class="bb-link" onClick={() => open("trace")}>
                Tool trace <Icon name="up" size={14} />
              </button>
            </Show>
          </div>
          <div class="bb-body">
            <Show
              when={stage() >= 0}
              fallback={
                <>
                  <h3>What changed before the trip?</h3>
                  <p>
                    Replay three tool calls to find the first warning and check
                    it against the other signals.
                  </p>
                  <Button onClick={investigate}>
                    <Icon name="play" size={16} />
                    Run investigation
                  </Button>
                </>
              }
            >
              <Show
                when={done()}
                fallback={
                  <>
                    <For each={r.checks}>
                      {(check, i) => (
                        <Show when={i() <= stage()}>
                          <ToolCall
                            name={check.tool}
                            input={r.machine + " / " + r.start + " – " + r.end}
                            state={
                              i() < stage()
                                ? "done"
                                : failed()
                                  ? "error"
                                  : "running"
                            }
                            output={
                              i() < stage()
                                ? check.detail
                                : failed()
                                  ? "Timeout. No samples returned."
                                  : undefined
                            }
                            onRetry={() => {
                              setRetried(true);
                              run(1);
                              investigation.focus({ preventScroll: true });
                            }}
                          />
                        </Show>
                      )}
                    </For>
                    <Show when={failed()}>
                      <p>{status()}</p>
                    </Show>
                    <Button tone="quiet" onClick={investigate}>
                      {failed() ? "Cancel" : "Stop"}
                    </Button>
                  </>
                }
              >
                <h3>
                  {r.id === "coolant" ? "Pressure drop" : "Vibration spike"} ·{" "}
                  {r.lead} s early
                </h3>
                <p>{r.finding}</p>
                <Row>
                  <Button onClick={() => open("report")}>
                    <Icon name="book" size={16} />
                    Review report
                  </Button>
                  <button class="bb-link" onClick={() => open("rule")}>
                    Test a rule
                  </button>
                  <button
                    class="bb-link"
                    onClick={() => {
                      setStage(-1);
                      setRetried(false);
                      setSelected("0");
                      decide(undefined);
                      invoke.focus();
                    }}
                  >
                    Reset
                  </button>
                </Row>
              </Show>
            </Show>
          </div>
        </section>
      </div>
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
              <RuleLab record={r} jump={jump} />
            </Show>
            <Show when={kind() === "report"}>
              <strong>
                {r.machine} / {r.title} · {r.end}
              </strong>
              <p>{r.finding}</p>
              <For each={[r.events[1], r.events[2], r.events[4]]}>
                {(e) => (
                  <div class="bb-evidence">
                    <time>{e.time}</time> {e.detail}
                  </div>
                )}
              </For>
              <p>{r.next}</p>
              <ApprovalPrompt
                label="Approve this local report?"
                detail="Synthetic evidence only. Approval enables a text download. Nothing is sent to a machine."
                decision={decision()}
                onDecide={decide}
              />
              <Show when={decision() === "approved"}>
                <Button onClick={download}>
                  <Icon name="download" />
                  Download report
                </Button>
              </Show>
              <Show when={decision() === "declined"}>
                <Button onClick={() => decide(undefined)}>Reconsider</Button>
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
                fallback={
                  <p>
                    The signal query timed out. A retry read the local buffer.
                  </p>
                }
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
              <p>
                Follow the recorded sequence. An earlier warning alone cannot
                establish a cause.
              </p>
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
  return (
    <div class="bb">
      <div class="bb-head">
        <div class="bb-brand">
          <i aria-hidden="true" />
          BLACKBOX <span>Incident recorder</span>
          <small>Synthetic data</small>
        </div>
        <div class="bb-select">
          <span class="bb-meta">Synthetic data</span>
          <select
            id="bb-theme"
            aria-label="Theme"
            onChange={(e) => {
              document.documentElement.dataset.theme = e.currentTarget.value;
            }}
          >
            <For each={["Ink", "Night", "Pop", "Mono"]}>
              {(theme) => (
                <option value={"overprint-" + theme.toLowerCase()}>
                  {theme}
                </option>
              )}
            </For>
          </select>
          <select
            aria-label="Recording"
            value={record().id}
            onChange={(e) =>
              choose(incidents.find((r) => r.id === e.currentTarget.value)!)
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
        </div>
      </div>
      <Show when={record()} keyed>
        {(r) => <Case record={r} />}
      </Show>
    </div>
  );
}
