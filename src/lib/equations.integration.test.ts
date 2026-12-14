import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { documentEquationLabels, documentLabels, documentToLatex, latexToDocument } from "./latex";
import type { ProjectSettings, SentenceDocument } from "./types";

const enabled = process.env.SENTENCE_TECTONIC_TEST === "1";
const workspace = resolve(process.cwd());
const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-35");
const testDirectory = resolve(workspace, ".tools", "tectonic-par35");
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

describe("numbered equations and equation cross-references in the compiled PDF", () => {
  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it.skipIf(!enabled)(
    "emits and re-imports the labelled equation the fixture references",
    () => {
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      // PAR-35 assertion: numbered math uses the equation env with a label;
      // references emit \eqref against an existing label.
      expect(source).toContain("\\begin{equation}");
      expect(source).toContain("\\label{eq:energy}");
      expect(source).toContain("\\eqref{eq:energy}");
      expect(source).not.toContain("\\begin{equation*}");
      expect(documentEquationLabels(fixture.document)).toEqual(["eq:energy"]);
      expect(documentLabels(fixture.document)).toContain("eq:energy");
      compile(fixture.document, "fixture");
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "renders the maths and renumbers the reference when an equation is inserted before it",
    () => {
      const before = pdfText(compile(fixture.document, "before"));
      // The formula still renders and the labelled equation takes number 1.
      expect(before).toMatch(/E = mc2\s+\(1\)/);
      expect(before).toContain("See (1).");
      expect(before).not.toContain("\\begin{equation}");

      // The acceptance line: insert an equation before the existing reference.
      // The new equation takes number 1 and the referenced equation becomes
      // number 2, so the \eqref text in the PDF has to change with it.
      const inserted: SentenceDocument = {
        ...fixture.document,
        content: [
          {
            type: "mathBlock",
            attrs: { latex: "F = ma", numbered: true, label: "eq:force" },
          },
          ...(fixture.document.content ?? []),
        ],
      };
      const after = pdfText(compile(inserted, "after"));
      expect(after).toMatch(/F = ma\s+\(1\)/);
      expect(after).toMatch(/E = mc2\s+\(2\)/);
      expect(after).toContain("See (2).");
      expect(after).not.toContain("See (1).");
    },
    240_000,
  );
});
