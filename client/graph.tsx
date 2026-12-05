// SPDX-License-Identifier: AGPL-3.0-or-later
import { useCallback, useEffect, useMemo, useState } from "react";
import { type LayoutChangeEvent, Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { TextInput } from "@getpaseo/plugin/client/ui";
import {
  type GraphNodeRef,
  type ImpactCluster,
  buildImpactClusters,
  findSpecHotspots,
} from "../shared/graph";
import { DeltaBadges, STATUS_LABEL, Tag, statusColor, statusOf } from "./chips";
import type { WorkspaceData } from "./data";
import type { Selection } from "./detail";
import { FocusGraphView } from "./graph-focus";
import { ImpactMatrix } from "./graph-matrix";
import type { Styles, Theme } from "./styles";

interface Props {
  ws: WorkspaceData;
  focus: GraphNodeRef | null;
  onFocusChange: (next: GraphNodeRef | null) => void;
  onSelect: (selection: Selection) => void;
  theme: Theme;
  styles: Styles;
}

const WIDE_CLUSTER_MIN = 680;
const WIDE_FOCUS_MIN = 760;
const GUTTER_WIDTH = 96;

function sameNode(a: GraphNodeRef, b: GraphNodeRef): boolean {
  if (a.kind !== b.kind || a.id !== b.id) return false;
  if (a.kind === "change" && b.kind === "change") return a.archived === b.archived;
  return true;
}

function ClusterCard({
  cluster,
  wide,
  theme,
  styles,
  onFocus,
}: {
  cluster: ImpactCluster;
  wide: boolean;
  theme: Theme;
  styles: Styles;
  onFocus: (ref: GraphNodeRef) => void;
}) {
  const [hovered, setHovered] = useState<GraphNodeRef | null>(null);
  const [nodeY, setNodeY] = useState<Record<string, number>>({});

  const recordY = useCallback((key: string, event: LayoutChangeEvent) => {
    const cy = Math.round(event.nativeEvent.layout.y + event.nativeEvent.layout.height / 2);
    setNodeY((prev) => (prev[key] === cy ? prev : { ...prev, [key]: cy }));
  }, []);

  const specNodeById = useMemo(() => new Map(cluster.specs.map((s) => [s.id, s])), [cluster.specs]);
  const edgesByChange = useMemo(() => {
    const map = new Map<string, typeof cluster.edges>();
    for (const edge of cluster.edges) {
      const list = map.get(edge.changeId);
      if (list) list.push(edge);
      else map.set(edge.changeId, [edge]);
    }
    return map;
  }, [cluster.edges]);

  const severityLabel =
    cluster.requirementConflictCount > 0
      ? `Requirement conflict (${cluster.requirementConflictCount})`
      : cluster.hasConflict
        ? "Spec overlap"
        : "Independent";
  const severityColor =
    cluster.requirementConflictCount > 0
      ? theme.colors.statusDanger
      : cluster.hasConflict
        ? theme.colors.statusWarning
        : theme.colors.statusSuccess;
  const allReqConflicts = useMemo(() => {
    const list: string[] = [];
    for (const s of cluster.specs) {
      for (const r of s.conflictingRequirements) list.push(`${s.id}: ${r}`);
    }
    return list;
  }, [cluster.specs]);

  const singleChange = cluster.changes.length === 1;
  const hoveredChangeEdges =
    hovered?.kind === "change" ? (edgesByChange.get(hovered.id) ?? null) : null;
  const hoveredSpecById = useMemo(
    () => (hoveredChangeEdges ? new Map(hoveredChangeEdges.map((e) => [e.specId, e])) : null),
    [hoveredChangeEdges],
  );
  const singleChangeEdgeBySpec = useMemo(
    () => (singleChange ? new Map((edgesByChange.get(cluster.changes[0].id) ?? []).map((e) => [e.specId, e])) : null),
    [singleChange, edgesByChange, cluster.changes],
  );

  const connectedToHover = useMemo(() => {
    if (!hovered) return null;
    const set = new Set<string>();
    if (hovered.kind === "change") {
      set.add(`c:${hovered.id}`);
      for (const e of edgesByChange.get(hovered.id) ?? []) set.add(`s:${e.specId}`);
    } else {
      set.add(`s:${hovered.id}`);
      for (const e of cluster.edges) {
        if (e.specId === hovered.id) set.add(`c:${e.changeId}`);
      }
    }
    return set;
  }, [hovered, edgesByChange, cluster.edges]);

  const header = (
    <View style={{ gap: 6 }}>
      <View style={[styles.row, { justifyContent: "space-between", flexWrap: "wrap" }]}>
        <View style={[styles.row, { flexWrap: "wrap", gap: 6 }]}>
          <Tag label={severityLabel} color={severityColor} />
          <Text style={styles.muted}>
            {cluster.changes.length} change{cluster.changes.length === 1 ? "" : "s"} · {cluster.specs.length} spec
            {cluster.specs.length === 1 ? "" : "s"}
          </Text>
        </View>
      </View>
      {allReqConflicts.length > 0 ? (
        <Text style={[styles.danger, { fontSize: 12 }]}>
          Colliding requirements: {allReqConflicts.join(" · ")}
        </Text>
      ) : null}
    </View>
  );

  if (!wide) {
    if (singleChange) {
      const ch = cluster.changes[0];
      const st = statusOf(ch);
      return (
        <View style={[styles.card, { borderColor: theme.colors.border, gap: 10 }]}>
          {header}
          <Pressable
            accessibilityRole="button"
            onPress={() => onFocus({ kind: "change", id: ch.id, archived: false })}
            style={[styles.card, { padding: 10, gap: 6, backgroundColor: theme.colors.surface0 }]}
          >
            <View style={[styles.row, { justifyContent: "space-between", flexWrap: "wrap" }]}>
              <Text style={[styles.heading, { fontSize: 14, color: theme.colors.accent, flexShrink: 1 }]} numberOfLines={1}>
                {ch.id}
              </Text>
              <Tag label={STATUS_LABEL[st]} color={statusColor(theme, st)} />
            </View>
            {ch.tasks && ch.tasks.total > 0 ? (
              <Text style={[styles.muted, { fontSize: 12 }]}>
                Tasks {ch.tasks.done}/{ch.tasks.total}
              </Text>
            ) : null}
          </Pressable>
          <View
            style={{
              marginLeft: 12,
              paddingLeft: 12,
              borderLeftWidth: 2,
              borderLeftColor: theme.colors.border,
              gap: 8,
            }}
          >
            {cluster.specs.map((specNode) => {
              const edge = singleChangeEdgeBySpec?.get(specNode.id);
              return (
                <Pressable
                  key={specNode.id}
                  accessibilityRole="button"
                  onPress={() => onFocus({ kind: "spec", id: specNode.id })}
                  style={[styles.card, { padding: 10, gap: 6, backgroundColor: theme.colors.surface0 }]}
                >
                  <View style={[styles.row, { justifyContent: "space-between", flexWrap: "wrap" }]}>
                    <Text style={[styles.heading, { fontSize: 13, color: theme.colors.accent }]}>{specNode.id}</Text>
                    {specNode.spec ? (
                      <Text style={[styles.muted, { fontSize: 12 }]}>{specNode.spec.requirementCount} req</Text>
                    ) : null}
                  </View>
                  {edge ? (
                    <DeltaBadges
                      added={edge.added}
                      modified={edge.modified}
                      removed={edge.removed}
                      renamed={edge.renamed}
                      isNew={edge.isNewSpec}
                      theme={theme}
                    />
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      );
    }

    return (
      <View
        style={[
          styles.card,
          {
            borderColor:
              cluster.requirementConflictCount > 0
                ? theme.colors.statusDanger
                : cluster.hasConflict
                  ? theme.colors.statusWarning
                  : theme.colors.border,
            gap: 12,
          },
        ]}
      >
        {header}
        <View style={{ gap: 6 }}>
          <Text style={[styles.muted, { fontSize: 12, fontWeight: "600" }]}>Affected specs</Text>
          {cluster.specs.map((specNode) => {
            const hasReqs = specNode.conflictingRequirements.length > 0;
            const overlap = specNode.touchCount >= 2;
            return (
              <Pressable
                key={specNode.id}
                accessibilityRole="button"
                onPress={() => onFocus({ kind: "spec", id: specNode.id })}
                style={[
                  styles.card,
                  {
                    padding: 10,
                    gap: 4,
                    backgroundColor: theme.colors.surface0,
                    borderColor: hasReqs
                      ? theme.colors.statusDanger
                      : overlap
                        ? theme.colors.statusWarning
                        : theme.colors.border,
                  },
                ]}
              >
                <View style={[styles.row, { justifyContent: "space-between", flexWrap: "wrap" }]}>
                  <Text style={[styles.heading, { fontSize: 13, color: theme.colors.accent }]}>{specNode.id}</Text>
                  <View style={[styles.row, { gap: 4 }]}>
                    {!specNode.spec ? <Tag label="NEW" color={theme.colors.statusSuccess} /> : null}
                    {overlap ? (
                      <Tag
                        label={`${specNode.touchCount} open`}
                        color={hasReqs ? theme.colors.statusDanger : theme.colors.statusWarning}
                      />
                    ) : null}
                  </View>
                </View>
                {hasReqs ? (
                  <Text style={[styles.danger, { fontSize: 12 }]}>
                    {specNode.conflictingRequirements.join(", ")}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
        <View style={{ gap: 6 }}>
          <Text style={[styles.muted, { fontSize: 12, fontWeight: "600" }]}>Open changes</Text>
          {cluster.changes.map((ch) => {
            const st = statusOf(ch);
            const edges = edgesByChange.get(ch.id) ?? [];
            return (
              <Pressable
                key={ch.id}
                accessibilityRole="button"
                onPress={() => onFocus({ kind: "change", id: ch.id, archived: false })}
                style={[styles.card, { padding: 10, gap: 6, backgroundColor: theme.colors.surface0 }]}
              >
                <View style={[styles.row, { justifyContent: "space-between", flexWrap: "wrap" }]}>
                  <Text style={[styles.heading, { fontSize: 13, color: theme.colors.accent, flexShrink: 1 }]} numberOfLines={1}>
                    {ch.id}
                  </Text>
                  <Tag label={STATUS_LABEL[st]} color={statusColor(theme, st)} />
                </View>
                <View style={[styles.row, { flexWrap: "wrap", gap: 4 }]}>
                  {edges.map((e) => (
                    <Tag
                      key={e.specId}
                      label={e.specId}
                      color={
                        e.conflictingRequirements.length > 0
                          ? theme.colors.statusDanger
                          : (specNodeById.get(e.specId)?.touchCount ?? 0) >= 2
                            ? theme.colors.statusWarning
                            : theme.colors.foregroundMuted
                      }
                    />
                  ))}
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.card,
        {
          borderColor:
            cluster.requirementConflictCount > 0
              ? theme.colors.statusDanger
              : cluster.hasConflict
                ? theme.colors.statusWarning
                : theme.colors.border,
          gap: 12,
        },
      ]}
    >
      {header}
      <View style={{ flexDirection: "row", alignItems: "stretch" }}>
        <View style={{ flex: 1, gap: 10 }}>
          {cluster.changes.map((ch) => {
            const st = statusOf(ch);
            const active = connectedToHover ? connectedToHover.has(`c:${ch.id}`) : true;
            const isHovered = hovered?.kind === "change" && hovered.id === ch.id;
            return (
              <Pressable
                key={ch.id}
                accessibilityRole="button"
                accessibilityLabel={`Focus change ${ch.id}`}
                onLayout={(e) => recordY(`c:${ch.id}`, e)}
                onHoverIn={() => setHovered({ kind: "change", id: ch.id, archived: false })}
                onHoverOut={() =>
                  setHovered((prev) => (prev?.kind === "change" && prev.id === ch.id ? null : prev))
                }
                onPress={() => onFocus({ kind: "change", id: ch.id, archived: false })}
                style={[
                  styles.card,
                  {
                    padding: 10,
                    gap: 6,
                    backgroundColor: theme.colors.surface0,
                    borderColor: isHovered ? theme.colors.accent : theme.colors.border,
                    opacity: active ? 1 : 0.35,
                  },
                ]}
              >
                <View style={[styles.row, { justifyContent: "space-between", flexWrap: "wrap" }]}>
                  <Text style={[styles.heading, { fontSize: 13, color: theme.colors.accent, flexShrink: 1 }]} numberOfLines={1}>
                    {ch.id}
                  </Text>
                  <Tag label={STATUS_LABEL[st]} color={statusColor(theme, st)} />
                </View>
                {ch.tasks && ch.tasks.total > 0 ? (
                  <View style={styles.row}>
                    <View style={styles.progressTrack}>
                      <View style={styles.progressFill(ch.tasks.done / ch.tasks.total)} />
                    </View>
                    <Text style={[styles.muted, { fontSize: 11 }]}>
                      {ch.tasks.done}/{ch.tasks.total}
                    </Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>

        <View pointerEvents="none" style={{ width: GUTTER_WIDTH, position: "relative" }}>
          {cluster.changes.map((ch, idx) => {
            const yStart = nodeY[`c:${ch.id}`];
            if (yStart === undefined) return null;
            const edges = edgesByChange.get(ch.id) ?? [];
            const measured = edges
              .map((edge) => ({ edge, yEnd: nodeY[`s:${edge.specId}`] }))
              .filter((x): x is { edge: typeof cluster.edges[number]; yEnd: number } => x.yEnd !== undefined);
            if (measured.length === 0) return null;

            const n = cluster.changes.length;
            const railX = n === 1 ? GUTTER_WIDTH / 2 : Math.round(16 + (idx / (n - 1)) * (GUTTER_WIDTH - 32));
            const changeIsHovered = hovered?.kind === "change" && hovered.id === ch.id;
            const hoveredSpecTarget =
              hovered?.kind === "spec" ? measured.find((m) => m.edge.specId === hovered.id) ?? null : null;

            const worstColor = measured.some((m) => m.edge.conflictingRequirements.length > 0)
              ? theme.colors.statusDanger
              : measured.some((m) => (specNodeById.get(m.edge.specId)?.touchCount ?? 0) >= 2)
                ? theme.colors.statusWarning
                : theme.colors.border;

            const stubHovered = changeIsHovered || hoveredSpecTarget !== null;
            const stubDimmed = hovered !== null && !stubHovered;
            const stubColor = stubHovered ? theme.colors.accent : worstColor;
            const stubThickness = stubHovered ? 2 : worstColor === theme.colors.border ? 1.5 : 2;

            const allYs = [yStart, ...measured.map((m) => m.yEnd)];
            const minY = Math.min(...allYs);
            const maxY = Math.max(...allYs);

            const activeYs = hoveredSpecTarget ? [yStart, hoveredSpecTarget.yEnd] : allYs;
            const activeMinY = Math.min(...activeYs);
            const activeMaxY = Math.max(...activeYs);

            return (
              <View key={ch.id} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}>
                <View
                  style={{
                    position: "absolute",
                    left: 0,
                    top: yStart - stubThickness / 2,
                    width: railX,
                    height: stubThickness,
                    backgroundColor: stubColor,
                    opacity: stubDimmed ? 0.2 : 0.9,
                  }}
                />
                {maxY > minY ? (
                  <View
                    style={{
                      position: "absolute",
                      left: railX - 1,
                      top: minY,
                      width: 1.5,
                      height: maxY - minY,
                      backgroundColor: stubDimmed ? theme.colors.border : hoveredSpecTarget ? theme.colors.border : stubColor,
                      opacity: hovered ? 0.2 : 0.85,
                    }}
                  />
                ) : null}
                {stubHovered && activeMaxY > activeMinY ? (
                  <View
                    style={{
                      position: "absolute",
                      left: railX - 1,
                      top: activeMinY,
                      width: 2,
                      height: activeMaxY - activeMinY,
                      backgroundColor: theme.colors.accent,
                      opacity: 0.95,
                    }}
                  />
                ) : null}
                {measured.map(({ edge, yEnd }) => {
                  const isEdgeHovered =
                    changeIsHovered || (hovered?.kind === "spec" && hovered.id === edge.specId);
                  const isDimmed = hovered !== null && !isEdgeHovered;
                  const specTouchCount = specNodeById.get(edge.specId)?.touchCount ?? 0;
                  const edgeColor = isEdgeHovered
                    ? theme.colors.accent
                    : edge.conflictingRequirements.length > 0
                      ? theme.colors.statusDanger
                      : specTouchCount >= 2
                        ? theme.colors.statusWarning
                        : theme.colors.border;
                  const thickness = isEdgeHovered || edgeColor !== theme.colors.border ? 2 : 1.5;
                  return (
                    <View key={edge.specId} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}>
                      <View
                        style={{
                          position: "absolute",
                          left: railX,
                          top: yEnd - thickness / 2,
                          width: GUTTER_WIDTH - railX,
                          height: thickness,
                          backgroundColor: edgeColor,
                          opacity: isDimmed ? 0.2 : 0.9,
                        }}
                      />
                      <View
                        style={{
                          position: "absolute",
                          left: GUTTER_WIDTH - 6,
                          top: yEnd - 3,
                          width: 6,
                          height: 6,
                          borderRadius: 3,
                          backgroundColor: edgeColor,
                          opacity: isDimmed ? 0.2 : 1,
                        }}
                      />
                    </View>
                  );
                })}
              </View>
            );
          })}
        </View>

        <View style={{ flex: 1, gap: 10 }}>
          {cluster.specs.map((specNode) => {
            const active = connectedToHover ? connectedToHover.has(`s:${specNode.id}`) : true;
            const isHovered = hovered?.kind === "spec" && hovered.id === specNode.id;
            const hasReqs = specNode.conflictingRequirements.length > 0;
            const overlap = specNode.touchCount >= 2;
            const displayedEdge = singleChangeEdgeBySpec?.get(specNode.id) ?? hoveredSpecById?.get(specNode.id) ?? null;
            return (
              <Pressable
                key={specNode.id}
                accessibilityRole="button"
                accessibilityLabel={`Focus spec ${specNode.id}`}
                onLayout={(e) => recordY(`s:${specNode.id}`, e)}
                onHoverIn={() => setHovered({ kind: "spec", id: specNode.id })}
                onHoverOut={() =>
                  setHovered((prev) => (prev?.kind === "spec" && prev.id === specNode.id ? null : prev))
                }
                onPress={() => onFocus({ kind: "spec", id: specNode.id })}
                style={[
                  styles.card,
                  {
                    padding: 10,
                    gap: 6,
                    backgroundColor: theme.colors.surface0,
                    borderColor: isHovered
                      ? theme.colors.accent
                      : hasReqs
                        ? theme.colors.statusDanger
                        : overlap
                          ? theme.colors.statusWarning
                          : theme.colors.border,
                    opacity: active ? 1 : 0.35,
                  },
                ]}
              >
                <View style={[styles.row, { justifyContent: "space-between", flexWrap: "wrap" }]}>
                  <Text style={[styles.heading, { fontSize: 13, color: theme.colors.accent, flexShrink: 1 }]} numberOfLines={1}>
                    {specNode.id}
                  </Text>
                  <View style={[styles.row, { gap: 4 }]}>
                    {!specNode.spec ? <Tag label="NEW" color={theme.colors.statusSuccess} /> : null}
                    {specNode.spec ? (
                      <Text style={[styles.muted, { fontSize: 11 }]}>{specNode.spec.requirementCount} req</Text>
                    ) : null}
                    {overlap ? (
                      <Tag
                        label={`${specNode.touchCount} open`}
                        color={hasReqs ? theme.colors.statusDanger : theme.colors.statusWarning}
                      />
                    ) : null}
                  </View>
                </View>
                {displayedEdge ? (
                  <DeltaBadges
                    added={displayedEdge.added}
                    modified={displayedEdge.modified}
                    removed={displayedEdge.removed}
                    renamed={displayedEdge.renamed}
                    isNew={displayedEdge.isNewSpec && singleChange}
                    theme={theme}
                  />
                ) : null}
                {hasReqs ? (
                  <Text style={[styles.danger, { fontSize: 11 }]} numberOfLines={2}>
                    {specNode.conflictingRequirements.join(", ")}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

/** Structured Graph workspace tab: Active Impact clusters, Matrix view, and 3-column Focus Explorer. */
export function GraphView({ ws, focus, onFocusChange, onSelect, theme, styles }: Props) {
  const { width: windowWidth } = useWindowDimensions();
  const [panelWidth, setPanelWidth] = useState<number | null>(null);
  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const next = Math.round(event.nativeEvent.layout.width);
    if (next > 0) setPanelWidth((prev) => (prev === next ? prev : next));
  }, []);

  const measuredWidth = panelWidth ?? windowWidth;
  const wideCluster = measuredWidth >= WIDE_CLUSTER_MIN;
  const wideFocus = measuredWidth >= WIDE_FOCUS_MIN;

  const [layoutMode, setLayoutMode] = useState<"lanes" | "matrix">("lanes");
  const [conflictsOnly, setConflictsOnly] = useState(false);
  const [includeArchived, setIncludeArchived] = useState(true);
  const [trail, setTrail] = useState<GraphNodeRef[]>(() => (focus ? [focus] : []));
  const [jumpQuery, setJumpQuery] = useState("");

  useEffect(() => {
    if (!focus) {
      setTrail([]);
      return;
    }
    setTrail((prev) => {
      if (prev.length > 0 && sameNode(prev[prev.length - 1], focus)) return prev;
      const idx = prev.findIndex((item) => sameNode(item, focus));
      if (idx !== -1) return prev.slice(0, idx + 1);
      return [...prev, focus];
    });
  }, [focus]);

  const impact = useMemo(() => buildImpactClusters(ws.scan.changes, ws.scan.specs), [ws.scan]);
  const hotspots = useMemo(() => findSpecHotspots(ws.scan.changes, ws.scan.specs), [ws.scan]);

  const openFocus = useCallback(
    (next: GraphNodeRef) => {
      onFocusChange(next);
    },
    [onFocusChange],
  );

  const navigateBreadcrumb = useCallback(
    (index: number) => {
      const target = trail[index];
      if (!target) return;
      setTrail((prev) => prev.slice(0, index + 1));
      onFocusChange(target);
    },
    [trail, onFocusChange],
  );

  const pickDefaultFocus = useCallback((): GraphNodeRef | null => {
    const firstConflictSpec = impact.clusters.find((c) => c.hasConflict)?.specs.find((s) => s.touchCount >= 2);
    if (firstConflictSpec) return { kind: "spec", id: firstConflictSpec.id };
    if (hotspots.length > 0) return { kind: "spec", id: hotspots[0].specId };
    if (ws.scan.changes.length > 0) {
      const c = ws.scan.changes[0];
      return { kind: "change", id: c.id, archived: c.archived };
    }
    if (ws.scan.specs.length > 0) return { kind: "spec", id: ws.scan.specs[0].id };
    return null;
  }, [impact.clusters, hotspots, ws.scan]);

  const filteredClusters = useMemo(
    () => (conflictsOnly ? impact.clusters.filter((c) => c.hasConflict) : impact.clusters),
    [impact.clusters, conflictsOnly],
  );

  const browseMatches = useMemo(() => {
    const tokens = jumpQuery.toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return null;
    const out: { key: string; label: string; tag: string; color: string; ref: GraphNodeRef }[] = [];
    for (const s of ws.scan.specs) {
      const text = `${s.id} ${s.title ?? ""} ${s.purpose ?? ""}`.toLowerCase();
      if (tokens.every((t) => text.includes(t))) {
        out.push({ key: `s:${s.id}`, label: s.id, tag: "spec", color: theme.colors.accent, ref: { kind: "spec", id: s.id } });
      }
      if (out.length >= 12) return out;
    }
    for (const c of ws.scan.changes) {
      const text = `${c.id} ${c.summary ?? ""} ${c.capabilities.join(" ")}`.toLowerCase();
      if (tokens.every((t) => text.includes(t))) {
        out.push({
          key: `c:${c.archived ? "a" : "o"}:${c.id}`,
          label: c.id,
          tag: c.archived ? "archived" : "change",
          color: c.archived ? theme.colors.foregroundMuted : statusColor(theme, statusOf(c)),
          ref: { kind: "change", id: c.id, archived: c.archived },
        });
      }
      if (out.length >= 12) return out;
    }
    return out;
  }, [jumpQuery, ws.scan, theme]);

  const topBar = (
    <View
      style={[
        styles.row,
        {
          flexWrap: "wrap",
          justifyContent: "space-between",
          paddingHorizontal: 14,
          paddingVertical: 10,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.border,
          gap: 8,
        },
      ]}
    >
      <View style={[styles.row, { flexWrap: "wrap", gap: 6 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: focus === null && layoutMode === "lanes" }}
          onPress={() => {
            setLayoutMode("lanes");
            onFocusChange(null);
          }}
          style={styles.chip(focus === null && layoutMode === "lanes")}
        >
          <Text style={styles.chipText(focus === null && layoutMode === "lanes")}>Impact</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: focus === null && layoutMode === "matrix" }}
          onPress={() => {
            setLayoutMode("matrix");
            onFocusChange(null);
          }}
          style={styles.chip(focus === null && layoutMode === "matrix")}
        >
          <Text style={styles.chipText(focus === null && layoutMode === "matrix")}>Matrix</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: focus !== null }}
          onPress={() => {
            if (!focus) {
              const target = pickDefaultFocus();
              if (target) openFocus(target);
            }
          }}
          style={styles.chip(focus !== null)}
        >
          <Text style={styles.chipText(focus !== null)}>Focus</Text>
        </Pressable>
        {focus === null ? (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: conflictsOnly }}
            onPress={() => setConflictsOnly(!conflictsOnly)}
            style={styles.chip(conflictsOnly)}
          >
            <Text style={styles.chipText(conflictsOnly)}>
              Conflicts{impact.conflictSpecCount > 0 ? ` (${impact.conflictSpecCount})` : ""}
            </Text>
          </Pressable>
        ) : null}
      </View>

      <Text style={styles.muted}>
        {impact.activeChangeCount} active · {impact.touchedSpecCount} specs · {impact.conflictSpecCount} conflict
        {impact.conflictSpecCount === 1 ? "" : "s"}
      </Text>
    </View>
  );

  let main;
  if (focus !== null) {
    main = (
      <FocusGraphView
        ws={ws}
        focus={focus}
        trail={trail}
        includeArchived={includeArchived}
        wide={wideFocus}
        theme={theme}
        styles={styles}
        onFocus={openFocus}
        onNavigateBreadcrumb={navigateBreadcrumb}
        onBackToImpact={() => onFocusChange(null)}
        onToggleArchived={() => setIncludeArchived(!includeArchived)}
        onSelect={onSelect}
      />
    );
  } else if (layoutMode === "matrix") {
    main = (
      <ImpactMatrix
        impact={impact}
        conflictsOnly={conflictsOnly}
        compact={!wideCluster}
        cwd={ws.cwd}
        theme={theme}
        styles={styles}
        onFocus={openFocus}
        onSelect={onSelect}
      />
    );
  } else {
    main = (
      <ScrollView contentContainerStyle={[styles.content, { gap: 16 }]}>
        {filteredClusters.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.muted}>
              {conflictsOnly
                ? "No conflicting active changes."
                : "No active changes modify specs yet. Pick a spec below to explore its coupling and history."}
            </Text>
          </View>
        ) : (
          filteredClusters.map((cluster) => (
            <ClusterCard
              key={cluster.id}
              cluster={cluster}
              wide={wideCluster}
              theme={theme}
              styles={styles}
              onFocus={openFocus}
            />
          ))
        )}

        {!conflictsOnly && impact.changesWithoutDeltas.length > 0 ? (
          <View style={[styles.card, { gap: 8 }]}>
            <Text style={styles.heading}>
              Active drafts without delta specs ({impact.changesWithoutDeltas.length})
            </Text>
            <View style={[styles.row, { flexWrap: "wrap", gap: 6 }]}>
              {impact.changesWithoutDeltas.map((ch) => (
                <Pressable
                  key={ch.id}
                  accessibilityRole="button"
                  onPress={() => openFocus({ kind: "change", id: ch.id, archived: false })}
                  style={styles.chip(false)}
                >
                  <Text style={styles.chipText(false)}>{ch.id}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        <View style={[styles.card, { gap: 10 }]}>
          <View style={{ gap: 2 }}>
            <Text style={styles.heading}>Browse & spec hotspots</Text>
            <Text style={styles.muted}>
              Jump into Focus mode for any spec or archived change to inspect co-changes and history.
            </Text>
          </View>
          <TextInput
            value={jumpQuery}
            onChangeText={setJumpQuery}
            placeholder="Search all specs or changes…"
            placeholderTextColor={theme.colors.foregroundMuted}
            accessibilityLabel="Search all specs or changes"
            style={styles.input}
          />
          {browseMatches ? (
            browseMatches.length === 0 ? (
              <Text style={styles.muted}>No matching specs or changes.</Text>
            ) : (
              <View style={[styles.row, { flexWrap: "wrap", gap: 6 }]}>
                {browseMatches.map((m) => (
                  <Pressable
                    key={m.key}
                    accessibilityRole="button"
                    onPress={() => {
                      openFocus(m.ref);
                      setJumpQuery("");
                    }}
                    style={[styles.chip(false), styles.row, { gap: 6 }]}
                  >
                    <Text style={styles.chipText(false)}>{m.label}</Text>
                    <Tag label={m.tag} color={m.color} />
                  </Pressable>
                ))}
              </View>
            )
          ) : hotspots.length === 0 ? (
            <Text style={styles.muted}>No specs in this workspace.</Text>
          ) : (
            <View style={{ gap: 6 }}>
              {hotspots.slice(0, 8).map((hs) => (
                <Pressable
                  key={hs.specId}
                  accessibilityRole="button"
                  onPress={() => openFocus({ kind: "spec", id: hs.specId })}
                  style={[
                    styles.row,
                    {
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      paddingVertical: 6,
                      borderTopWidth: 1,
                      borderTopColor: theme.colors.border,
                    },
                  ]}
                >
                  <View style={{ flex: 1, minWidth: 140, gap: 2 }}>
                    <Text style={[styles.heading, { fontSize: 13, color: theme.colors.accent }]} numberOfLines={1}>
                      {hs.specId}
                    </Text>
                    {hs.lastArchivedOn ? (
                      <Text style={[styles.muted, { fontSize: 11 }]}>last archived {hs.lastArchivedOn}</Text>
                    ) : null}
                  </View>
                  <View style={[styles.row, { gap: 4 }]}>
                    {hs.openCount > 0 ? <Tag label={`${hs.openCount} open`} color={theme.colors.accent} /> : null}
                    {hs.archivedCount > 0 ? (
                      <Tag label={`${hs.archivedCount} archived`} color={theme.colors.foregroundMuted} />
                    ) : null}
                    {hs.totalCount === 0 ? <Tag label="untouched" color={theme.colors.foregroundMuted} /> : null}
                  </View>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      </ScrollView>
    );
  }

  return (
    <View style={styles.root} onLayout={handleLayout}>
      {topBar}
      <View style={{ flex: 1 }}>{main}</View>
    </View>
  );
}
