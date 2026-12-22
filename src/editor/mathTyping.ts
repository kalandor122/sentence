import { Extension, InputRule } from "@tiptap/core";
import { desmosToLatex } from "../lib/desmosMath";
import { latexHasError } from "./KatexMath";

// Typing `$x^2$` in the page turns the delimited text into one mathInline
// atom. Dollar signs also show up in prose ("$5 and $10"), so only text that
// converts to clean, finished LaTeX becomes an equation; everything else
// stays literal text.
const TYPED_MATH = /\$([^$\n]{1,200})\$$/;

// A formula that stops on an operator or leaves a bracket open is still being
// typed, not finished.
const DANGLING_ENDINGS = new Set([
  "+",
  "-",
  "*",
  "/",
  "^",
  "_",
  "=",
  "<",
  ">",
  ",",
  "(",
  "[",
  "{",
]);

const CLOSING_BRACKETS = new Set([")", "]", "}"]);

/**
 * Convert the body of a typed `$...$` into the LaTeX stored on the mathInline
 * node, or null when it looks like prose, a partial formula or broken LaTeX.
 */
export function inlineMathLatex(content: string): string | null {
  if (content.length < 1 || content.length > 200) return null;
  // Leading or trailing space is prose or a selection, not a finished formula.
  if (content.trim() !== content) return null;
  // A backslash directly before the closing delimiter escapes it, and an
  // escaped dollar inside the body is literal text rather than a delimiter.
  if (content.includes("\\$") || content.endsWith("\\")) return null;
  if (CLOSING_BRACKETS.has(content[0])) return null;
  if (DANGLING_ENDINGS.has(content[content.length - 1])) return null;
  const conversion = desmosToLatex(content);
  if (conversion.notices.length > 0) return null;
  if (conversion.latex.trim() === "") return null;
  if (latexHasError(conversion.latex, false)) return null;
  return conversion.latex;
}

export const MathTyping = Extension.create({
  name: "mathTyping",

  addInputRules() {
    return [
      new InputRule({
        find: TYPED_MATH,
        handler: ({ state, range, match }) => {
          const content = match[1];
          if (typeof content !== "string") return null;
          // `\$` is an escaped dollar: it never opens or closes a formula.
          const $start = state.doc.resolve(range.from);
          if (
            $start.parentOffset > 0 &&
            $start.parent.textBetween($start.parentOffset - 1, $start.parentOffset) === "\\"
          ) {
            return null;
          }
          const latex = inlineMathLatex(content);
          if (latex === null) return null;
          const nodeType = state.schema.nodes.mathInline;
          if (!nodeType) return null;
          state.tr.replaceWith(range.from, range.to, nodeType.create({ latex }));
        },
      }),
    ];
  },
});
