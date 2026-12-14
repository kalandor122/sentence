import { useEffect, useState } from "react";
import { PARAGRAPH_STYLES } from "../lib/textStyles";
import type {
  EditableParagraphStyle,
  ParagraphStyleDefinition,
  ProjectSettings,
} from "../lib/types";
import Modal from "./Modal";

// Word's standard size list, in points. Empty means "the class's size for the
// level", so a style that was never resized keeps \Large / \large / \normalsize.
const FONT_SIZES = ["8", "9", "10", "11", "12", "14", "16", "18", "20", "24", "28", "36"];

const HEADING_KEYS: EditableParagraphStyle[] = ["heading-1", "heading-2", "heading-3"];

function headingLabel(key: EditableParagraphStyle): string {
  return PARAGRAPH_STYLES.find((style) => style.key === key)?.label ?? key;
}

function textValue(value: number | undefined): string {
  return value === undefined ? "" : String(value);
}

interface StyleDialogProps {
  open: boolean;
  settings: ProjectSettings;
  // The gallery style of the block the caret sits in, when it is a heading.
  initialStyle: EditableParagraphStyle;
  onSettingsChange: (patch: Partial<ProjectSettings>) => void;
  onClose: () => void;
}

/**
 * Word's Modify Style for the gallery headings. A style here is a titlesec
 * definition in the preamble, not a bag of direct formatting: OK writes one
 * definition for the chosen heading, and setting every field back to the
 * class's default removes it again. Cancel changes nothing.
 */
export default function StyleDialog({
  open,
  settings,
  initialStyle,
  onSettingsChange,
  onClose,
}: StyleDialogProps) {
  const [styleKey, setStyleKey] = useState<EditableParagraphStyle>(initialStyle);
  const [fontSize, setFontSize] = useState("");
  const [bold, setBold] = useState(true);
  const [italic, setItalic] = useState(false);
  const [before, setBefore] = useState("");
  const [after, setAfter] = useState("");

  // The caret decides which style the dialog opens on; the picker can switch.
  useEffect(() => {
    if (!open) return;
    setStyleKey(initialStyle);
  }, [open, initialStyle]);

  useEffect(() => {
    if (!open) return;
    const definition = settings.styles?.[styleKey];
    setFontSize(textValue(definition?.fontSize));
    setBold(definition?.bold !== false);
    setItalic(definition?.italic === true);
    setBefore(textValue(definition?.spaceBefore));
    setAfter(textValue(definition?.spaceAfter));
  }, [open, styleKey, settings]);

  const reset = () => {
    setFontSize("");
    setBold(true);
    setItalic(false);
    setBefore("");
    setAfter("");
  };

  const apply = () => {
    const definition: ParagraphStyleDefinition = {};
    const size = Number(fontSize);
    if (fontSize.trim() && Number.isFinite(size) && size > 0) definition.fontSize = size;
    // Heading 1-3 are bold in article.cls and not italic, so only a deviation
    // from those defaults belongs in the definition.
    if (!bold) definition.bold = false;
    if (italic) definition.italic = true;
    const spaceBefore = Number(before);
    if (before.trim() && Number.isFinite(spaceBefore) && spaceBefore >= 0) {
      definition.spaceBefore = spaceBefore;
    }
    const spaceAfter = Number(after);
    if (after.trim() && Number.isFinite(spaceAfter) && spaceAfter >= 0) {
      definition.spaceAfter = spaceAfter;
    }
    const styles = { ...settings.styles };
    if (Object.keys(definition).length > 0) styles[styleKey] = definition;
    else delete styles[styleKey];
    onSettingsChange({ styles });
    onClose();
  };

  return (
    <Modal
      open={open}
      title="Modify Style"
      description="A style is a definition in the LaTeX preamble. Cancel leaves the document untouched."
      onClose={onClose}
      footer={
        <>
          <button className="secondary-button" type="button" onClick={reset}>
            Reset to default
          </button>
          <button className="secondary-button" type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="primary-button" type="button" onClick={apply}>
            OK
          </button>
        </>
      }
    >
      <label className="dialog-field">
        <span>Style</span>
        <select
          value={styleKey}
          onChange={(event) => setStyleKey(event.target.value as EditableParagraphStyle)}
        >
          {HEADING_KEYS.map((key) => (
            <option key={key} value={key}>
              {headingLabel(key)}
            </option>
          ))}
        </select>
      </label>
      <label className="dialog-field">
        <span>Font size (pt)</span>
        <select value={fontSize} onChange={(event) => setFontSize(event.target.value)}>
          <option value="">Default</option>
          {FONT_SIZES.map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </select>
      </label>
      <label className="property-toggle">
        <input
          type="checkbox"
          checked={bold}
          onChange={(event) => setBold(event.target.checked)}
        />
        <span>Bold</span>
      </label>
      <label className="property-toggle">
        <input
          type="checkbox"
          checked={italic}
          onChange={(event) => setItalic(event.target.checked)}
        />
        <span>Italic</span>
      </label>
      <label className="dialog-field">
        <span>Space before (pt)</span>
        <input
          type="number"
          min={0}
          max={200}
          step={1}
          placeholder="Default"
          value={before}
          onChange={(event) => setBefore(event.target.value)}
        />
      </label>
      <label className="dialog-field">
        <span>Space after (pt)</span>
        <input
          type="number"
          min={0}
          max={200}
          step={1}
          placeholder="Default"
          value={after}
          onChange={(event) => setAfter(event.target.value)}
        />
      </label>
    </Modal>
  );
}
