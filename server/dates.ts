// SPDX-License-Identifier: AGPL-3.0-or-later
import { execFile } from "node:child_process";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const GIT_BUFFER = 64 * 1024 * 1024;

export interface Dates {
  createdAt: string | null;
  updatedAt: string | null;
}

interface Span {
  created: number | null;
  updated: number | null;
}

/** Map key of a path below the openspec directory: `specs/<id>`, `changes/<id>`, `changes/archive/<id>`. */
export function entryKey(rel: string): string | null {
  const p = rel.replace(/\\/g, "/");
  let m = /^changes\/archive\/([^/]+)\//.exec(p);
  if (m) return `changes/archive/${m[1]}`;
  m = /^changes\/([^/]+)\//.exec(p);
  if (m && m[1] !== "archive") return `changes/${m[1]}`;
  m = /^specs\/([^/]+)\//.exec(p);
  return m ? `specs/${m[1]}` : null;
}

/**
 * Parses `git log --name-only --format=%x00%cI` (newest commit first): the first commit that
 * names an entry is its last update, the last one its creation.
 */
export function parseGitLog(out: string): Map<string, Span> {
  const spans = new Map<string, Span>();
  for (const chunk of out.split("\0")) {
    if (!chunk.trim()) continue;
    const [head, ...files] = chunk.split("\n");
    const time = Date.parse(head.trim());
    if (Number.isNaN(time)) continue;
    for (const file of files) {
      const key = file.trim() ? entryKey(file.trim()) : null;
      if (!key) continue;
      const span = spans.get(key) ?? { created: null, updated: null };
      span.updated ??= time;
      span.created = time;
      spans.set(key, span);
    }
  }
  return spans;
}

/** An archived change keeps the creation date of the active change it was moved from. */
export function linkArchived(spans: Map<string, Span>): void {
  for (const [key, span] of spans) {
    const archived = /^changes\/archive\/\d{4}-\d{2}-\d{2}-(.+)$/.exec(key);
    if (!archived) continue;
    const prior = spans.get(`changes/${archived[1]}`);
    if (prior?.created != null && (span.created == null || prior.created < span.created)) {
      span.created = prior.created;
    }
  }
}

async function filesBelow(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const out: string[] = [];
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await filesBelow(full)));
    else if (e.isFile()) out.push(full);
  }
  return out;
}

/** Oldest and newest modification time of the files below an entry directory. */
async function fsSpan(dir: string): Promise<Span> {
  let created: number | null = null;
  let updated: number | null = null;
  for (const file of await filesBelow(dir)) {
    const mtime = await stat(file).then((s) => s.mtimeMs, () => null);
    if (mtime === null) continue;
    created = created === null ? mtime : Math.min(created, mtime);
    updated = updated === null ? mtime : Math.max(updated, mtime);
  }
  return { created, updated };
}

const iso = (ms: number | null): string | null => (ms === null ? null : new Date(ms).toISOString());

async function git(root: string, args: string[]): Promise<string> {
  const { stdout } = await run("git", ["-C", root, ...args], { maxBuffer: GIT_BUFFER, windowsHide: true });
  return stdout;
}

/** Entries with uncommitted changes (modified or untracked files). */
async function dirtyKeys(root: string): Promise<Set<string>> {
  const prefix = (await git(root, ["rev-parse", "--show-prefix"])).trim();
  const status = await git(root, ["status", "--porcelain=v1", "--untracked-files=all", "-z", "--", "."]);
  const keys = new Set<string>();
  for (const line of status.split("\0")) {
    const file = line.slice(3);
    if (!file) continue;
    const key = entryKey(file.startsWith(prefix) ? file.slice(prefix.length) : file);
    if (key) keys.add(key);
  }
  return keys;
}

const dirOf = (root: string, key: string) => path.join(root, ...key.split("/"));

/**
 * Creation and last-update time per entry key. Git history is the source of truth; entries with
 * uncommitted changes use their file times for the update, and everything git does not know
 * (no repository, git missing, untracked) falls back to file times.
 */
export async function collectDates(root: string, keys: readonly string[]): Promise<Map<string, Dates>> {
  let spans = new Map<string, Span>();
  let dirty = new Set<string>();
  try {
    spans = parseGitLog(await git(root, ["log", "--no-renames", "--relative", "--name-only", "--format=%x00%cI", "--", "."]));
    linkArchived(spans);
    dirty = await dirtyKeys(root);
  } catch {
    // Not a repository or git unavailable: file times below.
  }

  const result = new Map<string, Dates>();
  for (const key of keys) {
    const known = spans.get(key);
    let span: Span;
    if (!known) {
      span = await fsSpan(dirOf(root, key));
    } else if (dirty.has(key)) {
      const fs = await fsSpan(dirOf(root, key));
      span = { created: known.created, updated: Math.max(known.updated ?? 0, fs.updated ?? 0) || known.updated };
    } else {
      span = known;
    }
    result.set(key, { createdAt: iso(span.created), updatedAt: iso(span.updated) });
  }
  return result;
}
