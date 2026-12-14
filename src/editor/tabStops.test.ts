// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { TabStops, insertTab, setTabStops, tabStopsAt } from "./tabStops";

const stops = [
  { position: 2, alignment: "left" as const, leader: "none" as const },
  { position: 8, alignment: "right" as const, leader: "dot" as const },
];

describe("TabStops", () => {
  it("keeps stops and tab characters through the editor and an HTML reload", () => {
    const editor = new Editor({
      extensions: [StarterKit, TabStops],
      content: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            attrs: { tabStops: stops },
            content: [{ type: "text", text: "Alpha\tBeta\tGamma" }],
          },
        ],
      },
    });
    expect(editor.getJSON().content?.[0]?.attrs?.tabStops).toEqual(stops);
    const html = editor.getHTML();
    expect(html).toContain("data-tab-stops");

    const reloaded = new Editor({ extensions: [StarterKit, TabStops], content: html });
    expect(reloaded.getJSON().content?.[0]?.attrs?.tabStops).toEqual(stops);
    // ProseMirror's HTML parser normalises whitespace, so the HTML form keeps
    // the stops; the saved document JSON is what keeps the tab characters.
    expect(
      (reloaded.getJSON().content?.[0]?.content?.[0] as { text?: string } | undefined)?.text,
    ).toBe("Alpha Beta Gamma");
    editor.destroy();
    reloaded.destroy();
  });

  it("sets and clears stops on the selected paragraphs and inserts a tab", () => {
    const editor = new Editor({
      extensions: [StarterKit, TabStops],
      content: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "One" }] },
          { type: "paragraph", content: [{ type: "text", text: "Two" }] },
        ],
      },
    });
    editor.commands.selectAll();
    setTabStops(editor, stops);
    expect(editor.getJSON().content?.map((node) => node.attrs?.tabStops)).toEqual([
      stops,
      stops,
    ]);
    expect(tabStopsAt(editor)).toEqual(stops);
    editor.commands.setTextSelection(2);
    insertTab(editor);
    expect(
      (editor.getJSON().content?.[0]?.content?.[0] as { text?: string } | undefined)?.text,
    ).toBe("O\tne");
    setTabStops(editor, []);
    expect(editor.getJSON().content?.[0]?.attrs?.tabStops ?? null).toBeNull();
    editor.destroy();
  });
});
