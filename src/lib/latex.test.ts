import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { getSchema } from "@tiptap/core";
import { history, undo } from "@tiptap/pm/history";
import { EditorState } from "@tiptap/pm/state";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import {
  findDocumentMatches,
  replaceDocumentMatches,
  replaceTextMatches,
} from "../editor/find";
import { commentAnchors, normalizeCommentThreads, restoreCommentMarks } from "./comments";
import { formatDateField } from "./dateField";
import { DEFAULT_SETTINGS } from "./defaults";
import { latexDiff } from "./latexDiff";
import {
  appendCitationKeys,
  breakNodeType,
  citationSearchKey,
  completeLinkAddress,
  convertNotes,
  convertTableToText,
  convertTextToTable,
  countWords,
  displayMathSourceAttributes,
  documentBookmarks,
  documentEquationLabels,
  documentLabels,
  documentPlainText,
  documentStatistics,
  documentToLatex,
  escapeLatex,
  estimateDocumentPages,
  hasCitations,
  internalLinkKey,
  isLatexBookmarkTarget,
  isLatexCitationTarget,
  isLatexReferenceTarget,
  latexBookmarkKey,
  latexToDocument,
  normalizeIncludePath,
  READING_WORDS_PER_MINUTE,
  normalizeLinkAddress,
  restoreImageSources,
  TEXT_SYMBOLS,
  uniqueImageAssetPath,
  unrepresentableLatexFeatures,
} from "./latex";
import { PARAGRAPH_STYLES, STYLE_LATEX, type ParagraphStyleKey } from "./textStyles";
import { outlineEntries } from "./outline";
import {
  acceptRevisions,
  pendingRevisions,
  rejectRevisions,
  revisionChanges,
} from "./revisions";
import {
  MAX_ZOOM_PERCENT,
  MIN_ZOOM_PERCENT,
  clampZoomPercent,
  resolveZoomScale,
  zoomSettingOf,
} from "./zoom";
import type {
  BreakType,
  CommentThread,
  DocumentMark,
  DocumentNode,
  JSONValue,
  ProjectSettings,
  Revision,
  SectionSetup,
  SectionStart,
  SentenceDocument,
  ZoomSetting,
} from "./types";

const settings: ProjectSettings = {
  ...DEFAULT_SETTINGS,
  title: "A test paper",
  author: "Ada Lovelace",
};

// The number of column specs in a tabular specification: top-level column
// letters and X columns, ignoring the braces of width and modifier arguments.
function columnSpecCount(spec: string): number {
  let depth = 0;
  let count = 0;
  for (const character of spec) {
    if (character === "{") depth += 1;
    else if (character === "}") depth -= 1;
    else if (depth === 0 && "lcrXpmb".includes(character)) count += 1;
  }
  return count;
}

function tableCellText(type: "tableHeader" | "tableCell", text: string): DocumentNode {
  return { type, content: [{ type: "paragraph", content: [{ type: "text", text }] }] };
}

function tableWithRows(
  attrs: Record<string, JSONValue>,
  rows: string[][],
): DocumentNode {
  return {
    type: "table",
    attrs,
    content: rows.map((row, rowIndex) => ({
      type: "tableRow",
      content: row.map((text) =>
        tableCellText(rowIndex === 0 ? "tableHeader" : "tableCell", text),
      ),
    })),
  };
}

const mainFontSpec =
  "Extension=.otf, UprightFont=*-regular, BoldFont=*-bold, ItalicFont=*-italic, BoldItalicFont=*-bolditalic";

describe("LaTeX generation", () => {
  it("treats a title heading as the title after an image above it", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        { type: "image", attrs: { path: "assets/images/lead.png" } },
        { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Introduction" }] },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Drafting" }] },
      ],
    };
    const latex = documentToLatex(document, { ...DEFAULT_SETTINGS, title: "Introduction" });
    expect(latex).toContain("\\maketitle");
    expect(latex).toContain("\\includegraphics{assets/images/lead.png}");
    expect(latex).not.toContain("\\section{Introduction}");
    expect(latex).toContain("\\subsection{Drafting}");
  });

  it("escapes reserved LaTeX characters", () => {
    expect(escapeLatex("50% & $5 #1 a_b {x} ~ ^")).toBe(
      "50\\% \\& \\$5 \\#1 a\\_b \\{x\\} \\textasciitilde{} \\textasciicircum{}",
    );
  });

  it("writes a non-breaking space as ~ and keeps a typed tilde visible", () => {
    expect(escapeLatex("Eq.\u00a01")).toBe("Eq.~1");
    expect(escapeLatex("Eq.\u00a01 ~")).toBe("Eq.~1 \\textasciitilde{}");
  });

  it("keeps LaTeX's non-breaking space through a source round trip", () => {
    const latex = [
      "\\documentclass{article}",
      "\\begin{document}",
      "ZXTILDE see Eq.~1 and Fig.~2.",
      "\\end{document}",
    ].join("\n");
    const { document } = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(documentPlainText(document)).toBe("ZXTILDE see Eq.\u00a01 and Fig.\u00a02.");
    const exported = documentToLatex(document, DEFAULT_SETTINGS);
    expect(exported).toContain("ZXTILDE see Eq.~1 and Fig.~2.");
    expect(exported).not.toContain("\\textasciitilde{}");
  });

  it("reads text commands and accents as the text they print", () => {
    const latex = [
      "\\documentclass{article}",
      "\\begin{document}",
      "\\section{Writing \\LaTeX{} with Sentence}",
      "",
      "A caf\\'e typed with \\TeX{} and \\ldots{} more, \\c{c}a va.",
      "\\end{document}",
    ].join("\n");
    const { document } = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(documentPlainText(document)).toBe(
      "Writing LaTeX with Sentence\n\nA café typed with TeX and … more, ça va.",
    );
    const exported = documentToLatex(document, DEFAULT_SETTINGS);
    expect(exported).toContain("\\section{Writing LaTeX with Sentence}");
    expect(exported).toContain("A café typed with TeX and … more, ça va.");
    expect(exported).not.toContain("\\textbackslash{}");
  });

  it("writes palette symbols as LaTeX text commands and reads them back", () => {
    const symbols = ["→", "←", "±", "×", "÷"];
    const commands = [
      "\\textrightarrow{}",
      "\\textleftarrow{}",
      "\\textpm{}",
      "\\texttimes{}",
      "\\textdiv{}",
    ];
    symbols.forEach((symbol, index) => {
      expect(escapeLatex(symbol)).toBe(commands[index]);
    });
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: `PAR41 ${symbols.join(" ")} intact.` },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain(
      "PAR41 \\textrightarrow{} \\textleftarrow{} \\textpm{} \\texttimes{} \\textdiv{} intact.",
    );
    expect(latexToDocument(latex, settings).document).toEqual(document);
  });

  it("passes an unknown glyph through as UTF-8", () => {
    expect(escapeLatex("☃")).toBe("☃");
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "PAR41 ☃ snowman stays." }],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("PAR41 ☃ snowman stays.");
    expect(latex).not.toContain("textbackslash");
    expect(latexToDocument(latex, settings).document).toEqual(document);
  });

  it("round-trips every symbol in the palette table", () => {
    for (const { symbol, command } of TEXT_SYMBOLS) {
      expect(escapeLatex(symbol)).toBe(`${command}{}`);
      const document: SentenceDocument = {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: `x${symbol}y` }],
          },
        ],
      };
      const latex = documentToLatex(document, settings);
      expect(latex).toContain(`x${command}{}y`);
      expect(latexToDocument(latex, settings).document).toEqual(document);
    }
  });

  it("keeps a tilde in a link URL part of the address", () => {
    const { document } = latexToDocument(
      [
        "\\documentclass{article}",
        "\\begin{document}",
        "\\href{https://example.org/~user}{profile}",
        "\\end{document}",
      ].join("\n"),
      DEFAULT_SETTINGS,
    );
    expect(document.content[0]?.content?.[0]?.marks).toContainEqual({
      type: "link",
      attrs: { href: "https://example.org/~user" },
    });
  });

  it("refuses citation keys and labels that would break their LaTeX command", () => {
    expect(isLatexReferenceTarget("einstein1905")).toBe(true);
    expect(isLatexReferenceTarget("fig:architecture")).toBe(true);
    expect(isLatexReferenceTarget("bad key}")).toBe(false);
    expect(isLatexReferenceTarget("fig}")).toBe(false);
    expect(isLatexReferenceTarget("a{b")).toBe(false);
    expect(isLatexReferenceTarget("a%b")).toBe(false);
    expect(isLatexReferenceTarget("a,b")).toBe(false);
    expect(isLatexReferenceTarget("a~b")).toBe(false);
  });

  it("keeps exported citation keys and labels syntactically valid", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "BadCite " },
            { type: "citation", attrs: { key: "bad key}" } },
            { type: "text", text: " BadRef " },
            { type: "crossReference", attrs: { label: "fig}" } },
            { type: "text", text: " TildeCite " },
            { type: "citation", attrs: { key: "a~b" } },
            { type: "text", text: " TildeRef " },
            { type: "crossReference", attrs: { label: "fig~one" } },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("BadCite \\autocite{badkey}");
    expect(latex).toContain("BadRef \\ref{fig}");
    expect(latex).not.toContain("bad key}}");
    expect(latex).toContain("TildeCite \\autocite{ab}");
    expect(latex).toContain("TildeRef \\ref{figone}");
  });

  it("keeps the keys of a multi-key citation separate", () => {
    expect(isLatexCitationTarget("einstein1905,knuth1984")).toBe(true);
    expect(isLatexCitationTarget("einstein1905, knuth1984")).toBe(true);
    expect(isLatexCitationTarget("einstein1905,")).toBe(false);
    expect(isLatexCitationTarget("einstein1905,bad key")).toBe(false);

    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "MultiCite " },
            { type: "citation", attrs: { key: "sentence2026,ghost2026" } },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("MultiCite \\autocite{sentence2026,ghost2026}");

    const parsed = latexToDocument(latex, settings).document;
    const citation = (parsed.content[0]?.content ?? []).find((node) => node.type === "citation");
    expect(citation?.attrs?.key).toBe("sentence2026,ghost2026");
    expect(documentToLatex(parsed, settings)).toContain("\\autocite{sentence2026,ghost2026}");
  });

  it("adds a picked work to the citation already at the caret", () => {
    expect(appendCitationKeys("knuth1984", "lamport1994")).toBe("knuth1984,lamport1994");
    expect(appendCitationKeys("knuth1984, lamport1994", "hopper2026")).toBe("knuth1984,lamport1994,hopper2026");
    expect(appendCitationKeys("knuth1984", "knuth1984")).toBe("knuth1984");
    expect(appendCitationKeys("", "lamport1994")).toBe("lamport1994");

    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "MultiCite " },
            { type: "citation", attrs: { key: appendCitationKeys("knuth1984", "lamport1994") } },
          ],
        },
      ],
    };
    expect(documentToLatex(document, settings)).toContain("MultiCite \\autocite{knuth1984,lamport1994}");
  });

  it("cites the key typed into a search that has no bibliography match", () => {
    expect(citationSearchKey("knuth1984", undefined)).toBe("knuth1984");
    expect(citationSearchKey(" knuth1984 ", "sentence2026")).toBe("sentence2026");
    expect(citationSearchKey("knuth1984, lamport1994", undefined)).toBe("knuth1984, lamport1994");
    expect(citationSearchKey("Ada Lovelace", undefined)).toBeNull();
    expect(citationSearchKey("", undefined)).toBeNull();
  });

  it("keeps a citation's optional note through a source round trip", () => {
    const latex = [
      "\\documentclass{article}",
      "\\begin{document}",
      "Optional \\cite[p.~5]{sentence2026} cite.",
      "\\end{document}",
    ].join("\n");
    const { document } = latexToDocument(latex, DEFAULT_SETTINGS);
    const citation = (document.content[0]?.content ?? []).find((node) => node.type === "citation");
    expect(citation?.attrs).toMatchObject({ key: "sentence2026", note: "p.~5" });
    expect(documentPlainText(document)).not.toContain("i̧te");

    const exported = documentToLatex(document, DEFAULT_SETTINGS);
    expect(exported).toContain("Optional \\cite[p.~5]{sentence2026} cite.");
    expect(exported).not.toContain("i̧te");
  });

  it("serializes rich content and custom nodes", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 2 },
          content: [
            { type: "text", text: "A bold title", marks: [{ type: "bold" }] },
          ],
        },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Energy is " },
            { type: "mathInline", attrs: { latex: "E=mc^2" } },
            { type: "text", text: " and the result " },
            { type: "citation", attrs: { key: "einstein1905" } },
            { type: "footnote", attrs: { text: "A useful note" } },
          ],
        },
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "First point" }],
                },
              ],
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("\\documentclass[11pt,a4paper]{article}");
    expect(latex).toContain("\\subsection{\\textbf{A bold title}}");
    expect(latex).toContain("\\(E=mc^2\\)");
    expect(latex).toContain("\\autocite{einstein1905}");
    expect(latex).toContain("\\printbibliography");
    expect(latex).toContain("\\footnote{A useful note}");
    expect(latex).toContain("\\begin{itemize}");
  });

  it("writes Unicode math as commands the PDF math font can render", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Greek: " },
            { type: "mathInline", attrs: { latex: "α=β" } },
            { type: "text", text: " and " },
            { type: "mathInline", attrs: { latex: "x≤∞" } },
            { type: "text", text: " plus " },
            { type: "mathInline", attrs: { latex: "a⋅b = c′ ⊕ d" } },
          ],
        },
        {
          type: "paragraph",
          content: [{ type: "mathInline", attrs: { latex: "\\text{α} + α" } }],
        },
        { type: "mathBlock", attrs: { latex: "Γ→Δ", numbered: false } },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("\\(\\alpha=\\beta\\)");
    expect(latex).toContain("\\(x\\le\\infty\\)");
    expect(latex).toContain("\\(a\\cdot b = c\\prime \\oplus d\\)");
    expect(latex).toContain("\\(\\text{α} + \\alpha\\)");
    expect(latex).toContain("\\begin{equation*}\n\\Gamma\\to\\Delta\n\\end{equation*}");
  });

  it("round-trips escaped braces and ampersands inside footnotes", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Brace note " },
            { type: "footnote", attrs: { text: "Note with } and &" } },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("\\footnote{Note with \\} and \\&}");

    const parsed = latexToDocument(latex, settings).document;
    const paragraph = parsed.content[0];
    expect(paragraph?.content?.[0]?.text).toBe("Brace note ");
    expect(paragraph?.content?.[1]?.type).toBe("footnote");
    expect(paragraph?.content?.[1]?.attrs?.text).toBe("Note with } and &");
    expect(documentToLatex(parsed, settings)).toContain(
      "\\footnote{Note with \\} and \\&}",
    );
  });

  it("keeps dollar amounts typed into a footnote as literal text", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Price note " },
            { type: "footnote", attrs: { text: "Cost is $5 and $10 total" } },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("\\footnote{Cost is \\$5 and \\$10 total}");
    expect(latex).not.toContain("\\footnote{Cost is \\(5 and \\)10 total}");
  });

  it("escapes a backslash path typed into a footnote instead of reading it as a command", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Path note " },
            { type: "footnote", attrs: { text: "Open C:\\Users\\name" } },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain(
      "\\footnote{Open C:\\textbackslash{}Users\\textbackslash{}name}",
    );

    const parsed = latexToDocument(latex, settings).document;
    const note = parsed.content[0]?.content?.find((node) => node.type === "footnote");
    expect(note?.attrs?.text).toBe("Open C:\\Users\\name");
    expect(documentToLatex(parsed, settings)).toContain(
      "\\footnote{Open C:\\textbackslash{}Users\\textbackslash{}name}",
    );
  });

  it("keeps imported dollar math in a footnote while escaped dollars stay text", () => {
    const latex = [
      "\\documentclass{article}",
      "\\begin{document}",
      "Price note \\footnote{Cost is \\$5 and $x$ total} end.",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(latex, settings).document;
    const note = parsed.content[0]?.content?.find((node) => node.type === "footnote");
    expect(note?.attrs?.text).toBe("Cost is $5 and \\(x\\) total");

    expect(documentToLatex(parsed, settings)).toContain(
      "\\footnote{Cost is \\$5 and \\(x\\) total}",
    );
  });

  it("keeps a label inside an imported footnote as a reference target", () => {
    const source = [
      "\\documentclass{article}",
      "\\begin{document}",
      "Labelled \\footnote{\\label{fn:one}labelled note} end.",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, settings).document;
    const note = parsed.content[0]?.content?.find((node) => node.type === "footnote");
    expect(note?.attrs?.text).toBe("\\label{fn:one}labelled note");

    // A visual edit regenerates the paragraph, so the label has to stay a
    // \label target instead of being escaped into text the PDF prints.
    const latex = documentToLatex(parsed, settings);
    expect(latex).toContain("Labelled \\footnote{\\label{fn:one}labelled note} end.");
    expect(latex).not.toContain("\\textbackslash{}label");
  });

  it("round-trips the optional number of a numbered footnote", () => {
    const source = [
      "\\documentclass{article}",
      "\\begin{document}",
      "Numbered \\footnote[2]{manual number note} end.",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, settings).document;
    const note = parsed.content[0]?.content?.find((node) => node.type === "footnote");
    expect(note?.attrs).toEqual({ text: "manual number note", number: "2" });

    // A later visual edit regenerates the paragraph, so the explicit number has
    // to survive that rewrite instead of being escaped into visible text.
    const latex = documentToLatex(parsed, settings);
    expect(latex).toContain("Numbered \\footnote[2]{manual number note} end.");
    expect(latex).not.toContain("textbackslash");
  });

  it("emits a custom-mark footnote as a footnotemark/footnotetext pair, never a footnote", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "First" },
            { type: "footnote", attrs: { text: "First automatic note." } },
            { type: "text", text: " custom" },
            { type: "footnote", attrs: { text: "Custom mark note.", mark: "5" } },
            { type: "text", text: " next" },
            { type: "footnote", attrs: { text: "Next automatic note." } },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("custom\\footnotemark[5]\\footnotetext[5]{Custom mark note.} next");
    expect(latex).not.toContain("\\footnote{Custom mark note.}");
    expect(latex).toContain("First\\footnote{First automatic note.}");
    expect(latex).toContain("next\\footnote{Next automatic note.}");

    const parsed = latexToDocument(latex, settings).document;
    const notes = parsed.content[0]?.content?.filter((node) => node.type === "footnote");
    expect(notes?.map((node) => node.attrs)).toEqual([
      { text: "First automatic note." },
      { text: "Custom mark note.", mark: "5" },
      { text: "Next automatic note." },
    ]);
    expect(documentToLatex(parsed, settings)).toBe(latex);
  });

  it("imports a custom-mark footnote pair and round-trips its mark", () => {
    const source = [
      "\\documentclass{article}",
      "\\begin{document}",
      "Custom \\footnotemark[5]\\footnotetext[5]{manual mark note} end.",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, settings).document;
    const note = parsed.content[0]?.content?.find((node) => node.type === "footnote");
    expect(note?.attrs).toEqual({ text: "manual mark note", mark: "5" });

    const latex = documentToLatex(parsed, settings);
    expect(latex).toContain("Custom \\footnotemark[5]\\footnotetext[5]{manual mark note} end.");
    expect(latex).not.toContain("\\footnote{manual mark note}");
    expect(latex).not.toContain("textbackslash");
  });

  it("round-trips a non-numeric custom mark without advancing the counter", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Star " },
            { type: "footnote", attrs: { text: "Star note.", mark: "*" } },
            { type: "text", text: " end." },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain(
      "{\\renewcommand{\\thefootnote}{*}\\footnotemark[0]}{\\renewcommand{\\thefootnote}{*}\\footnotetext[0]{Star note.}}",
    );
    expect(latex).not.toContain("\\footnote{Star note.}");

    const parsed = latexToDocument(latex, settings).document;
    const note = parsed.content[0]?.content?.find((node) => node.type === "footnote");
    expect(note?.attrs).toEqual({ text: "Star note.", mark: "*" });
    expect(documentToLatex(parsed, settings)).toBe(latex);
  });

  it("drops grouping braces in imported footnotes instead of printing them", () => {
    const source = [
      "\\documentclass{article}",
      "\\begin{document}",
      "Braced note \\footnote{The {NASA} study} end.",
      "\\end{document}",
    ].join("\n");
    const first = latexToDocument(source, settings).document;
    const note = first.content[0]?.content?.find((node) => node.type === "footnote");
    // A note is plain text, so the grouping braces are not characters to print
    // and are dropped on import; a literal brace is written as `\{` in source.
    expect(note?.attrs?.text).toBe("The NASA study");

    const latex = documentToLatex(first, settings);
    expect(latex).toContain("Braced note \\footnote{The NASA study} end.");
    expect(latex).not.toContain("\\{NASA\\}");

    const edited = documentToLatex(
      {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: "Braced note " },
              { type: "footnote", attrs: { text: note?.attrs?.text ?? "" } },
              { type: "text", text: " end.X" },
            ],
          },
        ],
      },
      settings,
    );
    expect(edited).toContain("\\footnote{The NASA study}");
    expect(edited).not.toContain("\\{");
  });

  it("keeps braces and tildes typed into a footnote as literal characters", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Literal note " },
            {
              type: "footnote",
              attrs: { text: "Set {draft} 50% & #1 a_b ~home [x]" },
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain(
      "\\footnote{Set \\{draft\\} 50\\% \\& \\#1 a\\_b \\textasciitilde{}home [x]}",
    );

    // Escaped characters applied from source arrive as literal text, so a
    // later visual edit has to write them back escaped instead of reading the
    // braces as a group and the tilde as a non-breaking space.
    const source = [
      "\\documentclass{article}",
      "\\begin{document}",
      "Escaped note \\footnote{Set \\{draft\\} and \\textasciitilde{}home 50\\%}.",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, settings).document;
    const note = parsed.content[0]?.content?.find((node) => node.type === "footnote");
    expect(note?.attrs?.text).toBe("Set {draft} and ~home 50%");
    expect(documentToLatex(parsed, settings)).toContain(
      "\\footnote{Set \\{draft\\} and \\textasciitilde{}home 50\\%}",
    );
  });

  it("keeps escaped braces in imported running text", () => {
    const source = [
      "\\documentclass{article}",
      "\\begin{document}",
      "Body {NASA} group and a literal \\{brace\\}.",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, settings).document;
    expect(parsed.content[0]?.content?.[0]?.text).toBe(
      "Body NASA group and a literal {brace}.",
    );
    const latex = documentToLatex(parsed, settings);
    expect(latex).toContain("Body NASA group and a literal \\{brace\\}.");
    expect(latex).not.toContain("\\{NASA\\}");
  });

  it("drops grouping braces inside a text command instead of printing them", () => {
    const source = [
      "\\documentclass{article}",
      "\\begin{document}",
      "Nested probe: \\textbf{bold {inner} run} end.",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, settings).document;
    const paragraph = parsed.content[0];
    // The braces are grouping: the bold run reads as one plain string with no
    // literal braces in it, even though the group sits inside the argument.
    const bold = paragraph?.content?.find((node) =>
      node.marks?.some((mark) => mark.type === "bold"),
    );
    expect(bold?.text).toBe("bold inner run");
    expect(paragraph?.content?.map((node) => node.text ?? "").join("")).toBe(
      "Nested probe: bold inner run end.",
    );
    const latex = documentToLatex(parsed, settings);
    expect(latex).toContain("Nested probe: \\textbf{bold inner run} end.");
    expect(latex).not.toContain("\\{inner\\}");
  });

  it("protects a footnote inside a heading and round-trips it", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 1 },
          content: [
            { type: "text", text: "Heading footnote" },
            { type: "footnote", attrs: { text: "Heading note" } },
          ],
        },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Body " },
            { type: "footnote", attrs: { text: "Body note" } },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    // The optional short title keeps the note out of the .toc, where it would
    // otherwise be printed a second time with its marker in the contents.
    expect(latex).toContain(
      "\\section[Heading footnote]{Heading footnote\\protect\\footnote{Heading note}}",
    );
    expect(latex).toContain("Body \\footnote{Body note}");

    const parsed = latexToDocument(latex, settings).document;
    const heading = parsed.content[0];
    expect(heading?.type).toBe("heading");
    expect(heading?.content?.find((node) => node.type === "footnote")?.attrs?.text).toBe(
      "Heading note",
    );
    expect(documentToLatex(parsed, settings)).toContain(
      "\\section[Heading footnote]{Heading footnote\\protect\\footnote{Heading note}}",
    );
  });

  it("loads the footnote package for a footnote inside a table and round-trips it", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableHeader",
                  content: [{ type: "paragraph", content: [{ type: "text", text: "Head" }] }],
                },
              ],
            },
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [
                    {
                      type: "paragraph",
                      content: [
                        { type: "text", text: "Cell text" },
                        { type: "footnote", attrs: { text: "Table UI note" } },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    // A footnote inside the float's tabular is otherwise typeset into a box
    // LaTeX throws away, printing the marker with no note.
    expect(latex).toContain("\\usepackage{footnote}");
    expect(latex).toContain("\\makesavenoteenv{table}");
    expect(latex).toContain("Cell text\\footnote{Table UI note}");

    const parsed = latexToDocument(latex, settings).document;
    const table = parsed.content[0];
    expect(table?.type).toBe("table");
    const note = table?.content?.[1]?.content?.[0]?.content?.[0]?.content?.find(
      (node) => node.type === "footnote",
    );
    expect(note?.attrs?.text).toBe("Table UI note");
  });

  it("does not load the footnote package for tables without notes", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [{ type: "paragraph", content: [{ type: "text", text: "Cell" }] }],
                },
              ],
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).not.toContain("\\usepackage{footnote}");
    expect(latex).not.toContain("\\makesavenoteenv");
  });

  it("keeps the inline formatting of an imported footnote through a round trip", () => {
    const latex = [
      "\\documentclass{article}",
      "\\begin{document}",
      "Formatted note \\footnote{See \\textit{Smith} and \\textbf{Jones}.} end.",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS).document;
    const note = parsed.content[0]?.content?.find((node) => node.type === "footnote");
    expect(note?.attrs?.text).toBe("See \\textit{Smith} and \\textbf{Jones}.");

    const exported = documentToLatex(parsed, DEFAULT_SETTINGS);
    expect(exported).toContain(
      "\\footnote{See \\textit{Smith} and \\textbf{Jones}.}",
    );
    expect(exported).not.toContain("\\textbackslash{}");
  });

  it("ignores LaTeX comments in the body instead of importing them as text", () => {
    const latex = [
      "\\documentclass{article}",
      "\\begin{document}",
      "Body text % trailing comment",
      "% whole-line comment",
      "",
      "Second paragraph with a literal \\% sign",
      "",
      "Joined first",
      "% inner comment",
      "joined second",
      "",
      "\\begin{verbatim}",
      "keep % inside verbatim",
      "\\end{verbatim}",
      "\\end{document}",
    ].join("\n");
    const { document } = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(documentPlainText(document)).toBe(
      "Body text\n\nSecond paragraph with a literal % sign\n\nJoined first\njoined second\n\nkeep % inside verbatim",
    );
    const exported = documentToLatex(document, DEFAULT_SETTINGS);
    expect(exported).not.toContain("trailing comment");
    expect(exported).not.toContain("whole-line comment");
    expect(exported).toContain("Second paragraph with a literal \\% sign");
  });

  it("writes verbatim code exactly as typed", () => {
    const code = 'ZXCODE printf("%d", a_b & c);';
    const latex = [
      "\\documentclass{article}",
      "\\begin{document}",
      "\\begin{verbatim}",
      code,
      "\\end{verbatim}",
      "\\end{document}",
    ].join("\n");
    const { document } = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(documentPlainText(document)).toBe(code);
    const exported = documentToLatex(document, DEFAULT_SETTINGS);
    expect(exported).toContain(`\\begin{verbatim}\n${code}\n\\end{verbatim}`);
    expect(exported).not.toContain("\\%d");
    expect(exported).not.toContain("a\\_b");
    expect(exported).not.toContain("\\& c");
  });

  it("keeps text after a commented-out end{document}", () => {
    const latex = [
      "\\documentclass{article}",
      "% \\begin{document}",
      "\\begin{document}",
      "Before comment.",
      "",
      "% ZXCOMMENTED \\end{document} marker",
      "",
      "ZXAFTERCOMMENT paragraph",
      "",
      "\\end{document}",
    ].join("\n");
    const { document } = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(documentPlainText(document)).toBe(
      "Before comment.\n\nZXAFTERCOMMENT paragraph",
    );
    expect(documentToLatex(document, DEFAULT_SETTINGS)).toContain(
      "ZXAFTERCOMMENT paragraph",
    );
  });

  it("round-trips the Sentence subset", () => {
    const source: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 1 },
          content: [{ type: "text", text: "Opening" }],
        },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Some " },
            { type: "text", text: "important", marks: [{ type: "italic" }] },
            { type: "text", text: " words." },
          ],
        },
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "One" }],
                },
              ],
            },
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "Two" }],
                },
              ],
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(source, settings);
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.settings.title).toBe("A test paper");
    expect(parsed.document.content[0]?.type).toBe("heading");
    expect(parsed.document.content[1]?.content?.[1]?.marks?.[0]?.type).toBe("italic");
    expect(parsed.document.content[2]?.type).toBe("bulletList");
  });

  it("keeps generated bibliography directives intact through a source round trip", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "See " },
            { type: "citation", attrs: { key: "sentence2026" } },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex.match(/\\printbibliography/g)).toHaveLength(1);
    expect(latex.match(/\\addbibresource\{references\.bib\}/g)).toHaveLength(1);

    const parsed = latexToDocument(latex, settings).document;
    expect(parsed.content.map((node) => node.type)).toEqual(["paragraph"]);
    const exported = documentToLatex(parsed, settings);
    expect(exported).toBe(latex);
    expect(exported).not.toContain("\\textbackslash{}printbibliography");
    expect(exported).not.toContain("\\textbackslash{}addbibresource");
  });

  it("adds the bibliography for a citation typed into a footnote", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Cites in note " },
            { type: "footnote", attrs: { text: "\\cite{sentence2026}" } },
            { type: "text", text: "X" },
          ],
        },
      ],
    };
    expect(hasCitations(document)).toBe(true);
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("Cites in note \\footnote{\\cite{sentence2026}}X");
    expect(latex.match(/\\printbibliography/g)).toHaveLength(1);

    const parsed = latexToDocument(latex, settings).document;
    expect(hasCitations(parsed)).toBe(true);
  });

  it("keeps a note without a citation out of the bibliography decision", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "footnote", attrs: { text: "A useful note" } }],
        },
      ],
    };
    expect(hasCitations(document)).toBe(false);
    expect(documentToLatex(document, settings)).not.toContain("\\printbibliography");
  });

  it("round-trips \\texttt as inline code without dropping the body", () => {
    const latex = [
      "\\begin{document}",
      "\\section{Title}",
      "",
      "Existing body.",
      "",
      "Code: \\texttt{CODE MARKER}",
      "",
      "\\begin{quote}",
      "Quoted text.",
      "\\end{quote}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS).document;
    expect(parsed.content.map((node) => node.type)).toEqual([
      "heading",
      "paragraph",
      "paragraph",
      "blockquote",
    ]);
    expect(parsed.content[2]?.content?.[1]?.text).toBe("CODE MARKER");
    expect(parsed.content[2]?.content?.[1]?.marks).toEqual([{ type: "code" }]);
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("Existing body.");
    expect(exported).toContain("Code: \\texttt{CODE MARKER}");
    expect(exported).toContain("\\begin{quote}");
  });

  it("reads \\emph as italic and exports it as \\textit", () => {
    const latex = [
      "\\begin{document}",
      "",
      "ZXEMPH before \\emph{important word} after.",
      "",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS).document;
    expect(parsed.content[0]?.content).toEqual([
      { type: "text", text: "ZXEMPH before " },
      { type: "text", text: "important word", marks: [{ type: "italic" }] },
      { type: "text", text: " after." },
    ]);
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("ZXEMPH before \\textit{important word} after.");
    expect(exported).not.toContain("\\textbackslash{}emph");
  });

  it("rejects LaTeX with a missing document end instead of clearing the body", () => {
    const source = [
      "\\begin{document}",
      "SENTINEL BEFORE BREAK",
      "",
    ].join("\n");
    expect(() => latexToDocument(source, DEFAULT_SETTINGS)).toThrow(
      "Invalid LaTeX: missing \\end{document}.",
    );
  });

  it("rejects text after \\end{document} instead of discarding it", () => {
    const source = [
      "\\begin{document}",
      "Body text.",
      "\\end{document}",
      "",
      "trailing paragraph tail-1",
    ].join("\n");
    expect(() => latexToDocument(source, DEFAULT_SETTINGS)).toThrow(
      'Invalid LaTeX: text after \\end{document} is not part of the document ("trailing paragraph tail-1"). Move it before \\end{document}.',
    );
    const sameLine = "\\begin{document}\nBody.\n\\end{document} ZXTRAILINGTAIL";
    expect(() => latexToDocument(sameLine, DEFAULT_SETTINGS)).toThrow(
      'text after \\end{document}',
    );
  });

  it("ignores \\end{document} inside a verbatim block", () => {
    const source = [
      "\\begin{document}",
      "Before.",
      "\\begin{verbatim}",
      "ZXCODE \\end{document}",
      "ZXCODE still code",
      "\\end{verbatim}",
      "After.",
      "\\end{document}",
    ].join("\n");
    const { document } = latexToDocument(source, DEFAULT_SETTINGS);
    const code = document.content.find((node) => node.type === "codeBlock");
    expect(code?.content?.[0]?.text).toBe(
      "ZXCODE \\end{document}\nZXCODE still code",
    );
    const exported = documentToLatex(document, DEFAULT_SETTINGS);
    expect(exported).toContain("ZXCODE \\end{document}");
    expect(exported).toContain("\\end{verbatim}");
  });

  it("accepts blank lines and comments after \\end{document}", () => {
    const source = [
      "\\begin{document}",
      "Body text.",
      "\\end{document}",
      "",
      "% End of document",
      "",
    ].join("\n");
    expect(() => latexToDocument(source, DEFAULT_SETTINGS)).not.toThrow();
  });

  it("rejects an unbalanced table environment instead of storing it as text", () => {
    const source = [
      "\\begin{document}",
      "\\section{Unbalanced section}",
      "\\begin{table}[htbp]",
      "SENTINEL UNBALANCED",
      "\\end{document}",
    ].join("\n");
    expect(() => latexToDocument(source, DEFAULT_SETTINGS)).toThrow(
      'Invalid LaTeX: unbalanced environment "table".',
    );
  });

  it("rejects an environment outside the supported subset instead of escaping it", () => {
    for (const name of ["description", "theorem"]) {
      const source = [
        "\\begin{document}",
        `\\begin{${name}}`,
        `ZX${name.toUpperCase()} body text.`,
        `\\end{${name}}`,
        "\\end{document}",
      ].join("\n");
      expect(() => latexToDocument(source, DEFAULT_SETTINGS)).toThrow(
        `Invalid LaTeX: unsupported environment "${name}".`,
      );
    }
  });

  it("rejects an unsupported environment nested in a quote", () => {
    const source = [
      "\\begin{document}",
      "\\begin{quote}",
      "\\begin{description}",
      "\\item[ZXTERM] ZXTERM definition text.",
      "\\end{description}",
      "\\end{quote}",
      "\\end{document}",
    ].join("\n");
    expect(() => latexToDocument(source, DEFAULT_SETTINGS)).toThrow(
      'Invalid LaTeX: unsupported environment "description".',
    );
  });

  it("rejects a command outside the supported subset instead of reading it as text", () => {
    const cases: Array<[string, string]> = [
      ["vspace", "Before space.\\vspace{1em}After space."],
      ["noindent", "\\noindent ZXNOINDENT paragraph."],
      ["caption", "A line before. \\caption{ZXCAPTION} A line after."],
    ];
    for (const [name, line] of cases) {
      const source = ["\\begin{document}", line, "\\end{document}"].join("\n");
      expect(() => latexToDocument(source, DEFAULT_SETTINGS)).toThrow(
        `Invalid LaTeX: unsupported command "\\${name}".`,
      );
    }
  });

  it("keeps the escaped characters escapeLatex writes readable", () => {
    const source = [
      "\\begin{document}",
      "Tilde \\textasciitilde{} caret \\textasciicircum{} slash \\textbackslash{} end.",
      "\\end{document}",
    ].join("\n");
    const document = latexToDocument(source, DEFAULT_SETTINGS).document;
    expect(documentPlainText(document)).toBe("Tilde ~ caret ^ slash \\ end.");
    const exported = documentToLatex(document, DEFAULT_SETTINGS);
    expect(exported).toContain("\\textasciitilde{}");
    expect(exported).toContain("\\textasciicircum{}");
  });

  it("keeps a letter accent that is a whole control word", () => {
    const source = [
      "\\begin{document}",
      "A \\v s and \\c{c}a and \\H{o}.",
      "\\end{document}",
    ].join("\n");
    expect(documentPlainText(latexToDocument(source, DEFAULT_SETTINGS).document)).toBe(
      "A \u0161 and \u00e7a and \u0151.",
    );
  });

  it("keeps an escaped backslash from gaining another escape layer", () => {
    const source = [
      "\\begin{document}",
      "See \\textbackslash{}noindent here.",
      "\\end{document}",
    ].join("\n");
    const document = latexToDocument(source, DEFAULT_SETTINGS).document;
    const exported = documentToLatex(document, DEFAULT_SETTINGS);
    expect(exported).toContain("See \\textbackslash{}noindent here.");
    expect(exported).not.toContain("textbackslash{}textbackslash");
  });

  it("keeps a cases environment inside display math", () => {
    const source = [
      "\\begin{document}",
      "\\begin{equation}",
      "f(x) = \\begin{cases} 1 & x > 0 \\\\ 0 & x \\le 0 \\end{cases}",
      "\\end{equation}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    expect(parsed.content[0]?.type).toBe("mathBlock");
    expect(parsed.content[0]?.attrs?.latex).toContain("\\begin{cases}");
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("\\begin{cases} 1 & x > 0 \\\\ 0 & x \\le 0 \\end{cases}");
    expect(exported).not.toContain("\\textbackslash{}begin\\{cases\\}");
  });

  it("rejects a missing closing brace instead of rewriting the content", () => {
    const tabular = [
      "\\begin{document}",
      "\\begin{tabular}{ll",
      "ZXCOLCELL & 7 \\\\",
      "\\end{tabular}",
      "\\end{document}",
    ].join("\n");
    expect(() => latexToDocument(tabular, DEFAULT_SETTINGS)).toThrow(
      "Invalid LaTeX: missing closing brace.",
    );
    const heading = [
      "\\begin{document}",
      "\\section{ZXSEC UNCLOSED",
      "\\end{document}",
    ].join("\n");
    expect(() => latexToDocument(heading, DEFAULT_SETTINGS)).toThrow(
      "Invalid LaTeX: missing closing brace. (line 2)",
    );
  });

  it("accepts escaped braces when checking brace balance", () => {
    const source = [
      "\\begin{document}",
      "A literal \\{ brace and \\} brace.",
      "\\end{document}",
    ].join("\n");
    expect(() => latexToDocument(source, DEFAULT_SETTINGS)).not.toThrow();
  });

  it("rejects unclosed math delimiters instead of storing them as text", () => {
    const paren = [
      "\\begin{document}",
      "ZXUNCLOSEDPAREN \\(a^2 + b^2",
      "\\end{document}",
    ].join("\n");
    expect(() => latexToDocument(paren, DEFAULT_SETTINGS)).toThrow(
      'Invalid LaTeX: unclosed math delimiter "\\(".',
    );
    const dollar = [
      "\\begin{document}",
      "ZXUNCLOSEDDOLLAR $a^2 + b^2",
      "\\end{document}",
    ].join("\n");
    expect(() => latexToDocument(dollar, DEFAULT_SETTINGS)).toThrow(
      'Invalid LaTeX: unclosed math delimiter "$".',
    );
    const bracket = [
      "\\begin{document}",
      "\\[a^2 + b^2",
      "\\end{document}",
    ].join("\n");
    expect(() => latexToDocument(bracket, DEFAULT_SETTINGS)).toThrow(
      'Invalid LaTeX: unclosed math delimiter "\\[".',
    );
  });

  it("rejects a math delimiter left open by a blank line", () => {
    const paren = [
      "\\begin{document}",
      "Before \\(a",
      "",
      "b\\)",
      "\\end{document}",
    ].join("\n");
    expect(() => latexToDocument(paren, DEFAULT_SETTINGS)).toThrow(
      'Invalid LaTeX: unclosed math delimiter "\\(".',
    );
    const bracket = [
      "\\begin{document}",
      "\\[a",
      "",
      "b\\]",
      "\\end{document}",
    ].join("\n");
    expect(() => latexToDocument(bracket, DEFAULT_SETTINGS)).toThrow(
      'Invalid LaTeX: unclosed math delimiter "\\[".',
    );
  });

  it("rejects an unpaired display math delimiter instead of escaping it", () => {
    const inline = [
      "\\begin{document}",
      "Before $$F=ma",
      "\\end{document}",
    ].join("\n");
    expect(() => latexToDocument(inline, DEFAULT_SETTINGS)).toThrow(
      'Invalid LaTeX: unclosed math delimiter "$$".',
    );
    const blankLine = [
      "\\begin{document}",
      "$$",
      "a",
      "",
      "b",
      "$$",
      "\\end{document}",
    ].join("\n");
    expect(() => latexToDocument(blankLine, DEFAULT_SETTINGS)).toThrow(
      'Invalid LaTeX: unclosed math delimiter "$$".',
    );
  });

  it("accepts balanced and escaped math delimiters", () => {
    const source = [
      "\\begin{document}",
      "Inline \\(a^2 + b^2\\) and $c^2 + d^2$ and a literal \\$ sign.",
      "Display \\[e^2 + f^2\\].",
      "\\end{document}",
    ].join("\n");
    expect(() => latexToDocument(source, DEFAULT_SETTINGS)).not.toThrow();
  });

  it("imports an empty inline formula as math instead of literal text", () => {
    const source = "\\begin{document}\nEmpty \\(\\) math.\n\\end{document}";
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const paragraph = parsed.content[0];
    expect(paragraph?.content?.map((node) => node.type)).toEqual([
      "text",
      "mathInline",
      "text",
    ]);
    expect(paragraph?.content?.[1]?.attrs).toEqual({ latex: "" });
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("Empty \\(\\) math.");
    expect(exported).not.toContain("\\textbackslash{}");
    // Reading the regenerated source back has to keep the formula, or every
    // Apply+Refresh cycle would erode it towards literal text.
    const again = latexToDocument(exported, settings).document;
    expect(again.content[0]?.content?.map((node) => node.type)).toEqual([
      "text",
      "mathInline",
      "text",
    ]);
    expect(again.content[0]?.content?.[1]?.attrs).toEqual({ latex: "" });
  });

  it("keeps an escaped dollar inside dollar-delimited inline math", () => {
    const source = "\\begin{document}\nPrice $a\\$b$ today.\n\\end{document}";
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const paragraph = parsed.content[0];
    expect(paragraph?.content?.map((node) => node.type)).toEqual([
      "text",
      "mathInline",
      "text",
    ]);
    expect(paragraph?.content?.[1]?.attrs).toEqual({ latex: "a\\$b" });
    expect(documentToLatex(parsed, settings)).toContain("Price \\(a\\$b\\) today.");
  });

  it("keeps a line break inside dollar-delimited inline math", () => {
    const source = "\\begin{document}\nCosts $a\n+ b$ total.\n\\end{document}";
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const paragraph = parsed.content[0];
    expect(paragraph?.content?.map((node) => node.type)).toEqual([
      "text",
      "mathInline",
      "text",
    ]);
    expect(paragraph?.content?.[1]?.attrs).toEqual({ latex: "a\n+ b" });
    expect(documentToLatex(parsed, settings)).toContain("Costs \\(a\n+ b\\) total.");
  });

  it("rejects malformed math instead of exporting a document that cannot compile", () => {
    for (const body of [
      "Inline \\(\\frac{1}\\) done.",
      "Inline \\(\\foo{x}\\) done.",
      "Inline \\(\\left( x\\) done.",
    ]) {
      const source = `\\begin{document}\n${body}\n\\end{document}`;
      expect(() => latexToDocument(source, DEFAULT_SETTINGS)).toThrow(
        "Invalid LaTeX: this math formula could not be rendered. Check the syntax and try again.",
      );
    }
  });

  it("imports hand-authored \\href as an editable link and re-exports it", () => {
    const source = [
      "\\begin{document}",
      "Before \\href{https://hand.example.org}{hand link} After",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const paragraph = parsed.content[0];
    expect(paragraph?.content?.map((node) => node.type)).toEqual([
      "text",
      "text",
      "text",
    ]);
    expect(paragraph?.content?.[0]?.text).toBe("Before ");
    expect(paragraph?.content?.[1]?.text).toBe("hand link");
    expect(paragraph?.content?.[1]?.marks).toEqual([
      { type: "link", attrs: { href: "https://hand.example.org" } },
    ]);
    expect(paragraph?.content?.[2]?.text).toBe(" After");
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain(
      "Before \\href{https://hand.example.org}{hand link} After",
    );
    expect(exported).not.toContain("\\textbackslash{}href");
  });

  it("lists the labels a heading, table, figure or equation can resolve a cross-reference from", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 1, label: "sec:intro" }, content: [{ type: "text", text: "Intro" }] },
        { type: "paragraph", content: [{ type: "crossReference", attrs: { label: "sec:missing" } }] },
        {
          type: "table",
          attrs: { label: "tab:results" },
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [
                    // A figure inside a cell loses its float, so its label never
                    // reaches the source and must not be offered.
                    { type: "image", attrs: { src: "assets/images/cell.png", label: "fig:in-cell" } },
                  ],
                },
              ],
            },
          ],
        },
        {
          type: "image",
          attrs: { src: "assets/images/plot.png", label: "fig:architecture" },
        },
        { type: "mathBlock", attrs: { latex: "E=mc^2", label: "eq:energy" } },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "No target" }] },
      ],
    };
    expect(documentLabels(document)).toEqual([
      "sec:intro",
      "tab:results",
      "fig:architecture",
      "eq:energy",
    ]);
  });

  it("writes a figure caption label and a source note and reads both back", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "image",
          attrs: {
            src: "assets/images/models.png",
            alt: "models",
            caption: "Distribution of models",
            captionLabel: "Figure",
            label: "fig:models",
            source: "Source: own research",
          },
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("\\captionsetup{name={Figure}}");
    expect(latex).toContain("\\caption{Distribution of models}");
    expect(latex).toContain("{\\footnotesize Source: own research\\par}% Sentence source");
    const parsed = latexToDocument(latex, settings).document;
    const image = parsed.content[0];
    expect(image?.attrs?.captionLabel).toBe("Figure");
    expect(image?.attrs?.source).toBe("Source: own research");
    expect(image?.attrs?.caption).toBe("Distribution of models");
  });

  it("writes a figure label after its caption and reads it back", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "image",
          attrs: {
            src: "assets/images/plot.png",
            alt: "A plot",
            caption: "A plot",
            label: "fig:architecture",
          },
        },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "See Figure " },
            { type: "crossReference", attrs: { label: "fig:architecture" } },
            { type: "text", text: "." },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    // The label follows the caption that numbers the float, so the reference
    // resolves to the figure and not to its section.
    expect(latex).toContain(
      "\\caption{A plot}\n\\label{fig:architecture}\n\\end{figure}",
    );
    expect(latex).toContain("See Figure \\ref{fig:architecture}.");
    // PAR-13 assertion: the \ref names a label the document really defines.
    expect(documentLabels(document)).toContain("fig:architecture");
    expect(latexToDocument(latex, settings).document).toEqual(document);
  });

  it("imports hand-authored \\ref as an editable cross-reference and re-exports it", () => {
    const source = [
      "\\begin{document}",
      "Before \\href{https://hand.example.org}{hand link} and \\ref{sec:handwritten} then \\ref{fig:architecture} After",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const paragraph = parsed.content[0];
    expect(paragraph?.content?.map((node) => node.type)).toEqual([
      "text",
      "text",
      "text",
      "crossReference",
      "text",
      "crossReference",
      "text",
    ]);
    expect(paragraph?.content?.[1]?.marks).toEqual([
      { type: "link", attrs: { href: "https://hand.example.org" } },
    ]);
    expect(paragraph?.content?.[3]?.attrs).toEqual({ label: "sec:handwritten" });
    expect(paragraph?.content?.[5]?.attrs).toEqual({ label: "fig:architecture" });
    expect(paragraph?.content?.[6]?.text).toBe(" After");
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain(
      "Before \\href{https://hand.example.org}{hand link} and \\ref{sec:handwritten} then \\ref{fig:architecture} After",
    );
    expect(exported).not.toContain("\\textbackslash{}ref");
  });

  it("keeps escaped link URLs and nested marks through a LaTeX round trip", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Docs",
              marks: [
                { type: "bold" },
                { type: "link", attrs: { href: "https://example.org/a_b?x=1&y=2" } },
              ],
            },
          ],
        },
      ],
    };
    const expected = "\\href{https://example.org/a\\_b?x=1\\&y=2}{\\textbf{Docs}}";
    const latex = documentToLatex(document, settings);
    expect(latex).toContain(expected);
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS).document;
    const marks = parsed.content[0]?.content?.[0]?.marks;
    expect(marks).toContainEqual({
      type: "link",
      attrs: { href: "https://example.org/a_b?x=1&y=2" },
    });
    expect(marks).toContainEqual({ type: "bold" });
    expect(documentToLatex(parsed, settings)).toContain(expected);
  });

  it("keeps a link over formatted text as one \\href through a round trip", () => {
    const source = [
      "\\begin{document}",
      "Link probe: \\href{https://example.com/a_b}{Example \\emph{site}}.",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const marks = parsed.content[0]?.content?.map((node) => node.marks);
    expect(marks).toContainEqual([{ type: "italic" }, { type: "link", attrs: { href: "https://example.com/a_b" } }]);
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain(
      "Link probe: \\href{https://example.com/a\\_b}{Example \\textit{site}}.",
    );
    expect(exported.match(/\\href\{/g)).toHaveLength(1);
    // Refreshing from visual and exporting again must not split it further.
    const again = documentToLatex(
      latexToDocument(exported, DEFAULT_SETTINGS).document,
      settings,
    );
    expect(again).toContain(
      "Link probe: \\href{https://example.com/a\\_b}{Example \\textit{site}}.",
    );
    expect(again.match(/\\href\{/g)).toHaveLength(1);
  });

  it("exports link addresses as typed so hyperref keeps the URL intact", () => {
    const hrefs = [
      "https://tilde.example.org/~user/page",
      "https://caret.example.org/a^b",
      "https://dollar.example.org/a$b",
      "https://back.example.org/a\\b",
    ];
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: hrefs.map((href, index) => ({
            type: "text",
            text: `word${index}`,
            marks: [{ type: "link", attrs: { href } }],
          })),
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    // The text escaper's \textasciitilde{}, \textasciicircum{} and \textdollar
    // forms leak into the PDF link annotation, so URL arguments skip them.
    expect(latex).toContain(
      "\\href{https://tilde.example.org/~user/page}{word0}",
    );
    expect(latex).toContain("\\href{https://caret.example.org/a^b}{word1}");
    expect(latex).toContain("\\href{https://dollar.example.org/a$b}{word2}");
    expect(latex).toContain(
      "\\href{https://back.example.org/a\\csname @backslashchar\\endcsname b}{word3}",
    );
    expect(latex).not.toContain("\\textasciitilde{}");
    expect(latex).not.toContain("\\textasciicircum{}");
    expect(latex).not.toContain("\\textbackslash{}");

    const parsed = latexToDocument(latex, DEFAULT_SETTINGS).document;
    for (const [index, href] of hrefs.entries()) {
      expect(parsed.content[0]?.content?.[index]?.marks).toContainEqual({
        type: "link",
        attrs: { href },
      });
    }
  });

  it("completes a scheme-less link address and rejects one with no host", () => {
    expect(completeLinkAddress("example.com/path")).toBe("https://example.com/path");
    expect(completeLinkAddress(" www.example.org ")).toBe("https://www.example.org");
    // A port belongs to the host, not to a made-up scheme.
    expect(completeLinkAddress("example.com:8080/page")).toBe("https://example.com:8080/page");
    expect(completeLinkAddress("https://example.com/a b")).toBe("https://example.com/a b");
    expect(completeLinkAddress("mailto:name@example.com")).toBe("mailto:name@example.com");
    expect(completeLinkAddress("javascript:alert(1)")).toBe("javascript:alert(1)");
    expect(completeLinkAddress("https://")).toBeNull();
    expect(completeLinkAddress("ftp://")).toBeNull();
    expect(completeLinkAddress("not a url")).toBeNull();
  });

  it("percent-encodes spaces and braces in a link address before export", () => {
    const rawHrefs = [
      "https://space.example.org/a b",
      "https://brace.example.org/a{b}",
    ];
    expect(rawHrefs.map(normalizeLinkAddress)).toEqual([
      "https://space.example.org/a%20b",
      "https://brace.example.org/a%7Bb%7D",
    ]);
    // An already encoded address is left alone rather than encoded twice.
    expect(normalizeLinkAddress("https://space.example.org/a%20b")).toBe(
      "https://space.example.org/a%20b",
    );
    expect(normalizeLinkAddress("https://example.org/a_b?x=1&y=2")).toBe(
      "https://example.org/a_b?x=1&y=2",
    );

    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: rawHrefs.map((href, index) => ({
            type: "text",
            text: `word${index}`,
            marks: [{ type: "link", attrs: { href } }],
          })),
        },
      ],
    };
    // The encoder writes a real percent sign, so the URL escaper has to protect
    // it for LaTeX; hyperref turns `\%` back into `%` in the PDF annotation.
    expect(documentToLatex(document, settings)).toContain(
      "\\href{https://space.example.org/a\\%20b}{word0}",
    );
    expect(documentToLatex(document, settings)).toContain(
      "\\href{https://brace.example.org/a\\%7Bb\\%7D}{word1}",
    );
  });

  it("keeps a bracket that starts a list item as printed text", () => {
    const item = (text: string, listType: "bulletList" | "orderedList"): DocumentNode => ({
      type: listType,
      content: [
        {
          type: "listItem",
          content: [{ type: "paragraph", content: [{ type: "text", text }] }],
        },
      ],
    });
    const document: SentenceDocument = {
      type: "doc",
      content: [item("[draft] note", "bulletList"), item("[appendix] item", "orderedList")],
    };
    const latex = documentToLatex(document, settings);
    // Without the guard LaTeX reads `[draft]` as \item's optional label, which
    // replaces the bullet and drops the brackets from the printed text.
    expect(latex).toContain("\\item {[}draft] note");
    expect(latex).toContain("\\item {[}appendix] item");

    const parsed = latexToDocument(latex, settings).document;
    expect(parsed.content[0]?.content?.[0]?.content?.[0]?.content?.[0]?.text).toBe("[draft] note");
    expect(parsed.content[1]?.content?.[0]?.content?.[0]?.content?.[0]?.text).toBe("[appendix] item");
    expect(documentToLatex(parsed, settings)).toContain("\\item {[}draft] note");
  });

  it("round-trips nested lists through LaTeX source", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "renamed parent" }],
                },
                {
                  type: "bulletList",
                  content: [
                    {
                      type: "listItem",
                      content: [
                        {
                          type: "paragraph",
                          content: [{ type: "text", text: "keep child" }],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const nestedLatex =
      "\\begin{itemize}\n\\item renamed parent\n\\begin{itemize}\n\\item keep child\n\\end{itemize}\n\\end{itemize}";
    const latex = documentToLatex(document, settings);
    expect(latex).toContain(nestedLatex);

    const parsed = latexToDocument(latex, settings).document;
    const list = parsed.content[0];
    expect(list?.type).toBe("bulletList");
    expect(list?.content?.[0]?.content?.[0]?.content?.[0]?.text).toBe("renamed parent");
    const nested = list?.content?.[0]?.content?.[1];
    expect(nested?.type).toBe("bulletList");
    expect(nested?.content?.[0]?.content?.[0]?.content?.[0]?.text).toBe("keep child");
    expect(documentToLatex(parsed, settings)).toContain(nestedLatex);
  });

  it("writes and reads the chosen bullet glyph and number format", () => {
    const listItem = (text: string): DocumentNode => ({
      type: "listItem",
      content: [{ type: "paragraph", content: [{ type: "text", text }] }],
    });
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "bulletList",
          attrs: { bullet: "square" },
          content: [listItem("hollow")],
        },
        {
          type: "orderedList",
          attrs: { numberFormat: "lower-alpha" },
          content: [listItem("first"), listItem("second")],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    // PAR-20 assertion: the label= value matches the chosen format.
    expect(latex).toContain("\\usepackage{enumitem}");
    expect(latex).toContain("\\begin{itemize}[label=$\\blacksquare$]");
    expect(latex).toContain("\\begin{enumerate}[label=\\alph*.]");

    const parsed = latexToDocument(latex, settings).document;
    expect(parsed).toEqual(document);
    expect(documentToLatex(parsed, settings)).toBe(latex);
  });

  it("keeps an unformatted list free of enumitem and label options", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [{ type: "paragraph", content: [{ type: "text", text: "plain" }] }],
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).not.toContain("enumitem");
    expect(latex).toContain("\\begin{itemize}\n\\item plain");
  });

  it("keeps a chosen number format together with a non-default start", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "orderedList",
          attrs: { start: 4, numberFormat: "upper-roman" },
          content: [
            {
              type: "listItem",
              content: [{ type: "paragraph", content: [{ type: "text", text: "fourth" }] }],
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain(
      "\\begin{enumerate}[start=4,label=\\Roman*.]\n\\item fourth",
    );
    const parsed = latexToDocument(latex, settings).document;
    expect(parsed.content[0]?.attrs).toEqual({ numberFormat: "upper-roman", start: 4 });
  });

  it("keeps a chosen default label so a nested list keeps its level's marker", () => {
    const source = [
      "\\documentclass{article}",
      "\\usepackage{enumitem}",
      "\\begin{document}",
      "\\begin{enumerate}[label=\\arabic*.]",
      "\\item one",
      "\\begin{enumerate}[label=\\arabic*.]",
      "\\item two",
      "\\end{enumerate}",
      "\\end{enumerate}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const outer = parsed.content[0];
    expect(outer?.attrs?.numberFormat).toBe("arabic");
    const nested = outer?.content?.[0]?.content?.[1];
    expect(nested?.attrs?.numberFormat).toBe("arabic");
    // Dropping the explicit default would print (a) at level two, not 1.
    const latex = documentToLatex(parsed, DEFAULT_SETTINGS);
    expect(latex.match(/\[label=\\arabic\*\.\]/g)).toHaveLength(2);
  });

  it("reports a list option the visual model cannot hold", () => {
    const source = (option: string) =>
      [
        "\\documentclass{article}",
        "\\usepackage{enumitem}",
        "\\begin{document}",
        `\\begin{itemize}[${option}]`,
        "\\item one",
        "\\end{itemize}",
        "\\end{document}",
      ].join("\n");
    expect(() => latexToDocument(source("label=$\\star$"), DEFAULT_SETTINGS)).toThrow(
      /unsupported list label/,
    );
    expect(() => latexToDocument(source("leftmargin=*"), DEFAULT_SETTINGS)).toThrow(
      /unsupported list option/,
    );
    // No period in the model, so a hand-written \alph* would be rewritten as
    // \alph*. and print different labels; report it instead.
    expect(() => latexToDocument(source("label=\\alph*"), DEFAULT_SETTINGS)).toThrow(
      /unsupported list label/,
    );
  });

  it("keeps a chosen marker on a list inside a table cell", () => {
    const listItem = (text: string): DocumentNode => ({
      type: "listItem",
      content: [{ type: "paragraph", content: [{ type: "text", text }] }],
    });
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [
                    {
                      type: "bulletList",
                      attrs: { bullet: "circle" },
                      content: [listItem("first"), listItem("second")],
                    },
                  ],
                },
                {
                  type: "tableCell",
                  content: [
                    {
                      type: "orderedList",
                      attrs: { numberFormat: "lower-roman" },
                      content: [listItem("one"), listItem("two")],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("$\\circ$~first\\tabularnewline\n$\\circ$~second");
    expect(latex).toContain("i.~one\\tabularnewline\nii.~two");

    const parsed = latexToDocument(latex, settings).document;
    const row = parsed.content[0]?.content?.[0]?.content;
    expect(row?.[0]?.content?.[0]?.attrs).toEqual({ bullet: "circle" });
    expect(row?.[1]?.content?.[0]?.attrs).toEqual({ numberFormat: "lower-roman" });
    expect(documentToLatex(parsed, settings)).toBe(latex);
  });

  it("keeps a lettered list past z compilable", () => {
    const items = (count: number): DocumentNode[] =>
      Array.from({ length: count }, (_, index) => ({
        type: "listItem",
        content: [
          { type: "paragraph", content: [{ type: "text", text: `item ${index + 1}` }] },
        ],
      }));
    const lettered = (count: number, start?: number): SentenceDocument => ({
      type: "doc",
      content: [
        {
          type: "orderedList",
          attrs: { numberFormat: "lower-alpha", ...(start === undefined ? {} : { start }) },
          content: items(count),
        },
      ],
    });
    const latex = documentToLatex(lettered(27), settings);
    // The label stays the idiomatic enumitem spelling; the safeguard keeps
    // LaTeX's letter counter from stopping with "Counter too large".
    expect(latex).toContain("\\begin{enumerate}[label=\\alph*.]");
    expect(latex).toContain("\\let\\sentence@alph\\@alph");
    expect(latex).toContain(
      "\\renewcommand{\\@alph}[1]{\\ifnum#1>26 \\number#1\\else\\sentence@alph{#1}\\fi}",
    );
    expect(documentToLatex(lettered(27, 27), settings)).toContain("\\sentence@alph");

    // Twenty-six items fit, so an ordinary list carries no safeguard at all.
    expect(documentToLatex(lettered(26), settings)).not.toContain("sentence@alph");
  });

  it("writes a marker for a chosen format on a list inside a table cell", () => {
    const tableWith = (list: DocumentNode): SentenceDocument => ({
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            { type: "tableRow", content: [{ type: "tableCell", content: [list] }] },
          ],
        },
      ],
    });
    const item = (text: string): DocumentNode => ({
      type: "listItem",
      content: [{ type: "paragraph", content: [{ type: "text", text }] }],
    });

    // A single "i." is ambiguous between roman 1 and alpha 9, so the marker
    // has to say which format was chosen.
    const roman = tableWith({
      type: "orderedList",
      attrs: { numberFormat: "lower-roman" },
      content: [item("only")],
    });
    const romanLatex = documentToLatex(roman, settings);
    expect(romanLatex).toContain("% Sentence list number: lower-roman");
    const parsedRoman = latexToDocument(romanLatex, settings).document;
    expect(
      parsedRoman.content[0]?.content?.[0]?.content?.[0]?.content?.[0]?.attrs,
    ).toEqual({
      numberFormat: "lower-roman",
    });
    expect(documentToLatex(parsedRoman, settings)).toBe(romanLatex);

    // An explicitly chosen default is still a choice: at a nested level the
    // class prints a different marker, so the attribute has to survive.
    const disc = tableWith({
      type: "bulletList",
      attrs: { bullet: "disc" },
      content: [item("one")],
    });
    const discLatex = documentToLatex(disc, settings);
    expect(discLatex).toContain("% Sentence list bullet: disc");
    expect(
      latexToDocument(discLatex, settings).document.content[0]?.content?.[0]?.content?.[0]
        ?.content?.[0]?.attrs,
    ).toEqual({ bullet: "disc" });
    expect(unrepresentableLatexFeatures(discLatex)).toEqual([]);
  });

  it("emits list layout options only for the levels that were configured", () => {
    const item = (text: string, nested?: DocumentNode): DocumentNode => ({
      type: "listItem",
      content: [
        { type: "paragraph", content: [{ type: "text", text }] },
        ...(nested ? [nested] : []),
      ],
    });
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "bulletList",
          attrs: { leftMargin: 1.5, labelSep: 0.5, labelWidth: 1.2, labelAlign: "left" },
          content: [
            item(
              "outer",
              {
                type: "bulletList",
                content: [item("inner")],
              },
            ),
          ],
        },
        {
          type: "orderedList",
          content: [item("plain")],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    // PAR-58 assertion: options only for levels whose indent differs from the
    // default. The configured outer level carries every enumitem key; the
    // default inner level and the second list carry no options at all.
    expect(latex).toContain("\\usepackage{enumitem}");
    expect(latex).toContain(
      "\\begin{itemize}[leftmargin=1.5cm,labelsep=0.5cm,labelwidth=1.2cm,align=left]",
    );
    expect(latex).toContain("\\begin{itemize}\n\\item inner");
    expect(latex).toContain("\\begin{enumerate}\n\\item plain");
    expect(latex.match(/\\begin\{itemize\}\[/g)).toHaveLength(1);
    expect(latex.match(/\\begin\{enumerate\}\[/g)).toBeNull();

    // enumitem's own right alignment is the default, so choosing it writes
    // neither the option nor the package.
    const rightOnly: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "bulletList",
          attrs: { labelAlign: "right" },
          content: [item("default layout")],
        },
      ],
    };
    const rightLatex = documentToLatex(rightOnly, settings);
    expect(rightLatex).not.toContain("enumitem");
    expect(rightLatex).not.toContain("align=");
    expect(rightLatex).toContain("\\begin{itemize}\n\\item default layout");
  });

  it("round-trips per-level list layout values through the source", () => {
    const item = (text: string, nested?: DocumentNode): DocumentNode => ({
      type: "listItem",
      content: [
        { type: "paragraph", content: [{ type: "text", text }] },
        ...(nested ? [nested] : []),
      ],
    });
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "orderedList",
          attrs: {
            numberFormat: "lower-alpha",
            leftMargin: 1.25,
            labelSep: 0.5,
            labelWidth: 1.5,
            labelAlign: "left",
          },
          content: [
            item(
              "outer",
              {
                type: "orderedList",
                attrs: { leftMargin: 0 },
                content: [item("inner")],
              },
            ),
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain(
      "\\begin{enumerate}[label=\\alph*.,leftmargin=1.25cm,labelsep=0.5cm,labelwidth=1.5cm,align=left]",
    );
    // Zero is an explicit flush-left margin, not an absent default.
    expect(latex).toContain("\\begin{enumerate}[leftmargin=0cm]");
    const parsed = latexToDocument(latex, settings).document;
    expect(parsed).toEqual(document);
    expect(documentToLatex(parsed, settings)).toBe(latex);
    expect(unrepresentableLatexFeatures(latex)).toEqual([]);
  });

  it("reads layout options beside resume and label on the same list", () => {
    const source = [
      "\\documentclass{article}",
      "\\usepackage{enumitem}",
      "\\begin{document}",
      "\\begin{enumerate}[resume,label=\\alph*.,leftmargin=2cm,align=left]",
      "\\item one",
      "\\end{enumerate}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    expect(parsed.content[0]?.attrs).toEqual({
      numberFormat: "lower-alpha",
      leftMargin: 2,
      labelAlign: "left",
      resume: true,
    });
    expect(documentToLatex(parsed, DEFAULT_SETTINGS)).toContain(
      "\\begin{enumerate}[resume,label=\\alph*.,leftmargin=2cm,align=left]",
    );
  });

  it("keeps an in-cell list layout across the source round trip", () => {
    const tableWith = (list: DocumentNode): SentenceDocument => ({
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            { type: "tableRow", content: [{ type: "tableCell", content: [list] }] },
          ],
        },
      ],
    });
    const list: DocumentNode = {
      type: "bulletList",
      attrs: { leftMargin: 2, labelAlign: "left" },
      content: [
        {
          type: "listItem",
          content: [{ type: "paragraph", content: [{ type: "text", text: "cell" }] }],
        },
      ],
    };
    const latex = documentToLatex(tableWith(list), settings);
    expect(latex).toContain("% Sentence list layout: leftmargin=2cm,align=left");
    const parsed = latexToDocument(latex, settings).document;
    expect(
      parsed.content[0]?.content?.[0]?.content?.[0]?.content?.[0]?.attrs,
    ).toEqual({ leftMargin: 2, labelAlign: "left" });
    expect(documentToLatex(parsed, settings)).toBe(latex);
  });

  it("reports list layout options the visual model cannot hold", () => {
    const source = (option: string) =>
      [
        "\\documentclass{article}",
        "\\usepackage{enumitem}",
        "\\begin{document}",
        `\\begin{enumerate}[${option}]`,
        "\\item one",
        "\\end{enumerate}",
        "\\end{document}",
      ].join("\n");
    expect(() => latexToDocument(source("leftmargin=2em"), DEFAULT_SETTINGS)).toThrow(
      /unsupported list option/,
    );
    expect(() => latexToDocument(source("align=center"), DEFAULT_SETTINGS)).toThrow(
      /unsupported list option/,
    );
    // enumitem's right alignment is the default: it imports as no attribute and
    // re-exports without an align option.
    const right = latexToDocument(
      source("leftmargin=2cm,align=right"),
      DEFAULT_SETTINGS,
    ).document;
    expect(right.content[0]?.attrs).toEqual({ leftMargin: 2 });
    expect(documentToLatex(right, DEFAULT_SETTINGS)).toContain(
      "\\begin{enumerate}[leftmargin=2cm]",
    );
  });

  it("keeps two paragraphs of one list item as two paragraphs", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [
                { type: "paragraph", content: [{ type: "text", text: "outer" }] },
                { type: "paragraph", content: [{ type: "text", text: "inner one" }] },
                {
                  type: "bulletList",
                  content: [
                    {
                      type: "listItem",
                      content: [
                        { type: "paragraph", content: [{ type: "text", text: "inner two" }] },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    // A single newline is a space in LaTeX, so the paragraphs need a blank line
    // between them or "outer" and "inner one" print as one paragraph.
    expect(latex).toContain(
      "\\begin{itemize}\n\\item outer\n\ninner one\n\\begin{itemize}\n\\item inner two\n\\end{itemize}\n\\end{itemize}",
    );

    const parsed = latexToDocument(latex, settings).document;
    const item = parsed.content[0]?.content?.[0];
    expect(item?.content?.map((child) => child.type)).toEqual(["paragraph", "paragraph", "bulletList"]);
    expect(item?.content?.[1]?.content?.[0]?.text).toBe("inner one");
    expect(documentToLatex(parsed, settings)).toContain("\\item outer\n\ninner one");
  });

  it("exports ordered list start numbers and round-trips them", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "orderedList",
          attrs: { start: 3 },
          content: [
            {
              type: "listItem",
              content: [
                { type: "paragraph", content: [{ type: "text", text: "apple" }] },
                {
                  type: "orderedList",
                  attrs: { start: 5 },
                  content: [
                    {
                      type: "listItem",
                      content: [
                        { type: "paragraph", content: [{ type: "text", text: "nested" }] },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const expected =
      "\\begin{enumerate}[start=3]\n\\item apple\n\\begin{enumerate}[start=5]\n\\item nested\n\\end{enumerate}\n\\end{enumerate}";
    const latex = documentToLatex(document, settings);
    expect(latex).toContain(expected);

    const parsed = latexToDocument(latex, settings).document;
    const list = parsed.content[0];
    expect(list?.type).toBe("orderedList");
    expect(list?.attrs?.start).toBe(3);
    const nested = list?.content?.[0]?.content?.[1];
    expect(nested?.type).toBe("orderedList");
    expect(nested?.attrs?.start).toBe(5);
    expect(documentToLatex(parsed, settings)).toContain(expected);
  });

  it("keeps a list that starts at 0 numbered 0 in the export and on import", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "orderedList",
          attrs: { start: 0 },
          content: [
            {
              type: "listItem",
              content: [{ type: "paragraph", content: [{ type: "text", text: "zero item" }] }],
            },
          ],
        },
      ],
    };
    const expected =
      "\\begin{enumerate}[start=0]\n\\item zero item\n\\end{enumerate}";
    const latex = documentToLatex(document, settings);
    expect(latex).toContain(expected);

    const parsed = latexToDocument(latex, settings).document;
    const list = parsed.content[0];
    expect(list?.type).toBe("orderedList");
    expect(list?.attrs?.start).toBe(0);
    expect(documentToLatex(parsed, settings)).toContain(expected);
  });

  it("writes start= only when the value is not 1", () => {
    const list = (attrs?: Record<string, JSONValue>): SentenceDocument => ({
      type: "doc",
      content: [
        {
          type: "orderedList",
          ...(attrs ? { attrs } : {}),
          content: [
            {
              type: "listItem",
              content: [{ type: "paragraph", content: [{ type: "text", text: "item" }] }],
            },
          ],
        },
      ],
    });
    const plain = documentToLatex(list({ start: 1 }), settings);
    expect(plain).toContain("\\begin{enumerate}\n\\item item");
    expect(plain).not.toContain("start=");
    expect(plain).not.toContain("enumitem");
    const started = documentToLatex(list({ start: 5 }), settings);
    expect(started).toContain("\\begin{enumerate}[start=5]\n\\item item");
    expect(started).not.toContain("\\setcounter{enum");
    expect(latexToDocument(started, settings).document).toEqual(list({ start: 5 }));

    // A list inside a table cell prints its own labels instead of an enumerate,
    // so a start value there must not pull enumitem into the preamble.
    const table: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [
                    {
                      type: "orderedList",
                      attrs: { start: 5 },
                      content: [
                        {
                          type: "listItem",
                          content: [
                            { type: "paragraph", content: [{ type: "text", text: "cell" }] },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const cellLatex = documentToLatex(table, settings);
    expect(cellLatex).not.toContain("\\usepackage{enumitem}");
    expect(cellLatex).toContain("5.~cell");
  });

  it("writes one multilevel label per level and round-trips the 1.1 style", () => {
    const item = (text: string, nested?: DocumentNode): DocumentNode => ({
      type: "listItem",
      content: [
        { type: "paragraph", content: [{ type: "text", text }] },
        ...(nested ? [nested] : []),
      ],
    });
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "orderedList",
          attrs: { numberFormat: "multilevel" },
          content: [
            item("Parent one", {
              type: "orderedList",
              attrs: { numberFormat: "multilevel" },
              content: [item("Child one"), item("Child two")],
            }),
            item("Parent two"),
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("\\usepackage{enumitem}");
    // PAR-59 assertion: one label per level, the child repeating enumi.
    expect(latex).toContain(
      "\\begin{enumerate}[label=\\arabic*]\n\\item Parent one\n\\begin{enumerate}[label=\\arabic{enumi}.\\arabic*]\n\\item Child one",
    );
    expect(latex).not.toContain("\\setcounter{enum");
    const parsed = latexToDocument(latex, settings).document;
    expect(parsed).toEqual(document);
    expect(documentToLatex(parsed, settings)).toBe(latex);
  });

  it("reads multilevel labels by ordered depth, not total list depth", () => {
    const item = (text: string, nested?: DocumentNode): DocumentNode => ({
      type: "listItem",
      content: [
        { type: "paragraph", content: [{ type: "text", text }] },
        ...(nested ? [nested] : []),
      ],
    });
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "bulletList",
          content: [
            item("bullet", {
              type: "orderedList",
              attrs: { numberFormat: "multilevel" },
              content: [item("ordered one")],
            }),
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("\\begin{enumerate}[label=\\arabic*]\n\\item ordered one");
    const parsed = latexToDocument(latex, settings).document;
    expect(parsed).toEqual(document);
    expect(documentToLatex(parsed, settings)).toBe(latex);
  });

  it("keeps the committed PAR-59 fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-59");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    expect(latexToDocument(tex, saved.settings).document).toEqual(saved.document);
    // PAR-59 assertion: start= only when not 1, one label per enumerate level.
    expect(tex).toContain("\\begin{enumerate}[start=5]\n\\item Fifth item.");
    expect(tex).toContain("\\begin{enumerate}[label=\\arabic*]");
    expect(tex).toContain("\\begin{enumerate}[label=\\arabic{enumi}.\\arabic*]");
    expect(tex).not.toContain("\\setcounter{enum");
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
    expect(saved.document.content?.[0]?.attrs?.start).toBe(5);
    expect(saved.document.content?.[1]?.attrs?.numberFormat).toBe("multilevel");
  });

  it("continues numbering across an intervening paragraph with enumitem", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "orderedList",
          content: [
            {
              type: "listItem",
              content: [{ type: "paragraph", content: [{ type: "text", text: "one" }] }],
            },
            {
              type: "listItem",
              content: [{ type: "paragraph", content: [{ type: "text", text: "two" }] }],
            },
          ],
        },
        {
          type: "paragraph",
          content: [{ type: "text", text: "An intervening paragraph." }],
        },
        {
          type: "orderedList",
          attrs: { resume: true },
          content: [
            {
              type: "listItem",
              content: [{ type: "paragraph", content: [{ type: "text", text: "three" }] }],
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    // The resumed list keeps the counter where the first one stopped, so the
    // paragraph between them does not restart it at 1.
    expect(latex).toContain("\\usepackage{enumitem}");
    expect(latex).toContain("\\begin{enumerate}[resume]\n\\item three\n\\end{enumerate}");
    expect(latex).not.toContain("\\setcounter{enumi}");

    const parsed = latexToDocument(latex, settings).document;
    expect(parsed.content.map((node) => node.type)).toEqual([
      "orderedList",
      "paragraph",
      "orderedList",
    ]);
    expect(parsed.content[2]?.attrs).toEqual({ resume: true });
    const again = documentToLatex(parsed, settings);
    expect(again).toContain("\\begin{enumerate}[resume]");
    expect(again).not.toContain("\\setcounter{enumi}");
  });

  it("imports a hand-written [resume] as a continued list", () => {
    const source = [
      "\\begin{document}",
      "\\begin{enumerate}",
      "\\item one",
      "\\end{enumerate}",
      "",
      "An intervening paragraph.",
      "",
      "\\begin{enumerate}[resume]",
      "\\item three",
      "\\end{enumerate}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    expect(parsed.content.map((node) => node.type)).toEqual([
      "orderedList",
      "paragraph",
      "orderedList",
    ]);
    expect(parsed.content[2]?.attrs).toEqual({ resume: true });
  });

  it("round-trips resume on a nested enumerate", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "orderedList",
          content: [
            {
              type: "listItem",
              content: [
                { type: "paragraph", content: [{ type: "text", text: "parent" }] },
                {
                  type: "orderedList",
                  attrs: { resume: true },
                  content: [
                    {
                      type: "listItem",
                      content: [{ type: "paragraph", content: [{ type: "text", text: "child" }] }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const nested = "\\begin{enumerate}[resume]\n\\item child\n\\end{enumerate}";
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("\\usepackage{enumitem}");
    expect(latex).toContain(nested);

    const parsed = latexToDocument(latex, settings).document;
    const child = parsed.content[0]?.content?.[0]?.content?.[1];
    expect(child?.type).toBe("orderedList");
    expect(child?.attrs).toEqual({ resume: true });
    expect(documentToLatex(parsed, settings)).toContain(nested);
  });

  it("writes a resumed list without an explicit counter", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "orderedList",
          // A stray start left by an older split must not override [resume]:
          // the PDF would start at 5 while the page draws the continuation.
          attrs: { resume: true, start: 5 },
          content: [
            {
              type: "listItem",
              content: [{ type: "paragraph", content: [{ type: "text", text: "five" }] }],
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("\\begin{enumerate}[resume]\n\\item five");
    expect(latex).not.toContain("\\setcounter{enumi}");
  });

  it("lets a hand-written explicit counter win over [resume]", () => {
    const source = [
      "\\begin{document}",
      "\\begin{enumerate}[resume]",
      "\\setcounter{enumi}{4}",
      "\\item five",
      "\\end{enumerate}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const list = parsed.content[0];
    expect(list?.type).toBe("orderedList");
    expect(list?.attrs).toEqual({ start: 5 });
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("\\begin{enumerate}[start=5]\n\\item five");
    expect(exported).not.toContain("\\setcounter{enumi}");
    expect(exported).not.toContain("[resume]");
  });

  it("loads enumitem only when a list continues or starts away from 1", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "orderedList",
          content: [
            {
              type: "listItem",
              content: [{ type: "paragraph", content: [{ type: "text", text: "one" }] }],
            },
          ],
        },
      ],
    };
    expect(documentToLatex(document, settings)).not.toContain("\\usepackage{enumitem}");
    const started: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "orderedList",
          attrs: { start: 5 },
          content: [
            {
              type: "listItem",
              content: [{ type: "paragraph", content: [{ type: "text", text: "five" }] }],
            },
          ],
        },
      ],
    };
    const exported = documentToLatex(started, settings);
    expect(exported).toContain("\\usepackage{enumitem}");
    expect(exported).toContain("\\begin{enumerate}[start=5]");
  });

  it("imports hand-authored mixed nested lists without flattening them", () => {
    const latex = [
      "\\begin{document}",
      "\\begin{itemize}",
      "\\item outer bullet",
      "",
      "\\begin{enumerate}",
      "\\item inner number one",
      "\\item inner number two",
      "\\end{enumerate}",
      "",
      "\\end{itemize}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS).document;
    const list = parsed.content[0];
    expect(list?.type).toBe("bulletList");
    expect(list?.content).toHaveLength(1);
    expect(list?.content?.[0]?.content?.[0]?.content?.[0]?.text).toBe("outer bullet");
    const nested = list?.content?.[0]?.content?.[1];
    expect(nested?.type).toBe("orderedList");
    expect(nested?.content?.map((item) => item.content?.[0]?.content?.[0]?.text)).toEqual([
      "inner number one",
      "inner number two",
    ]);
    expect(documentToLatex(parsed, settings)).toContain(
      "\\begin{itemize}\n\\item outer bullet\n\\begin{enumerate}\n\\item inner number one\n\\item inner number two\n\\end{enumerate}\n\\end{itemize}",
    );
  });

  it("accepts four levels of nested lists and refuses a fifth", () => {
    const levels = (count: number) => {
      const lines: string[] = [];
      for (let level = 1; level <= count; level += 1) {
        lines.push("\\begin{itemize}", `\\item L${level}`);
      }
      for (let level = count; level >= 1; level -= 1) lines.push("\\end{itemize}");
      return lines.join("\n");
    };
    const fourLevels = `\\begin{document}\n${levels(4)}\n\\end{document}`;
    const parsed = latexToDocument(fourLevels, DEFAULT_SETTINGS).document;
    expect(parsed.content[0]?.type).toBe("bulletList");
    expect(documentToLatex(parsed, DEFAULT_SETTINGS)).toContain(levels(4));

    const fiveLevels =
      "\\begin{document}\n\\begin{itemize}\\item L1\\begin{itemize}\\item L2\\begin{itemize}\\item L3\\begin{itemize}\\item L4\\begin{itemize}\\item L5\\end{itemize}\\end{itemize}\\end{itemize}\\end{itemize}\\end{itemize}\n\\end{document}";
    expect(() => latexToDocument(fiveLevels, DEFAULT_SETTINGS)).toThrow(
      "Invalid LaTeX: lists can be nested at most four levels.",
    );
  });

  it("keeps paragraph and heading alignment in LaTeX", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { textAlign: "center" },
          content: [{ type: "text", text: "test" }],
        },
        {
          type: "paragraph",
          attrs: { textAlign: "right" },
          content: [{ type: "text", text: "Right words" }],
        },
        {
          type: "paragraph",
          attrs: { textAlign: "left" },
          content: [{ type: "text", text: "Left words" }],
        },
        {
          type: "paragraph",
          attrs: { textAlign: "justify" },
          content: [{ type: "text", text: "Justified words" }],
        },
        {
          type: "paragraph",
          attrs: { textAlign: "center" },
          content: [
            { type: "mathInline", attrs: { latex: "a^{2}+b^{2}=c^{2}" } },
          ],
        },
        {
          type: "heading",
          attrs: { level: 2, textAlign: "center" },
          content: [{ type: "text", text: "Centered heading" }],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("{\\centering\ntest\n\\par}");
    expect(latex).toContain("{\\raggedleft\nRight words\n\\par}");
    expect(latex).toContain("{\\raggedright\nLeft words\n\\par}");
    expect(latex).toContain("Justified words");
    expect(latex).toContain("{\\centering\n\\(a^{2}+b^{2}=c^{2}\\)\n\\par}");
    expect(latex).toContain("{\\centering\n\\subsection{Centered heading}\n\\par}");
    expect(latex.split("{\\centering").length - 1).toBe(3);

    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    const [centered, right, left, justified, equation, centeredHeading] =
      parsed.document.content;
    expect(centered?.attrs?.textAlign).toBe("center");
    expect(centered?.content?.[0]?.text).toBe("test");
    expect(right?.attrs?.textAlign).toBe("right");
    expect(left?.attrs?.textAlign).toBe("left");
    expect(justified?.attrs?.textAlign).toBeUndefined();
    expect(equation?.attrs?.textAlign).toBe("center");
    expect(equation?.content?.[0]?.type).toBe("mathInline");
    expect(centeredHeading?.type).toBe("heading");
    expect(centeredHeading?.attrs?.textAlign).toBe("center");
    expect(centeredHeading?.attrs?.level).toBe(2);
  });

  it("imports display math inside an aligned wrapper as an aligned math block", () => {
    const source = [
      "\\begin{document}",
      "\\begin{center}",
      "\\begin{equation}",
      "E=mc^2",
      "\\end{equation}",
      "\\end{center}",
      "",
      "\\begin{flushleft}",
      "\\[",
      "F=ma",
      "\\]",
      "\\end{flushleft}",
      "",
      "\\begin{flushright}",
      "$$",
      "G=mg",
      "$$",
      "\\end{flushright}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    expect(parsed.content.map((node) => node.type)).toEqual([
      "mathBlock",
      "mathBlock",
      "mathBlock",
    ]);
    expect(parsed.content[0]?.attrs).toMatchObject({
      latex: "E=mc^2",
      numbered: true,
      textAlign: "center",
    });
    expect(parsed.content[1]?.attrs).toMatchObject({
      latex: "F=ma",
      numbered: false,
      textAlign: "left",
    });
    expect(parsed.content[2]?.attrs).toMatchObject({
      latex: "G=mg",
      numbered: false,
      textAlign: "right",
    });
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain(
      "{\\centering\n\\begin{equation}\nE=mc^2\n\\end{equation}\n\\par}",
    );
    expect(exported).toContain("\\begin{flalign*}\nF=ma &&\n\\end{flalign*}");
    expect(exported).toContain("\\begin{flalign*}\n&& G=mg\n\\end{flalign*}");
    expect(exported).not.toContain("\\raggedright");
    expect(exported).not.toContain("\\raggedleft");
    expect(exported).not.toContain("\\textbackslash{}");
  });

  it("aligns display math with flalign so the compiled PDF leaves the centre", () => {
    const equation = (attrs: NonNullable<DocumentNode["attrs"]>) =>
      documentToLatex(
        {
          type: "doc",
          content: [{ type: "mathBlock", attrs: { latex: "x=1", ...attrs } }],
        },
        settings,
      );

    const left = equation({ numbered: false, textAlign: "left" });
    expect(left).toContain("\\begin{flalign*}\nx=1 &&\n\\end{flalign*}");
    expect(left).not.toContain("\\raggedright");
    expect(left).not.toContain("\\begin{equation*}");

    const right = equation({ latex: "y=2", numbered: false, textAlign: "right" });
    expect(right).toContain("\\begin{flalign*}\n&& y=2\n\\end{flalign*}");
    expect(right).not.toContain("\\raggedleft");
    expect(right).not.toContain("\\begin{equation*}");

    const centered = equation({ latex: "z=3", numbered: false, textAlign: "center" });
    expect(centered).toContain(
      "{\\centering\n\\begin{equation*}\nz=3\n\\end{equation*}\n\\par}",
    );
    expect(centered).not.toContain("flalign");

    const unset = equation({ latex: "w=4", numbered: false });
    expect(unset).toContain("\\begin{equation*}\nw=4\n\\end{equation*}");
    expect(unset).not.toContain("flalign");
    expect(unset).not.toContain("{\\centering");

    const numberedLeft = equation({
      numbered: true,
      label: "eq:left",
      textAlign: "left",
    });
    expect(numberedLeft).toContain(
      "\\begin{flalign}\nx=1 &&\n\\label{eq:left}\n\\end{flalign}",
    );
    expect(numberedLeft).not.toContain("\\begin{equation}");

    const numberedRight = equation({
      latex: "y=2",
      numbered: true,
      label: "eq:right",
      textAlign: "right",
    });
    expect(numberedRight).toContain(
      "\\begin{flalign}\n&& y=2\n\\label{eq:right}\n\\end{flalign}",
    );

    const explicit = documentToLatex(
      {
        type: "doc",
        content: [
          {
            type: "mathBlock",
            attrs: {
              latex: "a &= b",
              environment: "align",
              numbered: false,
              textAlign: "left",
            },
          },
        ],
      },
      settings,
    );
    expect(explicit).toContain(
      "{\\raggedright\n\\begin{align}\na &= b\n\\end{align}\n\\par}",
    );
    expect(explicit).not.toContain("flalign");

    const emptyLeft = documentToLatex(
      {
        type: "doc",
        content: [
          { type: "mathBlock", attrs: { latex: "", numbered: false, textAlign: "left" } },
        ],
      },
      settings,
    );
    expect(emptyLeft).toContain("\\begin{flalign*}\\end{flalign*}");
    expect(emptyLeft).not.toContain("\\raggedright");
  });

  it("parses $...$ source as editable inline math and keeps it on export", () => {
    const source = [
      "\\begin{document}",
      "Inline $E=mc^2$ tail",
      "",
      "\\begin{equation*}",
      "a^2+b^2=c^2",
      "\\end{equation*}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const paragraph = parsed.content[0];
    expect(paragraph?.content?.map((node) => node.type)).toEqual([
      "text",
      "mathInline",
      "text",
    ]);
    expect(paragraph?.content?.[0]?.text).toBe("Inline ");
    expect(paragraph?.content?.[1]?.attrs?.latex).toBe("E=mc^2");
    expect(paragraph?.content?.[2]?.text).toBe(" tail");
    expect(parsed.content[1]?.type).toBe("mathBlock");
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("Inline \\(E=mc^2\\) tail");
    expect(exported).toContain("\\begin{equation*}\na^2+b^2=c^2\n\\end{equation*}");
  });

  it("normalises a blank line inside a display equation so the export still compiles", () => {
    const source = [
      "\\begin{document}",
      "",
      "\\begin{equation}",
      "a",
      "",
      "b",
      "\\end{equation}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    expect(parsed.content).toHaveLength(1);
    expect(parsed.content[0]?.type).toBe("mathBlock");
    expect(parsed.content[0]?.attrs).toEqual({ latex: "a\nb", numbered: true });
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("\\begin{equation}\na\nb\n\\end{equation}");
    expect(exported).not.toMatch(/\\begin\{equation\}\n[\s\S]*\n[ \t]*\n[\s\S]*\\end\{equation\}/);
  });

  it("exports an empty display equation without a blank line", () => {
    const source = [
      "\\begin{document}",
      "Before $$ $$ after.",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    expect(parsed.content.map((node) => node.type)).toEqual([
      "paragraph",
      "mathBlock",
      "paragraph",
    ]);
    expect(parsed.content[1]?.attrs?.latex).toBe("");
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("\\begin{equation*}\\end{equation*}");
    expect(exported).not.toMatch(/\\begin\{equation\*\}\n[ \t]*\n\\end\{equation\*\}/);
  });

  it("imports numbered equation environments as editable display math and keeps them numbered", () => {
    const source = [
      "\\begin{document}",
      "",
      "\\begin{equation}",
      "a^2+b^2=c^2",
      "\\end{equation}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    expect(parsed.content).toHaveLength(1);
    expect(parsed.content[0]?.type).toBe("mathBlock");
    expect(parsed.content[0]?.attrs).toEqual({ latex: "a^2+b^2=c^2", numbered: true });
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("\\begin{equation}\na^2+b^2=c^2\n\\end{equation}");
    expect(exported).not.toContain("\\textbackslash{}begin");
  });

  it("emits numbered equations with a label and references them with \\eqref", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        { type: "mathBlock", attrs: { latex: "E = mc^2", numbered: true, label: "eq:energy" } },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "See " },
            { type: "crossReference", attrs: { label: "eq:energy", command: "eqref" } },
            { type: "text", text: "." },
          ],
        },
      ],
    };
    expect(documentEquationLabels(document)).toEqual(["eq:energy"]);
    expect(documentLabels(document)).toContain("eq:energy");
    const latex = documentToLatex(document, settings);
    expect(latex).toContain(
      "\\begin{equation}\nE = mc^2\n\\label{eq:energy}\n\\end{equation}",
    );
    expect(latex).toContain("See \\eqref{eq:energy}.");
    expect(latex).not.toContain("\\begin{equation*}");
    expect(latex).not.toContain("\\ref{eq:energy}");
    // PAR-35 assertion: the \eqref names a label the document really defines.
    expect(documentLabels(document)).toContain("eq:energy");
    expect(latexToDocument(latex, settings).document).toEqual(document);
  });

  it("keeps equation labels and \\eqref through a source round trip", () => {
    const source = [
      "\\begin{document}",
      "",
      "\\begin{equation}",
      "E = mc^2",
      "\\label{eq:energy}",
      "\\end{equation}",
      "",
      "See \\eqref{eq:energy} and \\ref{eq:energy}.",
      "",
      "\\begin{equation*}",
      "F = ma",
      "\\end{equation*}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    expect(parsed.content[0]).toEqual({
      type: "mathBlock",
      attrs: { latex: "E = mc^2", numbered: true, label: "eq:energy" },
    });
    expect(parsed.content[1]?.content?.[1]).toEqual({
      type: "crossReference",
      attrs: { label: "eq:energy", command: "eqref" },
    });
    expect(parsed.content[1]?.content?.[3]).toEqual({
      type: "crossReference",
      attrs: { label: "eq:energy" },
    });
    expect(parsed.content[2]?.attrs).toEqual({ latex: "F = ma", numbered: false });
    expect(documentEquationLabels(parsed)).toEqual(["eq:energy"]);
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain(
      "\\begin{equation}\nE = mc^2\n\\label{eq:energy}\n\\end{equation}",
    );
    expect(exported).toContain("See \\eqref{eq:energy} and \\ref{eq:energy}.");
    expect(exported).toContain("\\begin{equation*}\nF = ma\n\\end{equation*}");
    expect(exported.match(/\\label\{eq:energy\}/g)).toHaveLength(1);
    expect(latexToDocument(exported, settings).document).toEqual(parsed);
  });

  it("reads a labelled equation typed into the dialog without leaving the label in the body", () => {
    expect(
      displayMathSourceAttributes(
        "\\begin{equation}\nE = mc^2\n\\label{eq:energy}\n\\end{equation}",
      ),
    ).toEqual({
      latex: "E = mc^2",
      environment: "",
      numbered: true,
      label: "eq:energy",
    });
  });

  it("stores a complete environment typed into the equation dialog without nesting it", () => {
    const attributes = displayMathSourceAttributes(
      "\\begin{align}\na &= b \\\\\nc &= d\n\\end{align}",
    );
    expect(attributes).toEqual({
      latex: "a &= b \\\\\nc &= d",
      environment: "align",
      numbered: false,
    });
    const exported = documentToLatex(
      {
        type: "doc",
        content: [{ type: "mathBlock", attrs: attributes ?? {} }],
      },
      settings,
    );
    expect(exported).toContain("\\begin{align}\na &= b \\\\\nc &= d\n\\end{align}");
    expect(exported).not.toContain("\\begin{equation*}\n\\begin{align}");
  });

  it("stores a complete alignat environment with its column count without nesting it", () => {
    for (const environment of ["alignat", "alignat*"]) {
      const attributes = displayMathSourceAttributes(
        `\\begin{${environment}}{2}\nx &= 1 & y &= 2\n\\end{${environment}}`,
      );
      expect(attributes).toEqual({
        latex: "{2}\nx &= 1 & y &= 2",
        environment,
        numbered: false,
      });
      const exported = documentToLatex(
        {
          type: "doc",
          content: [{ type: "mathBlock", attrs: attributes ?? {} }],
        },
        settings,
      );
      expect(exported).toContain(
        `\\begin{${environment}}{2}\nx &= 1 & y &= 2\n\\end{${environment}}`,
      );
      expect(exported).not.toContain("\\begin{equation*}\n\\begin{alignat");
    }
  });

  it("stores a complete numbered equation typed into the dialog as numbered display math", () => {
    expect(displayMathSourceAttributes("\\begin{equation}\na = b\n\\end{equation}")).toEqual({
      latex: "a = b",
      environment: "",
      numbered: true,
    });
    expect(displayMathSourceAttributes("a = b")).toBeNull();
  });

  it("imports a hand-written align environment as display math and keeps it on export", () => {
    const source = [
      "\\begin{document}",
      "",
      "\\begin{align}",
      "ZXALIGN a &= b + c \\\\",
      "d &= e",
      "\\end{align}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    expect(parsed.content).toHaveLength(1);
    expect(parsed.content[0]?.type).toBe("mathBlock");
    expect(parsed.content[0]?.attrs?.latex).toBe("ZXALIGN a &= b + c \\\\\nd &= e");
    expect(parsed.content[0]?.attrs?.environment).toBe("align");
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("\\begin{align}\nZXALIGN a &= b + c \\\\\nd &= e\n\\end{align}");
    expect(exported).not.toContain("\\textbackslash{}begin");
  });

  it("imports display math inside a quote and a list item as block math", () => {
    const source = [
      "\\begin{document}",
      "",
      "\\begin{quote}",
      "\\begin{equation*}",
      "q=1",
      "\\end{equation*}",
      "\\end{quote}",
      "",
      "\\begin{itemize}",
      "\\item Before",
      "\\begin{equation*}",
      "L=1",
      "\\end{equation*}",
      "\\end{itemize}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    expect(parsed.content[0]?.type).toBe("blockquote");
    expect(parsed.content[0]?.content?.map((node) => node.type)).toEqual(["mathBlock"]);
    expect(parsed.content[0]?.content?.[0]?.attrs).toEqual({ latex: "q=1", numbered: false });
    const item = parsed.content[1]?.content?.[0];
    expect(item?.content?.map((node) => node.type)).toEqual(["paragraph", "mathBlock"]);
    expect(item?.content?.[1]?.attrs).toEqual({ latex: "L=1", numbered: false });
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("\\begin{quote}\n\\begin{equation*}\nq=1\n\\end{equation*}\n\\end{quote}");
    expect(exported).toContain("\\item Before\n\\begin{equation*}\nL=1\n\\end{equation*}");
    expect(exported).not.toContain("\\textbackslash{}begin");
  });

  it("imports a hand-written align or gather inside a quote and a list item", () => {
    const source = [
      "\\begin{document}",
      "",
      "\\begin{quote}",
      "Quoted text",
      "",
      "\\begin{align}",
      "a &= b \\\\",
      "c &= d",
      "\\end{align}",
      "\\end{quote}",
      "",
      "\\begin{itemize}",
      "\\item Item text",
      "",
      "\\begin{gather}",
      "g=1 \\\\",
      "h=2",
      "\\end{gather}",
      "\\end{itemize}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    expect(parsed.content[0]?.type).toBe("blockquote");
    expect(parsed.content[0]?.content?.map((node) => node.type)).toEqual(["paragraph", "mathBlock"]);
    expect(parsed.content[0]?.content?.[1]?.attrs).toEqual({
      latex: "a &= b \\\\\nc &= d",
      environment: "align",
      numbered: false,
    });
    const item = parsed.content[1]?.content?.[0];
    expect(item?.content?.map((node) => node.type)).toEqual(["paragraph", "mathBlock"]);
    expect(item?.content?.[1]?.attrs).toEqual({
      latex: "g=1 \\\\\nh=2",
      environment: "gather",
      numbered: false,
    });
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("\\begin{align}\na &= b \\\\\nc &= d\n\\end{align}");
    expect(exported).toContain("\\begin{gather}\ng=1 \\\\\nh=2\n\\end{gather}");
    expect(exported).not.toContain("\\textbackslash{}begin");
  });

  it("imports a figure inside a quote and a list item as a block image", () => {
    const source = [
      "\\begin{document}",
      "",
      "\\begin{quote}",
      "Quoted text",
      "\\begin{figure}[htbp]",
      "\\includegraphics{assets/images/quote.png}",
      "\\caption{Quoted caption}",
      "\\end{figure}",
      "\\end{quote}",
      "",
      "\\begin{itemize}",
      "\\item Item text",
      "\\begin{figure}[htbp]",
      "\\includegraphics{assets/images/item.png}",
      "\\caption{Item caption}",
      "\\end{figure}",
      "\\end{itemize}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    expect(parsed.content[0]?.content?.map((node) => node.type)).toEqual(["paragraph", "image"]);
    expect(parsed.content[0]?.content?.[1]?.attrs?.src).toBe("assets/images/quote.png");
    expect(parsed.content[0]?.content?.[1]?.attrs?.caption).toBe("Quoted caption");
    const item = parsed.content[1]?.content?.[0];
    expect(item?.content?.map((node) => node.type)).toEqual(["paragraph", "image"]);
    expect(item?.content?.[1]?.attrs?.src).toBe("assets/images/item.png");
    expect(item?.content?.[1]?.attrs?.caption).toBe("Item caption");
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("\\caption{Quoted caption}");
    expect(exported).toContain("\\caption{Item caption}");
    expect(exported).not.toContain("\\textbackslash{}begin");
    expect(exported).not.toContain("\\textbackslash{}end");
  });

  it("imports a list inside a quote without reading it as paragraph text", () => {
    const source = [
      "\\begin{document}",
      "",
      "\\begin{quote}",
      "\\begin{itemize}",
      "\\item quoted one",
      "\\item quoted two",
      "\\end{itemize}",
      "\\end{quote}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    expect(parsed.content[0]?.type).toBe("blockquote");
    expect(parsed.content[0]?.content?.map((node) => node.type)).toEqual(["bulletList"]);
    expect(parsed.content[0]?.content?.[0]?.content).toHaveLength(2);
    expect(documentPlainText(parsed)).toContain("quoted one");
    expect(documentPlainText(parsed)).toContain("quoted two");
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain(
      "\\begin{quote}\n\\begin{itemize}\n\\item quoted one\n\\item quoted two\n\\end{itemize}\n\\end{quote}",
    );
    expect(exported).not.toContain("\\textbackslash{}begin");
    expect(exported).not.toContain("\\textbackslash{}item");
  });

  it("keeps text and a list together inside a quote through a round trip", () => {
    const source = [
      "\\begin{document}",
      "",
      "\\begin{quote}",
      "Quoted text",
      "\\begin{enumerate}",
      "\\item first",
      "\\item second",
      "\\end{enumerate}",
      "\\end{quote}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    expect(parsed.content[0]?.content?.map((node) => node.type)).toEqual([
      "paragraph",
      "orderedList",
    ]);
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain(
      "\\begin{quote}\nQuoted text\n\\begin{enumerate}\n\\item first\n\\item second\n\\end{enumerate}\n\\end{quote}",
    );
    expect(exported).not.toContain("\\textbackslash{}");
  });

  it("keeps two paragraphs inside a quote through a round trip", () => {
    const source = [
      "\\begin{document}",
      "",
      "\\begin{quote}",
      "First paragraph",
      "",
      "Second paragraph",
      "\\end{quote}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    expect(parsed.content[0]?.type).toBe("blockquote");
    expect(parsed.content[0]?.content?.map((node) => node.type)).toEqual([
      "paragraph",
      "paragraph",
    ]);
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain(
      "\\begin{quote}\nFirst paragraph\n\nSecond paragraph\n\\end{quote}",
    );
    const reloaded = latexToDocument(exported, DEFAULT_SETTINGS).document;
    expect(reloaded.content[0]?.content?.map((node) => node.type)).toEqual([
      "paragraph",
      "paragraph",
    ]);
  });

  it("imports bracket, dollar and single-line equation display math as math blocks", () => {
    const source = [
      "\\begin{document}",
      "",
      "\\[ ZXBRACKET E = mc^2 \\]",
      "",
      "$$ ZXDOLLAR E = mc^2 $$",
      "",
      "\\begin{equation}ZXONELINE E = mc^2\\end{equation}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    expect(parsed.content.map((node) => node.type)).toEqual([
      "mathBlock",
      "mathBlock",
      "mathBlock",
    ]);
    expect(parsed.content.map((node) => node.attrs?.latex)).toEqual([
      "ZXBRACKET E = mc^2",
      "ZXDOLLAR E = mc^2",
      "ZXONELINE E = mc^2",
    ]);
    expect(parsed.content.map((node) => node.attrs?.numbered)).toEqual([false, false, true]);
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("\\begin{equation*}\nZXBRACKET E = mc^2\n\\end{equation*}");
    expect(exported).toContain("\\begin{equation*}\nZXDOLLAR E = mc^2\n\\end{equation*}");
    expect(exported).toContain("\\begin{equation}\nZXONELINE E = mc^2\n\\end{equation}");
    expect(exported).not.toContain("\\textbackslash{}[");
    expect(exported).not.toContain("\\$\\$");
  });

  it("imports display math inside running paragraph text as a block", () => {
    const source = [
      "\\begin{document}",
      "",
      "Before $$ZXINLINE F=ma$$ after.",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    expect(parsed.content.map((node) => node.type)).toEqual([
      "paragraph",
      "mathBlock",
      "paragraph",
    ]);
    expect(parsed.content[1]?.attrs).toEqual({ latex: "ZXINLINE F=ma", numbered: false });
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("Before\n\n\\begin{equation*}\nZXINLINE F=ma\n\\end{equation*}\n\nafter.");
    expect(exported).not.toContain("\\$\\$");
  });

  it("keeps escaped dollar signs as literal text", () => {
    const source = "\\begin{document}\nCosts \\$5 and \\$10.\n\\end{document}";
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    expect(parsed.content[0]?.content?.map((node) => node.type)).toEqual(["text"]);
    expect(parsed.content[0]?.content?.[0]?.text).toBe("Costs $5 and $10.");
    expect(documentToLatex(parsed, settings)).toContain("Costs \\$5 and \\$10.");
  });

  it("imports a spanning \\multicolumn header instead of storing it as text", () => {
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
    const table = parsed.content[0];
    expect(table?.type).toBe("table");
    expect(table?.content?.[0]?.content).toHaveLength(1);
    expect(table?.content?.[0]?.content?.[0]?.attrs).toEqual({ align: "center", colspan: 2 });
    expect(
      table?.content?.[0]?.content?.[0]?.content?.[0]?.content?.[0]?.text,
    ).toBe("ZXMULTI HEADER");
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("\\multicolumn{2}{c}{ZXMULTI HEADER} \\\\");
    expect(exported).toContain("ZXMULTI A & B \\\\");
    expect(exported).not.toContain("textbackslash");
  });

  it("rejects a table row with more cells than the declared columns", () => {
    const source = [
      "\\begin{document}",
      "\\begin{table}[h]",
      "\\begin{tabular}{ll}",
      "XA1 & XB1 \\\\",
      "XC2 & XD2 & XE2 \\\\",
      "\\end{tabular}",
      "\\caption{Probe Extra Cell}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    expect(() => latexToDocument(source, DEFAULT_SETTINGS)).toThrow(
      "Invalid LaTeX: table row 2 has 3 cells but the column spec declares 2.",
    );
  });

  it("counts a spanning \\multicolumn against the declared columns", () => {
    const source = [
      "\\begin{document}",
      "\\begin{table}[h]",
      "\\begin{tabular}{ll}",
      "\\multicolumn{2}{c}{ZXSPAN} \\\\",
      "ZXA & ZXB \\\\",
      "\\end{tabular}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    expect(() => latexToDocument(source, DEFAULT_SETTINGS)).not.toThrow();
  });

  it("imports a hand-written \\multirow span instead of rejecting the table", () => {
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
    // A vertical merge is table structure the visual model holds now, so a
    // hand-written one is imported instead of reported as a loss.
    expect(unrepresentableLatexFeatures(source)).toEqual([]);
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const table = parsed.content[0];
    expect(table?.type).toBe("table");
    expect(table?.content).toHaveLength(2);
    expect(table?.content?.[0]?.content).toHaveLength(2);
    expect(table?.content?.[0]?.content?.[0]?.attrs).toEqual({ rowspan: 2 });
    // The empty cell below is the span's placeholder, not a cell of its own.
    const belowRow = table?.content?.[1];
    expect(belowRow?.content).toHaveLength(1);
    expect(belowRow?.content?.[0]?.content?.[0]?.content?.[0]?.text).toBe("ZXBOTTOM");
    const exported = documentToLatex(parsed, DEFAULT_SETTINGS);
    expect(exported).toContain("\\usepackage{multirow}");
    expect(exported).toContain("\\multirow{2}{*}{ZXMERGED} & ZXTOP \\\\");
    expect(exported).toContain(" & ZXBOTTOM \\\\");
    expect(latexToDocument(exported, DEFAULT_SETTINGS).document).toEqual(parsed);
  });

  it("keeps \\multicolumn and \\multirow on the same cell", () => {
    const source = [
      "\\begin{document}",
      "\\begin{table}[htbp]",
      "\\centering",
      "\\begin{tabular}{lll}",
      "\\hline",
      "\\multicolumn{2}{c}{\\multirow{2}{*}{ZXCOMBO}} & ZXRIGHT \\\\",
      " & & ZXBELOW \\\\",
      "ZXA & ZXB & ZXC \\\\",
      "\\hline",
      "\\end{tabular}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    expect(parsed.content[0]?.content?.[0]?.content?.[0]?.attrs).toEqual({
      align: "center",
      colspan: 2,
      rowspan: 2,
    });
    const exported = documentToLatex(parsed, DEFAULT_SETTINGS);
    expect(exported).toContain("\\multicolumn{2}{c}{\\multirow{2}{*}{ZXCOMBO}} & ZXRIGHT \\\\");
    // Both covered columns keep their place in the row below.
    expect(exported).toContain(" &  & ZXBELOW \\\\");
    expect(latexToDocument(exported, DEFAULT_SETTINGS).document).toEqual(parsed);
  });

  it("writes one span command per merged cell in the visual model", () => {
    const cell = (
      text: string,
      attrs?: Record<string, string | number>,
      header = false,
    ): DocumentNode => ({
      type: header ? "tableHeader" : "tableCell",
      ...(attrs ? { attrs } : {}),
      content: [{ type: "paragraph", content: [{ type: "text", text }] }],
    });
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [cell("VERTICAL", { rowspan: 2 }, true), cell("WIDE", { colspan: 2 }, true)],
            },
            {
              type: "tableRow",
              content: [cell("BOTH", { colspan: 2, rowspan: 2 })],
            },
            {
              type: "tableRow",
              content: [cell("TAIL")],
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, { ...DEFAULT_SETTINGS, title: "" });
    const spans = (command: string) => latex.match(new RegExp(command, "g")) ?? [];
    expect(spans("\\\\multirow")).toHaveLength(2);
    expect(spans("\\\\multicolumn")).toHaveLength(2);
    expect(latex).toContain("\\multicolumn{2}{l}{\\multirow{2}{*}{BOTH}}");
    expect(latexToDocument(latex, DEFAULT_SETTINGS).document).toEqual(document);
  });

  it("keeps the text printed under a \\multirow instead of swallowing it", () => {
    const source = [
      "\\begin{document}",
      "\\begin{table}[htbp]",
      "\\centering",
      "\\begin{tabular}{ll}",
      "\\hline",
      "\\multirow{2}{*}{ZXTOP} & ZXA \\\\",
      "ZXUNDER & ZXB \\\\",
      "\\hline",
      "\\end{tabular}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const head = parsed.content[0]?.content?.[0]?.content?.[0];
    // The cell below prints in its own row, so the merge stops above it and
    // its text is not folded into the span.
    expect(head?.attrs).toBeUndefined();
    expect(parsed.content[0]?.content?.[1]?.content?.[0]?.content?.[0]?.content?.[0]?.text).toBe(
      "ZXUNDER",
    );
    const exported = documentToLatex(parsed, DEFAULT_SETTINGS);
    expect(exported).toContain("ZXTOP & ZXA \\\\\nZXUNDER & ZXB \\\\");
    expect(exported).not.toContain("\\multirow");
    expect(exported).not.toContain("\\usepackage{multirow}");
  });

  it("keeps the committed PAR-16 merged-cells fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-16");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    expect(latexToDocument(tex, saved.settings).document).toEqual(saved.document);
    // Both idioms this row names are in the fixture, one merged cell each.
    expect(tex.match(/\\multirow\{2\}\{\*\}/g)).toHaveLength(1);
    expect(tex.match(/\\multicolumn\{2\}/g)).toHaveLength(1);
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
  });

  it("keeps the header row when importing table LaTeX", () => {
    const cells = [
      ["H1", "H2", "H3", "H4"],
      ["a1", "a2", "a3", "a4"],
      ["b1", "b2", "b3", "b4"],
      ["c1", "c2", "c3", "c4"],
    ];
    const source = [
      "\\begin{document}",
      "\\begin{table}[htbp]",
      "\\centering",
      "\\begin{tabular}{llll}",
      "\\hline",
      ...cells.map((row) => `${row.join(" & ")} \\\\`),
      "\\hline",
      "\\end{tabular}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const table = parsed.content[0];
    expect(table?.type).toBe("table");
    expect(table?.content).toHaveLength(4);
    expect(table?.content?.[0]?.content?.map((cell) => cell.type)).toEqual([
      "tableHeader",
      "tableHeader",
      "tableHeader",
      "tableHeader",
    ]);
    expect(
      table?.content?.[0]?.content?.map(
        (cell) => cell.content?.[0]?.content?.[0]?.text,
      ),
    ).toEqual(["H1", "H2", "H3", "H4"]);
    const exported = documentToLatex(parsed, settings);
    for (const row of cells) {
      expect(exported).toContain(`${row.join(" & ")} \\\\`);
    }
  });

  it("writes a table with column widths as tabularx X ratio columns", () => {
    const cell = (text: string) => ({
      type: "tableCell",
      content: [{ type: "paragraph", content: [{ type: "text", text }] }],
    });
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "table",
          attrs: { columnWidths: [40, 60] },
          content: [
            { type: "tableRow", content: [cell("LEFTA"), cell("RIGHTB")] },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latex).toContain("\\usepackage{tabularx}");
    const spec = latex.match(/\\begin\{tabularx\}\{\\textwidth\}\{(.+)\}/)?.[1] ?? "";
    // Each column is one X whose \hsize is its share of half the text width:
    // 0.4 * 2 = 0.8 and 0.6 * 2 = 1.2.
    expect(spec).toBe(
      ">{\\hsize=0.8\\hsize\\raggedright\\arraybackslash}X>{\\hsize=1.2\\hsize\\raggedright\\arraybackslash}X",
    );
    // The assertion: exactly one spec per column.
    expect(columnSpecCount(spec)).toBe(2);
    expect(latex).toContain("\\end{tabularx}");
    expect(latex).not.toContain("\\begin{tabular}{");
  });

  it("round-trips tabularx column widths and alignment", () => {
    const source = [
      "\\begin{document}",
      "\\begin{table}[htbp]",
      "\\centering",
      "\\begin{tabularx}{\\textwidth}{>{\\hsize=0.8\\hsize\\raggedright\\arraybackslash}X>{\\hsize=1.2\\hsize\\centering\\arraybackslash}X}",
      "\\hline",
      "LEFTA & RIGHTB \\\\",
      "\\hline",
      "\\end{tabularx}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const table = parsed.content[0];
    expect(table?.attrs?.columnWidths).toEqual([40, 60]);
    expect(table?.content?.[0]?.content?.[1]?.attrs).toEqual({ align: "center" });
    const exported = documentToLatex(parsed, DEFAULT_SETTINGS);
    expect(exported).toContain(
      "\\begin{tabularx}{\\textwidth}{>{\\hsize=0.8\\hsize\\raggedright\\arraybackslash}X>{\\hsize=1.2\\hsize\\centering\\arraybackslash}X}",
    );
    expect(latexToDocument(exported, DEFAULT_SETTINGS).document).toEqual(parsed);
  });

  it("reads a plain tabularx X spec as equal column widths", () => {
    const source = [
      "\\begin{document}",
      "\\begin{table}[htbp]",
      // LaTeX allows the column spec on the line after the target width.
      "\\begin{tabularx}{\\textwidth}",
      "{XX}",
      "LEFTA & RIGHTB \\\\",
      "\\end{tabularx}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    expect(latexToDocument(source, DEFAULT_SETTINGS).document.content[0]?.attrs?.columnWidths).toEqual([
      50, 50,
    ]);
  });

  it("writes a repeat-header table as a longtable with head markers and round-trips the flag", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        tableWithRows({ repeatHeader: true }, [
          ["Name", "Value"],
          ["alpha", "1"],
          ["beta", "2"],
        ]),
      ],
    };
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latex).toContain("\\usepackage{longtable}");
    expect(latex).toContain("\\begin{longtable}{ll}");
    expect(latex).not.toContain("\\begin{table}");
    expect(latex).not.toContain("\\begin{tabular");
    expect(latex).not.toContain("\\usepackage{tabularx}");
    expect(latex.match(/\\endfirsthead/g)).toHaveLength(1);
    expect(latex.match(/\\endhead/g)).toHaveLength(1);
    expect(latex.match(/\\endfoot/g)).toHaveLength(1);
    // The header row is written once for the first page and once for the
    // continuation pages, so longtable prints it after a page break.
    expect(latex.match(/Name & Value \\\\/g)).toHaveLength(2);
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(parsed.settings.preamble).toBe("");
  });

  it("keeps a table without the repeat-header flag byte-identical and as tabularx", () => {
    const table = (attrs?: Record<string, JSONValue>): SentenceDocument => ({
      type: "doc",
      content: [
        {
          type: "table",
          ...(attrs ? { attrs } : {}),
          content: [
            {
              type: "tableRow",
              content: [
                tableCellText("tableHeader", "Name"),
                tableCellText("tableHeader", "Value"),
              ],
            },
            {
              type: "tableRow",
              content: [
                tableCellText("tableCell", "alpha"),
                tableCellText("tableCell", "1"),
              ],
            },
          ],
        },
      ],
    });
    const baseline = documentToLatex(table({ columnWidths: [40, 60] }), DEFAULT_SETTINGS);
    const explicitOff = documentToLatex(
      table({ columnWidths: [40, 60], repeatHeader: false }),
      DEFAULT_SETTINGS,
    );
    expect(explicitOff).toBe(baseline);
    expect(baseline).toContain("\\begin{tabularx}{\\textwidth}");
    expect(baseline).not.toContain("longtable");
    expect(baseline).not.toContain("\\usepackage{array}");
    const withoutFlag = documentToLatex(table(), DEFAULT_SETTINGS);
    expect(withoutFlag).toContain("\\begin{tabular}{ll}");
    expect(withoutFlag).not.toContain("longtable");
    expect(latexToDocument(baseline, DEFAULT_SETTINGS).document.content[0]?.attrs?.repeatHeader).toBeUndefined();
  });

  it("round-trips a repeat-header longtable with caption, label and column widths", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        tableWithRows(
          {
            repeatHeader: true,
            caption: "Results",
            label: "tab:results",
            columnWidths: [30, 70],
          },
          [
            ["Name", "Value"],
            ["alpha", "1"],
          ],
        ),
      ],
    };
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latex).toContain("\\usepackage{array}");
    expect(latex).toContain("\\usepackage{longtable}");
    expect(latex).toContain("\\caption{Results} \\label{tab:results} \\\\");
    expect(latex).toContain("p{\\dimexpr 0.3\\linewidth-2\\tabcolsep\\relax}");
    expect(latex).toContain("p{\\dimexpr 0.7\\linewidth-2\\tabcolsep\\relax}");
    expect(latex).toContain("\\begin{longtable}{");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(parsed.document.content[0]?.attrs?.repeatHeader).toBe(true);
    expect(parsed.settings.preamble).toBe("");
  });

  it("round-trips a repeat-header longtable with a bottom caption and no header row", () => {
    const captionAbove = tableWithRows(
      { repeatHeader: true, caption: "Bottom caption" },
      [
        ["Name", "Value"],
        ["alpha", "1"],
      ],
    );
    const captionLatex = documentToLatex(
      { type: "doc", content: [captionAbove] },
      { ...DEFAULT_SETTINGS, tableCaptionPosition: "bottom" },
    );
    const caption = captionLatex.indexOf("\\caption{Bottom caption}");
    expect(captionLatex.indexOf("\\endfoot")).toBeLessThan(caption);
    expect(caption).toBeLessThan(captionLatex.indexOf("\\endlastfoot"));
    expect(
      latexToDocument(captionLatex, {
        ...DEFAULT_SETTINGS,
        tableCaptionPosition: "bottom",
      }).document,
    ).toEqual({ type: "doc", content: [captionAbove] });

    const headerless: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "table",
          attrs: { repeatHeader: true },
          content: [
            {
              type: "tableRow",
              content: [tableCellText("tableCell", "alpha"), tableCellText("tableCell", "1")],
            },
          ],
        },
      ],
    };
    const headerlessLatex = documentToLatex(headerless, DEFAULT_SETTINGS);
    expect(headerlessLatex).toContain("% Sentence table header: none");
    expect(latexToDocument(headerlessLatex, DEFAULT_SETTINGS).document).toEqual(headerless);
  });

  it("keeps the committed PAR-52 repeat-header fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-52");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    expect(latexToDocument(tex, saved.settings).document).toEqual(saved.document);
    expect(tex).toContain("\\usepackage{longtable}");
    expect(tex).toContain("\\begin{longtable}{ll}");
    expect(tex).toContain("\\endfirsthead");
    expect(tex).toContain("\\endhead");
    expect(tex).toContain("\\endfoot");
    expect(tex).not.toContain("tabularx");
    expect(saved.document.content?.[0]?.attrs?.repeatHeader).toBe(true);
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
  });

  it("keeps empty rows in a one-column table through a source round trip", () => {
    const source = [
      "\\begin{document}",
      "\\begin{table}[htbp]",
      "\\centering",
      "\\begin{tabular}{l}",
      "\\hline",
      "Head \\\\",
      " \\\\",
      " \\\\",
      "\\hline",
      "\\end{tabular}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const table = parsed.content[0];
    expect(table?.type).toBe("table");
    expect(table?.content).toHaveLength(3);
    expect(table?.content?.[0]?.content?.[0]?.type).toBe("tableHeader");
    for (const row of table?.content ?? []) {
      expect(row.content).toHaveLength(1);
    }
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("Head \\\\\n \\\\\n \\\\");
  });

  it("imports a single empty cell as a 1x1 table instead of body text", () => {
    const source = [
      "\\begin{document}",
      "\\begin{table}[htbp]",
      "\\centering",
      "\\begin{tabular}{l}",
      "\\hline",
      " \\\\",
      "\\hline",
      "\\end{tabular}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const table = parsed.content[0];
    expect(table?.type).toBe("table");
    expect(table?.content).toHaveLength(1);
    expect(table?.content?.[0]?.content).toHaveLength(1);
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("\\begin{tabular}{l}\n\\hline\n \\\\\n\\hline");
    expect(exported).not.toContain("textbackslash");
  });

  it("keeps a hand-written table label so its \\ref still resolves", () => {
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
      "",
      "See Table~\\ref{tab:zxtable}.",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const table = parsed.content[0];
    expect(table?.type).toBe("table");
    expect(table?.attrs).toEqual({ caption: "ZXCAPTION", label: "tab:zxtable" });
    expect(table?.content).toHaveLength(2);
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("\\caption{ZXCAPTION}\n\\label{tab:zxtable}");
    expect(exported).toContain("ZXTABLELABEL & 7 \\\\");
    expect(exported).toContain("\\ref{tab:zxtable}");
    expect(exported).not.toContain("textbackslash");
  });

  it("imports rows that end with row-spacing arguments like \\\\[4pt]", () => {
    const source = [
      "\\begin{document}",
      "\\begin{table}[htbp]",
      "\\centering",
      "\\begin{tabular}{ll}",
      "\\hline",
      "Name & Value \\\\[4pt]",
      "ZXSPACED & 77 \\\\[4pt]",
      "\\hline",
      "\\end{tabular}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const table = parsed.content[0];
    expect(table?.type).toBe("table");
    expect(table?.content).toHaveLength(2);
    expect(
      table?.content?.map((row) =>
        row.content?.map((cell) => cell.content?.[0]?.content?.[0]?.text),
      ),
    ).toEqual([
      ["Name", "Value"],
      ["ZXSPACED", "77"],
    ]);
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("Name & Value \\\\\n");
    expect(exported).toContain("ZXSPACED & 77 \\\\\n");
    expect(exported).not.toContain("textbackslash");
  });

  it("keeps the closing \\hline out of a last row with no row break", () => {
    const source = [
      "\\begin{document}",
      "\\begin{table}[htbp]",
      "\\centering",
      "\\begin{tabular}{ll}",
      "\\hline",
      "Name & Value \\\\",
      "ZXLASTROW & 99",
      "\\hline",
      "\\end{tabular}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const table = parsed.content[0];
    expect(table?.type).toBe("table");
    expect(table?.content).toHaveLength(2);
    expect(
      table?.content?.map((row) =>
        row.content?.map((cell) => cell.content?.[0]?.content?.[0]?.text),
      ),
    ).toEqual([
      ["Name", "Value"],
      ["ZXLASTROW", "99"],
    ]);
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("ZXLASTROW & 99 \\\\\n");
    expect(exported).not.toContain("textbackslash");
  });

  it("keeps a Shift+Enter line break inside a table cell", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableHeader",
                  content: [
                    {
                      type: "paragraph",
                      content: [
                        { type: "text", text: "one" },
                        { type: "hardBreak" },
                        { type: "text", text: "two" },
                      ],
                    },
                  ],
                },
                { type: "tableHeader", content: [{ type: "paragraph" }] },
              ],
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    // A bare \\ here would end the tabular row instead of breaking the line.
    expect(latex).toContain("\\shortstack[l]{one\\\\two} &  \\\\");
    const parsed = latexToDocument(latex, settings).document;
    const table = parsed.content[0];
    expect(table?.content).toHaveLength(1);
    expect(table?.content?.[0]?.content).toHaveLength(2);
    expect(
      table?.content?.[0]?.content?.[0]?.content?.[0]?.content?.map((node) => node.type),
    ).toEqual(["text", "hardBreak", "text"]);
    expect(documentToLatex(parsed, settings)).toContain("\\shortstack[l]{one\\\\two}");
  });

  it("emits booktabs rules for a table whose model asks for them", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        tableWithRows(
          { borders: "booktabs" },
          [
            ["Name", "Value"],
            ["alpha", "1"],
          ],
        ),
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain(
      "\\begin{tabular}{ll}\n\\toprule\nName & Value \\\\\n\\midrule\nalpha & 1 \\\\\n\\bottomrule\n\\end{tabular}",
    );
    // Booktabs replaces the plain \hline pair instead of adding to it.
    expect(latex).not.toContain("\\hline");
  });

  it("shades only the header row, with a named colour token", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        tableWithRows(
          { headerShade: true },
          [
            ["Name", "Value"],
            ["alpha", "1"],
          ],
        ),
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("\\usepackage[table]{xcolor}");
    expect(latex).toContain("\\definecolor{sentenceTableHeader}{gray}{0.90}");
    const body = latex.slice(latex.indexOf("\\begin{document}"));
    expect(body.match(/\\rowcolor\{sentenceTableHeader\}/g)).toHaveLength(1);
    expect(body).toContain("\\rowcolor{sentenceTableHeader} Name & Value \\\\\n");
    expect(body).toContain("alpha & 1 \\\\");
    expect(body).not.toMatch(/#[0-9a-fA-F]{6}/);
  });

  it("round-trips table borders and header shading through the source", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        tableWithRows(
          { borders: "booktabs", headerShade: true },
          [
            ["Name", "Value"],
            ["alpha", "1"],
          ],
        ),
        tableWithRows(
          { borders: "none" },
          [
            ["Key", "Count"],
            ["beta", "2"],
          ],
        ),
      ],
    };
    const latex = documentToLatex(document, settings);
    const roundTripped = latexToDocument(latex, settings);
    expect(roundTripped.document).toEqual(document);
    // The shade token and its package are generated preamble, not project
    // preamble: they must not accumulate on the next regeneration.
    expect(roundTripped.settings.preamble).toBe("");
  });

  it("keeps a project's own colour definitions beside the shade token", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        tableWithRows(
          { headerShade: true },
          [
            ["Name", "Value"],
            ["alpha", "1"],
          ],
        ),
      ],
    };
    const latex = documentToLatex(document, {
      ...settings,
      preamble: "\\definecolor{brand}{HTML}{123456}",
    });
    expect(latex).toContain("\\definecolor{brand}{HTML}{123456}");
    const roundTripped = latexToDocument(latex, settings);
    expect(roundTripped.settings.preamble).toContain("\\definecolor{brand}{HTML}{123456}");
  });

  it("imports hand-written booktabs rules and a shaded header row", () => {
    const source = [
      "\\begin{document}",
      "\\begin{table}[htbp]",
      "\\centering",
      "\\begin{tabular}{ll}",
      "\\toprule",
      "\\rowcolor{sentenceTableHeader} H1 & H2 \\\\",
      "\\midrule",
      "A & 1 \\\\",
      "\\bottomrule",
      "\\end{tabular}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const table = parsed.content[0];
    expect(table?.attrs).toEqual({ borders: "booktabs", headerShade: true });
    expect(table?.content?.[0]?.content?.map((cell) => cell.type)).toEqual([
      "tableHeader",
      "tableHeader",
    ]);
    const exported = documentToLatex(parsed, DEFAULT_SETTINGS);
    expect(exported).toContain(
      "\\toprule\n\\rowcolor{sentenceTableHeader} H1 & H2 \\\\\n\\midrule\nA & 1 \\\\\n\\bottomrule",
    );
    expect(exported).not.toContain("textbackslash");
  });

  it("keeps an unruled table unruled through a source round trip", () => {
    const source = [
      "\\begin{document}",
      "\\begin{table}[htbp]",
      "\\centering",
      "\\begin{tabular}{ll}",
      "A & B \\\\",
      "C & D \\\\",
      "\\end{tabular}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const table = parsed.content[0];
    expect(table?.attrs).toEqual({ borders: "none" });
    const exported = documentToLatex(parsed, DEFAULT_SETTINGS);
    expect(exported).toContain("\\begin{tabular}{ll}\nA & B \\\\\nC & D \\\\\n\\end{tabular}");
    expect(exported).not.toContain("\\hline");
  });

  it("reports a hand-written row colour the visual model cannot hold", () => {
    const source = [
      "\\begin{document}",
      "\\begin{table}[htbp]",
      "\\centering",
      "\\begin{tabular}{ll}",
      "\\rowcolor[gray]{0.8} A & B \\\\",
      "C & D \\\\",
      "\\end{tabular}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    expect(unrepresentableLatexFeatures(source)).toContain("a hand-written row colour");
    // The exporter's own token is the model's spelling, not a hand-written one.
    const document: SentenceDocument = {
      type: "doc",
      content: [
        tableWithRows(
          { headerShade: true },
          [
            ["Name", "Value"],
            ["alpha", "1"],
          ],
        ),
      ],
    };
    expect(unrepresentableLatexFeatures(documentToLatex(document, settings))).not.toContain(
      "a hand-written row colour",
    );
  });

  it("emits cell padding and row height inside the table's group only", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        tableWithRows(
          { cellPadding: 12, rowHeight: 1.5 },
          [
            ["Name", "Value"],
            ["alpha", "1"],
          ],
        ),
        tableWithRows(
          {},
          [
            ["Plain", "Table"],
            ["beta", "2"],
          ],
        ),
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex.match(/\\setlength\{\\tabcolsep\}/g)).toHaveLength(1);
    expect(latex.match(/\\renewcommand\{\\arraystretch\}/g)).toHaveLength(1);
    expect(latex).toContain(
      "\\begin{table}[htbp]\n\\centering\n\\setlength{\\tabcolsep}{12pt}\n\\renewcommand{\\arraystretch}{1.5}\n\\begin{tabular}{ll}",
    );
    // Both commands stay inside the first table's float, never in the
    // preamble or leaking into the second table.
    const body = latex.slice(latex.indexOf("\\begin{document}"));
    const firstTableStart = body.indexOf("\\begin{table}");
    const firstTableEnd = body.indexOf("\\end{table}", firstTableStart);
    const paddingAt = body.indexOf("\\setlength{\\tabcolsep}");
    expect(paddingAt).toBeGreaterThan(firstTableStart);
    expect(paddingAt).toBeLessThan(firstTableEnd);
    const secondTable = body.slice(firstTableEnd);
    expect(secondTable).not.toContain("\\tabcolsep");
    expect(secondTable).not.toContain("\\arraystretch");
    expect(latex.slice(0, latex.indexOf("\\begin{document}"))).not.toContain(
      "\\setlength{\\tabcolsep}",
    );
  });

  it("keeps the default padding and row height out of the source", () => {
    const rows = [
      ["Name", "Value"],
      ["alpha", "1"],
    ];
    const without = documentToLatex(
      { type: "doc", content: [tableWithRows({}, rows)] },
      settings,
    );
    const explicitDefaults = documentToLatex(
      { type: "doc", content: [tableWithRows({ cellPadding: 6, rowHeight: 1 }, rows)] },
      settings,
    );
    // Defaults are absent from the model and emit nothing, so a default table
    // is byte-identical to the source written before the setting existed.
    expect(without).toBe(explicitDefaults);
    expect(without).not.toContain("\\tabcolsep");
    expect(without).not.toContain("\\arraystretch");
    expect(without).toContain(
      "\\begin{table}[htbp]\n\\centering\n\\begin{tabular}{ll}\n\\hline\nName & Value \\\\\nalpha & 1 \\\\\n\\hline\n\\end{tabular}\n\\end{table}",
    );
  });

  it("round-trips cell padding and row height through the source", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        tableWithRows(
          { cellPadding: 10.5, rowHeight: 1.25 },
          [
            ["Name", "Value"],
            ["alpha", "1"],
          ],
        ),
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("\\setlength{\\tabcolsep}{10.5pt}");
    expect(latex).toContain("\\renewcommand{\\arraystretch}{1.25}");
    expect(latexToDocument(latex, settings).document).toEqual(document);
    expect(latexToDocument(latex, settings).settings.preamble).toBe("");
    expect(unrepresentableLatexFeatures(latex)).toEqual([]);
    // Explicit defaults import as no attribute, matching the omission rule.
    const explicitDefaults = [
      "\\begin{document}",
      "\\begin{table}[htbp]",
      "\\centering",
      "\\setlength{\\tabcolsep}{6pt}",
      "\\renewcommand{\\arraystretch}{1}",
      "\\begin{tabular}{l}",
      "\\hline",
      "A \\\\",
      "\\hline",
      "\\end{tabular}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    expect(
      latexToDocument(explicitDefaults, DEFAULT_SETTINGS).document.content[0]?.attrs,
    ).toBeUndefined();
  });

  it("reports a table padding or row height the model cannot hold", () => {
    const tableSource = (padding: string, stretch: string) =>
      [
        "\\begin{document}",
        "\\begin{table}[htbp]",
        "\\centering",
        `\\setlength{\\tabcolsep}{${padding}}`,
        `\\renewcommand{\\arraystretch}{${stretch}}`,
        "\\begin{tabular}{l}",
        "A \\\\",
        "\\end{tabular}",
        "\\end{table}",
        "\\end{document}",
      ].join("\n");
    expect(unrepresentableLatexFeatures(tableSource("1cm", "1.5"))).toContain(
      "a hand-written table cell padding",
    );
    expect(unrepresentableLatexFeatures(tableSource("6pt", "0"))).toContain(
      "a hand-written table row height",
    );
    expect(unrepresentableLatexFeatures(tableSource("6pt", "1.5"))).toEqual([]);
  });

  it("keeps the committed PAR-54 padding fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-54");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    expect(latexToDocument(tex, saved.settings).document).toEqual(saved.document);
    // Both idioms this row names are in the fixture, inside its one table.
    expect(tex).toContain("\\setlength{\\tabcolsep}{12pt}");
    expect(tex).toContain("\\renewcommand{\\arraystretch}{1.5}");
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
  });

  it("writes a table alignment wrapper and omits it for left", () => {
    const rows = [
      ["Name", "Value"],
      ["alpha", "1"],
    ];
    const documentFor = (tableAlign?: "left" | "center" | "right"): SentenceDocument => ({
      type: "doc",
      content: [tableWithRows(tableAlign ? { tableAlign } : {}, rows)],
    });
    const centered = documentToLatex(documentFor(), settings);
    expect(centered).toContain("\\begin{table}[htbp]\n\\centering\n\\begin{tabular}{ll}");
    expect(documentToLatex(documentFor("center"), settings)).toBe(centered);
    const left = documentToLatex(documentFor("left"), settings);
    expect(left).toContain("\\begin{table}[htbp]\n\\begin{tabular}{ll}");
    expect(left).not.toContain("\\centering");
    expect(left).not.toContain("\\raggedleft");
    // Left emits nothing extra: it is the centred float minus \centering.
    expect(left).toBe(centered.replace("\\centering\n", ""));
    const right = documentToLatex(documentFor("right"), settings);
    expect(right).toContain("\\begin{table}[htbp]\n\\raggedleft\n\\begin{tabular}{ll}");
    expect(right).not.toContain("\\centering");
  });

  it("round-trips table horizontal alignment through the source", () => {
    const rows = [
      ["Name", "Value"],
      ["alpha", "1"],
    ];
    for (const tableAlign of ["left", "right"] as const) {
      const document: SentenceDocument = {
        type: "doc",
        content: [tableWithRows({ tableAlign }, rows)],
      };
      const latex = documentToLatex(document, settings);
      const parsed = latexToDocument(latex, settings);
      expect(parsed.document).toEqual(document);
      expect(parsed.settings.preamble).toBe("");
      expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
      expect(unrepresentableLatexFeatures(latex)).toEqual([]);
    }
    // The centred default is absent from the model on import.
    const centered = documentToLatex(
      { type: "doc", content: [tableWithRows({}, rows)] },
      settings,
    );
    const parsedCentered = latexToDocument(centered, settings).document;
    expect(parsedCentered.content[0]?.attrs).toBeUndefined();
    expect(documentToLatex(parsedCentered, settings)).toBe(centered);
    // A hand-written flush-right environment reads back as the right choice.
    const handWritten = [
      "\\begin{document}",
      "\\begin{table}[htbp]",
      "\\begin{flushright}",
      "\\begin{tabular}{ll}",
      "\\hline",
      "A & B \\\\",
      "\\hline",
      "\\end{tabular}",
      "\\end{flushright}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    expect(latexToDocument(handWritten, DEFAULT_SETTINGS).document.content[0]?.attrs).toEqual({
      tableAlign: "right",
    });
    // No alignment wrapper is LaTeX's flush-left float, so it imports as left.
    const bare = [
      "\\begin{document}",
      "\\begin{table}[htbp]",
      "\\begin{tabular}{ll}",
      "\\hline",
      "A & B \\\\",
      "\\hline",
      "\\end{tabular}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    expect(latexToDocument(bare, DEFAULT_SETTINGS).document.content[0]?.attrs).toEqual({
      tableAlign: "left",
    });
  });

  it("carries the table alignment on a repeat-header longtable", () => {
    const rows = [
      ["Name", "Value"],
      ["alpha", "1"],
    ];
    const documentFor = (tableAlign?: "left" | "right"): SentenceDocument => ({
      type: "doc",
      content: [
        tableWithRows(
          { repeatHeader: true, ...(tableAlign ? { tableAlign } : {}) },
          rows,
        ),
      ],
    });
    expect(documentToLatex(documentFor(), settings)).toContain("\\begin{longtable}{ll}");
    expect(documentToLatex(documentFor("left"), settings)).toContain("\\begin{longtable}[l]{ll}");
    expect(documentToLatex(documentFor("right"), settings)).toContain("\\begin{longtable}[r]{ll}");
    for (const tableAlign of ["left", "right"] as const) {
      const document = documentFor(tableAlign);
      const latex = documentToLatex(document, settings);
      const parsed = latexToDocument(latex, settings);
      expect(parsed.document).toEqual(document);
      expect(parsed.settings.preamble).toBe("");
    }
  });

  it("keeps the committed PAR-55 alignment fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-55");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    expect(latexToDocument(tex, saved.settings).document).toEqual(saved.document);
    expect(saved.document.content[0]?.attrs?.tableAlign).toBe("right");
    expect(tex).toContain("\\begin{table}[htbp]\n\\raggedleft\n\\begin{tabular}{l}");
    expect(tex).not.toContain("\\centering");
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
  });

  it("imports a single-row tabular that has no row break at all", () => {
    const source = [
      "\\begin{document}",
      "\\begin{table}[htbp]",
      "\\centering",
      "\\begin{tabular}{ll}",
      "\\hline",
      "Name & Value",
      "\\hline",
      "\\end{tabular}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const table = parsed.content[0];
    expect(table?.type).toBe("table");
    expect(table?.content).toHaveLength(1);
    expect(
      table?.content?.[0]?.content?.map((cell) => cell.content?.[0]?.content?.[0]?.text),
    ).toEqual(["Name", "Value"]);
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("Name & Value \\\\\n");
    expect(exported).not.toContain("textbackslash");
  });

  it("imports a braced table column spec without leaking it into the first cell", () => {
    const source = [
      "\\begin{document}",
      "\\begin{table}[htbp]",
      "\\centering",
      "\\caption{ZXPCOLCAP}",
      "\\begin{tabular}{p{4cm}l}",
      "\\hline",
      "ZXPCOLNAME & Value \\\\",
      "ZXPCOLCELL & 9 \\\\",
      "\\hline",
      "\\end{tabular}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const table = parsed.content[0];
    expect(table?.type).toBe("table");
    expect(
      table?.content?.map((row) =>
        row.content?.map((cell) => cell.content?.[0]?.content?.[0]?.text),
      ),
    ).toEqual([
      ["ZXPCOLNAME", "Value"],
      ["ZXPCOLCELL", "9"],
    ]);
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("\\begin{tabular}{ll}");
    expect(exported).not.toContain("l\\}");
  });

  it("imports a table column spec with @{} rules without corrupting the first cell", () => {
    const source = [
      "\\begin{document}",
      "\\begin{table}[htbp]",
      "\\begin{tabular}{@{}ll@{}}",
      "\\hline",
      "ZXATSPEC & 12 \\\\",
      "\\hline",
      "\\end{tabular}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const table = parsed.content[0];
    expect(table?.type).toBe("table");
    expect(
      table?.content?.map((row) =>
        row.content?.map((cell) => cell.content?.[0]?.content?.[0]?.text),
      ),
    ).toEqual([["ZXATSPEC", "12"]]);
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("\\begin{tabular}{ll}");
    expect(exported).not.toContain("ll@");
  });

  it("keeps a table without a header row through a source round trip", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [{ type: "paragraph", content: [{ type: "text", text: "One" }] }],
                },
                {
                  type: "tableCell",
                  content: [{ type: "paragraph", content: [{ type: "text", text: "Two" }] }],
                },
              ],
            },
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [{ type: "paragraph", content: [{ type: "text", text: "a" }] }],
                },
                {
                  type: "tableCell",
                  content: [{ type: "paragraph", content: [{ type: "text", text: "b" }] }],
                },
              ],
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("% Sentence table header: none");
    const parsed = latexToDocument(latex, settings).document;
    const table = parsed.content[0];
    expect(table?.type).toBe("table");
    expect(table?.content?.[0]?.content?.map((cell) => cell.type)).toEqual([
      "tableCell",
      "tableCell",
    ]);
    expect(table?.content?.[1]?.content?.map((cell) => cell.type)).toEqual([
      "tableCell",
      "tableCell",
    ]);
    expect(documentToLatex(parsed, settings)).toContain("% Sentence table header: none");
    expect(documentToLatex(parsed, settings)).not.toContain("\\textbackslash{}% Sentence");
  });

  it("recognizes block commands placed directly after text without a blank line", () => {
    const source = [
      "\\begin{document}",
      "TIGHT paragraph before a section",
      "\\section{TIGHT SECTION}",
      "TIGHT section body",
      "\\begin{table}[htbp]",
      "\\centering",
      "\\begin{tabular}{ll}",
      "TIGHT & 9 \\\\",
      "\\end{tabular}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    expect(parsed.content.map((node) => node.type)).toEqual([
      "paragraph",
      "heading",
      "paragraph",
      "table",
    ]);
    expect(parsed.content[1]?.content?.[0]?.text).toBe("TIGHT SECTION");
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("\\section{TIGHT SECTION}");
    expect(exported).toContain("\\begin{tabular}{ll}");
    expect(exported).not.toContain("\\textbackslash{}");
  });

  it("keeps a section label off the heading text and back in the source", () => {
    const source = [
      "\\begin{document}",
      "\\section{ZXLABEL SECTION}\\label{sec:zxlabel}",
      "",
      "ZXLABEL BODY",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const heading = parsed.content[0];
    expect(heading?.type).toBe("heading");
    expect(heading?.attrs).toEqual({ level: 1, label: "sec:zxlabel" });
    expect(heading?.content?.map((node) => node.text).join("")).toBe("ZXLABEL SECTION");
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("\\section{ZXLABEL SECTION}\\label{sec:zxlabel}");
    expect(exported).not.toContain("\\textbackslash{}label");
  });

  it("exports heading levels 1-3 as section, subsection and subsubsection", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "ZXONE" }] },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "ZXTWO" }] },
        { type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: "ZXTHREE" }] },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("\\section{ZXONE}");
    expect(latex).toContain("\\subsection{ZXTWO}");
    expect(latex).toContain("\\subsubsection{ZXTHREE}");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS).document;
    expect(parsed.content.map((node) => node.attrs?.level)).toEqual([1, 2, 3]);
  });

  it("maps every gallery style to exactly one command and no size override", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "ZXNORMAL" }] },
        { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "ZXHEADONE" }] },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "ZXHEADTWO" }] },
        { type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: "ZXHEADTHREE" }] },
        {
          type: "blockquote",
          content: [{ type: "paragraph", content: [{ type: "text", text: "ZXQUOTE" }] }],
        },
        {
          type: "paragraph",
          attrs: { style: "caption" },
          content: [{ type: "text", text: "ZXCAPTION" }],
        },
      ],
    };
    const expected: Record<ParagraphStyleKey, string> = {
      normal: "ZXNORMAL",
      "heading-1": "\\section{ZXHEADONE}",
      "heading-2": "\\subsection{ZXHEADTWO}",
      "heading-3": "\\subsubsection{ZXHEADTHREE}",
      quote: "\\begin{quote}\nZXQUOTE\n\\end{quote}",
      caption: "\\captionof{figure}{ZXCAPTION}",
    };
    // The map is total: one entry per gallery name, no extras, and Normal is
    // the one style with no command at all.
    expect(Object.keys(STYLE_LATEX).sort()).toEqual(
      PARAGRAPH_STYLES.map((style) => style.key).sort(),
    );
    expect(PARAGRAPH_STYLES).toHaveLength(6);
    expect(STYLE_LATEX.normal).toBe("");
    const latex = documentToLatex(document, settings);
    for (const style of PARAGRAPH_STYLES) {
      expect(latex).toContain(expected[style.key]);
      // The style's own spelling is the map entry, not a formatting command.
      if (style.key !== "normal") expect(expected[style.key]).toContain(STYLE_LATEX[style.key]);
    }
    // The caption paragraph is a non-floating caption, so the caption package
    // is loaded for it.
    expect(latex).toContain("\\usepackage{caption}");
    // A style is a semantic command, never a direct size, face or weight.
    const body = latex.slice(latex.indexOf("\\begin{document}"));
    expect(body).not.toMatch(
      /\\(?:fontsize|tiny|scriptsize|footnotesize|small|normalsize|large|Large|LARGE|huge|Huge)\b/,
    );
    expect(body).not.toMatch(/\\(?:textbf|textit|emph|textsf|texttt|rmfamily|sffamily|ttfamily)\b/);
    expect(latexToDocument(latex, DEFAULT_SETTINGS).document).toEqual(document);
  });

  it("reads a caption paragraph back from its command", () => {
    const source = [
      "\\documentclass{article}",
      "\\usepackage{caption}",
      "\\begin{document}",
      "\\captionof{figure}{ZXCAPTION with \\textbf{face}}",
      "",
      "\\begin{quote}",
      "\\captionof{figure}{ZXQUOTEDCAPTION}",
      "\\end{quote}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    expect(parsed.content.map((node) => node.type)).toEqual(["paragraph", "blockquote"]);
    expect(parsed.content[0]?.attrs).toEqual({ style: "caption" });
    expect(parsed.content[0]?.content?.map((node) => node.text).join("")).toBe(
      "ZXCAPTION with face",
    );
    const quoted = parsed.content[1]?.content?.[0];
    expect(quoted?.attrs).toEqual({ style: "caption" });
    const exported = documentToLatex(parsed, DEFAULT_SETTINGS);
    expect(exported).toContain("\\captionof{figure}{ZXCAPTION with \\textbf{face}}");
    expect(exported).toContain("\\begin{quote}\n\\captionof{figure}{ZXQUOTEDCAPTION}\n\\end{quote}");
    expect(exported).not.toContain("\\textbackslash{}captionof");
  });

  it("keeps a caption's alignment through the round trip", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { style: "caption", textAlign: "center" },
          content: [{ type: "text", text: "ZXCENTERCAPTION" }],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("{\\centering\n\\captionof{figure}{ZXCENTERCAPTION}\n\\par}");
    expect(latexToDocument(latex, DEFAULT_SETTINGS).document).toEqual(document);
  });

  it("keeps an empty caption paragraph styled", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph", attrs: { style: "caption" } }],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("\\captionof{figure}{}");
    expect(latex).not.toContain("\\vspace{\\baselineskip}");
    expect(latexToDocument(latex, DEFAULT_SETTINGS).document).toEqual(document);
  });

  it("reports a caption written for a float the gallery cannot hold", () => {
    const wrap = (body: string) =>
      `\\documentclass{article}\n\\begin{document}\n${body}\n\\end{document}\n`;
    expect(() => latexToDocument(wrap("\\captionof{table}{ZXTABLECAPTION}"), DEFAULT_SETTINGS)).toThrow(
      'Invalid LaTeX: unsupported command "\\captionof".',
    );
    expect(unrepresentableLatexFeatures(wrap("\\captionof{table}{ZXTABLECAPTION}"))).toContain(
      "a caption for a non-figure float",
    );
  });

  it("keeps a section label on the line after the heading", () => {
    const source = [
      "\\begin{document}",
      "\\section{ZXSEPLABEL}",
      "\\label{sec:seplabel}",
      "",
      "ZXSEP BODY",
      "",
      "See \\ref{sec:seplabel}.",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const heading = parsed.content[0];
    expect(heading?.type).toBe("heading");
    expect(heading?.attrs).toEqual({ level: 1, label: "sec:seplabel" });
    expect(heading?.content?.map((node) => node.text).join("")).toBe("ZXSEPLABEL");
    expect(parsed.content.map((node) => node.type)).toEqual([
      "heading",
      "paragraph",
      "paragraph",
    ]);
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("\\section{ZXSEPLABEL}\\label{sec:seplabel}");
    expect(exported).toContain("\\ref{sec:seplabel}");
    expect(exported).not.toContain("\\textbackslash{}label");
  });

  it("splits body text written on the heading line into its own paragraph", () => {
    const source = [
      "\\begin{document}",
      "\\section{ZXSAMELINE} ZXSAMELINE BODY",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    expect(parsed.content.map((node) => node.type)).toEqual(["heading", "paragraph"]);
    expect(parsed.content[0]?.content?.map((node) => node.text).join("")).toBe("ZXSAMELINE");
    expect(parsed.content[1]?.content?.map((node) => node.text).join("")).toBe(
      "ZXSAMELINE BODY",
    );
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("\\section{ZXSAMELINE}");
    expect(exported).toContain("ZXSAMELINE BODY");
    expect(exported).not.toContain("\\textbackslash{}section");
  });

  it("keeps the label when body text follows it without a blank line", () => {
    const source = [
      "\\begin{document}",
      "\\section{ZXLABELBODY}",
      "\\label{sec:zxlabelbody}",
      "ZXLABELBODY TEXT",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    expect(parsed.content.map((node) => node.type)).toEqual(["heading", "paragraph"]);
    const heading = parsed.content[0];
    expect(heading?.attrs).toEqual({ level: 1, label: "sec:zxlabelbody" });
    expect(heading?.content?.map((node) => node.text).join("")).toBe("ZXLABELBODY");
    expect(parsed.content[1]?.content?.map((node) => node.text).join("")).toBe(
      "ZXLABELBODY TEXT",
    );
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("\\section{ZXLABELBODY}\\label{sec:zxlabelbody}");
    expect(exported).not.toContain("\\textbackslash{}label");
  });

  it("keeps a starred section unnumbered instead of escaping its command", () => {
    const source = [
      "\\begin{document}",
      "\\section*{ZXSTAR SECTION}",
      "",
      "ZXSTAR BODY",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const heading = parsed.content[0];
    expect(heading?.type).toBe("heading");
    expect(heading?.attrs).toEqual({ level: 1, unnumbered: true });
    expect(parsed.content[1]?.content?.map((node) => node.text).join("")).toBe("ZXSTAR BODY");
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("\\section*{ZXSTAR SECTION}");
    expect(exported).not.toContain("\\textbackslash{}");
  });

  it("keeps the short title of a section out of the heading text and in the source", () => {
    const source = [
      "\\begin{document}",
      "\\section[ZXSHORT]{ZXOPT FULL TITLE}",
      "",
      "ZXOPT BODY",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const heading = parsed.content[0];
    expect(heading?.type).toBe("heading");
    expect(heading?.attrs).toEqual({ level: 1, shortTitle: "ZXSHORT" });
    expect(heading?.content?.map((node) => node.text).join("")).toBe("ZXOPT FULL TITLE");
    expect(parsed.content[1]?.content?.map((node) => node.text).join("")).toBe("ZXOPT BODY");
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("\\section[ZXSHORT]{ZXOPT FULL TITLE}");
    expect(exported).not.toContain("\\textbackslash{}");
  });

  it("keeps a short title that repeats the heading text", () => {
    const source = [
      "\\begin{document}",
      "\\section[ZXSAME]{ZXSAME}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    expect(parsed.content[0]?.attrs).toEqual({ level: 1, shortTitle: "ZXSAME" });
    expect(documentToLatex(parsed, settings)).toContain("\\section[ZXSAME]{ZXSAME}");
  });

  it("imports a list followed by text without a blank line", () => {
    const source = [
      "\\begin{document}",
      "\\begin{itemize}",
      "\\item a",
      "\\item b",
      "\\end{itemize}",
      "Following paragraph",
      "\\begin{enumerate}",
      "\\item one",
      "\\end{enumerate}",
      "After numbered list",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    expect(parsed.content.map((node) => node.type)).toEqual([
      "bulletList",
      "paragraph",
      "orderedList",
      "paragraph",
    ]);
    expect(parsed.content[0]?.content).toHaveLength(2);
    expect(parsed.content[1]?.content?.[0]?.text).toBe("Following paragraph");
    expect(parsed.content[3]?.content?.[0]?.text).toBe("After numbered list");
    const between = latexToDocument(
      [
        "\\begin{document}",
        "\\begin{itemize}",
        "\\item a",
        "\\end{itemize}",
        "Between the lists",
        "\\begin{itemize}",
        "\\item c",
        "\\end{itemize}",
        "\\end{document}",
      ].join("\n"),
      DEFAULT_SETTINGS,
    ).document;
    expect(between.content.map((node) => node.type)).toEqual([
      "bulletList",
      "paragraph",
      "bulletList",
    ]);
    expect(between.content[1]?.content?.[0]?.text).toBe("Between the lists");
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("\\begin{itemize}");
    expect(exported).toContain("\\begin{enumerate}");
    expect(exported).not.toContain("\\textbackslash{}begin");
  });

  it("keeps escaped ampersands inside table cells on import", () => {
    const source = [
      "\\begin{document}",
      "\\begin{table}[htbp]",
      "\\centering",
      "\\begin{tabular}{lll}",
      "\\hline",
      "Header! &  &  \\\\",
      "R\\&D &  &  \\\\",
      " &  &  \\\\",
      "\\hline",
      "\\end{tabular}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const table = parsed.content[0];
    expect(table?.type).toBe("table");
    expect(table?.content).toHaveLength(3);
    expect(table?.content?.map((row) => row.content?.length)).toEqual([3, 3, 3]);
    expect(table?.content?.[0]?.content?.[0]?.content?.[0]?.content?.[0]?.text).toBe("Header!");
    expect(table?.content?.[1]?.content?.[0]?.content?.[0]?.content?.[0]?.text).toBe("R&D");
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("\\begin{tabular}{lll}");
    expect(exported).toContain("R\\&D &  &  \\\\");
  });

  it("imports a booktabs-ruled table as its rows instead of rule text", () => {
    const source = [
      "\\begin{document}",
      "\\begin{table}[htbp]",
      "\\centering",
      "\\begin{tabular}{ll}",
      "\\toprule",
      "Name & Value \\\\",
      "\\midrule",
      "ZXBOOK & 55 \\\\",
      "\\bottomrule",
      "\\end{tabular}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const table = parsed.content[0];
    expect(table?.type).toBe("table");
    expect(table?.content?.map((row) => row.content?.length)).toEqual([2, 2]);
    expect(
      table?.content?.map((row) =>
        row.content?.map((cell) => cell.content?.[0]?.content?.[0]?.text),
      ),
    ).toEqual([
      ["Name", "Value"],
      ["ZXBOOK", "55"],
    ]);
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("\\begin{tabular}{ll}\n\\toprule");
    // The rules are table design now, so the header and body rows keep their
    // booktabs separators instead of being flattened onto adjacent lines.
    expect(exported).toContain("Name & Value \\\\\n\\midrule\nZXBOOK & 55 \\\\\n\\bottomrule");
    expect(exported).not.toContain("\\textbackslash{}toprule");
    expect(exported).not.toContain("\\textbackslash{}midrule");
  });

  it("imports a single-column tabular as a table and re-exports the environment", () => {
    const source = [
      "\\begin{document}",
      "\\begin{table}[htbp]",
      "\\centering",
      "\\begin{tabular}{l}",
      "\\hline",
      "Only \\\\",
      "a \\\\",
      "b \\\\",
      "\\hline",
      "\\end{tabular}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const table = parsed.content[0];
    expect(table?.type).toBe("table");
    expect(table?.content).toHaveLength(3);
    expect(table?.content?.map((row) => row.content?.length)).toEqual([1, 1, 1]);
    expect(
      table?.content?.map((row) => row.content?.[0]?.content?.[0]?.content?.[0]?.text),
    ).toEqual(["Only", "a", "b"]);
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain("\\begin{tabular}{l}");
    expect(exported).toContain("Only \\\\\na \\\\\nb \\\\");
    expect(exported).not.toContain("\\textbackslash{}begin");
  });

  it("exports every paragraph of a table cell and restores them on import", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableHeader",
                  content: [{ type: "paragraph", content: [{ type: "text", text: "H" }] }],
                },
              ],
            },
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [
                    { type: "paragraph", content: [{ type: "text", text: "first line" }] },
                    { type: "paragraph", content: [{ type: "text", text: "second line" }] },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("H \\\\\nfirst line\\par second line \\\\");
    const parsed = latexToDocument(latex, settings).document;
    const cell = parsed.content[0]?.content?.[1]?.content?.[0];
    expect(cell?.content?.map((node) => node.type)).toEqual(["paragraph", "paragraph"]);
    expect(cell?.content?.map((node) => node.content?.[0]?.text)).toEqual([
      "first line",
      "second line",
    ]);
    expect(documentToLatex(parsed, settings)).toContain("first line\\par second line \\\\");
  });

  it("exports a list inside a table cell as one item per line", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableHeader",
                  content: [{ type: "paragraph", content: [{ type: "text", text: "H" }] }],
                },
              ],
            },
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [
                    {
                      type: "bulletList",
                      content: [
                        {
                          type: "listItem",
                          content: [
                            { type: "paragraph", content: [{ type: "text", text: "first item" }] },
                          ],
                        },
                        {
                          type: "listItem",
                          content: [
                            { type: "paragraph", content: [{ type: "text", text: "second item" }] },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [
                    {
                      type: "orderedList",
                      attrs: { start: 3 },
                      content: [
                        {
                          type: "listItem",
                          content: [
                            { type: "paragraph", content: [{ type: "text", text: "one cell" }] },
                          ],
                        },
                        {
                          type: "listItem",
                          content: [
                            { type: "paragraph", content: [{ type: "text", text: "two cell" }] },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain(
      "\\textbullet~first item\\tabularnewline\n\\textbullet~second item",
    );
    expect(latex).toContain("3.~one cell\\tabularnewline\n4.~two cell");
    expect(latex).not.toContain("first itemsecond item");
    const parsed = latexToDocument(latex, settings).document;
    const bulletCell = parsed.content[0]?.content?.[1]?.content?.[0];
    const orderedCell = parsed.content[0]?.content?.[2]?.content?.[0];
    expect(bulletCell?.content?.map((node) => node.type)).toEqual(["bulletList"]);
    expect(
      bulletCell?.content?.[0]?.content?.map(
        (item) => item.content?.[0]?.content?.[0]?.text,
      ),
    ).toEqual(["first item", "second item"]);
    expect(orderedCell?.content?.[0]?.attrs?.start).toBe(3);
    expect(
      orderedCell?.content?.[0]?.content?.map(
        (item) => item.content?.[0]?.content?.[0]?.text,
      ),
    ).toEqual(["one cell", "two cell"]);
    expect(documentToLatex(parsed, settings)).toContain(
      "\\textbullet~first item\\tabularnewline\n\\textbullet~second item",
    );
  });

  it("exports a block image inside a table cell as an inline graphic", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableHeader",
                  content: [{ type: "paragraph", content: [{ type: "text", text: "H" }] }],
                },
              ],
            },
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [
                    { type: "paragraph", content: [{ type: "text", text: "Cell" }] },
                    {
                      type: "image",
                      attrs: { path: "assets/images/cell.png", alt: "cell image" },
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).not.toContain("\\begin{figure}");
    expect(latex).toContain(
      "Cell\\par \\includegraphics{assets/images/cell.png}% Sentence alt: cell image",
    );
  });

  it("exports a caption on an image inside a table cell with its graphic", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [
                    {
                      type: "image",
                      attrs: {
                        path: "assets/images/cell.png",
                        alt: "cell image",
                        caption: "CELL CAPTION",
                        naturalWidth: 120,
                        naturalHeight: 60,
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("\\usepackage{caption}");
    expect(latex).not.toContain("\\caption{CELL CAPTION}");
    expect(latex).toContain(
      [
        "\\begin{minipage}{90.00bp}",
        "\\centering",
        "\\includegraphics[width=90.00bp]{assets/images/cell.png}% Sentence alt: cell image",
        "\\captionof{figure}{CELL CAPTION}",
        "\\end{minipage}",
      ].join("\n"),
    );
  });

  it("moves a captioned cell image's caption above it with the figure setting", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [
                    {
                      type: "image",
                      attrs: {
                        path: "assets/images/cell.png",
                        alt: "cell image",
                        caption: "CELL CAPTION",
                        naturalWidth: 120,
                        naturalHeight: 60,
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const top: ProjectSettings = { ...settings, figureCaptionPosition: "top" };
    const latex = documentToLatex(document, top);
    expect(latex).toContain("\\captionsetup[figure]{position=top}");
    const minipage = latex.slice(
      latex.indexOf("\\begin{minipage}"),
      latex.indexOf("\\end{minipage}"),
    );
    expect(minipage.indexOf("\\captionof{figure}")).toBeLessThan(
      minipage.indexOf("\\includegraphics"),
    );
    expect(latexToDocument(latex, top).settings.figureCaptionPosition).toBe("top");
  });

  it("round-trips a caption on an image inside a table cell", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [
                    {
                      type: "image",
                      attrs: {
                        path: "assets/images/cell.png",
                        alt: "cell image",
                        caption: "CELL CAPTION",
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    const { document: parsed } = latexToDocument(latex, settings);
    const image = parsed.content?.[0]?.content?.[0]?.content?.[0]?.content?.[0];
    expect(image?.type).toBe("image");
    expect(image?.attrs?.caption).toBe("CELL CAPTION");
    expect(image?.attrs?.alt).toBe("cell image");
    expect(documentToLatex(parsed, settings)).toBe(latex);
  });

  it("exports a block equation inside a table cell as display-style inline math", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableHeader",
                  content: [{ type: "paragraph", content: [{ type: "text", text: "H" }] }],
                },
              ],
            },
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [
                    { type: "paragraph", content: [{ type: "text", text: "Cell" }] },
                    { type: "mathBlock", attrs: { latex: "x^2+y^2=z^2", numbered: false } },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).not.toContain("\\begin{equation");
    expect(latex).toContain("Cell\\par \\(\\displaystyle x^2+y^2=z^2\\) \\\\");
    const parsed = latexToDocument(latex, settings).document;
    const cell = parsed.content[0]?.content?.[1]?.content?.[0];
    expect(cell?.content?.map((node) => node.type)).toEqual(["paragraph", "mathBlock"]);
    expect(cell?.content?.[1]?.attrs?.latex).toBe("x^2+y^2=z^2");
    expect(documentToLatex(parsed, settings)).toBe(latex);
  });

  it("keeps an inline equation in a table cell inline on import", () => {
    const parsed = latexToDocument(
      [
        "\\begin{document}",
        "\\begin{table}[htbp]",
        "\\centering",
        "% Sentence table header: none",
        "\\begin{tabular}{ll}",
        "\\hline",
        "a & b \\\\",
        "c & \\(x^2+y^2=z^2\\) \\\\",
        "\\hline",
        "\\end{tabular}",
        "\\end{table}",
        "\\end{document}",
      ].join("\n"),
      settings,
    ).document;
    const cell = parsed.content[0]?.content?.[1]?.content?.[1];
    expect(cell?.content?.[0]?.content?.[0]?.type).toBe("mathInline");
  });

  it("sizes a measured image inside a table cell like the block it is in the page", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [
                    {
                      type: "image",
                      attrs: {
                        path: "assets/images/cell.png",
                        naturalWidth: 120,
                        naturalHeight: 60,
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("\\includegraphics[width=90.00bp]{assets/images/cell.png}");
    expect(latex).not.toContain("width=0.8\\linewidth");
  });

  it("sizes an oversized image inside a table cell to the cell, not the text block", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [
                    { type: "paragraph" },
                    {
                      type: "image",
                      attrs: {
                        path: "assets/images/wide-cell.png",
                        naturalWidth: 2400,
                        naturalHeight: 600,
                      },
                    },
                  ],
                },
                { type: "tableCell", content: [{ type: "paragraph" }] },
                { type: "tableCell", content: [{ type: "paragraph" }] },
              ],
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    // Three columns put six \tabcolsep into the tabular. Sizing the graphic to
    // the text block makes the table overrun the margin by exactly that
    // padding, so the width has to leave room for it.
    expect(latex).toContain(
      "\\includegraphics[width=\\dimexpr\\linewidth-6\\tabcolsep\\relax,height=\\textheight,keepaspectratio]{assets/images/wide-cell.png}",
    );
    expect(latex).toContain("\\begin{tabular}{lll}");
    expect(latex).not.toContain("width=\\linewidth");
    const parsed = latexToDocument(latex, settings).document;
    expect(parsed.content[0]?.type).toBe("table");
  });

  it("round-trips a table caption through LaTeX", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "table",
          attrs: { caption: "Results & discussion" },
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableHeader",
                  content: [{ type: "paragraph", content: [{ type: "text", text: "H" }] }],
                },
              ],
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("\\caption{Results \\& discussion}");
    const parsed = latexToDocument(latex, settings).document;
    expect(parsed.content[0]?.attrs?.caption).toBe("Results & discussion");
    expect(documentToLatex(parsed, settings)).toContain("\\caption{Results \\& discussion}");
  });

  it("prints a custom caption label and keeps it apart from the label anchor", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "table",
          attrs: { caption: "tábla teszt", captionLabel: "Táblázat", label: "tab:x" },
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableHeader",
                  content: [{ type: "paragraph", content: [{ type: "text", text: "H" }] }],
                },
              ],
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("\\captionsetup{name={Táblázat}}");
    expect(latex).toContain("\\caption{tábla teszt}");
    expect(latex).toContain("\\label{tab:x}");
    const parsed = latexToDocument(latex, settings).document;
    expect(parsed.content[0]?.attrs?.captionLabel).toBe("Táblázat");
    expect(parsed.content[0]?.attrs?.caption).toBe("tábla teszt");
    expect(documentToLatex(parsed, settings)).toContain("\\captionsetup{name={Táblázat}}");
  });

  it("keeps escaped braces in a table caption through LaTeX", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "table",
          attrs: { caption: "R&D 50% {x}" },
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableHeader",
                  content: [{ type: "paragraph", content: [{ type: "text", text: "H" }] }],
                },
              ],
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("\\caption{R\\&D 50\\% \\{x\\}}");
    const parsed = latexToDocument(`${latex}\n% check\n`, settings).document;
    expect(parsed.content[0]?.attrs?.caption).toBe("R&D 50% {x}");
    expect(documentToLatex(parsed, settings)).toContain("\\caption{R\\&D 50\\% \\{x\\}}");
  });

  it("writes one captionsetup per class whose caption moved", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "image",
          attrs: { src: "figure.pdf", alt: "Figure body", caption: "Above the picture" },
        },
        {
          type: "table",
          attrs: { caption: "Below the rows" },
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableHeader",
                  content: [{ type: "paragraph", content: [{ type: "text", text: "H" }] }],
                },
              ],
            },
          ],
        },
      ],
    };
    const moved: ProjectSettings = {
      ...settings,
      figureCaptionPosition: "top",
      tableCaptionPosition: "bottom",
    };
    const latex = documentToLatex(document, moved);
    expect(latex).toContain("\\usepackage{caption}");
    expect(latex.match(/\\captionsetup/g)).toHaveLength(2);
    expect(latex).toContain("\\captionsetup[figure]{position=top}");
    expect(latex).toContain("\\captionsetup[table]{position=bottom}");
    // The position option does not move the caption; the \caption itself goes
    // above the graphic and after the rows.
    const figure = latex.slice(latex.indexOf("\\begin{figure}"), latex.indexOf("\\end{figure}"));
    expect(figure.indexOf("\\caption{Above the picture}")).toBeLessThan(
      figure.indexOf("\\includegraphics"),
    );
    const table = latex.slice(latex.indexOf("\\begin{table}"), latex.indexOf("\\end{table}"));
    expect(table.indexOf("\\caption{Below the rows}")).toBeGreaterThan(
      table.indexOf("\\end{tabular}"),
    );
    const parsed = latexToDocument(latex, moved);
    expect(parsed.document).toEqual(document);
    expect(parsed.settings.figureCaptionPosition).toBe("top");
    expect(parsed.settings.tableCaptionPosition).toBe("bottom");
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
    // Only a moved class writes a line, and an unmoved document keeps the
    // source it had before caption position existed.
    const figureOnly = documentToLatex(document, { ...settings, figureCaptionPosition: "top" });
    expect(figureOnly.match(/\\captionsetup/g)).toHaveLength(1);
    expect(figureOnly).toContain("\\captionsetup[figure]{position=top}");
    expect(documentToLatex(document, settings)).not.toContain("\\captionsetup");
  });

  it("keeps a hand-written caption setup the model cannot hold", () => {
    const source = [
      "\\documentclass{article}",
      "\\usepackage{caption}",
      "\\captionsetup[figure]{position=top}",
      "\\captionsetup{font=small}",
      "\\begin{document}",
      "Text.",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, settings);
    expect(parsed.settings.figureCaptionPosition).toBe("top");
    // The generated line is matched by its exact text; the hand-written line
    // with an option the model cannot hold stays in the project preamble.
    expect(parsed.settings.preamble).toBe("\\captionsetup{font=small}");
    const latex = documentToLatex(parsed.document, parsed.settings);
    expect(latex).toContain("\\captionsetup[figure]{position=top}");
    expect(latex).toContain("\\captionsetup{font=small}");
  });

  it("ignores a commented-out caption setup", () => {
    const source = [
      "\\documentclass{article}",
      "\\captionsetup[figure]{position=bottom}",
      "% \\captionsetup[figure]{position=top}",
      "\\begin{document}",
      "Text.",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, settings);
    expect(parsed.settings.figureCaptionPosition).toBe("bottom");
    const latex = documentToLatex(parsed.document, parsed.settings);
    const activeSetups = latex
      .split("\n")
      .filter((line) => line.startsWith("\\captionsetup"));
    expect(activeSetups).toEqual(["\\captionsetup[figure]{position=bottom}"]);
    expect(latex).toContain("% \\captionsetup[figure]{position=top}");
  });

  it("keeps caption package options when a moved caption needs the package", () => {
    const source = [
      "\\documentclass{article}",
      "\\usepackage[font=small]{caption}",
      "\\captionsetup[figure]{position=top}",
      "\\begin{document}",
      "\\begin{figure}[htbp]",
      "\\centering",
      "\\caption{Cap}",
      "\\includegraphics{figure.pdf}",
      "\\end{figure}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, settings);
    expect(parsed.settings.figureCaptionPosition).toBe("top");
    expect(parsed.settings.preamble).toBe("\\usepackage[font=small]{caption}");
    const latex = documentToLatex(parsed.document, parsed.settings);
    expect(latex.match(/\\usepackage(?:\[[^\]]*\])?\{caption\}/g)).toHaveLength(1);
    expect(latex).toContain("\\usepackage[font=small]{caption}");
    expect(latex).toContain("\\captionsetup[figure]{position=top}");
    // The kept package line survives a second source round trip.
    const again = latexToDocument(latex, parsed.settings);
    expect(again.settings.preamble).toBe("\\usepackage[font=small]{caption}");
    expect(documentToLatex(again.document, again.settings)).toBe(latex);
  });

  it("round-trips cell alignment through LaTeX column specs", () => {
    const header = (align?: string): DocumentNode => ({
      type: "tableHeader",
      ...(align ? { attrs: { align } } : {}),
      content: [{ type: "paragraph", content: [{ type: "text", text: align ?? "plain" }] }],
    });
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            { type: "tableRow", content: [header("center"), header()] },
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  attrs: { align: "right" },
                  content: [{ type: "paragraph", content: [{ type: "text", text: "a" }] }],
                },
                {
                  type: "tableCell",
                  content: [{ type: "paragraph", content: [{ type: "text", text: "b" }] }],
                },
              ],
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("\\begin{tabular}{cl}");
    expect(latex).toContain("\\multicolumn{1}{r}{a}");
    const parsed = latexToDocument(latex, settings).document;
    expect(parsed.content[0]?.content?.[0]?.content?.[0]?.attrs?.align).toBe("center");
    expect(parsed.content[0]?.content?.[1]?.content?.[0]?.attrs?.align).toBe("right");
  });

  it("round-trips page breaks", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "First page." }] },
        { type: "pageBreak" },
        { type: "paragraph", content: [{ type: "text", text: "Second page." }] },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("First page.\n\n\\newpage\n\nSecond page.");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document.content[1]?.type).toBe("pageBreak");
    expect(parsed.document.content[2]?.content?.[0]?.text).toBe("Second page.");
  });

  it("writes one \\input per include at its anchor and round-trips it", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Before." }] },
        { type: "includeFile", attrs: { path: "sections/intro" } },
        { type: "paragraph", content: [{ type: "text", text: "After." }] },
        { type: "includeFile", attrs: { path: "appendix.tex" } },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex.match(/\\input\{/g)).toHaveLength(2);
    expect(latex).toContain(
      "Before.\n\n\\input{sections/intro.tex}\n\nAfter.\n\n\\input{appendix.tex}",
    );
    const parsed = latexToDocument(latex, settings);
    expect(parsed.document.content.map((node) => node.type)).toEqual([
      "paragraph",
      "includeFile",
      "paragraph",
      "includeFile",
    ]);
    expect(parsed.document.content[1]?.attrs).toEqual({ path: "sections/intro.tex" });
    expect(parsed.document.content[3]?.attrs).toEqual({ path: "appendix.tex" });
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("traversal-checks include paths and never emits an absolute one", () => {
    expect(normalizeIncludePath("./sections\\intro")).toBe("sections/intro.tex");
    expect(normalizeIncludePath("chapter")).toBe("chapter.tex");
    expect(normalizeIncludePath("nested/chapter.tex")).toBe("nested/chapter.tex");
    for (const unsafe of [
      "",
      "/etc/passwd.tex",
      "\\\\server\\share\\chapter.tex",
      "C:\\secret.tex",
      "../secret.tex",
      "sections/../../secret.tex",
      "~/secret.tex",
      "sections/my chapter.tex",
      "notes.md",
    ]) {
      expect(normalizeIncludePath(unsafe), unsafe).toBeNull();
    }
    const document: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Text." }] },
        { type: "includeFile", attrs: { path: "../secret.tex" } },
        { type: "includeFile", attrs: { path: "/tmp/secret.tex" } },
        { type: "includeFile", attrs: { path: "child.tex" } },
      ],
    };
    const latex = documentToLatex(document, settings);
    const inputs = [...latex.matchAll(/\\input\{([^{}]*)\}/g)].map((match) => match[1]);
    expect(inputs).toEqual(["child.tex"]);
    expect(latex).not.toContain("..");
    const unsafeSource = [
      "\\documentclass{article}",
      "\\begin{document}",
      "\\input{../secret.tex}",
      "\\end{document}",
    ].join("\n");
    expect(() => latexToDocument(unsafeSource, DEFAULT_SETTINGS)).toThrow(
      /relative \.tex file inside the project/,
    );
    const tolerant = latexToDocument(unsafeSource, DEFAULT_SETTINGS, true);
    expect(tolerant.document.content[0]?.type).toBe("rawLatex");
  });

  it("ships the blank page a trailing page break asks for", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Only page." }] },
        { type: "pageBreak" },
        { type: "paragraph" },
        { type: "paragraph" },
      ],
    };
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    // LaTeX ignores a \newpage followed only by \end{document}; the empty box
    // makes the output routine ship the page the editor shows.
    expect(latex).toContain("Only page.\n\n\\newpage\n\n\\mbox{}");
    expect(latex.trimEnd()).toMatch(/\\mbox\{\}\s*\\end\{document\}$/);
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    const last = parsed.document.content[parsed.document.content.length - 1];
    expect(last?.type).toBe("pageBreak");
    // Applying the source again keeps the break alone at the end and writes the
    // filler once, rather than importing it as literal text.
    expect(documentToLatex(parsed.document, DEFAULT_SETTINGS)).toBe(latex);
  });

  it("ships a blank page for each trailing page break", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Only page." }] },
        { type: "pageBreak" },
        { type: "pageBreak" },
        { type: "paragraph" },
      ],
    };
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    // Each break needs its own empty box: without one, TeX drops the second
    // \newpage because it lands on a page that is still empty.
    expect(latex).toContain("Only page.\n\n\\newpage\n\n\\mbox{}\n\n\\newpage\n\n\\mbox{}");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    const content = parsed.document.content ?? [];
    expect(content.filter((node) => node.type === "pageBreak")).toHaveLength(2);
    expect(documentToLatex(parsed.document, DEFAULT_SETTINGS)).toBe(latex);
  });

  it("ships the blank page between consecutive page breaks", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "First page." }] },
        { type: "pageBreak" },
        { type: "pageBreak" },
        { type: "paragraph", content: [{ type: "text", text: "Third page." }] },
      ],
    };
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    // The middle break starts a page that is still empty when the second break
    // arrives, so the box is what makes TeX ship it.
    expect(latex).toContain(
      "First page.\n\n\\newpage\n\n\\mbox{}\n\n\\newpage\n\nThird page.",
    );
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    const content = parsed.document.content ?? [];
    expect(content.filter((node) => node.type === "pageBreak")).toHaveLength(2);
    expect(documentToLatex(parsed.document, DEFAULT_SETTINGS)).toBe(latex);
  });

  it("does not add a blank page after a page break followed by text", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "First page." }] },
        { type: "pageBreak" },
        { type: "paragraph", content: [{ type: "text", text: "Second page." }] },
      ],
    };
    expect(documentToLatex(document, DEFAULT_SETTINGS)).not.toContain("\\mbox{}");
  });

  it("writes the exact command for each break type", () => {
    const commands: Array<[BreakType, string]> = [
      ["page", "\\newpage"],
      ["column", "\\columnbreak"],
      ["continuous", "\\clearpage"],
    ];
    for (const [breakType, command] of commands) {
      const document: SentenceDocument = {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "Before." }] },
          { type: breakNodeType(breakType) },
          { type: "paragraph", content: [{ type: "text", text: "After." }] },
        ],
      };
      const latex = documentToLatex(document, { ...DEFAULT_SETTINGS, columns: "two" });
      const body = latex.slice(latex.indexOf("\\begin{document}"));
      expect(body).toContain(`Before.\n\n${command}\n\nAfter.`);
      for (const [, other] of commands) {
        const count = body.split(other).length - 1;
        expect(count).toBe(other === command ? 1 : 0);
      }
      // A break is one command, never the command plus a blank-page filler.
      expect(body).not.toContain("\\mbox{}");
    }
  });

  it("defines the column break the kernel does not provide", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Before." }] },
        { type: "columnBreak" },
        { type: "paragraph", content: [{ type: "text", text: "After." }] },
      ],
    };
    // multicol supplies \columnbreak for two columns, so the export must not
    // shadow it with \newpage: that would turn a column break into a page break.
    const twoColumn = documentToLatex(document, { ...DEFAULT_SETTINGS, columns: "two" });
    expect(twoColumn).toContain("\\usepackage{multicol}");
    expect(twoColumn).not.toContain("\\def\\columnbreak");
    // One column has no multicol, so the missing command is defined there and
    // the break degrades to the page break it means in one column.
    expect(documentToLatex(document, DEFAULT_SETTINGS)).toContain(
      "\\def\\columnbreak{\\newpage}",
    );
    // A document without a column break does not carry the definition.
    const pageOnly: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Before." }] },
        { type: "pageBreak" },
        { type: "paragraph", content: [{ type: "text", text: "After." }] },
      ],
    };
    expect(documentToLatex(pageOnly, DEFAULT_SETTINGS)).not.toContain("\\columnbreak");
  });

  it("round-trips page, column and continuous breaks", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Page one." }] },
        { type: "pageBreak" },
        { type: "paragraph", content: [{ type: "text", text: "Page two." }] },
        { type: "columnBreak" },
        { type: "paragraph", content: [{ type: "text", text: "Next column." }] },
        { type: "continuousBreak" },
        { type: "paragraph", content: [{ type: "text", text: "Cleared page." }] },
      ],
    };
    const latex = documentToLatex(document, { ...DEFAULT_SETTINGS, columns: "two" });
    expect(latex.slice(latex.indexOf("\\begin{document}"))).toContain(
      "Page one.\n\n\\newpage\n\nPage two.\n\n\\columnbreak\n\nNext column.\n\n\\clearpage\n\nCleared page.",
    );
    expect(latexToDocument(latex, DEFAULT_SETTINGS).document).toEqual(document);
  });

  it("ships the blank page a trailing continuous break asks for", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Only page." }] },
        { type: "continuousBreak" },
      ],
    };
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latex).toContain("Only page.\n\n\\clearpage\n\n\\mbox{}");
    expect(latexToDocument(latex, DEFAULT_SETTINGS).document).toEqual(document);
  });

  it("does not add a blank page after a trailing column break", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Only page." }] },
        { type: "columnBreak" },
        { type: "paragraph" },
      ],
    };
    const latex = documentToLatex(document, { ...DEFAULT_SETTINGS, columns: "two" });
    expect(latex).toContain("Only page.\n\n\\columnbreak");
    expect(latex).not.toContain("\\mbox{}");
  });

  it("ships the page a trailing column break starts in one column", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Only page." }] },
        { type: "columnBreak" },
      ],
    };
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latex).toContain("Only page.\n\n\\columnbreak\n\n\\mbox{}");
    expect(latexToDocument(latex, DEFAULT_SETTINGS).document).toEqual(document);
  });

  it("reads each break command from a hand-written source", () => {
    const latex = [
      "\\documentclass{article}",
      "\\begin{document}",
      "One.",
      "",
      "\\columnbreak",
      "",
      "Two.",
      "",
      "\\clearpage",
      "Three.",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document.content).toEqual([
      { type: "paragraph", content: [{ type: "text", text: "One." }] },
      { type: "columnBreak" },
      { type: "paragraph", content: [{ type: "text", text: "Two." }] },
      { type: "continuousBreak" },
      { type: "paragraph", content: [{ type: "text", text: "Three." }] },
    ]);
  });

  it("lets the bibliography fill the page after a trailing page break", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "See " },
            { type: "citation", attrs: { key: "sentence2026" } },
            { type: "text", text: "." },
          ],
        },
        { type: "pageBreak" },
        { type: "paragraph" },
      ],
    };
    expect(documentToLatex(document, DEFAULT_SETTINGS)).not.toContain("\\mbox{}");
  });

  it("round-trips inserted tables of contents without duplicating the generated one", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Before." }] },
        { type: "toc" },
        { type: "paragraph", content: [{ type: "text", text: "After." }] },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("Before.\n\n\\tableofcontents\n\nAfter.");
    const parsed = latexToDocument(latex, settings);
    expect(parsed.document.content.map((node) => node.type)).toEqual([
      "paragraph",
      "toc",
      "paragraph",
    ]);
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);

    const withGeneratedToc = documentToLatex(document, {
      ...settings,
      includeToc: true,
    });
    // The placed block represents the contents, so the generated one must not
    // add a second \tableofcontents and a second contents page.
    expect(withGeneratedToc.match(/\\tableofcontents/g)).toHaveLength(1);
    const generatedParsed = latexToDocument(withGeneratedToc, {
      ...settings,
      includeToc: true,
    });
    expect(generatedParsed.document.content.map((node) => node.type)).toEqual([
      "paragraph",
      "toc",
      "paragraph",
    ]);
    expect(documentToLatex(generatedParsed.document, generatedParsed.settings)).toBe(
      withGeneratedToc,
    );
  });

  it("generates one contents page when the document has no placed table of contents", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Intro" }] },
        { type: "paragraph", content: [{ type: "text", text: "Body." }] },
      ],
    };
    const latex = documentToLatex(document, { ...settings, includeToc: true });
    expect(latex.match(/\\tableofcontents/g)).toHaveLength(1);
    expect(latex).toContain("\\tableofcontents\\newpage");
    const parsed = latexToDocument(latex, { ...settings, includeToc: true });
    expect(parsed.document.content.map((node) => node.type)).toEqual(["heading", "paragraph"]);
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("emits one list command per list after the contents and round-trips them", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        { type: "toc" },
        { type: "listOfFigures" },
        { type: "listOfTables" },
        {
          type: "heading",
          attrs: { level: 1 },
          content: [{ type: "text", text: "Results" }],
        },
        {
          type: "image",
          attrs: { src: "assets/images/plot.png", alt: "A plot", caption: "A plot" },
        },
        {
          type: "table",
          attrs: { caption: "Measurements" },
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableHeader",
                  content: [{ type: "paragraph", content: [{ type: "text", text: "Head" }] }],
                },
              ],
            },
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [{ type: "paragraph", content: [{ type: "text", text: "Cell" }] }],
                },
              ],
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, { ...settings, includeToc: false });
    // PAR-14 assertion: one list command per enabled list, after the contents.
    const contents = latex.indexOf("\\tableofcontents");
    const figures = latex.indexOf("\\listoffigures");
    const tables = latex.indexOf("\\listoftables");
    expect(contents).toBeGreaterThanOrEqual(0);
    expect(figures).toBeGreaterThan(contents);
    expect(tables).toBeGreaterThan(figures);
    expect(latex.match(/\\listoffigures/g)).toHaveLength(1);
    expect(latex.match(/\\listoftables/g)).toHaveLength(1);

    const parsed = latexToDocument(latex, settings);
    expect(parsed.document.content.slice(0, 3).map((node) => node.type)).toEqual([
      "toc",
      "listOfFigures",
      "listOfTables",
    ]);
    expect(parsed.document.content).toEqual(document.content);
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);

    // Two list commands need no blank line between them: each one is a block
    // of its own, exactly as \tableofcontents is.
    const tight = latex.replace(
      "\\listoffigures\n\n\\listoftables",
      "\\listoffigures\n\\listoftables",
    );
    expect(
      latexToDocument(tight, settings).document.content.slice(0, 3).map((node) => node.type),
    ).toEqual(["toc", "listOfFigures", "listOfTables"]);
  });

  it("prints a placed list after the generated contents and emits only enabled lists", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        { type: "listOfFigures" },
        { type: "paragraph", content: [{ type: "text", text: "Body." }] },
      ],
    };
    const latex = documentToLatex(document, { ...settings, includeToc: true });
    expect(latex).toContain("\\tableofcontents\\newpage");
    expect(latex.indexOf("\\listoffigures")).toBeGreaterThan(
      latex.indexOf("\\tableofcontents"),
    );
    // The tables list was not placed, so no \listoftables is written.
    expect(latex).not.toContain("\\listoftables");

    const parsed = latexToDocument(latex, { ...settings, includeToc: true });
    expect(parsed.document.content.map((node) => node.type)).toEqual([
      "listOfFigures",
      "paragraph",
    ]);
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);

    // Body text directly above the command, with no blank line between them,
    // still leaves the list its own block.
    const adjacent = latex.replace(
      "\\listoffigures",
      "Body text above the list.\n\\listoffigures",
    );
    expect(
      latexToDocument(adjacent, { ...settings, includeToc: true }).document.content.map(
        (node) => node.type,
      ),
    ).toEqual(["paragraph", "listOfFigures", "paragraph"]);
  });

  it("emits and round-trips typography settings", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Typography test." }] },
      ],
    };
    const styled: ProjectSettings = {
      ...settings,
      fontFamily: "times",
      lineSpacing: "onehalf",
      paragraphSpacing: "gap",
    };
    const latex = documentToLatex(document, styled);
    expect(latex).toContain("\\usepackage{fontspec}");
    expect(latex).toContain("\\usepackage{newtxtext,newtxmath}");
    expect(latex).toContain("\\usepackage{setspace}");
    expect(latex).toContain("\\onehalfspacing");
    expect(latex).toContain("\\usepackage{parskip}");
    expect(latex).not.toContain("newpxtext");
    expect(latex).not.toContain("\\fontfamily");

    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.settings.fontFamily).toBe("times");
    expect(parsed.settings.lineSpacing).toBe("onehalf");
    expect(parsed.settings.paragraphSpacing).toBe("gap");

    const doubleLatex = documentToLatex(document, {
      ...settings,
      fontFamily: "palatino",
      lineSpacing: "double",
    });
    expect(doubleLatex).toContain("\\usepackage{newpxtext,newpxmath}");
    expect(doubleLatex).not.toContain("newtxtext");
    expect(doubleLatex).toContain("\\doublespacing");
    const doubleParsed = latexToDocument(doubleLatex, DEFAULT_SETTINGS);
    expect(doubleParsed.settings.fontFamily).toBe("palatino");
    expect(doubleParsed.settings.lineSpacing).toBe("double");

    const plain = documentToLatex(document, settings);
    expect(plain).toContain(`\\setmainfont[${mainFontSpec}]{lmroman10}`);
    expect(plain).not.toContain("newtxtext");
    expect(plain).not.toContain("newpxtext");
    expect(plain).not.toContain("setspace");
    // Space after applies in both modes, so indent mode still sets \parskip.
    expect(plain).toContain("\\setlength{\\parskip}");
    expect(plain).not.toContain("\\usepackage{parskip}");
    const plainParsed = latexToDocument(plain, DEFAULT_SETTINGS);
    expect(plainParsed.settings.fontFamily).toBe("default");
    expect(plainParsed.settings.lineSpacing).toBe("single");
    expect(plainParsed.settings.paragraphSpacing).toBe("indent");
  });

  it("selects the document font family through its package, never a raw font switch", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Family test." }] },
      ],
    };
    const families = [
      { family: "times", packages: "newtxtext,newtxmath" },
      { family: "palatino", packages: "newpxtext,newpxmath" },
    ] as const;
    for (const { family, packages } of families) {
      const latex = documentToLatex(document, { ...settings, fontFamily: family });
      // PAR-23 assertion: the package carries the family and its matching math.
      expect(latex).toContain(`\\usepackage{${packages}}`);
      expect(latex).not.toContain("\\fontfamily");
      // newtxmath and newpxmath redefine amsmath symbols, so the family
      // package has to load after amsmath.
      expect(latex.indexOf(`\\usepackage{${packages}}`)).toBeGreaterThan(
        latex.indexOf("\\usepackage{amsmath,amssymb}"),
      );
      const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
      expect(parsed.settings.fontFamily).toBe(family);
      expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
    }
    // bm adapts to the math fonts loaded before it, so the family package has
    // to precede the formula packages as well.
    const boldMath: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "mathInline", attrs: { latex: "\\bm{x}" } }],
        },
      ],
    };
    const boldLatex = documentToLatex(boldMath, { ...settings, fontFamily: "times" });
    expect(boldLatex).toContain("\\usepackage{bm}");
    expect(boldLatex.indexOf("\\usepackage{newtxtext,newtxmath}")).toBeLessThan(
      boldLatex.indexOf("\\usepackage{bm}"),
    );
  });

  it("drops the old \\setmainfont spelling when importing an export", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Legacy family." }] },
      ],
    };
    const oldExport = documentToLatex(document, { ...settings, fontFamily: "times" })
      .replace("\\usepackage{newtxtext,newtxmath}\n", "")
      .replace(
        "\\usepackage{fontspec}\n",
        `\\usepackage{fontspec}\n\\setmainfont[${mainFontSpec}]{texgyretermes}\n`,
      );
    expect(oldExport).toContain(`\\setmainfont[${mainFontSpec}]{texgyretermes}`);
    const parsed = latexToDocument(oldExport, DEFAULT_SETTINGS);
    expect(parsed.settings.fontFamily).toBe("times");
    expect(parsed.settings.preamble).not.toContain("setmainfont");
    expect(documentToLatex(parsed.document, parsed.settings)).not.toContain("setmainfont");
    // Switching the family off must reach Latin Modern, not keep the stale
    // override from the old source.
    const asDefault = documentToLatex(parsed.document, {
      ...parsed.settings,
      fontFamily: "default",
    });
    expect(asDefault).toContain(`\\setmainfont[${mainFontSpec}]{lmroman10}`);
    expect(asDefault).not.toContain(`\\setmainfont[${mainFontSpec}]{texgyretermes}`);
  });

  it("emits and round-trips two-column layout", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Two columns." }] },
      ],
    };
    const twoColumn: ProjectSettings = { ...settings, columns: "two" };
    const latex = documentToLatex(document, twoColumn);
    // multicols balances the final page; the twocolumn class option cannot.
    expect(latex).toContain("\\documentclass[11pt,a4paper]{article}");
    expect(latex).toContain("\\usepackage{multicol}");
    expect(latex).toContain("\\begin{multicols}{2}\n\nTwo columns.\n\n\\end{multicols}");
    expect(latex).not.toContain("twocolumn");
    expect(latexToDocument(latex, DEFAULT_SETTINGS).settings.columns).toBe("two");

    const singleColumn = documentToLatex(document, { ...settings, columns: "one" });
    expect(singleColumn).toContain("\\documentclass[11pt,a4paper]{article}");
    expect(singleColumn).not.toContain("twocolumn");
    expect(singleColumn).not.toContain("multicol");
    expect(latexToDocument(singleColumn, DEFAULT_SETTINGS).settings.columns).toBe("one");
  });

  it("sets the bibliography inside the columns", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "A citation " },
            { type: "citation", attrs: { key: "knuth1984" } },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, { ...DEFAULT_SETTINGS, columns: "two" });
    const columns = latex.indexOf("\\begin{multicols}{2}");
    const end = latex.indexOf("\\end{multicols}");
    expect(latex.indexOf("\\printbibliography")).toBeGreaterThan(columns);
    expect(latex.indexOf("\\printbibliography")).toBeLessThan(end);
    // The reference list is printed once, inside the last section's columns.
    expect(latex.match(/\\printbibliography/g)).toHaveLength(1);
  });

  it("pins figures and tables in place inside two columns", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        { type: "image", attrs: { path: "assets/images/plot.png" } },
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [{ type: "paragraph", content: [{ type: "text", text: "Cell" }] }],
                },
              ],
            },
          ],
        },
      ],
    };
    // multicols drops floats, so a two-column figure or table is placed [H].
    const twoColumn = documentToLatex(document, { ...DEFAULT_SETTINGS, columns: "two" });
    expect(twoColumn).toContain("\\usepackage{float}");
    expect(twoColumn).toContain("\\begin{figure}[H]");
    expect(twoColumn).toContain("\\begin{table}[H]");
    const parsed = latexToDocument(twoColumn, DEFAULT_SETTINGS).document;
    expect(parsed.content?.[0]?.attrs?.src).toBe("assets/images/plot.png");
    expect(parsed.content?.[1]?.type).toBe("table");

    const oneColumn = documentToLatex(document, DEFAULT_SETTINGS);
    expect(oneColumn).not.toContain("\\usepackage{float}");
    expect(oneColumn).toContain("\\begin{figure}[htbp]");
    expect(oneColumn).toContain("\\begin{table}[htbp]");
  });

  it("pins a figure placed in line with text and scales it to the chosen width", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Anchor." }] },
        {
          type: "image",
          attrs: {
            path: "assets/images/plot.png",
            alt: "plot",
            caption: "Measured plot",
            placement: "inline",
            widthFraction: 0.5,
            // The measured size would print the picture at 375bp; the chosen
            // fraction has to win over it.
            naturalWidth: 500,
            naturalHeight: 300,
          },
        },
        { type: "paragraph", content: [{ type: "text", text: "After." }] },
      ],
    };
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    // "In line with text" is float's [H], and the chosen width is the fraction
    // of the text block the graphic measures to in the PDF.
    expect(latex).toContain("\\usepackage{float}");
    expect(latex).toContain("\\begin{figure}[H]");
    expect(latex).toContain("\\includegraphics[width=0.5\\textwidth]{assets/images/plot.png}");
    expect(latex).not.toContain("375.00bp");
    // A 100% choice is the text block itself, not a fraction of it.
    const fullWidth = documentToLatex(
      {
        type: "doc",
        content: [{ type: "image", attrs: { path: "assets/images/plot.png", widthFraction: 1 } }],
      },
      DEFAULT_SETTINGS,
    );
    expect(fullWidth).toContain("width=\\textwidth");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS).document;
    const image = parsed.content?.[1];
    expect(image?.type).toBe("image");
    expect(image?.attrs?.placement).toBe("inline");
    expect(image?.attrs?.widthFraction).toBe(0.5);
    expect(image?.attrs?.caption).toBe("Measured plot");
    // The parsed source exports the same float option and fraction again.
    expect(documentToLatex(parsed, DEFAULT_SETTINGS)).toBe(latex);
  });

  it("reads a hand-written [H] figure and width fraction back into the model", () => {
    const source = [
      "\\documentclass[a4paper]{article}",
      "\\usepackage{graphicx}",
      "\\usepackage{float}",
      "\\begin{document}",
      "Anchor.",
      "\\begin{figure}[H]",
      "\\centering",
      "\\includegraphics[width=0.25\\textwidth]{assets/images/plot.png}",
      "\\caption{Quarter plot}",
      "\\end{figure}",
      "After.",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS);
    const image = parsed.document.content?.find((node) => node.type === "image");
    expect(image?.attrs?.placement).toBe("inline");
    expect(image?.attrs?.widthFraction).toBe(0.25);
    const exported = documentToLatex(parsed.document, parsed.settings);
    expect(exported).toContain("\\begin{figure}[H]");
    expect(exported).toContain("width=0.25\\textwidth");
  });

  // PAR-60: a crop is trim plus clip in big points. A whole picture writes
  // neither, and the four offsets survive the source round trip exactly.
  it("writes trim and clip only when the picture is cropped", () => {
    const picture = (attrs: Record<string, JSONValue>): SentenceDocument => ({
      type: "doc",
      content: [
        {
          type: "image",
          attrs: {
            src: "asset://crop-probe.png",
            path: "assets/images/crop-probe.png",
            naturalWidth: 100,
            naturalHeight: 100,
            ...attrs,
          },
        },
      ],
    });
    const whole = documentToLatex(picture({}), DEFAULT_SETTINGS);
    expect(whole).not.toContain("trim=");
    expect(whole).not.toContain("clip");
    expect(whole).toContain(
      "\\includegraphics[width=75.00bp]{assets/images/crop-probe.png}",
    );

    // Zero offsets are the whole picture, not a crop.
    const zero = documentToLatex(
      picture({ cropLeft: 0, cropTop: 0, cropRight: 0, cropBottom: 0 }),
      DEFAULT_SETTINGS,
    );
    expect(zero).toBe(whole);

    // trim is left bottom right top. Cropping 20% left and 10% top from a
    // 100x100 picture leaves 80x90, and the width follows the visible picture
    // so it prints at the same 0.75 scale instead of zooming to full width.
    const cropped = documentToLatex(picture({ cropLeft: 20, cropTop: 10 }), DEFAULT_SETTINGS);
    expect(cropped).toContain(
      "\\includegraphics[trim=20 0 0 10,clip,width=60.00bp]{assets/images/crop-probe.png}",
    );
    expect(cropped).not.toContain("width=75.00bp");

    // A chosen width is the width of the cropped picture, and the trim still
    // sits in front of it.
    const half = documentToLatex(
      picture({ widthFraction: 0.5, cropLeft: 20, cropRight: 10 }),
      DEFAULT_SETTINGS,
    );
    expect(half).toContain("\\includegraphics[trim=20 0 10 0,clip,width=0.5\\textwidth]");

    // Cropping can bring an oversized picture inside the text block; the fit
    // check uses the visible size, not the original one.
    const oversized = documentToLatex(
      picture({ naturalWidth: 2400, naturalHeight: 1600, cropLeft: 2000, cropTop: 800 }),
      DEFAULT_SETTINGS,
    );
    expect(oversized).toContain("trim=2000 0 0 800,clip,width=300.00bp");
    expect(oversized).not.toContain("keepaspectratio");
  });

  it("round-trips a picture's crop rectangle", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "image",
          attrs: {
            src: "asset://crop-probe.png",
            path: "assets/images/crop-probe.png",
            naturalWidth: 100,
            naturalHeight: 100,
            cropLeft: 20,
            cropTop: 10,
          },
        },
      ],
    };
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS).document;
    const image = parsed.content?.[0];
    expect(image?.attrs).toMatchObject({ cropLeft: 20, cropTop: 10 });
    expect(image?.attrs?.cropRight).toBeUndefined();
    expect(image?.attrs?.cropBottom).toBeUndefined();
    // LaTeX does not carry the picture's pixel size, so the editor restores
    // the measured size from the visual document before the next export.
    const restored = restoreImageSources(parsed, document);
    expect(documentToLatex(restored, DEFAULT_SETTINGS)).toBe(latex);
  });

  it("reads a hand-written trim into the crop rectangle", () => {
    const source = [
      "\\documentclass[a4paper]{article}",
      "\\usepackage{graphicx}",
      "\\begin{document}",
      "\\begin{figure}[htbp]",
      "\\centering",
      "\\includegraphics[trim=20 0 0 10,clip]{assets/images/crop-probe.png}",
      "\\end{figure}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const image = parsed.content?.find((node) => node.type === "image");
    expect(image?.attrs).toMatchObject({ cropLeft: 20, cropTop: 10 });
    // The trim survives even though the source carries no pixel size.
    expect(documentToLatex(parsed, DEFAULT_SETTINGS)).toContain(
      "\\includegraphics[trim=20 0 0 10,clip]{assets/images/crop-probe.png}",
    );
  });

  it("writes a full-width figure between the column environments", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Before." }] },
        {
          type: "image",
          attrs: { path: "assets/images/wide.png", env: "figure*" },
        },
        { type: "paragraph", content: [{ type: "text", text: "After." }] },
      ],
    };
    // multicols rejects floats, so a spanning figure sits outside its columns.
    const latex = documentToLatex(document, { ...DEFAULT_SETTINGS, columns: "two" });
    expect(latex).toContain(
      "\\begin{multicols}{2}\n\nBefore.\n\n\\end{multicols}\n\n\\begin{figure*}[htbp]",
    );
    expect(latex).toContain("\\end{figure*}\n\n\\begin{multicols}{2}\n\nAfter.\n\n\\end{multicols}");
    // The spanning figure stays a float, so float's [H] package is not needed.
    expect(latex).not.toContain("\\usepackage{float}");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS).document;
    expect(parsed.content?.map((node) => node.type)).toEqual([
      "paragraph",
      "image",
      "paragraph",
    ]);
    expect(parsed.content?.[1]?.attrs?.env).toBe("figure*");
  });

  it("keeps the column setting when there is no text to flow", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph" }],
    };
    const latex = documentToLatex(document, { ...DEFAULT_SETTINGS, columns: "two" });
    // The environment is the only spelling of the setting, so an empty
    // document still carries it; otherwise Apply would read one column back.
    expect(latex).toContain("\\begin{multicols}{2}\n\\end{multicols}");
    expect(latexToDocument(latex, DEFAULT_SETTINGS).settings.columns).toBe("two");
  });

  it("keeps the title, abstract and page numbering outside the columns", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Body text." }] }],
    };
    const latex = documentToLatex(document, {
      ...DEFAULT_SETTINGS,
      title: "Columns",
      abstract: "An abstract spans the page.",
      pageNumberFormat: "roman",
      columns: "two",
    });
    const columns = latex.indexOf("\\begin{multicols}{2}");
    expect(columns).toBeGreaterThan(0);
    expect(latex.indexOf("\\maketitle")).toBeLessThan(columns);
    expect(latex.indexOf("\\begin{abstract}")).toBeLessThan(columns);
    expect(latex.indexOf("\\pagenumbering{roman}")).toBeLessThan(columns);
  });

  it("closes the columns at a section boundary and reopens them", () => {
    const document: SentenceDocument = {
      type: "doc",
      sections: [{ margins: "normal" }, { margins: "wide" }],
      content: [
        { type: "paragraph", content: [{ type: "text", text: "First section." }] },
        { type: "sectionBreak" },
        { type: "paragraph", content: [{ type: "text", text: "Second section." }] },
      ],
    };
    const latex = documentToLatex(document, { ...DEFAULT_SETTINGS, columns: "two" });
    // multicols cannot change geometry mid-environment, so each section gets
    // its own balanced pair of columns.
    expect(latex).toContain(
      "\\begin{multicols}{2}\n\nFirst section.\n\n\\end{multicols}\n\n\\newgeometry{margin=1.5in}\n\n\\begin{multicols}{2}\n\nSecond section.\n\n\\end{multicols}",
    );
    expect(latex).toContain("\\restoregeometry");
    expect(latexToDocument(latex, DEFAULT_SETTINGS).document).toEqual(document);
  });

  it("reads a hand-written multicols source as a two-column document", () => {
    const latex = [
      "\\documentclass{article}",
      "\\usepackage{multicol}",
      "\\begin{document}",
      "\\begin{multicols}{2}",
      "",
      "One paragraph.",
      "",
      "\\end{multicols}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.settings.columns).toBe("two");
    expect(parsed.document.content).toEqual([
      { type: "paragraph", content: [{ type: "text", text: "One paragraph." }] },
    ]);
    expect(documentToLatex(parsed.document, parsed.settings)).toContain(
      "\\begin{multicols}{2}\n\nOne paragraph.\n\n\\end{multicols}",
    );
  });

  it("drops and reports a title local to the multicols environment", () => {
    const latex = [
      "\\documentclass{article}",
      "\\begin{document}",
      "\\begin{multicols}{2}[Local title]",
      "",
      "Text.",
      "",
      "\\end{multicols}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.settings.columns).toBe("two");
    // The heading belongs to the environment, not to the body text.
    expect(parsed.document.content).toEqual([
      { type: "paragraph", content: [{ type: "text", text: "Text." }] },
    ]);
    expect(unrepresentableLatexFeatures(latex)).toContain("a multicols local title");
  });

  it("keeps a multicols sample inside verbatim from selecting two columns", () => {
    const latex = [
      "\\documentclass{article}",
      "\\begin{document}",
      "\\begin{verbatim}",
      "\\begin{multicols}{2}",
      "\\end{multicols}",
      "\\end{verbatim}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.settings.columns).toBe("one");
    expect(parsed.document.content).toEqual([
      {
        type: "codeBlock",
        content: [{ type: "text", text: "\\begin{multicols}{2}\n\\end{multicols}" }],
      },
    ]);
  });

  it("drops the old twocolumn column break definition when multicol supplies it", () => {
    const latex = [
      "\\documentclass{article}",
      "\\usepackage{multicol}",
      "\\def\\columnbreak{\\newpage}",
      "\\begin{document}",
      "\\begin{multicols}{2}",
      "",
      "Before.",
      "",
      "\\columnbreak",
      "",
      "After.",
      "",
      "\\end{multicols}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.settings.columns).toBe("two");
    expect(parsed.settings.preamble).not.toContain("\\def\\columnbreak");
    expect(parsed.document.content?.map((node) => node.type)).toEqual([
      "paragraph",
      "columnBreak",
      "paragraph",
    ]);
  });

  it("reports multicols layouts the visual model cannot hold", () => {
    const source = (begin: string) => {
      const name = begin.match(/^\\begin\{([^}]*)\}/)?.[1] ?? "";
      return [
        "\\documentclass{article}",
        "\\begin{document}",
        begin,
        "",
        "Text.",
        "",
        `\\end{${name}}`,
        "\\end{document}",
      ].join("\n");
    };
    expect(unrepresentableLatexFeatures(source("\\begin{multicols}{2}"))).not.toContain(
      "a hand-written column count",
    );
    expect(unrepresentableLatexFeatures(source("\\begin{multicols}{3}"))).toContain(
      "a hand-written column count",
    );
    expect(unrepresentableLatexFeatures(source("\\begin{multicols*}{2}"))).toContain(
      "an unbalanced multicols environment",
    );
  });

  it("serializes and round-trips per-selection text styles", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Plain " },
            {
              type: "text",
              text: "Times serif",
              marks: [{ type: "fontFamily", attrs: { family: "times" } }],
            },
            { type: "text", text: " and " },
            {
              type: "text",
              text: "sans words",
              marks: [{ type: "fontFamily", attrs: { family: "sans" } }],
            },
            { type: "text", text: " and " },
            {
              type: "text",
              text: "big words",
              marks: [{ type: "fontSize", attrs: { size: "large" } }],
            },
            { type: "text", text: " and " },
            {
              type: "text",
              text: "red words",
              marks: [{ type: "color", attrs: { color: "#c00000" } }],
            },
            { type: "text", text: " and " },
            {
              type: "text",
              text: "marked words",
              marks: [{ type: "highlight", attrs: { color: "#fff3a3" } }],
            },
            { type: "text", text: " and " },
            {
              type: "text",
              text: "bold sans",
              marks: [
                { type: "bold" },
                { type: "fontFamily", attrs: { family: "mono" } },
              ],
            },
            { type: "text", text: "." },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("\\usepackage{xcolor}");
    expect(latex).toContain("{\\sentenceTimes Times serif}");
    expect(latex).toContain("{\\sffamily sans words}");
    expect(latex).toContain("{\\ttfamily \\textbf{bold sans}}");
    expect(latex).toContain("{\\large big words}");
    expect(latex).toContain("{\\color{red} red words}");
    expect(latex).toContain("\\colorbox{yellow}{marked words}");

    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    const texts = parsed.document.content[0]?.content ?? [];
    const marksOf = (text: string) =>
      texts.find((node) => node.text === text)?.marks ?? [];
    expect(marksOf("Times serif")).toContainEqual(
      expect.objectContaining({ type: "fontFamily", attrs: { family: "times" } }),
    );
    expect(marksOf("sans words")).toContainEqual(
      expect.objectContaining({ type: "fontFamily", attrs: { family: "sans" } }),
    );
    expect(marksOf("big words")).toContainEqual(
      expect.objectContaining({ type: "fontSize", attrs: { size: "large" } }),
    );
    expect(marksOf("red words")).toContainEqual(
      expect.objectContaining({ type: "color", attrs: { color: "#c00000" } }),
    );
    expect(marksOf("marked words")).toContainEqual(
      expect.objectContaining({ type: "highlight", attrs: { color: "#fff3a3" } }),
    );
    expect(marksOf("bold sans")).toContainEqual({ type: "bold" });
    expect(marksOf("bold sans")).toContainEqual(
      expect.objectContaining({ type: "fontFamily", attrs: { family: "mono" } }),
    );
    expect(marksOf("Plain ")).toHaveLength(0);

    const plainLatex = documentToLatex(
      {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "Nothing styled." }] },
        ],
      },
      settings,
    );
    expect(plainLatex).not.toContain("xcolor");
  });

  it("serializes visual marks on inline math as compilable LaTeX", () => {
    const exported = (marks: DocumentMark[] | undefined, latex = "x+y") =>
      documentToLatex(
        {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [
                { type: "text", text: "Before " },
                {
                  type: "mathInline",
                  attrs: { latex },
                  ...(marks ? { marks } : {}),
                },
                { type: "text", text: " after." },
              ],
            },
          ],
        },
        settings,
      );

    expect(exported([{ type: "bold" }])).toContain(
      "Before \\(\\boldsymbol{x+y}\\) after.",
    );
    expect(exported([{ type: "italic" }])).toContain(
      "Before \\(\\mathit{x+y}\\) after.",
    );
    expect(exported([{ type: "underline" }])).toContain(
      "Before \\(\\underline{x+y}\\) after.",
    );
    expect(exported([{ type: "strike" }])).toContain(
      "Before \\(\\sout{x+y}\\) after.",
    );
    expect(exported([{ type: "color", attrs: { color: "#c00000" } }])).toContain(
      "Before \\(\\textcolor{red}{x+y}\\) after.",
    );
    expect(exported([{ type: "highlight", attrs: { color: "#fff3a3" } }])).toContain(
      "Before \\(\\colorbox{yellow}{$x+y$}\\) after.",
    );
    expect(exported([{ type: "fontSize", attrs: { size: "large" } }])).toContain(
      "Before {\\large \\(x+y\\)} after.",
    );
    expect(exported([{ type: "fontSize", attrs: { size: "normal" } }])).toContain(
      "Before \\(x+y\\) after.",
    );
    expect(exported([{ type: "fontSize", attrs: { size: "massive" } }])).toContain(
      "Before \\(x+y\\) after.",
    );
    // Two stacked marks follow the same wrap order as text marks: each mark
    // wraps the rendered formula in array order.
    expect(
      exported([
        { type: "bold" },
        { type: "color", attrs: { color: "#c00000" } },
      ]),
    ).toContain("Before \\(\\textcolor{red}{\\boldsymbol{x+y}}\\) after.");
    // Unicode conversion happens before the marks skin the formula.
    expect(exported([{ type: "bold" }], "α=β")).toContain(
      "Before \\(\\boldsymbol{\\alpha=\\beta}\\) after.",
    );
    // Marks with no math spelling leave the formula untouched.
    const unchanged: DocumentMark[] = [
      { type: "fontFamily", attrs: { family: "times" } },
      { type: "link", attrs: { href: "https://example.org" } },
      { type: "code" },
      { type: "allCaps" },
      { type: "smallCaps" },
      { type: "letterSpacing", attrs: { amount: "250" } },
      { type: "superscript" },
      { type: "subscript" },
    ];
    for (const mark of unchanged) {
      expect(exported([mark])).toContain("Before \\(x+y\\) after.");
    }
    // An unmarked formula exports exactly as before.
    expect(exported(undefined)).toContain("Before \\(x+y\\) after.");
    expect(exported([])).toBe(exported(undefined));
  });

  it("loads xcolor for a colour mark on an inline formula", () => {
    for (const mark of [
      { type: "color", attrs: { color: "#c00000" } },
      { type: "highlight", attrs: { color: "#fff3a3" } },
    ] as DocumentMark[]) {
      const latex = documentToLatex(
        {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [{ type: "mathInline", attrs: { latex: "x+y" }, marks: [mark] }],
            },
          ],
        },
        settings,
      );
      expect(latex).toContain("\\usepackage{xcolor}");
    }
  });

  it("serializes and round-trips small caps, all caps and letter spacing", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Small caps " },
            { type: "text", text: "Sentence", marks: [{ type: "smallCaps" }] },
            { type: "text", text: ", all caps " },
            { type: "text", text: "sentence", marks: [{ type: "allCaps" }] },
            { type: "text", text: " and tracked " },
            {
              type: "text",
              text: "words",
              marks: [{ type: "letterSpacing", attrs: { amount: null } }],
            },
            { type: "text", text: " with an amount " },
            {
              type: "text",
              text: "wider",
              marks: [{ type: "letterSpacing", attrs: { amount: "250" } }],
            },
            { type: "text", text: "." },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    // The assertion: each effect writes the command the spec chose.
    expect(latex).toContain("\\textsc{Sentence}");
    expect(latex).toContain("\\MakeUppercase{sentence}");
    expect(latex).toContain("\\textls{words}");
    expect(latex).toContain("\\textls[250]{wider}");
    // XeTeX needs fontspec's LetterSpace because microtype cannot letterspace
    // there; the compatibility definition only travels with a spaced run.
    expect(latex).toContain("\\DeclareRobustCommand{\\textls}");
    expect(latex).toContain("SmallCapsFont=lmromancaps10-regular");
    // hyperref cannot expand \MakeUppercase in a PDF bookmark string.
    expect(latex).toContain("\\pdfstringdefDisableCommands{\\def\\MakeUppercase#1{#1}}");
    // The acceptance: every effect round-trips.
    expect(latexToDocument(latex, DEFAULT_SETTINGS).document).toEqual(document);
  });

  it("keeps the previous preamble when no text effect is used", () => {
    const latex = documentToLatex(
      {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "Plain." }] }],
      },
      settings,
    );
    expect(latex).not.toContain("SmallCapsFont");
    expect(latex).not.toContain("\\textls");
    expect(latex).not.toContain("pdfstringdefDisableCommands");
  });

  it("keeps a footnote's text effects compiling", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "A note" },
            {
              type: "footnote",
              attrs: { text: "see \\textsc{ibid} and \\textls[250]{spaced}" },
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    // The optional amount must not cost the note its argument braces.
    expect(latex).toContain("\\footnote{see \\textsc{ibid} and \\textls[250]{spaced}}");
    expect(latex).toContain("SmallCapsFont=lmromancaps10-regular");
    expect(latex).toContain("\\DeclareRobustCommand{\\textls}");
    expect(latexToDocument(latex, DEFAULT_SETTINGS).document).toEqual(document);
  });

  it("loads xcolor when a formula uses a colour command", () => {
    const latex = documentToLatex(
      {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: "Colour " },
              { type: "mathInline", attrs: { latex: "\\textcolor{red}{x}" } },
            ],
          },
          { type: "mathBlock", attrs: { latex: "\\color{blue} y = 1" } },
        ],
      },
      DEFAULT_SETTINGS,
    );
    expect(latex).toContain("\\usepackage{xcolor}");
    expect(latex).toContain("\\(\\textcolor{red}{x}\\)");

    const plainLatex = documentToLatex(
      {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "mathInline", attrs: { latex: "\\textcolorful{y}" } }],
          },
        ],
      },
      DEFAULT_SETTINGS,
    );
    expect(plainLatex).not.toContain("xcolor");
  });

  it("loads the packages for commands the dialog preview renders", () => {
    const latex = documentToLatex(
      {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "mathInline", attrs: { latex: "\\mathscr{A}" } },
              { type: "mathInline", attrs: { latex: "\\bm{x}" } },
              { type: "mathBlock", attrs: { latex: "\\cancel{x}" } },
            ],
          },
        ],
      },
      DEFAULT_SETTINGS,
    );
    expect(latex).toContain("\\usepackage{mathrsfs}");
    expect(latex).toContain("\\usepackage{bm}");
    expect(latex).toContain("\\usepackage{cancel}");
    expect(latex).toContain("\\(\\mathscr{A}\\)\\(\\bm{x}\\)");

    const mathtoolsLatex = documentToLatex(
      {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "mathInline", attrs: { latex: "\\mathllap{x}y\\coloneqq" } },
              { type: "mathBlock", attrs: { latex: "\\xleftrightarrow{f}" } },
              { type: "mathInline", attrs: { latex: "a\\dblcolon b" } },
              { type: "mathInline", attrs: { latex: "\\overgroup{AB}" } },
              { type: "mathInline", attrs: { latex: "\\xlongequal{d}" } },
              { type: "mathInline", attrs: { latex: "\\xtwoheadleftarrow{d}" } },
              { type: "mathInline", attrs: { latex: "\\coloneq" } },
              { type: "mathInline", attrs: { latex: "\\xLeftarrow{d}" } },
            ],
          },
        ],
      },
      DEFAULT_SETTINGS,
    );
    expect(mathtoolsLatex).toContain("\\usepackage{mathtools}");
    expect(mathtoolsLatex).toContain("\\usepackage{extpfeil}");
    expect(mathtoolsLatex).not.toContain("\\usepackage{extarrows}");
    expect(mathtoolsLatex).toContain(
      "\\providecommand{\\overgroup}[1]{\\overbrace{#1}}",
    );
    expect(mathtoolsLatex).not.toContain("\\usepackage{mathrsfs}");

    const environmentLatex = documentToLatex(
      {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "mathBlock", attrs: { latex: "\\begin{dcases} x & y \\\\ z & w \\end{dcases}" } },
              { type: "mathBlock", attrs: { latex: "\\begin{drcases} x & y \\\\ z & w \\end{drcases}" } },
              { type: "mathBlock", attrs: { latex: "\\begin{matrix*} a & b \\\\ c & d \\end{matrix*}" } },
              { type: "mathBlock", attrs: { latex: "\\begin{CD} A @>f>> B \\end{CD}" } },
            ],
          },
        ],
      },
      DEFAULT_SETTINGS,
    );
    expect(environmentLatex).toContain("\\usepackage{mathtools}");
    expect(environmentLatex).toContain("\\usepackage{amscd}");
    expect(environmentLatex.match(/\\usepackage\{mathtools\}/g)).toHaveLength(1);

    const plainLatex = documentToLatex(
      {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "mathInline", attrs: { latex: "\\bmx{y}\\dblcolonx\\xlongequalx\\overgroupx" } }],
          },
        ],
      },
      DEFAULT_SETTINGS,
    );
    expect(plainLatex).not.toContain("usepackage{bm}");
    expect(plainLatex).not.toContain("usepackage{mathrsfs}");
    expect(plainLatex).not.toContain("usepackage{cancel}");
    expect(plainLatex).not.toContain("usepackage{mathtools}");
    expect(plainLatex).not.toContain("usepackage{extarrows}");
    expect(plainLatex).not.toContain("usepackage{extpfeil}");
    expect(plainLatex).not.toContain("providecommand{\\overgroup}");
    expect(plainLatex).not.toContain("usepackage{amscd}");
  });

  it("generates and parses arXiv paper metadata", () => {
    const paperSettings: ProjectSettings = {
      ...DEFAULT_SETTINGS,
      title: "A reproducible paper",
      author: "Ada Lovelace\nGrace Hopper",
      affiliation: "Analytical Engine Laboratory",
      email: "ada@example.org",
      abstract:
        "We study a reproducible workflow.\n\nIt is easy to submit to arXiv.",
      keywords: "reproducibility, typesetting",
      primaryCategory: "cs.SE",
      crossListCategories: "cs.DL",
      arxivComment: "12 pages, 3 figures",
    };
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 1 },
          content: [{ type: "text", text: "A reproducible paper" }],
        },
        {
          type: "paragraph",
          content: [{ type: "text", text: "Introduction body." }],
        },
      ],
    };
    const latex = documentToLatex(document, paperSettings);
    expect(latex).toContain("\\author{Ada Lovelace \\and Grace Hopper\\\\[7pt]");
    expect(latex).toContain("\\begin{abstract}");
    expect(latex).toContain("\\par");
    expect(latex).toContain("\\keywords{reproducibility, typesetting}");
    expect(latex).toContain("% arXiv primary category: cs.SE");
    expect(latex).toContain("% arXiv cross-list categories: cs.DL");
    expect(latex).toContain("% arXiv comments: 12 pages, 3 figures");
    expect(latex).toContain("% Sentence affiliation: Analytical Engine Laboratory");
    expect(latex).toContain("ada@example.org");
    expect(latex).not.toContain("\\section{A reproducible paper}");

    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.settings.author).toBe("Ada Lovelace\nGrace Hopper");
    expect(parsed.settings.affiliation).toBe("Analytical Engine Laboratory");
    expect(parsed.settings.email).toBe("ada@example.org");
    expect(parsed.settings.abstract).toContain("reproducible workflow");
    expect(parsed.settings.keywords).toBe("reproducibility, typesetting");
    expect(parsed.settings.primaryCategory).toBe("cs.SE");
    expect(parsed.settings.crossListCategories).toBe("cs.DL");
  });

  it("writes image asset paths instead of base64 data URIs", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "image",
          attrs: {
            src: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==",
            alt: "qa test.png",
          },
        },
        {
          type: "image",
          attrs: {
            src: "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
            path: "assets/images/imported-qa-test.png",
            alt: "qa-test.png",
          },
        },
        {
          type: "image",
          attrs: { src: "data:image/png;base64,iVBORw0KGgo==", alt: "" },
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("{assets/images/qa-test.png}");
    expect(latex).toContain("{assets/images/imported-qa-test.png}");
    expect(latex).toContain("{assets/images/image.png}");
    expect(latex).not.toContain("data:");
  });

  it("gives an image a free asset path when its file name is already used", () => {
    expect(uniqueImageAssetPath("qa image #1.png", [])).toBe("assets/images/qa-image--1.png");
    expect(
      uniqueImageAssetPath("qa image #1.png", ["assets/images/qa-image--1.png"]),
    ).toBe("assets/images/qa-image--1-2.png");
    expect(
      uniqueImageAssetPath("qa image #1.png", [
        "assets/images/qa-image--1.png",
        "assets/images/qa-image--1-2.png",
      ]),
    ).toBe("assets/images/qa-image--1-3.png");
    expect(uniqueImageAssetPath("photo.jpeg", ["assets/images/photo.png"])).toBe(
      "assets/images/photo.jpeg",
    );
  });

  it("keeps two images with the same file name apart across a source round trip", () => {
    const red = "data:image/png;base64,red";
    const blue = "data:image/png;base64,blue";
    const document: SentenceDocument = {
      type: "doc",
      content: [
        { type: "image", attrs: { src: red, alt: "qa image #1.png", path: "assets/images/qa-image--1.png" } },
        {
          type: "image",
          attrs: { src: blue, alt: "qa image #1.png", path: "assets/images/qa-image--1-2.png" },
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("{assets/images/qa-image--1.png}");
    expect(latex).toContain("{assets/images/qa-image--1-2.png}");
    const restored = restoreImageSources(
      latexToDocument(latex, DEFAULT_SETTINGS).document,
      document,
    );
    expect(restored.content[0].attrs?.src).toBe(red);
    expect(restored.content[1].attrs?.src).toBe(blue);
  });

  it("writes only a caption the user wrote, never the image file name", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "image",
          attrs: { path: "assets/images/qa-image--1.png", alt: "qa image #1.png" },
        },
        {
          type: "image",
          attrs: {
            path: "assets/images/qa-image--1.png",
            alt: "qa image #1.png",
            caption: "Architecture & flow",
          },
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).not.toContain("\\caption{qa image");
    expect(latex).toContain("\\caption{Architecture \\& flow}");

    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document.content[1].attrs?.caption).toBe("Architecture & flow");
    expect(documentToLatex(parsed.document, settings)).toBe(latex);
  });

  it("keeps an image alt text across a source round trip", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "image",
          attrs: { path: "assets/images/qa-image--1.png", alt: "qa image #1.png" },
        },
        {
          type: "image",
          attrs: {
            path: "assets/images/photo.png",
            alt: "photo.png",
            caption: "Architecture & flow",
          },
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("% Sentence alt: qa image #1.png");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document.content[0].attrs?.alt).toBe("qa image #1.png");
    expect(parsed.document.content[1].attrs?.alt).toBe("photo.png");
    expect(parsed.document.content[1].attrs?.caption).toBe("Architecture & flow");
    expect(documentToLatex(parsed.document, settings)).toBe(latex);
  });

  it("exports an inserted image at the size the page shows", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "image",
          attrs: {
            path: "assets/images/tiny.png",
            naturalWidth: 40,
            naturalHeight: 80,
          },
        },
      ],
    };
    // 40 CSS pixels at 96 dpi are 30bp: the size the editor renders.
    expect(documentToLatex(document, settings)).toContain(
      "\\includegraphics[width=30.00bp]{assets/images/tiny.png}",
    );
  });

  it("caps an oversized image to the text block and the page height", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "image",
          attrs: {
            path: "assets/images/wide.png",
            naturalWidth: 2400,
            naturalHeight: 1600,
          },
        },
      ],
    };
    expect(documentToLatex(document, settings)).toContain(
      "\\includegraphics[width=\\linewidth,height=\\textheight,keepaspectratio]{assets/images/wide.png}",
    );
  });

  it("caps an image to the column width in a two-column document", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "image",
          attrs: {
            path: "assets/images/column-probe.png",
            naturalWidth: 500,
            naturalHeight: 100,
          },
        },
      ],
    };
    const twoColumn: ProjectSettings = { ...settings, columns: "two" };
    // 500 CSS pixels fit the single-column text block but not a ~294 px column.
    expect(documentToLatex(document, twoColumn)).toContain(
      "\\includegraphics[width=\\linewidth,height=\\textheight,keepaspectratio]{assets/images/column-probe.png}",
    );
  });

  it("exports a small image at its natural size inside a two-column column", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "image",
          attrs: {
            path: "assets/images/tiny.png",
            naturalWidth: 40,
            naturalHeight: 80,
          },
        },
      ],
    };
    const twoColumn: ProjectSettings = { ...settings, columns: "two" };
    expect(documentToLatex(document, twoColumn)).toContain(
      "\\includegraphics[width=30.00bp]{assets/images/tiny.png}",
    );
  });

  // PAR-28: the wrap is a wrapfigure with the chosen side and width; an image
  // without a side keeps the plain float the exporter has always written.
  it("wraps a figure around the text only when the toggle is on", () => {
    const wrapped = (wrap: string, wrapWidth: number): SentenceDocument => ({
      type: "doc",
      content: [
        {
          type: "image",
          attrs: {
            path: "assets/images/probe.png",
            naturalWidth: 200,
            naturalHeight: 150,
            caption: "Probe caption",
            wrap,
            wrapWidth,
          },
        },
      ],
    });
    const right = documentToLatex(wrapped("right", 0.4), settings);
    expect(right).toContain("\\usepackage{wrapfig}");
    expect(right).toContain("\\begin{wrapfigure}{r}{0.4\\textwidth}");
    // The caption lives inside the float, between the graphic and \end.
    expect(right.indexOf("\\includegraphics")).toBeLessThan(
      right.indexOf("\\caption{Probe caption}"),
    );
    expect(right.indexOf("\\caption{Probe caption}")).toBeLessThan(
      right.indexOf("\\end{wrapfigure}"),
    );
    expect(right).not.toContain("\\begin{figure}");

    const left = documentToLatex(wrapped("left", 0.33), settings);
    expect(left).toContain("\\begin{wrapfigure}{l}{0.33\\textwidth}");
    expect(left).not.toContain("\\begin{wrapfigure}{r}");
  });

  it("keeps an unwrapped figure byte-identical to the plain float", () => {
    const attrs = {
      path: "assets/images/probe.png",
      naturalWidth: 200,
      naturalHeight: 150,
      caption: "Probe caption",
    };
    const plain: SentenceDocument = { type: "doc", content: [{ type: "image", attrs }] };
    // Turning the control off leaves the old float behind, byte for byte: a
    // figure without a side writes no wrap markup at all.
    const off: SentenceDocument = {
      type: "doc",
      content: [{ type: "image", attrs: { ...attrs, wrap: "", wrapWidth: 0.4 } }],
    };
    const latex = documentToLatex(plain, settings);
    expect(documentToLatex(off, settings)).toBe(latex);
    expect(latex).not.toContain("wrapfig");
    expect(latex).toContain(
      [
        "\\begin{figure}[htbp]",
        "\\centering",
        "\\includegraphics[width=150.00bp]{assets/images/probe.png}",
        "\\caption{Probe caption}",
        "\\end{figure}",
      ].join("\n"),
    );
  });

  it("round-trips a wrapped figure's side and width", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "image",
          attrs: {
            path: "assets/images/probe.png",
            src: "assets/images/probe.png",
            alt: "probe",
            naturalWidth: 200,
            naturalHeight: 150,
            caption: "Probe caption",
            wrap: "left",
            wrapWidth: 0.5,
          },
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    const image = parsed.document.content?.[0];
    expect(image?.attrs).toMatchObject({
      src: "assets/images/probe.png",
      caption: "Probe caption",
      wrap: "left",
      wrapWidth: 0.5,
    });
    // Carrying the measured size back over the source sync keeps the export on
    // the same bytes; the LaTeX itself has no place for pixel dimensions.
    const restored = restoreImageSources(parsed.document, document);
    expect(documentToLatex(restored, settings)).toBe(latex);
  });

  it("keeps a plain figure in a two-column document even with a wrap set", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "image",
          attrs: {
            path: "assets/images/probe.png",
            naturalWidth: 200,
            naturalHeight: 150,
            wrap: "right",
            wrapWidth: 0.4,
          },
        },
      ],
    };
    // multicols rejects floats, so the columns path keeps the pinned plain
    // figure and never loads wrapfig.
    const latex = documentToLatex(document, { ...settings, columns: "two" });
    expect(latex).not.toContain("wrapfig");
    expect(latex).toContain("\\begin{figure}[H]");
  });

  it("keeps a wrapped figure plain inside a list or a quote", () => {
    const image: DocumentNode = {
      type: "image",
      attrs: {
        path: "assets/images/probe.png",
        naturalWidth: 200,
        naturalHeight: 150,
        wrap: "right",
        wrapWidth: 0.4,
      },
    };
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [
                { type: "paragraph", content: [{ type: "text", text: "Item." }] },
                image,
              ],
            },
          ],
        },
        { type: "blockquote", content: [image] },
      ],
    };
    // wrapfig cannot break a list or a quote, so a figure stored there keeps
    // the plain float and the package line stays out of the preamble.
    const latex = documentToLatex(document, settings);
    expect(latex).not.toContain("wrapfig");
    expect((latex.match(/\\begin\{figure\}/g) ?? []).length).toBe(2);
  });

  it("keeps a hand-written wrapfigure the model cannot spell verbatim", () => {
    const block = (opening: string) =>
      [
        `\\begin{wrapfigure}${opening}`,
        "\\includegraphics{assets/images/probe.png}",
        "\\caption{Probe}",
        "\\end{wrapfigure}",
      ].join("\n");
    // The line count and overhang of wrapfig's full form, and a width the
    // control cannot show, have no model to land on: the block is kept as
    // written instead of being silently rewritten to the exporter's shape.
    for (const opening of ["[12]{r}[2pt]{0.4\\textwidth}", "{r}{0.9\\textwidth}"]) {
      const source = ["\\begin{document}", block(opening), "\\end{document}"].join("\n");
      const parsed = latexToDocument(source, DEFAULT_SETTINGS, true).document;
      expect(parsed.content?.[0]?.type).toBe("rawLatex");
      expect(documentToLatex(parsed, DEFAULT_SETTINGS)).toContain(block(opening));
    }
  });

  // PAR-61: a rotated picture carries graphicx's angle=; an upright picture
  // (0 or a full turn) writes no angle at all.
  it("writes angle= only for a rotated picture and normalizes a full turn away", () => {
    const figure = (rotation: number | string | undefined): SentenceDocument => ({
      type: "doc",
      content: [
        {
          type: "image",
          attrs: {
            path: "assets/images/probe.png",
            naturalWidth: 200,
            naturalHeight: 150,
            ...(rotation === undefined ? {} : { rotation }),
          },
        },
      ],
    });
    // 200 CSS px are 150bp; the angle follows the sizing options.
    expect(documentToLatex(figure(90), settings)).toContain(
      "\\includegraphics[width=150.00bp,angle=90]{assets/images/probe.png}",
    );
    const upright = documentToLatex(figure(0), settings);
    expect(upright).not.toContain("angle=");
    expect(documentToLatex(figure(360), settings)).toBe(upright);
    expect(documentToLatex(figure(undefined), settings)).toBe(upright);
    // A string from an HTML reload and a negative or over-turned angle fold to
    // the same orientation.
    expect(documentToLatex(figure("90"), settings)).toContain("angle=90");
    expect(documentToLatex(figure(-90), settings)).toContain("angle=270");
    expect(documentToLatex(figure(450), settings)).toContain("angle=90");
    // Without a size the option clause is exactly the idiom.
    const bare: SentenceDocument = {
      type: "doc",
      content: [{ type: "image", attrs: { src: "figure.pdf", alt: "figure", rotation: 90 } }],
    };
    expect(documentToLatex(bare, settings)).toContain("\\includegraphics[angle=90]{figure.pdf}");
  });

  it("round-trips a rotated picture's angle and drops a full turn", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "image",
          attrs: {
            path: "assets/images/probe.png",
            src: "assets/images/probe.png",
            alt: "probe",
            naturalWidth: 200,
            naturalHeight: 150,
            caption: "Rotated probe",
            rotation: 90,
          },
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("angle=90");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    const image = parsed.document.content?.[0];
    expect(image?.attrs).toMatchObject({
      src: "assets/images/probe.png",
      caption: "Rotated probe",
      rotation: 90,
    });
    const restored = restoreImageSources(parsed.document, document);
    expect(documentToLatex(restored, settings)).toBe(latex);

    // 0 and 360 in the source are the upright picture: no rotation survives
    // and the export writes no angle option.
    const figureSource = (options: string) =>
      [
        "\\documentclass{article}",
        "\\begin{document}",
        "\\begin{figure}[htbp]",
        "\\centering",
        options
          ? `\\includegraphics[${options}]{assets/images/probe.png}`
          : "\\includegraphics{assets/images/probe.png}",
        "\\end{figure}",
        "\\end{document}",
        "",
      ].join("\n");
    for (const angle of ["0", "360"]) {
      const parsedUpright = latexToDocument(
        figureSource(`width=0.5\\textwidth,angle=${angle}`),
        DEFAULT_SETTINGS,
      ).document;
      expect(parsedUpright.content?.[0]?.attrs?.rotation).toBeUndefined();
      expect(documentToLatex(parsedUpright, DEFAULT_SETTINGS)).not.toContain("angle=");
      expect(documentToLatex(parsedUpright, DEFAULT_SETTINGS)).toBe(
        documentToLatex(
          latexToDocument(figureSource("width=0.5\\textwidth"), DEFAULT_SETTINGS).document,
          DEFAULT_SETTINGS,
        ),
      );
    }
    // A plus sign and scientific notation are the same numeric angle; a token
    // with trailing letters is not a number the exporter wrote.
    const parsedAngle = (options: string) =>
      latexToDocument(figureSource(options), DEFAULT_SETTINGS).document.content?.[0]?.attrs
        ?.rotation;
    expect(parsedAngle("angle=+90")).toBe(90);
    expect(parsedAngle("angle=1e2")).toBe(100);
    expect(parsedAngle("angle=90deg")).toBeUndefined();
  });

  it("rotates an inline picture inside a paragraph and keeps it on round-trip", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Before " },
            {
              type: "inlineImage",
              attrs: { path: "assets/images/icon.png", alt: "icon", rotation: 180 },
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("\\includegraphics[height=1.5em,angle=180]{assets/images/icon.png}");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS).document.content?.[0];
    const inline = parsed?.content?.find((child) => child.type === "inlineImage");
    expect(inline?.attrs).toMatchObject({ src: "assets/images/icon.png", rotation: 180 });
  });

  it("rotates a wrapped picture and a captioned cell picture on round-trip", () => {
    const wrapped: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "image",
          attrs: {
            path: "assets/images/probe.png",
            src: "assets/images/probe.png",
            alt: "probe",
            naturalWidth: 200,
            naturalHeight: 150,
            caption: "Probe caption",
            wrap: "left",
            wrapWidth: 0.5,
            rotation: 270,
          },
        },
      ],
    };
    const wrappedLatex = documentToLatex(wrapped, settings);
    expect(wrappedLatex).toContain("\\begin{wrapfigure}{l}{0.5\\textwidth}");
    expect(wrappedLatex).toContain("angle=270");
    const wrappedParsed = latexToDocument(wrappedLatex, DEFAULT_SETTINGS);
    expect(wrappedParsed.document.content?.[0]?.attrs).toMatchObject({
      rotation: 270,
      wrap: "left",
      wrapWidth: 0.5,
    });
    const wrappedRestored = restoreImageSources(wrappedParsed.document, wrapped);
    expect(documentToLatex(wrappedRestored, settings)).toBe(wrappedLatex);

    const cell: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [
                    {
                      type: "image",
                      attrs: {
                        src: "assets/images/cell.png",
                        alt: "cell image",
                        caption: "CELL CAPTION",
                        rotation: 90,
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const cellLatex = documentToLatex(cell, settings);
    expect(cellLatex).toContain("\\includegraphics[angle=90]{assets/images/cell.png}");
    const cellParsed = latexToDocument(cellLatex, settings).document;
    const cellImage = cellParsed.content?.[0]?.content?.[0]?.content?.[0]?.content?.[0];
    expect(cellImage?.attrs).toMatchObject({
      src: "assets/images/cell.png",
      rotation: 90,
    });
    expect(documentToLatex(cellParsed, settings)).toBe(cellLatex);
  });

  it("keeps an inline image inside a heading and its title intact", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 2 },
          content: [
            { type: "text", text: "Draf" },
            {
              type: "inlineImage",
              attrs: {
                path: "assets/images/icon.png",
                alt: "icon.png",
                naturalWidth: 120,
                naturalHeight: 60,
              },
            },
            { type: "text", text: "ting with constraints" },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("\\subsection{Draf\\includegraphics");

    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document.content).toHaveLength(1);
    const heading = parsed.document.content[0];
    expect(heading.type).toBe("heading");
    expect(heading.attrs?.level).toBe(2);
    const image = heading.content?.find((node) => node.type === "inlineImage");
    expect(image?.attrs?.path).toBe("assets/images/icon.png");
    expect(image?.attrs?.alt).toBe("icon.png");
    expect(
      heading.content
        ?.filter((node) => node.type === "text")
        .map((node) => node.text)
        .join(""),
    ).toBe("Drafting with constraints");
    expect(documentToLatex(parsed.document, settings)).toContain("\\subsection{Draf");
  });

  it("keeps an inline image inside its paragraph", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "SPLIT BEFORE." },
            {
              type: "inlineImage",
              attrs: {
                src: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==",
                alt: "mid paragraph.png",
                path: "assets/images/mid-paragraph.png",
              },
            },
            { type: "text", text: " SPLIT AFTER." },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).not.toContain("\\begin{figure}");
    expect(latex).toContain(
      "SPLIT BEFORE.\\includegraphics[height=1.5em]{assets/images/mid-paragraph.png}% Sentence alt: mid paragraph.png\n SPLIT AFTER.",
    );

    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document.content).toHaveLength(1);
    const paragraph = parsed.document.content[0];
    expect(paragraph.type).toBe("paragraph");
    const image = paragraph.content?.find((node) => node.type === "inlineImage");
    expect(image?.attrs?.path).toBe("assets/images/mid-paragraph.png");
    expect(image?.attrs?.alt).toBe("mid paragraph.png");
    expect(documentToLatex(parsed.document, settings)).toBe(latex);
  });

  it("sizes an inline image to the 1.5em line height it is drawn at", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "MID " },
            {
              type: "inlineImage",
              attrs: {
                path: "assets/images/mid.png",
                alt: "mid.png",
                naturalWidth: 40,
                naturalHeight: 80,
              },
            },
            { type: "text", text: " MID" },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain(
      "MID \\includegraphics[width=\\linewidth,height=1.5em,keepaspectratio]{assets/images/mid.png}% Sentence alt: mid.png\n MID",
    );

    const small: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "inlineImage",
              attrs: { path: "assets/images/icon.png", naturalWidth: 10, naturalHeight: 10 },
            },
          ],
        },
      ],
    };
    expect(documentToLatex(small, settings)).toContain(
      "\\includegraphics[width=7.50bp]{assets/images/icon.png}",
    );
  });

  it("keeps packages and macros typed into the preamble through a sync", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Before." }] }],
    };
    const base = documentToLatex(document, settings);
    const edited = base
      .replace(
        "\\begin{document}",
        "\\usepackage{amsthm}\n\\newcommand{\\ZXMACRO}{ZXMACRO EXPANDS}\n\\begin{document}",
      )
      .replace(
        "\\end{document}",
        "\nZXPREAMBLE use \\ZXMACRO{} here.\n\\end{document}",
      );

    const parsed = latexToDocument(edited, settings);
    // The macro call becomes the text it prints instead of an escaped literal.
    expect(documentPlainText(parsed.document)).toContain(
      "ZXPREAMBLE use ZXMACRO EXPANDS here.",
    );
    expect(parsed.settings.preamble).toContain("\\usepackage{amsthm}");
    expect(parsed.settings.preamble).toContain(
      "\\newcommand{\\ZXMACRO}{ZXMACRO EXPANDS}",
    );

    const regenerated = documentToLatex(parsed.document, parsed.settings);
    const preamble = regenerated.split("\\begin{document}")[0];
    expect(preamble).toContain("\\usepackage{amsthm}");
    expect(preamble).toContain("\\newcommand{\\ZXMACRO}{ZXMACRO EXPANDS}");
    expect(regenerated).not.toContain("\\textbackslash{}ZXMACRO");

    // A second round trip neither drops the lines nor duplicates them.
    const again = latexToDocument(regenerated, parsed.settings);
    expect(again.settings.preamble).toBe(parsed.settings.preamble);
    expect(documentToLatex(again.document, again.settings)).toBe(regenerated);
  });

  it("keeps a renderable source when a document is synchronized from LaTeX", () => {
    const previous: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "image",
          attrs: {
            src: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==",
            path: "assets/images/qa-image--1.png",
            alt: "qa image #1.png",
            naturalWidth: 120,
            naturalHeight: 60,
          },
        },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Mid " },
            {
              type: "inlineImage",
              attrs: {
                src: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==",
                path: "assets/images/mid.png",
                alt: "mid.png",
              },
            },
          ],
        },
      ],
    };
    const parsed = latexToDocument(documentToLatex(previous, settings), DEFAULT_SETTINGS);
    expect(parsed.document.content[0].attrs?.src).toBe("assets/images/qa-image--1.png");
    const paragraph = parsed.document.content[1];
    expect(paragraph.content?.[1].attrs?.src).toBe("assets/images/mid.png");

    const restored = restoreImageSources(parsed.document, previous);
    expect(restored.content[0].attrs?.src).toBe("data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==");
    // The measure is not in the LaTeX, so the sync has to carry it over or the
    // figure would print at a different size after an apply.
    expect(restored.content[0].attrs?.naturalWidth).toBe(120);
    expect(restored.content[0].attrs?.naturalHeight).toBe(60);
    expect(restored.content[1].content?.[1].attrs?.src).toBe(
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==",
    );
    // The paths that LaTeX and the export pipeline rely on stay untouched.
    expect(restored.content[0].attrs?.path).toBe("assets/images/qa-image--1.png");
    expect(restored.content[1].content?.[1].attrs?.path).toBe("assets/images/mid.png");

    // A second synchronization starts from the restored document, so the
    // source paths still have to resolve to the same rendered images.
    const second = restoreImageSources(
      latexToDocument(documentToLatex(restored, settings), DEFAULT_SETTINGS).document,
      restored,
    );
    expect(second.content[0].attrs?.src).toBe("data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==");
    expect(second.content[1].content?.[1].attrs?.src).toBe(
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==",
    );
  });

  it("keeps the committed PAR-18 fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-18");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    expect(latexToDocument(tex, saved.settings).document).toEqual(saved.document);
    // PAR-18 assertion: the float placement option and the width fraction are
    // both present in the source.
    expect(tex).toContain("\\begin{figure}[H]");
    expect(tex).toContain("width=0.5\\textwidth");
  });
});

describe("document statistics", () => {
  it("counts words across block and inline nodes", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "One two three" }],
        },
        {
          type: "heading",
          attrs: { level: 1 },
          content: [{ type: "text", text: "Four five" }],
        },
      ],
    };
    expect(countWords(document)).toBe(5);
  });

  it("counts front matter, characters, paragraphs and reading time from the model", () => {
    const saved = JSON.parse(
      readFileSync(resolve(process.cwd(), "qa", "fixtures", "PAR-65", "sentence.json"), "utf8"),
    ) as { document: SentenceDocument; settings: ProjectSettings };
    const stats = documentStatistics(saved.document, saved.settings);
    expect(stats).toEqual({
      pages: 1,
      words: 57,
      charactersWithSpaces: 367,
      charactersNoSpaces: 311,
      paragraphs: 2,
      readingTimeMinutes: 1,
    });
    expect(countWords(saved.document, saved.settings)).toBe(57);
  });

  it("keeps the committed PAR-65 fixture in step with the exporter and leaves .tex unchanged", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-65");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    const before = documentToLatex(saved.document, saved.settings);
    expect(before).toBe(tex);
    const restored = latexToDocument(tex, saved.settings);
    expect(restored.document).toEqual(saved.document);
    expect(documentToLatex(restored.document, restored.settings)).toBe(tex);
    // PAR-65 assertion: reading the statistics leaves the export byte-identical.
    const stats = documentStatistics(saved.document, saved.settings);
    expect(stats.words).toBeGreaterThan(0);
    expect(documentToLatex(saved.document, saved.settings)).toBe(before);
  });

  it("counts a title heading once and adds reading time at 200 words per minute", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 1 },
          content: [{ type: "text", text: "Shared Title" }],
        },
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: Array.from({ length: 201 }, (_, index) => `w${index}`).join(" "),
            },
          ],
        },
      ],
    };
    const stats = documentStatistics(document, { ...DEFAULT_SETTINGS, title: "Shared Title" });
    expect(stats.words).toBe(203);
    expect(stats.paragraphs).toBe(1);
    expect(stats.readingTimeMinutes).toBe(2);
    expect(READING_WORDS_PER_MINUTE).toBe(200);
    expect(
      documentStatistics(
        { type: "doc", content: [] },
        { ...DEFAULT_SETTINGS, title: "" },
      ).readingTimeMinutes,
    ).toBe(0);
  });

  it("counts explicit page breaks and honours a measured page count", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "First page." }] },
        { type: "pageBreak" },
        { type: "paragraph", content: [{ type: "text", text: "Second page." }] },
      ],
    };
    const settings = { ...DEFAULT_SETTINGS, title: "" };
    expect(documentStatistics(document, settings).pages).toBe(2);
    expect(estimateDocumentPages(document, settings)).toBe(2);
    expect(documentStatistics(document, settings, 5).pages).toBe(5);
    expect(documentStatistics(document, settings).words).toBe(4);
  });

  it("keeps blank pages for consecutive breaks and measures front matter", () => {
    const breaks: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "One." }] },
        { type: "pageBreak" },
        { type: "pageBreak" },
        { type: "paragraph", content: [{ type: "text", text: "Two." }] },
      ],
    };
    const settings = { ...DEFAULT_SETTINGS, title: "" };
    expect(estimateDocumentPages(breaks, settings)).toBe(3);

    const longAbstract = Array.from({ length: 700 }, (_, index) => `abstract${index}`).join(" ");
    const withAbstractSettings = {
      ...DEFAULT_SETTINGS,
      title: "Paper Title",
      abstract: longAbstract,
    };
    const body: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Body text." }] }],
    };
    expect(estimateDocumentPages(body, withAbstractSettings)).toBeGreaterThan(1);
    expect(documentStatistics(body, withAbstractSettings).pages).toBeGreaterThan(1);

    // The repeated title H1 folds into \maketitle alongside the front matter.
    const withTitleHeading: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 1 },
          content: [{ type: "text", text: "Paper Title" }],
        },
        { type: "paragraph", content: [{ type: "text", text: "Body text." }] },
      ],
    };
    expect(estimateDocumentPages(withTitleHeading, withAbstractSettings)).toBe(
      estimateDocumentPages(body, withAbstractSettings),
    );
  });

  it("ignores visual-only comment marks when counting", () => {
    const plain: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Visible text." }] }],
    };
    const commented: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              marks: [{ type: "comment", attrs: { markId: "c1" } }],
              text: "Visible text.",
            },
          ],
        },
      ],
    };
    expect(documentStatistics(commented, DEFAULT_SETTINGS)).toEqual(
      documentStatistics(plain, DEFAULT_SETTINGS),
    );
  });
});

describe("paragraph spacing (Word-style points)", () => {
  const doc: SentenceDocument = {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "One." }] }],
  };
  const base: ProjectSettings = { ...DEFAULT_SETTINGS, paragraphSpacing: "gap", paragraphSpaceAfter: 10 };

  it("emits parskip in points and no indent in gap mode", () => {
    const latex = documentToLatex(doc, base);
    expect(latex).toContain("\\setlength{\\parskip}{10.0pt plus 2pt}");
    expect(latex).not.toContain("\\setlength{\\parindent}");
  });

  it("keeps the indent in indent mode and still honours Space after", () => {
    const latex = documentToLatex(doc, { ...base, paragraphSpacing: "indent", paragraphSpaceAfter: 24 });
    expect(latex).toContain("\\setlength{\\parskip}{24.0pt plus 2pt}");
    expect(latex).toContain("\\setlength{\\parindent}{1.5em}");
  });

  it("round-trips the Space after value", () => {
    const latex = documentToLatex(doc, { ...base, paragraphSpaceAfter: 18 });
    expect(latexToDocument(latex, DEFAULT_SETTINGS).settings.paragraphSpaceAfter).toBe(18);
  });
});

describe("per-paragraph spacing", () => {
  it("emits \\vspace* for one paragraph and parses it back onto that paragraph", () => {
    const doc: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "First." }] },
        { type: "paragraph", attrs: { spaceAfter: 24 }, content: [{ type: "text", text: "Second." }] },
      ],
    };
    const latex = documentToLatex(doc, DEFAULT_SETTINGS);
    expect(latex).toContain("\\vspace*{24.0pt}");
    expect((latex.match(/\\vspace\*\{/g) ?? []).length).toBe(1);

    const back = latexToDocument(latex, DEFAULT_SETTINGS);
    const paragraphs = (back.document.content ?? []).filter((node) => node.type === "paragraph");
    expect(paragraphs[0]?.attrs?.spaceAfter ?? 0).toBe(0);
    expect(paragraphs[1]?.attrs?.spaceAfter).toBe(24);
  });
});

describe("group dialog launchers (PAR-26)", () => {
  // Space before is the value the Paragraph dialog and the inline control
  // share; the dialog writes it through the same per-paragraph attribute.
  const doc: SentenceDocument = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        attrs: { spaceBefore: 18 },
        content: [{ type: "text", text: "Space before." }],
      },
      { type: "paragraph", content: [{ type: "text", text: "Body." }] },
    ],
  };

  it("writes the dialog's Space before as the inline control's \\vspace*", () => {
    const latex = documentToLatex(doc, DEFAULT_SETTINGS);
    expect(latex).toContain("\\vspace*{18.0pt}");
    expect((latex.match(/\\vspace\*\{18\.0pt\}/g) ?? []).length).toBe(1);
  });

  it("round-trips Space before, so cancelling leaves the .tex byte-identical", () => {
    const latex = documentToLatex(doc, DEFAULT_SETTINGS);
    expect(latexToDocument(latex, DEFAULT_SETTINGS).document).toEqual(doc);
    // A cancelled dialog never touches the model, so the exporter sees the
    // same input and writes the same bytes.
    expect(documentToLatex(doc, DEFAULT_SETTINGS)).toBe(latex);
  });
});

describe("keep with next and widow/orphan control", () => {
  const heading = (attrs: Record<string, JSONValue>): DocumentNode => ({
    type: "heading",
    attrs: { level: 1, ...attrs },
    content: [{ type: "text", text: "Intro" }],
  });
  const paragraph = (
    text: string,
    attrs?: Record<string, JSONValue>,
  ): DocumentNode => ({
    type: "paragraph",
    ...(attrs ? { attrs } : {}),
    content: [{ type: "text", text }],
  });

  it("emits no page-break commands or package for an ordinary document", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [heading({}), paragraph("Plain text.")],
    };
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latex).not.toContain("\\needspace");
    expect(latex).not.toContain("\\nopagebreak");
    expect(latex).not.toContain("\\widowpenalty");
    expect(latex).not.toContain("\\clubpenalty");
    expect(latex).not.toContain("\\usepackage{needspace}");
  });

  it("reserves room before a heading and forbids a break after it", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [heading({ keepWithNext: true }), paragraph("Following text.")],
    };
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latex).toContain("\\usepackage{needspace}");
    expect(latex).toContain("\\needspace{3\\baselineskip}\\section{Intro}");
    expect(latex).toContain("\\nopagebreak[4]");
    expect((latex.match(/\\needspace/g) ?? []).length).toBe(1);
    expect((latex.match(/\\nopagebreak\[4\]/g) ?? []).length).toBe(1);
  });

  it("keeps a paragraph with the next one through \\nopagebreak only", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        paragraph("Opening sentence.", { keepWithNext: true }),
        paragraph("Following text."),
      ],
    };
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latex).toContain("Opening sentence.\n\n\\nopagebreak[4]");
    expect(latex).not.toContain("\\needspace");
    // Only the property's own command is new; the paragraph itself is unchanged.
    expect(latex).toContain("\\nopagebreak[4]\n\nFollowing text.");
  });

  it("scopes the widow/orphan penalties to their paragraph", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        paragraph("Kept line.", { widowOrphanControl: true }),
        paragraph("Ordinary line."),
      ],
    };
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latex).toContain(
      "{\\widowpenalty=10000\\clubpenalty=10000\nKept line.\n\\par}",
    );
    // The next paragraph is outside the group, so the penalties do not leak.
    expect(latex).toContain("\\par}\n\nOrdinary line.");
    expect((latex.match(/\\widowpenalty/g) ?? []).length).toBe(1);
    expect((latex.match(/\\clubpenalty/g) ?? []).length).toBe(1);
  });

  it("keeps widow/orphan control inside an alignment group", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        paragraph("Centered line.", { textAlign: "center", widowOrphanControl: true }),
      ],
    };
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latex).toContain(
      "{\\centering\n\\widowpenalty=10000\\clubpenalty=10000\nCentered line.\n\\par}",
    );
  });

  it("round-trips both properties on headings and paragraphs", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        heading({ level: 2, keepWithNext: true, widowOrphanControl: true }),
        paragraph("Following text."),
        paragraph("Kept line.", { keepWithNext: true }),
        paragraph("Centered and kept.", {
          textAlign: "center",
          widowOrphanControl: true,
        }),
        paragraph("Ordinary line."),
      ],
    };
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latexToDocument(latex, DEFAULT_SETTINGS).document).toEqual(document);
    // The editor's tolerant fallback reads its own source the same way.
    expect(latexToDocument(latex, DEFAULT_SETTINGS, true).document).toEqual(document);
  });

  it("keeps Space after with a kept paragraph through the round trip", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        paragraph("Kept line.", { keepWithNext: true, spaceAfter: 24 }),
        paragraph("Ordinary line."),
      ],
    };
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    // The penalty sits right after the paragraph, before its trailing space,
    // so neither the break nor the Space after is lost.
    expect(latex).toContain("Kept line.\n\n\\nopagebreak[4]\n\n\\vspace*{24.0pt}");
    expect(latexToDocument(latex, DEFAULT_SETTINGS).document).toEqual(document);
    expect(latexToDocument(latex, DEFAULT_SETTINGS, true).document).toEqual(document);
  });

  it("reports a hand-written keep-with-next length but accepts its own", () => {
    const source = [
      "\\begin{document}",
      "\\needspace{2\\baselineskip}",
      "\\section{Intro}",
      "Text.",
      "\\end{document}",
    ].join("\n");
    expect(unrepresentableLatexFeatures(source)).toContain(
      "a hand-written keep-with-next length",
    );

    const document: SentenceDocument = {
      type: "doc",
      content: [heading({ keepWithNext: true }), paragraph("Following text.")],
    };
    expect(unrepresentableLatexFeatures(documentToLatex(document, DEFAULT_SETTINGS))).toEqual([]);
  });
});

describe("paragraph borders and shading", () => {
  const shaded: SentenceDocument = {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "Plain." }] },
      {
        type: "paragraph",
        attrs: { shaded: true },
        content: [{ type: "text", text: "Shaded." }],
      },
    ],
  };

  it("wraps a shaded paragraph in one sentencebox environment with token arguments", () => {
    const latex = documentToLatex(shaded, DEFAULT_SETTINGS);
    expect(latex).toContain("\\begin{sentencebox}{sentenceShade}{sentenceShade}");
    expect(latex).toContain("\\end{sentencebox}");
    expect((latex.match(/\\begin\{sentencebox\}/g) ?? []).length).toBe(1);
    // The tokens are defined once in the preamble, and the body never carries
    // a literal colour value.
    expect(latex).toContain("\\providecolor{sentenceShade}{gray}{0.93}");
    expect(latex).toContain("\\usepackage{xcolor}");
    expect(latex).toContain("\\usepackage{framed}");
    // framed splits the box across pages; a minipage would clip a long one.
    expect(latex).toContain("\\MakeFramed");
    expect(latex).not.toMatch(/#[0-9a-fA-F]{6}/);
  });

  it("uses the frame token for a border and both tokens for a full box", () => {
    const bordered = documentToLatex(
      {
        type: "doc",
        content: [
          {
            type: "paragraph",
            attrs: { bordered: true },
            content: [{ type: "text", text: "Bordered." }],
          },
        ],
      },
      DEFAULT_SETTINGS,
    );
    expect(bordered).toContain("\\begin{sentencebox}{sentencePaper}{sentenceFrame}");

    const both = documentToLatex(
      {
        type: "doc",
        content: [
          {
            type: "paragraph",
            attrs: { shaded: true, bordered: true },
            content: [{ type: "text", text: "Boxed." }],
          },
        ],
      },
      DEFAULT_SETTINGS,
    );
    expect(both).toContain("\\begin{sentencebox}{sentenceShade}{sentenceFrame}");
  });

  it("round-trips shading, borders and the alignment inside the box", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { shaded: true },
          content: [{ type: "text", text: "Shaded." }],
        },
        {
          type: "paragraph",
          attrs: { bordered: true },
          content: [{ type: "text", text: "Bordered." }],
        },
        {
          type: "paragraph",
          attrs: { shaded: true, bordered: true },
          content: [{ type: "text", text: "Both." }],
        },
        {
          type: "paragraph",
          attrs: { textAlign: "center", shaded: true },
          content: [{ type: "text", text: "Centred and shaded." }],
        },
      ],
    };
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    const back = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(back.document).toEqual(document);
    // The generated token block belongs to the exporter, not to the project.
    expect(back.settings.preamble).toBe("");
  });

  it("recolours every box with the token and keeps a project's own definition", () => {
    const themed = {
      ...DEFAULT_SETTINGS,
      preamble: "\\definecolor{sentenceShade}{gray}{0.75}",
    };
    const latex = documentToLatex(shaded, themed);
    // \providecolor only fills in a token the project has not defined; the
    // project line comes later and wins.
    expect(latex.indexOf("\\definecolor{sentenceShade}")).toBeGreaterThan(
      latex.indexOf("\\providecolor{sentenceShade}"),
    );
    const back = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(back.settings.preamble).toContain("\\definecolor{sentenceShade}{gray}{0.75}");
    expect(documentToLatex(back.document, back.settings)).toContain(
      "\\definecolor{sentenceShade}{gray}{0.75}",
    );
  });

  it("keeps a boxed paragraph in a list item and in a quote", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  attrs: { shaded: true },
                  content: [{ type: "text", text: "Shaded item." }],
                },
              ],
            },
          ],
        },
        {
          type: "blockquote",
          content: [
            { type: "paragraph", content: [{ type: "text", text: "Quoted." }] },
            {
              type: "paragraph",
              attrs: { bordered: true },
              content: [{ type: "text", text: "Boxed quote." }],
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latex).toContain("\\item \\begin{sentencebox}");
    expect(latex).toContain("Boxed quote.");
    expect(latexToDocument(latex, DEFAULT_SETTINGS).document).toEqual(document);
  });

  it("keeps a shaded blank line, but not an unshaded one", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Before." }] },
        { type: "paragraph", attrs: { shaded: true } },
        { type: "paragraph", content: [{ type: "text", text: "After." }] },
      ],
    };
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latex).toContain(
      "\\begin{sentencebox}{sentenceShade}{sentenceShade}\n\\mbox{\\strut}\n\\end{sentencebox}",
    );
    expect(latexToDocument(latex, DEFAULT_SETTINGS).document).toEqual(document);
  });

  it("does not pull the box preamble into a table cell that cannot print it", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [
                    {
                      type: "paragraph",
                      attrs: { shaded: true },
                      content: [{ type: "text", text: "Cell." }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latex).toContain("Cell.");
    expect(latex).not.toContain("sentencebox");
    expect(latex).not.toContain("sentenceShade");
  });

  it("imports a hand-written box and rejects tokens or content it cannot hold", () => {
    const wrap = (body: string) =>
      `\\documentclass{article}\n\\begin{document}\n${body}\n\\end{document}\n`;
    const parsed = latexToDocument(
      wrap(
        "\\begin{sentencebox}{sentenceShade}{sentenceFrame}\nHand boxed.\n\\end{sentencebox}",
      ),
      DEFAULT_SETTINGS,
    );
    expect(parsed.document.content[0]).toEqual({
      type: "paragraph",
      attrs: { shaded: true, bordered: true },
      content: [{ type: "text", text: "Hand boxed." }],
    });
    expect(() =>
      latexToDocument(
        wrap("\\begin{sentencebox}{red}{blue}\nX.\n\\end{sentencebox}"),
        DEFAULT_SETTINGS,
      ),
    ).toThrow(/colour tokens/);
    expect(() =>
      latexToDocument(
        wrap("\\begin{sentencebox}{sentenceShade}{sentenceShade}\n\\section{X}\n\\end{sentencebox}"),
        DEFAULT_SETTINGS,
      ),
    ).toThrow(/only wrap a paragraph/);
    // Two paragraphs inside one box have nowhere to land either.
    expect(() =>
      latexToDocument(
        wrap("\\begin{sentencebox}{sentenceShade}{sentenceShade}\nOne.\n\nTwo.\n\\end{sentencebox}"),
        DEFAULT_SETTINGS,
      ),
    ).toThrow(/only wrap a paragraph/);
  });

  it("keeps the committed PAR-08 fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-08");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    expect(tex).toContain("\\begin{sentencebox}{sentenceShade}{sentenceShade}");
    expect(tex).not.toMatch(/#[0-9a-fA-F]{6}/);
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
    const parsed = latexToDocument(tex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(saved.document);
    expect(parsed.settings.preamble).toBe("");
  });

  it("writes one pagecolor token when a page colour is set and none when unset", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Body." }] }],
    };
    const tinted = documentToLatex(document, { ...DEFAULT_SETTINGS, pageColor: "canvas" });
    expect((tinted.match(/\\pagecolor(?![a-zA-Z])/g) ?? []).length).toBe(1);
    expect(tinted).toContain("\\pagecolor{canvas}");
    expect(tinted).toContain("\\providecolor{canvas}{HTML}{E6E6E6}");
    expect(tinted).toContain("\\usepackage{xcolor}");
    // Changing the token rewrites only the preamble: the body is untouched.
    const recoloured = documentToLatex(document, { ...DEFAULT_SETTINGS, pageColor: "accent" });
    const bodyOf = (source: string) => source.slice(source.indexOf("\\begin{document}"));
    expect(bodyOf(recoloured)).toBe(bodyOf(tinted));
    expect(recoloured).toContain("\\pagecolor{accent}");
    expect(recoloured).not.toContain("\\pagecolor{canvas}");
    expect(recoloured).toContain("\\providecolor{accent}{HTML}{2B579A}");
    // Unset means white paper with no colour command at all, not even xcolor.
    const plain = documentToLatex(document, DEFAULT_SETTINGS);
    expect(plain).not.toContain("pagecolor");
    expect(plain).not.toContain("providecolor");
    expect(plain).not.toContain("xcolor");
    for (const token of [
      "chrome",
      "chrome-strong",
      "canvas",
      "line",
      "line-strong",
      "accent-soft",
      "accent",
      "accent-hover",
      "muted",
      "faint",
      "ink",
      "danger",
    ] as const) {
      const source = documentToLatex(document, { ...DEFAULT_SETTINGS, pageColor: token });
      expect(source).toContain(`\\pagecolor{${token}}`);
      expect((source.match(/\\pagecolor(?![a-zA-Z])/g) ?? []).length).toBe(1);
    }
  });

  it("round-trips the page colour and clears it with nopagecolor", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Body." }] }],
    };
    const source = documentToLatex(document, { ...DEFAULT_SETTINGS, pageColor: "accent-soft" });
    const parsed = latexToDocument(source, DEFAULT_SETTINGS);
    expect(parsed.settings.pageColor).toBe("accent-soft");
    expect(parsed.settings.preamble).toBe("");
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(source);

    const cleared = source.replace("\\pagecolor{accent-soft}", "\\nopagecolor");
    const clearedParsed = latexToDocument(cleared, { ...DEFAULT_SETTINGS, pageColor: "canvas" });
    expect(clearedParsed.settings.pageColor).toBe("default");
    const clearedLatex = documentToLatex(clearedParsed.document, clearedParsed.settings);
    expect(clearedLatex).not.toContain("\\pagecolor");
    expect(clearedLatex).not.toContain("\\providecolor");
  });

  it("lets a project recolor the page token and keeps that definition", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Body." }] }],
    };
    const latex = documentToLatex(
      document,
      { ...DEFAULT_SETTINGS, pageColor: "canvas", preamble: "\\definecolor{canvas}{HTML}{112233}" },
    );
    // \providecolor yields to the project's own definition, and \pagecolor
    // runs after the project preamble so the override is already in force.
    expect(latex.indexOf("\\definecolor{canvas}")).toBeGreaterThan(
      latex.indexOf("\\providecolor{canvas}"),
    );
    expect(latex.indexOf("\\pagecolor{canvas}")).toBeGreaterThan(
      latex.indexOf("\\definecolor{canvas}"),
    );
    const back = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(back.settings.pageColor).toBe("canvas");
    expect(back.settings.preamble).toContain("\\definecolor{canvas}{HTML}{112233}");
    expect(documentToLatex(back.document, back.settings)).toBe(latex);
    // A project's own colour tokens survive the page-colour preamble too.
    const withOwnToken = documentToLatex(
      document,
      {
        ...DEFAULT_SETTINGS,
        pageColor: "canvas",
        preamble: "\\providecolor{ownToken}{HTML}{123456}",
      },
    );
    expect(
      latexToDocument(withOwnToken, DEFAULT_SETTINGS).settings.preamble,
    ).toContain("\\providecolor{ownToken}{HTML}{123456}");
  });

  it("reports a hand-written page colour outside the design tokens", () => {
    const wrap = (preamble: string) =>
      `\\documentclass{article}\n${preamble}\n\\begin{document}\nX.\n\\end{document}\n`;
    expect(unrepresentableLatexFeatures(wrap("\\pagecolor{red}"))).toContain(
      "a hand-written page colour",
    );
    expect(unrepresentableLatexFeatures(wrap("\\pagecolor{canvas}"))).toEqual([]);
    expect(unrepresentableLatexFeatures(wrap("\\nopagecolor"))).toEqual([]);
  });

  it("keeps the committed PAR-45 fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-45");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    expect(saved.settings.pageColor).toBe("canvas");
    expect((tex.match(/\\pagecolor(?![a-zA-Z])/g) ?? []).length).toBe(1);
    expect(tex).toContain("\\pagecolor{canvas}");
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
    const parsed = latexToDocument(tex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(saved.document);
    expect(parsed.settings.pageColor).toBe("canvas");
    expect(parsed.settings.preamble).toBe("");
  });
});

describe("hand-written LaTeX the visual model cannot represent", () => {
  it("names the column specification, short caption and comment a regeneration drops", () => {
    const source = [
      "\\begin{document}",
      "\\begin{table}[htbp]",
      "\\centering",
      "\\caption[ZXFMTSHORT]{ZXFMTLONG}",
      "\\label{tab:probe-hand}",
      "\\begin{tabular}{|p{2cm}|r|}",
      "\\hline",
      "ZXFMTNAME & 9 \\\\",
      "\\hline",
      "\\end{tabular}",
      "\\end{table}",
      "% ZXHANDCOMMENT keep this note",
      "\\end{document}",
    ].join("\n");
    expect(unrepresentableLatexFeatures(source)).toEqual([
      "the hand-written table column specification",
      "the optional short caption",
      "a comment",
    ]);
  });

  it("stays quiet for the table form the visual editor writes itself", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "table",
          attrs: { caption: "ZXFMTLONG" },
          content: [
            {
              type: "tableRow",
              content: [
                { type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "Name" }] }] },
                { type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "Number" }] }] },
              ],
            },
          ],
        },
      ],
    };
    expect(unrepresentableLatexFeatures(documentToLatex(document, settings))).toEqual([]);
  });

  it("reports a hand-written wrapped figure inside a two-column layout", () => {
    const source = [
      "\\begin{document}",
      "\\begin{multicols}{2}",
      "Before.",
      "\\begin{wrapfigure}{r}{0.4\\textwidth}",
      "\\includegraphics{assets/images/probe.png}",
      "\\caption{Probe}",
      "\\end{wrapfigure}",
      "After.",
      "\\end{multicols}",
      "\\end{document}",
    ].join("\n");
    // multicols rejects floats, so the exporter has to fall back to a plain
    // pinned figure; that layout change is reported instead of done quietly.
    expect(unrepresentableLatexFeatures(source)).toEqual([
      "a wrapped figure inside a two-column layout",
    ]);
  });
});

describe("importing real papers", () => {
  const wrap = (body: string) =>
    `\\documentclass{article}\n\\begin{document}\n${body}\n\\end{document}\n`;

  it("keeps a block it cannot read verbatim instead of failing the document", () => {
    const tex = wrap("Hello there.\n\n\\weirdcommand{x}\n\nGoodbye.");
    const { document } = latexToDocument(tex, DEFAULT_SETTINGS, true);
    const raw = document.content.filter((node) => node.type === "rawLatex");
    expect(raw).toHaveLength(1);
    expect(documentToLatex(document, DEFAULT_SETTINGS)).toContain("\\weirdcommand{x}");
    // The rest of the document is still editable prose.
    expect(document.content.filter((node) => node.type === "paragraph").length).toBeGreaterThan(0);
  });

  it("strict mode still refuses what it does not understand", () => {
    expect(() => latexToDocument(wrap("\\weirdcommand{x}"), DEFAULT_SETTINGS)).toThrow(
      /unsupported command/,
    );
  });

  it("accepts \\endinput, starred floats, in-body \\title and \\twocolumn", () => {
    const tex = [
      "\\documentclass{article}",
      "\\begin{document}",
      "\\twocolumn[\\title{Arrays of sentences}\\author{Ada Lovelace}]",
      "\\begin{figure*}\\includegraphics[width=\\linewidth]{wide.png}\\caption{Wide}\\end{figure*}",
      "Body text.",
      "\\end{document}",
      "\\endinput",
    ].join("\n");
    const { document, settings } = latexToDocument(tex, DEFAULT_SETTINGS, true);
    expect(settings.title).toBe("Arrays of sentences");
    expect(settings.author).toBe("Ada Lovelace");
    expect(document.content.filter((node) => node.type === "rawLatex")).toHaveLength(0);
    expect(documentToLatex(document, DEFAULT_SETTINGS)).not.toContain("\\endinput");
  });

  it("keeps a spanning figure spanning", () => {
    const tex = wrap("\\begin{figure*}\\includegraphics[width=\\textwidth]{wide.png}\\caption{Wide}\\end{figure*}\n\nText.");
    const { document } = latexToDocument(tex, DEFAULT_SETTINGS, true);
    const out = documentToLatex(document, DEFAULT_SETTINGS);
    expect(out).toContain("\\begin{figure*}");
    expect(out).toContain("\\end{figure*}");
  });
});

describe("citations and urls from the wild", () => {
  const wrap = (body: string) => `\\documentclass{article}\n\\begin{document}\n${body}\n\\end{document}\n`;

  it("keeps natbib's citation spelling", () => {
    const tex = wrap("As shown \\citep[p.~3]{knuth1984} and \\citet{lamport1994}.");
    const { document } = latexToDocument(tex, DEFAULT_SETTINGS);
    const out = documentToLatex(document, DEFAULT_SETTINGS);
    expect(out).toContain("\\citep[p.~3]{knuth1984}");
    expect(out).toContain("\\citet{lamport1994}");
  });

  it("reads \\url as a link whose text is the address", () => {
    const tex = wrap("See \\url{https://example.org/zx} for details.");
    const { document } = latexToDocument(tex, DEFAULT_SETTINGS);
    const json = JSON.stringify(document);
    expect(json).toContain('"link"');
    expect(documentToLatex(document, DEFAULT_SETTINGS)).toContain("\\url{https://example.org/zx}");
  });
});

describe("citation styles", () => {
  const cited: SentenceDocument = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "See " },
          { type: "citation", attrs: { key: "knuth1984", command: "citep" } },
        ],
      },
    ],
  };

  const styles: Record<ProjectSettings["citationStyle"], string> = {
    numeric: "numeric",
    apa: "authoryear",
    harvard: "authoryear-comp",
    ieee: "ieee",
    mla: "mla",
    chicago: "chicago-authordate",
  };

  it("maps every citation style to its biblatex style in the preamble", () => {
    for (const [chosen, biblatex] of Object.entries(styles)) {
      const latex = documentToLatex(cited, {
        ...settings,
        citationStyle: chosen as ProjectSettings["citationStyle"],
      });
      expect(latex).toContain(
        `\\usepackage[style=${biblatex},backend=bibtex,natbib=true]{biblatex}`,
      );
      expect(latex).toContain("\\addbibresource{references.bib}");
      expect(latex).toContain("\\printbibliography");
      // Once biblatex is loaded there is no manual reference list.
      expect(latex).not.toContain("\\bibliographystyle");
      expect(latex).not.toContain("\\bibitem");
    }
  });

  it("sets the bibliography in IEEE, MLA and Chicago", () => {
    expect(documentToLatex(cited, { ...settings, citationStyle: "ieee" })).toContain(
      "style=ieee",
    );
    expect(documentToLatex(cited, { ...settings, citationStyle: "mla" })).toContain(
      "style=mla",
    );
    expect(documentToLatex(cited, { ...settings, citationStyle: "chicago" })).toContain(
      "style=chicago-authordate",
    );
  });

  it("keeps numeric as the default", () => {
    const latex = documentToLatex(cited, settings);
    expect(latex).toContain("style=numeric");
    expect(latex).not.toContain("authoryear");
  });

  it("changes only the preamble when the style changes", () => {
    const preamble = (style: ProjectSettings["citationStyle"]) => {
      const latex = documentToLatex(cited, { ...settings, citationStyle: style });
      return latex.slice(0, latex.indexOf("\\begin{document}"));
    };
    const body = (style: ProjectSettings["citationStyle"]) => {
      const latex = documentToLatex(cited, { ...settings, citationStyle: style });
      return latex.slice(latex.indexOf("\\begin{document}"));
    };
    expect(body("ieee")).toBe(body("apa"));
    expect(preamble("ieee")).not.toBe(preamble("apa"));
    expect(preamble("ieee")).toContain("style=ieee");
    expect(preamble("apa")).toContain("style=authoryear");
  });

  it("keeps a bare citation's command the same in every style", () => {
    const bare: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "See " },
            { type: "citation", attrs: { key: "knuth1984" } },
          ],
        },
      ],
    };
    for (const style of Object.keys(styles) as ProjectSettings["citationStyle"][]) {
      expect(documentToLatex(bare, { ...settings, citationStyle: style })).toContain(
        "See \\autocite{knuth1984}",
      );
    }
  });

  it("reads the style back from the source", () => {
    for (const style of Object.keys(styles) as ProjectSettings["citationStyle"][]) {
      const latex = documentToLatex(cited, { ...settings, citationStyle: style });
      expect(latexToDocument(latex, settings).settings.citationStyle).toBe(style);
    }
  });

  it("keeps citations through a style round trip", () => {
    const latex = documentToLatex(cited, { ...settings, citationStyle: "apa" });
    const parsed = latexToDocument(latex, settings);
    expect(parsed.document).toEqual(cited);
    const switched = documentToLatex(parsed.document, {
      ...parsed.settings,
      citationStyle: "ieee",
    });
    expect(switched).toContain("\\citep{knuth1984}");
    expect(switched).toContain("style=ieee");
  });

  it("reads the legacy natbib packages back and re-exports with biblatex", () => {
    const cases: [string, ProjectSettings["citationStyle"]][] = [
      ["\\usepackage[natbibapa]{apacite}", "apa"],
      ["\\usepackage{natbib}\n\\usepackage{har2nat}", "harvard"],
      ["\\usepackage[numbers]{natbib}\n\\bibliographystyle{plainnat}", "numeric"],
    ];
    for (const [preamble, style] of cases) {
      const source = `\\documentclass{article}\n${preamble}\n\\begin{document}\nSee \\citep{knuth1984}.\n\\end{document}\n`;
      const parsed = latexToDocument(source, settings);
      expect(parsed.settings.citationStyle).toBe(style);
      const exported = documentToLatex(parsed.document, parsed.settings);
      expect(exported).toContain(`style=${styles[style]}`);
      // The retired package must not survive beside biblatex.
      expect(exported).not.toContain("apacite");
      expect(exported).not.toContain("har2nat");
      expect(exported).not.toContain("\\usepackage[numbers]{natbib}");
      expect(exported).not.toContain("\\usepackage{natbib}");
    }
  });

  it("parses biblatex commands and style names from hand-written sources", () => {
    const source =
      "\\documentclass{article}\n" +
      "\\usepackage[style=apa,backend=biber]{biblatex}\n" +
      "\\addbibresource{references.bib}\n" +
      "\\begin{document}\n" +
      "See \\parencite{knuth1984} and \\textcite{lamport1994}.\n" +
      "\\printbibliography\n" +
      "\\end{document}\n";
    const parsed = latexToDocument(source, settings);
    expect(parsed.settings.citationStyle).toBe("apa");
    const exported = documentToLatex(parsed.document, parsed.settings);
    expect(exported).toContain("\\parencite{knuth1984}");
    expect(exported).toContain("\\textcite{lamport1994}");
    expect(exported).toContain("\\usepackage[style=authoryear,backend=bibtex,natbib=true]{biblatex}");
  });
});

describe("section breaks and page setup", () => {
  const document: SentenceDocument = {
    type: "doc",
    sections: [{ margins: "normal" }, { margins: "wide" }],
    content: [
      { type: "paragraph", content: [{ type: "text", text: "First section." }] },
      { type: "sectionBreak" },
      { type: "paragraph", content: [{ type: "text", text: "Second section." }] },
    ],
  };

  it("restates the geometry once per boundary and restores it once at the end", () => {
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latex).toContain("\\usepackage[margin=1in]{geometry}");
    expect((latex.match(/\\newgeometry\{/g) ?? []).length).toBe(1);
    expect(latex).toContain("\\newgeometry{margin=1.5in}");
    expect((latex.match(/\\restoregeometry/g) ?? []).length).toBe(1);
    // The one restore closes the document; a mid-body restore would have to
    // appear before the last paragraph and fail this.
    const tail = latex.slice(latex.indexOf("\\restoregeometry") + "\\restoregeometry".length).trim();
    expect(tail).toBe("\\end{document}");
    // Geometry changes go through \newgeometry only; no second mechanism.
    expect(latex).not.toMatch(/\\geometry\s*\{/);
    expect(latex).not.toContain("\\setlength{\\textwidth}");
  });

  it("round-trips two sections and their page setup", () => {
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
  });

  it("lets the first section replace the document-wide margins", () => {
    const replaced: SentenceDocument = {
      ...document,
      sections: [{ margins: "narrow" }, { margins: "wide" }],
    };
    const latex = documentToLatex(replaced, { ...DEFAULT_SETTINGS, margins: "normal" });
    expect(latex).toContain("\\usepackage[margin=0.75in]{geometry}");
    expect(latex).not.toContain("\\usepackage[margin=1in]{geometry}");
    expect(latexToDocument(latex, DEFAULT_SETTINGS).document).toEqual(replaced);
  });

  it("writes one geometry command for every boundary", () => {
    const three: SentenceDocument = {
      type: "doc",
      sections: [{ margins: "normal" }, { margins: "narrow" }, { margins: "wide" }],
      content: [
        { type: "paragraph", content: [{ type: "text", text: "One." }] },
        { type: "sectionBreak" },
        { type: "paragraph", content: [{ type: "text", text: "Two." }] },
        { type: "sectionBreak" },
        { type: "paragraph", content: [{ type: "text", text: "Three." }] },
      ],
    };
    const latex = documentToLatex(three, DEFAULT_SETTINGS);
    expect((latex.match(/\\newgeometry\{/g) ?? []).length).toBe(2);
    expect((latex.match(/\\restoregeometry/g) ?? []).length).toBe(1);
    expect(latexToDocument(latex, DEFAULT_SETTINGS).document).toEqual(three);
  });

  it("keeps every section marker out of the preamble", () => {
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    const preamble = latex.slice(0, latex.indexOf("\\begin{document}"));
    expect(preamble).not.toContain("\\newgeometry");
    expect(preamble).not.toContain("\\restoregeometry");
    expect(preamble.toLowerCase()).not.toContain("sectionbreak");
  });

  it("keeps the committed PAR-01 fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-01");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    expect(documentToLatex(saved.document, saved.settings)).toBe(
      readFileSync(resolve(root, "document.tex"), "utf8"),
    );
  });

  it("writes no geometry commands for a single-section document", () => {
    const single: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Only section." }] },
      ],
    };
    const latex = documentToLatex(single, DEFAULT_SETTINGS);
    expect(latex).not.toContain("\\newgeometry");
    expect(latex).not.toContain("\\restoregeometry");
    expect(latexToDocument(latex, DEFAULT_SETTINGS).document.sections).toBeUndefined();
  });

  it("keeps a single-section source's own margins on import", () => {
    const source = [
      "\\documentclass[a4paper]{article}",
      "\\usepackage[margin=1.5in]{geometry}",
      "\\begin{document}",
      "Only section.",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS);
    expect(parsed.settings.margins).toBe("wide");
    expect(parsed.document.sections).toBeUndefined();
    expect(documentToLatex(parsed.document, parsed.settings)).toContain(
      "\\usepackage[margin=1.5in]{geometry}",
    );
  });

  it("imports a hand-written boundary and reports one it cannot hold", () => {
    const supported = [
      "\\documentclass[a4paper]{article}",
      "\\usepackage[margin=0.75in]{geometry}",
      "\\begin{document}",
      "One.",
      "",
      "\\newgeometry{margin=1.5in}",
      "",
      "Two.",
      "",
      "\\restoregeometry",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(supported, DEFAULT_SETTINGS);
    expect(parsed.document.sections).toEqual([
      { margins: "narrow" },
      { margins: "wide" },
    ]);
    expect(
      parsed.document.content.filter((node) => node.type === "sectionBreak"),
    ).toHaveLength(1);

    const unsupported = supported.replace("margin=1.5in", "margin=2cm");
    expect(unrepresentableLatexFeatures(unsupported)).toContain(
      "a hand-written page geometry",
    );
    const customPackage = supported.replace("margin=0.75in", "margin=2cm");
    expect(unrepresentableLatexFeatures(customPackage)).toContain(
      "a hand-written page geometry",
    );
  });
});

describe("section header and footer inheritance", () => {
  const paragraph = (text: string): DocumentNode => ({
    type: "paragraph",
    content: [{ type: "text", text }],
  });
  const threeSections = (second: Partial<SectionSetup> = {}): SentenceDocument => ({
    type: "doc",
    sections: [
      { margins: "normal" },
      { margins: "normal", ...second },
      { margins: "normal" },
    ],
    content: [
      paragraph("One."),
      { type: "sectionBreak" },
      paragraph("Two."),
      { type: "sectionBreak" },
      paragraph("Three."),
    ],
  });

  it("re-emits an unlinked section's header and lets the next section inherit it", () => {
    const document = threeSections({
      headerLinkedToPrevious: false,
      header: "SECONDHEAD",
      footerLinkedToPrevious: false,
      footer: "SECONDFOOT",
    });
    const latex = documentToLatex(document, { ...DEFAULT_SETTINGS, header: "FIRSTHEAD" });
    const body = latex.slice(latex.indexOf("\\begin{document}"));
    // At most one header set per linked chain: the preamble starts section 1's
    // chain, and section 2's boundary starts the chain section 3 inherits.
    expect((latex.match(/\\fancyhead\[/g) ?? []).length).toBe(2);
    expect((latex.match(/\\fancyfoot\[/g) ?? []).length).toBe(2);
    expect((body.match(/\\fancyhead\[/g) ?? []).length).toBe(1);
    expect((body.match(/\\fancyfoot\[/g) ?? []).length).toBe(1);
    const firstBoundary = body.indexOf("\\newgeometry{margin=1in}");
    const secondBoundary = body.indexOf("\\newgeometry{margin=1in}", firstBoundary + 1);
    const ownHeader = body.indexOf("\\fancyhead[C]{SECONDHEAD}");
    const ownFooter = body.indexOf("\\fancyfoot[C]{SECONDFOOT}");
    expect(ownHeader).toBeGreaterThan(firstBoundary);
    expect(ownHeader).toBeLessThan(secondBoundary);
    expect(ownFooter).toBeGreaterThan(firstBoundary);
    expect(ownFooter).toBeLessThan(secondBoundary);
    // Section 3 is linked: its boundary changes geometry but emits nothing, so
    // it keeps section 2's header and footer.
    const finalSection = body.slice(secondBoundary);
    expect(finalSection).not.toContain("\\fancyhead");
    expect(finalSection).not.toContain("\\fancyfoot");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(parsed.settings.header).toBe("FIRSTHEAD");
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("re-emits an unlinked section's own header even when the text matches", () => {
    const document = threeSections({
      headerLinkedToPrevious: false,
      header: "FIRSTHEAD",
    });
    const latex = documentToLatex(document, { ...DEFAULT_SETTINGS, header: "FIRSTHEAD" });
    const body = latex.slice(latex.indexOf("\\begin{document}"));
    expect((body.match(/\\fancyhead\[/g) ?? []).length).toBe(1);
    expect(body).toContain("\\fancyhead[C]{FIRSTHEAD}");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document.sections).toEqual(document.sections);
  });

  it("emits no body header when every section links to previous", () => {
    const document = threeSections();
    const latex = documentToLatex(document, {
      ...DEFAULT_SETTINGS,
      header: "FIRSTHEAD",
      footer: "FIRSTFOOT",
    });
    const body = latex.slice(latex.indexOf("\\begin{document}"));
    expect((latex.match(/\\fancyhead\[/g) ?? []).length).toBe(1);
    expect((latex.match(/\\fancyfoot\[/g) ?? []).length).toBe(1);
    expect(body).not.toContain("\\fancyhead");
    expect(body).not.toContain("\\fancyfoot");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(parsed.settings.header).toBe("FIRSTHEAD");
    expect(parsed.settings.footer).toBe("FIRSTFOOT");
  });

  it("round-trips an unlinked blank header and default page-number footer", () => {
    const document = threeSections({
      headerLinkedToPrevious: false,
      footerLinkedToPrevious: false,
    });
    const latex = documentToLatex(document, { ...DEFAULT_SETTINGS, header: "FIRSTHEAD" });
    const body = latex.slice(latex.indexOf("\\begin{document}"));
    expect(body).toContain("\\fancyhead[C]{}");
    expect(body).toContain("\\fancyfoot[C]{\\thepage}");
    expect((body.match(/\\fancyhead\[/g) ?? []).length).toBe(1);
    expect((body.match(/\\fancyfoot\[/g) ?? []).length).toBe(1);
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(parsed.document.sections?.[1]).toEqual({
      margins: "normal",
      headerLinkedToPrevious: false,
      footerLinkedToPrevious: false,
    });
  });

  it("writes a section header at the outer edge under mirror margins", () => {
    const document = threeSections({
      headerLinkedToPrevious: false,
      header: "SECONDHEAD",
    });
    const latex = documentToLatex(document, {
      ...DEFAULT_SETTINGS,
      header: "FIRSTHEAD",
      mirrorMargins: true,
    });
    const body = latex.slice(latex.indexOf("\\begin{document}"));
    expect(body).toContain("\\fancyhead[LE,RO]{SECONDHEAD}");
    expect(body).not.toContain("\\fancyhead[C]");
    expect(latexToDocument(latex, DEFAULT_SETTINGS).document).toEqual(document);
  });

  it("keeps the committed PAR-38 fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-38");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    expect(latexToDocument(tex, DEFAULT_SETTINGS).document).toEqual(saved.document);
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
    // Three sections, only section 2 unlinked: its own header prints from the
    // first boundary, and section 3's boundary re-emits nothing so it inherits.
    expect(tex).toContain("\\fancyhead[C]{FIRSTHEAD}");
    expect((tex.match(/\\fancyhead\[/g) ?? []).length).toBe(2);
    expect(tex).toContain("\\fancyhead[C]{SECONDHEAD}");
    expect(tex).toContain("\\fancyfoot[C]{SECONDFOOT}");
    const lastBoundary = tex.lastIndexOf("\\newgeometry");
    expect(tex.slice(lastBoundary)).not.toContain("\\fancyhead");
    expect(tex.slice(lastBoundary)).not.toContain("\\fancyfoot");
  });
});

describe("section starts", () => {
  const twoSections = (start?: SectionStart): SentenceDocument => ({
    type: "doc",
    sections: [
      { margins: "normal" },
      { margins: "normal", ...(start ? { start } : {}) },
    ],
    content: [
      { type: "paragraph", content: [{ type: "text", text: "One." }] },
      { type: "sectionBreak" },
      { type: "paragraph", content: [{ type: "text", text: "Two." }] },
    ],
  });

  it("writes the exact command for the chosen start type", () => {
    const odd = documentToLatex(twoSections("odd"), DEFAULT_SETTINGS);
    expect(odd).toContain("One.\n\n\\cleardoublepage\n\\newgeometry{margin=1in}");
    const nextPage = documentToLatex(twoSections("nextPage"), DEFAULT_SETTINGS);
    expect(nextPage).toContain("One.\n\n\\newpage\n\\newgeometry{margin=1in}");
    expect(nextPage).not.toContain("\\cleardoublepage");
    const continuous = documentToLatex(twoSections("continuous"), DEFAULT_SETTINGS);
    expect(continuous).toContain("One.\n\n\\clearpage\n\\newgeometry{margin=1in}");
    expect(continuous).not.toContain("\\cleardoublepage");
    // An unset start keeps the boundary exactly as it was before the choice.
    const plain = documentToLatex(twoSections(), DEFAULT_SETTINGS);
    expect(plain).toContain("One.\n\n\\newgeometry{margin=1in}");
  });

  it("uses \\cleardoublepage only for an odd start and makes its blank headerless", () => {
    const odd = documentToLatex(twoSections("odd"), DEFAULT_SETTINGS);
    const preamble = odd.slice(0, odd.indexOf("\\begin{document}"));
    expect(preamble).toContain(
      "\\renewcommand{\\cleardoublepage}{\\clearpage\\ifodd\\value{page}\\else\\hbox{}\\thispagestyle{empty}\\newpage\\fi}",
    );
    const body = odd.slice(odd.indexOf("\\begin{document}"));
    expect(body.match(/\\cleardoublepage/g)).toHaveLength(1);
    for (const start of ["nextPage", "continuous"] as const) {
      const latex = documentToLatex(twoSections(start), DEFAULT_SETTINGS);
      expect(latex).not.toContain("\\cleardoublepage");
      expect(latex).not.toContain("\\thispagestyle{empty}");
    }
    expect(documentToLatex(twoSections("even"), DEFAULT_SETTINGS)).not.toContain(
      "\\cleardoublepage",
    );
  });

  it("writes an even start as the parity test that skips an odd page", () => {
    const even = documentToLatex(twoSections("even"), DEFAULT_SETTINGS);
    expect(even).toContain(
      "\\clearpage\\ifodd\\value{page}\\hbox{}\\thispagestyle{empty}\\newpage\\fi\n\\newgeometry{margin=1in}",
    );
    expect(even).not.toContain("\\cleardoublepage");
  });

  it("round-trips every start type and keeps the generated recipe out of the preamble", () => {
    for (const start of ["nextPage", "continuous", "odd", "even"] as const) {
      const document = twoSections(start);
      const latex = documentToLatex(document, DEFAULT_SETTINGS);
      const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
      expect(parsed.document).toEqual(document);
      expect(parsed.settings.preamble).toBe("");
    }
  });

  it("keeps a plain break before a section boundary separate from a chosen start", () => {
    for (const nodeType of ["pageBreak", "continuousBreak"] as const) {
      const withBreak: SentenceDocument = {
        type: "doc",
        sections: [{ margins: "normal" }, { margins: "wide" }],
        content: [
          { type: "paragraph", content: [{ type: "text", text: "One." }] },
          { type: nodeType },
          { type: "sectionBreak" },
          { type: "paragraph", content: [{ type: "text", text: "Two." }] },
        ],
      };
      const latex = documentToLatex(withBreak, DEFAULT_SETTINGS);
      expect(latex).toContain("\n\n\\newgeometry{margin=1.5in}");
      const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
      expect(parsed.document).toEqual(withBreak);
      expect(parsed.document.sections?.[1]?.start).toBeUndefined();
    }
  });

  it("keeps a project's own \\cleardoublepage definition after the generated recipe", () => {
    const document = twoSections("odd");
    const custom = "\\renewcommand{\\cleardoublepage}{\\clearpage}";
    const latex = documentToLatex(document, { ...DEFAULT_SETTINGS, preamble: custom });
    const generated = latex.indexOf(
      "\\renewcommand{\\cleardoublepage}{\\clearpage\\ifodd\\value{page}",
    );
    const project = latex.indexOf(custom);
    expect(generated).toBeGreaterThan(-1);
    expect(project).toBeGreaterThan(generated);
    const parsed = latexToDocument(latex, { ...DEFAULT_SETTINGS, preamble: custom });
    expect(parsed.document).toEqual(document);
    expect(parsed.settings.preamble).toBe(custom);
  });

  it("keeps the committed PAR-40 fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-40");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    expect(documentToLatex(saved.document, saved.settings)).toBe(
      readFileSync(resolve(root, "document.tex"), "utf8"),
    );
  });
});

describe("page numbering", () => {
  const document: SentenceDocument = {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "One." }] },
      { type: "pageBreak" },
      { type: "paragraph", content: [{ type: "text", text: "Two." }] },
      { type: "pageBreak" },
      { type: "paragraph", content: [{ type: "text", text: "Three." }] },
    ],
  };

  it("writes no page numbering commands for the defaults", () => {
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latex).not.toContain("\\pagenumbering");
    expect(latex).not.toContain("\\setcounter{page}");
    expect(latex).not.toContain("lastpage");
    expect(latex).not.toContain("\\pageref{LastPage}");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(parsed.settings.pageNumberFormat).toBe("arabic");
    expect(parsed.settings.pageNumberStart).toBe(1);
    expect(parsed.settings.pageNumberXOfY).toBe(false);
  });

  it("sets roman numbering before the body starts", () => {
    const latex = documentToLatex(document, {
      ...DEFAULT_SETTINGS,
      pageNumberFormat: "roman",
    });
    const command = latex.indexOf("\\pagenumbering{roman}");
    expect(command).toBeGreaterThan(latex.indexOf("\\begin{document}"));
    expect(command).toBeLessThan(latex.indexOf("One."));
    expect(latex).not.toContain("\\pageref{LastPage}");
    expect(latexToDocument(latex, DEFAULT_SETTINGS).settings.pageNumberFormat).toBe(
      "roman",
    );
  });

  it("sets the first page number after the format resets the counter", () => {
    const latex = documentToLatex(document, {
      ...DEFAULT_SETTINGS,
      pageNumberFormat: "roman",
      pageNumberStart: 4,
    });
    const numbering = latex.indexOf("\\pagenumbering{roman}");
    const counter = latex.indexOf("\\setcounter{page}{4}");
    expect(numbering).toBeGreaterThan(-1);
    // \pagenumbering resets the page counter, so the start-at value must follow it.
    expect(counter).toBeGreaterThan(numbering);
    expect(latexToDocument(latex, DEFAULT_SETTINGS).settings.pageNumberStart).toBe(4);
  });

  it("writes the X of Y field only when it is enabled", () => {
    const off = documentToLatex(document, DEFAULT_SETTINGS);
    expect(off).toContain("\\fancyfoot[C]{\\thepage}");
    expect(off).not.toContain("\\pageref{LastPage}");
    expect(off).not.toContain("\\usepackage{lastpage}");
    const on = documentToLatex(document, {
      ...DEFAULT_SETTINGS,
      pageNumberXOfY: true,
    });
    expect(on).toContain("\\usepackage{lastpage}");
    expect(on).toContain("\\fancyfoot[C]{\\thepage\\ of \\pageref{LastPage}}");
    expect(latexToDocument(on, DEFAULT_SETTINGS).settings.pageNumberXOfY).toBe(true);
  });

  it("keeps the X of Y total beside a custom footer", () => {
    const latex = documentToLatex(document, {
      ...DEFAULT_SETTINGS,
      footer: "Draft 50%",
      pageNumberXOfY: true,
    });
    expect(latex).toContain(
      "\\fancyfoot[C]{Draft 50\\%\\quad \\thepage\\ of \\pageref{LastPage}}",
    );
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(parsed.settings.footer).toBe("Draft 50%");
    expect(parsed.settings.pageNumberXOfY).toBe(true);
    // The quad separates the page field; spacing the author typed in the
    // footer text is preserved like it is without X-of-Y.
    const spaced = latexToDocument(
      documentToLatex(document, {
        ...DEFAULT_SETTINGS,
        footer: " Draft ",
        pageNumberXOfY: true,
      }),
      DEFAULT_SETTINGS,
    );
    expect(spaced.settings.footer).toBe(" Draft ");
  });

  it("round-trips format, start and X of Y together", () => {
    const configured: ProjectSettings = {
      ...DEFAULT_SETTINGS,
      pageNumberFormat: "roman",
      pageNumberStart: 3,
      pageNumberXOfY: true,
    };
    const latex = documentToLatex(document, configured);
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(parsed.settings.pageNumberFormat).toBe("roman");
    expect(parsed.settings.pageNumberStart).toBe(3);
    expect(parsed.settings.pageNumberXOfY).toBe(true);
    // A second export is byte-identical, so a save/load cycle does not drift.
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("reports page numbering the visual model cannot hold", () => {
    const wrap = (body: string) =>
      `\\documentclass{article}\n\\begin{document}\n${body}\n\\end{document}\n`;
    expect(
      unrepresentableLatexFeatures(wrap("\\pagenumbering{Roman}\n\nText.")),
    ).toContain("a hand-written page numbering format");
    expect(
      unrepresentableLatexFeatures(
        wrap("\\pagenumbering{roman}\n\nFront.\n\n\\pagenumbering{arabic}\n\nBody."),
      ),
    ).toContain("a mid-document page numbering change");
    // A lone command after the text starts is just as much a switch: the pages
    // before it keep the default numbering in the source but turn roman in the
    // visual document.
    expect(
      unrepresentableLatexFeatures(wrap("Front.\n\n\\pagenumbering{roman}\n\nBody.")),
    ).toContain("a mid-document page numbering change");
    expect(
      unrepresentableLatexFeatures(wrap("\\pagenumbering{roman}\n\nText.")),
    ).toEqual([]);
    // The command is page setup, not text, so it never reaches the document.
    const parsed = latexToDocument(
      wrap("\\pagenumbering{roman}\n\nText."),
      DEFAULT_SETTINGS,
    );
    expect(parsed.settings.pageNumberFormat).toBe("roman");
    expect(documentPlainText(parsed.document)).toBe("Text.");
  });

  it("keeps the committed PAR-20 fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-20");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    // PAR-20 assertion: the label= value matches the chosen format.
    expect(tex).toContain("\\begin{itemize}[label=$\\blacksquare$]");
    expect(tex).toContain("\\begin{enumerate}[label=\\alph*.]");
    expect(tex).toContain("\\usepackage{enumitem}");
    // The exporter's own spelling never looks hand-written to the importer.
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
    expect(latexToDocument(tex, DEFAULT_SETTINGS).document).toEqual(saved.document);
  });

  it("keeps the committed PAR-03 fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-03");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    const command = tex.indexOf("\\pagenumbering{roman}");
    expect(command).toBeGreaterThan(tex.indexOf("\\begin{document}"));
    expect(tex).toContain("\\pageref{LastPage}");
    // The exporter's own spelling never looks hand-written to the importer.
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
    const parsed = latexToDocument(tex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(saved.document);
    expect(parsed.settings.pageNumberFormat).toBe("roman");
    expect(parsed.settings.pageNumberStart).toBe(1);
    expect(parsed.settings.pageNumberXOfY).toBe(true);
  });

  it("keeps the committed PAR-06 fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-06");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    // The fixture exercises the whole gallery: one block per style, each with
    // the map's own spelling in the source.
    expect(PARAGRAPH_STYLES).toHaveLength(6);
    expect(saved.document.content).toHaveLength(6);
    expect(tex).toContain("Body line.");
    expect(tex).toContain("\n\\section{Heading one}");
    expect(tex).toContain("\n\\subsection{Heading two}");
    expect(tex).toContain("\n\\subsubsection{Heading three}");
    for (const style of PARAGRAPH_STYLES) {
      if (style.key === "normal") continue;
      expect(tex).toContain(STYLE_LATEX[style.key]);
    }
    // The exporter's own spelling never looks hand-written to the importer.
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
    expect(latexToDocument(tex, saved.settings).document).toEqual(saved.document);
  });
});

describe("footnote numbering", () => {
  const document: SentenceDocument = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "One." },
          { type: "footnote", attrs: { text: "First note." } },
        ],
      },
      { type: "pageBreak" },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Two." },
          { type: "footnote", attrs: { text: "Second note." } },
        ],
      },
    ],
  };

  it("writes no footnote numbering commands for the defaults", () => {
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latex).not.toContain("\\renewcommand{\\thefootnote}");
    expect(latex).not.toContain("footmisc");
    expect(latex).not.toContain("perpage");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(parsed.settings.footnoteNumberFormat).toBe("arabic");
    expect(parsed.settings.footnoteNumberRestart).toBe("continuous");
    expect(parsed.settings.preamble).toBe("");
  });

  it("writes the format command only when the format is not arabic", () => {
    for (const [format, command] of [
      ["lower-alpha", "\\alph"],
      ["upper-alpha", "\\Alph"],
      ["lower-roman", "\\roman"],
      ["upper-roman", "\\Roman"],
    ] as const) {
      const latex = documentToLatex(document, {
        ...DEFAULT_SETTINGS,
        footnoteNumberFormat: format,
      });
      expect(latex).toContain(
        `\\renewcommand{\\thefootnote}{${command}{footnote}}`,
      );
      expect(latex).not.toContain("footmisc");
      const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
      expect(parsed.document).toEqual(document);
      expect(parsed.settings.footnoteNumberFormat).toBe(format);
      expect(parsed.settings.footnoteNumberRestart).toBe("continuous");
      // The generated definition stays out of the project preamble.
      expect(parsed.settings.preamble).toBe("");
    }
  });

  it("writes footmisc perpage only when numbering restarts each page", () => {
    const latex = documentToLatex(document, {
      ...DEFAULT_SETTINGS,
      footnoteNumberRestart: "eachPage",
    });
    expect(latex).toContain("\\usepackage[perpage]{footmisc}");
    expect(latex).not.toContain("\\renewcommand{\\thefootnote}");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(parsed.settings.footnoteNumberFormat).toBe("arabic");
    expect(parsed.settings.footnoteNumberRestart).toBe("eachPage");
    expect(parsed.settings.preamble).toBe("");
  });

  it("round-trips the format and per-page restart", () => {
    const configured: ProjectSettings = {
      ...DEFAULT_SETTINGS,
      footnoteNumberFormat: "lower-alpha",
      footnoteNumberRestart: "eachPage",
    };
    const latex = documentToLatex(document, configured);
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(parsed.settings.footnoteNumberFormat).toBe("lower-alpha");
    expect(parsed.settings.footnoteNumberRestart).toBe("eachPage");
    expect(parsed.settings.preamble).toBe("");
    // A second export is byte-identical, so a save/load cycle does not drift.
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("normalizes a brace-less format definition out of the preamble", () => {
    const source = [
      "\\documentclass{article}",
      "\\renewcommand\\thefootnote{\\roman{footnote}}",
      "\\begin{document}",
      "Text.\\footnote{Note.}",
      "\\end{document}",
      "",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS);
    expect(parsed.settings.footnoteNumberFormat).toBe("lower-roman");
    expect(parsed.settings.preamble).toBe("");
  });

  it("keeps a hand-written override and lets the chosen format win", () => {
    const preamble = "\\renewcommand{\\thefootnote}{\\fnsymbol{footnote}}";
    const latex = documentToLatex(document, {
      ...DEFAULT_SETTINGS,
      footnoteNumberFormat: "lower-alpha",
      preamble,
    });
    const override = latex.indexOf(preamble);
    const generated = latex.indexOf("\\renewcommand{\\thefootnote}{\\alph{footnote}}");
    expect(override).toBeGreaterThan(-1);
    expect(generated).toBeGreaterThan(override);
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.settings.footnoteNumberFormat).toBe("lower-alpha");
    expect(parsed.settings.preamble).toContain("\\fnsymbol{footnote}");
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("passes perpage to a project-loaded footmisc and keeps its options", () => {
    const preamble = "\\usepackage[para]{footmisc}";
    const latex = documentToLatex(document, {
      ...DEFAULT_SETTINGS,
      footnoteNumberRestart: "eachPage",
      preamble,
    });
    expect(latex).toContain("\\PassOptionsToPackage{perpage}{footmisc}");
    expect(latex.match(/\\usepackage(?:\[[^\]]*\])?\{footmisc\}/g)).toHaveLength(1);
    expect(latex).toContain(preamble);
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.settings.footnoteNumberRestart).toBe("eachPage");
    expect(parsed.settings.preamble).toBe(preamble);
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("keeps a footmisc load's extra options on import", () => {
    const source = [
      "\\documentclass{article}",
      "\\usepackage[perpage,para]{footmisc}",
      "\\begin{document}",
      "Text.\\footnote{Note.}",
      "\\end{document}",
      "",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS);
    expect(parsed.settings.footnoteNumberRestart).toBe("eachPage");
    expect(parsed.settings.preamble).toBe("\\usepackage[perpage,para]{footmisc}");
    const latex = documentToLatex(parsed.document, parsed.settings);
    expect(latex).toContain("\\usepackage[perpage,para]{footmisc}");
    expect(latex).not.toContain("\\PassOptionsToPackage");
    expect(latex.match(/\\usepackage(?:\[[^\]]*\])?\{footmisc\}/g)).toHaveLength(1);
  });

  it("keeps the committed PAR-32 fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-32");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    // PAR-32 assertion: one format command, and footmisc only for perpage.
    expect(tex).toContain("\\renewcommand{\\thefootnote}{\\alph{footnote}}");
    expect(tex.match(/\\renewcommand\{\\thefootnote\}/g)).toHaveLength(1);
    expect(tex).toContain("\\usepackage[perpage]{footmisc}");
    expect(tex.match(/footmisc/g)).toHaveLength(1);
    // The exporter's own spelling never looks hand-written to the importer.
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
    const parsed = latexToDocument(tex, saved.settings);
    expect(parsed.document).toEqual(saved.document);
    expect(parsed.settings.footnoteNumberFormat).toBe("lower-alpha");
    expect(parsed.settings.footnoteNumberRestart).toBe("eachPage");
    expect(parsed.settings.preamble).toBe("");
  });
});

describe("caption numbering per class (PAR-31)", () => {
  const document: SentenceDocument = {
    type: "doc",
    content: [
      {
        type: "image",
        attrs: { src: "figure.pdf", alt: "Figure body", caption: "FIGCAP" },
      },
      {
        type: "table",
        attrs: { caption: "TABCAP" },
        content: [
          {
            type: "tableRow",
            content: [
              {
                type: "tableHeader",
                content: [
                  { type: "paragraph", content: [{ type: "text", text: "CELL" }] },
                ],
              },
            ],
          },
        ],
      },
    ],
  };

  it("writes no caption numbering commands for the defaults", () => {
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latex).not.toContain("\\renewcommand{\\thefigure}");
    expect(latex).not.toContain("\\renewcommand{\\thetable}");
    expect(latex).not.toContain("\\setcounter{figure}");
    expect(latex).not.toContain("\\setcounter{table}");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(parsed.settings.figureNumberFormat).toBe("arabic");
    expect(parsed.settings.figureNumberStart).toBe(1);
    expect(parsed.settings.tableNumberFormat).toBe("arabic");
    expect(parsed.settings.tableNumberStart).toBe(1);
  });

  it("writes one renewcommand per non-arabic class and round-trips roman numbering", () => {
    const configured: ProjectSettings = {
      ...DEFAULT_SETTINGS,
      figureNumberFormat: "upper-roman",
      figureNumberStart: 4,
    };
    const latex = documentToLatex(document, configured);
    expect(latex).toContain("\\renewcommand{\\thefigure}{\\Roman{figure}}");
    expect(latex).not.toContain("\\renewcommand{\\thetable}");
    expect(latex.match(/\\renewcommand\{\\the(?:figure|table)\}/g) ?? []).toHaveLength(1);
    expect(latex).toContain("\\setcounter{figure}{3}");
    expect(latex).not.toContain("\\setcounter{table}");
    expect(latex.indexOf("\\renewcommand{\\thefigure}")).toBeLessThan(
      latex.indexOf("\\begin{document}"),
    );
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(parsed.settings.figureNumberFormat).toBe("upper-roman");
    expect(parsed.settings.figureNumberStart).toBe(4);
    expect(parsed.settings.tableNumberFormat).toBe("arabic");
    expect(parsed.settings.tableNumberStart).toBe(1);
    expect(parsed.settings.preamble).toBe("");
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("keeps table numbering independent with its own format and start", () => {
    const configured: ProjectSettings = {
      ...DEFAULT_SETTINGS,
      figureNumberFormat: "upper-roman",
      figureNumberStart: 4,
      tableNumberFormat: "lower-alpha",
      tableNumberStart: 2,
    };
    const latex = documentToLatex(document, configured);
    expect(latex.match(/\\renewcommand\{\\the(?:figure|table)\}/g) ?? []).toHaveLength(2);
    expect(latex).toContain("\\renewcommand{\\thefigure}{\\Roman{figure}}");
    expect(latex).toContain("\\renewcommand{\\thetable}{\\alph{table}}");
    expect(latex).toContain("\\setcounter{figure}{3}");
    expect(latex).toContain("\\setcounter{table}{1}");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.settings.figureNumberFormat).toBe("upper-roman");
    expect(parsed.settings.figureNumberStart).toBe(4);
    expect(parsed.settings.tableNumberFormat).toBe("lower-alpha");
    expect(parsed.settings.tableNumberStart).toBe(2);
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("keeps a hand-written caption format and other counters in the project preamble", () => {
    const source = [
      "\\documentclass{article}",
      "\\setcounter{secnumdepth}{2}",
      "\\renewcommand{\\thefigure}{\\Roman{figure}}",
      "\\setcounter{figure}{3}",
      "\\renewcommand{\\thetable}{\\thesection.\\arabic{table}}",
      "\\begin{document}",
      "Text.",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS);
    expect(parsed.settings.figureNumberFormat).toBe("upper-roman");
    expect(parsed.settings.figureNumberStart).toBe(4);
    expect(parsed.settings.tableNumberFormat).toBe("arabic");
    // The canonical figure lines belong to settings; the project's own counter
    // setup and a format the model cannot hold stay in the preamble.
    expect(parsed.settings.preamble).toBe(
      [
        "\\setcounter{secnumdepth}{2}",
        "\\renewcommand{\\thetable}{\\thesection.\\arabic{table}}",
      ].join("\n"),
    );
    const exported = documentToLatex(parsed.document, parsed.settings);
    expect(exported.match(/\\renewcommand\{\\thefigure\}/g) ?? []).toHaveLength(1);
    expect(exported.match(/\\setcounter\{figure\}/g) ?? []).toHaveLength(1);
    expect(exported).toContain("\\setcounter{secnumdepth}{2}");
    expect(exported).toContain(
      "\\renewcommand{\\thetable}{\\thesection.\\arabic{table}}",
    );
    const again = latexToDocument(exported, DEFAULT_SETTINGS);
    expect(documentToLatex(again.document, again.settings)).toBe(exported);
  });

  it("keeps the committed PAR-31 fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-31");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    // PAR-31 assertion: one \renewcommand per class whose format is not
    // arabic, carrying the chosen format.
    expect(tex.match(/\\renewcommand\{\\the(?:figure|table)\}/g)).toEqual([
      "\\renewcommand{\\thefigure}",
    ]);
    expect(tex).toContain("\\renewcommand{\\thefigure}{\\Roman{figure}}");
    expect(tex).toContain("\\setcounter{figure}{3}");
    // Table numbering stays independent: arabic, starting at 1.
    expect(tex).not.toContain("\\thetable");
    expect(tex).not.toContain("\\setcounter{table}");
    // The exporter's own spelling never looks hand-written to the importer.
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
    const parsed = latexToDocument(tex, saved.settings);
    expect(parsed.document).toEqual(saved.document);
    expect(parsed.settings.figureNumberFormat).toBe("upper-roman");
    expect(parsed.settings.figureNumberStart).toBe(4);
    expect(parsed.settings.tableNumberFormat).toBe("arabic");
    expect(parsed.settings.tableNumberStart).toBe(1);
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(tex);
  });
});

describe("page numbering across sections (PAR-39)", () => {
  const document: SentenceDocument = {
    type: "doc",
    sections: [
      { margins: "normal" },
      { margins: "normal", pageNumberStart: 1 },
      { margins: "normal" },
    ],
    content: [
      { type: "paragraph", content: [{ type: "text", text: "Section one page one." }] },
      { type: "pageBreak" },
      { type: "paragraph", content: [{ type: "text", text: "Section one page two." }] },
      { type: "sectionBreak" },
      { type: "paragraph", content: [{ type: "text", text: "Section two." }] },
      { type: "sectionBreak" },
      { type: "paragraph", content: [{ type: "text", text: "Section three." }] },
    ],
  };
  const wrap = (body: string) =>
    `\\documentclass{article}\n\\begin{document}\n${body}\n\\end{document}\n`;

  it("writes the page counter only at a restarting section start", () => {
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect((latex.match(/\\setcounter\{page\}/g) ?? []).length).toBe(1);
    expect(latex).toContain("\\setcounter{page}{1}");
    const second = latex.indexOf("Section two.");
    const third = latex.indexOf("Section three.");
    // The counter belongs to the boundary that opens section 2, after section 1
    // has shipped its second page.
    const counter = latex.indexOf("\\setcounter{page}{1}");
    expect(counter).toBeGreaterThan(latex.indexOf("Section one page two."));
    expect(counter).toBeLessThan(second);
    // The continuing section 3 emits no counter, so the count carries on.
    expect(latex.slice(second, third)).not.toContain("\\setcounter{page}");
    expect(unrepresentableLatexFeatures(latex)).toEqual([]);
  });

  it("uses the configured restart value and keeps it apart from the document start", () => {
    const configured: SentenceDocument = {
      ...document,
      sections: [{ margins: "normal" }, { margins: "normal", pageNumberStart: 5 }, { margins: "normal" }],
    };
    const latex = documentToLatex(configured, DEFAULT_SETTINGS);
    expect(latex).toContain("\\setcounter{page}{5}");
    expect(latex).not.toContain("\\setcounter{page}{1}");
    const started = documentToLatex(configured, { ...DEFAULT_SETTINGS, pageNumberStart: 4 });
    expect(started).toContain("\\setcounter{page}{4}");
    expect(started).toContain("\\setcounter{page}{5}");
    const parsed = latexToDocument(started, DEFAULT_SETTINGS);
    expect(parsed.settings.pageNumberStart).toBe(4);
    expect(parsed.document).toEqual(configured);
  });

  it("round-trips section page numbering", () => {
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(parsed.settings.pageNumberStart).toBe(1);
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("reads a hand-written restart after a section boundary", () => {
    const source = [
      "\\documentclass{article}",
      "\\usepackage[margin=1in]{geometry}",
      "\\begin{document}",
      "One.",
      "",
      "\\newgeometry{margin=1in}",
      "",
      "\\setcounter{page}{3}",
      "",
      "Two.",
      "",
      "\\restoregeometry",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS);
    expect(parsed.document.sections).toEqual([
      { margins: "normal" },
      { margins: "normal", pageNumberStart: 3 },
    ]);
    expect(parsed.settings.pageNumberStart).toBe(1);
  });

  it("reports a page number reset that is not a section restart", () => {
    expect(
      unrepresentableLatexFeatures(wrap("One.\n\n\\setcounter{page}{5}\n\nTwo.")),
    ).toContain("a mid-document page numbering change");
  });

  it("keeps the committed PAR-39 fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-39");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    const counters = [...tex.matchAll(/\\setcounter\{page\}\{(-?\d+)\}/g)].map((match) =>
      Number(match[1]),
    );
    expect(counters).toEqual([1]);
    const second = tex.indexOf("Section two restarts at one.");
    const third = tex.indexOf("Section three continues.");
    expect(second).toBeGreaterThan(-1);
    expect(third).toBeGreaterThan(second);
    expect(tex.indexOf("\\setcounter{page}{1}")).toBeGreaterThan(
      tex.indexOf("Section one ends at two."),
    );
    expect(tex.indexOf("\\setcounter{page}{1}")).toBeLessThan(second);
    expect(tex.slice(second, third)).not.toContain("\\setcounter{page}");
    // The exporter's own spelling never looks hand-written to the importer.
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
    const parsed = latexToDocument(tex, saved.settings);
    expect(parsed.document).toEqual(saved.document);
    expect(parsed.settings.pageNumberStart).toBe(1);
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(tex);
  });
});

describe("hyphenation and justification", () => {
  const document: SentenceDocument = {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "A hyphenation probe." }] },
    ],
  };
  const longWord = "electroencephalographically".repeat(4);

  it("leaves the defaults to TeX: microtype and justified text", () => {
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latex).toContain("\\usepackage{microtype}");
    expect(latex).not.toContain("\\hyphenpenalty");
    expect(latex).not.toContain("\\exhyphenpenalty");
    expect(latex).not.toContain("\\raggedright");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.settings.hyphenation).toBe("auto");
    expect(parsed.settings.justification).toBe("justify");
  });

  it("forbids hyphenation with an infinite penalty and drops microtype", () => {
    const latex = documentToLatex(document, {
      ...DEFAULT_SETTINGS,
      hyphenation: "none",
    });
    expect(latex).toContain("\\hyphenpenalty=10000");
    expect(latex).toContain("\\exhyphenpenalty=10000");
    // microtype belongs to automatic hyphenation; turning hyphenation off
    // swaps it for the penalties instead of writing both.
    expect(latex).not.toContain("\\usepackage{microtype}");
    expect(latexToDocument(latex, DEFAULT_SETTINGS).settings.hyphenation).toBe(
      "none",
    );
  });

  it("sets ragged right before the paragraph indent it would zero", () => {
    const latex = documentToLatex(document, {
      ...DEFAULT_SETTINGS,
      justification: "left",
    });
    const ragged = latex.indexOf("\\raggedright");
    expect(ragged).toBeGreaterThan(latex.indexOf("\\documentclass"));
    // \raggedright zeroes \parindent, so the declaration must stand before the
    // indent setting or flush-left text silently loses its first-line indent.
    expect(ragged).toBeLessThan(latex.indexOf("\\setlength{\\parindent}"));
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.settings.justification).toBe("left");
    expect(parsed.document).toEqual(document);
  });

  it("does not read a per-paragraph alignment as the document setting", () => {
    const flushLeft: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { textAlign: "left" },
          content: [{ type: "text", text: "One flush-left paragraph." }],
        },
      ],
    };
    const latex = documentToLatex(flushLeft, DEFAULT_SETTINGS);
    expect(latex).toContain("{\\raggedright");
    expect(latexToDocument(latex, DEFAULT_SETTINGS).settings.justification).toBe(
      "justify",
    );
  });

  it("reads a hand-written declaration from the preamble", () => {
    const source = [
      "\\documentclass{article}",
      "\\raggedright",
      "\\hyphenpenalty=10000",
      "\\begin{document}",
      "Text.",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS);
    expect(parsed.settings.hyphenation).toBe("none");
    expect(parsed.settings.justification).toBe("left");
    expect(documentPlainText(parsed.document)).toBe("Text.");
  });

  it("keeps the declaration a macro body holds out of the document setting", () => {
    const source = [
      "\\documentclass{article}",
      "\\newcommand{\\flushpara}{%",
      "\\raggedright",
      "}",
      "\\newcommand{\\nohyph}{\\hyphenpenalty=10000}",
      "\\begin{document}",
      "Text.",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS);
    expect(parsed.settings.justification).toBe("justify");
    expect(parsed.settings.hyphenation).toBe("auto");
    // The macro's own lines survive the generated-line comparison, so an
    // Apply does not delete half of a hand-written definition.
    const latex = documentToLatex(parsed.document, parsed.settings);
    expect(latex).toContain("\\newcommand{\\flushpara}{%\n\\raggedright\n}");
    expect(latex).toContain("\\newcommand{\\nohyph}{\\hyphenpenalty=10000}");
  });

  it("keeps a macro body's declaration when the document sets it too", () => {
    const source = [
      "\\documentclass{article}",
      "\\newcommand{\\flushpara}{%",
      "\\raggedright",
      "}",
      "\\newcommand{\\nohyph}{\\hyphenpenalty=10000}",
      // The generated declarations come after the macros, so a line-based
      // comparison would consume the macro body instead of these.
      "\\raggedright",
      "\\hyphenpenalty=10000",
      "\\begin{document}",
      "Text.",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS);
    expect(parsed.settings.justification).toBe("left");
    expect(parsed.settings.hyphenation).toBe("none");
    const latex = documentToLatex(parsed.document, parsed.settings);
    expect(latex).toContain("\\newcommand{\\flushpara}{%\n\\raggedright\n}");
    expect(latex).toContain("\\newcommand{\\nohyph}{\\hyphenpenalty=10000}");
    // One generated declaration plus the macro's own line; a second top-level
    // copy would mean the macro body line was dropped instead of the setting.
    expect((latex.match(/^\\hyphenpenalty=10000$/gm) ?? []).length).toBe(1);
    expect((latex.match(/^\\raggedright$/gm) ?? []).length).toBe(2);
  });

  it("round-trips both layout settings byte for byte", () => {
    const configured: ProjectSettings = {
      ...DEFAULT_SETTINGS,
      hyphenation: "none",
      justification: "left",
    };
    const latex = documentToLatex(document, configured);
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.settings.hyphenation).toBe("none");
    expect(parsed.settings.justification).toBe("left");
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("keeps the committed PAR-21 fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-21");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    expect(tex).toContain("\\hyphenpenalty=10000");
    expect(tex).not.toContain("\\usepackage{microtype}");
    expect(tex).toContain("\\raggedright");
    // The exporter's own spelling never looks hand-written to the importer.
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
    const parsed = latexToDocument(tex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(saved.document);
    expect(parsed.settings.hyphenation).toBe("none");
    expect(parsed.settings.justification).toBe("left");
    // The fixture's single paragraph is the long probe the PDF test reads.
    expect(documentPlainText(parsed.document)).toBe(
      `HYPHTEST ${longWord} ENDHYPHTEST`,
    );
  });
});

describe("document language", () => {
  const document: SentenceDocument = {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "A language probe." }] },
    ],
  };

  it("omits babel for the class-default English", () => {
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latex).not.toContain("babel");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.settings.language).toBe("english");
  });

  it("loads babel with the chosen language and keeps hyphenation", () => {
    const latex = documentToLatex(document, {
      ...DEFAULT_SETTINGS,
      language: "german",
    });
    expect(latex).toContain("\\usepackage[german]{babel}");
    expect(latex).toContain("\\usepackage{microtype}");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.settings.language).toBe("german");
    expect(parsed.settings.preamble).toBe("");
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("keeps babel beside the hyphenation-off penalties", () => {
    const latex = documentToLatex(document, {
      ...DEFAULT_SETTINGS,
      language: "german",
      hyphenation: "none",
    });
    expect(latex).toContain("\\usepackage[german]{babel}");
    expect(latex).toContain("\\hyphenpenalty=10000");
    expect(latex).not.toContain("\\usepackage{microtype}");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.settings.language).toBe("german");
    expect(parsed.settings.hyphenation).toBe("none");
  });

  it("reads a hand-written babel language without keeping it as project preamble", () => {
    const source = [
      "\\documentclass{article}",
      "\\usepackage[german]{babel}",
      "\\begin{document}",
      "Text.",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS);
    expect(parsed.settings.language).toBe("german");
    expect(parsed.settings.preamble).toBe("");
    expect(documentToLatex(parsed.document, parsed.settings)).toContain(
      "\\usepackage[german]{babel}",
    );
  });

  it("reads babel's main= option and the last language in a list", () => {
    const source = [
      "\\documentclass{article}",
      "\\usepackage[french,main=german]{babel}",
      "\\begin{document}",
      "Text.",
      "\\end{document}",
    ].join("\n");
    expect(latexToDocument(source, DEFAULT_SETTINGS).settings.language).toBe("german");
    const last = [
      "\\documentclass{article}",
      "\\usepackage[english,french]{babel}",
      "\\begin{document}",
      "Text.",
      "\\end{document}",
    ].join("\n");
    expect(latexToDocument(last, DEFAULT_SETTINGS).settings.language).toBe("french");
  });

  it("drops an explicit English babel load, since English is the default", () => {
    const source = [
      "\\documentclass{article}",
      "\\usepackage[english]{babel}",
      "\\begin{document}",
      "Text.",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS);
    expect(parsed.settings.language).toBe("english");
    expect(parsed.settings.preamble).toBe("");
    expect(documentToLatex(parsed.document, parsed.settings)).not.toContain("babel");
  });

  it("ignores a commented-out babel load", () => {
    const source = [
      "\\documentclass{article}",
      "% \\usepackage[german]{babel}",
      "\\begin{document}",
      "Text.",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS);
    expect(parsed.settings.language).toBe("english");
  });

  it("round-trips the chosen language byte for byte", () => {
    const configured: ProjectSettings = {
      ...DEFAULT_SETTINGS,
      language: "german",
    };
    const latex = documentToLatex(document, configured);
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.settings.language).toBe("german");
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("keeps the committed PAR-47 fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-47");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    expect(tex).toContain("\\usepackage[german]{babel}");
    // The exporter's own spelling never looks hand-written to the importer.
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
    const parsed = latexToDocument(tex, saved.settings);
    expect(parsed.document).toEqual(saved.document);
    expect(parsed.settings.language).toBe("german");
    expect(parsed.settings.preamble).toBe("");
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(tex);
  });
});

describe("different first page and odd/even headers", () => {
  const document: SentenceDocument = {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "One." }] },
      { type: "pageBreak" },
      { type: "paragraph", content: [{ type: "text", text: "Two." }] },
    ],
  };

  it("writes neither variant for the defaults", () => {
    const latex = documentToLatex(document, {
      ...DEFAULT_SETTINGS,
      header: "Running title",
    });
    expect(latex).not.toContain("\\fancypagestyle");
    expect(latex).not.toContain("\\thispagestyle");
    expect(latex).not.toContain("twoside");
    expect(latex).toContain("\\fancyhead[C]{Running title}");
    expect(latex).not.toContain("\\fancyhead[LE,RO]");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.settings.differentFirstPage).toBe(false);
    expect(parsed.settings.mirrorMargins).toBe(false);
  });

  it("gives page 1 a blank fancy style only when different first page is on", () => {
    const latex = documentToLatex(document, {
      ...DEFAULT_SETTINGS,
      header: "Running title",
      differentFirstPage: true,
    });
    expect(latex).toContain("\\fancypagestyle{first}{");
    expect(latex).toContain("\\thispagestyle{first}");
    // \maketitle resets the page style, so the switch has to follow it; with
    // no title it is the first thing after \begin{document}.
    expect(latex.indexOf("\\thispagestyle{first}")).toBeGreaterThan(
      latex.indexOf("\\begin{document}"),
    );
    expect(latex).toContain("\\fancyhead[C]{Running title}");
    expect(latex).not.toContain("twoside");
    // \maketitle sets \thispagestyle{plain}, so the switch has to follow it to
    // keep page 1 on the first-page style.
    const titled = documentToLatex(document, {
      ...DEFAULT_SETTINGS,
      title: "Paper",
      differentFirstPage: true,
    });
    expect(titled.indexOf("\\thispagestyle{first}")).toBeGreaterThan(
      titled.indexOf("\\maketitle"),
    );
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(parsed.settings.differentFirstPage).toBe(true);
  });

  it("pairs twoside with the outer-edge header only when mirror margins is on", () => {
    const on = documentToLatex(document, {
      ...DEFAULT_SETTINGS,
      header: "Running title",
      mirrorMargins: true,
    });
    expect(on).toContain("\\documentclass[11pt,a4paper,twoside]{article}");
    expect(on).toContain("\\fancyhead[LE,RO]{Running title}");
    expect(on).not.toContain("\\fancyhead[C]");
    // Odd/even alone does not need a first-page style: no \fancypagestyle
    // unless different-first-page is the variant that is on.
    expect(on).not.toContain("\\fancypagestyle");
    const off = documentToLatex(document, {
      ...DEFAULT_SETTINGS,
      header: "Running title",
      mirrorMargins: false,
    });
    expect(off).not.toContain("twoside");
    expect(off).not.toContain("\\fancyhead[LE,RO]");
    expect(off).toContain("\\fancyhead[C]{Running title}");
  });

  it("round-trips both options and exports the same source twice", () => {
    const latex = documentToLatex(document, {
      ...DEFAULT_SETTINGS,
      header: "Running title",
      differentFirstPage: true,
      mirrorMargins: true,
    });
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(parsed.settings.differentFirstPage).toBe(true);
    expect(parsed.settings.mirrorMargins).toBe(true);
    expect(parsed.settings.header).toBe("Running title");
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
    // The switch is page setup, not text.
    expect(documentPlainText(parsed.document)).toBe("One.\n\nTwo.");
  });

  it("reads a hand-written twoside and outer header back into the model", () => {
    const source = [
      "\\documentclass[11pt,a4paper,twoside]{article}",
      "\\usepackage{fancyhdr}",
      "\\pagestyle{fancy}",
      "\\fancyhf{}",
      "\\fancyhead[RO,LE]{Running title}",
      "\\begin{document}",
      "Text.",
      "\\end{document}",
      "",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS);
    expect(parsed.settings.mirrorMargins).toBe(true);
    expect(parsed.settings.header).toBe("Running title");
    // A class with no option list is the oneside default, so a stale fallback
    // mirror setting turns back off just like it does for an explicit class.
    const plain = latexToDocument(
      "\\documentclass{article}\n\\begin{document}\nText.\n\\end{document}\n",
      { ...DEFAULT_SETTINGS, differentFirstPage: true, mirrorMargins: true },
    );
    expect(plain.settings.differentFirstPage).toBe(false);
    expect(plain.settings.mirrorMargins).toBe(false);
  });

  it("accepts a spaced header declaration and ignores commented-out setup", () => {
    const spaced = latexToDocument(
      [
        "\\documentclass[11pt,a4paper,twoside]{article}",
        "\\usepackage{fancyhdr}",
        "\\fancyhead [LE, RO] {Running title}",
        "\\begin{document}",
        "Text.",
        "\\end{document}",
        "",
      ].join("\n"),
      DEFAULT_SETTINGS,
    );
    expect(spaced.settings.mirrorMargins).toBe(true);
    expect(spaced.settings.header).toBe("Running title");
    const commented = latexToDocument(
      [
        "\\documentclass[11pt,a4paper]{article}",
        "\\usepackage{fancyhdr}",
        "% \\thispagestyle{first}",
        "% \\fancypagestyle{first}{\\fancyhf{}}",
        "\\begin{document}",
        "Text.",
        "\\end{document}",
        "",
      ].join("\n"),
      { ...DEFAULT_SETTINGS, differentFirstPage: true },
    );
    expect(commented.settings.differentFirstPage).toBe(false);
  });

  it("keeps multi-line project macros when the first-page switch is present", () => {
    // The generated first-page style is one line, so its closing brace is not
    // a bare `}` the preamble comparison could consume from a project macro.
    const source = [
      "\\documentclass[11pt,a4paper]{article}",
      "\\usepackage{fancyhdr}",
      "\\newcommand{\\note}[1]{%",
      "  \\textbf{#1}%",
      "}",
      "\\newcommand{\\other}[1]{%",
      "  \\emph{#1}%",
      "}",
      "\\begin{document}",
      "\\thispagestyle{first}",
      "Text.",
      "\\end{document}",
      "",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS);
    expect(parsed.settings.differentFirstPage).toBe(true);
    expect(parsed.settings.preamble).toContain("\\newcommand{\\note}[1]{%\n  \\textbf{#1}%\n}");
    expect(parsed.settings.preamble).toContain("\\newcommand{\\other}[1]{%\n  \\emph{#1}%\n}");
    expect(documentToLatex(parsed.document, parsed.settings)).toContain(
      "\\newcommand{\\note}[1]{%\n  \\textbf{#1}%\n}",
    );
  });

  it("keeps a project's own fancypagestyle beside the first-page style", () => {
    const preamble = [
      "\\fancypagestyle{plain}{%",
      "  \\fancyfoot[C]{\\thepage}%",
      "}",
    ].join("\n");
    const latex = documentToLatex(document, {
      ...DEFAULT_SETTINGS,
      differentFirstPage: true,
      preamble,
    });
    // The generated first-page style is consumed by the preamble comparison;
    // the project's multi-line style has to come back whole, not with its
    // body lines filtered out and a dangling brace.
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.settings.preamble).toBe(preamble);
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("reports header variants the visual model cannot hold", () => {
    const wrap = (preamble: string) =>
      `\\documentclass{article}\n${preamble}\n\\begin{document}\nText.\n\\end{document}\n`;
    expect(
      unrepresentableLatexFeatures(
        wrap("\\usepackage{fancyhdr}\n\\fancyhead[LE]{Even}\n\\fancyhead[RO]{Odd}"),
      ),
    ).toContain("separate odd and even headers");
    expect(
      unrepresentableLatexFeatures(
        wrap("\\usepackage{fancyhdr}\n\\fancyhead[L]{Title}"),
      ),
    ).toContain("a hand-written header position");
    expect(
      unrepresentableLatexFeatures(
        wrap("\\usepackage{fancyhdr}\n\\fancypagestyle{first}{\\fancyhead[C]{First}}"),
      ),
    ).toContain("a hand-written first-page header");
    expect(
      unrepresentableLatexFeatures(
        wrap("\\usepackage{fancyhdr}\n\\fancypagestyle {first} {\\fancyhead[C]{First}}"),
      ),
    ).toContain("a hand-written first-page header");
    // The generated blank style can sit beside a project's second definition;
    // the later one wins in LaTeX, so it has to be reported too.
    expect(
      unrepresentableLatexFeatures(
        wrap(
          "\\usepackage{fancyhdr}\n\\fancypagestyle{first}{\\fancyhf{}}\n\\fancypagestyle {first}{\\fancyhead[C]{Late}}",
        ),
      ),
    ).toContain("a hand-written first-page header");
  });

  it("keeps the committed PAR-02 fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-02");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    expect(tex).toContain("\\documentclass[11pt,a4paper,twoside]{article}");
    expect(tex).toContain("\\fancypagestyle{first}");
    expect(tex).toContain("\\thispagestyle{first}");
    expect(tex).toContain("\\fancyhead[LE,RO]{RUNNINGHEAD}");
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
    const parsed = latexToDocument(tex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(saved.document);
    expect(parsed.settings.differentFirstPage).toBe(true);
    expect(parsed.settings.mirrorMargins).toBe(true);
    expect(parsed.settings.header).toBe("RUNNINGHEAD");
  });
});

describe("drop caps", () => {
  const wrap = (body: string) =>
    `\\documentclass{article}\n\\begin{document}\n${body}\n\\end{document}\n`;

  const dropCap = (lines: number): SentenceDocument => ({
    type: "doc",
    content: [
      {
        type: "paragraph",
        attrs: { dropCapLines: lines },
        content: [{ type: "text", text: "Large initials begin the paragraph." }],
      },
    ],
  });

  it("writes lettrine with the configured line count and loads the package", () => {
    const latex = documentToLatex(dropCap(3), DEFAULT_SETTINGS);
    expect(latex).toContain("\\usepackage{lettrine}");
    expect(latex).toContain("\\lettrine[lines=3]{L}{arge} initials begin the paragraph.");
    // A document without a drop cap keeps the command and the package out.
    const plain = documentToLatex(
      {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "Large initials begin the paragraph." }],
          },
        ],
      },
      DEFAULT_SETTINGS,
    );
    expect(plain).not.toContain("lettrine");
  });

  it("round-trips the drop cap and its line count", () => {
    const document = dropCap(4);
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    // A second export is byte-identical, so a save/load cycle does not drift.
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
    expect(unrepresentableLatexFeatures(latex)).toEqual([]);
  });

  it("keeps marks on the dropped word", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { dropCapLines: 3 },
          content: [
            {
              type: "text",
              text: "Bold opening words.",
              marks: [{ type: "bold" }],
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latex).toContain(
      "\\lettrine[lines=3]{\\textbf{B}}{\\textbf{old}} \\textbf{opening words.}",
    );
    expect(latexToDocument(latex, DEFAULT_SETTINGS).document).toEqual(document);
  });

  it("keeps a styled opening word from fusing across the drop cap", () => {
    const styled = (marks: DocumentMark[]): SentenceDocument => ({
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { dropCapLines: 3 },
          content: [{ type: "text", text: "Red opening words.", marks }],
        },
      ],
    });
    // A style declaration such as \color{red} ends with a space the parser
    // reads as part of the command, so the separator has to sit outside it.
    const marksList: DocumentMark[][] = [
      [{ type: "color", attrs: { color: "#c00000" } }],
      [{ type: "fontFamily", attrs: { family: "times" } }],
      [{ type: "fontSize", attrs: { size: "large" } }],
    ];
    for (const marks of marksList) {
      const document = styled(marks);
      const latex = documentToLatex(document, DEFAULT_SETTINGS);
      const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
      expect(documentPlainText(parsed.document)).toBe("Red opening words.");
      expect(parsed.document).toEqual(document);
      expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
    }
    // A plain space between two differently marked runs is still a node of its
    // own: the separator repair must not paint it with the previous run's mark.
    const mixed: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { dropCapLines: 3 },
          content: [
            { type: "text", text: "Bold", marks: [{ type: "bold" }] },
            { type: "text", text: " " },
            { type: "text", text: "italic.", marks: [{ type: "italic" }] },
          ],
        },
      ],
    };
    const mixedLatex = documentToLatex(mixed, DEFAULT_SETTINGS);
    expect(latexToDocument(mixedLatex, DEFAULT_SETTINGS).document).toEqual(mixed);
  });

  it("reads a hand-written lettrine and keeps a centred paragraph centred", () => {
    const parsed = latexToDocument(
      wrap("\\lettrine[lines=4]{A}{nd} so on."),
      DEFAULT_SETTINGS,
    );
    expect(parsed.document.content).toEqual([
      {
        type: "paragraph",
        attrs: { dropCapLines: 4 },
        content: [{ type: "text", text: "And so on." }],
      },
    ]);
    // lettrine's own default is two lines when the option is absent.
    const bare = latexToDocument(wrap("\\lettrine{A}{nd} so on."), DEFAULT_SETTINGS);
    expect(documentToLatex(bare.document, bare.settings)).toContain(
      "\\lettrine[lines=2]{A}{nd} so on.",
    );
    const centred: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { textAlign: "center", dropCapLines: 3 },
          content: [{ type: "text", text: "Wide opening words." }],
        },
      ],
    };
    const centredLatex = documentToLatex(centred, DEFAULT_SETTINGS);
    expect(centredLatex).toContain(
      "{\\centering\n\\lettrine[lines=3]{W}{ide} opening words.\n\\par}",
    );
    expect(latexToDocument(centredLatex, DEFAULT_SETTINGS).document).toEqual(centred);
  });

  it("reports lettrine options the visual model cannot hold", () => {
    expect(
      unrepresentableLatexFeatures(
        wrap("\\lettrine[lines=3,lhang=0.2]{L}{arge} text."),
      ),
    ).toContain("a hand-written drop cap option");
    // The exporter's own spelling never looks hand-written to the importer.
    expect(
      unrepresentableLatexFeatures(wrap("\\lettrine[lines=3]{L}{arge} text.")),
    ).toEqual([]);
  });

  it("keeps the committed PAR-09 fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-09");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    expect(tex).toContain("\\usepackage{lettrine}");
    expect(tex).toContain("\\lettrine[lines=3]{L}{arge}");
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
    const parsed = latexToDocument(tex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(saved.document);
    expect(parsed.settings.preamble).toBe("");
  });
});

describe("endnotes", () => {
  const wrap = (body: string) =>
    `\\documentclass{article}\n\\begin{document}\n${body}\n\\end{document}\n`;

  const documentWithEndnotes: SentenceDocument = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "The result needs a citation." },
          { type: "endnote", attrs: { text: "First note." } },
        ],
      },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "A second claim." },
          { type: "endnote", attrs: { text: "Second note." } },
        ],
      },
    ],
  };

  it("writes one endnotes block before the end of the document", () => {
    const latex = documentToLatex(documentWithEndnotes, settings);
    expect(latex).toContain("\\usepackage{endnotes}");
    expect(latex).toContain("\\endnote{First note.}");
    expect(latex).toContain("\\endnote{Second note.}");
    // PAR-11 assertion: the anchor is \endnote, the text is printed by exactly
    // one \theendnotes, and no note ever becomes a \footnote.
    expect(latex.match(/\\theendnotes/g)).toHaveLength(1);
    const block = latex.indexOf("\\theendnotes");
    expect(block).toBeGreaterThan(latex.indexOf("\\endnote{Second note.}"));
    expect(block).toBeLessThan(latex.indexOf("\\end{document}"));
    expect(latex).not.toContain("\\footnote");
  });

  it("round-trips endnote anchors and their text", () => {
    const latex = documentToLatex(documentWithEndnotes, settings);
    const parsed = latexToDocument(latex, settings).document;
    expect(parsed).toEqual(documentWithEndnotes);
    expect(documentToLatex(parsed, settings)).toBe(latex);
  });

  it("reads a hand-written endnote and the generated notes block", () => {
    const parsed = latexToDocument(
      wrap("Body text \\endnote{Note at the end.} continues.\n\n\\theendnotes"),
      DEFAULT_SETTINGS,
    ).document;
    const note = parsed.content[0]?.content?.find((node) => node.type === "endnote");
    expect(note?.attrs?.text).toBe("Note at the end.");
    const exported = documentToLatex(parsed, DEFAULT_SETTINGS);
    expect(exported).toContain("\\endnote{Note at the end.}");
    expect(exported.match(/\\theendnotes/g)).toHaveLength(1);
    expect(exported).not.toContain("\\footnote");
  });

  it("keeps the optional number of an endnote", () => {
    const parsed = latexToDocument(
      wrap("Pinned \\endnote[2]{manual mark} end.\n\n\\theendnotes"),
      DEFAULT_SETTINGS,
    ).document;
    const note = parsed.content[0]?.content?.find((node) => node.type === "endnote");
    expect(note?.attrs).toEqual({ text: "manual mark", number: "2" });
    expect(documentToLatex(parsed, DEFAULT_SETTINGS)).toContain(
      "\\endnote[2]{manual mark}",
    );
  });

  it("loads nothing for a document without endnotes", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Plain body." }],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).not.toContain("\\usepackage{endnotes}");
    expect(latex).not.toContain("\\theendnotes");
  });

  it("protects an endnote inside a heading and keeps it out of the contents entry", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 1 },
          content: [
            { type: "text", text: "Heading endnote" },
            { type: "endnote", attrs: { text: "Heading note" } },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain(
      "\\section[Heading endnote]{Heading endnote\\protect\\endnote{Heading note}}",
    );
    // The implicit short title is the exporter's own spelling, not a short
    // title the document holds, so the heading round-trips without one.
    const parsed = latexToDocument(latex, settings).document;
    expect(parsed).toEqual(document);
  });

  it("reads \\theendnotes directly after the paragraph that holds the anchor", () => {
    const parsed = latexToDocument(
      wrap("Body \\endnote{Note.}\n\\theendnotes"),
      DEFAULT_SETTINGS,
    ).document;
    const note = parsed.content[0]?.content?.find((node) => node.type === "endnote");
    expect(note?.attrs?.text).toBe("Note.");
  });

  it("loads the bibliography for a citation that lives only in an endnote", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Claim." },
            { type: "endnote", attrs: { text: "See \\citet{smith2020}." } },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("\\printbibliography");
    expect(latex).toContain("\\endnote{See \\citet{smith2020}.}");
  });

  it("keeps the committed PAR-11 fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-11");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    expect(tex).toContain("\\usepackage{endnotes}");
    expect(tex).toContain("\\endnote{");
    expect(tex.match(/\\theendnotes/g)).toHaveLength(1);
    expect(tex.indexOf("\\theendnotes")).toBeGreaterThan(tex.indexOf("\\endnote{"));
    expect(tex.indexOf("\\theendnotes")).toBeLessThan(tex.indexOf("\\end{document}"));
    expect(tex).not.toContain("\\footnote");
    // The exporter's own spelling never looks hand-written to the importer.
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
    const parsed = latexToDocument(tex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(saved.document);
  });
});

describe("converting footnotes and endnotes (PAR-34)", () => {
  const documentWithFootnotes: SentenceDocument = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "First claim." },
          { type: "footnote", attrs: { text: "First note." } },
        ],
      },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Second claim." },
          { type: "footnote", attrs: { text: "Second note." } },
        ],
      },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Third claim." },
          { type: "footnote", attrs: { text: "Third note." } },
        ],
      },
    ],
  };

  it("moves three footnotes to the end with one notes block and no footnote left", () => {
    const converted = convertNotes(documentWithFootnotes, "endnote");
    expect(converted).not.toBe(documentWithFootnotes);
    // The source document is not mutated.
    expect(documentWithFootnotes.content[0]?.content?.[1]?.type).toBe("footnote");
    expect(converted.content.every((node) => node.content?.[1]?.type === "endnote")).toBe(true);

    const latex = documentToLatex(converted, settings);
    // PAR-34 assertion: no \footnote remains, each anchor is \endnote, and one
    // \theendnotes prints them at the document end.
    expect(latex.match(/\\endnote\{/g)).toHaveLength(3);
    expect(latex).not.toContain("\\footnote");
    expect(latex.match(/\\theendnotes/g)).toHaveLength(1);
    expect(latex.match(/\\usepackage\{endnotes\}/g)).toHaveLength(1);
    const notesBlock = latex.indexOf("\\theendnotes");
    expect(notesBlock).toBeGreaterThan(latex.indexOf("\\endnote{Third note.}"));
    expect(notesBlock).toBeLessThan(latex.indexOf("\\end{document}"));

    const parsed = latexToDocument(latex, settings).document;
    expect(parsed).toEqual(converted);
    expect(documentToLatex(parsed, settings)).toBe(latex);
  });

  it("converts endnotes back to footnotes and removes the endnotes block", () => {
    const endnotes = convertNotes(documentWithFootnotes, "endnote");
    const back = convertNotes(endnotes, "footnote");
    expect(back).toEqual(documentWithFootnotes);

    const latex = documentToLatex(back, settings);
    expect(latex.match(/\\footnote\{/g)).toHaveLength(3);
    expect(latex).not.toContain("\\endnote");
    expect(latex).not.toContain("\\theendnotes");
    expect(latex).not.toContain("\\usepackage{endnotes}");

    const parsed = latexToDocument(latex, settings).document;
    expect(parsed).toEqual(documentWithFootnotes);
    expect(documentToLatex(parsed, settings)).toBe(latex);
  });

  it("keeps pinned numbers and converts notes nested in blocks", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 1 },
          content: [
            { type: "text", text: "Heading" },
            { type: "footnote", attrs: { text: "Pinned note.", number: "2" } },
          ],
        },
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  content: [
                    { type: "text", text: "Item" },
                    { type: "footnote", attrs: { text: "Nested note." } },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const converted = convertNotes(document, "endnote");
    expect(converted.content[1]?.content?.[0]?.content?.[0]?.content?.[1]?.type).toBe(
      "endnote",
    );
    const latex = documentToLatex(converted, settings);
    expect(latex).toContain("\\protect\\endnote[2]{Pinned note.}");
    expect(latex).toContain("\\endnote{Nested note.}");
    expect(latex).not.toContain("\\footnote");
    expect(latex.match(/\\theendnotes/g)).toHaveLength(1);
    expect(latexToDocument(latex, settings).document).toEqual(converted);
  });

  it("returns the same document when there is nothing to convert", () => {
    const plain: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Plain body." }] }],
    };
    expect(convertNotes(plain, "endnote")).toBe(plain);
    expect(convertNotes(plain, "footnote")).toBe(plain);
    const endnotes = convertNotes(documentWithFootnotes, "endnote");
    expect(convertNotes(endnotes, "endnote")).toBe(endnotes);
  });

  it("keeps the committed PAR-34 fixture in step with the converter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-34");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    const body = tex.slice(tex.indexOf("\\begin{document}"));
    expect(body.match(/\\endnote\{/g)).toHaveLength(3);
    expect(body.match(/\\theendnotes/g)).toHaveLength(1);
    expect(body).not.toContain("\\footnote");
    // The fixture's endnotes convert back to footnotes and forward again to
    // the same model and source, so both directions round-trip.
    const footnotes = convertNotes(saved.document, "footnote");
    const footnoteLatex = documentToLatex(footnotes, saved.settings);
    expect(footnoteLatex.match(/\\footnote\{/g)).toHaveLength(3);
    expect(footnoteLatex).not.toContain("\\endnote");
    expect(convertNotes(footnotes, "endnote")).toEqual(saved.document);
    expect(documentToLatex(convertNotes(footnotes, "endnote"), saved.settings)).toBe(tex);
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
    const parsed = latexToDocument(tex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(saved.document);
  });
});

describe("converting a table to text and back (PAR-56)", () => {
  const cell = (type: "tableHeader" | "tableCell", text: string): DocumentNode => ({
    type,
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  });
  const tableDocument = (rows: string[][]): SentenceDocument => ({
    type: "doc",
    content: [
      {
        type: "table",
        content: rows.map((row, rowIndex) => ({
          type: "tableRow",
          content: row.map((text) => cell(rowIndex === 0 ? "tableHeader" : "tableCell", text)),
        })),
      },
    ],
  });
  const threeByThree = [
    ["Label", "Value", "Unit"],
    ["Alpha", "1", "kg"],
    ["Beta", "2", "cm"],
  ];

  it("turns each row into a tab-separated paragraph and removes the tabular", () => {
    const document = tableDocument(threeByThree);
    const text = convertTableToText(document);
    expect(text).not.toBe(document);
    expect(text.content).toHaveLength(3);
    expect(
      text.content.map((node) =>
        (node.content ?? []).map((child) => child.text ?? "").join(""),
      ),
    ).toEqual(["Label\tValue\tUnit", "Alpha\t1\tkg", "Beta\t2\tcm"]);
    for (const paragraph of text.content) {
      expect(paragraph.type).toBe("paragraph");
      expect(paragraph.content?.filter((child) => child.type === "text")).toHaveLength(1);
    }
    const latex = documentToLatex(text, settings);
    // PAR-56 assertion: the text form has no tabular (or table float), and the
    // rows survive as one tab-separated line each.
    expect(latex).not.toContain("\\begin{tabular}");
    expect(latex).not.toContain("\\begin{table}");
    expect(latex).toContain("Label\tValue\tUnit");
    expect(latex).toContain("Alpha\t1\tkg");
    expect(latex).toContain("Beta\t2\tcm");
    // The text paragraphs are valid source and parse back to the same model.
    expect(latexToDocument(latex, settings).document).toEqual(text);
  });

  it("turns tab-separated lines back into a tabular and escapes cell text", () => {
    const text: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Name\tScore\tNote" }],
        },
        {
          type: "paragraph",
          content: [{ type: "text", text: "Ada\t100%\tA & B" }],
        },
        {
          type: "paragraph",
          content: [{ type: "text", text: "Grace\t$5_0\t{x}" }],
        },
      ],
    };
    const table = convertTextToTable(text);
    expect(table).not.toBe(text);
    expect(table.content).toHaveLength(1);
    const node = table.content[0];
    expect(node?.type).toBe("table");
    expect(node?.content).toHaveLength(3);
    // PAR-56 assertion: converting back restores the same 3x3 cell count.
    expect(
      node?.content?.reduce((total, row) => total + (row.content?.length ?? 0), 0),
    ).toBe(9);
    expect(node?.content?.[0]?.content?.every((entry) => entry.type === "tableHeader")).toBe(true);
    expect(
      node?.content?.[1]?.content?.map((entry) => entry.content?.[0]?.content?.[0]?.text),
    ).toEqual(["Ada", "100%", "A & B"]);
    const latex = documentToLatex(table, settings);
    expect(latex).toContain("\\begin{tabular}{lll}");
    expect(latex).toContain("100\\%");
    expect(latex).toContain("A \\& B");
    expect(latex).toContain("\\$5\\_0");
    expect(latex).toContain("\\{x\\}");
    expect(latex).not.toContain("Ada\t");
    expect(latexToDocument(latex, settings).document).toEqual(table);
    expect(
      convertTableToText(table).content.map((paragraph) => paragraph.content?.[0]?.text),
    ).toEqual(["Name\tScore\tNote", "Ada\t100%\tA & B", "Grace\t$5_0\t{x}"]);
  });

  it("round-trips the 3x3 table through text and back unchanged", () => {
    const document = tableDocument(threeByThree);
    const text = convertTableToText(document);
    const restored = convertTextToTable(text);
    expect(restored).toEqual(document);
    const originalLatex = documentToLatex(document, settings);
    const restoredLatex = documentToLatex(restored, settings);
    expect(restoredLatex).toBe(originalLatex);
    expect(latexToDocument(restoredLatex, settings).document).toEqual(document);
    const plain: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Plain body." }] }],
    };
    expect(convertTableToText(plain)).toBe(plain);
    expect(convertTextToTable(plain)).toBe(plain);
  });

  it("groups each run of tabbed paragraphs separately and leaves prose alone", () => {
    const text: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Before." }] },
        { type: "paragraph", content: [{ type: "text", text: "A\tB" }] },
        { type: "paragraph", content: [{ type: "text", text: "C\tD" }] },
        { type: "paragraph", content: [{ type: "text", text: "Between." }] },
        { type: "paragraph", content: [{ type: "text", text: "E\tF" }] },
        { type: "paragraph", content: [{ type: "text", text: "G\tH" }] },
        { type: "paragraph", content: [{ type: "text", text: "After." }] },
      ],
    };
    const converted = convertTextToTable(text);
    expect(converted.content.map((node) => node.type)).toEqual([
      "paragraph",
      "table",
      "paragraph",
      "table",
      "paragraph",
    ]);
    expect(converted.content[1]?.content).toHaveLength(2);
    expect(converted.content[3]?.content).toHaveLength(2);
    const latex = documentToLatex(converted, settings);
    expect(latex.match(/\\begin\{tabular\}/g)).toHaveLength(2);
    expect(latexToDocument(latex, settings).document).toEqual(converted);
  });

  it("keeps the committed PAR-56 fixture in step with the converter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-56");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    expect(latexToDocument(tex, saved.settings).document).toEqual(saved.document);
    const table = saved.document.content[0];
    expect(table?.type).toBe("table");
    expect(table?.content).toHaveLength(3);
    expect(
      table?.content?.reduce((total, row) => total + (row.content?.length ?? 0), 0),
    ).toBe(9);
    // PAR-56 assertion: converting to text removes the tabular entirely, and
    // converting back restores the same cell count with the same source.
    const textDocument = convertTableToText(saved.document);
    const textSource = documentToLatex(textDocument, saved.settings);
    expect(textSource).not.toContain("\\begin{tabular}");
    expect(textSource).not.toContain("\\begin{table}");
    expect(textSource.match(/\t/g)).toHaveLength(6);
    expect(latexToDocument(textSource, saved.settings).document).toEqual(textDocument);
    const restored = convertTextToTable(textDocument);
    expect(restored).toEqual(saved.document);
    const restoredTable = restored.content[0];
    expect(
      restoredTable?.content?.reduce((total, row) => total + (row.content?.length ?? 0), 0),
    ).toBe(9);
    expect(documentToLatex(restored, saved.settings)).toBe(tex);
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
    expect(unrepresentableLatexFeatures(textSource)).toEqual([]);
  });
});

describe("line numbering", () => {
  const document: SentenceDocument = {
    type: "doc",
    content: [
      {
        type: "heading",
        attrs: { level: 1 },
        content: [{ type: "text", text: "First" }],
      },
      { type: "paragraph", content: [{ type: "text", text: "Alpha." }] },
      {
        type: "heading",
        attrs: { level: 1 },
        content: [{ type: "text", text: "Second" }],
      },
      { type: "paragraph", content: [{ type: "text", text: "Beta." }] },
    ],
  };
  const wrap = (body: string, preamble = "\\usepackage{lineno}\n") =>
    `\\documentclass{article}\n${preamble}\\begin{document}\n${body}\n\\end{document}\n`;

  it("writes no line numbering for the defaults", () => {
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latex).not.toContain("lineno");
    expect(latex).not.toContain("\\linenumbers");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(parsed.settings.lineNumbers).toBe(false);
    expect(parsed.settings.lineNumberRestart).toBe("continuous");
  });

  it("numbers continuously through the document unless a restart is asked for", () => {
    const latex = documentToLatex(document, {
      ...DEFAULT_SETTINGS,
      lineNumbers: true,
    });
    expect(latex).toContain("\\usepackage{lineno}\\linenumbers\n");
    // Continuous numbering is one preamble switch: the body never resets it.
    expect(latex.slice(latex.indexOf("\\begin{document}"))).not.toContain(
      "\\linenumbers",
    );
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.settings.lineNumbers).toBe(true);
    expect(parsed.settings.lineNumberRestart).toBe("continuous");
  });

  it("restarts the count at each section boundary", () => {
    const latex = documentToLatex(document, {
      ...DEFAULT_SETTINGS,
      lineNumbers: true,
      lineNumberRestart: "eachSection",
    });
    // The starred form resets lineno's counter; the plain form would resume.
    expect(latex).toContain("\\usepackage{lineno}\\linenumbers*");
    const body = latex.slice(latex.indexOf("\\begin{document}"));
    // A reset stands before every \section, so section 2 starts again at 1.
    expect(body.match(/\\linenumbers\*\n\n\\section\{/g)).toHaveLength(2);
    expect(body.indexOf("\\linenumbers*")).toBeLessThan(
      body.indexOf("\\section{First}"),
    );
  });

  it("keeps the reset outside an aligned heading's group", () => {
    const centered: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 1, textAlign: "center" },
          content: [{ type: "text", text: "First" }],
        },
        {
          type: "heading",
          attrs: { level: 1, textAlign: "center" },
          content: [{ type: "text", text: "Second" }],
        },
      ],
    };
    const latex = documentToLatex(centered, {
      ...DEFAULT_SETTINGS,
      lineNumbers: true,
      lineNumberRestart: "eachSection",
    });
    // The heading's alignment group is opaque to the block parser, so the
    // reset has to be a block of its own to stay importable.
    expect(latex).toContain("\\linenumbers*\n\n{\\centering\n\\section{First}");
    expect(unrepresentableLatexFeatures(latex)).toEqual([]);
    expect(latexToDocument(latex, DEFAULT_SETTINGS).document).toEqual(centered);
  });

  it("does not restart at a subsection", () => {
    const nested: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 1 },
          content: [{ type: "text", text: "First" }],
        },
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "Detail" }],
        },
        { type: "paragraph", content: [{ type: "text", text: "Alpha." }] },
      ],
    };
    const latex = documentToLatex(nested, {
      ...DEFAULT_SETTINGS,
      lineNumbers: true,
      lineNumberRestart: "eachSection",
    });
    expect(
      latex.slice(latex.indexOf("\\begin{document}")).match(/\\linenumbers\*/g),
    ).toHaveLength(1);
  });

  it("round-trips the restart setting", () => {
    const configured: ProjectSettings = {
      ...DEFAULT_SETTINGS,
      lineNumbers: true,
      lineNumberRestart: "eachSection",
    };
    const latex = documentToLatex(document, configured);
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(parsed.settings.lineNumbers).toBe(true);
    expect(parsed.settings.lineNumberRestart).toBe("eachSection");
    // A second export is byte-identical, so a save/load cycle does not drift.
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("reads a hand-written lineno switch", () => {
    const continuous = latexToDocument(
      wrap("\\linenumbers\n\nText."),
      DEFAULT_SETTINGS,
    );
    expect(continuous.settings.lineNumbers).toBe(true);
    expect(continuous.settings.lineNumberRestart).toBe("continuous");
    // The switch is page setup, not text.
    expect(documentPlainText(continuous.document)).toBe("Text.");
    const restarting = latexToDocument(
      wrap("Preamble.\n\n\\linenumbers*\n\nText."),
      DEFAULT_SETTINGS,
    );
    expect(restarting.settings.lineNumbers).toBe(true);
    expect(restarting.settings.lineNumberRestart).toBe("eachSection");
    expect(documentPlainText(restarting.document)).toBe("Preamble.\n\nText.");
    // Loading lineno without switching it on is not numbering.
    const off = latexToDocument(wrap("Text.", ""), DEFAULT_SETTINGS);
    expect(off.settings.lineNumbers).toBe(false);
  });

  it("reports line numbering the visual model cannot hold", () => {
    expect(
      unrepresentableLatexFeatures(
        wrap(
          "One.\n\n\\nolinenumbers\n\nTwo.",
          "\\usepackage{lineno}\\linenumbers\n",
        ),
      ),
    ).toContain("a mid-document line numbering change");
    expect(
      unrepresentableLatexFeatures(
        wrap("Text.", "\\usepackage{lineno}\n\\linenumbers\n\\nolinenumbers\n"),
      ),
    ).toContain("a mid-document line numbering change");
    expect(
      unrepresentableLatexFeatures(wrap("One.\n\n\\linenumbers\n\nTwo.")),
    ).toContain("a mid-document line numbering change");
    // The exporter's own per-section reset is not a hand-written switch.
    expect(
      unrepresentableLatexFeatures(
        documentToLatex(document, {
          ...DEFAULT_SETTINGS,
          lineNumbers: true,
          lineNumberRestart: "eachSection",
        }),
      ),
    ).toEqual([]);
    // Verbatim shows the command as typed, so it is code, not page setup.
    expect(
      unrepresentableLatexFeatures(
        wrap("\\begin{verbatim}\n\\nolinenumbers\n\\end{verbatim}"),
      ),
    ).toEqual([]);
  });

  it("keeps the committed PAR-22 fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-22");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    // Acceptance line: section 2 opens with a reset, so its first line is 1.
    const second = tex.indexOf("\\section{Second}");
    expect(second).toBeGreaterThan(-1);
    expect(tex.slice(0, second)).toMatch(/\\linenumbers\*\n\n$/);
    // The exporter's own spelling never looks hand-written to the importer.
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
    const parsed = latexToDocument(tex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(saved.document);
    expect(parsed.settings.lineNumbers).toBe(true);
    expect(parsed.settings.lineNumberRestart).toBe("eachSection");
  });
});

describe("comparing a document with a baseline", () => {
  const root = resolve(process.cwd(), "qa", "fixtures", "PAR-24");
  const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
    document: SentenceDocument;
    settings: ProjectSettings;
  };
  const clean = readFileSync(resolve(root, "document.tex"), "utf8");
  const baseline = readFileSync(resolve(root, "baseline.tex"), "utf8");

  it("keeps the committed PAR-24 fixture in step with the exporter", () => {
    expect(documentToLatex(saved.document, saved.settings)).toBe(clean);
    const parsed = latexToDocument(clean, saved.settings);
    expect(parsed.document).toEqual(saved.document);
  });

  it("marks insertions and deletions only in the out-of-band source", () => {
    const diff = latexDiff(baseline, clean);
    // The comparison carries latexdiff's markup...
    expect(diff.source).toContain("\\DIFadd{compared}");
    expect(diff.source).toContain("\\DIFdel{baseline}");
    expect(diff.source).toContain("\\DIFadd{revised}");
    expect(diff.source).toContain("\\DIFdel{original}");
    expect(diff.additions).toBe(2);
    expect(diff.deletions).toBe(2);
    // ...and the clean export stays byte-identical: running the comparison is
    // not an edit to the document.
    expect(clean).not.toMatch(/\\DIF(?:add|del)\b/);
    expect(documentToLatex(saved.document, saved.settings)).toBe(clean);
    // A comparison is a standalone source, so it declares the markup commands
    // it uses rather than assuming the document loaded colour.
    expect(diff.source).toContain("\\providecommand{\\DIFadd}");
    expect(diff.source).toContain("\\providecommand{\\DIFdel}");
    expect(diff.source).toContain("\\usepackage{xcolor}");
    expect(diff.source).toContain("\\begin{document}");
    // ulem is already in the generated preamble; loading it again with the
    // normalem option would clash, so the comparison must not redeclare it.
    expect(diff.source.match(/\\usepackage(?:\[[^\]]*\])?\{ulem\}/g)).toHaveLength(1);
  });

  it("declares the markup packages a bare preamble does not have", () => {
    const bare = [
      "\\documentclass{article}",
      "\\begin{document}",
      "PAR24 Old wording.",
      "\\end{document}",
    ].join("\n");
    const diff = latexDiff(bare, bare.replace("Old wording.", "New wording."));
    expect(diff.source).toContain("\\usepackage{xcolor}");
    expect(diff.source).toContain("\\usepackage[normalem]{ulem}");
  });

  it("writes no markup when the two versions match", () => {
    const diff = latexDiff(clean, clean);
    expect(diff.additions).toBe(0);
    expect(diff.deletions).toBe(0);
    expect(diff.source).not.toMatch(/\\DIF(?:add|del)\{/);
  });

  it("marks only the words that changed", () => {
    const diff = latexDiff(baseline, clean);
    expect(diff.source).toContain(
      "PAR24 The \\DIFdel{baseline} \\DIFadd{compared} sentence keeps the \\DIFdel{original} \\DIFadd{revised} wording.",
    );
  });

  it("does not wrap structural commands in the markup", () => {
    const before = [
      "\\documentclass{article}",
      "\\begin{document}",
      "\\section{Introduction}",
      "Text.",
      "\\end{document}",
    ].join("\n");
    const diff = latexDiff(before, before.replace("Introduction", "Background"));
    // A sectioning command is not a macro argument: wrapping it would not
    // compile, so the heading change stays unmarked rather than broken.
    expect(diff.source).not.toContain("\\DIFdel{\\section");
    expect(diff.source).not.toContain("\\DIFadd{\\section");
  });

  it("marks a changed equation with maths-safe deletion markup", () => {
    const before = [
      "\\documentclass{article}",
      "\\begin{document}",
      "\\begin{equation}",
      "x = 1",
      "\\end{equation}",
      "\\end{document}",
    ].join("\n");
    const diff = latexDiff(before, before.replace("x = 1", "x = 2"));
    expect(diff.source).toContain("\\DIFdel{1}");
    expect(diff.source).toContain("\\DIFadd{2}");
    // \\sout is text-mode only; the deletion keeps its colour in maths.
    expect(diff.source).toContain("\\ifmmode");
  });

  it("leaves table rows and verbatim blocks free of markup", () => {
    const table = [
      "\\documentclass{article}",
      "\\begin{document}",
      "\\begin{tabular}{ll}",
      "A & B \\\\",
      "\\end{tabular}",
      "\\end{document}",
    ].join("\n");
    const tableDiff = latexDiff(table, table.replace("A & B", "A & C"));
    // The alignment tab stays outside the markup.
    expect(tableDiff.source).not.toContain("\\DIFadd{A &");
    expect(tableDiff.source).not.toContain("\\DIFdel{A &");

    const verbatim = [
      "\\documentclass{article}",
      "\\begin{document}",
      "\\begin{verbatim}",
      "code old",
      "\\end{verbatim}",
      "\\end{document}",
    ].join("\n");
    const verbatimDiff = latexDiff(verbatim, verbatim.replace("code old", "code new"));
    expect(verbatimDiff.source).not.toMatch(/\\DIF(?:add|del)\{code/);
  });

  it("keeps the current environment when its kind changes", () => {
    const before = [
      "\\documentclass{article}",
      "\\begin{document}",
      "\\begin{itemize}",
      "\\item One",
      "\\end{itemize}",
      "\\end{document}",
    ].join("\n");
    const after = before.replace(/itemize/g, "enumerate");
    const diff = latexDiff(before, after);
    // Printing the baseline environment beside the current one would leave
    // mismatched \\begin/\\end pairs, so only the current list survives.
    expect(diff.source).not.toContain("\\begin{itemize}");
    expect(diff.source).not.toContain("\\end{itemize}");
    expect(diff.source.match(/\\begin\{enumerate\}/g)).toHaveLength(1);
    expect(diff.source.match(/\\end\{enumerate\}/g)).toHaveLength(1);
  });

  it("does not mark words with characters that are invalid in text mode", () => {
    const before = [
      "\\documentclass{article}",
      "\\begin{document}",
      "A foo_bar token.",
      "\\end{document}",
    ].join("\n");
    const diff = latexDiff(before, before.replace("foo_bar", "foo_baz"));
    expect(diff.source).not.toMatch(/\\DIF(?:add|del)\{foo_/);
    expect(diff.source).toContain("foo_baz");
    expect(diff.additions).toBe(0);
    expect(diff.deletions).toBe(0);
  });

  it("counts only the words the markup actually marks", () => {
    const before = [
      "\\documentclass{article}",
      "\\begin{document}",
      "% old note",
      "\\end{document}",
    ].join("\n");
    const diff = latexDiff(before, before.replace("% old note", "% new note"));
    expect(diff.source).not.toMatch(/\\DIF(?:add|del)\{/);
    expect(diff.additions).toBe(0);
    expect(diff.deletions).toBe(0);
  });

  it("takes the preamble from the current document, not the baseline", () => {
    const baselineWithOldPreamble = [
      "\\documentclass{article}",
      "\\usepackage{ancientpackage}",
      "\\begin{document}",
      "PAR24 old text.",
      "\\end{document}",
    ].join("\n");
    const diff = latexDiff(baselineWithOldPreamble, clean);
    expect(diff.source).not.toContain("ancientpackage");
    expect(diff.source).toContain("\\documentclass[11pt,a4paper]{article}");
  });
});

describe("PDF metadata (PAR-25)", () => {
  const document: SentenceDocument = {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Body." }] }],
  };
  const configured: ProjectSettings = {
    ...DEFAULT_SETTINGS,
    title: "A paper of record",
    author: "Ada Lovelace\nGrace Hopper",
    keywords: "typesetting, reproducibility",
  };

  it("writes one hypersetup block with the three document properties", () => {
    const latex = documentToLatex(document, {
      ...configured,
      title: "A 50% & paper",
    });
    expect(latex.match(/\\hypersetup/g)).toHaveLength(1);
    expect(latex).toContain(
      "\\hypersetup{pdftitle={A 50\\% \\& paper},pdfauthor={Ada Lovelace; Grace Hopper},pdfkeywords={typesetting, reproducibility}}",
    );
    // Each key appears once: hyperref would take a second value silently, so a
    // duplicate is a property the panel cannot show.
    for (const key of ["pdftitle", "pdfauthor", "pdfkeywords"]) {
      expect(latex.match(new RegExp(`${key}=`, "g"))).toHaveLength(1);
    }
  });

  it("writes no block when the properties are empty", () => {
    const latex = documentToLatex(document, {
      ...DEFAULT_SETTINGS,
      title: "",
      author: "",
      keywords: "",
    });
    expect(latex).not.toContain("\\hypersetup");
    // Hyperref is still loaded: links need it even without metadata.
    expect(latex).toContain("\\usepackage[hidelinks]{hyperref}");
  });

  it("writes only the properties that are set", () => {
    const latex = documentToLatex(document, {
      ...DEFAULT_SETTINGS,
      title: "",
      keywords: "",
      author: "Ada Lovelace",
    });
    expect(latex).toContain("\\hypersetup{pdfauthor={Ada Lovelace}}");
  });

  it("round-trips the three properties", () => {
    const latex = documentToLatex(document, configured);
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(parsed.settings.title).toBe("A paper of record");
    expect(parsed.settings.author).toBe("Ada Lovelace\nGrace Hopper");
    expect(parsed.settings.keywords).toBe("typesetting, reproducibility");
    // A second export is byte-identical, so save and load do not drift.
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("reads the properties from a source that has no typeset commands", () => {
    const source = [
      "\\documentclass{article}",
      "\\usepackage{hyperref}",
      "\\hypersetup{pdftitle={A 50\\% \\& paper \\textasciitilde{} draft},pdfauthor={Ada Lovelace; Grace Hopper},pdfkeywords={typesetting, reproducibility}}",
      "\\begin{document}",
      "Body.",
      "\\end{document}",
      "",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS);
    // Escaped text decodes like the typeset commands do, and the keywords
    // value keeps its own commas.
    expect(parsed.settings.title).toBe("A 50% & paper ~ draft");
    expect(parsed.settings.author).toBe("Ada Lovelace\nGrace Hopper");
    expect(parsed.settings.keywords).toBe("typesetting, reproducibility");
  });

  it("lets the typeset commands win over the info dictionary", () => {
    const source = [
      "\\documentclass{article}",
      "\\hypersetup{pdftitle={Info title},pdfauthor={Info Author},pdfkeywords={info}}",
      "\\title{Typeset title}",
      "\\author{Typeset Author}",
      "\\begin{document}",
      "\\maketitle",
      "\\keywords{typeset}",
      "Body.",
      "\\end{document}",
      "",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS);
    expect(parsed.settings.title).toBe("Typeset title");
    expect(parsed.settings.author).toBe("Typeset Author");
    expect(parsed.settings.keywords).toBe("typeset");
  });

  it("moves a metadata command set after begin document into settings", () => {
    const source = [
      "\\documentclass{article}",
      "\\usepackage{hyperref}",
      "\\begin{document}",
      "\\hypersetup{pdftitle={A paper of record}}",
      "",
      "Body.",
      "\\end{document}",
      "",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS);
    expect(parsed.settings.title).toBe("A paper of record");
    // The command is the panel's spelling now, not a block in the body.
    expect(documentPlainText(parsed.document)).toBe("Body.");
    expect(JSON.stringify(parsed.document)).not.toContain("hypersetup");
  });

  it("moves a multi-line metadata block out of the preamble", () => {
    const source = [
      "\\documentclass{article}",
      "\\hypersetup{",
      "  pdftitle={A paper of record},",
      "  pdfauthor={Ada Lovelace}",
      "}",
      "\\begin{document}",
      "Body.",
      "\\end{document}",
      "",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS);
    expect(parsed.settings.title).toBe("A paper of record");
    expect(parsed.settings.author).toBe("Ada Lovelace");
    expect(parsed.settings.preamble).toBe("");
    // The regenerated source carries one block, not the source's plus ours.
    const exported = documentToLatex(parsed.document, parsed.settings);
    expect(exported.match(/\\hypersetup/g)).toHaveLength(1);
  });

  it("keeps hyperref options that the panel does not own", () => {
    const source = [
      "\\documentclass{article}",
      "\\hypersetup{colorlinks=true,pdftitle={Info title}}",
      "\\begin{document}",
      "Body.",
      "\\end{document}",
      "",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS);
    // The metadata key moves into settings; the hyperref option stays with the
    // project, spelled as the source had it.
    expect(parsed.settings.title).toBe("Info title");
    expect(parsed.settings.preamble).toContain("\\hypersetup{colorlinks=true}");
    expect(parsed.settings.preamble).not.toContain("pdftitle");
    // Re-exporting carries one pdftitle: the panel's, not the project's too.
    const exported = documentToLatex(parsed.document, parsed.settings);
    expect(exported.match(/pdftitle=/g)).toHaveLength(1);
  });

  it("ignores a metadata command that is commented out", () => {
    const source = [
      "\\documentclass{article}",
      "% \\hypersetup{pdftitle={Draft title}}",
      "\\begin{document}",
      "% \\hypersetup{pdftitle={Draft body title}}",
      "Body.",
      "\\end{document}",
      "",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS);
    expect(parsed.settings.title).toBe(DEFAULT_SETTINGS.title);
    // The comments are still project text, not commands to move around.
    expect(parsed.settings.preamble).toContain("% \\hypersetup{pdftitle={Draft title}}");
  });

  it("leaves a verbatim sample that shows the command alone", () => {
    const source = [
      "\\documentclass{article}",
      "\\begin{document}",
      "\\begin{verbatim}",
      "\\hypersetup{pdftitle={Code sample}}",
      "\\end{verbatim}",
      "\\end{document}",
      "",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS);
    expect(parsed.settings.title).toBe(DEFAULT_SETTINGS.title);
    expect(JSON.stringify(parsed.document)).toContain("pdftitle={Code sample}");
  });

  it("round-trips keywords that hold braces and reserved characters", () => {
    const keywordList = "k, {v} & 50%";
    const latex = documentToLatex(document, {
      ...DEFAULT_SETTINGS,
      keywords: keywordList,
    });
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.settings.keywords).toBe(keywordList);
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("keeps the committed PAR-25 fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-25");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    // PAR-25 assertion: one \hypersetup block, no duplicate keys.
    expect(tex.match(/\\hypersetup/g)).toHaveLength(1);
    const line = tex.split("\n").find((candidate) => candidate.includes("\\hypersetup")) ?? "";
    for (const key of ["pdftitle", "pdfauthor", "pdfkeywords"]) {
      expect(line.match(new RegExp(`${key}=`, "g"))).toHaveLength(1);
    }
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
    const parsed = latexToDocument(tex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(saved.document);
    expect(parsed.settings).toEqual(saved.settings);
    // The fixture survives a save and load with no drift at all.
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(tex);
  });
});

describe("editable style definitions (PAR-27)", () => {
  const document: SentenceDocument = {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "Intro." }] },
      { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Heading" }] },
      { type: "paragraph", content: [{ type: "text", text: "Body." }] },
    ],
  };
  const defaults: ProjectSettings = { ...DEFAULT_SETTINGS, title: "" };
  // Heading 1 is bold in article.cls, so 14 pt bold with 6 pt before is a
  // size and spacing override only; the definition still spells \bfseries.
  const configured: ProjectSettings = {
    ...defaults,
    styles: { "heading-1": { fontSize: 14, spaceBefore: 6 } },
  };
  const defaultSource = documentToLatex(document, defaults);

  it("leaves an untouched document without titlesec or a definition", () => {
    expect(defaultSource).not.toContain("titlesec");
    expect(defaultSource).not.toContain("\\titleformat");
    expect(defaultSource).not.toContain("\\titlespacing");
    // An empty styles object is the same as no styles at all.
    expect(documentToLatex(document, { ...defaults, styles: {} })).toBe(defaultSource);
  });

  it("writes one definition block for the edited style and none for the others", () => {
    const latex = documentToLatex(document, configured);
    expect(latex).toContain("\\usepackage{titlesec}");
    // PAR-27 assertion: exactly one definition block per edited style, and an
    // unedited heading keeps LaTeX's own definition (no block at all).
    expect(latex.match(/\\titleformat/g)).toHaveLength(1);
    expect(latex.match(/\\titleformat\{\\section\}/g)).toHaveLength(1);
    expect(latex).not.toContain("\\titleformat{\\subsection}");
    expect(latex).not.toContain("\\titleformat{\\subsubsection}");
    expect(latex).toContain(
      "\\titleformat{\\section}{\\normalfont\\fontsize{14}{16.8}\\selectfont\\bfseries}{\\thesection}{1em}{}",
    );
    expect(latex).toContain(
      "\\titlespacing*{\\section}{0pt}{6pt}{2.3ex plus .2ex}",
    );
    expect(latex.match(/\\titlespacing/g)).toHaveLength(1);
  });

  it("round-trips the edited style and reverts to the default block", () => {
    const latex = documentToLatex(document, configured);
    const parsed = latexToDocument(latex, defaults);
    expect(parsed.document).toEqual(document);
    // The style is a setting, not project preamble: it must not accumulate.
    expect(parsed.settings.preamble).toBe("");
    // \titleformat must not be read as the document's \title.
    expect(parsed.settings.title).toBe("");
    expect(parsed.settings.styles).toEqual({
      "heading-1": { fontSize: 14, spaceBefore: 6 },
    });
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
    // Revert: dropping the definition restores the byte-identical default.
    const reverted = { ...parsed.settings, styles: {} };
    expect(documentToLatex(parsed.document, reverted)).toBe(defaultSource);
  });

  it("edits one heading level without redefining the others", () => {
    const latex = documentToLatex(document, {
      ...defaults,
      styles: { "heading-2": { fontSize: 16 } },
    });
    expect(latex.match(/\\titleformat/g)).toHaveLength(1);
    expect(latex).toContain(
      "\\titleformat{\\subsection}{\\normalfont\\fontsize{16}{19.2}\\selectfont\\bfseries}{\\thesubsection}{1em}{}",
    );
    expect(latex).not.toContain("\\titleformat{\\section}");
    expect(latex).not.toContain("\\titleformat{\\subsubsection}");
    // The size override alone keeps the class's spacing.
    expect(latex).not.toContain("\\titlespacing");
  });

  it("keeps bold off and italic on through the source", () => {
    const latex = documentToLatex(document, {
      ...defaults,
      styles: { "heading-3": { bold: false, italic: true, spaceAfter: 8 } },
    });
    expect(latex).toContain(
      "\\titleformat{\\subsubsection}{\\normalfont\\normalsize\\itshape}{\\thesubsubsection}{1em}{}",
    );
    expect(latex).toContain(
      "\\titlespacing*{\\subsubsection}{0pt}{3.25ex plus 1ex minus .2ex}{8pt}",
    );
    const parsed = latexToDocument(latex, defaults);
    expect(parsed.settings.styles).toEqual({
      "heading-3": { bold: false, italic: true, spaceAfter: 8 },
    });
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("leaves a hand-written titlesec block in the project preamble", () => {
    const preamble = [
      "\\usepackage{titlesec}",
      "\\titleformat{\\section}[runin]{\\bfseries\\color{red}}{\\thesection}{1em}{}",
    ].join("\n");
    const latex = documentToLatex(document, { ...defaults, preamble });
    const parsed = latexToDocument(latex, { ...defaults, preamble });
    // A block with a shape and colour the model cannot hold is the project's,
    // never a setting that an Apply would silently rewrite.
    expect(parsed.settings.styles).toBeUndefined();
    expect(parsed.settings.preamble).toContain("\\titleformat{\\section}[runin]");
  });

  it("keeps the committed PAR-44 fixture in step with the include exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-44");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    expect(latexToDocument(tex, saved.settings).document).toEqual(saved.document);
    // One \input per include, relative to the project root, no traversal.
    const inputs = [...tex.matchAll(/\\input\s*\{([^{}]*)\}/g)].map((match) => match[1]);
    expect(inputs).toHaveLength(1);
    const include = inputs[0];
    expect(normalizeIncludePath(include)).toBe(include);
    expect(include.startsWith("/")).toBe(false);
    expect(include.split("/")).not.toContain("..");
    // The path names a file that really exists inside the project folder.
    expect(existsSync(resolve(root, include))).toBe(true);
  });

  it("keeps the committed PAR-27 fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-27");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    expect(tex.match(/\\titleformat/g)).toHaveLength(1);
    const parsed = latexToDocument(tex, { ...saved.settings, styles: undefined });
    expect(parsed.settings).toEqual(saved.settings);
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(tex);
  });
});

describe("Paragraph dialog: indents and spacing", () => {
  const paragraph = (text: string, attrs?: Record<string, JSONValue>): DocumentNode => ({
    type: "paragraph",
    ...(attrs ? { attrs } : {}),
    content: [{ type: "text", text }],
  });
  const documentOf = (content: DocumentNode[]): SentenceDocument => ({
    type: "doc",
    content,
  });

  it("keeps a plain paragraph byte-identical to the golden export", () => {
    const latex = documentToLatex(
      documentOf([paragraph("Plain paragraph.")]),
      DEFAULT_SETTINGS,
    );
    expect(latex).toBe(String.raw`\documentclass[11pt,a4paper]{article}
\usepackage{fontspec}
\setmainfont[Extension=.otf, UprightFont=*-regular, BoldFont=*-bold, ItalicFont=*-italic, BoldItalicFont=*-bolditalic]{lmroman10}
\setsansfont[Extension=.otf, UprightFont=*-regular, BoldFont=*-bold, ItalicFont=*-oblique, BoldItalicFont=*-boldoblique]{lmsans10}
\setmonofont[Extension=.otf, UprightFont=*-regular, BoldFont=*-regular, ItalicFont=*-italic, BoldItalicFont=*-italic]{lmmono10}
\newfontfamily\sentenceTimes[Extension=.otf, UprightFont=*-regular, BoldFont=*-bold, ItalicFont=*-italic, BoldItalicFont=*-bolditalic]{texgyretermes}
\newfontfamily\sentenceArial[Extension=.otf, UprightFont=*-regular, BoldFont=*-bold, ItalicFont=*-italic, BoldItalicFont=*-bolditalic]{texgyreheros}
\newfontfamily\sentenceCourier[Extension=.otf, UprightFont=*-regular, BoldFont=*-bold, ItalicFont=*-italic, BoldItalicFont=*-bolditalic]{texgyrecursor}
\newfontfamily\sentencePalatino[Extension=.otf, UprightFont=*-regular, BoldFont=*-bold, ItalicFont=*-italic, BoldItalicFont=*-bolditalic]{texgyrepagella}
\setlength{\parskip}{10.0pt plus 2pt}
\setlength{\parindent}{1.5em}
\usepackage{amsmath,amssymb}
\usepackage{graphicx}
\usepackage{booktabs}
\usepackage{ulem}
\usepackage[numbers]{natbib}

\usepackage{microtype}
\usepackage[hidelinks]{hyperref}
\hypersetup{pdftitle={Untitled document}}
\usepackage{fancyhdr}
\usepackage[margin=1in]{geometry}
\providecommand{\keywords}[1]{\par\noindent\textbf{Keywords:} #1\par}

\pagestyle{fancy}
\fancyhf{}

\fancyfoot[C]{\thepage}
\renewcommand{\headrulewidth}{0pt}
\title{Untitled document}
\author{}
\date{}

\begin{document}
\maketitle





Plain paragraph.



\end{document}
`);
  });

  it("loads changepage only when a paragraph has a left or right indent", () => {
    const plain = documentToLatex(documentOf([paragraph("Body.")]), DEFAULT_SETTINGS);
    expect(plain).not.toContain("\\usepackage{changepage}");
    const indented = documentToLatex(
      documentOf([paragraph("Body.", { leftIndent: 2 })]),
      DEFAULT_SETTINGS,
    );
    expect(indented).toContain("\\usepackage{changepage}");
    expect(indented).toContain("\\begin{adjustwidth}{2cm}{0cm}");
    expect(indented).toContain("\\end{adjustwidth}");
  });

  it("groups consecutive paragraphs with the same indent into one adjustwidth block", () => {
    const latex = documentToLatex(
      documentOf([
        paragraph("One.", { leftIndent: 2 }),
        paragraph("Two.", { leftIndent: 2 }),
        paragraph("Plain."),
        paragraph("Right.", { rightIndent: 1.5 }),
        paragraph("Both.", { leftIndent: 2, rightIndent: 1.5 }),
      ]),
      DEFAULT_SETTINGS,
    );
    expect((latex.match(/\\begin\{adjustwidth\}/g) ?? []).length).toBe(3);
    expect(latex).toContain(
      "\\begin{adjustwidth}{2cm}{0cm}\nOne.\n\nTwo.\n\\end{adjustwidth}",
    );
    expect(latex).toContain("\\begin{adjustwidth}{0cm}{1.5cm}\nRight.\n\\end{adjustwidth}");
    expect(latex).toContain(
      "\\begin{adjustwidth}{2cm}{1.5cm}\nBoth.\n\\end{adjustwidth}",
    );
  });

  it("scopes first-line and hanging indents inside the paragraph group", () => {
    const first = documentToLatex(
      documentOf([paragraph("First.", { specialIndent: "firstLine", specialIndentBy: 1 })]),
      DEFAULT_SETTINGS,
    );
    expect(first).toContain("{\\setlength{\\parindent}{1cm}\nFirst.\n\\par}");
    expect(first).not.toContain("adjustwidth");

    const hanging = documentToLatex(
      documentOf([paragraph("Hang.", { specialIndent: "hanging", specialIndentBy: 1 })]),
      DEFAULT_SETTINGS,
    );
    expect(hanging).toContain(
      "{\\setlength{\\hangindent}{1cm}\\setlength{\\hangafter}{1}\nHang.\n\\par}",
    );

    const insideIndent = documentToLatex(
      documentOf([
        paragraph("Both.", {
          leftIndent: 2,
          specialIndent: "hanging",
          specialIndentBy: 1,
        }),
      ]),
      DEFAULT_SETTINGS,
    );
    expect(insideIndent).toContain(
      "\\begin{adjustwidth}{2cm}{0cm}\n{\\setlength{\\hangindent}{1cm}\\setlength{\\hangafter}{1}\nBoth.\n\\par}\n\\end{adjustwidth}",
    );
  });

  it("writes per-paragraph line spacing with linespread and omits Single", () => {
    const oneFifteen = documentToLatex(
      documentOf([paragraph("A.", { lineSpacing: 1.15 })]),
      DEFAULT_SETTINGS,
    );
    expect(oneFifteen).toContain("{\\linespread{1.15}\\selectfont\nA.\n\\par}");

    const double = documentToLatex(
      documentOf([paragraph("B.", { lineSpacing: 2 })]),
      DEFAULT_SETTINGS,
    );
    expect(double).toContain("{\\linespread{2.0}\\selectfont\nB.\n\\par}");

    const multiple = documentToLatex(
      documentOf([paragraph("C.", { lineSpacing: 1.35 })]),
      DEFAULT_SETTINGS,
    );
    expect(multiple).toContain("{\\linespread{1.35}\\selectfont\nC.\n\\par}");

    const single = documentToLatex(
      documentOf([paragraph("D.", { lineSpacing: 1 })]),
      DEFAULT_SETTINGS,
    );
    expect(single).not.toContain("\\linespread");
    const unset = documentToLatex(
      documentOf([paragraph("D.")]),
      DEFAULT_SETTINGS,
    );
    expect(unset).toBe(single);
  });

  it("keeps space before and after once with an indent and line spacing wrapper", () => {
    const latex = documentToLatex(
      documentOf([
        paragraph("Spaced.", {
          leftIndent: 2,
          specialIndent: "firstLine",
          specialIndentBy: 1,
          lineSpacing: 1.5,
          spaceBefore: 12,
          spaceAfter: 18,
        }),
      ]),
      DEFAULT_SETTINGS,
    );
    expect((latex.match(/\\vspace\*\{12\.0pt\}/g) ?? []).length).toBe(1);
    expect((latex.match(/\\vspace\*\{18\.0pt\}/g) ?? []).length).toBe(1);
    expect(latex).toContain(
      "{\\linespread{1.5}\\selectfont\\setlength{\\parindent}{1cm}\nSpaced.\n\\par}",
    );
  });

  it("round-trips every Special mode, indent side and line spacing", () => {
    const cases: SentenceDocument[] = [
      documentOf([paragraph("First.", { specialIndent: "firstLine", specialIndentBy: 1 })]),
      documentOf([paragraph("Hang.", { specialIndent: "hanging", specialIndentBy: 1.2 })]),
      documentOf([paragraph("Left.", { leftIndent: 2 })]),
      documentOf([paragraph("Right.", { rightIndent: 1.5 })]),
      documentOf([paragraph("Both.", { leftIndent: 2, rightIndent: 1 })]),
      documentOf([
        paragraph("Indent and special.", {
          leftIndent: 2,
          rightIndent: 1,
          specialIndent: "firstLine",
          specialIndentBy: 1,
        }),
      ]),
      documentOf([paragraph("One fifteen.", { lineSpacing: 1.15 })]),
      documentOf([paragraph("Double.", { lineSpacing: 2 })]),
      documentOf([
        paragraph("Centered styled.", {
          textAlign: "center",
          lineSpacing: 1.15,
          specialIndent: "firstLine",
          specialIndentBy: 1,
        }),
      ]),
      documentOf([
        paragraph("Boxed and indented.", {
          leftIndent: 2,
          shaded: true,
          lineSpacing: 1.5,
        }),
      ]),
      documentOf([
        paragraph("Indented with hanging.", {
          leftIndent: 2,
          rightIndent: 1,
          specialIndent: "hanging",
          specialIndentBy: 1,
        }),
        paragraph("Plain in the middle."),
        paragraph("Another indent.", { leftIndent: 2, rightIndent: 1 }),
      ]),
      documentOf([
        paragraph("Shared one.", { leftIndent: 2 }),
        paragraph("Shared two.", { leftIndent: 2 }),
        paragraph("Other side.", { rightIndent: 1 }),
      ]),
      documentOf([
        paragraph("Spaced and indented.", {
          leftIndent: 2,
          specialIndent: "firstLine",
          specialIndentBy: 1,
          spaceBefore: 12,
          spaceAfter: 18,
        }),
      ]),
    ];
    for (const document of cases) {
      const latex = documentToLatex(document, DEFAULT_SETTINGS);
      expect(latexToDocument(latex, DEFAULT_SETTINGS).document).toEqual(document);
      expect(latexToDocument(latex, DEFAULT_SETTINGS, true).document).toEqual(document);
    }
  });

  it("reports a hand-written non-centimetre indent through unrepresentableLatexFeatures", () => {
    const source = [
      "\\documentclass{article}",
      "\\begin{document}",
      "\\begin{adjustwidth}{2.5em}{0cm}",
      "Text.",
      "\\end{adjustwidth}",
      "\\end{document}",
    ].join("\n");
    expect(unrepresentableLatexFeatures(source)).toContain(
      "a hand-written paragraph indent",
    );
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    expect(parsed.content[0]?.type).toBe("paragraph");
    expect(parsed.content[0]?.content?.[0]?.text).toBe("Text.");
  });
});

describe("editor table gridlines are visual only", () => {
  it("keeps a small table's exported LaTeX unchanged for every border style", () => {
    const paragraph = (text: string): DocumentNode => ({
      type: "paragraph",
      content: [{ type: "text", text }],
    });
    const documentOf = (content: DocumentNode[]): SentenceDocument => ({
      type: "doc",
      content,
    });
    const table = (borders?: string): DocumentNode => ({
      type: "table",
      ...(borders ? { attrs: { borders } } : {}),
      content: [
        {
          type: "tableRow",
          content: [
            { type: "tableHeader", content: [paragraph("H1")] },
            { type: "tableHeader", content: [paragraph("H2")] },
          ],
        },
        {
          type: "tableRow",
          content: [
            { type: "tableCell", content: [paragraph("A")] },
            { type: "tableCell", content: [paragraph("B")] },
          ],
        },
      ],
    });
    const lines = String.raw`\begin{table}[htbp]
\centering
\begin{tabular}{ll}
\hline
H1 & H2 \\
A & B \\
\hline
\end{tabular}
\end{table}`;
    const booktabs = String.raw`\begin{table}[htbp]
\centering
\begin{tabular}{ll}
\toprule
H1 & H2 \\
\midrule
A & B \\
\bottomrule
\end{tabular}
\end{table}`;
    const none = String.raw`\begin{table}[htbp]
\centering
\begin{tabular}{ll}
H1 & H2 \\
A & B \\
\end{tabular}
\end{table}`;
    const cases: Array<[string | undefined, string]> = [
      [undefined, lines],
      ["lines", lines],
      ["booktabs", booktabs],
      ["none", none],
    ];
    for (const [borders, expected] of cases) {
      const latex = documentToLatex(documentOf([table(borders)]), DEFAULT_SETTINGS);
      expect(latex).toContain(expected);
      // The CSS grid lines live only in the editor stylesheet; the export
      // keeps exactly the table's own rules and no gridline markup or package.
      expect(latex).not.toContain("changepage");
      expect(latex).not.toContain("\\begin{adjustwidth}");
    }
  });
});

describe("special characters (PAR-42)", () => {
  const documentOf = (text: string): SentenceDocument => ({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  });

  it("maps each special character to its documented LaTeX sequence", () => {
    expect(escapeLatex("\u2014")).toBe("---");
    expect(escapeLatex("\u2013")).toBe("--");
    expect(escapeLatex("\u00a0")).toBe("~");
    expect(escapeLatex("\u2011")).toBe("\\mbox{-}");
    expect(escapeLatex("\u00ad")).toBe("\\-");
    // PAR-42 assertion: a real en dash is the ligature sequence, while a
    // literal hyphen pair is guarded so it cannot turn into a dash.
    expect(escapeLatex("a\u2013b")).toBe("a--b");
    expect(escapeLatex("a--b")).toBe("a-{}-b");
    expect(escapeLatex("a---b")).toBe("a-{}-{}-b");
    expect(escapeLatex("\u2013\u2013")).toBe("--{}--");
    expect(escapeLatex("-\u2013")).toBe("-{}--");
  });

  it("round-trips all special characters through the LaTeX source", () => {
    const text =
      "PAR42 em\u2014dash en\u2013dash nb\u00a0space hard\u2011hyphen soft\u00adhyphen and a--b, a---b, \u2013\u2013, -\u2013.";
    const document = documentOf(text);
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latex).toContain(
      "PAR42 em---dash en--dash nb~space hard\\mbox{-}hyphen soft\\-hyphen",
    );
    expect(latex).toContain("a-{}-b, a-{}-{}-b, --{}--, -{}--.");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("keeps special characters in settings, headings and footnotes", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 1 },
          content: [{ type: "text", text: "H\u2014em\u2013en" }],
        },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Note" },
            { type: "footnote", attrs: { text: "F\u2014\u2013\u00a0\u2011\u00ad" } },
          ],
        },
      ],
    };
    const settings = {
      ...DEFAULT_SETTINGS,
      title: "T\u2014\u2013\u00a0\u2011\u00ad",
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain("\\section{H---em--en}");
    expect(latex).toContain("\\title{T---{}--~\\mbox{-}\\-}");
    const parsed = latexToDocument(latex, settings);
    expect(parsed.document).toEqual(document);
    expect(parsed.settings.title).toBe(settings.title);
  });

  it("keeps hyphen guards through footnotes and raw alt comments", () => {
    const footnoteDocument: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Ref" },
            { type: "footnote", attrs: { text: "a--b \u2013\u2013 -\u2013" } },
          ],
        },
      ],
    };
    const footnoteLatex = documentToLatex(footnoteDocument, DEFAULT_SETTINGS);
    expect(footnoteLatex).toContain("\\footnote{a-{}-b --{}-- -{}--}");
    const parsedFootnote = latexToDocument(footnoteLatex, DEFAULT_SETTINGS);
    expect(parsedFootnote.document).toEqual(footnoteDocument);
    expect(documentToLatex(parsedFootnote.document, parsedFootnote.settings)).toBe(
      footnoteLatex,
    );

    const alt = "a--b \u2014\u2013 \u2011\u00ad";
    const imageDocument: SentenceDocument = {
      type: "doc",
      content: [
        { type: "image", attrs: { path: "assets/images/probe.png", alt } },
      ],
    };
    const imageLatex = documentToLatex(imageDocument, DEFAULT_SETTINGS);
    const parsedImage = latexToDocument(imageLatex, DEFAULT_SETTINGS).document;
    expect(parsedImage.content?.[0]?.attrs?.alt).toBe(alt);
  });
});

describe("index entries and a printed index (PAR-29)", () => {
  const indexed: SentenceDocument = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "First term " },
          { type: "indexEntry", attrs: { term: "alpha" } },
          { type: "text", text: " and second " },
          { type: "indexEntry", attrs: { term: "beta" } },
          { type: "text", text: "." },
        ],
      },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Third term " },
          { type: "indexEntry", attrs: { term: "gamma" } },
          { type: "text", text: "." },
        ],
      },
    ],
  };

  it("emits one \\index per marked term, makeidx and one \\printindex", () => {
    const latex = documentToLatex(indexed, DEFAULT_SETTINGS);
    expect(latex.match(/\\index\{/g)).toHaveLength(3);
    expect(latex).toContain("\\index{alpha}");
    expect(latex).toContain("\\index{beta}");
    expect(latex).toContain("\\index{gamma}");
    expect(latex).toContain("\\usepackage{makeidx}");
    expect(latex.match(/\\makeindex\b/g)).toHaveLength(1);
    expect(latex.match(/\\printindex\b/g)).toHaveLength(1);
    const begin = latex.indexOf("\\begin{document}");
    const end = latex.indexOf("\\end{document}");
    expect(latex.indexOf("\\makeindex")).toBeLessThan(begin);
    expect(latex.indexOf("\\printindex")).toBeGreaterThan(begin);
    expect(latex.indexOf("\\printindex")).toBeLessThan(end);
  });

  it("emits no index scaffolding when no term is marked", () => {
    const latex = documentToLatex(
      {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "No terms here." }] }],
      },
      DEFAULT_SETTINGS,
    );
    expect(latex).not.toContain("\\index{");
    expect(latex).not.toContain("\\printindex");
    expect(latex).not.toContain("\\makeindex");
    expect(latex).not.toContain("makeidx");
    const emptyTerm = documentToLatex(
      {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: "Blank " },
              { type: "indexEntry", attrs: { term: "" } },
            ],
          },
        ],
      },
      DEFAULT_SETTINGS,
    );
    expect(emptyTerm).not.toContain("\\printindex");
    expect(emptyTerm).not.toContain("\\makeindex");
  });

  it("round-trips the marked terms through the source", () => {
    const latex = documentToLatex(indexed, DEFAULT_SETTINGS);
    const { document: parsed, settings: parsedSettings } = latexToDocument(
      latex,
      DEFAULT_SETTINGS,
    );
    expect(parsed).toEqual(indexed);
    expect(parsedSettings.preamble).toBe("");
    expect(documentToLatex(parsed, DEFAULT_SETTINGS)).toBe(latex);
  });

  it("escapes and reads back LaTeX specials in a term", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "A " },
            { type: "indexEntry", attrs: { term: "R&D {100%}" } },
            { type: "text", text: " point." },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latex).toContain("\\index{R\\&D \\{100\\%\\}}");
    expect(latexToDocument(latex, DEFAULT_SETTINGS).document).toEqual(document);
  });
});

describe("date and time field (PAR-43)", () => {
  const defaults: ProjectSettings = { ...DEFAULT_SETTINGS, title: "" };
  const dateDocument = (formats: string[]): SentenceDocument => ({
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: formats.flatMap((format, index) => [
          ...(index > 0 ? [{ type: "text" as const, text: " / " }] : []),
          { type: "dateField" as const, attrs: { format } },
        ]),
      },
    ],
  });

  it("emits \\today for the default format and round-trips the field", () => {
    const document = dateDocument([""]);
    const latex = documentToLatex(document, defaults);
    const body = latex.slice(latex.indexOf("\\begin{document}"));
    // PAR-43 assertion: the default format is the class's own \today.
    expect(body.match(/\\today/g)).toHaveLength(1);
    expect(body).not.toContain("\\DTMnow");
    expect(latex).not.toContain("datetime2");
    const parsed = latexToDocument(latex, defaults);
    expect(parsed.document).toEqual(document);
    expect(parsed.document.content[0]?.content?.[0]).toEqual({
      type: "dateField",
      attrs: { format: "" },
    });
    expect(parsed.settings.preamble).toBe("");
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("emits one \\DTMnow with the chosen format and keeps the format, not the date", () => {
    const document = dateDocument(["yyyy-MM-dd"]);
    const latex = documentToLatex(document, defaults);
    const body = latex.slice(latex.indexOf("\\begin{document}"));
    // PAR-43 assertion: one \DTMnow carries the chosen datetime2 format.
    expect(latex).toContain("\\usepackage{datetime2}");
    expect(latex).toContain("% Sentence date format: yyyy-MM-dd");
    expect(latex).toContain("\\DTMnewstyle{");
    expect(body.match(/\\DTMnow/g)).toHaveLength(1);
    expect(body).not.toContain("\\today");
    // The source stores the format, not a frozen copy of today's date.
    expect(latex).not.toContain(formatDateField("yyyy-MM-dd"));
    const parsed = latexToDocument(latex, defaults);
    expect(parsed.document).toEqual(document);
    expect(parsed.document.content[0]?.content?.[0]).toEqual({
      type: "dateField",
      attrs: { format: "yyyy-MM-dd" },
    });
    expect(parsed.settings.preamble).toBe("");
    expect(parsed.settings).toEqual({ ...defaults, preamble: "" });
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("defines one style per distinct format and keeps a default field on \\today", () => {
    const document = dateDocument(["", "d MMMM yyyy", "yyyy-MM-dd", "d MMMM yyyy"]);
    const latex = documentToLatex(document, defaults);
    const body = latex.slice(latex.indexOf("\\begin{document}"));
    expect(body.match(/\\today/g)).toHaveLength(1);
    expect(body.match(/\\DTMnow/g)).toHaveLength(3);
    expect(latex.match(/\\DTMnewstyle/g)).toHaveLength(2);
    // datetime2 redefines \today on load, so the mixed document restores the
    // class's own definition for its default field.
    expect(latex).toContain("\\let\\sentenceToday\\today");
    expect(latex).toContain("\\let\\today\\sentenceToday");
    const parsed = latexToDocument(latex, defaults);
    expect(parsed.document).toEqual(document);
    expect(parsed.settings.preamble).toBe("");
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("keeps a project \\let and date style in the preamble beside generated styles", () => {
    const document = dateDocument(["", "yyyy-MM-dd"]);
    const preamble = [
      "\\let\\projectAlias\\relax",
      "\\DTMnewstyle{projectDate}{}{}{}{\\renewcommand*{\\DTMdisplay}[9]{\\number##1}}",
    ].join("\n");
    const maintained: ProjectSettings = { ...defaults, preamble };
    const latex = documentToLatex(document, maintained);
    const parsed = latexToDocument(latex, maintained);
    expect(parsed.settings.preamble).toBe(preamble);
    expect(documentToLatex(parsed.document, parsed.settings)).toContain("\\let\\projectAlias\\relax");
    expect(parsed.document).toEqual(document);
  });

  it("keeps the committed PAR-43 fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-43");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    const body = tex.slice(tex.indexOf("\\begin{document}"));
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    // PAR-43 assertion: \today for the default and one \DTMnow with the
    // chosen format when a format is set.
    expect(body.match(/\\today/g)).toHaveLength(1);
    expect(body.match(/\\DTMnow/g)).toHaveLength(1);
    expect(tex).toContain("\\usepackage{datetime2}");
    expect(tex).toContain("% Sentence date format: d MMMM yyyy");
    expect(tex).not.toContain(formatDateField("d MMMM yyyy"));
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
    const parsed = latexToDocument(tex, { ...saved.settings, preamble: "" });
    expect(parsed.document).toEqual(saved.document);
    expect(parsed.settings).toEqual(saved.settings);
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(tex);
  });
});

describe("watermark (PAR-46)", () => {
  const document: SentenceDocument = {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Body." }] }],
  };

  it("writes nothing and stays byte-identical when off", () => {
    const plain = documentToLatex(document, DEFAULT_SETTINGS);
    expect(plain).not.toContain("draftwatermark");
    expect(plain).not.toContain("\\SetWatermarkText");
    expect(plain).not.toContain("\\SetWatermarkScale");
    expect(plain).not.toContain("\\SetWatermarkColor");
    // The default, an explicit empty text and clearing a configured watermark
    // all produce the same source the exporter wrote before the feature.
    expect(plain).toBe(documentToLatex(document, { ...DEFAULT_SETTINGS, watermark: "" }));
    const configured = documentToLatex(document, {
      ...DEFAULT_SETTINGS,
      watermark: "CONFIDENTIAL",
    });
    expect(
      documentToLatex(document, {
        ...DEFAULT_SETTINGS,
        watermark: "",
        watermarkScale: 2,
        watermarkColor: "red",
      }),
    ).toBe(plain);
    expect(configured).not.toBe(plain);
  });

  it("writes the package and exactly one setup line each when on", () => {
    const latex = documentToLatex(document, {
      ...DEFAULT_SETTINGS,
      watermark: "CONFIDENTIAL",
      watermarkScale: 1.5,
      watermarkColor: "red",
    });
    expect(latex.match(/\\usepackage(?:\[[^\]]*\])?\{draftwatermark\}/g)).toHaveLength(1);
    expect(latex.match(/\\SetWatermarkText\{/g)).toHaveLength(1);
    expect(latex.match(/\\SetWatermarkScale\{/g)).toHaveLength(1);
    expect(latex.match(/\\SetWatermarkColor\{/g)).toHaveLength(1);
    expect(latex).toContain("\\SetWatermarkText{CONFIDENTIAL}");
    expect(latex).toContain("\\SetWatermarkScale{1.5}");
    expect(latex).toContain("\\SetWatermarkColor{red}");
    // draftwatermark loads color, which has no named gray; xcolor comes first.
    expect(latex.match(/\\usepackage(?:\[[^\]]*\])?\{xcolor\}/g)).toHaveLength(1);
    expect(latex.indexOf("\\usepackage{xcolor}")).toBeLessThan(
      latex.indexOf("\\usepackage{draftwatermark}"),
    );
    // The setup commands live in the preamble, before the body.
    expect(latex.indexOf("\\SetWatermarkText{CONFIDENTIAL}")).toBeLessThan(
      latex.indexOf("\\begin{document}"),
    );
  });

  it("does not double-load xcolor when the document already needs it", () => {
    const colored: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              marks: [{ type: "color", attrs: { color: "#ff0000" } }],
              text: "Red body.",
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(colored, {
      ...DEFAULT_SETTINGS,
      watermark: "DRAFT",
    });
    expect(latex.match(/\\usepackage(?:\[[^\]]*\])?\{xcolor\}/g)).toHaveLength(1);
    expect(latex).toContain("\\usepackage{draftwatermark}");
  });

  it("round-trips the text, scale and colour", () => {
    const configured: ProjectSettings = {
      ...DEFAULT_SETTINGS,
      watermark: "DRAFT 50% & {copy}",
      watermarkScale: 1.25,
      watermarkColor: "blue",
    };
    const latex = documentToLatex(document, configured);
    expect(latex).toContain("\\SetWatermarkText{DRAFT 50\\% \\& \\{copy\\}}");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(parsed.settings.watermark).toBe("DRAFT 50% & {copy}");
    expect(parsed.settings.watermarkScale).toBe(1.25);
    expect(parsed.settings.watermarkColor).toBe("blue");
    expect(parsed.settings.preamble).toBe("");
    // A second export is byte-identical, so save and load do not drift.
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("reads a hand-written watermark and clears a stale fallback setting", () => {
    const wrap = (lines: string) =>
      `\\documentclass{article}\n${lines}\\begin{document}\nBody.\n\\end{document}\n`;
    const parsed = latexToDocument(
      wrap(
        "\\usepackage{draftwatermark}\n\\SetWatermarkText{HAND}\n\\SetWatermarkScale{2}\n\\SetWatermarkColor{green}\n",
      ),
      { ...DEFAULT_SETTINGS, watermark: "STALE" },
    );
    expect(parsed.settings.watermark).toBe("HAND");
    expect(parsed.settings.watermarkScale).toBe(2);
    expect(parsed.settings.watermarkColor).toBe("green");
    expect(parsed.settings.preamble).toBe("");
    const reexported = documentToLatex(parsed.document, parsed.settings);
    expect(reexported).toContain("\\usepackage{draftwatermark}");
    expect(reexported).toContain("\\SetWatermarkText{HAND}");
    expect(reexported).toContain("\\SetWatermarkScale{2}");
    expect(reexported).toContain("\\SetWatermarkColor{green}");
    expect(reexported).not.toContain("STALE");
    const plain = latexToDocument(wrap(""), { ...DEFAULT_SETTINGS, watermark: "STALE" });
    expect(plain.settings.watermark).toBe("");
    expect(plain.settings.watermarkScale).toBe(1);
    expect(plain.settings.watermarkColor).toBe("gray");
    // Loading the package alone still prints the package's DRAFT default.
    const packageOnly = latexToDocument(
      wrap("\\usepackage{draftwatermark}\n"),
      DEFAULT_SETTINGS,
    );
    expect(packageOnly.settings.watermark).toBe("DRAFT");
    expect(documentToLatex(packageOnly.document, packageOnly.settings)).toContain(
      "\\SetWatermarkText{DRAFT}",
    );
  });

  it("keeps the committed PAR-46 fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-46");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    // The row assertion: the package plus exactly one \SetWatermarkText.
    expect(tex.match(/\\usepackage(?:\[[^\]]*\])?\{draftwatermark\}/g)).toHaveLength(1);
    expect(tex.match(/\\SetWatermarkText\{/g)).toHaveLength(1);
    const parsed = latexToDocument(tex, { ...saved.settings, watermark: "" });
    expect(parsed.document).toEqual(saved.document);
    expect(parsed.settings.watermark).toBe("CONFIDENTIAL");
    expect(parsed.settings.watermarkScale).toBe(1.5);
    expect(parsed.settings.watermarkColor).toBe("red");
    expect(parsed.settings.preamble).toBe("");
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(tex);
  });
});

describe("header and footer distance (PAR-48)", () => {
  const document: SentenceDocument = {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Body." }] }],
  };
  const bodyOf = (source: string) => source.slice(source.indexOf("\\begin{document}"));
  const paragraph = (text: string): DocumentNode => ({
    type: "paragraph",
    content: [{ type: "text", text }],
  });

  it("emits headheight/headsep/footskip only when a distance changes", () => {
    const plain = documentToLatex(document, DEFAULT_SETTINGS);
    expect(plain).toContain("\\usepackage[margin=1in]{geometry}");
    expect(plain).not.toContain("headheight");
    expect(plain).not.toContain("headsep");
    expect(plain).not.toContain("footskip");
    // The default distances are geometry's 25 pt and 30 pt: writing them
    // explicitly still leaves the geometry line exactly as it always was.
    expect(
      documentToLatex(document, {
        ...DEFAULT_SETTINGS,
        headerDistance: 25,
        footerDistance: 30,
      }),
    ).toBe(plain);

    const header = documentToLatex(document, {
      ...DEFAULT_SETTINGS,
      headerDistance: 40,
    });
    expect(header).toContain(
      "\\usepackage[margin=1in,headheight=12pt,headsep=40pt]{geometry}",
    );
    expect(header).not.toContain("footskip");
    expect(bodyOf(header)).toBe(bodyOf(plain));

    const footer = documentToLatex(document, {
      ...DEFAULT_SETTINGS,
      footerDistance: 45,
    });
    expect(footer).toContain(
      "\\usepackage[margin=1in,headheight=12pt,footskip=45pt]{geometry}",
    );
    expect(footer).not.toContain("headsep");
    expect(bodyOf(footer)).toBe(bodyOf(plain));

    const both = documentToLatex(document, {
      ...DEFAULT_SETTINGS,
      headerDistance: 40.5,
      footerDistance: 45,
    });
    expect(both).toContain(
      "\\usepackage[margin=1in,headheight=12pt,headsep=40.5pt,footskip=45pt]{geometry}",
    );
    // A negative or non-finite distance cannot be typeset; it falls back to
    // the default and leaves the geometry line untouched.
    expect(
      documentToLatex(document, {
        ...DEFAULT_SETTINGS,
        headerDistance: -5,
        footerDistance: Number.NaN,
      }),
    ).toBe(plain);
    expect(
      documentToLatex(document, {
        ...DEFAULT_SETTINGS,
        margins: "narrow",
        headerDistance: 40,
      }),
    ).toContain("\\usepackage[margin=0.75in,headheight=12pt,headsep=40pt]{geometry}");
  });

  it("round-trips the two distances through the geometry line", () => {
    const configured: ProjectSettings = {
      ...DEFAULT_SETTINGS,
      header: "HEAD",
      footer: "FOOT",
      headerDistance: 40,
      footerDistance: 45,
    };
    const latex = documentToLatex(document, configured);
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(parsed.settings.header).toBe("HEAD");
    expect(parsed.settings.footer).toBe("FOOT");
    expect(parsed.settings.headerDistance).toBe(40);
    expect(parsed.settings.footerDistance).toBe(45);
    expect(parsed.settings.preamble).toBe("");
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);

    // Applying a source with the default geometry clears stale fallback
    // distances instead of re-emitting them.
    const plain = documentToLatex(document, DEFAULT_SETTINGS);
    const cleared = latexToDocument(plain, {
      ...DEFAULT_SETTINGS,
      headerDistance: 40,
      footerDistance: 45,
    });
    expect(cleared.settings.headerDistance).toBeUndefined();
    expect(cleared.settings.footerDistance).toBeUndefined();
    expect(documentToLatex(cleared.document, cleared.settings)).toBe(plain);

    // Recognized point options round-trip; a hand-written option outside the
    // vocabulary is reported rather than silently rewritten.
    const wrap = (options: string) =>
      `\\documentclass{article}\n\\usepackage[${options}]{geometry}\n\\begin{document}\nX.\n\\end{document}\n`;
    expect(unrepresentableLatexFeatures(wrap("margin=1in,headsep=40pt"))).toEqual([]);
    expect(unrepresentableLatexFeatures(wrap("margin=1in,headsep=1cm"))).toContain(
      "a hand-written page geometry",
    );
  });

  it("keeps the distances on every section boundary", () => {
    const sectioned: SentenceDocument = {
      type: "doc",
      sections: [{ margins: "normal" }, { margins: "wide" }],
      content: [
        paragraph("One."),
        { type: "sectionBreak" },
        paragraph("Two."),
      ],
    };
    const latex = documentToLatex(sectioned, {
      ...DEFAULT_SETTINGS,
      headerDistance: 40,
      footerDistance: 45,
    });
    expect(latex).toContain(
      "\\usepackage[margin=1in,headheight=12pt,headsep=40pt,footskip=45pt]{geometry}",
    );
    expect(latex).toContain(
      "\\newgeometry{margin=1.5in,headheight=12pt,headsep=40pt,footskip=45pt}",
    );
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(sectioned);
    expect(parsed.settings.headerDistance).toBe(40);
    expect(parsed.settings.footerDistance).toBe(45);
    expect(parsed.settings.preamble).toBe("");
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("keeps the committed PAR-48 fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-48");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    expect(tex).toContain("\\usepackage[margin=1in,headheight=12pt,headsep=40pt,footskip=45pt]{geometry}");
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
    const parsed = latexToDocument(tex, { ...saved.settings, preamble: "" });
    expect(parsed.document).toEqual(saved.document);
    expect(parsed.settings).toEqual(saved.settings);
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(tex);
  });
});

describe("tab stops with alignment and leaders (PAR-51)", () => {
  const tabbedDocument = (): SentenceDocument => ({
    type: "doc",
    content: [
      {
        type: "paragraph",
        attrs: {
          tabStops: [
            { position: 2, alignment: "left", leader: "none" },
            { position: 8, alignment: "right", leader: "dot" },
          ],
        },
        content: [{ type: "text", text: "Alpha\tBeta\tGamma" }],
      },
    ],
  });

  it("writes one tabbing environment per paragraph with stops, one stop per configured stop", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        ...(tabbedDocument().content ?? []),
        { type: "paragraph", content: [{ type: "text", text: "Plain." }] },
        {
          type: "paragraph",
          attrs: {
            tabStops: [{ position: 1.5, alignment: "left", leader: "none" }],
          },
          content: [{ type: "text", text: "One\tstop" }],
        },
      ],
    };
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latex.match(/\\begin\{tabbing\}/g)).toHaveLength(2);
    expect(latex.match(/\\end\{tabbing\}/g)).toHaveLength(2);
    const blocks = [
      ...latex.matchAll(/\\begin\{tabbing\}([\s\S]*?)\\end\{tabbing\}/g),
    ].map((match) => match[1]);
    expect(blocks[0]?.match(/\\=/g)).toHaveLength(2);
    expect(blocks[1]?.match(/\\=/g)).toHaveLength(1);
    expect(blocks[0]).toContain("\\hspace{2cm}\\=\\hspace{6cm}\\=\\kill");
    expect(blocks[0]).toContain("\\hspace{\\fill}");
    expect(blocks[0]).toContain("\\dotfill ");
    expect(blocks[0]).toContain("\\>");
    expect(blocks[0]).toContain("\\hbox to 2cm{Alpha\\hspace{\\fill}}");
    expect(blocks[0]).toContain("\\hbox to 6cm{Beta\\dotfill Gamma}");
  });

  it("round-trips the stop positions, alignments, leaders and tab characters", () => {
    const document = tabbedDocument();
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(parsed.settings.preamble).toBe("");
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("round-trips centered stops and hard breaks inside a tabbing paragraph", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: {
            tabStops: [
              { position: 1.5, alignment: "left", leader: "none" },
              { position: 5, alignment: "center", leader: "none" },
              { position: 9, alignment: "right", leader: "dot" },
            ],
          },
          content: [
            { type: "text", text: "A\tB\tC" },
            { type: "hardBreak" },
            { type: "text", text: "D\tE\tF" },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latex).toContain("\\makebox[0pt][c]{C}");
    expect(latex).toContain("\\makebox[0pt][c]{F}");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("round-trips tab stops combined with paragraph formatting wrappers", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: {
            tabStops: [
              { position: 2, alignment: "left", leader: "none" },
              { position: 8, alignment: "right", leader: "dot" },
            ],
            textAlign: "right",
            lineSpacing: 1.5,
            specialIndent: "firstLine",
            specialIndentBy: 0.5,
            leftIndent: 1,
            rightIndent: 0.5,
            shaded: true,
            bordered: true,
            widowOrphanControl: true,
            keepWithNext: true,
            spaceBefore: 6,
            spaceAfter: 8,
          },
          content: [{ type: "text", text: "Alpha\tBeta\tGamma" }],
        },
      ],
    };
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latex).toContain("\\begin{tabbing}");
    expect(latex).toContain("\\begin{sentencebox}");
    expect(latex).toContain("\\nopagebreak[4]");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("keeps a caption and a drop cap when a tabbed paragraph carries them", () => {
    const caption: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: {
            style: "caption",
            tabStops: [
              { position: 2, alignment: "left", leader: "none" },
              { position: 8, alignment: "right", leader: "dot" },
            ],
          },
          content: [{ type: "text", text: "Alpha\tBeta\tGamma" }],
        },
      ],
    };
    const captionLatex = documentToLatex(caption, DEFAULT_SETTINGS);
    expect(captionLatex).toContain("\\captionof{figure}{\\parbox{\\linewidth}{");
    expect(captionLatex).toContain("\\begin{tabbing}");
    const parsedCaption = latexToDocument(captionLatex, DEFAULT_SETTINGS);
    expect(parsedCaption.document).toEqual(caption);
    expect(documentToLatex(parsedCaption.document, parsedCaption.settings)).toBe(captionLatex);

    const dropCap: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: {
            dropCapLines: 2,
            tabStops: [
              { position: 2, alignment: "left", leader: "none" },
              { position: 8, alignment: "right", leader: "dot" },
            ],
          },
          content: [{ type: "text", text: "Alpha\tBeta\tGamma" }],
        },
      ],
    };
    const dropCapLatex = documentToLatex(dropCap, DEFAULT_SETTINGS);
    expect(dropCapLatex).toContain("\\lettrine[lines=2]{A}{lpha}");
    const parsedDropCap = latexToDocument(dropCapLatex, DEFAULT_SETTINGS);
    expect(parsedDropCap.document).toEqual(dropCap);
    expect(documentToLatex(parsedDropCap.document, parsedDropCap.settings)).toBe(dropCapLatex);
  });

  it("keeps marks across tab characters when parsing a tabbing line", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: {
            tabStops: [
              { position: 2, alignment: "left", leader: "none" },
              { position: 6, alignment: "right", leader: "none" },
            ],
          },
          content: [
            {
              type: "text",
              marks: [{ type: "bold" }],
              text: "Alpha\tBeta\tGamma",
            },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("ignores tab stops on a paragraph that contains no tab character, so its alignment works", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: {
            tabStops: [{ position: 2, alignment: "left", leader: "none" }],
            textAlign: "center",
          },
          content: [{ type: "mathInline", attrs: { latex: "\\sum_3^{x>1}\\sin(y^2)" } }],
        },
      ],
    };
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latex).not.toContain("\\begin{tabbing}");
    expect(latex).toContain("\\centering");
    expect(latex).toContain("\\(\\sum_3^{x>1}\\sin(y^2)\\)");
  });

  it("keeps the committed PAR-51 fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-51");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    // The row assertion: one tabbing env and one \= per configured stop.
    expect(tex.match(/\\begin\{tabbing\}/g)).toHaveLength(1);
    expect(tex.match(/\\=/g)).toHaveLength(2);
    const parsed = latexToDocument(tex, saved.settings);
    expect(parsed.document).toEqual(saved.document);
    expect(parsed.settings.preamble).toBe("");
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(tex);
  });
});

describe("column separator rule (PAR-50)", () => {
  const document: SentenceDocument = {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "Left." }] },
      { type: "columnBreak" },
      { type: "paragraph", content: [{ type: "text", text: "Right." }] },
    ],
  };
  const twoColumns: ProjectSettings = { ...DEFAULT_SETTINGS, columns: "two" };

  it("writes nothing when the rule is off and stays byte-identical", () => {
    const plain = documentToLatex(document, twoColumns);
    expect(plain).not.toContain("\\setlength{\\columnseprule}");
    expect(plain).not.toContain("\\setlength{\\columnsep}");
    // A saved width with the rule off writes nothing either.
    expect(
      documentToLatex(document, { ...twoColumns, columnRule: false, columnRuleWidth: 3 }),
    ).toBe(plain);
    // A project saved before these settings existed exports the same source.
    const legacy = { ...twoColumns } as Partial<ProjectSettings>;
    delete legacy.columnRule;
    delete legacy.columnRuleWidth;
    delete legacy.columnGap;
    expect(documentToLatex(document, legacy as ProjectSettings)).toBe(plain);
    // One column has no multicols columns, so stale settings never leak in.
    const oneColumn = documentToLatex(document, {
      ...DEFAULT_SETTINGS,
      columns: "one",
      columnRule: true,
      columnRuleWidth: 2,
      columnGap: 25,
    });
    expect(oneColumn).not.toContain("columnseprule");
    expect(oneColumn).not.toContain("\\setlength{\\columnsep}");
    expect(oneColumn).not.toContain("multicol");
  });

  it("writes the rule at its chosen width and the gap when changed, inside multicols", () => {
    const latex = documentToLatex(document, {
      ...twoColumns,
      columnRule: true,
      columnRuleWidth: 1.5,
      columnGap: 20,
    });
    // PAR-50 assertion: exactly one columnseprule carrying the chosen width,
    // inside a multicols document, and columnsep only for a changed gap.
    expect(latex.match(/\\setlength\{\\columnseprule\}/g)).toHaveLength(1);
    expect(latex).toContain("\\setlength{\\columnseprule}{1.5pt}");
    expect(latex.match(/\\setlength\{\\columnsep\}/g)).toHaveLength(1);
    expect(latex).toContain("\\setlength{\\columnsep}{20pt}");
    expect(latex.indexOf("\\usepackage{multicol}")).toBeGreaterThan(-1);
    expect(latex.indexOf("\\setlength{\\columnseprule}")).toBeGreaterThan(
      latex.indexOf("\\usepackage{multicol}"),
    );
    expect(latex.indexOf("\\setlength{\\columnseprule}")).toBeLessThan(
      latex.indexOf("\\begin{document}"),
    );
    const noRule = documentToLatex(document, {
      ...twoColumns,
      columnRule: false,
      columnRuleWidth: 2,
    });
    expect(noRule).not.toContain("columnseprule");
    expect(noRule).not.toContain("\\setlength{\\columnsep}");
    const gapOnly = documentToLatex(document, { ...twoColumns, columnGap: 18 });
    expect(gapOnly).toContain("\\setlength{\\columnsep}{18pt}");
    expect(gapOnly).not.toContain("columnseprule");
  });

  it("round-trips the rule, width and gap through the source", () => {
    const configured: ProjectSettings = {
      ...twoColumns,
      columnRule: true,
      columnRuleWidth: 1.25,
      columnGap: 16.5,
    };
    const latex = documentToLatex(document, configured);
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(parsed.settings.columnRule).toBe(true);
    expect(parsed.settings.columnRuleWidth).toBe(1.25);
    expect(parsed.settings.columnGap).toBe(16.5);
    expect(parsed.settings.preamble).toBe("");
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("reads a hand-written rule and clears stale fallback settings", () => {
    const wrap = (lines: string) =>
      `\\documentclass{article}\n\\usepackage{multicol}\n${lines}\\begin{document}\n\\begin{multicols}{2}\nBody.\n\\end{multicols}\n\\end{document}\n`;
    const parsed = latexToDocument(
      wrap("\\setlength{\\columnseprule}{0.8pt}\n\\setlength{\\columnsep}{14pt}\n"),
      { ...DEFAULT_SETTINGS, columns: "two", columnRule: true, columnRuleWidth: 4, columnGap: 30 },
    );
    expect(parsed.settings.columnRule).toBe(true);
    expect(parsed.settings.columnRuleWidth).toBe(0.8);
    expect(parsed.settings.columnGap).toBe(14);
    expect(parsed.settings.preamble).toBe("");
    const reexported = documentToLatex(parsed.document, parsed.settings);
    expect(reexported).toContain("\\setlength{\\columnseprule}{0.8pt}");
    expect(reexported).toContain("\\setlength{\\columnsep}{14pt}");
    const plain = latexToDocument(wrap(""), {
      ...DEFAULT_SETTINGS,
      columns: "two",
      columnRule: true,
      columnRuleWidth: 4,
      columnGap: 30,
    });
    expect(plain.settings.columnRule).toBe(false);
    expect(plain.settings.columnRuleWidth).toBe(0.5);
    expect(plain.settings.columnGap).toBe(10);
    expect(documentToLatex(plain.document, plain.settings)).not.toContain("columnsep");
    // A hand-written length in another unit stays project preamble instead of
    // being rounded into the point setting.
    const em = latexToDocument(wrap("\\setlength{\\columnsep}{2em}\n"), DEFAULT_SETTINGS);
    expect(em.settings.columnGap).toBe(10);
    expect(em.settings.preamble).toContain("\\setlength{\\columnsep}{2em}");
  });

  it("keeps the committed PAR-50 fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-50");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    // PAR-50 assertion: one columnseprule carrying the chosen width, in a
    // multicols document, and no columnsep for the default gap.
    expect(tex.match(/\\begin\{multicols\}\{2\}/g)).toHaveLength(1);
    expect(tex.match(/\\setlength\{\\columnseprule\}/g)).toHaveLength(1);
    expect(tex).toContain("\\setlength{\\columnseprule}{1.5pt}");
    expect(tex).not.toContain("\\setlength{\\columnsep}");
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
    const parsed = latexToDocument(tex, { ...saved.settings, columnRule: false });
    expect(parsed.document).toEqual(saved.document);
    expect(parsed.settings.columnRule).toBe(true);
    expect(parsed.settings.columnRuleWidth).toBe(1.5);
    expect(parsed.settings.columnGap).toBe(10);
    expect(parsed.settings.preamble).toBe("");
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(tex);
  });
});

describe("bookmarks and internal links (PAR-36)", () => {
  it("emits a hypertarget for every bookmark and a hyperlink only where a link points", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "bookmark", attrs: { name: "unused" } },
            { type: "text", text: "Anchored " },
            { type: "bookmark", attrs: { name: "intro" } },
            { type: "text", text: "here." },
          ],
        },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "See " },
            {
              type: "text",
              text: "intro",
              marks: [{ type: "link", attrs: { href: "#intro" } }],
            },
            { type: "text", text: " and again " },
            {
              type: "text",
              text: "intro",
              marks: [{ type: "link", attrs: { href: "#intro" } }],
            },
            { type: "text", text: ", or " },
            {
              type: "text",
              text: "web",
              marks: [{ type: "link", attrs: { href: "https://example.org" } }],
            },
            { type: "text", text: "." },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex.match(/\\hypertarget\{/g)).toHaveLength(2);
    expect(latex).toContain("\\hypertarget{bm:unused}{}");
    expect(latex).toContain("\\hypertarget{bm:intro}{}");
    expect(latex.match(/\\hyperlink\{/g)).toHaveLength(2);
    expect(latex.match(/\\hyperlink\{bm:intro\}\{intro\}/g)).toHaveLength(2);
    expect(latex).not.toContain("\\hyperlink{bm:unused}");
    expect(latex).toContain("\\href{https://example.org}{web}");
    const target = latex.indexOf("\\hypertarget{bm:intro}{}");
    const firstUse = latex.indexOf("\\hyperlink{bm:intro}");
    expect(target).toBeGreaterThanOrEqual(0);
    expect(firstUse).toBeGreaterThan(target);
    expect(documentBookmarks(document)).toEqual(["unused", "intro"]);
  });

  it("validates bookmark names and recognises internal link hrefs", () => {
    expect(isLatexBookmarkTarget("intro")).toBe(true);
    expect(isLatexBookmarkTarget("bm:intro")).toBe(true);
    expect(isLatexBookmarkTarget("#intro")).toBe(true);
    expect(isLatexBookmarkTarget("intro_2")).toBe(true);
    expect(isLatexBookmarkTarget("bad key")).toBe(false);
    expect(isLatexBookmarkTarget("bad}")).toBe(false);
    expect(isLatexBookmarkTarget("")).toBe(false);
    expect(latexBookmarkKey("bm:intro")).toBe("intro");
    expect(latexBookmarkKey("#intro")).toBe("intro");
    expect(internalLinkKey("#intro")).toBe("intro");
    expect(internalLinkKey("https://example.org")).toBeNull();
  });

  it("round-trips bookmarks and internal links, including formatted link text", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "bookmark", attrs: { name: "intro" } },
            { type: "text", text: "Intro" },
          ],
        },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "See " },
            {
              type: "text",
              text: "the",
              marks: [{ type: "link", attrs: { href: "#intro" } }],
            },
            { type: "text", text: " " },
            {
              type: "text",
              text: "intro",
              marks: [
                { type: "italic" },
                { type: "link", attrs: { href: "#intro" } },
              ],
            },
            { type: "text", text: "." },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    expect(latex).toContain(
      "See \\hyperlink{bm:intro}{the} \\hyperlink{bm:intro}{\\textit{intro}}.",
    );
    expect(latexToDocument(latex, settings).document).toEqual(document);
  });

  it("imports hand-authored \\hypertarget and \\hyperlink and re-exports them", () => {
    const source = [
      "\\begin{document}",
      "Anchor \\hypertarget{bm:intro}{}here and \\hyperlink{bm:intro}{jump}.",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const paragraph = parsed.content[0];
    expect(paragraph?.content?.map((node) => node.type)).toEqual([
      "text",
      "bookmark",
      "text",
      "text",
      "text",
    ]);
    expect(paragraph?.content?.[1]?.attrs).toEqual({ name: "intro" });
    expect(paragraph?.content?.[3]).toEqual({
      type: "text",
      text: "jump",
      marks: [{ type: "link", attrs: { href: "#intro" } }],
    });
    const exported = documentToLatex(parsed, settings);
    expect(exported).toContain(
      "Anchor \\hypertarget{bm:intro}{}here and \\hyperlink{bm:intro}{jump}.",
    );
  });

  it("emits a forward target before its first use and still round-trips it", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "See " },
            {
              type: "text",
              text: "later",
              marks: [{ type: "link", attrs: { href: "#later" } }],
            },
            { type: "text", text: "." },
          ],
        },
        {
          type: "heading",
          attrs: { level: 1 },
          content: [
            { type: "bookmark", attrs: { name: "later" } },
            { type: "text", text: "Later" },
          ],
        },
      ],
    };
    const latex = documentToLatex(document, settings);
    const target = latex.indexOf("\\hypertarget{bm:later}{}");
    const firstUse = latex.indexOf("\\hyperlink{bm:later}");
    expect(target).toBeGreaterThanOrEqual(0);
    expect(firstUse).toBeGreaterThan(target);
    expect(latex).toContain(
      "\\texorpdfstring{\\protect\\expandafter\\usebox\\csname sentencebm:later\\endcsname{}}{}Later",
    );
    expect(unrepresentableLatexFeatures(latex)).toEqual([]);
    expect(latexToDocument(latex, settings).document).toEqual(document);
  });

  it("matches the committed fixture and leaves bookmark-free documents byte-identical", () => {
    const directory = resolve("qa", "fixtures", "PAR-36");
    const fixture = JSON.parse(
      readFileSync(resolve(directory, "sentence.json"), "utf8"),
    ) as { document: SentenceDocument; settings: ProjectSettings };
    const tex = readFileSync(resolve(directory, "document.tex"), "utf8");
    expect(documentToLatex(fixture.document, fixture.settings)).toBe(tex);
    expect(latexToDocument(tex, fixture.settings).document).toEqual(fixture.document);
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
    expect(tex.match(/\\hypertarget\{bm:anchor\}\{\}/g)).toHaveLength(1);
    expect(tex.match(/\\hyperlink\{bm:anchor\}/g)).toHaveLength(1);
    expect(tex.indexOf("\\hypertarget{bm:anchor}{}")).toBeLessThan(
      tex.indexOf("\\hyperlink{bm:anchor}"),
    );

    const plain: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Plain." }] }],
    };
    const plainTex = documentToLatex(plain, DEFAULT_SETTINGS);
    expect(plainTex).not.toMatch(/\\(?:hypertarget|hyperlink)/);
    expect(
      documentToLatex(
        latexToDocument(plainTex, DEFAULT_SETTINGS).document,
        DEFAULT_SETTINGS,
      ),
    ).toBe(plainTex);
  });
});

describe("accepting and rejecting all tracked revisions (PAR-63)", () => {
  const directory = resolve("qa", "fixtures", "PAR-63");
  const fixture = JSON.parse(
    readFileSync(resolve(directory, "sentence.json"), "utf8"),
  ) as { document: SentenceDocument; settings: ProjectSettings };
  const tex = readFileSync(resolve(directory, "document.tex"), "utf8");
  // The project stores review.json under .sentence/, which is gitignored; the
  // fixture keeps the same { comments, revisions } payload beside its model.
  const review = JSON.parse(
    readFileSync(resolve(directory, "review.json"), "utf8"),
  ) as { comments: unknown[]; revisions: Revision[] };
  const insertedWords = ["zulu", "kilo", "lima", "mike"];
  const deletedWords = ["delta", "foxtrot"];
  const preEditDocument = review.revisions[review.revisions.length - 1].beforeDocument!;

  it("keeps the committed PAR-63 fixture in step with the exporter and round-trips it", () => {
    expect(documentToLatex(fixture.document, fixture.settings)).toBe(tex);
    expect(latexToDocument(tex, fixture.settings).document).toEqual(fixture.document);
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
    const edits = review.revisions.flatMap(revisionChanges);
    expect(
      edits.filter((change) => change.kind === "text" && change.inserted),
    ).toHaveLength(4);
    expect(
      edits.filter((change) => change.kind === "text" && change.removed),
    ).toHaveLength(2);
    for (const word of insertedWords) expect(tex).toContain(word);
    for (const word of deletedWords) expect(tex).not.toMatch(new RegExp(`\\b${word}\\b`));
    expect(tex).not.toMatch(/revision|Tracked edit|Ada/);
  });

  it("accepts all revisions into a clean export with none of the rejected text", () => {
    const pending = pendingRevisions(review.revisions);
    expect(pending).toHaveLength(6);
    const accepted = acceptRevisions(review.revisions, pending.map((revision) => revision.id));
    expect(pendingRevisions(accepted)).toEqual([]);

    const acceptedTex = documentToLatex(fixture.document, fixture.settings);
    expect(acceptedTex).toBe(tex);
    for (const word of insertedWords) expect(acceptedTex).toContain(word);
    for (const word of deletedWords) expect(acceptedTex).not.toMatch(new RegExp(`\\b${word}\\b`));
    expect(acceptedTex).not.toMatch(/revision|Tracked edit|Ada/);
    expect(latexToDocument(acceptedTex, fixture.settings).document).toEqual(fixture.document);
  });

  it("rejecting all revisions restores the pre-edit export byte for byte", () => {
    const pending = pendingRevisions(review.revisions);
    const { document: rejected, revisions } = rejectRevisions(
      fixture.document,
      review.revisions,
      pending.map((revision) => revision.id),
    );
    expect(pendingRevisions(revisions)).toEqual([]);
    expect(rejected).toEqual(preEditDocument);

    const preEditTex = documentToLatex(preEditDocument, fixture.settings);
    const rejectedTex = documentToLatex(rejected, fixture.settings);
    expect(rejectedTex).toBe(preEditTex);
    for (const word of deletedWords) expect(rejectedTex).toContain(word);
    for (const word of insertedWords) expect(rejectedTex).not.toContain(word);
    expect(rejectedTex).not.toMatch(/revision|Tracked edit|Ada/);
    expect(latexToDocument(rejectedTex, fixture.settings).document).toEqual(preEditDocument);
  });
});

describe("table notes (PAR-57)", () => {
  const documentOf = (content: DocumentNode[]): SentenceDocument => ({
    type: "doc",
    content,
  });
  const table = (attrs: Record<string, JSONValue> = {}): DocumentNode =>
    tableWithRows(attrs, [
      ["Name", "Value"],
      ["alpha", "1"],
    ]);

  it("emits threeparttable only for tables with notes", () => {
    const without = documentToLatex(documentOf([table()]), DEFAULT_SETTINGS);
    const empty = documentToLatex(documentOf([table({ notes: [] })]), DEFAULT_SETTINGS);
    const blank = documentToLatex(documentOf([table({ notes: [""] })]), DEFAULT_SETTINGS);
    expect(without).toContain(String.raw`\begin{table}[htbp]
\centering
\begin{tabular}{ll}
\hline
Name & Value \\
alpha & 1 \\
\hline
\end{tabular}
\end{table}`);
    expect(empty).toBe(without);
    expect(blank).toBe(without);
    expect(without).not.toContain("threeparttable");
    expect(without).not.toContain("tablenotes");

    const withNotes = documentToLatex(
      documentOf([table({ notes: ["Measured at 20 C.", "Second note."] })]),
      DEFAULT_SETTINGS,
    );
    expect(withNotes).toContain("\\usepackage{threeparttable}");
    expect(withNotes).toContain("\\begin{threeparttable}");
    expect(withNotes).toContain("\\begin{tablenotes}");
    expect(withNotes).toContain("\\footnotesize");
    expect(withNotes).toContain("\\item Measured at 20 C.");
    expect(withNotes).toContain("\\item Second note.");
    expect(withNotes).toContain("\\end{tablenotes}");
    expect(withNotes).toContain("\\end{threeparttable}");
    // Notes print after the tabular inside the table float, not in the preamble.
    expect(withNotes.indexOf("\\end{tabular}")).toBeLessThan(
      withNotes.indexOf("\\begin{tablenotes}"),
    );
    expect(withNotes.indexOf("\\begin{tablenotes}")).toBeLessThan(
      withNotes.indexOf("\\end{table}"),
    );
  });

  it("round-trips notes, escaping and the leading-bracket guard", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        table({
          caption: "Results",
          notes: ["Measured in & below [0, 1]% of runs.", "[bracketed] note"],
        }),
      ],
    };
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latex).toContain("\\item Measured in \\& below [0, 1]\\% of runs.");
    expect(latex).toContain("\\item {[}bracketed] note");
    expect(unrepresentableLatexFeatures(latex)).toEqual([]);
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(parsed.settings.preamble).toBe("");
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("imports hand-written threeparttable notes and reports unsupported options", () => {
    const source = [
      "\\begin{document}",
      "\\begin{table}[htbp]",
      "\\centering",
      "\\begin{threeparttable}",
      "\\begin{tabular}{ll}",
      "\\hline",
      "Name & Value \\\\",
      "alpha & 1 \\\\",
      "\\hline",
      "\\end{tabular}",
      "\\begin{tablenotes}",
      "\\footnotesize",
      "\\item Hand-written note.",
      "\\end{tablenotes}",
      "\\end{threeparttable}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    expect(parsed.content[0]?.attrs?.notes).toEqual(["Hand-written note."]);
    expect(unrepresentableLatexFeatures(source)).toEqual([]);
    const optionSource = source.replace(
      "\\begin{tablenotes}",
      "\\begin{tablenotes}[flushleft]",
    );
    expect(unrepresentableLatexFeatures(optionSource)).toContain(
      "a hand-written table note option",
    );
  });

  it("round-trips notes on a repeat-header longtable", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [table({ repeatHeader: true, notes: ["Long note."] })],
    };
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latex).toContain("\\begin{longtable}");
    expect(latex).toContain("\\begin{tablenotes}");
    expect(latex).toContain("\\item Long note.");
    expect(unrepresentableLatexFeatures(latex)).toEqual([]);
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("preserves threeparttable package options in the project preamble", () => {
    const source = [
      "\\documentclass{article}",
      "\\usepackage[flushleft]{threeparttable}",
      "\\begin{document}",
      "\\begin{table}[htbp]",
      "\\centering",
      "\\begin{threeparttable}",
      "\\begin{tabular}{ll}",
      "\\hline",
      "Name & Value \\\\",
      "\\hline",
      "\\end{tabular}",
      "\\begin{tablenotes}",
      "\\footnotesize",
      "\\item Note.",
      "\\end{tablenotes}",
      "\\end{threeparttable}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS);
    expect(parsed.settings.preamble).toContain("\\usepackage[flushleft]{threeparttable}");
    const exported = documentToLatex(parsed.document, parsed.settings);
    expect(exported).toContain("\\usepackage[flushleft]{threeparttable}");
    expect(exported).not.toContain("\\usepackage{threeparttable}\n");
    expect(exported).toContain("\\item Note.");
  });

  it("keeps the committed PAR-57 fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-57");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    expect(tex.match(/\\usepackage\{threeparttable\}/g)).toHaveLength(1);
    expect(tex.match(/\\begin\{tablenotes\}/g)).toHaveLength(1);
    expect(latexToDocument(tex, saved.settings).document).toEqual(saved.document);
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
  });
});

describe("comment replies and resolved threads (PAR-64)", () => {
  const root = resolve(process.cwd(), "qa", "fixtures", "PAR-64");
  const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
    document: SentenceDocument;
    settings: ProjectSettings;
    comments: CommentThread[];
  };
  const tex = readFileSync(resolve(root, "document.tex"), "utf8");
  const stripCommentMarks = (document: SentenceDocument): SentenceDocument => {
    const strip = (node: DocumentNode): DocumentNode => {
      const marks = node.marks?.filter((mark) => mark.type !== "comment");
      const next: DocumentNode = { ...node };
      if (marks && marks.length > 0) next.marks = marks;
      else delete next.marks;
      if (node.content) next.content = node.content.map(strip);
      return next;
    };
    return { ...document, content: document.content.map(strip) };
  };

  it("keeps the committed fixture in step with the exporter", () => {
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    expect(tex).toContain("PAR64 open passage and resolved passage.");
    // No comment thread or reply text is ever written into the LaTeX source.
    for (const thread of saved.comments) {
      expect(tex).not.toContain(thread.body);
      for (const reply of thread.replies) expect(tex).not.toContain(reply.body);
    }
    expect(tex).not.toMatch(/\\comment|Sentence comment/);
  });

  it("exports byte-identically with and without replies and resolved flags", () => {
    const plain = stripCommentMarks(saved.document);
    const plainTex = documentToLatex(plain, saved.settings);
    // The document's comment anchors are visual-only, so neither the marks nor
    // the thread state (replies, resolved flags) can change a single byte.
    expect(documentToLatex(saved.document, saved.settings)).toBe(plainTex);
    expect(plainTex).toBe(tex);

    const changed = {
      ...saved,
      comments: saved.comments.map((thread) => ({
        ...thread,
        resolved: !thread.resolved,
        replies: [...thread.replies, {
          id: `extra-${thread.id}`,
          author: "Ada",
          body: "Extra reply.",
          createdAt: "2026-12-15T10:00:00Z",
        }],
      })),
    };
    expect(documentToLatex(changed.document, changed.settings)).toBe(tex);
    expect(documentToLatex(changed.document, changed.settings)).toBe(plainTex);
  });

  it("round-trips the comment anchors and keeps replies and resolved flags", () => {
    const parsed = latexToDocument(tex, saved.settings).document;
    // The exporter drops comment marks, so the imported paragraph is the plain
    // single run of text.
    expect(parsed).toEqual({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "PAR64 open passage and resolved passage." }],
        },
      ],
    });
    // LaTeX carries no comment markup, so restoring the anchors puts the
    // visual highlights back on the untouched text.
    const restored = restoreCommentMarks(parsed, commentAnchors(saved.document));
    expect(restored.detached).toEqual([]);
    expect(restored.document).toEqual(saved.document);

    // Review state lives beside the LaTeX and survives a JSON save/load round
    // trip with its replies and resolved flags intact.
    const stored = JSON.parse(JSON.stringify(saved.comments)) as unknown;
    const reloaded = normalizeCommentThreads(stored);
    expect(reloaded).toEqual(saved.comments);
    expect(reloaded.find((thread) => thread.id === "t-open")?.replies).toHaveLength(1);
    expect(reloaded.find((thread) => thread.id === "t-open")?.replies[0]?.body).toBe(
      "Tightened in the next draft.",
    );
    expect(reloaded.find((thread) => thread.id === "t-resolved")?.resolved).toBe(true);
    expect(normalizeCommentThreads(JSON.parse(JSON.stringify(reloaded)))).toEqual(reloaded);
  });

  it("defaults a reply list that an older saved thread does not carry", () => {
    const legacy = saved.comments.map(({ replies: _replies, ...thread }) => thread);
    const normalized = normalizeCommentThreads(legacy);
    expect(normalized).toHaveLength(2);
    expect(normalized.every((thread) => thread.replies.length === 0)).toBe(true);
    expect(normalized.find((thread) => thread.id === "t-resolved")?.resolved).toBe(true);
  });
});

describe("picture border (PAR-62)", () => {
  const picture = (attrs: Record<string, JSONValue> = {}): DocumentNode => ({
    type: "image",
    attrs: {
      src: "assets/images/plot.png",
      alt: "border probe",
      caption: "",
      ...attrs,
    },
  });
  const documentWith = (...content: DocumentNode[]): SentenceDocument => ({
    type: "doc",
    content,
  });

  it("writes no frame wrapper and stays byte-identical when no border is set", () => {
    const plain = documentToLatex(documentWith(picture()), DEFAULT_SETTINGS);
    expect(plain).toContain("\\includegraphics{assets/images/plot.png}");
    expect(plain).not.toContain("\\fbox");
    expect(plain).not.toContain("fboxrule");
    expect(plain).not.toContain("fboxsep");
    expect(plain).not.toContain("\\color{");
    expect(plain).not.toContain("providecolor");
    expect(plain).not.toContain("xcolor");
    // A zero or missing width is no border even when a stale colour is left on
    // the node, so the plain picture exports the exact same bytes.
    expect(
      documentToLatex(
        documentWith(picture({ borderWidth: 0, borderColor: "accent" })),
        DEFAULT_SETTINGS,
      ),
    ).toBe(plain);
    expect(
      documentToLatex(
        documentWith(picture({ borderWidth: null, borderColor: "accent" })),
        DEFAULT_SETTINGS,
      ),
    ).toBe(plain);
  });

  it("emits the fbox frame with the width and colour tokens only when bordered", () => {
    const latex = documentToLatex(
      documentWith(picture({ borderWidth: 1, borderColor: "accent" })),
      DEFAULT_SETTINGS,
    );
    // PAR-62 assertion: the frame wrapper exists only for a bordered picture,
    // with the width from \fboxrule and the colour from the design token.
    expect(latex.match(/\\fbox\{/g)).toHaveLength(1);
    expect(latex).toContain("\\setlength{\\fboxrule}{1pt}");
    expect(latex).toContain("\\setlength{\\fboxsep}{0pt}");
    expect(latex).toContain("\\color{accent}");
    expect(latex).toContain("\\providecolor{accent}{HTML}{2B579A}");
    expect(latex).toContain("\\usepackage{xcolor}");
    expect(latex).toContain(
      "\\fbox{\\includegraphics{assets/images/plot.png}}",
    );
    const body = latex.slice(latex.indexOf("\\begin{document}"));
    expect(body).not.toMatch(/#[0-9a-fA-F]{6}/);
    expect(body).not.toContain("2B579A");
    expect(unrepresentableLatexFeatures(latex)).toEqual([]);

    // An unset colour token takes the default ink token rather than a literal.
    const defaultColour = documentToLatex(
      documentWith(picture({ borderWidth: 1 })),
      DEFAULT_SETTINGS,
    );
    expect(defaultColour).toContain("\\color{ink}");
    expect(defaultColour).toContain("\\providecolor{ink}{HTML}{201F1E}");
    expect(defaultColour).toContain("\\setlength{\\fboxrule}{1pt}");
  });

  it("defines each border colour token once across pictures", () => {
    const latex = documentToLatex(
      documentWith(
        picture({ borderWidth: 1, borderColor: "accent" }),
        picture({ borderWidth: 2, borderColor: "accent" }),
      ),
      DEFAULT_SETTINGS,
    );
    expect(latex.match(/\\fbox\{/g)).toHaveLength(2);
    expect(latex.match(/\\providecolor\{accent\}/g)).toHaveLength(1);
    expect(latex).toContain("\\setlength{\\fboxrule}{2pt}");
  });

  it("wraps inline and table-cell pictures in the same frame", () => {
    const inlineDocument: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "See " },
            {
              type: "inlineImage",
              attrs: {
                src: "assets/images/tiny.png",
                path: "assets/images/tiny.png",
                alt: "tiny",
                borderWidth: 1.5,
                borderColor: "danger",
              },
            },
            { type: "text", text: "." },
          ],
        },
      ],
    };
    const inlineLatex = documentToLatex(inlineDocument, DEFAULT_SETTINGS);
    expect(inlineLatex).toContain(
      "\\fbox{\\includegraphics[height=1.5em]{assets/images/tiny.png}}",
    );
    expect(inlineLatex).toContain("\\setlength{\\fboxrule}{1.5pt}");
    expect(inlineLatex).toContain("\\providecolor{danger}{HTML}{A4262C}");
    expect(latexToDocument(inlineLatex, DEFAULT_SETTINGS).document).toEqual(inlineDocument);

    const cellDocument: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [
                    {
                      type: "image",
                      attrs: {
                        src: "assets/images/cell.png",
                        alt: "cell image",
                        caption: "CELL CAPTION",
                        borderWidth: 2,
                        borderColor: "accent",
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const cellLatex = documentToLatex(cellDocument, DEFAULT_SETTINGS);
    expect(cellLatex).toContain("\\fbox{\\includegraphics");
    const parsedCell = latexToDocument(cellLatex, DEFAULT_SETTINGS).document;
    const cellImage = parsedCell.content?.[0]?.content?.[0]?.content?.[0]?.content?.[0];
    expect(cellImage?.attrs?.borderWidth).toBe(2);
    expect(cellImage?.attrs?.borderColor).toBe("accent");
    expect(documentToLatex(parsedCell, DEFAULT_SETTINGS)).toBe(cellLatex);
  });

  it("round-trips the border width and colour settings through the source", () => {
    const document = documentWith(
      picture({ borderWidth: 1.5, borderColor: "accent" }),
      picture({ borderWidth: 0.75 }),
    );
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(parsed.settings.preamble).toBe("");
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("imports a hand-written fbox and refuses unknown border tokens", () => {
    const wrap = (body: string) =>
      `\\documentclass{article}\n\\usepackage{xcolor}\n\\begin{document}\n${body}\n\\end{document}\n`;
    const parsed = latexToDocument(
      wrap(
        "\\begin{figure}[htbp]\n\\centering\n\\fbox{\\includegraphics{assets/images/plot.png}}\n\\end{figure}",
      ),
      DEFAULT_SETTINGS,
    );
    const image = parsed.document.content[0];
    expect(image?.attrs).toMatchObject({ borderWidth: 0.4 });
    expect(image?.attrs?.borderColor).toBeUndefined();
    const reexported = documentToLatex(parsed.document, DEFAULT_SETTINGS);
    expect(reexported).toContain("\\setlength{\\fboxrule}{0.4pt}");
    expect(reexported).toContain("\\color{ink}");
    expect(() =>
      latexToDocument(
        wrap(
          "\\begin{figure}[htbp]\n\\centering\n{\\setlength{\\fboxrule}{1pt}\\setlength{\\fboxsep}{0pt}\\color{red}\\fbox{\\includegraphics{assets/images/plot.png}}}\n\\end{figure}",
        ),
        DEFAULT_SETTINGS,
      ),
    ).toThrow(/colour token/);
  });

  it("keeps the committed PAR-62 fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-62");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    // PAR-62 assertion: the frame wrapper only when a border is set, width and
    // colour from tokens.
    expect(tex.match(/\\fbox\{/g)).toHaveLength(1);
    expect(tex).toContain("\\setlength{\\fboxrule}{1pt}");
    expect(tex).toContain("\\color{accent}");
    expect(tex).toContain("\\providecolor{accent}{HTML}{2B579A}");
    expect(tex).toContain("\\usepackage{xcolor}");
    expect(tex).not.toMatch(/#[0-9a-fA-F]{6}/);
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
    const parsed = latexToDocument(tex, saved.settings);
    expect(parsed.document).toEqual(saved.document);
    expect(parsed.settings.preamble).toBe("");
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(tex);

    const plainContent = saved.document.content.map((node) => {
      const attrs = { ...(node.attrs ?? {}) };
      delete attrs.borderWidth;
      delete attrs.borderColor;
      return { ...node, attrs };
    });
    const plain = documentToLatex({ ...saved.document, content: plainContent }, saved.settings);
    expect(plain).toContain("\\includegraphics{assets/images/plot.png}");
    expect(plain).not.toContain("\\fbox");
    expect(plain).not.toContain("fboxrule");
    expect(plain).not.toContain("providecolor");
    expect(plain).not.toContain("xcolor");
  });
});

describe("find and replace with options (PAR-66)", () => {
  const schema = getSchema([StarterKit]);
  const directory = resolve("qa", "fixtures", "PAR-66");
  const fixture = JSON.parse(
    readFileSync(resolve(directory, "sentence.json"), "utf8"),
  ) as { document: SentenceDocument; settings: ProjectSettings };
  const fixtureTex = readFileSync(resolve(directory, "document.tex"), "utf8");

  it("keeps the committed fixture in step with the exporter and round-trips", () => {
    expect(documentToLatex(fixture.document, fixture.settings)).toBe(fixtureTex);
    expect(latexToDocument(fixtureTex, fixture.settings).document).toEqual(fixture.document);
    expect(unrepresentableLatexFeatures(fixtureTex)).toEqual([]);
  });

  it("replace-all with match case replaces only matching case and round-trips to the export", () => {
    const doc = schema.nodeFromJSON(fixture.document);
    const state = EditorState.create({ doc });
    const tr = replaceDocumentMatches(
      state,
      "cat",
      "dog",
      { matchCase: true, wholeWord: false },
      true,
      0,
    );
    expect(tr).not.toBeNull();
    const replaced = tr!.doc.toJSON() as SentenceDocument;
    const latex = documentToLatex(replaced, fixture.settings);
    expect(latex).toContain("dog Cat Category dog");
    expect(latex).not.toMatch(/\bcat\b/);
    expect(unrepresentableLatexFeatures(latex)).toEqual([]);
    const parsed = latexToDocument(latex, fixture.settings);
    expect(parsed.document).toEqual(replaced);
    expect(documentToLatex(parsed.document, fixture.settings)).toBe(latex);
  });

  it("whole-word skips substrings and leaves no whole-word matches behind", () => {
    const doc = schema.nodeFromJSON(fixture.document);
    const state = EditorState.create({ doc });
    expect(
      findDocumentMatches(doc, "cat", { matchCase: false, wholeWord: true }),
    ).toHaveLength(3);
    const tr = replaceDocumentMatches(
      state,
      "cat",
      "dog",
      { matchCase: false, wholeWord: true },
      true,
      0,
    );
    expect(tr).not.toBeNull();
    const replaced = tr!.doc.toJSON() as SentenceDocument;
    const latex = documentToLatex(replaced, fixture.settings);
    expect(latex).toContain("dog dog Category dog");
    expect(latex).not.toMatch(/\bcat\b/i);
    expect(
      findDocumentMatches(
        tr!.doc,
        "cat",
        { matchCase: false, wholeWord: true },
      ),
    ).toEqual([]);
    const parsed = latexToDocument(latex, fixture.settings);
    expect(parsed.document).toEqual(replaced);
    expect(documentToLatex(parsed.document, fixture.settings)).toBe(latex);
  });

  it("replaces source text with the same options", () => {
    const replaced = replaceTextMatches(
      fixtureTex,
      "cat",
      "dog",
      { matchCase: true, wholeWord: false },
      true,
      0,
    );
    expect(replaced).toContain("dog Cat Category dog");
    expect(replaced.length).toBe(fixtureTex.length);
    expect(
      replaceTextMatches(
        fixtureTex,
        "cat",
        "dog",
        { matchCase: false, wholeWord: true },
        true,
        0,
      ),
    ).toContain("dog dog Category dog");
  });

  it("keeps offsets stable when case folding changes string length", () => {
    expect(
      replaceTextMatches(
        "İstanbul cat",
        "cat",
        "dog",
        { matchCase: false, wholeWord: false },
        true,
        0,
      ),
    ).toBe("İstanbul dog");
    expect(
      replaceTextMatches(
        "İstanbul cat",
        "cat",
        "dog",
        { matchCase: false, wholeWord: true },
        true,
        0,
      ),
    ).toBe("İstanbul dog");
  });

  it("handles astral characters in whole-word boundaries and skipped matches", () => {
    expect(
      replaceTextMatches(
        "😀x",
        "😀",
        "y",
        { matchCase: false, wholeWord: true },
        true,
        0,
      ),
    ).toBe("😀x");
    expect(
      replaceTextMatches(
        "𝐚cat𝐛",
        "cat",
        "dog",
        { matchCase: false, wholeWord: true },
        true,
        0,
      ),
    ).toBe("𝐚cat𝐛");
    expect(
      replaceTextMatches(
        "𝐚cat𝐛",
        "cat",
        "dog",
        { matchCase: false, wholeWord: false },
        true,
        0,
      ),
    ).toBe("𝐚dog𝐛");
  });

  it("undo restores a byte-identical .tex after replace-all", () => {
    const doc = schema.nodeFromJSON(fixture.document);
    let state = EditorState.create({ doc, plugins: [history()] });
    expect(documentToLatex(state.doc.toJSON() as SentenceDocument, fixture.settings)).toBe(fixtureTex);

    const tr = replaceDocumentMatches(
      state,
      "cat",
      "dog",
      { matchCase: true, wholeWord: false },
      true,
      0,
    );
    expect(tr).not.toBeNull();
    state = state.apply(tr!);
    const replacedTex = documentToLatex(state.doc.toJSON() as SentenceDocument, fixture.settings);
    expect(replacedTex).not.toBe(fixtureTex);
    expect(replacedTex).toContain("dog Cat Category dog");

    let undone = false;
    undo(state, (undoTr) => {
      state = state.apply(undoTr);
      undone = true;
    });
    expect(undone).toBe(true);
    expect(documentToLatex(state.doc.toJSON() as SentenceDocument, fixture.settings)).toBe(fixtureTex);
  });

  it("keeps replace-all as its own undo step after a recent edit", () => {
    const doc = schema.nodeFromJSON(fixture.document);
    let state = EditorState.create({ doc, plugins: [history()] });
    // A keystroke immediately before Replace all must not be folded into the
    // same undo group as the replacement.
    state = state.apply(state.tr.insertText("X", 1));
    const beforeReplace = documentToLatex(
      state.doc.toJSON() as SentenceDocument,
      fixture.settings,
    );
    const tr = replaceDocumentMatches(
      state,
      "cat",
      "dog",
      { matchCase: true, wholeWord: false },
      true,
      0,
    );
    expect(tr).not.toBeNull();
    state = state.apply(tr!);
    expect(
      documentToLatex(state.doc.toJSON() as SentenceDocument, fixture.settings),
    ).not.toBe(beforeReplace);

    undo(state, (undoTr) => {
      state = state.apply(undoTr);
    });
    expect(documentToLatex(state.doc.toJSON() as SentenceDocument, fixture.settings)).toBe(beforeReplace);
  });
});

describe("zoom presets (PAR-67)", () => {
  const directory = resolve("qa", "fixtures", "PAR-67");
  const fixture = JSON.parse(
    readFileSync(resolve(directory, "sentence.json"), "utf8"),
  ) as { document: SentenceDocument; settings: ProjectSettings };
  const tex = readFileSync(resolve(directory, "document.tex"), "utf8");

  it("matches the committed fixture and round-trips the view setting", () => {
    expect(documentToLatex(fixture.document, fixture.settings)).toBe(tex);
    const parsed = latexToDocument(tex, fixture.settings);
    expect(parsed.document).toEqual(fixture.document);
    expect(parsed.settings.zoom).toEqual({ mode: "custom", percent: 125 });
    expect(parsed.settings).toEqual(fixture.settings);
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(tex);
  });

  it("exports byte-identical LaTeX at every zoom preset and custom level", () => {
    const baseline = documentToLatex(fixture.document, {
      ...fixture.settings,
      zoom: undefined,
    });
    const levels: ZoomSetting[] = [
      { mode: "pageWidth", percent: 100 },
      { mode: "wholePage", percent: 100 },
      { mode: "custom", percent: MIN_ZOOM_PERCENT },
      { mode: "custom", percent: 100 },
      { mode: "custom", percent: 125 },
      { mode: "custom", percent: MAX_ZOOM_PERCENT },
    ];
    for (const zoom of levels) {
      const settingsAtZoom = { ...fixture.settings, zoom };
      expect(documentToLatex(fixture.document, settingsAtZoom)).toBe(baseline);
      expect(documentToLatex(fixture.document, settingsAtZoom)).toBe(tex);
      expect(latexToDocument(baseline, settingsAtZoom).settings.zoom).toEqual(zoom);
    }
  });

  it("resolves page width, whole page, 100% and custom to their expected scale", () => {
    const metrics = {
      availableWidth: 900,
      availableHeight: 600,
      paperWidth: 794,
      paperHeight: 1123,
    };
    expect(resolveZoomScale({ mode: "pageWidth", percent: 100 }, metrics)).toBeCloseTo(
      900 / 794,
      6,
    );
    expect(resolveZoomScale({ mode: "wholePage", percent: 100 }, metrics)).toBeCloseTo(
      600 / 1123,
      6,
    );
    expect(resolveZoomScale({ mode: "custom", percent: 100 }, metrics)).toBe(1);
    expect(resolveZoomScale({ mode: "custom", percent: 125 }, metrics)).toBe(1.25);
    // Page width scales up as well as down; whole page is the tighter axis.
    expect(
      resolveZoomScale({ mode: "pageWidth", percent: 100 }, { ...metrics, availableWidth: 500 }),
    ).toBeCloseTo(500 / 794, 6);
    expect(
      resolveZoomScale({ mode: "wholePage", percent: 100 }, { ...metrics, availableHeight: 2000 }),
    ).toBeCloseTo(900 / 794, 6);
    expect(clampZoomPercent(5)).toBe(MIN_ZOOM_PERCENT);
    expect(clampZoomPercent(1000)).toBe(MAX_ZOOM_PERCENT);
    expect(zoomSettingOf({})).toEqual({ mode: "custom", percent: 100 });
  });
});

describe("navigation pane from headings (PAR-68)", () => {
  it("lists every heading in document order with its level", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "Method" }],
        },
        { type: "paragraph", content: [{ type: "text", text: "Body." }] },
        {
          type: "heading",
          attrs: { level: 1 },
          content: [
            { type: "text", text: "Section " },
            { type: "mathInline", attrs: { latex: "x^2" } },
          ],
        },
        {
          type: "blockquote",
          content: [
            {
              type: "heading",
              attrs: { level: 3 },
              content: [{ type: "text", text: "Details" }],
            },
          ],
        },
      ],
    };
    expect(outlineEntries(document)).toEqual([
      { level: 2, text: "Method", position: 0 },
      { level: 1, text: "Section x^2", position: 1 },
      { level: 3, text: "Details", position: 2 },
    ]);
  });

  it("adds a new heading as soon as the model has it and keeps the export byte-identical", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 1 },
          content: [{ type: "text", text: "Introduction" }],
        },
      ],
    };
    const before = documentToLatex(document, DEFAULT_SETTINGS);
    expect(outlineEntries(document).map((entry) => entry.text)).toEqual(["Introduction"]);
    const extended: SentenceDocument = {
      ...document,
      content: [
        ...document.content,
        {
          type: "heading",
          attrs: { level: 1 },
          content: [{ type: "text", text: "Summary" }],
        },
      ],
    };
    expect(outlineEntries(extended)).toEqual([
      { level: 1, text: "Introduction", position: 0 },
      { level: 1, text: "Summary", position: 1 },
    ]);
    // Reading the outline must not touch the model, so the old export is
    // unchanged until the new heading itself is exported.
    expect(documentToLatex(document, DEFAULT_SETTINGS)).toBe(before);
    expect(documentToLatex(extended, DEFAULT_SETTINGS)).toContain("\\section{Summary}");
  });

  it("keeps the committed PAR-68 fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-68");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(outlineEntries(saved.document)).toEqual([
      { level: 1, text: "Introduction", position: 0 },
      { level: 2, text: "Method", position: 1 },
      { level: 3, text: "Details", position: 2 },
      { level: 1, text: "Summary", position: 3 },
    ]);
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    expect(tex).toContain("\\section{Introduction}");
    expect(tex).toContain("\\subsection{Method}");
    expect(tex).toContain("\\subsubsection{Details}");
    expect(tex).toContain("\\section{Summary}");
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
    expect(latexToDocument(tex, saved.settings).document).toEqual(saved.document);
  });
});

describe("formatting marks (PAR-69)", () => {
  it("matches the committed formatting-marks fixture and round-trips spaces and tabs", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-69");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    // The marks are view decorations only, so the export is byte-identical
    // whatever the editor shows.
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    expect(latexToDocument(tex, saved.settings).document).toEqual(saved.document);
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
    expect(tex).toContain("Alpha beta\tGamma");
    expect(tex).toContain("Delta  epsilon");
  });
});

describe("printing the document (PAR-70)", () => {
  it("keeps the committed fixture in step and exports it with no print markup", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-70");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
    // PAR-70 assertion: printing owns no LaTeX idiom, so the exported source is
    // unchanged by opening or cancelling the print flow and carries no printer
    // command of its own.
    expect(tex).not.toMatch(/\\(?:print|printto|printdocument|lpr)\b/);
    const parsed = latexToDocument(tex, saved.settings);
    expect(parsed.document).toEqual(saved.document);
    expect(parsed.settings).toEqual(saved.settings);
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(tex);
    // Re-exporting the same document (what the printer recompiles from) is
    // byte-identical, so printing never rewrites document.tex.
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
  });
});

describe("table of contents depth and title (PAR-30)", () => {
  const document: SentenceDocument = {
    type: "doc",
    content: [
      { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "First" }] },
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Second" }] },
      { type: "paragraph", content: [{ type: "text", text: "Body." }] },
    ],
  };
  const defaults: ProjectSettings = {
    ...DEFAULT_SETTINGS,
    title: "",
    includeToc: true,
  };
  const defaultSource = documentToLatex(document, defaults);

  it("leaves tocdepth and contentsname out of the class defaults", () => {
    expect(defaultSource).not.toContain("\\setcounter{tocdepth}");
    expect(defaultSource).not.toContain("\\contentsname");
    // Setting the class default explicitly is still the default.
    expect(documentToLatex(document, { ...defaults, tocDepth: 3 })).toBe(defaultSource);
    expect(
      documentToLatex(document, { ...defaults, documentClass: "report", tocDepth: 2 }),
    ).not.toContain("\\setcounter{tocdepth}");
  });

  it("writes tocdepth only when the depth differs from the class default", () => {
    const article = documentToLatex(document, { ...defaults, tocDepth: 1 });
    expect(article.match(/\\setcounter\{tocdepth\}\{1\}/g)).toHaveLength(1);
    expect(article.indexOf("\\setcounter{tocdepth}{1}")).toBeLessThan(
      article.indexOf("\\begin{document}"),
    );
    // The class default differs per class: article 3, report/book 2.
    const report = documentToLatex(document, {
      ...defaults,
      documentClass: "report",
      tocDepth: 1,
    });
    expect(report.match(/\\setcounter\{tocdepth\}\{1\}/g)).toHaveLength(1);
    expect(
      documentToLatex(document, { ...defaults, documentClass: "book", tocDepth: 2 }),
    ).not.toContain("\\setcounter{tocdepth}");
    expect(
      documentToLatex(document, { ...defaults, documentClass: "report", tocDepth: 3 }),
    ).toContain("\\setcounter{tocdepth}{3}");
  });

  it("writes contentsname only when the title is edited", () => {
    expect(defaultSource).not.toContain("\\contentsname");
    const renamed = documentToLatex(document, { ...defaults, tocTitle: "Table of Contents" });
    expect(renamed.match(/\\renewcommand\{\\contentsname\}\{Table of Contents\}/g)).toHaveLength(1);
    expect(renamed.indexOf("\\renewcommand{\\contentsname}")).toBeLessThan(
      renamed.indexOf("\\begin{document}"),
    );
  });

  it("round-trips depth and title as settings, not project preamble", () => {
    const configured: ProjectSettings = {
      ...defaults,
      tocDepth: 1,
      tocTitle: "Contents & Index",
    };
    const latex = documentToLatex(document, configured);
    expect(latex).toContain("\\renewcommand{\\contentsname}{Contents \\& Index}");
    const parsed = latexToDocument(latex, defaults);
    expect(parsed.document).toEqual(document);
    expect(parsed.settings.tocDepth).toBe(1);
    expect(parsed.settings.tocTitle).toBe("Contents & Index");
    expect(parsed.settings.preamble).toBe("");
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
    // Clearing both settings restores the byte-identical default source.
    const reverted = { ...parsed.settings };
    delete reverted.tocDepth;
    delete reverted.tocTitle;
    expect(documentToLatex(parsed.document, reverted)).toBe(defaultSource);
  });

  it("reads hand-written commands and keeps other counters in the preamble", () => {
    const source = [
      "\\documentclass{article}",
      "\\setcounter{tocdepth}{1}",
      "\\renewcommand{\\contentsname}{List of Sections}",
      "\\setcounter{secnumdepth}{2}",
      "% \\setcounter{tocdepth}{2}",
      "% \\renewcommand{\\contentsname}{Commented Out}",
      "\\begin{document}",
      "\\tableofcontents\\newpage",
      "\\section{First}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, defaults);
    expect(parsed.settings.tocDepth).toBe(1);
    expect(parsed.settings.tocTitle).toBe("List of Sections");
    expect(parsed.settings.preamble).toContain("\\setcounter{secnumdepth}{2}");
    const exported = documentToLatex(parsed.document, parsed.settings);
    expect(exported.match(/\\setcounter\{tocdepth\}\{1\}/g)).toHaveLength(1);
    expect(exported.match(/\\renewcommand\{\\contentsname\}\{List of Sections\}/g)).toHaveLength(1);
    expect(exported.match(/\\setcounter\{secnumdepth\}\{2\}/g)).toHaveLength(1);
  });

  it("keeps the committed PAR-30 fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-30");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    // PAR-30 assertion: tocdepth only when it differs from the class default,
    // contentsname only when the title is edited.
    expect(tex.match(/\\setcounter\{tocdepth\}\{1\}/g)).toHaveLength(1);
    expect(tex.match(/\\renewcommand\{\\contentsname\}\{PAR30 TOC\}/g)).toHaveLength(1);
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
    const parsed = latexToDocument(tex, saved.settings);
    expect(parsed.document).toEqual(saved.document);
    expect(parsed.settings).toEqual(saved.settings);
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(tex);
  });
});
describe("cell vertical alignment (PAR-53)", () => {
  const cell = (
    text: string,
    attrs?: Record<string, string | number>,
    header = false,
  ): DocumentNode => ({
    type: header ? "tableHeader" : "tableCell",
    ...(attrs ? { attrs } : {}),
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  });
  const tableDocument = (
    attrs: Record<string, string | number[]> | undefined,
    rows: DocumentNode[][],
  ): SentenceDocument => ({
    type: "doc",
    content: [
      {
        type: "table",
        ...(attrs ? { attrs } : {}),
        content: rows.map((row) => ({ type: "tableRow", content: row })),
      },
    ],
  });
  const tabularSpec = (latex: string): string =>
    latex.match(/\\begin\{tabular\}\{(.+)\}\n/)?.[1] ?? "";

  it("writes m/b column types for centred and bottom cells and leaves top l/c/r", () => {
    const document = tableDocument(undefined, [
      [cell("CENTER", { verticalAlign: "center" }, true), cell("BOTTOM", { verticalAlign: "bottom" }, true)],
      [cell("MID", { verticalAlign: "center" }), cell("LOW", { verticalAlign: "bottom" })],
    ]);
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    const spec = tabularSpec(latex);
    expect(spec.match(/m\{/g)).toHaveLength(1);
    expect(spec.match(/b\{/g)).toHaveLength(1);
    expect(latex).toContain("\\usepackage{array}");

    const withTop = tableDocument(undefined, [
      [cell("CENTER", { verticalAlign: "center" }, true), cell("TOP", undefined, true)],
      [cell("MID", { verticalAlign: "center" }), cell("LEAVE")],
    ]);
    const mixed = documentToLatex(withTop, DEFAULT_SETTINGS);
    const mixedSpec = tabularSpec(mixed);
    expect(mixedSpec.match(/m\{/g)).toHaveLength(1);
    expect(mixedSpec.endsWith("l")).toBe(true);
    expect(mixedSpec).not.toContain("b{");

    const plain = tableDocument(undefined, [
      [cell("H1", undefined, true), cell("H2", undefined, true)],
      [cell("A"), cell("B")],
    ]);
    const plainLatex = documentToLatex(plain, DEFAULT_SETTINGS);
    expect(plainLatex).toContain("\\begin{tabular}{ll}");
    expect(plainLatex).not.toContain("\\usepackage{array}");
    // Top cells never change the source a document with no vertical alignment
    // already had.
    const topMarked = tableDocument(undefined, [
      [cell("H1", { verticalAlign: "top" }, true), cell("H2", undefined, true)],
      [cell("A"), cell("B")],
    ]);
    expect(documentToLatex(topMarked, DEFAULT_SETTINGS)).toBe(plainLatex);
  });

  it("round-trips centred and bottom cells, including column widths", () => {
    const document = tableDocument({ columnWidths: [40, 60] }, [
      [cell("CENTER", { verticalAlign: "center" }, true), cell("BOTTOM", { verticalAlign: "bottom" }, true)],
      [cell("MID", { verticalAlign: "center" }), cell("LOW", { verticalAlign: "bottom" })],
    ]);
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    const spec = tabularSpec(latex);
    expect(spec).toContain("0.4\\linewidth");
    expect(spec).toContain("0.6\\linewidth");
    expect(latex).not.toContain("tabularx");
    expect(unrepresentableLatexFeatures(latex)).toEqual([]);
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("keeps a top column on p{…} when a width table also has an aligned column", () => {
    const document = tableDocument({ columnWidths: [40, 60] }, [
      [cell("CENTER", { verticalAlign: "center" }, true), cell("TOP", undefined, true)],
      [cell("MID", { verticalAlign: "center" }), cell("LEAVE")],
    ]);
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    const spec = tabularSpec(latex);
    expect(spec.match(/m\{/g)).toHaveLength(1);
    expect(spec.match(/p\{/g)).toHaveLength(1);
    expect(latex).not.toContain("tabularx");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("carries a spanning cell's vertical alignment on \\multirow and reads it back", () => {
    const document = tableDocument(undefined, [
      [cell("SPAN", { rowspan: 2, verticalAlign: "bottom" }, true), cell("TOP", undefined, true)],
      [cell("UNDER")],
    ]);
    const latex = documentToLatex(document, DEFAULT_SETTINGS);
    expect(latex).toContain("\\multirow[b]{2}{*}{SPAN}");
    expect(latex).toContain("\\usepackage{multirow}");
    const parsed = latexToDocument(latex, DEFAULT_SETTINGS);
    expect(parsed.document).toEqual(document);
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(latex);
  });

  it("imports a hand-written m/b column spec and reports the width it drops", () => {
    const source = [
      "\\begin{document}",
      "\\begin{table}[htbp]",
      "\\centering",
      "\\begin{tabular}{m{4cm}b{4cm}}",
      "\\hline",
      "ZXMID & ZXBOT \\\\",
      "\\hline",
      "\\end{tabular}",
      "\\end{table}",
      "\\end{document}",
    ].join("\n");
    const parsed = latexToDocument(source, DEFAULT_SETTINGS).document;
    const cells = parsed.content[0]?.content?.[0]?.content;
    expect(cells?.[0]?.attrs?.verticalAlign).toBe("center");
    expect(cells?.[1]?.attrs?.verticalAlign).toBe("bottom");
    expect(unrepresentableLatexFeatures(source)).toContain(
      "the hand-written table column specification",
    );
  });

  it("keeps the committed PAR-53 fixture in step with the exporter", () => {
    const root = resolve(process.cwd(), "qa", "fixtures", "PAR-53");
    const saved = JSON.parse(readFileSync(resolve(root, "sentence.json"), "utf8")) as {
      document: SentenceDocument;
      settings: ProjectSettings;
    };
    const tex = readFileSync(resolve(root, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(tex);
    const spec = tabularSpec(tex);
    // Both columns of the fixture are centred, so both carry array's m type.
    expect(spec.match(/m\{/g)).toHaveLength(2);
    expect(tex).toContain("\\usepackage{array}");
    expect(unrepresentableLatexFeatures(tex)).toEqual([]);
    const parsed = latexToDocument(tex, { ...saved.settings, preamble: "" });
    expect(parsed.document).toEqual(saved.document);
    expect(parsed.settings.preamble).toBe("");
    expect(documentToLatex(parsed.document, parsed.settings)).toBe(tex);
  });
});
