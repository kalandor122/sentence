import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import { useEffect, useState } from "react";

type DocumentNode = NodeViewProps["editor"]["state"]["doc"];

function footnoteMarker(doc: DocumentNode, pos: number | undefined): number {
  if (pos === undefined) return 1;
  let marker = 1;
  doc.descendants((node, nodePos) => {
    if (node.type.name !== "footnote" || nodePos >= pos) return true;
    // An explicit `\footnote[2]{...}` prints that number without advancing the
    // counter, so it must not shift the markers that follow it.
    if (typeof node.attrs.number === "string" && node.attrs.number) return true;
    marker += 1;
    return true;
  });
  return marker;
}

function FootnoteNodeView({ editor, getPos, node }: NodeViewProps) {
  const text = typeof node.attrs.text === "string" ? node.attrs.text : "";
  const number = typeof node.attrs.number === "string" && node.attrs.number ? node.attrs.number : "";
  const [marker, setMarker] = useState(() => footnoteMarker(editor.state.doc, getPos()));
  const label = number || String(marker);

  useEffect(() => {
    const refresh = () => setMarker(footnoteMarker(editor.state.doc, getPos()));
    refresh();
    editor.on("transaction", refresh);
    return () => {
      editor.off("transaction", refresh);
    };
  }, [editor, getPos]);

  return (
    <NodeViewWrapper
      as="sup"
      className="footnote"
      data-footnote=""
      data-text={text}
      {...(number ? { "data-number": number } : {})}
      title={text}
      aria-label={`Footnote ${label}${text ? `: ${text}` : ""}`}
      contentEditable={false}
    >
      {label}
    </NodeViewWrapper>
  );
}

export function footnoteNodeView() {
  return ReactNodeViewRenderer(FootnoteNodeView);
}
