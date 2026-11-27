// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Deterministic force-directed layout: no randomness, no animation. The same input always
 * produces the same picture, so it can be computed once per data change and tested.
 */

export interface ForceNode {
  id: string;
  /** Collision radius in layout units. */
  radius: number;
}

export interface ForceLayout {
  /** Node centres, shifted so the bounding box (radius included) starts at (0, 0). */
  positions: Map<string, { x: number; y: number }>;
  width: number;
  height: number;
}

interface Options {
  /** Preferred edge length between node rims. */
  linkDistance?: number;
  /** Extra space kept between node rims. */
  padding?: number;
  iterations?: number;
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

export function forceLayout(
  nodes: readonly ForceNode[],
  edges: ReadonlyArray<readonly [string, string]>,
  opts: Options = {},
): ForceLayout {
  const linkDistance = opts.linkDistance ?? 70;
  const padding = opts.padding ?? 28;
  const n = nodes.length;
  const iterations = opts.iterations ?? (n > 200 ? 150 : 300);
  if (n === 0) return { positions: new Map(), width: 0, height: 0 };

  const index = new Map(nodes.map((node, i) => [node.id, i]));
  const links = edges
    .map(([a, b]) => [index.get(a), index.get(b)] as const)
    .filter((l): l is readonly [number, number] => l[0] !== undefined && l[1] !== undefined && l[0] !== l[1]);

  // Sunflower seeding: evenly spread, deterministic, no two nodes on the same spot.
  const spread = linkDistance * 0.9;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const r = spread * Math.sqrt(i + 0.5);
    x[i] = r * Math.cos(i * GOLDEN_ANGLE);
    y[i] = r * Math.sin(i * GOLDEN_ANGLE);
  }
  const radius = nodes.map((node) => node.radius);

  const repulsion = 2 * linkDistance * linkDistance;
  const gravity = 0.012;
  for (let step = 0; step < iterations; step++) {
    const heat = 1 - step / iterations; // cools from 1 to 0
    const dx = new Float64Array(n);
    const dy = new Float64Array(n);

    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let ex = x[i] - x[j];
        let ey = y[i] - y[j];
        let d = Math.hypot(ex, ey);
        if (d < 1e-6) {
          ex = (i - j) * 0.01;
          ey = 0.01;
          d = Math.hypot(ex, ey);
        }
        const rim = d - radius[i] - radius[j];
        // Inverse-square push, plus a hard shove when rims overlap.
        let f = repulsion / Math.max(d * d, 1);
        if (rim < padding) f += (padding - rim) * 0.5;
        const fx = (ex / d) * f;
        const fy = (ey / d) * f;
        dx[i] += fx;
        dy[i] += fy;
        dx[j] -= fx;
        dy[j] -= fy;
      }
    }

    for (const [a, b] of links) {
      const ex = x[b] - x[a];
      const ey = y[b] - y[a];
      const d = Math.max(Math.hypot(ex, ey), 1e-6);
      const want = linkDistance * 0.5 + radius[a] + radius[b];
      const f = (d - want) * 0.15;
      const fx = (ex / d) * f;
      const fy = (ey / d) * f;
      dx[a] += fx;
      dy[a] += fy;
      dx[b] -= fx;
      dy[b] -= fy;
    }

    const limit = linkDistance * (0.05 + heat);
    for (let i = 0; i < n; i++) {
      dx[i] -= x[i] * gravity;
      dy[i] -= y[i] * gravity;
      const len = Math.hypot(dx[i], dy[i]);
      const scale = len > limit ? limit / len : 1;
      x[i] += dx[i] * scale;
      y[i] += dy[i] * scale;
    }
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    minX = Math.min(minX, x[i] - radius[i]);
    minY = Math.min(minY, y[i] - radius[i]);
    maxX = Math.max(maxX, x[i] + radius[i]);
    maxY = Math.max(maxY, y[i] + radius[i]);
  }
  const positions = new Map<string, { x: number; y: number }>();
  nodes.forEach((node, i) => positions.set(node.id, { x: x[i] - minX, y: y[i] - minY }));
  return { positions, width: maxX - minX, height: maxY - minY };
}
