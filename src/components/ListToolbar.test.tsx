// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ListResume } from "../editor/extensions";
import { isOrderedListResumed } from "../editor/listToggle";
import ListToolbar from "./ListToolbar";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
let editor: Editor;

function caretAtText(text: string) {
  let position = -1;
  editor.state.doc.descendants((node, pos) => {
    if (position < 0 && node.isText && node.text === text) position = pos + 1;
  });
  editor.commands.setTextSelection(position);
}

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  editor = new Editor({
    extensions: [StarterKit, ListResume],
    content: "<p>before</p><ol><li><p>one</p></li></ol><p>middle</p><ol><li><p>two</p></li></ol>",
  });
  caretAtText("two");
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  editor.destroy();
});

async function mount() {
  await act(async () => {
    root.render(<ListToolbar editor={editor} />);
  });
}

function button(): HTMLButtonElement {
  const element = container.querySelector<HTMLButtonElement>(
    'button[aria-label="Continue numbering"]',
  );
  if (!element) throw new Error("no continue numbering button");
  return element;
}

describe("ListToolbar", () => {
  it("keeps the label stable and reflects continuation in aria-pressed", async () => {
    await mount();
    expect(button().textContent).toBe("Continue numbering");
    expect(button().getAttribute("aria-label")).toBe("Continue numbering");
    expect(button().getAttribute("aria-pressed")).toBe("false");

    await act(async () => button().click());
    expect(isOrderedListResumed(editor)).toBe(true);
    await mount();
    expect(editor.isActive("orderedList")).toBe(true);
    expect(button().textContent).toBe("Continue numbering");
    expect(button().getAttribute("aria-label")).toBe("Continue numbering");
    expect(button().getAttribute("aria-pressed")).toBe("true");
    expect(button().title).toContain("continues");

    await act(async () => button().click());
    expect(isOrderedListResumed(editor)).toBe(false);
    await mount();
    expect(button().textContent).toBe("Continue numbering");
    expect(button().getAttribute("aria-pressed")).toBe("false");
  });
});
