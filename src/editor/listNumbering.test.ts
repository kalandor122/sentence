// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { ListResume } from "./extensions";
import { ListNumbering } from "./listNumbering";

function createEditor(content: string): Editor {
  return new Editor({ extensions: [StarterKit, ListResume, ListNumbering], content });
}

// The browser numbers each <ol> from its start attribute, so this is the
// number the page draws next to the first item.
function drawnStarts(editor: Editor): Array<string | null> {
  return [...editor.view.dom.querySelectorAll("ol")].map((ol) => ol.getAttribute("start"));
}

describe("ListNumbering", () => {
  it("draws a continued list at the number the export will print", () => {
    const editor = createEditor(
      '<ol><li><p>one</p></li><li><p>two</p></li></ol><p>middle</p><ol data-resume=""><li><p>three</p></li><li><p>four</p></li></ol>',
    );
    expect(drawnStarts(editor)).toEqual([null, "3"]);
    // Display only: the document still holds the resume flag, not a start
    // that the LaTeX export would write as a second, conflicting number.
    expect(editor.getHTML()).not.toContain('start="3"');
    editor.destroy();
  });

  it("keeps counting across a paragraph and an intervening bullet list", () => {
    const editor = createEditor(
      '<ol><li><p>one</p></li></ol><p>middle</p><ul><li><p>bullet</p></li></ul><ol data-resume=""><li><p>two</p></li></ol>',
    );
    expect(drawnStarts(editor)).toEqual([null, "2"]);
    editor.destroy();
  });

  it("continues a nested list across the parent items that hold it", () => {
    const editor = createEditor(
      '<ol><li><p>a</p><ol><li><p>x</p></li></ol></li><li><p>b</p><ol data-resume=""><li><p>y</p></li></ol></li></ol>',
    );
    // enumi/enumii are global counters, so the nested list under the second
    // parent item continues the nested list under the first one: (a) then (b).
    expect(drawnStarts(editor)).toEqual([null, null, "2"]);
    editor.destroy();
  });

  it("follows an edit to the earlier list", () => {
    const editor = createEditor(
      '<ol><li><p>one</p></li></ol><p>middle</p><ol data-resume=""><li><p>two</p></li></ol>',
    );
    expect(drawnStarts(editor)).toEqual([null, "2"]);
    editor.commands.setTextSelection(2);
    editor.commands.splitListItem("listItem");
    editor.commands.insertContent("one and a half");
    expect(drawnStarts(editor)).toEqual([null, "3"]);
    editor.destroy();
  });

  it("adds no start to an ordinary list or one with nothing before it", () => {
    const ordinary = createEditor("<ol><li><p>one</p></li></ol>");
    expect(drawnStarts(ordinary)).toEqual([null]);
    ordinary.destroy();

    const alone = createEditor(
      '<p>before</p><ol data-resume=""><li><p>one</p></li></ol>',
    );
    expect(drawnStarts(alone)).toEqual([null]);
    alone.destroy();
  });
});
