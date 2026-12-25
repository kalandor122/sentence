import { mergeAttributes, type Editor } from "@tiptap/core";
import { Table, TableCell, TableHeader, TableView, createTable } from "@tiptap/extension-table";
import type { DOMOutputSpec, Node as ProseMirrorNode } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";
import type { Transaction } from "@tiptap/pm/state";
import { TableMap, addRow, deleteColumn, deleteRow, isInTable, selectedRect, tableNodeTypes } from "@tiptap/pm/tables";
import type { TableRect } from "@tiptap/pm/tables";
import type { EditorView } from "@tiptap/pm/view";

function captionText(node: { attrs?: Record<string, unknown> }): string {
  const value = node.attrs?.caption;
  return typeof value === "string" ? value : "";
}

function labelText(node: { attrs?: Record<string, unknown> }): string {
  const value = node.attrs?.label;
  return typeof value === "string" ? value.trim() : "";
}

function notesText(node: { attrs?: Record<string, unknown> }): string[] {
  const value = node.attrs?.notes;
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is string => typeof entry === "string")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");
}

// Cell vertical alignment is a cell attribute in the model and CSS on the
// page, the same way the stock align attribute carries text-align. Both table
// node types get it so a header cell can be centered or bottom-aligned too.
function parseVerticalAlign(element: HTMLElement): "top" | "center" | "bottom" | null {
  const style = (element.style.verticalAlign || "").trim().toLowerCase();
  const attribute = (element.getAttribute("data-vertical-align") || "").trim().toLowerCase();
  const value = style || attribute;
  if (value === "middle" || value === "center") return "center";
  if (value === "bottom") return "bottom";
  if (value === "top") return "top";
  return null;
}

const verticalAlignAttribute = {
  default: null,
  parseHTML: (element: HTMLElement) => parseVerticalAlign(element),
  renderHTML: (attributes: Record<string, unknown>) => {
    const vertical = attributes.verticalAlign;
    if (vertical === "center") return { style: "vertical-align: middle" };
    if (vertical === "bottom") return { style: "vertical-align: bottom" };
    if (vertical === "top") return { style: "vertical-align: top" };
    return {};
  },
};

export const CaptionTableCell = TableCell.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      verticalAlign: verticalAlignAttribute,
    };
  },
});

export const CaptionTableHeader = TableHeader.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      verticalAlign: verticalAlignAttribute,
    };
  },
});
// Column widths are integer percentages set from the table toolbar. The LaTeX
// export turns them into tabularx ratios; on the page they size the columns so
// the control has a visible effect.
function columnWidthRatios(node: { attrs?: Record<string, unknown> }): number[] | null {
  const value = node.attrs?.columnWidths;
  if (!Array.isArray(value) || value.length === 0) return null;
  return value.every((entry) => typeof entry === "number" && entry > 0) ? (value as number[]) : null;
}

// LaTeX's own defaults. A table at either default carries no attribute, so
// the DOM and the exported source stay identical to a table without the
// setting.
const DEFAULT_CELL_PADDING = 6;
const DEFAULT_ROW_HEIGHT = 1;

// Cell padding is \tabcolsep in points per side; row height is the
// \arraystretch multiplier. Both are normalized here so the DOM attribute, the
// model and the exported source agree on the same two-decimal value.
function normalizedCellPadding(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (value === "") return null;
  const padding = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(padding) || padding < 0) return null;
  const normalized = Number(padding.toFixed(2));
  return normalized === DEFAULT_CELL_PADDING ? null : normalized;
}

function normalizedRowHeight(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (value === "") return null;
  const height = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(height) || height <= 0) return null;
  const normalized = Number(height.toFixed(2));
  return normalized > 0 && normalized !== DEFAULT_ROW_HEIGHT ? normalized : null;
}

// The resizable table's node view builds its own <table>, so the visible
// caption has to be added there. It is not editor content: the toolbar field is
// the only place to change it, which keeps it out of the table's rows.
class CaptionTableView extends TableView {
  // A ratio layout replaces the pixel widths the table view computes, so the
  // view has to take it back off when the widths are cleared.
  private ratioLayout = false;
  private captionEl: HTMLTableCaptionElement | null = null;
  private notesEl: HTMLDivElement | null = null;

  constructor(
    node: ProseMirrorNode,
    cellMinWidth: number,
    view?: EditorView,
    HTMLAttributes?: Record<string, unknown>,
  ) {
    super(node, cellMinWidth, view, HTMLAttributes);
    this.syncCaption(node);
    this.syncNotes(node);
    this.applyColumnRatios(node);
  }

  update(node: ProseMirrorNode): boolean {
    if (!super.update(node)) return false;
    this.syncCaption(node);
    this.syncNotes(node);
    this.applyColumnRatios(node);
    return true;
  }

  // The caption line carries both halves of the table's identity: the printed
  // text and the \label target a cross-reference points at. The label is
  // invisible in the PDF like any LaTeX label, so without this badge it would
  // exist only in the toolbar field and the source pane.
  private syncCaption(node: ProseMirrorNode): void {
    const text = captionText(node);
    const label = labelText(node);
    if (!text && !label) {
      this.captionEl?.remove();
      this.captionEl = null;
      return;
    }
    if (!this.captionEl) {
      const caption = document.createElement("caption");
      caption.className = "table-caption";
      caption.contentEditable = "false";
      // Column resizing reads the table's first child as the colgroup, so the
      // caption goes after it. caption-side: top still paints it above the rows,
      // and the exported HTML keeps the caption first.
      this.table.insertBefore(caption, this.colgroup.nextSibling);
      this.captionEl = caption;
    }
    this.captionEl.textContent = "";
    if (text) {
      const span = document.createElement("span");
      span.className = "table-caption-text";
      span.textContent = text;
      this.captionEl.append(span);
    }
    if (label) {
      const badge = document.createElement("span");
      badge.className = "table-caption-label";
      badge.textContent = `#${label}`;
      badge.title = `\\label{${label}}`;
      this.captionEl.append(badge);
    }
  }

  // Table notes print in small type under the table in the PDF; show them the
  // same way on the page, outside the table grid so they cannot join the rows.
  private syncNotes(node: ProseMirrorNode): void {
    const notes = notesText(node);
    if (notes.length === 0) {
      this.notesEl?.remove();
      this.notesEl = null;
      return;
    }
    if (!this.notesEl) {
      this.notesEl = document.createElement("div");
      this.notesEl.className = "table-notes";
      this.notesEl.contentEditable = "false";
      this.dom.appendChild(this.notesEl);
    }
    this.notesEl.textContent = "";
    for (const note of notes) {
      const item = document.createElement("div");
      item.className = "table-notes-item";
      item.textContent = note;
      this.notesEl.append(item);
    }
  }

  private applyColumnRatios(node: ProseMirrorNode): void {
    const widths = columnWidthRatios(node);
    const columns = Array.from(this.colgroup.children) as HTMLTableColElement[];
    if (!widths || columns.length !== widths.length) {
      if (!this.ratioLayout) return;
      this.ratioLayout = false;
      for (const column of columns) {
        if (column.style.width.endsWith("%")) column.style.removeProperty("width");
      }
      this.table.style.removeProperty("table-layout");
      return;
    }
    widths.forEach((width, index) => {
      columns[index].style.width = `${width}%`;
    });
    this.table.style.width = "100%";
    this.table.style.tableLayout = "fixed";
    this.ratioLayout = true;
  }
}

function selectionInTable(tr: Transaction): boolean {
  const { $from } = tr.selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    if ($from.node(depth).type.spec.tableRole === "table") return true;
  }
  return false;
}

// Removing the row or column that holds the caret maps the selection out of
// the table, which lands typing after it and hides the table toolbar. Keep the
// caret in the nearest remaining cell instead.
function keepSelectionInTable(tr: Transaction, rect: TableRect, row: number, column: number): void {
  if (selectionInTable(tr)) return;
  const table = tr.doc.nodeAt(rect.tableStart - 1);
  if (!table) return;
  const map = TableMap.get(table);
  const target = map.positionAt(
    Math.min(Math.max(row, 0), map.height - 1),
    Math.min(Math.max(column, 0), map.width - 1),
    table,
  );
  tr.setSelection(TextSelection.near(tr.doc.resolve(rect.tableStart + target + 1), 1));
}

// Handing focus to the next control outside the page drops the keys that
// follow, so Tab out of the last cell keeps the caret in the text flow
// instead: the block after the table, or a new paragraph when the table ends
// its parent.
function leaveTableForward(editor: Editor): boolean {
  const { state, view } = editor;
  const { $from } = state.selection;
  let depth = $from.depth;
  while (depth > 0 && $from.node(depth).type.spec.tableRole !== "table") depth -= 1;
  if (depth === 0) return false;
  const after = $from.after(depth);
  const tr = state.tr;
  if (!tr.doc.nodeAt(after)) tr.insert(after, state.schema.nodes.paragraph.create());
  tr.setSelection(TextSelection.near(tr.doc.resolve(after), 1)).scrollIntoView();
  view.dispatch(tr);
  return true;
}

// Shift-Tab at the first cell has the same problem in reverse: focusing a
// control before the page drops the keys that follow. Keep the caret in the
// text flow instead: the block before the table, or a new paragraph when the
// table starts its parent.
function leaveTableBackward(editor: Editor): boolean {
  const { state, view } = editor;
  const { $from } = state.selection;
  let depth = $from.depth;
  while (depth > 0 && $from.node(depth).type.spec.tableRole !== "table") depth -= 1;
  if (depth === 0) return false;
  const before = $from.before(depth);
  const tr = state.tr;
  if (tr.doc.resolve(before).nodeBefore) {
    tr.setSelection(TextSelection.near(tr.doc.resolve(before), -1));
  } else {
    tr.insert(before, state.schema.nodes.paragraph.create());
    tr.setSelection(TextSelection.create(tr.doc, before + 1));
  }
  tr.scrollIntoView();
  view.dispatch(tr);
  return true;
}

// Tables carry their caption as a node attribute so it survives the visual/LaTeX
// round trip without becoming a paragraph inside the table.
export const CaptionTable = Table.extend({
  addNodeView() {
    return ({ node, view, HTMLAttributes }) =>
      new CaptionTableView(
        node,
        this.options.cellMinWidth,
        view,
        mergeAttributes(this.options.HTMLAttributes, HTMLAttributes),
      );
  },

  addAttributes() {
    return {
      ...this.parent?.(),
      caption: {
        default: "",
        parseHTML: (element) =>
          element.querySelector(":scope > caption")?.textContent ??
          element.getAttribute("data-caption") ??
          "",
        renderHTML: (attributes) => (attributes.caption ? { "data-caption": attributes.caption } : {}),
      },
      // A table label is the target of a \ref, so it has to stay on the node.
      // Without it the editor schema drops the attribute it was given and the
      // next LaTeX export leaves the reference pointing at nothing.
      label: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-label") ?? "",
        renderHTML: (attributes) => (attributes.label ? { "data-label": attributes.label } : {}),
      },
      // Column widths ride on the table node like the caption and label: the
      // schema drops an attribute it does not know, and the next LaTeX export
      // would silently lose the tabularx ratios.
      columnWidths: {
        default: null,
        parseHTML: (element) => {
          const raw = element.getAttribute("data-column-widths");
          if (!raw) return null;
          try {
            const parsed: unknown = JSON.parse(raw);
            return Array.isArray(parsed) && parsed.every((value) => typeof value === "number")
              ? parsed
              : null;
          } catch {
            return null;
          }
        },
        renderHTML: (attributes) =>
          Array.isArray(attributes.columnWidths) && attributes.columnWidths.length > 0
            ? { "data-column-widths": JSON.stringify(attributes.columnWidths) }
            : {},
      },
      // The printed caption word ("Table", "Táblázat"): the caption package's
      // `name` option. Empty keeps the class's own word. Distinct from `label`,
      // which is the \label anchor and never prints.
      captionLabel: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-caption-label") ?? "",
        renderHTML: (attributes) =>
          attributes.captionLabel ? { "data-caption-label": attributes.captionLabel } : {},
      },
      // A source or credit line printed in small type under the table.
      source: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-source") ?? "",
        renderHTML: (attributes) => (attributes.source ? { "data-source": attributes.source } : {}),
      },
      // Table notes are itemized small print under the table, exported with
      // threeparttable. They live on the node so a visual edit keeps them.
      notes: {
        default: null,
        parseHTML: (element) => {
          const raw = element.getAttribute("data-notes");
          if (!raw) return null;
          try {
            const parsed: unknown = JSON.parse(raw);
            return Array.isArray(parsed) && parsed.every((value) => typeof value === "string")
              ? parsed
              : null;
          } catch {
            return null;
          }
        },
        renderHTML: (attributes) =>
          Array.isArray(attributes.notes) && attributes.notes.length > 0
            ? { "data-notes": JSON.stringify(attributes.notes) }
            : {},
      },
      // The border preset and the header shade are table design, held on the
      // table node so the LaTeX export and the page preview agree. "lines" is
      // the default the exporter writes, so it needs no DOM attribute.
      borders: {
        default: "lines",
        parseHTML: (element) => {
          const value = element.getAttribute("data-borders");
          return value === "booktabs" || value === "none" ? value : "lines";
        },
        renderHTML: (attributes) =>
          attributes.borders && attributes.borders !== "lines"
            ? { "data-borders": attributes.borders }
            : {},
      },
      headerShade: {
        default: false,
        parseHTML: (element) => element.hasAttribute("data-header-shade"),
        renderHTML: (attributes) =>
          attributes.headerShade ? { "data-header-shade": "" } : {},
      },
      // Cell padding (\tabcolsep per side, in points) and row height
      // (\arraystretch, a multiplier) are table design held on the table node
      // so the source export and the page preview agree. The style variables
      // size the preview, while the data attributes keep the value in the DOM.
      cellPadding: {
        default: null,
        parseHTML: (element) => normalizedCellPadding(element.getAttribute("data-cell-padding")),
        renderHTML: (attributes) => {
          const value = normalizedCellPadding(attributes.cellPadding);
          return value === null
            ? {}
            : {
                "data-cell-padding": String(value),
                style: `--sentence-table-colsep: ${value}pt`,
              };
        },
      },
      rowHeight: {
        default: null,
        parseHTML: (element) => normalizedRowHeight(element.getAttribute("data-row-height")),
        renderHTML: (attributes) => {
          const value = normalizedRowHeight(attributes.rowHeight);
          return value === null
            ? {}
            : {
                "data-row-height": String(value),
                style: `--sentence-table-row-stretch: ${value}`,
              };
        },
      },
      // Repeat Header Rows is a table property exported as a longtable, so the
      // node owns the flag like the caption and border preset.
      repeatHeader: {
        default: false,
        parseHTML: (element) => element.hasAttribute("data-repeat-header"),
        renderHTML: (attributes) =>
          attributes.repeatHeader ? { "data-repeat-header": "" } : {},
      },
      // Horizontal placement of the table in the text block. Centred is the
      // default LaTeX float and carries no attribute; left and right are
      // stored so the export and the page preview match the toolbar choice.
      tableAlign: {
        default: null,
        parseHTML: (element) => {
          const value = element.getAttribute("data-table-align");
          return value === "left" || value === "right" ? value : null;
        },
        renderHTML: (attributes) =>
          attributes.tableAlign === "left" || attributes.tableAlign === "right"
            ? { "data-table-align": attributes.tableAlign }
            : {},
      },
    };
  },

  // The caption is visible in the page as well as exported as \caption, the
  // same way a figure shows its caption under the image.
  renderHTML({ node, HTMLAttributes }) {
    const caption = captionText(node);
    return [
      "table",
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes),
      ...(caption ? ([["caption", {}, caption]] as DOMOutputSpec[]) : []),
      ["tbody", 0],
    ];
  },

  // Tiptap appends a row when Tab is pressed in the last cell. Tab is focus
  // navigation here too: walk the cells and then step out after the table
  // instead of changing the table structure.
  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      Tab: () => {
        if (!isInTable(this.editor.state)) return false;
        if (this.editor.commands.goToNextCell()) return true;
        return leaveTableForward(this.editor);
      },
      "Shift-Tab": () => {
        if (!isInTable(this.editor.state)) return false;
        if (this.editor.commands.goToPreviousCell()) return true;
        return leaveTableBackward(this.editor);
      },
    };
  },

  addCommands() {
    return {
      ...this.parent?.(),
      // A new table is full width with equal columns, like Word's insert: the
      // stock command leaves columnWidths empty, which the node view reads as
      // "size to content" and renders as a 3x3 speck (25px columns) that grows
      // whenever text is typed. An explicit equal split gives table-layout:
      // fixed at 100% width and keeps the columns still while typing.
      insertTable:
        ({ rows = 3, cols = 3, withHeaderRow = true } = {}) =>
        ({ tr, dispatch, editor }) => {
          const base = Math.floor(100 / cols);
          const widths = Array.from({ length: cols }, (_, index) =>
            index === cols - 1 ? 100 - base * (cols - 1) : base,
          );
          const node = createTable(editor.schema, rows, cols, withHeaderRow);
          const table = node.type.create({ ...node.attrs, columnWidths: widths }, node.content, node.marks);
          if (dispatch) {
            // A block node inserted at a caret inside a heading would split the
            // heading in two. Tables belong between blocks, so place the table
            // after the heading and keep the heading whole.
            const { $from } = tr.selection;
            let headingDepth = 0;
            for (let depth = $from.depth; depth > 0; depth -= 1) {
              if ($from.node(depth).type.name === "heading") {
                headingDepth = depth;
                break;
              }
            }
            if (headingDepth > 0) {
              const position = $from.after(headingDepth);
              tr.insert(position, table).scrollIntoView();
              tr.setSelection(TextSelection.near(tr.doc.resolve(position + 1), 1));
            } else {
              const offset = tr.selection.from + 1;
              tr.replaceSelectionWith(table).scrollIntoView().setSelection(TextSelection.near(tr.doc.resolve(offset)));
            }
          }
          return true;
        },

      // A header row only counts in row 1: the LaTeX export and import keep the
      // header position there, and only there. That leaves nothing above the
      // header, so adding a row "above" it can only push the header down to row
      // 2 and then get moved back by the next source round trip. Report the
      // command as unavailable there so the toolbar disables it instead of
      // inserting the row somewhere the button does not say.
      addRowBefore: () => ({ state, dispatch }) => {
        if (!isInTable(state)) return false;
        const rect = selectedRect(state);
        const headerRow = rect.table.firstChild?.firstChild?.type.name === "tableHeader";
        if (rect.top === 0 && headerRow) return false;
        if (dispatch) dispatch(addRow(state.tr, rect, rect.top));
        return true;
      },

      // prosemirror-tables reports these as available even when the selection
      // spans every row or column, and then leaves the table untouched. Report
      // them as unavailable instead so the toolbar can disable them at 1x1.
      deleteRow: () => ({ state, tr, dispatch }) => {
        if (!isInTable(state)) return false;
        const rect = selectedRect(state);
        if (rect.top === 0 && rect.bottom === rect.map.height) return false;
        if (!deleteRow(state, dispatch)) return false;
        if (dispatch) keepSelectionInTable(tr, rect, rect.top, rect.left);
        return true;
      },

      deleteColumn: () => ({ state, tr, dispatch }) => {
        if (!isInTable(state)) return false;
        const rect = selectedRect(state);
        if (rect.left === 0 && rect.right === rect.map.width) return false;
        if (!deleteColumn(state, dispatch)) return false;
        if (dispatch) keepSelectionInTable(tr, rect, rect.top, rect.left);
        return true;
      },

      // The stock command leaves the first column alone when every cell in it
      // is a header cell, which is the case for a one-row table: turning the
      // header off would only clear columns 2 and up and keep the row a header.
      // Only row 1 can be the header here, so toggle the whole first row from
      // its first cell, the same cell the toolbar and the LaTeX export read.
      toggleHeaderRow: () => ({ state, dispatch }) => {
        if (!isInTable(state)) return false;
        const rect = selectedRect(state);
        const types = tableNodeTypes(state.schema);
        const cells = rect.map.cellsInRect({
          left: 0,
          top: 0,
          right: rect.map.width,
          bottom: 1,
        });
        const nodes = cells.map((pos) => rect.table.nodeAt(pos));
        const makeHeader = nodes[0]?.type !== types.header_cell;
        if (dispatch) {
          const tr = state.tr;
          for (let index = 0; index < cells.length; index += 1) {
            const node = nodes[index];
            if (!node) continue;
            tr.setNodeMarkup(
              rect.tableStart + cells[index],
              makeHeader ? types.header_cell : types.cell,
              node.attrs,
            );
          }
          dispatch(tr);
        }
        return true;
      },
    };
  },
});
