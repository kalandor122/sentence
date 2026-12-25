import type { Editor } from "@tiptap/react";
import { NodeSelection } from "@tiptap/pm/state";

// A comment is anchored to the characters it covers, so a selection holding
// only an inline atom (a citation, a footnote, an image) has nothing to mark:
// the thread would come back detached on the next source sync. Whitespace alone
// is not anchorable either, because the anchor is trimmed when it is restored.
export function selectionHasText(editor: Editor): boolean {
  const { from, to } = editor.state.selection;
  return from !== to && editor.state.doc.textBetween(from, to).trim().length > 0;
}

// A block atom inserted at the end of the document leaves ProseMirror with a
// node selection, so the next keystroke would replace the block just added.
// Give the caret an empty paragraph after the atom instead.
export function caretAfterBlockAtom(editor: Editor) {
  const { selection, doc } = editor.state;
  if (!(selection instanceof NodeSelection) || !selection.node.isBlock) return;
  const position = selection.to;
  // Tiptap's insertContent may already have left a paragraph right after the
  // atom; put the caret in it instead of stacking another blank paragraph.
  if (doc.nodeAt(position)?.isTextblock) {
    editor.chain().focus().setTextSelection(position + 1).run();
    return;
  }
  editor.chain().focus().insertContentAt(position, { type: "paragraph" }).setTextSelection(position + 1).run();
}

export function insertBlockContent(
  editor: Editor | null,
  content: { type: string; attrs?: Record<string, unknown> },
) {
  if (!editor) return;
  const { selection } = editor.state;
  // Tiptap leaves an inserted block atom node-selected. A following ribbon
  // click would replace that node, so insert at the boundary after it instead.
  if (selection instanceof NodeSelection && selection.node.isBlock) {
    editor.chain().focus().insertContentAt(selection.to, content).run();
  } else {
    editor.chain().focus().insertContent(content).run();
  }
  caretAfterBlockAtom(editor);
}

// Insert an equation from the equation dialog. The freshly inserted display
// block is node-selected, so the next insertion must go after it rather than
// replace it through insertContent.
export function insertMathContent(
  editor: Editor | null,
  display: boolean,
  attrs: Record<string, unknown>,
) {
  insertBlockContent(editor, {
    type: display ? "mathBlock" : "mathInline",
    attrs,
  });
}
