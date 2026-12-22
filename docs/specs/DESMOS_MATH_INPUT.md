# Desmos-style math input for Sentence — specification & work orders

> SUPERSEDED (2026-12-22): the user rejected the text-conversion approach — the equation input
> must be a real **visual** box editor (Desmos / Casio natural-display style). See
> `docs/specs/VISUAL_MATH_INPUT.md` and `qa/mathv.json` for the active spec. This file describes
> what already shipped (DMI-1..4, `src/lib/desmosMath.ts`, `$...$` inline typing); keep those,
> but the dialog now uses MathLive.

Status: superseded (DMI-1..4 shipped and merged; see note above)
Owner: Sentence repo (`~/Projects/sentence/sentence`)
Work queue: `qa/math.json` (machine-readable; IDs DMI-1 … DMI-4)
Related: `AGENTS.md`, `docs/DESIGN.md`, `src/components/MathDialog.tsx`, `src/editor/KatexMath.tsx`, `src/lib/latex.ts`

---

## 0. One-paragraph goal

Today the equation dialog asks for raw LaTeX (`\frac{-b \pm \sqrt{b^2-4ac}}{2a}`).
Desmos lets people type math the way they say it — `sqrt(x^2+1)/2 <= pi`, `x_1`,
`sin^-1(x)` — and typesets it live. This project adds that typing layer to Sentence:
in the equation dialog the user types **Desmos notation**, sees a live typeset
preview (the dialog already renders KaTeX), and Sentence stores **clean, readable,
compilable LaTeX** in the document model and `.tex`. Raw LaTeX input must keep
working exactly as before, and existing equations must never be rewritten unless
the round trip is provably lossless. Inline math can also be typed directly in the
page as `$...$`.

---

## 1. What Desmos actually does (research, checked 2026-12-22)

Sources: the official keyboard-shortcut page
<https://www.desmos.com/graphingshortcuts> (read in the browser), Desmos Help Center
"Scientific Calculator" and "Keyboard Shortcuts" pages (search snippets; the help
site itself was Cloudflare-walled from this machine), the Desmos API v1.12 docs
(`https://www.desmos.com/api/v1.12/docs/index.html`, expressions are exchanged as
LaTeX), plus third-party typing guides (learnerlabs.app, resolveprep.com,
learndesmos.com) and r/desmos threads.

Documented Desmos shortcuts / behaviours we are copying:

| Desmos action | Typed as | What Desmos shows | LaTeX equivalent |
|---|---|---|---|
| Superscript | `a^b` (SHIFT+6) | aᵇ, exponent box stays open until operator/space | `a^{b}` |
| Subscript | `a_b` (SHIFT+-) | a_b; **a letter followed directly by digits also auto-subscripts: `x1` → x₁** | `a_{b}` |
| Fraction | `/` or `frac` | stacked fraction; numerator = left operand, cursor continues in denominator until operator / arrow / Tab | `\frac{a}{b}` |
| Square root | `sqrt` | radical over the next block | `\sqrt{...}` |
| Cube root | `cbrt` | ∛ over the next block | `\sqrt[3]{...}` |
| nth root | `nthroot` | root with index box | `\sqrt[n]{...}` |
| Sum / product / integral | `sum`, `prod`, `int` | ∑ / ∏ / ∫ templates with from/to (lower/upper) boxes | `\sum_{}^{}`, `\prod_{}^{}`, `\int_{}^{}` |
| Pi, theta | `pi`, `theta` | π, θ (Greek names expand to symbols) | `\pi`, `\theta` |
| Arrow | `->` | → | `\to` |
| Inequalities | `<=`, `>=` | ≤, ≥ | `\le`, `\ge` |
| Prime | `'` | a′ | `'` |
| Absolute value | `|a|`, `abs` | bars | `|a|`, `\left|a\right|` |
| Times | `*` | · | `\cdot` |
| Implicit multiplication | `2x`, `2(x+1)`, `x(x+1)`, `(x+1)(x-1)`, `2sin(x)` | juxtaposition | `2x`, `2(x+1)`, … |
| Auto-closing parens | `(` | Desmos inserts the matching `)` (Help Center: "automatically adds a closing parenthesis whenever you type an opening one") | — |
| Function names | `sin`, `cos`, `tan`, `ln`, `log`, `exp`, … | function with argument; inverse trig via `sin^-1` | `\sin`, `\ln`, `\sin^{-1}` |
| Log with base | `log_2(x)` | log base 2 | `\log_{2}(x)` |
| Live typesetting | any of the above | the expression is rendered typeset as you type; operators drop you back to baseline | KaTeX preview |

Desmos features deliberately **out of scope** for Sentence (graphing-calculator
specifics): plotting/sliders, lists `[1,2]`, intervals, piecewise `{x<0: -x}`, sets,
regressions `~`, `nCr/nPr`, statistics functions, angle mode toggle, degree symbol
typing. Piecewise/cases and matrices keep being written in LaTeX mode.

---

## 2. Product decisions (fixed; do not re-litigate in agent runs)

1. **Two modes in the equation dialog.** A segmented control switches the field
   between **Desmos** (plain-text Desmos notation, live typeset via KaTeX preview) and
   **LaTeX** (today's raw-LaTeX textarea, unchanged). The field itself stays plain
   text (a textarea); the *preview* below it is the live typeset render. No structural
   WYSIWYG caret/box editor in v1 — the preview provides the Desmos live-typesetting
   feedback, and the LaTeX tab is always the exact source of truth.
2. **The stored value is always canonical LaTeX.** In Desmos mode, preview and submit
   use `desmosToLatex(text).latex`. In LaTeX mode the text is stored as typed (today's
   behaviour). The `.tex` export path is untouched: math nodes keep `attrs.latex`.
3. **Default mode.** New equations open in Desmos mode. Editing an existing equation
   opens in Desmos mode only when `isLosslessDesmos(initialLatex)` is true, otherwise
   in LaTeX mode. `environment !== ""` (align/gather blocks) always opens in LaTeX
   mode, and the Desmos toggle is unavailable there (disabled with title explaining
   environments are LaTeX-only).
4. **Never break existing equations.** Toggling Desmos→LaTeX writes the converted
   LaTeX. Toggling LaTeX→Desmos is only allowed when `latexToDesmos` returns a value;
   otherwise keep LaTeX mode and show a short inline notice. Submitting in LaTeX mode
   must produce byte-identical LaTeX to today.
5. **Never emit broken LaTeX.** `desmosToLatex` must never throw for any input string
   and its output must render in KaTeX (as a full or partial expression) — unclosed
   groups and dangling functions/operators close implicitly as empty groups where
   needed (see §3.6). Invalid *LaTeX passthrough* can still make the existing
   `latexHasError` check flag the preview and disable Insert (as today).
6. **Numbers.** All exponents in emitted LaTeX are braced (`x^{2}`, not `x^2`); binary
   operators get single spaces (`x + 1`, `a = b`); implicit products are juxtaposed
   without inserted operators (`2x`, `(x+1)(y+1)`). This canonical style is what the
   tests assert.
7. **No new runtime dependencies.** KaTeX and the rest are already installed. No
   parser library; the syntax engine is hand-written TypeScript.
8. **Docs/tokens.** UI follows `docs/DESIGN.md`: existing CSS variables/tokens only,
   no new hard-coded colours, `aria-label` on icon-only controls, keyboard reachable.
   Do not introduce horizontal scrolling; palette buttons wrap in a compact grid
   (≤ 3 rows in the dialog width).

---

## 3. The syntax engine — `src/lib/desmosMath.ts` (normative)

Owned by DMI-1. Exported API (imported by later items; keep exact names & shapes):

```ts
export type MathInputMode = "latex" | "desmos";

export interface DesmosConversion {
  /** Complete-as-possible LaTeX for the typed text. Never empty-crashes;
   *  "" for an empty/whitespace-only input. */
  latex: string;
  /** Soft notes (non-blocking) for the UI. Empty for clean input. */
  notices: string[];
}

export interface DesmosCommand {
  name: string;            // typed token, e.g. "sqrt", "pi", "sin", "alpha"
  kind: "function" | "structure" | "constant" | "greek";
  insert: string;          // what accepting the suggestion writes (see §4.3)
  detail: string;          // short human description, e.g. "sine"
}

export function desmosToLatex(input: string): DesmosConversion;
export function desmosSuggestions(prefix: string): DesmosCommand[];
export function latexToDesmos(latex: string): string | null;
export function isLosslessDesmos(latex: string): boolean;
export function normalizeLatexForCompare(latex: string): string;
```

### 3.1 Tokenisation

- Whitespace separates tokens and is otherwise insignificant except where stated
  (it closes exponent/subscript operands and fraction denominators; it separates
  identifiers so `pi x` is π·x, not the identifier `pix`).
- Numbers: `12`, `3.5`, `.5`.
- Identifiers: maximal runs of ASCII letters `[A-Za-z]+`, case-sensitive.
- LaTeX passthrough: a `\` followed by letters (or one non-letter) is a control
  sequence; any immediately following balanced `{...}` groups and `[...]` optional
  arguments belong to the control sequence and are copied through verbatim (with
  unclosed groups closed implicitly at EOF, see §3.6). E.g. `\frac{1}{2}`,
  `\sqrt[3]{x}`, `\alpha`, `\%` pass through unchanged; a `\frac{1}{2} + sqrt(4)`
  mixes both worlds.
- Operators: `+ - * / ^ _ ! ' = < > ( ) [ ] { } | , %` and the pairs `<=`, `>=`,
  `->`, `!=` (longest match first; `!=` is a Sentence convenience, Desmos itself uses
  ≤ ≥ →). Unicode accepted: `π θ ≤ ≥ → · × ∞` and `−` (U+2212) for `-`.
- `%` is never emitted raw (in LaTeX it starts a comment): a bare `%` converts to `\%`.

### 3.2 Keywords and conversions

Recognised identifier tokens (case-sensitive; when two names collide, longer wins):

- **Constants:** `pi` → `\pi`, `infinity` → `\infty`.
- **Greek lower:** `alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu
  nu xi omicron rho sigma tau upsilon phi chi psi omega` → `\<name>`.
- **Greek upper:** `Gamma Delta Theta Lambda Xi Pi Sigma Upsilon Phi Psi Omega` → `\<Name>`.
- **Functions (unary, applied as `name(arg)` or `name atom`):**
  `sin cos tan csc sec cot sinh cosh tanh coth arcsin arccos arctan ln log exp sqrt
  cbrt abs floor ceil round sign`
  → output control words: `\sin`, `\cos`, …, `\arcsin` … `\ln`, `\log`, `\exp`,
  `\lfloor x \rfloor`, `\lceil x \rceil`, `\left|x\right|` (for `abs`),
  `\operatorname{round}(x)`, `\operatorname{sign}(x)`, `\operatorname{sech}`-style
  names for any non-standard function (`sech`, `csch` if supported).
- **Multi-argument functions:** `min`, `max`, `gcd` → `\min(a, b)`, `\max(a, b)`,
  `\gcd(a, b)`; `lcm` → `\operatorname{lcm}(a, b)`; `nthroot(n, x)` →
  `\sqrt[n]{x}`; `log(a, b)` is NOT special (use `log_b(a)`); `mod(a, b)` →
  `a \bmod b`; `frac(a, b)` → `\frac{a}{b}` (Sentence convenience for the Desmos
  `frac` template).
- **Structures:** `sum` → `\sum`, `prod` → `\prod`, `int` → `\int`, `lim` → `\lim`.
  They are atoms; ordinary `_` and `^` after them attach as sub/superscript, so
  `sum_(n=1)^10 n^2` → `\sum_{n=1}^{10} n^{2}`, `int_0^1 x^2 dx` →
  `\int_{0}^{1} x^{2} dx`, `lim_(x->0) sin(x)/x` → `\lim_{x \to 0} \frac{\sin(x)}{x}`.
- **Operator words:** `to` is not required; `->` maps to `\to`. `<=` → `\le`,
  `>=` → `\ge`, `!=` → `\ne`, `*` → `\cdot`, `×` → `\times`, `·` → `\cdot`.
- **Unknown identifiers** (any identifier not in the tables above, e.g. `foo`, `and`,
  `mc`): treated as the product of their letters, emitted verbatim as those letters
  (LaTeX italic product), and one notice is added:
  `Unknown word "foo" treated as variables`. (`pi`, `theta`, etc. are reserved.)
- **Single letters** (and letters after unknown-word splitting) followed directly by
  digits with no space auto-subscript, like Desmos: `x1` → `x_{1}`, `x12` → `x_{12}`,
  `2x1` → `2x_{1}`, while `x 1` (space) → `x1` juxtaposition (`x` then `1`), and
  `pi2` is `\pi2` (keywords don't auto-subscript). Auto-subscript stops at a letter:
  `x1y` → `x_{1}y`.
- **Unicode letters directly map** as if typed as their names: `π`→`\pi`, `θ`→`\theta`,
  `≤`→`\le`, `≥`→`\ge`, `→`→`\to`, `∞`→`\infty`.

### 3.3 Implicit multiplication

Adjacent atoms with no operator multiply by juxtaposition, emitted with no inserted
symbol: `2x`, `2pi` → `2\pi`, `2(x+1)` → `2(x + 1)`, `(x+1)(x-1)` as is,
`x y` → `xy`, `2 sin(x)` → `2\sin(x)`, `theta x` → `\theta x`.
**Control-word spacing rule:** when an emitted control word (`\pi`, `\theta`,
`\sum`, …) is immediately followed by an ASCII letter, insert one space
(`\pi x`, `\theta y`, `\sum n^{2}`) so the command does not swallow the letter;
otherwise no space (`2\pi`, `\pi(x + 1)`, `\pi\theta`).

### 3.4 Postfix: `^`, `_`, auto-subscript, `!`, `'`

`^` and `_` take the tightest operand after them:
1. if the next character is `(` → the balanced group inside the parentheses becomes
   the operand and the parentheses are consumed: `x^(n+1)` → `x^{n + 1}`,
   `sum_(n=1)^10` → `\sum_{n=1}^{10}`;
2. if the next character is `{` → the group inside the braces is the operand:
   `x^{n+1}` → `x^{n + 1}` (does not need to be LaTeX-valid);
3. an optional sign `-` or `+` directly after `^`/`_` is part of the operand:
   - sign + atom run: `x^-1` → `x^{-1}`, `x^+2` → `x^{+2}`;
   - sign + parenthesised group: the group keeps its parentheses inside the braces:
     `x^-(n+1)` → `x^{-(n + 1)}`;
4. otherwise the operand is the following run of `[A-Za-z0-9.]+` (no spaces, stops at
   operators, braces, parens, spaces): `x^2` → `x^{2}`, `x^2y` → `x^{2y}` (matches
   Desmos where the exponent box stays open until an operator/space), `x^2 + 1` →
   `x^{2} + 1`, `x^ab` → `x^{ab}`, `x^2 y` → `x^{2}y`;
5. if nothing follows (EOF, space or operator) → empty operand: `x^` → `x^{}`,
   `x_` → `x_{}`.

Chained sub/superscripts on the same base work left to right: `x_1^2` →
`x_{1}^{2}`, `x^2_1` → `x^{2}_{1}`. A doubled superscript (`x^2^3`) is malformed
LaTeX; emit `x^{2}^{3}` (KaTeX flags it invalid — acceptable, and it is not part of
the acceptance corpus). `!` and `'` are postfix and pass through unchanged (`5!`,
`f'(x)`).

### 3.5 Fractions: `/` and `frac`

`/` builds `\frac{numerator}{denominator}`:
- **Numerator** = the tight product immediately before the `/` back to the nearest
  explicit operator (`+`, `-` binary, `*`, `=`, `<`, `>`, `<=`, `>=`, `->`, `!=`, `,`,
  `|`, opening bracket): `2x/3` → `\frac{2x}{3}`, `x^2/4` → `\frac{x^{2}}{4}`,
  `sin(x)/x` → `\frac{\sin(x)}{x}`, `-x/2` → `\frac{-x}{2}`, `(a+b)/c` →
  `\frac{a + b}{c}`, `a/b/c` → `\frac{\frac{a}{b}}{c}` (left associative).
- **Denominator** = a tight factor after the `/`:
  - a parenthesised group `( ... )` → contents without the parentheses:
    `a/(b+c)` → `\frac{a}{b + c}`, `1/(1 + 1/x)` → `\frac{1}{1 + \frac{1}{x}}`;
  - a braced group `{...}` → contents;
  - otherwise the immediately following run `[A-Za-z0-9.]+` with **no spaces**
    (Desmos keeps the denominator box active): `1/2` → `\frac{1}{2}`,
    `1/2x` → `\frac{1}{2x}`, `a/b` → `\frac{a}{b}`. A space, operator, comma or
    closing bracket ends the denominator: `1/2 x` → `\frac{1}{2} x`,
    `1/2 + 1` → `\frac{1}{2} + 1`.
  - `a/` at EOF → `\frac{a}{}`, `/x` → `\frac{}{x}` (partial).
- Parentheses that directly wrap a numerator or denominator are consumed (one level):
  `(a+b)/c` keeps no parentheses; `((a+b))/c` → `\frac{(a + b)}{c}`.
  A parenthesised group elsewhere is preserved: `(x+1)` → `(x + 1)`,
  `(1/2)` → `(\frac{1}{2})`, `x*(y+1)` → `x \cdot (y + 1)`.
- `frac(a, b)` → `\frac{a}{b}` (arguments are expressions; `frac(1, x + 1)` →
  `\frac{1}{x + 1}`).

### 3.6 Function application & groups

- `name(` … `)` applies the function to the group: `sqrt(x^2 + 1)` →
  `\sqrt{x^{2} + 1}`, `sin(x)` → `\sin(x)`, `log_2(x)` → `\log_{2}(x)`,
  `sin^-1(x)` → `\sin^{-1}(x)`, `sin^2(x)` → `\sin^{2}(x)`,
  `sin^2 x` → `\sin^{2}(x)`.
- Without parentheses, a **unary** function applies to the next single primary atom
  (number, letter/symbol, group, or command run): `sqrt 2` → `\sqrt{2}`,
  `sin x` → `\sin(x)`, `ln (x+1)` → `\ln(x + 1)`.
  Multi-argument functions (`nthroot`, `log_b` needs `(`, `min`, `max`, `gcd`, `lcm`,
  `mod`, `frac`) require parentheses.
- `sqrt` output always uses braces (`\sqrt{...}`), never parens. `cbrt(x)` →
  `\sqrt[3]{x}`; `nthroot(n, x)` → `\sqrt[n]{x}`.
- Function arguments are emitted parenthesised even when the user typed none
  (`sin x` → `\sin(x)`).
- **Partial / unclosed input (must render in KaTeX):**
  - unclosed `(` groups closed at EOF: `(x + 1` → `(x + 1)`, `sqrt(2` → `\sqrt{2}`;
  - dangling function with no argument at all: `sqrt` → `\sqrt{}` (the macro
    requires an argument), other functions → bare control word (`sin` → `\sin`);
  - dangling operators stay: `x +` → `x +`, `x =` → `x =`;
  - unclosed LaTeX passthrough groups: `\mathbf{` → `\mathbf{}` (close the brace so
    KaTeX does not report a fatal parse error).
  - unmatched closing `)` is dropped silently (notice optional).
  - `|` passes through as typed (`|x|` → `|x|`, `|x` → `|x` — KaTeX accepts).
- Empty / whitespace-only input → `{ latex: "", notices: [] }`.

### 3.7 Canonical examples (the acceptance corpus; also copy into tests)

| Input (Desmos mode) | `desmosToLatex(input).latex` |
|---|---|
| `x + 1` / `x+1` | `x + 1` |
| `2x + 3y` | `2x + 3y` |
| `2 pi` | `2\pi` |
| `pi x` | `\pi x` |
| `pi(x+1)` | `\pi(x + 1)` |
| `theta` | `\theta` |
| `alpha beta` | `\alpha\beta` |
| `x^2` | `x^{2}` |
| `x^2 + 1` | `x^{2} + 1` |
| `2^10` | `2^{10}` |
| `x^(n+1)` | `x^{n + 1}` |
| `x^{n+1}` | `x^{n + 1}` |
| `x^2y` | `x^{2y}` |
| `x^2 y` | `x^{2}y` |
| `x^-1` | `x^{-1}` |
| `x_1` | `x_{1}` |
| `x1` | `x_{1}` |
| `x12` | `x_{12}` |
| `2x1` | `2x_{1}` |
| `pi2` | `\pi2` |
| `x_1^2` | `x_{1}^{2}` |
| `log_2(x)` | `\log_{2}(x)` |
| `log(x)` | `\log(x)` |
| `ln(x)` | `\ln(x)` |
| `exp(x)` | `\exp(x)` |
| `sin(x)` | `\sin(x)` |
| `sin x` | `\sin(x)` |
| `sin^2(x)` | `\sin^{2}(x)` |
| `sin^-1(x)` | `\sin^{-1}(x)` |
| `arcsin(x)` | `\arcsin(x)` |
| `abs(x)` | `\left|x\right|` |
| `|x - 1|` | `|x - 1|` |
| `sqrt(x^2 + 1)` | `\sqrt{x^{2} + 1}` |
| `sqrt 2` | `\sqrt{2}` |
| `sqrt(2` | `\sqrt{2}` |
| `sqrt` | `\sqrt{}` |
| `cbrt(8)` | `\sqrt[3]{8}` |
| `nthroot(3, x)` | `\sqrt[3]{x}` |
| `floor(x)` | `\lfloor x \rfloor` |
| `ceil(x)` | `\lceil x \rceil` |
| `round(x)` | `\operatorname{round}(x)` |
| `min(a, b)` | `\min(a, b)` |
| `gcd(a, b)` | `\gcd(a, b)` |
| `mod(a, b)` | `a \bmod b` |
| `frac(1, x + 1)` | `\frac{1}{x + 1}` |
| `1/2` | `\frac{1}{2}` |
| `(a + b)/c` | `\frac{a + b}{c}` |
| `a/(b + c)` | `\frac{a}{b + c}` |
| `2x/3` | `\frac{2x}{3}` |
| `1/2x` | `\frac{1}{2x}` |
| `1/2 x` | `\frac{1}{2} x` |
| `x^2/4` | `\frac{x^{2}}{4}` |
| `a/b/c` | `\frac{\frac{a}{b}}{c}` |
| `1/` | `\frac{1}{}` |
| `-x/2` | `\frac{-x}{2}` |
| `sin(x)/x` | `\frac{\sin(x)}{x}` |
| `1/(1 + 1/x)` | `\frac{1}{1 + \frac{1}{x}}` |
| `(1/2)` | `(\frac{1}{2})` |
| `x*(y+1)` | `x \cdot (y + 1)` |
| `2 * x` | `2 \cdot x` |
| `2 × x` | `2 \times x` |
| `x <= 1` | `x \le 1` |
| `x >= 1` | `x \ge 1` |
| `x -> 0` | `x \to 0` |
| `x -> 0^+` | `x \to 0^{+}` |
| `x != 0` | `x \ne 0` |
| `x = 2` | `x = 2` |
| `a < b` | `a < b` |
| `sum_(n=1)^10 n^2` | `\sum_{n=1}^{10} n^{2}` |
| `sum n^2` | `\sum n^{2}` |
| `int_0^1 x^2 dx` | `\int_{0}^{1} x^{2} dx` |
| `prod_(k=1)^n k` | `\prod_{k=1}^{n} k` |
| `lim_(x->0) sin(x)/x` | `\lim_{x \to 0} \frac{\sin(x)}{x}` |
| `\frac{1}{2}` | `\frac{1}{2}` |
| `\frac{1}{2} + sqrt(4)` | `\frac{1}{2} + \sqrt{4}` |
| `\sqrt[3]{x}` | `\sqrt[3]{x}` |
| `\alpha + beta` | `\alpha + \beta` |
| `\text{hello}` | `\text{hello}` |
| `50%` | `50\%` |
| `5!` | `5!` |
| `f'(x)` | `f'(x)` |
| `foo(x)` | `foo(x)` + notice about `foo` |
| `(x + 1` | `(x + 1)` |
| `x +` | `x +` |
| `` (empty/blank) | `` |

Spacing inside groups follows the same rules (`x^(n+1)` → `x^{n + 1}`).

### 3.8 Reverse conversion `latexToDesmos` & lossless guard

`latexToDesmos(latex)` returns Desmos-notation text for the LaTeX subset this
converter produces/handles, and returns **null** for anything it cannot represent
completely and unambiguously. It must cover at least:

- `\frac{a}{b}` → `(a)/(b)` (or tighter where safe; any form that round-trips);
- `\sqrt{x}` → `sqrt(x)`; `\sqrt[3]{x}` → `cbrt(x)`; `\sqrt[n]{x}` → `nthroot(n, x)`;
- `x^{2}` → `x^2`; `x_{1}` → `x_1`; `x^{n+1}` → `x^(n+1)`; `x_{ab}` → `x^ab` or
  `x^(ab)`; both round-trip.
- `\pi`→`pi`, `\theta`→`theta`, other Greek `\alpha`→`alpha` … (reverse the table);
  `\infty`→`infinity`; `\le`/`\leq`→`<=`, `\ge`/`\geq`→`>=`, `\ne`/`\neq`→`!=`,
  `\to`→`->`, `\cdot`→`*`, `\times`→`×`.
- `\sin`→`sin`, `\sin^{-1}`→`sin^-1`, `\sin^{2}`→`sin^2`, `\ln`→`ln`, `\log`→`log`,
  `\log_{b}`→`log_b`, `\arcsin`→`arcsin`, `\exp`→`exp`, `\lfloor…\rfloor`→`floor(…)`,
  `\lceil…\rceil`→`ceil(…)`, `\min`/`\max`/`\gcd`/`\operatorname{round|sign|lcm|sech|csch}`
  → `min(…)` etc., `a \bmod b` → `mod(a, b)`, `\left|x\right|` → `abs(x)`, `|x|`→`|x|`,
  `\sum`→`sum`, `\prod`→`prod`, `\int`→`int`, `\lim`→`lim` with their sub/superscripts
  written `_`/`^`.
- `50\%`→`50%`; `'` and `!` unchanged; decimals unchanged.
- **Null (cannot round-trip):** any `\begin{...}`/`\end{...}`, `\\`, `&`, `\text`,
  `\mathrm`, `\mathbf`, `\left<delimiter other than ( ) | >`, matrices, `cases`,
  `\operatorname{unknown}`, spacing macros (`\,`, `\;`, `\!`, `\quad`, `\qquad`),
  `\displaystyle`, `\limits`, color/size macros, unknown commands, multi-line input,
  or anything the reverse parser does not understand. When in doubt return null.

`normalizeLatexForCompare(latex)` canonicalises whitespace/brace variants for the
round-trip check:
1. collapse all whitespace runs to one space and trim;
2. protect a single space after a control word before an ASCII letter
   (`\pi x` stays separated), then remove all remaining whitespace;
3. restore protected spaces;
4. unbrace single-token scripts: `x^{2}`→`x^2`, `x_{n}`→`x_n` (only groups of one
   alphanumeric character after `^` or `_`);
5. unify synonyms `\leq`→`\le`, `\geq`→`\ge`, `\neq`→`\ne`;
6. drop `\left` and `\right` (so `\left|x\right|` ≡ `|x|` and `\left(…\right)` ≡ `(…)`).

`isLosslessDesmos(latex)` is true iff `latexToDesmos(latex)` is non-null and
`normalizeLatexForCompare(desmosToLatex(desmos).latex) === normalizeLatexForCompare(latex)`.
Spot checks that must be **true**: `E = mc^2`, `a=b`, `\frac{1}{2}`,
`\sqrt{x^{2} + 1}`, `\sin^{-1}(x)`, `\sum_{n=1}^{10} n^{2}`, `\left|x\right|`,
`\pi x`, `50\%`. Must be **false**: `\frac{`, `\text{katex-error}`,
`\begin{align} a &= b \end{align}`, `\begin{pmatrix}1\\2\end{pmatrix}`,
`\mathbf{x}`, `\alpha \, \beta`.

### 3.9 `desmosSuggestions(prefix)`

- `prefix` is the ASCII-letter word immediately before the caret (caller extracts it).
  Empty prefix → `[]`. Case-sensitive match on `name` start; exact match first, then
  alphabetical within kind; kind order: function, structure, constant, greek. Cap 8.
- Covers every keyword in §3.2 (functions, structures, constants, greek names,
  `arcsin` etc.). Aliases like `infty`? no — only the canonical names listed.
- `insert` semantics:
  - function: `"name("` (no closing paren; the converter auto-closes partial input,
    and users type the argument) — except multi-arg functions use `"name("`.
  - structure: `"sum "`, `"prod "`, `"int "`, `"lim "` (trailing space).
  - constant / greek: `"pi "`, `"theta "`, `"alpha "` (trailing space so a typed letter
    next starts a new word, e.g. accepting `pi` then typing `x` gives `pi x` not `pix`).
- `detail`: one-line human hint used as the option's secondary text:
  e.g. `sin` → `sine`, `sqrt` → `square root`, `pi` → `π`, `sum` → `summation`,
  `alpha` → `α`.

### 3.10 Robustness

- `desmosToLatex` never throws: fuzz it in tests with a few hundred random strings from
  the token alphabet plus truncated prefixes of every corpus example; every output must
  be a string, and every output for a complete corpus example must render with
  `katex.renderToString(latex, { throwOnError: true, strict: false })` without error
  (partial inputs from the §3.7 partial rows must not throw either; `\mathbf{}` style
  closures keep KaTeX happy).
- No `any`; strict TS (`npx tsc -b` clean).
- Add a Tectonic compile test in `src/lib/desmosMath.tectonic.test.ts` (skipped unless
  `SENTENCE_TECTONIC_TEST=1`, same engine-path resolution as
  `src/lib/tectonic.integration.test.ts`): compile a tiny
  `\documentclass{article}\usepackage{amsmath,amssymb}` document containing a sample
  of converted outputs (fraction, sqrt, sum, int, lim, abs, log base, le, ge, to,
  ne, bmod, lfloor, operatorname) and assert Tectonic exits 0.

---

## 4. The equation dialog — `src/components/MathDialog.tsx` (DMI-3)

Owned by DMI-3 (files: `src/components/MathDialog.tsx`, `src/styles.css`,
`src/components/MathDialog.test.tsx`, `src/components/MathPalette.tsx` integration).
DMI-2 owns `src/lib/mathPalette.ts` + `src/components/MathPalette.tsx` + their tests.

### 4.1 Mode switch

- Segmented control above the field: buttons **Desmos** and **LaTeX** inside a
  `role="group" aria-label="Math input mode"`, each `aria-pressed`; styled with
  existing tokens (active = accent). 44 px-ish hit area per existing dialog controls.
- State `mode: MathInputMode`. Initial mode on open:
  - new equation (`initialLatex.trim() === ""`): `"desmos"`;
  - editing: `isLosslessDesmos(initialLatex)` ? `"desmos"` : `"latex"`;
  - `environment !== ""` (align/gather/etc.): `"latex"`, Desmos button `disabled`
    with `title="Environment blocks use LaTeX source"`.
- Switching:
  - `desmos → latex`: field text becomes `desmosToLatex(text).latex`;
  - `latex → desmos`: `t = latexToDesmos(text)`; if `t !== null` field becomes `t`;
    else stay in `"latex"` mode and show a one-line notice in the existing error
    message slot (`role="status"`, non-blocking, does not disable Insert):
    `"That LaTeX can't be represented in Desmos-style input yet; staying in LaTeX mode."`
- Changing mode resets any open suggestion list; caret placed at end of field.

### 4.2 Field, preview, validation, submit

- The field is still a textarea (`rows={3}`, `autoFocus`), aria-label / `<span>` label
  is `"Desmos-style math"` in Desmos mode and `"LaTeX source"` in LaTeX mode.
  Placeholder in Desmos mode: `sqrt(x^2 + 1) / 2 <= pi`; LaTeX mode keeps today's.
- `renderedLatex = mode === "desmos" ? desmosToLatex(text).latex : text`.
- Preview: existing `.math-preview` renders `renderLatex(renderedLatex, display, environment)`.
- Validity: existing `latexHasError(renderedLatex, display, environment)` (plus blank
  line / unclosed-comment checks on `renderedLatex`) drives `invalid`, `aria-invalid`
  and the disabled Insert/Update button. Error strings unchanged. Empty check uses
  `renderedLatex.trim()`: a Desmos input that converts to empty (e.g. only spaces)
  disables Insert.
- Notices: when `mode === "desmos"` and `desmosToLatex(text).notices` is non-empty and
  the dialog is not already showing a blocking error, render them as a muted
  `role="status"` line under the field (`.math-notice`). They never block submit.
- Submit (`Insert`/`Update`, or Ctrl/Cmd+Enter): `onSubmit(renderedLatex.trim(), options)`
  — in LaTeX mode this is exactly today's output.
- Ctrl/Cmd+Enter still submits from the textarea; when the suggestion listbox is open,
  plain `Enter` accepts the highlighted suggestion instead.

### 4.3 Autocomplete listbox (Desmos mode only)

- While typing in the field, extract the word immediately before the caret matching
  `/[A-Za-z]+$/` (min length 1). `desmosSuggestions(word)`; when non-empty, show a
  listbox anchored under the textarea (positioned within a relative wrapper; max 8
  rows, scrolls if needed).
- Markup: `role="listbox"` `aria-label="Math commands"`, options `role="option"`
  `aria-selected`, showing `name` + muted `detail`; highlight the active row.
- Keyboard (capture on the textarea keydown while open):
  - `ArrowDown`/`ArrowUp` move (wrap around); `Home`/`End` optional;
  - `Enter` or `Tab` accepts the active option and calls `preventDefault()` so focus
    does not leave the dialog;
  - `Escape` closes the list without closing the dialog (and keeps it closed while the
    same word is being typed; reopening happens when the word changes);
  - continuing to type updates the list; if no suggestions, the list hides.
- Mouse: `onMouseDown` (preventDefault to keep focus) / click accepts the option.
- Accepting replaces the word range `[wordStart, caret)` with `command.insert`, leaving
  any text after the caret intact, sets the caret to `wordStart + insert.length`, closes
  the list, and refocuses the textarea. React controlled-state caret restore uses
  `requestAnimationFrame` + `setSelectionRange` like the existing `insertSnippet`.
- `blur` closes the list (but not on option mousedown — preventDefault keeps focus).
- The listbox exists only in Desmos mode; LaTeX mode has no suggestions.

### 4.4 Auto-pairing (Desmos mode only)

Desmos adds the closing delimiter when you type an opening one; copy that minimally in
the textarea keydown handler (Desmos mode, no modifiers, collapsed selection):
- typing `(` inserts `()` with the caret between; typing `{` inserts `{}`; typing `|`
  inserts `||` with caret between. Typing a closing `)`/`}`/`|` when the caret sits
  immediately before the same closing character just moves the caret over it (no
  duplicate). Backspace when the caret is between an empty auto-inserted pair deletes
  both characters. All updates go through the same controlled `setText` + caret restore.
  This behaviour must not fire when the suggestion listbox handles the key or when text
  is selected (then the selection is just replaced).
- Not required in LaTeX mode.

### 4.5 Palette (uses DMI-2)

Replace the flat `TEMPLATES` row with `<MathPalette mode={mode} onInsert={(insert, caretFromEnd) => ...} />`
(see §5). Insertion puts `insert` at the caret in the field and places the caret
`caretFromEnd` characters from the inserted text's end (then refocuses). Keys existing:
templates from today's list keep being available (fraction, sqrt, x², xₙ, ∫, Σ, α, β,
π, λ, ∞, ≤, ≥, ≈, ×, ±) plus Desmos staples (cbrt, nthroot, abs, sin, cos, tan, ln,
log, sum, prod, int, lim, θ, φ, σ, μ, ≠, →, −). In LaTeX mode a palette button inserts
its `latex` string; in Desmos mode its `desmos` string.

### 4.6 Help line

A compact `<details className="math-typing-help">` under the palette (Desmos mode only):
summary `"Desmos-style shortcuts"`, listing in one grid: `sqrt(  cbrt(  nthroot(n, x)
x^2  x_1 or x1  a/b  frac(a, b)  abs(x) or |x|  pi  theta  <=  >=  ->  !=  sin(  ln(
log_2(x)  sum_(n=1)^10  int_0^1  lim_(x->0)` with a one-line note that raw LaTeX
(`\frac{1}{2}`) also works in Desmos mode. No marketing copy.

### 4.7 Tests (Vitest, existing jsdom/SSR style)

- Keep every existing `MathDialog.test.tsx` assertion passing unchanged (they render
  with `renderToStaticMarkup`; e.g. `E = mc^2` opens in Desmos mode and still renders
  the KaTeX span with Insert enabled; `\frac{` still blocks; numbered/label logic
  unchanged; `\text{katex-error}` opens in LaTeX mode and renders fine).
- Add tests for: mode toggle present with aria-pressed; new equation defaults to
  Desmos; lossless existing opens Desmos; non-lossless opens LaTeX; environment forces
  LaTeX & disables Desmos; converted preview HTML contains the expected KaTeX (e.g.
  input `1/2` produces a fraction in markup); submit passes converted LaTeX via a
  component-level test (use `// @vitest-environment jsdom` + `react-dom/client` like
  `Sidebar.test.tsx` if SSR can't exercise handlers — follow existing component test
  conventions); suggestion extraction/replacement logic (can be pure-helper tested);
  auto-pairing helper tests; switching modes converts the field and the lossless guard
  blocks the unsafe direction.
- No test may call the network or Tauri.

---

## 5. The palette — `src/lib/mathPalette.ts` + `src/components/MathPalette.tsx` (DMI-2)

Owned by DMI-2. Independent of DMI-1 (no imports from `desmosMath.ts`; a plain data
table). Contract:

```ts
export interface MathPaletteItem {
  id: string;
  label: string;        // visible text/glyph, e.g. "√", "a/b", "x²", "π", "≤"
  title: string;        // tooltip, e.g. "Square root — sqrt("
  ariaLabel: string;    // e.g. "Insert square root"
  desmos: string;       // inserted in Desmos mode
  latex: string;        // inserted in LaTeX mode (keep today's snippets where they exist)
  caretFromEnd: number; // chars to move caret left after inserting (default 0)
}

export interface MathPaletteGroup {
  id: string;           // "basics" | "symbols" | "functions" | "structures"
  title: string;        // visible group label, short: "Basic", "Symbols", "Functions", "Structures"
  items: MathPaletteItem[];
}

export const MATH_PALETTE: MathPaletteGroup[];

interface MathPaletteProps {
  mode: "desmos" | "latex";
  onInsert: (text: string, caretFromEnd: number) => void;
}
export default function MathPalette(props: MathPaletteProps): JSX.Element;
```

Required items (extend the existing TEMPLATES; keep today's snippets working):
- Basic (values are `caretFromEnd`, i.e. how far left of the inserted text's end the
  caret lands):
  - fraction `a/b`: desmos `()/()` caretFromEnd 4 (caret inside the first parens);
    latex `\frac{}{}` caretFromEnd 3;
  - power `x²`: desmos `^{}` caretFromEnd 1; latex `^{2}` caretFromEnd 0;
  - power template `^`: desmos `^{}` caretFromEnd 1; latex `^{}` caretFromEnd 1;
  - subscript `xₙ`: desmos `_{}` caretFromEnd 1; latex `_{n}` caretFromEnd 0;
  - sqrt: desmos `sqrt()` caretFromEnd 1; latex `\sqrt{}` caretFromEnd 1;
  - cbrt: desmos `cbrt()` caretFromEnd 1; latex `\sqrt[3]{}` caretFromEnd 1;
  - nthroot: desmos `nthroot(, )` caretFromEnd 3 (caret just before the comma, so the
    index is typed first); latex `\sqrt[]{}` caretFromEnd 4;
  - abs: desmos `abs()` caretFromEnd 1; latex `\left|\right|` caretFromEnd 7;
  - bars `|x|`: desmos `||` caretFromEnd 1; latex `||` caretFromEnd 1.
- Symbols: `π` (desmos `pi `, latex `\pi`), `θ` (`theta `, `\theta`), `α` (`alpha `,
  `\alpha`), `β` (`beta `, `\beta`), `λ` (`lambda `, `\lambda`), `φ` (`phi `, `\phi`),
  `σ` (`sigma `, `\sigma`), `μ` (`mu `, `\mu`), `∞` (`infinity `, `\infty`), `≤`
  (`<= `, `\le`), `≥` (`>= `, `\ge`), `≠` (`!= `, `\ne`), `→` (`-> `, `\to`),
  `×` (`* `? no: `× `, `\times`), `±` (desmos `+-`? not Desmos syntax — omit ± from
  Desmos-mode insertion? keep item with desmos `\pm` passthrough & latex `\pm`),
  `·` (`* `, `\cdot`), `≈` latex `\approx` (desmos `\approx` passthrough).
- Functions: sin (`sin()`, `\sin()`), cos, tan, ln (`ln()`, `\ln()`), log
  (`log()`, `\log()`), log base (desmos `log_()` caretFromEnd 2 → caret right after
  the underscore; latex `\log_{}()` caretFromEnd 3), exp (`exp()`, `\exp()`).
- Structures: sum (desmos `sum_(n=1)^10 `, latex `\sum_{i=1}^{n}`), prod (desmos
  `prod_(k=1)^n `, latex `\prod_{k=1}^{n}`), int (desmos `int_0^1 `, latex
  `\int_{a}^{b}`), lim (desmos `lim_(x->0) `, latex `\lim_{x \to 0}`).

Layout: groups as labelled rows, buttons wrap in a CSS grid (auto-fit min ~34 px,
gap 4 px), no horizontal scroll, existing `.math-toolbar`/`.math-template` look
extended into `.math-palette`, `.math-palette-group`, `.math-palette-title` classes
(styles owned by DMI-2 in `src/styles.css`; DMI-3 only removes the old `.math-toolbar`
usage — coordinate by not deleting the old classes while DMI-2 runs in parallel:
DMI-3 removes the old markup from MathDialog; DMI-2 adds new CSS; conflicts in
styles.css are append-only in different regions). Buttons are `type="button"`,
`title={item.title}`, `aria-label={item.ariaLabel}`. Component tests in
`src/components/MathPalette.test.tsx` via `renderToStaticMarkup`: grouped headings,
all required items, inserts the right string per mode through a captured callback if
jsdom used (follow `Sidebar.test.tsx` patterns), no missing aria labels.

---

## 6. Inline math typing in the visual editor — `$...$` (DMI-4)

Owned by DMI-4. Files: `src/editor/mathTyping.ts` (new Tiptap extension),
`src/editor/mathTyping.test.ts`, plus the minimal registration line in
`EditorSurface.tsx` (add the extension beside `RevisionMarks` / existing extensions)
and optional CSS if needed. Blocked by DMI-1.

Behaviour: in the visual editor, typing an inline equation delimited by single dollar
signs converts it to a `mathInline` node (existing schema in `extensions.ts`,
`attrs.latex`) whose `latex` is `desmosToLatex(content).latex`:

- InputRule on text: matches when the text before the caret ends with `$<content>$`
  (1–200 chars, no newline, no `$` inside, content trimmed not empty). Tiptap InputRule
  (`/\$([^$\n]{1,200})\$$/`) replaces the matched range with the mathInline node.
- **Safety guards (do not turn prose into math):**
  - compute `c = desmosToLatex(content)`; reject (leave literal text untouched) if
    `c.notices.length > 0` (e.g. `$5 and $10` → "and" unknown word → reject; `$hello$`
    → reject), or `c.latex.trim() === ""`, or `latexHasError(c.latex, false)` is true,
    or the content starts/ends with a space, or its last non-space char is one of
    `+ - * / ^ _ = < > , ( [ {` (dangling operator), or its first non-space char is a
    closing bracket. `$x$`, `$x^2$`, `$sqrt(2)$`, `$a/b$`, `$\alpha$` convert.
  - `\$` escape: a dollar preceded by a backslash never participates (typing `\$5` then
    `$` must not convert across it; treat `\$` as literal text — simplest: rule does
    not match content containing `\` directly before the closing `$` or an escaped
    `\$` in the matched content).
- Undo: conversion happens in a ProseMirror transaction (InputRule) so Ctrl+Z puts the
  typed text back / or removes node per normal history; do not bypass via raw
  `setContent`.
- Keyboard/IME: normal input rules; no interference with other input rules (headings
  `# `, lists, etc.).
- Tests (`// @vitest-environment jsdom`): build an Editor with StarterKit + MathInline
  (as in `extensions.test.ts`) + the new extension; simulate typing (call the input-rule
  handler via `editor.commands.insertContent`? use `editor.view.dispatch` typing
  simulation: insert text `$x^2$` through input events or invoke
  `editor.commands.insertContent` then run input rules — write a helper that inserts
  text the way ProseMirror input rules trigger: `insertText` via
  `editor.view.someProp('handleTextInput', ...)`? Practical approach: Tiptap exposes
  input rules from extensions; use `editor.view.dispatch(editor.state.tr.insertText(...))`
  which does NOT run input rules; instead simulate typing with a helper that calls
  `editor.view.someProp("handleTextInput", f => f(view, from, to, char, () => tr))` per
  char; check existing tests in repo for input-rule simulation; if none, drive via
  `editor.commands.insertContent(text)`? Use `prosemirror-inputrules` `run` API or
  `textInputRule`. Assert: `$x^2$` yields a mathInline node with latex `x^{2}`;
  `$sqrt(2)$` → `\sqrt{2}`; `$5 and $10` leaves plain text; `$hello$` leaves plain
  text; `$\alpha$` → `\alpha`; `$x^2$` conversion is single undo step.

---

## 7. Work orders (the agents' queue: `qa/math.json`)

| ID | Batch | Depends on | Owner files | Summary / acceptance |
|---|---|---|---|---|
| **DMI-1** | W1 | — | `src/lib/desmosMath.ts`, `src/lib/desmosMath.test.ts`, `src/lib/desmosMath.tectonic.test.ts` | The whole syntax engine of §3. Acceptance: every row of §3.7 table passes; latex→desmos round-trip spot checks in §3.8 pass; fuzz never throws; Tectonic compile test passes with `SENTENCE_TECTONIC_TEST=1`; `npx tsc -b` clean. |
| **DMI-2** | W1 | — | `src/lib/mathPalette.ts`, `src/components/MathPalette.tsx`, `src/components/MathPalette.test.tsx`, `src/styles.css` (new palette classes only) | Palette data + component of §5. Acceptance: groups & items present with titles/aria labels; mode switches inserted string; grid wraps without horizontal scroll (CSS), tests pass, `npx tsc -b` clean. |
| **DMI-3** | W2 | DMI-1, DMI-2 | `src/components/MathDialog.tsx`, `src/components/MathDialog.test.tsx`, `src/styles.css` (dialog-only additions: mode switch, suggestion listbox, help details, notice), `src/components/mathInputHelpers.ts` (if extracting pure helpers) + test | Dialog integration of §4: mode toggle/defaults/guard, converted preview & submit, autocomplete listbox, auto-pairing, palette wiring, help details. Acceptance: all old MathDialog tests still pass unchanged; new tests in §4.7 pass; `npx tsc -b` clean; submit in LaTeX mode byte-identical to today. |
| **DMI-4** | W2 | DMI-1 | `src/editor/mathTyping.ts`, `src/editor/mathTyping.test.ts`, one registration line in `src/editor/EditorSurface.tsx` | `$...$` inline math input rule of §6 with safety guards. Acceptance: tests in §6 pass, existing editor tests pass, `npx tsc -b` clean. |

Global rules for every item: read this spec + `AGENTS.md`; work only in your
worktree/branch; run `npx tsc -b` and `SENTENCE_TECTONIC_TEST=1 npx vitest run`;
commit on your branch in repo style (`math: …`); do not bump versions; do not touch
files outside your ownership except the one named registration line; never weaken or
skip an existing test; never emit LaTeX that Tectonic/KaTeX rejects for clean input;
no new dependencies; no `any`.

---

## 8. Out of scope (do not build)

- Structural box/caret WYSIWYG math editing (Desmos's MathQuill-like field), selection
  with arrows across blocks, or rendering the input field itself as typeset math.
- Graph functions, sliders, lists, piecewise/cases, matrices, regressions, statistics.
- Changes to `.tex` export, math node schema, Tectonic pipeline, or the Rust backend.
- Any inline math syntax other than `$...$` inline nodes (no `$$` blocks, no
  `\(...\)` input rule).
- Version bump or release notes (maintainers do that).
