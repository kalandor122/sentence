import { Extension, type Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { normalizeTabStops } from "../lib/tabStops";
import type { TabStop } from "../lib/types";

/**
 * Word's Tabs dialog: per-paragraph stops the LaTeX writer turns into a
 * tabbing environment. The stops ride on the paragraph node as a global
 * attribute, so no node replacement is needed and the editor keeps them
 * across visual edits.
 */
export const TabStops = Extension.create({
  name: "sentenceTabStops",

  addGlobalAttributes() {
    return [
      {
        types: ["paragraph"],
        attributes: {
          tabStops: {
            default: null,
            parseHTML: (element) => {
              const raw = element.getAttribute("data-tab-stops");
              if (!raw) return null;
              try {
                const parsed: unknown = JSON.parse(raw);
                const stops = normalizeTabStops(parsed);
                return stops.length > 0 ? stops : null;
              } catch {
                return null;
              }
            },
            renderHTML: (attributes) => {
              const stops = normalizeTabStops(attributes.tabStops);
              return stops.length > 0
                ? { "data-tab-stops": JSON.stringify(stops) }
                : {};
            },
          },
        },
      },
    ];
  },
});

function paragraphAt(editor: Editor | null): PMNode | null {
  if (!editor) return null;
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth >= 0; depth -= 1) {
    const node = $from.node(depth);
    if (node.type.name === "paragraph") return node;
  }
  return null;
}

/** The tab stops on the paragraph holding the caret, for the dialog. */
export function tabStopsAt(editor: Editor | null): TabStop[] {
  if (!editor) return [];
  const paragraph = paragraphAt(editor);
  if (paragraph) return normalizeTabStops(paragraph.attrs.tabStops);
  // A whole-document or multi-block selection starts outside any paragraph;
  // read the first paragraph the selection touches.
  const { from, to } = editor.state.selection;
  let first: PMNode | null = null;
  editor.state.doc.nodesBetween(from, to, (node: PMNode) => {
    if (!first && node.type.name === "paragraph") first = node;
  });
  return first ? normalizeTabStops((first as PMNode).attrs.tabStops) : [];
}

/** Set or clear the tab stops on every paragraph the selection touches. */
export function setTabStops(editor: Editor | null, stops: TabStop[]): void {
  if (!editor) return;
  const normalized = normalizeTabStops(stops);
  const value = normalized.length > 0 ? normalized : null;
  const { state, view } = editor;
  const { from, to } = state.selection;
  const tr = state.tr;
  let touched = false;
  state.doc.nodesBetween(from, to, (node: PMNode, pos: number) => {
    if (node.type.name !== "paragraph") return;
    tr.setNodeMarkup(pos, undefined, { ...node.attrs, tabStops: value });
    touched = true;
  });
  if (!touched) {
    if (!paragraphAt(editor)) return;
    editor.chain().updateAttributes("paragraph", { tabStops: value }).run();
    return;
  }
  // The dialog owns focus while it is open; dispatching keeps the caret in the
  // document instead of stealing it back.
  view.dispatch(tr);
}

/** Insert a tab character at the caret. */
export function insertTab(editor: Editor | null): void {
  if (!editor) return;
  editor.chain().focus().insertContent("\t").run();
}
