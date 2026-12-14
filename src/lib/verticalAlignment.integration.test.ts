import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { documentToLatex, latexToDocument } from "./latex";
import type { ProjectSettings, SentenceDocument } from "./types";

const enabled = process.env.SENTENCE_TECTONIC_TEST === "1";
const workspace = resolve(process.cwd());
const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-53");
const testDirectory = resolve(workspace, ".tools", "tectonic-par53");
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
const hasPdftohtml = !spawnSync("pdftohtml", ["-v"], { encoding: "utf8" }).error;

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

function pdfXml(pdf: string): string {
  const result = spawnSync("pdftohtml", ["-xml", "-stdout", pdf], { encoding: "utf8" });
  expect(result.status).toBe(0);
  return result.stdout ?? "";
}

interface TextBox {
  top: number;
  height: number;
  text: string;
}

// pdf2html's XML gives every printed text line a top coordinate and glyph
// height, which is enough to compare one cell's vertical position with its row.
function textBoxes(xml: string): TextBox[] {
  return [...xml.matchAll(/<text\b([^>]*)>([^<]*)<\/text>/g)].map((match) => {
    const attrs = match[1];
    const number = (name: string) =>
      Number(attrs.match(new RegExp(`\\b${name}="([\\d.]+)"`))?.[1] ?? Number.NaN);
    return { top: number("top"), height: number("height"), text: match[2] };
  });
}

describe("cell vertical alignment in the compiled PDF (PAR-53)", () => {
  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it.skipIf(!enabled || !hasPdftohtml)(
    "centres the short cell of a tall row and round-trips the alignment",
    () => {
      const saved = fixture();
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      expect(documentToLatex(saved.document, saved.settings)).toBe(source);
      // The column spec carries array's m type for both centred columns.
      const spec = source.match(/\\begin\{tabular\}\{(.+)\}\n/)?.[1] ?? "";
      expect(spec.match(/m\{/g)).toHaveLength(2);
      expect(source).toContain("\\usepackage{array}");

      // The alignment survives a source round trip.
      const parsed = latexToDocument(source, { ...saved.settings, preamble: "" });
      expect(parsed.document).toEqual(saved.document);
      expect(parsed.settings.preamble).toBe("");
      expect(documentToLatex(parsed.document, parsed.settings)).toBe(source);

      const pdf = compile("fixture", source);
      const boxes = textBoxes(pdfXml(pdf));
      const tallLines = boxes.filter((box) => /PAR53(?!MID)[A-Z]+/.test(box.text));
      const middle = boxes.find((box) => box.text.includes("PAR53MID"));
      expect(tallLines.length, "the tall cell wraps onto several lines").toBeGreaterThanOrEqual(3);
      expect(middle, "the centred cell's text in the PDF").toBeDefined();
      const firstTop = Math.min(...tallLines.map((box) => box.top));
      const lastBottom = Math.max(...tallLines.map((box) => box.top + box.height));
      const rowCenter = (firstTop + lastBottom) / 2;
      const middleCenter = (middle?.top ?? 0) + (middle?.height ?? 0) / 2;
      // Centred: below the first line, above the last, and at the row's middle.
      expect(middleCenter).toBeGreaterThan(firstTop + 5);
      expect(middleCenter).toBeLessThan(lastBottom - 5);
      expect(Math.abs(middleCenter - rowCenter)).toBeLessThan(4);
    },
    180_000,
  );
});
