// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ProjectImage } from "../editor/extensions";
import ImageToolbar from "./ImageToolbar";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
let editor: Editor | null;

function imageEditor(attrs: Record<string, unknown>): Editor {
  return new Editor({
    extensions: [StarterKit, ProjectImage],
    content: {
      type: "doc",
      content: [
        {
          type: "image",
          attrs: { src: "asset://probe.png", path: "assets/images/probe.png", ...attrs },
        },
      ],
    },
  });
}

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  editor?.destroy();
  editor = null;
});

async function mount(instance: Editor) {
  editor = instance;
  editor.commands.setNodeSelection(0);
  await act(async () => {
    root.render(<ImageToolbar editor={editor} columns="one" />);
  });
}

function cropInput(label: string): HTMLInputElement {
  const element = container.querySelector<HTMLInputElement>(`[aria-label="${label}"]`);
  if (!element) throw new Error(`no input labelled ${label}`);
  return element;
}

async function typeCrop(label: string, value: string) {
  await act(async () => {
    const input = cropInput(label);
    input.focus();
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.blur();
  });
}

describe("ImageToolbar crop", () => {
  it("shows percentages and writes big-point offsets", async () => {
    await mount(imageEditor({ naturalWidth: 100, naturalHeight: 100 }));
    expect(cropInput("Crop left percent").value).toBe("0");

    await typeCrop("Crop left percent", "20");
    expect(editor?.getAttributes("image").cropLeft).toBe(20);

    await typeCrop("Crop top percent", "10");
    expect(editor?.getAttributes("image").cropTop).toBe(10);

    // Clearing a field removes that side of the crop again.
    await typeCrop("Crop left percent", "");
    expect(editor?.getAttributes("image").cropLeft).toBeNull();
  });

  it("keeps at least one percent of the axis for the opposite side", async () => {
    await mount(
      imageEditor({ naturalWidth: 100, naturalHeight: 100, cropLeft: 60 }),
    );
    // The right field may take 39% of the 100px picture: 60% is already gone.
    expect(cropInput("Crop right percent").max).toBe("39");
    await typeCrop("Crop right percent", "90");
    expect(editor?.getAttributes("image").cropRight).toBe(39);
  });

  it("says why crop is unavailable when the picture's size is unknown", async () => {
    await mount(imageEditor({}));
    expect(container.textContent).toContain("Crop needs the picture's size");
    expect(container.querySelector('[aria-label="Crop left percent"]')).toBeNull();
  });
});
