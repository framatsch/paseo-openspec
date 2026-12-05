// SPDX-License-Identifier: AGPL-3.0-or-later
import { Text, View } from "react-native";
import type { ChangeSummary } from "../shared/model";
import type { Theme } from "./styles";

export type Part = ChangeSummary["parts"][number];

export function partColor(theme: Theme, part: Part): string {
  switch (part) {
    case "proposal":
      return theme.colors.accent;
    case "design":
      return theme.colors.statusWarning;
    case "specs":
      return theme.colors.statusSuccess;
    default:
      return theme.colors.foregroundMuted;
  }
}

/** Outlined chip: no alpha tricks, so it works with any theme color format. */
export function Tag({ label, color }: { label: string; color: string }) {
  return (
    <View
      style={{ borderWidth: 1, borderColor: color, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 1 }}
    >
      <Text style={{ color, fontSize: 11, fontWeight: "600" }}>{label}</Text>
    </View>
  );
}

/** Compact operation count badges (+added, ~modified, -removed, ↻renamed, NEW) for a delta edge. */
export function DeltaBadges({ added, modified, removed, renamed, isNew, theme }: {
  added: number;
  modified: number;
  removed: number;
  renamed: number;
  isNew?: boolean;
  theme: Theme;
}) {
  const empty = !isNew && added === 0 && modified === 0 && removed === 0 && renamed === 0;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4 }}>
      {isNew ? <Tag label="NEW" color={theme.colors.statusSuccess} /> : null}
      {added > 0 ? <Tag label={`+${added}`} color={theme.colors.statusSuccess} /> : null}
      {modified > 0 ? <Tag label={`~${modified}`} color={theme.colors.statusWarning} /> : null}
      {removed > 0 ? <Tag label={`-${removed}`} color={theme.colors.statusDanger} /> : null}
      {renamed > 0 ? <Tag label={`↻${renamed}`} color={theme.colors.accent} /> : null}
      {empty ? <Tag label="delta" color={theme.colors.foregroundMuted} /> : null}
    </View>
  );
}

export type Status = "draft" | "progress" | "complete" | "archived";

export const STATUS_ORDER: readonly Status[] = ["progress", "draft", "complete"];
export const STATUS_LABEL: Record<Status, string> = {
  draft: "Draft",
  progress: "In progress",
  complete: "Complete",
  archived: "Archived",
};

export function statusOf(change: ChangeSummary): Status {
  if (change.archived) return "archived";
  const t = change.tasks;
  if (!t || t.total === 0 || t.done === 0) return "draft";
  return t.done >= t.total ? "complete" : "progress";
}

export function statusColor(theme: Theme, status: Status): string {
  switch (status) {
    case "complete":
      return theme.colors.statusSuccess;
    case "progress":
      return theme.colors.accent;
    default:
      return theme.colors.foregroundMuted;
  }
}
