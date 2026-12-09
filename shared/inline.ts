// SPDX-License-Identifier: AGPL-3.0-or-later

/** Inline Markdown node, as used by single-line spec text (requirement statements, scenario steps). */
export type InlineNode =
  | { kind: "text"; text: string }
  | { kind: "code"; text: string }
  | { kind: "bold"; children: InlineNode[] }
  | { kind: "italic"; children: InlineNode[] }
  | { kind: "strike"; children: InlineNode[] }
  | { kind: "link"; href: string; children: InlineNode[] };

const CODE_RE = /`([^`]+)`/y;
const BOLD_RE = /\*\*(?=\S)(.+?)(?<=\S)\*\*|__(?=\S)(.+?)(?<=\S)__/y;
const STRIKE_RE = /~~(?=\S)(.+?)(?<=\S)~~/y;
const ITALIC_RE = /\*(?=[^\s*])(.+?)(?<=[^\s*])\*|(?<![A-Za-z0-9_])_(?=[^\s_])(.+?)(?<=[^\s_])_(?![A-Za-z0-9_])/y;
const LINK_RE = /\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/y;
const ESCAPE_RE = /\\([\\`*_~[\]()#+\-.!>])/y;
const SPECIAL = /[`*_~[\\]/;

function match(re: RegExp, text: string, at: number): RegExpExecArray | null {
  re.lastIndex = at;
  return re.exec(text);
}

/** Parses the inline Markdown subset used in spec prose. Never throws; unmatched markers stay literal. */
export function parseInline(text: string): InlineNode[] {
  const nodes: InlineNode[] = [];
  let buffer = "";
  const flush = () => {
    if (buffer) nodes.push({ kind: "text", text: buffer });
    buffer = "";
  };

  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (!SPECIAL.test(ch)) {
      buffer += ch;
      i += 1;
      continue;
    }
    let m: RegExpExecArray | null;
    if ((m = match(ESCAPE_RE, text, i))) {
      buffer += m[1];
    } else if ((m = match(CODE_RE, text, i))) {
      flush();
      nodes.push({ kind: "code", text: m[1] });
    } else if ((m = match(BOLD_RE, text, i))) {
      flush();
      nodes.push({ kind: "bold", children: parseInline(m[1] ?? m[2]) });
    } else if ((m = match(STRIKE_RE, text, i))) {
      flush();
      nodes.push({ kind: "strike", children: parseInline(m[1]) });
    } else if ((m = match(ITALIC_RE, text, i))) {
      flush();
      nodes.push({ kind: "italic", children: parseInline(m[1] ?? m[2]) });
    } else if (ch === "[" && (m = match(LINK_RE, text, i))) {
      flush();
      nodes.push({ kind: "link", href: m[2], children: parseInline(m[1]) });
    } else {
      buffer += ch;
      i += 1;
      continue;
    }
    i += m[0].length;
  }
  flush();
  return nodes;
}
