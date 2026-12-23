# BLACKBOX

**What changed before the machine stopped?** Open a machine export in your browser, line up signals with a recorded alarm, and check whether a warning rule would have triggered earlier.

[**Open a recording**](https://abinavmoto.github.io/Blackbox-cnc/#import) · [Sample CSV](https://abinavmoto.github.io/Blackbox-cnc/sample.csv) · [Single-file offline app](https://github.com/Abinavmoto/Blackbox-cnc/blob/main/docs/index.html) · [Guided simulations](https://abinavmoto.github.io/Blackbox-cnc/)

## Try an investigation

Choose **Try sample → Open dashboard** on the [import screen](https://abinavmoto.github.io/Blackbox-cnc/#import). The fictional Press 04 export includes 151 readings and two alarms. With the full recording and **Motor overload** selected, hydraulic pressure starts a sustained drop 36 seconds before the alarm. The third reading confirms the change 34 seconds before it. Select the finding to see the readings behind it.

## Bring your own log

1. Choose **Import CSV**. Drop a CSV, TSV or JSON file, paste a table with headers, or fetch an API snapshot. Include some normal operation before the event.
2. Review the timestamp, time format, machine ID and alarm columns. Select a single machine when the file contains several. Both a column per tag and a row per tag are supported.
3. Rename tags, set units and check **Scale & offset**. Blackbox applies `raw × scale + offset`. A unit label alone leaves the number unchanged. **Save map** downloads a JSON template. **Load map** matches exact source names even if columns have moved. Maps include column and tag names, units, conversions and time settings. They omit readings, machine selections and endpoint URLs.
4. **Open dashboard** and select an alarm, or move to the relevant reading and choose **Mark incident**. Without an active alarm, the last reading is the initial reference. Narrow the time window or move to a steady point before the stop and choose **Start here**. Full recording shows recovery after the incident. Statistics and rules end at the incident.
5. Drag the cursor or use the arrow keys. **Pin reading** compares the current values against a fixed reading. Select a finding to jump to the first sample in a sustained change.
6. Test a threshold and consecutive reading count. The marker shows the first confirmed match, including the possibility that the condition already held at the start. Add notes, review the report and download a text copy for the maintenance team.

### Export formats

A separate column per tag works well for a PLC or SCADA trend export.

```csv
Timestamp,Machine,D140,Motor current [A],Alarm
2026-01-15T08:31:58Z,Press 04,746,27.1,
2026-01-15T08:31:59Z,Press 04,738,27.3,
2026-01-15T08:32:00Z,Press 04,746,27.35,Motor overload
```

For this example map `D140` to hydraulic pressure in bar with scale `0.1`. Use the longer [sample file](docs/sample.csv) to try shift detection.

Historian exports can use one tag per row. Blackbox groups readings by timestamp and machine. Signals recorded at different times remain sparse. Export on a common time grid if you need simultaneous samples.

```csv
Time,Machine,Tag,Value,Alarm
08:31:59,Press 04,Pressure,73.8,
08:31:59,Press 04,Current,27.3,
08:32:00,Press 04,Pressure,74.6,Motor overload
08:32:00,Press 04,Current,27.35,
```

- Use UTF-8 or BOM-marked UTF-16. Supported delimiters are comma, semicolon, tab and pipe. Use a decimal point or decimal comma without thousands separators.
- Time can be an ISO timestamp, a clock, a day-first or month-first date, elapsed time or Unix time. Specify seconds or milliseconds when needed. Ambiguous dates require a format choice. Calendar and clock precision is milliseconds. Use dated timestamps for multiple days.
- Limits are 10 MiB, 100,000 source rows, 256 columns and 1 million cells, including after grouping. Choose up to 12 numeric signals. Two distinct times are needed for replay. Shift detection needs at least eight readings.
- Check skipped timestamps, merged duplicates, ordering and missing values under **Import checks**. For repeated timestamps in a column export, the last valid reading per signal wins. In a row-per-tag export the last non-empty field wins for the same machine, timestamp and tag. Repeated active alarm codes on adjacent samples are counted once. Common inactive states such as `0`, `OK` and `Normal` are ignored.

### API snapshots and privacy

**API snapshot → Use example URL → Fetch snapshot** reads the [sample export](https://abinavmoto.github.io/Blackbox-cnc/sample.csv) on the hosted site. Supply a direct HTTPS URL to a CSV or JSON response. Flat JSON objects in an array, a `data` or `rows` wrapper, and `columns` with row arrays are supported. For example, an endpoint can return the following data.

```json
{"data":[{"time":0,"rpm":1450,"alarm":""},{"time":1,"rpm":0,"alarm":"Drive trip"}]}
```

The connector makes one manual GET with a 15-second timeout. It sends no cookies, authorization headers, referrer or local readings. Redirects, login and polling are disabled. The endpoint must allow the browser origin through CORS. Keep credentials out of URLs. Use a local export for private systems.

Local files, pasted data, notes and mappings are processed in the tab. Reloading clears the session. Download a map or report before leaving. Reports can contain source names, machine identifiers, event text and notes. Review them before sharing. For disconnected use, choose **Download raw file** on [docs/index.html](docs/index.html) and open it locally. Fonts, examples and analysis are included.

### Interpreting a shift

Blackbox estimates the reference median over the first 20% of the selected time through the incident, allowing at least five rows. It skips baselines with fewer than five valid readings, less than 75% coverage, large gaps or a clear ramp. The band extends by the larger of 2% of the absolute median or four times the scaled median absolute deviation. A small floating-point floor applies.

Three consecutive readings outside the same side of the band confirm a shift. Missing values and gaps greater than three median sample intervals reset a streak. The first outside reading and the confirmation time are shown separately. Normal cycle transitions can trigger a shift. Timing alone cannot establish root cause or predict a failure. The dashboard never writes to a controller.

## Guided CNC simulations

[Watch the walkthrough](media/walkthrough.mp4) · [Explore simulated recordings](src/recorder.ts)

![Simulated CNC-07 trip with four synchronized sensor traces and a spindle diagram](media/blackbox.png)

1. Select **Pin reading**, then **Replay last 18 s**. On CNC-07, spindle load climbs from 53% to 121%. That's a change of 68 percentage points (pp).
2. Drag across the chart or choose an event to see the spindle at that second. With the chart focused, use the arrow keys to step and Space to play or pause.
3. Choose **Investigate**. You can keep exploring while the checks run. Open **Tool trace** to jump to the sample behind each finding.
4. **Test a rule.** At 4 bar, change the number of consecutive samples from one to five. Your warning shrinks from 18 seconds to 14.
5. **Review the report.** Approve a local text download or decline. Switching recordings clears the decision and the pin.

### Two recordings, two different clues

| Machine | Trip | What to look for |
| --- | --- | --- |
| CNC-07 | Spindle overload at 14:32:07 | Coolant pressure drops at 14:31:49 while spindle load is still low. |
| CNC-12 | Vibration trip at 09:13:18 | Vibration rises 11 seconds earlier while coolant pressure holds steady. Retry the simulated timeout to inspect the local samples. |

Both recordings are synthetic. The investigation follows a scripted sequence. The rule tester calculates alert times from the samples in your browser. A warning can guide an investigation, but timing alone cannot establish the cause of a trip. The demo never reads from or writes to a real controller.

## Develop locally

Use Node.js 24 and npm.

```sh
git clone https://github.com/Abinavmoto/Blackbox-cnc.git
cd Blackbox-cnc
npm ci
npm run build
```

Open [docs/index.html](docs/index.html) in a browser. To run the build, type checks, and tests together, install Chromium for Playwright first.

```sh
npx playwright install chromium
npm run check
```

## Inside Blackbox

- [Import and validation](src/importer.ts) parses exports and reconstructs their timelines. [Source adapters](src/sources.ts) handle snapshots, grouped tag rows and mapping templates.
- [Dashboard](src/dashboard.tsx) links the [interactive traces](src/trend.tsx) to the [analysis and report](src/investigate.ts).

- [Recorder](src/recorder.ts) generates two deterministic 1 Hz recordings and evaluates consecutive-sample rules.
- [Replay interface](src/blackbox.tsx) connects playback, event selection, evidence review, and report approval.
- [Header recorder](src/deck.tsx) plots the first warning signal on a paper strip. The marker follows the same playhead as the chart, even with reduced motion enabled.
- [Spindle diagram](src/spindle.tsx) renders the selected frame as an annotated SVG.

Built by [Abinavmoto](https://github.com/Abinavmoto) with [SolidJS](https://github.com/solidjs/solid) and [Overprint](https://github.com/vincentkoc/overprint) by Vincent Koc. The [vendored Overprint files](vendor/overprint/) retain their upstream notices. BLACKBOX is an independent project.
