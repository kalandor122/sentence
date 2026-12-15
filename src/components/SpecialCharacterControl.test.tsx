// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { documentToLatex } from "../lib/latex";
import { DEFAULT_SETTINGS } from "../lib/defaults";
import type { SentenceDocument } from "../lib/types";
import SpecialCharacterControl from "./SpecialCharacterControl";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
let editor: Editor;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  editor = new Editor({
    extensions: [StarterKit],
    content: {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Start " }] },
      ],
    },
  });
  editor.commands.focus("end");
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  editor.destroy();
});

async function mount(disabled = false) {
  await act(async () => {
    root.render(<SpecialCharacterControl editor={editor} disabled={disabled} />);
  });
}

async function click(element: HTMLElement | null) {
  if (!element) throw new Error("nothing to click");
  await act(async () => element.click());
}

describe("SpecialCharacterControl (PAR-42)", () => {
  it("inserts every special character from the ribbon popover", async () => {
    await mount();
    const trigger = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Special characters"]',
    );
    if (!trigger) throw new Error("no special characters trigger");
    await click(trigger);
    const panel = document.querySelector<HTMLElement>('[role="dialog"]');
    if (!panel) throw new Error("no special characters panel");

    const labels = [...panel.querySelectorAll<HTMLButtonElement>("button")].map((button) =>
      button.getAttribute("aria-label"),
    );
    expect(labels).toEqual([
      "Em dash",
      "En dash",
      "Non-breaking space",
      "Non-breaking hyphen",
      "Optional hyphen",
    ]);
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Em dash");

    for (const label of ["Em dash", "En dash", "Non-breaking space", "Non-breaking hyphen", "Optional hyphen"]) {
      if (!document.querySelector('[role="dialog"]')) await click(trigger);
      const choice = document.querySelector<HTMLButtonElement>(
        `[role="dialog"] button[aria-label="${label}"]`,
      );
      await click(choice);
    }

    const text = editor.getText();
    expect(text).toContain("\u2014\u2013\u00a0\u2011\u00ad");
    const latex = documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS);
    expect(latex).toContain(String.raw`Start ---{}--~\mbox{-}\-`);
  });

  it("traps Tab in the popover and returns focus to the trigger", async () => {
    await mount();
    const trigger = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Special characters"]',
    );
    if (!trigger) throw new Error("no special characters trigger");
    await click(trigger);
    let panel = document.querySelector<HTMLElement>('[role="dialog"]');
    if (!panel) throw new Error("no special characters panel");
    let choices = [...panel.querySelectorAll<HTMLButtonElement>("button")];
    const last = choices[choices.length - 1];
    last.focus();
    await act(async () => {
      last.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }),
      );
    });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);

    await click(trigger);
    panel = document.querySelector<HTMLElement>('[role="dialog"]');
    if (!panel) throw new Error("no special characters panel");
    choices = [...panel.querySelectorAll<HTMLButtonElement>("button")];
    const first = choices[0];
    first.focus();
    await act(async () => {
      first.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Tab",
          shiftKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("disables the trigger without an editor", async () => {
    await act(async () => {
      root.render(<SpecialCharacterControl editor={null} />);
    });
    const trigger = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Special characters"]',
    );
    expect(trigger?.disabled).toBe(true);
  });
});
