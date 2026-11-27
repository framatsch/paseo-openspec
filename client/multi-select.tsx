// SPDX-License-Identifier: AGPL-3.0-or-later
import { Pressable, ScrollView, Text, View } from "react-native";
import type { Styles } from "./styles";

export interface Option {
  key: string;
  title: string;
}

interface Props {
  label: string;
  options: readonly Option[];
  selected: readonly string[];
  onChange: (selected: string[]) => void;
  /** Closes the floating list. */
  onClose?: () => void;
  open: boolean;
  onToggleOpen: () => void;
  styles: Styles;
}

/** Trigger chip; the list itself is rendered by `MultiSelectList` so it can span the full width. */
export function MultiSelectTrigger({ label, options, selected, open, onToggleOpen, styles }: Props) {
  const count = selected.filter((k) => options.some((o) => o.key === k)).length;
  const active = count > 0;
  const summary =
    count === 0 ? "all" : count === 1 ? (options.find((o) => o.key === selected[0])?.title ?? "1") : `${count}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label} filter`}
      accessibilityState={{ expanded: open, selected: active }}
      onPress={onToggleOpen}
      style={styles.chip(active)}
    >
      <Text style={styles.chipText(active)} numberOfLines={1}>
        {label}: {summary} {open ? "▴" : "▾"}
      </Text>
    </Pressable>
  );
}

export function MultiSelectList({ label, options, selected, onChange, onClose, styles }: Omit<Props, "open" | "onToggleOpen">) {
  const toggle = (key: string) =>
    onChange(selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key]);
  return (
    <View style={styles.card}>
      <View style={[styles.row, { justifyContent: "space-between" }]}>
        <Text style={styles.heading}>{label}</Text>
        <View style={styles.row}>
          <Pressable accessibilityRole="button" onPress={() => onChange([])}>
            <Text style={styles.muted}>Clear</Text>
          </Pressable>
          {onClose ? (
            <Pressable accessibilityRole="button" onPress={onClose} style={styles.chip(true)}>
              <Text style={styles.chipText(true)}>Done</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
      {options.length === 0 ? <Text style={styles.muted}>Nothing to choose.</Text> : null}
      <ScrollView style={{ maxHeight: 240 }} nestedScrollEnabled>
        {options.map((option) => {
          const checked = selected.includes(option.key);
          return (
            <Pressable
              key={option.key}
              accessibilityRole="checkbox"
              accessibilityState={{ checked }}
              onPress={() => toggle(option.key)}
              style={[styles.row, styles.listItem]}
            >
              <Text style={styles.text}>{checked ? "☑" : "☐"}</Text>
              <Text style={[styles.text, { flexShrink: 1 }]}>{option.title}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
