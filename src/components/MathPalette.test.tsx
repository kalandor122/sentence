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
  desmos: string;
  latex: string;
  desmosCaretFromEnd: number;
  latexCaretFromEnd: number;
}> = [
  { id: "fraction", desmos: "()/()", latex: "\\frac{}{}", desmosCaretFromEnd: 4, latexCaretFromEnd: 3 },
  { id: "power", desmos: "^{}", latex: "^{2}", desmosCaretFromEnd: 1, latexCaretFromEnd: 0 },
  { id: "superscript", desmos: "^{}", latex: "^{}", desmosCaretFromEnd: 1, latexCaretFromEnd: 1 },
  { id: "subscript", desmos: "_{}", latex: "_{n}", desmosCaretFromEnd: 1, latexCaretFromEnd: 0 },
  { id: "sqrt", desmos: "sqrt()", latex: "\\sqrt{}", desmosCaretFromEnd: 1, latexCaretFromEnd: 1 },
  { id: "cbrt", desmos: "cbrt()", latex: "\\sqrt[3]{}", desmosCaretFromEnd: 1, latexCaretFromEnd: 1 },
  { id: "nthroot", desmos: "nthroot(, )", latex: "\\sqrt[]{}", desmosCaretFromEnd: 3, latexCaretFromEnd: 4 },
  { id: "abs", desmos: "abs()", latex: "\\left|\\right|", desmosCaretFromEnd: 1, latexCaretFromEnd: 7 },
  { id: "bars", desmos: "||", latex: "||", desmosCaretFromEnd: 1, latexCaretFromEnd: 1 },
  { id: "pi", desmos: "pi ", latex: "\\pi", desmosCaretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "theta", desmos: "theta ", latex: "\\theta", desmosCaretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "alpha", desmos: "alpha ", latex: "\\alpha", desmosCaretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "beta", desmos: "beta ", latex: "\\beta", desmosCaretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "lambda", desmos: "lambda ", latex: "\\lambda", desmosCaretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "phi", desmos: "phi ", latex: "\\phi", desmosCaretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "sigma", desmos: "sigma ", latex: "\\sigma", desmosCaretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "mu", desmos: "mu ", latex: "\\mu", desmosCaretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "infinity", desmos: "infinity ", latex: "\\infty", desmosCaretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "le", desmos: "<= ", latex: "\\le", desmosCaretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "ge", desmos: ">= ", latex: "\\ge", desmosCaretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "ne", desmos: "!= ", latex: "\\ne", desmosCaretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "to", desmos: "-> ", latex: "\\to", desmosCaretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "times", desmos: "× ", latex: "\\times", desmosCaretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "pm", desmos: "\\pm", latex: "\\pm", desmosCaretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "cdot", desmos: "* ", latex: "\\cdot", desmosCaretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "approx", desmos: "\\approx", latex: "\\approx", desmosCaretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "sin", desmos: "sin()", latex: "\\sin()", desmosCaretFromEnd: 1, latexCaretFromEnd: 1 },
  { id: "cos", desmos: "cos()", latex: "\\cos()", desmosCaretFromEnd: 1, latexCaretFromEnd: 1 },
  { id: "tan", desmos: "tan()", latex: "\\tan()", desmosCaretFromEnd: 1, latexCaretFromEnd: 1 },
  { id: "ln", desmos: "ln()", latex: "\\ln()", desmosCaretFromEnd: 1, latexCaretFromEnd: 1 },
  { id: "log", desmos: "log()", latex: "\\log()", desmosCaretFromEnd: 1, latexCaretFromEnd: 1 },
  { id: "log-base", desmos: "log_()", latex: "\\log_{}()", desmosCaretFromEnd: 2, latexCaretFromEnd: 3 },
  { id: "exp", desmos: "exp()", latex: "\\exp()", desmosCaretFromEnd: 1, latexCaretFromEnd: 1 },
  { id: "sum", desmos: "sum_(n=1)^10 ", latex: "\\sum_{i=1}^{n}", desmosCaretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "prod", desmos: "prod_(k=1)^n ", latex: "\\prod_{k=1}^{n}", desmosCaretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "int", desmos: "int_0^1 ", latex: "\\int_{a}^{b}", desmosCaretFromEnd: 0, latexCaretFromEnd: 0 },
  { id: "lim", desmos: "lim_(x->0) ", latex: "\\lim_{x \\to 0}", desmosCaretFromEnd: 0, latexCaretFromEnd: 0 },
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

  it("has every required item with exact desmos/latex strings and caretFromEnd", () => {
    const items = new Map(
      MATH_PALETTE.flatMap((group) => group.items.map((item) => [item.id, item] as const)),
    );
    for (const expected of required) {
      const item = items.get(expected.id);
      expect(item, `missing palette item ${expected.id}`).toBeDefined();
      expect(item?.desmos).toBe(expected.desmos);
      expect(item?.latex).toBe(expected.latex);
      expect(item?.caretFromEnd).toBe(expected.desmosCaretFromEnd);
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

  async function mount(mode: "desmos" | "latex", onInsert: (text: string, caretFromEnd: number) => void) {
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
    const html = renderToStaticMarkup(<MathPalette mode="desmos" onInsert={() => {}} />);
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
  });

  it("inserts Desmos strings in Desmos mode", async () => {
    const calls: Array<[string, number]> = [];
    await mount("desmos", (text, caretFromEnd) => calls.push([text, caretFromEnd]));
    await clickButton("Insert fraction");
    await clickButton("Insert nth root");
    await clickButton("Insert pi");
    await clickButton("Insert logarithm with base");
    await clickButton("Insert summation");
    expect(calls).toEqual([
      ["()/()", 4],
      ["nthroot(, )", 3],
      ["pi ", 0],
      ["log_()", 2],
      ["sum_(n=1)^10 ", 0],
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
