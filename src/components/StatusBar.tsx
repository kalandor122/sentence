import { Check, Code2, Columns2, Minus, Monitor, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import type { EditorMode, ZoomSetting } from "../lib/types";
import {
  MAX_ZOOM_PERCENT,
  MIN_ZOOM_PERCENT,
  ZOOM_STEP,
  clampZoomPercent,
} from "../lib/zoom";

interface StatusBarProps {
  words: number;
  pages: number;
  mode: EditorMode;
  branch: string;
  tracking: boolean;
  zoom: number;
  zoomSetting: ZoomSetting;
  compileState: "idle" | "compiling" | "success" | "error";
  onZoomChange: (setting: ZoomSetting) => void;
  onZoomStep: (delta: number) => void;
  onModeChange: (mode: EditorMode) => void;
  onOpenWordCount: () => void;
}

const MODES: { value: EditorMode; label: string; shortcut: string; icon: typeof Monitor }[] = [
  { value: "visual", label: "Visual", shortcut: "Control+Alt+1", icon: Monitor },
  { value: "source", label: "Source", shortcut: "Control+Alt+2", icon: Code2 },
  { value: "split", label: "Split", shortcut: "Control+Alt+3", icon: Columns2 },
];

function ZoomInput({
  percent,
  onZoomChange,
}: {
  percent: number;
  onZoomChange: (setting: ZoomSetting) => void;
}) {
  const rounded = Math.round(percent);
  const [draft, setDraft] = useState(String(rounded));
  useEffect(() => {
    setDraft(String(rounded));
  }, [rounded]);
  return (
    <input
      className="zoom-input"
      type="number"
      aria-label="Zoom level"
      title="Zoom percentage"
      min={MIN_ZOOM_PERCENT}
      max={MAX_ZOOM_PERCENT}
      step={1}
      value={draft}
      onChange={(event) => {
        setDraft(event.target.value);
        const value = Number(event.target.value);
        if (
          event.target.value.trim() !== "" &&
          Number.isFinite(value) &&
          value >= MIN_ZOOM_PERCENT &&
          value <= MAX_ZOOM_PERCENT
        ) {
          onZoomChange({ mode: "custom", percent: clampZoomPercent(value) });
        }
      }}
      onBlur={(event) => {
        const raw = event.target.value.trim();
        const value = Number(raw);
        if (raw !== "" && Number.isFinite(value) && raw !== String(rounded)) {
          onZoomChange({ mode: "custom", percent: clampZoomPercent(value) });
        } else {
          setDraft(String(rounded));
        }
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") {
          event.currentTarget.value = String(rounded);
          setDraft(String(rounded));
          event.currentTarget.blur();
        }
      }}
    />
  );
}

export default function StatusBar({
  words,
  pages,
  mode,
  branch,
  tracking,
  zoom,
  zoomSetting,
  compileState,
  onZoomChange,
  onZoomStep,
  onModeChange,
  onOpenWordCount,
}: StatusBarProps) {
  const presetValue =
    zoomSetting.mode !== "custom"
      ? zoomSetting.mode
      : zoomSetting.percent === 100
        ? "actual"
        : "custom";
  return (
    <footer className="status-bar">
      <button
        type="button"
        className="status-words"
        title="Word count and document statistics"
        aria-haspopup="dialog"
        onClick={onOpenWordCount}
      >
        {words.toLocaleString()} words
      </button>
      <span>{pages} {pages === 1 ? "page" : "pages"}</span>
      <span>English (US)</span>
      {tracking ? (
        <span className="status-tracking" role="status" title="New edits are recorded as tracked changes">
          Track changes on
        </span>
      ) : null}
      <span className={`compile-status ${compileState}`}>
        {compileState === "compiling" ? "Typesetting" : compileState === "success" ? <><Check size={12} /> PDF up to date</> : compileState === "error" ? "Compilation error" : "PDF not built"}
      </span>
      <span className="status-hint" title="F6 moves focus into the document, Esc leaves the editing surface">F6 to the page · Esc leaves it</span>
      <div className="status-spacer" />
      <div className="status-mode" role="group" aria-label="Editor mode">
        {MODES.map(({ value, label, shortcut, icon: Icon }) => (
          <button
            key={value}
            type="button"
            className={mode === value ? "active" : ""}
            aria-pressed={mode === value}
            aria-keyshortcuts={shortcut}
            title={`${label} (${shortcut.replace("Control", "Ctrl")})`}
            onClick={() => onModeChange(value)}
          >
            <Icon size={12} />
            {label}
          </button>
        ))}
      </div>
      <span>{branch}</span>
      <div className="zoom-control" role="group" aria-label="Zoom">
        <button
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onZoomStep(-ZOOM_STEP)}
          aria-label="Zoom out"
          title="Zoom out (Ctrl+-)"
        >
          <Minus size={12} />
        </button>
        <ZoomInput percent={zoom} onZoomChange={onZoomChange} />
        <span className="zoom-percent" aria-hidden="true">%</span>
        <span className="visually-hidden" aria-live="polite">{Math.round(zoom)}%</span>
        <button
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onZoomStep(ZOOM_STEP)}
          aria-label="Zoom in"
          title="Zoom in (Ctrl+=)"
        >
          <Plus size={12} />
        </button>
        <select
          className="zoom-preset"
          aria-label="Zoom preset"
          title="Zoom preset"
          value={presetValue}
          onChange={(event) => {
            const value = event.target.value;
            if (value === "pageWidth" || value === "wholePage") {
              onZoomChange({ mode: value, percent: zoomSetting.percent });
            } else if (value === "actual") {
              onZoomChange({ mode: "custom", percent: 100 });
            } else {
              onZoomChange({
                mode: "custom",
                percent: clampZoomPercent(Math.round(zoom)),
              });
            }
          }}
        >
          <option value="custom">Custom</option>
          <option value="pageWidth">Page width</option>
          <option value="wholePage">Whole page</option>
          <option value="actual">100%</option>
        </select>
      </div>
    </footer>
  );
}
