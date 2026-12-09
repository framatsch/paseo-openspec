// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from "react";
import { Linking, Text } from "react-native";
import { parseInline, type InlineNode } from "../shared/inline";
import type { Styles, Theme } from "./styles";

const NORMATIVE_RE = /\b(MUST NOT|SHALL NOT|MUST|SHALL)\b/;
const SAFE_LINK_RE = /^https?:\/\//i;

interface Ctx {
  theme: Theme;
  /** Emphasizes MUST / SHALL (and NOT) in plain text. */
  normative: boolean;
}

function plain(text: string, ctx: Ctx, key: number): ReactNode {
  if (!ctx.normative) return text;
  return text.split(NORMATIVE_RE).map((part, i) =>
    i % 2 === 1 ? (
      <Text key={`${key}.${i}`} style={{ color: ctx.theme.colors.statusDanger, fontWeight: "700" }}>
        {part}
      </Text>
    ) : (
      part
    ),
  );
}

function render(nodes: InlineNode[], ctx: Ctx): ReactNode[] {
  return nodes.map((node, i) => {
    switch (node.kind) {
      case "text":
        return <Text key={i}>{plain(node.text, ctx, i)}</Text>;
      case "code":
        return (
          <Text
            key={i}
            style={{
              fontFamily: "monospace",
              fontSize: 13,
              backgroundColor: ctx.theme.colors.surface2,
              color: ctx.theme.colors.foreground,
            }}
          >
            {` ${node.text} `}
          </Text>
        );
      case "bold":
        return (
          <Text key={i} style={{ fontWeight: "700" }}>
            {render(node.children, ctx)}
          </Text>
        );
      case "italic":
        return (
          <Text key={i} style={{ fontStyle: "italic" }}>
            {render(node.children, ctx)}
          </Text>
        );
      case "strike":
        return (
          <Text key={i} style={{ textDecorationLine: "line-through" }}>
            {render(node.children, ctx)}
          </Text>
        );
      case "link":
        return (
          <Text
            key={i}
            accessibilityRole="link"
            style={{ color: ctx.theme.colors.accent, textDecorationLine: "underline" }}
            onPress={SAFE_LINK_RE.test(node.href) ? () => void Linking.openURL(node.href) : undefined}
          >
            {render(node.children, ctx)}
          </Text>
        );
    }
  });
}

/** Single-line spec prose with inline Markdown (bold, italic, code, links) rendered natively. */
export function InlineText({ text, theme, styles, normative = false, prefix }: {
  text: string;
  theme: Theme;
  styles: Styles;
  normative?: boolean;
  /** Rendered before the text inside the same paragraph (e.g. a scenario keyword). */
  prefix?: ReactNode;
}) {
  return (
    <Text style={styles.text}>
      {prefix}
      {render(parseInline(text), { theme, normative })}
    </Text>
  );
}
