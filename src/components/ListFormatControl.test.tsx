// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ListStyle, listStyleAt } from "../editor/listStyle";
import { DEFAULT_SETTINGS } from "../lib/defaults";
import { documentToLatex } from "../lib/latex";
import type { SentenceDocument } from "../lib/types";
import ListFormatControl from "./ListFormatControl";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
let editor: Editor;

function selectText(text: string) {
  let position = -1;
  editor.state.doc.descendants((node, pos) => {
    if (position < 0 && node.isText && node.text === text) position = pos + 1;
  });
  editor.commands.setTextSelection(position);
}

function setContent(content: string, caretText: string) {
  editor.commands.setContent(content);
  selectText(caretText);
}

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  editor = new Editor({
    extensions: [StarterKit, ListStyle],
    content: "<ul><li><p>item</p></li></ul>",
  });
  selectText("item");
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  editor.destroy();
});

async function mount(version = 1) {
  await act(async () => {
    root.render(<ListFormatControl editor={editor} editorVersion={version} />);
  });
}

async function click(element: HTMLElement | null) {
  if (!element) throw new Error("nothing to click");
  await act(async () => element.click());
}

async function change(control: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(control, value);
    control.dispatchEvent(new Event("input", { bubbles: true }));
    control.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

function field(panel: HTMLElement, label: string): HTMLInputElement {
  const input = panel.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  if (!input) throw new Error(`no field labelled ${label}`);
  return input;
}

function panel(): HTMLElement {
  const dialog = document.querySelector<HTMLElement>('[role="dialog"][aria-label="List format"]');
  if (!dialog) throw new Error("no list format panel");
  return dialog;
}

describe("ListFormatControl (PAR-58)", () => {
  it("sets the list indent and label geometry from the ribbon popover", async () => {
    await mount();
    await click(container.querySelector<HTMLButtonElement>('button[aria-label="List format"]'));
    const popover = panel();
    expect([...popover.querySelectorAll("strong")].map((node) => node.textContent)).toContain(
      "Indent and label",
    );

    await change(field(popover, "Left margin (cm)"), "1.5");
    await change(field(popover, "Label gap (cm)"), "0.5");
    await change(field(popover, "Label width (cm)"), "1.2");
    await click(popover.querySelector<HTMLButtonElement>('button[aria-label="Align labels left"]'));
    expect(listStyleAt(editor)).toMatchObject({
      leftMargin: 1.5,
      labelSep: 0.5,
      labelWidth: 1.2,
      labelAlign: "left",
    });
    // Layout edits leave the popover open so several values can be set in one go.
    expect(document.querySelector('[role="dialog"][aria-label="List format"]')).not.toBeNull();

    const latex = documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS);
    expect(latex).toContain(
      "\\begin{itemize}[leftmargin=1.5cm,labelsep=0.5cm,labelwidth=1.2cm,align=left]",
    );

    const reset = [...popover.querySelectorAll<HTMLButtonElement>("button")].find(
      (button) => button.textContent === "Use defaults",
    );
    expect(reset?.classList.contains("secondary-button")).toBe(true);
    expect(reset?.classList.contains("small")).toBe(true);
    await click(reset ?? null);
    expect(listStyleAt(editor)).toMatchObject({
      leftMargin: null,
      labelSep: null,
      labelWidth: null,
      labelAlign: null,
    });
    const cleared = documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS);
    expect(cleared).not.toContain("enumitem");
    expect(cleared).toContain("\\begin{itemize}\n\\item item");
  });

  it("disables the trigger without an editor", async () => {
    await act(async () => {
      root.render(<ListFormatControl editor={null} editorVersion={0} />);
    });
    const trigger = container.querySelector<HTMLButtonElement>(
      'button[aria-label="List format"]',
    );
    expect(trigger?.disabled).toBe(true);
  });
});

describe("ListFormatControl (PAR-59)", () => {
  it("offers the multilevel format and a start value for an ordered list", async () => {
    setContent("<ol><li><p>outer</p><ol><li><p>child</p></li></ol></li></ol>", "outer");
    await mount();
    const trigger = container.querySelector<HTMLButtonElement>(
      'button[aria-label="List format"]',
    );
    if (!trigger) throw new Error("no list format trigger");
    await click(trigger);
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    if (!dialog) throw new Error("no list format panel");

    const multilevel = dialog.querySelector<HTMLButtonElement>(
      'button[aria-label="1.1, 1.2, 1.3"]',
    );
    await click(multilevel);
    const json = editor.getJSON() as SentenceDocument;
    const outer = json.content[0];
    const nested = outer?.content?.[0]?.content?.[1];
    expect(outer?.attrs?.numberFormat).toBe("multilevel");
    expect(nested?.attrs?.numberFormat).toBe("multilevel");

    await click(trigger);
    const startInput = document.querySelector<HTMLInputElement>(
      '[role="dialog"] input[aria-label="Start at"]',
    );
    if (!startInput) throw new Error("no start input");
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set;
      setter?.call(startInput, "5");
      startInput.dispatchEvent(new Event("input", { bubbles: true }));
      startInput.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect((editor.getJSON() as SentenceDocument).content[0]?.attrs?.start).toBe(5);
    expect(editor.getHTML()).toContain('start="5"');
  });
});
