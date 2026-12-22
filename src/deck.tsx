import { createUniqueId } from "solid-js";
import type { Incident } from "./recorder";

// The strip plots the incident's first warning channel. Its marker shares the
// real playhead. The little recorder can move without starting playback.
export function Deck(p: { record: Incident; time: number; playing: boolean }) {
  const id = createUniqueId();
  const coolant = p.record.id === "coolant";
  const y = (t: number) => {
    const s = p.record.samples[t];
    return Math.round(39 - (coolant ? s.pressure * 6 : s.vibration * 2.7));
  };
  const line = p.record.samples.map(({ t }) => t * 2 + "," + y(t)).join(" ");
  return (
    <svg
      viewBox="0 0 468 166"
      class="bb-deck"
      data-playing={p.playing}
      stroke="var(--key)"
      stroke-width="3.2"
      stroke-linejoin="round"
      stroke-linecap="round"
      aria-hidden="true"
      fill="var(--stock)"
    >
      <defs>
        <pattern
          id={id}
          width="4"
          height="4"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(30)"
        >
          <circle cx="2" cy="2" r=".95" fill="var(--key)" stroke="none" />
        </pattern>
      </defs>
      <g
        class="bb-flourish"
        fill="var(--op-yellow)"
        stroke="currentColor"
        stroke-width="2"
      >
        <path d="M405 21q1 14 12 15-11 2-12 16-2-14-13-16 11-1 13-15Z" />
        <path d="M153 21q1 11 10 12-9 1-10 12-2-11-10-12 8-1 10-12Z" />
      </g>
      <g fill="none" stroke="currentColor" stroke-width="2.5">
        <path d="M20 144h53m18 0h315m10 0h35m-236 8h54m88 0h28M111 27v12m-6-6h12M433 87v14m-7-7h14" />
        <path d="M166 123C128 151 65 115 96 110s-3 28-45 12Q30 113 27 89" />
      </g>
      <ellipse
        cx="272"
        cy="139"
        rx="97"
        ry="7"
        stroke="none"
        fill="currentColor"
      />
      <g class="bb-groove">
        <g transform="translate(40 51) rotate(7)">
          <path d="M-10-4h159v57H-10l6-7-6-7 6-7-6-7 6-7-6-7 6-7Z" />
          <path d="M1 3h137M1 46h137" stroke-dasharray="2 7" stroke-width="3" />
          <polyline
            points={line}
            fill="none"
            stroke-width="2.1"
            stroke="var(--key)"
          />
          <g transform={"translate(" + p.time * 2 + " 0)"}>
            <path d="M0 6v37" stroke-width="1.5" />
            <circle
              cy={y(p.time)}
              r="5"
              fill="var(--op-orange)"
              stroke-width="2.5"
            />
          </g>
        </g>
        <g transform="rotate(-4 269 92)">
          <path d="M190 80C186-7 343-10 347 80" stroke-width="18" fill="none" />
          <path
            d="M190 80C186-7 343-10 347 80"
            stroke="var(--stock)"
            stroke-width="3"
            fill="none"
          />
          <rect
            x="211"
            y="38"
            width="24"
            height="15"
            rx="4"
            fill="var(--op-yellow)"
          />
          <rect x="239" y="38" width="24" height="15" rx="4" />
          <rect x="267" y="38" width="24" height="15" rx="4" />
          <path
            d="M192 46h144q16 0 24 11l6 8v56q0 15-15 15H195q-13 0-13-13V57q0-11 10-11Z"
            fill="var(--op-orange)"
          />
          <path
            d="M336 47q8 0 8 14v61q0 12-9 14h16q15 0 15-15V65l-7-10q-7-9-23-8Z"
            fill={"url(#" + id + ")"}
          />
          <path d="M196 53h53m6 0h7" stroke="var(--stock)" />
          <rect
            x="196"
            y="60"
            width="135"
            height="47"
            rx="14"
            fill="var(--key)"
          />
          <g class="bb-eyes">
            {[231, 295].map((x) => (
              <g transform={"translate(" + x + " 84)"}>
                <circle r="20" stroke="none" />
                <g transform={"translate(" + (p.time / 6 - 5) + " 1)"}>
                  <ellipse rx="8" ry="12" fill="var(--key)" />
                  <circle cx="2" cy="-5" r="3.1" stroke="none" />
                </g>
              </g>
            ))}
          </g>
          <path d="M249 115q15 6 30-1c-3 17-26 17-30 1Z" fill="var(--key)" />
          <path
            d="M257 124q7-5 14-1-6 6-14 1Z"
            stroke="none"
            fill="var(--op-lilac)"
          />
          <path
            d="m225 115-3 5m11-5-3 5m74-5-3 5m-5-5-3 5"
            stroke-width="2.3"
          />
          {[175, 352].map((x) => (
            <g transform={"translate(" + x + " 0)"}>
              <rect
                x="-8"
                y="65"
                width="23"
                height="53"
                rx="10"
                fill="var(--key)"
              />
              <rect
                x="-15"
                y="70"
                width="20"
                height="42"
                rx="9"
                fill="var(--op-lilac)"
              />
              <path d="M-9 80v20" stroke="var(--stock)" />
            </g>
          ))}
        </g>
        <path
          d="M377 65l9-11m-6 23 18-4m-18 16 12 4m-241-29-10-9"
          stroke="currentColor"
          fill="none"
        />
      </g>
    </svg>
  );
}
