// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PluginClientContext, PluginWorkspacePanelProps } from "@getpaseo/plugin/client";
import { attachWorkspaceHeaderButtons } from "./client/header-buttons";
import { makeNewWorkspaceButton } from "./client/new-workspace";
import {
  EXPLORER_PANEL_ID,
  OpenSpecExplorerPanel,
  OpenSpecPanel,
  OpenSpecProjectScreen,
  PANEL_ID,
  PROJECT_SCREEN_ID,
} from "./client/panel";
import { SETTINGS_SCREEN_ID, ViewerSettingsScreen } from "./client/settings";

export default function contribute(client: PluginClientContext) {
  const openWorkspaceTab = (workspaceId: string) =>
    client.openPanel(PANEL_ID, { workspaceId, location: "workspace" });

  const removePanel = client.addWorkspacePanel({
    id: PANEL_ID,
    title: "OpenSpec",
    icon: "BookOpenCheck",
    locations: ["workspace"],
    Component: OpenSpecPanel,
  });

  const ExplorerPanel = (props: PluginWorkspacePanelProps) => (
    <OpenSpecExplorerPanel {...props} onOpenWorkspaceTab={openWorkspaceTab} />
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

  // A new workspace only reaches the client once its first agent or terminal starts, so the
  // workspace panel cannot open there; the New workspace screen opens the project screen instead.
  // Older Paseo apps (before New workspace items and openScreen) skip this entry point.
  const canOpenFromNewWorkspace =
    typeof client.addNewWorkspaceItem === "function" &&
    typeof client.addScreen === "function" &&
    typeof client.openScreen === "function";
  const removeProjectScreen = canOpenFromNewWorkspace
    ? client.addScreen({ id: PROJECT_SCREEN_ID, title: "OpenSpec", Component: OpenSpecProjectScreen })
    : () => undefined;
  const removeNewWorkspaceItem = canOpenFromNewWorkspace
    ? client.addNewWorkspaceItem({
        id: "open-openspec",
        Component: makeNewWorkspaceButton((input) => client.openScreen(input)),
      })
    : () => undefined;

  const removeHeaderButtons = attachWorkspaceHeaderButtons(client, PANEL_ID);

  const removeSettings = client.addSettingsScreen({
    id: SETTINGS_SCREEN_ID,
    title: "OpenSpec",
    icon: "Settings",
    Component: ViewerSettingsScreen,
  });

  return async () => {
    await removeHeaderButtons();
    removeSettings();
    removeNewWorkspaceItem();
    removeProjectScreen();
    removeCommand();
    removeExplorer();
    removePanel();
  };
}
