import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { documentStatistics, documentToLatex, latexToDocument } from "./latex";
import type { ProjectSettings, SentenceDocument } from "./types";

const enabled = process.env.SENTENCE_TECTONIC_TEST === "1";
const workspace = resolve(process.cwd());
const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-65");
const testDirectory = resolve(workspace, ".tools", "tectonic-par65");
const cache = resolve(workspace, ".tools", "tectonic-cache");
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

const fixture = JSON.parse(
  readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
) as { document: SentenceDocument; settings: ProjectSettings };
const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");

function compileText(sourceText: string, name: string): string {
  const directory = resolve(testDirectory, name);
  mkdirSync(directory, { recursive: true });
  mkdirSync(cache, { recursive: true });
  writeFileSync(resolve(directory, "document.tex"), sourceText);
  const result = spawnSync(
    engine,
    ["document.tex", "--outdir", directory, "--keep-logs", "--untrusted"],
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
  return pdf;
}

function compile(): string {
  return compileText(source, "fixture");
}

describe("word count and document statistics (PAR-65)", () => {
  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it.skipIf(!enabled)(
    "keeps the fixture export unchanged when the statistics are read",
    () => {
      const before = documentToLatex(fixture.document, fixture.settings);
      expect(before).toBe(source);
      const restored = latexToDocument(source, fixture.settings);
      expect(restored.document).toEqual(fixture.document);
      expect(documentToLatex(restored.document, restored.settings)).toBe(source);

      const stats = documentStatistics(fixture.document, fixture.settings);
      expect(stats.words).toBeGreaterThan(0);
      expect(stats.readingTimeMinutes).toBeGreaterThan(0);
      // PAR-65 assertion: opening the statistics dialog computes from the
      // model and never rewrites the LaTeX source.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(before);
      compile();
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "matches pdftotext for words, characters and pages",
    () => {
      const pdf = compile();
      const result = spawnSync("pdftotext", [pdf, "-"], { encoding: "utf8" });
      expect(result.status, result.stderr).toBe(0);
      const pdfText = result.stdout ?? "";
      const pdfPages = pdfText
        .split("\f")
        .filter((page) => page.trim().length > 0).length;
      const normalized = pdfText.replace(/\s+/g, " ").trim();
      const pdfWords = normalized.split(" ").filter(Boolean);
      const stats = documentStatistics(fixture.document, fixture.settings);

      // Words: at least 99% of the words in the PDF, and this fixture's text
      // has no headers/footnotes to create any difference at all.
      const modelWords = stats.words;
      const wordMatch =
        1 - Math.abs(modelWords - pdfWords.length) / Math.max(modelWords, pdfWords.length);
      expect(wordMatch).toBeGreaterThanOrEqual(0.99);
      expect(modelWords).toBe(pdfWords.length);

      expect(stats.pages).toBe(pdfPages);
      expect(stats.charactersWithSpaces).toBe([...normalized].length);
      expect(stats.charactersNoSpaces).toBe([...normalized.replace(/\s+/g, "")].length);
      expect(stats.readingTimeMinutes).toBe(
        Math.max(1, Math.ceil(modelWords / 200)),
      );
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "matches the PDF page count for explicit and consecutive page breaks",
    () => {
      const multipage: SentenceDocument = {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "FIRSTPAGE alpha beta." }],
          },
          { type: "pageBreak" },
          { type: "pageBreak" },
          {
            type: "paragraph",
            content: [{ type: "text", text: "THIRDPAGE gamma delta." }],
          },
        ],
      };
      const settings: ProjectSettings = {
        ...fixture.settings,
        title: "",
        author: "",
        date: "",
        abstract: "",
        keywords: "",
        differentFirstPage: false,
      };
      const tex = documentToLatex(multipage, settings);
      const stats = documentStatistics(multipage, settings);
      expect(stats.pages).toBe(3);
      expect(documentToLatex(multipage, settings)).toBe(tex);

      const pdf = compileText(tex, "multipage");
      const result = spawnSync("pdftotext", [pdf, "-"], { encoding: "utf8" });
      expect(result.status, result.stderr).toBe(0);
      const pages = (result.stdout ?? "").split("\f");
      expect(pages[0]).toContain("FIRSTPAGE alpha beta.");
      expect(pages[2]).toContain("THIRDPAGE gamma delta.");
      const pdfPages = pages.filter(
        (page, index) => page.trim().length > 0 || index < pages.length - 1,
      ).length;
      expect(pdfPages).toBe(stats.pages);
    },
    120_000,
  );
});
