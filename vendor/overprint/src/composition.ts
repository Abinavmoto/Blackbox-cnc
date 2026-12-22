export type StackSample = {
  label: string;
  values: readonly (number | null)[];
};

export function stacks(
  series: readonly string[],
  points: readonly StackSample[],
  share: boolean,
) {
  if (
    !series.length ||
    series.some((s) => !s.trim()) ||
    new Set(series).size !== series.length
  )
    return;
  const rows = [];
  let peak = 0;
  for (const point of points) {
    const { values } = point;
    if (
      values.length !== series.length ||
      values.some((v) => v !== null && (!Number.isFinite(v) || v < 0))
    )
      return;
    // A missing segment makes the whole total unknown. Keep the measured cells in the table.
    const total = values.includes(null)
      ? null
      : values.reduce<number>((n, v) => n + (v ?? 0), 0);
    if (total !== null && !Number.isFinite(total)) return;
    peak = Math.max(peak, total ?? 0);
    rows.push({ ...point, total });
  }
  const max = share ? 100 : peak;
  return {
    max,
    rows: rows.map((r) => {
      let base = 0;
      const denominator = share ? r.total : peak;
      const segments = r.values.map((v) => {
        const height =
          denominator && r.total !== null ? (v ?? 0) / denominator : 0;
        const bottom = base;
        base += height;
        return { bottom, height };
      });
      return { ...r, segments };
    }),
  };
}
