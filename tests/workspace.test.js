import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { exampleFile } from "../src/example.ts";

let browser;
before(async () => {
  browser = await chromium.launch({ channel: "chromium" });
});
after(async () => {
  await browser?.close();
});
async function workspace(t, width = 1280) {
  const page = await browser.newPage({
    viewport: { width, height: 840 },
    offline: true,
    reducedMotion: "reduce",
    isMobile: width < 600,
    hasTouch: width < 600,
  });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("request", (req) => {
    if (/^https?:/.test(req.url())) errors.push(req.url());
  });
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  await page.goto(new URL("../docs/index.html#import", import.meta.url).href);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const input = (name) => page.getByLabel(name, { exact: true });
  const upload = (data) =>
    input("Machine export").setInputFiles({
      name: "shop.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(data),
    });
  const save = async (name) => {
    const pending = page.waitForEvent("download");
    await button(name).click();
    const dl = await pending;
    return {
      name: dl.suggestedFilename(),
      text: await readFile(await dl.path(), "utf8"),
    };
  };
  const fits = async () =>
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      width,
    );
  return {
    page,
    button,
    input,
    upload,
    save,
    fits,
    slider: page.getByRole("slider", { name: "Reading position" }),
  };
}

test("file to report isolates a machine, calibrates a raw tag and checks the confirming row", async (t) => {
  const { page, button, input, upload, save, slider } = await workspace(t);
  const rows = ["Time,Machine,D140,RPM,Alarm"];
  for (let i = 0; i < 20; i++)
    rows.push(
      i + ",A," + (i < 10 ? 1000 : 600) + ",1500," + (i === 17 ? "Trip" : "0"),
      i + ",B,5,42,Other",
    );
  await upload(rows.join("\n"));
  await button("Open dashboard").click();
  assert.match(await page.getByRole("alert").innerText(), /Choose a machine/);
  await input("Choose machine").selectOption("A");
  await input("Signal 1 name").fill("Pump pressure");
  await input("Signal 1 unit").fill("bar");
  await button("Scale & offset").click();
  await input("Signal 1 scale").fill("");
  await input("Signal 1 scale").pressSequentially("0.01");
  await input("Signal 1 offset").fill("");
  await input("Signal 1 offset").pressSequentially("-1.0");
  await button("Open dashboard").click();
  assert.equal(await slider.getAttribute("aria-valuenow"), "17");
  assert.match(await page.locator(".bx-change").innerText(), /9 → 5 bar/);
  await button("Pin reading").click();
  await page.locator(".bx-change").click();
  assert.equal(await slider.getAttribute("aria-valuenow"), "10");
  await slider.press("ArrowLeft");
  assert.match(await slider.getAttribute("aria-valuetext"), /Δ \+4/);
  await input("Threshold").fill("7");
  await button("Jump to match").click();
  assert.equal(await slider.getAttribute("aria-valuenow"), "12");
  await input("Notes for this recording").fill("Check pump seal.");
  await button("Review report").click();
  const report = await save("Download report");
  assert.equal(report.name, "blackbox-incident.txt");
  assert.equal(report.text, await page.locator(".bx-report").textContent());
  assert.match(report.text, /Pump pressure \[bar\] < 7 for 3/);
  assert.match(report.text, /First confirmed .*sample 13/);
  assert.match(report.text, /Check pump seal/);
  assert.doesNotMatch(report.text, /Other|CNC-07/);
  await button("Edit tags").click();
  await input("Signal 1 name").fill("Discard");
  await button("Cancel").click();
  assert.equal(
    await input("Notes for this recording").inputValue(),
    "Check pump seal.",
  );
  assert.match(await page.locator(".bx-report").innerText(), /Pump pressure/);
  await button("Close log").click(); // Browser dismisses the unsaved notes prompt.
  assert.equal(await slider.isVisible(), true);
  page.once("dialog", (d) => d.accept());
  await button("Close log").click();
  await page.getByRole("heading", { name: /Spindle overload/ }).waitFor();
  assert.equal(await page.locator(".bx-report").count(), 0);
});

test("a reusable tag map resolves source headers after reordering, no readings saved", async (t) => {
  const { page, button, input, upload, save } = await workspace(t);
  await upload("time_ms,DB42,Speed\n0,12345,5\n500,12000,6");
  await input("Signal 1 name").fill("Pump");
  await input("Signal 1 unit").fill("psi");
  await button("Remove Speed").click();
  const map = await save("Save map");
  assert.doesNotMatch(map.text, /shop.csv|12345/);
  await button("Source").click();
  await upload("Speed,time_ms,DB42\n41,0,6\n42,500,3");
  await input("Saved tag map").setInputFiles({
    name: map.name,
    mimeType: "application/json",
    buffer: Buffer.from(map.text),
  });
  await page.getByText("1 / 12", { exact: false }).waitFor();
  assert.equal(await input("Timestamp").inputValue(), "1");
  assert.equal(await input("Signal 1 name").inputValue(), "Pump");
  await button("Open dashboard").click();
  assert.match(
    await page.locator(".bt-slider").getAttribute("aria-valuetext"),
    /Pump 3 psi/,
  );
});

test("pasted long historian data, gaps and an operator-marked stop work on a narrow phone", async (t) => {
  const { page, button, input, slider, fits } = await workspace(t, 320);
  await fits();
  await button("Paste data").tap();
  const paste = page.locator("textarea");
  await paste.fill("unusable");
  await button("Preview data").tap();
  await page.getByRole("alert").waitFor();
  await paste.fill(
    "time;tag;value\n0;press;2,1\n0;amps;5\n1;press;2,2\n2;amps;6\n3;press;1,9\n4;press;0,1\n4;amps;0",
  );
  await button("Preview data").tap();
  assert.equal(await input("Layout").inputValue(), "long");
  await button("Scale & offset").tap();
  await fits();
  await button("Open dashboard").tap();
  await slider.waitFor();
  await fits();
  assert.match(await page.locator(".bx-quality").innerText(), /3 missing/);
  await slider.press("ArrowLeft");
  await button("Mark incident").tap();
  assert.equal(await input("Incident").inputValue(), "-2");
  await slider.press("Home");
  await button("Start here").tap();
  assert.equal(await slider.getAttribute("aria-valuemax"), "3");
  await input("Window").selectOption("0");
  assert.equal(await slider.getAttribute("aria-valuemax"), "4");
  await page.getByText(/Visible signals/).tap();
  await page.getByRole("checkbox").first().uncheck();
  assert.equal(await page.getByRole("checkbox").last().isDisabled(), true);
  await button("Review report").tap();
  await fits();
});

test("the downloadable sample matches the example and supports changing event, time window and playback", async (t) => {
  const { page, button, input, save, slider, fits } = await workspace(t, 390);
  const dl = await save("Sample CSV");
  assert.equal(
    dl.text.replaceAll("\r\n", "\n"),
    exampleFile().replaceAll("\r\n", "\n"),
  );
  await button("Try sample").tap();
  await button("Open dashboard").tap();
  await fits();
  assert.match(
    await page.locator(".bx-change").first().innerText(),
    /Hydraulic pressure/,
  );
  assert.equal(await slider.getAttribute("aria-valuenow"), "120");
  await input("Window").selectOption("60");
  assert.equal(await slider.getAttribute("aria-valuemin"), "60");
  await input("Incident").selectOption("0");
  assert.equal(await slider.getAttribute("aria-valuemin"), "34");
  assert.equal(await slider.getAttribute("aria-valuemax"), "94");
  await input("Playback speed").selectOption("30");
  await button("Play").click();
  await button("Pause").waitFor();
  await button("Pause").click();
  assert.ok(+(await slider.getAttribute("aria-valuenow")) < 94);
  await button("Import CSV").tap();
  await button("Cancel").tap();
  assert.equal(await input("Window").inputValue(), "60");
  await input("Theme").selectOption("overprint-night");
  await fits();
});
