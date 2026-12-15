import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { documentToLatex, latexToDocument } from "./latex";
import { acceptRevisions, pendingRevisions, rejectRevisions } from "./revisions";
import type { ProjectSettings, Revision, SentenceDocument } from "./types";

const enabled = process.env.SENTENCE_TECTONIC_TEST === "1";
const workspace = resolve(process.cwd());
const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-63");
const testDirectory = resolve(workspace, ".tools", "tectonic-par63");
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
const insertedWords = ["zulu", "kilo", "lima", "mike"];
const deletedWords = ["delta", "foxtrot"];

interface Fixture {
  document: SentenceDocument;
  settings: ProjectSettings;
}

interface Review {
  revisions: Revision[];
}

function fixture(): Fixture {
  return JSON.parse(
    readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
  ) as Fixture;
}

function review(): Review {
  return JSON.parse(
    readFileSync(resolve(fixtureDirectory, "review.json"), "utf8"),
  ) as Review;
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

function pdfText(pdf: string): string {
  const result = spawnSync("pdftotext", [pdf, "-"], { encoding: "utf8" });
  expect(result.status).toBe(0);
  return result.stdout ?? "";
}

describe("accept or reject all revisions in the compiled PDF (PAR-63)", () => {
  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it.skipIf(!enabled)(
    "compiles the clean accepted export and round-trips it",
    () => {
      const saved = fixture();
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const revisions = review().revisions;
      expect(documentToLatex(saved.document, saved.settings)).toBe(source);
      expect(latexToDocument(source, saved.settings).document).toEqual(saved.document);

      const accepted = acceptRevisions(
        revisions,
        pendingRevisions(revisions).map((revision) => revision.id),
      );
      expect(pendingRevisions(accepted)).toEqual([]);
      const acceptedSource = documentToLatex(saved.document, saved.settings);
      expect(acceptedSource).toBe(source);

      const pdf = compile("accepted", acceptedSource);
      if (hasPdftotext) {
        const text = pdfText(pdf);
        for (const word of insertedWords) expect(text).toContain(word);
        for (const word of deletedWords) expect(text).not.toMatch(new RegExp(`\\b${word}\\b`));
        expect(text).not.toMatch(/revision|Tracked edit|Ada/);
      }
    },
    180_000,
  );

  it.skipIf(!enabled)(
    "Reject All restores and compiles the byte-identical pre-edit export",
    () => {
      const saved = fixture();
      const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");
      const revisions = review().revisions;
      const pending = pendingRevisions(revisions);
      const preEditDocument = revisions[revisions.length - 1].beforeDocument!;
      const { document: rejected, revisions: reviewed } = rejectRevisions(
        saved.document,
        revisions,
        pending.map((revision) => revision.id),
      );
      expect(pendingRevisions(reviewed)).toEqual([]);
      expect(rejected).toEqual(preEditDocument);

      const preEditSource = documentToLatex(preEditDocument, saved.settings);
      const rejectedSource = documentToLatex(rejected, saved.settings);
      expect(rejectedSource).toBe(preEditSource);
      expect(rejectedSource).not.toBe(source);
      expect(latexToDocument(rejectedSource, saved.settings).document).toEqual(preEditDocument);

      const pdf = compile("rejected", rejectedSource);
      if (hasPdftotext) {
        const text = pdfText(pdf);
        for (const word of deletedWords) expect(text).toContain(word);
        for (const word of insertedWords) expect(text).not.toContain(word);
        expect(text).not.toMatch(/revision|Tracked edit|Ada/);
      }
    },
    180_000,
  );
});
