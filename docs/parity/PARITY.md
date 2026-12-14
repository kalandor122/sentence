# Word feature parity for Sentence — spec sheet

Status: draft v0.1 · scope: Word features that meaningfully map onto LaTeX · 25 items, testable-first.

Purpose: turn "make it as much like Word as possible" into items a loop can close. Every row is a
behaviour with a `.tex` assertion and an acceptance test, so `qa/cycle.py` can implement it and
`reviewer` can judge it without a human in the middle.

## Decisions (fixed unless explicitly reopened)

| # | Decision | Why |
|---|---|---|
| D1 | Primary user is **mixed**: Word users writing papers, LaTeX optional. Sentence is a word processor first. | Feature order below optimises for "I know Word, I'm writing a paper", not for LaTeX power users. |
| D2 | A feature LaTeX cannot express is **not in the UI at all** — no greyed buttons, no "coming soon", no placeholder dialogs. | A dead control is worse than an absent one; it also stops the loop from "implementing" something unrepresentable. |
| D3 | Track changes and comments are **visual-only**: they live in `sentence.json` and never in the exported `.tex`. A diff is produced **on demand** as a separate artefact. | Matches the existing rule that visual-only state never leaks into exported LaTeX. `changes`/`latexdiff` markup in the clean export would poison the round-trip. |
| D4 | **LaTeX-only.** `.docx` stays out of scope — no import, no export. | Keeps one contract. Pandoc-based import is a separate product decision, not a parity item. |
| D5 | The sheet is **~25 rows, testable-first**, not an exhaustive Word map. | Each row must be closable by the loop. Breadth without assertions is a wish list. |
| D6 | The raw LaTeX pane (`SourceEditor.tsx`) is the **only** escape hatch. No "insert LaTeX snippet" node in the visual model. | D2 implies it; the source pane already exists and costs nothing. |
| D7 | "Different first page" is a **per-document** option, not per-section. | The model holds one `header`/`footer` string; per-section headers would drag PAR-02 behind PAR-01 for no user gain. The title page is the case people mean. When sections land, the option migrates to "first section" without changing the emitted LaTeX. |
| D8 | Derived review artefacts live in **`.sentence/review/`** (gitignored). | They are regenerable and can be large. `git status` must stay meaningful — the QA merge gate reads it. |

## Contract rules

- **R1 — Semantic first.** Paragraph-level styling is written as a command (`\section`, `\begin{quote}`), never as direct size/font overrides. Run-level formatting (`\textbf`, `\emph`) is fine because it round-trips.
- **R2 — Every item ships a fixture.** `qa/fixtures/<id>/` with `document.tex` + `sentence.json`, committed, small (one feature, no prose filler).
- **R3 — Assert, don't eyeball.** An item is done when a string assertion on the emitted `.tex` holds **and** the compiled PDF shows the behaviour (page count, `pdftotext -layout`, `pdffonts`, `pdfinfo`).
- **R4 — Round-trip is part of the assertion.** `latexToDocument(documentToLatex(doc))` must deep-equal `doc` for every item.
- **R5 — Import must not silently drop.** Anything hand-written that the visual model cannot hold is reported through `unrepresentableLatexFeatures()` — extend that list rather than quietly rewriting the source.
- **R6 — Gate is `npx tsc -b`, never `npm run check`** (the latter is a no-op in this repo) + `npm test` + Tectonic compile.
- **R7 — Visual-only state stays in `sentence.json`.** If an item needs a cache (caption numbers, page numbers, review marks), it is recomputed on render and never serialised into `.tex`.

## The sheet

Status: `gap` = not implemented · `partial` = exists but limited/unverified against the acceptance line · `done` = proven by a committed test.

| ID | Feature (Word wording) | LaTeX idiom | `.tex` assertion | Acceptance test | Status |
|---|---|---|---|---|---|
| PAR-01 | Section breaks with different page setup (Layout ▸ Breaks ▸ Section) | `\newgeometry{…}` + `\pagestyle` switch per section, `\restoregeometry` at end | `\newgeometry` appears once per section boundary; final `\restoregeometry` | 2-section fixture compiles; PDF media box / text margins differ by ≥10 mm between sections; round-trip keeps the boundary | done |
| PAR-02 | Different first page, odd/even headers (Header & Footer ▸ Options) | `\fancypagestyle{first}` + `\thispagestyle{first}`; odd/even needs the `twoside` class option, emitted only when the option is on | `\fancypagestyle` only when a variant is enabled; `\documentclass` carries `twoside` iff odd/even is on; no bare `\fancyhead` for a disabled variant | `pdftotext` page 1 has no header text and page 2 does; with odd/even on, a left (even) page carries the even header | done |
| PAR-03 | Page numbering: format (i, ii / 1, 2), start at, "X of Y" (Insert ▸ Page Number) | `\pagenumbering{roman}` / `\setcounter{page}{n}`, `lastpage` + `\pageref{LastPage}` | `\pagenumbering{roman}` before body when front matter is roman; `\pageref{LastPage}` only for X-of-Y | Page 3 of a roman-front-matter fixture shows `iii`; X-of-Y shows total | done |
| PAR-04 | Break types: page / column / continuous (Layout ▸ Breaks) | `\newpage`, `\columnbreak`, `\clearpage` | exact command for the chosen break type, no duplicates | Two-column fixture: column break fills left column first (text order in `pdftotext -layout`) | done |
| PAR-05 | Two columns with balanced final page (Layout ▸ Columns) | `multicols` (balanced) rather than `twocolumn` | `\begin{multicols}{2}` when `columns === "two"` | Column count visible in PDF layout; last page balanced within one line | done |
| PAR-06 | Style gallery: Normal / Heading 1–3 / Quote / Caption (Home ▸ Styles) | `\section`…`\subsubsection`, `\begin{quote}`, `\captionof` | style → command map is exact and total; no direct size override | Apply each style to a fixture, assert `.tex` + compiled PDF outline matches | done |
| PAR-07 | Keep with next, widow/orphan control (Paragraph ▸ Line and Page Breaks) | `\needspace{…}`, `\nopagebreak`, `\widowpenalty`/`\clubpenalty` | penalty commands emitted only when the property is set | Heading never sits as the last line of a page in the compiled PDF | done |
| PAR-08 | Paragraph borders and shading (Home ▸ Borders) | one wrapping env (`sentencebox`) using colour tokens, not inline TikZ | env name + token name present; no hard-coded hex | Shaded paragraph renders; round-trip preserves it; token change recolours it | done |
| PAR-09 | Drop cap (Insert ▸ Drop Cap) | `lettrine` | `\lettrine{…}{…}` with the configured line count | First glyph spans N lines (`pdftotext -bbox` baseline delta) | done |
| PAR-10 | Small caps, all caps, letter spacing (Font ▸ Effects) | `\textsc`, `\MakeUppercase`, `\textls` | the specific command for the chosen effect | Round-trip of each effect; PDF glyph case matches | gap |
| PAR-11 | Endnotes (References ▸ Insert Endnote) | `endnotes` package, `\endnote` + `\theendnotes` | `\endnote` at the anchor, one `\theendnotes` before `\end{document}` | Note text appears at document end, never as `\footnote` | done |
| PAR-12 | Caption position and label wording (References ▸ Insert Caption) | `\captionsetup[figure]{position=top}` / `[table]{position=bottom}` | one `\captionsetup` per moved class | Figure caption above, table caption below in the compiled PDF | done |
| PAR-13 | Cross-reference to any label (References ▸ Cross-reference) | `\label` + `\ref` (or `\autoref` when the item names its type) | `\ref{<label>}` with a label that exists in the document | Insert a figure before an existing `\ref`, recompile, number updates | done |
| PAR-14 | List of figures / tables (References ▸ Insert Table of Figures) | `\listoffigures`, `\listoftables` | one `\listoffigures` per enabled list, after `\tableofcontents` | Entry count equals figure/table count; page numbers resolve on second compile | done |
| PAR-15 | Table column widths (Table ▸ Cell Size) | `tabularx` with `X` ratio columns | `\begin{tabularx}{\textwidth}` and exactly one spec per column | 40/60 fixture measures 40 %/60 % text width in the PDF | done |
| PAR-16 | Merged cells (Table ▸ Merge Cells) | `\multicolumn{n}{…}`, `\multirow{m}{…}` | `\multicolumn`/`\multirow` count matches the visual model | Spanning cell renders; `unrepresentableLatexFeatures` no longer flags hand-written specs | done |
| PAR-17 | Table borders and header-row shading (Table Design) | `booktabs` rules and/or `\rowcolor` from a token | rules emitted per model; `\rowcolor` only for shaded rows | Header row shaded; rule weights visible; round-trip stable | done |
| PAR-18 | Figure placement and width (Picture ▸ Wrap Text / Size) | `[htbp]` default, `[H]` when "in line with text", `width=0.N\textwidth` | float placement option + width fraction present | Figure stays on the page that follows its anchor; width measures to configured fraction | partial |
| PAR-19 | Numbered list continuation and multilevel (Home ▸ Numbering) | `enumitem` `resume` / nested `enumerate` | `[resume]` on continued lists, nesting depth ≤ model | Numbering continues across an intervening paragraph | done |
| PAR-20 | Bullet glyph and number format (Define New Number Format) | `enumitem` `label=` / `\renewcommand{\labelitemi}` | `label=` value matches the chosen format | Glyph and format render as chosen | gap |
| PAR-21 | Hyphenation and justification control (Layout ▸ Hyphenation) | `\hyphenpenalty`, `\raggedright`, `microtype` when available | penalty/microtype lines only when the setting is on | No hyphenation in a "hyphenation off" fixture; ragged right on ragged pages | done |
| PAR-22 | Line numbers, scope and restart (Layout ▸ Line Numbers) | `lineno` with per-section `\linenumbers` / `\nolinenumbers` | numbering restarts at each section boundary when "restart each section" | Number restarts at 1 on section 2 | done |
| PAR-23 | Document font family and pairing (Font) | `newtxtext`/`mathpazo`-style package per family + matching math | the package for the chosen family; no raw `\fontfamily` | `pdffonts` lists the chosen family; math still renders | partial |
| PAR-24 | Compare with a baseline version (Review ▸ Compare) | `latexdiff` run out-of-band → `.sentence/review/diff.tex` + PDF | clean `.tex` contains **no** `\DIFadd`/`\DIFdel`; diff file exists only after the action | Diff PDF shows insertions/deletions; clean export byte-identical after the diff run | done |
| PAR-25 | Document properties → PDF metadata (File ▸ Info) | `hyperref` `pdftitle`/`pdfauthor`/`pdfkeywords`, `\hypersetup` | one `\hypersetup` block, no duplicate keys | `pdfinfo` shows title/author/keywords matching the settings panel | partial |
| PAR-26 | Group dialog launcher (the corner arrow in Word's ribbon groups) | none of its own — the dialog edits settings that already map to LaTeX | opening the dialog and cancelling leaves the `.tex` byte-identical | Paragraph and Layout launchers open `role=dialog`, focus trapped, Esc closes; "space before" set there equals the inline control's `.tex`; cancel is a no-op | done |
| PAR-27 | Editable style definitions (Modify Style / New Style) | `\titleformat`/`\titlespacing` (`titlesec`) or `\newenvironment` written into the preamble, gallery names reference them | one definition block per edited style; unedited styles keep their default | Heading 1 → 14 pt bold, 6 pt before: heading metrics change in `pdftotext -bbox`, body unchanged; revert restores the default block; round-trip preserves both | gap (blocked by PAR-06) |
| PAR-28 | Wrap text around a figure (Picture ▸ Wrap Text) | `wrapfig`: `\begin{wrapfigure}{r}{0.4\textwidth}` with the caption inside | `wrapfigure` only with the toggle on, carrying the chosen side and width; unwrapped images stay a plain `figure` | body text sits in the same vertical band as the figure and reflows around it; toggle-off fixture is byte-identical to today; refused inside `multicols` with a stated reason | done |

## Explicitly unsupported — and therefore absent from the UI (D2)

| Word feature | Why it is out | What the user gets instead |
|---|---|---|
| Text boxes, shapes, WordArt | no LaTeX canvas; free positioning destroys the readable source | nothing — the raw pane |
| SmartArt / diagrams | `dgm:`-style graph layout has no LaTeX counterpart | a figure image, if they insert one |
| Charts | `pgfplots`/TikZ chart objects are a product of their own | a figure image |
| Mail merge | no data-merge model in LaTeX | nothing |
| Forms / content controls | `hyperref` forms are a different document class of problem | nothing |
| Macros / VBA | `\newcommand` for the author, not for the end user | the preamble box (already exists) |
| Real-time co-authoring | CRDT over `.tex` is a separate architecture | git (already exists) |
| `.docx` import/export (D4) | one contract beats two | `.tex` in, `.tex` out |
| Tracked-changes markup in the export (D3) | poisons round-trip and readability | Review ▸ Compare (PAR-24) |
| Page borders | per-page TikZ overlay on every page, against the spirit of D2 | nothing |

## Risk notes

- **PAR-28 (`wrapfig`)** is the one item with a known-bad failure mode: it breaks near page breaks, inside lists and inside minipages, and `multicols` drops floats altogether (`Floats and marginpars not allowed inside multicols`). The UI must refuse the toggle in those cases with a reason rather than emitting markup the engine will silently reflow wrongly. Free dragging and absolute page placement stay unplanned for the same reason: TeX owns the layout, so a drag the engine may override would be a lie in the UI (D2).

## Deferred candidates (not in the sheet, idiom recorded so nobody invents one)

| Candidate | Idiom when it returns | Why deferred |
|---|---|---|
| Watermark (Design ▸ Watermark) | `draftwatermark` | one package line, but needs a UI decision about DRAFT vs custom text |
| Front matter / title-page template | `titlepage` env, or `\maketitle` with a class option | title page layout is template design, not a behaviour with an assertion. Roman page numbers already ship through PAR-03. |
| Footnotes in tables, table notes | `threeparttable` | rare, and PAR-15/17 touch the same code |
| Bibliography styles beyond the three shipped | `biblatex` styles | already `partial` via `citationStyle`; separate item when asked for |

## Definition of done (per item)

1. `npx tsc -b` clean.
2. `npm test` green, including a new round-trip case in `src/lib/latex.test.ts`.
3. `qa/fixtures/<id>` compiles through Tectonic, exit 0, expected page count met.
4. The `.tex` assertion holds; `latexToDocument(documentToLatex(doc))` deep-equals `doc`.
5. No visual-only state in the exported `.tex` (comments, revisions, caches).
6. `reviewer` returns PASS against this row's acceptance line.

## Loop wiring

- `qa/parity.json` mirrors this table; `qa/cycle.py` may take items from it the way it takes from `backlog.json`.
- Branch: `parity/<id>-<slug>`; same merge rule as QA cycles (green only).
- The fixer receives: this row, the fixture path, and the assertion. It may not edit the acceptance test or the assertion string — if the spec is wrong, the item goes back to `open` with a note, it does not get "fixed" by loosening the test.
- Supervisor treats a `done` row as re-verifiable: re-run the fixture, flip back to `open` on regression.

## Ordering

- **R1 — structure and paper:** PAR-01…PAR-10 (sections, headers, page numbers, breaks, style gallery, borders, drop cap). PAR-02 is independent of PAR-01 (D7) and can run in parallel.
- **R2 — references:** PAR-11…PAR-18 (endnotes, captions, cross-refs, lists, tables, figures).
- **R3 — polish:** PAR-19…PAR-25 (lists, hyphenation, line numbers, fonts, compare, metadata).
- **R3 — shell:** PAR-26 launchers, PAR-27 editable styles, PAR-28 figure wrap. PAR-26 is what keeps the ribbon from bloating as the other items land; PAR-27 needs PAR-06 (the gallery) first, and is the honest LaTeX answer to Word's style editor — a style here is a macro definition in the preamble, not a formatting bag.

## Resolved questions

| Question | Answer | Consequence |
|---|---|---|
| Is "different first page" per document or per section? | Per document (D7) | PAR-02 ships in parallel with PAR-01; no ordering dependency |
| Where does the Compare output go? | `.sentence/review/` (D8) | PAR-24 leaves the working tree clean |
| Front matter as a row? | No — deferred to the candidate list | The 25 stay behaviour-with-an-assertion |
| Watermarks and page borders? | Watermark deferred; page borders unsupported and absent from the UI | Neither enters the sheet or the menus |

## Next step

Scaffold `qa/fixtures/PAR-01` (a two-section fixture project: `document.tex` + `sentence.json`) and let one loop cycle run against the assertion for PAR-01. Nothing else in the sheet moves until that item is `done`.
