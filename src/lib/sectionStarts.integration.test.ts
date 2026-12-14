import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { documentToLatex, latexToDocument } from "./latex";
import type { ProjectSettings, SentenceDocument } from "./types";

const enabled = process.env.SENTENCE_TECTONIC_TEST === "1";
const workspace = resolve(process.cwd());
const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-40");
const testDirectory = resolve(workspace, ".tools", "tectonic-par40");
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
const hasPdftotext = !pdftotext.error;

function compile(source: string): string {
  mkdirSync(testDirectory, { recursive: true });
  mkdirSync(cache, { recursive: true });
  writeFileSync(resolve(testDirectory, "document.tex"), source);
  const result = spawnSync(
    engine,
    ["document.tex", "--outdir", testDirectory, "--untrusted"],
    {
      cwd: testDirectory,
      env: { ...process.env, TECTONIC_CACHE_DIR: cache },
      encoding: "utf8",
      timeout: 180_000,
    },
  );
  expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
  const pdf = resolve(testDirectory, "document.pdf");
  expect(existsSync(pdf)).toBe(true);
  return pdf;
}

describe("section starts in the compiled PDF", () => {
  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it.skipIf(!enabled)(
    "compiles the PAR-40 odd-start fixture with a headerless blank page before the section",
    () => {
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      // PAR-40 assertion: \cleardoublepage only for the odd start, and the
      // blank page it inserts is given the empty style so no header prints.
      expect(source).toContain("\\cleardoublepage\n\\newgeometry{margin=1in}");
      expect(source).toContain(
        "\\renewcommand{\\cleardoublepage}{\\clearpage\\ifodd\\value{page}\\else\\hbox{}\\thispagestyle{empty}\\newpage\\fi}",
      );
      expect(
        source.slice(source.indexOf("\\begin{document}")).match(/\\cleardoublepage/g),
      ).toHaveLength(1);

      const pdf = compile(source);
      if (!hasPdftotext) return;
      const layout = spawnSync("pdftotext", ["-layout", pdf, "-"], {
        encoding: "utf8",
      }).stdout;
      const pages = layout.split("\f");
      // pdftotext ends the last page with a form feed, which leaves one empty
      // trailing split that is not a page.
      if (pages[pages.length - 1].trim() === "") pages.pop();
      expect(pages).toHaveLength(3);
      expect(pages[0]).toContain("PAR40HEADER");
      expect(pages[0]).toContain("PAR40ONE first section on page one.");
      // The odd-start section would have landed on page 2, so a blank page is
      // inserted and it carries neither the header nor any other text.
      expect(pages[1].trim()).toBe("");
      expect(pages[1]).not.toContain("PAR40HEADER");
      expect(pages[2]).toContain("PAR40HEADER");
      expect(pages[2]).toContain("PAR40TWO odd-start section on page three.");
      // The section lands on PDF page 3, an odd page, and keeps page numbering.
      const lines = pages[2]
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      expect(lines).toContain("3");
    },
    180_000,
  );
});
