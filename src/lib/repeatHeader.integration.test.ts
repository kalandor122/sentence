import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "./defaults";
import { documentToLatex, latexToDocument } from "./latex";
import type { DocumentNode, ProjectSettings, SentenceDocument } from "./types";

const enabled = process.env.SENTENCE_TECTONIC_TEST === "1";
const workspace = resolve(process.cwd());
const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-52");
const testDirectory = resolve(workspace, ".tools", "tectonic-par52");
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

describe("repeat table header across pages (PAR-52)", () => {
  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it.skipIf(!enabled)(
    "emits longtable with endhead and round-trips the repeat-header flag",
    () => {
      const saved = JSON.parse(
        readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
      ) as Fixture;
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(saved.document, saved.settings)).toBe(source);
      expect(source).toContain("\\usepackage{longtable}");
      expect(source).toContain("\\begin{longtable}{ll}");
      expect(source).toContain("\\endfirsthead");
      expect(source).toContain("\\endhead");
      expect(source).toContain("\\endfoot");
      expect(source).not.toContain("tabularx");
      const parsed = latexToDocument(source, saved.settings);
      expect(parsed.document).toEqual(saved.document);
      expect(parsed.document.content[0]?.attrs?.repeatHeader).toBe(true);
    },
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "repeats the header row on page 2 of the 60-row fixture",
    () => {
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const pdf = compile("fixture", source);
      const layout = spawnSync("pdftotext", ["-layout", pdf, "-"], {
        encoding: "utf8",
      }).stdout;
      const pages = layout.split("\f").filter((page) => page.trim());
      expect(pages.length).toBeGreaterThanOrEqual(2);
      expect(pages[0]).toMatch(/Item\s+Value/);
      expect(pages[0]).toContain("Row 1");
      // The header row is printed again at the top of the continuation page,
      // ahead of the later rows.
      expect(pages[1]).toMatch(/Item\s+Value/);
      expect(pages[1]).toContain("Row 60");
    },
    180_000,
  );

  it.skipIf(!enabled)(
    "compiles a repeat-header table that also carries stored column widths",
    () => {
      const cell = (type: "tableHeader" | "tableCell", text: string): DocumentNode => ({
        type,
        content: [{ type: "paragraph", content: [{ type: "text", text }] }],
      });
      const document: SentenceDocument = {
        type: "doc",
        content: [
          {
            type: "table",
            attrs: { repeatHeader: true, columnWidths: [30, 70] },
            content: [
              {
                type: "tableRow",
                content: [cell("tableHeader", "Name"), cell("tableHeader", "Value")],
              },
              {
                type: "tableRow",
                content: [cell("tableCell", "alpha"), cell("tableCell", "1")],
              },
            ],
          },
        ],
      };
      const source = documentToLatex(document, { ...DEFAULT_SETTINGS, title: "" });
      expect(source).toContain("\\usepackage{array}");
      expect(source).toContain("\\begin{longtable}");
      expect(source).toContain("\\endhead");
      const pdf = compile("widths", source);
      if (hasPdftotext) {
        const layout = spawnSync("pdftotext", ["-layout", pdf, "-"], {
          encoding: "utf8",
        }).stdout;
        expect(layout).toMatch(/Name\s+Value/);
        expect(layout).toContain("alpha");
      }
    },
    180_000,
  );
});
