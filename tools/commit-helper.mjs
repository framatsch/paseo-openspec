// SPDX-License-Identifier: AGPL-3.0-or-later
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const SPDX_HEADER = "// SPDX-License-Identifier: AGPL-3.0-or-later";

export const CATEGORIES = {
  feat: {
    emoji: "✨",
    patterns: ["index.client.tsx", "index.server.ts", "feat", "overview", "timeline", "graph", "validation"],
    description: "New plugin capability or user-facing feature",
    changelog: "Added",
  },
  fix: {
    emoji: "🔧",
    patterns: ["fix", "bug", "error", "fallback", "crlf"],
    description: "Bug fix in any runtime layer",
    changelog: "Fixed",
  },
  client: {
    emoji: "🖥️",
    patterns: ["client/", "index.client.tsx", "styles.ts", "screen.tsx", "detail"],
    description: "React Native UI, views, graph, timeline, styles",
    changelog: "Changed",
  },
  server: {
    emoji: "⚙️",
    patterns: ["server/", "index.server.ts", "parse.ts", "scan.ts", "watch.ts", "validate.ts", "dates.ts"],
    description: "Daemon scan, parser, git dates, validator, watcher",
    changelog: "Changed",
  },
  shared: {
    emoji: "🧩",
    patterns: ["shared/", "rpc.ts", "model.ts", "force.ts", "collide.ts", "graph.ts"],
    description: "Zod RPC/subscription contracts, pure layout/graph math",
    changelog: "Changed",
  },
  test: {
    emoji: "🧪",
    patterns: [".test.ts", ".test.mjs", "__fixtures__/"],
    description: "Fixtures and tests",
    changelog: "Changed",
  },
  docs: {
    emoji: "📝",
    patterns: ["AGENTS.md", "CLAUDE.md", "README.md", "CHANGELOG.md", "OVERVIEW.md", ".agents/", "SKILL.md", ".md"],
    description: "Documentation, changelog, agents, and skills",
    changelog: "Changed",
  },
  ci: {
    emoji: "📦",
    patterns: [".github/", "package.json", "package-lock.json", "paseo-plugin.json", "tsconfig", "tools/", ".gitignore"],
    description: "Workflows, manifests, tooling, and config",
    changelog: "Changed",
  },
  security: {
    emoji: "🔒",
    patterns: ["entryId", "child(", "traversal", "security", "SPDX", "LICENSE"],
    description: "Path traversal, input validation, read-only/license checks",
    changelog: "Security",
  },
};

const SOURCE_EXTENSIONS = new Set([".ts", ".tsx", ".mjs"]);
const HEADER_SKIP_DIRS = new Set([".git", "node_modules", "coverage", ".claude"]);
const CLIENT_ALLOWED_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx"]);
const DOM_GLOBAL_RE = /\b(?:document|window|localStorage|navigator)\./;
const WEB_ATTR_RE = /\b(?:className|onClick)=/;
const HTML_TAG_RE = /(?:^|[\s(=?:,{[\n])<([a-z][a-z0-9]*)(?=[\s/>])/g;

/**
 * Validate a commit message against `<emoji> <category>: <title>`.
 * @param {string} message
 * @returns {{ valid: boolean, issues: string[] }}
 */
export function validateCommitMessage(message) {
  const issues = [];
  const firstLine = (message ?? "").split(/\r?\n/, 1)[0].trim();

  if (!firstLine) {
    return { valid: false, issues: ["Empty commit message"] };
  }

  if (firstLine.length < 10) {
    issues.push("Commit message too short (< 10 characters)");
  }
  if (firstLine.length > 100) {
    issues.push("Commit message too long (> 100 characters)");
  }

  const match = /^(\S+)\s+([a-z]+):\s+(.+)$/u.exec(firstLine);
  if (!match) {
    issues.push("Expected format '<emoji> <category>: <concise title>'");
    return { valid: false, issues };
  }

  const [, emoji, category, title] = match;
  const spec = CATEGORIES[category];
  if (!spec) {
    issues.push(`Unknown category '${category}' (expected: ${Object.keys(CATEGORIES).join(", ")})`);
  } else if (spec.emoji !== emoji) {
    issues.push(`Category '${category}' requires emoji '${spec.emoji}', got '${emoji}'`);
  }

  if (!title.trim()) {
    issues.push("Missing title after ':'");
  }

  return { valid: issues.length === 0, issues };
}

/**
 * Suggest the most fitting commit category from changed paths and diff text.
 * @param {string[]} changedPaths
 * @param {string} [diffText=""]
 * @returns {string}
 */
export function suggestCategory(changedPaths, diffText = "") {
  if (
    changedPaths.length > 0 &&
    changedPaths.every((p) => /\.test\.[a-z]+$|__fixtures__\//i.test(p))
  ) {
    return "test";
  }

  const haystack = `${changedPaths.join(" ")} ${diffText}`;
  let bestCategory = "docs";
  let bestScore = 0;

  for (const [category, info] of Object.entries(CATEGORIES)) {
    let score = 0;
    for (const pattern of info.patterns) {
      if (haystack.includes(pattern)) {
        score += changedPaths.some((p) => p.includes(pattern)) ? 2 : 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestCategory = category;
    }
  }

  return bestCategory;
}

function collectSourceFiles(dir, rootDir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (HEADER_SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    const rel = path.relative(rootDir, full).replaceAll(path.sep, "/");
    if (rel === "server/__fixtures__" || rel.startsWith("server/__fixtures__/")) continue;
    if (entry.isDirectory()) {
      collectSourceFiles(full, rootDir, out);
    } else if (entry.isFile() && SOURCE_EXTENSIONS.has(path.extname(entry.name))) {
      out.push(rel);
    }
  }
}

/**
 * Check that every .ts, .tsx, and .mjs file starts with SPDX_HEADER.
 * @param {string} rootDir
 * @param {string[]} [explicitPaths]
 * @returns {string[]} Relative paths missing the SPDX header
 */
export function checkHeaders(rootDir, explicitPaths = []) {
  const candidates = [];
  if (explicitPaths.length > 0) {
    for (const p of explicitPaths) {
      const abs = path.resolve(rootDir, p);
      if (!fs.existsSync(abs)) continue;
      if (SOURCE_EXTENSIONS.has(path.extname(abs))) {
        candidates.push(path.relative(rootDir, abs).replaceAll(path.sep, "/"));
      }
    }
  } else {
    collectSourceFiles(rootDir, rootDir, candidates);
  }

  const missing = [];
  for (const rel of candidates.sort()) {
    const content = fs.readFileSync(path.join(rootDir, rel), "utf8");
    const lines = content.split(/\r?\n/);
    const firstNonShebang = lines[0]?.startsWith("#!") ? lines[1] : lines[0];
    if (firstNonShebang !== SPDX_HEADER) {
      missing.push(rel);
    }
  }
  return missing;
}

/**
 * Prepend SPDX_HEADER to files missing it.
 * @param {string} rootDir
 * @param {string[]} targetPaths
 * @returns {string[]} Relative paths updated
 */
export function fixHeaders(rootDir, targetPaths) {
  const missing = checkHeaders(rootDir, targetPaths);
  for (const rel of missing) {
    const abs = path.join(rootDir, rel);
    const content = fs.readFileSync(abs, "utf8");
    const eol = content.includes("\r\n") ? "\r\n" : "\n";
    if (content.startsWith("#!")) {
      const idx = content.indexOf("\n");
      const head = idx === -1 ? content : content.slice(0, idx + 1);
      const rest = idx === -1 ? "" : content.slice(idx + 1);
      fs.writeFileSync(abs, `${head}${SPDX_HEADER}${eol}${rest}`, "utf8");
    } else {
      fs.writeFileSync(abs, `${SPDX_HEADER}${eol}${content}`, "utf8");
    }
  }
  return missing;
}

/**
 * Check that no unexpected JS/TS modules exist at the plugin root.
 * @param {string} rootDir
 * @returns {string[]}
 */
export function checkRootLayout(rootDir) {
  const allowed = new Set(["index.client.tsx", "index.server.ts"]);
  const violations = [];
  for (const entry of fs.readdirSync(rootDir, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    if (CLIENT_ALLOWED_EXTENSIONS.has(path.extname(entry.name)) && !allowed.has(entry.name)) {
      violations.push(entry.name);
    }
  }
  return violations.sort();
}

function collectClientFiles(dir, rootDir, out) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(rootDir, full).replaceAll(path.sep, "/");
    if (entry.isDirectory()) {
      collectClientFiles(full, rootDir, out);
    } else if (entry.isFile() && CLIENT_ALLOWED_EXTENSIONS.has(path.extname(entry.name))) {
      if (rel !== "client/web.ts") out.push(rel);
    }
  }
}

/**
 * Audit client/ and index.client.tsx for forbidden DOM/HTML/CSS patterns and root layout violations.
 * @param {string} rootDir
 * @returns {{ rootViolations: string[], clientFindings: { file: string, line: number, reason: string }[] }}
 */
export function auditClient(rootDir) {
  const rootViolations = checkRootLayout(rootDir);
  const files = [];
  if (fs.existsSync(path.join(rootDir, "index.client.tsx"))) {
    files.push("index.client.tsx");
  }
  collectClientFiles(path.join(rootDir, "client"), rootDir, files);

  const clientFindings = [];
  for (const rel of files.sort()) {
    const lines = fs.readFileSync(path.join(rootDir, rel), "utf8").split(/\r?\n/);
    lines.forEach((lineText, idx) => {
      const trimmed = lineText.trim();
      if (trimmed.startsWith("//") || trimmed.startsWith("*")) return;

      if (DOM_GLOBAL_RE.test(lineText)) {
        clientFindings.push({ file: rel, line: idx + 1, reason: "Forbidden DOM global outside client/web.ts" });
      }
      if (WEB_ATTR_RE.test(lineText)) {
        clientFindings.push({ file: rel, line: idx + 1, reason: "Forbidden web JSX attribute (className=/onClick=)" });
      }
      HTML_TAG_RE.lastIndex = 0;
      let match;
      while ((match = HTML_TAG_RE.exec(lineText)) !== null) {
        if (match[1] !== "typeof") {
          clientFindings.push({ file: rel, line: idx + 1, reason: `Forbidden HTML/lowercase JSX element <${match[1]}>` });
          break;
        }
      }
    });
  }

  return { rootViolations, clientFindings };
}

function gitOutput(rootDir, args) {
  return execFileSync("git", args, { cwd: rootDir, encoding: "utf8" });
}

function getChangedFiles(rootDir) {
  const status = gitOutput(rootDir, ["status", "--short"]);
  const files = [];
  for (const line of status.split(/\r?\n/)) {
    if (!line.trim()) continue;
    files.push(line.slice(3).trim());
  }
  return files;
}

function printHelp() {
  console.log(`Usage: node tools/commit-helper.mjs [options]

Options:
  --suggest                   Suggest commit category from current git status/diff (read-only)
  --validate                  Validate last commit message or --message value
  --message <text>            Commit message to validate with --validate
  --check-headers [paths...]  Verify '${SPDX_HEADER}' on .ts/.tsx/.mjs files
  --fix-headers [paths...]    Prepend '${SPDX_HEADER}' to files missing it
  --audit-client              Run cross-platform client & root-layout audit
  --help                      Show this help

Categories:
${Object.entries(CATEGORIES)
  .map(([cat, info]) => `  ${info.emoji} ${cat.padEnd(10)} ${info.description} (CHANGELOG: ${info.changelog})`)
  .join("\n")}`);
}

function runCli(argv) {
  const rootDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
  if (argv.length === 0 || argv.includes("--help") || argv.includes("-h")) {
    printHelp();
    return 0;
  }

  if (argv.includes("--audit-client")) {
    const { rootViolations, clientFindings } = auditClient(rootDir);
    if (rootViolations.length > 0) {
      console.error("Root layout violations (only index.client.tsx and index.server.ts allowed):");
      for (const file of rootViolations) console.error(`  - ${file}`);
    }
    if (clientFindings.length > 0) {
      console.error("Client cross-platform audit findings:");
      for (const f of clientFindings) console.error(`  - ${f.file}:${f.line} ${f.reason}`);
    }
    if (rootViolations.length > 0 || clientFindings.length > 0) return 1;
    console.log("Client cross-platform and root-layout audit passed.");
    return 0;
  }

  if (argv.includes("--check-headers")) {
    const idx = argv.indexOf("--check-headers");
    const paths = argv.slice(idx + 1).filter((a) => !a.startsWith("--"));
    const missing = checkHeaders(rootDir, paths);
    if (missing.length > 0) {
      console.error(`Missing '${SPDX_HEADER}' header in:`);
      for (const rel of missing) console.error(`  - ${rel}`);
      return 1;
    }
    console.log("All checked source files have the AGPL-3.0-or-later SPDX header.");
    return 0;
  }

  if (argv.includes("--fix-headers")) {
    const idx = argv.indexOf("--fix-headers");
    const paths = argv.slice(idx + 1).filter((a) => !a.startsWith("--"));
    const updated = fixHeaders(rootDir, paths);
    if (updated.length === 0) {
      console.log("No missing SPDX headers found.");
    } else {
      for (const rel of updated) console.log(`Added SPDX header to ${rel}`);
    }
    return 0;
  }

  if (argv.includes("--validate")) {
    const msgIdx = argv.indexOf("--message");
    const msg =
      msgIdx !== -1 && argv[msgIdx + 1] !== undefined
        ? argv[msgIdx + 1]
        : gitOutput(rootDir, ["log", "-1", "--pretty=%B"]);
    const { valid, issues } = validateCommitMessage(msg);
    if (!valid) {
      console.error("Invalid commit message:");
      for (const issue of issues) console.error(`  - ${issue}`);
      return 1;
    }
    console.log("Commit message is valid.");
    return 0;
  }

  if (argv.includes("--suggest")) {
    const files = getChangedFiles(rootDir);
    if (files.length === 0) {
      console.log("No uncommitted changes detected.");
      return 0;
    }
    let diff = "";
    try {
      diff = gitOutput(rootDir, ["diff", "--staged"]) || gitOutput(rootDir, ["diff"]);
    } catch {
      diff = "";
    }
    const cat = suggestCategory(files, diff);
    const info = CATEGORIES[cat];
    console.log(`Changed files (${files.length}): ${files.join(", ")}`);
    console.log(`Suggested category: ${info.emoji} ${cat} — ${info.description}`);
    console.log(`Format: ${info.emoji} ${cat}: <concise title>`);
    return 0;
  }

  printHelp();
  return 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(runCli(process.argv.slice(2)));
}
