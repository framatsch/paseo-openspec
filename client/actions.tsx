// SPDX-License-Identifier: AGPL-3.0-or-later
import { usePaseo, useSettings } from "@getpaseo/plugin/client";
import { Icon, Modal, useToast } from "@getpaseo/plugin/client/ui";
import { useEffect, useState } from "react";
import { type LayoutChangeEvent, Pressable, Text, TextInput, View, useWindowDimensions } from "react-native";
import {
  type AgentProfile,
  type ChangeAction,
  type ActionLocation,
  actionApplies,
  actionVars,
  fillTemplate,
  profileAgentConfig,
  readProfiles,
  sanitizeBranch,
} from "../shared/actions";
import { viewerSettings } from "../shared/settings";
import { baseName } from "../shared/worktrees";
import type { Styles, Theme } from "./styles";

export interface ProfilesState {
  profiles: readonly AgentProfile[];
  loading: boolean;
  error: string | null;
}

/** Agent profiles from the daemon config of the plugin's host. */
export function useAgentProfiles(): ProfilesState {
  const paseo = usePaseo();
  const [state, setState] = useState<ProfilesState>({ profiles: [], loading: true, error: null });
  useEffect(() => {
    let alive = true;
    paseo.config
      .get()
      .then(({ config }) => {
        if (alive) setState({ profiles: readProfiles(config), loading: false, error: null });
      })
      .catch((error: unknown) => {
        if (alive) setState({ profiles: [], loading: false, error: error instanceof Error ? error.message : String(error) });
      });
    return () => {
      alive = false;
    };
  }, [paseo]);
  return state;
}

const LOCATION_OPTIONS: readonly { label: string; value: ActionLocation; icon: string }[] = [
  { label: "Current worktree", value: "current", icon: "FolderGit2" },
  { label: "New worktree", value: "new-worktree", icon: "GitBranchPlus" },
];

const MONO = "monospace";

interface Target {
  id: string;
  archived: boolean;
  cwd: string;
  tasks: { done: number; total: number } | null | undefined;
}

/** Local styles for the action buttons, tooltip and dialog; every color comes from the theme. */
function makeActionStyles(theme: Theme) {
  const c = theme.colors;
  return {
    button: (hovered: boolean) => ({
      flexDirection: "row" as const,
      alignItems: "center" as const,
      gap: 8,
      height: 32,
      paddingHorizontal: 12,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: hovered ? c.accent : c.border,
      backgroundColor: hovered ? c.surface2 : c.surface1,
    }),
    buttonLabel: { color: c.foreground, fontSize: 13, fontWeight: "600" as const },
    buttonDivider: { width: 1, height: 14, backgroundColor: c.border },
    buttonProfile: { color: c.foregroundMuted, fontSize: 12 },
    tooltip: {
      position: "absolute" as const,
      top: 38,
      left: 0,
      zIndex: 50,
      padding: 12,
      gap: 8,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface2,
    },
    tooltipRow: { gap: 2 },
    eyebrow: {
      color: c.foregroundMuted,
      fontSize: 11,
      fontWeight: "600" as const,
      letterSpacing: 0.6,
      textTransform: "uppercase" as const,
    },
    mono: { color: c.foreground, fontSize: 13, fontFamily: MONO },
    body: { color: c.foreground, fontSize: 13, lineHeight: 18 },
    caption: { color: c.foregroundMuted, fontSize: 12, lineHeight: 16 },
    section: { gap: 8 },
    profileCard: (selected: boolean, width: number | null) => ({
      ...(width ? { width } : { alignSelf: "stretch" as const }),
      flexDirection: "row" as const,
      gap: 10,
      padding: 12,
      borderRadius: 10,
      borderWidth: selected ? 2 : 1,
      // Keep the content from shifting when the border gets thicker.
      margin: selected ? 0 : 1,
      borderColor: selected ? c.accent : c.border,
      backgroundColor: selected ? c.surface2 : c.surface1,
    }),
    radio: (selected: boolean) => ({
      width: 16,
      height: 16,
      marginTop: 2,
      borderRadius: 8,
      borderWidth: 2,
      borderColor: selected ? c.accent : c.foregroundMuted,
      alignItems: "center" as const,
      justifyContent: "center" as const,
    }),
    radioDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: c.accent },
    profileName: { color: c.foreground, fontSize: 14, fontWeight: "600" as const },
    meta: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 4 },
    metaTag: {
      paddingHorizontal: 6,
      paddingVertical: 1,
      borderRadius: 4,
      backgroundColor: c.surface0,
      color: c.foregroundMuted,
      fontSize: 11,
      fontFamily: MONO,
    },
    field: (focused: boolean) => ({
      color: c.foreground,
      backgroundColor: c.surface0,
      borderWidth: 1,
      borderColor: focused ? c.accent : c.border,
      borderRadius: 8,
      paddingVertical: 10,
      paddingHorizontal: 12,
      fontSize: 13,
      fontFamily: MONO,
    }),
    segment: {
      flexDirection: "row" as const,
      alignSelf: "flex-start" as const,
      padding: 3,
      gap: 3,
      borderRadius: 9,
      backgroundColor: c.surface0,
      borderWidth: 1,
      borderColor: c.border,
    },
    segmentItem: (selected: boolean) => ({
      flexDirection: "row" as const,
      alignItems: "center" as const,
      gap: 6,
      paddingVertical: 6,
      paddingHorizontal: 12,
      borderRadius: 6,
      backgroundColor: selected ? c.surface2 : "transparent",
    }),
    segmentText: (selected: boolean) => ({
      color: selected ? c.foreground : c.foregroundMuted,
      fontSize: 13,
      fontWeight: selected ? ("600" as const) : ("400" as const),
    }),
    callout: {
      flexDirection: "row" as const,
      gap: 8,
      padding: 10,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface1,
    },
    footer: {
      flexDirection: "row" as const,
      flexWrap: "wrap" as const,
      alignItems: "center" as const,
      gap: 8,
      paddingTop: 16,
      borderTopWidth: 1,
      borderTopColor: c.border,
    },
    secondary: {
      height: 34,
      paddingHorizontal: 14,
      borderRadius: 8,
      justifyContent: "center" as const,
    },
    secondaryText: { color: c.foreground, fontSize: 13, fontWeight: "500" as const },
    primary: (enabled: boolean) => ({
      flexDirection: "row" as const,
      alignItems: "center" as const,
      gap: 6,
      height: 34,
      paddingHorizontal: 16,
      borderRadius: 8,
      backgroundColor: c.accent,
      opacity: enabled ? 1 : 0.4,
    }),
    primaryText: { color: c.accentForeground, fontSize: 13, fontWeight: "600" as const },
  };
}
type ActionStyles = ReturnType<typeof makeActionStyles>;

const profileOf = (action: ChangeAction, profiles: readonly AgentProfile[]) =>
  profiles.find((p) => p.id === action.profileId) ??
  (action.profileId === null && profiles.length === 1 ? profiles[0] : undefined);

const profileMeta = (p: AgentProfile) => [p.model ?? p.provider, p.modeId, p.thinkingOptionId].filter(Boolean) as string[];

/**
 * Action buttons for one change. Each button names its action and agent profile. Hovering
 * (long-press on touch screens) shows a floating card with the prompt, profile and location;
 * it overlays the content below instead of pushing it down. A press opens the dialog.
 */
export function ChangeActions({ target, onOpenAgent, theme }: {
  target: Target;
  onOpenAgent?: (agentId: string) => void;
  theme: Theme;
  styles: Styles;
}) {
  const settings = useSettings(viewerSettings);
  const { profiles } = useAgentProfiles();
  const s = makeActionStyles(theme);
  const { width: windowWidth } = useWindowDimensions();
  const tooltipWidth = Math.max(220, Math.min(360, windowWidth - 48));
  const [open, setOpen] = useState<ChangeAction | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  useEffect(() => {
    if (!hovered) return;
    // Long-press tooltips on touch screens have no hover-out; close them after a moment.
    const timer = setTimeout(() => setHovered(null), 4000);
    return () => clearTimeout(timer);
  }, [hovered]);
  if (settings.status !== "ready") return null;
  const actions = settings.values.actions.filter((a) => actionApplies(a, target.archived));
  if (actions.length === 0) return null;
  const vars = actionVars(target);
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, zIndex: 20 }}>
      {actions.map((action) => {
        const profile = profileOf(action, profiles);
        const isHovered = hovered === action.id;
        const branch = sanitizeBranch(fillTemplate(action.branch, vars));
        return (
          <View key={action.id} style={{ position: "relative", zIndex: isHovered ? 30 : 0 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${action.label} ${target.id}`}
              accessibilityHint={`${fillTemplate(action.prompt, vars)}${profile ? `, profile ${profile.name}` : ""}`}
              onPress={() => {
                setHovered(null);
                setOpen(action);
              }}
              onLongPress={() => setHovered(action.id)}
              onHoverIn={() => setHovered(action.id)}
              onHoverOut={() => setHovered((h) => (h === action.id ? null : h))}
              style={s.button(isHovered)}
            >
              <Icon name={action.icon} size={15} color={theme.colors.accent} />
              <Text style={s.buttonLabel}>{action.label}</Text>
              {profile ? (
                <>
                  <View style={s.buttonDivider} />
                  <Text style={s.buttonProfile}>{profile.name}</Text>
                </>
              ) : null}
              {action.location === "new-worktree" ? (
                <Icon name="GitBranchPlus" size={13} color={theme.colors.foregroundMuted} />
              ) : null}
            </Pressable>
            {isHovered ? (
              <View style={[s.tooltip, { width: tooltipWidth }]} pointerEvents="none">
                <View style={s.tooltipRow}>
                  <Text style={s.eyebrow}>Prompt</Text>
                  <Text style={s.mono}>{fillTemplate(action.prompt, vars)}</Text>
                </View>
                <View style={s.tooltipRow}>
                  <Text style={s.eyebrow}>Profile</Text>
                  <Text style={s.body}>
                    {profile
                      ? `${profile.name} · ${profileMeta(profile).join(" · ")}`
                      : action.profileId
                        ? "Configured profile is missing"
                        : "Chosen in the dialog"}
                  </Text>
                </View>
                <View style={s.tooltipRow}>
                  <Text style={s.eyebrow}>Runs in</Text>
                  <Text style={s.body}>
                    {action.location === "new-worktree" ? `New worktree · ${branch || "invalid branch"}` : baseName(target.cwd)}
                  </Text>
                </View>
              </View>
            ) : null}
          </View>
        );
      })}
      {open ? (
        <ActionDialog
          key={open.id}
          action={open}
          target={target}
          onClose={() => setOpen(null)}
          onOpenAgent={onOpenAgent}
          theme={theme}
          s={s}
        />
      ) : null}
    </View>
  );
}

function ActionDialog({ action, target, onClose, onOpenAgent, theme, s }: {
  action: ChangeAction;
  target: Target;
  onClose: () => void;
  onOpenAgent?: (agentId: string) => void;
  theme: Theme;
  s: ActionStyles;
}) {
  const paseo = usePaseo();
  const toast = useToast();
  // Two profile columns only when the dialog body itself is wide enough (not the window).
  const [bodyWidth, setBodyWidth] = useState(0);
  const wide = bodyWidth >= 560;
  const onBodyLayout = (e: LayoutChangeEvent) => {
    const next = Math.round(e.nativeEvent.layout.width);
    setBodyWidth((prev) => (prev === next ? prev : next));
  };
  const { profiles, loading, error: profilesError } = useAgentProfiles();
  const vars = actionVars(target);
  const [profileId, setProfileId] = useState<string | null>(action.profileId);
  const [prompt, setPrompt] = useState(() => fillTemplate(action.prompt, vars));
  const [location, setLocation] = useState<ActionLocation>(action.location);
  const [branch, setBranch] = useState(() => sanitizeBranch(fillTemplate(action.branch, vars)));
  const [focused, setFocused] = useState<"prompt" | "branch" | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const profile = profiles.find((p) => p.id === profileId) ?? (profiles.length === 1 ? profiles[0] : undefined);
  const missingProfile =
    !loading && action.profileId !== null && profileId === action.profileId && !profiles.some((p) => p.id === profileId);
  const branchName = sanitizeBranch(branch);
  const needsBranch = location === "new-worktree" && !branchName;
  const blocker = !profile
    ? "Choose an agent profile"
    : !prompt.trim()
      ? "Enter a prompt"
      : needsBranch
        ? "Enter a branch name"
        : null;
  const canStart = !blocker && !starting;

  const start = async () => {
    if (!profile || !canStart) return;
    setStarting(true);
    setError(null);
    try {
      const agent = await paseo.agents.create({
        cwd: target.cwd,
        config: profileAgentConfig(profile),
        prompt,
        title: `${action.label}: ${target.id}`,
        ...(location === "new-worktree" ? { worktree: { mode: "branch-off" as const, newBranch: branchName } } : {}),
      });
      toast.show(`${action.label} started for ${target.id}`, { variant: "success" });
      onClose();
      onOpenAgent?.(agent.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStarting(false);
    }
  };

  return (
    <Modal
      title={`${action.label} · ${target.id}`}
      icon={<Icon name={action.icon} size={16} color={theme.colors.accent} />}
      open
      onOpenChange={(next) => {
        if (!next && !starting) onClose();
      }}
    >
      <Modal.Content contentContainerStyle={{ padding: 20, gap: 20 }}>
        <View style={s.section} onLayout={onBodyLayout}>
          <Text style={s.eyebrow}>Agent profile</Text>
          {loading ? <Text style={s.caption}>Loading profiles…</Text> : null}
          {profilesError ? <Text style={[s.caption, { color: theme.colors.statusDanger }]}>Profiles could not be read: {profilesError}</Text> : null}
          {!loading && !profilesError && profiles.length === 0 ? (
            <Text style={[s.caption, { color: theme.colors.statusWarning }]}>
              No agent profiles yet. Create one in Paseo's settings.
            </Text>
          ) : null}
          {missingProfile ? (
            <Text style={[s.caption, { color: theme.colors.statusWarning }]}>
              The profile configured for this action no longer exists. Choose another one.
            </Text>
          ) : null}
          <View style={wide ? { flexDirection: "row", flexWrap: "wrap", gap: 8 } : { gap: 8 }}>
            {profiles.map((p) => {
              const selected = p.id === profile?.id;
              return (
                <Pressable
                  key={p.id}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={p.name}
                  onPress={() => setProfileId(p.id)}
                  style={s.profileCard(selected, wide ? Math.floor((bodyWidth - 8) / 2) : null)}
                >
                  <View style={s.radio(selected)}>{selected ? <View style={s.radioDot} /> : null}</View>
                  <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
                    <Text style={s.profileName}>{p.name}</Text>
                    <View style={s.meta}>
                      {profileMeta(p).map((m) => (
                        <Text key={m} style={s.metaTag}>
                          {m}
                        </Text>
                      ))}
                    </View>
                    {p.notes ? <Text style={s.caption}>{p.notes}</Text> : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={s.section}>
          <Text style={s.eyebrow}>Prompt</Text>
          <TextInput
            value={prompt}
            onChangeText={setPrompt}
            onFocus={() => setFocused("prompt")}
            onBlur={() => setFocused(null)}
            multiline
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            accessibilityLabel="Prompt"
            style={[s.field(focused === "prompt"), { minHeight: 76, textAlignVertical: "top" }]}
          />
          {profile?.systemPrompt ? (
            <Text style={s.caption}>
              Plus the profile's system prompt: {profile.systemPrompt}
            </Text>
          ) : null}
        </View>

        <View style={s.section}>
          <Text style={s.eyebrow}>Run in</Text>
          <View style={s.segment} accessibilityRole="radiogroup">
            {LOCATION_OPTIONS.map((option) => {
              const selected = option.value === location;
              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  onPress={() => setLocation(option.value)}
                  style={s.segmentItem(selected)}
                >
                  <Icon name={option.icon} size={14} color={selected ? theme.colors.accent : theme.colors.foregroundMuted} />
                  <Text style={s.segmentText(selected)}>{option.label}</Text>
                </Pressable>
              );
            })}
          </View>
          {location === "new-worktree" ? (
            <>
              <TextInput
                value={branch}
                onChangeText={setBranch}
                onFocus={() => setFocused("branch")}
                onBlur={() => setFocused(null)}
                accessibilityLabel="Branch for the new worktree"
                placeholder="openspec/my-change"
                placeholderTextColor={theme.colors.foregroundMuted}
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
                style={s.field(focused === "branch")}
              />
              <View style={s.callout}>
                <Icon name="Info" size={14} color={theme.colors.foregroundMuted} />
                <Text style={[s.caption, { flex: 1 }]}>
                  Branches off the repository's current branch. Uncommitted changes are not included
                  {branchName && branchName !== branch.trim() ? ` · branch will be ${branchName}` : ""}.
                </Text>
              </View>
            </>
          ) : (
            <View style={s.callout}>
              <Icon name="FolderGit2" size={14} color={theme.colors.foregroundMuted} />
              <Text style={[s.caption, { flex: 1 }]}>
                <Text style={{ color: theme.colors.foreground, fontWeight: "600" }}>{baseName(target.cwd)}</Text>
                {"  "}
                {target.cwd}
              </Text>
            </View>
          )}
        </View>

        {error ? <Text style={[s.caption, { color: theme.colors.statusDanger }]}>{error}</Text> : null}

        <View style={s.footer}>
          <View style={{ flex: 1, minWidth: 0 }}>
            {blocker ? <Text style={[s.caption, { color: theme.colors.statusWarning }]}>{blocker}</Text> : null}
          </View>
          <Pressable accessibilityRole="button" onPress={onClose} disabled={starting} style={s.secondary}>
            <Text style={s.secondaryText}>Cancel</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !canStart }}
            onPress={() => void start()}
            disabled={!canStart}
            style={s.primary(canStart)}
          >
            <Icon name={starting ? "Loader" : "Play"} size={14} color={theme.colors.accentForeground} />
            <Text style={s.primaryText}>{starting ? "Starting…" : "Start agent"}</Text>
          </Pressable>
        </View>
      </Modal.Content>
    </Modal>
  );
}
