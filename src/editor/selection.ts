import type { Editor } from "@tiptap/react";

// A comment is anchored to the characters it covers, so a selection holding
// only an inline atom (a citation, a footnote, an image) has nothing to mark:
// the thread would come back detached on the next source sync. Whitespace alone
// is not anchorable either, because the anchor is trimmed when it is restored.
export function selectionHasText(editor: Editor): boolean {
  const { from, to } = editor.state.selection;
  return from !== to && editor.state.doc.textBetween(from, to).trim().length > 0;
}
