// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import { TableKit } from "@tiptap/extension-table";
import StarterKit from "@tiptap/starter-kit";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import TableToolbar from "../components/TableToolbar";
import { DEFAULT_SETTINGS } from "../lib/defaults";
import { documentToLatex, latexToDocument } from "../lib/latex";
import type { SentenceDocument } from "../lib/types";
import { CaptionTable, CaptionTableCell, CaptionTableHeader } from "./table";

function cellType(header: boolean): "tableHeader" | "tableCell" {
  return header ? "tableHeader" : "tableCell";
}

function cell(header: boolean) {
  return { type: cellType(header), content: [{ type: "paragraph" }] };
}

function createEditor(withHeaderRow: boolean): Editor {
  const rows = (header: boolean) =>
    ({ type: "tableRow", content: [cell(header), cell(header)] });
  return new Editor({
    extensions: [StarterKit, TableKit.configure({ table: false }), CaptionTable],
    content: {
      type: "doc",
      content: [
        {
          type: "table",
          content: [rows(withHeaderRow), rows(false), rows(false)],
        },
      ],
    },
  });
}

function createSizedEditor(rows: number, columns: number, element?: HTMLElement): Editor {
  const row = { type: "tableRow", content: Array.from({ length: columns }, () => cell(false)) };
  const host = element ?? document.createElement("div");
  if (!element) document.body.appendChild(host);
  return new Editor({
    element: host,
    extensions: [StarterKit, TableKit.configure({ table: false }), CaptionTable],
    content: {
      type: "doc",
      content: [{ type: "table", content: Array.from({ length: rows }, () => row) }],
    },
  });
}

function pressTab(editor: Editor, back = false): boolean {
  const event = new KeyboardEvent("keydown", {
    key: "Tab",
    shiftKey: back,
    bubbles: true,
    cancelable: true,
  });
  return editor.view.someProp("handleKeyDown", (handler) => handler(editor.view, event)) ?? false;
}

function tableRowTypes(document: SentenceDocument): string[][] {
  const table = document.content.find((node) => node.type === "table");
  return (table?.content ?? []).map((row) => (row.content ?? []).map((cell) => cell.type));
}

function rowTypes(editor: Editor): string[][] {
  return tableRowTypes(editor.getJSON() as SentenceDocument);
}

function cellPositions(editor: Editor): number[] {
  const positions: number[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "tableHeader" || node.type.name === "tableCell") {
      positions.push(pos + 2);
    }
  });
  return positions;
}

// CellSelection positions point at the cell node, not inside its paragraph.
function cellStarts(editor: Editor): number[] {
  const positions: number[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "tableHeader" || node.type.name === "tableCell") {
      positions.push(pos);
    }
  });
  return positions;
}

describe("CaptionTable", () => {
  it("reports adding a row above the header row as unavailable", () => {
    const editor = createEditor(true);
    editor.commands.setTextSelection(cellPositions(editor)[0]);
    expect(editor.can().addRowBefore()).toBe(false);
    expect(editor.commands.addRowBefore()).toBe(false);
    expect(rowTypes(editor)).toEqual([
      ["tableHeader", "tableHeader"],
      ["tableCell", "tableCell"],
      ["tableCell", "tableCell"],
    ]);
    expect(editor.isActive("tableHeader")).toBe(true);
    // The row below the header is the first body row, so that is the add
    // control the header row still offers.
    expect(editor.commands.addRowAfter()).toBe(true);
    expect(rowTypes(editor)).toEqual([
      ["tableHeader", "tableHeader"],
      ["tableCell", "tableCell"],
      ["tableCell", "tableCell"],
      ["tableCell", "tableCell"],
    ]);
    const latex = documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS);
    const restored = latexToDocument(latex, DEFAULT_SETTINGS).document;
    expect(tableRowTypes(restored)).toEqual(rowTypes(editor));
    editor.destroy();
  });

  it("adds a body row above a body row", () => {
    const editor = createEditor(true);
    editor.commands.setTextSelection(cellPositions(editor)[4]);
    expect(editor.commands.addRowBefore()).toBe(true);
    expect(rowTypes(editor)).toEqual([
      ["tableHeader", "tableHeader"],
      ["tableCell", "tableCell"],
      ["tableCell", "tableCell"],
      ["tableCell", "tableCell"],
    ]);
    editor.destroy();
  });

  it("adds a normal row above the first row of a headerless table", () => {
    const editor = createEditor(false);
    editor.commands.setTextSelection(cellPositions(editor)[0]);
    expect(editor.commands.addRowBefore()).toBe(true);
    expect(rowTypes(editor)).toEqual([
      ["tableCell", "tableCell"],
      ["tableCell", "tableCell"],
      ["tableCell", "tableCell"],
      ["tableCell", "tableCell"],
    ]);
    editor.destroy();
  });

  it("turns the header row off on a one-row table", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const editor = new Editor({
      element: host,
      extensions: [StarterKit, TableKit.configure({ table: false }), CaptionTable],
      content: {
        type: "doc",
        content: [
          {
            type: "table",
            content: [{ type: "tableRow", content: [cell(true), cell(true), cell(true)] }],
          },
        ],
      },
    });
    editor.commands.setTextSelection(cellPositions(editor)[0]);
    expect(editor.commands.toggleHeaderRow()).toBe(true);
    expect(rowTypes(editor)).toEqual([["tableCell", "tableCell", "tableCell"]]);
    expect(editor.isActive("tableHeader")).toBe(false);
    const latex = documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS);
    expect(latex).toContain("% Sentence table header: none");
    editor.destroy();
    host.remove();
  });

  it("reports deleting the last column as unavailable", () => {
    const editor = createSizedEditor(3, 2);
    editor.commands.setTextSelection(cellPositions(editor)[0]);
    expect(editor.can().deleteColumn()).toBe(true);
    expect(editor.commands.deleteColumn()).toBe(true);
    expect(tableRowTypes(editor.getJSON() as SentenceDocument)[0]).toHaveLength(1);
    expect(editor.can().deleteColumn()).toBe(false);
    expect(editor.commands.deleteColumn()).toBe(false);
    editor.destroy();
  });

  it("reports deleting the last row as unavailable", () => {
    const editor = createSizedEditor(2, 3);
    editor.commands.setTextSelection(cellPositions(editor)[0]);
    expect(editor.can().deleteRow()).toBe(true);
    expect(editor.commands.deleteRow()).toBe(true);
    expect(rowTypes(editor)).toHaveLength(1);
    expect(editor.can().deleteRow()).toBe(false);
    expect(editor.commands.deleteRow()).toBe(false);
    editor.destroy();
  });

  it("keeps the caret in the table when the last row is deleted", () => {
    const editor = createSizedEditor(3, 3);
    editor.commands.setTextSelection(cellPositions(editor)[7]);
    expect(editor.commands.deleteRow()).toBe(true);
    expect(rowTypes(editor)).toHaveLength(2);
    expect(editor.isActive("table")).toBe(true);
    editor.commands.insertContent("tail");
    expect(editor.isActive("table")).toBe(true);
    expect(editor.state.selection.$from.parent.textContent).toContain("tail");
    const latex = documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS);
    expect(latex).not.toMatch(/\\end\{table\}\s+tail/);
    editor.destroy();
  });

  it("keeps the caret in the table when the last column is deleted", () => {
    const editor = createSizedEditor(3, 3);
    editor.commands.setTextSelection(cellPositions(editor)[8]);
    expect(editor.commands.deleteColumn()).toBe(true);
    expect(rowTypes(editor)[0]).toHaveLength(2);
    expect(editor.isActive("table")).toBe(true);
    editor.commands.insertContent("aftercol");
    expect(editor.isActive("table")).toBe(true);
    expect(editor.state.selection.$from.parent.textContent).toContain("aftercol");
    const latex = documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS);
    expect(latex).not.toMatch(/\\end\{table\}\s+aftercol/);
    editor.destroy();
  });

  it("keeps a heading whole when a table is inserted at a caret inside it", () => {
    const editor = new Editor({
      extensions: [StarterKit, TableKit.configure({ table: false }), CaptionTable],
      content: {
        type: "doc",
        content: [
          {
            type: "heading",
            attrs: { level: 1 },
            content: [{ type: "text", text: "Introduction" }],
          },
          { type: "paragraph", content: [{ type: "text", text: "Body" }] },
        ],
      },
    });
    // Caret between "Intr" and "oduction".
    editor.commands.setTextSelection(5);
    expect(editor.commands.insertTable({ rows: 3, cols: 3, withHeaderRow: true })).toBe(true);

    const document = editor.getJSON() as SentenceDocument;
    expect(document.content?.map((node) => node.type)).toEqual(["heading", "table", "paragraph"]);
    expect(document.content?.[0]?.content?.map((node) => node.text).join("")).toBe("Introduction");
    expect(editor.isActive("table")).toBe(true);
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latex.match(/\\section\{/g)).toHaveLength(1);
    expect(latex).toContain("\\section{Introduction}");
    editor.destroy();
  });

  it("walks the cells with Tab and leaves the last one for the text after the table", () => {
    const editor = createSizedEditor(2, 2);
    const positions = cellPositions(editor);
    editor.commands.setTextSelection(positions[0]);
    for (let index = 1; index < positions.length; index += 1) {
      expect(pressTab(editor)).toBe(true);
      expect(editor.state.selection.from).toBe(positions[index]);
    }
    expect(pressTab(editor)).toBe(true);
    expect(editor.isActive("table")).toBe(false);
    expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");
    expect(rowTypes(editor)).toHaveLength(2);
    editor.commands.insertContent("after");
    expect(editor.state.selection.$from.parent.textContent).toBe("after");
    const latex = documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS);
    expect(latex).toMatch(/\\end\{table\}\s+after/);
    editor.destroy();
  });

  it("uses the paragraph after the table instead of adding another", () => {
    const editor = createSizedEditor(2, 2);
    editor.commands.insertContentAt(editor.state.doc.content.size, {
      type: "paragraph",
      content: [{ type: "text", text: "next" }],
    });
    editor.commands.setTextSelection(cellPositions(editor)[3]);
    expect(pressTab(editor)).toBe(true);
    expect(editor.isActive("table")).toBe(false);
    expect(editor.state.selection.$from.parent.textContent).toBe("next");
    expect(editor.state.doc.childCount).toBe(2);
    editor.destroy();
  });

  it("shows the caption above the table and clears it with the attribute", () => {
    const editor = createSizedEditor(2, 2);
    editor.commands.setTextSelection(cellPositions(editor)[0]);
    expect(editor.view.dom.querySelector("table > caption")).toBeNull();
    editor.commands.updateAttributes("table", { caption: "Data & results" });
    const caption = editor.view.dom.querySelector("table > caption");
    expect(caption?.textContent).toBe("Data & results");
    editor.commands.updateAttributes("table", { caption: "Second pass" });
    expect(editor.view.dom.querySelector("table > caption")?.textContent).toBe("Second pass");
    editor.commands.updateAttributes("table", { caption: "" });
    expect(editor.view.dom.querySelector("table > caption")).toBeNull();
    editor.destroy();
  });

  it("shows the table label beside the caption and on its own when there is no caption", () => {
    const editor = createSizedEditor(2, 2);
    editor.commands.setTextSelection(cellPositions(editor)[0]);
    editor.commands.updateAttributes("table", { label: "tab:results" });
    const caption = editor.view.dom.querySelector("table > caption");
    expect(caption?.querySelector(".table-caption-label")?.textContent).toBe("#tab:results");
    editor.commands.updateAttributes("table", { caption: "Data" });
    const both = editor.view.dom.querySelector("table > caption");
    expect(both?.querySelector(".table-caption-text")?.textContent).toBe("Data");
    expect(both?.querySelector(".table-caption-label")?.textContent).toBe("#tab:results");
    editor.commands.updateAttributes("table", { label: "" });
    expect(editor.view.dom.querySelector("table > caption .table-caption-label")).toBeNull();
    expect(editor.view.dom.querySelector("table > caption")?.textContent).toBe("Data");
    editor.commands.updateAttributes("table", { caption: "" });
    expect(editor.view.dom.querySelector("table > caption")).toBeNull();
    editor.destroy();
  });

  it("keeps the colgroup first so a caption cannot break column resizing", () => {
    const editor = createSizedEditor(2, 2);
    editor.commands.setTextSelection(cellPositions(editor)[0]);
    editor.commands.updateAttributes("table", { caption: "Captioned table" });
    const table = editor.view.dom.querySelector("table");
    // Dragging a column border passes table.firstChild to the resize helper as
    // the colgroup, so a caption placed ahead of it throws instead of resizing.
    expect(table?.firstChild?.nodeName).toBe("COLGROUP");
    expect(table?.querySelector(":scope > caption")?.textContent).toBe("Captioned table");
    editor.destroy();
  });

  it("keeps the caption in its HTML form", () => {
    const editor = createSizedEditor(2, 2);
    editor.commands.setTextSelection(cellPositions(editor)[0]);
    editor.commands.updateAttributes("table", { caption: "Data & results" });
    const html = editor.getHTML();
    expect(html).toContain("<caption>Data &amp; results</caption>");
    const reloaded = new Editor({
      extensions: [StarterKit, TableKit.configure({ table: false }), CaptionTable],
      content: html,
    });
    const table = (reloaded.getJSON() as SentenceDocument).content.find(
      (node) => node.type === "table",
    );
    expect(table?.attrs?.caption).toBe("Data & results");
    editor.destroy();
    reloaded.destroy();
  });

  it("renders the border preset and header shade on the table", () => {
    const editor = createSizedEditor(2, 2);
    editor.commands.setTextSelection(cellPositions(editor)[0]);
    const table = () => editor.view.dom.querySelector("table");
    // "lines" is the exporter's default, so neither attribute is written until
    // the model asks for something else.
    expect(table()?.hasAttribute("data-borders")).toBe(false);
    expect(table()?.hasAttribute("data-header-shade")).toBe(false);
    editor.commands.updateAttributes("table", { borders: "booktabs", headerShade: true });
    expect(table()?.getAttribute("data-borders")).toBe("booktabs");
    expect(table()?.hasAttribute("data-header-shade")).toBe(true);
    editor.commands.updateAttributes("table", { borders: "lines", headerShade: false });
    expect(table()?.hasAttribute("data-borders")).toBe(false);
    expect(table()?.hasAttribute("data-header-shade")).toBe(false);
    editor.destroy();
  });

  it("renders cell padding and row height on the table", () => {
    const editor = createSizedEditor(2, 2);
    editor.commands.setTextSelection(cellPositions(editor)[0]);
    const table = () => editor.view.dom.querySelector<HTMLTableElement>("table");
    // LaTeX's 6pt padding and 1x stretch write no attribute until changed.
    expect(table()?.hasAttribute("data-cell-padding")).toBe(false);
    expect(table()?.hasAttribute("data-row-height")).toBe(false);
    editor.commands.updateAttributes("table", { cellPadding: 12, rowHeight: 1.5 });
    expect(table()?.getAttribute("data-cell-padding")).toBe("12");
    expect(table()?.getAttribute("data-row-height")).toBe("1.5");
    expect(table()?.style.getPropertyValue("--sentence-table-colsep")).toBe("12pt");
    expect(table()?.style.getPropertyValue("--sentence-table-row-stretch")).toBe("1.5");
    editor.commands.updateAttributes("table", { cellPadding: 6, rowHeight: 1 });
    expect(table()?.hasAttribute("data-cell-padding")).toBe(false);
    expect(table()?.hasAttribute("data-row-height")).toBe(false);
    editor.destroy();
  });

  it("keeps table cell padding and row height through a visual edit", () => {
    const source = [
      "\\begin{document}",
      "\\begin{table}[htbp]",
      "\\centering",
      "\\setlength{\\tabcolsep}{12pt}",
      "\\renewcommand{\\arraystretch}{1.5}",
      "\\begin{tabular}{ll}",
      "\\hline",
      "Name & Value \\\\",
      "alpha & 1 \\\\",
      "\\hline",
      "\\end{tabular}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const editor = new Editor({
      extensions: [StarterKit, TableKit.configure({ table: false }), CaptionTable],
      content: parsed,
    });
    editor.commands.setTextSelection(cellPositions(editor)[2]);
    editor.commands.insertContent("edited ");
    const document = editor.getJSON() as SentenceDocument;
    const table = document.content.find((node) => node.type === "table");
    expect(table?.attrs?.cellPadding).toBe(12);
    expect(table?.attrs?.rowHeight).toBe(1.5);
    const exported = documentToLatex(document, DEFAULT_SETTINGS);
    expect(exported).toContain("\\setlength{\\tabcolsep}{12pt}");
    expect(exported).toContain("\\renewcommand{\\arraystretch}{1.5}");
    expect(exported).toContain("edited alpha & 1 \\\\");
    editor.destroy();
  });

  it("renders table horizontal alignment on the table and keeps it through HTML", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const editor = createSizedEditor(2, 2, host);
    editor.commands.setTextSelection(cellPositions(editor)[0]);
    const table = () => editor.view.dom.querySelector("table");
    // Centred is the default float alignment, so it writes no attribute.
    expect(table()?.hasAttribute("data-table-align")).toBe(false);
    editor.commands.updateAttributes("table", { tableAlign: "left" });
    expect(table()?.getAttribute("data-table-align")).toBe("left");
    expect(editor.getHTML()).toContain('data-table-align="left"');
    editor.commands.updateAttributes("table", { tableAlign: "right" });
    expect(table()?.getAttribute("data-table-align")).toBe("right");
    const html = editor.getHTML();
    const reloaded = new Editor({
      extensions: [StarterKit, TableKit.configure({ table: false }), CaptionTable],
      content: html,
    });
    const reloadedDocument = reloaded.getJSON() as SentenceDocument;
    const saved = reloadedDocument.content.find((node) => node.type === "table");
    expect(saved?.attrs?.tableAlign).toBe("right");
    const exported = documentToLatex(reloadedDocument, DEFAULT_SETTINGS);
    expect(exported).toContain("\\begin{table}[htbp]\n\\raggedleft\n");
    expect(exported).toContain("\\begin{tabular}{ll}");
    expect(exported).not.toContain("\\centering");
    editor.commands.updateAttributes("table", { tableAlign: null });
    expect(table()?.hasAttribute("data-table-align")).toBe(false);
    editor.destroy();
    reloaded.destroy();
    host.remove();
  });

  it("keeps table horizontal alignment through a visual edit", () => {
    const source = [
      "\\begin{document}",
      "\\begin{table}[htbp]",
      "\\raggedleft",
      "\\begin{tabular}{ll}",
      "\\hline",
      "Name & Value \\\\",
      "alpha & 1 \\\\",
      "\\hline",
      "\\end{tabular}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const editor = new Editor({
      extensions: [StarterKit, TableKit.configure({ table: false }), CaptionTable],
      content: parsed,
    });
    editor.commands.setTextSelection(cellPositions(editor)[2]);
    editor.commands.insertContent("edited ");
    const document = editor.getJSON() as SentenceDocument;
    const table = document.content.find((node) => node.type === "table");
    expect(table?.attrs?.tableAlign).toBe("right");
    expect(editor.view.dom.querySelector("table")?.getAttribute("data-table-align")).toBe("right");
    const exported = documentToLatex(document, DEFAULT_SETTINGS);
    expect(exported).toContain("\\begin{table}[htbp]\n\\raggedleft\n\\begin{tabular}{ll}");
    expect(exported).not.toContain("\\centering");
    expect(exported).toContain("edited alpha & 1 \\\\");
    editor.destroy();
  });

  it("keeps the repeat-header flag on the node and in its HTML", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const editor = new Editor({
      element: host,
      extensions: [StarterKit, TableKit.configure({ table: false }), CaptionTable],
      content: {
        type: "doc",
        content: [
          {
            type: "table",
            content: [
              { type: "tableRow", content: [cell(true), cell(true)] },
              { type: "tableRow", content: [cell(false), cell(false)] },
            ],
          },
        ],
      },
    });
    editor.commands.setTextSelection(cellPositions(editor)[0]);
    const table = () => editor.view.dom.querySelector("table");
    expect(table()?.hasAttribute("data-repeat-header")).toBe(false);
    editor.commands.updateAttributes("table", { repeatHeader: true });
    expect(table()?.hasAttribute("data-repeat-header")).toBe(true);
    const html = editor.getHTML();
    expect(html).toContain("data-repeat-header");
    const savedDocument = editor.getJSON() as SentenceDocument;
    const node = savedDocument.content.find((item) => item.type === "table");
    expect(node?.attrs?.repeatHeader).toBe(true);
    const exported = documentToLatex(savedDocument, DEFAULT_SETTINGS);
    expect(exported).toContain("\\begin{longtable}{ll}");
    expect(exported).toContain("\\endhead");
    const reloaded = new Editor({
      extensions: [StarterKit, TableKit.configure({ table: false }), CaptionTable],
      content: html,
    });
    expect(
      (reloaded.getJSON() as SentenceDocument).content.find((item) => item.type === "table")
        ?.attrs?.repeatHeader,
    ).toBe(true);
    editor.destroy();
    reloaded.destroy();
    host.remove();
  });

  it("keeps table borders and header shading through a visual edit", () => {
    const source = [
      "\\begin{document}",
      "\\begin{table}[htbp]",
      "\\centering",
      "\\begin{tabular}{ll}",
      "\\toprule",
      "\\rowcolor{sentenceTableHeader} Name & Value \\\\",
      "\\midrule",
      "alpha & 1 \\\\",
      "\\bottomrule",
      "\\end{tabular}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const editor = new Editor({
      extensions: [StarterKit, TableKit.configure({ table: false }), CaptionTable],
      content: parsed,
    });
    editor.commands.setTextSelection(cellPositions(editor)[2]);
    editor.commands.insertContent("edited ");
    const document = editor.getJSON() as SentenceDocument;
    const table = document.content.find((node) => node.type === "table");
    expect(table?.attrs?.borders).toBe("booktabs");
    expect(table?.attrs?.headerShade).toBe(true);
    const exported = documentToLatex(document, DEFAULT_SETTINGS);
    expect(exported).toContain("\\toprule");
    expect(exported).toContain("\\rowcolor{sentenceTableHeader} Name & Value \\\\");
    expect(exported).toContain("\\midrule\nedited alpha & 1 \\\\");
    editor.destroy();
  });

  it("keeps a table label on the node through a visual edit", () => {
    const source = [
      "\\begin{document}",
      "\\begin{table}[htbp]",
      "\\centering",
      "\\caption{ZXCAPTION}",
      "\\label{tab:zxtable}",
      "\\begin{tabular}{ll}",
      "\\hline",
      "Name & Value \\\\",
      "ZXTABLELABEL & 7 \\\\",
      "\\hline",
      "\\end{tabular}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const editor = new Editor({
      extensions: [StarterKit, TableKit.configure({ table: false }), CaptionTable],
      content: parsed,
    });
    editor.commands.setTextSelection(cellPositions(editor)[2]);
    editor.commands.insertContent("edited");
    const document = editor.getJSON() as SentenceDocument;
    const table = document.content.find((node) => node.type === "table");
    expect(table?.attrs?.label).toBe("tab:zxtable");
    const exported = documentToLatex(document, DEFAULT_SETTINGS);
    expect(exported).toContain("\\label{tab:zxtable}");
    editor.destroy();
  });

  it("keeps column widths on the node through a visual edit", () => {
    const source = [
      "\\begin{document}",
      "\\begin{table}[htbp]",
      "\\centering",
      "\\begin{tabularx}{\\textwidth}{>{\\hsize=0.8\\hsize\\raggedright\\arraybackslash}X>{\\hsize=1.2\\hsize\\raggedright\\arraybackslash}X}",
      "\\hline",
      "LEFTA & RIGHTB \\\\",
      "\\hline",
      "\\end{tabularx}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const editor = new Editor({
      extensions: [StarterKit, TableKit.configure({ table: false }), CaptionTable],
      content: parsed,
    });
    editor.commands.setTextSelection(cellPositions(editor)[0]);
    editor.commands.insertContent("edited");
    const document = editor.getJSON() as SentenceDocument;
    const table = document.content.find((node) => node.type === "table");
    expect(table?.attrs?.columnWidths).toEqual([40, 60]);
    const exported = documentToLatex(document, DEFAULT_SETTINGS);
    expect(exported).toContain("\\begin{tabularx}{\\textwidth}");
    editor.destroy();
  });

  it("keeps column widths in the table's HTML form and sizes the columns", () => {
    const editor = createSizedEditor(2, 2);
    editor.commands.setTextSelection(cellPositions(editor)[0]);
    editor.commands.updateAttributes("table", { columnWidths: [35, 65] });
    const html = editor.getHTML();
    expect(html).toContain('data-column-widths="[35,65]"');
    // The node view sizes the columns so the width control has a visible
    // effect, and the cleared attribute gives the content widths back.
    const columns = editor.view.dom.querySelectorAll("colgroup col");
    expect((columns[0] as HTMLElement).style.width).toBe("35%");
    expect((columns[1] as HTMLElement).style.width).toBe("65%");
    editor.commands.updateAttributes("table", { columnWidths: null });
    const cleared = editor.view.dom.querySelectorAll("colgroup col");
    expect((cleared[0] as HTMLElement).style.width).toBe("");
    const reloaded = new Editor({
      extensions: [StarterKit, TableKit.configure({ table: false }), CaptionTable],
      content: html,
    });
    const table = (reloaded.getJSON() as SentenceDocument).content.find(
      (node) => node.type === "table",
    );
    expect(table?.attrs?.columnWidths).toEqual([35, 65]);
    editor.destroy();
    reloaded.destroy();
  });

  it("keeps a spanning \\multicolumn header through a visual edit", () => {
    const source = [
      "\\begin{document}",
      "\\begin{table}[htbp]",
      "\\centering",
      "\\begin{tabular}{ll}",
      "\\hline",
      "\\multicolumn{2}{c}{ZXMULTI HEADER} \\\\",
      "ZXMULTI A & B \\\\",
      "\\hline",
      "\\end{tabular}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const editor = new Editor({
      extensions: [StarterKit, TableKit.configure({ table: false }), CaptionTable],
      content: parsed,
    });
    const table = (editor.getJSON() as SentenceDocument).content.find(
      (node) => node.type === "table",
    );
    expect(table?.content?.[0]?.content).toHaveLength(1);
    expect(table?.content?.[0]?.content?.[0]?.attrs?.colspan).toBe(2);
    expect(editor.view.dom.querySelector("th")?.getAttribute("colspan")).toBe("2");
    editor.commands.setTextSelection(cellPositions(editor)[0]);
    editor.commands.insertContent("edited ");
    const exported = documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS);
    expect(exported).toContain("\\multicolumn{2}{c}{edited ZXMULTI HEADER} \\\\");
    expect(exported).not.toContain("textbackslash");
    editor.destroy();
  });

  it("keeps a hand-written \\multirow cell through a visual edit", () => {
    const source = [
      "\\begin{document}",
      "\\begin{table}[htbp]",
      "\\centering",
      "\\begin{tabular}{ll}",
      "\\hline",
      "\\multirow{2}{*}{ZXMERGED} & ZXTOP \\\\",
      " & ZXBOTTOM \\\\",
      "\\hline",
      "\\end{tabular}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const editor = new Editor({
      extensions: [StarterKit, TableKit.configure({ table: false }), CaptionTable],
      content: parsed,
    });
    const table = (editor.getJSON() as SentenceDocument).content.find(
      (node) => node.type === "table",
    );
    expect(table?.content?.[0]?.content).toHaveLength(2);
    expect(table?.content?.[0]?.content?.[0]?.attrs?.rowspan).toBe(2);
    expect(table?.content?.[1]?.content).toHaveLength(1);
    // The browser's own table has to paint the span, not just store it.
    expect(editor.view.dom.querySelector("th")?.getAttribute("rowspan")).toBe("2");
    editor.commands.setTextSelection(cellPositions(editor)[0]);
    editor.commands.insertContent("edited ");
    const exported = documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS);
    expect(exported).toContain("\\multirow{2}{*}{edited ZXMERGED} & ZXTOP \\\\");
    expect(exported).toContain(" & ZXBOTTOM \\\\");
    expect(exported).not.toContain("textbackslash");
    editor.destroy();
  });

  it("merges a two-row cell selection into one \\multirow cell", () => {
    const editor = createSizedEditor(2, 2);
    const starts = cellStarts(editor);
    editor.commands.setCellSelection({ anchorCell: starts[0], headCell: starts[2] });
    expect(editor.can().mergeCells()).toBe(true);
    expect(editor.commands.mergeCells()).toBe(true);
    const table = (editor.getJSON() as SentenceDocument).content.find(
      (node) => node.type === "table",
    );
    expect(table?.content?.[0]?.content?.[0]?.attrs).toMatchObject({ rowspan: 2 });
    expect(table?.content?.[1]?.content).toHaveLength(1);
    const exported = documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS);
    expect(exported).toContain("\\multirow{2}{*}{} &  \\\\");
    editor.destroy();
  });

  it("keeps a Shift+Enter line break inside the cell it was typed in", () => {
    const editor = createSizedEditor(2, 2);
    editor.commands.setTextSelection(cellPositions(editor)[0]);
    editor.commands.insertContent("one");
    editor.commands.setHardBreak();
    editor.commands.insertContent("two");
    const latex = documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS);
    expect(latex).toContain("\\shortstack[l]{one\\\\two} &  \\\\");
    expect(rowTypes(editor)).toHaveLength(2);
    editor.destroy();
  });

  it("moves the caret back with Shift-Tab", () => {
    const editor = createSizedEditor(2, 2);
    const positions = cellPositions(editor);
    editor.commands.setTextSelection(positions[3]);
    expect(pressTab(editor, true)).toBe(true);
    expect(editor.state.selection.from).toBe(positions[2]);
    editor.destroy();
  });

  it("keeps typing in the document when Tab leaves the last cell", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const editor = createSizedEditor(2, 2, host);
    const button = document.createElement("button");
    button.getClientRects = () => ({ length: 1 }) as unknown as DOMRectList;
    document.body.appendChild(button);
    editor.commands.setTextSelection(cellPositions(editor)[3]);
    expect(pressTab(editor)).toBe(true);
    expect(document.activeElement).not.toBe(button);
    editor.commands.insertContent("AFTER");
    expect(editor.state.selection.$from.parent.textContent).toBe("AFTER");
    expect(editor.isActive("table")).toBe(false);
    expect(rowTypes(editor)).toHaveLength(2);
    editor.destroy();
    host.remove();
    button.remove();
  });

  it("keeps typing in the document when Shift-Tab leaves the first cell", () => {
    const button = document.createElement("button");
    button.getClientRects = () => ({ length: 1 }) as unknown as DOMRectList;
    document.body.appendChild(button);
    const host = document.createElement("div");
    document.body.appendChild(host);
    const editor = createSizedEditor(2, 2, host);
    editor.commands.setTextSelection(cellPositions(editor)[0]);
    expect(pressTab(editor, true)).toBe(true);
    expect(document.activeElement).not.toBe(button);
    editor.commands.insertContent("BEFORE");
    expect(editor.state.selection.$from.parent.textContent).toBe("BEFORE");
    expect(editor.state.doc.firstChild?.textContent).toBe("BEFORE");
    expect(editor.isActive("table")).toBe(false);
    expect(rowTypes(editor)).toHaveLength(2);
    const latex = documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS);
    expect(latex).toMatch(/BEFORE\s+\\begin\{table\}/);
    editor.destroy();
    host.remove();
    button.remove();
  });

  it("uses the paragraph before the table instead of adding another", () => {
    const editor = createSizedEditor(2, 2);
    const row = { type: "tableRow", content: [cell(false), cell(false)] };
    editor.commands.setContent({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "before" }] },
        { type: "table", content: [row, row] },
      ],
    });
    editor.commands.setTextSelection(cellPositions(editor)[0]);
    expect(pressTab(editor, true)).toBe(true);
    expect(editor.isActive("table")).toBe(false);
    expect(editor.state.selection.$from.parent.textContent).toBe("before");
    expect(editor.state.doc.child(0).textContent).toBe("before");
    expect(editor.state.doc.child(1).type.name).toBe("table");
    editor.destroy();
  });

  it("keeps table notes on the node, in its HTML and under the table on the page", () => {
    const editor = createSizedEditor(2, 2);
    editor.commands.setTextSelection(cellPositions(editor)[0]);
    expect(editor.view.dom.querySelector(".table-notes")).toBeNull();
    editor.commands.updateAttributes("table", { notes: ["First note.", "Second note."] });
    const html = editor.getHTML();
    expect(html).toContain("data-notes");
    const notes = editor.view.dom.querySelector(".table-notes");
    expect(notes?.querySelectorAll(".table-notes-item")).toHaveLength(2);
    expect(notes?.textContent).toContain("First note.");
    const saved = editor.getJSON() as SentenceDocument;
    const node = saved.content.find((item) => item.type === "table");
    expect(node?.attrs?.notes).toEqual(["First note.", "Second note."]);
    const reloaded = new Editor({
      extensions: [StarterKit, TableKit.configure({ table: false }), CaptionTable],
      content: html,
    });
    expect(
      (reloaded.getJSON() as SentenceDocument).content.find((item) => item.type === "table")
        ?.attrs?.notes,
    ).toEqual(["First note.", "Second note."]);
    const exported = documentToLatex(saved, DEFAULT_SETTINGS);
    expect(exported).toContain("\\begin{tablenotes}");
    expect(
      (latexToDocument(exported, DEFAULT_SETTINGS).document.content.find(
        (item) => item.type === "table",
      )?.attrs?.notes),
    ).toEqual(["First note.", "Second note."]);
    editor.commands.updateAttributes("table", { notes: null });
    expect(editor.view.dom.querySelector(".table-notes")).toBeNull();
    editor.destroy();
    reloaded.destroy();
  });

  it("offers and stores vertical cell alignment in the editor and toolbar", () => {
    const editor = new Editor({
      extensions: [
        StarterKit,
        TableKit.configure({ table: false, tableCell: false, tableHeader: false }),
        CaptionTable,
        CaptionTableCell,
        CaptionTableHeader,
      ],
      content: {
        type: "doc",
        content: [
          {
            type: "table",
            content: [
              { type: "tableRow", content: [cell(true), cell(true)] },
              { type: "tableRow", content: [cell(false), cell(false)] },
            ],
          },
        ],
      },
    });
    editor.commands.setTextSelection(cellPositions(editor)[0]);
    const before = renderToStaticMarkup(createElement(TableToolbar, { editor }));
    expect(before).toContain('aria-label="Align cell top"');
    expect(before).toContain('aria-label="Align cell middle"');
    expect(before).toContain('aria-label="Align cell bottom"');
    expect(editor.commands.setCellAttribute("verticalAlign", "center")).toBe(true);
    const after = renderToStaticMarkup(createElement(TableToolbar, { editor }));
    const middle = after.match(/<button[^>]*aria-label="Align cell middle"[^>]*>/)?.[0] ?? "";
    expect(middle).toContain('aria-pressed="true"');
    const document = editor.getJSON() as SentenceDocument;
    const table = document.content.find((node) => node.type === "table");
    expect(table?.content?.[0]?.content?.[0]?.attrs?.verticalAlign).toBe("center");
    expect(editor.view.dom.querySelector("th")?.style.verticalAlign).toBe("middle");
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latex).toContain("\\usepackage{array}");
    expect(latex).toMatch(/\\begin\{tabular\}\{[^\n]*m\{/);
    editor.destroy();
  });
});
