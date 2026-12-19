// SPDX-License-Identifier: AGPL-3.0-or-later
import { useCallback, useMemo, useRef, useState } from "react";
import { type LayoutChangeEvent, Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import type { GraphNodeRef } from "../shared/graph";
import type { WorkspaceData } from "./data";
import { ChangeDetail, type Selection, SpecDetail } from "./detail";
import { type DetailApi, DetailContext, type OutlineItem, OutlineList } from "./detail-context";
import type { Styles, Theme } from "./styles";

/** The outline moves into its own column once there is room for it. */
const SIDE_OUTLINE_MIN = 1200;
const SIDE_OUTLINE_WIDTH = 240;

interface Props {
  selection: Selection;
  source: boolean;
  onToggleSource: () => void;
  /** Null when the list stays visible next to the detail. */
  onBack: (() => void) | null;
  onOpen: (selection: Selection) => void;
  onOpenInGraph?: (target: GraphNodeRef) => void;
  onOpenAgent?: (agentId: string) => void;
  workspaces: readonly WorkspaceData[];
  theme: Theme;
  styles: Styles;
}

const byKey = new Intl.Collator(undefined, { numeric: true });

/** Render with a `key` derived from the selection so per-item state resets. */
export function DetailPane({ selection, source, onToggleSource, onBack, onOpen, onOpenInGraph, onOpenAgent, workspaces, theme, styles }: Props) {
  const { width: windowWidth } = useWindowDimensions();
  const [containerWidth, setContainerWidth] = useState<number | null>(null);
  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const next = Math.round(event.nativeEvent.layout.width);
    if (next > 0) {
      setContainerWidth((prev) => (prev === next ? prev : next));
    }
  }, []);
  const sideOutline = (containerWidth ?? windowWidth) >= SIDE_OUTLINE_MIN;

  const boxRef = useRef<View>(null);
  const scrollRef = useRef<ScrollView>(null);
  const scrollY = useRef(0);
  const nodes = useRef(new Map<string, View>());
  const latest = useRef({ onOpen, onOpenInGraph, onOpenAgent, workspaces });
  latest.current = { onOpen, onOpenInGraph, onOpenAgent, workspaces };

  const [blocks, setBlocks] = useState<Record<string, readonly OutlineItem[]>>({});
  const [outlineOpen, setOutlineOpen] = useState(false);

  const setOutline = useCallback((key: string, items: readonly OutlineItem[]) => {
    setBlocks((prev) => {
      if (items.length === 0) {
        if (!(key in prev)) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      }
      return { ...prev, [key]: items };
    });
  }, []);

  const api = useMemo<DetailApi>(
    () => ({
      register: (id, node) => {
        if (node) nodes.current.set(id, node);
        else nodes.current.delete(id);
      },
      scrollTo: (id) => {
        const node = nodes.current.get(id);
        const box = boxRef.current;
        const scroller = scrollRef.current;
        if (!node || !box || !scroller) return;
        // Page coordinates work on native and web; add the current offset to get a content position.
        box.measure((_x, _y, _w, _h, _px, boxY) => {
          node.measure((_a, _b, _c, _d, _pageX, nodeY) => {
            scroller.scrollTo({ y: Math.max(0, scrollY.current + (nodeY - boxY) - 8), animated: true });
          });
        });
      },
      setOutline,
      open: (next) => latest.current.onOpen(next),
      openInGraph: (target) => latest.current.onOpenInGraph?.(target),
      openAgent: (agentId) => latest.current.onOpenAgent?.(agentId),
      workspace: (cwd) => latest.current.workspaces.find((w) => w.cwd === cwd),
    }),
    [setOutline],
  );

  const outline = useMemo(
    () =>
      Object.keys(blocks)
        .sort(byKey.compare)
        .flatMap((key) => blocks[key]),
    [blocks],
  );
  const jump = (id: string) => {
    api.scrollTo(id);
    setOutlineOpen(false);
  };

  return (
    <DetailContext.Provider value={api}>
      <View style={{ flex: 1, flexDirection: "row" }} onLayout={handleLayout}>
        <View ref={boxRef} collapsable={false} style={{ flex: 1 }}>
          <ScrollView
            ref={scrollRef}
            style={{ flex: 1 }}
            contentContainerStyle={styles.content}
            scrollEventThrottle={16}
            onScroll={(e) => {
              scrollY.current = e.nativeEvent.contentOffset.y;
            }}
          >
            <View style={[styles.row, { flexWrap: "wrap" }]}>
              {onBack ? (
                <Pressable accessibilityRole="button" onPress={onBack} style={styles.chip(false)}>
                  <Text style={styles.chipText(false)}>‹ Back</Text>
                </Pressable>
              ) : null}
              <Pressable accessibilityRole="button" onPress={onToggleSource} style={styles.chip(source)}>
                <Text style={styles.chipText(source)}>Source</Text>
              </Pressable>
              {onOpenInGraph ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Explore in Graph"
                  onPress={() =>
                    onOpenInGraph(
                      selection.kind === "spec"
                        ? { kind: "spec", id: selection.id }
                        : { kind: "change", id: selection.id, archived: selection.archived },
                    )
                  }
                  style={styles.chip(false)}
                >
                  <Text style={styles.chipText(false)}>Graph</Text>
                </Pressable>
              ) : null}
              {!sideOutline && outline.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: outlineOpen }}
                  onPress={() => setOutlineOpen(!outlineOpen)}
                  style={styles.chip(outlineOpen)}
                >
                  <Text style={styles.chipText(outlineOpen)}>On this page {outlineOpen ? "▴" : "▾"}</Text>
                </Pressable>
              ) : null}
            </View>
            {!sideOutline && outlineOpen ? (
              <View style={styles.card}>
                <OutlineList items={outline} onJump={jump} theme={theme} styles={styles} />
              </View>
            ) : null}
            {selection.kind === "spec" ? (
              <SpecDetail selection={selection} source={source} theme={theme} styles={styles} />
            ) : (
              <ChangeDetail selection={selection} source={source} theme={theme} styles={styles} />
            )}
          </ScrollView>
        </View>
        {sideOutline && outline.length > 0 ? (
          <View style={[{ width: SIDE_OUTLINE_WIDTH }, styles.dividerLeft]}>
            <ScrollView contentContainerStyle={styles.content}>
              <Text style={styles.muted}>ON THIS PAGE</Text>
              <OutlineList items={outline} onJump={jump} theme={theme} styles={styles} />
            </ScrollView>
          </View>
        ) : null}
      </View>
    </DetailContext.Provider>
  );
}
