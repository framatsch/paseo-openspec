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
