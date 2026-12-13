import { ArrowUpDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/react";
import {
  lineAndPageBreaksAt,
  setLineAndPageBreaks,
} from "../editor/lineAndPageBreaks";
import { paragraphSpacingAt, setParagraphSpacing } from "../editor/paragraphSpacing";

/**
 * Word's Paragraph dialog, for the blocks the cursor touches: Spacing plus the
 * Line and Page Breaks properties. A compact popover so the ribbon does not
 * overflow at 1280px.
 */
export default function ParagraphSpacingControl({
  editor,
  editorVersion,
}: {
  editor: Editor | null;
  editorVersion: number;
}) {
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState({ top: 0, left: 0 });
  const [before, setBefore] = useState(0);
  const [after, setAfter] = useState(0);
  const [keepWithNext, setKeepWithNext] = useState(false);
  const [widowOrphanControl, setWidowOrphanControl] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const beforeInput = useRef<HTMLInputElement>(null);

  // Reflect the caret's paragraph whenever the selection moves.
  useEffect(() => {
    if (!editor || !open) return;
    const current = paragraphSpacingAt(editor);
    setBefore(current.before);
    setAfter(current.after);
    const breaks = lineAndPageBreaksAt(editor);
    setKeepWithNext(breaks.keepWithNext);
    setWidowOrphanControl(breaks.widowOrphanControl);
  }, [editor, editorVersion, open]);

  // The popover is portalled to the end of <body>, so move focus into it
  // explicitly; otherwise Tab continues from the ribbon button.
  useEffect(() => {
    if (open) beforeInput.current?.focus();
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

  const clamp = (value: number) => Math.max(0, Math.min(96, value));

  return (
    <div className="spacing-control" ref={panel}>
      <button
        ref={button}
        type="button"
        className="ribbon-icon-button"
        aria-label="Paragraph"
        title="Paragraph"
        aria-expanded={open}
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          setAnchor({ top: rect.bottom + 6, left: Math.min(rect.left, window.innerWidth - 230) });
          setOpen((current) => !current);
        }}
        disabled={!editor}
      >
        <ArrowUpDown size={15} />
      </button>
      {open
        ? createPortal(
            <div
              className="spacing-panel"
              role="dialog"
              aria-label="Paragraph"
              ref={panel}
              style={{ position: "fixed", top: anchor.top, left: anchor.left }}
              onKeyDown={(event) => {
                if (event.key !== "Tab") return;
                const fields = Array.from(
                  event.currentTarget.querySelectorAll<HTMLElement>("input, button, select, textarea"),
                );
                const first = fields[0];
                const last = fields[fields.length - 1];
                if (!first || !last) return;
                const active = document.activeElement;
                // The panel is portalled to <body>, so the browser's tab order
                // would leave it for the status bar. Keep the ends anchored to
                // the trigger instead.
                if ((event.shiftKey && active === first) || (!event.shiftKey && active === last)) {
                  event.preventDefault();
                  setOpen(false);
                  button.current?.focus();
                }
              }}
            >
          <strong>This paragraph</strong>
          <label>
            <span>Before (pt)</span>
            <input
              ref={beforeInput}
              type="number"
              min={0}
              max={96}
              step={1}
              value={before}
              onChange={(event) => {
                const value = clamp(Number(event.target.value) || 0);
                setBefore(value);
                setParagraphSpacing(editor, { spaceBefore: value || null });
              }}
            />
          </label>
          <label>
            <span>After (pt)</span>
            <input
              type="number"
              min={0}
              max={96}
              step={1}
              value={after}
              onChange={(event) => {
                const value = clamp(Number(event.target.value) || 0);
                setAfter(value);
                setParagraphSpacing(editor, { spaceAfter: value || null });
              }}
            />
          </label>
          <strong>Line and Page Breaks</strong>
          <label className="spacing-check">
            <input
              type="checkbox"
              checked={keepWithNext}
              onChange={(event) => {
                setKeepWithNext(event.target.checked);
                setLineAndPageBreaks(editor, { keepWithNext: event.target.checked || null });
              }}
            />
            <span>Keep with next</span>
          </label>
          <label className="spacing-check">
            <input
              type="checkbox"
              checked={widowOrphanControl}
              onChange={(event) => {
                setWidowOrphanControl(event.target.checked);
                setLineAndPageBreaks(editor, {
                  widowOrphanControl: event.target.checked || null,
                });
              }}
            />
            <span>Widow/orphan control</span>
          </label>
              <p className="spacing-hint">
                Applies to every paragraph or heading you have selected. Adjacent spacing collapses, like Word.
              </p>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
