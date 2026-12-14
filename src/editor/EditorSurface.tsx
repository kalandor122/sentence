import { EditorContent, Extension, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import { TableKit } from "@tiptap/extension-table";
import TextAlign from "@tiptap/extension-text-align";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { NodeSelection, Selection, TextSelection } from "@tiptap/pm/state";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type Dispatch,
  type SetStateAction,
} from "react";
import {
  Bookmark,
  Citation,
  ColumnBreak,
  CommentMark,
  ContinuousBreak,
  CrossReference,
  DateField,
  Endnote,
  Footnote,
  HeadingLabel,
  IncludeFile,
  IndexEntry,
  InlineProjectImage,
  ListOfFigures,
  ListOfTables,
  ListResume,
  MathBlock,
  MathInline,
  PageBreak,
  ParagraphStyle,
  ProjectImage,
  SectionBreak,
  sectionBreakPlacementKey,
  TableOfContents,
  ViewModeShortcuts,
  RawLatexBlock,
} from "./extensions";
import { FindHighlight } from "./find";
import { paintActiveComment, revealCommentMark } from "./commentReveal";
import { focusAfterEditor } from "./focus";
import { changeIndent, nestListItem } from "./indent";
import { liftEmptyNestedItem, splitListItemKeepingSublist, splitOrderedListOnEmptyItem, toggleList } from "./listToggle";
import { ListStyle } from "./listStyle";
import { LineSpacing, setLineSpacing } from "./lineSpacing";
import { ListNumbering } from "./listNumbering";
import { PageGaps, setPageGaps } from "./pageGaps";
import { countSectionBreaks, reconcileSectionSetups } from "./sectionBreaks";
import { LineAndPageBreaks } from "./lineAndPageBreaks";
import { ParagraphBox } from "./paragraphBox";
import { ParagraphSpacing } from "./paragraphSpacing";
import { DropCap } from "./dropCap";
import { TabStops } from "./tabStops";
import { PAGE_FONTS, PAGE_MONO, typesetMetrics } from "./typeset";
import {
  pageBreakFill,
  pageCountFromBottom,
  pageGeometry,
  pageLineGaps,
  pageRowShifts,
  scrollLeftForCaret,
  scrollLeftForZoom,
  scrollTopForFit,
  scrollTopForFitPoint,
  scrollTopForZoom,
  scrollTopForZoomPoint,
  scrollportWidth,
  sheetScrollMax,
  zoomAnchor,
} from "./pagination";
import { RevisionMarks, setRevisionMarks } from "./revisions";
import {
  AllCapsMark,
  ColorMark,
  FontFamilyMark,
  FontSizeMark,
  HighlightMark,
  LetterSpacingMark,
  SmallCapsMark,
} from "./textStyleMarks";
import { CaptionTable } from "./table";
import { setGeneratedToc, setTocDocumentClass, setTocTitle } from "./TocBlock";
import { commentAnchors } from "../lib/comments";
import { titleHeadingIndex } from "../lib/latex";
import { pageColorCss } from "../lib/pageColor";
import type {
  CommentThread,
  ProjectSettings,
  Revision,
  SectionSetup,
  SentenceDocument,
} from "../lib/types";

// Inline atoms that have no in-place text: clicking one selects the whole node,
// so typing must land beside it instead of replacing it. Math is edited in its
// own dialog too, so a keystroke next to a selected equation continues the
// sentence instead of silently deleting the formula.
const PRESERVED_ON_TYPING = new Set(["footnote", "endnote", "citation", "bookmark", "crossReference", "indexEntry", "dateField", "mathInline"]);

interface EditorSurfaceProps {
  document: SentenceDocument;
  settings: ProjectSettings;
  comments: CommentThread[];
  activeCommentId: string | null;
  // Bumped by every Review-panel click so a second click on the already active
  // thread still scrolls its highlight back into view.
  commentReveal: number;
  revisions: Revision[];
  editable?: boolean;
  zoom: number;
  onZoomChange: Dispatch<SetStateAction<number>>;
  // removedComments carries the comment marks a history step removed from the
  // document, so their threads can go with the highlight.
  onUpdate: (document: SentenceDocument, removedComments?: string[]) => void;
  // The title above the body is edited in place and saved as a setting, not as
  // part of the document model.
  onTitleChange: (title: string) => void;
  onReady: (editor: Editor | null) => void;
  onStateChange: () => void;
  onCommentSelected: (markId: string) => void;
  onEditMath: (
    latex: string,
    display: boolean,
    environment: string,
    numbered: boolean,
    label: string,
  ) => void;
  onEditFootnote: (text: string, position: number) => void;
  onEditEndnote: (text: string, position: number) => void;
  onEditCitation: (key: string, position: number) => void;
  onEditBookmark: (name: string, position: number) => void;
  onEditCrossReference: (label: string, position: number) => void;
  onEditIndexEntry: (term: string, position: number) => void;
  onEditDateField: (format: string, position: number) => void;
  onPageCountChange: (pages: number) => void;
}

// Breathing room left on each side of a page that had to be scaled down to fit
// the pane, matching the sheet gutter in the stylesheet.
const PAPER_GUTTER = 52;

// Tab is focus navigation, so outside lists it leaves the page instead of
// editing the manuscript. Lists still nest, tables keep their own cell walk and
// Escape leaves from either, so the page never traps the keyboard. Paragraph
// indentation has its own shortcuts because Tab must not modify text.
const TabIndent = Extension.create({
  name: "sentenceTabIndent",
  priority: 200,
  addKeyboardShortcuts() {
    return {
      Tab: () => nestListItem(this.editor, false),
      "Shift-Tab": () => nestListItem(this.editor, true),
      "Mod-]": () => changeIndent(this.editor, false),
      "Mod-[": () => changeIndent(this.editor, true),
      Escape: () => focusAfterEditor(this.editor),
    };
  },
});

// Tiptap's own list shortcuts call toggleBulletList/toggleOrderedList, which
// append an empty item instead of unwrapping when the whole document is
// selected. Route them through the shared toggle for the same behaviour as the
// ribbon buttons.
const ListShortcuts = Extension.create({
  name: "sentenceListShortcuts",
  priority: 200,
  addKeyboardShortcuts() {
    return {
      "Mod-Shift-7": () => toggleList(this.editor, "orderedList"),
      "Mod-Shift-8": () => toggleList(this.editor, "bulletList"),
    };
  },
});

// Ctrl+End/Ctrl+Home jump to the document end/start. The WebView's own jump can
// leave the caret below the scrolled page, and when the caret is already at the
// boundary the selection does not change, so nothing scrolls at all. Dispatching
// the selection with scrollIntoView makes the view follow the caret every time.
const DocumentJumps = Extension.create({
  name: "sentenceDocumentJumps",
  priority: 200,
  addKeyboardShortcuts() {
    const jump = (toEnd: boolean) => () => {
      const { state } = this.editor;
      const selection = toEnd ? Selection.atEnd(state.doc) : Selection.atStart(state.doc);
      this.editor.view.dispatch(state.tr.setSelection(selection).scrollIntoView());
      return true;
    };
    return {
      "Mod-End": jump(true),
      "Mod-Home": jump(false),
    };
  },
});

// Enter at the end of a list item with a nested sublist keeps that sublist
// under the item it belongs to; the default split would give it to the new
// sibling. Enter on an empty nested item outdents it, since there is nothing to
// split.
const ListEnter = Extension.create({
  name: "sentenceListEnter",
  priority: 200,
  addKeyboardShortcuts() {
    return {
      Enter: () =>
        splitListItemKeepingSublist(this.editor) ||
        liftEmptyNestedItem(this.editor) ||
        splitOrderedListOnEmptyItem(this.editor),
    };
  },
});

// The WebView's native spellchecker uses lang to pick a dictionary; keeping
// these in one place avoids drift between editor creation and later toggles.
function editorAttributes(spellcheck: boolean) {
  return {
    class: "sentence-editor",
    spellcheck: spellcheck ? "true" : "false",
    lang: "en",
    autocorrect: "on",
    "aria-label": "Document editor",
    "aria-multiline": "true",
  };
}

function commentMarkIds(document: SentenceDocument): Set<string> {
  return new Set(commentAnchors(document).map((anchor) => anchor.markId));
}

function removedCommentIds(before: SentenceDocument, after: SentenceDocument): string[] {
  const remaining = commentMarkIds(after);
  return [...commentMarkIds(before)].filter((markId) => !remaining.has(markId));
}

// A section break starts a new page in the compiled document, so the sheet
// treats it like a page break when it lays pages out. A column break is also a
// boundary the page maths must not nudge; whether it claims a page depends on
// the layout, which pageBreakSelector below decides.
function isPageBoundary(element: HTMLElement): boolean {
  return (
    element.hasAttribute("data-page-break") ||
    element.hasAttribute("data-column-break") ||
    element.hasAttribute("data-continuous-break") ||
    element.hasAttribute("data-section-break")
  );
}

function offsetWithin(element: HTMLElement, ancestor: HTMLElement): number {
  let top = 0;
  let node: HTMLElement | null = element;
  while (node && node !== ancestor) {
    top += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  return top;
}

// A table row moved down so it starts inside the next page's text area. `base`
// is the cell's own top padding, which the page shift is added to.
interface RowSnap {
  shift: number;
  base: number;
  section: string;
  row: number;
}

interface TextLine {
  top: number;
  bottom: number;
  left: number;
  viewportTop: number;
  viewportHeight: number;
  node: Text;
  fragment: DOMRect;
}

// Text line boxes inside a block, relative to its border box in unscaled layout
// pixels. Each line remembers the text node and DOM rect it starts with, so the
// start can be mapped back to a document position even when it is scrolled out
// of the viewport.
function textLines(block: HTMLElement, zoom: number): TextLine[] {
  const blockRect = block.getBoundingClientRect();
  const fragments: Array<{ rect: DOMRect; node: Text }> = [];
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (!node.nodeValue?.trim()) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const rect of Array.from(range.getClientRects())) {
      if (rect.width < 1 || rect.height < 1) continue;
      fragments.push({ rect, node });
    }
  }
  fragments.sort((a, b) => a.rect.top - b.rect.top || a.rect.left - b.rect.left);
  const lines: TextLine[] = [];
  for (const { rect, node } of fragments) {
    const line = lines[lines.length - 1];
    if (line && Math.abs(rect.top - line.viewportTop) < Math.max(2, line.viewportHeight / 2)) {
      line.bottom = (Math.max(rect.bottom, line.viewportTop + line.viewportHeight) - blockRect.top) / zoom;
      line.viewportHeight = Math.max(rect.bottom - line.viewportTop, line.viewportHeight);
      if (rect.left < line.left) {
        line.left = rect.left;
        line.node = node;
        line.fragment = rect;
      }
      continue;
    }
    lines.push({
      top: (rect.top - blockRect.top) / zoom,
      bottom: (rect.bottom - blockRect.top) / zoom,
      left: rect.left,
      viewportTop: rect.top,
      viewportHeight: rect.height,
      node,
      fragment: rect,
    });
  }
  return lines;
}

// The collapsed caret's client box for the current editor selection, shared by
// the vertical zoom anchor and the sideways caret check so both read the same
// selection. Returns null when the selection is outside the page (or has no
// layout box).
function caretScreenBox(
  scroller: HTMLElement,
): { rect: DOMRect; node: Node } | null {
  const selection = window.getSelection();
  const node = selection?.focusNode;
  if (!selection || !node || !scroller.contains(node)) return null;
  try {
    const range = document.createRange();
    range.setStart(node, selection.focusOffset);
    range.collapse(true);
    const rect = range.getBoundingClientRect();
    return rect.height > 0 ? { rect, node } : null;
  } catch {
    return null;
  }
}

// The caret's position and line height in unscaled document pixels, measured
// after the zoom has been applied so the values are independent of the current
// scroll offset. Returns null when the selection is outside the page (or has no
// layout box).
function caretDocumentBox(
  scroller: HTMLElement,
  paddingTop: number,
  zoom: number,
): { top: number; height: number } | null {
  const box = caretScreenBox(scroller);
  if (!box) return null;
  const { rect, node } = box;
  // A collapsed range reports the glyph box, which is shorter than the line
  // box. Use the line height so zooming in does not clip the foot of the line.
  const element = node.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node.parentElement;
  const lineHeight = element ? parseFloat(getComputedStyle(element).lineHeight) : 0;
  return {
    top: (rect.top - scroller.getBoundingClientRect().top + scroller.scrollTop - paddingTop) / zoom,
    height: Math.max(rect.height / zoom, Number.isFinite(lineHeight) ? lineHeight : 0),
  };
}

// The last block of the page, in unscaled document pixels. Focus can sit in the
// source pane, a dialog or the toolbar, which leaves the caret outside the
// page; the block at the bottom of the document is then what a reader who has
// scrolled to the end is actually looking at. The final block can also be a
// trailing empty paragraph (after Enter or an explicit page break), and pinning
// that instead of the last text would leave the whole document above the
// viewport on a zoom-out, so the last block with content wins.
function lastBlockDocumentBox(
  scroller: HTMLElement,
  paddingTop: number,
  zoom: number,
): { top: number; height: number } | null {
  const blocks = scroller.querySelectorAll<HTMLElement>(".tiptap > *");
  let block: HTMLElement | null = null;
  let rect: DOMRect | null = null;
  for (let index = blocks.length - 1; index >= 0; index -= 1) {
    const candidate = blocks[index];
    const hasText = (candidate.textContent ?? "").trim().length > 0;
    const hasAtom = candidate.querySelector(
      "img, table, [data-math-inline], [data-math-block], [data-page-break], [data-column-break], [data-continuous-break], [data-section-break], [data-footnote], [data-endnote], [data-citation], [data-bookmark], [data-cross-reference], [data-index-entry], [data-date-field]",
    );
    if (!hasText && !hasAtom && index > 0) continue;
    const box = candidate.getBoundingClientRect();
    // A trailing page break or an emptied atom paints no box, so it cannot
    // anchor the zoom. Fall back to the last block that does instead of
    // returning no anchor at all: centring the zoom there can leave the whole
    // document above the viewport.
    if (box.height <= 0 && index > 0) continue;
    block = candidate;
    rect = box;
    break;
  }
  if (!block || !rect || rect.height <= 0) return null;
  return {
    top: (rect.top - scroller.getBoundingClientRect().top + scroller.scrollTop - paddingTop) / zoom,
    height: rect.height / zoom,
  };
}

// The stage is what gives the scroller its scroll range, and it reserves the
// sheet from the zoom custom property the scroller passes down. If that
// reservation is ever behind the transformed sheet (a page count that landed
// late, a zoom that did not reach the stage), the range no longer ends at the
// scaled bottom: zooming out leaves blank scroll past the last page, wheeling
// to the end can put the whole page above the viewport, and a page wider than
// the pane cannot be scrolled to its left edge. Reserve at least the rendered
// sheet here, in the same commit that moved it, so both axes always cover it.
function reserveSheetInStage(scroller: HTMLElement): void {
  const stage = scroller.querySelector<HTMLElement>(".paper-stage");
  const sheet = scroller.querySelector<HTMLElement>(".paper-sheet");
  if (!stage || !sheet) return;
  const sheetBox = sheet.getBoundingClientRect();
  if (sheetBox.width <= 0 || sheetBox.height <= 0) return;
  const styles = getComputedStyle(scroller);
  const paddingLeft = parseFloat(styles.paddingLeft) || 0;
  const paddingRight = parseFloat(styles.paddingRight) || 0;
  const available = scroller.clientWidth - paddingLeft - paddingRight;
  // The sheet is centred in the stage, so a stage at least as wide as the sheet
  // keeps both of its edges inside the scroll range. Round a fractional scaled
  // edge down: the scroll range itself is rounded down, so reserving the ceil
  // here would leave up to a pixel of blank scroll past the sheet's bottom and
  // right edges. The remaining fraction stays inside the scroller's padding, so
  // the page edge is still visible at the maximum offset.
  stage.style.width = `${Math.floor(Math.max(available, sheetBox.width))}px`;
  stage.style.height = `${Math.floor(sheetBox.height)}px`;
}

// The stage reserves the sheet from --sentence-page-count, which pagination can
// still update after the zoom correction has run. Pull the offsets back to the
// rendered sheet whenever it changes, so a late page-count or layout update
// cannot leave blank scroll past the last page.
function clampScrollToSheet(scroller: HTMLElement): void {
  reserveSheetInStage(scroller);
  const bounds = scroller.getBoundingClientRect();
  const sheetBox = scroller.querySelector<HTMLElement>(".paper-sheet")?.getBoundingClientRect();
  if (!sheetBox) return;
  const styles = getComputedStyle(scroller);
  const paddingBottom = parseFloat(styles.paddingBottom) || 0;
  const paddingRight = parseFloat(styles.paddingRight) || 0;
  const maxScrollTop = sheetScrollMax(
    sheetBox.bottom - bounds.top + scroller.scrollTop,
    paddingBottom,
    scroller.clientHeight,
  );
  const maxScrollLeft = sheetScrollMax(
    sheetBox.right - bounds.left + scroller.scrollLeft,
    paddingRight,
    scrollportWidth(scroller.clientWidth, scroller.offsetWidth),
  );
  if (scroller.scrollTop > maxScrollTop) scroller.scrollTop = maxScrollTop;
  if (scroller.scrollLeft > maxScrollLeft) scroller.scrollLeft = maxScrollLeft;
}

// The document position at the start of a line, used to put a page gap before
// the first character that belongs on the next page.
function lineStartPosition(view: Editor["view"], line: TextLine): number | null {
  const node = line.node;
  let low = 0;
  let high = node.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    const range = document.createRange();
    range.setStart(node, middle);
    range.setEnd(node, middle + 1);
    const rect = range.getBoundingClientRect();
    if (rect.top < line.fragment.top - 1) low = middle + 1;
    else high = middle;
  }
  try {
    return view.posAtDOM(node, low);
  } catch {
    return null;
  }
}

export default function EditorSurface({
  document,
  settings,
  comments,
  activeCommentId,
  commentReveal,
  revisions,
  editable = true,
  zoom,
  onZoomChange,
  onUpdate,
  onTitleChange,
  onReady,
  onStateChange,
  onCommentSelected,
  onEditMath,
  onEditFootnote,
  onEditEndnote,
  onEditCitation,
  onEditBookmark,
  onEditCrossReference,
  onEditIndexEntry,
  onEditDateField,
  onPageCountChange,
}: EditorSurfaceProps) {
  const editFootnoteRef = useRef(onEditFootnote);
  useEffect(() => {
    editFootnoteRef.current = onEditFootnote;
  }, [onEditFootnote]);
  const editEndnoteRef = useRef(onEditEndnote);
  useEffect(() => {
    editEndnoteRef.current = onEditEndnote;
  }, [onEditEndnote]);
  const editCitationRef = useRef(onEditCitation);
  useEffect(() => {
    editCitationRef.current = onEditCitation;
  }, [onEditCitation]);
  const editBookmarkRef = useRef(onEditBookmark);
  useEffect(() => {
    editBookmarkRef.current = onEditBookmark;
  }, [onEditBookmark]);
  const editCrossReferenceRef = useRef(onEditCrossReference);
  useEffect(() => {
    editCrossReferenceRef.current = onEditCrossReference;
  }, [onEditCrossReference]);
  const editIndexEntryRef = useRef(onEditIndexEntry);
  useEffect(() => {
    editIndexEntryRef.current = onEditIndexEntry;
  }, [onEditIndexEntry]);
  const editDateFieldRef = useRef(onEditDateField);
  useEffect(() => {
    editDateFieldRef.current = onEditDateField;
  }, [onEditDateField]);
  // Citations, cross-references, index entries, date fields and notes are atoms
  // with no text to type over, so they are corrected in their dialog rather
  // than replaced by a keystroke.
  const editAtom = (view: Editor["view"], element: HTMLElement): boolean => {
    const position = view.posAtDOM(element, 0);
    const node = view.state.doc.nodeAt(position);
    if (!node) return false;
    const { attrs } = node;
    if (node.type.name === "footnote") {
      editFootnoteRef.current(typeof attrs.text === "string" ? attrs.text : "", position);
      return true;
    }
    if (node.type.name === "endnote") {
      editEndnoteRef.current(typeof attrs.text === "string" ? attrs.text : "", position);
      return true;
    }
    if (node.type.name === "citation") {
      editCitationRef.current(typeof attrs.key === "string" ? attrs.key : "", position);
      return true;
    }
    if (node.type.name === "bookmark") {
      editBookmarkRef.current(typeof attrs.name === "string" ? attrs.name : "", position);
      return true;
    }
    if (node.type.name === "crossReference") {
      editCrossReferenceRef.current(typeof attrs.label === "string" ? attrs.label : "", position);
      return true;
    }
    if (node.type.name === "indexEntry") {
      editIndexEntryRef.current(typeof attrs.term === "string" ? attrs.term : "", position);
      return true;
    }
    if (node.type.name === "dateField") {
      editDateFieldRef.current(typeof attrs.format === "string" ? attrs.format : "", position);
      return true;
    }
    return false;
  };
  const repeatsTitle = titleHeadingIndex(document.content ?? [], settings.title) >= 0;
  // The title heading is contenteditable but outside the document model, so its
  // text is written to the DOM directly: a React child would rewrite the text
  // node under the caret on every keystroke.
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const [titleEditing, setTitleEditing] = useState(false);
  const authors = settings.author
    .split(/\r?\n|;/)
    .map((name) => name.trim())
    .filter(Boolean);
  // A blank title must not take the authors or the abstract with it, and the
  // header stays mounted while the caret is in the title being emptied.
  const hasFrontMatter = Boolean(
    settings.title.trim() ||
      settings.subtitle.trim() ||
      authors.length ||
      settings.affiliation.trim() ||
      settings.email.trim() ||
      settings.abstract.trim(),
  );
  const showFrontMatter = Boolean(!repeatsTitle && (hasFrontMatter || titleEditing));
  const lastEmittedDocument = useRef<SentenceDocument | null>(null);
  // Typing used to serialise the whole document and hand it to React on every
  // keystroke, which then re-rendered the app and re-exported the LaTeX. The
  // editor is the source of truth: keep the per-transaction bookkeeping above
  // synchronous and cheap, and emit the model on a trailing edge instead. A
  // ~120 ms lag is invisible to a save, a compile or the source pane toggle,
  // but it takes a full JSON build, the exporter and a React render out of the
  // path of every character typed.
  const liveEditor = useRef<Editor | null>(null);
  const pendingRemovedComments = useRef<string[]>([]);
  const emitTimer = useRef<number | null>(null);
  const emitUpdate = useRef<() => void>(() => {});
  emitUpdate.current = () => {
    const current = liveEditor.current;
    if (!current) return;
    const json = current.state.doc.toJSON() as SentenceDocument;
    if (sectionsRef.current) json.sections = sectionsRef.current;
    const removed = pendingRemovedComments.current.splice(0, pendingRemovedComments.current.length);
    lastEmittedDocument.current = json;
    onUpdate(json, removed.length > 0 ? removed : undefined);
  };
  const scheduleEmit = () => {
    if (emitTimer.current !== null) return;
    emitTimer.current = window.setTimeout(() => {
      emitTimer.current = null;
      emitUpdate.current();
    }, 120);
  };
  const flushEmit = () => {
    if (emitTimer.current !== null) {
      window.clearTimeout(emitTimer.current);
      emitTimer.current = null;
    }
    emitUpdate.current();
  };
  // Tiptap serialises its own schema only, so the section page setups stored
  // beside the content would vanish on the first keystroke. Carry them over
  // from the document the editor was last given.
  const sectionsRef = useRef<SentenceDocument["sections"]>(document.sections);
  sectionsRef.current = document.sections;
  // Setups of breaks that were deleted, keyed by node identity so undo can put
  // one back when history restores the same node.
  const removedSections = useRef(new Map<ProseMirrorNode, SectionSetup>());
  const marginsRef = useRef(settings.margins);
  marginsRef.current = settings.margins;
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const scrollTopRef = useRef(0);
  const scrollLeftRef = useRef(0);
  // A programmatic jump (Ctrl+End, an outline or find result) moves the DOM
  // before its scroll event is delivered. Capture the live offset during render
  // so a zoom click that arrives in the same frame still anchors on the page
  // the reader is looking at instead of snapping back to an older position.
  if (scrollRef.current) {
    scrollTopRef.current = scrollRef.current.scrollTop;
    scrollLeftRef.current = scrollRef.current.scrollLeft;
  }
  const previousZoomRef = useRef(zoom);
  const fitScaleRef = useRef<number | null>(null);
  const [pageCount, setPageCount] = useState(1);
  const geometry = pageGeometry(settings);
  const typeset = typesetMetrics(settings);

  // A page is laid out at its real paper width and only scaled down when the
  // pane is narrower, so opening Split or the inspector never reflows the text
  // or moves the page boundaries. That scale defines the scroll range just like
  // the zoom does, so it has to move the scroll offsets with it: otherwise
  // closing a side panel at the end of a long document leaves the viewport
  // thousands of pixels away from the page the reader was on.
  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    fitScaleRef.current = null;
    const fit = () => {
      const styles = getComputedStyle(scroller);
      const paddingLeft = parseFloat(styles.paddingLeft) || 0;
      const paddingRight = parseFloat(styles.paddingRight) || 0;
      const paddingTop = parseFloat(styles.paddingTop) || 0;
      const paddingBottom = parseFloat(styles.paddingBottom) || 0;
      const available = scroller.clientWidth - paddingLeft - paddingRight - PAPER_GUTTER;
      if (available <= 0) return;
      const scale = Math.min(1, available / geometry.width);
      const previous = fitScaleRef.current;
      fitScaleRef.current = scale;
      if (previous === null || previous === scale) {
        scroller.style.setProperty("--paper-fit-scale", String(scale));
        // The pane can change width without changing the fit scale (opening the
        // inspector, for example). The stage keeps the inline size reserved by
        // the last zoom, so it has to follow the pane even on this path: a stage
        // left at the old width holds a scroll range wider than the page and
        // lets a page that fits the pane sit partly outside it.
        reserveSheetInStage(scroller);
        return;
      }
      // Capture the offsets before the sheet is rescaled, then hold the
      // document point at the top of the viewport and clamp both offsets to the
      // new, scaled sheet so the range can never extend past the page.
      const scrollTop = scroller.scrollTop;
      const scrollLeft = scroller.scrollLeft;
      // A wider pane grows the sheet below the reader, so capture the caret's
      // screen position before the rescale. Focus outside the page (a dialog,
      // the source pane, the toolbar) leaves nothing to hold and keeps the
      // top-of-viewport anchor.
      const caretBefore = caretScreenBox(scroller);
      const caretTop = caretBefore
        ? caretBefore.rect.top - scroller.getBoundingClientRect().top
        : null;
      const caretVisibleBefore =
        caretTop !== null &&
        caretTop + (caretBefore?.rect.height ?? 0) > 0 &&
        caretTop < scroller.clientHeight;
      scroller.style.setProperty("--paper-fit-scale", String(scale));
      reserveSheetInStage(scroller);
      const bounds = scroller.getBoundingClientRect();
      const sheet = scroller.querySelector<HTMLElement>(".paper-sheet");
      const sheetBox = sheet?.getBoundingClientRect();
      const maxScrollTop = sheetBox
        ? sheetScrollMax(
            sheetBox.bottom - bounds.top + scroller.scrollTop,
            paddingBottom,
            scroller.clientHeight,
          )
        : scroller.scrollHeight - scroller.clientHeight;
      const maxScrollLeft = sheetBox
        ? sheetScrollMax(
            sheetBox.right - bounds.left + scroller.scrollLeft,
            paddingRight,
            scrollportWidth(scroller.clientWidth, scroller.offsetWidth),
          )
        : scroller.scrollWidth - scrollportWidth(scroller.clientWidth, scroller.offsetWidth);
      scroller.scrollTop = scrollTopForFit(
        scrollTop,
        paddingTop,
        previous,
        scale,
        maxScrollTop,
      );
      // The top anchor can push the line being edited past the foot of the
      // viewport when the pane grows. When that line was on screen before the
      // rescale, hold its old screen position instead, so resizing never leaves
      // the reader typing at a caret they cannot see. A scale of 1 keeps the
      // measured line in the rescaled sheet's pixels, the unit the fit
      // correction works in.
      const caret = caretTop === null ? null : caretDocumentBox(scroller, paddingTop, 1);
      const caretScreen = caret ? paddingTop + caret.top - scroller.scrollTop : 0;
      if (
        caret &&
        caretVisibleBefore &&
        caretTop !== null &&
        (caretScreen < 0 || caretScreen + caret.height > scroller.clientHeight)
      ) {
        scroller.scrollTop = scrollTopForFitPoint(
          caret.top,
          caretTop,
          paddingTop,
          scroller.clientHeight,
          maxScrollTop,
          caret.height,
        );
      }
      scroller.scrollLeft = scrollLeftForZoom(scrollLeft, previous, scale, maxScrollLeft);
      scrollTopRef.current = scroller.scrollTop;
      scrollLeftRef.current = scroller.scrollLeft;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, [geometry.width]);

  // Scaling happens around the top of the sheet, so the scroll position has to
  // be rescaled with it: otherwise zooming out at the end leaves the viewport
  // past the last page, and zooming in drifts away from the text being read.
  // A page that is wider than the pane keeps its horizontal reading position
  // the same way instead of snapping back to the left edge.
  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    const previousZoom = previousZoomRef.current;
    previousZoomRef.current = zoom;
    if (!scroller || previousZoom === zoom) return;
    // The zoom prop is a percentage; the scroll helpers work in scale factors.
    const previousScale = previousZoom / 100;
    const scale = zoom / 100;
    const styles = getComputedStyle(scroller);
    const paddingTop = parseFloat(styles.paddingTop) || 0;
    const paddingRight = parseFloat(styles.paddingRight) || 0;
    const paddingBottom = parseFloat(styles.paddingBottom) || 0;
    // Reserve the sheet at the new scale before the corrections measure the
    // range, so a zoomed-in page is fully scrollable and a zoomed-out one has no
    // blank tail below it.
    reserveSheetInStage(scroller);
    // Clamp against the rendered sheet rather than the size the stage reserved:
    // the page count can still be catching up with the layout, and a stale
    // reservation is what used to let the viewport scroll past the last page.
    const bounds = scroller.getBoundingClientRect();
    const sheet = scroller.querySelector<HTMLElement>(".paper-sheet");
    const sheetBox = sheet?.getBoundingClientRect();
    const maxScrollTop = sheetBox
      ? sheetScrollMax(
          sheetBox.bottom - bounds.top + scroller.scrollTop,
          paddingBottom,
          scroller.clientHeight,
        )
      : scroller.scrollHeight - scroller.clientHeight;
    const maxScrollLeft = sheetBox
      ? sheetScrollMax(
          sheetBox.right - bounds.left + scroller.scrollLeft,
          paddingRight,
          scrollportWidth(scroller.clientWidth, scroller.offsetWidth),
        )
      : scroller.scrollWidth - scrollportWidth(scroller.clientWidth, scroller.offsetWidth);
    const caret = caretDocumentBox(scroller, paddingTop, scale);
    const endBlock = lastBlockDocumentBox(scroller, paddingTop, scale);
    // With focus outside the page there is no caret to hold, so anchor on the
    // top edge of the sheet when the reader is at the start and on the last
    // block when the reader has scrolled to the end. The top point has a 1px
    // height so the top edge still counts as visible when it sits exactly at
    // the viewport top.
    const anchor = zoomAnchor(
      caret,
      endBlock,
      scrollTopRef.current,
      scroller.clientHeight,
      paddingTop,
      previousScale,
      { top: 0, height: 1 },
    );
    // Sitting below the last block means the reader is in the blank bottom
    // margin of the final page, where none of the anchors is on screen.
    // Centring the zoom there leaves the whole document above the viewport and
    // the editor blank, so pin the last block to the viewport instead and keep
    // its text in view. Any offset past the text counts, not just the very
    // bottom of the range: wheeling part of the way into the margin and then
    // zooming out had the same blank result.
    const pinEnd =
      endBlock !== null &&
      paddingTop + (endBlock.top + endBlock.height) * previousScale - scrollTopRef.current <= 0;
    scroller.scrollTop = pinEnd && endBlock
      ? scrollTopForZoomPoint(
          endBlock.top,
          scrollTopRef.current,
          scroller.clientHeight,
          paddingTop,
          previousScale,
          scale,
          maxScrollTop,
          endBlock.height,
          true,
        )
      : anchor === null
        ? scrollTopForZoom(
            scrollTopRef.current,
            scroller.clientHeight,
            paddingTop,
            previousScale,
            scale,
            maxScrollTop,
          )
        : scrollTopForZoomPoint(
            anchor.top,
            scrollTopRef.current,
            scroller.clientHeight,
            paddingTop,
            previousScale,
            scale,
            maxScrollTop,
            anchor.height,
          );
    scroller.scrollLeft = scrollLeftForZoom(
      scrollLeftRef.current,
      previousScale,
      scale,
      maxScrollLeft,
    );
    // A caret near a line's right margin moves out of the pane as the page
    // grows, even though its line stays on screen vertically. When the caret is
    // still on its line but clipped sideways, scroll just enough to show it
    // (clamped to the same range, so the page can never be scrolled past its
    // edges). A caret the vertical anchor already left off screen is not
    // followed, since the reader is looking elsewhere in the document.
    const caretBox = caretScreenBox(scroller);
    if (caretBox) {
      const caretBounds = scroller.getBoundingClientRect();
      const caretTop = caretBox.rect.top - caretBounds.top;
      if (caretTop >= 0 && caretTop <= scroller.clientHeight) {
        const caretLeft = caretBox.rect.left - caretBounds.left;
        const corrected = scrollLeftForCaret(
          caretLeft,
          scroller.clientWidth,
          scroller.scrollLeft,
          maxScrollLeft,
        );
        if (corrected !== scroller.scrollLeft) scroller.scrollLeft = corrected;
      }
    }
    // Clamp against the rendered sheet in this commit too, not just on the next
    // frame: the offsets above were chosen from the same measurement, but a
    // sheet that settles smaller during this commit would otherwise paint the
    // blank area past the last page for one frame before the observer below
    // catches up. That flash is the reported "zoomed out at the end" state.
    clampScrollToSheet(scroller);
    scrollTopRef.current = scroller.scrollTop;
    scrollLeftRef.current = scroller.scrollLeft;
    // The scroller reserves the scaled sheet from --sentence-page-count, which
    // the pagination pass can still update after this commit. Check the range
    // once the frame has laid out and then keep watching the sheet until the
    // next zoom: pagination can take more than one frame to settle, and a late
    // catch-up must not leave blank scroll past the last page.
    const clamp = () => {
      const live = scrollRef.current;
      if (!live) return;
      clampScrollToSheet(live);
      scrollTopRef.current = live.scrollTop;
      scrollLeftRef.current = live.scrollLeft;
    };
    const frame = window.requestAnimationFrame(clamp);
    const observer = new ResizeObserver(clamp);
    if (sheet) observer.observe(sheet);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [zoom]);

  // Pagination updates the page count after the last zoom correction, and the
  // stage reserves the sheet from that count. Follow the new page in the same
  // commit so the scroll range ends at the sheet that is about to paint: a
  // stale reservation leaves blank scroll past the last page, so wheeling to
  // the end can put the whole document above the viewport.
  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    clampScrollToSheet(scroller);
    scrollTopRef.current = scroller.scrollTop;
    scrollLeftRef.current = scroller.scrollLeft;
  }, [pageCount]);

  // Word's zoom gesture: Ctrl/Cmd+wheel over the page steps the zoom the same
  // way the status bar does. The listener is non-passive so the browser's own
  // page zoom never fires, and the correction above runs with the caret still
  // in the document, so the reading line keeps its place instead of jumping.
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    let lastStep = 0;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      // A trackpad pinch sends a burst of small wheel events, so one zoom step
      // per gesture keeps the page from crossing the whole range at once.
      const now = performance.now();
      if (now - lastStep < 120) return;
      lastStep = now;
      const step = event.deltaY < 0 ? 10 : -10;
      // Step from the latest state so a burst of wheel events cannot stack
      // against the zoom value of an older render.
      onZoomChange((current) => Math.max(70, Math.min(150, current + step)));
    };
    scroller.addEventListener("wheel", onWheel, { passive: false });
    return () => scroller.removeEventListener("wheel", onWheel);
  }, [onZoomChange]);

  const editor = useEditor({
    extensions: [
      RawLatexBlock,
      ParagraphSpacing,
      ListResume,
      ListNumbering,
      DropCap,
      TabStops,
      LineAndPageBreaks,
      ParagraphBox,
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: {
          openOnClick: false,
          autolink: true,
          defaultProtocol: "https",
        },
      }),
      ProjectImage.configure({
        allowBase64: true,
        inline: false,
      }),
      InlineProjectImage.configure({ allowBase64: true }),
      Placeholder.configure({
        placeholder: "Begin with a sentence...",
        showOnlyWhenEditable: true,
      }),
      Subscript,
      Superscript,
      TableKit.configure({ table: false }),
      CaptionTable.configure({ resizable: true }),
      TextAlign.configure({
        types: ["heading", "paragraph", "mathBlock"],
      }),
      FontFamilyMark,
      FontSizeMark,
      ColorMark,
      HighlightMark,
      SmallCapsMark,
      AllCapsMark,
      LetterSpacingMark,
      MathInline,
      MathBlock,
      Citation,
      Footnote,
      Endnote,
      Bookmark,
      CrossReference,
      IndexEntry,
      DateField,
      HeadingLabel,
      ParagraphStyle,
      ListStyle,
      PageBreak,
      ColumnBreak,
      ContinuousBreak,
      IncludeFile,
      SectionBreak,
      PageGaps,
      TableOfContents,
      ListOfFigures,
      ListOfTables,
      CommentMark,
      FindHighlight,
      RevisionMarks,
      LineSpacing,
      TabIndent,
      ListShortcuts,
      ListEnter,
      DocumentJumps,
      ViewModeShortcuts,
    ],
    content: document,
    editable,
    immediatelyRender: false,
    editorProps: {
      attributes: editorAttributes(settings.spellcheck),
      handleClick(_view, _position, event) {
        const target = event.target as HTMLElement;
        const math = target.closest<HTMLElement>("[data-math-inline],[data-math-block]");
        if (math) {
          const display = Boolean(math.dataset.mathBlock !== undefined);
          onEditMath(
            math.dataset.latex ?? "",
            display,
            math.dataset.mathEnvironment ?? "",
            math.dataset.numbered === "true",
            math.dataset.label ?? "",
          );
          return false;
        }
        const mark = target.closest<HTMLElement>("[data-comment-id]");
        if (mark?.dataset.commentId) {
          onCommentSelected(mark.dataset.commentId);
        }
        return false;
      },
      // A click in empty paper — the unfilled second column of a short page, or
      // the space below the last line — has no document position, so ProseMirror
      // ignores it. Word puts the caret where the text ends; do the same, or the
      // second column is impossible to click into.
      handleDOMEvents: {
        // Leaving the page is the one moment the model must be current: an
        // autosave, a compile or a tab switch can follow a blur immediately.
        blur() {
          flushEmit();
          return false;
        },
        mousedown(view, event) {
          const mouse = event as MouseEvent;
          if (view.posAtCoords({ left: mouse.clientX, top: mouse.clientY })) return false;
          const end = Math.max(0, view.state.doc.content.size - 1);
          const near = TextSelection.near(view.state.doc.resolve(end), -1);
          event.preventDefault();
          // Bring the caret into view: it lands where the text ends, which can be
          // a page away from the click, and a blink you cannot see reads as a
          // dead click.
          view.dispatch(view.state.tr.setSelection(near).scrollIntoView());
          view.focus();
          return true;
        },
      },
      // Editing a note, citation or cross-reference mirrors math: the atom
      // itself is not editable in place, so double-clicking its marker opens it
      // for correction. Typing while the atom is selected would otherwise
      // replace the reference with text.
      handleDoubleClick(view, _position, event) {
        const target = event.target as HTMLElement;
        const marker = target.closest<HTMLElement>("[data-footnote],[data-endnote],[data-citation],[data-bookmark],[data-cross-reference],[data-index-entry],[data-date-field]");
        if (!marker) return false;
        return editAtom(view, marker);
      },
      // A citation, cross-reference, footnote, equation or contents block is
      // an atom, so clicking it selects the whole node and the next keystroke
      // would replace it with body text. Typing while the atom is selected
      // lands beside it instead; removing it stays an explicit
      // Backspace/Delete.
      handleTextInput(view, _from, _to, text) {
        const { selection } = view.state;
        if (!(selection instanceof NodeSelection)) return false;
        const name = selection.node.type.name;
        if (name === "mathBlock") {
          // An equation block has no text of its own to type into, so the
          // keystroke opens a paragraph right after it and continues there.
          const position = selection.to;
          const paragraph = view.state.schema.nodes.paragraph.create(null, view.state.schema.text(text));
          const transaction = view.state.tr.insert(position, paragraph).scrollIntoView();
          transaction.setSelection(TextSelection.create(transaction.doc, position + 1 + text.length));
          view.dispatch(transaction);
          return true;
        }
        if (name === "toc" || name === "listOfFigures" || name === "listOfTables") {
          // A contents or reference list has no text either. Reusing a following
          // text block keeps typing at the caret; one that ends the document
          // grows the paragraph the keystroke needs.
          const position = selection.to;
          const transaction = view.state.tr;
          if (!view.state.doc.nodeAt(position)?.isTextblock) {
            transaction.insert(position, view.state.schema.nodes.paragraph.create());
          }
          transaction.insertText(text, position + 1).scrollIntoView();
          transaction.setSelection(TextSelection.create(transaction.doc, position + 1 + text.length));
          view.dispatch(transaction);
          return true;
        }
        if (!PRESERVED_ON_TYPING.has(name)) return false;
        const position = selection.to;
        const transaction = view.state.tr.insertText(text, position).scrollIntoView();
        transaction.setSelection(TextSelection.create(transaction.doc, position + text.length));
        view.dispatch(transaction);
        return true;
      },
      // A pasted section arrives as a slice that is open on both sides, so
      // ProseMirror splices its first block into the paragraph at the caret: a
      // copied heading became run-together body text and vanished from the
      // outline. Splitting the paragraph and inserting the blocks between the
      // halves keeps every pasted heading a heading. Pasting a single block of
      // the paragraph's own type stays an inline continuation, the way pasting
      // text does.
      handlePaste(view, _event, slice) {
        const { selection } = view.state;
        if (!selection.empty) return false;
        const { $from } = selection;
        const parent = $from.parent;
        if (!parent.isTextblock) return false;
        const content = slice.content;
        const first = content.firstChild;
        if (!first || !first.isBlock) return false;
        if (content.childCount === 1 && first.type === parent.type) return false;
        const depth = $from.depth - 1;
        const container = $from.node(depth);
        const index = $from.index(depth);
        const empty = parent.content.size === 0;
        const fits = empty
          ? container.canReplace(index, index + 1, content)
          : container.canReplace(index + 1, index + 1, content);
        if (!fits) return false;
        const tail = empty ? null : parent.content.cut($from.parentOffset);
        // Deleting the text after the caret moves the paragraph's end left, so
        // the insertion point is the block boundary minus that tail.
        const insertAt = (empty ? $from.before() : $from.after()) - (tail ? tail.size : 0);
        const transaction = view.state.tr;
        if (empty) {
          transaction.replaceWith(insertAt, $from.after(), content);
        } else {
          transaction.delete($from.pos, $from.end()).insert(insertAt, content);
        }
        if (tail && tail.size) transaction.insert(insertAt + content.size, parent.copy(tail));
        const caret = insertAt + content.size;
        transaction
          .setSelection(Selection.near(transaction.doc.resolve(caret), tail && tail.size ? 1 : -1))
          .scrollIntoView();
        view.dispatch(transaction);
        return true;
      },
      // Keyboard access to the same editors: select the atom with the arrow
      // keys and press Enter.
      // Tab hops to the other column, the way tabbing through a two-column page
      // does in Word. Lists and tables keep their own Tab behaviour.
      handleKeyDown(view, event) {
        if (
          event.key === "Tab" &&
          settings.columns === "two" &&
          !event.altKey &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.shiftKey
        ) {
          const { selection, doc } = view.state;
          if (selection.empty && !selection.$from.parent.type.name.match(/listItem|tableCell|tableHeader/)) {
            const dom = view.dom;
            const origin = view.domAtPos(selection.from).node as Node;
            let block = (origin.nodeType === 3 ? origin.parentElement : (origin as HTMLElement)) ?? null;
            while (block && block.parentElement !== dom) block = block.parentElement;
            if (block) {
              const left = dom.getBoundingClientRect().left;
              const half = dom.getBoundingClientRect().width / 2;
              const columnOf = (element: Element) =>
                (element.getBoundingClientRect().left - left >= half ? 1 : 0);
              const here = columnOf(block);
              const others = Array.from(dom.children).filter(
                (child) => child instanceof HTMLElement && columnOf(child) !== here,
              ) as HTMLElement[];
              const target = others.sort(
                (a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top,
              )[0];
              event.preventDefault();
              const pos = target ? view.posAtDOM(target, 0) : doc.content.size;
              const next = TextSelection.near(doc.resolve(Math.max(0, pos)), 1);
              view.dispatch(view.state.tr.setSelection(next).scrollIntoView());
              return true;
            }
          }
        }
        if (event.key !== "Enter" || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
        const { selection } = view.state;
        if (!(selection instanceof NodeSelection)) return false;
        const { attrs } = selection.node;
        const name = selection.node.type.name;
        if (name === "mathInline" || name === "mathBlock") {
          event.preventDefault();
          const latex = attrs.latex;
          const environment = attrs.environment;
          onEditMath(
            typeof latex === "string" ? latex : "",
            name === "mathBlock",
            typeof environment === "string" ? environment : "",
            attrs.numbered === true,
            typeof attrs.label === "string" ? attrs.label : "",
          );
          return true;
        }
        if (
          name !== "footnote" &&
          name !== "endnote" &&
          name !== "citation" &&
          name !== "bookmark" &&
          name !== "crossReference" &&
          name !== "indexEntry" &&
          name !== "dateField"
        ) {
          return false;
        }
        event.preventDefault();
        if (name === "citation") {
          const key = attrs.key;
          editCitationRef.current(typeof key === "string" ? key : "", selection.from);
          return true;
        }
        if (name === "bookmark") {
          const bookmarkName = attrs.name;
          editBookmarkRef.current(typeof bookmarkName === "string" ? bookmarkName : "", selection.from);
          return true;
        }
        if (name === "crossReference") {
          const label = attrs.label;
          editCrossReferenceRef.current(typeof label === "string" ? label : "", selection.from);
          return true;
        }
        if (name === "indexEntry") {
          const term = attrs.term;
          editIndexEntryRef.current(typeof term === "string" ? term : "", selection.from);
          return true;
        }
        if (name === "dateField") {
          const format = attrs.format;
          editDateFieldRef.current(typeof format === "string" ? format : "", selection.from);
          return true;
        }
        const text = attrs.text;
        if (name === "endnote") {
          editEndnoteRef.current(typeof text === "string" ? text : "", selection.from);
          return true;
        }
        editFootnoteRef.current(typeof text === "string" ? text : "", selection.from);
        return true;
      },
    },
    onUpdate: ({ editor: current, transaction, appendedTransactions }) => {
      // Editor setup (including React StrictMode's discarded instance) emits a
      // transaction with no edit steps but with Tiptap's default attrs filled
      // in. Treating that as an edit dirtied a restored document and made an
      // idle autosave rewrite its stored model. Focus is unreliable here:
      // Tiptap defers focus from toolbar commands, so a Delete table click emits
      // a real one-step edit while the editor is still unfocused.
      if (![transaction, ...appendedTransactions].some((tr) => tr.steps.length > 0)) return;
      liveEditor.current = current;
      const sections = sectionsRef.current;
      const breaksBefore = countSectionBreaks(transaction.before);
      const breaksAfter = countSectionBreaks(current.state.doc);
      // Reconcile when there is setup to move or a break just appeared. A
      // deleted break's setup is stashed by node identity so undo restores it.
      if (sections || breaksAfter > breaksBefore) {
        const next = reconcileSectionSetups(
          sections ?? [{ margins: marginsRef.current }],
          transaction.before,
          current.state.doc,
          removedSections.current,
          { margins: marginsRef.current },
        );
        sectionsRef.current = next;
      }
      // A comment whose mark a history step removed no longer has a highlight,
      // so its thread must be dropped too instead of looking like deleted text.
      // This covers undo and redo: undoing a comment deletion restores the mark
      // (and its thread), redoing it removes both again. History steps are rare,
      // so only they pay for the two serialisations the comparison needs.
      // prosemirror-history keys its meta "history$".
      const history = transaction.getMeta("history$");
      if (history) {
        const removed = removedCommentIds(
          transaction.before.toJSON() as SentenceDocument,
          current.state.doc.toJSON() as SentenceDocument,
        );
        if (removed.length > 0) pendingRemovedComments.current.push(...removed);
      }
      // Clearing a long manuscript collapses the sheet to one page, but the
      // scroll offset from the deleted pages survives the shrink and leaves the
      // remaining page's top edge off-screen. Put the view back at the top of
      // the page, as a newly created document shows it.
      if (
        transaction.before.textContent.trim().length > 0 &&
        current.state.doc.textContent.trim().length === 0
      ) {
        const scroller = scrollRef.current;
        if (scroller) {
          scroller.scrollTop = 0;
          scrollTopRef.current = 0;
        }
      }
      scheduleEmit();
    },
    onTransaction: () => {
      onStateChange();
    },
  });

  useLayoutEffect(() => {
    const element = titleRef.current;
    // `document` here is the document prop, so the live DOM is window.document.
    if (element && window.document.activeElement !== element && element.textContent !== settings.title) {
      element.textContent = settings.title;
    }
  }, [settings.title, showFrontMatter]);

  useEffect(() => {
    onReady(editor);
    return () => onReady(null);
  }, [editor, onReady]);

  useEffect(() => {
    if (!editor) return;
    // A project loads through the content option, not a transaction, so ask
    // the placement plugin to check the saved document once.
    editor.view.dispatch(editor.state.tr.setMeta(sectionBreakPlacementKey, true));
  }, [editor]);

  useEffect(() => {
    if (!editor) return;
    // A document this editor emitted is already what it renders, so the common
    // per-keystroke path can stop on the identity and never re-serialize the
    // whole manuscript for comparison.
    if (document === lastEmittedDocument.current) return;
    // Sections live beside the ProseMirror content, so compare only the tree
    // the editor owns. A page-setup change must not be read as a text edit.
    const incoming = JSON.stringify(document.content);
    if (incoming === JSON.stringify(editor.getJSON().content)) {
      lastEmittedDocument.current = document;
      return;
    }
    lastEmittedDocument.current = document;
    // Document sync mirrors state that is already saved, such as a rejected
    // revision. It is not an edit, so it must not become an undo step.
    editor
      .chain()
      .setContent(document, { emitUpdate: false })
      .setMeta("addToHistory", false)
      .run();
  }, [document, editor]);

  useEffect(() => {
    editor?.setEditable(editable);
  }, [editable, editor]);

  useEffect(() => {
    editor?.commands.setMeta("comments", comments);
  }, [comments, editor]);

  // Selecting a thread in the Review panel marks the range it refers to and
  // brings a highlight that sits outside the visible page area back into view.
  // ProseMirror rebuilds comment spans on every edit, so the active class is
  // repainted from a transaction listener instead of being set once.
  useEffect(() => {
    if (!editor) return;
    const root = editor.view.dom;
    paintActiveComment(root, activeCommentId);
    if (!activeCommentId) return;
    const paint = () => paintActiveComment(root, activeCommentId);
    editor.on("transaction", paint);
    const scroller = root.closest<HTMLElement>(".visual-editor-scroll");
    if (scroller) revealCommentMark(root, scroller, activeCommentId);
    return () => {
      editor.off("transaction", paint);
    };
  }, [editor, activeCommentId, commentReveal]);

  useEffect(() => {
    if (!editor) return;
    setRevisionMarks(editor, revisions);
  }, [editor, revisions]);

  useEffect(() => {
    if (!editor) return;
    setLineSpacing(editor, settings.lineSpacing);
  }, [editor, settings.lineSpacing]);

  useEffect(() => {
    if (!editor) return;
    setTocTitle(editor, settings.title);
  }, [editor, settings.title]);

  useEffect(() => {
    if (!editor) return;
    setTocDocumentClass(editor, settings.documentClass);
  }, [editor, settings.documentClass]);

  useEffect(() => {
    if (!editor) return;
    setGeneratedToc(editor, settings.includeToc);
  }, [editor, settings.includeToc]);

  useEffect(() => {
    if (!editor) return;
    editor.setOptions({
      editorProps: {
        ...editor.options.editorProps,
        attributes: editorAttributes(settings.spellcheck),
      },
    });
  }, [editor, settings.spellcheck]);

  useEffect(() => {
    if (!editor) return;
    const dom = editor.view.dom as HTMLElement;
    const sheet = dom.closest<HTMLElement>(".paper-sheet");
    if (!sheet) {
      setPageCount(1);
      onPageCountChange(1);
      return;
    }
    let frame = 0;
    let settle = 0;
    let gapsApplied = false;
    // Page snapping and line gaps move the text after ProseMirror has already
    // scrolled to the caret, so a paste lands below the visible area. Follow the
    // caret once the page layout has settled after an edit.
    let followCaret = false;
    // In a two-column layout a column break stays inside the page, so it never
    // claims one; the page and continuous breaks do. One column has no second
    // column to start, so the exporter's \columnbreak becomes a page break and
    // the sheet has to show that page.
    const pageBreakSelector =
      settings.columns === "two"
        ? "[data-page-break], [data-continuous-break], [data-section-break]"
        : "[data-page-break], [data-column-break], [data-continuous-break], [data-section-break]";
    // Blocks nudged down when they do not fit inside a page's text area, so no
    // line or heading is left in the top or bottom margin. The rules live in a
    // style element because ProseMirror re-renders text nodes and would drop
    // inline padding, and padding is used because sibling margins collapse.
    const snapStyle = window.document.createElement("style");
    window.document.head.appendChild(snapStyle);
    const snapScope = `data-page-snap-${Math.random().toString(36).slice(2)}`;
    dom.setAttribute(snapScope, "");
    const snapSelector = `.sentence-editor[${snapScope}]`;
    const basePadding = new Map<number, number>();
    const snapShifts = new Map<number, number>();
    // Row padding that starts a table row on the next page. Keyed by the table
    // wrapper's child index, then by the row's index among its section's rows.
    const tableShifts = new Map<number, Map<number, RowSnap>>();
    // Picture heights in layout pixels, lowered so a captioned figure still
    // fits one page's text area and can be moved as a unit.
    const imageCaps = new Map<number, number>();
    const applySnap = () => {
      snapStyle.textContent = [
        ...Array.from(snapShifts).map(
          ([index, shift]) =>
            `${snapSelector} > :nth-child(${index + 1}) { padding-top: ${(basePadding.get(index) ?? 0) + shift}px; }`,
        ),
        ...Array.from(imageCaps).map(
          ([index, cap]) =>
            `${snapSelector} > :nth-child(${index + 1}) img { max-height: ${cap}px; }`,
        ),
        ...Array.from(tableShifts).flatMap(([index, rows]) =>
          Array.from(rows.values()).map(
            (row) =>
              `${snapSelector} > :nth-child(${index + 1}) ${row.section} > tr:nth-child(${row.row + 1}) > * { padding-top: ${row.base + row.shift}px; }`,
          ),
        ),
      ].join("\n");
    };
    const resetSnap = () => {
      basePadding.clear();
      snapShifts.clear();
      imageCaps.clear();
      tableShifts.clear();
      snapStyle.textContent = "";
    };
    const snapBlock = (block: HTMLElement, index: number, shift: number) => {
      if (!basePadding.has(index)) {
        basePadding.set(index, parseFloat(getComputedStyle(block).paddingTop) || 0);
      }
      snapShifts.set(index, (snapShifts.get(index) ?? 0) + shift);
      // Moving this block shifts every block after it, so their snap padding was
      // measured against a layout that no longer exists. Drop it and let the
      // next pass place them again from their new position.
      for (const key of Array.from(snapShifts.keys())) {
        if (key > index) snapShifts.delete(key);
      }
      for (const key of Array.from(imageCaps.keys())) {
        if (key > index) imageCaps.delete(key);
      }
      for (const key of Array.from(tableShifts.keys())) {
        if (key > index) tableShifts.delete(key);
      }
      applySnap();
    };
    // ProseMirror's table node view wraps the table in a DIV, so a table taller
    // than a page is not a text block that could be moved or split by line. Pad
    // the rows that would cross a page edge instead, which keeps every row's
    // text inside its page and the rule in the blank space above the row.
    const snapTableRows = (block: HTMLElement, index: number) => {
      const table = block.querySelector("table");
      if (!table) return false;
      const rows = Array.from(table.querySelectorAll("tr")) as HTMLElement[];
      if (rows.length === 0) return false;
      const sheetRect = sheet.getBoundingClientRect();
      const planned = pageRowShifts(
        rows.map((row) => {
          const rect = row.getBoundingClientRect();
          return {
            top: (rect.top - sheetRect.top) / zoom,
            bottom: (rect.bottom - sheetRect.top) / zoom,
          };
        }),
        geometry,
      );
      if (planned.length === 0) return false;
      let shifted = false;
      for (const { row, shift } of planned) {
        const element = rows[row];
        const section = element.parentElement;
        const cell = element.firstElementChild as HTMLElement | null;
        if (!section || !cell) continue;
        let snaps = tableShifts.get(index);
        if (!snaps) {
          snaps = new Map();
          tableShifts.set(index, snaps);
        }
        const existing = snaps.get(row);
        if (existing) {
          existing.shift += shift;
        } else {
          snaps.set(row, {
            shift,
            base: parseFloat(getComputedStyle(cell).paddingTop) || 0,
            section: section.tagName.toLowerCase(),
            row: Array.from(section.children).indexOf(element),
          });
        }
        shifted = true;
      }
      if (shifted) applySnap();
      return shifted;
    };
    const snapToPages = () => {
      if (settings.columns === "two") {
        // Two columns flow sideways, so the single-column page maths (gaps at
        // page edges, one page per sheet height) cannot apply. No gaps; the page
        // count comes from the stacked height over the two columns. Measure with
        // the column height lifted out of the way first: a column box clips its
        // content, so a real height would report one page no matter how long the
        // document is.
        setPageGaps(editor.view, []);
        // Measure the flow as one column of unbounded height: that is the height
        // the text needs, and two columns halve it. Summing block heights misses
        // the margins between them and over-counted the pages.
        const columnBox = editor.view.dom as HTMLElement;
        columnBox.style.setProperty("--two-col-height", "auto");
        columnBox.style.columnCount = "1";
        const flow = columnBox.scrollHeight;
        columnBox.style.columnCount = "";
        const pages = Math.max(1, Math.ceil(flow / (2 * geometry.contentHeight)));
        columnBox.style.setProperty("--two-col-height", `${pages * geometry.contentHeight}px`);
        setPageCount(pages);
        onPageCountChange(pages);
        return;
      }
      resetSnap();
      const sheetRect = sheet.getBoundingClientRect();
      const zoom = sheet.offsetHeight ? sheetRect.height / sheet.offsetHeight : 1;
      // Keep the child index so the generated :nth-child rules keep pointing at
      // the same block when page-break wrappers sit among them.
      const blocks = Array.from(dom.children) as HTMLElement[];
      // The picture alone is capped at the text block's height, so a caption
      // pushes the figure past one page and it would be drawn across the page
      // edge: too tall to move whole and not split by line gaps. Shrink the
      // picture by the caption's height so the figure fits a page again.
      blocks.forEach((block, index) => {
        if (!(block instanceof HTMLElement) || block.tagName !== "FIGURE") return;
        const image = block.querySelector("img");
        if (!image) return;
        const excess = block.offsetHeight - geometry.contentHeight;
        const cap = image.clientHeight - excess;
        if (excess > 0 && cap > 0) imageCaps.set(index, Math.floor(cap));
      });
      if (imageCaps.size > 0) applySnap();
      // A nudge is padding, so it moves the content but not the border box.
      // Measure the content box: otherwise a shifted block still reports its
      // old position and collects another shift on every pass.
      const contentBox = (block: HTMLElement) => {
        const padding = parseFloat(getComputedStyle(block).paddingTop) || 0;
        return {
          top: offsetWithin(block, sheet) + padding,
          height: block.offsetHeight - padding,
        };
      };
      // Bottom of the page's text area, i.e. where the bottom margin starts.
      const contentBottomLimit = (top: number) =>
        (Math.floor(Math.max(0, top) / geometry.height) + 1) * geometry.height - geometry.margin;
      // Top of the text area on the page after the one that holds `top`.
      const nextPageTopMargin = (top: number) =>
        (Math.floor(Math.max(0, top) / geometry.height) + 1) * geometry.height + geometry.margin;
      // The last heading of a run is the one that introduces the body below
      // it; an explicit page break or an empty block after the run is no body.
      const headingGroup = (heading: HTMLElement) => {
        let last = heading;
        let body = heading.nextElementSibling as HTMLElement | null;
        while (body && /^H[1-3]$/.test(body.tagName)) {
          last = body;
          body = body.nextElementSibling as HTMLElement | null;
        }
        if (body && (isPageBoundary(body) || !body.textContent?.trim())) {
          body = null;
        }
        return { last, body };
      };
      // A block taller than one page is split at the page edges. Inserting a
      // gap between two lines keeps the model as one paragraph while moving the
      // rest of the text to the next page's top margin. A heading that has to
      // move to the next page gets one gap before its first line, so it carries
      // no page-sized top padding and its spacing to the next heading stays.
      const gappedBlocks = new Set<HTMLElement>();
      const planGaps = () => {
        const gaps: Array<{ pos: number; height: number }> = [];
        let gapShift = 0;
        gappedBlocks.clear();
        for (const block of blocks) {
          if (!(block instanceof HTMLElement) || isPageBoundary(block)) continue;
          const tag = block.tagName;
          // Lists and blockquotes hold their text in child blocks, but a long
          // one still has to be split at the page edges like a paragraph.
          if (!/^(P|H[1-3]|UL|OL|BLOCKQUOTE)$/.test(tag)) continue;
          if (/^H[1-3]$/.test(tag) && block.offsetHeight <= geometry.contentHeight) {
            const lines = textLines(block, zoom);
            if (lines.length === 0) continue;
            const top = offsetWithin(block, sheet);
            const box = contentBox(block);
            const contentTop = box.top + gapShift;
            // A line that would cross a page edge, or a heading that would be
            // left alone at the foot of a page instead of sharing it with the
            // body it introduces, starts on the next page's text area.
            let move = pageLineGaps(
              lines.map((line) => ({
                top: line.top + top + gapShift,
                bottom: line.bottom + top + gapShift,
              })),
              top + gapShift,
              top + block.offsetHeight + gapShift,
              geometry,
            ).length > 0;
            if (!move) {
              const { last, body } = headingGroup(block);
              if (body) {
                const lastBox = contentBox(last);
                const lastTop = lastBox.top + gapShift;
                const lastPageTop =
                  Math.floor(Math.max(0, lastTop) / geometry.height) * geometry.height;
                const bodyBox = contentBox(body);
                const bodyTop = bodyBox.top + gapShift;
                const bodyPageTop =
                  Math.floor(Math.max(0, bodyTop) / geometry.height) * geometry.height;
                const bodyFits = bodyBox.height <= geometry.contentHeight;
                const headingRun = lastBox.top + lastBox.height - box.top;
                // The run moves as a whole while the page can hold all of it
                // with the body; otherwise only the last heading keeps with it.
                const groupFits =
                  headingRun + (bodyFits ? bodyBox.height : 0) <= geometry.contentHeight;
                const keeperPageTop = groupFits
                  ? Math.floor(Math.max(0, contentTop) / geometry.height) * geometry.height
                  : lastPageTop;
                if (!bodyFits) {
                  // A body taller than a page cannot move as a whole, so its
                  // line gaps can push the first line onto the next page while
                  // its box stays where it was. The page that holds that first
                  // line is the one the heading has to share.
                  const first = textLines(body, zoom)[0];
                  const firstTop = offsetWithin(body, sheet) + (first?.top ?? 0) + gapShift;
                  const firstPageTop =
                    Math.floor(Math.max(0, firstTop) / geometry.height) * geometry.height;
                  move = lastPageTop !== keeperPageTop || firstPageTop !== lastPageTop;
                } else if (groupFits || block === last) {
                  move =
                    lastPageTop !== keeperPageTop ||
                    bodyPageTop !== lastPageTop ||
                    bodyTop + bodyBox.height > contentBottomLimit(bodyTop);
                }
              }
            }
            if (move) {
              const shift = Math.round(nextPageTopMargin(contentTop) - contentTop);
              const pos = shift > 0 ? lineStartPosition(editor.view, lines[0]) : null;
              if (pos !== null) {
                gaps.push({ pos, height: shift });
                gappedBlocks.add(block);
                gapShift += shift;
              }
            }
            continue;
          }
          if (block.offsetHeight <= geometry.contentHeight) continue;
          const lines = textLines(block, zoom);
          const top = offsetWithin(block, sheet);
          const planned = pageLineGaps(
            lines.map((line) => ({
              top: line.top + top + gapShift,
              bottom: line.bottom + top + gapShift,
            })),
            top + gapShift,
            top + block.offsetHeight + gapShift,
            geometry,
          );
          let applied = false;
          for (const gap of planned) {
            const pos = lineStartPosition(editor.view, lines[gap.line]);
            if (pos === null) continue;
            gaps.push({ pos, height: gap.height });
            applied = true;
          }
          if (applied) gappedBlocks.add(block);
          gapShift += planned.reduce((total, gap) => total + gap.height, 0);
        }
        return gaps;
      };
      for (let pass = 0; pass <= blocks.length * 2 + 8; pass += 1) {
        // Plan from the unsplit layout, then apply the gaps before checking the
        // blocks that still move as a whole.
        if (gapsApplied) {
          setPageGaps(editor.view, []);
          gapsApplied = false;
        }
        const gaps = planGaps();
        if (gaps.length > 0) {
          setPageGaps(editor.view, gaps);
          gapsApplied = true;
        }
        let moved = false;
        // Tables are wrapped in a DIV by ProseMirror's table node view, so they
        // are not split by line gaps: move their rows to the next page instead.
        for (let index = 0; index < blocks.length; index += 1) {
          const block = blocks[index];
          if (!(block instanceof HTMLElement) || isPageBoundary(block)) continue;
          if (block.offsetHeight <= geometry.contentHeight) continue;
          if (snapTableRows(block, index)) moved = true;
        }
        if (moved) break;
        for (let index = 0; index < blocks.length; index += 1) {
          const block = blocks[index];
          if (!(block instanceof HTMLElement) || isPageBoundary(block)) continue;
          // Blocks already split by a line gap sit where the gap put them.
          if (gappedBlocks.has(block)) continue;
          const box = contentBox(block);
          // Tall blocks are handled by their line gaps, not by moving them.
          if (box.height > geometry.contentHeight) continue;
          // Blocks move whole: a block either fits inside the current page's
          // text area or starts at the top margin of the next page, so no line
          // is ever cut at a page edge or left sitting in a margin.
          const overflow = box.top + box.height > contentBottomLimit(box.top);
          if (!overflow) continue;
          snapBlock(block, index, nextPageTopMargin(box.top) - box.top);
          moved = true;
          break;
        }
        if (!moved) break;
      }
    };

    const paginate = () => {
      frame = 0;
      const wrappers = Array.from(dom.querySelectorAll<HTMLElement>(pageBreakSelector));
      for (const wrapper of wrappers) wrapper.style.paddingTop = "0px";
      // Measure every break before changing any padding: one break's fill moves
      // all the breaks that follow it.
      const tops = wrappers.map((wrapper) => offsetWithin(wrapper, sheet));
      let shift = 0;
      wrappers.forEach((wrapper, index) => {
        const fill = pageBreakFill(tops[index] + shift, wrapper.offsetHeight, geometry);
        wrapper.style.paddingTop = `${fill}px`;
        shift += fill;
      });
      snapToPages();
      // Pagination changes how tall the sheet is, and the stage around it is
      // what the scroller measures its range from. Reserve the page as it now
      // renders so a page count that lands after a zoom correction cannot leave
      // the range short of the sheet or extending past it.
      const scrollHost = dom.closest<HTMLElement>(".visual-editor-scroll");
      if (scrollHost) reserveSheetInStage(scrollHost);
      // The sheet's min-height is derived from the count, so measure the last
      // block rather than the editor box. Explicit breaks always claim a page.
      const lastBlock = dom.lastElementChild as HTMLElement | null;
      const contentBottom = lastBlock
        ? offsetWithin(lastBlock, sheet) + lastBlock.offsetHeight
        : offsetWithin(dom, sheet);
      const pages = Math.max(
        pageCountFromBottom(contentBottom, geometry),
        wrappers.length + 1,
      );
      setPageCount(pages);
      onPageCountChange(pages);
      if (followCaret) {
        followCaret = false;
        // Only dispatch when the caret actually ended up outside the visible
        // page: an empty transaction per keystroke would re-render the chrome.
        const scroller = dom.closest<HTMLElement>(".visual-editor-scroll");
        if (scroller) {
          const bounds = scroller.getBoundingClientRect();
          const caret = editor.view.coordsAtPos(editor.state.selection.head);
          if (caret.top < bounds.top || caret.bottom > bounds.bottom) {
            // The empty transaction only asks ProseMirror to reveal the
            // selection: its position is now measured after pagination.
            editor.view.dispatch(editor.view.state.tr.scrollIntoView());
          }
        }
      }
    };

    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(paginate);
    };
    // A full pass measures every block, splits tall ones and rewrites their
    // padding, so its cost grows with the document. Doing it between every two
    // keystrokes made typing slower and slower as the manuscript grew. Wait for
    // the typing to settle instead: ProseMirror keeps the caret in view on its
    // own, and the page layout only has to catch up once the burst is over.
    // Resizes and changes to the page geometry still paginate right away.
    const scheduleFollow = () => {
      followCaret = true;
      if (settle) window.clearTimeout(settle);
      settle = window.setTimeout(() => {
        settle = 0;
        schedule();
      }, 200);
    };
    // The editor box grows as text is typed, which is the update above, not a
    // resize: observe it on the same trailing schedule so a line wrap does not
    // pull a full pass into the middle of a burst.
    const observer = new ResizeObserver(scheduleFollow);
    observer.observe(dom);
    // Front matter lives outside the editor but still consumes the first page.
    observer.observe(sheet);
    schedule();
    editor.on("update", scheduleFollow);
    window.addEventListener("resize", schedule);

    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      if (settle) window.clearTimeout(settle);
      editor.off("update", scheduleFollow);
      window.removeEventListener("resize", schedule);
      observer.disconnect();
      resetSnap();
      snapStyle.remove();
      dom.removeAttribute(snapScope);
      for (const wrapper of dom.querySelectorAll<HTMLElement>(pageBreakSelector)) {
        wrapper.style.paddingTop = "";
      }
    };
  }, [editor, geometry.height, geometry.margin, comments, settings.columns, onPageCountChange]);

  // The zoom scale lives on the scroller, next to the stage that reserves the
  // scaled sheet size and the scroll correction that measures it. Keeping both
  // in one commit means a zoom change can never update the transform without
  // also updating the scrollable range it has to be clamped against.
  const paperStyle = {
    "--editor-zoom": zoom / 100,
    // Every page is tinted because the sheet paints one background behind all
    // page heights; the default token is the white --paper itself.
    "--paper-background": pageColorCss(settings.pageColor),
    "--paper-font": PAGE_FONTS[settings.fontFamily],
    "--paper-mono": PAGE_MONO,
    "--paper-line-height": `${typeset.baseline}px`,
    "--paper-width": `${geometry.width}px`,
    "--paper-height": `${geometry.height}px`,
    "--paper-content-height": `${geometry.contentHeight}px`,
    // Two columns fill the first column to the page height before starting the
    // second, exactly as LaTeX does; balancing would split a short document
    // across both columns and make the editor disagree with the PDF.
    "--two-col-height":
      settings.columns === "two" ? `${pageCount * geometry.contentHeight}px` : "auto",
    "--paper-margin": `${geometry.margin}px`,
    // The text block is the paper width minus the class's margins; the padding
    // is whatever centres that block on the sheet, so the sheet itself keeps
    // the paper's whole-pixel width the page rules are drawn at.
    "--paper-pad-x": `${(geometry.width - typeset.textWidth) / 2}px`,
    "--paper-pad-top": `${typeset.padTop}px`,
    "--paper-front-top": `${typeset.title.top}px`,
    "--paper-font-size": `${typeset.body}px`,
    "--paper-indent": typeset.indentParagraphs ? `${typeset.indent}px` : "0px",
    "--paper-word-spacing": `${typeset.wordSpace}px`,
    "--paper-small-size": `${typeset.small}px`,
    "--paper-small-lh": `${typeset.smallBaseline}px`,
    "--paper-large-size": `${typeset.large}px`,
    "--paper-large-lh": `${typeset.largeBaseline}px`,
    "--paper-title-size": `${typeset.hugeSize}px`,
    "--paper-title-lh": `${typeset.hugeSizeBaseline}px`,
    "--paper-title-gap": `${typeset.title.toAuthor}px`,
    "--paper-abstract-heading-gap": `${typeset.abstractHeadingGap}px`,
    "--paper-author-gap": `${typeset.title.toAuthor}px`,
    "--paper-affiliation-gap": `${typeset.title.toAffiliation}px`,
    "--paper-block-after": `${typeset.title.toBlock}px`,
    "--paper-body-gap": `${typeset.bodyGap}px`,
    "--paper-abstract-margin": `${typeset.abstract.margin}px`,
    "--paper-abstract-indent": `${typeset.abstract.indent}px`,
    "--paper-h1-size": `${typeset.headings[1].size}px`,
    "--paper-h1-lh": `${typeset.headings[1].baseline}px`,
    "--paper-h1-before": `${typeset.headings[1].before}px`,
    "--paper-h1-after": `${typeset.headings[1].after}px`,
    "--paper-h1-weight": String(typeset.headings[1].weight),
    "--paper-h1-style": typeset.headings[1].italic ? "italic" : "normal",
    "--paper-h2-size": `${typeset.headings[2].size}px`,
    "--paper-h2-lh": `${typeset.headings[2].baseline}px`,
    "--paper-h2-before": `${typeset.headings[2].before}px`,
    "--paper-h2-after": `${typeset.headings[2].after}px`,
    "--paper-h2-weight": String(typeset.headings[2].weight),
    "--paper-h2-style": typeset.headings[2].italic ? "italic" : "normal",
    "--paper-h3-size": `${typeset.headings[3].size}px`,
    "--paper-h3-lh": `${typeset.headings[3].baseline}px`,
    "--paper-h3-before": `${typeset.headings[3].before}px`,
    "--paper-h3-after": `${typeset.headings[3].after}px`,
    "--paper-h3-weight": String(typeset.headings[3].weight),
    "--paper-h3-style": typeset.headings[3].italic ? "italic" : "normal",
    "--paper-list-margin": `${typeset.list.margin[0]}px`,
    "--paper-list-margin-2": `${typeset.list.margin[1]}px`,
    "--paper-list-margin-3": `${typeset.list.margin[2]}px`,
    "--paper-list-itemsep": `${typeset.list.itemsep}px`,
    "--paper-list-topsep": `${typeset.list.topsep}px`,
    "--paper-table-colsep": `${typeset.table.colsep}px`,
    "--paper-table-rule": `${typeset.table.rule}px`,
    "--para-before": `${settings.paragraphSpaceBefore ?? 0}pt`,
    "--para-after": `${typeset.parskip}px`,
    "--sentence-page-count": pageCount,
  } as CSSProperties;

  return (
    <div
      className="visual-editor-scroll"
      style={paperStyle}
      ref={scrollRef}
      onScroll={() => {
        scrollTopRef.current = scrollRef.current?.scrollTop ?? 0;
        scrollLeftRef.current = scrollRef.current?.scrollLeft ?? 0;
      }}
    >
      <div className="paper-stage">
        <div className="paper-stack" aria-hidden="true" />
        <article
          className={`paper-sheet${settings.columns === "two" ? " paper-two-column" : ""}`}
          style={paperStyle}
          onMouseDown={(event) => {
            // A click on the paper itself — the bottom margin, the space beside
            // the columns — is not part of the document and ProseMirror never
            // sees it. Word puts the caret at the nearest text: start when the
            // click is above the first line, end otherwise.
            const view = editor?.view;
            if (
              !view ||
              view.dom.contains(event.target as Node) ||
              titleRef.current?.contains(event.target as Node)
            ) {
              return;
            }
            const first = view.dom.querySelector("p, h1, h2, h3, table, figure");
            const above = first ? event.clientY < first.getBoundingClientRect().top : false;
            const pos = above ? 0 : Math.max(0, view.state.doc.content.size - 1);
            const near = TextSelection.near(view.state.doc.resolve(pos), above ? 1 : -1);
            // Without this the browser moves focus on mouseup and the caret we
            // just placed is gone before the first keystroke.
            event.preventDefault();
            view.dispatch(view.state.tr.setSelection(near).scrollIntoView());
            view.focus();
          }}
        >
        {showFrontMatter ? (
          <header className="paper-frontmatter">
            <h1
              ref={titleRef}
              contentEditable={editable}
              suppressContentEditableWarning
              spellCheck
              role="textbox"
              aria-label="Document title"
              // An empty title collapses to nothing; keep a line to click on.
              style={
                settings.title.trim() || titleEditing
                  ? undefined
                  : { minHeight: "var(--paper-title-lh, 29.33px)" }
              }
              onFocus={() => setTitleEditing(true)}
              onInput={(event) =>
                onTitleChange((event.currentTarget.textContent ?? "").replace(/\s+/g, " "))
              }
              // Enter ends the title instead of splitting it: the caret moves to
              // the first body paragraph, as it does at the end of a Word title.
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.ctrlKey || event.metaKey || event.altKey) return;
                event.preventDefault();
                const view = editor?.view;
                if (!view) return;
                // The body can open with a blank paragraph and a section heading;
                // skip both so the caret lands where the prose starts.
                const doc = view.state.doc;
                let pos = 0;
                doc.forEach((node, offset) => {
                  const prose = node.type.name !== "heading" && node.textContent.trim();
                  if (!pos && prose) pos = offset + 1;
                });
                view.dispatch(
                  view.state.tr.setSelection(TextSelection.near(doc.resolve(pos), 1)).scrollIntoView(),
                );
                view.focus();
              }}
              onBlur={(event) => {
                const title = (event.currentTarget.textContent ?? "").replace(/\s+/g, " ").trim();
                event.currentTarget.textContent = title;
                setTitleEditing(false);
                if (title !== settings.title) onTitleChange(title);
              }}
            />
            {settings.subtitle.trim() ? <p className="paper-subtitle">{settings.subtitle}</p> : null}
            {authors.length > 0 ? <p className="paper-authors">{authors.join("  ·  ")}</p> : null}
            {settings.affiliation.trim() || settings.email.trim() ? (
              <p className="paper-affiliation">
                {settings.affiliation.trim()}
                {settings.affiliation.trim() && settings.email.trim() ? "  ·  " : ""}
                {settings.email.trim()}
              </p>
            ) : null}
            {settings.abstract.trim() ? (
              <section className="paper-abstract">
                <strong>Abstract</strong>
                <p>{settings.abstract}</p>
              </section>
            ) : null}
          </header>
        ) : null}
        <EditorContent editor={editor} className="paper-editor-content" />
        </article>
      </div>
    </div>
  );
}
