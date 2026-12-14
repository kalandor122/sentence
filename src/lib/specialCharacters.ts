/**
 * The special characters the visual editor stores as Unicode text and the
 * LaTeX exporter spells with the conventional TeX sequence. Both directions
 * and the Insert ribbon pick from this one table so they cannot drift apart.
 */
export interface SpecialCharacter {
  key: string;
  char: string;
  label: string;
  latex: string;
}

export const SPECIAL_TEXT_CHARACTERS: readonly SpecialCharacter[] = [
  { key: "emDash", char: "\u2014", label: "Em dash", latex: "---" },
  { key: "enDash", char: "\u2013", label: "En dash", latex: "--" },
  { key: "nonBreakingSpace", char: "\u00a0", label: "Non-breaking space", latex: "~" },
  {
    key: "nonBreakingHyphen",
    char: "\u2011",
    label: "Non-breaking hyphen",
    latex: "\\mbox{-}",
  },
  { key: "optionalHyphen", char: "\u00ad", label: "Optional hyphen", latex: "\\-" },
];
