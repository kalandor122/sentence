import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { documentToLatex, latexToDocument, unrepresentableLatexFeatures } from "./latex";
import type { ProjectSettings, SentenceDocument } from "./types";

const enabled = process.env.SENTENCE_TECTONIC_TEST === "1";
const workspace = resolve(process.cwd());
const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-55");
const testDirectory = resolve(workspace, ".tools", "tectonic-par55");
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

// The left edge of a word as the PDF lays it out, in PDF points.
function wordX(pdf: string, text: string): number {
  const xml = spawnSync("pdftotext", ["-bbox", pdf, "-"], { encoding: "utf8" }).stdout ?? "";
  const match = xml.match(
    new RegExp(`<word xMin="([\\d.]+)" yMin="[\\d.]+" xMax="[\\d.]+" yMax="[\\d.]+">${text}</word>`),
  );
  expect(match, `the word ${text} in the PDF`).not.toBeNull();
  return Number(match?.[1]);
}

describe("table horizontal alignment in the compiled PDF (PAR-55)", () => {
  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it("keeps the committed fixture in step with the exporter and parser", () => {
    const saved = fixture();
    const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(source);
    expect(latexToDocument(source, saved.settings).document).toEqual(saved.document);
    expect(unrepresentableLatexFeatures(source)).toEqual([]);
    expect(saved.document.content[0]?.attrs?.tableAlign).toBe("right");
    expect(source).toContain("\\begin{table}[htbp]\n\\raggedleft\n\\begin{tabular}{l}");
    expect(source).not.toContain("\\centering");
  });

  it.skipIf(!enabled || !hasPdftotext)(
    "places a narrow table flush left, centred and flush right",
    () => {
      const saved = fixture();
      const table = saved.document.content[0];
      const variant = (tableAlign?: "left" | "center" | "right"): SentenceDocument => ({
        type: "doc",
        content: [
          {
            type: "table",
            ...(tableAlign ? { attrs: { tableAlign } } : {}),
            content: table?.content ?? [],
          },
        ],
      });
      const leftPdf = compile("left", documentToLatex(variant("left"), saved.settings));
      const centerPdf = compile("center", documentToLatex(variant(), saved.settings));
      const rightPdf = compile("right", documentToLatex(variant("right"), saved.settings));
      const fixturePdf = compile(
        "fixture",
        readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8"),
      );

      const leftX = wordX(leftPdf, "Value");
      const centerX = wordX(centerPdf, "Value");
      const rightX = wordX(rightPdf, "Value");
      const fixtureX = wordX(fixturePdf, "Value");
      // The table moves right by the empty space on either side of the
      // centred default: same table width, symmetric 1in margins.
      expect(centerX - leftX).toBeGreaterThan(40);
      expect(rightX - centerX).toBeGreaterThan(40);
      expect(Math.abs((centerX - leftX) - (rightX - centerX))).toBeLessThan(1);
      // The committed fixture is the right-aligned variant.
      expect(Math.abs(fixtureX - rightX)).toBeLessThan(0.5);
    },
    180_000,
  );
});
