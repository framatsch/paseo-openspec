// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { buildActivityBuckets, buildSpecHistory, chooseGranularity } from "../shared/history";
import type { CapabilityDelta, ChangeSummary } from "../shared/model";

const archivedChange = (
  id: string,
  archivedOn: string | null,
  capabilities: string[] = [],
  deltas: CapabilityDelta[] = [],
): ChangeSummary => ({
  id,
  archived: true,
  archivedOn,
  artifactCount: 1,
  parts: ["proposal"],
  summary: null,
  capabilities,
  deltas,
  deltaCount: Math.max(capabilities.length, deltas.length),
  tasks: null,
});

const openChange = (id: string, deltas: CapabilityDelta[]): ChangeSummary => ({
  id,
  archived: false,
  archivedOn: null,
  artifactCount: 1,
  parts: ["proposal"],
  summary: null,
  capabilities: deltas.map((d) => d.capability),
  deltas,
  deltaCount: deltas.length,
  tasks: null,
});

test("buildSpecHistory separates active & archived, attaches deltas, and computes date range", () => {
  const authDelta: CapabilityDelta = {
    capability: "auth",
    added: 1,
    modified: 1,
    removed: 0,
    renamed: 0,
    requirements: ["SSO"],
  };
  const changes = [
    openChange("z-open", [authDelta]),
    openChange("a-open", [{ ...authDelta, added: 2 }]),
    archivedChange("2026-05-10-first", "2026-05-10", ["auth"]),
    archivedChange("2026-08-20-second", "2026-08-20", ["auth"], [authDelta]),
    archivedChange("undated-old", null, ["auth"]),
    archivedChange("2026-09-01-other", "2026-09-01", ["billing"]),
  ];

  const history = buildSpecHistory("auth", changes);
  assert.equal(history.total, 5);
  assert.deepEqual(
    history.active.map((e) => e.change.id),
    ["a-open", "z-open"],
  );
  assert.deepEqual(
    history.archived.map((e) => e.change.id),
    ["2026-08-20-second", "2026-05-10-first", "undated-old"],
  );
  assert.equal(history.archived[0].delta?.added, 1);
  assert.equal(history.archived[1].delta, null);
  assert.equal(history.firstDate, "2026-05-10");
  assert.equal(history.lastDate, "2026-08-20");
});

test("chooseGranularity selects week within 90 days and month beyond", () => {
  assert.equal(
    chooseGranularity([
      archivedChange("a", "2026-10-01"),
      archivedChange("b", "2026-12-20"),
    ]),
    "week",
  );
  assert.equal(
    chooseGranularity([
      archivedChange("a", "2026-01-01"),
      archivedChange("b", "2026-06-01"),
    ]),
    "month",
  );
});

test("buildActivityBuckets handles ISO week year-boundaries and fills empty gaps in UTC", () => {
  const changes = [
    archivedChange("2025-12-29-mon", "2025-12-29"),
    archivedChange("2026-01-01-thu", "2026-01-01"),
    archivedChange("2026-01-19-later", "2026-01-19"),
    archivedChange("no-date", null),
    archivedChange("bad-date", "2026-02-30"),
  ];

  const hist = buildActivityBuckets(changes, "week", 16);
  assert.equal(hist.totalDated, 3);
  assert.equal(hist.undatedCount, 2);
  assert.equal(hist.truncatedCount, 0);
  // 2025-12-29 (2026-W01), 2026-01-05 (W02 empty), 2026-01-12 (W03 empty), 2026-01-19 (W04)
  assert.deepEqual(
    hist.buckets.map((b) => [b.key, b.count]),
    [
      ["2026-W01", 2],
      ["2026-W02", 0],
      ["2026-W03", 0],
      ["2026-W04", 1],
    ],
  );
  assert.equal(hist.maxCount, 2);
  assert.deepEqual(
    hist.buckets[0].changes.map((c) => c.id),
    ["2026-01-01-thu", "2025-12-29-mon"],
  );
});

test("buildActivityBuckets handles month buckets across year boundary and enforces maxBuckets cap", () => {
  const changes = [
    archivedChange("a", "2025-11-05"),
    archivedChange("b", "2026-02-14"),
  ];

  const full = buildActivityBuckets(changes, "month", 16);
  assert.deepEqual(
    full.buckets.map((b) => [b.key, b.count]),
    [
      ["2025-11", 1],
      ["2025-12", 0],
      ["2026-01", 0],
      ["2026-02", 1],
    ],
  );
  assert.equal(full.truncatedCount, 0);

  const capped = buildActivityBuckets(changes, "month", 2);
  assert.deepEqual(
    capped.buckets.map((b) => [b.key, b.count]),
    [
      ["2026-01", 0],
      ["2026-02", 1],
    ],
  );
  assert.equal(capped.truncatedCount, 2);
});
