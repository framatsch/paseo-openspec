// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import type { CapabilityDelta, ChangeSummary } from "../shared/model";
import { findOverlaps } from "../shared/overlaps";

const change = (
  id: string,
  capabilities: string[],
  archived = false,
  deltas: CapabilityDelta[] = [],
): ChangeSummary => ({
  id,
  archived,
  archivedOn: null,
  artifactCount: 1,
  parts: [],
  summary: null,
  capabilities,
  deltas,
  deltaCount: Math.max(capabilities.length, deltas.length),
  tasks: null,
});

const delta = (capability: string, requirements: string[]): CapabilityDelta => ({
  capability,
  added: 0,
  modified: requirements.length,
  removed: 0,
  renamed: 0,
  requirements,
});

test("overlaps: only open changes count", () => {
  const changes = [change("a", ["auth"]), change("b", ["auth"]), change("old", ["auth"], true)];
  assert.deepEqual(findOverlaps(changes), [{ spec: "auth", changes: ["a", "b"], requirements: [] }]);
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
    { spec: "auth", changes: ["a", "b", "c"], requirements: [] },
    { spec: "search", changes: ["a", "c"], requirements: [] },
  ]);
});

test("overlaps: requirement collisions match case-insensitively and sort ahead of spec-only overlaps", () => {
  const changes = [
    change("c1", ["auth", "billing"], false, [
      delta("auth", ["Session Timeout", "SSO Sign-in"]),
      delta("billing", ["Invoices"]),
    ]),
    change("c2", ["auth", "billing"], false, [
      delta("auth", ["session timeout"]),
      delta("billing", ["Receipts"]),
    ]),
    change("c3", ["billing"], false, [delta("billing", ["Tax"])]),
    change("old", ["auth"], true, [delta("auth", ["SSO Sign-in"])]),
  ];

  assert.deepEqual(findOverlaps(changes), [
    {
      spec: "auth",
      changes: ["c1", "c2"],
      requirements: [{ requirement: "Session Timeout", changes: ["c1", "c2"] }],
    },
    {
      spec: "billing",
      changes: ["c1", "c2", "c3"],
      requirements: [],
    },
  ]);
});
