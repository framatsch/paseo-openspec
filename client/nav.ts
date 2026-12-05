// SPDX-License-Identifier: AGPL-3.0-or-later
import type { GraphNodeRef } from "../shared/graph";
import type { Selection } from "./detail";

export type PanelView = "overview" | "specs" | "changes" | "graph" | "archive" | "validation";

export interface PanelNavTarget {
  view: PanelView;
  selection: Selection | null;
  graphFocus?: GraphNodeRef | null;
}

const pending = new Map<string, PanelNavTarget>();
const listeners = new Map<string, Set<(target: PanelNavTarget) => void>>();

/** Dispatches a navigation target to an open Workspace tab, or queues it until mount. */
export function publishPanelNav(workspaceId: string, target: PanelNavTarget): void {
  const active = listeners.get(workspaceId);
  if (active && active.size > 0) {
    for (const listener of active) {
      listener(target);
    }
    return;
  }
  pending.set(workspaceId, target);
}

/** Subscribes to Explorer-initiated navigation targets for `workspaceId`. */
export function subscribePanelNav(
  workspaceId: string,
  listener: (target: PanelNavTarget) => void,
): () => void {
  let set = listeners.get(workspaceId);
  if (!set) {
    set = new Set();
    listeners.set(workspaceId, set);
  }
  set.add(listener);

  const queued = pending.get(workspaceId);
  if (queued) {
    pending.delete(workspaceId);
    listener(queued);
  }

  return () => {
    const current = listeners.get(workspaceId);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) {
      listeners.delete(workspaceId);
    }
  };
}
