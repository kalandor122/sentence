// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MATH_PALETTE } from "../lib/mathPalette";
import MathPalette from "./MathPalette";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const required: Array<{
  id: string;
  visual: string;
  latex: string;
  caretFromEnd: number;
  latexCaretFromEnd: number;
}> = [
  { id: "fraction", visual: "\\frac{\\placeholder{}}{\\placeholder{}}", latex: "\\frac{}{}", caretFromEnd: 4, latexCaretFromEnd: 3 },
  { id: "power", visual: "^{\\placeholder{}}", latex: "^{2}", caretFromEnd: 1, latexCaretFromEnd: 0 },
  { id: "superscript", visual: "^{\\placeholder{}}", latex: "^{}", caretFromEnd: 1, latexCaretFromEnd: 1 },
  { id: "subscript", visual: "_{\\placeholder{}}", latex: "_{n}", caretFromEnd: 1, latexCaretFromEnd: 0 },
  { id: "sqrt", visual: "\\sqrt{\\placeholder{}}", latex: "\\sqrt{}", caretFromEnd: 1, latexCaretFromEnd: 1 },
  { id: "cbrt", visual: "\\sqrt[3]{\\placeholder{}}", latex: "\\sqrt[3]{}", caretFromEnd: 1, latexCaretFromEnd: 1 },
  { id: "nthroot", visual: "\\sqrt[\\placeholder{}]{\\placeholder{}}", latex: "\\sqrt[]{}", caretFromEnd: 3, latexCaretFromEnd: 4 },
  { id: "abs", visual: "\\left|\\placeholder{}\\right|", latex: "\\left|\\right|", caretFromEnd: 1, latexCaretFromEnd: 7 },
  { id: "bars", visual: "\\left|\\placeholder{}\\right|", latex: "||", caretFromEnd: 1, latexCaretFromEnd: 1 },
  { id: "pi", visual: "\\pi", latex: "\\pi", caretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "theta", visual: "\\theta", latex: "\\theta", caretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "alpha", visual: "\\alpha", latex: "\\alpha", caretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "beta", visual: "\\beta", latex: "\\beta", caretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "lambda", visual: "\\lambda", latex: "\\lambda", caretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "phi", visual: "\\phi", latex: "\\phi", caretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "sigma", visual: "\\sigma", latex: "\\sigma", caretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "mu", visual: "\\mu", latex: "\\mu", caretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "infinity", visual: "\\infty", latex: "\\infty", caretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "le", visual: "\\le", latex: "\\le", caretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "ge", visual: "\\ge", latex: "\\ge", caretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "ne", visual: "\\ne", latex: "\\ne", caretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "to", visual: "\\to", latex: "\\to", caretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "times", visual: "\\times", latex: "\\times", caretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "pm", visual: "\\pm", latex: "\\pm", caretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "cdot", visual: "\\cdot", latex: "\\cdot", caretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "approx", visual: "\\approx", latex: "\\approx", caretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "sin", visual: "\\sin(\\placeholder{})", latex: "\\sin()", caretFromEnd: 1, latexCaretFromEnd: 1 },
  { id: "cos", visual: "\\cos(\\placeholder{})", latex: "\\cos()", caretFromEnd: 1, latexCaretFromEnd: 1 },
  { id: "tan", visual: "\\tan(\\placeholder{})", latex: "\\tan()", caretFromEnd: 1, latexCaretFromEnd: 1 },
  { id: "ln", visual: "\\ln(\\placeholder{})", latex: "\\ln()", caretFromEnd: 1, latexCaretFromEnd: 1 },
  { id: "log", visual: "\\log(\\placeholder{})", latex: "\\log()", caretFromEnd: 1, latexCaretFromEnd: 1 },
  { id: "log-base", visual: "\\log_{\\placeholder{}}(\\placeholder{})", latex: "\\log_{}()", caretFromEnd: 2, latexCaretFromEnd: 3 },
  { id: "exp", visual: "\\exp(\\placeholder{})", latex: "\\exp()", caretFromEnd: 1, latexCaretFromEnd: 1 },
  { id: "sum", visual: "\\sum_{\\placeholder{}}^{\\placeholder{}}\\placeholder{}", latex: "\\sum_{i=1}^{n}", caretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "prod", visual: "\\prod_{\\placeholder{}}^{\\placeholder{}}\\placeholder{}", latex: "\\prod_{k=1}^{n}", caretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "int", visual: "\\int_{\\placeholder{}}^{\\placeholder{}}\\placeholder{}", latex: "\\int_{a}^{b}", caretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "lim", visual: "\\lim_{\\placeholder{}}\\placeholder{}", latex: "\\lim_{x \\to 0}", caretFromEnd: 0, latexCaretFromEnd: 0 },
];

describe("MATH_PALETTE", () => {
  it("has the four required groups in order", () => {
    expect(MATH_PALETTE.map((group) => ({ id: group.id, title: group.title }))).toEqual([
      { id: "basics", title: "Basic" },
      { id: "symbols", title: "Symbols" },
      { id: "functions", title: "Functions" },
      { id: "structures", title: "Structures" },
    ]);
  });

  it("has every required item with exact visual/latex strings and caretFromEnd", () => {
    const items = new Map(
      MATH_PALETTE.flatMap((group) => group.items.map((item) => [item.id, item] as const)),
    );
    for (const expected of required) {
      const item = items.get(expected.id);
      expect(item, `missing palette item ${expected.id}`).toBeDefined();
      expect(item?.visual).toBe(expected.visual);
      expect(item?.latex).toBe(expected.latex);
      expect(item?.caretFromEnd).toBe(expected.caretFromEnd);
      expect(item?.latexCaretFromEnd ?? item?.caretFromEnd).toBe(expected.latexCaretFromEnd);
    }
  });

  it("gives every item a unique id, visible label, title and aria label", () => {
    const ids = MATH_PALETTE.flatMap((group) => group.items.map((item) => item.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const item of MATH_PALETTE.flatMap((group) => group.items)) {
      expect(item.label.trim().length).toBeGreaterThan(0);
      expect(item.title.trim().length).toBeGreaterThan(0);
      expect(item.ariaLabel.trim().length).toBeGreaterThan(0);
      expect(item.visual.trim().length).toBeGreaterThan(0);
    }
  });
});

describe("MathPalette", () => {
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

  async function mount(mode: "visual" | "latex", onInsert: (text: string, caretFromEnd: number) => void) {
    await act(async () => {
      root.render(<MathPalette mode={mode} onInsert={onInsert} />);
    });
  }

  async function clickButton(ariaLabel: string) {
    const button = container.querySelector<HTMLButtonElement>(
      `button[aria-label="${ariaLabel}"]`,
    );
    if (!button) throw new Error(`no button labelled ${ariaLabel}`);
    await act(async () => button.click());
  }

  it("renders every group heading and button with title and aria-label", () => {
    const html = renderToStaticMarkup(<MathPalette mode="visual" onInsert={() => {}} />);
    const host = document.createElement("div");
    host.innerHTML = html;
    const headings = Array.from(host.querySelectorAll(".math-palette-title")).map(
      (element) => element.textContent,
    );
    expect(headings).toEqual(MATH_PALETTE.map((group) => group.title));

    const buttons = Array.from(host.querySelectorAll("button"));
    expect(buttons).toHaveLength(
      MATH_PALETTE.reduce((count, group) => count + group.items.length, 0),
    );
    for (const button of buttons) {
      expect(button.getAttribute("type")).toBe("button");
      expect(button.getAttribute("aria-label")?.trim()).toBeTruthy();
      expect(button.getAttribute("title")?.trim()).toBeTruthy();
    }
    for (const item of MATH_PALETTE.flatMap((group) => group.items)) {
      const button = host.querySelector(`button[aria-label="${item.ariaLabel}"]`);
      expect(button, `missing button for ${item.id}`).not.toBeNull();
      expect(button?.getAttribute("title")).toBe(item.title);
      expect(button?.textContent).toBe(item.label);
    }
    expect(html).toContain('class="math-palette"');
    expect(html).not.toContain("Desmos");
  });

  it("inserts placeholder templates in visual mode", async () => {
    const calls: Array<[string, number]> = [];
    await mount("visual", (text, caretFromEnd) => calls.push([text, caretFromEnd]));
    await clickButton("Insert fraction");
    await clickButton("Insert nth root");
    await clickButton("Insert pi");
    await clickButton("Insert logarithm with base");
    await clickButton("Insert summation");
    expect(calls).toEqual([
      ["\\frac{\\placeholder{}}{\\placeholder{}}", 0],
      ["\\sqrt[\\placeholder{}]{\\placeholder{}}", 0],
      ["\\pi", 0],
      ["\\log_{\\placeholder{}}(\\placeholder{})", 0],
      ["\\sum_{\\placeholder{}}^{\\placeholder{}}\\placeholder{}", 0],
    ]);
  });

  it("inserts LaTeX strings in LaTeX mode", async () => {
    const calls: Array<[string, number]> = [];
    await mount("latex", (text, caretFromEnd) => calls.push([text, caretFromEnd]));
    await clickButton("Insert square root");
    await clickButton("Insert absolute value");
    await clickButton("Insert pi");
    await clickButton("Insert logarithm with base");
    await clickButton("Insert limit");
    expect(calls).toEqual([
      ["\\sqrt{}", 1],
      ["\\left|\\right|", 7],
      ["\\pi", 0],
      ["\\log_{}()", 3],
      ["\\lim_{x \\to 0}", 0],
    ]);
  });
});
