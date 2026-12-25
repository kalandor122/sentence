import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "./defaults";
import { parseBibliography } from "./bibliography";
import { documentToMarkdown } from "./exporters";
import { documentPlainText, documentToLatex, latexToDocument } from "./latex";
import { rejectRevisions } from "./revisions";
import type { Revision, SentenceDocument } from "./types";

function wrap(content: SentenceDocument["content"]): SentenceDocument {
  return { type: "doc", content };
}

describe("bugfix regressions", () => {
  it("keeps escaped \\url characters stable across repeated round trips", () => {
    const url = "https://example.com/a_b?x=1&y=2#frag";
    const doc = wrap([
      {
        type: "paragraph",
        content: [{ type: "text", text: url, marks: [{ type: "link", attrs: { href: url } }] }],
      },
    ]);
    const firstTex = documentToLatex(doc, DEFAULT_SETTINGS);
    const once = latexToDocument(firstTex, DEFAULT_SETTINGS).document;
    const secondTex = documentToLatex(once, DEFAULT_SETTINGS);
    const twice = latexToDocument(secondTex, DEFAULT_SETTINGS).document;
    expect(secondTex).toBe(firstTex);
    expect(secondTex).not.toContain("@backslashchar");
    const paragraph = twice.content?.find((n) => n.type === "paragraph");
    expect(paragraph?.content?.[0]?.text).toBe(url);
  });

  it("parses BibTeX quotes inside braces and parentheses inside parenthesized entries", () => {
    const bib = `@article{k1,\n  title = {5" flanges and more},\n  year = {2020}\n}\n@article(k2,\n  title = {A study :) of things},\n  year = {2021}\n)`;
    const entries = parseBibliography(bib);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({ key: "k1", title: '5" flanges and more', year: "2020" });
    expect(entries[1]).toMatchObject({ key: "k2", title: "A study :) of things", year: "2021" });
  });

  it("round-trips code blocks inside list items and blockquotes", () => {
    const doc = wrap([
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [{ type: "codeBlock", content: [{ type: "text", text: "x=1\n\ny=2" }] }],
          },
        ],
      },
      {
        type: "blockquote",
        content: [{ type: "codeBlock", content: [{ type: "text", text: "print(1)" }] }],
      },
    ]);
    const tex = documentToLatex(doc, DEFAULT_SETTINGS);
    const imported = latexToDocument(tex, DEFAULT_SETTINGS).document;
    const list = imported.content?.find((n) => n.type === "bulletList");
    const quote = imported.content?.find((n) => n.type === "blockquote");
    const codes = (node: unknown) => JSON.stringify(node ?? null).includes('"codeBlock"');
    expect(list).toBeDefined();
    expect(quote).toBeDefined();
    expect(codes(list)).toBe(true);
    expect(codes(quote)).toBe(true);
    expect(JSON.stringify(imported)).toContain("x=1\\n\\ny=2");
    expect(documentPlainText(imported)).toContain("print(1)");
    expect(documentToLatex(imported, DEFAULT_SETTINGS)).toContain("x=1\n\ny=2");
  });

  it("exports code containing \\end{verbatim} in a compilable guarded environment and re-imports it", () => {
    const code = "before\n\\end{verbatim}\nafter";
    const doc = wrap([{ type: "codeBlock", content: [{ type: "text", text: code }] }]);
    const tex = documentToLatex(doc, DEFAULT_SETTINGS);
    expect(tex).toContain("\\usepackage{fancyvrb}");
    expect(tex).toContain(`\\begin{Verbatim}\n${code}\n\\end{Verbatim}`);
    const imported = latexToDocument(tex, DEFAULT_SETTINGS).document;
    expect(imported.content?.[0]?.type).toBe("codeBlock");
    expect(imported.content?.[0]?.content?.[0]?.text).toBe(code);
  });

  it("restores bold marks when rejecting a tracked deletion of formatted words", () => {
    const before = wrap([
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Normal " },
          { type: "text", text: "important bold words", marks: [{ type: "bold" }] },
          { type: "text", text: " ending" },
        ],
      },
    ]);
    const after = wrap([
      { type: "paragraph", content: [{ type: "text", text: "Normal words ending" }] },
    ]);
    const rev: Revision = {
      id: "r1",
      author: "Ada",
      createdAt: "",
      summary: "Tracked edit",
      before: documentPlainText(before),
      after: documentPlainText(after),
      beforeDocument: before,
      afterDocument: after,
      accepted: false,
    };
    const { document } = rejectRevisions(after, [rev], ["r1"]);
    expect(documentPlainText(document)).toBe(documentPlainText(before));
    const runs = document.content?.[0]?.content ?? [];
    expect(runs.some((r) => r.text?.includes("important bold") && r.marks?.some((m) => m.type === "bold"))).toBe(true);
  });

  it("exports Markdown URLs without HTML entities and keeps backticks in inline code", () => {
    const doc = wrap([
      {
        type: "paragraph",
        content: [
          { type: "text", text: "site", marks: [{ type: "link", attrs: { href: "https://example.com/?a=1&b=2" } }] },
          { type: "text", text: " " },
          { type: "text", text: "let `x` run", marks: [{ type: "code" }] },
        ],
      },
    ]);
    const md = documentToMarkdown(doc, DEFAULT_SETTINGS);
    expect(md).toContain("[site](https://example.com/?a=1&b=2)");
    expect(md).not.toContain("&amp;");
    expect(md).toContain("`` let `x` run ``");
  });
});
