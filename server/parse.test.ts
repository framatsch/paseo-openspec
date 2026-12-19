// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkCoverage, parseSpec, parseTasks } from "./parse";
import { proposalSummary, readChange, readSpec, scan } from "./scan";

const here = path.dirname(fileURLToPath(import.meta.url));
const workspace = path.join(here, "__fixtures__");
const fixture = (rel: string) => readFile(path.join(workspace, "openspec", rel), "utf8");

test("main spec: title, purpose, requirements, scenarios, steps", async () => {
  const doc = parseSpec(await fixture("specs/auth/spec.md"));
  assert.equal(doc.title, "Authentication");
  assert.equal(doc.purpose, "Users sign in with email and password.");
  assert.deepEqual(doc.requirements.map((r) => r.name), ["Session Timeout", "Password Rules"]);
  const timeout = doc.requirements[0];
  assert.match(timeout.statement, /SHALL end a session/);
  assert.equal(timeout.body, "Sessions are stored server-side.");
  assert.equal(timeout.scenarios.length, 2);
  assert.deepEqual(timeout.scenarios[0].steps.map((s) => s.keyword), ["GIVEN", "WHEN", "THEN", "AND"]);
  assert.equal(doc.otherSections[0].heading, "Notes");
});

test("headings inside code fences are not structure", async () => {
  const doc = parseSpec(await fixture("specs/auth/spec.md"));
  assert.ok(!doc.requirements.some((r) => r.name.includes("not a real heading")));
  assert.match(doc.requirements[0].scenarios[1].rest, /not a real heading/);
});

test("warnings flag missing scenario and missing MUST/SHALL", async () => {
  const doc = parseSpec(await fixture("specs/auth/spec.md"));
  assert.ok(doc.warnings.some((w) => w.includes('"Password Rules" has no scenario')));
  assert.ok(doc.warnings.some((w) => w.includes('"Password Rules" has no MUST/SHALL')));
});

test("delta spec: operations and RENAMED notes", async () => {
  const doc = parseSpec(await fixture("changes/add-sso/specs/auth/spec.md"));
  assert.deepEqual(
    doc.requirements.map((r) => [r.op, r.name]),
    [
      ["ADDED", "SSO Sign-in"],
      ["MODIFIED", "Session Timeout"],
      ["REMOVED", "Password Rules"],
    ],
  );
  assert.equal(doc.deltaNotes.length, 1);
  assert.equal(doc.deltaNotes[0].op, "RENAMED");
  assert.match(doc.deltaNotes[0].body, /FROM:/);
  assert.ok(!doc.warnings.some((w) => w.includes("Password Rules")), "REMOVED needs no scenario");
});

test("nothing is dropped (coverage)", async () => {
  for (const rel of ["specs/auth/spec.md", "changes/add-sso/specs/auth/spec.md"]) {
    assert.deepEqual(checkCoverage(parseSpec(await fixture(rel))), [], rel);
  }
});

test("unrecognized document falls back with a warning", () => {
  const doc = parseSpec("Just some text\n\n- a list");
  assert.equal(doc.requirements.length, 0);
  assert.ok(doc.warnings.some((w) => w.includes("No requirements recognized")));
  assert.deepEqual(checkCoverage(doc), []);
});

test("tasks: sections and progress", async () => {
  const tasks = parseTasks(await fixture("changes/add-sso/tasks.md"));
  assert.equal(tasks.total, 3);
  assert.equal(tasks.done, 1);
  assert.deepEqual(tasks.sections.map((s) => s.title), ["1. Backend", "2. Frontend"]);
});

test("scan: specs, active and archived changes", async () => {
  const result = await scan(workspace);
  assert.ok(result.root);
  assert.deepEqual(result.specs.map((s) => s.id), ["auth"]);
  const active = result.changes.find((c) => c.id === "add-sso");
  assert.deepEqual(active?.tasks, { done: 1, total: 3 });
  assert.equal(active?.deltaCount, 1);
  assert.deepEqual(active?.parts, ["proposal", "design", "specs", "tasks"]);
  assert.deepEqual(active?.capabilities, ["auth"]);
  assert.deepEqual(active?.deltas, [
    {
      capability: "auth",
      added: 1,
      modified: 1,
      removed: 1,
      renamed: 1,
      requirements: ["Login", "Password Rules", "Session Timeout", "Sign-in", "SSO Sign-in"].sort((a, b) =>
        a.localeCompare(b),
      ),
    },
  ]);
  assert.equal(active?.summary, "Enterprise customers need SSO.");
  assert.equal(result.specs[0].purpose, "Users sign in with email and password.");
  const archived = result.changes.find((c) => c.archived);
  assert.equal(archived?.archivedOn, "2026-10-01");
});

test("proposalSummary: Why paragraph, headings skipped, CRLF, truncation", () => {
  assert.equal(proposalSummary("# Title\r\n\r\n## Why\r\nLine one\r\nline two\r\n\r\n## What\r\nx"), "Line one line two");
  assert.equal(proposalSummary("# Title\n\nFirst paragraph.\n\nSecond."), "First paragraph.");
  assert.equal(proposalSummary("# Only heading\n"), null);
  assert.equal(proposalSummary("## Why\n" + "a".repeat(500))?.length, 200);
});

test("readChange: artifact order and meta", async () => {
  const change = await readChange(workspace, "add-sso", false);
  assert.deepEqual(
    change.artifacts.map((a) => a.path),
    ["proposal.md", "design.md", "tasks.md", "specs/auth/spec.md"],
  );
  assert.match(change.meta ?? "", /spec-driven/);
});

test("path traversal is refused", async () => {
  await assert.rejects(readSpec(workspace, "../changes"));
  await assert.rejects(readChange(workspace, "..", true));
  await assert.rejects(readChange(workspace, "archive", false));
});

test("workspace without openspec returns root null", async () => {
  const result = await scan(here);
  assert.equal(result.root, null);
});

test("spec file resolution handles <id>.md, spec.md priority, fallback, non-markdown skip, and <id>.md delta", async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), "paseo-openspec-scan-"));
  try {
    await mkdir(path.join(tmp, "openspec/specs/polygon-provider"), { recursive: true });
    await writeFile(
      path.join(tmp, "openspec/specs/polygon-provider/polygon-provider.md"),
      "# Polygon Provider\n\n## Purpose\nReads quotes.\n\n## Requirements\n\n### Requirement: Quote Fetch\nThe provider SHALL fetch quotes.\n",
    );

    await mkdir(path.join(tmp, "openspec/specs/both"), { recursive: true });
    await writeFile(path.join(tmp, "openspec/specs/both/spec.md"), "# Preferred\n\n## Requirements\n");
    await writeFile(path.join(tmp, "openspec/specs/both/both.md"), "# Secondary\n\n## Requirements\n");

    await mkdir(path.join(tmp, "openspec/specs/custom"), { recursive: true });
    await writeFile(path.join(tmp, "openspec/specs/custom/readme.md"), "# Custom Fallback\n\n## Requirements\n");

    await mkdir(path.join(tmp, "openspec/specs/assets-only"), { recursive: true });
    await writeFile(path.join(tmp, "openspec/specs/assets-only/openapi.json"), "{}");

    await mkdir(path.join(tmp, "openspec/changes/add-poly/specs/polygon-provider"), { recursive: true });
    await writeFile(
      path.join(tmp, "openspec/changes/add-poly/specs/polygon-provider/polygon-provider.md"),
      "## ADDED Requirements\n\n### Requirement: New Field\nThe provider SHALL expose status.\n",
    );

    const result = await scan(tmp);
    assert.deepEqual(
      result.specs.map((s) => [s.id, s.title]),
      [
        ["both", "Preferred"],
        ["custom", "Custom Fallback"],
        ["polygon-provider", "Polygon Provider"],
      ],
    );

    const poly = await readSpec(tmp, "polygon-provider");
    assert.equal(poly.title, "Polygon Provider");
    assert.equal(poly.requirements.length, 1);

    await assert.rejects(readSpec(tmp, "assets-only"), /No spec markdown file/);

    const change = await readChange(tmp, "add-poly", false);
    assert.equal(change.artifacts.length, 1);
    assert.equal(change.artifacts[0].kind, "delta-spec");
    if (change.artifacts[0].kind === "delta-spec") {
      assert.equal(change.artifacts[0].capability, "polygon-provider");
    }
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("numbered requirement headings parse with scenarios and lossless coverage", async () => {
  const raw = await readFile(path.join(workspace, "numbered-spec.md"), "utf8");
  const doc = parseSpec(raw);
  assert.deepEqual(
    doc.requirements.map((r) => r.name),
    ["Configuration", "Data Mapping"],
  );
  assert.equal(doc.requirements[0].scenarios.length, 1);
  assert.deepEqual(
    doc.requirements[0].scenarios[0].steps.map((s) => s.keyword),
    ["WHEN", "THEN"],
  );
  assert.equal(doc.requirements[1].scenarios.length, 1);
  assert.deepEqual(doc.warnings, []);
  assert.equal(doc.otherSections[0].heading, "Technical Design");
  assert.deepEqual(checkCoverage(doc), []);
});

test("symlinks at openspec root are refused by scan, readSpec, and readChange", async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), "paseo-openspec-symroot-"));
  try {
    const outside = path.join(tmp, "outside");
    const cwd = path.join(tmp, "workspace");
    await mkdir(path.join(outside, "specs", "auth"), { recursive: true });
    await mkdir(path.join(outside, "changes", "add-sso"), { recursive: true });
    await writeFile(path.join(outside, "specs", "auth", "spec.md"), "# Auth\n\n## Requirements\n");
    await writeFile(path.join(outside, "changes", "add-sso", "proposal.md"), "# Proposal\n");
    await mkdir(cwd, { recursive: true });
    await symlink(outside, path.join(cwd, "openspec"));

    assert.deepEqual(await scan(cwd), { root: null, specs: [], changes: [] });
    await assert.rejects(readSpec(cwd, "auth"), /No openspec directory/);
    await assert.rejects(readChange(cwd, "add-sso", false), /No openspec directory/);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("symlinks inside specs, changes, archive, artifacts, and meta are ignored and refused", async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), "paseo-openspec-symlinks-"));
  try {
    const outside = path.join(tmp, "outside");
    const cwd = path.join(tmp, "workspace");
    const root = path.join(cwd, "openspec");
    await mkdir(path.join(outside, "specs", "auth"), { recursive: true });
    await writeFile(path.join(outside, "secret.md"), "# Secret\n\n## Requirements\n");
    await writeFile(path.join(outside, "meta.yaml"), "schema: secret\n");
    await writeFile(path.join(outside, "specs", "auth", "spec.md"), "## ADDED Requirements\n");

    await mkdir(path.join(root, "specs", "real"), { recursive: true });
    await writeFile(path.join(root, "specs", "real", "spec.md"), "# Real\n\n## Requirements\n");
    await symlink(outside, path.join(root, "specs", "linked-dir"));

    await mkdir(path.join(root, "specs", "linked-spec"), { recursive: true });
    await symlink(path.join(outside, "secret.md"), path.join(root, "specs", "linked-spec", "spec.md"));

    await mkdir(path.join(root, "specs", "linked-id"), { recursive: true });
    await symlink(path.join(outside, "secret.md"), path.join(root, "specs", "linked-id", "linked-id.md"));

    await mkdir(path.join(root, "specs", "linked-fallback"), { recursive: true });
    await symlink(path.join(outside, "secret.md"), path.join(root, "specs", "linked-fallback", "notes.md"));

    await mkdir(path.join(root, "specs", "linked-intra"), { recursive: true });
    await symlink(path.join("..", "real", "spec.md"), path.join(root, "specs", "linked-intra", "spec.md"));

    await mkdir(path.join(root, "changes", "archive"), { recursive: true });
    await symlink(outside, path.join(root, "changes", "linked-change"));
    await symlink(outside, path.join(root, "changes", "archive", "2026-10-01-linked"));

    const realChange = path.join(root, "changes", "real-change");
    await mkdir(path.join(realChange, "specs"), { recursive: true });
    await writeFile(path.join(realChange, "proposal.md"), "## Why\nKeep real files.\n");
    await symlink(path.join(outside, "secret.md"), path.join(realChange, "design.md"));
    await symlink(path.join(outside, "meta.yaml"), path.join(realChange, ".openspec.yaml"));
    await symlink(path.join(outside, "specs", "auth"), path.join(realChange, "specs", "auth"));

    const result = await scan(cwd);
    assert.deepEqual(
      result.specs.map((s) => s.id),
      ["real"],
    );
    assert.deepEqual(
      result.changes.map((c) => c.id),
      ["real-change"],
    );

    assert.equal((await readSpec(cwd, "real")).title, "Real");
    await assert.rejects(readSpec(cwd, "linked-dir"));
    await assert.rejects(readSpec(cwd, "linked-spec"));
    await assert.rejects(readSpec(cwd, "linked-id"));
    await assert.rejects(readSpec(cwd, "linked-fallback"));
    await assert.rejects(readSpec(cwd, "linked-intra"));

    await assert.rejects(readChange(cwd, "linked-change", false));
    await assert.rejects(readChange(cwd, "2026-10-01-linked", true));

    const loaded = await readChange(cwd, "real-change", false);
    assert.deepEqual(
      loaded.artifacts.map((a) => a.path),
      ["proposal.md"],
    );
    assert.equal(loaded.meta, null);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("symlinked intermediate containers (specs, changes, archive) are refused", async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), "paseo-openspec-symcontainer-"));
  try {
    const outside = path.join(tmp, "outside");
    const cwd = path.join(tmp, "workspace");
    const root = path.join(cwd, "openspec");
    await mkdir(path.join(outside, "specs", "auth"), { recursive: true });
    await writeFile(path.join(outside, "specs", "auth", "spec.md"), "# Auth\n\n## Requirements\n");
    await mkdir(path.join(outside, "changes", "add-sso"), { recursive: true });
    await writeFile(path.join(outside, "changes", "add-sso", "proposal.md"), "# Proposal\n");
    await mkdir(path.join(outside, "archive", "2026-10-01-old"), { recursive: true });
    await writeFile(path.join(outside, "archive", "2026-10-01-old", "proposal.md"), "# Old\n");

    await mkdir(root, { recursive: true });
    await symlink(path.join(outside, "specs"), path.join(root, "specs"));
    await symlink(path.join(outside, "changes"), path.join(root, "changes"));

    let result = await scan(cwd);
    assert.deepEqual(result.specs, []);
    assert.deepEqual(result.changes, []);
    await assert.rejects(readSpec(cwd, "auth"));
    await assert.rejects(readChange(cwd, "add-sso", false));

    await rm(path.join(root, "changes"));
    await mkdir(path.join(root, "changes"), { recursive: true });
    await symlink(path.join(outside, "archive"), path.join(root, "changes", "archive"));

    result = await scan(cwd);
    assert.deepEqual(result.changes, []);
    await assert.rejects(readChange(cwd, "2026-10-01-old", true));
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("tasks: multi-line items keep their detail and section notes", async () => {
  const raw = await readFile(path.join(workspace, "multiline-tasks.md"), "utf8");
  const tasks = parseTasks(raw);
  assert.equal(tasks.total, 5);
  assert.equal(tasks.done, 3);
  const [pre, backend] = tasks.sections;
  assert.equal(pre.items[0].detail, "");
  assert.equal(
    pre.items[1].detail,
    "- `get_session`, `account_mode`\n- `cancel_trade` returning `{status, trade}`\n\nEvidence: checked locally.",
  );
  assert.equal(pre.items[2].detail, "wraps onto a second line");
  assert.equal(pre.notes, "> Finding: needs another change first.");
  assert.deepEqual(backend.items.map((i) => i.text), ["2.1 Fenced detail", "2.1.1 Nested subtask"]);
  assert.match(backend.items[0].detail, /^```sh\n- \[ \] not a task inside a fence\n```$/);
  // Lossless: every non-blank, non-heading line lands in a text, detail, or notes bucket.
  const haystack = tasks.sections
    .flatMap((s) => [s.title, s.notes, ...s.items.flatMap((i) => [i.text, i.detail])])
    .join("\n");
  const missing = raw
    .split("\n")
    .map((l) => l.trim().replace(/^[-*]\s+\[[ xX]\]\s+/, ""))
    .filter((l) => l && !/^#{1,4}\s/.test(l) && !haystack.includes(l));
  assert.deepEqual(missing, []);
});
