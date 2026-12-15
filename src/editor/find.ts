import { Extension, type Editor } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

export interface FindRange {
  from: number;
  to: number;
}

export interface FindMatch {
  ranges: FindRange[];
}

export interface FindOptions {
  matchCase: boolean;
  wholeWord: boolean;
}

export const NO_FIND_OPTIONS: FindOptions = { matchCase: false, wholeWord: false };

const WORD_CHAR = /[\p{L}\p{N}_]/u;

function charBefore(text: string, index: number): string {
  if (index <= 0) return "";
  const low = text.charCodeAt(index - 1);
  if (low >= 0xdc00 && low <= 0xdfff && index >= 2) {
    const high = text.charCodeAt(index - 2);
    if (high >= 0xd800 && high <= 0xdbff) return text.slice(index - 2, index);
  }
  return text.slice(index - 1, index);
}

function charAt(text: string, index: number): string {
  if (index >= text.length) return "";
  const high = text.charCodeAt(index);
  if (high >= 0xd800 && high <= 0xdbff && index + 1 < text.length) {
    const low = text.charCodeAt(index + 1);
    if (low >= 0xdc00 && low <= 0xdfff) return text.slice(index, index + 2);
  }
  return text.slice(index, index + 1);
}

function nextIndex(text: string, index: number): number {
  const code = text.codePointAt(index) ?? 0;
  return index + (code > 0xffff ? 2 : 1);
}

function isWholeWord(text: string, from: number, to: number): boolean {
  const before = charBefore(text, from);
  const after = charAt(text, to);
  return (!before || !WORD_CHAR.test(before)) && (!after || !WORD_CHAR.test(after));
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function findTextRanges(
  text: string,
  query: string,
  options: FindOptions = NO_FIND_OPTIONS,
): FindRange[] {
  if (!query) return [];
  // The regex matches in the original string, so case folding that changes
  // length (for example İ -> i̇) cannot shift the returned offsets.
  const pattern = new RegExp(escapeRegExp(query), options.matchCase ? "gu" : "giu");
  const ranges: FindRange[] = [];
  let match = pattern.exec(text);
  while (match) {
    const from = match.index;
    const to = from + match[0].length;
    if (!options.wholeWord || isWholeWord(text, from, to)) {
      ranges.push({ from, to });
    } else {
      pattern.lastIndex = nextIndex(text, from);
    }
    match = pattern.exec(text);
  }
  return ranges;
}

// Replace matches in plain text (the source pane) without touching anything
// that did not match. Targets are applied right-to-left so earlier offsets stay
// valid as the string changes.
export function replaceTextMatches(
  text: string,
  query: string,
  replacement: string,
  options: FindOptions = NO_FIND_OPTIONS,
  all = true,
  current = 0,
): string {
  if (!query) return text;
  const matches = findTextRanges(text, query, options);
  if (!matches.length) return text;
  const indexed = matches[Math.min(Math.max(current, 0), matches.length - 1)];
  const targets = all ? [...matches].reverse() : indexed ? [indexed] : [];
  let next = text;
  for (const range of targets) {
    next = next.slice(0, range.from) + replacement + next.slice(range.to);
  }
  return next;
}

// Flatten the ProseMirror document into searchable text while keeping a map
// back to document positions. Text splits caused by marks stay searchable;
// block boundaries become newlines so matches cannot cross paragraphs.
export function findDocumentMatches(
  doc: ProseMirrorNode,
  query: string,
  options: FindOptions = NO_FIND_OPTIONS,
): FindMatch[] {
  if (!query) return [];
  let text = "";
  const segments: Array<{ start: number; end: number; pos: number }> = [];
  doc.descendants((node, pos) => {
    if (node.isText && node.text) {
      segments.push({ start: text.length, end: text.length + node.text.length, pos });
      text += node.text;
    } else if (node.isBlock && text.length) {
      text += "\n";
    }
  });

  const matches: FindMatch[] = [];
  for (const found of findTextRanges(text, query, options)) {
    const ranges: FindRange[] = [];
    for (const segment of segments) {
      const start = Math.max(found.from, segment.start);
      const end = Math.min(found.to, segment.end);
      if (start < end) {
        ranges.push({
          from: segment.pos + start - segment.start,
          to: segment.pos + end - segment.start,
        });
      }
    }
    if (ranges.length) matches.push({ ranges });
  }
  return matches;
}

// Apply Replace / Replace all to a ProseMirror state. Returns the transaction
// so the caller can dispatch it (the editor records it in history) or inspect
// the resulting document; null means nothing changed.
export function replaceDocumentMatches(
  source: { doc: ProseMirrorNode; tr: Transaction },
  query: string,
  replacement: string,
  options: FindOptions = NO_FIND_OPTIONS,
  all = true,
  current = 0,
): Transaction | null {
  if (!query) return null;
  const matches = findDocumentMatches(source.doc, query, options);
  if (!matches.length) return null;
  const indexed = matches[Math.min(Math.max(current, 0), matches.length - 1)];
  const targets = all ? [...matches].reverse() : indexed ? [indexed] : [];
  // A replace-all is its own undo step even when it follows an edit in quick
  // succession: closing the open history group keeps one undo to the replace.
  const tr = closeHistory(source.tr);
  for (const match of targets) {
    const ranges = match.ranges;
    if (!ranges.length) continue;
    tr.insertText(replacement, ranges[0].from, ranges[ranges.length - 1].to);
  }
  return tr.docChanged ? tr : null;
}

interface FindPluginState {
  query: string;
  current: number;
  matchCase: boolean;
  wholeWord: boolean;
}

const findKey = new PluginKey<FindPluginState>("sentenceFind");

export const FindHighlight = Extension.create({
  name: "findHighlight",

  addProseMirrorPlugins() {
    return [
      new Plugin<FindPluginState>({
        key: findKey,
        state: {
          init: () => ({ query: "", current: 0, matchCase: false, wholeWord: false }),
          apply(tr, value) {
            const meta = tr.getMeta(findKey) as Partial<FindPluginState> | undefined;
            return meta ? { ...value, ...meta } : value;
          },
        },
        props: {
          decorations(state) {
            const plugin = findKey.getState(state);
            if (!plugin || !plugin.query) return DecorationSet.empty;
            const matches = findDocumentMatches(state.doc, plugin.query, {
              matchCase: plugin.matchCase,
              wholeWord: plugin.wholeWord,
            });
            return DecorationSet.create(
              state.doc,
              matches.flatMap((match, index) =>
                match.ranges.map((range) =>
                  Decoration.inline(range.from, range.to, {
                    class: index === plugin.current ? "sentence-find-current" : "sentence-find-match",
                  }),
                ),
              ),
            );
          },
        },
      }),
    ];
  },
});

// ProseMirror's scrollIntoView follows the browser's DOM selection, which sits
// in the find input while the bar has focus, so it never reveals a match. Scroll
// the paginated page directly, centring the match when it is outside the view.
export function revealFindMatch(editor: Editor, range: FindRange): void {
  if (editor.isDestroyed) return;
  const scroller = editor.view.dom.closest<HTMLElement>(".visual-editor-scroll");
  if (!scroller) return;
  const bounds = scroller.getBoundingClientRect();
  const coords = editor.view.coordsAtPos(range.from);
  const height = coords.bottom - coords.top;
  if (coords.top >= bounds.top && coords.bottom <= bounds.bottom) return;
  scroller.scrollTop += coords.top - bounds.top - Math.max(0, (bounds.height - height) / 2);
}

export function setFindHighlight(
  editor: Editor,
  query: string,
  current: number,
  options: FindOptions = NO_FIND_OPTIONS,
): void {
  if (editor.isDestroyed) return;
  editor.view.dispatch(
    editor.state.tr
      .setMeta(findKey, {
        query,
        current,
        matchCase: options.matchCase,
        wholeWord: options.wholeWord,
      })
      .setMeta("addToHistory", false),
  );
}
