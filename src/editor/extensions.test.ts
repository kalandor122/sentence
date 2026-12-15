// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import {
  Bookmark,
  Citation,
  CommentMark,
  CrossReference,
  Footnote,
  HeadingLabel,
  MathBlock,
  MathInline,
  ParagraphStyle,
  ProjectImage,
  ViewModeShortcuts,
} from "./extensions";
import {
  LineAndPageBreaks,
  lineAndPageBreaksAt,
  setLineAndPageBreaks,
} from "./lineAndPageBreaks";

describe("HeadingLabel", () => {
  it("keeps a starred heading unnumbered through the editor", () => {
    const editor = new Editor({
      extensions: [StarterKit, HeadingLabel],
      content: {
        type: "doc",
        content: [
          {
            type: "heading",
            attrs: { level: 1, unnumbered: true },
            content: [{ type: "text", text: "ZXSTAR SECTION" }],
          },
          { type: "paragraph", content: [{ type: "text", text: "ZXSTAR BODY" }] },
        ],
      },
    });
    const heading = editor.getJSON().content?.[0];
    expect(heading?.attrs?.unnumbered).toBe(true);
    const html = editor.getHTML();
    expect(html).toContain("data-unnumbered");

    const reloaded = new Editor({ extensions: [StarterKit, HeadingLabel], content: html });
    expect(reloaded.getJSON().content?.[0]?.attrs?.unnumbered).toBe(true);
    editor.destroy();
    reloaded.destroy();
  });

  it("keeps a heading short title through the editor", () => {
    const editor = new Editor({
      extensions: [StarterKit, HeadingLabel],
      content: {
        type: "doc",
        content: [
          {
            type: "heading",
            attrs: { level: 1, shortTitle: "ZXSHORT" },
            content: [{ type: "text", text: "ZXOPT FULL TITLE" }],
          },
        ],
      },
    });
    expect(editor.getJSON().content?.[0]?.attrs?.shortTitle).toBe("ZXSHORT");
    const html = editor.getHTML();
    expect(html).toContain('data-short-title="ZXSHORT"');

    const reloaded = new Editor({ extensions: [StarterKit, HeadingLabel], content: html });
    expect(reloaded.getJSON().content?.[0]?.attrs?.shortTitle).toBe("ZXSHORT");
    editor.destroy();
    reloaded.destroy();
  });
});

describe("ParagraphStyle", () => {
  it("keeps a caption paragraph through an edit and an HTML reload", () => {
    const editor = new Editor({
      extensions: [StarterKit, ParagraphStyle],
      content: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            attrs: { style: "caption" },
            content: [{ type: "text", text: "ZXCAPTION" }],
          },
        ],
      },
    });
    expect(editor.getJSON().content?.[0]?.attrs?.style).toBe("caption");
    const html = editor.getHTML();
    expect(html).toContain('data-style="caption"');

    const reloaded = new Editor({ extensions: [StarterKit, ParagraphStyle], content: html });
    expect(reloaded.getJSON().content?.[0]?.attrs?.style).toBe("caption");
    editor.destroy();
    reloaded.destroy();
  });
});

describe("LineAndPageBreaks", () => {
  it("keeps both properties through the editor and an HTML reload", () => {
    const editor = new Editor({
      extensions: [StarterKit, LineAndPageBreaks],
      content: {
        type: "doc",
        content: [
          {
            type: "heading",
            attrs: { level: 1, keepWithNext: true, widowOrphanControl: true },
            content: [{ type: "text", text: "ZXKEEP HEADING" }],
          },
          { type: "paragraph", content: [{ type: "text", text: "ZXKEEP BODY" }] },
        ],
      },
    });
    const html = editor.getHTML();
    expect(html).toContain("data-keep-with-next");
    expect(html).toContain("data-widow-orphan-control");

    const reloaded = new Editor({ extensions: [StarterKit, LineAndPageBreaks], content: html });
    const heading = reloaded.getJSON().content?.[0];
    expect(heading?.attrs?.keepWithNext).toBe(true);
    expect(heading?.attrs?.widowOrphanControl).toBe(true);
    expect(reloaded.getJSON().content?.[1]?.attrs?.keepWithNext ?? null).toBeNull();
    editor.destroy();
    reloaded.destroy();
  });

  it("toggles the properties of the paragraph under the caret", () => {
    const editor = new Editor({
      extensions: [StarterKit, LineAndPageBreaks],
      content: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "ZXKEEP PARAGRAPH" }] }],
      },
    });
    editor.commands.setTextSelection(3);
    setLineAndPageBreaks(editor, { keepWithNext: true });
    expect(lineAndPageBreaksAt(editor).keepWithNext).toBe(true);
    expect(editor.getJSON().content?.[0]?.attrs?.keepWithNext).toBe(true);

    setLineAndPageBreaks(editor, { keepWithNext: null });
    expect(lineAndPageBreaksAt(editor).keepWithNext).toBe(false);
    expect(editor.getJSON().content?.[0]?.attrs?.keepWithNext ?? null).toBeNull();
    editor.destroy();
  });
});

describe("Citation", () => {
  it("keeps an optional note through an edit and an HTML reload", () => {
    const editor = new Editor({
      extensions: [StarterKit, Citation],
      content: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "citation", attrs: { key: "sentence2026", note: "p.~5" } },
              { type: "text", text: " cite." },
            ],
          },
        ],
      },
    });
    editor.commands.insertContentAt(editor.state.doc.content.size - 1, "X");
    const citation = editor.state.doc.firstChild?.firstChild;
    expect(citation?.attrs).toMatchObject({ key: "sentence2026", note: "p.~5" });

    const html = editor.getHTML();
    expect(html).toContain('data-note="p.~5"');
    const reloaded = new Editor({ extensions: [StarterKit, Citation], content: html });
    expect(reloaded.state.doc.firstChild?.firstChild?.attrs).toMatchObject({
      key: "sentence2026",
      note: "p.~5",
    });
    editor.destroy();
    reloaded.destroy();
  });
});

describe("ViewModeShortcuts", () => {
  it("leaves the block alone when a view shortcut is pressed", () => {
    const editor = new Editor({
      extensions: [StarterKit, ViewModeShortcuts],
      content: "<p>ZXMODE PARAGRAPH</p>",
    });
    editor.commands.setTextSelection(1);
    for (const digit of ["1", "2", "3"]) {
      const event = new KeyboardEvent("keydown", {
        key: digit,
        code: `Digit${digit}`,
        ctrlKey: true,
        altKey: true,
      });
      const handled = editor.view.someProp("handleKeyDown", (handler) =>
        handler(editor.view, event),
      );
      expect(handled).toBe(true);
      expect(editor.getJSON().content?.[0]?.type).toBe("paragraph");
    }
    editor.destroy();
  });
});

describe("MathInline", () => {
  it("keeps an empty inline formula as math through an HTML reload", () => {
    const editor = new Editor({
      extensions: [StarterKit, MathInline],
      content: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: "Empty " },
              { type: "mathInline", attrs: { latex: "" } },
              { type: "text", text: " math." },
            ],
          },
        ],
      },
    });
    expect(editor.getJSON().content?.[0]?.content?.map((node) => node.type)).toEqual([
      "text",
      "mathInline",
      "text",
    ]);
    expect(editor.getHTML()).toContain("data-math-inline");
    // The source importer stores `\(\)` as this node, so the node has to survive
    // the editor's own HTML round trip instead of becoming literal text.
    const reloaded = new Editor({ extensions: [StarterKit, MathInline], content: editor.getHTML() });
    expect(reloaded.getJSON().content?.[0]?.content?.map((node) => node.type)).toEqual([
      "text",
      "mathInline",
      "text",
    ]);
    const emptied = reloaded.state.doc.firstChild?.child(1);
    expect(emptied?.type.name).toBe("mathInline");
    expect(emptied?.attrs.latex).toBe("");
    editor.destroy();
    reloaded.destroy();
  });
});

describe("MathBlock", () => {
  it("keeps an align environment through the editor", () => {
    const editor = new Editor({
      extensions: [StarterKit, MathBlock],
      content: {
        type: "doc",
        content: [
          {
            type: "mathBlock",
            attrs: { latex: "a &= b \\\\ c &= d", environment: "align" },
          },
        ],
      },
    });
    expect(editor.getJSON().content?.[0]?.attrs?.environment).toBe("align");
    const html = editor.getHTML();
    expect(html).toContain('data-math-environment="align"');

    const reloaded = new Editor({ extensions: [StarterKit, MathBlock], content: html });
    expect(reloaded.getJSON().content?.[0]?.attrs?.environment).toBe("align");
    editor.destroy();
    reloaded.destroy();
  });

  it("keeps an equation label and its \\eqref command through an HTML reload", () => {
    const editor = new Editor({
      extensions: [StarterKit, MathBlock, CrossReference],
      content: {
        type: "doc",
        content: [
          {
            type: "mathBlock",
            attrs: { latex: "E = mc^2", numbered: true, label: "eq:energy" },
          },
          {
            type: "paragraph",
            content: [
              { type: "text", text: "See " },
              { type: "crossReference", attrs: { label: "eq:energy", command: "eqref" } },
            ],
          },
        ],
      },
    });
    const html = editor.getHTML();
    expect(html).toContain('data-label="eq:energy"');
    expect(html).toContain('data-command="eqref"');
    const reloaded = new Editor({ extensions: [StarterKit, MathBlock, CrossReference], content: html });
    expect(reloaded.getJSON().content?.[0]?.attrs).toMatchObject({
      numbered: true,
      label: "eq:energy",
    });
    const paragraph = reloaded.getJSON().content?.[1];
    const reference = Array.isArray(paragraph?.content) ? paragraph.content[1] : undefined;
    expect(reference && "attrs" in reference ? reference.attrs : undefined).toEqual({
      label: "eq:energy",
      command: "eqref",
    });
    editor.destroy();
    reloaded.destroy();
  });
});

describe("CommentMark", () => {
  it("keeps overlapping comment marks on the same text", () => {
    const editor = new Editor({
      extensions: [StarterKit, CommentMark],
      content: "<p>Alpha beta gamma delta</p>",
    });
    editor.commands.setTextSelection({ from: 1, to: 6 });
    editor.commands.addComment("first");
    editor.commands.setTextSelection({ from: 1, to: 12 });
    editor.commands.addComment("second");

    const ids: string[] = [];
    editor.state.doc.descendants((node) => {
      for (const mark of node.marks) {
        if (mark.type.name === "comment") ids.push(mark.attrs.markId as string);
      }
    });
    expect(ids).toEqual(["first", "second", "second"]);

    const html = document.createElement("div");
    html.innerHTML = editor.getHTML();
    const highlights = Array.from(html.querySelectorAll("[data-comment-id]"));
    expect(highlights.some((element) => element.getAttribute("data-comment-id") === "first")).toBe(true);
    expect(highlights.some((element) => element.getAttribute("data-comment-id") === "second")).toBe(true);

    const reloaded = new Editor({ extensions: [StarterKit, CommentMark], content: editor.getJSON() });
    const reloadedIds: string[] = [];
    reloaded.state.doc.descendants((node) => {
      for (const mark of node.marks) {
        if (mark.type.name === "comment") reloadedIds.push(mark.attrs.markId as string);
      }
    });
    expect(reloadedIds).toEqual(["first", "second", "second"]);
    editor.destroy();
    reloaded.destroy();
  });

  it("removes only the requested comment mark and keeps typing undoable", () => {
    const editor = new Editor({
      extensions: [StarterKit, CommentMark],
      content: "<p>A sentence</p>",
    });
    const ids = () => {
      const found: string[] = [];
      editor.state.doc.descendants((node) => {
        for (const mark of node.marks) {
          if (mark.type.name === "comment") found.push(mark.attrs.markId as string);
        }
      });
      return found;
    };

    editor.commands.setTextSelection(editor.state.doc.content.size - 1);
    editor.commands.insertContent(" KEEP-ME");
    editor.commands.setTextSelection({ from: 1, to: 11 });
    editor.commands.addComment("first");
    editor.commands.setTextSelection({ from: 1, to: 11 });
    editor.commands.addComment("second");
    expect(editor.commands.removeComment("first")).toBe(true);
    expect(ids()).toEqual(["second"]);

    // Undo restores the removed mark, then the two comment additions unwind,
    // and the typing before both comments is still reachable.
    editor.commands.undo();
    expect(ids().sort()).toEqual(["first", "second"]);
    editor.commands.undo();
    editor.commands.undo();
    editor.commands.undo();
    expect(editor.getText()).toBe("A sentence");
    editor.destroy();
  });
});

describe("ProjectImage", () => {
  it("keeps an in-line figure's width fraction through an HTML reload", () => {
    const editor = new Editor({
      extensions: [StarterKit, ProjectImage],
      content: {
        type: "doc",
        content: [
          {
            type: "image",
            attrs: {
              src: "assets/plot.png",
              caption: "Plot",
              placement: "inline",
              widthFraction: 0.5,
            },
          },
        ],
      },
    });
    const html = editor.getHTML();
    expect(html).toContain('data-figure-placement="inline"');
    expect(html).toContain('data-figure-width="0.5"');
    // The page draws the picture at the same fraction of the text block.
    expect(html).toContain("width: 50%");

    const reloaded = new Editor({ extensions: [StarterKit, ProjectImage], content: html });
    const image = reloaded.getJSON().content?.[0];
    expect(image?.attrs?.placement).toBe("inline");
    expect(image?.attrs?.widthFraction).toBe(0.5);
    editor.destroy();
    reloaded.destroy();
  });

  it("keeps a crop rectangle through an HTML reload", () => {
    const editor = new Editor({
      extensions: [StarterKit, ProjectImage],
      content: {
        type: "doc",
        content: [
          {
            type: "image",
            attrs: { src: "assets/plot.png", cropLeft: 20, cropTop: 10 },
          },
        ],
      },
    });
    const html = editor.getHTML();
    expect(html).toContain('data-crop-left="20"');
    expect(html).toContain('data-crop-top="10"');
    expect(html).not.toContain("data-crop-right");

    const reloaded = new Editor({ extensions: [StarterKit, ProjectImage], content: html });
    const image = reloaded.getJSON().content?.[0];
    expect(image?.attrs?.cropLeft).toBe(20);
    expect(image?.attrs?.cropTop).toBe(10);
    expect(image?.attrs?.cropRight).toBeNull();
    editor.destroy();
    reloaded.destroy();
  });

  it("keeps a picture's rotation through an HTML reload", () => {
    const editor = new Editor({
      extensions: [StarterKit, ProjectImage],
      content: {
        type: "doc",
        content: [{ type: "image", attrs: { src: "assets/plot.png", rotation: 90 } }],
      },
    });
    const html = editor.getHTML();
    expect(html).toContain('data-figure-rotation="90"');

    const reloaded = new Editor({ extensions: [StarterKit, ProjectImage], content: html });
    const image = reloaded.getJSON().content?.[0];
    expect(image?.attrs?.rotation).toBe(90);
    editor.destroy();
    reloaded.destroy();
  });

  it("keeps a picture's border width and colour token through an HTML reload", () => {
    const editor = new Editor({
      extensions: [StarterKit, ProjectImage],
      content: {
        type: "doc",
        content: [
          {
            type: "image",
            attrs: {
              src: "assets/plot.png",
              borderWidth: 1,
              borderColor: "accent",
            },
          },
        ],
      },
    });
    const html = editor.getHTML();
    expect(html).toContain('data-border-width="1"');
    expect(html).toContain('data-border-color="accent"');
    expect(html).toContain("1pt solid var(--accent)");

    const reloaded = new Editor({ extensions: [StarterKit, ProjectImage], content: html });
    const image = reloaded.getJSON().content?.[0];
    expect(image?.attrs?.borderWidth).toBe(1);
    expect(image?.attrs?.borderColor).toBe("accent");
    editor.destroy();
    reloaded.destroy();
  });
});

describe("Footnote", () => {
  it("keeps a custom mark through the editor and an HTML reload", () => {
    const editor = new Editor({
      extensions: [StarterKit, Footnote],
      content: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: "Custom" },
              { type: "footnote", attrs: { text: "Custom mark note.", mark: "5" } },
            ],
          },
        ],
      },
    });
    const html = editor.getHTML();
    expect(html).toContain('data-mark="5"');
    expect(html).toContain(">5</sup>");

    const reloaded = new Editor({ extensions: [StarterKit, Footnote], content: html });
    const note = reloaded.state.doc.firstChild?.child(1);
    expect(note?.attrs.text).toBe("Custom mark note.");
    expect(note?.attrs.mark).toBe("5");
    editor.destroy();
    reloaded.destroy();
  });
});

describe("Bookmark", () => {
  it("keeps a bookmark anchor and an internal link through an HTML reload", () => {
    const editor = new Editor({
      extensions: [StarterKit, Bookmark],
      content: {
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
              {
                type: "text",
                text: "Jump",
                marks: [{ type: "link", attrs: { href: "#intro" } }],
              },
            ],
          },
        ],
      },
    });
    const html = editor.getHTML();
    expect(html).toContain("data-bookmark");
    expect(html).toContain("bookmark: intro");
    expect(html).toContain('title="Bookmark: intro"');
    expect(html).toContain('href="#intro"');

    const reloaded = new Editor({ extensions: [StarterKit, Bookmark], content: html });
    expect(reloaded.getJSON()).toEqual(editor.getJSON());
    editor.destroy();
    reloaded.destroy();
  });
});
