import { Mark, mergeAttributes } from "@tiptap/core";
import { FONT_CSS, SIZE_PX } from "../lib/textStyles";

function stringAttr(attributes: Record<string, unknown> | undefined, name: string): string {
  const value = attributes?.[name];
  return typeof value === "string" ? value : "";
}

export const FontFamilyMark = Mark.create({
  name: "fontFamily",

  addAttributes() {
    return {
      family: { default: null },
    };
  },

  parseHTML() {
    return [
      {
        tag: "span[data-font-family]",
        getAttrs: (element) => ({
          family: element.getAttribute("data-font-family"),
        }),
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const family = stringAttr(HTMLAttributes, "family");
    const css = FONT_CSS[family] ?? "";
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        "data-font-family": family,
        style: css ? `font-family: ${css}` : "",
      }),
      0,
    ];
  },
});

export const FontSizeMark = Mark.create({
  name: "fontSize",

  addAttributes() {
    return {
      size: { default: null },
    };
  },

  parseHTML() {
    return [
      {
        tag: "span[data-font-size]",
        getAttrs: (element) => ({
          size: element.getAttribute("data-font-size"),
        }),
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const size = stringAttr(HTMLAttributes, "size");
    const px = SIZE_PX[size] ?? "";
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        "data-font-size": size,
        style: px ? `font-size: ${px}` : "",
      }),
      0,
    ];
  },
});

export const ColorMark = Mark.create({
  name: "color",

  addAttributes() {
    return {
      color: { default: null },
    };
  },

  parseHTML() {
    return [
      {
        tag: "span[data-text-color]",
        getAttrs: (element) => ({
          color: element.getAttribute("data-text-color"),
        }),
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const color = stringAttr(HTMLAttributes, "color");
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        "data-text-color": color,
        style: color ? `color: ${color}` : "",
      }),
      0,
    ];
  },
});

// Word's Font ▸ Effects: run-level casing and tracking. Each one maps onto the
// LaTeX command that prints it, and the editor shows the same shape the PDF
// will.
export const SmallCapsMark = Mark.create({
  name: "smallCaps",

  parseHTML() {
    return [{ tag: "span[data-small-caps]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        "data-small-caps": "",
        style: "font-variant: small-caps",
      }),
      0,
    ];
  },
});

export const AllCapsMark = Mark.create({
  name: "allCaps",

  parseHTML() {
    return [{ tag: "span[data-all-caps]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        "data-all-caps": "",
        style: "text-transform: uppercase",
      }),
      0,
    ];
  },
});

// The amount is thousandths of an em, as \textls and microtype count it; the
// default is Word-like light tracking.
function letterSpacingEm(attributes: Record<string, unknown> | undefined): number {
  const amount = Number.parseInt(stringAttr(attributes, "amount"), 10);
  return Number.isFinite(amount) ? amount / 1000 : 0.1;
}

export const LetterSpacingMark = Mark.create({
  name: "letterSpacing",

  addAttributes() {
    return {
      amount: { default: null },
    };
  },

  parseHTML() {
    return [
      {
        tag: "span[data-letter-spacing]",
        getAttrs: (element) => ({
          amount: element.getAttribute("data-letter-spacing") || null,
        }),
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const amount = stringAttr(HTMLAttributes, "amount");
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        "data-letter-spacing": amount,
        style: `letter-spacing: ${letterSpacingEm(HTMLAttributes)}em`,
      }),
      0,
    ];
  },
});

export const HighlightMark = Mark.create({
  name: "highlight",

  addAttributes() {
    return {
      color: { default: null },
    };
  },

  parseHTML() {
    return [
      {
        tag: "span[data-text-highlight]",
        getAttrs: (element) => ({
          color: element.getAttribute("data-text-highlight"),
        }),
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const color = stringAttr(HTMLAttributes, "color");
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        "data-text-highlight": color,
        style: color ? `background-color: ${color}` : "",
      }),
      0,
    ];
  },
});
