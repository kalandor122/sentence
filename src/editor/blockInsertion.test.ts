// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { MathBlock, MathInline } from "./extensions";
import { documentToLatex, latexToDocument } from "../lib/latex";
import { DEFAULT_SETTINGS } from "../lib/defaults";
import type { SentenceDocument } from "../lib/types";
import { insertMathContent } from "./selection";

function createEditor(): Editor {
  return new Editor({
    extensions: [StarterKit, MathBlock, MathInline],
    content: {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Intro text" }] },
        { type: "paragraph", content: [{ type: "text", text: "More text" }] },
      ],
    },
  });
}

function mathLatexes(editor: Editor, type: string): string[] {
  const result: string[] = [];
  editor.state.doc.descendants((node) => {
    if (node.type.name === type) result.push(String(node.attrs.latex));
  });
  return result;
}

describe("inserting consecutive equations from the equation dialog", () => {
  it("keeps the first display equation when a second one is inserted right after it", () => {
    const editor = createEditor();
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);

    insertMathContent(editor, true, { latex: "first = 1", numbered: false, label: null });
    // Without clicking in the document, the freshly inserted block is still selected.
    insertMathContent(editor, true, { latex: "second = 2", numbered: false, label: null });

    expect(mathLatexes(editor, "mathBlock")).toEqual(["first = 1", "second = 2"]);
    // Only one caret paragraph follows the equations, not stacked blanks:
    // 2 initial text paragraphs + 2 mathBlocks + 1 trailing empty paragraph.
    expect(editor.state.doc.lastChild?.type.name).toBe("paragraph");
    expect(editor.state.doc.childCount).toBe(5);

    const doc = editor.getJSON() as SentenceDocument;
    const tex = documentToLatex(doc, DEFAULT_SETTINGS);
    expect(tex).toContain("\\begin{equation*}\nfirst = 1\n\\end{equation*}");
    expect(tex).toContain("\\begin{equation*}\nsecond = 2\n\\end{equation*}");
    expect(tex.indexOf("first = 1")).toBeLessThan(tex.indexOf("second = 2"));
    const reimported = latexToDocument(tex, DEFAULT_SETTINGS).document;
    expect(documentToLatex(reimported, DEFAULT_SETTINGS)).toBe(tex);
    editor.destroy();
  });

  it("inserts a display equation after an equation block the user selected", () => {
    const editor = createEditor();
    insertMathContent(editor, true, { latex: "first = 1", numbered: false, label: null });
    // Simulate clicking the equation block itself (NodeSelection on it).
    let blockPos = -1;
    editor.state.doc.forEach((node, offset) => {
      if (node.type.name === "mathBlock") blockPos = offset;
    });
    editor.commands.setNodeSelection(blockPos);

    insertMathContent(editor, true, { latex: "second = 2", numbered: false, label: null });

    expect(mathLatexes(editor, "mathBlock")).toEqual(["first = 1", "second = 2"]);
    editor.destroy();
  });
});
