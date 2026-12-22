export interface TextEdit {
  text: string;
  caret: number;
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
