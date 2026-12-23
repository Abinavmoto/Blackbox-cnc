import test from "node:test";
import assert from "node:assert/strict";
import { investigate, makeReport, testRule } from "../src/investigate.ts";

function trace(series, times = series[0].map((_, i) => i * 1000)) {
  return {
    source: "week.csv",
    machine: "Mill 1",
    times,
    labels: times.map((ms) => ms / 1000 + "s"),
    channels: series.map((values, i) => ({
      name: "Sensor " + i,
      header: "DB10." + i,
      unit: "bar",
      column: i + 1,
      scale: 0.1,
      offset: -1,
      values,
    })),
    events: [],
    cadence: 1000,
    quality: {
      skipped: 0,
      duplicates: 0,
      reordered: false,
      missing: 0,
      warnings: [],
    },
  };
}
const steady = (v, count = 5) => Array(count).fill(v);
const rule = { channel: 0, op: "<", threshold: 4, count: 3 };

test("uses the selected interval, sorts changes and distinguishes onset from confirmation", () => {
  const data = trace(
    [
      [99, ...steady(5), 5, 3, 2, 1, 0, 99],
      [99, ...steady(80), 100, 110, 100, 80, 80, 99],
    ],
    [0, 1000, 2100, 3200, 4450, 4900, 5700, 6010, 7120, 8110, 9240, 10500],
  );
  const result = investigate(data, 1, 10);
  assert.equal(result.baselineEnd, 5);
  assert.deepEqual(result.changes, [
    {
      channel: 1,
      index: 6,
      confirmed: 8,
      value: 100,
      baseline: 80,
      direction: "up",
      leadMs: 3540,
    },
    {
      channel: 0,
      index: 7,
      confirmed: 9,
      value: 3,
      baseline: 5,
      direction: "down",
      leadMs: 3230,
    },
  ]);
  assert.equal(result.stats[0].max, 5);
  assert.equal(result.stats[0].min, 0);
  assert.equal(result.stats[0].count, 10);
  assert.ok(Math.abs(result.stats[0].mean - 3.6) < 1e-10);
  assert.equal(testRule(data, 1, 10, rule), 9);
  assert.equal(testRule(data, 1, 8, rule), null);
  assert.equal(testRule(data, 8, 10, rule), 10);
});

test("baseline is time-based and does not look at readings beyond the incident", () => {
  const times = Array.from({ length: 26 }, (_, i) =>
    i <= 10 ? 100 * i : (i - 9) * 1000,
  );
  const data = trace([[...steady(5, 11), ...steady(1, 15)]], times);
  const result = investigate(data, 0, 14);
  assert.equal(result.baselineEnd, 10);
  assert.equal(result.changes[0].index, 11);
  assert.equal(result.changes[0].leadMs, 3000);
  assert.equal(investigate(data, 0, 12).changes.length, 0);
});

test("does not flag quiet, within-band, noisy, single-spike, alternating or ramp signals", () => {
  const data = trace([
    steady(0, 10),
    [...steady(100), 102, 102, 102, 98, 98],
    [10, 8, 12, 11, 9, 11, 12, 10, 8, 9],
    [...steady(1), 100, 1, 1, 1, 1],
    [...steady(5), 8, 3, 8, 3, 8],
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  ]);
  const { changes, stats } = investigate(data, 0, 9);
  assert.deepEqual(changes, []);
  assert.match(stats[5].reason, /trending/);
  assert.equal(stats[1].tolerance, 2);
  assert.equal(stats[2].baseline, 10);
  assert.equal(stats[2].tolerance, 4 * 1.4826);
});

test("missing readings do not act as zeros or allow a streak to continue", () => {
  const data = trace([[...steady(5), 1, 1, null, 1, 1, 1], steady(null, 11)]);
  const result = investigate(data, 0, 10);
  assert.equal(result.stats[0].count, 10);
  assert.equal(result.stats[0].missing, 1);
  assert.equal(result.stats[0].min, 1);
  assert.equal(result.stats[1].baseline, null);
  assert.equal(result.stats[1].min, null);
  assert.equal(result.stats[1].max, null);
  assert.equal(result.stats[1].mean, null);
  assert.match(result.stats[1].reason, /baseline/);
  assert.equal(result.changes[0].index, 8);
  assert.equal(testRule(data, 0, 10, rule), 10);
  assert.equal(testRule(data, 0, 9, rule), null);
});

test("short windows and unrepresentative baselines still provide measurements", () => {
  const data = trace([[5, null, null, 5, 5, 1, 1, 1]]);
  for (const end of [0, 3, 7]) {
    const result = investigate(data, 0, end);
    assert.deepEqual(result.changes, []);
    assert.ok(result.stats[0].reason);
    assert.equal(result.stats[0].max, 5);
  }
  const tooFew = investigate(trace([[...steady(5), 1, 1]]), 0, 6);
  assert.match(tooFew.stats[0].reason, /3 consecutive/);
  assert.throws(() => investigate(data, -1, 0), RangeError);
  assert.throws(() => investigate(data, 3, 2), RangeError);
  assert.throws(() => investigate(data, 0, data.times.length), RangeError);
});

test("gaps strictly over three intervals split runs, including the first post-gap sample", () => {
  const times = [0, 1000, 2000, 3000, 4000, 5000, 8000, 11001, 11999, 13000];
  const data = trace([[...steady(5), 1, 1, 2, 2, 2]], times);
  const result = investigate(data, 0, 9);
  assert.deepEqual(result.gaps, [7]);
  assert.equal(result.changes[0].index, 7);
  assert.equal(result.changes[0].confirmed, 9);
  assert.equal(testRule(data, 0, 9, rule), 9);
  assert.equal(testRule(data, 0, 9, { ...rule, count: 2 }), 6);
  const gapInBaseline = investigate(data, 4, 9);
  assert.match(gapInBaseline.stats[0].reason, /gap/i);
});

test("manual rules handle strictness, zero values, equality, invalid input and missing data", () => {
  const data = trace([[null, 4, 4, 0, 0, 7, 7]]);
  for (const [op, index] of [
    ["<", 4],
    ["<=", 2],
    [">=", 2],
    [">", 6],
  ]) {
    assert.equal(testRule(data, 0, 6, { ...rule, op, count: 2 }), index);
  }
  for (const patch of [
    { count: 0 },
    { count: 1.5 },
    { threshold: NaN },
    { channel: -1 },
    { op: "?" },
  ])
    assert.equal(testRule(data, 0, 6, { ...rule, ...patch }), null);
});

test("report contains observed times, calibrated tags, gaps, rule timing, provenance and notes", () => {
  const data = trace([[...steady(5), 1, 1, 1, 1, null, 42]]);
  data.source = "https://example.org/snapshots/private?token=private";
  data.machine = "Mill 1\nforged heading";
  data.quality.missing = 1;
  data.events = [
    { index: 9, text: "Operator stop" },
    { index: 10, text: "Future event" },
  ];
  const result = investigate(data, 0, 9);
  const report = makeReport(data, result, "Follow up\nCheck signal", rule);
  assert.match(report, /Machine: Mill 1 forged heading/);
  assert.match(report, /DB10\.0.*raw × 0\.1.*-1/);
  assert.match(report, /Sensor 0 \[bar\] down at 5s.*4 s before/);
  assert.match(report, /First confirmed at 7s.*2 s before/);
  assert.match(report, /at incident missing/);
  assert.match(report, /Operator stop/);
  assert.match(report, /Follow up\n  Check signal/);
  assert.match(report, /cannot establish cause/);
  assert.doesNotMatch(report, /private|Future event|undefined|NaN|Infinity/);
});

test("does not flag readings exactly at the 2% floor or retroactively count a rule", () => {
  const data = trace([[...steady(1), 1.02, 1.02, 1.02, 1.05, 1.05, 1.05]]);
  assert.equal(investigate(data, 0, 10).changes[0].index, 8);
  assert.equal(
    testRule(data, 0, 10, { ...rule, threshold: 1.02, op: ">" }),
    10,
  );
  assert.equal(
    testRule(data, 0, 10, { ...rule, threshold: 1.02, op: ">=" }),
    7,
  );
});

test("extreme finite readings keep a finite mean and produce readable reports", () => {
  const max = Number.MAX_VALUE;
  const data = trace([[...steady(max), ...steady(-max)]]);
  const result = investigate(data, 0, 9);
  assert.ok(Number.isFinite(result.stats[0].mean));
  assert.doesNotMatch(makeReport(data, result), /Infinity|NaN/);
});
