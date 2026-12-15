// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import { TableKit } from "@tiptap/extension-table";
import StarterKit from "@tiptap/starter-kit";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CaptionTable, CaptionTableCell, CaptionTableHeader } from "../editor/table";
import TableToolbar from "./TableToolbar";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
let editor: Editor;

function cell(header: boolean) {
  return { type: header ? "tableHeader" : "tableCell", content: [{ type: "paragraph" }] };
}

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  editor = new Editor({
    extensions: [
      StarterKit,
      TableKit.configure({ table: false, tableCell: false, tableHeader: false }),
      CaptionTable,
      CaptionTableCell,
      CaptionTableHeader,
    ],
    content: {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            { type: "tableRow", content: [cell(true), cell(true)] },
            { type: "tableRow", content: [cell(false), cell(false)] },
          ],
        },
      ],
    },
  });
  editor.commands.setTextSelection(2);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  editor.destroy();
});

async function mount() {
  await act(async () => {
    root.render(<TableToolbar editor={editor} />);
  });
}

async function click(element: Element | null) {
  if (!element) throw new Error("nothing to click");
  await act(async () => {
    (element as HTMLElement).click();
  });
}

async function setValue(
  element: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null,
  value: string,
) {
  if (!element) throw new Error("no control");
  const proto =
    element instanceof HTMLSelectElement
      ? HTMLSelectElement.prototype
      : element instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  await act(async () => {
    setter?.call(element, value);
    element.dispatchEvent(
      new Event(element instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }),
    );
  });
}

function panel(label: string): HTMLElement {
  const dialog = document.querySelector<HTMLElement>(
    `[role="dialog"][aria-label="${label}"]`,
  );
  if (!dialog) throw new Error(`no ${label} panel`);
  return dialog;
}

describe("TableToolbar groups and options", () => {
  it("labels the table and cell alignment triplets and keeps Delete table in the toolbar", async () => {
    await mount();
    const tableAlign = container.querySelector('[role="group"][aria-label="Table alignment"]');
    const cellAlign = container.querySelector('[role="group"][aria-label="Cell alignment"]');
    expect(tableAlign?.querySelector(".table-toolbar-label")?.textContent).toBe("Table");
    expect(cellAlign?.querySelector(".table-toolbar-label")?.textContent).toBe("Cell");
    expect(tableAlign?.querySelector('button[aria-label="Align table left"]')).not.toBeNull();
    expect(cellAlign?.querySelector('button[aria-label="Align cell left"]')).not.toBeNull();

    const structure = container.querySelector('[role="group"][aria-label="Table structure"]');
    const deleteTable = structure?.querySelector<HTMLButtonElement>(
      'button[aria-label="Delete table"]',
    );
    expect(deleteTable).not.toBeNull();
    expect(deleteTable?.disabled).toBe(false);
    // The five metadata fields live in their popover, not inline in the toolbar.
    expect(container.querySelector('input[aria-label="Table caption"]')).toBeNull();
  });

  it("keeps borders and header shading in the Table design popover", async () => {
    await mount();
    await click(container.querySelector('button[aria-label="Table design"]'));
    const popover = panel("Table design");
    const borders = popover.querySelector<HTMLSelectElement>('select[aria-label="Table borders"]');
    expect(document.activeElement).toBe(borders);

    await setValue(borders, "booktabs");
    expect(editor.getAttributes("table").borders).toBe("booktabs");

    await click(popover.querySelector('button[aria-label="Shade header"]'));
    expect(editor.getAttributes("table").headerShade).toBe(true);
    expect(document.querySelector('[role="dialog"][aria-label="Table design"]')).not.toBeNull();

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(document.querySelector('[role="dialog"][aria-label="Table design"]')).toBeNull();
    expect(document.activeElement).toBe(
      container.querySelector('button[aria-label="Table design"]'),
    );
  });

  it("edits caption, label and source in the Table properties popover", async () => {
    await mount();
    await click(container.querySelector('button[aria-label="Table properties"]'));
    const popover = panel("Table properties");
    expect(document.activeElement).toBe(
      popover.querySelector('input[aria-label="Table caption label"]'),
    );

    await setValue(
      popover.querySelector('input[aria-label="Table caption label"]'),
      "Táblázat",
    );
    expect(editor.getAttributes("table").captionLabel).toBe("Táblázat");

    await setValue(
      popover.querySelector('input[aria-label="Table reference key"]'),
      "tab:results",
    );
    expect(editor.getAttributes("table").label).toBe("tab:results");

    await setValue(
      popover.querySelector('input[aria-label="Table source"]'),
      "Source: own research.",
    );
    expect(editor.getAttributes("table").source).toBe("Source: own research.");

    await setValue(
      popover.querySelector('textarea[aria-label="Table notes"]'),
      "First note.\nSecond note.",
    );
    expect(editor.getAttributes("table").notes).toEqual(["First note.", "Second note."]);

    await setValue(popover.querySelector('input[aria-label="Table caption"]'), "Results");
    expect(editor.getAttributes("table").caption).toBe("Results");
  });
});
