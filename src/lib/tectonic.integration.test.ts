import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";
import { inflateSync } from "node:zlib";
import { afterAll, describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, DEMO_DOCUMENT } from "./defaults";
import { convertTableToText, convertTextToTable, documentToLatex, latexToDocument, unrepresentableLatexFeatures } from "./latex";
import { latexDiff } from "./latexDiff";
import { PARAGRAPH_STYLES, STYLE_LATEX } from "./textStyles";
import type { DocumentNode, ProjectSettings, SentenceDocument } from "./types";

const enabled = process.env.SENTENCE_TECTONIC_TEST === "1";
const workspace = resolve(process.cwd());
const testDirectory = resolve(workspace, ".tools", "tectonic-integration");
// Tauri names the sidecar after the Rust target triple, so use the binary for
// the machine running the test rather than the Windows one on every platform.
const engineName =
  process.platform === "win32"
    ? "tectonic-x86_64-pc-windows-msvc.exe"
    : process.platform === "darwin"
      ? process.arch === "arm64"
        ? "tectonic-aarch64-apple-darwin"
        : "tectonic-x86_64-apple-darwin"
      : "tectonic-x86_64-unknown-linux-gnu";
const engine = resolve(workspace, "src-tauri", "binaries", engineName);
const cache = resolve(workspace, ".tools", "tectonic-cache");
const hasPdftotext = (() => {
  const probe = spawnSync("pdftotext", ["-v"], { encoding: "utf8" });
  return probe.error === undefined && probe.status === 0;
})();
const hasPdftohtml = (() => {
  const probe = spawnSync("pdftohtml", ["-v"], { encoding: "utf8" });
  return probe.error === undefined && probe.status === 0;
})();
const hasPdffonts = (() => {
  const probe = spawnSync("pdffonts", ["-v"], { encoding: "utf8" });
  return probe.error === undefined && probe.status === 0;
})();
const hasPdftoppm = (() => {
  const probe = spawnSync("pdftoppm", ["-v"], { encoding: "utf8" });
  return probe.error === undefined && probe.status === 0;
})();
const hasPdfimages = (() => {
  const probe = spawnSync("pdfimages", ["-v"], { encoding: "utf8" });
  return probe.error === undefined && probe.status === 0;
})();
const hasPdfinfo = (() => {
  const probe = spawnSync("pdfinfo", ["-v"], { encoding: "utf8" });
  return probe.error === undefined && probe.status === 0;
})();

function compileSource(
  name: string,
  source: string,
  keepIntermediates = false,
  files: Record<string, string> = {},
  extraEnv: Record<string, string> = {},
): { directory: string; pdf: string } {
  const directory = resolve(testDirectory, name);
  mkdirSync(directory, { recursive: true });
  mkdirSync(cache, { recursive: true });
  writeFileSync(resolve(directory, "document.tex"), source);
  for (const [fileName, contents] of Object.entries(files)) {
    writeFileSync(resolve(directory, fileName), contents);
  }
  const result = spawnSync(
    engine,
    [
      "document.tex",
      "--outdir",
      directory,
      "--keep-logs",
      ...(keepIntermediates ? ["--keep-intermediates"] : []),
      "--untrusted",
    ],
    {
      cwd: directory,
      env: { ...process.env, TECTONIC_CACHE_DIR: cache, ...extraEnv },
      encoding: "utf8",
      timeout: 120_000,
    },
  );
  expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
  const pdf = resolve(directory, "document.pdf");
  expect(existsSync(pdf)).toBe(true);
  return { directory, pdf };
}

// A PDF outline title is a PDF string: hyperref writes the heading text as
// UTF-16BE with a byte-order mark, but a literal string is legal too.
function pdfStringText(value: string): string {
  if (value.startsWith("<")) {
    const bytes = Buffer.from(value.slice(1, -1).replace(/\s+/g, ""), "hex");
    if (bytes[0] === 0xfe && bytes[1] === 0xff) {
      let text = "";
      for (let index = 2; index + 1 < bytes.length; index += 2) {
        text += String.fromCharCode((bytes[index] << 8) | bytes[index + 1]);
      }
      return text;
    }
    return bytes.toString("latin1");
  }
  return value.slice(1, -1).replace(/\\([()\\])/g, "$1");
}

// xdvipdfmx packs the outline into compressed object streams, so the titles
// are only readable after inflating every Flate-compressed stream in the file.
function pdfOutlineTitles(pdf: string): string[] {
  const buffer = readFileSync(pdf);
  const latin = buffer.toString("latin1");
  const parts: string[] = [];
  for (const match of latin.matchAll(/stream\r?\n/g)) {
    const start = (match.index ?? 0) + match[0].length;
    const end = latin.indexOf("endstream", start);
    if (end < 0) continue;
    try {
      parts.push(inflateSync(buffer.subarray(start, end)).toString("latin1"));
    } catch {
      // A stream that is not Flate-compressed holds no outline.
    }
  }
  const text = parts.join("\n");
  return [...text.matchAll(/\/Title\s*(\((?:[^()\\]|\\.)*\)|<[0-9A-Fa-f\s]+>)/g)].map((match) =>
    pdfStringText(match[1]),
  );
}

// The number of column specs in a tabular specification: top-level column
// letters and X columns, ignoring the braces of width and modifier arguments.
function columnSpecCount(spec: string): number {
  let depth = 0;
  let count = 0;
  for (const character of spec) {
    if (character === "{") depth += 1;
    else if (character === "}") depth -= 1;
    else if (depth === 0 && "lcrXpmb".includes(character)) count += 1;
  }
  return count;
}

// A P5 PGM is the raw grayscale page: whitespace-separated header tokens (with
// # comments) followed by width * height bytes. Reading it keeps the check on
// the printed page instead of on the source that produced it.
function readGrayPgm(path: string): {
  width: number;
  height: number;
  pixel: (x: number, y: number) => number;
} {
  const data = readFileSync(path);
  let index = 0;
  const token = () => {
    while (index < data.length) {
      const byte = data[index];
      if (byte === 0x23) {
        while (index < data.length && data[index] !== 0x0a) index += 1;
        continue;
      }
      if (byte === 0x20 || byte === 0x0a || byte === 0x0d || byte === 0x09) {
        index += 1;
        continue;
      }
      break;
    }
    const start = index;
    while (index < data.length && ![0x20, 0x0a, 0x0d, 0x09].includes(data[index])) {
      index += 1;
    }
    return data.toString("ascii", start, index);
  };
  expect(token()).toBe("P5");
  const width = Number(token());
  const height = Number(token());
  expect(Number(token())).toBe(255);
  index += 1;
  return { width, height, pixel: (x, y) => data[index + y * width + x] };
}

function compileFixture(
  fixtureId: string,
  extraArgsOrKeepIntermediates: string[] | boolean = false,
): { directory: string; pdf: string } {
  // Callers pass either extra arguments or the keep-intermediates flag.
  const extraArgs = Array.isArray(extraArgsOrKeepIntermediates)
    ? extraArgsOrKeepIntermediates
    : [];
  const keepIntermediates = extraArgsOrKeepIntermediates === true;
  const fixtureDirectory = resolve(workspace, "qa", "fixtures", fixtureId);
  const directory = resolve(testDirectory, fixtureId);
  mkdirSync(directory, { recursive: true });
  mkdirSync(cache, { recursive: true });
  const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
  writeFileSync(resolve(directory, "document.tex"), source);
  // A fixture may ship the graphic its document includes; copy it beside the
  // source so Tectonic resolves the same relative path the project would.
  for (const entry of readdirSync(fixtureDirectory, { withFileTypes: true })) {
    if (!entry.isFile() || entry.name === "sentence.json" || entry.name === "document.tex") {
      continue;
    }
    copyFileSync(resolve(fixtureDirectory, entry.name), resolve(directory, entry.name));
  }
  // A fixture with a figure carries its assets beside the source; Tectonic
  // resolves \includegraphics relative to the document.
  const assets = resolve(fixtureDirectory, "assets");
  if (existsSync(assets)) cpSync(assets, resolve(directory, "assets"), { recursive: true });
  const result = spawnSync(
    engine,
    [
      "document.tex",
      "--outdir",
      directory,
      "--keep-logs",
      ...(keepIntermediates ? ["--keep-intermediates"] : []),
      "--untrusted",
      ...extraArgs,
    ],
    {
      cwd: directory,
      env: { ...process.env, TECTONIC_CACHE_DIR: cache },
      encoding: "utf8",
      timeout: 120_000,
    },
  );
  expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
  const pdf = resolve(directory, "document.pdf");
  expect(existsSync(pdf)).toBe(true);
  return { directory, pdf };
}

// Tectonic runs TeX and its own BibTeX, but makeindex is an external tool and
// is not part of the bundle. The test stands in for it on the fixture's small
// index: read the \indexentry records the first compile writes to document.idx,
// sort them and write document.ind for \printindex to read on the second run.
function runMakeindex(directory: string): void {
  const idx = readFileSync(resolve(directory, "document.idx"), "utf8");
  const pagesByTerm = new Map<string, { pages: string[]; encapsulator: string }>();
  for (const line of idx.split(/\r?\n/)) {
    const match = line.match(/^\\indexentry\{(.*)\}\{([^{}]*)\}$/);
    if (!match) continue;
    // hyperref rewrites every entry as term|hyperpage so the printed page
    // number becomes a link; makeindex strips the encapsulator from the term
    // and applies it to the page numbers.
    let term = match[1];
    let encapsulator = "";
    const bar = term.lastIndexOf("|");
    if (bar >= 0) {
      encapsulator = term.slice(bar + 1);
      term = term.slice(0, bar);
    }
    const entry = pagesByTerm.get(term) ?? { pages: [], encapsulator };
    if (!entry.pages.includes(match[2])) entry.pages.push(match[2]);
    pagesByTerm.set(term, entry);
  }
  const terms = [...pagesByTerm.keys()].sort((left, right) =>
    left < right ? -1 : left > right ? 1 : 0,
  );
  const items = terms.map((term) => {
    const entry = pagesByTerm.get(term);
    const pages = (entry?.pages ?? [])
      .map((page) => (entry?.encapsulator ? `\\${entry.encapsulator}{${page}}` : page))
      .join(", ");
    return `  \\item ${term}, ${pages}`;
  });
  writeFileSync(
    resolve(directory, "document.ind"),
    `\\begin{theindex}\n\n${items.join("\n")}\n\n\\end{theindex}\n`,
  );
}

// A grey-level histogram of the first page. With antialiasing off, a flat fill
// is one exact byte value, so counting it tells a shaded paragraph apart from
// glyph coverage without needing an image library.
function grayPixelCount(pdf: string, value: number): number {
  const output = resolve(testDirectory, "page");
  spawnSync(
    "pdftoppm",
    ["-gray", "-r", "72", "-aa", "no", "-singlefile", pdf, output],
    { encoding: "utf8" },
  );
  const pgm = readFileSync(`${output}.pgm`);
  const header = /^P5\s+(?:#[^\n]*\n\s*)*(\d+)\s+(\d+)\s+(\d+)\s/.exec(
    pgm.subarray(0, 128).toString("latin1"),
  );
  expect(header, "pdftoppm writes a bitmap PGM").not.toBeNull();
  let count = 0;
  for (const byte of pgm.subarray(header![0].length)) {
    if (byte === value) count += 1;
  }
  return count;
}

describe("bundled Tectonic PDF pipeline", () => {
  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it.skipIf(!enabled)(
    "compiles a Sentence document",
    () => {
      mkdirSync(testDirectory, { recursive: true });
      mkdirSync(cache, { recursive: true });
      const citedDocument = {
        ...DEMO_DOCUMENT,
        content: [
          ...DEMO_DOCUMENT.content,
          {
            type: "paragraph",
            content: [
              { type: "text", text: "A citation is part of the document. " },
              { type: "citation", attrs: { key: "sentence2026" } },
            ],
          },
          {
            type: "paragraph",
            content: [
              { type: "text", text: "Package-backed math also compiles. " },
              {
                type: "mathInline",
                attrs: { latex: "\\mathscr{A}\\bm{x}\\cancel{x}" },
              },
              { type: "text", text: " " },
              {
                type: "mathInline",
                attrs: { latex: "\\mathclap{y}\\coloneqq\\xleftrightarrow{f}" },
              },
              { type: "text", text: " " },
              {
                type: "mathInline",
                attrs: { latex: "a\\dblcolon b\\overgroup{AB}\\xlongequal{d}" },
              },
            ],
          },
        ],
      };
      const source = documentToLatex(citedDocument, {
        ...DEFAULT_SETTINGS,
        title: "The quiet architecture of a sentence",
        author: "Ada Lovelace\nGrace Hopper",
        affiliation: "Analytical Engine Laboratory",
        email: "ada@example.org",
        abstract: "We test an arXiv-ready manuscript pipeline.",
        keywords: "typesetting, reproducibility",
        primaryCategory: "cs.SE",
        crossListCategories: "cs.DL",
        includeToc: false,
      });
      writeFileSync(resolve(testDirectory, "document.tex"), source);
      writeFileSync(
        resolve(testDirectory, "references.bib"),
        "@article{sentence2026, author={Sentence}, title={A Sentence Test}, year={2026}}\n",
      );
      const result = spawnSync(
        engine,
        [
          "document.tex",
          "--outdir",
          testDirectory,
          "--keep-logs",
          "--keep-intermediates",
          "--untrusted",
        ],
        {
          cwd: testDirectory,
          env: { ...process.env, TECTONIC_CACHE_DIR: cache },
          encoding: "utf8",
          timeout: 120_000,
        },
      );
      expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
      expect(existsSync(resolve(testDirectory, "document.pdf"))).toBe(true);
      expect(existsSync(resolve(testDirectory, "document.bbl"))).toBe(true);
    },
    120_000,
  );

  it.skipIf(!enabled)(
    "compiles the PAR-04 break fixture with one command per break",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-04");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      const body = source.slice(source.indexOf("\\begin{document}"));
      expect(body.match(/\\columnbreak/g)).toHaveLength(1);
      expect(body).not.toMatch(/\\(?:newpage|clearpage)\b/);
      compileFixture("PAR-04");
    },
    120_000,
  );

  it.skipIf(!enabled)(
    "compiles the PAR-05 balanced-columns fixture with multicols",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-05");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      // PAR-05 assertion: two columns are multicols, not the class option.
      expect(source).toContain("\\begin{multicols}{2}");
      expect(source).not.toContain("twocolumn");
      compileFixture("PAR-05");
    },
    120_000,
  );

  it.skipIf(!enabled)(
    "compiles the PAR-19 continued-numbering fixture with enumitem resume",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-19");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      // PAR-19 assertion: the continued list carries enumitem's [resume], and
      // the intervening paragraph is not numbered by a \setcounter restart.
      expect(source).toContain("\\usepackage{enumitem}");
      expect(source).toContain("\\begin{enumerate}[resume]\n\\item Gamma\n\\item Delta");
      expect(source).not.toContain("\\setcounter{enumi}");
      compileFixture("PAR-19");
    },
    120_000,
  );

  it.skipIf(!enabled)(
    "compiles the PAR-26 launcher fixture with the dialog's space before",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-26");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, and Space
      // before written by the Paragraph dialog is the inline control's \vspace*.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      expect(source.match(/\\vspace\*\{18\.0pt\}/g) ?? []).toHaveLength(1);
      compileFixture("PAR-26");
    },
    120_000,
  );

  it.skipIf(!enabled)(
    "compiles the PAR-41 symbol palette fixture with text-mode commands",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-41");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      // PAR-41 assertion: the five palette symbols emit their LaTeX commands and
      // a glyph outside the table stays literal UTF-8, never a mangled escape.
      for (const command of [
        "\\textrightarrow{}",
        "\\textleftarrow{}",
        "\\textpm{}",
        "\\texttimes{}",
        "\\textdiv{}",
      ]) {
        expect(source).toContain(command);
      }
      expect(source).toContain("literal é stay intact.");
      expect(source).not.toContain("\\textbackslash");
      compileFixture("PAR-41");
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "prints the PAR-41 palette symbols and literal glyph intact",
    () => {
      const { pdf } = compileFixture("PAR-41");
      const layout = spawnSync("pdftotext", ["-layout", pdf, "-"], {
        encoding: "utf8",
      }).stdout;
      expect(layout).toContain(
        "PAR41 symbols → ← ± × ÷ and literal é stay intact.",
      );
    },
    120_000,
  );

  it.skipIf(!enabled)(
    "compiles the PAR-20 list-label fixture with enumitem",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-20");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      // PAR-20 assertion: the label= value matches the chosen format.
      expect(source).toContain("\\begin{itemize}[label=$\\blacksquare$]");
      expect(source).toContain("\\begin{enumerate}[label=\\alph*.]");
      expect(source).toContain("\\usepackage{enumitem}");
      compileFixture("PAR-20");
    },
    120_000,
  );

  it.skipIf(!enabled)(
    "compiles the PAR-12 caption-position fixture with one captionsetup per class",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-12");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      const parsed = latexToDocument(source, fixture.settings);
      expect(parsed.document).toEqual(fixture.document);
      expect(parsed.settings.figureCaptionPosition).toBe("top");
      expect(parsed.settings.tableCaptionPosition).toBe("bottom");
      // The exporter's own \captionsetup lines never look hand-written.
      expect(parsed.settings.preamble).toBe("");
      // PAR-12 assertion: one captionsetup per moved class, and the caption
      // itself sits above the graphic and after the rows.
      expect(source.match(/\\captionsetup/g)).toHaveLength(2);
      expect(source).toContain("\\captionsetup[figure]{position=top}");
      expect(source).toContain("\\captionsetup[table]{position=bottom}");
      const figure = source.slice(source.indexOf("\\begin{figure}"), source.indexOf("\\end{figure}"));
      expect(figure.indexOf("\\caption{")).toBeLessThan(figure.indexOf("\\includegraphics"));
      const table = source.slice(source.indexOf("\\begin{table}"), source.indexOf("\\end{table}"));
      expect(table.indexOf("\\caption{")).toBeGreaterThan(table.indexOf("\\end{tabular}"));
      compileFixture("PAR-12");
    },
    120_000,
  );

  it.skipIf(!enabled)(
    "compiles the PAR-31 caption-number fixture with one renewcommand per class",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-31");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      const parsed = latexToDocument(source, fixture.settings);
      expect(parsed.document).toEqual(fixture.document);
      expect(parsed.settings.figureNumberFormat).toBe("upper-roman");
      expect(parsed.settings.figureNumberStart).toBe(4);
      expect(parsed.settings.tableNumberFormat).toBe("arabic");
      expect(parsed.settings.tableNumberStart).toBe(1);
      expect(parsed.settings.preamble).toBe("");
      // PAR-31 assertion: one \renewcommand per class whose format is not
      // arabic, carrying the chosen format.
      expect(source.match(/\\renewcommand\{\\the(?:figure|table)\}/g)).toEqual([
        "\\renewcommand{\\thefigure}",
      ]);
      expect(source).toContain("\\renewcommand{\\thefigure}{\\Roman{figure}}");
      expect(source).toContain("\\setcounter{figure}{3}");
      compileFixture("PAR-31");
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "prints figure IV with roman numbering while table numbering stays independent",
    () => {
      const { pdf } = compileFixture("PAR-31");
      const text = spawnSync("pdftotext", ["-layout", pdf, "-"], {
        encoding: "utf8",
      }).stdout;
      expect(text).toMatch(/\bFigure\s+IV\b/);
      expect(text).toMatch(/\bTable\s+1\b/);
      expect(text).not.toMatch(/\bFigure\s+(?:1|I|V|VI)\b/);
      expect(text).not.toMatch(/\bTable\s+[IVX]+\b/);
    },
    120_000,
  );

  function compileComparison(): { project: string; pdf: string; source: string } {
    const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-24");
    const clean = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
    const baseline = readFileSync(resolve(fixtureDirectory, "baseline.tex"), "utf8");
    const diff = latexDiff(baseline, clean);
    // Mirror the layout compare_project uses: document.tex at the project
    // root, the comparison under .sentence/review/, and Tectonic started from
    // the project root with the nested input path. Running the engine from the
    // review directory instead would hide a broken input path (the bug this
    // test exists to prevent).
    const project = resolve(testDirectory, "PAR-24-project");
    const review = resolve(project, ".sentence", "review");
    mkdirSync(review, { recursive: true });
    writeFileSync(resolve(project, "document.tex"), clean);
    writeFileSync(resolve(review, "diff.tex"), diff.source);
    const result = spawnSync(
      engine,
      [
        ".sentence/review/diff.tex",
        "--outdir",
        ".sentence/review",
        "--keep-logs",
        "--untrusted",
      ],
      {
        cwd: project,
        env: { ...process.env, TECTONIC_CACHE_DIR: cache },
        encoding: "utf8",
        timeout: 120_000,
      },
    );
    expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
    const pdf = resolve(review, "diff.pdf");
    expect(existsSync(pdf)).toBe(true);
    // The comparison is out-of-band: the clean source is byte-identical
    // after the run, and carries none of the markup.
    expect(readFileSync(resolve(project, "document.tex"), "utf8")).toBe(clean);
    expect(clean).not.toMatch(/\\DIF(?:add|del)\b/);
    return { project, pdf, source: diff.source };
  }

  it.skipIf(!enabled)(
    "compiles the PAR-24 clean fixture and its comparison",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-24");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      compileFixture("PAR-24");
      const comparison = compileComparison();
      expect(comparison.source).toContain("\\DIFadd{compared}");
      expect(comparison.source).toContain("\\DIFdel{baseline}");
    },
    120_000,
  );

  it.skipIf(!enabled)(
    "compiles the PAR-28 wrapped-figure fixture",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-28");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      // PAR-28 assertion: the toggle on carries the chosen side and width, and
      // the caption sits inside the float.
      expect(source).toContain("\\usepackage{wrapfig}");
      expect(source).toContain("\\begin{wrapfigure}{r}{0.4\\textwidth}");
      expect(source.indexOf("\\caption{")).toBeLessThan(source.indexOf("\\end{wrapfigure}"));
      const parsed = latexToDocument(source, fixture.settings).document;
      expect(parsed.content?.[1]?.attrs).toMatchObject({ wrap: "right", wrapWidth: 0.4 });
      compileFixture("PAR-28");
    },
    120_000,
  );

  it.skipIf(!enabled)(
    "compiles the PAR-42 special-character fixture with the documented sequences",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-42");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      // PAR-42 assertion: each special character maps to its documented
      // sequence, and a literal hyphen pair is guarded instead of becoming an
      // en dash ligature.
      expect(source).toContain(
        "PAR42 em---dash en--dash nb~gap hard\\mbox{-}hyphen soft\\-hyphen end.",
      );
      expect(source).toContain("em---dash");
      expect(source).toContain("en--dash");
      expect(source).toContain("nb~gap");
      expect(source).toContain("hard\\mbox{-}hyphen");
      expect(source).toContain("soft\\-hyphen");
      const { pdf } = compileFixture("PAR-42");
      if (hasPdftotext) {
        const text = spawnSync("pdftotext", [pdf, "-"], { encoding: "utf8" }).stdout;
        expect(text).toContain(
          "PAR42 em—dash en–dash nb gap hard-hyphen softhyphen end.",
        );
        // The real en dash compiles to one en-dash glyph, never two hyphens.
        expect(text).not.toContain("--");
      }
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "numbers a continued list 3 and 4 after an intervening paragraph",
    () => {
      const { pdf } = compileFixture("PAR-19");
      const layout = spawnSync("pdftotext", ["-layout", pdf, "-"], {
        encoding: "utf8",
      }).stdout;
      expect(layout.split("\f").filter((page) => page.trim()).length).toBe(1);
      // The second list continues the first one's counter instead of
      // restarting, so the paragraph between them does not print two "1."s.
      expect(layout).toMatch(/^\s*1\.\s+Alpha/m);
      expect(layout).toMatch(/^\s*2\.\s+Beta/m);
      expect(layout).toMatch(/^\s*3\.\s+Gamma/m);
      expect(layout).toMatch(/^\s*4\.\s+Delta/m);
      expect(layout).not.toMatch(/^\s*1\.\s+Gamma/m);
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "shows the insertion and the deletion in the comparison PDF",
    () => {
      const { pdf } = compileComparison();
      const layout = spawnSync("pdftotext", ["-layout", pdf, "-"], {
        encoding: "utf8",
      }).stdout;
      // Both the deleted baseline wording and the inserted current wording
      // reach the page: the markup renders instead of being dropped.
      expect(layout).toContain("baseline");
      expect(layout).toContain("compared");
      expect(layout).toContain("original");
      expect(layout).toContain("revised");
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "prints the PAR-12 figure caption above the picture and the table caption below the rows",
    () => {
      const { pdf } = compileFixture("PAR-12");
      const bbox = spawnSync("pdftotext", ["-bbox", pdf, "-"], {
        encoding: "utf8",
      }).stdout;
      // Words on the same page share a coordinate space, so compare the
      // caption with its own float body rather than across pages.
      const pages = bbox.split(/<page /).slice(1).map((page) =>
        [
          ...page.matchAll(
            /<word xMin="[\d.]+" yMin="([\d.]+)" xMax="[\d.]+" yMax="[\d.]+">([^<]*)<\/word>/g,
          ),
        ].map((match) => ({ text: match[2], y: Number(match[1]) })),
      );
      const locate = (text: string) => {
        for (const [index, words] of pages.entries()) {
          const word = words.find((candidate) => candidate.text === text);
          if (word) return { page: index, y: word.y };
        }
        return null;
      };
      const figureBody = locate("FIGUREBODY");
      const figureCaption = locate("CAPTIONTOP");
      expect(figureBody, "the included picture prints its body text").not.toBeNull();
      expect(figureCaption).not.toBeNull();
      expect(figureCaption?.page).toBe(figureBody?.page);
      expect(figureCaption?.y).toBeLessThan(figureBody?.y ?? 0);
      const rows = locate("BODYTABLE");
      const tableCaption = locate("CAPTIONBOTTOM");
      expect(rows).not.toBeNull();
      expect(tableCaption).not.toBeNull();
      expect(tableCaption?.page).toBe(rows?.page);
      expect(tableCaption?.y).toBeGreaterThan(rows?.y ?? 0);
    },
    120_000,
  );

  it.skipIf(!enabled)(
    "compiles a comparison whose heading and equation changed",
    () => {
      const current = [
        "\\documentclass{article}",
        "\\usepackage{amsmath}",
        "\\usepackage{ulem}",
        "\\begin{document}",
        "\\section{Background}",
        "\\begin{equation}",
        "x = 2",
        "\\end{equation}",
        "\\begin{tabular}{ll}",
        "A & C \\\\",
        "\\end{tabular}",
        "\\begin{enumerate}",
        "\\item One",
        "\\end{enumerate}",
        "\\end{document}",
      ].join("\n");
      const baseline = current
        .replace("\\section{Background}", "\\section{Introduction}")
        .replace("x = 2", "x = 1")
        .replace("A & C", "A & B")
        .replace(/enumerate/g, "itemize");
      const diff = latexDiff(baseline, current);
      // A sectioning command stays outside the markup; a maths token gets the
      // colour but not the text-mode strike-through.
      expect(diff.source).not.toContain("\\DIFadd{\\section");
      expect(diff.source).toContain("\\DIFdel{1}");
      expect(diff.source).toContain("\\DIFadd{2}");
      const project = resolve(testDirectory, "PAR-24-structural");
      const review = resolve(project, ".sentence", "review");
      mkdirSync(review, { recursive: true });
      writeFileSync(resolve(project, "document.tex"), current);
      writeFileSync(resolve(review, "diff.tex"), diff.source);
      const result = spawnSync(
        engine,
        [
          ".sentence/review/diff.tex",
          "--outdir",
          ".sentence/review",
          "--keep-logs",
          "--untrusted",
        ],
        {
          cwd: project,
          env: { ...process.env, TECTONIC_CACHE_DIR: cache },
          encoding: "utf8",
          timeout: 120_000,
        },
      );
      expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
      expect(existsSync(resolve(review, "diff.pdf"))).toBe(true);
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftohtml)(
    "paints insertions and deletions differently in the comparison PDF",
    () => {
      const { pdf } = compileComparison();
      const xml = spawnSync("pdftohtml", ["-xml", "-stdout", pdf], {
        encoding: "utf8",
      }).stdout;
      // latexdiff's palette: additions blue, deletions red (struck through).
      expect(xml).toContain('color="#0000ff"');
      expect(xml).toContain('color="#ff0000"');
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "sets body text beside the PAR-28 figure and back to the full measure",
    () => {
      const { pdf } = compileFixture("PAR-28");
      const bbox = spawnSync("pdftotext", ["-bbox", pdf, "-"], {
        encoding: "utf8",
      }).stdout;
      const page = bbox.split(/<page /).slice(1)[0];
      const width = Number(page.match(/width="([\d.]+)"/)?.[1]);
      const words = [
        ...page.matchAll(
          /<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g,
        ),
      ].map((match) => ({
        text: match[5],
        xMin: Number(match[1]),
        yMin: Number(match[2]),
        xMax: Number(match[3]),
        yMax: Number(match[4]),
      }));
      // Group into text lines; every word on a line shares its top edge.
      const lines = new Map<string, typeof words>();
      for (const word of words) {
        const key = word.yMin.toFixed(2);
        lines.set(key, [...(lines.get(key) ?? []), word]);
      }
      const captionWord = words.find((word) => word.text === "WrapProbe");
      expect(captionWord, "the fixture's caption is missing").toBeDefined();
      const captionLine = lines.get(captionWord!.yMin.toFixed(2)) ?? [];
      const captionXMin = Math.min(...captionLine.map((word) => word.xMin));
      // The float sits in the right wrap box: at least half the page wide.
      expect(captionXMin).toBeGreaterThan(width / 2);
      const textRight = width - 72; // A4 with the fixture's 1in margins.
      const beside = [...lines.values()].filter((line) => {
        const top = Math.min(...line.map((word) => word.yMin));
        const bottom = Math.max(...line.map((word) => word.yMax));
        const right = Math.max(...line.map((word) => word.xMax));
        // Body lines above the caption that stop at the wrap box are text
        // sharing the figure's vertical band, not text printed past it.
        return bottom < captionWord!.yMin && right < captionXMin - 5;
      });
      expect(beside.length).toBeGreaterThanOrEqual(8);
      const bandTop = Math.min(...beside.map((line) => Math.min(...line.map((word) => word.yMin))));
      // The wrapped lines span more than a picture's height, so they are
      // genuinely running beside the figure rather than one accidental line.
      expect(captionWord!.yMin - bandTop).toBeGreaterThan(100);
      // At least one body line sits in the same vertical band as the caption
      // and stops at the wrap box: text and figure share the band.
      const captionBottom = Math.max(...captionLine.map((word) => word.yMax));
      const sharesBand = [...lines.values()].some((line) => {
        const top = Math.min(...line.map((word) => word.yMin));
        const bottom = Math.max(...line.map((word) => word.yMax));
        return top < captionBottom && bottom > captionWord!.yMin &&
          Math.max(...line.map((word) => word.xMax)) < captionXMin - 5;
      });
      expect(sharesBand).toBe(true);
      // Reflow starts at the ordinary left margin.
      for (const line of beside) {
        expect(Math.min(...line.map((word) => word.xMin))).toBeLessThan(95);
      }
      // Below the float the paragraph returns to the full text measure.
      const released = [...lines.values()].find((line) => {
        const top = Math.min(...line.map((word) => word.yMin));
        return top > captionWord!.yMax && top < captionWord!.yMax + 200 &&
          Math.max(...line.map((word) => word.xMax)) > textRight - 5;
      });
      expect(released, "the paragraph never returns to the full measure").toBeDefined();
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "keeps a lettered list past z compilable",
    () => {
      const directory = resolve(testDirectory, "PAR-20-overflow");
      mkdirSync(directory, { recursive: true });
      mkdirSync(cache, { recursive: true });
      const items: DocumentNode[] = Array.from({ length: 27 }, (_, index) => ({
        type: "listItem",
        content: [
          { type: "paragraph", content: [{ type: "text", text: `item ${index + 1}` }] },
        ],
      }));
      const document: SentenceDocument = {
        type: "doc",
        content: [
          {
            type: "orderedList",
            attrs: { numberFormat: "lower-alpha" },
            content: items,
          },
        ],
      };
      const latex = documentToLatex(document, DEFAULT_SETTINGS);
      // The chosen label is still \alph*, so the safeguard has to carry the
      // list past z instead of leaving "Counter too large".
      expect(latex).toContain("\\begin{enumerate}[label=\\alph*.]");
      expect(latex).toContain("\\renewcommand{\\@alph}");
      writeFileSync(resolve(directory, "document.tex"), latex);
      const result = spawnSync(
        engine,
        ["document.tex", "--outdir", directory, "--untrusted"],
        {
          cwd: directory,
          env: { ...process.env, TECTONIC_CACHE_DIR: cache },
          encoding: "utf8",
          timeout: 120_000,
        },
      );
      expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "prints the chosen number format in the PAR-20 fixture",
    () => {
      const { pdf } = compileFixture("PAR-20");
      const text = spawnSync("pdftotext", ["-layout", pdf, "-"], {
        encoding: "utf8",
      }).stdout;
      // The chosen glyph and format reach the page: a filled square bullet,
      // a. and b. rather than the default disc and 1. and 2.
      expect(text).toContain("■");
      expect(text).toMatch(/\ba\.\s+Alpha number one\./);
      expect(text).toMatch(/\bb\.\s+Alpha number two\./);
      expect(text).not.toMatch(/\b1\.\s+Alpha number one\./);
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "balances the columns on the last page of the two-column fixture",
    () => {
      const { pdf } = compileFixture("PAR-05");
      const bbox = spawnSync("pdftotext", ["-bbox", pdf, "-"], {
        encoding: "utf8",
      }).stdout;
      const pages = bbox.split(/<page /).slice(1);
      expect(pages.length).toBe(1);
      const page = pages[0];
      const width = Number(page.match(/width="([\d.]+)"/)?.[1]);
      const height = Number(page.match(/height="([\d.]+)"/)?.[1]);
      const words = [
        ...page.matchAll(
          /<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">[^<]*<\/word>/g,
        ),
      ]
        .map((match) => ({ x: Number(match[1]), bottom: Number(match[4]) }))
        // The footer page number sits below the text block: it is not a column.
        .filter((word) => word.bottom < height - 50);
      const left = words.filter((word) => word.x < width / 2);
      const right = words.filter((word) => word.x >= width / 2);
      // Both columns carry text, so the page really is two columns wide.
      expect(left.length).toBeGreaterThan(50);
      expect(right.length).toBeGreaterThan(50);
      const bottom = (column: typeof words) =>
        Math.max(...column.map((word) => word.bottom));
      // "Balanced within one line": an 11pt line is ~13.6pt, so the columns may
      // differ by at most one baseline.
      expect(Math.abs(bottom(left) - bottom(right))).toBeLessThanOrEqual(14);
    },
    120_000,
  );

  it.skipIf(!enabled)(
    "compiles the PAR-21 hyphenation-off fixture",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-21");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      // PAR-21 assertion: the penalty lines and no microtype when hyphenation
      // is off; ragged right where the justification setting asks for it.
      expect(source).toContain("\\hyphenpenalty=10000");
      expect(source).toContain("\\exhyphenpenalty=10000");
      expect(source).not.toContain("\\usepackage{microtype}");
      expect(source).toContain("\\raggedright");
      const parsed = latexToDocument(source, DEFAULT_SETTINGS);
      expect(parsed.settings.hyphenation).toBe("none");
      expect(parsed.settings.justification).toBe("left");
      compileFixture("PAR-21");
    },
    120_000,
  );

  it.skipIf(!enabled)(
    "compiles the PAR-11 endnotes fixture with one notes block at the end",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-11");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      // PAR-11 assertion: \endnote at each anchor, one \theendnotes before
      // \end{document}, and no note ever written as a \footnote.
      const body = source.slice(source.indexOf("\\begin{document}"));
      expect(body.match(/\\endnote\{/g)).toHaveLength(2);
      expect(body.match(/\\theendnotes/g)).toHaveLength(1);
      expect(body.indexOf("\\theendnotes")).toBeGreaterThan(
        body.indexOf("\\endnote{ENDNOTE-SECOND"),
      );
      expect(body.indexOf("\\theendnotes")).toBeLessThan(
        body.indexOf("\\end{document}"),
      );
      expect(body).not.toContain("\\footnote");
      compileFixture("PAR-11");
    },
    120_000,
  );

  it.skipIf(!enabled)(
    "compiles the PAR-34 converted-endnotes fixture with one notes block at the end",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-34");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      // PAR-34 assertion: the three footnotes became \endnote anchors, no
      // \footnote remains, and exactly one \theendnotes prints them at the end.
      const body = source.slice(source.indexOf("\\begin{document}"));
      expect(body.match(/\\endnote\{/g)).toHaveLength(3);
      expect(body.match(/\\theendnotes/g)).toHaveLength(1);
      expect(body).not.toContain("\\footnote");
      expect(body.indexOf("\\theendnotes")).toBeGreaterThan(
        body.indexOf("\\endnote{PAR34 note gamma.}"),
      );
      expect(body.indexOf("\\theendnotes")).toBeLessThan(
        body.indexOf("\\end{document}"),
      );
      compileFixture("PAR-34");
    },
    120_000,
  );

  it.skipIf(!enabled)(
    "compiles the PAR-14 list fixture with one command per list",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-14");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, { ...fixture.settings }).document).toEqual(
        fixture.document,
      );
      // PAR-14 assertion: one list command per enabled list, after the contents.
      const contents = source.indexOf("\\tableofcontents");
      const figures = source.indexOf("\\listoffigures");
      const tables = source.indexOf("\\listoftables");
      expect(contents).toBeGreaterThanOrEqual(0);
      expect(source.match(/\\listoffigures/g)).toHaveLength(1);
      expect(source.match(/\\listoftables/g)).toHaveLength(1);
      expect(figures).toBeGreaterThan(contents);
      expect(tables).toBeGreaterThan(figures);
      compileFixture("PAR-14");
    },
    120_000,
  );

  it.skipIf(!enabled)(
    "compiles the PAR-15 column-width fixture with tabularx",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-15");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      // PAR-15 assertion: a tabularx target width and exactly one spec per
      // column.
      expect(source).toContain("\\begin{tabularx}{\\textwidth}");
      expect(source).toContain("\\usepackage{tabularx}");
      const spec = source.match(/\\begin\{tabularx\}\{\\textwidth\}\{(.+)\}$/m)?.[1] ?? "";
      expect(columnSpecCount(spec)).toBe(2);
      // The generated tabularx spec is the model's own form, not a
      // hand-written column specification an Apply would have to warn about.
      expect(unrepresentableLatexFeatures(source)).toEqual([]);
      compileFixture("PAR-15");
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "keeps the hyphenation-off fixture's long word whole",
    () => {
      const { pdf } = compileFixture("PAR-21");
      const text = spawnSync("pdftotext", [pdf, "-"], { encoding: "utf8" }).stdout;
      // The probe is wider than the text block, so a hyphenated break is the
      // only way it could fit; with the penalty set, the whole token survives.
      const longWord = "electroencephalographically".repeat(4);
      expect(text).toContain(longWord);
    },
    120_000,
  );

  it.skipIf(!enabled)(
    "compiles the PAR-47 document language fixture",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-47");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      // PAR-47 assertion: the babel option equals the chosen language and
      // automatic hyphenation stays on, following that language.
      expect(source).toContain("\\usepackage[german]{babel}");
      expect(source).toContain("\\usepackage{microtype}");
      const parsed = latexToDocument(source, fixture.settings);
      expect(parsed.settings.language).toBe("german");
      expect(parsed.settings.preamble).toBe("");
      expect(documentToLatex(parsed.document, parsed.settings)).toBe(source);
      compileFixture("PAR-47");
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "hyphenates German words in the PAR-47 fixture's PDF",
    () => {
      const { pdf } = compileFixture("PAR-47");
      const layout = spawnSync("pdftotext", ["-layout", pdf, "-"], {
        encoding: "utf8",
      }).stdout;
      // German babel patterns split this compound at its syllable boundaries;
      // under the class-default English patterns the word stays whole.
      expect(layout).toMatch(/Rindfleischetikettierungs-\s*\n/);
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "prints the PAR-11 note text after the body, not as a footnote",
    () => {
      const { pdf } = compileFixture("PAR-11");
      const layout = spawnSync("pdftotext", ["-layout", pdf, "-"], {
        encoding: "utf8",
      }).stdout;
      const bodyEnd = layout.indexOf("ENDBODY the second claim.");
      const firstNote = layout.indexOf("ENDNOTE-FIRST the first note.");
      const secondNote = layout.indexOf("ENDNOTE-SECOND the second note.");
      expect(bodyEnd).toBeGreaterThanOrEqual(0);
      // The notes are printed at the document end, after the last body line and
      // in the order of their anchors.
      expect(firstNote).toBeGreaterThan(bodyEnd);
      expect(secondNote).toBeGreaterThan(firstNote);
      expect(layout.match(/ENDNOTE-FIRST the first note\./g)).toHaveLength(1);
      expect(layout.match(/ENDNOTE-SECOND the second note\./g)).toHaveLength(1);
      expect(layout).toContain("Notes");
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "prints the PAR-34 converted footnotes after the body at the document end",
    () => {
      const { pdf } = compileFixture("PAR-34");
      const layout = spawnSync("pdftotext", ["-layout", pdf, "-"], {
        encoding: "utf8",
      }).stdout;
      const bodyEnd = Math.max(
        layout.indexOf("PAR34 body one."),
        layout.indexOf("PAR34 body two."),
        layout.indexOf("PAR34 body three."),
      );
      const notes = [
        "PAR34 note alpha.",
        "PAR34 note beta.",
        "PAR34 note gamma.",
      ].map((note) => layout.indexOf(note));
      expect(bodyEnd).toBeGreaterThanOrEqual(0);
      // All three converted notes print at the end, after the body, in anchor
      // order and exactly once each.
      for (const index of notes) expect(index).toBeGreaterThan(bodyEnd);
      expect(notes).toEqual([...notes].sort((left, right) => left - right));
      expect(layout.match(/PAR34 note alpha\./g)).toHaveLength(1);
      expect(layout.match(/PAR34 note beta\./g)).toHaveLength(1);
      expect(layout.match(/PAR34 note gamma\./g)).toHaveLength(1);
      expect(layout).toContain("Notes");
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "lists every figure and table with page numbers resolved on the second compile",
    () => {
      // The first compile writes the .lof/.lot, the second one prints them with
      // their page numbers: the acceptance line asks for the second PDF.
      compileFixture("PAR-14", ["--keep-intermediates"]);
      const { pdf } = compileFixture("PAR-14", ["--keep-intermediates"]);
      const fixture = JSON.parse(
        readFileSync(
          resolve(workspace, "qa", "fixtures", "PAR-14", "sentence.json"),
          "utf8",
        ),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      const captioned = (node: DocumentNode) => {
        const caption = node.attrs?.caption;
        return typeof caption === "string" && caption.trim() !== "";
      };
      const figureCount = fixture.document.content.filter(
        (node) => node.type === "image" && captioned(node),
      ).length;
      const tableCount = fixture.document.content.filter(
        (node) => node.type === "table" && captioned(node),
      ).length;
      expect(figureCount).toBe(2);
      expect(tableCount).toBe(1);

      const layout = spawnSync("pdftotext", ["-layout", pdf, "-"], {
        encoding: "utf8",
      }).stdout;
      // The lists print between the contents and the body: slice each one out
      // and keep the entry lines, which end in their page number after the
      // leader dots. The heading that follows the slice leaves its section
      // number at the cut, so only the entry shape counts as an entry.
      const listEntries = (heading: string, next: string): string[] => {
        const from = layout.indexOf(heading);
        const to = layout.indexOf(next, from + heading.length);
        expect(from).toBeGreaterThanOrEqual(0);
        expect(to).toBeGreaterThan(from);
        return layout
          .slice(from + heading.length, to)
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => /^\d+\s+\S.*\.\s*\d+$/.test(line));
      };
      const figures = listEntries("List of Figures", "List of Tables");
      const tables = listEntries("List of Tables", "Results");
      // Entry count equals figure/table count.
      expect(figures).toHaveLength(figureCount);
      expect(tables).toHaveLength(tableCount);
      // Every entry ends with a resolved page number, never a "??".
      for (const line of [...figures, ...tables]) {
        expect(line).not.toContain("??");
        expect(line).toMatch(/\.\s*\d+$/);
      }
      expect(figures[0]).toContain("FIGURE ALPHA");
      expect(figures[1]).toContain("FIGURE BETA");
      expect(tables[0]).toContain("TABLE GAMMA");
      // Each caption prints once in its list and once under its float.
      expect(layout.match(/FIGURE ALPHA/g)).toHaveLength(2);
      expect(layout.match(/FIGURE BETA/g)).toHaveLength(2);
      expect(layout.match(/TABLE GAMMA/g)).toHaveLength(2);
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "measures the PAR-15 columns at 40 and 60 percent of the text width",
    () => {
      const { pdf } = compileFixture("PAR-15");
      const bbox = spawnSync("pdftotext", ["-bbox", pdf, "-"], { encoding: "utf8" }).stdout;
      const page = bbox.split(/<page /)[1] ?? "";
      const pageWidth = Number(page.match(/width="([\d.]+)"/)?.[1]);
      const wordX = (text: string) => {
        const match = page.match(new RegExp(`<word xMin="([\\d.]+)"[^>]*>${text}</word>`));
        return match ? Number(match[1]) : Number.NaN;
      };
      const left = wordX("LEFTA");
      const right = wordX("RIGHTB");
      expect(left).toBeGreaterThan(0);
      expect(right).toBeGreaterThan(left);
      // The table spans the text block (A4 with one-inch margins) and each
      // column pads its content with 6pt of \tabcolsep on both sides, so the
      // first column's share is the distance between the two content starts
      // with two paddings removed.
      const textWidth = pageWidth - 2 * 72;
      const tabcolsep = 6;
      const firstShare = (right - left - 2 * tabcolsep) / (textWidth - 4 * tabcolsep);
      expect(firstShare).toBeGreaterThan(0.38);
      expect(firstShare).toBeLessThan(0.42);
      expect(1 - firstShare).toBeGreaterThan(0.58);
      expect(1 - firstShare).toBeLessThan(0.62);
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "fills the left column before the column break",
    () => {
      const { pdf } = compileFixture("PAR-04");
      const layout = spawnSync("pdftotext", ["-layout", pdf, "-"], {
        encoding: "utf8",
      }).stdout;
      // A column break keeps the text on one sheet: the next column, not a new
      // page.
      expect(layout.split("\f").filter((page) => page.trim()).length).toBe(1);
      const leftStart = layout.indexOf("LEFTMARK");
      const rightStart = layout.indexOf("RIGHTMARK");
      const leftEnd = layout.indexOf("LEFTEND");
      expect(leftStart).toBeGreaterThanOrEqual(0);
      // Reading order in -layout is per physical line, left column first: the
      // post-break text appears before the pre-break text's last line because
      // the left column kept filling while the right column started at the top.
      expect(rightStart).toBeGreaterThan(leftStart);
      expect(leftEnd).toBeGreaterThan(rightStart);
      const lines = layout.split(/\r?\n/);
      const rightLine = lines.findIndex((line) => line.includes("RIGHTMARK"));
      const leftEndLine = lines.findIndex((line) => line.includes("LEFTEND"));
      expect(rightLine).toBeLessThanOrEqual(1);
      expect(leftEndLine - rightLine).toBeGreaterThan(20);
      const sharedLine = lines[rightLine];
      expect(sharedLine.indexOf("RIGHTMARK")).toBeGreaterThan(
        sharedLine.indexOf("LEFTMARK") + 20,
      );
    },
    120_000,
  );

  it.skipIf(!enabled)(
    "compiles the PAR-06 gallery fixture and its PDF outline",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-06");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      // The style -> command map is total over the gallery, and every entry is
      // the exact spelling the fixture carries.
      expect(Object.keys(STYLE_LATEX).sort()).toEqual(
        PARAGRAPH_STYLES.map((style) => style.key).sort(),
      );
      for (const style of PARAGRAPH_STYLES) {
        if (style.key === "normal") continue;
        expect(source).toContain(STYLE_LATEX[style.key]);
      }
      // No direct size or face override stands in for a style.
      const body = source.slice(source.indexOf("\\begin{document}"));
      expect(body).not.toMatch(
        /\\(?:fontsize|tiny|scriptsize|footnotesize|small|normalsize|large|Large|LARGE|huge|Huge)\b/,
      );
      expect(body).not.toMatch(
        /\\(?:textbf|textit|emph|textsf|texttt|rmfamily|sffamily|ttfamily)\b/,
      );
      const { directory, pdf } = compileFixture("PAR-06", true);
      // The PDF outline holds the three headings and nothing the other styles
      // print. The titles live in an object stream, hence the inflate.
      const titles = pdfOutlineTitles(pdf);
      expect(titles).toHaveLength(3);
      expect(titles.sort()).toEqual(["Heading one", "Heading three", "Heading two"]);
      expect(titles).not.toContain("Quoted line.");
      expect(titles).not.toContain("Captioned line.");
      // hyperref's bookmark data, which xdvipdfmx embeds in the PDF, carries
      // the nesting: section, subsection, subsubsection.
      const outline = readFileSync(resolve(directory, "document.out"), "utf8");
      const levels = outline
        .split(/\r?\n/)
        .filter((line) => line.startsWith("\\BOOKMARK"))
        .map((line) => line.match(/^\\BOOKMARK \[(\d+)\]/)?.[1]);
      expect(levels).toEqual(["1", "2", "3"]);
    },
    120_000,
  );

  it.skipIf(!enabled)(
    "compiles the PAR-18 figure fixture with an in-line placement and width",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-18");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      // PAR-18 assertion: float placement option and width fraction present.
      expect(source).toContain("\\begin{figure}[H]");
      expect(source).toContain("width=0.5\\textwidth");
      expect(source).toContain("\\usepackage{float}");
      compileFixture("PAR-18");
    },
    120_000,
  );

  it.skipIf(!enabled)(
    "compiles the PAR-09 drop-cap fixture with lettrine",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-09");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      // PAR-09 assertion: lettrine carries the configured line count.
      expect(source).toContain("\\usepackage{lettrine}");
      expect(source).toContain("\\lettrine[lines=3]{L}{arge}");
      compileFixture("PAR-09");
    },
    120_000,
  );

  it.skipIf(!enabled)(
    "compiles the PAR-10 text-effects fixture with one command per effect",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-10");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      const body = source.slice(source.indexOf("\\begin{document}"));
      expect(body).toContain("\\textsc{Sentence}");
      expect(body).toContain("\\MakeUppercase{sentence}");
      expect(body).toContain("\\textls{Sentence}");
      compileFixture("PAR-10");
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftoppm)(
    "recolours a shaded paragraph when the sentencebox token changes",
    () => {
      const source = readFileSync(
        resolve(workspace, "qa", "fixtures", "PAR-08", "document.tex"),
        "utf8",
      );
      const shaded = compileSource("PAR-08-token-default", source);
      // 0.93 grey (237) fills the shaded paragraph; nothing on an unshaded
      // page prints that value with antialiasing off.
      expect(grayPixelCount(shaded.pdf, 237)).toBeGreaterThan(4000);

      // The body names the token, so changing only its definition recolours
      // the paragraph without touching the environment or the text.
      const recoloured = source.replace(
        "\\providecolor{sentenceShade}{gray}{0.93}",
        "\\providecolor{sentenceShade}{gray}{0.75}",
      );
      expect(recoloured).not.toBe(source);
      const recolouredBox = compileSource("PAR-08-token-recoloured", recoloured);
      expect(grayPixelCount(recolouredBox.pdf, 191)).toBeGreaterThan(4000);
      expect(grayPixelCount(recolouredBox.pdf, 237)).toBe(0);
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftoppm)(
    "tints every page of the PAR-45 fixture, clears to white and recolours by token",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-45");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      expect((source.match(/\\pagecolor(?![a-zA-Z])/g) ?? []).length).toBe(1);
      expect(source).toContain("\\pagecolor{canvas}");
      const bodyOf = (tex: string) => tex.slice(tex.indexOf("\\begin{document}"));

      const parsePages = (name: string, pdf: string) => {
        const output = resolve(testDirectory, name);
        const raster = spawnSync(
          "pdftoppm",
          ["-r", "72", "-gray", "-aa", "no", pdf, output],
          { encoding: "utf8" },
        );
        expect(raster.status, raster.stderr).toBe(0);
        return [readGrayPgm(`${output}-1.pgm`), readGrayPgm(`${output}-2.pgm`)];
      };
      const cornerMean = (page: ReturnType<typeof readGrayPgm>) => {
        let total = 0;
        let count = 0;
        for (let y = 5; y < 30; y += 1) {
          for (let x = 5; x < 30; x += 1) {
            total += page.pixel(x, y);
            count += 1;
          }
        }
        return total / count;
      };

      // The PAR-45 fixture spans two pages, and canvas (#e6e6e6) is grey 230:
      // both pages carry the tint.
      const tinted = compileFixture("PAR-45");
      const [tintedFirst, tintedSecond] = parsePages("PAR-45-pages", tinted.pdf);
      expect(cornerMean(tintedFirst)).toBeGreaterThan(225);
      expect(cornerMean(tintedFirst)).toBeLessThan(235);
      expect(cornerMean(tintedSecond)).toBeGreaterThan(225);
      expect(cornerMean(tintedSecond)).toBeLessThan(235);

      // Clearing returns white pages, and the body is untouched by the change.
      const clearedSource = documentToLatex(fixture.document, {
        ...fixture.settings,
        pageColor: "default",
      });
      expect(clearedSource).not.toContain("\\pagecolor");
      expect(clearedSource).not.toContain("xcolor");
      expect(bodyOf(clearedSource)).toBe(bodyOf(source));
      const cleared = compileSource("PAR-45-cleared", clearedSource);
      const [clearedFirst, clearedSecond] = parsePages("PAR-45-cleared-pages", cleared.pdf);
      expect(cornerMean(clearedFirst)).toBeGreaterThan(250);
      expect(cornerMean(clearedSecond)).toBeGreaterThan(250);

      // Changing the token recolours the pages without touching the body.
      const recolouredSource = documentToLatex(fixture.document, {
        ...fixture.settings,
        pageColor: "accent",
      });
      expect(recolouredSource).toContain("\\pagecolor{accent}");
      expect(recolouredSource).not.toContain("\\pagecolor{canvas}");
      expect(bodyOf(recolouredSource)).toBe(bodyOf(source));
      const recoloured = compileSource("PAR-45-recoloured", recolouredSource);
      const [recolouredFirst, recolouredSecond] = parsePages(
        "PAR-45-recoloured-pages",
        recoloured.pdf,
      );
      expect(cornerMean(recolouredFirst)).toBeLessThan(150);
      expect(cornerMean(recolouredSecond)).toBeLessThan(150);
    },
    120_000,
  );

  it.skipIf(!enabled)(
    "compiles the PAR-16 merged-cells fixture with multirow",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-16");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      // PAR-16 assertion: one span command per merged cell in the visual model.
      const body = source.slice(source.indexOf("\\begin{document}"));
      expect(body.match(/\\multirow\{2\}\{\*\}/g)).toHaveLength(1);
      expect(body.match(/\\multicolumn\{2\}/g)).toHaveLength(1);
      expect(source).toContain("\\usepackage{multirow}");
      compileFixture("PAR-16");
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "prints the quote and the caption of the PAR-06 fixture",
    () => {
      const { pdf } = compileFixture("PAR-06");
      const layout = spawnSync("pdftotext", ["-layout", pdf, "-"], {
        encoding: "utf8",
      }).stdout;
      expect(layout).toContain("Quoted line.");
      expect(layout).toContain("Figure 1: Captioned line.");
      for (const heading of ["Heading one", "Heading two", "Heading three"]) {
        expect(layout).toContain(heading);
      }
    },
    120_000,
  );

  it.skipIf(!enabled)(
    "compiles the PAR-02 first-page and odd/even header fixture",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-02");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      // PAR-02 assertion: twoside only with odd/even headers, no bare centered
      // header beside the outer-edge one.
      expect(source).toContain("\\documentclass[11pt,a4paper,twoside]{article}");
      expect(source).toContain("\\fancypagestyle{first}");
      expect(source).toContain("\\thispagestyle{first}");
      expect(source).toContain("\\fancyhead[LE,RO]{RUNNINGHEAD}");
      expect(source).not.toContain("\\fancyhead[C]");
      compileFixture("PAR-02");
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "keeps the header off page 1 and on the left of the even page",
    () => {
      const { pdf } = compileFixture("PAR-02");
      const bbox = spawnSync("pdftotext", ["-bbox", pdf, "-"], {
        encoding: "utf8",
      }).stdout;
      const pages = bbox.split(/<page /).slice(1);
      expect(pages.length).toBeGreaterThanOrEqual(2);
      const words = (page: string) =>
        [
          ...page.matchAll(
            /<word xMin="([\d.]+)"[^>]*>([^<]*)<\/word>/g,
          ),
        ].map((match) => ({ x: Number(match[1]), text: match[2] }));
      const first = words(pages[0]);
      const second = words(pages[1]);
      // Page 1 is the document's first page and page 2 the one after the
      // break, so a header found on page 1 would be the same running head.
      expect(first.map((word) => word.text).join(" ")).toContain("First page text.");
      expect(second.map((word) => word.text).join(" ")).toContain("Second page text.");
      expect(first.some((word) => word.text === "RUNNINGHEAD")).toBe(false);
      expect(second.some((word) => word.text === "RUNNINGHEAD")).toBe(true);
      // Page 2 is even, so it is a left page in twoside: \fancyhead[LE] sets
      // the header at the left margin, well inside the left half of the sheet.
      const width = Number(pages[1].match(/width="([\d.]+)"/)?.[1]);
      const head = second.find((word) => word.text === "RUNNINGHEAD");
      expect(head).toBeDefined();
      expect(head!.x).toBeLessThan(width / 2);
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "lowers the first glyph of the PAR-09 fixture over three baselines",
    () => {
      const { pdf } = compileFixture("PAR-09");
      const bbox = spawnSync("pdftotext", ["-bbox", pdf, "-"], {
        encoding: "utf8",
      }).stdout;
      const pages = bbox.split(/<page /).slice(1);
      expect(pages.length).toBe(1);
      const page = pages[0];
      const height = Number(page.match(/height="([\d.]+)"/)?.[1]);
      const words = [
        ...page.matchAll(
          /<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g,
        ),
      ]
        .map((match) => ({
          text: match[5],
          top: Number(match[2]),
          bottom: Number(match[4]),
          height: Number(match[4]) - Number(match[2]),
        }))
        // The footer page number sits below the text block: it is not a line.
        .filter((word) => word.bottom < height - 50);
      // The drop cap is far taller than any body word.
      const cap = words.reduce((tallest, word) =>
        word.height > tallest.height ? word : tallest,
      );
      expect(cap.text.startsWith("L")).toBe(true);
      const body = words.filter((word) => word !== cap);
      const heights = body.map((word) => word.height).sort((a, b) => a - b);
      const bodyHeight = heights[Math.floor(heights.length / 2)];
      // Three lines of body text need more than two lines' worth of glyph.
      expect(cap.height).toBeGreaterThan(3 * bodyHeight);
      // Distinct baselines of the paragraph, in reading order.
      const baselines: number[] = [];
      for (const bottom of body.map((word) => word.bottom).sort((a, b) => a - b)) {
        if (baselines.length === 0 || bottom - baselines[baselines.length - 1] > 2) {
          baselines.push(bottom);
        }
      }
      expect(baselines.length).toBeGreaterThanOrEqual(4);
      const lineHeight = baselines[1] - baselines[0];
      // The cap's own baseline is two body baselines below the first line and
      // above the fourth, so the first glyph spans exactly the three indented
      // lines: lettrine's lines=3, seen in the PDF.
      expect(cap.bottom - baselines[0]).toBeGreaterThan(2 * lineHeight);
      expect(cap.bottom - baselines[0]).toBeLessThan(3 * lineHeight);
      expect(baselines.filter((baseline) => baseline < cap.bottom)).toHaveLength(3);
      expect(cap.top).toBeLessThan(baselines[0]);
    },
    120_000,
  );

  it.skipIf(!enabled)(
    "compiles the PAR-22 line-number fixture with per-section restarts",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-22");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      // PAR-22 assertion: every section boundary resets the count.
      expect(source).toContain("\\usepackage{lineno}\\linenumbers*");
      expect(
        source
          .slice(source.indexOf("\\begin{document}"))
          .match(/\\linenumbers\*\n\n\\section\{/g),
      ).toHaveLength(2);
      compileFixture("PAR-22");
    },
    120_000,
  );

  it.skipIf(!enabled)(
    "compiles the PAR-17 table design fixture with weighted rules and a shaded header",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-17");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), { encoding: "utf8" }),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      // PAR-17 assertion: the model picks the rules, and \rowcolor is written
      // only for the shaded header row.
      expect(source).toContain("\\begin{tabular}{ll}\n\\toprule");
      expect(source).toContain("\\midrule\nalpha & 1 \\\\");
      expect(source).toContain("\\bottomrule\n\\end{tabular}");
      expect(source.match(/\\rowcolor\{sentenceTableHeader\}/g)).toHaveLength(1);
      expect(source).toContain("\\rowcolor{sentenceTableHeader} Name & Value \\\\");
      compileFixture("PAR-17");
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "restarts line numbers at 1 on the second section",
    () => {
      const { pdf } = compileFixture("PAR-22");
      const layout = spawnSync("pdftotext", ["-layout", pdf, "-"], {
        encoding: "utf8",
      }).stdout;
      const pages = layout.split("\f").filter((page) => page.trim());
      expect(pages).toHaveLength(1);
      // One physical line per paragraph: line number, then the text. The
      // heading of each section prints 1 beside it, so section 2 restarts.
      const lines = pages[0]
        .split(/\r?\n/)
        .map((line) => line.replace(/\s+/g, " ").trim())
        .filter(Boolean);
      expect(lines.find((line) => line.endsWith("First"))).toBe("1 1 First");
      expect(lines.find((line) => line.endsWith("Second"))).toBe("1 2 Second");
      // The section's own text continues from 2 rather than from the count the
      // previous section left behind.
      expect(lines.find((line) => line.endsWith("Alpha one."))).toBe(
        "2 Alpha one.",
      );
      expect(lines.find((line) => line.endsWith("Beta one."))).toBe(
        "2 Beta one.",
      );
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext || !hasPdffonts)(
    "prints the three PAR-10 effects with the expected glyph case",
    () => {
      const { pdf } = compileFixture("PAR-10");
      const layout = spawnSync("pdftotext", ["-layout", pdf, "-"], {
        encoding: "utf8",
      }).stdout;
      // \MakeUppercase turns the lower-case source word into capitals.
      expect(layout).toContain("All caps SENTENCE.");
      expect(layout).toContain("Plain Sentence.");
      // \textsc sets the run in capitals too, but at x-height. pdftotext maps
      // the small-cap glyphs back to lower-case characters, so the embedded
      // face is the proof that the glyph case really changed.
      const fonts = spawnSync("pdffonts", [pdf], { encoding: "utf8" }).stdout;
      expect(fonts).toContain("LMRomanCaps10");
      // \textls widens the same word: the tracked run measures longer than the
      // plain one by more than a rounding error.
      const bbox = spawnSync("pdftotext", ["-bbox", pdf, "-"], {
        encoding: "utf8",
      }).stdout;
      const words = [
        ...bbox.matchAll(
          /<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g,
        ),
      ].map((match) => ({
        xMin: Number(match[1]),
        yMin: Number(match[2]),
        xMax: Number(match[3]),
        text: match[5],
      }));
      const textAfter = (label: string) => {
        const anchor = words.find((word) => word.text === label);
        expect(anchor, `label ${label} in the PDF`).toBeDefined();
        return words.filter(
          (word) => Math.abs(word.yMin - (anchor?.yMin ?? 0)) < 1 && word.xMin > (anchor?.xMax ?? 0),
        );
      };
      const span = (line: typeof words) =>
        Math.max(...line.map((word) => word.xMax)) - Math.min(...line.map((word) => word.xMin));
      expect(span(textAfter("Spaced"))).toBeGreaterThan(span(textAfter("Plain")) + 2);
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "keeps every line of a long shaded paragraph and its first-line indent",
    () => {
      const sentence =
        "The quick brown fox jumps over the lazy dog and keeps running across the shaded page. ";
      const source = documentToLatex(
        {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: "Normal paragraph before the box." }],
            },
            {
              type: "paragraph",
              attrs: { shaded: true },
              content: [
                { type: "text", text: `Shaded ${sentence.repeat(90)}LASTLINEBOX` },
              ],
            },
          ],
        },
        { ...DEFAULT_SETTINGS, title: "" },
      );
      const { pdf } = compileSource("PAR-08-long", source);
      const text = spawnSync("pdftotext", [pdf, "-"], { encoding: "utf8" }).stdout;
      // The box splits across pages instead of clipping its tail.
      expect(text).toContain("LASTLINEBOX");

      const bbox = spawnSync("pdftotext", ["-bbox", pdf, "-"], {
        encoding: "utf8",
      }).stdout;
      const xOf = (word: string) => {
        const match = bbox.match(
          new RegExp(`<word xMin="([\\d.]+)"[^>]*>${word}</word>`),
        );
        return match ? Number(match[1]) : Number.NaN;
      };
      // The shaded paragraph keeps the class's 1.5em first-line indent; the
      // frame adds only its own padding (fboxsep + fboxrule, about 3.4pt).
      const normal = xOf("Normal");
      const shaded = xOf("Shaded");
      expect(normal).toBeGreaterThan(0);
      expect(shaded - normal).toBeGreaterThan(2);
      expect(shaded - normal).toBeLessThan(6);
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "centres the PAR-16 merged cell across the rows it covers",
    () => {
      const { pdf } = compileFixture("PAR-16");
      const bbox = spawnSync("pdftotext", ["-bbox", pdf, "-"], {
        encoding: "utf8",
      }).stdout;
      const words = [
        ...bbox.matchAll(
          /<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g,
        ),
      ].map((match) => ({
        text: match[5],
        xMin: Number(match[1]),
        xMax: Number(match[3]),
        yMin: Number(match[2]),
        yMax: Number(match[4]),
      }));
      const word = (text: string) => words.find((entry) => entry.text === text);
      const merged = word("ZXMERGED");
      const top = word("ZXTOP");
      const bottom = word("ZXBOTTOM");
      const wide = word("ZXWIDE");
      expect(merged && top && bottom && wide).toBeTruthy();
      if (!merged || !top || !bottom || !wide) return;
      // The spanning label prints once, centred between the two rows it covers.
      expect(words.filter((entry) => entry.text === "ZXMERGED")).toHaveLength(1);
      expect(merged.yMin).toBeGreaterThan(top.yMin);
      expect(merged.yMax).toBeLessThan(bottom.yMax);
      // The covered row's own cell sits in the second column, right of the span.
      expect(top.xMin).toBeGreaterThan(merged.xMax);
      expect(bottom.xMin).toBeGreaterThan(merged.xMax);
      // The horizontal span owns the full table width on its row.
      expect(wide.xMin).toBeLessThan(top.xMin);
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftoppm)(
    "shows the header shade and the heavier booktabs rules in the PAR-17 PDF",
    () => {
      const { directory, pdf } = compileFixture("PAR-17");
      const raster = spawnSync(
        "pdftoppm",
        ["-r", "150", "-gray", "-f", "1", "-l", "1", pdf, resolve(directory, "page")],
        { encoding: "utf8" },
      );
      expect(raster.status, raster.stderr).toBe(0);
      const page = readGrayPgm(resolve(directory, "page-1.pgm"));
      const scale = 150 / 72;
      const mean = (x0: number, y0: number, x1: number, y1: number) => {
        let total = 0;
        let count = 0;
        for (let y = Math.round(y0 * scale); y < Math.round(y1 * scale); y += 1) {
          for (let x = Math.round(x0 * scale); x < Math.round(x1 * scale); x += 1) {
            total += page.pixel(x, y);
            count += 1;
          }
        }
        return total / count;
      };
      // \rowcolor{sentenceTableHeader} is gray 0.90, so the band between the
      // header words is grey while the same gap between body words is paper.
      const headerShade = mean(293.5, 79, 302.5, 85);
      const bodyGap = mean(293.5, 99, 302.5, 103);
      expect(headerShade).toBeLessThan(240);
      expect(bodyGap).toBeGreaterThan(250);
      expect(headerShade).toBeLessThan(bodyGap - 10);
      // Down the intercolumn gap the rules print as three dark runs: the heavy
      // \toprule and \bottomrule and the lighter \midrule between them.
      const column = Math.round(296 * scale);
      const runs: number[] = [];
      let run = 0;
      for (let y = Math.round(60 * scale); y < Math.round(135 * scale); y += 1) {
        if (page.pixel(column, y) < 128) run += 1;
        else if (run > 0) {
          runs.push(run);
          run = 0;
        }
      }
      if (run > 0) runs.push(run);
      expect(runs).toHaveLength(3);
      expect(runs[0]).toBeGreaterThan(runs[1]);
      expect(runs[2]).toBeGreaterThan(runs[1]);
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext || !hasPdfimages)(
    "keeps the figure after its anchor and at half the text width",
    () => {
      const { pdf } = compileFixture("PAR-18");
      const bbox = spawnSync("pdftotext", ["-bbox", pdf, "-"], {
        encoding: "utf8",
      }).stdout;
      const pages = bbox.split(/<page /).slice(1);
      // [H] keeps the figure on the page that holds its anchor.
      expect(pages.length).toBe(1);
      const wordY = (word: string) => {
        const match = bbox.match(new RegExp(`<word [^>]*yMax="([\\d.]+)"[^>]*>${word}</word>`));
        return match ? Number(match[1]) : NaN;
      };
      const anchor = wordY("ANCHORMARK");
      const caption = wordY("FIGUREMARK");
      const after = wordY("AFTERMARK");
      expect(anchor).toBeGreaterThanOrEqual(0);
      // Reading down the page: anchor text, then the figure's caption, then the
      // text that follows the figure.
      expect(caption).toBeGreaterThan(anchor);
      expect(after).toBeGreaterThan(caption);

      // pdfimages reports the picture in pixels and its resolution; the width
      // on the page is width * 72 / x-ppi points.
      const list = spawnSync("pdfimages", ["-list", pdf], { encoding: "utf8" }).stdout;
      const row = list
        .split(/\r?\n/)
        .find((line) => /^\s*1\s+\d+\s+image\b/.test(line));
      expect(row).toBeDefined();
      const columns = (row ?? "").trim().split(/\s+/);
      const pixels = Number(columns[3]);
      const xPpi = Number(columns[12]);
      expect(pixels).toBeGreaterThan(0);
      expect(xPpi).toBeGreaterThan(0);
      const printed = (pixels * 72) / xPpi;
      // A4 is 595.28pt wide; 1in margins leave a 451.28pt text block.
      const textWidth = 595.28 - 2 * 72;
      expect(Math.abs(printed / textWidth - 0.5)).toBeLessThan(0.02);
    },
    120_000,
  );

  it.skipIf(!enabled)(
    "compiles the PAR-23 font fixture with the chosen family and matching math",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-23");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      // PAR-23 assertion: the family is a package carrying its matching math,
      // and the source contains no raw font switch.
      expect(source).toContain("\\usepackage{newtxtext,newtxmath}");
      expect(source).not.toContain("\\fontfamily");
      // bm adapts to the math fonts loaded before it, so the package precedes
      // the formula packages.
      expect(source).toContain("\\usepackage{bm}");
      expect(source.indexOf("\\usepackage{newtxtext,newtxmath}")).toBeLessThan(
        source.indexOf("\\usepackage{bm}"),
      );

      const times = compileFixture("PAR-23");
      if (hasPdffonts) {
        const fonts = spawnSync("pdffonts", [times.pdf], { encoding: "utf8" }).stdout;
        // The chosen family is embedded with its matching roman and bold math
        // fonts.
        expect(fonts).toContain("Termes");
        expect(fonts).toContain("NewTXMI");
        expect(fonts).toContain("NewTXBMI");
      }

      // Palatino uses the matching newpx pair.
      const palatino = documentToLatex(fixture.document, {
        ...fixture.settings,
        fontFamily: "palatino",
      });
      expect(palatino).toContain("\\usepackage{newpxtext,newpxmath}");
      expect(palatino).not.toContain("\\fontfamily");
      const pazo = compileSource("PAR-23-palatino", palatino);
      if (hasPdffonts) {
        const fonts = spawnSync("pdffonts", [pazo.pdf], { encoding: "utf8" }).stdout;
        expect(fonts).toContain("Pagella");
        expect(fonts).toContain("NewPXMI");
        expect(fonts).toContain("NewPXBMI");
      }

      // Math still renders: the extracted text carries the math italic glyphs.
      if (hasPdftotext) {
        for (const { pdf } of [times, pazo]) {
          const text = spawnSync("pdftotext", [pdf, "-"], { encoding: "utf8" }).stdout;
          const mathGlyphs = Array.from(text).filter((character) => {
            const code = character.codePointAt(0) ?? 0;
            return code >= 0x1d400 && code <= 0x1d7ff;
          });
          expect(mathGlyphs.length).toBeGreaterThan(0);
        }
      }
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdfinfo)(
    "writes the document properties into the PDF info dictionary",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-25");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      // PAR-25 assertion: one \hypersetup block, no duplicate keys.
      expect(source.match(/\\hypersetup/g)).toHaveLength(1);
      const { pdf } = compileFixture("PAR-25");
      const info = spawnSync("pdfinfo", [pdf], { encoding: "utf8" }).stdout;
      const field = (name: string) =>
        info.match(new RegExp(`^${name}:\\s+(.+)$`, "m"))?.[1].trim();
      expect(field("Title")).toBe(fixture.settings.title);
      expect(field("Author")).toBe("Ada Lovelace; Grace Hopper");
      expect(field("Keywords")).toBe(fixture.settings.keywords);
    },
    120_000,
  );

  it.skipIf(!enabled)(
    "compiles the PAR-32 footnote numbering fixture",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-32");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      const parsed = latexToDocument(source, fixture.settings);
      expect(parsed.document).toEqual(fixture.document);
      // PAR-32 assertion: the format command is one \renewcommand, and
      // footmisc's perpage option is the only restart spelling.
      expect(source).toContain("\\renewcommand{\\thefootnote}{\\alph{footnote}}");
      expect(source.match(/\\renewcommand\{\\thefootnote\}/g)).toHaveLength(1);
      expect(source).toContain("\\usepackage[perpage]{footmisc}");
      expect(source.match(/footmisc/g)).toHaveLength(1);
      expect(parsed.settings.footnoteNumberFormat).toBe("lower-alpha");
      expect(parsed.settings.footnoteNumberRestart).toBe("eachPage");
      expect(parsed.settings.preamble).toBe("");
      expect(documentToLatex(parsed.document, parsed.settings)).toBe(source);
      compileFixture("PAR-32");
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "restarts footnotes as a and as 1 on the second page",
    () => {
      const pagesOf = (pdf: string) =>
        spawnSync("pdftotext", ["-layout", pdf, "-"], { encoding: "utf8" })
          .stdout.split("\f")
          .map((page) => page.trim())
          .filter(Boolean);
      const { pdf } = compileFixture("PAR-32");
      const pages = pagesOf(pdf);
      expect(pages).toHaveLength(2);
      // Letters render as a, and page two starts over at a instead of b.
      expect(pages[0]).toMatch(/\ba\s+First page note\./);
      expect(pages[1]).toMatch(/\ba\s+Second page note\./);
      expect(pages[1]).not.toMatch(/\bb\s+Second page note\./);

      // The same restart with arabic markers goes back to 1 on page two.
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-32");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      const arabic = compileSource(
        "PAR-32-arabic",
        documentToLatex(fixture.document, {
          ...fixture.settings,
          footnoteNumberFormat: "arabic",
        }),
      );
      const arabicPages = pagesOf(arabic.pdf);
      expect(arabicPages).toHaveLength(2);
      expect(arabicPages[0]).toMatch(/\b1\s+First page note\./);
      expect(arabicPages[1]).toMatch(/\b1\s+Second page note\./);
      expect(arabicPages[1]).not.toMatch(/\b2\s+Second page note\./);
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "compiles the PAR-29 index fixture with page numbers on the second pass",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-29");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      // PAR-29 assertion: one \index per marked term, \makeindex in the
      // preamble and exactly one \printindex before \end{document}.
      expect(source.match(/\\index\{/g)).toHaveLength(3);
      expect(source.match(/\\makeindex\b/g)).toHaveLength(1);
      expect(source.match(/\\printindex\b/g)).toHaveLength(1);
      expect(source.indexOf("\\makeindex")).toBeLessThan(source.indexOf("\\begin{document}"));
      expect(source.indexOf("\\printindex")).toBeLessThan(source.indexOf("\\end{document}"));

      rmSync(resolve(testDirectory, "PAR-29", "document.ind"), { force: true });
      // The first compile writes document.idx with the page each term sits on;
      // makeindex turns it into document.ind; the second compile prints the
      // index, so the two passes settle the page numbers.
      const first = compileFixture("PAR-29", ["--keep-intermediates"]);
      expect(existsSync(resolve(first.directory, "document.idx"))).toBe(true);
      runMakeindex(first.directory);
      const { pdf } = compileFixture("PAR-29", ["--keep-intermediates"]);
      const layout = spawnSync("pdftotext", ["-layout", pdf, "-"], {
        encoding: "utf8",
      }).stdout;
      const pages = layout.split("\f").filter((page) => page.trim().length > 0);
      expect(pages).toHaveLength(3);
      expect(pages[0]).toContain("First term on page one.");
      expect(pages[1]).toContain("Second term and third term on page two.");
      // The index prints after the body with the terms in running order and the
      // page numbers the first compile recorded.
      expect(pages[2]).toContain("Index");
      expect(layout).toMatch(/alpha,\s*1[\s\S]*beta,\s*2[\s\S]*gamma,\s*2/);
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "compiles the PAR-37 bibliography fixture with IEEE numeric brackets",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-37");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      // PAR-37 assertion: the style in the preamble equals the chosen style and
      // biblatex prints the list through \printbibliography, not \bibitem.
      expect(source).toContain("\\usepackage[style=ieee,backend=bibtex,natbib=true]{biblatex}");
      expect(source).toContain("\\autocite{knuth1984}");
      expect(source).not.toContain("\\bibitem");
      expect(source).not.toContain("\\bibliographystyle");

      const { pdf } = compileFixture("PAR-37");
      const text = spawnSync("pdftotext", [pdf, "-"], { encoding: "utf8" }).stdout;
      // IEEE renders numeric brackets in the text and the reference list.
      expect(text).toContain("[1]");
      expect(text).not.toContain("(Knuth, 1984)");
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "renders APA citations as author-year and switches only the preamble",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-37");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      const bib = readFileSync(resolve(fixtureDirectory, "references.bib"), "utf8");
      const apa = documentToLatex(fixture.document, {
        ...fixture.settings,
        citationStyle: "apa",
      });
      // Switching style changes only the preamble; the body is byte-identical.
      expect(apa.slice(apa.indexOf("\\begin{document}"))).toBe(
        source.slice(source.indexOf("\\begin{document}")),
      );
      expect(apa).toContain("\\usepackage[style=authoryear,backend=bibtex,natbib=true]{biblatex}");
      const { pdf } = compileSource("PAR-37-apa", apa, false, {
        "references.bib": bib,
      });
      const text = spawnSync("pdftotext", [pdf, "-"], { encoding: "utf8" }).stdout;
      // APA renders author-year in the text and the reference list.
      expect(text).toContain("(Knuth, 1984)");
      expect(text).not.toContain("[1]");
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "compiles the PAR-44 include fixture and picks up an edited child on recompile",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-44");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      // PAR-44 assertion: one \input per include, path inside the project and
      // no absolute path.
      const inputs = [...source.matchAll(/\\input\s*\{([^{}]*)\}/g)].map(
        (match) => match[1],
      );
      expect(inputs).toHaveLength(1);
      expect(inputs[0]).toBe("child.tex");
      expect(inputs[0].startsWith("/")).toBe(false);
      expect(inputs[0].split("/")).not.toContain("..");
      expect(existsSync(resolve(fixtureDirectory, inputs[0]))).toBe(true);

      const { directory, pdf } = compileFixture("PAR-44");
      const pageText = () =>
        spawnSync("pdftotext", ["-layout", pdf, "-"], { encoding: "utf8" }).stdout;
      const first = pageText();
      const before = first.indexOf("BEFOREINCLUDE");
      const child = first.indexOf("CHILDVERSIONONE");
      const after = first.indexOf("AFTERINCLUDE");
      expect(before).toBeGreaterThanOrEqual(0);
      expect(child).toBeGreaterThan(before);
      expect(after).toBeGreaterThan(child);

      // Editing the child file changes the parent's next compile: the parent
      // holds only the \input and the engine reads the child fresh.
      writeFileSync(
        resolve(directory, "child.tex"),
        "CHILDVERSIONTWO edited after the first compile.\n",
      );
      const recompile = spawnSync(
        engine,
        ["document.tex", "--outdir", directory, "--untrusted"],
        {
          cwd: directory,
          env: { ...process.env, TECTONIC_CACHE_DIR: cache },
          encoding: "utf8",
          timeout: 120_000,
        },
      );
      expect(recompile.status, `${recompile.stdout}\n${recompile.stderr}`).toBe(0);
      const second = pageText();
      expect(second).toContain("CHILDVERSIONTWO");
      expect(second).not.toContain("CHILDVERSIONONE");
      expect(second.indexOf("CHILDVERSIONTWO")).toBeGreaterThan(
        second.indexOf("BEFOREINCLUDE"),
      );
      expect(second.indexOf("CHILDVERSIONTWO")).toBeLessThan(second.indexOf("AFTERINCLUDE"));
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "compiles the PAR-43 date fixture showing the chosen format and updating on recompile",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-43");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      const body = source.slice(source.indexOf("\\begin{document}"));
      // PAR-43 assertion: \today for the default; one \DTMnow with the chosen
      // format when a format is set.
      expect(body.match(/\\today/g)).toHaveLength(1);
      expect(body.match(/\\DTMnow/g)).toHaveLength(1);
      expect(source).toContain("\\usepackage{datetime2}");
      expect(source).toContain("% Sentence date format: d MMMM yyyy");

      // SOURCE_DATE_EPOCH is Tectonic's reproducible-build clock, so compiling
      // the same source at two moments proves the field is not a frozen date.
      const first = compileSource("PAR-43-2024", source, false, {}, {
        SOURCE_DATE_EPOCH: "1704110400",
      });
      const firstText = spawnSync("pdftotext", [first.pdf, "-"], { encoding: "utf8" }).stdout;
      expect(firstText).toContain("January 1, 2024");
      expect(firstText).toContain("1 January 2024");

      const second = compileSource("PAR-43-2025", source, false, {}, {
        SOURCE_DATE_EPOCH: "1735732800",
      });
      const secondText = spawnSync("pdftotext", [second.pdf, "-"], { encoding: "utf8" }).stdout;
      expect(secondText).toContain("January 1, 2025");
      expect(secondText).toContain("1 January 2025");
      expect(secondText).not.toContain("2024");
    },
    120_000,
  );

  it.skipIf(!enabled)(
    "compiles the PAR-56 table fixture and its text round trip to an identical PDF",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-56");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      const table = fixture.document.content[0];
      expect(table?.type).toBe("table");
      expect(table?.content).toHaveLength(3);
      expect(
        table?.content?.reduce((total, row) => total + (row.content?.length ?? 0), 0),
      ).toBe(9);

      // PAR-56 assertion: converting to text removes the tabular entirely and
      // converting back restores the same 3x3 cell count.
      const textDocument = convertTableToText(fixture.document);
      const textSource = documentToLatex(textDocument, fixture.settings);
      expect(textSource).not.toContain("\\begin{tabular}");
      expect(textSource).not.toContain("\\begin{table}");
      expect(textSource.match(/\t/g)).toHaveLength(6);
      const restored = convertTextToTable(textDocument);
      expect(restored).toEqual(fixture.document);
      const restoredTable = restored.content[0];
      expect(
        restoredTable?.content?.reduce((total, row) => total + (row.content?.length ?? 0), 0),
      ).toBe(9);
      const restoredSource = documentToLatex(restored, fixture.settings);
      expect(restoredSource).toBe(source);

      // The fixture compiles, the tab-separated text form compiles with no
      // tabular, and the round-tripped table compiles to the same PDF.
      compileFixture("PAR-56");
      compileSource("PAR-56-text", textSource, false, {}, { SOURCE_DATE_EPOCH: "0" });
      const original = compileSource("PAR-56-original", source, false, {}, {
        SOURCE_DATE_EPOCH: "0",
      });
      const roundTrip = compileSource("PAR-56-roundtrip", restoredSource, false, {}, {
        SOURCE_DATE_EPOCH: "0",
      });
      expect(readFileSync(roundTrip.pdf).equals(readFileSync(original.pdf))).toBe(true);
      if (hasPdftotext) {
        const layout = spawnSync("pdftotext", ["-layout", original.pdf, "-"], {
          encoding: "utf8",
        }).stdout;
        for (const cell of ["Label", "Value", "Unit", "Alpha", "Beta"]) {
          expect(layout).toContain(cell);
        }
      }
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "compiles the PAR-68 navigation outline fixture and its PDF outline",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-68");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      const { directory, pdf } = compileFixture("PAR-68", true);
      const pageText = spawnSync("pdftotext", ["-layout", pdf, "-"], { encoding: "utf8" }).stdout;
      const printed = ["Introduction", "Method", "Details", "Summary"].map((title) =>
        pageText.indexOf(title),
      );
      expect(printed.every((index) => index >= 0)).toBe(true);
      expect([...printed].sort((left, right) => left - right)).toEqual(printed);
      // The PDF outline carries every heading at the level the pane shows:
      // section, subsection, subsubsection, section, in document order.
      const titles = pdfOutlineTitles(pdf);
      expect(titles).toHaveLength(4);
      expect(titles.sort()).toEqual(["Details", "Introduction", "Method", "Summary"]);
      const outline = readFileSync(resolve(directory, "document.out"), "utf8");
      const bookmarks = outline
        .split(/\r?\n/)
        .filter((line) => line.startsWith("\\BOOKMARK"));
      // xdvipdfmx writes each bookmark as [level][style]{anchor}{title}{parent};
      // the anchor names the sectioning command and the number it took.
      expect(
        bookmarks.map((line) => line.match(/^\\BOOKMARK \[(\d+)\]\[[^\]]*\]\{([^}]*)\}/)?.slice(1)),
      ).toEqual([
        ["1", "section.1"],
        ["2", "subsection.1.1"],
        ["3", "subsubsection.1.1.1"],
        ["1", "section.2"],
      ]);
    },
    120_000,
  );
  it.skipIf(!enabled)(
    "compiles the PAR-30 contents fixture with depth and title",
    () => {
      const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-30");
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      // PAR-30 assertion: tocdepth only when it differs from the class default,
      // contentsname only when the title is edited.
      expect(source.match(/\\setcounter\{tocdepth\}\{1\}/g)).toHaveLength(1);
      expect(source.match(/\\renewcommand\{\\contentsname\}\{PAR30 TOC\}/g)).toHaveLength(1);
      const { directory, pdf } = compileFixture("PAR-30", true);
      // PDF outline: depth 1 lists only the Heading 1 entry.
      const titles = pdfOutlineTitles(pdf);
      expect(titles).toContain("PAR30FIRST");
      expect(titles).not.toContain("PAR30SECOND");
      const outline = readFileSync(resolve(directory, "document.out"), "utf8");
      const bookmarks = outline
        .split(/\r?\n/)
        .filter((line) => line.startsWith("\\BOOKMARK"));
      expect(bookmarks).toHaveLength(1);
      if (hasPdftotext) {
        const layout = spawnSync("pdftotext", ["-layout", pdf, "-"], {
          encoding: "utf8",
        }).stdout;
        const pages = layout.split("\f").filter((page) => page.trim());
        expect(pages.length).toBeGreaterThanOrEqual(2);
        // Renaming changes the printed heading; depth 1 keeps the subsection
        // off the contents page while the body still prints both headings.
        expect(pages[0]).toContain("PAR30 TOC");
        expect(pages[0]).toContain("PAR30FIRST");
        expect(pages[0]).not.toContain("PAR30SECOND");
        expect(pages[0]).not.toMatch(/\bContents\b/);
        expect(pages[1]).toContain("PAR30FIRST");
        expect(pages[1]).toContain("PAR30SECOND");
      }
    },
    120_000,
  );
});
