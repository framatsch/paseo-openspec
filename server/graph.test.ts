// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { buildFocusGraph, buildImpactClusters, findSpecHotspots } from "../shared/graph";
import type { CapabilityDelta, ChangeSummary, SpecSummary } from "../shared/model";

const spec = (id: string, reqs = 3): SpecSummary => ({
  id,
  title: id,
  purpose: null,
  requirementCount: reqs,
  warningCount: 0,
});

const delta = (
  capability: string,
  requirements: string[],
  counts: { added?: number; modified?: number; removed?: number; renamed?: number } = {},
): CapabilityDelta => ({
  capability,
  added: counts.added ?? 0,
  modified: counts.modified ?? requirements.length,
  removed: counts.removed ?? 0,
  renamed: counts.renamed ?? 0,
  requirements,
});

const change = (
  id: string,
  deltas: CapabilityDelta[],
  opts: { archived?: boolean; archivedOn?: string | null; capabilities?: string[] } = {},
): ChangeSummary => ({
  id,
  archived: opts.archived ?? false,
  archivedOn: opts.archivedOn ?? null,
  artifactCount: deltas.length + 1,
  parts: ["proposal"],
  summary: null,
  capabilities: opts.capabilities ?? deltas.map((d) => d.capability),
  deltas,
  deltaCount: deltas.length,
  tasks: null,
});

test("impact clusters split conflicts from independent changes, sort req conflicts first, and detect new specs", () => {
  const specs = [spec("auth"), spec("billing"), spec("search")];
  const changes = [
    change("iso-new", [delta("notifications", ["Email Push"], { added: 1, modified: 0 })]),
    change("spec-overlap-1", [delta("billing", ["Tax"])]),
    change("spec-overlap-2", [delta("billing", ["Invoices"])]),
    change("req-conflict-1", [delta("auth", ["Session Timeout", "SSO"])]),
    change("req-conflict-2", [delta("auth", ["session timeout"]), delta("search", ["Index"])]),
    change("draft-empty", []),
    change("2026-10-01-old", [delta("auth", ["Session Timeout"])], {
      archived: true,
      archivedOn: "2026-10-01",
    }),
  ];

  const impact = buildImpactClusters(changes, specs);
  assert.equal(impact.activeChangeCount, 6);
  assert.equal(impact.touchedSpecCount, 4);
  assert.equal(impact.conflictSpecCount, 2);
  assert.equal(impact.requirementConflictCount, 1);
  assert.deepEqual(
    impact.changesWithoutDeltas.map((c) => c.id),
    ["draft-empty"],
  );

  // Cluster 0: auth+search (has requirement conflict on Session Timeout)
  // Cluster 1: billing (spec overlap, no requirement conflict)
  // Cluster 2: iso-new -> notifications (independent)
  assert.equal(impact.clusters.length, 3);
  assert.equal(impact.clusters[0].hasConflict, true);
  assert.equal(impact.clusters[0].requirementConflictCount, 1);
  assert.deepEqual(
    impact.clusters[0].changes.map((c) => c.id),
    ["req-conflict-1", "req-conflict-2"],
  );
  assert.deepEqual(
    impact.clusters[0].specs.map((s) => s.id),
    ["auth", "search"],
  );

  assert.equal(impact.clusters[1].hasConflict, true);
  assert.equal(impact.clusters[1].requirementConflictCount, 0);
  assert.deepEqual(
    impact.clusters[1].specs.map((s) => s.id),
    ["billing"],
  );

  assert.equal(impact.clusters[2].hasConflict, false);
  const newEdge = impact.clusters[2].edges[0];
  assert.equal(newEdge.specId, "notifications");
  assert.equal(newEdge.isNewSpec, true);
});

test("barycentre ordering untangles crossed 2x2 bipartite cluster", () => {
  const specs = [spec("a-spec"), spec("z-spec")];
  // Alphabetical order would cross c1->z-spec (0->1) with c2->a-spec (1->0); barycentre flips specs to z-spec, a-spec.
  const changes = [
    change("c1", [delta("z-spec", ["R1"])]),
    change("c2", [delta("a-spec", ["R2"]), delta("z-spec", ["R3"])]),
  ];
  const impact = buildImpactClusters(changes, specs);
  assert.equal(impact.clusters.length, 1);
  const cluster = impact.clusters[0];
  assert.deepEqual(
    cluster.changes.map((c) => c.id),
    ["c1", "c2"],
  );
  assert.deepEqual(
    cluster.specs.map((s) => s.id),
    ["z-spec", "a-spec"],
  );
});

test("spec hotspots count open + archived touches and lastArchivedOn", () => {
  const specs = [spec("auth"), spec("idle", 5)];
  const changes = [
    change("open-1", [delta("auth", ["Login"])]),
    change("2026-09-01-a", [delta("auth", ["Old"])], { archived: true, archivedOn: "2026-09-01" }),
    change("2026-10-15-b", [delta("auth", ["Newer"]), delta("new-cap", ["Init"], { added: 1, modified: 0 })], {
      archived: true,
      archivedOn: "2026-10-15",
    }),
  ];

  const hotspots = findSpecHotspots(changes, specs);
  assert.deepEqual(
    hotspots.map((h) => [h.specId, h.openCount, h.archivedCount, h.totalCount, h.lastArchivedOn]),
    [
      ["auth", 1, 2, 3, "2026-10-15"],
      ["new-cap", 0, 1, 1, "2026-10-15"],
      ["idle", 0, 0, 0, null],
    ],
  );
});

test("focus graph for spec shows open changes, archived changes, req conflicts, and coupled specs", () => {
  const specs = [spec("auth"), spec("sessions"), spec("audit")];
  const changes = [
    change("open-a", [delta("auth", ["Token"]), delta("sessions", ["TTL"])]),
    change("open-b", [delta("auth", ["token"])]),
    change("2026-10-01-arch", [delta("auth", ["Login"]), delta("audit", ["Log"])], {
      archived: true,
      archivedOn: "2026-10-01",
    }),
  ];

  const withoutArch = buildFocusGraph({ kind: "spec", id: "auth" }, changes, specs, { includeArchived: false });
  assert.equal(withoutArch.kind, "spec");
  if (withoutArch.kind !== "spec") return;
  assert.deepEqual(
    withoutArch.openChanges.map((x) => x.change.id),
    ["open-a", "open-b"],
  );
  assert.equal(withoutArch.archivedChanges.length, 1);
  assert.deepEqual(withoutArch.requirementConflicts, [{ requirement: "Token", changes: ["open-a", "open-b"] }]);
  assert.deepEqual(
    withoutArch.coupledSpecs.map((c) => [c.specId, c.sharedCount]),
    [["sessions", 1]],
  );

  const withArch = buildFocusGraph({ kind: "spec", id: "auth" }, changes, specs, { includeArchived: true });
  if (withArch.kind !== "spec") return;
  assert.deepEqual(
    withArch.coupledSpecs.map((c) => [c.specId, c.sharedCount]),
    [
      ["audit", 1],
      ["sessions", 1],
    ],
  );
});

test("focus graph for change handles colliding, isolated, and archived changes", () => {
  const specs = [spec("auth"), spec("billing"), spec("ui")];
  const changes = [
    change("c1", [delta("auth", ["Token Refresh"]), delta("billing", ["Plans"])]),
    change("c2", [delta("auth", ["token refresh", "MFA"])]),
    change("c-iso", [delta("ui", ["Buttons"])]),
    change("2026-08-10-old", [delta("auth", ["Login"])], { archived: true, archivedOn: "2026-08-10" }),
  ];

  const f1 = buildFocusGraph({ kind: "change", id: "c1", archived: false }, changes, specs, {
    includeArchived: true,
  });
  assert.equal(f1.kind, "change");
  if (f1.kind !== "change") return;
  assert.equal(f1.collidingChanges.length, 1);
  assert.equal(f1.collidingChanges[0].change.id, "c2");
  assert.deepEqual(f1.collidingChanges[0].sharedSpecs, ["auth"]);
  assert.deepEqual(f1.collidingChanges[0].sharedRequirements, [{ specId: "auth", requirement: "Token Refresh" }]);
  assert.deepEqual(
    f1.relatedArchived.map((r) => r.change.id),
    ["2026-08-10-old"],
  );

  const iso = buildFocusGraph({ kind: "change", id: "c-iso", archived: false }, changes, specs, {
    includeArchived: true,
  });
  if (iso.kind !== "change") return;
  assert.deepEqual(iso.collidingChanges, []);
  assert.deepEqual(iso.relatedArchived, []);

  const arch = buildFocusGraph({ kind: "change", id: "2026-08-10-old", archived: true }, changes, specs, {
    includeArchived: true,
  });
  if (arch.kind !== "change") return;
  assert.deepEqual(arch.collidingChanges, []);
  assert.deepEqual(
    arch.touchedSpecs[0].otherOpenChanges.map((c) => c.id),
    ["c1", "c2"],
  );
});
