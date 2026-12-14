import { ListFilter } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/react";
import {
  BULLET_CHOICES,
  NUMBER_CHOICES,
  listStyleAt,
  setListStyle,
} from "../editor/listStyle";

/**
 * Word's Define New Number Format for the list under the cursor: pick the
 * bullet glyph or the number style, and the page and the LaTeX export both
 * change with it. A compact popover so the ribbon does not overflow at 1280px.
 */
export default function ListFormatControl({
  editor,
  editorVersion,
}: {
  editor: Editor | null;
  editorVersion: number;
}) {
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState({ top: 0, left: 0 });
  const [current, setCurrent] = useState(() => listStyleAt(editor));
  const panel = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const firstChoice = useRef<HTMLButtonElement>(null);

  // Reflect the list around the caret whenever the selection moves.
  useEffect(() => {
    setCurrent(listStyleAt(editor));
  }, [editor, editorVersion, open]);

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

  const close = () => {
    setOpen(false);
    button.current?.focus();
  };

  return (
    <div className="list-format-control">
      <button
        ref={button}
        type="button"
        className="ribbon-icon-button"
        aria-label="List format"
        title="List format"
        aria-expanded={open}
        disabled={!editor || !current}
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          setAnchor({ top: rect.bottom + 6, left: Math.min(rect.left, window.innerWidth - 230) });
          setOpen((value) => !value);
        }}
      >
        <ListFilter size={15} />
      </button>
      {open && current
        ? createPortal(
            <div
              className="spacing-panel list-format-panel"
              role="dialog"
              aria-label="List format"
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
              <strong>{current.type === "bulletList" ? "Bullet glyph" : "Number format"}</strong>
              <div
                className="list-format-choices"
                role="group"
                aria-label={
                  current.type === "bulletList" ? "Bullet glyph" : "Number format"
                }
              >
                {current.type === "bulletList"
                  ? BULLET_CHOICES.map(({ style, glyph, label }) => (
                      <button
                        key={style}
                        ref={style === "disc" ? firstChoice : undefined}
                        type="button"
                        className="list-format-choice"
                        aria-label={label}
                        title={label}
                        aria-pressed={current.bullet === style}
                        onClick={() => {
                          setListStyle(editor, { bullet: style });
                          close();
                        }}
                      >
                        {glyph}
                      </button>
                    ))
                  : NUMBER_CHOICES.map(({ format, sample, label }) => (
                      <button
                        key={format}
                        ref={format === "arabic" ? firstChoice : undefined}
                        type="button"
                        className="list-format-choice"
                        aria-label={label}
                        title={label}
                        aria-pressed={current.numberFormat === format}
                        onClick={() => {
                          setListStyle(editor, { numberFormat: format });
                          close();
                        }}
                      >
                        {sample}
                      </button>
                    ))}
              </div>
              <p className="spacing-hint">
                {current.type === "bulletList"
                  ? "Changes the bullet of this list."
                  : "Changes the numbering of this list."}{" "}
                A sublist keeps its own format.
              </p>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
