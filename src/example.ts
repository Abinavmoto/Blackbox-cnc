/** A fictional press trip, deliberately not one of the built-in replay cases. */
export function exampleFile() {
  const rows = [
    "Timestamp,Machine,Hydraulic pressure [bar],Motor current [A],Speed [rpm],Temperature [°C],Alarm",
  ];
  for (let i = 0; i <= 150; i++) {
    const time = new Date(Date.UTC(2026, 0, 15, 8, 30, i)).toISOString();
    const ramp = (start: number, max: number) =>
      Math.min(max, Math.max(0, i - start));
    const stopped = i >= 121;
    rows.push(
      [
        time,
        "Press 04",
        (stopped ? 0 : 105 + Math.sin(i) * 0.75 - ramp(81, 22) * 1.4).toFixed(
          1,
        ),
        (stopped
          ? 0
          : 18 + Math.sin(i * 0.8) * 0.36 + ramp(99, 20) * 0.45
        ).toFixed(2),
        stopped ? 0 : 1498 + Math.round(Math.cos(i) * 4) - ramp(112, 8) * 13,
        (49 + 0.2 * Math.cos(i / 3) + ramp(106, 16) * 0.08).toFixed(1),
        i === 94 ? "Pressure warning" : i === 120 ? "Motor overload" : "",
      ].join(","),
    );
  }
  return rows.join("\r\n") + "\r\n";
}
