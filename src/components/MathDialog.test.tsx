// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import MathDialog, { type MathSubmitOptions } from "./MathDialog";
import {
  autoPairEdit,
  insertAtSelection,
  replaceSuggestion,
  suggestionWordAtCaret,
} from "./mathInputHelpers";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function render(
  latex: string,
  display = false,
  options: { numbered?: boolean; label?: string; environment?: string } = {},
) {
  return renderToStaticMarkup(
    <MathDialog
      open
      display={display}
      environment={options.environment}
      initialLatex={latex}
      initialNumbered={options.numbered}
      initialLabel={options.label}
      onClose={() => {}}
      onSubmit={() => {}}
    />,
  );
}

function primaryButton(html: string): string {
  const button = html.match(/<button class="primary-button"[^>]*>[^<]*<\/button>/);
  if (!button) throw new Error("no primary button in dialog");
  return button[0];
}

function markup(html: string): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = html;
  return host;
}

describe("MathDialog", () => {
  it("accepts literal text containing the marker used to report render errors", () => {
    for (const html of [render("\\text{katex-error}"), render("\\text{katex-error}", true)]) {
      // The preview renders the formula, as text rather than KaTeX's error span.
      expect(html).toContain('<span class="katex"');
      expect(html).not.toContain('class="katex-error"');
      expect(html).not.toContain('aria-invalid="true"');
      expect(html).not.toContain("This LaTeX could not be rendered");
      expect(primaryButton(html)).not.toContain("disabled");
    }
  });

  it("still blocks input that KaTeX cannot render", () => {
    const html = render("\\frac{");
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain("This LaTeX could not be rendered");
    expect(primaryButton(html)).toContain("disabled");
  });

  it("offers numbering and a label for a display equation only", () => {
    const unnumbered = render("E = mc^2", true);
    expect(unnumbered).toContain("Number this equation");
    expect(unnumbered).not.toContain("eq:energy");

    const numbered = render("E = mc^2", true, { numbered: true, label: "eq:energy" });
    expect(numbered).toContain("Number this equation");
    expect(numbered).toContain("eq:energy");
    expect(numbered).toMatch(/type="checkbox" checked=""/);
    expect(primaryButton(numbered)).not.toContain("disabled");

    const inline = render("E = mc^2", false);
    expect(inline).not.toContain("Number this equation");
  });
});

describe("MathDialog Desmos mode", () => {
  it("renders the mode segmented control with aria-pressed and defaults new equations to Desmos", () => {
    const host = markup(render(""));
    const group = host.querySelector('[role="group"][aria-label="Math input mode"]');
    expect(group).not.toBeNull();
    const desmos = [...host.querySelectorAll("button")].find((button) => button.textContent === "Desmos");
    const latex = [...host.querySelectorAll("button")].find((button) => button.textContent === "LaTeX");
    expect(desmos?.getAttribute("aria-pressed")).toBe("true");
    expect(latex?.getAttribute("aria-pressed")).toBe("false");
    expect(desmos?.hasAttribute("disabled")).toBe(false);
    const field = host.querySelector("textarea");
    expect(field?.getAttribute("aria-label")).toBe("Desmos-style math");
    expect(field?.getAttribute("placeholder")).toBe("sqrt(x^2 + 1) / 2 <= pi");
    expect(host.textContent).toContain("Desmos-style math");
    expect(host.querySelector("details.math-typing-help")).not.toBeNull();
  });

  it("opens lossless existing equations in Desmos and non-lossless ones in LaTeX", () => {
    const lossless = markup(render("E = mc^2"));
    const losslessDesmos = [...lossless.querySelectorAll("button")].find(
      (button) => button.textContent === "Desmos",
    );
    expect(losslessDesmos?.getAttribute("aria-pressed")).toBe("true");
    expect(lossless.querySelector("textarea")?.getAttribute("aria-label")).toBe("Desmos-style math");

    const raw = markup(render("\\text{katex-error}"));
    const rawDesmos = [...raw.querySelectorAll("button")].find(
      (button) => button.textContent === "Desmos",
    );
    const rawLatex = [...raw.querySelectorAll("button")].find(
      (button) => button.textContent === "LaTeX",
    );
    expect(rawDesmos?.getAttribute("aria-pressed")).toBe("false");
    expect(rawLatex?.getAttribute("aria-pressed")).toBe("true");
    expect(raw.querySelector("textarea")?.getAttribute("aria-label")).toBe("LaTeX source");
    expect(raw.querySelector("textarea")?.getAttribute("placeholder")).toBe(
      "\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}",
    );
    expect(raw.querySelector("details.math-typing-help")).toBeNull();
  });

  it("forces LaTeX mode and disables Desmos for environment blocks", () => {
    const host = markup(render("x^2", true, { environment: "align" }));
    const desmos = [...host.querySelectorAll("button")].find((button) => button.textContent === "Desmos");
    const latex = [...host.querySelectorAll("button")].find((button) => button.textContent === "LaTeX");
    expect(desmos?.getAttribute("aria-pressed")).toBe("false");
    expect(desmos?.hasAttribute("disabled")).toBe(true);
    expect(desmos?.getAttribute("title")).toBe("Environment blocks use LaTeX source");
    expect(latex?.getAttribute("aria-pressed")).toBe("true");
    expect(latex?.hasAttribute("disabled")).toBe(false);
    expect(host.querySelector("textarea")?.getAttribute("aria-label")).toBe("LaTeX source");
    expect(host.querySelector("details.math-typing-help")).toBeNull();
  });

  it("lists the Desmos shortcuts in a details element in Desmos mode", () => {
    const host = markup(render(""));
    const help = host.querySelector("details.math-typing-help");
    expect(help).not.toBeNull();
    expect(help?.querySelector("summary")?.textContent).toBe("Desmos-style shortcuts");
    const shortcuts = [...(help?.querySelectorAll("code") ?? [])].map((code) => code.textContent);
    for (const shortcut of [
      "sqrt(",
      "cbrt(",
      "nthroot(n, x)",
      "x^2",
      "x_1 or x1",
      "a/b",
      "frac(a, b)",
      "abs(x) or |x|",
      "pi",
      "theta",
      "<=",
      ">=",
      "->",
      "!=",
      "sin(",
      "ln(",
      "log_2(x)",
      "sum_(n=1)^10",
      "int_0^1",
      "lim_(x->0)",
    ]) {
      expect(shortcuts).toContain(shortcut);
    }
    expect(help?.textContent).toContain("\\frac{1}{2}");
    expect(help?.textContent).toContain("also works in Desmos mode");
  });

  it("renders conversion notices as a non-blocking status line", () => {
    const html = render("foo(x)");
    const host = markup(html);
    const notice = host.querySelector('.math-notice[role="status"]');
    expect(notice?.textContent).toContain('Unknown word "foo" treated as variables');
    expect(primaryButton(html)).not.toContain("disabled");
  });
});

describe("mathInputHelpers", () => {
  it("extracts the word immediately before the caret", () => {
    expect(suggestionWordAtCaret("2sqr", 4)).toEqual({ word: "sqr", start: 1 });
    expect(suggestionWordAtCaret("sqr + 1", 2)).toEqual({ word: "sq", start: 0 });
    expect(suggestionWordAtCaret("x1", 2)).toEqual({ word: "", start: 2 });
    expect(suggestionWordAtCaret("co", 0)).toEqual({ word: "", start: 0 });
  });

  it("replaces the typed word range and keeps text after the caret", () => {
    expect(replaceSuggestion("2sq + 1", 1, 3, "sqrt(")).toEqual({
      text: "2sqrt( + 1",
      caret: 6,
    });
    expect(replaceSuggestion("pi", 0, 2, "pi ")).toEqual({ text: "pi ", caret: 3 });
  });

  it("inserts palette text with caretFromEnd", () => {
    expect(insertAtSelection("", 0, 0, "()/()", 4)).toEqual({ text: "()/()", caret: 1 });
    expect(insertAtSelection("x", 1, 1, "^{}", 1)).toEqual({ text: "x^{}", caret: 3 });
    expect(insertAtSelection("abc", 0, 1, "|", 0)).toEqual({ text: "|bc", caret: 1 });
    expect(insertAtSelection("", 0, 0, "\\frac{}{}", 3)).toEqual({
      text: "\\frac{}{}",
      caret: 6,
    });
  });

  it("auto-pairs opening delimiters on a collapsed caret", () => {
    expect(autoPairEdit("", 0, 0, "(")).toEqual({ text: "()", caret: 1 });
    expect(autoPairEdit("", 0, 0, "{")).toEqual({ text: "{}", caret: 1 });
    expect(autoPairEdit("", 0, 0, "|")).toEqual({ text: "||", caret: 1 });
    expect(autoPairEdit("sin", 3, 3, "(")).toEqual({ text: "sin()", caret: 4 });
    expect(autoPairEdit("a+b", 1, 1, "{")).toEqual({ text: "a{}+b", caret: 2 });
  });

  it("skips over a matching closer when the caret sits before it", () => {
    expect(autoPairEdit("()", 1, 1, ")")).toEqual({ text: "()", caret: 2 });
    expect(autoPairEdit("{}", 1, 1, "}")).toEqual({ text: "{}", caret: 2 });
    expect(autoPairEdit("||", 1, 1, "|")).toEqual({ text: "||", caret: 2 });
    expect(autoPairEdit("()", 0, 0, ")")).toBeNull();
    expect(autoPairEdit("{x}", 2, 2, "}")).toEqual({ text: "{x}", caret: 3 });
  });

  it("deletes an empty pair with Backspace", () => {
    expect(autoPairEdit("()", 1, 1, "Backspace")).toEqual({ text: "", caret: 0 });
    expect(autoPairEdit("{}", 1, 1, "Backspace")).toEqual({ text: "", caret: 0 });
    expect(autoPairEdit("||", 1, 1, "Backspace")).toEqual({ text: "", caret: 0 });
    expect(autoPairEdit("a()b", 2, 2, "Backspace")).toEqual({ text: "ab", caret: 1 });
    expect(autoPairEdit("()", 2, 2, "Backspace")).toBeNull();
    expect(autoPairEdit("xy", 1, 1, "Backspace")).toBeNull();
  });

  it("does not auto-pair or delete when a selection is active or the key is unrelated", () => {
    expect(autoPairEdit("x", 0, 1, "(")).toBeNull();
    expect(autoPairEdit("()", 0, 2, "Backspace")).toBeNull();
    expect(autoPairEdit("x", 1, 1, "a")).toBeNull();
    expect(autoPairEdit("x", 1, 1, "ArrowLeft")).toBeNull();
  });
});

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

async function mountDialog(
  options: {
    initialLatex?: string;
    display?: boolean;
    environment?: string;
    initialNumbered?: boolean;
    initialLabel?: string;
    onClose?: () => void;
    onSubmit?: (latex: string, options: MathSubmitOptions) => void;
  } = {},
) {
  await act(async () => {
    root.render(
      <MathDialog
        open
        display={options.display ?? false}
        environment={options.environment ?? ""}
        initialLatex={options.initialLatex ?? ""}
        initialNumbered={options.initialNumbered}
        initialLabel={options.initialLabel}
        onClose={options.onClose ?? (() => {})}
        onSubmit={options.onSubmit ?? (() => {})}
      />,
    );
  });
}

function textarea(): HTMLTextAreaElement {
  const element = container.querySelector<HTMLTextAreaElement>("textarea");
  if (!element) throw new Error("no textarea in dialog");
  return element;
}

function modeButton(label: string): HTMLButtonElement {
  const button = [...container.querySelectorAll<HTMLButtonElement>(".math-mode-switch button")].find(
    (candidate) => candidate.textContent === label,
  );
  if (!button) throw new Error(`no ${label} mode button`);
  return button;
}

function primary(): HTMLButtonElement {
  const button = container.querySelector<HTMLButtonElement>("button.primary-button");
  if (!button) throw new Error("no primary button in dialog");
  return button;
}

async function click(element: HTMLElement | null) {
  if (!element) throw new Error("nothing to click");
  await act(async () => element.click());
}

async function typeInto(input: HTMLTextAreaElement, value: string, caret = value.length) {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(input, value);
    input.setSelectionRange(caret, caret);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function press(input: HTMLElement, key: string, init: KeyboardEventInit = {}) {
  let event!: KeyboardEvent;
  await act(async () => {
    event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
    input.dispatchEvent(event);
  });
  return event;
}

async function flushCaret() {
  await act(async () => {
    await new Promise<void>((resolve) => {
      if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(() => resolve());
      } else {
        setTimeout(resolve, 0);
      }
    });
  });
}

describe("MathDialog interactions", () => {
  it("renders the converted preview for Desmos input", async () => {
    await mountDialog();
    const input = textarea();
    await typeInto(input, "1/2");
    const preview = container.querySelector(".math-preview");
    expect(preview?.querySelector(".katex")).not.toBeNull();
    expect(preview?.innerHTML).toContain("mfrac");
    expect(container.querySelector('[role="listbox"]')).toBeNull();
  });

  it("submits converted LaTeX from Desmos mode", async () => {
    const submitted: Array<{ latex: string; options: MathSubmitOptions }> = [];
    await mountDialog({
      onSubmit: (latex, options) => submitted.push({ latex, options }),
    });
    await typeInto(textarea(), "1/2");
    await click(primary());
    expect(submitted).toEqual([
      { latex: "\\frac{1}{2}", options: { numbered: false, label: "" } },
    ]);
  });

  it("submits raw LaTeX byte-identically in LaTeX mode", async () => {
    const submitted: Array<{ latex: string; options: MathSubmitOptions }> = [];
    await mountDialog({
      initialLatex: "\\alpha \\, \\beta",
      onSubmit: (latex, options) => submitted.push({ latex, options }),
    });
    expect(modeButton("LaTeX").getAttribute("aria-pressed")).toBe("true");
    expect(textarea().value).toBe("\\alpha \\, \\beta");
    await click(primary());
    expect(submitted).toEqual([
      { latex: "\\alpha \\, \\beta", options: { numbered: false, label: "" } },
    ]);
  });

  it("switches modes by converting the field and placing the caret at the end", async () => {
    await mountDialog();
    const input = textarea();
    await typeInto(input, "1/2");
    await click(modeButton("LaTeX"));
    expect(modeButton("LaTeX").getAttribute("aria-pressed")).toBe("true");
    expect(input.value).toBe("\\frac{1}{2}");
    expect(input.getAttribute("aria-label")).toBe("LaTeX source");
    await flushCaret();
    expect(input.selectionStart).toBe(input.value.length);

    await click(modeButton("Desmos"));
    expect(modeButton("Desmos").getAttribute("aria-pressed")).toBe("true");
    expect(input.value).toBe("(1)/(2)");
    expect(input.getAttribute("aria-label")).toBe("Desmos-style math");
  });

  it("stays in LaTeX mode with a status notice when the lossless guard fails", async () => {
    const submitted: Array<{ latex: string; options: MathSubmitOptions }> = [];
    let closed = 0;
    await mountDialog({
      initialLatex: "\\alpha \\, \\beta",
      onClose: () => {
        closed += 1;
      },
      onSubmit: (latex, options) => submitted.push({ latex, options }),
    });
    const input = textarea();
    await click(modeButton("Desmos"));
    expect(modeButton("LaTeX").getAttribute("aria-pressed")).toBe("true");
    expect(modeButton("Desmos").getAttribute("aria-pressed")).toBe("false");
    expect(input.value).toBe("\\alpha \\, \\beta");
    const notice = container.querySelector('.math-notice[role="status"]');
    expect(notice?.textContent).toBe(
      "That LaTeX can't be represented in Desmos-style input yet; staying in LaTeX mode.",
    );
    expect(primary().disabled).toBe(false);
    await click(primary());
    expect(closed).toBe(1);
    expect(submitted).toEqual([
      { latex: "\\alpha \\, \\beta", options: { numbered: false, label: "" } },
    ]);
  });

  it("shows suggestions, moves with arrows and accepts with Enter", async () => {
    let closed = 0;
    await mountDialog({
      onClose: () => {
        closed += 1;
      },
    });
    const input = textarea();
    await typeInto(input, "co");
    const listbox = container.querySelector('[role="listbox"][aria-label="Math commands"]');
    expect(listbox).not.toBeNull();
    const names = [...(listbox?.querySelectorAll('[role="option"]') ?? [])].map(
      (option) => option.querySelector(".math-suggestion-name")?.textContent,
    );
    expect(names).toEqual(["cos", "cosh", "cot", "coth"]);
    const first = listbox?.querySelector<HTMLElement>('[role="option"]');
    expect(first?.getAttribute("aria-selected")).toBe("true");
    expect(first?.querySelector(".math-suggestion-detail")?.textContent).toBe("cosine");

    await press(input, "ArrowDown");
    const options = [...(listbox?.querySelectorAll('[role="option"]') ?? [])];
    expect(options[0]?.getAttribute("aria-selected")).toBe("false");
    expect(options[1]?.getAttribute("aria-selected")).toBe("true");

    const enter = await press(input, "Enter");
    expect(enter.defaultPrevented).toBe(true);
    expect(input.value).toBe("cosh(");
    expect(container.querySelector('[role="listbox"]')).toBeNull();
    await flushCaret();
    expect(input.selectionStart).toBe(5);
    expect(closed).toBe(0);
  });

  it("replaces only the word before the caret and keeps trailing text", async () => {
    await mountDialog();
    const input = textarea();
    await typeInto(input, "sq + 1", 2);
    expect(container.querySelector('[role="listbox"]')).not.toBeNull();
    await press(input, "Enter");
    expect(input.value).toBe("sqrt( + 1");
    await flushCaret();
    expect(input.selectionStart).toBe(5);
  });

  it("accepts a suggestion with Tab and with the mouse", async () => {
    await mountDialog();
    const input = textarea();
    await typeInto(input, "sq");
    const tab = await press(input, "Tab");
    expect(tab.defaultPrevented).toBe(true);
    expect(input.value).toBe("sqrt(");

    await typeInto(input, "");
    await typeInto(input, "co");
    const option = container.querySelector<HTMLElement>('[role="option"]');
    expect(option?.querySelector(".math-suggestion-name")?.textContent).toBe("cos");
    const mouseDown = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    await act(async () => {
      option?.dispatchEvent(mouseDown);
      option?.click();
    });
    expect(mouseDown.defaultPrevented).toBe(true);
    expect(input.value).toBe("cos(");
    expect(container.querySelector('[role="listbox"]')).toBeNull();
  });

  it("closes suggestions on Escape without closing the dialog and reopens on a new word", async () => {
    let closed = 0;
    await mountDialog({
      onClose: () => {
        closed += 1;
      },
    });
    const input = textarea();
    await typeInto(input, "co");
    expect(container.querySelector('[role="listbox"]')).not.toBeNull();
    const escape = await press(input, "Escape");
    expect(escape.defaultPrevented).toBe(true);
    expect(closed).toBe(0);
    expect(container.querySelector('[role="listbox"]')).toBeNull();
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();

    await typeInto(input, "cos");
    expect(container.querySelector('[role="listbox"]')).not.toBeNull();
  });

  it("closes suggestions on blur", async () => {
    await mountDialog();
    const input = textarea();
    await typeInto(input, "co");
    expect(container.querySelector('[role="listbox"]')).not.toBeNull();
    await act(async () => {
      input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    });
    expect(container.querySelector('[role="listbox"]')).toBeNull();
  });

  it("auto-pairs (), {} and | in Desmos mode", async () => {
    await mountDialog();
    const input = textarea();
    input.setSelectionRange(0, 0);
    await press(input, "(");
    expect(input.value).toBe("()");
    await flushCaret();
    expect(input.selectionStart).toBe(1);

    await press(input, ")");
    expect(input.value).toBe("()");
    await flushCaret();
    expect(input.selectionStart).toBe(2);

    await press(input, "{");
    expect(input.value).toBe("(){}");
    await flushCaret();
    expect(input.selectionStart).toBe(3);

    await press(input, "Backspace");
    expect(input.value).toBe("()");
    await flushCaret();
    expect(input.selectionStart).toBe(2);

    await press(input, "|");
    expect(input.value).toBe("()||");
    await flushCaret();
    expect(input.selectionStart).toBe(3);

    await press(input, "|");
    expect(input.value).toBe("()||");
    await flushCaret();
    expect(input.selectionStart).toBe(4);
  });

  it("inserts palette snippets with caretFromEnd in the active mode", async () => {
    await mountDialog();
    const input = textarea();
    input.focus();
    input.setSelectionRange(0, 0);
    await click(container.querySelector<HTMLButtonElement>('button[aria-label="Insert fraction"]'));
    expect(input.value).toBe("()/()");
    await flushCaret();
    expect(input.selectionStart).toBe(1);
  });

  it("inserts LaTeX palette strings with their caret offset in LaTeX mode", async () => {
    await mountDialog({ initialLatex: "\\alpha \\, \\beta" });
    const input = textarea();
    const before = input.value;
    input.focus();
    input.setSelectionRange(before.length, before.length);
    await click(container.querySelector<HTMLButtonElement>('button[aria-label="Insert square root"]'));
    expect(input.value).toBe(`${before}\\sqrt{}`);
    await flushCaret();
    expect(input.selectionStart).toBe(before.length + 6);
  });
});
