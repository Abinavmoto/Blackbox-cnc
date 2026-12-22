import type { Incident, Sample } from "./recorder";

const ink = "var(--op-ink)",
  muted = "var(--op-muted)",
  rule = "var(--op-rule)";
const panel = "var(--op-panel)",
  well = "var(--op-well)",
  action = "var(--op-action)";
const danger = "var(--op-danger)",
  violet = "var(--op-violet)";
const ticks = (n: number) => Array.from({ length: n }, (_, i) => i);

function drum(y: number, radius: number, height: number) {
  const arc = `a${radius} ${radius * 0.38} 0 0 0 ${radius * 2} 0`;
  return (
    <g transform={`translate(${196 - radius} ${y})`}>
      <path d={`M0 0v${height}${arc}v-${height}Z`} fill={well} />
      <path
        d={`M0 0${arc} M0 2${arc}`}
        fill="none"
        stroke={muted}
        stroke-width=".7"
      />
      {[0.15, 0.21, 0.43, 1.5, 1.8].map((x) => (
        <path
          d={`M${radius * x} ${radius * 0.38 * Math.sqrt(1 - (1 - x) ** 2)}v${height}`}
          stroke={rule}
          stroke-linecap="butt"
          stroke-width={x === 0.43 ? radius * 0.22 : 1}
        />
      ))}
      <ellipse cx={radius} cy="0" rx={radius} ry={radius * 0.38} fill={rule} />
    </g>
  );
}

function blank() {
  return (
    <g>
      <path d="M99 199 214 251 293 215V229L214 265 99 213Z" fill={well} />
      <path d="M214 251v14l79-36v-14z" fill={rule} />
      <path
        d="M99 210l115 52 79-36"
        fill="none"
        stroke={muted}
        stroke-width=".65"
      />
      <g transform="matrix(.9 .41 -.9 .41 196 207)">
        <rect x="-64" y="-44" width="128" height="88" fill={panel} />
        <rect
          x="-60"
          y="-40"
          width="120"
          height="80"
          fill={well}
          stroke={muted}
          stroke-width=".75"
        />
        {[-49, 49].map((x) =>
          [-29, 29].map((y) => (
            <g transform={`translate(${x} ${y})`}>
              <circle r="7" fill={rule} />
              <circle r="4" fill={panel} stroke={muted} />
            </g>
          )),
        )}
        <rect x="-42" y="-15" width="83" height="30" rx="15" fill={rule} />
        <path d="M-41 5q1-13 15-13h52q13 0 14 13" stroke={muted} fill="none" />
        <path
          d="M-24 0H31"
          stroke={muted}
          fill="none"
          stroke-dasharray="6 3 1 3"
          stroke-width=".65"
        />
        {ticks(8).map((i) => (
          <path
            d={`M${i * 4 - 20} 23l10 10`}
            stroke={muted}
            stroke-width=".6"
          />
        ))}
      </g>
    </g>
  );
}

function housing() {
  return (
    <g>
      <path d="M142 31 186 11 250 40 206 60Z" fill={well} />
      <path d="M142 31 206 60V113L142 84Z" fill="var(--op-yellow)" />
      <path d="M206 60 250 40V93L206 113Z" fill="var(--op-orange)" />
      <path
        d="M142 78l64 29 44-20 M142 36l64 29 44-20"
        fill="none"
        stroke={muted}
        stroke-width=".8"
      />
      <g transform="matrix(1 .45 0 1 142 31)">
        {[8, 56].map((x) =>
          [12, 40].map((y) => <circle cx={x} cy={y} r="1.75" fill={rule} />),
        )}
        {ticks(6).map((i) => (
          <rect
            x="16"
            y={12 + i * 4.8}
            width="32"
            height="1.8"
            rx=".9"
            fill={muted}
            stroke="none"
          />
        ))}
      </g>
      <g
        transform="matrix(1 -.45 0 1 206 60)"
        stroke={muted}
        stroke-width=".75"
      >
        <rect x="6" y="9" width="32" height="33" rx="1" fill={well} />
        {ticks(13).map((i) => (
          <path d={`M${7 + i * 2} 41l5 -8`} />
        ))}
        <path d="M12 17h19M12 21h15M12 25h9" stroke={ink} stroke-width="2" />
      </g>
      {[
        [155, 31],
        [186, 17],
        [237, 40],
        [206, 54],
      ].map(([x, y]) => (
        <ellipse cx={x} cy={y} rx="3" ry="1.35" fill={panel} stroke={muted} />
      ))}
      {drum(22, 23, 13)}
      <ellipse cx="196" cy="22" rx="16" ry="6" fill={panel} />
      <ellipse cx="196" cy="22" rx="9" ry="3" fill={well} stroke={muted} />
    </g>
  );
}

function cutter() {
  return (
    <g>
      <path d="M190 153v52q6 5 12 0v-52" fill={well} />
      {ticks(3).map((i) => (
        <path
          d={`M190 ${191 - i * 10}c0 6 12 8 12 14v-6c-2-5-10-6-12-13Z`}
          fill={ink}
          stroke="none"
        />
      ))}
      {drum(143, 19, 17)}
      {ticks(7).map((i) => {
        const a = ((i + 1) * Math.PI) / 8;
        return (
          <path
            d={`M${196 + 17 * Math.cos(a)} ${146 + 6.7 * Math.sin(a)}v11`}
            stroke={muted}
            stroke-linecap="butt"
            stroke-width="2"
          />
        );
      })}
      <path d="M169 120l9 24q18 13 36 0l9-24" fill={panel} />
      <path
        d="M191 128l2 20m13-20-2 20"
        stroke={rule}
        stroke-width="5"
        stroke-linecap="butt"
      />
      {drum(108, 28, 13)}
      {drum(90, 37, 15)}
      {housing()}
    </g>
  );
}

// Each joint follows the bend of the coolant hose.
const hose = [
  [142, 68, 77],
  [130, 70, 62],
  [119, 76, 42],
  [112, 86, 20],
  [109, 98, -4],
  [112, 110, -25],
  [119, 121, -42],
  [128, 130, -48],
];

export function Spindle(p: { sample: Sample; incident: Incident }) {
  const s = () => p.sample;
  const coolant = () => (s().pressure < 4 ? danger : action);
  const vibration = () => (s().vibration > 4.5 ? danger : violet);
  const load = () => (s().load > 100 ? danger : ink);
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 400 270"
      width="100%"
      style={{ display: "block", height: "auto" }}
      role="img"
      aria-label={`${p.incident.machine} at ${s().time}. Spindle ${s().rpm} rpm, ${s().load}% load, coolant ${s().pressure} bar, vibration ${s().vibration} mm/s.`}
      fill="none"
      stroke={ink}
      stroke-width="1.15"
      stroke-linejoin="round"
      stroke-linecap="round"
    >
      <path
        d="M196 4V268 M76 152l246 112 M77 261l240-109"
        stroke={muted}
        stroke-opacity=".55"
        stroke-dasharray="6 3 1 3"
        stroke-width=".7"
      />
      {blank()}
      {cutter()}
      <g stroke={coolant()}>
        <ellipse cx="146" cy="69" rx="6" ry="10" fill={well} />
        {hose.map(([x, y, a]) => (
          <g transform={`translate(${x} ${y}) rotate(${a})`}>
            <circle r="7" fill={well} />
            <path d="M-9-3q9 4 18 0l-3 11q-6 3-12 0Z" fill={panel} />
            <path d="M-7 1q7 3 14 0" stroke-width=".65" />
          </g>
        ))}
        <g transform="translate(139 140) rotate(-48)">
          <path d="M-8-8q8 3 16 0L4 16q-4 2-8 0Z" fill={well} />
          <path d="M-8-5q8 3 16 0M-5 11q5 2 10 0" />
        </g>
        <path
          class="bb-water"
          d="M152 152Q170 168 189 203 M149 154Q169 175 185 205"
          stroke-dasharray={s().pressure < 4 ? "3 6" : "8 1"}
          stroke-width="1.6"
        />
        <path
          d="M182 201l-10-5m14 10-15 2m17 1-6 4M207 202l7-6m-6 10 11 2"
          opacity={s().pressure < 4 ? ".35" : "1"}
        />
      </g>
      <path
        class="bb-shake"
        d="M228 125q9 5 0 11m5-15q16 10 0 19m5-23q24 14 0 27"
        stroke={vibration()}
        opacity={s().vibration > 4.5 ? "1" : ".52"}
      />
      <g stroke-width=".9">
        <path d="M9 45H94L116 26H173" stroke={muted} />
        <circle cx="173" cy="26" r="2.5" fill={ink} stroke="none" />
        <path d="M390 45H304L250 69" stroke={load()} />
        <circle cx="250" cy="69" r="2.5" fill={load()} stroke="none" />
        <path d="M9 149H87L116 121" stroke={coolant()} />
        <circle cx="116" cy="121" r="2.5" fill={coolant()} stroke="none" />
        <path d="M390 149H298L251 130" stroke={vibration()} />
        <circle cx="251" cy="130" r="2.5" fill={vibration()} stroke="none" />
      </g>
      <g
        font-family="var(--op-mono)"
        font-size="10"
        fill={muted}
        stroke="none"
        letter-spacing=".7"
      >
        <text x="9" y="21">
          SPINDLE
        </text>
        <text x="390" y="21" text-anchor="end">
          LOAD
        </text>
        <text x="9" y="125">
          COOLANT
        </text>
        <text x="390" y="125" text-anchor="end">
          VIBRATION
        </text>
        <g font-size="13.5" letter-spacing="0" font-weight="600">
          <text x="9" y="39" fill={ink}>
            {s().rpm} rpm
          </text>
          <text x="390" y="39" text-anchor="end" fill={load()}>
            {s().load}%
          </text>
          <text x="9" y="143" fill={coolant()}>
            {s().pressure.toFixed(1)} bar
          </text>
          <text x="390" y="143" text-anchor="end" fill={vibration()}>
            {s().vibration.toFixed(1)} mm/s
          </text>
        </g>
      </g>
    </svg>
  );
}
