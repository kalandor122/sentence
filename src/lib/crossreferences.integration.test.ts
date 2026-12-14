import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { documentLabels, documentToLatex, latexToDocument } from "./latex";
import type { ProjectSettings, SentenceDocument } from "./types";

const enabled = process.env.SENTENCE_TECTONIC_TEST === "1";
const workspace = resolve(process.cwd());
const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-13");
const testDirectory = resolve(workspace, ".tools", "tectonic-par13");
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
const hasPdftotext = (() => {
  const probe = spawnSync("pdftotext", ["-v"], { encoding: "utf8" });
  return probe.error === undefined && probe.status === 0;
})();

const fixture = JSON.parse(
  readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
) as { document: SentenceDocument; settings: ProjectSettings };
const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");

function compile(document: SentenceDocument, name: string): string {
  const directory = resolve(testDirectory, name);
  mkdirSync(directory, { recursive: true });
  mkdirSync(cache, { recursive: true });
  writeFileSync(resolve(directory, "document.tex"), documentToLatex(document, fixture.settings));
  copyFileSync(resolve(fixtureDirectory, "figure.png"), resolve(directory, "figure.png"));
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

function pdfText(pdf: string): string {
  return spawnSync("pdftotext", ["-layout", pdf, "-"], { encoding: "utf8" }).stdout ?? "";
}

describe("cross-references in the compiled PDF", () => {
  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it.skipIf(!enabled)(
    "emits and re-imports the labelled figure the fixture references",
    () => {
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      // PAR-13 assertion: the \ref names a label the document really defines.
      expect(source).toContain("\\label{fig:first}");
      expect(source).toContain("\\ref{fig:first}");
      expect(documentLabels(fixture.document)).toContain("fig:first");
      expect(source).toContain("\\caption{First figure}\n\\label{fig:first}");
      compile(fixture.document, "fixture");
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "updates the reference number when a figure is inserted before it",
    () => {
      const before = pdfText(compile(fixture.document, "before"));
      expect(before).toContain("Figure 1: First figure");
      expect(before).toContain("See Figure 1.");

      // The acceptance line: insert a figure before the existing \ref. The new
      // float takes number 1 and the referenced figure becomes number 2, so the
      // \ref text in the PDF has to change with it.
      const inserted: SentenceDocument = {
        ...fixture.document,
        content: [
          {
            type: "image",
            attrs: {
              src: "figure.png",
              alt: "Inserted figure",
              caption: "Inserted figure",
              label: "fig:inserted",
            },
          },
          ...(fixture.document.content ?? []),
        ],
      };
      const after = pdfText(compile(inserted, "after"));
      expect(after).toContain("Figure 1: Inserted figure");
      expect(after).toContain("Figure 2: First figure");
      expect(after).toContain("See Figure 2.");
    },
    240_000,
  );
});
