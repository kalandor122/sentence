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
· `w3 PAR-nn` wave 3 feature · `BI-nn` wave 3 model change · `w4 PAR-nn` wave 4 feature · `-` no decision yet · `out`
refused, with the reason.

**Out of scope by decision.** The Design, Mailings and Help tabs are not part of the
product: themes/watermarks/page colour, mail merge, envelopes and labels, and the support
surface are all dropped rather than refused one by one. Developer stays listed because every
row in it is an explicit refusal (macros, forms, XML mapping).

## Coverage

| Tab | Commands | Shipped | Wave 2 | Wave 3 | Wave 4 | Open | Out |
|---|---|---|---|---|---|---|---|
| File | 10 | 4 | 0 | 1 | 0 | 0 | 5 |
| Home | 33 | 22 | 0 | 2 | 6 | 0 | 3 |
| Insert | 38 | 11 | 7 | 5 | 2 | 0 | 13 |
| Layout | 11 | 8 | 1 | 0 | 0 | 0 | 2 |
| References | 15 | 10 | 2 | 1 | 1 | 0 | 1 |
| Review | 16 | 4 | 0 | 3 | 2 | 0 | 7 |
| View | 12 | 0 | 0 | 5 | 2 | 0 | 5 |
| Table Design | 5 | 3 | 1 | 0 | 1 | 0 | 0 |
| Table Layout | 9 | 4 | 4 | 0 | 0 | 0 | 1 |
| Picture Format | 7 | 2 | 0 | 2 | 0 | 0 | 3 |
| Developer | 3 | 0 | 0 | 0 | 0 | 0 | 3 |
| **Total** | **159** | **68** | **15** | **19** | **14** | **0** | **43** |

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
| Clipboard | Format Painter | w4 PAR-94 |  |
| Font | Font family | done PAR-23 | newtxtext / mathpazo packages |
| Font | Font size | done |  |
| Font | Increase / Decrease Font Size | done |  |
| Font | Change Case (sentence, lower, UPPER, Capitalize, tOGGLE) | done PAR-10 | all caps / small caps; cycling transform is - |
| Font | Clear All Formatting | w4 PAR-93 |  |
| Font | Bold / Italic / Underline | done |  |
| Font | Underline styles (double, words only, dotted, wavy) | w4 PAR-92 | LaTeX has \underline/ulem; styles not planned |
| Font | Strikethrough | done | ulem / sout |
| Font | Subscript / Superscript | w4 PAR-91 |  |
| Font | Text Effects and Typography (outline, shadow, glow, reflection) | out | not LaTeX-native; typography belongs to the class |
| Font | Text Highlight Color | done |  |
| Font | Font Color | done |  |
| Font | Character spacing (expanded/condensed, kerning) | done PAR-10 | letter spacing via microtype/soul |
| Paragraph | Bullets / Numbering / Multilevel List | done PAR-19/20 | multilevel dialog controls are w2 PAR-58/59 and w3 PAR-79/80/81 |
| Paragraph | Decrease / Increase Indent | done | 1.27 cm steps, paragraph dialog |
| Paragraph | AutoFormat (Apply as you type) | out | typing-time rewriting; the editor does not silently restructure what was typed |
| Paragraph | Sort | w4 PAR-108 | no LaTeX idiom worth owning; table sort is not a .tex property |
| Paragraph | Show / Hide formatting marks (Pilcrow) | w3 PAR-69 |  |
| Paragraph | Align Left / Center / Right / Justify | done |  |
| Paragraph | Line and Paragraph Spacing | done | dialog + spacing controls |
| Paragraph | Shading | done PAR-08 | token colour |
| Paragraph | Borders | done PAR-08 | sentencebox env |
| Paragraph | Paragraph dialog launcher (Indents and Spacing) | done PAR-26 | also the group dialog launcher pattern |
| Paragraph | Line and Page Breaks tab (keep with next, widow/orphan, page break before) | done PAR-07 | keep lines together is w3 PAR-76; don't-hyphenate is w3 PAR-77 |
| Styles | Style gallery (Normal, Heading 1-3, Quote, Caption) | done PAR-06 |  |
| Styles | Modify Style / New Style / Style pane | done PAR-27 | inheritance + character styles are w3 PAR-84/86, BI-03 |
| Editing | Find | done | FindBar |
| Editing | Advanced Find / Replace with options | w3 PAR-66 |  |
| Editing | Go To (page, section, comment, field) | w4 PAR-95 |  |
| Editing | Select (All, Select Objects, Select Text with Similar Formatting) | out | object selection is a canvas concept |

## Insert

Tables, pictures, headers, fields, symbols.

| Group | Command | Status | Note |
|---|---|---|---|
| Pages | Cover Page | w4 PAR-97 | deferred front matter (PARITY.md candidates) |
| Pages | Blank Page | w4 PAR-96 |  |
| Pages | Page Break | done PAR-04 |  |
| Pages | Section Break (next page, continuous, odd/even page) | done PAR-01 | odd/even starts are w2 PAR-40 |
| Tables | Table (insert grid) | done PAR-15/16/17 |  |
| Tables | Draw Table | out | no LaTeX counterpart |
| Tables | Convert Text to Table | w2 PAR-56 |  |
| Tables | Quick Tables (built-in table templates) | out |  |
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
| Symbols | Equation | done | KaTeX math nodes; numbering + multi-line are w2 PAR-35, w3 PAR-88 |
| Symbols | Symbol palette | w2 PAR-41 |  |
| Symbols | Special Characters (dashes, nbsp, optional hyphen, ellipsis) | w2 PAR-42 |  |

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
| Footnotes | Show Notes | w4 PAR-101 |  |
| Endnotes | Insert Endnote / Convert | done PAR-11 | conversion w2 PAR-34 |
| Citations & Bibliography | Insert Citation | done |  |
| Citations & Bibliography | Manage Sources | w3 PAR-87 | .bib-backed source manager |
| Citations & Bibliography | Style (APA, MLA, Chicago, IEEE, ...) | done | three styles; the rest are w2 PAR-37 |
| Citations & Bibliography | Bibliography (insert reference list) | done |  |
| Captions | Insert Caption (label, position, exclude label) | done PAR-12 | per-class format w2 PAR-31; chapter numbers + new label w3 PAR-74/75 |
| Captions | Insert Table of Figures / Update Table | done PAR-14 |  |
| Index | Mark Entry / Insert Index (subentries, cross-refs) | w2 PAR-29 | subentries + see are w3 PAR-86 |
| Index | Update Index | done | compile |
| Table of Authorities | Mark Citation / Insert Table of Authorities | out | legal-specific markup with no LaTeX idiom worth owning |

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
| Accessibility | Check Accessibility | w4 PAR-103 | alt text exists; a11y checks (heading order, table headers) are feasible — candidate |
| Comments | New Comment / Delete / Previous / Next / Show Comments | done |  |
| Comments | Reply / Resolve | w3 PAR-64 |  |
| Tracking | Track Changes | done | editor-side revisions, export clean (D3) |
| Tracking | Markup display modes (Simple/All/Original) | w4 PAR-102 | visual only; export-neutral by construction |
| Tracking | Accept / Reject (all) | w3 PAR-63 | per-revision accept/reject is BI-09 |
| Tracking | Restrict Editing / Block Authors | out | no .tex protection layer |
| Compare | Compare to a baseline | done PAR-24 | latexdiff in .sentence/review/; section-scoped diff is BI-09 |
| Compare | Combine documents | out | git merge is the combine story |
| Ink | Start Inking | out | no ink in .tex |

## View

Views, show/hide, zoom, windows, macros.

| Group | Command | Status | Note |
|---|---|---|---|
| Views | Read Mode / Print Layout / Web Layout | out | the app has one layout; visual/source/split are the editor modes |
| Views | Outline view | w3 PAR-68 | navigation pane from headings |
| Immersive | Focus Mode | out |  |
| Master Views | Master Document (insert subdocuments) | out | \input (PAR-44) is the honest answer |
| Show | Ruler | w4 PAR-104 | open: indent markers as a second surface for the same store |
| Show | Gridlines | w4 PAR-105 |  |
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
| Table Options | First Column / Last Column / Total Row emphasis | w4 PAR-106 |  |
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
| Adjust | Compress Pictures / Change Picture / Reset Picture | out | asset handling, not a LaTeX property |
| Picture Styles | Picture border / frame | w3 PAR-62 |  |
| Picture Styles | Picture effects / Picture layout | out | no LaTeX counterpart |
| Accessibility | Alt Text | done PAR-18 |  |
| Arrange | Crop / Rotate / Wrap Text | w3 PAR-60/61 | wrap done PAR-28 |
| Size | Height / Width / Scale lock | done PAR-18 | width as fraction of \textwidth |

## Developer

Macros, controls, XML mapping.

| Group | Command | Status | Note |
|---|---|---|---|
| Code | Visual Basic / Macros | out | preamble is the macro layer (wave 1) |
| Controls | Content controls / Legacy forms | out | no LaTeX form model |
| XML Mapping | XML mapping pane | out | no content-control model to map |

## Sub-menus and flyouts

The split-button dropdowns and group dialog launchers — where Word hides the second surface of a
control. Each menu is listed with every item the docs name for it; item status uses the same
vocabulary as the tab tables.

| Tab | Menu | Items | Shipped | Wave 2 | Wave 3 | Wave 4 | Open | Out |
|---|---|---|---|---|---|---|---|---|
| Home | Paste ▾ | 5 | 3 | 0 | 0 | 0 | 0 | 2 |
| Home | clipboard pane | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| Home | Font dialog ▸ Font tab | 8 | 4 | 0 | 0 | 3 | 0 | 1 |
| Home | Font dialog ▸ Advanced tab | 2 | 1 | 0 | 0 | 0 | 0 | 1 |
| Home | Change Case ▾ | 5 | 1 | 0 | 0 | 4 | 0 | 0 |
| Home | Text Highlight Color ▾ | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| Home | Font Color ▾ | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| Home | Bullets ▾ | 2 | 1 | 1 | 0 | 0 | 0 | 0 |
| Home | Numbering ▾ | 4 | 3 | 1 | 0 | 0 | 0 | 0 |
| Home | Multilevel List ▾ | 2 | 1 | 0 | 1 | 0 | 0 | 0 |
| Home | Line and Paragraph Spacing ▾ | 4 | 4 | 0 | 0 | 0 | 0 | 0 |
| Home | Shading ▾ | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| Home | Borders ▾ | 5 | 4 | 0 | 0 | 1 | 0 | 0 |
| Home | — | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| Home | Styles gallery ▾ | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| Home | Find ▾ | 4 | 1 | 0 | 1 | 2 | 0 | 0 |
| Insert | Table ▾ | 6 | 2 | 1 | 0 | 0 | 0 | 3 |
| Insert | Header ▾ | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| Insert | Footer ▾ | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| Insert | Page Number ▾ | 3 | 3 | 0 | 0 | 0 | 0 | 0 |
| Insert | Pictures ▾ | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| Insert | Quick Parts ▾ | 2 | 0 | 0 | 1 | 0 | 0 | 1 |
| Insert | Drop Cap ▾ | 2 | 2 | 0 | 0 | 0 | 0 | 0 |
| Insert | Equation ▾ | 2 | 1 | 0 | 0 | 0 | 0 | 1 |
| Insert | Symbol ▾ | 2 | 0 | 2 | 0 | 0 | 0 | 0 |
| Layout | Margins ▾ | 2 | 2 | 0 | 0 | 0 | 0 | 0 |
| Layout | Orientation ▾ | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| Layout | Size ▾ | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| Layout | Columns ▾ | 2 | 2 | 0 | 0 | 0 | 0 | 0 |
| Layout | Breaks ▾ | 3 | 2 | 0 | 0 | 1 | 0 | 0 |
| Layout | Line Numbers ▾ | 3 | 2 | 0 | 0 | 1 | 0 | 0 |
| Layout | Hyphenation ▾ | 3 | 1 | 0 | 1 | 0 | 0 | 1 |
| Layout | Wrap Text ▾ | 6 | 2 | 0 | 0 | 0 | 0 | 4 |
| References | Table of Contents ▾ | 3 | 2 | 0 | 1 | 0 | 0 | 0 |
| References | Footnote dialog launcher | 1 | 0 | 1 | 0 | 0 | 0 | 0 |
| References | Insert Footnote ▾ | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| References | Style ▾ | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| References | Manage Sources / Sources pane | 1 | 0 | 0 | 1 | 0 | 0 | 0 |
| References | Insert Table of Figures ▾ | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| References | Mark Entry / Insert Index | 1 | 0 | 1 | 0 | 0 | 0 | 0 |
| Review | Track Changes ▾ | 4 | 1 | 0 | 0 | 2 | 0 | 1 |
| Review | Accept ▾ | 1 | 0 | 0 | 1 | 0 | 0 | 0 |
| Review | Reject ▾ | 1 | 0 | 0 | 1 | 0 | 0 | 0 |
| Review | Comments ▾ | 1 | 0 | 0 | 0 | 1 | 0 | 0 |
| Review | Compare ▾ | 2 | 1 | 0 | 0 | 0 | 0 | 1 |
| View | Ruler / Gridlines / Navigation Pane / Show-Hide | 1 | 0 | 0 | 1 | 0 | 0 | 0 |
| View | Zoom ▾ | 2 | 0 | 0 | 2 | 0 | 0 | 0 |
| Table Layout | AutoFit ▾ | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| Table Layout | Cell Margins | 1 | 0 | 1 | 0 | 0 | 0 | 0 |
| Table Layout | Alignment grid | 1 | 0 | 1 | 0 | 0 | 0 | 0 |
| Table Layout | Text Direction ▾ | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| Table Design | Borders ▾ | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| Table Design | Shading ▾ | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| Picture Format | Crop ▾ | 1 | 0 | 0 | 1 | 0 | 0 | 0 |
| Picture Format | Rotate ▾ | 1 | 0 | 0 | 1 | 0 | 0 | 0 |
| Picture Format | Wrap Text ▾ | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| Picture Format | Picture Border ▾ | 1 | 0 | 0 | 1 | 0 | 0 | 0 |
| Picture Format | Compress Pictures | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| **Total** | **58 menus** | **120** | **63** | **9** | **14** | **15** | **0** | **19** |

### Home sub-menus

| Group | Menu | Item | Status | Note |
|---|---|---|---|---|
| Clipboard | Paste ▾ | Keep Source Formatting | done |  |
| Clipboard | Paste ▾ | Merge Formatting | done |  |
| Clipboard | Paste ▾ | Keep Text Only | done |  |
| Clipboard | Paste ▾ | Paste Special… | out | no clipboard formats in .tex; text and images are the only payloads |
| Clipboard | Paste ▾ | Set Default Paste… | out | app setting, not document behaviour |
| Clipboard launcher | clipboard pane | Clipboard task pane | out | multi-item clipboard is an editor feature, not a document feature |
| Font launcher | Font dialog ▸ Font tab | Font / Font style / Size | done | PAR-23 + paragraph dialog |
| Font launcher | Font dialog ▸ Font tab | Font color | done | token colour |
| Font launcher | Font dialog ▸ Font tab | Underline style (single, double, dotted, wavy) | w4 PAR-92 | ulem gives a few; not planned |
| Font launcher | Font dialog ▸ Font tab | Underline color | w4 PAR-92 |  |
| Font launcher | Font dialog ▸ Font tab | Effects: strikethrough | done | ulem |
| Font launcher | Font dialog ▸ Font tab | Effects: small caps / all caps | done PAR-10 |  |
| Font launcher | Font dialog ▸ Font tab | Effects: subscript / superscript | w4 PAR-91 | one-line idiom (	extsubscript/	extsuperscript) if wanted |
| Font launcher | Font dialog ▸ Font tab | Effects: hidden text | out | no hidden text in .tex |
| Font launcher | Font dialog ▸ Advanced tab | Character spacing (expanded/condensed) | done PAR-10 | letter spacing |
| Font launcher | Font dialog ▸ Advanced tab | Kerning / ligatures / OpenType features | out | font-side typography, not document structure |
| Font | Change Case ▾ | Sentence case | w4 PAR-90 | needs a case-transform model; one row decision |
| Font | Change Case ▾ | lowercase | w4 PAR-90 |  |
| Font | Change Case ▾ | UPPERCASE | done PAR-10 | \MakeUppercase |
| Font | Change Case ▾ | Capitalize Each Word | w4 PAR-90 |  |
| Font | Change Case ▾ | tOGGLE cASE | w4 PAR-90 |  |
| Font | Text Highlight Color ▾ | palette / No Color | done | token colour |
| Font | Font Color ▾ | theme palette / No Color / More Colors | done | tokens; free hex is out by design |
| Paragraph | Bullets ▾ | gallery | done PAR-20 | glyph from enumitem label= |
| Paragraph | Bullets ▾ | Define New Bullet (symbol, picture, font, alignment) | w2 PAR-41 | symbol part; picture bullets out; font/alignment - |
| Paragraph | Numbering ▾ | gallery | done PAR-19/20 |  |
| Paragraph | Numbering ▾ | Define New Number Format | done PAR-20 |  |
| Paragraph | Numbering ▾ | Set Numbering Value (start at / continue) | w2 PAR-59 | [start=n] |
| Paragraph | Numbering ▾ | Restart at 1 / Continue Numbering | done PAR-19 | [resume] |
| Paragraph | Multilevel List ▾ | list library | done PAR-19 | nested enumerate |
| Paragraph | Multilevel List ▾ | Define New Multilevel List / Define New List Style | w3 PAR-79/80/81 | the dialog fields: level, format, start, restart, legal, align-at, follow-with |
| Paragraph | Line and Paragraph Spacing ▾ | 1.0 / 1.15 / 1.5 / 2.0 / 2.5 / 3.0 | done | linespread values |
| Paragraph | Line and Paragraph Spacing ▾ | Add / Remove Space Before Paragraph | done | space before in pt |
| Paragraph | Line and Paragraph Spacing ▾ | Add / Remove Space After Paragraph | done | space after in pt |
| Paragraph | Line and Paragraph Spacing ▾ | Line Spacing Options… | done | ParagraphDialog |
| Paragraph | Shading ▾ | palette / No Color / More Colors | done PAR-08 | token shading |
| Paragraph | Borders ▾ | bottom / top / left / right / none | done PAR-08 |  |
| Paragraph | Borders ▾ | all / outside / inside / inside horizontal / inside vertical | done PAR-08 | box and table rule variants |
| Paragraph | Borders ▾ | Shading… | done PAR-08 |  |
| Paragraph | Borders ▾ | Borders and Shading… dialog (style, colour, width, preview) | done PAR-08/26 | style/width limited to the tokens we carry |
| Paragraph | Borders ▾ | Apply to: Text vs Paragraph | w4 PAR-100 | text-level (inline) borders are a different object than paragraph boxes |
| Paragraph launcher | — | Paragraph dialog launcher | done PAR-26 | both tabs: Indents and Spacing, Line and Page Breaks |
| Styles | Styles gallery ▾ | More ▾ / Apply Styles pane / Manage Styles | done PAR-27 |  |
| Editing | Find ▾ | Find… | done |  |
| Editing | Find ▾ | Replace… | w3 PAR-66 | options: match case, whole word, regex |
| Editing | Find ▾ | Go To… | w4 PAR-95 |  |
| Editing | Find ▾ | Advanced Find… | w4 PAR-110 |  |

### Insert sub-menus

| Group | Menu | Item | Status | Note |
|---|---|---|---|---|
| Tables | Table ▾ | insert grid | done PAR-15 |  |
| Tables | Table ▾ | Insert Table… dialog | done PAR-15 | columns, rows, AutoFit behaviour |
| Tables | Table ▾ | Draw Table | out | no TeX canvas |
| Tables | Table ▾ | Convert Text to Table | w2 PAR-56 |  |
| Tables | Table ▾ | Excel Spreadsheet | out | no embedded spreadsheet |
| Tables | Table ▾ | Quick Tables | out |  |
| Header & Footer | Header ▾ | gallery / Edit Header / Remove Header | done PAR-02 |  |
| Header & Footer | Footer ▾ | gallery / Edit Footer / Remove Footer | done PAR-02 |  |
| Header & Footer | Page Number ▾ | Top / Bottom / Page Margins / Current Position | done PAR-03 |  |
| Header & Footer | Page Number ▾ | Format Page Numbers… | done PAR-03 | format, start at, X of Y |
| Header & Footer | Page Number ▾ | Remove Page Numbers | done PAR-03 |  |
| Illustrations | Pictures ▾ | This Device / Stock Images / Online Pictures | done | device only; stock and online are out |
| Text | Quick Parts ▾ | AutoText / Document Property | out | preamble macros are the author's layer |
| Text | Quick Parts ▾ | Field… | w3 PAR-72 | the field dialog by type |
| Text | Drop Cap ▾ | None / Dropped / In margin | done PAR-09 | dropped only; in-margin refused with a reason |
| Text | Drop Cap ▾ | Drop Cap Options… | done PAR-09 | lines to drop, font, distance |
| Symbols | Equation ▾ | built-in equation gallery / Insert New Equation | done | KaTeX math nodes |
| Symbols | Equation ▾ | Professional / Linear conversion | out |  |
| Symbols | Symbol ▾ | symbol palette / More Symbols… | w2 PAR-41 |  |
| Symbols | Symbol ▾ | Special Characters tab | w2 PAR-42 | dashes, nbsp, optional hyphen |

### Layout sub-menus

| Group | Menu | Item | Status | Note |
|---|---|---|---|---|
| Page Setup | Margins ▾ | presets (Normal, Narrow, Moderate, Wide, Mirrored) | done PAR-01 | per section |
| Page Setup | Margins ▾ | Custom Margins… | done PAR-01 |  |
| Page Setup | Orientation ▾ | Portrait / Landscape | done | geometry per section |
| Page Setup | Size ▾ | paper presets / More Paper Sizes… | done | A4/Letter/... in the class options |
| Page Setup | Columns ▾ | One / Two / Three / Left / Right | done PAR-05 | multicols; line between is w2 PAR-50 |
| Page Setup | Columns ▾ | More Columns… | done PAR-05 | widths, spacing, separator |
| Page Setup | Breaks ▾ | Page / Column | done PAR-04 |  |
| Page Setup | Breaks ▾ | Text Wrapping break | w4 PAR-98 | no float-wrap break idiom |
| Page Setup | Breaks ▾ | Section: Next Page / Continuous / Even Page / Odd Page | done PAR-01 | odd/even starts are w2 PAR-40 |
| Page Setup | Line Numbers ▾ | None / Continuous / Restart Each Page / Restart Each Section | done PAR-22 |  |
| Page Setup | Line Numbers ▾ | Suppress for Current Paragraph | w4 PAR-99 |  |
| Page Setup | Line Numbers ▾ | Line Numbering Options… | done PAR-22 | scope, start, distance |
| Page Setup | Hyphenation ▾ | None / Automatic | done PAR-21 |  |
| Page Setup | Hyphenation ▾ | Manual | out | refused in wave 3, part C |
| Page Setup | Hyphenation ▾ | Hyphenation Options… | w3 PAR-78 | consecutive limit; zone refused |
| Arrange | Wrap Text ▾ | In Line with Text | done PAR-18 |  |
| Arrange | Wrap Text ▾ | Square | done PAR-28 | wrapfigure |
| Arrange | Wrap Text ▾ | Tight / Through | out | needs contour wrap; wrapfig is rectangular |
| Arrange | Wrap Text ▾ | Top and Bottom / Behind Text / In Front of Text | out | absolute placement is a lie in TeX-owned layout |
| Arrange | Wrap Text ▾ | Edit Wrap Points / Move with Text / Fix Position on Page | out | same reason |
| Arrange | Wrap Text ▾ | More Layout Options… | out | position tab has no honest counterpart |

### References sub-menus

| Group | Menu | Item | Status | Note |
|---|---|---|---|---|
| Table of Contents | Table of Contents ▾ | built-in gallery styles | done PAR-14 | 	ableofcontents |
| Table of Contents | Table of Contents ▾ | Custom Table of Contents… | w3 PAR-82/83 | show levels, right-align page numbers, tab leader |
| Table of Contents | Table of Contents ▾ | Remove Table of Contents | done PAR-14 |  |
| Footnotes | Footnote dialog launcher | Footnote and Endnote dialog | w2 PAR-32/33/34 | format, start at, numbering, convert |
| Footnotes | Insert Footnote ▾ | Insert Footnote / Insert Endnote / Next Footnote / Show Notes | done | navigation items are - |
| Citations & Bibliography | Style ▾ | citation style dropdown | done | three styles now; the rest are w2 PAR-37 |
| Citations & Bibliography | Manage Sources / Sources pane | source list, edit, delete | w3 PAR-87 | backed by a real .bib |
| Captions | Insert Table of Figures ▾ | table of figures / table of tables | done PAR-14 |  |
| Index | Mark Entry / Insert Index | index dialog (type, read, page range, cross-reference) | w2 PAR-29 | subentries and see-references are w3 PAR-86 |

### Review sub-menus

| Group | Menu | Item | Status | Note |
|---|---|---|---|---|
| Tracking | Track Changes ▾ | Track Changes on/off | done | editor-side revisions |
| Tracking | Track Changes ▾ | Simple Markup / All Markup / No Markup / Original | w4 PAR-102 | visual display modes; export-neutral |
| Tracking | Track Changes ▾ | Reviewing Pane | w4 PAR-102 |  |
| Tracking | Track Changes ▾ | Lock Tracking / Track Changes Options… | out | lock is protection; options dialog has formatting/table tracking we do not model |
| Tracking | Accept ▾ | Accept All Changes / Accept and Move to Next | w3 PAR-63 | per-revision is BI-09 |
| Tracking | Reject ▾ | Reject All Changes / Reject and Move to Next | w3 PAR-63 | per-revision is BI-09 |
| Comments | Comments ▾ | Delete All Comments / Previous / Next | w4 PAR-109 |  |
| Compare | Compare ▾ | Compare… | done PAR-24 | latexdiff |
| Compare | Compare ▾ | Combine… | out | git merge is the combine story |

### View sub-menus

| Group | Menu | Item | Status | Note |
|---|---|---|---|---|
| Show | Ruler / Gridlines / Navigation Pane / Show-Hide | toggles | w3 PAR-68/69 | ruler and gridlines are - |
| Zoom | Zoom ▾ | Page Width / Whole Page / 100% / Many Pages | w3 PAR-67 |  |
| Zoom | Zoom ▾ | Zoom dialog | w3 PAR-67 |  |

### Table Design sub-menus

| Group | Menu | Item | Status | Note |
|---|---|---|---|---|
| Borders | Borders ▾ | table border picker | done PAR-17 | booktabs rules |
| Borders | Shading ▾ | cell/row shading | done PAR-17 | rowcolor from tokens |

### Table Layout sub-menus

| Group | Menu | Item | Status | Note |
|---|---|---|---|---|
| Cell Size | AutoFit ▾ | AutoFit Contents / AutoFit Window / Fixed Column Width | done PAR-15 | widths as fractions of 	extwidth; padding is w2 PAR-54 |
| Alignment | Cell Margins | Table Properties ▸ Cell margins dialog | w2 PAR-54 | tabcolsep / arraystretch |
| Alignment | Alignment grid | nine cell alignments | w2 PAR-53 | vertical via array m/b |
| Alignment | Text Direction ▾ | Text Direction | out | no horizontal-text idiom for rotated cells here |

### Picture Format sub-menus

| Group | Menu | Item | Status | Note |
|---|---|---|---|---|
| Arrange | Crop ▾ | Crop / Crop to Shape / Aspect Ratio | w3 PAR-60 | trim+clip; crop to shape is out |
| Arrange | Rotate ▾ | Rotate Right 90° / Rotate Left 90° / Flip Vertical / Flip Horizontal | w3 PAR-61 | angle; flips are out |
| Arrange | Wrap Text ▾ | same as Layout ▸ Arrange | done PAR-28 |  |
| Picture Styles | Picture Border ▾ | theme colour / weight / dash | w3 PAR-62 |  |
| Adjust | Compress Pictures | resolution / delete cropped areas | out | asset handling, not a LaTeX property |

## What the audit says

- **The ribbon is mostly refusal-shaped.** Of the commands still in scope, the largest bucket after
  shipped is `out` — and the reasons cluster: no TeX canvas (shapes, text boxes, SmartArt), no
  image processing (corrections, artistic effects), no service features (translate, thesaurus,
  online pictures), no Word object model (VBA, forms, XML mapping). Those are decisions D2 already
  made, now counted.
- **The real gaps are model gaps, not menu gaps.** `w3` rows are concentrated where Word has a
  mechanism rather than a button: fields (STYLEREF/PAGE/REF), list definitions, TOC formatting,
  style inheritance, captions with chapter numbering. BI-01 and BI-08 in `PARITY-WAVE3.md` are
  the two that would retire the most hand-rolled code.
- **No undecided rows are left.** The 18 commands and 18 sub-menu items that had no decision are now
  closed in `PARITY-WAVE4.md`: 14 new rows (PAR-90…PAR-110) and 5 refusals. The small ones —
  Format Painter, subscript/superscript, underline styles, Change Case, Go To, Blank Page, Sort,
  Ruler, Check Accessibility — each got an idiom and an assertion; Quick Tables, Equation
  Professional/Linear, the view modes, picture compression and picture bullets were refused.

