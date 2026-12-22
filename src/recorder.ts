// Fictional CNC recordings sampled once a second. The final frame captures
// the trip, before the spindle coasts down. No machine connection is used.
export type Signal = "pressure" | "load" | "vibration" | "temperature" | "rpm";
export type Sample = Record<Signal, number> & { t: number; time: string };

export interface EventRecord {
  t: number;
  time: string;
  signal: Signal;
  severity: "info" | "warning" | "critical";
  title: string;
  detail: string;
}

export interface Check {
  tool: string;
  title: string;
  detail: string;
  t: number;
}

export interface Incident {
  id: string;
  machine: string;
  title: string;
  start: string;
  end: string;
  samples: Sample[];
  events: EventRecord[];
  checks: Check[];
  lead: number;
  finding: string;
  next: string;
}

const tenth = (x: number) => Math.round(x * 10) / 10;
const ramp = (x: number, width: number) => Math.min(1, Math.max(0, x / width));

function capture(coolant: boolean, t: number): Sample {
  const start = coolant ? 14 * 3600 + 31 * 60 + 7 : 9 * 3600 + 12 * 60 + 18;
  const time = new Date((start + t) * 1000).toISOString().slice(11, 19);
  const phase = coolant ? t : t + 13;
  const cut = Math.sin(0.4 * phase) + 0.52 * Math.sin(1.8 * phase);
  const ripple = Math.sin(2.5 * phase);
  const loss = coolant && t >= 42 ? 0.55 + 0.45 * ramp(t - 42, 4) : 0;
  const chatter = !coolant && t >= 49 ? 0.35 + 0.65 * ramp(t - 49, 11) : 0;
  const strain = coolant ? ramp(t - 46, 14) : 0.31 * chatter;
  return {
    t,
    time,
    pressure: tenth(5.2 + 0.08 * cut + 0.06 * ripple - 3.8 * loss),
    load: Math.round(58 + 4 * cut + 2 * ripple + 66 * strain),
    vibration: tenth(
      1.7 + 0.16 * cut + 0.1 * ripple + 2.6 * strain + 9 * chatter,
    ),
    temperature: tenth(46.4 + 0.015 * t + 0.08 * cut + 1.2 * strain),
    rpm: Math.round(3600 + 5 * cut - 165 * strain ** 3),
  };
}

function recording(coolant: boolean): Incident {
  const samples = Array.from({ length: 61 }, (_, t) => capture(coolant, t));
  const events: EventRecord[] = [];
  const mark = (
    t: number,
    signal: Signal,
    severity: EventRecord["severity"],
    title: string,
    detail: string,
  ) =>
    events.push({ t, time: samples[t].time, signal, severity, title, detail });

  const first = samples[0];
  const last = samples[60];
  const onset = samples.findIndex((s) => s.pressure < 4 || s.vibration > 4);
  if (onset < 1) throw new Error("Expected a warning after steady operation");
  const before = samples[onset - 1];
  const change = samples[onset];
  const lead = last.t - onset;
  const title = coolant ? "Spindle overload" : "Vibration trip";
  mark(
    0,
    "rpm",
    "info",
    "Steady cut",
    first.rpm + " rpm at " + first.load + "% load.",
  );
  if (coolant) {
    mark(
      onset,
      "pressure",
      "warning",
      "Coolant pressure drops",
      `Pressure falls from ${before.pressure} to ${change.pressure} bar in one second.`,
    );
    mark(
      50,
      "load",
      "warning",
      "Spindle load rises",
      `Load reaches ${samples[50].load}% while pressure stays low at ${samples[50].pressure} bar.`,
    );
    mark(
      56,
      "rpm",
      "warning",
      "Spindle slows",
      `Speed falls to ${samples[56].rpm} rpm against a 3,600 rpm target.`,
    );
    mark(60, "load", "critical", title, `Drive trips at ${last.load}% load.`);
  } else {
    mark(
      onset,
      "vibration",
      "warning",
      "Vibration jumps",
      `RMS rises from ${before.vibration} to ${change.vibration} mm/s in one second.`,
    );
    mark(
      53,
      "pressure",
      "info",
      "Coolant steady",
      `Pressure holds at ${samples[53].pressure} bar despite rising vibration.`,
    );
    mark(
      57,
      "load",
      "warning",
      "Load increases",
      `Load reaches ${samples[57].load}% at ${samples[57].rpm} rpm.`,
    );
    mark(
      60,
      "vibration",
      "critical",
      title,
      `Drive trips at ${last.vibration} mm/s RMS with ${last.load}% load.`,
    );
  }
  const finding = coolant
    ? `Coolant pressure fell ${lead} s before the overload. The trace suggests a coolant delivery issue but cannot identify the failed part.`
    : `Vibration rose ${lead} s before the trip. Coolant pressure stayed steady. The trace cannot isolate the source of vibration.`;
  const next = coolant
    ? "Request a maintenance check of coolant flow, filter condition and pressure sensor readings."
    : "Request a maintenance check of the tool, workholding and vibration sensor mounting.";
  const step = (tool: string, title: string, event: EventRecord): Check => ({
    tool,
    title,
    t: event.t,
    detail: event.detail,
  });
  const checks = [
    step("read_alarm", "Locate the trip", events[4]),
    step("scan_signals", "Find the first change", events[1]),
    step("align_traces", "Compare signals", events[2]),
  ];
  return {
    id: coolant ? "coolant" : "vibration",
    machine: coolant ? "CNC-07" : "CNC-12",
    title,
    start: first.time,
    end: last.time,
    lead,
    samples,
    events,
    checks,
    finding,
    next,
  };
}

export const incidents: Incident[] = [recording(true), recording(false)];

// A rule fires on the final sample in a run, never retroactively.
export function firstAlert(
  r: Incident,
  channel: "pressure" | "vibration",
  threshold: number,
  count: number,
) {
  let streak = 0;
  for (const frame of r.samples) {
    const hit =
      channel === "pressure"
        ? frame.pressure < threshold
        : frame.vibration > threshold;
    streak = hit ? streak + 1 : 0;
    if (streak >= count) return frame;
  }
}
