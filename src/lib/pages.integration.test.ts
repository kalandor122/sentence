import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const enabled = process.env.SENTENCE_TECTONIC_TEST === "1";
const workspace = resolve(process.cwd());
const fixture = resolve(workspace, "qa", "fixtures", "PAR-03", "document.tex");
const testDirectory = resolve(workspace, ".tools", "tectonic-par03");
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

// pdftotext writes a form feed between pages; each page's footer sits on its
// own line, so the printed page number and its total can be read back exactly.
function pageTexts(pdf: string): string[] {
  const result = spawnSync("pdftotext", ["-layout", pdf, "-"], { encoding: "utf8" });
  return (result.stdout ?? "")
    .split("\f")
    .map((page) => page.trim())
    .filter((page) => page.length > 0);
}

function footerLine(page: string): string | null {
  const line = page
    .split(/\r?\n/)
    .map((text) => text.replace(/\s+/g, " ").trim())
    .find((text) => /^(?:i|ii|iii) of (?:i|ii|iii)$/.test(text));
  return line ?? null;
}

// A default footer prints the page number alone on the last line of the page.
function footerNumber(page: string): number | null {
  const lines = page
    .split(/\r?\n/)
    .map((text) => text.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .reverse();
  const line = lines.find((text) => /^\d+$/.test(text));
  return line === undefined ? null : Number(line);
}

describe("page numbering in the compiled PDF", () => {
  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it.skipIf(!enabled || !hasPdftotext)(
    "prints roman page numbers and the X of Y total on a roman fixture",
    () => {
      mkdirSync(testDirectory, { recursive: true });
      mkdirSync(cache, { recursive: true });
      writeFileSync(resolve(testDirectory, "document.tex"), readFileSync(fixture, "utf8"));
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
      const pages = pageTexts(pdf);
      expect(pages.length).toBe(3);
      // The fixture is one page per paragraph, so the page that prints iii is
      // the third page, as the acceptance line asks.
      expect(pages[2]).toContain("page three");
      // Roman numerals come from \pagenumbering{roman}: page 3 prints iii.
      expect(footerLine(pages[0])).toBe("i of iii");
      expect(footerLine(pages[1])).toBe("ii of iii");
      // X of Y: the last page's number is the total on every page.
      expect(footerLine(pages[2])).toBe("iii of iii");
    },
    180_000,
  );
});

describe("page numbering across sections in the compiled PDF", () => {
  const fixture = resolve(workspace, "qa", "fixtures", "PAR-39", "document.tex");
  const testDirectory = resolve(workspace, ".tools", "tectonic-par39");

  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it.skipIf(!enabled || !hasPdftotext)(
    "restarts section 2 at 1 while section 1 ends at 2 and section 3 keeps counting",
    () => {
      mkdirSync(testDirectory, { recursive: true });
      mkdirSync(cache, { recursive: true });
      writeFileSync(resolve(testDirectory, "document.tex"), readFileSync(fixture, "utf8"));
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
      const pages = pageTexts(pdf);
      expect(pages).toHaveLength(4);
      expect(pages[0]).toContain("Section one page one.");
      expect(pages[1]).toContain("Section one ends at two.");
      expect(pages[2]).toContain("Section two restarts at one.");
      expect(pages[3]).toContain("Section three continues.");
      // Section 1 ends at 2; section 2 restarts at 1; the continuing section 3
      // keeps counting from that reset.
      expect(pages.map(footerNumber)).toEqual([1, 2, 1, 2]);
    },
    180_000,
  );
});
