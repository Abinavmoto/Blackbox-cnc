import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
const url = new URL("../docs/index.html", import.meta.url).href;

let browser;
before(async () => {
  browser = await chromium.launch({ channel: "chromium" });
});
after(async () => {
  await browser?.close();
});

async function openRecorder(t, width = 1320) {
  const page = await browser.newPage({
    viewport: { width, height: 844 },
    reducedMotion: "reduce",
    offline: true,
    hasTouch: width < 600,
    isMobile: width < 600,
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (/^https?:/.test(request.url())) errors.push(request.url());
  });
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  page.setDefaultTimeout(8000);
  await page.goto(url);
  const heading = page.locator(".bb h1");
  await heading.waitFor();
  assert.match(await heading.innerText(), /Spindle overload/i);
  return {
    page,
    heading,
    button: (name) => page.getByRole("button", { name, exact: true }),
    recording: page.getByLabel("Recording", { exact: true }),
    slider: page.getByRole("slider", { name: "Replay position" }),
  };
}

test("BLACKBOX supports keyboard scrubbing and playback at phone width", async (t) => {
  const { page, button, slider } = await openRecorder(t, 320);
  await page.evaluate(() => document.fonts.ready);
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    320,
  );
  await slider.press("Home");
  assert.equal(await slider.inputValue(), "0");
  await slider.press("ArrowRight");
  assert.equal(await slider.inputValue(), "1");
  await button("Play").tap();
  await button("Pause").waitFor();
  await page.waitForFunction(
    () => Number(document.querySelector('.bb input[type="range"]').value) > 1,
  );
  await button("Pause").tap();
  await button("Play").waitFor();
  await slider.press("End");
  assert.equal(await slider.inputValue(), "60");
});

test("a trace is inspectable and a report needs explicit approval", async (t) => {
  const { page, button, recording } = await openRecorder(t);
  const dialog = page.getByRole("dialog");
  await button("Investigate").click();
  await button("Review report").waitFor();
  await button("Tool trace").click();
  await dialog.locator(".op-trace .op-span").first().waitFor();
  assert.ok((await dialog.locator(".op-span").count()) >= 3);
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  await button("Review report").click();
  await button("Approve once").waitFor();
  assert.equal(await button("Download report").isVisible(), false);
  assert.match(await dialog.innerText(), /18\s*s/i);
  await button("Decline").click();
  assert.equal(await button("Download report").isVisible(), false);
  await button("Reconsider").click();
  await button("Approve once").click();
  const download = page.waitForEvent("download");
  await button("Download report").click();
  const file = await download;
  assert.equal(await file.failure(), null);
  const report = await readFile(await file.path(), "utf8");
  assert.match(report, /CNC-07/);
  assert.match(report, /14:31:49/);
  assert.match(report, /18\s*s/);
  assert.doesNotMatch(report, /CNC-12/);
  if (await dialog.isVisible()) await page.keyboard.press("Escape");
  await recording.selectOption("vibration");
  assert.equal(await button("Download report").isVisible(), false);
  assert.equal(await button("Review report").isVisible(), false);
});

test("a failed vibration inspection recovers only after Retry", async (t) => {
  const { page, heading, button, recording } = await openRecorder(t, 390);
  await recording.selectOption("vibration");
  assert.match(await heading.innerText(), /Vibration trip/i);
  await button("Investigate").tap();
  await button("Retry").waitFor();
  assert.equal(await button("Review report").isVisible(), false);
  await button("Retry").tap();
  await button("Review report").tap();
  const dialog = page.getByRole("dialog");
  await button("Approve once").waitFor();
  assert.match(await dialog.innerText(), /11\s*s/i);
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.equal(await button("Download report").isVisible(), false);
});

test("changing a rule recalculates its lead and jump time", async (t) => {
  const { page, button, slider } = await openRecorder(t);
  await button("Investigate").click();
  await button("Test a rule").click();
  const dialog = page.getByRole("dialog");
  await button("Jump to 14:31:49").waitFor();
  await dialog
    .getByRole("slider", { name: "Consecutive samples" })
    .press("ArrowRight");
  await button("Jump to 14:31:50").click();
  assert.equal(await slider.inputValue(), "43");
  await button("Test a rule").click();
  await dialog.getByRole("slider", { name: "Pressure below" }).press("Home");
  assert.match(await dialog.innerText(), /No alert in this minute/);
});

test("the map can jump to the trip and a recording switch cancels work", async (t) => {
  const { page, button, slider, recording } = await openRecorder(t, 390);
  await button("Signal map").tap();
  await page.locator("dialog .op-node").last().tap();
  await button("Jump to 14:32:07").tap();
  assert.equal(await slider.inputValue(), "60");
  assert.ok(await slider.evaluate((n) => n === document.activeElement));
  await button("Investigate").tap();
  await recording.selectOption("vibration");
  await button("Investigate").tap();
  await button("Retry").waitFor();
  await button("Cancel analysis").tap();
  assert.equal(await button("Retry").isVisible(), false);
  assert.equal(await button("Investigate").isVisible(), true);
});

test("the offline document switches all four themes without losing playback position", async (t) => {
  const { page, slider } = await openRecorder(t, 390);
  const theme = page.getByLabel("Theme", { exact: true });
  assert.equal(await theme.inputValue(), "overprint-ink");
  await slider.press("Home");
  for (const name of ["night", "pop", "mono", "ink"]) {
    const value = "overprint-" + name;
    await theme.selectOption(value);
    assert.equal(await page.locator("html").getAttribute("data-theme"), value);
    assert.equal(await slider.inputValue(), "0");
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      390,
    );
  }
});
