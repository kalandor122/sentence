// @vitest-environment jsdom
import { Editor, type JSONContent } from "@tiptap/core";
import { TableKit } from "@tiptap/extension-table";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../lib/defaults";
import { documentToLatex } from "../lib/latex";
import type { SentenceDocument } from "../lib/types";
import {
  convertTableToTextInEditor,
  convertTextToTableInEditor,
  tableTextTarget,
} from "./convertTable";
import { CaptionTable } from "./table";

function cell(type: "tableHeader" | "tableCell", text: string): JSONContent {
  return { type, content: [{ type: "paragraph", content: [{ type: "text", text }] }] };
}

function makeEditor(content: JSONContent): Editor {
  return new Editor({
    extensions: [
      StarterKit.configure({ trailingNode: false }),
      TableKit.configure({ table: false }),
      CaptionTable,
    ],
    content,
  });
}

function placeCursorInText(editor: Editor, text: string): void {
  let target = -1;
  editor.state.doc.descendants((node, pos) => {
    if (target < 0 && node.isText && node.text?.includes(text)) target = pos + 1;
  });
  if (target < 0) throw new Error(`no text "${text}"`);
  editor.commands.setTextSelection(target);
}

describe("convertTableInEditor (PAR-56)", () => {
  const tableDocument: JSONContent = {
    type: "doc",
    content: [
      {
        type: "table",
        content: [
          {
            type: "tableRow",
            content: [
              cell("tableHeader", "Label"),
              cell("tableHeader", "Value"),
              cell("tableHeader", "Unit"),
            ],
          },
          {
            type: "tableRow",
            content: [cell("tableCell", "Alpha"), cell("tableCell", "1"), cell("tableCell", "kg")],
          },
          {
            type: "tableRow",
            content: [cell("tableCell", "Beta"), cell("tableCell", "2"), cell("tableCell", "cm")],
          },
        ],
      },
    ],
  };

  it("converts a 3x3 table to tab-separated paragraphs and back, undo restores both", () => {
    const editor = makeEditor(tableDocument);
    placeCursorInText(editor, "Alpha");
    expect(tableTextTarget(editor)).toEqual({ table: true, text: false });

    expect(convertTableToTextInEditor(editor)).toBe(1);
    const text = editor.getJSON() as SentenceDocument;
    expect(text.content).toHaveLength(3);
    expect(
      text.content.map((node) =>
        (node.content ?? []).map((child) => child.text ?? "").join(""),
      ),
    ).toEqual(["Label\tValue\tUnit", "Alpha\t1\tkg", "Beta\t2\tcm"]);
    const textLatex = documentToLatex(text, DEFAULT_SETTINGS);
    expect(textLatex).not.toContain("\\begin{tabular}");
    expect(tableTextTarget(editor)).toEqual({ table: false, text: true });

    expect(convertTextToTableInEditor(editor)).toBe(1);
    const restored = editor.getJSON() as SentenceDocument;
    const table = restored.content[0];
    expect(restored.content.map((node) => node.type)).toEqual(["table"]);
    expect(table?.type).toBe("table");
    expect(
      table?.content?.reduce((total, row) => total + (row.content?.length ?? 0), 0),
    ).toBe(9);
    const tableLatex = documentToLatex(restored, DEFAULT_SETTINGS);
    expect(tableLatex).toContain("\\begin{tabular}{lll}");
    expect(tableLatex).not.toContain("\t");

    // Each conversion is its own undo step: undo returns to the text form,
    // and a second undo returns to the original table.
    editor.commands.undo();
    const undone = editor.getJSON() as SentenceDocument;
    expect(undone.content).toHaveLength(3);
    expect(undone.content[0]?.type).toBe("paragraph");
    editor.commands.undo();
    const original = editor.getJSON() as SentenceDocument;
    expect(original.content[0]?.type).toBe("table");
    expect(
      original.content[0]?.content?.reduce(
        (total, row) => total + (row.content?.length ?? 0),
        0,
      ),
    ).toBe(9);
    editor.destroy();
  });

  it("converts only the tab-separated run at the cursor and escapes the cells", () => {
    const editor = makeEditor({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Before." }] },
        { type: "paragraph", content: [{ type: "text", text: "Name\tScore" }] },
        { type: "paragraph", content: [{ type: "text", text: "Ada\t100% & more" }] },
        { type: "paragraph", content: [{ type: "text", text: "After." }] },
      ],
    });
    placeCursorInText(editor, "Before.");
    expect(tableTextTarget(editor)).toEqual({ table: false, text: false });
    expect(convertTextToTableInEditor(editor)).toBe(0);

    placeCursorInText(editor, "Name");
    expect(tableTextTarget(editor)).toEqual({ table: false, text: true });
    expect(convertTextToTableInEditor(editor)).toBe(1);
    const converted = editor.getJSON() as SentenceDocument;
    expect(converted.content.map((node) => node.type)).toEqual(["paragraph", "table", "paragraph"]);
    const table = converted.content[1];
    expect(table?.content).toHaveLength(2);
    expect(
      table?.content?.reduce((total, row) => total + (row.content?.length ?? 0), 0),
    ).toBe(4);
    const latex = documentToLatex(converted, DEFAULT_SETTINGS);
    expect(latex).toContain("\\begin{tabular}{ll}");
    expect(latex).toContain("100\\% \\& more");
    expect(latex).not.toContain("100% & more");

    editor.commands.undo();
    const undone = editor.getJSON() as SentenceDocument;
    expect(undone.content).toHaveLength(4);
    expect(
      undone.content.map((node) =>
        (node.content ?? []).map((child) => child.text ?? "").join(""),
      ),
    ).toEqual(["Before.", "Name\tScore", "Ada\t100% & more", "After."]);
    editor.destroy();
  });
});
