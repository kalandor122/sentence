// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { Citation } from "./extensions";
import { selectionHasText } from "./selection";

function citationEditor() {
  return new Editor({
    extensions: [StarterKit, Citation],
    content: {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Body " },
            { type: "citation", attrs: { key: "sentence2026" } },
            { type: "text", text: " tail" },
          ],
        },
      ],
    },
  });
}

describe("selectionHasText", () => {
  it("accepts a selection of text", () => {
    const editor = citationEditor();
    editor.commands.setTextSelection({ from: 1, to: 5 });
    expect(selectionHasText(editor)).toBe(true);
    editor.destroy();
  });

  it("rejects a selection holding only a citation", () => {
    const editor = citationEditor();
    editor.commands.setTextSelection({ from: 6, to: 7 });
    expect(selectionHasText(editor)).toBe(false);
    editor.destroy();
  });

  it("accepts a selection mixing text and a citation", () => {
    const editor = citationEditor();
    editor.commands.setTextSelection({ from: 1, to: 7 });
    expect(selectionHasText(editor)).toBe(true);
    editor.destroy();
  });

  it("rejects a caret and a whitespace-only selection", () => {
    const editor = new Editor({
      extensions: [StarterKit],
      content: "<p>   </p>",
    });
    editor.commands.setTextSelection(2);
    expect(selectionHasText(editor)).toBe(false);
    editor.commands.setTextSelection({ from: 1, to: 4 });
    expect(selectionHasText(editor)).toBe(false);
    editor.destroy();
  });
});
