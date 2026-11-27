// SPDX-License-Identifier: AGPL-3.0-or-later
import { Markdown } from "@getpaseo/plugin/client/ui";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { DeltaOp, Requirement, Scenario, SpecDoc } from "../shared/model";
import { Anchor, useDetail } from "./detail-context";
import { deltaColor, stepColor, type Styles, type Theme } from "./styles";

interface Ctx {
  theme: Theme;
  styles: Styles;
}

export function DeltaBadge({ op, theme }: { op: DeltaOp; theme: Theme }) {
  const color = deltaColor(theme, op);
  return (
    <View style={{ borderColor: color, borderWidth: 1, borderRadius: 4, paddingHorizontal: 6 }}>
      <Text style={{ color, fontSize: 11, fontWeight: "600" }}>{op}</Text>
    </View>
  );
}

/** Renders the normative sentence with MUST / SHALL (and NOT) emphasized. */
function Statement({ text, theme, styles }: Ctx & { text: string }) {
  const parts = text.split(/\b(MUST NOT|SHALL NOT|MUST|SHALL)\b/);
  return (
    <Text style={styles.text}>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <Text key={i} style={{ color: theme.colors.statusDanger, fontWeight: "700" }}>
            {part}
          </Text>
        ) : (
          part
        ),
      )}
    </Text>
  );
}

function ScenarioBlock({ scenario, open, onToggle, theme, styles }: Ctx & {
  scenario: Scenario;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <View style={{ gap: 4 }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={onToggle} style={styles.row}>
        <Text style={styles.muted}>{open ? "▾" : "▸"}</Text>
        <Text style={[styles.text, { fontWeight: "600", flexShrink: 1 }]}>Scenario: {scenario.name}</Text>
      </Pressable>
      {open ? (
        <View style={{ paddingLeft: 16, gap: 2 }}>
          {scenario.steps.map((step, i) => (
            <Text key={i} style={styles.text}>
              <Text style={{ color: stepColor(theme, step.keyword), fontWeight: "700" }}>{step.keyword} </Text>
              {step.text}
            </Text>
          ))}
          {scenario.rest ? <Markdown>{scenario.rest}</Markdown> : null}
        </View>
      ) : null}
    </View>
  );
}

function RequirementCard({ id, req, open, onToggle, scenarioOpen, onToggleScenario, theme, styles }: Ctx & {
  id: string;
  req: Requirement;
  open: boolean;
  onToggle: () => void;
  scenarioOpen: (index: number) => boolean;
  onToggleScenario: (index: number) => void;
}) {
  return (
    <Anchor id={id}>
      <View style={styles.card}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          onPress={onToggle}
          style={[styles.row, { flexWrap: "wrap" }]}
        >
          <Text style={styles.muted}>{open ? "▾" : "▸"}</Text>
          {req.op ? <DeltaBadge op={req.op} theme={theme} /> : null}
          <Text style={[styles.heading, { flexShrink: 1 }]}>{req.name}</Text>
          {!open && req.scenarios.length > 0 ? (
            <Text style={styles.muted}>
              {req.scenarios.length} scenario{req.scenarios.length === 1 ? "" : "s"}
            </Text>
          ) : null}
        </Pressable>
        {open ? (
          <View style={{ gap: 8 }}>
            {req.statement ? <Statement text={req.statement} theme={theme} styles={styles} /> : null}
            {req.body ? <Markdown>{req.body}</Markdown> : null}
            {req.scenarios.map((s, i) => (
              <ScenarioBlock
                key={i}
                scenario={s}
                open={scenarioOpen(i)}
                onToggle={() => onToggleScenario(i)}
                theme={theme}
                styles={styles}
              />
            ))}
          </View>
        ) : null}
      </View>
    </Anchor>
  );
}

interface BodyProps extends Ctx {
  doc: SpecDoc;
  /** Shows the raw Markdown instead (review fallback). */
  source: boolean;
  /** Unique within the page; prefixes anchor ids and orders the outline block. */
  anchorKey: string;
  /** Outline entry for the block itself, e.g. the capability of a delta spec. */
  outlineTitle?: { id: string; label: string };
}

/** Structured spec view. Requirements start open, scenarios closed. */
export function SpecBody({ doc, source, theme, styles, anchorKey, outlineTitle }: BodyProps) {
  const detail = useDetail();
  const setOutline = detail?.setOutline;
  const [reqClosed, setReqClosed] = useState<Record<number, boolean>>({});
  const [scenarioOpen, setScenarioOpen] = useState<Record<string, boolean>>({});

  const structured = !source && doc.requirements.length > 0;
  const titleId = outlineTitle?.id;
  const titleLabel = outlineTitle?.label;
  useEffect(() => {
    if (!setOutline) return;
    if (!structured) {
      setOutline(anchorKey, titleId && titleLabel ? [{ id: titleId, label: titleLabel, level: 0 }] : []);
      return () => setOutline(anchorKey, []);
    }
    setOutline(anchorKey, [
      ...(titleId && titleLabel ? [{ id: titleId, label: titleLabel, level: 0 as const }] : []),
      ...doc.requirements.map((r, i) => ({ id: `${anchorKey}-${i}`, label: r.name, level: 1 as const, op: r.op })),
    ]);
    return () => setOutline(anchorKey, []);
  }, [setOutline, structured, doc, anchorKey, titleId, titleLabel]);

  if (!structured) {
    return (
      <View style={{ gap: 8 }}>
        {doc.warnings.map((w, i) => (
          <Text key={i} style={styles.warning}>{w}</Text>
        ))}
        <Markdown>{doc.raw}</Markdown>
      </View>
    );
  }

  const scenarioKey = (r: number, s: number) => `${r}.${s}`;
  const expandAll = () => {
    setReqClosed({});
    const next: Record<string, boolean> = {};
    doc.requirements.forEach((r, ri) => r.scenarios.forEach((_s, si) => (next[scenarioKey(ri, si)] = true)));
    setScenarioOpen(next);
  };
  const collapseAll = () => {
    const next: Record<number, boolean> = {};
    doc.requirements.forEach((_r, i) => (next[i] = true));
    setReqClosed(next);
    setScenarioOpen({});
  };

  return (
    <View style={{ gap: 12 }}>
      <View style={[styles.row, { flexWrap: "wrap" }]}>
        <Pressable accessibilityRole="button" onPress={expandAll} style={styles.chip(false)}>
          <Text style={styles.chipText(false)}>Expand all</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={collapseAll} style={styles.chip(false)}>
          <Text style={styles.chipText(false)}>Collapse all</Text>
        </Pressable>
        <Text style={styles.muted}>
          {doc.requirements.length} requirement{doc.requirements.length === 1 ? "" : "s"}
        </Text>
      </View>
      {doc.warnings.length > 0 ? (
        <View style={styles.card}>
          {doc.warnings.map((w, i) => (
            <Text key={i} style={styles.warning}>{w}</Text>
          ))}
        </View>
      ) : null}
      {doc.preamble ? <Markdown>{doc.preamble}</Markdown> : null}
      {doc.purpose ? (
        <View style={{ gap: 4 }}>
          <Text style={styles.heading}>Purpose</Text>
          <Markdown>{doc.purpose}</Markdown>
        </View>
      ) : null}
      {doc.requirements.map((req, i) => (
        <RequirementCard
          key={i}
          id={`${anchorKey}-${i}`}
          req={req}
          open={!reqClosed[i]}
          onToggle={() => setReqClosed({ ...reqClosed, [i]: !reqClosed[i] })}
          scenarioOpen={(s) => !!scenarioOpen[scenarioKey(i, s)]}
          onToggleScenario={(s) =>
            setScenarioOpen({ ...scenarioOpen, [scenarioKey(i, s)]: !scenarioOpen[scenarioKey(i, s)] })
          }
          theme={theme}
          styles={styles}
        />
      ))}
      {doc.deltaNotes.map((note, i) => (
        <View key={`n${i}`} style={styles.card}>
          <DeltaBadge op={note.op} theme={theme} />
          <Markdown>{note.body}</Markdown>
        </View>
      ))}
      {doc.otherSections.map((section, i) => (
        <View key={`o${i}`} style={{ gap: 4 }}>
          <Text style={styles.heading}>{section.heading}</Text>
          <Markdown>{section.body}</Markdown>
        </View>
      ))}
    </View>
  );
}
