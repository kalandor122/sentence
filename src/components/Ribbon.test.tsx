// @vitest-environment jsdom
import { Editor, Node } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ParagraphSpacing, setParagraphSpacing } from "../editor/paragraphSpacing";
import { DEFAULT_SETTINGS } from "../lib/defaults";
import { documentToLatex } from "../lib/latex";
import type { ProjectSettings, RibbonTab, SectionStart, SentenceDocument } from "../lib/types";
import Ribbon from "./Ribbon";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const content = {
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "First." }] },
    { type: "paragraph", content: [{ type: "text", text: "Second." }] },
  ],
};

const originalGetClientRects = Element.prototype.getClientRects;

beforeAll(() => {
  // jsdom has no layout, so every element reports zero client rects. Modal uses
  // that to skip hidden controls, which would leave the focus trap empty.
  Element.prototype.getClientRects = function () {
    return [new DOMRect()] as unknown as DOMRectList;
  };
});

afterAll(() => {
  Element.prototype.getClientRects = originalGetClientRects;
});

let container: HTMLDivElement;
let root: Root;
let editors: Editor[];

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  editors = [];
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  for (const editor of editors) editor.destroy();
});

function makeEditor(): Editor {
  const editor = new Editor({ extensions: [StarterKit, ParagraphSpacing], content });
  editors.push(editor);
  return editor;
}

const noop = () => {};

function ribbon(
  editor: Editor | null,
  activeTab: RibbonTab,
  handlers: {
    onSettingsChange?: (patch: Partial<ProjectSettings>) => void;
    onSectionMarginsChange?: (margins: ProjectSettings["margins"]) => void;
    settings?: ProjectSettings;
    onSectionPageNumberStartChange?: (start: number | null) => void;
    sectionPageNumbering?: { index: number; start: number | null } | null;
    onSectionStartChange?: (start: SectionStart) => void;
    sectionStart?: SectionStart;
    onInsertBookmark?: () => void;
    onInsertInternalLink?: () => void;
    pendingRevisionCount?: number;
    onAcceptAllRevisions?: () => void;
    onRejectAllRevisions?: () => void;
    onOpenWordCount?: () => void;
    compiling?: boolean;
    formattingMarks?: boolean;
    onToggleFormattingMarks?: () => void;
    onPrint?: () => void;
  } = {},
): ReactNode {
  return (
    <Ribbon
      editor={editor}
      activeTab={activeTab}
      mode="visual"
      settings={handlers.settings ?? DEFAULT_SETTINGS}
      sectionMargins="normal"
      sectionPageNumbering={handlers.sectionPageNumbering ?? null}
      sectionStart={handlers.sectionStart ?? "nextPage"}
      tracking={false}
      compiling={handlers.compiling ?? false}
      pendingRevisionCount={handlers.pendingRevisionCount ?? 0}
      formattingMarks={handlers.formattingMarks ?? false}
      editorVersion={1}
      inspectorOpen={false}
      gitOpen={false}
      onTabChange={noop}
      onModeChange={noop}
      onSettingsChange={handlers.onSettingsChange ?? noop}
      onInsertImage={noop}
      onInsertIncludeFile={noop}
      onInsertMath={noop}
      onInsertCitation={noop}
      onInsertFootnote={noop}
      onInsertEndnote={noop}
      onInsertCrossReference={noop}
      onInsertIndexEntry={noop}
      onInsertDateField={noop}
      onInsertBookmark={handlers.onInsertBookmark ?? noop}
      onInsertLink={noop}
      onInsertInternalLink={handlers.onInsertInternalLink ?? noop}
      onInsertToc={noop}
      onInsertListOfFigures={noop}
      onInsertListOfTables={noop}
      onInsertPageBreak={noop}
      onInsertBreak={noop}
      onInsertSectionBreak={noop}
      onSectionMarginsChange={handlers.onSectionMarginsChange ?? noop}
      onSectionPageNumberStartChange={handlers.onSectionPageNumberStartChange ?? noop}
      onSectionStartChange={handlers.onSectionStartChange ?? noop}
      onToggleTracking={noop}
      onAcceptAllRevisions={handlers.onAcceptAllRevisions ?? noop}
      onRejectAllRevisions={handlers.onRejectAllRevisions ?? noop}
      onToggleFormattingMarks={handlers.onToggleFormattingMarks ?? noop}
      onAddComment={noop}
      onOpenGit={noop}
      onToggleInspector={noop}
      onCompile={noop}
      onCompare={noop}
      onOpenWordCount={handlers.onOpenWordCount ?? noop}
      onPrint={handlers.onPrint ?? noop}
      onExportArxiv={noop}
      onExportLatex={noop}
      onExportHtml={noop}
      onExportMarkdown={noop}
    />
  );
}

async function mount(ui: ReactNode) {
  await act(async () => root.render(ui));
}

function launcher(label: string): HTMLButtonElement {
  const button = document.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`);
  if (!button) throw new Error(`no launcher labelled ${label}`);
  return button;
}

function dialog(): HTMLElement {
  const element = document.querySelector<HTMLElement>('[role="dialog"]');
  if (!element) throw new Error("no dialog");
  return element;
}

function field(dialogElement: HTMLElement, label: string): HTMLInputElement | HTMLSelectElement {
  const wrapper = [...dialogElement.querySelectorAll("label")].find(
    (element) => element.querySelector("span")?.textContent === label,
  );
  const control = wrapper?.querySelector<HTMLInputElement | HTMLSelectElement>("input, select");
  if (!control) throw new Error(`no field labelled ${label}`);
  return control;
}

async function click(element: HTMLElement | null) {
  if (!element) throw new Error("nothing to click");
  await act(async () => element.click());
}

async function change(control: HTMLInputElement | HTMLSelectElement, value: string) {
  const prototype =
    control instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
  await act(async () => {
    setter?.call(control, value);
    control.dispatchEvent(new Event("input", { bubbles: true }));
    control.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

async function press(key: string, init: KeyboardEventInit = {}) {
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }));
  });
}

function button(dialogElement: HTMLElement, label: string): HTMLButtonElement {
  const match = [...dialogElement.querySelectorAll("button")].find(
    (element) => element.textContent === label,
  );
  if (!match) throw new Error(`no button labelled ${label}`);
  return match;
}

describe("printing from the Export tab (PAR-70)", () => {
  it("offers Print on the Export tab", async () => {
    const onPrint = vi.fn();
    await mount(ribbon(makeEditor(), "Export", { onPrint }));
    const printButton = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
      (element) => element.textContent?.trim() === "Print",
    );
    if (!printButton) throw new Error("no Print button");
    await click(printButton);
    expect(onPrint).toHaveBeenCalledTimes(1);
  });
});

describe("Export tab information (MORE-15)", () => {
  it("keeps the export subset note behind an info popover instead of a prose group", async () => {
    await mount(ribbon(makeEditor(), "Export"));
    const groupLabels = [...document.querySelectorAll(".ribbon-group > span")].map(
      (span) => span.textContent,
    );
    expect(groupLabels).not.toContain("Supported subset");
    const info = document.querySelector<HTMLButtonElement>(
      'button[aria-label="Export format details"]',
    );
    if (!info) throw new Error("no export format details button");
    await click(info);
    const panel = document.querySelector<HTMLElement>(
      '[role="dialog"][aria-label="Export format details"]',
    );
    expect(panel?.parentElement).toBe(document.body);
    expect(panel?.textContent).toMatch(/Headings, paragraphs/);
  });
});

describe("two-row ribbon layout and pinned Compile (UX-01)", () => {
  it("lays Home out in two rows with Styles before Tabs and Links", async () => {
    await mount(ribbon(makeEditor(), "Home"));
    const rows = [...document.querySelectorAll(".ribbon-content > .ribbon-row")];
    expect(rows).toHaveLength(2);
    const rowLabels = rows.map((row) =>
      [...row.querySelectorAll(":scope > .ribbon-group > span")].map((span) => span.textContent),
    );
    expect(rowLabels[0]).toContain("Styles");
    expect(rowLabels[1]).toEqual(expect.arrayContaining(["Paragraph", "Tabs", "Links"]));
    const labels = [...document.querySelectorAll(".ribbon-group > span")].map(
      (span) => span.textContent,
    );
    expect(labels.indexOf("Styles")).toBeLessThan(labels.indexOf("Tabs"));
    expect(labels.indexOf("Styles")).toBeLessThan(labels.indexOf("Links"));
  });

  it("pins one Compile button in the ribbon header on every tab", async () => {
    const tabs: RibbonTab[] = [
      "Export",
      "Home",
      "Insert",
      "Layout",
      "References",
      "Review",
      "Paper",
      "View",
      "Git",
    ];
    for (const tab of tabs) {
      await mount(ribbon(makeEditor(), tab));
      const header = document.querySelector(".ribbon-header");
      const content = document.querySelector(".ribbon-content");
      const buttons = [...document.querySelectorAll<HTMLButtonElement>(".compile-button")];
      expect(buttons).toHaveLength(1);
      expect(header?.contains(buttons[0])).toBe(true);
      expect(content?.contains(buttons[0])).toBe(false);
      expect(buttons[0].textContent?.trim()).toBe("Compile");
      expect(buttons[0].title).toBe("Compile PDF");
    }
  });

  it("disables Compile and reports Typesetting while compiling", async () => {
    await mount(ribbon(makeEditor(), "Home", { compiling: true }));
    const compile = document.querySelector<HTMLButtonElement>(".ribbon-compile");
    if (!compile) throw new Error("no Compile button");
    expect(compile.disabled).toBe(true);
    expect(compile.textContent).toContain("Typesetting…");
    expect(compile.getAttribute("aria-busy")).toBe("true");
  });

  it("portals colour palettes to the viewport outside the tab content", async () => {
    await mount(ribbon(makeEditor(), "Home"));
    const trigger = document.querySelector<HTMLButtonElement>(
      '.color-menu button[aria-haspopup="menu"]',
    );
    if (!trigger) throw new Error("no colour trigger");
    await click(trigger);
    const popover = document.querySelector<HTMLElement>(".color-popover");
    if (!popover) throw new Error("no colour popover");
    expect(popover.parentElement).toBe(document.body);
    expect(popover.style.position).toBe("fixed");
    expect(document.querySelector(".ribbon-content")?.contains(popover)).toBe(false);
    const backdrop = document.querySelector<HTMLElement>(".color-backdrop");
    await click(backdrop);
    expect(document.querySelector(".color-popover")).toBeNull();
  });
});

describe("Insert and Layout group taxonomy (CORE-10/CORE-11)", () => {
  it("groups Insert commands by intent", async () => {
    await mount(ribbon(makeEditor(), "Insert"));
    const groupLabels = [...document.querySelectorAll(".ribbon-group > span")].map(
      (span) => span.textContent,
    );
    expect(groupLabels).toContain("Illustrations");
    expect(groupLabels).toContain("Symbols");
    expect(groupLabels).not.toContain("Media");
    expect(groupLabels).not.toContain("Special characters");
    expect(groupLabels.filter((label) => label === "Symbols")).toHaveLength(1);
    const textGroup = [...document.querySelectorAll(".ribbon-group")].find(
      (group) => group.querySelector(":scope > span")?.textContent === "Text",
    );
    expect(textGroup?.querySelector('[aria-label="Insert text from file"]')).not.toBeNull();
    expect(textGroup?.querySelector('[aria-label="Drop cap lines"]')).not.toBeNull();
    expect(textGroup?.querySelector('button span')?.textContent).toBe("Date & time");
  });

  it("labels Layout columns and text flow unambiguously", async () => {
    await mount(ribbon(makeEditor(), "Layout"));
    const groupLabels = [...document.querySelectorAll(".ribbon-group > span")].map(
      (span) => span.textContent,
    );
    expect(groupLabels).toContain("Columns");
    expect(groupLabels).toContain("Text flow");
    expect(groupLabels).not.toContain("Hyphenation");
    const columnsSelect = document.querySelector<HTMLSelectElement>(
      'select[aria-label="Columns"]',
    );
    expect(
      columnsSelect?.closest(".ribbon-group")?.querySelector(":scope > span")?.textContent,
    ).toBe("Columns");
    const justify = document.querySelector<HTMLSelectElement>(
      'select[aria-label="Justification"]',
    );
    expect(justify?.closest(".ribbon-group")?.querySelector(":scope > span")?.textContent).toBe(
      "Text flow",
    );
  });
});

describe("ribbon group dialog launchers (PAR-26)", () => {
  it("opens the Paragraph dialog, traps focus and closes with Esc", async () => {
    await mount(ribbon(makeEditor(), "Home"));
    const trigger = launcher("Paragraph settings");
    trigger.focus();
    await click(trigger);

    const panel = dialog();
    expect(panel.querySelector("h2")?.textContent).toBe("Paragraph");
    expect(panel.contains(document.activeElement)).toBe(true);

    // Tab is trapped: the last control wraps to the first, Shift+Tab back.
    const focusable = [...panel.querySelectorAll<HTMLElement>("button, input, select")].filter(
      (element) => !element.hasAttribute("disabled"),
    );
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    last.focus();
    await press("Tab");
    expect(document.activeElement).toBe(first);
    first.focus();
    await press("Tab", { shiftKey: true });
    expect(document.activeElement).toBe(last);

    await press("Escape");
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("opens the Page Setup dialog from the Layout group and cancels without writing settings", async () => {
    const onSettingsChange = vi.fn();
    const onSectionMarginsChange = vi.fn();
    await mount(ribbon(null, "Layout", { onSettingsChange, onSectionMarginsChange }));

    await click(launcher("Page setup settings"));
    const panel = dialog();
    expect(panel.querySelector("h2")?.textContent).toBe("Page Setup");

    await change(field(panel, "Paper size"), "letterpaper");
    await change(field(panel, "Margins"), "wide");
    await click(button(panel, "Cancel"));

    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(onSettingsChange).not.toHaveBeenCalled();
    expect(onSectionMarginsChange).not.toHaveBeenCalled();
  });

  it("edits header, footer and watermark settings in the Page Setup dialog", async () => {
    const onSettingsChange = vi.fn();
    await mount(ribbon(null, "Layout", { onSettingsChange }));
    await click(launcher("Page setup settings"));
    const panel = dialog();
    await change(field(panel, "Header distance"), "40");
    await change(field(panel, "Footer distance"), "45");
    await change(field(panel, "Watermark text"), "DRAFT");
    await change(field(panel, "Watermark scale"), "2");
    await change(field(panel, "Watermark colour"), "red");
    await click(button(panel, "OK"));
    expect(onSettingsChange).toHaveBeenCalledWith({
      headerDistance: 40,
      footerDistance: 45,
      watermark: "DRAFT",
      watermarkScale: 2,
      watermarkColor: "red",
    });
  });

  it("sets a later section's page number restart from the Insert tab", async () => {
    const onSectionPageNumberStartChange = vi.fn();
    await mount(
      ribbon(makeEditor(), "Insert", {
        onSectionPageNumberStartChange,
        sectionPageNumbering: { index: 1, start: null },
      }),
    );
    await click(launcher("Section page numbering"));
    const select = document.querySelector<HTMLSelectElement>(
      '[aria-label="Page numbering in this section"]',
    );
    if (!select) throw new Error("no section numbering select");
    expect(select.value).toBe("continue");
    expect(
      document.querySelector<HTMLInputElement>('[aria-label="Section page number start"]')
        ?.disabled,
    ).toBe(true);
    await change(select, "restart");
    expect(onSectionPageNumberStartChange).toHaveBeenLastCalledWith(1);
    await press("Escape");

    await mount(
      ribbon(makeEditor(), "Insert", {
        onSectionPageNumberStartChange,
        sectionPageNumbering: { index: 1, start: 1 },
      }),
    );
    await click(launcher("Section page numbering"));
    const valueInput = document.querySelector<HTMLInputElement>(
      '[aria-label="Section page number start"]',
    );
    if (!valueInput) throw new Error("no section page start input");
    expect(valueInput.disabled).toBe(false);
    await change(valueInput, "3");
    expect(onSectionPageNumberStartChange).toHaveBeenLastCalledWith(3);
    await press("Escape");

    await mount(
      ribbon(makeEditor(), "Insert", {
        onSectionPageNumberStartChange,
        sectionPageNumbering: { index: 0, start: null },
      }),
    );
    await click(launcher("Section page numbering"));
    expect(
      document.querySelector<HTMLSelectElement>(
        '[aria-label="Page numbering in this section"]',
      )?.disabled,
    ).toBe(true);
  });

  it("writes Space before from the Paragraph dialog exactly as the inline control does", async () => {
    const dialogEditor = makeEditor();
    const inlineEditor = makeEditor();
    dialogEditor.commands.selectAll();
    inlineEditor.commands.selectAll();

    await mount(ribbon(dialogEditor, "Home"));
    await click(launcher("Paragraph settings"));
    const panel = dialog();
    await change(field(panel, "Space before (pt)"), "18");
    await click(button(panel, "OK"));

    // The inline control and the dialog both call setParagraphSpacing.
    setParagraphSpacing(inlineEditor, { spaceBefore: 18 });

    const fromDialog = documentToLatex(dialogEditor.getJSON() as SentenceDocument, DEFAULT_SETTINGS);
    const fromInline = documentToLatex(inlineEditor.getJSON() as SentenceDocument, DEFAULT_SETTINGS);
    expect(fromDialog).toBe(fromInline);
    expect(fromDialog).toContain("\\vspace*{18.0pt}");
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("leaves the .tex byte-identical when the Paragraph dialog is cancelled", async () => {
    const editor = makeEditor();
    editor.commands.selectAll();
    const before = documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS);

    await mount(ribbon(editor, "Home"));
    await click(launcher("Paragraph settings"));
    const panel = dialog();
    await change(field(panel, "Space before (pt)"), "24");
    await click(button(panel, "Cancel"));

    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS)).toBe(before);
  });
});

describe("Paragraph dialog: Indents and Spacing tab", () => {
  it("groups Indentation, Spacing and Alignment in Word's order and gates dependent controls", async () => {
    await mount(ribbon(makeEditor(), "Home"));
    await click(launcher("Paragraph settings"));
    const panel = dialog();

    const titles = [...panel.querySelectorAll(".dialog-section-title")].map(
      (heading) => heading.textContent,
    );
    expect(titles).toEqual(["Indentation", "Spacing", "Alignment"]);

    const by = field(panel, "By (cm)") as HTMLInputElement;
    const at = field(panel, "At") as HTMLInputElement;
    expect(by.disabled).toBe(true);
    expect(at.disabled).toBe(true);

    await change(field(panel, "Special"), "firstLine");
    expect(by.disabled).toBe(false);
    await change(field(panel, "Line spacing"), "multiple");
    expect(at.disabled).toBe(false);

    await press("Escape");
  });

  it("writes the full tab through the paragraph attributes and round-trips the .tex", async () => {
    const editor = makeEditor();
    editor.commands.selectAll();
    await mount(ribbon(editor, "Home"));
    await click(launcher("Paragraph settings"));
    const panel = dialog();
    await change(field(panel, "Left (cm)"), "2");
    await change(field(panel, "Special"), "firstLine");
    await change(field(panel, "By (cm)"), "1");
    await change(field(panel, "Line spacing"), "1.5");
    await click(button(panel, "OK"));

    const attrs = editor.getJSON().content?.[0]?.attrs;
    expect(attrs).toMatchObject({
      leftIndent: 2,
      specialIndent: "firstLine",
      specialIndentBy: 1,
      lineSpacing: 1.5,
    });
    const latex = documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS);
    expect(latex).toContain("\\usepackage{changepage}");
    expect(latex).toContain("\\begin{adjustwidth}{2cm}{0cm}");
    expect(latex).toContain("{\\linespread{1.5}\\selectfont\\setlength{\\parindent}{1cm}");
  });

  it("writes only the changed field on OK and leaves the .tex untouched on Cancel", async () => {
    const editor = makeEditor();
    editor.commands.selectAll();
    setParagraphSpacing(editor, { leftIndent: 2 });
    const before = documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS);

    await mount(ribbon(editor, "Home"));
    await click(launcher("Paragraph settings"));
    await change(field(dialog(), "Right (cm)"), "1.5");
    await click(button(dialog(), "Cancel"));
    expect(documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS)).toBe(before);

    await click(launcher("Paragraph settings"));
    await change(field(dialog(), "Right (cm)"), "1.5");
    await click(button(dialog(), "OK"));
    const attrs = editor.getJSON().content?.[0]?.attrs;
    expect(attrs?.leftIndent).toBe(2);
    expect(attrs?.rightIndent).toBe(1.5);
    expect(attrs?.specialIndent ?? null).toBeNull();
    expect(attrs?.lineSpacing ?? null).toBeNull();
  });
});

describe("footnote numbering controls (PAR-32)", () => {
  it("changes the marker format and per-page restart from the References tab", async () => {
    const onSettingsChange = vi.fn();
    await mount(ribbon(makeEditor(), "References", { onSettingsChange }));
    const format = document.querySelector<HTMLSelectElement>(
      '[aria-label="Footnote number format"]',
    );
    const restart = document.querySelector<HTMLSelectElement>(
      '[aria-label="Footnote number restart"]',
    );
    if (!format || !restart) throw new Error("no footnote numbering controls");
    expect(format.value).toBe("arabic");
    expect(restart.value).toBe("continuous");

    await change(format, "lower-alpha");
    await change(restart, "eachPage");
    expect(onSettingsChange).toHaveBeenCalledWith({ footnoteNumberFormat: "lower-alpha" });
    expect(onSettingsChange).toHaveBeenCalledWith({ footnoteNumberRestart: "eachPage" });
  });
});

describe("caption number controls (PAR-31)", () => {
  it("reports figure and table format and start changes to settings", async () => {
    const onSettingsChange = vi.fn();
    await mount(ribbon(makeEditor(), "References", { onSettingsChange }));
    const settingsButton = document.querySelector<HTMLButtonElement>(
      'button[aria-label="Caption settings"]',
    );
    if (!settingsButton) throw new Error("no Caption settings button");
    await click(settingsButton);
    const control = (label: string) => {
      const element = document.querySelector<HTMLInputElement | HTMLSelectElement>(
        `[aria-label="${label}"]`,
      );
      if (!element) throw new Error(`no control labelled ${label}`);
      return element;
    };

    await change(control("Figure caption number format"), "upper-roman");
    expect(onSettingsChange).toHaveBeenLastCalledWith({ figureNumberFormat: "upper-roman" });
    await change(control("Table caption number format"), "lower-alpha");
    expect(onSettingsChange).toHaveBeenLastCalledWith({ tableNumberFormat: "lower-alpha" });
    await change(control("Figure caption number start"), "4");
    expect(onSettingsChange).toHaveBeenLastCalledWith({ figureNumberStart: 4 });
    await change(control("Table caption number start"), "2");
    expect(onSettingsChange).toHaveBeenLastCalledWith({ tableNumberStart: 2 });
  });
});

describe("Section start control (PAR-40)", () => {
  const SectionBreakStub = Node.create({
    name: "sectionBreak",
    group: "block",
    atom: true,
    renderHTML() {
      return ["div", { "data-section-break": "" }];
    },
  });

  it("lists the start choices and disables them before a section boundary", async () => {
    await mount(ribbon(makeEditor(), "Layout"));
    const select = document.querySelector<HTMLSelectElement>('select[aria-label="Section start"]');
    expect(select).not.toBeNull();
    expect([...select!.options].map((option) => option.value)).toEqual([
      "nextPage",
      "continuous",
      "odd",
      "even",
    ]);
    expect(select!.disabled).toBe(true);

    const editor = new Editor({
      extensions: [StarterKit, ParagraphSpacing, SectionBreakStub],
      content: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "Before." }] },
          { type: "sectionBreak" },
          { type: "paragraph", content: [{ type: "text", text: "After." }] },
        ],
      },
    });
    editors.push(editor);
    editor.commands.setTextSelection(1);
    await mount(ribbon(editor, "Layout"));
    const firstSectionSelect =
      document.querySelector<HTMLSelectElement>('select[aria-label="Section start"]');
    expect(firstSectionSelect!.disabled).toBe(true);
  });

  it("reports the chosen start for the section after the caret", async () => {
    const editor = new Editor({
      extensions: [StarterKit, ParagraphSpacing, SectionBreakStub],
      content: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "Before." }] },
          { type: "sectionBreak" },
          { type: "paragraph", content: [{ type: "text", text: "After." }] },
        ],
      },
    });
    editors.push(editor);
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);
    const onSectionStartChange = vi.fn();
    await mount(
      ribbon(editor, "Layout", { sectionStart: "odd", onSectionStartChange }),
    );
    const select = document.querySelector<HTMLSelectElement>('select[aria-label="Section start"]')!;
    expect(select.disabled).toBe(false);
    expect(select.value).toBe("odd");
    await change(select, "even");
    expect(onSectionStartChange).toHaveBeenCalledWith("even");
  });
});

describe("Insert ▸ Symbol palette (PAR-41)", () => {
  it("inserts a chosen symbol and exports its LaTeX command", async () => {
    const editor = makeEditor();
    await mount(ribbon(editor, "Insert"));
    const trigger = launcher("Symbols palette");
    await click(trigger);
    const panel = dialog();
    const choice = panel.querySelector<HTMLButtonElement>(
      '[aria-label="Insert right arrow"]',
    );
    expect(choice?.textContent).toBe("→");
    expect(choice?.title).toContain("\\textrightarrow");
    await click(choice);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(editor.getText()).toContain("→");
    expect(
      documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS),
    ).toContain("\\textrightarrow{}");
  });

  it("offers special characters in the same Symbols palette", async () => {
    const editor = makeEditor();
    await mount(ribbon(editor, "Insert"));
    await click(launcher("Symbols palette"));
    const choice = dialog().querySelector<HTMLButtonElement>('[aria-label="Em dash"]');
    if (!choice) throw new Error("no Em dash choice");
    await click(choice);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(editor.getText()).toContain("\u2014");
    expect(
      documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS),
    ).toContain("---");
  });
});

describe("bookmark commands on the Insert tab (PAR-36)", () => {
  it("wires the Bookmark and Internal link ribbon buttons", async () => {
    let bookmarks = 0;
    let internalLinks = 0;
    await mount(
      ribbon(makeEditor(), "Insert", {
        onInsertBookmark: () => {
          bookmarks += 1;
        },
        onInsertInternalLink: () => {
          internalLinks += 1;
        },
      }),
    );
    const commands = [...document.querySelectorAll<HTMLButtonElement>(".ribbon-command")];
    const bookmarkButton = commands.find(
      (candidate) => candidate.querySelector("span")?.textContent === "Bookmark",
    );
    const internalLinkButton = commands.find(
      (candidate) => candidate.querySelector("span")?.textContent === "Internal link",
    );
    expect(bookmarkButton).toBeDefined();
    expect(internalLinkButton).toBeDefined();
    await click(bookmarkButton ?? null);
    await click(internalLinkButton ?? null);
    expect(bookmarks).toBe(1);
    expect(internalLinks).toBe(1);
  });
});

describe("accept and reject all tracked changes on the Review tab (PAR-63)", () => {
  const command = (label: string) =>
    [...document.querySelectorAll<HTMLButtonElement>(".ribbon-command")].find(
      (candidate) => candidate.querySelector("span")?.textContent === label,
    );

  it("disables Accept all and Reject all when there is nothing to review", async () => {
    await mount(ribbon(makeEditor(), "Review", { pendingRevisionCount: 0 }));
    expect(command("Accept all")?.disabled).toBe(true);
    expect(command("Reject all")?.disabled).toBe(true);
  });

  it("wires Accept all and Reject all to the review actions", async () => {
    const onAcceptAllRevisions = vi.fn();
    const onRejectAllRevisions = vi.fn();
    await mount(
      ribbon(makeEditor(), "Review", {
        pendingRevisionCount: 2,
        onAcceptAllRevisions,
        onRejectAllRevisions,
      }),
    );
    const accept = command("Accept all");
    const reject = command("Reject all");
    expect(accept?.disabled).toBe(false);
    expect(reject?.disabled).toBe(false);
    await click(accept ?? null);
    await click(reject ?? null);
    expect(onAcceptAllRevisions).toHaveBeenCalledTimes(1);
    expect(onRejectAllRevisions).toHaveBeenCalledTimes(1);
  });
});

describe("Review ▸ Word count (PAR-65)", () => {
  it("opens the statistics dialog from the Review tab without touching the export", async () => {
    const editor = makeEditor();
    editor.commands.selectAll();
    const before = documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS);
    let opened = 0;
    await mount(
      ribbon(editor, "Review", {
        onOpenWordCount: () => {
          opened += 1;
        },
      }),
    );
    const commands = [...document.querySelectorAll<HTMLButtonElement>(".ribbon-command")];
    const wordCount = commands.find(
      (candidate) => candidate.querySelector("span")?.textContent === "Word count",
    );
    expect(wordCount).toBeDefined();
    expect(wordCount?.getAttribute("aria-haspopup")).toBe("dialog");
    await click(wordCount ?? null);
    expect(opened).toBe(1);
    expect(documentToLatex(editor.getJSON() as SentenceDocument, DEFAULT_SETTINGS)).toBe(before);
  });
});

describe("formatting marks toggle (PAR-69)", () => {
  it("offers the pilcrow toggle on the Home and View tabs", async () => {
    let toggles = 0;
    await mount(
      ribbon(makeEditor(), "Home", {
        formattingMarks: true,
        onToggleFormattingMarks: () => {
          toggles += 1;
        },
      }),
    );
    const homeButton = document.querySelector<HTMLButtonElement>(
      '[aria-label="Show formatting marks"]',
    );
    expect(homeButton?.getAttribute("aria-pressed")).toBe("true");
    await click(homeButton);
    expect(toggles).toBe(1);

    await mount(ribbon(makeEditor(), "View", { formattingMarks: false }));
    const viewButton = document.querySelector<HTMLButtonElement>(
      '[aria-label="Show formatting marks"]',
    );
    expect(viewButton?.getAttribute("aria-pressed")).toBe("false");
  });

  it("gives Paragraph formatting a distinct icon from Show formatting marks", async () => {
    await mount(ribbon(makeEditor(), "Home"));
    const marks = document.querySelector('[aria-label="Show formatting marks"] svg');
    const paragraph = document.querySelector('[aria-label="Paragraph formatting"] svg');
    expect(marks).not.toBeNull();
    expect(paragraph).not.toBeNull();
    expect(paragraph?.getAttribute("class")).not.toContain("lucide-pilcrow");
    expect(marks?.innerHTML).not.toBe(paragraph?.innerHTML);
  });
});

describe("table of contents depth and title controls (PAR-30)", () => {
  it("edits the contents depth and title from the References tab", async () => {
    const onSettingsChange = vi.fn();
    await mount(ribbon(makeEditor(), "References", { onSettingsChange }));
    await click(launcher("Table of contents settings"));
    const depth = document.querySelector<HTMLSelectElement>('[aria-label="Contents depth"]');
    expect(depth?.value).toBe("3");
    await change(depth!, "1");
    expect(onSettingsChange).toHaveBeenLastCalledWith({ tocDepth: 1 });
    const title = document.querySelector<HTMLInputElement>('[aria-label="Contents title"]');
    expect(title?.value).toBe("");
    await change(title!, "Contents of Paper");
    expect(onSettingsChange).toHaveBeenLastCalledWith({ tocTitle: "Contents of Paper" });
  });

  it("shows the untouched class default for a report", async () => {
    await mount(
      ribbon(makeEditor(), "References", {
        settings: { ...DEFAULT_SETTINGS, documentClass: "report" },
      }),
    );
    await click(launcher("Table of contents settings"));
    expect(
      document.querySelector<HTMLSelectElement>('[aria-label="Contents depth"]')?.value,
    ).toBe("2");
  });
});
