import type { Editor } from "@tiptap/react";
import { ListRestart } from "lucide-react";
import {
  canContinueOrderedList,
  isOrderedListResumed,
  setOrderedListResume,
} from "../editor/listToggle";

interface ListToolbarProps {
  editor: Editor | null;
}

// Word's "Continue Numbering": a numbered list that an intervening paragraph
// separates from the previous one can either restart at 1 or carry the earlier
// counter on. The option belongs to the list at the caret the way the table
// tools belong to the table, so it sits in a context bar instead of widening
// the Home ribbon past 1280px. A list inside a table cell is exported as a
// nested tabular with its own numbers, so it has no counter to continue.
export default function ListToolbar({ editor }: ListToolbarProps) {
  if (!editor || !editor.isEditable || !canContinueOrderedList(editor)) return null;
  if (editor.isActive("table")) return null;

  const resumed = isOrderedListResumed(editor);
  const label = "Continue numbering";
  const title = resumed
    ? "Numbering continues from the previous list. Turn off to restart at 1."
    : "Continue numbering from the previous list instead of restarting at 1.";
  return (
    <div className="table-toolbar" role="toolbar" aria-label="List tools">
      <span className="table-toolbar-title" aria-hidden="true">List</span>
      <div className="table-toolbar-group" role="group" aria-label="Numbering">
        <button
          type="button"
          className="table-toolbar-action"
          aria-label={label}
          aria-pressed={resumed}
          title={title}
          // Keep the editor selection while the context bar is clicked.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setOrderedListResume(editor, !resumed)}
        >
          <ListRestart size={14} />
          <span>{label}</span>
        </button>
      </div>
    </div>
  );
}
