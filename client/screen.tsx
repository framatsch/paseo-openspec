// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  type PluginScreenProps,
  type PluginSidebarItemProps,
  useHosts,
  useWorkspaces,
} from "@getpaseo/plugin/client";
import { SidebarRow, TextInput } from "@getpaseo/plugin/client/ui";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { Browser, type ListView } from "./browser";
import { type Entry, type Report, WorkspaceLoader, type WorkspaceData, type WorkspaceStub, isData } from "./data";
import type { Selection } from "./detail";
import { DetailPane } from "./detail-pane";
import { MultiSelectList, MultiSelectTrigger, type Option } from "./multi-select";
import { Graph } from "./graph";
import { Overview } from "./overview";
import { makeStyles, type Styles, type Theme } from "./styles";
import { Timeline } from "./timeline";
import { Validation } from "./validation";

export const SCREEN_ID = "openspec";

type View_ = "overview" | ListView | "timeline" | "graph" | "validation";
const VIEWS: readonly { id: View_; label: string; icon: string }[] = [
  { id: "overview", label: "Overview", icon: "LayoutDashboard" },
  { id: "specs", label: "Specs", icon: "FileText" },
  { id: "changes", label: "Changes", icon: "ListChecks" },
  { id: "archive", label: "Archive", icon: "Archive" },
  { id: "timeline", label: "Timeline", icon: "GanttChart" },
  { id: "graph", label: "Graph", icon: "Network" },
  { id: "validation", label: "Validation", icon: "ShieldCheck" },
];
const isView = (v: string | undefined): v is View_ => VIEWS.some((x) => x.id === v);
const isListView = (v: View_): v is ListView => v === "specs" || v === "changes" || v === "archive";

/** A single entry in Paseo's sidebar; the views are tabs inside the screen. */
export function OpenSpecSidebarItem({ currentScreen, openScreen }: PluginSidebarItemProps) {
  return (
    <SidebarRow
      icon="BookOpenCheck"
      active={currentScreen?.screenId === SCREEN_ID}
      onPress={() => openScreen({ screenId: SCREEN_ID, params: { view: "overview", t: String(Date.now()) } })}
    />
  );
}

function ViewTabs({ view, onChange, theme, styles }: {
  view: View_;
  onChange: (view: View_) => void;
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
              <Text style={{ color: active ? theme.colors.foreground : theme.colors.foregroundMuted, fontSize: 14, fontWeight: active ? "600" : "400" }}>
                {v.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

type FilterKey = "project" | "workspace" | "label";
type Filters = Record<FilterKey, string[]>;
const NO_FILTERS: Filters = { project: [], workspace: [], label: [] };
const WIDE_MIN = 900;
const LIST_WIDTH = 400;

interface Filterable {
  key: string;
  projectId: string;
  labels: readonly string[];
}

function applyFilters<T extends Filterable>(entries: readonly T[], f: Filters): T[] {
  return entries.filter(
    (e) =>
      (f.project.length === 0 || f.project.includes(e.projectId)) &&
      (f.workspace.length === 0 || f.workspace.includes(e.key)) &&
      (f.label.length === 0 || e.labels.some((l) => f.label.includes(l))),
  );
}

/** Options cover workspaces without OpenSpec too, so choosing one can explain why it is empty. */
function filterOptions(entries: readonly (WorkspaceData | WorkspaceStub)[]): Record<FilterKey, Option[]> {
  const projects = new Map<string, string>();
  const labels = new Set<string>();
  for (const e of entries) {
    projects.set(e.projectId, e.projectName);
    for (const l of e.labels) labels.add(l);
  }
  return {
    project: [...projects].map(([key, title]) => ({ key, title })).sort((a, b) => a.title.localeCompare(b.title)),
    workspace: entries
      .map((e) => ({ key: e.key, title: `${e.projectName} / ${e.label}${isData(e) ? "" : "  (no OpenSpec)"}` }))
      .sort((a, b) => a.title.localeCompare(b.title)),
    label: [...labels].sort().map((key) => ({ key, title: key })),
  };
}

function Notice({ stubs, styles }: { stubs: readonly WorkspaceStub[]; styles: Styles }) {
  if (stubs.length === 0) return null;
  return (
    <View style={[styles.card, { marginHorizontal: 12, marginTop: 4 }]}>
      {stubs.map((w) => (
        <Text key={w.key} style={styles.warning}>
          {w.projectName} / {w.label}:{" "}
          {w.reason === "error" ? "the scan failed." : "no openspec/ directory in this workspace."}
        </Text>
      ))}
    </View>
  );
}

export function OpenSpecScreen({ theme, layout, host, params }: PluginScreenProps) {
  const styles = useMemo(() => makeStyles(theme, layout.compact), [theme, layout.compact]);
  const { width } = useWindowDimensions();
  const wide = !layout.compact && width >= WIDE_MIN;

  const refs = useWorkspaces({ hosts: [host.id], orderBy: "name" });
  const [loaded, setLoaded] = useState<Record<string, Entry>>({});
  const report = useCallback<Report>((key, entry) => {
    setLoaded((prev) => {
      if (entry === null) {
        if (!(key in prev)) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      }
      const old = prev[key];
      if (old && isData(old) && isData(entry) && old.scan === entry.scan && old.label === entry.label &&
          old.cwd === entry.cwd && old.projectId === entry.projectId && old.labels.join() === entry.labels.join()) {
        return prev;
      }
      if (old && !isData(old) && !isData(entry) && old.reason === entry.reason && old.label === entry.label &&
          old.projectId === entry.projectId && old.labels.join() === entry.labels.join()) {
        return prev;
      }
      return { ...prev, [key]: entry };
    });
  }, []);

  const all = useMemo(() => Object.values(loaded).filter(isData), [loaded]);
  const stubs = useMemo(() => Object.values(loaded).filter((e): e is WorkspaceStub => !isData(e)), [loaded]);
  const hosts = useHosts();
  const loading = refs.some((r) => !(r.key in loaded));

  const [view, setView] = useState<View_>(isView(params.view) ? params.view : "overview");
  const [selection, setSelection] = useState<Selection | null>(null);
  const [source, setSource] = useState(false);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [openFilter, setOpenFilter] = useState<FilterKey | null>(null);

  // A sidebar row changes `params.view`; follow it and drop the open item.
  useEffect(() => {
    if (isView(params.view)) {
      setView(params.view);
      setSelection(null);
    }
  }, [params.view, params.t]);

  const entries = useMemo(() => applyFilters(all, filters), [all, filters]);
  const options = useMemo(() => filterOptions([...all, ...stubs]), [all, stubs]);
  const filterDefs = [
    { key: "workspace" as const, label: "Workspace", options: options.workspace },
    ...(options.project.length > 1 ? [{ key: "project" as const, label: "Project", options: options.project }] : []),
    ...(options.label.length > 0 ? [{ key: "label" as const, label: "Label", options: options.label }] : []),
  ].filter((d) => d.options.length > 0) satisfies { key: FilterKey; label: string; options: Option[] }[];
  const openDef = filterDefs.find((d) => d.key === openFilter);
  const filterCount = filters.project.length + filters.workspace.length + filters.label.length;
  // Workspaces the filters select but that have no OpenSpec: say so instead of showing nothing.
  const missing = filterCount > 0 ? applyFilters(stubs, filters) : [];

  const select = (next: Selection) => {
    setSelection(next);
    if (next.kind === "spec") setView("specs");
    else setView(next.archived ? "archive" : "changes");
  };
  const openView = (next: View_) => {
    setView(next);
    setSelection(null);
  };

  const filterBar = (
    <View style={[styles.row, { flexWrap: "wrap", paddingHorizontal: 12, paddingVertical: 6 }]}>
      {hosts.length > 1 ? (
        <View accessibilityLabel={"Host " + host.label} style={styles.chip(false)}>
          <Text style={styles.chipText(false)} numberOfLines={1}>
            Host: {host.label}
          </Text>
        </View>
      ) : null}
      {filterDefs.map((d) => (
        <MultiSelectTrigger
          key={d.key}
          label={d.label}
          options={d.options}
          selected={filters[d.key]}
          onChange={(next) => setFilters({ ...filters, [d.key]: next })}
          open={openFilter === d.key}
          onToggleOpen={() => setOpenFilter(openFilter === d.key ? null : d.key)}
          styles={styles}
        />
      ))}
      {filterCount > 0 ? (
        <Pressable accessibilityRole="button" onPress={() => setFilters(NO_FILTERS)}>
          <Text style={styles.muted}>Reset</Text>
        </Pressable>
      ) : null}
    </View>
  );

  // Tabs on the left, filters on the right (stacked on narrow layouts). The open filter list floats
  // over the content instead of pushing it down.
  const header = (
    <View style={{ zIndex: 20, elevation: 20 }}>
      <View
        style={{
          flexDirection: wide ? "row" : "column",
          alignItems: wide ? "center" : "stretch",
          justifyContent: "space-between",
        }}
      >
        <View style={{ flexShrink: 1 }}>
          <ViewTabs view={view} onChange={openView} theme={theme} styles={styles} />
        </View>
        {filterBar}
      </View>
      {openDef ? (
        <View
          style={{
            position: "absolute",
            top: "100%",
            right: 12,
            ...(wide ? { width: 360 } : { left: 12 }),
            zIndex: 30,
            elevation: 30,
          }}
        >
          <MultiSelectList
            label={openDef.label}
            options={openDef.options}
            selected={filters[openDef.key]}
            onChange={(next) => setFilters({ ...filters, [openDef.key]: next })}
            onClose={() => setOpenFilter(null)}
            styles={styles}
          />
        </View>
      ) : null}
    </View>
  );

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
      workspaces={all}
      source={source}
      onToggleSource={() => setSource(!source)}
      onBack={wide ? null : () => setSelection(null)}
      theme={theme}
      styles={styles}
    />
  ) : (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
      <Text style={styles.muted}>Select a {view === "specs" ? "spec" : "change"} to read it.</Text>
    </View>
  );

  const list = isListView(view) ? (
    <Browser view={view} entries={entries} query={query} selection={selection} onSelect={select} theme={theme} styles={styles} />
  ) : null;

  let content;
  if (view === "overview") {
    content = <Overview entries={entries} loading={loading} theme={theme} styles={styles} onSelect={select} onOpenView={openView} />;
  } else if (view === "timeline") {
    content = <Timeline entries={entries} theme={theme} styles={styles} onSelect={select} />;
  } else if (view === "graph") {
    content = <Graph entries={entries} theme={theme} styles={styles} onSelect={select} />;
  } else if (view === "validation") {
    content = <Validation entries={entries} styles={styles} />;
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
    <View style={styles.root}>
      {refs.map((reference) => (
        <WorkspaceLoader key={reference.key} reference={reference} report={report} />
      ))}
      {showToolbar ? header : null}
      {showToolbar ? searchBar : null}
      {showToolbar ? <Notice stubs={missing} styles={styles} /> : null}
      <View style={{ flex: 1 }}>{content}</View>
    </View>
  );
}
