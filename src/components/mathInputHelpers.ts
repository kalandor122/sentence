export interface TextEdit {
  text: string;
  caret: number;
}

const PAIRS: Record<string, string> = {
  "(": ")",
  "{": "}",
  "|": "|",
};

const CLOSERS = new Set([")", "}", "|"]);

/** The ASCII-letter word immediately before the caret, if any. */
export function suggestionWordAtCaret(
  text: string,
  caret: number,
): { word: string; start: number } {
  const clamped = Math.max(0, Math.min(caret, text.length));
  const match = /[A-Za-z]+$/.exec(text.slice(0, clamped));
  if (match === null) return { word: "", start: clamped };
  return { word: match[0], start: clamped - match[0].length };
}

/** Replace the typed word range [wordStart, caret) with an accepted suggestion. */
export function replaceSuggestion(
  text: string,
  wordStart: number,
  caret: number,
  insert: string,
): TextEdit {
  const start = Math.max(0, Math.min(wordStart, text.length));
  const end = Math.max(start, Math.min(caret, text.length));
  return {
    text: text.slice(0, start) + insert + text.slice(end),
    caret: start + insert.length,
  };
}

/** Insert text at the selection and place the caret caretFromEnd chars from its end. */
export function insertAtSelection(
  text: string,
  start: number,
  end: number,
  insert: string,
  caretFromEnd: number,
): TextEdit {
  const from = Math.max(0, Math.min(start, text.length));
  const to = Math.max(from, Math.min(end, text.length));
  const nextText = text.slice(0, from) + insert + text.slice(to);
  const offset = Math.max(0, Math.min(caretFromEnd, insert.length));
  const caret = from + insert.length - offset;
  return { text: nextText, caret };
}

/**
 * Desmos-style delimiter pairing for a collapsed caret: opening (), {}, | inserts
 * the matching closer, typing a closer directly before the same closer skips over
 * it, and Backspace inside an empty pair removes both characters.
 */
export function autoPairEdit(
  text: string,
  start: number,
  end: number,
  key: string,
): TextEdit | null {
  if (start !== end) return null;
  const caret = Math.max(0, Math.min(start, text.length));
  if (key === "Backspace") {
    if (caret === 0) return null;
    const before = text[caret - 1];
    const after = text[caret];
    if (after !== undefined && PAIRS[before] === after) {
      return {
        text: text.slice(0, caret - 1) + text.slice(caret + 1),
        caret: caret - 1,
      };
    }
    return null;
  }
  if (CLOSERS.has(key)) {
    if (text[caret] === key) {
      return { text, caret: caret + 1 };
    }
    if (key !== "|") return null;
  }
  const close = PAIRS[key];
  if (close === undefined) return null;
  return {
    text: text.slice(0, caret) + key + close + text.slice(caret),
    caret: caret + 1,
  };
}
