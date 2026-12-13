import { Extension, type Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";

/**
 * Word's Insert ▸ Drop Cap: lower the first glyph of a paragraph over a
 * configured number of lines.
 *
 * Implemented as a global attribute on the existing paragraph node, so no node
 * replacement is needed. The LaTeX writer turns it into \lettrine and the
 * importer reads the command back onto the same attribute.
 */
export const DropCap = Extension.create({
  name: "sentenceDropCap",

  addGlobalAttributes() {
    return [
      {
        types: ["paragraph"],
        attributes: {
          dropCapLines: {
            default: null,
            parseHTML: (element) => {
              const value = element.getAttribute("data-drop-cap");
              return value === null ? null : Number(value);
            },
            renderHTML: (attributes) => {
              const lines = Number(attributes.dropCapLines);
              return Number.isInteger(lines) && lines > 0
                ? { "data-drop-cap": String(lines) }
                : {};
            },
          },
        },
      },
    ];
  },
});

/** The paragraph node that holds the caret, when the caret is in one. */
function paragraphAt(editor: Editor | null): PMNode | null {
  if (!editor) return null;
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth >= 0; depth -= 1) {
    const node = $from.node(depth);
    if (node.type.name === "paragraph") return node;
  }
  return null;
}

// A drop cap is the paragraph's first glyph, so a paragraph that starts with
// an equation, a citation or an image has nowhere to put one. The LaTeX writer
// ignores the attribute there; the control stays out of that dead end.
function paragraphCanDropCap(node: PMNode): boolean {
  const first = node.firstChild;
  return first?.isText === true && /^\s*\S/u.test(first.text ?? "");
}

/** Whether the paragraph at the caret can start with a dropped glyph. */
export function canDropCapAt(editor: Editor | null): boolean {
  const paragraph = paragraphAt(editor);
  return paragraph !== null && paragraphCanDropCap(paragraph);
}

/** Set or clear the drop cap on every paragraph touched by the selection. */
export function setDropCapLines(editor: Editor | null, lines: number | null): void {
  if (!editor) return;
  const { state, view } = editor;
  const { from, to } = state.selection;
  // Clearing touches every selected paragraph; setting skips the paragraphs
  // whose first run cannot carry a cap, so no attribute is saved that the
  // exporter would then silently ignore.
  const target = (node: PMNode) =>
    node.type.name === "paragraph" && (lines === null || paragraphCanDropCap(node));
  const tr = state.tr;
  let touched = false;
  state.doc.nodesBetween(from, to, (node: PMNode, pos: number) => {
    if (!target(node)) return;
    tr.setNodeMarkup(pos, undefined, { ...node.attrs, dropCapLines: lines });
    touched = true;
  });
  if (!touched) {
    // Collapsed caret inside a paragraph: nodesBetween still visits it, but be safe.
    if (!target(paragraphAt(editor) ?? state.doc)) return;
    editor.chain().updateAttributes("paragraph", { dropCapLines: lines }).run();
    return;
  }
  // Never focus the editor here: this runs from the ribbon, and stealing focus
  // mid-typing would send the rest of the keystrokes to the wrong place.
  view.dispatch(tr);
}

/** The current paragraph's drop cap line count, or null when it has none. */
export function dropCapLinesAt(editor: Editor | null): number | null {
  const paragraph = paragraphAt(editor);
  if (!paragraph) return null;
  const lines = Number(paragraph.attrs.dropCapLines);
  return Number.isInteger(lines) && lines > 0 ? lines : null;
}
