import type { Recording } from "./data-types";

/** All indices are absolute positions in the imported recording, both ends inclusive. */
export interface Analysis {
  start: number;
  end: number;
  baselineEnd: number;
  /** First sample after each observed time gap. */
  gaps: number[];
  stats: Stat[];
  changes: Change[];
}

export interface Stat {
  channel: number;
  count: number;
  missing: number;
  min: number | null;
  max: number | null;
  mean: number | null;
  baseline: number | null;
  tolerance: number | null;
  reason: string;
}

export interface Change {
  channel: number;
  /** First outside reading in the sustained run, known retrospectively. */
  index: number;
  /** Reading at which the sustained run could first be confirmed. */
  confirmed: number;
  value: number;
  baseline: number;
  leadMs: number;
  direction: "up" | "down";
}

export interface Rule {
  channel: number;
  op: "<" | ">" | "<=" | ">=";
  threshold: number;
  count: number;
}

function checkWindow(data: Recording, start: number, end: number) {
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end >= data.times.length ||
    start > end
  ) {
    throw new RangeError("Choose a valid range of recorded samples.");
  }
}

const isReading = (n: number | null): n is number => Number.isFinite(n);
const gapAt = (data: Recording, i: number) =>
  data.cadence > 0 && data.times[i] - data.times[i - 1] > 3 * data.cadence;

function median(numbers: number[]) {
  numbers.sort((a, b) => a - b);
  const mid = Math.floor(numbers.length / 2);
  if (numbers.length % 2) return numbers[mid];
  const a = numbers[mid - 1],
    b = numbers[mid];
  return a === b ? a : a / 2 + b / 2;
}

// Avoid presenting a continuation of a steady ramp as an abrupt event.
// Require several steps so a single spike or switch cannot qualify as a ramp.
function trending(values: number[]) {
  let distance = 0,
    steps = 0;
  for (let i = 1; i < values.length; i++) {
    const change = Math.abs(values[i] - values[i - 1]);
    if (change > 0) steps++;
    distance += change;
  }
  return steps >= 3 && Math.abs(values.at(-1)! - values[0]) >= 0.85 * distance;
}

/** Retrospective comparison against the start of the selected time span.
 * Uses observed samples only. Means and medians are per reading, not time weighted.
 */
export function investigate(
  data: Recording,
  start: number,
  end: number,
): Analysis {
  checkWindow(data, start, end);
  const { times } = data;
  const baselineUntil = times[start] + (times[end] - times[start]) / 5;
  let baselineEnd = Math.min(end, start + 4);
  const gaps: number[] = [],
    changes: Change[] = [];
  for (let i = start + 1; i <= end; i++) {
    if (times[i] <= baselineUntil) baselineEnd = Math.max(baselineEnd, i);
    if (gapAt(data, i)) gaps.push(i);
  }

  const stats = data.channels.map(({ values }, channel): Stat => {
    let min = Infinity,
      max = -Infinity,
      mean = 0,
      count = 0;
    const initial: number[] = [];
    for (let i = start; i <= end; i++) {
      const value = values[i];
      if (!isReading(value)) continue;
      min = Math.min(min, value);
      max = Math.max(max, value);
      count++;
      const delta = value - mean;
      mean = Number.isFinite(delta)
        ? mean + delta / count
        : mean * ((count - 1) / count) + value / count;
      if (i <= baselineEnd) initial.push(value);
    }
    const stat: Stat = {
      channel,
      count,
      missing: end - start + 1 - count,
      min: count ? min : null,
      max: count ? max : null,
      mean: count ? mean : null,
      baseline: null,
      tolerance: null,
      reason: "",
    };
    if (
      initial.length < 5 ||
      initial.length < (baselineEnd - start + 1) * 0.75
    ) {
      stat.reason = "Need at least 5 baseline readings and 75% coverage.";
    } else if (gaps.length && gaps[0] <= baselineEnd) {
      stat.reason = "Time gap in the baseline. Try a shorter window.";
    } else if (trending(initial)) {
      stat.reason =
        "The baseline is already trending. Select a steadier start.";
    }
    if (stat.reason) return stat;

    const baseline = median(initial);
    const mad = median(initial.map((v) => Math.abs(v - baseline)));
    // A relative floor prevents tiny fluctuations in a flat reference from
    // producing spurious shifts. This is a review heuristic, not a machine limit.
    const tolerance = Math.max(
      4 * 1.4826 * mad,
      0.02 * Math.abs(baseline),
      Number.EPSILON,
    );
    stat.baseline = baseline;
    if (!Number.isFinite(tolerance)) {
      stat.reason = "Signal range too wide. Check tag scaling.";
      return stat;
    }
    stat.tolerance = tolerance;
    let run = 0,
      sign = 0,
      validRun = 0,
      enough = false;
    for (let i = baselineEnd + 1; i <= end; i++) {
      const value = values[i];
      if (!isReading(value) || gapAt(data, i)) {
        run = validRun = 0;
        if (!isReading(value)) continue;
      }
      if (++validRun >= 3) enough = true;
      const direction =
        value > baseline + tolerance
          ? 1
          : value < baseline - tolerance
            ? -1
            : 0;
      run = !direction ? 0 : direction === sign ? run + 1 : 1;
      sign = direction;
      if (run === 3) {
        const index = i - 2;
        changes.push({
          channel,
          index,
          confirmed: i,
          value: values[index]!,
          baseline,
          direction: sign > 0 ? "up" : "down",
          leadMs: times[end] - times[index],
        });
        return stat;
      }
    }
    stat.reason = enough
      ? "No sustained shift in the available readings."
      : "Need 3 consecutive readings after the baseline.";
    return stat;
  });
  changes.sort((a, b) => a.index - b.index || a.channel - b.channel);
  return { start, end, baselineEnd, gaps, stats, changes };
}

function validRule(data: Recording, rule: Rule) {
  return (
    Number.isInteger(rule.channel) &&
    Boolean(data.channels[rule.channel]) &&
    Number.isFinite(rule.threshold) &&
    Number.isInteger(rule.count) &&
    rule.count > 0 &&
    ["<", ">", "<=", ">="].includes(rule.op)
  );
}

/** Returns the confirming row. A break in coverage restarts the streak. */
export function testRule(
  data: Recording,
  start: number,
  end: number,
  rule: Rule,
): number | null {
  checkWindow(data, start, end);
  if (!validRule(data, rule)) return null;
  const { values } = data.channels[rule.channel];
  const { op, threshold, count } = rule;
  let run = 0;
  for (let i = start; i <= end; i++) {
    if (i > start && gapAt(data, i)) run = 0;
    const n = values[i];
    const hit =
      isReading(n) &&
      (op === "<"
        ? n < threshold
        : op === ">"
          ? n > threshold
          : op === "<="
            ? n <= threshold
            : n >= threshold);
    run = hit ? run + 1 : 0;
    if (run === count) return i;
  }
  return null;
}

const line = (text: string) =>
  text
    .replace(/[\x00-\x1F\x7F-\x9F\u2028\u2029\u202A-\u202E\u2066-\u2069]/g, " ")
    .trim();
function quantity(value: number | null) {
  if (value === null) return "missing";
  const rounded = Number(value.toPrecision(10));
  return String(Number.isFinite(rounded) ? rounded : value);
}
const duration = (ms: number) => quantity(ms / 1000) + " s";

// Saved incident files should not carry query strings, credentials or API paths.
function sourceLabel(source: string) {
  if (!/^https?:\/\//i.test(source.trim())) return line(source);
  try {
    return new URL(source).origin;
  } catch {
    return "API snapshot";
  }
}

/** Text only. No ambient state, network requests or timestamps from the host. */
export function makeReport(
  data: Recording,
  analysis: Analysis,
  notes = "",
  rule?: Rule,
): string {
  const { start, end, gaps, baselineEnd, changes, stats } = analysis;
  const { quality, times, channels } = data;
  const time = (i: number) =>
    line(data.labels[i]) + " (sample " + (i + 1) + ")";
  const tagName = (channel: number) => {
    const { name, unit } = channels[channel];
    return line(name) + (unit ? " [" + line(unit) + "]" : "");
  };
  const out = [
    "BLACKBOX / Incident review",
    "Source: " + sourceLabel(data.source),
    "Machine: " + line(data.machine),
    "Window: " + time(start) + " to " + time(end),
    "Selected incident: " + time(end),
    "Duration: " +
      duration(times[end] - times[start]) +
      " across " +
      (end - start + 1) +
      " samples",
    "Recording cadence (median): " + duration(data.cadence),
    "Import: " +
      quality.skipped +
      " skipped rows, " +
      quality.duplicates +
      " duplicate timestamps, " +
      quality.missing +
      " missing values, reordered: " +
      (quality.reordered ? "yes" : "no"),
    ...quality.warnings.map((warning) => "Import note: " + line(warning)),
    "Window gaps (>3 × cadence): " + gaps.length,
  ];
  for (const i of gaps.slice(0, 20)) {
    out.push(
      "  " +
        time(i - 1) +
        " to " +
        time(i) +
        " / " +
        duration(times[i] - times[i - 1]),
    );
  }
  if (gaps.length > 20) out.push("  Only the first 20 gaps are listed.");

  out.push(
    "",
    "Observed shifts",
    "The reference covers the first 20% of elapsed time, with at least five rows when available.",
    "Reference ends at " + time(baselineEnd) + ".",
    "A usable baseline needs 5 valid samples, at least 75% coverage, no time gaps and no clear ramp.",
    "Three consecutive readings must lie outside the same side of the reference band.",
    "Band half-width is the greater of 4 × 1.4826 × median absolute deviation and 2% of the absolute median, with a floating-point floor.",
    "Missing values and gaps break consecutive runs. The first observed change can follow a gap.",
    "A shift can reflect normal operation. Timing is measured from the first outside reading, before confirmation.",
    "These are timing clues only. The readings cannot establish cause or predict a failure.",
  );
  if (!changes.length)
    out.push(
      "No sustained shift identified. See coverage and per-tag notes below.",
    );
  for (const c of changes) {
    out.push(
      "- " +
        tagName(c.channel) +
        " " +
        c.direction +
        " at " +
        time(c.index) +
        " / " +
        duration(c.leadMs) +
        " before selected incident",
      "  Baseline median " +
        quantity(c.baseline) +
        ", observed " +
        quantity(c.value) +
        ", confirmed " +
        time(c.confirmed) +
        " at " +
        quantity(channels[c.channel].values[c.confirmed]),
    );
  }

  out.push(
    "",
    "Mapped tags and window statistics (each valid reading has equal weight)",
  );
  for (const s of stats) {
    const tag = channels[s.channel];
    out.push(
      "- " +
        tagName(s.channel) +
        " from column " +
        (tag.column + 1) +
        " (" +
        line(tag.header) +
        ")" +
        " / raw × " +
        tag.scale +
        " + (" +
        tag.offset +
        ")",
      "  Valid " +
        s.count +
        ", missing " +
        s.missing +
        ", min " +
        quantity(s.min) +
        ", max " +
        quantity(s.max) +
        ", mean " +
        quantity(s.mean) +
        ", at incident " +
        quantity(tag.values[end]),
    );
    if (s.baseline !== null && s.tolerance !== null) {
      out.push(
        "  Baseline median " +
          quantity(s.baseline) +
          " ± " +
          quantity(s.tolerance),
      );
    }
    if (s.reason) out.push("  " + s.reason);
  }

  if (rule && validRule(data, rule)) {
    const hit = testRule(data, start, end, rule);
    out.push(
      "",
      "Threshold replay",
      tagName(rule.channel) +
        " " +
        rule.op +
        " " +
        rule.threshold +
        " for " +
        rule.count +
        " consecutive reading(s)",
      hit === null
        ? "No match in this window."
        : "First confirmed at " +
            time(hit) +
            " with " +
            quantity(channels[rule.channel].values[hit]) +
            " / " +
            duration(times[end] - times[hit]) +
            " before selected incident.",
    );
  }

  const events = data.events.filter((e) => e.index >= start && e.index <= end);
  out.push("", "Recorded events in window: " + events.length);
  if (events.length > 100) out.push("Only the last 100 events are listed.");
  for (const e of events.slice(-100))
    out.push("- " + time(e.index) + " / " + line(e.text));

  if (notes.trim())
    out.push(
      "",
      "Investigator notes",
      ...notes
        .trim()
        .split(/\r\n?|\n/)
        .map((n) => "  " + line(n)),
    );
  return out.join("\n") + "\n";
}
