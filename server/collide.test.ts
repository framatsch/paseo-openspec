// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { type Body, makeRoom, stepRoom } from "../shared/collide";

const overlapping = (bodies: Body[], at: Map<string, { x: number; y: number }>, padding: number) => {
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const p = at.get(bodies[i].id);
      const q = at.get(bodies[j].id);
      assert.ok(p && q);
      if (Math.hypot(p.x - q.x, p.y - q.y) < bodies[i].radius + bodies[j].radius + padding - 1e-6) return true;
    }
  }
  return false;
};

test("collide: the pinned body stays, the others make room", () => {
  const bodies = [
    { id: "dragged", x: 100, y: 100, radius: 20 },
    { id: "a", x: 110, y: 100, radius: 20 },
    { id: "b", x: 100, y: 120, radius: 20 },
  ];
  const at = makeRoom(bodies, "dragged", 8);
  assert.deepEqual(at.get("dragged"), { x: 100, y: 100 });
  assert.equal(overlapping(bodies, at, 8), false);
  // Pushed away from the dragged body, not across it.
  assert.ok((at.get("a")?.x ?? 0) > 110);
  assert.ok((at.get("b")?.y ?? 0) > 120);
});

test("collide: pushes cascade to bodies that were not touched directly", () => {
  const bodies = [
    { id: "dragged", x: 0, y: 0, radius: 20 },
    { id: "a", x: 30, y: 0, radius: 20 },
    { id: "b", x: 75, y: 0, radius: 20 },
  ];
  const at = makeRoom(bodies, "dragged", 8);
  assert.equal(overlapping(bodies, at, 8), false);
  assert.ok((at.get("b")?.x ?? 0) > 75);
});

test("collide: no overlap means nothing moves", () => {
  const bodies = [
    { id: "a", x: 0, y: 0, radius: 10 },
    { id: "b", x: 100, y: 0, radius: 10 },
  ];
  const at = makeRoom(bodies, "a");
  assert.deepEqual(at.get("b"), { x: 100, y: 0 });
});

test("collide: identical positions are separated deterministically", () => {
  const bodies = [
    { id: "a", x: 5, y: 5, radius: 10 },
    { id: "b", x: 5, y: 5, radius: 10 },
  ];
  const one = makeRoom(bodies, "a");
  const two = makeRoom(bodies, "a");
  assert.deepEqual([...one], [...two]);
  assert.equal(overlapping(bodies, one, 8), false);
});

test("stepRoom: crossing a neighbor does not flip it to the opposite side", () => {
  const home = new Map([
    ["dragged", { x: 0, y: 0 }],
    ["neighbor", { x: 40, y: 6 }],
  ]);
  let neighbor = { x: 40, y: 6 };
  for (const x of [15, 30, 40, 50]) {
    const at = stepRoom(
      [
        { id: "dragged", x, y: 0, radius: 20 },
        { id: "neighbor", x: neighbor.x, y: neighbor.y, radius: 20 },
      ],
      home,
      "dragged",
      24,
    );
    neighbor = at.get("neighbor")!;
    assert.ok(neighbor.y > 6, `expected neighbor.y > 6 at x=${x}, got ${neighbor.y}`);
    assert.ok(Math.hypot(neighbor.x - x, neighbor.y) >= 64 - 1e-6);
  }
});

test("stepRoom: neighbor glides back toward home once dragged away", () => {
  const home = new Map([
    ["dragged", { x: 0, y: 0 }],
    ["neighbor", { x: 40, y: 6 }],
  ]);
  let neighbor = { x: 40, y: 60 };
  let prevDist = Math.hypot(neighbor.x - 40, neighbor.y - 6);
  for (let frame = 0; frame < 5; frame++) {
    const at = stepRoom(
      [
        { id: "dragged", x: 300, y: 0, radius: 20 },
        { id: "neighbor", x: neighbor.x, y: neighbor.y, radius: 20 },
      ],
      home,
      "dragged",
      24,
    );
    neighbor = at.get("neighbor")!;
    const dist = Math.hypot(neighbor.x - 40, neighbor.y - 6);
    assert.ok(dist < prevDist, `expected distance to shrink (${dist} < ${prevDist})`);
    prevDist = dist;
  }
});

test("stepRoom: dense cluster clears overlap while keeping dragged body pinned", () => {
  const home = new Map<string, { x: number; y: number }>([["dragged", { x: 0, y: 0 }]]);
  const bodies: Body[] = [{ id: "dragged", x: 60, y: 0, radius: 30 }];
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const x = 60 + Math.cos(angle) * 20;
    const y = Math.sin(angle) * 20;
    const id = `n${i}`;
    home.set(id, { x, y });
    bodies.push({ id, x, y, radius: 30 });
  }
  const at = stepRoom(bodies, home, "dragged", 24);
  assert.deepEqual(at.get("dragged"), { x: 60, y: 0 });
  assert.equal(overlapping(bodies, at, 24), false);
});
