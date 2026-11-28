// SPDX-License-Identifier: AGPL-3.0-or-later
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import type {
  Artifact,
  ChangeDoc,
  ChangeSummary,
  ScanResult,
  SpecDoc,
  SpecSummary,
} from "../shared/model";
import { collectDates } from "./dates";
import { parseSpec, parseTasks } from "./parse";

const ARCHIVE = "archive";
const META_FILE = ".openspec.yaml";

async function isDir(p: string): Promise<boolean> {
  return stat(p).then((s) => s.isDirectory(), () => false);
}

async function isFile(p: string): Promise<boolean> {
  return stat(p).then((s) => s.isFile(), () => false);
}

async function resolveSpecFile(dir: string, id: string): Promise<string | null> {
  const preferred = [path.join(dir, "spec.md"), path.join(dir, `${id}.md`)];
  for (const candidate of preferred) {
    if (await isFile(candidate)) return candidate;
  }
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const markdowns = entries
    .filter((e) => e.isFile() && !e.name.startsWith(".") && path.extname(e.name).toLowerCase() === ".md")
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b));
  return markdowns.length > 0 ? path.join(dir, markdowns[0]) : null;
}

async function subdirs(p: string): Promise<string[]> {
  const entries = await readdir(p, { withFileTypes: true }).catch(() => []);
  return entries
    .filter((e) => e.isDirectory() && !e.name.startsWith("."))
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b));
}

/** Joins one directory entry name to `parent`; refuses separators, `.` and `..`. */
function child(parent: string, id: string): string {
  if (!id || id === "." || id === ".." || /[\\/]/.test(id)) {
    throw new Error(`Invalid entry name: ${id}`);
  }
  return path.join(parent, id);
}

export async function findRoot(cwd: string): Promise<string | null> {
  const root = path.resolve(cwd, "openspec");
  return (await isDir(root)) ? root : null;
}

async function requireRoot(cwd: string): Promise<string> {
  const root = await findRoot(cwd);
  if (!root) throw new Error(`No openspec directory in ${cwd}`);
  return root;
}

export async function readSpec(cwd: string, id: string): Promise<SpecDoc> {
  const root = await requireRoot(cwd);
  const dir = child(path.join(root, "specs"), id);
  const file = await resolveSpecFile(dir, id);
  if (!file) throw new Error(`No spec markdown file found in openspec/specs/${id}`);
  const raw = await readFile(file, "utf8");
  return parseSpec(raw);
}

/** Lists files below `dir`, relative to it, skipping dot-directories. */
async function walk(dir: string, prefix = ""): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const out: string[] = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (!entry.name.startsWith(".")) out.push(...(await walk(path.join(dir, entry.name), rel)));
    } else if (entry.isFile() && entry.name !== META_FILE) {
      out.push(rel);
    }
  }
  return out;
}

const DATA_LANG: Record<string, string> = { ".yaml": "yaml", ".yml": "yaml", ".json": "json" };

/** Order of well-known artifacts; everything else follows alphabetically. */
const KNOWN_ORDER = ["proposal.md", "design.md", "tasks.md"];

function artifactRank(rel: string): number {
  const known = KNOWN_ORDER.indexOf(rel);
  if (known !== -1) return known;
  return rel.startsWith("specs/") ? KNOWN_ORDER.length : KNOWN_ORDER.length + 1;
}

async function loadArtifact(dir: string, rel: string): Promise<Artifact | null> {
  const ext = path.extname(rel).toLowerCase();
  const isMarkdown = ext === ".md";
  if (!isMarkdown && !DATA_LANG[ext]) return null;
  const raw = await readFile(path.join(dir, rel), "utf8");
  const delta = /^specs\/([^/]+)\/([^/]+)\.md$/.exec(rel);
  if (delta && (delta[2] === "spec" || delta[2] === delta[1])) {
    return { kind: "delta-spec", path: rel, capability: delta[1], spec: parseSpec(raw) };
  }
  if (rel === "tasks.md") return { kind: "tasks", path: rel, tasks: parseTasks(raw) };
  if (isMarkdown) return { kind: "markdown", path: rel, raw };
  return { kind: "data", path: rel, language: DATA_LANG[ext], raw };
}

function changeDir(root: string, id: string, archived: boolean): string {
  const changes = path.join(root, "changes");
  return archived ? child(path.join(changes, ARCHIVE), id) : child(changes, id);
}

export async function readChange(cwd: string, id: string, archived: boolean): Promise<ChangeDoc> {
  const root = await requireRoot(cwd);
  if (!archived && id === ARCHIVE) throw new Error("The archive folder is not a change");
  const dir = changeDir(root, id, archived);
  if (!(await isDir(dir))) throw new Error(`Change not found: ${id}`);
  const files = (await walk(dir)).sort((a, b) => artifactRank(a) - artifactRank(b) || a.localeCompare(b));
  const artifacts: Artifact[] = [];
  for (const rel of files) {
    const loaded = await loadArtifact(dir, rel);
    if (loaded) artifacts.push(loaded);
  }
  const meta = await readFile(path.join(dir, META_FILE), "utf8").catch(() => null);
  return { id, archived, meta, artifacts };
}

const SNIPPET_MAX = 200;

function snippet(text: string): string | null {
  const flat = text.replace(/\s+/g, " ").trim();
  if (!flat) return null;
  return flat.length > SNIPPET_MAX ? flat.slice(0, SNIPPET_MAX - 1) + "…" : flat;
}

/** First non-empty paragraph that is not a heading, preferring the one below "## Why". */
export function proposalSummary(raw: string): string | null {
  const lines = raw.replace(/\r\n?/g, "\n").split("\n");
  const why = lines.findIndex((l) => /^##\s+why\b/i.test(l));
  const rest = why === -1 ? lines : lines.slice(why + 1);
  const para: string[] = [];
  for (const line of rest) {
    const blank = line.trim() === "";
    if (/^#{1,6}\s/.test(line) || blank) {
      if (para.length > 0) break;
      continue;
    }
    para.push(line);
  }
  return snippet(para.join(" "));
}

const PARTS = ["proposal", "design", "specs", "tasks"] as const;

async function summarizeChange(root: string, id: string, archived: boolean): Promise<ChangeSummary> {
  const doc = await readChange(path.dirname(root), id, archived);
  const tasks = doc.artifacts.find((a) => a.kind === "tasks");
  const proposal = doc.artifacts.find((a) => a.path === "proposal.md");
  const has = (part: (typeof PARTS)[number]) =>
    part === "specs"
      ? doc.artifacts.some((a) => a.kind === "delta-spec")
      : doc.artifacts.some((a) => a.path === part + ".md");
  return {
    id,
    archived,
    archivedOn: archived ? (/^(\d{4}-\d{2}-\d{2})-/.exec(id)?.[1] ?? null) : null,
    artifactCount: doc.artifacts.length,
    parts: PARTS.filter(has),
    summary: proposal?.kind === "markdown" ? proposalSummary(proposal.raw) : null,
    capabilities: doc.artifacts.flatMap((a) => (a.kind === "delta-spec" ? [a.capability] : [])),
    deltaCount: doc.artifacts.filter((a) => a.kind === "delta-spec").length,
    createdAt: null,
    updatedAt: null,
    tasks: tasks?.kind === "tasks" ? { done: tasks.tasks.done, total: tasks.tasks.total } : null,
  };
}

export async function scan(cwd: string): Promise<ScanResult> {
  const root = await findRoot(cwd);
  if (!root) return { root: null, specs: [], changes: [] };

  const specsDir = path.join(root, "specs");
  const specs: SpecSummary[] = [];
  for (const id of await subdirs(specsDir)) {
    const file = await resolveSpecFile(child(specsDir, id), id);
    if (!file) continue;
    const doc = await readFile(file, "utf8").then(parseSpec, () => null);
    specs.push({
      id,
      title: doc?.title ?? null,
      purpose: doc?.purpose ? snippet(doc.purpose) : null,
      requirementCount: doc?.requirements.length ?? 0,
      warningCount: doc ? doc.warnings.length : 1,
      createdAt: null,
      updatedAt: null,
    });
  }

  const changes: ChangeSummary[] = [];
  const changesDir = path.join(root, "changes");
  for (const id of await subdirs(changesDir)) {
    if (id !== ARCHIVE) changes.push(await summarizeChange(root, id, false));
  }
  for (const id of (await subdirs(path.join(changesDir, ARCHIVE))).reverse()) {
    changes.push(await summarizeChange(root, id, true));
  }

  const dates = await collectDates(root, [
    ...specs.map((s) => `specs/${s.id}`),
    ...changes.map((c) => (c.archived ? `changes/archive/${c.id}` : `changes/${c.id}`)),
  ]);
  for (const spec of specs) Object.assign(spec, dates.get(`specs/${spec.id}`));
  for (const change of changes) {
    Object.assign(change, dates.get(change.archived ? `changes/archive/${change.id}` : `changes/${change.id}`));
  }
  return { root, specs, changes };
}
