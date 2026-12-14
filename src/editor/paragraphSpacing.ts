import { Extension, type Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";

export type SpecialIndent = "firstLine" | "hanging";

/**
 * Per-paragraph Indents and Spacing (Word's Paragraph dialog).
 *
 * Every value is a global attribute on the existing paragraph node, so no node
 * replacement is needed. Values are stored on the paragraph's attrs and
 * rendered as inline margins/indents; the LaTeX writer emits them as
 * adjustwidth, paragraph lengths and \linespread.
 *
 * Adjacent spacing collapses (max of the previous paragraph's after and this
 * one's before) exactly like CSS margins, which is also how it looks on a page.
 */
export const ParagraphSpacing = Extension.create({
  name: "sentenceParagraphSpacing",

  addGlobalAttributes() {
    const styleFor = (attributes: Record<string, unknown>) => {
      const parts: string[] = [];
      const before = Number(attributes.spaceBefore);
      const after = Number(attributes.spaceAfter);
      if (Number.isFinite(before) && before > 0) parts.push(`margin-top:${before}pt`);
      if (Number.isFinite(after) && after > 0) parts.push(`margin-bottom:${after}pt`);
      const left = Number(attributes.leftIndent);
      const right = Number(attributes.rightIndent);
      if (Number.isFinite(left) && left > 0) parts.push(`margin-left:${left}cm`);
      if (Number.isFinite(right) && right > 0) parts.push(`margin-right:${right}cm`);
      const special =
        attributes.specialIndent === "firstLine" || attributes.specialIndent === "hanging"
          ? attributes.specialIndent
          : null;
      const by = Number(attributes.specialIndentBy);
      if (special && Number.isFinite(by) && by >= 0) {
        if (special === "firstLine") parts.push(`text-indent:${by}cm`);
        else parts.push(`text-indent:-${by}cm`, `padding-left:${by}cm`);
      }
      const spread = Number(attributes.lineSpacing);
      if (Number.isFinite(spread) && spread > 0 && spread !== 1) {
        parts.push(`line-height:${spread}`);
      }
      return parts.join(";");
    };

    const numberFrom = (element: HTMLElement, name: string): number | null => {
      const value = element.getAttribute(name);
      if (value === null || value === "") return null;
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : null;
    };

    const styleForActive = (attributes: Record<string, unknown>) => styleFor(attributes);

    return [
      {
        types: ["paragraph"],
        attributes: {
          spaceBefore: {
            default: null,
            parseHTML: (element) => numberFrom(element, "data-space-before"),
            renderHTML: (attributes) => {
              const value = Number(attributes.spaceBefore);
              return Number.isFinite(value) && value > 0
                ? { "data-space-before": String(value), style: styleForActive(attributes) }
                : {};
            },
          },
          spaceAfter: {
            default: null,
            parseHTML: (element) => numberFrom(element, "data-space-after"),
            renderHTML: (attributes) => {
              const value = Number(attributes.spaceAfter);
              return Number.isFinite(value) && value > 0
                ? { "data-space-after": String(value), style: styleForActive(attributes) }
                : {};
            },
          },
          leftIndent: {
            default: null,
            parseHTML: (element) => numberFrom(element, "data-left-indent"),
            renderHTML: (attributes) => {
              const value = Number(attributes.leftIndent);
              return Number.isFinite(value) && value > 0
                ? { "data-left-indent": String(value), style: styleForActive(attributes) }
                : {};
            },
          },
          rightIndent: {
            default: null,
            parseHTML: (element) => numberFrom(element, "data-right-indent"),
            renderHTML: (attributes) => {
              const value = Number(attributes.rightIndent);
              return Number.isFinite(value) && value > 0
                ? { "data-right-indent": String(value), style: styleForActive(attributes) }
                : {};
            },
          },
          specialIndent: {
            default: null,
            parseHTML: (element) => {
              const value = element.getAttribute("data-special-indent");
              return value === "firstLine" || value === "hanging" ? value : null;
            },
            renderHTML: (attributes) =>
              attributes.specialIndent === "firstLine" || attributes.specialIndent === "hanging"
                ? {
                    "data-special-indent": attributes.specialIndent,
                    style: styleForActive(attributes),
                  }
                : {},
          },
          specialIndentBy: {
            default: null,
            parseHTML: (element) => numberFrom(element, "data-special-indent-by"),
            renderHTML: (attributes) => {
              const active =
                attributes.specialIndent === "firstLine" ||
                attributes.specialIndent === "hanging";
              if (!active) return {};
              const value = Number(attributes.specialIndentBy);
              return Number.isFinite(value)
                ? {
                    "data-special-indent-by": String(value),
                    style: styleForActive(attributes),
                  }
                : { style: styleForActive(attributes) };
            },
          },
          lineSpacing: {
            default: null,
            parseHTML: (element) => numberFrom(element, "data-line-spread"),
            renderHTML: (attributes) => {
              const value = Number(attributes.lineSpacing);
              return Number.isFinite(value) && value > 0 && value !== 1
                ? { "data-line-spread": String(value), style: styleForActive(attributes) }
                : {};
            },
          },
        },
      },
    ];
  },
});

export interface ParagraphSpacingPatch {
  spaceBefore?: number | null;
  spaceAfter?: number | null;
  leftIndent?: number | null;
  rightIndent?: number | null;
  specialIndent?: SpecialIndent | null;
  specialIndentBy?: number | null;
  lineSpacing?: number | null;
}

/** Apply paragraph formatting to every paragraph touched by the selection. */
export function setParagraphSpacing(
  editor: Editor | null,
  patch: ParagraphSpacingPatch,
): void {
  if (!editor) return;
  const { state, view } = editor;
  const { from, to } = state.selection;
  const tr = state.tr;
  let touched = false;
  state.doc.nodesBetween(from, to, (node: PMNode, pos: number) => {
    if (node.type.name !== "paragraph") return;
    const attrs = { ...node.attrs, ...patch };
    tr.setNodeMarkup(pos, undefined, attrs);
    touched = true;
  });
  if (!touched) {
    // Collapsed caret inside a paragraph: nodesBetween still visits it, but be safe.
    editor.chain().updateAttributes("paragraph", patch).run();
    return;
  }
  // Never focus the editor here: this runs from the toolbar fields, and
  // stealing focus mid-typing sends the rest of the number into the document.
  view.dispatch(tr);
}

function paragraphNodeAt(editor: Editor | null): PMNode | null {
  if (!editor) return null;
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth >= 0; depth -= 1) {
    const node = $from.node(depth);
    if (node.type.name === "paragraph") return node;
  }
  return null;
}

/** Current paragraph's spacing, for the toolbar fields. */
export function paragraphSpacingAt(editor: Editor | null): { before: number; after: number } {
  const node = paragraphNodeAt(editor);
  if (!node) return { before: 0, after: 0 };
  return {
    before: Number(node.attrs.spaceBefore) || 0,
    after: Number(node.attrs.spaceAfter) || 0,
  };
}

export interface ParagraphIndentValues {
  left: number;
  right: number;
  special: SpecialIndent | null;
  by: number;
  lineSpacing: number | null;
}

/** Current paragraph's indents and line spacing, for the Paragraph dialog. */
export function paragraphIndentAt(editor: Editor | null): ParagraphIndentValues {
  const node = paragraphNodeAt(editor);
  if (!node) {
    return { left: 0, right: 0, special: null, by: 0, lineSpacing: null };
  }
  const left = Math.max(0, Number(node.attrs.leftIndent) || 0);
  const right = Math.max(0, Number(node.attrs.rightIndent) || 0);
  const special =
    node.attrs.specialIndent === "firstLine" || node.attrs.specialIndent === "hanging"
      ? (node.attrs.specialIndent as SpecialIndent)
      : null;
  const by = Math.max(0, Number(node.attrs.specialIndentBy) || 0);
  const rawSpread = Number(node.attrs.lineSpacing);
  const lineSpacing =
    Number.isFinite(rawSpread) && rawSpread > 0 && rawSpread !== 1 ? rawSpread : null;
  return { left, right, special, by, lineSpacing };
}

// Word's Increase / Decrease Indent buttons move the left indent by half an
// inch (1.27cm). The model holds the same range as the Paragraph dialog.
const INDENT_STEP_CM = 1.27;
const MAX_INDENT_CM = 10;

/** Step the left indent of every selected paragraph; false when nothing moved. */
export function stepParagraphLeftIndent(editor: Editor, delta: number): boolean {
  if (!editor) return false;
  const { state, view } = editor;
  const { from, to } = state.selection;
  const stepNode = (node: PMNode): { attrs: Record<string, unknown>; changed: boolean } => {
    const current = Math.max(0, Number(node.attrs.leftIndent) || 0);
    const next = Math.max(
      0,
      Math.min(MAX_INDENT_CM, Math.round((current + delta) * 100) / 100),
    );
    if (next === current) return { attrs: node.attrs, changed: false };
    return { attrs: { ...node.attrs, leftIndent: next > 0 ? next : null }, changed: true };
  };
  const tr = state.tr;
  let changed = false;
  state.doc.nodesBetween(from, to, (node: PMNode, pos: number) => {
    if (node.type.name !== "paragraph") return;
    const result = stepNode(node);
    if (!result.changed) return;
    tr.setNodeMarkup(pos, undefined, result.attrs);
    changed = true;
  });
  if (!changed) {
    const node = paragraphNodeAt(editor);
    if (!node) return false;
    const result = stepNode(node);
    if (!result.changed) return false;
    editor.chain().updateAttributes("paragraph", { leftIndent: result.attrs.leftIndent }).run();
    return true;
  }
  view.dispatch(tr);
  return true;
}

export { INDENT_STEP_CM };
