// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { readChangeRpc, readSpecRpc, scanRpc, validateRpc, watchSubscription } from "./shared/rpc";
import { readChange, readSpec, scan } from "./server/scan";
import { validate } from "./server/validate";
import { watchOpenSpec } from "./server/watch";

export default function contribute(server: PluginServerContext) {
  server.handle(scanRpc, ({ cwd }) => scan(cwd));
  server.handle(readSpecRpc, ({ cwd, id }) => readSpec(cwd, id));
  server.handle(readChangeRpc, ({ cwd, id, archived }) => readChange(cwd, id, archived));
  server.handle(validateRpc, ({ cwd }) => validate(cwd));
  server.handle(watchSubscription, ({ cwd }, { push, signal }) =>
    watchOpenSpec(cwd, () => void push({ type: "changed" }), signal),
  );
  return () => {};
}
