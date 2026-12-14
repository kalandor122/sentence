import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { documentToLatex, latexToDocument } from "./latex";
import type { ProjectSettings, SentenceDocument } from "./types";

const enabled = process.env.SENTENCE_TECTONIC_TEST === "1";
const workspace = resolve(process.cwd());
const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-27");
const testDirectory = resolve(workspace, ".tools", "tectonic-par27");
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

interface WordBox {
  xMin: number;
  yMin: number;
  xMax: number;
  yMax: number;
}

function bboxWords(pdf: string): Map<string, WordBox> {
  const html = spawnSync("pdftotext", ["-bbox", pdf, "-"], { encoding: "utf8" }).stdout;
  const words = new Map<string, WordBox>();
  for (const match of html.matchAll(
    /<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g,
  )) {
    words.set(match[5], {
      xMin: Number(match[1]),
      yMin: Number(match[2]),
      xMax: Number(match[3]),
      yMax: Number(match[4]),
    });
  }
  return words;
}

function wordBox(words: Map<string, WordBox>, text: string): WordBox {
  const box = words.get(text);
  expect(box, `the word ${text} in the compiled PDF`).toBeDefined();
  return box as WordBox;
}

function fixture(): Fixture {
  return JSON.parse(
    readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
  ) as Fixture;
}

describe("editable style definitions in the compiled PDF (PAR-27)", () => {
  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it.skipIf(!enabled)(
    "writes one block per edited style and round-trips both states",
    () => {
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const saved = fixture();
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(saved.document, saved.settings)).toBe(source);
      // PAR-27 assertion: exactly one definition block for the edited style;
      // the unedited heading levels keep the class's own definition.
      expect(source.match(/\\titleformat/g)).toHaveLength(1);
      expect(source).toContain("\\titleformat{\\section}");
      expect(source).not.toContain("\\titleformat{\\subsection}");
      expect(source).not.toContain("\\titleformat{\\subsubsection}");
      expect(source.match(/\\titlespacing/g)).toHaveLength(1);

      const parsed = latexToDocument(source, { ...saved.settings, styles: undefined });
      expect(parsed.settings.styles).toEqual(saved.settings.styles);
      expect(parsed.settings.preamble).toBe("");
      expect(documentToLatex(parsed.document, parsed.settings)).toBe(source);

      // Revert restores the default block: no definition, no titlesec, no
      // formatting change to the heading.
      const reverted = documentToLatex(parsed.document, { ...parsed.settings, styles: {} });
      expect(reverted).not.toContain("\\titleformat");
      expect(reverted).not.toContain("\\titlespacing");
      expect(reverted).not.toContain("\\usepackage{titlesec}");
    },
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "changes the heading metrics and leaves the body text's metrics alone",
    () => {
      const saved = fixture();
      const editedPdf = compile(
        "edited",
        documentToLatex(saved.document, saved.settings),
      );
      const defaultPdf = compile(
        "default",
        documentToLatex(saved.document, { ...saved.settings, styles: undefined }),
      );
      const edited = bboxWords(editedPdf);
      const base = bboxWords(defaultPdf);
      const editedHeading = wordBox(edited, "PAR27HEADING");
      const baseHeading = wordBox(base, "PAR27HEADING");

      // 14 pt is smaller than the class's 14.4 pt Heading 1, so the heading
      // glyph box shrinks...
      const editedHeight = editedHeading.yMax - editedHeading.yMin;
      const baseHeight = baseHeading.yMax - baseHeading.yMin;
      expect(baseHeight - editedHeight).toBeGreaterThan(0.2);
      // ...and 6 pt before lifts the heading from the class's ~3.5ex skip.
      expect(baseHeading.yMin - editedHeading.yMin).toBeGreaterThan(5);

      // The body paragraphs are untouched: same face, same size, same measure.
      for (const text of ["PAR27INTRO", "PAR27BODY"]) {
        const editedBody = wordBox(edited, text);
        const baseBody = wordBox(base, text);
        expect(editedBody.yMax - editedBody.yMin).toBeCloseTo(
          baseBody.yMax - baseBody.yMin,
          5,
        );
        expect(editedBody.xMax - editedBody.xMin).toBeCloseTo(
          baseBody.xMax - baseBody.xMin,
          5,
        );
        expect(editedBody.xMin).toBeCloseTo(baseBody.xMin, 5);
      }
    },
    240_000,
  );
});
