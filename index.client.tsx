// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PluginClientContext, PluginWorkspacePanelProps } from "@getpaseo/plugin/client";
import { attachWorkspaceHeaderButtons } from "./client/header-buttons";
import { EXPLORER_PANEL_ID, OpenSpecExplorerPanel, OpenSpecPanel, PANEL_ID } from "./client/panel";

export default function contribute(client: PluginClientContext) {
  const removePanel = client.addWorkspacePanel({
    id: PANEL_ID,
    title: "OpenSpec",
    icon: "BookOpenCheck",
    locations: ["workspace"],
    Component: OpenSpecPanel,
  });

  const ExplorerPanel = (props: PluginWorkspacePanelProps) => (
    <OpenSpecExplorerPanel
      {...props}
      onOpenWorkspaceTab={(workspaceId) =>
        client.openPanel(PANEL_ID, { workspaceId, location: "workspace" })
      }
    />
  );

  const removeExplorer = client.addWorkspacePanel({
    id: EXPLORER_PANEL_ID,
    title: "OpenSpec",
    icon: "BookOpenCheck",
    locations: ["explorer"],
    Component: ExplorerPanel,
  });

  const removeCommand = client.addCommandCenterItem({
    id: "open-openspec",
    title: "Open OpenSpec viewer",
    icon: "BookOpenCheck",
    keywords: ["spec", "openspec", "requirements", "changes"],
    context: "workspace",
    onSelect({ openPanel }) {
      openPanel(PANEL_ID, { location: "workspace" });
    },
  });

  const removeHeaderButtons = attachWorkspaceHeaderButtons(client, PANEL_ID);

  return async () => {
    await removeHeaderButtons();
    removeCommand();
    removeExplorer();
    removePanel();
  };
}
