import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { documentToLatex, latexToDocument, unrepresentableLatexFeatures } from "./latex";
import type { DocumentNode, ProjectSettings, SentenceDocument } from "./types";

const enabled = process.env.SENTENCE_TECTONIC_TEST === "1";
const workspace = resolve(process.cwd());
const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-58");
const testDirectory = resolve(workspace, ".tools", "tectonic-par58");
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

interface PdfWord {
  text: string;
  x: number;
  y: number;
}

function pdfWords(pdf: string): PdfWord[] {
  const xml =
    spawnSync("pdftotext", ["-bbox", pdf, "-"], { encoding: "utf8" }).stdout ?? "";
  return [...xml.matchAll(
    /<word xMin="([\d.]+)" yMin="([\d.]+)"[^>]*>([^<]*)<\/word>/g,
  )].map((match) => ({
    x: Number(match[1]),
    y: Number(match[2]),
    text: match[3],
  }));
}

// The label and body of one item share a baseline; return both x positions.
function itemPositions(pdf: string, bodyText: string): { labelX: number; bodyX: number } {
  const words = pdfWords(pdf);
  const body = words.find((word) => word.text === bodyText);
  expect(body, `the word ${bodyText} in the PDF`).toBeDefined();
  const label = words.find(
    (word) =>
      /^[\dA-Za-z]+\.$/.test(word.text) && Math.abs(word.y - (body as PdfWord).y) < 1,
  );
  expect(label, `the list label beside ${bodyText}`).toBeDefined();
  return { labelX: (label as PdfWord).x, bodyX: (body as PdfWord).x };
}

// PDF user units are 1/72 inch, so one centimetre is 72 / 2.54 points.
const PT_PER_CM = 72 / 2.54;

function orderedDocument(attrs: Record<string, string | number>, text: string): SentenceDocument {
  const item: DocumentNode = {
    type: "listItem",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  };
  return {
    type: "doc",
    content: [{ type: "orderedList", attrs, content: [item] }],
  };
}

describe("list indentation and label alignment in the compiled PDF (PAR-58)", () => {
  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it("keeps the committed fixture in step with the exporter and parser", () => {
    const saved = fixture();
    const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
    expect(documentToLatex(saved.document, saved.settings)).toBe(source);
    expect(latexToDocument(source, saved.settings).document).toEqual(saved.document);
    expect(unrepresentableLatexFeatures(source)).toEqual([]);
    // PAR-58 assertion: options only for levels whose indent differs from the
    // default. The configured outer level carries every idiom key; the default
    // inner level carries no options at all.
    expect(source).toContain("\\usepackage{enumitem}");
    expect(source).toContain(
      "\\begin{itemize}[leftmargin=1.5cm,labelsep=0.5cm,labelwidth=0.7cm,align=left]",
    );
    expect(source).toContain("\\begin{itemize}\n\\item Inner item");
  });

  it.skipIf(!enabled)(
    "compiles the PAR-58 list layout fixture with enumitem",
    () => {
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      compile("fixture", source);
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "moves the label x-position by the configured left margin",
    () => {
      const saved = fixture();
      const twoCm = compile(
        "margin-2cm",
        documentToLatex(orderedDocument({ leftMargin: 2 }, "ALPHA"), saved.settings),
      );
      const threeCm = compile(
        "margin-3cm",
        documentToLatex(orderedDocument({ leftMargin: 3 }, "BRAVO"), saved.settings),
      );
      const narrow = itemPositions(twoCm, "ALPHA");
      const wide = itemPositions(threeCm, "BRAVO");
      // One extra centimetre of leftmargin moves the label and the body it
      // anchors by exactly one centimetre.
      expect(Math.abs(wide.labelX - narrow.labelX - PT_PER_CM)).toBeLessThan(0.5);
      expect(Math.abs(wide.bodyX - narrow.bodyX - PT_PER_CM)).toBeLessThan(0.5);
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "aligns the label left inside the configured label width",
    () => {
      const saved = fixture();
      const pdf = compile(
        "left-aligned",
        documentToLatex(
          orderedDocument(
            { leftMargin: 3, labelSep: 1, labelWidth: 2, labelAlign: "left" },
            "CHARLIE",
          ),
          saved.settings,
        ),
      );
      const { labelX, bodyX } = itemPositions(pdf, "CHARLIE");
      // With align=left the label starts at the left edge of its 2cm box and
      // the 1cm gap puts the body at 3cm from that edge, so the gap between
      // the two is labelsep + labelwidth.
      expect(Math.abs(bodyX - labelX - 3 * PT_PER_CM)).toBeLessThan(2);
    },
    120_000,
  );
});
