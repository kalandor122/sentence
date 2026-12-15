import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { documentToLatex, latexToDocument, unrepresentableLatexFeatures } from "./latex";
import type { ProjectSettings, SentenceDocument } from "./types";

const enabled = process.env.SENTENCE_TECTONIC_TEST === "1";
const workspace = resolve(process.cwd());
const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-70");
const testDirectory = resolve(workspace, ".tools", "tectonic-par70");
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

describe("printing the compiled PDF (PAR-70)", () => {
  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it.skipIf(!enabled)(
    "compiles the PAR-70 fixture into the current PDF and replaces a stale build first",
    () => {
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const fixture = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as { document: SentenceDocument; settings: ProjectSettings };
      // The committed source is exactly what the visual model emits, and the
      // print flow adds nothing to it.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      expect(unrepresentableLatexFeatures(source)).toEqual([]);
      expect(source).not.toMatch(/\\(?:print|printto|printdocument|lpr)\b/);

      const directory = resolve(testDirectory, "stale-build");
      mkdirSync(directory, { recursive: true });
      mkdirSync(cache, { recursive: true });
      // Seed a previous build's PDF: the print compile must replace it with
      // the current source rather than hand the stale file to the printer.
      writeFileSync(resolve(directory, "document.pdf"), "%PDF-1.0\nstale\n");
      writeFileSync(resolve(directory, "document.tex"), source);
      const result = spawnSync(
        engine,
        [
          "document.tex",
          "--outdir",
          directory,
          "--keep-logs",
          "--keep-intermediates",
          "--untrusted",
        ],
        {
          cwd: directory,
          env: { ...process.env, TECTONIC_CACHE_DIR: cache },
          encoding: "utf8",
          timeout: 180_000,
        },
      );
      expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
      const pdf = resolve(directory, "document.pdf");
      expect(existsSync(pdf)).toBe(true);
      // The compiled PDF is the printable document, not the stale placeholder.
      expect(readFileSync(pdf).subarray(0, 5).toString("latin1")).toBe("%PDF-");
      expect(readFileSync(pdf).toString("latin1")).not.toContain("stale");
      if (!hasPdftotext) return;
      const text =
        spawnSync("pdftotext", ["-layout", pdf, "-"], { encoding: "utf8" }).stdout ?? "";
      expect(text).toContain("PAR70PRINT this page.");
    },
    180_000,
  );
});
