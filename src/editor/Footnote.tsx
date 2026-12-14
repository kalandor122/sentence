import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import { useEffect, useState } from "react";

type DocumentNode = NodeViewProps["editor"]["state"]["doc"];

// Footnotes and endnotes share one marker: both are inline atoms whose number
// follows the notes of their own kind before them in the document.
type NoteKind = "footnote" | "endnote";

const NOTE_LABELS: Record<NoteKind, string> = {
  footnote: "Footnote",
  endnote: "Endnote",
};

function noteMarker(doc: DocumentNode, pos: number | undefined, kind: NoteKind): number {
  if (pos === undefined) return 1;
  let marker = 1;
  doc.descendants((node, nodePos) => {
    if (node.type.name !== kind || nodePos >= pos) return true;
    // An explicit `\footnote[2]{...}`, a custom mark from a
    // `\footnotemark`/`\footnotetext` pair or `\endnote[2]{...}` prints its
    // own mark without advancing the counter, so it must not shift the markers
    // that follow it.
    if (typeof node.attrs.number === "string" && node.attrs.number) return true;
    if (typeof node.attrs.mark === "string" && node.attrs.mark) return true;
    marker += 1;
    return true;
  });
  return marker;
}

function NoteNodeView({ editor, getPos, node, kind }: NodeViewProps & { kind: NoteKind }) {
  const text = typeof node.attrs.text === "string" ? node.attrs.text : "";
  const number = typeof node.attrs.number === "string" && node.attrs.number ? node.attrs.number : "";
  const mark = typeof node.attrs.mark === "string" && node.attrs.mark ? node.attrs.mark : "";
  const [marker, setMarker] = useState(() => noteMarker(editor.state.doc, getPos(), kind));
  const label = mark || number || String(marker);
  const dataAttribute = kind === "footnote" ? "data-footnote" : "data-endnote";

  useEffect(() => {
    const refresh = () => setMarker(noteMarker(editor.state.doc, getPos(), kind));
    refresh();
    editor.on("transaction", refresh);
    return () => {
      editor.off("transaction", refresh);
    };
  }, [editor, getPos, kind]);

  return (
    <NodeViewWrapper
      as="sup"
      className={kind}
      {...{ [dataAttribute]: "" }}
      data-text={text}
      {...(number ? { "data-number": number } : {})}
      {...(mark ? { "data-mark": mark } : {})}
      title={text}
      aria-label={`${NOTE_LABELS[kind]} ${label}${text ? `: ${text}` : ""}`}
      contentEditable={false}
    >
      {label}
    </NodeViewWrapper>
  );
}

function FootnoteNodeView(props: NodeViewProps) {
  return <NoteNodeView {...props} kind="footnote" />;
}

function EndnoteNodeView(props: NodeViewProps) {
  return <NoteNodeView {...props} kind="endnote" />;
}

export function footnoteNodeView() {
  return ReactNodeViewRenderer(FootnoteNodeView);
}

export function endnoteNodeView() {
  return ReactNodeViewRenderer(EndnoteNodeView);
}
