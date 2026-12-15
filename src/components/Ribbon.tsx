import type { Editor } from "@tiptap/react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowDownRight,
  ArrowRightLeft,
  Baseline,
  Bold,
  BookMarked,
  Bookmark,
  Braces,
  Calendar,
  CaseSensitive,
  CaseUpper,
  CheckCheck,
  ChevronDown,
  Code2,
  Columns2,
  GitBranch,
  GitCommitHorizontal,
  Hash,
  Highlighter,
  Image,
  IndentDecrease,
  IndentIncrease,
  Info,
  Italic,
  Link2,
  List,
  ListOrdered,
  ListTree,
  LoaderCircle,
  MessageSquareText,
  Monitor,
  MoveHorizontal,
  NotebookText,
  PanelRight,
  Paperclip,
  Pencil,
  Pilcrow,
  Printer,
  Quote,
  Redo2,
  SeparatorHorizontal,
  SeparatorVertical,
  Sigma,
  SlidersHorizontal,
  SpellCheck,
  SquareSplitHorizontal,
  Strikethrough,
  Table2,
  Trash2,
  Underline,
  Undo2,
  Upload,
  Download,
  FileArchive,
  FileCheck2,
  FileCode2,
  FileDiff,
  FileText,
  FileType2,
  XCircle,
} from "lucide-react";
import IconButton from "./IconButton";
import ImageToolbar from "./ImageToolbar";
import { PAGE_COLOR_OPTIONS } from "../lib/pageColor";
import ListToolbar from "./ListToolbar";
import TableToolbar from "./TableToolbar";
import PageSetupDialog from "./PageSetupDialog";
import ParagraphDialog from "./ParagraphDialog";
import StyleDialog from "./StyleDialog";
import ParagraphSpacingControl from "./ParagraphSpacingControl";
import DropCapControl from "./DropCapControl";
import TabStopsControl from "./TabStopsControl";
import ListFormatControl from "./ListFormatControl";
import SymbolPalette from "./SymbolPalette";
import { changeIndent } from "../editor/indent";
import {
  convertTableToTextInEditor,
  convertTextToTableInEditor,
  tableTextTarget,
} from "../editor/convertTable";
import { convertNotesInEditor, noteCounts } from "../editor/convertNotes";
import { isListActive, toggleList } from "../editor/listToggle";
import { countSectionBreaks, sectionIndexAt } from "../editor/sectionBreaks";
import { selectionHasText } from "../editor/selection";
import type {
  BreakType,
  CaptionPosition,
  EditableParagraphStyle,
  EditorMode,
  ProjectSettings,
  RibbonTab,
  SectionStart,
  ZoomSetting,
} from "../lib/types";
import {
  HIGHLIGHT_COLORS,
  PARAGRAPH_STYLES,
  TEXT_COLORS,
  TEXT_FONTS,
  TEXT_SIZES,
  type ParagraphStyleKey,
  type TextColorOption,
} from "../lib/textStyles";
import { nextTabIndex } from "../lib/tabKeys";
import { defaultTocDepth } from "../lib/latex";
import { MAX_ZOOM_PERCENT, MIN_ZOOM_PERCENT, clampZoomPercent } from "../lib/zoom";

const TABS: RibbonTab[] = ["Export", "Home", "Insert", "Layout", "References", "Review", "Paper", "View", "Git"];

const LANGUAGE_OPTIONS: { value: ProjectSettings["language"]; label: string }[] = [
  { value: "english", label: "English" },
  { value: "german", label: "German" },
  { value: "french", label: "French" },
  { value: "spanish", label: "Spanish" },
  { value: "italian", label: "Italian" },
  { value: "portuguese", label: "Portuguese" },
  { value: "dutch", label: "Dutch" },
  { value: "swedish", label: "Swedish" },
  { value: "danish", label: "Danish" },
  { value: "norsk", label: "Norwegian" },
];

function ZoomCustomInput({
  percent,
  onZoomChange,
}: {
  percent: number;
  onZoomChange?: (setting: ZoomSetting) => void;
}) {
  const rounded = Math.round(percent);
  const [draft, setDraft] = useState(String(rounded));
  useEffect(() => {
    setDraft(String(rounded));
  }, [rounded]);
  return (
    <label className="ribbon-field zoom-field">
      <span>Custom %</span>
      <input
        type="number"
        aria-label="Custom zoom percentage"
        title="Custom zoom percentage"
        min={MIN_ZOOM_PERCENT}
        max={MAX_ZOOM_PERCENT}
        step={1}
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value);
          const value = Number(event.target.value);
          if (
            event.target.value.trim() !== "" &&
            Number.isFinite(value) &&
            value >= MIN_ZOOM_PERCENT &&
            value <= MAX_ZOOM_PERCENT
          ) {
            onZoomChange?.({ mode: "custom", percent: clampZoomPercent(value) });
          }
        }}
        onBlur={(event) => {
          const raw = event.target.value.trim();
          const value = Number(raw);
          if (raw !== "" && Number.isFinite(value) && raw !== String(rounded)) {
            onZoomChange?.({ mode: "custom", percent: clampZoomPercent(value) });
          } else {
            setDraft(String(rounded));
          }
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") {
            event.currentTarget.value = String(rounded);
            setDraft(String(rounded));
            event.currentTarget.blur();
          }
        }}
      />
    </label>
  );
}

interface RibbonProps {
  editor: Editor | null;
  activeTab: RibbonTab;
  mode: EditorMode;
  settings: ProjectSettings;
  // Effective zoom percentage reported by the editor, and the view setting.
  zoom?: number;
  zoomSetting?: ZoomSetting;
  // Margins of the section that holds the caret; the document-wide setting
  // when the document has no section breaks.
  sectionMargins: ProjectSettings["margins"];
  // Page-number restart of the section that holds the caret; null when the
  // document has no section breaks.
  sectionPageNumbering: { index: number; start: number | null } | null;
  // Where the section that holds the caret starts; the default new page when
  // there is no boundary to set.
  sectionStart: SectionStart;
  tracking: boolean;
  /** True while a PDF build runs; disables the Compile button and shows progress. */
  compiling?: boolean;
  /** Pending tracked changes; enables Accept all and Reject all. */
  pendingRevisionCount: number;
  formattingMarks: boolean;
  editorVersion: number;
  inspectorOpen: boolean;
  gitOpen: boolean;
  onTabChange: (tab: RibbonTab) => void;
  onModeChange: (mode: EditorMode) => void;
  onSettingsChange: (patch: Partial<ProjectSettings>) => void;
  onZoomChange?: (setting: ZoomSetting) => void;
  onInsertImage: () => void;
  onInsertIncludeFile: () => void;
  onInsertMath: (display: boolean) => void;
  onInsertCitation: () => void;
  onInsertFootnote: () => void;
  onInsertEndnote: () => void;
  onInsertCrossReference: () => void;
  onInsertIndexEntry: () => void;
  onInsertDateField: () => void;
  onInsertBookmark: () => void;
  onInsertLink: () => void;
  onInsertInternalLink: () => void;
  onInsertToc: () => void;
  onInsertListOfFigures: () => void;
  onInsertListOfTables: () => void;
  onInsertPageBreak: () => void;
  onInsertBreak: (breakType: BreakType) => void;
  onInsertSectionBreak: () => void;
  onSectionMarginsChange: (margins: ProjectSettings["margins"]) => void;
  onSectionPageNumberStartChange: (start: number | null) => void;
  onSectionStartChange: (start: SectionStart) => void;
  onToggleTracking: () => void;
  onAcceptAllRevisions: () => void;
  onRejectAllRevisions: () => void;
  onToggleFormattingMarks: () => void;
  onAddComment: () => void;
  onOpenGit: () => void;
  onToggleInspector: () => void;
  onCompile: () => void;
  onCompare: () => void;
  onOpenWordCount: () => void;
  onPrint: () => void;
  onExportArxiv: () => void;
  onExportLatex: () => void;
  onExportHtml: () => void;
  onExportMarkdown: () => void;
}

function RibbonGroup({
  label,
  children,
  launcher,
}: {
  label: string;
  children: React.ReactNode;
  // Word's dialog launcher: the small corner arrow that opens the group's dialog.
  launcher?: React.ReactNode;
}) {
  return (
    <div className="ribbon-group">
      <div className="ribbon-group-actions">{children}</div>
      <span>{label}</span>
      {launcher ? <div className="ribbon-group-launcher">{launcher}</div> : null}
    </div>
  );
}

interface RibbonPopoverProps {
  label: string;
  title?: string;
  text?: string;
  icon?: ReactNode;
  trailing?: ReactNode;
  buttonClassName?: string;
  disabled?: boolean;
  panelRole: "menu" | "dialog";
  panelLabel: string;
  panelWidth: number;
  panelClassName?: string;
  children: (close: () => void) => ReactNode;
}

/**
 * A ribbon trigger with its panel portalled to document.body. The two-row
 * ribbon never scrolls, so panels anchor to the viewport at the trigger's
 * rect instead of relying on the ribbon's overflow.
 */
function RibbonPopover({
  label,
  title,
  text,
  icon,
  trailing,
  buttonClassName = "ribbon-command",
  disabled = false,
  panelRole,
  panelLabel,
  panelWidth,
  panelClassName = panelRole === "menu" ? "ribbon-menu" : "ribbon-panel",
  children,
}: RibbonPopoverProps) {
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState({ top: 0, left: 0 });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const close = (returnFocus = true) => {
    setOpen(false);
    if (returnFocus) buttonRef.current?.focus();
  };

  // The panel is portalled, so move focus into it explicitly.
  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    if (!panel) return;
    const first = panel.querySelector<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]',
    );
    if (first) first.focus();
    else panel.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      buttonRef.current?.focus();
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={buttonClassName}
        aria-label={label}
        title={title ?? label}
        aria-haspopup={panelRole}
        aria-expanded={open}
        disabled={disabled}
        onClick={(event) => {
          if (open) {
            setOpen(false);
            return;
          }
          const rect = event.currentTarget.getBoundingClientRect();
          setAnchor({
            top: rect.bottom + 6,
            left: Math.max(8, Math.min(rect.left, window.innerWidth - panelWidth - 8)),
          });
          setOpen(true);
        }}
      >
        {icon}
        {text ? <span>{text}</span> : null}
        {trailing}
      </button>
      {open
        ? createPortal(
            <div
              ref={panelRef}
              className={panelClassName}
              role={panelRole}
              aria-label={panelLabel}
              tabIndex={-1}
              style={{ top: anchor.top, left: anchor.left, width: panelWidth }}
              onKeyDown={(event) => {
                if (event.key !== "Tab") return;
                const focusable = Array.from(
                  event.currentTarget.querySelectorAll<HTMLElement>(
                    'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]',
                  ),
                );
                if (focusable.length === 0) {
                  event.preventDefault();
                  return;
                }
                const first = focusable[0];
                const last = focusable[focusable.length - 1];
                const active = document.activeElement;
                const inside = event.currentTarget.contains(active);
                if (event.shiftKey && (!inside || active === first)) {
                  event.preventDefault();
                  last.focus();
                } else if (!event.shiftKey && (!inside || active === last)) {
                  event.preventDefault();
                  first.focus();
                }
              }}
            >
              {children(() => close())}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

function styleValue(editor: Editor | null): ParagraphStyleKey {
  if (!editor) return "normal";
  for (const level of [1, 2, 3] as const) {
    if (editor.isActive("heading", { level })) return `heading-${level}`;
  }
  // A caption inside a quote keeps its own name; the quote is the wrapper
  // around it, not the style of the line the caret sits on.
  if (editor.isActive("paragraph", { style: "caption" })) return "caption";
  if (editor.isActive("blockquote")) return "quote";
  return "normal";
}

// Modify Style edits a heading definition; elsewhere in the document it opens
// on Heading 1 so the dialog still has a style to show.
function headingStyleAt(editor: Editor | null): EditableParagraphStyle {
  const value = styleValue(editor);
  return value === "heading-1" || value === "heading-2" || value === "heading-3"
    ? value
    : "heading-1";
}

// The gallery sets the style instead of toggling it: choosing Heading 1 while
// already in Heading 1 keeps the heading, and Normal clears whatever the block
// carried. A quote is a wrapper, so leaving another style unwraps it first.
function applyStyle(editor: Editor | null, value: ParagraphStyleKey) {
  if (!editor) return;
  const chain = editor.chain().focus();
  if (editor.isActive("blockquote")) chain.lift("blockquote");
  if (value === "quote") {
    chain.setParagraph().updateAttributes("paragraph", { style: null }).wrapIn("blockquote").run();
    return;
  }
  if (value === "caption") {
    chain.setParagraph().updateAttributes("paragraph", { style: "caption" }).run();
    return;
  }
  if (value !== "normal") {
    chain.setHeading({ level: Number(value.slice(-1)) as 1 | 2 | 3 }).run();
    return;
  }
  chain.setParagraph().updateAttributes("paragraph", { style: null }).run();
}

function activeMarkAttribute(editor: Editor | null, markName: string, attribute: string): string {
  if (!editor) return "";
  const value = editor.getAttributes(markName)?.[attribute];
  return typeof value === "string" ? value : "";
}

function activeTextAlign(editor: Editor | null): string {
  if (!editor) return "";
  for (const align of ["center", "right", "justify"]) {
    if (editor.isActive({ textAlign: align })) return align;
  }
  // Plain paragraphs and headings have no textAlign attribute yet render left,
  // so Align left must read as pressed until another alignment is chosen.
  return editor.isActive("paragraph") || editor.isActive("heading") ? "left" : "";
}

interface ColorPaletteProps {
  label: string;
  noneLabel: string;
  icon: ReactNode;
  colors: TextColorOption[];
  activeColor: string;
  disabled?: boolean;
  onPick: (color: string | null) => void;
}

function ColorPalette({
  label,
  noneLabel,
  icon,
  colors,
  activeColor,
  disabled = false,
  onPick,
}: ColorPaletteProps) {
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState({ top: 0, left: 0 });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<number | null>(null);
  const activeLabel = colors.find((color) => color.key === activeColor)?.label ?? activeColor;

  const swatches = () =>
    Array.from(popoverRef.current?.querySelectorAll<HTMLButtonElement>(".color-swatch") ?? []);

  const focusSwatch = (index: number) => {
    const items = swatches();
    if (items.length === 0) return;
    items[(index + items.length) % items.length].focus();
  };

  const openAt = (trigger: HTMLButtonElement) => {
    const rect = trigger.getBoundingClientRect();
    // Popover is 134px wide (5 columns); keep a small viewport gutter.
    setAnchor({
      top: rect.bottom + 6,
      left: Math.max(8, Math.min(rect.left, window.innerWidth - 142)),
    });
  };

  useEffect(() => {
    if (!open || pendingFocus.current === null) return;
    focusSwatch(pendingFocus.current);
    pendingFocus.current = null;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    // The backdrop covers the whole window, so Escape must close the palette from
    // wherever focus went after tabbing out of it.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <div className="color-menu">
      <button
        ref={triggerRef}
        type="button"
        className={`icon-button color-button ${activeColor ? "active" : ""}`}
        disabled={disabled}
        onClick={(event) => {
          if (!open) openAt(event.currentTarget);
          setOpen((value) => !value);
        }}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          event.preventDefault();
          if (!open) {
            if (triggerRef.current) openAt(triggerRef.current);
            pendingFocus.current = event.key === "ArrowDown" ? 0 : -1;
            setOpen(true);
            return;
          }
          focusSwatch(event.key === "ArrowDown" ? 0 : -1);
        }}
        aria-label={activeLabel ? `${label}: ${activeLabel}` : label}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        {icon}
        <span className="color-bar" style={activeColor ? { background: activeColor } : undefined} />
      </button>
      {open
        ? createPortal(
            <>
              <div className="color-backdrop" onClick={() => setOpen(false)} />
              <div
                ref={popoverRef}
                className="color-popover"
                role="menu"
                aria-label={label}
                style={{ position: "fixed", top: anchor.top, left: anchor.left }}
                onKeyDown={(event) => {
                  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                    event.preventDefault();
                    const index = swatches().indexOf(document.activeElement as HTMLButtonElement);
                    focusSwatch(index + (event.key === "ArrowDown" ? 1 : -1));
                  } else if (event.key === "Home" || event.key === "End") {
                    event.preventDefault();
                    focusSwatch(event.key === "Home" ? 0 : -1);
                  }
                }}
              >
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={!activeColor}
                  className="color-swatch none"
                  onClick={() => {
                    onPick(null);
                    setOpen(false);
                  }}
                >
                  {noneLabel}
                </button>
                {colors.map((color) => (
                  <button
                    key={color.key}
                    type="button"
                    role="menuitemradio"
                    aria-checked={color.key === activeColor}
                    className="color-swatch"
                    style={{ background: color.key }}
                    title={color.label}
                    aria-label={color.label}
                    onClick={() => {
                      onPick(color.key);
                      setOpen(false);
                    }}
                  />
                ))}
              </div>
            </>,
            document.body,
          )
        : null}
    </div>
  );
}

export default function Ribbon({
  editor,
  activeTab,
  mode,
  settings,
  zoom,
  zoomSetting,
  sectionMargins,
  sectionPageNumbering,
  sectionStart,
  tracking,
  compiling = false,
  pendingRevisionCount,
  formattingMarks,
  editorVersion,
  inspectorOpen,
  gitOpen,
  onTabChange,
  onModeChange,
  onSettingsChange,
  onZoomChange,
  onInsertImage,
  onInsertIncludeFile,
  onInsertMath,
  onInsertCitation,
  onInsertFootnote,
  onInsertEndnote,
  onInsertCrossReference,
  onInsertIndexEntry,
  onInsertDateField,
  onInsertBookmark,
  onInsertLink,
  onInsertInternalLink,
  onInsertToc,
  onInsertListOfFigures,
  onInsertListOfTables,
  onInsertPageBreak,
  onInsertBreak,
  onInsertSectionBreak,
  onSectionMarginsChange,
  onSectionPageNumberStartChange,
  onSectionStartChange,
  onToggleTracking,
  onAcceptAllRevisions,
  onRejectAllRevisions,
  onToggleFormattingMarks,
  onAddComment,
  onOpenGit,
  onToggleInspector,
  onCompile,
  onCompare,
  onOpenWordCount,
  onPrint,
  onExportArxiv,
  onExportLatex,
  onExportHtml,
  onExportMarkdown,
}: RibbonProps) {
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [breakType, setBreakType] = useState<BreakType>("page");
  const [paragraphDialogOpen, setParagraphDialogOpen] = useState(false);
  const [pageSetupDialogOpen, setPageSetupDialogOpen] = useState(false);
  const [styleDialogOpen, setStyleDialogOpen] = useState(false);
  const [styleDialogKey, setStyleDialogKey] = useState<EditableParagraphStyle>("heading-1");
  const disabled = !editor;
  const noteTotals = useMemo(() => noteCounts(editor), [editor, editorVersion]);
  const tableText = useMemo(() => tableTextTarget(editor), [editor, editorVersion]);
  // Page furniture is a page-level construct: LaTeX cannot put a \newpage or a
  // \tableofcontents inside a tabular cell, so those commands are unavailable
  // there rather than inserting a block that would vanish from the PDF. A table
  // cannot go in a cell either: a tabular cannot nest, and the export would
  // silently flatten the inner rows into the parent cell's text.
  const inTable = Boolean(editor?.isActive("table"));
  // Section start describes the page a boundary opens, so the first section
  // (with no break before it) has nowhere to start.
  const canChooseSectionStart = Boolean(
    editor &&
      countSectionBreaks(editor.state.doc) > 0 &&
      sectionIndexAt(editor.state.doc, editor.state.selection.from) > 0,
  );
  // A comment needs text to anchor to, so an inline atom alone cannot take one.
  const canComment = Boolean(editor && selectionHasText(editor));
  // Any numbered item can be a cross-reference target: a heading, a figure, a
  // display equation or a table. The label field edits whichever one is
  // selected, so its placeholder names that kind.
  const labelTarget: "heading" | "table" | "image" | "mathBlock" | null = editor?.isActive("heading")
    ? "heading"
    : editor?.isActive("image")
      ? "image"
      : editor?.isActive("mathBlock")
        ? "mathBlock"
        : inTable
          ? "table"
          : null;
  const labelTargetName =
    labelTarget === "table"
      ? "Table"
      : labelTarget === "heading"
        ? "Heading"
        : labelTarget === "image"
          ? "Figure"
          : labelTarget === "mathBlock"
            ? "Equation"
            : null;
  const labelPlaceholder =
    labelTarget === "table"
      ? "tab:results"
      : labelTarget === "image"
        ? "fig:architecture"
        : labelTarget === "mathBlock"
          ? "eq:energy"
          : "sec:intro";
  const activeLabel = labelTarget ? activeMarkAttribute(editor, labelTarget, "label") : "";
  const textAlign = activeTextAlign(editor);
  const activeFont = activeMarkAttribute(editor, "fontFamily", "family");
  const activeSize = activeMarkAttribute(editor, "fontSize", "size");
  const activeTextColor = activeMarkAttribute(editor, "color", "color");
  const activeHighlight = activeMarkAttribute(editor, "highlight", "color");
  const readiness = [
    { label: "Title", ready: Boolean(settings.title.trim()) },
    { label: "Authors", ready: Boolean(settings.author.trim()) },
    { label: "Abstract", ready: Boolean(settings.abstract.trim()) },
    { label: "Category", ready: Boolean(settings.primaryCategory.trim()) },
  ];

  function handleTabKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    const nextIndex = nextTabIndex(event.key, index, TABS.length);
    if (nextIndex === null) return;
    event.preventDefault();
    onTabChange(TABS[nextIndex]);
    tabRefs.current[nextIndex]?.focus();
  }

  return (
    <section className="ribbon" aria-label="Document commands">
      <div className="ribbon-header">
        <nav className="ribbon-tabs" aria-label="Ribbon tabs" role="tablist">
          {TABS.map((tab, index) => {
            const selected = activeTab === tab;
            const tabId = `ribbon-tab-${tab.toLowerCase()}`;
            return (
              <button
                key={tab}
                ref={(element) => { tabRefs.current[index] = element; }}
                id={tabId}
                type="button"
                role="tab"
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                aria-controls="ribbon-tabpanel"
                className={selected ? "active" : ""}
                onClick={() => onTabChange(tab)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
              >
                {tab}
              </button>
            );
          })}
        </nav>
        <button
          type="button"
          className="compile-button ribbon-compile"
          title="Compile PDF"
          onClick={onCompile}
          disabled={compiling}
          aria-busy={compiling || undefined}
        >
          {compiling ? <LoaderCircle className="spin" size={16} /> : <Download size={16} />}
          {compiling ? "Typesetting…" : "Compile"}
        </button>
      </div>

      <TableToolbar editor={editor} />
      <ImageToolbar editor={editor} columns={settings.columns} />
      <ListToolbar editor={editor} />

      <div
        className="ribbon-content"
        key={activeTab}
        role="tabpanel"
        id="ribbon-tabpanel"
        aria-labelledby={`ribbon-tab-${activeTab.toLowerCase()}`}
      >
        {activeTab === "Export" ? (
          <div className="ribbon-row">
            <RibbonGroup label="Print">
              <button
                type="button"
                className="ribbon-command wide"
                title="Print the current PDF with the system print dialog (Ctrl+P)"
                aria-keyshortcuts="Control+P"
                onClick={onPrint}
              >
                <Printer size={17} />
                <span>Print</span>
              </button>
            </RibbonGroup>
            <RibbonGroup label="Export">
              <button type="button" className="ribbon-command wide" title="Export LaTeX source" onClick={onExportLatex}>
                <FileCode2 size={17} />
                <span>LaTeX (.tex)</span>
              </button>
              <button type="button" className="ribbon-command wide" title="Export a standalone web page" onClick={onExportHtml}>
                <FileType2 size={17} />
                <span>HTML (.html)</span>
              </button>
              <button type="button" className="ribbon-command wide" title="Export Markdown for blogs and static sites" onClick={onExportMarkdown}>
                <FileText size={17} />
                <span>Markdown (.md)</span>
              </button>
              <RibbonPopover
                label="Export format details"
                title="What each export preserves"
                icon={<Info size={17} />}
                buttonClassName="icon-button"
                panelRole="dialog"
                panelLabel="Export format details"
                panelWidth={340}
              >
                {() => (
                  <p className="export-note">
                    Headings, paragraphs, styled text, links, lists, quotes, code, tables and images
                    are preserved. Math, citations, notes and cross-references stay as readable text;
                    page breaks and contents are omitted.
                  </p>
                )}
              </RibbonPopover>
            </RibbonGroup>
          </div>
        ) : null}

        {activeTab === "Home" ? (
          <>
            <div className="ribbon-row">
            <RibbonGroup label="Undo">
              <IconButton
                label="Undo (Ctrl+Z)"
                disabled={disabled || !editor?.can().undo()}
                onClick={() => editor?.chain().focus().undo().run()}
              >
                <Undo2 size={19} />
              </IconButton>
              <IconButton
                label="Redo (Ctrl+Y)"
                disabled={disabled || !editor?.can().redo()}
                onClick={() => editor?.chain().focus().redo().run()}
              >
                <Redo2 size={19} />
              </IconButton>
            </RibbonGroup>
            <RibbonGroup label="Font">
              <div className="ribbon-font-actions">
                <div className="ribbon-font-row">
                  <select
                    className="ribbon-select font-select"
                    value={TEXT_FONTS.some((font) => font.key === activeFont) ? activeFont : "default"}
                    disabled={disabled}
                    onChange={(event) => {
                      if (!editor) return;
                      if (event.target.value === "default") {
                        editor.chain().focus().unsetMark("fontFamily").run();
                      } else {
                        editor.chain().focus().setMark("fontFamily", { family: event.target.value }).run();
                      }
                    }}
                    aria-label="Font"
                  >
                    {TEXT_FONTS.map((font) => (
                      <option key={font.key} value={font.key}>{font.label}</option>
                    ))}
                  </select>
                  <select
                    className="ribbon-select size-select"
                    value={TEXT_SIZES.some((size) => size.key === activeSize) ? activeSize : "normal"}
                    disabled={disabled}
                    onChange={(event) => {
                      if (!editor) return;
                      if (event.target.value === "normal") {
                        editor.chain().focus().unsetMark("fontSize").run();
                      } else {
                        editor.chain().focus().setMark("fontSize", { size: event.target.value }).run();
                      }
                    }}
                    aria-label="Font size"
                  >
                    {TEXT_SIZES.map((size) => (
                      <option key={size.key} value={size.key}>{size.label}</option>
                    ))}
                  </select>
                  <ColorPalette
                    label="Text color"
                    noneLabel="No color"
                    icon={<Baseline size={17} />}
                    colors={TEXT_COLORS}
                    activeColor={activeTextColor}
                    disabled={disabled}
                    onPick={(color) => {
                      if (!editor) return;
                      if (!color) editor.chain().focus().unsetMark("color").run();
                      else editor.chain().focus().setMark("color", { color }).run();
                    }}
                  />
                  <ColorPalette
                    label="Highlight"
                    noneLabel="No highlight"
                    icon={<Highlighter size={17} />}
                    colors={HIGHLIGHT_COLORS}
                    activeColor={activeHighlight}
                    disabled={disabled}
                    onPick={(color) => {
                      if (!editor) return;
                      if (!color) editor.chain().focus().unsetMark("highlight").run();
                      else editor.chain().focus().setMark("highlight", { color }).run();
                    }}
                  />
                </div>
                <div className="ribbon-font-row">
                  <IconButton
                    compact
                    label="Small caps"
                    active={editor?.isActive("smallCaps")}
                    disabled={disabled}
                    onClick={() => editor?.chain().focus().toggleMark("smallCaps").run()}
                  >
                    <CaseSensitive size={15} />
                  </IconButton>
                  <IconButton
                    compact
                    label="All caps"
                    active={editor?.isActive("allCaps")}
                    disabled={disabled}
                    onClick={() => editor?.chain().focus().toggleMark("allCaps").run()}
                  >
                    <CaseUpper size={15} />
                  </IconButton>
                  <IconButton
                    compact
                    label="Letter spacing"
                    active={editor?.isActive("letterSpacing")}
                    disabled={disabled}
                    onClick={() => editor?.chain().focus().toggleMark("letterSpacing").run()}
                  >
                    <MoveHorizontal size={15} />
                  </IconButton>
                </div>
              </div>
            </RibbonGroup>
            <RibbonGroup label="Format">
              <IconButton label="Bold (Ctrl+B)" active={editor?.isActive("bold")} disabled={disabled} onClick={() => editor?.chain().focus().toggleBold().run()}>
                <Bold size={18} />
              </IconButton>
              <IconButton label="Italic (Ctrl+I)" active={editor?.isActive("italic")} disabled={disabled} onClick={() => editor?.chain().focus().toggleItalic().run()}>
                <Italic size={18} />
              </IconButton>
              <IconButton label="Underline (Ctrl+U)" active={editor?.isActive("underline")} disabled={disabled} onClick={() => editor?.chain().focus().toggleUnderline().run()}>
                <Underline size={18} />
              </IconButton>
              <IconButton label="Strikethrough" active={editor?.isActive("strike")} disabled={disabled} onClick={() => editor?.chain().focus().toggleStrike().run()}>
                <Strikethrough size={18} />
              </IconButton>
              <IconButton label="Inline code" active={editor?.isActive("code")} disabled={disabled} onClick={() => editor?.chain().focus().toggleCode().run()}>
                <Code2 size={18} />
              </IconButton>
            </RibbonGroup>
            <RibbonGroup label="Styles">
              <select
                className="ribbon-select style-select"
                value={styleValue(editor)}
                disabled={disabled}
                onChange={(event) => applyStyle(editor, event.target.value as ParagraphStyleKey)}
                aria-label="Paragraph style"
              >
                {PARAGRAPH_STYLES.map((style) => (
                  <option key={style.key} value={style.key}>
                    {style.label}
                  </option>
                ))}
              </select>
              <IconButton
                label="Modify style"
                disabled={disabled}
                onClick={() => {
                  setStyleDialogKey(headingStyleAt(editor));
                  setStyleDialogOpen(true);
                }}
              >
                <Pencil size={17} />
              </IconButton>
            </RibbonGroup>
            </div>
            <div className="ribbon-row">
            <RibbonGroup
              label="Paragraph"
              launcher={
                <button
                  type="button"
                  aria-label="Paragraph settings"
                  aria-haspopup="dialog"
                  title="Paragraph settings"
                  disabled={disabled}
                  onClick={() => setParagraphDialogOpen(true)}
                >
                  <ArrowDownRight size={12} />
                </button>
              }
            >
              <IconButton label="Align left" active={textAlign === "left"} disabled={disabled} onClick={() => editor?.chain().focus().setTextAlign("left").run()}>
                <AlignLeft size={18} />
              </IconButton>
              <IconButton label="Align center" active={textAlign === "center"} disabled={disabled} onClick={() => editor?.chain().focus().setTextAlign("center").run()}>
                <AlignCenter size={18} />
              </IconButton>
              <IconButton label="Align right" active={textAlign === "right"} disabled={disabled} onClick={() => editor?.chain().focus().setTextAlign("right").run()}>
                <AlignRight size={18} />
              </IconButton>
              <IconButton label="Justify" active={textAlign === "justify"} disabled={disabled} onClick={() => editor?.chain().focus().setTextAlign("justify").run()}>
                <AlignJustify size={18} />
              </IconButton>
              <IconButton label="Bulleted list" active={editor ? isListActive(editor, "bulletList") : false} disabled={disabled} onClick={() => editor && toggleList(editor, "bulletList")}>
                <List size={18} />
              </IconButton>
              <IconButton label="Numbered list" active={editor ? isListActive(editor, "orderedList") : false} disabled={disabled} onClick={() => editor && toggleList(editor, "orderedList")}>
                <ListOrdered size={18} />
              </IconButton>
              <ListFormatControl editor={editor} editorVersion={editorVersion} />
              <IconButton label="Increase indent (Ctrl+])" aria-keyshortcuts="Control+]" disabled={disabled || editor?.isActive("table") || editor?.isActive("codeBlock")} onClick={() => editor && changeIndent(editor, false)}>
                <IndentIncrease size={18} />
              </IconButton>
              <IconButton label="Decrease indent (Ctrl+[)" aria-keyshortcuts="Control+[" disabled={disabled || editor?.isActive("table") || editor?.isActive("codeBlock")} onClick={() => editor && changeIndent(editor, true)}>
                <IndentDecrease size={18} />
              </IconButton>
              <IconButton label="Block quote" active={editor?.isActive("blockquote")} disabled={disabled} onClick={() => editor?.chain().focus().toggleBlockquote().run()}>
                <Quote size={18} />
              </IconButton>
              <IconButton label="Show formatting marks" active={formattingMarks} disabled={disabled} onClick={onToggleFormattingMarks}>
                <Pilcrow size={18} />
              </IconButton>
                      <ParagraphSpacingControl editor={editor} editorVersion={editorVersion} />
        </RibbonGroup>
            <RibbonGroup label="Tabs">
              <TabStopsControl editor={editor} disabled={disabled} />
            </RibbonGroup>
            <RibbonGroup label="Links">
              <button type="button" className="ribbon-command wide" disabled={disabled} onClick={() => onInsertLink()}>
                <Link2 size={17} />
                <span>Add link</span>
              </button>
            </RibbonGroup>
            </div>
          </>
        ) : null}

        {activeTab === "Insert" ? (
          <>
            <div className="ribbon-row">
              <RibbonGroup label="Table">
                <button type="button" className="ribbon-command wide" disabled={disabled || inTable} onClick={() => editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}>
                  <Table2 size={18} />
                  <span>Insert table</span>
                </button>
                <IconButton label="Delete table" disabled={!editor?.isActive("table")} onClick={() => editor?.chain().focus().deleteTable().run()}>
                  <Trash2 size={18} />
                </IconButton>
                <RibbonPopover
                  label="Convert"
                  title="Convert between a table and text"
                  text="Convert"
                  icon={<ArrowRightLeft size={18} />}
                  trailing={<ChevronDown size={14} />}
                  disabled={disabled}
                  panelRole="menu"
                  panelLabel="Table conversion"
                  panelWidth={200}
                >
                  {(close) => (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        disabled={disabled || !tableText.table}
                        title="Convert the table at the cursor to tab-separated paragraphs"
                        onClick={() => {
                          close();
                          if (editor) convertTableToTextInEditor(editor);
                        }}
                      >
                        Table to text
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        disabled={disabled || !tableText.text}
                        title="Convert tab-separated paragraphs to a table"
                        onClick={() => {
                          close();
                          if (editor) convertTextToTableInEditor(editor);
                        }}
                      >
                        Text to table
                      </button>
                    </>
                  )}
                </RibbonPopover>
              </RibbonGroup>
              <RibbonGroup label="Illustrations">
                <button type="button" className="ribbon-command wide" disabled={disabled} onClick={onInsertImage}>
                  <Image size={18} />
                  <span>Image</span>
                </button>
              </RibbonGroup>
              <RibbonGroup label="Mathematics">
                <button type="button" className="ribbon-command wide" disabled={disabled} onClick={() => onInsertMath(false)}>
                  <Sigma size={18} />
                  <span>Inline equation</span>
                </button>
                <button type="button" className="ribbon-command wide" disabled={disabled} onClick={() => onInsertMath(true)}>
                  <Braces size={18} />
                  <span>Equation block</span>
                </button>
              </RibbonGroup>
              <RibbonGroup label="Symbols">
                <SymbolPalette editor={editor} disabled={disabled} />
              </RibbonGroup>
              <RibbonGroup label="Text">
                <button type="button" className="ribbon-command wide" disabled={disabled} onClick={onInsertDateField}>
                  <Calendar size={18} />
                  <span>Date &amp; time</span>
                </button>
                <IconButton label="Insert text from file" disabled={disabled || inTable} onClick={onInsertIncludeFile}>
                  <FileText size={18} />
                </IconButton>
                <DropCapControl editor={editor} inTable={inTable} />
              </RibbonGroup>
            </div>
            <div className="ribbon-row">
              <RibbonGroup label="References">
                <button type="button" className="ribbon-command wide" disabled={disabled} onClick={onInsertCitation}>
                  <BookMarked size={18} />
                  <span>Citation</span>
                </button>
                <button type="button" className="ribbon-command wide" disabled={disabled} onClick={onInsertFootnote}>
                  <Paperclip size={18} />
                  <span>Footnote</span>
                </button>
                <button type="button" className="ribbon-command wide" disabled={disabled} onClick={onInsertEndnote}>
                  <NotebookText size={18} />
                  <span>Endnote</span>
                </button>
                <RibbonPopover
                  label="Convert notes"
                  title="Convert between footnotes and endnotes"
                  icon={<ArrowRightLeft size={18} />}
                  buttonClassName="icon-button"
                  disabled={disabled}
                  panelRole="menu"
                  panelLabel="Note conversions"
                  panelWidth={210}
                >
                  {(close) => (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        disabled={disabled || noteTotals.footnote === 0}
                        title="Convert every footnote to an endnote"
                        onClick={() => {
                          close();
                          if (editor) convertNotesInEditor(editor, "endnote");
                        }}
                      >
                        Footnotes to endnotes
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        disabled={disabled || noteTotals.endnote === 0}
                        title="Convert every endnote to a footnote"
                        onClick={() => {
                          close();
                          if (editor) convertNotesInEditor(editor, "footnote");
                        }}
                      >
                        Endnotes to footnotes
                      </button>
                    </>
                  )}
                </RibbonPopover>
              </RibbonGroup>
              <RibbonGroup label="Links">
                <button type="button" className="ribbon-command wide" disabled={disabled} onClick={onInsertBookmark}>
                  <Bookmark size={18} />
                  <span>Bookmark</span>
                </button>
                <button type="button" className="ribbon-command wide" disabled={disabled} onClick={onInsertInternalLink}>
                  <Link2 size={18} />
                  <span>Internal link</span>
                </button>
              </RibbonGroup>
              <RibbonGroup label="Pages">
                <button type="button" className="ribbon-command wide" disabled={disabled || inTable} onClick={onInsertPageBreak}>
                  <SquareSplitHorizontal size={18} />
                  <span>Page break</span>
                </button>
                <button type="button" className="ribbon-command wide" disabled={disabled || inTable} onClick={onInsertToc}>
                  <ListTree size={18} />
                  <span>Contents</span>
                </button>
              </RibbonGroup>
              <RibbonGroup
                label="Page number"
                launcher={
                  sectionPageNumbering ? (
                    <RibbonPopover
                      label="Section page numbering"
                      title="Page numbering in this section"
                      icon={<ArrowDownRight size={12} />}
                      buttonClassName=""
                      panelRole="dialog"
                      panelLabel="Section page numbering"
                      panelWidth={240}
                    >
                      {() => (
                        <>
                          <label className="ribbon-field">
                            Section
                            <select
                              aria-label="Page numbering in this section"
                              title="Continue numbering from the previous section, or restart at a number here."
                              disabled={disabled || sectionPageNumbering.index === 0}
                              value={sectionPageNumbering.start === null ? "continue" : "restart"}
                              onChange={(event) =>
                                onSectionPageNumberStartChange(
                                  event.target.value === "restart" ? (sectionPageNumbering.start ?? 1) : null,
                                )
                              }
                            >
                              <option value="continue">
                                {sectionPageNumbering.index === 0 ? "Starts document" : "Continue"}
                              </option>
                              <option value="restart">Restart at</option>
                            </select>
                          </label>
                          <label className="ribbon-field">
                            At
                            <input
                              type="number"
                              className="ribbon-select size-select"
                              aria-label="Section page number start"
                              title="The page number the current section restarts at."
                              min={1}
                              max={9999}
                              step={1}
                              disabled={
                                disabled ||
                                sectionPageNumbering.index === 0 ||
                                sectionPageNumbering.start === null
                              }
                              value={sectionPageNumbering.start ?? 1}
                              onChange={(event) =>
                                onSectionPageNumberStartChange(
                                  Math.max(1, Math.min(9999, Number(event.target.value) || 1)),
                                )
                              }
                            />
                          </label>
                        </>
                      )}
                    </RibbonPopover>
                  ) : undefined
                }
              >
                <label className="ribbon-field">
                  Format
                  <select
                    aria-label="Page number format"
                    value={settings.pageNumberFormat ?? "arabic"}
                    onChange={(event) => onSettingsChange({ pageNumberFormat: event.target.value as ProjectSettings["pageNumberFormat"] })}
                  >
                    <option value="arabic">1, 2, 3</option>
                    <option value="roman">i, ii, iii</option>
                  </select>
                </label>
                <label className="ribbon-field">
                  Start at
                  <input
                    type="number"
                    className="ribbon-select size-select"
                    aria-label="Page number start"
                    min={1}
                    max={9999}
                    step={1}
                    value={settings.pageNumberStart ?? 1}
                    onChange={(event) => onSettingsChange({ pageNumberStart: Math.max(1, Math.min(9999, Number(event.target.value) || 1)) })}
                  />
                </label>
                <IconButton
                  label="Show page numbers as X of Y"
                  active={settings.pageNumberXOfY ?? false}
                  onClick={() => onSettingsChange({ pageNumberXOfY: !(settings.pageNumberXOfY ?? false) })}
                >
                  <Hash size={18} />
                </IconButton>
              </RibbonGroup>
            </div>
          </>
        ) : null}

        {activeTab === "Layout" ? (
          <>
            <div className="ribbon-row">
              <RibbonGroup
                label="Page setup"
                launcher={
                  <button
                    type="button"
                    aria-label="Page setup settings"
                    aria-haspopup="dialog"
                    title="Page setup settings"
                    onClick={() => setPageSetupDialogOpen(true)}
                  >
                    <ArrowDownRight size={12} />
                  </button>
                }
              >
                <label className="ribbon-field">Size<select aria-label="Paper size" value={settings.paperSize} onChange={(event) => onSettingsChange({ paperSize: event.target.value as ProjectSettings["paperSize"] })}><option value="a4paper">A4</option><option value="letterpaper">Letter</option></select></label>
                <label className="ribbon-field">Margins<select aria-label="Margins" value={sectionMargins} onChange={(event) => onSectionMarginsChange(event.target.value as ProjectSettings["margins"])}><option value="normal">Normal</option><option value="narrow">Narrow</option><option value="wide">Wide</option></select></label>
                <label className="ribbon-field">Text size<select aria-label="Text size" value={settings.fontSize} onChange={(event) => onSettingsChange({ fontSize: event.target.value as ProjectSettings["fontSize"] })}><option value="10pt">10 pt</option><option value="11pt">11 pt</option><option value="12pt">12 pt</option></select></label>
              </RibbonGroup>
              <RibbonGroup label="Columns">
                <label className="ribbon-field">Columns<select aria-label="Columns" value={settings.columns} onChange={(event) => onSettingsChange({ columns: event.target.value as ProjectSettings["columns"] })}><option value="one">One</option><option value="two">Two</option></select></label>
                <IconButton
                  label="Column separator rule"
                  active={settings.columnRule ?? false}
                  disabled={settings.columns !== "two"}
                  onClick={() => onSettingsChange({ columnRule: !(settings.columnRule ?? false) })}
                >
                  <SeparatorVertical size={18} />
                </IconButton>
                <label className="ribbon-field">
                  Width
                  <input
                    type="number"
                    className="ribbon-select size-select"
                    aria-label="Column rule width"
                    title="Width of the vertical rule between columns, in points."
                    min={0.1}
                    max={10}
                    step={0.1}
                    disabled={settings.columns !== "two" || !(settings.columnRule ?? false)}
                    value={settings.columnRuleWidth ?? 0.5}
                    onChange={(event) =>
                      onSettingsChange({
                        columnRuleWidth: Math.max(0.1, Math.min(10, Number(event.target.value) || 0.5)),
                      })
                    }
                  />
                </label>
                <label className="ribbon-field">
                  Gap
                  <input
                    type="number"
                    className="ribbon-select size-select"
                    aria-label="Column gap"
                    title="Distance between columns in points; LaTeX's default is 10 pt."
                    min={0}
                    max={200}
                    step={0.5}
                    disabled={settings.columns !== "two"}
                    value={settings.columnGap ?? 10}
                    onChange={(event) =>
                      onSettingsChange({
                        columnGap: Math.max(0, Math.min(200, Number(event.target.value) || 0)),
                      })
                    }
                  />
                </label>
              </RibbonGroup>
              <RibbonGroup label="Text flow">
                <label className="ribbon-field">
                  Language
                  <select
                    aria-label="Document language"
                    title="Sets the document's babel language and hyphenation patterns; English is the class default."
                    value={settings.language ?? "english"}
                    onChange={(event) => onSettingsChange({ language: event.target.value as ProjectSettings["language"] })}
                  >
                    {LANGUAGE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                </label>
                <label className="ribbon-field">
                  Hyphenate
                  <select
                    aria-label="Hyphenation"
                    title="Automatic lets TeX break long words; None forbids hyphenation."
                    value={settings.hyphenation ?? "auto"}
                    onChange={(event) => onSettingsChange({ hyphenation: event.target.value as ProjectSettings["hyphenation"] })}
                  >
                    <option value="auto">Automatic</option>
                    <option value="none">None</option>
                  </select>
                </label>
                <label className="ribbon-field">
                  Justify
                  <select
                    aria-label="Justification"
                    title="Justified stretches lines to the margin; Ragged right leaves the right edge uneven."
                    value={settings.justification ?? "justify"}
                    onChange={(event) => onSettingsChange({ justification: event.target.value as ProjectSettings["justification"] })}
                  >
                    <option value="justify">Justified</option>
                    <option value="left">Ragged right</option>
                  </select>
                </label>
              </RibbonGroup>
            </div>
            <div className="ribbon-row">
              <RibbonGroup label="Background">
                <label className="ribbon-field">
                  Colour
                  <select
                    aria-label="Page colour"
                    title="Tint every page with a design token; White leaves the paper uncoloured."
                    value={settings.pageColor ?? "default"}
                    onChange={(event) =>
                      onSettingsChange({ pageColor: event.target.value as ProjectSettings["pageColor"] })
                    }
                  >
                    {PAGE_COLOR_OPTIONS.map((option) => (
                      <option key={option.key} value={option.key}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              </RibbonGroup>
              <RibbonGroup label="Breaks &amp; sections">
                <label className="ribbon-field">
                  Type
                  <select
                    aria-label="Break type"
                    title="A column break starts the next column; in a one-column document it starts a new page."
                    value={breakType}
                    disabled={disabled}
                    onChange={(event) => setBreakType(event.target.value as BreakType)}
                  >
                    <option value="page">Page</option>
                    <option value="column">Column</option>
                    <option value="continuous">Continuous</option>
                  </select>
                </label>
                <button
                  type="button"
                  className="ribbon-command wide"
                  disabled={disabled || inTable}
                  onClick={() => onInsertBreak(breakType)}
                >
                  <Columns2 size={18} />
                  <span>Insert break</span>
                </button>
                <label className="ribbon-field">
                  Start
                  <select
                    aria-label="Section start"
                    title="Where the section after a break begins: a new page, continuously, or on an odd or even page."
                    value={sectionStart}
                    disabled={disabled || inTable || !canChooseSectionStart}
                    onChange={(event) => onSectionStartChange(event.target.value as SectionStart)}
                  >
                    <option value="nextPage">New page</option>
                    <option value="continuous">Continuous</option>
                    <option value="odd">Odd page</option>
                    <option value="even">Even page</option>
                  </select>
                </label>
                <button type="button" className="ribbon-command wide" disabled={disabled || inTable} onClick={onInsertSectionBreak}>
                  <SeparatorHorizontal size={18} />
                  <span>Section break</span>
                </button>
              </RibbonGroup>
              <RibbonGroup label="Document">
                <label className="ribbon-field">Type<select aria-label="Document class" value={settings.documentClass} onChange={(event) => onSettingsChange({ documentClass: event.target.value as ProjectSettings["documentClass"] })}><option value="article">Article</option><option value="report">Report</option><option value="book">Book</option></select></label>
                <IconButton label="Toggle line numbers" active={settings.lineNumbers} onClick={() => onSettingsChange({ lineNumbers: !settings.lineNumbers })}>
                  <ListOrdered size={18} />
                </IconButton>
                <label className="ribbon-field">
                  Numbering
                  <select
                    aria-label="Line number restart"
                    title="Continuous numbers run through the document; restart each section goes back to 1 at every section."
                    value={settings.lineNumberRestart ?? "continuous"}
                    disabled={!settings.lineNumbers}
                    onChange={(event) => onSettingsChange({ lineNumberRestart: event.target.value as ProjectSettings["lineNumberRestart"] })}
                  >
                    <option value="continuous">Continuous</option>
                    <option value="eachSection">Restart each section</option>
                  </select>
                </label>
                <IconButton label="Document properties" active={inspectorOpen} onClick={onToggleInspector}>
                  <PanelRight size={18} />
                </IconButton>
              </RibbonGroup>
            </div>
          </>
        ) : null}

        {activeTab === "References" ? (
          <>
            <div className="ribbon-row">
              <RibbonGroup label="Citations">
                <button type="button" className="ribbon-command wide" disabled={disabled} onClick={onInsertCitation}>
                  <BookMarked size={18} />
                  <span>Insert citation</span>
                </button>
                <button type="button" className="ribbon-command wide" disabled={disabled} onClick={onInsertCrossReference}>
                  <Link2 size={18} />
                  <span>Cross-reference</span>
                </button>
                <label className="ribbon-field">
                  Style
                  <select
                    aria-label="Citation style"
                    title="How in-text citations and the reference list are set."
                    value={settings.citationStyle ?? "numeric"}
                    disabled={disabled}
                    onChange={(event) =>
                      onSettingsChange({ citationStyle: event.target.value as ProjectSettings["citationStyle"] })
                    }
                  >
                    <option value="numeric">Numeric [1]</option>
                    <option value="apa">APA (Author, 2020)</option>
                    <option value="harvard">Harvard (Author 2020)</option>
                    <option value="ieee">IEEE [1]</option>
                    <option value="mla">MLA (Author)</option>
                    <option value="chicago">Chicago (Author–Date)</option>
                  </select>
                </label>
              </RibbonGroup>
              <RibbonGroup label="Footnotes">
                <label className="ribbon-field">
                  Format
                  <select
                    className="ribbon-select"
                    aria-label="Footnote number format"
                    title="How footnote markers print: 1, a, A, i or I."
                    value={settings.footnoteNumberFormat ?? "arabic"}
                    disabled={disabled}
                    onChange={(event) =>
                      onSettingsChange({
                        footnoteNumberFormat: event.target
                          .value as ProjectSettings["footnoteNumberFormat"],
                      })
                    }
                  >
                    <option value="arabic">1, 2, 3</option>
                    <option value="lower-alpha">a, b, c</option>
                    <option value="upper-alpha">A, B, C</option>
                    <option value="lower-roman">i, ii, iii</option>
                    <option value="upper-roman">I, II, III</option>
                  </select>
                </label>
                <label className="ribbon-field">
                  Restart
                  <select
                    className="ribbon-select"
                    aria-label="Footnote number restart"
                    title="Continuous numbers run through the document; restart each page goes back to 1 on every page."
                    value={settings.footnoteNumberRestart ?? "continuous"}
                    disabled={disabled}
                    onChange={(event) =>
                      onSettingsChange({
                        footnoteNumberRestart: event.target
                          .value as ProjectSettings["footnoteNumberRestart"],
                      })
                    }
                  >
                    <option value="continuous">Continuous</option>
                    <option value="eachPage">Restart each page</option>
                  </select>
                </label>
              </RibbonGroup>
              <RibbonGroup label="Labels">
                <label className="ribbon-field">
                  Label
                  <input
                    className="ribbon-select label-select"
                    aria-label={labelTargetName ? `${labelTargetName} label` : "Label"}
                    title="A label is the target a cross-reference points at."
                    value={activeLabel}
                    placeholder={labelTarget ? labelPlaceholder : "Select a heading, table, figure or equation"}
                    disabled={disabled || !labelTarget}
                    onChange={(event) => {
                      if (!labelTarget) return;
                      editor?.commands.updateAttributes(labelTarget, { label: event.target.value });
                    }}
                  />
                </label>
              </RibbonGroup>
              <RibbonGroup label="Index">
                <button
                  type="button"
                  className="ribbon-command wide"
                  disabled={disabled}
                  title="Mark the term at the caret for the index printed at the end of the document."
                  onClick={onInsertIndexEntry}
                >
                  <Hash size={18} />
                  <span>Mark entry</span>
                </button>
              </RibbonGroup>
            </div>
            <div className="ribbon-row">
              <RibbonGroup label="Captions">
                <RibbonPopover
                  label="Caption settings"
                  title="Caption position and numbering"
                  text="Caption settings"
                  icon={<SlidersHorizontal size={17} />}
                  panelRole="dialog"
                  panelLabel="Caption settings"
                  panelWidth={300}
                >
                  {() => (
                    <>
                      <strong>Position</strong>
                      <div className="ribbon-panel-row">
                        <label className="ribbon-field">
                          Figure
                          <select
                            className="ribbon-select"
                            aria-label="Figure caption position"
                            title="Where the figure caption prints relative to the picture."
                            value={settings.figureCaptionPosition ?? "bottom"}
                            disabled={disabled}
                            onChange={(event) =>
                              onSettingsChange({ figureCaptionPosition: event.target.value as CaptionPosition })
                            }
                          >
                            <option value="top">Above</option>
                            <option value="bottom">Below</option>
                          </select>
                        </label>
                        <label className="ribbon-field">
                          Table
                          <select
                            className="ribbon-select"
                            aria-label="Table caption position"
                            title="Where the table caption prints relative to the rows."
                            value={settings.tableCaptionPosition ?? "top"}
                            disabled={disabled}
                            onChange={(event) =>
                              onSettingsChange({ tableCaptionPosition: event.target.value as CaptionPosition })
                            }
                          >
                            <option value="top">Above</option>
                            <option value="bottom">Below</option>
                          </select>
                        </label>
                      </div>
                      <strong>Numbering</strong>
                      <div className="ribbon-panel-row">
                        <label className="ribbon-field">
                          Figure format
                          <select
                            className="ribbon-select"
                            aria-label="Figure caption number format"
                            title="How figure captions are numbered."
                            value={settings.figureNumberFormat ?? "arabic"}
                            disabled={disabled}
                            onChange={(event) =>
                              onSettingsChange({
                                figureNumberFormat: event.target
                                  .value as ProjectSettings["figureNumberFormat"],
                              })
                            }
                          >
                            <option value="arabic">1, 2, 3</option>
                            <option value="lower-roman">i, ii, iii</option>
                            <option value="upper-roman">I, II, III</option>
                            <option value="lower-alpha">a, b, c</option>
                            <option value="upper-alpha">A, B, C</option>
                          </select>
                        </label>
                        <label className="ribbon-field">
                          Figure start
                          <input
                            type="number"
                            className="ribbon-select"
                            aria-label="Figure caption number start"
                            title="The number the first figure prints."
                            min={1}
                            max={9999}
                            step={1}
                            value={settings.figureNumberStart ?? 1}
                            disabled={disabled}
                            onChange={(event) =>
                              onSettingsChange({
                                figureNumberStart: Math.max(
                                  1,
                                  Math.min(9999, Number(event.target.value) || 1),
                                ),
                              })
                            }
                          />
                        </label>
                      </div>
                      <div className="ribbon-panel-row">
                        <label className="ribbon-field">
                          Table format
                          <select
                            className="ribbon-select"
                            aria-label="Table caption number format"
                            title="How table captions are numbered."
                            value={settings.tableNumberFormat ?? "arabic"}
                            disabled={disabled}
                            onChange={(event) =>
                              onSettingsChange({
                                tableNumberFormat: event.target
                                  .value as ProjectSettings["tableNumberFormat"],
                              })
                            }
                          >
                            <option value="arabic">1, 2, 3</option>
                            <option value="lower-roman">i, ii, iii</option>
                            <option value="upper-roman">I, II, III</option>
                            <option value="lower-alpha">a, b, c</option>
                            <option value="upper-alpha">A, B, C</option>
                          </select>
                        </label>
                        <label className="ribbon-field">
                          Table start
                          <input
                            type="number"
                            className="ribbon-select"
                            aria-label="Table caption number start"
                            title="The number the first table prints."
                            min={1}
                            max={9999}
                            step={1}
                            value={settings.tableNumberStart ?? 1}
                            disabled={disabled}
                            onChange={(event) =>
                              onSettingsChange({
                                tableNumberStart: Math.max(
                                  1,
                                  Math.min(9999, Number(event.target.value) || 1),
                                ),
                              })
                            }
                          />
                        </label>
                      </div>
                    </>
                  )}
                </RibbonPopover>
              </RibbonGroup>
              <RibbonGroup
                label="Contents"
                launcher={
                  <RibbonPopover
                    label="Table of contents settings"
                    title="Table of contents depth and title"
                    icon={<ArrowDownRight size={12} />}
                    buttonClassName=""
                    panelRole="dialog"
                    panelLabel="Table of contents settings"
                    panelWidth={240}
                  >
                    {() => (
                      <>
                        <label className="ribbon-field">
                          Levels
                          <select
                            className="ribbon-select"
                            aria-label="Contents depth"
                            title="How many heading levels the table of contents lists."
                            value={settings.tocDepth ?? defaultTocDepth(settings.documentClass)}
                            disabled={disabled}
                            onChange={(event) =>
                              onSettingsChange({ tocDepth: Number(event.target.value) as 1 | 2 | 3 })
                            }
                          >
                            <option value={1}>1</option>
                            <option value={2}>2</option>
                            <option value={3}>3</option>
                          </select>
                        </label>
                        <label className="ribbon-field">
                          Title
                          <input
                            className="ribbon-select label-select"
                            aria-label="Contents title"
                            title="The heading printed above the table of contents."
                            value={settings.tocTitle ?? ""}
                            placeholder="Contents"
                            disabled={disabled}
                            onChange={(event) => onSettingsChange({ tocTitle: event.target.value })}
                          />
                        </label>
                      </>
                    )}
                  </RibbonPopover>
                }
              >
                <RibbonPopover
                  label="Table of contents"
                  title="Insert a table of contents, list of figures or list of tables"
                  text="Table of contents"
                  icon={<ListTree size={18} />}
                  trailing={<ChevronDown size={14} />}
                  panelRole="menu"
                  panelLabel="Table of contents"
                  panelWidth={210}
                >
                  {(close) => (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        disabled={disabled || inTable}
                        onClick={() => {
                          close();
                          onInsertToc();
                        }}
                      >
                        Table of contents
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        disabled={disabled || inTable}
                        title="A list of the captioned figures, printed after the table of contents."
                        onClick={() => {
                          close();
                          onInsertListOfFigures();
                        }}
                      >
                        Table of figures
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        disabled={disabled || inTable}
                        title="A list of the captioned tables, printed after the table of contents."
                        onClick={() => {
                          close();
                          onInsertListOfTables();
                        }}
                      >
                        Table of tables
                      </button>
                    </>
                  )}
                </RibbonPopover>
              </RibbonGroup>
            </div>
          </>
        ) : null}

        {activeTab === "Review" ? (
          <div className="ribbon-row">
            <RibbonGroup label="Proofing">
              <button
                type="button"
                className="ribbon-command wide"
                title="Count words, characters, pages and reading time for the document."
                aria-haspopup="dialog"
                onClick={onOpenWordCount}
              >
                <FileText size={18} />
                <span>Word count</span>
              </button>
            </RibbonGroup>
            <RibbonGroup label="Comments">
              <button type="button" className="ribbon-command wide" disabled={disabled || !canComment} onClick={onAddComment}>
                <MessageSquareText size={18} />
                <span>New comment</span>
              </button>
            </RibbonGroup>
            <RibbonGroup label="Tracking">
              <button
                type="button"
                className={`ribbon-command wide ${tracking ? "active" : ""}`}
                aria-pressed={tracking}
                onMouseDown={(event) => event.preventDefault()}
                onClick={onToggleTracking}
              >
                <ChevronDown size={17} />
                <span>{tracking ? "Tracking on" : "Track changes"}</span>
              </button>
              <button
                type="button"
                className="ribbon-command wide"
                disabled={disabled || pendingRevisionCount === 0}
                title="Accept every pending tracked change and keep the current text."
                onClick={onAcceptAllRevisions}
              >
                <CheckCheck size={17} />
                <span>Accept all</span>
              </button>
              <button
                type="button"
                className="ribbon-command wide"
                disabled={disabled || pendingRevisionCount === 0}
                title="Reject every pending tracked change and restore the pre-edit text."
                onClick={onRejectAllRevisions}
              >
                <XCircle size={17} />
                <span>Reject all</span>
              </button>
            </RibbonGroup>
            <RibbonGroup label="Spelling">
              <button
                type="button"
                className={`ribbon-command wide ${settings.spellcheck ? "active" : ""}`}
                aria-pressed={settings.spellcheck}
                onClick={() => onSettingsChange({ spellcheck: !settings.spellcheck })}
              >
                <SpellCheck size={17} />
                <span>{settings.spellcheck ? "Spelling on" : "Spelling off"}</span>
              </button>
            </RibbonGroup>
            <RibbonGroup label="Compare">
              <button
                type="button"
                className="ribbon-command wide"
                title="Compare the saved document with a baseline LaTeX file"
                onClick={onCompare}
              >
                <FileDiff size={18} />
                <span>Compare</span>
              </button>
            </RibbonGroup>
          </div>
        ) : null}

        {activeTab === "Paper" ? (
          <div className="ribbon-row">
            <RibbonGroup label="arXiv submission">
              <button type="button" className="ribbon-command wide" onClick={onExportArxiv}>
                <FileArchive size={18} />
                <span>Create arXiv ZIP</span>
              </button>
            </RibbonGroup>
            <RibbonGroup label="Paper">
              <button type="button" className="ribbon-command wide" onClick={onToggleInspector}>
                <FileText size={18} />
                <span>Paper properties</span>
              </button>
              <button type="button" className="ribbon-command wide" onClick={onExportArxiv}>
                <FileCheck2 size={18} />
                <span>Submission check</span>
              </button>
            </RibbonGroup>
            <RibbonGroup label="Required metadata">
              <div className="paper-readiness">
                {readiness.map((item) => (
                  <span key={item.label} className={item.ready ? "ready" : "missing"}>
                    <FileCheck2 size={13} />
                    {item.label}
                  </span>
                ))}
              </div>
            </RibbonGroup>
          </div>
        ) : null}

        {activeTab === "View" ? (
          <div className="ribbon-row">
            <RibbonGroup label="Editor mode">
              <button type="button" className={`ribbon-command wide ${mode === "visual" ? "active" : ""}`} aria-pressed={mode === "visual"} aria-keyshortcuts="Control+Alt+1" title="Visual (Ctrl+Alt+1)" onClick={() => onModeChange("visual")}>
                <Monitor size={18} />
                <span>Visual</span>
              </button>
              <button type="button" className={`ribbon-command wide ${mode === "source" ? "active" : ""}`} aria-pressed={mode === "source"} aria-keyshortcuts="Control+Alt+2" title="LaTeX (Ctrl+Alt+2)" onClick={() => onModeChange("source")}>
                <Code2 size={18} />
                <span>LaTeX</span>
              </button>
              <button type="button" className={`ribbon-command wide ${mode === "split" ? "active" : ""}`} aria-pressed={mode === "split"} aria-keyshortcuts="Control+Alt+3" title="Split (Ctrl+Alt+3)" onClick={() => onModeChange("split")}>
                <Columns2 size={18} />
                <span>Split</span>
              </button>
            </RibbonGroup>
            <RibbonGroup label="Panels">
              <IconButton label="Document properties" active={inspectorOpen} onClick={onToggleInspector}>
                <PanelRight size={18} />
              </IconButton>
              <IconButton label="Git history" active={gitOpen} onClick={onOpenGit}>
                <GitBranch size={18} />
              </IconButton>
            </RibbonGroup>
            <RibbonGroup label="Zoom">
              <button
                type="button"
                className={`ribbon-command ${zoomSetting?.mode === "pageWidth" ? "active" : ""}`}
                aria-pressed={zoomSetting?.mode === "pageWidth"}
                title="Fit page width to the pane"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() =>
                  onZoomChange?.({ mode: "pageWidth", percent: zoomSetting?.percent ?? 100 })
                }
              >
                Page width
              </button>
              <button
                type="button"
                className={`ribbon-command ${zoomSetting?.mode === "wholePage" ? "active" : ""}`}
                aria-pressed={zoomSetting?.mode === "wholePage"}
                title="Fit a whole page in the pane"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() =>
                  onZoomChange?.({ mode: "wholePage", percent: zoomSetting?.percent ?? 100 })
                }
              >
                Whole page
              </button>
              <button
                type="button"
                className={`ribbon-command ${zoomSetting?.mode === "custom" && zoomSetting.percent === 100 ? "active" : ""}`}
                aria-pressed={zoomSetting?.mode === "custom" && zoomSetting.percent === 100}
                title="Actual size (Ctrl+0)"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onZoomChange?.({ mode: "custom", percent: 100 })}
              >
                100%
              </button>
              <ZoomCustomInput
                percent={zoom ?? zoomSetting?.percent ?? 100}
                onZoomChange={onZoomChange}
              />
            </RibbonGroup>
            <RibbonGroup label="Show">
              <IconButton label="Show formatting marks" active={formattingMarks} disabled={disabled} onClick={onToggleFormattingMarks}>
                <Pilcrow size={18} />
              </IconButton>
            </RibbonGroup>
          </div>
        ) : null}

        {activeTab === "Git" ? (
          <div className="ribbon-row">
            <RibbonGroup label="Git">
              <button type="button" className="ribbon-command wide" onClick={onOpenGit}>
                <GitCommitHorizontal size={18} />
                <span>Changes and commit</span>
              </button>
              <button type="button" className="ribbon-command wide" onClick={onOpenGit}>
                <GitBranch size={18} />
                <span>Branches</span>
              </button>
            </RibbonGroup>
            <RibbonGroup label="Remote">
              <button type="button" className="ribbon-command wide" onClick={onOpenGit}>
                <Download size={18} />
                <span>Pull</span>
              </button>
              <button type="button" className="ribbon-command wide" onClick={onOpenGit}>
                <Upload size={18} />
                <span>Push</span>
              </button>
            </RibbonGroup>
          </div>
        ) : null}
      </div>
      <ParagraphDialog
        open={paragraphDialogOpen}
        editor={editor}
        onClose={() => setParagraphDialogOpen(false)}
      />
      <PageSetupDialog
        open={pageSetupDialogOpen}
        settings={settings}
        sectionMargins={sectionMargins}
        onSettingsChange={onSettingsChange}
        onSectionMarginsChange={onSectionMarginsChange}
        onClose={() => setPageSetupDialogOpen(false)}
      />
      <StyleDialog
        open={styleDialogOpen}
        settings={settings}
        initialStyle={styleDialogKey}
        onSettingsChange={onSettingsChange}
        onClose={() => setStyleDialogOpen(false)}
      />
    </section>
  );
}
