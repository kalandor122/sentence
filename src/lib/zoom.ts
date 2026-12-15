import type { ProjectSettings, ZoomSetting } from "./types";

// Word's zoom range is 10%–400% for the custom box; the page-width and
// whole-page presets derive their percentage from the pane instead.
export const MIN_ZOOM_PERCENT = 10;
export const MAX_ZOOM_PERCENT = 400;
export const ZOOM_STEP = 10;

/** The default view: actual paper size. */
export const DEFAULT_ZOOM_SETTING: ZoomSetting = { mode: "custom", percent: 100 };

export interface ZoomMetrics {
  /** Pane width inside its padding, in CSS pixels. */
  availableWidth: number;
  /** Pane height inside its padding, in CSS pixels. */
  availableHeight: number;
  /** Unscaled paper width, in CSS pixels. */
  paperWidth: number;
  /** Unscaled single-page height, in CSS pixels. */
  paperHeight: number;
}

export function clampZoomPercent(percent: number): number {
  if (!Number.isFinite(percent)) return 100;
  return Math.min(MAX_ZOOM_PERCENT, Math.max(MIN_ZOOM_PERCENT, Math.round(percent)));
}

export function normalizeZoomSetting(setting: Partial<ZoomSetting> | undefined): ZoomSetting {
  const mode =
    setting?.mode === "pageWidth" || setting?.mode === "wholePage"
      ? setting.mode
      : "custom";
  return { mode, percent: clampZoomPercent(setting?.percent ?? 100) };
}

export function zoomSettingOf(settings: Pick<ProjectSettings, "zoom">): ZoomSetting {
  return normalizeZoomSetting(settings.zoom);
}

export function sameZoomSetting(a: ZoomSetting, b: ZoomSetting): boolean {
  return a.mode === b.mode && a.percent === b.percent;
}

/**
 * The scale factor applied to the unscaled sheet for a zoom preset.
 * Page width fills the pane's content width; whole page fits one sheet both
 * ways; custom uses the percentage directly. Both fit presets scale up as well
 * as down, unlike the old shrink-only fit, so choosing them is predictable at
 * every window size.
 */
export function resolveZoomScale(setting: ZoomSetting, metrics: ZoomMetrics): number {
  const normalized = normalizeZoomSetting(setting);
  if (normalized.mode === "custom") return normalized.percent / 100;
  const widthScale =
    metrics.availableWidth > 0 && metrics.paperWidth > 0
      ? metrics.availableWidth / metrics.paperWidth
      : 1;
  if (normalized.mode === "pageWidth") return widthScale;
  const heightScale =
    metrics.availableHeight > 0 && metrics.paperHeight > 0
      ? metrics.availableHeight / metrics.paperHeight
      : 1;
  return Math.min(widthScale, heightScale);
}
