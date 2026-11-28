// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PluginButtonRegistration, PluginClientContext } from "@getpaseo/plugin/client";

type WorkspaceSubscription = NonNullable<
  Awaited<ReturnType<PluginClientContext["paseo"]["workspaces"]["list"]>>["subscription"]
>;
type WorkspaceSnapshot = Parameters<Parameters<WorkspaceSubscription["subscribe"]>[0]["snapshot"]>[0];
type OutboundMessage = Parameters<Parameters<WorkspaceSubscription["subscribe"]>[0]["update"]>[0];
type WorkspaceUpdate = Extract<OutboundMessage, { type: "workspace_update" }>["payload"];

const RETRY_DELAY_MS = 2_000;
const PAGE_SIZE = 100;

/**
 * Registers an OpenSpec quick-open header button on every active workspace,
 * reconciling snapshots, pagination, reconnects, and live workspace updates.
 */
export function attachWorkspaceHeaderButtons(
  client: PluginClientContext,
  panelId: string,
): () => Promise<void> {
  const buttons = new Map<string, PluginButtonRegistration>();
  let disposed = false;
  let generation = 0;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let subscription: WorkspaceSubscription | undefined;
  let buffered: WorkspaceUpdate[] | null = null;

  const ensureButton = (workspaceId: string) => {
    if (disposed || buttons.has(workspaceId)) return;
    buttons.set(
      workspaceId,
      client.addHeaderButton({
        id: "open-openspec",
        workspaceId,
        button: {
          title: "OpenSpec",
          icon: "BookOpenCheck",
          behavior: {
            kind: "action",
            onPress() {
              client.openPanel(panelId, { workspaceId, location: "workspace" });
            },
          },
        },
      }),
    );
  };

  const removeButton = (workspaceId: string) => {
    buttons.get(workspaceId)?.remove();
    buttons.delete(workspaceId);
  };

  const applyUpdate = (update: WorkspaceUpdate) => {
    if (update.kind === "upsert") ensureButton(update.workspace.id);
    else if (update.kind === "remove") removeButton(update.id);
  };

  const releaseSubscription = async () => {
    const active = subscription;
    subscription = undefined;
    if (!active) return;
    await active.release().catch(() => undefined);
  };

  const scheduleRetry = (error: unknown) => {
    generation += 1;
    buffered = null;
    void releaseSubscription();
    if (disposed) return;
    console.error("[openspec-viewer] workspace header button sync failed; retrying", error);
    retryTimer = setTimeout(() => {
      void start();
    }, RETRY_DELAY_MS);
  };

  const syncSnapshot = async (first: WorkspaceSnapshot) => {
    const run = ++generation;
    buffered = [];
    const activeIds = new Set(first.entries.map((w) => w.id));
    let page: { entries: WorkspaceSnapshot["entries"]; pageInfo: WorkspaceSnapshot["pageInfo"] } = first;

    try {
      while (page.pageInfo.hasMore && page.pageInfo.nextCursor) {
        page = await client.paseo.workspaces.list({
          page: { cursor: page.pageInfo.nextCursor, limit: PAGE_SIZE },
        });
        if (disposed || run !== generation) return;
        for (const ws of page.entries) activeIds.add(ws.id);
      }
    } catch (error) {
      if (!disposed && run === generation) scheduleRetry(error);
      return;
    }

    if (disposed || run !== generation) return;
    const pendingUpdates = buffered ?? [];
    buffered = null;

    for (const id of [...buttons.keys()]) {
      if (!activeIds.has(id)) removeButton(id);
    }
    for (const id of activeIds) {
      ensureButton(id);
    }
    for (const update of pendingUpdates) {
      if (disposed || run !== generation) break;
      applyUpdate(update);
    }
  };

  const start = async () => {
    if (disposed) return;
    try {
      const result = await client.paseo.workspaces.list({ subscribe: {} });
      if (disposed) {
        await result.subscription.release().catch(() => undefined);
        return;
      }
      subscription = result.subscription;
      subscription.subscribe({
        snapshot: (first) => {
          void syncSnapshot(first);
        },
        update: (message) => {
          if (disposed || message.type !== "workspace_update") return;
          if (buffered) buffered.push(message.payload);
          else applyUpdate(message.payload);
        },
        error: scheduleRetry,
      });
    } catch (error) {
      scheduleRetry(error);
    }
  };

  void start();

  return async () => {
    disposed = true;
    generation += 1;
    buffered = null;
    if (retryTimer !== undefined) {
      clearTimeout(retryTimer);
      retryTimer = undefined;
    }
    for (const registration of buttons.values()) {
      registration.remove();
    }
    buttons.clear();
    await releaseSubscription();
  };
}
