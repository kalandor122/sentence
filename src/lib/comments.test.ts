import { describe, expect, it } from "vitest";
import { commentAnchors, normalizeCommentThreads, restoreCommentMarks, restoreThreadComments } from "./comments";
import { rejectRevisions } from "./revisions";
import type { DocumentNode, Revision, SentenceDocument } from "./types";

const comment = (markId: string) => ({ type: "comment", attrs: { markId } });

function paragraph(...content: DocumentNode[]): DocumentNode {
  return { type: "paragraph", content };
}

const commentMarks = (node: DocumentNode) =>
  (node.marks ?? []).filter((mark) => mark.type === "comment").map((mark) => mark.attrs?.markId);

describe("normalizeCommentThreads", () => {
  it("keeps replies and resolved flags through a JSON round trip", () => {
    const threads = [
      {
        id: "t1",
        markId: "c1",
        author: "Ada",
        body: "Open.",
        createdAt: "2026-12-15T09:00:00Z",
        resolved: false,
        replies: [
          {
            id: "r1",
            author: "Grace",
            body: "Nested reply.",
            createdAt: "2026-12-15T09:05:00Z",
          },
        ],
      },
      {
        id: "t2",
        markId: "c2",
        author: "Ada",
        body: "Resolved.",
        createdAt: "2026-12-15T09:10:00Z",
        resolved: true,
        replies: [],
      },
    ];

    const roundTripped = normalizeCommentThreads(JSON.parse(JSON.stringify(threads)));

    expect(roundTripped).toEqual(threads);
  });

  it("gives an older thread without replies or a resolved flag safe defaults", () => {
    expect(
      normalizeCommentThreads([
        { id: "t1", markId: "c1", author: "Ada", body: "Legacy.", createdAt: "2026-12-15T09:00:00Z" },
      ]),
    ).toEqual([
      {
        id: "t1",
        markId: "c1",
        author: "Ada",
        body: "Legacy.",
        createdAt: "2026-12-15T09:00:00Z",
        resolved: false,
        replies: [],
      },
    ]);
  });

  it("drops entries that cannot identify a thread or reply", () => {
    expect(normalizeCommentThreads({})).toEqual([]);
    expect(
      normalizeCommentThreads([
        null,
        { id: "no-mark" },
        {
          id: "t1",
          markId: "c1",
          author: "Ada",
          body: "Body.",
          createdAt: "2026-12-15T09:00:00Z",
          resolved: true,
          replies: [{ body: "missing id" }, { id: "r1", author: "Grace", body: "Kept." }],
        },
      ]),
    ).toEqual([
      {
        id: "t1",
        markId: "c1",
        author: "Ada",
        body: "Body.",
        createdAt: "2026-12-15T09:00:00Z",
        resolved: true,
        replies: [
          {
            id: "r1",
            author: "Grace",
            body: "Kept.",
            createdAt: "",
          },
        ],
      },
    ]);
  });
});

describe("commentAnchors", () => {
  it("collects the text covered by each comment mark", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        paragraph(
          { type: "text", text: "Source sync target " },
          { type: "text", text: "text", marks: [comment("c1")] },
        ),
      ],
    };

    expect(commentAnchors(document)).toEqual([{ markId: "c1", text: "text", offset: 19 }]);
  });

  it("keeps the block boundary in the anchor of a comment spanning paragraphs", () => {
    const document: SentenceDocument = {
      type: "doc",
      content: [
        paragraph({ type: "text", text: "First", marks: [comment("c1")] }),
        paragraph({ type: "text", text: "Second", marks: [comment("c1")] }),
      ],
    };

    expect(commentAnchors(document)).toEqual([{ markId: "c1", text: "First\u0000Second", offset: 0 }]);
  });
});

describe("restoreCommentMarks", () => {
  it("re-applies the highlight after the source text is rewritten around it", () => {
    const before: SentenceDocument = {
      type: "doc",
      content: [
        paragraph(
          { type: "text", text: "Source sync target " },
          { type: "text", text: "text", marks: [comment("c1")] },
        ),
      ],
    };
    const after: SentenceDocument = {
      type: "doc",
      content: [paragraph({ type: "text", text: "Source sync target text rewritten in source" })],
    };

    const restored = restoreCommentMarks(after, commentAnchors(before));

    expect(restored.detached).toEqual([]);
    const nodes = restored.document.content[0].content ?? [];
    expect(nodes.map((node) => node.text)).toEqual([
      "Source sync target ",
      "text",
      " rewritten in source",
    ]);
    expect(commentMarks(nodes[1])).toEqual(["c1"]);
  });

  it("keeps each comment on the occurrence closest to its previous position", () => {
    const before: SentenceDocument = {
      type: "doc",
      content: [
        paragraph(
          { type: "text", text: "text", marks: [comment("first")] },
          { type: "text", text: " middle " },
          { type: "text", text: "text", marks: [comment("second")] },
        ),
      ],
    };
    const after: SentenceDocument = {
      type: "doc",
      content: [paragraph({ type: "text", text: "text middle text" })],
    };

    const restored = restoreCommentMarks(after, commentAnchors(before));

    expect(restored.detached).toEqual([]);
    const nodes = restored.document.content[0].content ?? [];
    expect(nodes.map((node) => node.text)).toEqual(["text", " middle ", "text"]);
    expect(commentMarks(nodes[0])).toEqual(["first"]);
    expect(commentMarks(nodes[2])).toEqual(["second"]);
  });

  it("reports comments whose text is gone instead of leaving a stray highlight", () => {
    const before: SentenceDocument = {
      type: "doc",
      content: [paragraph({ type: "text", text: "Removed passage", marks: [comment("c1")] })],
    };
    const after: SentenceDocument = {
      type: "doc",
      content: [paragraph({ type: "text", text: "Different body" })],
    };

    const restored = restoreCommentMarks(after, commentAnchors(before));

    expect(restored.detached).toEqual(["c1"]);
    expect(restored.document).toEqual(after);
  });

  it("never matches an anchor across a paragraph boundary", () => {
    const before: SentenceDocument = {
      type: "doc",
      content: [paragraph({ type: "text", text: "end start", marks: [comment("c1")] })],
    };
    const after: SentenceDocument = {
      type: "doc",
      content: [paragraph({ type: "text", text: "end" }), paragraph({ type: "text", text: "start" })],
    };

    expect(restoreCommentMarks(after, commentAnchors(before)).detached).toEqual(["c1"]);
  });

  it("restores a highlight on both paragraphs of an unchanged multi-paragraph comment", () => {
    const before: SentenceDocument = {
      type: "doc",
      content: [
        paragraph({ type: "text", text: "First paragraph", marks: [comment("c1")] }),
        paragraph({ type: "text", text: "Second paragraph", marks: [comment("c1")] }),
      ],
    };

    const restored = restoreCommentMarks(before, commentAnchors(before));

    expect(restored.detached).toEqual([]);
    const [first, second] = restored.document.content;
    expect(commentMarks(first.content?.[0] ?? first)).toEqual(["c1"]);
    expect(commentMarks(second.content?.[0] ?? second)).toEqual(["c1"]);
  });

  it("keeps the highlight when one paragraph of a multi-paragraph comment is edited", () => {
    const before: SentenceDocument = {
      type: "doc",
      content: [
        paragraph({ type: "text", text: "First paragraph", marks: [comment("c1")] }),
        paragraph({ type: "text", text: "Second paragraph", marks: [comment("c1")] }),
      ],
    };
    const after: SentenceDocument = {
      type: "doc",
      content: [
        paragraph({ type: "text", text: "First paragraph" }),
        paragraph({ type: "text", text: "Second paragraph revised" }),
      ],
    };

    const restored = restoreCommentMarks(after, commentAnchors(before));

    expect(restored.detached).toEqual([]);
    const [first] = restored.document.content;
    expect(commentMarks(first.content?.[0] ?? first)).toEqual(["c1"]);
  });
});

describe("restoreThreadComments", () => {
  it("re-anchors a live thread after a rejected deletion restored its text", () => {
    const before: SentenceDocument = {
      type: "doc",
      content: [paragraph({ type: "text", text: "Removed passage", marks: [comment("c1")] })],
    };
    const restored: SentenceDocument = {
      type: "doc",
      content: [paragraph({ type: "text", text: "Removed passage still here" })],
    };

    const document = restoreThreadComments(restored, [before], ["c1"]);

    const node = document.content[0].content?.[0] ?? document.content[0];
    expect(commentMarks(node)).toEqual(["c1"]);
    expect(commentAnchors(document)).toEqual([{ markId: "c1", text: "Removed passage", offset: 0 }]);
  });

  it("does not bring back a comment whose thread was deleted", () => {
    const before: SentenceDocument = {
      type: "doc",
      content: [paragraph({ type: "text", text: "Removed passage", marks: [comment("c1")] })],
    };
    const restored: SentenceDocument = {
      type: "doc",
      content: [paragraph({ type: "text", text: "Removed passage still here" })],
    };

    expect(restoreThreadComments(restored, [before], [])).toEqual(restored);
  });

  it("re-extends a live thread whose highlight a rejected deletion shortened", () => {
    const before: SentenceDocument = {
      type: "doc",
      content: [
        paragraph(
          { type: "text", text: "alpha beta", marks: [comment("c1")] },
          { type: "text", text: " gamma" },
        ),
      ],
    };
    // Rejecting the deletion of "beta" restored the word without its comment
    // mark, leaving the live thread highlighted only around it.
    const restored: SentenceDocument = {
      type: "doc",
      content: [
        paragraph(
          { type: "text", text: "alpha ", marks: [comment("c1")] },
          { type: "text", text: "beta gamma" },
        ),
      ],
    };

    const document = restoreThreadComments(restored, [before], ["c1"]);

    expect(commentAnchors(document)).toEqual([{ markId: "c1", text: "alpha beta", offset: 0 }]);
  });

  it("keeps the whole highlight when the rejected deletion ran past the comment", () => {
    const before: SentenceDocument = {
      type: "doc",
      content: [
        paragraph(
          { type: "text", text: "alpha beta", marks: [comment("c1")] },
          { type: "text", text: " gamma." },
        ),
      ],
    };
    const after: SentenceDocument = {
      type: "doc",
      content: [
        paragraph(
          { type: "text", text: "alpha ", marks: [comment("c1")] },
          { type: "text", text: "." },
        ),
      ],
    };
    const revision: Revision = {
      id: "r1",
      author: "Ada",
      createdAt: "2026-11-29T00:00:00Z",
      summary: "Tracked edit",
      before: "alpha beta gamma.",
      after: "alpha .",
      beforeDocument: before,
      afterDocument: after,
      accepted: false,
    };

    // The rejection restores only "beta gamma"; the live comment keeps the
    // shorter "alpha " highlight until the snapshots are consulted.
    const rejected = rejectRevisions(after, [revision], ["r1"]).document;
    expect(commentAnchors(rejected)).toEqual([{ markId: "c1", text: "alpha ", offset: 0 }]);

    const document = restoreThreadComments(rejected, [before, after], ["c1"]);

    expect(commentAnchors(document)).toEqual([{ markId: "c1", text: "alpha beta", offset: 0 }]);
  });
});
