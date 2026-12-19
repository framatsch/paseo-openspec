// SPDX-License-Identifier: AGPL-3.0-or-later
import { type ReactNode, createContext, useContext } from "react";
import { Pressable, Text, View } from "react-native";
import type { GraphNodeRef } from "../shared/graph";
import type { DeltaOp } from "../shared/model";
import type { WorkspaceData } from "./data";
import type { Selection } from "./detail";
import { deltaColor, type Styles, type Theme } from "./styles";

export interface OutlineItem {
  id: string;
  label: string;
  /** 0 = capability / section, 1 = requirement. */
  level: 0 | 1;
  op?: DeltaOp | null;
}

export interface DetailApi {
  register(id: string, node: View | null): void;
  scrollTo(id: string): void;
  /** Replaces the outline entries of one block; blocks are ordered by key. */
  setOutline(key: string, items: readonly OutlineItem[]): void;
  /** Opens another spec or change (cross-links). */
  open(selection: Selection): void;
  /** Opens the Graph view focused on a spec or change. */
  openInGraph?(target: GraphNodeRef): void;
  /** Focuses a freshly started agent; absent on hosts without navigation. */
  openAgent?(agentId: string): void;
  workspace(cwd: string): WorkspaceData | undefined;
}

export const DetailContext = createContext<DetailApi | null>(null);
export const useDetail = (): DetailApi | null => useContext(DetailContext);

/** Wraps content that the outline can scroll to. */
export function Anchor({ id, children }: { id: string; children: ReactNode }) {
  const detail = useDetail();
  return (
    <View ref={(node) => detail?.register(id, node)} collapsable={false}>
      {children}
    </View>
  );
}

export function OutlineList({ items, onJump, theme, styles }: {
  items: readonly OutlineItem[];
  onJump: (id: string) => void;
  theme: Theme;
  styles: Styles;
}) {
  return (
    <View style={{ gap: 2 }}>
      {items.map((item) => (
        <Pressable
          key={item.id}
          accessibilityRole="link"
          onPress={() => onJump(item.id)}
          style={{ paddingVertical: 5, paddingLeft: item.level === 1 ? 12 : 0 }}
        >
          <Text
            numberOfLines={2}
            style={[
              item.level === 0 ? styles.heading : styles.muted,
              item.level === 0 ? { color: theme.colors.accent } : null,
            ]}
          >
            {item.op ? <Text style={{ color: deltaColor(theme, item.op), fontWeight: "700" }}>{item.op[0]} </Text> : null}
            {item.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
