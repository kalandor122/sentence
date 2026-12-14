import { Extension } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

const listNumberingKey = new PluginKey("sentenceListNumbering");

function listStart(node: ProseMirrorNode): number {
  const start = Number(node.attrs.start ?? 1);
  return Number.isSafeInteger(start) ? start : 1;
}

// Walk the document in order, keeping the last number each enumerate level
// reached. LaTeX's enumi-enumiv counters are global and survive both the
// paragraphs between two lists and the parent item a nested list sits under,
// so a resumed list at any level counts on from the previous list at that
// level. Itemize does not consume an enumerate counter, so it leaves the
// level unchanged.
function decorateLists(
  node: ProseMirrorNode,
  pos: number,
  level: number,
  ends: Array<number | null>,
  decorations: Decoration[],
): void {
  // A list in a table cell is exported as a nested tabular with explicit
  // numbers, not an enumerate, so it neither continues nor moves a counter.
  if (node.type.name === "table") return;
  // The doc is not wrapped in an opening token, so its children start at its
  // own position; every other node's content starts one past it.
  let childPos = node.type.name === "doc" ? pos : pos + 1;
  node.forEach((child) => {
    if (child.type.name === "orderedList") {
      const resumed = child.attrs.resume === true;
      const previous = ends[level] ?? null;
      const start = resumed && previous !== null ? previous + 1 : listStart(child);
      // A resumed list would draw "1." from its own empty start attribute
      // while the PDF counts on from the previous list, so the page is given
      // the number the export will print.
      if (resumed && previous !== null) {
        decorations.push(
          Decoration.node(childPos, childPos + child.nodeSize, {
            start: String(start),
          }),
        );
      }
      ends[level] = start + child.childCount - 1;
      decorateLists(child, childPos, level + 1, ends, decorations);
    } else {
      decorateLists(child, childPos, level, ends, decorations);
    }
    childPos += child.nodeSize;
  });
}

/**
 * Display-only numbering for continued lists. enumitem's [resume] makes the
 * exported PDF keep counting, but the editor draws each <ol> from its own
 * start attribute, so without this the page would show "1." for a list the
 * PDF numbers 3. The decoration changes the page only: the document keeps the
 * resume flag and never serialises a start the export would then repeat.
 */
export const ListNumbering = Extension.create({
  name: "listNumbering",

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: listNumberingKey,
        props: {
          decorations(state) {
            const decorations: Decoration[] = [];
            decorateLists(state.doc, 0, 0, [], decorations);
            return DecorationSet.create(state.doc, decorations);
          },
        },
      }),
    ];
  },
});
