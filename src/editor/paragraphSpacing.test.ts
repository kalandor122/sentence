// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import {
  paragraphIndentAt,
  ParagraphSpacing,
  setParagraphSpacing,
} from "./paragraphSpacing";
import type { JSONValue } from "../lib/types";

function makeEditor(attrs?: Record<string, JSONValue>) {
  return new Editor({
    extensions: [StarterKit, ParagraphSpacing],
    content: {
      type: "doc",
      content: [
        {
          type: "paragraph",
          ...(attrs ? { attrs } : {}),
          content: [{ type: "text", text: "Alpha beta" }],
        },
      ],
    },
  });
}

describe("ParagraphSpacing indents and line spacing", () => {
  it("renders left/right indents, first-line indent and line spacing as inline CSS", () => {
    const editor = makeEditor({
      leftIndent: 2,
      rightIndent: 1,
      specialIndent: "firstLine",
      specialIndentBy: 1,
      lineSpacing: 1.5,
    });
    const html = editor.getHTML();
    expect(html).toContain("margin-left: 2cm");
    expect(html).toContain("margin-right: 1cm");
    expect(html).toContain("text-indent: 1cm");
    expect(html).toContain("line-height:");
    expect(html).toContain('data-left-indent="2"');
    expect(html).toContain('data-special-indent="firstLine"');
    expect(html).toContain('data-line-spread="1.5"');
    editor.destroy();
  });

  it("renders a hanging indent as a negative text-indent with matching padding", () => {
    const editor = makeEditor({
      specialIndent: "hanging",
      specialIndentBy: 1.5,
    });
    const html = editor.getHTML();
    expect(html).toContain("text-indent: -1.5cm");
    expect(html).toContain("padding-left: 1.5cm");
    editor.destroy();
  });

  it("keeps every indent attribute through an HTML reload", () => {
    const editor = makeEditor({
      leftIndent: 2,
      rightIndent: 1,
      specialIndent: "hanging",
      specialIndentBy: 1.5,
      lineSpacing: 2,
    });
    const html = editor.getHTML();
    const reloaded = new Editor({
      extensions: [StarterKit, ParagraphSpacing],
      content: html,
    });
    expect(reloaded.getJSON().content?.[0]?.attrs).toMatchObject({
      leftIndent: 2,
      rightIndent: 1,
      specialIndent: "hanging",
      specialIndentBy: 1.5,
      lineSpacing: 2,
    });
    editor.destroy();
    reloaded.destroy();
  });

  it("reads the first selected paragraph and patches every selected paragraph", () => {
    const editor = new Editor({
      extensions: [StarterKit, ParagraphSpacing],
      content: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "One" }] },
          {
            type: "paragraph",
            attrs: { leftIndent: 2, specialIndent: "firstLine", specialIndentBy: 1 },
            content: [{ type: "text", text: "Two" }],
          },
        ],
      },
    });
    editor.commands.setTextSelection(9);
    expect(paragraphIndentAt(editor)).toMatchObject({
      left: 2,
      special: "firstLine",
      by: 1,
      lineSpacing: null,
    });
    editor.commands.selectAll();
    setParagraphSpacing(editor, {
      rightIndent: 1.5,
      specialIndent: "hanging",
      specialIndentBy: 0.5,
      lineSpacing: 1.15,
    });
    const paragraphs = editor.getJSON().content ?? [];
    for (const paragraph of paragraphs) {
      expect(paragraph.attrs).toMatchObject({
        rightIndent: 1.5,
        specialIndent: "hanging",
        specialIndentBy: 0.5,
        lineSpacing: 1.15,
      });
    }
    editor.destroy();
  });
});
