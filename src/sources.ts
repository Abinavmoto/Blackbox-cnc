import { activeEvent } from "./importer.ts";
import type { Mapping, Pivot, RawTable } from "./data-types";

export const LIMIT = 10 * 1024 ** 2;
export const limitMessage =
  "This snapshot exceeds 10 MiB. Export a shorter interval or fewer tags.";
export const problem = (e: unknown) =>
  e instanceof Error ? e.message : "Cannot read this source.";

export function decode(bytes: Uint8Array) {
  if (bytes.length > LIMIT) throw Error(limitMessage);
  const type =
    bytes[0] === 255 && bytes[1] === 254
      ? "utf-16le"
      : bytes[0] === 254 && bytes[1] === 255
        ? "utf-16be"
        : "utf-8";
  try {
    return new TextDecoder(type, { fatal: true }).decode(bytes);
  } catch {
    throw Error("Save the export as UTF-8 or UTF-16 with a byte order mark.");
  }
}

export function apiURL(address: string) {
  let url: URL;
  try {
    url = new URL(address.trim());
  } catch {
    throw Error("Enter a full https:// URL for the snapshot.");
  }
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.hash ||
    [...url.searchParams.keys()].some((k) =>
      /auth|pass|secret|token|signat|key|credential|^sig$/i.test(k),
    )
  ) {
    throw Error(
      "Use HTTPS without credentials, tokens or URL fragments. Download a local export for private APIs.",
    );
  }
  return url;
}

/** One explicit read, no stored URL, cookies, retries, redirects or background polling. */
export async function snapshot(url: URL, signal: AbortSignal) {
  let response: Response;
  try {
    response = await fetch(apiURL(url.href), {
      method: "GET",
      mode: "cors",
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
      cache: "no-store",
      signal,
    });
  } catch {
    if (signal.aborted) throw Error("Request stopped or timed out.");
    throw Error(
      "Couldn’t read this endpoint. Check the URL, HTTPS and CORS permissions, or import a local file.",
    );
  }
  if (!response.ok || !response.body) {
    await response.body?.cancel().catch(() => {});
    throw Error(
      "Snapshot request failed (HTTP " +
        response.status +
        "). Check the endpoint or export a file.",
    );
  }
  if (
    /html|image\/|application\/pdf/i.test(
      response.headers.get("content-type") ?? "",
    )
  ) {
    await response.body.cancel().catch(() => {});
    throw Error(
      "This URL returned a page or binary file. Use a direct CSV or JSON data endpoint.",
    );
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    if (Number(response.headers.get("content-length")) > LIMIT)
      throw Error(limitMessage);
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > LIMIT) throw Error(limitMessage);
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return decode(bytes);
}

export function suggestPivot(input: RawTable): Pivot | null {
  const find = (s: RegExp) => input.headers.findIndex((h) => s.test(h.trim()));
  const tag = find(
    /^(tag|tag[ _-]?(name|id)|point|signal|parameter|sensor|variable|metric)$/i,
  );
  const value = find(/^(value|val|reading|measured[ _-]?value|pv)$/i);
  const time = find(
    /^(ts|time|datetime|date[ _-]?time|timestamp|utc|time[ _-]?stamp)([ _-].+)?$/i,
  );
  const machine = find(/^(machine|asset|device|equipment)([ _-]?(id|name))?$/i);
  const event = find(/^(alarm|fault|event)([ _-]?(code|name))?$/i);
  return time >= 0 && tag >= 0 && value >= 0
    ? {
        time,
        tag,
        value,
        machine: machine < 0 ? null : machine,
        event: event < 0 ? null : event,
      }
    : null;
}

export function pivotTable(input: RawTable, p: Pivot) {
  const cols = [p.time, p.tag, p.value, p.machine, p.event].filter(
    (i): i is number => i !== null,
  );
  if (
    cols.some((i) => !Number.isInteger(i) || !input.headers[i]) ||
    new Set(cols).size !== cols.length
  )
    throw Error(
      "Choose different columns for time, tag, value and any optional fields.",
    );
  const base = [
    p.time,
    ...(p.machine === null ? [] : [p.machine]),
    ...(p.event === null ? [] : [p.event]),
  ];
  const headers = base.map((i) => input.headers[i]);
  const groups = new Map<string, string[]>(),
    tags = new Map<string, number>();
  let duplicate = 0;
  for (const row of input.rows) {
    const name = row[p.tag].trim(),
      key = JSON.stringify([
        p.machine === null ? "" : row[p.machine],
        row[p.time],
      ]);
    if (!name && (p.event === null || !row[p.event]))
      throw Error(
        "A historian row has no tag name. Fix that row or use one column per tag.",
      );
    if (!groups.has(key))
      groups.set(
        key,
        base.map((i) => (i === p.event ? "" : row[i])),
      );
    const out = groups.get(key)!;
    if (
      p.event !== null &&
      activeEvent(row[p.event]) &&
      !out[base.length - 1].split(" · ").includes(row[p.event])
    ) {
      const combined = [out[base.length - 1], row[p.event]]
        .filter(Boolean)
        .join(" · ");
      if (combined.length > 4096)
        throw Error("Too many alarms at one timestamp. Narrow your export.");
      out[base.length - 1] = combined;
    }
    if (!name) continue;
    if (!tags.has(name)) {
      if (headers.includes(name))
        throw Error(
          "A tag is also named " + name + ". Rename the conflicting column.",
        );
      tags.set(name, headers.length);
      headers.push(name);
    }
    if (headers.length > 256 || headers.length * groups.size > 1_000_000)
      throw Error(
        "Too many historian tags or distinct timestamps. Filter the export to one machine or fewer signals.",
      );
    const i = tags.get(name)!;
    if (row[p.value] !== "") {
      if (out[i] !== undefined) duplicate++;
      out[i] = row[p.value];
    }
  }
  if (headers.length * groups.size > 1_000_000)
    throw Error("Too many distinct timestamps and tags. Narrow the export.");
  return {
    table: {
      headers,
      rows: Array.from(groups.values(), (r) =>
        headers.map((_, i) => r[i] ?? ""),
      ),
    },
    duplicate,
  };
}

// A recipe is a set of column names. Do not serialize the source, URL, asset IDs or readings.
export function exportMap(
  headers: string[],
  mapping: Mapping,
  raw: string[],
  pivot: Pivot | null,
) {
  const byIndex = (i: number | null) => (i === null ? null : headers[i]);
  const p = pivot
    ? {
        time: raw[pivot.time],
        tag: raw[pivot.tag],
        value: raw[pivot.value],
        machine: pivot.machine === null ? null : raw[pivot.machine],
        event: pivot.event === null ? null : raw[pivot.event],
      }
    : null;
  return JSON.stringify(
    {
      format: "blackbox-tags-v1",
      pivot: p,
      time: byIndex(mapping.time),
      mode: mapping.mode,
      event: byIndex(mapping.event),
      machine: byIndex(mapping.machine),
      tags: mapping.tags.map(({ column, name, unit, scale, offset }) => ({
        header: headers[column],
        name,
        unit,
        scale,
        offset,
      })),
    },
    null,
    2,
  );
}

export function readMap(text: string, input: RawTable) {
  let s;
  try {
    s = JSON.parse(text);
  } catch {
    throw Error("Choose a JSON mapping exported by Blackbox.");
  }
  if (
    !s ||
    s.format !== "blackbox-tags-v1" ||
    !Array.isArray(s.tags) ||
    !s.tags.length ||
    s.tags.length > 12 ||
    !["auto", "iso", "mdy", "dmy", "seconds", "milliseconds"].includes(s.mode)
  )
    throw Error("Invalid mapping. Use a Blackbox tag map with 1–12 signals.");
  const match = (h: string[]) => (name: unknown) => {
    if (
      typeof name !== "string" ||
      h.indexOf(name) < 0 ||
      h.indexOf(name) !== h.lastIndexOf(name)
    )
      throw Error(
        "Missing or ambiguous column in this export: " +
          String(name).slice(0, 100),
      );
    return h.indexOf(name);
  };
  const raw = match(input.headers);
  const p = s.pivot;
  const pivot = p
    ? {
        time: raw(p.time),
        tag: raw(p.tag),
        value: raw(p.value),
        machine: p.machine === null ? null : raw(p.machine),
        event: p.event === null ? null : raw(p.event),
      }
    : null;
  const table = pivot ? pivotTable(input, pivot).table : input;
  const idx = match(table.headers);
  const mapping: Mapping = {
    time: idx(s.time),
    mode: s.mode,
    event: s.event === null ? null : idx(s.event),
    machine: s.machine === null ? null : idx(s.machine),
    tags: s.tags.map((tag: Record<string, unknown>) => {
      if (
        !tag ||
        typeof tag.name !== "string" ||
        !tag.name.trim() ||
        tag.name.length > 120 ||
        typeof tag.unit !== "string" ||
        tag.unit.length > 48 ||
        !Number.isFinite(tag.scale) ||
        tag.scale === 0 ||
        !Number.isFinite(tag.offset)
      )
        throw Error(
          "Check the tag names, units and numeric conversions in this map.",
        );
      return {
        column: idx(tag.header),
        name: tag.name,
        unit: tag.unit,
        scale: tag.scale,
        offset: tag.offset,
      };
    }),
  };
  const used = [
    mapping.time,
    mapping.machine,
    mapping.event,
    ...mapping.tags.map((t) => t.column),
  ].filter((i) => i !== null);
  if (new Set(used).size !== used.length)
    throw Error("Each source column must have only one role.");
  return { mapping, pivot };
}

export function saveFile(name: string, content: string, type = "text/plain") {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([content], { type: type + ";charset=utf-8" }),
  );
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1500);
}
export function duration(ms: number) {
  if (ms === 0) return "0 s";
  if (Math.abs(ms) < 1000) return Number(ms.toPrecision(4)) + " ms";
  const div =
    Math.abs(ms) >= 3600000 ? 3600000 : Math.abs(ms) >= 60000 ? 60000 : 1000;
  return (
    Number((ms / div).toPrecision(5)) +
    (div === 1000 ? " s" : div === 60000 ? " min" : " h")
  );
}
