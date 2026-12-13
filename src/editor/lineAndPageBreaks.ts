import { Extension, type Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";

/**
 * Word's Paragraph ▸ Line and Page Breaks, as global attributes on the
 * existing paragraph and heading nodes.
 *
 * Keep with next holds the block with the paragraph that follows it; the LaTeX
 * writer emits \needspace and \nopagebreak for it. Widow/orphan control keeps
 * a single line from being stranded at a page edge; the writer emits the
 * \widowpenalty/\clubpenalty pair. Both default to unset, so a document that
 * never turns them on keeps its exact previous source.
 */
export interface LineAndPageBreakProperties {
  keepWithNext: boolean;
  widowOrphanControl: boolean;
}

const BREAK_TYPES = ["paragraph", "heading"];

export const LineAndPageBreaks = Extension.create({
  name: "sentenceLineAndPageBreaks",

  addGlobalAttributes() {
    return [
      {
        types: BREAK_TYPES,
        attributes: {
          keepWithNext: {
            default: null,
            parseHTML: (element) =>
              element.hasAttribute("data-keep-with-next") ? true : null,
            renderHTML: (attributes) =>
              attributes.keepWithNext === true ? { "data-keep-with-next": "" } : {},
          },
          widowOrphanControl: {
            default: null,
            parseHTML: (element) =>
              element.hasAttribute("data-widow-orphan-control") ? true : null,
            renderHTML: (attributes) =>
              attributes.widowOrphanControl === true
                ? { "data-widow-orphan-control": "" }
                : {},
          },
        },
      },
    ];
  },
});

/** Apply the properties to every paragraph and heading the selection touches. */
export function setLineAndPageBreaks(
  editor: Editor | null,
  patch: Partial<Record<keyof LineAndPageBreakProperties, boolean | null>>,
): void {
  if (!editor) return;
  const { state, view } = editor;
  const { from, to } = state.selection;
  const tr = state.tr;
  let touched = false;
  state.doc.nodesBetween(from, to, (node: PMNode, pos: number) => {
    if (!BREAK_TYPES.includes(node.type.name)) return;
    tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...patch });
    touched = true;
  });
  if (!touched) {
    // Collapsed caret inside a block: nodesBetween still visits it, but be safe.
    for (const type of BREAK_TYPES) editor.chain().updateAttributes(type, patch).run();
    return;
  }
  // The popover owns focus while the user toggles a checkbox; dispatching the
  // transaction keeps the caret in the document instead of stealing it back.
  view.dispatch(tr);
}

/** The properties of the block the caret sits in, for the popover. */
export function lineAndPageBreaksAt(editor: Editor | null): LineAndPageBreakProperties {
  if (!editor) return { keepWithNext: false, widowOrphanControl: false };
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth >= 0; depth -= 1) {
    const node = $from.node(depth);
    if (!BREAK_TYPES.includes(node.type.name)) continue;
    return {
      keepWithNext: node.attrs.keepWithNext === true,
      widowOrphanControl: node.attrs.widowOrphanControl === true,
    };
  }
  return { keepWithNext: false, widowOrphanControl: false };
}
