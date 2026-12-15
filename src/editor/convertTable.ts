import type { Editor } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";
import { convertTableToText, convertTextToTable } from "../lib/latex";
import type { DocumentNode } from "../lib/types";

// The ribbon enables Table to text while the selection touches a table, and
// Text to table while it touches a tab-separated paragraph. Both read the same
// selection the conversion commands act on, so a disabled button always means
// the command has nothing to convert.
export interface TableTextTarget {
  table: boolean;
  text: boolean;
}

function nodeHasTab(node: ProseMirrorNode): boolean {
  return node.textContent.includes("\t");
}

function tableTargets(editor: Editor): Array<{ pos: number; node: ProseMirrorNode }> {
  const { selection, doc } = editor.state;
  const targets: Array<{ pos: number; node: ProseMirrorNode }> = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== "table") return true;
    const overlaps = selection.empty
      ? pos < selection.from && selection.from < pos + node.nodeSize
      : pos < selection.to && pos + node.nodeSize > selection.from;
    if (overlaps) targets.push({ pos, node });
    return false;
  });
  return targets;
}

function tabbedParagraphs(editor: Editor): Array<{ pos: number; node: ProseMirrorNode }> {
  const paragraphs: Array<{ pos: number; node: ProseMirrorNode }> = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "table") return false;
    if (node.type.name === "paragraph" && nodeHasTab(node)) {
      paragraphs.push({ pos, node });
      return false;
    }
    return true;
  });
  return paragraphs;
}

interface ParagraphTarget {
  pos: number;
  node: ProseMirrorNode;
}

// The runs of consecutive tab-separated paragraphs the selection would convert:
// the run around the cursor when the selection is empty, or every run the range
// touches. Shared with the ribbon target check so the button's enabled state
// and the command's effect cannot disagree.
function selectedTextRuns(editor: Editor): ParagraphTarget[][] {
  const paragraphs = tabbedParagraphs(editor);
  if (paragraphs.length === 0) return [];
  const runs: ParagraphTarget[][] = [];
  for (const paragraph of paragraphs) {
    const previousRun = runs[runs.length - 1];
    const previous = previousRun?.[previousRun.length - 1];
    if (previous && paragraph.pos === previous.pos + previous.node.nodeSize) {
      previousRun.push(paragraph);
    } else {
      runs.push([paragraph]);
    }
  }
  const { selection } = editor.state;
  if (selection.empty) {
    const { $from } = selection;
    let paragraphPos: number | null = null;
    for (let depth = $from.depth; depth > 0; depth -= 1) {
      if ($from.node(depth).type.name === "paragraph") {
        paragraphPos = $from.before(depth);
        break;
      }
    }
    if (paragraphPos === null) return [];
    return runs.filter((run) => run.some((entry) => entry.pos === paragraphPos));
  }
  return runs.filter((run) =>
    run.some(
      (entry) => entry.pos < selection.to && entry.pos + entry.node.nodeSize > selection.from,
    ),
  );
}

export function tableTextTarget(editor: Editor | null): TableTextTarget {
  if (!editor || editor.isDestroyed) return { table: false, text: false };
  return {
    table: tableTargets(editor).length > 0,
    text: selectedTextRuns(editor).length > 0,
  };
}

function asDocumentNode(node: ProseMirrorNode): DocumentNode {
  return node.toJSON() as unknown as DocumentNode;
}

// Replace each table in the selection (the table at the cursor when the
// selection is empty) with its tab-separated paragraphs in one transaction, so
// a single undo puts the table back.
export function convertTableToTextInEditor(editor: Editor): number {
  if (editor.isDestroyed || !editor.isEditable) return 0;
  const targets = tableTargets(editor);
  if (targets.length === 0) return 0;
  const tr = closeHistory(editor.state.tr);
  for (const target of [...targets].sort((left, right) => right.pos - left.pos)) {
    const converted = convertTableToText({
      type: "doc",
      content: [asDocumentNode(target.node)],
    });
    const nodes = converted.content.map((node) => editor.schema.nodeFromJSON(node));
    const end = target.pos + target.node.nodeSize;
    if (nodes.length === 0) tr.delete(target.pos, end);
    else tr.replaceWith(target.pos, end, nodes);
  }
  const firstPos = Math.min(...targets.map((target) => target.pos));
  tr.setSelection(
    TextSelection.near(tr.doc.resolve(Math.min(firstPos + 1, tr.doc.content.size)), 1),
  );
  editor.view.dispatch(tr);
  editor.view.focus();
  return targets.length;
}

// Replace each run of consecutive tab-separated paragraphs that the selection
// overlaps (the run around the cursor when the selection is empty) with one
// table. The runs are independent, so a document with prose between two tables
// converted to text converts them back as two tables.
export function convertTextToTableInEditor(editor: Editor): number {
  if (editor.isDestroyed || !editor.isEditable) return 0;
  const selectedRuns = selectedTextRuns(editor);
  if (selectedRuns.length === 0) return 0;
  const tr = closeHistory(editor.state.tr);
  const ordered = [...selectedRuns].sort((left, right) => left[0].pos - right[0].pos);
  for (const run of [...ordered].reverse()) {
    const converted = convertTextToTable({
      type: "doc",
      content: run.map((entry) => asDocumentNode(entry.node)),
    });
    const table = converted.content[0];
    if (!table || table.type !== "table") continue;
    const last = run[run.length - 1];
    tr.replaceWith(run[0].pos, last.pos + last.node.nodeSize, editor.schema.nodeFromJSON(table));
  }
  const firstPos = ordered[0][0].pos;
  tr.setSelection(
    TextSelection.near(tr.doc.resolve(Math.min(firstPos + 1, tr.doc.content.size)), 1),
  );
  editor.view.dispatch(tr);
  editor.view.focus();
  return ordered.length;
}
