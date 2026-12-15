import { Extension, type Editor } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

interface FormattingMarksState {
  enabled: boolean;
  decorations: DecorationSet;
}

const formattingMarksKey = new PluginKey<FormattingMarksState>("sentenceFormattingMarks");

// Word draws the paragraph mark at the end of every paragraph-level block,
// headings included; the block's text stays untouched.
const PARAGRAPH_BLOCKS = new Set(["paragraph", "heading"]);

function paragraphMarkElement(): HTMLElement {
  const mark = document.createElement("span");
  mark.className = "formatting-mark formatting-mark-paragraph";
  mark.dataset.formattingMark = "paragraph";
  mark.setAttribute("aria-hidden", "true");
  mark.textContent = "¶";
  return mark;
}

function collectMarkDecorations(
  node: ProseMirrorNode,
  contentStart: number,
  decorations: Decoration[],
): void {
  node.forEach((child, offset) => {
    const position = contentStart + offset;
    if (child.isText) {
      const text = child.text ?? "";
      for (let index = 0; index < text.length; index += 1) {
        const character = text[index];
        const kind = character === " " ? "space" : character === "\t" ? "tab" : null;
        if (!kind) continue;
        decorations.push(
          Decoration.inline(position + index, position + index + 1, {
            class: `formatting-mark formatting-mark-${kind}`,
            "data-formatting-mark": kind,
          }),
        );
      }
      return;
    }
    collectMarkDecorations(child, position + 1, decorations);
    if (PARAGRAPH_BLOCKS.has(child.type.name)) {
      decorations.push(
        Decoration.widget(position + child.nodeSize - 1, paragraphMarkElement, { side: 1 }),
      );
    }
  });
}

/**
 * Display-only nonprinting characters for Word's Show/Hide ¶ command. Spaces,
 * tabs and paragraph ends are ProseMirror decorations built from the current
 * document, so they never enter the document model, the undo history or the
 * LaTeX source.
 */
export function formattingMarkDecorations(doc: ProseMirrorNode): DecorationSet {
  const decorations: Decoration[] = [];
  collectMarkDecorations(doc, 0, decorations);
  return decorations.length > 0 ? DecorationSet.create(doc, decorations) : DecorationSet.empty;
}

export const FormattingMarks = Extension.create({
  name: "sentenceFormattingMarks",

  addProseMirrorPlugins() {
    return [
      new Plugin<FormattingMarksState>({
        key: formattingMarksKey,
        state: {
          init: () => ({ enabled: false, decorations: DecorationSet.empty }),
          apply(transaction, value, _oldState, newState) {
            const next = transaction.getMeta(formattingMarksKey) as boolean | undefined;
            if (next !== undefined) {
              return {
                enabled: next,
                decorations: next
                  ? formattingMarkDecorations(newState.doc)
                  : DecorationSet.empty,
              };
            }
            if (!value.enabled || !transaction.docChanged) return value;
            return {
              enabled: true,
              decorations: formattingMarkDecorations(newState.doc),
            };
          },
        },
        props: {
          decorations(state) {
            return formattingMarksKey.getState(state)?.decorations ?? DecorationSet.empty;
          },
        },
      }),
    ];
  },
});

/** Turn the formatting marks on or off without touching the document. */
export function setFormattingMarks(editor: Editor, enabled: boolean): void {
  if (editor.isDestroyed) return;
  const current = formattingMarksKey.getState(editor.state);
  if (current?.enabled === enabled) return;
  editor.view.dispatch(
    editor.state.tr
      .setMeta(formattingMarksKey, enabled)
      .setMeta("addToHistory", false),
  );
}
