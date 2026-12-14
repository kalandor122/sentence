import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { selectedRect, TableMap } from "@tiptap/pm/tables";
import type { Editor } from "@tiptap/react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  Columns3,
  Merge,
  PaintBucket,
  Repeat2,
  Rows3,
  Split,
  Table2,
  Trash2,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import type { TableAlignment, TableBorders, TableCellVerticalAlign } from "../lib/types";
import IconButton from "./IconButton";

interface TableToolbarProps {
  editor: Editor | null;
}

type CellAlign = "left" | "center" | "right";

// LaTeX's defaults: 6pt \tabcolsep per side and 1x \arraystretch. The fields
// show them when the table carries no override.
const DEFAULT_CELL_PADDING = 6;
const DEFAULT_ROW_HEIGHT = 1;
const PADDING_BOUNDS = { min: 0, max: 36 };
const ROW_HEIGHT_BOUNDS = { min: 0.5, max: 3 };

function tableNode(editor: Editor): ProseMirrorNode | null {
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    const node = $from.node(depth);
    if (node.type.name === "table") return node;
  }
  return null;
}

// The visual column under the caret. The table map resolves both colspans and
// rowspans, so a merged cell names the column it starts in.
function selectedColumn(editor: Editor): number {
  return selectedRect(editor.state).left;
}

// Setting one column's width gives the other columns an equal share of what is
// left, so the percentages always add up to 100 and every value the field
// accepts is one the exporter can write.
function widthsAfter(columnCount: number, column: number, percent: number): number[] {
  const next = Array.from({ length: columnCount }, () => 0);
  const others = Array.from({ length: columnCount }, (_, index) => index).filter(
    (index) => index !== column,
  );
  next[column] = percent;
  if (others.length === 0) {
    next[column] = 100;
    return next;
  }
  const remaining = 100 - percent;
  const share = Math.floor(remaining / others.length);
  let extra = remaining - share * others.length;
  for (const index of others) {
    next[index] = share + (extra > 0 ? 1 : 0);
    if (extra > 0) extra -= 1;
  }
  return next;
}

interface TableActionProps {
  label: string;
  icon: ReactNode;
  disabled?: boolean;
  active?: boolean;
  // Explains a disabled control without changing what it is called.
  hint?: string;
  onClick: () => void;
}

function TableAction({ label, icon, disabled, active, hint, onClick }: TableActionProps) {
  return (
    <button
      type="button"
      className="table-toolbar-action"
      title={hint ? `${label} (${hint})` : label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      // Keep the editor selection while a ribbon control is clicked.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

export default function TableToolbar({ editor }: TableToolbarProps) {
  const active = editor !== null && editor.isEditable && editor.isActive("table");
  const table = active && editor ? tableNode(editor) : null;
  const columnCount = table ? TableMap.get(table).width : 0;
  const column = active && editor ? selectedColumn(editor) : 0;
  const rawWidths = table?.attrs.columnWidths;
  const columnWidths =
    Array.isArray(rawWidths) &&
    rawWidths.length === columnCount &&
    rawWidths.every((value) => typeof value === "number")
      ? (rawWidths as number[])
      : null;
  const currentWidth = columnWidths?.[column];
  const rawCellPadding = table?.attrs.cellPadding;
  const cellPadding =
    typeof rawCellPadding === "number" && Number.isFinite(rawCellPadding) && rawCellPadding >= 0
      ? rawCellPadding
      : null;
  const rawRowHeight = table?.attrs.rowHeight;
  const rowHeight =
    typeof rawRowHeight === "number" && Number.isFinite(rawRowHeight) && rawRowHeight > 0
      ? rawRowHeight
      : null;
  const rawNotes = table?.attrs.notes;
  const notes =
    Array.isArray(rawNotes) && rawNotes.every((entry) => typeof entry === "string")
      ? (rawNotes as string[])
      : [];
  // The width field is a draft until blur or Enter: committing on each
  // keystroke would clamp the "4" of "40" to the minimum before the "0" lands.
  const [widthDraft, setWidthDraft] = useState<string | null>(null);
  useEffect(() => {
    setWidthDraft(null);
  }, [column, currentWidth]);
  const [paddingDraft, setPaddingDraft] = useState<string | null>(null);
  useEffect(() => {
    setPaddingDraft(null);
  }, [cellPadding]);
  const [rowHeightDraft, setRowHeightDraft] = useState<string | null>(null);
  useEffect(() => {
    setRowHeightDraft(null);
  }, [rowHeight]);
  // The notes draft keeps the raw newlines while typing, so a trailing line
  // break is not stripped before the next note can be typed on it.
  const [notesDraft, setNotesDraft] = useState<string | null>(null);

  if (!editor || !active || !table) return null;

  const headerRow = table.firstChild?.firstChild?.type.name === "tableHeader";
  const inHeaderRow = editor.isActive("tableHeader");
  const cellAttributes = editor.getAttributes(editor.isActive("tableHeader") ? "tableHeader" : "tableCell");
  const align: CellAlign =
    cellAttributes.align === "center" || cellAttributes.align === "right" ? cellAttributes.align : "left";
  const verticalAlign: TableCellVerticalAlign =
    cellAttributes.verticalAlign === "center" ||
    cellAttributes.verticalAlign === "bottom" ||
    cellAttributes.verticalAlign === "top"
      ? cellAttributes.verticalAlign
      : "top";
  const currentCaption = editor.getAttributes("table").caption;
  const caption = typeof currentCaption === "string" ? currentCaption : "";
  const currentLabel = editor.getAttributes("table").label;
  const label = typeof currentLabel === "string" ? currentLabel : "";
  const currentCaptionLabel = editor.getAttributes("table").captionLabel;
  const captionLabel = typeof currentCaptionLabel === "string" ? currentCaptionLabel : "";
  const currentSource = editor.getAttributes("table").source;
  const sourceNote = typeof currentSource === "string" ? currentSource : "";
  // Keep every column positive, so the field cannot ask for a ratio the
  // exporter would reject.
  const widthBounds = { min: 5, max: Math.max(5, 100 - 5 * (columnCount - 1)) };
  const currentBorders = editor.getAttributes("table").borders;
  const borders: TableBorders =
    currentBorders === "booktabs" || currentBorders === "none" ? currentBorders : "lines";
  const headerShade = editor.getAttributes("table").headerShade === true;
  const repeatHeader = editor.getAttributes("table").repeatHeader === true;
  const currentTableAlign = editor.getAttributes("table").tableAlign;
  const tableAlign: TableAlignment =
    currentTableAlign === "left" || currentTableAlign === "right"
      ? currentTableAlign
      : "center";

  return (
    <div className="table-toolbar" role="toolbar" aria-label="Table tools">
      <span className="table-toolbar-title" aria-hidden="true">Table</span>
      <div className="table-toolbar-group" role="group" aria-label="Rows">
        <TableAction
          label="Add row above"
          icon={<Rows3 size={14} />}
          disabled={!editor.can().addRowBefore()}
          hint={inHeaderRow ? "header row stays in row 1; use Add row below" : undefined}
          onClick={() => editor.chain().focus().addRowBefore().run()}
        />
        <TableAction label="Add row below" icon={<Rows3 size={14} />} disabled={!editor.can().addRowAfter()} onClick={() => editor.chain().focus().addRowAfter().run()} />
        <TableAction label="Delete row" icon={<Rows3 size={14} />} disabled={!editor.can().deleteRow()} onClick={() => editor.chain().focus().deleteRow().run()} />
      </div>
      <div className="table-toolbar-group" role="group" aria-label="Columns">
        <TableAction label="Add column left" icon={<Columns3 size={14} />} disabled={!editor.can().addColumnBefore()} onClick={() => editor.chain().focus().addColumnBefore().run()} />
        <TableAction label="Add column right" icon={<Columns3 size={14} />} disabled={!editor.can().addColumnAfter()} onClick={() => editor.chain().focus().addColumnAfter().run()} />
        <TableAction label="Delete column" icon={<Columns3 size={14} />} disabled={!editor.can().deleteColumn()} onClick={() => editor.chain().focus().deleteColumn().run()} />
      </div>
      <div className="table-toolbar-group" role="group" aria-label="Table structure">
        <TableAction
          label="Header row"
          icon={<Table2 size={14} />}
          active={headerRow}
          onClick={() => {
            editor.chain().focus().toggleHeaderRow().run();
            const updated = tableNode(editor);
            if (updated && updated.firstChild?.firstChild?.type.name !== "tableHeader") {
              editor.chain().focus().updateAttributes("table", { repeatHeader: false }).run();
            }
          }}
        />
        <TableAction
          label="Repeat header"
          icon={<Repeat2 size={14} />}
          active={repeatHeader}
          disabled={!headerRow && !repeatHeader}
          hint={headerRow || repeatHeader ? undefined : "turn on Header row first"}
          onClick={() =>
            editor.chain().focus().updateAttributes("table", { repeatHeader: !repeatHeader }).run()
          }
        />
        <TableAction label="Merge cells" icon={<Merge size={14} />} disabled={!editor.can().mergeCells()} onClick={() => editor.chain().focus().mergeCells().run()} />
        <TableAction label="Split cell" icon={<Split size={14} />} disabled={!editor.can().splitCell()} onClick={() => editor.chain().focus().splitCell().run()} />
      </div>
      <div className="table-toolbar-group" role="group" aria-label="Table design">
        <label className="table-toolbar-caption">
          Borders
          <select
            aria-label="Table borders"
            value={borders}
            onChange={(event) =>
              editor.commands.updateAttributes("table", { borders: event.target.value })
            }
          >
            <option value="lines">Top and bottom</option>
            <option value="booktabs">Booktabs rules</option>
            <option value="none">None</option>
          </select>
        </label>
        <TableAction
          label="Shade header"
          icon={<PaintBucket size={14} />}
          active={headerShade}
          onClick={() =>
            editor.chain().focus().updateAttributes("table", { headerShade: !headerShade }).run()
          }
        />
      </div>
      <div className="table-toolbar-group" role="group" aria-label="Table alignment">
        <IconButton label="Align table left" compact active={tableAlign === "left"} onMouseDown={(event) => event.preventDefault()} onClick={() => editor.chain().focus().updateAttributes("table", { tableAlign: "left" }).run()}>
          <AlignLeft size={15} />
        </IconButton>
        <IconButton label="Align table center" compact active={tableAlign === "center"} onMouseDown={(event) => event.preventDefault()} onClick={() => editor.chain().focus().updateAttributes("table", { tableAlign: null }).run()}>
          <AlignCenter size={15} />
        </IconButton>
        <IconButton label="Align table right" compact active={tableAlign === "right"} onMouseDown={(event) => event.preventDefault()} onClick={() => editor.chain().focus().updateAttributes("table", { tableAlign: "right" }).run()}>
          <AlignRight size={15} />
        </IconButton>
      </div>
      <div className="table-toolbar-group" role="group" aria-label="Cell spacing">
        <label className="table-toolbar-caption table-toolbar-compact">
          Padding (pt)
          <input
            type="number"
            aria-label="Cell padding in points"
            title="Space on each side of every cell, in points (tabcolsep)"
            min={PADDING_BOUNDS.min}
            max={PADDING_BOUNDS.max}
            step={1}
            value={paddingDraft ?? String(cellPadding ?? DEFAULT_CELL_PADDING)}
            onChange={(event) => setPaddingDraft(event.target.value)}
            onBlur={(event) => {
              const value = event.target.value.trim();
              if (value === "") {
                editor.commands.updateAttributes("table", { cellPadding: null });
              } else {
                const parsed = Number(value);
                const points = Number.isFinite(parsed)
                  ? Math.min(PADDING_BOUNDS.max, Math.max(PADDING_BOUNDS.min, parsed))
                  : DEFAULT_CELL_PADDING;
                const rounded = Number(points.toFixed(2));
                editor.commands.updateAttributes("table", {
                  cellPadding: rounded === DEFAULT_CELL_PADDING ? null : rounded,
                });
              }
              setPaddingDraft(null);
            }}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              event.currentTarget.blur();
            }}
          />
        </label>
        <label className="table-toolbar-caption table-toolbar-compact">
          Row height
          <input
            type="number"
            aria-label="Row height factor"
            title="Multiplier for row height (arraystretch)"
            min={ROW_HEIGHT_BOUNDS.min}
            max={ROW_HEIGHT_BOUNDS.max}
            step={0.1}
            value={rowHeightDraft ?? String(rowHeight ?? DEFAULT_ROW_HEIGHT)}
            onChange={(event) => setRowHeightDraft(event.target.value)}
            onBlur={(event) => {
              const value = event.target.value.trim();
              if (value === "") {
                editor.commands.updateAttributes("table", { rowHeight: null });
              } else {
                const parsed = Number(value);
                const factor = Number.isFinite(parsed)
                  ? Math.min(ROW_HEIGHT_BOUNDS.max, Math.max(ROW_HEIGHT_BOUNDS.min, parsed))
                  : DEFAULT_ROW_HEIGHT;
                const rounded = Number(factor.toFixed(2));
                editor.commands.updateAttributes("table", {
                  rowHeight: rounded === DEFAULT_ROW_HEIGHT ? null : rounded,
                });
              }
              setRowHeightDraft(null);
            }}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              event.currentTarget.blur();
            }}
          />
        </label>
      </div>
      <div className="table-toolbar-group" role="group" aria-label="Cell alignment">
        <IconButton label="Align cell left" compact active={align === "left"} onMouseDown={(event) => event.preventDefault()} onClick={() => editor.chain().focus().setCellAttribute("align", "left").run()}>
          <AlignLeft size={15} />
        </IconButton>
        <IconButton label="Align cell center" compact active={align === "center"} onMouseDown={(event) => event.preventDefault()} onClick={() => editor.chain().focus().setCellAttribute("align", "center").run()}>
          <AlignCenter size={15} />
        </IconButton>
        <IconButton label="Align cell right" compact active={align === "right"} onMouseDown={(event) => event.preventDefault()} onClick={() => editor.chain().focus().setCellAttribute("align", "right").run()}>
          <AlignRight size={15} />
        </IconButton>
      </div>
      <div className="table-toolbar-group" role="group" aria-label="Cell vertical alignment">
        <IconButton label="Align cell top" compact active={verticalAlign === "top"} onMouseDown={(event) => event.preventDefault()} onClick={() => editor.chain().focus().setCellAttribute("verticalAlign", "top").run()}>
          <AlignVerticalJustifyStart size={15} />
        </IconButton>
        <IconButton label="Align cell middle" compact active={verticalAlign === "center"} onMouseDown={(event) => event.preventDefault()} onClick={() => editor.chain().focus().setCellAttribute("verticalAlign", "center").run()}>
          <AlignVerticalJustifyCenter size={15} />
        </IconButton>
        <IconButton label="Align cell bottom" compact active={verticalAlign === "bottom"} onMouseDown={(event) => event.preventDefault()} onClick={() => editor.chain().focus().setCellAttribute("verticalAlign", "bottom").run()}>
          <AlignVerticalJustifyEnd size={15} />
        </IconButton>
      </div>
      {columnCount > 1 ? (
        <div className="table-toolbar-group" role="group" aria-label="Column width">
          <label className="table-toolbar-caption table-toolbar-width">
            Width %
            <input
              type="number"
              aria-label="Column width percent"
              min={widthBounds.min}
              max={widthBounds.max}
              step={5}
              placeholder="Auto"
              value={widthDraft ?? (currentWidth === undefined ? "" : String(currentWidth))}
              onChange={(event) => setWidthDraft(event.target.value)}
              onBlur={(event) => {
                const value = event.target.value.trim();
                if (value === "") {
                  editor.commands.updateAttributes("table", { columnWidths: null });
                } else {
                  const percent = Math.min(
                    widthBounds.max,
                    Math.max(widthBounds.min, Number.parseInt(value, 10) || widthBounds.min),
                  );
                  editor.commands.updateAttributes("table", {
                    columnWidths: widthsAfter(columnCount, column, percent),
                  });
                }
                setWidthDraft(null);
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                event.currentTarget.blur();
              }}
            />
          </label>
          <button
            type="button"
            className="table-toolbar-action"
            title="Size columns to their content"
            aria-label="Size columns to their content"
            // Keep the editor selection while a ribbon control is clicked.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => editor.chain().focus().updateAttributes("table", { columnWidths: null }).run()}
          >
            Auto
          </button>
        </div>
      ) : null}
      <div className="table-toolbar-group" role="group" aria-label="Table options">
        <label className="table-toolbar-caption">
          Label
          <input
            aria-label="Table caption label"
            title="The word printed before the number, e.g. Table or Táblázat. Empty keeps the class default."
            value={captionLabel}
            placeholder="Table"
            onChange={(event) => editor.commands.updateAttributes("table", { captionLabel: event.target.value })}
          />
        </label>
        <label className="table-toolbar-caption">
          Ref key
          <input
            aria-label="Table reference key"
            title="The \\label cross-reference key. Not printed in the PDF."
            value={label}
            placeholder="tab:results"
            onChange={(event) => editor.commands.updateAttributes("table", { label: event.target.value })}
          />
        </label>
        <label className="table-toolbar-caption">
          Source
          <input
            aria-label="Table source"
            title="Small print printed under the table, e.g. Source: own research."
            value={sourceNote}
            placeholder="Source: own research"
            onChange={(event) => editor.commands.updateAttributes("table", { source: event.target.value })}
          />
        </label>
        <label className="table-toolbar-caption table-toolbar-notes">
          Notes
          <textarea
            aria-label="Table notes"
            title="Notes printed under the table, one per line."
            rows={1}
            value={notesDraft ?? notes.join("\n")}
            placeholder="One note per line"
            onChange={(event) => {
              const raw = event.target.value;
              setNotesDraft(raw);
              const parsed = raw
                .split(/\r?\n/)
                .map((line) => line.trim())
                .filter(Boolean);
              editor.commands.updateAttributes("table", { notes: parsed.length > 0 ? parsed : null });
            }}
            onBlur={() => setNotesDraft(null)}
          />
        </label>
        <label className="table-toolbar-caption">
          Caption
          <input
            aria-label="Table caption"
            value={caption}
            placeholder="Optional caption"
            onChange={(event) => editor.commands.updateAttributes("table", { caption: event.target.value })}
          />
        </label>
        <IconButton label="Delete table" compact className="danger" onMouseDown={(event) => event.preventDefault()} onClick={() => editor.chain().focus().deleteTable().run()}>
          <Trash2 size={15} />
        </IconButton>
      </div>
    </div>
  );
}
