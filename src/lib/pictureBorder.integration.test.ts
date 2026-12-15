import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { documentToLatex, latexToDocument } from "./latex";
import type { ProjectSettings, SentenceDocument } from "./types";

const enabled = process.env.SENTENCE_TECTONIC_TEST === "1";
const workspace = resolve(process.cwd());
const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-62");
const testDirectory = resolve(workspace, ".tools", "tectonic-par62");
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
const hasPdftoppm = (() => {
  const probe = spawnSync("pdftoppm", ["-v"], { encoding: "utf8" });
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

function readGrayPgm(path: string): {
  width: number;
  height: number;
  pixel: (x: number, y: number) => number;
} {
  const data = readFileSync(path);
  let index = 0;
  const token = () => {
    while (index < data.length) {
      const byte = data[index];
      if (byte === 0x23) {
        while (index < data.length && data[index] !== 0x0a) index += 1;
        continue;
      }
      if (byte === 0x20 || byte === 0x0a || byte === 0x0d || byte === 0x09) {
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
  expect(token()).toBe("P5");
  const width = Number(token());
  const height = Number(token());
  expect(Number(token())).toBe(255);
  index += 1;
  return { width, height, pixel: (x, y) => data[index + y * width + x] };
}

function rasterize(name: string, pdf: string) {
  const output = resolve(testDirectory, name);
  const result = spawnSync(
    "pdftoppm",
    ["-r", "72", "-gray", "-aa", "no", "-singlefile", pdf, output],
    { encoding: "utf8" },
  );
  expect(result.status, result.stderr).toBe(0);
  return readGrayPgm(`${output}.pgm`);
}

// Dark pixels above the footer band: the fixture's picture is white, so only a
// drawn frame can put dark pixels there.
function darkBounds(
  page: ReturnType<typeof readGrayPgm>,
  yLimit: number,
): { count: number; minX: number; maxX: number; minY: number; maxY: number } {
  let count = 0;
  let minX = Infinity;
  let maxX = -1;
  let minY = Infinity;
  let maxY = -1;
  for (let y = 0; y < Math.min(page.height, yLimit); y += 1) {
    for (let x = 0; x < page.width; x += 1) {
      if (page.pixel(x, y) >= 200) continue;
      count += 1;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  return { count, minX, maxX, minY, maxY };
}

describe("picture border in the compiled PDF (PAR-62)", () => {
  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it.skipIf(!enabled || !hasPdftoppm)(
    "draws a visible 1 pt frame around the picture and none without a border",
    () => {
      const saved = fixture();
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      expect(documentToLatex(saved.document, saved.settings)).toBe(source);
      const parsed = latexToDocument(source, saved.settings);
      expect(parsed.document).toEqual(saved.document);
      expect(parsed.settings.preamble).toBe("");

      // PAR-62 assertion: the frame wrapper only when a border is set, width
      // and colour from tokens.
      expect(source.match(/\\fbox\{/g)).toHaveLength(1);
      expect(source).toContain("\\setlength{\\fboxrule}{1pt}");
      expect(source).toContain("\\color{accent}");
      expect(source).toContain("\\providecolor{accent}{HTML}{2B579A}");
      expect(source).toContain("\\usepackage{xcolor}");

      const bordered = compile("on", source);
      const borderedPage = rasterize("on-page", bordered);
      const yLimit = Math.floor(borderedPage.height * 0.7);
      const frame = darkBounds(borderedPage, yLimit);
      expect(frame.count).toBeGreaterThan(100);
      expect(frame.maxX - frame.minX).toBeGreaterThan(100);
      expect(frame.maxY - frame.minY).toBeGreaterThan(60);

      // Removing the border attributes leaves the plain picture byte for byte
      // and draws no frame at all.
      const plainContent = saved.document.content.map((node) => {
        const attrs = { ...(node.attrs ?? {}) };
        delete attrs.borderWidth;
        delete attrs.borderColor;
        return { ...node, attrs };
      });
      const plainSource = documentToLatex(
        { ...saved.document, content: plainContent },
        saved.settings,
      );
      expect(plainSource).toContain("\\includegraphics{assets/images/plot.png}");
      expect(plainSource).not.toContain("\\fbox");
      expect(plainSource).not.toContain("fboxrule");
      expect(plainSource).not.toContain("providecolor");
      expect(plainSource).not.toContain("xcolor");
      const plain = compile("off", plainSource);
      const plainPage = rasterize("off-page", plain);
      expect(darkBounds(plainPage, yLimit).count).toBe(0);
    },
    180_000,
  );
});
