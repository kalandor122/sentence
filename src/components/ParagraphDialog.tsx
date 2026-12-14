import type { Editor } from "@tiptap/react";
import { useEffect, useRef, useState } from "react";
import { paragraphSpacingAt, setParagraphSpacing } from "../editor/paragraphSpacing";
import Modal from "./Modal";

type ParagraphAlignment = "left" | "center" | "right" | "justify";

function alignmentAt(editor: Editor | null): ParagraphAlignment {
  if (!editor) return "left";
  for (const align of ["center", "right", "justify"] as const) {
    if (editor.isActive({ textAlign: align })) return align;
  }
  // A paragraph with no textAlign attribute prints left, like Word's dialog.
  return "left";
}

interface ParagraphDialogProps {
  open: boolean;
  editor: Editor | null;
  onClose: () => void;
}

/**
 * Word's Paragraph dialog, opened from the Paragraph group's corner launcher.
 * It edits the same per-paragraph attributes as the inline controls, and
 * nothing reaches the document until OK, so Cancel leaves the .tex untouched.
 */
export default function ParagraphDialog({ open, editor, onClose }: ParagraphDialogProps) {
  const [before, setBefore] = useState(0);
  const [after, setAfter] = useState(0);
  const [align, setAlign] = useState<ParagraphAlignment>("left");
  // The values the dialog opened with: OK only writes what the user changed.
  const initial = useRef({ before: 0, after: 0, align: "left" as ParagraphAlignment });

  useEffect(() => {
    if (!open) return;
    const spacing = paragraphSpacingAt(editor);
    const alignment = alignmentAt(editor);
    initial.current = { ...spacing, align: alignment };
    setBefore(spacing.before);
    setAfter(spacing.after);
    setAlign(alignment);
  }, [open, editor]);

  const clamp = (value: number) => Math.max(0, Math.min(96, value));

  const apply = () => {
    if (!editor) return;
    const spacing: { spaceBefore?: number | null; spaceAfter?: number | null } = {};
    // Both surfaces write through setParagraphSpacing, so the dialog's value
    // emits the same \vspace* as the inline control's.
    if (before !== initial.current.before) spacing.spaceBefore = before || null;
    if (after !== initial.current.after) spacing.spaceAfter = after || null;
    if (spacing.spaceBefore !== undefined || spacing.spaceAfter !== undefined) {
      setParagraphSpacing(editor, spacing);
    }
    if (align !== initial.current.align) {
      editor.chain().focus().setTextAlign(align).run();
    }
    onClose();
  };

  return (
    <Modal
      open={open}
      title="Paragraph"
      description="Alignment and spacing for the paragraphs you have selected."
      onClose={onClose}
      footer={
        <>
          <button className="secondary-button" type="button" onClick={onClose}>Cancel</button>
          <button className="primary-button" type="button" onClick={apply} disabled={!editor}>OK</button>
        </>
      }
    >
      <label className="dialog-field">
        <span>Alignment</span>
        <select
          value={align}
          onChange={(event) => setAlign(event.target.value as ParagraphAlignment)}
        >
          <option value="left">Left</option>
          <option value="center">Centered</option>
          <option value="right">Right</option>
          <option value="justify">Justified</option>
        </select>
      </label>
      <label className="dialog-field">
        <span>Space before (pt)</span>
        <input
          type="number"
          min={0}
          max={96}
          step={1}
          value={before}
          onChange={(event) => setBefore(clamp(Number(event.target.value) || 0))}
        />
      </label>
      <label className="dialog-field">
        <span>Space after (pt)</span>
        <input
          type="number"
          min={0}
          max={96}
          step={1}
          value={after}
          onChange={(event) => setAfter(clamp(Number(event.target.value) || 0))}
        />
      </label>
    </Modal>
  );
}
