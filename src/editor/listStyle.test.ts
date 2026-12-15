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

  it("stores a start value and carries the multilevel format into sublists", () => {
    const editor = createEditor(
      "<ol><li><p>outer</p><ol><li><p>child</p></li></ol></li></ol>",
    );
    caretAt(editor, "outer");
    setListStyle(editor, { numberFormat: "multilevel" });
    setListStyle(editor, { start: 5 });
    const outer = json(editor).content[0];
    const nested = outer?.content?.[0]?.content?.[1];
    expect(outer?.attrs?.numberFormat).toBe("multilevel");
    expect(outer?.attrs?.start).toBe(5);
    expect(nested?.attrs?.numberFormat).toBe("multilevel");
    expect(html(editor).match(/data-number-format="multilevel"/g)).toHaveLength(2);
    expect(html(editor)).toContain('<ol data-number-format="multilevel" start="5">');

    const reparsed = createEditor(editor.getHTML());
    caretAt(reparsed, "outer");
    expect(listStyleAt(reparsed)?.numberFormat).toBe("multilevel");
    expect(listStyleAt(reparsed)?.start).toBe(5);
    reparsed.destroy();
    editor.destroy();
  });

  it("gives a sublist created after choosing multilevel the same format", () => {
    const editor = createEditor("<ol><li><p>one</p></li><li><p>two</p></li></ol>");
    caretAt(editor, "one");
    setListStyle(editor, { numberFormat: "multilevel" });
    caretAt(editor, "two");
    expect(editor.commands.sinkListItem("listItem")).toBe(true);
    const outer = json(editor).content[0];
    const nested = outer?.content?.[0]?.content?.[1];
    expect(nested?.type).toBe("orderedList");
    expect(nested?.attrs?.numberFormat).toBe("multilevel");
    expect(html(editor).match(/data-number-format="multilevel"/g)).toHaveLength(2);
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

  it("stores per-level layout on the innermost list and renders the indent", () => {
    const editor = createEditor(
      "<ul><li><p>outer</p><ul><li><p>child</p></li></ul></li></ul>",
    );
    caretAt(editor, "child");
    setListStyle(editor, {
      leftMargin: 1.5,
      labelSep: 0.5,
      labelWidth: 1.2,
      labelAlign: "left",
    });
    expect(listStyleAt(editor)).toMatchObject({
      leftMargin: 1.5,
      labelSep: 0.5,
      labelWidth: 1.2,
      labelAlign: "left",
    });
    const outer = json(editor).content[0];
    const nested = outer?.content?.[0]?.content?.[1];
    expect(outer?.attrs?.leftMargin ?? null).toBeNull();
    expect(nested?.attrs?.leftMargin).toBe(1.5);

    const rendered = html(editor);
    expect(rendered).toContain('data-left-margin="1.5"');
    expect(rendered).toContain('data-label-sep="0.5"');
    expect(rendered).toContain('data-label-width="1.2"');
    expect(rendered).toContain('data-label-align="left"');
    expect(rendered).toContain("padding-left: 1.5cm");
    expect(rendered).toContain("<ul><li><p>outer</p>");

    const reparsed = createEditor(editor.getHTML());
    caretAt(reparsed, "child");
    expect(listStyleAt(reparsed)).toMatchObject({
      leftMargin: 1.5,
      labelSep: 0.5,
      labelWidth: 1.2,
      labelAlign: "left",
    });
    reparsed.destroy();
    editor.destroy();
  });

  it("clears layout back to the default and folds right alignment into it", () => {
    const editor = createEditor("<ol><li><p>one</p></li></ol>");
    caretAt(editor, "one");
    setListStyle(editor, { leftMargin: 2, labelAlign: "right" });
    expect(listStyleAt(editor)).toMatchObject({ leftMargin: 2, labelAlign: null });
    expect(html(editor)).toContain('data-left-margin="2"');
    expect(html(editor)).toContain("padding-left: 2cm");
    expect(html(editor)).not.toContain("data-label-align");

    setListStyle(editor, {
      leftMargin: null,
      labelSep: null,
      labelWidth: null,
      labelAlign: null,
    });
    expect(listStyleAt(editor)).toMatchObject({
      leftMargin: null,
      labelSep: null,
      labelWidth: null,
      labelAlign: null,
    });
    expect(html(editor)).toBe("<ol><li><p>one</p></li></ol>");
    editor.destroy();
  });
});
