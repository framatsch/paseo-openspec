// SPDX-License-Identifier: AGPL-3.0-or-later
import { useRpc, useSubscription, useWorkspace } from "@getpaseo/plugin/client";
import { useIsFetching, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import type { ScanResult } from "../shared/model";
import { scanRpc, watchSubscription } from "../shared/rpc";

export interface WorkspaceData {
  key: string;
  cwd: string;
  /** Workspace name for display. */
  label: string;
  projectId: string;
  projectName: string;
  labels: readonly string[];
  scan: ScanResult;
}

export type WorkspaceOpenSpecState =
  | { status: "loading" }
  | { status: "missing"; label: string }
  | { status: "error"; label: string; error: unknown }
  | { status: "ready"; data: WorkspaceData };

const pick = (w: {
  directory: string;
  name: string;
  title: string | null;
  projectId: string;
  projectDisplayName: string;
  labels: readonly string[];
}) => ({
  directory: w.directory,
  label: w.title ?? w.name,
  projectId: w.projectId,
  projectName: w.projectDisplayName,
  // Primitive on purpose: selectors compare results shallowly.
  labels: w.labels.join("\n"),
});

/** Query filter for every OpenSpec query (scan, spec, change, worktrees) of one workspace. */
const workspaceQueries = (cwd: string) => ({
  queryKey: ["openspec"],
  predicate: (q: { queryKey: readonly unknown[] }) => q.queryKey.includes(cwd),
});

/** Keeps OpenSpec queries for `cwd` fresh while the panel is open. Renders nothing. */
export function WorkspaceWatch({ cwd }: { cwd: string }) {
  const queryClient = useQueryClient();
  useSubscription(watchSubscription, { cwd }, () => {
    void queryClient.invalidateQueries(workspaceQueries(cwd));
  });
  return null;
}

/** Manual reload of all OpenSpec queries for `cwd`; fallback when file events are missed. */
export function useRefreshOpenSpec(cwd: string | null): { refresh: () => void; refreshing: boolean } {
  const queryClient = useQueryClient();
  const fetching = useIsFetching(cwd ? workspaceQueries(cwd) : { predicate: () => false });
  const refresh = useCallback(() => {
    if (cwd) void queryClient.invalidateQueries(workspaceQueries(cwd));
  }, [cwd, queryClient]);
  return { refresh, refreshing: fetching > 0 };
}

/** Another worktree of the same repository to show instead of the workspace's own directory. */
export interface WorktreeOverride {
  cwd: string;
  label: string;
}

/**
 * Scans and resolves OpenSpec state for a single Paseo workspace, or for `override`, a sibling
 * worktree of the same project that the panel switched to.
 */
export function useWorkspaceOpenSpec(
  workspaceId: string,
  override: WorktreeOverride | null = null,
): {
  cwd: string | null;
  state: WorkspaceOpenSpecState;
} {
  const workspace = useWorkspace(workspaceId, pick);
  const scan = useRpc(scanRpc);
  const cwd = override?.cwd ?? workspace?.directory ?? null;
  const query = useQuery({
    queryKey: ["openspec", "scan", cwd],
    queryFn: () => scan({ cwd: cwd as string }),
    enabled: cwd !== null,
  });

  const label = override?.label ?? workspace?.label;
  const projectId = workspace?.projectId;
  const projectName = workspace?.projectName;
  const labels = workspace?.labels;
  const data = query.data;
  const isPending = query.isPending;
  const isError = query.isError;
  const error = query.error;

  const state = useMemo<WorkspaceOpenSpecState>(() => {
    if (cwd === null || label === undefined || projectId === undefined || projectName === undefined) {
      return { status: "loading" };
    }
    if (isError) {
      return { status: "error", label, error };
    }
    if (isPending || !data) {
      return { status: "loading" };
    }
    if (!data.root) {
      return { status: "missing", label };
    }
    return {
      status: "ready",
      data: {
        key: override ? `${workspaceId}:${override.cwd}` : workspaceId,
        cwd,
        label,
        projectId,
        projectName,
        labels: labels ? labels.split("\n").filter(Boolean) : [],
        scan: data,
      },
    };
  }, [workspaceId, cwd, label, projectId, projectName, labels, data, isPending, isError, error]);

  return { cwd, state };
}

/** A project directory shown without a Paseo workspace (New workspace screen). */
export interface DirectoryTarget {
  cwd: string;
  label: string;
  projectId: string;
  projectName: string;
}

/** Scans and resolves OpenSpec state for a plain project directory; null while it is unknown. */
export function useDirectoryOpenSpec(target: DirectoryTarget | null): {
  cwd: string | null;
  state: WorkspaceOpenSpecState;
} {
  const scan = useRpc(scanRpc);
  const cwd = target?.cwd ?? null;
  const query = useQuery({
    queryKey: ["openspec", "scan", cwd],
    queryFn: () => scan({ cwd: cwd as string }),
    enabled: cwd !== null,
  });

  const label = target?.label;
  const projectId = target?.projectId;
  const projectName = target?.projectName;
  const data = query.data;
  const isPending = query.isPending;
  const isError = query.isError;
  const error = query.error;

  const state = useMemo<WorkspaceOpenSpecState>(() => {
    if (cwd === null || label === undefined || projectId === undefined || projectName === undefined) {
      return { status: "loading" };
    }
    if (isError) return { status: "error", label, error };
    if (isPending || !data) return { status: "loading" };
    if (!data.root) return { status: "missing", label };
    return {
      status: "ready",
      data: { key: `project:${projectId}:${cwd}`, cwd, label, projectId, projectName, labels: [], scan: data },
    };
  }, [cwd, label, projectId, projectName, data, isPending, isError, error]);

  return { cwd, state };
}
