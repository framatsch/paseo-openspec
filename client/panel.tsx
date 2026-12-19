// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  type PluginScreenProps,
  type PluginWorkspacePanelProps,
  type ProjectRef,
  useProject,
  useProjects,
  useTabState,
} from "@getpaseo/plugin/client";
import { TextInput } from "@getpaseo/plugin/client/ui";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type LayoutChangeEvent, Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { z } from "zod";
import { type GraphNodeRef } from "../shared/graph";
import { Browser, type ListView } from "./browser";
import {
  type DirectoryTarget,
  WorkspaceWatch,
  type WorkspaceOpenSpecState,
  useDirectoryOpenSpec,
  useRefreshOpenSpec,
  useWorkspaceOpenSpec,
} from "./data";
import type { Selection } from "./detail";
import { DetailPane } from "./detail-pane";
import { GraphView } from "./graph";
import { type PanelView, publishPanelNav, subscribePanelNav } from "./nav";
import { Overview } from "./overview";
import { makeStyles, type Styles, type Theme } from "./styles";
import { baseName, normalizePath } from "../shared/worktrees";
import {
  type WorktreeEntry,
  WorktreeMatrix,
  WorktreeSwitcher,
  useProjectWorktrees,
  useWorktreeEntries,
} from "./worktrees";

export const PANEL_ID = "openspec";
export const EXPLORER_PANEL_ID = "openspec-explorer";
export const PROJECT_SCREEN_ID = "project";

const VIEWS: readonly { id: PanelView; label: string; icon: string }[] = [
  { id: "overview", label: "Overview", icon: "LayoutDashboard" },
  { id: "specs", label: "Specs", icon: "FileText" },
  { id: "changes", label: "Changes", icon: "ListChecks" },
  { id: "graph", label: "Graph", icon: "GitBranch" },
  { id: "archive", label: "Archive", icon: "Archive" },
];
const isListView = (v: PanelView): v is ListView => v === "specs" || v === "changes" || v === "archive";

// `.catch` maps a view persisted by an older version (e.g. the removed "timeline" or "validation")
// to the overview. "worktrees" is the comparison opened from the worktree switcher, not a tab.
const viewSchema = z.enum(["overview", "specs", "changes", "graph", "worktrees", "archive"]).catch("overview");
const selectionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("spec"), cwd: z.string(), id: z.string() }),
  z.object({ kind: z.literal("change"), cwd: z.string(), id: z.string(), archived: z.boolean() }),
]);
const graphFocusSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("spec"), id: z.string() }),
  z.object({ kind: z.literal("change"), id: z.string(), archived: z.boolean() }),
]);
const tabStateSchema = z.object({
  view: viewSchema,
  selection: selectionSchema.nullable(),
  source: z.boolean(),
  graphFocus: graphFocusSchema.nullable().catch(null),
  /** Directory of another worktree the panel shows; null for the workspace's own directory. */
  worktree: z.string().nullable().catch(null).default(null),
});
type TabState = z.infer<typeof tabStateSchema>;
const DEFAULT_TAB_STATE: TabState = { view: "overview", selection: null, source: false, graphFocus: null, worktree: null };

const WIDE_MIN = 900;
const LIST_WIDTH = 400;

function ViewTabs({ view, onChange, theme, styles }: {
  view: PanelView;
  onChange: (view: PanelView) => void;
  theme: Theme;
  styles: Styles;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }}>
      <View style={[styles.row, { paddingHorizontal: 12, gap: 4 }]}>
        {VIEWS.map((v) => {
          const active = v.id === view;
          return (
            <Pressable
              key={v.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => onChange(v.id)}
              style={{
                paddingVertical: 10,
                paddingHorizontal: 12,
                borderBottomWidth: 2,
                borderBottomColor: active ? theme.colors.accent : "transparent",
              }}
            >
              <Text
                style={{
                  color: active ? theme.colors.foreground : theme.colors.foregroundMuted,
                  fontSize: 14,
                  fontWeight: active ? "600" : "400",
                }}
              >
                {v.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

/** Manual reload; the file watcher normally keeps the view current on its own. */
function RefreshButton({ cwd, styles }: { cwd: string | null; styles: Styles }) {
  const { refresh, refreshing } = useRefreshOpenSpec(cwd);
  if (!cwd) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Reload OpenSpec files"
      accessibilityState={{ busy: refreshing }}
      disabled={refreshing}
      onPress={refresh}
      style={styles.chip(false)}
    >
      <Text style={styles.chipText(false)}>{refreshing ? "Refreshing…" : "↻ Refresh"}</Text>
    </Pressable>
  );
}

function WorkspaceStatusView({ cwd, state, styles, onLayout, header }: {
  cwd: string | null;
  state: Exclude<WorkspaceOpenSpecState, { status: "ready" }>;
  styles: Styles;
  onLayout?: (event: LayoutChangeEvent) => void;
  /** Worktree switcher, so a worktree without openspec/ does not trap the panel. */
  header?: ReactNode;
}) {
  return (
    <View style={styles.root} onLayout={onLayout}>
      {cwd ? <WorkspaceWatch cwd={cwd} /> : null}
      {header}
      {state.status === "error" ? (
        <View style={{ padding: 16 }}>
          <View style={styles.card}>
            <Text style={styles.warning}>Failed to scan openspec/ in {state.label}.</Text>
            <Text style={styles.danger}>{String(state.error)}</Text>
            <View style={{ alignSelf: "flex-start" }}>
              <RefreshButton cwd={cwd} styles={styles} />
            </View>
          </View>
        </View>
      ) : (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
          <Text style={styles.muted}>
            {state.status === "loading"
              ? "Scanning workspace…"
              : `No openspec/ directory in ${state.label}.`}
          </Text>
          {state.status === "missing" ? (
            <View style={{ marginTop: 12 }}>
              <RefreshButton cwd={cwd} styles={styles} />
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}

/** Compact Explorer dock view showing only the workspace Overview; clicks open the full Workspace tab. */
export function OpenSpecExplorerPanel({
  theme,
  layout,
  workspaceId,
  onOpenWorkspaceTab,
}: PluginWorkspacePanelProps & { onOpenWorkspaceTab: (workspaceId: string) => void }) {
  const styles = useMemo(() => makeStyles(theme, layout.compact), [theme, layout.compact]);
  const { cwd, state } = useWorkspaceOpenSpec(workspaceId);
  const entries = useMemo(() => (state.status === "ready" ? [state.data] : []), [state]);

  const openTarget = useCallback(
    (target: { view: PanelView; selection: Selection | null; graphFocus?: GraphNodeRef | null }) => {
      publishPanelNav(workspaceId, target);
      onOpenWorkspaceTab(workspaceId);
    },
    [onOpenWorkspaceTab, workspaceId],
  );

  if (state.status !== "ready") {
    return <WorkspaceStatusView cwd={cwd} state={state} styles={styles} />;
  }

  return (
    <View style={styles.root}>
      {cwd ? <WorkspaceWatch cwd={cwd} /> : null}
      <View
        style={[
          styles.row,
          { justifyContent: "space-between", paddingHorizontal: 14, paddingTop: 12, paddingBottom: 4 },
        ]}
      >
        <Text style={styles.heading}>OpenSpec</Text>
        <View style={[styles.row, { gap: 6 }]}>
          <RefreshButton cwd={cwd} styles={styles} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open OpenSpec in workspace tab"
            onPress={() => openTarget({ view: "overview", selection: null })}
            style={styles.chip(false)}
          >
            <Text style={styles.chipText(false)}>Open in tab ›</Text>
          </Pressable>
        </View>
      </View>
      <Overview
        entries={entries}
        loading={false}
        theme={theme}
        styles={styles}
        onSelect={(selection) =>
          openTarget({
            view: selection.kind === "spec" ? "specs" : selection.archived ? "archive" : "changes",
            selection,
          })
        }
        onOpenView={(view) => openTarget({ view, selection: null })}
        onOpenGraph={(graphFocus) =>
          openTarget({ view: "graph", selection: null, graphFocus: graphFocus ?? null })
        }
      />
    </View>
  );
}

/** Full per-workspace OpenSpec browser hosted in the workspace tab bar. */
export function OpenSpecPanel({ theme, layout, workspaceId, tab, navigation }: PluginWorkspacePanelProps) {
  const [tabState, setTabState] = useTabState(tab, tabStateSchema, DEFAULT_TAB_STATE);
  const tabStateRef = useRef(tabState);
  tabStateRef.current = tabState;

  useEffect(
    () =>
      subscribePanelNav(workspaceId, (target) => {
        setTabState({
          ...tabStateRef.current,
          view: target.view,
          selection: target.selection,
          graphFocus: target.graphFocus ?? null,
          // Explorer targets always point into the workspace's own directory.
          worktree: null,
        });
      }),
    [workspaceId, setTabState],
  );

  const styles = useMemo(() => makeStyles(theme, layout.compact), [theme, layout.compact]);
  const worktrees = useProjectWorktrees(workspaceId);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const comparing = tabState.view === "worktrees" && worktrees.available;
  const { probes, entries: worktreeEntries } = useWorktreeEntries(worktrees, workspaceId, switcherOpen || comparing);

  // The persisted worktree only counts while it is still a known worktree of this project.
  const persistedWorktree = tabState.worktree;
  const persistedKey = persistedWorktree ? normalizePath(persistedWorktree) : null;
  const viewedWorktree =
    persistedWorktree &&
    worktrees.mode !== "off" &&
    persistedKey !== worktrees.ownDirectory &&
    (worktrees.loading || worktrees.directories.has(persistedKey as string))
      ? persistedWorktree
      : null;
  const override = useMemo(() => {
    if (!viewedWorktree) return null;
    const key = normalizePath(viewedWorktree);
    const entry = worktreeEntries.find((e) => normalizePath(e.cwd) === key);
    return { cwd: viewedWorktree, label: entry?.label ?? baseName(viewedWorktree) };
  }, [viewedWorktree, worktreeEntries]);

  const switchWorktree = useCallback(
    (next: string | null) => {
      const current = tabStateRef.current;
      setSwitcherOpen(false);
      setTabState({
        ...current,
        worktree: next,
        view: current.view === "worktrees" ? "overview" : current.view,
        selection: null,
        graphFocus: null,
      });
    },
    [setTabState],
  );

  const openComparison = useCallback(() => {
    setSwitcherOpen(false);
    setTabState({ ...tabStateRef.current, view: "worktrees", selection: null });
  }, [setTabState]);

  const pickFromComparison = useCallback(
    (entry: { cwd: string; current: boolean }, change: { id: string; archived: boolean }) => {
      setTabState({
        ...tabStateRef.current,
        worktree: entry.current ? null : entry.cwd,
        view: change.archived ? "archive" : "changes",
        selection: { kind: "change", cwd: entry.cwd, id: change.id, archived: change.archived },
        graphFocus: null,
      });
    },
    [setTabState],
  );

  const { cwd, state } = useWorkspaceOpenSpec(workspaceId, override);

  const switcher = worktrees.available ? (
    <WorktreeSwitcher
      entries={worktreeEntries}
      viewedCwd={viewedWorktree}
      open={switcherOpen}
      onToggle={() => setSwitcherOpen((o) => !o)}
      onSwitch={switchWorktree}
      onCompare={openComparison}
      theme={theme}
      styles={styles}
    />
  ) : null;

  return (
    <OpenSpecViewer
      theme={theme}
      layout={layout}
      navigation={navigation}
      cwd={cwd}
      state={state}
      tabState={tabState}
      setTabState={setTabState}
      worktrees={{
        probes,
        switcher,
        entries: worktreeEntries,
        viewedCwd: viewedWorktree,
        comparing,
        loading: worktrees.loading,
        onPick: pickFromComparison,
      }}
    />
  );
}

interface ViewerWorktrees {
  probes: ReactNode;
  switcher: ReactNode;
  entries: WorktreeEntry[];
  viewedCwd: string | null;
  comparing: boolean;
  loading: boolean;
  onPick: (entry: { cwd: string; current: boolean }, change: { id: string; archived: boolean }) => void;
}

/**
 * The OpenSpec browser (view tabs, lists, detail, graph) for one scanned directory. Hosts own the
 * state: the workspace panel persists it in the tab, the project screen keeps it in memory.
 */
function OpenSpecViewer({ theme, layout, navigation, cwd, state, tabState, setTabState, worktrees }: {
  theme: Theme;
  layout: PluginWorkspacePanelProps["layout"];
  navigation?: PluginWorkspacePanelProps["navigation"];
  cwd: string | null;
  state: WorkspaceOpenSpecState;
  tabState: TabState;
  setTabState: (next: TabState) => void;
  worktrees?: ViewerWorktrees;
}) {
  const styles = useMemo(() => makeStyles(theme, layout.compact), [theme, layout.compact]);
  const { width: windowWidth } = useWindowDimensions();
  const [panelWidth, setPanelWidth] = useState<number | null>(null);
  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const next = Math.round(event.nativeEvent.layout.width);
    if (next > 0) {
      setPanelWidth((prev) => (prev === next ? prev : next));
    }
  }, []);
  const wide = !layout.compact && (panelWidth ?? windowWidth) >= WIDE_MIN;
  const tabStateRef = useRef(tabState);
  tabStateRef.current = tabState;

  const [query, setQuery] = useState("");
  const entries = useMemo(() => (state.status === "ready" ? [state.data] : []), [state]);
  const comparing = worktrees?.comparing ?? false;
  const switcher = worktrees?.switcher ?? null;
  const probes = worktrees?.probes ?? null;

  // The comparison falls back to the overview once there is nothing to compare (setting or worktrees).
  const view: PanelView =
    tabState.view === "worktrees" && !comparing && !(worktrees?.loading ?? false) ? "overview" : tabState.view;

  const selection =
    state.status === "ready" && tabState.selection && tabState.selection.cwd === state.data.cwd
      ? tabState.selection
      : null;

  const select = useCallback(
    (next: Selection) => {
      const nextView: PanelView = next.kind === "spec" ? "specs" : next.archived ? "archive" : "changes";
      setTabState({ ...tabState, view: nextView, selection: next });
    },
    [setTabState, tabState],
  );

  const openView = useCallback(
    (next: PanelView) => {
      setTabState({ ...tabStateRef.current, view: next, selection: null });
    },
    [setTabState],
  );

  const openInGraph = useCallback(
    (nextFocus?: GraphNodeRef | null) => {
      setTabState({
        ...tabStateRef.current,
        view: "graph",
        selection: null,
        graphFocus: nextFocus ?? null,
      });
    },
    [setTabState],
  );

  const setGraphFocus = useCallback(
    (nextFocus: GraphNodeRef | null) => {
      setTabState({ ...tabStateRef.current, graphFocus: nextFocus });
    },
    [setTabState],
  );

  const toggleSource = useCallback(() => {
    setTabState({ ...tabState, source: !tabState.source });
  }, [setTabState, tabState]);

  const clearSelection = useCallback(() => {
    setTabState({ ...tabState, selection: null });
  }, [setTabState, tabState]);

  if (state.status !== "ready") {
    return (
      <WorkspaceStatusView
        cwd={cwd}
        state={state}
        styles={styles}
        onLayout={handleLayout}
        header={
          <>
            {probes}
            {switcher}
          </>
        }
      />
    );
  }

  const searchBar = isListView(view) ? (
    <View style={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: 4 }}>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder={"Search " + view + "…"}
        placeholderTextColor={theme.colors.foregroundMuted}
        accessibilityLabel={"Search " + view}
        style={styles.input}
      />
    </View>
  ) : null;

  const detail = selection ? (
    <DetailPane
      key={`${selection.kind}:${selection.cwd}:${selection.id}`}
      selection={selection}
      onOpen={select}
      onOpenInGraph={openInGraph}
      onOpenAgent={navigation ? (agentId) => navigation.openAgent({ agentId }) : undefined}
      workspaces={entries}
      source={tabState.source}
      onToggleSource={toggleSource}
      onBack={wide ? null : clearSelection}
      theme={theme}
      styles={styles}
    />
  ) : (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
      <Text style={styles.muted}>Select a {view === "specs" ? "spec" : "change"} to read it.</Text>
    </View>
  );

  const list = isListView(view) ? (
    <Browser
      view={view}
      entries={entries}
      query={query}
      selection={selection}
      onSelect={select}
      theme={theme}
      styles={styles}
    />
  ) : null;

  let content;
  if (view === "overview") {
    content = (
      <Overview
        entries={entries}
        loading={false}
        theme={theme}
        styles={styles}
        onSelect={select}
        onOpenView={openView}
        onOpenGraph={openInGraph}
      />
    );
  } else if (view === "graph") {
    content = (
      <GraphView
        ws={entries[0]}
        focus={tabState.graphFocus}
        onFocusChange={setGraphFocus}
        onSelect={select}
        theme={theme}
        styles={styles}
      />
    );
  } else if (view === "worktrees") {
    content = (
      <WorktreeMatrix
        entries={worktrees?.entries ?? []}
        viewedCwd={worktrees?.viewedCwd ?? null}
        compact={layout.compact}
        theme={theme}
        styles={styles}
        onPick={worktrees?.onPick ?? (() => undefined)}
        onClose={() => openView("overview")}
      />
    );
  } else if (wide) {
    content = (
      <View style={{ flex: 1, flexDirection: "row" }}>
        <View style={[{ width: LIST_WIDTH }, styles.divider]}>{list}</View>
        <View style={{ flex: 1 }}>{detail}</View>
      </View>
    );
  } else {
    content = selection ? detail : list;
  }

  // On a narrow layout the toolbar steps aside while an item is open.
  const showToolbar = !(selection && !wide && isListView(view));

  return (
    <View style={styles.root} onLayout={handleLayout}>
      {cwd ? <WorkspaceWatch cwd={cwd} /> : null}
      {probes}
      {showToolbar ? switcher : null}
      {showToolbar ? (
        <View style={[styles.row, { paddingRight: 12 }]}>
          <View style={{ flex: 1 }}>
            <ViewTabs view={view} onChange={openView} theme={theme} styles={styles} />
          </View>
          <RefreshButton cwd={cwd} styles={styles} />
        </View>
      ) : null}
      {showToolbar ? searchBar : null}
      <View style={{ flex: 1 }}>{content}</View>
    </View>
  );
}

/**
 * OpenSpec for a project without an open workspace, e.g. from the New workspace screen.
 * Params: `projectId` (required), `hostId` (optional; defaults to the screen's host) and `change`
 * (optional; an active change to open).
 */
export function OpenSpecProjectScreen(props: PluginScreenProps) {
  const { theme, layout, host, params } = props;
  const projectId = params.projectId ?? "";
  const hostId = params.hostId || host.id;
  const query = useMemo(
    () => ({
      hosts: [hostId],
      where: (p: { ref: ProjectRef; hostId: string }) => p.ref.id === projectId && p.hostId === hostId,
    }),
    [projectId, hostId],
  );
  const ref = useProjects(query)[0] ?? null;
  if (projectId && ref) return <ProjectViewer {...props} projectRef={ref} />;

  const styles = makeStyles(theme, layout.compact);
  return (
    <View style={[styles.root, { alignItems: "center", justifyContent: "center", padding: 24 }]}>
      <Text style={styles.muted}>
        {projectId ? "This project is not available on this host." : "No project selected."}
      </Text>
    </View>
  );
}

function ProjectViewer({ theme, layout, navigation, params, projectRef }: PluginScreenProps & { projectRef: ProjectRef }) {
  const project = useProject(
    projectRef,
    (p) => ({ rootPath: p.rootPath, name: p.displayName }),
    (a, b) => a?.rootPath === b?.rootPath && a?.name === b?.name,
  );
  const target = useMemo<DirectoryTarget | null>(
    () =>
      project
        ? { cwd: project.rootPath, label: project.name, projectId: projectRef.id, projectName: project.name }
        : null,
    [project, projectRef.id],
  );
  const [tabState, setTabState] = useState<TabState>(DEFAULT_TAB_STATE);
  const { cwd, state } = useDirectoryOpenSpec(target);

  // Open the change picked on the New workspace screen once the scan is in; again when it changes.
  const requested = params.change ?? null;
  const readyCwd = state.status === "ready" ? state.data.cwd : null;
  const known = state.status === "ready" && requested !== null && state.data.scan.changes.some((c) => c.id === requested && !c.archived);
  useEffect(() => {
    if (!readyCwd || !requested || !known) return;
    setTabState({
      ...DEFAULT_TAB_STATE,
      view: "changes",
      selection: { kind: "change", cwd: readyCwd, id: requested, archived: false },
    });
  }, [readyCwd, requested, known]);

  return (
    <OpenSpecViewer
      theme={theme}
      layout={layout}
      navigation={navigation}
      cwd={cwd}
      state={state}
      tabState={tabState}
      setTabState={setTabState}
    />
  );
}
