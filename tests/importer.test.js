import { test } from "node:test";
import assert from "node:assert/strict";
import { parseTable, suggestMapping, toRecording } from "../src/importer.ts";

function importData(text, options = {}, machine = "") {
  const table = parseTable(text);
  return toRecording(
    table,
    { ...suggestMapping(table), ...options },
    "test",
    machine,
  );
}

test("Excel export handles BOM, CRLF, decimal commas, escaped quotes and multiline alarm messages", () => {
  const csv =
    "\uFEFFsep=;\r\nZeit;Vibration RMS (mm/s);Alarm\r\n" +
    '14:30:07,250;1,55;0\r\n\r\n14:30:07,500;1,6;"Drive ""A""; warning\r\n#21"\r\n';
  const r = importData(csv);
  assert.equal(r.machine, "Machine 1");
  assert.equal(r.cadence, 250);
  assert.deepEqual(r.labels, ["14:30:07.250", "14:30:07.500"]);
  assert.deepEqual(r.channels[0].values, [1.55, 1.6]);
  assert.equal(r.channels[0].unit, "mm/s");
  assert.deepEqual(r.events, [{ index: 1, text: 'Drive "A"; warning\r\n#21' }]);
});

test("CSV alias suggestions, arbitrary tags, unit conversions and machine filtering", () => {
  const csv =
    "Asset_ID\tCycle\ttimestamp_ms\tspindle_load_pct\tCoolant pressure [kPa]\tAlarmCode\tComment\n" +
    "A\t26\t0\t45\t525\t0\tOK\nB\t8\t0\t98\t120\tERR\tCheck\nA\t28\t400\t50\t300\tA8\t";
  const t = parseTable(csv);
  const m = suggestMapping(t);
  assert.deepEqual(
    [m.time, m.mode, m.machine, m.event],
    [2, "milliseconds", 0, 5],
  );
  assert.deepEqual(
    m.tags.map((c) => [c.column, c.name, c.unit]),
    [
      [1, "Cycle", ""],
      [3, "Spindle load", "%"],
      [4, "Coolant pressure", "kPa"],
    ],
  );
  assert.throws(() => toRecording(t, m, "test", ""), /one machine/);
  assert.throws(() => toRecording(t, m, "test", "X"), /No readings/);
  Object.assign(m.tags[2], { unit: "bar", scale: 0.01, offset: -0.25 });
  const r = toRecording(t, m, "test.csv", "A");
  assert.deepEqual(r.times, [0, 400]);
  assert.deepEqual(r.channels[2].values, [5, 2.75]);
  assert.equal(r.source, "test.csv");
  assert.equal(r.channels[2].header, "Coolant pressure [kPa]");
  assert.equal(r.quality.skipped, 0);
  assert.deepEqual(r.events, [{ index: 1, text: "A8" }]);
});

test("bracketed PLC timestamps are not mistaken for JSON and common engineering units are suggested", () => {
  const r = importData(
    "[Time],spindle_rpm,motor_temp_c,axis_a\n0,1200,29,0\n1,1500,31,1",
  );
  assert.deepEqual(
    r.channels.map((t) => [t.name, t.unit]),
    [
      ["Spindle speed", "rpm"],
      ["Motor temperature", "°C"],
      ["axis a", ""],
    ],
  );
});

test("sparse and duplicate samples retain the last valid value for each tag and independent alarm transitions", () => {
  const r = importData(
    [
      "ts,v,w,event",
      "2,3,,Alarm A",
      "0,2,1,normal",
      "bad,8,5,Bad timestamp",
      "1,2,4,Alarm A",
      "1,7,,Alarm B",
      "1,,11,Alarm B",
      "1,,,",
      "2,,5,Alarm B",
      "4,NaN,6,Clear",
      "7,3,0,Alarm A",
    ].join("\n"),
  );
  assert.deepEqual(r.times, [0, 1000, 2000, 4000, 7000]);
  assert.equal(r.cadence, 1500);
  assert.deepEqual(
    r.channels.map((c) => c.values),
    [
      [2, 7, 3, null, 3],
      [1, 11, 5, 6, 0],
    ],
  );
  assert.equal(r.quality.skipped, 1);
  assert.equal(r.quality.duplicates, 4);
  assert.equal(r.quality.missing, 1);
  assert.equal(r.quality.reordered, true);
  assert.deepEqual(r.events, [
    { index: 1, text: "Alarm A" },
    { index: 1, text: "Alarm B" },
    { index: 4, text: "Alarm A" },
  ]);
});

test("keeps absent, invalid, overflow and formula cells as gaps, never treats them as zero", () => {
  const r = importData(
    "time|A|B\n-2|-5.4e+2|1\n-1|4bar|TRUE\n0||-1\n1|=2+3|false\n2|1e999\n3|+4.5|0",
  );
  assert.deepEqual(r.channels[0].values, [-540, null, null, null, null, 4.5]);
  assert.deepEqual(r.channels[1].values, [1, 1, -1, 0, null, 0]);
  assert.equal(r.quality.missing, 5);
});

test("JSON snapshots merge object keys across rows without inherited properties, including hostile keys", () => {
  const text =
    '{"data":{"results":[{"timestamp":1700000000,"X":4,"__proto__":12,"fault":"<img>"}' +
    ',{"timestamp":1700000001,"X":null,"constructor":9,"run":false}]}}';
  const t = parseTable(text);
  assert.deepEqual(t.rows[1], ["1700000001", "", "", "", "9", "false"]);
  const r = importData(text);
  assert.deepEqual(r.labels, [
    "2023-11-14 22:13:20 UTC",
    "2023-11-14 22:13:21 UTC",
  ]);
  assert.deepEqual(r.events, [{ index: 0, text: "<img>" }]);
  assert.deepEqual(r.channels.at(-1).values, [null, 0]);
  const matrix = JSON.stringify({
    columns: ["time", "rpm"],
    rows: [
      [1700000000000, 30],
      [1700000001000, 35],
    ],
  });
  assert.deepEqual(importData(matrix).times, r.times);
});

test("calendar labels retain local dates, normalize explicit offsets and reject impossible calendar readings", () => {
  const r = importData(
    "ts,v\n2024-02-29T05:30:00.123+05:30,1\n2024-02-29T00:00:02Z,2\n2024-02-30T03:00:00Z,3\n2024-02-29T26:10:00Z,4",
  );
  assert.deepEqual(r.labels, [
    "2024-02-29 00:00:00.123 UTC",
    "2024-02-29 00:00:02 UTC",
  ]);
  assert.equal(r.quality.skipped, 2);
  assert.equal(r.cadence, 1877);
  assert.deepEqual(
    importData("ts,v\n23/12/2026 5:01 PM,1\n23/12/2026 5:02 PM,2").labels,
    ["2026-12-23 17:01:00", "2026-12-23 17:02:00"],
  );
  const ambiguous = "date,n\n01/02/2026,1\n02/03/2026,2";
  assert.throws(() => importData(ambiguous), /Ambiguous/);
  assert.equal(
    importData(ambiguous, { mode: "dmy" }).labels[0],
    "2026-02-01 00:00:00",
  );
  assert.equal(
    importData(ambiguous, { mode: "mdy" }).labels[0],
    "2026-01-02 00:00:00",
  );
  assert.equal(
    importData("date,n\n01/01/2026,1\n02/02/2026,2").labels[0],
    "2026-01-01 00:00:00",
  );
  assert.throws(() => importData("ts,v\n14:00:01,3\n0,7"), /Mixed/);
});

test("a midnight rollover preserves gaps, and elapsed seconds can start before the event", () => {
  const r = importData(
    "Time,rpm\n23:59:59.500,100\n00:00:00,0\n00:00:00.750,0",
  );
  assert.deepEqual(r.times, [86399500, 86400000, 86400750]);
  assert.equal(r.labels[2], "Day 2 · 00:00:00.750");
  assert.equal(r.quality.reordered, false);
  assert.ok(r.quality.warnings.some((w) => w.includes("midnight")));
  assert.deepEqual(
    importData("t,rpm\n-1.5,100\n0,0\n0.25,0", { mode: "seconds" }).times,
    [-1500, 0, 250],
  );
});

test("bad mappings produce actionable errors", () => {
  const t = parseTable("time,rpm,alarm,info\n0,1,AL3,hello\n1,4,0,ok");
  const m = suggestMapping(t);
  const load = (opts) => toRecording(t, { ...m, ...opts }, "test", "");
  assert.throws(() => load({ time: 8 }), /mapped columns/);
  assert.throws(() => load({ time: 1 }), /only be used once/);
  assert.throws(() => load({ tags: [] }), /12/);
  assert.throws(
    () => load({ tags: [{ ...m.tags[0], column: 3 }] }),
    /No numeric/,
  );
  assert.throws(() => load({ tags: [{ ...m.tags[0], scale: 0 }] }), /Scale/);
  assert.throws(
    () => load({ tags: [{ ...m.tags[0], offset: Infinity }] }),
    /offset/,
  );
  assert.throws(() => importData("time,v\n0,1\n0,3"), /distinct timestamps/);
  assert.throws(() => importData("time,v\nx,1\ny,3"), /valid timestamps/);
});

test("truncated, malformed and excessive inputs fail without partial imports", () => {
  for (const s of [
    "",
    "hello",
    "time,x,x\n0,1,2\n1,2,3",
    't,a\n1,"broken\n2,3',
    "t,a\n1,2\n2,3,4",
    "t,a\n0,1\n1,2\0",
    "[",
    "{}",
    '[{"n":[0,1]},{"n":1}]',
    "t,a\n0,1\n1," + "a".repeat(4100),
    "t,a\n" + "1,2\n".repeat(100001),
    "x".repeat(10 * 1024 * 1024 + 1),
  ])
    assert.throws(() => parseTable(s));
});
