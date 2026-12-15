import type { DocumentNode, SentenceDocument } from "./types";

/** One entry of the navigation pane, read from the document model. */
export interface OutlineEntry {
  /** Heading level: 1 = section, 2 = subsection, 3 = subsubsection. */
  level: number;
  /** Visible heading text, with inline math kept as its LaTeX source. */
  text: string;
  /** Zero-based index of the heading among the document's headings. */
  position: number;
}

// textContent drops atom nodes, which is where inline math keeps its source.
// The pane mirrors the heading the reader sees, so it reads the latex instead.
function outlineText(node: DocumentNode): string {
  if (node.type === "mathInline") {
    const latex = node.attrs?.latex;
    return typeof latex === "string" ? latex : "";
  }
  if (node.type === "hardBreak") return " ";
  return (node.text ?? "") + (node.content ?? []).map(outlineText).join("");
}

/**
 * Every heading in the document, in document order, with its level. The
 * navigation pane is a view over this list only: it never adds anything to the
 * model, so the exported LaTeX is unchanged while the pane is open.
 */
export function outlineEntries(document: SentenceDocument): OutlineEntry[] {
  const entries: OutlineEntry[] = [];
  const visit = (node: DocumentNode) => {
    if (node.type === "heading") {
      const text = (node.content ?? []).map(outlineText).join("").trim() || "Untitled heading";
      entries.push({
        level: Number(node.attrs?.level ?? 1),
        text,
        position: entries.length,
      });
    }
    for (const child of node.content ?? []) visit(child);
  };
  for (const child of document.content ?? []) visit(child);
  return entries;
}
