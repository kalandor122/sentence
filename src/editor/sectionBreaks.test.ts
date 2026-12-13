// @vitest-environment jsdom
import { Editor, type Content } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { SectionBreak } from "./extensions";
import {
  countSectionBreaks,
  removedSectionBreakOrdinals,
  sectionIndexAt,
} from "./sectionBreaks";

function editorWith(content: Content): Editor {
  return new Editor({
    extensions: [StarterKit, SectionBreak],
    content,
  });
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

  it("reports the ordinal of a break deleted from the middle", () => {
    const editor = editorWith({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "A" }] },
        { type: "sectionBreak" },
        { type: "paragraph", content: [{ type: "text", text: "B" }] },
        { type: "sectionBreak" },
        { type: "paragraph", content: [{ type: "text", text: "C" }] },
      ],
    });
    const before = editor.state.doc;
    const positions: number[] = [];
    before.descendants((node, position) => {
      if (node.type.name === "sectionBreak") positions.push(position);
      return true;
    });
    expect(positions).toHaveLength(2);

    editor.chain().deleteRange({ from: positions[0], to: positions[0] + 1 }).run();

    expect(removedSectionBreakOrdinals(before, editor.state.doc)).toEqual([0]);
    expect(countSectionBreaks(editor.state.doc)).toBe(1);
    expect(sectionIndexAt(editor.state.doc, editor.state.doc.content.size)).toBe(1);
    editor.destroy();
  });
});
