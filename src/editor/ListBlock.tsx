import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import { useEffect, useState } from "react";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";

export const LIST_COMPILE_NOTE =
  "Final list and page numbers are generated when the PDF compiles.";

export type ListKind = "figures" | "tables";

interface ListEntry {
  number: string;
  text: string;
}

export function listTitle(kind: ListKind): string {
  return kind === "figures" ? "List of figures" : "List of tables";
}

export function listEmptyText(kind: ListKind): string {
  return kind === "figures"
    ? "Add captioned figures to see the entries."
    : "Add captioned tables to see the entries.";
}

function captionOf(node: ProseMirrorNode): string {
  const caption = node.attrs?.caption;
  return typeof caption === "string" ? caption.trim() : "";
}

// LaTeX numbers a figure or table only when it carries \caption: that is the
// command that steps the counter and writes the .lof/.lot entry. The preview
// therefore lists captioned block images and tables in document order, which is
// the order the PDF prints its numbers in.
export function listEntries(doc: ProseMirrorNode, kind: ListKind): ListEntry[] {
  const type = kind === "figures" ? "image" : "table";
  const entries: ListEntry[] = [];
  doc.descendants((node) => {
    if (node.type.name !== type) return true;
    const text = captionOf(node);
    if (!text) return true;
    entries.push({ number: String(entries.length + 1), text });
    return true;
  });
  return entries;
}

function sameEntries(left: ListEntry[], right: ListEntry[]): boolean {
  return (
    left.length === right.length &&
    left.every(
      (entry, index) =>
        entry.number === right[index].number && entry.text === right[index].text,
    )
  );
}

function ListNodeView({ editor, node }: NodeViewProps) {
  const kind: ListKind = node.type.name === "listOfTables" ? "tables" : "figures";
  const [entries, setEntries] = useState(() => listEntries(editor.state.doc, kind));

  useEffect(() => {
    const refresh = () => {
      const next = listEntries(editor.state.doc, kind);
      setEntries((current) => (sameEntries(current, next) ? current : next));
    };
    refresh();
    editor.on("transaction", refresh);
    return () => {
      editor.off("transaction", refresh);
    };
  }, [editor, kind]);

  return (
    <NodeViewWrapper
      as="nav"
      className="toc-block"
      data-list={kind}
      contentEditable={false}
      aria-label={`${listTitle(kind)} preview`}
    >
      <div className="toc-block-title">{listTitle(kind)}</div>
      {entries.length > 0 ? (
        <ol className="toc-entries">
          {entries.map((entry) => (
            <li className="toc-entry" key={`${entry.number}-${entry.text}`}>
              <span className="toc-entry-number">{entry.number}</span>
              <span className="toc-entry-text">{entry.text}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="toc-block-empty">{listEmptyText(kind)}</p>
      )}
      <p className="toc-block-note">{LIST_COMPILE_NOTE}</p>
    </NodeViewWrapper>
  );
}

export function listNodeView() {
  return ReactNodeViewRenderer(ListNodeView);
}
