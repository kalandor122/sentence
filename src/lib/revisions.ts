import type { DocumentNode, Revision, SentenceDocument } from "./types";

type Path = (string | number)[];

export interface TextChange {
  kind: "text";
  path: Path;
  prefix: string;
  removed: string;
  inserted: string;
  suffix: string;
  // Kept verbatim: prefix + suffix can overlap for pure deletions, so the
  // changed text must not be reconstructed from the other fields.
  after: string;
}

interface ValueChange {
  kind: "value";
  path: Path;
  before: unknown;
  after: unknown;
}

export type Change = TextChange | ValueChange;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function textChange(path: Path, before: string, after: string): Change[] {
  let prefix = 0;
  while (prefix < before.length && prefix < after.length && before[prefix] === after[prefix]) {
    prefix += 1;
  }
  let suffix = 0;
  while (
    suffix < before.length - prefix &&
    suffix < after.length - prefix &&
    before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
  ) {
    suffix += 1;
  }
  const prefixText = before.slice(0, prefix);
  const suffixText = after.slice(after.length - suffix);
  const removed = before.slice(prefix, before.length - suffix);
  const inserted = after.slice(prefix, after.length - suffix);
  if (!removed && !inserted) return [];
  return [{ kind: "text", path, prefix: prefixText, removed, inserted, suffix: suffixText, after }];
}

// The editor materialises schema defaults on every node (TextAlign's
// `textAlign: null`, mark-split text runs), so a block that was not touched can
// still differ from its stored JSON. Align array items by their type and text
// only, so a split pairs against the paragraph it came from instead of leaving
// every unchanged block after it to be matched one position out of step.
function alignmentKey(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(alignmentKey).join("");
  if (isObject(value)) {
    if (typeof value.text === "string") return value.text;
    if (value.type === "hardBreak") return "\n";
    const type = typeof value.type === "string" ? value.type : "";
    return `${type}{${trackedAttributes(value)}${alignmentKey(value.content)}}`;
  }
  return JSON.stringify(value);
}

// Inserting an inline atom in the middle of a run splits the text around it.
// Pairing the unmatched nodes by index then reports the untouched tail as
// deleted and re-inserted, so a mid-sentence citation or equation is marked as
// if the rest of the paragraph had been typed too.
const INLINE_NODE_TYPES = new Set([
  "text",
  "citation",
  "crossReference",
  "indexEntry",
  "bookmark",
  "footnote",
  "endnote",
  "dateField",
  "mathInline",
  "inlineImage",
]);

function inlineText(items: unknown[]): string | null {
  let text = "";
  for (const item of items) {
    if (!isObject(item) || typeof item.type !== "string") return null;
    if (item.type === "text") text += String(item.text ?? "");
    else if (!INLINE_NODE_TYPES.has(item.type)) return null;
  }
  return text;
}

function changesBetween(before: unknown, after: unknown, path: Path): Change[] {
  if (before === after) return [];
  if (typeof before === "string" && typeof after === "string") {
    return textChange(path, before, after);
  }
  if (Array.isArray(before) && Array.isArray(after)) {
    const changes: Change[] = [];
    // Align unchanged items first. Comparing by raw index reports a bogus text
    // replacement when a paragraph is inserted ahead of another block.
    const matchedBefore = new Set<number>();
    const matchedAfter = new Set<number>();
    after.forEach((item, index) => {
      const found = before.findIndex((candidate, beforeIndex) =>
        !matchedBefore.has(beforeIndex) && alignmentKey(candidate) === alignmentKey(item));
      if (found >= 0) {
        matchedBefore.add(found);
        matchedAfter.add(index);
      }
    });
    const remainingBefore = before.map((_, index) => index).filter((index) => !matchedBefore.has(index));
    const remainingAfter = after.map((_, index) => index).filter((index) => !matchedAfter.has(index));
    // The split runs read the same once the atom is set aside, so only the
    // atoms changed: an atom on one side only was inserted or removed, while an
    // atom present on both sides may have had its own attributes edited.
    const textBefore = inlineText(remainingBefore.map((index) => before[index]));
    const textAfter = inlineText(remainingAfter.map((index) => after[index]));
    if (textBefore !== null && textAfter !== null && textBefore === textAfter) {
      const isAtom = (value: unknown) => isObject(value) && value.type !== "text";
      const beforeAtoms = remainingBefore.filter((index) => isAtom(before[index]));
      const afterAtoms = remainingAfter.filter((index) => isAtom(after[index]));
      const paired = Math.min(beforeAtoms.length, afterAtoms.length);
      for (let position = 0; position < paired; position += 1) {
        const left = before[beforeAtoms[position]];
        const right = after[afterAtoms[position]];
        if (isObject(left) && isObject(right) && left.type === right.type) {
          changes.push(...changesBetween(left, right, [...path, afterAtoms[position]]));
        } else {
          if (isObject(left)) changes.push({ kind: "value", path: [...path, beforeAtoms[position]], before: left, after: undefined });
          if (isObject(right)) changes.push({ kind: "value", path: [...path, afterAtoms[position]], before: undefined, after: right });
        }
      }
      for (const index of afterAtoms.slice(paired)) {
        changes.push({ kind: "value", path: [...path, index], before: undefined, after: after[index] });
      }
      for (const index of beforeAtoms.slice(paired)) {
        changes.push({ kind: "value", path: [...path, index], before: before[index], after: undefined });
      }
      return changes;
    }
    for (let position = 0; position < Math.max(remainingBefore.length, remainingAfter.length); position += 1) {
      const beforeIndex = remainingBefore[position];
      const afterIndex = remainingAfter[position];
      const left = beforeIndex === undefined ? undefined : before[beforeIndex];
      const right = afterIndex === undefined ? undefined : after[afterIndex];
      const index = afterIndex ?? beforeIndex ?? position;
      if (isObject(left) && isObject(right) && left.type !== right.type) {
        changes.push({ kind: "value", path: [...path, index], before: left, after: undefined });
        changes.push({ kind: "value", path: [...path, index], before: undefined, after: right });
      } else {
        changes.push(...changesBetween(left, right, [...path, index]));
      }
    }
    return changes;
  }
  if (isObject(before) && isObject(after)) {
    const changes: Change[] = [];
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    for (const key of keys) {
      changes.push(...changesBetween(before[key], after[key], [...path, key]));
    }
    return changes;
  }
  return [{ kind: "value", path, before, after }];
}

// Comments and formatting split a run of text into several nodes. The review
// decorations compare runs as one string: diffing raw nodes would align them by
// node, so the unchanged remainder of a split run looks deleted and re-inserted.
// Marks are dropped because a mark-only update is not a tracked change.
function mergeTextRuns(document: SentenceDocument): SentenceDocument {
  const visit = (nodes: DocumentNode[]): DocumentNode[] => {
    const result: DocumentNode[] = [];
    for (const node of nodes) {
      if (node.type === "text") {
        const previous = result[result.length - 1];
        if (previous?.type === "text") {
          result[result.length - 1] = { type: "text", text: `${previous.text ?? ""}${node.text ?? ""}` };
        } else {
          result.push({ type: "text", text: node.text ?? "" });
        }
        continue;
      }
      result.push(node.content ? { ...node, content: visit(node.content) } : node);
    }
    return result;
  };
  return { ...document, content: visit(document.content ?? []) };
}

function getAt(root: unknown, path: Path): unknown {
  let current: unknown = root;
  for (const part of path) {
    if (Array.isArray(current) && typeof part === "number") current = current[part];
    else if (isObject(current) && typeof part === "string") current = current[part];
    else return undefined;
  }
  return current;
}

function closestIndex(text: string, needle: string, expected: number): number {
  if (!needle) return -1;
  let best = -1;
  let bestDistance = Infinity;
  let from = 0;
  while (from <= text.length - needle.length) {
    const index = text.indexOf(needle, from);
    if (index < 0) break;
    const distance = Math.abs(index - expected);
    if (distance < bestDistance) {
      best = index;
      bestDistance = distance;
    }
    from = index + 1;
  }
  return best;
}

function undoText(current: string, change: TextChange): string {
  const { prefix, removed, inserted, suffix } = change;
  const expected = prefix.length;
  const changed = prefix + inserted + suffix;
  const index = closestIndex(current, changed, expected);
  if (index >= 0) {
    return current.slice(0, index) + prefix + removed + suffix + current.slice(index + changed.length);
  }
  if (inserted) {
    const insertedIndex = closestIndex(current, inserted, expected);
    if (insertedIndex >= 0) {
      return current.slice(0, insertedIndex) + removed + current.slice(insertedIndex + inserted.length);
    }
  }
  if (!inserted && suffix) {
    const prefixIndex = closestIndex(current, prefix, expected);
    if (prefixIndex >= 0) {
      const suffixIndex = current.indexOf(suffix, prefixIndex + prefix.length);
      if (suffixIndex >= 0) {
        return current.slice(0, prefixIndex + prefix.length) + removed + current.slice(suffixIndex);
      }
    }
  }
  return current;
}

function setValue(root: unknown, path: Path, value: string): void {
  if (path.length === 0) return;
  const parent = getAt(root, path.slice(0, -1));
  const key = path[path.length - 1];
  if (Array.isArray(parent) && typeof key === "number") parent[key] = value;
  else if (isObject(parent) && typeof key === "string") parent[key] = value;
}

function equalValue(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

// A mark (a comment, a link, bold) splits one run of text into several nodes, so
// the changed characters can live in a different node from the one the stored
// path names. Undo the change on the block's joined text, then rebuild the runs
// around it, so rejecting a merge still finds the inserted body text instead of
// leaving it in the merged block and restoring the paragraph beside it.
function undoBlockText(
  root: unknown,
  change: TextChange,
  beforeRoot?: unknown,
  liveComments?: Set<string>,
): boolean {
  const length = change.path.length;
  if (
    length < 5 ||
    change.path[length - 1] !== "text" ||
    change.path[length - 3] !== "content" ||
    typeof change.path[length - 2] !== "number"
  ) {
    return false;
  }
  const block = getAt(root, change.path.slice(0, -3));
  if (!isObject(block) || !Array.isArray(block.content)) return false;
  const nodes = block.content;
  if (!nodes.every((node) => isObject(node) && node.type === "text" && typeof node.text === "string")) return false;
  const text = nodes.map((node) => node.text as string).join("");
  const undone = undoText(text, change);
  if (undone === text) return false;
  let start = 0;
  while (start < text.length && start < undone.length && text[start] === undone[start]) start += 1;
  let before = text.length;
  let after = undone.length;
  while (before > start && after > start && text[before - 1] === undone[after - 1]) {
    before -= 1;
    after -= 1;
  }
  const characters: Array<{ char: string; marks: DocumentNode["marks"] }> = [];
  for (const node of nodes) {
    for (let index = 0; index < (node.text as string).length; index += 1) {
      characters.push({ char: (node.text as string)[index], marks: node.marks });
    }
  }
  const anchor = characters[start] ?? characters[characters.length - 1];
  // Deleted characters carry their marks in the pre-edit snapshot, not in the
  // text that replaced them (whose first run is often unformatted prose).
  const beforeBlock = beforeRoot === undefined ? undefined : getAt(beforeRoot, change.path.slice(0, -3));
  const beforeCharacters: Array<DocumentNode["marks"]> = [];
  if (isObject(beforeBlock) && Array.isArray(beforeBlock.content)) {
    for (const node of beforeBlock.content) {
      if (!isObject(node) || node.type !== "text" || typeof node.text !== "string") continue;
      const marks = (node.marks as DocumentNode["marks"])?.filter((mark) => mark.type !== "comment");
      for (let index = 0; index < node.text.length; index += 1) beforeCharacters.push(marks);
    }
  }
  const inserted = Array.from(undone.slice(start, after)).map((char, offset) => {
    const fromBefore = beforeCharacters[start + offset];
    const marks = fromBefore !== undefined ? fromBefore : anchor?.marks;
    return { char, marks: marks && marks.length > 0 ? marks : undefined };
  });
  const result: DocumentNode[] = [];
  for (const item of [...characters.slice(0, start), ...inserted, ...characters.slice(before)]) {
    const previous = result[result.length - 1];
    if (previous && equalValue(previous.marks, item.marks)) {
      previous.text = `${previous.text ?? ""}${item.char}`;
    } else {
      result.push({ type: "text", text: item.char, ...(item.marks ? { marks: item.marks } : {}) });
    }
  }
  block.content = result;
  return true;
}

function undoValue(root: unknown, change: ValueChange): void {
  if (change.path.length === 0) return;
  const parent = getAt(root, change.path.slice(0, -1));
  const key = change.path[change.path.length - 1];
  if (Array.isArray(parent) && typeof key === "number") {
    // `change.after` comes from snapshots whose adjacent text runs were merged
    // (and their marks dropped), while the live document still carries the
    // editor's mark-split runs. Match by text and structure too, or rejecting an
    // inserted paragraph (such as a paragraph split) never finds it to remove.
    const matchesAfter = (item: unknown) =>
      equalValue(item, change.after) ||
      (change.after !== undefined && alignmentKey(item) === alignmentKey(change.after));
    let index = matchesAfter(parent[key]) ? key : -1;
    if (index < 0) index = parent.findIndex(matchesAfter);
    if (change.before === undefined) {
      if (index >= 0) parent.splice(index, 1);
    } else if (change.after === undefined) {
      parent.splice(Math.min(key, parent.length), 0, change.before);
    } else if (index >= 0) {
      parent[index] = change.before;
    }
  } else if (isObject(parent) && typeof key === "string") {
    if (change.before === undefined) delete parent[key];
    else parent[key] = change.before;
  }
}

// Tracked changes record text edits, so a mark-only update (a comment mark, a
// link, formatting) must not become part of the next revision. Marks also split
// text nodes, so compare the characters rather than the raw document JSON.
// This mirrors documentPlainText but keeps trailing whitespace: typing a space
// is still a real edit that the revision must be able to undo.
export function trackedText(document: SentenceDocument): string {
  return (document.content ?? []).map(plainNodeText).join("");
}

function plainNodeText(node: unknown): string {
  if (typeof node === "string") return node;
  if (!isObject(node)) return "";
  if (typeof node.text === "string") return node.text;
  if (node.type === "hardBreak") return "\n";
  if (node.type === "footnote" || node.type === "endnote") {
    const text = node.attrs;
    const value = isObject(text) ? text.text : undefined;
    return typeof value === "string" ? value : "";
  }
  return Array.isArray(node.content) ? node.content.map(plainNodeText).join("") : "";
}

// An atom keeps its content in attributes instead of child nodes, so editing a
// citation key or an equation body changes the document and the exported LaTeX
// without changing any text run. Those attributes count as content; a block's
// formatting attributes (alignment, heading level) still stay out.
export const ATOM_NODE_TYPES = new Set([
  "citation",
  "crossReference",
  "indexEntry",
  "bookmark",
  "footnote",
  "endnote",
  "dateField",
  "mathInline",
  "mathBlock",
  "image",
  "inlineImage",
]);

function trackedAttributes(node: { type?: unknown; attrs?: unknown }): string {
  if (typeof node.type !== "string" || !ATOM_NODE_TYPES.has(node.type) || !isObject(node.attrs)) return "";
  // Schema defaults are materialised on load, so an absent or default value must
  // read the same as a stored one: only values that carry content count.
  return Object.entries(node.attrs)
    .filter(([, value]) => value !== null && value !== undefined && value !== false && value !== "")
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([name, value]) => `${name}=${JSON.stringify(value)}`)
    .join(",");
}

// Structural edits need their own signature: splitting a paragraph or adding an
// empty one leaves the joined text unchanged ("Only paragraph" is the same
// characters as "Only" + " paragraph"), so a text-only comparison would fold the
// block change into the next revision's baseline and rejecting that revision
// would leave the empty block behind. Marks stay out of the comparison so a
// comment or formatting change is still not a tracked edit.
export function trackedShape(document: SentenceDocument): string {
  const visit = (node: DocumentNode): string => {
    if (typeof node.text === "string") return node.text;
    if (node.type === "hardBreak") return "\n";
    return `${node.type}{${trackedAttributes(node)}}${(node.content ?? []).map(visit).join("")}`;
  };
  return (document.content ?? []).map(visit).join("");
}

// Review cards preview before and after text, and a structural edit can add no
// words at all. Keep block breaks and mark empty blocks so an inserted paragraph
// break does not render as two identical previews.
export function revisionText(document: SentenceDocument): string {
  // An inline atom is rendered as its label with no surrounding spaces of its
  // own. Keep it from running into the words on either side in a card preview:
  // a citation inserted after a full stop would otherwise read
  // "... language.[sentence2026]" instead of naming the atom as a separate
  // insertion.
  const join = (nodes: DocumentNode[]): string => {
    let text = "";
    let previousAtom = false;
    for (const node of nodes) {
      const part = visit(node);
      if (!part) continue;
      const atom = ATOM_NODE_TYPES.has(node.type);
      if (text && atom && !previousAtom && !/\s$/.test(text)) text += " ";
      else if (text && previousAtom && atom) text += " ";
      else if (text && previousAtom && !atom && !/^\s/.test(part)) text += " ";
      text += part;
      previousAtom = atom;
    }
    return text;
  };
  const visit = (node: DocumentNode): string => {
    if (typeof node.text === "string") return node.text;
    if (node.type === "hardBreak") return "\n";
    if (node.type === "footnote" || node.type === "endnote") {
      const text = node.attrs?.text;
      return typeof text === "string" ? text : "";
    }
    // An atom's content lives in its attributes, so the preview has to print it
    // too; otherwise a citation-key or equation edit reads as the same text
    // before and after.
    if (node.type === "citation") {
      const key = node.attrs?.key;
      // A citation with no key still has to name itself, for the same reason as
      // an empty equation below: otherwise the card reads as a no-op.
      return typeof key === "string" && key ? `[${key}]` : "[citation]";
    }
    if (node.type === "mathInline" || node.type === "mathBlock") {
      const latex = node.attrs?.latex;
      // An empty equation still has to name itself in the preview, or inserting
      // one reads as an identical before/after card even though the document
      // changed.
      return typeof latex === "string" && latex.trim() ? latex : "[equation]";
    }
    if (node.type === "crossReference") {
      const label = node.attrs?.label;
      return typeof label === "string" && label ? `ref: ${label}` : "[cross reference]";
    }
    if (node.type === "indexEntry") {
      const term = node.attrs?.term;
      return typeof term === "string" && term ? `index: ${term}` : "[index entry]";
    }
    if (node.type === "dateField") {
      const format = node.attrs?.format;
      return typeof format === "string" && format ? `[date: ${format}]` : "[date]";
    }
    if (node.type === "bookmark") {
      const name = node.attrs?.name;
      return typeof name === "string" && name ? `bookmark: ${name}` : "[bookmark]";
    }
    if (node.type === "image" || node.type === "inlineImage") {
      const alt = node.attrs?.alt;
      const path = node.attrs?.path ?? node.attrs?.src;
      const label = typeof alt === "string" && alt ? alt : typeof path === "string" ? path : "";
      return label ? `[image: ${label}]` : "[image]";
    }
    if (node.type === "pageBreak" || node.type === "columnBreak" || node.type === "continuousBreak") {
      const label =
        node.type === "columnBreak"
          ? "column break"
          : node.type === "continuousBreak"
            ? "continuous break"
            : "page break";
      return `\n[${label}]\n`;
    }
    if (node.type === "toc") return "\n[table of contents]\n";
    if (node.type === "listOfFigures") return "\n[list of figures]\n";
    if (node.type === "listOfTables") return "\n[list of tables]\n";
    // A table row is structure, not a paragraph: an inserted row would otherwise
    // preview as a run of bare "¶" placeholders with nothing naming the row the
    // reviewer is accepting or rejecting. Name the row and its cells instead.
    if (node.type === "tableRow") {
      const cells = (node.content ?? []).map((cell) => (isObject(cell) ? join(cell.content ?? []).trim() : "") || "¶");
      return `[row: ${cells.join(" | ")}]\n`;
    }
    const inner = join(node.content ?? []);
    if (["paragraph", "heading", "listItem", "blockquote"].includes(node.type)) {
      return `${inner || "¶"}\n`;
    }
    // Any other attribute-only atom still has to identify itself: a card whose
    // before and after read the same cannot show what was inserted.
    return inner || (trackedAttributes(node) ? `[${node.type}]` : "");
  };
  return join(document.content ?? []).trim();
}

// A change that a snapshot cannot print (an atom type added since the snapshot
// was written, or an attribute-only leaf) still has to name itself in the card.
// A text node is already part of the joined preview, so print its characters
// rather than a node name: whitespace becomes "[space]" in changePreviewText
// and never a bogus "[text]" beside a real inserted atom.
function changeValueText(value: unknown): string {
  if (Array.isArray(value)) return value.map(changeValueText).join("");
  if (isObject(value) && typeof value.type === "string") {
    if (value.type === "text") return typeof value.text === "string" ? value.text : "";
    return revisionText({ type: "doc", content: [value as unknown as DocumentNode] }) || `[${value.type}]`;
  }
  return typeof value === "string" ? value : "";
}

// Only structural nodes are labels worth adding outside the preview window: a
// text node's characters are already in the window, and its whitespace is not
// an atom the reviewer needs named. Whitespace inserted as text is still named
// for the card's description, where the preview itself may be clipped.
function insertedNodeLabel(change: Change): string {
  if (change.kind === "text") {
    return change.inserted && !change.inserted.trim() ? "[space]" : "";
  }
  if (change.after === undefined) return "";
  if (isObject(change.after) && change.after.type === "text") return "";
  return changeValueText(change.after);
}

// The atoms a revision added, named the same way the card previews name them.
// History uses this for the card's accessible description, so a screen reader
// user hears which citation key or equation was inserted without having to
// compare the two previews.
export function revisionInsertedLabels(revision: Revision): string[] {
  const changes = revisionChanges(revision);
  const atoms = changes
    .filter((change) =>
      change.kind === "value" &&
      change.after !== undefined &&
      (isObject(change.after) || Array.isArray(change.after)),
    )
    .map(insertedNodeLabel)
    .filter(Boolean);
  // Whitespace beside a real inserted atom (the separator before a citation)
  // is not worth announcing. Only a revision whose insertion is whitespace
  // alone needs the marker to distinguish it from a no-op.
  if (atoms.length > 0) return atoms;
  return changes
    .filter((change) => change.kind === "text")
    .map(insertedNodeLabel)
    .filter(Boolean);
}

function changePreviewText(changes: Change[]): { before: string; after: string } {
  const before: string[] = [];
  const after: string[] = [];
  for (const change of changes) {
    if (change.kind === "text") {
      if (change.removed) before.push(change.removed);
      if (change.inserted) after.push(change.inserted);
    } else {
      if (change.before !== undefined) before.push(changeValueText(change.before));
      if (change.after !== undefined) after.push(changeValueText(change.after));
    }
  }
  // Trim the surrounding context, but keep a run that is only whitespace: a
  // tracked space adds no visible characters, and dropping it would leave the
  // card with two identical previews.
  const join = (parts: string[]) =>
    parts
      .map((part) => part.trim() || (part ? "[space]" : ""))
      .filter(Boolean)
      .join(" ");
  return { before: join(before), after: join(after) };
}

// Whitespace can be the whole change: a trailing space is trimmed from the
// snapshot, and a stored preview can carry it invisibly. Collapse runs to
// decide whether two previews would look the same to a reviewer.
function collapsesToSameText(left: string, right: string): boolean {
  // Collapse horizontal whitespace only: a line break is visible in a card and
  // must not be folded into the same text as a space. Trim removes the outer
  // whitespace that a snapshot already drops.
  const collapse = (text: string) => text.replace(/[^\S\r\n]+/g, " ").trim();
  return collapse(left) === collapse(right);
}

// Name the whitespace that a stored preview pair changed, so raw trailing
// spaces cannot leave the card with two visually identical sides.
function whitespaceChangeLabels(before: string, after: string): { before: string; after: string } | null {
  if (before === after || !collapsesToSameText(before, after)) return null;
  return changePreviewText(textChange([], before, after));
}

function appendChange(snapshot: string, change: string): string {
  if (!change || snapshot.includes(change)) return snapshot;
  if (!snapshot) return change;
  return `${snapshot}${/\s$/.test(snapshot) ? "" : " "}${change}`;
}

const REVISION_PREVIEW_LENGTH = 180;
const REVISION_PREVIEW_CONTEXT = 40;
const REVISION_PREVIEW_ELLIPSIS = " … ";

// Open the window on a word boundary: a preview that begins mid-word
// ("mpactly: meaning ...") hides the sentence the change belongs to, so the
// reviewer cannot tell what the inserted atom was added to.
function previewWindowStart(before: string, changeStart: number): number {
  const start = Math.max(0, changeStart - REVISION_PREVIEW_CONTEXT);
  if (start === 0) return 0;
  const boundary = Math.max(
    before.lastIndexOf(" ", start),
    before.lastIndexOf("\n", start),
    before.lastIndexOf("\t", start),
  );
  // A long word (a URL, a compound, a LaTeX command) can put the nearest
  // boundary more than a few characters back. Cutting inside it still hides
  // the word the change belongs to, so prefer the boundary however far it is.
  return boundary >= 0 ? boundary + 1 : start;
}

// A card preview is a window around the change with a little context. A single
// revision can hold more than one change (a deletion near the start and an
// insertion at the end), and the first window would then hide the inserted
// atom. When the last change falls outside it, show the start of the change and
// an elided tail that still names what was added.
export function revisionCardPreview(before: string, after: string): { before: string; after: string } {
  let changeStart = 0;
  while (changeStart < before.length && changeStart < after.length && before[changeStart] === after[changeStart]) {
    changeStart += 1;
  }
  let beforeEnd = before.length;
  let afterEnd = after.length;
  while (beforeEnd > changeStart && afterEnd > changeStart && before[beforeEnd - 1] === after[afterEnd - 1]) {
    beforeEnd -= 1;
    afterEnd -= 1;
  }
  const windowStart = previewWindowStart(before, changeStart);
  const beforeWindowEnd = Math.min(before.length, windowStart + REVISION_PREVIEW_LENGTH);
  const afterWindowEnd = Math.min(after.length, windowStart + REVISION_PREVIEW_LENGTH);
  if (beforeEnd <= beforeWindowEnd && afterEnd <= afterWindowEnd) {
    return {
      before: before.slice(windowStart, beforeWindowEnd),
      after: after.slice(windowStart, afterWindowEnd),
    };
  }
  const headLength = Math.floor(REVISION_PREVIEW_LENGTH / 3);
  const tailLength = REVISION_PREVIEW_LENGTH - headLength - REVISION_PREVIEW_ELLIPSIS.length;
  const tailStart = Math.max(windowStart + headLength, Math.max(beforeEnd, afterEnd) - tailLength);
  return {
    before: `${before.slice(windowStart, windowStart + headLength)}${REVISION_PREVIEW_ELLIPSIS}${before.slice(tailStart, tailStart + tailLength)}`,
    after: `${after.slice(windowStart, windowStart + headLength)}${REVISION_PREVIEW_ELLIPSIS}${after.slice(tailStart, tailStart + tailLength)}`,
  };
}

// Count non-overlapping occurrences, so an atom label the window happens to
// repeat can be compared with how often the whole revision contains it.
function countOccurrences(text: string, needle: string): number {
  let count = 0;
  for (let from = text.indexOf(needle); from >= 0; from = text.indexOf(needle, from + needle.length)) {
    count += 1;
  }
  return count;
}

// A revision can gather more than one edit: typing at the start of a long
// document and inserting a citation further down before the debounce fires.
// The card then shows a window on the first and last change, so an atom in the
// middle of the revision would be missing even though it is marked in the
// document. Name any inserted node the window dropped, so the card still says
// what was added.
export function revisionCardPreviews(revision: Revision): { before: string; after: string } {
  const text = revisionPreviewText(revision);
  const preview = revisionCardPreview(text.before, text.after);
  const labels = revisionInsertedLabels(revision);
  // A window that already shows the same citation key or equation once can
  // still hide a second, identical atom inserted outside it. Compare how many
  // copies the revision added with how many the window gained, instead of
  // asking whether the label appears at all: an identical atom that was
  // already in the document is not something this revision inserted, so its
  // label in the window must not hide the new one or be named again.
  const missing: string[] = [];
  const inserted = new Map<string, number>();
  const appended = new Map<string, number>();
  for (const label of labels) {
    const count = (inserted.get(label) ?? 0) + 1;
    inserted.set(label, count);
    const already = appended.get(label) ?? 0;
    const shownInWindow = Math.max(
      0,
      countOccurrences(preview.after, label) - countOccurrences(preview.before, label),
    );
    // Name at most as many copies as the revision inserted.
    if (shownInWindow + already < count) {
      missing.push(label);
      appended.set(label, already + 1);
    }
  }
  if (missing.length === 0) return preview;
  const added = missing.join(" ");
  return {
    before: preview.before,
    after: `${preview.after}${preview.after ? REVISION_PREVIEW_ELLIPSIS : ""}${added}`,
  };
}

// History previews used to be stored without an atom's attribute content, so
// an older revision can still carry identical before/after text even though its
// snapshots show an inserted citation or equation. The snapshots are the source
// of truth; rebuild the preview from them when they are available.
export function revisionPreviewText(revision: Revision): { before: string; after: string } {
  const snapshots = {
    before: revision.beforeDocument ? revisionText(revision.beforeDocument) : revision.before,
    after: revision.afterDocument ? revisionText(revision.afterDocument) : revision.after,
  };
  if (snapshots.before !== snapshots.after) {
    // A change that is only whitespace still has to read as a change, or the
    // card shows two identical previews and the edit looks like a no-op.
    const whitespace = whitespaceChangeLabels(snapshots.before, snapshots.after);
    if (whitespace) {
      return {
        before: appendChange(snapshots.before, whitespace.before),
        after: appendChange(snapshots.after, whitespace.after),
      };
    }
    // A snapshot prints the atom labels it knows, but an inserted node revisionText
    // cannot describe (a rule, a newer atom type) would still be invisible when
    // other text in the revision happens to differ. Name those nodes too, so the
    // card always shows what was inserted.
    const labels = revisionChanges(revision)
      .filter((change) => change.kind === "value" && change.after !== undefined)
      .map(insertedNodeLabel)
      .filter((label) => label && !snapshots.after.includes(label));
    if (labels.length > 0) {
      return { before: snapshots.before, after: `${snapshots.after} ${[...new Set(labels)].join(" ")}` };
    }
    return snapshots;
  }
  // The stored strings may be more detailed than a snapshot that predates an
  // atom's preview support. A stored pair that differs only by whitespace is
  // not more detailed: the card cannot show it, so name the space instead.
  if (revision.before !== revision.after) {
    const whitespace = whitespaceChangeLabels(revision.before, revision.after);
    if (whitespace) {
      return {
        before: appendChange(snapshots.before, whitespace.before),
        after: appendChange(snapshots.after, whitespace.after),
      };
    }
    return { before: revision.before, after: revision.after };
  }
  // Last resort: describe the recorded change, so a card whose snapshots print
  // the same text still identifies the inserted atom instead of reading as an
  // empty edit. A description the snapshot already prints is not added again:
  // replacing a typed "[key]" with the real citation prints the same label on
  // both sides, and repeating it would make the preview claim the key twice.
  const changes = changePreviewText(revisionChanges(revision));
  if (!changes.before && !changes.after) return snapshots;
  return { before: appendChange(snapshots.before, changes.before), after: appendChange(snapshots.after, changes.after) };
}

export function documentChanges(before: SentenceDocument, after: SentenceDocument): Change[] {
  return changesBetween(before, after, []);
}

// An atom's content is an attribute (a citation key, an equation body), so the
// diff names it with a text change on `attrs.<name>`. Paths come from the
// document with adjacent text runs merged, so the recorded index can point past
// the node in the unmerged document. Fall back to the siblings of the block,
// preferring the one that still holds the changed value.
function undoAttributeText(root: unknown, change: TextChange): boolean {
  const length = change.path.length;
  if (length < 3 || change.path[length - 2] !== "attrs" || typeof change.path[length - 1] !== "string") {
    return false;
  }
  const name = change.path[length - 1] as string;
  const nodePath = change.path.slice(0, -2);
  const candidates: unknown[] = [getAt(root, nodePath)];
  const siblings = getAt(root, nodePath.slice(0, -1));
  if (Array.isArray(siblings)) candidates.push(...siblings);
  for (const candidate of candidates) {
    if (!isObject(candidate) || !isObject(candidate.attrs)) continue;
    const current = candidate.attrs[name];
    if (typeof current !== "string") continue;
    const undone = undoText(current, change);
    if (undone !== current) {
      candidate.attrs[name] = undone;
      return true;
    }
  }
  return false;
}

export function undoDocumentChanges(
  document: SentenceDocument,
  changes: Change[],
  beforeRoot?: unknown,
  liveComments?: Set<string>,
): SentenceDocument {
  const next = JSON.parse(JSON.stringify(document)) as SentenceDocument;
  for (const change of changes) {
    if (change.kind === "text") {
      if (undoAttributeText(next, change)) continue;
      if (undoBlockText(next, change, beforeRoot, liveComments)) continue;
      const current = getAt(next, change.path);
      if (typeof current === "string") setValue(next, change.path, undoText(current, change));
    } else {
      undoValue(next, change);
    }
  }
  return next;
}

// Merge runs only for alignment: a restored block keeps the marks it had, or
// rejecting the deletion of a formatted paragraph would strip its formatting.
// A comment whose thread was deleted must not come back with the text, though.
function commentMarkIds(document: SentenceDocument): Set<string> {
  const ids = new Set<string>();
  const visit = (node: DocumentNode) => {
    for (const mark of node.marks ?? []) {
      if (mark.type === "comment" && typeof mark.attrs?.markId === "string") ids.add(mark.attrs.markId);
    }
    for (const child of node.content ?? []) visit(child);
  };
  visit(document);
  return ids;
}

function withoutDeletedComments(node: unknown, live: Set<string>): unknown {
  if (Array.isArray(node)) return node.map((item) => withoutDeletedComments(item, live));
  if (!isObject(node)) return node;
  const result: Record<string, unknown> = { ...node };
  if (Array.isArray(node.marks)) {
    const marks = node.marks.filter((mark) => {
      if (!isObject(mark) || mark.type !== "comment") return true;
      const attrs = mark.attrs;
      return isObject(attrs) && typeof attrs.markId === "string" && live.has(attrs.markId);
    });
    if (marks.length > 0) result.marks = marks;
    else delete result.marks;
  }
  if (Array.isArray(node.content)) result.content = node.content.map((item) => withoutDeletedComments(item, live));
  return result;
}

function rawRestoration(before: SentenceDocument, change: Change): Change {
  if (change.kind !== "value" || change.after !== undefined || !isObject(change.before)) return change;
  if (typeof change.before.type !== "string") return change;
  const raw = getAt(before, change.path);
  if (
    !isObject(raw) ||
    raw.type !== change.before.type ||
    JSON.stringify(raw.attrs) !== JSON.stringify(change.before.attrs) ||
    plainNodeText(raw) !== plainNodeText(change.before)
  ) {
    return change;
  }
  return { ...change, before: raw };
}

// Rejection rewrites the document, so the next tracked edit must be measured
// from that result rather than from the snapshot that still held the rejected text.
export function applyRejection(document: SentenceDocument, revision: Revision): { document: SentenceDocument; changes: Change[] } {
  const beforeDocument = revision.beforeDocument ?? document;
  const liveComments = commentMarkIds(document);
  const changes = documentChanges(
    mergeTextRuns(beforeDocument),
    mergeTextRuns(revision.afterDocument ?? document),
  ).map((change) => {
    const restored = rawRestoration(beforeDocument, change);
    return restored.kind === "value" && isObject(restored.before)
      ? { ...restored, before: withoutDeletedComments(restored.before, liveComments) }
      : restored;
  });
  return { document: undoDocumentChanges(document, changes, beforeDocument, liveComments), changes };
}

export function revisionChanges(revision: Revision): Change[] {
  if (!revision.beforeDocument || !revision.afterDocument) return [];
  return documentChanges(mergeTextRuns(revision.beforeDocument), mergeTextRuns(revision.afterDocument));
}

export function pendingRevisions(revisions: Revision[]): Revision[] {
  return revisions.filter((revision) => !revision.accepted && !revision.rejected);
}

export function acceptRevisions(revisions: Revision[], ids: string[]): Revision[] {
  const targets = new Set(ids);
  return revisions.map((revision) =>
    targets.has(revision.id) && !revision.accepted && !revision.rejected
      ? { ...revision, accepted: true }
      : revision,
  );
}

// Revisions are stored newest first. Each rejection rewrites the snapshots of
// newer pending revisions, so their change still describes the resulting text.
// Older revisions predate the rejected change and keep their snapshots: undoing
// the change there would match its text inside unrelated words ("2 INS0x" in
// "juliet2 INS0x0") and corrupt the next rejection in a Reject All.
export function rejectRevisions(
  document: SentenceDocument,
  revisions: Revision[],
  ids: string[],
): { document: SentenceDocument; revisions: Revision[] } {
  let nextDocument = document;
  let nextRevisions = revisions;
  for (const id of ids) {
    const index = nextRevisions.findIndex((item) => item.id === id);
    if (index < 0) continue;
    const revision = nextRevisions[index];
    if (revision.accepted || revision.rejected) continue;
    const { document: undone, changes } = applyRejection(nextDocument, revision);
    nextDocument = undone;
    nextRevisions = nextRevisions.map((item, itemIndex) => {
      if (item.id === id) return { ...item, accepted: true, rejected: true };
      if (itemIndex > index) return item;
      if (!item.beforeDocument || !item.afterDocument) return item;
      const beforeDocument = undoDocumentChanges(item.beforeDocument, changes);
      const afterDocument = undoDocumentChanges(item.afterDocument, changes);
      return {
        ...item,
        before: revisionText(beforeDocument),
        after: revisionText(afterDocument),
        beforeDocument,
        afterDocument,
      };
    });
  }
  return { document: nextDocument, revisions: nextRevisions };
}

export function revisionAuthorClass(author: string): string {
  let hash = 0;
  for (let index = 0; index < author.length; index += 1) {
    hash = (hash * 31 + author.charCodeAt(index)) % 5;
  }
  return `revision-author-${hash}`;
}

export function nodeText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(nodeText).join("\n");
  if (isObject(value)) {
    if (typeof value.text === "string") return value.text;
    if (Array.isArray(value.content)) return nodeText(value.content);
  }
  return "";
}

// A removal can still carry content that nodeText cannot print: an atom holds
// its label in attributes, and a block emptied of words can hold only atoms.
// Name that content in the removed-node preview, or the reviewer would see no
// strike-through where a citation or equation was deleted.
function removedAtomText(value: unknown): string {
  const contains = Array.isArray(value) ? value.some(containsAtomNode) : containsAtomNode(value);
  return contains ? changeValueText(value) : "";
}

function containsAtomNode(value: unknown): boolean {
  if (!isObject(value)) return false;
  if (typeof value.type === "string" && ATOM_NODE_TYPES.has(value.type)) return true;
  return Array.isArray(value.content) && value.content.some(containsAtomNode);
}

// A removed node has no position in the current document, so give the editor
// surrounding text it can still use to place the strike-through inline. When
// every character of a block is removed the block itself is the only anchor
// left, so report its path as well.
export function deletionAnchor(
  revision: Revision,
  change: Change,
): { text: string; prefix: string; suffix: string; block?: Path } | null {
  if (change.kind !== "value" || change.before === undefined || change.after !== undefined || !revision.beforeDocument) return null;
  // An atom (a citation, an equation, an image) keeps its content in attributes
  // instead of text, so nodeText is empty. Name it the way the History card does
  // rather than dropping the strike-through: a removed citation has to stay
  // visible in the document, like a removed word.
  const text = nodeText(change.before) || removedAtomText(change.before);
  if (!text) return null;
  const before = mergeTextRuns(revision.beforeDocument);
  const parent = getAt(before, change.path.slice(0, -1));
  const key = change.path[change.path.length - 1];
  if (Array.isArray(parent) && typeof key === "number") {
    const owner = getAt(before, change.path.slice(0, -2));
    return {
      text,
      prefix: nodeText(parent.slice(0, key)).trim(),
      suffix: nodeText(parent.slice(key + 1)).trim(),
      block: isObject(owner) && typeof owner.type === "string" ? change.path.slice(0, -2) : undefined,
    };
  }
  if (isObject(parent) && key === "content" && parent.type !== "doc" && Array.isArray(change.before)) {
    return { text, prefix: "", suffix: "", block: change.path.slice(0, -1) };
  }
  return null;
}
