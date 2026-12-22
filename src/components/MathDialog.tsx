import { useEffect, useMemo, useRef, useState } from "react";
import Modal from "./Modal";
import MathPalette from "./MathPalette";
import { latexHasBlankLine, latexHasError, latexHasUnclosedComment, renderLatex } from "../editor/KatexMath";
import { isLatexReferenceTarget } from "../lib/latex";
import {
  desmosSuggestions,
  desmosToLatex,
  isLosslessDesmos,
  latexToDesmos,
  type DesmosCommand,
  type MathInputMode,
} from "../lib/desmosMath";
import {
  autoPairEdit,
  insertAtSelection,
  replaceSuggestion,
  suggestionWordAtCaret,
} from "./mathInputHelpers";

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

const LATEX_PLACEHOLDER = "\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}";
const DESMOS_PLACEHOLDER = "sqrt(x^2 + 1) / 2 <= pi";
const DESMOS_GUARD_NOTICE =
  "That LaTeX can't be represented in Desmos-style input yet; staying in LaTeX mode.";
const DESMOS_SHORTCUTS = [
  "sqrt(",
  "cbrt(",
  "nthroot(n, x)",
  "x^2",
  "x_1 or x1",
  "a/b",
  "frac(a, b)",
  "abs(x) or |x|",
  "pi",
  "theta",
  "<=",
  ">=",
  "->",
  "!=",
  "sin(",
  "ln(",
  "log_2(x)",
  "sum_(n=1)^10",
  "int_0^1",
  "lim_(x->0)",
];

function initialMode(initialLatex: string, environment: string): MathInputMode {
  if (environment !== "") return "latex";
  if (initialLatex.trim() === "") return "desmos";
  return isLosslessDesmos(initialLatex) ? "desmos" : "latex";
}

interface SuggestionState {
  word: string;
  start: number;
  caret: number;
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
  const [mode, setMode] = useState<MathInputMode>(() => initialMode(initialLatex, environment));
  const [numbered, setNumbered] = useState(initialNumbered);
  const [label, setLabel] = useState(initialLabel);
  const [modeNotice, setModeNotice] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<SuggestionState | null>(null);
  const [dismissedWord, setDismissedWord] = useState<string | null>(null);
  const [activeSuggestion, setActiveSuggestion] = useState(0);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (open) {
      setLatex(initialLatex);
      setMode(initialMode(initialLatex, environment));
      setNumbered(initialNumbered);
      setLabel(initialLabel);
      setModeNotice(null);
      setSuggestion(null);
      setDismissedWord(null);
      setActiveSuggestion(0);
    }
  }, [environment, initialLabel, initialLatex, initialNumbered, open]);

  const conversion = useMemo(
    () => (mode === "desmos" ? desmosToLatex(latex) : null),
    [latex, mode],
  );
  const renderedLatex = conversion ? conversion.latex : latex;
  const notices = conversion?.notices ?? [];

  // Only an equation environment has a number to show; align/gather blocks
  // carry their own starred or unstarred environment instead.
  const equationOptions = display && environment === "";
  const html = useMemo(
    () => renderLatex(renderedLatex, display, environment),
    [display, environment, renderedLatex],
  );
  const invalid = useMemo(
    () => renderedLatex.trim().length > 0 && latexHasError(renderedLatex, display, environment),
    [display, environment, renderedLatex],
  );
  const editing = initialLatex.trim().length > 0;
  const blankLine = useMemo(
    () => latexHasBlankLine(renderedLatex, environment),
    [environment, renderedLatex],
  );
  const unclosedComment = useMemo(
    () => !display && latexHasUnclosedComment(renderedLatex),
    [display, renderedLatex],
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

  const suggestions = useMemo(
    () => (mode === "desmos" && suggestion ? desmosSuggestions(suggestion.word) : []),
    [mode, suggestion],
  );
  const suggestionsOpen = mode === "desmos" && suggestion !== null && suggestions.length > 0;
  const activeIndex = suggestionsOpen ? Math.min(activeSuggestion, suggestions.length - 1) : 0;

  const restoreCaret = (caret: number) => {
    requestAnimationFrame(() => {
      const input = inputRef.current;
      if (!input) return;
      input.focus();
      input.setSelectionRange(caret, caret);
    });
  };

  const refreshSuggestions = (value: string, caret: number) => {
    if (mode !== "desmos") {
      setSuggestion(null);
      return;
    }
    const { word, start } = suggestionWordAtCaret(value, caret);
    if (word === "") {
      setSuggestion(null);
      setDismissedWord(null);
      return;
    }
    if (dismissedWord === word) {
      setSuggestion(null);
      return;
    }
    if (dismissedWord !== null) setDismissedWord(null);
    if (desmosSuggestions(word).length === 0) {
      setSuggestion(null);
      return;
    }
    setSuggestion({ word, start, caret });
    setActiveSuggestion(0);
  };

  const acceptSuggestion = (command: DesmosCommand) => {
    if (!suggestion) return;
    const next = replaceSuggestion(latex, suggestion.start, suggestion.caret, command.insert);
    setLatex(next.text);
    setModeNotice(null);
    setSuggestion(null);
    setDismissedWord(null);
    setActiveSuggestion(0);
    restoreCaret(next.caret);
  };

  const insertSnippet = (snippet: string, caretFromEnd = 0) => {
    const input = inputRef.current;
    const start = input?.selectionStart ?? latex.length;
    const end = input?.selectionEnd ?? latex.length;
    const next = insertAtSelection(latex, start, end, snippet, caretFromEnd);
    setLatex(next.text);
    setModeNotice(null);
    setSuggestion(null);
    setDismissedWord(null);
    setActiveSuggestion(0);
    restoreCaret(next.caret);
  };

  const switchMode = (nextMode: MathInputMode) => {
    if (nextMode === mode || environment !== "") return;
    setSuggestion(null);
    setDismissedWord(null);
    setActiveSuggestion(0);
    if (nextMode === "latex") {
      const converted = desmosToLatex(latex).latex;
      setMode("latex");
      setLatex(converted);
      setModeNotice(null);
      restoreCaret(converted.length);
      return;
    }
    const converted = latexToDesmos(latex);
    if (converted === null) {
      setModeNotice(DESMOS_GUARD_NOTICE);
      return;
    }
    setMode("desmos");
    setLatex(converted);
    setModeNotice(null);
    restoreCaret(converted.length);
  };

  const submit = () => {
    if (!renderedLatex.trim() || invalid || labelError) return;
    onSubmit(renderedLatex.trim(), {
      numbered: equationOptions ? numbered : false,
      label: equationOptions && numbered ? label.trim() : "",
    });
    onClose();
  };

  const fieldLabel = mode === "desmos" ? "Desmos-style math" : "LaTeX source";
  const placeholder = mode === "desmos" ? DESMOS_PLACEHOLDER : LATEX_PLACEHOLDER;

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
          <button className="primary-button" type="button" disabled={!renderedLatex.trim() || invalid || Boolean(labelError)} onClick={submit}>
            {editing ? "Update" : "Insert"}
          </button>
        </>
      }
    >
      <div className="math-mode-switch" role="group" aria-label="Math input mode">
        <button
          type="button"
          aria-pressed={mode === "desmos"}
          disabled={environment !== ""}
          title={environment !== "" ? "Environment blocks use LaTeX source" : undefined}
          onClick={() => switchMode("desmos")}
        >
          Desmos
        </button>
        <button
          type="button"
          aria-pressed={mode === "latex"}
          onClick={() => switchMode("latex")}
        >
          LaTeX
        </button>
      </div>
      <MathPalette mode={mode} onInsert={insertSnippet} />
      {mode === "desmos" ? (
        <details className="math-typing-help">
          <summary>Desmos-style shortcuts</summary>
          <div className="math-typing-grid">
            {DESMOS_SHORTCUTS.map((shortcut) => (
              <code key={shortcut}>{shortcut}</code>
            ))}
          </div>
          <p>
            Raw LaTeX (<code>{"\\frac{1}{2}"}</code>) also works in Desmos mode.
          </p>
        </details>
      ) : null}
      <div className="dialog-field">
        <span>{fieldLabel}</span>
        <div className="math-input-wrap">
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
              const nextText = event.target.value;
              const caret = event.target.selectionStart ?? nextText.length;
              setLatex(nextText);
              setModeNotice(null);
              refreshSuggestions(nextText, caret);
            }}
            onKeyDown={(event) => {
              if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                submit();
                return;
              }
              if (suggestionsOpen) {
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  setActiveSuggestion((index) => (index + 1) % suggestions.length);
                  return;
                }
                if (event.key === "ArrowUp") {
                  event.preventDefault();
                  setActiveSuggestion(
                    (index) => (index - 1 + suggestions.length) % suggestions.length,
                  );
                  return;
                }
                if (event.key === "Home") {
                  event.preventDefault();
                  setActiveSuggestion(0);
                  return;
                }
                if (event.key === "End") {
                  event.preventDefault();
                  setActiveSuggestion(suggestions.length - 1);
                  return;
                }
                if (event.key === "Enter" || event.key === "Tab") {
                  event.preventDefault();
                  event.stopPropagation();
                  const command = suggestions[activeIndex];
                  if (command) acceptSuggestion(command);
                  return;
                }
                if (event.key === "Escape") {
                  event.preventDefault();
                  event.stopPropagation();
                  if (suggestion) setDismissedWord(suggestion.word);
                  setSuggestion(null);
                  return;
                }
              }
              if (
                mode === "desmos" &&
                !event.ctrlKey &&
                !event.metaKey &&
                !event.altKey &&
                !event.nativeEvent.isComposing
              ) {
                const input = event.currentTarget;
                const edit = autoPairEdit(
                  latex,
                  input.selectionStart ?? latex.length,
                  input.selectionEnd ?? latex.length,
                  event.key,
                );
                if (edit) {
                  event.preventDefault();
                  setLatex(edit.text);
                  setModeNotice(null);
                  refreshSuggestions(edit.text, edit.caret);
                  restoreCaret(edit.caret);
                }
              }
            }}
            onBlur={() => setSuggestion(null)}
          />
          {suggestionsOpen ? (
            <div className="math-suggestions" role="listbox" aria-label="Math commands">
              {suggestions.map((command, index) => (
                <div
                  key={command.name}
                  role="option"
                  aria-selected={index === activeIndex}
                  className={`math-suggestion${index === activeIndex ? " active" : ""}`}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActiveSuggestion(index)}
                  onClick={() => acceptSuggestion(command)}
                >
                  <span className="math-suggestion-name">{command.name}</span>
                  <span className="math-suggestion-detail">{command.detail}</span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
        {error ? <span className="dialog-field-error" id="math-dialog-error" role="alert">{error}</span> : null}
        {mode === "desmos" && notices.length > 0 && !error ? (
          <p className="math-notice" role="status">{notices.join(" ")}</p>
        ) : null}
        {modeNotice ? <p className="math-notice" role="status">{modeNotice}</p> : null}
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
