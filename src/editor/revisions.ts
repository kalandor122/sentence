import { Extension, type Editor } from "@tiptap/core";
import { type Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { findDocumentMatches, type FindMatch, type FindRange } from "./find";
import {
  ATOM_NODE_TYPES,
  deletionAnchor,
  nodeText,
  revisionAuthorClass,
  revisionChanges,
  trackedText,
} from "../lib/revisions";
import type { Revision, SentenceDocument } from "../lib/types";

interface RevisionMarkState {
  revisions: Revision[];
}

const revisionKey = new PluginKey<RevisionMarkState>("sentenceRevisionMarks");

type Path = readonly (string | number)[];

// Resolve a stored block path ("content", index, "content", index, ...) to the
// block in the current document and the position just inside its content, so a
// deletion can still be shown when the block has been emptied.
function locateBlock(doc: ProseMirrorNode, path: Path): { node: ProseMirrorNode; position: number } | null {
  let node = doc;
  let contentStart = 0;
  for (let step = 0; step < path.length; step += 2) {
    const index = path[step + 1];
    if (path[step] !== "content" || typeof index !== "number" || index >= node.childCount) return null;
    for (let child = 0; child < index; child += 1) contentStart += node.child(child).nodeSize;
    node = node.child(index);
    contentStart += 1;
  }
  return node === doc ? null : { node, position: contentStart };
}

// A change path starts with the top-level block it was recorded in. Anchoring
// within that block matters: with an identical line earlier in the document the
// first match would draw the decoration in the wrong paragraph. The block is
// only used when it still contains the anchor text, because the editor may have
// moved on to a later revision whose blocks shifted.
function findChangeMatches(doc: ProseMirrorNode, query: string, path: Path | null): FindMatch[] {
  const matches = findDocumentMatches(doc, query);
  const index = path?.[0] === "content" ? path[1] : undefined;
  if (typeof index !== "number" || path === null || path.length < 2 || index >= doc.childCount) return matches;
  let from = 0;
  for (let child = 0; child < index; child += 1) from += doc.child(child).nodeSize;
  const to = from + doc.child(index).nodeSize;
  const inside = matches.filter(
    (match) => match.ranges[0].from >= from && match.ranges[match.ranges.length - 1].to <= to,
  );
  return inside.length ? inside : matches;
}

function positionAt(ranges: FindRange[], offset: number): number | null {
  let remaining = offset;
  for (const range of ranges) {
    const length = range.to - range.from;
    if (remaining <= length) return range.from + remaining;
    remaining -= length;
  }
  return ranges.length > 0 ? ranges[ranges.length - 1].to : null;
}

function countRuns(text: string, run: string): number {
  if (!run) return 0;
  let count = 0;
  for (let from = text.indexOf(run); from >= 0; from = text.indexOf(run, from + run.length)) {
    count += 1;
  }
  return count;
}

function markInsertion(
  decorations: Decoration[],
  doc: ProseMirrorNode,
  text: string,
  revision: Revision,
  colorClass: string,
  path: Path | null,
  offset = 0,
  length = text.length,
): void {
  if (!text) return;
  const match = findChangeMatches(doc, text, path)[0];
  if (!match) return;
  const from = positionAt(match.ranges, offset);
  const to = positionAt(match.ranges, offset + length);
  if (from === null || to === null || to <= from) return;
  decorations.push(
    Decoration.inline(from, to, {
      class: `sentence-revision-insertion ${colorClass}`,
      "data-revision-id": revision.id,
      title: `Inserted by ${revision.author || "Author"}`,
    }),
  );
}

// An atom keeps its content in attributes instead of text, so findDocumentMatches
// cannot see it. Locate the inserted node in its recorded block by type and
// attributes, then mark the node itself as the insertion. The set of atom types
// is shared with the History preview, so a type that is named in a card is also
// marked in the document.
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sameAttributes(left: Record<string, unknown>, right: Record<string, unknown>): boolean {
  return Object.keys(right).every((name) => JSON.stringify(left[name]) === JSON.stringify(right[name]));
}

// Change paths are recorded against the document with adjacent text runs
// merged, so a comment mark splitting a run makes the stored content index name
// a different sibling in the live document. Resolve the index in merged space:
// consecutive text nodes count as one, exactly as the diff saw them.
function mergedChild(node: ProseMirrorNode, index: number): { node: ProseMirrorNode; index: number } | null {
  let merged = 0;
  let previousText = false;
  for (let child = 0; child < node.childCount; child += 1) {
    const current = node.child(child);
    if (current.isText && previousText) continue;
    if (merged === index) return { node: current, index: child };
    merged += 1;
    previousText = current.isText;
  }
  return null;
}

function nodeAtPath(doc: ProseMirrorNode, path: Path): { node: ProseMirrorNode; position: number } | null {
  let node = doc;
  let position = 0;
  for (let step = 0; step < path.length; step += 2) {
    const index = path[step + 1];
    if (path[step] !== "content" || typeof index !== "number") return null;
    const child = mergedChild(node, index);
    if (!child) return null;
    let offset = node === doc ? 0 : 1;
    for (let previous = 0; previous < child.index; previous += 1) offset += node.child(previous).nodeSize;
    position += offset;
    node = child.node;
  }
  return node === doc ? null : { node, position };
}

function matchesAtom(child: ProseMirrorNode, type: string, attrs: Record<string, unknown>): boolean {
  return child.type.name === type && sameAttributes(child.attrs as Record<string, unknown>, attrs);
}

type AtomRange = { node: ProseMirrorNode; from: number; to: number };

// A later revision can insert an identical atom before or after this one, so
// the recorded merged path then names the wrong copy. Surrounding text from the
// revision's own snapshot tells the copies apart even though the atom itself
// cannot.
function contextText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(contextText).join("");
  if (!isRecord(value)) return "";
  if (typeof value.text === "string") return value.text;
  if (value.type === "hardBreak") return "\n";
  return Array.isArray(value.content) ? contextText(value.content) : "";
}

function documentContext(
  document: SentenceDocument | undefined,
  path: Path | null,
): { before: string; after: string } | null {
  if (!document || !path || path.length === 0) return null;
  let parent: unknown = document;
  for (const step of path.slice(0, -1)) {
    if (Array.isArray(parent) && typeof step === "number") parent = parent[step];
    else if (isRecord(parent) && typeof step === "string") parent = parent[step];
    else return null;
  }
  const key = path[path.length - 1];
  if (!Array.isArray(parent) || typeof key !== "number") return null;
  return { before: contextText(parent.slice(0, key)), after: contextText(parent.slice(key + 1)) };
}

function currentContext(doc: ProseMirrorNode, from: number, to: number): { before: string; after: string } {
  const resolved = doc.resolve(from);
  return {
    before: doc.textBetween(resolved.start(), from, "\n"),
    after: doc.textBetween(to, resolved.end(), "\n"),
  };
}

function commonSuffix(left: string, right: string): number {
  let length = 0;
  while (
    length < left.length &&
    length < right.length &&
    left[left.length - 1 - length] === right[right.length - 1 - length]
  ) {
    length += 1;
  }
  return length;
}

function commonPrefix(left: string, right: string): number {
  let length = 0;
  while (length < left.length && length < right.length && left[length] === right[length]) {
    length += 1;
  }
  return length;
}

function contextScore(expected: { before: string; after: string }, actual: { before: string; after: string }): number {
  return (
    commonSuffix(expected.before.slice(-80), actual.before.slice(-80)) +
    commonPrefix(expected.after.slice(0, 80), actual.after.slice(0, 80))
  );
}

// An atom whose attributes were corrected in a later revision no longer matches
// its insertion's recorded values, and if that revision also added a block above
// it the recorded path names a different block. The atom is still the one this
// revision inserted, so fall back to the remaining atoms of that type. Their
// surrounding text from this revision's snapshot tells them apart: a correction
// changes the atom, not the sentence around it.
function findRewrittenAtom(
  doc: ProseMirrorNode,
  type: string,
  path: Path | null,
  used: Set<number> | undefined,
  afterDocument: SentenceDocument | undefined,
): AtomRange | null {
  const candidates: AtomRange[] = [];
  doc.descendants((child, position) => {
    if (child.type.name === type && !used?.has(position)) {
      candidates.push({ node: child, from: position, to: position + child.nodeSize });
    }
    return true;
  });
  if (candidates.length === 0) return null;
  const expected = documentContext(afterDocument, path);
  // The only unmarked atom of its type is the one this revision added.
  if (!expected) return candidates.length === 1 ? candidates[0] : null;
  let best: AtomRange | null = null;
  let bestScore = 0;
  for (const candidate of candidates) {
    const score = contextScore(expected, currentContext(doc, candidate.from, candidate.to));
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  if (best) return best;
  // An atom that was alone in its paragraph has no surrounding text to compare;
  // it is still the only copy of its type this revision can have added.
  if (candidates.length === 1 && !expected.before && !expected.after) return candidates[0];
  // More than one copy can only be told apart by the text around them, so guess
  // nothing rather than put the mark on the wrong occurrence.
  return null;
}

function findAtomRange(
  doc: ProseMirrorNode,
  node: Record<string, unknown>,
  path: Path | null,
  afterDocument?: SentenceDocument,
  used?: Set<number>,
): AtomRange | null {
  if (typeof node.type !== "string" || !ATOM_NODE_TYPES.has(node.type) || !isRecord(node.attrs)) return null;
  const type = node.type;
  const attrs = node.attrs;
  const exact = path ? nodeAtPath(doc, path) : null;
  const exactRange =
    exact && matchesAtom(exact.node, type, attrs)
      ? { node: exact.node, from: exact.position, to: exact.position + exact.node.nodeSize }
      : null;
  const index = path?.[0] === "content" ? path[1] : undefined;
  let blockStart = 0;
  let blockEnd = doc.content.size;
  if (typeof index === "number" && index < doc.childCount) {
    for (let child = 0; child < index; child += 1) blockStart += doc.child(child).nodeSize;
    blockEnd = blockStart + doc.child(index).nodeSize;
  }
  const matches: AtomRange[] = [];
  const locate = (limit: number, start = 0) => {
    doc.descendants((child, position) => {
      if (position < start || position >= limit) return true;
      if (matchesAtom(child, type, attrs)) {
        matches.push({ node: child, from: position, to: position + child.nodeSize });
      }
      return true;
    });
  };
  locate(blockEnd, blockStart);
  // Editing above the recorded block shifts its index, so the stored block can
  // name a different paragraph and hide the inserted atom. Fall back to the
  // whole document rather than dropping the revision's only mark.
  if (matches.length === 0) locate(doc.content.size);
  if (matches.length === 0) {
    // A later tracked edit can rewrite the atom's attributes (a corrected
    // citation key, an edited equation body) while it stays the node this
    // revision inserted. Its recorded attributes then no longer match, and
    // dropping the mark would leave the reviewer with no sign of where the atom
    // was added. That later revision can also insert a block above it, so the
    // recorded path names a different block too. Match the atoms of that type
    // by the text this revision's snapshot recorded around them first: a
    // correction changes the atom, not the sentence around it.
    const rewritten = findRewrittenAtom(doc, type, path, used, afterDocument);
    if (rewritten) return rewritten;
    // With nothing to compare, the recorded path still names an atom of the same
    // type when no block was inserted above it. A new atom of the same type
    // inserted before this one shifts the path onto that atom, though; the
    // context match above is what keeps the mark off it.
    if (exact && exact.node.type.name === type) {
      return { node: exact.node, from: exact.position, to: exact.position + exact.node.nodeSize };
    }
    return null;
  }
  if (matches.length === 1) return matches[0];
  // A later revision can insert an identical atom, so two revisions can name
  // the same occurrence. Give each its own atom when another match is free.
  const available = used && matches.length > 1 ? matches.filter((match) => !used.has(match.from)) : matches;
  const candidates = available.length > 0 ? available : matches;
  const exactAvailable =
    exactRange && candidates.some((match) => match.from === exactRange.from) ? exactRange : null;
  // Keep the last match as the fallback: marks split text nodes, so the stored
  // merged index can drift, and the diff attributes an extra identical atom to
  // the final occurrence it aligns.
  const fallback = exactAvailable ?? candidates[candidates.length - 1];
  const expected = documentContext(afterDocument, path);
  if (!expected) return fallback;
  let best = fallback;
  let bestScore = -1;
  for (const match of candidates) {
    const score = contextScore(expected, currentContext(doc, match.from, match.to));
    if (score > bestScore || (score === bestScore && match.from === exactAvailable?.from)) {
      best = match;
      bestScore = score;
    }
  }
  return bestScore > 0 ? best : fallback;
}

// An atom carries what it is in its attributes, not in text, so name it in the
// mark's tooltip and accessible label. A reviewer hovering or reading the
// insertion learns which citation key or equation was added, not just who
// added it.
function atomLabel(node: ProseMirrorNode): string {
  const attrs = node.attrs as Record<string, unknown>;
  if (node.type.name === "citation") {
    return typeof attrs.key === "string" && attrs.key ? `[${attrs.key}]` : "citation";
  }
  if (node.type.name === "mathInline" || node.type.name === "mathBlock") {
    return typeof attrs.latex === "string" && attrs.latex.trim() ? attrs.latex : "equation";
  }
  const label = attrs.label ?? attrs.alt ?? attrs.path ?? attrs.text;
  return typeof label === "string" && label.trim() ? label : node.type.name;
}

function atomDecoration(
  node: ProseMirrorNode,
  from: number,
  to: number,
  revision: Revision,
  colorClass: string,
): Decoration {
  const description = `Inserted by ${revision.author || "Author"}: ${atomLabel(node)}`;
  const attributes = {
    class: `sentence-revision-insertion ${colorClass}`,
    "data-revision-id": revision.id,
    title: description,
    "aria-label": description,
  };
  // A block atom (a display equation, a block image) has no inline content to
  // underline, so the decoration belongs on the block's own DOM.
  return node.isInline
    ? Decoration.inline(from, to, attributes)
    : Decoration.node(from, to, attributes);
}

// A block's own content is the only stable way to find it after later revisions
// inserted or removed blocks above it: the recorded index then names a different
// sibling. Atoms are compared by attribute too, so a block whose citation key or
// equation source was corrected later still matches by type and text in the
// fallback pass below.
function blockSignature(node: unknown, atomContent: boolean): string {
  if (typeof node === "string") return node;
  if (!isRecord(node)) return "";
  if (typeof node.text === "string") return node.text;
  if (node.type === "hardBreak") return "\n";
  if (typeof node.type === "string" && ATOM_NODE_TYPES.has(node.type)) {
    if (!atomContent) return `<${node.type}>`;
    const attrs = node.attrs;
    const values = isRecord(attrs)
      ? Object.keys(attrs).sort().map((name) => `${name}=${JSON.stringify(attrs[name])}`).join(",")
      : "";
    return `<${node.type}:${values}>`;
  }
  const inner = Array.isArray(node.content) ? node.content.map((child) => blockSignature(child, atomContent)).join("") : "";
  return atomContent ? `${String(node.type ?? "")}${inner}` : inner;
}

function containsAtom(node: Record<string, unknown>): boolean {
  if (typeof node.type === "string" && ATOM_NODE_TYPES.has(node.type)) return true;
  return Array.isArray(node.content) && node.content.some((child) => isRecord(child) && containsAtom(child));
}

// The live block a recorded change belongs to, preferring a copy no earlier
// revision has marked. Identical blocks are indistinguishable, so the recorded
// index only breaks the tie when it is itself still free.
function findInsertedBlock(
  doc: ProseMirrorNode,
  path: Path | null,
  snapshot: Record<string, unknown>,
  used: Set<number>,
): { node: ProseMirrorNode; from: number } | null {
  if (!path || path.length < 2) return null;
  const index = path[path.length - 1];
  if (typeof index !== "number") return null;
  const parentPath = path.slice(0, -2);
  const parent = parentPath.length === 0 ? { node: doc, position: 0 } : nodeAtPath(doc, parentPath);
  if (!parent) return null;
  const exact = blockSignature(snapshot, true);
  const shape = blockSignature(snapshot, false);
  const find = (match: (candidate: Record<string, unknown>) => boolean) => {
    const candidates: Array<{ node: ProseMirrorNode; from: number; index: number }> = [];
    let from = parent.node === doc ? 0 : parent.position + 1;
    for (let child = 0; child < parent.node.childCount; child += 1) {
      const node = parent.node.child(child);
      const start = from;
      from += node.nodeSize;
      const json = node.toJSON() as Record<string, unknown>;
      if (!match(json)) continue;
      let free = 0;
      doc.nodesBetween(start, start + node.nodeSize, (descendant, position) => {
        if (ATOM_NODE_TYPES.has(descendant.type.name) && !used.has(position)) free += 1;
        return true;
      });
      if (free > 0) candidates.push({ node, from: start, index: child });
    }
    if (candidates.length === 0) return null;
    const recorded = candidates.find((candidate) => candidate.index === index);
    if (recorded) return recorded;
    return candidates.reduce((best, candidate) =>
      Math.abs(candidate.index - index) < Math.abs(best.index - index) ? candidate : best,
    );
  };
  return find((candidate) => blockSignature(candidate, true) === exact) ?? find((candidate) => blockSignature(candidate, false) === shape);
}

function markAtomInsertion(
  decorations: Decoration[],
  doc: ProseMirrorNode,
  node: unknown,
  revision: Revision,
  colorClass: string,
  path: Path | null,
  used: Set<number>,
): void {
  // An empty block stores no `content` key at all, so adding its first atom is
  // diffed as a whole new content array rather than as one inserted node.
  if (Array.isArray(node)) {
    node.forEach((child, index) => {
      markAtomInsertion(decorations, doc, child, revision, colorClass, path ? [...path, index] : null, used);
    });
    return;
  }
  if (!isRecord(node)) return;
  const range = findAtomRange(doc, node, path, revision.afterDocument, used);
  if (range) {
    decorations.push(atomDecoration(range.node, range.from, range.to, revision, colorClass));
    used.add(range.from);
    return;
  }
  // A block inserted as a whole (a new paragraph holding only an equation, or a
  // paragraph typed around a new citation) is not an atom itself, but every
  // atom inside it arrived with it, so mark each one.
  if (!Array.isArray(node.content) || !containsAtom(node)) return;
  const inserted = findInsertedBlock(doc, path, node, used);
  if (!inserted) return;
  const end = inserted.from + inserted.node.nodeSize;
  doc.descendants((child, position) => {
    if (position < inserted.from) return true;
    if (position >= end) return false;
    if (ATOM_NODE_TYPES.has(child.type.name) && !used.has(position)) {
      decorations.push(atomDecoration(child, position, position + child.nodeSize, revision, colorClass));
      used.add(position);
    }
    return true;
  });
}

// An inserted empty block carries no text for the inline insertion mark to
// anchor to, yet the reviewer still needs to see the new paragraph break.
function markBlockInsertion(
  decorations: Decoration[],
  doc: ProseMirrorNode,
  node: unknown,
  revision: Revision,
  colorClass: string,
  path: Path,
): void {
  if (typeof node !== "object" || node === null) return;
  const block = node as { type?: unknown; content?: unknown };
  if (block.type !== "paragraph") return;
  if (Array.isArray(block.content) && block.content.length > 0) return;
  const index = path[0] === "content" ? path[1] : undefined;
  if (typeof index !== "number" || index >= doc.childCount) return;
  const child = doc.child(index);
  if (child.type.name !== "paragraph" || child.content.size > 0) return;
  let position = 0;
  for (let previous = 0; previous < index; previous += 1) position += doc.child(previous).nodeSize;
  const author = revision.author || "Author";
  const dom = document.createElement("span");
  dom.className = `sentence-revision-insertion sentence-revision-paragraph ${colorClass}`;
  dom.textContent = "¶";
  dom.title = `Paragraph break inserted by ${author}`;
  dom.setAttribute("aria-label", `Paragraph break inserted by ${author}`);
  dom.setAttribute("data-revision-id", revision.id);
  decorations.push(Decoration.widget(position + 1, dom, { key: `${revision.id}:${path.join(".")}:paragraph` }));
}

// A table row is a block of cells, not a text run, so the inline insertion mark
// has nowhere to anchor. Mark the row itself: the reviewer sees which row the
// new cells belong to, and the History card can name the same row.
function findInsertedRow(
  doc: ProseMirrorNode,
  path: Path | null,
  snapshot: Record<string, unknown>,
): { node: ProseMirrorNode; from: number } | null {
  if (!path || path.length < 2) return null;
  const index = path[path.length - 1];
  if (typeof index !== "number") return null;
  const parentPath = path.slice(0, -2);
  const parent = parentPath.length === 0 ? { node: doc, position: 0 } : nodeAtPath(doc, parentPath);
  if (!parent) return null;
  const exact = blockSignature(snapshot, true);
  const shape = blockSignature(snapshot, false);
  const find = (match: (candidate: Record<string, unknown>) => boolean) => {
    const candidates: Array<{ node: ProseMirrorNode; from: number; index: number }> = [];
    let from = parent.node === doc ? 0 : parent.position + 1;
    for (let child = 0; child < parent.node.childCount; child += 1) {
      const node = parent.node.child(child);
      const start = from;
      from += node.nodeSize;
      if (match(node.toJSON() as Record<string, unknown>)) candidates.push({ node, from: start, index: child });
    }
    if (candidates.length === 0) return null;
    const recorded = candidates.find((candidate) => candidate.index === index);
    if (recorded) return recorded;
    return candidates.reduce((best, candidate) =>
      Math.abs(candidate.index - index) < Math.abs(best.index - index) ? candidate : best,
    );
  };
  return find((candidate) => blockSignature(candidate, true) === exact) ?? find((candidate) => blockSignature(candidate, false) === shape);
}

function markRowInsertion(
  decorations: Decoration[],
  doc: ProseMirrorNode,
  node: unknown,
  revision: Revision,
  colorClass: string,
  path: Path,
): void {
  if (!isRecord(node) || node.type !== "tableRow") return;
  const row = findInsertedRow(doc, path, node);
  if (!row) return;
  const author = revision.author || "Author";
  const description = `Table row inserted by ${author}`;
  decorations.push(
    Decoration.node(row.from, row.from + row.node.nodeSize, {
      class: `sentence-revision-insertion sentence-revision-table-row ${colorClass}`,
      "data-revision-id": revision.id,
      title: description,
      "aria-label": description,
    }),
  );
}

function markDeletion(
  decorations: Decoration[],
  doc: ProseMirrorNode,
  text: string,
  revision: Revision,
  colorClass: string,
  key: string,
  path: Path | null,
  prefix = "",
  suffix = "",
  block: Path | null = null,
): void {
  if (!text) return;
  // Prefer the text immediately after the removed run; fall back to its left
  // context, then to a direct match (which handles deletions inside a run).
  // A repeated phrase can match earlier than the removal: deleting "X " from
  // "tail X tail" leaves "tail tail", where the suffix also starts the
  // paragraph. The prefix and suffix were adjacent around the removed run, so
  // locating them together pins the strike-through to the right occurrence.
  let position: number | null = null;
  if (prefix && suffix) {
    const match = findChangeMatches(doc, `${prefix}${suffix}`, path)[0];
    if (match) position = positionAt(match.ranges, prefix.length);
  }
  const anchors: Array<{ text: string; atEnd: boolean }> = [
    { text: suffix.slice(0, 60), atEnd: false },
    { text: prefix.slice(-60), atEnd: true },
    { text, atEnd: true },
  ];
  if (position === null) {
    for (const anchor of anchors) {
      const match = findChangeMatches(doc, anchor.text, path)[0];
      if (!match) continue;
      position = anchor.atEnd
        ? match.ranges[match.ranges.length - 1].to
        : match.ranges[0].from;
      break;
    }
  }
  if (position === null && block) {
    const located = locateBlock(doc, block);
    if (located?.node.isTextblock && located.node.content.size === 0) position = located.position;
  }
  if (position === null) return;
  const author = revision.author || "Author";
  const dom = document.createElement("span");
  dom.className = `sentence-revision-deletion ${colorClass}`;
  dom.textContent = text;
  dom.title = `Deleted by ${author}`;
  dom.setAttribute("aria-label", `Deleted by ${author}: ${text}`);
  dom.setAttribute("data-revision-id", revision.id);
  decorations.push(Decoration.widget(position, dom, { side: -1, key: `${revision.id}:${key}` }));
}

// Changes are rendered as decorations rather than document marks: the visual
// model, LaTeX export and saved document never gain review-only content.
export const RevisionMarks = Extension.create({
  name: "sentenceRevisionMarks",

  addProseMirrorPlugins() {
    return [
      new Plugin<RevisionMarkState>({
        key: revisionKey,
        state: {
          init: () => ({ revisions: [] }),
          apply(tr, value) {
            const meta = tr.getMeta(revisionKey) as RevisionMarkState | undefined;
            return meta ? { ...value, ...meta } : value;
          },
        },
        props: {
          decorations(state) {
            const { revisions } = revisionKey.getState(state) ?? { revisions: [] };
            const decorations: Decoration[] = [];
            // Mark the oldest revision's atoms first: a later revision can add
            // an identical citation, and the earlier one must keep its own copy.
            const ordered = [...revisions].sort((left, right) =>
              (left.createdAt || "").localeCompare(right.createdAt || ""),
            );
            const usedAtoms = new Set<number>();
            for (const revision of ordered) {
              if (revision.accepted || revision.rejected) continue;
              const colorClass = revisionAuthorClass(revision.author || "Author");
              const baselineText = revision.beforeDocument ? trackedText(revision.beforeDocument) : "";
              const revisedText = revision.afterDocument ? trackedText(revision.afterDocument) : "";
              for (const change of revisionChanges(revision)) {
                const key = change.path.join(".");
                if (change.kind === "text") {
                  // An atom's content is an attribute (a citation key, an
                  // equation body). Its value is not a run in the document, so
                  // there is nothing to underline; History lists the change.
                  if (change.path.includes("attrs")) continue;
                  markInsertion(decorations, state.doc, change.after, revision, colorClass, change.path, change.prefix.length, change.inserted.length);
                  if (change.removed) {
                    markDeletion(decorations, state.doc, change.removed, revision, colorClass, key, change.path, change.prefix, change.suffix);
                  }
                  continue;
                }
                if (change.before === undefined && change.after !== undefined) {
                  const text = nodeText(change.after);
                  // A bare text node can be reported as inserted when an atom
                  // split the run around it: the diff pairs the remainder by
                  // index, so words that were already in the paragraph arrive
                  // as new nodes. Underlining them would claim existing text
                  // was typed. Mark the run only when the revision really holds
                  // more copies of it than the baseline.
                  const typed = !isRecord(change.after) || change.after.type !== "text"
                    || countRuns(revisedText, text) > countRuns(baselineText, text);
                  if (text && typed) {
                    markInsertion(decorations, state.doc, text, revision, colorClass, change.path);
                  }
                  // A new block may also carry atoms, with or without text.
                  markAtomInsertion(decorations, state.doc, change.after, revision, colorClass, change.path, usedAtoms);
                  if (!text) {
                    markBlockInsertion(decorations, state.doc, change.after, revision, colorClass, change.path);
                  }
                  markRowInsertion(decorations, state.doc, change.after, revision, colorClass, change.path);
                } else if (change.after === undefined) {
                  const anchor = deletionAnchor(revision, change);
                  if (anchor) {
                    markDeletion(
                      decorations,
                      state.doc,
                      anchor.text,
                      revision,
                      colorClass,
                      key,
                      null,
                      anchor.prefix,
                      anchor.suffix,
                      anchor.block ?? null,
                    );
                  }
                }
              }
            }
            return DecorationSet.create(state.doc, decorations);
          },
        },
      }),
    ];
  },
});

export function setRevisionMarks(editor: Editor, revisions: Revision[]): void {
  if (editor.isDestroyed) return;
  editor.view.dispatch(
    editor.state.tr
      .setMeta(revisionKey, { revisions })
      .setMeta("addToHistory", false),
  );
}
