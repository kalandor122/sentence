# Word's menus, tab by tab

A menu-by-menu audit of Word 365's ribbon against Sentence's parity sheet. Every command
here comes from a Microsoft Support page (the keyboard-shortcut reference lists the commands
and their access keys; the feature articles give the dialog fields) or from an ECMA-376
element; nothing is here because it "feels like Word".

**Sources.** [Keyboard shortcuts in Word](https://support.microsoft.com/en-us/accessibility/word/keyboard-shortcuts-in-word)
(Word 365/2024/2021/2019/2016, all platforms; the Windows tab is the inventory used here —
286 commands), the per-feature articles cited in `PARITY-WAVE3.md`, and `w:sectPr` for
section semantics. The tab list and access keys come from the "Use the Access Keys for
ribbon tabs" table on that page.

**Status vocabulary.** `done PAR-nn` shipped in wave 1 · `w2 PAR-nn` queued/running in wave 2
· `w3 PAR-nn` wave 3 feature · `BI-nn` wave 3 model change · `-` no decision yet · `out`
refused, with the reason.

## Coverage

| Tab | Commands | Shipped | Wave 2 | Wave 3 | Open | Out |
|---|---|---|---|---|---|---|
| File | 10 | 4 | 0 | 1 | 0 | 5 |
| Home | 33 | 22 | 0 | 2 | 6 | 3 |
| Insert | 38 | 11 | 7 | 5 | 3 | 12 |
| Design | 8 | 2 | 2 | 2 | 0 | 2 |
| Layout | 11 | 8 | 1 | 0 | 0 | 2 |
| References | 15 | 10 | 2 | 1 | 1 | 1 |
| Mailings | 4 | 0 | 0 | 0 | 0 | 4 |
| Review | 16 | 4 | 0 | 3 | 2 | 7 |
| View | 12 | 0 | 0 | 5 | 4 | 3 |
| Table Design | 5 | 3 | 1 | 0 | 1 | 0 |
| Table Layout | 9 | 4 | 4 | 0 | 0 | 1 |
| Picture Format | 7 | 2 | 0 | 2 | 1 | 2 |
| Help | 1 | 0 | 0 | 0 | 0 | 1 |
| Developer | 3 | 0 | 0 | 0 | 0 | 3 |
| **Total** | **172** | **70** | **17** | **21** | **18** | **46** |

## File

Backstage view — document-level operations and metadata.

| Group | Command | Status | Note |
|---|---|---|---|
| Home | New / Recent / Open folder | done | project model, StartScreen |
| Info | Properties (title, author, keywords, subject) | done PAR-25 | PDF metadata via hypersetup |
| Info | Protect Document / Restrict Editing / Mark as Final | out | no .tex protection layer; PDF permissions are a different promise (wave 3, part C) |
| Info | Inspect Document (remove hidden metadata) | out | no hidden metadata to strip — .tex plus sentence.json |
| Print | Print (system dialog with the current PDF) | w3 PAR-70 |  |
| Save | Save / Save As (.tex + sentence.json) | done | auto-save + explicit save |
| Export | Export to PDF | done | Tectonic compile |
| Export | Change File Type / Create PDF/XPS | out | D4: .tex is the only contract |
| Share | Share / Email / Present Online | out | git remote is the sharing story |
| Options | Word Options (proofing, display, advanced) | out | app settings live in the app, not the document |

## Home

Common formatting, styles, and editing.

| Group | Command | Status | Note |
|---|---|---|---|
| Clipboard | Paste / Cut / Copy | done |  |
| Clipboard | Paste Special (keep text only, keep formatting) | done |  |
| Clipboard | Format Painter | - |  |
| Font | Font family | done PAR-23 | newtxtext / mathpazo packages |
| Font | Font size | done |  |
| Font | Increase / Decrease Font Size | done |  |
| Font | Change Case (sentence, lower, UPPER, Capitalize, tOGGLE) | done PAR-10 | all caps / small caps; cycling transform is - |
| Font | Clear All Formatting | - |  |
| Font | Bold / Italic / Underline | done |  |
| Font | Underline styles (double, words only, dotted, wavy) | - | LaTeX has \underline/ulem; styles not planned |
| Font | Strikethrough | done | ulem / sout |
| Font | Subscript / Superscript | - |  |
| Font | Text Effects and Typography (outline, shadow, glow, reflection) | out | not LaTeX-native; typography belongs to the class |
| Font | Text Highlight Color | done |  |
| Font | Font Color | done |  |
| Font | Character spacing (expanded/condensed, kerning) | done PAR-10 | letter spacing via microtype/soul |
| Paragraph | Bullets / Numbering / Multilevel List | done PAR-19/20 | multilevel dialog controls are w2 PAR-58/59 and w3 PAR-79/80/81 |
| Paragraph | Decrease / Increase Indent | done | 1.27 cm steps, paragraph dialog |
| Paragraph | AutoFormat (Apply as you type) | out | typing-time rewriting; the editor does not silently restructure what was typed |
| Paragraph | Sort | - | no LaTeX idiom worth owning; table sort is not a .tex property |
| Paragraph | Show / Hide formatting marks (Pilcrow) | w3 PAR-69 |  |
| Paragraph | Align Left / Center / Right / Justify | done |  |
| Paragraph | Line and Paragraph Spacing | done | dialog + spacing controls |
| Paragraph | Shading | done PAR-08 | token colour |
| Paragraph | Borders | done PAR-08 | sentencebox env |
| Paragraph | Paragraph dialog launcher (Indents and Spacing) | done PAR-26 | also the group dialog launcher pattern |
| Paragraph | Line and Page Breaks tab (keep with next, widow/orphan, page break before) | done PAR-07 | keep lines together is w3 PAR-76; don't-hyphenate is w3 PAR-77 |
| Styles | Style gallery (Normal, Heading 1-3, Quote, Caption) | done PAR-06 |  |
| Styles | Modify Style / New Style / Style pane | done PAR-27 | inheritance + character styles are w3 PAR-85/86, BI-03 |
| Editing | Find | done | FindBar |
| Editing | Advanced Find / Replace with options | w3 PAR-66 |  |
| Editing | Go To (page, section, comment, field) | - |  |
| Editing | Select (All, Select Objects, Select Text with Similar Formatting) | out | object selection is a canvas concept |

## Insert

Tables, pictures, headers, fields, symbols.

| Group | Command | Status | Note |
|---|---|---|---|
| Pages | Cover Page | - | deferred front matter (PARITY.md candidates) |
| Pages | Blank Page | - |  |
| Pages | Page Break | done PAR-04 |  |
| Pages | Section Break (next page, continuous, odd/even page) | done PAR-01 | odd/even starts are w2 PAR-40 |
| Tables | Table (insert grid) | done PAR-15/16/17 |  |
| Tables | Draw Table | out | no LaTeX counterpart |
| Tables | Convert Text to Table | w2 PAR-56 |  |
| Tables | Quick Tables (built-in table templates) | - |  |
| Illustrations | Pictures (from file) | done PAR-18 | inline vs float, width fraction, alt text |
| Illustrations | Online Pictures / Icons / 3D Models | out | networked asset library, not a document feature |
| Illustrations | Shapes | out | no TeX canvas (D2) |
| Illustrations | SmartArt | out | no LaTeX counterpart |
| Illustrations | Chart | out | pgfplots is a product of its own; insert a figure |
| Illustrations | Screenshot | out | desktop capture is outside the document |
| Illustrations | Picture Format context tab (crop, rotate, border, wrap) | w3 PAR-60/61/62 | wrap text is done PAR-28 |
| Media | Online Video / Media | out | no video embedding in .tex |
| Links | Link (hyperlink) | done |  |
| Links | Bookmark | w3 PAR-36 |  |
| Links | Cross-reference | done PAR-13 | formats + above/below are w3 PAR-73 |
| Comments | Comment | done | sidebar threads + anchors |
| Comments | Reply / Resolve thread | w3 PAR-64 |  |
| Header & Footer | Header / Footer | done PAR-02 | different first page, odd/even |
| Header & Footer | Link to Previous (sections) | w2 PAR-38 |  |
| Header & Footer | Header from Top / Footer from Bottom | w2 PAR-48 |  |
| Header & Footer | Page Number (bottom/top/margins, format, start at, X of Y) | done PAR-03 | per-section restart is w2 PAR-39, BI-12 |
| Header & Footer | Insert Alignment Tab (tab stops in header/footer) | w2 PAR-51 |  |
| Header & Footer | Insert Field (PAGE, NUMPAGES, STYLEREF, DATE, ...) | w3 PAR-71/72 | field model is BI-03 |
| Text | Text Box | out | no TeX canvas (D2) |
| Text | Quick Parts / AutoText / Document Property | out | preamble macros are the author's tool, not building blocks |
| Text | WordArt | out | no LaTeX counterpart |
| Text | Drop Cap | done PAR-09 | lettrine |
| Text | Signature Line | out | no .tex counterpart |
| Text | Date & Time | w3 PAR-43 |  |
| Text | Object (embed / link OLE) | out | no OLE; \input is PAR-44 |
| Text | Text from File | w2 PAR-44 | \input of another project file |
| Symbols | Equation | done | KaTeX math nodes; numbering + multi-line are w2 PAR-35, w3 PAR-89 |
| Symbols | Symbol palette | w2 PAR-41 |  |
| Symbols | Special Characters (dashes, nbsp, optional hyphen, ellipsis) | w2 PAR-42 |  |

## Design

Themes, page background.

| Group | Command | Status | Note |
|---|---|---|---|
| Document Formatting | Themes (colour + font pair) | w3 PAR-84 |  |
| Document Formatting | Colors (theme colour scheme) | w3 PAR-84 |  |
| Document Formatting | Fonts (theme font pair) | done PAR-23 | theme pairing is w3 PAR-84 |
| Document Formatting | Paragraph Spacing (theme spacing presets) | done | paragraph dialog spacing fields |
| Document Formatting | Effects (shape effects) | out | no LaTeX counterpart |
| Page Background | Watermark | w2 PAR-46 | draftwatermark |
| Page Background | Page Color | w2 PAR-45 | \pagecolor with tokens |
| Page Background | Page Borders | out | per-page TikZ overlay, against D2 |

## Layout

Page setup, columns, hyphenation, arrangement.

| Group | Command | Status | Note |
|---|---|---|---|
| Page Setup | Margins (presets + custom) | done PAR-01 | per-section \newgeometry |
| Page Setup | Gutter / Mirror margins | w2 PAR-49 |  |
| Page Setup | Orientation (portrait/landscape) | done | geometry per section |
| Page Setup | Size (paper) | done |  |
| Page Setup | Columns (one/two, widths, spacing, line between) | done PAR-05 | rule is w2 PAR-50 |
| Page Setup | Breaks (page, column, text wrapping) | done PAR-04 |  |
| Page Setup | Line Numbers (scope, restart, distance) | done PAR-22 |  |
| Page Setup | Hyphenation (none / automatic / manual, options) | done PAR-21 | consecutive limit + exception are w3 PAR-77/78; zone refused (part C) |
| Page Setup | Page Setup dialog launcher (vertical alignment) | out | section vAlign refused in wave 3, part C |
| Paragraph | Indent Left/Right, Special, Spacing | done | ParagraphDialog |
| Arrange | Position / Wrap Text / Bring Forward / Send Backward / Align / Group / Rotate | out | object layer; wrap is the one honest part (done PAR-28) |

## References

Contents, notes, citations, captions, index.

| Group | Command | Status | Note |
|---|---|---|---|
| Table of Contents | Table of Contents (built-in styles, levels) | done PAR-14 | depth/title w2 PAR-30; leaders/right-align/per-level w3 PAR-82/83 |
| Table of Contents | Add Text / Update Table | done | compile is the update; Add Text is style-level (PAR-06) |
| Footnotes | Insert Footnote | done |  |
| Footnotes | Footnote dialog (format, start at, numbering restart, convert) | w2 PAR-32/33/34 |  |
| Footnotes | Show Notes | - |  |
| Endnotes | Insert Endnote / Convert | done PAR-11 | conversion w2 PAR-34 |
| Citations & Bibliography | Insert Citation | done |  |
| Citations & Bibliography | Manage Sources | w3 PAR-88 | .bib-backed source manager |
| Citations & Bibliography | Style (APA, MLA, Chicago, IEEE, ...) | done | three styles; the rest are w2 PAR-37 |
| Citations & Bibliography | Bibliography (insert reference list) | done |  |
| Captions | Insert Caption (label, position, exclude label) | done PAR-12 | per-class format w2 PAR-31; chapter numbers + new label w3 PAR-74/75 |
| Captions | Insert Table of Figures / Update Table | done PAR-14 |  |
| Index | Mark Entry / Insert Index (subentries, cross-refs) | w2 PAR-29 | subentries + see are w3 PAR-87 |
| Index | Update Index | done | compile |
| Table of Authorities | Mark Citation / Insert Table of Authorities | out | legal-specific markup with no LaTeX idiom worth owning |

## Mailings

Mail merge, envelopes, labels.

| Group | Command | Status | Note |
|---|---|---|---|
| Start Mail Merge / Select Recipients / Edit Recipient List | Mail merge | out | no data-merge model in LaTeX |
| Insert Merge Field / Rules / Match Fields | Merge fields | out | same as above |
| Preview Results / Finish & Merge | Merge output | out | same as above |
| Envelopes and Labels | Envelopes and Labels | out | letter class + labels env is a separate template problem |

## Review

Proofing, comments, tracking, compare, protection.

| Group | Command | Status | Note |
|---|---|---|---|
| Proofing | Spelling (proofing language, custom dictionary) | done | BI-11: detect dictionary before enabling native spellcheck; language w3 PAR-47 |
| Proofing | Grammar / Editor suggestions | out | no document-model grammar engine |
| Proofing | Thesaurus | out | networked/lexical service, not a document feature |
| Proofing | Word Count / Statistics | w3 PAR-65 |  |
| Proofing | Translate | out | machine translation is a service |
| Proofing | Set default languages (Office-wide) | out | app-level default; the document language is w3 PAR-47 |
| Accessibility | Check Accessibility | - | alt text exists; a11y checks (heading order, table headers) are feasible — candidate |
| Comments | New Comment / Delete / Previous / Next / Show Comments | done |  |
| Comments | Reply / Resolve | w3 PAR-64 |  |
| Tracking | Track Changes | done | editor-side revisions, export clean (D3) |
| Tracking | Markup display modes (Simple/All/Original) | - | visual only; export-neutral by construction |
| Tracking | Accept / Reject (all) | w3 PAR-63 | per-revision accept/reject is BI-09 |
| Tracking | Restrict Editing / Block Authors | out | no .tex protection layer |
| Compare | Compare to a baseline | done PAR-24 | latexdiff in .sentence/review/; section-scoped diff is BI-09 |
| Compare | Combine documents | out | git merge is the combine story |
| Ink | Start Inking | out | no ink in .tex |

## View

Views, show/hide, zoom, windows, macros.

| Group | Command | Status | Note |
|---|---|---|---|
| Views | Read Mode / Print Layout / Web Layout | - | the app has one layout; visual/source/split are the editor modes |
| Views | Outline view | w3 PAR-68 | navigation pane from headings |
| Immersive | Focus Mode | - |  |
| Master Views | Master Document (insert subdocuments) | out | \input (PAR-44) is the honest answer |
| Show | Ruler | - | open: indent markers as a second surface for the same store |
| Show | Gridlines | - |  |
| Show | Navigation Pane | w3 PAR-68 |  |
| Show | Formatting marks | w3 PAR-69 |  |
| Zoom | Zoom dialog | w3 PAR-67 |  |
| Zoom | Page Width / Whole Page / 100% / One Page | w3 PAR-67 |  |
| Window | New Window / Split / Arrange All / Switch Windows | out | single-window app; Split editor mode covers the reading case |
| Macros | Macros / Record Macro / Pause Recording | out | the preamble is the macro layer |

## Table Design

Contextual tab for a selected table: style, borders, options.

| Group | Command | Status | Note |
|---|---|---|---|
| Table Styles | Built-in table style gallery | done PAR-17 | booktabs / rowcolor from tokens |
| Table Styles | Shading / Borders (per cell, weight, style) | done PAR-17 |  |
| Table Options | Header Row (repeat across pages) | w2 PAR-52 | longtable \endhead |
| Table Options | First Column / Last Column / Total Row emphasis | - |  |
| Table Options | Banded Rows / Banded Columns | done PAR-17 | rowcolor tokens |

## Table Layout

Contextual tab for a selected table: structure, size, alignment, data.

| Group | Command | Status | Note |
|---|---|---|---|
| Rows & Columns | Insert/Delete above, below, left, right | done |  |
| Rows & Columns | Select Row / Column / Table | done |  |
| Rows & Columns | Convert to Text / Sort / Formula | w2 PAR-56 | sort and formula: out |
| Merge | Merge Cells / Split Cells / Split Table | done PAR-16 |  |
| Cell Size | Column width / AutoFit / row height | done PAR-15 | padding + row stretch are w2 PAR-54 |
| Alignment | Nine cell alignments + cell margins | w2 PAR-53/54 | vertical alignment via array m/b |
| Alignment | Text Direction / Cell margins dialog | out | text direction has no LaTeX idiom here |
| Data | Repeat Header Rows / Allow Row to Break | w2 PAR-52 |  |
| Data | Table notes | w2 PAR-57 | threeparttable |

## Picture Format

Contextual tab for a selected picture: adjust, styles, arrange, size.

| Group | Command | Status | Note |
|---|---|---|---|
| Adjust | Remove Background / Corrections / Color / Artistic Effects | out | image effects belong to the bitmap, not the .tex |
| Adjust | Compress Pictures / Change Picture / Reset Picture | - | asset handling, not a LaTeX property |
| Picture Styles | Picture border / frame | w3 PAR-62 |  |
| Picture Styles | Picture effects / Picture layout | out | no LaTeX counterpart |
| Accessibility | Alt Text | done PAR-18 |  |
| Arrange | Crop / Rotate / Wrap Text | w3 PAR-60/61 | wrap done PAR-28 |
| Size | Height / Width / Scale lock | done PAR-18 | width as fraction of \textwidth |

## Help

Support surface.

| Group | Command | Status | Note |
|---|---|---|---|
| Help | Help / Tell Me search / Feedback | out | support surface, not document behaviour |

## Developer

Macros, controls, XML mapping.

| Group | Command | Status | Note |
|---|---|---|---|
| Code | Visual Basic / Macros | out | preamble is the macro layer (wave 1) |
| Controls | Content controls / Legacy forms | out | no LaTeX form model |
| XML Mapping | XML mapping pane | out | no content-control model to map |

## What the audit says

- **The ribbon is mostly refusal-shaped.** Of the commands listed, the largest single bucket after
  shipped is `out` — and the reasons cluster: no TeX canvas (shapes, text boxes, SmartArt), no
  image processing (corrections, artistic effects), no service features (translate, thesaurus,
  online pictures), no Word object model (VBA, forms, XML mapping). Those are decisions D2 already
  made, now counted.
- **The real gaps are model gaps, not menu gaps.** `w3` rows are concentrated where Word has a
  mechanism rather than a button: fields (STYLEREF/PAGE/REF), list definitions, TOC formatting,
  style inheritance, captions with chapter numbering. BI-01 and BI-08 in `PARITY-WAVE3.md` are
  the two that would retire the most hand-rolled code.
- **Open rows worth a decision.** Format Painter, subscript/superscript, underline styles,
  Go To, Blank Page, Sort, First/Last column emphasis, and Check Accessibility are the small ones.
  Each is a one-row decision: either give it an idiom with an assertion, or move it to `out` with
  a reason. Leaving them blank is what makes the sheet look incomplete.

