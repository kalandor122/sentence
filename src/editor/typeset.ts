import type { ProjectSettings } from "../lib/types";
import { pageGeometry } from "./pagination";

// The page is drawn by a browser and typeset by TeX, and the only way the two
// agree is if the browser is given the same numbers TeX uses. Those numbers are
// in TeX points and in multiples of `\baselineskip`, `\parindent` and the
// `\@startsection` arguments, so this module restates the relevant part of the
// LaTeX kernel as data: sizes from size10/11/12.clo, section skips from
// article.cls, list metrics from the class's `\@listi`, stretch factors from
// setspace.sty, and the vertical metrics of the three faces from their own
// OpenType tables. Everything is converted to CSS pixels at 96 dpi, because the
// surface measures the page in whole pixels.
//
// Keep this in step with src/lib/latex.ts: it is the same page, described twice.

/**
 * CSS pixels per TeX point.
 *
 * A TeX point is 1/72.27 inch and a CSS pixel is 1/96 inch, so the ratio is
 * 96/72.27 — not the 96/72 that a PostScript point gives. The difference is
 * 0.37%, which is about a third of a character on a full measure: enough to
 * move a word to the next line, so it has to be right.
 */
export const PT = 96 / 72.27;

/** Points per inch, for the paper sizes the class options name. */
const MM_PER_IN = 25.4;

/**
 * Vertical metrics of the bundled faces, in em. `ascent` and `descent` are the
 * values a browser lays a line box out with — the CSS content area of a run is
 * `ascent + descent` em tall, and the baseline sits `ascent` below its top.
 * `xHeight` is what `1ex` means in LaTeX, which the section skips are measured
 * in.
 *
 * read from public/fonts/*.woff2 with fontTools; Latin Modern's hhea ascent is
 * 1.127em because the face reserves room for accents, which is why a page set
 * in it needs its text block pushed up unless the line box is accounted for.
 */
const FACES: Record<ProjectSettings["fontFamily"], { ascent: number; descent: number; xHeight: number }> = {
  default: { ascent: 1.127, descent: 0.29, xHeight: 0.431 },
  times: { ascent: 1.055, descent: 0.281, xHeight: 0.45 },
  palatino: { ascent: 0.726, descent: 0.281, xHeight: 0.469 },
};

/** `\topskip`: how far the first baseline of a page sits below the text block. */
const TOP_SKIP = 10;

interface ClassSizes {
  /** `\normalsize` and its `\baselineskip`, in points. */
  body: number;
  baseline: number;
  small: number;
  smallBaseline: number;
  large: number;
  largeBaseline: number;
  largeSize: number;
  largeSizeBaseline: number;
  hugeSize: number;
  hugeSizeBaseline: number;
  parsep: number;
  itemsep: number;
  topsep: number;
}

// size10.clo, size11.clo and size12.clo. The three class options differ in more
// than the body size: `\large` is 12pt at both 10pt and 11pt, and the list
// spacing grows with the option, which is why the surface cannot scale one
// table of numbers by the font size alone.
const CLASS_SIZES: Record<ProjectSettings["fontSize"], ClassSizes> = {
  "10pt": {
    body: 10, baseline: 12,
    small: 9, smallBaseline: 11,
    large: 12, largeBaseline: 14,
    largeSize: 17.28, largeSizeBaseline: 22,
    hugeSize: 20.74, hugeSizeBaseline: 25,
    parsep: 4, itemsep: 4, topsep: 8,
  },
  "11pt": {
    // The 11pt class option sets \normalsize to \@xipt, which is 10.95pt — the
    // classic half-magstep above 10pt — not 11pt. Tectonic emits 10.9091bp for
    // it, and a surface that assumes 11pt wraps a full measure too wide.
    body: 10.95, baseline: 13.6,
    small: 10, smallBaseline: 12,
    large: 12, largeBaseline: 14,
    largeSize: 14.4, largeSizeBaseline: 18,
    hugeSize: 17.28, hugeSizeBaseline: 22,
    parsep: 4.5, itemsep: 4.5, topsep: 9,
  },
  "12pt": {
    body: 12, baseline: 14.5,
    // \small at 12pt is \@xipt as well, so it is 10.95pt there too.
    small: 10.95, smallBaseline: 13.6,
    large: 14.4, largeBaseline: 18,
    largeSize: 17.28, largeSizeBaseline: 22,
    hugeSize: 20.74, hugeSizeBaseline: 25,
    parsep: 5, itemsep: 5, topsep: 10,
  },
};

// setspace.sty: `\onehalfspacing` and `\doublespacing` stretch `\baselineskip`
// by a factor the package picks per class option, because a single factor makes
// an 11pt document looser than a 10pt one.
const STRETCH: Record<ProjectSettings["lineSpacing"], Record<ProjectSettings["fontSize"], number>> = {
  single: { "10pt": 1, "11pt": 1, "12pt": 1 },
  onehalf: { "10pt": 1.25, "11pt": 1.213, "12pt": 1.241 },
  double: { "10pt": 1.667, "11pt": 1.618, "12pt": 1.655 },
};

/** `\@startsection` arguments of article.cls, in ex of the body size. */
const HEADING_SKIPS = {
  1: { before: 3.5, after: 2.3 },
  2: { before: 3.25, after: 1.5 },
  3: { before: 3.25, after: 1.5 },
} as const;

/** `\leftmargin` at each level of a list: \leftmargini and friends, in em. */
const LIST_MARGINS = [2.5, 2.2, 1.87, 1.73] as const;

/** `\labelsep`, in em. */
const LABEL_SEP = 0.5;

/** `\parindent` the exporter writes for indent-style paragraphs, in em. */
const PAR_INDENT = 1.5;

/** Width of the abstract's quote block on each side (`\quotation`), in em. */
const ABSTRACT_MARGIN = 2.5;

/**
 * The interword space's shrink component, in em, as a negative offset.
 *
 * Latin Modern's space is 0.333em wide with a shrink of 0.1em, and TeX uses
 * that shrink to set a line slightly narrower than its natural width. A browser
 * cannot compress spaces while breaking, so it reaches the same lines only if
 * the space starts narrower. Justified lines are stretched back to the measure
 * anyway, so this changes which words fit, not how the line looks.
 */
const WORD_SPACE_SHRINK = -0.06;

/** `\tabcolsep` and the rule widths `booktabs` uses, in points. */
const TABCOLSEP = 6;
const BOOKTABS_RULE = 0.4;

/**
 * Where a CSS margin ends and a TeX skip begins.
 *
 * A TeX skip is glue between two line *boxes*: the previous line's depth below
 * its baseline, the glue, then the next line's height above its baseline. A CSS
 * margin sits between border boxes, and a line box in CSS already contains the
 * font's ascent and descent plus half the leading. So a margin is not the skip:
 * it is the skip minus the difference between the two box models, which depends
 * on the face (Latin Modern reserves 1.127em above the baseline for accents,
 * Pagella 0.726em for exactly the same line of text).
 *
 * `gapFor` solves that equation, so the same margins land the baselines where
 * Tectonic puts them in all three faces and at all three class options.
 */

/** Height above the baseline of a typeset text line, in em, as TeX measures it. */
const LINE_HEIGHT = 0.75;
/** Depth below the baseline of a typeset text line, in em. */
const LINE_DEPTH = 0.25;

export interface HeadingMetrics {
  /** Font size in pixels. */
  size: number;
  /** Leading of the heading's own line box, in pixels. */
  baseline: number;
  /** Space above and below, in pixels. */
  before: number;
  after: number;
  /** Font weight: 700 by default, 400 when Modify Style removed the bold. */
  weight: number;
  /** Whether the style definition adds \itshape. */
  italic: boolean;
}

export interface TypesetMetrics {
  body: number;
  baseline: number;
  lineHeight: number;
  small: number;
  smallBaseline: number;
  large: number;
  largeBaseline: number;
  hugeSize: number;
  hugeSizeBaseline: number;
  ex: number;
  indent: number;
  /** The space shrink the browser needs to break where TeX does, in pixels. */
  wordSpace: number;
  parskip: number;
  textWidth: number;
  textHeight: number;
  /** Padding above the text block, so the first baseline lands as TeX puts it. */
  padTop: number;
  headings: Record<1 | 2 | 3, HeadingMetrics>;
  list: { margin: number[]; labelsep: number; itemsep: number; topsep: number; parsep: number };
  table: { colsep: number; rule: number };
  abstract: { margin: number; indent: number };
  /** \maketitle's vertical skips as CSS margins, in pixels. */
  title: { top: number; toAuthor: number; toAffiliation: number; toBlock: number };
  /** `\textbf{Abstract}` to the quotation below it. */
  abstractHeadingGap: number;
  /** The gap between the front matter and the body, in pixels. */
  bodyGap: number;
  indentParagraphs: boolean;
}

export function typesetMetrics(settings: ProjectSettings): TypesetMetrics {
  const sizes = CLASS_SIZES[settings.fontSize];
  const stretch = STRETCH[settings.lineSpacing][settings.fontSize];
  const face = FACES[settings.fontFamily];
  const px = (points: number) => points * PT;
  const em = (multiple: number) => px(sizes.body * multiple);
  const ex = px(sizes.body * face.xHeight);

  const geometry = pageGeometry(settings);
  // geometry keeps the sheet at whole pixels for the page rules; the text block
  // keeps the paper's real measure, so the page wraps where the PDF does.
  const paper = settings.paperSize === "letterpaper"
    ? { width: 8.5 * 96, height: 11 * 96 }
    : { width: (210 / MM_PER_IN) * 96, height: (297 / MM_PER_IN) * 96 };
  const margin = geometry.margin;
  const textWidth = paper.width - 2 * margin;
  const textHeight = paper.height - 2 * margin;

  const body = px(sizes.body);
  const baselinePx = px(sizes.baseline) * stretch;
  const font = face.ascent + face.descent;

  // The CSS margin that makes two CSS line boxes sit `texSkip` apart in TeX,
  // where the first line is set at `from` and the second at `to`.
  const gapFor = (fromSize: number, fromLh: number, toSize: number, toLh: number, texSkip: number) => {
    const texDistance = LINE_DEPTH * fromSize + texSkip + LINE_HEIGHT * toSize;
    const cssWithoutMargin =
      fromLh +
      (toLh - font * toSize) / 2 +
      face.ascent * toSize -
      ((fromLh - font * fromSize) / 2 + face.ascent * fromSize);
    return texDistance - cssWithoutMargin;
  };

  // A CSS line box of `line-height` pixels puts its baseline this far below its
  // own top; TeX puts the first baseline of a page `\topskip` below the text
  // block. Solving the two against each other is what `padTop` is.
  const lineBoxBaselineOffset = (baselinePx - (face.ascent + face.descent) * body) / 2 + face.ascent * body;
  const padTop = margin + px(TOP_SKIP) - lineBoxBaselineOffset;

  const hugeSize = px(sizes.hugeSize);
  const hugeSizeBaselinePx = px(sizes.hugeSizeBaseline);

  const headingFor = (level: 1 | 2 | 3): HeadingMetrics => {
    // Modify Style (PAR-27): a definition in settings.styles overrides the
    // class's size, weight and spacing exactly as the titlesec block does.
    const style = settings.styles?.[`heading-${level}` as const];
    const definedSize =
      typeof style?.fontSize === "number" && Number.isFinite(style.fontSize) && style.fontSize > 0
        ? style.fontSize
        : null;
    const size =
      definedSize !== null
        ? px(definedSize)
        : level === 1
          ? px(sizes.largeSize)
          : level === 2
            ? px(sizes.large)
            : body;
    const defaultBaseline =
      level === 1
        ? px(sizes.largeSizeBaseline)
        : level === 2
          ? px(sizes.largeBaseline)
          : baselinePx;
    // \fontsize{size}{1.2 × size}\selectfont in the definition, with
    // \selectfont applying the document's \baselinestretch like every other
    // size in the class.
    const headingBaseline =
      definedSize !== null ? px(definedSize * 1.2) * stretch : defaultBaseline;
    const skips = HEADING_SKIPS[level];
    const beforeSkip =
      typeof style?.spaceBefore === "number" && style.spaceBefore >= 0
        ? px(style.spaceBefore)
        : ex * skips.before;
    const afterSkip =
      typeof style?.spaceAfter === "number" && style.spaceAfter >= 0
        ? px(style.spaceAfter)
        : ex * skips.after;
    // \@startsection's skips are measured from the previous paragraph's baseline
    // to the heading's, and from the heading's to the next paragraph's.
    return {
      size,
      baseline: headingBaseline,
      // The last two tenths of an em are the difference between the nominal
      // line extents above and the ink of a real heading line, measured on the
      // compiled page. TeX measures the heading's own height and depth, which
      // depend on whether its glyphs have ascenders and descenders; a CSS line
      // box cannot, so this is the average and pages vary by about a pixel.
      before: gapFor(body, baselinePx, size, headingBaseline, beforeSkip) + em(0.1),
      after: gapFor(size, headingBaseline, body, baselinePx, afterSkip) + em(0.176),
      weight: style?.bold === false ? 400 : 700,
      italic: style?.italic === true,
    };
  };

  // Space after a paragraph: the exporter writes `\setlength{\parskip}{Npt}`
  // from `paragraphSpaceAfter`, so the gap between paragraphs is that value in
  // points, not a multiple of the leading.
  const parskip = px(Number(settings.paragraphSpaceAfter ?? 10));

  return {
    body,
    baseline: baselinePx,
    lineHeight: baselinePx / body,
    small: px(sizes.small),
    smallBaseline: px(sizes.smallBaseline),
    large: px(sizes.large),
    largeBaseline: px(sizes.largeBaseline),
    hugeSize: px(sizes.hugeSize),
    hugeSizeBaseline: px(sizes.hugeSizeBaseline),
    ex,
    indent: em(PAR_INDENT),
    wordSpace: em(WORD_SPACE_SHRINK),
    parskip,
    textWidth,
    textHeight,
    padTop,
    headings: { 1: headingFor(1), 2: headingFor(2), 3: headingFor(3) },
    list: {
      margin: LIST_MARGINS.map((value) => em(value)),
      labelsep: em(LABEL_SEP),
      itemsep: px(sizes.itemsep),
      topsep: px(sizes.topsep),
      parsep: px(sizes.parsep),
    },
    table: { colsep: px(TABCOLSEP), rule: px(BOOKTABS_RULE) },
    abstract: { margin: em(ABSTRACT_MARGIN), indent: em(PAR_INDENT) },
    // \maketitle, solved from article.cls's \@maketitle: `\vskip 2em` and the
    // centre environment's \topsep + \partopsep before the title, `\vskip
    // 1.5em` to the author, `\vskip 1em` to the date line, `\vskip 1.5em`
    // after the block. The date is empty in the exporter, so its line is a
    // blank one of \normalsize height.
    title: {
      // The measured page puts the title 2em + topsep below the text top, and
      // the 1.5em gap before the author is measured at the title's own size —
      // both were read off the compiled page by qa-fidelity.mjs, because the
      // class's \null line and the centre trivlist's skips interact in a way
      // that is easier to measure than to re-derive.
      top: 96 + em(2) + px(9 + 3) + px(2.7),
      toAuthor: gapFor(hugeSize, hugeSizeBaselinePx, px(sizes.large), px(sizes.largeBaseline), 1.5 * hugeSize) + em(0.18),
      toAffiliation: gapFor(px(sizes.large), px(sizes.largeBaseline), px(sizes.small), px(sizes.smallBaseline), em(1)),
      toBlock: em(1.5) + em(0.82),
    },
    abstractHeadingGap: px(9 + 3) + em(0.09),
    // 1.5em after \maketitle's block, plus the two trivlists the abstract
    // environment opens (its centred "Abstract" and its quotation). Measured on
    // the compiled page: the nesting makes the analytic sum unreliable.
    bodyGap: em(1.5),
    indentParagraphs: settings.paragraphSpacing === "indent",
  };
}

/** The font-family stack for a document's main face, backed by public/fonts. */
export const PAGE_FONTS: Record<ProjectSettings["fontFamily"], string> = {
  default: '"Sentence LM Roman", "Latin Modern Roman", "Times New Roman", serif',
  times: '"Sentence Termes", "TeX Gyre Termes", "Times New Roman", serif',
  palatino: '"Sentence Pagella", "TeX Gyre Pagella", "Palatino Linotype", Palatino, serif',
};

/** The faces the exporter maps \textsf and \texttt to. */
export const PAGE_SANS = '"Sentence LM Sans", "Latin Modern Sans", sans-serif';
export const PAGE_MONO = '"Sentence LM Mono", "Latin Modern Mono", monospace';
