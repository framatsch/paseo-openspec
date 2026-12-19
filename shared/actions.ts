// SPDX-License-Identifier: AGPL-3.0-or-later
import { z } from "zod";

/**
 * User-defined change actions. Each one is a button in the change detail that opens a
 * confirmation dialog and, on confirm, starts a Paseo agent from an agent profile with the
 * filled prompt template. The plugin itself never writes to the repository; the agent does,
 * and only after the user confirmed the dialog.
 */

export const ACTION_SCOPES = ["active", "archived", "all"] as const;
export type ActionScope = (typeof ACTION_SCOPES)[number];

/** Where the agent runs: the change's current worktree, or a new git worktree on a new branch. */
export const ACTION_LOCATIONS = ["current", "new-worktree"] as const;
export type ActionLocation = (typeof ACTION_LOCATIONS)[number];

export const changeAction = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  /** Lucide icon name. */
  icon: z.string().default("Play"),
  /** Prompt template; see `ACTION_PLACEHOLDERS`. */
  prompt: z.string(),
  /** Paseo agent profile id (`agentProfiles` in the daemon config); null = choose in the dialog. */
  profileId: z.string().nullable().default(null),
  scope: z.enum(ACTION_SCOPES).default("active"),
  /** Hidden actions stay configured but show no button. */
  enabled: z.boolean().default(true),
  location: z.enum(ACTION_LOCATIONS).default("current"),
  /** Branch template for `new-worktree`; same placeholders as the prompt. */
  branch: z.string().default("openspec/{change}"),
});
export type ChangeAction = z.infer<typeof changeAction>;

export const DEFAULT_ACTIONS: ChangeAction[] = [
  {
    id: "implement",
    label: "Implement",
    icon: "Play",
    prompt: "/opsx:apply {change}",
    profileId: null,
    scope: "active",
    enabled: true,
    location: "current",
    branch: "openspec/{change}",
  },
  {
    id: "archive",
    label: "Archive",
    icon: "Archive",
    prompt: "/opsx:archive {change}",
    profileId: null,
    scope: "active",
    enabled: true,
    location: "current",
    branch: "openspec/{change}",
  },
];

export const ACTION_PLACEHOLDERS = {
  change: "Change id, e.g. add-sso",
  changeDir: "Change folder relative to the workspace, e.g. openspec/changes/add-sso",
  cwd: "Absolute workspace or worktree directory",
  tasksDone: "Number of checked tasks",
  tasksTotal: "Number of tasks",
} as const;
export type ActionVars = Record<keyof typeof ACTION_PLACEHOLDERS, string>;

export function actionVars(input: {
  id: string;
  archived: boolean;
  cwd: string;
  tasks: { done: number; total: number } | null | undefined;
}): ActionVars {
  return {
    change: input.id,
    changeDir: input.archived ? `openspec/changes/archive/${input.id}` : `openspec/changes/${input.id}`,
    cwd: input.cwd,
    tasksDone: String(input.tasks?.done ?? 0),
    tasksTotal: String(input.tasks?.total ?? 0),
  };
}

/** Replaces `{name}` placeholders; unknown placeholders stay verbatim. */
export function fillTemplate(template: string, vars: ActionVars): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    Object.hasOwn(vars, name) ? vars[name as keyof ActionVars] : whole,
  );
}

export function actionApplies(action: ChangeAction, archived: boolean): boolean {
  if (!action.enabled) return false;
  return action.scope === "all" || (action.scope === "archived") === archived;
}

/**
 * Turns a filled branch template into a valid git branch name: whitespace and characters git
 * rejects become "-", empty or dotted path segments are dropped. Returns "" when nothing is left.
 */
export function sanitizeBranch(name: string): string {
  return name
    .split("/")
    .map((part) =>
      part
        .replace(/[\s~^:?*[\]\\@{}]+/g, "-")
        .replace(/\.{2,}/g, ".")
        .replace(/^[.-]+|[.-]+$|\.lock$/g, ""),
    )
    .filter(Boolean)
    .join("/");
}

/** Short, human-readable description of what an action does, for hover hints and labels. */
export function describeAction(action: ChangeAction, profile: AgentProfile | undefined, vars: ActionVars): string {
  const who = profile
    ? `${profile.name} (${[profile.provider, profile.model, profile.modeId].filter(Boolean).join(" · ")})`
    : action.profileId
      ? "missing profile"
      : "profile chosen in the dialog";
  const where =
    action.location === "new-worktree"
      ? `new worktree on branch ${sanitizeBranch(fillTemplate(action.branch, vars)) || "(invalid branch)"}`
      : "current worktree";
  return `${fillTemplate(action.prompt, vars)} · ${who} · ${where}`;
}

/** The subset of a Paseo agent profile the plugin needs (`AgentProfileSchema`, loose). */
export const agentProfile = z
  .object({
    id: z.string(),
    name: z.string(),
    provider: z.string(),
    model: z.string().optional(),
    modeId: z.string().optional(),
    thinkingOptionId: z.string().optional(),
    featureValues: z.record(z.string(), z.unknown()).optional(),
    options: z.record(z.string(), z.unknown()).optional(),
    systemPrompt: z.string().optional(),
    notes: z.string().optional(),
  })
  .loose();
export type AgentProfile = z.infer<typeof agentProfile>;

/** Reads `agentProfiles` from a daemon config object, skipping malformed entries. */
export function readProfiles(config: unknown): AgentProfile[] {
  const list = (config as { agentProfiles?: unknown } | null)?.agentProfiles;
  if (!Array.isArray(list)) return [];
  return list.flatMap((entry) => {
    const parsed = agentProfile.safeParse(entry);
    return parsed.success ? [parsed.data] : [];
  });
}

export interface ProfileAgentConfig {
  provider: string;
  modeId?: string;
  thinkingOptionId?: string;
  options?: Record<string, unknown>;
  systemPrompt?: string;
}

/** Maps a profile to the Paseo SDK agent config (`provider/model`). Throws without a model. */
export function profileAgentConfig(profile: AgentProfile): ProfileAgentConfig {
  if (!profile.model) throw new Error(`Profile "${profile.name}" has no model.`);
  const options =
    profile.featureValues || profile.options ? { ...profile.featureValues, ...profile.options } : undefined;
  return {
    provider: `${profile.provider}/${profile.model}`,
    ...(profile.modeId ? { modeId: profile.modeId } : {}),
    ...(profile.thinkingOptionId ? { thinkingOptionId: profile.thinkingOptionId } : {}),
    ...(options ? { options } : {}),
    ...(profile.systemPrompt ? { systemPrompt: profile.systemPrompt } : {}),
  };
}

/** Curated Lucide icons offered by the icon picker in the action settings. */
export const ACTION_ICONS = [
  "Play",
  "Rocket",
  "Hammer",
  "Wrench",
  "Code",
  "Bot",
  "Sparkles",
  "Zap",
  "Archive",
  "CheckCheck",
  "ListChecks",
  "ClipboardCheck",
  "ShieldCheck",
  "Eye",
  "Search",
  "ScanSearch",
  "Bug",
  "FlaskConical",
  "MessageSquare",
  "MessagesSquare",
  "Lightbulb",
  "BookOpen",
  "FileText",
  "Send",
  "GitBranch",
  "GitPullRequest",
  "GitMerge",
  "RefreshCw",
] as const;
