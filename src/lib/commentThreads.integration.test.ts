import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { commentAnchors, normalizeCommentThreads, restoreCommentMarks } from "./comments";
import { documentToLatex, latexToDocument } from "./latex";
import type { CommentThread, DocumentNode, ProjectSettings, SentenceDocument } from "./types";

const enabled = process.env.SENTENCE_TECTONIC_TEST === "1";
const workspace = resolve(process.cwd());
const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-64");
const testDirectory = resolve(workspace, ".tools", "tectonic-par64");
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
const hasPdftotext = !spawnSync("pdftotext", ["-v"], { encoding: "utf8" }).error;

interface Fixture {
  document: SentenceDocument;
  settings: ProjectSettings;
  comments: CommentThread[];
}

function loadFixture(): Fixture {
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

function stripCommentMarks(document: SentenceDocument): SentenceDocument {
  const strip = (node: DocumentNode): DocumentNode => {
    const marks = node.marks?.filter((mark) => mark.type !== "comment");
    const next: DocumentNode = { ...node };
    if (marks && marks.length > 0) next.marks = marks;
    else delete next.marks;
    if (node.content) next.content = node.content.map(strip);
    return next;
  };
  return { ...document, content: document.content.map(strip) };
}

describe("comment replies and resolved threads (PAR-64)", () => {
  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it.skipIf(!enabled)(
    "compiles the fixture without comment markup and round-trips replies and resolved flags",
    () => {
      const fixture = loadFixture();
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      // PAR-64 assertion: the export is byte-identical with and without the
      // comment marks, replies and resolved flags.
      const plain = stripCommentMarks(fixture.document);
      expect(documentToLatex(plain, fixture.settings)).toBe(source);
      expect(source).toContain("PAR64 open passage and resolved passage.");
      for (const thread of fixture.comments) {
        expect(source).not.toContain(thread.body);
        for (const reply of thread.replies) expect(source).not.toContain(reply.body);
      }
      expect(source).not.toMatch(/\\comment|Sentence comment/);

      const parsed = latexToDocument(source, fixture.settings).document;
      expect(parsed).toEqual({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "PAR64 open passage and resolved passage." }],
          },
        ],
      });
      const restored = restoreCommentMarks(parsed, commentAnchors(fixture.document));
      expect(restored.detached).toEqual([]);
      expect(restored.document).toEqual(fixture.document);
      expect(normalizeCommentThreads(JSON.parse(JSON.stringify(fixture.comments)))).toEqual(
        fixture.comments,
      );

      const pdf = compile("fixture", source);
      if (hasPdftotext) {
        const text = spawnSync("pdftotext", ["-layout", pdf, "-"], {
          encoding: "utf8",
        }).stdout;
        expect(text).toContain("PAR64 open passage and resolved passage.");
        for (const thread of fixture.comments) {
          expect(text).not.toContain(thread.body);
          for (const reply of thread.replies) expect(text).not.toContain(reply.body);
        }
      }
    },
    180_000,
  );
});
