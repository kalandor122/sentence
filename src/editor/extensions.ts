import { Extension, Mark, Node, mergeAttributes } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import type { DOMOutputSpec, Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { formatDateField } from "../lib/dateField";
import { pictureRotation } from "../lib/latex";
import {
  pictureBorderColorOption,
  pictureBorderStyle,
  pictureBorderWidthValue,
} from "../lib/pictureBorder";
import type { ProjectSettings } from "../lib/types";
import { endnoteNodeView, footnoteNodeView } from "./Footnote";
import { katexNodeView } from "./KatexMath";
import {
  LIST_COMPILE_NOTE,
  listEmptyText,
  listEntries,
  listNodeView,
  listTitle,
  type ListKind,
} from "./ListBlock";
import {
  TOC_COMPILE_NOTE,
  tocEntries,
  tocNodeView,
  tocPageBreakElement,
  tocPreviewElement,
  tocTitle,
  titleHeading,
} from "./TocBlock";

const generatedTocKey = new PluginKey("sentenceGeneratedToc");
export const sectionBreakPlacementKey = new PluginKey("sentenceSectionBreakPlacement");

function stringAttribute(node: { attrs?: Record<string, unknown> }, name: string): string {
  const value = node.attrs?.[name];
  return typeof value === "string" ? value : "";
}

// A crop offset is a positive number of big points; absent, zero and junk all
// mean "no crop on this side", so an HTML reload never fabricates one.
function cropAttribute(element: HTMLElement, name: string): number | null {
  const value = element.getAttribute(name);
  const offset = value === null ? NaN : Number(value);
  return Number.isFinite(offset) && offset > 0 ? offset : null;
}

// A paragraph can carry one gallery style beyond Normal. "caption" is the only
// value the model holds today: it exports \captionof{figure} and reads back to
// the same paragraph. The attribute lives on the node so the next visual edit
// does not drop it before the LaTeX is regenerated.
export const ParagraphStyle = Extension.create({
  name: "paragraphStyle",

  addGlobalAttributes() {
    return [
      {
        types: ["paragraph"],
        attributes: {
          style: {
            default: null,
            parseHTML: (element) => element.getAttribute("data-style"),
            renderHTML: (attributes) =>
              attributes.style ? { "data-style": attributes.style } : {},
          },
        },
      },
    ];
  },
});

// A section label (`\label{sec:intro}`) is metadata for \ref, not heading text.
// Keeping it on the heading node means the next visual edit does not drop it
// before the LaTeX is regenerated. The same goes for the star in
// `\section*{...}`: it marks the heading unnumbered, so it has to survive the
// editor's node schema or the next export silently numbers it. The optional
// short title of `\section[Short]{Title}` is table-of-contents metadata and
// round-trips the same way.
export const HeadingLabel = Extension.create({
  name: "headingLabel",

  addGlobalAttributes() {
    return [
      {
        types: ["heading"],
        attributes: {
          label: {
            default: null,
            parseHTML: (element) => element.getAttribute("data-label"),
            renderHTML: (attributes) =>
              attributes.label ? { "data-label": attributes.label } : {},
          },
          shortTitle: {
            default: null,
            parseHTML: (element) => element.getAttribute("data-short-title"),
            renderHTML: (attributes) =>
              attributes.shortTitle !== null && attributes.shortTitle !== undefined
                ? { "data-short-title": attributes.shortTitle }
                : {},
          },
          unnumbered: {
            default: false,
            parseHTML: (element) => element.hasAttribute("data-unnumbered"),
            renderHTML: (attributes) =>
              attributes.unnumbered ? { "data-unnumbered": "" } : {},
          },
        },
      },
    ];
  },
});

// A numbered list can continue the previous list's numbering instead of
// restarting at 1 (Word's "Continue Numbering"). The flag lives on the
// orderedList node so a visual edit does not drop it before the LaTeX is
// regenerated; documentToLatex writes it as enumitem's [resume].
export const ListResume = Extension.create({
  name: "listResume",

  addGlobalAttributes() {
    return [
      {
        types: ["orderedList"],
        attributes: {
          resume: {
            default: false,
            parseHTML: (element) => element.hasAttribute("data-resume"),
            renderHTML: (attributes) =>
              attributes.resume ? { "data-resume": "" } : {},
          },
        },
      },
    ];
  },
});

// Ctrl+Alt+1/2/3 switch the view (Visual, LaTeX, Split) and the ribbon and
// status bar advertise them. StarterKit's heading extension binds the same
// keys to setHeading, so pressing one both switched the view and turned the
// block under the caret into a section. Claim them ahead of that keymap; the
// heading level is still available from the style menu.
export const ViewModeShortcuts = Extension.create({
  name: "viewModeShortcuts",
  priority: 200,

  addKeyboardShortcuts() {
    return {
      "Mod-Alt-1": () => true,
      "Mod-Alt-2": () => true,
      "Mod-Alt-3": () => true,
    };
  },
});

export const ProjectImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      path: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-path"),
        renderHTML: (attributes) =>
          attributes.path ? { "data-path": attributes.path } : {},
      },
      // The caption is what the PDF shows under the figure. Keeping it apart
      // from the alt text means a dropped file name never becomes a caption.
      caption: {
        default: "",
        parseHTML: (element) =>
          element.closest("figure")?.querySelector("figcaption")?.textContent ?? "",
        // The node renders its own <figcaption>; do not duplicate the text as
        // an attribute on the <img>.
        renderHTML: () => ({}),
      },
      // A figure's \label is the target a \ref points at. It rides on the image
      // node so a visual edit does not drop the reference before the next
      // export.
      label: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-label"),
        renderHTML: (attributes) =>
          attributes.label ? { "data-label": attributes.label } : {},
      },
      // The printed caption word ("Figure", "Ábra"): the caption package's
      // `name` option. Empty keeps the class default. Different from `label`,
      // which is the \label anchor and never prints.
      captionLabel: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-caption-label") ?? "",
        renderHTML: (attributes) =>
          attributes.captionLabel ? { "data-caption-label": attributes.captionLabel } : {},
      },
      // A source or credit line printed in small type under the float
      // ("Source: own research"). It is separate from the caption: Word has no
      // field for it, journals expect it, and it must survive the round trip.
      source: {
        default: "",
        parseHTML: (element) =>
          element.getAttribute("data-source") ??
          element.closest("figure")?.querySelector(".figure-source")?.textContent ??
          "",
        renderHTML: (attributes) =>
          attributes.source ? { "data-source": attributes.source } : {},
      },
      // The file's own pixel size, measured when it is inserted. The LaTeX
      // export prints the image at that size instead of guessing a width.
      naturalWidth: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-natural-width"),
        renderHTML: (attributes) =>
          attributes.naturalWidth ? { "data-natural-width": attributes.naturalWidth } : {},
      },
      naturalHeight: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-natural-height"),
        renderHTML: (attributes) =>
          attributes.naturalHeight ? { "data-natural-height": attributes.naturalHeight } : {},
      },
      // The side the wrapfigure sits on; empty means the figure is a plain
      // float. The width is the wrap box as a fraction of \textwidth.
      wrap: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-wrap") ?? "",
        renderHTML: (attributes) =>
          attributes.wrap === "left" || attributes.wrap === "right"
            ? { "data-wrap": attributes.wrap }
            : {},
      },
      wrapWidth: {
        default: null,
        parseHTML: (element) => {
          const value = Number(element.getAttribute("data-wrap-width"));
          return Number.isFinite(value) && value > 0 ? value : null;
        },
        renderHTML: (attributes) =>
          attributes.wrapWidth ? { "data-wrap-width": attributes.wrapWidth } : {},
      },
      // A figure floats by default. "In line with text" (Word's wrapping
      // choice) pins it where it sits; the exporter writes that as float's [H].
      placement: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-figure-placement"),
        renderHTML: (attributes) =>
          attributes.placement === "inline" ? { "data-figure-placement": "inline" } : {},
      },
      // A width the user picked, as a fraction of the text block. Without one
      // the exporter prints the picture at its own size.
      widthFraction: {
        default: null,
        parseHTML: (element) => {
          const value = element.getAttribute("data-figure-width");
          const fraction = value === null ? NaN : Number(value);
          // The model stores a number; an HTML reload must not turn it into a
          // string the exporter then has to coerce.
          return Number.isFinite(fraction) ? fraction : null;
        },
        renderHTML: (attributes) =>
          attributes.widthFraction !== null && attributes.widthFraction !== undefined
            ? { "data-figure-width": String(attributes.widthFraction) }
            : {},
      },
      // The crop rectangle's offsets from the picture's edges, in big points
      // (the unit \includegraphics trim uses). The toolbar edits them as
      // percentages of the picture's own size.
      cropLeft: {
        default: null,
        parseHTML: (element) => cropAttribute(element, "data-crop-left"),
        renderHTML: (attributes) =>
          attributes.cropLeft ? { "data-crop-left": String(attributes.cropLeft) } : {},
      },
      cropTop: {
        default: null,
        parseHTML: (element) => cropAttribute(element, "data-crop-top"),
        renderHTML: (attributes) =>
          attributes.cropTop ? { "data-crop-top": String(attributes.cropTop) } : {},
      },
      cropRight: {
        default: null,
        parseHTML: (element) => cropAttribute(element, "data-crop-right"),
        renderHTML: (attributes) =>
          attributes.cropRight ? { "data-crop-right": String(attributes.cropRight) } : {},
      },
      cropBottom: {
        default: null,
        parseHTML: (element) => cropAttribute(element, "data-crop-bottom"),
        renderHTML: (attributes) =>
          attributes.cropBottom ? { "data-crop-bottom": String(attributes.cropBottom) } : {},
      },
      // How far the picture turns in the PDF, in degrees, written as graphicx's
      // angle=. An upright picture stores null and renders no attribute.
      rotation: {
        default: null,
        parseHTML: (element) =>
          pictureRotation(element.getAttribute("data-figure-rotation")),
        renderHTML: (attributes) => {
          const rotation = pictureRotation(attributes.rotation);
          return rotation === null ? {} : { "data-figure-rotation": String(rotation) };
        },
      },
      // A picture border is a width in points and a design-token colour. Both
      // ride on the image node so the next export writes the same \fbox frame;
      // no width means no border and renders the plain picture.
      borderWidth: {
        default: null,
        parseHTML: (element) => {
          const value = Number(element.getAttribute("data-border-width"));
          return Number.isFinite(value) && value > 0 ? value : null;
        },
        renderHTML: (attributes) => {
          const width = pictureBorderWidthValue(attributes.borderWidth);
          return width === null ? {} : { "data-border-width": String(width) };
        },
      },
      borderColor: {
        default: null,
        parseHTML: (element) => {
          const option = pictureBorderColorOption(element.getAttribute("data-border-color"));
          return option ? option.key : null;
        },
        renderHTML: (attributes) => {
          const option = pictureBorderColorOption(attributes.borderColor);
          return option ? { "data-border-color": option.key } : {};
        },
      },
    };
  },

  // A standalone image is a figure so the caption that will be exported as
  // \caption is visible under it while editing.
  renderHTML({ node, HTMLAttributes }) {
    const caption = stringAttribute(node, "caption");
    // The page previews a chosen fraction of the text block, so a half-width
    // figure looks on screen the way it prints.
    const rawWidth = node.attrs.widthFraction;
    const fraction =
      typeof rawWidth === "number" ? rawWidth : typeof rawWidth === "string" ? Number(rawWidth) : NaN;
    const styles: string[] = [];
    if (Number.isFinite(fraction) && fraction > 0 && fraction <= 1) {
      styles.push(`width: ${fraction * 100}%`);
    }
    const border = pictureBorderStyle(node.attrs.borderWidth, node.attrs.borderColor);
    if (border) {
      styles.push(
        `border-width: ${border.width}pt; border-style: solid; border-color: ${border.color.css}`,
      );
    }
    const sized =
      styles.length > 0 ? { ...HTMLAttributes, style: styles.join("; ") } : HTMLAttributes;
    const image: DOMOutputSpec = ["img", sized];
    const source = stringAttribute(node, "source");
    const children: DOMOutputSpec[] = [image];
    if (caption) children.push(["figcaption", {}, caption]);
    if (source) children.push(["div", { class: "figure-source" }, source]);
    return ["figure", { class: "figure-block" }, ...children];
  },

  parseHTML() {
    return [{ tag: "img[src]:not([data-inline-image])" }];
  },
});

// An image dropped into a text block stays inside that block. The block image
// above remains available for standalone figures.
export const InlineProjectImage = ProjectImage.extend({
  name: "inlineImage",
  inline: true,
  group: "inline",
  atom: true,
  selectable: true,

  parseHTML() {
    return [{ tag: "img[data-inline-image][src]" }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const border = pictureBorderStyle(node.attrs.borderWidth, node.attrs.borderColor);
    return [
      "img",
      mergeAttributes(
        HTMLAttributes,
        {
          "data-inline-image": "",
          class: "inline-image",
        },
        border
          ? {
              style: `border-width: ${border.width}pt; border-style: solid; border-color: ${border.color.css}`,
            }
          : {},
      ),
    ];
  },
});

export const MathInline = Node.create({
  name: "mathInline",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      latex: { default: "" },
    };
  },

  addNodeView() {
    return katexNodeView();
  },

  parseHTML() {
    return [
      {
        tag: "span[data-math-inline]",
        getAttrs: (element) => ({
          latex: element.getAttribute("data-latex") ?? element.textContent ?? "",
        }),
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const latex = stringAttribute({ attrs: HTMLAttributes }, "latex");
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        "data-math-inline": "",
        "data-latex": latex,
        class: "math-inline",
        title: latex,
      }),
      latex,
    ];
  },
});

export const MathBlock = Node.create({
  name: "mathBlock",
  group: "block",
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      latex: { default: "" },
      numbered: { default: false },
      // Set only for a hand-written align/gather block: the environment its
      // `&`/`\\` rows belong to, so the block is written back unchanged.
      environment: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-math-environment") ?? "",
        renderHTML: (attributes) =>
          attributes.environment ? { "data-math-environment": attributes.environment } : {},
      },
      // An equation's \label is the target a \ref points at; without it on the
      // schema the next visual edit would drop the reference.
      label: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-label"),
        renderHTML: (attributes) =>
          attributes.label ? { "data-label": attributes.label } : {},
      },
    };
  },

  addNodeView() {
    return katexNodeView();
  },

  parseHTML() {
    return [
      {
        tag: "div[data-math-block]",
        getAttrs: (element) => ({
          latex: element.getAttribute("data-latex") ?? element.textContent ?? "",
          numbered: element.getAttribute("data-numbered") === "true",
          environment: element.getAttribute("data-math-environment") ?? "",
          label: element.getAttribute("data-label"),
        }),
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const latex = stringAttribute({ attrs: HTMLAttributes }, "latex");
    return [
      "div",
      mergeAttributes(HTMLAttributes, {
        "data-math-block": "",
        "data-latex": latex,
        "data-numbered": HTMLAttributes.numbered ? "true" : "false",
        class: "math-block",
      }),
      latex,
    ];
  },
});

export const RawLatexBlock = Node.create({
  name: "rawLatex",
  group: "block",
  content: "text*",
  code: true,
  marks: "",
  defining: true,

  parseHTML() {
    return [{ tag: "pre[data-raw-latex]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "pre",
      mergeAttributes(HTMLAttributes, {
        "data-raw-latex": "",
        class: "raw-latex",
        title: "LaTeX this editor does not model; kept exactly as written",
      }),
      0,
    ];
  },
});

export const Citation = Node.create({
  name: "citation",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      key: { default: "" },
      note: { default: null },
      // natbib: cite, citep, citet… kept so the export matches the source.
      command: { default: "cite" },
    };
  },

  parseHTML() {
    return [
      {
        tag: "span[data-citation]",
        getAttrs: (element) => ({
          key: element.getAttribute("data-key") ?? element.textContent?.replace(/^\[|\]$/g, "") ?? "",
          note: element.getAttribute("data-note"),
        }),
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const key = stringAttribute({ attrs: HTMLAttributes }, "key");
    const note = typeof HTMLAttributes.note === "string" ? HTMLAttributes.note : null;
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        "data-citation": "",
        "data-key": key,
        ...(note === null ? {} : { "data-note": note }),
        class: "citation",
        title: `Citation: ${key}`,
      }),
      `[${key}]`,
    ];
  },
});

export const Footnote = Node.create({
  name: "footnote",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      text: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-text") ?? "",
        renderHTML: (attributes) => ({ "data-text": attributes.text ?? "" }),
      },
      // `\footnote[2]{...}` pins the marker to an explicit number. It stays
      // null for an ordinary footnote, which follows the running counter.
      number: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-number"),
        renderHTML: (attributes) =>
          attributes.number ? { "data-number": attributes.number } : {},
      },
      // A custom mark is typed by the author (for example `*` or `5`) and is
      // written with \footnotemark/\footnotetext so it does not advance the
      // automatic footnote counter. Reading it through parseHTML keeps a
      // numeric mark as the string the exporter expects instead of turning it
      // into a number.
      mark: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-mark"),
        renderHTML: (attributes) =>
          attributes.mark ? { "data-mark": attributes.mark } : {},
      },
    };
  },

  addNodeView() {
    return footnoteNodeView();
  },

  parseHTML() {
    return [{ tag: "sup[data-footnote]" }];
  },

  renderHTML({ HTMLAttributes }) {
    const text = stringAttribute({ attrs: HTMLAttributes }, "data-text");
    const number = stringAttribute({ attrs: HTMLAttributes }, "data-number");
    const mark = stringAttribute({ attrs: HTMLAttributes }, "data-mark");
    return [
      "sup",
      mergeAttributes(HTMLAttributes, {
        "data-footnote": "",
        class: "footnote",
        title: text,
      }),
      mark || number || "1",
    ];
  },
});

export const Endnote = Node.create({
  name: "endnote",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      text: { default: "" },
      // `\endnote[2]{...}` pins the mark to an explicit number without stepping
      // the counter, the same way the footnote's optional argument does.
      number: { default: null },
    };
  },

  addNodeView() {
    return endnoteNodeView();
  },

  parseHTML() {
    return [
      {
        tag: "sup[data-endnote]",
        getAttrs: (element) => ({
          text: element.getAttribute("data-text") ?? "",
          number: element.getAttribute("data-number"),
        }),
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const text = stringAttribute({ attrs: HTMLAttributes }, "text");
    const number = stringAttribute({ attrs: HTMLAttributes }, "number");
    return [
      "sup",
      mergeAttributes(HTMLAttributes, {
        "data-endnote": "",
        "data-text": text,
        ...(number ? { "data-number": number } : {}),
        class: "endnote",
        title: text,
      }),
      number || "1",
    ];
  },
});

export const Bookmark = Node.create({
  name: "bookmark",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      name: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-bookmark-name") ?? "",
        renderHTML: (attributes) =>
          attributes.name ? { "data-bookmark-name": attributes.name } : {},
      },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-bookmark]" }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const name = stringAttribute({ attrs: node.attrs }, "name");
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        "data-bookmark": "",
        class: "bookmark",
        title: name ? `Bookmark: ${name}` : "Bookmark",
      }),
      `bookmark: ${name}`,
    ];
  },
});

export const CrossReference = Node.create({
  name: "crossReference",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      label: { default: "" },
      // ref / eqref / cref / autoref: kept so the export matches the source.
      command: {
        default: "ref",
        parseHTML: (element) => element.getAttribute("data-command") ?? "ref",
        renderHTML: (attributes) =>
          attributes.command && attributes.command !== "ref"
            ? { "data-command": attributes.command }
            : {},
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: "span[data-cross-reference]",
        getAttrs: (element) => ({
          label: element.getAttribute("data-label") ?? "",
          command: element.getAttribute("data-command") ?? "ref",
        }),
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const label = stringAttribute({ attrs: HTMLAttributes }, "label");
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        "data-cross-reference": "",
        "data-label": label,
        class: "cross-reference",
      }),
      `ref: ${label}`,
    ];
  },
});

export const IndexEntry = Node.create({
  name: "indexEntry",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      term: { default: "" },
    };
  },

  parseHTML() {
    return [
      {
        tag: "span[data-index-entry]",
        getAttrs: (element) => ({
          term: element.getAttribute("data-term") ?? "",
        }),
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const term = stringAttribute({ attrs: HTMLAttributes }, "term");
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        "data-index-entry": "",
        "data-term": term,
        class: "index-entry",
        title: `Index entry: ${term}`,
      }),
      `index: ${term}`,
    ];
  },
});

export const DateField = Node.create({
  name: "dateField",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      // Empty means the class's own \today; anything else is a date format
      // string written with datetime2's \DTMnow.
      format: { default: "" },
    };
  },

  parseHTML() {
    return [
      {
        tag: "span[data-date-field]",
        getAttrs: (element) => ({
          format: element.getAttribute("data-format") ?? "",
        }),
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const format = stringAttribute({ attrs: HTMLAttributes }, "format");
    const preview = formatDateField(format);
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        "data-date-field": "",
        ...(format ? { "data-format": format } : {}),
        class: "date-field",
        title: format ? `Date field: ${format}` : "Date field: default format",
        "aria-label": format ? `Date field (${format}): ${preview}` : `Date field: ${preview}`,
      }),
      preview,
    ];
  },
});

// One node per break type. Keeping them apart means a document's break is its
// type with no attribute that could be dropped on the way through LaTeX, and
// the page break keeps the shape documents already use.
function breakNode(name: string, attribute: string, label: string) {
  return Node.create({
    name,
    group: "block",
    atom: true,

    parseHTML() {
      return [{ tag: `div[${attribute}]` }];
    },

    renderHTML({ HTMLAttributes }) {
      return [
        "div",
        mergeAttributes(HTMLAttributes, {
          [attribute]: "",
          class: "page-break",
          contenteditable: "false",
        }),
        ["span", { class: "page-break-band" }, label],
      ];
    },
  });
}

export const PageBreak = breakNode("pageBreak", "data-page-break", "Page break");
export const ColumnBreak = breakNode("columnBreak", "data-column-break", "Column break");
export const ContinuousBreak = breakNode(
  "continuousBreak",
  "data-continuous-break",
  "Continuous break",
);

// An include is a block atom naming another LaTeX file in the project. The
// file's text is read by the engine at compile time, so the editor shows the
// anchor and the path rather than a copy that would drift from the child.
export const IncludeFile = Node.create({
  name: "includeFile",
  group: "block",
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      path: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-path") ?? "",
        renderHTML: (attributes) => ({ "data-path": attributes.path ?? "" }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-include-file]" }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const path = typeof node.attrs.path === "string" ? node.attrs.path : "";
    return [
      "div",
      mergeAttributes(HTMLAttributes, {
        "data-include-file": "",
        class: "toc-block include-file",
        contenteditable: "false",
        "aria-label": path ? `Included file ${path}` : "Included file",
      }),
      ["div", { class: "toc-block-title" }, "Included file"],
      ["p", { class: "toc-block-note" }, path || "No file chosen"],
    ];
  },
});

export const SectionBreak = Node.create({
  name: "sectionBreak",
  group: "block",
  atom: true,

  parseHTML() {
    return [{ tag: "div[data-section-break]" }];
  },

  renderHTML({ HTMLAttributes }) {
    // A section break starts a new page, so it wears the page-break band; the
    // data attribute is its own so the two nodes never parse as each other.
    return [
      "div",
      mergeAttributes(HTMLAttributes, {
        "data-section-break": "",
        class: "page-break section-break",
        contenteditable: "false",
      }),
      ["span", { class: "page-break-band" }, "Section break"],
    ];
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: sectionBreakPlacementKey,
        // A boundary is a page-level command, so it belongs at the top level.
        // Pasting one into a quote, list or cell would hide it from the export
        // and silently take every later boundary with it. Lift it out after
        // the block that holds it instead.
        appendTransaction(transactions, _oldState, newState) {
          // The meta lets the editor ask for a check once after loading a
          // project, where the initial content is not a transaction.
          if (
            !transactions.some(
              (transaction) =>
                transaction.docChanged || transaction.getMeta(sectionBreakPlacementKey),
            )
          ) {
            return null;
          }
          const nested: Array<{ position: number; node: ProseMirrorNode }> = [];
          newState.doc.descendants((node, pos) => {
            if (nested.length > 0) return false;
            if (node.type.name !== "sectionBreak") return true;
            if (newState.doc.resolve(pos).depth === 0) return true;
            nested.push({ position: pos, node });
            return false;
          });
          if (nested.length === 0) return null;
          const { position, node } = nested[0];
          const after = newState.doc.resolve(position).after(1);
          const transaction = newState.tr.delete(position, position + node.nodeSize);
          transaction.insert(transaction.mapping.map(after), node);
          // Lifting a saved malformed document is a repair, not an edit the
          // user should have to undo.
          transaction.setMeta("addToHistory", false);
          return transaction;
        },
      }),
    ];
  },
});

export const TableOfContents = Node.create({
  name: "toc",
  group: "block",
  atom: true,
  selectable: true,

  addStorage() {
    return {
      title: "",
      generated: false,
      documentClass: "article" as ProjectSettings["documentClass"],
    };
  },

  // The Properties switch asks for a generated contents page. Draw it at the
  // same place the export prints it: after a title heading that repeats the
  // project title, otherwise at the top of the body. Report and book print
  // \tableofcontents with \chapter*, which starts a new page, so a placed
  // contents block also claims the page it opens.
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: generatedTocKey,
        props: {
          decorations: (state) => {
            const documentClass = this.storage.documentClass;
            const chaptered = documentClass === "report" || documentClass === "book";
            const decorations: Decoration[] = [];
            let hasPlacedToc = false;
            state.doc.descendants((node, position) => {
              if (node.type.name !== "toc") return;
              hasPlacedToc = true;
              if (chaptered) {
                decorations.push(
                  Decoration.widget(position, tocPageBreakElement, { side: -1 }),
                );
              }
            });
            // A placed contents block already represents the TOC, and the
            // export only prints one of the two.
            if (this.storage.generated && !hasPlacedToc) {
              const title = this.storage.title;
              const titleEnd = titleHeading(state.doc, title)?.end;
              const position = titleEnd ?? 0;
              decorations.push(
                Decoration.widget(
                  position,
                  () => tocPreviewElement(state.doc, title, documentClass),
                  { side: position === 0 ? -1 : 1 },
                ),
                Decoration.widget(position, tocPageBreakElement, { side: 1 }),
              );
            }
            return decorations.length > 0 ? DecorationSet.create(state.doc, decorations) : null;
          },
        },
      }),
    ];
  },

  addNodeView() {
    return tocNodeView();
  },

  parseHTML() {
    return [{ tag: "div[data-toc]" }];
  },

  renderHTML({ HTMLAttributes }) {
    const entries = this.editor ? tocEntries(this.editor, tocTitle(this.editor)) : [];
    return [
      "div",
      mergeAttributes(HTMLAttributes, {
        "data-toc": "",
        class: "toc-block",
        contenteditable: "false",
        "aria-label": "Table of contents preview",
      }),
      ["div", { class: "toc-block-title" }, "Table of contents"],
      entries.length > 0
        ? [
            "ol",
            { class: "toc-entries" },
            ...entries.map((entry) => [
              "li",
              { class: `toc-entry toc-entry-level-${entry.level}` },
              ["span", { class: "toc-entry-number" }, entry.number],
              ["span", { class: "toc-entry-text" }, entry.text || "Untitled section"],
            ]),
          ]
        : ["p", { class: "toc-block-empty" }, "Add headings to see the entries."],
      ["p", { class: "toc-block-note" }, TOC_COMPILE_NOTE],
    ];
  },
});

// \listoffigures and \listoftables are placed blocks like the contents, so they
// share its preview styling: a title, the entries the PDF will print, and the
// note that the final page numbers come from the compile.
function referenceListHtml(
  attribute: string,
  kind: ListKind,
  HTMLAttributes: Record<string, unknown>,
  entries: ReturnType<typeof listEntries>,
): DOMOutputSpec {
  return [
    "div",
    mergeAttributes(HTMLAttributes, {
      [attribute]: "",
      class: "toc-block",
      contenteditable: "false",
      "aria-label": `${listTitle(kind)} preview`,
    }),
    ["div", { class: "toc-block-title" }, listTitle(kind)],
    entries.length > 0
      ? [
          "ol",
          { class: "toc-entries" },
          ...entries.map((entry): DOMOutputSpec => [
            "li",
            { class: "toc-entry" },
            ["span", { class: "toc-entry-number" }, entry.number],
            ["span", { class: "toc-entry-text" }, entry.text],
          ]),
        ]
      : ["p", { class: "toc-block-empty" }, listEmptyText(kind)],
    ["p", { class: "toc-block-note" }, LIST_COMPILE_NOTE],
  ];
}

export const ListOfFigures = Node.create({
  name: "listOfFigures",
  group: "block",
  atom: true,
  selectable: true,

  parseHTML() {
    return [{ tag: "div[data-list-of-figures]" }];
  },

  addNodeView() {
    return listNodeView();
  },

  renderHTML({ HTMLAttributes }) {
    const entries = this.editor ? listEntries(this.editor.state.doc, "figures") : [];
    return referenceListHtml("data-list-of-figures", "figures", HTMLAttributes, entries);
  },
});

export const ListOfTables = Node.create({
  name: "listOfTables",
  group: "block",
  atom: true,
  selectable: true,

  parseHTML() {
    return [{ tag: "div[data-list-of-tables]" }];
  },

  addNodeView() {
    return listNodeView();
  },

  renderHTML({ HTMLAttributes }) {
    const entries = this.editor ? listEntries(this.editor.state.doc, "tables") : [];
    return referenceListHtml("data-list-of-tables", "tables", HTMLAttributes, entries);
  },
});

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    comment: {
      addComment: (markId: string) => ReturnType;
      removeComment: (markId: string) => ReturnType;
    };
  }
}

export const CommentMark = Mark.create({
  name: "comment",
  inclusive: false,
  // Overlapping comments are distinct marks that must coexist on the same text.
  excludes: "",

  addAttributes() {
    return {
      markId: { default: null },
    };
  },

  addCommands() {
    return {
      addComment: (markId: string) => ({ tr, state }) => {
        const { from, to } = state.selection;
        const mark = this.type.create({ markId });
        state.doc.nodesBetween(from, to, (node, pos) => {
          if (!node.isText) return;
          tr.addMark(Math.max(pos, from), Math.min(pos + node.nodeSize, to), mark);
        });
        return true;
      },
      removeComment: (markId: string) => ({ tr, state }) => {
        state.doc.descendants((node, pos) => {
          if (!node.isText) return;
          const mark = node.marks.find(
            (candidate) => candidate.type.name === "comment" && candidate.attrs.markId === markId,
          );
          if (!mark) return;
          // Remove this thread's mark only, so an overlapping comment on the
          // same text keeps its highlight.
          tr.removeMark(pos, pos + node.nodeSize, mark);
        });
        return true;
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: "span[data-comment-id]",
        getAttrs: (element) => ({
          markId: element.getAttribute("data-comment-id"),
        }),
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        "data-comment-id": HTMLAttributes.markId,
        class: "comment-highlight",
      }),
      0,
    ];
  },
});
