// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ChangeSummary, GitWorktree } from "./model";

/** One workspace (worktree or checkout) of a project, with its scanned changes. */
export interface WorktreeColumn {
  key: string;
  label: string;
  branch: string | null;
  /** The workspace the panel is open in. */
  current: boolean;
  /** Primary checkout of the project (not a linked worktree). */
  primary: boolean;
  changes: readonly ChangeSummary[];
}

export interface WorktreeMatrixRow {
  /** Change folder name. */
  id: string;
  /** One entry per column, in column order; null when the change is absent there. */
  cells: readonly (ChangeSummary | null)[];
  /** Key of the only column holding the change, or null when two or more hold it. */
  onlyIn: string | null;
  /** True when the active copies report different task progress. */
  divergent: boolean;
}

/** Current workspace first, then the primary checkout, then the rest by label. */
export function orderColumns<C extends WorktreeColumn>(columns: readonly C[]): C[] {
  const rank = (c: C) => (c.current ? 0 : c.primary ? 1 : 2);
  return [...columns].sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label) || a.key.localeCompare(b.key));
}

const progressKey = (c: ChangeSummary) => (c.tasks ? `${c.tasks.done}/${c.tasks.total}` : "-");

/** Change name without the `YYYY-MM-DD-` prefix `openspec archive` adds to archived folders. */
export function changeName(change: ChangeSummary): string {
  return change.archived && change.archivedOn ? change.id.slice(change.archivedOn.length + 1) : change.id;
}

/**
 * Builds a change × worktree matrix. A row exists for every change that is active in at least
 * one column; columns where the same change is archived show the archived copy.
 */
export function buildWorktreeMatrix(columns: readonly WorktreeColumn[]): WorktreeMatrixRow[] {
  const ids = new Set<string>();
  for (const col of columns) {
    for (const change of col.changes) {
      if (!change.archived) ids.add(change.id);
    }
  }

  const rows: WorktreeMatrixRow[] = [];
  for (const id of ids) {
    const cells = columns.map((col) => {
      // An active copy wins over an archived one in the same worktree.
      const matches = col.changes.filter((c) => changeName(c) === id);
      return matches.find((c) => !c.archived) ?? matches[0] ?? null;
    });
    const holders = columns.filter((_, i) => cells[i] !== null);
    const progress = new Set(cells.filter((c): c is ChangeSummary => c !== null && !c.archived).map(progressKey));
    rows.push({
      id,
      cells,
      onlyIn: holders.length === 1 ? holders[0]!.key : null,
      divergent: progress.size > 1,
    });
  }
  return rows.sort((a, b) => a.id.localeCompare(b.id));
}

/** Comparable directory path: forward slashes, no trailing separator. */
export function normalizePath(path: string): string {
  const slashed = path.replace(/\\/g, "/");
  const trimmed = slashed.replace(/\/+$/, "");
  return trimmed === "" ? "/" : trimmed;
}

/** Last path segment, for labelling worktrees Paseo does not know. */
export function baseName(path: string): string {
  const norm = normalizePath(path);
  return norm.slice(norm.lastIndexOf("/") + 1) || norm;
}

/**
 * Parses `git worktree list --porcelain`, NUL-separated (`-z`) or line-separated. Records end with
 * an empty field. Bare repositories and prunable entries (directory gone) are dropped.
 */
export function parseWorktreePorcelain(output: string): GitWorktree[] {
  const fields = output.split(output.includes("\0") ? "\0" : "\n");
  const result: GitWorktree[] = [];
  let first = true;
  let record: string[] = [];

  const flush = () => {
    if (record.length === 0) return;
    const head = record[0]!;
    if (head.startsWith("worktree ")) {
      const has = (key: string) => record.some((f) => f === key || f.startsWith(key + " "));
      const value = (key: string) => record.find((f) => f.startsWith(key + " "))?.slice(key.length + 1) ?? null;
      const branch = value("branch");
      const entry: GitWorktree = {
        path: head.slice("worktree ".length),
        branch: branch ? branch.replace(/^refs\/heads\//, "") : null,
        head: value("HEAD"),
        main: first,
        locked: has("locked"),
      };
      if (!has("bare") && !has("prunable")) result.push(entry);
      first = false;
    }
    record = [];
  };

  for (const field of fields) {
    if (field === "") flush();
    else record.push(field);
  }
  flush();
  return result;
}
