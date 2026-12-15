import { Extension, type Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { NodeSelection, Plugin, PluginKey } from "@tiptap/pm/state";
import { formatListLength, normalizeListLayout } from "../lib/listLayout";
import type { ListBulletStyle, ListLabelAlign, ListNumberFormat } from "../lib/types";

function layoutHtml(attributes: Record<string, unknown>): Record<string, string> {
  const layout = normalizeListLayout(attributes);
  const html: Record<string, string> = {};
  if (layout.leftMargin !== null) {
    html["data-left-margin"] = String(layout.leftMargin);
    html.style = `padding-left:${formatListLength(layout.leftMargin)}`;
  }
  if (layout.labelSep !== null) html["data-label-sep"] = String(layout.labelSep);
  if (layout.labelWidth !== null) html["data-label-width"] = String(layout.labelWidth);
  if (layout.labelAlign === "left") html["data-label-align"] = "left";
  return html;
}

// The layout attributes ride on both list node types, one per enumitem key.
function layoutAttributes() {
  return {
    leftMargin: {
      default: null,
      parseHTML: (element: HTMLElement) =>
        normalizeListLayout({ leftMargin: element.getAttribute("data-left-margin") }).leftMargin,
      renderHTML: (attributes: Record<string, unknown>) =>
        normalizeListLayout(attributes).leftMargin !== null ? layoutHtml(attributes) : {},
    },
    labelSep: {
      default: null,
      parseHTML: (element: HTMLElement) =>
        normalizeListLayout({ labelSep: element.getAttribute("data-label-sep") }).labelSep,
      renderHTML: (attributes: Record<string, unknown>) =>
        normalizeListLayout(attributes).labelSep !== null ? layoutHtml(attributes) : {},
    },
    labelWidth: {
      default: null,
      parseHTML: (element: HTMLElement) =>
        normalizeListLayout({ labelWidth: element.getAttribute("data-label-width") }).labelWidth,
      renderHTML: (attributes: Record<string, unknown>) =>
        normalizeListLayout(attributes).labelWidth !== null ? layoutHtml(attributes) : {},
    },
    labelAlign: {
      default: null,
      parseHTML: (element: HTMLElement) =>
        normalizeListLayout({ labelAlign: element.getAttribute("data-label-align") }).labelAlign,
      renderHTML: (attributes: Record<string, unknown>) =>
        normalizeListLayout(attributes).labelAlign !== null ? layoutHtml(attributes) : {},
    },
  };
}

function multilevelInheritTargets(
  doc: PMNode,
): Array<{ pos: number; attrs: Record<string, unknown> }> {
  const targets: Array<{ pos: number; attrs: Record<string, unknown> }> = [];
  const visit = (parent: PMNode, parentMultilevel: boolean, contentStart: number) => {
    parent.forEach((child, offset) => {
      const pos = contentStart + offset;
      const childMultilevel =
        child.type.name === "orderedList" && child.attrs.numberFormat === "multilevel";
      const inherited =
        child.type.name === "orderedList" &&
        child.attrs.numberFormat == null &&
        parentMultilevel;
      if (inherited) {
        targets.push({ pos, attrs: child.attrs });
      }
      visit(
        child,
        child.type.name === "orderedList" ? childMultilevel || inherited : parentMultilevel,
        pos + 1,
      );
    });
  };
  visit(doc, false, 0);
  return targets;
}

/**
 * Word's Define New Number Format, for the list the cursor sits in. The choice
 * lives on the list node as `bullet` / `numberFormat`, and the indent and
 * label geometry as `leftMargin` / `labelSep` / `labelWidth` / `labelAlign`,
 * rendered as data attributes so the page shows the chosen marker and written
 * by the LaTeX exporter as enumitem options on that level's list.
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
          ...layoutAttributes(),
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
          ...layoutAttributes(),
        },
      },
    ];
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("sentenceListMultilevelInherit"),
        appendTransaction(transactions, _oldState, newState) {
          if (!transactions.some((tr) => tr.docChanged)) return null;
          const targets = multilevelInheritTargets(newState.doc);
          if (targets.length === 0) return null;
          // A sublist indented after choosing 1.1 starts with no format of its
          // own; it belongs to the same multilevel list definition, so carry
          // the format down as soon as the list appears.
          const tr = newState.tr;
          for (const target of targets) {
            tr.setNodeMarkup(target.pos, undefined, {
              ...target.attrs,
              numberFormat: "multilevel",
            });
          }
          return tr;
        },
      }),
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
  { format: "multilevel", sample: "1.1", label: "1.1, 1.2, 1.3" },
];

function isListNode(node: PMNode): boolean {
  return node.type.name === "bulletList" || node.type.name === "orderedList";
}

export interface ListStyleState {
  type: "bulletList" | "orderedList";
  bullet: ListBulletStyle;
  numberFormat: ListNumberFormat;
  leftMargin: number | null;
  labelSep: number | null;
  labelWidth: number | null;
  labelAlign: ListLabelAlign | null;
  start: number;
  pos: number;
  attrs: Record<string, unknown>;
}

function stateAt(node: PMNode, pos: number): ListStyleState {
  const bullet = node.attrs.bullet;
  const numberFormat = node.attrs.numberFormat;
  const layout = normalizeListLayout(node.attrs);
  const rawStart = Number(node.attrs.start ?? 1);
  return {
    type: node.type.name as "bulletList" | "orderedList",
    bullet:
      bullet === "circle" || bullet === "square" || bullet === "dash" ? bullet : "disc",
    numberFormat:
      numberFormat === "lower-alpha" ||
      numberFormat === "upper-alpha" ||
      numberFormat === "lower-roman" ||
      numberFormat === "upper-roman" ||
      numberFormat === "multilevel"
        ? numberFormat
        : "arabic",
    leftMargin: layout.leftMargin,
    labelSep: layout.labelSep,
    labelWidth: layout.labelWidth,
    labelAlign: layout.labelAlign,
    start: Number.isSafeInteger(rawStart) ? rawStart : 1,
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
  patch: {
    bullet?: ListBulletStyle;
    numberFormat?: ListNumberFormat;
    start?: number;
    leftMargin?: number | null;
    labelSep?: number | null;
    labelWidth?: number | null;
    labelAlign?: ListLabelAlign | null;
  },
): void {
  if (!editor) return;
  const current = listStyleAt(editor);
  if (!current) return;
  const { state, view } = editor;
  const merged = { ...current.attrs, ...patch };
  const layout = normalizeListLayout(merged);
  const tr = state.tr.setNodeMarkup(current.pos, undefined, {
    ...merged,
    ...layout,
  });
  // Word's multilevel format is a list-level definition covering every level,
  // so choosing 1.1 on a list carries the format into its nested sublists.
  if (current.type === "orderedList" && patch.numberFormat === "multilevel") {
    const list = state.doc.nodeAt(current.pos);
    if (list) {
      const end = current.pos + list.nodeSize;
      const nested: Array<{ pos: number; attrs: Record<string, unknown> }> = [];
      state.doc.descendants((node, pos) => {
        if (pos <= current.pos || pos >= end) {
          return pos < end && pos + node.nodeSize > current.pos;
        }
        if (node.type.name === "orderedList") nested.push({ pos, attrs: node.attrs });
        return true;
      });
      for (const target of nested.reverse()) {
        tr.setNodeMarkup(target.pos, undefined, {
          ...target.attrs,
          numberFormat: "multilevel",
        });
      }
    }
  }
  view.dispatch(tr);
}
