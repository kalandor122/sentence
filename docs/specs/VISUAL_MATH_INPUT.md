# Visual math input for Sentence — MathLive field (replaces Desmos-style text entry)

Supersedes: `docs/specs/DESMOS_MATH_INPUT.md` (the text-conversion approach was rejected by the user:
it was still a text box). This spec is a **visual, box-based math editor** like Desmos / a Casio
"natural display" calculator: every fraction, root, sum, power and subscript is drawn as real
structure with clickable placeholder boxes; the caret jumps between boxes with mouse and arrow
keys; an on-screen keypad inserts templates with the cursor already inside the first box.

Work queue: `qa/mathv.json` (IDs MVI-1, MVI-2).

---

## 1. What the user asked for (acceptance in their words)

- "very visual … I can click on top of the summation sign and write stuff in" → clickable boxes in
  fractions, roots, superscripts, subscripts, Σ/∏/∫ limits.
- "it shows you where the numbers need to go … use the arrows to select boxes" → empty slots show a
  placeholder box; arrow keys / Tab move between them.
- "like a good Casio calculator" → an on-screen keypad with template buttons (fraction, √, x², Σ …).
- "NOT TEXT. absolute beginners not mathematicians" → no LaTeX source visible by default, no
  syntax to memorise; typing `/`, `^`, `sqrt` etc. works, but so does clicking buttons and boxes.
- Keep LaTeX mode as an advanced escape hatch (existing behaviour), not the default.

## 2. Technical choice: MathLive (`mathlive@0.111.x`, MIT)

Research (2026-12-22, docs at mathlive.io): MathLive is a maintained web component
(`<math-field>`) that is exactly a Desmos/MathQuill-style visual math field:

- Renders typed math as typeset boxes; clicking a box places the caret; arrows and Tab move
  between boxes/placeholders (`moveToNextPlaceholder` etc.); `\placeholder{}` creates a box.
- `mf.value` is LaTeX (get/set); `input` event on edits; `mf.insert(latex, { selectionMode:
  "placeholder" })` inserts a template and puts the caret in its first `\placeholder{}`.
- Built-in virtual keyboard (layouts `numeric`, `symbols`, `alphabetic`, `greek`, …;
  `mathVirtualKeyboardPolicy`, `mathVirtualKeyboard.layouts`), styled by CSS variables; its
  keyboard toggle can stay visible so users can open a Casio-like keypad.
- Built-in inline shortcuts (`pi`→π, `sqrt`, `/` fraction, `^`, `_`, `sin`, `<=`, `infty` …) work
  in the visual field.
- Customisation: `::part(menu-toggle)`, `::part(virtual-keyboard-toggle)`, `::part(content)`; CSS
  vars `--caret-color`, `--selection-background-color`, `--placeholder-color`,
  `--placeholder-opacity`, `--text-font-family`; font-size via CSS `font-size`; fonts live in
  `node_modules/mathlive/fonts`, set `MathfieldElement.fontsDirectory` for bundled/offline apps.

Decision: **use MathLive** instead of writing a structural editor by hand. Remove the old
Desmos-text UI from the dialog (text converter mode, suggestion listbox, auto-pairing). Keep
`src/lib/desmosMath.ts` and the `$...$` inline typing rule (`src/editor/mathTyping.ts`) untouched —
they are unrelated to the dialog.

## 3. UX specification (`MathDialog`)

- **Modes:** `"visual" | "latex"`.
  - Default `"visual"` for every new and existing equation, **except** when
    `environment !== ""` (align/gather blocks) → `"latex"` with the Visual button disabled
    (`title="Environment blocks use LaTeX source"`).
  - Segmented toggle above the field: **Visual** / **LaTeX** (`aria-pressed`).
    - Visual → LaTeX: the textarea shows the field's LaTeX (`mf.value`).
    - LaTeX → Visual: the field is set to the textarea text. If `latexHasError(text, display,
      environment)` is true, stay in LaTeX mode and show a short `role="status"` notice
      (`"That LaTeX can't be shown visually yet; staying in LaTeX mode."`).
- **Visual field**: replaces the textarea and the separate `.math-preview` box; it is the
  editor *and* the typeset preview. A `MathPalette` sits below/above as the keypad (see §4).
  Height ≥ 110 px, full dialog width, focus ring with the accent token.
- **Validation / submit**: `latex = visual ? fieldLatex : textareaText`; valid iff not blank and
  `!latexHasError(latex, display, environment)`; invalid shows the existing
  "This LaTeX could not be rendered" message, `aria-invalid` and disabled Insert/Update as today.
  `onSubmit(latex.trim(), options)` — unchanged contract, numbered/label behaviour untouched.
- **Keyboard**: mouse click / arrows / Tab inside the field are MathLive's job (do not
  reimplement). Ctrl/Cmd+Enter submits from anywhere in the dialog, including while the caret is
  inside the math field (attach a keydown handler on the wrapper/dialog in capture phase if the
  existing handler does not see events from the shadow DOM — verify in a browser). Enter alone
  stays MathLive's business.
- **Auto-focus**: when the dialog opens in Visual mode, focus the math field.
- **Help**: one compact `<details>` line in Visual mode: "Click a box or use the arrow keys /
  Tab to move between boxes. The buttons below insert templates; you can also type `/` for a
  fraction, `^` for a power, `_` for an index, `sqrt` for √, `pi` for π."
- **Removed from MathDialog**: modeNotice about lossless round-trip, suggestion listbox state and
  keyboard handlers, auto-pairing, imports of `desmosToLatex` / `desmosSuggestions` /
  `isLosslessDesmos` / `latexToDesmos` (only the palette's mode prop changes, §4). Delete
  `src/components/mathInputHelpers.ts` and its tests if it has no remaining callers
  (`grep` first). Leave `src/lib/desmosMath.ts`, its tests, `src/editor/mathTyping.ts` and its
  tests alone.

## 4. Keypad / palette

`MathPalette` stays the keypad, with new `mode: "visual" | "latex"`:

- `MathPaletteItem` gets a `visual: string` field: the LaTeX template for MathLive containing
  `\placeholder{}` boxes. Examples: fraction `\frac{\placeholder{}}{\placeholder{}}`; sqrt
  `\sqrt{\placeholder{}}`; cbrt `\sqrt[3]{\placeholder{}}`; nthroot
  `\sqrt[\placeholder{}]{\placeholder{}}`; power `^{\placeholder{}}` (then type 2 → x²);
  subscript `_{\placeholder{}}`; sum `\sum_{\placeholder{}}^{\placeholder{}}\placeholder{}`;
  prod same with `\prod`; int `\int_{\placeholder{}}^{\placeholder{}}\placeholder{}`; lim
  `\lim_{\placeholder{}}\placeholder{}`; abs `\left|\placeholder{}\right|`; sin `\sin(\placeholder{})`
  (same for cos/tan/ln/log/exp); log base `\log_{\placeholder{}}(\placeholder{})`; symbols π θ α β
  λ φ σ μ ∞ ≤ ≥ ≠ → × · ± ≈ insert their LaTeX (`\pi`, `\le`, …, `\pm`, `\approx`) with no
  placeholder; `|x|` inserts `\left|\placeholder{}\right|`.
- In `visual` mode the button calls the dialog's insert handler → `fieldRef.current.insert(item.visual)`
  which calls `mf.insert(template, { selectionMode: "placeholder" })` then focuses the field; the
  caret lands in the first box. In `latex` mode the button keeps inserting `item.latex` at the
  textarea caret with `caretFromEnd` (existing behaviour).
- Keep the existing visual grouping/grid and tokens; buttons keep `title` and `aria-label`.
- Update `src/components/MathPalette.test.tsx` (and any palette table tests) for the new field
  and mode names.

## 5. Components & API

### `src/components/VisualMathField.tsx` (MVI-1)

```ts
export interface VisualMathFieldHandle {
  insert(template: string): void; // mf.insert(template, { selectionMode: "placeholder" }); mf.focus()
  focus(): void;
}

interface VisualMathFieldProps {
  value: string;                  // LaTeX
  onChange: (latex: string) => void;
  display?: boolean;              // block equation → larger base font-size
  placeholder?: string;           // plain hint shown when empty, e.g. "Type or tap a template"
  ariaLabel?: string;
  autoFocus?: boolean;
  onSubmit?: () => void;          // Ctrl/Cmd+Enter, forwarded if MathLive swallows the key
}
```

- Renders a `<math-field>` element. **SSR/unit-test safety:** do not `import "mathlive"` at module
  top-level in a file rendered by `renderToStaticMarkup` (MathDialog tests run under Node SSR).
  Load the library lazily inside a client-only `useEffect` (`await import("mathlive")`), set
  `MathfieldElement.fontsDirectory` once, and configure the element after it is upgraded.
  Type-only imports are fine.
- On mount: `mathVirtualKeyboardPolicy = "manual"` (keypad only opens from MathLive's toggle
  button), `defaultMode = "math"`, `smartFence`/defaults otherwise; set initial `value`.
  Listen `input` → `onChange(mf.value)`. Keep prop→field sync (when `value` prop differs from
  `mf.value`, update `mf.value`) without firing loops. `autoFocus` focuses after upgrade.
- TypeScript: declare the `math-field` JSX intrinsic for React 19 (`React.JSX.IntrinsicElements`)
  or use a typed wrapper; `npx tsc -b` must be clean with no `any`.
- Fonts/CSP: Tauri CSP is `default-src 'self'` so MathLive must not fetch fonts from a CDN.
  Bundle the package fonts (e.g. copy `node_modules/mathlive/fonts` into a served asset path via
  Vite/static or configure `fontsDirectory` to the bundled URL) so the built app renders the
  KaTeX/MathLive fonts offline. Verify with `npm run build` output and in a browser.

### Styling (`src/styles.css`)

- `.visual-math-field` wrapper + `math-field.visual-math-field-field` rules using existing
  Sentence tokens (`--accent`, `--line`, `--paper`, `--ink`, `--muted`): min-height ~110px,
  padding, border/radius like the old textarea, accent focus ring; font-size 22px inline, 28px
  display (`display` prop adds a class); hide `::part(menu-toggle)`; keep the virtual keyboard
  toggle visible (it opens MathLive's built-in keypad); set `--caret-color`,
  `--selection-background-color`, `--placeholder-color`/`--placeholder-opacity`, and
  `--text-font-family` to the app font stack. No hard-coded new colours.
- `.math-visual` layout in the dialog: field + palette + help details.

## 6. Work orders

### MVI-1 (W1) — MathLive dependency + `VisualMathField` + styling

Owning files: `package.json`, `package-lock.json`, `src/components/VisualMathField.tsx`,
`src/components/VisualMathField.test.tsx` (if useful; jsdom may not upgrade the element — keep
tests SSR-safe or skip if the library cannot load in jsdom, explained in the report),
`src/styles.css` (new `.visual-math-field*` classes + `math-field` parts/vars only).

Acceptance:
- `npm install mathlive@^0.111.4` updates package.json + package-lock (only new dependency).
- Component compiles and renders `<math-field>`; SSR render (no window) does not throw; client
  upgrade configures the property set in §5.
- Fonts are bundled offline: a stale `fontsDirectory` CDN default is overridden; built `dist/`
  contains the MathLive fonts; no network requests in the browser check.
- Browser check (playwright-core chromium is in devDependencies; see `qa/smoke.mjs` for the
  pattern — start `npx vite --port 1424 --strictPort`, open a test route or the app dev page
  where the component is mounted, or a tiny `qa/mathfield-probe.html` route):
  the element upgrades (`customElements.get('math-field')`), `document.fonts` reports the
  MathLive face loaded, typing `1` `/` `2` yields a value containing `\frac` (visual fraction
  boxes exist, `.ML__frac` nodes in the shadow root / accessible tree), and `insert("\\frac{\\placeholder{}}{\\placeholder{}}")`
  puts a placeholder box in focus. Record the probe command + output in the report.
- `npx tsc -b` and `SENTENCE_TECTONIC_TEST=1 npx vitest run` green.
- Do not touch MathDialog, mathPalette, or the old desmosMath files (MVI-2 owns those).

### MVI-2 (W2, blocked_by MVI-1) — MathDialog Visual mode + palette templates + cleanup

Owning files: `src/components/MathDialog.tsx`, `src/components/MathDialog.test.tsx`,
`src/components/MathPalette.tsx`, `src/components/MathPalette.test.tsx`, `src/lib/mathPalette.ts`,
`src/styles.css` (dialog-specific rules: `.math-visual`, help details, notice only),
`src/components/mathInputHelpers.ts` (delete if unused).

Acceptance:
- §3 and §4 implemented: Visual/LaTeX toggle, defaults, environment rule, MathLive field as the
  editor+preview, palette inserting `\placeholder{}` templates with cursor in the first box,
  validation/submit unchanged, Ctrl/Cmd+Enter works while focus is in the math field, SSR-safe
  tests.
- Old Desmos-text UI removed from the dialog (suggestion listbox, auto-pairing, converter-based
  preview/notices, `initialMode` lossless logic); `src/lib/desmosMath.ts` and
  `src/editor/mathTyping.ts` untouched and their tests still pass.
- MathDialog tests updated: existing contracts kept (numbered/label display-only, invalid input
  blocks, `\text{katex-error}` renders, environment forced LaTeX) plus new mode-toggle and
  visual-field assertions via the SSR-safe wrapper (mock/stub `VisualMathField` if needed).
- `npx tsc -b` and `SENTENCE_TECTONIC_TEST=1 npx vitest run` green.

## 7. Out of scope

- No hand-written structural math editor; no changes to the `$...$` inline typing rule or
  `desmosMath.ts`; no changes to `.tex` export, math node schema, Rust backend, or versions.
- No new dependencies beyond `mathlive`.
