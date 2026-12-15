import type { Editor } from "@tiptap/react";
import { useEffect, useState } from "react";
import { pictureRotation, WRAP_WIDTHS } from "../lib/latex";
import {
  DEFAULT_PICTURE_BORDER_COLOR,
  PICTURE_BORDER_COLOR_OPTIONS,
  PICTURE_BORDER_WIDTHS,
  pictureBorderColorOption,
  pictureBorderWidthValue,
} from "../lib/pictureBorder";
import type { ProjectSettings } from "../lib/types";

interface ImageToolbarProps {
  editor: Editor | null;
  columns: ProjectSettings["columns"];
}

// A figure caption and its label are edited here while the image is selected;
// the caption is shown under the figure and written as \caption in LaTeX, the
// label is the \label a cross-reference points at, and the wrap controls pick
// the side and width of the wrapfigure that sets the picture in the text.
// Width choices as fractions of the text block, which is exactly what the
// exporter writes into \includegraphics.
const FIGURE_WIDTHS = [
  { value: "", label: "Natural" },
  { value: "0.25", label: "25%" },
  { value: "0.5", label: "50%" },
  { value: "0.75", label: "75%" },
  { value: "1", label: "100%" },
];

// The crop offsets are stored in big points, the unit \includegraphics trim
// uses, while the fields show them as percentages of the picture's own size.
const CROP_SIDES = ["left", "top", "right", "bottom"] as const;
type CropSide = (typeof CROP_SIDES)[number];
const CROP_ATTRS: Record<CropSide, string> = {
  left: "cropLeft",
  top: "cropTop",
  right: "cropRight",
  bottom: "cropBottom",
};
const CROP_LABELS: Record<CropSide, string> = {
  left: "L",
  top: "T",
  right: "R",
  bottom: "B",
};

function cropNumber(value: unknown): number {
  const number =
    typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(number) && number > 0 ? number : 0;
}

// Rotation choices in degrees, matching graphicx's angle=. 90° turns a
// landscape picture portrait; 0° is the upright default and writes nothing.
const FIGURE_ROTATIONS = [
  { value: 0, label: "0°" },
  { value: 90, label: "90°" },
  { value: 180, label: "180°" },
  { value: 270, label: "270°" },
];

// The stored fraction is a number the exporter reads; a source import or an
// HTML paste can hand the editor a string, so both are understood.
function widthFractionValue(value: unknown): string {
  const fraction =
    typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(fraction) && fraction > 0 && fraction <= 1 ? String(fraction) : "";
}

// A figure's placement, width and caption are edited here while the image is
// selected; the same choices become the float option, the width fraction and
// \caption in LaTeX. The caption is shown under the figure and written as
// \caption, and the label is the \label a cross-reference points at.
export default function ImageToolbar({ editor, columns }: ImageToolbarProps) {
  // The crop field is a draft until blur or Enter, so typing "20" does not
  // commit "2" on the way. Moving to another picture clears the draft.
  const [cropDraft, setCropDraft] = useState<{ side: CropSide; value: string } | null>(null);
  const selectionFrom = editor?.state.selection.from ?? 0;
  useEffect(() => {
    setCropDraft(null);
  }, [selectionFrom]);

  if (!editor || !editor.isEditable || !editor.isActive("image")) return null;

  const attributes = editor.getAttributes("image");
  const currentCaption = attributes.caption;
  const caption = typeof currentCaption === "string" ? currentCaption : "";
  const currentLabel = editor.getAttributes("image").label;
  const label = typeof currentLabel === "string" ? currentLabel : "";
  const currentCaptionLabel = attributes.captionLabel;
  const captionLabel = typeof currentCaptionLabel === "string" ? currentCaptionLabel : "";
  const currentSource = attributes.source;
  const sourceNote = typeof currentSource === "string" ? currentSource : "";
  const currentWrap = attributes.wrap;
  const wrap = currentWrap === "left" || currentWrap === "right" ? currentWrap : "";
  const currentWidth = Number(attributes.wrapWidth);
  const wrapWidth = WRAP_WIDTHS.includes(currentWidth) ? currentWidth : 0.4;
  // multicols rejects floats, and wrapfig cannot wrap text inside a list, a
  // quote or a table cell. Refuse the control with the reason rather than
  // emitting markup the engine drops or mislays.
  const inColumns = columns === "two";
  const nested = editor.state.selection.$from.depth > 0;
  // A starred figure spans both columns and stays a float; multicols drops
  // floats, so every other figure in a two-column document is pinned in place.
  // A picture in a table cell is not a float at all, so neither choice applies.
  const inCell = editor.isActive("table");
  const fullWidth = attributes.env === "figure*";
  const pinnedByColumns = columns === "two" && !fullWidth;
  const placement = pinnedByColumns || attributes.placement === "inline" ? "inline" : "float";
  const placementHint = inCell
    ? "Pictures in a table cell are sized to the cell"
    : fullWidth
      ? "A full-width figure stays a float"
      : pinnedByColumns
        ? "Two-column figures stay in place"
        : undefined;
  const width = widthFractionValue(attributes.widthFraction);
  // A crop is a percentage of the picture's own size, the way Word shows it;
  // the model keeps big points so the LaTeX trim values round-trip exactly.
  const naturalWidth = cropNumber(attributes.naturalWidth);
  const naturalHeight = cropNumber(attributes.naturalHeight);
  const measured = naturalWidth > 0 && naturalHeight > 0;
  const cropSize = (side: CropSide) =>
    side === "left" || side === "right" ? naturalWidth : naturalHeight;
  const cropOffset = (side: CropSide) => cropNumber(attributes[CROP_ATTRS[side]]);
  const cropPercent = (side: CropSide): string => {
    const size = cropSize(side);
    const percent = size > 0 ? (cropOffset(side) / size) * 100 : 0;
    return String(Number(percent.toFixed(1)));
  };
  const cropLimit = (side: CropSide): number => {
    const opposite =
      side === "left" ? "right" : side === "right" ? "left" : side === "top" ? "bottom" : "top";
    const size = cropSize(side);
    const other = size > 0 ? (cropOffset(opposite) / size) * 100 : 0;
    // Leave at least one percent on this axis, so the crop can never ask
    // LaTeX for a zero-width or mirrored box.
    return Math.max(0, Math.floor(99 - other));
  };
  const commitCrop = (side: CropSide, raw: string) => {
    const size = cropSize(side);
    const parsed = Number(raw);
    if (!measured || size <= 0 || !Number.isFinite(parsed)) {
      setCropDraft(null);
      return;
    }
    const percent = Math.min(cropLimit(side), Math.max(0, parsed));
    const offset = Number(((percent / 100) * size).toFixed(2));
    editor.commands.updateAttributes("image", {
      [CROP_ATTRS[side]]: offset > 0 ? offset : null,
    });
    setCropDraft(null);
  };
  // A hand-written source can carry a fraction the presets do not cover; show
  // it as its own option instead of leaving the select blank.
  const widthChoices =
    width !== "" && !FIGURE_WIDTHS.some((choice) => choice.value === width)
      ? [
          FIGURE_WIDTHS[0],
          { value: width, label: `${Math.round(Number(width) * 100)}%` },
          ...FIGURE_WIDTHS.slice(1),
        ]
      : FIGURE_WIDTHS;
  const rotation = pictureRotation(attributes.rotation) ?? 0;
  // A hand-written source can carry an angle the presets do not cover; show it
  // as its own option instead of snapping the picture back upright.
  const rotationChoices = FIGURE_ROTATIONS.some((choice) => choice.value === rotation)
    ? FIGURE_ROTATIONS
    : [
        FIGURE_ROTATIONS[0],
        { value: rotation, label: `${rotation}°` },
        ...FIGURE_ROTATIONS.slice(1),
      ];
  const borderWidth = pictureBorderWidthValue(attributes.borderWidth);
  const borderWidthChoice = borderWidth === null ? "" : String(borderWidth);
  const extraBorderWidths =
    borderWidth !== null && !PICTURE_BORDER_WIDTHS.includes(borderWidth)
      ? [{ value: borderWidthChoice, label: `${borderWidth} pt` }]
      : [];
  const borderColor =
    pictureBorderColorOption(attributes.borderColor)?.key ?? DEFAULT_PICTURE_BORDER_COLOR;

  return (
    <div className="table-toolbar" role="toolbar" aria-label="Image tools">
      <span className="table-toolbar-title" aria-hidden="true">Image</span>
      <div className="table-toolbar-group" role="group" aria-label="Figure layout">
        <label className="table-toolbar-caption">
          Placement
          <select
            className="ribbon-select size-select"
            aria-label="Figure placement"
            title={placementHint}
            value={placement}
            disabled={inCell || fullWidth || pinnedByColumns}
            onChange={(event) =>
              editor.commands.updateAttributes("image", {
                placement: event.target.value === "inline" ? "inline" : null,
              })
            }
          >
            <option value="float">Float</option>
            <option value="inline">In line</option>
          </select>
        </label>
        <label className="table-toolbar-caption">
          Width
          <select
            className="ribbon-select size-select"
            aria-label="Figure width"
            title={inCell ? "Pictures in a table cell are sized to the cell" : "Width as a fraction of the text block"}
            value={width}
            disabled={inCell}
            onChange={(event) =>
              editor.commands.updateAttributes("image", {
                widthFraction: event.target.value ? Number(event.target.value) : null,
              })
            }
          >
            {widthChoices.map((choice) => (
              <option key={choice.value} value={choice.value}>{choice.label}</option>
            ))}
          </select>
        </label>
        <label className="table-toolbar-caption">
          Rotation
          <select
            className="ribbon-select size-select"
            aria-label="Picture rotation"
            title="Turns the picture in the compiled PDF. 90° turns landscape pictures portrait."
            value={rotation}
            onChange={(event) =>
              editor.commands.updateAttributes("image", {
                rotation: pictureRotation(event.target.value),
              })
            }
          >
            {rotationChoices.map((choice) => (
              <option key={choice.value} value={choice.value}>{choice.label}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="table-toolbar-group" role="group" aria-label="Crop">
        {measured ? (
          <>
            <span className="table-toolbar-caption">Crop %</span>
            {CROP_SIDES.map((side) => (
              <label key={side} className="table-toolbar-caption table-toolbar-compact">
                {CROP_LABELS[side]}
                <input
                  type="number"
                  aria-label={`Crop ${side} percent`}
                  title={`Remove this share from the ${side} edge of the picture`}
                  min={0}
                  max={cropLimit(side)}
                  step={1}
                  value={cropDraft?.side === side ? cropDraft.value : cropPercent(side)}
                  onChange={(event) => setCropDraft({ side, value: event.target.value })}
                  onBlur={(event) => commitCrop(side, event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter") return;
                    event.preventDefault();
                    event.currentTarget.blur();
                  }}
                />
              </label>
            ))}
          </>
        ) : (
          <span className="table-toolbar-note" role="note">
            Crop needs the picture's size; re-import it to crop.
          </span>
        )}
      </div>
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
            aria-label="Figure caption label"
            title="The word printed before the number, e.g. Figure or Ábra. Empty keeps the class default."
            value={captionLabel}
            placeholder="Figure"
            onChange={(event) => editor.commands.updateAttributes("image", { captionLabel: event.target.value })}
          />
        </label>
        <label className="table-toolbar-caption">
          Ref key
          <input
            aria-label="Figure reference key"
            title="The \\label cross-reference key. Not printed in the PDF."
            value={label}
            placeholder="fig:architecture"
            onChange={(event) => editor.commands.updateAttributes("image", { label: event.target.value })}
          />
        </label>
        <label className="table-toolbar-caption">
          Source
          <input
            aria-label="Figure source"
            title="Small print printed under the figure, e.g. Source: own research."
            value={sourceNote}
            placeholder="Source: own research"
            onChange={(event) => editor.commands.updateAttributes("image", { source: event.target.value })}
          />
        </label>
      </div>
      <div className="table-toolbar-group" role="group" aria-label="Picture border">
        <label className="table-toolbar-caption">
          Border
          <select
            className="ribbon-select size-select"
            aria-label="Picture border width"
            title="Frame around the picture; Off writes no frame."
            value={borderWidthChoice}
            onChange={(event) => {
              const value = event.target.value;
              editor.commands.updateAttributes(
                "image",
                value === ""
                  ? { borderWidth: null, borderColor: null }
                  : { borderWidth: Number(value) },
              );
            }}
          >
            <option value="">Off</option>
            {extraBorderWidths.map((choice) => (
              <option key={choice.value} value={choice.value}>{choice.label}</option>
            ))}
            {PICTURE_BORDER_WIDTHS.map((value) => (
              <option key={value} value={String(value)}>{value} pt</option>
            ))}
          </select>
        </label>
        <label className="table-toolbar-caption">
          Colour
          <select
            className="ribbon-select size-select"
            aria-label="Picture border colour"
            title={
              borderWidth === null
                ? "Choose a border width first."
                : "Design token used for the frame colour."
            }
            value={borderColor}
            disabled={borderWidth === null}
            onChange={(event) => {
              const key = event.target.value;
              editor.commands.updateAttributes("image", {
                borderColor: key === DEFAULT_PICTURE_BORDER_COLOR ? null : key,
              });
            }}
          >
            {PICTURE_BORDER_COLOR_OPTIONS.map((option) => (
              <option key={option.key} value={option.key}>{option.label}</option>
            ))}
          </select>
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
