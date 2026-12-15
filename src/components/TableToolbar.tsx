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
  Settings2,
  Split,
  Table2,
  Trash2,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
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
  const [designOpen, setDesignOpen] = useState(false);
  const [propertiesOpen, setPropertiesOpen] = useState(false);
  const [panelAnchor, setPanelAnchor] = useState({ top: 0, left: 0 });
  const designButton = useRef<HTMLButtonElement>(null);
  const designPanel = useRef<HTMLDivElement>(null);
  const propertiesButton = useRef<HTMLButtonElement>(null);
  const propertiesPanel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!active) {
      setDesignOpen(false);
      setPropertiesOpen(false);
    }
  }, [active]);

  // The popovers are portalled to the end of <body>, so move focus into them
  // explicitly; otherwise Tab continues from the toolbar.
  useEffect(() => {
    if (designOpen) {
      designPanel.current?.querySelector<HTMLElement>("select, button, input")?.focus();
    }
  }, [designOpen]);

  useEffect(() => {
    if (propertiesOpen) {
      propertiesPanel.current
        ?.querySelector<HTMLElement>("input, textarea, select, button")
        ?.focus();
    }
  }, [propertiesOpen]);

  useEffect(() => {
    if (!designOpen && !propertiesOpen) return;
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        designOpen &&
        !designPanel.current?.contains(target) &&
        !designButton.current?.contains(target)
      ) {
        setDesignOpen(false);
      }
      if (
        propertiesOpen &&
        !propertiesPanel.current?.contains(target) &&
        !propertiesButton.current?.contains(target)
      ) {
        setPropertiesOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      if (designOpen) {
        setDesignOpen(false);
        designButton.current?.focus();
      }
      if (propertiesOpen) {
        setPropertiesOpen(false);
        propertiesButton.current?.focus();
      }
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [designOpen, propertiesOpen]);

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

  const closePanel = (panel: "design" | "properties") => {
    if (panel === "design") {
      setDesignOpen(false);
      designButton.current?.focus();
    } else {
      setPropertiesOpen(false);
      propertiesButton.current?.focus();
    }
  };

  const trapPanelTab = (
    event: ReactKeyboardEvent<HTMLDivElement>,
    panel: "design" | "properties",
  ) => {
    if (event.key !== "Tab") return;
    const fields = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>("input, button, select, textarea"),
    ).filter((element) => !element.hasAttribute("disabled"));
    const first = fields[0];
    const last = fields[fields.length - 1];
    if (!first || !last) return;
    const current = document.activeElement;
    if ((event.shiftKey && current === first) || (!event.shiftKey && current === last)) {
      event.preventDefault();
      closePanel(panel);
    }
  };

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
      <div className="table-toolbar-group" role="group" aria-label="Table design">
        <button
          ref={designButton}
          type="button"
          className="table-toolbar-action"
          title="Table design"
          aria-label="Table design"
          aria-haspopup="dialog"
          aria-expanded={designOpen}
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            setPanelAnchor({
              top: rect.bottom + 6,
              left: Math.max(8, Math.min(rect.left, window.innerWidth - 252)),
            });
            setPropertiesOpen(false);
            setDesignOpen((open) => !open);
          }}
        >
          <PaintBucket size={14} />
          <span>Design</span>
        </button>
      </div>
      <div className="table-toolbar-group" role="group" aria-label="Table properties">
        <button
          ref={propertiesButton}
          type="button"
          className="table-toolbar-action"
          title="Table properties"
          aria-label="Table properties"
          aria-haspopup="dialog"
          aria-expanded={propertiesOpen}
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            setPanelAnchor({
              top: rect.bottom + 6,
              left: Math.max(8, Math.min(rect.left, window.innerWidth - 252)),
            });
            setDesignOpen(false);
            setPropertiesOpen((open) => !open);
          }}
        >
          <Settings2 size={14} />
          <span>Properties</span>
        </button>
      </div>
      <div className="table-toolbar-group" role="group" aria-label="Table alignment">
        <span className="table-toolbar-label">Table</span>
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
        <IconButton
          label="Delete table"
          compact
          className="danger"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => editor.chain().focus().deleteTable().run()}
        >
          <Trash2 size={15} />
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
        <span className="table-toolbar-label">Cell</span>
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
      {designOpen
        ? createPortal(
            <div
              className="table-toolbar-panel"
              role="dialog"
              aria-label="Table design"
              ref={designPanel}
              style={{ position: "fixed", top: panelAnchor.top, left: panelAnchor.left }}
              onKeyDown={(event) => trapPanelTab(event, "design")}
            >
              <strong>Table design</strong>
              <label className="table-toolbar-panel-field">
                <span>Borders</span>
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
              <button
                type="button"
                className="table-toolbar-action"
                aria-label="Shade header"
                aria-pressed={headerShade}
                title="Shade header"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() =>
                  editor.commands.updateAttributes("table", { headerShade: !headerShade })
                }
              >
                <PaintBucket size={14} />
                <span>Shade header</span>
              </button>
            </div>,
            document.body,
          )
        : null}
      {propertiesOpen
        ? createPortal(
            <div
              className="table-toolbar-panel"
              role="dialog"
              aria-label="Table properties"
              ref={propertiesPanel}
              style={{ position: "fixed", top: panelAnchor.top, left: panelAnchor.left }}
              onKeyDown={(event) => trapPanelTab(event, "properties")}
            >
              <strong>Table properties</strong>
              <label className="table-toolbar-panel-field">
                <span>Label</span>
                <input
                  aria-label="Table caption label"
                  title="The word printed before the number, e.g. Table or Táblázat. Empty keeps the class default."
                  value={captionLabel}
                  placeholder="Table"
                  onChange={(event) =>
                    editor.commands.updateAttributes("table", { captionLabel: event.target.value })
                  }
                />
              </label>
              <label className="table-toolbar-panel-field">
                <span>Ref key</span>
                <input
                  aria-label="Table reference key"
                  title="The \\label cross-reference key. Not printed in the PDF."
                  value={label}
                  placeholder="tab:results"
                  onChange={(event) =>
                    editor.commands.updateAttributes("table", { label: event.target.value })
                  }
                />
              </label>
              <label className="table-toolbar-panel-field">
                <span>Source</span>
                <input
                  aria-label="Table source"
                  title="Small print printed under the table, e.g. Source: own research."
                  value={sourceNote}
                  placeholder="Source: own research"
                  onChange={(event) =>
                    editor.commands.updateAttributes("table", { source: event.target.value })
                  }
                />
              </label>
              <label className="table-toolbar-panel-field">
                <span>Notes</span>
                <textarea
                  aria-label="Table notes"
                  title="Notes printed under the table, one per line."
                  rows={2}
                  value={notesDraft ?? notes.join("\n")}
                  placeholder="One note per line"
                  onChange={(event) => {
                    const raw = event.target.value;
                    setNotesDraft(raw);
                    const parsed = raw
                      .split(/\r?\n/)
                      .map((line) => line.trim())
                      .filter(Boolean);
                    editor.commands.updateAttributes("table", {
                      notes: parsed.length > 0 ? parsed : null,
                    });
                  }}
                  onBlur={() => setNotesDraft(null)}
                />
              </label>
              <label className="table-toolbar-panel-field">
                <span>Caption</span>
                <input
                  aria-label="Table caption"
                  value={caption}
                  placeholder="Optional caption"
                  onChange={(event) =>
                    editor.commands.updateAttributes("table", { caption: event.target.value })
                  }
                />
              </label>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
