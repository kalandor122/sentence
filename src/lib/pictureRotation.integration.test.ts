import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";
import { inflateSync } from "node:zlib";
import { afterAll, describe, expect, it } from "vitest";
import { documentToLatex, latexToDocument } from "./latex";
import type { ProjectSettings, SentenceDocument } from "./types";

const enabled = process.env.SENTENCE_TECTONIC_TEST === "1";
const workspace = resolve(process.cwd());
const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-61");
const testDirectory = resolve(workspace, ".tools", "tectonic-par61");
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

const fixture = JSON.parse(
  readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
) as { document: SentenceDocument; settings: ProjectSettings };
const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");

function compileSourceText(text: string, name: string): string {
  const directory = resolve(testDirectory, name);
  mkdirSync(directory, { recursive: true });
  mkdirSync(cache, { recursive: true });
  writeFileSync(resolve(directory, "document.tex"), text);
  // The fixture includes its own graphic; copy it beside the source so Tectonic
  // resolves the same relative path the project would.
  for (const entry of readdirSync(fixtureDirectory, { withFileTypes: true })) {
    if (!entry.isFile() || entry.name === "sentence.json" || entry.name === "document.tex") {
      continue;
    }
    copyFileSync(resolve(fixtureDirectory, entry.name), resolve(directory, entry.name));
  }
  const result = spawnSync(
    engine,
    ["document.tex", "--outdir", directory, "--keep-logs", "--untrusted"],
    {
      cwd: directory,
      env: { ...process.env, TECTONIC_CACHE_DIR: cache },
      encoding: "utf8",
      timeout: 120_000,
    },
  );
  expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
  const pdf = resolve(directory, "document.pdf");
  expect(existsSync(pdf)).toBe(true);
  return pdf;
}

function compile(): string {
  return compileSourceText(source, "fixture");
}

type Matrix = [number, number, number, number, number, number];

// PDF matrix composition: `multiply(a, b)` applies b first, then a.
function multiply(a: Matrix, b: Matrix): Matrix {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
}

// The page box each image XObject covers, in points. graphicx rotates the
// picture by composing a quarter-turn matrix around the image placement, so
// walking the content stream's graphics state gives the rendered bounding box
// directly. xdvipdfmx Flate-compresses page content streams.
function imageBoxes(pdf: string): Array<{ width: number; height: number }> {
  const buffer = readFileSync(pdf);
  const latin = buffer.toString("latin1");
  const boxes: Array<{ width: number; height: number }> = [];
  for (const match of latin.matchAll(/stream\r?\n/g)) {
    const start = (match.index ?? 0) + match[0].length;
    const end = latin.indexOf("endstream", start);
    if (end < 0) continue;
    let text: string;
    try {
      text = inflateSync(buffer.subarray(start, end)).toString("latin1");
    } catch {
      continue;
    }
    if (!/\/Im\d+\s+Do/.test(text)) continue;
    const tokens = text.split(/\s+/);
    const stack: Matrix[] = [];
    let current: Matrix = [1, 0, 0, 1, 0, 0];
    for (let index = 0; index < tokens.length; index += 1) {
      const token = tokens[index];
      if (token === "q") {
        stack.push([...current]);
      } else if (token === "Q") {
        current = stack.pop() ?? [1, 0, 0, 1, 0, 0];
      } else if (token === "cm") {
        const values = tokens.slice(index - 6, index).map(Number);
        if (values.length === 6 && values.every(Number.isFinite)) {
          current = multiply(current, values as Matrix);
        }
      } else if (token === "Do" && /^\/Im\d+$/.test(tokens[index - 1] ?? "")) {
        const corners = [
          [0, 0],
          [1, 0],
          [0, 1],
          [1, 1],
        ].map(([x, y]) => [
          current[0] * x + current[2] * y + current[4],
          current[1] * x + current[3] * y + current[5],
        ]);
        const xs = corners.map(([x]) => x);
        const ys = corners.map(([, y]) => y);
        boxes.push({
          width: Math.max(...xs) - Math.min(...xs),
          height: Math.max(...ys) - Math.min(...ys),
        });
      }
    }
  }
  return boxes;
}

describe("picture rotation in the compiled PDF", () => {
  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it.skipIf(!enabled)(
    "emits and re-imports the rotated picture the fixture holds",
    () => {
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      // PAR-61 assertion: graphicx's angle= is written for the rotated picture,
      // with the default origin kept as the anchor.
      expect(source).toContain("\\includegraphics[angle=90]{figure.png}");
      expect(source).not.toContain("origin=");
      compile();
    },
    120_000,
  );

  it.skipIf(!enabled)(
    "renders a 90° portrait picture landscape with its bounding box swapped",
    () => {
      const uprightDocument: SentenceDocument = {
        type: "doc",
        content: [
          {
            type: "image",
            attrs: { src: "figure.png", alt: "Rotated figure", caption: "Rotated figure" },
          },
        ],
      };
      const uprightSource = documentToLatex(uprightDocument, fixture.settings);
      expect(uprightSource).not.toContain("angle=");
      const rotatedPdf = compileSourceText(source, "rotated");
      const uprightPdf = compileSourceText(uprightSource, "upright");

      const upright = imageBoxes(uprightPdf);
      const rotated = imageBoxes(rotatedPdf);
      expect(upright).toHaveLength(1);
      expect(rotated).toHaveLength(1);
      // The fixture's graphic is portrait (40×80 pt); after a quarter turn its
      // rendered box is the same extents with width and height swapped.
      expect(upright[0].height).toBeGreaterThan(upright[0].width);
      expect(rotated[0].width).toBeGreaterThan(rotated[0].height);
      expect(Math.abs(rotated[0].width - upright[0].height)).toBeLessThan(0.5);
      expect(Math.abs(rotated[0].height - upright[0].width)).toBeLessThan(0.5);
    },
    120_000,
  );
});
