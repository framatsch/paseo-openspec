// SPDX-License-Identifier: AGPL-3.0-or-later
import { Pressable, ScrollView, Text, View } from "react-native";
import { ItemCard, type Item, type ListView, selectionOf } from "./browser";
import { statusOf } from "./chips";
import { findOverlaps } from "../shared/overlaps";
import type { WorkspaceData } from "./data";
import type { Selection } from "./detail";
import type { Styles, Theme } from "./styles";

interface Props {
  entries: readonly WorkspaceData[];
  loading: boolean;
  theme: Theme;
  styles: Styles;
  onSelect: (selection: Selection) => void;
  onOpenView: (view: ListView) => void;
}

const SHOWN = 6;
const SHOWN_OVERLAPS = 8;

function Tile({ value, label, tone, onPress, styles }: {
  value: string;
  label: string;
  tone?: string;
  onPress?: () => void;
  styles: Styles;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} onPress={onPress} style={styles.tile}>
      <Text style={[styles.bigNumber, tone ? { color: tone } : null]}>{value}</Text>
      <Text style={styles.muted}>{label}</Text>
    </Pressable>
  );
}

export function Overview({ entries, loading, theme, styles, onSelect, onOpenView }: Props) {
  if (entries.length === 0) {
    return (
      <View style={{ padding: 16 }}>
        <Text style={styles.muted}>
          {loading ? "Scanning workspaces…" : "No workspace with an openspec/ directory matches the filters."}
        </Text>
      </View>
    );
  }

  const specs: Item[] = [];
  const active: Item[] = [];
  let done = 0;
  let total = 0;
  for (const ws of entries) {
    for (const spec of ws.scan.specs) specs.push({ kind: "spec", ws, spec });
    for (const change of ws.scan.changes) {
      if (change.archived) continue;
      active.push({ kind: "change", ws, change });
      done += change.tasks?.done ?? 0;
      total += change.tasks?.total ?? 0;
    }
  }
  const overlaps = entries.flatMap((ws) => findOverlaps(ws.scan.changes).map((overlap) => ({ ws, ...overlap })));
  const warnings = specs.filter((i) => i.kind === "spec" && i.spec.warningCount > 0);
  const multi = entries.length > 1;
  // Work in progress first, finished changes last.
  const rank = (i: Item) => (i.kind === "change" ? ["progress", "draft", "complete"].indexOf(statusOf(i.change)) : 0);
  const topChanges = [...active].sort((a, b) => rank(a) - rank(b)).slice(0, SHOWN);

  const list = (title: string, items: Item[], view: ListView, more: number) =>
    items.length === 0 ? null : (
      <View style={{ gap: 8 }}>
        <View style={[styles.row, { justifyContent: "space-between" }]}>
          <Text style={styles.heading}>{title}</Text>
          <Pressable accessibilityRole="button" onPress={() => onOpenView(view)}>
            <Text style={styles.muted}>{more > 0 ? `All (${more + items.length}) ›` : "All ›"}</Text>
          </Pressable>
        </View>
        {items.map((item) => (
          <ItemCard
            key={item.kind === "spec" ? `${item.ws.key}/${item.spec.id}` : `${item.ws.key}/${item.change.id}`}
            item={item}
            selected={false}
            showWorkspace={multi}
            theme={theme}
            styles={styles}
            onPress={() => onSelect(selectionOf(item))}
          />
        ))}
      </View>
    );

  const overlapList =
    overlaps.length === 0 ? null : (
      <View style={{ gap: 8 }}>
        <Text style={styles.heading}>Overlapping changes</Text>
        <Text style={styles.muted}>Specs that two or more open changes modify, a likely source of merge conflicts.</Text>
        {overlaps.slice(0, SHOWN_OVERLAPS).map(({ ws, spec, changes }) => {
          const known = ws.scan.specs.some((s) => s.id === spec);
          return (
            <View key={`${ws.key}/${spec}`} style={styles.card}>
              <View style={[styles.row, { flexWrap: "wrap" }]}>
                <Pressable
                  accessibilityRole="button"
                  disabled={!known}
                  onPress={() => onSelect({ kind: "spec", cwd: ws.cwd, id: spec })}
                >
                  <Text style={[styles.heading, { color: theme.colors.statusWarning }]}>{spec}</Text>
                </Pressable>
                <Text style={styles.muted}>{known ? "" : "new · "}{changes.length} open changes</Text>
                {multi ? <Text style={styles.muted}>{ws.label}</Text> : null}
              </View>
              <View style={[styles.row, { flexWrap: "wrap" }]}>
                {changes.map((id) => (
                  <Pressable
                    key={id}
                    accessibilityRole="button"
                    onPress={() => onSelect({ kind: "change", cwd: ws.cwd, id, archived: false })}
                    style={styles.chip(false)}
                  >
                    <Text style={styles.chipText(false)}>{id}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          );
        })}
        {overlaps.length > SHOWN_OVERLAPS ? <Text style={styles.muted}>+{overlaps.length - SHOWN_OVERLAPS} more</Text> : null}
      </View>
    );

  return (
    <ScrollView contentContainerStyle={[styles.content, { gap: 20 }]}>
      <View style={[styles.row, { flexWrap: "wrap", alignItems: "stretch" }]}>
        <Tile value={String(specs.length)} label="Specs" onPress={() => onOpenView("specs")} styles={styles} />
        <Tile value={String(active.length)} label="Active changes" onPress={() => onOpenView("changes")} styles={styles} />
        <Tile value={total > 0 ? `${Math.round((done / total) * 100)}%` : "–"} label={`Tasks ${done}/${total}`} onPress={() => onOpenView("changes")} styles={styles} />
        <Tile
          value={String(warnings.length)}
          label="Specs with warnings"
          tone={warnings.length > 0 ? theme.colors.statusWarning : undefined}
          onPress={() => onOpenView("specs")}
          styles={styles}
        />
      </View>
      {overlapList}
      {list("Active changes", topChanges, "changes", Math.max(0, active.length - topChanges.length))}
      {list("Specs with warnings", warnings.slice(0, SHOWN), "specs", Math.max(0, warnings.length - SHOWN))}
    </ScrollView>
  );
}
