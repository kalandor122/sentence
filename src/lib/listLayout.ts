import type { DocumentNode, ListLabelAlign } from "./types";

/**
 * enumitem's per-level list geometry, held on a list node: the left margin of
 * the list body, the gap after the label, the width of the label box, and
 * whether the label is flushed left in that box instead of enumitem's default
 * right alignment. Lengths are centimetres, the unit the paragraph indents and
 * the exporter use. Every field is optional: null means the LaTeX default and
 * writes no option at all.
 */
export interface ListLayout {
  leftMargin: number | null;
  labelSep: number | null;
  labelWidth: number | null;
  labelAlign: ListLabelAlign | null;
}

export const EMPTY_LIST_LAYOUT: ListLayout = {
  leftMargin: null,
  labelSep: null,
  labelWidth: null,
  labelAlign: null,
};

// The exporter and parser settle on four decimal places, so the editor and
// the source agree on the same value after a round trip.
export function formatListLength(value: number): string {
  return `${Number(value.toFixed(4))}cm`;
}

function normalizeListLength(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const number =
    typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  if (!Number.isFinite(number) || number < 0) return null;
  return Number(number.toFixed(4));
}

// enumitem's default alignment is right, so only an explicit left choice is a
// setting; a hand-written align=right reads back as the default.
function normalizeListAlign(value: unknown): ListLabelAlign | null {
  return value === "left" ? "left" : null;
}

/** The layout attributes stored on a list node, with invalid values dropped. */
export function normalizeListLayout(attrs: Record<string, unknown> | undefined): ListLayout {
  return {
    leftMargin: normalizeListLength(attrs?.leftMargin),
    labelSep: normalizeListLength(attrs?.labelSep),
    labelWidth: normalizeListLength(attrs?.labelWidth),
    labelAlign: normalizeListAlign(attrs?.labelAlign),
  };
}

function isListNode(node: DocumentNode): boolean {
  return node.type === "bulletList" || node.type === "orderedList";
}

/** The enumitem options for a list node's configured layout, in a fixed order. */
export function listLayoutOptions(node: DocumentNode): string[] {
  if (!isListNode(node)) return [];
  const layout = normalizeListLayout(node.attrs);
  const options: string[] = [];
  if (layout.leftMargin !== null) {
    options.push(`leftmargin=${formatListLength(layout.leftMargin)}`);
  }
  if (layout.labelSep !== null) {
    options.push(`labelsep=${formatListLength(layout.labelSep)}`);
  }
  if (layout.labelWidth !== null) {
    options.push(`labelwidth=${formatListLength(layout.labelWidth)}`);
  }
  if (layout.labelAlign === "left") options.push("align=left");
  return options;
}

/** Whether a list node carries any layout option, so enumitem is needed. */
export function hasListLayout(node: DocumentNode): boolean {
  return listLayoutOptions(node).length > 0;
}
