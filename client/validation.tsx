// SPDX-License-Identifier: AGPL-3.0-or-later
import { useQuery } from "@tanstack/react-query";
import { useRpc } from "@getpaseo/plugin/client";
import { Markdown } from "@getpaseo/plugin/client/ui";
import { Pressable, ScrollView, Text, View } from "react-native";
import { validateRpc } from "../shared/rpc";
import type { WorkspaceData } from "./data";
import type { Styles } from "./styles";

function ValidateBlock({ ws, styles }: { ws: WorkspaceData; styles: Styles }) {
  const validate = useRpc(validateRpc);
  const query = useQuery({
    queryKey: ["openspec", "validate", ws.cwd],
    queryFn: () => validate({ cwd: ws.cwd }),
    enabled: false,
  });
  return (
    <View style={styles.card}>
      <Text style={styles.heading}>{ws.label}</Text>
      <Pressable accessibilityRole="button" onPress={() => void query.refetch()} style={[styles.chip(false), { alignSelf: "flex-start" }]}>
        <Text style={styles.chipText(false)}>{query.isFetching ? "Validating…" : "Run openspec validate"}</Text>
      </Pressable>
      {query.data && !query.data.available ? <Text style={styles.warning}>{query.data.stderr}</Text> : null}
      {query.data?.available ? (
        <View style={{ gap: 6 }}>
          <Text style={query.data.exitCode === 0 ? styles.muted : styles.danger}>Exit code {query.data.exitCode}</Text>
          {/* TODO(phase-2): map report entries to specs/changes instead of showing raw JSON. */}
          <Markdown>{"```json\n" + JSON.stringify(query.data.report, null, 2) + "\n```"}</Markdown>
        </View>
      ) : null}
      {query.isError ? <Text style={styles.danger}>{String(query.error)}</Text> : null}
    </View>
  );
}

export function Validation({ entries, styles }: { entries: readonly WorkspaceData[]; styles: Styles }) {
  return (
    <ScrollView contentContainerStyle={styles.content}>
      {entries.length === 0 ? <Text style={styles.muted}>No workspace matches the filters.</Text> : null}
      {entries.map((ws) => (
        <ValidateBlock key={ws.key} ws={ws} styles={styles} />
      ))}
    </ScrollView>
  );
}
