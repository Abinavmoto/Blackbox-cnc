import test from "node:test";
import assert from "node:assert/strict";
import { incidents } from "../src/recorder.ts";

for (const recording of incidents) {
  const { machine, start, end, samples, events, checks, lead } = recording;
  test(machine + " has one continuous minute including the final trip", () => {
    const second = (time) => Date.parse("1970-01-01T" + time + "Z") / 1000;
    assert.equal(samples.length, 61);
    assert.equal(second(end) - second(start), 60);
    samples.forEach((sample, t) => {
      assert.equal(sample.t, t);
      assert.equal(second(sample.time), second(start) + t);
      for (const key of [
        "pressure",
        "load",
        "temperature",
        "rpm",
        "vibration",
      ]) {
        assert.ok(
          Number.isFinite(sample[key]) && sample[key] > 0,
          key + " @ " + t,
        );
      }
    });
  });

  test(
    machine + " events and investigation steps cite recorded evidence",
    () => {
      assert.equal(events[0].t, 0);
      assert.equal(events.at(-1).t, 60);
      assert.equal(events.at(-1).severity, "critical");
      assert.equal(events.filter((e) => e.severity === "critical").length, 1);
      assert.equal(events.find((e) => e.severity === "warning").t, 60 - lead);
      events.forEach((event, i) => {
        if (i > 0) assert.ok(event.t > events[i - 1].t);
        assert.equal(samples[event.t].time, event.time);
        assert.ok(
          event.detail.includes(String(samples[event.t][event.signal])),
        );
      });
      assert.equal(checks.length, 3);
      assert.equal(checks[0].t, 60);
      assert.equal(checks[1].t, 60 - lead);
      for (const check of checks) {
        assert.equal(events.find((e) => e.t === check.t).detail, check.detail);
      }
    },
  );
}

test("CNC-07 pressure falls 18 s before the overload", () => {
  const { end, samples, lead } = incidents[0];
  assert.equal(end, "14:32:07");
  assert.equal(lead, 18);
  assert.equal(
    samples.findIndex((frame) => frame.pressure < 4),
    42,
  );
  assert.ok(samples.slice(42).every((frame) => frame.pressure < 4));
  assert.ok(samples[42].load < 70);
  assert.ok(samples.slice(0, 60).every((frame) => frame.load < 120));
  assert.ok(samples[60].load >= 120);
});

test("CNC-12 vibration rises despite stable pressure and ordinary load", () => {
  const { samples, lead } = incidents[1];
  assert.equal(lead, 11);
  assert.ok(samples.every((frame) => frame.pressure >= 5 && frame.load < 100));
  assert.equal(
    samples.findIndex((frame) => frame.vibration > 4),
    49,
  );
  assert.equal(
    samples.findIndex((frame) => frame.vibration > 11),
    60,
  );
});

test("reloading the recorder reproduces both traces", async () => {
  const replay = await import("../src/recorder.ts?replay");
  assert.deepEqual(replay.incidents, incidents);
});
