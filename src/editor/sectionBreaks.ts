import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { SectionSetup } from "../lib/types";

// Section margins are positional: section 0 starts the document and the n-th
// top-level section-break node opens section n. These helpers keep the editor
// and the page-setup control reading that order the same way.

export interface SectionBreakAt {
  node: ProseMirrorNode;
  ordinal: number;
}

export function topLevelSectionBreaks(doc: ProseMirrorNode): SectionBreakAt[] {
  const breaks: SectionBreakAt[] = [];
  doc.forEach((node) => {
    if (node.type.name === "sectionBreak") {
      breaks.push({ node, ordinal: breaks.length });
    }
  });
  return breaks;
}

export function countSectionBreaks(doc: ProseMirrorNode): number {
  return topLevelSectionBreaks(doc).length;
}

export function sectionIndexAt(doc: ProseMirrorNode, caret: number): number {
  let index = 0;
  doc.forEach((node, offset) => {
    if (node.type.name === "sectionBreak" && offset < caret) index += 1;
  });
  return index;
}

// Keep the page setup array in step with the breaks in the document. A
// deleted break hands its setup to `removed`, keyed by the node object:
// ProseMirror history restores that same object on undo, so a restored break
// gets its margins and header/footer links back. A pasted break is a new node
// and starts with the section's margins but links its header and footer to
// previous, which is Word's default for a new section.
export function reconcileSectionSetups(
  sections: SectionSetup[],
  before: ProseMirrorNode,
  after: ProseMirrorNode,
  removed: Map<ProseMirrorNode, SectionSetup>,
  fallback: SectionSetup,
): SectionSetup[] {
  const beforeBreaks = topLevelSectionBreaks(before);
  const afterBreaks = topLevelSectionBreaks(after);
  const afterNodes = new Set(afterBreaks.map((entry) => entry.node));
  const beforeNodes = new Set(beforeBreaks.map((entry) => entry.node));
  let next = sections;
  const ensureCopy = () => {
    if (next === sections) next = [...sections];
  };
  // A new or pasted boundary inherits the page setup of the section before it,
  // but page numbering continues from the previous section rather than
  // restarting again at the same value, a start type chosen for that earlier
  // boundary does not describe the fresh one, and its header and footer link to
  // previous, which is Word's default for a new section.
  const inherited = (source: SectionSetup): SectionSetup => ({
    margins: source.margins,
  });
  // Remove in descending order so the earlier ordinals still index the array
  // they came from.
  for (let index = beforeBreaks.length - 1; index >= 0; index -= 1) {
    const { node, ordinal } = beforeBreaks[index];
    if (afterNodes.has(node)) continue;
    if (ordinal + 1 >= next.length) continue;
    ensureCopy();
    removed.set(node, next[ordinal + 1]);
    next.splice(ordinal + 1, 1);
  }
  for (const { node, ordinal } of afterBreaks) {
    if (beforeNodes.has(node)) continue;
    const restored = removed.get(node);
    if (restored) removed.delete(node);
    ensureCopy();
    while (next.length <= ordinal) {
      next.push(inherited(next[next.length - 1] ?? fallback));
    }
    next.splice(ordinal + 1, 0, restored ?? inherited(next[ordinal] ?? fallback));
  }
  return next;
}
