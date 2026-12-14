// Comparing a document with a baseline is an out-of-band action: it writes a
// separate source to .sentence/review/diff.tex and never puts review markup
// into the exported document.tex. The markup follows latexdiff's convention
// (\DIFadd for insertions, \DIFdel for deletions) so the result reads like a
// latexdiff run, but the diff itself is computed here: Sentence ships on
// Windows without a Perl runtime, so the tool cannot be a sidecar.

const BEGIN_DOCUMENT = "\\begin{document}";
const END_DOCUMENT = "\\end{document}";

// A word-level diff allocates one byte per cell of the direction matrix. A
// changed paragraph that pairs two enormous lines would otherwise allocate a
// matrix the size of the whole document, so beyond this budget the pair is
// marked whole instead of word by word. Line-level diffs get the same guard
// with a larger budget: a paper's body is a few hundred lines, a book is not.
const MAX_WORD_DIFF_CELLS = 1_000_000;
const MAX_LINE_DIFF_CELLS = 25_000_000;

export interface LatexDiff {
  /** The complete comparison source, ready to compile on its own. */
  source: string;
  /** Words the baseline did not have. */
  additions: number;
  /** Words the current document dropped. */
  deletions: number;
}

type ChangeType = "same" | "add" | "del";

interface Change {
  type: ChangeType;
  value: string;
}

// Longest common subsequence over two token arrays, returned as an edit
// script. The direction matrix keeps one byte per cell; the two length rows
// are enough to score it, so backtracking does not need the integer matrix.
function diffTokens(before: string[], after: string[]): Change[] {
  const columns = after.length + 1;
  const directions = new Uint8Array((before.length + 1) * columns);
  let previous = new Uint32Array(columns);
  let current = new Uint32Array(columns);
  for (let row = 1; row <= before.length; row += 1) {
    for (let column = 1; column <= after.length; column += 1) {
      if (before[row - 1] === after[column - 1]) {
        current[column] = previous[column - 1] + 1;
        directions[row * columns + column] = 1;
      } else if (previous[column] >= current[column - 1]) {
        current[column] = previous[column];
        directions[row * columns + column] = 2;
      } else {
        current[column] = current[column - 1];
        directions[row * columns + column] = 3;
      }
    }
    const swap = previous;
    previous = current;
    current = swap;
  }

  const changes: Change[] = [];
  let row = before.length;
  let column = after.length;
  while (row > 0 && column > 0) {
    const direction = directions[row * columns + column];
    if (direction === 1) {
      changes.push({ type: "same", value: before[row - 1] });
      row -= 1;
      column -= 1;
    } else if (direction === 2) {
      changes.push({ type: "del", value: before[row - 1] });
      row -= 1;
    } else {
      changes.push({ type: "add", value: after[column - 1] });
      column -= 1;
    }
  }
  while (row > 0) {
    changes.push({ type: "del", value: before[row - 1] });
    row -= 1;
  }
  while (column > 0) {
    changes.push({ type: "add", value: after[column - 1] });
    column -= 1;
  }
  return changes.reverse();
}

// A token keeps its leading whitespace so the unchanged text can be copied
// through byte for byte; the whitespace is left outside the markup when the
// word is wrapped.
function words(line: string): string[] {
  const tokens: string[] = line.match(/\s*\S+/g) ?? [];
  const consumed = tokens.reduce((length, token) => length + token.length, 0);
  if (consumed < line.length) tokens.push(line.slice(consumed));
  return tokens;
}

function leadingWhitespace(text: string): string {
  return text.match(/^\s*/)?.[0] ?? "";
}

// A macro argument must not leak a brace or comment out its own closing brace.
// A word like "\textbf{a" is part of a brace pair split across whitespace, so
// it cannot be wrapped alone.
function hasBalancedBraces(text: string): boolean {
  let depth = 0;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (character === "\\") {
      index += 1;
      continue;
    }
    if (character === "{") depth += 1;
    if (character === "}") {
      depth -= 1;
      if (depth < 0) return false;
    }
  }
  return depth === 0;
}

function hasUnescapedPercent(text: string): boolean {
  let backslashes = 0;
  for (const character of text) {
    if (character === "\\") {
      backslashes += 1;
      continue;
    }
    if (character === "%" && backslashes % 2 === 0) return true;
    backslashes = 0;
  }
  return false;
}

// Commands that are safe inside a \DIFadd/\DIFdel argument: inline text
// formatting and text symbols. Structural commands (\section, \item, \begin,
// \caption, \cite, ...) must stay outside the markup; a sectioning command is
// not an argument, and \sout cannot carry a table row.
const INLINE_COMMANDS = new Set([
  "textbf",
  "textit",
  "textsl",
  "textsc",
  "texttt",
  "textrm",
  "textsf",
  "textup",
  "textnormal",
  "emph",
  "underline",
  "LaTeX",
  "TeX",
  "ldots",
  "dots",
  "textellipsis",
  "textasciitilde",
  "textasciicircum",
  "textbackslash",
  "textendash",
  "textemdash",
  "textquoteleft",
  "textquoteright",
  "textquotedblleft",
  "textquotedblright",
  "copyright",
  "textcopyright",
  "textregistered",
  "texttrademark",
]);

// Wrapping a line inside verbatim leaks markup into the code it is meant to
// print, so those lines are copied through untouched.
const VERBATIM_ENVIRONMENTS = new Set([
  "verbatim",
  "verbatim*",
  "Verbatim",
  "lstlisting",
  "minted",
  "alltt",
  "comment",
]);

function hasInlineCommandsOnly(text: string): boolean {
  for (const match of text.matchAll(/\\([A-Za-z]+)/g)) {
    if (!INLINE_COMMANDS.has(match[1])) return false;
  }
  return true;
}

// A macro argument must not leak a brace or comment out its own closing brace.
// It also cannot carry an alignment tab, a maths delimiter, a line break, or a
// character that only works in maths or has to be escaped in text.
function canMark(text: string): boolean {
  return (
    !hasUnescapedPercent(text) &&
    hasBalancedBraces(text) &&
    !/[&$#^_]/.test(text) &&
    !text.includes("\\\\") &&
    !/\\(?:\(|\)|\[|\])/.test(text) &&
    hasInlineCommandsOnly(text)
  );
}

function markedWord(token: string, type: Exclude<ChangeType, "same">): string | null {
  const lead = leadingWhitespace(token);
  const word = token.slice(lead.length);
  if (!word) return token;
  if (!canMark(word)) return null;
  return `${lead}\\DIF${type}{${word}}`;
}

// Returns null when the line cannot carry markup. The caller then copies it
// through unchanged instead of claiming a difference the PDF cannot show.
function markedLine(
  line: string,
  type: Exclude<ChangeType, "same">,
  verbatim: boolean,
): string | null {
  if (verbatim) return null;
  const lead = leadingWhitespace(line);
  const text = line.slice(lead.length);
  if (!text || !canMark(text)) return null;
  return `${lead}\\DIF${type}{${text}}`;
}

function verbatimLines(lines: string[]): boolean[] {
  const flags: boolean[] = [];
  let depth = 0;
  for (const line of lines) {
    const begins = [...line.matchAll(/\\begin\{([^}]+)\}/g)].filter((match) =>
      VERBATIM_ENVIRONMENTS.has(match[1]),
    ).length;
    const ends = [...line.matchAll(/\\end\{([^}]+)\}/g)].filter((match) =>
      VERBATIM_ENVIRONMENTS.has(match[1]),
    ).length;
    // The line that opens the environment is code too; the line that closes it
    // is still inside it until the command runs.
    flags.push(depth > 0 || begins > 0);
    depth = Math.max(0, depth + begins - ends);
  }
  return flags;
}

function countWords(line: string): number {
  return (line.match(/\S+/g) ?? []).length;
}

// Within one changed run the subsequence walk can emit the insertion before
// the deletion it replaced. Print the deletion first, the way latexdiff reads:
// the word that was there, then the word that replaced it.
function groupChangedRuns(changes: Change[]): Change[] {
  const grouped: Change[] = [];
  let index = 0;
  while (index < changes.length) {
    if (changes[index].type === "same") {
      grouped.push(changes[index]);
      index += 1;
      continue;
    }
    const deleted: Change[] = [];
    const added: Change[] = [];
    while (index < changes.length && changes[index].type !== "same") {
      if (changes[index].type === "del") deleted.push(changes[index]);
      else added.push(changes[index]);
      index += 1;
    }
    grouped.push(...deleted, ...added);
  }
  return grouped;
}

interface BlockDiff {
  lines: string[];
  additions: number;
  deletions: number;
}

// One changed run of lines: pair what can be paired and diff those pairs word
// by word, then mark the leftovers whole. Deletions come before insertions,
// the order latexdiff prints them in. A token that cannot carry markup (a
// sectioning command, an alignment tab, part of a brace pair split across
// whitespace) is copied through unchanged; the counts only include words the
// PDF actually marks.
function diffBlock(
  removed: string[],
  added: string[],
  removedVerbatim: boolean[],
  addedVerbatim: boolean[],
): BlockDiff {
  const lines: string[] = [];
  let additions = 0;
  let deletions = 0;
  const pairs = Math.min(removed.length, added.length);
  for (let index = 0; index < pairs; index += 1) {
    const before = removed[index];
    const after = added[index];
    const verbatim = removedVerbatim[index] || addedVerbatim[index];
    // Everything after a % is a comment: markup there would be invisible at
    // best and would swallow the rest of the line at worst. Verbatim and
    // comment lines keep only the current version: emitting the baseline line
    // beside it would duplicate the environment or the comment marker and
    // leave the source unbalanced.
    if (verbatim || hasUnescapedPercent(before) || hasUnescapedPercent(after)) {
      lines.push(after);
      continue;
    }
    const beforeWords = words(before);
    const afterWords = words(after);
    if ((beforeWords.length + 1) * (afterWords.length + 1) > MAX_WORD_DIFF_CELLS) {
      const markedBefore = markedLine(before, "del", false);
      const markedAfter = markedLine(after, "add", false);
      if (markedBefore !== null && markedAfter !== null) {
        lines.push(markedBefore, markedAfter);
        deletions += countWords(before);
        additions += countWords(after);
      } else {
        lines.push(after);
      }
      continue;
    }
    const marked = groupChangedRuns(diffTokens(beforeWords, afterWords));
    let line = "";
    let lineAdditions = 0;
    let lineDeletions = 0;
    for (const change of marked) {
      if (change.type === "same") {
        line += change.value;
        continue;
      }
      const word = markedWord(change.value, change.type);
      if (word === null) {
        // Printing a structural deletion beside its replacement would leave
        // two environments or two headings in the source. Keep the current
        // text instead; the count below only includes marked words.
        if (change.type === "add") line += change.value;
        continue;
      }
      line += word;
      if (change.value.trim()) {
        if (change.type === "add") lineAdditions += 1;
        else lineDeletions += 1;
      }
    }
    lines.push(line);
    additions += lineAdditions;
    deletions += lineDeletions;
  }
  for (let index = pairs; index < removed.length; index += 1) {
    const marked = markedLine(removed[index], "del", removedVerbatim[index]);
    // An unmarkable deleted line (a removed environment, a verbatim block)
    // is left out rather than printed: without its markup it would read as
    // current text and could unbalance the document.
    if (marked === null) continue;
    lines.push(marked);
    deletions += countWords(removed[index]);
  }
  for (let index = pairs; index < added.length; index += 1) {
    const marked = markedLine(added[index], "add", addedVerbatim[index]);
    lines.push(marked ?? added[index]);
    if (marked !== null) additions += countWords(added[index]);
  }
  return { lines, additions, deletions };
}

// Documents too large for the full matrix keep their common head and tail and
// mark the changed middle whole. The comparison still shows what moved even
// though it cannot align word by word.
function trimmedChanges(before: string[], after: string[]): Change[] {
  let head = 0;
  while (head < before.length && head < after.length && before[head] === after[head]) {
    head += 1;
  }
  let tail = 0;
  while (
    tail < before.length - head &&
    tail < after.length - head &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  ) {
    tail += 1;
  }
  return [
    ...before.slice(0, head).map((value): Change => ({ type: "same", value })),
    ...before.slice(head, before.length - tail).map((value): Change => ({ type: "del", value })),
    ...after.slice(head, after.length - tail).map((value): Change => ({ type: "add", value })),
  ];
}

function diffBodies(baseline: string, current: string): BlockDiff {
  const before = baseline.split("\n");
  const after = current.split("\n");
  const beforeVerbatim = verbatimLines(before);
  const afterVerbatim = verbatimLines(after);
  const changes =
    (before.length + 1) * (after.length + 1) > MAX_LINE_DIFF_CELLS
      ? trimmedChanges(before, after)
      : diffTokens(before, after);
  const lines: string[] = [];
  let additions = 0;
  let deletions = 0;
  let index = 0;
  // The edit script walks both bodies in order, so separate cursors recover
  // the verbatim context of each changed line.
  let beforeIndex = 0;
  let afterIndex = 0;
  while (index < changes.length) {
    const change = changes[index];
    if (change.type === "same") {
      lines.push(change.value);
      beforeIndex += 1;
      afterIndex += 1;
      index += 1;
      continue;
    }
    const removed: string[] = [];
    const added: string[] = [];
    const removedVerbatim: boolean[] = [];
    const addedVerbatim: boolean[] = [];
    while (index < changes.length && changes[index].type !== "same") {
      if (changes[index].type === "del") {
        removed.push(changes[index].value);
        removedVerbatim.push(beforeVerbatim[beforeIndex]);
        beforeIndex += 1;
      } else {
        added.push(changes[index].value);
        addedVerbatim.push(afterVerbatim[afterIndex]);
        afterIndex += 1;
      }
      index += 1;
    }
    const block = diffBlock(removed, added, removedVerbatim, addedVerbatim);
    lines.push(...block.lines);
    additions += block.additions;
    deletions += block.deletions;
  }
  return { lines, additions, deletions };
}

function packageLoaded(preamble: string, name: string): boolean {
  const pattern = new RegExp(
    `\\\\(?:usepackage|RequirePackage)(?:\\[[^\\]]*\\])?\\{[^}]*\\b${name}\\b[^}]*\\}`,
  );
  return pattern.test(preamble);
}

// The comparison compiles on its own, so it needs the markup commands even
// when the document itself never used colour or strikethrough. Adding a
// package the preamble already loads would clash on options, so only the
// missing ones are declared.
function markupCommands(preamble: string): string {
  const commands: string[] = [];
  if (!packageLoaded(preamble, "xcolor") && !packageLoaded(preamble, "color")) {
    commands.push("\\usepackage{xcolor}");
  }
  if (!packageLoaded(preamble, "ulem")) {
    commands.push("\\usepackage[normalem]{ulem}");
  }
  commands.push("\\providecommand{\\DIFadd}[1]{{\\protect\\color{blue}#1}}");
  // \sout is text-mode only, so an equation's deleted token keeps the colour
  // but not the strike-through. \protect keeps both usable in moving arguments.
  commands.push(
    "\\providecommand{\\DIFdel}[1]{{\\protect\\color{red}\\ifmmode#1\\else\\protect\\sout{#1}\\fi}}",
  );
  return `${commands.join("\n")}\n`;
}

/**
 * Build the out-of-band comparison source for two LaTeX documents. The current
 * document supplies the preamble and the tail (\\end{document}); only the body
 * is diffed, so a compared document never inherits the baseline's package set.
 * The input strings are never modified: the clean export stays byte-identical.
 */
export function latexDiff(baseline: string, current: string): LatexDiff {
  const currentBegin = current.indexOf(BEGIN_DOCUMENT);
  const currentEnd = current.lastIndexOf(END_DOCUMENT);
  if (currentBegin === -1 || currentEnd <= currentBegin) {
    throw new Error("The current document is not a complete LaTeX source.");
  }
  const baselineBegin = baseline.indexOf(BEGIN_DOCUMENT);
  const baselineEnd = baseline.lastIndexOf(END_DOCUMENT);
  const baselineBody =
    baselineBegin !== -1 && baselineEnd > baselineBegin
      ? baseline.slice(baselineBegin + BEGIN_DOCUMENT.length, baselineEnd)
      : baseline;

  const preamble = current.slice(0, currentBegin);
  const body = current.slice(currentBegin + BEGIN_DOCUMENT.length, currentEnd);
  const tail = current.slice(currentEnd);
  const diff = diffBodies(baselineBody, body);
  const header = "% Sentence comparison source, generated out-of-band. The clean export is document.tex.\n";
  const preambleBreak = preamble.endsWith("\n") ? "" : "\n";
  return {
    source: `${header}${preamble}${preambleBreak}${markupCommands(preamble)}${BEGIN_DOCUMENT}${diff.lines.join("\n")}${tail}`,
    additions: diff.additions,
    deletions: diff.deletions,
  };
}
