// SPDX-License-Identifier: AGPL-3.0-or-later
import { Pressable, ScrollView, Text, View } from "react-native";
import type { GraphNodeRef } from "../shared/graph";
import { findOverlaps } from "../shared/overlaps";
import { ItemCard, type Item, type ListView, selectionOf } from "./browser";
import { Tag, statusOf } from "./chips";
import type { WorkspaceData } from "./data";
import type { Selection } from "./detail";
import { ActivityChart } from "./history-strip";
import type { Styles, Theme } from "./styles";

interface Props {
  entries: readonly WorkspaceData[];
  loading: boolean;
  theme: Theme;
  styles: Styles;
  onSelect: (selection: Selection) => void;
  onOpenView: (view: ListView) => void;
  onOpenGraph?: (focus?: GraphNodeRef | null) => void;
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

export function Overview({ entries, loading, theme, styles, onSelect, onOpenView, onOpenGraph }: Props) {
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
        <View style={[styles.row, { justifyContent: "space-between", flexWrap: "wrap" }]}>
          <Text style={styles.heading}>Overlapping changes</Text>
          {onOpenGraph ? (
            <Pressable accessibilityRole="button" onPress={() => onOpenGraph(null)}>
              <Text style={styles.muted}>Open in Graph ›</Text>
            </Pressable>
          ) : null}
        </View>
        <Text style={styles.muted}>Specs that two or more open changes modify, a likely source of merge conflicts.</Text>
        {overlaps.slice(0, SHOWN_OVERLAPS).map(({ ws, spec, changes, requirements }) => {
          const known = ws.scan.specs.some((s) => s.id === spec);
          const hasReqConflict = requirements.length > 0;
          return (
            <View
              key={`${ws.key}/${spec}`}
              style={[
                styles.card,
                hasReqConflict ? { borderColor: theme.colors.statusDanger } : null,
              ]}
            >
              <View style={[styles.row, { justifyContent: "space-between", flexWrap: "wrap" }]}>
                <View style={[styles.row, { flexWrap: "wrap" }]}>
                  <Pressable
                    accessibilityRole="button"
                    disabled={!known}
                    onPress={() => onSelect({ kind: "spec", cwd: ws.cwd, id: spec })}
                  >
                    <Text
                      style={[
                        styles.heading,
                        { color: hasReqConflict ? theme.colors.statusDanger : theme.colors.statusWarning },
                      ]}
                    >
                      {spec}
                    </Text>
                  </Pressable>
                  <Text style={styles.muted}>{known ? "" : "new · "}{changes.length} open changes</Text>
                  {hasReqConflict ? (
                    <Tag
                      label={`${requirements.length} req conflict${requirements.length === 1 ? "" : "s"}`}
                      color={theme.colors.statusDanger}
                    />
                  ) : null}
                  {multi ? <Text style={styles.muted}>{ws.label}</Text> : null}
                </View>
                {onOpenGraph ? (
                  <Pressable accessibilityRole="button" onPress={() => onOpenGraph({ kind: "spec", id: spec })}>
                    <Text style={styles.muted}>Graph ›</Text>
                  </Pressable>
                ) : null}
              </View>
              {hasReqConflict ? (
                <Text style={[styles.danger, { fontSize: 12 }]}>
                  Colliding requirements: {requirements.map((r) => `${r.requirement} (${r.changes.join(", ")})`).join(" · ")}
                </Text>
              ) : null}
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

  const allChanges = entries.flatMap((ws) => ws.scan.changes);
  const openArchived = (id: string) => {
    const owner = entries.find((ws) => ws.scan.changes.some((c) => c.archived && c.id === id)) ?? entries[0];
    if (owner) onSelect({ kind: "change", cwd: owner.cwd, id, archived: true });
  };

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
      <ActivityChart changes={allChanges} theme={theme} styles={styles} onSelectChange={openArchived} />
      {list("Specs with warnings", warnings.slice(0, SHOWN), "specs", Math.max(0, warnings.length - SHOWN))}
    </ScrollView>
  );
}
