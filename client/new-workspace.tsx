// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  type PluginNewWorkspaceItemProps,
  type PluginOpenScreenInput,
  type ProjectRef,
  useNewWorkspace,
  useProject,
  useProjects,
  useRpc,
} from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Pressable, Text } from "react-native";
import { scanRpc } from "../shared/rpc";
import { PROJECT_SCREEN_ID } from "./panel";
import type { Theme } from "./styles";

/**
 * Plain "OpenSpec" button on the New workspace screen, shown only when the chosen project has an
 * openspec/ directory. A workspace panel cannot open before the workspace exists, so it opens the
 * project screen instead.
 */
export function makeNewWorkspaceButton(openScreen: (input: PluginOpenScreenInput) => void) {
  return function NewWorkspaceOpenSpecButton({ host, theme }: PluginNewWorkspaceItemProps) {
    const project = useNewWorkspace().project;
    const query = useMemo(
      () => ({
        hosts: [host.id],
        where: (p: { ref: ProjectRef; hostId: string }) => p.ref.id === project?.id && p.hostId === host.id,
      }),
      [project?.id, host.id],
    );
    const ref = useProjects(query)[0] ?? null;
    if (!project || !ref) return null;
    return (
      <ProjectButton
        projectRef={ref}
        theme={theme}
        onPress={() => openScreen({ screenId: PROJECT_SCREEN_ID, params: { projectId: ref.id, hostId: host.id } })}
      />
    );
  };
}

function ProjectButton({ projectRef, theme, onPress }: { projectRef: ProjectRef; theme: Theme; onPress: () => void }) {
  const rootPath = useProject(projectRef, (p) => p.rootPath);
  const scan = useRpc(scanRpc);
  // Same key as the viewer's scan, so opening the screen reuses this result.
  const result = useQuery({
    queryKey: ["openspec", "scan", rootPath],
    queryFn: () => scan({ cwd: rootPath as string }),
    enabled: !!rootPath,
  });
  const [hovered, setHovered] = useState(false);
  if (!result.data?.root) return null;

  const color = hovered ? theme.colors.foreground : theme.colors.foregroundMuted;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Open OpenSpec viewer for this project"
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 4, paddingHorizontal: 6, borderRadius: 6 }}
    >
      <Icon name="BookOpenCheck" size={14} color={color} />
      <Text style={{ color, fontSize: 14 }}>OpenSpec</Text>
    </Pressable>
  );
}
