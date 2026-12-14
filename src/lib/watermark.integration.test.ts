import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { inflateSync } from "node:zlib";
import { afterAll, describe, expect, it } from "vitest";
import { documentToLatex } from "./latex";
import type { ProjectSettings, SentenceDocument } from "./types";

const enabled = process.env.SENTENCE_TECTONIC_TEST === "1";
const workspace = resolve(process.cwd());
const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-46");
const testDirectory = resolve(workspace, ".tools", "tectonic-par46");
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

// draftwatermark stamps each page with \rotatebox{45}, which XeTeX writes as
// this rotation matrix in the page's content stream.
const ROTATION_MATRIX = /\.70710\d+ \.70710\d+ -\.70710\d+ \.70710\d+/g;

function rotationCount(pdf: string): number {
  const data = readFileSync(pdf).toString("latin1");
  let count = 0;
  for (const match of data.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    try {
      const stream = inflateSync(Buffer.from(match[1], "latin1")).toString("latin1");
      count += stream.match(ROTATION_MATRIX)?.length ?? 0;
    } catch {
      // Not a Flate stream (fonts, images): only page content streams matter.
    }
  }
  return count;
}

function pdfXml(pdf: string): string {
  const result = spawnSync("pdftohtml", ["-xml", "-stdout", pdf], { encoding: "utf8" });
  expect(result.status).toBe(0);
  return result.stdout ?? "";
}

function xmlPages(xml: string): string[] {
  return xml.split(/<page\b/).slice(1);
}

function watermarkFont(xml: string, page: string): { size: number; color: string } {
  const match = page.match(/<text[^>]*\bfont="(\d+)"[^>]*>CONFIDENTIAL<\/text>/);
  expect(match, "the watermark text on the page").not.toBeNull();
  const font = xml.match(
    new RegExp(`<fontspec id="${match?.[1]}" size="(\\d+)"[^>]*color="(#[0-9a-fA-F]+)"`),
  );
  expect(font, "the watermark's font spec").not.toBeNull();
  return { size: Number(font?.[1]), color: (font?.[2] ?? "").toLowerCase() };
}

describe("watermark in the compiled PDF (PAR-46)", () => {
  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it.skipIf(!enabled || !hasPdftohtml)(
    "prints the text diagonally on every page and honours scale and colour",
    () => {
      const saved = fixture();
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      expect(documentToLatex(saved.document, saved.settings)).toBe(source);

      const pdf = compile("on", source);
      const xml = pdfXml(pdf);
      const pages = xmlPages(xml);
      expect(pages).toHaveLength(2);
      expect(pages[0]).toContain("First page.");
      expect(pages[1]).toContain("Second page.");
      // The rotation matrix appears once per page: the text is diagonal, and
      // it ships on every page rather than only the first.
      expect(rotationCount(pdf)).toBe(pages.length);
      for (const page of pages) {
        const font = watermarkFont(xml, page);
        expect(font.color).toBe("#ff0000");
        expect(font.size).toBeGreaterThan(200);
      }

      // The fixture's 1.5x scale prints larger than the package's 1x default.
      const scaleOne = compile(
        "scale-one",
        documentToLatex(saved.document, { ...saved.settings, watermarkScale: 1 }),
      );
      const scaleOneXml = pdfXml(scaleOne);
      const baseFont = watermarkFont(scaleOneXml, xmlPages(scaleOneXml)[0]);
      const scaledFont = watermarkFont(xml, pages[0]);
      expect(scaledFont.size / baseFont.size).toBeCloseTo(1.5, 1);
    },
    180_000,
  );

  it.skipIf(!enabled || !hasPdftohtml)(
    "leaves the page unmarked when the watermark is turned off",
    () => {
      const saved = fixture();
      const offSource = documentToLatex(saved.document, { ...saved.settings, watermark: "" });
      expect(offSource).not.toContain("draftwatermark");
      expect(offSource).not.toContain("\\SetWatermarkText");
      // A project saved before the watermark settings existed exports the same
      // source: turning the feature off is byte-identical to the old export.
      const legacy = { ...saved.settings } as Partial<ProjectSettings>;
      delete legacy.watermark;
      delete legacy.watermarkScale;
      delete legacy.watermarkColor;
      expect(offSource).toBe(
        documentToLatex(saved.document, legacy as ProjectSettings),
      );
      const pdf = compile("off", offSource);
      expect(rotationCount(pdf)).toBe(0);
      const xml = pdfXml(pdf);
      expect(xml).not.toContain("CONFIDENTIAL");
      const pages = xmlPages(xml);
      expect(pages).toHaveLength(2);
      expect(pages[0]).toContain("First page.");
      expect(pages[1]).toContain("Second page.");
    },
    180_000,
  );
});
