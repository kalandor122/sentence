import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { desmosToLatex } from "./desmosMath";

const enabled = process.env.SENTENCE_TECTONIC_TEST === "1";
const workspace = resolve(process.cwd());
const testDirectory = resolve(workspace, ".tools", "desmos-math-tectonic");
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

const SAMPLE_INPUTS = [
  "frac(1, x + 1)",
  "sqrt(x^2 + 1)",
  "sum_(n=1)^10 n^2",
  "int_0^1 x^2 dx",
  "lim_(x->0) sin(x)/x",
  "abs(x)",
  "log_2(x)",
  "x <= 1",
  "x >= 1",
  "x -> 0",
  "x != 0",
  "mod(a, b)",
  "floor(x)",
  "round(x)",
];

function sampleDocument(): string {
  const lines = SAMPLE_INPUTS.map(
    (input) => `\\[ ${desmosToLatex(input).latex} \\]`,
  );
  return [
    "\\documentclass{article}",
    "\\usepackage{amsmath,amssymb}",
    "\\begin{document}",
    ...lines,
    "\\end{document}",
    "",
  ].join("\n");
}

describe("bundled Tectonic compiles Desmos-converted math", () => {
  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it.skipIf(!enabled)(
    "compiles the section 3.10 sample document",
    () => {
      const source = sampleDocument();
      expect(source).toContain("\\frac{1}{x + 1}");
      expect(source).toContain("\\sqrt{x^{2} + 1}");
      expect(source).toContain("\\sum_{n=1}^{10} n^{2}");
      expect(source).toContain("\\int_{0}^{1} x^{2} dx");
      expect(source).toContain("\\lim_{x \\to 0} \\frac{\\sin(x)}{x}");
      expect(source).toContain("\\left|x\\right|");
      expect(source).toContain("\\log_{2}(x)");
      expect(source).toContain("x \\le 1");
      expect(source).toContain("x \\ge 1");
      expect(source).toContain("x \\to 0");
      expect(source).toContain("x \\ne 0");
      expect(source).toContain("a \\bmod b");
      expect(source).toContain("\\lfloor x \\rfloor");
      expect(source).toContain("\\operatorname{round}(x)");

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
          timeout: 120_000,
        },
      );
      expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
      expect(existsSync(resolve(testDirectory, "document.pdf"))).toBe(true);
    },
    120_000,
  );
});
