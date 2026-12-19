// SPDX-License-Identifier: AGPL-3.0-or-later
import { type PluginSurfaceProps, useSettings } from "@getpaseo/plugin/client";
import {
  SettingsAction,
  SettingsCard,
  SettingsInput,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
} from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { View } from "react-native";
import { ACTION_PLACEHOLDERS, type ActionLocation, type ActionScope, type ChangeAction, DEFAULT_ACTIONS } from "../shared/actions";
import { viewerSettings, type WorktreeSourceMode } from "../shared/settings";
import { useAgentProfiles } from "./actions";
import { IconPicker } from "./icon-picker";
import type { Theme } from "./styles";

const SOURCE_OPTIONS: readonly { label: string; value: WorktreeSourceMode }[] = [
  { label: "Paseo workspaces and git worktrees", value: "all" },
  { label: "Paseo workspaces only", value: "paseo" },
  { label: "Off (hide the worktree switcher)", value: "off" },
];

export const SETTINGS_SCREEN_ID = "viewer";

/** Plugin settings: which worktrees the worktree switcher offers. */
export function ViewerSettingsScreen({ theme }: PluginSurfaceProps) {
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
    <>
      <SettingsSection title="Worktrees">
        <SettingsCard>{body}</SettingsCard>
      </SettingsSection>
      {settings.status === "ready" ? (
        <ActionsEditor
          theme={theme}
          key={settings.revision}
          actions={settings.values.actions}
          saving={settings.saving}
          saveError={settings.saveError}
          onSave={(actions) => settings.save({ ...settings.values, actions }, settings.revision)}
        />
      ) : null}
    </>
  );
}

const SCOPE_OPTIONS: readonly { label: string; value: ActionScope }[] = [
  { label: "Active changes", value: "active" },
  { label: "Archived changes", value: "archived" },
  { label: "All changes", value: "all" },
];

const LOCATION_OPTIONS: readonly { label: string; value: ActionLocation }[] = [
  { label: "Current worktree", value: "current" },
  { label: "New git worktree on a new branch", value: "new-worktree" },
];

const ASK = "__ask__";
const PLACEHOLDER_HINT = Object.entries(ACTION_PLACEHOLDERS)
  .map(([name, text]) => `{${name}} ${text}`)
  .join(" · ");

/**
 * Edits the change action buttons. Edits stay local until "Save actions"; remounting on a new
 * settings revision (see `key`) resets the uncontrolled inputs to the saved values.
 */
function ActionsEditor({ actions, saving, saveError, onSave, theme }: {
  theme: Theme;
  actions: readonly ChangeAction[];
  saving: boolean;
  saveError: string | null;
  onSave: (actions: ChangeAction[]) => Promise<boolean>;
}) {
  const { profiles, loading, error } = useAgentProfiles();
  const [draft, setDraft] = useState<ChangeAction[]>(() => actions.map((a) => ({ ...a })));
  const [generation, setGeneration] = useState(0);
  const dirty = JSON.stringify(draft) !== JSON.stringify(actions);
  const invalid = draft.some(
    (a) => !a.label.trim() || !a.prompt.trim() || (a.location === "new-worktree" && !a.branch.trim()),
  );

  const patch = (id: string, next: Partial<ChangeAction>) =>
    setDraft((prev) => prev.map((a) => (a.id === id ? { ...a, ...next } : a)));
  const replaceAll = (next: readonly ChangeAction[]) => {
    setDraft(next.map((a) => ({ ...a })));
    setGeneration((g) => g + 1);
  };

  const profileOptions = [
    { label: "Ask in the dialog", value: ASK },
    ...profiles.map((p) => ({ label: `${p.name} (${p.provider}${p.model ? "/" + p.model : ""})`, value: p.id })),
  ];
  const profileHint = loading
    ? "Loading agent profiles…"
    : error
      ? `Agent profiles could not be read: ${error}`
      : profiles.length === 0
        ? "No agent profiles configured in Paseo yet."
        : "The agent profile (provider, model, mode, system prompt) the action starts.";

  return (
    <>
      <SettingsSection title="Change actions">
        <SettingsCard>
          <SettingsRow
            label="Buttons in the change detail"
            hint={`Each button opens a dialog to confirm the profile and prompt, then starts an agent in the change's worktree. Placeholders: ${PLACEHOLDER_HINT}`}
          />
          <SettingsAction
            label="Add action"
            actionLabel="Add"
            disabled={saving}
            onPress={() =>
              setDraft((prev) => [
                ...prev,
                {
                  id: `action-${Date.now().toString(36)}`,
                  label: "New action",
                  icon: "Play",
                  prompt: "{change}",
                  profileId: null,
                  scope: "active",
                  enabled: true,
                  location: "current",
                  branch: "openspec/{change}",
                },
              ])
            }
          />
          <SettingsAction
            label={dirty ? "Unsaved changes" : "No unsaved changes"}
            error={saveError ?? (invalid ? "Every action needs a label, a prompt, and a branch when it runs in a new worktree." : null)}
            actionLabel={saving ? "Saving…" : "Save actions"}
            disabled={!dirty || invalid || saving}
            onPress={() => void onSave(draft.map((a) => ({ ...a, label: a.label.trim() })))}
          />
          <SettingsAction label="Discard unsaved changes" actionLabel="Discard" disabled={!dirty || saving} onPress={() => replaceAll(actions)} />
          <SettingsAction label="Restore the default actions" actionLabel="Restore" disabled={saving} onPress={() => replaceAll(DEFAULT_ACTIONS)} />
        </SettingsCard>
      </SettingsSection>
      {draft.map((action) => {
        const known = action.profileId === null || profiles.some((p) => p.id === action.profileId);
        const options =
          known || loading ? profileOptions : [...profileOptions, { label: "Missing profile", value: action.profileId as string }];
        return (
          <SettingsSection key={`${action.id}:${generation}`} title={`Action · ${action.label || "(no label)"}`}>
            <SettingsCard>
              <SettingsSwitch
                label="Show button"
                hint="Hidden actions keep their configuration."
                value={action.enabled}
                onValueChange={(enabled) => patch(action.id, { enabled })}
              />
              <SettingsInput label="Label" initialValue={action.label} onChangeText={(label) => patch(action.id, { label })} />
              <SettingsRow label="Icon" hint="Shown on the button and in the dialog title." />
              <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
                <IconPicker value={action.icon} onChange={(icon) => patch(action.id, { icon })} theme={theme} />
              </View>
              <SettingsInput
                label="Prompt"
                hint="Skill, slash command or free text, e.g. /opsx:apply {change}"
                initialValue={action.prompt}
                onChangeText={(prompt) => patch(action.id, { prompt })}
              />
              <SettingsSelect
                label="Agent profile"
                hint={profileHint}
                error={known || loading ? null : "This profile no longer exists."}
                value={action.profileId ?? ASK}
                options={options}
                onValueChange={(value) => patch(action.id, { profileId: value === ASK ? null : value })}
              />
              <SettingsSelect
                label="Show for"
                value={action.scope}
                options={SCOPE_OPTIONS}
                onValueChange={(scope) => patch(action.id, { scope })}
              />
              <SettingsSelect
                label="Run in"
                hint="Default for the dialog, where it can be changed per run."
                value={action.location}
                options={LOCATION_OPTIONS}
                onValueChange={(location) => patch(action.id, { location })}
              />
              {action.location === "new-worktree" ? (
                <SettingsInput
                  label="Branch for the new worktree"
                  hint="Same placeholders as the prompt, e.g. openspec/{change}"
                  initialValue={action.branch}
                  onChangeText={(branch) => patch(action.id, { branch })}
                />
              ) : null}
              <SettingsAction
                label="Remove this action"
                actionLabel="Remove"
                onPress={() => setDraft((prev) => prev.filter((a) => a.id !== action.id))}
              />
            </SettingsCard>
          </SettingsSection>
        );
      })}
    </>
  );
}
