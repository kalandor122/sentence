import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { documentToLatex, latexToDocument } from "./latex";
import type { ProjectSettings, SentenceDocument } from "./types";

const enabled = process.env.SENTENCE_TECTONIC_TEST === "1";
const workspace = resolve(process.cwd());
const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-59");
const testDirectory = resolve(workspace, ".tools", "tectonic-par59");
const cache = resolve(workspace, ".tools", "tectonic-cache");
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

function fixture(): Fixture {
  return JSON.parse(
    readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
  ) as Fixture;
}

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

describe("list start value and multilevel format (PAR-59)", () => {
  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it.skipIf(!enabled)(
    "emits start= and per-level multilevel labels and round-trips them",
    () => {
      const saved = fixture();
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(saved.document, saved.settings)).toBe(source);
      expect(latexToDocument(source, saved.settings).document).toEqual(saved.document);
      // PAR-59 assertion: start= only for a non-1 start, one label per level.
      expect(source).toContain("\\usepackage{enumitem}");
      expect(source).toContain("\\begin{enumerate}[start=5]\n\\item Fifth item.");
      expect(source).toContain("\\begin{enumerate}[label=\\arabic*]");
      expect(source).toContain(
        "\\begin{enumerate}[label=\\arabic{enumi}.\\arabic*]\n\\item Child one.",
      );
      expect(source).not.toContain("\\setcounter{enum");
    },
    180_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "prints 5, 6, 7 and the 1.1-style nested numbers in the fixture PDF",
    () => {
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const pdf = compile("fixture", source);
      const text = spawnSync("pdftotext", ["-layout", pdf, "-"], {
        encoding: "utf8",
      }).stdout;
      expect(text).toMatch(/\b5\.\s+Fifth item\./);
      expect(text).toMatch(/\b6\.\s+Sixth item\./);
      expect(text).toMatch(/\b7\.\s+Seventh item\./);
      expect(text).toMatch(/\b1\.1\s+Child one\./);
      expect(text).toMatch(/\b1\.2\s+Child two\./);
    },
    180_000,
  );
});
