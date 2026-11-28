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

function runChecks(rootDir) {
  const steps = [
    ["npm", ["run", "typecheck"]],
    ["npm", ["test"]],
    ["npm", ["run", "test:tools"]],
    ["npm", ["run", "audit:client"]],
    ["node", ["tools/commit-helper.mjs", "--check-headers"]],
  ];
  for (const [cmd, args] of steps) {
    execFileSync(cmd, args, { cwd: rootDir, stdio: "inherit" });
  }
}

function printHelp() {
  console.log(`Usage: node tools/release-helper.mjs <X.Y.Z> [options]

Options:
  --snapshot           Use <X.Y.Z>-dev.0 version suffix
  --dry-run            Preview planned changes without writing or running git/gh
  --release            Run checks, rotate CHANGELOG.md, commit, tag vX.Y.Z, and push
  --gh-release         Create GitHub release via 'gh' (requires --release)
  --yes                Skip interactive confirmation before tagging/pushing
  --notes <text>       Override release notes for --gh-release
  --notes-file <path>  Read release notes from file for --gh-release
  --skip-checks        Skip pre-release npm/header checks during --release
  --help               Show this help`);
}

function parseArgs(argv) {
  const opts = {
    version: null,
    snapshot: false,
    dryRun: false,
    release: false,
    ghRelease: false,
    yes: false,
    skipChecks: false,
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
    else if (arg === "--gh-release") opts.ghRelease = true;
    else if (arg === "--yes") opts.yes = true;
    else if (arg === "--skip-checks") opts.skipChecks = true;
    else if (arg === "--notes") opts.notes = argv[++i] ?? "";
    else if (arg === "--notes-file") opts.notesFile = argv[++i] ?? "";
    else if (!arg.startsWith("-") && !opts.version) opts.version = arg;
    else throw new Error(`Unknown or unexpected argument: ${arg}`);
  }
  return opts;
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
  if (opts.release && opts.snapshot) {
    console.error("--release and --snapshot cannot be combined.");
    return 1;
  }
  if (opts.ghRelease && !opts.release) {
    console.error("--gh-release requires --release.");
    return 1;
  }

  let changes;
  let releaseNotes = "";
  try {
    changes = computeVersionChanges(rootDir, opts.version, { snapshot: opts.snapshot });
    if (opts.release) {
      const changelogPath = path.join(rootDir, "CHANGELOG.md");
      if (!fs.existsSync(changelogPath)) throw new Error("CHANGELOG.md is missing");
      const rotated = rotateChangelog(fs.readFileSync(changelogPath, "utf8"), opts.version, {
        repoUrl: resolveRepoUrl(rootDir),
        prevTag: resolvePreviousTag(rootDir),
      });
      changes["CHANGELOG.md"] = rotated.content;
      releaseNotes = rotated.releaseNotes;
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
      console.log("\nRelease notes preview:\n" + releaseNotes.trimEnd());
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

  if (!opts.yes) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question(`Create annotated tag '${tagName}' and push to origin? [y/N]: `);
    rl.close();
    if (answer.trim().toLowerCase() !== "y") {
      console.log("Aborted before tagging/pushing.");
      return 0;
    }
  }

  execFileSync("git", ["tag", "-a", tagName, "-m", tagName], { cwd: rootDir, stdio: "inherit" });
  execFileSync("git", ["push", "origin", "HEAD"], { cwd: rootDir, stdio: "inherit" });
  execFileSync("git", ["push", "origin", tagName], { cwd: rootDir, stdio: "inherit" });

  if (opts.ghRelease) {
    const notesText = opts.notesFile
      ? fs.readFileSync(path.resolve(rootDir, opts.notesFile), "utf8")
      : (opts.notes ?? releaseNotes);
    const tmpFile = path.join(os.tmpdir(), `paseo-openspec-release-${opts.version}-${process.pid}.md`);
    try {
      fs.writeFileSync(tmpFile, notesText, "utf8");
      execFileSync(
        "gh",
        ["release", "create", tagName, "--title", tagName, "--notes-file", tmpFile],
        { cwd: rootDir, stdio: "inherit" },
      );
    } finally {
      fs.rmSync(tmpFile, { force: true });
    }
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
