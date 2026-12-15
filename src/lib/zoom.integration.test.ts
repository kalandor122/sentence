import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { documentToLatex, latexToDocument } from "./latex";
import type { ProjectSettings, SentenceDocument, ZoomSetting } from "./types";

const enabled = process.env.SENTENCE_TECTONIC_TEST === "1";
const workspace = resolve(process.cwd());
const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-67");
const testDirectory = resolve(workspace, ".tools", "tectonic-par67");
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

const ZOOM_LEVELS: ZoomSetting[] = [
  { mode: "pageWidth", percent: 100 },
  { mode: "wholePage", percent: 100 },
  { mode: "custom", percent: 100 },
  { mode: "custom", percent: 125 },
];

describe("zoom presets in the compiled PDF (PAR-67)", () => {
  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it.skipIf(!enabled)(
    "exports byte-identical source at every zoom level and compiles it",
    () => {
      const saved = fixture();
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      expect(documentToLatex(saved.document, saved.settings)).toBe(source);
      for (const zoom of ZOOM_LEVELS) {
        expect(documentToLatex(saved.document, { ...saved.settings, zoom })).toBe(source);
      }
      const parsed = latexToDocument(source, saved.settings);
      expect(parsed.document).toEqual(saved.document);
      expect(parsed.settings.zoom).toEqual(saved.settings.zoom);
      const pdf = compile("fixture", source);
      expect(existsSync(pdf)).toBe(true);
    },
    180_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "renders the fixture text with the zoom view state stored in sentence.json",
    () => {
      const saved = fixture();
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      // The view zoom is stored in sentence.json and must not change a single
      // byte of the compiled source; the PDF still sets the document text.
      expect(documentToLatex(saved.document, saved.settings)).toBe(source);
      const pdf = compile("text", source);
      const text = spawnSync("pdftotext", [pdf, "-"], { encoding: "utf8" }).stdout ?? "";
      expect(text).toContain("Zoom changes the view, not the source.");
    },
    180_000,
  );
});
