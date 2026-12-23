/** All indices into these arrays are zero based. Time is in milliseconds. */
export interface RawTable {
  headers: string[];
  rows: string[][];
}
export type TimeMode =
  | "auto"
  | "iso"
  | "dmy"
  | "mdy"
  | "seconds"
  | "milliseconds";
export interface Tag {
  column: number;
  name: string;
  unit: string;
  scale: number;
  offset: number;
}
export interface Mapping {
  time: number;
  mode: TimeMode;
  machine: number | null;
  event: number | null;
  tags: Tag[];
}
export interface Recording {
  source: string;
  machine: string;
  times: number[];
  /** Display timestamps including date if provided, time zone / elapsed context and subsecond precision where needed. */
  labels: string[];
  channels: (Tag & { header: string; values: (number | null)[] })[];
  events: { index: number; text: string }[];
  /** Median interval in milliseconds. */
  cadence: number;
  quality: {
    skipped: number;
    duplicates: number;
    reordered: boolean;
    missing: number;
    warnings: string[];
  };
}
export interface Pivot {
  time: number;
  tag: number;
  value: number;
  machine: number | null;
  event: number | null;
}
export interface DataSource {
  kind: "File" | "API" | "Example" | "Pasted";
  name: string;
  input: RawTable;
  endpoint?: string;
}
export interface Session {
  source: DataSource;
  pivot: Pivot | null;
  mapping: Mapping;
  recording: Recording;
}
