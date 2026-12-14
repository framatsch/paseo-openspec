// SPDX-License-Identifier: AGPL-3.0-or-later
import { constants as fsConstants } from "node:fs";
import { lstat, open, readdir, realpath } from "node:fs/promises";
import path from "node:path";
import type {
  Artifact,
  CapabilityDelta,
  ChangeDoc,
  ChangeSummary,
  ScanResult,
  SpecDoc,
  SpecSummary,
} from "../shared/model";
import { parseSpec, parseTasks } from "./parse";

const ARCHIVE = "archive";
const META_FILE = ".openspec.yaml";

const NOFOLLOW_READ = fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0);

function isWithin(parent: string, target: string, allowEqual: boolean): boolean {
  const rel = path.relative(parent, target);
  if (rel === "") return allowEqual;
  return rel !== ".." && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

async function isRealDir(p: string): Promise<boolean> {
  return lstat(p).then((s) => s.isDirectory(), () => false);
}

async function assertSafePath(root: string, target: string, kind: "dir" | "file"): Promise<void> {
  const rootStat = await lstat(root);
  if (!rootStat.isDirectory()) {
    throw new Error(`Invalid openspec root: ${root}`);
  }
  const rel = path.relative(root, target);
  if (rel === "") {
    if (kind !== "dir") throw new Error(`Expected file path inside root: ${target}`);
  } else if (rel === ".." || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) {
    throw new Error(`Path escapes openspec root: ${target}`);
  } else {
    const segments = rel.split(path.sep);
    let current = root;
    for (let i = 0; i < segments.length; i += 1) {
      current = path.join(current, segments[i]);
      const st = await lstat(current);
      const isLeafFile = kind === "file" && i === segments.length - 1;
      if (isLeafFile ? !st.isFile() : !st.isDirectory()) {
        throw new Error(`Unsafe or symlinked path component: ${current}`);
      }
    }
  }
  const [rootReal, targetReal] = await Promise.all([realpath(root), realpath(target)]);
  if (!isWithin(rootReal, targetReal, kind === "dir")) {
    throw new Error(`Resolved path escapes openspec root: ${target}`);
  }
}

async function isSafeDir(root: string, target: string): Promise<boolean> {
  return assertSafePath(root, target, "dir").then(() => true, () => false);
}

async function isSafeFile(root: string, target: string): Promise<boolean> {
  return assertSafePath(root, target, "file").then(() => true, () => false);
}

async function readSafeFile(root: string, filePath: string): Promise<string> {
  await assertSafePath(root, filePath, "file");
  const handle = await open(filePath, NOFOLLOW_READ);
  try {
    const info = await handle.stat();
    if (!info.isFile()) {
      throw new Error(`Refused non-regular file: ${filePath}`);
    }
    return await handle.readFile({ encoding: "utf8" });
  } finally {
    await handle.close();
  }
}

async function resolveSpecFile(root: string, dir: string, id: string): Promise<string | null> {
  if (!(await isSafeDir(root, dir))) return null;
  const preferred = [path.join(dir, "spec.md"), path.join(dir, `${id}.md`)];
  for (const candidate of preferred) {
    if (await isSafeFile(root, candidate)) return candidate;
  }
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const markdowns = entries
    .filter(
      (e) =>
        !e.isSymbolicLink() &&
        e.isFile() &&
        !e.name.startsWith(".") &&
        path.extname(e.name).toLowerCase() === ".md",
    )
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b));
  for (const name of markdowns) {
    const candidate = path.join(dir, name);
    if (await isSafeFile(root, candidate)) return candidate;
  }
  return null;
}

async function subdirs(root: string, p: string): Promise<string[]> {
  if (!(await isSafeDir(root, p))) return [];
  const entries = await readdir(p, { withFileTypes: true }).catch(() => []);
  const candidates = entries
    .filter((e) => !e.isSymbolicLink() && e.isDirectory() && !e.name.startsWith("."))
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b));
  const safe: string[] = [];
  for (const name of candidates) {
    if (await isSafeDir(root, path.join(p, name))) safe.push(name);
  }
  return safe;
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
  return (await isRealDir(root)) ? root : null;
}

async function requireRoot(cwd: string): Promise<string> {
  const root = await findRoot(cwd);
  if (!root) throw new Error(`No openspec directory in ${cwd}`);
  return root;
}

export async function readSpec(cwd: string, id: string): Promise<SpecDoc> {
  const root = await requireRoot(cwd);
  const dir = child(path.join(root, "specs"), id);
  const file = await resolveSpecFile(root, dir, id);
  if (!file) throw new Error(`No spec markdown file found in openspec/specs/${id}`);
  const raw = await readSafeFile(root, file);
  return parseSpec(raw);
}

/** Lists files below `dir`, relative to it, skipping dot-directories and symlinks. */
async function walk(root: string, dir: string, prefix = ""): Promise<string[]> {
  if (!(await isSafeDir(root, dir))) return [];
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const out: string[] = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.isSymbolicLink()) continue;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!entry.name.startsWith(".") && (await isSafeDir(root, full))) {
        out.push(...(await walk(root, full, rel)));
      }
    } else if (entry.isFile() && entry.name !== META_FILE && (await isSafeFile(root, full))) {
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

async function loadArtifact(root: string, dir: string, rel: string): Promise<Artifact | null> {
  const ext = path.extname(rel).toLowerCase();
  const isMarkdown = ext === ".md";
  if (!isMarkdown && !DATA_LANG[ext]) return null;
  const raw = await readSafeFile(root, path.join(dir, rel));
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
  if (!(await isSafeDir(root, dir))) throw new Error(`Change not found: ${id}`);
  const files = (await walk(root, dir)).sort((a, b) => artifactRank(a) - artifactRank(b) || a.localeCompare(b));
  const artifacts: Artifact[] = [];
  for (const rel of files) {
    const loaded = await loadArtifact(root, dir, rel);
    if (loaded) artifacts.push(loaded);
  }
  const meta = await readSafeFile(root, path.join(dir, META_FILE)).catch(() => null);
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

function summarizeDeltas(artifacts: readonly Artifact[]): CapabilityDelta[] {
  interface Bucket {
    capability: string;
    added: number;
    modified: number;
    removed: number;
    renamed: number;
    requirements: Set<string>;
  }
  const byCap = new Map<string, Bucket>();

  for (const artifact of artifacts) {
    if (artifact.kind !== "delta-spec") continue;
    let bucket = byCap.get(artifact.capability);
    if (!bucket) {
      bucket = {
        capability: artifact.capability,
        added: 0,
        modified: 0,
        removed: 0,
        renamed: 0,
        requirements: new Set<string>(),
      };
      byCap.set(artifact.capability, bucket);
    }

    for (const req of artifact.spec.requirements) {
      if (req.op === "ADDED") bucket.added += 1;
      else if (req.op === "MODIFIED") bucket.modified += 1;
      else if (req.op === "REMOVED") bucket.removed += 1;
      else if (req.op === "RENAMED") bucket.renamed += 1;

      const name = req.name.trim();
      if (name) bucket.requirements.add(name);
    }

    for (const note of artifact.spec.deltaNotes) {
      if (note.op !== "RENAMED") continue;
      const fromMatches = note.body.match(/^\s*[-*]?\s*FROM:/gim);
      if (fromMatches && fromMatches.length > 0) {
        bucket.renamed += fromMatches.length;
      } else if (note.body.trim().length > 0) {
        bucket.renamed += 1;
      }
      for (const match of note.body.matchAll(/Requirement:\s*([^`\r\n]+)/gi)) {
        const name = match[1].trim();
        if (name) bucket.requirements.add(name);
      }
    }
  }

  return [...byCap.values()].map((b) => ({
    capability: b.capability,
    added: b.added,
    modified: b.modified,
    removed: b.removed,
    renamed: b.renamed,
    requirements: [...b.requirements].sort((a, bName) => a.localeCompare(bName)),
  }));
}

async function summarizeChange(root: string, id: string, archived: boolean): Promise<ChangeSummary> {
  const doc = await readChange(path.dirname(root), id, archived);
  const tasks = doc.artifacts.find((a) => a.kind === "tasks");
  const proposal = doc.artifacts.find((a) => a.path === "proposal.md");
  const has = (part: (typeof PARTS)[number]) =>
    part === "specs"
      ? doc.artifacts.some((a) => a.kind === "delta-spec")
      : doc.artifacts.some((a) => a.path === part + ".md");
  const deltas = summarizeDeltas(doc.artifacts);
  return {
    id,
    archived,
    archivedOn: archived ? (/^(\d{4}-\d{2}-\d{2})-/.exec(id)?.[1] ?? null) : null,
    artifactCount: doc.artifacts.length,
    parts: PARTS.filter(has),
    summary: proposal?.kind === "markdown" ? proposalSummary(proposal.raw) : null,
    capabilities: doc.artifacts.flatMap((a) => (a.kind === "delta-spec" ? [a.capability] : [])),
    deltas,
    deltaCount: doc.artifacts.filter((a) => a.kind === "delta-spec").length,
    tasks: tasks?.kind === "tasks" ? { done: tasks.tasks.done, total: tasks.tasks.total } : null,
  };
}

export async function scan(cwd: string): Promise<ScanResult> {
  const root = await findRoot(cwd);
  if (!root) return { root: null, specs: [], changes: [] };

  const specsDir = path.join(root, "specs");
  const specs: SpecSummary[] = [];
  for (const id of await subdirs(root, specsDir)) {
    const file = await resolveSpecFile(root, child(specsDir, id), id);
    if (!file) continue;
    const doc = await readSafeFile(root, file).then(parseSpec, () => null);
    specs.push({
      id,
      title: doc?.title ?? null,
      purpose: doc?.purpose ? snippet(doc.purpose) : null,
      requirementCount: doc?.requirements.length ?? 0,
      warningCount: doc ? doc.warnings.length : 1,
    });
  }

  const changes: ChangeSummary[] = [];
  const changesDir = path.join(root, "changes");
  for (const id of await subdirs(root, changesDir)) {
    if (id !== ARCHIVE) changes.push(await summarizeChange(root, id, false));
  }
  for (const id of (await subdirs(root, path.join(changesDir, ARCHIVE))).reverse()) {
    changes.push(await summarizeChange(root, id, true));
  }

  return { root, specs, changes };
}
