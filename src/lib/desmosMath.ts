export type MathInputMode = "latex" | "desmos";

export interface DesmosConversion {
  /** Complete-as-possible LaTeX for the typed text. Never empty-crashes;
   *  "" for an empty/whitespace-only input. */
  latex: string;
  /** Soft notes (non-blocking) for the UI. Empty for clean input. */
  notices: string[];
}

export interface DesmosCommand {
  name: string; // typed token, e.g. "sqrt", "pi", "sin", "alpha"
  kind: "function" | "structure" | "constant" | "greek";
  insert: string; // what accepting the suggestion writes (see §4.3)
  detail: string; // short human description, e.g. "sine"
}

type DesmosCommandKind = DesmosCommand["kind"];

const CONSTANT_LATEX: Record<string, string> = {
  pi: "\\pi",
  infinity: "\\infty",
};

const GREEK_LOWER = [
  "alpha",
  "beta",
  "gamma",
  "delta",
  "epsilon",
  "zeta",
  "eta",
  "theta",
  "iota",
  "kappa",
  "lambda",
  "mu",
  "nu",
  "xi",
  "omicron",
  "rho",
  "sigma",
  "tau",
  "upsilon",
  "phi",
  "chi",
  "psi",
  "omega",
];

const GREEK_UPPER = [
  "Gamma",
  "Delta",
  "Theta",
  "Lambda",
  "Xi",
  "Pi",
  "Sigma",
  "Upsilon",
  "Phi",
  "Psi",
  "Omega",
];

const GREEK_LATEX: Record<string, string> = {};
for (const name of [...GREEK_LOWER, ...GREEK_UPPER]) {
  GREEK_LATEX[name] = `\\${name}`;
}

const GREEK_GLYPHS: Record<string, string> = {
  alpha: "α",
  beta: "β",
  gamma: "γ",
  delta: "δ",
  epsilon: "ε",
  zeta: "ζ",
  eta: "η",
  theta: "θ",
  iota: "ι",
  kappa: "κ",
  lambda: "λ",
  mu: "μ",
  nu: "ν",
  xi: "ξ",
  omicron: "ο",
  rho: "ρ",
  sigma: "σ",
  tau: "τ",
  upsilon: "υ",
  phi: "φ",
  chi: "χ",
  psi: "ψ",
  omega: "ω",
  Gamma: "Γ",
  Delta: "Δ",
  Theta: "Θ",
  Lambda: "Λ",
  Xi: "Ξ",
  Pi: "Π",
  Sigma: "Σ",
  Upsilon: "Υ",
  Phi: "Φ",
  Psi: "Ψ",
  Omega: "Ω",
};

const STANDARD_FUNCTIONS = new Set([
  "sin",
  "cos",
  "tan",
  "csc",
  "sec",
  "cot",
  "sinh",
  "cosh",
  "tanh",
  "coth",
  "arcsin",
  "arccos",
  "arctan",
  "ln",
  "log",
  "exp",
]);

const OPERATORNAME_FUNCTIONS = new Set(["round", "sign", "sech", "csch"]);

const MULTI_ARGUMENT_FUNCTIONS = new Set([
  "min",
  "max",
  "gcd",
  "lcm",
  "nthroot",
  "frac",
  "mod",
]);

const SPECIAL_FUNCTIONS = new Set(["sqrt", "cbrt", "abs", "floor", "ceil"]);

const STRUCTURES = new Set(["sum", "prod", "int", "lim"]);

const FUNCTION_DETAILS: Record<string, string> = {
  sin: "sine",
  cos: "cosine",
  tan: "tangent",
  csc: "cosecant",
  sec: "secant",
  cot: "cotangent",
  sinh: "hyperbolic sine",
  cosh: "hyperbolic cosine",
  tanh: "hyperbolic tangent",
  coth: "hyperbolic cotangent",
  arcsin: "inverse sine",
  arccos: "inverse cosine",
  arctan: "inverse tangent",
  ln: "natural logarithm",
  log: "logarithm",
  exp: "exponential",
  sqrt: "square root",
  cbrt: "cube root",
  abs: "absolute value",
  floor: "floor",
  ceil: "ceiling",
  round: "round",
  sign: "sign",
  sech: "hyperbolic secant",
  csch: "hyperbolic cosecant",
  min: "minimum",
  max: "maximum",
  gcd: "greatest common divisor",
  lcm: "least common multiple",
  nthroot: "nth root",
  frac: "fraction",
  mod: "modulo",
};

const STRUCTURE_DETAILS: Record<string, string> = {
  sum: "summation",
  prod: "product",
  int: "integral",
  lim: "limit",
};

const UNICODE_ATOMS: Record<string, string> = {
  "π": "\\pi",
  "θ": "\\theta",
  "∞": "\\infty",
  "α": "\\alpha",
  "β": "\\beta",
  "γ": "\\gamma",
  "δ": "\\delta",
  "ε": "\\epsilon",
  "ζ": "\\zeta",
  "η": "\\eta",
  "ι": "\\iota",
  "κ": "\\kappa",
  "λ": "\\lambda",
  "μ": "\\mu",
  "ν": "\\nu",
  "ξ": "\\xi",
  "ρ": "\\rho",
  "σ": "\\sigma",
  "τ": "\\tau",
  "υ": "\\upsilon",
  "φ": "\\phi",
  "χ": "\\chi",
  "ψ": "\\psi",
  "ω": "\\omega",
  "Γ": "\\Gamma",
  "Δ": "\\Delta",
  "Θ": "\\Theta",
  "Λ": "\\Lambda",
  "Ξ": "\\Xi",
  "Π": "\\Pi",
  "Σ": "\\Sigma",
  "Υ": "\\Upsilon",
  "Φ": "\\Phi",
  "Ψ": "\\Psi",
  "Ω": "\\Omega",
};

function isLetter(ch: string | undefined): boolean {
  return ch !== undefined && /[A-Za-z]/.test(ch);
}

function isDigit(ch: string | undefined): boolean {
  return ch !== undefined && /[0-9]/.test(ch);
}

function isFunctionName(name: string): boolean {
  return (
    STANDARD_FUNCTIONS.has(name) ||
    OPERATORNAME_FUNCTIONS.has(name) ||
    MULTI_ARGUMENT_FUNCTIONS.has(name) ||
    SPECIAL_FUNCTIONS.has(name)
  );
}

function escapeRawChar(ch: string): string {
  switch (ch) {
    case "#":
      return "\\#";
    case "$":
      return "\\$";
    case "&":
      return "\\&";
    default:
      return ch;
  }
}

type FactorKind = "plain" | "paren" | "fraction" | "structure" | "unknownWord";

interface Factor {
  latex: string;
  kind: FactorKind;
  inner?: string;
}

interface BinaryOp {
  latex: string;
  leading: string;
  trailing: string;
  length: number;
}

/**
 * Recursive-descent parser for Desmos-style math notation.
 * Every method returns LaTeX text rather than throwing; partial input is
 * closed implicitly so the output is always at least renderable.
 */
class DesmosParser {
  private input: string;
  private index = 0;
  private notices: string[];

  constructor(input: string, notices: string[] = []) {
    this.input = input;
    this.notices = notices;
  }

  parse(): string {
    const result = this.parseExpression([], false);
    return result;
  }

  // ---- character helpers ----

  private atEnd(): boolean {
    return this.index >= this.input.length;
  }

  private peekChar(): string | undefined {
    return this.input[this.index];
  }

  private skipWs(): void {
    while (this.index < this.input.length && /\s/.test(this.input[this.index])) {
      this.index += 1;
    }
  }

  private addNotice(notice: string): void {
    if (!this.notices.includes(notice)) {
      this.notices.push(notice);
    }
  }

  private consumeRun(): string {
    const start = this.index;
    while (
      this.index < this.input.length &&
      /[A-Za-z0-9.]/.test(this.input[this.index])
    ) {
      this.index += 1;
    }
    return this.input.slice(start, this.index);
  }

  private parseRun(text: string, inScript: boolean): string {
    const sub = new DesmosParser(text, this.notices);
    return sub.parseExpression([], inScript);
  }

  // ---- operators ----

  private peekBinaryOp(inScript: boolean): BinaryOp | null {
    const ch = this.input[this.index];
    if (ch === undefined) return null;
    const two = this.input.slice(this.index, this.index + 2);
    const singleOrUnicode: Record<string, string> = {
      "+": "+",
      "-": "-",
      "*": "\\cdot",
      "=": "=",
      "<": "<",
      ">": ">",
      ",": ",",
      "−": "-",
      "×": "\\times",
      "·": "\\cdot",
      "≤": "\\le",
      "≥": "\\ge",
      "→": "\\to",
      "≠": "\\ne",
    };
    const pairs: Record<string, string> = {
      "<=": "\\le",
      ">=": "\\ge",
      "->": "\\to",
      "!=": "\\ne",
    };
    if (pairs[two] !== undefined) {
      const latex = pairs[two];
      return { latex, leading: " ", trailing: " ", length: 2 };
    }
    const latex = singleOrUnicode[ch];
    if (latex === undefined) return null;
    if (ch === ",") {
      return { latex: ",", leading: "", trailing: " ", length: 1 };
    }
    if (ch === "=" && inScript) {
      return { latex: "=", leading: "", trailing: "", length: 1 };
    }
    return { latex, leading: " ", trailing: " ", length: 1 };
  }

  private consumeBinaryOp(inScript: boolean): BinaryOp | null {
    const op = this.peekBinaryOp(inScript);
    if (op === null) return null;
    this.index += op.length;
    return op;
  }

  // ---- script operands ----

  private parseDelimited(open: string, close: string, inScript: boolean): string {
    void open;
    this.index += 1;
    const inner = this.parseExpression([close], inScript);
    this.skipWs();
    if (this.input[this.index] === close) {
      this.index += 1;
    }
    return inner;
  }

  private parseScriptOperand(inScript: boolean): string {
    if (this.atEnd()) return "";
    const ch = this.input[this.index];
    if (/\s/.test(ch)) return "";
    if (ch === "(") {
      return this.parseDelimited("(", ")", inScript);
    }
    if (ch === "{") {
      return this.parseDelimited("{", "}", inScript);
    }
    if (ch === "-" || ch === "+" || ch === "−") {
      const sign = ch === "−" ? "-" : ch;
      this.index += 1;
      if (this.atEnd()) return sign;
      const next = this.input[this.index];
      if (next === "(") {
        const inner = this.parseDelimited("(", ")", inScript);
        return `${sign}(${inner})`;
      }
      if (next === "{") {
        const inner = this.parseDelimited("{", "}", inScript);
        return `${sign}{${inner}}`;
      }
      if (next === "\\") {
        const cmd = this.parseLatexPassthrough();
        return sign + cmd;
      }
      if (/[A-Za-z0-9.]/.test(next)) {
        const run = this.consumeRun();
        return sign + this.parseRun(run, inScript);
      }
      return sign;
    }
    if (ch === "\\") {
      return this.parseLatexPassthrough();
    }
    if (/[A-Za-z0-9.]/.test(ch)) {
      const run = this.consumeRun();
      return this.parseRun(run, inScript);
    }
    return "";
  }

  private appendScriptSuffixes(
    base: string,
    inScript: boolean,
  ): { latex: string; changed: boolean } {
    let out = base;
    let changed = false;
    while (true) {
      this.skipWs();
      if (this.atEnd()) break;
      const ch = this.input[this.index];
      if (ch !== "^" && ch !== "_") break;
      this.index += 1;
      const content = this.parseScriptOperand(true);
      out += `${ch}{${content}}`;
      changed = true;
    }
    return { latex: out, changed };
  }

  private appendPostfixes(
    base: string,
    inScript: boolean,
  ): { latex: string; changed: boolean } {
    let out = base;
    let changed = false;
    while (true) {
      this.skipWs();
      if (this.atEnd()) break;
      const ch = this.input[this.index];
      if (ch === "^" || ch === "_") {
        this.index += 1;
        const content = this.parseScriptOperand(true);
        out += `${ch}{${content}}`;
        changed = true;
        continue;
      }
      if (ch === "!") {
        if (this.input[this.index + 1] === "=") break;
        this.index += 1;
        out += "!";
        changed = true;
        continue;
      }
      if (ch === "'") {
        this.index += 1;
        out += "'";
        changed = true;
        continue;
      }
      break;
    }
    return { latex: out, changed };
  }

  // ---- LaTeX passthrough ----

  private parseLatexPassthrough(): string {
    // Current character is a backslash.
    this.index += 1;
    if (this.atEnd()) {
      return "\\backslash";
    }
    let out = "\\";
    const next = this.input[this.index];
    if (isLetter(next)) {
      while (this.index < this.input.length && isLetter(this.input[this.index])) {
        out += this.input[this.index];
        this.index += 1;
      }
    } else {
      out += next;
      this.index += 1;
    }
    while (this.index < this.input.length) {
      const ch = this.input[this.index];
      if (ch === "{") {
        out += this.scanBalancedVerbatim("{", "}");
        continue;
      }
      if (ch === "[") {
        out += this.scanBalancedVerbatim("[", "]");
        continue;
      }
      break;
    }
    return out;
  }

  private scanBalancedVerbatim(open: string, close: string): string {
    // Current character is the opening delimiter.
    void open;
    const stack: string[] = [close];
    let text = this.input[this.index];
    this.index += 1;
    while (!this.atEnd()) {
      const ch = this.input[this.index];
      if (ch === "\\" && this.index + 1 < this.input.length) {
        text += ch + this.input[this.index + 1];
        this.index += 2;
        continue;
      }
      if (ch === "{" || ch === "[") {
        stack.push(ch === "{" ? "}" : "]");
        text += ch;
        this.index += 1;
        continue;
      }
      const expected = stack[stack.length - 1];
      if (ch === expected) {
        stack.pop();
        text += ch;
        this.index += 1;
        if (stack.length === 0) break;
        continue;
      }
      text += ch;
      this.index += 1;
    }
    while (stack.length > 0) {
      text += stack.pop();
    }
    return text;
  }

  // ---- free-wheeling expression parser ----

  private parseExpression(stopChars: string[], inScript: boolean): string {
    let out = "";
    let haveTerm = false;
    let expectingTerm = true;
    let pendingOp: BinaryOp | null = null;
    while (true) {
      this.skipWs();
      if (this.atEnd()) break;
      const ch = this.input[this.index];
      if (stopChars.includes(ch)) break;
      if ((ch === ")" || ch === "]" || ch === "}") && !stopChars.includes(ch)) {
        this.index += 1;
        continue;
      }
      if (expectingTerm) {
        const before = this.index;
        const term = this.parseTightProduct(stopChars, inScript);
        if (term.length > 0) {
          if (haveTerm && pendingOp !== null) {
            out +=
              pendingOp.leading +
              pendingOp.latex +
              pendingOp.trailing +
              term;
          } else {
            out += term;
          }
          haveTerm = true;
          expectingTerm = false;
          pendingOp = null;
        } else if (this.index === before) {
          // No progress: consume one character as a literal fallback.
          this.index += 1;
          const fallback = escapeRawChar(ch);
          if (haveTerm && pendingOp !== null) {
            out +=
              pendingOp.leading +
              pendingOp.latex +
              pendingOp.trailing +
              fallback;
          } else {
            out += fallback;
          }
          haveTerm = true;
          expectingTerm = false;
          pendingOp = null;
        }
      } else {
        const op = this.consumeBinaryOp(inScript);
        if (op === null) break;
        pendingOp = op;
        expectingTerm = true;
      }
    }
    if (pendingOp !== null) {
      out += pendingOp.leading + pendingOp.latex;
    }
    return out;
  }

  private joinFactors(factors: Factor[]): string {
    let out = "";
    let lastKind: FactorKind | null = null;
    for (const factor of factors) {
      if (out === "") {
        out = factor.latex;
      } else {
        let sep = "";
        if (lastKind === "structure") {
          sep = " ";
        } else if (lastKind === "fraction" && /^[A-Za-z]/.test(factor.latex)) {
          sep = " ";
        } else if (factor.kind === "unknownWord") {
          sep = " ";
        } else if (/\\[A-Za-z]+$/.test(out) && /^[A-Za-z]/.test(factor.latex)) {
          sep = " ";
        }
        out += sep + factor.latex;
      }
      lastKind = factor.kind;
    }
    return out;
  }

  private parseTightProduct(stopChars: string[], inScript: boolean): string {
    const factors: Factor[] = [];
    let prefixSign = "";
    while (true) {
      this.skipWs();
      if (this.atEnd()) break;
      const ch = this.input[this.index];
      if (stopChars.includes(ch)) break;
      if ((ch === ")" || ch === "]" || ch === "}") && !stopChars.includes(ch)) {
        this.index += 1;
        continue;
      }
      if (
        factors.length === 0 &&
        (ch === "+" || ch === "-" || ch === "−")
      ) {
        prefixSign += ch === "−" ? "-" : ch;
        this.index += 1;
        continue;
      }
      const binary = this.peekBinaryOp(inScript);
      if (binary !== null) break;
      if (ch === "/") {
        this.index += 1;
        let prefixFactors: Factor[] = [];
        let numeratorFactors = factors;
        for (let k = factors.length - 1; k >= 0; k -= 1) {
          if (factors[k].kind === "structure") {
            prefixFactors = factors.slice(0, k + 1);
            numeratorFactors = factors.slice(k + 1);
            break;
          }
        }
        let numerator: string;
        if (numeratorFactors.length === 0) {
          numerator = prefixSign;
        } else if (
          numeratorFactors.length === 1 &&
          numeratorFactors[0].kind === "paren" &&
          numeratorFactors[0].inner !== undefined
        ) {
          numerator = numeratorFactors[0].inner;
        } else {
          numerator = prefixSign + this.joinFactors(numeratorFactors);
        }
        prefixSign = "";
        const denominator = this.parseDenominator(inScript);
        const frac: Factor = {
          latex: `\\frac{${numerator}}{${denominator}}`,
          kind: "fraction",
        };
        factors.length = 0;
        for (const prefix of prefixFactors) factors.push(prefix);
        factors.push(frac);
        continue;
      }
      if (
        factors.length > 0 &&
        (ch === "^" || ch === "_" || ch === "!" || ch === "'")
      ) {
        const last = factors[factors.length - 1];
        const post = this.appendPostfixes(last.latex, inScript);
        if (post.changed) {
          factors[factors.length - 1] = {
            latex: post.latex,
            kind: "plain",
          };
        }
        continue;
      }
      const before = this.index;
      const factor = this.parseFactor(stopChars, inScript);
      if (factor === null) {
        if (this.index === before) this.index += 1;
        continue;
      }
      if (this.index === before) {
        this.index += 1;
        continue;
      }
      if (prefixSign !== "") {
        factor.latex = prefixSign + factor.latex;
        if (
          factor.kind === "paren" ||
          factor.kind === "structure" ||
          factor.kind === "fraction"
        ) {
          factor.kind = "plain";
        }
        prefixSign = "";
      }
      factors.push(factor);
    }
    if (factors.length === 0) return prefixSign;
    let text = this.joinFactors(factors);
    if (prefixSign !== "") text = prefixSign + text;
    return text;
  }

  private parseDenominator(inScript: boolean): string {
    if (this.atEnd()) return "";
    const ch = this.input[this.index];
    if (/\s/.test(ch)) return "";
    if (ch === "(") {
      return this.parseDelimited("(", ")", inScript);
    }
    if (ch === "{") {
      return this.parseDelimited("{", "}", inScript);
    }
    if (/[A-Za-z0-9.]/.test(ch)) {
      const run = this.consumeRun();
      return this.parseRun(run, inScript);
    }
    return "";
  }

  private hasClosingBar(stopChars: string[]): boolean {
    let depth = 0;
    for (let j = this.index + 1; j < this.input.length; j += 1) {
      const ch = this.input[j];
      if (ch === "\\") {
        j += 1;
        continue;
      }
      if (ch === "(" || ch === "{" || ch === "[") {
        depth += 1;
        continue;
      }
      if (ch === ")" || ch === "}" || ch === "]") {
        if (depth > 0) {
          depth -= 1;
          continue;
        }
        return false;
      }
      if (ch === "|" && depth === 0) {
        return true;
      }
      if (depth === 0 && stopChars.includes(ch) && ch !== "|") {
        return false;
      }
    }
    return false;
  }

  private parseFactor(stopChars: string[], inScript: boolean): Factor | null {
    if (this.atEnd()) return null;
    const ch = this.input[this.index];
    if (ch === "(") {
      const inner = this.parseDelimited("(", ")", inScript);
      const post = this.appendPostfixes(`(${inner})`, inScript);
      if (post.changed) {
        return { latex: post.latex, kind: "plain" };
      }
      return { latex: post.latex, kind: "paren", inner };
    }
    if (ch === "{") {
      const inner = this.parseDelimited("{", "}", inScript);
      const post = this.appendPostfixes(`{${inner}}`, inScript);
      return { latex: post.latex, kind: "plain" };
    }
    if (ch === "[") {
      const inner = this.parseDelimited("[", "]", inScript);
      const post = this.appendPostfixes(`[${inner}]`, inScript);
      return { latex: post.latex, kind: "plain" };
    }
    if (ch === "|") {
      if (this.hasClosingBar(stopChars)) {
        this.index += 1;
        const inner = this.parseExpression([...stopChars, "|"], inScript);
        this.skipWs();
        if (this.input[this.index] === "|") {
          this.index += 1;
        }
        const post = this.appendPostfixes(`|${inner}|`, inScript);
        return { latex: post.latex, kind: "plain" };
      }
      this.index += 1;
      const post = this.appendPostfixes("|", inScript);
      return { latex: post.latex, kind: "plain" };
    }
    if (ch === "%") {
      this.index += 1;
      const post = this.appendPostfixes("\\%", inScript);
      return { latex: post.latex, kind: "plain" };
    }
    if (ch === "\\") {
      const cmd = this.parseLatexPassthrough();
      const post = this.appendPostfixes(cmd, inScript);
      return { latex: post.latex, kind: "plain" };
    }
    if (isDigit(ch) || (ch === "." && isDigit(this.input[this.index + 1]))) {
      const start = this.index;
      if (ch === ".") {
        this.index += 1;
        while (isDigit(this.input[this.index])) this.index += 1;
      } else {
        while (isDigit(this.input[this.index])) this.index += 1;
        if (
          this.input[this.index] === "." &&
          isDigit(this.input[this.index + 1])
        ) {
          this.index += 1;
          while (isDigit(this.input[this.index])) this.index += 1;
        }
      }
      const num = this.input.slice(start, this.index);
      const post = this.appendPostfixes(num, inScript);
      return { latex: post.latex, kind: "plain" };
    }
    if (isLetter(ch)) {
      const start = this.index;
      while (this.index < this.input.length && isLetter(this.input[this.index])) {
        this.index += 1;
      }
      const ident = this.input.slice(start, this.index);
      return this.parseIdentifier(ident, inScript, stopChars);
    }
    const uni = UNICODE_ATOMS[ch];
    if (uni !== undefined) {
      this.index += 1;
      const post = this.appendPostfixes(uni, inScript);
      return { latex: post.latex, kind: "plain" };
    }
    this.index += 1;
    return { latex: escapeRawChar(ch), kind: "plain" };
  }

  private parseIdentifier(
    ident: string,
    inScript: boolean,
    stopChars: string[],
  ): Factor {
    const constant = CONSTANT_LATEX[ident];
    if (constant !== undefined) {
      const post = this.appendPostfixes(constant, inScript);
      return { latex: post.latex, kind: "plain" };
    }
    const greek = GREEK_LATEX[ident];
    if (greek !== undefined) {
      const post = this.appendPostfixes(greek, inScript);
      return { latex: post.latex, kind: "plain" };
    }
    if (STRUCTURES.has(ident)) {
      const post = this.appendPostfixes(`\\${ident}`, inScript);
      return { latex: post.latex, kind: "structure" };
    }
    if (isFunctionName(ident)) {
      return this.parseFunction(ident, inScript, stopChars);
    }
    if (ident.length > 1) {
      this.addNotice(`Unknown word "${ident}" treated as variables`);
    }
    let base = ident;
    if (isDigit(this.input[this.index])) {
      const start = this.index;
      while (isDigit(this.input[this.index])) this.index += 1;
      base += `_{${this.input.slice(start, this.index)}}`;
    }
    const post = this.appendPostfixes(base, inScript);
    return {
      latex: post.latex,
      kind: ident.length > 1 ? "unknownWord" : "plain",
    };
  }

  private parseFunction(
    name: string,
    inScript: boolean,
    stopChars: string[],
  ): Factor {
    const isStandard = STANDARD_FUNCTIONS.has(name);
    const isOperatorname = OPERATORNAME_FUNCTIONS.has(name);
    const isMulti = MULTI_ARGUMENT_FUNCTIONS.has(name);
    const usesHead =
      isStandard ||
      isOperatorname ||
      name === "min" ||
      name === "max" ||
      name === "gcd" ||
      name === "lcm";
    let head: string;
    if (isStandard) head = `\\${name}`;
    else if (isOperatorname) head = `\\operatorname{${name}}`;
    else if (name === "sqrt") head = "\\sqrt";
    else if (name === "cbrt") head = "\\sqrt[3]";
    else if (name === "abs") head = "\\left|";
    else if (name === "floor") head = "\\lfloor";
    else if (name === "ceil") head = "\\lceil";
    else if (name === "min" || name === "max" || name === "gcd") {
      head = `\\${name}`;
    } else if (name === "lcm") head = "\\operatorname{lcm}";
    else if (name === "nthroot") head = "\\operatorname{nthroot}";
    else if (name === "frac") head = "\\operatorname{frac}";
    else if (name === "mod") head = "\\operatorname{mod}";
    else head = `\\operatorname{${name}}`;

    if (usesHead) {
      head = this.appendScriptSuffixes(head, inScript).latex;
    }
    this.skipWs();
    let latex: string;
    if (this.input[this.index] === "(") {
      const args = this.parseArgumentList(inScript);
      latex = this.formatFunction(name, head, args);
    } else if (isMulti) {
      latex = this.danglingFunction(name, head);
    } else if (this.canStartPrimary()) {
      const argFactor = this.parseFactor(stopChars, inScript);
      if (argFactor === null) {
        latex = this.danglingFunction(name, head);
      } else {
        const argText =
          argFactor.kind === "paren" && argFactor.inner !== undefined
            ? argFactor.inner
            : argFactor.latex;
        latex = this.formatFunction(name, head, [argText]);
      }
    } else {
      const signCh = this.input[this.index];
      if (signCh === "-" || signCh === "+" || signCh === "−") {
        const save = this.index;
        const sign = signCh === "−" ? "-" : signCh;
        this.index += 1;
        this.skipWs();
        if (this.canStartPrimary()) {
          const argFactor = this.parseFactor(stopChars, inScript);
          if (argFactor !== null) {
            const argText =
              argFactor.kind === "paren" && argFactor.inner !== undefined
                ? argFactor.inner
                : argFactor.latex;
            latex = this.formatFunction(name, head, [sign + argText]);
          } else {
            this.index = save;
            latex = this.danglingFunction(name, head);
          }
        } else {
          this.index = save;
          latex = this.danglingFunction(name, head);
        }
      } else {
        latex = this.danglingFunction(name, head);
      }
    }
    const post = this.appendPostfixes(latex, inScript);
    return { latex: post.latex, kind: "plain" };
  }

  private parseArgumentList(inScript: boolean): string[] {
    // Current character is "(".
    this.index += 1;
    const args: string[] = [];
    this.skipWs();
    if (this.input[this.index] === ")") {
      this.index += 1;
      return args;
    }
    while (true) {
      const arg = this.parseExpression([",", ")"], inScript);
      args.push(arg);
      this.skipWs();
      const ch = this.input[this.index];
      if (ch === ",") {
        this.index += 1;
        continue;
      }
      if (ch === ")") {
        this.index += 1;
        break;
      }
      if (this.atEnd()) break;
      this.index += 1;
    }
    return args;
  }

  private formatFunction(name: string, head: string, args: string[]): string {
    if (name === "sqrt") {
      return `\\sqrt{${args.join(", ")}}`;
    }
    if (name === "cbrt") {
      return `\\sqrt[3]{${args.join(", ")}}`;
    }
    if (name === "abs") {
      return `\\left|${args.join(", ")}\\right|`;
    }
    if (name === "floor") {
      const inner = args.join(", ");
      return inner === "" ? "\\lfloor \\rfloor" : `\\lfloor ${inner} \\rfloor`;
    }
    if (name === "ceil") {
      const inner = args.join(", ");
      return inner === "" ? "\\lceil \\rceil" : `\\lceil ${inner} \\rceil`;
    }
    if (name === "nthroot") {
      const index = args[0] ?? "";
      const radicand = args[1] ?? "";
      return `\\sqrt[${index}]{${radicand}}`;
    }
    if (name === "frac") {
      const numerator = args[0] ?? "";
      const denominator = args[1] ?? "";
      return `\\frac{${numerator}}{${denominator}}`;
    }
    if (name === "mod") {
      if (args.length >= 2) {
        return `${args[0]} \\bmod ${args[1]}`;
      }
      if (args.length === 1) {
        return `${args[0]} \\bmod `;
      }
      return "\\bmod";
    }
    return `${head}(${args.join(", ")})`;
  }

  private danglingFunction(name: string, head: string): string {
    if (name === "sqrt") return "\\sqrt{}";
    if (name === "cbrt") return "\\sqrt[3]{}";
    if (name === "abs") return "\\left|\\right|";
    if (name === "floor") return "\\lfloor \\rfloor";
    if (name === "ceil") return "\\lceil \\rceil";
    return head;
  }

  private canStartPrimary(): boolean {
    if (this.atEnd()) return false;
    const ch = this.input[this.index];
    if (/\s/.test(ch)) return false;
    if (
      ch === "/" ||
      ch === "^" ||
      ch === "_" ||
      ch === "!" ||
      ch === "'" ||
      ch === "%" ||
      ch === "," ||
      ch === ")" ||
      ch === "]" ||
      ch === "}" ||
      ch === "+" ||
      ch === "-" ||
      ch === "−" ||
      ch === "*" ||
      ch === "=" ||
      ch === "<" ||
      ch === ">" ||
      ch === "≤" ||
      ch === "≥" ||
      ch === "→" ||
      ch === "×" ||
      ch === "·" ||
      ch === "≠"
    ) {
      return false;
    }
    if (
      ch === "(" ||
      ch === "{" ||
      ch === "[" ||
      ch === "|" ||
      ch === "\\" ||
      isLetter(ch) ||
      isDigit(ch) ||
      (ch === "." && isDigit(this.input[this.index + 1])) ||
      UNICODE_ATOMS[ch] !== undefined
    ) {
      return true;
    }
    return false;
  }
}

// ---- public Desmos API ----

export function desmosToLatex(input: string): DesmosConversion {
  if (input.trim() === "") {
    return { latex: "", notices: [] };
  }
  const notices: string[] = [];
  try {
    const parser = new DesmosParser(input, notices);
    const latex = parser.parse();
    return { latex, notices };
  } catch {
    return { latex: "", notices };
  }
}

const DESMOS_COMMANDS: DesmosCommand[] = (() => {
  const list: DesmosCommand[] = [];
  const functionNames = [
    ...STANDARD_FUNCTIONS,
    ...OPERATORNAME_FUNCTIONS,
    ...MULTI_ARGUMENT_FUNCTIONS,
    ...SPECIAL_FUNCTIONS,
  ];
  for (const name of functionNames) {
    list.push({
      name,
      kind: "function",
      insert: `${name}(`,
      detail: FUNCTION_DETAILS[name] ?? name,
    });
  }
  for (const name of STRUCTURES) {
    list.push({
      name,
      kind: "structure",
      insert: `${name} `,
      detail: STRUCTURE_DETAILS[name] ?? name,
    });
  }
  list.push({ name: "pi", kind: "constant", insert: "pi ", detail: "π" });
  list.push({
    name: "infinity",
    kind: "constant",
    insert: "infinity ",
    detail: "∞",
  });
  for (const name of [...GREEK_LOWER, ...GREEK_UPPER]) {
    list.push({
      name,
      kind: "greek",
      insert: `${name} `,
      detail: GREEK_GLYPHS[name] ?? name,
    });
  }
  return list;
})();

const KIND_ORDER: Record<DesmosCommandKind, number> = {
  function: 0,
  structure: 1,
  constant: 2,
  greek: 3,
};

export function desmosSuggestions(prefix: string): DesmosCommand[] {
  if (prefix === "") return [];
  return DESMOS_COMMANDS.filter((command) => command.name.startsWith(prefix))
    .sort((left, right) => {
      const leftExact = left.name === prefix ? 0 : 1;
      const rightExact = right.name === prefix ? 0 : 1;
      if (leftExact !== rightExact) return leftExact - rightExact;
      if (left.kind !== right.kind) {
        return KIND_ORDER[left.kind] - KIND_ORDER[right.kind];
      }
      return left.name < right.name ? -1 : left.name > right.name ? 1 : 0;
    })
    .slice(0, 8);
}

export function normalizeLatexForCompare(latex: string): string {
  let out = latex.replace(/\s+/g, " ").trim();
  out = out.replace(/(\\[A-Za-z]+) ([A-Za-z])/g, "$1\u0000$2");
  out = out.replace(/\s+/g, "");
  out = out.replace(/\u0000/g, " ");
  out = out.replace(/([\^_])\{([A-Za-z0-9])\}/g, "$1$2");
  out = out.replace(/\\leq(?![A-Za-z])/g, "\\le");
  out = out.replace(/\\geq(?![A-Za-z])/g, "\\ge");
  out = out.replace(/\\neq(?![A-Za-z])/g, "\\ne");
  out = out.replace(/\\(?:left|right)(?![A-Za-z])/g, "");
  return out;
}

// ---- LaTeX -> Desmos reverse parser ----

type LatexToken =
  | { type: "command"; name: string }
  | { type: "letter"; value: string }
  | { type: "number"; value: string }
  | { type: "symbol"; value: string };

interface LatexBinaryOp {
  text: string;
  leading: string;
  trailing: string;
}

const GREEK_COMMANDS = new Set([...GREEK_LOWER, ...GREEK_UPPER]);
const OPERATORNAME_ALLOWED = new Set(["round", "sign", "lcm", "sech", "csch"]);
const BINARY_COMMAND_MAP: Record<string, string> = {
  le: "<=",
  leq: "<=",
  ge: ">=",
  geq: ">=",
  ne: "!=",
  neq: "!=",
  to: "->",
  cdot: "*",
  times: "×",
};
const BINARY_SYMBOLS = new Set(["+", "-", "=", "<", ">", ","]);

function tokenizeLatex(latex: string): LatexToken[] | null {
  if (/[\r\n]/.test(latex)) return null;
  const tokens: LatexToken[] = [];
  let index = 0;
  while (index < latex.length) {
    const ch = latex[index];
    if (/\s/.test(ch)) {
      index += 1;
      continue;
    }
    if (ch === "\\") {
      index += 1;
      if (index >= latex.length) return null;
      const next = latex[index];
      if (/[A-Za-z]/.test(next)) {
        const start = index;
        while (index < latex.length && /[A-Za-z]/.test(latex[index])) {
          index += 1;
        }
        tokens.push({ type: "command", name: latex.slice(start, index) });
      } else {
        tokens.push({ type: "command", name: next });
        index += 1;
      }
      continue;
    }
    if (/[A-Za-z]/.test(ch)) {
      tokens.push({ type: "letter", value: ch });
      index += 1;
      continue;
    }
    if (
      /[0-9]/.test(ch) ||
      (ch === "." && /[0-9]/.test(latex[index + 1] ?? ""))
    ) {
      const start = index;
      if (ch === ".") {
        index += 1;
        while (/[0-9]/.test(latex[index] ?? "")) index += 1;
      } else {
        while (/[0-9]/.test(latex[index] ?? "")) index += 1;
        if (latex[index] === "." && /[0-9]/.test(latex[index + 1] ?? "")) {
          index += 1;
          while (/[0-9]/.test(latex[index] ?? "")) index += 1;
        }
      }
      tokens.push({ type: "number", value: latex.slice(start, index) });
      continue;
    }
    if ("{}()[]|,^_+-=<>!'".includes(ch)) {
      tokens.push({ type: "symbol", value: ch });
      index += 1;
      continue;
    }
    return null;
  }
  return tokens;
}

function formatDesmosScriptContent(content: string): string {
  const compact = content.replace(/\s*([+\-*=<>])\s*/g, "$1");
  if (/^[+-]?[A-Za-z0-9.]+$/.test(compact) || /^[+-]$/.test(compact)) {
    return compact;
  }
  return `(${compact})`;
}

class LatexParser {
  private tokens: LatexToken[];
  private pos = 0;

  constructor(tokens: LatexToken[]) {
    this.tokens = tokens;
  }

  parseAll(): string | null {
    const result = this.parseExpression(new Set());
    if (result === null) return null;
    if (this.pos < this.tokens.length) return null;
    return result;
  }

  private peek(): LatexToken | undefined {
    return this.tokens[this.pos];
  }

  private peekIsSymbol(value: string): boolean {
    const tok = this.peek();
    return tok !== undefined && tok.type === "symbol" && tok.value === value;
  }

  private isCommand(name: string): boolean {
    const tok = this.peek();
    return tok !== undefined && tok.type === "command" && tok.name === name;
  }

  private consumeSymbol(value: string): boolean {
    if (!this.peekIsSymbol(value)) return false;
    this.pos += 1;
    return true;
  }

  private isStop(stop: Set<string>, tok: LatexToken | undefined): boolean {
    if (tok === undefined) return false;
    if (tok.type === "command") return stop.has(`\\${tok.name}`);
    if (tok.type === "symbol") return stop.has(tok.value);
    return false;
  }

  private isBinaryToken(tok: LatexToken): boolean {
    if (tok.type === "symbol") return BINARY_SYMBOLS.has(tok.value);
    if (tok.type === "command") return BINARY_COMMAND_MAP[tok.name] !== undefined;
    return false;
  }

  private readBinaryOperator(): LatexBinaryOp | null {
    const tok = this.peek();
    if (tok === undefined) return null;
    if (tok.type === "symbol") {
      if (BINARY_SYMBOLS.has(tok.value)) {
        this.pos += 1;
        if (tok.value === ",") {
          return { text: ",", leading: "", trailing: " " };
        }
        return { text: tok.value, leading: " ", trailing: " " };
      }
      return null;
    }
    if (tok.type === "command") {
      const mapped = BINARY_COMMAND_MAP[tok.name];
      if (mapped !== undefined) {
        this.pos += 1;
        return { text: mapped, leading: " ", trailing: " " };
      }
    }
    return null;
  }

  private parseExpression(stop: Set<string>): string | null {
    let out = "";
    let haveTerm = false;
    let expectingTerm = true;
    let pendingOp: LatexBinaryOp | null = null;
    while (true) {
      const tok = this.peek();
      if (tok === undefined || this.isStop(stop, tok)) break;
      if (expectingTerm) {
        const term = this.parseTerm(stop);
        if (term === null) return null;
        if (term === "") return null;
        if (haveTerm && pendingOp !== null) {
          out +=
            pendingOp.leading + pendingOp.text + pendingOp.trailing + term;
        } else {
          out += term;
        }
        haveTerm = true;
        expectingTerm = false;
        pendingOp = null;
      } else {
        const op = this.readBinaryOperator();
        if (op === null) break;
        const after = this.peek();
        if (after === undefined || this.isStop(stop, after)) return null;
        pendingOp = op;
        expectingTerm = true;
      }
    }
    return out;
  }

  private parseTerm(stop: Set<string>): string | null {
    let sign = "";
    while (true) {
      const tok = this.peek();
      if (tok === undefined || tok.type !== "symbol") break;
      if (tok.value === "+" || tok.value === "-") {
        sign += tok.value;
        this.pos += 1;
        continue;
      }
      break;
    }
    const product = this.parseProduct(stop);
    if (product === null) return null;
    if (product === "") return sign;
    return sign + product;
  }

  private parseProduct(stop: Set<string>): string | null {
    const factors: string[] = [];
    while (true) {
      const tok = this.peek();
      if (tok === undefined || this.isStop(stop, tok)) break;
      if (tok.type === "command" && tok.name === "bmod") {
        if (factors.length === 0) return null;
        this.pos += 1;
        const nextTok = this.peek();
        if (
          nextTok === undefined ||
          this.isStop(stop, nextTok) ||
          this.isBinaryToken(nextTok)
        ) {
          return null;
        }
        const right = this.parseProduct(stop);
        if (right === null || right === "") return null;
        const left = factors.join(" ");
        factors.length = 0;
        factors.push(`mod(${left}, ${right})`);
        continue;
      }
      if (this.isBinaryToken(tok)) break;
      const factor = this.parseFactor(stop);
      if (factor === null || factor === "") return null;
      factors.push(factor);
    }
    let out = "";
    let previous = "";
    for (const factor of factors) {
      if (out === "") {
        out = factor;
      } else if (
        factor === "%" ||
        factor.startsWith("(") ||
        factor.startsWith("[")
      ) {
        out += factor;
      } else if (
        /^[A-Za-z]$/.test(previous) &&
        /^[A-Za-z]$/.test(factor)
      ) {
        out += factor;
      } else {
        out += ` ${factor}`;
      }
      previous = factor;
    }
    return out;
  }

  private parseBracedGroup(): string | null {
    if (!this.consumeSymbol("{")) return null;
    const inner = this.parseExpression(new Set(["}"]));
    if (inner === null) return null;
    if (!this.consumeSymbol("}")) return null;
    return inner;
  }

  private parseScriptArg(): string | null {
    const tok = this.peek();
    if (tok === undefined) return null;
    if (tok.type === "symbol" && tok.value === "{") {
      return this.parseBracedGroup();
    }
    if (tok.type === "letter" || tok.type === "number") {
      this.pos += 1;
      return tok.value;
    }
    if (tok.type === "command") {
      return this.parseFactor(new Set());
    }
    if (
      tok.type === "symbol" &&
      (tok.value === "(" || tok.value === "|")
    ) {
      return this.parseFactor(new Set());
    }
    return null;
  }

  private parseSuffixes(base: string): string | null {
    let out = base;
    while (true) {
      const tok = this.peek();
      if (tok === undefined || tok.type !== "symbol") break;
      if (tok.value === "^" || tok.value === "_") {
        this.pos += 1;
        const content = this.parseScriptArg();
        if (content === null) return null;
        out += tok.value + formatDesmosScriptContent(content);
        continue;
      }
      if (tok.value === "!" || tok.value === "'") {
        this.pos += 1;
        out += tok.value;
        continue;
      }
      break;
    }
    return out;
  }

  private parseArgumentList(): string[] | null {
    if (!this.consumeSymbol("(")) return null;
    const args: string[] = [];
    if (this.peekIsSymbol(")")) {
      this.pos += 1;
      return args;
    }
    while (true) {
      const arg = this.parseExpression(new Set([",", ")"]));
      if (arg === null) return null;
      args.push(arg);
      if (this.consumeSymbol(",")) {
        if (this.peekIsSymbol(")")) {
          this.pos += 1;
          args.push("");
          break;
        }
        continue;
      }
      if (this.consumeSymbol(")")) break;
      return null;
    }
    return args;
  }

  private parseFunctionApplication(name: string): string | null {
    let head = name;
    while (true) {
      const tok = this.peek();
      if (
        tok !== undefined &&
        tok.type === "symbol" &&
        (tok.value === "^" || tok.value === "_")
      ) {
        this.pos += 1;
        const content = this.parseScriptArg();
        if (content === null) return null;
        head += tok.value + formatDesmosScriptContent(content);
        continue;
      }
      break;
    }
    let result = head;
    if (this.peekIsSymbol("(")) {
      const args = this.parseArgumentList();
      if (args === null) return null;
      result = `${head}(${args.join(", ")})`;
    }
    return this.parseSuffixes(result);
  }

  private parseFactor(stop: Set<string>): string | null {
    void stop;
    const tok = this.peek();
    if (tok === undefined) return null;
    if (tok.type === "letter") {
      this.pos += 1;
      return this.parseSuffixes(tok.value);
    }
    if (tok.type === "number") {
      this.pos += 1;
      return this.parseSuffixes(tok.value);
    }
    if (tok.type === "symbol") {
      if (tok.value === "(") {
        this.pos += 1;
        const inner = this.parseExpression(new Set([")"]));
        if (inner === null) return null;
        if (!this.consumeSymbol(")")) return null;
        return this.parseSuffixes(`(${inner})`);
      }
      if (tok.value === "{") {
        this.pos += 1;
        const inner = this.parseExpression(new Set(["}"]));
        if (inner === null) return null;
        if (!this.consumeSymbol("}")) return null;
        return this.parseSuffixes(`(${inner})`);
      }
      if (tok.value === "|") {
        this.pos += 1;
        const inner = this.parseExpression(new Set(["|"]));
        if (inner === null) return null;
        if (!this.consumeSymbol("|")) return null;
        return this.parseSuffixes(`|${inner}|`);
      }
      return null;
    }
    if (tok.type !== "command") return null;
    const name = tok.name;
    if (name === "frac") {
      this.pos += 1;
      const numerator = this.parseBracedGroup();
      if (numerator === null) return null;
      const denominator = this.parseBracedGroup();
      if (denominator === null) return null;
      return this.parseSuffixes(`(${numerator})/(${denominator})`);
    }
    if (name === "sqrt") {
      this.pos += 1;
      let index: string | null = null;
      if (this.consumeSymbol("[")) {
        const idx = this.parseExpression(new Set(["]"]));
        if (idx === null) return null;
        if (!this.consumeSymbol("]")) return null;
        index = idx;
      }
      const radicand = this.parseBracedGroup();
      if (radicand === null) return null;
      let base: string;
      if (index === null) base = `sqrt(${radicand})`;
      else if (index === "3") base = `cbrt(${radicand})`;
      else base = `nthroot(${index}, ${radicand})`;
      return this.parseSuffixes(base);
    }
    if (name === "left") {
      this.pos += 1;
      const delim = this.peek();
      if (
        delim === undefined ||
        delim.type !== "symbol" ||
        (delim.value !== "(" && delim.value !== "|")
      ) {
        return null;
      }
      this.pos += 1;
      const inner = this.parseExpression(new Set(["\\right"]));
      if (inner === null) return null;
      if (!this.isCommand("right")) return null;
      this.pos += 1;
      const closing = this.peek();
      const expected = delim.value === "(" ? ")" : "|";
      if (
        closing === undefined ||
        closing.type !== "symbol" ||
        closing.value !== expected
      ) {
        return null;
      }
      this.pos += 1;
      const base = delim.value === "(" ? `(${inner})` : `abs(${inner})`;
      return this.parseSuffixes(base);
    }
    if (name === "lfloor" || name === "lceil") {
      this.pos += 1;
      const closingName = name === "lfloor" ? "rfloor" : "rceil";
      const inner = this.parseExpression(new Set([`\\${closingName}`]));
      if (inner === null) return null;
      if (!this.isCommand(closingName)) return null;
      this.pos += 1;
      const commandName = name === "lfloor" ? "floor" : "ceil";
      return this.parseSuffixes(`${commandName}(${inner})`);
    }
    if (name === "operatorname") {
      this.pos += 1;
      if (!this.consumeSymbol("{")) return null;
      let opName = "";
      while (true) {
        const next = this.peek();
        if (next === undefined) return null;
        if (next.type === "symbol" && next.value === "}") {
          this.pos += 1;
          break;
        }
        if (next.type !== "letter") return null;
        opName += next.value;
        this.pos += 1;
      }
      if (!OPERATORNAME_ALLOWED.has(opName)) return null;
      return this.parseFunctionApplication(opName);
    }
    if (
      STANDARD_FUNCTIONS.has(name) ||
      name === "min" ||
      name === "max" ||
      name === "gcd"
    ) {
      this.pos += 1;
      return this.parseFunctionApplication(name);
    }
    if (STRUCTURES.has(name)) {
      this.pos += 1;
      return this.parseSuffixes(name);
    }
    if (name === "pi") {
      this.pos += 1;
      return this.parseSuffixes("pi");
    }
    if (name === "infty") {
      this.pos += 1;
      return this.parseSuffixes("infinity");
    }
    if (GREEK_COMMANDS.has(name)) {
      this.pos += 1;
      return this.parseSuffixes(name);
    }
    if (name === "%") {
      this.pos += 1;
      return this.parseSuffixes("%");
    }
    return null;
  }
}

export function latexToDesmos(latex: string): string | null {
  const tokens = tokenizeLatex(latex);
  if (tokens === null) return null;
  const parser = new LatexParser(tokens);
  const desmos = parser.parseAll();
  if (desmos === null) return null;
  const roundTrip = desmosToLatex(desmos).latex;
  if (
    normalizeLatexForCompare(roundTrip) !==
    normalizeLatexForCompare(latex)
  ) {
    return null;
  }
  return desmos;
}

export function isLosslessDesmos(latex: string): boolean {
  const desmos = latexToDesmos(latex);
  if (desmos === null) return false;
  return (
    normalizeLatexForCompare(desmosToLatex(desmos).latex) ===
    normalizeLatexForCompare(latex)
  );
}
