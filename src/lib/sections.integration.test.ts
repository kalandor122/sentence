import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const enabled = process.env.SENTENCE_TECTONIC_TEST === "1";
const workspace = resolve(process.cwd());
const fixture = resolve(workspace, "qa", "fixtures", "PAR-01", "document.tex");
const testDirectory = resolve(workspace, ".tools", "tectonic-par01");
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
// pdftotext -bbox reports where every word sits, which is how the two text
// margins become a number instead of an eyeball check.
const pdftotext = spawnSync("pdftotext", ["-v"], { encoding: "utf8" });
const hasPdftotext = !pdftotext.error;

function pageTextMargins(pdf: string): number[] {
  const result = spawnSync("pdftotext", ["-bbox", pdf, "-"], { encoding: "utf8" });
  const pages = [...(result.stdout ?? "").matchAll(/<page[^>]*>([\s\S]*?)<\/page>/g)];
  return pages.map((page) => {
    const words = [...page[1].matchAll(/xMin="([\d.]+)"/g)].map((word) => Number(word[1]));
    return Math.min(...words);
  });
}

describe("section page setup in the compiled PDF", () => {
  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it.skipIf(!enabled || !hasPdftotext)(
    "compiles the two-section fixture with different text margins",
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
      const margins = pageTextMargins(pdf);
      // \newgeometry starts the second section on its own page, so each page
      // carries one section's text block.
      expect(margins.length).toBeGreaterThanOrEqual(2);
      const differenceMm = (Math.abs(margins[1] - margins[0]) * 25.4) / 72;
      expect(differenceMm, `margins in points: ${margins.join(" / ")}`).toBeGreaterThanOrEqual(10);
    },
    180_000,
  );
});
