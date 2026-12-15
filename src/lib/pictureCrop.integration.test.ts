import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { documentToLatex, latexToDocument } from "./latex";
import type { ProjectSettings, SentenceDocument } from "./types";

const enabled = process.env.SENTENCE_TECTONIC_TEST === "1";
const workspace = resolve(process.cwd());
const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-60");
const testDirectory = resolve(workspace, ".tools", "tectonic-par60");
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
const hasPdftoppm = !spawnSync("pdftoppm", ["-v"], { encoding: "utf8" }).error;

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
  // A fixture with a figure carries its assets beside the source; Tectonic
  // resolves \includegraphics relative to the document.
  cpSync(resolve(fixtureDirectory, "assets"), resolve(directory, "assets"), {
    recursive: true,
  });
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

interface Ppm {
  width: number;
  height: number;
  pixel: (x: number, y: number) => [number, number, number];
}

// A P6 PPM is the raw colour page: whitespace-separated header tokens followed
// by one whitespace byte and width * height RGB triples.
function readPpm(path: string): Ppm {
  const data = readFileSync(path);
  let index = 0;
  const token = () => {
    while (index < data.length) {
      if (data[index] === 0x23) {
        while (index < data.length && data[index] !== 0x0a) index += 1;
        continue;
      }
      if ([0x20, 0x0a, 0x0d, 0x09].includes(data[index])) {
        index += 1;
        continue;
      }
      break;
    }
    const start = index;
    while (index < data.length && ![0x20, 0x0a, 0x0d, 0x09].includes(data[index])) {
      index += 1;
    }
    return data.toString("ascii", start, index);
  };
  expect(token()).toBe("P6");
  const width = Number(token());
  const height = Number(token());
  expect(Number(token())).toBe(255);
  // The PPM header ends with a single whitespace byte before the pixels.
  index += 1;
  const pixels = index;
  return {
    width,
    height,
    pixel: (x, y) => {
      const offset = pixels + (y * width + x) * 3;
      return [data[offset], data[offset + 1], data[offset + 2]];
    },
  };
}

interface RenderedImage {
  red: number;
  green: number;
  blue: number;
  width: number;
  height: number;
}

// The probe picture is chromatic while the page's text is black on white, so
// the bounding box of the red, green and blue pixels is the picture itself.
function renderedImage(pdf: string, directory: string, name: string): RenderedImage {
  const output = resolve(directory, name);
  const result = spawnSync(
    "pdftoppm",
    ["-r", "72", "-aa", "no", "-singlefile", pdf, output],
    { encoding: "utf8" },
  );
  expect(result.status).toBe(0);
  const ppm = readPpm(`${output}.ppm`);
  let red = 0;
  let green = 0;
  let blue = 0;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < ppm.height; y += 1) {
    for (let x = 0; x < ppm.width; x += 1) {
      const [r, g, b] = ppm.pixel(x, y);
      const isRed = r > 180 && g < 90 && b < 90;
      const isGreen = g > 180 && r < 90 && b < 90;
      const isBlue = b > 180 && r < 90 && g < 90;
      if (!isRed && !isGreen && !isBlue) continue;
      if (isRed) red += 1;
      else if (isGreen) green += 1;
      else blue += 1;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  return { red, green, blue, width: maxX - minX + 1, height: maxY - minY + 1 };
}

describe("picture crop in the compiled PDF (PAR-60)", () => {
  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it.skipIf(!enabled || !hasPdftoppm)(
    "removes the cropped bands and keeps the cropped aspect ratio",
    () => {
      const saved = fixture();
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(saved.document, saved.settings)).toBe(source);
      // PAR-60 assertion: trim and clip only for a crop, in left bottom right
      // top order, and the width follows the visible picture.
      expect(source).toContain("\\includegraphics[trim=20 0 0 10,clip,width=60.00bp]");

      const whole: SentenceDocument = {
        ...saved.document,
        content: saved.document.content.map((node) => {
          if (node.type !== "image") return node;
          const attrs = { ...(node.attrs ?? {}) };
          delete attrs.cropLeft;
          delete attrs.cropTop;
          return { ...node, attrs };
        }),
      };
      const wholeSource = documentToLatex(whole, saved.settings);
      expect(wholeSource).not.toContain("trim=");
      expect(wholeSource).not.toContain("clip");

      // The source round trip keeps the rectangle.
      const parsed = latexToDocument(source, saved.settings).document;
      const image = parsed.content?.find((node) => node.type === "image");
      expect(image?.attrs).toMatchObject({ cropLeft: 20, cropTop: 10 });

      const croppedPdf = compile("cropped", source);
      const wholePdf = compile("whole", wholeSource);
      const cropped = renderedImage(croppedPdf, resolve(testDirectory, "cropped"), "page");
      const full = renderedImage(wholePdf, resolve(testDirectory, "whole"), "page");

      // The probe's left band is green and its top band is blue. Cropping 20%
      // left and 10% top must leave neither colour on the page.
      expect(full.green).toBeGreaterThan(500);
      expect(full.blue).toBeGreaterThan(300);
      expect(cropped.green).toBe(0);
      expect(cropped.blue).toBe(0);

      // Cropping removes area instead of rescaling: the surviving red area is
      // the same at the same 0.75 scale, and the page keeps 80% x 90% of the
      // picture's visible colours.
      expect(cropped.red / full.red).toBeCloseTo(1, 1);
      const croppedArea = cropped.red + cropped.green + cropped.blue;
      const fullArea = full.red + full.green + full.blue;
      expect(croppedArea / fullArea).toBeCloseTo(0.8 * 0.9, 1);

      // The visible rectangle is 80x90 at that scale, so it keeps the cropped
      // picture's aspect ratio instead of stretching it.
      expect(cropped.width / cropped.height).toBeCloseTo(80 / 90, 1);
      expect(cropped.width).toBeLessThan(full.width);
      expect(cropped.height).toBeLessThan(full.height);
    },
    180_000,
  );
});
