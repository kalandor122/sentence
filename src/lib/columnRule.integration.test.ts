import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { inflateSync } from "node:zlib";
import { afterAll, describe, expect, it } from "vitest";
import { documentToLatex } from "./latex";
import type { ProjectSettings, SentenceDocument } from "./types";

const enabled = process.env.SENTENCE_TECTONIC_TEST === "1";
const workspace = resolve(process.cwd());
const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-50");
const testDirectory = resolve(workspace, ".tools", "tectonic-par50");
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
const hasPdftohtml = !spawnSync("pdftohtml", ["-v"], { encoding: "utf8" }).error;
const hasPdfinfo = !spawnSync("pdfinfo", ["-v"], { encoding: "utf8" }).error;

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

// Only page content streams hold path operators; font streams are not Flate
// and are skipped, and the page stream is the one drawing text with Tf.
function contentStreams(pdf: string): string[] {
  const data = readFileSync(pdf).toString("latin1");
  const streams: string[] = [];
  for (const match of data.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    try {
      const stream = inflateSync(Buffer.from(match[1], "latin1")).toString("latin1");
      if (/\bBT\b/.test(stream) && /\bET\b/.test(stream) && /\bTf\b/.test(stream)) {
        streams.push(stream);
      }
    } catch {
      // Not a Flate stream (fonts, images): only page content streams matter.
    }
  }
  return streams;
}

type Matrix = [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

// Compose p -> m -> n using PDF's row-vector matrix convention.
function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[1] * n[2],
    m[0] * n[1] + m[1] * n[3],
    m[2] * n[0] + m[3] * n[2],
    m[2] * n[1] + m[3] * n[3],
    m[4] * n[0] + m[5] * n[2] + n[4],
    m[4] * n[1] + m[5] * n[3] + n[5],
  ];
}

function apply(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

interface PdfLine {
  x: number;
  y1: number;
  y2: number;
  width: number;
}

// A vertical stroked path is how xdvipdfmx draws a TeX rule such as
// multicols's \columnseprule: `q <width> w x y1 m x y2 l S Q`.
function verticalRules(pdf: string): PdfLine[] {
  const rules: PdfLine[] = [];
  for (const stream of contentStreams(pdf)) {
    const tokens =
      stream.match(/\[[^\]]*\]|\((?:\\.|[^\\)])*\)|<[^>]*>|\/[^\s\[\]()<>]+|[^\s\[\]()<>]+/g) ?? [];
    const states: { ctm: Matrix; lineWidth: number }[] = [];
    let ctm: Matrix = IDENTITY;
    let lineWidth = 1;
    let operands: number[] = [];
    let path: [number, number][] = [];
    for (const token of tokens) {
      if (!/^[A-Za-z*'"]+$/.test(token)) {
        const value = Number(token);
        if (Number.isFinite(value)) operands.push(value);
        continue;
      }
      if (token === "q") {
        states.push({ ctm, lineWidth });
      } else if (token === "Q") {
        const state = states.pop();
        if (state) ({ ctm, lineWidth } = state);
      } else if (token === "cm") {
        if (operands.length >= 6) {
          const values = operands.slice(-6) as Matrix;
          ctm = multiply(values, ctm);
        }
      } else if (token === "w") {
        if (operands.length >= 1) lineWidth = operands[operands.length - 1];
      } else if (token === "m") {
        if (operands.length >= 2) {
          path = [apply(ctm, operands[operands.length - 2], operands[operands.length - 1])];
        }
      } else if (token === "l") {
        if (operands.length >= 2) {
          path.push(apply(ctm, operands[operands.length - 2], operands[operands.length - 1]));
        }
      } else if (token === "S" || token === "s") {
        for (let index = 1; index < path.length; index += 1) {
          const [x1, y1] = path[index - 1];
          const [x2, y2] = path[index];
          if (Math.abs(x1 - x2) < 0.01 && Math.abs(y1 - y2) > 0.5) {
            rules.push({ x: (x1 + x2) / 2, y1, y2, width: lineWidth });
          }
        }
        path = [];
      } else if (token === "n" || token === "f" || token === "F" || token === "f*" || token === "B") {
        path = [];
      }
      operands = [];
    }
  }
  return rules;
}

function pageWidth(pdf: string): number {
  const result = spawnSync("pdfinfo", [pdf], { encoding: "utf8" });
  expect(result.status).toBe(0);
  const match = result.stdout.match(/Page size:\s+([0-9.]+)\s+x\s+[0-9.]+\s+pts/);
  expect(match, result.stdout).not.toBeNull();
  return Number(match?.[1]);
}

function pdfXml(pdf: string): string {
  const result = spawnSync("pdftohtml", ["-xml", "-stdout", pdf], { encoding: "utf8" });
  expect(result.status).toBe(0);
  return result.stdout ?? "";
}

function textBox(xml: string, word: string): { left: number; right: number; pageWidth: number } {
  const page = xml.match(/<page\b[^>]*\bwidth="([0-9.]+)"/);
  expect(page, "the pdf2xml page width").not.toBeNull();
  const textPattern = new RegExp(
    `<text[^>]*\\bleft="([0-9.]+)"[^>]*\\bwidth="([0-9.]+)"[^>]*>[^<]*${word}`,
  );
  const text = xml.match(textPattern);
  expect(text, `the ${word} text box`).not.toBeNull();
  return {
    left: Number(text?.[1]),
    right: Number(text?.[1]) + Number(text?.[2]),
    pageWidth: Number(page?.[1]),
  };
}

describe("column separator rule in the compiled PDF (PAR-50)", () => {
  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it.skipIf(!enabled || !hasPdftohtml || !hasPdfinfo)(
    "draws a vertical rule between the columns at the chosen width",
    () => {
      const saved = fixture();
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      expect(documentToLatex(saved.document, saved.settings)).toBe(source);
      // PAR-50 assertion: one columnseprule carrying the chosen width, only
      // inside a multicols document.
      expect(source).toContain("\\usepackage{multicol}");
      expect(source.match(/\\setlength\{\\columnseprule\}/g)).toHaveLength(1);
      expect(source).toContain("\\setlength{\\columnseprule}{1.5pt}");

      const pdf = compile("on", source);
      const rules = verticalRules(pdf);
      expect(rules).toHaveLength(1);
      const [rule] = rules;
      // xdvipdfmx maps one TeX point to 72/72.27 PDF points; the fixture's
      // 1.5pt rule strokes at that width.
      expect(rule.width).toBeCloseTo(1.5 * (72 / 72.27), 2);
      expect(Math.abs(rule.y2 - rule.y1)).toBeGreaterThan(1);

      const xml = pdfXml(pdf);
      const left = textBox(xml, "LEFTCOL");
      const right = textBox(xml, "RIGHTCOL");
      const ruleFraction = rule.x / pageWidth(pdf);
      expect(ruleFraction).toBeGreaterThan(left.right / left.pageWidth);
      expect(ruleFraction).toBeLessThan(right.left / right.pageWidth);
    },
    180_000,
  );

  it.skipIf(!enabled || !hasPdftohtml || !hasPdfinfo)(
    "writes nothing and draws no rule when the rule is off",
    () => {
      const saved = fixture();
      const offSource = documentToLatex(saved.document, {
        ...saved.settings,
        columnRule: false,
      });
      expect(offSource).not.toContain("columnseprule");
      expect(offSource).not.toContain("\\setlength{\\columnsep}");
      // A project saved before these settings existed exports the same source.
      const legacy = { ...saved.settings } as Partial<ProjectSettings>;
      delete legacy.columnRule;
      delete legacy.columnRuleWidth;
      delete legacy.columnGap;
      expect(documentToLatex(saved.document, legacy as ProjectSettings)).toBe(offSource);

      const pdf = compile("off", offSource);
      expect(verticalRules(pdf)).toHaveLength(0);
      const xml = pdfXml(pdf);
      expect(textBox(xml, "LEFTCOL").right).toBeLessThan(textBox(xml, "RIGHTCOL").left);
    },
    180_000,
  );
});
