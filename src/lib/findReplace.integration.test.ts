import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { getSchema } from "@tiptap/core";
import { history, undo } from "@tiptap/pm/history";
import { EditorState } from "@tiptap/pm/state";
import StarterKit from "@tiptap/starter-kit";
import { afterAll, describe, expect, it } from "vitest";
import { replaceDocumentMatches } from "../editor/find";
import { documentToLatex, latexToDocument, unrepresentableLatexFeatures } from "./latex";
import type { ProjectSettings, SentenceDocument } from "./types";

const enabled = process.env.SENTENCE_TECTONIC_TEST === "1";
const workspace = resolve(process.cwd());
const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-66");
const testDirectory = resolve(workspace, ".tools", "tectonic-par66");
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

describe("find and replace with options (PAR-66)", () => {
  const schema = getSchema([StarterKit]);
  const fixture = JSON.parse(
    readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
  ) as Fixture;
  const fixtureTex = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");

  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it.skipIf(!enabled)(
    "compiles the fixture and the match-case replace-all export, then undo restores the exact .tex",
    () => {
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(fixtureTex);
      expect(latexToDocument(fixtureTex, fixture.settings).document).toEqual(fixture.document);
      expect(unrepresentableLatexFeatures(fixtureTex)).toEqual([]);
      compile("fixture", fixtureTex);

      const doc = schema.nodeFromJSON(fixture.document);
      let state = EditorState.create({ doc, plugins: [history()] });
      const tr = replaceDocumentMatches(
        state,
        "cat",
        "dog",
        { matchCase: true, wholeWord: false },
        true,
        0,
      );
      expect(tr).not.toBeNull();
      state = state.apply(tr!);
      const replaced = state.doc.toJSON() as SentenceDocument;
      const replacedTex = documentToLatex(replaced, fixture.settings);
      expect(replacedTex).toContain("dog Cat Category dog");
      expect(replacedTex).not.toMatch(/\bcat\b/);
      expect(unrepresentableLatexFeatures(replacedTex)).toEqual([]);
      expect(latexToDocument(replacedTex, fixture.settings).document).toEqual(replaced);
      expect(documentToLatex(latexToDocument(replacedTex, fixture.settings).document, fixture.settings))
        .toBe(replacedTex);

      const pdf = compile("match-case", replacedTex);
      if (hasPdftotext) {
        const text = spawnSync("pdftotext", [pdf, "-"], { encoding: "utf8" }).stdout;
        expect(text).toContain("dog Cat Category dog");
        expect(text).not.toMatch(/\bcat\b/);
      }

      let undone = false;
      undo(state, (undoTr) => {
        state = state.apply(undoTr);
        undone = true;
      });
      expect(undone).toBe(true);
      expect(documentToLatex(state.doc.toJSON() as SentenceDocument, fixture.settings)).toBe(fixtureTex);
    },
    180_000,
  );

  it.skipIf(!enabled)(
    "compiles the whole-word replace-all export, skipping substrings",
    () => {
      const doc = schema.nodeFromJSON(fixture.document);
      const state = EditorState.create({ doc });
      const tr = replaceDocumentMatches(
        state,
        "cat",
        "dog",
        { matchCase: false, wholeWord: true },
        true,
        0,
      );
      expect(tr).not.toBeNull();
      const replaced = state.apply(tr!).doc.toJSON() as SentenceDocument;
      const replacedTex = documentToLatex(replaced, fixture.settings);
      expect(replacedTex).toContain("dog dog Category dog");
      expect(replacedTex).not.toMatch(/\bcat\b/i);
      expect(replacedTex).toContain("Category");
      expect(latexToDocument(replacedTex, fixture.settings).document).toEqual(replaced);

      const pdf = compile("whole-word", replacedTex);
      if (hasPdftotext) {
        const text = spawnSync("pdftotext", [pdf, "-"], { encoding: "utf8" }).stdout;
        expect(text).toContain("dog dog Category dog");
        expect(text).not.toMatch(/\bcat\b/i);
      }
    },
    180_000,
  );
});
