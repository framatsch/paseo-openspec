// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { stepRoom } from "../shared/collide";
import { forceLayout } from "../shared/force";
import { type Graph as GraphData, buildGraph } from "../shared/graph";
import { Tag, statusColor, statusOf } from "./chips";
import type { WorkspaceData } from "./data";
import type { Selection } from "./detail";
import type { Styles, Theme } from "./styles";
import { ZoomCanvas } from "./zoom";

const LABEL_W = 150;
const LABEL_H = 16;
const MARGIN = LABEL_W / 2;
const COLLIDE_PADDING = 24;
const CLICK_AFTER_DRAG_MS = 350;

type NodeRef = { kind: "change"; id: string } | { kind: "spec"; id: string };
const keyOf = (n: NodeRef) => `${n.kind}:${n.id}`;

/** A node placed in content coordinates (centre + box). */
interface Placed {
  ref: NodeRef;
  cx: number;
  cy: number;
  w: number;
  h: number;
  round: number;
  radius: number;
}

interface Placement {
  nodes: Placed[];
  width: number;
  height: number;
}

/** Force layout; node size reflects how connected a node is, so busy specs stand out. */
function place(graph: GraphData): Placement {
  const degree = new Map<string, number>();
  for (const [c, s] of graph.edges) {
    degree.set(`change:${c}`, (degree.get(`change:${c}`) ?? 0) + 1);
    degree.set(`spec:${s}`, (degree.get(`spec:${s}`) ?? 0) + 1);
  }
  const size = (ref: NodeRef) => {
    const d = Math.min(degree.get(keyOf(ref)) ?? 0, 8);
    return ref.kind === "spec" ? 14 + d * 3 : 9 + d * 2;
  };
  const refs: NodeRef[] = [
    ...graph.changes.map((c) => ({ kind: "change", id: c.id }) as NodeRef),
    ...graph.specs.map((s) => ({ kind: "spec", id: s.id }) as NodeRef),
  ];
  const specs = refs.map((ref) => {
    const r = size(ref);
    const w = ref.kind === "spec" ? r * 2 : r * 2.6;
    const h = ref.kind === "spec" ? r * 2 : r * 1.8;
    const round = ref.kind === "spec" ? r : 5;
    // Unified collision radius for box + label, shared between forceLayout and drag avoidance.
    const radius = Math.max(w / 2, h / 2) + LABEL_H;
    return { ref, w, h, round, radius };
  });
  const layout = forceLayout(
    specs.map((s) => ({ id: keyOf(s.ref), radius: s.radius })),
    graph.edges.map(([c, s]) => [`change:${c}`, `spec:${s}`] as const),
    { linkDistance: 60, padding: COLLIDE_PADDING },
  );
  const nodes = specs.map((s) => {
    const p = layout.positions.get(keyOf(s.ref)) ?? { x: 0, y: 0 };
    return {
      ref: s.ref,
      cx: p.x + MARGIN,
      cy: p.y + LABEL_H,
      w: s.w,
      h: s.h,
      round: s.round,
      radius: s.radius,
    };
  });
  return { nodes, width: layout.width + 2 * MARGIN, height: layout.height + 2 * LABEL_H };
}

/** A straight line between two points, drawn as a rotated, absolutely positioned View. */
function Line({ x1, y1, x2, y2, color, width, opacity }: {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  width: number;
  opacity: number;
}) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.hypot(dx, dy);
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        left: (x1 + x2) / 2 - length / 2,
        top: (y1 + y2) / 2 - width / 2,
        width: length,
        height: width,
        backgroundColor: color,
        opacity,
        transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }],
      }}
    />
  );
}

function GraphCard({ ws, theme, styles, onSelect }: {
  ws: WorkspaceData;
  theme: Theme;
  styles: Styles;
  onSelect: (selection: Selection) => void;
}) {
  // Highlighted node: set by hover (web/desktop), long press (touch) or the overlap list.
  const [focus, setFocus] = useState<NodeRef | null>(null);
  const [scale, setScale] = useState(1);
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const graph = useMemo(
    () =>
      buildGraph(ws.scan.changes, ws.scan.specs, { archived: true, untouchedSpecs: true, changesWithoutDeltas: true }),
    [ws.scan],
  );
  const placement = useMemo(() => place(graph), [graph]);
  // Positions the user dragged nodes (or nodes that made room) to; survives data refreshes.
  const [moved, setMoved] = useState<ReadonlyMap<string, { x: number; y: number }>>(new Map());
  const nodes = useMemo(
    () =>
      placement.nodes.map((n) => {
        const p = moved.get(keyOf(n.ref));
        return p ? { ...n, cx: p.x, cy: p.y } : n;
      }),
    [placement, moved],
  );
  const edges = useMemo(() => {
    const at = new Map(nodes.map((n) => [keyOf(n.ref), n]));
    return graph.edges.map(([c, s]) => {
      const a = at.get(`change:${c}`);
      const b = at.get(`spec:${s}`);
      return { c, s, x1: a?.cx ?? 0, y1: a?.cy ?? 0, x2: b?.cx ?? 0, y2: b?.cy ?? 0 };
    });
  }, [graph, nodes]);
  /** Home positions when the current drag started; neighbors gently relax back toward these. */
  const dragStart = useRef<Map<string, { x: number; y: number }> | null>(null);
  /** Latest synchronous node positions across drag frames to prevent stale-closure jitter. */
  const dragPos = useRef<Map<string, { x: number; y: number }> | null>(null);
  /**
   * When the last drag ended. On web the browser still fires a click after the mouse is released
   * on the dragged node; presses right after a drag are ignored. A timestamp instead of a flag, so
   * a platform that sends no click after a drag cannot swallow the next real one.
   */
  const lastDrop = useRef(0);
  const changeById = useMemo(() => new Map(graph.changes.map((c) => [c.id, c])), [graph]);
  const specById = useMemo(() => new Map(graph.specs.map((s) => [s.id, s])), [graph]);

  // Everything connected to the focused node stays highlighted.
  const near = new Set<string>();
  if (focus) {
    near.add(keyOf(focus));
    for (const [c, s] of graph.edges) {
      if (focus.kind === "change" ? focus.id === c : focus.id === s) {
        near.add(keyOf({ kind: "change", id: c }));
        near.add(keyOf({ kind: "spec", id: s }));
      }
    }
  }
  const dim = (ref: NodeRef) => (focus && !near.has(keyOf(ref)) ? 0.25 : 1);
  const accent = theme.colors.accent;

  /** Open the node's detail. A spec that does not exist yet opens the change that introduces it. */
  const open = (ref: NodeRef) => {
    if (ref.kind === "change") {
      onSelect({ kind: "change", cwd: ws.cwd, id: ref.id, archived: changeById.get(ref.id)?.archived ?? false });
      return;
    }
    if (specById.get(ref.id)?.spec) {
      onSelect({ kind: "spec", cwd: ws.cwd, id: ref.id });
      return;
    }
    const candidates = graph.edges.filter(([, s]) => s === ref.id).map(([c]) => changeById.get(c));
    const introducing = candidates.find((c) => c && !c.archived) ?? candidates.find((c) => c);
    if (introducing) onSelect({ kind: "change", cwd: ws.cwd, id: introducing.id, archived: introducing.archived });
  };

  /** Topmost node whose box or label contains the content point. */
  const grab = (x: number, y: number): string | null => {
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i];
      const inBox = Math.abs(x - n.cx) <= n.w / 2 + 4 && Math.abs(y - n.cy) <= n.h / 2 + 4;
      const labelTop = n.cy + n.h / 2;
      const inLabel = Math.abs(x - n.cx) <= LABEL_W / 2 && y >= labelTop && y <= labelTop + LABEL_H + 2;
      if (inBox || inLabel) {
        const snapshot = new Map(nodes.map((m) => [keyOf(m.ref), { x: m.cx, y: m.cy }]));
        dragStart.current = snapshot;
        dragPos.current = new Map(snapshot);
        const key = keyOf(n.ref);
        setDraggingKey(key);
        setFocus(n.ref);
        return key;
      }
    }
    return null;
  };
  const drag = (key: string, dx: number, dy: number) => {
    const home = dragStart.current;
    const cur = dragPos.current;
    const from = home?.get(key);
    if (!home || !cur || !from) return;
    const bodies = placement.nodes.map((n) => {
      const k = keyOf(n.ref);
      const p = k === key ? { x: from.x + dx, y: from.y + dy } : (cur.get(k) ?? home.get(k) ?? { x: n.cx, y: n.cy });
      return { id: k, x: p.x, y: p.y, radius: n.radius };
    });
    const next = stepRoom(bodies, home, key, COLLIDE_PADDING);
    dragPos.current = next;
    setMoved(next);
  };
  const drop = () => {
    dragStart.current = null;
    dragPos.current = null;
    setDraggingKey(null);
    lastDrop.current = Date.now();
  };

  const renderNode = (node: Placed) => {
    const { ref } = node;
    const key = keyOf(ref);
    const isFocus = !!focus && keyOf(focus) === key;
    const isDragged = draggingKey === key;
    const highlighted = isFocus || isDragged;
    const change = ref.kind === "change" ? changeById.get(ref.id) : undefined;
    const spec = ref.kind === "spec" ? specById.get(ref.id) : undefined;
    const warn = (spec?.spec?.warningCount ?? 0) > 0;
    // Changes are filled by status; specs stay neutral discs.
    const fill = change ? statusColor(theme, statusOf(change)) : theme.colors.surface2;
    const border = highlighted ? accent : change ? fill : warn ? theme.colors.statusWarning : theme.colors.foregroundMuted;
    const handlers = {
      onPress: () => {
        if (Date.now() - lastDrop.current > CLICK_AFTER_DRAG_MS) open(ref);
      },
      onHoverIn: () => setFocus(ref),
      onHoverOut: () => setFocus((f) => (f && keyOf(f) === key ? null : f)),
      onLongPress: () => setFocus(isFocus ? null : ref),
    };
    return (
      <View key={key} pointerEvents="box-none" style={{ position: "absolute", left: 0, top: 0, zIndex: isDragged ? 10 : 1 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open ${ref.kind === "change" ? "change" : "spec"} ${ref.id}`}
          {...handlers}
          style={{
            position: "absolute",
            left: node.cx - node.w / 2,
            top: node.cy - node.h / 2,
            width: node.w,
            height: node.h,
            borderRadius: node.round,
            borderWidth: highlighted ? 2 : 1,
            borderStyle: spec && !spec.spec ? "dashed" : "solid",
            borderColor: border,
            backgroundColor: fill,
            opacity: dim(ref) * (change?.archived ? 0.7 : 1),
          }}
        />
        <Pressable
          accessibilityElementsHidden
          importantForAccessibility="no"
          {...handlers}
          style={{
            position: "absolute",
            left: node.cx - LABEL_W / 2,
            top: node.cy + node.h / 2 + 2,
            width: LABEL_W,
            opacity: dim(ref),
          }}
        >
          <Text
            style={{
              fontSize: 11,
              lineHeight: 14,
              textAlign: "center",
              color: highlighted ? theme.colors.foreground : theme.colors.foregroundMuted,
              fontWeight: highlighted ? "600" : "400",
            }}
            numberOfLines={1}
          >
            {ref.id}
          </Text>
        </Pressable>
      </View>
    );
  };

  const orderedNodes = useMemo(() => {
    if (!draggingKey) return nodes;
    const rest: Placed[] = [];
    let dragged: Placed | null = null;
    for (const node of nodes) {
      if (keyOf(node.ref) === draggingKey) dragged = node;
      else rest.push(node);
    }
    return dragged ? [...rest, dragged] : nodes;
  }, [nodes, draggingKey]);

  const legend = (label: string, color: string, round: number, dashed = false) => (
    <View style={styles.row}>
      <View
        style={{
          width: 12,
          height: 12,
          borderRadius: round,
          backgroundColor: color,
          borderWidth: 1,
          borderStyle: dashed ? "dashed" : "solid",
          borderColor: dashed ? theme.colors.foregroundMuted : color,
        }}
      />
      <Text style={styles.muted}>{label}</Text>
    </View>
  );

  return (
    <View style={{ flex: 1, gap: 8 }}>

      {graph.overlaps.length > 0 ? (
        <View style={{ gap: 4 }}>
          <Text style={styles.warning}>Open changes that modify the same spec</Text>
          {graph.overlaps.map((o) => (
            <Pressable
              key={o.spec}
              accessibilityRole="button"
              onPress={() => setFocus({ kind: "spec", id: o.spec })}
              onHoverIn={() => setFocus({ kind: "spec", id: o.spec })}
            >
              <Text style={styles.muted}>
                <Text style={{ color: theme.colors.statusWarning, fontWeight: "600" }}>{o.spec}</Text> ← {o.changes.join(", ")}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {placement.nodes.length === 0 ? (
        <View style={{ flex: 1 }}>
          <Text style={styles.muted}>No specs or changes in this workspace.</Text>
        </View>
      ) : (
        <ZoomCanvas
          contentWidth={placement.width}
          contentHeight={placement.height}
          resetKey={`${graph.changes.length}:${graph.specs.length}:${graph.edges.length}`}
          grab={grab}
          onDrag={drag}
          onDrop={drop}
          theme={theme}
          onScale={setScale}
        >
          {edges.map(({ c, s, x1, y1, x2, y2 }) => {
            const hot = !!focus && (focus.kind === "change" ? focus.id === c : focus.id === s);
            return (
              <Line
                key={`${c}>${s}`}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                color={hot ? accent : theme.colors.foregroundMuted}
                width={hot ? 2.5 : 1.25}
                opacity={focus ? (hot ? 1 : 0.1) : 0.5}
              />
            );
          })}
          {orderedNodes.map(renderNode)}
        </ZoomCanvas>
      )}

      <View style={[styles.row, { flexWrap: "wrap", columnGap: 14 }]}>
        {legend("Spec", theme.colors.surface2, 6)}
        {legend("New capability", theme.colors.surface2, 6, true)}
        {legend("In progress", statusColor(theme, "progress"), 2)}
        {legend("Complete", statusColor(theme, "complete"), 2)}
        {legend("Draft / archived", statusColor(theme, "draft"), 2)}
        {moved.size > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Reset graph node layout"
            onPress={() => setMoved(new Map())}
            style={styles.chip(false)}
          >
            <Text style={styles.chipText(false)}>Reset layout</Text>
          </Pressable>
        ) : null}
      </View>

      {focus ? (
        <View style={[styles.row, { flexWrap: "wrap" }]}>
          <Text style={styles.text}>
            {focus.kind === "change" ? "Change" : "Spec"} <Text style={{ fontWeight: "700" }}>{focus.id}</Text> ·{" "}
            {near.size - 1} connection{near.size - 1 === 1 ? "" : "s"}
          </Text>
          {focus.kind === "spec" && !specById.get(focus.id)?.spec ? (
            <Tag label="new capability" color={theme.colors.statusSuccess} />
          ) : null}
        </View>
      ) : (
        <Text style={styles.muted}>
          {Math.round(scale * 100)} % · Wheel or + / − to zoom, 0 to fit, drag the background to pan, drag a node to move it · Hover (long press on touch)
          highlights connections, click opens. Disc size = number of changes.
        </Text>
      )}
    </View>
  );
}

interface Props {
  entries: readonly WorkspaceData[];
  theme: Theme;
  styles: Styles;
  onSelect: (selection: Selection) => void;
}

export function Graph({ entries, theme, styles, onSelect }: Props) {
  const [picked, setPicked] = useState<string | null>(null);
  const ws = entries.find((e) => e.key === picked) ?? entries[0];
  return (
    <View style={[styles.content, { flex: 1 }]}>
      {entries.length > 1 ? (
        <View style={[styles.row, { flexWrap: "wrap" }]}>
          {entries.map((e) => (
            <Pressable
              key={e.key}
              accessibilityRole="button"
              accessibilityState={{ selected: e.key === ws?.key }}
              onPress={() => setPicked(e.key)}
              style={styles.chip(e.key === ws?.key)}
            >
              <Text style={styles.chipText(e.key === ws?.key)}>{e.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {ws ? (
        <GraphCard key={ws.key} ws={ws} theme={theme} styles={styles} onSelect={onSelect} />
      ) : (
        <Text style={styles.muted}>No workspace matches the filters.</Text>
      )}
    </View>
  );
}
