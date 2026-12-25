// @vitest-environment jsdom
import { Editor, type JSONContent } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../lib/defaults";
import { documentToLatex } from "../lib/latex";
import type { SentenceDocument } from "../lib/types";
import { AutoLink } from "./autolink";

function makeEditor() {
  return new Editor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: {
          openOnClick: false,
          autolink: true,
          defaultProtocol: "https",
        },
      }),
      AutoLink,
    ],
    content: { type: "doc", content: [{ type: "paragraph" }] },
  });
}

function typeText(editor: Editor, text: string) {
  editor.commands.setTextSelection(1);
  for (const character of text) {
    editor.view.dispatch(editor.state.tr.insertText(character));
  }
}

function paragraphContent(editor: Editor): JSONContent[] {
  const doc = editor.getJSON() as JSONContent;
  return doc.content?.[0]?.content ?? [];
}

function linkedText(editor: Editor): string[] {
  return paragraphContent(editor).flatMap((node) =>
    node.marks?.some((mark) => mark.type === "link") && node.text ? [node.text] : [],
  );
}

function linkHrefs(editor: Editor): string[] {
  return paragraphContent(editor).flatMap((node) =>
    (node.marks ?? []).flatMap((mark) =>
      mark.type === "link" && typeof mark.attrs?.href === "string" ? [mark.attrs.href] : [],
    ),
  );
}

describe("AutoLink", () => {
  it("links a URL followed by a sentence-ending period", () => {
    const editor = makeEditor();
    typeText(editor, "Visit https://example.org/end. Next");

    expect(linkedText(editor)).toEqual(["https://example.org/end"]);
    expect(linkHrefs(editor)).toEqual(["https://example.org/end"]);
    expect(editor.getText()).toBe("Visit https://example.org/end. Next");
    const anchor = editor.view.dom.querySelector("a");
    expect(anchor?.getAttribute("href")).toBe("https://example.org/end");
    expect(anchor?.textContent).toBe("https://example.org/end");
    const latex = documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS);
    expect(latex).toContain("\\url{https://example.org/end}");
    expect(latex).toContain("\\url{https://example.org/end}. Next");
    editor.destroy();
  });

  it("keeps linking a URL followed directly by a space", () => {
    const editor = makeEditor();
    typeText(editor, "Visit https://example.org/path and more");

    expect(linkedText(editor)).toEqual(["https://example.org/path"]);
    expect(linkHrefs(editor)).toEqual(["https://example.org/path"]);
    editor.destroy();
  });

  it("leaves trailing punctuation and closing brackets outside the link", () => {
    const editor = makeEditor();
    typeText(editor, "See (https://example.org/end), then email ada@example.org. ");

    expect(linkedText(editor)).toEqual(["https://example.org/end", "ada@example.org"]);
    expect(linkHrefs(editor)).toEqual([
      "https://example.org/end",
      "mailto:ada@example.org",
    ]);
    editor.destroy();
  });

  it("does not link inside a word that merely ends in a link-like string", () => {
    const editor = makeEditor();
    typeText(editor, "xhttps://example.org/end. ");

    expect(linkedText(editor)).toEqual([]);
    editor.destroy();
  });
});
