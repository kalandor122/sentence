// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TabStops, setTabStops, tabStopsAt } from "../editor/tabStops";
import TabStopsControl from "./TabStopsControl";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
let editor: Editor;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  editor = new Editor({
    extensions: [StarterKit, TabStops],
    content: {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Start" }] }],
    },
  });
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  editor.destroy();
});

async function mount() {
  await act(async () => {
    root.render(<TabStopsControl editor={editor} disabled={false} />);
  });
}

async function click(element: HTMLElement | null) {
  if (!element) throw new Error("nothing to click");
  await act(async () => element.click());
}

async function setInput(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

async function setSelect(select: HTMLSelectElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(select, value);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

async function openDialog() {
  const trigger = [...container.querySelectorAll<HTMLButtonElement>("button")].find((button) =>
    button.textContent?.includes("Tab stops"),
  );
  await click(trigger ?? null);
  const dialog = document.querySelector<HTMLElement>(".modal");
  if (!dialog) throw new Error("no tab stops dialog");
  return dialog;
}

describe("TabStopsControl (UX-DIALOGS-07)", () => {
  it("lays out each stop as one row and saves edits", async () => {
    await mount();
    const dialog = await openDialog();
    expect(dialog.textContent).toContain("No tab stops yet.");

    const add = [...dialog.querySelectorAll<HTMLButtonElement>("button")].find((button) =>
      button.textContent?.includes("Add tab stop"),
    );
    await click(add ?? null);
    const headers = [...dialog.querySelectorAll(".tab-stops-header span")].map(
      (span) => span.textContent,
    );
    expect(headers).toEqual(["Position (cm)", "Alignment", "Leader", ""]);
    expect(dialog.querySelectorAll(".tab-stop-row")).toHaveLength(1);
    expect(dialog.querySelector(".dialog-row")).toBeNull();

    const position = dialog.querySelector<HTMLInputElement>(
      'input[aria-label="Tab stop 1 position (cm)"]',
    );
    const alignment = dialog.querySelector<HTMLSelectElement>(
      'select[aria-label="Tab stop 1 alignment"]',
    );
    const leader = dialog.querySelector<HTMLSelectElement>(
      'select[aria-label="Tab stop 1 leader"]',
    );
    if (!position || !alignment || !leader) throw new Error("missing stop controls");
    expect(position.value).toBe("2");
    await setInput(position, "3.5");
    await setSelect(alignment, "center");
    await setSelect(leader, "dot");
    await click(dialog.querySelector<HTMLButtonElement>(".primary-button"));
    expect(tabStopsAt(editor)).toEqual([{ position: 3.5, alignment: "center", leader: "dot" }]);
  });

  it("labels Remove buttons per stop and renumbers after removing one", async () => {
    setTabStops(editor, [
      { position: 2, alignment: "left", leader: "none" },
      { position: 4, alignment: "right", leader: "dot" },
    ]);
    await mount();
    const dialog = await openDialog();
    const removeLabels = () =>
      [...dialog.querySelectorAll<HTMLButtonElement>(".tab-stop-row button")].map((button) =>
        button.getAttribute("aria-label"),
      );
    expect(removeLabels()).toEqual(["Remove tab stop 1", "Remove tab stop 2"]);
    await click(dialog.querySelector<HTMLButtonElement>('button[aria-label="Remove tab stop 1"]'));
    expect(dialog.querySelectorAll(".tab-stop-row")).toHaveLength(1);
    expect(removeLabels()).toEqual(["Remove tab stop 1"]);
    await click(dialog.querySelector<HTMLButtonElement>(".primary-button"));
    expect(tabStopsAt(editor)).toEqual([{ position: 4, alignment: "right", leader: "dot" }]);
  });
});
