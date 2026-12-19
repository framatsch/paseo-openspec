// SPDX-License-Identifier: AGPL-3.0-or-later
import { z } from "zod";

/** Delta operation of a requirement inside a change's delta spec. */
export const deltaOp = z.enum(["ADDED", "MODIFIED", "REMOVED", "RENAMED"]);
export type DeltaOp = z.infer<typeof deltaOp>;

export const scenarioStep = z.object({
  keyword: z.enum(["GIVEN", "WHEN", "THEN", "AND", "BUT"]),
  text: z.string(),
});
export type ScenarioStep = z.infer<typeof scenarioStep>;

export const scenario = z.object({
  name: z.string(),
  steps: z.array(scenarioStep),
  /** Lines of the scenario that are not BDD steps, kept verbatim. */
  rest: z.string(),
  raw: z.string(),
});
export type Scenario = z.infer<typeof scenario>;

export const requirement = z.object({
  name: z.string(),
  op: deltaOp.nullable(),
  /** First paragraph: the normative sentence (MUST/SHALL). */
  statement: z.string(),
  /** Remaining requirement text before the first scenario. */
  body: z.string(),
  scenarios: z.array(scenario),
});
export type Requirement = z.infer<typeof requirement>;

/** A `## Heading` section the parser does not interpret, kept verbatim. */
export const otherSection = z.object({ heading: z.string(), body: z.string() });

export const specDoc = z.object({
  title: z.string().nullable(),
  purpose: z.string().nullable(),
  preamble: z.string(),
  requirements: z.array(requirement),
  /** Bodies of delta sections that hold no requirements, e.g. RENAMED lists. */
  deltaNotes: z.array(z.object({ op: deltaOp, body: z.string() })),
  otherSections: z.array(otherSection),
  warnings: z.array(z.string()),
  raw: z.string(),
});
export type SpecDoc = z.infer<typeof specDoc>;

/** `detail` holds the task's continuation lines (indented sub-bullets, paragraphs) as Markdown. */
export const taskItem = z.object({ text: z.string(), done: z.boolean(), detail: z.string() });
/** `notes` holds non-task text inside a section (e.g. blockquotes) as Markdown. */
export const taskSection = z.object({ title: z.string(), items: z.array(taskItem), notes: z.string() });
export const taskDoc = z.object({
  sections: z.array(taskSection),
  done: z.number(),
  total: z.number(),
  raw: z.string(),
});
export type TaskDoc = z.infer<typeof taskDoc>;

export const artifact = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("markdown"), path: z.string(), raw: z.string() }),
  z.object({ kind: z.literal("tasks"), path: z.string(), tasks: taskDoc }),
  z.object({
    kind: z.literal("delta-spec"),
    path: z.string(),
    capability: z.string(),
    spec: specDoc,
  }),
  z.object({ kind: z.literal("data"), path: z.string(), language: z.string(), raw: z.string() }),
]);
export type Artifact = z.infer<typeof artifact>;

export const specSummary = z.object({
  id: z.string(),
  title: z.string().nullable(),
  /** First lines of the Purpose section, for list rows. */
  purpose: z.string().nullable(),
  requirementCount: z.number(),
  warningCount: z.number(),
});
export type SpecSummary = z.infer<typeof specSummary>;

export const capabilityDelta = z.object({
  capability: z.string(),
  added: z.number(),
  modified: z.number(),
  removed: z.number(),
  renamed: z.number(),
  requirements: z.array(z.string()),
});
export type CapabilityDelta = z.infer<typeof capabilityDelta>;

export const changeSummary = z.object({
  id: z.string(),
  archived: z.boolean(),
  archivedOn: z.string().nullable(),
  artifactCount: z.number(),
  /** Which well-known parts exist: proposal, design, specs, tasks. */
  parts: z.array(z.enum(["proposal", "design", "specs", "tasks"])),
  /** First paragraph of the proposal (below Why when present), for list rows. */
  summary: z.string().nullable(),
  /** Capabilities (spec ids) the change's delta specs touch. */
  capabilities: z.array(z.string()),
  /** Per-capability delta operation counts and touched requirement names. */
  deltas: z.array(capabilityDelta).default([]),
  deltaCount: z.number(),
  tasks: z.object({ done: z.number(), total: z.number() }).nullable(),
});
export type ChangeSummary = z.infer<typeof changeSummary>;

export const scanResult = z.object({
  /** Absolute path of the openspec directory, null when the workspace has none. */
  root: z.string().nullable(),
  specs: z.array(specSummary),
  changes: z.array(changeSummary),
});
export type ScanResult = z.infer<typeof scanResult>;

export const changeDoc = z.object({
  id: z.string(),
  archived: z.boolean(),
  meta: z.string().nullable(),
  artifacts: z.array(artifact),
});
export type ChangeDoc = z.infer<typeof changeDoc>;

/** One entry of `git worktree list` (bare and prunable entries are dropped). */
export const gitWorktree = z.object({
  /** Absolute worktree directory as git reports it. */
  path: z.string(),
  /** Short branch name, null when HEAD is detached. */
  branch: z.string().nullable(),
  head: z.string().nullable(),
  /** The main worktree (first entry of the list). */
  main: z.boolean(),
  locked: z.boolean(),
});
export type GitWorktree = z.infer<typeof gitWorktree>;

export const worktreeList = z.object({
  /** False when git is not installed on the daemon host. */
  available: z.boolean(),
  /** Empty when the workspace is not inside a git repository. */
  worktrees: z.array(gitWorktree),
});
export type WorktreeList = z.infer<typeof worktreeList>;
