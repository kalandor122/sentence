import { PAGE_COLOR_OPTIONS } from "./pageColor";
import type { PictureBorderColor } from "./types";

export interface PictureBorderColorOption {
  key: PictureBorderColor;
  label: string;
  /** The HTML value the LaTeX preamble defines the token with. */
  hex: string;
  /** The design token the editor paints the frame with. */
  css: string;
}

// LaTeX's own \fboxrule width; a hand-written \fbox around a picture is read
// back as a border of this width.
export const DEFAULT_PICTURE_BORDER_WIDTH = 0.4;
export const DEFAULT_PICTURE_BORDER_COLOR: PictureBorderColor = "ink";
export const PICTURE_BORDER_WIDTHS: readonly number[] = [0.5, 0.75, 1, 1.5, 2, 3];

// The frame colour is a colour token from docs/DESIGN.md, the same set the
// page background offers. White is omitted because a white frame is useful
// only as "no border", which the width control already spells Off.
export const PICTURE_BORDER_COLOR_OPTIONS: readonly PictureBorderColorOption[] =
  PAGE_COLOR_OPTIONS.filter((option) => option.hex !== "").map((option) => ({
    key: option.key as PictureBorderColor,
    label: option.label,
    hex: option.hex,
    css: option.css,
  }));

export const DEFAULT_PICTURE_BORDER_COLOR_OPTION: PictureBorderColorOption =
  PICTURE_BORDER_COLOR_OPTIONS.find(
    (option) => option.key === DEFAULT_PICTURE_BORDER_COLOR,
  ) ?? PICTURE_BORDER_COLOR_OPTIONS[0];

export function pictureBorderColorOption(token: unknown): PictureBorderColorOption | null {
  if (typeof token !== "string") return null;
  return PICTURE_BORDER_COLOR_OPTIONS.find((option) => option.key === token) ?? null;
}

// The model stores a number in points; a hand-written source or an HTML paste
// may carry the same value as a string. Zero or a non-positive width is no
// border at all, so the exporter writes the plain picture byte for byte.
export function pictureBorderWidthValue(value: unknown): number | null {
  const width =
    typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(width) && width > 0 ? width : null;
}

export function pictureBorderStyle(
  widthValue: unknown,
  colorValue: unknown,
): { width: number; color: PictureBorderColorOption } | null {
  const width = pictureBorderWidthValue(widthValue);
  if (width === null) return null;
  return {
    width,
    color: pictureBorderColorOption(colorValue) ?? DEFAULT_PICTURE_BORDER_COLOR_OPTION,
  };
}
