// SPDX-License-Identifier: AGPL-3.0-or-later
import { type Group, type WorkspaceRef, useRpc, useSettings, useWorkspace, useWorkspaces } from "@getpaseo/plugin/client";
import { useIsFetching, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import type { ChangeSummary, GitWorktree } from "../shared/model";
import { scanRpc, worktreesRpc } from "../shared/rpc";
import { viewerSettings, type WorktreeSourceMode } from "../shared/settings";
import { baseName, buildWorktreeMatrix, normalizePath, orderColumns, type WorktreeColumn } from "../shared/worktrees";
import { Tag, statusColor, statusOf, STATUS_LABEL } from "./chips";
import type { Styles, Theme } from "./styles";

/** Workspaces and worktrees of the current project, one entry per directory. */
export interface ProjectWorktrees {
  /** Null while the settings document loads. */
  mode: WorktreeSourceMode | null;
  /** Paseo workspaces of the project, grouped by directory (several workspaces may share one). */
  paseo: readonly { directory: string; refs: readonly WorkspaceRef[] }[];
  /** Git worktrees of the repository that no Paseo workspace covers. */
  gitOnly: readonly GitWorktree[];
  /** Normalized path of the repository's main worktree, when git reported one. */
  mainPath: string | null;
  /** Normalized directory of the workspace the panel belongs to. */
  ownDirectory: string | null;
  /** Normalized directories of every known worktree. */
  directories: ReadonlySet<string>;
  /** True until the setting and, when enabled, the git worktree list have loaded. */
  loading: boolean;
  /** Whether there is more than one worktree to switch between. */
  available: boolean;
}

/** Resolves the Paseo workspaces and, depending on the setting, git worktrees of the current project. */
export function useProjectWorktrees(workspaceId: string): ProjectWorktrees {
  const settings = useSettings(viewerSettings);
  // A broken settings document must not hide the feature; fall back to the default.
  const mode: WorktreeSourceMode | null =
    settings.status === "ready" ? settings.values.worktreeSource : settings.status === "loading" ? null : "all";

  const self = useWorkspace(workspaceId, (w) => ({ projectId: w.projectId, hostId: w.hostId, directory: w.directory }));
  const projectId = self?.projectId ?? null;
  const hostId = self?.hostId ?? null;
  const cwd = self?.directory ?? null;

  const query = useMemo(
    () => ({
      hosts: hostId ? [hostId] : [],
      where: (w: { projectId: string; archivingAt: string | null }) => w.projectId === projectId && w.archivingAt === null,
      groupBy: (w: { directory: string }) => normalizePath(w.directory),
    }),
    [projectId, hostId],
  );
  const groups: readonly Group<WorkspaceRef>[] = useWorkspaces(query);

  const list = useRpc(worktreesRpc);
  const git = useQuery({
    queryKey: ["openspec", "worktrees", cwd],
    queryFn: () => list({ cwd: cwd as string }),
    enabled: cwd !== null && mode === "all",
  });
  const gitPending = mode === "all" && git.isPending;

  return useMemo(() => {
    const paseo = projectId ? groups.map((g) => ({ directory: g.key, refs: g.items })) : [];
    const covered = new Set(paseo.map((p) => p.directory));
    const worktrees = mode === "all" ? (git.data?.worktrees ?? []) : [];
    const gitOnly = worktrees.filter((w) => !covered.has(normalizePath(w.path)));
    const main = worktrees.find((w) => w.main);
    const directories = new Set([...covered, ...gitOnly.map((w) => normalizePath(w.path))]);
    return {
      mode,
      paseo,
      gitOnly,
      mainPath: main ? normalizePath(main.path) : null,
      ownDirectory: cwd ? normalizePath(cwd) : null,
      directories,
      loading: mode === null || gitPending,
      available: mode !== null && mode !== "off" && directories.size > 1,
    };
  }, [mode, projectId, groups, git.data, gitPending, cwd]);
}

type ColumnStatus = "idle" | "loading" | "missing" | "error" | "ready";

/** A worktree as the switcher and the comparison matrix show it. */
export interface WorktreeEntry extends WorktreeColumn {
  cwd: string;
  /** Paseo has no workspace for this directory. */
  gitOnly: boolean;
  /** `idle` until scanning is requested. */
  status: ColumnStatus;
}

type Report = (key: string, entry: WorktreeEntry | null) => void;

interface ProbeBase {
  reportKey: string;
  cwd: string;
  label: string;
  branch: string | null;
  primary: boolean;
  current: boolean;
  gitOnly: boolean;
  scan: boolean;
  onReport: Report;
}

/** Reports one worktree and, when `scan` is set, its changes. Renders nothing. */
function ScanProbe({ reportKey, cwd, label, branch, primary, current, gitOnly, scan, onReport }: ProbeBase) {
  const scanFn = useRpc(scanRpc);
  // Same key as useWorkspaceOpenSpec, so the viewed worktree reuses its cached scan.
  const query = useQuery({ queryKey: ["openspec", "scan", cwd], queryFn: () => scanFn({ cwd }), enabled: scan });
  const data = query.data ?? null;
  const status: ColumnStatus = query.isError
    ? "error"
    : data
      ? data.root
        ? "ready"
        : "missing"
      : query.isFetching
        ? "loading"
        : "idle";

  useEffect(() => {
    onReport(reportKey, {
      key: reportKey,
      cwd,
      label,
      branch,
      primary,
      current,
      gitOnly,
      status,
      changes: status === "ready" && data ? data.changes : [],
    });
  }, [reportKey, cwd, label, branch, primary, current, gitOnly, status, data, onReport]);

  useEffect(() => () => onReport(reportKey, null), [reportKey, onReport]);
  return null;
}

const pickWorkspace = (w: {
  directory: string;
  name: string;
  title: string | null;
  branch: string | null;
  kind: string;
}) => ({
  directory: w.directory,
  label: w.title ?? w.name,
  branch: w.branch,
  worktree: w.kind === "worktree",
});

/** Resolves a Paseo workspace, then reports its directory. */
function WorkspaceProbe({ wsRef, mainPath, ...rest }: Omit<ProbeBase, "cwd" | "label" | "branch" | "primary" | "gitOnly"> & {
  wsRef: WorkspaceRef;
  mainPath: string | null;
}) {
  const ws = useWorkspace(wsRef, pickWorkspace);
  if (!ws) return null;
  const primary = mainPath ? normalizePath(ws.directory) === mainPath : !ws.worktree;
  return <ScanProbe {...rest} cwd={ws.directory} label={ws.label} branch={ws.branch} primary={primary} gitOnly={false} />;
}

/**
 * Collects every worktree of the project as an entry. Render the returned `probes` somewhere in
 * the tree; they render nothing themselves. Changes are scanned only while `scan` is true.
 */
export function useWorktreeEntries(worktrees: ProjectWorktrees, workspaceId: string, scan: boolean): {
  probes: ReactNode;
  entries: WorktreeEntry[];
} {
  const [reported, setReported] = useState<ReadonlyMap<string, WorktreeEntry>>(new Map());
  const onReport = useCallback<Report>((key, entry) => {
    setReported((prev) => {
      if (entry === null) {
        if (!prev.has(key)) return prev;
        const next = new Map(prev);
        next.delete(key);
        return next;
      }
      return new Map(prev).set(key, entry);
    });
  }, []);

  if (worktrees.mode === "off" || !worktrees.available) return { probes: null, entries: [] };

  const keys: string[] = [];
  const probes = [
    ...worktrees.paseo.map((group) => {
      const own = group.refs.find((r) => r.id === workspaceId);
      const key = `dir:${group.directory}`;
      keys.push(key);
      return (
        <WorkspaceProbe
          key={key}
          wsRef={own ?? group.refs[0]!}
          reportKey={key}
          current={own !== undefined}
          mainPath={worktrees.mainPath}
          scan={scan}
          onReport={onReport}
        />
      );
    }),
    ...worktrees.gitOnly.map((wt) => {
      const key = `dir:${normalizePath(wt.path)}`;
      keys.push(key);
      return (
        <ScanProbe
          key={key}
          reportKey={key}
          cwd={wt.path}
          label={baseName(wt.path)}
          branch={wt.branch ?? (wt.head ? `detached ${wt.head.slice(0, 7)}` : null)}
          primary={wt.main}
          current={false}
          gitOnly
          scan={scan}
          onReport={onReport}
        />
      );
    }),
  ];
  const live = new Set(keys);
  return { probes, entries: orderColumns([...reported.values()].filter((e) => live.has(e.key))) };
}

const activeCount = (entry: WorktreeEntry) => entry.changes.filter((c) => !c.archived).length;

/**
 * Toolbar control that switches the whole panel between worktrees. The list folds out inline,
 * which works the same on desktop, web and phones.
 */
export function WorktreeSwitcher({ entries, viewedCwd, open, onToggle, onSwitch, onCompare, theme, styles }: {
  entries: readonly WorktreeEntry[];
  /** Directory the panel currently shows. */
  viewedCwd: string | null;
  open: boolean;
  onToggle: () => void;
  /** Null switches back to the workspace's own directory. */
  onSwitch: (cwd: string | null) => void;
  onCompare: () => void;
  theme: Theme;
  styles: Styles;
}) {
  const viewedKey = viewedCwd ? normalizePath(viewedCwd) : null;
  const viewed = entries.find((e) => normalizePath(e.cwd) === viewedKey) ?? entries.find((e) => e.current);
  const own = entries.find((e) => e.current);
  const foreign = viewed !== undefined && !viewed.current;

  return (
    <View style={{ paddingHorizontal: 12, paddingTop: 8, gap: 6 }}>
      <View style={[styles.row, { flexWrap: "wrap" }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Switch worktree"
          accessibilityState={{ expanded: open }}
          onPress={onToggle}
          style={[styles.chip(foreign), { flexDirection: "row", gap: 6, maxWidth: "100%" }]}
        >
          <Text style={[styles.chipText(foreign), { fontWeight: "600" }]} numberOfLines={1}>
            {viewed?.label ?? "Worktree"}
          </Text>
          {viewed?.branch ? (
            <Text style={[styles.chipText(foreign), { opacity: 0.8 }]} numberOfLines={1}>
              {viewed.branch}
            </Text>
          ) : null}
          <Text style={styles.chipText(foreign)}>{open ? "▴" : "▾"}</Text>
        </Pressable>
        {foreign ? (
          <Pressable accessibilityRole="button" onPress={() => onSwitch(null)}>
            <Text style={styles.muted}>Viewing another worktree · back to {own?.label ?? "this workspace"} ›</Text>
          </Pressable>
        ) : null}
      </View>
      {open ? (
        <View style={[styles.card, { padding: 4, gap: 0 }]}>
          {entries.map((entry) => {
            const selected = entry === viewed;
            const count = activeCount(entry);
            return (
              <Pressable
                key={entry.key}
                accessibilityRole="menuitem"
                accessibilityState={{ selected }}
                onPress={() => onSwitch(entry.current ? null : entry.cwd)}
                style={[{ paddingVertical: 8, paddingHorizontal: 10, gap: 2, borderRadius: 6 }, selected ? styles.selectedRow : null]}
              >
                <View style={[styles.row, { flexWrap: "wrap", gap: 6 }]}>
                  <Text style={[styles.text, { fontWeight: selected ? "600" : "400" }]} numberOfLines={1}>
                    {entry.label}
                  </Text>
                  {entry.current ? <Tag label="this workspace" color={theme.colors.accent} /> : null}
                  {entry.primary ? <Tag label="main" color={theme.colors.foregroundMuted} /> : null}
                  {entry.gitOnly ? <Tag label="git only" color={theme.colors.foregroundMuted} /> : null}
                </View>
                <Text style={styles.muted} numberOfLines={1}>
                  {[
                    entry.branch,
                    entry.status === "ready"
                      ? `${count} active change${count === 1 ? "" : "s"}`
                      : entry.status === "missing"
                        ? "no openspec/"
                        : entry.status === "error"
                          ? "scan failed"
                          : entry.status === "loading"
                            ? "scanning…"
                            : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              </Pressable>
            );
          })}
          <View style={{ borderTopWidth: 1, borderTopColor: theme.colors.border, marginTop: 4 }}>
            <Pressable
              accessibilityRole="menuitem"
              onPress={onCompare}
              style={{ paddingVertical: 8, paddingHorizontal: 10, borderRadius: 6 }}
            >
              <Text style={styles.text}>Compare all worktrees…</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function Cell({ change, theme, styles }: { change: ChangeSummary; theme: Theme; styles: Styles }) {
  const status = statusOf(change);
  const color = statusColor(theme, status);
  const tasks = change.tasks;
  return (
    <View style={{ gap: 4 }}>
      <Text style={[styles.chipText(false), { color, fontWeight: "600" }]} numberOfLines={1}>
        {tasks && tasks.total > 0 ? `${tasks.done}/${tasks.total}` : STATUS_LABEL[status]}
      </Text>
      {tasks && tasks.total > 0 && !change.archived ? (
        <View style={styles.progressTrack}>
          <View style={styles.progressFill(tasks.done / tasks.total)} />
        </View>
      ) : (
        <Text style={styles.muted} numberOfLines={1}>
          {change.archived ? `archived${change.archivedOn ? " " + change.archivedOn : ""}` : "no tasks"}
        </Text>
      )}
    </View>
  );
}

const columnNote: Record<Exclude<ColumnStatus, "ready">, string> = {
  idle: "…",
  loading: "scanning…",
  missing: "no openspec/",
  error: "scan failed",
};

/** Change × worktree comparison. Picking a cell switches the panel to that worktree and change. */
export function WorktreeMatrix({ entries, viewedCwd, compact, theme, styles, onPick, onClose }: {
  entries: readonly WorktreeEntry[];
  viewedCwd: string | null;
  compact: boolean;
  theme: Theme;
  styles: Styles;
  onPick: (entry: WorktreeEntry, change: ChangeSummary) => void;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const cwds = useMemo(() => new Set(entries.map((e) => e.cwd)), [entries]);
  const scanFilter = useMemo(
    () => ({
      queryKey: ["openspec"],
      predicate: (q: { queryKey: readonly unknown[] }) =>
        q.queryKey[1] === "worktrees" || (q.queryKey[1] === "scan" && cwds.has(q.queryKey[2] as string)),
    }),
    [cwds],
  );
  const fetching = useIsFetching(scanFilter);
  const refresh = useCallback(() => void queryClient.invalidateQueries(scanFilter), [queryClient, scanFilter]);

  const rows = buildWorktreeMatrix(entries);
  const labelOf = (key: string) => entries.find((c) => c.key === key)?.label ?? key;
  const viewedKey = viewedCwd ? normalizePath(viewedCwd) : null;
  const isViewed = (e: WorktreeEntry) => (viewedKey ? normalizePath(e.cwd) === viewedKey : e.current);

  const nameWidth = compact ? 150 : 220;
  const cellWidth = compact ? 104 : 132;
  const cellStyle = { width: cellWidth, paddingVertical: 8, paddingHorizontal: 8, justifyContent: "center" as const };
  const rowStyle = [styles.row, { gap: 0, alignItems: "stretch" as const, borderBottomWidth: 1, borderBottomColor: theme.colors.border }];

  return (
    <ScrollView contentContainerStyle={[styles.content, { gap: 16 }]}>
      <View style={[styles.row, { justifyContent: "space-between", flexWrap: "wrap" }]}>
        <View style={{ flex: 1, minWidth: 200, gap: 2 }}>
          <Text style={styles.heading}>Compare worktrees</Text>
          <Text style={styles.muted}>
            Active changes per worktree. Pick a cell to switch the panel to that worktree. Only the viewed worktree is
            watched; use Refresh for the others.
          </Text>
        </View>
        <View style={[styles.row, { gap: 6 }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Rescan all worktrees"
            accessibilityState={{ busy: fetching > 0 }}
            disabled={fetching > 0}
            onPress={refresh}
            style={styles.chip(false)}
          >
            <Text style={styles.chipText(false)}>{fetching > 0 ? "Scanning…" : "↻ Refresh"}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Close comparison" onPress={onClose} style={styles.chip(false)}>
            <Text style={styles.chipText(false)}>✕ Close</Text>
          </Pressable>
        </View>
      </View>

      {entries.length < 2 ? (
        <Text style={styles.muted}>Resolving worktrees…</Text>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator>
          <View style={[styles.card, { padding: 0, gap: 0 }]}>
            <View style={rowStyle}>
              <View style={[cellStyle, { width: nameWidth }]}>
                <Text style={styles.muted}>Change</Text>
              </View>
              {entries.map((col) => (
                <View key={col.key} style={[cellStyle, styles.dividerLeft]}>
                  <Text style={[styles.chipText(false), { fontWeight: isViewed(col) ? "700" : "500" }]} numberOfLines={1}>
                    {col.label}
                  </Text>
                  <Text style={styles.muted} numberOfLines={1}>
                    {col.status === "ready" ? (col.branch ?? (col.primary ? "checkout" : "worktree")) : columnNote[col.status]}
                  </Text>
                  {col.current || col.gitOnly ? (
                    <Text style={[styles.muted, { fontSize: 11 }]} numberOfLines={1}>
                      {col.current ? "this workspace" : "git only"}
                    </Text>
                  ) : null}
                </View>
              ))}
            </View>
            {rows.length === 0 ? (
              <View style={{ padding: 12 }}>
                <Text style={styles.muted}>No active changes in any worktree.</Text>
              </View>
            ) : (
              rows.map((row) => (
                <View key={row.id} style={rowStyle}>
                  <View style={[cellStyle, { width: nameWidth, gap: 4 }]}>
                    <Text style={styles.text} numberOfLines={2}>
                      {row.id}
                    </Text>
                    <View style={[styles.row, { flexWrap: "wrap", gap: 4 }]}>
                      {row.onlyIn ? <Tag label={`only in ${labelOf(row.onlyIn)}`} color={theme.colors.accent} /> : null}
                      {row.divergent ? <Tag label="progress differs" color={theme.colors.statusWarning} /> : null}
                    </View>
                  </View>
                  {entries.map((col, i) => {
                    const change = row.cells[i] ?? null;
                    return (
                      <Pressable
                        key={col.key}
                        accessibilityRole="button"
                        accessibilityLabel={
                          change
                            ? `${row.id} in ${col.label}: ${STATUS_LABEL[statusOf(change)]}`
                            : `${row.id} not in ${col.label}`
                        }
                        disabled={change === null}
                        onPress={() => change && onPick(col, change)}
                        style={[cellStyle, styles.dividerLeft, isViewed(col) ? { backgroundColor: theme.colors.surface2 } : null]}
                      >
                        {change ? <Cell change={change} theme={theme} styles={styles} /> : <Text style={styles.muted}>–</Text>}
                      </Pressable>
                    );
                  })}
                </View>
              ))
            )}
          </View>
        </ScrollView>
      )}
    </ScrollView>
  );
}
