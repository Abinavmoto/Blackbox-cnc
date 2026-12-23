import { exampleFile } from "../src/example.ts";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { build, transform } from "esbuild";
import {
  compileTokens,
  compileSolid,
} from "../vendor/overprint/src/compiler/index.js";
import { paperTile } from "../vendor/overprint/grain.js";

const read = (file) => readFile(file, "utf8");
const vendor = "vendor/overprint/";
const solid = {
  name: "overprint-solid",
  setup(builder) {
    builder.onLoad({ filter: /\.tsx$/ }, async ({ path }) => ({
      contents: compileSolid(await read(path), path),
      loader: "js",
    }));
  },
};

const { outputFiles } = await build({
  entryPoints: ["src/main.ts"],
  platform: "browser",
  format: "iife",
  bundle: true,
  write: false,
  minify: true,
  plugins: [solid],
});

const styles = ["overprint", "graph", "telemetry", "charts", "conversation"];
const sources = [
  compileTokens(),
  ":root{--op-grain:" + paperTile() + "}",
  ...(await Promise.all(
    styles.map((style) => read(vendor + "src/" + style + ".css")),
  )),
  await read("src/app.css"),
  await read("src/blackbox.css"),
  await read("src/trend.css"),
  await read("src/workspace.css"),
];
let css = (await transform(sources.join("\n"), { loader: "css", minify: true }))
  .code;
const notices = [
  await read(vendor + "NOTICE.md"),
  await read("node_modules/solid-js/LICENSE"),
];
for (const name of ["geist", "geist-mono"]) {
  const root = "node_modules/@fontsource-variable/" + name + "/";
  const bytes = await readFile(
    root + "files/" + name + "-latin-wght-normal.woff2",
  );
  css = css.replaceAll(
    "./" + name + ".woff2",
    "data:font/woff2;base64," + bytes.toString("base64"),
  );
  notices.push(name + "-OFL.txt\n" + (await read(root + "LICENSE")));
}

// Keep the page portable between static hosting and file:// by inlining every dependency.
const escapeScript = (text) => text.replace(/<\/script/gi, "<\\/script");
const html = `<!doctype html>
<html lang="en" data-theme="overprint-pop">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark light">
<meta name="description" content="Investigate a machine breakdown with a CSV or JSON export. Map tags, replay readings and test an earlier warning locally.">
<meta property="og:title" content="BLACKBOX · CNC flight recorder">
<meta property="og:description" content="What changed before the trip? Import your machine log and test a warning rule in the browser.">
<meta property="og:type" content="website">
<meta property="og:url" content="https://abinavmoto.github.io/Blackbox-cnc/">
<meta property="og:image" content="https://raw.githubusercontent.com/Abinavmoto/Blackbox-cnc/main/media/blackbox.png">
<meta property="og:image:alt" content="Four sensor traces and a spindle diagram show coolant pressure falling 18 seconds before a simulated trip.">
<meta name="twitter:card" content="summary_large_image">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src https:; base-uri 'none'; form-action 'none'">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Cpath stroke='%23ff7010' stroke-width='6' d='M3 27 11 5m1 22 8-22m1 22 8-22'/%3E%3C/svg%3E">
<title>BLACKBOX · CNC flight recorder</title>
<style>${css}</style>
</head>
<body class="op" data-density="comfortable" data-motion="system" data-finish="flat">
<main class="bound" aria-label="BLACKBOX" tabindex="-1"><noscript>Enable JavaScript to inspect recordings and replay machine signals.</noscript></main>
<script type="text/plain" id="credits">${escapeScript(notices.join("\n\n"))}</script>
<script>${escapeScript(outputFiles[0].text)}</script>
</body>
</html>\n`;

await mkdir("docs", { recursive: true });
await writeFile("docs/sample.csv", exampleFile().replaceAll("\r\n", "\n"));
await writeFile("docs/index.html", html);
console.log("Built docs/index.html", Buffer.byteLength(html), "bytes");
