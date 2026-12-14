import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "./defaults";
import { documentToLatex, latexToDocument, unrepresentableLatexFeatures } from "./latex";
import type { ProjectSettings, SentenceDocument } from "./types";

const enabled = process.env.SENTENCE_TECTONIC_TEST === "1";
const workspace = resolve(process.cwd());
const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-38");
const testDirectory = resolve(workspace, ".tools", "tectonic-par38");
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
const pdftotext = spawnSync("pdftotext", ["-v"], { encoding: "utf8" });
const hasPdftotext = !pdftotext.error && pdftotext.status === 0;

function compileFixture(): string {
  mkdirSync(testDirectory, { recursive: true });
  mkdirSync(cache, { recursive: true });
  writeFileSync(
    resolve(testDirectory, "document.tex"),
    readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8"),
  );
  const result = spawnSync(
    engine,
    ["document.tex", "--outdir", testDirectory, "--untrusted"],
    {
      cwd: testDirectory,
      env: { ...process.env, TECTONIC_CACHE_DIR: cache },
      encoding: "utf8",
      timeout: 120_000,
    },
  );
  expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
  const pdf = resolve(testDirectory, "document.pdf");
  expect(existsSync(pdf)).toBe(true);
  return pdf;
}

describe("section header inheritance in the compiled PDF", () => {
  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it.skipIf(!enabled)(
    "compiles the PAR-38 fixture with one header per linked chain",
    () => {
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, DEFAULT_SETTINGS).document).toEqual(fixture.document);
      expect(unrepresentableLatexFeatures(source)).toEqual([]);
      // Three sections, only section 2 unlinked: at most one header set per
      // linked chain, and section 3's boundary re-emits nothing.
      expect((source.match(/\\fancyhead\[/g) ?? []).length).toBe(2);
      expect(source).toContain("\\fancyhead[C]{FIRSTHEAD}");
      expect(source).toContain("\\fancyhead[C]{SECONDHEAD}");
      const lastBoundary = source.lastIndexOf("\\newgeometry");
      expect(source.slice(lastBoundary)).not.toContain("\\fancyhead");
      compileFixture();
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "shows section 2's header on section 2 and inherits it on section 3",
    () => {
      const pdf = compileFixture();
      const text = spawnSync("pdftotext", ["-layout", pdf, "-"], {
        encoding: "utf8",
      }).stdout;
      const pages = text.split("\f").filter((page) => page.trim().length > 0);
      expect(pages).toHaveLength(3);
      expect(pages[0]).toContain("FIRSTHEAD");
      expect(pages[0]).not.toContain("SECONDHEAD");
      expect(pages[0]).not.toContain("SECONDFOOT");
      expect(pages[1]).toContain("SECONDHEAD");
      expect(pages[1]).toContain("SECONDFOOT");
      expect(pages[1]).not.toContain("FIRSTHEAD");
      expect(pages[2]).toContain("SECONDHEAD");
      expect(pages[2]).toContain("SECONDFOOT");
      expect(pages[2]).not.toContain("FIRSTHEAD");
    },
    120_000,
  );
});
