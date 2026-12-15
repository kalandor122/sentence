// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../lib/defaults";
import { documentToLatex } from "../lib/latex";
import type { SentenceDocument } from "../lib/types";
import { FormattingMarks, setFormattingMarks } from "./formattingMarks";

function marks(editor: Editor, kind: string): HTMLElement[] {
  return Array.from(
    editor.view.dom.querySelectorAll<HTMLElement>(`[data-formatting-mark="${kind}"]`),
  );
}

const content: SentenceDocument = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Heading" }] },
    { type: "paragraph", content: [{ type: "text", text: "Alpha beta\tGamma" }] },
    { type: "paragraph", content: [{ type: "text", text: "Delta  epsilon" }] },
    { type: "paragraph" },
  ],
};

describe("FormattingMarks decorations", () => {
  it("shows paragraph, space and tab marks and restores the clean view when toggled off", () => {
    const editor = new Editor({ extensions: [StarterKit, FormattingMarks], content });
    const jsonBefore = JSON.stringify(editor.getJSON());
    const htmlBefore = editor.getHTML();
    const latexBefore = documentToLatex(content, DEFAULT_SETTINGS);

    expect(editor.view.dom.querySelectorAll("[data-formatting-mark]")).toHaveLength(0);

    setFormattingMarks(editor, true);

    const paragraphMarks = marks(editor, "paragraph");
    expect(paragraphMarks).toHaveLength(4);
    expect(paragraphMarks[0]?.textContent).toBe("¶");
    expect(paragraphMarks[0]?.className).toContain("formatting-mark-paragraph");
    expect(marks(editor, "space")).toHaveLength(3);
    expect(marks(editor, "tab")).toHaveLength(1);
    expect(marks(editor, "tab")[0]?.textContent).toBe("\t");

    // The marks are decorations only: the document, its HTML and its LaTeX
    // export are byte-identical with the marks on.
    expect(JSON.stringify(editor.getJSON())).toBe(jsonBefore);
    expect(editor.getHTML()).toBe(htmlBefore);
    expect(documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS)).toBe(
      latexBefore,
    );

    setFormattingMarks(editor, false);
    expect(editor.view.dom.querySelectorAll("[data-formatting-mark]")).toHaveLength(0);
    expect(JSON.stringify(editor.getJSON())).toBe(jsonBefore);
    expect(documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS)).toBe(
      latexBefore,
    );
    editor.destroy();
  });

  it("toggles without adding a document change or an undo step", () => {
    const editor = new Editor({
      extensions: [StarterKit, FormattingMarks],
      content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "One" }] }] },
    });
    let documentChanged = false;
    editor.on("transaction", ({ transaction }) => {
      if (transaction.docChanged) documentChanged = true;
    });
    setFormattingMarks(editor, true);
    expect(documentChanged).toBe(false);
    expect(editor.can().undo()).toBe(false);
    editor.destroy();
  });

  it("marks new spaces after an edit while the marks stay on", () => {
    const editor = new Editor({
      extensions: [StarterKit, FormattingMarks],
      content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Alpha" }] }] },
    });
    setFormattingMarks(editor, true);
    expect(marks(editor, "space")).toHaveLength(0);
    editor.view.dispatch(editor.state.tr.insertText(" beta", 6));
    expect(marks(editor, "space")).toHaveLength(1);
    expect(marks(editor, "paragraph")).toHaveLength(1);
    setFormattingMarks(editor, false);
    expect(editor.view.dom.querySelectorAll("[data-formatting-mark]")).toHaveLength(0);
    editor.destroy();
  });
});
