// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import {
  type ActivityGranularity,
  type SpecHistory,
  type SpecHistoryEntry,
  buildActivityBuckets,
  chooseGranularity,
} from "../shared/history";
import type { ChangeSummary } from "../shared/model";
import { DeltaBadges, STATUS_LABEL, Tag, statusColor, statusOf } from "./chips";
import type { Styles, Theme } from "./styles";

interface SpecHistoryStripProps {
  history: SpecHistory;
  theme: Theme;
  styles: Styles;
  onOpenChange: (id: string, archived: boolean) => void;
  onFocusChange?: (id: string, archived: boolean) => void;
}

function MilestoneCard({
  entry,
  theme,
  styles,
  onOpenChange,
  onFocusChange,
}: {
  entry: SpecHistoryEntry;
  theme: Theme;
  styles: Styles;
  onOpenChange: (id: string, archived: boolean) => void;
  onFocusChange?: (id: string, archived: boolean) => void;
}) {
  const isArchived = entry.change.archived;
  const status = statusOf(entry.change);
  const dotColor = isArchived ? theme.colors.foregroundMuted : statusColor(theme, status);
  const borderColor = isArchived ? theme.colors.border : theme.colors.accent;
  const primaryPress = () => {
    if (onFocusChange) onFocusChange(entry.change.id, isArchived);
    else onOpenChange(entry.change.id, isArchived);
  };

  return (
    <View style={{ width: 172, marginRight: 10 }}>
      <View style={{ height: 18, alignItems: "center", justifyContent: "center" }}>
        <View
          style={{
            width: 10,
            height: 10,
            borderRadius: 5,
            backgroundColor: isArchived ? theme.colors.surface0 : dotColor,
            borderWidth: 2,
            borderColor: dotColor,
          }}
        />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${isArchived ? "Archived" : "Active"} change ${entry.change.id}`}
        onPress={primaryPress}
        style={[
          styles.card,
          {
            padding: 10,
            gap: 6,
            borderColor,
            opacity: isArchived ? 0.9 : 1,
          },
        ]}
      >
        <View style={[styles.row, { justifyContent: "space-between", gap: 4 }]}>
          <Text style={[styles.muted, { fontSize: 11, color: isArchived ? theme.colors.foregroundMuted : dotColor }]}>
            {isArchived ? (entry.date ?? "undated") : STATUS_LABEL[status]}
          </Text>
          {!isArchived ? <Tag label="Active" color={theme.colors.accent} /> : null}
        </View>
        <Text style={[styles.heading, { fontSize: 13, color: theme.colors.accent }]} numberOfLines={1}>
          {entry.change.id}
        </Text>
        {entry.delta ? (
          <DeltaBadges
            added={entry.delta.added}
            modified={entry.delta.modified}
            removed={entry.delta.removed}
            renamed={entry.delta.renamed}
            theme={theme}
          />
        ) : (
          <Tag label="touched" color={theme.colors.foregroundMuted} />
        )}
        {onFocusChange ? (
          <Pressable
            accessibilityRole="link"
            onPress={() => onOpenChange(entry.change.id, isArchived)}
            style={{ alignSelf: "flex-start", paddingTop: 2 }}
          >
            <Text style={[styles.muted, { fontSize: 12 }]}>Open ›</Text>
          </Pressable>
        ) : null}
      </Pressable>
    </View>
  );
}

/** Horizontal chronological change strip for a single spec (archived oldest->newest, then active). */
export function SpecHistoryStrip({
  history,
  theme,
  styles,
  onOpenChange,
  onFocusChange,
}: SpecHistoryStripProps) {
  if (history.total === 0) return null;

  const chronological = [...history.archived].reverse();
  const items = [...chronological, ...history.active];
  const span =
    history.firstDate && history.lastDate
      ? history.firstDate === history.lastDate
        ? history.firstDate
        : `${history.firstDate} → ${history.lastDate}`
      : null;

  return (
    <View style={[styles.card, { gap: 10 }]}>
      <View style={[styles.row, { justifyContent: "space-between", flexWrap: "wrap" }]}>
        <Text style={styles.heading}>Change history</Text>
        <Text style={styles.muted}>
          {history.active.length} open · {history.archived.length} archived
          {span ? ` · ${span}` : ""}
        </Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator>
        <View style={{ position: "relative", flexDirection: "row", alignItems: "stretch", paddingVertical: 2 }}>
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: 24,
              right: 24,
              top: 10,
              height: 2,
              backgroundColor: theme.colors.border,
            }}
          />
          {items.map((entry) => (
            <MilestoneCard
              key={`${entry.change.archived ? "a" : "o"}:${entry.change.id}`}
              entry={entry}
              theme={theme}
              styles={styles}
              onOpenChange={onOpenChange}
              onFocusChange={onFocusChange}
            />
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

interface ActivityChartProps {
  changes: readonly ChangeSummary[];
  theme: Theme;
  styles: Styles;
  onSelectChange: (id: string) => void;
}

const MAX_BAR_HEIGHT = 72;

/** Weekly or monthly archive throughput bar chart with clickable period drill-down. */
export function ActivityChart({ changes, theme, styles, onSelectChange }: ActivityChartProps) {
  const autoGranularity = useMemo(() => chooseGranularity(changes), [changes]);
  const [userGranularity, setUserGranularity] = useState<ActivityGranularity | null>(null);
  const granularity = userGranularity ?? autoGranularity;
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const histogram = useMemo(() => buildActivityBuckets(changes, granularity, 16), [changes, granularity]);
  if (histogram.totalDated === 0) return null;

  const activeBucket = histogram.buckets.find((b) => b.key === selectedKey && b.count > 0) ?? null;

  return (
    <View style={[styles.card, { gap: 12 }]}>
      <View style={[styles.row, { justifyContent: "space-between", flexWrap: "wrap" }]}>
        <View style={{ gap: 2 }}>
          <Text style={styles.heading}>Archive activity</Text>
          <Text style={styles.muted}>
            {histogram.totalDated} dated archived change{histogram.totalDated === 1 ? "" : "s"}
            {histogram.undatedCount > 0 ? ` · ${histogram.undatedCount} undated` : ""}
          </Text>
        </View>
        <View style={[styles.row, { gap: 6 }]}>
          {(["week", "month"] as const).map((mode) => {
            const active = granularity === mode;
            return (
              <Pressable
                key={mode}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  setUserGranularity(mode);
                  setSelectedKey(null);
                }}
                style={styles.chip(active)}
              >
                <Text style={styles.chipText(active)}>{mode === "week" ? "Week" : "Month"}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator>
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 6, paddingTop: 4, paddingBottom: 2 }}>
          {histogram.buckets.map((bucket) => {
            const selected = activeBucket?.key === bucket.key;
            const height =
              bucket.count === 0
                ? 3
                : Math.max(6, Math.round((bucket.count / Math.max(1, histogram.maxCount)) * MAX_BAR_HEIGHT));
            return (
              <Pressable
                key={bucket.key}
                accessibilityRole="button"
                accessibilityLabel={`${bucket.periodLabel}: ${bucket.count} archived changes`}
                accessibilityState={{ selected }}
                disabled={bucket.count === 0}
                onPress={() => setSelectedKey((prev) => (prev === bucket.key ? null : bucket.key))}
                style={{ width: 46, alignItems: "center", gap: 4 }}
              >
                <Text
                  style={[
                    styles.muted,
                    {
                      fontSize: 11,
                      fontWeight: selected ? "700" : "500",
                      color:
                        bucket.count === 0
                          ? theme.colors.foregroundMuted
                          : selected
                            ? theme.colors.accent
                            : theme.colors.foreground,
                    },
                  ]}
                >
                  {bucket.count}
                </Text>
                <View style={{ height: MAX_BAR_HEIGHT, justifyContent: "flex-end", alignItems: "center" }}>
                  <View
                    style={{
                      width: 22,
                      height,
                      borderRadius: 4,
                      backgroundColor: selected ? theme.colors.accent : theme.colors.foregroundMuted,
                      opacity: bucket.count === 0 ? 0.16 : selected ? 1 : 0.65,
                    }}
                  />
                </View>
                <Text style={[styles.muted, { fontSize: 10 }]} numberOfLines={1}>
                  {bucket.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      {histogram.truncatedCount > 0 ? (
        <Text style={[styles.muted, { fontSize: 12 }]}>
          Showing last {histogram.buckets.length} {granularity === "week" ? "weeks" : "months"}
          {granularity === "week" ? " — switch to Month for full range" : ""}
        </Text>
      ) : null}

      {activeBucket ? (
        <View style={{ borderTopWidth: 1, borderTopColor: theme.colors.border, paddingTop: 10, gap: 8 }}>
          <View style={[styles.row, { justifyContent: "space-between", flexWrap: "wrap" }]}>
            <Text style={[styles.heading, { fontSize: 13 }]}>
              {activeBucket.periodLabel} · {activeBucket.count} change{activeBucket.count === 1 ? "" : "s"}
            </Text>
            <Pressable accessibilityRole="button" onPress={() => setSelectedKey(null)} style={styles.chip(false)}>
              <Text style={styles.chipText(false)}>Clear</Text>
            </Pressable>
          </View>
          {activeBucket.changes.map((c) => (
            <Pressable
              key={c.id}
              accessibilityRole="button"
              onPress={() => onSelectChange(c.id)}
              style={[
                styles.card,
                {
                  padding: 10,
                  gap: 4,
                  backgroundColor: theme.colors.surface0,
                },
              ]}
            >
              <View style={[styles.row, { justifyContent: "space-between", flexWrap: "wrap" }]}>
                <Text style={[styles.heading, { fontSize: 13, color: theme.colors.accent, flexShrink: 1 }]} numberOfLines={1}>
                  {c.id}
                </Text>
                {c.archivedOn ? <Text style={styles.muted}>{c.archivedOn}</Text> : null}
              </View>
              {c.summary ? (
                <Text style={styles.muted} numberOfLines={2}>
                  {c.summary}
                </Text>
              ) : null}
              {c.capabilities.length > 0 ? (
                <Text style={[styles.muted, { fontSize: 12 }]}>
                  Specs: {c.capabilities.join(", ")}
                </Text>
              ) : null}
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}
