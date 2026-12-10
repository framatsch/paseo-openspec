// SPDX-License-Identifier: AGPL-3.0-or-later
import { type PluginSurfaceProps, useSettings } from "@getpaseo/plugin/client";
import { SettingsAction, SettingsCard, SettingsRow, SettingsSection, SettingsSelect } from "@getpaseo/plugin/client/ui";
import { viewerSettings, type WorktreeSourceMode } from "../shared/settings";

const SOURCE_OPTIONS: readonly { label: string; value: WorktreeSourceMode }[] = [
  { label: "Paseo workspaces and git worktrees", value: "all" },
  { label: "Paseo workspaces only", value: "paseo" },
  { label: "Off (hide the worktree switcher)", value: "off" },
];

export const SETTINGS_SCREEN_ID = "viewer";

/** Plugin settings: which worktrees the worktree switcher offers. */
export function ViewerSettingsScreen(_props: PluginSurfaceProps) {
  const settings = useSettings(viewerSettings);

  let body;
  if (settings.status === "loading") {
    body = <SettingsRow label="Loading settings…" />;
  } else if (settings.status === "ready") {
    body = (
      <SettingsSelect
        label="Worktree switcher shows"
        hint="Git worktrees are read with git worktree list on the daemon host, so worktrees created outside Paseo (for example by Claude Code) show up too."
        value={settings.values.worktreeSource}
        options={SOURCE_OPTIONS}
        disabled={settings.saving}
        error={settings.saveError}
        onValueChange={(worktreeSource) => void settings.save({ ...settings.values, worktreeSource }, settings.revision)}
      />
    );
  } else {
    body = (
      <SettingsAction
        label="Settings could not be read"
        error={settings.error}
        actionLabel="Reset to defaults"
        disabled={settings.status !== "invalid"}
        onPress={() => void settings.reset()}
      />
    );
  }

  return (
    <SettingsSection title="Worktrees">
      <SettingsCard>{body}</SettingsCard>
    </SettingsSection>
  );
}
