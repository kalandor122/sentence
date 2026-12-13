import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { documentToLatex, latexToDocument } from "./latex";
import type { ProjectSettings, SentenceDocument } from "./types";

const enabled = process.env.SENTENCE_TECTONIC_TEST === "1";
const workspace = resolve(process.cwd());
const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-07");
const testDirectory = resolve(workspace, ".tools", "tectonic-par07");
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

function compileFixture(): string {
  mkdirSync(testDirectory, { recursive: true });
  mkdirSync(cache, { recursive: true });
  writeFileSync(
    resolve(testDirectory, "document.tex"),
    readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8"),
  );
  const result = spawnSync(engine, ["document.tex", "--outdir", testDirectory, "--untrusted"], {
    cwd: testDirectory,
    env: { ...process.env, TECTONIC_CACHE_DIR: cache },
    encoding: "utf8",
    timeout: 180_000,
  });
  expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
  const pdf = resolve(testDirectory, "document.pdf");
  expect(existsSync(pdf)).toBe(true);
  return pdf;
}

describe("keep with next in the compiled PDF", () => {
  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it.skipIf(!enabled)(
    "emits the penalty commands once, only for the marked block, and round-trips",
    () => {
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as Fixture;
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);

      const body = source.slice(source.indexOf("\\begin{document}"));
      expect(source).toContain("\\usepackage{needspace}");
      // PAR-07 assertion: penalty commands only where the property is set, and
      // never twice for one block.
      expect(body.match(/\\needspace\{3\\baselineskip\}/g)).toHaveLength(1);
      expect(body.match(/\\nopagebreak\[4\]/g)).toHaveLength(1);
      expect(body.match(/\\widowpenalty=10000/g)).toHaveLength(1);
      expect(body.match(/\\clubpenalty=10000/g)).toHaveLength(1);
    },
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "keeps the heading off the last line of the page",
    () => {
      const pdf = compileFixture();
      const layout = spawnSync("pdftotext", ["-layout", pdf, "-"], {
        encoding: "utf8",
      }).stdout;
      const pages = layout.split("\f").filter((page) => page.trim());
      // The filler fills page 1 to its bottom edge, so the heading really sits
      // at a page boundary rather than in the middle of a page.
      expect(pages.length).toBeGreaterThanOrEqual(2);
      expect(pages[1]).toContain("FILLERAFTER");

      const lines = pages[0].split(/\r?\n/).filter((line) => line.trim());
      const headingLine = lines.findIndex((line) => line.includes("Kept heading"));
      expect(headingLine).toBeGreaterThan(0);
      // Acceptance: the heading is never the last line of its page. The first
      // line of the following paragraph prints below it on the same page.
      expect(lines[headingLine + 1]).toContain("This sentence follows the heading");
    },
    120_000,
  );
});
