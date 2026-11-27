// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { type Body, makeRoom } from "../shared/collide";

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
