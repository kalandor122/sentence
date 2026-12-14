// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import type { SentenceDocument } from "../lib/types";
import { ListStyle, listStyleAt, setListStyle } from "./listStyle";

function json(editor: Editor): SentenceDocument {
  return editor.getJSON() as SentenceDocument;
}

function createEditor(content: string): Editor {
  return new Editor({ extensions: [StarterKit, ListStyle], content });
}

// StarterKit's trailing-node extension appends an empty paragraph after a
// list; it is editor scaffolding, not the list being formatted.
function html(editor: Editor): string {
  return editor.getHTML().replace(/<p><\/p>$/, "");
}

function caretAt(editor: Editor, text: string): void {
  let position = -1;
  editor.state.doc.descendants((node, pos) => {
    if (position < 0 && node.isText && node.text === text) position = pos + 1;
  });
  expect(position).toBeGreaterThan(0);
  editor.commands.setTextSelection(position);
}

describe("list style", () => {
  it("stores the chosen bullet on the list and renders it as a marker", () => {
    const editor = createEditor("<ul><li><p>one</p></li><li><p>two</p></li></ul>");
    caretAt(editor, "one");
    expect(listStyleAt(editor)?.bullet).toBe("disc");
    setListStyle(editor, { bullet: "square" });
    expect(json(editor).content[0]?.attrs?.bullet).toBe("square");
    expect(html(editor)).toBe(
      '<ul data-bullet="square"><li><p>one</p></li><li><p>two</p></li></ul>',
    );
    editor.destroy();
  });

  it("applies the format only to the innermost list around the caret", () => {
    const editor = createEditor(
      "<ul><li><p>outer</p><ul><li><p>child</p></li></ul></li></ul>",
    );
    caretAt(editor, "child");
    setListStyle(editor, { bullet: "circle" });
    const outer = json(editor).content[0];
    const nested = outer?.content?.[0]?.content?.[1];
    expect(outer?.attrs?.bullet ?? null).toBeNull();
    expect(nested?.attrs?.bullet).toBe("circle");
    expect(html(editor)).toContain('<ul data-bullet="circle">');
    editor.destroy();
  });

  it("keeps a chosen numbering and reads it back from the rendered list", () => {
    const editor = createEditor("<ol><li><p>one</p></li></ol>");
    caretAt(editor, "one");
    expect(listStyleAt(editor)?.numberFormat).toBe("arabic");
    setListStyle(editor, { numberFormat: "lower-roman" });
    expect(html(editor)).toBe(
      '<ol data-number-format="lower-roman"><li><p>one</p></li></ol>',
    );

    const reparsed = createEditor(editor.getHTML());
    caretAt(reparsed, "one");
    expect(listStyleAt(reparsed)?.numberFormat).toBe("lower-roman");
    reparsed.destroy();
    editor.destroy();
  });

  it("offers no format outside a list", () => {
    const editor = createEditor("<p>plain</p>");
    caretAt(editor, "plain");
    expect(listStyleAt(editor)).toBeNull();
    setListStyle(editor, { bullet: "square" });
    expect(json(editor).content[0]?.attrs?.bullet).toBeUndefined();
    editor.destroy();
  });
});
