// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_ACTIONS,
  actionApplies,
  actionVars,
  describeAction,
  fillTemplate,
  profileAgentConfig,
  readProfiles,
  sanitizeBranch,
} from "../shared/actions";
import { viewerSettings } from "../shared/settings";

const vars = actionVars({ id: "add-sso", archived: false, cwd: "/repo", tasks: { done: 2, total: 5 } });

test("actions: template placeholders are filled, unknown ones stay verbatim", () => {
  assert.equal(
    fillTemplate("/opsx:apply {change} in {changeDir} ({tasksDone}/{tasksTotal}) at {cwd} {unknown}", vars),
    "/opsx:apply add-sso in openspec/changes/add-sso (2/5) at /repo {unknown}",
  );
  assert.equal(actionVars({ id: "2026-01-01-x", archived: true, cwd: "/r", tasks: null }).changeDir, "openspec/changes/archive/2026-01-01-x");
});

test("actions: scope decides where a button shows", () => {
  const [implement] = DEFAULT_ACTIONS;
  assert.ok(actionApplies(implement, false));
  assert.ok(!actionApplies(implement, true));
  assert.ok(actionApplies({ ...implement, scope: "archived" }, true));
  assert.ok(actionApplies({ ...implement, scope: "all" }, true));
  assert.ok(!actionApplies({ ...implement, enabled: false }, false));
});

test("actions: branch names are sanitized for git", () => {
  assert.equal(sanitizeBranch("openspec/add sso"), "openspec/add-sso");
  assert.equal(sanitizeBranch("feat/../x..y:z~1^2?*[a]@{b}\\c"), "feat/x.y-z-1-2-a-b-c");
  assert.equal(sanitizeBranch("/.hidden/name.lock/"), "hidden/name");
  assert.equal(sanitizeBranch("  "), "");
});

test("actions: description names prompt, profile and location", () => {
  const [implement] = DEFAULT_ACTIONS;
  const profile = { id: "p", name: "Spec Implement", provider: "claude", model: "sonnet", modeId: "auto" };
  assert.equal(
    describeAction({ ...implement, location: "new-worktree" }, profile, vars),
    "/opsx:apply add-sso · Spec Implement (claude · sonnet · auto) · new worktree on branch openspec/add-sso",
  );
  assert.equal(describeAction(implement, undefined, vars), "/opsx:apply add-sso · profile chosen in the dialog · current worktree");
});

test("actions: profiles from daemon config map to the SDK agent config", () => {
  const profiles = readProfiles({
    agentProfiles: [
      { id: "p1", name: "Impl", provider: "claude", model: "sonnet", modeId: "auto", thinkingOptionId: "medium", systemPrompt: "sys", featureValues: { a: 1 }, options: { b: 2 } },
      { id: "p2", name: "No model", provider: "codex" },
      { broken: true },
    ],
  });
  assert.deepEqual(profiles.map((p) => p.id), ["p1", "p2"]);
  assert.deepEqual(profileAgentConfig(profiles[0]), {
    provider: "claude/sonnet",
    modeId: "auto",
    thinkingOptionId: "medium",
    options: { a: 1, b: 2 },
    systemPrompt: "sys",
  });
  assert.throws(() => profileAgentConfig(profiles[1]), /no model/);
  assert.deepEqual(readProfiles(null), []);
  assert.deepEqual(readProfiles({ agentProfiles: "nope" }), []);
});

test("settings: older documents without actions get the defaults", () => {
  const parsed = viewerSettings.schema.parse({ worktreeSource: "paseo" });
  assert.deepEqual(parsed.actions, DEFAULT_ACTIONS);
  // Actions saved before `enabled`/`location`/`branch` existed get their defaults.
  const old = viewerSettings.schema.parse({ actions: [{ id: "x", label: "X", prompt: "p" }] });
  assert.deepEqual(old.actions[0], { id: "x", label: "X", icon: "Play", prompt: "p", profileId: null, scope: "active", enabled: true, location: "current", branch: "openspec/{change}" });
});
