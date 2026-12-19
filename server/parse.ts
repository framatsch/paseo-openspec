// SPDX-License-Identifier: AGPL-3.0-or-later
import type {
  DeltaOp,
  Requirement,
  Scenario,
  ScenarioStep,
  SpecDoc,
  TaskDoc,
} from "../shared/model";

/**
 * Line-based parser for OpenSpec Markdown.
 *
 * Design rule: every input line ends up in exactly one bucket (title, purpose, preamble,
 * requirement, scenario, delta note, other section). Nothing is dropped, because the viewer
 * exists to review specs before implementation. `checkCoverage` verifies this in tests.
 */

interface Line {
  text: string;
  /** True when the line is inside a fenced code block (headings there are not structure). */
  fenced: boolean;
}

function toLines(raw: string): Line[] {
  let fence: string | null = null;
  return raw.replace(/\r\n/g, "\n").split("\n").map((text) => {
    const marker = /^\s*(```+|~~~+)/.exec(text)?.[1] ?? null;
    if (fence) {
      const line = { text, fenced: true };
      if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = null;
      return line;
    }
    if (marker) {
      fence = marker;
      return { text, fenced: true };
    }
    return { text, fenced: false };
  });
}

function heading(line: Line, level: number): string | null {
  if (line.fenced) return null;
  const match = new RegExp(`^#{${level}}\\s+(.*?)\\s*#*\\s*$`).exec(line.text);
  return match ? match[1] : null;
}

const join = (lines: Line[]) => lines.map((l) => l.text).join("\n").trim();

const DELTA_RE = /^(ADDED|MODIFIED|REMOVED|RENAMED)\s+Requirements$/i;
const REQ_HEADING_RE = /^(?:Requirement(?:\s+\d+)?:\s*|\d+(?:\.\d+)*[.)]\s+)(.+)$/i;
const STEP_RE = /^\s*[-*]\s+\*\*(GIVEN|WHEN|THEN|AND|BUT)\*\*:?\s*(.*)$/i;

function parseScenario(name: string, lines: Line[]): Scenario {
  const steps: ScenarioStep[] = [];
  const rest: Line[] = [];
  for (const line of lines) {
    const match = line.fenced ? null : STEP_RE.exec(line.text);
    if (match) steps.push({ keyword: match[1].toUpperCase() as ScenarioStep["keyword"], text: match[2] });
    else rest.push(line);
  }
  return { name, steps, rest: join(rest), raw: join(lines) };
}

function parseRequirement(name: string, op: DeltaOp | null, lines: Line[]): Requirement {
  const scenarios: Scenario[] = [];
  const head: Line[] = [];
  let current: { name: string; lines: Line[] } | null = null;
  for (const line of lines) {
    const scenarioName = heading(line, 4);
    const match = scenarioName ? /^Scenario:\s*(.*)$/i.exec(scenarioName) : null;
    if (match) {
      if (current) scenarios.push(parseScenario(current.name, current.lines));
      current = { name: match[1], lines: [] };
    } else if (current) current.lines.push(line);
    else head.push(line);
  }
  if (current) scenarios.push(parseScenario(current.name, current.lines));

  const text = join(head);
  const split = text.search(/\n\s*\n/);
  return {
    name,
    op,
    statement: split === -1 ? text : text.slice(0, split).trim(),
    body: split === -1 ? "" : text.slice(split).trim(),
    scenarios,
  };
}

type Section =
  | { kind: "purpose"; lines: Line[] }
  | { kind: "requirements"; op: DeltaOp | null; lines: Line[] }
  | { kind: "other"; heading: string; lines: Line[] };

export function parseSpec(raw: string): SpecDoc {
  const lines = toLines(raw);
  const warnings: string[] = [];
  let title: string | null = null;
  const preamble: Line[] = [];
  const sections: Section[] = [];

  for (const line of lines) {
    const h1 = heading(line, 1);
    if (h1 !== null && title === null && sections.length === 0) {
      title = h1;
      continue;
    }
    const h2 = heading(line, 2);
    if (h2 !== null) {
      const delta = DELTA_RE.exec(h2);
      if (/^Purpose$/i.test(h2)) sections.push({ kind: "purpose", lines: [] });
      else if (/^Requirements$/i.test(h2)) sections.push({ kind: "requirements", op: null, lines: [] });
      else if (delta) sections.push({ kind: "requirements", op: delta[1].toUpperCase() as DeltaOp, lines: [] });
      else sections.push({ kind: "other", heading: h2, lines: [] });
      continue;
    }
    const target = sections.at(-1);
    if (target) target.lines.push(line);
    else preamble.push(line);
  }

  let purpose: string | null = null;
  const requirements: Requirement[] = [];
  const deltaNotes: SpecDoc["deltaNotes"] = [];
  const otherSections: SpecDoc["otherSections"] = [];

  for (const section of sections) {
    if (section.kind === "purpose") {
      purpose = [purpose, join(section.lines)].filter(Boolean).join("\n\n");
      continue;
    }
    if (section.kind === "other") {
      otherSections.push({ heading: section.heading, body: join(section.lines) });
      continue;
    }
    const lead: Line[] = [];
    let current: { name: string; lines: Line[] } | null = null;
    for (const line of section.lines) {
      const h3 = heading(line, 3);
      const match = h3 ? REQ_HEADING_RE.exec(h3) : null;
      if (match) {
        if (current) requirements.push(parseRequirement(current.name, section.op, current.lines));
        current = { name: match[1].trim(), lines: [] };
      } else if (current) current.lines.push(line);
      else lead.push(line);
    }
    if (current) requirements.push(parseRequirement(current.name, section.op, current.lines));
    const leadText = join(lead);
    if (leadText) {
      if (section.op) deltaNotes.push({ op: section.op, body: leadText });
      else otherSections.push({ heading: "Requirements", body: leadText });
    }
  }

  for (const req of requirements) {
    if (req.op !== "REMOVED" && req.scenarios.length === 0) {
      warnings.push(`Requirement "${req.name}" has no scenario.`);
    }
    if (req.op !== "REMOVED" && !/\b(MUST|SHALL)\b/.test(req.statement)) {
      warnings.push(`Requirement "${req.name}" has no MUST/SHALL in its first paragraph.`);
    }
  }
  if (requirements.length === 0) warnings.push("No requirements recognized; showing source only.");

  return {
    title,
    purpose,
    preamble: join(preamble),
    requirements,
    deltaNotes,
    otherSections,
    warnings,
    raw,
  };
}

const TASK_RE = /^\s*[-*]\s+\[( |x|X)\]\s+(.*)$/;

/** Strips the common leading indentation and surrounding blank lines from a block. */
function dedent(lines: string[]): string {
  const indents = lines.filter((l) => l.trim()).map((l) => /^[ \t]*/.exec(l)![0].length);
  const cut = indents.length ? Math.min(...indents) : 0;
  return lines.map((l) => l.slice(Math.min(cut, /^[ \t]*/.exec(l)![0].length))).join("\n").trim();
}

/**
 * Parses a tasks.md checklist. Lines following a task that are indented (or directly continue
 * it without a blank line) become that task's `detail`; any other non-task text in a section
 * lands in the section's `notes`, so nothing is dropped.
 */
export function parseTasks(raw: string): TaskDoc {
  interface Draft { title: string; items: { text: string; done: boolean; detail: string[] }[]; notes: string[] }
  const sections: Draft[] = [];
  const section = () => {
    if (sections.length === 0) sections.push({ title: "", items: [], notes: [] });
    return sections.at(-1)!;
  };
  let item: Draft["items"][number] | null = null;
  let blank = false;
  for (const line of toLines(raw)) {
    const h = heading(line, 2) ?? heading(line, 3);
    if (h !== null) {
      sections.push({ title: h, items: [], notes: [] });
      item = null;
      continue;
    }
    const match = line.fenced ? null : TASK_RE.exec(line.text);
    if (match) {
      item = { text: match[2], done: match[1] !== " ", detail: [] };
      section().items.push(item);
      blank = false;
      continue;
    }
    if (!line.text.trim()) {
      if (item) item.detail.push(line.text);
      else if (sections.length) section().notes.push(line.text);
      blank = true;
      continue;
    }
    const indented = /^[ \t]/.test(line.text);
    if (item && (indented || !blank || line.fenced)) {
      item.detail.push(line.text);
    } else {
      item = null;
      section().notes.push(line.text);
    }
    blank = false;
  }
  const out: TaskDoc["sections"] = sections.map((s) => ({
    title: s.title,
    items: s.items.map((i) => ({ text: i.text, done: i.done, detail: dedent(i.detail) })),
    notes: dedent(s.notes),
  }));
  const items = out.flatMap((s) => s.items);
  return {
    sections: out.filter((s) => s.items.length > 0 || s.notes),
    done: items.filter((i) => i.done).length,
    total: items.length,
    raw,
  };
}

/**
 * Returns the non-empty source lines that do not appear in any parsed bucket.
 * Used by tests to enforce the "nothing is dropped" rule.
 */
export function checkCoverage(doc: SpecDoc): string[] {
  const parts: string[] = [doc.title ?? "", doc.purpose ?? "", doc.preamble];
  for (const r of doc.requirements) {
    parts.push(r.name, r.statement, r.body);
    for (const s of r.scenarios) parts.push(s.name, s.raw);
  }
  for (const n of doc.deltaNotes) parts.push(n.body);
  for (const o of doc.otherSections) parts.push(o.heading, o.body);
  const haystack = parts.join("\n");
  return doc.raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/^#{1,4}\s/.test(l))
    .filter((l) => !haystack.includes(l));
}
