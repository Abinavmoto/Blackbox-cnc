export type GraphEdge = { from: string; to: string; label?: string };
export type Point = { x: number; y: number };
export const tile = { w: 132, h: 58 };
export function arrange(
  ids: string[],
  edges: readonly GraphEdge[],
  orbit: boolean,
  vertical: boolean,
) {
  const incoming = new Map(ids.map((id) => [id, 0]));
  const next = new Map(ids.map((id) => [id, [] as string[]]));
  if (incoming.size !== ids.length)
    return { error: "Use a unique ID for each node." } as const;
  for (const { from, to } of edges) {
    if (!incoming.has(from) || !incoming.has(to))
      return { error: "Check the endpoints of every connection." } as const;
    next.get(from)!.push(to);
    incoming.set(to, incoming.get(to)! + 1);
  }
  let wave = ids.filter((id) => !incoming.get(id));
  const layers: string[][] = [];
  let visited = 0;
  while (wave.length) {
    layers.push(wave);
    visited += wave.length;
    const ready: string[] = [];
    for (const id of wave)
      for (const child of next.get(id)!) {
        const left = incoming.get(child)! - 1;
        incoming.set(child, left);
        if (!left) ready.push(child);
      }
    wave = ready;
  }
  const points = new Map<string, Point>();
  // Cyclic networks have no topological ordering. Keep all connections in a ring.
  const cyclic = visited !== ids.length;
  if (cyclic && ids.length === 1) {
    // A self-loop has no zero-indegree node, so it cannot enter a flow layer.
    points.set(ids[0], { x: 90, y: 66 });
    return { points, width: 180, height: 120, cyclic };
  }
  if ((orbit || cyclic) && ids.length > 1) {
    const r = Math.max(1, 1 / (2 * Math.sin(Math.PI / ids.length)));
    const rx = r * 190,
      ry = r * 102;
    ids.forEach((id, i) => {
      const angle = (i * 2 * Math.PI) / ids.length - Math.PI / 2;
      points.set(id, {
        x: rx + 90 + rx * Math.cos(angle),
        y: ry + 66 + ry * Math.sin(angle),
      });
    });
    return { points, width: 2 * rx + 180, height: 2 * ry + 132, cyclic };
  }
  const span = layers.reduce((n, layer) => Math.max(n, layer.length), 1);
  const count = Math.max(1, layers.length);
  const width = (vertical ? span * 154 : count * 190) + (vertical ? 18 : -12);
  const height = vertical ? count * 104 + 4 : span * 91 + 24;
  layers.forEach((layer, depth) =>
    layer.forEach((id, i) => {
      const offset = i - (layer.length - 1) / 2;
      points.set(
        id,
        vertical
          ? { x: width / 2 + 154 * offset, y: 54 + 104 * depth }
          : { x: 89 + depth * 190, y: height / 2 + offset * 91 },
      );
    }),
  );
  return { points, width, height, cyclic };
}
export function connector(
  a: Point,
  b: Point,
  orbit: boolean,
  vertical: boolean,
) {
  if (a === b) return `M${a.x + 28},${a.y - 29}c32 -38 -92 -38 -60 0`;
  if (orbit) {
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const inset =
      1 /
      Math.max(
        Math.abs(dx) / (tile.w / 2 + 3),
        Math.abs(dy) / (tile.h / 2 + 3),
      );
    const x = a.x + inset * dx,
      y = a.y + inset * dy;
    const bend = 18 / Math.hypot(dx, dy);
    return `M${x} ${y} Q${(a.x + b.x) / 2 - bend * dy} ${(a.y + b.y) / 2 + bend * dx} ${b.x - inset * dx} ${b.y - inset * dy}`;
  }
  if (vertical) {
    const mid = (a.y + b.y) / 2;
    return `M${a.x} ${a.y + tile.h / 2} C${a.x} ${mid} ${b.x} ${mid} ${b.x} ${b.y - tile.h / 2 - 3}`;
  }
  const mid = (a.x + b.x) / 2;
  return `M${a.x + tile.w / 2} ${a.y} C${mid} ${a.y} ${mid} ${b.y} ${b.x - tile.w / 2 - 3} ${b.y}`;
}
