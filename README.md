# BLACKBOX

**A flight recorder for CNC machines.** Replay the minute before a machine trips, inspect the first warning, and test how much time an alert could have bought.

[**Launch the live demo**](https://abinavmoto.github.io/Blackbox-cnc/) · [Download the offline demo](https://raw.githubusercontent.com/Abinavmoto/Blackbox-cnc/main/docs/index.html) · [Watch the walkthrough](media/walkthrough.mp4) · [Explore the recordings](src/recorder.ts)

![BLACKBOX at 14:31:49 with four synchronized sensor traces, a spindle diagram, and the first coolant pressure warning highlighted](media/blackbox.png)

## Investigate a trip

[Open BLACKBOX in your browser](https://abinavmoto.github.io/Blackbox-cnc/) or download [the single HTML file](docs/index.html) using GitHub’s **Download raw file** button and open it in your browser. The demo runs offline, including the fonts. No account, API key, or machine connection is needed.

1. Select **Pin reading**, then **Replay last 18 s**. On CNC-07, spindle load climbs from 53% to 121%. That's a change of 68 percentage points (pp).
2. Drag across the chart or choose an event to see the spindle at that second. With the chart focused, use the arrow keys to step and Space to play or pause.
3. Choose **Investigate**. You can keep exploring while the checks run. Open **Tool trace** to jump to the sample behind each finding.
4. **Test a rule.** At 4 bar, change the number of consecutive samples from one to five. Your warning shrinks from 18 seconds to 14.
5. **Review the report.** Approve a local text download or decline. Switching recordings clears the decision and the pin.

## Two recordings, two different clues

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

## Inside the demo

- [Recorder](src/recorder.ts) generates two deterministic 1 Hz recordings and evaluates consecutive-sample rules.
- [Replay interface](src/blackbox.tsx) connects playback, event selection, evidence review, and report approval.
- [Header recorder](src/deck.tsx) plots the first warning signal on a paper strip. The marker follows the same playhead as the chart, even with reduced motion enabled.
- [Spindle diagram](src/spindle.tsx) renders the selected frame as an annotated SVG.

Built by [Abinavmoto](https://github.com/Abinavmoto) with [SolidJS](https://github.com/solidjs/solid) and [Overprint](https://github.com/vincentkoc/overprint) by Vincent Koc. The [vendored Overprint files](vendor/overprint/) retain their upstream notices. BLACKBOX is an independent demo.
