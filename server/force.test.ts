// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { forceLayout } from "../shared/force";

const nodes = [
  { id: "c1", radius: 12 },
  { id: "c2", radius: 12 },
  { id: "c3", radius: 12 },
  { id: "auth", radius: 24 },
  { id: "billing", radius: 18 },
  { id: "search", radius: 18 },
  { id: "lonely", radius: 18 },
];
const edges = [
  ["c1", "auth"],
  ["c2", "auth"],
  ["c2", "billing"],
  ["c3", "search"],
] as const;

const dist = (l: ReturnType<typeof forceLayout>, a: string, b: string) => {
  const p = l.positions.get(a);
  const q = l.positions.get(b);
  assert.ok(p && q);
  return Math.hypot(p.x - q.x, p.y - q.y);
};

test("force: empty input", () => {
  const l = forceLayout([], []);
  assert.equal(l.positions.size, 0);
  assert.equal(l.width, 0);
});

test("force: deterministic", () => {
  const a = forceLayout(nodes, edges);
  const b = forceLayout(nodes, edges);
  assert.deepEqual([...a.positions], [...b.positions]);
});

test("force: nodes do not overlap and the box starts at the origin", () => {
  const l = forceLayout(nodes, edges);
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i];
      const b = nodes[j];
      assert.ok(dist(l, a.id, b.id) > a.radius + b.radius, `${a.id} overlaps ${b.id}`);
    }
  }
  for (const node of nodes) {
    const p = l.positions.get(node.id);
    assert.ok(p && p.x - node.radius >= -1e-9 && p.y - node.radius >= -1e-9);
    assert.ok(p.x + node.radius <= l.width + 1e-9 && p.y + node.radius <= l.height + 1e-9);
  }
});

test("force: linked nodes end up closer than unlinked ones", () => {
  const l = forceLayout(nodes, edges);
  assert.ok(dist(l, "c1", "auth") < dist(l, "c1", "search"));
  assert.ok(dist(l, "c3", "search") < dist(l, "c3", "auth"));
});

test("force: unknown edge ends are ignored", () => {
  const l = forceLayout(nodes.slice(0, 2), [["c1", "missing"]]);
  assert.equal(l.positions.size, 2);
});
