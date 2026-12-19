// SPDX-License-Identifier: AGPL-3.0-or-later
import { useQuery } from "@tanstack/react-query";
import { useRpc } from "@getpaseo/plugin/client";
import { Icon, Markdown, copyText, useToast } from "@getpaseo/plugin/client/ui";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { buildSpecHistory } from "../shared/history";
import type { Artifact, TaskDoc } from "../shared/model";
import { readChangeRpc, readSpecRpc } from "../shared/rpc";
import { ChangeActions } from "./actions";
import { STATUS_LABEL, Tag, statusColor, statusOf } from "./chips";
import { Anchor, useDetail } from "./detail-context";
import { SpecHistoryStrip } from "./history-strip";
import { SpecBody } from "./spec-body";
import type { Styles, Theme } from "./styles";

export type Selection =
  | { kind: "spec"; cwd: string; id: string }
  | { kind: "change"; cwd: string; id: string; archived: boolean };

interface Props {
  selection: Selection;
  source: boolean;
  theme: Theme;
  styles: Styles;
}

/** Copies `value` to the clipboard; titles cannot be selected in every client (e.g. the browser). */
function CopyButton({ value, label, theme }: { value: string; label: string; theme: Theme }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Copy ${label} ${value}`}
      hitSlop={8}
      onPress={() => {
        copyText(value).then(
          () => setCopied(true),
          (error: unknown) => toast.error(`Could not copy: ${error instanceof Error ? error.message : String(error)}`),
        );
      }}
      style={{ padding: 4, borderRadius: 4 }}
    >
      <Icon
        name={copied ? "Check" : "Copy"}
        size={15}
        color={copied ? theme.colors.statusSuccess : theme.colors.foregroundMuted}
      />
    </Pressable>
  );
}

function TitleWithCopy({ title, value, label, theme, styles }: {
  title: string;
  value: string;
  label: string;
  theme: Theme;
  styles: Styles;
}) {
  return (
    <View style={[styles.row, { gap: 4, alignItems: "center", flexShrink: 1 }]}>
      <Text style={[styles.title, { color: theme.colors.accent, flexShrink: 1 }]}>{title}</Text>
      <CopyButton value={value} label={label} theme={theme} />
    </View>
  );
}

function ErrorText({ error, styles }: { error: unknown; styles: Styles }) {
  return <Text style={styles.danger}>{error instanceof Error ? error.message : String(error)}</Text>;
}

export function SpecDetail({ selection, source, theme, styles }: Props) {
  const detail = useDetail();
  const readSpec = useRpc(readSpecRpc);
  const query = useQuery({
    queryKey: ["openspec", "spec", selection.cwd, selection.id],
    queryFn: () => readSpec({ cwd: selection.cwd, id: selection.id }),
  });
  if (query.isPending) return <Text style={styles.muted}>Loading spec…</Text>;
  if (query.isError) return <ErrorText error={query.error} styles={styles} />;

  const ws = detail?.workspace(selection.cwd);
  const history = ws ? buildSpecHistory(selection.id, ws.scan.changes) : null;
  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 4 }}>
        <TitleWithCopy title={query.data.title ?? selection.id} value={selection.id} label="spec name" theme={theme} styles={styles} />
        <View style={[styles.row, { flexWrap: "wrap" }]}>
          <Text style={styles.muted}>{selection.id}</Text>
          <Tag label={`${query.data.requirements.length} req`} color={theme.colors.foregroundMuted} />
          {history && history.active.length > 0 ? (
            <Tag label={`${history.active.length} open`} color={theme.colors.accent} />
          ) : null}
          {detail?.openInGraph ? (
            <Pressable
              accessibilityRole="link"
              onPress={() => detail.openInGraph?.({ kind: "spec", id: selection.id })}
            >
              <Text style={styles.muted}>Explore in Graph ›</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
      {history && history.total > 0 ? (
        <SpecHistoryStrip
          history={history}
          theme={theme}
          styles={styles}
          onOpenChange={(id, archived) => detail?.open({ kind: "change", cwd: selection.cwd, id, archived })}
        />
      ) : null}
      <SpecBody doc={query.data} source={source} theme={theme} styles={styles} anchorKey="s" />
    </View>
  );
}

function TaskList({ tasks, theme, styles }: { tasks: TaskDoc; theme: Theme; styles: Styles }) {
  return (
    <View style={{ gap: 14 }}>
      <Text style={styles.muted}>
        {tasks.done} of {tasks.total} tasks done
      </Text>
      {tasks.sections.map((section, i) => {
        const done = section.items.filter((item) => item.done).length;
        return (
          <View key={i} style={styles.card}>
            {section.title ? (
              <View style={[styles.row, { justifyContent: "space-between" }]}>
                <Text style={[styles.heading, { flexShrink: 1 }]}>{section.title}</Text>
                {section.items.length > 0 ? (
                  <Text style={styles.muted}>
                    {done}/{section.items.length}
                  </Text>
                ) : null}
              </View>
            ) : null}
            {section.items.length > 0 ? (
              <View style={styles.progressTrack}>
                <View style={styles.progressFill(done / Math.max(1, section.items.length))} />
              </View>
            ) : null}
            {section.items.map((item, j) => (
              <View key={j} style={[styles.row, { alignItems: "flex-start" }]}>
                <Text style={{ color: item.done ? theme.colors.statusSuccess : theme.colors.foregroundMuted }}>
                  {item.done ? "☑" : "☐"}
                </Text>
                <View style={[{ flex: 1, gap: 4 }, item.done ? { opacity: 0.6 } : null]}>
                  <Text style={styles.text}>{item.text}</Text>
                  {item.detail ? <Markdown>{item.detail}</Markdown> : null}
                </View>
              </View>
            ))}
            {section.notes ? <Markdown>{section.notes}</Markdown> : null}
          </View>
        );
      })}
    </View>
  );
}

interface Tab {
  id: string;
  label: string;
  badge?: string;
  artifacts: Artifact[];
}

const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Delta specs share one "Specs" tab; every other artifact keeps its own tab. */
function buildTabs(artifacts: readonly Artifact[]): Tab[] {
  const tabs: Tab[] = [];
  let specs: Tab | null = null;
  for (const a of artifacts) {
    if (a.kind === "delta-spec") {
      if (!specs) {
        specs = { id: "specs", label: "Specs", artifacts: [] };
        tabs.push(specs);
      }
      specs.artifacts.push(a);
      specs.badge = String(specs.artifacts.length);
      continue;
    }
    tabs.push({
      id: a.path,
      label: titleCase(a.path.replace(/\.md$/, "")),
      badge: a.kind === "tasks" ? `${a.tasks.done}/${a.tasks.total}` : undefined,
      artifacts: [a],
    });
  }
  return tabs;
}

function TabBar({ tabs, active, onChange, theme, styles }: {
  tabs: readonly Tab[];
  active: string;
  onChange: (id: string) => void;
  theme: Theme;
  styles: Styles;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }}>
      <View style={[styles.row, { gap: 4, borderBottomWidth: 1, borderBottomColor: theme.colors.border }]}>
        {tabs.map((tab) => {
          const selected = tab.id === active;
          return (
            <Pressable
              key={tab.id}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => onChange(tab.id)}
              style={[
                styles.row,
                {
                  paddingVertical: 8,
                  paddingHorizontal: 10,
                  borderBottomWidth: 2,
                  borderBottomColor: selected ? theme.colors.accent : "transparent",
                },
              ]}
            >
              <Text style={{ color: selected ? theme.colors.foreground : theme.colors.foregroundMuted, fontWeight: selected ? "600" : "400" }}>
                {tab.label}
              </Text>
              {tab.badge ? <Tag label={tab.badge} color={theme.colors.foregroundMuted} /> : null}
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

function TabBody({ tab, selection, source, theme, styles }: { tab: Tab } & Props) {
  const detail = useDetail();
  const known = new Set(detail?.workspace(selection.cwd)?.scan.specs.map((s) => s.id));
  return (
    <View style={{ gap: 24 }}>
      {tab.artifacts.map((artifact, i) => {
        switch (artifact.kind) {
          case "delta-spec":
            return (
              <View key={artifact.path} style={{ gap: 10 }}>
                <Anchor id={`d${i}`}>
                  <View style={[styles.row, { justifyContent: "space-between", flexWrap: "wrap" }]}>
                    <TitleWithCopy title={artifact.capability} value={artifact.capability} label="spec name" theme={theme} styles={styles} />
                    {known.has(artifact.capability) ? (
                      <Pressable
                        accessibilityRole="link"
                        onPress={() => detail?.open({ kind: "spec", cwd: selection.cwd, id: artifact.capability })}
                      >
                        <Text style={styles.muted}>Open spec ›</Text>
                      </Pressable>
                    ) : (
                      <Tag label="new capability" color={theme.colors.statusSuccess} />
                    )}
                  </View>
                </Anchor>
                <SpecBody
                  doc={artifact.spec}
                  source={source}
                  theme={theme}
                  styles={styles}
                  anchorKey={`d${i}`}
                  outlineTitle={{ id: `d${i}`, label: artifact.capability }}
                />
              </View>
            );
          case "tasks":
            return source ? (
              <Markdown key={artifact.path}>{artifact.tasks.raw}</Markdown>
            ) : (
              <TaskList key={artifact.path} tasks={artifact.tasks} theme={theme} styles={styles} />
            );
          case "markdown":
            return <Markdown key={artifact.path}>{artifact.raw}</Markdown>;
          case "data":
            return <Markdown key={artifact.path}>{"```" + artifact.language + "\n" + artifact.raw + "\n```"}</Markdown>;
        }
      })}
    </View>
  );
}

export function ChangeDetail({ selection, source, theme, styles }: Props) {
  const detail = useDetail();
  const readChange = useRpc(readChangeRpc);
  const archived = selection.kind === "change" && selection.archived;
  const [active, setActive] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ["openspec", "change", selection.cwd, selection.id, archived],
    queryFn: () => readChange({ cwd: selection.cwd, id: selection.id, archived }),
  });
  if (query.isPending) return <Text style={styles.muted}>Loading change…</Text>;
  if (query.isError) return <ErrorText error={query.error} styles={styles} />;

  const tabs = buildTabs(query.data.artifacts);
  const current = tabs.find((t) => t.id === active) ?? tabs[0];
  const summary = detail?.workspace(selection.cwd)?.scan.changes.find((c) => c.id === selection.id && c.archived === archived);
  const status = summary ? statusOf(summary) : null;
  const tasks = summary?.tasks;
  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 6, zIndex: 2 }}>
        <TitleWithCopy title={selection.id} value={selection.id} label="change name" theme={theme} styles={styles} />
        <View style={[styles.row, { flexWrap: "wrap" }]}>
          {status ? <Tag label={STATUS_LABEL[status]} color={statusColor(theme, status)} /> : null}
          {summary?.archivedOn ? <Text style={styles.muted}>archived {summary.archivedOn}</Text> : null}
          {summary ? (
            <Text style={styles.muted}>
              {summary.deltaCount} delta{summary.deltaCount === 1 ? "" : "s"}
            </Text>
          ) : null}
        </View>
        {tasks && tasks.total > 0 ? (
          <View style={styles.row}>
            <View style={styles.progressTrack}>
              <View style={styles.progressFill(tasks.done / tasks.total)} />
            </View>
            <Text style={styles.muted}>
              {tasks.done}/{tasks.total} · {Math.round((tasks.done / tasks.total) * 100)}%
            </Text>
          </View>
        ) : null}
        <ChangeActions
          target={{ id: selection.id, archived, cwd: selection.cwd, tasks }}
          onOpenAgent={detail?.openAgent}
          theme={theme}
          styles={styles}
        />
      </View>
      {tabs.length > 0 && current ? (
        <>
          <TabBar tabs={tabs} active={current.id} onChange={setActive} theme={theme} styles={styles} />
          <TabBody key={current.id} tab={current} selection={selection} source={source} theme={theme} styles={styles} />
        </>
      ) : (
        <Text style={styles.muted}>This change has no readable artifacts.</Text>
      )}
    </View>
  );
}
