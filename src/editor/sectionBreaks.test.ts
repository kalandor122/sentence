// @vitest-environment jsdom
import { Editor, type Content } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import type { SectionSetup } from "../lib/types";
import { SectionBreak } from "./extensions";
import { countSectionBreaks, reconcileSectionSetups, sectionIndexAt } from "./sectionBreaks";

function editorWith(content: Content): Editor {
  return new Editor({
    extensions: [StarterKit, SectionBreak],
    content,
  });
}

function twoSectionContent() {
  return {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "A" }] },
      { type: "sectionBreak" },
      { type: "paragraph", content: [{ type: "text", text: "B" }] },
      { type: "sectionBreak" },
      { type: "paragraph", content: [{ type: "text", text: "C" }] },
    ],
  };
}

describe("section break placement", () => {
  it("lifts a pasted break out of a quote to the top level", () => {
    const editor = editorWith({
      type: "doc",
      content: [
        {
          type: "blockquote",
          content: [
            { type: "paragraph", content: [{ type: "text", text: "quoted" }] },
            { type: "sectionBreak" },
            { type: "paragraph", content: [{ type: "text", text: "still quoted" }] },
          ],
        },
        { type: "paragraph", content: [{ type: "text", text: "after" }] },
      ],
    });
    // A real edit runs the appendTransaction that enforces placement.
    editor.commands.insertContentAt(editor.state.doc.content.size - 1, "!");

    const types = (editor.getJSON().content ?? []).map((node) => node.type);
    expect(types).toEqual(["blockquote", "sectionBreak", "paragraph"]);
    expect(JSON.stringify(editor.getJSON().content?.[0])).not.toContain("sectionBreak");
    expect(countSectionBreaks(editor.state.doc)).toBe(1);
    editor.destroy();
  });
});

describe("section page setup reconciliation", () => {
  it("moves a deleted break's setup to the stash and restores it on undo", () => {
    const editor = editorWith(twoSectionContent());
    const sections: SectionSetup[] = [
      { margins: "normal" },
      { margins: "narrow" },
      { margins: "wide" },
    ];
    const stash = new Map<ProseMirrorNode, SectionSetup>();
    const positions: number[] = [];
    editor.state.doc.descendants((node, position) => {
      if (node.type.name === "sectionBreak") positions.push(position);
      return true;
    });

    const beforeDelete = editor.state.doc;
    editor.chain().deleteRange({ from: positions[0], to: positions[0] + 1 }).run();
    const afterDelete = reconcileSectionSetups(
      sections,
      beforeDelete,
      editor.state.doc,
      stash,
      { margins: "normal" },
    );
    expect(afterDelete).toEqual([{ margins: "normal" }, { margins: "wide" }]);
    expect(stash.size).toBe(1);

    const beforeUndo = editor.state.doc;
    editor.commands.undo();
    const afterUndo = reconcileSectionSetups(
      afterDelete,
      beforeUndo,
      editor.state.doc,
      stash,
      { margins: "normal" },
    );
    expect(afterUndo).toEqual(sections);
    expect(stash.size).toBe(0);
    editor.destroy();
  });

  it("gives a newly inserted break the setup of the section before it", () => {
    const editor = editorWith(twoSectionContent());
    const sections: SectionSetup[] = [
      { margins: "normal" },
      { margins: "narrow" },
      { margins: "wide", start: "odd" },
    ];
    const before = editor.state.doc;
    editor.commands.insertContentAt(editor.state.doc.content.size, { type: "sectionBreak" });

    const next = reconcileSectionSetups(
      sections,
      before,
      editor.state.doc,
      new Map(),
      { margins: "normal" },
    );
    expect(next).toHaveLength(4);
    // The margins carry over, but a start chosen for the old boundary is not
    // inherited by the new section.
    expect(next[3]).toEqual({ margins: "wide" });
    expect(sectionIndexAt(editor.state.doc, editor.state.doc.content.size)).toBe(3);
    editor.destroy();
  });

  it("links a newly inserted break's header and footer to previous", () => {
    const editor = editorWith(twoSectionContent());
    const sections: SectionSetup[] = [
      { margins: "normal" },
      { margins: "narrow" },
      {
        margins: "wide",
        header: "Own header",
        headerLinkedToPrevious: false,
        footer: "Own footer",
        footerLinkedToPrevious: false,
      },
    ];
    const before = editor.state.doc;
    editor.commands.insertContentAt(editor.state.doc.content.size, { type: "sectionBreak" });

    const next = reconcileSectionSetups(
      sections,
      before,
      editor.state.doc,
      new Map(),
      { margins: "normal" },
    );
    expect(next).toHaveLength(4);
    expect(next[2]).toEqual(sections[2]);
    expect(next[3]).toEqual({ margins: "wide" });
    editor.destroy();
  });

  it("lets a newly inserted break continue page numbering instead of restarting again", () => {
    const editor = editorWith(twoSectionContent());
    const sections: SectionSetup[] = [
      { margins: "normal" },
      { margins: "narrow" },
      { margins: "wide", pageNumberStart: 1 },
    ];
    const before = editor.state.doc;
    editor.commands.insertContentAt(editor.state.doc.content.size, { type: "sectionBreak" });

    const next = reconcileSectionSetups(
      sections,
      before,
      editor.state.doc,
      new Map(),
      { margins: "normal" },
    );
    expect(next[3]).toEqual({ margins: "wide" });
    expect(next[2].pageNumberStart).toBe(1);
    editor.destroy();
  });
});
