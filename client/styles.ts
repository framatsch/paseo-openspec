// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PluginTheme } from "@getpaseo/plugin";
import type { DeltaOp, ScenarioStep } from "../shared/model";

export type Theme = PluginTheme;

export function makeStyles(theme: Theme, compact: boolean) {
  const c = theme.colors;
  const pad = compact ? 12 : 16;
  return {
    root: { flex: 1, backgroundColor: c.surface0 },
    content: { padding: pad, gap: 12 },
    row: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8 },
    title: { color: c.foreground, fontSize: compact ? 17 : 19, fontWeight: "600" as const },
    heading: { color: c.foreground, fontSize: 15, fontWeight: "600" as const },
    text: { color: c.foreground, fontSize: 14, lineHeight: 20 },
    muted: { color: c.foregroundMuted, fontSize: 13 },
    danger: { color: c.statusDanger, fontSize: 13 },
    warning: { color: c.statusWarning, fontSize: 13 },
    card: {
      backgroundColor: c.surface1,
      borderColor: c.border,
      borderWidth: 1,
      borderRadius: 8,
      padding: pad,
      gap: 8,
    },
    listItem: {
      paddingVertical: 8,
      paddingHorizontal: 4,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
      gap: 2,
    },
    chip: (selected: boolean) => ({
      paddingVertical: 4,
      paddingHorizontal: 10,
      borderRadius: 6,
      backgroundColor: selected ? c.accent : c.surface2,
    }),
    chipText: (selected: boolean) => ({
      color: selected ? c.accentForeground : c.foreground,
      fontSize: 13,
    }),
    divider: { borderColor: c.border, borderWidth: 0, borderRightWidth: 1 },
    dividerLeft: { borderColor: c.border, borderWidth: 0, borderLeftWidth: 1 },
    input: {
      color: c.foreground,
      backgroundColor: c.surface2,
      borderRadius: 8,
      paddingVertical: 8,
      paddingHorizontal: 12,
      fontSize: 14,
    },
    tile: {
      backgroundColor: c.surface1,
      borderColor: c.border,
      borderWidth: 1,
      borderRadius: 10,
      padding: pad,
      minWidth: 120,
      flexGrow: 1,
      gap: 2,
    },
    bigNumber: { color: c.foreground, fontSize: 26, fontWeight: '700' as const },
    selectedRow: { backgroundColor: c.surface2, borderRadius: 6 },
    progressTrack: { height: 4, borderRadius: 2, backgroundColor: c.surface2, flex: 1 },
    progressFill: (ratio: number) => ({
      height: 4,
      borderRadius: 2,
      width: `${Math.round(Math.min(1, Math.max(0, ratio)) * 100)}%` as `${number}%`,
      backgroundColor: ratio >= 1 ? c.statusSuccess : c.accent,
    }),
  };
}

export type Styles = ReturnType<typeof makeStyles>;

export function stepColor(theme: Theme, keyword: ScenarioStep["keyword"]): string {
  switch (keyword) {
    case "GIVEN":
    case "WHEN":
      return theme.colors.accent;
    case "THEN":
      return theme.colors.statusSuccess;
    default:
      return theme.colors.foregroundMuted;
  }
}

export function deltaColor(theme: Theme, op: DeltaOp): string {
  switch (op) {
    case "ADDED":
      return theme.colors.statusSuccess;
    case "MODIFIED":
      return theme.colors.statusWarning;
    case "REMOVED":
      return theme.colors.statusDanger;
    case "RENAMED":
      return theme.colors.accent;
  }
}
