import type { Node as ProseMirrorNode } from "@tiptap/pm/model";

// Section margins are positional: section 0 starts the document and the n-th
// top-level section-break node opens section n. These helpers keep the editor
// and the page-setup control reading that order the same way.

export function countSectionBreaks(doc: ProseMirrorNode): number {
  let count = 0;
  doc.forEach((node) => {
    if (node.type.name === "sectionBreak") count += 1;
  });
  return count;
}

export function sectionIndexAt(doc: ProseMirrorNode, caret: number): number {
  let index = 0;
  doc.forEach((node, offset) => {
    if (node.type.name === "sectionBreak" && offset < caret) index += 1;
  });
  return index;
}

// A section's margins are stored positionally, so a deleted break must take
// its entry with it. ProseMirror nodes are immutable and an unchanged node is
// the same object in the new tree, which is what tells a deleted break from
// the ones that only moved.
export function removedSectionBreakOrdinals(
  before: ProseMirrorNode,
  after: ProseMirrorNode,
): number[] {
  const remaining = new Set<ProseMirrorNode>();
  after.forEach((node) => {
    if (node.type.name === "sectionBreak") remaining.add(node);
  });
  const removed: number[] = [];
  let ordinal = 0;
  before.forEach((node) => {
    if (node.type.name !== "sectionBreak") return;
    if (!remaining.has(node)) removed.push(ordinal);
    ordinal += 1;
  });
  return removed;
}
