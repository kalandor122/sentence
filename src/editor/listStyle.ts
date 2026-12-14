import { Extension, type Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { NodeSelection } from "@tiptap/pm/state";
import type { ListBulletStyle, ListNumberFormat } from "../lib/types";

/**
 * Word's Define New Number Format, for the list the cursor sits in. The choice
 * lives on the list node as `bullet` / `numberFormat`, rendered as a data
 * attribute so the page shows the chosen marker and written by the LaTeX
 * exporter as an enumitem `label=`.
 */
export const ListStyle = Extension.create({
  name: "sentenceListStyle",

  addGlobalAttributes() {
    return [
      {
        types: ["bulletList"],
        attributes: {
          bullet: {
            default: null,
            parseHTML: (element) => element.getAttribute("data-bullet"),
            renderHTML: (attributes) =>
              attributes.bullet ? { "data-bullet": attributes.bullet } : {},
          },
        },
      },
      {
        types: ["orderedList"],
        attributes: {
          numberFormat: {
            default: null,
            parseHTML: (element) => element.getAttribute("data-number-format"),
            renderHTML: (attributes) =>
              attributes.numberFormat
                ? { "data-number-format": attributes.numberFormat }
                : {},
          },
        },
      },
    ];
  },
});

export const BULLET_CHOICES: Array<{ style: ListBulletStyle; glyph: string; label: string }> = [
  { style: "disc", glyph: "•", label: "Solid circle" },
  { style: "circle", glyph: "◦", label: "Open circle" },
  { style: "square", glyph: "▪", label: "Square" },
  { style: "dash", glyph: "–", label: "Dash" },
];

export const NUMBER_CHOICES: Array<{
  format: ListNumberFormat;
  sample: string;
  label: string;
}> = [
  { format: "arabic", sample: "1.", label: "1, 2, 3" },
  { format: "lower-alpha", sample: "a.", label: "a, b, c" },
  { format: "upper-alpha", sample: "A.", label: "A, B, C" },
  { format: "lower-roman", sample: "i.", label: "i, ii, iii" },
  { format: "upper-roman", sample: "I.", label: "I, II, III" },
];

function isListNode(node: PMNode): boolean {
  return node.type.name === "bulletList" || node.type.name === "orderedList";
}

export interface ListStyleState {
  type: "bulletList" | "orderedList";
  bullet: ListBulletStyle;
  numberFormat: ListNumberFormat;
  pos: number;
  attrs: Record<string, unknown>;
}

function stateAt(node: PMNode, pos: number): ListStyleState {
  const bullet = node.attrs.bullet;
  const numberFormat = node.attrs.numberFormat;
  return {
    type: node.type.name as "bulletList" | "orderedList",
    bullet:
      bullet === "circle" || bullet === "square" || bullet === "dash" ? bullet : "disc",
    numberFormat:
      numberFormat === "lower-alpha" ||
      numberFormat === "upper-alpha" ||
      numberFormat === "lower-roman" ||
      numberFormat === "upper-roman"
        ? numberFormat
        : "arabic",
    pos,
    attrs: node.attrs,
  };
}

/** The innermost list around the selection, which is the one a format applies to. */
export function listStyleAt(editor: Editor | null): ListStyleState | null {
  if (!editor) return null;
  const { selection } = editor.state;
  if (selection instanceof NodeSelection && isListNode(selection.node)) {
    return stateAt(selection.node, selection.from);
  }
  const { $from } = selection;
  for (let depth = $from.depth; depth >= 1; depth -= 1) {
    const node = $from.node(depth);
    if (isListNode(node)) return stateAt(node, $from.before(depth));
  }
  return null;
}

/** Apply the choice to the list around the selection, leaving the items alone. */
export function setListStyle(
  editor: Editor | null,
  patch: { bullet?: ListBulletStyle; numberFormat?: ListNumberFormat },
): void {
  if (!editor) return;
  const current = listStyleAt(editor);
  if (!current) return;
  const { state, view } = editor;
  view.dispatch(
    state.tr.setNodeMarkup(current.pos, undefined, { ...current.attrs, ...patch }),
  );
}
