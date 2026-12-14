import { useEffect, useMemo, useRef, useState } from "react";
import Modal from "./Modal";
import { latexHasBlankLine, latexHasError, latexHasUnclosedComment, renderLatex } from "../editor/KatexMath";
import { isLatexReferenceTarget } from "../lib/latex";

export interface MathSubmitOptions {
  numbered: boolean;
  label: string;
}

interface MathDialogProps {
  open: boolean;
  display: boolean;
  environment?: string;
  initialLatex?: string;
  initialNumbered?: boolean;
  initialLabel?: string;
  onClose: () => void;
  onSubmit: (latex: string, options: MathSubmitOptions) => void;
}

const TEMPLATES: Array<{ label: string; snippet: string }> = [
  { label: "a⁄b", snippet: "\\frac{a}{b}" },
  { label: "√x", snippet: "\\sqrt{x}" },
  { label: "x²", snippet: "^{2}" },
  { label: "xₙ", snippet: "_{n}" },
  { label: "∫", snippet: "\\int_{a}^{b}" },
  { label: "Σ", snippet: "\\sum_{i=1}^{n}" },
  { label: "α", snippet: "\\alpha" },
  { label: "β", snippet: "\\beta" },
  { label: "π", snippet: "\\pi" },
  { label: "λ", snippet: "\\lambda" },
  { label: "∞", snippet: "\\infty" },
  { label: "≤", snippet: "\\leq" },
  { label: "≥", snippet: "\\geq" },
  { label: "≈", snippet: "\\approx" },
  { label: "×", snippet: "\\times" },
  { label: "±", snippet: "\\pm" },
];

export default function MathDialog({
  open,
  display,
  environment = "",
  initialLatex = "",
  initialNumbered = false,
  initialLabel = "",
  onClose,
  onSubmit,
}: MathDialogProps) {
  const [latex, setLatex] = useState(initialLatex);
  const [numbered, setNumbered] = useState(initialNumbered);
  const [label, setLabel] = useState(initialLabel);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (open) {
      setLatex(initialLatex);
      setNumbered(initialNumbered);
      setLabel(initialLabel);
    }
  }, [initialLabel, initialLatex, initialNumbered, open]);

  // Only an equation environment has a number to show; align/gather blocks
  // carry their own starred or unstarred environment instead.
  const equationOptions = display && environment === "";
  const html = useMemo(() => renderLatex(latex, display, environment), [display, environment, latex]);
  const invalid = useMemo(
    () => latex.trim().length > 0 && latexHasError(latex, display, environment),
    [display, environment, latex],
  );
  const editing = initialLatex.trim().length > 0;
  const blankLine = useMemo(() => latexHasBlankLine(latex, environment), [environment, latex]);
  const unclosedComment = useMemo(
    () => !display && latexHasUnclosedComment(latex),
    [display, latex],
  );
  const labelError =
    equationOptions && numbered && label.trim() && !isLatexReferenceTarget(label.trim())
      ? "A label cannot contain spaces, braces, parentheses or LaTeX special characters."
      : null;
  const error = invalid
    ? unclosedComment
      ? "A percent sign starts a LaTeX comment and would hide the closing delimiter. Write \\% for a literal percent sign."
      : blankLine
        ? "Blank lines are not allowed in math. Remove the empty line and try again."
        : "This LaTeX could not be rendered. Check the syntax and try again."
    : null;

  const insertSnippet = (snippet: string) => {
    const input = inputRef.current;
    if (!input) {
      setLatex((current) => current + snippet);
      return;
    }
    const start = input.selectionStart ?? latex.length;
    const end = input.selectionEnd ?? latex.length;
    const next = latex.slice(0, start) + snippet + latex.slice(end);
    setLatex(next);
    requestAnimationFrame(() => {
      input.focus();
      const caret = start + snippet.length;
      input.setSelectionRange(caret, caret);
    });
  };

  const submit = () => {
    if (!latex.trim() || invalid || labelError) return;
    onSubmit(latex.trim(), {
      numbered: equationOptions ? numbered : false,
      label: equationOptions && numbered ? label.trim() : "",
    });
    onClose();
  };

  return (
    <Modal
      open={open}
      title={
        display
          ? editing
            ? "Edit equation"
            : "Insert equation"
          : editing
            ? "Edit inline equation"
            : "Insert inline equation"
      }
      description="Type LaTeX and see the result. Click an equation in the document to edit it later."
      onClose={onClose}
      footer={
        <>
          <button className="secondary-button" type="button" onClick={onClose}>Cancel</button>
          <button className="primary-button" type="button" disabled={!latex.trim() || invalid || Boolean(labelError)} onClick={submit}>
            {editing ? "Update" : "Insert"}
          </button>
        </>
      }
    >
      <div className="math-toolbar">
        {TEMPLATES.map((template) => (
          <button
            key={template.label}
            type="button"
            className="math-template"
            title={template.snippet}
            onClick={() => insertSnippet(template.snippet)}
          >
            {template.label}
          </button>
        ))}
      </div>
      <label className="dialog-field">
        <span>LaTeX source</span>
        <textarea
          ref={inputRef}
          autoFocus
          rows={3}
          value={latex}
          placeholder={"\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}"}
          aria-invalid={invalid}
          aria-describedby={error ? "math-dialog-error" : undefined}
          onChange={(event) => setLatex(event.target.value)}
          onKeyDown={(event) => {
            if ((event.ctrlKey || event.metaKey) && event.key === "Enter") submit();
          }}
        />
        {error ? <span className="dialog-field-error" id="math-dialog-error" role="alert">{error}</span> : null}
      </label>
      {equationOptions ? (
        <label className="property-toggle">
          <input
            type="checkbox"
            checked={numbered}
            onChange={(event) => setNumbered(event.target.checked)}
          />
          <span>Number this equation</span>
        </label>
      ) : null}
      {equationOptions && numbered ? (
        <label className="dialog-field">
          <span>Label</span>
          <input
            value={label}
            placeholder="eq:energy"
            aria-invalid={labelError ? true : undefined}
            aria-describedby={labelError ? "math-dialog-label-error" : undefined}
            onChange={(event) => setLabel(event.target.value)}
          />
          {labelError ? (
            <span className="dialog-field-error" id="math-dialog-label-error" role="alert">{labelError}</span>
          ) : null}
        </label>
      ) : null}
      <div className="math-preview">
        {html ? (
          <span className={invalid ? "math-preview-invalid" : ""} dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          <span className="math-preview-empty">Preview</span>
        )}
      </div>
    </Modal>
  );
}
