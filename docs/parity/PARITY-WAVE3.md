# Wave 3 — Word's model, not just Word's menus

Waves 1 and 2 translated Word's **controls** into LaTeX idioms: 70 rows, each a menu item with an
assertion. This wave is different in kind. Reading the Word documentation control-by-control showed
that a large part of what Word promises is not a control at all — it is a *model* underneath several
controls at once (a section is one `sectPr`; a list is one `abstractNum`; a cross-reference is a
`REF` field; a running head is a `STYLEREF` field). Sentence has been growing one flag per control,
which is why PAR-01/02/39/40/49/50 all reach into margins and page numbering from different places.

So this sheet has two halves:

- **Part A — features** (`PAR-71…PAR-89`): Word behaviour we do not have at all, in the same row format
  as the shipped sheet.
- **Part B — better implementations** (`BI-01…BI-12`): shipped items whose current implementation is a
  local answer to a global question. Each row names what Word actually does, what we do now, what to
  change, and how to prove nothing regressed.

Rules are unchanged: the assertion column is a string the `.tex` must contain; the acceptance column is
something a machine can check. If a row has no honest assertion, it is in Part C instead.

## Sources

| Source | Used for |
|---|---|
| [Define new bullets, numbers, and multilevel lists](https://support.microsoft.com/en-us/word/define-new-bullets-numbers-and-multilevel-lists) — *Word 365, 2024, 2021 (Windows)* | Full multilevel-list dialog: level, number style, format string, start at, restart-after, legal numbering, alignment, align-at, text indent, follow-with (tab/space/nothing), link level to style, list style name |
| [Create a cross-reference](https://support.microsoft.com/en-us/word/create-a-cross-reference) — *Word 365 and later* | Reference type / "Insert reference to" / "Include above/below" / "Insert as hyperlink"; states that cross-references **are REF fields** with hidden bookmarks |
| [Format or customize a table of contents](https://support.microsoft.com/en-us/word/format-or-customize-a-table-of-contents-in-word) — *365, 2024, 2021, 2019, 2016* | TOC dialog: show/hide and align page numbers, tab leader, formats, "how many levels", per-level style modify |
| [Add chapter numbers to captions](https://support.microsoft.com/en-us/office/add-chapter-numbers-to-captions-in-word-76aa8706-3453-4a72-ad5c-b87d90ce1698) — *365, 2024, 2021, 2019, 2016* | Label list + New Label, "Include chapter number", chapter-starts-with style, separator |
| [Control hyphenation](https://support.microsoft.com/en-us/office/control-hyphenation-7d4d2a38-b0e2-4f04-873a-0a8d48ac3923) | Automatic/manual hyphenation, hyphenation zone, limit consecutive hyphens, "Don't hyphenate" as a paragraph formatting exception |
| [Keep text together](https://support.microsoft.com/en-us/office/keep-text-together-af94e5b8-3a5a-4cb0-9c53-dea56b43d96d) | Nonbreaking space/hyphen, keep lines together, keep with next, page break before, widow/orphan |
| [List of field codes in Word](https://support.microsoft.com/en-us/word/list-of-field-codes-in-word) | The field family: `PAGE`, `NUMPAGES`, `SECTION`, `SECTIONPAGES`, `PAGEREF`, `REF`, `STYLEREF`, `SEQ`, `DATE`, `TIME`, `AUTHOR`, `TITLE`, `FILENAME`, `QUOTE`, `TOC`, `LISTNUM` |
| [w:sectPr (Section Properties)](https://ooxml.org/wordml/w-sectpr/) | The persisted section model: `pgSz`, `pgMar` (incl. `gutter`), `cols`, `headerReference`/`footerReference`, `pgNumType` (`fmt`, `start`), `titlePg`, `vAlign`, `docGrid` |

Deliberately not used as a source: screenshots (they are icons, not UI evidence) and any prose
description of behaviour — behaviour comes from ECMA-376 element semantics.

---

# Part A — features (PAR-71…PAR-89)

| ID | Word feature (ribbon path) | LaTeX idiom | `.tex` assertion | Acceptance test |
|---|---|---|---|---|
| PAR-71 | Running heading in a header (Header & Footer ▸ Insert ▸ Field ▸ `STYLEREF`) | `\leftmark`/`\rightmark` from fancyhdr; `\renewcommand{\sectionmark}[1]{\markboth{#1}{}}` when the label prefix must be suppressed | header carries `\leftmark` **iff** the header field names a heading style; no literal heading text in the header | a 3-heading fixture shows the current heading on each page in the PDF, and the literal text in the header changes when the heading text changes |
| PAR-72 | Field codes (`PAGE`, `NUMPAGES`, `SECTION`, `SECTIONPAGES`, `PAGEREF`, `REF`, `DATE`, `TIME`, `FILENAME`, `QUOTE`) | `\thepage`, `\pageref{LastPage}`, `\thesection`, `\pageref{LastPage}` for section pages with `\section*` guards, `\pageref{label}`, `\ref{label}`, `\today`, `\currenttime`, `\jobname`, literal | one command per field, mapped by type; an unrecognised field type is refused in the UI with a reason, never exported as text | inserting `PAGE` and `NUMPAGES` into a header prints `2` and `7` on page 2 of a 7-page fixture; `FILENAME` prints the project name; `QUOTE` prints its literal |
| PAR-73 | Cross-reference formats ("Insert reference to": number / full reference / page number; "Include above/below") | `\ref`, `\autoref`, `\cpageref` (from `cleveref`), and the words *above*/*below* as plain text | the chosen format emits its command; *above*/*below* emits the word and no command | reordering two figures flips *above*→*below* only where the reference asks for it; the number reference still resolves |
| PAR-74 | Chapter-numbered captions (`Figure 5-3`) | `\counterwithin{figure}{section}` (kernel ≥2018 or `amsmath`) + `\renewcommand{\thefigure}{\thesection-\arabic{figure}}` with the chosen separator | `\counterwithin` per class when chapter numbering is on; separator appears in `\thefigure` | the third figure in section 5 reads `Figure 5-3`; moving it to section 2 renumbers on recompile; unnumbered captions stay untouched |
| PAR-75 | Custom caption labels ("New Label": Theorem, Example, Listing) | one counter per label + `\captionof{<label>}{…}` and a `\newcounter` | `\captionof` carries the custom label; one counter definition per label used | a `Theorem` captioned block numbers independently of figures and appears in its own list |
| PAR-76 | Paragraph "Keep lines together" (Paragraph ▸ Line and Page Breaks ▸ Pagination) | `{\samepage … \par}` (kernel `\samepage`) with a `needspace` fallback | the paragraph is wrapped in `\samepage` iff the flag is set; no wrapper otherwise | a 20-line paragraph marked keep-lines never splits across a page boundary in the PDF; toggling off restores the default flow |
| PAR-77 | "Don't hyphenate" per paragraph (formatting exception) | scoped `{\hyphenpenalty=10000 … \par}` | the scoped penalty set iff the exception is on | the exception paragraph contains no `-` line breaks in `pdftotext -layout` while neighbours do |
| PAR-78 | Limit consecutive hyphens (Hyphenation Options) | `\doublehyphendemerits=<n>` (default 10000; 100000 forbids) | one `\doublehyphendemerits` when the limit is set, absent at the default | a narrow-column fixture has no two consecutive hyphenated lines with limit 1 |
| PAR-79 | Named list style (Define New List Style) | `\newlist{<name>}{enumerate}{<depth>}` + `\setlist[<name>]{…}` once in the preamble | exactly one `\newlist` per style, referenced by name; no per-item option duplication | changing the style's label in the preamble relabels every list that uses it, with the body byte-identical |
| PAR-80 | "Follow number with: tab / space / nothing" + align-at (multilevel dialog) | `enumitem` `labelsep`, `labelwidth`, `align=` derived from align-at and follow-with | the derived `labelsep`/`labelwidth`; `follow=tab` emits a width, `nothing` emits `labelsep=0pt` | three lists with the three follow modes put the text at three different x positions matching the align-at value |
| PAR-81 | Legal-style numbering (`1.1.1`) | dotted level labels via `enumitem`'s `label*=` prefix chain | the label chain contains one dotted prefix per level above the current one | a three-level legal list renders `1`, `1.1`, `1.1.1`; restarting a level resets its children |
| PAR-82 | TOC: right-aligned page numbers, tab leaders, level count | `tocloft`: `\renewcommand{\cftsecleader}{\cftdotfill{\cftdotsep}}`, `\cftsetrmarg`, `\setcounter{tocdepth}{n}` | `tocloft` loaded only when leaders or margins are customised; `tocdepth` matches the level count | dot leaders reach the right margin in the PDF; depth 2 hides Heading 3; both survive a round trip |
| PAR-83 | TOC entry formatting per level ("Modify" in the TOC dialog) | `\renewcommand{\cftsecfont}`, `\cftsecpagefont`, `\cftsecaftersnum` per level | one `\cft<level>font` per customised level, absent otherwise | a bold TOC level renders bold in the PDF while the heading itself is unchanged |
| PAR-84 | Character styles (Styles gallery ▸ character styles) | one `\newcommand` per style in the preamble (e.g. `\newcommand{\stronword}[1]{\textbf{#1}}`) | applying a character style emits its macro, never direct formatting | editing the style changes every application on the next compile; the document text is unchanged |
| PAR-85 | Style inheritance (Modify Style ▸ "Style based on") | `\titleformat` for the child emitted as parent + overrides, or a macro that calls the parent's | the child emits only its overrides; the parent block is untouched | changing Heading 1 also changes Heading 2 (based on 1) unless 2 overrides that property |
| PAR-86 | Index subentries and cross-references (`\index` with `!` and `|see`) | `\index{main!sub}` and `\index{term|see{other}}` | the chosen form is emitted verbatim; `see` entries carry no page number | the printed index nests subentries and prints "see" lines without numbers |
| PAR-87 | Bibliography source manager (References ▸ Manage Sources) | `\addbibresource{refs.bib}` plus a real `.bib` file, never `\bibitem` | the `.bib` file exists and is referenced once; no `\bibitem` in the body | adding an entry writes it to `.bib` and it renders after a recompile; deleting the entry removes it from the PDF |
| PAR-88 | Multi-line equations (`align`, `gather`, `cases`) | `amsmath` environments, aligned at `&` | the chosen environment name appears; `align` carries exactly one `&` per line | a three-line aligned system keeps its `=` column aligned in the PDF; row numbers match |
| PAR-89 | Numbered headings (multilevel list linked to Heading 1) | `\titleformat{\section}{\thesection\quad}{…}` with `\counterwithin` on subsections | the numbering is in the heading format, not typed into the title text | inserting a new section renumbers headings and the TOC together; no digit appears in the stored title |

**Why these and not others.** Each row above has a string a test can assert and a PDF fact a machine
can measure. Rows that only describe a dialog (font pickers, colour swatches) are folded into the row
they change rather than listed separately.

---

# Part B — better implementations

These are not new features. They are shipped rows whose implementation will not survive another ten
features. Each entry names the cost of leaving it.

### BI-01 — One section model, mirroring `sectPr` (revises PAR-01, 02, 39, 40, 49, 50)

**Word:** every page-layout property belongs to a section, and a section is one `w:sectPr`: page size
(`pgSz`), margins and gutter (`pgMar`), columns (`cols`), header/footer references, page-number format
and start (`pgNumType`), different-first-page (`titlePg`), vertical alignment (`vAlign`), even/odd.

**Now:** each property is a separate document-level field with its own export path and its own idea of
where a section begins. Six rows read and write overlapping state, so "margins apply from here on" and
"page numbers restart here" cannot share a boundary.

**Change:** introduce `SectionSettings` with exactly the `sectPr` field set; a document is
`{ preamble, sections[] }`; every section-scoped export reads the section it sits in. The six rows
become fields on one object plus one emitter.

**Assertion:** the export's `\newgeometry`/`\thispagestyle`/`\setcounter{page}` group is derived from one
`SectionSettings`, so a section boundary can never move them apart.

**Risk:** high — touches the exporter's spine. Do it before PAR-39/40/49/50 merge, or accept a rewrite.

### BI-02 — A numbering definition instead of per-list options (revises PAR-19, 20, 58, 59)

**Word:** a list is a *definition* (`abstractNum`) with up to 9 levels, each carrying start, format,
text, indent, hanging, restart-after and legal flag; paragraphs reference the definition by id. Word
stores at most a handful of definitions per document and reuses them.

**Now:** each list carries its own options; two lists cannot share a definition, and "link level to
style" is unrepresentable.

**Change:** `numberingDefinitions: {id, name, levels[]}` next to the document, lists referencing an id;
emit `\newlist` + `\setlist` per definition (which is what PAR-79 wants) and per-item overrides only
where a paragraph genuinely deviates.

**Assertion:** one `\newlist` per referenced definition; identical lists share a definition and produce
one preamble block instead of two.

**Risk:** medium; migration of existing documents needs a "one definition per distinct option set" pass.

### BI-03 — Fields as a node type (revises PAR-03, 13, plus PAR-71/72)

**Word:** page number, date, cross-reference and running head are all *fields* — one mechanism with
per-type switches, updated on F9/print.

**Now:** four features, four code paths, four ways to be stale.

**Change:** a `field` node `{type, target?, switch?}`; one emitter switch on type. The UI inserts a field,
never a piece of text.

**Assertion:** the same field type always emits the same command regardless of where it sits (body,
header, table cell).

**Risk:** low per type, high if done after PAR-71/72 land differently.

### BI-04 — Cross-references need the four reference formats (revises PAR-13)

**Word:** "Insert reference to" offers *number*, *full reference* (label + number), *page number*, and
"include above/below", each a `REF`/`PAGEREF` field with switches; "insert as hyperlink" is orthogonal.

**Now:** `\ref` or `\autoref`, one behaviour.

**Change:** see PAR-73; the row is worth doing as a revision rather than a new item so the UI does not
grow two cross-reference dialogs.

### BI-05 — Captions: chapter numbering, custom labels, exclude-label (revises PAR-12, 31)

**Word:** label list + New Label, "Include chapter number" with a chapter-style and separator, and
"Exclude label from caption". All three are properties of the caption, not of the document.

**Change:** fold PAR-74/75 into the existing caption dialog; store `{label, numbering: {chapter, sep}, excludeLabel}`.

**Assertion:** `\counterwithin`/`\thefigure` only for captions that ask for chapter numbers.

### BI-06 — TOC: leaders, right alignment, per-level formatting (revises PAR-14, 30)

**Word:** the TOC dialog's four settings (page numbers on/off and right-aligned, tab leader, formats,
levels) plus per-level "Modify".

**Change:** `tocloft` when any of leaders/margins/fonts are customised, plain `\tableofcontents`
otherwise; loads the package conditionally so untouched documents keep their byte-identical export.

**Assertion:** a document that never opened the TOC dialog exports exactly as today.

### BI-07 — Hyphenation as one setting with exceptions (revises PAR-21, plus PAR-77/78)

**Word:** automatic/manual, a hyphenation zone, a consecutive-hyphen limit, and a per-paragraph "don't
hyphenate" exception.

**Now:** a single on/off that emits a penalty.

**Change:** one `hyphenation {mode, zone, maxConsecutive}` document setting plus the paragraph exception;
`zone` maps to `\emergencystretch` **with a note in the UI that TeX has no zone** — the honest control is
tolerance, not a fake number.

### BI-08 — One table model (revises PAR-15, 16, 17, 52, 53, 54, 55, 56, 57)

**Word:** a table is `tblPr` + `tblGrid` + rows/cells; widths live in the grid, borders/shading in
`tblPr`/`tcPr`, header-row repeat is a row property, and cell margins are table properties.

**Now:** nine rows each parse and re-emit their own `tabularx` colspec and their own border block. That
is how a table ends up with two conflicting colspecs after two merges — the failure mode already seen in
wave 1.

**Change:** a `TableModel` (grid widths, spans, header rows, borders, padding, alignment, notes) with one
`toLatex` that decides `tabularx` vs `longtable` vs `tabular` from the model, not from the feature.

**Assertion:** a table with a scan of every table feature produces exactly one environment, one colspec
and one border block.

**Risk:** highest-value item here; also the largest. Sequence it first if the swarm keeps conflicting.

### BI-09 — Revision semantics: accept/reject per revision (revises PAR-24, 63)

**Word:** every tracked change is individually accept/reject-able; Compare produces a fourth document.

**Now:** revisions live in the editor model and `latexdiff` runs out of band for Compare.

**Change:** per-revision accept/reject in the sidebar; "all" is a loop over them. Compare stays
`latexdiff` (it is the honest LaTeX answer) but moves to a section-scoped diff so a moved paragraph does
not drown the output.

### BI-10 — Comment anchors that survive editing (revises PAR-64)

**Word:** a comment carries a reference mark anchored to a range that expands/contracts with edits.

**Now:** the anchor is text-based; heavy edits orphan it.

**Change:** store `{from, to, contextBefore, contextAfter}` and re-anchor by context on load, the way
`commentReveal` already tries; a comment that cannot be re-anchored is shown as orphaned rather than
silently dropped.

### BI-11 — Spellcheck must know whether a dictionary exists (no shipped row; found by profiling)

**Now:** the editor sets `spellcheck="true"` unconditionally. This machine has **no** hunspell
dictionary, so WebKit's text checker runs per edit and finds nothing — a measured contributor to the
typing lag that made the desktop app unusable.

**Change:** detect the dictionary (enchant dictionary list, or a `hunspell-<lang>` probe) and disable
native spellcheck with a stated reason when absent; ship the language setting from PAR-47 alongside it.

**Assertion:** none in `.tex`; the acceptance test is "typing latency in the WebKit build is unchanged
whether spellcheck is toggled on or off when no dictionary is installed".

### BI-12 — Page numbering as `pgNumType` (revises PAR-03, 39)

**Word:** `pgNumType` carries `fmt` and `start` per section; "continue from previous" is the absence of
`start`.

**Change:** part of BI-01's section model. One emitter for `\pagenumbering`, `\setcounter{page}` and
`\pageref{LastPage}`, so X-of-Y, roman front matter and per-section restarts cannot disagree.

---

# Part C — refused, with the reason

| Word feature | Why it stays out | Honest alternative |
|---|---|---|
| Hyphenation zone (a distance) | TeX has no zone; it has penalties and tolerance. A "zone in cm" would be a number that does nothing | the hyphenation options of PAR-77/78, plus `\emergencystretch` exposed as "emergency stretch" |
| Manual hyphenation pass (word-by-word Yes/No) | needs an interactive per-word loop over the whole document; `.tex` has no manual hyphenation state that survives a round trip | optional hyphens (PAR-42), which are persisted |
| The whole **Design** tab — themes, watermark, page colour, page borders | out of scope by decision: the app is a document editor, not a page decorator. Themes are dropped with the tab; the two wave-2 Design rows (PAR-45 page colour, PAR-46 watermark) were already in the running wave-2 pool when the decision landed and may still ship | none needed |
| **Mailings** and **Help** tabs (mail merge, envelopes, labels, support surface) | out of scope by decision — not document features | none needed |
| Vertical page alignment (top/center/bottom/justified) | centring a *section's* content vertically has no counterpart that survives content growth; any implementation is `\vspace*{\fill}` guessing | page-level solutions belong to the class (title pages, PAR-89-era templates) |
| "Apply to: selected text" in Page Setup | Word can page-break a selection into its own section; the document model has no selection-scoped page properties, and inventing one breaks `sectPr` fidelity | "from this point forward" = insert a section break first (PAR-01) |
| Text boxes, shapes, WordArt, SmartArt, charts | unchanged from wave 1: no LaTeX canvas that keeps the source readable | figure images |
| Mail merge, forms, VBA, co-authoring, ink | unchanged from wave 1 | git, `.tex` |
| "Mark as Final" / Restrict Editing | a Word document-permission concept; `.tex` has no protection layer and a PDF permission flag is a different promise | `pdfprotect` only if a user asks for PDF permissions specifically |
| Track-changes markup *in* the export | D3 stands: it poisons round-trip and readability | Compare (BI-09) |

---

# Part D — open questions this sheet does not answer

1. **Where does the section model live in the saved file?** `sentence.json` currently stores
   document-level settings; BI-01 moves them into `sections[]`. That is a schema migration with a
   round-trip test per field, and it must land before PAR-39/40/49/50 to avoid a second migration.
2. **Does a list definition belong to the document or the project?** Word stores it in the document;
   styles are project-wide in some templates. Pick document, and revisit if templates arrive.
3. **Conditional package loading.** BI-06/08 want `tocloft`/`longtable`/`array` only when used. Every
   conditional load is a new byte-identical-export test; the sheet should grow a shared helper
   (`ensurePackage`) rather than each row inventing its own flag.
4. **Two-pass compile.** Fields (BI-03) and TOC (BI-06) need a second Tectonic pass to settle page
   numbers. The app already compiles twice for some flows; make it explicit and show "first pass" in
   the status bar instead of printing a wrong number quietly.

---

# Sequencing

1. **BI-08 (table model)** and **BI-01 (section model)** — do these before the wave-2 rows that would
   otherwise re-implement them. Everything else gets cheaper afterwards.
2. **BI-03 + BI-04 (fields, cross-reference formats)** then **PAR-71…73** on top: one mechanism, three
   features.
3. **BI-02 (numbering)** then **PAR-79…81**.
4. **BI-05/06 (captions, TOC)** then **PAR-74/75/82/83**.
5. **PAR-76…78, 84…89** are independent and can run in the normal swarm.
6. **BI-09…BI-12** last: they are maintenance, and each one is small enough to do when its area is next
   touched.

Definition of done is unchanged from `PARITY.md`: `tsc -b` clean, the round-trip test added, the fixture
compiles through Tectonic, the assertion holds, and no visual-only state reaches the `.tex`.
