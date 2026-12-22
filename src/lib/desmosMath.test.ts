import katex from "katex";
import { describe, expect, it } from "vitest";
import {
  desmosSuggestions,
  desmosToLatex,
  isLosslessDesmos,
  latexToDesmos,
  normalizeLatexForCompare,
} from "./desmosMath";

const CORPUS: Array<[string, string]> = [
  ["x + 1", "x + 1"],
  ["x+1", "x + 1"],
  ["2x + 3y", "2x + 3y"],
  ["2 pi", "2\\pi"],
  ["pi x", "\\pi x"],
  ["pi(x+1)", "\\pi(x + 1)"],
  ["theta", "\\theta"],
  ["alpha beta", "\\alpha\\beta"],
  ["x^2", "x^{2}"],
  ["x^2 + 1", "x^{2} + 1"],
  ["2^10", "2^{10}"],
  ["x^(n+1)", "x^{n + 1}"],
  ["x^{n+1}", "x^{n + 1}"],
  ["x^2y", "x^{2y}"],
  ["x^2 y", "x^{2}y"],
  ["x^-1", "x^{-1}"],
  ["x_1", "x_{1}"],
  ["x1", "x_{1}"],
  ["x12", "x_{12}"],
  ["2x1", "2x_{1}"],
  ["pi2", "\\pi2"],
  ["x_1^2", "x_{1}^{2}"],
  ["log_2(x)", "\\log_{2}(x)"],
  ["log(x)", "\\log(x)"],
  ["ln(x)", "\\ln(x)"],
  ["exp(x)", "\\exp(x)"],
  ["sin(x)", "\\sin(x)"],
  ["sin x", "\\sin(x)"],
  ["sin^2(x)", "\\sin^{2}(x)"],
  ["sin^-1(x)", "\\sin^{-1}(x)"],
  ["arcsin(x)", "\\arcsin(x)"],
  ["abs(x)", "\\left|x\\right|"],
  ["|x - 1|", "|x - 1|"],
  ["sqrt(x^2 + 1)", "\\sqrt{x^{2} + 1}"],
  ["sqrt 2", "\\sqrt{2}"],
  ["sqrt(2", "\\sqrt{2}"],
  ["sqrt", "\\sqrt{}"],
  ["cbrt(8)", "\\sqrt[3]{8}"],
  ["nthroot(3, x)", "\\sqrt[3]{x}"],
  ["floor(x)", "\\lfloor x \\rfloor"],
  ["ceil(x)", "\\lceil x \\rceil"],
  ["round(x)", "\\operatorname{round}(x)"],
  ["min(a, b)", "\\min(a, b)"],
  ["gcd(a, b)", "\\gcd(a, b)"],
  ["mod(a, b)", "a \\bmod b"],
  ["frac(1, x + 1)", "\\frac{1}{x + 1}"],
  ["1/2", "\\frac{1}{2}"],
  ["(a + b)/c", "\\frac{a + b}{c}"],
  ["a/(b + c)", "\\frac{a}{b + c}"],
  ["2x/3", "\\frac{2x}{3}"],
  ["1/2x", "\\frac{1}{2x}"],
  ["1/2 x", "\\frac{1}{2} x"],
  ["x^2/4", "\\frac{x^{2}}{4}"],
  ["a/b/c", "\\frac{\\frac{a}{b}}{c}"],
  ["1/", "\\frac{1}{}"],
  ["-x/2", "\\frac{-x}{2}"],
  ["sin(x)/x", "\\frac{\\sin(x)}{x}"],
  ["1/(1 + 1/x)", "\\frac{1}{1 + \\frac{1}{x}}"],
  ["(1/2)", "(\\frac{1}{2})"],
  ["x*(y+1)", "x \\cdot (y + 1)"],
  ["2 * x", "2 \\cdot x"],
  ["2 × x", "2 \\times x"],
  ["x <= 1", "x \\le 1"],
  ["x >= 1", "x \\ge 1"],
  ["x -> 0", "x \\to 0"],
  ["x -> 0^+", "x \\to 0^{+}"],
  ["x != 0", "x \\ne 0"],
  ["x = 2", "x = 2"],
  ["a < b", "a < b"],
  ["sum_(n=1)^10 n^2", "\\sum_{n=1}^{10} n^{2}"],
  ["sum n^2", "\\sum n^{2}"],
  ["int_0^1 x^2 dx", "\\int_{0}^{1} x^{2} dx"],
  ["prod_(k=1)^n k", "\\prod_{k=1}^{n} k"],
  ["lim_(x->0) sin(x)/x", "\\lim_{x \\to 0} \\frac{\\sin(x)}{x}"],
  ["\\frac{1}{2}", "\\frac{1}{2}"],
  ["\\frac{1}{2} + sqrt(4)", "\\frac{1}{2} + \\sqrt{4}"],
  ["\\sqrt[3]{x}", "\\sqrt[3]{x}"],
  ["\\alpha + beta", "\\alpha + \\beta"],
  ["\\text{hello}", "\\text{hello}"],
  ["50%", "50\\%"],
  ["5!", "5!"],
  ["f'(x)", "f'(x)"],
  ["foo(x)", "foo(x)"],
  ["(x + 1", "(x + 1)"],
  ["x +", "x +"],
];

const PARTIALS = [
  "sqrt(2",
  "sqrt",
  "1/",
  "(x + 1",
  "x +",
  "\\mathbf{",
  "x^",
  "x_",
  "/x",
  "|x",
];

function renders(latex: string): void {
  expect(() =>
    katex.renderToString(latex, { throwOnError: true, strict: false }),
  ).not.toThrow();
}

describe("desmosToLatex corpus", () => {
  it.each(CORPUS)("converts %j to %j", (input, expected) => {
    expect(desmosToLatex(input).latex).toBe(expected);
  });

  it("returns empty for empty and whitespace-only input", () => {
    expect(desmosToLatex("")).toEqual({ latex: "", notices: [] });
    expect(desmosToLatex("   \t ")).toEqual({ latex: "", notices: [] });
  });

  it("adds a notice for unknown words", () => {
    const result = desmosToLatex("foo(x)");
    expect(result.latex).toBe("foo(x)");
    expect(result.notices).toContain('Unknown word "foo" treated as variables');
  });

  it("renders every corpus and partial output in KaTeX", () => {
    for (const [input, expected] of CORPUS) {
      renders(expected);
      renders(desmosToLatex(input).latex);
    }
    for (const partial of PARTIALS) {
      renders(desmosToLatex(partial).latex);
    }
    expect(desmosToLatex("\\mathbf{").latex).toBe("\\mathbf{}");
  });
});

describe("desmosToLatex extra rules", () => {
  it("handles unicode operators and atoms", () => {
    expect(desmosToLatex("π x").latex).toBe("\\pi x");
    expect(desmosToLatex("θ").latex).toBe("\\theta");
    expect(desmosToLatex("x ≤ 1").latex).toBe("x \\le 1");
    expect(desmosToLatex("x ≥ 1").latex).toBe("x \\ge 1");
    expect(desmosToLatex("x → 0").latex).toBe("x \\to 0");
    expect(desmosToLatex("x · y").latex).toBe("x \\cdot y");
    expect(desmosToLatex("∞").latex).toBe("\\infty");
    expect(desmosToLatex("x − 1").latex).toBe("x - 1");
  });

  it("handles scripts, postfixes and implicit multiplication", () => {
    expect(desmosToLatex("x^+2").latex).toBe("x^{+2}");
    expect(desmosToLatex("x^-(n+1)").latex).toBe("x^{-(n + 1)}");
    expect(desmosToLatex("x^ab").latex).toBe("x^{ab}");
    expect(desmosToLatex("x^").latex).toBe("x^{}");
    expect(desmosToLatex("x_").latex).toBe("x_{}");
    expect(desmosToLatex("x2_1").latex).toBe("x_{2}_{1}");
    expect(desmosToLatex("x1y").latex).toBe("x_{1}y");
    expect(desmosToLatex("2(x+1)").latex).toBe("2(x + 1)");
    expect(desmosToLatex("(x+1)(x-1)").latex).toBe("(x + 1)(x - 1)");
    expect(desmosToLatex("x y").latex).toBe("xy");
    expect(desmosToLatex("2 sin(x)").latex).toBe("2\\sin(x)");
    expect(desmosToLatex("theta x").latex).toBe("\\theta x");
    expect(desmosToLatex(`(((a+b)`).latex).toBeDefined();
    expect(desmosToLatex("x^2^3").latex).toBe("x^{2}^{3}");
    expect(desmosToLatex("f''(x)").latex).toBe("f''(x)");
    expect(desmosToLatex("((a+b))/c").latex).toBe(
      "\\frac{(a + b)}{c}",
    );
    expect(desmosToLatex("/x").latex).toBe("\\frac{}{x}");
    expect(desmosToLatex("a/b/c").latex).toBe("\\frac{\\frac{a}{b}}{c}");
    expect(desmosToLatex("a/b|c|").latex).toBeDefined();
    expect(desmosToLatex("x)").latex).toBe("x");
  });

  it("handles function variants", () => {
    expect(desmosToLatex("sinh(x)").latex).toBe("\\sinh(x)");
    expect(desmosToLatex("csch(x)").latex).toBe("\\operatorname{csch}(x)");
    expect(desmosToLatex("sign(x)").latex).toBe("\\operatorname{sign}(x)");
    expect(desmosToLatex("max(a, b)").latex).toBe("\\max(a, b)");
    expect(desmosToLatex("lcm(a, b)").latex).toBe(
      "\\operatorname{lcm}(a, b)",
    );
    expect(desmosToLatex("frac(a, b)").latex).toBe("\\frac{a}{b}");
    expect(desmosToLatex("ln (x+1)").latex).toBe("\\ln(x + 1)");
    expect(desmosToLatex("sqrt 2").latex).toBe("\\sqrt{2}");
    expect(desmosToLatex("abs -x").latex).toBe("\\left|-x\\right|");
    expect(desmosToLatex("floor(1/2)").latex).toBe("\\lfloor \\frac{1}{2} \\rfloor");
    expect(desmosToLatex("\\mathbf{").latex).toBe("\\mathbf{}");
    expect(desmosToLatex("\\mathbf{x").latex).toBe("\\mathbf{x}");
  });

  it("never throws on truncated corpus inputs or random fuzz", () => {
    const alphabet = "xyz0123456789+-*/^_(){}[]|,.<>=!%' \\pi theta sqrt frac";
    let seed = 0x1234abcd;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x100000000;
    };
    for (let i = 0; i < 400; i += 1) {
      const length = Math.floor(rand() * 18);
      let input = "";
      for (let j = 0; j < length; j += 1) {
        input += alphabet[Math.floor(rand() * alphabet.length)] ?? "x";
      }
      const result = desmosToLatex(input);
      expect(typeof result.latex).toBe("string");
      expect(Array.isArray(result.notices)).toBe(true);
    }
    for (const [input] of CORPUS) {
      for (let end = 1; end <= input.length; end += 1) {
        const result = desmosToLatex(input.slice(0, end));
        expect(typeof result.latex).toBe("string");
      }
      for (const partial of PARTIALS) {
        const result = desmosToLatex(partial);
        expect(typeof result.latex).toBe("string");
      }
    }
  });
});

describe("latexToDesmos and lossless guard", () => {
  it("reverses the supported subset", () => {
    expect(latexToDesmos("\\frac{a}{b}")).toBe("(a)/(b)");
    expect(latexToDesmos("\\sqrt{x}")).toBe("sqrt(x)");
    expect(latexToDesmos("\\sqrt[3]{x}")).toBe("cbrt(x)");
    expect(latexToDesmos("\\sqrt[n]{x}")).toBe("nthroot(n, x)");
    expect(latexToDesmos("x^{2}")).toBe("x^2");
    expect(latexToDesmos("x_{1}")).toBe("x_1");
    expect(latexToDesmos("x^{n+1}")).toBe("x^(n+1)");
    expect(latexToDesmos("x^{ab}")).toBe("x^ab");
    expect(latexToDesmos("x_{ab}")).toBe("x_ab");
    expect(latexToDesmos("\\pi")).toBe("pi");
    expect(latexToDesmos("\\theta")).toBe("theta");
    expect(latexToDesmos("\\alpha")).toBe("alpha");
    expect(latexToDesmos("\\infty")).toBe("infinity");
    expect(latexToDesmos("x \\le 1")).toBe("x <= 1");
    expect(latexToDesmos("x \\geq 1")).toBe("x >= 1");
    expect(latexToDesmos("x \\neq 0")).toBe("x != 0");
    expect(latexToDesmos("x \\to 0")).toBe("x -> 0");
    expect(latexToDesmos("x \\cdot y")).toBe("x * y");
    expect(latexToDesmos("x \\times y")).toBe("x × y");
    expect(latexToDesmos("\\sin(x)")).toBe("sin(x)");
    expect(latexToDesmos("\\sin^{-1}(x)")).toBe("sin^-1(x)");
    expect(latexToDesmos("\\sin^{2}(x)")).toBe("sin^2(x)");
    expect(latexToDesmos("\\ln(x)")).toBe("ln(x)");
    expect(latexToDesmos("\\log(x)")).toBe("log(x)");
    expect(latexToDesmos("\\log_{b}(x)")).toBe("log_b(x)");
    expect(latexToDesmos("\\arcsin(x)")).toBe("arcsin(x)");
    expect(latexToDesmos("\\exp(x)")).toBe("exp(x)");
    expect(latexToDesmos("\\lfloor x \\rfloor")).toBe("floor(x)");
    expect(latexToDesmos("\\lceil x \\rceil")).toBe("ceil(x)");
    expect(latexToDesmos("\\min(a, b)")).toBe("min(a, b)");
    expect(latexToDesmos("\\max(a, b)")).toBe("max(a, b)");
    expect(latexToDesmos("\\gcd(a, b)")).toBe("gcd(a, b)");
    expect(latexToDesmos("\\operatorname{round}(x)")).toBe("round(x)");
    expect(latexToDesmos("\\operatorname{sign}(x)")).toBe("sign(x)");
    expect(latexToDesmos("\\operatorname{lcm}(a, b)")).toBe("lcm(a, b)");
    expect(latexToDesmos("\\operatorname{sech}(x)")).toBe("sech(x)");
    expect(latexToDesmos("\\operatorname{csch}(x)")).toBe("csch(x)");
    expect(latexToDesmos("a \\bmod b")).toBe("mod(a, b)");
    expect(latexToDesmos("\\left|x\\right|")).toBe("abs(x)");
    expect(latexToDesmos("|x|")).toBe("|x|");
    expect(latexToDesmos("\\sum_{n=1}^{10} n^{2}")).toBe(
      "sum_(n=1)^10 n^2",
    );
    expect(latexToDesmos("\\prod_{k=1}^{n} k")).toBe("prod_(k=1)^n k");
    expect(latexToDesmos("\\int_{0}^{1} x^{2}\\,dx")).toBeNull();
    expect(latexToDesmos("50\\%")).toBe("50%");
    expect(latexToDesmos("5!")).toBe("5!");
    expect(latexToDesmos("f'(x)")).toBe("f'(x)");
    expect(latexToDesmos("3.5")).toBe("3.5");
  });

  it("returns null for unsupported LaTeX", () => {
    for (const latex of [
      "\\frac{",
      "\\text{katex-error}",
      "\\begin{align} a &= b \\end{align}",
      "\\begin{pmatrix}1\\\\2\\end{pmatrix}",
      "\\mathbf{x}",
      "\\alpha \\, \\beta",
      "\\mathrm{x}",
      "\\left[ x \\right]",
      "\\displaystyle x",
      "\\operatorname{unknown}(x)",
      "a \\\\ b",
      "a\nb",
    ]) {
      expect(latexToDesmos(latex), latex).toBeNull();
    }
  });

  it("passes the §3.8 lossless spot checks", () => {
    for (const latex of [
      "E = mc^2",
      "a=b",
      "\\frac{1}{2}",
      "\\sqrt{x^{2} + 1}",
      "\\sin^{-1}(x)",
      "\\sum_{n=1}^{10} n^{2}",
      "\\left|x\\right|",
      "\\pi x",
      "50\\%",
    ]) {
      expect(isLosslessDesmos(latex), latex).toBe(true);
    }
    for (const latex of [
      "\\frac{",
      "\\text{katex-error}",
      "\\begin{align} a &= b \\end{align}",
      "\\begin{pmatrix}1\\\\2\\end{pmatrix}",
      "\\mathbf{x}",
      "\\alpha \\, \\beta",
    ]) {
      expect(isLosslessDesmos(latex), latex).toBe(false);
    }
  });

  it("normalizes whitespace, scripts, synonyms and delimiters", () => {
    expect(normalizeLatexForCompare("  x   +  1 ")).toBe("x+1");
    expect(normalizeLatexForCompare("\\pi x")).toBe("\\pi x");
    expect(normalizeLatexForCompare("\\pi  x")).toBe("\\pi x");
    expect(normalizeLatexForCompare("x^{2} + x_{n}")).toBe("x^2+x_n");
    expect(normalizeLatexForCompare("x^{ab}")).toBe("x^{ab}");
    expect(normalizeLatexForCompare("a \\leq b \\geq c \\neq d")).toBe(
      "a\\le b\\ge c\\ne d",
    );
    expect(normalizeLatexForCompare("\\left|x\\right|")).toBe("|x|");
    expect(normalizeLatexForCompare("\\left( x \\right)")).toBe("(x)");
  });
});

describe("desmosSuggestions", () => {
  it("returns an empty list for an empty prefix", () => {
    expect(desmosSuggestions("")).toEqual([]);
  });

  it("suggests functions, structures, constants and greek words", () => {
    expect(desmosSuggestions("sq")).toEqual([
      {
        name: "sqrt",
        kind: "function",
        insert: "sqrt(",
        detail: "square root",
      },
    ]);
    expect(desmosSuggestions("su")).toEqual([
      {
        name: "sum",
        kind: "structure",
        insert: "sum ",
        detail: "summation",
      },
    ]);
    expect(desmosSuggestions("pi")).toEqual([
      { name: "pi", kind: "constant", insert: "pi ", detail: "π" },
    ]);
    expect(desmosSuggestions("inf")).toEqual([
      {
        name: "infinity",
        kind: "constant",
        insert: "infinity ",
        detail: "∞",
      },
    ]);
    expect(desmosSuggestions("alp")).toEqual([
      { name: "alpha", kind: "greek", insert: "alpha ", detail: "α" },
    ]);
    expect(desmosSuggestions("the")).toEqual([
      { name: "theta", kind: "greek", insert: "theta ", detail: "θ" },
    ]);
    expect(desmosSuggestions("Gam")).toEqual([
      { name: "Gamma", kind: "greek", insert: "Gamma ", detail: "Γ" },
    ]);
  });

  it("sorts exact match first, then by kind and alphabetically, capped at 8", () => {
    expect(desmosSuggestions("sin").map((c) => c.name)).toEqual(["sin", "sinh"]);
    const s = desmosSuggestions("s");
    expect(s).toHaveLength(8);
    expect(s.map((c) => c.name)).toEqual([
      "sec",
      "sech",
      "sign",
      "sin",
      "sinh",
      "sqrt",
      "sum",
      "sigma",
    ]);
    expect(desmosSuggestions("S").map((c) => c.name)).toEqual(["Sigma"]);
    expect(desmosSuggestions("zzz")).toEqual([]);
    expect(desmosSuggestions("1")).toEqual([]);
  });

  it("covers every keyword category with insert semantics and details", () => {
    const names = new Set([
      ...["sq", "cb", "ab", "fl", "ce", "ro", "mi", "ma", "gc", "lc", "nt", "fr", "mo", "se", "si", "lo", "ex", "ln"],
    ]);
    for (const prefix of names) {
      for (const item of desmosSuggestions(prefix)) {
        expect(item.detail.length).toBeGreaterThan(0);
        if (item.kind === "function") {
          expect(item.insert).toBe(`${item.name}(`);
        } else if (item.kind === "structure") {
          expect(item.insert).toBe(`${item.name} `);
        } else {
          expect(item.insert).toBe(`${item.name} `);
        }
      }
    }
    const all = [
      ...desmosSuggestions("s"),
      ...desmosSuggestions("c"),
      ...desmosSuggestions("t"),
      ...desmosSuggestions("a"),
      ...desmosSuggestions("p"),
      ...desmosSuggestions("l"),
      ...desmosSuggestions("f"),
      ...desmosSuggestions("m"),
      ...desmosSuggestions("n"),
      ...desmosSuggestions("r"),
      ...desmosSuggestions("g"),
      ...desmosSuggestions("e"),
      ...desmosSuggestions("d"),
      ...desmosSuggestions("x"),
      ...desmosSuggestions("u"),
      ...desmosSuggestions("h"),
      ...desmosSuggestions("i"),
    ];
    const kinds = new Set(all.map((command) => command.kind));
    expect(kinds).toEqual(
      new Set(["function", "structure", "constant", "greek"]),
    );
  });
});
