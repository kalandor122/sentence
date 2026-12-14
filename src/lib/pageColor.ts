import type { PageColorToken } from "./types";

export interface PageColorOption {
  key: PageColorToken;
  label: string;
  /** The HTML value the LaTeX preamble defines the token with; empty when unset. */
  hex: string;
  /** The design token the editor paints the page with. */
  css: string;
}

// Page background choices are the colour tokens in docs/DESIGN.md: the editor
// paints the sheet with the CSS custom property and the LaTeX preamble defines
// the same token name from the same value. "default" is white paper and writes
// no colour command at all.
export const PAGE_COLOR_OPTIONS: readonly PageColorOption[] = [
  { key: "default", label: "White", hex: "", css: "var(--paper)" },
  { key: "chrome", label: "Chrome", hex: "F3F2F1", css: "var(--chrome)" },
  { key: "chrome-strong", label: "Chrome strong", hex: "EDEBE9", css: "var(--chrome-strong)" },
  { key: "canvas", label: "Canvas", hex: "E6E6E6", css: "var(--canvas)" },
  { key: "line", label: "Line", hex: "E1DFDD", css: "var(--line)" },
  { key: "line-strong", label: "Line strong", hex: "D2D0CE", css: "var(--line-strong)" },
  { key: "accent-soft", label: "Accent soft", hex: "DEECF9", css: "var(--accent-soft)" },
  { key: "accent", label: "Accent", hex: "2B579A", css: "var(--accent)" },
  { key: "accent-hover", label: "Accent hover", hex: "1F4278", css: "var(--accent-hover)" },
  { key: "muted", label: "Muted", hex: "605E5C", css: "var(--muted)" },
  { key: "faint", label: "Faint", hex: "8A8886", css: "var(--faint)" },
  { key: "ink", label: "Ink", hex: "201F1E", css: "var(--ink)" },
  { key: "danger", label: "Danger", hex: "A4262C", css: "var(--danger)" },
];

export function pageColorOption(token: PageColorToken | undefined): PageColorOption {
  return PAGE_COLOR_OPTIONS.find((option) => option.key === token) ?? PAGE_COLOR_OPTIONS[0];
}

export function pageColorCss(token: PageColorToken | undefined): string {
  return pageColorOption(token).css;
}

export function pageColorTokenFromLatex(name: string): PageColorToken | null {
  // \pagecolor{paper} is white, which is the unset default.
  if (name === "paper") return "default";
  const option = PAGE_COLOR_OPTIONS.find((candidate) => candidate.key === name);
  return option ? option.key : null;
}
