// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ChangeSummary, SpecSummary } from "./model";

export interface SpecNode {
  id: string;
  /** Null when no spec of that name exists yet: a change introduces a new capability. */
  spec: SpecSummary | null;
}

export interface Graph {
  /** Changes in scope, ordered to reduce crossings (without delta specs only when asked for). */
  changes: ChangeSummary[];
  /** Right column, ordered to reduce crossings. */
  specs: SpecNode[];
  /** Pairs of (change id, spec id). */
  edges: ReadonlyArray<readonly [string, string]>;
  /** Specs that two or more open changes modify: where merge conflicts will happen. */
  overlaps: { spec: string; changes: string[] }[];
  /** Changes in scope that touch no spec (no delta specs). */
  withoutDeltas: number;
}

interface Options {
  archived: boolean;
  /** Also list specs that no change touches. */
  untouchedSpecs: boolean;
  /** Also list changes without delta specs (as unconnected nodes). */
  changesWithoutDeltas?: boolean;
}

const SWEEPS = 4;

const mean = (values: number[]): number | null =>
  values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length;

/** Stable reorder by the mean position of the neighbours; nodes without neighbours keep their slot. */
function reorder(order: readonly string[], neighbours: Map<string, string[]>, other: readonly string[]): string[] {
  const position = new Map(other.map((id, i) => [id, i]));
  return order
    .map((id, index) => ({ id, index, key: mean((neighbours.get(id) ?? []).map((n) => position.get(n) ?? 0)) ?? index }))
    .sort((a, b) => a.key - b.key || a.index - b.index)
    .map((n) => n.id);
}

/** Change-touches-spec graph with a barycentre ordering of both columns. */
export function buildGraph(changes: readonly ChangeSummary[], specs: readonly SpecSummary[], opts: Options): Graph {
  const inScope = changes.filter((c) => opts.archived || !c.archived);
  const touching = inScope.filter((c) => c.capabilities.length > 0);

  const edges: [string, string][] = [];
  const specsOf = new Map<string, string[]>();
  const changesOf = new Map<string, string[]>();
  for (const change of touching) {
    for (const spec of new Set(change.capabilities)) {
      edges.push([change.id, spec]);
      specsOf.set(change.id, [...(specsOf.get(change.id) ?? []), spec]);
      changesOf.set(spec, [...(changesOf.get(spec) ?? []), change.id]);
    }
  }

  const known = new Map(specs.map((s) => [s.id, s]));
  const specIds = new Set(changesOf.keys());
  if (opts.untouchedSpecs) for (const s of specs) specIds.add(s.id);

  const shown = opts.changesWithoutDeltas ? inScope : touching;
  let changeOrder = shown.map((c) => c.id).sort();
  let specOrder = [...specIds].sort();
  for (let i = 0; i < SWEEPS; i++) {
    specOrder = reorder(specOrder, changesOf, changeOrder);
    changeOrder = reorder(changeOrder, specsOf, specOrder);
  }

  const byId = new Map(shown.map((c) => [c.id, c]));
  const open = new Set(touching.filter((c) => !c.archived).map((c) => c.id));
  const overlaps = [...changesOf]
    .map(([spec, ids]) => ({ spec, changes: ids.filter((id) => open.has(id)).sort() }))
    .filter((o) => o.changes.length >= 2)
    .sort((a, b) => b.changes.length - a.changes.length || a.spec.localeCompare(b.spec));

  return {
    changes: changeOrder.map((id) => byId.get(id) as ChangeSummary),
    specs: specOrder.map((id) => ({ id, spec: known.get(id) ?? null })),
    edges,
    overlaps,
    withoutDeltas: inScope.length - touching.length,
  };
}
