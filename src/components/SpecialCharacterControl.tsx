import type { Editor } from "@tiptap/react";
import { Type } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { SPECIAL_TEXT_CHARACTERS } from "../lib/specialCharacters";

/**
 * Word's Insert ▸ Symbol ▸ Special Characters, as a compact ribbon popover.
 * Each choice inserts the Unicode character at the caret; the export stores
 * it as the documented LaTeX sequence.
 */
export default function SpecialCharacterControl({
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

  const insert = (character: string) => {
    if (!editor) return;
    editor.chain().focus().insertContent(character).run();
    setOpen(false);
  };

  return (
    <div className="special-character-control">
      <button
        ref={button}
        type="button"
        className="icon-button compact"
        aria-label="Special characters"
        title="Special characters"
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={!editor || disabled}
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          setAnchor({
            top: rect.bottom + 6,
            left: Math.max(6, Math.min(rect.left, window.innerWidth - 226)),
          });
          setOpen((value) => !value);
        }}
      >
        <Type size={15} />
      </button>
      {open
        ? createPortal(
            <div
              className="spacing-panel special-character-panel"
              role="dialog"
              aria-label="Insert special character"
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
                // would leave it for the page chrome. Keep the ends anchored to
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
              <strong>Special characters</strong>
              <div
                className="special-character-choices"
                role="group"
                aria-label="Special characters"
              >
                {SPECIAL_TEXT_CHARACTERS.map((item, index) => (
                  <button
                    key={item.key}
                    ref={index === 0 ? firstChoice : undefined}
                    type="button"
                    className="special-character-choice"
                    aria-label={item.label}
                    title={`${item.label} (LaTeX: ${item.latex})`}
                    onClick={() => insert(item.char)}
                  >
                    <span>{item.label}</span>
                    <span className="special-character-latex">{item.latex}</span>
                  </button>
                ))}
              </div>
              <p className="spacing-hint">
                Inserts the character at the caret. The LaTeX export uses each sequence.
              </p>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
