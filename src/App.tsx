import type { Editor } from "@tiptap/react";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { Eye, FolderOpen, Save, X } from "lucide-react";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import CloneProjectDialog from "./components/CloneProjectDialog";
import ArxivExportDialog from "./components/ArxivExportDialog";
import BibliographyDialog from "./components/BibliographyDialog";
import GitHubAuthDialog from "./components/GitHubAuthDialog";
import FindBar from "./components/FindBar";
import GitPanel from "./components/GitPanel";
import IconButton from "./components/IconButton";
import DateFieldDialog from "./components/DateFieldDialog";
import InputDialog from "./components/InputDialog";
import Inspector from "./components/Inspector";
import MathDialog from "./components/MathDialog";
import NewProjectDialog from "./components/NewProjectDialog";
import PdfPreview from "./components/PdfPreview";
import Ribbon from "./components/Ribbon";
import Sidebar, { type SidebarPanel } from "./components/Sidebar";
import SourceEditor, { type SourceHistory } from "./components/SourceEditor";
import StartScreen, { type RecentProject } from "./components/StartScreen";
import StatisticsDialog from "./components/StatisticsDialog";
import StatusBar from "./components/StatusBar";
import TopBar from "./components/TopBar";
import WorkspaceTabs, {
  WORKSPACE_PANEL_ID,
  workspaceTabId,
  type WorkspaceTabInfo,
} from "./components/WorkspaceTabs";
import {
  findDocumentMatches,
  findTextRanges,
  replaceDocumentMatches,
  replaceTextMatches,
  revealFindMatch,
  setFindHighlight,
} from "./editor/find";
import { resetEditorHistory } from "./editor/history";
import { toggleList } from "./editor/listToggle";
import { countSectionBreaks, sectionIndexAt as sectionIndexInDoc } from "./editor/sectionBreaks";
import { selectionHasText } from "./editor/selection";
import {
  createWelcomeDocument,
  DEFAULT_SETTINGS,
  DEMO_DOCUMENT,
  EMPTY_GIT_STATE,
} from "./lib/defaults";
import {
  addBibliographyEntry,
  parseBibliography,
  removeBibliographyEntry,
  updateBibliographyEntry,
  type BibliographyDraft,
  type BibliographyEntry,
} from "./lib/bibliography";
import { commentAnchors, normalizeCommentThreads, restoreCommentMarks, restoreThreadComments } from "./lib/comments";
import { nextTabIndex } from "./lib/tabKeys";
import {
  documentToHtml,
  documentToMarkdown,
  type TextExportFormat,
} from "./lib/exporters";
import {
  appendCitationKeys,
  breakNodeType,
  citationKeys,
  completeLinkAddress,
  displayMathSourceAttributes,
  documentEquationLabels,
  documentHasToc,
  documentLabels,
  documentBookmarks,
  documentPlainText,
  documentStatistics,
  documentToLatex,
  hasCitations,
  internalLinkKey,
  isLatexBookmarkTarget,
  isLatexCitationTarget,
  isLatexReferenceTarget,
  latexBookmarkKey,
  latexReferenceTarget,
  latexToDocument,
  LatexParseError,
  normalizeIncludePath,
  normalizeLinkAddress,
  restoreImageSources,
  uniqueImageAssetPath,
  unrepresentableLatexFeatures,
} from "./lib/latex";
import { latexDiff } from "./lib/latexDiff";
import { RECENT_PROJECTS_KEY, writeRecentProjects } from "./lib/recent";
import {
  acceptRevisions,
  pendingRevisions,
  rejectRevisions,
  revisionText,
  trackedShape,
} from "./lib/revisions";
import {
  assetUrl,
  authorizeAsset,
  checkoutBranch,
  chooseArxivDestination,
  chooseBaselineSource,
  chooseExportDestination,
  choosePdfDestination,
  chooseProject,
  commitChanges,
  compareProject,
  compileProject,
  createBranch,
  createProject,
  exportArxivPackage,
  exportPdf,
  exportTextFile,
  fetchRemote,
  getCommitDiff,
  getCommitSource,
  getGitDiff,
  getGitHubSession,
  getGitState,
  importImage,
  isDesktop,
  listProjectIncludeFiles,
  mergeBranch,
  openProject,
  printProject,
  publishGitHubRepository,
  pullRemote,
  pushRemote,
  readCompareSources,
  resolveImageAsset,
  saveProject,
  setRemote,
} from "./lib/tauri";
import type {
  ArxivPackageResult,
  CommentThread,
  CompileResult,
  DocumentNode,
  DocumentStatistics,
  EditorMode,
  GitAuthor,
  GitCommit,
  GitState,
  GitHubAccount,
  ProjectSettings,
  ProjectSnapshot,
  Revision,
  RibbonTab,
  SectionSetup,
  SectionStart,
  SentenceDocument,
  ZoomSetting,
} from "./lib/types";
import {
  DEFAULT_ZOOM_SETTING,
  clampZoomPercent,
  normalizeZoomSetting,
  sameZoomSetting,
  zoomSettingOf,
} from "./lib/zoom";

const EditorSurface = lazy(() => import("./editor/EditorSurface"));

interface Workspace {
  path: string;
  name: string;
  document: SentenceDocument;
  bibliography: string;
  settings: ProjectSettings;
  comments: CommentThread[];
  revisions: Revision[];
  git: GitState;
  // Browser-only: the LaTeX text the workspace was last stored with. The
  // visual model cannot represent hand-written comments, table specs or short
  // captions, so keeping the text here is what lets the source pane come back
  // after a reload with the same content it showed when it said Saved locally.
  source?: string;
}

// Inactive tabs keep their whole snapshot in memory (including un-applied
// source edits) so switching tabs never remounts the editor or loses work.
interface WorkspaceTab extends WorkspaceTabInfo {
  workspace: Workspace;
  source: string;
  sourceDirty: boolean;
  // The visual document the unapplied source draft started from. A visual edit
  // after this point means the draft is older than the visible text.
  sourceDraftDocument: string | null;
}

// A commit picked in the History panel: the visual editor shows that commit's
// document read-only, with its changes against the parent highlighted like
// tracked changes. Built from the repository's .tex, so it needs no change
// tracking and covers commits made in Overleaf or on GitHub.
interface HistoryPreview {
  commitId: string;
  shortId: string;
  message: string;
  revision: Revision;
  document: SentenceDocument;
  settings: ProjectSettings;
}

type DialogState =
  | { kind: "citation"; initialValue?: string; position?: number }
  | { kind: "footnote"; initialValue?: string; initialMark?: string; position?: number }
  | { kind: "endnote"; initialValue?: string; position?: number }
  | { kind: "cross-reference"; initialValue?: string; position?: number }
  | { kind: "index-entry"; initialValue?: string; position?: number }
  | { kind: "dateField"; initialValue?: string; position?: number }
  | { kind: "bookmark"; initialValue?: string; position?: number }
  | {
      kind: "link";
      initialValue: string;
      range?: { from: number; to: number };
      previousSelection?: { from: number; to: number };
      insertAtCaret?: boolean;
      revertOnCancel?: boolean;
      existingLink?: boolean;
      internal?: boolean;
    }
  | { kind: "comment" }
  | { kind: "include-file"; files: string[] }
  | null;

interface MathEditorState {
  display: boolean;
  environment: string;
  latex: string;
  numbered: boolean;
  label: string;
  editing: boolean;
}

interface FindState {
  open: boolean;
  query: string;
  replacement: string;
  showReplace: boolean;
  matchCase: boolean;
  wholeWord: boolean;
  current: number;
}

function loadRecent(): RecentProject[] {
  try {
    const value = JSON.parse(localStorage.getItem(RECENT_PROJECTS_KEY) ?? "[]") as RecentProject[];
    return Array.isArray(value) ? value.slice(0, 8) : [];
  } catch {
    return [];
  }
}

const BROWSER_WORKSPACE_KEY = "sentence.workspace";
const BROWSER_WORKSPACE_PATH = "browser://workspace";

function loadBrowserWorkspace(): Workspace | null {
  if (isDesktop) return null;
  try {
    const raw = localStorage.getItem(BROWSER_WORKSPACE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Partial<Workspace>;
    if (!saved.document || !saved.settings) return null;
    return {
      path: "",
      name: saved.name ?? "Quiet architecture",
      document: saved.document,
      bibliography: saved.bibliography ?? "",
      settings: { ...DEFAULT_SETTINGS, ...saved.settings },
      comments: normalizeCommentThreads(saved.comments),
      revisions: Array.isArray(saved.revisions) ? saved.revisions : [],
      source: typeof saved.source === "string" && saved.source.length > 0 ? saved.source : undefined,
      git: {
        ...EMPTY_GIT_STATE,
        ...saved.git,
        status: { ...EMPTY_GIT_STATE.status, ...saved.git?.status },
      },
    };
  } catch {
    return null;
  }
}

function saveBrowserWorkspace(project: Workspace, source: string): void {
  localStorage.setItem(BROWSER_WORKSPACE_KEY, JSON.stringify({ ...project, path: "", source }));
}

// An unapplied LaTeX draft is not part of the workspace: the workspace always
// holds the visual document, which is what an invalid draft cannot be applied
// to. Keep the draft beside it so leaving the page (where the pagehide flush
// can only save the visual document) does not silently drop the text.
const BROWSER_DRAFT_KEY = "sentence.workspace.draft";

interface BrowserDraft {
  source: string;
  document: string | null;
}

function loadBrowserDraft(): BrowserDraft | null {
  if (isDesktop) return null;
  try {
    const raw = localStorage.getItem(BROWSER_DRAFT_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Partial<BrowserDraft>;
    if (typeof saved.source !== "string" || saved.source.length === 0) return null;
    return { source: saved.source, document: typeof saved.document === "string" ? saved.document : null };
  } catch {
    return null;
  }
}

function saveBrowserDraft(draft: BrowserDraft | null): void {
  // Best effort: a draft that cannot be stored is still in the editor, and
  // storage failures that matter are reported by the workspace autosave.
  try {
    if (draft) localStorage.setItem(BROWSER_DRAFT_KEY, JSON.stringify(draft));
    else localStorage.removeItem(BROWSER_DRAFT_KEY);
  } catch {
    // Nothing to do here; the next workspace save reports a blocked storage.
  }
}

function hydrate(snapshot: ProjectSnapshot): Workspace {
  let settings: ProjectSettings = { ...DEFAULT_SETTINGS, ...snapshot.settings };
  let document = snapshot.document;
  let source: string | undefined;
  const latex = snapshot.latex ?? "";
  // document.tex is the contract. When the file on disk no longer matches what
  // the visual model would generate (a hand edit on GitHub, a pull, a branch
  // checkout), the LaTeX wins so the editor shows it and the next save follows
  // the file instead of overwriting it with the stale sentence.json copy.
  if (latex.trim() && latex !== documentSource(document, settings)) {
    try {
      const parsed = parseSourceDocument(document, latex, settings);
      document = parsed.document;
      settings = parsed.settings;
    } catch {
      // Keep the visual model if the file cannot be read at all.
    }
    source = latex;
  }
  return {
    path: snapshot.path,
    name: snapshot.name,
    document,
    bibliography: snapshot.bibliography ?? "",
    settings,
    comments: normalizeCommentThreads(snapshot.comments),
    revisions: snapshot.revisions ?? [],
    git: { ...EMPTY_GIT_STATE, ...snapshot.git },
    ...(source !== undefined ? { source } : {}),
  };
}

function demoWorkspace(): Workspace {
  const settings = {
    ...DEFAULT_SETTINGS,
    title: "The quiet architecture of a sentence",
    author: "Ada Lovelace\nGrace Hopper",
    affiliation: "Analytical Engine Laboratory",
    email: "ada@example.org",
    abstract:
      "A paper-shaped writing environment should keep the visual page, the LaTeX source, and the submission package aligned. We present a compact workflow for drafting and preparing a manuscript for arXiv.",
    keywords: "document editing, LaTeX, reproducible research",
    primaryCategory: "cs.SE",
    crossListCategories: "cs.DL",
    arxivComment: "Preprint draft",
  };
  return {
    path: "",
    name: "Quiet architecture",
    document: DEMO_DOCUMENT,
    bibliography:
      "@article{sentence2026,\n  author = {Sentence},\n  title = {A Sentence Test},\n  year = {2026}\n}\n",
    settings,
    comments: [
      {
        id: "demo-comment",
        markId: "demo-comment",
        author: "Editor",
        body: "This is the kind of paragraph that benefits from a quieter interface.",
        createdAt: new Date().toISOString(),
        resolved: false,
        replies: [],
      },
    ],
    revisions: [],
    git: {
      ...EMPTY_GIT_STATE,
      isRepository: true,
      status: { ...EMPTY_GIT_STATE.status, branch: "draft/opening" },
      branches: ["main", "draft/opening"],
      history: [
        {
          id: "demo1",
          shortId: "a41c8fd",
          message: "Refine the opening paragraph",
          author: "Mara Voss",
          email: "mara@example.com",
          timestamp: Math.floor(Date.now() / 1000) - 3600,
          parents: [],
        },
        {
          id: "demo2",
          shortId: "0b577e2",
          message: "Create the paper structure",
          author: "Sentence",
          email: "sentence@localhost",
          timestamp: Math.floor(Date.now() / 1000) - 86400,
          parents: ["demo1"],
        },
      ],
    },
  };
}

function joinProjectPath(root: string, relative: string): string {
  // The path goes to a Rust command that canonicalizes it, so it has to use the
  // host separator: Windows builds got backslash paths here and Linux builds
  // were handed `folder\assets\...` that no such file matched, which made the
  // asset authorization fail even though the import itself had succeeded.
  const separator = /^[A-Za-z]:[\\/]/.test(root) || root.includes("\\") ? "\\" : "/";
  const base = root.replace(/[\\/]$/, "");
  return `${base}${separator}${relative.replace(/[\\/]/g, separator)}`;
}

// An image node carries two things: a path LaTeX can find and a src the
// webview can paint. Documents saved from the browser draft hold a data URL
// plus a path that was never written to disk, and a project cloned without its
// assets holds a path with nothing behind it. Reconcile each node against the
// project's real files before the editor shows the document.
async function repairImageAssets(
  document: SentenceDocument,
  projectPath: string,
): Promise<SentenceDocument> {
  if (!isDesktop || !projectPath) return document;
  let changed = false;

  const fix = async (node: DocumentNode): Promise<DocumentNode> => {
    if (node.type !== "image" && node.type !== "inlineImage") return node;
    const attrs = { ...(node.attrs ?? {}) };
    const rawSrc = typeof attrs.src === "string" ? attrs.src : "";
    const rawPath = typeof attrs.path === "string" ? attrs.path : "";
    const isData = rawSrc.startsWith("data:");
    const isUrl = /^(?:asset:|https?:|blob:|file:)/i.test(rawSrc);
    const candidate = rawPath || (!isData && !isUrl ? rawSrc : "");
    let resolved: string | null = candidate
      ? await resolveImageAsset(projectPath, candidate).catch(() => null)
      : null;
    if (!resolved && isData) {
      // The bytes only exist inside the data URL — write the asset now.
      const base64 = rawSrc.split(",")[1] ?? "";
      const name = typeof attrs.alt === "string" && attrs.alt ? attrs.alt : "image.png";
      resolved = await importImage(projectPath, name, base64).catch(() => null);
    }
    if (!resolved) return node;
    const display = assetUrl(projectPath, resolved);
    if (rawPath === resolved && rawSrc === display) return node;
    try {
      await authorizeAsset(joinProjectPath(projectPath, resolved));
    } catch {
      // the asset scope may already cover the file
    }
    changed = true;
    return { ...node, attrs: { ...attrs, path: resolved, src: display } };
  };

  const walk = async (nodes: DocumentNode[] | undefined): Promise<DocumentNode[] | undefined> => {
    if (!nodes) return nodes;
    const out: DocumentNode[] = [];
    for (const node of nodes) {
      const fixed = await fix(node);
      out.push(fixed.content ? { ...fixed, content: (await walk(fixed.content)) ?? [] } : fixed);
    }
    return out;
  };

  const content = await walk(document.content);
  return changed ? { ...document, content: content ?? [] } : document;
}

async function prepareWorkspace(project: Workspace): Promise<Workspace> {
  if (!isDesktop || !project.path) return project;
  const document = await repairImageAssets(project.document, project.path);
  return document === project.document ? project : { ...project, document };
}

function documentSource(document: SentenceDocument, settings: ProjectSettings): string {
  return documentToLatex(document, settings);
}

// LaTeX carries the document body but no visual-only review state, so parse
// the source and put comment marks back on the text they still cover.
function parseSourceDocument(document: SentenceDocument, source: string, settings: ProjectSettings) {
  let parsed;
  let rawBlocks = 0;
  try {
    parsed = latexToDocument(source, settings);
  } catch {
    // Foreign LaTeX — an arXiv paper, a co-author's file — uses constructs this
    // editor does not model. Rather than refuse the whole file, keep those
    // blocks verbatim so nothing is lost; they show as raw LaTeX boxes.
    parsed = latexToDocument(source, settings, true);
    rawBlocks = parsed.document.content.filter((node) => node.type === "rawLatex").length;
  }
  const restored = restoreCommentMarks(parsed.document, commentAnchors(document));
  return {
    ...parsed,
    document: restoreImageSources(restored.document, document),
    detached: restored.detached,
    rawBlocks,
  };
}

function downloadTextFile(fileName: string, content: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function withoutCommentMark(document: SentenceDocument, markId: string): SentenceDocument {
  const strip = (node: DocumentNode): DocumentNode => ({
    ...node,
    ...(node.marks
      ? { marks: node.marks.filter((mark) => !(mark.type === "comment" && mark.attrs?.markId === markId)) }
      : {}),
    ...(node.content ? { content: node.content.map(strip) } : {}),
  });
  return { ...document, content: document.content.map(strip) };
}

// With a collapsed caret Ctrl+K has no text to link, so target the word under
// the caret instead. This gives the shortcut an immediate visible effect.
function wordRangeAtCursor(editor: Editor): { from: number; to: number } | null {
  const { $from, empty } = editor.state.selection;
  if (!empty || !$from.parent.isTextblock) return null;
  const before = $from.nodeBefore?.isText ? $from.nodeBefore.text ?? "" : "";
  const after = $from.nodeAfter?.isText ? $from.nodeAfter.text ?? "" : "";
  const start = before.match(/[\p{L}\p{N}_]*$/u)?.[0].length ?? 0;
  const end = after.match(/^[\p{L}\p{N}_]*/u)?.[0].length ?? 0;
  if (start === 0 && end === 0) return null;
  return { from: $from.pos - start, to: $from.pos + end };
}

// Linking or unlinking leaves the affected text selected, so the next keystroke
// would replace it. Put the caret after the text instead and drop the link from
// the stored marks, so continuing the sentence types plain text.
function caretAfterLink(editor: Editor) {
  const { from, to } = editor.state.selection;
  if (from !== to) editor.chain().focus().setTextSelection(to).run();
  editor.commands.unsetMark("link");
}

// A block atom inserted at the end of the document leaves ProseMirror with a
// node selection, so the next keystroke would replace the block just added.
// Give the caret an empty paragraph after the atom instead.
function caretAfterBlockAtom(editor: Editor) {
  const { selection } = editor.state;
  if (!(selection instanceof NodeSelection) || !selection.node.isBlock) return;
  const position = selection.to;
  editor.chain().focus().insertContentAt(position, { type: "paragraph" }).setTextSelection(position + 1).run();
}

function insertBlockContent(
  editor: Editor | null,
  content: { type: string; attrs?: Record<string, string> },
) {
  if (!editor) return;
  const { selection } = editor.state;
  // Tiptap leaves an inserted block atom node-selected. A following ribbon
  // click would replace that node, so insert at the boundary after it instead.
  if (selection instanceof NodeSelection && selection.node.isBlock) {
    editor.chain().focus().insertContentAt(selection.to, content).run();
  } else {
    editor.chain().focus().insertContent(content).run();
  }
  caretAfterBlockAtom(editor);
}

type PageFurniture =
  | "pageBreak"
  | "columnBreak"
  | "continuousBreak"
  | "toc"
  | "listOfFigures"
  | "listOfTables"
  | "sectionBreak"
  | "includeFile";

function insertPageFurniture(
  editor: Editor | null,
  type: PageFurniture,
  attrs?: Record<string, string>,
) {
  if (!editor) return;
  // Every break type is its own node, so all the branches below (list split,
  // heading, mid-paragraph, plain insert) share the same content.
  const content = attrs ? { type, attrs } : { type };
  const isBreak =
    type === "pageBreak" || type === "columnBreak" || type === "continuousBreak";
  const { $from } = editor.state.selection;
  // Page furniture belongs between top-level blocks. Nested in a quote it
  // exports inside the environment and comes back from source sync as literal
  // text, so put it after the outermost block that holds the caret.
  if ($from.depth > 1) {
    // A break at a top-level list splits the list after the item that holds the
    // caret, so the items below it follow the break instead of staying before
    // it.
    const list = $from.node(1);
    if (isBreak && (list.type.name === "bulletList" || list.type.name === "orderedList")) {
      const items: ProseMirrorNode[] = [];
      list.forEach((item) => items.push(item));
      const index = $from.index(1);
      if (index < items.length - 1) {
        const listPos = $from.before(1);
        const start = Number(list.attrs.start ?? 1);
        const tailAttrs =
          list.type.name === "orderedList"
            ? { ...list.attrs, start: (Number.isSafeInteger(start) && start > 0 ? start : 1) + index + 1 }
            : list.attrs;
        const tr = editor.state.tr.replaceWith(listPos, listPos + list.nodeSize, [
          list.type.create(list.attrs, items.slice(0, index + 1)),
          editor.schema.nodes[type].create(attrs),
          list.type.create(tailAttrs, items.slice(index + 1)),
        ]);
        // The first half keeps the original items (and the caret) in place, so
        // the position before the break still points at the caret's text.
        tr.setSelection(TextSelection.near(tr.doc.resolve($from.pos)));
        editor.view.dispatch(tr.scrollIntoView());
        editor.commands.focus();
        return;
      }
    }
    const caret = $from.pos;
    editor
      .chain()
      .focus()
      .insertContentAt($from.after(1), content)
      .setTextSelection(caret)
      .run();
    return;
  }
  // A block atom inserted mid-heading would split the heading in two. Page
  // furniture belongs between blocks, so put it after the heading instead.
  // At the very start of a heading the user means to push that heading to the
  // next page (a break) or precede the first section (the contents), so put the
  // block before the heading in that one case.
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    if ($from.node(depth).type.name === "heading") {
      const atStart = $from.parentOffset === 0;
      const node = editor.schema.nodes[type].create(attrs);
      const caret = $from.pos + (atStart ? node.nodeSize : 0);
      editor
        .chain()
        .focus()
        .insertContentAt(atStart ? $from.before(depth) : $from.after(depth), content)
        .setTextSelection(caret)
        .run();
      return;
    }
  }
  // A block atom inserted at a caret inside a paragraph splits it in two, which
  // cuts the word under the caret apart. Page furniture belongs between blocks,
  // so put it after the top-level block that holds the caret instead.
  if ($from.depth > 0 && $from.parent.isTextblock && $from.parentOffset > 0 && $from.parentOffset < $from.parent.content.size) {
    const caret = $from.pos;
    editor
      .chain()
      .focus()
      .insertContentAt($from.after(1), content)
      .setTextSelection(caret)
      .run();
    return;
  }
  insertBlockContent(editor, content);
}

// A document's sections are ordered like its breaks: section 0 starts the
// document, and the n-th section-break node opens section n. The caret's
// section is the number of breaks before it.
function sectionBreakCount(editor: Editor | null): number {
  return editor ? countSectionBreaks(editor.state.doc) : 0;
}

function sectionIndexAt(editor: Editor | null): number {
  return editor ? sectionIndexInDoc(editor.state.doc, editor.state.selection.from) : 0;
}

function currentSectionIndex(
  editor: Editor | null,
  document: SentenceDocument,
): number {
  const sections = document.sections;
  if (!sections?.length) return 0;
  // With no break left (an undone insertion), the first entry still sets the
  // opening geometry, so that is the value the page actually prints.
  return sectionBreakCount(editor) === 0
    ? 0
    : Math.min(sectionIndexAt(editor), sections.length - 1);
}

function currentSectionMargins(
  editor: Editor | null,
  document: SentenceDocument,
  settings: ProjectSettings,
): ProjectSettings["margins"] {
  const sections = document.sections;
  if (!sections?.length) return settings.margins;
  const index = currentSectionIndex(editor, document);
  return sections[index]?.margins ?? settings.margins;
}

function currentSectionPageNumbering(
  editor: Editor | null,
  document: SentenceDocument,
): { index: number; start: number | null } | null {
  const sections = document.sections;
  if (!sections?.length) return null;
  const index =
    sectionBreakCount(editor) === 0
      ? 0
      : Math.min(sectionIndexAt(editor), sections.length - 1);
  const start = sections[index]?.pageNumberStart;
  return { index, start: typeof start === "number" ? start : null };
}

function currentSectionStart(
  editor: Editor | null,
  document: SentenceDocument,
): SectionStart {
  const sections = document.sections;
  if (!sections?.length || sectionBreakCount(editor) === 0) return "nextPage";
  const index = Math.min(sectionIndexAt(editor), sections.length - 1);
  return sections[index]?.start ?? "nextPage";
}

function nodePosition(editor: Editor | null, type: string): number | null {
  if (!editor) return null;
  let position: number | null = null;
  editor.state.doc.descendants((node, pos) => {
    if (position !== null) return false;
    if (node.type.name === type) {
      position = pos;
      return false;
    }
    return true;
  });
  return position;
}

function tocNodePosition(editor: Editor | null): number | null {
  return nodePosition(editor, "toc");
}

// A block image inserts at a mid-text caret by splitting the paragraph. Use
// the inline node when the caret is strictly inside a text block so the
// surrounding sentence stays intact; boundaries still insert standalone figures.
function insertImage(editor: Editor | null, attrs: Record<string, string>) {
  if (!editor) return;
  const { $from, empty } = editor.state.selection;
  // A verbatim block accepts text only. An inline image would split it and the
  // rest of the code would leave the environment as prose, so put the figure
  // after the whole block instead and leave the code untouched.
  if ($from.parent.type.name === "codeBlock") {
    editor
      .chain()
      .focus()
      .insertContentAt($from.after($from.depth), { type: "image", attrs })
      .run();
    caretAfterBlockAtom(editor);
    return;
  }
  const insideText =
    empty &&
    $from.parent.isTextblock &&
    $from.parentOffset > 0 &&
    $from.parentOffset < $from.parent.content.size;
  if (insideText) {
    editor.chain().focus().insertContent({ type: "inlineImage", attrs }).run();
    return;
  }
  insertBlockContent(editor, { type: "image", attrs });
}

// Inserting two files that share a name must not reuse one asset path: LaTeX
// refers to each figure by path, so the document's own images claim theirs.
function documentImagePaths(document: SentenceDocument): string[] {
  const paths: string[] = [];
  const collect = (nodes: DocumentNode[] | undefined) => {
    for (const node of nodes ?? []) {
      if (node.type === "image" || node.type === "inlineImage") {
        const path = node.attrs?.path;
        if (typeof path === "string" && path) paths.push(path);
      }
      collect(node.content);
    }
  };
  collect(document.content);
  return paths;
}

// The image export writes a graphic at its own size, so the inserted node has
// to carry the pixel size the source file actually has.
function measureImage(src: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const image = new window.Image();
    image.onload = () =>
      resolve(
        image.naturalWidth > 0 && image.naturalHeight > 0
          ? { width: image.naturalWidth, height: image.naturalHeight }
          : null,
      );
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

export default function App() {
  const [workspace, setWorkspace] = useState<Workspace | null>(loadBrowserWorkspace);
  // A draft left unapplied when the page went away is restored before the first
  // render, so opening Source shows the user's text instead of regenerated
  // LaTeX. Only restore it into a workspace that is actually on screen.
  const [restoredDraft] = useState<BrowserDraft | null>(() => workspace ? loadBrowserDraft() : null);
  // The LaTeX the browser workspace was last saved with. It is kept beside the
  // visual model so a reload can show the same source text instead of
  // regenerating it (which drops hand-written comments and table specs).
  const [restoredSource] = useState<{
    source: string;
    document: string;
    lossFeatures: string[];
  } | null>(() => {
    if (!workspace?.source || restoredDraft) return null;
    return {
      source: workspace.source,
      document: JSON.stringify(workspace.document),
      lossFeatures: unrepresentableLatexFeatures(workspace.source),
    };
  });
  const workspaceRef = useRef<Workspace | null>(workspace);
  const [tabs, setTabsState] = useState<WorkspaceTab[]>([]);
  const tabsRef = useRef<WorkspaceTab[]>(tabs);
  const dirtyRef = useRef(false);
  const [source, setSource] = useState(() => {
    if (restoredDraft) return restoredDraft.source;
    if (restoredSource) return restoredSource.source;
    return workspace ? documentSource(workspace.document, workspace.settings) : "";
  });
  const sourceRef = useRef(source);
  const [sourceFile, setSourceFile] = useState<"document.tex" | "references.bib">("document.tex");
  const [sourceDirty, setSourceDirty] = useState(restoredDraft !== null);
  const sourceDirtyRef = useRef(sourceDirty);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [editorVersion, setEditorVersion] = useState(0);
  // onStateChange fires for every editor transaction, including ones that only
  // move the caret. Bumping a counter there re-rendered the whole app (ribbon,
  // inspector, sidebar, status bar) many times per keystroke; coalescing to one
  // bump per frame keeps the ribbon's active states responsive without paying
  // for a render the user cannot see.
  const editorBumpFrame = useRef<number | null>(null);
  const bumpEditorVersion = useCallback(() => {
    if (editorBumpFrame.current !== null) return;
    editorBumpFrame.current = window.requestAnimationFrame(() => {
      editorBumpFrame.current = null;
      setEditorVersion((version) => version + 1);
    });
  }, []);
  const [mode, setMode] = useState<EditorMode>("visual");
  const [find, setFind] = useState<FindState>({
    open: false,
    query: "",
    replacement: "",
    showReplace: false,
    matchCase: false,
    wholeWord: false,
    current: 0,
  });
  // Split view shows two panes over one Find state. The bar belongs to the pane
  // the user opened it from, so it edits and navigates that pane's text.
  const [findPane, setFindPane] = useState<"visual" | "source">("visual");
  const [ribbonTab, setRibbonTab] = useState<RibbonTab>("Home");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarPanel, setSidebarPanel] = useState<SidebarPanel>("outline");
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [gitOpen, setGitOpen] = useState(false);
  const [statisticsOpen, setStatisticsOpen] = useState(false);
  // Nonprinting formatting marks are a view toggle like Word's Show/Hide ¶:
  // they live in the editor decorations and never in the document or export.
  const [formattingMarks, setFormattingMarks] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  // True while the preview column shows the out-of-band comparison PDF rather
  // than the clean build, so the pane does not offer the clean export.
  const [previewComparison, setPreviewComparison] = useState(false);
  // The editor reports the effective percentage because Page width and Whole
  // page depend on the pane size. The chosen preset/custom value itself lives
  // in workspace.settings.zoom, so it stays in sentence.json but never in the
  // exported LaTeX.
  const [effectiveZoom, setEffectiveZoom] = useState(100);
  const effectiveZoomRef = useRef(100);
  const reportEffectiveZoom = useCallback((percent: number) => {
    effectiveZoomRef.current = percent;
    setEffectiveZoom(percent);
  }, []);
  const zoomSetting = workspace ? zoomSettingOf(workspace.settings) : DEFAULT_ZOOM_SETTING;
  const [dirty, setDirty] = useState(false);
  const [saveState, setSaveState] = useState<"saved" | "dirty" | "saving" | "error">("saved");
  const [compiling, setCompiling] = useState(false);
  const [compileResult, setCompileResult] = useState<CompileResult | null>(null);
  const [arxivOpen, setArxivOpen] = useState(false);
  const [arxivBusy, setArxivBusy] = useState(false);
  const [arxivError, setArxivError] = useState<string | null>(null);
  const [arxivResult, setArxivResult] = useState<ArxivPackageResult | null>(null);
  const [tracking, setTracking] = useState(false);
  const [activeCommentId, setActiveCommentId] = useState<string | null>(null);
  // Selecting the same thread again must still reveal it, so every panel click
  // bumps a counter instead of relying on the id changing.
  const [commentReveal, setCommentReveal] = useState(0);
  const [gitAuthor, setGitAuthor] = useState<GitAuthor>(() => {
    try {
      return JSON.parse(localStorage.getItem("sentence.gitAuthor") ?? "null") ?? { name: "", email: "" };
    } catch {
      return { name: "", email: "" };
    }
  });
  const [githubToken, setGithubToken] = useState<string | null>(null);
  const [githubAccount, setGithubAccount] = useState<GitHubAccount | null>(null);
  const [githubOpen, setGithubOpen] = useState(false);
  const [cloneOpen, setCloneOpen] = useState(false);
  const [pendingClone, setPendingClone] = useState(false);
  const [gitBusy, setGitBusy] = useState(false);
  const [gitDiff, setGitDiff] = useState("");
  const [historyPreview, setHistoryPreview] = useState<HistoryPreview | null>(null);
  const [historyLoadingId, setHistoryLoadingId] = useState<string | null>(null);
  const historyPreviewRef = useRef<HistoryPreview | null>(null);
  historyPreviewRef.current = historyPreview;
  const historyRequest = useRef(0);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [bibliographyEntry, setBibliographyEntry] = useState<BibliographyEntry | null | undefined>(undefined);
  // Search text handed to the Zotero picker when the References panel cannot
  // find the key that was typed.
  const [bibliographySeed, setBibliographySeed] = useState("");
  const [mathEditor, setMathEditor] = useState<MathEditorState | null>(null);
  const mathSubmitted = useRef(false);
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [recent, setRecent] = useState<RecentProject[]>(loadRecent);
  // Mirrors `recent` so the list can be written outside the state updater: a
  // storage failure inside the updater would throw while React renders.
  const recentRef = useRef<RecentProject[]>(recent);
  const [toast, setToast] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  // Bumped whenever the source draft is committed (Apply, autosave, leaving the
  // pane) so the source editor starts a fresh undo step. Applying does not
  // change the textarea's text, so without this the next keystroke would
  // coalesce into the edit that was just applied and one undo would drop both.
  const [sourceUndoBoundary, setSourceUndoBoundary] = useState(0);
  // Bumped by Refresh from visual so the text it replaced stays one undo step
  // in the source editor instead of wiping the stack.
  const [sourceUndoableReplace, setSourceUndoableReplace] = useState(0);
  // The message that autosave reported for an unapplied source draft, so
  // discarding that draft can drop the error with it.
  const draftSaveError = useRef<string | null>(null);
  // The parse error an unapplied draft currently shows in the toast, whether
  // Apply source or an autosave reported it. A later parse that succeeds takes
  // the notice down instead of leaving it up until its timeout expires.
  const draftErrorToast = useRef<string | null>(null);
  // The same parse failure, kept on screen beside the source until the draft is
  // fixed or replaced. The toast times out; the line the user has to repair
  // must not.
  const [sourceParseError, setSourceParseError] = useState<{ message: string; line: number | null } | null>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const findInput = useRef<HTMLInputElement>(null);
  const sourceTextarea = useRef<HTMLTextAreaElement>(null);
  const sourceFileTabs = useRef<HTMLDivElement>(null);
  // Undo history of the source editor, kept here because the editor unmounts
  // whenever the view leaves the LaTeX pane. One stack per file, so switching
  // between document.tex and references.bib does not drop the other file's.
  const sourceHistory = useRef<Record<string, SourceHistory | null>>({});
  // Document the current clean source was last applied from. Re-entering the
  // source view regenerates LaTeX from the document, which would rewrite a
  // hand-written draft (and drop its undo history) even though nothing changed.
  const appliedSourceDocument = useRef<string | null>(restoredSource?.document ?? null);
  // LaTeX text the clean source pane holds. Undoing a draft edit back to
  // exactly this text leaves nothing to apply.
  const appliedSourceText = useRef<string | null>(restoredDraft ? null : source);
  // The visual document as it was when the current LaTeX draft started. If the
  // visual pane is edited before the draft is applied, the draft is older than
  // what the user sees and applying it would silently delete those edits.
  const sourceDraftDocument = useRef<string | null>(restoredDraft?.document ?? null);
  const sourceDraftWarning = useRef(false);
  // Hand-written LaTeX the visual model cannot represent, captured when a draft
  // is applied. Regenerating the source from the visual document drops it, so
  // the next regeneration reports what went missing instead of rewriting the
  // pane without notice. A restored source is lossy by definition when the
  // stored text differs from what the visual model generates.
  const sourceLossFeatures = useRef<string[]>(restoredSource?.lossFeatures ?? []);
  // The visual editor unmounts in the LaTeX view. Keep the caret it had so a
  // citation or footnote inserted after coming back lands where the user was
  // working instead of at the top of the document.
  const visualSelection = useRef<{ from: number; to: number } | null>(null);
  // A switch back to the visual view remounts the editor, which starts without
  // keyboard focus. Ask the effect below to hand it back once it is mounted.
  const focusVisualOnSwitch = useRef(false);
  // Opening the first document unmounts the start screen (or a dialog) and the
  // focused control with it, so the keyboard would restart at the skip link.
  // The writing surface only mounts after the editor chunk loads, so remember
  // that this screen change still owes the keyboard a focus destination.
  const focusOnWorkspaceOpen = useRef(false);
  const hadWorkspace = useRef(workspace !== null);
  const linkSubmitted = useRef(false);
  const changeVersion = useRef(0);
  const revisionBaseline = useRef<SentenceDocument | null>(null);
  const revisionTimer = useRef<number | null>(null);
  // The revision debounce gathers edits for 1.8 s, but a reviewer may open
  // History before it fires. Keep the same pending revision object that the
  // document marks use, so History lists it and Accept/Reject can act on it.
  const liveRevisionRef = useRef<Revision | null>(null);
  // Threads whose comment mark a history step removed. Keeping them lets an
  // undo or redo bring the thread back with the highlight instead of leaving it
  // threadless.
  const undoneCommentThreads = useRef<CommentThread[]>([]);

  useEffect(() => {
    workspaceRef.current = workspace;
  }, [workspace]);

  useEffect(() => {
    if (workspace && !hadWorkspace.current) focusOnWorkspaceOpen.current = true;
    hadWorkspace.current = workspace !== null;
  }, [workspace]);

  useEffect(() => {
    if (!workspace || !focusOnWorkspaceOpen.current) return;
    if (!editor && mode !== "source") return;
    // A user who already tabbed into the new screen keeps their place.
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.isConnected && active !== document.body && active !== document.documentElement) {
      return;
    }
    focusOnWorkspaceOpen.current = false;
    if (mode === "source") sourceTextarea.current?.focus();
    else editor?.commands.focus();
  }, [workspace, editor, mode]);

  useEffect(() => {
    sourceRef.current = source;
  }, [source]);

  useEffect(() => {
    sourceDirtyRef.current = sourceDirty;
  }, [sourceDirty]);

  useEffect(() => {
    if (!sourceDirty) appliedSourceText.current = source;
  }, [source, sourceDirty]);

  useEffect(() => {
    if (find.open) {
      // The Find bar belongs to the pane being entered, so React remounts it
      // there and the query field loses the keyboard. Give it straight back:
      // otherwise the next keystrokes edit the document underneath the open
      // search. This also covers the second pass of this effect when leaving
      // the visual view unmounts the editor and changes its dependency.
      focusVisualOnSwitch.current = false;
      const input = findInput.current;
      if (input) {
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      }
      return;
    }
    if (mode === "source") {
      // A mode switch remounts the textarea, so the caret (and the keyboard
      // focus the source view owns) must be handed back explicitly.
      sourceTextarea.current?.focus();
      return;
    }
    if (!editor || mode !== "visual" || !focusVisualOnSwitch.current) return;
    // Leaving the source pane also remounts the visual editor; without the
    // same handoff focus lands on <body> and the next keystrokes are dropped.
    focusVisualOnSwitch.current = false;
    editor.commands.focus();
  }, [editor, mode]);

  useEffect(() => {
    if (!editor || mode === "source") return;
    const saved = visualSelection.current;
    if (!saved) return;
    visualSelection.current = null;
    const size = editor.state.doc.content.size;
    const from = Math.max(0, Math.min(saved.from, size));
    const to = Math.max(from, Math.min(saved.to, size));
    editor.chain().setTextSelection({ from, to }).run();
  }, [editor, mode]);

  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  useEffect(() => {
    // Best effort: the Git author is an auxiliary setting, so a blocked or
    // full storage must not take the editor and the saved document down.
    try {
      localStorage.setItem("sentence.gitAuthor", JSON.stringify(gitAuthor));
    } catch {
      // The name stays in state for this session.
    }
  }, [gitAuthor]);

  useEffect(() => {
    if (!isDesktop) return;
    void getGitHubSession().then((session) => {
      if (session?.status === "connected" && session.token) {
        setGithubToken(session.token);
        setGithubAccount(session.account);
      }
    }).catch(() => undefined);
  }, []);

  const handleGitHubConnected = useCallback((token: string, account: GitHubAccount) => {
    setGithubToken(token);
    setGithubAccount(account);
    setToast(`Connected to GitHub as ${account.login}.`);
    if (pendingClone) {
      setCloneOpen(true);
      setPendingClone(false);
    }
  }, [pendingClone]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const setTabs = (next: WorkspaceTab[]) => {
    tabsRef.current = next;
    setTabsState(next);
  };

  const replaceTab = (tab: WorkspaceTab) => {
    const current = tabsRef.current;
    const next = current.map((item) => item.path === tab.path ? tab : item);
    setTabs(next.some((item) => item.path === tab.path) ? next : [...next, tab]);
  };

  const setDirtyState = (value: boolean) => {
    dirtyRef.current = value;
    setDirty(value);
  };

  const stashActive = () => {
    if (!isDesktop) return;
    const current = workspaceRef.current;
    if (!current?.path) return;
    replaceTab({
      path: current.path,
      name: current.name,
      workspace: current,
      source: sourceRef.current,
      sourceDirty: sourceDirtyRef.current,
      sourceDraftDocument: sourceDraftDocument.current,
      dirty: dirtyRef.current,
    });
  };

  const markDirty = () => {
    changeVersion.current += 1;
    setDirtyState(true);
    setSaveState("dirty");
    const path = workspaceRef.current?.path;
    if (isDesktop && path && tabsRef.current.some((tab) => tab.path === path && !tab.dirty)) {
      setTabs(tabsRef.current.map((tab) => tab.path === path ? { ...tab, dirty: true } : tab));
    }
  };

  // Zoom is view state: update sentence.json's settings without regenerating
  // the source, so a hand-written draft or a source view is never disturbed by
  // a zoom change. The exported LaTeX is unaffected at every zoom level.
  const applyZoomChange = (change: ZoomSetting | ((current: ZoomSetting) => ZoomSetting)) => {
    const current = workspaceRef.current;
    if (!current) return;
    const previous = zoomSettingOf(current.settings);
    const next = normalizeZoomSetting(
      typeof change === "function" ? change(previous) : change,
    );
    if (sameZoomSetting(previous, next)) return;
    const nextWorkspace: Workspace = {
      ...current,
      settings: { ...current.settings, zoom: next },
    };
    workspaceRef.current = nextWorkspace;
    setWorkspace(nextWorkspace);
    markDirty();
  };

  const stepZoom = (delta: number) => {
    applyZoomChange((current) => ({
      mode: "custom",
      percent: clampZoomPercent(
        Math.round(current.mode === "custom" ? current.percent : effectiveZoomRef.current) + delta,
      ),
    }));
  };

  // A visual edit made after the draft started makes the draft older than the
  // visible text; applying it would silently delete the visual work.
  const sourceDraftConflicts = (document: SentenceDocument, draftDocument: string | null) =>
    draftDocument !== null && draftDocument !== JSON.stringify(document);

  const sourceLossNotice = () => {
    const features = sourceLossFeatures.current;
    if (features.length === 0) return null;
    const list = features.length === 1
      ? features[0]
      : `${features.slice(0, -1).join(", ")} and ${features[features.length - 1]}`;
    return `The visual editor cannot represent ${list}, so the regenerated source drops ${features.length === 1 ? "it" : "them"}.`;
  };

  const warnSourceLoss = () => {
    const notice = sourceLossNotice();
    if (!notice) return;
    sourceLossFeatures.current = [];
    setToast(notice);
  };

  const showDraftError = (error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    draftErrorToast.current = message;
    setSourceParseError({
      message,
      line: error instanceof LatexParseError ? error.line : null,
    });
    setToast(message);
  };

  const clearDraftErrorToast = () => {
    const stale = draftErrorToast.current ?? draftSaveError.current;
    draftErrorToast.current = null;
    setSourceParseError(null);
    // The draft parsed and saved, so a parse notice still on screen is stale
    // even when the ref that recorded it was lost (a save retried from another
    // path, or an earlier recovery that reset the ref). Other messages have
    // their own reason to stay.
    setToast((current) =>
      current !== null && (current === stale || current.startsWith("Invalid LaTeX:")) ? null : current,
    );
  };

  const activateTab = (tab: WorkspaceTab, stashCurrent = true) => {
    if (stashCurrent) stashActive();
    setWorkspace(tab.workspace);
    workspaceRef.current = tab.workspace;
    setSource(tab.source);
    sourceRef.current = tab.source;
    sourceHistory.current = {};
    setSourceFile("document.tex");
    setSourceDirty(tab.sourceDirty);
    sourceDirtyRef.current = tab.sourceDirty;
    appliedSourceText.current = tab.sourceDirty ? null : tab.source;
    sourceDraftDocument.current = tab.sourceDraftDocument;
    sourceDraftWarning.current = false;
    sourceLossFeatures.current = [];
    setDirtyState(tab.dirty);
    setSaveState(tab.dirty ? "dirty" : "saved");
    setSourceParseError(null);
    setCompileResult(null);
    setPreviewComparison(false);
    setVisualPages(null);
    setActiveCommentId(null);
    revisionBaseline.current = null;
    visualSelection.current = null;
    rememberProject(tab.workspace);
  };

  const openTab = (path: string) => {
    if (path === workspaceRef.current?.path) return;
    const tab = tabsRef.current.find((item) => item.path === path);
    if (tab) activateTab(tab);
  };

  const clearWorkspace = () => {
    historyRequest.current += 1;
    setHistoryPreview(null);
    setHistoryLoadingId(null);
    workspaceRef.current = null;
    setWorkspace(null);
    sourceRef.current = "";
    setSource("");
    sourceHistory.current = {};
    sourceDirtyRef.current = false;
    setSourceDirty(false);
    sourceDraftDocument.current = null;
    sourceDraftWarning.current = false;
    sourceLossFeatures.current = [];
    setDirtyState(false);
    setSaveState("saved");
    setSourceParseError(null);
    setCompileResult(null);
    setPreviewComparison(false);
    setVisualPages(null);
    setPreviewOpen(false);
    setGitOpen(false);
    setInspectorOpen(false);
    setActiveCommentId(null);
    revisionBaseline.current = null;
    visualSelection.current = null;
  };

  const rememberProject = (project: Workspace) => {
    const path = project.path || (isDesktop ? "" : BROWSER_WORKSPACE_PATH);
    if (!path) return;
    const next = [
      { path, name: project.name, openedAt: new Date().toISOString() },
      ...recentRef.current.filter((item) => item.path !== path),
    ].slice(0, 8);
    recentRef.current = next;
    setRecent(next);
    writeRecentProjects(next);
  };

  const persistBrowser = (project: Workspace, source = documentSource(project.document, project.settings)): boolean => {
    try {
      saveBrowserWorkspace(project, source);
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setSaveError(message);
      setSaveState("error");
      setToast(message);
      return false;
    }
  };

  const adoptWorkspace = (project: Workspace) => {
    historyRequest.current += 1;
    setHistoryPreview(null);
    setHistoryLoadingId(null);
    const latex = project.source ?? documentSource(project.document, project.settings);
    if (isDesktop && project.path) {
      stashActive();
      replaceTab({
        path: project.path,
        name: project.name,
        workspace: project,
        source: latex,
        sourceDirty: false,
        sourceDraftDocument: null,
        dirty: false,
      });
    }
    setWorkspace(project);
    workspaceRef.current = project;
    setSource(latex);
    sourceRef.current = latex;
    sourceHistory.current = {};
    setSourceFile("document.tex");
    setSourceDirty(false);
    sourceDirtyRef.current = false;
    sourceDraftDocument.current = null;
    sourceDraftWarning.current = false;
    sourceLossFeatures.current = project.source ? unrepresentableLatexFeatures(project.source) : [];
    appliedSourceText.current = latex;
    appliedSourceDocument.current = project.source ? JSON.stringify(project.document) : null;
    setDirtyState(false);
    setSaveState("saved");
    setSaveError(null);
    draftSaveError.current = null;
    setSourceParseError(null);
    setCompileResult(null);
    setPreviewComparison(false);
    setVisualPages(null);
    setActiveCommentId(null);
    revisionBaseline.current = null;
    visualSelection.current = null;
    if (!isDesktop) persistBrowser(project, latex);
    rememberProject(project);
  };

  const persist = async (): Promise<Workspace | null> => {
    let current = workspaceRef.current;
    if (!current) return null;
    const pathAtStart = current.path;
    const stillActive = () => workspaceRef.current?.path === pathAtStart;
    let draftError: string | null = null;
    let draftApplied = false;
    // A visual edit made after the draft started is newer than the draft.
    // Applying the draft here would drop the visible text on the next autosave,
    // so the draft waits for the explicit Apply source.
    const draftConflict = sourceDraftConflicts(current.document, sourceDraftDocument.current);
    if (sourceDirtyRef.current && !draftConflict && !sourceRef.current.includes("<<<<<<<")) {
      try {
        const parsed = parseSourceDocument(current.document, sourceRef.current, current.settings);
        let applied: Workspace = { ...current, document: parsed.document, settings: parsed.settings };
        if (tracking) {
          // Autosave applies the draft without the Apply button, so the edit
          // still has to reach review from here.
          const revision = trackedRevisionFor(revisionBaseline.current ?? current.document, applied.document);
          revisionBaseline.current = applied.document;
          if (revision) applied = { ...applied, revisions: [revision, ...applied.revisions] };
        }
        current = applied;
        sourceLossFeatures.current = unrepresentableLatexFeatures(sourceRef.current);
        if (stillActive()) {
          workspaceRef.current = current;
          setWorkspace(current);
        }
        // The browser keeps the stored draft until the workspace write has
        // actually succeeded, so a blocked write cannot delete the only copy
        // of the edit. Desktop has no stored draft to clear.
        if (isDesktop) {
          setSourceDirty(false);
          sourceDirtyRef.current = false;
          sourceDraftDocument.current = null;
          sourceDraftWarning.current = false;
          // The pane now matches the saved document, so returning from the
          // visual view must keep this text and its undo history instead of
          // regenerating LaTeX (which would drop comments typed in the pane).
          appliedSourceDocument.current = JSON.stringify(current.document);
          // Autosave commits the draft without the Apply button, so the next key
          // still has to start a new undo step rather than extend the old one.
          setSourceUndoBoundary((value) => value + 1);
        } else {
          draftApplied = true;
        }
        setSaveError(null);
        // A previous pass reported this draft's parse error in the toast. Now
        // that the same draft parses and saves, clear that stale notice instead
        // of leaving it up until its timeout expires.
        clearDraftErrorToast();
      } catch (error) {
        // An unapplied draft can be hidden behind the visual editor. Letting
        // that parse block every later autosave would leave visible edits
        // unsaved and drop them on reload, so save the visual document and
        // keep reporting the draft error until it is fixed or discarded.
        draftError = error instanceof Error ? error.message : String(error);
        setSaveError(draftError);
        setSaveState("error");
        showDraftError(error);
      }
    }
    draftSaveError.current = draftError;
    // The revision debounce is longer than this autosave one, so writing the
    // workspace as-is would store the new text without the revision it is
    // waiting for. Fold the pending edit in first: "Saved locally" must never
    // mean a tracked edit is saved but can no longer be reviewed.
    current = withPendingRevision(current);
    if (stillActive() && workspaceRef.current !== current) {
      workspaceRef.current = current;
      setWorkspace(current);
    }
    const versionAtStart = changeVersion.current;
    const sourceDraftAtStart = sourceDraftDocument.current;
    // An invalid or outdated draft is never written; fall back to LaTeX
    // generated from the document that is actually on screen, and keep the
    // draft so the user can still choose Apply source. Otherwise the pane is
    // the source of truth: after a clean draft has been applied it still holds
    // the hand-written comments and table specs the visual model cannot
    // represent, and regenerating here would drop them from the next save.
    const latex = draftError || draftConflict
      ? documentSource(current.document, current.settings)
      : sourceRef.current;
    if (!isDesktop) {
      if (!persistBrowser(current, latex)) return null;
      if (draftApplied) {
        setSourceDirty(false);
        sourceDirtyRef.current = false;
        sourceDraftDocument.current = null;
        sourceDraftWarning.current = false;
        appliedSourceDocument.current = JSON.stringify(current.document);
        // Autosave commits the draft without the Apply button, so the next key
        // still has to start a new undo step rather than extend the old one.
        setSourceUndoBoundary((value) => value + 1);
        saveBrowserDraft(null);
      }
      rememberProject(current);
      setSaveError(draftError);
      if (draftError || draftConflict) {
        setSaveState(draftError ? "error" : "dirty");
      } else {
        setDirtyState(false);
        setSaveState("saved");
      }
      return current;
    }
    if (!current.path) {
      setSaveError(draftError);
      if (draftError || draftConflict) {
        setSaveState(draftError ? "error" : "dirty");
      } else {
        setDirtyState(false);
        setSaveState("saved");
      }
      return current;
    }
    if (stillActive()) setSaveState("saving");
    setSaveError(draftError);
    try {
      const snapshot = await saveProject(
        current.path,
        current.name,
        current.document,
        current.settings,
        latex,
        current.bibliography,
        current.comments,
        current.revisions,
      );
      const updated = hydrate(snapshot);
      // The snapshot's document and settings round-trip through serde_json,
      // which reorders JSON object keys. Adopting them wholesale would make
      // EditorSurface's key-order-sensitive content guard treat the document
      // as new and reset the caret after every autosave. Keep the live
      // objects; take only identity and Git state from the snapshot.
      const merged: Workspace = {
        ...current,
        path: updated.path,
        name: updated.name,
        git: updated.git,
      };
      // A switch or a new edit can happen while saveProject is in flight.
      // Update the saved tab without replacing newer work on screen.
      const changedDuringSave = versionAtStart !== changeVersion.current;
      if (tabsRef.current.some((tab) => tab.path === pathAtStart)) {
        replaceTab({
          path: pathAtStart,
          name: merged.name,
          workspace: merged,
          source: draftError || draftConflict ? sourceRef.current : latex,
          sourceDirty: Boolean(draftError) || draftConflict,
          sourceDraftDocument: draftError || draftConflict ? sourceDraftAtStart : null,
          dirty: Boolean(draftError) || draftConflict || (stillActive() && changedDuringSave && dirtyRef.current),
        });
      }
      if (stillActive()) {
        if (changedDuringSave) {
          const live = workspaceRef.current;
          if (live) {
            const next = { ...live, git: updated.git };
            workspaceRef.current = next;
            setWorkspace(next);
          }
        } else {
          workspaceRef.current = merged;
          setWorkspace(merged);
          if (!draftError && !draftConflict) setDirtyState(false);
          setSaveState(draftError ? "error" : draftConflict ? "dirty" : "saved");
        }
        rememberProject(merged);
      }
      return merged;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setSaveError(message);
      if (stillActive()) setSaveState("error");
      setToast(message);
      return null;
    }
  };

  // Closing a tab must not silently drop its unsaved edits, even when that tab
  // is not the one currently on screen.
  const persistTab = async (tab: WorkspaceTab): Promise<boolean> => {
    if (!isDesktop || !tab.workspace.path) return true;
    // An inactive tab can hold a draft older than its visual text. Applying it
    // on close would delete that text, so the draft needs an explicit choice.
    if (tab.sourceDirty && sourceDraftConflicts(tab.workspace.document, tab.sourceDraftDocument)) {
      setToast("This tab has newer visual edits than its LaTeX draft. Apply source or refresh from visual before closing.");
      return false;
    }
    let workspace = tab.workspace;
    let latex = tab.source;
    if (tab.sourceDirty) {
      try {
        const parsed = parseSourceDocument(workspace.document, tab.source, workspace.settings);
        workspace = { ...workspace, document: parsed.document, settings: parsed.settings };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        setSaveError(message);
        setToast(message);
        return false;
      }
    } else {
      latex = documentSource(workspace.document, workspace.settings);
    }
    setSaveError(null);
    draftSaveError.current = null;
    try {
      const snapshot = await saveProject(
        workspace.path,
        workspace.name,
        workspace.document,
        workspace.settings,
        latex,
        workspace.bibliography,
        workspace.comments,
        workspace.revisions,
      );
      const updated = hydrate(snapshot);
      replaceTab({
        path: tab.path,
        name: updated.name,
        workspace: { ...workspace, path: updated.path, name: updated.name, git: updated.git },
        source: latex,
        sourceDirty: false,
        sourceDraftDocument: null,
        dirty: false,
      });
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setSaveError(message);
      if (workspaceRef.current?.path === tab.path) {
        // This is the tab on screen, so keep the parse failure and its line
        // beside the source after the toast times out, like Apply and autosave.
        showDraftError(error);
        setSaveState("error");
      } else {
        setToast(message);
      }
      return false;
    }
  };

  const closeHistoryPreview = () => {
    historyRequest.current += 1;
    setHistoryPreview(null);
    setHistoryLoadingId(null);
  };

  // Selecting a commit reads its document.tex and its parent's, parses both
  // into the visual model and previews the commit in the editor with the
  // differences highlighted. Clicking the same commit again returns to the
  // current document.
  const selectHistoryCommit = async (commit: GitCommit) => {
    const current = workspaceRef.current;
    if (!current?.path) return;
    if (historyPreviewRef.current?.commitId === commit.id) {
      closeHistoryPreview();
      return;
    }
    const request = ++historyRequest.current;
    setHistoryLoadingId(commit.id);
    try {
      const parentId = commit.parents[0] ?? null;
      const [afterText, beforeText] = await Promise.all([
        getCommitSource(current.path, commit.id),
        parentId ? getCommitSource(current.path, parentId) : Promise.resolve(null),
      ]);
      if (request !== historyRequest.current) return;
      if (afterText === null) {
        setToast("This commit has no document.tex to preview.");
        setHistoryLoadingId(null);
        return;
      }
      const parse = (text: string | null) =>
        text === null
          ? { document: { ...current.document, content: [] }, settings: current.settings }
          : parseSourceDocument(current.document, text, current.settings);
      const before = parse(beforeText).document;
      const parsedAfter = parse(afterText);
      const after = parsedAfter.document;
      const revision: Revision = {
        id: `history-${commit.id}`,
        author: commit.author || "Author",
        createdAt: new Date(commit.timestamp * 1000).toISOString(),
        summary: commit.message.split("\n")[0],
        before: revisionText(before),
        after: revisionText(after),
        beforeDocument: before,
        afterDocument: after,
        accepted: false,
      };
      setHistoryPreview({
        commitId: commit.id,
        shortId: commit.shortId,
        message: commit.message.split("\n")[0],
        revision,
        document: after,
        settings: parsedAfter.settings,
      });
    } catch (error) {
      if (request === historyRequest.current) {
        setToast(error instanceof Error ? error.message : String(error));
      }
    } finally {
      if (request === historyRequest.current) setHistoryLoadingId(null);
    }
  };

  // Clicking the Sentence wordmark leaves the open document and returns to
  // the start screen. Dirty tabs are saved first, like closing them.
  const goHome = async () => {
    stashActive();
    for (const tab of tabsRef.current) {
      if (tab.dirty && !(await persistTab(tab))) return;
    }
    setTabs([]);
    clearWorkspace();
  };

  const closeTab = async (path: string) => {
    const index = tabsRef.current.findIndex((tab) => tab.path === path);
    if (index < 0) return;
    const tab = tabsRef.current[index];
    const wasActive = workspaceRef.current?.path === path;
    if (tab.dirty && !(await persistTab(tab))) return;
    const remaining = tabsRef.current.filter((item) => item.path !== path);
    setTabs(remaining);
    if (!wasActive) {
      const activeIndex = remaining.findIndex((item) => item.path === workspaceRef.current?.path);
      if (activeIndex >= 0) {
        window.requestAnimationFrame(() => document.getElementById(workspaceTabId(activeIndex))?.focus());
      }
      return;
    }
    const next = remaining[Math.min(index, remaining.length - 1)];
    if (next) {
      activateTab(next, false);
      window.requestAnimationFrame(() => document.getElementById(workspaceTabId(remaining.indexOf(next)))?.focus());
    } else {
      clearWorkspace();
    }
  };

  const cycleTab = (step: number) => {
    const ordered = tabsRef.current;
    if (ordered.length < 2) return;
    const index = ordered.findIndex((tab) => tab.path === workspaceRef.current?.path);
    const next = (index + step + ordered.length) % ordered.length;
    openTab(ordered[next].path);
    window.requestAnimationFrame(() => document.getElementById(workspaceTabId(next))?.focus());
  };

  useEffect(() => {
    if (workspace) rememberProject(workspace);
  }, []);

  useEffect(() => {
    if (!dirty || !workspace) return;
    const timer = window.setTimeout(() => {
      void persist();
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [dirty, workspace?.document, workspace?.settings, workspace?.comments, workspace?.revisions, workspace?.bibliography, source]);

  useEffect(() => {
    // The browser workspace keeps only the visual document. Mirror an unapplied
    // draft into its own key, on every keystroke rather than on the autosave
    // debounce, so a navigation away mid-word still has it after coming back.
    if (isDesktop) return;
    saveBrowserDraft(sourceDirty && source ? { source, document: sourceDraftDocument.current } : null);
  }, [source, sourceDirty]);

  const flushRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    // The listener below is registered once, so it must call the latest persist
    // rather than the one from the first render (tracking still off there).
    flushRef.current = () => {
      if (!isDesktop) void persist();
    };
  });

  useEffect(() => {
    // A page reload can happen before the autosave debounce fires. Flush the
    // latest workspace synchronously on the way out so pending edits survive.
    const flushPending = () => flushRef.current();
    window.addEventListener("pagehide", flushPending);
    return () => window.removeEventListener("pagehide", flushPending);
  }, []);

  useEffect(() => {
    // The draft was recovered from a previous page load; say where it is so a
    // reload does not look like it silently dropped it.
    if (restoredDraft) setToast("Restored your unapplied LaTeX draft in the source pane.");
  }, []);

  const handleCreate = async (name: string, parentPath: string) => {
    const document = createWelcomeDocument(name);
    const settings = { ...DEFAULT_SETTINGS, title: name };
    const latex = documentToLatex(document, settings);
    try {
      if (!isDesktop) {
        adoptWorkspace(demoWorkspace());
        return;
      }
      const snapshot = await createProject(parentPath, name, document, settings, latex);
      adoptWorkspace(hydrate(snapshot));
    } catch (error) {
      setToast(error instanceof Error ? error.message : String(error));
    }
  };

  const handleOpenRecent = async (path: string) => {
    if (!isDesktop) {
      adoptWorkspace(loadBrowserWorkspace() ?? demoWorkspace());
      return;
    }
    if (tabsRef.current.some((tab) => tab.path === path)) {
      openTab(path);
      return;
    }
    try {
      const snapshot = await openProject(path);
      const loaded = hydrate(snapshot);
      const prepared = await prepareWorkspace(loaded);
      adoptWorkspace(prepared);
      // A repaired image path only lives in this document so far: mark dirty
      // so the autosave rewrites the .tex with the path that matches the file.
      if (prepared !== loaded) markDirty();
    } catch (error) {
      setToast(error instanceof Error ? error.message : String(error));
    }
  };

  const handleOpen = async () => {
    if (!isDesktop) {
      adoptWorkspace(loadBrowserWorkspace() ?? demoWorkspace());
      return;
    }
    const path = await chooseProject();
    if (path) await handleOpenRecent(path);
  };

  const requestClone = () => {
    if (!isDesktop) {
      setToast("GitHub clone is available in the desktop application.");
      return;
    }
    if (githubToken) {
      setCloneOpen(true);
    } else {
      setPendingClone(true);
      setGithubOpen(true);
    }
  };

  // The pending revision for everything edited since the baseline, or null when
  // the document only differs in ways review does not track (marks, attributes).
  // Both the visual editor and the LaTeX source pane stage their edits through
  // this, so a source edit cannot slip past review.
  const trackedRevisionFor = (baseline: SentenceDocument, after: SentenceDocument): Revision | null => {
    // Compare shape, not just text: a paragraph break with no words is still an
    // edit. Saving it only in the baseline would make a rejection leave the
    // empty paragraph behind.
    if (trackedShape(baseline) === trackedShape(after)) return null;
    return {
      id: crypto.randomUUID(),
      author: gitAuthor.name || workspaceRef.current?.settings.author || "You",
      createdAt: new Date().toISOString(),
      summary: "Tracked edit",
      before: revisionText(baseline),
      after: revisionText(after),
      beforeDocument: baseline,
      afterDocument: after,
      accepted: false,
    };
  };

  // The pending edit, shown as tracked marks while the debounce is still
  // gathering it: waiting 1.8 s would leave the freshly typed text looking
  // unmarked even though tracking is on.
  const liveRevision = useMemo(
    () => (tracking && workspace
      ? trackedRevisionFor(revisionBaseline.current ?? workspace.document, workspace.document)
      : null),
    [tracking, workspace?.document, workspace?.revisions, gitAuthor.name],
  );
  liveRevisionRef.current = liveRevision;
  const editorRevisions = useMemo(
    () => (liveRevision ? [liveRevision, ...(workspace?.revisions ?? [])] : workspace?.revisions ?? []),
    [liveRevision, workspace?.revisions],
  );

  // Fold everything edited since the baseline into a revision before the
  // workspace is written. Saves happen on a shorter debounce than the revision
  // timer, and leaving on pagehide saves immediately, so either can land in
  // that window; committing here means the stored document and its review
  // state always agree.
  const withPendingRevision = (project: Workspace, pendingRevision: Revision | null = null): Workspace => {
    const baseline = revisionBaseline.current;
    if (!tracking || !baseline) return project;
    if (revisionTimer.current) {
      window.clearTimeout(revisionTimer.current);
      revisionTimer.current = null;
    }
    // History already rendered this revision (with this id), so committing it
    // must keep that object; otherwise Accept would target an id that no longer
    // exists. It covers the whole edit because it was built from the baseline.
    // Move the baseline to the snapshot, not the live document, so an edit made
    // after the card was drawn still becomes a tracked change of its own.
    if (pendingRevision) {
      revisionBaseline.current = pendingRevision.afterDocument ?? project.document;
      return { ...project, revisions: [pendingRevision, ...project.revisions] };
    }
    const revision = trackedRevisionFor(baseline, project.document);
    revisionBaseline.current = project.document;
    return revision ? { ...project, revisions: [revision, ...project.revisions] } : project;
  };

  // Record everything edited since the baseline as one pending revision. Called
  // by the debounce timer and, so nothing is lost, when tracking is turned off
  // mid-debounce.
  const commitTrackedRevision = () => {
    if (revisionTimer.current) {
      window.clearTimeout(revisionTimer.current);
      revisionTimer.current = null;
    }
    const latest = workspaceRef.current;
    const baseline = revisionBaseline.current;
    if (!latest || !baseline) return;
    const revision = trackedRevisionFor(baseline, latest.document);
    revisionBaseline.current = latest.document;
    if (!revision) return;
    // Keep the ref in step with the state so an immediate flush or save still
    // writes the revision.
    const next: Workspace = { ...latest, revisions: [revision, ...latest.revisions] };
    workspaceRef.current = next;
    setWorkspace(next);
    markDirty();
  };

  const handleDocumentUpdate = (document: SentenceDocument, removedComments: string[] = []) => {
    // The editor shows a historical commit read-only; nothing it emits may
    // touch the live workspace.
    if (historyPreviewRef.current) return;
    const before = workspaceRef.current?.document;
    if (!isDesktop && before === document) return;
    const currentSettings = workspaceRef.current?.settings;
    // A history step can remove a comment's mark along with its thread. An undo
    // puts the mark back, so its stashed thread returns with it rather than
    // leaving a highlight no thread explains.
    if (removedComments.length > 0) {
      const removed = (workspaceRef.current?.comments ?? []).filter((thread) => removedComments.includes(thread.markId));
      undoneCommentThreads.current = [...removed, ...undoneCommentThreads.current];
      setActiveCommentId((id) => (id && removedComments.includes(id) ? null : id));
    }
    const liveMarks = undoneCommentThreads.current.length > 0
      ? new Set(commentAnchors(document).map((anchor) => anchor.markId))
      : null;
    const restoredThreads = liveMarks
      ? undoneCommentThreads.current.filter((thread) => liveMarks.has(thread.markId))
      : [];
    if (liveMarks && restoredThreads.length > 0) {
      undoneCommentThreads.current = undoneCommentThreads.current.filter((thread) => !liveMarks.has(thread.markId));
    }
    const keepThreads = (threads: CommentThread[]) => {
      const kept = removedComments.length > 0
        ? threads.filter((thread) => !removedComments.includes(thread.markId))
        : threads;
      return restoredThreads.length > 0 ? [...restoredThreads, ...kept] : kept;
    };
    // Keep the ref current for the pagehide flush, which may run before React
    // commits the state update from a rapid edit.
    workspaceRef.current = workspaceRef.current
      ? { ...workspaceRef.current, document, comments: keepThreads(workspaceRef.current.comments) }
      : null;
    setWorkspace((current) =>
      current ? { ...current, document, comments: keepThreads(current.comments) } : current,
    );
    if (!sourceDirtyRef.current && currentSettings) {
      const latex = documentToLatex(document, currentSettings);
      setSource(latex);
      sourceRef.current = latex;
      if (mode === "split") warnSourceLoss();
    } else if (sourceDirtyRef.current && mode === "split") {
      if (sourceDraftConflicts(document, sourceDraftDocument.current)) {
        if (!sourceDraftWarning.current) {
          sourceDraftWarning.current = true;
          setToast("Visual edit kept. It is not in the LaTeX draft, and Apply source would replace it.");
        }
      } else {
        sourceDraftWarning.current = false;
      }
    }
    markDirty();
    if (tracking && before) {
      const pendingBaseline = revisionBaseline.current ?? before;
      // A comment (or other annotation) changes the document but not its plain
      // text, so it must move the baseline forward instead of being folded into
      // the next tracked revision — rejecting that revision would undo it too.
      // Structural edits count: an added paragraph is a real change even when it
      // adds no words yet.
      if (trackedShape(pendingBaseline) === trackedShape(document)) {
        revisionBaseline.current = document;
      } else {
        revisionBaseline.current = pendingBaseline;
        if (revisionTimer.current) window.clearTimeout(revisionTimer.current);
        revisionTimer.current = window.setTimeout(commitTrackedRevision, 1800);
      }
    }
  };

  // History renders the pending revision before the debounce commits it, so a
  // decision can name an id that is not in workspace.revisions yet. A debounce
  // that fired in the meantime has already advanced the baseline; only fold the
  // live object in while it still describes the edit since that baseline.
  const pendingLiveRevision = (current: Workspace, ids: string[]): Revision | null => {
    const live = liveRevisionRef.current;
    if (!live || !ids.includes(live.id)) return null;
    const baseline = revisionBaseline.current;
    if (!baseline || trackedShape(baseline) === trackedShape(current.document)) return null;
    return live;
  };

  const acceptTrackedChanges = (ids: string[]) => {
    const current = workspaceRef.current;
    if (!current || ids.length === 0) return;
    const pending = withPendingRevision(current, pendingLiveRevision(current, ids));
    // A decided revision is not pending anymore: drop it from the stored model
    // so accepting or rejecting every change leaves the review state empty.
    const next: Workspace = {
      ...pending,
      revisions: pendingRevisions(acceptRevisions(pending.revisions, ids)),
    };
    workspaceRef.current = next;
    setWorkspace(next);
    // Reviewing is a decision about an edit, not another edit. Keep the typing
    // that produced it out of the undo stack so Ctrl+Z cannot delete accepted
    // text while History still says the change was accepted.
    if (editor) resetEditorHistory(editor);
    markDirty();
    // Accepting removes the focused Accept button, which would drop focus on
    // <body> where the next keystrokes vanish. Hand the keyboard back to the
    // text at the caret the user left there, before React removes the card, so
    // typing starts working again without waiting for the next frame.
    focusWritingSurface();
  };

  const rejectTrackedChanges = (ids: string[]) => {
    const current = workspaceRef.current;
    if (!current || ids.length === 0) return;
    // An edit typed just before the click is still waiting for the revision
    // debounce, so it lives only in the baseline. Rejecting rewrites the
    // document and moves the baseline onto the result, which would fold that
    // edit into the baseline without ever showing it in History. Commit it
    // first so it stays a pending change of its own.
    const pending = withPendingRevision(current, pendingLiveRevision(current, ids));
    const { document: rejectedDocument, revisions } = rejectRevisions(pending.document, pending.revisions, ids);
    // The rejected text comes back without the comment mark it used to carry.
    // A thread that still exists should keep its highlight, so re-anchor it from
    // the revision snapshots that remembered the text.
    const snapshots = ids
      .map((id) => pending.revisions.find((revision) => revision.id === id))
      .filter((revision) => revision !== undefined)
      .flatMap((revision) => [revision.beforeDocument, revision.afterDocument]);
    const document = restoreThreadComments(
      rejectedDocument,
      snapshots,
      (current.comments ?? []).map((thread) => thread.markId),
    );
    if (revisionTimer.current) window.clearTimeout(revisionTimer.current);
    const next: Workspace = { ...pending, document, revisions: pendingRevisions(revisions) };
    workspaceRef.current = next;
    setWorkspace(next);
    revisionBaseline.current = document;
    if (!sourceDirtyRef.current) {
      const latex = documentToLatex(document, current.settings);
      setSource(latex);
      sourceRef.current = latex;
    }
    // Rejecting rewrote the document. Ctrl+Z must not undo that rewrite behind
    // an empty History and bring the rejected text back.
    if (editor) resetEditorHistory(editor);
    markDirty();
    // The focused Reject button disappears with the card, so without this the
    // keyboard would be left on <body> and the next keystrokes dropped. Focus
    // the text now rather than next frame so immediate typing is not lost.
    focusWritingSurface();
  };

  const activeRevisionIds = () => {
    const committed = pendingRevisions(workspaceRef.current?.revisions ?? []).map((revision) => revision.id);
    const live = liveRevisionRef.current;
    return live ? [live.id, ...committed] : committed;
  };

  const handleSourceChange = (value: string) => {
    if (value === appliedSourceText.current) {
      // An edit (or Ctrl+Z) returned the draft to the applied LaTeX, so there
      // is nothing left to synchronise.
      setSource(value);
      sourceRef.current = value;
      setSourceDirty(false);
      sourceDirtyRef.current = false;
      sourceDraftDocument.current = null;
      sourceDraftWarning.current = false;
      discardSourceDraft();
      return;
    }
    if (!sourceDirtyRef.current) {
      // Remember the visual text this draft started from, so an edit in the
      // other pane of the split view is not mistaken for the draft's content.
      const current = workspaceRef.current;
      sourceDraftDocument.current = current ? JSON.stringify(current.document) : null;
      sourceDraftWarning.current = false;
    }
    setSource(value);
    sourceRef.current = value;
    setSourceDirty(true);
    sourceDirtyRef.current = true;
    markDirty();
  };

  const handleBibliographyChange = (value: string) => {
    const current = workspaceRef.current;
    if (!current) return;
    const next = { ...current, bibliography: value };
    workspaceRef.current = next;
    setWorkspace(next);
    markDirty();
  };

  const sourceFiles = ["document.tex", "references.bib"] as const;
  const sourceTabId = (file: (typeof sourceFiles)[number]) => `source-tab-${file.replace(".", "-")}`;

  const handleSourceTabKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, index: number) => {
    const next = nextTabIndex(event.key, index, sourceFiles.length);
    if (next === null) return;
    event.preventDefault();
    setSourceFile(sourceFiles[next]);
    sourceFileTabs.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  };

  const openReferences = () => {
    setSidebarOpen(true);
    setSidebarPanel("references");
  };

  const warnMissingCitations = (key: string) => {
    const current = workspaceRef.current;
    if (!current) return;
    const bibliography = parseBibliography(current.bibliography);
    const missing = citationKeys(key).filter(
      (part) => bibliography.every((entry) => entry.key !== part),
    );
    if (missing.length === 1) {
      setToast(`Citation “${missing[0]}” is not in the bibliography. Add an entry for it to resolve the reference.`);
    } else if (missing.length > 1) {
      setToast(`Citation keys ${missing.map((part) => `“${part}”`).join(", ")} are not in the bibliography. Add entries for them to resolve the references.`);
    }
  };

  const warnMissingReference = (label: string) => {
    const current = workspaceRef.current;
    if (!current) return;
    const target = latexReferenceTarget(label);
    if (!target || documentLabels(current.document).includes(target)) return;
    setToast(`Label “${target}” is not defined in this document. Add a label to a heading, table, figure or equation so the reference can resolve.`);
  };

  const warnMissingBookmark = (name: string) => {
    const current = workspaceRef.current;
    if (!current) return;
    const target = latexBookmarkKey(name);
    if (!target || documentBookmarks(current.document).includes(target)) return;
    setToast(`Bookmark “${target}” is not defined in this document. Add a bookmark with that name so the link can jump to it.`);
  };

  // insertContent replaces the selection. A citation, footnote, endnote or
  // cross-reference is a marker added after the highlighted text, not a
  // replacement for it (a link, by contrast, marks the selected text itself).
  const insertInlineAtom = (
    type: "citation" | "footnote" | "endnote" | "crossReference" | "bookmark" | "indexEntry" | "dateField",
    attrs: Record<string, string>,
  ) => {
    if (!editor) return;
    const { selection } = editor.state;
    const position = selection.empty ? selection.from : selection.to;
    editor.chain().focus().insertContentAt(position, { type, attrs }).setTextSelection(position + 1).run();
  };

  const insertCitation = (key: string) => {
    // The visual editor is unmounted in Source view, so this can only land in
    // the document when Visual or Split view is showing. The References panel
    // disables its citation controls there; this is the backstop for any other
    // route into the same action.
    if (!editor) {
      setToast("Switch to Visual or Split view to insert a citation.");
      return;
    }
    // Picking a second work while the caret still follows the citation just
    // inserted adds its key to that citation, so two works become one
    // \cite{first,second} instead of two separate commands.
    const { selection } = editor.state;
    const previous = selection.empty ? editor.state.doc.resolve(selection.from).nodeBefore : null;
    if (previous?.type.name === "citation") {
      const existing = typeof previous.attrs.key === "string" ? previous.attrs.key : "";
      const merged = appendCitationKeys(existing, key);
      if (merged !== existing) {
        const position = selection.from - previous.nodeSize;
        editor
          .chain()
          .focus()
          .setNodeSelection(position)
          .updateAttributes("citation", { key: merged })
          .setTextSelection(position + previous.nodeSize)
          .run();
      }
      warnMissingCitations(key);
      return;
    }
    insertInlineAtom("citation", { key });
    warnMissingCitations(key);
  };

  const saveBibliographyEntry = (draft: BibliographyDraft) => {
    const current = workspaceRef.current;
    if (!current) return;
    try {
      const next = bibliographyEntry
        ? updateBibliographyEntry(current.bibliography, bibliographyEntry.key, draft)
        : addBibliographyEntry(current.bibliography, draft);
      handleBibliographyChange(next);
      setBibliographyEntry(undefined);
      setToast(bibliographyEntry ? "Bibliography entry updated." : "Bibliography entry added.");
    } catch (error) {
      setToast(error instanceof Error ? error.message : String(error));
    }
  };

  // Zotero rows land here with their full field set, so the dialog can stay open
  // and import several references in a row.
  const importZoteroEntry = (draft: BibliographyDraft) => {
    const current = workspaceRef.current;
    if (!current) return;
    try {
      handleBibliographyChange(addBibliographyEntry(current.bibliography, draft));
      setToast(`Added ${draft.key}.`);
    } catch (error) {
      setToast(error instanceof Error ? error.message : String(error));
    }
  };

  const applySource = () => {
    const current = workspaceRef.current;
    if (!current) return;
    setSourceUndoBoundary((value) => value + 1);
    try {
      const parsed = parseSourceDocument(current.document, sourceRef.current, current.settings);
      const next: Workspace = { ...current, document: parsed.document, settings: parsed.settings };
      workspaceRef.current = next;
      setWorkspace(next);
      if (tracking) {
        // Applying the source draft is another way to edit the document, so it
        // goes through review like a visual edit. Anything already pending is
        // folded into the same revision so the reviewer sees one change.
        revisionBaseline.current = revisionBaseline.current ?? current.document;
        commitTrackedRevision();
      }
      appliedSourceDocument.current = JSON.stringify(parsed.document);
      sourceLossFeatures.current = unrepresentableLatexFeatures(sourceRef.current);
      setSourceDirty(false);
      sourceDirtyRef.current = false;
      sourceDraftDocument.current = null;
      sourceDraftWarning.current = false;
      draftSaveError.current = null;
      setSaveError(null);
      markDirty();
      clearDraftErrorToast();
      const rawNotice =
        parsed.rawBlocks > 0
          ? ` ${parsed.rawBlocks} block${parsed.rawBlocks === 1 ? "" : "s"} kept as raw LaTeX.`
          : "";
      setToast(
        (parsed.detached.length === 0
          ? "Visual document synchronized from LaTeX."
          : parsed.detached.length === 1
            ? "Visual document synchronized from LaTeX. 1 comment no longer matches any text and lost its highlight."
            : `Visual document synchronized from LaTeX. ${parsed.detached.length} comments no longer match any text and lost their highlight.`) +
          rawNotice,
      );
    } catch (error) {
      showDraftError(error);
    }
  };

  const applySourceFromButton = () => {
    applySource();
    // The Apply button disables itself once the draft is clean, which drops
    // focus onto <body>; on failure it keeps focus. Either way the caret must
    // stay in the editor, or the next keystrokes and Ctrl+Shift+Z are lost.
    sourceTextarea.current?.focus();
  };

  const discardSourceDraft = () => {
    // The autosave error came from the draft's parse failure, not from a
    // failed write. Once the draft is replaced by LaTeX from the saved visual
    // document there is nothing left to retry. Pending visual edits stay
    // dirty, so the next autosave still saves them.
    clearDraftErrorToast();
    if (draftSaveError.current === null || saveError !== draftSaveError.current) return;
    draftSaveError.current = null;
    setSaveError(null);
    setSaveState(dirtyRef.current ? "dirty" : "saved");
  };

  const handleModeChange = (nextMode: EditorMode) => {
    if (nextMode === mode) return;
    if (historyPreviewRef.current) closeHistoryPreview();
    // Leaving the visual editor unmounts it; remember the caret so the next
    // insertion after returning is not placed at the start of the document.
    if (nextMode === "source" && editor) {
      visualSelection.current = { from: editor.state.selection.from, to: editor.state.selection.to };
    }
    const current = workspaceRef.current;
    if (current && nextMode !== "source" && mode !== "visual" && sourceDirtyRef.current) {
      if (sourceDraftConflicts(current.document, sourceDraftDocument.current)) {
        // The draft predates the visual edit, so applying it would erase what
        // the user just typed. Keep the visible text and leave the draft
        // unapplied (Apply source is still an explicit choice).
        setToast("Visual edits kept. The unapplied LaTeX draft stays in the source pane.");
      } else {
        applySource();
      }
    }
    // Re-entering source from split keeps the already-visible source text; only
    // a transition from the visual-only view needs a fresh LaTeX snapshot.
    // An unapplied draft stays dirty when Apply failed, so regenerating here
    // would silently throw away the text the user still needs to fix. A clean
    // draft that is already applied to the untouched document is kept too:
    // regenerating it only reformats the text and would drop the undo history.
    if (nextMode === "source" && current && mode === "visual" && !sourceDirtyRef.current) {
      if (appliedSourceDocument.current !== JSON.stringify(current.document)) {
        const latex = documentToLatex(current.document, current.settings);
        setSource(latex);
        sourceRef.current = latex;
        appliedSourceDocument.current = null;
        warnSourceLoss();
      }
      setSourceDirty(false);
      sourceDirtyRef.current = false;
      sourceDraftDocument.current = null;
      sourceDraftWarning.current = false;
    }
    setMode(nextMode);
    // The Find bar belongs to the pane the user is moving into, so it does not
    // stay parked over the pane they just left.
    setFindPane(nextMode === "source" ? "source" : "visual");
    focusVisualOnSwitch.current = nextMode === "visual";
  };

  const handleSettingsChange = (patch: Partial<ProjectSettings>) => {
    // An explicit contents block already exports \tableofcontents; generating
    // another one would print a second contents page.
    if (patch.includeToc === true && workspaceRef.current && documentHasToc(workspaceRef.current.document)) {
      setToast("The document already has a table of contents.");
      return;
    }
    setWorkspace((current) => {
      if (!current) return current;
      const settings = { ...current.settings, ...patch };
      if (!sourceDirtyRef.current) {
        const latex = documentToLatex(current.document, settings);
        setSource(latex);
        sourceRef.current = latex;
      }
      return { ...current, settings };
    });
    // Settings also regenerate the source, so a preserved hand-written comment
    // or table spec is dropped here too. Warn in every view: the visual view
    // hides the source pane, so this toast is the only sign before the user
    // switches back and finds the text gone.
    if (!sourceDirtyRef.current) warnSourceLoss();
    markDirty();
  };

  // Section setup lives on the document beside its content, so editing it also
  // rewrites the source exactly as a page-setup setting change would.
  const updateSections = (sections: SectionSetup[]) => {
    setWorkspace((current) => {
      if (!current) return current;
      const document = { ...current.document, sections };
      if (!sourceDirtyRef.current) {
        const latex = documentToLatex(document, current.settings);
        setSource(latex);
        sourceRef.current = latex;
      }
      return { ...current, document };
    });
    if (!sourceDirtyRef.current) warnSourceLoss();
    markDirty();
  };

  const insertSectionBreak = () => {
    if (!editor) return;
    // The editor attaches the new section's setup as part of the same
    // transaction, so an undo puts the boundary and its margins back together.
    insertPageFurniture(editor, "sectionBreak");
    setToast("Section break inserted.");
  };

  const handleSectionMarginsChange = (margins: ProjectSettings["margins"]) => {
    const current = workspaceRef.current;
    if (!current) return;
    const sections = current.document.sections;
    if (sections?.length) {
      const index = currentSectionIndex(editor, current.document);
      updateSections(
        sections.map((section, position) =>
          position === index ? { ...section, margins } : section,
        ),
      );
      return;
    }
    handleSettingsChange({ margins });
  };

  // Header and footer edits target the caret's section. Section 0 keeps the
  // document-wide settings; later sections either link to the previous one
  // (no fields) or carry their own text with an explicit false link flag.
  const handleCurrentSectionChange = (patch: Partial<SectionSetup>) => {
    const current = workspaceRef.current;
    if (!current) return;
    const sections = current.document.sections;
    if (!sections?.length) return;
    const index = currentSectionIndex(editor, current.document);
    if (index === 0) return;
    updateSections(
      sections.map((section, position) => {
        if (position !== index) return section;
        const next = { ...section, ...patch };
        const cleaned: SectionSetup = { margins: next.margins };
        if (typeof next.pageNumberStart === "number") {
          cleaned.pageNumberStart = next.pageNumberStart;
        }
        if (next.start) cleaned.start = next.start;
        if (next.headerLinkedToPrevious === false) {
          cleaned.headerLinkedToPrevious = false;
          if (next.header) cleaned.header = next.header;
        }
        if (next.footerLinkedToPrevious === false) {
          cleaned.footerLinkedToPrevious = false;
          if (next.footer) cleaned.footer = next.footer;
        }
        return cleaned;
      }),
    );
  };

  // Editing a later section's page numbering sets that section's restart value
  // (null continues from the previous section); the first section's count is
  // the document-wide Start at setting.
  const handleSectionPageNumberStartChange = (pageNumberStart: number | null) => {
    const current = workspaceRef.current;
    if (!current) return;
    const sections = current.document.sections;
    const active = currentSectionPageNumbering(editor, current.document);
    if (!sections?.length || !active || active.index === 0) return;
    const index = active.index;
    updateSections(
      sections.map((section, position) => {
        if (position !== index) return section;
        const next = { ...section };
        if (pageNumberStart === null) delete next.pageNumberStart;
        else next.pageNumberStart = pageNumberStart;
        return next;
      }),
    );
  };

  const handleSectionStartChange = (start: SectionStart) => {
    const current = workspaceRef.current;
    if (!current) return;
    const breaks = sectionBreakCount(editor);
    if (breaks === 0) return;
    const index = Math.min(sectionIndexAt(editor), breaks);
    // The first section has no page before it; only a boundary can choose where
    // it starts.
    if (index === 0) return;
    const sections =
      current.document.sections?.length
        ? current.document.sections
        : Array.from({ length: breaks + 1 }, () => ({
            margins: current.settings.margins,
          }));
    if (sections.length <= index) return;
    updateSections(
      sections.map((section, position) =>
        position === index ? { ...section, start } : section,
      ),
    );
  };

  const insertTableOfContents = () => {
    const current = workspaceRef.current;
    if (!editor || !current) return;
    // Point at the contents block that is already there instead of adding a
    // second \tableofcontents command.
    const existing = tocNodePosition(editor);
    if (existing !== null) {
      editor.chain().focus().setNodeSelection(existing).scrollIntoView().run();
      setToast("The document already has a table of contents.");
      return;
    }
    if (current.settings.includeToc) {
      // A placed contents block hides the generated preview and the export
      // prints only one of the two, so the setting can stay on: an undo that
      // removes the block brings the generated contents back with it.
      setToast("Table of contents moved to the cursor.");
    }
    insertPageFurniture(editor, "toc");
  };

  // Word prints the figure list before the table list, both after the contents.
  // Placing a new list beside the front matter instead of at the caret keeps
  // that order in the emitted .tex whichever part of the body the user clicked
  // from; with no contents or list to anchor on, it lands at the caret.
  const insertReferenceList = (
    type: "listOfFigures" | "listOfTables",
  ): "added" | "existing" | "none" => {
    if (!editor) return "none";
    const existing = nodePosition(editor, type);
    if (existing !== null) {
      editor.chain().focus().setNodeSelection(existing).scrollIntoView().run();
      return "existing";
    }
    let anchor: number | null = null;
    let tablesAt: number | null = null;
    editor.state.doc.forEach((node, offset) => {
      const name = node.type.name;
      if (name === "toc" || name === "listOfFigures" || name === "listOfTables") {
        anchor = offset + node.nodeSize;
        if (name === "listOfTables") tablesAt = offset;
      }
    });
    const position = type === "listOfFigures" && tablesAt !== null ? tablesAt : anchor;
    if (position === null) {
      insertPageFurniture(editor, type);
      return "added";
    }
    editor.chain().focus().insertContentAt(position, { type }).run();
    caretAfterBlockAtom(editor);
    return "added";
  };

  const insertListOfFigures = () => {
    const result = insertReferenceList("listOfFigures");
    if (result === "existing") setToast("The document already has a list of figures.");
    else if (result === "added") setToast("List of figures inserted.");
  };

  const insertListOfTables = () => {
    const result = insertReferenceList("listOfTables");
    if (result === "existing") setToast("The document already has a list of tables.");
    else if (result === "added") setToast("List of tables inserted.");
  };

  const openIncludeFileDialog = async () => {
    const current = workspaceRef.current;
    if (!isDesktop) {
      setToast("Inserting text from a project file is available in the desktop application.");
      return;
    }
    if (!current?.path) {
      setToast("Save the project before including another file.");
      return;
    }
    try {
      const files = (await listProjectIncludeFiles(current.path)).filter(
        (file) => normalizeIncludePath(file) === file,
      );
      if (files.length === 0) {
        setToast("This project has no other .tex files to include.");
        return;
      }
      setDialog({ kind: "include-file", files });
    } catch (error) {
      setToast(error instanceof Error ? error.message : String(error));
    }
  };

  const handleCompile = async () => {
    if (!workspaceRef.current?.path) {
      setToast(isDesktop ? "Save the project before compiling." : "Compilation is available in the desktop application.");
      return;
    }
    const saved = await persist();
    if (!saved) return;
    setCompiling(true);
    setPreviewOpen(true);
    setPreviewComparison(false);
    try {
      const result = await compileProject(saved.path);
      setCompileResult(result);
      setToast(result.success ? `PDF built in ${result.durationMs} ms.` : "LaTeX reported an error.");
    } catch (error) {
      setToast(error instanceof Error ? error.message : String(error));
    } finally {
      setCompiling(false);
    }
  };

  // Comparing is not an edit: the diff lands in .sentence/review/ and the
  // saved document.tex is only read, so the clean export stays byte-identical.
  const handleCompare = async () => {
    if (!isDesktop) {
      setToast("Comparing with a baseline is available in the desktop application.");
      return;
    }
    if (!workspaceRef.current?.path) {
      setToast("Save the project before comparing with a baseline.");
      return;
    }
    const baselinePath = await chooseBaselineSource();
    if (!baselinePath) return;
    const saved = await persist();
    if (!saved) return;
    setCompiling(true);
    setPreviewOpen(true);
    setPreviewComparison(true);
    // Do not let a previous preview stand in for the comparison while it builds
    // or after it fails.
    setCompileResult(null);
    try {
      const sources = await readCompareSources(saved.path, baselinePath);
      const diff = latexDiff(sources.baseline, sources.current);
      const result = await compareProject(saved.path, diff.source);
      setCompileResult({
        success: result.success,
        pdfBase64: result.pdfBase64,
        log: result.log,
        diagnostics: result.diagnostics,
        durationMs: result.durationMs,
      });
      if (!result.success) {
        setToast("The comparison did not compile.");
      } else if (diff.additions === 0 && diff.deletions === 0) {
        setToast("The two versions are identical.");
      } else {
        setToast(`Comparison PDF built: ${diff.additions} added, ${diff.deletions} deleted.`);
      }
    } catch (error) {
      setToast(error instanceof Error ? error.message : String(error));
    } finally {
      setCompiling(false);
    }
  };

  const handleExportPdf = async () => {
    let current = workspaceRef.current;
    if (!current?.path || !isDesktop) {
      setToast(isDesktop ? "Save the project before exporting a PDF." : "Exporting a PDF is available in the desktop application.");
      return;
    }
    // Always save dirty edits and rebuild so Export can never hand the user a
    // stale build PDF or a leftover review comparison artefact.
    setCompiling(true);
    try {
      if (dirtyRef.current || sourceDirtyRef.current || saveState !== "saved") {
        const saved = await persist();
        if (!saved) return;
        current = saved;
      }
      const result = await compileProject(current.path);
      setCompileResult(result);
      if (!result.success) {
        setToast("LaTeX reported an error. Fix it before exporting a PDF.");
        return;
      }
      const destination = await choosePdfDestination(current.name);
      if (!destination) return;
      await exportPdf(current.path, destination);
      setToast("PDF exported.");
    } catch (error) {
      setToast(error instanceof Error ? error.message : String(error));
    } finally {
      setCompiling(false);
    }
  };

  // Printing is an output action: it never edits the document model or the
  // generated LaTeX. The backend recompiles only when the built PDF is stale
  // and hands the current PDF to the system printer. A clean workspace is not
  // saved first, so cancelling the dialog leaves the project tree untouched.
  const handlePrint = async () => {
    if (!isDesktop) {
      setToast("Printing is available in the desktop application.");
      return;
    }
    const current = workspaceRef.current;
    if (!current?.path) {
      setToast("Save the project before printing.");
      return;
    }
    try {
      let path = current.path;
      if (dirtyRef.current || sourceDirtyRef.current || saveState !== "saved") {
        const saved = await persist();
        if (!saved) return;
        path = saved.path;
      }
      setCompiling(true);
      const result = await printProject(path);
      setToast(result.compiled ? `Recompiled in ${result.durationMs} ms and sent to the printer.` : "Sent to the printer.");
    } catch (error) {
      setToast(error instanceof Error ? error.message : String(error));
    } finally {
      setCompiling(false);
    }
  };

  const handleExportArxiv = async () => {
    const current = workspaceRef.current;
    if (!current?.path) {
      setArxivOpen(true);
      setArxivError("Save the project before creating an arXiv submission package.");
      return;
    }
    if (!isDesktop) {
      setArxivOpen(true);
      setArxivError("arXiv packaging is available in the desktop application.");
      return;
    }
    setArxivResult(null);
    setArxivError(null);
    const destination = await chooseArxivDestination(current.name);
    if (!destination) return;
    setArxivBusy(true);
    setCompiling(true);
    setPreviewComparison(false);
    try {
      const saved = await persist();
      if (!saved) return;
      const compiled = await compileProject(saved.path);
      setCompileResult(compiled);
      if (!compiled.success) {
        const errors = compiled.diagnostics
          .filter((item) => item.severity === "error")
          .slice(0, 4)
          .map((item) => item.message);
        throw new Error(
          errors.length > 0
            ? errors.join("\n")
            : "The paper did not compile. Fix the LaTeX error before exporting.",
        );
      }
      const packageResult = await exportArxivPackage(saved.path, destination);
      setArxivResult(packageResult);
      setToast("arXiv source package created.");
    } catch (error) {
      setArxivError(error instanceof Error ? error.message : String(error));
    } finally {
      setArxivBusy(false);
      setCompiling(false);
    }
  };

  const handleExportText = async (format: TextExportFormat | "latex") => {
    const saved = await persist();
    if (!saved) return;
    const baseName = saved.name.replace(/\.[^./\\]+$/, "") || "document";
    const exportOptions = {
      latex: {
        label: "LaTeX",
        extension: "tex",
        mime: "application/x-tex",
        content: documentToLatex(saved.document, saved.settings),
      },
      html: {
        label: "HTML",
        extension: "html",
        mime: "text/html",
        content: documentToHtml(saved.document, saved.settings),
      },
      markdown: {
        label: "Markdown",
        extension: "md",
        mime: "text/markdown",
        content: documentToMarkdown(saved.document, saved.settings),
      },
    }[format];
    const fileName = `${baseName}.${exportOptions.extension}`;
    try {
      if (isDesktop) {
        const destination = await chooseExportDestination(
          fileName,
          exportOptions.label,
          exportOptions.extension,
        );
        if (!destination) return;
        await exportTextFile(destination, exportOptions.content);
        setToast(`${exportOptions.label} exported.`);
      } else {
        downloadTextFile(fileName, exportOptions.content, exportOptions.mime);
        setToast(`${exportOptions.label} downloaded.`);
      }
    } catch (error) {
      setToast(error instanceof Error ? error.message : String(error));
    }
  };

  const handleMathSubmit = (latex: string, options: { numbered: boolean; label: string }) => {
    if (!mathEditor || !editor) return;
    mathSubmitted.current = true;
    // A complete environment typed into the equation dialog is stored with its
    // own environment and numbering; a bare body takes the dialog's numbered
    // checkbox and label (an align/gather block keeps its own attributes).
    const parsed = mathEditor.display ? displayMathSourceAttributes(latex) : null;
    const label = mathEditor.display && options.numbered ? latexReferenceTarget(options.label) : "";
    const attrs = parsed
      ? { ...parsed, label: parsed.label ?? null }
      : mathEditor.display
        ? mathEditor.environment
          ? { latex }
          : { latex, numbered: options.numbered, label: label || null }
        : { latex };
    const selection = editor.state.selection;
    const selectedNode = selection instanceof NodeSelection ? selection.node : null;
    if (
      mathEditor.editing &&
      selectedNode &&
      (selectedNode.type.name === "mathInline" || selectedNode.type.name === "mathBlock")
    ) {
      editor.chain().focus().updateAttributes(selectedNode.type.name, attrs).run();
    } else {
      editor
        .chain()
        .focus()
        .insertContent({
          type: mathEditor.display ? "mathBlock" : "mathInline",
          attrs,
        })
        .run();
    }
  };

  const closeDialog = () => {
    // Cancelling an atom edit must put the caret back beside the marker: the
    // dialog took the DOM selection with it, and handing focus back alone left
    // the editor reading a collapsed selection at the start of the document.
    const atomPosition =
      dialog?.kind === "citation" ||
      dialog?.kind === "footnote" ||
      dialog?.kind === "endnote" ||
      dialog?.kind === "cross-reference" ||
      dialog?.kind === "bookmark" ||
      dialog?.kind === "index-entry" ||
      dialog?.kind === "dateField"
        ? dialog.position
        : undefined;
    if (dialog?.kind === "link" && dialog.revertOnCancel && dialog.range && !linkSubmitted.current && editor) {
      // The temporary link shown while the dialog was open is not part of the
      // document's history, so drop it instead of undoing the user's last edit.
      editor
        .chain()
        .focus()
        .setTextSelection(dialog.range)
        .unsetMark("link")
        .setTextSelection(dialog.previousSelection ?? dialog.range)
        .setMeta("addToHistory", false)
        .run();
    }
    linkSubmitted.current = false;
    setDialog(null);
    // The dialog took focus from the writing surface; hand it back at the old
    // caret so the next typed character continues the sentence instead of
    // being swallowed by the ribbon or sidebar button that opened the dialog.
    window.requestAnimationFrame(() => {
      if (mode === "source") sourceTextarea.current?.focus();
      else if (editor && atomPosition !== undefined && editor.state.doc.nodeAt(atomPosition)) editor.chain().focus().setTextSelection(atomPosition + 1).run();
      else editor?.commands.focus();
    });
  };

  const closeMathEditor = () => {
    const submitted = mathSubmitted.current;
    mathSubmitted.current = false;
    const selection = editor?.state.selection;
    setMathEditor(null);
    // Cancelling an edit leaves the clicked equation selected, and the next
    // insert would replace that selection with the new equation. Put the caret
    // beside the atom so it stays in the document, as typing already does.
    if (
      !submitted &&
      editor &&
      selection instanceof NodeSelection &&
      (selection.node.type.name === "mathInline" || selection.node.type.name === "mathBlock")
    ) {
      // A text caret after the atom keeps the next insert beside it; a block at
      // the end of the document has no text after it, so fall back to the text
      // before it.
      const caret =
        TextSelection.findFrom(editor.state.doc.resolve(selection.to), 1, true) ??
        TextSelection.findFrom(editor.state.doc.resolve(selection.from), -1, true);
      if (caret) {
        editor.chain().focus().setTextSelection(caret).run();
        return;
      }
    }
    // The dialog steals focus from the editor; restore it (and the selection on
    // a clicked math node) so typing and Backspace/Delete work immediately.
    editor?.commands.focus();
  };

  // Ctrl+K targets the word under the caret, but a citation, cross-reference,
  // index entry or footnote marker is a whole atom with nothing to link.
  // Editing the atom is the useful meaning of the shortcut there.
  const openAtomEditor = (): boolean => {
    if (!editor) return false;
    const { selection } = editor.state;
    if (!(selection instanceof NodeSelection)) return false;
    const { attrs } = selection.node;
    const name = selection.node.type.name;
    const position = selection.from;
    if (name === "citation") {
      setDialog({ kind: "citation", initialValue: typeof attrs.key === "string" ? attrs.key : "", position });
      return true;
    }
    if (name === "crossReference") {
      setDialog({ kind: "cross-reference", initialValue: typeof attrs.label === "string" ? attrs.label : "", position });
      return true;
    }
    if (name === "indexEntry") {
      setDialog({ kind: "index-entry", initialValue: typeof attrs.term === "string" ? attrs.term : "", position });
      return true;
    }
    if (name === "bookmark") {
      setDialog({ kind: "bookmark", initialValue: typeof attrs.name === "string" ? attrs.name : "", position });
      return true;
    }
    if (name === "footnote") {
      setDialog({
        kind: "footnote",
        initialValue: typeof attrs.text === "string" ? attrs.text : "",
        initialMark: typeof attrs.mark === "string" ? attrs.mark : undefined,
        position,
      });
      return true;
    }
    if (name === "endnote") {
      setDialog({ kind: "endnote", initialValue: typeof attrs.text === "string" ? attrs.text : "", position });
      return true;
    }
    if (name === "dateField") {
      setDialog({ kind: "dateField", initialValue: typeof attrs.format === "string" ? attrs.format : "", position });
      return true;
    }
    return false;
  };

  const openLinkDialog = (internal = false) => {
    if (!editor) return;
    if (openAtomEditor()) return;
    linkSubmitted.current = false;
    const href = editor.getAttributes("link").href;
    const existingHref = typeof href === "string" ? href : "";
    const existingInternal = internalLinkKey(existingHref) !== null;
    const internalMode = internal || existingInternal;
    const { selection } = editor.state;
    const range = selection.empty ? wordRangeAtCursor(editor) : { from: selection.from, to: selection.to };
    if (!existingHref && range) {
      // Show the pending link immediately, but keep it out of the undo history:
      // the address entered in the dialog is the single step undo should revert.
      // Focus stays with the dialog: Tiptap's focus command defers a focus call
      // to the next frame, which would otherwise steal the address field's
      // focus when the dialog is opened from a ribbon button (Ctrl+K opens it
      // while the editor is already focused, so this only bit the ribbon).
      editor.chain().setTextSelection(range).setLink({ href: internalMode ? "#" : "https://" }).setMeta("addToHistory", false).run();
      setDialog({
        kind: "link",
        initialValue: "",
        range,
        previousSelection: { from: selection.from, to: selection.to },
        revertOnCancel: true,
        internal: internalMode,
      });
      return;
    }
    setDialog({
      kind: "link",
      initialValue: existingInternal ? existingHref.slice(1) : existingHref,
      insertAtCaret: !existingHref && !range,
      existingLink: Boolean(existingHref),
      internal: internalMode,
    });
  };

  const removeLink = () => {
    if (!editor) return;
    editor.chain().focus().extendMarkRange("link").unsetLink().run();
    caretAfterLink(editor);
    setDialog(null);
  };

  const validateDialog = (value: string): string | null => {
    if (dialog?.kind === "comment") {
      if (!workspace || !editor) return "Open a document before adding a comment.";
      return selectionHasText(editor) ? null : "Select text before adding a comment.";
    }
    if (dialog?.kind === "citation" && !isLatexCitationTarget(value)) {
      return "A BibTeX key cannot contain spaces, braces, parentheses or LaTeX special characters. Separate several keys with commas.";
    }
    if (dialog?.kind === "cross-reference" && !isLatexReferenceTarget(value)) {
      return "A label cannot contain spaces, braces, parentheses or LaTeX special characters.";
    }
    if (dialog?.kind === "include-file") {
      const path = normalizeIncludePath(value);
      if (!path) {
        return "Enter a relative .tex file path inside the project, such as sections/introduction.tex.";
      }
      if (!dialog.files.includes(path)) {
        return `“${path}” is not a .tex file in this project.`;
      }
    }
    if (dialog?.kind === "bookmark" && !isLatexBookmarkTarget(value)) {
      return "A bookmark name cannot be empty or contain spaces, braces or LaTeX special characters.";
    }
    if (dialog?.kind === "link") {
      if (dialog.internal || value.trim().startsWith("#")) {
        const name = latexBookmarkKey(value);
        if (!isLatexBookmarkTarget(value)) {
          return "Enter a bookmark name, such as introduction.";
        }
        if (editor && !editor.can().setLink({ href: `#${name}` })) {
          return "This bookmark link cannot be applied to the selection.";
        }
        return null;
      }
      const href = completeLinkAddress(value);
      // Tiptap's setLink silently refuses schemes outside its allow-list, which
      // left the dialog closing as if the address had been applied.
      if (!href || (editor && !editor.can().setLink({ href: normalizeLinkAddress(href) }))) {
        return "Enter a complete link address, such as https://example.com or mailto:name@example.com.";
      }
    }
    return null;
  };

  // An inline atom has no text to edit in place, so its dialog rewrites the
  // node's attribute. Leave the caret after the atom so typing continues the
  // line instead of landing before the marker.
  const updateInlineAtom = (nodeName: string, position: number, attrs: Record<string, string | null>) => {
    if (!editor || editor.state.doc.nodeAt(position)?.type.name !== nodeName) return;
    editor
      .chain()
      .focus()
      .setNodeSelection(position)
      .updateAttributes(nodeName, attrs)
      .setTextSelection(position + 1)
      .run();
  };

  const handleDialogSubmit = (value: string, secondaryValue?: string) => {
    if (!dialog) return;
    switch (dialog.kind) {
      case "citation":
        if (dialog.position === undefined) {
          insertCitation(value);
          break;
        }
        updateInlineAtom("citation", dialog.position, { key: value });
        warnMissingCitations(value);
        break;
      case "footnote": {
        const position = dialog.position;
        const mark = (secondaryValue ?? "").trim();
        if (position === undefined) {
          insertInlineAtom("footnote", mark ? { text: value, mark } : { text: value });
          break;
        }
        // A cleared mark field returns the note to the automatic counter, so
        // the attribute is explicitly nulled instead of left at its old value.
        updateInlineAtom("footnote", position, { text: value, mark: mark || null });
        break;
      }
      case "endnote": {
        const position = dialog.position;
        if (position === undefined) {
          insertInlineAtom("endnote", { text: value });
          break;
        }
        updateInlineAtom("endnote", position, { text: value });
        break;
      }
      case "cross-reference": {
        const target = latexReferenceTarget(value);
        const equationTarget =
          workspaceRef.current !== null &&
          documentEquationLabels(workspaceRef.current.document).includes(target);
        if (dialog.position === undefined) {
          insertInlineAtom("crossReference", {
            label: value,
            ...(equationTarget ? { command: "eqref" } : {}),
          });
        } else {
          updateInlineAtom("crossReference", dialog.position, { label: value });
        }
        warnMissingReference(value);
        break;
      }
      case "index-entry":
        if (dialog.position === undefined) {
          insertInlineAtom("indexEntry", { term: value });
        } else {
          updateInlineAtom("indexEntry", dialog.position, { term: value });
        }
        break;
      case "include-file": {
        const path = normalizeIncludePath(value);
        if (!path || !dialog.files.includes(path)) break;
        insertPageFurniture(editor, "includeFile", { path });
        setToast(`Included ${path}.`);
        break;
      }
      case "bookmark": {
        const name = latexBookmarkKey(value);
        if (dialog.position === undefined) {
          insertInlineAtom("bookmark", { name });
        } else {
          updateInlineAtom("bookmark", dialog.position, { name });
        }
        break;
      }
      case "link": {
        linkSubmitted.current = true;
        if (!editor) break;
        const internalLink = dialog.internal || value.trim().startsWith("#");
        const bookmarkName = latexBookmarkKey(value);
        const href = internalLink
          ? `#${bookmarkName}`
          : normalizeLinkAddress(completeLinkAddress(value) ?? value);
        if (dialog.range) {
          if (dialog.revertOnCancel) {
            // Remove the placeholder link outside the history so that a single
            // Ctrl+Z below removes the link instead of falling back to `https://`.
            editor.chain().setTextSelection(dialog.range).unsetMark("link").setMeta("addToHistory", false).run();
          }
          editor.chain().focus().setTextSelection(dialog.range).extendMarkRange("link").setLink({ href }).run();
        } else if (dialog.insertAtCaret) {
          editor.chain().focus().insertContent({
            type: "text",
            text: internalLink ? bookmarkName : href,
            marks: [{ type: "link", attrs: { href } }],
          }).run();
        } else {
          editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
        }
        if (internalLink) warnMissingBookmark(bookmarkName);
        caretAfterLink(editor);
        break;
      }
      case "comment": {
        if (!workspace || !editor || !selectionHasText(editor)) break;
        const markId = crypto.randomUUID();
        editor.chain().focus().addComment(markId).run();
        const thread: CommentThread = {
          id: crypto.randomUUID(),
          markId,
          author: gitAuthor.name || workspace.settings.author || "You",
          body: value,
          createdAt: new Date().toISOString(),
          resolved: false,
          replies: [],
        };
        setWorkspace((current) => current ? { ...current, comments: [thread, ...current.comments] } : current);
        setActiveCommentId(markId);
        setSidebarOpen(true);
        setSidebarPanel("comments");
        markDirty();
        break;
      }
    }
    setDialog(null);
  };

  const handleDateFieldSubmit = (format: string) => {
    if (dialog?.kind !== "dateField") return;
    if (dialog.position === undefined) {
      insertInlineAtom("dateField", { format });
    } else {
      updateInlineAtom("dateField", dialog.position, { format });
    }
  };

  const dialogProps = useMemo(() => {
    switch (dialog?.kind) {
      case "citation":
        return dialog.position === undefined
          ? { title: "Insert citation", label: "BibTeX key", placeholder: "einstein1905" }
          : { title: "Edit citation", label: "BibTeX key", placeholder: "einstein1905", confirmLabel: "Update" };
      case "footnote":
        return dialog.position === undefined
          ? { title: "Insert footnote", label: "Note", placeholder: "A useful note" }
          : { title: "Edit footnote", label: "Note", placeholder: "A useful note", confirmLabel: "Update" };
      case "endnote":
        return dialog.position === undefined
          ? { title: "Insert endnote", label: "Note", placeholder: "A note for the end of the document" }
          : { title: "Edit endnote", label: "Note", placeholder: "A note for the end of the document", confirmLabel: "Update" };
      case "cross-reference":
        return dialog.position === undefined
          ? { title: "Insert cross-reference", label: "Label", placeholder: "fig:architecture" }
          : { title: "Edit cross-reference", label: "Label", placeholder: "fig:architecture", confirmLabel: "Update" };
      case "index-entry":
        return dialog.position === undefined
          ? {
              title: "Mark index entry",
              description: "The term is printed in the index at the end of the document when the project compiles.",
              label: "Term",
              placeholder: "index term",
            }
          : { title: "Edit index entry", label: "Term", placeholder: "index term", confirmLabel: "Update" };
      case "bookmark":
        return dialog.position === undefined
          ? { title: "Insert bookmark", label: "Bookmark name", placeholder: "introduction" }
          : { title: "Edit bookmark", label: "Bookmark name", placeholder: "introduction", confirmLabel: "Update" };
      case "link":
        if (dialog.internal) {
          return dialog.existingLink
            ? { title: "Edit internal link", label: "Bookmark", placeholder: "introduction", confirmLabel: "Update", description: "The link jumps to this bookmark inside the document." }
            : { title: "Add internal link", label: "Bookmark", placeholder: "introduction", description: "The link jumps to this bookmark inside the document." };
        }
        return dialog.existingLink
          ? { title: "Edit link", label: "Address", placeholder: "https://example.com", confirmLabel: "Update", description: "Enter a web address, or #name to link to a bookmark in this document." }
          : { title: "Add link", label: "Address", placeholder: "https://example.com", description: "Enter a web address, or #name to link to a bookmark in this document." };
      case "comment":
        return { title: "Add a comment", description: "The comment stays inside Sentence and is not written into the LaTeX.", label: "Comment", placeholder: "What should be reviewed?", multiline: true, confirmLabel: "Comment" };
      case "include-file":
        return {
          title: "Insert text from file",
          description:
            "Choose a LaTeX file in this project. Its text prints at the cursor and updates on the next compile.",
          label: "Project file",
          placeholder: dialog.files[0] ?? "sections/introduction.tex",
          confirmLabel: "Insert",
        };
      default:
        return { title: "", label: "" };
    }
  }, [dialog]);

  const handleImageSelected = async (file: File) => {
    const current = workspaceRef.current;
    if (!current) return;
    // The picker's accept attribute is only a hint. A GIF or WebP decodes fine
    // in the browser but LaTeX cannot embed it, so the export would gain an
    // \includegraphics no engine can load. Match the extension the desktop
    // import accepts instead of trusting the dialog.
    if (!/\.(?:png|jpe?g)$/i.test(file.name)) {
      setToast(`“${file.name}” is not a PNG or JPEG image. Choose a PNG or JPEG file.`);
      return;
    }
    let dataUrl: string;
    try {
      dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
    } catch {
      // A file that cannot be read at all (permissions, a vanished volume)
      // must still say so instead of failing silently as an unhandled
      // rejection.
      setToast(`“${file.name}” could not be read. Choose a PNG or JPEG file.`);
      return;
    }
    const base64 = dataUrl.split(",")[1] ?? "";
    const size = await measureImage(dataUrl);
    // A file that the browser cannot decode would become a figure with no
    // picture and an \includegraphics with no size, so refuse it up front
    // instead of adding a broken image to the document.
    if (!size) {
      setToast(`“${file.name}” is not a readable image. Choose a PNG or JPEG file.`);
      return;
    }
    const dimensions: Record<string, string> = {
      naturalWidth: String(size.width),
      naturalHeight: String(size.height),
    };
    if (isDesktop && current.path) {
      try {
        const relative = await importImage(current.path, file.name, base64);
        const absolute = joinProjectPath(current.path, relative);
        await authorizeAsset(absolute);
        insertImage(editor, {
          src: assetUrl(current.path, relative),
          alt: file.name,
          path: relative,
          ...dimensions,
        });
        markDirty();
        return;
      } catch (error) {
        // Never fall through to the browser branch here: it would insert a
        // data URL with a path that was never written to disk, and the export
        // would then reference an asset that does not exist.
        setToast(error instanceof Error ? error.message : String(error));
        return;
      }
    }
    if (isDesktop) {
      // A desktop document with no project folder yet cannot own assets; ask
      // for the save instead of writing an unreachable path into the model.
      setToast("Save the project before inserting images.");
      return;
    }
    insertImage(editor, {
      src: dataUrl,
      alt: file.name,
      path: uniqueImageAssetPath(file.name, documentImagePaths(current.document)),
      ...dimensions,
    });
  };

  const refreshGit = async () => {
    const current = workspaceRef.current;
    if (!current?.path) return;
    try {
      const state = await getGitState(current.path);
      setWorkspace((next) => next ? { ...next, git: state } : next);
    } catch (error) {
      setToast(error instanceof Error ? error.message : String(error));
    }
  };

  // Git actions that rewrite the working tree (pull, branch switch, merge)
  // must reload the project from disk, otherwise the editor keeps showing the
  // text that was on screen before the action.
  const reloadProjectFromDisk = async (path: string) => {
    const snapshot = await openProject(path);
    const loaded = hydrate(snapshot);
    const prepared = await prepareWorkspace(loaded);
    adoptWorkspace(prepared);
    if (prepared !== loaded) markDirty();
  };

  const runGit = async (
    action: () => Promise<GitState>,
    success: string,
    reload = false,
  ) => {
    const current = workspaceRef.current;
    if (!current?.path) {
      setToast("Save or open a project before using Git.");
      return;
    }
    if (historyPreviewRef.current) closeHistoryPreview();
    setGitBusy(true);
    try {
      await persist();
      await action();
      if (reload && isDesktop) await reloadProjectFromDisk(current.path);
      await refreshGit();
      setGitDiff(await getGitDiff(current.path));
      setToast(success);
    } catch (error) {
      setToast(error instanceof Error ? error.message : String(error));
    } finally {
      setGitBusy(false);
    }
  };

  const handleSave = async () => {
    const saved = await persist();
    if (saved) {
      await refreshGit();
      // A draft that still cannot be parsed stays pending; keep its error
      // visible instead of reporting the whole document as saved.
      if (!sourceDirtyRef.current) {
        setToast(isDesktop ? "Saved to disk." : "Saved in this browser.");
      }
    }
  };

  const handlePublish = async (repositoryName: string, isPrivate: boolean) => {
    const current = workspaceRef.current;
    if (!current?.path || !githubToken) {
      setToast("Connect GitHub before publishing.");
      return;
    }
    setGitBusy(true);
    try {
      await persist();
      const repository = await publishGitHubRepository(
        current.path,
        githubToken,
        repositoryName,
        isPrivate,
      );
      await refreshGit();
      setToast(`Published ${repository.name ?? repositoryName} to GitHub.`);
    } catch (error) {
      setToast(error instanceof Error ? error.message : String(error));
    } finally {
      setGitBusy(false);
    }
  };

  const findSource = sourceFile === "document.tex" ? source : workspace?.bibliography ?? "";
  const findOptions = { matchCase: find.matchCase, wholeWord: find.wholeWord };
  const findRanges = findTextRanges(findSource, find.query, findOptions);
  const visualFindMatches = useMemo(
    () => (editor ? findDocumentMatches(editor.state.doc, find.query, findOptions) : []),
    [editor, editorVersion, find.query, find.matchCase, find.wholeWord],
  );
  // In Split the bar follows the pane it was opened from instead of always
  // searching the visual document.
  const activeFindPane = mode === "split" ? findPane : mode === "source" ? "source" : "visual";
  const findMatches = activeFindPane === "source" ? findRanges : visualFindMatches;
  const activeFindIndex = findMatches.length ? Math.min(find.current, findMatches.length - 1) : 0;
  const findPosition = findMatches.length ? `${activeFindIndex + 1}/${findMatches.length}` : "No matches";

  useEffect(() => {
    if (!editor || (!find.open && !find.query)) return;
    setFindHighlight(editor, find.open ? find.query : "", find.open ? activeFindIndex : 0, findOptions);
    if (find.open && activeFindPane === "visual") {
      const range = visualFindMatches[activeFindIndex]?.ranges[0];
      if (range) revealFindMatch(editor, range);
    }
  }, [editor, find.open, find.query, activeFindIndex, activeFindPane, find.matchCase, find.wholeWord]);

  const openFind = (withReplace: boolean) => {
    // In Split, the pane that owns the keyboard owns the Find bar too. Clicking
    // a source tab leaves focus in the source column, so Ctrl+F there searches
    // the bibliography rather than the visual page.
    const active = document.activeElement;
    const focusedPane: "visual" | "source" | null =
      active instanceof HTMLElement
        ? active.closest(".source-column") ? "source" : active.closest(".editor-column") ? "visual" : null
        : null;
    const pane: "visual" | "source" =
      mode === "source" ? "source" : mode === "split" ? focusedPane ?? findPane : "visual";
    setFindPane(pane);
    let selected = "";
    if (pane === "source") {
      const textarea = sourceTextarea.current;
      if (textarea) selected = textarea.value.slice(textarea.selectionStart, textarea.selectionEnd);
    } else if (editor && !editor.state.selection.empty) {
      const { from, to } = editor.state.selection;
      selected = editor.state.doc.textBetween(from, to, " ");
    }
    setFind((current) => ({
      open: true,
      query: selected || current.query,
      replacement: current.replacement,
      showReplace: withReplace || current.showReplace,
      matchCase: current.matchCase,
      wholeWord: current.wholeWord,
      current: 0,
    }));
    window.requestAnimationFrame(() => {
      findInput.current?.focus();
      findInput.current?.select();
    });
  };

  const focusWritingSurface = () => {
    if (mode === "source") {
      sourceTextarea.current?.focus();
      return;
    }
    // Focus the DOM directly: the Tiptap focus command defers to the next frame,
    // and a keystroke that lands before that frame is swallowed.
    if (editor) editor.view.focus();
    else document.querySelector<HTMLElement>(".sentence-editor")?.focus();
  };

  const closeFind = () => {
    setFind((current) => ({ ...current, open: false }));
    window.requestAnimationFrame(() => {
      if (activeFindPane === "source") sourceTextarea.current?.focus();
      else editor?.commands.focus();
    });
  };

  // Escape belongs to the find bar while it is open: both writing surfaces have
  // their own Escape shortcut that leaves the pane (the visual page hands focus
  // to the next control, which in Split is the LaTeX textarea). Taking the key
  // in the capture phase keeps that shortcut from running, so closing Find
  // returns focus to the pane the bar is over.
  const closeFindOnEscape = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key !== "Escape" || !find.open) return;
    event.preventDefault();
    event.stopPropagation();
    closeFind();
  };

  const moveFind = (step: number) => {
    if (!findMatches.length) return;
    const next = (activeFindIndex + step + findMatches.length) % findMatches.length;
    setFind((current) => ({ ...current, current: next }));
    if (activeFindPane === "source") {
      const range = findRanges[next];
      const textarea = sourceTextarea.current;
      if (range && textarea) {
        textarea.setSelectionRange(range.from, range.to);
        const line = findSource.slice(0, range.from).split("\n").length - 1;
        textarea.scrollTop = Math.max(0, (line - 3) * 22);
      }
      return;
    }
    if (!editor) return;
    const ranges = visualFindMatches[next]?.ranges;
    if (!ranges?.length) return;
    editor.view.dispatch(
      editor.state.tr
        .setSelection(TextSelection.create(editor.state.doc, ranges[0].from, ranges[ranges.length - 1].to))
        .scrollIntoView(),
    );
    revealFindMatch(editor, ranges[0]);
  };

  const replaceFind = (all: boolean) => {
    if (!find.query) return;
    if (activeFindPane === "source") {
      if (!findRanges.length) return;
      const next = replaceTextMatches(
        findSource,
        find.query,
        find.replacement,
        findOptions,
        all,
        activeFindIndex,
      );
      if (next !== findSource) {
        if (sourceFile === "document.tex") handleSourceChange(next);
        else handleBibliographyChange(next);
        // Make Replace all one step the source editor can undo back to the
        // exact bytes it showed before, instead of rewriting the draft.
        setSourceUndoableReplace((count) => count + 1);
      }
    } else if (editor) {
      if (!visualFindMatches.length) return;
      const tr = replaceDocumentMatches(
        editor.state,
        find.query,
        find.replacement,
        findOptions,
        all,
        activeFindIndex,
      );
      if (tr) {
        editor.view.dispatch(tr);
        // Hand focus back so Ctrl+Z undoes the replacement right away.
        editor.view.focus();
      }
    }
    setFind((current) => ({ ...current, current: 0 }));
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // A modal dialog owns the keyboard while it is open: background shortcuts
      // must not run or move focus out of the dialog.
      if (document.querySelector(".modal-backdrop")) return;
      const mod = event.ctrlKey || event.metaKey;
      const target = event.target;
      const inEditor = target instanceof HTMLElement && Boolean(target.closest(".sentence-editor"));
      const inTextField = target instanceof HTMLElement && (
        target.matches("input, textarea, select") ||
        (target.isContentEditable && !inEditor)
      );
      const editingDocument = mode !== "source" && !inTextField && !dialog && !mathEditor;
      const pressedDigit = (digit: string) =>
        event.key === digit || event.code === `Digit${digit}` || event.code === `Numpad${digit}`;
      if (isDesktop && mod && !event.altKey && event.key === "Tab") {
        event.preventDefault();
        cycleTab(event.shiftKey ? -1 : 1);
      }
      // F6 returns the keyboard to the page from anywhere in the chrome, the
      // mirror of Escape leaving it. Plain F6 so it matches Word's pane key.
      if (event.key === "F6" && !mod && !event.altKey && !event.shiftKey) {
        event.preventDefault();
        focusWritingSurface();
      }
      if (mod && event.altKey && !event.shiftKey) {
        const nextMode: EditorMode | null = pressedDigit("1") ? "visual" : pressedDigit("2") ? "source" : pressedDigit("3") ? "split" : null;
        if (nextMode) {
          event.preventDefault();
          handleModeChange(nextMode);
        }
      }
      // Ctrl/Cmd+= and Ctrl/Cmd+- step the page zoom, Ctrl/Cmd+0 returns to
      // 100%, matching the status bar. The keys stay global rather than
      // editor-only: a text field has no editing use for them, and a reader
      // editing the LaTeX source in Split still needs to resize the page beside
      // it. Modal dialogs are handled above, so this never zooms behind one.
      if (mod && !event.altKey && !mathEditor) {
        const step =
          event.key === "=" || event.key === "+" || event.code === "NumpadAdd"
            ? 10
            : event.key === "-" || event.key === "_" || event.code === "NumpadSubtract"
              ? -10
              : null;
        if (step !== null) {
          event.preventDefault();
          stepZoom(step);
        } else if (pressedDigit("0")) {
          event.preventDefault();
          applyZoomChange({ mode: "custom", percent: 100 });
        }
      }
      if (mod && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void handleSave();
      }
      if (mod && event.key.toLowerCase() === "p") {
        event.preventDefault();
        void handlePrint();
      }
      if (mod && event.key === "Enter") {
        // Handled in the capture phase so ProseMirror never sees Mod+Enter.
        return;
      }
      if (mod && event.key.toLowerCase() === "f") {
        event.preventDefault();
        if (findInput.current?.closest(".find-bar")?.contains(document.activeElement)) {
          findInput.current.select();
        } else {
          openFind(find.showReplace);
        }
      }
      if (mod && event.key.toLowerCase() === "h") {
        event.preventDefault();
        if (find.open) setFind((current) => ({ ...current, showReplace: true }));
        else openFind(true);
      }
      if (editingDocument && mod && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        openLinkDialog();
      }
      // Inside the page Tiptap already owns these list shortcuts; outside it,
      // route them to the same commands against the current selection.
      if (editingDocument && !inEditor && mod && event.shiftKey && !event.altKey && editor) {
        if (pressedDigit("7")) {
          event.preventDefault();
          toggleList(editor, "orderedList");
        } else if (pressedDigit("8")) {
          event.preventDefault();
          toggleList(editor, "bulletList");
        }
      }
      if (editingDocument && mod && !event.shiftKey && !event.altKey) {
        const spacing: ProjectSettings["lineSpacing"] | null = pressedDigit("1") ? "single" : pressedDigit("2") ? "double" : pressedDigit("5") ? "onehalf" : null;
        if (spacing) {
          event.preventDefault();
          handleSettingsChange({ lineSpacing: spacing });
        }
      }
      if (event.key === "Escape" && find.open) {
        event.preventDefault();
        closeFind();
      }
    };
    // Tiptap binds Mod+Enter to hardBreak on the editor DOM; capture on window
    // so Ctrl+Enter only compiles and never edits or replaces the selection.
    const onKeyDownCapture = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key !== "Enter") return;
      if (document.querySelector(".modal-backdrop")) return;
      const target = event.target;
      if (target instanceof HTMLElement && target.closest("input, textarea, select")) return;
      event.preventDefault();
      event.stopPropagation();
      void handleCompile();
    };
    window.addEventListener("keydown", onKeyDownCapture, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDownCapture, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  });

  const [visualPages, setVisualPages] = useState<number | null>(null);
  const statistics = useMemo(
    () =>
      workspace
        ? documentStatistics(workspace.document, workspace.settings, visualPages ?? undefined)
        : null,
    [workspace?.document, workspace?.settings, visualPages],
  );
  const words = statistics?.words ?? 0;
  const pages = visualPages ?? statistics?.pages ?? 1;
  const branch = workspace?.git.status.branch ?? "main";
  const showTabs = isDesktop && tabs.length > 0;
  const activeTabIndex = tabs.findIndex((tab) => tab.path === workspace?.path);

  const findBar = find.open ? (
    <FindBar
      query={find.query}
      replacement={find.replacement}
      showReplace={find.showReplace}
      matchCase={find.matchCase}
      wholeWord={find.wholeWord}
      position={findPosition}
      inputRef={findInput}
      onQueryChange={(query) => setFind((current) => ({ ...current, query, current: 0 }))}
      onMatchCaseChange={(matchCase) => setFind((current) => ({ ...current, matchCase, current: 0 }))}
      onWholeWordChange={(wholeWord) => setFind((current) => ({ ...current, wholeWord, current: 0 }))}
      onReplacementChange={(replacement) => setFind((current) => ({ ...current, replacement }))}
      onToggleReplace={() => setFind((current) => ({ ...current, showReplace: !current.showReplace }))}
      onNext={() => moveFind(1)}
      onPrevious={() => moveFind(-1)}
      onReplace={() => replaceFind(false)}
      onReplaceAll={() => replaceFind(true)}
      onClose={closeFind}
    />
  ) : null;

  if (!workspace) {
    return (
      <>
        <StartScreen
          recent={recent}
          onNew={() => {
            if (isDesktop) setNewProjectOpen(true);
            else adoptWorkspace(demoWorkspace());
          }}
          onOpen={() => void handleOpen()}
          onOpenRecent={(path) => void handleOpenRecent(path)}
          onClone={requestClone}
        />
        <NewProjectDialog open={newProjectOpen} onClose={() => setNewProjectOpen(false)} onCreate={(name, path) => void handleCreate(name, path)} />
        <GitHubAuthDialog open={githubOpen} onClose={() => setGithubOpen(false)} onConnected={handleGitHubConnected} />
        <CloneProjectDialog
          open={cloneOpen}
          token={githubToken}
          onClose={() => { setCloneOpen(false); setPendingClone(false); }}
          onCloned={(project) => void prepareWorkspace(hydrate(project)).then(adoptWorkspace)}
        />
        {toast ? <div className="toast" role="alert">{toast}</div> : null}
      </>
    );
  }

  const activeStatistics: DocumentStatistics = statistics ?? {
    pages: 1,
    words: 0,
    charactersWithSpaces: 0,
    charactersNoSpaces: 0,
    paragraphs: 0,
    readingTimeMinutes: 0,
  };

  return (
    <div className={`app-shell ${showTabs ? "with-document-tabs" : ""}`}>
      <a
        className="skip-link"
        href="#document-stage"
        onClick={(event) => {
          event.preventDefault();
          focusWritingSurface();
        }}
      >
        Skip to writing surface
      </a>
      <TopBar
        projectName={workspace.name}
        saveState={saveState}
        branch={branch}
        dirty={dirty}
        onSave={() => void handleSave()}
        onOpenSettings={() => { setInspectorOpen(true); setGitOpen(false); }}
        onOpenGit={() => { setGitOpen(!gitOpen); setInspectorOpen(false); }}
        onHome={() => void goHome()}
      />
      <Ribbon
        editor={editor}
        activeTab={ribbonTab}
        mode={mode}
        settings={workspace.settings}
        zoom={effectiveZoom}
        zoomSetting={zoomSetting}
        sectionMargins={currentSectionMargins(editor, workspace.document, workspace.settings)}
        sectionPageNumbering={currentSectionPageNumbering(editor, workspace.document)}
        sectionStart={currentSectionStart(editor, workspace.document)}
        tracking={tracking}
        compiling={compiling}
        pendingRevisionCount={pendingRevisions(editorRevisions).length}
        formattingMarks={formattingMarks}
        editorVersion={editorVersion}
        inspectorOpen={inspectorOpen}
        gitOpen={gitOpen}
        onTabChange={setRibbonTab}
        onModeChange={handleModeChange}
        onSettingsChange={handleSettingsChange}
        onZoomChange={applyZoomChange}
        onInsertImage={() => imageInput.current?.click()}
        onInsertIncludeFile={() => void openIncludeFileDialog()}
        onInsertMath={(display) =>
          setMathEditor({ display, environment: "", latex: "", numbered: false, label: "", editing: false })
        }
        onInsertCitation={openReferences}
        onInsertFootnote={() => setDialog({ kind: "footnote" })}
        onInsertEndnote={() => setDialog({ kind: "endnote" })}
        onInsertCrossReference={() => setDialog({ kind: "cross-reference" })}
        onInsertIndexEntry={() => setDialog({ kind: "index-entry" })}
        onInsertDateField={() => setDialog({ kind: "dateField" })}
        onInsertBookmark={() => setDialog({ kind: "bookmark" })}
        onInsertLink={openLinkDialog}
        onInsertInternalLink={() => openLinkDialog(true)}
        onInsertToc={insertTableOfContents}
        onInsertListOfFigures={insertListOfFigures}
        onInsertListOfTables={insertListOfTables}
        onInsertPageBreak={() => insertPageFurniture(editor, "pageBreak")}
        onInsertBreak={(breakType) => insertPageFurniture(editor, breakNodeType(breakType))}
        onInsertSectionBreak={insertSectionBreak}
        onSectionMarginsChange={handleSectionMarginsChange}
        onSectionPageNumberStartChange={handleSectionPageNumberStartChange}
        onSectionStartChange={handleSectionStartChange}
        onToggleFormattingMarks={() => setFormattingMarks((current) => !current)}
        onToggleTracking={() => {
          const next = !tracking;
          if (!next) commitTrackedRevision();
          setTracking(next);
          revisionBaseline.current = next ? workspaceRef.current?.document ?? null : null;
          setToast(next ? "Track changes is on." : "Track changes is off.");
          // The toggle lives on the ribbon, so clicking it takes the keyboard away
          // from the document and the next keystrokes go nowhere. Hand it back.
          focusWritingSurface();
        }}
        onAcceptAllRevisions={() => acceptTrackedChanges(activeRevisionIds())}
        onRejectAllRevisions={() => rejectTrackedChanges(activeRevisionIds())}
        onAddComment={() => setDialog({ kind: "comment" })}
        onOpenGit={() => { setGitOpen(true); setInspectorOpen(false); }}
        onToggleInspector={() => { setInspectorOpen(!inspectorOpen); setGitOpen(false); }}
        onCompile={() => void handleCompile()}
        onCompare={() => void handleCompare()}
        onOpenWordCount={() => setStatisticsOpen(true)}
        onPrint={() => void handlePrint()}
        onExportArxiv={() => { setArxivError(null); setArxivOpen(true); }}
        onExportLatex={() => void handleExportText("latex")}
        onExportHtml={() => void handleExportText("html")}
        onExportMarkdown={() => void handleExportText("markdown")}
      />
      {showTabs ? (
        <WorkspaceTabs
          tabs={tabs}
          activePath={workspace.path}
          onSelect={openTab}
          onClose={(path) => void closeTab(path)}
          onNew={() => setNewProjectOpen(true)}
          onOpen={() => void handleOpen()}
        />
      ) : null}
      <div
        className="workspace-row"
        id={showTabs ? WORKSPACE_PANEL_ID : undefined}
        role={showTabs ? "tabpanel" : undefined}
        aria-labelledby={showTabs && activeTabIndex >= 0 ? workspaceTabId(activeTabIndex) : undefined}
      >
        <Sidebar
          open={sidebarOpen}
          panel={sidebarPanel}
          document={workspace.document}
          comments={workspace.comments}
          revisions={editorRevisions}
          history={workspace.git.history}
          selectedCommitId={historyPreview?.commitId ?? null}
          historyLoadingId={historyLoadingId}
          historyPreviewRevision={historyPreview?.revision ?? null}
          onSelectHistoryCommit={(commit) => void selectHistoryCommit(commit)}
          bibliography={workspace.bibliography}
          activeCommentId={activeCommentId}
          canInsertCitations={mode !== "source"}
          onPanelChange={setSidebarPanel}
          onBibliographyChange={handleBibliographyChange}
          onInsertCitationKey={insertCitation}
          onInsertCitationManually={() => setDialog({ kind: "citation" })}
          onAddBibliographyEntry={() => {
            setBibliographySeed("");
            setBibliographyEntry(null);
          }}
          onAddBibliographyEntryForKey={(key) => {
            setBibliographySeed(key);
            setBibliographyEntry(null);
          }}
          onEditBibliographyEntry={(entry) => setBibliographyEntry(entry)}
          onHeadingClick={(position) => {
            // Move the caret into the heading too: activating an outline entry
            // is a navigation, so the next keystroke must land in the document
            // instead of the sidebar button that kept focus.
            if (editor && !editor.isDestroyed) {
              let index = 0;
              let target: number | null = null;
              editor.state.doc.descendants((node, pos) => {
                if (target !== null) return false;
                if (node.type.name === "heading" && index++ === position) target = pos + 1;
                return target === null;
              });
              // Centring below scrolls explicitly, so keep the focus command from
              // queuing its own scrollIntoView: that deferred jump lands one frame
              // later and snaps the heading to the nearest edge instead.
              if (target !== null) editor.chain().focus(null, { scrollIntoView: false }).setTextSelection(target).run();
            }
            const heading = document.querySelectorAll<HTMLElement>(".sentence-editor h1, .sentence-editor h2, .sentence-editor h3")[position];
            if (!heading) return;
            // Pagination pads a heading that has to move past a page boundary,
            // so its box centre can sit a page below the text. Centre the text
            // line itself.
            const range = window.document.createRange();
            range.selectNodeContents(heading);
            const textBounds = range.getBoundingClientRect();
            const textTop = textBounds.height > 0 ? textBounds.top : heading.getBoundingClientRect().top;
            const scroller = heading.closest<HTMLElement>(".visual-editor-scroll");
            if (!scroller) {
              heading.scrollIntoView({ behavior: "smooth", block: "center" });
              return;
            }
            const bounds = scroller.getBoundingClientRect();
            scroller.scrollTo({
              top: Math.max(0, scroller.scrollTop + textTop - (bounds.top + scroller.clientHeight / 2)),
              behavior: "smooth",
            });
          }}
          onCommentSelected={(id) => {
            setActiveCommentId(id);
            setCommentReveal((count) => count + 1);
            setSidebarPanel("comments");
          }}
          onResolveComment={(id, resolved) => {
            const thread = workspace.comments.find((item) => item.id === id);
            setWorkspace((current) => current ? {
              ...current,
              comments: current.comments.map((item) => item.id === id ? { ...item, resolved } : item),
            } : current);
            // A resolved thread leaves the comment margin, so its highlight is
            // no longer the selected one.
            if (resolved && thread) {
              setActiveCommentId((current) => current === thread.markId ? null : current);
            }
            markDirty();
          }}
          onDeleteComment={(id) => {
            const thread = workspace.comments.find((item) => item.id === id);
            if (!thread) return;
            // Removing the mark is an editor edit, so Ctrl+Z puts it back.
            // Stash the thread (with its replies) before that edit lands; the
            // undo handler restores it when the mark reappears.
            if (editor) {
              undoneCommentThreads.current = [
                thread,
                ...undoneCommentThreads.current.filter((item) => item.id !== thread.id),
              ];
              editor.chain().removeComment(thread.markId).run();
            }
            setWorkspace((current) => current ? {
              ...current,
              document: editor ? current.document : withoutCommentMark(current.document, thread.markId),
              comments: current.comments.filter((item) => item.id !== id),
            } : current);
            if (activeCommentId === thread.markId) setActiveCommentId(null);
            markDirty();
            // Removing the focused Delete button drops focus on <body>, where
            // the next keystrokes vanish. Hand the keyboard back to the text.
            window.requestAnimationFrame(focusWritingSurface);
          }}
          onAddReply={(id, body) => {
            setWorkspace((current) => current ? {
              ...current,
              comments: current.comments.map((thread) => thread.id === id ? {
                ...thread,
                replies: [...thread.replies, {
                  id: crypto.randomUUID(),
                  author: gitAuthor.name || current.settings.author || "You",
                  body,
                  createdAt: new Date().toISOString(),
                }],
              } : thread),
            } : current);
            markDirty();
          }}
          onAcceptRevision={(id) => acceptTrackedChanges([id])}
          onRejectRevision={(id) => rejectTrackedChanges([id])}
          onAcceptAllRevisions={() => acceptTrackedChanges(activeRevisionIds())}
          onRejectAllRevisions={() => rejectTrackedChanges(activeRevisionIds())}
        />
        <main className="document-stage" id="document-stage">
          <div className={`editor-workspace layout-${mode} ${previewOpen ? "with-preview" : ""}`}>
            {mode === "visual" || mode === "split" ? (
              <section
                className="editor-column"
                onKeyDownCapture={closeFindOnEscape}
                onFocusCapture={() => setFindPane("visual")}
                onPointerDownCapture={() => setFindPane("visual")}
              >
                {activeFindPane === "visual" ? findBar : null}
                {sidebarOpen ? null : (
                  <button className="restore-sidebar" type="button" onClick={() => setSidebarOpen(true)} title="Show navigation" aria-label="Show navigation">
                    <FolderOpen size={15} />
                  </button>
                )}
                {historyPreview ? (
                  <div className="history-preview-bar" role="status">
                    <Eye size={14} />
                    <p>
                      Viewing commit <code>{historyPreview.shortId}</code>
                      <span>{historyPreview.message}</span>
                      <small>Changes against the previous commit are highlighted. Editing is off while previewing.</small>
                    </p>
                    <button className="secondary-button small" type="button" onClick={closeHistoryPreview}>
                      Back to current
                    </button>
                  </div>
                ) : null}
                <Suspense fallback={<div className="editor-loading">Opening document</div>}>
                  <EditorSurface
                    document={historyPreview ? historyPreview.document : workspace.document}
                    settings={historyPreview ? historyPreview.settings : workspace.settings}
                    comments={historyPreview ? [] : workspace.comments}
                    activeCommentId={historyPreview ? null : activeCommentId}
                    commentReveal={commentReveal}
                    revisions={historyPreview ? [historyPreview.revision] : editorRevisions}
                    formattingMarks={formattingMarks}
                    editable={!historyPreview}
                    zoom={zoomSetting}
                    onZoomStep={stepZoom}
                    onZoomResolved={reportEffectiveZoom}
                    onUpdate={handleDocumentUpdate}
                    onTitleChange={(title) => {
                      if (!historyPreviewRef.current) handleSettingsChange({ title });
                    }}
                    onReady={setEditor}
                    onStateChange={bumpEditorVersion}
                    onCommentSelected={(id) => {
                      setActiveCommentId(id);
                      setCommentReveal((count) => count + 1);
                      setSidebarOpen(true);
                      setSidebarPanel("comments");
                    }}
                    onEditMath={(latex, display, environment, numbered, label) =>
                      setMathEditor({ display, environment, latex, numbered, label, editing: true })
                    }
                    onEditFootnote={(text, position) => {
                      const attrs = editor?.state.doc.nodeAt(position)?.attrs;
                      setDialog({
                        kind: "footnote",
                        initialValue: text,
                        initialMark: typeof attrs?.mark === "string" ? attrs.mark : undefined,
                        position,
                      });
                    }}
                    onEditEndnote={(text, position) => setDialog({ kind: "endnote", initialValue: text, position })}
                    onEditCitation={(key, position) => setDialog({ kind: "citation", initialValue: key, position })}
                    onEditBookmark={(name, position) => setDialog({ kind: "bookmark", initialValue: name, position })}
                    onEditCrossReference={(label, position) => setDialog({ kind: "cross-reference", initialValue: label, position })}
                    onEditIndexEntry={(term, position) => setDialog({ kind: "index-entry", initialValue: term, position })}
                    onEditDateField={(format, position) => setDialog({ kind: "dateField", initialValue: format, position })}
                    onPageCountChange={setVisualPages}
                  />
                </Suspense>
              </section>
            ) : null}
            {mode === "source" || mode === "split" ? (
              <section
                className="source-column"
                onKeyDownCapture={closeFindOnEscape}
                onFocusCapture={() => setFindPane("source")}
                onPointerDownCapture={() => setFindPane("source")}
              >
                {activeFindPane === "source" ? findBar : null}
                <header className="source-header">
                  <div className="source-file-tabs">
                    <div role="tablist" aria-label="Source files" ref={sourceFileTabs}>
                      <button
                        type="button"
                        role="tab"
                        id={sourceTabId("document.tex")}
                        aria-selected={sourceFile === "document.tex"}
                        aria-controls="source-editor-panel"
                        tabIndex={sourceFile === "document.tex" ? 0 : -1}
                        className={sourceFile === "document.tex" ? "active" : ""}
                        onClick={() => setSourceFile("document.tex")}
                        onKeyDown={(event) => handleSourceTabKeyDown(event, 0)}
                      >document.tex</button>
                      <button
                        type="button"
                        role="tab"
                        id={sourceTabId("references.bib")}
                        aria-selected={sourceFile === "references.bib"}
                        aria-controls="source-editor-panel"
                        tabIndex={sourceFile === "references.bib" ? 0 : -1}
                        className={sourceFile === "references.bib" ? "active" : ""}
                        onClick={() => setSourceFile("references.bib")}
                        onKeyDown={(event) => handleSourceTabKeyDown(event, 1)}
                      >references.bib</button>
                    </div>
                    <small>{(sourceFile === "document.tex" ? source : workspace.bibliography).split("\n").length} lines</small>
                  </div>
                  <div>
                    {sourceFile === "document.tex" ? (
                      <>
                        <button className="secondary-button small" type="button" onClick={() => {
                          const hadDraft = sourceDirtyRef.current;
                          const latex = documentToLatex(workspace.document, workspace.settings);
                          setSource(latex);
                          setSourceDirty(false);
                          sourceDirtyRef.current = false;
                          sourceDraftDocument.current = null;
                          sourceDraftWarning.current = false;
                          discardSourceDraft();
                          setSourceUndoableReplace((value) => value + 1);
                          if (hadDraft) {
                            setToast("LaTeX regenerated from the visual document. Press Ctrl+Z to restore the draft.");
                          } else {
                            warnSourceLoss();
                          }
                          // The editor takes the keyboard back once the
                          // regenerated text is in place, so the next keystrokes
                          // and Ctrl+Z act on the source, not this button.
                        }}>
                          Refresh from visual
                        </button>
                        <button className="accent-button small" type="button" onClick={applySourceFromButton} disabled={!sourceDirty}>
                          Apply source
                        </button>
                      </>
                    ) : (
                      <button className="secondary-button small" type="button" onClick={() => void handleSave()}>Save bibliography</button>
                    )}
                  </div>
                </header>
                <SourceEditor
                  value={sourceFile === "document.tex" ? source : workspace.bibliography}
                  onChange={sourceFile === "document.tex" ? handleSourceChange : handleBibliographyChange}
                  activeLine={sourceFile === "document.tex" ? compileResult?.diagnostics.find((item) => item.line)?.line : undefined}
                  errorLine={sourceFile === "document.tex" ? sourceParseError?.line ?? undefined : undefined}
                  textareaRef={sourceTextarea}
                  historyRef={sourceHistory}
                  historyKey={sourceFile}
                  fileName={sourceFile}
                  tabId={sourceTabId(sourceFile)}
                  undoBoundary={sourceUndoBoundary}
                  undoableReplace={sourceUndoableReplace}
                />
                {sourceFile === "document.tex" && sourceParseError ? (
                  <p className="source-parse-error" role="alert">{sourceParseError.message}</p>
                ) : null}
              </section>
            ) : null}
            {previewOpen ? (
              <section className="preview-column">
                <header className="preview-column-header">
                  <span>{previewComparison ? "Comparison" : "Compiled document"}</span>
                  <IconButton label="Close preview" onClick={() => setPreviewOpen(false)}><X size={15} /></IconButton>
                </header>
                <PdfPreview
                  compileResult={compileResult}
                  compiling={compiling}
                  comparison={previewComparison}
                  onCompile={() => void handleCompile()}
                  onExport={() => void handleExportPdf()}
                />
              </section>
            ) : null}
          </div>
        </main>
        {gitOpen ? (
          <GitPanel
            open
            projectName={workspace.name}
            git={workspace.git}
            author={gitAuthor}
            account={githubAccount}
            busy={gitBusy}
            githubConnected={Boolean(githubToken)}
            diff={gitDiff}
            onClose={() => setGitOpen(false)}
            onAuthorChange={(patch) => setGitAuthor((author) => ({ ...author, ...patch }))}
            onCommit={(message) => void runGit(() => commitChanges(workspace.path, message, gitAuthor), "Commit created.")}
            onCreateBranch={(name) => void runGit(() => createBranch(workspace.path, name), `Branch ${name} created.`)}
            onCheckoutBranch={(name) => void runGit(() => checkoutBranch(workspace.path, name), `Checked out ${name}.`, true)}
            onMergeBranch={(name) => void runGit(() => mergeBranch(workspace.path, name, gitAuthor), `Merged ${name}.`, true)}
            onFetch={() => void runGit(() => fetchRemote(workspace.path, githubToken), "Fetched remote changes.")}
            onPull={() => void runGit(() => pullRemote(workspace.path, githubToken), "Pulled remote changes.", true)}
            onPush={() => void runGit(() => pushRemote(workspace.path, githubToken), "Pushed branch to GitHub.")}
            onSetRemote={(url) => void runGit(() => setRemote(workspace.path, url), "Remote configured.")}
            onConnectGitHub={() => setGithubOpen(true)}
            onPublish={(name, isPrivate) => void handlePublish(name, isPrivate)}
            onLoadDiff={() => void getGitDiff(workspace.path).then(setGitDiff).catch((error) => setToast(String(error)))}
            onLoadCommitDiff={(commitId) => getCommitDiff(workspace.path, commitId)}
          />
        ) : null}
        {inspectorOpen && !gitOpen ? (
          <Inspector
            open
            settings={workspace.settings}
            sections={workspace.document.sections}
            sectionIndex={currentSectionIndex(editor, workspace.document)}
            gitAuthor={gitAuthor}
            projectPath={workspace.path}
            onClose={() => setInspectorOpen(false)}
            onSettingsChange={handleSettingsChange}
            onSectionChange={handleCurrentSectionChange}
            onGitAuthorChange={(patch) => setGitAuthor((author) => ({ ...author, ...patch }))}
          />
        ) : null}
      </div>
      <StatusBar
        words={words}
        pages={pages}
        mode={mode}
        branch={branch}
        tracking={tracking}
        zoom={effectiveZoom}
        zoomSetting={zoomSetting}
        compileState={compiling ? "compiling" : compileResult?.success ? "success" : compileResult ? "error" : "idle"}
        onZoomChange={applyZoomChange}
        onZoomStep={stepZoom}
        onModeChange={handleModeChange}
        onOpenWordCount={() => setStatisticsOpen(true)}
      />
      {saveError ? (
        <button className="save-error" type="button" title={saveError} aria-label={`Retry save: ${saveError}`} onClick={() => void handleSave()}>
          <Save size={14} />
          {/* The reason must stay readable after the toast is gone, not only in
              the button's tooltip and accessible name. */}
          <span className="save-error-reason">{saveError}</span>
          <span className="save-error-action">Retry save</span>
        </button>
      ) : null}
      {toast ? <div className="toast" role="alert">{toast}</div> : null}
      <input
        ref={imageInput}
        type="file"
        accept="image/png,image/jpeg"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void handleImageSelected(file);
          event.target.value = "";
        }}
      />
      <NewProjectDialog open={newProjectOpen} onClose={() => setNewProjectOpen(false)} onCreate={(name, path) => void handleCreate(name, path)} />
      <ArxivExportDialog
        open={arxivOpen}
        settings={workspace.settings}
        hasCitations={hasCitations(workspace.document)}
        busy={arxivBusy}
        error={arxivError}
        result={arxivResult}
        onClose={() => setArxivOpen(false)}
        onOpenProperties={() => {
          setArxivOpen(false);
          setGitOpen(false);
          setInspectorOpen(true);
        }}
        onExport={() => void handleExportArxiv()}
      />
      <GitHubAuthDialog
        open={githubOpen}
        onClose={() => setGithubOpen(false)}
        onConnected={handleGitHubConnected}
      />
      <CloneProjectDialog
        open={cloneOpen}
        token={githubToken}
        onClose={() => setCloneOpen(false)}
        onCloned={(project) => void prepareWorkspace(hydrate(project)).then(adoptWorkspace)}
      />
      <BibliographyDialog
        open={bibliographyEntry !== undefined}
        entry={bibliographyEntry ?? null}
        existingKeys={parseBibliography(workspace.bibliography).map((entry) => entry.key)}
        onClose={() => setBibliographyEntry(undefined)}
        onSave={saveBibliographyEntry}
        onImport={importZoteroEntry}
        initialQuery={bibliographySeed}
      />
      <InputDialog
        open={Boolean(dialog) && dialog?.kind !== "dateField"}
        title={dialogProps.title}
        description={"description" in dialogProps ? dialogProps.description : undefined}
        label={dialogProps.label}
        initialValue={
          dialog?.kind === "link" ||
          dialog?.kind === "footnote" ||
          dialog?.kind === "endnote" ||
          dialog?.kind === "citation" ||
          dialog?.kind === "bookmark" ||
          dialog?.kind === "cross-reference" ||
          dialog?.kind === "index-entry"
            ? dialog.initialValue
            : undefined
        }
        placeholder={"placeholder" in dialogProps ? dialogProps.placeholder : undefined}
        secondaryLabel={dialog?.kind === "footnote" ? "Custom mark" : undefined}
        secondaryPlaceholder={
          dialog?.kind === "footnote" ? "Leave blank for automatic numbering" : undefined
        }
        initialSecondaryValue={dialog?.kind === "footnote" ? dialog.initialMark : undefined}
        suggestions={
          dialog?.kind === "cross-reference"
            ? documentLabels(workspace.document)
            : dialog?.kind === "include-file"
              ? dialog.files
              : dialog?.kind === "link"
                ? dialog.internal
                  ? documentBookmarks(workspace.document)
                  : documentBookmarks(workspace.document).map((name) => `#${name}`)
                : undefined
        }
        multiline={"multiline" in dialogProps ? dialogProps.multiline : false}
        confirmLabel={"confirmLabel" in dialogProps ? dialogProps.confirmLabel : "Insert"}
        validate={dialog ? validateDialog : undefined}
        removeLabel={dialog?.kind === "link" && dialog.existingLink ? "Remove link" : undefined}
        onRemove={dialog?.kind === "link" && dialog.existingLink ? removeLink : undefined}
        onClose={closeDialog}
        onSubmit={handleDialogSubmit}
      />
      <DateFieldDialog
        open={dialog?.kind === "dateField"}
        initialFormat={dialog?.kind === "dateField" ? dialog.initialValue ?? "" : ""}
        editing={dialog?.kind === "dateField" && dialog.position !== undefined}
        onClose={closeDialog}
        onSubmit={handleDateFieldSubmit}
      />
      <MathDialog
        open={Boolean(mathEditor)}
        display={mathEditor?.display ?? false}
        environment={mathEditor?.environment ?? ""}
        initialLatex={mathEditor?.latex ?? ""}
        initialNumbered={mathEditor?.numbered ?? false}
        initialLabel={mathEditor?.label ?? ""}
        onClose={closeMathEditor}
        onSubmit={handleMathSubmit}
      />
      <StatisticsDialog
        open={statisticsOpen}
        statistics={activeStatistics}
        onClose={() => setStatisticsOpen(false)}
      />
    </div>
  );
}
