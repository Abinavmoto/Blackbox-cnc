import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const base = JSON.parse(
  readFileSync(new URL("../tokens.json", import.meta.url), "utf8"),
);
const roles = Object.keys(base.themes["overprint-pop"].colors);
export function channels(hex) {
  if (typeof hex !== "string" || !/^#[\da-f]{6}$/i.test(hex))
    throw Error("Expected six-digit hex colour");
  return hex
    .slice(1)
    .match(/../g)
    .map((x) => parseInt(x, 16) / 255);
}
function luminance(hex) {
  const [r, g, b] = channels(hex).map((x) =>
    x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a, b) {
  const x = luminance(a),
    y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
export function compileTokens(source = base) {
  const { themes, scale } = source;
  const rules = [];
  for (const [name, steps] of Object.entries(base.scale)) {
    // Palettes saved before these two scales use the shipped dimensions.
    const added = name === "control" || name === "measure";
    const values = added && scale?.[name] === undefined ? steps : scale?.[name];
    if (
      !Array.isArray(values) ||
      values.length !== steps.length ||
      values.some(
        (x, i) => !Number.isFinite(x) || x < 0 || (i > 0 && x <= values[i - 1]),
      )
    )
      throw Error("Invalid scale " + name);
    values.forEach((n, i) =>
      rules.push(
        "--op-" + name + "-" + i + ":" + n + (name === "motion" ? "ms" : "px"),
      ),
    );
  }
  if (!themes || !Object.keys(themes).length) throw Error("No themes supplied");
  const css = [":root{" + rules.join(";") + "}"];
  for (const [name, theme] of Object.entries(themes)) {
    if (
      !/^overprint-[a-z][a-z0-9-]*$/.test(name) ||
      !["light", "dark"].includes(theme?.scheme)
    )
      throw Error("Invalid theme " + name);
    const input = theme.colors;
    // Derive new roles for existing custom palettes without inheriting the host theme.
    const c = {
      primary: input?.ink,
      "on-primary": input?.paper,
      selected: input?.ink,
      "on-selected": input?.paper,
      rail: input?.panel,
      highlight: input?.well,
      cyan: input?.action,
      violet: input?.lilac,
      ...input,
    };
    for (const key of roles) {
      const value = c?.[key];
      if (typeof value !== "string" || !/^#[\da-f]{6}$/i.test(value))
        throw Error(name + " invalid colour " + key);
      if (name === "overprint-mono" && new Set(channels(value)).size !== 1)
        throw Error("Chroma in mono " + key);
    }
    if (Object.keys(c).length !== roles.length)
      throw Error(name + " has unknown roles");
    for (const surface of ["paper", "panel", "well", "rail", "highlight"]) {
      for (const key of ["ink", "muted", "danger", "good", "action", "edge"]) {
        if (contrast(c[key], c[surface]) < (key === "edge" ? 3 : 4.5))
          throw Error(name + " low contrast " + key + " on " + surface);
      }
    }
    for (const key of ["action", "primary", "selected"])
      if (contrast(c[key], c["on-" + key]) < 4.5)
        throw Error(name + " low contrast on-" + key);
    const selector =
      (name === "overprint-pop" ? ":root," : "") +
      '[data-theme="' +
      name +
      '"],.' +
      name;
    css.push(
      selector +
        "{color-scheme:" +
        theme.scheme +
        ";" +
        roles.map((k) => "--op-" + k + ":" + c[k]).join(";") +
        "}",
    );
  }
  return css.join("\n") + "\n";
}
export function compileSolid(source, filename = "entry.tsx") {
  // Keep token-only invocations independent of the TSX compiler's startup cost.
  const { transformSync } = require("@babel/core");
  const solid = require("babel-preset-solid");
  const typescript = require("@babel/preset-typescript").default;
  return (
    transformSync(source, {
      filename,
      configFile: false,
      babelrc: false,
      presets: [
        [solid, { generate: "dom" }],
        [typescript, { allExtensions: true, isTSX: true }],
      ],
      // Solid marks lazy DOM templates as pure so a downstream bundler can drop unused views.
      shouldPrintComment: (text) => /^\s*[#@]__PURE__\s*$/.test(text),
      sourceMaps: false,
    }).code + "\n"
  );
}
