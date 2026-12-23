import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const site = "https://blackbox.test/";
const app = fileURLToPath(new URL("../docs/index.html", import.meta.url));
let browser;
before(async () => {
  browser = await chromium.launch({ channel: "chromium" });
});
after(async () => {
  await browser?.close();
});

async function openAPI(t, endpoint, response) {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  page.setDefaultTimeout(8000);
  const errors = [],
    reads = [];
  page.on("pageerror", (error) => errors.push(error.message));
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  await page.route("**/*", async (route) => {
    const req = route.request();
    if (req.url() === site && req.isNavigationRequest())
      return route.fulfill({ path: app });
    if (req.url() !== endpoint) {
      errors.push(req.url());
      return route.abort();
    }
    reads.push(req);
    return route.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
      ...response,
    });
  });
  await page.clock.install();
  await page.goto(site);
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Import CSV").click();
  await button("API snapshot").click();
  return { page, reads, button, input: page.getByLabel("HTTPS endpoint") };
}

test("a manual JSON snapshot opens the dashboard with one credential-free GET", async (t) => {
  // Same origin so the cookie would be sent with fetch’s default credentials policy.
  const url = site + "log.json";
  const { page, reads, input, button } = await openAPI(t, url, {
    json: [
      { time: 0, machine: "Mill 3", RPM: 900, alarm: "" },
      { time: 1, machine: "Mill 3", RPM: 0, alarm: "Drive trip" },
    ],
  });
  await page
    .context()
    .addCookies([{ url: site, name: "session", value: "unused" }]);
  await input.fill(url);
  await page.clock.fastForward(120_000);
  assert.equal(reads.length, 0);
  await button("Fetch snapshot").click();
  assert.equal(await page.getByLabel("Signal 1 name").inputValue(), "Speed");
  await button("Open dashboard").click();
  await page.getByRole("heading", { name: "Mill 3" }).waitFor();
  assert.match(
    await page
      .getByLabel("Incident", { exact: true })
      .locator(":checked")
      .innerText(),
    /Drive trip/,
  );
  await page.clock.fastForward(120_000);
  assert.equal(reads.length, 1);
  assert.equal(reads[0].method(), "GET");
  const headers = await reads[0].allHeaders();
  for (const key of ["cookie", "authorization", "referer"])
    assert.equal(headers[key], undefined);
});

test("rejects a token URL locally and reports a cross-origin HTTP error without retrying", async (t) => {
  const url = "https://data.test/log.csv";
  const { page, reads, input, button } = await openAPI(t, url, {
    status: 503,
    body: "Offline",
  });
  await input.fill(url + "?token=dummy");
  await button("Fetch snapshot").click();
  assert.match(
    await page.getByRole("alert").innerText(),
    /without credentials/i,
  );
  assert.equal(reads.length, 0);
  await input.fill(url);
  await button("Fetch snapshot").click();
  assert.match(await page.getByRole("alert").innerText(), /HTTP 503/);
  await page.clock.fastForward(120_000);
  assert.equal(reads.length, 1);
  assert.equal(await button("Fetch snapshot").isEnabled(), true);
});

test("a CORS-enabled CSV maps readings and displays only the source origin", async (t) => {
  const url = "https://data.test/line-12.csv?shift=evening";
  const { page, reads, input, button } = await openAPI(t, url, {
    contentType: "text/csv",
    body: "Time,Pressure [bar]\n08:30:00,105\n08:30:01,97",
  });
  await input.fill(url);
  await button("Fetch snapshot").click();
  await page.getByText("https://data.test", { exact: true }).waitFor();
  assert.equal(await page.getByLabel("Signal 1 unit").inputValue(), "bar");
  assert.deepEqual(
    reads.map((req) => req.url()),
    [url],
  );
});
