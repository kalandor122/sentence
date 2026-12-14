import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "./defaults";
import { documentToLatex, latexToDocument, unrepresentableLatexFeatures } from "./latex";
import type { ProjectSettings, SentenceDocument } from "./types";

const enabled = process.env.SENTENCE_TECTONIC_TEST === "1";
const workspace = resolve(process.cwd());
const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-48");
const testDirectory = resolve(workspace, ".tools", "tectonic-par48");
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
// TeX's pt is 1/72.27 inch; pdftotext reports PDF big points at 1/72 inch.
const TEX_PT_TO_PDF_PT = 72 / 72.27;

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

function wordBox(pdf: string, word: string): { xMin: number; yMin: number } {
  const result = spawnSync("pdftotext", ["-bbox", pdf, "-"], { encoding: "utf8" });
  expect(result.status, result.stderr).toBe(0);
  const match = (result.stdout ?? "").match(
    new RegExp(`<word xMin="([0-9.]+)" yMin="([0-9.]+)"[^>]*>${word}</word>`),
  );
  expect(match, `the word ${word} in the PDF`).not.toBeNull();
  return { xMin: Number(match?.[1]), yMin: Number(match?.[2]) };
}

describe("header and footer distance in the compiled PDF (PAR-48)", () => {
  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it.skipIf(!enabled)(
    "compiles the PAR-48 fixture with the change-only geometry options",
    () => {
      const saved = fixture();
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      expect(documentToLatex(saved.document, saved.settings)).toBe(source);
      // Row assertion: headsep/footskip appear only because the distances are
      // above geometry's 25 pt / 30 pt defaults, with the settings' values.
      expect(source).toContain(
        "\\usepackage[margin=1in,headheight=12pt,headsep=40pt,footskip=45pt]{geometry}",
      );
      expect(unrepresentableLatexFeatures(source)).toEqual([]);
      const parsed = latexToDocument(source, { ...saved.settings, preamble: "" });
      expect(parsed.document).toEqual(saved.document);
      expect(parsed.settings.headerDistance).toBe(40);
      expect(parsed.settings.footerDistance).toBe(45);
      expect(parsed.settings.preamble).toBe("");
      expect(documentToLatex(parsed.document, parsed.settings)).toBe(source);
      compile("fixture", source);

      const plain = documentToLatex(saved.document, {
        ...saved.settings,
        headerDistance: 25,
        footerDistance: 30,
      });
      expect(plain).not.toContain("headsep");
      expect(plain).not.toContain("footskip");
      expect(plain).not.toContain("headheight");
    },
    180_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "raising the header distance moves the header up by the delta while the body stays put",
    () => {
      const saved = fixture();
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      // The fixture raises the header distance from geometry's 25 pt default
      // to 40 pt and the footer distance from 30 pt to 45 pt.
      const baselineSource = documentToLatex(saved.document, {
        ...saved.settings,
        headerDistance: 25,
        footerDistance: 30,
      });
      const raised = compile("raised", source);
      const baseline = compile("baseline", baselineSource);
      const deltaPdfPt = 15 * TEX_PT_TO_PDF_PT;

      const headerRaised = wordBox(raised, "PAR48HEAD");
      const headerBaseline = wordBox(baseline, "PAR48HEAD");
      // Raising the header distance moves the header up (smaller y) by delta.
      expect(headerBaseline.yMin - headerRaised.yMin).toBeCloseTo(deltaPdfPt, 2);

      const bodyRaised = wordBox(raised, "PAR48BODY");
      const bodyBaseline = wordBox(baseline, "PAR48BODY");
      // The body stays put: same baseline and same left edge.
      expect(bodyRaised.yMin).toBeCloseTo(bodyBaseline.yMin, 3);
      expect(bodyRaised.xMin).toBeCloseTo(bodyBaseline.xMin, 3);

      // The footer distance follows the same derived footskip by its delta.
      const footerRaised = wordBox(raised, "PAR48FOOT");
      const footerBaseline = wordBox(baseline, "PAR48FOOT");
      expect(footerRaised.yMin - footerBaseline.yMin).toBeCloseTo(deltaPdfPt, 2);
    },
    180_000,
  );
});
