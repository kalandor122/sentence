import type { Editor } from "@tiptap/core";
import { AllSelection, NodeSelection, TextSelection } from "@tiptap/pm/state";
import type { Node as ProseMirrorNode, ResolvedPos } from "@tiptap/pm/model";

function isAllSelected(editor: Editor): boolean {
  const { state } = editor;
  return (
    state.selection instanceof AllSelection ||
    (state.selection.from <= 0 && state.selection.to >= state.doc.content.size)
  );
}

// editor.isActive() only looks around the selection head, which sits at the
// document start for an AllSelection, so a fully selected list reads as
// inactive. Check the document itself instead.
function documentHasList(editor: Editor, listType: "bulletList" | "orderedList"): boolean {
  let found = false;
  editor.state.doc.nodesBetween(0, editor.state.doc.content.size, (node) => {
    if (found) return false;
    if (node.type.name === listType) {
      found = true;
      return false;
    }
    return true;
  });
  return found;
}

// editor.isActive("bulletList") is also true for a numbered list nested inside a
// bullet list, because every enclosing list counts. Report only the innermost
// list that holds the caret so the two ribbon buttons are mutually exclusive.
// Its marker is drawn on the item's first block, so a paragraph left inside an
// item after a nested bullet was removed is not itself bulleted.
function markerListType($pos: ResolvedPos): string | null {
  for (let depth = $pos.depth - 1; depth > 0; depth -= 1) {
    const node = $pos.node(depth);
    if (!isListNode(node)) continue;
    return $pos.index(depth + 1) === 0 ? node.type.name : null;
  }
  return null;
}

export function isListActive(editor: Editor, listType: "bulletList" | "orderedList"): boolean {
  if (isAllSelected(editor)) return documentHasList(editor, listType);
  const { selection } = editor.state;
  if (selection instanceof NodeSelection && isListNode(selection.node)) {
    return selection.node.type.name === listType;
  }
  // A selection inside one block belongs to that block, so it is no more
  // bulleted than the same block with a collapsed caret. A selection that
  // starts in a list stays that list's toggle even when it runs past the end,
  // because toggling then takes the bullet off the items it covers.
  if (!selection.empty) {
    if (selection instanceof TextSelection && selection.$from.sameParent(selection.$to)) {
      return markerListType(selection.$from) === listType;
    }
    if (markerListType(selection.$from) === listType) return true;
    return editor.isActive(listType);
  }
  return markerListType(selection.$from) === listType;
}

function unwrapList(node: ProseMirrorNode, listType: "bulletList" | "orderedList"): ProseMirrorNode[] {
  const blocks: ProseMirrorNode[] = [];
  node.forEach((item) => {
    item.forEach((child) => {
      if (child.type.name === listType) blocks.push(...unwrapList(child, listType));
      else blocks.push(child);
    });
  });
  return blocks;
}

function isListNode(node: ProseMirrorNode): boolean {
  return node.type.name === "bulletList" || node.type.name === "orderedList";
}

/**
 * Whether the numbered list holding the caret continues the previous list's
 * numbering (Word's "Continue Numbering"). The innermost list decides, so a
 * bullet list around the caret reports false rather than the number outside it.
 */
export function isOrderedListResumed(editor: Editor | null): boolean {
  if (!editor) return false;
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth >= 1; depth -= 1) {
    const node = $from.node(depth);
    if (node.type.name === "bulletList") return false;
    if (node.type.name === "orderedList") return node.attrs.resume === true;
  }
  return false;
}

/**
 * Whether the numbered list at the caret has an earlier numbered list beside
 * it at the same level to continue. The toolbar offers Word's "Continue
 * Numbering" for that common case; paragraphs between the two do not break the
 * continuation, which is the whole point of the command. A nested list under
 * a different parent item can still arrive with [resume] from a hand-written
 * source; it exports the counter it continues even though the button is not
 * offered there.
 */
export function canContinueOrderedList(editor: Editor | null): boolean {
  if (!editor) return false;
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth >= 1; depth -= 1) {
    const node = $from.node(depth);
    if (node.type.name === "bulletList") return false;
    if (node.type.name !== "orderedList") continue;
    if (node.attrs.resume === true) return true;
    const container = $from.node(depth - 1);
    const index = $from.index(depth - 1);
    let earlier = false;
    // Fragment.forEach's second argument is a position offset, not an index.
    container.forEach((child, _offset, childIndex) => {
      if (childIndex < index && child.type.name === "orderedList") earlier = true;
    });
    return earlier;
  }
  return false;
}

/**
 * Continue the numbered list at the caret from the number the previous list
 * stopped at, or restart it at 1. The export spells continuation as enumitem's
 * [resume], so an explicit start is dropped when continuing: the two disagree,
 * and the previous list's counter is what the continuation means. A bullet
 * list or a plain paragraph has no number to continue.
 */
export function setOrderedListResume(editor: Editor, resume: boolean): boolean {
  if (!editor.isEditable) return false;
  const { state } = editor;
  const { $from } = state.selection;
  const list = findInnermostList($from, "orderedList");
  if (!list) return false;
  const tr = state.tr.setNodeMarkup($from.before(list.depth), undefined, {
    ...list.node.attrs,
    resume,
    // Either direction starts from a clean counter: continuing follows the
    // previous list, and restarting starts at 1. A start left behind by an
    // older split would otherwise pin the list to a stale number.
    start: 1,
  });
  editor.view.dispatch(tr.scrollIntoView());
  editor.commands.focus();
  return true;
}

/**
 * Enter at the end of a list item that owns a nested sublist should add a
 * sibling item after the sublist. ProseMirror's splitListItem instead moves the
 * sublist into the new item, silently reparenting every child. A sublist
 * belongs to the item whose text introduces it, so insert the new item after
 * the whole current one and leave the trailing sublist where it is.
 */
export function splitListItemKeepingSublist(editor: Editor): boolean {
  if (!editor.isEditable) return false;
  const { state } = editor;
  const { selection } = state;
  if (!(selection instanceof TextSelection) || !selection.empty) return false;
  const { $from } = selection;
  if ($from.depth < 3) return false;
  const item = $from.node(-1);
  if (item.type.name !== "listItem") return false;
  if ($from.parentOffset !== $from.parent.content.size) return false;
  const next = item.maybeChild($from.indexAfter(-1));
  if (!next || !isListNode(next)) return false;

  const paragraph = state.schema.nodes.paragraph.create();
  const newItem = item.type.create(item.attrs, paragraph);
  const insertAt = $from.after(-1);
  const tr = state.tr.insert(insertAt, newItem);
  tr.setSelection(TextSelection.create(tr.doc, insertAt + 2));
  editor.view.dispatch(tr.scrollIntoView());
  return true;
}

/**
 * Outdenting an item in the middle of a nested list should move only that item
 * out to the enclosing list. ProseMirror's liftListItem hands the following
 * siblings to the lifted item instead, silently nesting text it never contained.
 * Keep them in the sublist under the same parent item and let only the lifted
 * item move out, right after that parent.
 */
export function liftListItemKeepingSiblings(editor: Editor): boolean {
  if (!editor.isEditable) return false;
  const { state } = editor;
  const { selection } = state;
  if (!(selection instanceof TextSelection) || !selection.empty) return false;
  const { $from } = selection;
  if ($from.depth < 4) return false;
  const item = $from.node(-1);
  const list = $from.node(-2);
  const parentItem = $from.node(-3);
  const parentList = $from.node(-4);
  if (item.type.name !== "listItem" || parentItem.type.name !== "listItem") return false;
  if (!isListNode(list) || !isListNode(parentList)) return false;
  const index = $from.index(-2);
  const items: ProseMirrorNode[] = [];
  list.forEach((child) => items.push(child));
  if (index >= items.length - 1) return false;

  const remaining = list.type.create(
    list.attrs,
    items.filter((_, at) => at !== index),
  );
  const tr = state.tr.replaceWith($from.before(-2), $from.after(-2), remaining);
  const insertAt = tr.mapping.map($from.after(-3));
  tr.insert(insertAt, item);
  tr.setSelection(TextSelection.create(tr.doc, insertAt + $from.pos - $from.before(-1)));
  editor.view.dispatch(tr.scrollIntoView());
  return true;
}

/**
 * Outdenting an item that already sits at the top level turns it into a
 * paragraph and splits the list in two. ProseMirror's lift copies the list
 * attrs to the trailing half, so a numbered list restarts at 1; keep the
 * trailing items at the numbers they already had, as the ribbon's toggle-off
 * does. A nested item is the sibling-aware lift's job.
 */
export function liftTopLevelOrderedItem(editor: Editor): boolean {
  if (!editor.isEditable) return false;
  const { state } = editor;
  const { selection } = state;
  if (!(selection instanceof TextSelection) || !selection.empty) return false;
  const { $from } = selection;
  if ($from.depth !== 3) return false;
  if ($from.node(2).type.name !== "listItem") return false;
  if ($from.node(1).type.name !== "orderedList") return false;
  return removeListItem(editor, "orderedList");
}

/**
 * Enter on an empty item in the middle of a nested list has nothing to split:
 * ProseMirror leaves the item in place and the fallback command tears a
 * paragraph out of the parent item, so the text typed next joins the parent
 * instead of becoming a list item. Outdent the empty item one level, exactly as
 * Enter on the empty item at the end of the same sublist does, so the new text
 * becomes a sibling of the parent item.
 */
export function liftEmptyNestedItem(editor: Editor): boolean {
  if (!editor.isEditable) return false;
  const { state } = editor;
  const { selection } = state;
  if (!(selection instanceof TextSelection) || !selection.empty) return false;
  const { $from } = selection;
  if ($from.depth < 4 || $from.parent.content.size !== 0) return false;
  const item = $from.node(-1);
  const list = $from.node(-2);
  const parentItem = $from.node(-3);
  if (item.type.name !== "listItem" || item.childCount !== 1) return false;
  if (!isListNode(list) || parentItem.type.name !== "listItem") return false;
  return liftListItemKeepingSiblings(editor) || editor.chain().liftListItem("listItem").run();
}

/**
 * Enter on an empty numbered item ends the numbering run in the middle of the
 * list. ProseMirror splits the list and copies the attrs, so the second half
 * silently restarts at 1 and two items carry the same number. Leave the empty
 * item behind as a paragraph and start the trailing items at the number they
 * already had. A bullet list has no numbers to keep, and an empty item at the
 * end exits through the default lift, so both are left alone.
 */
export function splitOrderedListOnEmptyItem(editor: Editor): boolean {
  if (!editor.isEditable) return false;
  const { state } = editor;
  const { selection } = state;
  if (!(selection instanceof TextSelection) || !selection.empty) return false;
  const { $from } = selection;
  if ($from.depth < 3 || $from.parent.content.size !== 0) return false;
  const item = $from.node(-1);
  const list = $from.node(-2);
  if (item.type.name !== "listItem" || item.childCount !== 1) return false;
  if (list.type.name !== "orderedList") return false;
  const index = $from.index(-2);
  const items: ProseMirrorNode[] = [];
  list.forEach((child) => items.push(child));
  if (index >= items.length - 1) return false;

  const start = Number(list.attrs.start ?? 1);
  // A continued list's tail keeps counting from the half above it, which is
  // what [resume] means; an explicit start here would override that in the
  // PDF and make the tail print a different number than the page draws.
  const continuation =
    list.attrs.resume === true
      ? { ...list.attrs, start: 1 }
      : { ...list.attrs, start: (Number.isSafeInteger(start) ? start : 1) + index };
  const blocks: ProseMirrorNode[] = [];
  const listPos = $from.before(-2);
  let paragraphPos = listPos;
  if (index > 0) {
    const before = list.type.create(list.attrs, items.slice(0, index));
    blocks.push(before);
    paragraphPos += before.nodeSize;
  }
  blocks.push($from.parent.type.create($from.parent.attrs));
  blocks.push(list.type.create(continuation, items.slice(index + 1)));

  const tr = state.tr.replaceWith(listPos, listPos + list.nodeSize, blocks);
  tr.setSelection(TextSelection.create(tr.doc, paragraphPos + 1));
  editor.view.dispatch(tr.scrollIntoView());
  return true;
}

// The innermost list around the selection decides what toggling means. If it
// has the requested type the selected items lose their bullet/number; if it is
// the other type the default toggle converts it in place.
function findInnermostList(
  $pos: ResolvedPos,
  listType: "bulletList" | "orderedList",
): { node: ProseMirrorNode; depth: number } | null {
  for (let depth = $pos.depth; depth >= 1; depth--) {
    const node = $pos.node(depth);
    if (!isListNode(node)) continue;
    return node.type.name === listType ? { node, depth } : null;
  }
  return null;
}

function listItems(list: ProseMirrorNode): ProseMirrorNode[] {
  const items: ProseMirrorNode[] = [];
  list.forEach((child) => items.push(child));
  return items;
}

// Items of a nested sublist that the selection touches, found by position
// because the selection may start in a parent item, outside the sublist.
function selectedItemRange(
  list: ProseMirrorNode,
  listPos: number,
  from: number,
  to: number,
): { first: number; last: number } | null {
  const items = listItems(list);
  let pos = listPos + 1;
  let first = -1;
  let last = -1;
  items.forEach((item, index) => {
    const end = pos + item.nodeSize;
    if (pos < to && end > from) {
      if (first < 0) first = index;
      last = index;
    }
    pos = end;
  });
  return first < 0 ? null : { first, last };
}

/**
 * Blocks for `list` with the selected items lifted out of it. Any sublist of the
 * same type inside a lifted item is lifted too when the selection reaches it, so
 * a selection that covers a parent item and its nested child removes both
 * bullets instead of leaving the child in a promoted list.
 */
function liftSelectedItems(
  list: ProseMirrorNode,
  listPos: number,
  listType: "bulletList" | "orderedList",
  range: { first: number; last: number },
  from: number,
  to: number,
): ProseMirrorNode[] {
  const items = listItems(list);
  const start = Number(list.attrs.start ?? 1);
  // CSS numbers an <ol> from its start, and the LaTeX export keeps a start of
  // 0 with enumitem's [start=0], so 0 is a number to continue from, not an
  // absent one.
  const baseStart = Number.isSafeInteger(start) ? start : 1;

  const blocks: ProseMirrorNode[] = [];
  if (range.first > 0) blocks.push(list.type.create(list.attrs, items.slice(0, range.first)));
  let itemPos = listPos + 1;
  for (let index = 0; index < range.first; index += 1) itemPos += items[index].nodeSize;
  items.slice(range.first, range.last + 1).forEach((item) => {
    let childPos = itemPos + 1;
    item.forEach((child) => {
      if (isListNode(child) && child.type.name === listType) {
        const nested = selectedItemRange(child, childPos, from, to);
        if (nested) {
          blocks.push(...liftSelectedItems(child, childPos, listType, nested, from, to));
        } else {
          blocks.push(child);
        }
      } else {
        blocks.push(child);
      }
      childPos += child.nodeSize;
    });
    itemPos += item.nodeSize;
  });
  if (range.last < items.length - 1) {
    // A continued list has no local number to pin the tail to: [resume] makes
    // it count on from the half above, so the tail keeps the flag and no
    // explicit start that would override it.
    const attrs =
      listType === "orderedList" && list.attrs.resume !== true
        ? { ...list.attrs, start: baseStart + range.last + 1 }
        : list.attrs;
    blocks.push(list.type.create(attrs, items.slice(range.last + 1)));
  }
  return blocks;
}

/**
 * Turning a list type off for an item should remove the bullet or number, but
 * ProseMirror's liftListItem only promotes a nested item into the enclosing
 * list, so it keeps its bullet. Instead lift the selected items' content out of
 * the list ourselves, whether that list is at the top level or nested. For a
 * numbered list the trailing items also continue at the number they already
 * had, since lifting would restart them at 1.
 */
export function removeListItem(
  editor: Editor,
  listType: "bulletList" | "orderedList",
): boolean {
  if (!editor.isEditable) return false;
  const { state } = editor;
  const { selection } = state;
  if (!(selection instanceof TextSelection)) return false;
  const { $from, $to } = selection;
  if ($from.depth < 3) return false;
  // Removing a bullet needs the caret on the item's own marker block. A
  // paragraph left inside an item after a nested bullet was removed has no
  // marker, and stripping the enclosing item's bullet would be the wrong edit.
  if (markerListType($from) !== listType) return false;
  const fromList = findInnermostList($from, listType);
  if (!fromList) return false;
  const toList = findInnermostList($to, listType);
  if (!toList) return false;
  // A selection can span a parent item and its nested child, so the list being
  // unwrapped is the outermost of the two and both ends must sit in it.
  const listDepth = Math.min(fromList.depth, toList.depth);
  if ($from.before(listDepth) !== $to.before(listDepth)) return false;
  const list = $from.node(listDepth);
  if (!isListNode(list) || list.type.name !== listType) return false;

  const itemDepth = listDepth + 1;
  if ($from.depth < itemDepth || $to.depth < itemDepth) return false;
  if ($from.node(itemDepth).type.name !== "listItem") return false;
  if ($to.node(itemDepth).type.name !== "listItem") return false;

  const items = listItems(list);
  const fromIndex = $from.index(listDepth);
  const toIndex = Math.min($to.index(listDepth), items.length - 1);
  if (fromIndex > toIndex) return false;

  const listPos = $from.before(listDepth);
  const blocks = liftSelectedItems(
    list,
    listPos,
    listType,
    { first: fromIndex, last: toIndex },
    $from.pos,
    $to.pos,
  );
  const liftedPos = listPos + (fromIndex > 0 ? blocks[0].nodeSize : 0);

  const itemStart = $from.start(itemDepth);
  const offsetFrom = $from.pos - itemStart;
  const offsetTo = $to.pos - itemStart;
  const tr = state.tr.replaceWith(listPos, listPos + list.nodeSize, blocks);
  if (blocks.length > 0) {
    const end = tr.doc.content.size;
    tr.setSelection(
      TextSelection.between(
        tr.doc.resolve(Math.min(liftedPos + offsetFrom, end)),
        tr.doc.resolve(Math.min(liftedPos + offsetTo, end)),
      ),
    );
  }
  editor.view.dispatch(tr.scrollIntoView());
  editor.commands.focus();
  return true;
}

/**
 * A selection that starts in a list and runs past its end is still a toggle
 * off: only the items it covers should lose their bullet, and the blocks below
 * the list must stay as they are. The cross-block toggle would instead adopt
 * those blocks into the list, making the paragraph after the selection a new
 * item. Lift the selected items out of the list on their own.
 */
function removeListPastEnd(
  editor: Editor,
  listType: "bulletList" | "orderedList",
): boolean {
  if (!editor.isEditable) return false;
  const { state } = editor;
  const { selection } = state;
  if (!(selection instanceof TextSelection) || selection.empty) return false;
  const { $from, $to } = selection;
  if ($from.depth < 3) return false;
  if (markerListType($from) !== listType) return false;
  const fromList = findInnermostList($from, listType);
  if (!fromList) return false;
  const list = fromList.node;
  const listPos = $from.before(fromList.depth);
  const listEnd = listPos + list.nodeSize;
  // A selection that stays inside the list is removeListItem's job, and one
  // that starts above the list is a toggle on, not off.
  if ($to.pos <= listEnd) return false;

  const itemDepth = fromList.depth + 1;
  if ($from.depth < itemDepth) return false;
  const items = listItems(list);
  const fromIndex = $from.index(fromList.depth);
  if (fromIndex >= items.length) return false;

  const blocks = liftSelectedItems(
    list,
    listPos,
    listType,
    { first: fromIndex, last: items.length - 1 },
    $from.pos,
    listEnd,
  );
  const liftedPos = listPos + (fromIndex > 0 ? blocks[0].nodeSize : 0);

  const itemStart = $from.start(itemDepth);
  const offsetFrom = $from.pos - itemStart;
  const tr = state.tr.replaceWith(listPos, listEnd, blocks);
  const end = tr.doc.content.size;
  tr.setSelection(
    TextSelection.between(
      tr.doc.resolve(Math.min(liftedPos + offsetFrom, end)),
      tr.doc.resolve(Math.min(tr.mapping.map($to.pos), end)),
    ),
  );
  editor.view.dispatch(tr.scrollIntoView());
  editor.commands.focus();
  return true;
}

// Retag list nodes (including nested sublists) without touching their items,
// so a full-document toggle converts lists in place instead of wrapping every
// selected block - including paragraphs and nested lists - in a new list.
function convertList(node: ProseMirrorNode, listType: "bulletList" | "orderedList"): ProseMirrorNode {
  const type = isListNode(node) ? node.type.schema.nodes[listType] : node.type;
  const children: ProseMirrorNode[] = [];
  node.forEach((child) => {
    children.push(isListNode(child) || child.type.name === "listItem" ? convertList(child, listType) : child);
  });
  return type.create(node.attrs, children, node.marks);
}

/**
 * Plain blocks left inside a list item after nested items lost their bullets
 * have no marker of their own. Turning list formatting back on for them should
 * make those blocks items again next to the sublist they were lifted out of,
 * joined to it when the sublist has the requested type. Wrapping the enclosing
 * item instead would strip the parent's bullet.
 */
function restoreListItem(
  editor: Editor,
  listType: "bulletList" | "orderedList",
): boolean {
  if (!editor.isEditable) return false;
  const { state } = editor;
  const { selection } = state;
  if (!(selection instanceof TextSelection)) return false;
  const { $from, $to } = selection;
  if ($from.depth < 3 || $to.depth < 3) return false;
  const item = $from.node(-1);
  if (item.type.name !== "listItem") return false;
  // The toggle applies to this one item, so both ends must stay inside it.
  if ($to.before(-1) !== $from.before(-1)) return false;
  const firstIndex = $from.index(-1);
  const lastIndex = $to.index(-1);
  if (firstIndex === 0 || lastIndex < firstIndex) return false;
  const blocks: ProseMirrorNode[] = [];
  for (let index = firstIndex; index <= lastIndex; index += 1) {
    const block = item.maybeChild(index);
    if (!block || block.type.name !== "paragraph") return false;
    blocks.push(block);
  }

  const blockStart = $from.before();
  const blockEnd = $to.after();
  const contentStart = blockStart + 1;
  const fromOffset = $from.pos - contentStart;
  const lastContentStart = $to.before() + 1;
  const toOffset = $to.pos - lastContentStart;
  const newItems = blocks.map((block) => item.type.create(item.attrs, block));
  const next = item.maybeChild(lastIndex + 1);
  const previous = item.maybeChild(firstIndex - 1);
  let tr = state.tr.delete(blockStart, blockEnd);
  // Where the first restored paragraph's own text now starts, relative to
  // contentStart. Every later item adds another wrapper, hence +2 per item.
  let shift: number;
  if (next && next.type.name === listType) {
    // Prepending to the trailing sublist keeps its start, so the restored items
    // take the next numbers and shift every child below them up. Start the
    // sublist earlier so the items land on the numbers they had before.
    const start = Number(next.attrs.start ?? 1);
    const baseStart = Number.isSafeInteger(start) && start > 1 ? start : 1;
    // A continued sublist counts on from the list above it, so it has no local
    // start to move back; setting one would override [resume] in the PDF.
    if (next.attrs.resume !== true && baseStart > newItems.length) {
      tr = tr.setNodeMarkup(blockStart, undefined, {
        ...next.attrs,
        start: baseStart - newItems.length,
      });
    }
    tr.insert(blockStart + 1, newItems);
    shift = 2;
  } else if (previous && previous.type.name === listType) {
    tr.insert(blockStart - 1, newItems);
    shift = 0;
  } else {
    tr = state.tr.replaceWith(
      blockStart,
      blockEnd,
      state.schema.nodes[listType].create(null, newItems),
    );
    shift = 2;
  }
  tr.setSelection(
    TextSelection.create(
      tr.doc,
      contentStart + shift + fromOffset,
      lastContentStart + shift + 2 * (lastIndex - firstIndex) + toOffset,
    ),
  );
  editor.view.dispatch(tr.scrollIntoView());
  editor.commands.focus();
  return true;
}

/**
 * A selection that covers a paragraph and a list below it should give one flat
 * list. ProseMirror's default toggle wraps every selected block in a new list,
 * which nests the existing list under the paragraph. Instead collect the
 * selected blocks into a single list of the target type: ordinary paragraphs
 * become items and an existing list contributes its own items, so everything
 * stays at the same level. Other block types are left to the default toggle.
 */
function toggleListAcrossBlocks(
  editor: Editor,
  listType: "bulletList" | "orderedList",
): boolean {
  if (!editor.isEditable) return false;
  const { state } = editor;
  const { selection } = state;
  if (!(selection instanceof TextSelection) || selection.empty) return false;
  const { from, to } = selection;

  const blocks: { node: ProseMirrorNode; pos: number }[] = [];
  let hasList = false;
  let unsupported = false;
  let pos = 0;
  state.doc.forEach((node) => {
    const start = pos;
    pos += node.nodeSize;
    if (!(start < to && pos > from)) return;
    if (isListNode(node)) {
      hasList = true;
    } else if (node.type.name !== "paragraph") {
      unsupported = true;
      return;
    }
    blocks.push({ node, pos: start });
  });
  if (!hasList || unsupported || blocks.length < 2) return false;

  const itemType = state.schema.nodes.listItem;
  const items: ProseMirrorNode[] = [];
  blocks.forEach(({ node }) => {
    if (isListNode(node)) {
      node.forEach((item) => items.push(item));
    } else {
      items.push(itemType.create(null, node));
    }
  });

  const list = state.schema.nodes[listType].create(null, items);
  const first = blocks[0];
  const last = blocks[blocks.length - 1];
  const tr = state.tr.replaceWith(first.pos, last.pos + last.node.nodeSize, list);
  tr.setSelection(
    TextSelection.between(
      tr.doc.resolve(first.pos + 3),
      tr.doc.resolve(first.pos + list.nodeSize - 2),
    ),
  );
  editor.view.dispatch(tr.scrollIntoView());
  editor.commands.focus();
  return true;
}

// Apply a whole-document toggle to one block, descending into containers such
// as quotes and table cells so a list inside keeps its wrapper.
function toggleListInBlock(
  node: ProseMirrorNode,
  listType: "bulletList" | "orderedList",
): { blocks: ProseMirrorNode[]; changed: boolean } {
  if (node.type.name === listType) {
    return { blocks: unwrapList(node, listType), changed: true };
  }
  if (isListNode(node)) {
    return { blocks: [convertList(node, listType)], changed: true };
  }
  if (node.isTextblock || node.childCount === 0) {
    return { blocks: [node], changed: false };
  }
  const children: ProseMirrorNode[] = [];
  let changed = false;
  node.forEach((child) => {
    const result = toggleListInBlock(child, listType);
    changed = changed || result.changed;
    children.push(...result.blocks);
  });
  if (!changed) return { blocks: [node], changed: false };
  return {
    blocks: [node.type.create(node.attrs, children, node.marks)],
    changed: true,
  };
}

/**
 * Toggle a list type. When the entire document is selected, ProseMirror's
 * default toggle wraps every selected block in a new list, which nests existing
 * lists under the first paragraph and can append an empty item. Instead handle
 * the selected lists directly: unwrap lists that already have the target type
 * and retag lists of the other type in place, leaving ordinary blocks alone.
 */
export function toggleList(editor: Editor, listType: "bulletList" | "orderedList"): boolean {
  if (isAllSelected(editor)) {
    const { state, view } = editor;
    const blocks: ProseMirrorNode[] = [];
    let changed = false;
    state.doc.forEach((node) => {
      const result = toggleListInBlock(node, listType);
      changed = changed || result.changed;
      blocks.push(...result.blocks);
    });
    if (changed) {
      const replacement =
        blocks.length > 0 ? blocks : [state.schema.nodes.paragraph.create()];
      view.dispatch(state.tr.replaceWith(0, state.doc.content.size, replacement).scrollIntoView());
      editor.commands.focus();
      return true;
    }
  }
  if (removeListItem(editor, listType)) return true;
  if (removeListPastEnd(editor, listType)) return true;
  if (restoreListItem(editor, listType)) return true;
  if (toggleListAcrossBlocks(editor, listType)) return true;
  const cmd = listType === "bulletList" ? "toggleBulletList" : "toggleOrderedList";
  return editor.chain().focus()[cmd]().run();
}
