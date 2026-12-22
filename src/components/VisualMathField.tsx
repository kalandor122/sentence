import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import type { DetailedHTMLProps, HTMLAttributes, KeyboardEvent } from "react";
import type { MathfieldElement } from "mathlive";

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "math-field": DetailedHTMLProps<
        HTMLAttributes<MathfieldElement>,
        MathfieldElement
      >;
    }
  }
}

export interface VisualMathFieldHandle {
  insert(template: string): void;
  focus(): void;
}

interface VisualMathFieldProps {
  value: string;
  onChange: (latex: string) => void;
  display?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  autoFocus?: boolean;
  onSubmit?: () => void;
}

type MathliveModule = typeof import("mathlive");

let mathlivePromise: Promise<MathliveModule> | null = null;
let virtualKeyboardBlocked = false;

// MathLive's built-in keyboard duplicates the dialog's palette and its
// full-width overlay covers the modal. Cancel every show request, including
// the Alt+Shift+Space shortcut, before the keyboard element is created.
function blockVirtualKeyboard(): void {
  if (virtualKeyboardBlocked || typeof window === "undefined") return;
  const keyboard = window.mathVirtualKeyboard;
  if (!keyboard) return;
  virtualKeyboardBlocked = true;
  keyboard.addEventListener("before-virtual-keyboard-toggle", (event) => {
    const detail = (event as CustomEvent<{ visible?: boolean }>).detail;
    if (detail?.visible) event.preventDefault();
  });
  keyboard.hide();
}

// MathLive touches `window`/custom elements as soon as it is imported, so it
// can only be loaded from a client effect. The static fonts stylesheet ships
// the KaTeX faces with the bundle (Vite rewrites their URLs to local assets)
// and sets --ML__static-fonts, which tells MathLive's font loader to stand
// down. fontsDirectory is nulled as well so no relative/CDN font request is
// ever attempted.
function loadMathlive(): Promise<MathliveModule> {
  if (!mathlivePromise) {
    const loading = Promise.all([
      import("mathlive"),
      import("mathlive/fonts.css"),
    ]).then(([mathlive]) => {
      mathlive.MathfieldElement.fontsDirectory = null;
      blockVirtualKeyboard();
      return mathlive;
    });
    mathlivePromise = loading.catch((error: unknown) => {
      mathlivePromise = null;
      throw error;
    });
  }
  return mathlivePromise;
}

// MathLive parses its placeholder as LaTeX, but the prop is a plain hint.
const PLACEHOLDER_ESCAPES: Record<string, string> = {
  "\\": "\\textbackslash{}",
  "{": "\\{",
  "}": "\\}",
  "$": "\\$",
  "&": "\\&",
  "#": "\\#",
  "%": "\\%",
  "_": "\\_",
  "^": "\\textasciicircum{}",
  "~": "\\textasciitilde{}",
};

function placeholderToLatex(text: string): string {
  const escaped = text.replace(/[\\{}$&#^_%~]/g, (ch) => PLACEHOLDER_ESCAPES[ch]);
  return `\\text{${escaped}}`;
}

const VisualMathField = forwardRef<VisualMathFieldHandle, VisualMathFieldProps>(
  function VisualMathField(
    { value, onChange, display = false, placeholder, ariaLabel, autoFocus = false, onSubmit },
    ref,
  ) {
    const fieldRef = useRef<MathfieldElement | null>(null);
    const readyRef = useRef(false);
    const pendingFocusRef = useRef(false);
    const pendingInsertRef = useRef<string | null>(null);
    const valueRef = useRef(value);
    const onChangeRef = useRef(onChange);
    const onSubmitRef = useRef(onSubmit);
    valueRef.current = value;
    onChangeRef.current = onChange;
    onSubmitRef.current = onSubmit;

    useImperativeHandle(
      ref,
      () => ({
        insert(template: string) {
          const field = fieldRef.current;
          if (!field) return;
          if (!readyRef.current || typeof field.insert !== "function") {
            pendingInsertRef.current = template;
            pendingFocusRef.current = true;
            return;
          }
          field.insert(template, { selectionMode: "placeholder" });
          field.focus();
        },
        focus() {
          const field = fieldRef.current;
          if (!field) return;
          if (readyRef.current) {
            field.focus();
          } else {
            pendingFocusRef.current = true;
          }
        },
      }),
      [],
    );

    useEffect(() => {
      const field = fieldRef.current;
      if (!field) return;
      let cancelled = false;

      const handleInput = () => {
        if (!readyRef.current) return;
        const next = field.value ?? "";
        if (next !== valueRef.current) onChangeRef.current(next);
      };
      field.addEventListener("input", handleInput);

      void loadMathlive()
        .then(() => {
          if (cancelled) return;
          const mf = fieldRef.current;
          if (!mf) return;
          mf.mathVirtualKeyboardPolicy = "manual";
          mf.defaultMode = "math";
          mf.smartFence = true;
          mf.placeholder = placeholder ? placeholderToLatex(placeholder) : "";
          if (mf.value !== valueRef.current) mf.value = valueRef.current;
          readyRef.current = true;
          const pendingInsert = pendingInsertRef.current;
          pendingInsertRef.current = null;
          if (pendingInsert !== null) {
            pendingFocusRef.current = false;
            mf.insert(pendingInsert, { selectionMode: "placeholder" });
            mf.focus();
          } else if (autoFocus || pendingFocusRef.current) {
            pendingFocusRef.current = false;
            mf.focus();
          }
        })
        .catch(() => {
          // Leave the unupgraded element inert if MathLive fails to load.
        });

      return () => {
        cancelled = true;
        readyRef.current = false;
        field.removeEventListener("input", handleInput);
      };
      // Configure the element once on mount; later props are synced below.
    }, []);

    useEffect(() => {
      if (!readyRef.current) return;
      const field = fieldRef.current;
      if (field && field.value !== value) field.value = value;
    }, [value]);

    useEffect(() => {
      if (!readyRef.current) return;
      const field = fieldRef.current;
      if (field) field.placeholder = placeholder ? placeholderToLatex(placeholder) : "";
    }, [placeholder]);

    const handleKeyDownCapture = (event: KeyboardEvent<HTMLDivElement>) => {
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        const submit = onSubmitRef.current;
        if (!submit) return;
        event.preventDefault();
        event.stopPropagation();
        submit();
      }
    };

    return (
      <div
        className={`visual-math-field${display ? " visual-math-field-display" : ""}`}
        onKeyDownCapture={handleKeyDownCapture}
      >
        <math-field
          ref={fieldRef}
          className="visual-math-field-field"
          aria-label={ariaLabel}
        />
      </div>
    );
  },
);

export default VisualMathField;
