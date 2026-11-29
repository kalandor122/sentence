// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import { TableKit } from "@tiptap/extension-table";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { DEMO_DOCUMENT } from "../lib/defaults";
import { documentPlainText } from "../lib/latex";
import { revisionCardPreviews, revisionPreviewText, revisionText, trackedShape } from "../lib/revisions";
import type { Revision, SentenceDocument } from "../lib/types";
import { Citation, CommentMark, MathBlock, MathInline } from "./extensions";
import { RevisionMarks, setRevisionMarks } from "./revisions";
import { CaptionTable } from "./table";

function twoParagraphs(first: string, second: string): SentenceDocument {
  return {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: first }] },
      { type: "paragraph", content: [{ type: "text", text: second }] },
    ],
  };
}

function tableDocument(rows: number): SentenceDocument {
  return {
    type: "doc",
    content: [
      {
        type: "table",
        content: [
          {
            type: "tableRow",
            content: [
              { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "a" }] }] },
              { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "b" }] }] },
            ],
          },
          ...Array.from({ length: rows - 1 }, () => ({
            type: "tableRow",
            content: [
              { type: "tableCell", content: [{ type: "paragraph" }] },
              { type: "tableCell", content: [{ type: "paragraph" }] },
            ],
          })),
        ],
      },
    ],
  };
}

function revision(before: SentenceDocument, after: SentenceDocument): Revision {
  return {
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
}

function paragraphs(editor: Editor): HTMLElement[] {
  return Array.from(editor.view.dom.querySelectorAll("p"));
}

describe("tracked change decorations", () => {
  it("draws a deletion in the edited paragraph when an identical line appears earlier", () => {
    const before = twoParagraphs("Same line", "Same line");
    const after = twoParagraphs("Same line", "Same ");
    const editor = new Editor({ extensions: [StarterKit, RevisionMarks], content: after });
    setRevisionMarks(editor, [revision(before, after)]);

    const [first, second] = paragraphs(editor);
    expect(first.querySelector(".sentence-revision-deletion")).toBeNull();
    expect(second.querySelector(".sentence-revision-deletion")?.textContent).toBe("line");
    editor.destroy();
  });

  it("draws a deletion between the repeated context that surrounds it", () => {
    const before: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "tail X tail" }] }],
    };
    const after: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "tail tail" }] }],
    };
    const editor = new Editor({ extensions: [StarterKit, RevisionMarks], content: after });
    setRevisionMarks(editor, [revision(before, after)]);

    const [paragraph] = paragraphs(editor);
    const deletion = paragraph.querySelector(".sentence-revision-deletion");
    expect(paragraph.textContent).toBe("tail X tail");
    expect(deletion?.previousSibling?.textContent).toBe("tail ");
    editor.destroy();
  });

  it("draws an insertion in the edited paragraph when an identical line appears earlier", () => {
    const before = twoParagraphs("Same row", "Same line");
    const after = twoParagraphs("Same row", "Same row");
    const editor = new Editor({ extensions: [StarterKit, RevisionMarks], content: after });
    setRevisionMarks(editor, [revision(before, after)]);

    const [first, second] = paragraphs(editor);
    expect(first.querySelector(".sentence-revision-insertion")).toBeNull();
    expect(second.querySelector(".sentence-revision-insertion")?.textContent).toBe("row");
    editor.destroy();
  });

  it("draws a deletion in a paragraph whose entire text was removed", () => {
    const before = twoParagraphs("Keep this", "Gone entirely");
    const after: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Keep this" }] },
        { type: "paragraph" },
      ],
    };
    const editor = new Editor({ extensions: [StarterKit, RevisionMarks], content: after });
    setRevisionMarks(editor, [revision(before, after)]);

    const [, second] = paragraphs(editor);
    expect(second.querySelector(".sentence-revision-deletion")?.textContent).toBe("Gone entirely");
    editor.destroy();
  });

  it("keeps the deletion visible when the emptied paragraph stores empty content", () => {
    const before = twoParagraphs("Keep this", "Gone entirely");
    const after: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Keep this" }] },
        { type: "paragraph", content: [] },
      ],
    };
    const editor = new Editor({ extensions: [StarterKit, RevisionMarks], content: after });
    setRevisionMarks(editor, [revision(before, after)]);

    const [, second] = paragraphs(editor);
    expect(second.querySelector(".sentence-revision-deletion")?.textContent).toBe("Gone entirely");
    editor.destroy();
  });

  it("marks a removed citation with its key", () => {
    const before: SentenceDocument = {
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
    const after: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "See " }] }],
    };
    const editor = new Editor({ extensions: [StarterKit, Citation, RevisionMarks], content: after });
    setRevisionMarks(editor, [revision(before, after)]);

    const [paragraph] = paragraphs(editor);
    expect(paragraph.querySelector(".sentence-revision-deletion")?.textContent).toBe("[sentence2026]");
    editor.destroy();
  });

  it("marks a removed equation that was the only content of its paragraph", () => {
    const before: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Keep" }] },
        { type: "paragraph", content: [{ type: "mathInline", attrs: { latex: "x^2" } }] },
      ],
    };
    const after: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Keep" }] },
        { type: "paragraph" },
      ],
    };
    const editor = new Editor({ extensions: [StarterKit, MathInline, RevisionMarks], content: after });
    setRevisionMarks(editor, [revision(before, after)]);

    const [, second] = paragraphs(editor);
    expect(second.querySelector(".sentence-revision-deletion")?.textContent).toBe("x^2");
    editor.destroy();
  });

  it("marks an inserted citation as an insertion", () => {
    const before = twoParagraphs("Keep this", "See");
    const after: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Keep this" }] },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "See" },
            { type: "citation", attrs: { key: "sentence2026" } },
          ],
        },
      ],
    };
    const editor = new Editor({ extensions: [StarterKit, Citation, RevisionMarks], content: after });
    setRevisionMarks(editor, [revision(before, after)]);

    const [, second] = paragraphs(editor);
    const mark = second.querySelector(".sentence-revision-insertion");
    expect(mark?.textContent).toBe("[sentence2026]");
    expect(mark?.getAttribute("title")).toBe("Inserted by Ada: [sentence2026]");
    expect(mark?.getAttribute("aria-label")).toBe("Inserted by Ada: [sentence2026]");
    editor.destroy();
  });

  it("marks an inserted equation as an insertion", () => {
    const before = twoParagraphs("Keep this", "See");
    const after: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Keep this" }] },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "See" },
            { type: "mathInline", attrs: { latex: "x^2" } },
          ],
        },
      ],
    };
    const editor = new Editor({ extensions: [StarterKit, MathInline, RevisionMarks], content: after });
    setRevisionMarks(editor, [revision(before, after)]);

    const [, second] = paragraphs(editor);
    expect(second.querySelectorAll(".sentence-revision-insertion")).toHaveLength(1);
    editor.destroy();
  });

  it("marks a citation and an equation appended to a paragraph in separate revisions", () => {
    const before: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "The model is compact: meaning = structure + language." }] }],
    };
    const withCitation: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [...(before.content?.[0]?.content ?? []), { type: "citation", attrs: { key: "sentence2026" } }],
        },
      ],
    };
    const withEquation: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [...(withCitation.content?.[0]?.content ?? []), { type: "mathInline", attrs: { latex: "x^2" } }],
        },
      ],
    };
    const editor = new Editor({ extensions: [StarterKit, Citation, MathInline, RevisionMarks], content: withEquation });
    setRevisionMarks(editor, [
      { ...revision(before, withCitation), id: "r1" },
      { ...revision(withCitation, withEquation), id: "r2" },
    ]);

    const citation = editor.view.dom.querySelector('.citation[data-revision-id="r1"]');
    const equation = editor.view.dom.querySelector('[data-revision-id="r2"]');
    expect(citation?.textContent).toBe("[sentence2026]");
    expect(equation?.classList.contains("sentence-revision-insertion")).toBe(true);
    expect(editor.view.dom.querySelectorAll(".sentence-revision-insertion")).toHaveLength(2);
    editor.destroy();
  });

  it("keeps an inserted citation's mark after a later revision corrects its key", () => {
    // Inserting a citation and then fixing its key are two tracked revisions.
    // The second changes the atom's attributes, so the first revision's
    // recorded values no longer match the live node; its insertion mark must
    // stay, or the document gives no sign of where the citation was added.
    const before: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "See " }] }],
    };
    const withCitation: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [...(before.content?.[0]?.content ?? []), { type: "citation", attrs: { key: "sentence2026" } }],
        },
      ],
    };
    const withCorrectedKey: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [...(before.content?.[0]?.content ?? []), { type: "citation", attrs: { key: "corrected" } }],
        },
      ],
    };
    const editor = new Editor({ extensions: [StarterKit, Citation, RevisionMarks], content: withCorrectedKey });
    setRevisionMarks(editor, [
      { ...revision(before, withCitation), id: "r1" },
      { ...revision(withCitation, withCorrectedKey), id: "r2" },
    ]);

    const citation = editor.view.dom.querySelector('.citation[data-revision-id="r1"]');
    expect(citation?.classList.contains("sentence-revision-insertion")).toBe(true);
    editor.destroy();
  });

  it("keeps an inserted equation's mark after a later revision edits its source", () => {
    const before: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "See " }] }],
    };
    const withEquation: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [...(before.content?.[0]?.content ?? []), { type: "mathInline", attrs: { latex: "x^2" } }],
        },
      ],
    };
    const withEditedEquation: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [...(before.content?.[0]?.content ?? []), { type: "mathInline", attrs: { latex: "y^2" } }],
        },
      ],
    };
    const editor = new Editor({ extensions: [StarterKit, MathInline, RevisionMarks], content: withEditedEquation });
    setRevisionMarks(editor, [
      { ...revision(before, withEquation), id: "r1" },
      { ...revision(withEquation, withEditedEquation), id: "r2" },
    ]);

    const equation = editor.view.dom.querySelector('[data-revision-id="r1"]');
    expect(equation?.classList.contains("sentence-revision-insertion")).toBe(true);
    expect(equation?.getAttribute("title")).toBe("Inserted by Ada: y^2");
    editor.destroy();
  });

  it("keeps an inserted citation's mark when a later revision corrects it and adds a block above", () => {
    // Correcting the key hides the recorded attributes, and adding a paragraph
    // above moves the recorded block, so neither the values nor the path name
    // the citation any more. Its surroundings still do: the correction changed
    // the atom, not the sentence around it.
    const before: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "See" }] }],
    };
    const withCitation: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [...(before.content?.[0]?.content ?? []), { type: "citation", attrs: { key: "old" } }],
        },
      ],
    };
    const shiftedAndCorrected: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "New intro" }] },
        {
          type: "paragraph",
          content: [{ type: "text", text: "See" }, { type: "citation", attrs: { key: "new" } }],
        },
      ],
    };
    const editor = new Editor({ extensions: [StarterKit, Citation, RevisionMarks], content: shiftedAndCorrected });
    setRevisionMarks(editor, [revision(before, withCitation)]);

    const citation = editor.view.dom.querySelector(".citation");
    expect(citation?.classList.contains("sentence-revision-insertion")).toBe(true);
    expect(citation?.getAttribute("data-revision-id")).toBe("r1");
    editor.destroy();
  });

  it("marks the corrected copy when another atom of the same type is elsewhere", () => {
    // Two citations exist, so the type alone cannot identify the inserted one.
    // The paragraph around it can: only the corrected copy sits in "Body", the
    // other one was already in "Earlier".
    const before: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Earlier" }, { type: "citation", attrs: { key: "kept" } }] },
        { type: "paragraph", content: [{ type: "text", text: "Body" }] },
      ],
    };
    const withCitation: SentenceDocument = {
      type: "doc",
      content: [
        before.content?.[0] ?? { type: "paragraph" },
        {
          type: "paragraph",
          content: [{ type: "text", text: "Body" }, { type: "citation", attrs: { key: "old" } }],
        },
      ],
    };
    const shiftedAndCorrected: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "New intro" }] },
        { type: "paragraph", content: [{ type: "text", text: "Earlier" }, { type: "citation", attrs: { key: "kept" } }] },
        {
          type: "paragraph",
          content: [{ type: "text", text: "Body" }, { type: "citation", attrs: { key: "new" } }],
        },
      ],
    };
    const editor = new Editor({ extensions: [StarterKit, Citation, RevisionMarks], content: shiftedAndCorrected });
    setRevisionMarks(editor, [revision(before, withCitation)]);

    const citations = Array.from(editor.view.dom.querySelectorAll(".citation"));
    expect(citations.map((node) => node.classList.contains("sentence-revision-insertion"))).toEqual([false, true]);
    expect(citations[1].getAttribute("title")).toBe("Inserted by Ada: [new]");
    editor.destroy();
  });

  it("keeps each inserted citation's mark when a later revision inserts one before it", () => {
    // The second revision shifts the first citation's merged path onto the new
    // citation. Marking whatever atom the stored path now names would put the
    // earlier revision's mark on the wrong citation and leave the one it added
    // unmarked, so the recorded attributes have to be located first.
    const before: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "See " }] }],
    };
    const withFirst: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "See " },
            { type: "citation", attrs: { key: "first" } },
          ],
        },
      ],
    };
    const withBoth: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "See " },
            { type: "citation", attrs: { key: "second" } },
            { type: "citation", attrs: { key: "first" } },
          ],
        },
      ],
    };
    const editor = new Editor({ extensions: [StarterKit, Citation, RevisionMarks], content: withBoth });
    setRevisionMarks(editor, [
      { ...revision(before, withFirst), id: "r1" },
      { ...revision(withFirst, withBoth), id: "r2" },
    ]);

    const first = editor.view.dom.querySelector('.citation[data-revision-id="r1"]');
    const second = editor.view.dom.querySelector('.citation[data-revision-id="r2"]');
    expect(first?.getAttribute("data-key")).toBe("first");
    expect(second?.getAttribute("data-key")).toBe("second");
    editor.destroy();
  });

  it("keeps each identical citation's mark on the copy its revision inserted", () => {
    // A later revision inserts a citation with the same key before the earlier
    // one. Both revisions then record a citation at shifted paths, and the
    // diff cannot tell the identical copies apart, so the document has to use
    // the surrounding text and give each revision its own occurrence.
    const before: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "See " }] }],
    };
    const withFirst: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "See " },
            { type: "citation", attrs: { key: "same" } },
          ],
        },
      ],
    };
    const withBoth: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "New " },
            { type: "citation", attrs: { key: "same" } },
            { type: "text", text: "See " },
            { type: "citation", attrs: { key: "same" } },
          ],
        },
      ],
    };
    const editor = new Editor({ extensions: [StarterKit, Citation, RevisionMarks], content: withBoth });
    const first = { ...revision(before, withFirst), id: "r1", createdAt: "2026-01-01T00:00:00Z" };
    const second = { ...revision(withFirst, withBoth), id: "r2", createdAt: "2026-01-01T00:01:00Z" };
    setRevisionMarks(editor, [second, first]);

    const citations = Array.from(editor.view.dom.querySelectorAll(".citation"));
    expect(citations.map((node) => node.getAttribute("data-revision-id"))).toEqual(["r2", "r1"]);
    editor.destroy();
  });

  it("marks an equation inserted inside a new paragraph as an insertion", () => {
    const before: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Keep this" }] }],
    };
    const after: SentenceDocument = {
      type: "doc",
      content: [
        ...(before.content ?? []),
        { type: "paragraph", content: [{ type: "mathInline", attrs: { latex: "z^3" } }] },
      ],
    };
    const editor = new Editor({ extensions: [StarterKit, MathInline, RevisionMarks], content: after });
    setRevisionMarks(editor, [revision(before, after)]);

    const [, second] = paragraphs(editor);
    const marks = second.querySelectorAll(".sentence-revision-insertion");
    expect(marks).toHaveLength(1);
    expect(marks[0].getAttribute("data-revision-id")).toBe("r1");
    editor.destroy();
  });

  it("marks a citation typed together with a new paragraph as an insertion", () => {
    const before: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Keep this" }] }],
    };
    const after: SentenceDocument = {
      type: "doc",
      content: [
        ...(before.content ?? []),
        {
          type: "paragraph",
          content: [
            { type: "text", text: "See " },
            { type: "citation", attrs: { key: "sentence2026" } },
          ],
        },
      ],
    };
    const editor = new Editor({ extensions: [StarterKit, Citation, RevisionMarks], content: after });
    setRevisionMarks(editor, [revision(before, after)]);

    const [, second] = paragraphs(editor);
    const marks = second.querySelectorAll(".sentence-revision-insertion");
    expect(marks).toHaveLength(1);
    expect(marks[0].textContent).toBe("[sentence2026]");
    editor.destroy();
  });

  it("marks an inserted citation and equation inside nested blocks", () => {
    const before: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "blockquote",
          content: [{ type: "paragraph", content: [{ type: "text", text: "Quoted" }] }],
        },
        {
          type: "bulletList",
          content: [
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Item" }] }] },
          ],
        },
      ],
    };
    const after: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "blockquote",
          content: [
            {
              type: "paragraph",
              content: [
                { type: "text", text: "Quoted" },
                { type: "citation", attrs: { key: "sentence2026" } },
              ],
            },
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
                    { type: "mathInline", attrs: { latex: "x^2" } },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const editor = new Editor({ extensions: [StarterKit, Citation, MathInline, RevisionMarks], content: after });
    setRevisionMarks(editor, [revision(before, after)]);

    const marks = Array.from(editor.view.dom.querySelectorAll<HTMLElement>(".sentence-revision-insertion"));
    expect(marks.map((mark) => mark.getAttribute("title"))).toEqual([
      "Inserted by Ada: [sentence2026]",
      "Inserted by Ada: x^2",
    ]);
    const preview = revisionPreviewText(revision(before, after));
    expect(preview.before).not.toBe(preview.after);
    expect(preview.after).toContain("[sentence2026]");
    expect(preview.after).toContain("x^2");
    editor.destroy();
  });

  it("marks the second of two identical citations when text in the paragraph is split", () => {
    const mark = { type: "comment", attrs: { markId: "c1" } };
    const before: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "See " },
            { type: "text", text: "the", marks: [mark] },
            { type: "text", text: " note " },
            { type: "citation", attrs: { key: "sentence2026" } },
          ],
        },
      ],
    };
    const after: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            ...(before.content?.[0]?.content ?? []),
            { type: "citation", attrs: { key: "sentence2026" } },
          ],
        },
      ],
    };
    const editor = new Editor({ extensions: [StarterKit, CommentMark, Citation, RevisionMarks], content: after });
    setRevisionMarks(editor, [revision(before, after)]);

    const citations = Array.from(editor.view.dom.querySelectorAll(".citation"));
    expect(citations).toHaveLength(2);
    expect(citations.map((node) => node.classList.contains("sentence-revision-insertion"))).toEqual([false, true]);
    editor.destroy();
  });

  it("marks an appended citation when a comment split the text before an identical one", () => {
    const mark = { type: "comment", attrs: { markId: "c1" } };
    const before: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "See" },
            { type: "text", text: " also", marks: [mark] },
            { type: "citation", attrs: { key: "sentence2026" } },
          ],
        },
      ],
    };
    const after: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [...(before.content?.[0]?.content ?? []), { type: "citation", attrs: { key: "sentence2026" } }],
        },
      ],
    };
    const editor = new Editor({ extensions: [StarterKit, CommentMark, Citation, RevisionMarks], content: after });
    setRevisionMarks(editor, [revision(before, after)]);

    const citations = Array.from(editor.view.dom.querySelectorAll(".citation"));
    expect(citations).toHaveLength(2);
    expect(citations.map((node) => node.classList.contains("sentence-revision-insertion"))).toEqual([false, true]);
    editor.destroy();
  });

  it("marks only the new identical citation when the old one sits outside the card window", () => {
    const citation = { type: "citation", attrs: { key: "sentence2026" } };
    const before: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "B" },
            citation,
            { type: "text", text: "A".repeat(400) },
          ],
        },
      ],
    };
    const after: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "C" },
            citation,
            { type: "text", text: "A".repeat(180) },
            citation,
            { type: "text", text: "A".repeat(220) },
            { type: "text", text: "D" },
          ],
        },
      ],
    };
    const editor = new Editor({ extensions: [StarterKit, Citation, RevisionMarks], content: after });
    setRevisionMarks(editor, [revision(before, after)]);

    const marks = Array.from(editor.view.dom.querySelectorAll<HTMLElement>(".citation"));
    expect(marks.map((mark) => mark.classList.contains("sentence-revision-insertion"))).toEqual([false, true]);
    expect(marks[1].getAttribute("title")).toBe("Inserted by Ada: [sentence2026]");
    editor.destroy();
  });

  it("marks a citation inserted into an empty paragraph stored without content", () => {
    const before: SentenceDocument = { type: "doc", content: [{ type: "paragraph" }] };
    const after: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "citation", attrs: { key: "sentence2026" } }] }],
    };
    const editor = new Editor({ extensions: [StarterKit, Citation, RevisionMarks], content: after });
    setRevisionMarks(editor, [revision(before, after)]);

    const citation = editor.view.dom.querySelector(".citation");
    expect(citation?.classList.contains("sentence-revision-insertion")).toBe(true);
    editor.destroy();
  });

  it("marks an equation inserted into an empty paragraph stored without content", () => {
    const before: SentenceDocument = { type: "doc", content: [{ type: "paragraph" }] };
    const after: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "mathInline", attrs: { latex: "x^2" } }] }],
    };
    const editor = new Editor({ extensions: [StarterKit, MathInline, RevisionMarks], content: after });
    setRevisionMarks(editor, [revision(before, after)]);

    expect(editor.view.dom.querySelectorAll(".sentence-revision-insertion")).toHaveLength(1);
    editor.destroy();
  });

  it("marks an equation inserted as a new block as an insertion", () => {
    const before: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Keep this" }] }],
    };
    const after: SentenceDocument = {
      type: "doc",
      content: [...(before.content ?? []), { type: "mathBlock", attrs: { latex: "z^3" } }],
    };
    const editor = new Editor({ extensions: [StarterKit, MathBlock, RevisionMarks], content: after });
    setRevisionMarks(editor, [revision(before, after)]);

    const pending = editor.view.dom.querySelector(".sentence-revision-insertion");
    expect(pending?.getAttribute("data-revision-id")).toBe("r1");
    expect(pending?.getAttribute("title")).toBe("Inserted by Ada: z^3");
    expect(pending?.getAttribute("aria-label")).toBe("Inserted by Ada: z^3");
    editor.destroy();
  });

  it("marks a citation and an equation appended after a formatted run", () => {
    const before: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "The central model: " },
            { type: "text", text: "meaning = structure + language", marks: [{ type: "code" }] },
          ],
        },
      ],
    };
    const withCitation: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            ...(before.content?.[0]?.content ?? []),
            { type: "citation", attrs: { key: "sentence2026" } },
          ],
        },
      ],
    };
    const withEquation: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            ...(withCitation.content?.[0]?.content ?? []),
            { type: "mathInline", attrs: { latex: "x^2" } },
          ],
        },
      ],
    };
    const editor = new Editor({
      extensions: [StarterKit, Citation, MathInline, RevisionMarks],
      content: withEquation,
    });
    setRevisionMarks(editor, [
      { ...revision(before, withCitation), id: "r1" },
      { ...revision(withCitation, withEquation), id: "r2" },
    ]);

    const marks = Array.from(editor.view.dom.querySelectorAll(".sentence-revision-insertion"));
    expect(marks.map((mark) => mark.getAttribute("data-revision-id"))).toEqual(["r1", "r2"]);
    expect(marks.map((mark) => mark.getAttribute("title"))).toEqual([
      "Inserted by Ada: [sentence2026]",
      "Inserted by Ada: x^2",
    ]);
    editor.destroy();
  });

  it("marks and previews a citation and an equation inserted at the end of a paragraph", () => {
    const before: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "The central model can be expressed compactly: " },
            { type: "text", marks: [{ type: "code" }], text: "meaning = structure + language" },
            { type: "text", text: "." },
          ],
        },
      ],
    };
    const editor = new Editor({ extensions: [StarterKit, Citation, MathInline, RevisionMarks], content: before });
    // The real command path: the dialog inserts the atom into the document, the
    // app snapshots the result, and History renders from those snapshots.
    editor.chain().insertContentAt(editor.state.doc.content.size - 1, { type: "citation", attrs: { key: "sentence2026" } }).run();
    const withCitation = editor.getJSON() as unknown as SentenceDocument;
    expect(withCitation).not.toEqual(before);
    const withCitationRevision = revision(before, withCitation);
    withCitationRevision.before = revisionText(before);
    withCitationRevision.after = revisionText(withCitation);

    editor.chain().insertContentAt(editor.state.doc.content.size - 1, { type: "mathInline", attrs: { latex: "x^2" } }).run();
    const withEquation = editor.getJSON() as unknown as SentenceDocument;
    const withEquationRevision = revision(withCitation, withEquation);
    withEquationRevision.before = revisionText(withCitation);
    withEquationRevision.after = revisionText(withEquation);

    expect(withCitationRevision.before).not.toBe(withCitationRevision.after);
    expect(withCitationRevision.after).toContain("[sentence2026]");
    expect(withEquationRevision.before).not.toBe(withEquationRevision.after);
    expect(withEquationRevision.after).toContain("x^2");
    // The History card is built from the same snapshots, so it must name each
    // atom instead of showing identical before/after text.
    const citationPreview = revisionPreviewText(withCitationRevision);
    expect(citationPreview.before).not.toBe(citationPreview.after);
    expect(citationPreview.after).toContain("[sentence2026]");
    const equationPreview = revisionPreviewText(withEquationRevision);
    expect(equationPreview.before).not.toBe(equationPreview.after);
    expect(equationPreview.after).toContain("[sentence2026] x^2");
    // History renders the windowed card, so assert the text a reviewer actually
    // sees, not just the full snapshots behind it.
    const citationCard = revisionCardPreviews(withCitationRevision);
    expect(citationCard.before).not.toBe(citationCard.after);
    expect(citationCard.after).toContain("[sentence2026]");
    const equationCard = revisionCardPreviews(withEquationRevision);
    expect(equationCard.before).not.toBe(equationCard.after);
    expect(equationCard.after).toContain("[sentence2026] x^2");

    setRevisionMarks(editor, [
      { ...withCitationRevision, id: "r1" },
      { ...withEquationRevision, id: "r2" },
    ]);
    const marks = Array.from(editor.view.dom.querySelectorAll<HTMLElement>(".sentence-revision-insertion"));
    expect(marks.map((mark) => mark.getAttribute("data-revision-id"))).toEqual(["r1", "r2"]);
    expect(marks.map((mark) => mark.getAttribute("title"))).toEqual([
      "Inserted by Ada: [sentence2026]",
      "Inserted by Ada: x^2",
    ]);
    editor.destroy();
  });

  it("names and marks a citation and an equation inserted into a new document", () => {
    // The QA repro starts from a new, empty document: the only paragraph has no
    // content, so both atoms are the first thing added to it.
    const before: SentenceDocument = { type: "doc", content: [{ type: "paragraph" }] };
    const editor = new Editor({
      extensions: [StarterKit, Citation, MathInline, RevisionMarks],
      content: before,
    });
    editor.chain().insertContentAt(editor.state.doc.content.size - 1, { type: "citation", attrs: { key: "sentence2026" } }).run();
    const withCitation = editor.getJSON() as unknown as SentenceDocument;
    const citationRevision = { ...revision(before, withCitation), id: "r1" };
    citationRevision.before = revisionText(before);
    citationRevision.after = revisionText(withCitation);

    editor.chain().insertContentAt(editor.state.doc.content.size - 1, { type: "mathInline", attrs: { latex: "x^2" } }).run();
    const withEquation = editor.getJSON() as unknown as SentenceDocument;
    const equationRevision = { ...revision(withCitation, withEquation), id: "r2" };
    equationRevision.before = revisionText(withCitation);
    equationRevision.after = revisionText(withEquation);

    const citationCard = revisionCardPreviews(citationRevision);
    expect(citationCard.before).not.toBe(citationCard.after);
    expect(citationCard.after).toBe("[sentence2026]");
    const equationCard = revisionCardPreviews(equationRevision);
    expect(equationCard.before).not.toBe(equationCard.after);
    expect(equationCard.after).toBe("[sentence2026] x^2");

    setRevisionMarks(editor, [citationRevision, equationRevision]);
    const marks = Array.from(editor.view.dom.querySelectorAll<HTMLElement>(".sentence-revision-insertion"));
    expect(marks.map((mark) => mark.getAttribute("title"))).toEqual([
      "Inserted by Ada: [sentence2026]",
      "Inserted by Ada: x^2",
    ]);
    editor.destroy();
  });

  it("names and marks a citation and an equation appended to the demo document", () => {
    // The History card renders a window around the change, so a short paragraph
    // hides whether a long document's preview still carries the atom. Use the
    // demo document the app opens with and append each atom at the caret.
    const before = DEMO_DOCUMENT;
    const editor = new Editor({
      extensions: [StarterKit, CommentMark, Citation, MathInline, RevisionMarks],
      content: before,
    });
    const appended = (type: string, attrs: Record<string, string>): SentenceDocument => {
      editor.chain().insertContentAt(editor.state.doc.content.size - 1, { type, attrs }).run();
      return editor.getJSON() as unknown as SentenceDocument;
    };
    const withCitation = appended("citation", { key: "sentence2026" });
    const withEquation = appended("mathInline", { latex: "x^2" });
    const citationRevision = {
      ...revision(before, withCitation),
      id: "r1",
      before: revisionText(before),
      after: revisionText(withCitation),
    };
    const equationRevision = {
      ...revision(withCitation, withEquation),
      id: "r2",
      before: revisionText(withCitation),
      after: revisionText(withEquation),
    };

    const citationCard = revisionCardPreviews(citationRevision);
    expect(citationCard.before).not.toBe(citationCard.after);
    expect(citationCard.after).toContain("[sentence2026]");
    const equationCard = revisionCardPreviews(equationRevision);
    expect(equationCard.before).not.toBe(equationCard.after);
    expect(equationCard.after).toContain("x^2");
    // Pin the card text a reviewer actually sees: the window opens on a word
    // boundary (not the reported "mpactly: ..." fragment) and each side names
    // the atom the revision added.
    expect(citationCard).toEqual({
      before: "compactly: meaning = structure + language.",
      after: "compactly: meaning = structure + language. [sentence2026]",
    });
    expect(equationCard).toEqual({
      before: "meaning = structure + language. [sentence2026]",
      after: "meaning = structure + language. [sentence2026] x^2",
    });

    setRevisionMarks(editor, [citationRevision, equationRevision]);
    const marks = Array.from(editor.view.dom.querySelectorAll<HTMLElement>(".sentence-revision-insertion"));
    expect(marks.map((mark) => mark.getAttribute("data-revision-id"))).toEqual(["r1", "r2"]);
    expect(marks.map((mark) => mark.getAttribute("title"))).toEqual([
      "Inserted by Ada: [sentence2026]",
      "Inserted by Ada: x^2",
    ]);
    editor.destroy();
  });

  it("names and marks a display equation appended to the demo document", () => {
    // The reported flow appends an equation after the last paragraph. A display
    // equation is a block of its own, so the diff reports it as a new node
    // rather than as inline content: the card still has to name it and the node
    // still has to carry its insertion mark.
    const before = DEMO_DOCUMENT;
    const editor = new Editor({
      extensions: [StarterKit, CommentMark, MathBlock, RevisionMarks],
      content: before,
    });
    editor.chain().insertContentAt(editor.state.doc.content.size - 1, { type: "mathBlock", attrs: { latex: "x^2" } }).run();
    const after = editor.getJSON() as unknown as SentenceDocument;
    const tracked = {
      ...revision(before, after),
      id: "r1",
      before: revisionText(before),
      after: revisionText(after),
    };

    const card = revisionCardPreviews(tracked);
    expect(card.before).not.toBe(card.after);
    expect(card.after).toContain("x^2");

    setRevisionMarks(editor, [tracked]);
    const mark = editor.view.dom.querySelector('[data-revision-id="r1"]');
    expect(mark?.classList.contains("sentence-revision-insertion")).toBe(true);
    expect(mark?.getAttribute("title")).toBe("Inserted by Ada: x^2");
    editor.destroy();
  });

  it("names and marks atoms inserted through the editor's inline-atom helper", () => {
    // References > Insert citation and Insert > Inline equation both place the
    // atom after the caret and leave the selection past it. With the caret at
    // the end of the demo's last paragraph, each atom still needs its own card
    // preview and its own insertion mark.
    const before = DEMO_DOCUMENT;
    const editor = new Editor({
      extensions: [StarterKit, CommentMark, Citation, MathInline, RevisionMarks],
      content: before,
    });
    const insertAtom = (type: "citation" | "mathInline", attrs: Record<string, string>) => {
      const { selection } = editor.state;
      const position = selection.empty ? selection.from : selection.to;
      editor.chain().insertContentAt(position, { type, attrs }).setTextSelection(position + 1).run();
    };
    editor.chain().setTextSelection(editor.state.doc.content.size - 1).run();
    insertAtom("citation", { key: "sentence2026" });
    const withCitation = editor.getJSON() as unknown as SentenceDocument;
    const citationRevision = { ...revision(before, withCitation), id: "r1" };
    insertAtom("mathInline", { latex: "x^2" });
    const withEquation = editor.getJSON() as unknown as SentenceDocument;
    const equationRevision = { ...revision(withCitation, withEquation), id: "r2" };

    const citationCard = revisionCardPreviews(citationRevision);
    expect(citationCard.before).not.toBe(citationCard.after);
    expect(citationCard.after).toContain("[sentence2026]");
    const equationCard = revisionCardPreviews(equationRevision);
    expect(equationCard.before).not.toBe(equationCard.after);
    expect(equationCard.after).toContain("x^2");

    setRevisionMarks(editor, [citationRevision, equationRevision]);
    const marks = Array.from(editor.view.dom.querySelectorAll<HTMLElement>(".sentence-revision-insertion"));
    expect(marks.map((mark) => mark.getAttribute("title"))).toEqual([
      "Inserted by Ada: [sentence2026]",
      "Inserted by Ada: x^2",
    ]);
    editor.destroy();
  });

  it("keeps naming and marking atoms after the revision is persisted and reloaded", () => {
    // The app records before/after with revisionText and the workspace is stored
    // as JSON, so a project reopened from disk or localStorage must still show
    // the inserted citation and equation in History and mark them in the body.
    const before = DEMO_DOCUMENT;
    const editor = new Editor({
      extensions: [StarterKit, CommentMark, Citation, MathInline, RevisionMarks],
      content: before,
    });
    editor.chain().insertContentAt(editor.state.doc.content.size - 1, { type: "citation", attrs: { key: "sentence2026" } }).run();
    const withCitation = editor.getJSON() as unknown as SentenceDocument;
    const citationRevision = {
      ...revision(before, withCitation),
      id: "r1",
      before: revisionText(before),
      after: revisionText(withCitation),
    };
    editor.chain().insertContentAt(editor.state.doc.content.size - 1, { type: "mathInline", attrs: { latex: "x^2" } }).run();
    const withEquation = editor.getJSON() as unknown as SentenceDocument;
    const equationRevision = {
      ...revision(withCitation, withEquation),
      id: "r2",
      before: revisionText(withCitation),
      after: revisionText(withEquation),
    };
    const reloaded = JSON.parse(JSON.stringify([citationRevision, equationRevision])) as Revision[];

    const citationCard = revisionCardPreviews(reloaded[0]);
    expect(citationCard.before).not.toBe(citationCard.after);
    expect(citationCard.after).toContain("[sentence2026]");
    const equationCard = revisionCardPreviews(reloaded[1]);
    expect(equationCard.before).not.toBe(equationCard.after);
    expect(equationCard.after).toContain("x^2");

    setRevisionMarks(editor, reloaded);
    const marks = Array.from(editor.view.dom.querySelectorAll<HTMLElement>(".sentence-revision-insertion"));
    expect(marks.map((mark) => mark.getAttribute("title"))).toEqual([
      "Inserted by Ada: [sentence2026]",
      "Inserted by Ada: x^2",
    ]);
    expect(marks.map((mark) => mark.getAttribute("aria-label"))).toEqual([
      "Inserted by Ada: [sentence2026]",
      "Inserted by Ada: x^2",
    ]);
    editor.destroy();
  });

  it("keeps marking and naming atoms inserted after the project is reloaded", () => {
    // The app autosaves between the two inserts, so the equation's baseline is
    // the citation snapshot serialised to storage rather than the live JSON.
    const before = DEMO_DOCUMENT;
    const extensions = [StarterKit, CommentMark, Citation, MathInline, RevisionMarks];
    let editor = new Editor({ extensions, content: before });
    editor.chain().insertContentAt(editor.state.doc.content.size - 1, { type: "citation", attrs: { key: "sentence2026" } }).run();
    const withCitation = editor.getJSON() as unknown as SentenceDocument;
    const citationRevision = {
      ...revision(before, withCitation),
      id: "r1",
      before: revisionText(before),
      after: revisionText(withCitation),
    };
    editor.destroy();

    editor = new Editor({ extensions, content: JSON.parse(JSON.stringify(withCitation)) as SentenceDocument });
    editor.chain().insertContentAt(editor.state.doc.content.size - 1, { type: "mathInline", attrs: { latex: "x^2" } }).run();
    const withEquation = editor.getJSON() as unknown as SentenceDocument;
    const equationRevision = {
      ...revision(withCitation, withEquation),
      id: "r2",
      before: revisionText(withCitation),
      after: revisionText(withEquation),
    };

    const citationCard = revisionCardPreviews(citationRevision);
    expect(citationCard.before).not.toBe(citationCard.after);
    expect(citationCard.after).toContain("[sentence2026]");
    const equationCard = revisionCardPreviews(equationRevision);
    expect(equationCard.before).not.toBe(equationCard.after);
    expect(equationCard.after).toContain("x^2");

    setRevisionMarks(editor, [citationRevision, equationRevision]);
    const marks = Array.from(editor.view.dom.querySelectorAll<HTMLElement>(".sentence-revision-insertion"));
    expect(marks.map((mark) => mark.getAttribute("title"))).toEqual([
      "Inserted by Ada: [sentence2026]",
      "Inserted by Ada: x^2",
    ]);
    editor.destroy();
  });

  it("records the report's reproduction steps as named, marked insertions", () => {
    // The app decides whether an edit is a revision from trackedShape and
    // stores the previews from revisionText, so an atom-only edit has to move
    // both: otherwise no card is created (or the card reads as a no-op) and the
    // document has nothing to mark.
    const before = JSON.parse(JSON.stringify(DEMO_DOCUMENT)) as SentenceDocument;
    const editor = new Editor({
      extensions: [StarterKit, CommentMark, Citation, MathInline, RevisionMarks],
      content: before,
    });
    const append = (node: { type: string; attrs: Record<string, string> }) => {
      editor.chain().insertContentAt(editor.state.doc.content.size - 1, node).run();
      return editor.getJSON() as unknown as SentenceDocument;
    };
    const withCitation = append({ type: "citation", attrs: { key: "sentence2026" } });
    const citationRevision: Revision = {
      ...revision(before, withCitation),
      id: "r1",
      before: revisionText(before),
      after: revisionText(withCitation),
    };
    const withEquation = append({ type: "mathInline", attrs: { latex: "x^2" } });
    const equationRevision: Revision = {
      ...revision(withCitation, withEquation),
      id: "r2",
      before: revisionText(withCitation),
      after: revisionText(withEquation),
    };

    expect(trackedShape(withCitation)).not.toBe(trackedShape(before));
    expect(trackedShape(withEquation)).not.toBe(trackedShape(withCitation));

    const citationCard = revisionCardPreviews(citationRevision);
    expect(citationCard.before).not.toBe(citationCard.after);
    expect(citationCard.after).toContain("[sentence2026]");
    const equationCard = revisionCardPreviews(equationRevision);
    expect(equationCard.before).not.toBe(equationCard.after);
    expect(equationCard.after).toContain("x^2");

    setRevisionMarks(editor, [citationRevision, equationRevision]);
    const marks = Array.from(editor.view.dom.querySelectorAll<HTMLElement>(".sentence-revision-insertion"));
    expect(marks.map((mark) => mark.getAttribute("title"))).toEqual([
      "Inserted by Ada: [sentence2026]",
      "Inserted by Ada: x^2",
    ]);
    editor.destroy();
  });

  it("names both atoms in cards whose stored previews predate atom labels", () => {
    // Revisions saved before previews printed atoms store identical before/after
    // text. The snapshots and the decorations still have to identify each atom,
    // otherwise History reads as an empty edit and the document gives no sign of
    // what was inserted.
    const before = DEMO_DOCUMENT;
    const editor = new Editor({
      extensions: [StarterKit, CommentMark, Citation, MathInline, RevisionMarks],
      content: before,
    });
    const appended = (type: string, attrs: Record<string, string>): SentenceDocument => {
      editor.chain().insertContentAt(editor.state.doc.content.size - 1, { type, attrs }).run();
      return editor.getJSON() as unknown as SentenceDocument;
    };
    const withCitation = appended("citation", { key: "sentence2026" });
    const citationRevision = { ...revision(before, withCitation), id: "r1" };
    const withEquation = appended("mathInline", { latex: "x^2" });
    const equationRevision = { ...revision(withCitation, withEquation), id: "r2" };
    expect(citationRevision.before).toBe(citationRevision.after);
    expect(equationRevision.before).toBe(equationRevision.after);

    const citationCard = revisionCardPreviews(citationRevision);
    expect(citationCard.before).not.toBe(citationCard.after);
    expect(citationCard.after).toContain("[sentence2026]");
    const equationCard = revisionCardPreviews(equationRevision);
    expect(equationCard.before).not.toBe(equationCard.after);
    expect(equationCard.after).toContain("x^2");

    setRevisionMarks(editor, [citationRevision, equationRevision]);
    const marks = Array.from(editor.view.dom.querySelectorAll<HTMLElement>(".sentence-revision-insertion"));
    expect(marks.map((mark) => mark.getAttribute("title"))).toEqual([
      "Inserted by Ada: [sentence2026]",
      "Inserted by Ada: x^2",
    ]);
    editor.destroy();
  });

  it("marks and previews a citation and an equation added in the same pending revision", () => {
    const before: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "The central model can be expressed compactly: " },
            { type: "text", marks: [{ type: "code" }], text: "meaning = structure + language" },
            { type: "text", text: "." },
          ],
        },
      ],
    };
    const editor = new Editor({ extensions: [StarterKit, Citation, MathInline, RevisionMarks], content: before });
    // Both atoms land before the 1.8 s debounce fires, so History shows one card
    // that has to name both of them and the document has to mark both.
    editor.chain().insertContentAt(editor.state.doc.content.size - 1, { type: "citation", attrs: { key: "sentence2026" } }).run();
    editor.chain().insertContentAt(editor.state.doc.content.size - 1, { type: "mathInline", attrs: { latex: "x^2" } }).run();
    const after = editor.getJSON() as unknown as SentenceDocument;
    const combined = revision(before, after);
    combined.before = revisionText(before);
    combined.after = revisionText(after);

    const preview = revisionPreviewText(combined);
    expect(preview.before).not.toBe(preview.after);
    expect(preview.after).toContain("[sentence2026]");
    expect(preview.after).toContain("x^2");

    setRevisionMarks(editor, [combined]);
    const marks = Array.from(editor.view.dom.querySelectorAll<HTMLElement>(".sentence-revision-insertion"));
    expect(marks.map((mark) => mark.getAttribute("title"))).toEqual([
      "Inserted by Ada: [sentence2026]",
      "Inserted by Ada: x^2",
    ]);
    editor.destroy();
  });

  it("does not report a text node as an atom in a card with inserted citations", () => {
    const before: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "See" }] }],
    };
    const editor = new Editor({ extensions: [StarterKit, Citation, RevisionMarks], content: before });
    // Two citations typed within one debounce, with the separating space typed
    // between them: the space is a bare text node in the diff, not an atom.
    editor.chain().insertContentAt(editor.state.doc.content.size - 1, { type: "citation", attrs: { key: "sentence2026" } }).run();
    editor.chain().insertContentAt(editor.state.doc.content.size - 1, { type: "text", text: " " }).run();
    editor.chain().insertContentAt(editor.state.doc.content.size - 1, { type: "citation", attrs: { key: "sentence2026" } }).run();
    const after = editor.getJSON() as unknown as SentenceDocument;
    const combined = { ...revision(before, after), before: revisionText(before), after: revisionText(after) };

    const card = revisionCardPreviews(combined);
    expect(card.after).toContain("[sentence2026] [sentence2026]");
    expect(card.after).not.toContain("[text]");

    setRevisionMarks(editor, [combined]);
    const marks = Array.from(editor.view.dom.querySelectorAll(".sentence-revision-insertion"));
    expect(marks.filter((mark) => (mark.getAttribute("title") ?? "").includes("[sentence2026]"))).toHaveLength(2);
    editor.destroy();
  });

  it("marks only the atom when a citation and an equation split a paragraph run", () => {
    const before: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "alpha beta gamma" }] }],
    };
    const withCitation: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "alpha " },
            { type: "citation", attrs: { key: "sentence2026" } },
            { type: "text", text: "beta gamma" },
          ],
        },
      ],
    };
    const withEquation: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "alpha " },
            { type: "citation", attrs: { key: "sentence2026" } },
            { type: "text", text: "beta " },
            { type: "mathInline", attrs: { latex: "x^2" } },
            { type: "text", text: "gamma" },
          ],
        },
      ],
    };
    const editor = new Editor({
      extensions: [StarterKit, Citation, MathInline, RevisionMarks],
      content: withEquation,
    });
    setRevisionMarks(editor, [
      { ...revision(before, withCitation), id: "r1" },
      { ...revision(withCitation, withEquation), id: "r2" },
    ]);

    const marks = Array.from(editor.view.dom.querySelectorAll<HTMLElement>(".sentence-revision-insertion"));
    expect(marks.map((mark) => mark.getAttribute("title"))).toEqual([
      "Inserted by Ada: [sentence2026]",
      "Inserted by Ada: x^2",
    ]);
    // The text that stayed in place must not be reported as deleted or retyped.
    expect(editor.view.dom.querySelectorAll(".sentence-revision-deletion")).toHaveLength(0);
    const preview = revisionPreviewText(revision(withCitation, withEquation));
    expect(preview.before).not.toBe(preview.after);
    expect(preview.after).toContain("[sentence2026]");
    expect(preview.after).toContain("x^2");
    editor.destroy();
  });

  it("keeps marking an inserted atom after a paragraph is added above it", () => {
    const before = twoParagraphs("Intro", "Body");
    const withCitation: SentenceDocument = {
      type: "doc",
      content: [
        before.content?.[0] ?? { type: "paragraph" },
        {
          type: "paragraph",
          content: [...(before.content?.[1]?.content ?? []), { type: "citation", attrs: { key: "sentence2026" } }],
        },
      ],
    };
    const shifted: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "New" }] },
        ...(withCitation.content ?? []),
      ],
    };
    const editor = new Editor({ extensions: [StarterKit, Citation, RevisionMarks], content: shifted });
    setRevisionMarks(editor, [revision(before, withCitation)]);

    const citation = editor.view.dom.querySelector(".citation");
    expect(citation?.classList.contains("sentence-revision-insertion")).toBe(true);
    editor.destroy();
  });

  it("marks an inserted empty paragraph with a paragraph symbol", () => {
    const before: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Only paragraph" }] }],
    };
    const after: SentenceDocument = {
      type: "doc",
      content: [...(before.content ?? []), { type: "paragraph" }],
    };
    const editor = new Editor({ extensions: [StarterKit, RevisionMarks], content: after });
    setRevisionMarks(editor, [revision(before, after)]);

    const [, second] = paragraphs(editor);
    expect(second.querySelector(".sentence-revision-insertion")?.textContent).toBe("¶");
    editor.destroy();
  });

  it("marks only the inserted equation, not the tail of the run it split", () => {
    // Replacing the start of a sentence with an equation leaves the rest of the
    // words in place. The diff pairs the remainder by index, so those words
    // arrive as an inserted text node; underlining them would tell the reviewer
    // that existing text was typed. Only the equation is new.
    const before: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "The central model: language." }] }],
    };
    const after: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "mathInline", attrs: { latex: "x^2" } },
            { type: "text", text: " language." },
          ],
        },
      ],
    };
    const editor = new Editor({ extensions: [StarterKit, MathInline, RevisionMarks], content: after });
    setRevisionMarks(editor, [revision(before, after)]);

    const marks = Array.from(editor.view.dom.querySelectorAll<HTMLElement>(".sentence-revision-insertion"));
    expect(marks.map((mark) => mark.getAttribute("title"))).toEqual(["Inserted by Ada: x^2"]);
    editor.destroy();
  });

  it("still marks text typed after an inserted atom in the same revision", () => {
    const before: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "See " }, { type: "citation", attrs: { key: "sentence2026" } }],
        },
      ],
    };
    const after: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "See " },
            { type: "citation", attrs: { key: "sentence2026" } },
            { type: "text", text: "new" },
          ],
        },
      ],
    };
    const editor = new Editor({ extensions: [StarterKit, Citation, RevisionMarks], content: after });
    setRevisionMarks(editor, [revision(before, after)]);

    const marks = Array.from(editor.view.dom.querySelectorAll<HTMLElement>(".sentence-revision-insertion"));
    expect(marks.some((mark) => mark.textContent === "new")).toBe(true);
    editor.destroy();
  });

  it("keeps each inserted citation marked when a later revision adds an identical block", () => {
    // Two revisions each insert a paragraph holding the same citation. The diff
    // cannot tell the identical blocks apart, so it reports the second one at the
    // end of the document; the recorded block index of the first revision now
    // points at a paragraph it never inserted. Both copies still have to keep a
    // mark, each owned by the revision that added it.
    const before: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "First" }] },
        { type: "paragraph", content: [{ type: "text", text: "Second" }] },
      ],
    };
    const withFirst: SentenceDocument = {
      type: "doc",
      content: [...(before.content ?? []), { type: "paragraph", content: [{ type: "citation", attrs: { key: "same" } }] }],
    };
    const withBoth: SentenceDocument = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "citation", attrs: { key: "same" } }] },
        ...(withFirst.content ?? []).slice(0, 2),
        { type: "paragraph", content: [{ type: "citation", attrs: { key: "same" } }] },
      ],
    };
    const editor = new Editor({ extensions: [StarterKit, Citation, RevisionMarks], content: withBoth });
    setRevisionMarks(editor, [
      { ...revision(before, withFirst), id: "r1", createdAt: "2026-01-01T00:00:00Z" },
      { ...revision(withFirst, withBoth), id: "r2", createdAt: "2026-01-01T00:01:00Z" },
    ]);

    const ids = Array.from(editor.view.dom.querySelectorAll(".citation")).map((node) =>
      node.getAttribute("data-revision-id"),
    );
    expect(ids.sort()).toEqual(["r1", "r2"]);
    editor.destroy();
  });

  it("keeps the mark of an inserted block whose atom was edited later", () => {
    const before: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Intro" }] }],
    };
    const withCitation: SentenceDocument = {
      type: "doc",
      content: [...(before.content ?? []), { type: "paragraph", content: [{ type: "citation", attrs: { key: "old" } }] }],
    };
    const withCorrectedKey: SentenceDocument = {
      type: "doc",
      content: [...(before.content ?? []), { type: "paragraph", content: [{ type: "citation", attrs: { key: "new" } }] }],
    };
    const editor = new Editor({ extensions: [StarterKit, Citation, RevisionMarks], content: withCorrectedKey });
    setRevisionMarks(editor, [
      { ...revision(before, withCitation), id: "r1", createdAt: "2026-01-01T00:00:00Z" },
      { ...revision(withCitation, withCorrectedKey), id: "r2", createdAt: "2026-01-01T00:01:00Z" },
    ]);

    const citation = editor.view.dom.querySelector(".citation");
    expect(citation?.getAttribute("data-revision-id")).toBe("r1");
    expect(citation?.getAttribute("title")).toBe("Inserted by Ada: [new]");
    editor.destroy();
  });

  it("names and marks a citation and an equation appended to the last paragraph", () => {
    // The reported review flow: with tracking on, append a citation, then an
    // equation, to the end of the long final paragraph. Each card has to show
    // the atom it added instead of two identical previews, and each atom carries
    // its revision's insertion mark in the document.
    const before: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "The central model can be expressed compactly: meaning = structure + language." }] }],
    };
    const withCitation: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [...(before.content?.[0]?.content ?? []), { type: "citation", attrs: { key: "sentence2026" } }],
        },
      ],
    };
    const withEquation: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [...(withCitation.content?.[0]?.content ?? []), { type: "mathInline", attrs: { latex: "x^2" } }],
        },
      ],
    };
    const citationRevision = { ...revision(before, withCitation), id: "r1", createdAt: "2026-01-01T00:00:00Z" };
    const equationRevision = { ...revision(withCitation, withEquation), id: "r2", createdAt: "2026-01-01T00:01:00Z" };
    const editor = new Editor({ extensions: [StarterKit, Citation, MathInline, RevisionMarks], content: withEquation });
    setRevisionMarks(editor, [citationRevision, equationRevision]);

    const citationCard = revisionCardPreviews(citationRevision);
    expect(citationCard.before).not.toBe(citationCard.after);
    expect(citationCard.after).toContain("[sentence2026]");
    const equationCard = revisionCardPreviews(equationRevision);
    expect(equationCard.before).not.toBe(equationCard.after);
    expect(equationCard.after).toContain("x^2");

    const citation = editor.view.dom.querySelector('.citation[data-revision-id="r1"]');
    const equation = editor.view.dom.querySelector('[data-revision-id="r2"]');
    expect(citation?.classList.contains("sentence-revision-insertion")).toBe(true);
    expect(equation?.classList.contains("sentence-revision-insertion")).toBe(true);
    editor.destroy();
  });

  it("names and marks a citation and an equation inserted in one revision", () => {
    // Both atoms can land inside the 1.8 s revision debounce, so a single
    // pending change may add them together. The card has to name both atoms and
    // each one has to carry its own insertion mark.
    const before: SentenceDocument = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "See" }] }],
    };
    const after: SentenceDocument = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "See" },
            { type: "citation", attrs: { key: "sentence2026" } },
            { type: "mathInline", attrs: { latex: "x^2" } },
          ],
        },
      ],
    };
    const tracked = { ...revision(before, after), id: "r1" };
    const card = revisionCardPreviews(tracked);
    expect(card.before).not.toBe(card.after);
    expect(card.after).toContain("[sentence2026]");
    expect(card.after).toContain("x^2");

    const editor = new Editor({ extensions: [StarterKit, Citation, MathInline, RevisionMarks], content: after });
    setRevisionMarks(editor, [tracked]);
    const marks = Array.from(editor.view.dom.querySelectorAll<HTMLElement>(".sentence-revision-insertion"));
    expect(marks.map((mark) => mark.getAttribute("title"))).toEqual([
      "Inserted by Ada: [sentence2026]",
      "Inserted by Ada: x^2",
    ]);
    editor.destroy();
  });

  it("marks an inserted table row and names it in the review card", () => {
    const before = tableDocument(1);
    const after = tableDocument(2);
    const tracked = { ...revision(before, after), id: "r1" };
    const editor = new Editor({
      extensions: [
        StarterKit,
        TableKit.configure({ table: false }),
        CaptionTable.configure({ resizable: true }),
        RevisionMarks,
      ],
      content: after,
    });
    setRevisionMarks(editor, [tracked]);

    const rows = Array.from(editor.view.dom.querySelectorAll("tr"));
    expect(rows).toHaveLength(2);
    expect(rows[0].classList.contains("sentence-revision-insertion")).toBe(false);
    expect(rows[1].classList.contains("sentence-revision-insertion")).toBe(true);
    expect(rows[1].getAttribute("title")).toBe("Table row inserted by Ada");
    expect(rows[1].getAttribute("aria-label")).toBe("Table row inserted by Ada");

    const card = revisionCardPreviews(tracked);
    expect(card.before).not.toBe(card.after);
    expect(card.after).toContain("[row: ¶ | ¶]");
    editor.destroy();
  });
});
