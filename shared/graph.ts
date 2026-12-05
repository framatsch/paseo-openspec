// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CapabilityDelta, ChangeSummary, SpecSummary } from "./model";
import { findOverlaps, type RequirementConflict } from "./overlaps";

export type GraphNodeRef =
  | { kind: "spec"; id: string }
  | { kind: "change"; id: string; archived: boolean };

export interface GraphEdge {
  changeId: string;
  archived: boolean;
  specId: string;
  isNewSpec: boolean;
  added: number;
  modified: number;
  removed: number;
  renamed: number;
  requirements: string[];
  conflictingRequirements: string[];
}

export interface ClusterSpecNode {
  id: string;
  spec: SpecSummary | null;
  touchCount: number;
  conflictingRequirements: string[];
}

export interface ImpactCluster {
  id: string;
  hasConflict: boolean;
  requirementConflictCount: number;
  changes: ChangeSummary[];
  specs: ClusterSpecNode[];
  edges: GraphEdge[];
}

export interface ImpactViewData {
  clusters: ImpactCluster[];
  changesWithoutDeltas: ChangeSummary[];
  activeChangeCount: number;
  touchedSpecCount: number;
  conflictSpecCount: number;
  requirementConflictCount: number;
}

export interface CoupledSpec {
  specId: string;
  spec: SpecSummary | null;
  sharedCount: number;
  sharedChanges: { id: string; archived: boolean; archivedOn: string | null }[];
}

export interface SpecHotspot {
  specId: string;
  spec: SpecSummary | null;
  openCount: number;
  archivedCount: number;
  totalCount: number;
  lastArchivedOn: string | null;
}

export interface SpecFocusGraph {
  kind: "spec";
  specId: string;
  spec: SpecSummary | null;
  openChanges: { change: ChangeSummary; edge: GraphEdge }[];
  archivedChanges: { change: ChangeSummary; edge: GraphEdge }[];
  coupledSpecs: CoupledSpec[];
  requirementConflicts: RequirementConflict[];
}

export interface ChangeFocusGraph {
  kind: "change";
  change: ChangeSummary | null;
  touchedSpecs: {
    specId: string;
    spec: SpecSummary | null;
    edge: GraphEdge;
    otherOpenChanges: ChangeSummary[];
  }[];
  collidingChanges: {
    change: ChangeSummary;
    sharedSpecs: string[];
    sharedRequirements: { specId: string; requirement: string }[];
  }[];
  relatedArchived: {
    change: ChangeSummary;
    sharedSpecs: string[];
  }[];
}

export type FocusGraph = SpecFocusGraph | ChangeFocusGraph;

const BARYCENTRE_SWEEPS = 4;
const MAX_RELATED_ARCHIVED = 20;

/** Normalizes per-capability deltas for a change, falling back to zero-count capability entries. */
export function deltasOf(change: ChangeSummary): CapabilityDelta[] {
  if (change.deltas.length > 0) {
    const merged = new Map<string, CapabilityDelta & { reqSet: Set<string> }>();
    for (const d of change.deltas) {
      const existing = merged.get(d.capability);
      if (!existing) {
        merged.set(d.capability, { ...d, reqSet: new Set(d.requirements) });
      } else {
        existing.added += d.added;
        existing.modified += d.modified;
        existing.removed += d.removed;
        existing.renamed += d.renamed;
        for (const r of d.requirements) existing.reqSet.add(r);
      }
    }
    return [...merged.values()].map(({ reqSet, ...rest }) => ({
      ...rest,
      requirements: [...reqSet].sort((a, b) => a.localeCompare(b)),
    }));
  }
  const seen = new Set<string>();
  const out: CapabilityDelta[] = [];
  for (const capability of change.capabilities) {
    if (seen.has(capability)) continue;
    seen.add(capability);
    out.push({ capability, added: 0, modified: 0, removed: 0, renamed: 0, requirements: [] });
  }
  return out;
}

const mean = (values: number[]): number | null =>
  values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length;

function reorder(order: readonly string[], neighbours: Map<string, string[]>, other: readonly string[]): string[] {
  const position = new Map(other.map((id, i) => [id, i]));
  return order
    .map((id, index) => ({
      id,
      index,
      key: mean((neighbours.get(id) ?? []).map((n) => position.get(n) ?? 0)) ?? index,
    }))
    .sort((a, b) => a.key - b.key || a.index - b.index)
    .map((n) => n.id);
}

function statusRank(change: ChangeSummary): number {
  const t = change.tasks;
  if (!t || t.total === 0 || t.done === 0) return 1; // draft
  return t.done >= t.total ? 2 : 0; // complete : progress
}

function compareArchivedDesc(a: ChangeSummary, b: ChangeSummary): number {
  const aDated = a.archivedOn ? 1 : 0;
  const bDated = b.archivedOn ? 1 : 0;
  if (aDated !== bDated) return bDated - aDated;
  if (a.archivedOn && b.archivedOn && a.archivedOn !== b.archivedOn) {
    return b.archivedOn.localeCompare(a.archivedOn);
  }
  return b.id.localeCompare(a.id);
}

function buildConflictLookup(changes: readonly ChangeSummary[]) {
  const overlaps = findOverlaps(changes);
  const bySpec = new Map<string, (typeof overlaps)[number]>();
  const reqMapBySpec = new Map<string, Map<string, RequirementConflict>>();
  for (const o of overlaps) {
    bySpec.set(o.spec, o);
    const reqMap = new Map<string, RequirementConflict>();
    for (const rc of o.requirements) {
      reqMap.set(rc.requirement.trim().toLowerCase(), rc);
    }
    reqMapBySpec.set(o.spec, reqMap);
  }
  return { overlaps, bySpec, reqMapBySpec };
}

function makeEdge(
  change: ChangeSummary,
  delta: CapabilityDelta,
  knownSpecs: ReadonlyMap<string, SpecSummary>,
  reqMapBySpec: ReadonlyMap<string, ReadonlyMap<string, RequirementConflict>>,
): GraphEdge {
  const conflicts = change.archived ? undefined : reqMapBySpec.get(delta.capability);
  const conflictingRequirements: string[] = [];
  if (conflicts) {
    const seen = new Set<string>();
    for (const req of delta.requirements) {
      const match = conflicts.get(req.trim().toLowerCase());
      if (match && !seen.has(match.requirement)) {
        seen.add(match.requirement);
        conflictingRequirements.push(match.requirement);
      }
    }
  }
  return {
    changeId: change.id,
    archived: change.archived,
    specId: delta.capability,
    isNewSpec: !knownSpecs.has(delta.capability),
    added: delta.added,
    modified: delta.modified,
    removed: delta.removed,
    renamed: delta.renamed,
    requirements: delta.requirements,
    conflictingRequirements,
  };
}

/** Decomposes open changes and their affected specs into crossing-minimized connected components. */
export function buildImpactClusters(changes: readonly ChangeSummary[], specs: readonly SpecSummary[]): ImpactViewData {
  const known = new Map(specs.map((s) => [s.id, s]));
  const active = changes.filter((c) => !c.archived);
  const touching: ChangeSummary[] = [];
  const changesWithoutDeltas: ChangeSummary[] = [];
  const deltasByChange = new Map<string, CapabilityDelta[]>();

  for (const c of active) {
    const deltas = deltasOf(c);
    if (deltas.length === 0) {
      changesWithoutDeltas.push(c);
    } else {
      touching.push(c);
      deltasByChange.set(c.id, deltas);
    }
  }
  changesWithoutDeltas.sort((a, b) => a.id.localeCompare(b.id));

  const { overlaps, bySpec: overlapBySpec, reqMapBySpec } = buildConflictLookup(active);

  const specsOf = new Map<string, string[]>();
  const changesOf = new Map<string, string[]>();
  const changeById = new Map<string, ChangeSummary>();
  for (const c of touching) {
    changeById.set(c.id, c);
    const caps = (deltasByChange.get(c.id) ?? []).map((d) => d.capability);
    specsOf.set(c.id, caps);
    for (const specId of caps) {
      changesOf.set(specId, [...(changesOf.get(specId) ?? []), c.id]);
    }
  }

  const visitedChanges = new Set<string>();
  const visitedSpecs = new Set<string>();
  const clusters: ImpactCluster[] = [];

  for (const start of [...touching].sort((a, b) => a.id.localeCompare(b.id))) {
    if (visitedChanges.has(start.id)) continue;
    const compChangeIds: string[] = [];
    const compSpecIds: string[] = [];
    const queue: ({ kind: "c"; id: string } | { kind: "s"; id: string })[] = [{ kind: "c", id: start.id }];
    visitedChanges.add(start.id);

    while (queue.length > 0) {
      const node = queue.shift()!;
      if (node.kind === "c") {
        compChangeIds.push(node.id);
        for (const specId of specsOf.get(node.id) ?? []) {
          if (!visitedSpecs.has(specId)) {
            visitedSpecs.add(specId);
            queue.push({ kind: "s", id: specId });
          }
        }
      } else {
        compSpecIds.push(node.id);
        for (const cId of changesOf.get(node.id) ?? []) {
          if (!visitedChanges.has(cId)) {
            visitedChanges.add(cId);
            queue.push({ kind: "c", id: cId });
          }
        }
      }
    }

    let changeOrder = [...compChangeIds].sort((a, b) => a.localeCompare(b));
    let specOrder = [...compSpecIds].sort((a, b) => a.localeCompare(b));
    for (let i = 0; i < BARYCENTRE_SWEEPS; i++) {
      specOrder = reorder(specOrder, changesOf, changeOrder);
      changeOrder = reorder(changeOrder, specsOf, specOrder);
    }

    const specRank = new Map(specOrder.map((id, idx) => [id, idx]));
    const orderedChanges = changeOrder.map((id) => changeById.get(id)!);
    const compSpecs: ClusterSpecNode[] = specOrder.map((specId) => {
      const touchCount = (changesOf.get(specId) ?? []).length;
      const conflictingRequirements = overlapBySpec.get(specId)?.requirements.map((r) => r.requirement) ?? [];
      return { id: specId, spec: known.get(specId) ?? null, touchCount, conflictingRequirements };
    });

    const edges: GraphEdge[] = [];
    for (const c of orderedChanges) {
      const deltas = [...(deltasByChange.get(c.id) ?? [])].sort(
        (a, b) => (specRank.get(a.capability) ?? 0) - (specRank.get(b.capability) ?? 0),
      );
      for (const delta of deltas) {
        edges.push(makeEdge(c, delta, known, reqMapBySpec));
      }
    }

    const hasConflict = compSpecs.some((s) => s.touchCount >= 2);
    const requirementConflictCount = compSpecs.reduce((acc, s) => acc + s.conflictingRequirements.length, 0);
    clusters.push({
      id: changeOrder[0],
      hasConflict,
      requirementConflictCount,
      changes: orderedChanges,
      specs: compSpecs,
      edges,
    });
  }

  clusters.sort(
    (a, b) =>
      (b.hasConflict ? 1 : 0) - (a.hasConflict ? 1 : 0) ||
      b.requirementConflictCount - a.requirementConflictCount ||
      b.changes.length - a.changes.length ||
      b.specs.length - a.specs.length ||
      a.changes[0].id.localeCompare(b.changes[0].id),
  );

  return {
    clusters,
    changesWithoutDeltas,
    activeChangeCount: active.length,
    touchedSpecCount: visitedSpecs.size,
    conflictSpecCount: overlaps.length,
    requirementConflictCount: overlaps.reduce((sum, o) => sum + o.requirements.length, 0),
  };
}

/** Ranks specs by combined active + archived change frequency. */
export function findSpecHotspots(changes: readonly ChangeSummary[], specs: readonly SpecSummary[]): SpecHotspot[] {
  const known = new Map(specs.map((s) => [s.id, s]));
  const stats = new Map<string, { openCount: number; archivedCount: number; lastArchivedOn: string | null }>();

  const ensure = (id: string) => {
    let entry = stats.get(id);
    if (!entry) {
      entry = { openCount: 0, archivedCount: 0, lastArchivedOn: null };
      stats.set(id, entry);
    }
    return entry;
  };

  for (const s of specs) ensure(s.id);

  for (const c of changes) {
    for (const delta of deltasOf(c)) {
      const entry = ensure(delta.capability);
      if (c.archived) {
        entry.archivedCount += 1;
        if (c.archivedOn && (!entry.lastArchivedOn || c.archivedOn > entry.lastArchivedOn)) {
          entry.lastArchivedOn = c.archivedOn;
        }
      } else {
        entry.openCount += 1;
      }
    }
  }

  return [...stats.entries()]
    .map(([specId, s]) => ({
      specId,
      spec: known.get(specId) ?? null,
      openCount: s.openCount,
      archivedCount: s.archivedCount,
      totalCount: s.openCount + s.archivedCount,
      lastArchivedOn: s.lastArchivedOn,
    }))
    .sort(
      (a, b) =>
        b.totalCount - a.totalCount ||
        b.openCount - a.openCount ||
        (b.spec?.requirementCount ?? 0) - (a.spec?.requirementCount ?? 0) ||
        a.specId.localeCompare(b.specId),
    );
}

/** Builds the 1-hop neighborhood and co-change/collision context around a single spec or change. */
export function buildFocusGraph(
  focus: GraphNodeRef,
  changes: readonly ChangeSummary[],
  specs: readonly SpecSummary[],
  opts: { includeArchived: boolean },
): FocusGraph {
  const known = new Map(specs.map((s) => [s.id, s]));
  const { bySpec: overlapBySpec, reqMapBySpec } = buildConflictLookup(changes);

  if (focus.kind === "spec") {
    const openChanges: { change: ChangeSummary; edge: GraphEdge }[] = [];
    const archivedChanges: { change: ChangeSummary; edge: GraphEdge }[] = [];
    const coupled = new Map<string, Map<string, { id: string; archived: boolean; archivedOn: string | null }>>();

    for (const c of changes) {
      const deltas = deltasOf(c);
      const targetDelta = deltas.find((d) => d.capability === focus.id);
      if (!targetDelta) continue;

      const edge = makeEdge(c, targetDelta, known, reqMapBySpec);
      if (c.archived) {
        archivedChanges.push({ change: c, edge });
      } else {
        openChanges.push({ change: c, edge });
      }

      if (!c.archived || opts.includeArchived) {
        for (const other of deltas) {
          if (other.capability === focus.id) continue;
          let map = coupled.get(other.capability);
          if (!map) {
            map = new Map();
            coupled.set(other.capability, map);
          }
          map.set(`${c.archived ? "a" : "o"}:${c.id}`, {
            id: c.id,
            archived: c.archived,
            archivedOn: c.archivedOn,
          });
        }
      }
    }

    openChanges.sort((a, b) => statusRank(a.change) - statusRank(b.change) || a.change.id.localeCompare(b.change.id));
    archivedChanges.sort((a, b) => compareArchivedDesc(a.change, b.change));

    const coupledSpecs: CoupledSpec[] = [...coupled.entries()]
      .map(([specId, sharedMap]) => {
        const sharedChanges = [...sharedMap.values()].sort((a, b) => {
          if (a.archived !== b.archived) return a.archived ? 1 : -1;
          if (a.archived && b.archived) {
            const ad = a.archivedOn ?? "";
            const bd = b.archivedOn ?? "";
            if (ad !== bd) return bd.localeCompare(ad);
          }
          return a.id.localeCompare(b.id);
        });
        return {
          specId,
          spec: known.get(specId) ?? null,
          sharedCount: sharedChanges.length,
          sharedChanges,
        };
      })
      .sort((a, b) => b.sharedCount - a.sharedCount || a.specId.localeCompare(b.specId));

    return {
      kind: "spec",
      specId: focus.id,
      spec: known.get(focus.id) ?? null,
      openChanges,
      archivedChanges,
      coupledSpecs,
      requirementConflicts: overlapBySpec.get(focus.id)?.requirements ?? [],
    };
  }

  const target = changes.find((c) => c.id === focus.id && c.archived === focus.archived) ?? null;
  if (!target) {
    return { kind: "change", change: null, touchedSpecs: [], collidingChanges: [], relatedArchived: [] };
  }

  const targetDeltas = deltasOf(target);
  const targetCapMap = new Map(targetDeltas.map((d) => [d.capability, d]));
  const openOthers = changes.filter((c) => !c.archived && !(c.id === target.id && !target.archived));

  const touchedSpecs = targetDeltas.map((delta) => {
    const otherOpenChanges = openOthers
      .filter((c) => deltasOf(c).some((d) => d.capability === delta.capability))
      .sort((a, b) => a.id.localeCompare(b.id));
    return {
      specId: delta.capability,
      spec: known.get(delta.capability) ?? null,
      edge: makeEdge(target, delta, known, reqMapBySpec),
      otherOpenChanges,
    };
  });

  const collidingChanges: ChangeFocusGraph["collidingChanges"] = [];
  if (!target.archived) {
    for (const other of openOthers) {
      const otherDeltas = deltasOf(other);
      const sharedSpecs: string[] = [];
      const sharedRequirements: { specId: string; requirement: string }[] = [];

      for (const od of otherDeltas) {
        const td = targetCapMap.get(od.capability);
        if (!td) continue;
        sharedSpecs.push(od.capability);

        const targetReqs = new Map<string, string>();
        for (const r of td.requirements) {
          const k = r.trim().toLowerCase();
          if (k && !targetReqs.has(k)) targetReqs.set(k, r.trim());
        }
        const seenReq = new Set<string>();
        for (const r of od.requirements) {
          const k = r.trim().toLowerCase();
          if (!k || seenReq.has(k)) continue;
          const display = targetReqs.get(k);
          if (display) {
            seenReq.add(k);
            sharedRequirements.push({ specId: od.capability, requirement: display });
          }
        }
      }

      if (sharedSpecs.length > 0) {
        sharedSpecs.sort((a, b) => a.localeCompare(b));
        sharedRequirements.sort(
          (a, b) => a.specId.localeCompare(b.specId) || a.requirement.localeCompare(b.requirement),
        );
        collidingChanges.push({ change: other, sharedSpecs, sharedRequirements });
      }
    }
    collidingChanges.sort(
      (a, b) =>
        b.sharedRequirements.length - a.sharedRequirements.length ||
        b.sharedSpecs.length - a.sharedSpecs.length ||
        a.change.id.localeCompare(b.change.id),
    );
  }

  const relatedArchived: ChangeFocusGraph["relatedArchived"] = [];
  if (opts.includeArchived) {
    for (const other of changes) {
      if (!other.archived) continue;
      if (target.archived && other.id === target.id) continue;
      const sharedSpecs = deltasOf(other)
        .filter((d) => targetCapMap.has(d.capability))
        .map((d) => d.capability)
        .sort((a, b) => a.localeCompare(b));
      if (sharedSpecs.length > 0) {
        relatedArchived.push({ change: other, sharedSpecs });
      }
    }
    relatedArchived.sort((a, b) => compareArchivedDesc(a.change, b.change));
    if (relatedArchived.length > MAX_RELATED_ARCHIVED) {
      relatedArchived.length = MAX_RELATED_ARCHIVED;
    }
  }

  return { kind: "change", change: target, touchedSpecs, collidingChanges, relatedArchived };
}
