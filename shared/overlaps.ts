// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ChangeSummary } from "./model";

export interface Overlap {
  /** Spec (capability) id that several open changes modify. */
  spec: string;
  /** Ids of the open changes touching it, sorted. */
  changes: string[];
}

/** Specs that two or more open (not archived) changes modify: where merge conflicts will happen. */
export function findOverlaps(changes: readonly ChangeSummary[]): Overlap[] {
  const bySpec = new Map<string, Set<string>>();
  for (const change of changes) {
    if (change.archived) continue;
    for (const spec of change.capabilities) {
      const ids = bySpec.get(spec) ?? new Set<string>();
      ids.add(change.id);
      bySpec.set(spec, ids);
    }
  }
  return [...bySpec]
    .filter(([, ids]) => ids.size >= 2)
    .map(([spec, ids]) => ({ spec, changes: [...ids].sort() }))
    .sort((a, b) => b.changes.length - a.changes.length || a.spec.localeCompare(b.spec));
}
