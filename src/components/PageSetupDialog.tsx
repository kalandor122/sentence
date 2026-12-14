import { useEffect, useRef, useState } from "react";
import type { ProjectSettings } from "../lib/types";
import Modal from "./Modal";

interface PageSetupDialogProps {
  open: boolean;
  settings: ProjectSettings;
  // Margins of the section that holds the caret; the document-wide setting
  // when the document has no section breaks.
  sectionMargins: ProjectSettings["margins"];
  onSettingsChange: (patch: Partial<ProjectSettings>) => void;
  onSectionMarginsChange: (margins: ProjectSettings["margins"]) => void;
  onClose: () => void;
}

/**
 * Word's Page Setup dialog, opened from the Layout tab's Page setup launcher.
 * It mirrors that group's controls and only writes on OK, so Cancel is a no-op.
 */
export default function PageSetupDialog({
  open,
  settings,
  sectionMargins,
  onSettingsChange,
  onSectionMarginsChange,
  onClose,
}: PageSetupDialogProps) {
  const [paperSize, setPaperSize] = useState(settings.paperSize);
  const [margins, setMargins] = useState(sectionMargins);
  const [columns, setColumns] = useState(settings.columns);
  const [fontSize, setFontSize] = useState(settings.fontSize);
  const initial = useRef({
    paperSize: settings.paperSize,
    margins: sectionMargins,
    columns: settings.columns,
    fontSize: settings.fontSize,
  });

  useEffect(() => {
    if (!open) return;
    initial.current = {
      paperSize: settings.paperSize,
      margins: sectionMargins,
      columns: settings.columns,
      fontSize: settings.fontSize,
    };
    setPaperSize(settings.paperSize);
    setMargins(sectionMargins);
    setColumns(settings.columns);
    setFontSize(settings.fontSize);
  }, [open, settings, sectionMargins]);

  const apply = () => {
    const patch: Partial<ProjectSettings> = {};
    if (paperSize !== initial.current.paperSize) patch.paperSize = paperSize;
    if (columns !== initial.current.columns) patch.columns = columns;
    if (fontSize !== initial.current.fontSize) patch.fontSize = fontSize;
    if (Object.keys(patch).length > 0) onSettingsChange(patch);
    if (margins !== initial.current.margins) onSectionMarginsChange(margins);
    onClose();
  };

  return (
    <Modal
      open={open}
      title="Page Setup"
      description="Paper, margins, columns and text size for this document."
      onClose={onClose}
      footer={
        <>
          <button className="secondary-button" type="button" onClick={onClose}>Cancel</button>
          <button className="primary-button" type="button" onClick={apply}>OK</button>
        </>
      }
    >
      <label className="dialog-field">
        <span>Paper size</span>
        <select
          value={paperSize}
          onChange={(event) => setPaperSize(event.target.value as ProjectSettings["paperSize"])}
        >
          <option value="a4paper">A4</option>
          <option value="letterpaper">Letter</option>
        </select>
      </label>
      <label className="dialog-field">
        <span>Margins</span>
        <select
          value={margins}
          onChange={(event) => setMargins(event.target.value as ProjectSettings["margins"])}
        >
          <option value="normal">Normal</option>
          <option value="narrow">Narrow</option>
          <option value="wide">Wide</option>
        </select>
      </label>
      <label className="dialog-field">
        <span>Columns</span>
        <select
          value={columns}
          onChange={(event) => setColumns(event.target.value as ProjectSettings["columns"])}
        >
          <option value="one">One</option>
          <option value="two">Two</option>
        </select>
      </label>
      <label className="dialog-field">
        <span>Text size</span>
        <select
          value={fontSize}
          onChange={(event) => setFontSize(event.target.value as ProjectSettings["fontSize"])}
        >
          <option value="10pt">10 pt</option>
          <option value="11pt">11 pt</option>
          <option value="12pt">12 pt</option>
        </select>
      </label>
    </Modal>
  );
}
