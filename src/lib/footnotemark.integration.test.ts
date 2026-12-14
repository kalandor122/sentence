import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { documentToLatex, latexToDocument } from "./latex";
import type { ProjectSettings, SentenceDocument } from "./types";

const enabled = process.env.SENTENCE_TECTONIC_TEST === "1";
const workspace = resolve(process.cwd());
const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-33");
const testDirectory = resolve(workspace, ".tools", "tectonic-par33");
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

function fixture(): Fixture {
  return JSON.parse(
    readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
  ) as Fixture;
}

describe("custom footnote marks in the compiled PDF (PAR-33)", () => {
  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it.skipIf(!enabled)(
    "emits the footnotemark/footnotetext pair and round-trips the mark",
    () => {
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const saved = fixture();
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(saved.document, saved.settings)).toBe(source);
      // PAR-33 assertion: the custom-mark note uses the pair, never \footnote.
      expect(source).toContain("\\footnotemark[5]\\footnotetext[5]{Custom mark note.}");
      expect(source).not.toContain("\\footnote{Custom mark note.}");
      expect(source).toContain("\\footnote{First automatic note.}");
      expect(source).toContain("\\footnote{Next automatic note.}");

      const parsed = latexToDocument(source, saved.settings).document;
      const custom = parsed.content?.[0]?.content?.find(
        (node) => node.type === "footnote" && node.attrs?.mark === "5",
      );
      expect(custom?.attrs).toEqual({ text: "Custom mark note.", mark: "5" });
      expect(documentToLatex(parsed, saved.settings)).toBe(source);
    },
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "renders the custom mark as typed while automatic footnotes keep their numbering",
    () => {
      const pdf = compile(
        "fixture",
        readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8"),
      );
      const layout = spawnSync("pdftotext", ["-layout", pdf, "-"], {
        encoding: "utf8",
      }).stdout;
      // The mark prints as typed and does not consume a number: the automatic
      // notes before and after remain 1 and 2.
      expect(layout).toContain("Alpha1 custom5 beta2");
      expect(layout).toMatch(/\n\s*1\s+First automatic note\./);
      expect(layout).toMatch(/\n\s*5\s+Custom mark note\./);
      expect(layout).toMatch(/\n\s*2\s+Next automatic note\./);
    },
    120_000,
  );

  it.skipIf(!enabled || !hasPdftotext)(
    "compiles a symbol mark without changing the automatic numbering",
    () => {
      const saved = fixture();
      const document: SentenceDocument = {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: "Star" },
              { type: "footnote", attrs: { text: "Star note.", mark: "*" } },
              { type: "text", text: " auto" },
              { type: "footnote", attrs: { text: "Automatic note." } },
            ],
          },
        ],
      };
      const source = documentToLatex(document, saved.settings);
      expect(source).not.toContain("\\footnote{Star note.}");
      expect(source).toContain("\\footnotemark[0]");
      expect(source).toContain("\\footnotetext[0]{Star note.}");
      expect(latexToDocument(source, saved.settings).document.content?.[0]?.content).toEqual(
        document.content[0]?.content,
      );
      const pdf = compile("symbol-mark", source);
      const layout = spawnSync("pdftotext", ["-layout", pdf, "-"], {
        encoding: "utf8",
      }).stdout;
      expect(layout).toContain("Star* auto1");
      expect(layout).toMatch(/\n\s*\*\s+Star note\./);
      expect(layout).toMatch(/\n\s*1\s+Automatic note\./);
    },
    120_000,
  );
});
