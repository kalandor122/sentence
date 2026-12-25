import { latexHasError } from "../editor/KatexMath";
import { pageGeometry } from "../editor/pagination";
import { DEFAULT_FOOTER_DISTANCE, DEFAULT_HEADER_DISTANCE, DEFAULT_SETTINGS } from "./defaults";
import {
  dateFieldStyleName,
  dateFormatToLatex,
  formatDateField,
  formatFromDateFieldStyleName,
  isValidDateFormat,
} from "./dateField";
import type {
  BreakType,
  CaptionNumberFormat,
  CaptionPosition,
  DocumentLanguage,
  DocumentMark,
  DocumentNode,
  DocumentStatistics,
  EditableParagraphStyle,
  FootnoteNumberFormat,
  ListBulletStyle,
  ListLabelAlign,
  ListNumberFormat,
  PageColorToken,
  ParagraphStyleDefinition,
  ProjectSettings,
  SectionSetup,
  SectionStart,
  SentenceDocument,
  TableAlignment,
  TableBorders,
  TableCellVerticalAlign,
  TabStop,
  TabStopAlignment,
  TabStopLeader,
} from "./types";
import { normalizeTabStops, paragraphTabStops } from "./tabStops";
import { hasListLayout, listLayoutOptions } from "./listLayout";
import {
  COLOR_BY_LATEX,
  colorLatex,
  FONT_BY_LATEX,
  fontLatex,
  HIGHLIGHT_BY_LATEX,
  highlightLatex,
  PARAGRAPH_STYLES,
  SIZE_PX,
  STYLE_LATEX,
  type ParagraphStyleKey,
} from "./textStyles";
import { SPECIAL_TEXT_CHARACTERS } from "./specialCharacters";
import {
  PAGE_COLOR_OPTIONS,
  pageColorOption,
  pageColorTokenFromLatex,
} from "./pageColor";
import {
  DEFAULT_PICTURE_BORDER_COLOR,
  DEFAULT_PICTURE_BORDER_COLOR_OPTION,
  DEFAULT_PICTURE_BORDER_WIDTH,
  pictureBorderColorOption,
  pictureBorderWidthValue,
  type PictureBorderColorOption,
} from "./pictureBorder";

// The counter command behind each Word footnote format. Arabic is LaTeX's
// default and never needs a \renewcommand; the rest spell \thefootnote.
const FOOTNOTE_FORMAT_COUNTER: Record<FootnoteNumberFormat, string> = {
  arabic: "arabic",
  "lower-alpha": "alph",
  "upper-alpha": "Alph",
  "lower-roman": "roman",
  "upper-roman": "Roman",
};

// A \thefootnote definition the model can hold, in any spacing or brace-less
// spelling, and any definition at all so an unknown format stays in the
// project preamble instead of being silently dropped.
const FOOTNOTE_FORMAT_DEFINITION =
  /^\\(?:re)?newcommand\*?\s*(?:\{\s*\\thefootnote\s*\}|\\thefootnote(?![a-zA-Z]))\s*\{\s*\\(?:arabic|alph|Alph|roman|Roman)\s*\{\s*footnote\s*\}\s*\}\s*$/;

function isFootnoteDefinitionLine(text: string): boolean {
  return (
    /^\\(?:(?:re)?newcommand|providecommand)\*?\s*(?:\{\s*\\thefootnote\s*\}|\\thefootnote(?![a-zA-Z]))/.test(
      text,
    ) || /^\\def\s*\\thefootnote(?![a-zA-Z])/.test(text)
  );
}

const SPECIAL_CHARACTERS: Record<string, string> = {
  "\\": "\\textbackslash{}",
  "&": "\\&",
  "%": "\\%",
  $: "\\$",
  "#": "\\#",
  _: "\\_",
  "{": "\\{",
  "}": "\\}",
  "~": "\\textasciitilde{}",
  "^": "\\textasciicircum{}",
};

// Running text spells the special characters with TeX's own idioms: em dash
// ---, en dash --, non-breaking space ~, non-breaking hyphen \mbox{-} and
// optional hyphen \-. A single hyphen stays literal, while two or more typed
// hyphens are separated by an empty group so TeX does not turn them into a
// dash; the same separator keeps an exported dash from merging with a
// neighbouring hyphen or dash.
const SPECIAL_TEXT_LATEX: Record<string, string> = Object.fromEntries(
  SPECIAL_TEXT_CHARACTERS.map(({ char, latex }) => [char, latex]),
);
const SPECIAL_ESCAPE_TOKEN = /-{2,}|[\\&%$#_{}~^\u00a0\u2014\u2013\u2011\u00ad]/g;

// The literal-character escaper: paths and file names are read back verbatim,
// so they must not gain the dash idioms or the ligature guard.
function escapeLatexLiteral(value: string): string {
  return value
    .replace(/[\\&%$#_{}~^]/g, (character) => SPECIAL_CHARACTERS[character])
    .replace(/\u00a0/g, "~");
}

export interface TextSymbol {
  symbol: string;
  command: string;
  name: string;
}

// Word's Insert > Symbol palette. Each entry is a Unicode character the visual
// editor stores and the LaTeX text command the exporter writes in its place;
// the parser reads the same table back, so a palette symbol round-trips. A
// character the table does not name is written as UTF-8 and reaches the font
// unchanged.
export const TEXT_SYMBOLS: readonly TextSymbol[] = [
  { symbol: "\u2192", command: "\\textrightarrow", name: "Right arrow" },
  { symbol: "\u2190", command: "\\textleftarrow", name: "Left arrow" },
  { symbol: "\u2191", command: "\\textuparrow", name: "Up arrow" },
  { symbol: "\u2193", command: "\\textdownarrow", name: "Down arrow" },
  { symbol: "\u00b1", command: "\\textpm", name: "Plus-minus" },
  { symbol: "\u00d7", command: "\\texttimes", name: "Multiplication sign" },
  { symbol: "\u00f7", command: "\\textdiv", name: "Division sign" },
  { symbol: "\u2212", command: "\\textminus", name: "Minus sign" },
  { symbol: "\u00b0", command: "\\textdegree", name: "Degree sign" },
  { symbol: "\u00a9", command: "\\textcopyright", name: "Copyright sign" },
  { symbol: "\u00ae", command: "\\textregistered", name: "Registered sign" },
  { symbol: "\u2122", command: "\\texttrademark", name: "Trademark sign" },
  { symbol: "\u00a7", command: "\\textsection", name: "Section sign" },
  { symbol: "\u00b6", command: "\\textparagraph", name: "Pilcrow sign" },
  { symbol: "\u2022", command: "\\textbullet", name: "Bullet" },
  { symbol: "\u2020", command: "\\textdagger", name: "Dagger" },
  { symbol: "\u2021", command: "\\textdaggerdbl", name: "Double dagger" },
  { symbol: "\u00b7", command: "\\textperiodcentered", name: "Middle dot" },
  { symbol: "\u2018", command: "\\textquoteleft", name: "Left single quotation mark" },
  { symbol: "\u2019", command: "\\textquoteright", name: "Right single quotation mark" },
  { symbol: "\u201c", command: "\\textquotedblleft", name: "Left double quotation mark" },
  { symbol: "\u201d", command: "\\textquotedblright", name: "Right double quotation mark" },
  { symbol: "\u00a3", command: "\\textsterling", name: "Pound sign" },
  { symbol: "\u20ac", command: "\\texteuro", name: "Euro sign" },
  { symbol: "\u00a5", command: "\\textyen", name: "Yen sign" },
  { symbol: "\u00a2", command: "\\textcent", name: "Cent sign" },
];

const TEXT_SYMBOL_ESCAPES: Record<string, string> = Object.fromEntries(
  TEXT_SYMBOLS.map(({ symbol, command }) => [symbol, `${command}{}`]),
);

const TEXT_SYMBOL_PATTERN = new RegExp(
  Object.keys(TEXT_SYMBOL_ESCAPES)
    .map((symbol) => symbol.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|"),
  "g",
);

const TEXT_SYMBOL_BY_COMMAND: Record<string, string> = Object.fromEntries(
  TEXT_SYMBOLS.map(({ symbol, command }) => [command.slice(1), symbol]),
);

// A trailing `{}` ends the control word without printing anything; the parser
// accepts the command with or without it.
const TEXT_SYMBOL_COMMAND_PATTERN = new RegExp(
  `\\\\(?:${TEXT_SYMBOLS.map(({ command }) => command.slice(1)).join("|")})(?![a-zA-Z])(?:\\{\\})?`,
  "g",
);

function decodeTextSymbol(match: string): string {
  const name = match.slice(1).replace(/\{\}$/, "");
  return TEXT_SYMBOL_BY_COMMAND[name] ?? match;
}

// A non-breaking space is a typed `~` in LaTeX; a visible tilde stays the
// escaped `\textasciitilde{}`. The escape pass runs first so the `~` it inserts
// for a non-breaking space is not escaped again.
export function escapeLatex(value: string): string {
  let rendered = "";
  let previousEndsHyphen = false;
  const append = (text: string, startsHyphen: boolean, endsHyphen: boolean) => {
    if (previousEndsHyphen && startsHyphen) rendered += "{}";
    rendered += text;
    previousEndsHyphen = endsHyphen;
  };
  let lastIndex = 0;
  for (const match of value.matchAll(SPECIAL_ESCAPE_TOKEN)) {
    const start = match.index ?? 0;
    if (start > lastIndex) {
      const plain = value.slice(lastIndex, start);
      append(plain, plain.startsWith("-"), plain.endsWith("-"));
    }
    const token = match[0];
    if (token.length > 1 && token[0] === "-") {
      append("-{}".repeat(token.length - 1) + "-", true, true);
    } else if (token === "\u2013" || token === "\u2014") {
      append(SPECIAL_TEXT_LATEX[token], true, true);
    } else {
      append(SPECIAL_TEXT_LATEX[token] ?? SPECIAL_CHARACTERS[token], false, false);
    }
    lastIndex = start + token.length;
  }
  if (lastIndex < value.length) {
    const plain = value.slice(lastIndex);
    append(plain, plain.startsWith("-"), plain.endsWith("-"));
  }
  return rendered.replace(TEXT_SYMBOL_PATTERN, (character) => TEXT_SYMBOL_ESCAPES[character]);
}

// An address goes into \href's first argument, which hyperref reads as a URL,
// not as running text. The text escaper's replacements for ~ ^ $ \ then end up
// inside the PDF link annotation instead of the address, so only the characters
// that would break the argument are escaped. A backslash still starts a control
// sequence; LaTeX's expandable \@backslashchar is spelled via \csname so it
// works outside \makeatletter and hyperref turns it back into one character.
const URL_ESCAPES: Record<string, string> = {
  "\\": "\\csname @backslashchar\\endcsname ",
  "&": "\\&",
  "%": "\\%",
  "#": "\\#",
  "_": "\\_",
  "{": "\\{",
  "}": "\\}",
};

// A space or brace cannot travel through \href unchanged: hyperref copies a raw
// space into the PDF annotation, and the escaped braces become literal
// backslashes there. Percent-encoding them keeps the address and the clickable
// target in step.
export function normalizeLinkAddress(value: string): string {
  return value.replace(/[ {}]/g, (character) => encodeURIComponent(character));
}

const LINK_OPAQUE_SCHEME = /^(?:mailto|tel|sms|callto|cid|xmpp):/i;
const LINK_HIERARCHICAL_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;
const LINK_SCHEME = /^([a-z][a-z0-9+.-]*):/i;

// A typed address usually arrives without a scheme, and a PDF viewer then reads
// `example.com/path` as a file beside the document instead of a web page. A bare
// address gets `https://`; one with no host (`https://`) is rejected because its
// link annotation would lead nowhere.
export function completeLinkAddress(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  // Opaque schemes carry their target after the colon; other schemes are left
  // as entered for Tiptap's allow-list to accept or refuse.
  if (LINK_OPAQUE_SCHEME.test(trimmed)) return trimmed;
  if (!LINK_HIERARCHICAL_SCHEME.test(trimmed)) {
    const scheme = LINK_SCHEME.exec(trimmed)?.[1] ?? "";
    // A scheme candidate containing a dot is really host:port in a bare
    // address (`example.com:8080/page`), which still needs `https://`.
    if (scheme && !scheme.includes(".")) return trimmed;
  }
  const address = LINK_HIERARCHICAL_SCHEME.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    return new URL(address).hostname ? address : null;
  } catch {
    return null;
  }
}

function escapeLatexUrl(value: string): string {
  return normalizeLinkAddress(value).replace(
    /[\\&%#_{}]/g,
    (character) => URL_ESCAPES[character],
  );
}

// KaTeX previews the Unicode characters people type or paste into a formula,
// but the PDF's Computer Modern math font only knows the LaTeX commands. Write
// those characters as the commands they stand for so the built PDF shows them.
const MATH_UNICODE: Record<string, string> = {
  "α": "\\alpha",
  "β": "\\beta",
  "γ": "\\gamma",
  "δ": "\\delta",
  "ε": "\\varepsilon",
  "ϵ": "\\epsilon",
  "ζ": "\\zeta",
  "η": "\\eta",
  "θ": "\\theta",
  "ϑ": "\\vartheta",
  "ι": "\\iota",
  "κ": "\\kappa",
  "λ": "\\lambda",
  "μ": "\\mu",
  "ν": "\\nu",
  "ξ": "\\xi",
  "ο": "o",
  "π": "\\pi",
  "ϖ": "\\varpi",
  "ρ": "\\rho",
  "ϱ": "\\varrho",
  "σ": "\\sigma",
  "ς": "\\varsigma",
  "τ": "\\tau",
  "υ": "\\upsilon",
  "φ": "\\varphi",
  "ϕ": "\\phi",
  "χ": "\\chi",
  "ψ": "\\psi",
  "ω": "\\omega",
  "Γ": "\\Gamma",
  "Δ": "\\Delta",
  "Θ": "\\Theta",
  "Λ": "\\Lambda",
  "Ξ": "\\Xi",
  "Π": "\\Pi",
  "Σ": "\\Sigma",
  "Υ": "\\Upsilon",
  "Φ": "\\Phi",
  "Ψ": "\\Psi",
  "Ω": "\\Omega",
  "Α": "A",
  "Β": "B",
  "Ε": "E",
  "Ζ": "Z",
  "Η": "H",
  "Ι": "I",
  "Κ": "K",
  "Μ": "M",
  "Ν": "N",
  "Ο": "O",
  "Ρ": "P",
  "Τ": "T",
  "Χ": "X",
  "−": "-",
  "±": "\\pm",
  "∓": "\\mp",
  "×": "\\times",
  "÷": "\\div",
  "·": "\\cdot",
  "⋅": "\\cdot",
  "∗": "\\ast",
  "′": "\\prime",
  "⊕": "\\oplus",
  "∘": "\\circ",
  "≤": "\\le",
  "≥": "\\ge",
  "≠": "\\ne",
  "≈": "\\approx",
  "≡": "\\equiv",
  "∼": "\\sim",
  "∝": "\\propto",
  "∞": "\\infty",
  "∂": "\\partial",
  "∇": "\\nabla",
  "√": "\\surd",
  "∑": "\\sum",
  "∏": "\\prod",
  "∫": "\\int",
  "∮": "\\oint",
  "∈": "\\in",
  "∉": "\\notin",
  "∋": "\\ni",
  "⊂": "\\subset",
  "⊃": "\\supset",
  "⊆": "\\subseteq",
  "⊇": "\\supseteq",
  "∪": "\\cup",
  "∩": "\\cap",
  "∅": "\\emptyset",
  "∀": "\\forall",
  "∃": "\\exists",
  "¬": "\\neg",
  "∧": "\\wedge",
  "∨": "\\vee",
  "→": "\\to",
  "←": "\\leftarrow",
  "↔": "\\leftrightarrow",
  "⇒": "\\Rightarrow",
  "⇐": "\\Leftarrow",
  "⇔": "\\Leftrightarrow",
  "∴": "\\therefore",
  "∵": "\\because",
  "…": "\\ldots",
  "ℓ": "\\ell",
  "ℏ": "\\hbar",
  "ℝ": "\\mathbb{R}",
  "ℕ": "\\mathbb{N}",
  "ℤ": "\\mathbb{Z}",
  "ℚ": "\\mathbb{Q}",
  "ℂ": "\\mathbb{C}",
};

// A text command switches back to the text font, where a math command would be
// invalid, so a character inside one of their arguments must stay as it is.
const MATH_TEXT_COMMANDS = new Set([
  "text",
  "textrm",
  "textnormal",
  "textup",
  "textsl",
  "textsc",
  "textbf",
  "noindent",
  "textit",
  "textsf",
  "texttt",
  "emph",
  "mbox",
  "hbox",
]);

function unicodeMathToLatex(body: string): string {
  let latex = "";
  let textDepth = 0;
  let pendingTextCommand = false;
  for (let index = 0; index < body.length; index += 1) {
    const character = body[index];
    if (character === "\\") {
      const command = /^\\(?:[a-zA-Z]+|.)/s.exec(body.slice(index))?.[0] ?? "\\";
      latex += command;
      index += command.length - 1;
      pendingTextCommand = MATH_TEXT_COMMANDS.has(command.slice(1));
      continue;
    }
    if (character === "{") {
      if (pendingTextCommand) {
        textDepth = 1;
        pendingTextCommand = false;
      } else if (textDepth > 0) {
        textDepth += 1;
      }
      latex += character;
      continue;
    }
    if (character === "}") {
      if (textDepth > 0) textDepth -= 1;
      latex += character;
      continue;
    }
    if (pendingTextCommand && character !== " " && character !== "\n") {
      pendingTextCommand = false;
    }
    const command = textDepth > 0 ? undefined : MATH_UNICODE[character];
    if (!command) {
      latex += character;
      continue;
    }
    latex += command;
    // A control word would swallow a following letter (a\cdotb is not \cdot b).
    if (/[a-zA-Z]$/.test(command) && /[a-zA-Z]/.test(body[index + 1] ?? "")) {
      latex += " ";
    }
  }
  return latex;
}

// Citation keys and cross-reference labels are written verbatim into a `{...}`
// argument and cannot be escaped there: a `\{` would become part of the key.
// So anything that would end the group or break the line has to be refused.
// `~` is an active character in the \csname lookup LaTeX uses for `\ref` and
// `\cite`, so it fails there even though it looks harmless.
const REFERENCE_TARGET_PATTERN = /^[^\s{},%\\#()~]+$/;

export function isLatexReferenceTarget(value: string): boolean {
  return REFERENCE_TARGET_PATTERN.test(value);
}

// One \cite may name several keys separated by commas, so a citation is valid
// when every key in the list is. An empty key still breaks the list.
export function isLatexCitationTarget(value: string): boolean {
  const keys = value.split(",").map((key) => key.trim());
  return keys.length > 0 && keys.every((key) => isLatexReferenceTarget(key));
}

export function citationKeys(value: string): string[] {
  return value
    .split(",")
    .map((key) => key.trim())
    .filter(Boolean);
}

/** Add works to one citation, keeping the keys it already names. */
export function appendCitationKeys(value: string, added: string): string {
  const keys = citationKeys(value);
  for (const key of citationKeys(added)) {
    if (!keys.includes(key)) keys.push(key);
  }
  return keys.join(",");
}

/**
 * The key Enter cites from the bibliography search: the first match, or else
 * the key typed in, which may not have a .bib entry yet.
 */
export function citationSearchKey(query: string, firstMatch?: string): string | null {
  if (firstMatch) return firstMatch;
  const typed = query.trim();
  return typed && isLatexCitationTarget(typed) ? typed : null;
}

// Keys still arrive from imported LaTeX or a hand-edited .bib, so the exporter
// removes the characters that would break the command instead of trusting them.
export function latexReferenceTarget(value: string): string {
  return value.replace(/[\s{},%\\#()~]+/g, "");
}

// Bookmarks are named anchors that internal links jump to. Every target is
// written with hyperref's `bm:` prefix so it cannot collide with the names
// hyperref creates itself; the visual model keeps the bare key the author typed.
const BOOKMARK_PREFIX = "bm:";

function stripBookmarkPrefix(value: string): string {
  const trimmed = value.trim().replace(/^#/, "");
  return trimmed.startsWith(BOOKMARK_PREFIX) ? trimmed.slice(BOOKMARK_PREFIX.length) : trimmed;
}

export function latexBookmarkKey(value: string): string {
  return latexReferenceTarget(stripBookmarkPrefix(value));
}

export function isLatexBookmarkTarget(value: string): boolean {
  const name = stripBookmarkPrefix(value);
  return /^[A-Za-z0-9._:-]+$/.test(name);
}

// A link whose href starts with # points at a bookmark in this document; every
// other href is an external address and keeps \href or \url.
export function internalLinkKey(href: string): string | null {
  return href.startsWith("#") ? latexBookmarkKey(href) : null;
}

function bookmarkTarget(name: string): string {
  return `${BOOKMARK_PREFIX}${latexBookmarkKey(name)}`;
}

// A bookmark used before its anchor sits later in the source. TeX resolves
// named destinations independent of order, but the spec asks for the target to
// be emitted before its first use, so such a target is stored in a savebox
// declared before any link and shipped at the anchor with \usebox: the
// destination is still created where the bookmark sits, while the source has
// its \hypertarget before every \hyperlink.
let currentForwardBookmarks: ReadonlySet<string> = new Set();

function forwardBookmarkNames(content: DocumentNode[] | undefined): Set<string> {
  const all = new Set<string>();
  const collect = (nodes: DocumentNode[] | undefined) => {
    for (const node of nodes ?? []) {
      if (node.type === "bookmark") {
        const name = latexBookmarkKey(attribute(node, "name") ?? "");
        if (name) all.add(name);
      }
      collect(node.content);
    }
  };
  collect(content);
  const seen = new Set<string>();
  const forward = new Set<string>();
  const scan = (nodes: DocumentNode[] | undefined) => {
    for (const node of nodes ?? []) {
      if (node.type === "bookmark") {
        const name = latexBookmarkKey(attribute(node, "name") ?? "");
        if (name) seen.add(name);
      } else if (node.type === "text") {
        const href = textLinkHref(node);
        const key = href === null ? null : internalLinkKey(href);
        if (key && all.has(key) && !seen.has(key)) forward.add(key);
      }
      scan(node.content);
    }
  };
  scan(content);
  return forward;
}

function forwardBookmarkAnchor(name: string, protectFragile: boolean): string {
  const anchor = `\\expandafter\\usebox\\csname sentencebm:${name}\\endcsname{}`;
  return protectFragile ? `\\texorpdfstring{\\protect${anchor}}{}` : anchor;
}

// The bookmarks internal links can jump to, in document order. The link dialog
// offers these and warns when a typed bookmark name has no anchor.
export function documentBookmarks(document: SentenceDocument): string[] {
  const names = new Set<string>();
  const visit = (nodes: DocumentNode[] | undefined) => {
    for (const node of nodes ?? []) {
      if (node.type === "bookmark") {
        const name = latexBookmarkKey(attribute(node, "name") ?? "");
        if (name) names.add(name);
      }
      visit(node.content);
    }
  };
  visit(document.content);
  return [...names];
}

// The labels the visual document can resolve: a heading, table, figure or
// display equation carries the \label that a \ref points at. The
// cross-reference dialog offers these and warns when a typed label has no
// target in the document.
export function documentLabels(document: SentenceDocument): string[] {
  const labels = new Set<string>();
  // A figure or equation inside a table cell is exported without its float
  // (the cell cannot hold one), so its \label never reaches the source. Only
  // offer the labels the exporter actually writes.
  const visit = (nodes: DocumentNode[] | undefined, inTable: boolean) => {
    for (const node of nodes ?? []) {
      const table = inTable || node.type === "table";
      const labelled =
        node.type === "heading" ||
        node.type === "table" ||
        (!table && (node.type === "image" || node.type === "mathBlock"));
      if (labelled) {
        const label = latexReferenceTarget(attribute(node, "label") ?? "");
        if (label) labels.add(label);
      }
      visit(node.content, table);
    }
  };
  visit(document.content, false);
  return [...labels];
}

// The labels that point at a display equation, which the cross-reference
// dialog spells \eqref instead of \ref.
export function documentEquationLabels(document: SentenceDocument): string[] {
  const labels = new Set<string>();
  const visit = (nodes: DocumentNode[] | undefined, inTable: boolean) => {
    for (const node of nodes ?? []) {
      const table = inTable || node.type === "table";
      if (!table && node.type === "mathBlock") {
        const label = latexReferenceTarget(attribute(node, "label") ?? "");
        if (label) labels.add(label);
      }
      visit(node.content, table);
    }
  };
  visit(document.content, false);
  return [...labels];
}

// The comma is the separator between keys in a multi-key citation, so it has to
// survive the cleaning that each individual key gets.
export function latexCitationKeys(value: string): string {
  return citationKeys(value).map(latexReferenceTarget).join(",");
}

// A project include writes \input{relative/path.tex} against the project root.
// The path is checked lexically before it reaches the source: an absolute path,
// a drive prefix or a parent segment would read outside the project folder.
// Like TeX, a name without an extension gains .tex; any other extension is not
// a project LaTeX file and is refused.
export function normalizeIncludePath(value: string): string | null {
  const path = value.trim().replace(/\\/g, "/");
  if (!path) return null;
  if (path.startsWith("/") || path.startsWith("~") || /^[A-Za-z]:/.test(path)) return null;
  if (/[\s{}%#:*?"<>|]/.test(path)) return null;
  const segments = path.split("/").filter((segment) => segment !== "" && segment !== ".");
  if (segments.length === 0 || segments.some((segment) => segment === "..")) return null;
  const name = segments[segments.length - 1];
  if (name.endsWith(".")) return null;
  const extension = /\.[^./]+$/.exec(name)?.[0]?.toLowerCase();
  if (extension !== undefined && extension !== ".tex") return null;
  const normalized = segments.join("/");
  return extension === ".tex" ? normalized : `${normalized}.tex`;
}

export function imageAssetPath(fileName: string): string {
  const safeName = fileName
    .replace(/^.*[\\/]/, "")
    .replace(/[^a-zA-Z0-9._-]/g, "-")
    .replace(/^-+|-+$/g, "");
  return `assets/images/${safeName || "image.png"}`;
}

// LaTeX addresses a graphic by its path alone, so two files that happen to
// share a name must not share a path: after a source round trip both figures
// would resolve to whichever picture was written last.
export function uniqueImageAssetPath(fileName: string, used: Iterable<string>): string {
  const taken = new Set(used);
  const candidate = imageAssetPath(fileName);
  if (!taken.has(candidate)) return candidate;
  const extension = /\.[a-z0-9]+$/i.exec(candidate)?.[0] ?? "";
  const stem = extension ? candidate.slice(0, -extension.length) : candidate;
  let suffix = 2;
  while (taken.has(`${stem}-${suffix}${extension}`)) suffix += 1;
  return `${stem}-${suffix}${extension}`;
}

function imageSourcePath(src: string, alt: string): string {
  if (!/^data:/i.test(src)) return src;
  const mime = /^data:image\/(png|jpe?g);/i.exec(src)?.[1]?.toLowerCase() ?? "png";
  const extension = mime === "jpeg" ? "jpg" : mime;
  const name = alt.trim() || "image";
  return imageAssetPath(/\.[a-z0-9]+$/i.test(name) ? name : `${name}.${extension}`);
}

// A footnote or endnote is one plain-text attribute, so a \cite inside it
// never becomes a citation node. The note still exports as a citation, so the
// bibliography has to see it too or the PDF prints [?] with no reference list.
// natbib's \citet and \citep in the note count as citations as well.
const FOOTNOTE_CITATION = /(?<!\\)\\(?:autocite|parencite|textcite|cite[a-zA-Z]*)(?:\[[^\]]*\])?\{[^}]*\}/;

function nodesContainCitations(nodes: DocumentNode[] | undefined): boolean {
  return (nodes ?? []).some((node) => {
    if (node.type === "citation") return true;
    if (node.type === "footnote" || node.type === "endnote") {
      return FOOTNOTE_CITATION.test(attribute(node, "text") ?? "");
    }
    return nodesContainCitations(node.content);
  });
}

function containsMark(nodes: DocumentNode[] | undefined, type: string): boolean {
  return (nodes ?? []).some(
    (node) =>
      (node.marks ?? []).some((mark) => mark.type === type) ||
      containsMark(node.content, type),
  );
}

// Word's Drop Cap lowers the first glyph over one to ten lines. The model holds
// the same range so a hand-written source cannot ask for a cap taller than the
// page; the menu offers two to five, and lettrine's own default of two lines is
// what a bare command means.
const DROP_CAP_MIN_LINES = 1;
const DROP_CAP_MAX_LINES = 10;
const DROP_CAP_DEFAULT_LINES = 2;

function dropCapLineCount(node: DocumentNode): number | null {
  const lines = Number(node.attrs?.dropCapLines);
  return Number.isInteger(lines) && lines >= DROP_CAP_MIN_LINES && lines <= DROP_CAP_MAX_LINES
    ? lines
    : null;
}

function nodesContainDropCap(nodes: DocumentNode[] | undefined): boolean {
  return (nodes ?? []).some(
    (node) => dropCapLineCount(node) !== null || nodesContainDropCap(node.content),
  );
}

// A boxed paragraph is one environment, and its two arguments name colour
// tokens rather than colours: the preamble defines each token once, so editing
// one definition recolours every box and no hex value ever reaches the source.
// The fill/frame pair covers the three states the model holds: shading alone
// (frame and fill match), an outline alone (paper fill), and both.
const SENTENCE_BOX_SHADE = "sentenceShade";
const SENTENCE_BOX_FRAME = "sentenceFrame";
const SENTENCE_BOX_PAPER = "sentencePaper";

function paragraphBoxTokens(node: DocumentNode): { fill: string; frame: string } | null {
  const shaded = node.attrs?.shaded === true;
  const bordered = node.attrs?.bordered === true;
  if (!shaded && !bordered) return null;
  return {
    fill: shaded ? SENTENCE_BOX_SHADE : SENTENCE_BOX_PAPER,
    frame: bordered ? SENTENCE_BOX_FRAME : SENTENCE_BOX_SHADE,
  };
}

// Only the paragraphs the writer boxes count. A table cell prints its content
// inline, with no environment of its own, so a shaded cell must not pull in
// the preamble: the unused definition would be kept as project preamble on the
// next import and collide with the real one.
function nodesContainParagraphBox(nodes: DocumentNode[] | undefined): boolean {
  return (nodes ?? []).some((node) => {
    if (node.type === "table") return false;
    if (node.type === "paragraph") return paragraphBoxTokens(node) !== null;
    return nodesContainParagraphBox(node.content);
  });
}

// Read the environment's token pair back into the paragraph attributes. A pair
// the exporter would never write is an error rather than a silent flattening:
// the source says "boxed in some colour" and the model cannot hold it.
function sentenceBoxAttributes(fill: string, frame: string): Record<string, boolean> {
  if (fill === SENTENCE_BOX_SHADE && frame === SENTENCE_BOX_SHADE) return { shaded: true };
  if (fill === SENTENCE_BOX_PAPER && frame === SENTENCE_BOX_FRAME) return { bordered: true };
  if (fill === SENTENCE_BOX_SHADE && frame === SENTENCE_BOX_FRAME) {
    return { shaded: true, bordered: true };
  }
  throw new Error(
    `Invalid LaTeX: sentencebox uses the colour tokens "${fill}" and "${frame}", which the visual model cannot hold.`,
  );
}

// The environment can also appear inside a quote or a list item, where the
// block carries running text around it; the body is matched without anchors.
const SENTENCE_BOX_BODY =
  /\\begin\{sentencebox\}\{([a-zA-Z]+)\}\{([a-zA-Z]+)\}\s*([\s\S]*?)\s*\\end\{sentencebox\}/;

// The model boxes one paragraph. A list, a heading or a second paragraph
// inside the environment has nowhere to land, so it is reported instead of
// being flattened into escaped text. An empty box is the shaded blank line the
// writer emits for a pressed Enter.
function sentenceBoxParagraph(fill: string, frame: string, body: string): DocumentNode {
  const attrs = sentenceBoxAttributes(fill, frame);
  const inner = body.trim();
  if (inner === "\\mbox{\\strut}") return { type: "paragraph", attrs };
  const grouped = inner.match(
    /^\{\\(raggedright|centering|raggedleft)(?:\\setlength\{\\parindent\}\{[^}]*\})?\s*([\s\S]*?)\s*\\par\}$/,
  );
  // Widow/orphan control is written inside the box: alone it is the whole
  // braced group, and with alignment it follows the alignment command. Both
  // spellings read back as the paragraph property.
  const widowGrouped = grouped
    ? null
    : inner.match(/^\{\\widowpenalty=10000\\clubpenalty=10000\s*([\s\S]*?)\s*\\par\}$/);
  const plain = grouped ? grouped[2] : widowGrouped ? widowGrouped[1] : inner;
  const widow = plain
    .trim()
    .match(/^\\widowpenalty=10000\\clubpenalty=10000\s*([\s\S]*)$/);
  let text = (widow ? widow[1] : plain).trim();
  const typographyAttrs: Record<string, string | number> = {};
  for (;;) {
    const typography = parseTypographyGroup(text);
    if (!typography) break;
    Object.assign(typographyAttrs, typography.attrs);
    text = typography.body.trim();
  }
  const tabbing = /^\\begin\{tabbing\}[\s\S]*\\end\{tabbing\}$/.test(text)
    ? parseTabbingBlock(text)
    : null;
  if (
    !tabbing &&
    (/^\\begin\{/.test(text) || parseHeadingBlock(text) || /\n[ \t]*\n/.test(text))
  ) {
    throw new Error("Invalid LaTeX: sentencebox can only wrap a paragraph.");
  }
  const textAlign = grouped
    ? grouped[1] === "centering"
      ? "center"
      : grouped[1] === "raggedright"
        ? "left"
        : "right"
    : null;
  const combinedAttrs = {
    ...attrs,
    ...typographyAttrs,
    ...(tabbing?.attrs ?? {}),
    ...(textAlign ? { textAlign } : {}),
    ...(widow || widowGrouped ? { widowOrphanControl: true } : {}),
  };
  if (tabbing) return { ...tabbing, attrs: combinedAttrs };
  return {
    type: "paragraph",
    attrs: combinedAttrs,
    content: parseInline(text).content,
  };
}

// A float that a two-column document has to pin in place: a plain figure or a
// table. A starred figure is written outside the columns and stays a float.
function containsPinnedFloat(nodes: DocumentNode[] | undefined): boolean {
  return (nodes ?? []).some(
    (node) =>
      node.type === "table" ||
      (node.type === "image" && attribute(node, "env") !== "figure*") ||
      containsPinnedFloat(node.content),
  );
}

// wrapfig wraps the following paragraph around the figure. multicols rejects
// every float and wrapfig cannot work inside a list, a quote or a table cell,
// so the wrap only exists on a top-level figure in a one-column document; the
// UI refuses the control elsewhere and the export writes a plain figure there.
function containsWrapFigure(nodes: DocumentNode[] | undefined): boolean {
  return (nodes ?? []).some(
    (node) => node.type === "image" && wrapSide(node) !== null,
  );
}

function wrapSide(node: DocumentNode): "left" | "right" | null {
  const wrap = attribute(node, "wrap");
  return wrap === "left" || wrap === "right" ? wrap : null;
}

// The wrap box widths the model and the toolbar share, as fractions of
// \textwidth. A stored value outside this set is a broken document and falls
// back to the 0.4 the parity sheet chose.
export const WRAP_WIDTHS: readonly number[] = [0.25, 0.33, 0.4, 0.5];

const DEFAULT_WRAP_WIDTH = 0.4;

function wrapWidthFraction(node: DocumentNode): number {
  const value = Number(node.attrs?.wrapWidth);
  return WRAP_WIDTHS.includes(value) ? value : DEFAULT_WRAP_WIDTH;
}

// A table with preferred column widths is written as a tabularx, which needs
// its package in the preamble. A table that repeats its header row uses
// longtable instead, and a table carrying vertical alignment spells the same
// widths on p/m/b columns, so only tables that stay tabularx load tabularx.
// The widths themselves are validated by tableColumnWidths, so a malformed
// attribute does not load a package the export will not use.
function nodesUseTabularx(nodes: DocumentNode[] | undefined): boolean {
  return (nodes ?? []).some((node) =>
    node.type === "table"
      ? !tableRepeatsHeader(node) &&
        tableColumnWidths(node) !== null &&
        !tableHasVerticalAlignment(node)
      : nodesUseTabularx(node.content),
  );
}

// array supplies the m{…} and b{…} column types that carry cell vertical
// alignment; a document whose cells are all top-aligned keeps its old source.
function nodesContainVerticalAlignment(nodes: DocumentNode[] | undefined): boolean {
  return (nodes ?? []).some((node) =>
    node.type === "table"
      ? tableHasVerticalAlignment(node)
      : nodesContainVerticalAlignment(node.content),
  );
}

// A figure the user placed "in line with text" is pinned with float's [H] in
// one column too. A cell picture is not a float and never needs the package.
function containsInLineFigure(nodes: DocumentNode[] | undefined): boolean {
  return (nodes ?? []).some((node) => {
    if (node.type === "table") return false;
    return (
      (node.type === "image" &&
        attribute(node, "placement") === "inline" &&
        attribute(node, "env") !== "figure*") ||
      containsInLineFigure(node.content)
    );
  });
}
// The preview renders colour commands inside a formula, so the export has to
// load xcolor whenever one appears in math as well as in a text mark.
const MATH_COLOR_COMMAND =
  /\\(?:textcolor|colorbox|fcolorbox|color|pagecolor|definecolor)(?![a-zA-Z])/;

function nodesContainMathColor(nodes: DocumentNode[] | undefined): boolean {
  return (nodes ?? []).some((node) => {
    if (node.type === "mathInline" || node.type === "mathBlock") {
      return MATH_COLOR_COMMAND.test(attribute(node, "latex") ?? "");
    }
    return nodesContainMathColor(node.content);
  });
}

// The preview renders these commands, so the export has to load the package
// that defines each one; without it the PDF stops with "Undefined control
// sequence" even though the formula looked fine in the editor.
const MATH_PACKAGE_COMMANDS: Array<{ package: string; command: RegExp }> = [
  { package: "mathrsfs", command: /\\mathscr(?![a-zA-Z])/ },
  { package: "bm", command: /\\bm(?![a-zA-Z])/ },
  { package: "cancel", command: /\\(?:bcancel|xcancel|cancelto|cancel)(?![a-zA-Z])/ },
  // KaTeX also previews the lap, colon, bracket and stretchy-arrow commands
  // from mathtools, so the export has to load it for those formulas as well.
  // This covers every mathtools macro KaTeX renders, not just the first few.
  {
    package: "mathtools",
    command:
      /\\(?:mathllap|mathrlap|mathclap|vcentcolon|dblcolon|coloneqq|Coloneqq|coloneq|Coloneq|eqqcolon|Eqqcolon|eqcolon|Eqcolon|colonapprox|Colonapprox|colonsim|Colonsim|overbracket|underbracket|xleftrightarrow|xLeftrightarrow|xhookleftarrow|xhookrightarrow|xmapsto|xrightharpoondown|xrightharpoonup|xleftharpoondown|xleftharpoonup|xrightleftharpoons|xleftrightharpoons|xLeftarrow|xRightarrow)(?![a-zA-Z])/,
  },
  // KaTeX previews these stretchy arrows too, but they come from extpfeil
  // rather than mathtools. Loading it alone, not extarrows as well: both
  // define \xlongequal and the second definition aborts the run.
  {
    package: "extpfeil",
    command: /\\(?:xlongequal|xtwoheadleftarrow|xtwoheadrightarrow|xtofrom)(?![a-zA-Z])/,
  },
];

// KaTeX also previews several environments that amsmath leaves undefined, so
// the export has to load the package that defines each one.
const MATH_PACKAGE_ENVIRONMENTS: Array<{ package: string; environment: RegExp }> = [
  {
    package: "mathtools",
    environment: /\\begin\{(?:dcases\*?|drcases\*?|rcases\*?|[pbBvV]?matrix\*)\}/,
  },
  { package: "amscd", environment: /\\begin\{CD\}/ },
];

// A few accents KaTeX previews come from MnSymbol, which no package in the
// bundled engine provides without replacing the whole math font. The export
// defines them from the closest amsmath construct instead, so the formula
// compiles instead of stopping with "Undefined control sequence".
const MATH_FALLBACK_COMMANDS: Array<{ command: RegExp; definition: string }> = [
  {
    command: /\\overgroup(?![a-zA-Z])/,
    definition: "\\providecommand{\\overgroup}[1]{\\overbrace{#1}}",
  },
  {
    command: /\\undergroup(?![a-zA-Z])/,
    definition: "\\providecommand{\\undergroup}[1]{\\underbrace{#1}}",
  },
  {
    command: /\\overlinesegment(?![a-zA-Z])/,
    definition: "\\providecommand{\\overlinesegment}[1]{\\overline{#1}}",
  },
  {
    command: /\\underlinesegment(?![a-zA-Z])/,
    definition: "\\providecommand{\\underlinesegment}[1]{\\underline{#1}}",
  },
  {
    command: /\\overleftharpoon(?![a-zA-Z])/,
    definition: "\\providecommand{\\overleftharpoon}[1]{\\overleftarrow{#1}}",
  },
  {
    command: /\\overrightharpoon(?![a-zA-Z])/,
    definition: "\\providecommand{\\overrightharpoon}[1]{\\overrightarrow{#1}}",
  },
];

function nodesMatchMathPattern(
  nodes: DocumentNode[] | undefined,
  pattern: RegExp,
): boolean {
  return (nodes ?? []).some((node) => {
    if (node.type === "mathInline" || node.type === "mathBlock") {
      return pattern.test(attribute(node, "latex") ?? "");
    }
    return nodesMatchMathPattern(node.content, pattern);
  });
}

function mathPackages(nodes: DocumentNode[] | undefined): string {
  const packages = new Set<string>();
  for (const { package: name, command } of MATH_PACKAGE_COMMANDS) {
    if (nodesMatchMathPattern(nodes, command)) packages.add(name);
  }
  for (const { package: name, environment } of MATH_PACKAGE_ENVIRONMENTS) {
    if (nodesMatchMathPattern(nodes, environment)) packages.add(name);
  }
  const fallbacks = MATH_FALLBACK_COMMANDS.filter(({ command }) =>
    nodesMatchMathPattern(nodes, command),
  ).map(({ definition }) => `${definition}\n`);
  return (
    Array.from(packages, (name) => `\\usepackage{${name}}\n`).join("") + fallbacks.join("")
  );
}

// An index entry writes \index{term} at its anchor. Any entry makes the
// preamble load makeidx and call \makeindex and puts one \printindex at the
// document end; a document without entries never gains the package or command.
function nodesContainIndexEntry(nodes: DocumentNode[] | undefined): boolean {
  return (nodes ?? []).some((node) => {
    if (node.type === "indexEntry") {
      return typeof node.attrs?.term === "string" && node.attrs.term !== "";
    }
    return nodesContainIndexEntry(node.content);
  });
}

// A \footnote inside a tabular is typeset inside a box, so LaTeX discards the
// note text and prints only the marker. The footnote package's saved-note
// environment carries those notes out of the table to the page bottom.
function nodesContainFootnote(nodes: DocumentNode[] | undefined): boolean {
  return (nodes ?? []).some(
    (node) => node.type === "footnote" || nodesContainFootnote(node.content),
  );
}

// An endnote is written to the .ent file and printed by \theendnotes, so the
// export has to load the endnotes package and place the one block that reads
// the file back only when the document actually holds a note.
function nodesContainEndnote(nodes: DocumentNode[] | undefined): boolean {
  return (nodes ?? []).some(
    (node) => node.type === "endnote" || nodesContainEndnote(node.content),
  );
}

// A date field prints the compile-time date. An empty format is the class's
// own \today; a recognised format becomes a datetime2 style around \DTMnow.
function dateFieldFormatOf(node: DocumentNode): string {
  const format = attribute(node, "format") ?? "";
  return format && isValidDateFormat(format) ? format : "";
}

function dateFieldFormats(nodes: DocumentNode[] | undefined): string[] {
  const formats: string[] = [];
  const visit = (list: DocumentNode[] | undefined) => {
    for (const node of list ?? []) {
      if (node.type === "dateField") {
        const format = dateFieldFormatOf(node);
        if (format && !formats.includes(format)) formats.push(format);
      }
      visit(node.content);
    }
  };
  visit(nodes);
  return formats;
}

function nodesContainDefaultDateField(nodes: DocumentNode[] | undefined): boolean {
  return (nodes ?? []).some(
    (node) =>
      (node.type === "dateField" && dateFieldFormatOf(node) === "") ||
      nodesContainDefaultDateField(node.content),
  );
}

// datetime2 has no single-command format argument, so the chosen format is
// defined once as a named full style and selected around each \DTMnow. The
// full style prints only the chosen tokens, never the default time suffix.
function dateFieldStyleBlock(format: string): string {
  const expression = dateFormatToLatex(format);
  if (!expression) return "";
  const name = dateFieldStyleName(format);
  return [
    `% Sentence date format: ${format}`,
    `\\DTMnewstyle{${name}}{}{}{}{%`,
    `\\renewcommand*{\\DTMdisplay}[9]{%`,
    `${expression}%`,
    `}%`,
    `\\renewcommand*{\\DTMDisplay}{\\DTMdisplay}%`,
    `}`,
  ].join("\n");
}

function nodesContainTableFootnote(nodes: DocumentNode[] | undefined): boolean {
  return (nodes ?? []).some((node) => {
    if (node.type === "table") return nodesContainFootnote(node.content);
    return nodesContainTableFootnote(node.content);
  });
}

// A vertical merge is \multirow, which the multirow package supplies. Only a
// table that actually spans rows makes the export load it.
function nodesContainRowSpan(nodes: DocumentNode[] | undefined): boolean {
  return (nodes ?? []).some(
    (node) => tableCellRowspan(node) > 1 || nodesContainRowSpan(node.content),
  );
}

// The named colour a shaded header row is painted with. It is defined in the
// generated preamble, so a document never carries a raw hex value in its body.
const TABLE_HEADER_SHADE = "sentenceTableHeader";

function tableHeaderShaded(node: DocumentNode): boolean {
  return node.attrs?.headerShade === true;
}

function nodesContainHeaderShade(nodes: DocumentNode[] | undefined): boolean {
  return (nodes ?? []).some((node) =>
    node.type === "table" ? tableHeaderShaded(node) : nodesContainHeaderShade(node.content),
  );
}

// Word's "Repeat Header Rows": a table with this flag is written as a
// longtable so its header row prints again on every page the table spans.
// Only a flagged table loads longtable; every other table keeps tabular or
// tabularx byte-for-byte.
function tableRepeatsHeader(node: DocumentNode): boolean {
  return node.attrs?.repeatHeader === true;
}

function nodesContainRepeatedHeader(nodes: DocumentNode[] | undefined): boolean {
  return (nodes ?? []).some((node) =>
    node.type === "table" ? tableRepeatsHeader(node) : nodesContainRepeatedHeader(node.content),
  );
}

// A repeat-header table with stored widths writes >{...} p columns, which need
// array's \arraybackslash; longtable alone does not provide it. Only that
// combination loads array so unflagged exports stay byte-identical.
function nodesContainLongtableWidths(nodes: DocumentNode[] | undefined): boolean {
  return (nodes ?? []).some((node) =>
    node.type === "table"
      ? tableRepeatsHeader(node) && tableColumnWidths(node) !== null
      : nodesContainLongtableWidths(node.content),
  );
}

// \captionof comes from the caption package, so only a picture captioned
// inside a table cell makes the export load it.
function hasCaptionedImageInCell(nodes: DocumentNode[] | undefined): boolean {
  return (nodes ?? []).some((node) => {
    if (node.type === "table") {
      return (node.content ?? []).some((row) =>
        (row.content ?? []).some((cell) =>
          (cell.content ?? []).some(
            (child) => child.type === "image" && (attribute(child, "caption") ?? "").trim() !== "",
          ),
        ),
      );
    }
    return hasCaptionedImageInCell(node.content);
  });
}

// A paragraph styled Caption exports \captionof, so it needs the caption
// package just like a captioned picture inside a table cell.
function hasCaptionParagraph(nodes: DocumentNode[] | undefined): boolean {
  return (nodes ?? []).some(
    (node) =>
      (node.type === "paragraph" && attribute(node, "style") === "caption") ||
      hasCaptionParagraph(node.content),
  );
}

const DOCUMENT_LANGUAGES: DocumentLanguage[] = [
  "english",
  "german",
  "french",
  "spanish",
  "italian",
  "portuguese",
  "dutch",
  "swedish",
  "danish",
  "norsk",
];

function isDocumentLanguage(value: string): value is DocumentLanguage {
  return (DOCUMENT_LANGUAGES as string[]).includes(value);
}

// The model names languages by their babel option. Babel accepts a list where
// `main=<lang>` picks the main language and otherwise the last language wins;
// the exporter writes a single option equal to the chosen language.
function babelLanguageFromOptions(options: string): DocumentLanguage | null {
  let main: DocumentLanguage | null = null;
  let last: DocumentLanguage | null = null;
  for (const raw of options.split(",")) {
    const entry = raw.trim();
    if (!entry) continue;
    const mainMatch = entry.match(/^main\s*=\s*(.+)$/);
    const name = (mainMatch ? mainMatch[1] : entry).trim();
    if (!isDocumentLanguage(name)) continue;
    if (mainMatch) main = name;
    else last = name;
  }
  return main ?? last;
}

// Whether the project's own preamble already loads a package. Comments are
// stripped first so a commented-out \usepackage does not count.
function preambleLoadsPackage(preamble: string, name: string): boolean {
  return [
    ...stripBodyComments(preamble).matchAll(/\\usepackage(?:\[[^\]]*\])?\{([^}]*)\}/g),
  ].some((match) => match[1].split(",").some((entry) => entry.trim() === name));
}

// The caption package's position option only tells it which side of the float
// the caption is on; it does not move the caption itself. The exporter orders
// \caption in the float to match, and writes one \captionsetup line per class
// that moved away from LaTeX's usual order (figures below, tables above), so a
// document that never moved a caption keeps the source it always had.
// A source or credit line printed in small type under a float ("Source: own
// research"). Journals expect it under figures and tables; LaTeX has no float
// option for it, so it is a small paragraph inside the float with a marker
// comment the parser reads back.
function sourceNoteToLatex(raw: string): string {
  const text = raw.trim();
  if (!text) return "";
  return `\\par\\smallskip{\\footnotesize ${escapeLatex(text)}\\par}% Sentence source`;
}

const SOURCE_NOTE_PATTERN = /\{\\footnotesize ([\s\S]*?)\\par\}% Sentence source/;

// Word's Data ▸ Table notes print as small-type items under the table, tied to
// the table width. threeparttable supplies that layout; the package is loaded
// only when a table actually carries notes, so a table without them keeps the
// exact source it always had.
const TABLE_NOTES_FONT = "\\footnotesize";

function tableNotes(node: DocumentNode): string[] {
  const value = node.attrs?.notes;
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is string => typeof entry === "string")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");
}

function nodesContainTableNotes(nodes: DocumentNode[] | undefined): boolean {
  return (nodes ?? []).some((node) =>
    node.type === "table" ? tableNotes(node).length > 0 : nodesContainTableNotes(node.content),
  );
}

// `\item` reads a leading bracket as its optional label, so a note that starts
// with `[` is guarded the same way a list item is; decodeLatexText reads the
// guard back off.
function tableNoteItemToLatex(note: string): string {
  return `\\item ${escapeLatex(note).replace(/^([ \t]*)\[/, "$1{[}")}`;
}

function tableNotesToLatex(notes: string[]): string[] {
  if (notes.length === 0) return [];
  return [
    "\\begin{tablenotes}",
    TABLE_NOTES_FONT,
    ...notes.map(tableNoteItemToLatex),
    "\\end{tablenotes}",
  ];
}

const TABLE_NOTES_PATTERN =
  /\\begin\{tablenotes\}(?:\[[^\]]*\])?([\s\S]*?)\\end\{tablenotes\}/g;

function parseTableNotes(source: string): string[] {
  const notes: string[] = [];
  for (const match of source.matchAll(TABLE_NOTES_PATTERN)) {
    const body = match[1].replace(/^\s*\\(?:footnotesize|small|scriptsize|tiny)\b\s*/, "");
    for (const part of body.split(/\\item(?![a-zA-Z])/).slice(1)) {
      const item = part.trim().replace(/^\[[^\]]*\]\s*/, "").trim();
      const text = decodeLatexText(item).trim();
      if (text) notes.push(text);
    }
  }
  return notes;
}

function captionSetupLines(settings: ProjectSettings): string[] {
  const lines: string[] = [];
  if ((settings.figureCaptionPosition ?? "bottom") === "top") {
    lines.push("\\captionsetup[figure]{position=top}");
  }
  if ((settings.tableCaptionPosition ?? "top") === "bottom") {
    lines.push("\\captionsetup[table]{position=bottom}");
  }
  return lines;
}

// LaTeX's counter-representation commands for each caption number format.
const CAPTION_COUNTER_COMMAND: Record<CaptionNumberFormat, string> = {
  arabic: "\\arabic",
  "lower-roman": "\\roman",
  "upper-roman": "\\Roman",
  "lower-alpha": "\\alph",
  "upper-alpha": "\\Alph",
};

const CAPTION_FORMAT_BY_COMMAND: Record<string, CaptionNumberFormat> = {
  arabic: "arabic",
  roman: "lower-roman",
  Roman: "upper-roman",
  alph: "lower-alpha",
  Alph: "upper-alpha",
};

function captionNumberFormat(
  settings: ProjectSettings,
  counter: "figure" | "table",
): CaptionNumberFormat {
  const chosen =
    counter === "figure" ? settings.figureNumberFormat : settings.tableNumberFormat;
  return chosen && chosen in CAPTION_COUNTER_COMMAND ? chosen : "arabic";
}

function captionNumberStart(
  settings: ProjectSettings,
  counter: "figure" | "table",
): number {
  const start =
    counter === "figure" ? settings.figureNumberStart : settings.tableNumberStart;
  return typeof start === "number" && Number.isInteger(start) && start >= 1 ? start : 1;
}

// Caption numbering is per float class: one \renewcommand{\the...} for a
// format other than LaTeX's arabic default, and a \setcounter for a start
// value other than 1. Like the ordered-list exporter, the counter holds the
// last number used, so the first caption prints start only after start - 1 is
// set. A document that never changed either setting keeps its exact source.
function captionNumberLines(settings: ProjectSettings): string[] {
  const lines: string[] = [];
  for (const counter of ["figure", "table"] as const) {
    const format = captionNumberFormat(settings, counter);
    if (format !== "arabic") {
      lines.push(
        `\\renewcommand{\\the${counter}}{${CAPTION_COUNTER_COMMAND[format]}{${counter}}}`,
      );
    }
    const start = captionNumberStart(settings, counter);
    if (start !== 1) {
      lines.push(`\\setcounter{${counter}}{${start - 1}}`);
    }
  }
  return lines;
}

// Sentence's gallery headings are LaTeX's sectioning commands, so Modify Style
// redefines one as a titlesec block in the preamble. Each block restates the
// class's own size, weight and spacing for every property the model leaves
// alone, which is what lets an edited level sit beside untouched ones without
// changing them. A style with no definition writes no block (and no titlesec
// package at all), so an unedited document keeps exactly the source it had.
interface HeadingStyleSpec {
  command: "section" | "subsection" | "subsubsection";
  /** The class's size command for the level: \Large, \large or \normalsize. */
  sizeCommand: string;
  /** article.cls's \@startsection skips, positive form — titlesec's defaults. */
  before: string;
  after: string;
}

const HEADING_STYLE_SPECS: Record<EditableParagraphStyle, HeadingStyleSpec> = {
  "heading-1": {
    command: "section",
    sizeCommand: "\\Large",
    before: "3.5ex plus 1ex minus .2ex",
    after: "2.3ex plus .2ex",
  },
  "heading-2": {
    command: "subsection",
    sizeCommand: "\\large",
    before: "3.25ex plus 1ex minus .2ex",
    after: "1.5ex plus .2ex",
  },
  "heading-3": {
    command: "subsubsection",
    sizeCommand: "\\normalsize",
    before: "3.25ex plus 1ex minus .2ex",
    after: "1.5ex plus .2ex",
  },
};

// The gallery's order, so a document with several edited styles always emits
// its blocks in the same sequence.
const GALLERY_HEADINGS: EditableParagraphStyle[] = ["heading-1", "heading-2", "heading-3"];

function stylePoints(value: unknown, minimum: number, maximum: number): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= minimum && value <= maximum
    ? Math.round(value * 100) / 100
    : null;
}

function formatStylePoints(value: number): string {
  return String(Number(value.toFixed(2)));
}

// A heading line's leading is 1.2 times its size (Word's single spacing);
// \selectfont multiplies it by the document's \baselinestretch, like every
// other size in the class.
function styleLeading(size: number): number {
  return Math.round(size * 1.2 * 100) / 100;
}

function headingStyleLabel(key: EditableParagraphStyle): string {
  return PARAGRAPH_STYLES.find((style) => style.key === key)?.label ?? key;
}

function headingStyleFormat(
  style: ParagraphStyleDefinition | undefined,
  spec: HeadingStyleSpec,
): string {
  const size = stylePoints(style?.fontSize, 1, 72);
  const sizeCommand =
    size === null
      ? spec.sizeCommand
      : `\\fontsize{${formatStylePoints(size)}}{${formatStylePoints(styleLeading(size))}}\\selectfont`;
  // Headings are bold in article.cls, so only an explicit false drops \bfseries.
  const bold = style?.bold === false ? "" : "\\bfseries";
  const italic = style?.italic === true ? "\\itshape" : "";
  return `\\normalfont${sizeCommand}${bold}${italic}`;
}

function headingStyleBlock(
  key: EditableParagraphStyle,
  style: ParagraphStyleDefinition | undefined,
): string | null {
  const spec = HEADING_STYLE_SPECS[key];
  const size = stylePoints(style?.fontSize, 1, 72);
  const before = stylePoints(style?.spaceBefore, 0, 200);
  const after = stylePoints(style?.spaceAfter, 0, 200);
  if (
    size === null &&
    style?.bold !== false &&
    style?.italic !== true &&
    before === null &&
    after === null
  ) {
    return null;
  }
  const lines = [
    `% Sentence style: ${headingStyleLabel(key)}`,
    `\\titleformat{\\${spec.command}}{${headingStyleFormat(style, spec)}}{\\the${spec.command}}{1em}{}`,
  ];
  if (before !== null || after !== null) {
    // The star keeps the paragraph after the heading unindented, which is
    // article.cls's \@afterindentfalse. A plain \titlespacing would indent it
    // and change the body text the style edit has to leave alone. An
    // unspecified side restates the class's own skip, so only the edited
    // dimension moves.
    const beforeValue = before === null ? spec.before : `${formatStylePoints(before)}pt`;
    const afterValue = after === null ? spec.after : `${formatStylePoints(after)}pt`;
    lines.push(`\\titlespacing*{\\${spec.command}}{0pt}{${beforeValue}}{${afterValue}}`);
  }
  return lines.join("\n");
}

function headingStyleBlocks(settings: ProjectSettings): string {
  return GALLERY_HEADINGS.map((key) => headingStyleBlock(key, settings.styles?.[key]))
    .filter((block): block is string => block !== null)
    .join("\n");
}

// The counterpart of headingStyleBlock: adopt only the exporter's canonical
// spelling, so a hand-written titlesec block (a colour, a custom label, a
// [runin] shape) stays in the project preamble instead of being rewritten
// into a definition the model cannot hold.
const CANONICAL_HEADING_FORMAT =
  /^\\normalfont(?:(\\fontsize\{([0-9.]+)\}\{([0-9.]+)\}\\selectfont)|\\Large|\\large|\\normalsize)(\\bfseries)?(\\itshape)?$/;

function readStyleArgument(
  source: string,
  start: number,
): { value: string; end: number } | null {
  const open = source.indexOf("{", start);
  if (open < 0) return null;
  const close = findMatchingBrace(source, open);
  if (close < 0) return null;
  return { value: source.slice(open + 1, close), end: close + 1 };
}

function styleSpaceValue(
  value: string,
  defaultSpelling: string,
): { points: number | null } | null {
  const text = value.trim().replace(/\s+/g, " ");
  if (text === defaultSpelling) return { points: null };
  const points = text.match(/^([0-9.]+)pt$/);
  return points ? { points: Number(points[1]) } : null;
}

function parseHeadingStyleDefinitions(
  preamble: string,
): Partial<Record<EditableParagraphStyle, ParagraphStyleDefinition>> | undefined {
  const byCommand = new Map(
    GALLERY_HEADINGS.map((key) => [HEADING_STYLE_SPECS[key].command, key] as const),
  );
  const styles: Partial<Record<EditableParagraphStyle, ParagraphStyleDefinition>> = {};
  for (const match of preamble.matchAll(
    /\\titleformat\s*\{\s*\\(section|subsection|subsubsection)\s*\}/g,
  )) {
    const command = match[1] as HeadingStyleSpec["command"];
    const key = byCommand.get(command);
    if (!key) continue;
    // The last definition of a command wins in LaTeX, so each match starts
    // over: a later block the model cannot read must also drop an earlier one
    // it could, or the export would override the source's final definition.
    delete styles[key];
    const spec = HEADING_STYLE_SPECS[key];
    const format = readStyleArgument(preamble, (match.index ?? 0) + match[0].length);
    const label = format && readStyleArgument(preamble, format.end);
    const separator = label && readStyleArgument(preamble, label.end);
    const beforeCode = separator && readStyleArgument(preamble, separator.end);
    if (!format || !label || !separator || !beforeCode) continue;
    if (
      label.value.trim() !== `\\the${command}` ||
      separator.value.trim() !== "1em" ||
      beforeCode.value.trim() !== ""
    ) {
      continue;
    }
    const tokens = format.value.trim().match(CANONICAL_HEADING_FORMAT);
    if (!tokens) continue;
    const definition: ParagraphStyleDefinition = {};
    if (tokens[1] !== undefined) {
      const size = Number(tokens[2]);
      if (
        !Number.isFinite(size) ||
        size < 1 ||
        size > 72 ||
        Math.abs(Number(tokens[3]) - styleLeading(size)) > 0.01
      ) {
        continue;
      }
      definition.fontSize = size;
    } else if (format.value.trim().startsWith(`\\normalfont${spec.sizeCommand}`)) {
      // The level keeps its own class size; any other size command is a
      // hand-written choice with no point size to recover.
    } else {
      continue;
    }
    if (tokens[4] === undefined) definition.bold = false;
    if (tokens[5] !== undefined) definition.italic = true;
    // Spacing is written on the line after this block; without that line the
    // style keeps the class's skips.
    const spacing = preamble
      .slice(beforeCode.end)
      .match(
        new RegExp(
          `^\\s*\\\\titlespacing\\*\\s*\\{\\\\${command}\\}\\s*\\{\\s*0pt\\s*\\}\\s*\\{([^{}]*)\\}\\s*\\{([^{}]*)\\}`,
        ),
      );
    if (spacing) {
      const before = styleSpaceValue(spacing[1], spec.before);
      const after = styleSpaceValue(spacing[2], spec.after);
      // A spacing line with a value the model cannot hold is the project's
      // own: leave the whole style in the preamble rather than half-adopt it.
      if (!before || !after) continue;
      if (before.points !== null) definition.spaceBefore = before.points;
      if (after.points !== null) definition.spaceAfter = after.points;
    }
    if (Object.keys(definition).length > 0) styles[key] = definition;
  }
  return Object.keys(styles).length > 0 ? styles : undefined;
}

export function hasCitations(document: SentenceDocument): boolean {
  return nodesContainCitations(document.content);
}

// LaTeX refers to images by project-relative path, which the browser cannot
// load on its own. The visual document already holds a renderable source (a
// data URL or an asset URL) for every image it shows, so carry that source
// across a source synchronization instead of replacing it with the path.
export function restoreImageSources(
  document: SentenceDocument,
  previous: SentenceDocument,
): SentenceDocument {
  const sources = new Map<
    string,
    { src: string; path: string | null; naturalWidth: number; naturalHeight: number }
  >();
  const collect = (nodes: DocumentNode[] | undefined) => {
    for (const node of nodes ?? []) {
      if (node.type === "image" || node.type === "inlineImage") {
        const src = attribute(node, "src");
        const path = attribute(node, "path");
        if (src) {
          const size = naturalImageSize(node);
          for (const key of [path, src]) {
            if (key) {
              sources.set(key, {
                src,
                path,
                naturalWidth: size?.width ?? 0,
                naturalHeight: size?.height ?? 0,
              });
            }
          }
        }
      }
      collect(node.content);
    }
  };
  collect(previous.content);
  if (sources.size === 0) return document;
  const restore = (nodes: DocumentNode[]): DocumentNode[] =>
    nodes.map((node) => {
      const restored = node.content ? { ...node, content: restore(node.content) } : node;
      if (node.type !== "image" && node.type !== "inlineImage") return restored;
      const key = attribute(node, "path") ?? attribute(node, "src");
      const source = key ? sources.get(key) : undefined;
      if (!source) return restored;
      return {
        ...restored,
        attrs: {
          ...node.attrs,
          src: source.src,
          ...(source.path ? { path: source.path } : {}),
          // The size measured when the file was inserted is not in the LaTeX,
          // so a source sync has to carry it over or the figure would be
          // re-exported at a different size than the page shows.
          ...(source.naturalWidth > 0 && source.naturalHeight > 0
            ? { naturalWidth: source.naturalWidth, naturalHeight: source.naturalHeight }
            : {}),
        },
      };
    });
  return { ...document, content: restore(document.content) };
}

function plainText(nodes: DocumentNode[] | undefined): string {
  return (nodes ?? [])
    .map((node) => node.text ?? plainText(node.content))
    .join("")
    .trim();
}

// The first H1 that repeats the document title is the title block, not a
// section. A standalone image above it is a figure, so it does not stop the
// heading from being the title. Returns -1 when no node is the title.
export function titleHeadingIndex(
  content: DocumentNode[],
  title: string,
): number {
  let index = 0;
  while (content[index]?.type === "image") index += 1;
  const node = content[index];
  const repeats =
    node?.type === "heading" &&
    Number(node.attrs?.level ?? 1) === 1 &&
    plainText(node.content).toLocaleLowerCase() === title.trim().toLocaleLowerCase();
  return repeats ? index : -1;
}

// Verbatim prints what it holds: `%`, `_`, `&` and `\` are literal there, so the
// text is written as typed. Escaping it would add backslashes the PDF shows.
function verbatimText(nodes: DocumentNode[] | undefined): string {
  return (nodes ?? []).map((node) => node.text ?? verbatimText(node.content)).join("");
}

function authorToLatex(author: string): string {
  return author
    .split(/\r?\n|;/)
    .map((name) => name.trim())
    .filter(Boolean)
    .map(escapeLatex)
    .join(" \\and ");
}

function paragraphTextToLatex(value: string): string {
  return value
    .trim()
    .split(/\n\s*\n/)
    .map((paragraph) => escapeLatex(paragraph.replace(/\s+/g, " ").trim()))
    .filter(Boolean)
    .join("\n\\par\n");
}

function metadataComment(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

// The three keys the document properties panel owns in the PDF info
// dictionary. Everything else a \hypersetup may carry (link colours, bookmarks)
// belongs to the project's own preamble and is never generated or read here.
const PDF_METADATA_KEYS = ["pdftitle", "pdfauthor", "pdfkeywords"] as const;

// A PDF info value is a plain string, not typeset material: the exporter writes
// it on one line, so a line break in the panel reads as the space the PDF would
// show anyway.
function pdfMetadataText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

// The metadata author is the names only: \author's \and separators, affiliations
// and the contact line are typeset material hyperref would quote literally. The
// names come from the same lines \author is built from and are joined by "; ",
// so a name that contains a comma stays one author.
function pdfMetadataAuthor(author: string): string {
  return author
    .split(/\r?\n|;/)
    .map(pdfMetadataText)
    .filter(Boolean)
    .join("; ");
}

// One \hypersetup block, one pair per property, and only for the properties
// that are set: hyperref merges every \hypersetup call anyway, but a single
// block keeps the source free of duplicate keys and readable as settings.
function pdfMetadataCommands(settings: ProjectSettings): string {
  const title = pdfMetadataText(settings.title);
  const author = pdfMetadataAuthor(settings.author);
  const keywords = pdfMetadataText(settings.keywords);
  const pairs = [
    title ? `pdftitle={${escapeLatex(title)}}` : "",
    author ? `pdfauthor={${escapeLatex(author)}}` : "",
    keywords ? `pdfkeywords={${escapeLatex(keywords)}}` : "",
  ].filter(Boolean);
  return pairs.length > 0 ? `\\hypersetup{${pairs.join(",")}}` : "";
}

interface HyperSetupPair {
  key: string;
  value: string;
  // The pair's own text in the argument, so a project block that keeps its
  // options keeps them exactly as typed.
  start: number;
  end: number;
}

// \hypersetup carries comma-separated key=value pairs. A value may be braced
// and nest further braces (the exporter's escaped text nests, e.g.
// \textasciitilde{}), and it may hold commas of its own (keywords), so the
// pairs are scanned brace-aware rather than split on commas.
function hyperSetupPairs(argument: string): HyperSetupPair[] {
  const pairs: HyperSetupPair[] = [];
  let index = 0;
  while (index < argument.length) {
    if (/[\s,]/.test(argument[index])) {
      index += 1;
      continue;
    }
    const key = /^[a-zA-Z]+/.exec(argument.slice(index));
    const equals = key ? /^\s*=/.exec(argument.slice(index + key[0].length)) : null;
    if (!key || !equals) {
      index += key ? key[0].length : 1;
      continue;
    }
    let valueStart = index + key[0].length + equals[0].length;
    while (/\s/.test(argument[valueStart] ?? "")) valueStart += 1;
    let valueEnd: number;
    let value: string;
    if (argument[valueStart] === "{") {
      const close = findMatchingBrace(argument, valueStart);
      if (close < 0) break;
      value = argument.slice(valueStart + 1, close);
      valueEnd = close + 1;
    } else {
      const comma = argument.indexOf(",", valueStart);
      valueEnd = comma < 0 ? argument.length : comma;
      value = argument.slice(valueStart, valueEnd).trim();
    }
    pairs.push({ key: key[0], value, start: index, end: valueEnd });
    index = valueEnd;
  }
  return pairs;
}

function isPdfMetadataKey(key: string): boolean {
  return PDF_METADATA_KEYS.some((name) => name === key);
}

// A \hypersetup in a comment or in a verbatim sample is text about LaTeX, not
// a command: mask both before scanning. The mask keeps every offset (and the
// newlines) so a match still points into the source.
function maskCommentsAndVerbatim(latex: string): string {
  return maskVerbatim(latex)
    .split(/(\r?\n)/)
    .map((line) =>
      /^\r?\n$/.test(line)
        ? line
        : stripLatexComment(line).padEnd(line.length, " "),
    )
    .join("");
}

// Move the three document properties out of every \hypersetup in the source:
// their values go to settings and the exporter writes them back as one block,
// so a project block that also sets hyperref options keeps only those options
// and the export can never carry two pdftitles. Later calls win, as they do in
// hyperref, so a source that sets a property twice reads as its final value.
function extractPdfMetadata(latex: string): {
  latex: string;
  values: Map<string, string>;
} {
  const values = new Map<string, string>();
  const masked = maskCommentsAndVerbatim(latex);
  let result = "";
  let index = 0;
  for (const match of masked.matchAll(/\\hypersetup\s*\{/g)) {
    const start = match.index ?? 0;
    const open = start + match[0].length - 1;
    const close = findMatchingBrace(masked, open);
    if (close < 0) continue;
    const argument = latex.slice(open + 1, close);
    const pairs = hyperSetupPairs(argument);
    const metadata = pairs.filter((pair) => isPdfMetadataKey(pair.key));
    if (metadata.length === 0) continue;
    for (const pair of metadata) values.set(pair.key, pair.value);
    const kept = pairs.filter((pair) => !isPdfMetadataKey(pair.key));
    result += latex.slice(index, start);
    result +=
      kept.length > 0
        ? `\\hypersetup{${kept
            .map((pair) => argument.slice(pair.start, pair.end))
            .join(",")}}`
        : "";
    index = close + 1;
  }
  return { latex: result + latex.slice(index), values };
}

function attribute(node: DocumentNode, name: string): string | null {
  const value = node.attrs?.[name];
  return typeof value === "string" ? value : null;
}

function applyMarks(text: string, marks: DocumentMark[] | undefined): string {
  let rendered = escapeLatex(text);
  for (const mark of marks ?? []) {
    switch (mark.type) {
      case "bold":
        rendered = `\\textbf{${rendered}}`;
        break;
      case "italic":
        rendered = `\\textit{${rendered}}`;
        break;
      case "underline":
        rendered = `\\underline{${rendered}}`;
        break;
      case "strike":
        rendered = `\\sout{${rendered}}`;
        break;
      case "code":
      case "inlineCode":
        rendered = `\\texttt{${rendered}}`;
        break;
      case "superscript":
        rendered = `\\textsuperscript{${rendered}}`;
        break;
      case "subscript":
        rendered = `\\textsubscript{${rendered}}`;
        break;
      case "smallCaps":
        rendered = `\\textsc{${rendered}}`;
        break;
      case "allCaps":
        rendered = `\\MakeUppercase{${rendered}}`;
        break;
      case "letterSpacing": {
        const amount = typeof mark.attrs?.amount === "string" ? mark.attrs.amount : "";
        rendered = /^-?\d+$/.test(amount)
          ? `\\textls[${amount}]{${rendered}}`
          : `\\textls{${rendered}}`;
        break;
      }
      case "link": {
        const href = typeof mark.attrs?.href === "string" ? mark.attrs.href : "";
        const bookmark = internalLinkKey(href);
        if (bookmark !== null) {
          rendered = `\\hyperlink{${bookmarkTarget(bookmark)}}{${rendered}}`;
          break;
        }
        // A link whose text is the address is what \url prints; writing it back
        // that way keeps it identical to the source (and keeps a URL inside a
        // footnote, whose text is plain characters, from gaining escapes).
        rendered =
          href && rendered === escapeLatexUrl(href)
            ? `\\url{${escapeLatexUrl(href)}}`
            : `\\href{${escapeLatexUrl(href)}}{${rendered}}`;
        break;
      }
      case "fontFamily": {
        const family = typeof mark.attrs?.family === "string" ? mark.attrs.family : "";
        const decl = fontLatex(family);
        if (decl) rendered = `{\\${decl} ${rendered}}`;
        break;
      }
      case "fontSize": {
        const size = typeof mark.attrs?.size === "string" ? mark.attrs.size : "";
        if (size && size !== "normal" && size in SIZE_PX) {
          rendered = `{\\${size} ${rendered}}`;
        }
        break;
      }
      case "color": {
        const hex = typeof mark.attrs?.color === "string" ? mark.attrs.color : "";
        const name = colorLatex(hex);
        if (name) rendered = `{\\color{${name}} ${rendered}}`;
        break;
      }
      case "highlight": {
        const hex = typeof mark.attrs?.color === "string" ? mark.attrs.color : "";
        const name = highlightLatex(hex);
        if (name) rendered = `\\colorbox{${name}}{${rendered}}`;
        break;
      }
      default:
        break;
    }
  }
  return rendered;
}

// \footnote is a fragile command: inside a heading it also runs while the title
// is written to the .toc, where the unexpanded text breaks \@sect with an
// "extra }". \protect keeps it working in that moving argument, and the import
// below accepts the protected form so the source round-trips.
// The link a text node belongs to, or null for unlinked text. Only text nodes
// carry a link: a mark on any other inline node was always ignored.
function textLinkHref(node: DocumentNode): string | null {
  if (node.type !== "text") return null;
  const link = node.marks?.find((mark) => mark.type === "link");
  if (!link) return null;
  const href = link.attrs?.href;
  return typeof href === "string" ? href : "";
}

// A link over formatted text arrives as several text nodes: "Example " linked
// and "site" linked and italic. Each node would write its own \href, so the
// link is opened once per run of linked text and the emphasis lives inside it.
function inlineContent(
  nodes: DocumentNode[] | undefined,
  settings: ProjectSettings,
  protectFragile = false,
  skipNotes = false,
): string {
  const list = nodes ?? [];
  let rendered = "";
  for (let index = 0; index < list.length; index += 1) {
    const href = textLinkHref(list[index]);
    let end = index + 1;
    if (href !== null) {
      while (end < list.length && textLinkHref(list[end]) === href) end += 1;
    }
    const body = list
      .slice(index, end)
      .map((node) => inlineNodeToLatex(node, settings, protectFragile, skipNotes))
      .join("");
    const bookmark = href === null ? null : internalLinkKey(href);
    // A link whose text is the address is what \url prints.
    rendered +=
      href === null
        ? body
        : bookmark !== null
          ? `\\hyperlink{${bookmarkTarget(bookmark)}}{${body}}`
          : body === escapeLatexUrl(href)
            ? `\\url{${escapeLatexUrl(href)}}`
            : `\\href{${escapeLatexUrl(href)}}{${body}}`;
    index = end - 1;
  }
  return rendered;
}

// Visual formatting marks on an inline formula become math-mode commands.
// A highlight box is a text-mode command with the formula back in dollars, and
// a font size around the whole delimiter scales the formula: math ignores size
// commands written inside math mode. Unsupported marks leave the formula alone.
function inlineMathToLatex(math: string, marks: DocumentMark[] | undefined): string {
  let rendered = math;
  const sizes: string[] = [];
  for (const mark of marks ?? []) {
    switch (mark.type) {
      case "bold":
        rendered = `\\boldsymbol{${rendered}}`;
        break;
      case "italic":
        rendered = `\\mathit{${rendered}}`;
        break;
      case "underline":
        rendered = `\\underline{${rendered}}`;
        break;
      case "strike":
        rendered = `\\sout{${rendered}}`;
        break;
      case "color": {
        const hex = typeof mark.attrs?.color === "string" ? mark.attrs.color : "";
        const name = colorLatex(hex);
        if (name) rendered = `\\textcolor{${name}}{${rendered}}`;
        break;
      }
      case "highlight": {
        const hex = typeof mark.attrs?.color === "string" ? mark.attrs.color : "";
        const name = highlightLatex(hex);
        if (name) rendered = `\\colorbox{${name}}{$${rendered}$}`;
        break;
      }
      case "fontSize": {
        const size = typeof mark.attrs?.size === "string" ? mark.attrs.size : "";
        if (size && size !== "normal" && size in SIZE_PX) sizes.push(size);
        break;
      }
      default:
        break;
    }
  }
  let latex = `\\(${rendered}\\)`;
  for (const size of sizes) latex = `{\\${size} ${latex}}`;
  return latex;
}

function inlineNodeToLatex(
  node: DocumentNode,
  settings: ProjectSettings,
  protectFragile: boolean,
  skipNotes: boolean,
): string {
  if (node.type === "text") {
    const marks = node.marks?.filter((mark) => mark.type !== "link");
    return applyMarks(node.text ?? "", marks);
  }
  if (node.type === "hardBreak") {
    return "\\\\";
  }
  if (node.type === "bookmark") {
    const name = latexBookmarkKey(attribute(node, "name") ?? "");
    if (!name) return "";
    if (currentForwardBookmarks.has(name)) {
      return forwardBookmarkAnchor(name, protectFragile);
    }
    const target = `\\hypertarget{${bookmarkTarget(name)}}{}`;
    // A heading reaches the .toc and the PDF outline, where an unprotected
    // \hypertarget cannot expand; \texorpdfstring keeps it in the printed
    // title and gives the PDF string an empty replacement.
    return protectFragile ? `\\texorpdfstring{\\protect${target}}{}` : target;
  }
  if (node.type === "mathInline") {
    return inlineMathToLatex(unicodeMathToLatex(attribute(node, "latex") ?? ""), node.marks);
  }
  if (node.type === "citation") {
    const note = attribute(node, "note");
    // \autocite adapts to the style (numeric brackets or author-year), and
    // natbib=true keeps \citep/\citet working, so the body never changes when
    // the citation style does.
    const chosen = attribute(node, "command");
    const command = chosen === null || chosen === "autocite" ? "autocite" : chosen;
    const name = /^(?:autocite|parencite|textcite|cite[a-zA-Z]*)$/.test(command)
      ? command
      : "autocite";
    return `\\${name}${note === null ? "" : `[${note}]`}{${latexCitationKeys(attribute(node, "key") ?? "")}}`;
  }
  if (node.type === "footnote") {
    if (skipNotes) return "";
    // The note is a plain-text attribute, so inline markup it held when the
    // source was imported (for example \textit inside \footnote) is still
    // written as characters. Reading them through the inline parser keeps
    // that markup as LaTeX instead of escaping it into visible
    // \textbackslash{} command names. Dollars typed into the note are text,
    // not implicit formula delimiters; imported dollar math is rewritten to
    // the explicit \(...\) form by footnoteTextFromLatex below.
    const note = footnoteNoteToLatex(attribute(node, "text") ?? "", settings);
    const protect = protectFragile ? "\\protect" : "";
    // A custom mark must not advance the automatic footnote counter, so it is
    // written as LaTeX's \footnotemark/\footnotetext pair instead of
    // \footnote. The optional argument of both commands carries the mark.
    const mark = attribute(node, "mark");
    if (mark !== null && mark !== "") {
      if (/^(?:0|[1-9]\d*)$/.test(mark)) {
        return `${protect}\\footnotemark[${mark}]${protect}\\footnotetext[${mark}]{${note}}`;
      }
      // \footnotemark's optional argument is read as a counter value, so a
      // symbol mark redefines \thefootnote locally around the same pair and
      // pins the counter slot at 0, leaving the running counter untouched.
      const symbol = escapeLatex(mark);
      return `{${protect}\\renewcommand{\\thefootnote}{${symbol}}${protect}\\footnotemark[0]}{${protect}\\renewcommand{\\thefootnote}{${symbol}}${protect}\\footnotetext[0]{${note}}}`;
    }
    // `\footnote[2]{...}` pins the marker to an explicit number instead of
    // using the running counter, so the optional argument has to travel
    // with the note or the source round trip would renumber it.
    const number = attribute(node, "number");
    const marker = number === null ? "" : `[${number}]`;
    return `${protect}\\footnote${marker}{${note}}`;
  }
  if (node.type === "endnote") {
    if (skipNotes) return "";
    // The note text is plain characters in one attribute, exactly like a
    // footnote's, so it uses the same codec; only the command differs. The
    // endnotes package collects \endnote bodies and prints them at
    // \theendnotes, so the marker stays at the anchor and the text never
    // becomes a \footnote.
    const note = footnoteNoteToLatex(attribute(node, "text") ?? "", settings);
    const number = attribute(node, "number");
    const marker = number === null ? "" : `[${number}]`;
    return `${protectFragile ? "\\protect" : ""}\\endnote${marker}{${note}}`;
  }
  if (node.type === "indexEntry") {
    const term = attribute(node, "term") ?? "";
    return term ? `\\index{${escapeLatex(term)}}` : "";
  }
  if (node.type === "crossReference") {
    const command = attribute(node, "command") ?? "ref";
    const name = /^(ref|eqref|cref|Cref|autoref)$/.test(command) ? command : "ref";
    const labels = (attribute(node, "label") ?? "")
      .split(",")
      .map((label) => latexReferenceTarget(label.trim()))
      .filter(Boolean);
    return labels.length
      ? `\\${name}{${labels.join(",")}}`
      : `\\ref{${latexReferenceTarget(attribute(node, "label") ?? "")}}`;
  }
  if (node.type === "dateField") {
    const format = dateFieldFormatOf(node);
    if (!format) return "\\today";
    return `{\\DTMsetstyle{${dateFieldStyleName(format)}}\\DTMnow}`;
  }
  if (node.type === "inlineImage") {
    return inlineImageToLatex(node, settings, true);
  }
  return inlineContent(node.content, settings, protectFragile, skipNotes);
}

// A picture border frames the graphic in \fbox. The width comes from the
// model's point value through the \fboxrule length token, and the colour from a
// design token defined once in the preamble, so no hex value ever reaches the
// body. The settings live in a group so neither the rule width nor the colour
// leaks to the caption or the next paragraph, \fboxsep is zeroed so the frame
// hugs the picture instead of leaving a 3pt gap, and a picture without a
// border emits no wrapper at all so its source stays byte-identical.
const PICTURE_BORDER_GROUP_SOURCE =
  /\{\\setlength\{\\fboxrule\}\{([^{}]+)\}\\setlength\{\\fboxsep\}\{0pt\}\\color\{([a-zA-Z0-9-]+)\}\\fbox\{\\includegraphics(?:\[[^\]]*\])?\{[^}]*\}\}\}/;
const PICTURE_BORDER_INLINE_SOURCE =
  /^\{\\setlength\{\\fboxrule\}\{([^{}]+)\}\\setlength\{\\fboxsep\}\{0pt\}\\color\{([a-zA-Z0-9-]+)\}\\fbox\{/;
const PLAIN_FBOX_GRAPHIC_SOURCE =
  /\\fbox\{\\includegraphics(?:\[[^\]]*\])?\{[^}]*\}\}/;

function pictureBorder(
  node: DocumentNode,
): { width: number; color: PictureBorderColorOption } | null {
  const width = pictureBorderWidthValue(node.attrs?.borderWidth);
  if (width === null) return null;
  return {
    width,
    color:
      pictureBorderColorOption(node.attrs?.borderColor) ??
      DEFAULT_PICTURE_BORDER_COLOR_OPTION,
  };
}

function pictureBorderColors(nodes: DocumentNode[] | undefined): PictureBorderColorOption[] {
  const options: PictureBorderColorOption[] = [];
  const seen = new Set<string>();
  const visit = (list: DocumentNode[] | undefined) => {
    for (const node of list ?? []) {
      if (node.type === "image" || node.type === "inlineImage") {
        const border = pictureBorder(node);
        if (border && !seen.has(border.color.key)) {
          seen.add(border.color.key);
          options.push(border.color);
        }
      }
      visit(node.content);
    }
  };
  visit(nodes);
  return options;
}

function pictureBorderToLatex(node: DocumentNode, graphic: string): string {
  const border = pictureBorder(node);
  if (!border) return graphic;
  return `{\\setlength{\\fboxrule}{${formatPtValue(border.width)}}\\setlength{\\fboxsep}{0pt}\\color{${border.color.key}}\\fbox{${graphic}}}`;
}

function pictureBorderAttrs(
  widthText: string,
  colorToken: string,
): Record<string, string | number> {
  const width = pictureBorderWidthValue(parsePtValue(widthText));
  if (width === null) {
    throw new Error(`Invalid LaTeX: unsupported picture border width "${widthText.trim()}".`);
  }
  const color = pictureBorderColorOption(colorToken);
  if (!color) {
    throw new Error(
      `Invalid LaTeX: picture border uses the colour token "${colorToken}", which the visual model cannot hold.`,
    );
  }
  return {
    borderWidth: width,
    ...(color.key === DEFAULT_PICTURE_BORDER_COLOR ? {} : { borderColor: color.key }),
  };
}

function pictureBorderFromSource(source: string): Record<string, string | number> {
  const wrapped = source.match(PICTURE_BORDER_GROUP_SOURCE);
  if (wrapped) return pictureBorderAttrs(wrapped[1], wrapped[2]);
  if (PLAIN_FBOX_GRAPHIC_SOURCE.test(source)) {
    return { borderWidth: DEFAULT_PICTURE_BORDER_WIDTH };
  }
  return {};
}

// Inline images have no caption and no float, so they also work inside a
// tabular cell where a figure environment would either break or escape it.
// A block image moved into a cell keeps the figure's own sizing (`inline` off).
function inlineImageToLatex(
  node: DocumentNode,
  settings: ProjectSettings,
  inline: boolean,
  columns = 0,
): string {
  const src = attribute(node, "path") ?? attribute(node, "src") ?? "";
  const alt = attribute(node, "alt") ?? "";
  const filename = imageSourcePath(src, alt);
  const sizing = imageOptions(node, settings, inline, columns) ?? (inline ? "height=1.5em" : null);
  const options = graphicsOptions(node, sizing);
  const graphic = options
    ? `\\includegraphics[${options}]{${escapeLatexLiteral(filename)}}`
    : `\\includegraphics{${escapeLatexLiteral(filename)}}`;
  const image = pictureBorderToLatex(node, graphic);
  // The alt text is a comment so it survives source round trips without
  // adding a caption or a paragraph break to the surrounding text.
  return alt ? `${image}% Sentence alt: ${metadataComment(alt)}\n` : image;
}

// A figure cannot float inside a tabular cell and \caption only works in a
// float, so a captioned picture in a cell becomes a minipage as wide as the
// graphic with a \captionof, which the caption package provides for exactly
// this case. Dropping the caption would leave it visible in the page and
// missing from the PDF with no warning.
function imageInCellToLatex(
  node: DocumentNode,
  settings: ProjectSettings,
  columns: number,
): string {
  const graphic = inlineImageToLatex(node, settings, false, columns);
  const caption = attribute(node, "caption") ?? "";
  if (!caption.trim()) return graphic;
  const options = imageOptions(node, settings, false, columns) ?? "";
  const width = options.match(/(?:^|,)width=([^,]+)/)?.[1] ?? "\\linewidth";
  // A captionof typesets where it is written, so the figure position setting
  // moves it across the graphic here the same way imageToLatex moves \caption.
  const captionLine = `\\captionof{figure}{${escapeLatex(caption)}}`;
  const captionAbove = (settings.figureCaptionPosition ?? "bottom") === "top";
  return [
    `\\begin{minipage}{${width}}`,
    "\\centering",
    captionAbove ? captionLine : "",
    graphic.trimEnd(),
    captionAbove ? "" : captionLine,
    "\\end{minipage}",
  ]
    .filter(Boolean)
    .join("\n");
}

type LatexColumnAlign = "l" | "c" | "r";
type LatexVerticalAlign = TableCellVerticalAlign;

function cellAlign(cell: DocumentNode): LatexColumnAlign {
  const align = attribute(cell, "align");
  return align === "center" ? "c" : align === "right" ? "r" : "l";
}

function cellVerticalAlign(cell: DocumentNode): LatexVerticalAlign {
  const value = attribute(cell, "verticalAlign");
  return value === "center" || value === "bottom" ? value : "top";
}

function tableHasVerticalAlignment(node: DocumentNode): boolean {
  return tableRows(node).some((row) =>
    row.some((cell) => cellVerticalAlign(cell) !== "top"),
  );
}

// The rules a table draws are a model choice, not a fixed frame: plain \hline
// lines (the default), booktabs' weighted rules, or none. Anything an imported
// source spells with a rule command is read back as one of these three.
function tableBorders(node: DocumentNode): TableBorders {
  const value = attribute(node, "borders");
  return value === "booktabs" || value === "none" ? value : "lines";
}

// LaTeX's own defaults for the two table spacing parameters the model holds.
// A table at either default writes no command, so its source stays byte for
// byte what it was before this setting existed.
const TABLE_DEFAULT_CELL_PADDING = 6;
const TABLE_DEFAULT_ROW_HEIGHT = 1;

// A tabular cell pads its content with \tabcolsep on both sides; the model
// keeps that padding per side in points. Absent or equal to the class default
// is no setting at all.
function tableCellPadding(node: DocumentNode): number | null {
  const value = node.attrs?.cellPadding;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
  const normalized = Number(value.toFixed(2));
  return normalized === TABLE_DEFAULT_CELL_PADDING ? null : normalized;
}

// \arraystretch multiplies the height and depth of every row; the model keeps
// the multiplier. Absent or 1 is LaTeX's default and writes no command.
function tableRowHeight(node: DocumentNode): number | null {
  const value = node.attrs?.rowHeight;
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  const normalized = Number(value.toFixed(2));
  if (!(normalized > 0)) return null;
  return normalized === TABLE_DEFAULT_ROW_HEIGHT ? null : normalized;
}

function formatTableSpacing(value: number): string {
  return String(Number(value.toFixed(2)));
}

// A table float centres its tabular by default, which is also the model's
// default; the two other choices are stored on the node. Left writes no
// command at all, so an unadorned float stays byte-identical.
const TABLE_DEFAULT_ALIGN: TableAlignment = "center";

function tableAlign(node: DocumentNode): TableAlignment {
  const value = attribute(node, "tableAlign");
  return value === "left" || value === "right" ? value : TABLE_DEFAULT_ALIGN;
}

// The alignment wrapper written at the top of the float. \centering is the
// centre alignment LaTeX tables have always carried; \raggedleft flushes the
// tabular to the right margin, and left needs no declaration because a float
// starts in paragraph mode with the normal left margin.
function tableAlignCommand(node: DocumentNode): string {
  const align = tableAlign(node);
  return align === "center" ? "\\centering" : align === "right" ? "\\raggedleft" : "";
}

// Read the alignment wrapper from the frame around the tabular. A hand-written
// source may spell it as the paragraph declaration or as the centre/flush
// environment; the first marker in the frame wins. No marker means the float's
// natural flush-left position.
function parseTableAlign(frame: string): TableAlignment {
  const marker = frame.match(
    /\\(centering|raggedleft|raggedright)(?![a-zA-Z])|\\begin\{(center|flushleft|flushright)\}/,
  );
  if (!marker) return "left";
  const token = marker[1] ?? marker[2];
  if (token === "centering" || token === "center") return "center";
  if (token === "raggedleft" || token === "flushright") return "right";
  return "left";
}

// LaTeX has no display-math environment that a tabular cell can hold: both
// \[...\] and equation fail there with "Missing $ inserted". A block equation
// in a cell is written as inline math in display style instead, and the
// \displaystyle prefix is what the importer turns back into a block.
function mathBlockInCellToLatex(node: DocumentNode): string {
  return `\\(\\displaystyle ${unicodeMathToLatex(normaliseMathBody(attribute(node, "latex") ?? ""))}\\)`;
}

// A span is a real table-cell attribute, not text: the cell covers several of
// the tabular's columns (\multicolumn) or rows (\multirow), so the export has
// to write the command back or the valid spanning cell would come back as
// escaped literal text.
function cellSpanValue(value: unknown): number {
  const span = typeof value === "number" ? value : typeof value === "string" ? Number(value) : 1;
  return Number.isFinite(span) && span > 1 ? Math.floor(span) : 1;
}

function tableCellSpan(cell: DocumentNode): number {
  return cellSpanValue(cell.attrs?.colspan);
}

function tableCellRowspan(cell: DocumentNode): number {
  return cellSpanValue(cell.attrs?.rowspan);
}

// A \multirow cell covers the same columns in the rows below, and the visual
// model leaves those cells out. LaTeX still reads one cell per column in every
// row, so lay each row back onto the tabular's columns: columns covered by a
// span above are stepped over, and the next real cell starts after them.
interface PlacedTableCell {
  cell: DocumentNode;
  column: number;
}

function placeTableCells(rows: DocumentNode[][]): PlacedTableCell[][] {
  const placements: PlacedTableCell[][] = [];
  const coveredUntilRow: number[] = [];
  rows.forEach((row, rowIndex) => {
    const placed: PlacedTableCell[] = [];
    let column = 0;
    for (const cell of row) {
      while ((coveredUntilRow[column] ?? -1) >= rowIndex) column += 1;
      placed.push({ cell, column });
      const span = tableCellSpan(cell);
      const rowspan = tableCellRowspan(cell);
      if (rowspan > 1) {
        for (let index = column; index < column + span; index += 1) {
          coveredUntilRow[index] = rowIndex + rowspan - 1;
        }
      }
      column += span;
    }
    placements.push(placed);
  });
  return placements;
}

function containsHardBreak(node: DocumentNode): boolean {
  return (node.content ?? []).some(
    (child) => child.type === "hardBreak" || containsHardBreak(child),
  );
}

// A tabular sets each cell in horizontal mode, where an itemize or enumerate
// stops with "Something's wrong--perhaps a missing \item". A one-column tabular
// nested in the cell is a box, so it is valid in an l, c or r column and sizes
// itself to its widest item instead of guessing the column's width. Each item
// gets its own row, and \tabularnewline ends that row so the outer table's `\\`
// row breaks stay unambiguous.
function listInCellToLatex(
  node: DocumentNode,
  settings: ProjectSettings,
  columns: number,
  align: LatexColumnAlign,
): string {
  const ordered = node.type === "orderedList";
  const bullet = bulletLabelText(listBulletStyle(node));
  const format = listNumberFormat(node);
  let number = orderedListStart(node) ?? 1;
  const items = (node.content ?? []).map((item) => {
    const body = (item.content ?? [])
      .map((child) => cellBlockToLatex(child, settings, columns, align))
      .filter(Boolean)
      .join("\\par ");
    const label = ordered ? `${orderedLabelText(number, format)}~` : `${bullet}~`;
    if (ordered) number += 1;
    return `${label}${body}`;
  });
  const marker = listCellMarker(node);
  const layout = listLayoutOptions(node);
  return [
    "\\begin{tabular}[t]{@{}l@{}}",
    ...(marker ? [marker] : []),
    ...(layout.length > 0 ? [`% Sentence list layout: ${layout.join(",")}`] : []),
    items.join("\\tabularnewline\n"),
    "\\end{tabular}",
  ].join("\n");
}

function cellBlockToLatex(
  child: DocumentNode,
  settings: ProjectSettings,
  columns: number,
  align: LatexColumnAlign,
): string {
  if (child.type === "image") return imageInCellToLatex(child, settings, columns);
  if (child.type === "mathBlock") return mathBlockInCellToLatex(child);
  if (child.type === "bulletList" || child.type === "orderedList") {
    return listInCellToLatex(child, settings, columns, align);
  }
  const inline = inlineContent([child], settings);
  return containsHardBreak(child) ? `\\shortstack[${align}]{${inline}}` : inline;
}

interface TableCellColumnContext {
  aligns: LatexColumnAlign[];
  verticals: LatexVerticalAlign[];
  shares: number[];
  count: number;
  widthsLocked: boolean;
}

// array's m/b column types need a width, unlike l/c/r. A table with preferred
// widths reuses its percentage shares; any other aligned table gives each
// column an equal share of the line. The two spellings differ so the importer
// can recover explicit percentages without inventing them for equal columns.
function columnWidthExpression(
  share: number,
  span: number,
  context: TableCellColumnContext,
): string {
  if (context.widthsLocked) {
    return `\\dimexpr${formatHsize(share)}\\linewidth-2\\tabcolsep\\relax`;
  }
  if (span === 1) {
    return `\\dimexpr\\linewidth/${context.count}-2\\tabcolsep\\relax`;
  }
  return `\\dimexpr${span}\\linewidth/${context.count}-2\\tabcolsep\\relax`;
}

function columnJustifyModifier(align: LatexColumnAlign): string {
  return align === "c" ? "\\centering" : align === "r" ? "\\raggedleft" : "\\raggedright";
}

function columnTypeSpec(
  align: LatexColumnAlign,
  vertical: LatexVerticalAlign,
  width: string,
): string {
  const letter = vertical === "center" ? "m" : vertical === "bottom" ? "b" : "p";
  return `>{${columnJustifyModifier(align)}\\arraybackslash}${letter}{${width}}`;
}

function widthForSpan(context: TableCellColumnContext, column: number, span: number): string {
  const share = context.shares
    .slice(column, column + span)
    .reduce((sum, value) => sum + value, 0);
  return columnWidthExpression(share, span, context);
}

function tableCellToLatex(
  cell: DocumentNode,
  column: number,
  context: TableCellColumnContext,
  settings: ProjectSettings,
): string {
  const children = cell.content ?? [];
  const align = cellAlign(cell);
  const vertical = cellVerticalAlign(cell);
  // `\\` ends the tabular row, so a Shift+Enter line break cannot be written
  // inside a cell that way. A \shortstack stacks the lines within the cell and
  // is valid in an l, c or r column, so the break stays where the page shows it.
  const body = children
    .map((child) => cellBlockToLatex(child, settings, context.count, align))
    .filter(Boolean)
    .join("\\par ");
  const span = tableCellSpan(cell);
  const rowspan = tableCellRowspan(cell);
  // \multirow's star width keeps the box as wide as the text, which is what a
  // visual merge means; a real width argument has no setting to come back to.
  // Its optional position letter carries the vertical alignment of a spanning
  // cell; an untouched cell keeps the package's own default without an option.
  const verticalAttr = attribute(cell, "verticalAlign");
  const vpos =
    verticalAttr === "center"
      ? "[c]"
      : verticalAttr === "bottom"
        ? "[b]"
        : verticalAttr === "top"
          ? "[t]"
          : "";
  const merged = rowspan > 1 ? `\\multirow${vpos}{${rowspan}}{*}{${body}}` : body;
  const columnAlign = context.aligns[column] ?? "l";
  const columnVertical = context.verticals[column] ?? "top";
  if (span === 1 && align === columnAlign && vertical === columnVertical) return merged;
  // Top cells in a top column keep the old plain letter form, so a centered or
  // right-aligned cell and its untouched neighbours stay byte-identical.
  if (!context.widthsLocked && vertical === "top" && columnVertical === "top") {
    return `\\multicolumn{${span}}{${align}}{${merged}}`;
  }
  const spec = columnTypeSpec(align, vertical, widthForSpan(context, column, span));
  return `\\multicolumn{${span}}{${spec}}{${merged}}`;
}

function tableRows(node: DocumentNode): DocumentNode[][] {
  return (node.content ?? [])
    .filter((row) => row.type === "tableRow")
    .map((row) => (row.content ?? []).filter((cell) => cell.type === "tableCell" || cell.type === "tableHeader"));
}

// Word's Cell Size group gives a table's columns a preferred width. A plain
// tabular has no width to put it in, so a width table becomes a tabularx: every
// column is an X column and its share of the text width is the \hsize
// multiplier in the column modifier. The model keeps integer percentages, which
// also survive a source round trip.
function tableColumnWidths(node: DocumentNode): number[] | null {
  const value = node.attrs?.columnWidths;
  if (!Array.isArray(value)) return null;
  const columnCount = Math.max(
    1,
    ...tableRows(node).map((row) => row.reduce((count, cell) => count + tableCellSpan(cell), 0)),
  );
  if (value.length !== columnCount) return null;
  const widths = value.map((entry) => (typeof entry === "number" ? entry : Number.NaN));
  if (widths.some((width) => !Number.isFinite(width) || width <= 0)) return null;
  const total = widths.reduce((sum, width) => sum + width, 0);
  return widths.map((width) => (width / total) * 100);
}

function formatHsize(value: number): string {
  return String(Number(value.toFixed(4)));
}

// tabularx divides the text width between the X columns, so a column's share is
// its percentage of that division: two 40/60 columns write 0.8 and 1.2, because
// each default share is half the text width. The alignment command keeps the
// cell alignment the tabular form would have written, and \arraybackslash keeps
// `\\` a row break inside the modifier.
function tabularxSpec(widths: number[], aligns: Array<LatexColumnAlign | undefined>): string {
  return widths
    .map((width, index) => {
      const align = aligns[index] ?? "l";
      const alignment =
        align === "c" ? "\\centering" : align === "r" ? "\\raggedleft" : "\\raggedright";
      return `>{\\hsize=${formatHsize((width / 100) * widths.length)}\\hsize${alignment}\\arraybackslash}X`;
    })
    .join("");
}

// longtable has no X columns, so a repeat-header table that also stores column
// widths writes p columns sized to the same shares of \linewidth. The
// alignment command keeps each column's alignment and \arraybackslash keeps
// `\\` a row break inside the modifier.
function longtableSpec(
  widths: number[] | null,
  aligns: Array<LatexColumnAlign | undefined>,
  verticals: Array<LatexVerticalAlign | undefined>,
): string {
  if (!widths) {
    if (!verticals.some((vertical) => (vertical ?? "top") !== "top")) {
      return aligns.map((align) => align ?? "l").join("");
    }
    return aligns
      .map((align, index) =>
        columnTypeSpec(
          align ?? "l",
          verticals[index] ?? "top",
          `\\dimexpr\\linewidth/${aligns.length}-2\\tabcolsep\\relax`,
        ),
      )
      .join("");
  }
  return widths
    .map((width, index) => {
      const align = aligns[index] ?? "l";
      const vertical = verticals[index] ?? "top";
      const alignment =
        align === "c" ? "\\centering" : align === "r" ? "\\raggedleft" : "\\raggedright";
      const letter = vertical === "center" ? "m" : vertical === "bottom" ? "b" : "p";
      return `>{${alignment}\\arraybackslash}${letter}{\\dimexpr ${formatHsize(width / 100)}\\linewidth-2\\tabcolsep\\relax}`;
    })
    .join("");
}

// A repeat-header table is a longtable, not a float: the header row sits in
// the firsthead and head sections so longtable prints it again after every
// page break, and \endfoot closes the footer section. The caption stays in
// the firsthead section for the top position and moves to lastfoot for the
// bottom position, where it prints after the last row like the float form.
function longtableToLatex(
  renderedRows: string[],
  headerRow: boolean,
  borders: TableBorders,
  columnAligns: Array<LatexColumnAlign | undefined>,
  columnVerticals: Array<LatexVerticalAlign | undefined>,
  widths: number[] | null,
  captionLines: string[],
  captionBelow: boolean,
  align: TableAlignment,
): string {
  const topRule = borders === "booktabs" ? "\\toprule" : borders === "lines" ? "\\hline" : "";
  const bottomRule = borders === "booktabs" ? "\\bottomrule" : borders === "lines" ? "\\hline" : "";
  const headerRowText = headerRow ? renderedRows[0] : "";
  const bodyRows = headerRow ? renderedRows.slice(1) : renderedRows;
  const headerLines = [
    topRule,
    headerRowText,
    borders === "booktabs" && headerRow && bodyRows.length > 0 ? "\\midrule" : "",
  ].filter(Boolean);
  const captionRow = captionLines.length > 0 ? `${captionLines.join(" ")} \\\\` : "";
  // longtable takes its alignment as the optional [l]/[r]/[c] argument before
  // the column spec; its default is centred, so the default writes nothing.
  const position = align === "left" ? "[l]" : align === "right" ? "[r]" : "";
  return [
    `\\begin{longtable}${position}{${longtableSpec(widths, columnAligns, columnVerticals)}}${headerRow ? "" : "% Sentence table header: none"}`,
    ...(captionBelow || !captionRow ? [] : [captionRow]),
    ...headerLines,
    "\\endfirsthead",
    ...headerLines,
    "\\endhead",
    "\\endfoot",
    ...(captionBelow && captionRow ? [captionRow] : []),
    "\\endlastfoot",
    ...bodyRows,
    bottomRule,
    "\\end{longtable}",
  ]
    .filter((line) => line !== "")
    .join("\n");
}

function tableToLatex(node: DocumentNode, settings: ProjectSettings): string {
  const rows = tableRows(node);
  const placedRows = placeTableCells(rows);
  const columnCount = Math.max(
    1,
    ...placedRows.map((placed) =>
      placed.reduce((count, { cell, column }) => Math.max(count, column + tableCellSpan(cell)), 0),
    ),
  );
  const columnAligns: Array<LatexColumnAlign | undefined> = [];
  // A spanning cell's alignment is row-local, so it cannot describe the whole
  // column. Take each column's alignment from the first cell that covers just
  // that column, which keeps a centered \multicolumn header from recentring the
  // body and adding a \multicolumn{1} to every cell below it.
  for (const row of placedRows) {
    for (const { cell, column } of row) {
      if (tableCellSpan(cell) === 1 && columnAligns[column] === undefined) {
        columnAligns[column] = cellAlign(cell);
      }
    }
  }
  for (let index = 0; index < columnCount; index += 1) columnAligns[index] ??= "l";
  // Vertical alignment is a column type in LaTeX, so like the horizontal
  // alignment it takes the first centered or bottom cell in each column. Cells
  // that ask for the other choice carry a per-cell \multicolumn override.
  const columnVerticals: LatexVerticalAlign[] = [];
  for (const row of placedRows) {
    for (const { cell, column } of row) {
      if (columnVerticals[column] !== undefined || tableCellSpan(cell) !== 1) continue;
      const vertical = cellVerticalAlign(cell);
      if (vertical !== "top") columnVerticals[column] = vertical;
    }
  }
  for (let index = 0; index < columnCount; index += 1) columnVerticals[index] ??= "top";
  // A header row changes the first row's cell type, which LaTeX itself cannot
  // express. Mark the header-less case so a source round trip keeps it off.
  const headerRow = rows[0]?.[0]?.type === "tableHeader";
  const borders = tableBorders(node);
  const shaded = tableHeaderShaded(node);
  const widths = tableColumnWidths(node);
  const verticalsUsed = tableHasVerticalAlignment(node);
  // A tabularx column is X-based and cannot take array's vertical alignment,
  // so a width table with aligned cells writes a plain tabular whose columns
  // carry the same percentage widths on p/m/b. Tables without vertical
  // alignment keep their tabularx form unchanged.
  const widthsLocked = widths !== null && verticalsUsed;
  const columnShares = widthsLocked
    ? widths.map((width) => width / 100)
    : Array.from({ length: columnCount }, () => 1 / columnCount);
  const columnContext: TableCellColumnContext = {
    aligns: columnAligns.map((align) => align ?? "l"),
    verticals: columnVerticals,
    shares: columnShares,
    count: columnCount,
    widthsLocked,
  };
  const columnSpec = Array.from({ length: columnCount }, (_, index) => {
    const align = columnContext.aligns[index];
    const vertical = columnVerticals[index];
    if (!widthsLocked && vertical === "top") return align;
    return columnTypeSpec(
      align,
      vertical,
      columnWidthExpression(columnShares[index], 1, columnContext),
    );
  }).join("");
  // \rowcolor belongs to the row it opens, so it goes before the first cell.
  // The model only shades the header row, which is always row 1.
  const renderedRows = placedRows.map((placed, rowIndex) => {
    let column = 0;
    const cells: string[] = [];
    for (const { cell, column: cellColumn } of placed) {
      // Columns a \multirow above covers keep their place in this row with an
      // empty cell, so the cells that follow stay under their own columns.
      while (column < cellColumn) {
        cells.push("");
        column += 1;
      }
      cells.push(tableCellToLatex(cell, cellColumn, columnContext, settings));
      column += tableCellSpan(cell);
    }
    return `${rowIndex === 0 && shaded ? `\\rowcolor{${TABLE_HEADER_SHADE}} ` : ""}${cells.join(" & ")} \\\\`;
  });
  // Booktabs weights its top and bottom rules heavier than the midrule, which
  // is the "rule weights visible" part of the table design. A header-only table
  // has nothing under the header to separate, so the midrule is left out.
  const rowLines: string[] = [];
  if (borders === "booktabs") rowLines.push("\\toprule");
  else if (borders === "lines") rowLines.push("\\hline");
  renderedRows.forEach((row, rowIndex) => {
    rowLines.push(row);
    if (borders === "booktabs" && headerRow && rowIndex === 0 && renderedRows.length > 1) {
      rowLines.push("\\midrule");
    }
  });
  if (borders === "booktabs") rowLines.push("\\bottomrule");
  else if (borders === "lines") rowLines.push("\\hline");
  const caption = attribute(node, "caption");
  // A hand-written \label is the target a \ref points at, so it has to follow
  // the caption out again or the reference is left dangling.
  const label = latexReferenceTarget(attribute(node, "label") ?? "");
  // multicols drops floats with "Floats and marginpars not allowed inside
  // multicols", so a two-column table is pinned where it sits with float's [H].
  const placement = settings.columns === "two" ? "H" : "htbp";
  // The caption package cannot move a caption, so the \caption sits after the
  // rows when the setting puts it below them. The label follows the caption so
  // it keeps pointing at the table's own number.
  // Word's caption "Label" is the printed word before the number ("Table",
  // "Figure", or a custom one); LaTeX's \label is an invisible cross-reference
  // anchor and must never be printed. A custom printed label is the caption
  // package's `name` option, scoped to this float so other floats keep the
  // class default.
  const printedLabel = (attribute(node, "captionLabel") ?? "").trim();
  const captionLines = [
    caption && printedLabel ? `\\captionsetup{name={${escapeLatex(printedLabel)}}}` : "",
    caption ? `\\caption{${escapeLatex(caption)}}` : "",
    label ? `\\label{${label}}` : "",
  ].filter(Boolean);
  const sourceNote = sourceNoteToLatex(attribute(node, "source") ?? "");
  const notesLines = tableNotesToLatex(tableNotes(node));
  const captionBelow = (settings.tableCaptionPosition ?? "top") === "bottom";
  // Both commands scope to the table float's group, so a custom padding or
  // row height never leaks into the next table or the surrounding text.
  const padding = tableCellPadding(node);
  const rowHeight = tableRowHeight(node);
  const align = tableAlign(node);
  if (tableRepeatsHeader(node)) {
    const longtable = longtableToLatex(
      renderedRows,
      headerRow,
      borders,
      columnAligns,
      columnVerticals,
      widths,
      captionLines,
      captionBelow,
      align,
    );
    // threeparttable's tabular hooks do not apply to longtable, so a
    // repeat-header table prints its notes after the longtable instead of
    // wrapping it; wrapping would also stop the header repeating per page.
    return notesLines.length > 0 ? `${longtable}\n${notesLines.join("\n")}` : longtable;
  }
  const tabularxWidths = widths !== null && !verticalsUsed ? widths : null;
  const tabularLines = [
    headerRow ? "" : "% Sentence table header: none",
    tabularxWidths
      ? `\\begin{tabularx}{\\textwidth}{${tabularxSpec(tabularxWidths, columnAligns)}}`
      : `\\begin{tabular}{${columnSpec}}`,
    ...rowLines,
    tabularxWidths ? "\\end{tabularx}" : "\\end{tabular}",
  ].filter(Boolean);
  return [
    `\\begin{table}[${placement}]`,
    tableAlignCommand(node),
    padding === null ? "" : `\\setlength{\\tabcolsep}{${formatTableSpacing(padding)}pt}`,
    rowHeight === null ? "" : `\\renewcommand{\\arraystretch}{${formatTableSpacing(rowHeight)}}`,
    ...(captionBelow ? [] : captionLines),
    ...(notesLines.length > 0
      ? ["\\begin{threeparttable}", ...tabularLines, ...notesLines, "\\end{threeparttable}"]
      : tabularLines),
    ...(captionBelow ? captionLines : []),
    ...(sourceNote ? [sourceNote] : []),
    "\\end{table}",
  ].filter(Boolean).join("\n");
}

// flushleft, center and flushright are list environments: each one adds
// \topsep above and below and zeroes \parindent, so a document that aligns a
// few paragraphs gains 12pt of extra air and loses its first-line indent,
// while the visual page keeps the normal paragraph rhythm. The group forms
// (\raggedright, \centering, \raggedleft) align without touching spacing.
function wrapAlignment(
  node: DocumentNode,
  body: string,
  settings: ProjectSettings,
  penalties = "",
): string {
  if (!body.trim()) return body;
  const align = attribute(node, "textAlign");
  const pad = penalties ? `\n${penalties}` : "";
  if (align === "center") return `{\\centering${pad}\n${body}\n\\par}`;
  if (align === "right") return `{\\raggedleft${pad}\n${body}\n\\par}`;
  if (align !== "left") return penalties ? `{${penalties}\n${body}\n\\par}` : body;
  // Align left means flush with the margin: \raggedright zeroes \parindent,
  // which is the indent the justified paragraphs of the same document carry.
  return `{\\raggedright${pad}\n${body}\n\\par}`;
}

// Word's Paragraph ▸ Line and Page Breaks. Widow/orphan control sets the two
// paragraph parameters that stop a single line being stranded at a page edge;
// a group ending in \par scopes them to this paragraph. Keep with next adds
// \needspace (room for the heading and the first lines of the following
// paragraph) and \nopagebreak[4] (no break after the block). Both are opt-in:
// an unset property emits nothing, so an ordinary document keeps its exact
// previous source.
const WIDOW_ORPHAN_PENALTIES = "\\widowpenalty=10000\\clubpenalty=10000";
const KEEP_WITH_NEXT_HEADING = "\\needspace{3\\baselineskip}";
const NO_PAGE_BREAK = "\\nopagebreak[4]";

function widowOrphanPenalties(node: DocumentNode): string {
  return node.attrs?.widowOrphanControl === true ? WIDOW_ORPHAN_PENALTIES : "";
}

// A heading's reserve is written on the same line so the heading, its
// penalties and its alignment group stay one LaTeX block; the trailing
// \nopagebreak is a block of its own, the way LaTeX applies it in vertical mode.
function withKeepWithNext(node: DocumentNode, latex: string): string {
  if (node.attrs?.keepWithNext !== true) return latex;
  const reserve = node.type === "heading" ? KEEP_WITH_NEXT_HEADING : "";
  return `${reserve}${latex}\n\n${NO_PAGE_BREAK}`;
}

const ENUM_COUNTERS = ["enumi", "enumii", "enumiii", "enumiv"];

// CSS numbers an <ol> from its start attribute, including 0 ("0. item"), so the
// export has to keep that value instead of falling back to the LaTeX default 1.
function orderedListStart(node: DocumentNode): number | null {
  const start = Number(node.attrs?.start ?? 1);
  return Number.isSafeInteger(start) && start !== 1 ? start : null;
}

// A drop cap is a paragraph property in the visual model but a command in the
// source: lettrine takes the first glyph and the rest of its word as its two
// arguments, and the rest of the paragraph follows as ordinary running text.
function dropCapToLatex(
  node: DocumentNode,
  settings: ProjectSettings,
): { prefix: string; body: string } | null {
  const lines = dropCapLineCount(node);
  if (lines === null) return null;
  const content = node.content ?? [];
  const first = content[0];
  if (first?.type !== "text" || !first.text) return null;
  // Leading spaces print as nothing at the start of a paragraph, so they do
  // not stop the first visible glyph from becoming the cap.
  const glyphs = first.text.match(/^\s*(\S)(\S*)([\s\S]*)$/u);
  if (!glyphs) return null;
  const [, glyph, word, tail] = glyphs;
  const marks = first.marks;
  const marked = (text: string) => (text ? applyMarks(text, marks) : "");
  // The word separator stays outside the mark's group: the inline parser eats
  // the whitespace that follows a style declaration such as \color{red}, so a
  // styled tail would otherwise lose the space and fuse with the next word.
  const separator = tail.match(/^\s*/u)?.[0] ?? "";
  return {
    prefix: `\\lettrine[lines=${lines}]{${marked(glyph)}}{${marked(word)}}`,
    body: `${escapeLatex(separator)}${marked(tail.slice(separator.length))}${inlineContent(content.slice(1), settings)}`,
  };
}

// enumitem spells a chosen marker as `label=`. A list with no choice carries
// no attribute and stays unlabelled, so an ordinary list keeps exactly the
// source it had before formatting existed; a list whose marker was chosen out
// loud keeps the option even when it is the class's default at level one,
// because at a nested level the default marker is a different glyph.
const BULLET_LABELS: Record<ListBulletStyle, string> = {
  disc: "$\\bullet$",
  circle: "$\\circ$",
  square: "$\\blacksquare$",
  dash: "--",
};

const NUMBER_LABELS: Record<Exclude<ListNumberFormat, "multilevel">, string> = {
  arabic: "\\arabic*.",
  "lower-alpha": "\\alph*.",
  "upper-alpha": "\\Alph*.",
  "lower-roman": "\\roman*.",
  "upper-roman": "\\Roman*.",
};

// Word's multilevel format prints 1, 1.1, 1.1.1: each level repeats the parent
// enumerate counters in front of its own number. The level is the 1-based
// nesting depth, so a two-level list's nested enumerate carries label=
// \arabic{enumi}.\arabic* and prints 1.1.
function multilevelLabel(level: number): string {
  const parents = ENUM_COUNTERS.slice(0, Math.max(0, level - 1)).map(
    (counter) => `\\arabic{${counter}}`,
  );
  return [...parents, "\\arabic*"].join(".");
}

// LaTeX's letter counters stop at z and its roman counters at 3999, printing
// "Counter too large" and no PDF. Word keeps counting, so a list beyond the
// limit gets a preamble safeguard that falls back to the number itself: the
// same visible label the in-cell form prints for those items.
type LimitedListNumberFormat = Exclude<ListNumberFormat, "arabic" | "multilevel">;

const COUNTER_LIMITS: Record<LimitedListNumberFormat, number> = {
  "lower-alpha": 26,
  "upper-alpha": 26,
  "lower-roman": 3999,
  "upper-roman": 3999,
};

const COUNTER_SAFEGUARDS: Record<
  LimitedListNumberFormat,
  { saved: string; command: string; limit: number }
> = {
  "lower-alpha": { saved: "\\sentence@alph", command: "@alph", limit: 26 },
  "upper-alpha": { saved: "\\sentence@Alph", command: "@Alph", limit: 26 },
  "lower-roman": { saved: "\\sentence@roman", command: "@roman", limit: 3999 },
  "upper-roman": { saved: "\\sentence@Roman", command: "@Roman", limit: 3999 },
};

function numberedListOverflows(node: DocumentNode): boolean {
  if (node.type !== "orderedList" || attribute(node, "numberFormat") === null) return false;
  const format = listNumberFormat(node);
  if (format === "arabic" || format === "multilevel") return false;
  const start = orderedListStart(node) ?? 1;
  return start + (node.content ?? []).length - 1 > COUNTER_LIMITS[format];
}

// Lists inside a table cell are exported as tabulars and print their labels as
// text, so only the list environments need the counter safeguard.
function counterSafeguards(nodes: DocumentNode[] | undefined, inTable = false): Set<LimitedListNumberFormat> {
  const formats = new Set<LimitedListNumberFormat>();
  const visit = (children: DocumentNode[] | undefined, insideTable: boolean) => {
    for (const node of children ?? []) {
      if (node.type === "table") {
        visit(node.content, true);
        continue;
      }
      if (!insideTable && numberedListOverflows(node)) {
        formats.add(listNumberFormat(node) as LimitedListNumberFormat);
      }
      visit(node.content, insideTable);
    }
  };
  visit(nodes, inTable);
  return formats;
}

function counterSafeguardPreamble(formats: Set<LimitedListNumberFormat>): string {
  if (formats.size === 0) return "";
  const lines = ["\\makeatletter"];
  for (const format of formats) {
    const { saved, command, limit } = COUNTER_SAFEGUARDS[format];
    lines.push(
      `\\let${saved}\\${command}`,
      `\\renewcommand{\\${command}}[1]{\\ifnum#1>${limit} \\number#1\\else${saved}{#1}\\fi}`,
    );
  }
  lines.push("\\makeatother");
  return `${lines.join("\n")}\n`;
}

function listBulletStyle(node: DocumentNode): ListBulletStyle {
  const value = attribute(node, "bullet");
  return value === "circle" || value === "square" || value === "dash" ? value : "disc";
}

function listNumberFormat(node: DocumentNode): ListNumberFormat {
  const value = attribute(node, "numberFormat");
  switch (value) {
    case "lower-alpha":
    case "upper-alpha":
    case "lower-roman":
    case "upper-roman":
    case "multilevel":
      return value;
    default:
      return "arabic";
  }
}

function listOptions(node: DocumentNode, label: string | null): string {
  const options = [
    ...(label === null ? [] : [`label=${label}`]),
    ...listLayoutOptions(node),
  ];
  return options.length > 0 ? `[${options.join(",")}]` : "";
}

function bulletListLabel(node: DocumentNode): string | null {
  return attribute(node, "bullet") === null ? null : BULLET_LABELS[listBulletStyle(node)];
}

function orderedListLabel(node: DocumentNode, enumDepth = 0): string | null {
  if (attribute(node, "numberFormat") === null) return null;
  const format = listNumberFormat(node);
  return format === "multilevel"
    ? multilevelLabel(enumDepth + 1)
    : NUMBER_LABELS[format];
}

// A list inside a table cell is exported as a tabular rather than a list
// environment, so its marker is printed as text. These helpers spell the same
// label= choice for that form.
function bulletLabelText(style: ListBulletStyle): string {
  return style === "disc" ? "\\textbullet" : BULLET_LABELS[style];
}

// The in-cell form prints a marker as text, so the label spelling alone cannot
// say which format was chosen (a single `i.` could be roman 1 or alpha 9). A
// comment names it for the importer, the way `% Sentence table header:` already
// carries a fact the tabular itself cannot state.
function listCellMarker(node: DocumentNode): string | null {
  if (node.type === "bulletList") {
    return attribute(node, "bullet") === null
      ? null
      : `% Sentence list bullet: ${listBulletStyle(node)}`;
  }
  return attribute(node, "numberFormat") === null
    ? null
    : `% Sentence list number: ${listNumberFormat(node)}`;
}

const ROMAN_DIGITS: Array<[number, string]> = [
  [1000, "m"],
  [900, "cm"],
  [500, "d"],
  [400, "cd"],
  [100, "c"],
  [90, "xc"],
  [50, "l"],
  [40, "xl"],
  [10, "x"],
  [9, "ix"],
  [5, "v"],
  [4, "iv"],
  [1, "i"],
];

// enumitem's \roman* is the same numeral sequence, so the in-cell form can
// print it by hand. A number the numeral system cannot express keeps its
// digits instead of failing the compile.
function romanLabel(value: number): string | null {
  if (!Number.isSafeInteger(value) || value < 1 || value > 3999) return null;
  let rest = value;
  let label = "";
  for (const [amount, digits] of ROMAN_DIGITS) {
    while (rest >= amount) {
      label += digits;
      rest -= amount;
    }
  }
  return label;
}

function alphaLabel(value: number): string | null {
  return Number.isSafeInteger(value) && value >= 1 && value <= 26
    ? String.fromCharCode(96 + value)
    : null;
}

function orderedLabelText(number: number, format: ListNumberFormat): string {
  let label: string | null = null;
  if (format === "lower-alpha") label = alphaLabel(number);
  else if (format === "upper-alpha") label = alphaLabel(number)?.toUpperCase() ?? null;
  else if (format === "lower-roman") label = romanLabel(number);
  else if (format === "upper-roman") label = romanLabel(number)?.toUpperCase() ?? null;
  return `${label ?? String(number)}.`;
}

// enumitem is only in the preamble when a list environment actually carries a
// label or a layout option, so an unformatted document compiles with the same
// package set as before. A list in a table cell prints its marker as text
// instead, so it does not pull the package in.
function containsListLabel(nodes: DocumentNode[] | undefined, inTable = false): boolean {
  return (nodes ?? []).some((node) => {
    if (node.type === "table") return containsListLabel(node.content, true);
    const labelled =
      (node.type === "bulletList" && attribute(node, "bullet") !== null) ||
      (node.type === "orderedList" && attribute(node, "numberFormat") !== null) ||
      hasListLayout(node);
    if (!inTable && labelled) return true;
    return containsListLabel(node.content, inTable);
  });
}

type SpecialIndentKind = "firstLine" | "hanging";

function nonNegativeNumber(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function formatCmValue(value: number): string {
  return `${Number(value.toFixed(4))}cm`;
}

function formatLineSpread(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  return Number.isInteger(rounded) ? `${rounded}.0` : String(rounded);
}

function parseCmValue(value: string): number | null {
  const match = value.trim().match(/^(\d+(?:\.\d+)?)\s*cm$/);
  if (!match) return null;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function formatPtValue(value: number): string {
  return `${Number(value.toFixed(6))}pt`;
}

function parsePtValue(value: string): number | null {
  const match = value.trim().match(/^(\d+(?:\.\d+)?|\.\d+)\s*pt$/);
  if (!match) return null;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

// The last top-level \setlength{\<register>}{<length>} in a preamble. A
// declaration inside a macro body belongs to the macro, so brace groups are
// walked past rather than matched, and the last declaration wins as in TeX.
function lastSetlengthArgument(preamble: string, register: string): string | null {
  let value: string | null = null;
  let depth = 0;
  for (let index = 0; index < preamble.length; index += 1) {
    const char = preamble[index];
    if (char === "\\") {
      if (
        depth === 0 &&
        preamble.startsWith("\\setlength", index) &&
        !/[a-zA-Z]/.test(preamble[index + 10] ?? "")
      ) {
        let cursor = index + 10;
        while (cursor < preamble.length && /\s/.test(preamble[cursor])) cursor += 1;
        if (preamble[cursor] === "{") {
          const registerClose = findMatchingBrace(preamble, cursor);
          if (registerClose > cursor) {
            const name = preamble.slice(cursor + 1, registerClose).trim();
            cursor = registerClose + 1;
            while (cursor < preamble.length && /\s/.test(preamble[cursor])) cursor += 1;
            if (name === `\\${register}` && preamble[cursor] === "{") {
              const argumentClose = findMatchingBrace(preamble, cursor);
              if (argumentClose > cursor) {
                value = preamble.slice(cursor + 1, argumentClose);
                index = argumentClose;
                continue;
              }
            }
          }
        }
      }
      if (/[a-zA-Z]/.test(preamble[index + 1] ?? "")) {
        let cursor = index + 1;
        while (cursor < preamble.length && /[a-zA-Z]/.test(preamble[cursor])) cursor += 1;
        index = cursor - 1;
      } else {
        index += 1;
      }
      continue;
    }
    if (char === "{") depth += 1;
    else if (char === "}") depth = Math.max(0, depth - 1);
  }
  return value;
}

interface ParagraphIndentation {
  left: number;
  right: number;
  special: SpecialIndentKind | null;
  by: number;
  lineSpacing: number | null;
}

function paragraphIndentation(node: DocumentNode): ParagraphIndentation {
  const left = nonNegativeNumber(node.attrs?.leftIndent);
  const right = nonNegativeNumber(node.attrs?.rightIndent);
  const special =
    node.attrs?.specialIndent === "firstLine" || node.attrs?.specialIndent === "hanging"
      ? node.attrs.specialIndent
      : null;
  const by = nonNegativeNumber(node.attrs?.specialIndentBy);
  const rawSpread = Number(node.attrs?.lineSpacing);
  const lineSpacing =
    Number.isFinite(rawSpread) && rawSpread > 0 && rawSpread !== 1 ? rawSpread : null;
  return { left, right, special, by, lineSpacing };
}

function paragraphAdjustwidth(node: DocumentNode): { left: number; right: number } | null {
  if (node.type !== "paragraph") return null;
  const { left, right } = paragraphIndentation(node);
  return left > 0 || right > 0 ? { left, right } : null;
}

function adjustwidthBlock(left: number, right: number, body: string): string {
  return `\\begin{adjustwidth}{${formatCmValue(left)}}{${formatCmValue(right)}}\n${body}\n\\end{adjustwidth}`;
}

function wrapParagraphTypography(node: DocumentNode, body: string): string {
  const { special, by, lineSpacing } = paragraphIndentation(node);
  if (!special && lineSpacing === null) return body;
  const declarations: string[] = [];
  if (lineSpacing !== null) {
    declarations.push(`\\linespread{${formatLineSpread(lineSpacing)}}\\selectfont`);
  }
  if (special === "firstLine") {
    declarations.push(`\\setlength{\\parindent}{${formatCmValue(by)}}`);
  } else if (special === "hanging") {
    declarations.push(
      `\\setlength{\\hangindent}{${formatCmValue(by)}}\\setlength{\\hangafter}{1}`,
    );
  }
  return `{${declarations.join("")}\n${body}\n\\par}`;
}

const TAB_DEFAULT_SPACING = 1.27;

// Split a paragraph's inline content into visual lines (hard breaks) and cells
// (tab characters). A tab that sits inside a marked run splits the text but
// keeps each half's marks, so the cells round-trip through inlineContent.
// Tab stops only affect layout through tab characters inside the text. A
// paragraph that carries stops but contains no tab must not become a tabbing
// environment: tabbing ignores \centering/\raggedleft and shifts the line to
// its first stop, so a centred equation would compile flush left.
function paragraphUsesTabs(node: DocumentNode): boolean {
  return (node.content ?? []).some(
    (child) => child.type === "text" && (child.text ?? "").includes("\t"),
  );
}

function paragraphTabLines(nodes: DocumentNode[] | undefined): DocumentNode[][][] {
  const lines: DocumentNode[][][] = [];
  let cells: DocumentNode[][] = [[]];
  const finishLine = () => {
    lines.push(cells);
    cells = [[]];
  };
  for (const node of nodes ?? []) {
    if (node.type === "hardBreak") {
      finishLine();
      continue;
    }
    if (node.type === "text") {
      const parts = (node.text ?? "").split("\t");
      parts.forEach((part, index) => {
        if (index > 0) cells.push([]);
        if (!part) return;
        cells[cells.length - 1].push({
          type: "text",
          text: part,
          ...(node.marks?.length ? { marks: node.marks } : {}),
        });
      });
      continue;
    }
    cells[cells.length - 1].push(node);
  }
  finishLine();
  return lines;
}

// One tabbing line. Each interval between consecutive stops is an \hbox of the
// exact stop distance, which is what lets \dotfill or \hspace{\fill} take the
// remaining space and still land a right-aligned cell on its stop. The \>
// commands advance through the stops defined by the template line.
function tabbingLineToLatex(
  cells: DocumentNode[][],
  stops: TabStop[],
  settings: ProjectSettings,
  firstCellOverride: string | null = null,
): string {
  const rendered = cells.map((cell, index) =>
    index === 0 && firstCellOverride !== null
      ? firstCellOverride
      : inlineContent(cell, settings),
  );
  const totalTabs = rendered.length - 1;
  const used = Math.min(totalTabs, stops.length);
  if (used === 0) return rendered.join("");

  const pieces: string[] = [];
  let previousPosition = 0;
  for (let index = 1; index <= used; index += 1) {
    const stop = stops[index - 1];
    const width = stop.position - previousPosition;
    previousPosition = stop.position;
    const previousStop = index > 1 ? stops[index - 2] : null;
    const left =
      index === 1
        ? rendered[0]
        : previousStop?.alignment === "left"
          ? rendered[index - 1]
          : "";
    const separator = stop.leader === "dot" ? "\\dotfill " : "\\hspace{\\fill}";
    const cell = rendered[index];
    const right =
      stop.alignment === "right"
        ? cell
        : stop.alignment === "center"
          ? `\\makebox[0pt][c]{${cell}}`
          : "";
    pieces.push(`\\hbox to ${formatCmValue(width)}{${left}${separator}${right}}`);
    pieces.push("\\>");
  }

  let trailing = "";
  if (stops[used - 1].alignment === "left") trailing += rendered[used];
  // Tabs past the last configured stop advance by the default spacing instead
  // of adding a \= stop the paragraph did not configure.
  for (let index = used + 1; index <= totalTabs; index += 1) {
    trailing += `\\hspace{${formatCmValue(TAB_DEFAULT_SPACING)}}${rendered[index]}`;
  }
  const line = pieces.join(" ");
  return trailing ? `${line} ${trailing}` : line;
}

function tabbingEnvironmentToLatex(
  node: DocumentNode,
  stops: TabStop[],
  settings: ProjectSettings,
): string {
  const gaps = stops.map((stop, index) =>
    stop.position - (index === 0 ? 0 : stops[index - 1].position),
  );
  const template = `${gaps.map((gap) => `\\hspace{${formatCmValue(gap)}}\\=`).join("")}\\kill`;
  const marker = `% Sentence tab stops: ${stops
    .map((stop) => `${stop.alignment} ${stop.leader}`)
    .join("; ")}`;
  const tabLines = paragraphTabLines(node.content);
  let firstCellOverride: string | null = null;
  if (dropCapLineCount(node) !== null && tabLines[0]) {
    // The drop cap belongs to the paragraph's first glyph, so only the first
    // cell of the first line carries \lettrine; the rest of the cells stay
    // ordinary tabbing content.
    const firstCell = { ...node, content: tabLines[0][0] };
    const dropCap = dropCapToLatex(firstCell, settings);
    if (dropCap) firstCellOverride = `${dropCap.prefix}${dropCap.body}`;
  }
  const lines = tabLines.map((cells, lineIndex) =>
    tabbingLineToLatex(cells, stops, settings, lineIndex === 0 ? firstCellOverride : null),
  );
  const body = lines
    .map((line, index) => (index < lines.length - 1 ? `${line} \\\\` : line))
    .join("\n");
  return ["\\begin{tabbing}", template, marker, body, "\\end{tabbing}"].join("\n");
}

function paragraphBodyToLatex(node: DocumentNode, settings: ProjectSettings): string {
  // A Caption paragraph is a non-floating caption: \captionof prints the
  // figure number and text without turning the paragraph into a float.
  const caption = attribute(node, "style") === "caption";
  // An empty paragraph is a pressed Enter. TeX drops blank lines, so the
  // visual page would be the only place the gap existed; one baselineskip
  // of space makes the PDF show it too. An empty caption keeps its style:
  // an empty \captionof still prints the figure number. A boxed empty
  // paragraph is a shaded line the user drew, so it keeps one strutted
  // line inside the box instead of collapsing to the same gap.
  const box = paragraphBoxTokens(node);
  const tabStops = paragraphTabStops(node);
  const usesTabs = tabStops.length > 0 && paragraphUsesTabs(node);
  if (isBlankParagraph(node) && !caption && !usesTabs) {
    return box
      ? `\\begin{sentencebox}{${box.fill}}{${box.frame}}\n\\mbox{\\strut}\n\\end{sentencebox}`
      : "\\vspace{\\baselineskip}";
  }
  const dropCap = dropCapToLatex(node, settings);
  let text: string;
  if (usesTabs) {
    const tabbing = tabbingEnvironmentToLatex(node, tabStops, settings);
    // A caption's argument cannot hold a tabbing environment directly, so the
    // caption keeps its style and wraps the tabbing in a full-width parbox.
    text = caption
      ? `${STYLE_LATEX.caption}{\\parbox{\\linewidth}{${tabbing}}}`
      : tabbing;
  } else {
    text = dropCap
      ? `${dropCap.prefix}${dropCap.body}`
      : caption
        ? `${STYLE_LATEX.caption}{${inlineContent(node.content, settings)}}`
        : inlineContent(node.content, settings);
  }
  const styled = wrapParagraphTypography(node, text);
  const aligned = wrapAlignment(node, styled, settings, widowOrphanPenalties(node));
  const body = box
    ? `\\begin{sentencebox}{${box.fill}}{${box.frame}}\n${aligned}\n\\end{sentencebox}`
    : aligned;
  // The \nopagebreak follows the paragraph itself, so Space after stays
  // after the penalty: a break is forbidden between the two paragraphs,
  // and the importer still reads the trailing \vspace as this paragraph's.
  return withKeepWithNext(node, body);
}

function paragraphToLatex(node: DocumentNode, settings: ProjectSettings): string {
  // Word-style per-paragraph spacing: \vspace* blocks between paragraphs.
  const before = Number(node.attrs?.spaceBefore) || 0;
  const after = Number(node.attrs?.spaceAfter) || 0;
  const out: string[] = [];
  if (before > 0) out.push(`\\vspace*{${before.toFixed(1)}pt}`, "");
  out.push(paragraphBodyToLatex(node, settings));
  if (after > 0) out.push("", `\\vspace*{${after.toFixed(1)}pt}`);
  return out.join("\n");
}

// Spacing before the first and after the last paragraph in an adjustwidth run
// sits outside the environment, where it stays vertical glue as usual; spacing
// between paragraphs inside the run stays between them.
function adjustwidthRunToLatex(paragraphs: DocumentNode[], settings: ProjectSettings): string {
  const first = paragraphs[0];
  const last = paragraphs[paragraphs.length - 1];
  const inner = paragraphs
    .map((paragraph, index) => {
      const before = Number(paragraph.attrs?.spaceBefore) || 0;
      const after = Number(paragraph.attrs?.spaceAfter) || 0;
      const parts: string[] = [];
      if (index > 0 && before > 0) parts.push(`\\vspace*{${before.toFixed(1)}pt}`, "");
      parts.push(paragraphBodyToLatex(paragraph, settings));
      if (index < paragraphs.length - 1 && after > 0) {
        parts.push("", `\\vspace*{${after.toFixed(1)}pt}`);
      }
      return parts.join("\n");
    })
    .join("\n\n");
  const left = paragraphIndentation(first).left;
  const right = paragraphIndentation(first).right;
  const out: string[] = [];
  const before = Number(first.attrs?.spaceBefore) || 0;
  const after = Number(last.attrs?.spaceAfter) || 0;
  if (before > 0) out.push(`\\vspace*{${before.toFixed(1)}pt}`, "");
  out.push(adjustwidthBlock(left, right, inner));
  if (after > 0) out.push("", `\\vspace*{${after.toFixed(1)}pt}`);
  return out.join("\n");
}

function nodesContainAdjustwidth(nodes: DocumentNode[] | undefined): boolean {
  return (nodes ?? []).some((node) => {
    if (node.type === "table") return false;
    if (node.type === "paragraph") {
      const { left, right } = paragraphIndentation(node);
      return left > 0 || right > 0;
    }
    return nodesContainAdjustwidth(node.content);
  });
}

// `nested` marks a block inside a list, a quote or another container: a figure
// there cannot become a wrapfigure, so the plain float is written instead.
function blockToLatex(
  node: DocumentNode,
  settings: ProjectSettings,
  enumDepth = 0,
  nested = false,
): string {
  switch (node.type) {
    case "rawLatex":
      // Kept verbatim: this is LaTeX Sentence does not model, printed as-is.
      return verbatimText(node.content);
    case "paragraph": {
      const rendered = paragraphToLatex(node, settings);
      const adjust = paragraphAdjustwidth(node);
      return adjust ? adjustwidthBlock(adjust.left, adjust.right, rendered) : rendered;
    }
    case "heading": {
      const level = Number(node.attrs?.level ?? 1);
      // Levels outside 1-3 clamp to the nearest style the gallery offers.
      const styleKey: ParagraphStyleKey =
        level <= 1 ? "heading-1" : level === 2 ? "heading-2" : "heading-3";
      const command = STYLE_LATEX[styleKey].slice(1);
      // A starred command is the user's unnumbered heading: keep the star or a
      // round trip would silently number a section they deliberately left out.
      const star = node.attrs?.unnumbered === true ? "*" : "";
      const label = latexReferenceTarget(attribute(node, "label") ?? "");
      const short = attribute(node, "shortTitle");
      // A footnote or endnote in the title also runs while LaTeX writes the
      // entry to the .toc, which prints the note a second time and leaves its
      // marker in the contents. An implicit short title keeps the note out of
      // that moving argument; the heading itself still holds the marker and
      // the note.
      const contentsTitle =
        short === null &&
        (nodesContainFootnote(node.content) || nodesContainEndnote(node.content))
          ? inlineContent(node.content, settings, true, true)
          : short;
      return withKeepWithNext(
        node,
        wrapAlignment(
          node,
          `\\${command}${star}${contentsTitle === null ? "" : `[${contentsTitle}]`}{${inlineContent(node.content, settings, true)}}${label ? `\\label{${label}}` : ""}`,
          settings,
          widowOrphanPenalties(node),
        ),
      );
    }
    case "bulletList":
      return [
        `\\begin{itemize}${listOptions(node, bulletListLabel(node))}`,
        ...(node.content ?? []).map((item) => listItemToLatex(item, settings, enumDepth)),
        "\\end{itemize}",
      ].join("\n");
    case "orderedList": {
      const start = orderedListStart(node);
      // enumitem's [resume] continues the counter where the previous
      // enumerate stopped instead of resetting it, so a list that an
      // intervening paragraph separates from its predecessor keeps counting.
      // The two spellings disagree, and an explicit start would override the
      // continuation in the PDF, so a resumed list never writes one.
      const resumed = node.attrs?.resume === true;
      // enumitem takes every option in one bracket, so a list that both
      // continues a previous one and chose a marker spells both. start= is
      // only written when it differs from LaTeX's default 1; a plain list
      // keeps the exact source it always had.
      const label = orderedListLabel(node, enumDepth);
      const options = [
        ...(resumed ? ["resume"] : []),
        ...(resumed || start === null ? [] : [`start=${start}`]),
        ...(label === null ? [] : [`label=${label}`]),
        ...listLayoutOptions(node),
      ].join(",");
      return [
        `\\begin{enumerate}${options ? `[${options}]` : ""}`,
        ...(node.content ?? []).map((item) => listItemToLatex(item, settings, enumDepth + 1)),
        "\\end{enumerate}",
      ].join("\n");
    }
    case "blockquote": {
      const open = STYLE_LATEX.quote;
      const close = open.replace("\\begin", "\\end");
      const children = node.content ?? [];
      const body = children
        .map((child, index) => {
          const previous = children[index - 1];
          // Two paragraphs in a quote are two paragraphs in the PDF: a single
          // newline is just a space to LaTeX, so the blank line that ends a
          // paragraph is needed or the second joins the first.
          const separator =
            index === 0
              ? ""
              : previous?.type === "paragraph" && child.type === "paragraph"
                ? "\n\n"
                : "\n";
          return `${separator}${blockToLatex(child, settings, enumDepth, true)}`;
        })
        .join("");
      return [open, body, close].join("\n");
    }
    case "codeBlock": {
      const text = verbatimText(node.content);
      if (text.includes("\\end{verbatim}")) {
        // fancyvrb's capitalized Verbatim only ends on \end{Verbatim}.
        return `\\begin{Verbatim}\n${text}\n\\end{Verbatim}`;
      }
      return `\\begin{verbatim}\n${text}\n\\end{verbatim}`;
    }
    case "horizontalRule":
      return "\\noindent\\rule{\\linewidth}{0.4pt}";
    case "includeFile": {
      // One \input per include node. An unsafe path never reaches the source,
      // even if a hand-edited project file carries one.
      const path = normalizeIncludePath(attribute(node, "path") ?? "");
      return path ? `\\input{${path}}` : "";
    }
    case "image":
      return imageToLatex(node, settings, nested);
    case "table":
      return tableToLatex(node, settings);
    case "mathBlock": {
      const mathEnvironment = attribute(node, "environment");
      const body = unicodeMathToLatex(normaliseMathBody(attribute(node, "latex") ?? ""));
      const environment = mathEnvironment
        ? mathEnvironment
        : node.attrs?.numbered === true
          ? "equation"
          : "equation*";
      // alignat takes a mandatory column count. It travels at the start of the
      // body so the preview can wrap the body with it, and is written on the
      // \begin line, where amsmath expects it rather than as a stray group.
      const argument = environment.startsWith("alignat") ? body.match(/^\{[^{}]*\}/)?.[0] ?? "" : "";
      const rows = argument ? body.slice(argument.length).trim() : body;
      // An empty body has to stay on the same line as the environment: the
      // newlines around a non-empty body would otherwise leave a blank line,
      // which ends the paragraph and makes the environment uncompilable.
      const label = latexReferenceTarget(attribute(node, "label") ?? "");
      // A document imported before labels were stored on the node may still
      // carry the \label inside the body; drop it so the target is written
      // once instead of multiplying the label.
      const labelledRows = label
        ? rows.replace(/\\label\s*\{[^{}]*\}/g, "").replace(/[ \t]+\n/g, "\n").trim()
        : rows;
      const tagged = label
        ? `${labelledRows}${labelledRows ? "\n" : ""}\\label{${label}}`
        : labelledRows;
      // Display math ignores paragraph raggedness, so a flush-left or
      // flush-right equation needs amsmath's flalign: its && pairs leave the
      // outer column empty and pin the row to that margin. An explicit
      // environment keeps its own layout wrapped as before, and centre (or
      // unset) is already LaTeX's default.
      const align = attribute(node, "textAlign");
      if (!mathEnvironment && (align === "left" || align === "right")) {
        const alignedEnvironment = node.attrs?.numbered === true ? "flalign" : "flalign*";
        const alignedRows =
          labelledRows === ""
            ? ""
            : align === "left"
              ? `${labelledRows} &&`
              : `&& ${labelledRows}`;
        const alignedTagged = [alignedRows, label ? `\\label{${label}}` : ""]
          .filter(Boolean)
          .join("\n");
        return alignedTagged
          ? `\\begin{${alignedEnvironment}}\n${alignedTagged}\n\\end{${alignedEnvironment}}`
          : `\\begin{${alignedEnvironment}}\\end{${alignedEnvironment}}`;
      }
      const content = tagged
        ? `\\begin{${environment}}${argument}\n${tagged}\n\\end{${environment}}`
        : `\\begin{${environment}}${argument}\\end{${environment}}`;
      return wrapAlignment(node, content, settings);
    }
    case "pageBreak":
    case "columnBreak":
    case "continuousBreak":
      return breakCommand(node) ?? "\\newpage";
    case "toc":
      return "\\tableofcontents";
    case "listOfFigures":
      return "\\listoffigures";
    case "listOfTables":
      return "\\listoftables";
    case "sectionBreak":
      // A boundary needs the section list to know the new geometry, so
      // documentToLatex emits it; a nested break has no section of its own.
      return "";
    case "text":
      return applyMarks(node.text ?? "", node.marks);
    default:
      return (node.content ?? [])
        .map((child) => blockToLatex(child, settings, enumDepth, nested))
        .filter(Boolean)
        .join("\n\n");
  }
}

function listItemToLatex(node: DocumentNode, settings: ProjectSettings, enumDepth: number): string {
  const blocks = (node.content ?? [])
    .map((child) => ({ type: child.type, latex: blockToLatex(child, settings, enumDepth, true) }))
    .filter((block) => block.latex);
  // Two paragraphs in one item are two paragraphs in the PDF. A single newline
  // is just a space to LaTeX, so the blank line that ends a paragraph is needed
  // or the second paragraph joins the first one.
  const content = blocks
    .map((block, index) => {
      const previous = blocks[index - 1];
      const sameParagraphs = previous?.type === "paragraph" && block.type === "paragraph";
      const separator = index === 0 ? "" : sameParagraphs ? "\n\n" : "\n";
      return `${separator}${block.latex}`;
    })
    .join("");
  // LaTeX reads a bracket right after \item as the optional label that replaces
  // the bullet or number, so `[draft] note` would silently lose its brackets.
  // A group in front of the bracket keeps it as printed text.
  return `\\item ${content.replace(/^([ \t]*)\[/, "$1{[}")}`;
}

function naturalImageSize(node: DocumentNode): { width: number; height: number } | null {
  const width = Number(node.attrs?.naturalWidth ?? 0);
  const height = Number(node.attrs?.naturalHeight ?? 0);
  return width > 0 && height > 0 ? { width, height } : null;
}

// A picture's crop rectangle, in big points, which is the unit
// \includegraphics trim measures the picture in. It is stored as offsets
// rather than fractions so a source round trip keeps the exact rectangle even
// when the picture's pixel size is not written into the LaTeX.
interface ImageCrop {
  left: number;
  bottom: number;
  right: number;
  top: number;
}

function cropOffset(node: DocumentNode, key: string): number {
  const value = node.attrs?.[key];
  const offset =
    typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(offset) && offset > 0 ? offset : 0;
}

function imageCrop(node: DocumentNode): ImageCrop | null {
  const crop: ImageCrop = {
    left: cropOffset(node, "cropLeft"),
    bottom: cropOffset(node, "cropBottom"),
    right: cropOffset(node, "cropRight"),
    top: cropOffset(node, "cropTop"),
  };
  if (crop.left === 0 && crop.bottom === 0 && crop.right === 0 && crop.top === 0) return null;
  // A rectangle that leaves no picture is not a crop the PDF can show; the
  // toolbar never writes one, but a hand-edited model can.
  const size = naturalImageSize(node);
  if (size && (crop.left + crop.right >= size.width || crop.top + crop.bottom >= size.height)) {
    return null;
  }
  return crop;
}

// trim takes left bottom right top, each a plain number of big points, and
// clip hides the trimmed bands instead of only shifting the bounding box.
function imageTrimOption(crop: ImageCrop | null): string | null {
  if (!crop) return null;
  const offsets = [crop.left, crop.bottom, crop.right, crop.top]
    .map((offset) => String(Number(offset.toFixed(2))))
    .join(" ");
  return `trim=${offsets},clip`;
}

// The part of the picture the crop leaves visible. Width options scale the
// trimmed box, so using this size keeps the editor's scale: a crop removes
// area from the page instead of zooming the rest of the picture.
function croppedImageSize(
  size: { width: number; height: number },
  crop: ImageCrop | null,
): { width: number; height: number } {
  if (!crop) return size;
  return {
    width: size.width - crop.left - crop.right,
    height: size.height - crop.top - crop.bottom,
  };
}

// The editor draws images at their own size, caps a figure at the text block and
// an inline image at 1.5em (styles.css). A graphic that already fits is written
// in `bp`, which is this app's CSS pixel at 96 dpi, so the PDF prints it at the
// size the page shows. A graphic that does not fit is pinned to the matching
// LaTeX length instead, which also keeps a figure from growing past the page.
const BP_PER_CSS_PX = 0.75;

// A two-column layout splits the text block into two columns with \columnsep
// between them (10pt by default), so a graphic that fits the single-column
// text block can still be wider than the column it is printed in and run
// across both.
function columnSepCssPx(settings: ProjectSettings): number {
  const value = Number(settings.columnGap);
  const points = Number.isFinite(value) && value >= 0 ? value : 10;
  return (points * 96) / 72;
}

// A table column pads its content with \tabcolsep on both sides, and every
// column of the tabular contributes that padding. A graphic pinned to the text
// block inside a cell has to give that padding back, or the table runs exactly
// that far past the margin in the compiled PDF.
function cellImageWidth(columns: number): string {
  return `\\dimexpr\\linewidth-${2 * columns}\\tabcolsep\\relax`;
}

// A width the user picked, as a fraction of the text block. The model stores a
// number, but an HTML paste and a hand-written source can carry the same value
// as a string, so both are accepted; anything outside (0, 1] is not a fraction
// the exporter wrote and falls back to the picture's own size.
function figureWidthFraction(node: DocumentNode): number | null {
  const value = node.attrs?.widthFraction;
  const fraction =
    typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(fraction) && fraction > 0 && fraction <= 1 ? fraction : null;
}

// A picture's rotation in degrees, as graphicx's angle=. Any angle folds into
// one orientation in (0, 360); zero and a full turn are the upright picture and
// become null so the exporter writes no angle at all. The model stores a
// number, but a hand-written source and an HTML reload can hand over a string.
export function pictureRotation(value: unknown): number | null {
  const degrees =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : NaN;
  if (!Number.isFinite(degrees)) return null;
  const folded = Math.round((((degrees % 360) + 360) % 360) * 1000) / 1000;
  return folded === 0 || folded === 360 ? null : folded;
}

function imageOptions(
  node: DocumentNode,
  settings: ProjectSettings,
  inline: boolean,
  columns = 0,
  widthLimit?: number,
): string | null {
  const crop = imageCrop(node);
  const trim = imageTrimOption(crop);
  const withTrim = (width: string | null): string | null =>
    trim ? (width ? `${trim},${width}` : trim) : width;
  const fraction = inline ? null : figureWidthFraction(node);
  if (fraction !== null) {
    // A chosen width is the width of the picture the user sees, so the trimmed
    // box fills it; graphicx keeps the cropped content's proportions.
    return withTrim(fraction >= 1 ? "width=\\textwidth" : `width=${fraction}\\textwidth`);
  }
  const size = naturalImageSize(node);
  if (!size) return withTrim(inline ? "height=1.5em" : null);
  const geometry = pageGeometry(settings);
  const textWidth = geometry.width - 2 * geometry.margin;
  // An image sits in the text block, and in a two-column document that block is
  // one of the columns, not the whole page. A wrapped figure is narrower still:
  // its box is the chosen fraction of the text block.
  const maxWidth =
    widthLimit ??
    (settings.columns === "two"
      ? (textWidth - columnSepCssPx(settings)) / 2
      : textWidth);
  const maxHeight = inline ? 1.5 * geometry.fontSize : geometry.contentHeight;
  // Cropping can make an oversized picture fit, and the width follows the
  // visible picture so trimming removes area without changing the scale.
  const visible = croppedImageSize(size, crop);
  if (visible.width <= maxWidth && visible.height <= maxHeight) {
    return withTrim(`width=${(visible.width * BP_PER_CSS_PX).toFixed(2)}bp`);
  }
  const width = columns > 0 ? cellImageWidth(columns) : "\\linewidth";
  return withTrim(
    inline
      ? `width=${width},height=1.5em,keepaspectratio`
      : `width=${width},height=\\textheight,keepaspectratio`,
  );
}

// graphicx rotates a picture about its own origin with angle=; the default
// origin is kept as the anchor. An upright picture writes no angle option, so
// the source stays byte-identical to what it was before rotation existed.
function graphicsOptions(node: DocumentNode, options: string | null): string | null {
  const rotation = pictureRotation(node.attrs?.rotation);
  if (rotation === null) return options;
  const angle = `angle=${rotation}`;
  return options ? `${options},${angle}` : angle;
}

function imageToLatex(
  node: DocumentNode,
  settings: ProjectSettings,
  nested = false,
): string {
  const src = attribute(node, "path") ?? attribute(node, "src") ?? "";
  const alt = attribute(node, "alt") ?? "";
  // Only an explicit caption becomes \caption. Alt text names the image but is
  // not a caption the user ever wrote, so it must not reach the PDF.
  const caption = attribute(node, "caption") ?? "";
  const filename = imageSourcePath(src, alt);
  // A wrapped figure is a wrapfigure float, caption and all. multicols drops
  // floats and wrapfig cannot break a list, a quote or a table cell, so the
  // wrap is only honoured for a top-level figure in one column; elsewhere the
  // exporter keeps the plain figure it already writes.
  const wrap = !nested && settings.columns === "one" ? wrapSide(node) : null;
  if (wrap) {
    const fraction = wrapWidthFraction(node);
    const geometry = pageGeometry(settings);
    const textWidth = geometry.width - 2 * geometry.margin;
    // wrapfig sets \linewidth to the wrap box, so an image too wide for it is
    // pinned to \linewidth there instead of running over the text beside it.
    const options = graphicsOptions(
      node,
      imageOptions(node, settings, false, 0, textWidth * fraction),
    );
    const graphic = options
      ? `\\includegraphics[${options}]{${escapeLatexLiteral(filename)}}`
      : `\\includegraphics{${escapeLatexLiteral(filename)}}`;
    const graphics = pictureBorderToLatex(node, graphic);
    return [
      `\\begin{wrapfigure}{${wrap === "left" ? "l" : "r"}}{${fraction}\\textwidth}`,
      "\\centering",
      alt ? `${graphics}% Sentence alt: ${metadataComment(alt)}` : graphics,
      caption ? `\\caption{${escapeLatex(caption)}}` : "",
      "\\end{wrapfigure}",
    ]
      .filter(Boolean)
      .join("\n");
  }
  const options = graphicsOptions(node, imageOptions(node, settings, false));
  const graphic = options
    ? `\\includegraphics[${options}]{${escapeLatexLiteral(filename)}}`
    : `\\includegraphics{${escapeLatexLiteral(filename)}}`;
  const graphics = pictureBorderToLatex(node, graphic);
  // A figure's \label makes it a \ref target, so it follows the caption that
  // numbers the float. An uncaptioned figure has no number of its own, and the
  // label resolves to the enclosing section just as it would in a hand-written
  // source; dropping it instead would lose the target on a source round trip.
  const label = latexReferenceTarget(attribute(node, "label") ?? "");
  // The alt text rides along as a comment, as it does for an inline image, so a
  // source round trip does not lose it: a figure has no other place for it.
  // A starred figure spans both columns; keep it that way.
  const env = attribute(node, "env") === "figure*" ? "figure*" : "figure";
  // multicols drops floats, so a two-column document pins its figures in place
  // with float's [H]. One column floats the figure unless the user chose "in
  // line with text", which asks for the same pinned placement.
  const placement =
    env === "figure" &&
    (settings.columns === "two" || attribute(node, "placement") === "inline")
      ? "H"
      : "htbp";
  // The caption package's position option does not move the caption, so a
  // caption set above the picture is written before the graphic. The label
  // travels with the caption that numbers the float.
  // Word's caption "Label" is the printed word before the number ("Table",
  // "Figure", or a custom one); LaTeX's \label is an invisible cross-reference
  // anchor and must never be printed. A custom printed label is the caption
  // package's `name` option, scoped to this float so other floats keep the
  // class default.
  const printedLabel = (attribute(node, "captionLabel") ?? "").trim();
  const captionLines = [
    caption && printedLabel ? `\\captionsetup{name={${escapeLatex(printedLabel)}}}` : "",
    caption ? `\\caption{${escapeLatex(caption)}}` : "",
    label ? `\\label{${label}}` : "",
  ].filter(Boolean);
  const captionAbove = (settings.figureCaptionPosition ?? "bottom") === "top";
  const sourceLine = sourceNoteToLatex(attribute(node, "source") ?? "");
  return [
    `\\begin{${env}}[${placement}]`,
    "\\centering",
    ...(captionAbove ? captionLines : []),
    alt ? `${graphics}% Sentence alt: ${metadataComment(alt)}` : graphics,
    ...(captionAbove ? [] : captionLines),
    ...(sourceLine ? [sourceLine] : []),
    `\\end{${env}}`,
  ]
    .filter(Boolean)
    .join("\n");
}

const SERIF_FONT_SPEC =
  "Extension=.otf, UprightFont=*-regular, BoldFont=*-bold, ItalicFont=*-italic, BoldItalicFont=*-bolditalic";
// \textsc needs a small-caps face, not just a font with the smcp feature.
// Latin Modern keeps its small caps in a separate family; TeX Gyre ships them
// inside the regular OTF. The options are only written when the document uses
// small caps, so every other source keeps its exact previous preamble.
const ROMAN_SMALL_CAPS_OPTION = ", SmallCapsFont=lmromancaps10-regular";
const GYRE_SMALL_CAPS_OPTION = ", SmallCapsFeatures={Letters=SmallCaps}";

// The document family is a package choice: each package brings the text family
// and its matching math font, so formulas use the same family as the text.
// Loading the package is also what keeps the export free of a raw \fontfamily
// switch.
const DOCUMENT_FONT_PACKAGES: Record<ProjectSettings["fontFamily"], string> = {
  default: "",
  times: "newtxtext,newtxmath",
  palatino: "newpxtext,newpxmath",
};

// newtxmath and newpxmath redefine amsmath symbols, so their package line has
// to come after amsmath. It also has to come before the formula packages (bm,
// mathtools) that adapt to the math fonts loaded at that point.
function documentFontPackages(settings: ProjectSettings): string {
  const packages = DOCUMENT_FONT_PACKAGES[settings.fontFamily];
  return packages ? `\\usepackage{${packages}}\n` : "";
}

// Sentence used to select the document family with these exact \setmainfont
// lines. They are generated output, not project preamble, so importing an
// older export must not keep them as a custom override.
const RETIRED_MAIN_FONT_LINES = new Set(
  ["lmroman10", "texgyretermes", "texgyrepagella"].map(
    (font) => `\\setmainfont[${SERIF_FONT_SPEC}]{${font}}`,
  ),
);

// The exporter loaded natbib, apacite or har2nat before biblatex replaced
// them. Importing an older export must drop those lines, or the emitted
// biblatex preamble would clash with the leftover citation package.
const RETIRED_CITATION_LINES = new Set([
  "\\usepackage[numbers]{natbib}",
  "\\usepackage[natbibapa]{apacite}",
  "\\usepackage{natbib}",
  "\\usepackage{har2nat}",
]);

function typographyPackages(settings: ProjectSettings, smallCaps: boolean): string {
  const gyreSmallCaps = smallCaps ? GYRE_SMALL_CAPS_OPTION : "";
  const lines = ["\\usepackage{fontspec}"];
  // A package-driven family sets the main font itself; only the default keeps
  // the direct Latin Modern selection.
  if (settings.fontFamily === "default") {
    lines.push(
      `\\setmainfont[${SERIF_FONT_SPEC}${smallCaps ? ROMAN_SMALL_CAPS_OPTION : ""}]{lmroman10}`,
    );
  }
  lines.push(
    "\\setsansfont[Extension=.otf, UprightFont=*-regular, BoldFont=*-bold, ItalicFont=*-oblique, BoldItalicFont=*-boldoblique]{lmsans10}",
    "\\setmonofont[Extension=.otf, UprightFont=*-regular, BoldFont=*-regular, ItalicFont=*-italic, BoldItalicFont=*-italic]{lmmono10}",
    `\\newfontfamily\\sentenceTimes[${SERIF_FONT_SPEC}${gyreSmallCaps}]{texgyretermes}`,
    `\\newfontfamily\\sentenceArial[${SERIF_FONT_SPEC}${gyreSmallCaps}]{texgyreheros}`,
    `\\newfontfamily\\sentenceCourier[${SERIF_FONT_SPEC}${gyreSmallCaps}]{texgyrecursor}`,
    `\\newfontfamily\\sentencePalatino[${SERIF_FONT_SPEC}${gyreSmallCaps}]{texgyrepagella}`,
  );
  if (settings.lineSpacing !== "single") {
    lines.push("\\usepackage{setspace}");
    lines.push(settings.lineSpacing === "double" ? "\\doublespacing" : "\\onehalfspacing");
  }
  // Word-style paragraph spacing: Space before/after in points applies in both
  // modes; indent mode adds a first-line indent on top, gap mode drops it.
  if (settings.paragraphSpacing === "gap") lines.push("\\usepackage{parskip}");
  const spaceAfter = Number(settings.paragraphSpaceAfter ?? 10);
  if (Number.isFinite(spaceAfter) && spaceAfter > 0) {
    lines.push(`\\setlength{\\parskip}{${spaceAfter.toFixed(1)}pt plus 2pt}`);
  }
  if (settings.paragraphSpacing === "indent") lines.push("\\setlength{\\parindent}{1.5em}");
  return lines.join("\n");
}

// Tectonic runs XeTeX, where microtype refuses to letterspace at all
// ("Letterspacing currently doesn't work with xetex"). fontspec's LetterSpace
// feature does the same job, so \textls keeps its name and its amount
// (thousandths of an em; LetterSpace counts hundredths). The edef is needed
// because \addfontfeatures' key parser will not evaluate an expression itself.
// Only documents that letter-space carry this block.
function letterSpacingPreamble(): string {
  return [
    "% XeTeX (Tectonic) cannot use microtype's letterspacing; fontspec's",
    "% LetterSpace tracks the same way. Amounts stay in thousandths of an em.",
    "\\ifdefined\\XeTeXversion",
    "\\DeclareRobustCommand{\\textls}[2][]{%",
    "  {\\def\\sentencelsamount{10}%",
    "   \\if\\relax\\detokenize{#1}\\relax\\else\\edef\\sentencelsamount{\\the\\numexpr#1/10\\relax}\\fi",
    "   \\edef\\sentencelsapply{\\noexpand\\addfontfeatures{LetterSpace=\\sentencelsamount}}%",
    "   \\sentencelsapply #2}}",
    "\\fi",
  ].join("\n");
}

// The one environment behind paragraph borders and shading. The two arguments
// are the tokens emitted by paragraphBoxTokens; the environment itself never
// names a colour, so a project can recolour every box by defining the tokens
// in its own preamble (the \providecolor defaults below yield to it). framed
// draws the box with \fcolorbox and splits it across pages, so a long shaded
// paragraph keeps its text; it also leaves \parindent alone, which a minipage
// would zero.
const SENTENCE_BOX_PREAMBLE = `\\usepackage{framed}
\\providecolor{${SENTENCE_BOX_SHADE}}{gray}{0.93}
\\providecolor{${SENTENCE_BOX_FRAME}}{gray}{0.45}
\\providecolor{${SENTENCE_BOX_PAPER}}{gray}{1}
\\newenvironment{sentencebox}[2]{%
  \\def\\FrameCommand{\\fcolorbox{#2}{#1}}%
  \\MakeFramed{\\advance\\hsize-\\width\\FrameRestore}%
}{%
  \\endMakeFramed
}
`;

const WATERMARK_COLORS: ProjectSettings["watermarkColor"][] = [
  "gray",
  "lightgray",
  "red",
  "blue",
  "green",
  "black",
];

const MARGIN_GEOMETRY: Record<ProjectSettings["margins"], string> = {
  narrow: "margin=0.75in",
  normal: "margin=1in",
  wide: "margin=1.5in",
};

// geometry's own header-box height. It is restated beside a changed headsep or
// footskip so the derived geometry line spells all three header/footer keys.
const GEOMETRY_HEADHEIGHT = "12pt";

function marginGeometry(margins: ProjectSettings["margins"]): string {
  return MARGIN_GEOMETRY[margins];
}

function headerDistanceOf(settings: ProjectSettings): number {
  const value = Number(settings.headerDistance);
  return Number.isFinite(value) && value >= 0
    ? value
    : DEFAULT_HEADER_DISTANCE;
}

function footerDistanceOf(settings: ProjectSettings): number {
  const value = Number(settings.footerDistance);
  return Number.isFinite(value) && value >= 0
    ? value
    : DEFAULT_FOOTER_DISTANCE;
}

function formatPt(value: number): string {
  const rounded = Number(value.toFixed(4));
  return `${rounded}pt`;
}

// The geometry option list: the margin preset, then headheight/headsep/footskip
// only when a distance differs from geometry's default. Leaving both distances
// alone keeps the one-option line every existing project exports.
function geometryOptionsFor(
  margins: ProjectSettings["margins"],
  headerDistance: number,
  footerDistance: number,
): string {
  const options = [marginGeometry(margins)];
  const headerChanged = headerDistance !== DEFAULT_HEADER_DISTANCE;
  const footerChanged = footerDistance !== DEFAULT_FOOTER_DISTANCE;
  if (headerChanged || footerChanged) {
    options.push(`headheight=${GEOMETRY_HEADHEIGHT}`);
  }
  if (headerChanged) options.push(`headsep=${formatPt(headerDistance)}`);
  if (footerChanged) options.push(`footskip=${formatPt(footerDistance)}`);
  return options.join(",");
}

interface ParsedGeometryOptions {
  margins: ProjectSettings["margins"];
  headerDistance: number | null;
  footerDistance: number | null;
}

function parsePtOption(value: string): number | null {
  const match = value.match(/^(?:\d+(?:\.\d+)?|\.\d+)pt$/);
  if (!match) return null;
  const number = Number(value.slice(0, -2));
  return Number.isFinite(number) && number >= 0 ? number : null;
}

// Read back the geometry forms Sentence writes: a margin preset plus optional
// headheight=12pt, headsep and footskip. A hand-written option outside that
// vocabulary (margin=2cm, a different headheight, includehead, ...) has no field
// to land on, so it is reported as unrepresentable instead of being rounded to
// a preset that prints something else.
function parseGeometryOptions(options: string): ParsedGeometryOptions | null {
  const entries = options
    .split(",")
    .map((entry) => entry.replace(/\s+/g, ""))
    .filter(Boolean);
  let margins: ProjectSettings["margins"] | null = null;
  let headerDistance: number | null = null;
  let footerDistance: number | null = null;
  for (const entry of entries) {
    if (entry.startsWith("margin=")) {
      if (margins !== null) return null;
      const preset = (
        Object.entries(MARGIN_GEOMETRY) as [
          ProjectSettings["margins"],
          string,
        ][]
      ).find(([, geometry]) => geometry === entry);
      if (!preset) return null;
      margins = preset[0];
    } else if (entry === `headheight=${GEOMETRY_HEADHEIGHT}`) {
      // The explicit height written beside a changed headsep or footskip.
    } else if (entry.startsWith("headsep=")) {
      if (headerDistance !== null) return null;
      headerDistance = parsePtOption(entry.slice("headsep=".length));
      if (headerDistance === null) return null;
    } else if (entry.startsWith("footskip=")) {
      if (footerDistance !== null) return null;
      footerDistance = parsePtOption(entry.slice("footskip=".length));
      if (footerDistance === null) return null;
    } else {
      return null;
    }
  }
  return margins === null ? null : { margins, headerDistance, footerDistance };
}

function marginsFromGeometry(
  options: string,
): ProjectSettings["margins"] | null {
  return parseGeometryOptions(options)?.margins ?? null;
}

// The class's own \setcounter{tocdepth}. article lists sections through
// subsubsections; report and book stop at subsections. Word's "Show levels"
// starts at three, and a command is written only when the chosen depth differs
// from the class's.
export function defaultTocDepth(documentClass: ProjectSettings["documentClass"]): 2 | 3 {
  return documentClass === "report" || documentClass === "book" ? 2 : 3;
}

// A document-level \tableofcontents prints one contents page. Projects keep
// the generated one in settings and a placed one as a block, so export has to
// refuse to print both.
export function documentHasToc(document: SentenceDocument): boolean {
  return (document.content ?? []).some((node) => node.type === "toc");
}

// The editor keeps a trailing empty paragraph after the last block, so a page
// break left at the end is followed by paragraphs that print nothing. They
// must not hide the break that ends the document.
function isBlankParagraph(node: DocumentNode): boolean {
  return (
    node.type === "paragraph" &&
    (node.content ?? []).every(
      (child) => child.type === "text" && !(child.text ?? "").trim(),
    )
  );
}

// Each break type is its own node. A page break keeps the node the model
// already had, so documents written before the choice existed still round-trip
// to the exact same shape.
export type BreakNodeType = "pageBreak" | "columnBreak" | "continuousBreak";

const BREAK_NODE_TYPE: Record<BreakType, BreakNodeType> = {
  page: "pageBreak",
  column: "columnBreak",
  continuous: "continuousBreak",
};

const BREAK_TYPE_BY_NODE: Record<string, BreakType> = {
  pageBreak: "page",
  columnBreak: "column",
  continuousBreak: "continuous",
};

const BREAK_COMMAND: Record<BreakType, string> = {
  page: "\\newpage",
  column: "\\columnbreak",
  continuous: "\\clearpage",
};

export function breakNodeType(breakType: BreakType): BreakNodeType {
  return BREAK_NODE_TYPE[breakType];
}

function breakCommand(node: DocumentNode): string | null {
  const breakType = BREAK_TYPE_BY_NODE[node.type];
  return breakType ? BREAK_COMMAND[breakType] : null;
}

// Word's section start choices, each spelled as the exact LaTeX command for
// the boundary. The even start has no standard kernel command, so it clears
// the page and leaves an empty, headerless odd page when the next one would
// be odd. An absent start keeps the plain geometry boundary and its implicit
// page break.
const SECTION_START_COMMAND: Record<SectionStart, string> = {
  nextPage: "\\newpage",
  continuous: "\\clearpage",
  odd: "\\cleardoublepage",
  even: "\\clearpage\\ifodd\\value{page}\\hbox{}\\thispagestyle{empty}\\newpage\\fi",
};

// The bundled kernel only inserts \cleardoublepage's blank page in twoside
// mode and leaves it in the current page style. An odd start must reach an
// odd page in either class and the blank page carries no header, so the
// preamble redefines the command the body still spells exactly.
const ODD_START_PREAMBLE =
  "\\renewcommand{\\cleardoublepage}{\\clearpage\\ifodd\\value{page}\\else\\hbox{}\\thispagestyle{empty}\\newpage\\fi}\n";

function sectionStartOfBlock(block: string): SectionStart | null {
  for (const start of Object.keys(SECTION_START_COMMAND) as SectionStart[]) {
    if (block === SECTION_START_COMMAND[start]) return start;
  }
  return null;
}

// A section boundary with an explicit start keeps the command on the line
// above \newgeometry in the same block, so a plain break node before a
// boundary (separated by a blank line) stays distinguishable on import.
function parseBoundaryBlock(
  block: string,
): { start: SectionStart | null; geometry: string; pageNumberStart?: number } | null {
  const trimmed = block.trim();
  const geometryPattern =
    /^\\newgeometry\s*\{([^}]*)\}(?:\s*\\setcounter\s*\{page\}\s*\{(-?\d+)\})?$/;
  const bare = trimmed.match(geometryPattern);
  if (bare) {
    return {
      start: null,
      geometry: bare[1],
      ...(bare[2] !== undefined ? { pageNumberStart: Number(bare[2]) } : {}),
    };
  }
  for (const start of Object.keys(SECTION_START_COMMAND) as SectionStart[]) {
    const command = SECTION_START_COMMAND[start];
    if (!trimmed.startsWith(command)) continue;
    const rest = trimmed.slice(command.length);
    if (!/^\s/.test(rest)) continue;
    const geometry = rest.trim().match(geometryPattern);
    if (geometry) {
      return {
        start,
        geometry: geometry[1],
        ...(geometry[2] !== undefined ? { pageNumberStart: Number(geometry[2]) } : {}),
      };
    }
  }
  return null;
}

// A page and a continuous break both ship the current page (a column break
// does not), which is what the blank-page filler and the trailing-break scan
// care about.
function isPageShippingBreak(node: DocumentNode): boolean {
  return node.type === "pageBreak" || node.type === "continuousBreak";
}

function containsBreakType(nodes: DocumentNode[] | undefined, breakType: BreakType): boolean {
  return (nodes ?? []).some(
    (node) =>
      node.type === BREAK_NODE_TYPE[breakType] || containsBreakType(node.content, breakType),
  );
}

// enumitem is what gives enumerate its optional [start] and [resume] arguments,
// and the package is only written for a document that uses one; every other
// source keeps exactly the preamble it had.
function containsResumedList(nodes: DocumentNode[] | undefined): boolean {
  return (nodes ?? []).some(
    (node) =>
      (node.type === "orderedList" && node.attrs?.resume === true) ||
      containsResumedList(node.content),
  );
}

function containsStartedList(nodes: DocumentNode[] | undefined, inTable = false): boolean {
  return (nodes ?? []).some((node) => {
    if (node.type === "table") return containsStartedList(node.content, true);
    if (
      !inTable &&
      node.type === "orderedList" &&
      node.attrs?.resume !== true &&
      orderedListStart(node) !== null
    ) {
      return true;
    }
    return containsStartedList(node.content, inTable);
  });
}

function nodesUseKeepWithNext(nodes: DocumentNode[] | undefined): boolean {
  return (nodes ?? []).some(
    (node) => node.attrs?.keepWithNext === true || nodesUseKeepWithNext(node.content),
  );
}

// LaTeX drops a page break when the page it starts stays empty, which is the
// case when the next thing it finds is another page-shipping break or
// \end{document}. Blank paragraphs print nothing, so they do not fill it
// either.
function followedByPageBreak(
  nodes: DocumentNode[],
  index: number,
  shipsPage: (node: DocumentNode) => boolean,
): boolean {
  for (let next = index + 1; next < nodes.length; next += 1) {
    if (isBlankParagraph(nodes[next])) continue;
    return shipsPage(nodes[next]);
  }
  return true;
}


/**
 * The style a project sets its citations in. Every style is written as a
 * biblatex style option. Tectonic runs BibTeX itself, but it can only run
 * biber when an external biber executable is on PATH, and the app bundles only
 * Tectonic, so the backend is bibtex. biblatex-apa hard-requires biber, so
 * APA and Harvard map to the bundled authoryear styles.
 */
export function citationStyleOf(settings: ProjectSettings): ProjectSettings["citationStyle"] {
  return settings.citationStyle ?? "numeric";
}

const BIBLATEX_STYLES: Record<ProjectSettings["citationStyle"], string> = {
  numeric: "numeric",
  apa: "authoryear",
  harvard: "authoryear-comp",
  ieee: "ieee",
  mla: "mla",
  chicago: "chicago-authordate",
};

const CITATION_STYLES_BY_BIBLATEX: Record<string, ProjectSettings["citationStyle"]> = {
  numeric: "numeric",
  authoryear: "apa",
  "authoryear-comp": "harvard",
  // A hand-written source may name the styles directly, including the
  // biblatex-apa/biblatex-harvard names this app maps to authoryear.
  apa: "apa",
  harvard: "harvard",
  ieee: "ieee",
  mla: "mla",
  "chicago-authordate": "chicago",
};

function bibliographyBlock(): string {
  return "\\printbibliography";
}

function citationPackage(settings: ProjectSettings, hasCitations: boolean): string {
  // A document with no citations keeps the legacy natbib load so its exported
  // source stays byte-identical; biblatex is loaded once there is a citation.
  if (!hasCitations) return "\\usepackage[numbers]{natbib}\n";
  const style = BIBLATEX_STYLES[citationStyleOf(settings)];
  // natbib=true keeps \\citep and \\citet working beside \\cite, so switching
  // styles changes only this preamble line and never the body.
  return `\\usepackage[style=${style},backend=bibtex,natbib=true]{biblatex}\n\\addbibresource{references.bib}\n`;
}
export function documentToLatex(
  document: SentenceDocument,
  settings: ProjectSettings,
): string {
  const previousForwardBookmarks = currentForwardBookmarks;
  currentForwardBookmarks = forwardBookmarkNames(document.content);
  try {
    return buildDocumentToLatex(document, settings);
  } finally {
    currentForwardBookmarks = previousForwardBookmarks;
  }
}

function buildDocumentToLatex(
  document: SentenceDocument,
  settings: ProjectSettings,
): string {
  const hasCitations = nodesContainCitations(document.content);
  const bibliography = hasCitations ? bibliographyBlock() : "";
  // \theendnotes is the one block that prints the collected notes, so it is
  // written once at the document end whenever an anchor exists.
  const usesEndnotes = nodesContainEndnote(document.content);
  const content = document.content ?? [];
  const titleIndex = titleHeadingIndex(content, settings.title);
  const nodes = content.filter((_, index) => index !== titleIndex);
  const usesIndex = nodesContainIndexEntry(nodes);
  // A blank paragraph at the end is padding, not a pressed Enter: it would
  // only add space before \end{document}. A blank Caption paragraph is a style
  // the user chose, not padding: an empty \captionof still prints its number.
  // A boxed blank is different too: it is a shaded line the user asked for, so
  // it stays.
  const isPadding = (node: DocumentNode) =>
    isBlankParagraph(node) &&
    attribute(node, "style") !== "caption" &&
    paragraphBoxTokens(node) === null &&
    paragraphTabStops(node).length === 0;
  let bodyEnd = nodes.length;
  while (bodyEnd > 0 && isPadding(nodes[bodyEnd - 1])) bodyEnd -= 1;
  const bodyNodes = nodes.slice(0, bodyEnd);
  // Page-shipping breaks left at the end ask for blank pages after the text,
  // which are the pages the editor draws. LaTeX drops a break that only another
  // page-shipping break or \end{document} follows, so those pages never reach
  // the PDF. An empty box on each new page makes TeX ship it. A bibliography or
  // the endnotes already fill the page after the first break. One column has
  // no second column, so \columnbreak is a page break there and a blank page
  // after it is as real as one after \newpage.
  const shipsPage = (node: DocumentNode) =>
    isPageShippingBreak(node) ||
    (settings.columns !== "two" && node.type === "columnBreak");
  let firstTrailingBreak = bodyNodes.length;
  for (let index = bodyNodes.length - 1; index >= 0; index -= 1) {
    const node = bodyNodes[index];
    if (isBlankParagraph(node)) continue;
    if (!shipsPage(node)) break;
    firstTrailingBreak = index;
  }
  // Sections replace the document-wide margins once they exist; the first
  // entry applies at the start of the document. Each boundary restates the
  // full margin option for the section it opens, so one \newgeometry per
  // boundary is enough for geometry to change the text block.
  const firstSectionMargins = document.sections?.[0]?.margins ?? settings.margins;
  const headerDistance = headerDistanceOf(settings);
  const footerDistance = footerDistanceOf(settings);
  let sectionMargins = firstSectionMargins;
  let sectionIndex = 0;
  let hasSectionBreaks = false;
  let usesOddSectionStart = false;
  // Word's "Restart each section": the count goes back to 1 at every section
  // boundary. lineno's starred \linenumbers form is the reset; the plain form
  // runs continuously. A level-1 heading is the model's section boundary.
  const lineNumbers = settings.lineNumbers === true;
  const restartLineNumbers =
    lineNumbers && settings.lineNumberRestart === "eachSection";
  // Mirror margins is LaTeX's twoside: odd pages are right pages and even
  // pages left, so the one header string prints on the outer edge. A oneside
  // class ignores the even half of \fancyhead[LE,RO], so the class option and
  // the odd/even spelling are emitted together.
  const mirrorMargins = settings.mirrorMargins === true;
  // Word's "Page X of Y": lastpage's \pageref{LastPage} supplies the total. A
  // custom footer shares the one centered line, so the page field follows its
  // text after a quad; the importer splits the same spelling back apart.
  const pageNumberXOfY = settings.pageNumberXOfY === true;
  const pageField = pageNumberXOfY
    ? "\\thepage\\ of \\pageref{LastPage}"
    : "\\thepage";
  // A non-empty text turns the watermark on; an empty one writes neither the
  // package nor its setup lines, so a project without a watermark keeps the
  // exact source it always exported.
  const watermark = typeof settings.watermark === "string" ? settings.watermark : "";
  const watermarkOn = watermark.trim().length > 0;
  const watermarkScaleValue = Number(settings.watermarkScale);
  const watermarkScale =
    Number.isFinite(watermarkScaleValue) && watermarkScaleValue > 0
      ? watermarkScaleValue
      : 1;
  const watermarkColor = WATERMARK_COLORS.includes(settings.watermarkColor)
    ? settings.watermarkColor
    : "gray";
  // draftwatermark's own color.sty has no named gray, so the watermark loads
  // xcolor (ahead of it in the preamble) and sets the named colour.
  const watermarkPreamble = watermarkOn
    ? `\\usepackage{draftwatermark}\n\\SetWatermarkText{${escapeLatex(watermark)}}\n\\SetWatermarkScale{${watermarkScale}}\n\\SetWatermarkColor{${watermarkColor}}\n`
    : "";
  type BodyChunk = { kind: "text" | "boundary" | "fullWidth"; latex: string };
  let bodyChunks: BodyChunk[] = [];
  for (let index = 0; index < bodyNodes.length; index += 1) {
    const node = bodyNodes[index];
    if (node.type === "sectionBreak") {
      hasSectionBreaks = true;
      sectionIndex += 1;
      const section = document.sections?.[sectionIndex];
      sectionMargins = section?.margins ?? sectionMargins;
      const start = section?.start;
      if (start === "odd") usesOddSectionStart = true;
      const startCommand = start ? `${SECTION_START_COMMAND[start]}\n` : "";
      // A section that restarts numbering sets the counter after \newgeometry
      // (which ships the previous page); a continuing section emits nothing,
      // so the count carries on across the boundary.
      const geometryLine = `\\newgeometry{${geometryOptionsFor(sectionMargins, headerDistance, footerDistance)}}`;
      const pageRestart = section?.pageNumberStart;
      const boundary = [
        typeof pageRestart === "number" && Number.isInteger(pageRestart)
          ? `${geometryLine}\n\\setcounter{page}{${pageRestart}}`
          : geometryLine,
      ];
      // Linked sections inherit the header and footer already in force, so
      // only an unlinked section re-emits one at its boundary. Emitting even
      // an empty header keeps the unlinked flag visible to the importer.
      if (section?.headerLinkedToPrevious === false) {
        boundary.push(sectionHeaderCommand(section.header ?? "", mirrorMargins));
      }
      if (section?.footerLinkedToPrevious === false) {
        boundary.push(sectionFooterCommand(section.footer ?? "", pageField, pageNumberXOfY));
      }
      bodyChunks.push({
        kind: "boundary",
        latex: `${startCommand}${boundary.join("\n\n")}`,
      });
      continue;
    }
    // Consecutive paragraphs with the same Left/Right indent share one
    // adjustwidth block, so a run of indented paragraphs stays one contiguous
    // indented passage instead of an environment per paragraph.
    const adjust = paragraphAdjustwidth(node);
    if (adjust) {
      let end = index + 1;
      while (end < bodyNodes.length) {
        const next = bodyNodes[end];
        const nextAdjust = paragraphAdjustwidth(next);
        if (
          !nextAdjust ||
          nextAdjust.left !== adjust.left ||
          nextAdjust.right !== adjust.right
        ) {
          break;
        }
        end += 1;
      }
      const inner = bodyNodes.slice(index, end);
      bodyChunks.push({
        kind: "text",
        latex: adjustwidthRunToLatex(inner, settings),
      });
      index = end - 1;
      continue;
    }
    // The reset stands in its own block before the heading, where lineno
    // restarts the count for the heading line itself. The blank line keeps
    // it separate even when the heading is wrapped in an alignment group, so
    // the importer can drop it and the heading still parses alone.
    const reset =
      restartLineNumbers &&
      node.type === "heading" &&
      Number(node.attrs?.level ?? 1) <= 1
        ? "\\linenumbers*\n\n"
        : "";
    const part = reset + blockToLatex(node, settings);
    // A break also needs the box when another break follows it, wherever it
    // sits: the page it starts would otherwise stay empty and TeX drops it,
    // so the blank sheet the editor draws never reaches the PDF.
    const filler =
      shipsPage(node) &&
      ((!bibliography && !usesEndnotes) || index < firstTrailingBreak) &&
      followedByPageBreak(bodyNodes, index, shipsPage)
        ? "\n\n\\mbox{}"
        : "";
    // multicols rejects every float, a starred figure included. The
    // full-width figure is written between two column environments instead,
    // where it spans the page as it did under the class option.
    const spansColumns =
      settings.columns === "two" &&
      node.type === "image" &&
      attribute(node, "env") === "figure*";
    bodyChunks.push({ kind: spansColumns ? "fullWidth" : "text", latex: part + filler });
  }
  bodyChunks = bodyChunks.filter((chunk) => chunk.latex.trim().length > 0);
  if (settings.columns === "two" && bibliography) {
    bodyChunks.push({ kind: "text", latex: bibliography });
  }
  const columnBody = (text: string) =>
    text
      ? `\\begin{multicols}{2}\n\n${text}\n\n\\end{multicols}`
      : "\\begin{multicols}{2}\n\\end{multicols}";
  // Two columns are multicols, not the class option: multicols balances the
  // final page, which is what Word's column layout does. The environment cannot
  // change geometry mid-flow, so a section boundary closes it and the next
  // section opens a fresh one; a full-width figure does the same. The
  // bibliography belongs to the last run of text, inside its columns.
  const body = (() => {
    if (settings.columns !== "two") {
      return bodyChunks.map((chunk) => chunk.latex).join("\n\n");
    }
    const rendered: string[] = [];
    let columnParts: string[] = [];
    const flushColumns = () => {
      const text = columnParts.join("\n\n");
      if (text) rendered.push(columnBody(text));
      columnParts = [];
    };
    for (const chunk of bodyChunks) {
      if (chunk.kind === "text") columnParts.push(chunk.latex);
      else {
        flushColumns();
        rendered.push(chunk.latex);
      }
    }
    flushColumns();
    // A two-column document with no text still has to say so, or the setting
    // is lost when the source is applied again: the environment is the only
    // spelling the importer reads.
    if (!bodyChunks.some((chunk) => chunk.kind === "text")) {
      rendered.unshift(columnBody(""));
    }
    return rendered.join("\n\n");
  })();
  const differentFirstPage = settings.differentFirstPage === true;
  const header = settings.header.trim()
    ? mirrorMargins
      ? `\\fancyhead[LE,RO]{${escapeLatex(settings.header)}}`
      : `\\fancyhead[C]{${escapeLatex(settings.header)}}`
    : "";
  const pageNumberFormat = settings.pageNumberFormat ?? "arabic";
  // The exported form only carries a counter change when the first page is not
  // 1, so a default document keeps its exact previous source.
  const pageNumberStart =
    Number.isInteger(settings.pageNumberStart) && settings.pageNumberStart !== 1
      ? settings.pageNumberStart
      : null;
  const footer = settings.footer.trim()
    ? `\\fancyfoot[C]{${escapeLatex(settings.footer)}${pageNumberXOfY ? `\\quad ${pageField}` : ""}}`
    : `\\fancyfoot[C]{${pageField}}`;
  // Word's "Different first page" gives page 1 its own header and footer.
  // The model holds one header/footer string, so the first-page variant is
  // the blank one Word starts from: \fancyhf{} clears both for that page. The
  // definition stays on one line so the line-by-line preamble comparison
  // cannot mistake its closing brace for a line of the project's own.
  const firstPageStyle = differentFirstPage
    ? "\\fancypagestyle{first}{\\fancyhf{}}\n"
    : "";
  const firstPageStyleUse = differentFirstPage ? "\\thispagestyle{first}" : "";
  // \pagenumbering resets the page counter to 1, so a start-at value is set
  // after it; arabic is LaTeX's own default and needs no command.
  const pageNumbering = [
    pageNumberFormat === "roman" ? "\\pagenumbering{roman}" : "",
    pageNumberStart !== null ? `\\setcounter{page}{${pageNumberStart}}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  const authors = authorToLatex(settings.author);
  const authorDetails = [
    settings.affiliation.trim()
      ? `{\\small ${escapeLatex(settings.affiliation.trim())}}`
      : "",
    settings.email.trim()
      ? `{\\small\\texttt{${escapeLatex(settings.email.trim())}}}`
      : "",
  ].filter(Boolean);
  const authorBlock = authorDetails.length
    ? `${authors}${authors ? "\\\\[7pt]" : ""}${authorDetails.join("\\\\[2pt]")}`
    : authors;
  const title = settings.title.trim()
    ? `\\title{${escapeLatex(settings.title)}}\n\\author{${authorBlock}}\n\\date{${escapeLatex(settings.date)}}`
    : "";
  const subtitle = settings.subtitle.trim()
    ? `\\begin{center}\n{\\large ${escapeLatex(settings.subtitle)}}\n\\end{center}`
    : "";
  const abstract = settings.abstract.trim()
    ? `\\begin{abstract}\n${paragraphTextToLatex(settings.abstract)}\n\\end{abstract}`
    : "";
  const keywords = settings.keywords.trim()
    ? `\\keywords{${escapeLatex(settings.keywords.trim())}}`
    : "";
  const pdfMetadata = pdfMetadataCommands(settings);
  // Word's contents depth and title: the class prints its own number of
  // levels and the heading "Contents", so both commands appear only when the
  // project moves away from that default.
  const tocDepth =
    settings.tocDepth === undefined ||
    settings.tocDepth === defaultTocDepth(settings.documentClass)
      ? ""
      : `\\setcounter{tocdepth}{${settings.tocDepth}}\n`;
  const tocTitle = (settings.tocTitle ?? "").replace(/[\r\n]+/g, " ").trim();
  const contentsName = tocTitle
    ? `\\renewcommand{\\contentsname}{${escapeLatex(tocTitle)}}\n`
    : "";
  const tocSetup = `${tocDepth}${contentsName}`;
  const arxivComments = [
    settings.primaryCategory.trim()
      ? `% arXiv primary category: ${metadataComment(settings.primaryCategory)}`
      : "",
    settings.crossListCategories.trim()
      ? `% arXiv cross-list categories: ${metadataComment(settings.crossListCategories)}`
      : "",
    settings.arxivComment.trim()
      ? `% arXiv comments: ${metadataComment(settings.arxivComment)}`
      : "",
    settings.affiliation.trim()
      ? `% Sentence affiliation: ${metadataComment(settings.affiliation)}`
      : "",
    settings.email.trim()
      ? `% Sentence contact email: ${metadataComment(settings.email)}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  // A footnote keeps its markup in a plain string and a raw-LaTeX block is
  // written verbatim, so the emitted body decides too: a \textsc or \textls
  // that only survives there still needs its preamble support.
  const usesSmallCaps = containsMark(content, "smallCaps") || body.includes("\\textsc{");
  // A heading's \MakeUppercase also runs while hyperref expands the PDF
  // bookmark, whose string version cannot execute it; the preamble teaches
  // hyperref to print the argument unchanged there.
  const usesAllCaps = containsMark(content, "allCaps") || body.includes("\\MakeUppercase{");
  const usesLetterSpacing =
    containsMark(content, "letterSpacing") || /\\textls(?:\[|\{)/.test(body);
  const typography = typographyPackages(settings, usesSmallCaps);
  // Document language. English is the class default and omits babel so an
  // untouched project keeps byte-identical source; any other language loads
  // babel, whose patterns hyphenate words in that language.
  const language = settings.language ?? "english";
  const babelPreamble =
    language === "english" ? "" : `\\usepackage[${language}]{babel}\n`;
  // Word's Layout ▸ Hyphenation. Automatic is TeX's own behaviour plus
  // microtype's finer spacing; none uses an infinite penalty, because TeX has
  // no "off" switch. The two lines are mutually exclusive, so a source carries
  // only the one its setting asks for.
  const hyphenationPreamble =
    (settings.hyphenation ?? "auto") === "none"
      ? "\\hyphenpenalty=10000\n\\exhyphenpenalty=10000"
      : "\\usepackage{microtype}";
  // The declaration stands before typography: \raggedright zeroes \parindent,
  // and Word keeps the first-line indent when text is flush left.
  const justificationPreamble =
    (settings.justification ?? "justify") === "left" ? "\\raggedright\n" : "";
  const usesParagraphBox = nodesContainParagraphBox(content);
  // The page background is a design-token name. The preamble defines that one
  // token and paints the pages with it; the unset default writes no colour
  // command at all, not even xcolor.
  const pageColor = pageColorOption(settings.pageColor);
  const pageColorIsSet = pageColor.hex !== "";
  const pageColorDefinition = pageColorIsSet
    ? `\\providecolor{${pageColor.key}}{HTML}{${pageColor.hex}}\n`
    : "";
  const pageColorCommand = pageColorIsSet ? `\\pagecolor{${pageColor.key}}` : "";
  // Each picture border colour is a design token named in the body. Define
  // every chosen token once in the preamble, skipping one the page colour has
  // already defined; a document without bordered pictures writes nothing here.
  const pictureBorderOptions = pictureBorderColors(content);
  const pictureBorderDefinitions = pictureBorderOptions
    .filter((option) => !(pageColorIsSet && option.key === pageColor.key))
    .map((option) => `\\providecolor{${option.key}}{HTML}{${option.hex}}\n`)
    .join("");
  const usesPictureBorder = pictureBorderOptions.length > 0;
  const usesColor =
    usesParagraphBox ||
    pageColorIsSet ||
    usesPictureBorder ||
    containsMark(content, "color") ||
    containsMark(content, "highlight") ||
    nodesContainMathColor(content);
  const preamble = settings.preamble.trim();
  // Modify Style definitions. A project preamble may load titlesec itself
  // (with options such as compact); leave the load to it, exactly like the
  // caption package below, and write only the generated definitions after it.
  const headingStylesPreamble = headingStyleBlocks(settings);
  const usesHeadingStyles = headingStylesPreamble.length > 0;
  const titlesecFromPreamble =
    usesHeadingStyles && preambleLoadsPackage(preamble, "titlesec");
  const paragraphBoxPreamble = usesParagraphBox ? SENTENCE_BOX_PREAMBLE : "";
  const usesCaptionOf =
    hasCaptionedImageInCell(content) || hasCaptionParagraph(content);
  const captionSetups = captionSetupLines(settings);
  const captionNumbers = captionNumberLines(settings);
  const usesCaption = usesCaptionOf || captionSetups.length > 0;
  // A project preamble may load caption itself with options the model cannot
  // hold (font=, labelfont=). Loading it again with no options after that
  // raises an option clash, so leave the load to the preamble and write the
  // generated \captionsetup lines after it.
  const captionFromPreamble = usesCaption && preambleLoadsPackage(preamble, "caption");
  const usesTableFootnotes = nodesContainTableFootnote(content);
  // Word's footnote numbering: a non-arabic marker format redefines
  // \thefootnote, and restarting each page comes from footmisc's perpage
  // option. Both stay out of the source for the defaults so an untouched
  // document keeps the .tex it always had.
  const footnoteNumberFormat = settings.footnoteNumberFormat ?? "arabic";
  const footnoteFormatCommand =
    footnoteNumberFormat === "arabic"
      ? ""
      : `\\renewcommand{\\thefootnote}{\\${FOOTNOTE_FORMAT_COUNTER[footnoteNumberFormat]}{footnote}}`;
  const footnoteRestartPerPage =
    (settings.footnoteNumberRestart ?? "continuous") === "eachPage";
  // A project preamble may load footmisc itself (with or without other
  // options). Loading it a second time would raise an option clash, so pass
  // the perpage option to the project's own load instead.
  const preambleFootmisc = [
    ...stripBodyComments(preamble).matchAll(
      /\\usepackage\s*(?:\[([^\]]*)\])?\s*\{[^}]*\bfootmisc\b[^}]*\}/g,
    ),
  ];
  const preambleFootmiscPerPage = preambleFootmisc.some((match) =>
    (match[1] ?? "")
      .split(",")
      .some((option) => option.trim() === "perpage"),
  );
  const footnotePackagesPreamble = !footnoteRestartPerPage
    ? ""
    : preambleFootmisc.length > 0
      ? preambleFootmiscPerPage
        ? ""
        : "\\PassOptionsToPackage{perpage}{footmisc}\n"
      : "\\usepackage[perpage]{footmisc}\n";
  const usesDropCap = nodesContainDropCap(content);
  // \needspace is the only package the line-and-page-break recipe needs; a
  // document without keep-with-next must not gain it.
  const usesNeedspace = nodesUseKeepWithNext(content);
  const usesRowSpan = nodesContainRowSpan(content);
  // A table with preferred column widths is a tabularx, and that environment
  // has to be loaded before the body. A repeat-header table is a longtable
  // instead and loads its own package only when the flag is on. A cell with
  // vertical alignment uses array's m/b column types instead.
  const usesTabularx = nodesUseTabularx(content);
  const usesLongtable = nodesContainRepeatedHeader(content);
  const usesLongtableWidths = nodesContainLongtableWidths(content);
  const usesThreeparttable = nodesContainTableNotes(content);
  const threeparttableFromPreamble =
    usesThreeparttable && preambleLoadsPackage(preamble, "threeparttable");
  const usesArray = nodesContainVerticalAlignment(content);
  const usesAdjustwidth = nodesContainAdjustwidth(content);
  const shadedHeader = nodesContainHeaderShade(content);
  // A chosen bullet or number format is an enumitem label=, so the package is
  // only written when a list actually carries one. A list that outgrows
  // \alph or \roman also carries the counter safeguard that keeps it compiling.
  const usesListLabels = containsListLabel(content);
  const counterSafeguardsPreamble = counterSafeguardPreamble(counterSafeguards(content));
  // [H] is float's placement. Two columns need it because multicols would
  // otherwise drop a float instead of printing it; one column needs it when the
  // figure is placed in line with the text.
  const usesFloatPlacement =
    containsInLineFigure(content) ||
    (settings.columns === "two" && containsPinnedFloat(content));
  const usesEnumitem = containsResumedList(content) || containsStartedList(content);
  // multicol supplies \columnbreak for a two-column document, so no definition
  // of our own may shadow it. In one column the kernel has no \columnbreak and
  // the break degrades to the page break Word's column break means there, so
  // define it after the project preamble. Only documents that use a column
  // break carry the definition, so every other source stays exactly as it was.
  const columnBreakPreamble =
    settings.columns !== "two" && containsBreakType(content, "column")
      ? "\\def\\columnbreak{\\newpage}\n"
      : "";
  // The separator rule and gap are multicols settings: a one-column document
  // has no columns to separate, so it writes neither even when a stale setting
  // is still on. A rule that is off and LaTeX's own 10pt gap write nothing, so
  // a document without the feature keeps the exact source it always exported.
  const columnRuleOn = settings.columns === "two" && settings.columnRule === true;
  const columnRuleWidthValue = Number(settings.columnRuleWidth);
  const columnRuleWidth =
    Number.isFinite(columnRuleWidthValue) && columnRuleWidthValue > 0
      ? columnRuleWidthValue
      : 0.5;
  const columnGapValue = Number(settings.columnGap);
  const columnGap =
    Number.isFinite(columnGapValue) && columnGapValue >= 0 ? columnGapValue : 10;
  const columnSetupPreamble =
    settings.columns === "two"
      ? `${columnRuleOn ? `\\setlength{\\columnseprule}{${formatPtValue(columnRuleWidth)}}\n` : ""}${columnGap !== 10 ? `\\setlength{\\columnsep}{${formatPtValue(columnGap)}}\n` : ""}`
      : "";
  const oddSectionStartPreamble = usesOddSectionStart ? ODD_START_PREAMBLE : "";
  const mathPreamble = mathPackages(content);
  const dateFormats = dateFieldFormats(content);
  const usesDateTime2 = dateFormats.length > 0 || /\\DTMnow(?![a-zA-Z])/.test(body);
  const usesFancyVerbatim = body.includes("\\begin{Verbatim}") && !preambleLoadsPackage(preamble, "fancyvrb");
  const dateTime2FromPreamble =
    usesDateTime2 && preambleLoadsPackage(preamble, "datetime2");
  const dateFieldStylesPreamble = dateFormats
    .map((format) => dateFieldStyleBlock(format))
    .filter(Boolean)
    .join("\n");
  // datetime2 redefines \today to its own date style on load. A document that
  // has both a default field and a formatted one keeps the class's \today for
  // the default field, resting it after any project preamble has run.
  const restoreToday = usesDateTime2 && nodesContainDefaultDateField(content);
  const forwardBookmarkDeclarations = [...currentForwardBookmarks]
    .map(
      (name) =>
        `\\expandafter\\newsavebox\\csname sentencebm:${name}\\endcsname\\expandafter\\sbox\\csname sentencebm:${name}\\endcsname{\\hypertarget{${bookmarkTarget(name)}}{}}`,
    )
    .join("\n");
  return `${arxivComments ? `% Prepared for arXiv\n${arxivComments}\n` : ""}\\documentclass[${settings.fontSize},${settings.paperSize}${mirrorMargins ? ",twoside" : ""}]{${settings.documentClass}}
${restoreToday ? "\\let\\sentenceToday\\today\n" : ""}${justificationPreamble}${typography}
\\usepackage{amsmath,amssymb}
${documentFontPackages(settings)}${mathPreamble}\\usepackage{graphicx}
${settings.columns === "one" && containsWrapFigure(content) ? "\\usepackage{wrapfig}\n" : ""}${usesCaption && !captionFromPreamble ? "\\usepackage{caption}\n" : ""}${usesFloatPlacement ? "\\usepackage{float}\n" : ""}${usesTabularx ? "\\usepackage{tabularx}\n" : ""}${usesLongtableWidths || usesArray ? "\\usepackage{array}\n" : ""}${usesLongtable ? "\\usepackage{longtable}\n" : ""}${usesThreeparttable && !threeparttableFromPreamble ? "\\usepackage{threeparttable}\n" : ""}${usesAdjustwidth ? "\\usepackage{changepage}\n" : ""}\\usepackage{booktabs}
${usesDateTime2 && !dateTime2FromPreamble ? "\\usepackage{datetime2}\n" : ""}${usesFancyVerbatim ? "\\usepackage{fancyvrb}\n" : ""}${usesEnumitem || usesListLabels ? "\\usepackage{enumitem}\n" : ""}${counterSafeguardsPreamble}${usesHeadingStyles && !titlesecFromPreamble ? "\\usepackage{titlesec}\n" : ""}${usesRowSpan ? "\\usepackage{multirow}\n" : ""}\\usepackage{ulem}
${usesIndex ? "\\usepackage{makeidx}\n" : ""}${usesDropCap ? "\\usepackage{lettrine}\n" : ""}${citationPackage(settings, hasCitations)}
${babelPreamble}${hyphenationPreamble}
${usesLetterSpacing ? `${letterSpacingPreamble()}\n` : ""}${shadedHeader ? `\\usepackage[table]{xcolor}\n\\definecolor{${TABLE_HEADER_SHADE}}{gray}{0.90}\n` : usesColor || watermarkOn ? "\\usepackage{xcolor}\n" : ""}${pageColorDefinition}${pictureBorderDefinitions}${paragraphBoxPreamble}\\usepackage[hidelinks]{hyperref}
${pdfMetadata ? `${pdfMetadata}\n` : ""}${usesAllCaps ? "\\pdfstringdefDisableCommands{\\def\\MakeUppercase#1{#1}}\n" : ""}${footnotePackagesPreamble}${usesTableFootnotes ? "\\usepackage{footnote}\n\\makesavenoteenv{table}\n" : ""}${usesEndnotes ? "\\usepackage{endnotes}\n" : ""}\\usepackage{fancyhdr}
${watermarkPreamble}${usesNeedspace ? "\\usepackage{needspace}\n" : ""}${pageNumberXOfY ? "\\usepackage{lastpage}\n" : ""}${settings.columns === "two" ? "\\usepackage{multicol}\n" : ""}${columnSetupPreamble}\\usepackage[${geometryOptionsFor(firstSectionMargins, headerDistance, footerDistance)}]{geometry}
\\providecommand{\\keywords}[1]{\\par\\noindent\\textbf{Keywords:} #1\\par}
${lineNumbers ? `\\usepackage{lineno}\\linenumbers${restartLineNumbers ? "*" : ""}` : ""}
\\pagestyle{fancy}
\\fancyhf{}
${header}
${footer}
${firstPageStyle}\\renewcommand{\\headrulewidth}{0pt}
${oddSectionStartPreamble}${preamble ? `${preamble}\n` : ""}${restoreToday ? "\\let\\today\\sentenceToday\n" : ""}${dateFieldStylesPreamble ? `${dateFieldStylesPreamble}\n` : ""}${footnoteFormatCommand ? `${footnoteFormatCommand}\n` : ""}${captionSetups.length > 0 ? `${captionSetups.join("\n")}\n` : ""}${captionNumbers.length > 0 ? `${captionNumbers.join("\n")}\n` : ""}${headingStylesPreamble ? `${headingStylesPreamble}\n` : ""}${tocSetup}${columnBreakPreamble}${usesIndex ? "\\makeindex\n" : ""}${title}${pageColorCommand ? `\n${pageColorCommand}` : ""}

\\begin{document}
${pageNumbering ? `${pageNumbering}\n` : ""}${title ? "\\maketitle" : ""}
${firstPageStyleUse ? `${firstPageStyleUse}\n` : ""}${subtitle}
${abstract}
${keywords}
${settings.includeToc && !documentHasToc(document) ? "\\tableofcontents\\newpage" : ""}

${forwardBookmarkDeclarations ? `${forwardBookmarkDeclarations}\n\n` : ""}${body}

${settings.columns === "two" ? "" : bibliography}${usesEndnotes ? "\n\\theendnotes" : ""}${hasSectionBreaks ? "\n\\restoregeometry" : ""}${usesIndex ? "\n\\printindex" : ""}

\\end{document}
`;
}

// The preamble Sentence generates comes only from settings and the document
// body; anything else typed there (packages, macro and environment
// definitions) belongs to the project. It is kept verbatim so regenerating the
// source after an Apply does not quietly delete it.
function preambleSource(latex: string): string {
  const begin = findDocumentDelimiter(latex, "\\begin{document}", 0);
  return begin < 0 ? "" : latex.slice(0, begin);
}

function extractCustomPreamble(
  latex: string,
  settings: ProjectSettings,
  document: SentenceDocument,
): string {
  const source = preambleSource(latex);
  if (!source.trim()) return "";
  // Compare against what the settings and body would generate. Lines Sentence
  // writes itself belong to settings, not to the project: keeping a second copy
  // of a package with different options would make the PDF fail to compile.
  const generated = preambleSource(
    documentToLatex(document, { ...settings, preamble: "" }),
  );
  const generatedLines = new Map<string, number>();
  const generatedPackages = new Set<string>();
  const generatedCommands = new Set<string>();
  const definedName =
    /^\\(?:newcommand|renewcommand|providecommand|def|newfontfamily|newenvironment)\*?\s*\{?\s*\\([a-zA-Z]+)/;
  for (const line of generated.split(/\r?\n/)) {
    const text = line.trim();
    if (!text) continue;
    generatedLines.set(text, (generatedLines.get(text) ?? 0) + 1);
    const packages = text.match(/^\\usepackage(?:\[[^\]]*\])?\{([^}]*)\}/);
    if (packages) {
      for (const name of packages[1].split(",")) {
        if (name.trim()) generatedPackages.add(name.trim());
      }
      continue;
    }
    const defined = text.match(definedName);
    if (defined) {
      // datetime2 style definitions generated for date fields name commands
      // the project preamble may also define; only exact generated lines match.
      if (!defined[1].startsWith("DTM")) generatedCommands.add(defined[1]);
      continue;
    }
    const command = text.match(/^\\([a-zA-Z]+)/);
    // \definecolor names a colour rather than defining a command: only the
    // exact generated header-shade line is Sentence's, and other colour
    // definitions in the project preamble must survive regeneration. The same
    // holds for \let (the generated \today restore) and datetime2 commands.
    // The same goes for a project's own \providecolor and \pagecolor lines:
    // the page colour setting matches its exact generated lines above, so
    // anything else is the project's.
    if (
      command &&
      command[1] !== "definecolor" &&
      command[1] !== "let" &&
      !command[1].startsWith("DTM") &&
      command[1] !== "providecolor" &&
      command[1] !== "pagecolor"
    ) {
      generatedCommands.add(command[1]);
    }
  }

  const custom: string[] = [];
  const sourceLines = source.split(/\r?\n/);
  // A generated-looking line inside a macro body belongs to the macro, so a
  // line that lies entirely inside a brace group must not consume the
  // generated line of the same spelling.
  const maskedLines = maskBraceGroups(source).split(/\r?\n/);
  // A project's own \fancypagestyle block spans lines. The filter below works
  // one line at a time, so copy the whole block once its first line does not
  // match the generated first-page style; otherwise its body could match a
  // generated command and be dropped, leaving a dangling brace.
  let customStyleDepth = 0;
  // A generated definition can span lines (the sentencebox environment), and
  // its body is a brace group like a project macro's. Track how many open
  // braces belong to a generated line: inside those, a line that spells a
  // generated command is still generated and must be consumed.
  let generatedGroupDepth = 0;
  for (const [index, line] of sourceLines.entries()) {
    const text = line.trim();
    if (!text) continue;
    if (customStyleDepth > 0) {
      custom.push(line.trimEnd());
      customStyleDepth = Math.max(0, customStyleDepth + braceDelta(line));
      continue;
    }
    // An older export picked the family with \setmainfont; the family is a
    // package now. Keeping the retired line would re-emit it after the package
    // and pin the old font, so even switching to Default would not take effect.
    if (RETIRED_MAIN_FONT_LINES.has(text)) continue;
    // The class default omits babel, so an explicit load of the chosen
    // language (English included) is still the language setting's own
    // spelling and must not be kept as project preamble: a second load would
    // clash when the language changes.
    const babelLoad = text.match(/^\\usepackage\s*\[([^\]]*)\]\s*\{babel\}$/);
    if (babelLoad && babelLoad[1].trim() === (settings.language ?? "english")) {
      continue;
    }
    if (RETIRED_CITATION_LINES.has(text)) continue;
    const insideGroup = (maskedLines[index] ?? "").trim() === "";
    if (!insideGroup && isGeneratedPageColorLine(text)) continue;
    const count = generatedLines.get(text) ?? 0;
    if (count > 0 && (!insideGroup || generatedGroupDepth > 0)) {
      generatedLines.set(text, count - 1);
      generatedGroupDepth = Math.max(0, generatedGroupDepth + braceDelta(line));
      continue;
    }
    // A line inside a multi-line macro or environment body belongs to the
    // project, even when it spells a generated command.
    if (insideGroup) {
      custom.push(line.trimEnd());
      if (generatedGroupDepth > 0) {
        generatedGroupDepth = Math.max(0, generatedGroupDepth + braceDelta(line));
      }
      continue;
    }
    if (/^\\fancypagestyle\b/.test(text)) {
      custom.push(line.trimEnd());
      customStyleDepth = Math.max(0, braceDelta(line));
      continue;
    }
    // Before multicols, a two-column document was the class option plus this
    // line, because the kernel has no \columnbreak. multicol now supplies the
    // command, and keeping the old definition would override it and turn every
    // column break into a page break, so the former generated line is dropped.
    if (settings.columns === "two" && text === "\\def\\columnbreak{\\newpage}") continue;
    // A hand-written caption setup may carry options the model cannot hold
    // (font=, name=). Keep it as project preamble: the generated line for a
    // moved class was already matched above by exact text, and the generic
    // command filter must not swallow a line the model does not own.
    if (/^\\captionsetup\b/.test(text)) {
      custom.push(line.trimEnd());
      continue;
    }
    // The same for titlesec: a project may redefine a level the gallery does
    // not edit (or one of ours with options the model cannot hold). Only the
    // exporter's exact lines above are generated; the rest is the project's.
    if (/^\\(?:titleformat|titlespacing)\b/.test(text)) {
      custom.push(line.trimEnd());
      continue;
    }
    // A \thefootnote definition the model can hold is rewritten by the
    // exporter; one with an unknown format stays the project's.
    if (isFootnoteDefinitionLine(text)) {
      if (!FOOTNOTE_FORMAT_DEFINITION.test(text)) custom.push(line.trimEnd());
      continue;
    }
    // footmisc's perpage option travels as \PassOptionsToPackage when the
    // project preamble loads footmisc itself, so the model owns that line.
    if (
      settings.footnoteNumberRestart === "eachPage" &&
      /^\\PassOptionsToPackage\s*\{\s*perpage\s*\}\s*\{\s*footmisc\s*\}$/.test(text)
    ) {
      continue;
    }
    // A hand-written caption number format the model cannot adopt (a
    // hierarchical prefix, say) is the project's. The exporter's canonical
    // \renewcommand was already matched by exact text above, and the generic
    // definition filter must not swallow the rest.
    if (
      /^\\(?:renewcommand|newcommand|providecommand|def)\b.*\\the(?:figure|table)\b/.test(
        text,
      )
    ) {
      custom.push(line.trimEnd());
      continue;
    }
    // Only the exporter's exact \setcounter line (consumed above) belongs to
    // caption numbering; any other counter setup in the project preamble is
    // the project's own.
    if (/^\\setcounter\b/.test(text)) {
      custom.push(line.trimEnd());
      continue;
    }
    // The column rule and gap are multicols setup the model holds. The
    // exporter's exact generated lines were consumed above; any other spelling
    // with a point length is still the same setting in a two-column document,
    // while another unit or a one-column document keeps the project's line.
    const columnLength = text.match(
      /^\\setlength\s*\{\s*\\(columnseprule|columnsep)\s*\}\s*\{([^{}]*)\}$/,
    );
    if (columnLength) {
      if (settings.columns === "two" && parsePtValue(columnLength[2]) !== null) continue;
      custom.push(line.trimEnd());
      continue;
    }
    // The exporter's own resource line was consumed above by exact text; any
    // other \addbibresource names a file the project brings, so keep it.
    if (/^\\addbibresource\b/.test(text)) {
      custom.push(line.trimEnd());
      continue;
    }
    // lineno travels on the generated \usepackage line, so a switch typed on a
    // line of its own is the same page setup the settings already hold.
    if (settings.lineNumbers && /^\\(?:linenumbers\*?|nolinenumbers)$/.test(text)) continue;
    // \setcounter is shared by counters the model does not own (secnumdepth,
    // footnote, ...); only the exporter's own tocdepth line was consumed above
    // by exact text, so keep any other counter declaration as project LaTeX.
    if (/^\\setcounter\b/.test(text)) {
      custom.push(line.trimEnd());
      continue;
    }
    const packages = text.match(/^\\usepackage(?:\[([^\]]*)\])?\{([^}]*)\}/);
    if (packages) {
      const names = packages[2].split(",").map((name) => name.trim()).filter(Boolean);
      // A footmisc load the exporter did not write carries project options or
      // belongs to the preamble; keep it whole instead of dropping it by name.
      if (names.length === 1 && names[0] === "footmisc") {
        custom.push(line.trimEnd());
        continue;
      }
      const kept = names.filter((name) => !generatedPackages.has(name));
      if (kept.length === 0) {
        // The caption package carries options (font=, labelfont=) the model
        // cannot hold. Keep the project's own line: the exporter leaves the
        // load to the preamble and writes only its \captionsetup lines. The
        // same holds for threeparttable's note layout options (para,
        // flushleft, online, normal): keep the project's load instead of
        // silently dropping the options.
        if (
          names.length === 1 &&
          (names[0] === "caption" || names[0] === "threeparttable") &&
          packages[1] !== undefined
        ) {
          custom.push(line.trimEnd());
        }
        continue;
      }
      custom.push(
        kept.length === names.length
          ? line.trimEnd()
          : `\\usepackage${packages[1] !== undefined ? `[${packages[1]}]` : ""}{${kept.join(",")}}`,
      );
      continue;
    }
    const defined = text.match(definedName);
    if (defined) {
      // The odd-start recipe is only a default; a project that defines
      // \cleardoublepage itself has its own definition kept and, because the
      // generated line stands before the project preamble, still wins.
      if (
        !generatedCommands.has(defined[1]) ||
        (defined[1] === "cleardoublepage" && text !== ODD_START_PREAMBLE.trim())
      ) {
        custom.push(line.trimEnd());
      }
      continue;
    }
    // The metadata keys were moved into settings before the preamble was
    // compared, so any \hypersetup left here sets hyperref options of the
    // project's own (link colours, bookmarks). That is the project's LaTeX,
    // not a duplicate of the generated block, so it stays even though the
    // command name is generated.
    if (text.startsWith("\\hypersetup")) {
      custom.push(line.trimEnd());
      continue;
    }
    const command = text.match(/^\\([a-zA-Z]+)/);
    if (command && generatedCommands.has(command[1])) continue;
    custom.push(line.trimEnd());
  }
  return custom.join("\n").trim();
}

// Zero-argument macros can be expanded while importing the body, so a `\name{}`
// call typed in the source becomes the text it prints instead of an escaped
// literal. Definitions with parameters are left alone: `#1` has nothing to
// become until the call is seen.
function preambleMacros(preamble: string): Map<string, string> {
  const macros = new Map<string, string>();
  const definitions =
    /\\(?:newcommand|renewcommand|providecommand)\*?\s*(?:\{\s*\\([a-zA-Z]+)\s*\}|\\([a-zA-Z]+))|\\def\s*\\([a-zA-Z]+)/g;
  for (const match of preamble.matchAll(definitions)) {
    const name = match[1] ?? match[2] ?? match[3];
    // Break commands are structure the parser reads, not text macros. Expanding
    // the exporter's own \def\columnbreak{\newpage} would turn every column
    // break in the body into a page break on import.
    if (
      name === "newpage" ||
      name === "columnbreak" ||
      name === "clearpage" ||
      name === "cleardoublepage"
    ) {
      continue;
    }
    let cursor = (match.index ?? 0) + match[0].length;
    const optionalCount = preamble.slice(cursor).match(/^\s*\[(\d*)\]/);
    if (optionalCount) {
      if (Number(optionalCount[1] || "0") > 0) continue;
      cursor += optionalCount[0].length;
      if (/^\s*\[[^\]]*\]/.test(preamble.slice(cursor))) continue;
    }
    const open = preamble.indexOf("{", cursor);
    if (open < 0) continue;
    // A \def body is preceded by its parameter tokens; `#` means it takes
    // arguments, which the body expansion cannot substitute.
    if (preamble.slice(cursor, open).includes("#")) continue;
    const close = findMatchingBrace(preamble, open);
    if (close < 0) continue;
    macros.set(name, preamble.slice(open + 1, close));
  }
  return macros;
}

function expandPreambleMacros(source: string, macros: Map<string, string>): string {
  if (macros.size === 0) return source;
  const expand = (text: string): string => {
    let current = text;
    // A macro may print another defined macro; stop as soon as nothing changes
    // so a self-referencing definition cannot loop forever.
    for (let pass = 0; pass < 8; pass += 1) {
      let changed = false;
      current = current.replace(
        /\\([a-zA-Z]+)(?:\{\s*\})?/g,
        (call, name: string) => {
          const body = macros.get(name);
          if (body === undefined) return call;
          changed = true;
          return body;
        },
      );
      if (!changed) break;
    }
    return current;
  };
  // Verbatim text is printed as typed, so a macro name inside it is not a call.
  return source
    .split(/(\\begin\{verbatim\}[\s\S]*?\\end\{verbatim\}|\\begin\{Verbatim\}[\s\S]*?\\end\{Verbatim\})/)
    .map((part, index) => (index % 2 === 1 ? part : expand(part)))
    .join("");
}

// Text-mode commands that print a word or character. Reading them as the text
// they print keeps the visual document free of control sequences and stops the
// exporter from escaping the leading backslash into \textbackslash{}.
const LATEX_TEXT_COMMANDS: Record<string, string> = {
  LaTeX: "LaTeX",
  TeX: "TeX",
  ldots: "\u2026",
  dots: "\u2026",
  textellipsis: "\u2026",
  textemdash: "\u2014",
  textendash: "\u2013",
  textquoteleft: "\u2018",
  textquoteright: "\u2019",
  textquotedblleft: "\u201c",
  textquotedblright: "\u201d",
  copyright: "\u00a9",
  textcopyright: "\u00a9",
  textregistered: "\u00ae",
  texttrademark: "\u2122",
  textdegree: "\u00b0",
  textmu: "\u00b5",
  textbullet: "\u2022",
  textdagger: "\u2020",
  textdaggerdbl: "\u2021",
  textperiodcentered: "\u00b7",
  textsection: "\u00a7",
  textparagraph: "\u00b6",
  textunderscore: "_",
  textless: "<",
  textgreater: ">",
  textbar: "|",
  textbraceleft: "{",
  textbraceright: "}",
  S: "\u00a7",
  P: "\u00b6",
  ae: "\u00e6",
  AE: "\u00c6",
  oe: "\u0153",
  OE: "\u0152",
  aa: "\u00e5",
  AA: "\u00c5",
  o: "\u00f8",
  O: "\u00d8",
  ss: "\u00df",
  l: "\u0142",
  L: "\u0141",
  i: "\u0131",
  j: "\u0237",
  pounds: "\u00a3",
  textsterling: "\u00a3",
  texteuro: "\u20ac",
  textyen: "\u00a5",
  textcent: "\u00a2",
};

// The symbol palette's commands print the same characters the exporter writes
// for them, so a chosen symbol reads back from the source as itself.
for (const { symbol, command } of TEXT_SYMBOLS) {
  LATEX_TEXT_COMMANDS[command.slice(1)] = symbol;
}

// Commands \escapeLatex uses for characters that cannot appear bare in LaTeX.
// decodeLatexVerbatim reads them back after the inline buffer is flushed.
const ESCAPED_CHARACTER_COMMANDS = new Set([
  "textbackslash",
  "textasciitilde",
  "textasciicircum",
]);

// An accent is a combining mark in Unicode, so it applies to whatever base
// character follows and NFC puts the pair back together as one letter.
const LATEX_ACCENTS: Record<string, string> = {
  "'": "\u0301",
  "`": "\u0300",
  "^": "\u0302",
  '"': "\u0308",
  "~": "\u0303",
  "=": "\u0304",
  ".": "\u0307",
  u: "\u0306",
  v: "\u030c",
  H: "\u030b",
  c: "\u0327",
  k: "\u0328",
  r: "\u030a",
  b: "\u0331",
  d: "\u0323",
};

function latexAccent(source: string, index: number): { text: string; end: number } | null {
  const accent = source[index + 1];
  const mark = LATEX_ACCENTS[accent];
  if (!mark) return null;
  // A letter names the accent as a control word, so TeX ends the name at the
  // first non-letter. `\vspace` is the command `vspace`, not `\v` over an `s`;
  // reading it as an accent would silently turn it into "špace".
  if (/[a-zA-Z]/.test(accent) && /[a-zA-Z]/.test(source[index + 2] ?? "")) return null;
  let cursor = index + 2;
  // `\v s` and `\c c` name the accent with a letter, so the space that ends the
  // control word is not the argument and has to be skipped.
  if (/[a-zA-Z]/.test(accent)) {
    while (cursor < source.length && /[ \t]/.test(source[cursor])) cursor += 1;
  }
  let base: string;
  if (source[cursor] === "{") {
    const close = findMatchingBrace(source, cursor);
    if (close < 0) return null;
    base = source.slice(cursor + 1, close);
    cursor = close + 1;
  } else if (source.startsWith("\\i", cursor) && !/[a-zA-Z]/.test(source[cursor + 2] ?? "")) {
    base = "\u0131";
    cursor += 2;
  } else if (source.startsWith("\\j", cursor) && !/[a-zA-Z]/.test(source[cursor + 2] ?? "")) {
    base = "\u0237";
    cursor += 2;
  } else {
    base = source[cursor] ?? "";
    cursor += 1;
  }
  if (!base) return null;
  if (base === "\\i") base = "\u0131";
  if (base === "\\j") base = "\u0237";
  return { text: (base + mark).normalize("NFC"), end: cursor };
}

function decodeLatexVerbatim(value: string): string {
  return value
    .replace(/\\csname @backslashchar\\endcsname ?/g, "\\")
    .replace(/\\textbackslash\{\}/g, "\\")
    .replace(/\\textasciitilde\{\}/g, "~")
    .replace(/\\textasciicircum\{\}/g, "^")
    .replace(/\\([&%$#_{}])/g, "$1");
}

// The inverse of escapeLatex's special-character idioms and hyphen guard. Raw
// `---` and `--` are TeX's em and en dash ligatures; an empty group between
// hyphens breaks the ligature, so the exporter guards literal hyphen runs and
// adjacent dashes with `{}` and those braces are dropped here.
function decodeLatexPunctuation(value: string): string {
  let decoded = "";
  let endsWithHyphen = false;
  for (let index = 0; index < value.length; index += 1) {
    const remainder = value.slice(index);
    const nonBreakingHyphen = remainder.match(/^\\mbox\{\s*-\s*\}/);
    if (nonBreakingHyphen) {
      decoded += "\u2011";
      endsWithHyphen = false;
      index += nonBreakingHyphen[0].length - 1;
      continue;
    }
    if (remainder.startsWith("\\-")) {
      decoded += "\u00ad";
      endsWithHyphen = false;
      index += 1;
      continue;
    }
    if (value[index] === "-") {
      let end = index;
      while (end < value.length && value[end] === "-") end += 1;
      const count = end - index;
      if (count >= 3) {
        decoded += "\u2014";
        index += 2;
      } else if (count === 2) {
        decoded += "\u2013";
        index += 1;
      } else {
        decoded += "-";
      }
      endsWithHyphen = true;
      continue;
    }
    if (value.startsWith("{}", index) && endsWithHyphen && value[index + 2] === "-") {
      index += 1;
      continue;
    }
    decoded += value[index];
    endsWithHyphen = false;
  }
  return decoded;
}

// Running text keeps LaTeX's `~`, which is a non-breaking space and must not be
// shown as a tilde. URLs and file names are different: a `~` there is part of
// the address, so those arguments are decoded verbatim instead. The inline
// parser has already read dash ligatures and hyphen guards, so it turns the
// punctuation pass off to keep a guarded literal `--` literal.
function decodeLatexText(value: string, punctuation = true): string {
  // `{[}` is the export's guard against \item taking a leading bracket as its
  // optional label; it prints a plain bracket, so it reads back as one.
  const unguarded = value.replace(/\{\[\}/g, "[");
  const decoded = punctuation ? decodeLatexPunctuation(unguarded) : unguarded;
  return decodeLatexVerbatim(
    decoded
      .replace(/~/g, "\u00a0")
      .replace(TEXT_SYMBOL_COMMAND_PATTERN, decodeTextSymbol),
  );
}

// A source footnote is TeX: the braces of a group are grouping and never print,
// while the braces of a command argument (or around a style declaration) belong
// to that markup. The visual note is plain text, so the grouping braces are
// dropped here and a typed brace or tilde stays the character it looks like.
function footnoteSourceText(source: string): string {
  let text = "";
  let index = 0;
  while (index < source.length) {
    // Braces inside a formula are TeX, not grouping: `x^{10}` must keep its
    // braces or the formula changes meaning.
    if (source.startsWith("\\(", index)) {
      const end = source.indexOf("\\)", index + 2);
      const stop = end < 0 ? source.length : end + 2;
      text += source.slice(index, stop);
      index = stop;
      continue;
    }
    if (source[index] === "\\") {
      const command = /^\\(?:[a-zA-Z]+|.)/s.exec(source.slice(index))?.[0] ?? "\\";
      text += command;
      index += command.length;
      continue;
    }
    if (source[index] === "{") {
      const close = findMatchingBrace(source, index);
      if (close > 0) {
        const inner = footnoteSourceText(source.slice(index + 1, close));
        // Braces directly after a command name (or its optional argument, as
        // \textls[250]{...} has) are that command's argument, and a style group
        // is markup the note keeps; any other group is grouping.
        const argument =
          /\\[a-zA-Z]+(?:\[[^\]]*\])?$/.test(text) || parseStyleGroup(inner) !== null;
        // An empty group between hyphens is the exporter's ligature guard:
        // keep it so the punctuation decoder can still tell "-{}-" from "--".
        const hyphenGuard =
          inner === "" &&
          text.endsWith("-") &&
          !text.endsWith("\\-") &&
          source[close + 1] === "-";
        text += argument ? `{${inner}}` : hyphenGuard ? "{}" : inner;
        index = close + 1;
        continue;
      }
    }
    text += source[index];
    index += 1;
  }
  return text;
}

// A footnote note is stored as one plain-text attribute, so the exporter cannot
// tell a dollar typed as currency from a dollar used as a formula delimiter.
// Imported dollar math is therefore rewritten to the explicit \(...\) form,
// which still exports as math, while escaped \$ stays a literal dollar.
function footnoteTextFromLatex(source: string): string {
  return decodeLatexText(
    footnoteSourceText(
      source.replace(/(?<!\\)\$((?:\\.|[^$\\])+)\$(?!\$)/gs, "\\($1\\)"),
    ),
  );
}

// A \label imported inside a footnote is a reference target, not running text.
// The note is one plain-text attribute, so the label reaches the exporter as
// characters; read as text it would be escaped into \textbackslash{}label\{...\}
// and the PDF would print the command while the target disappeared. Hide each
// label behind a sentinel while the note is parsed, then write the command back
// at the same place, so a \ref can still resolve it.
const FOOTNOTE_LABEL = /\\label\s*\{([^{}]*)\}/g;
const FOOTNOTE_LABEL_SENTINEL = /\uE000(\d+)\uE001/g;

function footnoteNoteToLatex(text: string, settings: ProjectSettings): string {
  const labels: string[] = [];
  const masked = text.replace(FOOTNOTE_LABEL, (_match, label: string) => {
    labels.push(latexReferenceTarget(label));
    return `\uE000${labels.length - 1}\uE001`;
  });
  // A note is typed as plain text, so a backslash (a Windows path, say) must
  // read as a character rather than as an unsupported command that aborts the
  // export. Markup an imported note already holds is still parsed as LaTeX.
  return inlineContent(parseInline(masked, false, true).content, settings).replace(
    FOOTNOTE_LABEL_SENTINEL,
    (_match, index: string) => `\\label{${labels[Number(index)]}}`,
  );
}

// A section's own header or footer is emitted at its boundary in the body.
// A blank header clears the inherited one; a blank footer restores the page
// number, matching the document-wide settings' spelling.
function sectionHeaderCommand(text: string, mirrorMargins: boolean): string {
  const position = mirrorMargins ? "LE,RO" : "C";
  return `\\fancyhead[${position}]{${text.trim() ? escapeLatex(text) : ""}}`;
}

function sectionFooterCommand(
  text: string,
  pageField: string,
  pageNumberXOfY: boolean,
): string {
  return text.trim()
    ? `\\fancyfoot[C]{${escapeLatex(text)}${pageNumberXOfY ? `\\quad ${pageField}` : ""}}`
    : `\\fancyfoot[C]{${pageField}}`;
}

// Reverses the document-wide footer spelling: the X-of-Y field follows the
// custom text after \quad, and the bare page field means no custom text.
function footerTextFromArgument(argument: string): string {
  const pageField = "\\thepage\\ of \\pageref{LastPage}";
  if (argument.includes(pageField)) {
    return argument.slice(0, argument.indexOf(pageField)).replace(/\\quad\s*$/, "");
  }
  return argument === "\\thepage" ? "" : argument;
}

function commandArgument(source: string, command: string): string | null {
  // A command name must be whole: \title must not match the \title of
  // \titleformat, whose argument would otherwise become the document title.
  let start = source.indexOf(command);
  while (start >= 0 && /[a-zA-Z]/.test(source[start + command.length] ?? "")) {
    start = source.indexOf(command, start + 1);
  }
  if (start < 0) return null;
  const open = source.indexOf("{", start + command.length);
  if (open < 0) return null;
  let depth = 1;
  for (let index = open + 1; index < source.length; index += 1) {
    if (source[index] === "{" && source[index - 1] !== "\\") depth += 1;
    if (source[index] === "}" && source[index - 1] !== "\\") depth -= 1;
    if (depth === 0) return source.slice(open + 1, index);
  }
  return null;
}

// The argument of a command that is always braced, read with balanced braces.
// A [^}]* run would end at an escaped \} and cut a value such as a keyword list
// in half; the regex only finds the calls, the brace scan reads them.
function bracedCommandArgument(source: string, command: string): string | null {
  const pattern = new RegExp(`\\\\${command}\\s*\\{`, "g");
  for (const match of source.matchAll(pattern)) {
    const open = (match.index ?? 0) + match[0].length - 1;
    const close = findMatchingBrace(source, open);
    if (close > open) return source.slice(open + 1, close);
  }
  return null;
}

// Remove every call of a command together with its balanced argument.
function stripBracedCommand(source: string, command: string): string {
  const pattern = new RegExp(`\\\\${command}\\s*\\{`, "g");
  let result = "";
  let index = 0;
  for (const match of source.matchAll(pattern)) {
    const start = match.index ?? 0;
    const open = start + match[0].length - 1;
    const close = findMatchingBrace(source, open);
    if (close < 0) continue;
    result += source.slice(index, start);
    index = close + 1;
  }
  return result + source.slice(index);
}

function findMatchingBrace(source: string, openIndex: number): number {
  let depth = 0;
  for (let index = openIndex; index < source.length; index += 1) {
    if (source[index] === "{" && source[index - 1] !== "\\") depth += 1;
    if (source[index] === "}" && source[index - 1] !== "\\") {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

// A symbol mark (one that is not a plain counter value) is exported as two
// local \thefootnote redefinitions around the \footnotemark/\footnotetext
// pair. Read the exporter's own two-group spelling back into one footnote so
// its mark survives a round trip instead of hitting the unsupported-command
// error on \renewcommand.
function parseCustomMarkFootnoteGroup(
  source: string,
  index: number,
): { mark: string; text: string; end: number } | null {
  const prefix = /^\{\s*(?:\\protect\s*)?\\renewcommand\{\\thefootnote\}\{/.exec(
    source.slice(index),
  );
  if (!prefix) return null;
  const markOpen = index + prefix[0].length - 1;
  const markClose = findMatchingBrace(source, markOpen);
  if (markClose < 0) return null;
  const firstTail = /^\s*(?:\\protect\s*)?\\footnotemark\[0\]\}/.exec(
    source.slice(markClose + 1),
  );
  if (!firstTail) return null;
  let cursor = markClose + 1 + firstTail[0].length;
  const secondPrefix = /^\{\s*(?:\\protect\s*)?\\renewcommand\{\\thefootnote\}\{/.exec(
    source.slice(cursor),
  );
  if (!secondPrefix) return null;
  const secondMarkOpen = cursor + secondPrefix[0].length - 1;
  const secondMarkClose = findMatchingBrace(source, secondMarkOpen);
  if (secondMarkClose < 0) return null;
  const secondTail = /^\s*(?:\\protect\s*)?\\footnotetext\[0\]\{/.exec(
    source.slice(secondMarkClose + 1),
  );
  if (!secondTail) return null;
  const bodyOpen = secondMarkClose + 1 + secondTail[0].length - 1;
  const bodyClose = findMatchingBrace(source, bodyOpen);
  if (bodyClose < 0) return null;
  const end = bodyClose + 1;
  if (source[end] !== "}") return null;
  const firstMark = source.slice(markOpen + 1, markClose);
  const secondMark = source.slice(secondMarkOpen + 1, secondMarkClose);
  if (firstMark !== secondMark) return null;
  const mark = decodeLatexVerbatim(firstMark);
  if (!mark) return null;
  return {
    mark,
    text: footnoteTextFromLatex(source.slice(bodyOpen + 1, bodyClose)),
    end: end + 1,
  };
}

// Replace brace groups with spaces, keeping line breaks. A declaration written
// inside a macro body belongs to that macro, so reading a preamble-level layout
// declaration must not look into the groups (and the generated-line comparison
// that preserves the preamble must not consume the macro's line).
function maskBraceGroups(source: string): string {
  let masked = "";
  let index = 0;
  while (index < source.length) {
    if (source[index] !== "{" || source[index - 1] === "\\") {
      masked += source[index];
      index += 1;
      continue;
    }
    const close = findMatchingBrace(source, index);
    if (close < 0) {
      masked += source.slice(index);
      break;
    }
    masked += source.slice(index, close + 1).replace(/[^\n]/g, " ");
    index = close + 1;
  }
  return masked;
}

function parseStyleGroup(inner: string): { mark: DocumentMark; body: string } | null {
  const decl = inner.match(
    /^\\(sentenceTimes|sentenceArial|sentenceCourier|sentencePalatino|sffamily|ttfamily)\s*([\s\S]*)$/,
  );
  if (decl) {
    const family = FONT_BY_LATEX[decl[1]];
    if (family) return { mark: { type: "fontFamily", attrs: { family } }, body: decl[2] };
    return null;
  }
  const selected = inner.match(/^\\fontfamily\{([a-z0-9]+)\}\\selectfont\s*([\s\S]*)$/);
  if (selected) {
    const family = FONT_BY_LATEX[selected[1]];
    if (family) return { mark: { type: "fontFamily", attrs: { family } }, body: selected[2] };
    return null;
  }
  const colored = inner.match(/^\\color\{([a-zA-Z]+)\}\s*([\s\S]*)$/);
  if (colored) {
    const hex = COLOR_BY_LATEX[colored[1]];
    if (hex) return { mark: { type: "color", attrs: { color: hex } }, body: colored[2] };
    return null;
  }
  const sized = inner.match(/^\\(small|large|Large|LARGE|huge|Huge|tiny)\s*([\s\S]*)$/);
  if (sized) return { mark: { type: "fontSize", attrs: { size: sized[1] } }, body: sized[2] };
  return null;
}

interface InlineParseResult {
  content: DocumentNode[];
}

function parseInline(
  source: string,
  dollarMath = true,
  literalCommands = false,
): InlineParseResult {
  const content: DocumentNode[] = [];
  let index = 0;
  let buffer = "";

  const flush = (marks?: DocumentMark[]) => {
    if (!buffer) return;
    content.push({
      type: "text",
      // A note is plain text: `~` there is the tilde the user typed, not a
      // non-breaking space, and a line break is not TeX spacing either.
      text: literalCommands ? decodeLatexVerbatim(buffer) : decodeLatexText(buffer, false),
      ...(marks?.length ? { marks } : {}),
    });
    buffer = "";
  };

  while (index < source.length) {
    const remainder = source.slice(index);

    if (!literalCommands) {
      const customMark = parseCustomMarkFootnoteGroup(source, index);
      if (customMark) {
        flush();
        content.push({
          type: "footnote",
          attrs: { text: customMark.text, mark: customMark.mark },
        });
        index = customMark.end;
        continue;
      }
    }

    // A date field is either the class's \today or a chosen format selected
    // around datetime2's \DTMnow. The style name carries the format, so the
    // round trip keeps the format instead of freezing today's date.
    const styledDateMatch = remainder.match(
      /^\{\\DTMsetstyle\{([a-zA-Z0-9]+)\}\\DTMnow\}/,
    );
    if (styledDateMatch) {
      flush();
      const format = formatFromDateFieldStyleName(styledDateMatch[1]) ?? "";
      content.push({ type: "dateField", attrs: { format } });
      index += styledDateMatch[0].length;
      continue;
    }
    const unbracedStyledDateMatch = remainder.match(
      /^\\DTMsetstyle\{([a-zA-Z0-9]+)\}\\DTMnow/,
    );
    if (unbracedStyledDateMatch) {
      flush();
      const format = formatFromDateFieldStyleName(unbracedStyledDateMatch[1]) ?? "";
      content.push({ type: "dateField", attrs: { format } });
      index += unbracedStyledDateMatch[0].length;
      continue;
    }
    const todayMatch = remainder.match(/^\\today(?![a-zA-Z])/);
    if (todayMatch) {
      flush();
      content.push({ type: "dateField", attrs: { format: "" } });
      index += todayMatch[0].length;
      continue;
    }
    const dateNowMatch = remainder.match(/^\\DTMnow(?![a-zA-Z])/);
    if (dateNowMatch) {
      flush();
      content.push({ type: "dateField", attrs: { format: "" } });
      index += dateNowMatch[0].length;
      continue;
    }

    // A bordered inline picture is the exporter's framed \includegraphics
    // group. It is read before the generic brace group, which would treat the
    // \setlength and \fbox settings as an unsupported command.
    const borderedImageMatch = remainder.match(PICTURE_BORDER_INLINE_SOURCE);
    if (borderedImageMatch) {
      const graphicStart = index + borderedImageMatch[0].length;
      const graphicMatch = source
        .slice(graphicStart)
        .match(/^\\includegraphics(?:\[([^\]]*)\])?\{([^}]*)\}/);
      const afterGraphic = graphicStart + (graphicMatch?.[0].length ?? 0);
      if (graphicMatch && source.startsWith("}}", afterGraphic)) {
        flush();
        let cursor = afterGraphic + 2;
        let alt = "";
        const altComment = source
          .slice(cursor)
          .match(/^[ \t]*% Sentence alt: ([^\r\n]*)\r?\n?/);
        if (altComment) {
          // The alt comment is raw text, so it carries no escapes or guards.
          alt = decodeLatexText(altComment[1].trim(), false);
          cursor += altComment[0].length;
        }
        const fileName = decodeLatexVerbatim(graphicMatch[2]);
        content.push({
          type: "inlineImage",
          attrs: {
            src: fileName,
            path: fileName,
            ...imageCropAttrs(graphicMatch[1] ?? ""),
            ...pictureBorderAttrs(borderedImageMatch[1], borderedImageMatch[2]),
            ...(alt ? { alt } : {}),
          },
        });
        index = cursor;
        continue;
      }
    }
    const plainFboxImageMatch = remainder.match(
      /^\\fbox\{\\includegraphics(?:\[([^\]]*)\])?\{([^}]*)\}\}/,
    );
    if (plainFboxImageMatch) {
      flush();
      let cursor = index + plainFboxImageMatch[0].length;
      let alt = "";
      const altComment = source.slice(cursor).match(/^[ \t]*% Sentence alt: ([^\r\n]*)\r?\n?/);
      if (altComment) {
        alt = decodeLatexText(altComment[1].trim(), false);
        cursor += altComment[0].length;
      }
      const fileName = decodeLatexVerbatim(plainFboxImageMatch[2]);
      content.push({
        type: "inlineImage",
        attrs: {
          src: fileName,
          path: fileName,
          borderWidth: DEFAULT_PICTURE_BORDER_WIDTH,
          ...imageCropAttrs(plainFboxImageMatch[1] ?? ""),
          ...(alt ? { alt } : {}),
        },
      });
      index = cursor;
      continue;
    }

    // A brace group is TeX grouping, not text: `The {NASA} study` prints
    // without braces. Reading it as literal characters would export it as
    // `The \{NASA\} study` and print the braces. Reading the group's contents
    // keeps any markup it holds and drops the invisible braces. A brace that
    // should print reaches here only as the escaped `\{`, which has a backslash
    // in front and so never starts a group.
    if (source[index] === "{" && source[index - 1] !== "\\") {
      const close = findMatchingBrace(source, index);
      if (close > 0) {
        const style = parseStyleGroup(source.slice(index + 1, close));
        if (style) {
          flush();
          for (const node of parseInline(style.body, dollarMath, literalCommands).content) {
            node.marks = [...(node.marks ?? []), style.mark];
            content.push(node);
          }
          index = close + 1;
          continue;
        }
        // A note field is plain text, so its braces are characters the user
        // typed and print like any other; only a style group is markup there.
        if (!literalCommands) {
          const nested = parseInline(
            source.slice(index + 1, close),
            dollarMath,
            literalCommands,
          ).content;
          // A plain group stays part of the running text, so `{[}draft]` reads
          // back as one string instead of being split around the dropped braces.
          if (nested.every((node) => node.type === "text" && !node.marks?.length)) {
            buffer += nested.map((node) => node.text ?? "").join("");
          } else {
            flush();
            content.push(...nested);
          }
          index = close + 1;
          continue;
        }
      }
    }

    const colorboxMatch = remainder.match(/^\\colorbox\{([a-zA-Z]+)\}\{/);
    if (colorboxMatch) {
      const open = index + colorboxMatch[0].length - 1;
      const close = findMatchingBrace(source, open);
      const hex = close > 0 ? HIGHLIGHT_BY_LATEX[colorboxMatch[1]] : null;
      if (close > 0 && hex) {
        flush();
        for (const node of parseInline(
          source.slice(open + 1, close),
          dollarMath,
          literalCommands,
        ).content) {
          node.marks = [
            ...(node.marks ?? []),
            { type: "highlight", attrs: { color: hex } },
          ];
          content.push(node);
        }
        index = close + 1;
        continue;
      }
    }

    const markMatch = remainder.match(
      /^\\(textbf|textit|emph|underline|sout|texttt|textsuperscript|textsubscript|textsc|textls|MakeUppercase)(?:\[(-?\d+)\])?\{/,
    );
    if (markMatch) {
      flush();
      const command = markMatch[1];
      let depth = 1;
      let cursor = index + markMatch[0].length;
      const start = cursor;
      while (cursor < source.length && depth > 0) {
        if (source[cursor] === "{" && source[cursor - 1] !== "\\") depth += 1;
        if (source[cursor] === "}" && source[cursor - 1] !== "\\") depth -= 1;
        cursor += 1;
      }
      const inner = source.slice(start, cursor - 1);
      const nested = parseInline(inner, dollarMath, literalCommands).content;
      const markType: Record<string, string> = {
        textbf: "bold",
        textit: "italic",
        emph: "italic",
        underline: "underline",
        sout: "strike",
        texttt: "code",
        textsuperscript: "superscript",
        textsubscript: "subscript",
        textsc: "smallCaps",
        textls: "letterSpacing",
        MakeUppercase: "allCaps",
      };
      // \textls takes an optional tracking amount in thousandths of an em;
      // keeping it on the mark means a hand-written amount round-trips. The
      // attribute stays present (null for the default) because that is the
      // shape the editor gives the mark, so a saved document round-trips whole.
      const mark: DocumentMark =
        command === "textls"
          ? { type: markType[command], attrs: { amount: markMatch[2] ?? null } }
          : { type: markType[command] };
      for (const node of nested) {
        node.marks = [...(node.marks ?? []), mark];
        content.push(node);
      }
      index = cursor;
      continue;
    }

    const hrefMatch = remainder.match(/^\\href\s*\{/);
    if (hrefMatch) {
      const urlOpen = index + hrefMatch[0].length - 1;
      const urlClose = findMatchingBrace(source, urlOpen);
      const textOpen = urlClose > 0 ? source.indexOf("{", urlClose + 1) : -1;
      const textClose = textOpen > 0 ? findMatchingBrace(source, textOpen) : -1;
      if (
        urlClose > 0 &&
        textClose > 0 &&
        !source.slice(urlClose + 1, textOpen).trim()
      ) {
        flush();
        const linkMark: DocumentMark = {
          type: "link",
          attrs: { href: decodeLatexVerbatim(source.slice(urlOpen + 1, urlClose)) },
        };
        for (const node of parseInline(
          source.slice(textOpen + 1, textClose),
          dollarMath,
          literalCommands,
        ).content) {
          node.marks = [...(node.marks ?? []), linkMark];
          content.push(node);
        }
        index = textClose + 1;
        continue;
      }
    }

    const forwardAnchorMatch = remainder.match(
      /^(?:\\protect\s*)?\\expandafter\\usebox\\csname\s+sentencebm:([^\s{}\\]+)\\endcsname(?:\{\})?/,
    );
    if (forwardAnchorMatch) {
      flush();
      const name = latexBookmarkKey(forwardAnchorMatch[1]);
      if (name) content.push({ type: "bookmark", attrs: { name } });
      index += forwardAnchorMatch[0].length;
      continue;
    }

    const texorpdfMatch = remainder.match(/^\\texorpdfstring\s*\{/);
    if (texorpdfMatch) {
      const typesetOpen = index + texorpdfMatch[0].length - 1;
      const typesetClose = findMatchingBrace(source, typesetOpen);
      const pdfOpen = typesetClose > 0 ? source.indexOf("{", typesetClose + 1) : -1;
      const pdfClose = pdfOpen > 0 ? findMatchingBrace(source, pdfOpen) : -1;
      if (
        typesetClose > 0 &&
        pdfClose > 0 &&
        !source.slice(typesetClose + 1, pdfOpen).trim()
      ) {
        flush();
        content.push(
          ...parseInline(
            source.slice(typesetOpen + 1, typesetClose),
            dollarMath,
            literalCommands,
          ).content,
        );
        index = pdfClose + 1;
        continue;
      }
    }

    const targetMatch = remainder.match(/^(?:\\protect\s*)?\\hypertarget\s*\{/);
    if (targetMatch) {
      const nameOpen = index + targetMatch[0].length - 1;
      const nameClose = findMatchingBrace(source, nameOpen);
      const bodyOpen = nameClose > 0 ? source.indexOf("{", nameClose + 1) : -1;
      const bodyClose = bodyOpen > 0 ? findMatchingBrace(source, bodyOpen) : -1;
      if (
        nameClose > 0 &&
        bodyClose > 0 &&
        !source.slice(nameClose + 1, bodyOpen).trim()
      ) {
        flush();
        const name = latexBookmarkKey(
          decodeLatexVerbatim(source.slice(nameOpen + 1, nameClose)),
        );
        if (name) content.push({ type: "bookmark", attrs: { name } });
        const inner = source.slice(bodyOpen + 1, bodyClose);
        if (inner.trim()) {
          content.push(...parseInline(inner, dollarMath, literalCommands).content);
        }
        index = bodyClose + 1;
        continue;
      }
    }

    const hyperlinkMatch = remainder.match(/^\\hyperlink\s*\{/);
    if (hyperlinkMatch) {
      const targetOpen = index + hyperlinkMatch[0].length - 1;
      const targetClose = findMatchingBrace(source, targetOpen);
      const textOpen = targetClose > 0 ? source.indexOf("{", targetClose + 1) : -1;
      const textClose = textOpen > 0 ? findMatchingBrace(source, textOpen) : -1;
      if (
        targetClose > 0 &&
        textClose > 0 &&
        !source.slice(targetClose + 1, textOpen).trim()
      ) {
        flush();
        const key = latexBookmarkKey(
          decodeLatexVerbatim(source.slice(targetOpen + 1, targetClose)),
        );
        const linkMark: DocumentMark = { type: "link", attrs: { href: `#${key}` } };
        for (const node of parseInline(
          source.slice(textOpen + 1, textClose),
          dollarMath,
          literalCommands,
        ).content) {
          node.marks = [...(node.marks ?? []), linkMark];
          content.push(node);
        }
        index = textClose + 1;
        continue;
      }
    }

    if (source[index] === "\\" && source[index + 1] === "$") {
      buffer += "\\$";
      index += 2;
      continue;
    }

    const mathMatch = remainder.match(/^\\\((.*?)\\\)/s);
    if (mathMatch) {
      flush();
      content.push({ type: "mathInline", attrs: { latex: mathMatch[1] } });
      index += mathMatch[0].length;
      continue;
    }

    // Math may continue on the next line (a block never contains a blank line),
    // so a dollar-delimited formula must not stop at the line break the way
    // running text does.
    const dollarMathMatch = dollarMath && remainder.match(/^\$((?:\\.|[^$\\])+)\$(?!\$)/s);
    if (dollarMathMatch) {
      flush();
      content.push({ type: "mathInline", attrs: { latex: dollarMathMatch[1] } });
      index += dollarMathMatch[0].length;
      continue;
    }

    const citeMatch = remainder.match(
      /^\\(autocite|parencite|textcite|cite[a-zA-Z]*)(?:\[([^\]]*)\])?\{([^}]*)\}/,
    );
    if (citeMatch) {
      flush();
      content.push({
        type: "citation",
        attrs: {
          key: citationKeys(citeMatch[3]).join(","),
          ...(citeMatch[2] === undefined ? {} : { note: citeMatch[2] }),
          ...(citeMatch[1] === "autocite" ? {} : { command: citeMatch[1] }),
        },
      });
      index += citeMatch[0].length;
      continue;
    }

    // \url{...} is the address itself as the text, unlike \href{url}{text}.
    const urlMatch = remainder.match(/^\\url\{([^}]*)\}/);
    if (urlMatch) {
      flush();
      const address = decodeLatexVerbatim(urlMatch[1]);
      content.push({
        type: "text",
        text: address,
        marks: [{ type: "link", attrs: { href: address } }],
      });
      index += urlMatch[0].length;
      continue;
    }

    // A custom-mark footnote is a \footnotemark/\footnotetext pair; both
    // commands must carry the same mark or the source cannot be one node.
    const markPairMatch = remainder.match(
      /^(?:\\protect\s*)?\\footnotemark\[([^\]]*)\][ \t\r\n]*(?:\\protect\s*)?\\footnotetext\[([^\]]*)\]\{/,
    );
    if (markPairMatch && markPairMatch[1] === markPairMatch[2]) {
      const open = index + markPairMatch[0].length - 1;
      const close = findMatchingBrace(source, open);
      const mark = decodeLatexVerbatim(markPairMatch[1]);
      if (close > 0 && mark) {
        flush();
        content.push({
          type: "footnote",
          attrs: {
            text: footnoteTextFromLatex(source.slice(open + 1, close)),
            mark,
          },
        });
        index = close + 1;
        continue;
      }
    }

    const footnoteMatch = remainder.match(/^(?:\\protect\s*)?\\footnote(?:\[([^\]]*)\])?\{/);
    if (footnoteMatch) {
      const open = index + footnoteMatch[0].length - 1;
      const close = findMatchingBrace(source, open);
      if (close > 0) {
        flush();
        content.push({
          type: "footnote",
          attrs: {
            text: footnoteTextFromLatex(source.slice(open + 1, close)),
            ...(footnoteMatch[1] === undefined ? {} : { number: footnoteMatch[1] }),
          },
        });
        index = close + 1;
        continue;
      }
    }

    const endnoteMatch = remainder.match(/^(?:\\protect\s*)?\\endnote(?:\[([^\]]*)\])?\{/);
    if (endnoteMatch) {
      const open = index + endnoteMatch[0].length - 1;
      const close = findMatchingBrace(source, open);
      if (close > 0) {
        flush();
        content.push({
          type: "endnote",
          attrs: {
            text: footnoteTextFromLatex(source.slice(open + 1, close)),
            ...(endnoteMatch[1] === undefined ? {} : { number: endnoteMatch[1] }),
          },
        });
        index = close + 1;
        continue;
      }
    }

    const indexMatch = remainder.match(/^\\index\s*\{/);
    if (indexMatch) {
      const open = index + indexMatch[0].length - 1;
      const close = findMatchingBrace(source, open);
      if (close > 0) {
        flush();
        content.push({
          type: "indexEntry",
          attrs: { term: decodeLatexText(source.slice(open + 1, close)) },
        });
        index = close + 1;
        continue;
      }
    }

    const refMatch = remainder.match(/^\\(ref|eqref|cref|Cref|autoref)\s*\{([^}]*)\}/);
    if (refMatch) {
      flush();
      content.push({
        type: "crossReference",
        attrs: {
          label: refMatch[2].trim(),
          ...(refMatch[1] === "ref" ? {} : { command: refMatch[1] }),
        },
      });
      index += refMatch[0].length;
      continue;
    }

    const inlineImageMatch = remainder.match(/^\\includegraphics(?:\[([^\]]*)\])?\{([^}]*)\}/);
    if (inlineImageMatch) {
      flush();
      const fileName = decodeLatexVerbatim(inlineImageMatch[2]);
      let cursor = index + inlineImageMatch[0].length;
      let alt = "";
      const altComment = source.slice(cursor).match(/^[ \t]*% Sentence alt: ([^\r\n]*)\r?\n?/);
      if (altComment) {
        // The alt comment is raw text, so it carries no escapes or guards.
        alt = decodeLatexText(altComment[1].trim(), false);
        cursor += altComment[0].length;
      }
      const rotation = imageRotation(inlineImageMatch[1] ?? "");
      content.push({
        type: "inlineImage",
        attrs: {
          src: fileName,
          path: fileName,
          ...(alt ? { alt } : {}),
          ...imageCropAttrs(inlineImageMatch[1] ?? ""),
          ...(rotation !== null ? { rotation } : {}),
        },
      });
      index = cursor;
      continue;
    }

    if (remainder.startsWith("\\\\")) {
      flush();
      content.push({ type: "hardBreak" });
      index += 2;
      continue;
    }

    if (!literalCommands) {
      const nonBreakingHyphen = remainder.match(/^\\mbox\{\s*-\s*\}/);
      if (nonBreakingHyphen) {
        buffer += "\u2011";
        index += nonBreakingHyphen[0].length;
        continue;
      }
      if (remainder.startsWith("\\-")) {
        buffer += "\u00ad";
        index += 2;
        continue;
      }
    }

    if (source[index] === "\\") {
      const accent = latexAccent(source, index);
      if (accent) {
        buffer += accent.text;
        index = accent.end;
        continue;
      }
      const commandMatch = remainder.match(/^\\([a-zA-Z]+)/);
      const printed = commandMatch ? LATEX_TEXT_COMMANDS[commandMatch[1]] : undefined;
      if (commandMatch && printed !== undefined) {
        let cursor = index + commandMatch[0].length;
        if (source.startsWith("{}", cursor)) cursor += 2;
        buffer += printed;
        index = cursor;
        continue;
      }
      // escapeLatex's escaped characters are decoded once the buffer is
      // flushed, so keep the command whole: reading its `{}` as a TeX group
      // would leave a bare `\textbackslash` that gains an escape layer each
      // time the source is applied.
      if (commandMatch && ESCAPED_CHARACTER_COMMANDS.has(commandMatch[1])) {
        let cursor = index + commandMatch[0].length;
        if (source.startsWith("{}", cursor)) cursor += 2;
        buffer += `\\${commandMatch[1]}{}`;
        index = cursor;
        continue;
      }
      // A control word this parser does not know cannot be kept in the visual
      // model: exporting it as text would escape the backslash and change what
      // the PDF prints (or, for letter accents, silently turn the command into
      // accented text). Report it the way an unsupported environment is. A note
      // field is plain text, though, so there it is just the characters typed.
      if (commandMatch) {
        if (literalCommands) {
          buffer += commandMatch[0];
          index += commandMatch[0].length;
          continue;
        }
        throw new Error(`Invalid LaTeX: unsupported command "\\${commandMatch[1]}".`);
      }
    }

    if (!literalCommands) {
      if (source.startsWith("---", index)) {
        buffer += "\u2014";
        index += 3;
        continue;
      }
      if (source.startsWith("--", index)) {
        buffer += "\u2013";
        index += 2;
        continue;
      }
    }

    buffer += source[index];
    index += 1;
  }
  flush();
  return { content };
}

const LIST_ENVIRONMENTS: Record<string, "bulletList" | "orderedList"> = {
  itemize: "bulletList",
  enumerate: "orderedList",
};

// An item can hold a nested itemize/enumerate, or the nested tabular the export
// writes for a list inside a table cell. Both are blocks, not text, so the
// item's surrounding text has to be split around them.
const NESTED_LIST_TOKEN =
  /\\begin\{(itemize|enumerate)\}|\\begin\{tabular\}\[[tbc]\]\{@\{\}l@\{\}\}|\\end\{(itemize|enumerate)\}|\\end\{tabular\}/g;

function nestedListSpans(
  body: string,
): Array<{ start: number; end: number; type: "bulletList" | "orderedList"; inCell?: boolean }> {
  const spans: Array<{
    start: number;
    end: number;
    type: "bulletList" | "orderedList";
    inCell?: boolean;
  }> = [];
  const stack: string[] = [];
  let start = 0;
  let type: "bulletList" | "orderedList" = "bulletList";
  let inCell = false;
  for (const match of body.matchAll(NESTED_LIST_TOKEN)) {
    const index = match.index ?? 0;
    const token = match[0];
    if (token.startsWith("\\begin")) {
      const name = match[1] ?? "list-tabular";
      if (stack.length === 0) {
        start = index;
        inCell = name === "list-tabular";
        type = inCell ? "bulletList" : LIST_ENVIRONMENTS[name];
      }
      stack.push(name);
      continue;
    }
    const name = match[2] ?? "list-tabular";
    // A plain tabular typed in an item is not a list, so only the innermost
    // environment of the same kind closes the span.
    if (stack[stack.length - 1] !== name) continue;
    stack.pop();
    if (stack.length === 0) {
      spans.push({
        start,
        end: index + token.length,
        type,
        ...(inCell ? { inCell: true } : {}),
      });
    }
  }
  return spans;
}

// A quote or a list item can hold a display equation. It is a block node like
// any other block, so the surrounding text must be split around it; otherwise
// parseInline reads the environment as literal text and it is escaped on export.
const DISPLAY_MATH_BODY =
  /\\begin\{equation(\*?)\}\s*([\s\S]*?)\s*\\end\{equation\1\}|\\\[\s*([\s\S]*?)\s*\\\]|\$\$\s*([\s\S]*?)\s*\$\$/;

// A hand-written align or gather block is display math too, but its `&` and
// `\\` row syntax is only valid inside that same environment. Keep the
// environment name with the math block so it is editable and written back
// verbatim instead of being read as paragraph text and escaped on export.
const MATH_BLOCK_ENVIRONMENTS = ["align", "align*", "alignat", "alignat*", "gather", "gather*", "eqnarray", "eqnarray*"];

// Environments the parser turns into a node. A block that opens with any other
// environment would be read as paragraph text and escaped on export, so an
// Apply has to report it instead of silently rewriting the user's LaTeX.
const SUPPORTED_ENVIRONMENTS = new Set([
  "abstract",
  "align",
  "align*",
  "alignat",
  "alignat*",
  "center",
  "document",
  "enumerate",
  "equation",
  "equation*",
  "eqnarray",
  "eqnarray*",
  "figure",
  "figure*",
  "flushleft",
  "flushright",
  "gather",
  "gather*",
  "itemize",
  "longtable",
  "quote",
  "sentencebox",
  "table",
  "table*",
  "tabular",
  "tabularx",
  "tabbing",
  "verbatim",
  "Verbatim",
]);

function assertSupportedEnvironment(text: string): void {
  const match = text.trim().match(/^\\begin\{([a-zA-Z*]+)\}/);
  if (!match || SUPPORTED_ENVIRONMENTS.has(match[1])) return;
  throw new Error(`Invalid LaTeX: unsupported environment "${match[1]}".`);
}

// A blank line inside math ends the paragraph before the closing delimiter, so
// the environment would never compile. Math has no paragraph break anyway: join
// the body back onto fewer lines instead of writing the blank line out again.
function normaliseMathBody(body: string): string {
  return body.replace(/\r?\n(?:[ \t]*\r?\n)+/g, "\n").trim();
}

// A \label inside a display equation is a cross-reference target, not part of
// the formula, so the model keeps it on the node and the preview/body stays
// free of it.
function splitMathLabel(body: string): { latex: string; label?: string } {
  const match = body.match(/\\label\s*\{([^{}]*)\}/);
  if (!match) return { latex: body };
  const label = latexReferenceTarget(match[1].trim());
  const latex = normaliseMathBody(
    body.replace(/\\label\s*\{[^{}]*\}/g, "").replace(/[ \t]+\n/g, "\n"),
  );
  return label ? { latex, label } : { latex };
}

function parseMathEnvironmentBlock(block: string): { environment: string; body: string } | null {
  const match = block.match(/^\\begin\{([a-zA-Z]+\*?)\}\s*([\s\S]*?)\s*\\end\{\1\}$/);
  if (!match || !MATH_BLOCK_ENVIRONMENTS.includes(match[1])) return null;
  // eqnarray is deprecated and no renderer supports it; align is its replacement
  // and takes the same rows, so importing one writes the other.
  const environment = match[1].startsWith("eqnarray")
    ? match[1].endsWith("*")
      ? "align*"
      : "align"
    : match[1];
  return { environment, body: normaliseMathBody(match[2]) };
}

// Display math in all its spellings becomes the same mathBlock node. The
// alignment is the surrounding center/flushleft/flushright wrapper, which the
// parser sets on the node so the exporter can write it back.
function mathBlockFromSource(source: string, textAlign?: string): DocumentNode | null {
  const alignment: Record<string, string> = textAlign ? { textAlign } : {};
  const environment = parseMathEnvironmentBlock(source);
  if (environment) {
    const label = /\\label\{([^}]*)\}/.exec(environment.body)?.[1]?.trim();
    const body = environment.body
      .replace(/\\label\{[^}]*\}/g, "")
      .replace(/\\nonumber(?![a-zA-Z])/g, "")
      .replace(/[ \t]+/g, " ")
      .trim();
    return {
      type: "mathBlock",
      attrs: {
        latex: body,
        environment: environment.environment,
        numbered: false,
        ...(label ? { label: latexReferenceTarget(label) } : {}),
        ...alignment,
      },
    };
  }
  // Both delimiters are unnumbered, so they round-trip through the same
  // mathBlock node as an equation* environment.
  const displayMath =
    source.match(/^\\\[\s*([\s\S]*?)\s*\\\]$/) ??
    source.match(/^\$\$\s*([\s\S]*?)\s*\$\$$/);
  if (displayMath) {
    return {
      type: "mathBlock",
      attrs: { latex: normaliseMathBody(displayMath[1]), numbered: false, ...alignment },
    };
  }
  const equation = source.match(
    /^\\begin\{equation(\*?)\}\s*([\s\S]*?)\s*\\end\{equation\1\}$/,
  );
  if (equation) {
    const split = splitMathLabel(normaliseMathBody(equation[2]));
    return {
      type: "mathBlock",
      attrs: {
        latex: split.latex,
        numbered: equation[1] !== "*",
        ...(split.label ? { label: split.label } : {}),
        ...alignment,
      },
    };
  }
  return null;
}

// The equation dialog accepts a bare body as well as a complete display-math
// environment. Store a complete environment with the environment and numbering
// it declares, so the exporter writes it back once instead of wrapping it in a
// second equation environment that amsmath rejects.
export function displayMathSourceAttributes(
  source: string,
): { latex: string; environment: string; numbered: boolean; label?: string } | null {
  const node = mathBlockFromSource(source);
  if (!node) return null;
  const attrs = node.attrs ?? {};
  const label = typeof attrs.label === "string" && attrs.label ? attrs.label : null;
  return {
    latex: typeof attrs.latex === "string" ? attrs.latex : source,
    environment: typeof attrs.environment === "string" ? attrs.environment : "",
    numbered: attrs.numbered === true,
    ...(label ? { label } : {}),
  };
}

// A figure placed in a quote or a list item is exported as a nested figure
// environment. Like display math it is a block, so the surrounding text has to
// be split around it: read as paragraph text, \begin, \caption and \end turn
// into accent characters and the picture is demoted to an inline image.
const FIGURE_BLOCK_BODY =
  /\\begin\{figure\*?\}(?:\[[^\]]*\])?[\s\S]*?\\includegraphics(?:\[[^\]]*\])?\{[^}]*\}[\s\S]*?\\end\{figure\*?\}/;

// A wrapped figure is the exporter's own spelling: the side, one of the wrap
// widths the toolbar offers, and a caption inside the environment. A
// hand-written wrapfigure that says more (a line count, an overhang, another
// unit or a width the control cannot show) has no model to land on and is kept
// verbatim instead of being rewritten to a different shape.
const WRAP_FIGURE_BODY =
  /^\\begin\{wrapfigure\}\{([lr])\}\{([\d.]+)\\textwidth\}[\s\S]*?\\includegraphics(?:\[[^\]]*\])?\{([^}]*)\}[\s\S]*?\\end\{wrapfigure\}$/;

function parsedWrapFigure(source: string): { side: "left" | "right"; width: number } | null {
  const match = source.match(WRAP_FIGURE_BODY);
  if (!match) return null;
  const width = Number(match[2]);
  if (!WRAP_WIDTHS.includes(width)) return null;
  return { side: match[1] === "l" ? "left" : "right", width };
}

// The width fraction the exporter writes into \includegraphics. A width in
// `bp` or \linewidth is the automatic sizing, not a choice the user made, so
// only `0.N\textwidth` and `\textwidth` are read back as a fraction.
function imageWidthFraction(options: string): number | null {
  const match = options.match(
    /(?:^|,)\s*width\s*=\s*(?:(\d*\.?\d+)\s*)?\\textwidth(?![a-zA-Z])/,
  );
  if (!match) return null;
  const fraction = match[1] === undefined ? 1 : Number(match[1]);
  return Number.isFinite(fraction) && fraction > 0 && fraction <= 1 ? fraction : null;
}

// trim is four numbers in the order left bottom right top, measured in big
// points from the picture's own edges. A source may brace the value or write
// the bp unit. Negative offsets expand the box instead of cropping it, so they
// are not part of the visual crop rectangle.
function imageCropAttrs(options: string): Record<string, number> {
  const match = options.match(/(?:^|,)\s*trim\s*=\s*\{?([^,}]*)\}?/);
  if (!match) return {};
  const values = match[1].trim().split(/\s+/);
  if (values.length !== 4) return {};
  const offsets = values.map((value) => Number(value.replace(/bp$/i, "")));
  if (offsets.some((offset) => !Number.isFinite(offset))) return {};
  const [left, bottom, right, top] = offsets.map((offset) => Math.max(0, offset));
  return {
    ...(left > 0 ? { cropLeft: left } : {}),
    ...(bottom > 0 ? { cropBottom: bottom } : {}),
    ...(right > 0 ? { cropRight: right } : {}),
    ...(top > 0 ? { cropTop: top } : {}),
  };
}

// The rotation the exporter writes as graphicx's angle=. Its origin stays the
// default anchor, so nothing else is read; zero and a full turn are upright.
function imageRotation(options: string): number | null {
  const match = options.match(
    /(?:^|,)\s*angle\s*=\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)\s*(?=,|$)/,
  );
  return match ? pictureRotation(match[1]) : null;
}

// A figure's caption is the only text LaTeX carries for it, so it doubles as the
// alt text unless an explicit alt comment says otherwise.
function figureImageNode(source: string): DocumentNode {
  const graphic = source.match(/\\includegraphics(?:\[([^\]]*)\])?\{([^}]*)\}/);
  const caption = commandArgument(source, "\\caption");
  const captionText = caption ? decodeLatexText(caption) : "";
  const altComment = source.match(/% Sentence alt: ([^\r\n]*)/);
  // The alt comment is raw text, so it carries no escapes or guards.
  const altText = altComment ? decodeLatexText(altComment[1].trim(), false) : "";
  // A \label inside the float is the figure's own reference target; keeping it
  // on the image node means the next export still writes it after the caption.
  const label = source.match(/\\label\{([^{}]*)\}/)?.[1];
  const printedLabel = source.match(/\\captionsetup\{name=\{([^{}]*)\}\}/)?.[1];
  const sourceNote = source.match(SOURCE_NOTE_PATTERN)?.[1];
  const wrap = parsedWrapFigure(source);
  const begin = source.match(/\\begin\{(figure\*?)\}(?:\[([^\]]*)\])?/);
  const env = begin?.[1] === "figure*" ? "figure*" : undefined;
  // [H] is float's pinned placement, which the model calls "in line with text".
  // A starred figure always floats, so an [H] there is not a placement choice.
  const inLine =
    env !== "figure*" &&
    (begin?.[2] ?? "").split(",").some((option) => option.trim() === "H");
  const widthFraction = imageWidthFraction(graphic?.[1] ?? "");
  const rotation = imageRotation(graphic?.[1] ?? "");
  return {
    type: "image",
    attrs: {
      src: decodeLatexVerbatim(graphic?.[2] ?? ""),
      alt: altText || captionText,
      caption: captionText,
      ...(label ? { label: latexReferenceTarget(label) } : {}),
      ...(printedLabel ? { captionLabel: decodeLatexText(printedLabel) } : {}),
      ...(sourceNote ? { source: decodeLatexText(sourceNote) } : {}),
      ...(wrap ? { wrap: wrap.side, wrapWidth: wrap.width } : {}),
      ...(env ? { env } : {}),
      ...(inLine ? { placement: "inline" } : {}),
      ...(widthFraction !== null ? { widthFraction } : {}),
      ...imageCropAttrs(graphic?.[1] ?? ""),
      ...(rotation !== null ? { rotation } : {}),
      ...pictureBorderFromSource(source),
    },
  };
}

// An align or gather block written by hand in a quote or list item is a block
// node for the same reason the delimited forms are: read as paragraph text, its
// `&` and `\\` would be escaped on export.
const MATH_ENVIRONMENT_BODY =
  /\\begin\{(align\*?|alignat\*?|gather\*?|eqnarray\*?)\}\s*([\s\S]*?)\s*\\end\{\1\}/;

// A Caption paragraph is a block like the delimited math and figure forms: a
// caption written beside running text has to be split out or parseInline reads
// \captionof as an unsupported command.
function nextCaptionBlock(
  text: string,
): { index: number; length: number; node: DocumentNode } | null {
  const start = text.match(/\\captionof\s*\{[a-zA-Z*]+\}\s*\{/);
  if (!start) return null;
  const index = start.index ?? 0;
  const open = index + start[0].length - 1;
  const close = findMatchingBrace(text, open);
  if (close < 0) return null;
  const node = parseCaptionParagraph(text.slice(index, close + 1));
  if (!node) return null;
  return { index, length: close + 1 - index, node };
}

function nextBodyBlock(
  text: string,
): { index: number; length: number; node: DocumentNode } | null {
  const math = text.match(DISPLAY_MATH_BODY);
  const environment = text.match(MATH_ENVIRONMENT_BODY);
  const figure = text.match(FIGURE_BLOCK_BODY);
  const caption = nextCaptionBlock(text);
  const box = text.match(SENTENCE_BOX_BODY);
  const mathIndex = math ? (math.index ?? 0) : Infinity;
  const environmentIndex = environment ? (environment.index ?? 0) : Infinity;
  const figureIndex = figure ? (figure.index ?? 0) : Infinity;
  const captionIndex = caption?.index ?? Infinity;
  const boxIndex = box ? (box.index ?? 0) : Infinity;
  if (
    caption &&
    captionIndex < mathIndex &&
    captionIndex < environmentIndex &&
    captionIndex < figureIndex &&
    captionIndex < boxIndex
  ) {
    return caption;
  }
  if (box && boxIndex < mathIndex && boxIndex < environmentIndex && boxIndex < figureIndex) {
    return {
      index: boxIndex,
      length: box[0].length,
      node: sentenceBoxParagraph(box[1], box[2], box[3]),
    };
  }
  if (figure && figureIndex < mathIndex && figureIndex < environmentIndex) {
    return { index: figureIndex, length: figure[0].length, node: figureImageNode(figure[0]) };
  }
  if (environment && environmentIndex < mathIndex) {
    return {
      index: environmentIndex,
      length: environment[0].length,
      node: {
        type: "mathBlock",
        attrs: {
          latex: normaliseMathBody(environment[2]),
          environment: environment[1],
          numbered: false,
        },
      },
    };
  }
  if (!math) return null;
  const split = splitMathLabel(normaliseMathBody(math[2] ?? math[3] ?? math[4]));
  return {
    index: mathIndex,
    length: math[0].length,
    node: {
      type: "mathBlock",
      attrs: {
        latex: split.latex,
        numbered: math[1] === "",
        ...(split.label ? { label: split.label } : {}),
      },
    },
  };
}

// A drop cap is a paragraph property in the visual model but a command in the
// source. Pull \lettrine[lines=N]{<glyph>}{<rest of word>} off the front of a
// paragraph and hand the printed text back to the ordinary inline parser.
function takeDropCap(
  source: string,
): { lines: number; cap: string; word: string; tail: string } | null {
  const match = source.match(/^\s*\\lettrine\s*(?:\[([^\]]*)\])?\s*\{/);
  if (!match) return null;
  const capOpen = match[0].length - 1;
  const capClose = findMatchingBrace(source, capOpen);
  if (capClose < 0) return null;
  let cursor = capClose + 1;
  while (cursor < source.length && /\s/.test(source[cursor])) cursor += 1;
  if (source[cursor] !== "{") return null;
  const wordClose = findMatchingBrace(source, cursor);
  if (wordClose < 0) return null;
  const linesOption = match[1]?.match(/(?:^|,)\s*lines\s*=\s*(\d+)/);
  const lines = linesOption ? Number(linesOption[1]) : DROP_CAP_DEFAULT_LINES;
  if (!Number.isInteger(lines) || lines < DROP_CAP_MIN_LINES || lines > DROP_CAP_MAX_LINES) {
    return null;
  }
  return {
    lines,
    cap: source.slice(capOpen + 1, capClose),
    word: source.slice(cursor + 1, wordClose),
    tail: source.slice(wordClose + 1),
  };
}

// The drop cap splits one run of text into the raised glyph, the rest of the
// word and the remaining text. Parsing them separately keeps their marks, and
// this puts an unmarked (or identically marked) run back together as the one
// text node the visual model had.
function mergeAdjacentText(nodes: DocumentNode[]): DocumentNode[] {
  const marksOf = (node: DocumentNode | undefined) => JSON.stringify(node?.marks ?? []);
  const merged: DocumentNode[] = [];
  for (const [index, node] of nodes.entries()) {
    const previous = merged[merged.length - 1];
    const next = nodes[index + 1];
    // The exporter writes the word separator outside the styled run, so it
    // arrives as a plain space node. Give it back to the run it separates,
    // but only when the same run resumes after it: a plain space between two
    // differently marked runs is a text node of its own and must stay one.
    if (
      node.type === "text" &&
      previous?.type === "text" &&
      next?.type === "text" &&
      !node.marks?.length &&
      /^\s+$/u.test(node.text ?? "") &&
      marksOf(previous) === marksOf(next)
    ) {
      previous.text = (previous.text ?? "") + (node.text ?? "");
      continue;
    }
    const sameMarks =
      previous?.type === "text" && node.type === "text" && marksOf(previous) === marksOf(node);
    if (sameMarks) {
      previous.text = (previous.text ?? "") + (node.text ?? "");
      continue;
    }
    merged.push(node);
  }
  return merged;
}

function paragraphFromSource(
  source: string,
  attrs: Record<string, string | number | boolean> = {},
): DocumentNode {
  const trimmed = source.trim();
  if (/^\\begin\{tabbing\}[\s\S]*\\end\{tabbing\}$/.test(trimmed)) {
    const tabbing = parseTabbingBlock(trimmed);
    return Object.keys(attrs).length > 0
      ? { ...tabbing, attrs: { ...(tabbing.attrs ?? {}), ...attrs } }
      : tabbing;
  }
  const dropCap = takeDropCap(source);
  if (!dropCap) {
    return {
      type: "paragraph",
      ...(Object.keys(attrs).length > 0 ? { attrs } : {}),
      content: parseInline(source).content,
    };
  }
  return {
    type: "paragraph",
    attrs: { ...attrs, dropCapLines: dropCap.lines },
    content: mergeAdjacentText([
      ...parseInline(dropCap.cap).content,
      ...parseInline(dropCap.word).content,
      ...parseInline(dropCap.tail).content,
    ]),
  };
}

// The template line of a tabbing environment carries the stop distances as
// \hspace{gap}\= pairs. Each \= is one stop, so the stop count is exactly the
// configured count.
function parseTabbingTemplate(line: string): TabStop[] | null {
  const cleaned = stripLatexComment(line).trim();
  if (!cleaned.endsWith("\\kill")) return null;
  const body = cleaned.slice(0, -"\\kill".length).trim();
  const stops: TabStop[] = [];
  const pattern = /\\hspace\s*\{([^{}]*)\}\s*\\=/g;
  let position = 0;
  let consumed = 0;
  for (const match of body.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (body.slice(consumed, index).trim() !== "") return null;
    const gap = parseCmValue(match[1]);
    if (gap === null || gap <= 0) return null;
    position += gap;
    stops.push({
      position: Math.round(position * 10000) / 10000,
      alignment: "left",
      leader: "none",
    });
    consumed = index + match[0].length;
  }
  if (body.slice(consumed).trim() !== "") return null;
  return stops.length > 0 ? stops : null;
}

function parseTabStopsMarker(
  line: string,
): Array<{ alignment: TabStopAlignment; leader: TabStopLeader }> {
  const prefix = "% Sentence tab stops:";
  const start = line.indexOf(prefix);
  const value = start < 0 ? "" : line.slice(start + prefix.length).trim();
  if (!value) return [];
  return value.split(";").map((part) => {
    const [alignmentRaw, leaderRaw] = part.trim().split(/\s+/);
    return {
      alignment:
        alignmentRaw === "center" || alignmentRaw === "right" ? alignmentRaw : "left",
      leader: leaderRaw === "dot" ? "dot" : "none",
    };
  });
}

// Split a tabbing line back into the cells between its tab advances. The
// exporter's fixed-width interval boxes are inverted stop by stop: each box
// holds the previous cell, the stop's fill, and any right/center-aligned cell.
function parseTabbingLine(line: string, stops: TabStop[]): string[] {
  const boxes: string[] = [];
  let rest = line.trim();
  for (;;) {
    const box = rest.match(/^\\hbox\s+to\s+[^{}]+\{/);
    if (!box) break;
    const open = box[0].length - 1;
    const close = findMatchingBrace(rest, open);
    if (close < 0) throw new Error("Invalid LaTeX: unbalanced tabbing box.");
    boxes.push(rest.slice(open + 1, close));
    rest = rest.slice(close + 1);
    const advance = rest.match(/^[ \t]*\\>[ \t]?/);
    if (!advance) {
      rest = rest.trim();
      break;
    }
    rest = rest.slice(advance[0].length);
  }
  if (boxes.length === 0) return [rest.trim()];

  const cells: string[] = Array.from({ length: boxes.length + 1 }, () => "");
  for (let index = 1; index <= boxes.length; index += 1) {
    const stop = stops[index - 1];
    if (!stop) {
      throw new Error("Invalid LaTeX: tabbing uses more stops than its template defines.");
    }
    const separator = stop.leader === "dot" ? "\\dotfill " : "\\hspace{\\fill}";
    const box = boxes[index - 1];
    const splitAt = box.indexOf(separator);
    if (splitAt < 0) throw new Error("Invalid LaTeX: unsupported tabbing cell.");
    const left = box.slice(0, splitAt);
    const right = box.slice(splitAt + separator.length);
    if (index === 1) cells[0] = left;
    else if (stops[index - 2].alignment === "left") cells[index - 1] = left;
    if (stop.alignment === "right") {
      cells[index] = right;
    } else if (stop.alignment === "center") {
      const wrapped = right.match(/^\\makebox\[0pt\]\[c\]\{/);
      if (!wrapped) throw new Error("Invalid LaTeX: unsupported centered tabbing cell.");
      const open = wrapped[0].length - 1;
      const close = findMatchingBrace(right, open);
      if (close < 0) throw new Error("Invalid LaTeX: unbalanced centered tabbing cell.");
      cells[index] = right.slice(open + 1, close);
    }
  }

  const lastUsed = boxes.length;
  const lastStop = stops[lastUsed - 1];
  const marker = `\\hspace{${formatCmValue(TAB_DEFAULT_SPACING)}}`;
  const parts = rest.split(marker);
  const extraCells: string[] = [];
  if (lastStop.alignment === "left") {
    cells[lastUsed] = parts[0] ?? "";
    extraCells.push(...parts.slice(1));
  } else if (parts.length > 1) {
    extraCells.push(...parts.slice(1));
  } else if (rest && !cells[lastUsed]) {
    cells[lastUsed] = rest;
  }
  cells.push(...extraCells);
  return cells;
}

function mergeTabText(nodes: DocumentNode[]): DocumentNode[] {
  const marksOf = (node: DocumentNode | undefined) => JSON.stringify(node?.marks ?? []);
  const merged: DocumentNode[] = [];
  for (const node of nodes) {
    const previous = merged[merged.length - 1];
    if (
      previous?.type === "text" &&
      node.type === "text" &&
      marksOf(previous) === marksOf(node)
    ) {
      previous.text = (previous.text ?? "") + (node.text ?? "");
      continue;
    }
    merged.push(node);
  }
  return merged;
}

function parseTabbingBlock(block: string): DocumentNode {
  const match = block.trim().match(/^\\begin\{tabbing\}\s*([\s\S]*?)\s*\\end\{tabbing\}$/);
  if (!match) throw new Error("Invalid LaTeX: unbalanced tabbing environment.");
  const rawLines = match[1].split(/\r?\n/);
  const templateIndex = rawLines.findIndex((line) => line.trim() !== "");
  if (templateIndex < 0) {
    throw new Error("Invalid LaTeX: tabbing environment has no tab stops.");
  }
  const parsedStops = parseTabbingTemplate(rawLines[templateIndex].trim());
  if (!parsedStops) throw new Error("Invalid LaTeX: unsupported tabbing tab stops.");
  let annotations: Array<{ alignment: TabStopAlignment; leader: TabStopLeader }> = [];
  const bodyLines: Array<{ content: string; lineBreak: boolean }> = [];
  for (let index = templateIndex + 1; index < rawLines.length; index += 1) {
    const trimmed = rawLines[index].trim();
    if (!trimmed) continue;
    if (trimmed.startsWith("% Sentence tab stops:")) {
      annotations = parseTabStopsMarker(trimmed);
      continue;
    }
    if (trimmed.startsWith("%")) continue;
    let content = trimmed;
    let lineBreak = false;
    if (content.endsWith("\\\\")) {
      content = content.slice(0, -2).trimEnd();
      lineBreak = true;
    }
    bodyLines.push({ content, lineBreak });
  }
  if (bodyLines.length === 0) bodyLines.push({ content: "", lineBreak: false });
  const stops = normalizeTabStops(
    parsedStops.map((stop, index) => ({
      ...stop,
      alignment: annotations[index]?.alignment ?? "left",
      leader: annotations[index]?.leader ?? "none",
    })),
  );
  const content: DocumentNode[] = [];
  let dropCapLines: number | null = null;
  bodyLines.forEach((line, lineIndex) => {
    if (lineIndex > 0 && bodyLines[lineIndex - 1].lineBreak) {
      content.push({ type: "hardBreak" });
    }
    const cells = parseTabbingLine(line.content, stops);
    const parsedCells = cells.map((cell, cellIndex) => {
      if (lineIndex === 0 && cellIndex === 0) {
        const dropCap = takeDropCap(cell);
        if (dropCap) {
          dropCapLines = dropCap.lines;
          return mergeAdjacentText([
            ...parseInline(dropCap.cap).content,
            ...parseInline(dropCap.word).content,
            ...parseInline(dropCap.tail).content,
          ]);
        }
      }
      return parseInline(cell).content;
    });
    const marksOf = (node: DocumentNode | undefined) =>
      JSON.stringify(node?.marks ?? []);
    const inline: DocumentNode[] = [];
    parsedCells.forEach((cellNodes, cellIndex) => {
      if (cellIndex > 0) {
        const previous = inline[inline.length - 1];
        const next = cellNodes[0];
        if (
          previous?.type === "text" &&
          next?.type === "text" &&
          marksOf(previous) === marksOf(next)
        ) {
          previous.text = (previous.text ?? "") + "\t";
        } else if (previous?.type === "text" && next === undefined) {
          previous.text = (previous.text ?? "") + "\t";
        } else if (previous === undefined && next?.type === "text") {
          inline.push({
            type: "text",
            text: "\t",
            ...(next.marks?.length ? { marks: next.marks } : {}),
          });
        } else {
          inline.push({ type: "text", text: "\t" });
        }
      }
      inline.push(...cellNodes);
    });
    content.push(...mergeTabText(inline));
  });
  const attrs: NonNullable<DocumentNode["attrs"]> = {
    tabStops: stops.map(({ position, alignment, leader }) => ({
      position,
      alignment,
      leader,
    })),
  };
  if (dropCapLines !== null) attrs.dropCapLines = dropCapLines;
  return {
    type: "paragraph",
    attrs,
    ...(content.length > 0 ? { content } : {}),
  };
}

function pushBodyParagraphs(content: DocumentNode[], text: string): void {
  let rest = text;
  for (;;) {
    const block = nextBodyBlock(rest);
    if (!block) break;
    const before = rest.slice(0, block.index).trim();
    if (before) content.push(paragraphFromSource(before));
    content.push(block.node);
    rest = rest.slice(block.index + block.length);
  }
  const trailing = rest.trim();
  if (trailing) content.push(paragraphFromSource(trailing));
}

function parseListItemContent(body: string, listDepth = 1, enumDepth = 0): DocumentNode[] {
  return parseContainerContent(body, listDepth, true, enumDepth);
}

// A quote, like a list item, holds blocks rather than running text: a list
// written inside one is a node of its own. Reading the list environment as
// paragraph text would turn its `\begin` into an accent character and lose the
// list. A list item also pads a leading nested list with an empty paragraph,
// because an item has to start with one; a quote can start with the list.
function parseContainerContent(
  body: string,
  listDepth: number,
  padListParagraph: boolean,
  enumDepth = 0,
): DocumentNode[] {
  const content: DocumentNode[] = [];
  let cursor = 0;
  // A blank line inside an item ends a paragraph, exactly as it does in the
  // body: without the split the two paragraphs collapse into one on import.
  const pushParagraph = (text: string) => {
    for (const part of splitParagraphs(text)) {
      for (const paragraph of part.split(/\n[ \t]*\n/)) {
        assertSupportedEnvironment(paragraph);
        pushBodyParagraphs(content, paragraph);
      }
    }
  };
  type ContainerSpan =
    | { kind: "list"; start: number; end: number; span: ReturnType<typeof nestedListSpans>[number] }
    | { kind: "verbatim"; start: number; end: number; text: string };
  const verbatimSpans = [...body.matchAll(/\\begin\{(verbatim|Verbatim)\}\n([\s\S]*?)\n\\end\{\1\}/g)].map((m) => ({
    start: m.index ?? 0,
    end: (m.index ?? 0) + m[0].length,
    text: m[2],
  }));
  const spans: ContainerSpan[] = [
    ...nestedListSpans(body)
      .filter((span) => !verbatimSpans.some((v) => span.start < v.end && span.end > v.start))
      .map((span) => ({ kind: "list" as const, start: span.start, end: span.end, span })),
    ...verbatimSpans.map((v) => ({ kind: "verbatim" as const, start: v.start, end: v.end, text: v.text })),
  ].sort((a, b) => a.start - b.start);
  for (const item of spans) {
    pushParagraph(body.slice(cursor, item.start));
    if (padListParagraph && !content.some((node) => node.type === "paragraph")) {
      content.push({ type: "paragraph" });
    }
    if (item.kind === "verbatim") {
      content.push({ type: "codeBlock", content: [{ type: "text", text: item.text }] });
    } else {
      const { span } = item;
      const latex = body.slice(span.start, span.end);
      content.push(
        span.inCell
          ? (tableCellListToNode(latex) ?? { type: "paragraph", content: parseInline(latex).content })
          : parseList(latex, span.type, listDepth, enumDepth),
      );
    }
    cursor = item.end;
  }
  pushParagraph(body.slice(cursor));
  if (content.length === 0) content.push({ type: "paragraph" });
  return content;
}

// A block command directly after paragraph text (no blank line) still starts a
// new block: LaTeX treats it that way, so a missing blank line must not turn
// \section or \begin{table} into escaped literal text.
const BLOCK_COMMAND_START =
  /^\s*\\(?:begin\{[a-zA-Z*]+\}|(?:section|subsection|subsubsection)\*?(?:\[[^\]]*\])?\{|captionof\s*\{[a-zA-Z*]+\}\s*\{|(?:cleardoublepage|newpage|columnbreak|clearpage)\b|(?:tableofcontents|theendnotes|printindex|listoffigures|listoftables)\b|includegraphics\b|input\s*\{|noindent\s*\\rule\b)/;
// Commands whose whole block is the line itself, so the following line starts a
// new block as well.
const BLOCK_COMMAND_LINE =
  /^\s*\\(?:(?:section|subsection|subsubsection)\*?(?:\[[^\]]*\])?\{|captionof\s*\{[a-zA-Z*]+\}\s*\{|(?:cleardoublepage|newpage|columnbreak|clearpage)\b|(?:tableofcontents|theendnotes|printindex|listoffigures|listoftables)\b|includegraphics\b|input\s*\{|noindent\s*\\rule\b)/;

const HEADING_START = /^\s*\\(?:section|subsection|subsubsection)\*?(?:\[[^\]]*\])?\{/;

// A heading whose title holds an inline image wraps onto a second line: the
// alt text is a `%` comment, which has to end the line to stay a comment. The
// braces still close on the next line, so the heading is one block and must not
// be flushed until they do. Braces inside a comment or escaped with a backslash
// do not count.
function braceBalance(line: string): number {
  let balance = 0;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === "\\") {
      index += 1;
    } else if (char === "%") {
      break;
    } else if (char === "{") {
      balance += 1;
    } else if (char === "}") {
      balance -= 1;
    }
  }
  return balance;
}

// Braces opened in the current block and not yet closed: an alignment group
// like `{\\centering ... \\par}` must stay one block even when a heading sits
// inside it.
function braceDepthOf(lines: string[]): number {
  let depth = 0;
  for (const line of lines) {
    for (let index = 0; index < line.length; index += 1) {
      const character = line[index];
      if (character === "\\") {
        index += 1;
        continue;
      }
      if (character === "{") depth += 1;
      else if (character === "}") depth -= 1;
    }
  }
  return depth;
}

function splitLatexBlocks(source: string): string[] {
  const blocks: string[] = [];
  let current: string[] = [];
  let depth = 0;
  // Braces left open by a heading line that is still part of the current block.
  let headingOpen = 0;
  const flush = () => {
    const block = current.join("\n").trim();
    if (block) blocks.push(block);
    current = [];
    headingOpen = 0;
  };
  let verbatimEnd: string | null = null;
  const lines = source.split(/\r?\n/);
  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];
    // A section-start command directly above \newgeometry is the boundary's
    // own start line, so the two stay one block. An ordinary break before a
    // boundary is separated from it by the blank line between body chunks.
    const keepsNextGeometry =
      sectionStartOfBlock(line.trim()) !== null &&
      /^\\newgeometry\b/.test((lines[lineIndex + 1] ?? "").trimStart());
    // Verbatim bodies are printed as typed, so their `\begin`/`\end` text is not
    // an environment boundary and must not split the block.
    if (verbatimEnd) {
      const token = verbatimEnd;
      const close = line.indexOf(token);
      if (close < 0) {
        current.push(line);
        continue;
      }
      verbatimEnd = null;
      depth = Math.max(0, depth - 1);
      const trailing = line.slice(close + token.length);
      if (trailing.trim()) {
        current.push(line.slice(0, close + token.length));
        if (depth === 0) flush();
        current.push(trailing);
      } else {
        current.push(line);
        if (depth === 0) flush();
      }
      continue;
    }
    if (
      depth === 0 &&
      headingOpen === 0 &&
      current.length > 0 &&
      BLOCK_COMMAND_START.test(line) &&
      braceDepthOf(current) === 0
    ) {
      flush();
    }
    if (!line.trim() && depth === 0) {
      flush();
      continue;
    }
    // An environment opened on an earlier line ends its own block: LaTeX ends
    // the paragraph at \end{...}, so following text starts a new block even
    // without a blank line.
    const depthAtLineStart = depth;
    let closedAt: number | null = null;
    for (const match of line.matchAll(/\\(begin|end)\{[a-zA-Z*]+\}/g)) {
      depth += match[1] === "begin" ? 1 : -1;
      if (depthAtLineStart > 0 && depth === 0 && match[1] === "end" && closedAt === null) {
        closedAt = (match.index ?? 0) + match[0].length;
      }
    }
    if (closedAt !== null && braceDepthOf(current) === 0) {
      const trailing = line.slice(closedAt);
      if (trailing.trim()) {
        current.push(line.slice(0, closedAt));
        flush();
        current.push(trailing);
      } else {
        current.push(line);
        flush();
      }
      continue;
    }
    current.push(line);
    const verbatimOpen = line.match(/\\begin\{(verbatim|Verbatim)\}/);
    if (verbatimOpen && !line.includes(`\\end{${verbatimOpen[1]}}`)) {
      verbatimEnd = `\\end{${verbatimOpen[1]}}`;
    }
    if (headingOpen > 0 || HEADING_START.test(line)) {
      headingOpen = Math.max(0, headingOpen + braceBalance(line));
    }
    if (
      depth === 0 &&
      headingOpen === 0 &&
      BLOCK_COMMAND_LINE.test(line) &&
      braceDepthOf(current) === 0 &&
      !keepsNextGeometry
    ) {
      flush();
    }
  }
  flush();
  // A block that opens a brace group carries its own structure: an aligned
  // heading lives inside {"\\centering ... \\par"}, so the heading's closing
  // brace must not end the block.
  return attachHeadingLabels(
    blocks.flatMap((block) => (block.trimStart().startsWith("{") ? [block] : splitHeadingTrailingText(block))),
  );
}

// `\section{Title} Body text` is a heading whose paragraph starts on the same
// line. LaTeX treats the body as a block of its own, so the heading's closing
// brace, not the line break, ends it: split the trailing text off before the
// block is parsed as a heading or it would be read as part of the title.
function splitHeadingTrailingText(block: string): string[] {
  const start = block.match(HEADING_START);
  if (!start) return [block];
  let index = start[0].length;
  let depth = 1;
  while (index < block.length) {
    const char = block[index];
    if (char === "\\") {
      index += 2;
      continue;
    }
    if (char === "%") {
      // The alt text of an inline image is a comment that wraps the title onto
      // the next line; the braces still close on that next line.
      const newline = block.indexOf("\n", index);
      if (newline < 0) return [block];
      index = newline + 1;
      continue;
    }
    if (char === "{") {
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        const rest = block.slice(index + 1).trim();
        return rest ? [block.slice(0, index + 1).trim(), rest] : [block];
      }
    }
    index += 1;
  }
  return [block];
}

// `\section{Title}` followed by `\label{sec:title}` on the next line is the
// same reference target as the one-line form. A heading line flushes its block
// on its own, so the label would otherwise become a paragraph of raw LaTeX and
// be lost on the way back out. Body text right after the label (no blank line)
// belongs to its own paragraph, not to the label block.
function attachHeadingLabels(blocks: string[]): string[] {
  const result: string[] = [];
  for (const block of blocks) {
    const previous = result[result.length - 1];
    const previousHeading = previous ? parseHeadingBlock(previous) : null;
    const labelMatch = block.match(/^\\label\{[^{}]*\}/);
    if (previous && previousHeading && !previousHeading.label && labelMatch) {
      result[result.length - 1] = `${previous}\n${labelMatch[0]}`;
      const rest = block.slice(labelMatch[0].length).trim();
      if (rest) result.push(rest);
      continue;
    }
    result.push(block);
  }
  return result;
}

// LaTeX defines four list levels (enumi-enumiv, itemi-itemiv) and stops with
// "Too deeply nested." on a fifth, writing no PDF. The editor already refuses
// to indent past the fourth, so an Apply must refuse source that goes deeper
// instead of storing a document that can never compile.
const MAX_LIST_DEPTH = 4;

interface ParsedListOptions {
  bullet?: ListBulletStyle;
  numberFormat?: ListNumberFormat;
  start?: number;
  resume?: boolean;
  leftMargin?: number;
  labelSep?: number;
  labelWidth?: number;
  labelAlign?: ListLabelAlign;
}

// enumitem prints a chosen marker through `label=`, the starting number
// through `start=`, a continuation through `resume`, and a configured layout
// through leftmargin/labelsep/labelwidth/align. Read every option back so the
// visual model keeps the per-level values; any other option (a hand-written
// `leftmargin=*`, an unknown glyph or key) has no setting and is reported
// rather than dropped, as an Apply does for other LaTeX it cannot model.
function parseListOptions(
  type: "bulletList" | "orderedList",
  options: string | undefined,
  listDepth = 0,
): ParsedListOptions {
  if (options === undefined) return {};
  const parts = options.split(",").map((part) => part.trim()).filter(Boolean);
  const attrs: ParsedListOptions = {};
  let start: number | null = null;
  let resume = false;
  for (const part of parts) {
    if (type === "orderedList" && part === "resume") {
      resume = true;
      continue;
    }
    const match = part.match(/^([a-zA-Z]+)\s*=\s*([\s\S]+)$/);
    if (!match) {
      throw new Error(`Invalid LaTeX: unsupported list option "${options.trim()}".`);
    }
    const key = match[1];
    const raw = match[2].trim();
    if (key === "start") {
      if (type !== "orderedList" || !/^-?\d+$/.test(raw)) {
        throw new Error(`Invalid LaTeX: unsupported list option "${part}".`);
      }
      const value = Number(raw);
      if (!Number.isSafeInteger(value)) {
        throw new Error(`Invalid LaTeX: unsupported list option "${options.trim()}".`);
      }
      start = value;
      continue;
    }
    if (key === "label") {
      const value = raw
        .replace(/^\$([\s\S]*)\$$/, "$1")
        .replace(/\s+/g, "");
      if (type === "bulletList") {
        const bullet: ListBulletStyle | null =
          value === "\\circ"
            ? "circle"
            : value === "\\blacksquare"
              ? "square"
              : value === "--" || value === "\\textendash"
                ? "dash"
                : value === "\\textbullet" || value === "\\bullet"
                  ? "disc"
                  : null;
        if (bullet === null) {
          throw new Error(`Invalid LaTeX: unsupported list label "${raw}".`);
        }
        attrs.bullet = bullet;
      } else {
        // Only the spelling the exporter writes is representable: the model
        // holds no punctuation setting, so a hand-written `\alph*` (which
        // prints "a" without the period) is reported instead of silently
        // gaining one. Multilevel has one label spelling per nesting level,
        // and its 1.1 style omits the period.
        const numberFormat: ListNumberFormat | null =
          value === multilevelLabel(listDepth)
            ? "multilevel"
            : value === "\\alph*."
              ? "lower-alpha"
              : value === "\\Alph*."
                ? "upper-alpha"
                : value === "\\roman*."
                  ? "lower-roman"
                  : value === "\\Roman*."
                    ? "upper-roman"
                    : value === "\\arabic*."
                      ? "arabic"
                      : null;
        if (numberFormat === null) {
          throw new Error(`Invalid LaTeX: unsupported list label "${raw}".`);
        }
        attrs.numberFormat = numberFormat;
      }
      continue;
    }
    if (key === "leftmargin" || key === "labelsep" || key === "labelwidth") {
      const length = parseCmValue(raw);
      if (length === null) {
        throw new Error(`Invalid LaTeX: unsupported list option "${part}".`);
      }
      if (key === "leftmargin") attrs.leftMargin = length;
      else if (key === "labelsep") attrs.labelSep = length;
      else attrs.labelWidth = length;
      continue;
    }
    if (key === "align") {
      if (raw === "left") attrs.labelAlign = "left";
      else if (raw !== "right") {
        throw new Error(`Invalid LaTeX: unsupported list option "${part}".`);
      }
      continue;
    }
    throw new Error(`Invalid LaTeX: unsupported list option "${part}".`);
  }
  if (start !== null && start !== 1) attrs.start = start;
  if (resume && start === null) attrs.resume = true;
  return attrs;
}

function parseList(
  source: string,
  type: "bulletList" | "orderedList",
  listDepth = 1,
  enumDepth = 0,
): DocumentNode {
  if (listDepth > MAX_LIST_DEPTH) {
    throw new Error("Invalid LaTeX: lists can be nested at most four levels.");
  }
  const environment = type === "bulletList" ? "itemize" : "enumerate";
  const beginPattern = new RegExp(
    `^\\\\begin\\{${environment}\\}(?:\\[([^\\]]*)\\])?\\s*`,
  );
  const begin = source.match(beginPattern);
  const options = begin?.[1];
  // The multilevel label repeats the ordered enumerate counters only, so a
  // bullet list between two enumerates does not advance the level. This
  // mirrors the exporter's enumDepth, which increments for ordered lists alone.
  const parsed = parseListOptions(type, options, type === "orderedList" ? enumDepth + 1 : 0);
  let inner = source
    .replace(beginPattern, "")
    .replace(new RegExp(`\\s*\\\\end\\{${environment}\\}$`), "");
  let start: number | null = parsed.start ?? null;
  if (type === "orderedList") {
    // Older Sentence sources wrote a start value as \setcounter{enumi}{n-1};
    // keep reading it so those projects still round-trip. A \setcounter after
    // the \begin line is what the PDF prints, so it wins over start=.
    const counter = inner.match(/^\\setcounter\{enum(?:i|ii|iii|iv)\}\{(-?\d+)\}\s*/);
    if (counter) {
      const value = Number(counter[1]);
      if (Number.isSafeInteger(value)) {
        start = value + 1;
        inner = inner.slice(counter[0].length);
      }
    }
  }
  // A hand-written \setcounter or start= after [resume] is what the PDF
  // actually prints, so the explicit counter wins and the list is not a
  // continuation.
  const resume = parsed.resume === true && start === null;
  const starts: Array<{ start: number; bodyStart: number }> = [];
  let depth = 0;
  for (const match of inner.matchAll(/\\item\b|\\(?:begin|end)\{(?:itemize|enumerate)\}/g)) {
    const index = match.index ?? 0;
    if (match[0] === "\\item") {
      if (depth === 0) starts.push({ start: index, bodyStart: index + match[0].length });
    } else if (match[0].startsWith("\\begin")) {
      depth += 1;
    } else {
      depth -= 1;
    }
  }
  if (starts.length === 0) starts.push({ start: 0, bodyStart: 0 });
  const attrs: Record<string, ListBulletStyle | ListNumberFormat | number | ListLabelAlign> = {};
  if (parsed.bullet !== undefined) attrs.bullet = parsed.bullet;
  if (parsed.numberFormat !== undefined) attrs.numberFormat = parsed.numberFormat;
  if (parsed.leftMargin !== undefined) attrs.leftMargin = parsed.leftMargin;
  if (parsed.labelSep !== undefined) attrs.labelSep = parsed.labelSep;
  if (parsed.labelWidth !== undefined) attrs.labelWidth = parsed.labelWidth;
  if (parsed.labelAlign !== undefined) attrs.labelAlign = parsed.labelAlign;
  if (start !== null && start !== 1) attrs.start = start;
  return {
    type,
    // [resume] and an explicit start are exclusive: resume continues the
    // counter and start replaces it. A chosen marker rides along with either.
    ...(resume
      ? { attrs: { ...attrs, resume: true } }
      : Object.keys(attrs).length > 0
        ? { attrs }
        : {}),
    content: starts.map((item, index) => ({
      type: "listItem",
      content: parseListItemContent(
        inner.slice(item.bodyStart, starts[index + 1]?.start ?? inner.length),
        listDepth + 1,
        type === "orderedList" ? enumDepth + 1 : enumDepth,
      ),
    })),
  };
}

// The exporter writes a list in a table cell as a nested one-column tabular,
// because a list environment is not valid in a tabular cell. Read that form
// back as the list it stands for, so a source sync keeps every item separate.
const IN_CELL_LIST_TABULAR =
  /^\\begin\{tabular\}\[[tbc]\]\{@\{\}l@\{\}\}([\s\S]*)\\end\{tabular\}$/;

// \tabularnewline ends a row of the nested list tabular, but a nested list of
// its own has rows too, so only the outermost breaks split the items.
function splitListRows(body: string): string[] {
  const rows: string[] = [];
  let depth = 0;
  let current = "";
  for (let index = 0; index < body.length; index += 1) {
    if (body.startsWith("\\begin{tabular}", index)) depth += 1;
    if (body.startsWith("\\end{tabular}", index)) depth -= 1;
    if (depth === 0 && body.startsWith("\\tabularnewline", index)) {
      rows.push(current);
      current = "";
      index += "\\tabularnewline".length - 1;
      continue;
    }
    current += body[index];
  }
  rows.push(current);
  return rows.map((row) => row.trim()).filter(Boolean);
}

const IN_CELL_BULLETS: Array<{ prefix: string; style: ListBulletStyle }> = [
  { prefix: "$\\blacksquare$~", style: "square" },
  { prefix: "$\\circ$~", style: "circle" },
  { prefix: "--~", style: "dash" },
  { prefix: "\\textbullet~", style: "disc" },
];

function inCellBullet(row: string): { style: ListBulletStyle; body: string } | null {
  for (const { prefix, style } of IN_CELL_BULLETS) {
    if (row.startsWith(prefix)) return { style, body: row.slice(prefix.length) };
  }
  return null;
}

const ROMAN_VALUES: Record<string, number> = {
  i: 1,
  v: 5,
  x: 10,
  l: 50,
  c: 100,
  d: 500,
  m: 1000,
};

function parseRomanDigits(value: string): number | null {
  if (!/^[ivxlcdm]+$/.test(value)) return null;
  let total = 0;
  let previous = 0;
  for (let index = value.length - 1; index >= 0; index -= 1) {
    const digit = ROMAN_VALUES[value[index]];
    if (digit < previous) total -= digit;
    else {
      total += digit;
      previous = digit;
    }
  }
  return total > 0 && total < 4000 ? total : null;
}

function inCellNumber(label: string, format: ListNumberFormat): number | null {
  // Beyond the letter and roman ranges the export prints the number itself.
  if (/^-?\d+$/.test(label)) return Number(label);
  if (format === "arabic" || format === "multilevel") return null;
  if (format === "lower-alpha") return /^[a-z]$/.test(label) ? label.charCodeAt(0) - 96 : null;
  if (format === "upper-alpha") return /^[A-Z]$/.test(label) ? label.charCodeAt(0) - 64 : null;
  const isUpperCase = label !== label.toLowerCase();
  if (isUpperCase !== (format === "upper-roman")) return null;
  return parseRomanDigits(label.toLowerCase());
}

// Without a marker the rows themselves have to identify the format, and
// consecutive labels decide between the letter and roman readings of a single
// i/v/x. The exporter writes a marker whenever a format was chosen, so this
// only reads hand-written nested tabulars.
function inCellOrderedFormat(labels: string[]): ListNumberFormat | null {
  const first = labels[0];
  const candidates: ListNumberFormat[] = /^-?\d+$/.test(first)
    ? ["arabic"]
    : /^[a-z]$/.test(first)
      ? ["lower-alpha", "lower-roman"]
      : /^[A-Z]$/.test(first)
        ? ["upper-alpha", "upper-roman"]
        : /^[ivxlcdm]+$/.test(first)
          ? ["lower-roman"]
          : /^[IVXLCDM]+$/.test(first)
            ? ["upper-roman"]
            : [];
  for (const format of candidates) {
    const numbers = labels.map((label) => inCellNumber(label, format));
    if (numbers.some((number) => number === null)) continue;
    if (numbers.every((number, index) => index === 0 || number === (numbers[index - 1] as number) + 1)) {
      return format;
    }
  }
  return null;
}

function layoutAttributes(parsed: ParsedListOptions): Record<string, string | number> {
  const attrs: Record<string, string | number> = {};
  if (parsed.leftMargin !== undefined) attrs.leftMargin = parsed.leftMargin;
  if (parsed.labelSep !== undefined) attrs.labelSep = parsed.labelSep;
  if (parsed.labelWidth !== undefined) attrs.labelWidth = parsed.labelWidth;
  if (parsed.labelAlign !== undefined) attrs.labelAlign = parsed.labelAlign;
  return attrs;
}

function inCellMarker(source: string): {
  bullet: ListBulletStyle | null;
  numberFormat: ListNumberFormat | null;
  layout: Record<string, string | number>;
  rest: string;
} {
  let rest = source;
  let bullet: ListBulletStyle | null = null;
  let numberFormat: ListNumberFormat | null = null;
  let layout: Record<string, string | number> = {};
  for (;;) {
    const match = rest.match(
      /^\s*% Sentence list (bullet|number|layout): ([^\r\n]*)[ \t]*(?:\r?\n|$)/,
    );
    if (!match) break;
    const value = match[2].trim();
    if (match[1] === "bullet") {
      bullet =
        value === "disc" || value === "circle" || value === "square" || value === "dash"
          ? value
          : null;
    } else if (match[1] === "number") {
      numberFormat =
        value === "arabic" ||
        value === "lower-alpha" ||
        value === "upper-alpha" ||
        value === "lower-roman" ||
        value === "upper-roman" ||
        value === "multilevel"
          ? value
          : null;
    } else {
      layout = { ...layout, ...layoutAttributes(parseListOptions("bulletList", value)) };
    }
    rest = rest.slice(match[0].length);
  }
  return { bullet, numberFormat, layout, rest };
}

function tableCellListToNode(source: string): DocumentNode | null {
  const match = source.trim().match(IN_CELL_LIST_TABULAR);
  if (!match) return null;
  const marker = inCellMarker(match[1]);
  const rows = splitListRows(marker.rest);
  if (rows.length === 0) return null;
  const bulletRows = rows.map(inCellBullet);
  const firstBullet = bulletRows[0];
  if (firstBullet && bulletRows.every((row) => row?.style === firstBullet.style)) {
    const style = marker.bullet ?? firstBullet.style;
    const attrs: Record<string, string | number> = {
      ...marker.layout,
      ...(style !== "disc" || marker.bullet !== null ? { bullet: style } : {}),
    };
    return {
      type: "bulletList",
      ...(Object.keys(attrs).length > 0 ? { attrs } : {}),
      content: rows.map((row, index) => ({
        type: "listItem",
        content: parseListItemContent(bulletRows[index]?.body ?? row),
      })),
    };
  }
  const markers = rows.map((row) => row.match(/^([A-Za-z]+|-?\d+)\.~/));
  if (!markers.every(Boolean)) return null;
  const labels = markers.map((marker) => marker?.[1] ?? "");
  const format = marker.numberFormat ?? inCellOrderedFormat(labels);
  if (format === null) return null;
  const numbers = labels.map((label) => inCellNumber(label, format));
  if (numbers.some((number) => number === null)) return null;
  const start = numbers[0] as number;
  const attrs: Record<string, string | number> = { ...marker.layout };
  if (format !== "arabic" || marker.numberFormat !== null) attrs.numberFormat = format;
  if (start !== 1) attrs.start = start;
  return {
    type: "orderedList",
    ...(Object.keys(attrs).length > 0 ? { attrs } : {}),
    content: rows.map((row, index) => ({
      type: "listItem",
      content: parseListItemContent(row.slice(markers[index]?.[0].length ?? 0)),
    })),
  };
}

// A list item, like a cell, can hold an environment of its own (a figure, the
// nested tabular of a list inside a table cell). A \par inside one belongs to
// it, not to the item, so only a top-level break starts the next paragraph.
function splitParagraphs(source: string): string[] {
  const paragraphs: string[] = [];
  let depth = 0;
  let current = "";
  for (let index = 0; index < source.length; index += 1) {
    const environment = source.slice(index).match(/^\\(begin|end)\{[a-zA-Z*]+\}/);
    if (environment) {
      depth += environment[1] === "begin" ? 1 : -1;
      current += environment[0];
      index += environment[0].length - 1;
      continue;
    }
    if (
      depth === 0 &&
      source.startsWith("\\par", index) &&
      source[index - 1] !== "\\" &&
      !/[a-zA-Z]/.test(source[index + 4] ?? "")
    ) {
      paragraphs.push(current);
      current = "";
      index += 3;
      continue;
    }
    current += source[index];
  }
  paragraphs.push(current);
  return paragraphs;
}

// A cell paragraph that holds only a display-style equation is the exported
// form of a math block, so restore the block instead of demoting it to inline
// math. This keeps an equation placed in a cell through a source round trip.
function tableCellParagraphToNode(paragraph: string): DocumentNode {
  // A captioned picture in a cell is exported as a minipage holding the graphic
  // and its \captionof; read it back as the same block image so the caption is
  // not turned into cell text on the next sync.
  const minipage = paragraph
    .trim()
    .match(/^\\begin\{minipage\}\{[^{}]*\}([\s\S]*?)\\end\{minipage\}$/);
  const graphics = minipage?.[1].match(/\\includegraphics(?:\[([^\]]*)\])?\{([^}]*)\}/);
  const caption = minipage ? commandArgument(minipage[1], "\\captionof{figure}") : null;
  if (minipage && graphics && caption !== null) {
    const captionText = decodeLatexText(caption);
    const altComment = minipage[1].match(/% Sentence alt: ([^\r\n]*)/);
    // The alt comment is raw text, so it carries no escapes or guards.
    const altText = altComment ? decodeLatexText(altComment[1].trim(), false) : "";
    const rotation = imageRotation(graphics[1] ?? "");
    return {
      type: "image",
      attrs: {
        src: decodeLatexVerbatim(graphics[2]),
        alt: altText || captionText,
        caption: captionText,
        ...imageCropAttrs(graphics[1] ?? ""),
        ...(rotation !== null ? { rotation } : {}),
        ...pictureBorderFromSource(minipage[1]),
      },
    };
  }
  // A line break in a cell is exported as a \shortstack, so read the stack
  // back as the paragraph's own line breaks instead of literal text.
  const shortstack = paragraph
    .trim()
    .match(/^\\shortstack(?:\[[lcr]\])?\{([\s\S]*)\}$/);
  if (shortstack) {
    return { type: "paragraph", content: parseInline(shortstack[1]).content };
  }
  const list = tableCellListToNode(paragraph);
  if (list) return list;
  const content = parseInline(paragraph.trim()).content;
  const only = content.length === 1 ? content[0] : undefined;
  const latex = only?.type === "mathInline" ? attribute(only, "latex") ?? "" : "";
  const displayMatch = latex.match(/^\\displaystyle\s+([\s\S]*)$/);
  if (displayMatch) {
    return { type: "mathBlock", attrs: { latex: normaliseMathBody(displayMatch[1]), numbered: false } };
  }
  return { type: "paragraph", content };
}

// A tabular may hold another tabular (a list inside a cell), so the outer
// environment ends at its matching \end{tabular}, not at the first one.
// tabularx nests the same way, so both names count towards the same depth.
function matchingTabularEnd(block: string, from: number): number {
  let depth = 1;
  const pattern = /\\begin\{tabularx?\}|\\end\{tabularx?\}/g;
  pattern.lastIndex = from;
  for (let match = pattern.exec(block); match; match = pattern.exec(block)) {
    depth += match[0].startsWith("\\begin") ? 1 : -1;
    if (depth === 0) return match.index;
  }
  return -1;
}

// \tabcolsep is a TeX length; the model holds points, the unit the exporter
// writes. A value in another unit has no landing spot and is reported as
// unrepresentable instead of being rounded to a different padding.
function parseTableCellPadding(raw: string): number | null {
  const match = raw.trim().match(/^(\d+(?:\.\d+)?)\s*pt$/);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) && value >= 0 ? Number(value.toFixed(2)) : null;
}

// \arraystretch is a bare multiplier; only a positive number is meaningful.
function parseTableRowHeight(raw: string): number | null {
  const match = raw.trim().match(/^(\d+(?:\.\d+)?)$/);
  if (!match) return null;
  const value = Number(Number(match[1]).toFixed(2));
  return Number.isFinite(value) && value > 0 ? value : null;
}

// longtable is not nested in another longtable; its caption and head markers
// live inside the environment, so the first matching \end{longtable} closes it.
function matchingLongtableEnd(block: string, from: number): number {
  return block.indexOf("\\end{longtable}", from);
}

// A column spec keeps its braces: p{4cm}, @{} and >{...} all wrap arguments,
// so stopping at the first } would leave part of the spec in the first cell.
// tabularx puts its target width in a brace group ahead of the column spec;
// longtable may carry an optional position argument before its spec.
function tabularContent(block: string): {
  environment: "tabular" | "tabularx" | "longtable";
  spec: string;
  body: string;
  start: number;
  end: number;
  position: string | null;
} | null {
  const begin = block.match(/\\begin\{(tabularx?|longtable)\}/);
  if (!begin) return null;
  const environment = begin[1] as "tabular" | "tabularx" | "longtable";
  const start = begin.index ?? 0;
  let index = start + begin[0].length;
  while (index < block.length && /\s/.test(block[index])) index += 1;
  let position: string | null = null;
  if (environment === "longtable" && block[index] === "[") {
    const close = block.indexOf("]", index);
    if (close < 0) return null;
    position = block.slice(index + 1, close).trim();
    index = close + 1;
    while (index < block.length && /\s/.test(block[index])) index += 1;
  }
  if (environment === "tabularx") {
    const width = columnSpecGroup(block, index);
    if (!width) return null;
    index = width.end;
    // A hand-written source may put the column spec on the next line.
    while (index < block.length && /\s/.test(block[index])) index += 1;
  }
  let spec = "";
  if (block[index] === "{") {
    const close = findMatchingBrace(block, index);
    if (close < 0) return null;
    spec = block.slice(index + 1, close);
    index = close + 1;
  }
  const end =
    environment === "longtable"
      ? matchingLongtableEnd(block, index)
      : matchingTabularEnd(block, index);
  if (end < 0) return null;
  return { environment, spec, body: block.slice(index, end), start, end, position };
}

function columnSpecGroup(source: string, start: number): { content: string; end: number } | null {
  let index = start;
  while (index < source.length && /\s/.test(source[index])) index += 1;
  if (source[index] !== "{") return null;
  const close = findMatchingBrace(source, index);
  if (close < 0) return null;
  return { content: source.slice(index + 1, close), end: close + 1 };
}

interface ParsedColumnSpec {
  align: LatexColumnAlign;
  vertical: LatexVerticalAlign;
  // The percentage share encoded in the exporter's \dimexpr width spelling;
  // null for a default equal-width column or any non-canonical width.
  widthShare: number | null;
  canonical: boolean;
}

const EXPLICIT_COLUMN_WIDTH = /^\\dimexpr([0-9]*\.?[0-9]+)\\linewidth-2\\tabcolsep\\relax$/;
const EQUAL_COLUMN_WIDTH =
  /^\\dimexpr(?:(\d+)\\linewidth|\\linewidth)\/(\d+)-2\\tabcolsep\\relax$/;

// Column letters live at the top level of the spec; an l or c inside a braced
// width or modifier argument (p{4cm}, >{\centering}) does not describe a column.
// The vertical alignment comes from array's p/m/b letters, the horizontal one
// from the letter or the >{...} modifier the exporter writes ahead of them.
function parseColumnSpec(spec: string): { columns: ParsedColumnSpec[]; canonical: boolean } {
  const columns: ParsedColumnSpec[] = [];
  let canonical = true;
  let index = 0;
  let modifier: string | null = null;
  while (index < spec.length) {
    const character = spec[index];
    if (/\s/.test(character)) {
      index += 1;
      continue;
    }
    if (character === ">") {
      const group = columnSpecGroup(spec, index + 1);
      if (group) {
        modifier = group.content.replace(/\s+/g, "");
        index = group.end;
      } else {
        canonical = false;
        index += 1;
      }
      continue;
    }
    if (character === "<" || character === "@" || character === "!") {
      canonical = false;
      const group = columnSpecGroup(spec, index + 1);
      index = group ? group.end : index + 1;
      continue;
    }
    if (character === "|") {
      canonical = false;
      index += 1;
      continue;
    }
    if (character === "\\") {
      canonical = false;
      if (/[a-zA-Z]/.test(spec[index + 1] ?? "")) {
        let cursor = index + 1;
        while (cursor < spec.length && /[a-zA-Z]/.test(spec[cursor])) cursor += 1;
        index = cursor;
      } else {
        index += 2;
      }
      continue;
    }
    if (character === "{") {
      canonical = false;
      const group = columnSpecGroup(spec, index);
      index = group ? group.end : spec.length;
      continue;
    }
    if (character === "l" || character === "c" || character === "r") {
      if (modifier !== null) canonical = false;
      columns.push({ align: character, vertical: "top", widthShare: null, canonical: modifier === null });
      modifier = null;
      index += 1;
      continue;
    }
    // p, m and b take a width; the letter names the vertical alignment and a
    // >{...} modifier names the horizontal one. A bare p/m/b (as in a hand-
    // written p{4cm}) keeps the default left alignment and is not canonical.
    if (character === "p" || character === "m" || character === "b") {
      const vertical: LatexVerticalAlign =
        character === "m" ? "center" : character === "b" ? "bottom" : "top";
      let align: LatexColumnAlign = "l";
      if (modifier !== null) {
        if (modifier.includes("\\centering")) align = "c";
        else if (modifier.includes("\\raggedleft")) align = "r";
      }
      index += 1;
      const width = columnSpecGroup(spec, index);
      let widthShare: number | null = null;
      let columnCanonical = false;
      if (width) {
        index = width.end;
        const content = width.content.replace(/\s+/g, "");
        const explicit = content.match(EXPLICIT_COLUMN_WIDTH);
        if (explicit) {
          const share = Number(explicit[1]);
          if (Number.isFinite(share) && share > 0) widthShare = share;
        }
        const expectedModifier =
          align === "c"
            ? "\\centering\\arraybackslash"
            : align === "r"
              ? "\\raggedleft\\arraybackslash"
              : "\\raggedright\\arraybackslash";
        columnCanonical =
          modifier === expectedModifier &&
          (explicit !== null || EQUAL_COLUMN_WIDTH.test(content));
      } else {
        canonical = false;
      }
      columns.push({ align, vertical, widthShare, canonical: columnCanonical });
      if (!columnCanonical) canonical = false;
      modifier = null;
      continue;
    }
    // *{n}{spec} repeats a column spec n times.
    if (character === "*") {
      canonical = false;
      index += 1;
      const count = columnSpecGroup(spec, index);
      if (!count) continue;
      index = count.end;
      const repeated = columnSpecGroup(spec, index);
      if (!repeated) continue;
      index = repeated.end;
      const repeats = Math.min(64, Number.parseInt(count.content, 10) || 0);
      for (let repeat = 0; repeat < repeats; repeat += 1) {
        for (const column of parseColumnSpec(repeated.content).columns) {
          columns.push({ ...column, canonical: false });
        }
      }
      continue;
    }
    canonical = false;
    index += 1;
  }
  if (modifier !== null) canonical = false;
  return { columns, canonical };
}

interface TabularxColumn {
  align: LatexColumnAlign;
  vertical: LatexVerticalAlign;
  // The \hsize multiplier: 1 is the default equal share of the text width.
  multiplier: number;
  // Only X columns take a width ratio; a fixed l, c, r or p column does not.
  x: boolean;
}

// tabularx X columns carry their alignment and width share in a >{...}
// modifier. Read the modifiers in front of each X so a source round trip keeps
// both the ratios and the per-column alignment, and count fixed columns so the
// row-width check still knows how many columns the table declares.
function tabularxColumnLayout(spec: string): TabularxColumn[] {
  const columns: TabularxColumn[] = [];
  let index = 0;
  let modifier = "";
  while (index < spec.length) {
    const character = spec[index];
    if (character === "\\") {
      index += 2;
      continue;
    }
    if (character === "{") {
      const group = columnSpecGroup(spec, index);
      index = group ? group.end : spec.length;
      continue;
    }
    if (character === ">") {
      const group = columnSpecGroup(spec, index + 1);
      if (group) {
        modifier = group.content;
        index = group.end;
      } else {
        index += 1;
      }
      continue;
    }
    if (character === "X") {
      const hsize = modifier.match(/\\hsize\s*=\s*([0-9]*\.?[0-9]+)\s*\\hsize/);
      const multiplier = hsize ? Number(hsize[1]) : 1;
      columns.push({
        align: modifier.includes("\\raggedleft")
          ? "r"
          : modifier.includes("\\centering")
            ? "c"
            : "l",
        vertical: "top",
        multiplier: Number.isFinite(multiplier) && multiplier > 0 ? multiplier : 1,
        x: true,
      });
      modifier = "";
      index += 1;
      continue;
    }
    if (character === "l" || character === "c" || character === "r") {
      columns.push({ align: character, vertical: "top", multiplier: 1, x: false });
      modifier = "";
      index += 1;
      continue;
    }
    // p, m and b are fixed columns: they take a width but no ratio, and the
    // letter names their vertical alignment (p top, m centred, b bottom).
    if (character === "p" || character === "m" || character === "b") {
      columns.push({
        align: "l",
        vertical: character === "m" ? "center" : character === "b" ? "bottom" : "top",
        multiplier: 1,
        x: false,
      });
      index += 1;
      const width = columnSpecGroup(spec, index);
      if (width) index = width.end;
      modifier = "";
      continue;
    }
    if (character === "*") {
      index += 1;
      const count = columnSpecGroup(spec, index);
      if (!count) continue;
      index = count.end;
      const repeated = columnSpecGroup(spec, index);
      if (!repeated) continue;
      index = repeated.end;
      const repeats = Math.min(64, Number.parseInt(count.content, 10) || 0);
      for (let repeat = 0; repeat < repeats; repeat += 1) {
        columns.push(...tabularxColumnLayout(repeated.content));
      }
      modifier = "";
      continue;
    }
    index += 1;
  }
  return columns;
}

interface LongtableColumn {
  align: LatexColumnAlign;
  vertical: LatexVerticalAlign;
  // The share of \linewidth written into a p column, or null for a bare
  // l, c or r column that has no stored width.
  width: number | null;
}

// longtable p columns carry their width share in the p{...} argument and their
// alignment in a >{...} modifier, so read both back the way tabularx reads its
// X modifier. A bare l, c or r column keeps its alignment and no width.
function longtableColumnLayout(spec: string): LongtableColumn[] {
  const columns: LongtableColumn[] = [];
  let index = 0;
  let modifier = "";
  const modifierAlign = (fallback: LatexColumnAlign): LatexColumnAlign =>
    modifier.includes("\\centering")
      ? "c"
      : modifier.includes("\\raggedleft")
        ? "r"
        : modifier.includes("\\raggedright")
          ? "l"
          : fallback;
  while (index < spec.length) {
    const character = spec[index];
    if (character === "\\") {
      index += 2;
      continue;
    }
    if (character === "{") {
      const group = columnSpecGroup(spec, index);
      index = group ? group.end : spec.length;
      continue;
    }
    if (character === ">") {
      const group = columnSpecGroup(spec, index + 1);
      if (group) {
        modifier = group.content;
        index = group.end;
      } else {
        index += 1;
      }
      continue;
    }
    if (character === "l" || character === "c" || character === "r") {
      columns.push({ align: modifierAlign(character), vertical: "top", width: null });
      modifier = "";
      index += 1;
      continue;
    }
    if (character === "p" || character === "m" || character === "b") {
      const group = columnSpecGroup(spec, index + 1);
      let width: number | null = null;
      if (group) {
        const share = group.content.match(
          /([0-9]*\.?[0-9]+)\s*\\(?:linewidth|textwidth|hsize)/,
        );
        const value = share ? Number(share[1]) : Number.NaN;
        if (Number.isFinite(value) && value > 0) width = value;
      }
      columns.push({
        align: modifierAlign("l"),
        vertical: character === "m" ? "center" : character === "b" ? "bottom" : "top",
        width,
      });
      modifier = "";
      index += 1;
      if (group) index = group.end;
      continue;
    }
    if (character === "*") {
      index += 1;
      const count = columnSpecGroup(spec, index);
      if (!count) continue;
      index = count.end;
      const repeated = columnSpecGroup(spec, index);
      if (!repeated) continue;
      index = repeated.end;
      const repeats = Math.min(64, Number.parseInt(count.content, 10) || 0);
      for (let repeat = 0; repeat < repeats; repeat += 1) {
        columns.push(...longtableColumnLayout(repeated.content));
      }
      modifier = "";
      continue;
    }
    index += 1;
  }
  return columns;
}

// Ratios come back as integer percentages so the model stays independent of
// how many columns the table has: 0.8 and 1.2 in two columns are 40 and 60.
// Largest remainders make the shares add up to exactly 100.
function percentageShares(multipliers: number[]): number[] {
  const total = multipliers.reduce((sum, value) => sum + value, 0);
  const exact = multipliers.map((value) => (value / total) * 100);
  const shares = exact.map((value) => Math.floor(value));
  const remainder = 100 - shares.reduce((sum, value) => sum + value, 0);
  const byFraction = exact
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((left, right) => right.fraction - left.fraction);
  for (let step = 0; step < remainder; step += 1) {
    shares[byFraction[step % byFraction.length].index] += 1;
  }
  return shares;
}

function splitTableRow(row: string): string[] {
  const cells: string[] = [];
  let cell = "";
  let backslashes = 0;
  for (const character of row) {
    if (character === "&" && backslashes % 2 === 0) {
      cells.push(cell);
      cell = "";
      backslashes = 0;
      continue;
    }
    cell += character;
    backslashes = character === "\\" ? backslashes + 1 : 0;
  }
  cells.push(cell);
  return cells;
}

// Rules and \rowcolor are table design, not row content, so drop them before
// splitting a tabular or longtable section into row strings. A trailing empty
// fragment is the newline after the final row break, not a row of its own.
function tableRowStrings(source: string): string[] {
  const cleaned = source
    .replace(
      /\\(?:toprule|midrule|bottomrule|hline|addlinespace|cmidrule)(?![a-zA-Z])(?:\([^)]*\))?(?:\{[^}]*\})?/g,
      "",
    )
    .replace(/\\rowcolor\s*(?:\[[^\]]*\])?\s*\{[^{}]*\}/g, "");
  const parts = cleaned.split(/\\\\\s*(?:\[[^\]]*\])?\s*(?:\n|$)/);
  if (parts.length > 0 && parts[parts.length - 1].trim() === "") parts.pop();
  return parts.map((row) => row.trim());
}

// longtable carries its \caption and \label inside the environment, unlike a
// tabular inside a table float. On its own line the caption ends with \\, so
// remove the whole caption line once its commands are gone; otherwise the
// leftover row break would import as an empty table row.
function stripLongtableCaptionCommands(source: string): string {
  return source
    .split(/\r?\n/)
    .map((line) => {
      if (!/\\(?:captionsetup|caption|label)(?![a-zA-Z])/.test(line)) return line;
      let rest = line;
      for (const command of ["captionsetup", "caption", "label"]) {
        rest = stripBracedCommand(rest, command);
      }
      return /^\s*\\\\\s*$/.test(rest) ? "" : rest;
    })
    .join("\n");
}

// longtable splits its body into firsthead, head, foot and lastfoot sections.
// The data rows follow the last section marker, and the header rows live in
// firsthead (or head when firsthead is empty). The head markers are stripped so
// they never reach the cell parser.
function longtableSources(body: string): { header: string; body: string } {
  const markers = [
    ...body.matchAll(/\\end(firsthead|head|foot|lastfoot)(?![a-zA-Z])/g),
  ].map((match) => ({
    kind: match[1],
    start: match.index ?? 0,
    end: (match.index ?? 0) + match[0].length,
  }));
  if (markers.length === 0) return { header: "", body };
  const last = markers.reduce((latest, marker) =>
    marker.start > latest.start ? marker : latest,
  );
  const firstHead = markers.find((marker) => marker.kind === "firsthead");
  const head = markers.find((marker) => marker.kind === "head");
  let header = "";
  if (firstHead) {
    header = body.slice(0, firstHead.start);
    if (tableRowStrings(header).length === 0 && head && head.start > firstHead.end) {
      header = body.slice(firstHead.end, head.start);
    }
  } else if (head) {
    header = body.slice(0, head.start);
  }
  return { header, body: body.slice(last.end) };
}

// The wrappers a merged cell is written with carry its spans: \multicolumn a
// horizontal one, \multirow a vertical one. Both are table structure, not cell
// text, so the importer unwraps them before reading the cell's paragraphs.
interface TableCellSpec {
  content: string;
  colspan: number;
  rowspan: number;
  align: "left" | "center" | "right" | null;
  vertical: LatexVerticalAlign | null;
}

// \multicolumn{<span>}{<spec>}{<body>} needs balanced-brace parsing because
// the spec itself can hold m{<width>} braces. The whole cell must be the one
// command, like the exporter writes it.
function parseMulticolumn(
  raw: string,
): { colspan: number; spec: string; content: string } | null {
  if (!raw.startsWith("\\multicolumn")) return null;
  let index = "\\multicolumn".length;
  if (/[a-zA-Z]/.test(raw[index] ?? "")) return null;
  const spanGroup = columnSpecGroup(raw, index);
  if (!spanGroup) return null;
  index = spanGroup.end;
  const specGroup = columnSpecGroup(raw, index);
  if (!specGroup) return null;
  index = specGroup.end;
  const bodyGroup = columnSpecGroup(raw, index);
  if (!bodyGroup) return null;
  if (raw.slice(bodyGroup.end).trim() !== "") return null;
  const colspan = Math.max(1, Math.floor(Number(spanGroup.content.trim())));
  if (!Number.isFinite(colspan)) return null;
  return { colspan, spec: specGroup.content, content: bodyGroup.content.trim() };
}

// \multirow[<vpos>]{<rows>}[<bigstruts>]{<width>}[<vmove>]{<text>}. The width is
// `*` for the natural width and may be a dimension; the model has no width
// setting, so a hand-written dimension is read and written back as `*`.
const MULTI_ROW_CELL =
  /^\\multirow(?:\[([^\]]*)\])?\{(\d+)\}(?:\[[^\]]*\])?\{([^{}]*)\}(?:\[[^\]]*\])?\{([\s\S]*)\}$/;

function parseTableCellSpec(raw: string): TableCellSpec {
  let content = raw.trim();
  let colspan = 1;
  let align: TableCellSpec["align"] = null;
  let vertical: TableCellSpec["vertical"] = null;
  const multiColumn = parseMulticolumn(content);
  if (multiColumn) {
    colspan = multiColumn.colspan;
    const specSource = multiColumn.spec.replace(/\|/g, "").trim();
    const column = parseColumnSpec(specSource).columns[0];
    if (column) {
      align = column.align === "c" ? "center" : column.align === "r" ? "right" : "left";
      vertical = column.vertical;
    } else {
      align = specSource === "c" ? "center" : specSource === "r" ? "right" : "left";
    }
    content = multiColumn.content;
  }
  let rowspan = 1;
  const multiRow = content.match(MULTI_ROW_CELL);
  if (multiRow) {
    rowspan = Math.max(1, Number(multiRow[2]));
    const vpos = multiRow[1]?.trim();
    if (vpos === "t") vertical = "top";
    else if (vpos === "c") vertical = "center";
    else if (vpos === "b") vertical = "bottom";
    content = multiRow[4].trim();
  }
  return { content, colspan, rowspan, align, vertical };
}

function precedingBackslashes(source: string, index: number): number {
  let count = 0;
  for (let cursor = index - 1; cursor >= 0 && source[cursor] === "\\"; cursor -= 1) {
    count += 1;
  }
  return count;
}

// How many braces a preamble line opens, ignoring escaped braces and anything
// after an unescaped comment. Used to copy a multi-line style definition as a
// block instead of filtering its body line by line.
function braceDelta(line: string): number {
  let depth = 0;
  for (let index = 0; index < line.length; index += 1) {
    if (line[index] === "%" && precedingBackslashes(line, index) % 2 === 0) break;
    if (precedingBackslashes(line, index) % 2 === 1) continue;
    if (line[index] === "{") depth += 1;
    else if (line[index] === "}") depth -= 1;
  }
  return depth;
}

function stripLatexComment(line: string): string {
  for (let index = 0; index < line.length; index += 1) {
    if (line[index] === "%" && precedingBackslashes(line, index) % 2 === 0) {
      return line.slice(0, index);
    }
  }
  return line;
}

// `% Sentence ...` comments are structure the visual model writes and reads
// back (an image's alt text, a table's header flag, a in-cell list's marker),
// not the author's prose comments.
function isSentenceMarkerComment(comment: string): boolean {
  return (
    comment.startsWith("% Sentence alt:") ||
    comment.startsWith("% Sentence table header:") ||
    comment.startsWith("% Sentence list bullet:") ||
    comment.startsWith("% Sentence list number:") ||
    comment.startsWith("% Sentence list layout:") ||
    comment.startsWith("% Sentence source") ||
    comment.startsWith("% Sentence tab stops:")
  );
}

// LaTeX drops everything from an unescaped % to the end of the line, so comments
// must not become body text. The metadata markers above are read back while
// parsing, so they are the comments kept in the body.
function stripBodyComment(line: string): string {
  for (let index = 0; index < line.length; index += 1) {
    if (line[index] !== "%" || precedingBackslashes(line, index) % 2 === 1) continue;
    if (isSentenceMarkerComment(line.slice(index))) return line;
    return line.slice(0, index).replace(/[ \t]+$/, "");
  }
  return line;
}

// Real papers keep \title, \author and friends after \begin{document}; the
// metadata is read from them separately, so the body must not treat them as
// text. The argument can span lines and nest braces.
function stripCommandArgument(text: string, command: string): string {
  const start = text.indexOf(`\\${command}{`);
  if (start < 0) return text;
  let depth = 0;
  let index = start + command.length + 1;
  for (; index < text.length; index += 1) {
    const char = text[index];
    if (char === "\\") {
      index += 1;
      continue;
    }
    if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        index += 1;
        break;
      }
    }
  }
  return stripCommandArgument(text.slice(0, start) + text.slice(index), command);
}

function stripBodyComments(source: string): string {
  const lines: string[] = [];
  let verbatimEnd: string | null = null;
  for (const line of source.split(/\r?\n/)) {
    if (verbatimEnd) {
      lines.push(line);
      if (line.includes(verbatimEnd)) verbatimEnd = null;
      continue;
    }
    const open = line.match(/\\begin\{(verbatim|Verbatim)\}/);
    if (open && !line.includes(`\\end{${open[1]}}`)) {
      lines.push(line);
      verbatimEnd = `\\end{${open[1]}}`;
      continue;
    }
    const stripped = stripBodyComment(line);
    // A comment swallows its own newline in LaTeX, so a comment-only line must
    // not split the paragraph around it.
    if (!stripped.trim() && line.trim()) continue;
    lines.push(stripped);
  }
  return lines.join("\n");
}

// A parse failure with a line the source pane can point at. Structural errors
// found while scanning the source know their position; everything else stays a
// plain Error so callers do not invent a line they cannot verify.
export class LatexParseError extends Error {
  readonly line: number;

  constructor(message: string, line: number) {
    super(line > 0 ? `${message} (line ${line})` : message);
    this.name = "LatexParseError";
    this.line = line;
  }
}

function lineNumberAt(source: string, offset: number): number {
  let line = 1;
  for (let index = 0; index < offset && index < source.length; index += 1) {
    if (source[index] === "\n") line += 1;
  }
  return line;
}

function assertBalancedEnvironments(source: string, firstLine = 1): void {
  const stack: { name: string; line: number }[] = [];
  const pattern = /\\(begin|end)\{([a-zA-Z*]+)\}/g;
  let verbatim: string | null = null;
  const rawLines = source.split(/\r?\n/);

  for (let lineIndex = 0; lineIndex < rawLines.length; lineIndex += 1) {
    let line: string = verbatim ? rawLines[lineIndex] : stripLatexComment(rawLines[lineIndex]);
    const lineNumber = firstLine + lineIndex;
    if (verbatim) {
      const close = line.indexOf(`\\end{${verbatim}}`);
      if (close < 0) continue;
      line = line.slice(close + verbatim.length + 6);
      stack.pop();
      verbatim = null;
    }
    for (const match of line.matchAll(pattern)) {
      const index = match.index ?? 0;
      if (precedingBackslashes(line, index) % 2 === 1) continue;
      const command = match[1];
      const name = match[2];
      if (command === "begin") {
        stack.push({ name, line: lineNumber });
        if (
          (name === "verbatim" || name === "Verbatim") &&
          !line.includes(`\\end{${name}}`, index + match[0].length)
        ) {
          verbatim = name;
          break;
        }
      } else {
        const open = stack.pop();
        if (open?.name !== name) {
          throw new LatexParseError(`Invalid LaTeX: unbalanced environment "${name}".`, lineNumber);
        }
      }
    }
  }
  if (stack.length > 0) {
    const open = stack[stack.length - 1];
    throw new LatexParseError(
      `Invalid LaTeX: unbalanced environment "${open.name}".`,
      open.line,
    );
  }
}

function assertBalancedBraces(source: string, firstLine = 1): void {
  let depth = 0;
  const openLines: number[] = [];
  let verbatim: string | null = null;
  const rawLines = source.split(/\r?\n/);

  for (let lineIndex = 0; lineIndex < rawLines.length; lineIndex += 1) {
    let line: string = verbatim ? rawLines[lineIndex] : stripLatexComment(rawLines[lineIndex]);
    const lineNumber = firstLine + lineIndex;
    if (verbatim) {
      const close = line.indexOf(`\\end{${verbatim}}`);
      if (close < 0) continue;
      line = line.slice(close + verbatim.length + 6);
      verbatim = null;
    }
    for (let index = 0; index < line.length; index += 1) {
      const character = line[index];
      if (character !== "{" && character !== "}") continue;
      if (precedingBackslashes(line, index) % 2 === 1) continue;
      if (character === "{") {
        depth += 1;
        openLines.push(lineNumber);
        continue;
      }
      depth -= 1;
      openLines.pop();
      if (depth < 0) {
        throw new LatexParseError("Invalid LaTeX: unexpected closing brace.", lineNumber);
      }
    }
    const verbatimStart = line.match(/\\begin\{(verbatim|Verbatim)\}/);
    if (
      verbatimStart &&
      !line.includes(
        `\\end{${verbatimStart[1]}}`,
        (verbatimStart.index ?? 0) + verbatimStart[0].length,
      )
    ) {
      verbatim = verbatimStart[1];
    }
  }
  if (depth > 0) {
    // Point at the outermost brace still open: that is where the construct the
    // user has to fix begins, even when later lines added nested braces.
    throw new LatexParseError("Invalid LaTeX: missing closing brace.", openLines[0]);
  }
}

// An unclosed math delimiter is not body text: LaTeX refuses to compile it, and
// reading it as text turns the delimiter into escaped literal characters on the
// way back out. Report it like an unbalanced brace instead.
function assertBalancedMath(source: string, firstLine = 1): void {
  let dollars = 0;
  // `$$` opens display math as one delimiter, not as two inline dollars, so it
  // needs a partner of its own. Counting the two `$` separately makes a lone
  // opening `$$` look balanced and the formula is then read as text.
  let displayOpen = false;
  let parenOpen = false;
  let bracketOpen = false;
  let verbatim: string | null = null;
  // The line each delimiter was opened on, so the error points at the formula
  // the user has to finish rather than at the line where the scan gave up.
  let dollarsLine = 0;
  let displayLine = 0;
  let parenLine = 0;
  let bracketLine = 0;
  const rawLines = source.split(/\r?\n/);

  for (let lineIndex = 0; lineIndex < rawLines.length; lineIndex += 1) {
    let line: string = verbatim ? rawLines[lineIndex] : stripLatexComment(rawLines[lineIndex]);
    const lineNumber = firstLine + lineIndex;
    if (verbatim) {
      const close = line.indexOf(`\\end{${verbatim}}`);
      if (close < 0) continue;
      line = line.slice(close + verbatim.length + 6);
      verbatim = null;
    }
    for (let index = 0; index < line.length; index += 1) {
      if (line[index] === "$") {
        if (precedingBackslashes(line, index) % 2 === 1) continue;
        if (line[index + 1] === "$") {
          if (!displayOpen) displayLine = lineNumber;
          displayOpen = !displayOpen;
          index += 1;
          continue;
        }
        if (dollars % 2 === 0) dollarsLine = lineNumber;
        dollars += 1;
        continue;
      }
      if (line[index] !== "\\" || precedingBackslashes(line, index) % 2 === 1) continue;
      const command = line[index + 1];
      if (command === "h" && line.startsWith("\\href", index)) {
        // The URL argument may hold a literal `$` (an address with a dollar
        // sign), which is part of the link and not a math delimiter.
        const urlOpen = line.indexOf("{", index + 5);
        const urlClose = urlOpen >= 0 ? findMatchingBrace(line, urlOpen) : -1;
        if (urlClose > 0) index = urlClose;
        continue;
      }
      if (command === "(" || command === ")") {
        if (command === "(" && parenOpen) {
          throw new LatexParseError('Invalid LaTeX: unclosed math delimiter "\\(".', parenLine);
        }
        if (command === ")" && !parenOpen) {
          throw new LatexParseError('Invalid LaTeX: unexpected closing math delimiter "\\)".', lineNumber);
        }
        parenOpen = command === "(";
        if (parenOpen) parenLine = lineNumber;
      } else if (command === "[" || command === "]") {
        // \\[2pt] is a line-break length, so only the outer backslash counts.
        if (command === "[" && bracketOpen) {
          throw new LatexParseError('Invalid LaTeX: unclosed math delimiter "\\[".', bracketLine);
        }
        if (command === "]" && !bracketOpen) {
          throw new LatexParseError('Invalid LaTeX: unexpected closing math delimiter "\\]".', lineNumber);
        }
        bracketOpen = command === "[";
        if (bracketOpen) bracketLine = lineNumber;
      } else {
        continue;
      }
      index += 1;
    }
    const verbatimStart = line.match(/\\begin\{(verbatim|Verbatim)\}/);
    if (
      verbatimStart &&
      !line.includes(
        `\\end{${verbatimStart[1]}}`,
        (verbatimStart.index ?? 0) + verbatimStart[0].length,
      )
    ) {
      verbatim = verbatimStart[1];
    }
    // Math mode cannot cross a paragraph break, so every delimiter still open
    // there is unbalanced rather than a formula continuing on the next line.
    if (!line.trim()) {
      if (displayOpen) {
        throw new LatexParseError('Invalid LaTeX: unclosed math delimiter "$$".', displayLine);
      }
      if (dollars % 2 === 1) {
        throw new LatexParseError('Invalid LaTeX: unclosed math delimiter "$".', dollarsLine);
      }
      if (parenOpen) {
        throw new LatexParseError('Invalid LaTeX: unclosed math delimiter "\\(".', parenLine);
      }
      if (bracketOpen) {
        throw new LatexParseError('Invalid LaTeX: unclosed math delimiter "\\[".', bracketLine);
      }
      dollars = 0;
    }
  }
  if (dollars % 2 === 1) {
    throw new LatexParseError('Invalid LaTeX: unclosed math delimiter "$".', dollarsLine);
  }
  if (displayOpen) {
    throw new LatexParseError('Invalid LaTeX: unclosed math delimiter "$$".', displayLine);
  }
  if (parenOpen) {
    throw new LatexParseError('Invalid LaTeX: unclosed math delimiter "\\(".', parenLine);
  }
  if (bracketOpen) {
    throw new LatexParseError('Invalid LaTeX: unclosed math delimiter "\\[".', bracketLine);
  }
}

// A formula that KaTeX cannot render would also fail the PDF build. Reject it
// while importing so Apply reports the error instead of claiming a successful
// sync and leaving a .tex that Tectonic cannot compile.
function assertValidMath(nodes: DocumentNode[]): void {
  for (const node of nodes) {
    if (node.type === "mathInline" || node.type === "mathBlock") {
      const display = node.type === "mathBlock";
      const environment = attribute(node, "environment") ?? "";
      if (latexHasError(attribute(node, "latex") ?? "", display, environment)) {
        throw new Error(
          "Invalid LaTeX: this math formula could not be rendered. Check the syntax and try again.",
        );
      }
    }
    if (node.content) assertValidMath(node.content);
  }
}

// A `\begin{document}`/`\end{document}` inside a verbatim environment is code
// shown to the reader, not a document delimiter, so verbatim bodies are blanked
// out before the delimiters are searched. Masking instead of removing keeps the
// offsets aligned with the original source.
function maskVerbatim(latex: string): string {
  const starts = ["\\begin{verbatim}", "\\begin{Verbatim}"].map((open) => ({ open, close: open.replace("begin", "end") }));
  let masked = "";
  let index = 0;
  while (index < latex.length) {
    const next = starts
      .map(({ open, close }) => ({ start: latex.indexOf(open, index), close }))
      .filter((item) => item.start >= 0)
      .sort((a, b) => a.start - b.start)[0];
    if (!next) break;
    const end = latex.indexOf(next.close, next.start + 14);
    if (end < 0) break;
    masked += latex.slice(index, next.start);
    masked += latex.slice(next.start, end + next.close.length).replace(/[^\n]/g, " ");
    index = end + next.close.length;
  }
  return masked + latex.slice(index);
}

// The exporter wraps a two-column body in multicols. The wrapper is a
// document-wide setting, not a block, so applying a source drops it; verbatim
// is printed as typed, so a code sample showing the environment is left alone.
function stripMulticolsWrapper(source: string): string {
  return source
    .split(/(\\begin\{verbatim\}[\s\S]*?\\end\{verbatim\}|\\begin\{Verbatim\}[\s\S]*?\\end\{Verbatim\})/)
    .map((part, index) =>
      index % 2 === 1
        ? part
        : part
            // The optional argument is a heading local to the environment;
            // the model has nowhere to keep it, so it is reported by
            // unrepresentableLatexFeatures rather than read as body text.
            .replace(/\\begin\{multicols\}\{2\}(?:\[[^\]\r\n]*\])?[ \t]*\r?\n?/g, "")
            .replace(/\\end\{multicols\}[ \t]*\r?\n?/g, ""),
    )
    .join("");
}

// LaTeX ignores a `%`-commented `\begin{document}`/`\end{document}`, so the
// delimiters have to be searched on comment-stripped lines. Searching the raw
// source would let a commented-out `\end{document}` truncate the document.
function findDocumentDelimiter(latex: string, needle: string, from: number): number {
  const masked = maskVerbatim(latex);
  let offset = 0;
  for (const line of masked.split("\n")) {
    const start = offset;
    offset += line.length + 1;
    if (offset <= from) continue;
    const index = stripLatexComment(line).indexOf(needle, Math.max(0, from - start));
    if (index >= 0) return start + index;
  }
  return -1;
}

// LaTeX ignores everything after `\end{document}`, and the body import stops
// there, so text typed after it used to vanish while the source pane kept
// showing it and the save reported success. Only blank lines and comments may
// follow the end marker; anything else is rejected so the draft stays unsaved
// and visible until it is moved inside the document.
function trailingDocumentText(latex: string): string | null {
  for (const line of latex.split(/\r?\n/)) {
    const text = stripLatexComment(line).trim();
    if (text) return text;
  }
  return null;
}

// The page-colour token and its generated definition are settings, not project
// preamble: even after \nopagecolor clears the page or another token wins, the
// old generated lines must not stay behind in the project preamble.
function isGeneratedPageColorLine(text: string): boolean {
  if (/^\\nopagecolor(?![a-zA-Z])$/.test(text)) return true;
  const page = text.match(/^\\pagecolor(?![a-zA-Z])\s*\{([^{}]*)\}$/);
  if (page) return pageColorTokenFromLatex(page[1].trim()) !== null;
  const definition = text.match(
    /^\\providecolor\s*\{([^{}]*)\}\s*\{HTML\}\s*\{([0-9a-fA-F]{6})\}$/,
  );
  if (!definition) return false;
  const option = PAGE_COLOR_OPTIONS.find((candidate) => candidate.key === definition[1].trim());
  return option !== undefined && option.hex.toUpperCase() === definition[2].toUpperCase();
}

// \pagecolor's argument is itself a brace group, so the brace-masking that
// protects layout settings cannot see it. Walk the preamble at top level
// instead: a \pagecolor written inside a macro body stays the macro's, and the
// last command before \begin{document} wins, with \nopagecolor clearing it.
function pageColorFromPreamble(latex: string): PageColorToken | null {
  const preamble = stripBodyComments(preambleSource(latex));
  let token: PageColorToken | null = null;
  let depth = 0;
  for (let index = 0; index < preamble.length; index += 1) {
    const char = preamble[index];
    if (char === "\\") {
      if (depth === 0) {
        if (
          preamble.startsWith("\\nopagecolor", index) &&
          !/[a-zA-Z]/.test(preamble[index + 12] ?? "")
        ) {
          token = "default";
          index += 11;
          continue;
        }
        if (
          preamble.startsWith("\\pagecolor", index) &&
          !/[a-zA-Z]/.test(preamble[index + 10] ?? "")
        ) {
          let cursor = index + 10;
          while (cursor < preamble.length && /\s/.test(preamble[cursor])) cursor += 1;
          if (preamble[cursor] === "{") {
            const close = findMatchingBrace(preamble, cursor);
            if (close > cursor) {
              token =
                pageColorTokenFromLatex(preamble.slice(cursor + 1, close).trim()) ?? "default";
              index = close;
              continue;
            }
          }
        }
      }
      // Skip the rest of the control sequence: a word, or one escaped symbol.
      if (/[a-zA-Z]/.test(preamble[index + 1] ?? "")) {
        let cursor = index + 1;
        while (cursor < preamble.length && /[a-zA-Z]/.test(preamble[cursor])) cursor += 1;
        index = cursor - 1;
      } else {
        index += 1;
      }
      continue;
    }
    if (char === "{") depth += 1;
    else if (char === "}") depth = Math.max(0, depth - 1);
  }
  return token;
}

// The visual table model keeps one alignment per column, a caption's visible
// text and no free-standing comments, so hand-written constructs such as a
// ruled p{} column spec, a caption's optional short form or an explanatory
// comment have nowhere to live. Name them when a draft is imported so the next
// regeneration from the visual document can say what it drops instead of
// rewriting the pane without notice.
export function unrepresentableLatexFeatures(latex: string): string[] {
  let body: string;
  try {
    body = documentBody(latex).body;
  } catch {
    return [];
  }
  const masked = maskVerbatim(body);
  const features: string[] = [];
  for (const match of masked.matchAll(/\\begin\{tabular\}(?:\s*\[[^\]]*\])?\s*\{/g)) {
    const open = (match.index ?? 0) + match[0].length - 1;
    const close = findMatchingBrace(masked, open);
    if (close < 0) continue;
    const spec = masked.slice(open + 1, close).replace(/\s+/g, "");
    // A list inside a table cell is exported as this one-column tabular, so it
    // is the visual model's own form rather than a hand-written specification.
    if (spec === "@{}l@{}") continue;
    if (!parseColumnSpec(spec).canonical) {
      features.push("the hand-written table column specification");
      break;
    }
  }
  // The visual model holds one page background from the design tokens,
  // spelled as \pagecolor{token}. Any other colour name has no setting and
  // would be dropped by the next export.
  if (
    [...stripBodyComments(maskVerbatim(latex)).matchAll(
      /\\pagecolor(?![a-zA-Z])\s*\{([^{}]*)\}/g,
    )].some((match) => pageColorTokenFromLatex(match[1].trim()) === null)
  ) {
    features.push("a hand-written page colour");
  }
  // The visual model holds one header shade, spelled with the exporter's named
  // token. A row colour written some other way has no setting, so an Apply
  // would recolour it or drop it.
  if (
    [...masked.matchAll(/\\rowcolor\s*(?:\[[^\]]*\])?\s*\{([^{}]*)\}/g)].some(
      (match) => match[1].trim() !== TABLE_HEADER_SHADE,
    )
  ) {
    features.push("a hand-written row colour");
  }
  // threeparttable options, labeled note items and \tnote cell markers have no
  // field in the visual model; regenerating would drop them silently.
  if (
    /\\begin\{threeparttable\}\s*\[/.test(masked) ||
    /\\begin\{tablenotes\}\s*\[/.test(masked) ||
    [...masked.matchAll(/\\begin\{tablenotes\}([\s\S]*?)\\end\{tablenotes\}/g)].some(
      (match) => /\\item\s*\[/.test(match[1]),
    ) ||
    /\\tnote(?![a-zA-Z])/.test(masked)
  ) {
    features.push("a hand-written table note option");
  }
  // The table padding is held in points and the row height as a positive
  // multiplier. A length in another unit or a zero stretch has no setting, so
  // an Apply would quietly change the spacing.
  if (
    [...masked.matchAll(/\\setlength\s*\{\s*\\tabcolsep\s*\}\s*\{([^{}]*)\}/g)].some(
      (match) => parseTableCellPadding(match[1]) === null,
    )
  ) {
    features.push("a hand-written table cell padding");
  }
  if (
    [...masked.matchAll(/\\renewcommand\s*\{\s*\\arraystretch\s*\}\s*\{([^{}]*)\}/g)].some(
      (match) => parseTableRowHeight(match[1]) === null,
    )
  ) {
    features.push("a hand-written table row height");
  }
  if (/\\caption\s*\[/.test(stripBodyComments(masked))) {
    features.push("the optional short caption");
  }
  // \captionof{figure} is the Caption style's own spelling; a caption written
  // for another float class has no gallery entry and cannot be held.
  if (/\\captionof\s*\{(?!figure\})/.test(stripBodyComments(masked))) {
    features.push("a caption for a non-figure float");
  }
  // The model holds lettrine's line count and nothing else. Other options
  // change the shape of the cap, so an Apply would silently regenerate the
  // paragraph without them; report the loss instead.
  const dropCapOptions = [
    ...stripBodyComments(masked).matchAll(/\\lettrine\s*\[([^\]]*)\]/g),
  ];
  if (
    dropCapOptions.some((match) =>
      match[1]
        .split(",")
        .map((option) => option.trim())
        .filter(Boolean)
        .some((option) => {
          const lines = option.match(/^lines\s*=\s*(\d+)$/);
          return (
            !lines ||
            Number(lines[1]) < DROP_CAP_MIN_LINES ||
            Number(lines[1]) > DROP_CAP_MAX_LINES
          );
        }),
    )
  ) {
    features.push("a hand-written drop cap option");
  }
  // The geometry package line and \newgeometry in one of the three shipped
  // margin sizes are the visual model's own spelling. A hand-written size has
  // no section preset to land on, and rounding it would print different
  // margins than the source asks for.
  const geometryPackage = stripBodyComments(preambleSource(latex)).match(
    /\\usepackage\s*\[([^\]]*)\]\s*\{geometry\}/,
  );
  const newGeometries = [...masked.matchAll(/\\newgeometry\s*\{([^}]*)\}/g)];
  if (
    (geometryPackage && marginsFromGeometry(geometryPackage[1]) === null) ||
    newGeometries.some((match) => marginsFromGeometry(match[1]) === null)
  ) {
    features.push("a hand-written page geometry");
  }
  // The model holds one header, printed centered or on the outer edge. A
  // hand-written inner/outer or per-parity header has no field to land on, so
  // regenerating would silently change which pages print it.
  const fancyHeadPositions = [
    ...stripBodyComments(preambleSource(latex)).matchAll(/\\fancyhead\s*\[([^\]]*)\]\s*\{/g),
  ].map((match) => match[1].replace(/\s+/g, ""));
  if (new Set(fancyHeadPositions).size > 1) {
    features.push("separate odd and even headers");
  } else if (
    fancyHeadPositions.some(
      (position) => position !== "C" && position !== "LE,RO" && position !== "RO,LE",
    )
  ) {
    features.push("a hand-written header position");
  }
  // The first-page variant is the blank one; text typed into that style has
  // no field in the model and would otherwise be flattened away on Apply. The
  // style name and body brace may be spaced, so each block is found by regex
  // and its argument read with the balanced-brace helper. Every definition is
  // checked: a project preamble can hold a second one beside the generated
  // style and the later definition wins.
  const firstPageStyleBodies = [
    ...latex.matchAll(/\\fancypagestyle\s*\{\s*first\s*\}/g),
  ].flatMap((match) => {
    const open = latex.indexOf("{", (match.index ?? 0) + match[0].length);
    if (open < 0) return [];
    const close = findMatchingBrace(latex, open);
    return close < 0 ? [] : [latex.slice(open + 1, close)];
  });
  if (
    firstPageStyleBodies.some(
      (body) => body.replace(/%[^\n]*/g, "").replace(/\s+/g, "") !== "\\fancyhf{}",
    )
  ) {
    features.push("a hand-written first-page header");
  }
  // multicols{2} is the visual model's own two-column spelling. The starred
  // form leaves the final page ragged, and any other count has no setting, so
  // an Apply has to report them instead of rewriting the layout.
  const multicols = [
    ...stripBodyComments(masked).matchAll(/\\begin\{multicols(\*?)\}\{(\d+)\}/g),
  ];
  if (multicols.some((match) => match[1] === "*")) {
    features.push("an unbalanced multicols environment");
  }
  if (multicols.some((match) => match[2] !== "2")) {
    features.push("a hand-written column count");
  }
  if (/\\begin\{multicols\*?\}\{\d+\}\s*\[/.test(stripBodyComments(masked))) {
    features.push("a multicols local title");
  }
  // multicols drops every float, so the exporter never writes a wrapfigure
  // into the columns. A hand-written one comes back as a plain pinned figure,
  // which is a layout change worth reporting rather than doing silently.
  const classOptions = latex.match(/\\documentclass(?:\[([^\]]*)\])?/)?.[1] ?? "";
  if (
    (multicols.length > 0 || /\btwocolumn\b/.test(classOptions)) &&
    /\\begin\{wrapfigure\}/.test(stripBodyComments(masked))
  ) {
    features.push("a wrapped figure inside a two-column layout");
  }
  // Keep with next is the model's own \needspace{3\baselineskip} plus
  // \nopagebreak[4]. Any other reserve is a hand-written length the setting
  // cannot carry, so a regeneration would silently change it.
  const needspaces = [...stripBodyComments(masked).matchAll(/\\needspace\s*\{([^}]*)\}/g)];
  if (needspaces.some((match) => match[1].trim() !== "3\\baselineskip")) {
    features.push("a hand-written keep-with-next length");
  }
  // The visual model holds one document-wide page number format. Upper-case
  // roman and the letter formats have no setting, and a switch after the text
  // has started (roman front matter followed by arabic body, or a lone command
  // after a title page) would be flattened into one format, so both are
  // reported rather than regenerated away.
  const numberedBody = stripBodyComments(masked);
  const pageNumberings = [
    ...numberedBody.matchAll(/\\pagenumbering\s*\{([a-zA-Z]+)\}/g),
  ];
  const numberingStartsBody =
    pageNumberings.length === 1 &&
    numberedBody.slice(0, pageNumberings[0].index ?? 0).trim() === "";
  // A \setcounter{page} paired with a \newgeometry boundary is a section
  // restart the model holds. One after the body has started, or a second one,
  // is a mid-document reset with no field, so report it rather than flatten it.
  const countersWithoutRestarts = numberedBody.replace(
    /\\newgeometry\s*\{[^}]*\}\s*\\setcounter\s*\{page\}\s*\{-?\d+\}/g,
    "",
  );
  const pageCounterChange = [
    ...countersWithoutRestarts.matchAll(/\\setcounter\s*\{page\}\s*\{-?\d+\}/g),
  ].some((match) => {
    const before = countersWithoutRestarts.slice(0, match.index ?? 0);
    return !/^(?:\s|\\(?:pagenumbering\s*\{[a-zA-Z]+\}|maketitle|thispagestyle\s*\{\s*first\s*\}))*$/.test(
      before,
    );
  });
  if (pageNumberings.some((match) => match[1] !== "arabic" && match[1] !== "roman")) {
    features.push("a hand-written page numbering format");
  } else if (
    (pageNumberings.length > 0 && !numberingStartsBody) ||
    pageCounterChange
  ) {
    features.push("a mid-document page numbering change");
  }
  // Line numbers are document-wide. The only per-region scope the model holds
  // is "restart each section", which the exporter spells as a starred
  // \linenumbers in its own block right before a \section. A \nolinenumbers
  // that switches a region off, or a reset anywhere else, has no setting and
  // would be flattened into the whole-document switch.
  const switchPattern = /\\linenumbers(\*)?|\\nolinenumbers/g;
  let numberingOn = false;
  let lineNumberChange = false;
  const preambleLineNumbers = stripBodyComments(maskVerbatim(preambleSource(latex)));
  for (const match of preambleLineNumbers.matchAll(switchPattern)) {
    if (match[0] === "\\nolinenumbers") {
      if (numberingOn) lineNumberChange = true;
      numberingOn = false;
    } else {
      numberingOn = true;
    }
  }
  const lineNumberBody = stripBodyComments(masked);
  for (const match of lineNumberBody.matchAll(switchPattern)) {
    const rest = lineNumberBody.slice((match.index ?? 0) + match[0].length);
    if (
      match[1] === "*" &&
      numberingOn &&
      // An aligned heading is wrapped in a group, so the reset's block may be
      // followed by {\centering ... \section{...}\par} rather than the command.
      /^\s*(?:\{\s*\\(?:centering|raggedright|raggedleft)\s+)?\\section\*?(?:\[[^\]]*\])?\{/.test(
        rest,
      )
    ) {
      continue;
    }
    lineNumberChange = true;
  }
  if (lineNumberChange) features.push("a mid-document line numbering change");
  // Paragraph indents are centimetres in the visual model. An adjustwidth
  // dimension in any other unit (or a hand-written parindent/hangindent that
  // is not a clean centimetre value) would be silently rounded away, so report
  // it.
  const adjustwidthBlocks = [
    ...numberedBody.matchAll(/\\begin\{adjustwidth\}\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g),
  ];
  const hasHandWrittenIndent =
    adjustwidthBlocks.some(
      (match) => parseCmValue(match[1]) === null || parseCmValue(match[2]) === null,
    ) ||
    [...numberedBody.matchAll(/\\setlength\{\\(?:parindent|hangindent)\}\{([^{}]*)\}/g)].some(
      (match) => parseCmValue(match[1]) === null,
    );
  if (hasHandWrittenIndent) features.push("a hand-written paragraph indent");
  const hasComment = masked.split(/\r?\n/).some((line) => {
    for (let index = 0; index < line.length; index += 1) {
      if (line[index] !== "%" || precedingBackslashes(line, index) % 2 === 1) continue;
      return !isSentenceMarkerComment(line.slice(index));
    }
    return false;
  });
  if (hasComment) features.push("a comment");
  return features;
}

function documentBody(latex: string): { body: string; startLine: number } {
  const begin = "\\begin{document}";
  const end = "\\end{document}";
  const beginIndex = findDocumentDelimiter(latex, begin, 0);
  if (beginIndex < 0) {
    throw new Error("Invalid LaTeX: missing \\begin{document}.");
  }
  const endIndex = findDocumentDelimiter(latex, end, beginIndex + begin.length);
  if (endIndex < 0) {
    throw new Error("Invalid LaTeX: missing \\end{document}.");
  }
  const trailing = trailingDocumentText(latex.slice(endIndex + end.length));
  if (trailing) {
    const snippet = trailing.length > 40 ? `${trailing.slice(0, 40)}...` : trailing;
    throw new Error(
      `Invalid LaTeX: text after \\end{document} is not part of the document ("${snippet}"). Move it before \\end{document}.`,
    );
  }
  const bodyStart = beginIndex + begin.length;
  return {
    body: latex.slice(bodyStart, endIndex),
    startLine: lineNumberAt(latex, bodyStart),
  };
}

// A heading that holds a footnote or endnote is exported with an implicit
// short title so the note does not run while LaTeX writes the .toc entry. The
// importer cannot tell that argument from one the author typed, but when it is
// exactly the title with its notes removed it is the exporter's own spelling;
// keeping it would pin the contents entry to text the heading no longer has.
function noteFreeHeadingSource(source: string): string {
  let text = source;
  for (;;) {
    const note = /(?:\\protect\s*)?\\(?:footnote|endnote)(?:\[[^\]]*\])?\{/.exec(text);
    const pair =
      /(?:\\protect\s*)?\\footnotemark\[[^\]]*\][ \t\r\n]*(?:\\protect\s*)?\\footnotetext\[[^\]]*\]\{/.exec(
        text,
      );
    const wrapper = /\{\s*(?:\\protect\s*)?\\renewcommand\{\\thefootnote\}\{/.exec(text);
    const start = Math.min(
      note?.index ?? Infinity,
      pair?.index ?? Infinity,
      wrapper?.index ?? Infinity,
    );
    if (!Number.isFinite(start)) return text;
    let end: number;
    if (note && note.index === start) {
      const open = start + note[0].length - 1;
      const close = findMatchingBrace(text, open);
      if (close < 0) return text;
      end = close + 1;
    } else if (pair && pair.index === start) {
      const open = start + pair[0].length - 1;
      const close = findMatchingBrace(text, open);
      if (close < 0) return text;
      end = close + 1;
    } else {
      const parsed = parseCustomMarkFootnoteGroup(text, start);
      if (!parsed) return text;
      end = parsed.end;
    }
    text = text.slice(0, start) + text.slice(end);
  }
}

// `\section{Title}\label{sec:title}` puts a reference target on the same line
// as its heading. The label is metadata, not part of the title, so it has to be
// split off before the braces are matched or the last `}` becomes text.
// `\section[Short]{Title}` carries an optional short title for the table of
// contents: it is not heading text either, but it must survive the round trip.
function parseHeadingBlock(
  block: string,
): {
  level: number;
  title: string;
  short: string | null;
  label: string | null;
  unnumbered: boolean;
} | null {
  const labelMatch = block.match(/\\label\{([^{}]*)\}\s*$/);
  const body = (labelMatch ? block.slice(0, labelMatch.index ?? 0) : block).trim();
  const heading = body.match(
    /^\\(section|subsection|subsubsection)(\*?)(?:\[([^\]]*)\])?\{([\s\S]*)\}$/,
  );
  if (!heading) return null;
  const noteFreeTitle = noteFreeHeadingSource(heading[4]);
  // Only a heading that actually carried a note can have the exporter's
  // implicit short title; an author's own `\section[Same]{Same}` keeps it.
  const implicitShort =
    noteFreeTitle !== heading[4] && heading[3] === noteFreeTitle;
  return {
    level: heading[1] === "section" ? 1 : heading[1] === "subsection" ? 2 : 3,
    title: heading[4],
    short: heading[3] !== undefined && !implicitShort ? heading[3] : null,
    label: labelMatch ? labelMatch[1] : null,
    unnumbered: heading[2] === "*",
  };
}

// The Caption style is a paragraph carrying \captionof{figure}{...}, the
// caption package's non-floating caption. Only the figure class has a style in
// the gallery; \captionof{table} and friends stay unsupported and are reported
// like any other command the model cannot hold.
function parseCaptionParagraph(source: string): DocumentNode | null {
  const block = source.trim();
  const start = block.match(/^\\captionof\s*\{([a-zA-Z*]+)\}\s*\{/);
  if (!start || start[1] !== "figure") return null;
  const open = start[0].length - 1;
  const close = findMatchingBrace(block, open);
  if (close < 0 || block.slice(close + 1).trim()) return null;
  const inner = block.slice(open + 1, close).trim();
  const parbox = inner.match(/^\\parbox\s*\{\\linewidth\}\s*\{([\s\S]*)\}$/);
  if (parbox) {
    const innerText = parbox[1].trim();
    if (/^\\begin\{tabbing\}[\s\S]*\\end\{tabbing\}$/.test(innerText)) {
      const tabbing = parseTabbingBlock(innerText);
      return {
        ...tabbing,
        attrs: { ...(tabbing.attrs ?? {}), style: "caption" },
      };
    }
  }
  const content = parseInline(inner).content;
  // An empty caption is a paragraph with a style and no content, exactly the
  // shape the editor holds for a blank Caption line.
  return {
    type: "paragraph",
    attrs: { style: "caption" },
    ...(content.length > 0 ? { content } : {}),
  };
}

interface ParsedTypographyGroup {
  body: string;
  attrs: Record<string, string | number>;
}

// Per-paragraph typography is written as one braced group with the declarations
// on its opening line: {\linespread{1.5}\selectfont\setlength{\parindent}{1cm}
// ... \par}. Only peel a group whose leading tokens are those declarations, so
// alignment and widow/orphan groups keep their own branches.
function parseTypographyGroup(source: string): ParsedTypographyGroup | null {
  const trimmed = source.trim();
  if (!trimmed.startsWith("{") || !trimmed.endsWith("\\par}")) return null;
  const close = findMatchingBrace(trimmed, 0);
  if (close !== trimmed.length - 1) return null;
  let rest = trimmed.slice(1, -5);
  const attrs: Record<string, string | number> = {};
  let matched = false;
  for (;;) {
    rest = rest.replace(/^\s+/, "");
    const spread = rest.match(/^\\linespread\{([^{}]*)\}\\selectfont/);
    if (spread) {
      const value = Number(spread[1]);
      if (Number.isFinite(value) && value > 0 && value !== 1) attrs.lineSpacing = value;
      rest = rest.slice(spread[0].length);
      matched = true;
      continue;
    }
    const parindent = rest.match(/^\\setlength\{\\parindent\}\{([^{}]*)\}/);
    if (parindent) {
      const value = parseCmValue(parindent[1]);
      if (value !== null) {
        attrs.specialIndent = "firstLine";
        attrs.specialIndentBy = value;
      }
      rest = rest.slice(parindent[0].length);
      matched = true;
      continue;
    }
    const hangindent = rest.match(/^\\setlength\{\\hangindent\}\{([^{}]*)\}/);
    if (hangindent) {
      const value = parseCmValue(hangindent[1]);
      if (value !== null) {
        attrs.specialIndent = "hanging";
        attrs.specialIndentBy = value;
      }
      rest = rest.slice(hangindent[0].length);
      matched = true;
      continue;
    }
    const hangafter = rest.match(/^\\setlength\{\\hangafter\}\{([^{}]*)\}/);
    if (hangafter) {
      rest = rest.slice(hangafter[0].length);
      matched = true;
      continue;
    }
    break;
  }
  if (!matched) return null;
  const body = rest.trim();
  if (!body) return null;
  return { body, attrs };
}

// Word's contents setup is two preamble commands. Only top-level commands are
// read: one inside a macro body belongs to that macro and stays project LaTeX.
// Comments and verbatim are masked before scanning so a commented command is
// not mistaken for the document's setting.
function parseTocSetup(latex: string): { depth: 1 | 2 | 3 | null; title: string } {
  const source = preambleSource(latex);
  if (!source.trim()) return { depth: null, title: "" };
  const masked = maskCommentsAndVerbatim(source);
  const topLevel = (index: number): boolean => {
    let depth = 0;
    for (let cursor = 0; cursor < index; cursor += 1) {
      const character = masked[cursor];
      if (character === "\\") {
        cursor += 1;
        continue;
      }
      if (character === "{") depth += 1;
      else if (character === "}") depth -= 1;
    }
    return depth === 0;
  };
  let depth: 1 | 2 | 3 | null = null;
  for (const match of masked.matchAll(/\\setcounter\s*\{tocdepth\}\s*\{(-?\d+)\}/g)) {
    if (!topLevel(match.index ?? 0)) continue;
    const value = Number(match[1]);
    if (value >= 1 && value <= 3) depth = value as 1 | 2 | 3;
  }
  let title = "";
  for (const match of masked.matchAll(
    /\\renewcommand\*?\s*\{?\s*\\contentsname\s*\}?\s*\{/g,
  )) {
    if (!topLevel(match.index ?? 0)) continue;
    const open = (match.index ?? 0) + match[0].length - 1;
    const close = findMatchingBrace(masked, open);
    if (close < 0) continue;
    title = decodeLatexText(source.slice(open + 1, close)).replace(/[\r\n]+/g, " ").trim();
  }
  return { depth, title };
}

export function latexToDocument(
  latex: string,
  fallbackSettings: ProjectSettings,
  // Real papers use macros and environments Sentence does not model. In
  // tolerant mode a block that cannot be read is kept verbatim as a raw-LaTeX
  // node instead of failing the whole document; the editor applies source
  // strictly first and only falls back to this when the file is foreign.
  tolerant = false,
): { document: SentenceDocument; settings: ProjectSettings } {
  // The properties in the PDF info dictionary move into settings first, so
  // every later step (preamble, body, round trip) sees a source that no longer
  // spells them and the exporter can write them back as one block.
  const pdfMetadata = extractPdfMetadata(latex);
  latex = pdfMetadata.latex;
  const settings = { ...fallbackSettings };
  const titleValue = commandArgument(latex, "\\title");
  const authorValue = commandArgument(latex, "\\author");
  const dateValue = commandArgument(latex, "\\date");
  const abstractMatch = latex.match(
    /\\begin\{abstract\}([\s\S]*?)\\end\{abstract\}/,
  );
  const keywordsArgument = bracedCommandArgument(latex, "keywords");
  const primaryCategoryMatch = latex.match(
    /% arXiv primary category:\s*(.+)/i,
  );
  const crossListMatch = latex.match(
    /% arXiv cross-list categories:\s*(.+)/i,
  );
  const arxivCommentMatch = latex.match(/% arXiv comments:\s*(.+)/i);
  const affiliationMatch = latex.match(/% Sentence affiliation:\s*(.+)/i);
  const emailMatch = latex.match(/% Sentence contact email:\s*(.+)/i);
  // Page setup is read from the source with its comments removed, so a
  // commented-out class option or \thispagestyle{first} does not switch an
  // option on. Spacing around the option list and the class name is legal.
  const latexWithoutComments = stripBodyComments(latex);
  const classMatch = latexWithoutComments.match(
    /\\documentclass\s*\[([^\]]*)\]\s*\{([^}]*)\}/,
  );
  // Margins come from the geometry package line rather than the fallback
  // setting: a sectioned document may start narrower or wider than the
  // project's single-section default, and a single-section document still has
  // to keep whatever margins its source declares. The same line carries the
  // header and footer distances when they differ from geometry's defaults.
  const geometryMatch = latex.match(/\\usepackage\s*\[([^\]]*)\]\s*\{geometry\}/);
  const parsedGeometry = geometryMatch
    ? parseGeometryOptions(geometryMatch[1])
    : null;
  const geometryMargins = parsedGeometry?.margins ?? null;
  if (geometryMargins) settings.margins = geometryMargins;
  if (parsedGeometry?.headerDistance != null) {
    settings.headerDistance = parsedGeometry.headerDistance;
  } else {
    delete settings.headerDistance;
  }
  if (parsedGeometry?.footerDistance != null) {
    settings.footerDistance = parsedGeometry.footerDistance;
  } else {
    delete settings.footerDistance;
  }
  const firstSectionMargins = geometryMargins ?? fallbackSettings.margins;
  // Two columns come from the class option, or from a conference style file
  // (NeurIPS, ICML, AISTATS) whose body is always two-column — which is how
  // "Attention Is All You Need" and friends are laid out.
  if (classMatch && /\btwocolumn\b/.test(classMatch[1])) {
    settings.columns = "two";
  } else if (/\\usepackage(?:\[[^\]]*\])?\{[^}]*(?:nips_?\d*|neurips|icml|aistats|colm)[^}]*\}/i.test(latex)) {
    settings.columns = "two";
  }
  // The exporter centers the header, or puts it on the outer edge when mirror
  // margins is on. Hand-written inner/outer or per-parity headers have no
  // model field and are reported by unrepresentableLatexFeatures instead.
  // Positions are compared without spaces, as TeX allows `[LE, RO]`. Only the
  // preamble sets the document-wide header; later sections override it in the
  // body and are read back onto their SectionSetup.
  const preambleText = stripBodyComments(preambleSource(latex));
  const headerMatch =
    [...preambleText.matchAll(/\\fancyhead\s*\[([^\]]*)\]\s*\{([^}]*)\}/g)].find(
      (match) => {
        const position = match[1].replace(/\s+/g, "");
        return position === "C" || position === "LE,RO" || position === "RO,LE";
      },
    ) ?? null;
  // Word's "Different first page" is the exporter's \fancypagestyle{first}
  // definition plus the \thispagestyle{first} switch. Either one in a source
  // means page 1 is meant to carry the blank first-page style, and the
  // generated preamble then supplies whichever half the source omitted.
  settings.differentFirstPage =
    /\\fancypagestyle\s*\{\s*first\s*\}/.test(latexWithoutComments) ||
    /\\thispagestyle\s*\{\s*first\s*\}/.test(latexWithoutComments);
  // The X-of-Y footer nests braces (\pageref{LastPage}), so its argument is
  // read with the balanced-brace helper rather than a single [^}]* run.
  const footerArgument = commandArgument(preambleText, "\\fancyfoot[C]");
  // A source may carry the properties only in the PDF info dictionary (a paper
  // that sets \hypersetup{pdftitle=...} and nothing else). The typeset command
  // wins when both are present: that is what the page shows.
  const pdfTitle = pdfMetadata.values.get("pdftitle");
  const pdfAuthor = pdfMetadata.values.get("pdfauthor");
  const pdfKeywords = pdfMetadata.values.get("pdfkeywords");
  if (titleValue !== null) settings.title = decodeLatexText(titleValue.trim());
  else if (pdfTitle !== undefined) {
    settings.title = decodeLatexText(pdfTitle.trim());
  }
  if (authorValue !== null) {
    settings.author = authorValue
      .split("\\\\")[0]
      .split(/\\and/)
      .map((name) => decodeLatexText(name).trim())
      .filter(Boolean)
      .join("\n");
  } else if (pdfAuthor !== undefined) {
    settings.author = pdfAuthor
      .split(";")
      .map((name) => decodeLatexText(name).trim())
      .filter(Boolean)
      .join("\n");
  }
  if (dateValue !== null) settings.date = decodeLatexText(dateValue.trim());
  if (abstractMatch) {
    settings.abstract = abstractMatch[1]
      .split(/\\par/)
      .map((paragraph) => decodeLatexText(paragraph).trim())
      .join("\n\n");
  }
  if (keywordsArgument !== null) settings.keywords = decodeLatexText(keywordsArgument);
  else if (pdfKeywords !== undefined) {
    settings.keywords = decodeLatexText(pdfKeywords.trim());
  }
  if (primaryCategoryMatch) settings.primaryCategory = primaryCategoryMatch[1].trim();
  if (crossListMatch) settings.crossListCategories = crossListMatch[1].trim();
  if (arxivCommentMatch) settings.arxivComment = arxivCommentMatch[1].trim();
  if (affiliationMatch) settings.affiliation = affiliationMatch[1].trim();
  if (emailMatch) settings.email = emailMatch[1].trim();
  if (headerMatch) settings.header = decodeLatexText(headerMatch[2]);
  if (footerArgument !== null) {
    // The exporter spells X-of-Y as this exact field, optionally after the
    // project's footer text (separated by \quad). Split the same way back.
    const pageField = "\\thepage\\ of \\pageref{LastPage}";
    if (footerArgument.includes(pageField)) {
      settings.pageNumberXOfY = true;
      // Do not trim the text itself: the exporter escaped it exactly as the
      // project stores it, so a leading or trailing space is part of the footer.
      const text = footerArgument
        .slice(0, footerArgument.indexOf(pageField))
        .replace(/\\quad\s*$/, "");
      if (text) settings.footer = decodeLatexText(text);
    } else if (footerArgument !== "\\thepage") {
      settings.footer = decodeLatexText(footerArgument);
    }
  }
  if (classMatch) {
    settings.documentClass = classMatch[2] as ProjectSettings["documentClass"];
    const options = classMatch[1].split(",").map((option) => option.trim());
    const size = options.find((option) => /^(10|11|12)pt$/.test(option));
    const paper = options.find((option) => option === "a4paper" || option === "letterpaper");
    if (size) settings.fontSize = size as ProjectSettings["fontSize"];
    if (paper) settings.paperSize = paper as ProjectSettings["paperSize"];
    settings.columns = options.includes("twocolumn") ? "two" : "one";
    // twoside is what makes both halves of \fancyhead[LE,RO] print; an explicit
    // oneside (or the default) means the mirror setting is off.
    settings.mirrorMargins = options.includes("twoside");
  } else if (/\\documentclass\s*\{/.test(latexWithoutComments)) {
    // A class declaration without an option list is the oneside default, so a
    // fallback mirror setting must not survive an Apply.
    settings.mirrorMargins = false;
  }

  const packages = Array.from(latex.matchAll(/\\usepackage(?:\[[^\]]*\])?\{([^}]*)\}/g))
    .flatMap((match) => match[1].split(","))
    .map((name) => name.trim());
  const biblatexMatch = latex.match(/\\usepackage(?:\[([^\]]*)\])?\{biblatex\}/);
  const biblatexStyle = biblatexMatch
    ? (biblatexMatch[1]?.match(/(?:^|,)\s*style\s*=\s*([^,\s]+)/)?.[1] ?? "numeric")
    : undefined;
  const biblatexCitation = biblatexStyle ? CITATION_STYLES_BY_BIBLATEX[biblatexStyle] : undefined;
  if (biblatexCitation) settings.citationStyle = biblatexCitation;
  else if (packages.includes("apacite")) settings.citationStyle = "apa";
  else if (packages.includes("har2nat") || latex.includes("\\bibliographystyle{agsm}")) {
    settings.citationStyle = "harvard";
  } else if (/\\bibliographystyle\{(plain|plainnat)\}/.test(latex)) {
    settings.citationStyle = "numeric";
  }

  // Footnote numbering is document-wide: a format is a \renewcommand of
  // \thefootnote in the preamble, and footmisc's perpage option restarts the
  // counter on each page. A source without either is the LaTeX default.
  settings.footnoteNumberFormat = "arabic";
  settings.footnoteNumberRestart = "continuous";
  const footnotePreamble = stripBodyComments(preambleSource(latex));
  for (const footnoteFormatMatch of footnotePreamble.matchAll(
    /\\renewcommand\*?\s*(?:\{\s*\\thefootnote\s*\}|\\thefootnote(?![a-zA-Z]))\s*\{\s*\\([a-zA-Z]+)\s*\{\s*footnote\s*\}\s*\}/g,
  )) {
    const format = (
      Object.entries(FOOTNOTE_FORMAT_COUNTER) as [FootnoteNumberFormat, string][]
    ).find(([, counter]) => counter === footnoteFormatMatch[1])?.[0];
    settings.footnoteNumberFormat = format ?? "arabic";
  }
  const footnotePackageOptions = [
    ...footnotePreamble.matchAll(
      /\\usepackage\s*\[([^\]]*)\]\s*\{[^}]*\bfootmisc\b[^}]*\}/g,
    ),
    ...footnotePreamble.matchAll(
      /\\PassOptionsToPackage\s*\{([^}]*)\}\s*\{[^}]*\bfootmisc\b[^}]*\}/g,
    ),
  ]
    .flatMap((match) => match[1].split(","))
    .map((option) => option.trim());
  if (footnotePackageOptions.includes("perpage")) {
    settings.footnoteNumberRestart = "eachPage";
  }

  // Line numbering is document-wide. lineno's plain \linenumbers runs the
  // count straight through the document; the starred form resets it, which is
  // how the exporter spells "restart each section". Any starred switch means
  // the source restarts somewhere, which is the closest setting the model
  // holds. Reading this before extractCustomPreamble keeps the generated
  // lineno line out of the project preamble.
  const lineNumberSwitches = [
    ...stripBodyComments(maskVerbatim(latex)).matchAll(/\\linenumbers(\*)?/g),
  ];
  settings.lineNumbers = lineNumberSwitches.length > 0;
  settings.lineNumberRestart = lineNumberSwitches.some((match) => match[1])
    ? "eachSection"
    : "continuous";

  // The watermark is a preamble package plus its setup commands. Loading the
  // package without \SetWatermarkText still prints the package's DRAFT
  // default, so the package alone turns the setting on. Reading it before
  // extractCustomPreamble keeps the generated lines out of the project
  // preamble.
  const watermarkPreambleSource = stripBodyComments(preambleSource(latex));
  const watermarkText = bracedCommandArgument(watermarkPreambleSource, "SetWatermarkText");
  const watermarkScaleArgument = bracedCommandArgument(watermarkPreambleSource, "SetWatermarkScale");
  const watermarkColorArgument = bracedCommandArgument(watermarkPreambleSource, "SetWatermarkColor");
  const watermarkPackage = /\\usepackage(?:\[[^\]]*\])?\{[^}]*\bdraftwatermark\b[^}]*\}/.test(
    watermarkPreambleSource,
  );
  if (watermarkText !== null || watermarkPackage) {
    settings.watermark = watermarkText !== null ? decodeLatexText(watermarkText) : "DRAFT";
  } else {
    settings.watermark = "";
  }
  const parsedWatermarkScale =
    watermarkScaleArgument !== null ? Number(watermarkScaleArgument.trim()) : NaN;
  settings.watermarkScale =
    Number.isFinite(parsedWatermarkScale) && parsedWatermarkScale > 0
      ? parsedWatermarkScale
      : 1;
  const parsedWatermarkColor = watermarkColorArgument?.trim() ?? "";
  settings.watermarkColor = WATERMARK_COLORS.includes(
    parsedWatermarkColor as ProjectSettings["watermarkColor"],
  )
    ? (parsedWatermarkColor as ProjectSettings["watermarkColor"])
    : "gray";

  // The exported family is a package (Times: newtxtext+newtxmath, Palatino:
  // newpxtext+newpxmath), because the package also brings the matching math
  // font. Older exports and hand-written sources pick the family with
  // \setmainfont or mathptmx/mathpazo, which still import the same way.
  const setMainFontMatch = latex.match(/\\setmainfont(?:\[[^\]]*\])?\{([^}]*)\}/);
  if (
    packages.includes("newtxtext") ||
    packages.includes("newtx") ||
    packages.includes("newtxmath")
  ) {
    settings.fontFamily = "times";
  } else if (
    packages.includes("newpxtext") ||
    packages.includes("newpx") ||
    packages.includes("newpxmath")
  ) {
    settings.fontFamily = "palatino";
  } else if (setMainFontMatch) {
    settings.fontFamily =
      setMainFontMatch[1] === "texgyretermes"
        ? "times"
        : setMainFontMatch[1] === "texgyrepagella"
          ? "palatino"
          : "default";
  } else if (packages.includes("mathptmx")) {
    settings.fontFamily = "times";
  } else if (packages.includes("mathpazo")) {
    settings.fontFamily = "palatino";
  } else {
    settings.fontFamily = "default";
  }
  if (packages.includes("setspace")) {
    if (/\\doublespacing/.test(latex)) settings.lineSpacing = "double";
    else if (/\\onehalfspacing/.test(latex)) settings.lineSpacing = "onehalf";
    else settings.lineSpacing = "single";
  } else {
    settings.lineSpacing = "single";
  }
  // Caption position is a document-wide setting per float class, and the
  // exporter writes one \captionsetup line per class it moves away from
  // LaTeX's usual order (figures below, tables above). A source without a line
  // for a class keeps that usual order.
  settings.figureCaptionPosition = "bottom";
  settings.tableCaptionPosition = "top";
  for (const setup of stripBodyComments(preambleSource(latex)).matchAll(
    /\\captionsetup\s*\[(figure|table)\]\s*\{([^}]*)\}/g,
  )) {
    const position = setup[2].match(/\bposition\s*=\s*(top|bottom)\b/);
    if (!position) continue;
    if (setup[1] === "figure") {
      settings.figureCaptionPosition = position[1] as CaptionPosition;
    } else {
      settings.tableCaptionPosition = position[1] as CaptionPosition;
    }
  }
  // Caption numbers are per float class: the exporter writes one canonical
  // \renewcommand per non-arabic class and a \setcounter for a non-1 start.
  // A source without them keeps LaTeX's defaults; a hand-written format the
  // model cannot hold stays in the project preamble instead.
  settings.figureNumberFormat = "arabic";
  settings.tableNumberFormat = "arabic";
  settings.figureNumberStart = 1;
  settings.tableNumberStart = 1;
  const captionNumberPreamble = stripBodyComments(preambleSource(latex));
  for (const match of captionNumberPreamble.matchAll(
    /\\renewcommand\s*\{\s*\\the(figure|table)\s*\}\s*\{\s*\\(arabic|roman|Roman|alph|Alph)\s*\{\s*(figure|table)\s*\}\s*\}/g,
  )) {
    if (match[1] !== match[3]) continue;
    const format = CAPTION_FORMAT_BY_COMMAND[match[2]];
    if (match[1] === "figure") settings.figureNumberFormat = format;
    else settings.tableNumberFormat = format;
  }
  for (const match of captionNumberPreamble.matchAll(
    /\\setcounter\s*\{(figure|table)\}\s*\{(-?\d+)\}/g,
  )) {
    const value = Number(match[2]);
    if (!Number.isSafeInteger(value) || value + 1 < 1) continue;
    if (match[1] === "figure") settings.figureNumberStart = value + 1;
    else settings.tableNumberStart = value + 1;
  }
  // Modify Style definitions are preamble blocks. The exporter writes them
  // only for styles that differ from the class, so a source without a block
  // clears any override the fallback settings still carry.
  // Only set `styles` when the preamble actually defines a heading style: an
  // explicit `styles: undefined` key makes a whole-settings deep-equal fail
  // for every document that leaves the gallery at its defaults.
  const parsedStyles = parseHeadingStyleDefinitions(stripBodyComments(preambleSource(latex)));
  if (parsedStyles) settings.styles = parsedStyles;
  settings.paragraphSpacing = packages.includes("parskip") ? "gap" : "indent";
  const parskip = latex.match(/\\setlength\{\\parskip\}\{([\d.]+)pt/);
  settings.paragraphSpaceAfter = parskip ? Number(parskip[1]) : 10;
  settings.paragraphSpaceBefore = 0;
  // Hyphenation and justification are document-wide, and the exporter writes
  // them as preamble declarations. A declaration inside a macro body is the
  // macro's, not the document's: masking brace groups keeps it out of both the
  // setting and the generated-line comparison that preserves the preamble. A
  // source without them is TeX's own default: automatic hyphenation and
  // justified text.
  const layoutPreamble = maskBraceGroups(
    preambleSource(latex)
      .split(/\r?\n/)
      .map(stripLatexComment)
      .join("\n"),
  );
  const hyphenPenalty = layoutPreamble.match(/\\hyphenpenalty\s*=?\s*(\d+)/);
  settings.hyphenation =
    hyphenPenalty && Number(hyphenPenalty[1]) >= 10000 ? "none" : "auto";
  settings.justification = layoutPreamble
    .split(/\r?\n/)
    .some((line) => line.trim() === "\\raggedright")
    ? "left"
    : "justify";
  // Document language comes from the babel package's option list. A source
  // without babel is the class's own English default.
  const languagePreamble = stripBodyComments(preambleSource(latex));
  let language: DocumentLanguage = "english";
  for (const match of languagePreamble.matchAll(
    /\\usepackage\s*\[([^\]]*)\]\s*\{([^}]*)\}/g,
  )) {
    const names = match[2].split(",").map((name) => name.trim());
    if (!names.includes("babel")) continue;
    const parsedLanguage = babelLanguageFromOptions(match[1]);
    if (parsedLanguage) language = parsedLanguage;
  }
  settings.language = language;
  const sourcePageColor = pageColorFromPreamble(latex);
  if (sourcePageColor !== null) settings.pageColor = sourcePageColor;
  else if (settings.pageColor !== undefined) settings.pageColor = "default";
  // Word's contents depth and title are preamble commands. A source without
  // them keeps the class's own contents, which is the default the model leaves
  // unset; reading them before extractCustomPreamble keeps the generated lines
  // out of the project preamble.
  const tocSetup = parseTocSetup(latex);
  if (tocSetup.depth !== null && tocSetup.depth !== defaultTocDepth(settings.documentClass)) {
    settings.tocDepth = tocSetup.depth;
  } else {
    delete settings.tocDepth;
  }
  if (tocSetup.title) {
    settings.tocTitle = tocSetup.title;
  } else {
    delete settings.tocTitle;
  }
  // Only macros from the user's own preamble lines may be expanded; the
  // generated preamble is Sentence's, not the project's.
  const macros = preambleMacros(
    extractCustomPreamble(latex, settings, { type: "doc", content: [] }),
  );

  // \endinput means "stop reading here": papers end their files with it, and it
  // is not part of the document, so it must not read as text after the body.
  const cleanLatex = latex.replace(/\\endinput[\s\S]*$/, "");
  const { body, startLine } = documentBody(cleanLatex);
  // multicols is the exporter's two-column spelling: the environment, not a
  // class option, is what balances the final page. The starred form leaves the
  // last page ragged, which the model cannot hold, so only {2} counts here.
  if (/\\begin\{multicols\}\{2\}/.test(stripBodyComments(maskVerbatim(body)))) {
    settings.columns = "two";
  }
  // The column rule and gap are preamble declarations inside a two-column
  // document. A source without them keeps LaTeX's defaults (no rule, 10pt gap),
  // clearing any stale fallback setting; another unit is kept in the project
  // preamble by extractCustomPreamble rather than rounded into a setting.
  const columnPreamble = stripBodyComments(preambleSource(latex));
  const columnRuleArgument = lastSetlengthArgument(columnPreamble, "columnseprule");
  const columnGapArgument = lastSetlengthArgument(columnPreamble, "columnsep");
  const parsedColumnRule =
    columnRuleArgument !== null ? parsePtValue(columnRuleArgument) : null;
  const parsedColumnGap = columnGapArgument !== null ? parsePtValue(columnGapArgument) : null;
  if (settings.columns === "two" && parsedColumnRule !== null && parsedColumnRule > 0) {
    settings.columnRule = true;
    settings.columnRuleWidth = parsedColumnRule;
  } else {
    settings.columnRule = false;
    settings.columnRuleWidth = 0.5;
  }
  if (settings.columns === "two" && parsedColumnGap !== null) {
    settings.columnGap = parsedColumnGap;
  } else {
    settings.columnGap = 10;
  }
  // Page numbering is document-wide in the visual model, apart from a section
  // start that restarts it: the first format and leading counter the body
  // declares are the document settings. A \setcounter{page} attached to a
  // \newgeometry boundary belongs to that section instead. A command the model
  // cannot spell (upper-case roman, letters) or a mid-document switch is left
  // to unrepresentableLatexFeatures instead of being silently flattened here.
  const numberingBody = stripBodyComments(body);
  const pageNumberingMatch = numberingBody.match(/\\pagenumbering\s*\{([a-zA-Z]+)\}/);
  if (pageNumberingMatch?.[1] === "arabic" || pageNumberingMatch?.[1] === "roman") {
    settings.pageNumberFormat = pageNumberingMatch[1];
  }
  const sectionCounterPattern =
    /\\newgeometry\s*\{[^}]*\}\s*\\setcounter\s*\{page\}\s*\{-?\d+\}/g;
  const pageCounterMatch = numberingBody
    .replace(sectionCounterPattern, "")
    .match(/\\setcounter\s*\{page\}\s*\{(-?\d+)\}/);
  if (pageCounterMatch) settings.pageNumberStart = Number(pageCounterMatch[1]);
  assertBalancedEnvironments(body, startLine);
  assertBalancedBraces(body, startLine);
  assertBalancedMath(body, startLine);
  let source = stripBodyComments(body)
    // \endinput (and anything after it) is TeX's "stop reading here".
    .replace(/\\endinput[\s\S]*$/, "")
    // Forward bookmark targets are stored in saveboxes before the body so the
    // target precedes its first link; the anchors themselves read back as
    // bookmarks, so the generated declarations are not document content.
    .replace(
      /\\expandafter\\newsavebox\\csname sentencebm:([^\s{}\\]+)\\endcsname\\expandafter\\sbox\\csname sentencebm:\1\\endcsname\{\\hypertarget\{bm:\1\}\{\}\}[ \t]*\r?\n?/g,
      "",
    )
    // Starred floats are kept as written: a `figure*` spans both columns and
    // narrowing it to `figure` would silently change the paper's layout.
    // \twocolumn[<title block>] switches layout and wraps title material.
    .replace(/\\twocolumn\s*\[([\s\S]*?)\]\s*/g, "$1\n\n")
    .replace(/\\twocolumn\b/g, "");
  source = stripMulticolsWrapper(source);
  for (const command of ["title", "author", "date", "thanks", "affiliation", "email"]) {
    source = stripCommandArgument(source, command);
  }
  source = stripBracedCommand(source, "keywords");
  source = source
    .replace(/\\begin\{abstract\}[\s\S]*?\\end\{abstract\}/g, "")
    .replace(/\\maketitle/g, "")
    .replace(/\\pagenumbering\s*\{[a-zA-Z]+\}\s*/g, "")
    // The document-start counter is page setup; a counter paired with a
    // \newgeometry boundary is kept for that section's setup below.
    .replace(
      /\\newgeometry\s*\{[^}]*\}\s*\\setcounter\s*\{page\}\s*\{-?\d+\}|\\setcounter\s*\{page\}\s*\{-?\d+\}\s*/g,
      (match) => (match.startsWith("\\newgeometry") ? match : ""),
    )
    // The first-page switch is page setup, not text; the model holds it as
    // the differentFirstPage setting.
    .replace(/\\thispagestyle\s*\{\s*first\s*\}\s*/g, "")
    .replace(/\\bibliographystyle\{[^}]*\}\s*/g, "")
    .replace(/\\bibliography\{[^}]*\}\s*/g, "")
    .replace(/\\printbibliography(?:\[[^\]]*\])?\s*/g, "")
    .replace(/\\tableofcontents\\newpage/g, "")
    // The exporter writes an empty box after a trailing page-shipping break so
    // LaTeX ships the blank page the editor shows. It prints nothing, so
    // dropping it keeps the break as the document's last block when the source
    // is applied.
    .replace(/\\(newpage|clearpage|columnbreak)\s*\\mbox\{\}/g, "\\$1")
    .trim();
  const blocks = splitLatexBlocks(expandPreambleMacros(source, macros));
  // Word's keep-with-next is written as \needspace on the heading's own line
  // and \nopagebreak after the block. Both are page commands the visual model
  // holds as a paragraph property, so they are folded back onto the block they
  // belong to before it is parsed and never become document text.
  const keepWithNextBlocks = new Set<number>();
  const preparedBlocks = blocks.map((block, index) => {
    const needspace = block.match(/^\\needspace\{3\\baselineskip\}([\s\S]*)$/);
    if (!needspace) return block;
    keepWithNextBlocks.add(index);
    return needspace[1].trimStart();
  });
  blocks.forEach((block, index) => {
    if (index > 0 && /^\\nopagebreak(?:\[4\])?$/.test(block.trim())) {
      keepWithNextBlocks.add(index - 1);
    }
  });
  const content: DocumentNode[] = [];

  // One unreadable block must not abort the import. Probe each block on its own
  // and keep whatever fails verbatim, in place, as raw LaTeX.
  const rawBlocks = new Set<number>();
  if (tolerant) {
    blocks.forEach((block, index) => {
      try {
        latexToDocument(
          `\\documentclass{article}\n\\begin{document}\n${block}\n\\end{document}\n`,
          settings,
          false,
        );
      } catch {
        rawBlocks.add(index);
      }
    });
  }

  let pendingParagraphSpaceBefore = 0;
  const sectionSetups: SectionSetup[] = [];
  let currentMargins = firstSectionMargins;
  for (const [blockIndex, block] of preparedBlocks.entries()) {
    // The trailing \nopagebreak belongs to the block before it; it is never a
    // block of its own in the visual model. Skip it before the raw-block check
    // so a tolerant import cannot keep it as verbatim text.
    if (/^\\nopagebreak(?:\[4\])?$/.test(block.trim())) continue;
    // A longtable cannot be wrapped in threeparttable, so the exporter writes
    // a repeat-header table's notes as a tablenotes block right after the
    // longtable. Attach that block back to the table before it.
    if (/^\\begin\{tablenotes\}/.test(block)) {
      const previous = content[content.length - 1];
      if (previous?.type === "table") {
        const notes = parseTableNotes(block);
        if (notes.length > 0) {
          previous.attrs = { ...(previous.attrs ?? {}), notes };
        }
        continue;
      }
    }
    if (rawBlocks.has(blockIndex)) {
      content.push({ type: "rawLatex", content: [{ type: "text", text: block }] });
      continue;
    }
    // A line-numbering switch is page setup the settings already hold, not a
    // paragraph: the exporter writes one before each section when numbering
    // restarts, so it must be dropped rather than read as text.
    if (/^\\(?:linenumbers\*?|nolinenumbers)$/.test(block)) continue;
    // An odd or even start with no geometry block still opens a section
    // boundary with the current margins. \newpage and \clearpage keep their
    // standalone break-node meaning; their section-start spelling is the
    // two-line block handled with \newgeometry below.
    const startCommand = sectionStartOfBlock(block);
    if (startCommand === "odd" || startCommand === "even") {
      sectionSetups.push({ margins: currentMargins, start: startCommand });
      content.push({ type: "sectionBreak" });
      continue;
    }
    if (/^\\vspace\*?\{\\baselineskip\}$/.test(block)) {
      content.push({ type: "paragraph" });
      continue;
    }
    const vspace = block.match(/^\\vspace\*?\{([\d.]+)pt\}$/);
    if (vspace) {
      const points = Number(vspace[1]);
      const previous = content[content.length - 1];
      if (previous && previous.type === "paragraph") {
        previous.attrs = { ...(previous.attrs ?? {}), spaceAfter: points };
      } else {
        pendingParagraphSpaceBefore = points;
      }
      continue;
    }
    // changepage's adjustwidth wraps a run of paragraphs with the same Left and
    // Right indents. The inner blocks are ordinary paragraphs (possibly with
    // their own typography groups), so parse them through the same importer and
    // stamp the indent on the paragraphs that come back.
    const adjustwidth = block.match(
      /^\\begin\{adjustwidth\}\s*\{([^{}]*)\}\s*\{([^{}]*)\}\s*([\s\S]*?)\s*\\end\{adjustwidth\}$/,
    );
    if (adjustwidth) {
      const left = parseCmValue(adjustwidth[1]);
      const right = parseCmValue(adjustwidth[2]);
      const innerDocument = latexToDocument(
        `\\documentclass{article}\n\\begin{document}\n${adjustwidth[3]}\n\\end{document}\n`,
        settings,
        tolerant,
      ).document;
      const indentAttrs: Record<string, number> = {};
      if (left !== null && left > 0) indentAttrs.leftIndent = left;
      if (right !== null && right > 0) indentAttrs.rightIndent = right;
      const innerContent = innerDocument.content ?? [];
      if (Object.keys(indentAttrs).length > 0) {
        for (const node of innerContent) {
          if (node.type !== "paragraph") continue;
          node.attrs = { ...(node.attrs ?? {}), ...indentAttrs };
        }
      }
      content.push(...innerContent);
      continue;
    }
    // A boxed paragraph is the sentencebox environment, written with the two
    // colour tokens that say whether the fill, the frame or both print.
    const boxed = block.match(
      /^\\begin\{sentencebox\}\{([a-zA-Z]+)\}\{([a-zA-Z]+)\}\s*([\s\S]*?)\s*\\end\{sentencebox\}$/,
    );
    const boxAttrs = boxed ? sentenceBoxAttributes(boxed[1], boxed[2]) : null;
    const unboxed = boxed ? boxed[3].trim() : block;
    // Alignment exported as a paragraph group ({"\\centering ... \\par"}) reads
    // back through the same branch as the older environment spelling.
    const grouped = unboxed.match(
      /^\{\\(raggedright|centering|raggedleft)(?:\\setlength\{\\parindent\}\{[^}]*\})?\s*([\s\S]*?)\s*\\par\}$/,
    );
    const alignmentBlock = grouped
      ? `\\begin{${grouped[1] === "centering" ? "center" : grouped[1] === "raggedright" ? "flushleft" : "flushright"}}\n${grouped[2]}\n\\end{${grouped[1] === "centering" ? "center" : grouped[1] === "raggedright" ? "flushleft" : "flushright"}}`
      : unboxed;
    const aligned = alignmentBlock.match(
      /^\\begin\{(center|flushleft|flushright)\}\s*([\s\S]*?)\s*\\end\{\1\}$/,
    );
    if (aligned) {
      const textAlign =
        aligned[1] === "center" ? "center" : aligned[1] === "flushleft" ? "left" : "right";
      // Widow/orphan control is written just after the alignment command so it
      // stays inside the same group; read it back before the inner block is
      // parsed as a heading or paragraph.
      const widowAligned = aligned[2]
        .trim()
        .match(/^\\widowpenalty=10000\\clubpenalty=10000\s*([\s\S]*)$/);
      const inner = (widowAligned ? widowAligned[1] : aligned[2]).trim();
      const typography = parseTypographyGroup(inner);
      const innerBody = typography ? typography.body : inner;
      const typographyAttrs = typography?.attrs ?? {};
      assertSupportedEnvironment(innerBody);
      const innerMath = mathBlockFromSource(innerBody, textAlign);
      if (innerMath) {
        if (boxAttrs) {
          throw new Error("Invalid LaTeX: sentencebox can only wrap a paragraph.");
        }
        content.push(innerMath);
        continue;
      }
      const innerHeading = parseHeadingBlock(innerBody);
      if (innerHeading) {
        if (boxAttrs) {
          throw new Error("Invalid LaTeX: sentencebox can only wrap a paragraph.");
        }
        content.push({
          type: "heading",
          attrs: {
            level: innerHeading.level,
            textAlign,
            ...(widowAligned ? { widowOrphanControl: true } : {}),
            ...(keepWithNextBlocks.has(blockIndex) ? { keepWithNext: true } : {}),
            ...(innerHeading.label ? { label: innerHeading.label } : {}),
            ...(innerHeading.short !== null ? { shortTitle: innerHeading.short } : {}),
            ...(innerHeading.unnumbered ? { unnumbered: true } : {}),
          },
          content: parseInline(innerHeading.title).content,
        });
      } else {
        const innerCaption = parseCaptionParagraph(innerBody);
        if (innerCaption) {
          content.push({
            ...innerCaption,
            attrs: {
              ...innerCaption.attrs,
              ...typographyAttrs,
              textAlign,
              ...(widowAligned ? { widowOrphanControl: true } : {}),
              ...(keepWithNextBlocks.has(blockIndex) ? { keepWithNext: true } : {}),
              ...(boxAttrs ?? {}),
            },
          });
        } else {
          const alignedParagraph = paragraphFromSource(innerBody, {
            textAlign,
            ...typographyAttrs,
          });
          content.push({
            ...alignedParagraph,
            attrs: {
              ...(alignedParagraph.attrs ?? {}),
              ...(widowAligned ? { widowOrphanControl: true } : {}),
              ...(keepWithNextBlocks.has(blockIndex) ? { keepWithNext: true } : {}),
              ...(boxAttrs ?? {}),
            },
          });
        }
      }
      continue;
    }
    // Widow/orphan control with no alignment is the same group without the
    // alignment command in front.
    const widowGrouped = block.match(
      /^\{\\widowpenalty=10000\\clubpenalty=10000\s*([\s\S]*?)\s*\\par\}$/,
    );
    if (widowGrouped) {
      const inner = widowGrouped[1].trim();
      const typography = parseTypographyGroup(inner);
      const innerBody = typography ? typography.body : inner;
      const typographyAttrs = typography?.attrs ?? {};
      const innerHeading = parseHeadingBlock(innerBody);
      if (innerHeading) {
        content.push({
          type: "heading",
          attrs: {
            level: innerHeading.level,
            widowOrphanControl: true,
            ...(keepWithNextBlocks.has(blockIndex) ? { keepWithNext: true } : {}),
            ...(innerHeading.label ? { label: innerHeading.label } : {}),
            ...(innerHeading.short !== null ? { shortTitle: innerHeading.short } : {}),
            ...(innerHeading.unnumbered ? { unnumbered: true } : {}),
          },
          content: parseInline(innerHeading.title).content,
        });
      } else {
        const innerCaption = parseCaptionParagraph(innerBody);
        if (innerCaption) {
          content.push({
            ...innerCaption,
            attrs: {
              ...innerCaption.attrs,
              ...typographyAttrs,
              widowOrphanControl: true,
              ...(keepWithNextBlocks.has(blockIndex) ? { keepWithNext: true } : {}),
            },
          });
        } else {
          const widowParagraph = paragraphFromSource(innerBody, typographyAttrs);
          content.push({
            ...widowParagraph,
            attrs: {
              ...(widowParagraph.attrs ?? {}),
              widowOrphanControl: true,
              ...(keepWithNextBlocks.has(blockIndex) ? { keepWithNext: true } : {}),
            },
          });
        }
      }
      continue;
    }
    if (boxed) {
      content.push(sentenceBoxParagraph(boxed[1], boxed[2], boxed[3]));
      continue;
    }
    const unattachedTypography = parseTypographyGroup(unboxed);
    if (unattachedTypography) {
      const typographyCaption = parseCaptionParagraph(unattachedTypography.body);
      if (typographyCaption) {
        content.push({
          ...typographyCaption,
          attrs: {
            ...typographyCaption.attrs,
            ...(boxAttrs ?? {}),
            ...unattachedTypography.attrs,
            ...(keepWithNextBlocks.has(blockIndex) ? { keepWithNext: true } : {}),
          },
        });
      } else {
        const styledParagraph = paragraphFromSource(
          unattachedTypography.body,
          unattachedTypography.attrs,
        );
        content.push({
          ...styledParagraph,
          attrs: {
            ...(styledParagraph.attrs ?? {}),
            ...(boxAttrs ?? {}),
            ...(keepWithNextBlocks.has(blockIndex) ? { keepWithNext: true } : {}),
          },
        });
      }
      continue;
    }
    const heading = parseHeadingBlock(unboxed);
    if (heading) {
      content.push({
        type: "heading",
        attrs: {
          level: heading.level,
          ...(keepWithNextBlocks.has(blockIndex) ? { keepWithNext: true } : {}),
          ...(heading.label ? { label: heading.label } : {}),
          ...(heading.short !== null ? { shortTitle: heading.short } : {}),
          ...(heading.unnumbered ? { unnumbered: true } : {}),
        },
        content: parseInline(heading.title).content,
      });
      continue;
    }
    const caption = parseCaptionParagraph(block);
    if (caption) {
      content.push(
        keepWithNextBlocks.has(blockIndex)
          ? { ...caption, attrs: { ...caption.attrs, keepWithNext: true } }
          : caption,
      );
      continue;
    }
    if (/^\\begin\{itemize\}(?:\[[^\]]*\])?[\s\S]*\\end\{itemize\}$/.test(block)) {
      content.push(parseList(block, "bulletList"));
      continue;
    }
    if (/^\\begin\{enumerate\}(?:\[[^\]]*\])?[\s\S]*\\end\{enumerate\}$/.test(block)) {
      content.push(parseList(block, "orderedList"));
      continue;
    }
    const quote = block.match(/^\\begin\{quote\}([\s\S]*)\\end\{quote\}$/);
    if (quote) {
      assertSupportedEnvironment(quote[1]);
      const quoteContent = parseContainerContent(quote[1].trim(), 1, false);
      content.push({
        type: "blockquote",
        content: quoteContent.length > 0 ? quoteContent : [{ type: "paragraph" }],
      });
      continue;
    }
    const mathEnvironment = mathBlockFromSource(block);
    if (mathEnvironment) {
      content.push(mathEnvironment);
      continue;
    }
    const verbatim = block.match(/^\\begin\{(verbatim|Verbatim)\}\n([\s\S]*?)\n\\end\{\1\}$/);
    if (verbatim) {
      content.push({
        type: "codeBlock",
        content: [{ type: "text", text: verbatim[2] }],
      });
      continue;
    }
    // A wrapped figure is a block image with a side and a width. A wrapfigure
    // the model cannot spell stays verbatim: reading it as paragraph text would
    // escape its \begin and silently delete the figure.
    if (/^\\begin\{wrapfigure\}/.test(block)) {
      if (parsedWrapFigure(block)) {
        content.push(figureImageNode(block));
      } else {
        content.push({ type: "rawLatex", content: [{ type: "text", text: block }] });
      }
      continue;
    }
    // Only standalone figures are block images. An \includegraphics inside a
    // paragraph belongs to parseInline so it can stay beside the surrounding text.
    const standalone =
      block.match(/^\\includegraphics(?:\[[^\]]*\])?\{[^}]*\}$/) ??
      block.match(
        /^\{\\setlength\{\\fboxrule\}\{[^{}]+\}\\setlength\{\\fboxsep\}\{0pt\}\\color\{[a-zA-Z0-9-]+\}\\fbox\{\\includegraphics(?:\[[^\]]*\])?\{[^}]*\}\}\}$/,
      ) ??
      block.match(/^\\fbox\{\\includegraphics(?:\[[^\]]*\])?\{[^}]*\}\}$/);
    const image =
      block.match(
        /\\begin\{figure\*?\}(?:\[[^\]]*\])?[\s\S]*?\\includegraphics(?:\[[^\]]*\])?\{([^}]*)\}[\s\S]*?\\end\{figure\*?\}/,
      ) ?? standalone;
    if (image) {
      content.push(figureImageNode(block));
      continue;
    }
    const breakMatch = block.match(/^\\(newpage|columnbreak|clearpage)$/);
    if (breakMatch) {
      const breakType: BreakType =
        breakMatch[1] === "columnbreak"
          ? "column"
          : breakMatch[1] === "clearpage"
            ? "continuous"
            : "page";
      content.push({ type: BREAK_NODE_TYPE[breakType] });
      continue;
    }
    const boundary = parseBoundaryBlock(block);
    if (boundary) {
      const margins = marginsFromGeometry(boundary.geometry);
      // A size outside the presets still marks a boundary; the loss is reported
      // by unrepresentableLatexFeatures instead of dropping the break here.
      const setup: SectionSetup = { margins: margins ?? currentMargins };
      if (boundary.start) setup.start = boundary.start;
      if (boundary.pageNumberStart !== undefined) {
        setup.pageNumberStart = boundary.pageNumberStart;
      }
      sectionSetups.push(setup);
      if (margins) currentMargins = margins;
      content.push({ type: "sectionBreak" });
      continue;
    }
    // A section's own header or footer follows its boundary as its own block.
    // The boundary command just pushed the SectionSetup this belongs to; a
    // linked section emits neither command, which is how its flag round-trips.
    const bodyHeader = block.match(/^\\fancyhead\s*\[([^\]]*)\]\s*\{([\s\S]*)\}$/);
    if (bodyHeader) {
      const position = bodyHeader[1].replace(/\s+/g, "");
      if (position === "C" || position === "LE,RO" || position === "RO,LE") {
        const text = decodeLatexText(bodyHeader[2]);
        const target = sectionSetups[sectionSetups.length - 1];
        if (target) {
          target.headerLinkedToPrevious = false;
          if (text) target.header = text;
          else delete target.header;
        } else {
          settings.header = text;
        }
        continue;
      }
    }
    const bodyFooter = block.match(/^\\fancyfoot\s*\[([^\]]*)\]\s*\{([\s\S]*)\}$/);
    if (bodyFooter && bodyFooter[1].replace(/\s+/g, "") === "C") {
      const text = decodeLatexText(footerTextFromArgument(bodyFooter[2]));
      const target = sectionSetups[sectionSetups.length - 1];
      if (target) {
        target.footerLinkedToPrevious = false;
        if (text) target.footer = text;
        else delete target.footer;
      } else if (text) {
        settings.footer = text;
      }
      continue;
    }
    // A \setcounter{page}{n} written on its own line after the boundary's
    // \newgeometry block is the same section restart.
    const sectionCounter = block.match(/^\\setcounter\s*\{page\}\s*\{(-?\d+)\}$/);
    if (sectionCounter) {
      const previous = content[content.length - 1];
      const setup = sectionSetups[sectionSetups.length - 1];
      if (previous?.type === "sectionBreak" && setup) {
        setup.pageNumberStart = Number(sectionCounter[1]);
      }
      continue;
    }
    // The exporter closes the last section with \restoregeometry. It is a page
    // setup command, not document content, so it never becomes a node. The
    // endnotes block sits just before it, so the two share one block when the
    // document also has notes.
    if (/^(?:\\theendnotes\s*)?\\restoregeometry(?:\s*\\printindex)?$/.test(block)) continue;
    if (/^\\tableofcontents$/.test(block)) {
      content.push({ type: "toc" });
      continue;
    }
    // \theendnotes prints the notes collected from the \endnote anchors and
    // \printindex prints the index collected from the \index anchors. Both are
    // generated from those anchors rather than being document content, so the
    // importer reads the anchors and leaves the block out.
    if (/^(?:\\theendnotes(?:\s*\\printindex)?|\\printindex)$/.test(block)) continue;
    if (/^\\listoffigures$/.test(block)) {
      content.push({ type: "listOfFigures" });
      continue;
    }
    if (/^\\listoftables$/.test(block)) {
      content.push({ type: "listOfTables" });
      continue;
    }
    if (/^\\noindent\\rule/.test(block)) {
      content.push({ type: "horizontalRule" });
      continue;
    }
    // An include is one \input command on its own block. An unsafe path is an
    // error in strict mode; tolerant mode keeps the block verbatim as raw LaTeX.
    const includeInput = block.match(/^\\input\s*\{([^{}]*)\}$/);
    if (includeInput) {
      const path = normalizeIncludePath(includeInput[1]);
      if (!path) {
        throw new Error(
          `Invalid LaTeX: "\\input{${includeInput[1].trim()}}" must name a relative .tex file inside the project.`,
        );
      }
      content.push({ type: "includeFile", attrs: { path } });
      continue;
    }
    if (/^\\begin\{(?:table|tabularx?|longtable)\}/.test(block)) {
      const tabular = tabularContent(block);
      const isLongtable = tabular?.environment === "longtable";
      const rawBody = tabular?.body ?? block;
      // Booktabs and \hline rules are row separators, not cell text: drop them
      // so a hand-written ruled table imports as its rows instead of rows that
      // begin with the rule name. Which rule family the source uses is the
      // table's border style; a table with none is borderless, not re-ruled on
      // the next export.
      const sourceBorders: TableBorders = /\\(?:toprule|midrule|bottomrule|addlinespace|cmidrule)(?![a-zA-Z])/.test(rawBody)
        ? "booktabs"
        : /\\hline(?![a-zA-Z])/.test(rawBody)
          ? "lines"
          : "none";
      // \rowcolor opens the row it is written on, so it is row shading, not
      // cell text. The model holds one shade: the header row's. A longtable
      // keeps its caption and head markers inside the body, so strip those
      // before picking the header row the shade belongs to.
      const longtableSections = isLongtable
        ? longtableSources(
            stripLongtableCaptionCommands(
              rawBody.replace(/% Sentence table header:[^\r\n]*\r?\n?/g, ""),
            ),
          )
        : null;
      const shadeSource = longtableSections ? longtableSections.header : rawBody;
      const firstRowBreak = shadeSource.search(/\\\\/);
      const headerShade = [
        ...shadeSource.matchAll(/\\rowcolor\s*(?:\[[^\]]*\])?\s*\{([^{}]*)\}/g),
      ].some((match) => firstRowBreak < 0 || (match.index ?? 0) < firstRowBreak);
      // tabularx keeps each column's alignment and width share in the modifier
      // ahead of its X, and longtable keeps them on its p columns, so read the
      // layout from the spec instead of a bare column letter. A plain tabular
      // can also carry vertical alignment in array's p/m/b letters, so the
      // same parse yields both columns' type.
      const layout = tabular?.environment === "tabularx" ? tabularxColumnLayout(tabular.spec) : null;
      const longtableLayout =
        tabular?.environment === "longtable" ? longtableColumnLayout(tabular.spec) : null;
      const specColumns = parseColumnSpec(tabular?.spec ?? "");
      const parsedColumns: Array<{ align: LatexColumnAlign; vertical: LatexVerticalAlign }> =
        longtableLayout ?? layout ?? specColumns.columns;
      const columnAligns = parsedColumns.map((column) =>
        column.align === "c" ? "center" : column.align === "r" ? "right" : "left",
      );
      const columnVerticals = parsedColumns.map((column) => column.vertical);
      // A caption may hold escaped braces such as \{x\}, so a plain [^}]* match
      // would stop before the real closing brace and keep its backslash.
      // The frame around the tabular is where the table's own \caption and
      // \label live: a caption written inside a cell (a picture on a minipage
      // with \captionof) belongs to that picture, not to the table. A longtable
      // has no float frame, so its whole block is the frame.
      const tableFrame =
        isLongtable || !tabular
          ? block
          : block.slice(0, tabular.start) + block.slice(tabular.end);
      // Padding and row height sit inside the table float's group, outside the
      // tabular body, so a nested tabular's own settings cannot be mistaken
      // for the outer table's.
      const paddingMatch = tableFrame.match(
        /\\setlength\s*\{\s*\\tabcolsep\s*\}\s*\{([^{}]*)\}/,
      );
      const rowHeightMatch = tableFrame.match(
        /\\renewcommand\s*\{\s*\\arraystretch\s*\}\s*\{([^{}]*)\}/,
      );
      const caption = commandArgument(tableFrame, "\\caption");
      // A table's \label names the target of a \ref. It is metadata on the
      // table node, not cell text, so the next Refresh from visual keeps it.
      const label = tableFrame.match(/\\label\{([^{}]*)\}/)?.[1];
      const printedLabel = tableFrame.match(/\\captionsetup\{name=\{([^{}]*)\}\}/)?.[1];
      const sourceNote = tableFrame.match(SOURCE_NOTE_PATTERN)?.[1];
      const notes = parseTableNotes(tableFrame);
      const headerless = /% Sentence table header:\s*(?:none|off|false)/i.test(block);
      // A row break may carry an optional vertical-space argument such as
      // \\[4pt]; it is row spacing, not cell text, so it ends the row too.
      let rows: string[];
      if (longtableSections) {
        rows = [
          ...tableRowStrings(longtableSections.header),
          ...tableRowStrings(longtableSections.body),
        ];
      } else {
        const tabularBody = rawBody
          .replace(
            /\\(?:toprule|midrule|bottomrule|hline|addlinespace|cmidrule)(?![a-zA-Z])(?:\([^)]*\))?(?:\{[^}]*\})?/g,
            "",
          )
          .replace(/\\rowcolor\s*(?:\[[^\]]*\])?\s*\{[^{}]*\}/g, "");
        const parts = tabularBody.split(/\\\\\s*(?:\[[^\]]*\])?\s*(?:\n|$)/);
        // LaTeX lets the last row end at \end{tabular} without a trailing row
        // break, so a single-row tabular with no \\ at all is still one row.
        // Whatever follows the last row break is not a row, so dropping it keeps
        // an exported trailing \\ from adding a phantom row. Empty rows between
        // row breaks are table structure, though, and must survive: a one-column
        // table keeps its blank body rows, and a 1x1 table keeps its empty cell.
        if (parts.length > 0 && parts[parts.length - 1].trim() === "") parts.pop();
        rows = tabular ? parts.map((row) => row.trim()) : [];
      }
      if (rows.length > 0) {
        const rowCells = rows.map((row) => splitTableRow(row).map(parseTableCellSpec));
        // LaTeX rejects a row that reaches past the tabular's declared columns
        // with "Extra alignment tab has been changed to \cr". Accepting it here
        // would widen the column spec on the next Refresh from visual, so the
        // draft stays in place and the error points at the offending row.
        if (tabular && columnAligns.length > 0) {
          rowCells.forEach((cells, rowIndex) => {
            const columns = cells.reduce((total, cell) => total + cell.colspan, 0);
            if (columns > columnAligns.length) {
              throw new Error(
                `Invalid LaTeX: table row ${rowIndex + 1} has ${columns} cells but the column spec declares ${columnAligns.length}.`,
              );
            }
          });
        }
        // Lay the raw cells out on the tabular's columns. A placeholder cell
        // left in the row below a \multirow still occupies one column, so this
        // grid is what a spanning cell has to line up with.
        const rowLayouts = rowCells.map((cells) => {
          let column = 0;
          return cells.map((cell) => {
            const start = column;
            column += cell.colspan;
            return start;
          });
        });
        const rawGrid = rowCells.map((cells, rowIndex) => {
          const grid: Array<TableCellSpec | undefined> = [];
          cells.forEach((cell, cellIndex) => {
            for (let offset = 0; offset < cell.colspan; offset += 1) {
              grid[rowLayouts[rowIndex][cellIndex] + offset] = cell;
            }
          });
          return grid;
        });
        const coveredRows: boolean[][] = rowCells.map(() => []);
        const attrs: Record<string, string | boolean | number | number[] | string[]> = {};
        if (caption !== null) attrs.caption = decodeLatexText(caption);
        if (label) attrs.label = label;
        if (printedLabel) attrs.captionLabel = decodeLatexText(printedLabel);
        if (sourceNote) attrs.source = decodeLatexText(sourceNote);
        if (notes.length > 0) attrs.notes = notes;
        // A ratio spec only describes the model when every column is an X:
        // a fixed l, c, r or p column has a width the percentages cannot
        // express. A longtable's p columns do carry the width share, so they
        // come back as percentages when every column has one.
        if (longtableLayout) {
          if (
            longtableLayout.length > 0 &&
            longtableLayout.every((column) => column.width !== null)
          ) {
            attrs.columnWidths = percentageShares(
              longtableLayout.map((column) => column.width as number),
            );
          }
        } else if (layout && layout.length > 0 && layout.every((column) => column.x)) {
          attrs.columnWidths = percentageShares(layout.map((column) => column.multiplier));
        }
        if (isLongtable) attrs.repeatHeader = true;
        // Table alignment: longtable keeps it in the optional [l]/[r]/[c]
        // argument, a float in the frame around the tabular. The centred
        // default is absent from the model, matching the exporter's omission.
        const parsedAlign: TableAlignment = isLongtable
          ? tabular?.position === "l"
            ? "left"
            : tabular?.position === "r"
              ? "right"
              : "center"
          : parseTableAlign(tableFrame);
        if (parsedAlign !== "center") attrs.tableAlign = parsedAlign;
        // A vertical-alignment table writes its percentages on p/m/b widths
        // instead of X columns; recover them from the canonical \dimexpr form.
        if (!layout && !longtableLayout && specColumns.columns.length > 0) {
          const shares = specColumns.columns.map((column) => column.widthShare);
          if (shares.every((share): share is number => share !== null)) {
            const total = shares.reduce((sum, share) => sum + share, 0);
            if (Math.abs(total - 1) <= 0.01) {
              attrs.columnWidths = shares.map((share) => Math.round(share * 100));
            }
          }
        }
        // Plain \hline is the exporter's default, so it stays an absent
        // attribute; the other styles ride on the table node.
        if (sourceBorders !== "lines") attrs.borders = sourceBorders;
        if (headerShade) attrs.headerShade = true;
        // LaTeX's default padding and stretch are absent from the model too,
        // matching the exporter's omission rule.
        const padding = paddingMatch ? parseTableCellPadding(paddingMatch[1]) : null;
        if (padding !== null && padding !== TABLE_DEFAULT_CELL_PADDING) attrs.cellPadding = padding;
        const rowHeight = rowHeightMatch ? parseTableRowHeight(rowHeightMatch[1]) : null;
        if (rowHeight !== null && rowHeight !== TABLE_DEFAULT_ROW_HEIGHT) {
          attrs.rowHeight = rowHeight;
        }
        content.push({
          type: "table",
          ...(Object.keys(attrs).length > 0 ? { attrs } : {}),
          content: rowCells.map((cells, rowIndex) => ({
            type: "tableRow",
            content: cells.flatMap((cell, cellIndex): DocumentNode[] => {
              const column = rowLayouts[rowIndex][cellIndex];
              // The rows below a \multirow repeat its columns with empty
              // placeholder cells; those cells are the span, not cells of
              // their own, so the model leaves them out.
              if (coveredRows[rowIndex].slice(column, column + cell.colspan).some(Boolean)) {
                return [];
              }
              let rowspan = cell.rowspan;
              if (rowspan > 1) {
                // Only empty cells below can be absorbed into the span: text
                // there prints in its own row, so the merge stops above it.
                let span = 1;
                while (span < rowspan && rowIndex + span < rowCells.length) {
                  const below = rawGrid[rowIndex + span];
                  let empty = true;
                  for (let offset = 0; offset < cell.colspan; offset += 1) {
                    const placeholder = below[column + offset];
                    // A row that ends before this column leaves the remaining
                    // cells empty, which is exactly the placeholder a span owns.
                    if (!placeholder) continue;
                    if (
                      placeholder.content !== "" ||
                      placeholder.colspan !== 1 ||
                      placeholder.rowspan !== 1
                    ) {
                      empty = false;
                      break;
                    }
                  }
                  if (!empty) break;
                  span += 1;
                }
                rowspan = span;
                for (let row = rowIndex + 1; row < rowIndex + rowspan; row += 1) {
                  for (let offset = 0; offset < cell.colspan; offset += 1) {
                    coveredRows[row][column + offset] = true;
                  }
                }
              }
              const align = cell.align ?? columnAligns[column];
              const vertical = cell.vertical ?? columnVerticals[column] ?? "top";
              const cellAttrs: Record<string, string | number> = {};
              if (align && align !== "left") cellAttrs.align = align;
              if (vertical !== "top") cellAttrs.verticalAlign = vertical;
              if (cell.colspan > 1) cellAttrs.colspan = cell.colspan;
              if (rowspan > 1) cellAttrs.rowspan = rowspan;
              return [
                {
                  type: rowIndex === 0 && !headerless ? "tableHeader" : "tableCell",
                  ...(Object.keys(cellAttrs).length > 0 ? { attrs: cellAttrs } : {}),
                  content: splitParagraphs(cell.content).map((paragraph) =>
                    tableCellParagraphToNode(paragraph.trim()),
                  ),
                },
              ];
            }),
          })),
        });
        continue;
      }
    }
    // Display math can sit inside running text, e.g. "Before $$F=ma$$ after.".
    // Splitting it out keeps the equation a block node instead of letting
    // parseInline read the delimiters as literal dollars and escape them.
    assertSupportedEnvironment(block);
    const firstNew = content.length;
    pushBodyParagraphs(content, block);
    // A \needspace-prefixed paragraph lands here; the property belongs to the
    // paragraph the block starts with, not to any equation that follows it.
    if (keepWithNextBlocks.has(blockIndex) && content[firstNew]?.type === "paragraph") {
      content[firstNew].attrs = { ...(content[firstNew].attrs ?? {}), keepWithNext: true };
    }
  }

  if (content.length === 0) {
    content.push({ type: "paragraph" });
  }
  assertValidMath(content);
  const document: SentenceDocument = { type: "doc", content };
  if (sectionSetups.length > 0) {
    document.sections = [{ margins: firstSectionMargins }, ...sectionSetups];
  }
  // Keep the user's own preamble lines so the next Refresh from visual writes
  // them back instead of silently reporting a successful sync without them.
  settings.preamble = extractCustomPreamble(latex, settings, document);
  // A leading \vspace* (before the first paragraph) has no previous block to
  // attach to, so it becomes that paragraph's Space before.
  if (pendingParagraphSpaceBefore > 0 && content[0]?.type === "paragraph") {
    content[0].attrs = { ...(content[0].attrs ?? {}), spaceBefore: pendingParagraphSpaceBefore };
  }
  return { document, settings };
}

// Converting footnotes to endnotes and back rewrites only the inline anchor.
// Both kinds share the same attributes (text and an optional pinned number),
// and the exporter derives the \endnote command and the single \theendnotes
// block from the node type. A recursive pass reaches notes inside headings,
// lists and tables as well as notes in top-level paragraphs.
export function convertNotes(
  document: SentenceDocument,
  target: "footnote" | "endnote",
): SentenceDocument {
  const source = target === "endnote" ? "footnote" : "endnote";
  let converted = false;
  const visit = (node: DocumentNode): DocumentNode => {
    let content = node.content;
    let contentChanged = false;
    if (node.content) {
      const mapped = node.content.map(visit);
      contentChanged = mapped.some((child, index) => child !== node.content?.[index]);
      if (contentChanged) content = mapped;
    }
    if (node.type === source) {
      converted = true;
      return contentChanged
        ? { ...node, type: target, content: content ?? [] }
        : { ...node, type: target };
    }
    if (!contentChanged) return node;
    return { ...node, content: content ?? [] };
  };
  const content = (document.content ?? []).map(visit);
  if (!converted) return document;
  return { ...document, content };
}

// Word's Convert Table to Text writes one paragraph per row with the cells
// separated by tabs; Convert Text to Table reads tab-separated lines back as
// rows. A tab already counts as a column break in the paragraph model the tab
// stops use, so the text form is a plain paragraph the exporter writes with
// the literal tab and the inline parser reads back unchanged, and a table
// built from those lines goes through the ordinary tabular export, which
// escapes every cell through inlineContent.
function appendInlineText(nodes: DocumentNode[], text: string, marks?: DocumentMark[]): void {
  if (!text) return;
  const previous = nodes[nodes.length - 1];
  if (
    previous?.type === "text" &&
    JSON.stringify(previous.marks ?? []) === JSON.stringify(marks ?? [])
  ) {
    nodes[nodes.length - 1] = { ...previous, text: (previous.text ?? "") + text };
    return;
  }
  nodes.push({ type: "text", text, ...(marks?.length ? { marks } : {}) });
}

function appendInlineNode(nodes: DocumentNode[], node: DocumentNode): void {
  if (node.type === "text") {
    appendInlineText(nodes, node.text ?? "", node.marks);
    return;
  }
  nodes.push(node);
}

// A cell can hold blocks the tab-separated text form has no inline spelling
// for (a list, a picture, a block equation). Flatten those to their readable
// text when converting to text; paragraphs and their inline nodes are kept
// whole so the round trip restores marks, links, notes and inline math.
function tableBlockPlainText(node: DocumentNode): string {
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return " ";
  if (node.type === "image") return attribute(node, "alt") ?? attribute(node, "caption") ?? "";
  if (node.type === "mathBlock" || node.type === "mathInline") return attribute(node, "latex") ?? "";
  if (node.type === "footnote" || node.type === "endnote") return attribute(node, "text") ?? "";
  if (node.type === "dateField") return formatDateField(attribute(node, "format") ?? "");
  const separator =
    node.type === "bulletList" || node.type === "orderedList" || node.type === "listItem"
      ? " "
      : "";
  return (node.content ?? [])
    .map(tableBlockPlainText)
    .filter(Boolean)
    .join(separator);
}

function tableCellToTextInline(cell: DocumentNode): DocumentNode[] {
  const inline: DocumentNode[] = [];
  (cell.content ?? []).forEach((block, blockIndex) => {
    if (blockIndex > 0) appendInlineNode(inline, { type: "hardBreak" });
    if (block.type === "paragraph") {
      for (const child of block.content ?? []) appendInlineNode(inline, child);
      return;
    }
    const text = tableBlockPlainText(block);
    if (text) appendInlineText(inline, text);
  });
  return inline;
}

function tableToTextParagraphs(table: DocumentNode): DocumentNode[] {
  const rows = (table.content ?? []).filter((node) => node.type === "tableRow");
  return rows.map((row) => {
    const content: DocumentNode[] = [];
    const cells = (row.content ?? []).filter(
      (cell) => cell.type === "tableCell" || cell.type === "tableHeader",
    );
    cells.forEach((cell, cellIndex) => {
      if (cellIndex > 0) appendInlineText(content, "\t");
      for (const node of tableCellToTextInline(cell)) appendInlineNode(content, node);
    });
    return { type: "paragraph", content };
  });
}

function isTabbedParagraph(node: DocumentNode): boolean {
  return (
    node.type === "paragraph" &&
    (node.content ?? []).some(
      (child) => child.type === "text" && (child.text ?? "").includes("\t"),
    )
  );
}

function textParagraphCells(paragraph: DocumentNode): DocumentNode[][] {
  const cells: DocumentNode[][] = [[]];
  for (const node of paragraph.content ?? []) {
    if (node.type === "text") {
      const parts = (node.text ?? "").split("\t");
      parts.forEach((part, index) => {
        if (index > 0) cells.push([]);
        appendInlineText(cells[cells.length - 1], part, node.marks);
      });
      continue;
    }
    appendInlineNode(cells[cells.length - 1], node);
  }
  return cells;
}

// The text form has no place for a table header flag, so the first row becomes
// the header row, matching the exporter's default for a source table.
function textParagraphsToTable(paragraphs: DocumentNode[]): DocumentNode {
  const rowCells = paragraphs.map(textParagraphCells);
  const columns = Math.max(1, ...rowCells.map((cells) => cells.length));
  return {
    type: "table",
    content: rowCells.map((cells, rowIndex) => {
      const padded = [...cells];
      while (padded.length < columns) padded.push([]);
      return {
        type: "tableRow",
        content: padded.map((cell) => ({
          type: rowIndex === 0 ? "tableHeader" : "tableCell",
          content: [{ type: "paragraph", content: cell }],
        })),
      };
    }),
  };
}

export function convertTableToText(document: SentenceDocument): SentenceDocument {
  const visit = (node: DocumentNode): DocumentNode[] => {
    if (node.type === "table") return tableToTextParagraphs(node);
    if (!node.content || node.content.length === 0) return [node];
    const mapped: DocumentNode[] = [];
    let changed = false;
    for (const child of node.content) {
      const replacement = visit(child);
      if (replacement.length === 1 && replacement[0] === child) {
        mapped.push(child);
      } else {
        changed = true;
        mapped.push(...replacement);
      }
    }
    return changed ? [{ ...node, content: mapped }] : [node];
  };
  const content: DocumentNode[] = [];
  let changed = false;
  for (const node of document.content ?? []) {
    const replacement = visit(node);
    if (replacement.length === 1 && replacement[0] === node) {
      content.push(node);
    } else {
      changed = true;
      content.push(...replacement);
    }
  }
  return changed ? { ...document, content } : document;
}

export function convertTextToTable(document: SentenceDocument): SentenceDocument {
  const visitContent = (nodes: DocumentNode[]): DocumentNode[] => {
    const result: DocumentNode[] = [];
    let changed = false;
    let index = 0;
    while (index < nodes.length) {
      const node = nodes[index];
      if (isTabbedParagraph(node)) {
        let end = index + 1;
        while (end < nodes.length && isTabbedParagraph(nodes[end])) end += 1;
        result.push(textParagraphsToTable(nodes.slice(index, end)));
        changed = true;
        index = end;
        continue;
      }
      // A tabular cannot nest inside a cell, so text inside an existing table
      // is left as it is.
      if (node.type !== "table" && node.content && node.content.length > 0) {
        const mapped = visitContent(node.content);
        if (mapped !== node.content) {
          result.push({ ...node, content: mapped });
          changed = true;
          index += 1;
          continue;
        }
      }
      result.push(node);
      index += 1;
    }
    return changed ? result : nodes;
  };
  const sourceContent = document.content ?? [];
  const content = visitContent(sourceContent);
  return content === sourceContent ? document : { ...document, content };
}

export function documentPlainText(document: SentenceDocument): string {
  const visit = (node: DocumentNode): string => {
    if (node.text) return node.text;
    if (node.type === "hardBreak") return "\n";
    if (node.type === "footnote" || node.type === "endnote") {
      return attribute(node, "text") ?? "";
    }
    if (node.type === "dateField") {
      return formatDateField(attribute(node, "format") ?? "");
    }
    const inner = (node.content ?? []).map(visit).join("");
    return ["paragraph", "heading", "listItem", "blockquote"].includes(node.type)
      ? `${inner}\n\n`
      : inner;
  };
  return (document.content ?? []).map(visit).join("").trim();
}

export const READING_WORDS_PER_MINUTE = 200;

// Statistics read the same text the PDF prints, including the front matter
// the exporter typesets from settings and captions stored on figure/table
// nodes. Visual-only marks (comments, tracked changes) have no text nodes of
// their own and stay out of the count.
function statisticsNodeText(node: DocumentNode): string {
  if (node.text) return node.text;
  if (node.type === "hardBreak") return "\n";
  if (node.type === "footnote" || node.type === "endnote") {
    return attribute(node, "text") ?? "";
  }
  if (node.type === "dateField") {
    return formatDateField(attribute(node, "format") ?? "");
  }
  const printed =
    node.type === "image" || node.type === "table"
      ? [attribute(node, "caption") ?? "", attribute(node, "source") ?? ""]
          .map((value) => value.trim())
          .filter(Boolean)
      : [];
  const inner = (node.content ?? []).map(statisticsNodeText).join("");
  const text = [...printed, inner].filter(Boolean).join("\n\n");
  return ["paragraph", "heading", "listItem", "blockquote"].includes(node.type)
    ? `${text}\n\n`
    : text;
}

function frontMatterText(settings: ProjectSettings): string {
  const parts: string[] = [];
  const title = settings.title.trim();
  // \maketitle emits the title together with the author block and date; an
  // empty title writes none of them.
  if (title) {
    parts.push(title);
    const authors = settings.author
      .split(/\r?\n|;/)
      .map((name) => name.trim())
      .filter(Boolean);
    if (authors.length > 0) parts.push(authors.join(" "));
    const affiliation = settings.affiliation.trim();
    if (affiliation) parts.push(affiliation);
    const email = settings.email.trim();
    if (email) parts.push(email);
    const date = settings.date.trim();
    if (date) parts.push(date);
  }
  const subtitle = settings.subtitle.trim();
  if (subtitle) parts.push(subtitle.replace(/\s+/g, " "));
  const abstract = settings.abstract.trim();
  if (abstract) {
    // article.cls prints the abstract heading above its text.
    parts.push("Abstract", abstract.replace(/\s+/g, " "));
  }
  const keywords = settings.keywords.trim();
  if (keywords) {
    // \keywords prints its own label in front of the list.
    parts.push("Keywords:", keywords.replace(/\s+/g, " "));
  }
  return parts.join("\n\n");
}

// The exporter folds a leading H1 that repeats the title into \maketitle, so
// the statistics count that heading once, as front matter, not twice.
function statisticsBody(document: SentenceDocument, settings?: ProjectSettings): DocumentNode[] {
  const content = document.content ?? [];
  if (!settings || !settings.title.trim()) return content;
  const titleIndex = titleHeadingIndex(content, settings.title);
  return titleIndex < 0 ? content : content.filter((_, index) => index !== titleIndex);
}

function statisticsText(document: SentenceDocument, settings?: ProjectSettings): string {
  const body = statisticsBody(document, settings).map(statisticsNodeText).join("").trim();
  const front = settings ? frontMatterText(settings) : "";
  return [front, body].filter(Boolean).join("\n\n");
}

function countTokens(text: string): number {
  // Counting word starts avoids building an array of every word, which for a
  // long manuscript is most of the cost of the status bar counter.
  let words = 0;
  const matcher = /\S+/g;
  while (matcher.exec(text)) words += 1;
  return words;
}

function countStatisticParagraphs(nodes: DocumentNode[]): number {
  let paragraphs = 0;
  const visit = (node: DocumentNode) => {
    if (
      (node.type === "paragraph" || node.type === "heading") &&
      statisticsNodeText(node).trim()
    ) {
      paragraphs += 1;
    }
    for (const child of node.content ?? []) visit(child);
  };
  for (const node of nodes) visit(node);
  return paragraphs;
}

// A model-only page estimate for the statistics dialog when the editor has not
// measured its real layout yet. It measures text blocks against the paper,
// margins, columns, font size and line spacing in settings, and honours
// explicit page/column/section breaks.
export function estimateDocumentPages(
  document: SentenceDocument,
  settings?: ProjectSettings,
): number {
  const base: ProjectSettings = { ...DEFAULT_SETTINGS, ...(settings ?? {}) };
  const margins = document.sections?.[0]?.margins ?? base.margins;
  const geometry = pageGeometry({ ...base, margins });
  const columns = base.columns === "two" ? 2 : 1;
  const fontSize = geometry.fontSize;
  const lineFactor =
    base.lineSpacing === "double" ? 1.667 : base.lineSpacing === "onehalf" ? 1.25 : 1;
  const lineHeight = fontSize * 1.2 * lineFactor;
  const contentWidth = geometry.width - 2 * geometry.margin;
  const gap = columns === 2 ? (Number(base.columnGap) || 10) * (96 / 72) : 0;
  const columnWidth = columns === 2 ? (contentWidth - gap) / 2 : contentWidth;
  const paragraphGap =
    ((Number(base.paragraphSpaceBefore) || 0) + (Number(base.paragraphSpaceAfter) || 0)) *
    (96 / 72);

  let page = 1;
  let column = 0;
  let used = 0;

  const advanceColumn = () => {
    if (column + 1 < columns) {
      column += 1;
      used = 0;
    } else {
      page += 1;
      column = 0;
      used = 0;
    }
  };
  const advancePage = () => {
    page += 1;
    column = 0;
    used = 0;
  };
  const placeHeight = (height: number) => {
    let remaining = height;
    while (remaining > 0) {
      const available = Math.max(0, geometry.contentHeight - used);
      if (remaining <= available) {
        used += remaining;
        return;
      }
      remaining -= available;
      advanceColumn();
    }
  };
  const placeBlock = (text: string, sizeFactor = 1) => {
    const normalized = text.replace(/\s+/g, " ").trim();
    if (!normalized) return;
    const charsPerLine = Math.max(
      1,
      Math.floor(columnWidth / (fontSize * sizeFactor * 0.5)),
    );
    const lines = Math.max(1, Math.ceil([...normalized].length / charsPerLine));
    placeHeight(lines * lineHeight * sizeFactor + paragraphGap);
  };

  const visitNodes = (nodes: DocumentNode[]) => {
    for (let index = 0; index < nodes.length; index += 1) {
      const node = nodes[index];
      switch (node.type) {
        case "pageBreak":
        case "continuousBreak": {
          if (used > 0 || column > 0) advancePage();
          // The exporter writes an empty box after a page break that another
          // page-shipping break (or the end) follows, so TeX keeps the blank
          // page instead of dropping it.
          if (followedByPageBreak(nodes, index, isPageShippingBreak)) {
            used = Math.max(used, lineHeight);
          }
          break;
        }
        case "sectionBreak":
          if (used > 0 || column > 0) advancePage();
          break;
        case "columnBreak":
          if (columns === 2) advanceColumn();
          else if (used > 0 || column > 0) advancePage();
          break;
        case "paragraph":
        case "heading":
          placeBlock(statisticsNodeText(node), node.type === "heading" ? 1.35 : 1);
          break;
        case "listItem":
          placeBlock(statisticsNodeText(node));
          break;
        case "table": {
          const printed = [attribute(node, "caption") ?? "", attribute(node, "source") ?? ""]
            .map((value) => value.trim())
            .filter(Boolean)
            .join("\n\n");
          if (printed) placeBlock(printed);
          visitNodes(node.content ?? []);
          break;
        }
        case "tableRow":
        case "tableCell":
        case "tableHeader":
        case "blockquote":
        case "bulletList":
        case "orderedList":
        case "list":
          visitNodes(node.content ?? []);
          break;
        case "image":
        case "inlineImage": {
          const caption = [attribute(node, "caption") ?? "", attribute(node, "source") ?? ""]
            .map((value) => value.trim())
            .filter(Boolean)
            .join("\n\n");
          if (caption) placeBlock(caption);
          placeHeight(lineHeight * 8 + paragraphGap);
          break;
        }
        case "mathBlock":
          placeHeight(lineHeight * 2 + paragraphGap);
          break;
        default:
          if (node.content) visitNodes(node.content);
      }
    }
  };
  if (settings) {
    for (const part of frontMatterText(settings).split(/\n\n+/)) {
      placeBlock(part);
    }
  }
  visitNodes(statisticsBody(document, settings));
  return Math.max(1, page);
}

export function documentStatistics(
  document: SentenceDocument,
  settings?: ProjectSettings,
  pages?: number,
): DocumentStatistics {
  const text = statisticsText(document, settings);
  const words = countTokens(text);
  const normalized = text.replace(/\s+/g, " ").trim();
  const pageCount =
    pages !== undefined && Number.isFinite(pages) && pages > 0
      ? Math.max(1, Math.round(pages))
      : estimateDocumentPages(document, settings);
  return {
    pages: pageCount,
    words,
    charactersWithSpaces: [...normalized].length,
    charactersNoSpaces: [...normalized.replace(/\s+/g, "")].length,
    paragraphs: countStatisticParagraphs(statisticsBody(document, settings)),
    readingTimeMinutes:
      words === 0 ? 0 : Math.ceil(words / READING_WORDS_PER_MINUTE),
  };
}

export function countWords(document: SentenceDocument, settings?: ProjectSettings): number {
  return countTokens(statisticsText(document, settings));
}
