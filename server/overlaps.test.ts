// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import type { ChangeSummary } from "../shared/model";
import { findOverlaps } from "../shared/overlaps";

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

test("overlaps: only open changes count", () => {
  const changes = [change("a", ["auth"]), change("b", ["auth"]), change("old", ["auth"], true)];
  assert.deepEqual(findOverlaps(changes), [{ spec: "auth", changes: ["a", "b"] }]);
});

test("overlaps: a single open change per spec is no overlap", () => {
  assert.deepEqual(findOverlaps([change("a", ["auth"]), change("b", ["billing"]), change("c", [])]), []);
});

test("overlaps: new capabilities count, duplicates collapse, most contested first", () => {
  const changes = [
    change("c", ["search", "search", "auth"]),
    change("a", ["auth", "search"]),
    change("b", ["auth"]),
  ];
  assert.deepEqual(findOverlaps(changes), [
    { spec: "auth", changes: ["a", "b", "c"] },
    { spec: "search", changes: ["a", "c"] },
  ]);
});
