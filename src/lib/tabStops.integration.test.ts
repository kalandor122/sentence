import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { documentToLatex } from "./latex";
import type { ProjectSettings, SentenceDocument } from "./types";

const enabled = process.env.SENTENCE_TECTONIC_TEST === "1";
const workspace = resolve(process.cwd());
const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-51");
const testDirectory = resolve(workspace, ".tools", "tectonic-par51");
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

interface PdfWord {
  text: string;
  xMin: number;
  yMin: number;
  xMax: number;
}

const POINTS_PER_CM = 72 / 2.54;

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

function fixture(): Fixture {
  return JSON.parse(
    readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
  ) as Fixture;
}

function pdfWords(pdf: string): PdfWord[] {
  const result = spawnSync("pdftotext", ["-bbox", pdf, "-"], { encoding: "utf8" });
  expect(result.status).toBe(0);
  const words: PdfWord[] = [];
  for (const match of (result.stdout ?? "").matchAll(
    /<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="[\d.]+">([^<]*)<\/word>/g,
  )) {
    words.push({
      text: match[4],
      xMin: Number(match[1]),
      yMin: Number(match[2]),
      xMax: Number(match[3]),
    });
  }
  return words;
}

describe("tab stops in the compiled PDF (PAR-51)", () => {
  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it.skipIf(!enabled || !hasPdftotext)(
    "aligns a 2 cm left stop and an 8 cm right stop with a dot leader",
    () => {
      const saved = fixture();
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      expect(documentToLatex(saved.document, saved.settings)).toBe(source);
      const pdf = compile("fixture", source);
      const words = pdfWords(pdf);
      const alpha = words.find((word) => word.text === "Alpha");
      const beta = words.find((word) => word.text === "Beta");
      const gamma = words.find((word) => word.text === "Gamma");
      expect(alpha, "Alpha on the page").toBeDefined();
      expect(beta, "Beta on the page").toBeDefined();
      expect(gamma, "Gamma on the page").toBeDefined();
      // All three sit on the same text line.
      expect(Math.abs((beta?.yMin ?? 0) - (alpha?.yMin ?? 0))).toBeLessThan(1);
      expect(Math.abs((gamma?.yMin ?? 0) - (alpha?.yMin ?? 0))).toBeLessThan(1);
      // Left-aligned stop at 2 cm: Beta starts 2 cm from the line start.
      expect(((beta?.xMin ?? 0) - (alpha?.xMin ?? 0)) / POINTS_PER_CM).toBeCloseTo(2, 1);
      // Right-aligned stop at 8 cm: Gamma ends 8 cm from the line start.
      expect(((gamma?.xMax ?? 0) - (alpha?.xMin ?? 0)) / POINTS_PER_CM).toBeCloseTo(8, 1);
      // The dot leader fills the gap between Beta and Gamma.
      const dots = words.filter(
        (word) =>
          word.text === "." &&
          word.xMin > (beta?.xMax ?? 0) &&
          word.xMax < (gamma?.xMin ?? 0) &&
          Math.abs(word.yMin - (alpha?.yMin ?? 0)) < 1,
      );
      expect(dots.length).toBeGreaterThan(5);
    },
    180_000,
  );
});
