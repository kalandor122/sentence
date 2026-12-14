# Wave 4 — closing the open bucket

`WORD-MENUS.md` audited Word's ribbon tab by tab and sub-menu by sub-menu and ended with an honest
hole: **18 commands and 18 sub-menu items marked "no decision yet"**. This sheet closes every one of
them. Each becomes either a spec row with an idiom and an assertion, or a refusal with a reason — no
row is left undecided.

Two of the eighteen are not new features at all; they are the second surface of a control that
already exists (Borders ▸ Apply to Text, Ruler's indent markers), which is why their assertion is
"the export equals the export from the first surface". Several are export-neutral by construction
(navigation, view overlays, checkers): their assertion is that the `.tex` does not move, and their
acceptance test is a UI fact plus a byte-comparison.

Sources are the same pages cited in `PARITY-WAVE3.md`, plus the four the audit pulled for these rows:
[Change the capitalization or case of text](https://support.microsoft.com/en-us/word/change-the-capitalization-or-case-of-text),
[Add a border to some text](https://support.microsoft.com/en-us/word/add-a-border-to-some-text-in-word),
[Change the line spacing in Word](https://support.microsoft.com/en-us/word/change-the-line-spacing-in-word),
and the keyboard-shortcut tables for the dialog launchers.

## Part A — the rows (PAR-90…PAR-110)

| ID | Word feature (ribbon path) | LaTeX idiom | `.tex` assertion | Acceptance test |
|---|---|---|---|---|
| PAR-90 | Change Case ▾: Sentence case, lowercase, Capitalize Each Word, tOGGLE cASE (Home ▸ Font) | none — the transform is applied to the stored characters at edit time; `\MakeUppercase`/`\MakeLowercase` stay reserved for the PAR-10 *display* effects | the transformed characters appear literally in the `.tex`; no case command is emitted for the four replace transforms | tOGGLE on `hELLO wORLD` gives `Hello World`; Sentence case on `tHE QUICK bROWN` gives `The quick brown`; Capitalize Each Word capitalises after spaces and hyphens; round trip stable |
| PAR-91 | Subscript / Superscript (Home ▸ Font, Ctrl+= / Ctrl+Shift+=) | `\textsuperscript{…}` / `\textsubscript{…}` (kernel); inside math the existing `^{}` / `_{}` | no `$…$` math switch is introduced around text; the command matches the mark | `x²` renders raised and `pdftotext` still reads `x2`; round trip keeps the mark and its content |
| PAR-92 | Underline styles and colour (Font dialog ▾ Underline style / Underline color) | `ulem` with `[normalem]`: `\uline` single, `\uuline` double, `\dashuline` dashed, `\dotuline` dotted, `\uwave` wavy; colour via `\textcolor{token}{…}` around the run | single underline stays `\underline` (byte-identical to today); a non-single style emits its `ulem` command and loads the package once; words-only applies the command per word | dotted, double and wavy render as three distinct patterns in the PDF; words-only leaves the spaces unlined; a document without styled underlines exports unchanged |
| PAR-93 | Clear All Formatting (Home ▸ Font) | none — a model operation that strips marks and direct attributes back to the paragraph style | after clearing, the export carries no formatting command for that run; the paragraph style commands remain | bold + italic + colour cleared → `.tex` byte-identical to freshly typed plain text; undo restores all three |
| PAR-94 | Format Painter (Home ▸ Clipboard) | none — copies the source run's marks and the paragraph's attributes onto the target; double-click is sticky until Esc | the export of the painted text equals the export of the source formatting | painting Heading 2 formatting onto a plain paragraph yields a `.tex` byte-identical to applying Heading 2 through the ribbon |
| PAR-95 | Go To (page, section, bookmark, comment, field) (Home ▸ Editing ▾ Find ▸ Go To) | none — navigation over the model; a page target resolves against the last compile's page map | export byte-identical | Go To a heading or bookmark scrolls to it; a page beyond the current build reports "not in this build" rather than guessing |
| PAR-96 | Blank Page (Insert ▸ Pages) | `\newpage` + `\thispagestyle{empty}\null` + `\newpage`, emitted as one node so the round trip keeps a Blank Page rather than two breaks | the blank page emits the empty-style marker between two `\newpage`; it is never exported as two adjacent page breaks | page count increases by exactly one; the inserted page carries no header or footer text in `pdftotext`; round trip restores the node |
| PAR-97 | Cover Page (Insert ▸ Pages) | `titlepage` environment with `\title{}` / `\author{}` / `\date{}` fed from the document properties | one `titlepage` env at the head of the document; fields come from the settings, not typed into the body | a fixture compiles to a title page with the title centred and no page number; body starts on page 1 (roman front matter still follows PAR-03); round trip keeps the page |
| PAR-98 | Text Wrapping break (Layout ▸ Breaks) | closes the active `wrapfigure` at the node: `\end{wrapfigure}` at the break position, no `\newpage` | a break inside a wrap region emits the `wrapfigure` close at the break; it never emits a plain page break | text after the break sits below the figure, text before it wraps beside; without the break the paragraph still wraps; round trip keeps the break |
| PAR-99 | Suppress line numbers for the current paragraph (Layout ▸ Line Numbers ▾) | `{\nolinenumbers … \par}` from `lineno`, only when line numbering is on | the paragraph is wrapped in `\nolinenumbers` iff the flag is set; absent when the document has no line numbering | the suppressed paragraph has no number in the margin in the PDF while its neighbours do; round trip keeps the flag |
| PAR-100 | Borders ▾ Apply to: Text vs Paragraph (Borders and Shading dialog) | text-level border is an inline `\fbox{…}` around the words; paragraph-level stays the existing `sentencebox` env (PAR-08) | text selection emits the inline box command, a paragraph selection emits the env; no env for a text selection | the box hugs the words inside a line rather than spanning the column; round trip keeps which one was chosen |
| PAR-101 | Show Notes (References ▸ Footnotes) | none — navigation that opens the note list and focuses the anchor's note | export byte-identical | Show Notes opens the footnote/endnote list with the current note focused; no `.tex` change |
| PAR-102 | Revision display modes (Simple / All Markup / No Markup / Original) and the Reviewing Pane (Review ▸ Tracking ▾) | none — view state over the revision model | export byte-identical in all four modes | Original hides insertions and shows deleted text, All Markup shows both with author; the pane lists every revision; the export is unchanged in each mode |
| PAR-103 | Check Accessibility (Review ▸ Accessibility) | none — a checker over the model: missing alt text, skipped heading levels, tables without a header row, empty link text, low-contrast token colours | fixing an issue changes only the attribute it names (for example the `alt=` of one image); a document with no issues is byte-identical after a check | an image without alt text is flagged; H1 → H3 is flagged; adding alt text updates the export's `alt=` and nothing else |
| PAR-104 | Ruler with indent markers (View ▸ Show) | none — a second surface on the paragraph indent model (left, right, first-line / hanging) | dragging a marker writes the same indent fields the Paragraph dialog writes, so the export equals the dialog's export for the same values | dragging the first-line marker 1 cm changes `text-indent` by 1 cm and reopening the dialog shows 1 cm; the `.tex` matches the dialog path byte for byte |
| PAR-105 | Gridlines (View ▸ Show) | none — a visual grid over the page | export byte-identical | the grid toggles on and off and no `.tex` change occurs |
| PAR-106 | Table Options: First Column / Last Column / Total Row emphasis (Table Design ▸ Table Options) | `>{\bfseries}` in the column spec (first/last), and a rule above the last row for a total row (booktabs `\midrule`) | first/last-column emphasis puts `>{\bfseries}` on that column's spec; total row emits one rule before the last row; absent when off | first column renders bold, the total row is separated by a rule; a table with all three off is byte-identical |
| PAR-107 | AutoFit: AutoFit Contents / AutoFit Window / Fixed Column Width (Table Layout ▸ Cell Size ▾) | contents → plain `tabular` with natural `l/c/r` columns; window → `tabularx` with `X` columns; fixed → `tabularx` widths (PAR-15) | Autofit Contents emits no `tabularx`; `tabularx` only for window or fixed fractions | an autofit-contents table's width equals its text width (less than `\textwidth`); switching to window stretches it to `\textwidth`; round trip keeps the mode |
| PAR-108 | Sort paragraphs and table rows (Home ▸ Paragraph ▾ Sort; Table Layout ▸ Data ▸ Sort) | none — a model reorder (by text, number or date, ascending/descending, optional header row) | the export reflects the new order exactly; no sorting artefact in the `.tex` | sorting five paragraphs A→Z reorders them in the PDF; a table sorts by the chosen column using the header row; undo restores a byte-identical `.tex` |
| PAR-109 | Comments ▾: Delete All Comments, Previous, Next (Review ▸ Comments) | none — model operations; comments never reach the `.tex` | export unchanged by any of the three | Delete All removes every thread from `sentence.json` and the margin; Previous/Next cycles the anchors in document order; the `.tex` is unchanged |
| PAR-110 | Advanced Find (style, formatting and wildcard filters) | none — a model search; replacement is PAR-66's machinery | export unchanged by searching; a replace is exactly PAR-66's export | filtering by paragraph style lists only those paragraphs; a wildcard or regular expression matches as specified; replacing a match produces the same `.tex` as PAR-66 |

## Part B — closed as refusals

| Item | Why it is out | Honest alternative |
|---|---|---|
| Quick Tables (Table ▾) | a gallery of built-in templates; a `.tex`-first app has no document-template library to hold them | insert a table and set PAR-15 widths, or paste from another project via PAR-44 |
| Equation ▾ Professional / Linear conversion | the `.tex` source is linear by construction — there is no second form to convert to | the math node is the source of truth; the visual editor is the "professional" view |
| Read Mode / Print Layout / Web Layout / Focus Mode (View ▸ Views) | one document layout by design; the editor's visual / source / split modes already cover the reading cases | Split mode (Ctrl+Alt+3) |
| Compress Pictures / Change Picture / Reset Picture (Picture Format ▸ Adjust) | asset-pipeline operations: they change the file on disk, not a property the `.tex` can assert | replace the file in the project; PAR-18/PAR-60/61/62 cover everything about how it is placed |
| Picture bullets and bullet fonts (Bullets ▾ Define New Bullet) | picture bullets need asset handling; the glyph question is already answered by the symbol palette | PAR-41 symbol palette + PAR-20 number format |

## Relationship to the audit

`WORD-MENUS.md` marks these 18 + 18 items `w4 PAR-nn` (or `out`), which takes its "no decision yet"
column to zero. Nothing in this sheet adds a new mechanism beyond what wave 3 already asked for:
PAR-92 needs `ulem` conditionally, PAR-99 needs `lineno` (already loaded for PAR-22), PAR-96/97 need
`titlepage` and `\null`, and the rest are model operations whose assertion is "the export does not
move" or "the export equals the other surface's export".

Sequencing: PAR-90…95 are Home-tab and independent. PAR-96/97 touch the page model and should follow
BI-01 (the `sectPr` section model) in wave 3. PAR-98 depends on the current `wrapfigure` implementation
(PAR-28). PAR-104/106/107 touch the paragraph and table models — after BI-08 for the table ones.
