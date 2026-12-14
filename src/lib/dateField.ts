/**
 * A date field prints the compile-time date, not a frozen one. The default
 * format (an empty string) is LaTeX's own \today; any other format is a
 * format string of these tokens, written as a datetime2 date style around
 * \DTMnow:
 *
 *   yyyy  four-digit year      yy    two-digit year
 *   MMMM  month name           MMM   short month name
 *   MM    zero-padded month    M     month number
 *   dd    zero-padded day      d     day number
 *   HH    zero-padded 24 hour  H     24-hour number
 *   mm    zero-padded minute   ss    zero-padded second
 *
 * Literal separators may be space, - / . , or :. The same tokens drive the
 * editor preview and the LaTeX writer so the two cannot drift.
 */

export interface DateFieldFormatPreset {
  value: string;
  label: string;
}

export const DATE_FIELD_FORMATS: DateFieldFormatPreset[] = [
  { value: "", label: "Default" },
  { value: "yyyy-MM-dd", label: "Year-month-day" },
  { value: "dd/MM/yyyy", label: "Day/month/year" },
  { value: "MM/dd/yyyy", label: "Month/day/year" },
  { value: "MMMM d, yyyy", label: "Month day, year" },
  { value: "d MMMM yyyy", label: "Day month year" },
  { value: "d MMM yyyy", label: "Day short month year" },
  { value: "yyyy-MM-dd HH:mm", label: "Date and time (24-hour)" },
];

export type DateFieldTokenName =
  | "yyyy"
  | "yy"
  | "MMMM"
  | "MMM"
  | "MM"
  | "M"
  | "dd"
  | "d"
  | "HH"
  | "H"
  | "mm"
  | "ss";

export type DateFieldToken =
  | { kind: "field"; token: DateFieldTokenName }
  | { kind: "literal"; text: string };

const TOKEN_ORDER: DateFieldTokenName[] = [
  "MMMM",
  "yyyy",
  "MMM",
  "yy",
  "MM",
  "dd",
  "HH",
  "mm",
  "ss",
  "M",
  "d",
  "H",
];

const LITERAL_CHARS = new Set([" ", "-", "/", ".", ",", ":"]);

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function parseDateFormat(format: string): DateFieldToken[] | null {
  if (format === "") return [];
  const tokens: DateFieldToken[] = [];
  let fields = 0;
  let index = 0;
  while (index < format.length) {
    const remaining = format.slice(index);
    const token = TOKEN_ORDER.find((candidate) => remaining.startsWith(candidate));
    if (token) {
      tokens.push({ kind: "field", token });
      fields += 1;
      index += token.length;
      continue;
    }
    const character = format[index];
    if (!LITERAL_CHARS.has(character)) return null;
    const last = tokens[tokens.length - 1];
    if (last?.kind === "literal") last.text += character;
    else tokens.push({ kind: "literal", text: character });
    index += 1;
  }
  return fields > 0 ? tokens : null;
}

export function isValidDateFormat(format: string): boolean {
  return parseDateFormat(format) !== null;
}

const padTwo = (value: number) => String(value).padStart(2, "0");

/** The editor and dialog sample of what the field prints at compile time. */
export function formatDateField(format: string, date = new Date()): string {
  const tokens = parseDateFormat(format);
  if (!tokens || tokens.length === 0) {
    return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
  }
  return tokens
    .map((token) => {
      if (token.kind === "literal") return token.text;
      switch (token.token) {
        case "yyyy":
          return String(date.getFullYear()).padStart(4, "0");
        case "yy":
          return padTwo(date.getFullYear() % 100);
        case "MMMM":
          return MONTHS[date.getMonth()];
        case "MMM":
          return MONTHS_SHORT[date.getMonth()];
        case "MM":
          return padTwo(date.getMonth() + 1);
        case "M":
          return String(date.getMonth() + 1);
        case "dd":
          return padTwo(date.getDate());
        case "d":
          return String(date.getDate());
        case "HH":
          return padTwo(date.getHours());
        case "H":
          return String(date.getHours());
        case "mm":
          return padTwo(date.getMinutes());
        case "ss":
          return padTwo(date.getSeconds());
      }
    })
    .join("");
}

/**
 * The TeX expression for \DTMdisplay's nine arguments. In the generated style
 * definition the datetime2 arguments are spelled ##1..#9, so the expression
 * uses the same doubled parameter markers.
 */
export function dateFormatToLatex(format: string): string | null {
  const tokens = parseDateFormat(format);
  if (!tokens || tokens.length === 0) return null;
  return tokens
    .map((token) => {
      if (token.kind === "literal") return token.text === " " ? "\\ " : token.text;
      switch (token.token) {
        case "yyyy":
          return "\\number##1";
        case "yy":
          return "\\DTMtwodigits{##1}";
        case "MMMM":
          return "\\ifcase##2\\or January\\or February\\or March\\or April\\or May\\or June\\or July\\or August\\or September\\or October\\or November\\or December\\fi";
        case "MMM":
          return "\\ifcase##2\\or Jan\\or Feb\\or Mar\\or Apr\\or May\\or Jun\\or Jul\\or Aug\\or Sep\\or Oct\\or Nov\\or Dec\\fi";
        case "MM":
          return "\\DTMtwodigits{##2}";
        case "M":
          return "\\number##2";
        case "dd":
          return "\\DTMtwodigits{##3}";
        case "d":
          return "\\number##3";
        case "HH":
          return "\\DTMtwodigits{##5}";
        case "H":
          return "\\number##5";
        case "mm":
          return "\\DTMtwodigits{##6}";
        case "ss":
          return "\\DTMtwodigits{##7}";
      }
    })
    .join("");
}

const DATE_FIELD_STYLE_PREFIX = "sentenceDate";

/**
 * A datetime2 style label for one format string. The format travels in hex so
 * the name is valid TeX and decoding it needs no preamble lookup.
 */
export function dateFieldStyleName(format: string): string {
  let hex = "";
  for (const character of format) {
    hex += (character.codePointAt(0) ?? 0).toString(16).padStart(2, "0");
  }
  return `${DATE_FIELD_STYLE_PREFIX}${hex}`;
}

export function formatFromDateFieldStyleName(name: string): string | null {
  if (!name.startsWith(DATE_FIELD_STYLE_PREFIX)) return null;
  const hex = name.slice(DATE_FIELD_STYLE_PREFIX.length);
  if (!hex || hex.length % 2 !== 0 || !/^[0-9a-f]+$/.test(hex)) return null;
  let format = "";
  for (let index = 0; index < hex.length; index += 2) {
    format += String.fromCharCode(Number.parseInt(hex.slice(index, index + 2), 16));
  }
  return format !== "" && isValidDateFormat(format) ? format : null;
}
