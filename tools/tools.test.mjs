// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  SPDX_HEADER,
  auditClient,
  checkHeaders,
  suggestCategory,
  validateCommitMessage,
} from "./commit-helper.mjs";
import {
  composeReleaseBody,
  computeVersionChanges,
  extractChangelogSection,
  isValidSemver,
  rotateChangelog,
  splitSummary,
} from "./release-helper.mjs";

function withTempDir(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "paseo-openspec-tools-"));
  try {
    return fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("validateCommitMessage accepts valid emoji + category format", () => {
  assert.deepEqual(validateCommitMessage("✨ feat: add cross-IDE agent harness"), { valid: true, issues: [] });
  assert.deepEqual(validateCommitMessage("🖥️ client: render compact outline drawer\n\nImproves phone UX."), {
    valid: true,
    issues: [],
  });
});

test("validateCommitMessage rejects invalid messages", () => {
  assert.equal(validateCommitMessage("").valid, false);
  assert.equal(validateCommitMessage("add feature without emoji").valid, false);
  assert.equal(validateCommitMessage("✨ unknown: something").valid, false);
  assert.equal(validateCommitMessage("🔧 feat: wrong emoji for feat").valid, false);
  assert.equal(validateCommitMessage("✨ fix: a").valid, false);
  assert.equal(validateCommitMessage(`✨ feat: ${"x".repeat(100)}`).valid, false);
});

test("suggestCategory maps project paths accurately", () => {
  assert.equal(suggestCategory(["client/screen.tsx"]), "client");
  assert.equal(suggestCategory(["server/scan.ts"]), "server");
  assert.equal(suggestCategory(["shared/rpc.ts"]), "shared");
  assert.equal(suggestCategory(["server/parse.test.ts"]), "test");
  assert.equal(suggestCategory(["AGENTS.md"]), "docs");
});

test("checkHeaders detects missing SPDX headers on temp fixtures", () => {
  withTempDir((dir) => {
    fs.mkdirSync(path.join(dir, "client"), { recursive: true });
    fs.writeFileSync(path.join(dir, "client/ok.ts"), `${SPDX_HEADER}\nexport const ok = 1;\n`);
    fs.writeFileSync(path.join(dir, "client/bad.tsx"), `export const bad = 1;\n`);
    assert.deepEqual(checkHeaders(dir), ["client/bad.tsx"]);
  });
});

test("auditClient flags DOM/HTML patterns, ignores client/web.ts and TS generics", () => {
  withTempDir((dir) => {
    fs.mkdirSync(path.join(dir, "client"), { recursive: true });
    fs.writeFileSync(path.join(dir, "index.client.tsx"), `${SPDX_HEADER}\nexport default function c() {}\n`);
    fs.writeFileSync(path.join(dir, "index.server.ts"), `${SPDX_HEADER}\nexport default function s() {}\n`);
    fs.writeFileSync(
      path.join(dir, "client/good.tsx"),
      `${SPDX_HEADER}\nconst s = new Set<string>();\nexport type T = ReturnType<typeof make>;\nexport const x = () => <View />;\n`,
    );
    fs.writeFileSync(
      path.join(dir, "client/web.ts"),
      `${SPDX_HEADER}\nexport const w = () => document.title;\n`,
    );
    assert.deepEqual(auditClient(dir), { rootViolations: [], clientFindings: [] });

    fs.writeFileSync(
      path.join(dir, "client/bad.tsx"),
      `${SPDX_HEADER}\nconst el = <div className="x" onClick={() => window.alert(1)} />;\n`,
    );
    fs.writeFileSync(path.join(dir, "stray.ts"), `${SPDX_HEADER}\n`);
    const result = auditClient(dir);
    assert.deepEqual(result.rootViolations, ["stray.ts"]);
    assert.equal(result.clientFindings.length, 3);
  });
});

test("isValidSemver validates strict X.Y.Z without leading zeros", () => {
  assert.equal(isValidSemver("0.2.0"), true);
  assert.equal(isValidSemver("1.10.3"), true);
  assert.equal(isValidSemver("v0.2.0"), false);
  assert.equal(isValidSemver("01.0.0"), false);
  assert.equal(isValidSemver("1.2"), false);
});

test("computeVersionChanges updates package.json and package-lock.json", () => {
  withTempDir((dir) => {
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "p", version: "0.1.0" }, null, 2));
    fs.writeFileSync(
      path.join(dir, "package-lock.json"),
      JSON.stringify({ name: "p", version: "0.1.0", packages: { "": { name: "p", version: "0.1.0" } } }, null, 2),
    );

    const releaseChanges = computeVersionChanges(dir, "0.2.0");
    assert.equal(JSON.parse(releaseChanges["package.json"]).version, "0.2.0");
    const lock = JSON.parse(releaseChanges["package-lock.json"]);
    assert.equal(lock.version, "0.2.0");
    assert.equal(lock.packages[""].version, "0.2.0");

    const snapChanges = computeVersionChanges(dir, "0.2.0", { snapshot: true });
    assert.equal(JSON.parse(snapChanges["package.json"]).version, "0.2.0-dev.0");
  });
});

test("rotateChangelog moves Unreleased entries into new version and rejects empty Unreleased", () => {
  const initial = `# Changelog

## [Unreleased]

### Added

- [client] Keyboard navigation in timeline.

## [0.1.0] - 2026-11-27

### Added

- Initial release.

[unreleased]: https://github.com/framatsch/paseo-openspec/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/framatsch/paseo-openspec/releases/tag/v0.1.0
`;

  const { content, releaseNotes } = rotateChangelog(initial, "0.2.0", {
    repoUrl: "https://github.com/framatsch/paseo-openspec",
    prevTag: "v0.1.0",
    today: "2026-11-28",
  });

  assert.match(content, /## \[Unreleased\]\n\n## \[0\.2\.0\] - 2026-11-28/);
  assert.match(content, /## \[0\.1\.0\] - 2026-11-27/);
  assert.match(content, /\[unreleased\]: https:\/\/github\.com\/framatsch\/paseo-openspec\/compare\/v0\.2\.0\.\.\.HEAD/);
  assert.match(content, /\[0\.2\.0\]: https:\/\/github\.com\/framatsch\/paseo-openspec\/compare\/v0\.1\.0\.\.\.v0\.2\.0/);
  assert.equal(releaseNotes, "### Added\n\n- [client] Keyboard navigation in timeline.\n");

  assert.throws(() => rotateChangelog(content, "0.3.0"), /empty/i);
});

const SAMPLE_CHANGELOG = `# Changelog

## [Unreleased]

Worktree switcher for multi-worktree projects.

### Added

- [client] Switcher.

## [0.7.1] - 2026-12-09

### Fixed

- [client] Inline Markdown.

[unreleased]: https://github.com/framatsch/paseo-openspec/compare/v0.7.1...HEAD
[0.7.1]: https://github.com/framatsch/paseo-openspec/compare/v0.7.0...v0.7.1
`;

test("extractChangelogSection finds Unreleased and dated version sections", () => {
  assert.equal(
    extractChangelogSection(SAMPLE_CHANGELOG, "Unreleased"),
    "Worktree switcher for multi-worktree projects.\n\n### Added\n\n- [client] Switcher.",
  );
  assert.equal(extractChangelogSection(SAMPLE_CHANGELOG, "0.7.1"), "### Fixed\n\n- [client] Inline Markdown.");
  assert.equal(extractChangelogSection(SAMPLE_CHANGELOG, "9.9.9"), null);
});

test("splitSummary separates the lead paragraph from categorized entries", () => {
  const { summary, entries } = splitSummary(extractChangelogSection(SAMPLE_CHANGELOG, "Unreleased"));
  assert.equal(summary, "Worktree switcher for multi-worktree projects.");
  assert.equal(entries, "### Added\n\n- [client] Switcher.");
  assert.equal(splitSummary("### Fixed\n\n- x").summary, "");
});

test("composeReleaseBody renders summary, changes, checks, compare link and footer", () => {
  const body = composeReleaseBody({
    version: "0.8.0",
    section: extractChangelogSection(SAMPLE_CHANGELOG, "Unreleased"),
    compareUrl: "https://example.test/compare/v0.7.1...v0.8.0",
    checks: ["npm test"],
    footer: "Generated by a tool",
  });
  assert.match(body, /^## Summary\n\nWorktree switcher for multi-worktree projects\.\n/);
  assert.match(body, /## What's changed in v0\.8\.0\n\n### Added\n\n- \[client\] Switcher\./);
  assert.match(body, /## Checks\n\n- \[x\] `npm test`/);
  assert.match(body, /\*\*Full changelog\*\*: https:\/\/example\.test\/compare\/v0\.7\.1\.\.\.v0\.8\.0/);
  assert.ok(body.trimEnd().endsWith("Generated by a tool"));

  const plain = composeReleaseBody({ version: "0.7.1", section: extractChangelogSection(SAMPLE_CHANGELOG, "0.7.1") });
  assert.ok(!plain.includes("## Summary"));
  assert.ok(!plain.includes("## Checks"));
});

test("rotateChangelog keeps the summary paragraph inside the released section", () => {
  const { content } = rotateChangelog(SAMPLE_CHANGELOG, "0.8.0", { today: "2026-12-10", prevTag: "v0.7.1" });
  assert.equal(
    splitSummary(extractChangelogSection(content, "0.8.0")).summary,
    "Worktree switcher for multi-worktree projects.",
  );
  assert.equal(extractChangelogSection(content, "Unreleased"), "");
});
