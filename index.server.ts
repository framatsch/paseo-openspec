// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { readChangeRpc, readSpecRpc, scanRpc, watchSubscription, worktreesRpc } from "./shared/rpc";
import { viewerSettings } from "./shared/settings";
import { readChange, readSpec, scan } from "./server/scan";
import { watchOpenSpec } from "./server/watch";
import { listWorktrees } from "./server/worktrees";

export default function contribute(server: PluginServerContext) {
  server.registerSettings(viewerSettings);
  server.handle(scanRpc, ({ cwd }) => scan(cwd));
  server.handle(readSpecRpc, ({ cwd, id }) => readSpec(cwd, id));
  server.handle(readChangeRpc, ({ cwd, id, archived }) => readChange(cwd, id, archived));
  server.handle(worktreesRpc, ({ cwd }) => listWorktrees(cwd));
  server.handle(watchSubscription, ({ cwd }, { push, signal }) =>
    watchOpenSpec(cwd, () => void push({ type: "changed" }), signal),
  );
  return () => {};
}
