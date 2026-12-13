import { Extension, type Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";

/**
 * Paragraph borders and shading (Word's Home ▸ Borders).
 *
 * Both are global attributes on the existing paragraph node, so no node
 * replacement is needed. The LaTeX writer turns either into the one
 * `sentencebox` environment, whose arguments name colour tokens; the editor
 * draws the same box with the chrome's own tokens.
 */
export const ParagraphBox = Extension.create({
  name: "sentenceParagraphBox",

  addGlobalAttributes() {
    return [
      {
        types: ["paragraph"],
        attributes: {
          shaded: {
            default: null,
            parseHTML: (element) => element.hasAttribute("data-shaded"),
            renderHTML: (attributes) =>
              attributes.shaded === true ? { "data-shaded": "" } : {},
          },
          bordered: {
            default: null,
            parseHTML: (element) => element.hasAttribute("data-bordered"),
            renderHTML: (attributes) =>
              attributes.bordered === true ? { "data-bordered": "" } : {},
          },
        },
      },
    ];
  },
});

export type ParagraphBoxKind = "shaded" | "bordered";

/** Current paragraph's box state, for the ribbon toggles. */
export function paragraphBoxAt(editor: Editor | null): Record<ParagraphBoxKind, boolean> {
  if (!editor) return { shaded: false, bordered: false };
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth >= 0; depth -= 1) {
    const node = $from.node(depth);
    if (node.type.name === "paragraph") {
      return {
        shaded: node.attrs.shaded === true,
        bordered: node.attrs.bordered === true,
      };
    }
  }
  return { shaded: false, bordered: false };
}

/**
 * Toggle one part of the box on every paragraph the selection touches. The
 * caret paragraph decides whether the press adds or removes it, so a mixed
 * selection becomes uniform rather than flipping every paragraph differently.
 */
export function toggleParagraphBox(editor: Editor | null, kind: ParagraphBoxKind): void {
  if (!editor) return;
  const value = !paragraphBoxAt(editor)[kind];
  const { state, view } = editor;
  const { from, to } = state.selection;
  const tr = state.tr;
  let touched = false;
  state.doc.nodesBetween(from, to, (node: PMNode, pos: number) => {
    if (node.type.name !== "paragraph") return;
    tr.setNodeMarkup(pos, undefined, { ...node.attrs, [kind]: value ? true : null });
    touched = true;
  });
  if (!touched) return;
  // Never focus the editor here: this runs from the ribbon, and stealing focus
  // from the button would scroll the page back to the caret.
  view.dispatch(tr);
}
