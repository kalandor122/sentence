// @vitest-environment jsdom
import { Editor, Extension } from "@tiptap/core";
import { TableKit } from "@tiptap/extension-table";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { changeIndent, nestListItem } from "./indent";
import { ParagraphSpacing } from "./paragraphSpacing";
import { CaptionTable } from "./table";

function paragraphEditor() {
  const editor = new Editor({
    extensions: [StarterKit, ParagraphSpacing],
    content: "<p>Alpha beta</p>",
  });
  editor.commands.setTextSelection(1);
  return editor;
}

function listEditor(html: string, caret: number) {
  const editor = new Editor({ extensions: [StarterKit], content: html });
  editor.commands.setTextSelection(caret);
  return editor;
}

// Caret at the end of the given text, found by content so the tests do not
// depend on hand-counted positions.
function selectEnd(editor: Editor, text: string) {
  let pos = -1;
  editor.state.doc.descendants((node, offset) => {
    if (pos < 0 && node.isText && node.text === text) pos = offset + node.nodeSize - 1;
    return pos < 0;
  });
  editor.commands.setTextSelection(pos);
}

describe("changeIndent", () => {
  it("steps a paragraph's left indent by Word's half inch instead of wrapping a quote", () => {
    const editor = paragraphEditor();
    expect(changeIndent(editor, false)).toBe(true);
    expect(editor.getHTML()).not.toContain("<blockquote>");
    expect(editor.state.doc.firstChild?.attrs.leftIndent).toBe(1.27);
    expect(changeIndent(editor, false)).toBe(true);
    expect(editor.state.doc.firstChild?.attrs.leftIndent).toBe(2.54);
    editor.destroy();
  });

  it("outdents by the half-inch step and stops at the margin", () => {
    const editor = paragraphEditor();
    expect(changeIndent(editor, true)).toBe(false);
    expect(changeIndent(editor, false)).toBe(true);
    expect(changeIndent(editor, true)).toBe(true);
    expect(editor.state.doc.firstChild?.attrs.leftIndent ?? null).toBeNull();
    expect(editor.state.doc.firstChild?.textContent).toBe("Alpha beta");
    expect(changeIndent(editor, true)).toBe(false);
    editor.destroy();
  });
});

describe("nestListItem", () => {
  it("nests a later item under its previous sibling", () => {
    const editor = listEditor("<ul><li><p>First</p></li><li><p>Second</p></li></ul>", 12);
    expect(nestListItem(editor, false)).toBe(true);
    expect(editor.getHTML()).toContain("<li><p>First</p><ul><li><p>Second</p></li></ul></li>");
    editor.destroy();
  });

  it("keeps the key checked on a first item that has nowhere to nest", () => {
    const editor = listEditor("<ul><li><p>Only</p></li></ul>", 3);
    const before = editor.getHTML();
    expect(nestListItem(editor, false)).toBe(true);
    expect(editor.getHTML()).toBe(before);
    editor.destroy();
  });

  it("nests up to the fourth level LaTeX can write", () => {
    const editor = new Editor({
      extensions: [StarterKit],
      content:
        "<ol><li><p>L1</p><ol><li><p>L2</p><ol><li><p>A</p></li><li><p>L3</p></li></ol></li></ol></li></ol>",
    });
    selectEnd(editor, "L3");
    expect(nestListItem(editor, false)).toBe(true);
    expect(editor.getHTML()).toContain(
      "<li><p>A</p><ol><li><p>L3</p></li></ol></li>",
    );
    editor.destroy();
  });

  it("refuses a fifth level and leaves the fourth in place", () => {
    const editor = new Editor({
      extensions: [StarterKit],
      content:
        "<ol><li><p>L1</p><ol><li><p>L2</p><ol><li><p>L3</p><ol><li><p>L4a</p></li><li><p>L4b</p></li></ol></li></ol></li></ol></li></ol>",
    });
    selectEnd(editor, "L4b");
    const before = editor.getHTML();
    expect(nestListItem(editor, false)).toBe(true);
    expect(editor.getHTML()).toBe(before);
    editor.destroy();
  });

  it("refuses to sink a parent whose sublist already reaches the fourth level", () => {
    const editor = new Editor({
      extensions: [StarterKit],
      content:
        "<ol><li><p>L1</p><ol><li><p>L2</p><ol><li><p>A</p></li><li><p>L3</p><ol><li><p>L4a</p></li><li><p>L4b</p></li></ol></li></ol></li></ol></li></ol>",
    });
    selectEnd(editor, "L3");
    const before = editor.getHTML();
    expect(nestListItem(editor, false)).toBe(true);
    expect(editor.getHTML()).toBe(before);
    editor.destroy();
  });

  it("leaves the key alone outside lists", () => {
    const editor = paragraphEditor();
    expect(nestListItem(editor, false)).toBe(false);
    editor.destroy();
  });

  it("leaves Tab to the table when the list sits in a cell", () => {
    const editor = new Editor({
      extensions: [
        StarterKit,
        TableKit.configure({ table: false }),
        CaptionTable,
        // Same priority and shortcut as the page's Tab handler.
        Extension.create({
          name: "testTabNest",
          priority: 200,
          addKeyboardShortcuts() {
            return { Tab: () => nestListItem(this.editor, false) };
          },
        }),
      ],
      content:
        "<table><tbody><tr><td><ul><li><p>a</p></li><li><p>b</p></li></ul></td><td><p>next</p></td></tr></tbody></table>",
    });
    selectEnd(editor, "b");
    const before = editor.getHTML();
    const event = new KeyboardEvent("keydown", {
      key: "Tab",
      bubbles: true,
      cancelable: true,
    });
    expect(editor.view.someProp("handleKeyDown", (handler) => handler(editor.view, event))).toBe(
      true,
    );
    expect(editor.getHTML()).toBe(before);
    expect(editor.state.selection.$from.parent.textContent).toBe("next");
    editor.destroy();
  });

  it("outdents only the middle item and leaves its siblings in the sublist", () => {
    const editor = new Editor({
      extensions: [StarterKit],
      content:
        "<ul><li><p>outer</p><ul><li><p>child one</p></li><li><p>child two</p></li><li><p>child three</p></li></ul></li></ul>",
    });
    selectEnd(editor, "child two");
    expect(nestListItem(editor, true)).toBe(true);
    expect(editor.getHTML()).toContain(
      "<li><p>outer</p><ul><li><p>child one</p></li><li><p>child three</p></li></ul></li><li><p>child two</p></li>",
    );
    expect(editor.state.selection.$from.parent.textContent).toBe("child two");
    editor.destroy();
  });

  it("outdents the first item without taking the rest of the sublist", () => {
    const editor = new Editor({
      extensions: [StarterKit],
      content:
        "<ul><li><p>outer</p><ul><li><p>child one</p></li><li><p>child two</p></li><li><p>child three</p></li></ul></li></ul>",
    });
    selectEnd(editor, "child one");
    expect(nestListItem(editor, true)).toBe(true);
    expect(editor.getHTML()).toContain(
      "<li><p>outer</p><ul><li><p>child two</p></li><li><p>child three</p></li></ul></li><li><p>child one</p></li>",
    );
    editor.destroy();
  });

  it("keeps the numbers of the items after a top-level numbered item is outdented", () => {
    const editor = listEditor(
      "<ol><li><p>one</p></li><li><p>two</p></li><li><p>three</p></li></ol>",
      1,
    );
    selectEnd(editor, "two");
    expect(nestListItem(editor, true)).toBe(true);
    expect(editor.getHTML()).toContain(
      "<p>two</p><ol start=\"3\"><li><p>three</p></li></ol>",
    );
    editor.destroy();
  });

  it("keeps a numbered list start when outdenting its first item", () => {
    const editor = listEditor(
      "<ol start=\"4\"><li><p>four</p></li><li><p>five</p></li><li><p>six</p></li></ol>",
      1,
    );
    selectEnd(editor, "four");
    expect(nestListItem(editor, true)).toBe(true);
    expect(editor.getHTML()).toContain("<ol start=\"5\"><li><p>five</p></li><li><p>six</p></li></ol>");
    editor.destroy();
  });

  it("keeps a numbered sublist together when outdenting an item", () => {
    const editor = new Editor({
      extensions: [StarterKit],
      content:
        "<ol><li><p>outer</p><ol><li><p>child one</p></li><li><p>child two</p></li><li><p>child three</p></li></ol></li></ol>",
    });
    selectEnd(editor, "child two");
    expect(nestListItem(editor, true)).toBe(true);
    expect(editor.getHTML()).toContain(
      "<li><p>outer</p><ol><li><p>child one</p></li><li><p>child three</p></li></ol></li><li><p>child two</p></li>",
    );
    editor.destroy();
  });
});
