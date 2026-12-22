# Visual math — Playwright-tested bug fixes & LaTeX styling export

Follow-up to `docs/specs/VISUAL_MATH_INPUT.md`. The user reports: (1) the MathLive dialog is
buggy, test it with Playwright; (2) equation styling visible in the editor does not reach the
compiled PDF — "I can't align it to the middle or make it bold; in the visual editor it works but
it doesn't in the compiled view."

Work queue: `qa/mathfix.json` (MFX-1, MFX-2, independent files, run in parallel).

## Findings already reproduced (Chromium via playwright-core against `vite`, 2026-12-22)

### Styling does not reach the PDF (confirmed)
- **Inline math Bold**: selecting an inline equation and pressing Ribbon **Bold** wraps the
  node view in `<strong>` (`getComputedStyle(weight) === "700"` in the visual editor), but the
  exported LaTeX is still `\(x+y\)` — `blockToLatex`/inline math export (`src/lib/latex.ts`
  `node.type === "mathInline"`, ~line 2028) ignores `node.marks`.
- **Display equation alignment**: aligning a `mathBlock` left/right changes `style="text-align: …"`
  in the visual editor and exports `{\raggedright …}` / `{\raggedleft …}` around
  `\begin{equation*}…\end{equation*}`, but LaTeX ignores paragraph raggedness for display math, so
  the compiled PDF is still centred (verified with Tectonic: all three positions had the same
  x-coordinate 288.66pt). Center is already LaTeX's default. Proper LaTeX for left/right:
  `\begin{flalign*}` / `\begin{flalign}` with `&&` markers — verified with Tectonic:
  - left: `\begin{flalign*} x=111 && \end{flalign*}` → x at left margin (152.7pt);
  - right: `\begin{flalign*} && x=222 \end{flalign*}` → right margin (462.5pt);
  - numbered/labelled `\begin{flalign} \label{…} x=333 && \end{flalign}` keeps `(1)` on the right.
- Also verified in Tectonic with `amsmath,amssymb,xcolor,ulem` that these compile:
  `$\boldsymbol{x+y}$`, `$\mathit{x+y}$`, `$\underline{x+y}$`, `$\sout{x+y}$`,
  `$\textcolor{red}{x+y}$`, `$\colorbox{yellow}{$x+y$}$`. KaTeX accepts the same.

### MathLive dialog bugs (confirmed in Chromium)
- **Virtual keyboard overlays the dialog**: the `math-field` keyboard-toggle opens MathLive's
  full-width virtual keyboard over the bottom of the modal, clipping the palette ("FUNCTIONS"
  row) and hiding Cancel/Insert. The Sentence palette already is the keypad; the built-in
  keyboard must not open. (`VisualMathField` sets `mathVirtualKeyboardPolicy = "manual"`; hide
  `::part(virtual-keyboard-toggle)` via CSS and make sure the keyboard cannot be shown at all —
  e.g. also call `hideVirtualKeyboard` on any `virtual-keyboard-toggle` / policy; check MathLive
  `window.mathVirtualKeyboard` API; verify with Playwright that no `math-virtual-keyboard` is
  visible after clicking where the toggle was and after keyboard shortcuts.)
- **Unfilled template can be inserted**: click a palette template (e.g. fraction) and immediately
  click Insert. MathLive value is `\frac{\placeholder{}}{\placeholder{}}`; `stripPlaceholders`
  turns it into `\frac{}{}`, which is non-blank, so Insert is enabled and inserts an empty
  fraction. Insert/Update must be disabled until the field has real content (helper + tests).
- **Palette root glyphs cramped**: the `∛` / `ⁿ√` buttons render tiny stacked index glyphs in the
  Basic row (`a/b`, `x²`, …). Give them legible labels (e.g. `∛` and `ⁿ√` at the same size as `√`)
  without changing insert values.
- Everything else probed works and must be covered by a committed Playwright script:
  MathLive upgrades, typing `/` makes a fraction, palette inserts with the caret in the first
  box, ArrowDown/ArrowUp moves into denominator/numerator, Tab walks placeholders, Ctrl/Cmd+Enter
  submits, Escape closes the dialog, clicking a rendered inline equation reopens the dialog
  pre-filled, Update replaces its LaTeX, clicking a display equation reopens it.

## MFX-1 — Export styling that actually compiles (owner: `src/lib/latex.ts`, tests)

Owning files: `src/lib/latex.ts`, `src/lib/latex.test.ts`.

1. **Inline math marks → LaTeX.** For a `mathInline` node, apply its marks to the emitted math:
   - `bold` → `\boldsymbol{…}` (bold math, matches the bold-italic look; KaTeX + Tectonic OK)
   - `italic` → `\mathit{…}`
   - `underline` → `\underline{…}`
   - `strike` → `\sout{…}` (ulem is already loaded when a strike mark exists)
   - `color` → `\textcolor{<colorLatex name>}{…}` (reuse `colorLatex`)
   - `highlight` → `\colorbox{<highlightLatex name>}{$…$}` (reuse `highlightLatex`; xcolor already
     loaded because `containsMark("color"/"highlight")` sees marks on any node — verify with a
     document containing only a coloured inline equation that the preamble includes xcolor)
   - `fontSize` → wrap the whole `\(…\)` in `{\<size> …}` (math ignores size commands inside math
     mode, text-size around the delimiter scales it — verified); ignore `normal`/unknown sizes.
   - Other marks (fontFamily, link, code, allCaps, smallCaps, letterSpacing, superscript,
     subscript) leave the math unchanged.
   - Mark order: wrap in `node.marks` array order outside-in (same convention as `applyMarks`).
   - Keep `unicodeMathToLatex` on the latex attr first, and keep the `\(…\)` delimiters around the
     final skinned math (size wrapper outside them).
   - Add unit tests for one mark each, two stacked marks, and that an unmarked inline equation
     exports byte-identically to today.
2. **Display math alignment that works.** In the `mathBlock` export branch, when
   `textAlign` is `left` or `right` and the block uses the default environment (no explicit
   `environment` attr; `equation` when numbered/labelled else `equation*`):
   - left → `flalign*` (or `flalign` when numbered) with the body followed by ` &&`
   - right → `flalign*`/`flalign` with `&&` before the body
   - keep `\label{…}` bound to the row (verify `\ref` still resolves; e.g.
     `\begin{flalign}\n x=1 && \label{eq:x}\n\end{flalign}` — test compile + \ref), and do not
     wrap the result in `\raggedright`/`\raggedleft`.
   - `center`/unset keep the current output (centered). Blocks with an explicit `environment`
     (align/gather/etc.) keep today's wrapper behaviour (not a regression).
   - Add unit tests asserting the exact exported strings for left/right/center, numbered+label
     left/right, and an explicit `align` environment staying unchanged.
3. **Verify it compiles.** Run a Tectonic compile (locally or via a gated test) of a document with
   bold/underlined/coloured inline math and left/right flalign equations; include the command and
   result in the report. Add tests to `src/lib/latex.test.ts` following its existing patterns.

Acceptance: `npx tsc -b` + `SENTENCE_TECTONIC_TEST=1 npx vitest run` green; no changes outside
`src/lib/latex.ts` and `src/lib/latex.test.ts`.

## MFX-2 — MathLive dialog fixes + committed Playwright QA (owner: `VisualMathField`, `Styles`, `MathDialog`, `qa/math-visual.mjs`)

Owning files: `src/components/VisualMathField.tsx`, `src/components/MathDialog.tsx`,
`src/components/MathDialog.test.tsx`, `src/components/MathPalette.tsx` (labels only if needed),
`src/lib/mathPalette.ts` (no insert value changes), `src/styles.css`, `qa/math-visual.mjs` (new).

1. **Kill the MathLive virtual keyboard** so it can never cover the dialog. Keep the Sentence
   palette as the keypad; hide the toggle via CSS part; verify no keyboard appears. Also update
   the "How to type math" help so it doesn't promise a built-in keyboard.
2. **Disable Insert/Update until there is real content** in Visual mode: when MathLive's value
   contains only unfilled template boxes (strip `\placeholder{}` leaves only command names,
   braces, `^`, `_`, operators — e.g. `\frac{}{}`, `\sqrt{}`, `^{}`), treat it as blank. Put the
   helper in `MathDialog.tsx` (or a small exported helper) and test it (unit tests in
   `MathDialog.test.tsx` or a helper test). Do not change the LaTeX-mode blank check.
3. **Palette Basic row labels** for cbrt / nthroot readable at the same size as √ (labels only;
   keep `visual`/`latex`/`desmos` insert strings intact and tests passing).
4. **Commit `qa/math-visual.mjs`** — a standalone Playwright script in the style of
   `qa/smoke.mjs`: `QA_BASE` env (default `http://localhost:1420`), `playwright-core` chromium
   path resolution, prints `PASS`/`FAIL` per check and exits non-zero on failure. It must cover:
   - start screen → create/New project → Insert tab → Equation block;
   - `<math-field>` exists and is upgraded; no virtual-keyboard element/toggle covers the dialog
     (palette and Insert button are visible/clickable — check `document.elementFromPoint`);
   - palette **Insert fraction** → type `1` → `ArrowDown` → type `2` → MathLive value is a
     fraction with 1/2; palette **Insert square root** → type `x`; value has `\sqrt` and `x`;
   - `Tab`/`Tab`/typing fills the sum template's lower/upper/body boxes; value has `\sum`;
   - pressing Escape closes the dialog; reopening Insert → placeholder-only fraction keeps
     Insert **disabled**; typing `2+2` enables it; `Ctrl+Enter` submits; the `.math-block`
     appears in the editor;
   - clicking the inserted block reopens the dialog with its value; Update changes it;
   - click into the editor at the end, Insert inline equation, type `x`, Insert → `.math-inline`
     exists; click it → dialog reopens pre-filled; Escape closes;
   - View → LaTeX mode → read source textarea: after selecting the inline equation and pressing
     Bold (select via keyboard from the text, or select all + Bold) the exported source contains
     `\boldsymbol`; after selecting the math block and clicking Align left it contains
     `\begin{flalign*}` with `&&`. (MFX-1 implements the export; this script proves the UI path.
     If MFX-1 is not merged yet on your branch these last two checks may fail in your worktree —
     keep them in the script, note the failure in your report, and make sure the rest passes.)
   Run the script against a dev server you start on a free port: `npx vite --port 1424 --strictPort`
   with `QA_BASE=http://localhost:1424 node qa/math-visual.mjs`. Paste the full output in the
   report.
5. Keep MathDialog SSR tests green (update tests for the new disabled logic as needed).

Acceptance: `npx tsc -b` + `SENTENCE_TECTONIC_TEST=1 npx vitest run` green in the worktree;
`node qa/math-visual.mjs` exits 0 against a fresh vite dev server on main+MFX-1 (state clearly if
the two export assertions need MFX-1); only owned files changed.
