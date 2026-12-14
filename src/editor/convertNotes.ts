import type { Editor } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";

export type NoteKind = "footnote" | "endnote";

// Count the anchors of each note kind so the ribbon only offers a conversion
// that has notes to move.
export function noteCounts(editor: Editor | null): Record<NoteKind, number> {
  const counts: Record<NoteKind, number> = { footnote: 0, endnote: 0 };
  if (!editor) return counts;
  editor.state.doc.descendants((node) => {
    if (node.type.name === "footnote") counts.footnote += 1;
    else if (node.type.name === "endnote") counts.endnote += 1;
    return true;
  });
  return counts;
}

// Rewrite every note anchor of one kind to the other in one transaction, so a
// single undo puts all of them back. Both nodes are inline atoms with the same
// attrs (text and optional pinned number), so the conversion swaps the node
// type and keeps each note's text and marker.
export function convertNotesInEditor(editor: Editor, target: NoteKind): number {
  if (editor.isDestroyed || !editor.isEditable) return 0;
  const source: NoteKind = target === "endnote" ? "footnote" : "endnote";
  const nodeType = editor.schema.nodes[target];
  if (!nodeType) return 0;
  const positions: number[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === source) positions.push(pos);
    return true;
  });
  if (positions.length === 0) return 0;
  // A conversion is its own undo step even when it follows an edit in quick
  // succession: without closing the open history group, one undo would revert
  // the edit before it as well as the conversion.
  const tr = closeHistory(editor.state.tr);
  // Replace from the end so earlier positions stay valid even if the two node
  // types ever differ in size.
  for (const pos of positions.reverse()) {
    const node = tr.doc.nodeAt(pos);
    if (!node || node.type.name !== source) continue;
    tr.setNodeMarkup(pos, nodeType, node.attrs);
  }
  editor.view.dispatch(tr);
  editor.view.focus();
  return positions.length;
}
