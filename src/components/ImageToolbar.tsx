import type { Editor } from "@tiptap/react";

interface ImageToolbarProps {
  editor: Editor | null;
}

// A figure caption and its label are edited here while the image is selected;
// the caption is shown under the figure and written as \caption in LaTeX, and
// the label is the \label a cross-reference points at.
export default function ImageToolbar({ editor }: ImageToolbarProps) {
  if (!editor || !editor.isEditable || !editor.isActive("image")) return null;

  const currentCaption = editor.getAttributes("image").caption;
  const caption = typeof currentCaption === "string" ? currentCaption : "";
  const currentLabel = editor.getAttributes("image").label;
  const label = typeof currentLabel === "string" ? currentLabel : "";

  return (
    <div className="table-toolbar" role="toolbar" aria-label="Image tools">
      <span className="table-toolbar-title" aria-hidden="true">Image</span>
      <div className="table-toolbar-group" role="group" aria-label="Image options">
        <label className="table-toolbar-caption">
          Caption
          <input
            aria-label="Figure caption"
            value={caption}
            placeholder="Optional caption"
            onChange={(event) => editor.commands.updateAttributes("image", { caption: event.target.value })}
          />
        </label>
        <label className="table-toolbar-caption">
          Label
          <input
            aria-label="Figure label"
            value={label}
            placeholder="fig:architecture"
            onChange={(event) => editor.commands.updateAttributes("image", { label: event.target.value })}
          />
        </label>
      </div>
    </div>
  );
}
