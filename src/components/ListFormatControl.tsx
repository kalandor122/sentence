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
import type { ListLabelAlign } from "../lib/types";

const MAX_LAYOUT_CM = 10;

function parseLengthInput(raw: string): number | null {
  if (raw.trim() === "") return null;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) return null;
  return Number(Math.min(MAX_LAYOUT_CM, value).toFixed(4));
}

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
  const [start, setStart] = useState(() => listStyleAt(editor)?.start ?? 1);
  const panel = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const firstChoice = useRef<HTMLButtonElement>(null);

  // Reflect the list around the caret whenever the selection moves.
  useEffect(() => {
    const next = listStyleAt(editor);
    setCurrent(next);
    setStart(next?.start ?? 1);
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

  const updateLayout = (patch: {
    leftMargin?: number | null;
    labelSep?: number | null;
    labelWidth?: number | null;
    labelAlign?: ListLabelAlign | null;
  }) => {
    if (!current) return;
    setCurrent({ ...current, ...patch });
    setListStyle(editor, patch);
  };

  const resetLayout = () => {
    updateLayout({ leftMargin: null, labelSep: null, labelWidth: null, labelAlign: null });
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
          setAnchor({
            top: rect.bottom + 6,
            left: Math.max(6, Math.min(rect.left, window.innerWidth - 226)),
          });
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
                const fields = Array.from(
                  event.currentTarget.querySelectorAll<HTMLElement>(
                    "input, button, select, textarea",
                  ),
                ).filter((element) => !element.hasAttribute("disabled"));
                const first = fields[0];
                const last = fields[fields.length - 1];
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
              {current.type === "orderedList" ? (
                <label>
                  <span>Start at</span>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={start}
                    disabled={!editor || current.attrs.resume === true}
                    aria-label="Start at"
                    title={
                      current.attrs.resume === true
                        ? "This list continues the previous numbering."
                        : "The number the first item prints."
                    }
                    onChange={(event) => {
                      if (event.target.value === "") return;
                      const value = Number(event.target.value);
                      if (!Number.isFinite(value)) return;
                      const next = Math.max(0, Math.round(value));
                      setStart(next);
                      setListStyle(editor, { start: next });
                    }}
                  />
                </label>
              ) : null}
              <div
                className="list-format-layout"
                role="group"
                aria-label="Indent and label"
              >
                <strong>Indent and label</strong>
                <label>
                  <span>Left margin (cm)</span>
                  <input
                    type="number"
                    min={0}
                    max={MAX_LAYOUT_CM}
                    step={0.1}
                    placeholder="Default"
                    aria-label="Left margin (cm)"
                    value={current.leftMargin ?? ""}
                    onChange={(event) =>
                      updateLayout({ leftMargin: parseLengthInput(event.target.value) })
                    }
                  />
                </label>
                <label>
                  <span>Label gap (cm)</span>
                  <input
                    type="number"
                    min={0}
                    max={MAX_LAYOUT_CM}
                    step={0.1}
                    placeholder="Default"
                    aria-label="Label gap (cm)"
                    value={current.labelSep ?? ""}
                    onChange={(event) =>
                      updateLayout({ labelSep: parseLengthInput(event.target.value) })
                    }
                  />
                </label>
                <label>
                  <span>Label width (cm)</span>
                  <input
                    type="number"
                    min={0}
                    max={MAX_LAYOUT_CM}
                    step={0.1}
                    placeholder="Default"
                    aria-label="Label width (cm)"
                    value={current.labelWidth ?? ""}
                    onChange={(event) =>
                      updateLayout({ labelWidth: parseLengthInput(event.target.value) })
                    }
                  />
                </label>
                <div className="list-format-align">
                  <span>Label alignment</span>
                  <div
                    className="list-format-choices"
                    role="group"
                    aria-label="Label alignment"
                  >
                    <button
                      type="button"
                      className="list-format-choice"
                      aria-label="Align labels left"
                      title="Align labels left"
                      aria-pressed={current.labelAlign === "left"}
                      onClick={() => updateLayout({ labelAlign: "left" })}
                    >
                      Left
                    </button>
                    <button
                      type="button"
                      className="list-format-choice"
                      aria-label="Align labels right"
                      title="Align labels right"
                      aria-pressed={current.labelAlign !== "left"}
                      onClick={() => updateLayout({ labelAlign: null })}
                    >
                      Right
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  className="secondary-button small full-width"
                  onClick={resetLayout}
                >
                  Use defaults
                </button>
              </div>
              <p className="spacing-hint">
                {current.type === "bulletList"
                  ? "Changes the bullet of this list. A sublist keeps its own format and layout."
                  : "Changes the numbering of this list. The 1.1 format numbers sublists with their parent. A sublist keeps its own layout."}
              </p>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
