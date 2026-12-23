import type { Mapping, RawTable, Recording, Tag, TimeMode } from "./data-types";

// All parsers work on an in-memory snapshot. A source is never evaluated as code.
const MAX_COLUMNS = 256;
const MAX_CELLS = 1_000_000;
const FIELD_SIZE = 4096;

function checkWidth(count: number) {
  if (count > MAX_COLUMNS)
    throw new Error(`Use at most ${MAX_COLUMNS} columns per file.`);
}

function checkField(value: string): string {
  if (
    value.length > FIELD_SIZE ||
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)
  ) {
    throw new Error(
      "Check the file encoding and use fields of at most 4,096 characters.",
    );
  }
  return value.trim();
}

// Read only the header when guessing the separator, so decimal commas in data
// rows don't override the delimiter. Excel also accepts an explicit sep= line.
function guessDelimiter(text: string) {
  const counts = new Map([",", ";", "\t", "|"].map((d) => [d, 0]));
  let inside = false;
  for (const ch of text) {
    if (ch === '"') inside = !inside;
    if (inside) continue;
    if (ch === "\r" || ch === "\n") break;
    if (counts.has(ch)) counts.set(ch, counts.get(ch)! + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0][0];
}

function checkSize(rows: number, width: number) {
  checkWidth(width);
  if (rows > 100_000 || rows * width > MAX_CELLS) {
    throw new Error(
      "Select a shorter interval or fewer tags. Limit 100,000 rows and 1,000,000 cells.",
    );
  }
}

function asTable(headers: string[], rows: string[][]): RawTable {
  checkSize(rows.length, headers.length);
  if (headers.length < 2) {
    throw new Error(
      "Need at least a timestamp and one signal column. Check the delimiter.",
    );
  }
  if (headers.some((s) => !s || s.length > 256)) {
    throw new Error(
      "Give each column a header between 1 and 256 characters long.",
    );
  }
  if (new Set(headers).size !== headers.length) {
    throw new Error(
      "Duplicate column names. Rename repeated headers before mapping tags.",
    );
  }
  if (rows.length < 2)
    throw new Error("Include at least two readings after the header row.");
  for (const [i, row] of rows.entries()) {
    if (row.length > headers.length) {
      throw new Error(
        `Data row ${i + 1} has extra fields. Check quotes and delimiter.`,
      );
    }
    while (row.length < headers.length) row.push("");
  }
  return { headers, rows };
}

// A field can be unquoted, quoted, or just past a closing quote. A newline only
// ends a row outside quotes. Never split a multiline alarm into fake samples.
function parseDelimited(text: string, sep: string) {
  if (![",", ";", "\t", "|"].includes(sep))
    throw new Error("Unsupported delimiter.");
  const output: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let closed = false;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i] ?? "\n";
    if (field.length > FIELD_SIZE)
      throw new Error("A field exceeds 4,096 characters. Check quotes.");
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (c === sep || c === "\n" || c === "\r") {
      row.push(checkField(field));
      checkWidth(row.length);
      field = "";
      closed = false;
      if (c === sep) continue;
      if (c === "\r" && text[i + 1] === "\n") i++;
      if (row.some(Boolean)) {
        checkSize(output.length, output[0]?.length ?? row.length);
        if (output[0] && row.length > output[0].length) {
          throw new Error(
            `Data row ${output.length} has extra fields. Check quotes and delimiter.`,
          );
        }
        output.push(row);
      }
      row = [];
    } else if (closed) {
      if (c !== " " && c !== "\t")
        throw new Error(
          "Unexpected text after a closing quote. Check delimiter.",
        );
    } else if (c === '"') {
      if (field.trim())
        throw new Error(
          "A quote appears inside an unquoted field. Check CSV escaping.",
        );
      field = "";
      quoted = true;
    } else field += c;
  }
  if (quoted)
    throw new Error("Unclosed quoted field. Check the end of the file.");
  const [headers = [], ...rows] = output;
  return asTable(headers, rows);
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

function scalar(value: unknown): string {
  if (typeof value === "object" && value !== null)
    throw new Error(
      "Use flat JSON rows with one value per field. Flatten nested tags first.",
    );
  if (typeof value === "number" && !Number.isFinite(value)) return "";
  return checkField(value == null ? "" : String(value));
}

function parseJSON(text: string) {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(
      "Invalid JSON. Supply an array of readings or check the delimiter.",
    );
  }
  let columns: unknown;
  for (let depth = 0; depth < 3 && isObject(data); depth++) {
    columns = data.columns ?? data.headers ?? columns;
    data =
      data.data ??
      data.rows ??
      data.results ??
      data.records ??
      data.samples ??
      data.items ??
      data.values;
  }
  if (!Array.isArray(data) || data.length < 2) {
    throw new Error(
      "Expected a JSON array with at least two rows, optionally wrapped in data or rows.",
    );
  }
  checkSize(data.length, 1);
  if (Array.isArray(columns) && data.every(Array.isArray)) {
    checkSize(data.length, columns.length);
    return asTable(
      columns.map(scalar),
      data.map((row) => {
        checkWidth(row.length);
        if (row.length > columns.length)
          throw new Error("A JSON row exceeds its columns list.");
        return row.map(scalar);
      }),
    );
  }
  const keys = new Set<string>();
  for (const row of data) {
    if (!isObject(row))
      throw new Error(
        "Use an array of objects, or supply columns alongside row arrays.",
      );
    for (const key of Object.keys(row)) {
      keys.add(key);
      checkSize(data.length, keys.size);
    }
  }
  const fields = [...keys];
  return asTable(
    fields.map(checkField),
    data.map((row) =>
      fields.map((key) => (Object.hasOwn(row, key) ? scalar(row[key]) : "")),
    ),
  );
}

export function parseTable(text: string, delimiter = ""): RawTable {
  const limit = 10 * 1024 * 1024;
  if (text.length > limit || new TextEncoder().encode(text).byteLength > limit)
    throw new Error("Choose a smaller export. Limit 10 MiB per recording.");
  text = text.replace(/^\uFEFF/, "").replace(/^(?: *[\r\n])+/, "");
  if (!text.trim())
    throw new Error(
      "The file is empty. Choose a recording with headers and readings.",
    );
  if (text.includes("\0"))
    throw new Error(
      "Use a UTF-8 CSV or JSON file. Convert spreadsheet files to CSV first.",
    );
  if (delimiter === "auto") delimiter = "";
  // PLC exports may start with [Time] or [Machine]. An array of JSON rows
  // instead starts with a bracket followed by an object or an inner array.
  if (
    delimiter === "json" ||
    (!delimiter && /^\s*(?:\{|\[\s*[\[{\]])/.test(text))
  )
    return parseJSON(text);
  const hint = /^sep=([;,\t|]) *(?:\r\n|\n|\r)/i.exec(text);
  if (hint) text = text.slice(hint[0].length);
  return parseDelimited(text, delimiter || hint?.[1] || guessDelimiter(text));
}

// Only accept complete numeric values. Empty cells, sensor errors and formulas
// are gaps. Boolean PLC inputs are represented as 0 and 1.
function numeric(raw: string) {
  if (!raw) return null;
  if (/^true$/i.test(raw)) return 1;
  if (/^false$/i.test(raw)) return 0;
  if (!/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:[eE][+-]?\d+)?$/.test(raw))
    return null;
  const value = Number(raw.replace(",", "."));
  return Number.isFinite(value) ? value : null;
}

const keyOf = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

function tagFor(header: string, column: number): Tag {
  const normalized = header.replace(
    /(temp(?:erature)?)[ _.-]+([cf])$/i,
    (_, name, unit) => name + " °" + unit.toUpperCase(),
  );
  const suffix =
    /(?:\(([^()]+)\)|\[([^\[\]]+)\]|(?:[ _.-]+|(?=[%°]))(%|pct|percent|rpm|bar|kpa|mpa|psi|mm\/s|m\/s²|°[cf]|kw|hz|mm\/min|amps?))$/i.exec(
      normalized,
    );
  const raw = suffix ? normalized.slice(0, suffix.index).trim() : header;
  let unit = suffix ? (suffix[1] ?? suffix[2] ?? suffix[3]).trim() : "";
  if (/^(pct|percent)$/i.test(unit)) unit = "%";
  const names = new Map([
    ["spindleload", "Spindle load"],
    ["spload", "Spindle load"],
    ["coolantpressure", "Coolant pressure"],
    ["coolantpress", "Coolant pressure"],
    ["vibrationrms", "Vibration RMS"],
    ["vibrms", "Vibration RMS"],
    ["motortemp", "Motor temperature"],
    ["motortemperature", "Motor temperature"],
    ["spindlespeed", "Spindle speed"],
    ["spindlerpm", "Spindle speed"],
    ["rpm", "Speed"],
    ["feedrate", "Feed rate"],
  ]);
  const name =
    names.get(keyOf(header)) ||
    names.get(keyOf(raw)) ||
    raw.replace(/_+/g, " ").trim() ||
    header;
  if (!unit && /rpm$/i.test(header)) unit = "rpm";
  return {
    column,
    name: name.slice(0, 120),
    unit: unit.slice(0, 48),
    scale: 1,
    offset: 0,
  };
}

export function suggestMapping(table: RawTable): Mapping {
  const { headers, rows } = table;
  const keys = headers.map(keyOf);
  const timeRe =
    /^(?:timestamp|time|dateandtime|datetime|recordedat|sampletime|utctime|servertime|localtime|logtime|elapsed|elapsedtime|timesec|unix|unixtime|epoch|epochsec|ts|t)(?:utc|iso|s|sec|seconds|ms|millis|milliseconds)?$/;
  let time = keys.findIndex((key) => timeRe.test(key));
  if (time < 0)
    time = keys.findIndex((key) => key.includes("timestamp") || key === "date");
  if (time < 0)
    time = headers.findIndex((_, i) =>
      rows
        .slice(0, 12)
        .some((row) => /^(?:\d{1,2}:\d\d:|\d{4}-\d\d-\d\d[T ])/.test(row[i])),
    );
  if (time < 0) time = 0;
  const role = (pattern: RegExp) => {
    const i = keys.findIndex((k, j) => j !== time && pattern.test(k));
    return i >= 0 ? i : null;
  };
  const machine = role(
    /^(?:machine|equipment|asset|device|cnc|line|station)(?:id|name|number|no)?$/,
  );
  const event = role(
    /^(?:alarm|event|fault|error|trip|breakdown|alarmstatus)(?:code|id|name|message|description|text|flag|active|status)?$/,
  );
  const tags: Tag[] = [];
  const usedNames = new Set<string>();
  for (const [i, header] of headers.entries()) {
    if ([time, machine, event].includes(i)) continue;
    if (!rows.some((row) => numeric(row[i]) != null)) continue;
    const tag = tagFor(header, i);
    if (usedNames.has(tag.name.toLowerCase())) tag.name = header.slice(0, 120);
    let n = i + 1;
    while (usedNames.has(tag.name.toLowerCase()))
      tag.name = `${header.slice(0, 111)} (${n++})`;
    usedNames.add(tag.name.toLowerCase());
    tags.push(tag);
    if (tags.length === 12) break;
  }
  const mode = /(?:ms|milliseconds|millis)$/.test(keys[time])
    ? "milliseconds"
    : "auto";
  return { time, mode, machine, event, tags };
}

const localDate = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})(?:[ T](.*))?$/;
const isoDate = /^(\d{4})[-/](\d\d?)[-/](\d\d?)(?:[ T](.*))?$/;
const clock =
  /^(\d\d?):(\d\d)(?::(\d\d)(?:[.,](\d{1,9}))?)?(?:\s?(am|pm))?(?:\s?(Z|[+-]\d\d:?\d\d))?$/i;
const DAY = 86_400_000;

function dateOrder(rows: string[][], mapping: Mapping) {
  if (mapping.mode !== "auto") return mapping.mode;
  let dmy = false,
    mdy = false,
    ambiguous = false,
    equivalent = false;
  for (const row of rows) {
    const parts = localDate.exec(row[mapping.time]);
    if (!parts) continue;
    const a = +parts[1],
      b = +parts[2];
    if (a < 1 || b < 1 || a > 31 || b > 31) continue;
    if (a === b && a <= 12) {
      equivalent = true;
      continue;
    }
    if (a > 12 && b <= 12) dmy = true;
    else if (b > 12 && a <= 12) mdy = true;
    else if (a <= 12 && b <= 12) ambiguous = true;
  }
  if (dmy && mdy)
    throw new Error("Mixed day/month order. Use a consistent date format.");
  if (ambiguous && !dmy && !mdy)
    throw new Error(
      "Ambiguous dates. Choose day/month/year or month/day/year for this export.",
    );
  return dmy ? "dmy" : mdy ? "mdy" : equivalent ? "dmy" : "auto";
}

type TimeKind = "elapsed" | "epoch" | "clock" | "date" | "utc";
type Stamp = { ms: number; kind: TimeKind; numericUnit?: number };

function stamp(raw: string, mode: TimeMode): Stamp | null {
  if (!raw) return null;
  if (
    mode === "seconds" ||
    mode === "milliseconds" ||
    (mode === "auto" && /^[+\-.\d]/.test(raw) && !raw.includes(":"))
  ) {
    const num = /^[+\-.\d]/.test(raw) ? numeric(raw) : null;
    if (num !== null) {
      const unit =
        mode === "milliseconds" || (mode === "auto" && Math.abs(num) >= 1e11)
          ? 1
          : 1000;
      const ms = num * unit;
      if (!Number.isFinite(ms) || Math.abs(ms) > 8.64e15) return null;
      return {
        ms,
        kind: Math.abs(ms) >= 1e11 ? "epoch" : "elapsed",
        numericUnit: unit,
      };
    }
    if (mode !== "auto") return null;
  }
  const iso = isoDate.exec(raw);
  const local = mode === "dmy" || mode === "mdy" ? localDate.exec(raw) : null;
  const date = iso || local;
  const fields = clock.exec(date ? (date[4] ?? "00:00") : raw);
  if (!fields) return null;
  const [, hh, mm, ss = "0", fraction = "", ampm, zone] = fields;
  let hour = +hh;
  if (ampm) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (ampm.toLowerCase() === "pm" ? 12 : 0);
  }
  if (hour > 23 || +mm > 59 || +ss > 59) return null;
  let ms =
    ((hour * 60 + +mm) * 60 + +ss) * 1000 +
    +fraction.slice(0, 3).padEnd(3, "0");
  if (!date) return zone ? null : { ms, kind: "clock" };

  const year = +(iso ? date[1] : date[3]);
  const month = +(iso || mode === "dmy" ? date[2] : date[1]);
  const day = +(iso ? date[3] : mode === "dmy" ? date[1] : date[2]);
  const base = Date.UTC(year, month - 1, day);
  if (
    year < 1000 ||
    month < 1 ||
    month > 12 ||
    new Date(base).getUTCDate() !== day
  )
    return null;
  if (zone && zone.toUpperCase() !== "Z") {
    const hours = +zone.slice(1, 3),
      minutes = +zone.slice(-2);
    if (hours > 23 || minutes > 59) return null;
    ms -= (zone[0] === "+" ? 1 : -1) * (hours * 60 + minutes) * 60_000;
  }
  return { ms: base + ms, kind: zone ? "utc" : "date" };
}

function displayTime(ms: number, kind: TimeKind) {
  if (kind === "elapsed") return String(ms / 1000) + " s";
  const iso = new Date(ms)
    .toISOString()
    .replace(/\.000Z$/, "Z")
    .slice(0, -1);
  if (kind === "clock") {
    const days = Math.floor(ms / DAY);
    return (days > 0 ? `Day ${days + 1} · ` : "") + iso.slice(11);
  }
  return iso.replace("T", " ") + (kind === "date" ? "" : " UTC");
}

function validate(table: RawTable, m: Mapping) {
  if (
    !["auto", "iso", "dmy", "mdy", "seconds", "milliseconds"].includes(m.mode)
  )
    throw new Error("Choose a supported timestamp format.");
  if (!Array.isArray(m.tags) || !m.tags.length || m.tags.length > 12)
    throw new Error("Select between 1 and 12 numeric signal columns.");
  const columns = [m.time, ...m.tags.map((t) => t.column)];
  if (m.machine !== null) columns.push(m.machine);
  if (m.event !== null) columns.push(m.event);
  if (columns.some((i) => !Number.isInteger(i) || !table.headers[i]))
    throw new Error(
      "Check the timestamp and mapped columns against this file.",
    );
  if (new Set(columns).size !== columns.length)
    throw new Error(
      "A column can only be used once. Check the time, machine, alarm and tag selections.",
    );
  const used = new Set<string>();
  for (const tag of m.tags) {
    if (
      typeof tag.name !== "string" ||
      !tag.name.trim() ||
      typeof tag.unit !== "string"
    )
      throw new Error("Give every signal a name. The unit is optional.");
    if (tag.name.length > 120 || tag.unit.length > 48)
      throw new Error("Use up to 120 characters for a name and 48 for a unit.");
    if (used.has(tag.name.trim().toLowerCase()))
      throw new Error("Give each mapped signal a distinct name.");
    used.add(tag.name.trim().toLowerCase());
    if (
      !Number.isFinite(tag.scale) ||
      !tag.scale ||
      !Number.isFinite(tag.offset)
    )
      throw new Error(
        `Check the scale and offset for ${tag.name}. Scale cannot be zero.`,
      );
  }
}

function timeline(rows: string[][], m: Mapping, quality: Recording["quality"]) {
  const mode = dateOrder(rows, m);
  const points: { row: string[]; ms: number }[] = [];
  let type: Stamp | undefined;
  let rollover = 0,
    previous = -Infinity;
  let precise = false;
  for (const row of rows) {
    const time = stamp(row[m.time], mode);
    if (!time) {
      quality.skipped++;
      continue;
    }
    if (!type) type = time;
    if (time.kind !== type.kind || time.numericUnit !== type.numericUnit)
      throw new Error(
        "Mixed timestamp formats, units or time zones. Use a single format across readings.",
      );
    let ms = time.ms;
    if (time.kind === "clock") {
      // Clock-only rows more than 12 h behind the prior reading cross midnight.
      if (previous - (rollover + ms) > DAY / 2) rollover += DAY;
      ms += rollover;
    }
    if (time.numericUnit === undefined && /:\d\d[.,]\d{4}/.test(row[m.time]))
      precise = true;
    if (ms < previous) quality.reordered = true;
    points.push({ row, ms });
    previous = ms;
  }
  if (!type || points.length < 2)
    throw new Error(
      "Need two valid timestamps for this machine. Check the time column and format.",
    );
  if (quality.reordered) points.sort((a, b) => a.ms - b.ms);
  if (rollover)
    quality.warnings.push(
      "Clock rolled back over 12 h. Assumed a midnight crossing.",
    );
  if (precise)
    quality.warnings.push("Clock precision truncated to milliseconds.");
  if (quality.skipped)
    quality.warnings.push("Excluded rows with unreadable timestamps.");
  if (type.kind === "epoch")
    quality.warnings.push("Numeric Unix timestamps displayed in UTC.");
  return { points, kind: type.kind };
}

export function activeEvent(text: string) {
  if (
    !text ||
    numeric(text) === 0 ||
    /^(?:ok|off|clear(?:ed)?|normal|running|run|idle|none|null|n\/a|no alarm|no fault|healthy|good|-)$/i.test(
      text,
    )
  )
    return "";
  return text;
}

export function toRecording(
  table: RawTable,
  mapping: Mapping,
  source: string,
  machine: string,
): Recording {
  validate(table, mapping);
  const { machine: id, event } = mapping;
  const selected = machine.trim();
  if (id !== null && !selected)
    throw new Error("Choose one machine to avoid mixing readings.");
  const rows =
    id === null ? table.rows : table.rows.filter((r) => r[id] === selected);
  if (!rows.length) throw new Error("No readings found for this machine.");
  const quality: Recording["quality"] = {
    skipped: 0,
    duplicates: 0,
    reordered: false,
    missing: 0,
    warnings: [],
  };
  const { points, kind } = timeline(rows, mapping, quality);
  const times: number[] = [];
  const labels: string[] = [];
  const channels: Recording["channels"] = mapping.tags.map((tag) => ({
    ...tag,
    name: tag.name.trim(),
    unit: tag.unit.trim(),
    header: table.headers[tag.column],
    values: [],
  }));
  const events: Recording["events"] = [];
  let index = -1;
  let prevEvents = new Set<string>(),
    seenEvents = new Set<string>();
  for (const { row, ms } of points) {
    // Duplicate times can contain sparse measurements from distinct tags.
    // The last valid reading per tag wins. Empty cells never erase evidence.
    if (index >= 0 && times[index] === ms) quality.duplicates++;
    else {
      index++;
      times.push(ms);
      labels.push(displayTime(ms, kind));
      [prevEvents, seenEvents] = [seenEvents, prevEvents];
      seenEvents.clear();
      for (const tag of channels) tag.values.push(null);
    }
    for (const tag of channels) {
      const value = numeric(row[tag.column]);
      if (value === null) continue;
      const calibrated = value * tag.scale + tag.offset;
      if (Number.isFinite(calibrated)) tag.values[index] = calibrated;
    }
    if (event !== null) {
      const text = activeEvent(row[event]);
      if (text && !seenEvents.has(text)) {
        if (!prevEvents.has(text)) events.push({ index, text });
        seenEvents.add(text);
      }
    }
  }
  if (times.length < 2)
    throw new Error(
      "Need at least two distinct timestamps. Check the time column and precision.",
    );
  if (quality.duplicates)
    quality.warnings.push(
      "Merged equal times, keeping the last valid value per signal.",
    );
  for (const tag of channels) {
    let valid = 0;
    for (const value of tag.values) if (value !== null) valid++;
    if (!valid)
      throw new Error(
        `No numeric values for “${tag.name}”. Unmap it or check the source and scale.`,
      );
    quality.missing += times.length - valid;
  }
  if (quality.missing)
    quality.warnings.push("Blank and nonnumeric readings left as gaps.");
  const intervals = times
    .slice(1)
    .map((ms, i) => ms - times[i])
    .sort((a, b) => a - b);
  const mid = Math.floor(intervals.length / 2);
  const cadence =
    intervals.length % 2
      ? intervals[mid]
      : (intervals[mid - 1] + intervals[mid]) / 2;
  return {
    source,
    machine: selected || "Machine 1",
    times,
    labels,
    channels,
    events,
    cadence,
    quality,
  };
}
