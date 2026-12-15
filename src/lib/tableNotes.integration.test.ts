import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { documentToLatex, latexToDocument, unrepresentableLatexFeatures } from "./latex";
import type { JSONValue, ProjectSettings, SentenceDocument } from "./types";

const enabled = process.env.SENTENCE_TECTONIC_TEST === "1";
const workspace = resolve(process.cwd());
const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-57");
const testDirectory = resolve(workspace, ".tools", "tectonic-par57");
const cache = resolve(workspace, ".tools", "tectonic-cache");
// Tauri names the sidecar after the Rust target triple; pick the one for the
// machine running the test.
const engineName =
  process.platform === "win32"
    ? "tectonic-x86_64-pc-windows-msvc.exe"
    : process.platform === "darwin"
      ? process.arch === "arm64"
        ? "tectonic-aarch64-apple-darwin"
        : "tectonic-x86_64-apple-darwin"
      : "tectonic-x86_64-unknown-linux-gnu";
const engine = resolve(workspace, "src-tauri", "binaries", engineName);
const hasPdftotext = !spawnSync("pdftotext", ["-v"], { encoding: "utf8" }).error;

interface Fixture {
  document: SentenceDocument;
  settings: ProjectSettings;
}

interface PdfWord {
  text: string;
  yMin: number;
  yMax: number;
}

function fixture(): Fixture {
  return JSON.parse(
    readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
  ) as Fixture;
}

function compile(name: string, source: string): string {
  const directory = resolve(testDirectory, name);
  mkdirSync(directory, { recursive: true });
  mkdirSync(cache, { recursive: true });
  writeFileSync(resolve(directory, "document.tex"), source);
  const result = spawnSync(engine, ["document.tex", "--outdir", directory, "--untrusted"], {
    cwd: directory,
    env: { ...process.env, TECTONIC_CACHE_DIR: cache },
    encoding: "utf8",
    timeout: 180_000,
  });
  expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
  const pdf = resolve(directory, "document.pdf");
  expect(existsSync(pdf)).toBe(true);
  return pdf;
}

function pdfWords(pdf: string): PdfWord[] {
  const result = spawnSync("pdftotext", ["-bbox", pdf, "-"], { encoding: "utf8" });
  expect(result.status).toBe(0);
  const words: PdfWord[] = [];
  for (const match of (result.stdout ?? "").matchAll(
    /<word xMin="[\d.]+" yMin="([\d.]+)" xMax="[\d.]+" yMax="([\d.]+)">([^<]*)<\/word>/g,
  )) {
    words.push({ yMin: Number(match[1]), yMax: Number(match[2]), text: match[3] });
  }
  return words;
}

function wordBox(words: PdfWord[], text: string): PdfWord {
  const word = words.find((entry) => entry.text === text);
  expect(word, `the word ${text} in the PDF`).toBeDefined();
  return word as PdfWord;
}

describe("table notes in the compiled PDF (PAR-57)", () => {
  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it("keeps the fixture in step, wraps notes in threeparttable and leaves plain tables byte-identical", () => {
    const saved = fixture();
    const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(source);
    expect(latexToDocument(source, saved.settings).document).toEqual(saved.document);
    expect(unrepresentableLatexFeatures(source)).toEqual([]);
    // The .tex assertion: threeparttable is loaded for the notes, and the note
    // sits inside tablenotes after the tabular inside the table float.
    expect(source.match(/\\usepackage\{threeparttable\}/g)).toHaveLength(1);
    expect(source).toContain("\\begin{threeparttable}");
    expect(source).toContain("\\begin{tablenotes}");
    expect(source).toContain("\\item Measured in arbitrary units.");
    expect(source.indexOf("\\end{tabular}")).toBeLessThan(
      source.indexOf("\\begin{tablenotes}"),
    );
    expect(source.indexOf("\\begin{tablenotes}")).toBeLessThan(
      source.indexOf("\\end{table}"),
    );

    const table = saved.document.content[0];
    const variant = (attrs?: Record<string, JSONValue>): SentenceDocument => ({
      type: "doc",
      content: [
        {
          type: "table",
          ...(attrs ? { attrs } : {}),
          content: table?.content ?? [],
        },
      ],
    });
    const plain = documentToLatex(variant(), saved.settings);
    expect(plain).toBe(documentToLatex(variant({ notes: [] }), saved.settings));
    expect(plain).toBe(documentToLatex(variant({ notes: [""] }), saved.settings));
    expect(plain).not.toContain("threeparttable");
    expect(plain).not.toContain("tablenotes");
    // Without notes the table keeps the exact tabular the exporter always wrote.
    expect(plain).toContain(
      "\\begin{table}[htbp]\n\\centering\n\\begin{tabular}{ll}\n\\hline\nName & Value \\\\\nAlpha & 1 \\\\\n\\hline\n\\end{tabular}\n\\end{table}",
    );
  });

  it.skipIf(!enabled || !hasPdftotext)(
    "prints the note under the table at the smaller note size",
    () => {
      const saved = fixture();
      const pdf = compile("fixture", documentToLatex(saved.document, saved.settings));
      const words = pdfWords(pdf);
      const cell = wordBox(words, "Alpha");
      const note = wordBox(words, "Measured");
      expect(note.yMin).toBeGreaterThan(cell.yMax);
      const cellHeight = cell.yMax - cell.yMin;
      const noteHeight = note.yMax - note.yMin;
      expect(noteHeight).toBeLessThan(cellHeight * 0.95);
      expect(noteHeight).toBeGreaterThan(cellHeight * 0.7);
    },
    240_000,
  );
});
