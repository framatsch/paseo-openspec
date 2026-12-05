// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ChangeSummary } from "./model";

export interface RequirementConflict {
  requirement: string;
  changes: string[];
}

export interface Overlap {
  /** Spec (capability) id that several open changes modify. */
  spec: string;
  /** Ids of the open changes touching it, sorted. */
  changes: string[];
  /** Requirements inside this spec touched by two or more open changes. */
  requirements: RequirementConflict[];
}

/** Specs and requirements that two or more open (not archived) changes modify. */
export function findOverlaps(changes: readonly ChangeSummary[]): Overlap[] {
  const bySpec = new Map<string, Set<string>>();
  const reqsBySpec = new Map<string, Map<string, { display: string; changes: Set<string> }>>();

  for (const change of changes) {
    if (change.archived) continue;
    const hasDeltas = change.deltas.length > 0;
    const caps = hasDeltas ? change.deltas.map((d) => d.capability) : change.capabilities;
    for (const spec of caps) {
      const ids = bySpec.get(spec) ?? new Set<string>();
      ids.add(change.id);
      bySpec.set(spec, ids);
    }

    if (!hasDeltas) continue;
    for (const delta of change.deltas) {
      let specReqs = reqsBySpec.get(delta.capability);
      if (!specReqs) {
        specReqs = new Map();
        reqsBySpec.set(delta.capability, specReqs);
      }
      for (const rawName of delta.requirements) {
        const display = rawName.trim();
        const key = display.toLowerCase();
        if (!key) continue;
        let entry = specReqs.get(key);
        if (!entry) {
          entry = { display, changes: new Set<string>() };
          specReqs.set(key, entry);
        }
        entry.changes.add(change.id);
      }
    }
  }

  return [...bySpec]
    .filter(([, ids]) => ids.size >= 2)
    .map(([spec, ids]) => {
      const specReqs = reqsBySpec.get(spec);
      const requirements: RequirementConflict[] = specReqs
        ? [...specReqs.values()]
            .filter((entry) => entry.changes.size >= 2)
            .map((entry) => ({
              requirement: entry.display,
              changes: [...entry.changes].sort(),
            }))
            .sort((a, b) => b.changes.length - a.changes.length || a.requirement.localeCompare(b.requirement))
        : [];
      return { spec, changes: [...ids].sort(), requirements };
    })
    .sort(
      (a, b) =>
        (b.requirements.length > 0 ? 1 : 0) - (a.requirements.length > 0 ? 1 : 0) ||
        b.requirements.length - a.requirements.length ||
        b.changes.length - a.changes.length ||
        a.spec.localeCompare(b.spec),
    );
}
