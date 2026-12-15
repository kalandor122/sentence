import { Omega } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/react";
import { TEXT_SYMBOLS } from "../lib/latex";
import { SPECIAL_TEXT_CHARACTERS } from "../lib/specialCharacters";

/**
 * Word's Insert ▸ Symbol palette: a compact popover of the Unicode symbols the
 * exporter knows how to spell as LaTeX text commands. Choosing one inserts the
 * character into the document; the exporter writes the command and the parser
 * reads it back, so the symbol survives a source round trip.
 */
export default function SymbolPalette({
  editor,
  disabled = false,
}: {
  editor: Editor | null;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState({ top: 0, left: 0 });
  const panel = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const firstChoice = useRef<HTMLButtonElement>(null);

  // The popover is portalled to the end of <body>, so move focus into it
  // explicitly; otherwise Tab continues from the ribbon button.
  useEffect(() => {
    if (open) firstChoice.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (panel.current?.contains(target) || button.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      button.current?.focus();
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const close = (returnFocus = true) => {
    setOpen(false);
    if (returnFocus) button.current?.focus();
  };

  return (
    <div className="symbol-palette">
      <button
        ref={button}
        type="button"
        className="ribbon-command wide"
        aria-label="Symbols palette"
        title="Symbols palette"
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled || !editor}
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          setAnchor({
            top: rect.bottom + 6,
            left: Math.max(6, Math.min(rect.left, window.innerWidth - 226)),
          });
          setOpen((value) => !value);
        }}
      >
        <Omega size={18} />
        <span>Symbols</span>
      </button>
      {open
        ? createPortal(
            <div
              className="spacing-panel symbol-panel"
              role="dialog"
              aria-label="Symbol palette"
              ref={panel}
              style={{ position: "fixed", top: anchor.top, left: anchor.left }}
              onKeyDown={(event) => {
                if (event.key !== "Tab") return;
                const choices = Array.from(
                  event.currentTarget.querySelectorAll<HTMLElement>("button"),
                );
                const first = choices[0];
                const last = choices[choices.length - 1];
                if (!first || !last) return;
                // The panel is portalled to <body>, so the browser's tab order
                // would leave it for the status bar. Keep the ends anchored to
                // the trigger instead.
                if (
                  (event.shiftKey && document.activeElement === first) ||
                  (!event.shiftKey && document.activeElement === last)
                ) {
                  event.preventDefault();
                  close();
                }
              }}
            >
              <strong>Symbols</strong>
              <div className="symbol-choices" role="group" aria-label="Symbols">
                {TEXT_SYMBOLS.map((entry, index) => (
                  <button
                    key={entry.symbol}
                    ref={index === 0 ? firstChoice : undefined}
                    type="button"
                    className="symbol-choice"
                    aria-label={`Insert ${entry.name.toLowerCase()}`}
                    title={`${entry.name} (${entry.command})`}
                    onClick={() => {
                      editor?.chain().focus().insertContent(entry.symbol).run();
                      close(false);
                    }}
                  >
                    {entry.symbol}
                  </button>
                ))}
              </div>
              <strong>Special characters</strong>
              <div
                className="special-character-choices"
                role="group"
                aria-label="Special characters"
              >
                {SPECIAL_TEXT_CHARACTERS.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className="special-character-choice"
                    aria-label={item.label}
                    title={`${item.label} (LaTeX: ${item.latex})`}
                    onClick={() => {
                      editor?.chain().focus().insertContent(item.char).run();
                      close(false);
                    }}
                  >
                    <span>{item.label}</span>
                    <span className="special-character-latex">{item.latex}</span>
                  </button>
                ))}
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
