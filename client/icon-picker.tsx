// SPDX-License-Identifier: AGPL-3.0-or-later
import { Icon } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { ACTION_ICONS } from "../shared/actions";
import type { Theme } from "./styles";

/**
 * Grid of selectable Lucide icons. An icon saved earlier that is not in the curated list stays
 * selectable as the first entry, so nothing is lost.
 */
export function IconPicker({ value, onChange, theme }: {
  value: string;
  onChange: (icon: string) => void;
  theme: Theme;
}) {
  const c = theme.colors;
  const [hovered, setHovered] = useState<string | null>(null);
  const icons: readonly string[] = (ACTION_ICONS as readonly string[]).includes(value) ? ACTION_ICONS : [value, ...ACTION_ICONS];
  return (
    <View style={{ gap: 6, paddingTop: 4 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }} accessibilityRole="radiogroup">
        {icons.map((name) => {
          const selected = name === value;
          const active = selected || hovered === name;
          return (
            <Pressable
              key={name}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={name}
              onPress={() => onChange(name)}
              onHoverIn={() => setHovered(name)}
              onHoverOut={() => setHovered((h) => (h === name ? null : h))}
              style={{
                width: 36,
                height: 36,
                borderRadius: 8,
                borderWidth: selected ? 2 : 1,
                margin: selected ? 0 : 1,
                borderColor: selected ? c.accent : active ? c.foregroundMuted : c.border,
                backgroundColor: selected ? c.surface2 : c.surface1,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name={name} size={17} color={selected ? c.accent : c.foreground} />
            </Pressable>
          );
        })}
      </View>
      <Text style={{ color: c.foregroundMuted, fontSize: 12 }}>{hovered ?? value}</Text>
    </View>
  );
}
