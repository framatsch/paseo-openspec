// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import type { ChangeSummary } from "../shared/model";
import { STATUS_LABEL, Tag, statusColor, statusOf } from "./chips";
import type { WorkspaceData } from "./data";
import type { Selection } from "./detail";
import type { Styles, Theme } from "./styles";

const DAY = 86_400_000;
const MIN_BAR_PERCENT = 1.5;

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

interface Bar {
  ws: WorkspaceData;
  change: ChangeSummary;
  start: number;
  end: number;
}

interface Props {
  entries: readonly WorkspaceData[];
  theme: Theme;
  styles: Styles;
  onSelect: (selection: Selection) => void;
}

export function Timeline({ entries, theme, styles, onSelect }: Props) {
  const [archived, setArchived] = useState(true);
  const now = Date.now();

  const { bars, undated } = useMemo(() => {
    const out: Bar[] = [];
    let missing = 0;
    for (const ws of entries) {
      for (const change of ws.scan.changes) {
        if (change.archived && !archived) continue;
        const start = change.createdAt ? Date.parse(change.createdAt) : NaN;
        const end = change.updatedAt ? Date.parse(change.updatedAt) : NaN;
        if (Number.isNaN(start) || Number.isNaN(end)) {
          missing += 1;
          continue;
        }
        out.push({ ws, change, start: Math.min(start, end), end: Math.max(start, end) });
      }
    }
    // Newest work on top.
    out.sort((a, b) => b.start - a.start || a.change.id.localeCompare(b.change.id));
    return { bars: out, undated: missing };
  }, [entries, archived]);

  const min = bars.length ? Math.min(...bars.map((b) => b.start)) : now;
  const max = bars.length ? Math.max(...bars.map((b) => b.end)) : now;
  const range = Math.max(DAY, max - min);
  const multi = entries.length > 1;

  return (
    <ScrollView contentContainerStyle={[styles.content, { gap: 18 }]}>
      <View style={[styles.row, { flexWrap: "wrap" }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: archived }}
          onPress={() => setArchived(!archived)}
          style={styles.chip(archived)}
        >
          <Text style={styles.chipText(archived)}>Include archived</Text>
        </Pressable>
        <Text style={styles.muted}>
          {bars.length} change{bars.length === 1 ? "" : "s"}
          {bars.length > 0 ? ` · ${day(min)} – ${day(max)}` : ""}
        </Text>
      </View>

      {bars.length === 0 ? (
        <Text style={styles.muted}>
          {undated > 0 ? "No dates available for these changes." : "No changes to show."}
        </Text>
      ) : (
        <View style={{ gap: 10 }}>
          <View style={[styles.row, { justifyContent: "space-between" }]}>
            <Text style={styles.muted}>{day(min)}</Text>
            <Text style={styles.muted}>{day(max)}</Text>
          </View>
          {bars.map(({ ws, change, start, end }) => {
            const status = statusOf(change);
            const color = statusColor(theme, status);
            const left = ((start - min) / range) * 100;
            const width = Math.max(MIN_BAR_PERCENT, ((end - start) / range) * 100);
            const days = Math.max(1, Math.round((end - start) / DAY));
            return (
              <Pressable
                key={`${ws.key}/${change.archived}/${change.id}`}
                accessibilityRole="button"
                accessibilityLabel={`${change.id}, ${STATUS_LABEL[status]}, ${day(start)} to ${day(end)}`}
                onPress={() =>
                  onSelect({ kind: "change", cwd: ws.cwd, id: change.id, archived: change.archived })
                }
                style={{ gap: 4 }}
              >
                <View style={[styles.row, { flexWrap: "wrap" }]}>
                  <Text style={[styles.heading, { color: theme.colors.accent, flexShrink: 1 }]} numberOfLines={1}>
                    {change.id}
                  </Text>
                  <Tag label={STATUS_LABEL[status]} color={color} />
                  {multi ? <Text style={styles.muted}>{ws.label}</Text> : null}
                  <Text style={styles.muted}>
                    {day(start)} → {day(end)} · {days} d
                  </Text>
                </View>
                <View style={{ height: 10, borderRadius: 5, backgroundColor: theme.colors.surface2, overflow: "hidden" }}>
                  <View
                    style={{
                      position: "absolute",
                      top: 0,
                      bottom: 0,
                      left: `${Math.min(left, 100 - MIN_BAR_PERCENT)}%`,
                      width: `${Math.min(width, 100 - left)}%`,
                      borderRadius: 5,
                      backgroundColor: color,
                      opacity: change.archived ? 0.55 : 1,
                    }}
                  />
                </View>
              </Pressable>
            );
          })}
        </View>
      )}

    </ScrollView>
  );
}
