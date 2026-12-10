// SPDX-License-Identifier: AGPL-3.0-or-later
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline/promises";
import { pathToFileURL } from "node:url";

const DEFAULT_REPO_URL = "https://github.com/framatsch/paseo-openspec";
const SEMVER_RE = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/;
const REF_LINK_RE = /^\[[^\]]+\]:\s*\S+/;

/**
 * Validate strict X.Y.Z semantic version without leading zeros.
 * @param {string} version
 * @returns {boolean}
 */
export function isValidSemver(version) {
  return SEMVER_RE.test(version);
}

/**
 * Compute updated package.json and package-lock.json contents for a version bump.
 * @param {string} rootDir
 * @param {string} version
 * @param {{ snapshot?: boolean }} [options]
 * @returns {Record<string, string>} Map of relative path -> serialized JSON
 */
export function computeVersionChanges(rootDir, version, { snapshot = false } = {}) {
  if (!isValidSemver(version)) {
    throw new Error(`Invalid version '${version}': expected X.Y.Z without leading zeros`);
  }
  const targetVersion = snapshot ? `${version}-dev.0` : version;
  const changes = {};

  const pkgPath = path.join(rootDir, "package.json");
  if (!fs.existsSync(pkgPath)) {
    throw new Error("package.json is missing");
  }
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  pkg.version = targetVersion;
  changes["package.json"] = `${JSON.stringify(pkg, null, 2)}\n`;

  const lockPath = path.join(rootDir, "package-lock.json");
  if (fs.existsSync(lockPath)) {
    const lock = JSON.parse(fs.readFileSync(lockPath, "utf8"));
    lock.version = targetVersion;
    if (lock.packages && lock.packages[""]) {
      lock.packages[""].version = targetVersion;
    }
    changes["package-lock.json"] = `${JSON.stringify(lock, null, 2)}\n`;
  }

  return changes;
}

/**
 * Rotate CHANGELOG.md [Unreleased] entries into [version] - YYYY-MM-DD and update compare links.
 * @param {string} changelogText
 * @param {string} version
 * @param {{ repoUrl?: string, prevTag?: string | null, today?: string }} [options]
 * @returns {{ content: string, releaseNotes: string }}
 */
export function rotateChangelog(changelogText, version, options = {}) {
  if (!isValidSemver(version)) {
    throw new Error(`Invalid version '${version}': expected X.Y.Z without leading zeros`);
  }
  const lines = changelogText.replace(/\r\n/g, "\n").split("\n");
  if (lines.length > 0 && lines[lines.length - 1] === "") {
    lines.pop();
  }

  const startIdx = lines.findIndex((ln) => ln.trim() === "## [Unreleased]");
  if (startIdx === -1) {
    throw new Error("Could not find '## [Unreleased]' section in CHANGELOG.md");
  }

  let endIdx = lines.length;
  for (let i = startIdx + 1; i < lines.length; i += 1) {
    if (lines[i].startsWith("## [") || REF_LINK_RE.test(lines[i])) {
      endIdx = i;
      break;
    }
  }

  const unreleasedLines = lines.slice(startIdx + 1, endIdx);
  while (unreleasedLines.length > 0 && unreleasedLines[0].trim() === "") unreleasedLines.shift();
  while (unreleasedLines.length > 0 && unreleasedLines[unreleasedLines.length - 1].trim() === "") unreleasedLines.pop();

  if (unreleasedLines.length === 0) {
    throw new Error("[Unreleased] section in CHANGELOG.md is empty. Add entries before releasing.");
  }

  const releaseDate = options.today || new Date().toISOString().slice(0, 10);
  const newSection = [`## [${version}] - ${releaseDate}`, "", ...unreleasedLines, ""];
  const updated = [...lines.slice(0, startIdx + 1), "", ...newSection, ...lines.slice(endIdx)];

  const repoUrl = (options.repoUrl || DEFAULT_REPO_URL).replace(/\/+$/, "");
  const prevTag = options.prevTag ?? null;
  const unreleasedRef = `[unreleased]: ${repoUrl}/compare/v${version}...HEAD`;
  const versionRef =
    prevTag && prevTag !== `v${version}`
      ? `[${version}]: ${repoUrl}/compare/${prevTag}...v${version}`
      : `[${version}]: ${repoUrl}/releases/tag/v${version}`;

  const refIndices = [];
  for (let i = 0; i < updated.length; i += 1) {
    if (REF_LINK_RE.test(updated[i])) refIndices.push(i);
  }

  if (refIndices.length === 0) {
    if (updated.length > 0 && updated[updated.length - 1].trim() !== "") {
      updated.push("");
    }
    updated.push(unreleasedRef, versionRef);
  } else {
    const firstRef = refIndices[0];
    const unreleasedIdx = refIndices.find((i) => updated[i].toLowerCase().startsWith("[unreleased]:"));
    let versionIdx = refIndices.find((i) => updated[i].toLowerCase().startsWith(`[${version.toLowerCase()}]:`));
    let insertAt;
    if (unreleasedIdx !== undefined) {
      updated[unreleasedIdx] = unreleasedRef;
      insertAt = unreleasedIdx + 1;
    } else {
      updated.splice(firstRef, 0, unreleasedRef);
      insertAt = firstRef + 1;
      if (versionIdx !== undefined) versionIdx += 1;
    }
    if (versionIdx !== undefined) {
      updated[versionIdx] = versionRef;
    } else {
      updated.splice(insertAt, 0, versionRef);
    }
  }

  return {
    content: `${updated.join("\n")}\n`,
    releaseNotes: `${unreleasedLines.join("\n")}\n`,
  };
}

/**
 * Return the body of a CHANGELOG.md section (`Unreleased` or `X.Y.Z`) without its heading,
 * trimmed of blank edge lines, or null when the section does not exist.
 * @param {string} changelogText
 * @param {string} name `Unreleased` or a version
 * @returns {string | null}
 */
export function extractChangelogSection(changelogText, name) {
  const lines = changelogText.replace(/\r\n/g, "\n").split("\n");
  const wanted = `## [${name.toLowerCase()}]`;
  const start = lines.findIndex((ln) => ln.trim().toLowerCase() === wanted || ln.trim().toLowerCase().startsWith(`${wanted} - `));
  if (start === -1) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (lines[i].startsWith("## [") || REF_LINK_RE.test(lines[i])) {
      end = i;
      break;
    }
  }
  const body = lines.slice(start + 1, end);
  while (body.length > 0 && body[0].trim() === "") body.shift();
  while (body.length > 0 && body[body.length - 1].trim() === "") body.pop();
  return body.join("\n");
}

/**
 * Split a changelog section into the short summary paragraph written above the first `###`
 * subsection and the categorized entries.
 * @param {string} section
 * @returns {{ summary: string, entries: string }}
 */
export function splitSummary(section) {
  const lines = section.split("\n");
  const first = lines.findIndex((ln) => ln.startsWith("### "));
  if (first === -1) return { summary: section.trim(), entries: "" };
  return {
    summary: lines.slice(0, first).join("\n").trim(),
    entries: lines.slice(first).join("\n").trim(),
  };
}

/**
 * Compose GitHub release notes or a pull request body from a changelog section.
 * @param {{ version: string, section: string, compareUrl?: string | null, checks?: string[], footer?: string | null }} input
 * @returns {string}
 */
export function composeReleaseBody({ version, section, compareUrl = null, checks = [], footer = null }) {
  const { summary, entries } = splitSummary(section);
  const parts = [];
  if (summary) parts.push("## Summary", "", summary, "");
  parts.push(`## What's changed in v${version}`, "", entries || "_No categorized entries._", "");
  if (checks.length > 0) {
    parts.push("## Checks", "", ...checks.map((c) => `- [x] \`${c}\``), "");
  }
  if (compareUrl) parts.push(`**Full changelog**: ${compareUrl}`, "");
  if (footer) parts.push(footer, "");
  return `${parts.join("\n").trimEnd()}\n`;
}

function resolveRepoUrl(rootDir) {
  try {
    const remote = execFileSync("git", ["remote", "get-url", "origin"], {
      cwd: rootDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (remote.startsWith("git@github.com:")) {
      return `https://github.com/${remote.slice("git@github.com:".length).replace(/\.git$/, "")}`;
    }
    if (remote.startsWith("https://")) {
      return remote.replace(/\.git$/, "");
    }
  } catch {
    // Fall back to default URL
  }
  return DEFAULT_REPO_URL;
}

function resolvePreviousTag(rootDir) {
  try {
    const tag = execFileSync("git", ["describe", "--tags", "--abbrev=0"], {
      cwd: rootDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    return tag || null;
  } catch {
    return null;
  }
}

const CHECK_STEPS = [
  ["npm", ["run", "typecheck"]],
  ["npm", ["test"]],
  ["npm", ["run", "test:tools"]],
  ["npm", ["run", "audit:client"]],
  ["node", ["tools/commit-helper.mjs", "--check-headers"]],
];

/** Runs the pre-release checks and returns their command lines for the PR body. */
function runChecks(rootDir) {
  for (const [cmd, args] of CHECK_STEPS) {
    execFileSync(cmd, args, { cwd: rootDir, stdio: "inherit" });
  }
  return CHECK_STEPS.map(([cmd, args]) => [cmd, ...args].join(" "));
}

function git(rootDir, args) {
  return execFileSync("git", args, { cwd: rootDir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

function currentBranch(rootDir) {
  return git(rootDir, ["rev-parse", "--abbrev-ref", "HEAD"]);
}

function tagExists(rootDir, tagName) {
  try {
    git(rootDir, ["rev-parse", "-q", "--verify", `refs/tags/${tagName}`]);
    return true;
  } catch {
    return false;
  }
}

function compareUrlFor(rootDir, version) {
  const prevTag = resolvePreviousTag(rootDir);
  const repoUrl = resolveRepoUrl(rootDir).replace(/\/+$/, "");
  return prevTag && prevTag !== `v${version}` ? `${repoUrl}/compare/${prevTag}...v${version}` : null;
}

async function confirm(question, yes) {
  if (yes) return true;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`${question} [y/N]: `);
  rl.close();
  return answer.trim().toLowerCase() === "y";
}

function withTempFile(name, text, fn) {
  const tmpFile = path.join(os.tmpdir(), `paseo-openspec-${name}-${process.pid}.md`);
  try {
    fs.writeFileSync(tmpFile, text, "utf8");
    return fn(tmpFile);
  } finally {
    fs.rmSync(tmpFile, { force: true });
  }
}

function printHelp() {
  console.log(`Usage: node tools/release-helper.mjs <X.Y.Z> [options]

Modes:
  (none)               Bump package.json/package-lock.json only
  --print-notes        Print release notes composed from CHANGELOG.md ([X.Y.Z] or [Unreleased])
  --pr                 Pull request flow, step 1: run checks, bump, rotate CHANGELOG.md, commit on
                       the current release branch, push it, and open a PR to main
  --publish            Pull request flow, step 2 (after the merge, on main): tag vX.Y.Z on HEAD,
                       push the tag, and create the GitHub release from CHANGELOG.md
  --release            Direct flow: run checks, rotate CHANGELOG.md, commit, tag vX.Y.Z, and push

Options:
  --snapshot           Use <X.Y.Z>-dev.0 version suffix (bump only)
  --dry-run            Preview planned changes without writing or running git/gh
  --gh-release         Create GitHub release via 'gh' (with --release)
  --base <branch>      PR base branch for --pr (default: main)
  --footer <text>      Text appended to the PR body (e.g. attribution)
  --yes                Skip interactive confirmations before pushing/tagging
  --notes <text>       Override release notes for --gh-release/--publish
  --notes-file <path>  Read release notes from file for --gh-release/--publish
  --allow-no-summary   Allow a release without a summary paragraph in the changelog section
  --skip-checks        Skip pre-release npm/header checks
  --help               Show this help`);
}

function parseArgs(argv) {
  const opts = {
    version: null,
    snapshot: false,
    dryRun: false,
    release: false,
    pr: false,
    publish: false,
    printNotes: false,
    ghRelease: false,
    yes: false,
    skipChecks: false,
    allowNoSummary: false,
    base: "main",
    footer: null,
    notes: null,
    notesFile: null,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") opts.help = true;
    else if (arg === "--snapshot") opts.snapshot = true;
    else if (arg === "--dry-run") opts.dryRun = true;
    else if (arg === "--release") opts.release = true;
    else if (arg === "--pr") opts.pr = true;
    else if (arg === "--publish") opts.publish = true;
    else if (arg === "--print-notes") opts.printNotes = true;
    else if (arg === "--gh-release") opts.ghRelease = true;
    else if (arg === "--yes") opts.yes = true;
    else if (arg === "--skip-checks") opts.skipChecks = true;
    else if (arg === "--allow-no-summary") opts.allowNoSummary = true;
    else if (arg === "--base") opts.base = argv[++i] ?? "";
    else if (arg === "--footer") opts.footer = argv[++i] ?? "";
    else if (arg === "--notes") opts.notes = argv[++i] ?? "";
    else if (arg === "--notes-file") opts.notesFile = argv[++i] ?? "";
    else if (!arg.startsWith("-") && !opts.version) opts.version = arg;
    else throw new Error(`Unknown or unexpected argument: ${arg}`);
  }
  return opts;
}

function readChangelog(rootDir) {
  const changelogPath = path.join(rootDir, "CHANGELOG.md");
  if (!fs.existsSync(changelogPath)) throw new Error("CHANGELOG.md is missing");
  return fs.readFileSync(changelogPath, "utf8");
}

function requireSummary(section, opts, where) {
  if (opts.allowNoSummary || splitSummary(section).summary) return;
  throw new Error(
    `${where} has no summary paragraph. Add 1-3 sentences above the first '###' subsection ` +
      "describing what changed for users, or pass --allow-no-summary.",
  );
}

function releaseNotesFor(rootDir, opts, section) {
  if (opts.notesFile) return fs.readFileSync(path.resolve(rootDir, opts.notesFile), "utf8");
  if (opts.notes !== null) return opts.notes;
  return composeReleaseBody({ version: opts.version, section, compareUrl: compareUrlFor(rootDir, opts.version) });
}

/** Step 1 of the PR flow: release commit on a branch plus pull request. */
async function runPr(rootDir, opts) {
  const tagName = `v${opts.version}`;
  const branch = currentBranch(rootDir);
  if (branch === opts.base || branch === "HEAD") {
    throw new Error(`Run --pr on a release branch, not '${branch}' (e.g. git switch -c release/${tagName}).`);
  }
  if (tagExists(rootDir, tagName)) throw new Error(`Tag ${tagName} already exists.`);
  const changelog = readChangelog(rootDir);
  const unreleased = extractChangelogSection(changelog, "Unreleased");
  if (!unreleased) throw new Error("[Unreleased] section in CHANGELOG.md is empty. Add entries before releasing.");
  requireSummary(unreleased, opts, "[Unreleased]");

  const changes = computeVersionChanges(rootDir, opts.version);
  const rotated = rotateChangelog(changelog, opts.version, {
    repoUrl: resolveRepoUrl(rootDir),
    prevTag: resolvePreviousTag(rootDir),
  });
  changes["CHANGELOG.md"] = rotated.content;
  const title = `📦 ci: release ${tagName}`;

  for (const rel of Object.keys(changes)) console.log(`${opts.dryRun ? "Would update" : "Updating"} ${rel}`);
  if (opts.dryRun) {
    const body = composeReleaseBody({
      version: opts.version,
      section: unreleased,
      compareUrl: compareUrlFor(rootDir, opts.version),
      checks: opts.skipChecks ? [] : CHECK_STEPS.map(([cmd, args]) => [cmd, ...args].join(" ")),
      footer: opts.footer,
    });
    console.log(`\nWould commit '${title}' on '${branch}', push it, and open a PR to '${opts.base}':\n`);
    console.log(body.trimEnd());
    return 0;
  }

  const checks = opts.skipChecks ? [] : runChecks(rootDir);
  for (const [rel, content] of Object.entries(changes)) fs.writeFileSync(path.join(rootDir, rel), content, "utf8");
  execFileSync("git", ["add", ...Object.keys(changes)], { cwd: rootDir, stdio: "inherit" });
  execFileSync("git", ["commit", "-m", title], { cwd: rootDir, stdio: "inherit" });

  if (!(await confirm(`Push '${branch}' to origin and open a PR to '${opts.base}'?`, opts.yes))) {
    console.log("Committed locally; stopped before pushing.");
    return 0;
  }
  execFileSync("git", ["push", "-u", "origin", branch], { cwd: rootDir, stdio: "inherit" });
  const body = composeReleaseBody({
    version: opts.version,
    section: unreleased,
    compareUrl: compareUrlFor(rootDir, opts.version),
    checks,
    footer: opts.footer,
  });
  withTempFile(`pr-${opts.version}`, body, (file) =>
    execFileSync(
      "gh",
      ["pr", "create", "--base", opts.base, "--head", branch, "--title", title, "--body-file", file],
      { cwd: rootDir, stdio: "inherit" },
    ),
  );
  console.log(`\nAfter the PR is merged: git switch ${opts.base} && git pull --ff-only && node tools/release-helper.mjs ${opts.version} --publish`);
  return 0;
}

/** Step 2 of the PR flow: tag the merged release on the base branch and publish the GitHub release. */
async function runPublish(rootDir, opts) {
  const tagName = `v${opts.version}`;
  const branch = currentBranch(rootDir);
  if (branch !== opts.base) throw new Error(`Run --publish on '${opts.base}' after merging the release PR (now on '${branch}').`);
  if (git(rootDir, ["status", "--porcelain", "--untracked-files=no"])) throw new Error("Working tree has uncommitted changes.");
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
  if (pkg.version !== opts.version) {
    throw new Error(`package.json is at ${pkg.version}, not ${opts.version}. Is the release PR merged and pulled?`);
  }
  if (tagExists(rootDir, tagName)) throw new Error(`Tag ${tagName} already exists.`);
  const section = extractChangelogSection(readChangelog(rootDir), opts.version);
  if (!section) throw new Error(`CHANGELOG.md has no [${opts.version}] section.`);
  requireSummary(section, opts, `[${opts.version}]`);
  const notes = releaseNotesFor(rootDir, opts, section);

  if (opts.dryRun) {
    console.log(`Would tag ${tagName} on ${git(rootDir, ["rev-parse", "--short", "HEAD"])}, push it, and create the GitHub release:\n`);
    console.log(notes.trimEnd());
    return 0;
  }
  if (!(await confirm(`Create annotated tag '${tagName}', push it, and publish the GitHub release?`, opts.yes))) {
    console.log("Aborted before tagging.");
    return 0;
  }
  execFileSync("git", ["tag", "-a", tagName, "-m", tagName], { cwd: rootDir, stdio: "inherit" });
  execFileSync("git", ["push", "origin", tagName], { cwd: rootDir, stdio: "inherit" });
  withTempFile(`release-${opts.version}`, notes, (file) =>
    execFileSync("gh", ["release", "create", tagName, "--title", tagName, "--notes-file", file], {
      cwd: rootDir,
      stdio: "inherit",
    }),
  );
  return 0;
}

async function runCli(argv) {
  const rootDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (err) {
    console.error(err.message);
    printHelp();
    return 1;
  }

  if (opts.help || !opts.version) {
    printHelp();
    return opts.help ? 0 : 1;
  }
  if (!isValidSemver(opts.version)) {
    console.error("Version must be X.Y.Z without leading zeros.");
    return 1;
  }
  const modes = [opts.release, opts.pr, opts.publish, opts.printNotes].filter(Boolean).length;
  if (modes > 1) {
    console.error("--release, --pr, --publish and --print-notes cannot be combined.");
    return 1;
  }
  if (opts.snapshot && modes > 0) {
    console.error("--snapshot only applies to a plain version bump.");
    return 1;
  }
  if (opts.ghRelease && !opts.release) {
    console.error("--gh-release requires --release (--publish always creates the GitHub release).");
    return 1;
  }

  try {
    if (opts.printNotes) {
      const changelog = readChangelog(rootDir);
      const section = extractChangelogSection(changelog, opts.version) ?? extractChangelogSection(changelog, "Unreleased");
      if (!section) throw new Error(`CHANGELOG.md has neither [${opts.version}] nor entries under [Unreleased].`);
      console.log(composeReleaseBody({ version: opts.version, section, compareUrl: compareUrlFor(rootDir, opts.version) }).trimEnd());
      return 0;
    }
    if (opts.pr) return await runPr(rootDir, opts);
    if (opts.publish) return await runPublish(rootDir, opts);
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    return 1;
  }

  let changes;
  let section = "";
  try {
    changes = computeVersionChanges(rootDir, opts.version, { snapshot: opts.snapshot });
    if (opts.release) {
      const changelog = readChangelog(rootDir);
      const rotated = rotateChangelog(changelog, opts.version, {
        repoUrl: resolveRepoUrl(rootDir),
        prevTag: resolvePreviousTag(rootDir),
      });
      changes["CHANGELOG.md"] = rotated.content;
      section = rotated.releaseNotes.trimEnd();
      if (opts.ghRelease) requireSummary(section, opts, "[Unreleased]");
    }
  } catch (err) {
    console.error(err.message);
    return 1;
  }

  for (const rel of Object.keys(changes)) {
    console.log(`${opts.dryRun ? "Would update" : "Updating"} ${rel}`);
  }
  if (opts.dryRun) {
    if (opts.release) {
      console.log("\nRelease notes preview:\n" + releaseNotesFor(rootDir, opts, section).trimEnd());
    }
    return 0;
  }

  if (opts.release && !opts.skipChecks) {
    runChecks(rootDir);
  }

  for (const [rel, content] of Object.entries(changes)) {
    fs.writeFileSync(path.join(rootDir, rel), content, "utf8");
  }

  if (!opts.release) {
    return 0;
  }

  const tagName = `v${opts.version}`;
  execFileSync("git", ["add", ...Object.keys(changes)], { cwd: rootDir, stdio: "inherit" });
  execFileSync("git", ["commit", "-m", `📦 ci: release ${tagName}`], { cwd: rootDir, stdio: "inherit" });

  if (!(await confirm(`Create annotated tag '${tagName}' and push to origin?`, opts.yes))) {
    console.log("Aborted before tagging/pushing.");
    return 0;
  }

  execFileSync("git", ["tag", "-a", tagName, "-m", tagName], { cwd: rootDir, stdio: "inherit" });
  execFileSync("git", ["push", "origin", "HEAD"], { cwd: rootDir, stdio: "inherit" });
  execFileSync("git", ["push", "origin", tagName], { cwd: rootDir, stdio: "inherit" });

  if (opts.ghRelease) {
    const notes = releaseNotesFor(rootDir, opts, section);
    withTempFile(`release-${opts.version}`, notes, (file) =>
      execFileSync("gh", ["release", "create", tagName, "--title", tagName, "--notes-file", file], {
        cwd: rootDir,
        stdio: "inherit",
      }),
    );
  }

  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli(process.argv.slice(2))
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
