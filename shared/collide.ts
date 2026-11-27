// SPDX-License-Identifier: AGPL-3.0-or-later
/** Circular body used for collision resolution. */
export interface Body {
  id: string;
  x: number;
  y: number;
  radius: number;
}

/**
 * Pushes overlapping bodies apart until none overlap (or `passes` runs out). The pinned body
 * never moves: it is the one the user is dragging, everything else makes room for it. Pushed
 * bodies may push others in turn. Deterministic.
 */
export function makeRoom(
  bodies: readonly Body[],
  pinned: string | null,
  padding = 8,
  passes = 30,
): Map<string, { x: number; y: number }> {
  const b = bodies.map((body) => ({ ...body }));
  const n = b.length;
  for (let pass = 0; pass < passes; pass++) {
    let overlaps = false;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const p = b[i];
        const q = b[j];
        const want = p.radius + q.radius + padding;
        let dx = q.x - p.x;
        let dy = q.y - p.y;
        // Cheap reject before the square root.
        if (Math.abs(dx) >= want || Math.abs(dy) >= want) continue;
        let d = Math.hypot(dx, dy);
        if (d >= want) continue;
        overlaps = true;
        if (d < 1e-6) {
          // Same spot: separate along x, deterministically by index.
          dx = 1;
          dy = 0;
          d = 1;
        }
        const push = want - d;
        const ux = dx / d;
        const uy = dy / d;
        // Share of the push each side takes; the pinned body takes none.
        const pShare = p.id === pinned ? 0 : q.id === pinned ? 1 : 0.5;
        const qShare = 1 - pShare;
        p.x -= ux * push * pShare;
        p.y -= uy * push * pShare;
        q.x += ux * push * qShare;
        q.y += uy * push * qShare;
      }
    }
    if (!overlaps) break;
  }
  return new Map(b.map((body) => [body.id, { x: body.x, y: body.y }]));
}
