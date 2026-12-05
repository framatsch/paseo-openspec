// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { TextInput } from "@getpaseo/plugin/client/ui";
import { type GraphNodeRef, buildFocusGraph } from "../shared/graph";
import { buildSpecHistory } from "../shared/history";
import { DeltaBadges, STATUS_LABEL, Tag, partColor, statusColor, statusOf } from "./chips";
import type { WorkspaceData } from "./data";
import type { Selection } from "./detail";
import { SpecHistoryStrip } from "./history-strip";
import type { Styles, Theme } from "./styles";

interface Props {
  ws: WorkspaceData;
  focus: GraphNodeRef;
  trail: readonly GraphNodeRef[];
  includeArchived: boolean;
  wide: boolean;
  theme: Theme;
  styles: Styles;
  onFocus: (ref: GraphNodeRef) => void;
  onNavigateBreadcrumb: (index: number) => void;
  onBackToImpact: () => void;
  onToggleArchived: () => void;
  onSelect: (selection: Selection) => void;
}

interface SearchHit {
  key: string;
  label: string;
  kindTag: string;
  tagColor: string;
  ref: GraphNodeRef;
}

function ColumnConnector({ symbol, theme }: { symbol: string; theme: Theme }) {
  return (
    <View style={{ width: 32, alignItems: "center", justifyContent: "center" }}>
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          height: 1.5,
          backgroundColor: theme.colors.border,
        }}
      />
      <View
        style={{
          paddingHorizontal: 5,
          paddingVertical: 1,
          borderRadius: 10,
          backgroundColor: theme.colors.surface0,
          borderWidth: 1,
          borderColor: theme.colors.border,
        }}
      >
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>{symbol}</Text>
      </View>
    </View>
  );
}

export function FocusGraphView({
  ws,
  focus,
  trail,
  includeArchived,
  wide,
  theme,
  styles,
  onFocus,
  onNavigateBreadcrumb,
  onBackToImpact,
  onToggleArchived,
  onSelect,
}: Props) {
  const [jumpQuery, setJumpQuery] = useState("");
  const focusGraph = useMemo(
    () => buildFocusGraph(focus, ws.scan.changes, ws.scan.specs, { includeArchived }),
    [focus, ws.scan, includeArchived],
  );
  const specHistory = useMemo(
    () => (focus.kind === "spec" ? buildSpecHistory(focus.id, ws.scan.changes) : null),
    [focus, ws.scan.changes],
  );

  const searchHits = useMemo<SearchHit[]>(() => {
    const tokens = jumpQuery.toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return [];
    const hits: SearchHit[] = [];

    for (const s of ws.scan.specs) {
      const text = `${s.id} ${s.title ?? ""} ${s.purpose ?? ""}`.toLowerCase();
      if (tokens.every((t) => text.includes(t))) {
        hits.push({
          key: `spec:${s.id}`,
          label: s.id,
          kindTag: "spec",
          tagColor: theme.colors.accent,
          ref: { kind: "spec", id: s.id },
        });
      }
      if (hits.length >= 10) return hits;
    }

    for (const c of ws.scan.changes) {
      const text = `${c.id} ${c.summary ?? ""} ${c.capabilities.join(" ")}`.toLowerCase();
      if (tokens.every((t) => text.includes(t))) {
        hits.push({
          key: `change:${c.archived ? "a" : "o"}:${c.id}`,
          label: c.id,
          kindTag: c.archived ? "archived" : "change",
          tagColor: c.archived ? theme.colors.foregroundMuted : statusColor(theme, statusOf(c)),
          ref: { kind: "change", id: c.id, archived: c.archived },
        });
      }
      if (hits.length >= 10) return hits;
    }
    return hits;
  }, [jumpQuery, ws.scan, theme]);

  let body;
  if (focusGraph.kind === "spec") {
    const leftColumn = (
      <View style={{ flex: 1, gap: 8 }}>
        <Text style={styles.heading}>Active changes ({focusGraph.openChanges.length})</Text>
        {focusGraph.openChanges.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.muted}>No active changes modify this spec.</Text>
          </View>
        ) : (
          focusGraph.openChanges.map(({ change, edge }) => {
            const st = statusOf(change);
            const hasReqConflict = edge.conflictingRequirements.length > 0;
            return (
              <Pressable
                key={change.id}
                accessibilityRole="button"
                accessibilityLabel={`Focus change ${change.id}`}
                onPress={() => onFocus({ kind: "change", id: change.id, archived: false })}
                style={[
                  styles.card,
                  {
                    padding: 10,
                    gap: 6,
                    borderColor: hasReqConflict ? theme.colors.statusDanger : theme.colors.border,
                  },
                ]}
              >
                <View style={[styles.row, { justifyContent: "space-between", flexWrap: "wrap" }]}>
                  <Text style={[styles.heading, { fontSize: 13, color: theme.colors.accent, flexShrink: 1 }]} numberOfLines={1}>
                    {change.id}
                  </Text>
                  <Tag label={STATUS_LABEL[st]} color={statusColor(theme, st)} />
                </View>
                <DeltaBadges
                  added={edge.added}
                  modified={edge.modified}
                  removed={edge.removed}
                  renamed={edge.renamed}
                  isNew={edge.isNewSpec}
                  theme={theme}
                />
                {hasReqConflict ? (
                  <Text style={[styles.danger, { fontSize: 12 }]}>
                    Collides on: {edge.conflictingRequirements.join(", ")}
                  </Text>
                ) : null}
                {change.tasks && change.tasks.total > 0 ? (
                  <Text style={[styles.muted, { fontSize: 12 }]}>
                    Tasks {change.tasks.done}/{change.tasks.total}
                  </Text>
                ) : null}
              </Pressable>
            );
          })
        )}
      </View>
    );

    const firstIntroducing = focusGraph.openChanges[0]?.change ?? focusGraph.archivedChanges[0]?.change ?? null;
    const centerColumn = (
      <View style={{ flex: wide ? 1.15 : 1, gap: 8 }}>
        <View style={[styles.card, { borderColor: theme.colors.accent, borderWidth: 2, gap: 10 }]}>
          <View style={[styles.row, { flexWrap: "wrap", gap: 6 }]}>
            <Tag label={focusGraph.spec ? "SPEC" : "NEW SPEC"} color={focusGraph.spec ? theme.colors.accent : theme.colors.statusSuccess} />
            {focusGraph.spec ? (
              <Tag label={`${focusGraph.spec.requirementCount} req`} color={theme.colors.foregroundMuted} />
            ) : null}
            {focusGraph.spec && focusGraph.spec.warningCount > 0 ? (
              <Tag label={`${focusGraph.spec.warningCount} warn`} color={theme.colors.statusWarning} />
            ) : null}
            <Tag label={`${focusGraph.archivedChanges.length} archived`} color={theme.colors.foregroundMuted} />
          </View>

          <View style={{ gap: 2 }}>
            <Text style={[styles.title, { color: theme.colors.accent }]}>
              {focusGraph.spec?.title ?? focusGraph.specId}
            </Text>
            {focusGraph.spec?.title && focusGraph.spec.title !== focusGraph.specId ? (
              <Text style={styles.muted}>{focusGraph.specId}</Text>
            ) : null}
          </View>

          {focusGraph.spec?.purpose ? <Text style={styles.text}>{focusGraph.spec.purpose}</Text> : null}

          {focusGraph.requirementConflicts.length > 0 ? (
            <View
              style={{
                borderWidth: 1,
                borderColor: theme.colors.statusDanger,
                borderRadius: 6,
                padding: 8,
                gap: 4,
              }}
            >
              <Text style={[styles.danger, { fontWeight: "700" }]}>
                Requirement conflicts ({focusGraph.requirementConflicts.length})
              </Text>
              {focusGraph.requirementConflicts.map((rc) => (
                <Text key={rc.requirement} style={[styles.danger, { fontSize: 12 }]}>
                  • {rc.requirement}: {rc.changes.join(", ")}
                </Text>
              ))}
            </View>
          ) : null}

          {focusGraph.spec ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => onSelect({ kind: "spec", cwd: ws.cwd, id: focusGraph.specId })}
              style={[styles.chip(true), { alignSelf: "flex-start" }]}
            >
              <Text style={styles.chipText(true)}>Open Spec ›</Text>
            </Pressable>
          ) : (
            <View style={{ gap: 6 }}>
              <Text style={styles.muted}>New capability — not yet in openspec/specs/.</Text>
              {firstIntroducing ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    onSelect({
                      kind: "change",
                      cwd: ws.cwd,
                      id: firstIntroducing.id,
                      archived: firstIntroducing.archived,
                    })
                  }
                  style={[styles.chip(false), { alignSelf: "flex-start" }]}
                >
                  <Text style={styles.chipText(false)}>Open introducing change ({firstIntroducing.id}) ›</Text>
                </Pressable>
              ) : null}
            </View>
          )}
        </View>
      </View>
    );

    const rightColumn = (
      <View style={{ flex: 1, gap: 8 }}>
        <Text style={styles.heading}>Coupled specs ({focusGraph.coupledSpecs.length})</Text>
        {focusGraph.coupledSpecs.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.muted}>
              {includeArchived
                ? "No other specs are modified alongside this spec."
                : "No co-changed specs in active changes."}
            </Text>
          </View>
        ) : (
          focusGraph.coupledSpecs.map((cs) => (
            <Pressable
              key={cs.specId}
              accessibilityRole="button"
              accessibilityLabel={`Focus coupled spec ${cs.specId}`}
              onPress={() => onFocus({ kind: "spec", id: cs.specId })}
              style={[styles.card, { padding: 10, gap: 6 }]}
            >
              <View style={[styles.row, { justifyContent: "space-between", flexWrap: "wrap" }]}>
                <Text style={[styles.heading, { fontSize: 13, color: theme.colors.accent, flexShrink: 1 }]} numberOfLines={1}>
                  {cs.specId}
                </Text>
                <View style={[styles.row, { gap: 4 }]}>
                  {!cs.spec ? <Tag label="NEW" color={theme.colors.statusSuccess} /> : null}
                  <Tag label={`×${cs.sharedCount} together`} color={theme.colors.foregroundMuted} />
                </View>
              </View>
              <Text style={[styles.muted, { fontSize: 12 }]} numberOfLines={2}>
                {cs.sharedChanges
                  .slice(0, 3)
                  .map((c) => c.id)
                  .join(", ")}
                {cs.sharedChanges.length > 3 ? ` +${cs.sharedChanges.length - 3} more` : ""}
              </Text>
            </Pressable>
          ))
        )}
      </View>
    );

    body = (
      <View style={{ gap: 16 }}>
        <View style={{ flexDirection: wide ? "row" : "column", alignItems: wide ? "stretch" : undefined, gap: wide ? 0 : 14 }}>
          {leftColumn}
          {wide ? <ColumnConnector symbol="→" theme={theme} /> : null}
          {centerColumn}
          {wide ? <ColumnConnector symbol="↔" theme={theme} /> : null}
          {rightColumn}
        </View>
        {specHistory ? (
          <SpecHistoryStrip
            history={specHistory}
            theme={theme}
            styles={styles}
            onOpenChange={(id, archived) => onSelect({ kind: "change", cwd: ws.cwd, id, archived })}
            onFocusChange={(id, archived) => onFocus({ kind: "change", id, archived })}
          />
        ) : null}
      </View>
    );
  } else if (!focusGraph.change) {
    body = (
      <View style={styles.card}>
        <Text style={styles.muted}>Change "{focus.id}" was not found in this workspace.</Text>
        <Pressable accessibilityRole="button" onPress={onBackToImpact} style={[styles.chip(false), { alignSelf: "flex-start" }]}>
          <Text style={styles.chipText(false)}>← Back to Active Impact</Text>
        </Pressable>
      </View>
    );
  } else {
    const target = focusGraph.change;
    const status = statusOf(target);

    const leftColumn = (
      <View style={{ flex: 1, gap: 8 }}>
        <Text style={styles.heading}>Colliding open changes ({focusGraph.collidingChanges.length})</Text>
        {target.archived ? (
          <View style={styles.card}>
            <Text style={styles.muted}>Archived changes are historical snapshots and do not collide with open work.</Text>
          </View>
        ) : focusGraph.collidingChanges.length === 0 ? (
          <View style={[styles.card, { borderColor: theme.colors.statusSuccess }]}>
            <Text style={{ color: theme.colors.statusSuccess, fontWeight: "600", fontSize: 13 }}>
              Isolated — no spec overlaps with other open changes.
            </Text>
          </View>
        ) : (
          focusGraph.collidingChanges.map((col) => {
            const hasReqs = col.sharedRequirements.length > 0;
            const colStatus = statusOf(col.change);
            return (
              <Pressable
                key={col.change.id}
                accessibilityRole="button"
                accessibilityLabel={`Focus colliding change ${col.change.id}`}
                onPress={() => onFocus({ kind: "change", id: col.change.id, archived: false })}
                style={[
                  styles.card,
                  {
                    padding: 10,
                    gap: 6,
                    borderColor: hasReqs ? theme.colors.statusDanger : theme.colors.statusWarning,
                  },
                ]}
              >
                <View style={[styles.row, { justifyContent: "space-between", flexWrap: "wrap" }]}>
                  <Text style={[styles.heading, { fontSize: 13, color: theme.colors.accent, flexShrink: 1 }]} numberOfLines={1}>
                    {col.change.id}
                  </Text>
                  <Tag label={STATUS_LABEL[colStatus]} color={statusColor(theme, colStatus)} />
                </View>
                <View style={[styles.row, { flexWrap: "wrap", gap: 4 }]}>
                  {col.sharedSpecs.map((s) => (
                    <Tag key={s} label={s} color={theme.colors.statusWarning} />
                  ))}
                </View>
                {hasReqs ? (
                  <View style={{ gap: 2 }}>
                    {col.sharedRequirements.slice(0, 3).map((sr) => (
                      <Text key={`${sr.specId}:${sr.requirement}`} style={[styles.danger, { fontSize: 12 }]}>
                        • {sr.specId}: {sr.requirement}
                      </Text>
                    ))}
                    {col.sharedRequirements.length > 3 ? (
                      <Text style={[styles.danger, { fontSize: 12 }]}>
                        +{col.sharedRequirements.length - 3} more requirement collisions
                      </Text>
                    ) : null}
                  </View>
                ) : null}
              </Pressable>
            );
          })
        )}
      </View>
    );

    const centerColumn = (
      <View style={{ flex: wide ? 1.15 : 1, gap: 8 }}>
        <View style={[styles.card, { borderColor: theme.colors.accent, borderWidth: 2, gap: 10 }]}>
          <View style={[styles.row, { flexWrap: "wrap", gap: 6 }]}>
            <Tag label="CHANGE" color={theme.colors.accent} />
            <Tag label={STATUS_LABEL[status]} color={statusColor(theme, status)} />
            {target.archivedOn ? <Text style={styles.muted}>archived {target.archivedOn}</Text> : null}
          </View>

          <Text style={[styles.title, { color: theme.colors.accent }]}>{target.id}</Text>

          {target.summary ? <Text style={styles.text}>{target.summary}</Text> : null}

          {target.tasks && target.tasks.total > 0 ? (
            <View style={{ gap: 4 }}>
              <View style={styles.row}>
                <View style={styles.progressTrack}>
                  <View style={styles.progressFill(target.tasks.done / target.tasks.total)} />
                </View>
                <Text style={styles.muted}>
                  {target.tasks.done}/{target.tasks.total} · {Math.round((target.tasks.done / target.tasks.total) * 100)}%
                </Text>
              </View>
            </View>
          ) : null}

          <View style={[styles.row, { flexWrap: "wrap", gap: 4 }]}>
            {target.parts.map((part) => (
              <Tag key={part} label={part} color={partColor(theme, part)} />
            ))}
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={() =>
              onSelect({ kind: "change", cwd: ws.cwd, id: target.id, archived: target.archived })
            }
            style={[styles.chip(true), { alignSelf: "flex-start" }]}
          >
            <Text style={styles.chipText(true)}>Open Change ›</Text>
          </Pressable>
        </View>
      </View>
    );

    const rightColumn = (
      <View style={{ flex: 1, gap: 8 }}>
        <Text style={styles.heading}>Affected specs ({focusGraph.touchedSpecs.length})</Text>
        {focusGraph.touchedSpecs.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.muted}>This change has no delta specs.</Text>
          </View>
        ) : (
          focusGraph.touchedSpecs.map((ts) => {
            const hasConflict = ts.edge.conflictingRequirements.length > 0;
            const hasOverlap = ts.otherOpenChanges.length > 0;
            return (
              <Pressable
                key={ts.specId}
                accessibilityRole="button"
                accessibilityLabel={`Focus spec ${ts.specId}`}
                onPress={() => onFocus({ kind: "spec", id: ts.specId })}
                style={[
                  styles.card,
                  {
                    padding: 10,
                    gap: 6,
                    borderColor: hasConflict
                      ? theme.colors.statusDanger
                      : hasOverlap
                        ? theme.colors.statusWarning
                        : theme.colors.border,
                  },
                ]}
              >
                <View style={[styles.row, { justifyContent: "space-between", flexWrap: "wrap" }]}>
                  <Text style={[styles.heading, { fontSize: 13, color: theme.colors.accent, flexShrink: 1 }]} numberOfLines={1}>
                    {ts.specId}
                  </Text>
                  {hasOverlap ? (
                    <Tag
                      label={`${ts.otherOpenChanges.length} other open`}
                      color={hasConflict ? theme.colors.statusDanger : theme.colors.statusWarning}
                    />
                  ) : null}
                </View>
                <DeltaBadges
                  added={ts.edge.added}
                  modified={ts.edge.modified}
                  removed={ts.edge.removed}
                  renamed={ts.edge.renamed}
                  isNew={ts.edge.isNewSpec}
                  theme={theme}
                />
                {ts.edge.requirements.length > 0 ? (
                  <Text style={[styles.muted, { fontSize: 12 }]} numberOfLines={2}>
                    {ts.edge.requirements.slice(0, 3).join(" · ")}
                    {ts.edge.requirements.length > 3 ? ` +${ts.edge.requirements.length - 3} more` : ""}
                  </Text>
                ) : null}
              </Pressable>
            );
          })
        )}
      </View>
    );

    body = (
      <View style={{ gap: 16 }}>
        <View style={{ flexDirection: wide ? "row" : "column", alignItems: wide ? "stretch" : undefined, gap: wide ? 0 : 14 }}>
          {leftColumn}
          {wide ? <ColumnConnector symbol="⇄" theme={theme} /> : null}
          {centerColumn}
          {wide ? <ColumnConnector symbol="→" theme={theme} /> : null}
          {rightColumn}
        </View>

        {includeArchived && focusGraph.relatedArchived.length > 0 ? (
          <View style={[styles.card, { gap: 8 }]}>
            <Text style={styles.heading}>Historical precedent ({focusGraph.relatedArchived.length})</Text>
            <Text style={styles.muted}>Archived changes that previously touched the same specs.</Text>
            {focusGraph.relatedArchived.map((rel) => (
              <View
                key={rel.change.id}
                style={[
                  styles.row,
                  {
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    paddingVertical: 6,
                    borderTopWidth: 1,
                    borderTopColor: theme.colors.border,
                  },
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  onPress={() => onFocus({ kind: "change", id: rel.change.id, archived: true })}
                  style={{ flex: 1, minWidth: 160, gap: 2 }}
                >
                  <Text style={[styles.heading, { fontSize: 13, color: theme.colors.accent }]} numberOfLines={1}>
                    {rel.change.id}
                  </Text>
                  <Text style={[styles.muted, { fontSize: 12 }]}>
                    {rel.change.archivedOn ? `${rel.change.archivedOn} · ` : ""}
                    {rel.sharedSpecs.join(", ")}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="link"
                  onPress={() => onSelect({ kind: "change", cwd: ws.cwd, id: rel.change.id, archived: true })}
                  style={styles.chip(false)}
                >
                  <Text style={styles.chipText(false)}>Open ›</Text>
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={[styles.content, { gap: 14 }]}>
      <View style={[styles.row, { flexWrap: "wrap", gap: 6 }]}>
        <Pressable accessibilityRole="button" onPress={onBackToImpact} style={styles.chip(false)}>
          <Text style={styles.chipText(false)}>← Active Impact</Text>
        </Pressable>
        {trail.map((item, idx) => {
          const isCurrent = idx === trail.length - 1;
          return (
            <View key={`${item.kind}:${item.kind === "change" ? item.archived : ""}:${item.id}:${idx}`} style={[styles.row, { gap: 4 }]}>
              <Text style={styles.muted}>›</Text>
              <Pressable
                accessibilityRole="button"
                disabled={isCurrent}
                onPress={() => onNavigateBreadcrumb(idx)}
                style={styles.chip(isCurrent)}
              >
                <Text style={styles.chipText(isCurrent)}>{item.id}</Text>
              </Pressable>
            </View>
          );
        })}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: includeArchived }}
          onPress={onToggleArchived}
          style={styles.chip(includeArchived)}
        >
          <Text style={styles.chipText(includeArchived)}>Include archive</Text>
        </Pressable>
      </View>

      <View style={{ gap: 6 }}>
        <TextInput
          value={jumpQuery}
          onChangeText={setJumpQuery}
          placeholder="Jump to any spec or change…"
          placeholderTextColor={theme.colors.foregroundMuted}
          accessibilityLabel="Jump to any spec or change"
          style={styles.input}
        />
        {searchHits.length > 0 ? (
          <View style={[styles.card, { padding: 8, gap: 4 }]}>
            {searchHits.map((hit) => (
              <Pressable
                key={hit.key}
                accessibilityRole="button"
                onPress={() => {
                  onFocus(hit.ref);
                  setJumpQuery("");
                }}
                style={[styles.row, { justifyContent: "space-between", paddingVertical: 6, paddingHorizontal: 4 }]}
              >
                <Text style={[styles.text, { color: theme.colors.accent, flexShrink: 1 }]} numberOfLines={1}>
                  {hit.label}
                </Text>
                <Tag label={hit.kindTag} color={hit.tagColor} />
              </Pressable>
            ))}
          </View>
        ) : jumpQuery.trim().length > 0 ? (
          <Text style={styles.muted}>No matching specs or changes.</Text>
        ) : null}
      </View>

      {body}
    </ScrollView>
  );
}
