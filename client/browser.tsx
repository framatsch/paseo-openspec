// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo, useState } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import type { ChangeSummary, SpecSummary } from "../shared/model";
import { STATUS_LABEL, STATUS_ORDER, Tag, partColor, statusColor, statusOf } from "./chips";
import type { WorkspaceData } from "./data";
import type { Selection } from "./detail";
import type { Styles, Theme } from "./styles";

export type ListView = "specs" | "changes" | "archive";

export type Item =
  | { kind: "spec"; ws: WorkspaceData; spec: SpecSummary }
  | { kind: "change"; ws: WorkspaceData; change: ChangeSummary };

interface Group {
  key: string;
  title: string | null;
  color: string | null;
  items: Item[];
}

type Row =
  | { type: "header"; id: string; group: Group; open: boolean }
  | { type: "item"; id: string; item: Item };

/** Groups with more items than this start collapsed unless a search is active. */
const AUTO_OPEN_LIMIT = 30;

export const selectionOf = (item: Item): Selection =>
  item.kind === "spec"
    ? { kind: "spec", cwd: item.ws.cwd, id: item.spec.id }
    : { kind: "change", cwd: item.ws.cwd, id: item.change.id, archived: item.change.archived };

const sameSelection = (a: Selection | null, b: Selection): boolean =>
  !!a && a.kind === b.kind && a.cwd === b.cwd && a.id === b.id;

function haystack(item: Item): string {
  if (item.kind === "spec") {
    const s = item.spec;
    return `${s.id} ${s.title ?? ""} ${s.purpose ?? ""} ${item.ws.label}`.toLowerCase();
  }
  const c = item.change;
  return `${c.id} ${c.summary ?? ""} ${item.ws.label}`.toLowerCase();
}

function matches(item: Item, tokens: readonly string[]): boolean {
  if (tokens.length === 0) return true;
  const text = haystack(item);
  return tokens.every((t) => text.includes(t));
}

function buildGroups(view: ListView, entries: readonly WorkspaceData[], tokens: readonly string[], theme: Theme): Group[] {
  const sorted = [...entries].sort((a, b) => a.label.localeCompare(b.label));
  if (view === "changes") {
    const buckets = new Map<string, Item[]>();
    for (const ws of sorted) {
      for (const change of ws.scan.changes) {
        if (change.archived) continue;
        const item: Item = { kind: "change", ws, change };
        if (!matches(item, tokens)) continue;
        const status = statusOf(change);
        buckets.set(status, [...(buckets.get(status) ?? []), item]);
      }
    }
    return STATUS_ORDER.flatMap((status) => {
      const items = buckets.get(status);
      return items?.length
        ? [{ key: status, title: STATUS_LABEL[status], color: statusColor(theme, status), items }]
        : [];
    });
  }
  // specs and archive: one group per workspace
  return sorted.flatMap((ws) => {
    const items: Item[] =
      view === "specs"
        ? ws.scan.specs.map((spec) => ({ kind: "spec" as const, ws, spec }))
        : ws.scan.changes.filter((c) => c.archived).map((change) => ({ kind: "change" as const, ws, change }));
    const shown = items.filter((i) => matches(i, tokens));
    return shown.length ? [{ key: ws.key, title: ws.label, color: null, items: shown }] : [];
  });
}

function Progress({ change, styles }: { change: ChangeSummary; styles: Styles }) {
  if (!change.tasks || change.tasks.total === 0) return null;
  const { done, total } = change.tasks;
  return (
    <View style={styles.row}>
      <View style={styles.progressTrack}>
        <View style={styles.progressFill(done / total)} />
      </View>
      <Text style={styles.muted}>
        {done}/{total} · {Math.round((done / total) * 100)}%
      </Text>
    </View>
  );
}

export function ItemCard({ item, selected, showWorkspace, theme, styles, onPress }: {
  item: Item;
  selected: boolean;
  showWorkspace: boolean;
  theme: Theme;
  styles: Styles;
  onPress: () => void;
}) {
  const border = selected ? theme.colors.accent : theme.colors.border;
  const card = [styles.card, { borderColor: border, padding: 10, gap: 6, marginBottom: 8 }];
  if (item.kind === "spec") {
    const s = item.spec;
    return (
      <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} style={card}>
        <Text style={[styles.heading, { color: theme.colors.accent }]} numberOfLines={1}>
          {s.title ?? s.id}
        </Text>
        {s.purpose ? (
          <Text style={styles.muted} numberOfLines={2}>
            {s.purpose}
          </Text>
        ) : null}
        <View style={[styles.row, { flexWrap: "wrap" }]}>
          <Tag label={`${s.requirementCount} req`} color={theme.colors.foregroundMuted} />
          {s.warningCount > 0 ? <Tag label={`${s.warningCount} warn`} color={theme.colors.statusWarning} /> : null}
          {s.title && s.title !== s.id ? <Text style={styles.muted}>{s.id}</Text> : null}
          {showWorkspace ? <Text style={styles.muted}>{item.ws.label}</Text> : null}
        </View>
      </Pressable>
    );
  }
  const c = item.change;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} style={card}>
      <View style={[styles.row, { justifyContent: "space-between" }]}>
        <Text style={[styles.heading, { color: theme.colors.accent, flexShrink: 1 }]} numberOfLines={1}>
          {c.id}
        </Text>
        {c.archivedOn ? <Text style={styles.muted}>{c.archivedOn}</Text> : null}
      </View>
      {c.summary ? (
        <Text style={styles.muted} numberOfLines={2}>
          {c.summary}
        </Text>
      ) : null}
      <View style={[styles.row, { flexWrap: "wrap" }]}>
        {c.parts.map((part) => (
          <Tag key={part} label={part} color={partColor(theme, part)} />
        ))}
        {showWorkspace ? <Text style={styles.muted}>{item.ws.label}</Text> : null}
      </View>
      <Progress change={c} styles={styles} />
    </Pressable>
  );
}

interface Props {
  view: ListView;
  entries: readonly WorkspaceData[];
  query: string;
  selection: Selection | null;
  onSelect: (selection: Selection) => void;
  theme: Theme;
  styles: Styles;
}

export function Browser({ view, entries, query, selection, onSelect, theme, styles }: Props) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const tokens = useMemo(() => query.toLowerCase().split(/\s+/).filter(Boolean), [query]);
  const searching = tokens.length > 0;
  const groups = useMemo(() => buildGroups(view, entries, tokens, theme), [view, entries, tokens, theme]);
  const multiWorkspace = entries.length > 1;
  // A single workspace in specs/archive needs no group header at all.
  const headerless = view !== "changes" && !multiWorkspace;

  const rows = useMemo(() => {
    const out: Row[] = [];
    for (const group of groups) {
      const id = `${view}:${group.key}`;
      const isOpen = headerless || searching || (open[id] ?? group.items.length <= AUTO_OPEN_LIMIT);
      if (!headerless) out.push({ type: "header", id, group, open: isOpen });
      if (isOpen) {
        for (const item of group.items) {
          const key = item.kind === "spec" ? item.spec.id : `${item.change.archived}:${item.change.id}`;
          out.push({ type: "item", id: `${id}/${item.ws.key}/${key}`, item });
        }
      }
    }
    return out;
  }, [groups, headerless, searching, open, view]);

  if (rows.length === 0) {
    return (
      <View style={{ padding: 16 }}>
        <Text style={styles.muted}>{searching ? "No matches." : "Nothing here yet."}</Text>
      </View>
    );
  }

  return (
    <FlatList
      data={rows}
      keyExtractor={(row) => row.id}
      contentContainerStyle={{ padding: 12 }}
      initialNumToRender={12}
      renderItem={({ item: row }) => {
        if (row.type === "header") {
          const color = row.group.color ?? theme.colors.foreground;
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: row.open }}
              onPress={() => setOpen({ ...open, [row.id]: !row.open })}
              style={[styles.row, { paddingVertical: 8 }]}
            >
              <Text style={styles.muted}>{row.open ? "▾" : "▸"}</Text>
              <Text style={[styles.heading, { color }]}>{row.group.title}</Text>
              <Tag label={String(row.group.items.length)} color={theme.colors.foregroundMuted} />
            </Pressable>
          );
        }
        const target = selectionOf(row.item);
        return (
          <ItemCard
            item={row.item}
            selected={sameSelection(selection, target)}
            showWorkspace={multiWorkspace && view === "changes"}
            theme={theme}
            styles={styles}
            onPress={() => onSelect(target)}
          />
        );
      }}
    />
  );
}
