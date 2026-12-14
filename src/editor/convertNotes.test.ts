// @vitest-environment jsdom
import { Editor, type JSONContent } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../lib/defaults";
import { documentToLatex } from "../lib/latex";
import type { SentenceDocument } from "../lib/types";
import { convertNotesInEditor, noteCounts } from "./convertNotes";
import { Endnote, Footnote } from "./extensions";

const footnotes = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "First claim." },
        { type: "footnote", attrs: { text: "First note." } },
      ],
    },
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Second claim." },
        { type: "footnote", attrs: { text: "Second note." } },
      ],
    },
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Third claim." },
        { type: "footnote", attrs: { text: "Third note." } },
      ],
    },
  ],
};

function makeEditor(content: JSONContent): Editor {
  return new Editor({ extensions: [StarterKit, Footnote, Endnote], content });
}

describe("convertNotesInEditor (PAR-34)", () => {
  it("converts three footnotes in one undo step and undo restores them", () => {
    const editor = makeEditor(footnotes);
    const before = editor.getJSON();
    expect(noteCounts(editor)).toEqual({ footnote: 3, endnote: 0 });

    expect(convertNotesInEditor(editor, "endnote")).toBe(3);
    expect(noteCounts(editor)).toEqual({ footnote: 0, endnote: 3 });
    const converted = editor.getJSON() as SentenceDocument;
    const latex = documentToLatex(converted, DEFAULT_SETTINGS);
    expect(latex.match(/\\endnote\{/g)).toHaveLength(3);
    expect(latex.match(/\\theendnotes/g)).toHaveLength(1);
    expect(latex).not.toContain("\\footnote");

    expect(editor.can().undo()).toBe(true);
    editor.commands.undo();
    expect(noteCounts(editor)).toEqual({ footnote: 3, endnote: 0 });
    expect(editor.getJSON()).toEqual(before);
    const restored = documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS);
    expect(restored.match(/\\footnote\{/g)).toHaveLength(3);
    expect(restored).not.toContain("\\endnote");
    expect(restored).not.toContain("\\theendnotes");
    editor.destroy();
  });

  it("converts endnotes back to footnotes and keeps explicit numbers", () => {
    const editor = makeEditor({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Pinned." },
            { type: "endnote", attrs: { text: "Pinned note.", number: "2" } },
          ],
        },
      ],
    });
    expect(convertNotesInEditor(editor, "footnote")).toBe(1);
    expect(noteCounts(editor)).toEqual({ footnote: 1, endnote: 0 });
    const restored = editor.getJSON() as SentenceDocument;
    expect(restored.content[0]?.content?.[1]?.attrs).toEqual({
      text: "Pinned note.",
      number: "2",
      mark: null,
    });
    const latex = documentToLatex(restored, DEFAULT_SETTINGS);
    expect(latex).toContain("\\footnote[2]{Pinned note.}");
    expect(latex).not.toContain("\\endnote");
    expect(latex).not.toContain("\\theendnotes");
    editor.destroy();
  });

  it("keeps the conversion a separate undo step from the edit before it", () => {
    const editor = makeEditor(footnotes);
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);
    editor.commands.insertContent(" More.");
    expect(convertNotesInEditor(editor, "endnote")).toBe(3);
    expect(noteCounts(editor)).toEqual({ footnote: 0, endnote: 3 });

    editor.commands.undo();
    expect(noteCounts(editor)).toEqual({ footnote: 3, endnote: 0 });
    // Only the conversion is undone; the text typed before it stays.
    expect(editor.getText()).toContain("More.");
    editor.destroy();
  });

  it("leaves the document and its history alone when there is nothing to convert", () => {
    const editor = makeEditor({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Plain body." }] }],
    });
    expect(convertNotesInEditor(editor, "endnote")).toBe(0);
    expect(editor.can().undo()).toBe(false);
    expect(noteCounts(null)).toEqual({ footnote: 0, endnote: 0 });
    editor.destroy();
  });
});
