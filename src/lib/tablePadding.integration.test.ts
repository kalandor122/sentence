import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { inflateSync } from "node:zlib";
import { afterAll, describe, expect, it } from "vitest";
import { documentToLatex, latexToDocument, unrepresentableLatexFeatures } from "./latex";
import type { ProjectSettings, SentenceDocument } from "./types";

const enabled = process.env.SENTENCE_TECTONIC_TEST === "1";
const workspace = resolve(process.cwd());
const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-54");
const testDirectory = resolve(workspace, ".tools", "tectonic-par54");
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
const hasPdftotext = (() => {
  const probe = spawnSync("pdftotext", ["-v"], { encoding: "utf8" });
  return probe.error === undefined && probe.status === 0;
})();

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

// The table's \hline rules are horizontal stroked segments in the page content
// stream; the longest one is the table's full width.
function tableRuleWidth(pdf: string): number {
  const data = readFileSync(pdf).toString("latin1");
  const widths: number[] = [];
  for (const match of data.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let stream: string;
    try {
      stream = inflateSync(Buffer.from(match[1], "latin1")).toString("latin1");
    } catch {
      // Fonts and images are not page content streams.
      continue;
    }
    for (const line of stream.matchAll(
      /(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?) m (-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?) l\b/g,
    )) {
      const x1 = Number(line[1]);
      const y1 = Number(line[2]);
      const x2 = Number(line[3]);
      const y2 = Number(line[4]);
      if (Math.abs(y2 - y1) < 0.01) widths.push(Math.abs(x2 - x1));
    }
  }
  expect(widths.length, "horizontal table rules in the PDF").toBeGreaterThan(0);
  return Math.max(...widths);
}

// Distance between two row baselines, as the PDF prints them.
function rowBaselineDistance(pdf: string, first: string, second: string): number {
  const xml =
    spawnSync("pdftotext", ["-bbox", pdf, "-"], { encoding: "utf8" }).stdout ?? "";
  const yOf = (text: string) => {
    const match = xml.match(
      new RegExp(`<word xMin="[\\d.]+" yMin="([\\d.]+)"[^>]*>${text}</word>`),
    );
    expect(match, `the word ${text} in the PDF`).not.toBeNull();
    return Number(match?.[1]);
  };
  return Math.abs(yOf(second) - yOf(first));
}

describe("table cell padding and row height in the compiled PDF (PAR-54)", () => {
  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it("keeps the committed fixture in step with the exporter and parser", () => {
    const saved = fixture();
    const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(source);
    expect(latexToDocument(source, saved.settings).document).toEqual(saved.document);
    expect(unrepresentableLatexFeatures(source)).toEqual([]);
    // The commands live inside the table float group, not the preamble.
    const preamble = source.slice(0, source.indexOf("\\begin{document}"));
    expect(preamble).not.toContain("\\tabcolsep");
    expect(preamble).not.toContain("\\arraystretch");
    const table = source.slice(source.indexOf("\\begin{table}"));
    expect(table).toContain(
      "\\begin{table}[htbp]\n\\centering\n\\setlength{\\tabcolsep}{12pt}\n\\renewcommand{\\arraystretch}{1.5}\n",
    );
  });

  it("leaves a table at the defaults byte-identical", () => {
    const saved = fixture();
    const table = saved.document.content[0];
    const variant = (attrs?: Record<string, number>): SentenceDocument => ({
      type: "doc",
      content: [
        {
          type: "table",
          ...(attrs ? { attrs } : {}),
          content: table?.content ?? [],
        },
      ],
    });
    const without = documentToLatex(variant(), saved.settings);
    const explicitDefaults = documentToLatex(
      variant({ cellPadding: 6, rowHeight: 1 }),
      saved.settings,
    );
    expect(without).toBe(explicitDefaults);
    expect(without).not.toContain("\\tabcolsep");
    expect(without).not.toContain("\\arraystretch");
    expect(without).toContain("\\begin{table}[htbp]\n\\centering\n\\begin{tabular}{l}\n");
  });

  it.skipIf(!enabled || !hasPdftotext)(
    "widens the table by twice the padding and scales row height",
    () => {
      const saved = fixture();
      const table = saved.document.content[0];
      const variant = (attrs?: Record<string, number>): SentenceDocument => ({
        type: "doc",
        content: [
          {
            type: "table",
            ...(attrs ? { attrs } : {}),
            content: table?.content ?? [],
          },
        ],
      });
      const defaultPdf = compile("default", documentToLatex(variant(), saved.settings));
      const paddedPdf = compile(
        "padded",
        documentToLatex(variant({ cellPadding: 12 }), saved.settings),
      );
      const tallPdf = compile(
        "tall",
        documentToLatex(variant({ rowHeight: 1.5 }), saved.settings),
      );
      const fixturePdf = compile(
        "fixture",
        readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8"),
      );

      // TeX points are 1/72.27 inch while PDF user units are 1/72 inch, so a
      // 12 TeX pt length change measures 11.955 PDF pt.
      const texPoint = 72 / 72.27;
      const defaultWidth = tableRuleWidth(defaultPdf);
      const paddedWidth = tableRuleWidth(paddedPdf);
      const widened = paddedWidth - defaultWidth;
      // Increasing \tabcolsep from 6pt to 12pt pads both sides, so the table
      // widens by twice the 6pt change.
      expect(widened).toBeGreaterThan(2 * 6 * texPoint - 0.05);
      expect(widened).toBeLessThan(2 * 6 * texPoint + 0.05);
      // Row height does not change the table width, and padding does not move
      // the row baselines.
      expect(tableRuleWidth(tallPdf)).toBeCloseTo(defaultWidth, 1);
      expect(tableRuleWidth(fixturePdf)).toBeCloseTo(paddedWidth, 1);

      const defaultBaseline = rowBaselineDistance(defaultPdf, "Top", "Bottom");
      const tallBaseline = rowBaselineDistance(tallPdf, "Top", "Bottom");
      const fixtureBaseline = rowBaselineDistance(fixturePdf, "Top", "Bottom");
      // \arraystretch 1.5 scales the row height by 1.5 from the 1x default.
      expect(tallBaseline / defaultBaseline).toBeGreaterThan(1.48);
      expect(tallBaseline / defaultBaseline).toBeLessThan(1.52);
      expect(fixtureBaseline).toBeCloseTo(tallBaseline, 1);
      expect(rowBaselineDistance(paddedPdf, "Top", "Bottom")).toBeCloseTo(
        defaultBaseline,
        1,
      );
    },
    180_000,
  );
});
