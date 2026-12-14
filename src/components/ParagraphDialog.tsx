import type { Editor } from "@tiptap/react";
import { useEffect, useRef, useState } from "react";
import {
  paragraphIndentAt,
  paragraphSpacingAt,
  setParagraphSpacing,
  type ParagraphSpacingPatch,
} from "../editor/paragraphSpacing";
import Modal from "./Modal";

type ParagraphAlignment = "left" | "center" | "right" | "justify";
type SpecialChoice = "none" | "firstLine" | "hanging";
type LineSpacingChoice = "single" | "1.15" | "1.5" | "double" | "multiple";

function alignmentAt(editor: Editor | null): ParagraphAlignment {
  if (!editor) return "left";
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth >= 0; depth -= 1) {
    const node = $from.node(depth);
    if (node.type.name !== "paragraph" && node.type.name !== "heading") continue;
    const value = node.attrs.textAlign;
    if (value === "center" || value === "right" || value === "justify") return value;
    return "left";
  }
  for (const align of ["center", "right", "justify"] as const) {
    if (editor.isActive({ textAlign: align })) return align;
  }
  // A paragraph with no textAlign attribute prints left, like Word's dialog.
  return "left";
}

function lineSpacingChoice(value: number | null): { choice: LineSpacingChoice; at: number } {
  if (value === null || value === 1) return { choice: "single", at: 1 };
  if (Math.abs(value - 1.15) < 1e-6) return { choice: "1.15", at: value };
  if (Math.abs(value - 1.5) < 1e-6) return { choice: "1.5", at: value };
  if (Math.abs(value - 2) < 1e-6) return { choice: "double", at: value };
  return { choice: "multiple", at: value };
}

function lineSpacingValue(choice: LineSpacingChoice, at: number): number | null {
  if (choice === "single") return null;
  if (choice === "1.15") return 1.15;
  if (choice === "1.5") return 1.5;
  if (choice === "double") return 2;
  return Math.max(0, at);
}

interface ParagraphDialogProps {
  open: boolean;
  editor: Editor | null;
  onClose: () => void;
}

/**
 * Word's Paragraph dialog ("Indents and Spacing"), opened from the Paragraph
 * group's corner launcher. It edits the same per-paragraph attributes as the
 * inline controls, and nothing reaches the document until OK, so Cancel leaves
 * the .tex untouched.
 */
export default function ParagraphDialog({ open, editor, onClose }: ParagraphDialogProps) {
  const [before, setBefore] = useState(0);
  const [after, setAfter] = useState(0);
  const [left, setLeft] = useState(0);
  const [right, setRight] = useState(0);
  const [special, setSpecial] = useState<SpecialChoice>("none");
  const [by, setBy] = useState(0);
  const [lineChoice, setLineChoice] = useState<LineSpacingChoice>("single");
  const [lineAt, setLineAt] = useState(1);
  const [align, setAlign] = useState<ParagraphAlignment>("left");
  // The values the dialog opened with: OK only writes what the user changed.
  const initial = useRef({
    before: 0,
    after: 0,
    left: 0,
    right: 0,
    special: "none" as SpecialChoice,
    by: 0,
    lineChoice: "single" as LineSpacingChoice,
    lineAt: 1,
    lineSpacing: null as number | null,
    align: "left" as ParagraphAlignment,
  });

  useEffect(() => {
    if (!open) return;
    const spacing = paragraphSpacingAt(editor);
    const indent = paragraphIndentAt(editor);
    const alignment = alignmentAt(editor);
    const line = lineSpacingChoice(indent.lineSpacing);
    const specialChoice: SpecialChoice = indent.special ?? "none";
    initial.current = {
      ...spacing,
      left: indent.left,
      right: indent.right,
      special: specialChoice,
      by: indent.by,
      lineChoice: line.choice,
      lineAt: line.at,
      lineSpacing: indent.lineSpacing,
      align: alignment,
    };
    setBefore(spacing.before);
    setAfter(spacing.after);
    setLeft(indent.left);
    setRight(indent.right);
    setSpecial(specialChoice);
    setBy(indent.by);
    setLineChoice(line.choice);
    setLineAt(line.at);
    setAlign(alignment);
  }, [open, editor]);

  const clamp = (value: number, min: number, max: number) =>
    Math.max(min, Math.min(max, Number.isFinite(value) ? value : 0));

  const apply = () => {
    if (!editor) return;
    const patch: ParagraphSpacingPatch = {};
    // Both surfaces write through setParagraphSpacing, so the dialog's value
    // emits the same \vspace* as the inline control's.
    if (before !== initial.current.before) patch.spaceBefore = before || null;
    if (after !== initial.current.after) patch.spaceAfter = after || null;
    if (left !== initial.current.left) patch.leftIndent = left > 0 ? left : null;
    if (right !== initial.current.right) patch.rightIndent = right > 0 ? right : null;
    if (special !== initial.current.special) {
      patch.specialIndent = special === "none" ? null : special;
      if (special === "none") patch.specialIndentBy = null;
      else if (initial.current.special === "none" || by !== initial.current.by) {
        patch.specialIndentBy = by;
      }
    } else if (special !== "none" && by !== initial.current.by) {
      patch.specialIndentBy = by;
    }
    const desiredLine = lineSpacingValue(lineChoice, lineAt);
    if (desiredLine !== initial.current.lineSpacing) patch.lineSpacing = desiredLine;
    if (Object.keys(patch).length > 0) setParagraphSpacing(editor, patch);
    if (align !== initial.current.align) {
      editor.chain().focus().setTextAlign(align).run();
    }
    onClose();
  };

  return (
    <Modal
      open={open}
      title="Paragraph"
      description="Indents, spacing and alignment for the paragraphs you have selected."
      onClose={onClose}
      footer={
        <>
          <button className="secondary-button" type="button" onClick={onClose}>Cancel</button>
          <button className="primary-button" type="button" onClick={apply} disabled={!editor}>OK</button>
        </>
      }
    >
      <section className="dialog-section" aria-label="Indentation">
        <h3 className="dialog-section-title">Indentation</h3>
        <div className="dialog-row">
          <label className="dialog-field">
            <span>Left (cm)</span>
            <input
              type="number"
              min={0}
              max={10}
              step={0.1}
              aria-label="Left (cm)"
              value={left}
              onChange={(event) => setLeft(clamp(Number(event.target.value) || 0, 0, 10))}
            />
          </label>
          <label className="dialog-field">
            <span>Right (cm)</span>
            <input
              type="number"
              min={0}
              max={10}
              step={0.1}
              aria-label="Right (cm)"
              value={right}
              onChange={(event) => setRight(clamp(Number(event.target.value) || 0, 0, 10))}
            />
          </label>
        </div>
        <div className="dialog-row">
          <label className="dialog-field">
            <span>Special</span>
            <select
              aria-label="Special"
              value={special}
              onChange={(event) => setSpecial(event.target.value as SpecialChoice)}
            >
              <option value="none">(none)</option>
              <option value="firstLine">First line</option>
              <option value="hanging">Hanging</option>
            </select>
          </label>
          <label className="dialog-field">
            <span>By (cm)</span>
            <input
              type="number"
              min={0}
              max={5}
              step={0.1}
              aria-label="By (cm)"
              disabled={special === "none"}
              value={by}
              onChange={(event) => setBy(clamp(Number(event.target.value) || 0, 0, 5))}
            />
          </label>
        </div>
      </section>
      <section className="dialog-section" aria-label="Spacing">
        <h3 className="dialog-section-title">Spacing</h3>
        <div className="dialog-row">
          <label className="dialog-field">
            <span>Space before (pt)</span>
            <input
              type="number"
              min={0}
              max={96}
              step={1}
              aria-label="Space before (pt)"
              value={before}
              onChange={(event) => setBefore(clamp(Number(event.target.value) || 0, 0, 96))}
            />
          </label>
          <label className="dialog-field">
            <span>Space after (pt)</span>
            <input
              type="number"
              min={0}
              max={96}
              step={1}
              aria-label="Space after (pt)"
              value={after}
              onChange={(event) => setAfter(clamp(Number(event.target.value) || 0, 0, 96))}
            />
          </label>
        </div>
        <div className="dialog-row">
          <label className="dialog-field">
            <span>Line spacing</span>
            <select
              aria-label="Line spacing"
              value={lineChoice}
              onChange={(event) => {
                const next = event.target.value as LineSpacingChoice;
                setLineChoice(next);
                if (next !== "multiple") {
                  setLineAt(
                    next === "1.15" ? 1.15 : next === "1.5" ? 1.5 : next === "double" ? 2 : 1,
                  );
                }
              }}
            >
              <option value="single">Single</option>
              <option value="1.15">1.15</option>
              <option value="1.5">1.5</option>
              <option value="double">Double</option>
              <option value="multiple">Multiple</option>
            </select>
          </label>
          <label className="dialog-field">
            <span>At</span>
            <input
              type="number"
              min={0}
              step={0.05}
              aria-label="At"
              disabled={lineChoice !== "multiple"}
              value={lineAt}
              onChange={(event) => setLineAt(clamp(Number(event.target.value) || 0, 0, 99))}
            />
          </label>
        </div>
      </section>
      <section className="dialog-section" aria-label="Alignment">
        <h3 className="dialog-section-title">Alignment</h3>
        <label className="dialog-field">
          <span>Alignment</span>
          <select
            aria-label="Alignment"
            value={align}
            onChange={(event) => setAlign(event.target.value as ParagraphAlignment)}
          >
            <option value="left">Left</option>
            <option value="center">Centered</option>
            <option value="right">Right</option>
            <option value="justify">Justified</option>
          </select>
        </label>
      </section>
    </Modal>
  );
}
