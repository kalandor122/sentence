import { useEffect, useMemo, useRef, useState } from "react";
import Modal from "./Modal";
import MathPalette from "./MathPalette";
import VisualMathField, { type VisualMathFieldHandle } from "./VisualMathField";
import { latexHasBlankLine, latexHasError, latexHasUnclosedComment, renderLatex } from "../editor/KatexMath";
import { isLatexReferenceTarget } from "../lib/latex";
import { insertAtSelection } from "./mathInputHelpers";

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

type MathInputMode = "visual" | "latex";

const LATEX_PLACEHOLDER = "\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}";
const VISUAL_PLACEHOLDER = "Type or tap a template";
const VISUAL_GUARD_NOTICE =
  "That LaTeX can't be shown visually yet; staying in LaTeX mode.";

function initialMode(environment: string): MathInputMode {
  return environment !== "" ? "latex" : "visual";
}

// MathLive serializes its editor-only `\placeholder{}` boxes back into the
// field value; keep them out of validation, submission and LaTeX source.
function stripPlaceholders(latex: string): string {
  return latex.replace(/\\placeholder\s*\{\}/g, "");
}

// Commands that only build a template box. Once their placeholder boxes are
// stripped, `\frac{\placeholder{}}{\placeholder{}}` becomes `\frac{}{}`,
// which is still non-empty text but has nothing for the user to submit.
const TEMPLATE_COMMANDS = new Set([
  "frac",
  "sqrt",
  "left",
  "right",
  "sin",
  "cos",
  "tan",
  "ln",
  "log",
  "exp",
  "sum",
  "prod",
  "int",
  "lim",
  "placeholder",
  "quad",
  "qquad",
]);

export function hasVisualMathContent(latex: string): boolean {
  const remainder = stripPlaceholders(latex)
    // The fixed cube-root index belongs to the template, not the user.
    .replace(/\\sqrt\s*\[\s*3\s*\]/g, "\\sqrt")
    .replace(/\\([a-zA-Z]+)/g, (command, name: string) =>
      TEMPLATE_COMMANDS.has(name) ? "" : command,
    )
    .replace(/\\[,;:! ]/g, "")
    .replace(/[{}^_+\-*/=<>()[\]|.,;:!?'"\s]/g, "");
  return remainder.length > 0;
}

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
  const [mode, setMode] = useState<MathInputMode>(() => initialMode(environment));
  const [numbered, setNumbered] = useState(initialNumbered);
  const [label, setLabel] = useState(initialLabel);
  const [notice, setNotice] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const fieldRef = useRef<VisualMathFieldHandle | null>(null);

  useEffect(() => {
    if (open) {
      setLatex(initialLatex);
      setMode(initialMode(environment));
      setNumbered(initialNumbered);
      setLabel(initialLabel);
      setNotice(null);
    }
  }, [environment, initialLabel, initialLatex, initialNumbered, open]);

  const visual = mode === "visual";
  const sourceLatex = useMemo(
    () => (visual ? stripPlaceholders(latex) : latex),
    [latex, visual],
  );
  const hasContent = useMemo(
    () => (visual ? hasVisualMathContent(latex) : latex.trim().length > 0),
    [latex, visual],
  );

  // Only an equation environment has a number to show; align/gather blocks
  // carry their own starred or unstarred environment instead.
  const equationOptions = display && environment === "";
  const html = useMemo(
    () => (visual ? "" : renderLatex(latex, display, environment)),
    [display, environment, latex, visual],
  );
  const invalid = useMemo(
    () => sourceLatex.trim().length > 0 && latexHasError(sourceLatex, display, environment),
    [display, environment, sourceLatex],
  );
  const editing = initialLatex.trim().length > 0;
  const blankLine = useMemo(
    () => latexHasBlankLine(sourceLatex, environment),
    [environment, sourceLatex],
  );
  const unclosedComment = useMemo(
    () => !display && latexHasUnclosedComment(sourceLatex),
    [display, sourceLatex],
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

  const restoreCaret = (caret: number) => {
    requestAnimationFrame(() => {
      const input = inputRef.current;
      if (!input) return;
      input.focus();
      input.setSelectionRange(caret, caret);
    });
  };

  const insertSnippet = (snippet: string, caretFromEnd = 0) => {
    if (visual) {
      fieldRef.current?.insert(snippet);
      return;
    }
    const input = inputRef.current;
    const start = input?.selectionStart ?? latex.length;
    const end = input?.selectionEnd ?? latex.length;
    const next = insertAtSelection(latex, start, end, snippet, caretFromEnd);
    setLatex(next.text);
    setNotice(null);
    restoreCaret(next.caret);
  };

  const switchMode = (nextMode: MathInputMode) => {
    if (nextMode === mode || (nextMode === "visual" && environment !== "")) return;
    if (nextMode === "latex") {
      const nextLatex = stripPlaceholders(latex);
      setMode("latex");
      setLatex(nextLatex);
      setNotice(null);
      restoreCaret(nextLatex.length);
      return;
    }
    if (latexHasError(latex, display, environment)) {
      setNotice(VISUAL_GUARD_NOTICE);
      return;
    }
    setMode("visual");
    setNotice(null);
  };

  const submit = () => {
    if (!hasContent || invalid || labelError) return;
    onSubmit(sourceLatex.trim(), {
      numbered: equationOptions ? numbered : false,
      label: equationOptions && numbered ? label.trim() : "",
    });
    onClose();
  };

  const submitRef = useRef(submit);
  submitRef.current = submit;

  // Catch Ctrl/Cmd+Enter in the capture phase so it also submits while the
  // caret is inside MathLive's shadow DOM, and from any other dialog control.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        submitRef.current();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open]);

  const fieldLabel = visual ? "Visual math" : "LaTeX source";
  const placeholder = visual ? VISUAL_PLACEHOLDER : LATEX_PLACEHOLDER;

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
      description="Type math and see the result. Click an equation in the document to edit it later."
      onClose={onClose}
      footer={
        <>
          <button className="secondary-button" type="button" onClick={onClose}>Cancel</button>
          <button className="primary-button" type="button" disabled={!hasContent || invalid || Boolean(labelError)} onClick={submit}>
            {editing ? "Update" : "Insert"}
          </button>
        </>
      }
    >
      <div className="math-mode-switch" role="group" aria-label="Math input mode">
        <button
          type="button"
          aria-pressed={visual}
          disabled={environment !== ""}
          title={environment !== "" ? "Environment blocks use LaTeX source" : undefined}
          onClick={() => switchMode("visual")}
        >
          Visual
        </button>
        <button
          type="button"
          aria-pressed={!visual}
          onClick={() => switchMode("latex")}
        >
          LaTeX
        </button>
      </div>
      <div className="math-visual" aria-invalid={visual && invalid ? true : undefined}>
        <div className="dialog-field">
          <span>{fieldLabel}</span>
          {visual ? (
            <VisualMathField
              ref={fieldRef}
              value={latex}
              onChange={(next) => {
                setLatex(next);
                setNotice(null);
              }}
              display={display}
              placeholder={placeholder}
              ariaLabel={fieldLabel}
              autoFocus
              onSubmit={submit}
            />
          ) : (
            <textarea
              ref={inputRef}
              autoFocus
              rows={3}
              value={latex}
              aria-label={fieldLabel}
              placeholder={placeholder}
              aria-invalid={invalid}
              aria-describedby={error ? "math-dialog-error" : undefined}
              onChange={(event) => {
                setLatex(event.target.value);
                setNotice(null);
              }}
            />
          )}
          {error ? <span className="dialog-field-error" id="math-dialog-error" role="alert">{error}</span> : null}
          {notice ? <p className="math-notice" role="status">{notice}</p> : null}
        </div>
        <MathPalette mode={mode} onInsert={insertSnippet} />
        {visual ? (
          <details className="math-visual-help">
            <summary>How to type math</summary>
            <p>
              Click a box or use the arrow keys / Tab to move between boxes. The buttons below insert
              templates and are the keypad; you can also type / for a fraction, ^ for a power, _ for an
              index, sqrt for √, pi for π.
            </p>
          </details>
        ) : null}
      </div>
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
      {!visual ? (
        <div className="math-preview">
          {html ? (
            <span className={invalid ? "math-preview-invalid" : ""} dangerouslySetInnerHTML={{ __html: html }} />
          ) : (
            <span className="math-preview-empty">Preview</span>
          )}
        </div>
      ) : null}
    </Modal>
  );
}
