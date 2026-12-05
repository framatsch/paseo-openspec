// SPDX-License-Identifier: AGPL-3.0-or-later
import { deltasOf } from "./graph";
import type { CapabilityDelta, ChangeSummary } from "./model";

export interface SpecHistoryEntry {
  change: ChangeSummary;
  delta: CapabilityDelta | null;
  date: string | null;
}

export interface SpecHistory {
  specId: string;
  active: SpecHistoryEntry[];
  archived: SpecHistoryEntry[];
  total: number;
  firstDate: string | null;
  lastDate: string | null;
}

export type ActivityGranularity = "week" | "month";

export interface ActivityBucket {
  key: string;
  label: string;
  periodLabel: string;
  changes: ChangeSummary[];
  count: number;
}

export interface ActivityHistogram {
  granularity: ActivityGranularity;
  buckets: ActivityBucket[];
  maxCount: number;
  totalDated: number;
  undatedCount: number;
  truncatedCount: number;
}

const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;
const WEEK_SPAN_THRESHOLD_MS = 90 * DAY_MS;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

interface ParsedUtcDate {
  year: number;
  month: number;
  day: number;
  ms: number;
  iso: string;
}

function parseUtcDate(value: string | null | undefined): ParsedUtcDate | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  const d = new Date(ms);
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
    return null;
  }
  return { year, month, day, ms, iso: value };
}

function formatUtcIso(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function isoWeekInfo(ms: number) {
  const d = new Date(ms);
  const dow = d.getUTCDay() || 7;
  const mondayMs = ms - (dow - 1) * DAY_MS;
  const thursday = new Date(mondayMs + 3 * DAY_MS);
  const isoYear = thursday.getUTCFullYear();
  const jan4 = Date.UTC(isoYear, 0, 4);
  const jan4Dow = new Date(jan4).getUTCDay() || 7;
  const week1Monday = jan4 - (jan4Dow - 1) * DAY_MS;
  const week = Math.round((mondayMs - week1Monday) / WEEK_MS) + 1;
  const monday = new Date(mondayMs);
  const key = `${isoYear}-W${String(week).padStart(2, "0")}`;
  const label = `${MONTHS[monday.getUTCMonth()]} ${String(monday.getUTCDate()).padStart(2, "0")}`;
  const periodLabel = `${key} (${formatUtcIso(mondayMs)})`;
  return { mondayMs, key, label, periodLabel };
}

function monthInfo(year: number, month: number) {
  const key = `${year}-${String(month).padStart(2, "0")}`;
  const label = `${MONTHS[month - 1]} '${String(year).slice(-2)}`;
  return { key, label, periodLabel: key };
}

function compareDatedDesc(a: ChangeSummary, b: ChangeSummary): number {
  const ad = a.archivedOn ?? "";
  const bd = b.archivedOn ?? "";
  if (ad !== bd) return bd.localeCompare(ad);
  return b.id.localeCompare(a.id);
}

/** Builds chronological active and archived change history for a single spec. */
export function buildSpecHistory(specId: string, changes: readonly ChangeSummary[]): SpecHistory {
  const active: SpecHistoryEntry[] = [];
  const archived: SpecHistoryEntry[] = [];

  for (const change of changes) {
    const touches = deltasOf(change).some((d) => d.capability === specId);
    if (!touches) continue;
    const delta = change.deltas.find((d) => d.capability === specId) ?? null;
    const parsed = change.archived ? parseUtcDate(change.archivedOn) : null;
    const entry: SpecHistoryEntry = {
      change,
      delta,
      date: parsed ? parsed.iso : null,
    };
    if (change.archived) {
      archived.push(entry);
    } else {
      active.push(entry);
    }
  }

  active.sort((a, b) => a.change.id.localeCompare(b.change.id));
  archived.sort((a, b) => {
    const aDated = a.date ? 1 : 0;
    const bDated = b.date ? 1 : 0;
    if (aDated !== bDated) return bDated - aDated;
    if (a.date && b.date && a.date !== b.date) return b.date.localeCompare(a.date);
    return b.change.id.localeCompare(a.change.id);
  });

  let firstDate: string | null = null;
  let lastDate: string | null = null;
  for (const entry of archived) {
    if (!entry.date) continue;
    if (!firstDate || entry.date < firstDate) firstDate = entry.date;
    if (!lastDate || entry.date > lastDate) lastDate = entry.date;
  }

  return {
    specId,
    active,
    archived,
    total: active.length + archived.length,
    firstDate,
    lastDate,
  };
}

/** Chooses weekly buckets for short histories (<= 90 days) and monthly buckets for longer spans. */
export function chooseGranularity(changes: readonly ChangeSummary[]): ActivityGranularity {
  let minMs = Infinity;
  let maxMs = -Infinity;
  let count = 0;

  for (const change of changes) {
    if (!change.archived) continue;
    const parsed = parseUtcDate(change.archivedOn);
    if (!parsed) continue;
    count += 1;
    if (parsed.ms < minMs) minMs = parsed.ms;
    if (parsed.ms > maxMs) maxMs = parsed.ms;
  }

  if (count <= 1) return "week";
  return maxMs - minMs <= WEEK_SPAN_THRESHOLD_MS ? "week" : "month";
}

/** Groups dated archived changes into continuous weekly or monthly buckets using UTC calendar dates. */
export function buildActivityBuckets(
  changes: readonly ChangeSummary[],
  granularity: ActivityGranularity,
  maxBuckets = 16,
): ActivityHistogram {
  const dated: { change: ChangeSummary; parsed: ParsedUtcDate }[] = [];
  let undatedCount = 0;

  for (const change of changes) {
    if (!change.archived) continue;
    const parsed = parseUtcDate(change.archivedOn);
    if (!parsed) {
      undatedCount += 1;
      continue;
    }
    dated.push({ change, parsed });
  }

  if (dated.length === 0) {
    return {
      granularity,
      buckets: [],
      maxCount: 0,
      totalDated: 0,
      undatedCount,
      truncatedCount: 0,
    };
  }

  const allBuckets: ActivityBucket[] = [];
  if (granularity === "week") {
    const byKey = new Map<string, ChangeSummary[]>();
    let minMonday = Infinity;
    let maxMonday = -Infinity;
    for (const item of dated) {
      const info = isoWeekInfo(item.parsed.ms);
      if (info.mondayMs < minMonday) minMonday = info.mondayMs;
      if (info.mondayMs > maxMonday) maxMonday = info.mondayMs;
      const list = byKey.get(info.key);
      if (list) list.push(item.change);
      else byKey.set(info.key, [item.change]);
    }
    for (let cursor = minMonday; cursor <= maxMonday; cursor += WEEK_MS) {
      const info = isoWeekInfo(cursor);
      const list = (byKey.get(info.key) ?? []).sort(compareDatedDesc);
      allBuckets.push({
        key: info.key,
        label: info.label,
        periodLabel: info.periodLabel,
        changes: list,
        count: list.length,
      });
    }
  } else {
    const byKey = new Map<string, ChangeSummary[]>();
    let minVal = Infinity;
    let maxVal = -Infinity;
    let minYear = 0;
    let minMonth = 0;
    let maxYear = 0;
    let maxMonth = 0;

    for (const item of dated) {
      const val = item.parsed.year * 12 + (item.parsed.month - 1);
      if (val < minVal) {
        minVal = val;
        minYear = item.parsed.year;
        minMonth = item.parsed.month;
      }
      if (val > maxVal) {
        maxVal = val;
        maxYear = item.parsed.year;
        maxMonth = item.parsed.month;
      }
      const info = monthInfo(item.parsed.year, item.parsed.month);
      const list = byKey.get(info.key);
      if (list) list.push(item.change);
      else byKey.set(info.key, [item.change]);
    }

    let y = minYear;
    let m = minMonth;
    while (y < maxYear || (y === maxYear && m <= maxMonth)) {
      const info = monthInfo(y, m);
      const list = (byKey.get(info.key) ?? []).sort(compareDatedDesc);
      allBuckets.push({
        key: info.key,
        label: info.label,
        periodLabel: info.periodLabel,
        changes: list,
        count: list.length,
      });
      if (m === 12) {
        y += 1;
        m = 1;
      } else {
        m += 1;
      }
    }
  }

  const limit = Math.max(1, maxBuckets);
  const start = Math.max(0, allBuckets.length - limit);
  const buckets = allBuckets.slice(start);
  const maxCount = buckets.reduce((max, b) => (b.count > max ? b.count : max), 0);

  return {
    granularity,
    buckets,
    maxCount,
    totalDated: dated.length,
    undatedCount,
    truncatedCount: start,
  };
}
