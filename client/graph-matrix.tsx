// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import type { ClusterSpecNode, GraphEdge, GraphNodeRef, ImpactViewData } from "../shared/graph";
import type { ChangeSummary } from "../shared/model";
import { DeltaBadges, Tag, statusColor, statusOf } from "./chips";
import type { Selection } from "./detail";
import type { Styles, Theme } from "./styles";

interface Props {
  impact: ImpactViewData;
  conflictsOnly: boolean;
  compact: boolean;
  cwd: string;
  theme: Theme;
  styles: Styles;
  onFocus: (ref: GraphNodeRef) => void;
  onSelect: (selection: Selection) => void;
}

function edgeSummary(edge: GraphEdge): string {
  const parts: string[] = [];
  if (edge.isNewSpec) parts.push("NEW");
  if (edge.added > 0) parts.push(`+${edge.added}`);
  if (edge.modified > 0) parts.push(`~${edge.modified}`);
  if (edge.removed > 0) parts.push(`-${edge.removed}`);
  if (edge.renamed > 0) parts.push(`↻${edge.renamed}`);
  return parts.length > 0 ? parts.join(" ") : "•";
}

export function ImpactMatrix({ impact, conflictsOnly, compact, cwd, theme, styles, onFocus, onSelect }: Props) {
  const [selectedCell, setSelectedCell] = useState<{ changeId: string; specId: string } | null>(null);

  const clusters = useMemo(
    () => (conflictsOnly ? impact.clusters.filter((c) => c.hasConflict) : impact.clusters),
    [impact.clusters, conflictsOnly],
  );

  const { rows, cols, edgeMap, specMap } = useMemo(() => {
    const outRows: ChangeSummary[] = [];
    const outCols: ClusterSpecNode[] = [];
    const seenCols = new Set<string>();
    const edges = new Map<string, GraphEdge>();
    const specs = new Map<string, ClusterSpecNode>();

    for (const cluster of clusters) {
      for (const c of cluster.changes) outRows.push(c);
      for (const s of cluster.specs) {
        specs.set(s.id, s);
        if (!seenCols.has(s.id)) {
          seenCols.add(s.id);
          outCols.push(s);
        }
      }
      for (const e of cluster.edges) {
        edges.set(`${e.changeId}::${e.specId}`, e);
      }
    }
    return { rows: outRows, cols: outCols, edgeMap: edges, specMap: specs };
  }, [clusters]);

  if (clusters.length === 0) {
    return (
      <View style={{ padding: 16 }}>
        <Text style={styles.muted}>
          {conflictsOnly ? "No conflicting active changes." : "No active changes modify specs yet."}
        </Text>
      </View>
    );
  }

  const labelWidth = compact ? 140 : 196;
  const colWidth = compact ? 92 : 112;
  const inspectedEdge = selectedCell
    ? (edgeMap.get(`${selectedCell.changeId}::${selectedCell.specId}`) ?? null)
    : null;
  const inspectedSpec = inspectedEdge ? (specMap.get(inspectedEdge.specId) ?? null) : null;

  return (
    <ScrollView contentContainerStyle={[styles.content, { gap: 14 }]}>
      <Text style={styles.muted}>
        Tap a row or column header to inspect that node in Focus mode; tap any delta cell to inspect its requirements.
      </Text>

      <ScrollView horizontal showsHorizontalScrollIndicator>
        <View
          style={{
            borderWidth: 1,
            borderColor: theme.colors.border,
            borderRadius: 8,
            backgroundColor: theme.colors.surface1,
            overflow: "hidden",
          }}
        >
          <View
            style={{
              flexDirection: "row",
              borderBottomWidth: 1,
              borderBottomColor: theme.colors.border,
              backgroundColor: theme.colors.surface2,
            }}
          >
            <View style={{ width: labelWidth, padding: 10, justifyContent: "center" }}>
              <Text style={[styles.muted, { fontSize: 12, fontWeight: "600" }]}>Change \ Spec</Text>
            </View>
            {cols.map((col) => {
              const reqConf = col.conflictingRequirements.length > 0;
              const overlap = col.touchCount >= 2;
              const headerColor = reqConf
                ? theme.colors.statusDanger
                : overlap
                  ? theme.colors.statusWarning
                  : theme.colors.accent;
              return (
                <Pressable
                  key={col.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Focus spec ${col.id}`}
                  onPress={() => onFocus({ kind: "spec", id: col.id })}
                  style={{
                    width: colWidth,
                    padding: 8,
                    borderLeftWidth: 1,
                    borderLeftColor: theme.colors.border,
                    justifyContent: "center",
                    gap: 4,
                  }}
                >
                  <Text style={[styles.heading, { fontSize: 12, color: headerColor }]} numberOfLines={2}>
                    {col.id}
                  </Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
                    {!col.spec ? <Tag label="NEW" color={theme.colors.statusSuccess} /> : null}
                    {overlap ? (
                      <Tag
                        label={reqConf ? `${col.conflictingRequirements.length} req!` : `${col.touchCount}×`}
                        color={reqConf ? theme.colors.statusDanger : theme.colors.statusWarning}
                      />
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
          </View>

          {rows.map((change, rowIdx) => {
            const st = statusOf(change);
            const dotColor = statusColor(theme, st);
            return (
              <View
                key={change.id}
                style={{
                  flexDirection: "row",
                  borderTopWidth: rowIdx === 0 ? 0 : 1,
                  borderTopColor: theme.colors.border,
                }}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Focus change ${change.id}`}
                  onPress={() => onFocus({ kind: "change", id: change.id, archived: false })}
                  style={{
                    width: labelWidth,
                    padding: 10,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dotColor }} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.heading, { fontSize: 12, color: theme.colors.accent }]} numberOfLines={1}>
                      {change.id}
                    </Text>
                    {change.tasks && change.tasks.total > 0 ? (
                      <Text style={[styles.muted, { fontSize: 11 }]}>
                        {change.tasks.done}/{change.tasks.total} tasks
                      </Text>
                    ) : null}
                  </View>
                </Pressable>

                {cols.map((col) => {
                  const edge = edgeMap.get(`${change.id}::${col.id}`);
                  const isSelected = selectedCell?.changeId === change.id && selectedCell?.specId === col.id;
                  if (!edge) {
                    return (
                      <View
                        key={col.id}
                        style={{
                          width: colWidth,
                          borderLeftWidth: 1,
                          borderLeftColor: theme.colors.border,
                          alignItems: "center",
                          justifyContent: "center",
                          padding: 6,
                        }}
                      >
                        <Text style={styles.muted}>·</Text>
                      </View>
                    );
                  }

                  const hasReqConflict = edge.conflictingRequirements.length > 0;
                  const hasSpecOverlap = col.touchCount >= 2;
                  const cellBorder = isSelected
                    ? theme.colors.accent
                    : hasReqConflict
                      ? theme.colors.statusDanger
                      : hasSpecOverlap
                        ? theme.colors.statusWarning
                        : theme.colors.border;
                  const cellText = hasReqConflict
                    ? theme.colors.statusDanger
                    : hasSpecOverlap
                      ? theme.colors.statusWarning
                      : theme.colors.foreground;

                  return (
                    <Pressable
                      key={col.id}
                      accessibilityRole="button"
                      accessibilityLabel={`${change.id} touches ${col.id}`}
                      accessibilityState={{ selected: isSelected }}
                      onPress={() =>
                        setSelectedCell((prev) =>
                          prev?.changeId === change.id && prev.specId === col.id
                            ? null
                            : { changeId: change.id, specId: col.id },
                        )
                      }
                      style={{
                        width: colWidth,
                        borderLeftWidth: 1,
                        borderLeftColor: theme.colors.border,
                        alignItems: "center",
                        justifyContent: "center",
                        padding: 6,
                      }}
                    >
                      <View
                        style={{
                          borderWidth: isSelected ? 2 : 1,
                          borderColor: cellBorder,
                          borderRadius: 6,
                          paddingHorizontal: 6,
                          paddingVertical: 4,
                          backgroundColor: isSelected ? theme.colors.surface2 : theme.colors.surface0,
                        }}
                      >
                        <Text style={{ color: cellText, fontSize: 11, fontWeight: "600" }} numberOfLines={1}>
                          {edgeSummary(edge)}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            );
          })}
        </View>
      </ScrollView>

      {inspectedEdge ? (
        <View
          style={[
            styles.card,
            {
              borderColor:
                inspectedEdge.conflictingRequirements.length > 0
                  ? theme.colors.statusDanger
                  : inspectedSpec && inspectedSpec.touchCount >= 2
                    ? theme.colors.statusWarning
                    : theme.colors.accent,
              gap: 10,
            },
          ]}
        >
          <View style={[styles.row, { justifyContent: "space-between", flexWrap: "wrap" }]}>
            <Text style={styles.heading}>
              {inspectedEdge.changeId} → {inspectedEdge.specId}
            </Text>
            <DeltaBadges
              added={inspectedEdge.added}
              modified={inspectedEdge.modified}
              removed={inspectedEdge.removed}
              renamed={inspectedEdge.renamed}
              isNew={inspectedEdge.isNewSpec}
              theme={theme}
            />
          </View>

          {inspectedEdge.conflictingRequirements.length > 0 ? (
            <View style={{ gap: 4 }}>
              <Text style={[styles.danger, { fontWeight: "600" }]}>
                Requirement collision with other open changes:
              </Text>
              <Text style={styles.danger}>{inspectedEdge.conflictingRequirements.join(", ")}</Text>
            </View>
          ) : null}

          {inspectedEdge.requirements.length > 0 ? (
            <View style={{ gap: 4 }}>
              <Text style={styles.muted}>Touched requirements ({inspectedEdge.requirements.length})</Text>
              <View style={[styles.row, { flexWrap: "wrap", gap: 6 }]}>
                {inspectedEdge.requirements.map((req) => (
                  <Tag
                    key={req}
                    label={req}
                    color={
                      inspectedEdge.conflictingRequirements.includes(req)
                        ? theme.colors.statusDanger
                        : theme.colors.foregroundMuted
                    }
                  />
                ))}
              </View>
            </View>
          ) : null}

          <View style={[styles.row, { flexWrap: "wrap", gap: 8 }]}>
            <Pressable
              accessibilityRole="button"
              onPress={() => onSelect({ kind: "change", cwd, id: inspectedEdge.changeId, archived: false })}
              style={styles.chip(true)}
            >
              <Text style={styles.chipText(true)}>Open Change ›</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => onFocus({ kind: "change", id: inspectedEdge.changeId, archived: false })}
              style={styles.chip(false)}
            >
              <Text style={styles.chipText(false)}>Focus Change</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => onFocus({ kind: "spec", id: inspectedEdge.specId })}
              style={styles.chip(false)}
            >
              <Text style={styles.chipText(false)}>Focus Spec</Text>
            </Pressable>
            {!inspectedEdge.isNewSpec ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => onSelect({ kind: "spec", cwd, id: inspectedEdge.specId })}
                style={styles.chip(false)}
              >
                <Text style={styles.chipText(false)}>Open Spec ›</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}
    </ScrollView>
  );
}
