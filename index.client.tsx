// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { OpenSpecScreen, OpenSpecSidebarItem, SCREEN_ID } from "./client/screen";

export default function contribute(client: PluginClientContext) {
  const removeScreen = client.addScreen({ id: SCREEN_ID, title: "OpenSpec", Component: OpenSpecScreen });
  const removeSidebarItem = client.addSidebarHeaderItem({
    id: "openspec",
    title: "OpenSpec",
    Component: OpenSpecSidebarItem,
  });
  const removeCommand = client.addCommandCenterItem({
    id: "open-openspec",
    title: "Open OpenSpec viewer",
    icon: "BookOpenCheck",
    keywords: ["spec", "openspec", "requirements", "changes"],
    context: "global",
    onSelect() {
      client.openScreen({ screenId: SCREEN_ID, params: { view: "overview" } });
    },
  });
  return () => {
    removeCommand();
    removeSidebarItem();
    removeScreen();
  };
}
