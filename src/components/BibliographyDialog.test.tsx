// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BibliographyDraft } from "../lib/bibliography";
import BibliographyDialog from "./BibliographyDialog";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TYPES = ["article", "book", "inproceedings", "incollection", "phdthesis", "misc"];

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

async function mount(
  options: {
    entry?: Parameters<typeof BibliographyDialog>[0]["entry"];
    onSave?: (draft: BibliographyDraft) => void;
  } = {},
) {
  await act(async () => {
    root.render(
      <BibliographyDialog
        open
        entry={options.entry ?? null}
        existingKeys={[]}
        onClose={() => {}}
        onSave={options.onSave ?? (() => {})}
      />,
    );
  });
  const dialog = document.querySelector<HTMLElement>(".modal");
  if (!dialog) throw new Error("no bibliography dialog");
  return dialog;
}

function typeSelect(dialog: HTMLElement): HTMLSelectElement {
  const select = dialog.querySelector<HTMLSelectElement>("form select");
  if (!select) throw new Error("no type select");
  return select;
}

function optionValues(select: HTMLSelectElement): string[] {
  return [...select.querySelectorAll("option")].map((option) => option.value);
}

describe("BibliographyDialog (UX-DIALOGS-21)", () => {
  it("offers the six BibTeX entry types as a real select and saves the choice", async () => {
    const onSave = vi.fn();
    const dialog = await mount({ onSave });
    const select = typeSelect(dialog);
    expect(optionValues(select)).toEqual(TYPES);
    expect(select.value).toBe("article");

    const setSelect = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
    await act(async () => {
      setSelect?.call(select, "book");
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(select.value).toBe("book");

    const keyInput = dialog.querySelector<HTMLInputElement>('input[placeholder="einstein1905"]');
    const setInput = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    if (!keyInput) throw new Error("no key input");
    await act(async () => {
      setInput?.call(keyInput, "lovelace1843");
      keyInput.dispatchEvent(new Event("input", { bubbles: true }));
      keyInput.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const form = dialog.querySelector<HTMLFormElement>("form");
    await act(async () => {
      form?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ key: "lovelace1843", type: "book" }));
  });

  it("keeps an existing nonstandard type selectable and visible", async () => {
    const dialog = await mount({
      entry: {
        key: "knuth1984",
        type: "techreport",
        author: "Donald Knuth",
        year: "1984",
        title: "Literate Programming",
        fields: [],
        start: 0,
        end: 0,
        raw: "",
      },
    });
    const select = typeSelect(dialog);
    expect(select.value).toBe("techreport");
    expect(optionValues(select)).toEqual([...TYPES, "techreport"]);
  });
});
