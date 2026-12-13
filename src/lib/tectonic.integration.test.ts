import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, DEMO_DOCUMENT } from "./defaults";
import { documentToLatex, latexToDocument } from "./latex";
import type { ProjectSettings, SentenceDocument } from "./types";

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

function compileFixture(fixtureId: string): { directory: string; pdf: string } {
  const directory = resolve(testDirectory, fixtureId);
  mkdirSync(directory, { recursive: true });
  mkdirSync(cache, { recursive: true });
  const source = readFileSync(
    resolve(workspace, "qa", "fixtures", fixtureId, "document.tex"),
    "utf8",
  );
  writeFileSync(resolve(directory, "document.tex"), source);
  const result = spawnSync(
    engine,
    [
      "document.tex",
      "--outdir",
      directory,
      "--keep-logs",
      "--untrusted",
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
});
