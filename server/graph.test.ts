// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { buildGraph } from "../shared/graph";
import type { ChangeSummary, SpecSummary } from "../shared/model";

const change = (id: string, capabilities: string[], archived = false): ChangeSummary => ({
  id,
  archived,
  archivedOn: null,
  artifactCount: 1,
  parts: [],
  summary: null,
  capabilities,
  deltaCount: capabilities.length,
  createdAt: null,
  updatedAt: null,
  tasks: null,
});

const spec = (id: string): SpecSummary => ({
  id,
  title: null,
  purpose: null,
  requirementCount: 1,
  warningCount: 0,
  createdAt: null,
  updatedAt: null,
});

const specs = [spec("auth"), spec("billing"), spec("search")];

test("graph: edges, new capabilities and changes without deltas", () => {
  const g = buildGraph([change("a", ["auth", "profile"]), change("b", []), change("c", ["billing"])], specs, {
    archived: false,
    untouchedSpecs: false,
  });
  assert.deepEqual(g.edges.map((e) => e.join(">")).sort(), ["a>auth", "a>profile", "c>billing"]);
  assert.equal(g.withoutDeltas, 1);
  assert.deepEqual(g.specs.map((s) => s.id).sort(), ["auth", "billing", "profile"]);
  assert.equal(g.specs.find((s) => s.id === "profile")?.spec, null);
  assert.ok(g.specs.find((s) => s.id === "auth")?.spec);
});

test("graph: overlaps only count open changes", () => {
  const changes = [change("a", ["auth"]), change("b", ["auth"]), change("old", ["auth"], true)];
  const g = buildGraph(changes, specs, { archived: true, untouchedSpecs: false });
  assert.deepEqual(g.overlaps, [{ spec: "auth", changes: ["a", "b"] }]);
  const withoutArchive = buildGraph(changes, specs, { archived: false, untouchedSpecs: false });
  assert.deepEqual(withoutArchive.changes.map((c) => c.id), ["a", "b"]);
});

test("graph: untouched specs are optional", () => {
  const changes = [change("a", ["auth"])];
  assert.equal(buildGraph(changes, specs, { archived: false, untouchedSpecs: false }).specs.length, 1);
  assert.equal(buildGraph(changes, specs, { archived: false, untouchedSpecs: true }).specs.length, 3);
});

test("graph: ordering removes avoidable crossings", () => {
  // a-billing and b-auth would cross with alphabetical order of both columns.
  const changes = [change("a", ["billing"]), change("b", ["auth"])];
  const g = buildGraph(changes, specs, { archived: false, untouchedSpecs: false });
  const crossings = (() => {
    const ci = new Map(g.changes.map((c, i) => [c.id, i]));
    const si = new Map(g.specs.map((s, i) => [s.id, i]));
    let n = 0;
    for (const [c1, s1] of g.edges) for (const [c2, s2] of g.edges) {
      if ((ci.get(c1) as number) < (ci.get(c2) as number) && (si.get(s1) as number) > (si.get(s2) as number)) n++;
    }
    return n;
  })();
  assert.equal(crossings, 0);
});

test("graph: changes without deltas can be shown as unconnected nodes", () => {
  const changes = [change("a", ["auth"]), change("b", [])];
  const hidden = buildGraph(changes, specs, { archived: false, untouchedSpecs: false });
  assert.deepEqual(hidden.changes.map((c) => c.id), ["a"]);
  const shown = buildGraph(changes, specs, { archived: false, untouchedSpecs: false, changesWithoutDeltas: true });
  assert.deepEqual(shown.changes.map((c) => c.id).sort(), ["a", "b"]);
  assert.equal(shown.withoutDeltas, 1);
  assert.deepEqual(shown.edges.map((e) => e.join(">")), ["a>auth"]);
});
