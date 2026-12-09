// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseInline } from "../shared/inline";

test("plain text stays a single text node", () => {
  assert.deepEqual(parseInline("The system MUST respond"), [{ kind: "text", text: "The system MUST respond" }]);
});

test("bold, italic and code are recognised", () => {
  assert.deepEqual(parseInline("a **b** *c* `d`"), [
    { kind: "text", text: "a " },
    { kind: "bold", children: [{ kind: "text", text: "b" }] },
    { kind: "text", text: " " },
    { kind: "italic", children: [{ kind: "text", text: "c" }] },
    { kind: "text", text: " " },
    { kind: "code", text: "d" },
  ]);
});

test("code content is not parsed further", () => {
  assert.deepEqual(parseInline("`**x**`"), [{ kind: "code", text: "**x**" }]);
});

test("links keep href and parsed label", () => {
  assert.deepEqual(parseInline("see [the **docs**](https://example.com)"), [
    { kind: "text", text: "see " },
    { kind: "link", href: "https://example.com", children: [
        { kind: "text", text: "the " },
        { kind: "bold", children: [{ kind: "text", text: "docs" }] },
      ],
    },
  ]);
});

test("unmatched markers and snake_case stay literal", () => {
  assert.deepEqual(parseInline("2 * 3 and snake_case_name and **open"), [
    { kind: "text", text: "2 * 3 and snake_case_name and **open" },
  ]);
});

test("escapes yield literal characters", () => {
  assert.deepEqual(parseInline("\\*not italic\\*"), [{ kind: "text", text: "*not italic*" }]);
});
