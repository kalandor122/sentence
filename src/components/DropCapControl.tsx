import type { Editor } from "@tiptap/react";
import { canDropCapAt, dropCapLinesAt, setDropCapLines } from "../editor/dropCap";

// The sizes Word's Drop Cap menu offers; a source that asks for another count
// still shows its value instead of silently reading as "None".
const LINE_COUNTS = [2, 3, 4, 5];

/**
 * Word's Insert ▸ Drop Cap, for the paragraphs the cursor touches. The chosen
 * count is a paragraph attribute; "None" removes the cap again.
 */
export default function DropCapControl({
  editor,
  inTable,
}: {
  editor: Editor | null;
  inTable: boolean;
}) {
  const current = dropCapLinesAt(editor);
  const options =
    current !== null && !LINE_COUNTS.includes(current)
      ? [...LINE_COUNTS, current].sort((a, b) => a - b)
      : LINE_COUNTS;
  return (
    <label className="ribbon-field">
      Lines
      <select
        aria-label="Drop cap lines"
        title="Lower the first letter of the paragraph over this many lines."
        value={current === null ? "" : String(current)}
        // An existing cap can always be cleared, even if the paragraph has
        // since grown a first run the writer cannot cap.
        disabled={!editor || inTable || (current === null && !canDropCapAt(editor))}
        onChange={(event) =>
          setDropCapLines(editor, event.target.value ? Number(event.target.value) : null)
        }
      >
        <option value="">None</option>
        {options.map((lines) => (
          <option key={lines} value={lines}>
            {lines}
          </option>
        ))}
      </select>
    </label>
  );
}
