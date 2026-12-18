export type JSONValue =
  | string
  | number
  | boolean
  | null
  | JSONValue[]
  | { [key: string]: JSONValue };

export interface DocumentMark {
  type: string;
  attrs?: Record<string, JSONValue>;
}

export interface DocumentNode {
  type: string;
  attrs?: Record<string, JSONValue>;
  content?: DocumentNode[];
  marks?: DocumentMark[];
  text?: string;
}

/**
 * Page setup for one section of the document. Sections replace the
 * document-wide margins once they exist: the first entry sets the geometry at
 * the start of the document, and each later entry the geometry after the
 * matching section-break node. Paper size stays a document-wide setting:
 * LaTeX fixes it in \documentclass, and geometry can only change the margins
 * after \begin{document}.
 */
export interface SectionSetup {
  margins: ProjectSettings["margins"];
  /**
   * Own header text printed for this section when `headerLinkedToPrevious` is
   * false. Absent means a blank header; section 0 always uses the document's
   * `header` setting, which linked sections inherit as the chain's root.
   */
  header?: string;
  /**
   * Own footer text printed for this section when `footerLinkedToPrevious` is
   * false. Absent or empty means the page number, as in the document setting.
   */
  footer?: string;
  /**
   * Word's "Link to Previous" for the header. Absent means linked, which is
   * Word's default; false makes this section start a new header chain and the
   * exporter re-emits `\fancyhead` at the boundary.
   */
  headerLinkedToPrevious?: boolean;
  /** Word's "Link to Previous" for the footer; independent of the header flag. */
  footerLinkedToPrevious?: boolean;
  /**
   * Word's "Page numbering: Start at" for this section. Absent continues the
   * count from the previous section; the exporter writes
   * \setcounter{page}{n} at this section's start only when a value is set.
   */
  pageNumberStart?: number;
  /**
   * Word's Page Setup ▸ Layout ▸ Section start. Absent is the default new
   * page, which the existing \newgeometry boundary already starts; the boundary
   * writes an explicit start command only once a start type is chosen.
   */
  start?: SectionStart;
}

/**
 * Where a section starts. Word offers new page, continuous, odd page and even
 * page; LaTeX spells the first three with \newpage, \clearpage and
 * \cleardoublepage, and an even start tests the page counter to skip an odd
 * page before the section.
 */
export type SectionStart = "nextPage" | "continuous" | "odd" | "even";

/**
 * How the page number prints. Word offers more formats (letters, upper-case
 * roman); the visual model holds the two a paper actually uses, and anything
 * else in a hand-written source is reported as unrepresentable.
 */
export type PageNumberFormat = "arabic" | "roman";

/**
 * How a footnote marker prints. Arabic is LaTeX's own default; the other
 * formats redefine \thefootnote with the matching counter command.
 */
export type FootnoteNumberFormat =
  | "arabic"
  | "lower-alpha"
  | "upper-alpha"
  | "lower-roman"
  | "upper-roman";

/**
 * Word's footnote numbering scope: continuous through the document, or
 * restarting at 1 on each page. footmisc's perpage option carries the restart.
 */
export type FootnoteNumberRestart = "continuous" | "eachPage";

/**
 * Which side of a float its caption prints on. LaTeX's usual order is the
 * figure caption below the picture and the table caption above the rows; the
 * exporter writes a class's setting only when it moves away from that order.
 */
export type CaptionPosition = "top" | "bottom";

/**
 * Document language, named by its babel option. English is the class default
 * and emits no babel load; any other choice writes
 * `\usepackage[<language>]{babel}` so hyphenation follows the language.
 */
export type DocumentLanguage =
  | "english"
  | "german"
  | "french"
  | "spanish"
  | "italian"
  | "portuguese"
  | "dutch"
  | "swedish"
  | "danish"
  | "norsk";

/**
 * How a caption prints its number. LaTeX's default is arabic; the other
 * formats are the standard \arabic-class counter representations, spelled for
 * each float class as \renewcommand{\thefigure}{...}.
 */
export type CaptionNumberFormat =
  | "arabic"
  | "lower-roman"
  | "upper-roman"
  | "lower-alpha"
  | "upper-alpha";

/**
 * Word's line-numbering scope: numbers run straight through the document, or
 * restart at 1 at every section boundary. `lineno` spells the restart with
 * `\linenumbers*`, whose starred form resets the counter.
 */
export type LineNumberRestart = "continuous" | "eachSection";

/**
 * How the text after a tab stop lines up with the stop: left-aligned starts at
 * the stop, right-aligned ends at it, and center is centered on it.
 */
export type TabStopAlignment = "left" | "center" | "right";

/** What fills the gap before a tab stop. "none" leaves the gap blank. */
export type TabStopLeader = "none" | "dot";

/**
 * One Word tab stop on a paragraph. `position` is measured in centimetres from
 * the left text margin, matching the paragraph indents and the exporter's cm
 * units. The exporter writes the stops as a LaTeX tabbing environment.
 */
export interface TabStop {
  position: number;
  alignment: TabStopAlignment;
  leader: TabStopLeader;
}

/**
 * The named colours a watermark can print in. The exporter loads xcolor for
 * the watermark, because draftwatermark's own color package has no `gray`.
 */
export type WatermarkColor = "gray" | "lightgray" | "red" | "blue" | "green" | "black";

/**
 * The glyph a bullet list prints, one of Word's standard bullet styles. The
 * visual model keeps the four a paper uses; the LaTeX export spells each as an
 * enumitem `label=` (disc is LaTeX's own default and needs no option).
 */
export type ListBulletStyle = "disc" | "circle" | "square" | "dash";

/**
 * How a numbered list counts: 1., a., A., i., I. or Word's multilevel 1.1
 * style (Define New Number Format). Arabic is the LaTeX default; the rest are
 * enumitem labels, and multilevel writes one label per nesting level that
 * repeats the parent counters.
 */
export type ListNumberFormat =
  | "arabic"
  | "lower-alpha"
  | "upper-alpha"
  | "lower-roman"
  | "upper-roman"
  | "multilevel";

/**
 * How a list marker sits inside its label box. enumitem right-aligns labels by
 * default; "left" flushes the marker against the left edge of the configured
 * label width, which is the alternate spelling of `align=`.
 */
export type ListLabelAlign = "left" | "right";

/**
 * The break a pageBreak-family node asks for: a new page, the next column of a
 * two-column layout, or a new page after flushing pending floats. The document
 * stores each as its own node type (`pageBreak`, `columnBreak`,
 * `continuousBreak`); Word's Layout ▸ Breaks offers the same three choices.
 */
export type BreakType = "page" | "column" | "continuous";

/**
 * How a table draws its horizontal rules. "lines" is the plain \hline pair the
 * exporter has always written, "booktabs" the weighted \toprule/\midrule/
 * \bottomrule set that prints thin and thick rules, and "none" no rules at all.
 */
export type TableBorders = "lines" | "booktabs" | "none";

/**
 * Horizontal placement of a table inside the text block. LaTeX centres a
 * table float by default; "left" flushes it to the left margin and emits no
 * alignment command at all, while "right" flushes it to the right margin.
 */
export type TableAlignment = "left" | "center" | "right";

/**
 * Vertical alignment inside a table cell, matching Word's Top, Middle and
 * Bottom cell alignment. Top is the default and stays a plain l/c/r column;
 * the other two become array's m{…} / b{…} column types.
 */
export type TableCellVerticalAlign = "top" | "center" | "bottom";

/**
 * Page background colour, picked from the design tokens in docs/DESIGN.md.
 * "default" is the uncoloured white paper; every other token is written as
 * `\pagecolor{token}` and defined in the preamble from its token value.
 */
export type PageColorToken =
  | "default"
  | "chrome"
  | "chrome-strong"
  | "canvas"
  | "line"
  | "line-strong"
  | "ink"
  | "muted"
  | "faint"
  | "accent"
  | "accent-hover"
  | "accent-soft"
  | "danger";

/**
 * Picture border colour, picked from the colour tokens in docs/DESIGN.md. The
 * image node stores its border width in points as `borderWidth` and the chosen
 * token as `borderColor`; an image without a positive `borderWidth` has no
 * border and exports no frame at all.
 */
export type PictureBorderColor = Exclude<PageColorToken, "default">;

/**
 * Word's Modify Style for one of the gallery headings. Every property is a
 * deviation from the class's own definition: an absent property keeps LaTeX's
 * default, so an empty definition means the style is not redefined at all and
 * the document emits no titlesec block for it.
 */
export interface ParagraphStyleDefinition {
  /** Point size of the heading text; absent keeps the class's size for the level. */
  fontSize?: number;
  /** Headings are bold in article.cls; false is the only meaningful override. */
  bold?: boolean;
  /** Italic is off in article.cls; true adds \itshape. */
  italic?: boolean;
  /** Space before the heading in points; absent keeps the class's ex-based skip. */
  spaceBefore?: number;
  /** Space after the heading in points; absent keeps the class's ex-based skip. */
  spaceAfter?: number;
}

/**
 * The gallery styles Sentence can redefine in the preamble. The three
 * headings map to titlesec's \titleformat/\titlespacing for \section,
 * \subsection and \subsubsection; Normal, Quote and Caption have no editable
 * definition in this model.
 */
export type EditableParagraphStyle = "heading-1" | "heading-2" | "heading-3";

export interface SentenceDocument {
  type: "doc";
  content: DocumentNode[];
  // Present only while the document has section breaks. Entry 0 is the
  // document start; a section-break node between two runs of text marks where
  // the next entry takes over. It lives on the document, not in settings,
  // because the boundary is document structure and must round-trip with it.
  sections?: SectionSetup[];
}

/**
 * Word's Word Count dialog figures, computed from the visual model and
 * settings without compiling the document. Pages come from the editor's real
 * layout when it is known, otherwise from the model's own layout estimate.
 */
export interface DocumentStatistics {
  pages: number;
  words: number;
  charactersWithSpaces: number;
  charactersNoSpaces: number;
  paragraphs: number;
  /** Whole minutes at 200 words per minute; 0 for an empty document. */
  readingTimeMinutes: number;
}

export interface ProjectSettings {
  title: string;
  author: string;
  affiliation: string;
  email: string;
  subtitle: string;
  date: string;
  abstract: string;
  keywords: string;
  primaryCategory: string;
  crossListCategories: string;
  arxivComment: string;
  documentClass: "article" | "report" | "book";
  paperSize: "a4paper" | "letterpaper";
  fontSize: "10pt" | "11pt" | "12pt";
  /** Single-section margins; also the setup a first section starts from. */
  margins: "normal" | "narrow" | "wide";
  fontFamily: "default" | "times" | "palatino";
  lineSpacing: "single" | "onehalf" | "double";
  /**
   * Document language: babel's hyphenation patterns and language-specific
   * typography. English keeps the class default and emits no babel package.
   */
  language: DocumentLanguage;
  /**
   * Word's Layout ▸ Hyphenation. Automatic lets TeX break words and loads
   * microtype; none forbids breaks with an infinite penalty.
   */
  hyphenation: "auto" | "none";
  /**
   * Document-wide paragraph alignment. "left" sets ragged right; centered and
   * right-aligned paragraphs keep their own alignment.
   */
  justification: "justify" | "left";
  paragraphSpacing: "indent" | "gap";
  /** Space before a paragraph, in points (Word-style). */
  paragraphSpaceBefore: number;
  /** Space after a paragraph, in points (Word-style). */
  paragraphSpaceAfter: number;
  columns: "one" | "two";
  /**
   * Vertical rule between the columns of a two-column (multicols) document.
   * Off writes nothing, so a document without the rule keeps its exact source.
   */
  columnRule: boolean;
  /** Width of the column separator rule, in points. */
  columnRuleWidth: number;
  /** Gap between the columns, in points; 10 is LaTeX's own \columnsep default. */
  columnGap: number;
  /**
   * Page background colour token. Absent or "default" is white paper and
   * writes no colour command at all.
   */
  pageColor?: PageColorToken;
  /** Where a figure's caption prints relative to the picture. */
  figureCaptionPosition: CaptionPosition;
  /** Where a table's caption prints relative to the rows. */
  tableCaptionPosition: CaptionPosition;
  /** How a figure's caption number prints; arabic is LaTeX's default. */
  figureNumberFormat: CaptionNumberFormat;
  /** The number the first figure prints. */
  figureNumberStart: number;
  /** How a table's caption number prints; arabic is LaTeX's default. */
  tableNumberFormat: CaptionNumberFormat;
  /** The number the first table prints. */
  tableNumberStart: number;
  /** How citations and the bibliography are set: numeric [1], IEEE, APA, Harvard, MLA or Chicago. */
  citationStyle: "numeric" | "apa" | "harvard" | "ieee" | "mla" | "chicago";
  includeToc: boolean;
  /**
   * Word's "Show levels": the deepest heading level the contents lists.
   * Absent keeps the document class's own default (3 for article, 2 for
   * report and book), so switching the class keeps the class's own contents.
   */
  tocDepth?: 1 | 2 | 3;
  /** Heading printed above the contents; empty keeps the class's "Contents". */
  tocTitle?: string;
  /** Page number format: 1, 2 (arabic) or i, ii (roman). */
  pageNumberFormat: PageNumberFormat;
  /** Footnote marker format; arabic is LaTeX's own default. */
  footnoteNumberFormat: FootnoteNumberFormat;
  /** Footnote markers run continuously or restart at 1 on each page. */
  footnoteNumberRestart: FootnoteNumberRestart;
  /** The number printed on the first page; the body starts at 1 by default. */
  pageNumberStart: number;
  /** Print "n of N" in the footer, using the last page as the total. */
  pageNumberXOfY: boolean;
  header: string;
  footer: string;
  /**
   * Distance from the top edge of the text body up to the header, in points
   * (geometry's `headsep`). Absent means geometry's 25 pt default; raising it
   * moves the header up while the body stays put.
   */
  headerDistance?: number;
  /**
   * Distance from the bottom edge of the text body down to the footer, in
   * points (geometry's `footskip`). Absent means geometry's 30 pt default.
   */
  footerDistance?: number;
  /** Word's "Different first page": page 1 prints the blank first-page header and footer. */
  differentFirstPage: boolean;
  /**
   * Word's "Mirror margins": odd pages are right pages and even pages left,
   * so the header prints on the outer edge. Emitted as the twoside class
   * option, which is what makes both halves of `\fancyhead[LE,RO]` print.
   */
  mirrorMargins: boolean;
  lineNumbers: boolean;
  /** Line numbers run continuously or restart at 1 at each section boundary. */
  lineNumberRestart: LineNumberRestart;
  /**
   * Watermark text printed diagonally on every page by draftwatermark; empty
   * turns the watermark off and leaves the preamble untouched.
   */
  watermark: string;
  /** Watermark size relative to draftwatermark's 1x default. */
  watermarkScale: number;
  /** Named xcolor colour the watermark prints in. */
  watermarkColor: WatermarkColor;
  /**
   * Modify Style: one definition per gallery heading that differs from the
   * class's own. A document without entries emits no titlesec at all, so an
   * untouched project keeps the .tex it always had.
   */
  styles?: Partial<Record<EditableParagraphStyle, ParagraphStyleDefinition>>;
  spellcheck: boolean;
  /**
   * Editor zoom view state. "pageWidth" fits the sheet to the pane width,
   * "wholePage" fits one page in the pane, and "custom" uses `percent`
   * (100 = actual size). Absent means custom 100%. It stays in sentence.json
   * and never affects the exported LaTeX.
   */
  zoom?: ZoomSetting;
  // Preamble lines the visual model does not own (packages, macro and
  // environment definitions typed in the LaTeX source). Kept verbatim so a
  // source round trip neither drops them nor has to understand them.
  preamble: string;
}

export interface CommentThread {
  id: string;
  markId: string;
  author: string;
  body: string;
  createdAt: string;
  resolved: boolean;
  replies: CommentReply[];
}

export interface CommentReply {
  id: string;
  author: string;
  body: string;
  createdAt: string;
}

export interface Revision {
  id: string;
  author: string;
  createdAt: string;
  summary: string;
  before: string;
  after: string;
  beforeDocument?: SentenceDocument;
  afterDocument?: SentenceDocument;
  accepted: boolean;
  rejected?: boolean;
}

export interface ReviewData {
  comments: CommentThread[];
  revisions: Revision[];
}

export interface GitAuthor {
  name: string;
  email: string;
}

export interface GitCommit {
  id: string;
  shortId: string;
  message: string;
  author: string;
  email: string;
  timestamp: number;
  parents: string[];
}

export interface GitChange {
  path: string;
  status: "added" | "modified" | "deleted" | "renamed" | "conflicted" | "untracked";
}

export interface GitStatus {
  branch: string;
  detached: boolean;
  ahead: number;
  behind: number;
  changes: GitChange[];
  remoteUrl: string | null;
}

export interface GitState {
  isRepository: boolean;
  status: GitStatus;
  history: GitCommit[];
  branches: string[];
}

export interface ProjectSnapshot {
  path: string;
  name: string;
  document: SentenceDocument;
  latex: string;
  bibliography: string;
  settings: ProjectSettings;
  comments: CommentThread[];
  revisions: Revision[];
  git: GitState;
}

export interface CompileResult {
  success: boolean;
  pdfBase64: string | null;
  log: string;
  diagnostics: CompileDiagnostic[];
  durationMs: number;
}

export interface CompileDiagnostic {
  severity: "error" | "warning";
  message: string;
  file?: string;
  line?: number;
}

/** The saved export and the baseline file a comparison is built from. */
export interface CompareSources {
  current: string;
  baseline: string;
}

/** A comparison compiles like a document, but lives in .sentence/review/. */
export interface CompareResult extends CompileResult {
  diffPath: string;
}

/** Printing recompiles a stale build first, then hands the PDF to the OS. */
export interface PrintResult {
  compiled: boolean;
  pdfPath: string;
  durationMs: number;
}

export interface ArxivPackageResult {
  path: string;
  files: string[];
  warnings: string[];
  totalBytes: number;
}

export interface GitHubAccount {
  login: string;
  name: string | null;
  avatarUrl: string | null;
}

export interface GitHubDeviceStart {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  expiresIn: number;
  interval: number;
}

export interface GitHubPollResult {
  status: "pending" | "slow_down" | "connected" | "error";
  account: GitHubAccount | null;
  token: string | null;
  message: string | null;
}

export type EditorMode = "visual" | "source" | "split";
export type RibbonTab = "Export" | "Home" | "Insert" | "Layout" | "References" | "Review" | "Paper" | "View" | "Git";

/** How the editor scales the page sheet; view state only, never exported. */
export type ZoomMode = "pageWidth" | "wholePage" | "custom";

export interface ZoomSetting {
  mode: ZoomMode;
  /** Zoom percentage for custom mode; 100 is actual size. */
  percent: number;
}
