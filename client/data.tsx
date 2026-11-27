// SPDX-License-Identifier: AGPL-3.0-or-later
import { type WorkspaceRef, useRpc, useSubscription, useWorkspace } from "@getpaseo/plugin/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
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

/** A workspace that was scanned but has no readable openspec directory. */
export interface WorkspaceStub {
  none: true;
  key: string;
  label: string;
  projectId: string;
  projectName: string;
  labels: readonly string[];
  reason: "missing" | "error";
}

/** Absent from the screen's map: still loading. */
export type Entry = WorkspaceData | WorkspaceStub;
export const isData = (e: Entry): e is WorkspaceData => !("none" in e);
export type Report = (key: string, entry: Entry | null) => void;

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

function Watch({ cwd }: { cwd: string }) {
  const queryClient = useQueryClient();
  useSubscription(watchSubscription, { cwd }, () => {
    void queryClient.invalidateQueries({ queryKey: ["openspec"], predicate: (q) => q.queryKey.includes(cwd) });
  });
  return null;
}

/** Scans one workspace, keeps the scan live and reports it upwards. Renders nothing. */
export function WorkspaceLoader({ reference, report }: { reference: WorkspaceRef; report: Report }) {
  const workspace = useWorkspace(reference, pick);
  const scan = useRpc(scanRpc);
  const cwd = workspace?.directory ?? null;
  const query = useQuery({
    queryKey: ["openspec", "scan", cwd],
    queryFn: () => scan({ cwd: cwd as string }),
    enabled: cwd !== null,
  });

  const key = reference.key;
  const data = query.data;
  const failed = query.isError;
  const label = workspace?.label;
  const projectId = workspace?.projectId;
  const projectName = workspace?.projectName;
  const labels = workspace?.labels;

  useEffect(() => {
    if (cwd === null || label === undefined || projectId === undefined || projectName === undefined) return;
    const labelList = labels ? labels.split("\n").filter(Boolean) : [];
    const stub = { none: true as const, key, label, projectId, projectName, labels: labelList };
    if (failed) return report(key, { ...stub, reason: "error" });
    if (!data) return;
    if (!data.root) return report(key, { ...stub, reason: "missing" });
    report(key, { key, cwd, label, projectId, projectName, labels: labelList, scan: data });
  }, [key, cwd, label, projectId, projectName, labels, data, failed, report]);

  useEffect(() => () => report(key, null), [key, report]);

  return cwd ? <Watch cwd={cwd} /> : null;
}
