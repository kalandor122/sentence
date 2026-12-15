import { useEffect, useRef, useState } from "react";
import {
  DEFAULT_FOOTER_DISTANCE,
  DEFAULT_HEADER_DISTANCE,
} from "../lib/defaults";
import type { ProjectSettings } from "../lib/types";
import Modal from "./Modal";

const WATERMARK_COLORS: { value: ProjectSettings["watermarkColor"]; label: string }[] = [
  { value: "gray", label: "Gray" },
  { value: "lightgray", label: "Light gray" },
  { value: "red", label: "Red" },
  { value: "blue", label: "Blue" },
  { value: "green", label: "Green" },
  { value: "black", label: "Black" },
];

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
 * It mirrors the page-level ribbon controls (including the lower-frequency
 * header/footer distances and watermark settings) and only writes on OK, so
 * Cancel is a no-op.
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
  const [headerDistance, setHeaderDistance] = useState(
    settings.headerDistance ?? DEFAULT_HEADER_DISTANCE,
  );
  const [footerDistance, setFooterDistance] = useState(
    settings.footerDistance ?? DEFAULT_FOOTER_DISTANCE,
  );
  const [watermark, setWatermark] = useState(settings.watermark ?? "");
  const [watermarkScale, setWatermarkScale] = useState(settings.watermarkScale ?? 1);
  const [watermarkColor, setWatermarkColor] = useState(settings.watermarkColor ?? "gray");
  const initial = useRef({
    paperSize: settings.paperSize,
    margins: sectionMargins,
    columns: settings.columns,
    fontSize: settings.fontSize,
    headerDistance: settings.headerDistance ?? DEFAULT_HEADER_DISTANCE,
    footerDistance: settings.footerDistance ?? DEFAULT_FOOTER_DISTANCE,
    watermark: settings.watermark ?? "",
    watermarkScale: settings.watermarkScale ?? 1,
    watermarkColor: settings.watermarkColor ?? "gray",
  });

  useEffect(() => {
    if (!open) return;
    const next = {
      paperSize: settings.paperSize,
      margins: sectionMargins,
      columns: settings.columns,
      fontSize: settings.fontSize,
      headerDistance: settings.headerDistance ?? DEFAULT_HEADER_DISTANCE,
      footerDistance: settings.footerDistance ?? DEFAULT_FOOTER_DISTANCE,
      watermark: settings.watermark ?? "",
      watermarkScale: settings.watermarkScale ?? 1,
      watermarkColor: settings.watermarkColor ?? "gray",
    };
    initial.current = next;
    setPaperSize(next.paperSize);
    setMargins(next.margins);
    setColumns(next.columns);
    setFontSize(next.fontSize);
    setHeaderDistance(next.headerDistance);
    setFooterDistance(next.footerDistance);
    setWatermark(next.watermark);
    setWatermarkScale(next.watermarkScale);
    setWatermarkColor(next.watermarkColor);
  }, [open, settings, sectionMargins]);

  const watermarkOn = watermark.trim().length > 0;

  const apply = () => {
    const patch: Partial<ProjectSettings> = {};
    if (paperSize !== initial.current.paperSize) patch.paperSize = paperSize;
    if (columns !== initial.current.columns) patch.columns = columns;
    if (fontSize !== initial.current.fontSize) patch.fontSize = fontSize;
    if (headerDistance !== initial.current.headerDistance) patch.headerDistance = headerDistance;
    if (footerDistance !== initial.current.footerDistance) patch.footerDistance = footerDistance;
    if (watermark !== initial.current.watermark) patch.watermark = watermark;
    if (watermarkScale !== initial.current.watermarkScale) patch.watermarkScale = watermarkScale;
    if (watermarkColor !== initial.current.watermarkColor) patch.watermarkColor = watermarkColor;
    if (Object.keys(patch).length > 0) onSettingsChange(patch);
    if (margins !== initial.current.margins) onSectionMarginsChange(margins);
    onClose();
  };

  return (
    <Modal
      open={open}
      title="Page Setup"
      description="Paper, margins, columns, headers, watermark and text size for this document."
      onClose={onClose}
      footer={
        <>
          <button className="secondary-button" type="button" onClick={onClose}>Cancel</button>
          <button className="primary-button" type="button" onClick={apply}>OK</button>
        </>
      }
    >
      <section className="dialog-section" aria-label="Page">
        <h3 className="dialog-section-title">Page</h3>
        <div className="dialog-row">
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
        </div>
        <div className="dialog-row">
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
        </div>
      </section>
      <section className="dialog-section" aria-label="Header and footer">
        <h3 className="dialog-section-title">Header and footer</h3>
        <div className="dialog-row">
          <label className="dialog-field">
            <span>Header distance</span>
            <input
              type="number"
              aria-label="Header distance"
              title="Distance from the text body edge up to the header (geometry headsep); 25 pt is the LaTeX default."
              min={0}
              max={200}
              step={1}
              value={headerDistance}
              onChange={(event) =>
                setHeaderDistance(Math.max(0, Math.min(200, Number(event.target.value) || 0)))
              }
            />
          </label>
          <label className="dialog-field">
            <span>Footer distance</span>
            <input
              type="number"
              aria-label="Footer distance"
              title="Distance from the text body edge down to the footer (geometry footskip); 30 pt is the LaTeX default."
              min={0}
              max={200}
              step={1}
              value={footerDistance}
              onChange={(event) =>
                setFooterDistance(Math.max(0, Math.min(200, Number(event.target.value) || 0)))
              }
            />
          </label>
        </div>
      </section>
      <section className="dialog-section" aria-label="Watermark">
        <h3 className="dialog-section-title">Watermark</h3>
        <label className="dialog-field">
          <span>Watermark text</span>
          <input
            type="text"
            aria-label="Watermark text"
            title="Text printed diagonally on every page; clear it to remove the watermark."
            placeholder="None"
            value={watermark}
            onChange={(event) => setWatermark(event.target.value)}
          />
        </label>
        <div className="dialog-row">
          <label className="dialog-field">
            <span>Watermark scale</span>
            <input
              type="number"
              aria-label="Watermark scale"
              title="Watermark size relative to the default 1x."
              min={0.1}
              max={5}
              step={0.1}
              disabled={!watermarkOn}
              value={watermarkScale}
              onChange={(event) =>
                setWatermarkScale(Math.max(0.1, Math.min(5, Number(event.target.value) || 1)))
              }
            />
          </label>
          <label className="dialog-field">
            <span>Watermark colour</span>
            <select
              aria-label="Watermark colour"
              disabled={!watermarkOn}
              value={watermarkColor}
              onChange={(event) =>
                setWatermarkColor(event.target.value as ProjectSettings["watermarkColor"])
              }
            >
              {WATERMARK_COLORS.map((color) => (
                <option key={color.value} value={color.value}>
                  {color.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>
    </Modal>
  );
}
