// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../lib/defaults";
import { documentToLatex } from "../lib/latex";
import type { SentenceDocument } from "../lib/types";
import { ListResume } from "./extensions";
import {
  canContinueOrderedList,
  liftEmptyNestedItem,
  isListActive,
  isOrderedListResumed,
  removeListItem,
  setOrderedListResume,
  splitListItemKeepingSublist,
  splitOrderedListOnEmptyItem,
  toggleList,
} from "./listToggle";

function createEditor(content: string): Editor {
  return new Editor({ extensions: [StarterKit, ListResume], content });
}

// Input rules run from the editor view's handleTextInput prop, not from
// insertContent, so a typed marker has to go through the view the way a
// keystroke does.
function typeText(editor: Editor, text: string): void {
  for (const char of text) {
    const view = editor.view;
    const { from, to } = view.state.selection;
    if (
      !view.someProp("handleTextInput", (handler) =>
        handler(view, from, to, char, () => view.state.tr),
      )
    ) {
      view.dispatch(view.state.tr.insertText(char, from, to));
    }
  }
}

function paragraphs(...texts: string[]) {
  return texts.map((text) => ({
    type: "paragraph",
    content: [{ type: "text", text }],
  }));
}

function expectParagraphs(editor: Editor, ...texts: string[]) {
  const blocks = (editor.getJSON().content ?? []).filter((node) => node.type !== "paragraph" || node.content?.length);
  expect(blocks).toEqual(paragraphs(...texts));
}

// StarterKit's trailing-node extension appends an empty paragraph when the
// document ends with a list; ignore it when comparing the converted blocks.
function getHTML(editor: Editor): string {
  return editor.getHTML().replace(/<p><\/p>$/, "");
}

describe("toggleList", () => {
  it("converts a fully selected bullet list to paragraphs", () => {
    const editor = createEditor("<ul><li><p>one</p></li><li><p>two</p></li></ul>");
    editor.commands.selectAll();
    expect(isListActive(editor, "bulletList")).toBe(true);
    expect(toggleList(editor, "bulletList")).toBe(true);
    expectParagraphs(editor, "one", "two");
    editor.destroy();
  });

  it("converts a fully selected numbered list to paragraphs", () => {
    const editor = createEditor("<ol><li><p>one</p></li><li><p>two</p></li></ol>");
    editor.commands.selectAll();
    expect(isListActive(editor, "orderedList")).toBe(true);
    expect(toggleList(editor, "orderedList")).toBe(true);
    expectParagraphs(editor, "one", "two");
    editor.destroy();
  });

  it("keeps ordinary blocks while unwrapping the selected list", () => {
    const editor = createEditor("<p>intro</p><ul><li><p>one</p></li></ul>");
    editor.commands.selectAll();
    expect(toggleList(editor, "bulletList")).toBe(true);
    expectParagraphs(editor, "intro", "one");
    editor.destroy();
  });

  it("unwraps a fully selected list inside a quote and keeps the quote", () => {
    const editor = createEditor(
      "<blockquote><ul><li><p>one</p></li><li><p>two</p></li></ul></blockquote>",
    );
    editor.commands.selectAll();
    expect(isListActive(editor, "bulletList")).toBe(true);
    expect(toggleList(editor, "bulletList")).toBe(true);
    expect(getHTML(editor)).toBe("<blockquote><p>one</p><p>two</p></blockquote>");
    expect(
      documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS),
    ).toContain("\\begin{quote}\none\n\ntwo\n\\end{quote}");
    editor.destroy();
  });

  it("unwraps a fully selected numbered list inside a quote and keeps the quote", () => {
    const editor = createEditor(
      "<blockquote><ol><li><p>one</p></li><li><p>two</p></li></ol></blockquote>",
    );
    editor.commands.selectAll();
    expect(isListActive(editor, "orderedList")).toBe(true);
    expect(toggleList(editor, "orderedList")).toBe(true);
    expect(getHTML(editor)).toBe("<blockquote><p>one</p><p>two</p></blockquote>");
    expect(
      documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS),
    ).toContain("\\begin{quote}\none\n\ntwo\n\\end{quote}");
    editor.destroy();
  });

  it("converts a fully selected numbered list inside a quote in place", () => {
    const editor = createEditor(
      "<blockquote><ol><li><p>one</p></li><li><p>two</p></li></ol></blockquote>",
    );
    editor.commands.selectAll();
    expect(toggleList(editor, "bulletList")).toBe(true);
    expect(getHTML(editor)).toBe(
      "<blockquote><ul><li><p>one</p></li><li><p>two</p></li></ul></blockquote>",
    );
    editor.destroy();
  });

  it("converts a fully selected bullet list to a numbered list", () => {
    const editor = createEditor("<ul><li><p>one</p></li><li><p>two</p></li></ul>");
    editor.commands.selectAll();
    expect(toggleList(editor, "orderedList")).toBe(true);
    expect(getHTML(editor)).toBe("<ol><li><p>one</p></li><li><p>two</p></li></ol>");
    editor.destroy();
  });

  it("converts a fully selected numbered list to a bulleted list", () => {
    const editor = createEditor("<ol><li><p>one</p></li><li><p>two</p></li></ol>");
    editor.commands.selectAll();
    expect(toggleList(editor, "bulletList")).toBe(true);
    expect(getHTML(editor)).toBe("<ul><li><p>one</p></li><li><p>two</p></li></ul>");
    editor.destroy();
  });

  it("converts the selected list in place and leaves other blocks alone", () => {
    const editor = createEditor(
      "<p>intro</p><ul><li><p>one</p></li><li><p>two</p></li></ul><p>outro</p>",
    );
    editor.commands.selectAll();
    expect(toggleList(editor, "orderedList")).toBe(true);
    expect(getHTML(editor)).toBe(
      "<p>intro</p><ol><li><p>one</p></li><li><p>two</p></li></ol><p>outro</p>",
    );
    editor.destroy();
  });

  it("keeps nested sublists when converting the whole document", () => {
    const editor = createEditor(
      "<p>intro</p><ul><li><p>one</p><ul><li><p>child</p></li></ul></li></ul>",
    );
    editor.commands.selectAll();
    expect(toggleList(editor, "orderedList")).toBe(true);
    expect(getHTML(editor)).toBe(
      "<p>intro</p><ol><li><p>one</p><ol><li><p>child</p></li></ol></li></ol>",
    );
    editor.destroy();
  });
});

describe("toggling a paragraph together with a list below it", () => {
  // Drag-select from the start of `startText` through the end of `endText`.
  function selectRange(editor: Editor, startText: string, endText: string) {
    let from = -1;
    let to = -1;
    editor.state.doc.descendants((node, offset) => {
      if (!node.isText) return true;
      if (node.text === startText) from = offset;
      if (node.text === endText) to = offset + node.nodeSize;
      return true;
    });
    expect(from).toBeGreaterThan(0);
    expect(to).toBeGreaterThan(from);
    editor.commands.setTextSelection({ from, to });
  }

  it("flattens the existing bullet list instead of nesting it", () => {
    const editor = createEditor(
      "<p>before</p><ul><li><p>red</p></li><li><p>green</p></li></ul>",
    );
    selectRange(editor, "before", "green");
    expect(toggleList(editor, "bulletList")).toBe(true);
    expect(getHTML(editor)).toBe(
      "<ul><li><p>before</p></li><li><p>red</p></li><li><p>green</p></li></ul>",
    );
    expect(
      editor.state.doc.textBetween(
        editor.state.selection.from,
        editor.state.selection.to,
        "\n",
      ),
    ).toBe("before\nred\ngreen");
    editor.destroy();
  });

  it("converts the list along with the paragraph", () => {
    const editor = createEditor("<p>before</p><ol><li><p>one</p></li></ol>");
    selectRange(editor, "before", "one");
    expect(toggleList(editor, "bulletList")).toBe(true);
    expect(getHTML(editor)).toBe("<ul><li><p>before</p></li><li><p>one</p></li></ul>");
    editor.destroy();
  });

  it("joins a paragraph selected above a numbered list", () => {
    const editor = createEditor("<p>before</p><ul><li><p>one</p></li></ul>");
    selectRange(editor, "before", "one");
    expect(toggleList(editor, "orderedList")).toBe(true);
    expect(getHTML(editor)).toBe("<ol><li><p>before</p></li><li><p>one</p></li></ol>");
    editor.destroy();
  });

  it("removes the bullets from a list the selection runs past", () => {
    const editor = createEditor(
      "<ul><li><p>red</p></li><li><p>green</p></li></ul><p>after</p>",
    );
    selectRange(editor, "red", "after");
    // Starts in the list, so the button is pressed and toggles the bullets off.
    expect(isListActive(editor, "bulletList")).toBe(true);
    expect(toggleList(editor, "bulletList")).toBe(true);
    expect(getHTML(editor)).toBe("<p>red</p><p>green</p><p>after</p>");
    expect(
      editor.state.doc.textBetween(
        editor.state.selection.from,
        editor.state.selection.to,
        "\n",
      ),
    ).toBe("red\ngreen\nafter");
    editor.destroy();
  });

  it("leaves the items above the selection bulleted", () => {
    const editor = createEditor(
      "<ul><li><p>red</p></li><li><p>green</p></li></ul><p>after</p>",
    );
    selectRange(editor, "green", "after");
    expect(toggleList(editor, "bulletList")).toBe(true);
    expect(getHTML(editor)).toBe(
      "<ul><li><p>red</p></li></ul><p>green</p><p>after</p>",
    );
    editor.destroy();
  });

  it("keeps the numbers of the items above the selection", () => {
    const editor = createEditor(
      "<ol><li><p>one</p></li><li><p>two</p></li><li><p>three</p></li></ol><p>after</p>",
    );
    selectRange(editor, "two", "after");
    expect(toggleList(editor, "orderedList")).toBe(true);
    expect(getHTML(editor)).toBe(
      '<ol><li><p>one</p></li></ol><p>two</p><p>three</p><p>after</p>',
    );
    editor.destroy();
  });

  it("keeps a nested sublist with the item it belongs to", () => {
    const editor = createEditor(
      "<p>before</p><ul><li><p>red</p><ul><li><p>child</p></li></ul></li></ul>",
    );
    selectRange(editor, "before", "child");
    expect(toggleList(editor, "bulletList")).toBe(true);
    expect(getHTML(editor)).toBe(
      "<ul><li><p>before</p></li><li><p>red</p><ul><li><p>child</p></li></ul></li></ul>",
    );
    editor.destroy();
  });
});

describe("isListActive", () => {
  function selectText(editor: Editor, text: string) {
    let pos = -1;
    editor.state.doc.descendants((node, offset) => {
      if (pos >= 0) return false;
      if (node.isText && node.text === text) pos = offset + 1;
      return pos < 0;
    });
    expect(pos).toBeGreaterThan(0);
    editor.commands.setTextSelection(pos);
  }

  it("reports only the list type that holds the caret in a nested list", () => {
    const bulletParent = createEditor(
      "<ul><li><p>parent</p><ol><li><p>child one</p></li><li><p>child two</p></li></ol></li></ul>",
    );
    selectText(bulletParent, "child two");
    expect(isListActive(bulletParent, "orderedList")).toBe(true);
    expect(isListActive(bulletParent, "bulletList")).toBe(false);
    selectText(bulletParent, "parent");
    expect(isListActive(bulletParent, "bulletList")).toBe(true);
    expect(isListActive(bulletParent, "orderedList")).toBe(false);
    bulletParent.destroy();

    const numberedParent = createEditor(
      "<ol><li><p>parent</p><ul><li><p>child one</p></li><li><p>child two</p></li></ul></li></ol>",
    );
    selectText(numberedParent, "child one");
    expect(isListActive(numberedParent, "bulletList")).toBe(true);
    expect(isListActive(numberedParent, "orderedList")).toBe(false);
    selectText(numberedParent, "parent");
    expect(isListActive(numberedParent, "orderedList")).toBe(true);
    expect(isListActive(numberedParent, "bulletList")).toBe(false);
    numberedParent.destroy();
  });
});

describe("removing one bulleted item", () => {
  it("removes the bullet on the last item", () => {
    const editor = createEditor("<ul><li><p>one</p></li><li><p>two</p></li></ul>");
    // End of "two".
    editor.commands.setTextSelection(12);
    expect(toggleList(editor, "bulletList")).toBe(true);
    expect(getHTML(editor)).toBe("<ul><li><p>one</p></li></ul><p>two</p>");
    editor.destroy();
  });

  it("removes the bullet instead of only outdenting a nested item", () => {
    const editor = createEditor(
      "<ul><li><p>outer</p><ul><li><p>inner one</p></li><li><p>inner two</p></li></ul></li></ul>",
    );
    // End of "inner one", before its sibling.
    editor.commands.setTextSelection(21);
    expect(toggleList(editor, "bulletList")).toBe(true);
    expect(getHTML(editor)).toBe(
      "<ul><li><p>outer</p><p>inner one</p><ul><li><p>inner two</p></li></ul></li></ul>",
    );
    const { $from } = editor.state.selection;
    expect($from.parent.textContent).toBe("inner one");
    editor.destroy();
  });

  it("removes the bullet from every selected nested item", () => {
    const editor = createEditor(
      "<ul><li><p>outer</p><ul><li><p>inner one</p></li><li><p>inner two</p></li></ul></li></ul>",
    );
    // Entire text of both nested items.
    editor.commands.setTextSelection({ from: 12, to: 33 });
    expect(toggleList(editor, "bulletList")).toBe(true);
    expect(getHTML(editor)).toBe(
      "<ul><li><p>outer</p><p>inner one</p><p>inner two</p></li></ul>",
    );
    editor.destroy();
  });

  it("removes the bullet from a child selected with its parent", () => {
    const editor = createEditor(
      "<ul><li><p>outer</p><ul><li><p>child</p></li></ul></li></ul>",
    );
    // From "outer" down to "child".
    editor.commands.setTextSelection({ from: 4, to: 16 });
    expect(toggleList(editor, "bulletList")).toBe(true);
    expect(getHTML(editor)).toBe("<p>outer</p><p>child</p>");
    editor.destroy();
  });

  it("removes the bullets when the selection starts in the nested item", () => {
    const editor = createEditor(
      "<ul><li><p>outer</p><ul><li><p>child</p></li></ul></li><li><p>second</p></li></ul>",
    );
    // From "child" down to the following top-level item.
    editor.commands.setTextSelection({ from: 14, to: 26 });
    expect(toggleList(editor, "bulletList")).toBe(true);
    expect(getHTML(editor)).toBe("<p>outer</p><p>child</p><p>second</p>");
    editor.destroy();
  });

  it("keeps the sublist items the selection does not reach", () => {
    const editor = createEditor(
      "<ul><li><p>outer</p><ul><li><p>child one</p></li><li><p>child two</p></li></ul></li></ul>",
    );
    // From "outer" down to "child one".
    editor.commands.setTextSelection({ from: 4, to: 20 });
    expect(toggleList(editor, "bulletList")).toBe(true);
    expect(getHTML(editor)).toBe(
      "<p>outer</p><p>child one</p><ul><li><p>child two</p></li></ul>",
    );
    editor.destroy();
  });
});

describe("re-bulleting a paragraph left inside an item", () => {
  function caretAfter(editor: Editor, text: string) {
    let pos = -1;
    editor.state.doc.descendants((node, offset) => {
      if (pos >= 0) return false;
      if (node.isText && node.text === text) pos = offset + node.nodeSize;
      return pos < 0;
    });
    expect(pos).toBeGreaterThan(0);
    editor.commands.setTextSelection(pos);
  }

  it("does not report a marker on the paragraph the bullet was removed from", () => {
    const editor = createEditor(
      "<ul><li><p>outer</p><p>inner one</p><ul><li><p>inner two</p></li></ul></li></ul>",
    );
    caretAfter(editor, "inner one");
    expect(isListActive(editor, "bulletList")).toBe(false);
    expect(isListActive(editor, "orderedList")).toBe(false);
    editor.destroy();
  });

  it("restores the bullet and leaves the parent item alone", () => {
    const editor = createEditor(
      "<ul><li><p>outer</p><ul><li><p>inner one</p></li><li><p>inner two</p></li></ul></li></ul>",
    );
    caretAfter(editor, "inner one");
    expect(toggleList(editor, "bulletList")).toBe(true);
    expect(getHTML(editor)).toBe(
      "<ul><li><p>outer</p><p>inner one</p><ul><li><p>inner two</p></li></ul></li></ul>",
    );
    expect(isListActive(editor, "bulletList")).toBe(false);
    expect(toggleList(editor, "bulletList")).toBe(true);
    expect(getHTML(editor)).toBe(
      "<ul><li><p>outer</p><ul><li><p>inner one</p></li><li><p>inner two</p></li></ul></li></ul>",
    );
    expect(isListActive(editor, "bulletList")).toBe(true);
    editor.destroy();
  });

  it("treats a selection inside the unbulleted paragraph as unbulleted", () => {
    const editor = createEditor(
      "<ul><li><p>outer</p><p>inner one</p><ul><li><p>inner two</p></li></ul></li></ul>",
    );
    let start = -1;
    editor.state.doc.descendants((node, offset) => {
      if (start >= 0) return false;
      if (node.isText && node.text === "inner one") start = offset;
      return start < 0;
    });
    editor.commands.setTextSelection({ from: start, to: start + 5 });
    expect(isListActive(editor, "bulletList")).toBe(false);
    expect(isListActive(editor, "orderedList")).toBe(false);
    editor.destroy();
  });

  it("re-bullets the paragraph a selection belongs to and keeps the selection", () => {
    const editor = createEditor(
      "<ul><li><p>outer</p><p>inner one</p><ul><li><p>inner two</p></li></ul></li></ul>",
    );
    let start = -1;
    editor.state.doc.descendants((node, offset) => {
      if (start >= 0) return false;
      if (node.isText && node.text === "inner one") start = offset;
      return start < 0;
    });
    editor.commands.setTextSelection({ from: start, to: start + 5 });
    expect(toggleList(editor, "bulletList")).toBe(true);
    expect(getHTML(editor)).toBe(
      "<ul><li><p>outer</p><ul><li><p>inner one</p></li><li><p>inner two</p></li></ul></li></ul>",
    );
    expect(editor.state.doc.textBetween(editor.state.selection.from, editor.state.selection.to)).toBe(
      "inner",
    );
    editor.destroy();
  });

  it("joins a selected paragraph to the sublist above it", () => {
    const editor = createEditor(
      "<ul><li><p>outer</p><ul><li><p>inner two</p></li></ul><p>inner one</p></li></ul>",
    );
    let start = -1;
    editor.state.doc.descendants((node, offset) => {
      if (start >= 0) return false;
      if (node.isText && node.text === "inner one") start = offset;
      return start < 0;
    });
    editor.commands.setTextSelection({ from: start, to: start + 5 });
    expect(toggleList(editor, "bulletList")).toBe(true);
    expect(getHTML(editor)).toBe(
      "<ul><li><p>outer</p><ul><li><p>inner two</p></li><li><p>inner one</p></li></ul></li></ul>",
    );
    expect(editor.state.doc.textBetween(editor.state.selection.from, editor.state.selection.to)).toBe(
      "inner",
    );
    editor.destroy();
  });

  it("wraps a selected paragraph that has no sublist next to it", () => {
    const editor = createEditor("<ul><li><p>outer</p><p>inner one</p></li></ul>");
    let start = -1;
    editor.state.doc.descendants((node, offset) => {
      if (start >= 0) return false;
      if (node.isText && node.text === "inner one") start = offset;
      return start < 0;
    });
    editor.commands.setTextSelection({ from: start, to: start + 5 });
    expect(toggleList(editor, "bulletList")).toBe(true);
    expect(getHTML(editor)).toBe(
      "<ul><li><p>outer</p><ul><li><p>inner one</p></li></ul></li></ul>",
    );
    expect(editor.state.doc.textBetween(editor.state.selection.from, editor.state.selection.to)).toBe(
      "inner",
    );
    editor.destroy();
  });
});

describe("re-bulleting several paragraphs left inside an item", () => {
  // qa-585: toggling a nested list off turns its items into plain paragraphs
  // in the parent item; toggling again must put every selected paragraph back
  // instead of unwrapping the whole list.
  function selectRange(editor: Editor, startText: string, endText: string) {
    let from = -1;
    let to = -1;
    editor.state.doc.descendants((node, offset) => {
      if (!node.isText) return true;
      if (node.text === startText) from = offset;
      if (node.text === endText) to = offset + node.nodeSize;
      return true;
    });
    expect(from).toBeGreaterThan(0);
    expect(to).toBeGreaterThan(from);
    editor.commands.setTextSelection({ from, to });
  }

  it("restores every selected bulleted item under the same parent", () => {
    const editor = createEditor(
      "<ul><li><p>parent</p><ul><li><p>kid1</p></li><li><p>kid2</p></li></ul></li></ul>",
    );
    selectRange(editor, "kid1", "kid2");
    expect(toggleList(editor, "bulletList")).toBe(true);
    expect(getHTML(editor)).toBe("<ul><li><p>parent</p><p>kid1</p><p>kid2</p></li></ul>");
    expect(toggleList(editor, "bulletList")).toBe(true);
    expect(getHTML(editor)).toBe(
      "<ul><li><p>parent</p><ul><li><p>kid1</p></li><li><p>kid2</p></li></ul></li></ul>",
    );
    expect(
      editor.state.doc.textBetween(
        editor.state.selection.from,
        editor.state.selection.to,
        "\n",
      ),
    ).toBe("kid1\nkid2");
    expect(
      documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS),
    ).toContain("\\begin{itemize}");
    editor.destroy();
  });

  it("appends the restored paragraphs to the sublist above them", () => {
    const editor = createEditor(
      "<ul><li><p>parent</p><ul><li><p>kid1</p></li></ul><p>kid2</p><p>kid3</p></li></ul>",
    );
    selectRange(editor, "kid2", "kid3");
    expect(toggleList(editor, "bulletList")).toBe(true);
    expect(getHTML(editor)).toBe(
      "<ul><li><p>parent</p><ul><li><p>kid1</p></li><li><p>kid2</p></li><li><p>kid3</p></li></ul></li></ul>",
    );
    expect(
      editor.state.doc.textBetween(
        editor.state.selection.from,
        editor.state.selection.to,
        "\n",
      ),
    ).toBe("kid2\nkid3");
    editor.destroy();
  });

  it("restores every selected numbered item at the numbers they had", () => {
    const editor = createEditor(
      "<ol><li><p>parent</p><ol><li><p>kid1</p></li><li><p>kid2</p></li><li><p>kid3</p></li></ol></li></ol>",
    );
    selectRange(editor, "kid1", "kid2");
    expect(toggleList(editor, "orderedList")).toBe(true);
    expect(getHTML(editor)).toBe(
      '<ol><li><p>parent</p><p>kid1</p><p>kid2</p><ol start="3"><li><p>kid3</p></li></ol></li></ol>',
    );
    expect(toggleList(editor, "orderedList")).toBe(true);
    expect(getHTML(editor)).toBe(
      "<ol><li><p>parent</p><ol><li><p>kid1</p></li><li><p>kid2</p></li><li><p>kid3</p></li></ol></li></ol>",
    );
    editor.destroy();
  });
});

describe("removing one numbered item", () => {
  // Positions run from the list start; an item's paragraph opens one past the
  // item start, so the cursor inside "two" below sits at 8.
  it("continues the trailing items at the number they already had", () => {
    const editor = createEditor(
      "<ol><li><p>one</p></li><li><p>two</p></li><li><p>three</p></li><li><p>four</p></li></ol>",
    );
    editor.commands.setTextSelection(8);
    expect(toggleList(editor, "orderedList")).toBe(true);
    expect(getHTML(editor)).toBe(
      '<ol><li><p>one</p></li></ol><p>two</p><ol start="3"><li><p>three</p></li><li><p>four</p></li></ol>',
    );
    editor.destroy();
  });

  it("keeps a list that starts at 0 numbered after the removed item", () => {
    const editor = createEditor(
      '<ol start="0"><li><p>zero</p></li><li><p>one</p></li><li><p>two</p></li></ol>',
    );
    editor.commands.setTextSelection(8);
    expect(toggleList(editor, "orderedList")).toBe(true);
    expect(getHTML(editor)).toBe(
      '<ol start="0"><li><p>zero</p></li></ol><p>one</p><ol start="2"><li><p>two</p></li></ol>',
    );
    editor.destroy();
  });

  it("keeps the numbers of the items below a removed leading item", () => {
    const editor = createEditor(
      "<ol><li><p>one</p></li><li><p>two</p></li><li><p>three</p></li></ol>",
    );
    editor.commands.setTextSelection(2);
    expect(toggleList(editor, "orderedList")).toBe(true);
    expect(getHTML(editor)).toBe(
      '<p>one</p><ol start="2"><li><p>two</p></li><li><p>three</p></li></ol>',
    );
    editor.destroy();
  });

  it("keeps an explicit start when continuing a list", () => {
    const editor = createEditor(
      '<ol start="4"><li><p>four</p></li><li><p>five</p></li><li><p>six</p></li></ol>',
    );
    editor.commands.setTextSelection(11);
    expect(toggleList(editor, "orderedList")).toBe(true);
    expect(getHTML(editor)).toBe(
      '<ol start="4"><li><p>four</p></li></ol><p>five</p><ol start="6"><li><p>six</p></li></ol>',
    );
    editor.destroy();
  });

  it("keeps a nested sublist with the item it belongs to", () => {
    const editor = createEditor(
      "<ol><li><p>one</p></li><li><p>two</p><ul><li><p>child</p></li></ul></li><li><p>three</p></li></ol>",
    );
    // End of "two", right before its nested list.
    editor.commands.setTextSelection(13);
    expect(toggleList(editor, "orderedList")).toBe(true);
    expect(getHTML(editor)).toBe(
      '<ol><li><p>one</p></li></ol><p>two</p><ul><li><p>child</p></li></ul><ol start="3"><li><p>three</p></li></ol>',
    );
    const { $from } = editor.state.selection;
    expect($from.parent.textContent).toBe("two");
    editor.destroy();
  });

  it("leaves the selection in the unnumbered paragraph", () => {
    const editor = createEditor(
      "<ol><li><p>one</p></li><li><p>two</p></li><li><p>three</p></li></ol>",
    );
    editor.commands.setTextSelection(8);
    expect(toggleList(editor, "orderedList")).toBe(true);
    const { $from } = editor.state.selection;
    expect($from.parent.textContent).toBe("two");
    editor.destroy();
  });
});

describe("restoring a numbered item left inside an item", () => {
  function caretAfter(editor: Editor, text: string) {
    let pos = -1;
    editor.state.doc.descendants((node, offset) => {
      if (pos >= 0) return false;
      if (node.isText && node.text === text) pos = offset + node.nodeSize;
      return pos < 0;
    });
    expect(pos).toBeGreaterThan(0);
    editor.commands.setTextSelection(pos);
  }

  it("puts the item back at the number it had", () => {
    const editor = createEditor(
      "<ol><li><p>one</p><ol><li><p>two</p></li><li><p>three</p></li></ol></li></ol>",
    );
    caretAfter(editor, "two");
    expect(toggleList(editor, "orderedList")).toBe(true);
    expect(getHTML(editor)).toBe(
      '<ol><li><p>one</p><p>two</p><ol start="2"><li><p>three</p></li></ol></li></ol>',
    );
    caretAfter(editor, "two");
    expect(toggleList(editor, "orderedList")).toBe(true);
    expect(getHTML(editor)).toBe(
      "<ol><li><p>one</p><ol><li><p>two</p></li><li><p>three</p></li></ol></li></ol>",
    );
    editor.destroy();
  });

  it("steps an explicit start back by one", () => {
    const editor = createEditor(
      '<ol><li><p>one</p><p>two</p><ol start="5"><li><p>three</p></li></ol></li></ol>',
    );
    caretAfter(editor, "two");
    expect(toggleList(editor, "orderedList")).toBe(true);
    expect(getHTML(editor)).toBe(
      '<ol><li><p>one</p><ol start="4"><li><p>two</p></li><li><p>three</p></li></ol></li></ol>',
    );
    editor.destroy();
  });
});

describe("splitListItemKeepingSublist", () => {
  it("adds a sibling after the sublist instead of adopting it", () => {
    const editor = createEditor(
      "<ul><li><p>parent</p><ul><li><p>child</p></li></ul></li></ul>",
    );
    // End of the "parent" text, before its nested list.
    editor.commands.setTextSelection(9);
    expect(splitListItemKeepingSublist(editor)).toBe(true);
    expect(getHTML(editor)).toBe(
      "<ul><li><p>parent</p><ul><li><p>child</p></li></ul></li><li><p></p></li></ul>",
    );
    const { $from } = editor.state.selection;
    expect($from.parent.type.name).toBe("paragraph");
    expect($from.parent.content.size).toBe(0);
    editor.destroy();
  });

  it("leaves ordinary splits and non-list text to the default Enter", () => {
    const midItem = createEditor(
      "<ul><li><p>parent</p><ul><li><p>child</p></li></ul></li></ul>",
    );
    midItem.commands.setTextSelection(5);
    expect(splitListItemKeepingSublist(midItem)).toBe(false);
    midItem.destroy();

    const paragraph = createEditor("<p>outside</p>");
    paragraph.commands.setTextSelection(7);
    expect(splitListItemKeepingSublist(paragraph)).toBe(false);
    paragraph.destroy();
  });
});

describe("liftEmptyNestedItem", () => {
  it("outdents an empty item from the middle of a nested bullet list", () => {
    const editor = createEditor(
      "<ul><li><p>outer</p><ul><li><p>child one</p></li><li><p></p></li><li><p>child two</p></li></ul></li></ul>",
    );
    // The empty item's paragraph opens at 23.
    editor.commands.setTextSelection(23);
    expect(liftEmptyNestedItem(editor)).toBe(true);
    expect(getHTML(editor)).toBe(
      "<ul><li><p>outer</p><ul><li><p>child one</p></li><li><p>child two</p></li></ul></li><li><p></p></li></ul>",
    );
    const { $from } = editor.state.selection;
    expect($from.depth).toBe(3);
    expect($from.parent.content.size).toBe(0);
    editor.destroy();
  });

  it("outdents an empty item from the middle of a nested numbered list", () => {
    const editor = createEditor(
      "<ol><li><p>outer</p><ol><li><p>child one</p></li><li><p></p></li><li><p>child two</p></li></ol></li></ol>",
    );
    editor.commands.setTextSelection(23);
    expect(liftEmptyNestedItem(editor)).toBe(true);
    expect(getHTML(editor)).toBe(
      "<ol><li><p>outer</p><ol><li><p>child one</p></li><li><p>child two</p></li></ol></li><li><p></p></li></ol>",
    );
    const { $from } = editor.state.selection;
    expect($from.parent.content.size).toBe(0);
    editor.destroy();
  });

  it("outdents the last nested item the same way the default Enter does", () => {
    const editor = createEditor(
      "<ol><li><p>outer</p><ol><li><p>child</p></li><li><p></p></li></ol></li></ol>",
    );
    // The empty item's paragraph opens at 19.
    editor.commands.setTextSelection(19);
    expect(liftEmptyNestedItem(editor)).toBe(true);
    expect(getHTML(editor)).toBe(
      "<ol><li><p>outer</p><ol><li><p>child</p></li></ol></li><li><p></p></li></ol>",
    );
    editor.destroy();
  });

  it("leaves top-level and filled items to the default Enter", () => {
    const topLevel = createEditor(
      "<ul><li><p>one</p></li><li><p></p></li><li><p>two</p></li></ul>",
    );
    topLevel.commands.setTextSelection(8);
    expect(liftEmptyNestedItem(topLevel)).toBe(false);
    topLevel.destroy();

    const filled = createEditor(
      "<ul><li><p>outer</p><ul><li><p>child</p></li></ul></li></ul>",
    );
    filled.commands.setTextSelection(14);
    expect(liftEmptyNestedItem(filled)).toBe(false);
    filled.destroy();

    const paragraph = createEditor("<p>outside</p>");
    paragraph.commands.setTextSelection(2);
    expect(liftEmptyNestedItem(paragraph)).toBe(false);
    paragraph.destroy();
  });
});

describe("splitOrderedListOnEmptyItem", () => {
  // Doc positions: the list starts at 0, so item i's empty paragraph sits at
  // itemStart + 1. "one" fills the first item, so the empty second item's
  // paragraph opens at 8.
  it("continues the trailing items at the number they already had", () => {
    const editor = createEditor(
      "<ol><li><p>one</p></li><li><p></p></li><li><p>two</p></li><li><p>three</p></li></ol>",
    );
    editor.commands.setTextSelection(8);
    expect(splitOrderedListOnEmptyItem(editor)).toBe(true);
    expect(getHTML(editor)).toBe(
      "<ol><li><p>one</p></li></ol><p></p><ol start=\"2\"><li><p>two</p></li><li><p>three</p></li></ol>",
    );
    const { $from } = editor.state.selection;
    expect($from.parent.type.name).toBe("paragraph");
    expect($from.parent.content.size).toBe(0);
    editor.destroy();
  });

  it("keeps a start of 0 when continuing the list", () => {
    const editor = createEditor(
      '<ol start="0"><li><p>zero</p></li><li><p></p></li><li><p>two</p></li></ol>',
    );
    editor.commands.setTextSelection(11);
    expect(splitOrderedListOnEmptyItem(editor)).toBe(true);
    expect(getHTML(editor)).toBe(
      '<ol start="0"><li><p>zero</p></li></ol><p></p><ol><li><p>two</p></li></ol>',
    );
    editor.destroy();
  });

  it("keeps an explicit start when continuing a list", () => {
    const editor = createEditor(
      "<ol start=\"4\"><li><p>four</p></li><li><p>five</p></li><li><p></p></li><li><p>seven</p></li></ol>",
    );
    editor.commands.setTextSelection(17);
    expect(splitOrderedListOnEmptyItem(editor)).toBe(true);
    expect(getHTML(editor)).toBe(
      "<ol start=\"4\"><li><p>four</p></li><li><p>five</p></li></ol><p></p><ol start=\"6\"><li><p>seven</p></li></ol>",
    );
    editor.destroy();
  });

  it("leaves the last empty item to the default lift", () => {
    const editor = createEditor("<ol><li><p>one</p></li><li><p></p></li></ol>");
    editor.commands.setTextSelection(8);
    expect(splitOrderedListOnEmptyItem(editor)).toBe(false);
    editor.destroy();
  });

  it("leaves bullet lists and non-empty items alone", () => {
    const bullet = createEditor("<ul><li><p>one</p></li><li><p></p></li><li><p>two</p></li></ul>");
    bullet.commands.setTextSelection(8);
    expect(splitOrderedListOnEmptyItem(bullet)).toBe(false);
    bullet.destroy();

    const filled = createEditor("<ol><li><p>one</p></li><li><p>two</p></li></ol>");
    filled.commands.setTextSelection(5);
    expect(splitOrderedListOnEmptyItem(filled)).toBe(false);
    filled.destroy();
  });
});

describe("setOrderedListResume", () => {
  function caretAtText(editor: Editor, text: string): void {
    let position = -1;
    editor.state.doc.descendants((node, pos) => {
      if (position >= 0) return false;
      if (node.isText && node.text === text) {
        position = pos;
        return false;
      }
      return true;
    });
    expect(position).toBeGreaterThanOrEqual(0);
    editor.commands.setTextSelection(position + 1);
  }

  it("marks the list at the caret as continuing the previous one", () => {
    const editor = createEditor(
      "<p>before</p><ol><li><p>one</p></li></ol><p>middle</p><ol><li><p>two</p></li></ol>",
    );
    caretAtText(editor, "two");
    // The paragraph between the lists is what "Continue numbering" crosses,
    // so the earlier list makes the option available and the first list has
    // nothing to continue.
    expect(canContinueOrderedList(editor)).toBe(true);
    expect(isOrderedListResumed(editor)).toBe(false);
    caretAtText(editor, "one");
    expect(canContinueOrderedList(editor)).toBe(false);

    caretAtText(editor, "two");
    expect(setOrderedListResume(editor, true)).toBe(true);
    expect(isOrderedListResumed(editor)).toBe(true);
    expect(getHTML(editor)).toContain('<ol><li><p>one</p></li></ol>');
    expect(getHTML(editor)).toContain('<ol data-resume=""><li><p>two</p></li></ol>');

    // The flag rides on the node's data-resume attribute, so it survives a
    // reload of the editor's HTML as well as the JSON the project saves.
    const reloaded = createEditor(editor.getHTML());
    caretAtText(reloaded, "two");
    expect(isOrderedListResumed(reloaded)).toBe(true);
    reloaded.destroy();

    expect(setOrderedListResume(editor, false)).toBe(true);
    expect(isOrderedListResumed(editor)).toBe(false);
    expect(getHTML(editor)).not.toContain("data-resume");
    editor.destroy();
  });

  it("drops an explicit start when the list continues", () => {
    const editor = createEditor(
      '<ol><li><p>one</p></li></ol><p>middle</p><ol start="4"><li><p>four</p></li></ol>',
    );
    caretAtText(editor, "four");
    expect(setOrderedListResume(editor, true)).toBe(true);
    expect(getHTML(editor)).toContain('<ol data-resume=""><li><p>four</p></li></ol>');
    expect(getHTML(editor)).not.toContain('start="4"');
    editor.destroy();
  });

  it("leaves a bullet list, a plain paragraph and a read-only editor alone", () => {
    const bullet = createEditor('<ol><li><p>one</p><ul><li><p>child</p></li></ul></li></ol>');
    caretAtText(bullet, "child");
    expect(canContinueOrderedList(bullet)).toBe(false);
    expect(setOrderedListResume(bullet, true)).toBe(false);

    const paragraph = createEditor("<p>plain</p>");
    paragraph.commands.setTextSelection(2);
    expect(canContinueOrderedList(paragraph)).toBe(false);
    expect(setOrderedListResume(paragraph, true)).toBe(false);

    const readOnly = createEditor('<ol><li><p>one</p></li></ol>');
    readOnly.setEditable(false);
    caretAtText(readOnly, "one");
    expect(setOrderedListResume(readOnly, true)).toBe(false);
    bullet.destroy();
    paragraph.destroy();
    readOnly.destroy();
  });

  it("keeps a continued list's tail on resume when an empty item splits it", () => {
    const editor = createEditor(
      '<ol><li><p>Alpha</p></li></ol><p>middle</p><ol data-resume=""><li><p>Gamma</p></li><li><p></p></li><li><p>Delta</p></li></ol>',
    );
    let caret = -1;
    editor.state.doc.descendants((node, pos) => {
      if (caret >= 0) return false;
      const paragraph = node.firstChild;
      if (
        node.type.name === "listItem" &&
        node.childCount === 1 &&
        paragraph?.type.name === "paragraph" &&
        paragraph.content.size === 0
      ) {
        caret = pos + 2;
        return false;
      }
      return true;
    });
    expect(caret).toBeGreaterThanOrEqual(0);
    editor.commands.setTextSelection(caret);
    expect(splitOrderedListOnEmptyItem(editor)).toBe(true);
    // Both halves continue, and neither carries a counter that would
    // override the continuation in the PDF.
    expect(getHTML(editor)).toContain('<ol data-resume=""><li><p>Gamma</p></li></ol>');
    expect(getHTML(editor)).toContain('<p></p><ol data-resume=""><li><p>Delta</p></li></ol>');
    expect(getHTML(editor)).not.toContain('start="2"');
    const latex = documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS);
    expect(latex).not.toContain("\\setcounter{enumi}");
    expect(latex.match(/\\begin\{enumerate\}\[resume\]/g)).toHaveLength(2);
    editor.destroy();
  });

  it("keeps a continued list's tail on resume when a middle item loses its number", () => {
    const editor = createEditor(
      '<p>before</p><ol><li><p>one</p></li></ol><p>middle</p><ol data-resume=""><li><p>Gamma</p></li><li><p>Delta</p></li><li><p>Epsilon</p></li></ol>',
    );
    caretAtText(editor, "Delta");
    expect(removeListItem(editor, "orderedList")).toBe(true);
    expect(getHTML(editor)).toContain("<p>Delta</p>");
    expect(getHTML(editor)).toContain('<ol data-resume=""><li><p>Epsilon</p></li></ol>');
    expect(getHTML(editor)).not.toContain('start="3"');
    const latex = documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS);
    expect(latex).not.toContain("\\setcounter{enumi}");
    editor.destroy();
  });

  it("exports the continued list with enumitem resume", () => {
    const editor = createEditor(
      "<ol><li><p>one</p></li></ol><p>middle</p><ol><li><p>two</p></li></ol>",
    );
    caretAtText(editor, "two");
    expect(setOrderedListResume(editor, true)).toBe(true);
    const latex = documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS);
    expect(latex).toContain("\\usepackage{enumitem}");
    expect(latex).toContain("\\begin{enumerate}[resume]\n\\item two\n\\end{enumerate}");
    expect(latex).not.toContain("\\setcounter{enumi}");
    editor.destroy();
  });
});

describe("a list typed as '0. '", () => {
  // qa-436: the input rule starts the <ol> at 0, which the editor numbers
  // "0.", so the export has to keep that start instead of printing a plain
  // enumerate that LaTeX numbers from 1.
  it("keeps the 0 the editor shows in the exported LaTeX", () => {
    const editor = createEditor("<p></p>");
    typeText(editor, "0. zero item");
    editor.commands.splitListItem("listItem");
    typeText(editor, "next item");
    expect(editor.getHTML()).toContain('<ol start="0">');

    const latex = documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS);
    expect(latex).toContain(
      "\\begin{enumerate}[start=0]\n\\item zero item\n\\item next item\n\\end{enumerate}",
    );
    editor.destroy();
  });
});
