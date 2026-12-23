import { test } from "node:test";
import assert from "node:assert/strict";
import {
  apiURL,
  decode,
  exportMap,
  LIMIT,
  pivotTable,
  readMap,
  snapshot,
  suggestPivot,
} from "../src/sources.ts";
import { parseTable, suggestMapping, toRecording } from "../src/importer.ts";

test("historian rows stay grouped by both timestamp and machine, including event-only rows", () => {
  const input = parseTable(
    [
      "Date_Time,Device ID,Tag-name,Measured value,Fault Code",
      "0,A,Load,42,",
      "0,B,Load,12,",
      "0,A,RPM,2400,A7",
      "0,A,RPM,2300,A7",
      "0,A,RPM,,",
      "0,A,,,B2",
      "1,A,Load,0,",
      "1,B,RPM,1800,",
      "2,A,,,C3",
    ].join("\n"),
  );
  const pivot = suggestPivot(input);
  assert.deepEqual(pivot, { time: 0, machine: 1, tag: 2, value: 3, event: 4 });
  const { table, duplicate } = pivotTable(input, pivot);
  assert.equal(duplicate, 1);
  assert.deepEqual(table.headers, [
    "Date_Time",
    "Device ID",
    "Fault Code",
    "Load",
    "RPM",
  ]);
  assert.deepEqual(table.rows, [
    ["0", "A", "A7 · B2", "42", "2300"],
    ["0", "B", "", "12", ""],
    ["1", "A", "", "0", ""],
    ["1", "B", "", "", "1800"],
    ["2", "A", "C3", "", ""],
  ]);
  assert.equal(suggestPivot(table), null);
  const recording = toRecording(
    table,
    suggestMapping(table),
    "historian.csv",
    "A",
  );
  assert.deepEqual(
    recording.channels.map((t) => t.values),
    [
      [42, 0, null],
      [2300, null, null],
    ],
  );
  assert.deepEqual(recording.events, [
    { index: 0, text: "A7 · B2" },
    { index: 2, text: "C3" },
  ]);
});

test("pivot rejects unavailable roles, blank tags, ambiguous names and sparse expansion beyond limits", () => {
  const input = parseTable("ts,signal,val\n0,temp,3\n1,temp,4");
  const pivot = suggestPivot(input);
  assert.deepEqual(pivot, {
    time: 0,
    tag: 1,
    value: 2,
    machine: null,
    event: null,
  });
  for (const role of [{ value: 0 }, { tag: -1 }, { machine: 3 }, { event: 2 }])
    assert.throws(
      () => pivotTable(input, { ...pivot, ...role }),
      /different columns/,
    );
  for (const [tag, error] of [
    ["", /no tag name/],
    ["ts", /conflicting column/],
  ])
    assert.throws(
      () => pivotTable({ ...input, rows: [["0", tag, "1"]] }, pivot),
      error,
    );
  for (const [count, tags] of [
    [256, 256],
    [5000, 200],
  ]) {
    const rows = Array.from({ length: count }, (_, i) => [
      String(i),
      "tag" + (i % tags),
      "1",
    ]);
    assert.throws(() => pivotTable({ ...input, rows }, pivot), /Too many/);
  }
});

test("exported recipes reuse named columns after reorder without including source readings or machine IDs", () => {
  const input = parseTable(
    "time_ms,machine,alarm,P\n0,Drill-Z,0,2738\n500,Drill-Z,JAM,2211",
  );
  const m = suggestMapping(input);
  Object.assign(m.tags[0], {
    name: "Coolant pressure",
    unit: "bar",
    scale: 0.01,
    offset: -1,
  });
  const saved = exportMap(input.headers, m, input.headers, null);
  assert.doesNotMatch(saved, /Drill-Z|2738|JAM|2211/);
  const next = parseTable(
    "machine,P,extra,time_ms,alarm\nPump-A,350,1,0,0\nPump-A,125,1,500,A2",
  );
  const { mapping, pivot } = readMap(saved, next);
  assert.equal(pivot, null);
  assert.deepEqual(mapping, {
    time: 3,
    mode: "milliseconds",
    machine: 0,
    event: 4,
    tags: [
      {
        column: 1,
        name: "Coolant pressure",
        unit: "bar",
        scale: 0.01,
        offset: -1,
      },
    ],
  });
  const r = toRecording(next, mapping, "next.csv", "Pump-A");
  assert.deepEqual(r.times, [0, 500]);
  assert.deepEqual(r.channels[0].values, [2.5, 0.25]);
});

test("long format recipes survive reordered raw fields and a new first-seen order of tag names", () => {
  const original = parseTable(
    "time,tag,value\n0,Temp,22\n0,Load,42\n1,Load,48",
  );
  const pivot = suggestPivot(original);
  const { table } = pivotTable(original, pivot);
  const saved = exportMap(
    table.headers,
    suggestMapping(table),
    original.headers,
    pivot,
  );
  const input = parseTable("value,tag,time\n88,Load,2\n27,Temp,2\n32,Temp,3");
  const restored = readMap(saved, input);
  assert.deepEqual(restored.pivot, {
    time: 2,
    tag: 1,
    value: 0,
    machine: null,
    event: null,
  });
  const wide = pivotTable(input, restored.pivot).table;
  const r = toRecording(wide, restored.mapping, "next.csv", "");
  assert.deepEqual(
    r.channels.map((t) => [t.name, t.values]),
    [
      ["Temp", [27, 32]],
      ["Load", [88, null]],
    ],
  );
  assert.throws(
    () => readMap(saved, parseTable("time,tag,value\n0,Temp,1\n1,Temp,2")),
    /Load/,
  );
});

test("invalid recipes fail before import instead of silently reassigning data", () => {
  const input = parseTable("time,x\n0,2\n1,3");
  const saved = exportMap(
    input.headers,
    suggestMapping(input),
    input.headers,
    null,
  );
  const parsed = JSON.parse(saved);
  const load = (patch) =>
    readMap(JSON.stringify({ ...parsed, ...patch }), input);
  assert.throws(() => readMap("invalid", input), /JSON/);
  for (const patch of [
    { format: "other" },
    { mode: "other" },
    { tags: [] },
    { tags: Array(13).fill(parsed.tags[0]) },
  ])
    assert.throws(() => load(patch), /Invalid mapping/);
  for (const patch of [
    { name: "" },
    { unit: 1 },
    { scale: 0 },
    { scale: "2" },
    { offset: null },
  ])
    assert.throws(
      () => load({ tags: [{ ...parsed.tags[0], ...patch }] }),
      /conversions/,
    );
  assert.throws(() => load({ machine: "x" }), /one role/);
  assert.throws(() => load({ time: "missing" }), /Missing or ambiguous/);
  assert.throws(
    () => readMap(saved, { ...input, headers: ["time", "x", "x"] }),
    /ambiguous/,
  );
});

test("UTF-8 and both byte orders of UTF-16 decode with BOMs and enforce the byte limit", () => {
  const text = "time,°C\n0,28\n1,29";
  const le = Buffer.from("\uFEFF" + text, "utf16le");
  for (const bytes of [
    Buffer.from(text),
    Buffer.from("\uFEFF" + text),
    le,
    Buffer.from(le).swap16(),
  ])
    assert.equal(decode(bytes), text);
  assert.throws(() => decode(Uint8Array.of(0xc3, 0x28)), /UTF-8/);
  assert.throws(() => decode(Uint8Array.of(0xff, 0xfe, 0x31)), /UTF-16/);
  assert.equal(LIMIT, 10 * 1024 ** 2);
  assert.throws(() => decode(new Uint8Array(LIMIT + 1)), /10 MiB/);
});

const endpoint = "https://example.test/readings?limit=30";
test("only full HTTPS endpoints without credentials, token parameters or fragments are accepted", () => {
  assert.equal(apiURL("  " + endpoint + " ").href, endpoint);
  for (const address of [
    "relative/path",
    "file:///export.csv",
    "http://example.test/data",
    "https://a:b@example.test/",
    endpoint + "#secret",
    endpoint + "&API_KEY=123",
    endpoint + "&access_%74oken=123",
    endpoint + "&Signature=123",
    endpoint + "&sig=123",
    endpoint + "&password=123",
  ])
    assert.throws(() => apiURL(address));
});

// All fetches are intercepted, including the case where a URL was changed
// after validation. None of these tests need network access.
test("one credential-free request decodes UTF-8 split between response chunks", async (t) => {
  const signal = new AbortController().signal;
  const csv = "time,°C\n0,24\n1,29";
  const bytes = new TextEncoder().encode(csv);
  const stub = t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(bytes.slice(0, 6));
            c.enqueue(bytes.slice(6));
            c.close();
          },
        }),
        { headers: { "content-type": "text/csv" } },
      ),
  );
  assert.equal(await snapshot(apiURL(endpoint), signal), csv);
  assert.equal(stub.mock.callCount(), 1);
  const [url, options] = stub.mock.calls[0].arguments;
  assert.equal(url.href, endpoint);
  assert.deepEqual(options, {
    method: "GET",
    mode: "cors",
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
    cache: "no-store",
    signal,
  });
  const changed = apiURL(endpoint);
  changed.username = "user";
  await assert.rejects(snapshot(changed, signal));
  assert.equal(stub.mock.callCount(), 1);
});

test("response failures, non-data media, network issues and cancellations never become recordings", async (t) => {
  const controller = new AbortController();
  let response;
  t.mock.method(globalThis, "fetch", async () => {
    if (!response) throw Error("private network detail");
    return response;
  });
  const get = () => snapshot(apiURL(endpoint), controller.signal);
  for (const status of [204, 401, 503]) {
    response = new Response(null, { status });
    await assert.rejects(get(), new RegExp("HTTP " + status));
  }
  for (const type of [
    "text/html; charset=utf-8",
    "image/png",
    "application/pdf",
  ]) {
    response = new Response("bad body", { headers: { "content-type": type } });
    await assert.rejects(get(), /page or binary/);
  }
  response = null;
  await assert.rejects(get(), /CORS/);
  controller.abort();
  await assert.rejects(get(), /stopped or timed out/);
});

test("declared and actual bytes are capped, including a stream with an understated length", async (t) => {
  let response;
  t.mock.method(globalThis, "fetch", async () => response);
  for (const length of [LIMIT + 1, 1]) {
    let cancelled = false;
    response = new Response(
      new ReadableStream({
        start(c) {
          c.enqueue(new Uint8Array(1));
          if (length === 1) c.enqueue(new Uint8Array(LIMIT));
        },
        cancel() {
          cancelled = true;
        },
      }),
      { headers: { "content-length": String(length) } },
    );
    await assert.rejects(
      snapshot(apiURL(endpoint), new AbortController().signal),
      /10 MiB/,
    );
    assert.equal(cancelled, true);
  }
});

test("historian rows with different inactive states never create a combined fault", () => {
  const raw = parseTable(
    "time,tag,value,event\n0,A,2,0\n0,B,3,OK\n1,A,4,X2\n1,B,4,normal",
  );
  const { table } = pivotTable(raw, suggestPivot(raw));
  assert.deepEqual(
    toRecording(table, suggestMapping(table), "long.csv", "").events,
    [{ index: 1, text: "X2" }],
  );
});
