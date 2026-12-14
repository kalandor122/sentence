import type { Editor } from "@tiptap/react";
import { WRAP_WIDTHS } from "../lib/latex";
import type { ProjectSettings } from "../lib/types";

interface ImageToolbarProps {
  editor: Editor | null;
  columns: ProjectSettings["columns"];
}

// A figure caption and its label are edited here while the image is selected;
// the caption is shown under the figure and written as \caption in LaTeX, the
// label is the \label a cross-reference points at, and the wrap controls pick
// the side and width of the wrapfigure that sets the picture in the text.
export default function ImageToolbar({ editor, columns }: ImageToolbarProps) {
  if (!editor || !editor.isEditable || !editor.isActive("image")) return null;

  const attributes = editor.getAttributes("image");
  const currentCaption = attributes.caption;
  const caption = typeof currentCaption === "string" ? currentCaption : "";
  const currentLabel = editor.getAttributes("image").label;
  const label = typeof currentLabel === "string" ? currentLabel : "";
  const currentWrap = attributes.wrap;
  const wrap = currentWrap === "left" || currentWrap === "right" ? currentWrap : "";
  const currentWidth = Number(attributes.wrapWidth);
  const wrapWidth = WRAP_WIDTHS.includes(currentWidth) ? currentWidth : 0.4;
  // multicols rejects floats, and wrapfig cannot wrap text inside a list, a
  // quote or a table cell. Refuse the control with the reason rather than
  // emitting markup the engine drops or mislays.
  const inColumns = columns === "two";
  const nested = editor.state.selection.$from.depth > 0;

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
      <div className="table-toolbar-group" role="group" aria-label="Wrap text">
        {inColumns ? (
          <span className="table-toolbar-note" role="note">
            Wrap text is unavailable in two columns: multicols does not allow floats.
          </span>
        ) : nested ? (
          <span className="table-toolbar-note" role="note">
            Wrap text is unavailable inside a list, quote or table cell: wrapfig cannot
            wrap text inside another block.
          </span>
        ) : (
          <>
            <label className="table-toolbar-caption">
              Wrap
              <select
                aria-label="Wrap text side"
                value={wrap}
                onChange={(event) => {
                  const side = event.target.value;
                  editor.commands.updateAttributes(
                    "image",
                    side === "" ? { wrap: "", wrapWidth: null } : { wrap: side, wrapWidth },
                  );
                }}
              >
                <option value="">Off</option>
                <option value="left">Left</option>
                <option value="right">Right</option>
              </select>
            </label>
            {wrap ? (
              <label className="table-toolbar-caption">
                Width
                <select
                  aria-label="Wrap text width"
                  value={wrapWidth}
                  onChange={(event) =>
                    editor.commands.updateAttributes("image", { wrapWidth: Number(event.target.value) })
                  }
                >
                  {WRAP_WIDTHS.map((width) => (
                    <option key={width} value={width}>
                      {Math.round(width * 100)}%
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
