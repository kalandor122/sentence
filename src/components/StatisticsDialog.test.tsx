// @vitest-environment jsdom
import { useState } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../lib/defaults";
import { documentStatistics, documentToLatex } from "../lib/latex";
import type { SentenceDocument } from "../lib/types";
import StatisticsDialog from "./StatisticsDialog";
import StatusBar from "./StatusBar";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const originalGetClientRects = Element.prototype.getClientRects;

beforeAll(() => {
  Element.prototype.getClientRects = function () {
    return [new DOMRect()] as unknown as DOMRectList;
  };
});

afterAll(() => {
  Element.prototype.getClientRects = originalGetClientRects;
});

const documentContent: SentenceDocument = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [{ type: "text", text: "One two three four five." }],
    },
  ],
};
const settings = { ...DEFAULT_SETTINGS, title: "" };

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

describe("Word Count dialog (PAR-65)", () => {
  it("opens from the status bar, shows reading time and leaves the .tex unchanged", async () => {
    const before = documentToLatex(documentContent, settings);
    const statistics = documentStatistics(documentContent, settings);

    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <StatusBar
            words={statistics.words}
            pages={statistics.pages}
            mode="visual"
            branch="main"
            tracking={false}
            zoom={100}
            zoomSetting={{ mode: "custom", percent: 100 }}
            compileState="idle"
            onZoomChange={() => {}}
            onZoomStep={() => {}}
            onModeChange={() => {}}
            onOpenWordCount={() => setOpen(true)}
          />
          <StatisticsDialog
            open={open}
            statistics={statistics}
            onClose={() => setOpen(false)}
          />
        </>
      );
    }

    await act(async () => root.render(<Harness />));
    expect(document.querySelector('[role="dialog"]')).toBeNull();

    const trigger = document.querySelector<HTMLButtonElement>(".status-words");
    expect(trigger).not.toBeNull();
    expect(trigger?.textContent).toBe("5 words");
    expect(trigger?.getAttribute("aria-haspopup")).toBe("dialog");

    await act(async () => trigger?.click());
    const panel = document.querySelector<HTMLElement>('[role="dialog"]');
    expect(panel).not.toBeNull();
    expect(panel?.querySelector("h2")?.textContent).toBe("Word Count");
    const text = panel?.textContent ?? "";
    expect(text).toContain("Pages");
    expect(text).toContain("Words");
    expect(text).toContain("Characters (no spaces)");
    expect(text).toContain("Characters (with spaces)");
    expect(text).toContain("Reading time");
    expect(text).toMatch(/1 minute/);
    expect(documentToLatex(documentContent, settings)).toBe(before);

    await act(async () => {
      panel?.querySelector<HTMLButtonElement>(".primary-button")?.click();
    });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
});
