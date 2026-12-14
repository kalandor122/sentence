import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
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
const fixtureDirectory = resolve(workspace, "qa", "fixtures", "PAR-36");
const testDirectory = resolve(workspace, ".tools", "tectonic-par36");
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
const hasPdftotext = (() => {
  const probe = spawnSync("pdftotext", ["-v"], { encoding: "utf8" });
  return probe.error === undefined && probe.status === 0;
})();

const fixture = JSON.parse(
  readFileSync(resolve(fixtureDirectory, "sentence.json"), "utf8"),
) as { document: SentenceDocument; settings: ProjectSettings };
const source = readFileSync(resolve(fixtureDirectory, "document.tex"), "utf8");

function compileSourceText(text: string, name: string): string {
  const directory = resolve(testDirectory, name);
  mkdirSync(directory, { recursive: true });
  mkdirSync(cache, { recursive: true });
  writeFileSync(resolve(directory, "document.tex"), text);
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

function pdfText(pdf: string): string {
  return spawnSync("pdftotext", ["-layout", pdf, "-"], { encoding: "utf8" }).stdout ?? "";
}

// xdvipdfmx packs the page tree, named destinations and link annotations into
// Flate-compressed object streams, so read the objects after inflating them.
function pdfObjects(pdf: string): Map<number, string> {
  const buffer = readFileSync(pdf);
  const latin = buffer.toString("latin1");
  const bodies = new Map<number, string>();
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
    const header = latin.slice(Math.max(0, (match.index ?? 0) - 400), match.index ?? 0);
    if (!/\/Type\s*\/ObjStm\b/.test(header)) continue;
    const first = Number(/\/First\s+(\d+)/.exec(header)?.[1] ?? -1);
    const count = Number(/\/N\s+(\d+)/.exec(header)?.[1] ?? -1);
    if (first < 0 || count < 0) continue;
    const headerParts = text.slice(0, first).trim().split(/\s+/).map(Number);
    const entries: Array<[number, number]> = [];
    for (let index = 0; index + 1 < headerParts.length && entries.length < count; index += 2) {
      entries.push([headerParts[index], headerParts[index + 1]]);
    }
    entries.forEach(([id, offset], index) => {
      const bodyStart = first + offset;
      const bodyEnd =
        index + 1 < entries.length ? first + entries[index + 1][1] : text.length;
      bodies.set(id, text.slice(bodyStart, bodyEnd).trim());
    });
  }
  for (const match of latin.matchAll(/(\d+)\s+0\s+obj\b([\s\S]*?)endobj/g)) {
    const id = Number(match[1]);
    if (bodies.has(id) || match[2].includes("stream")) continue;
    bodies.set(id, match[2].trim());
  }
  return bodies;
}

describe("bookmarks and internal links in the compiled PDF", () => {
  afterAll(() => {
    if (enabled) rmSync(testDirectory, { recursive: true, force: true });
  });

  it.skipIf(!enabled)(
    "emits and re-imports the bookmark and internal link the fixture holds",
    () => {
      // The committed source is exactly what the visual model emits, so the
      // fixture cannot drift from the exporter while still compiling.
      expect(documentToLatex(fixture.document, fixture.settings)).toBe(source);
      expect(latexToDocument(source, fixture.settings).document).toEqual(fixture.document);
      // PAR-36 assertion: a target for the bookmark and a link only where the
      // document links, with the target emitted before its first use.
      expect(source.match(/\\hypertarget\{/g)).toHaveLength(1);
      expect(source.match(/\\hyperlink\{/g)).toHaveLength(1);
      expect(source).toContain("\\hypertarget{bm:anchor}{}");
      expect(source).toContain("\\hyperlink{bm:anchor}{PAR36LINK}");
      expect(source.indexOf("\\hypertarget{bm:anchor}{}")).toBeLessThan(
        source.indexOf("\\hyperlink{bm:anchor}"),
      );
      compile();
    },
    120_000,
  );

  it.skipIf(!enabled)(
    "points the link annotation at the bookmark anchor on the page it sits on",
    () => {
      const pdf = compile();
      const objects = pdfObjects(pdf);
      // The named destination for bm:anchor resolves to a page object and a
      // vertical position on that page.
      const namesBody = [...objects.values()].find((body) => /\/Names\s*\[/.test(body)) ?? "";
      const entry = /\(bm:anchor\)\s*(\d+)\s+0\s+R/.exec(namesBody);
      expect(entry, "the PDF names tree holds the bookmark target").not.toBeNull();
      const destinationBody = objects.get(Number(entry![1])) ?? "";
      const destination = /^\[\s*(\d+)\s+0\s+R\s*\/XYZ\s+(-?[\d.]+)\s+(-?[\d.]+)/.exec(
        destinationBody,
      );
      expect(destination, "the target is an XYZ destination on a page").not.toBeNull();
      const destinationPage = Number(destination![1]);
      const destinationY = Number(destination![3]);

      // The link annotation is attached to the second page and is a GoTo to
      // bm:anchor, so clicking it follows the destination above.
      const pagesBody = [...objects.values()].find((body) => /\/Type\s*\/Pages\b/.test(body)) ?? "";
      const kids = /\/Kids\s*\[([^\]]*)\]/.exec(pagesBody)?.[1] ?? "";
      const pageIds = [...kids.matchAll(/(\d+)\s+0\s+R/g)].map((match) => Number(match[1]));
      expect(pageIds).toHaveLength(2);
      const secondPage = objects.get(pageIds[1]) ?? "";
      const annotsRef = /\/Annots\s+(\d+)\s+0\s+R/.exec(secondPage);
      expect(annotsRef, "the second page carries the link annotation").not.toBeNull();
      const annotsBody = objects.get(Number(annotsRef![1])) ?? "";
      const annotationId = Number(/\[?\s*(\d+)\s+0\s+R/.exec(annotsBody)?.[1]);
      const annotation = objects.get(annotationId) ?? "";
      expect(annotation).toMatch(/\/Subtype\s*\/Link\b/);
      expect(annotation).toContain("/S/GoTo");
      expect(annotation).toContain("/D(bm:anchor)");
      expect(destinationPage).toBe(pageIds[0]);

      if (hasPdftotext) {
        const pages = pdfText(pdf).split("\f");
        expect(pages[0]).toContain("PAR36ANCHOR");
        expect(pages[1]).toContain("PAR36LINK");
        // The destination lands on the anchor line, not just the right page:
        // convert the anchor word's top from pdftotext's top-left origin to
        // the PDF's bottom-left coordinate and compare within a line height.
        const bbox = spawnSync("pdftotext", ["-bbox", pdf, "-"], { encoding: "utf8" }).stdout ?? "";
        const anchorWord = /<word xMin="[\d.]+" yMin="([\d.]+)"[^>]*>PAR36ANCHOR<\/word>/.exec(bbox);
        const pageHeight = Number(/<page width="[\d.]+" height="([\d.]+)"/.exec(bbox)?.[1] ?? 0);
        expect(anchorWord).not.toBeNull();
        expect(pageHeight).toBeGreaterThan(0);
        const anchorY = pageHeight - Number(anchorWord![1]);
        expect(Math.abs(destinationY - anchorY)).toBeLessThan(12);
      }
    },
    120_000,
  );

  it.skipIf(!enabled)(
    "emits a forward target before its first use and still jumps to its anchor",
    () => {
      const forward: SentenceDocument = {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: "Jump: " },
              {
                type: "text",
                text: "PAR36LINK",
                marks: [{ type: "link", attrs: { href: "#later" } }],
              },
              { type: "text", text: "." },
            ],
          },
          { type: "pageBreak" },
          {
            type: "heading",
            attrs: { level: 1 },
            content: [
              { type: "bookmark", attrs: { name: "later" } },
              { type: "text", text: "PAR36ANCHOR" },
            ],
          },
        ],
      };
      const latex = documentToLatex(forward, fixture.settings);
      const target = latex.indexOf("\\hypertarget{bm:later}{}");
      const firstUse = latex.indexOf("\\hyperlink{bm:later}");
      expect(target).toBeGreaterThanOrEqual(0);
      expect(firstUse).toBeGreaterThan(target);
      expect(latexToDocument(latex, fixture.settings).document).toEqual(forward);
      const pdf = compileSourceText(latex, "forward");
      const objects = pdfObjects(pdf);
      const pagesBody = [...objects.values()].find((body) => /\/Type\s*\/Pages\b/.test(body)) ?? "";
      const kids = /\/Kids\s*\[([^\]]*)\]/.exec(pagesBody)?.[1] ?? "";
      const pageIds = [...kids.matchAll(/(\d+)\s+0\s+R/g)].map((match) => Number(match[1]));
      expect(pageIds).toHaveLength(2);
      const namesBody = [...objects.values()].find((body) => /\/Names\s*\[/.test(body)) ?? "";
      const entry = /\(bm:later\)\s*(\d+)\s+0\s+R/.exec(namesBody);
      expect(entry, "the forward target is registered in the PDF names tree").not.toBeNull();
      const destinationBody = objects.get(Number(entry![1])) ?? "";
      expect(destinationBody).toMatch(new RegExp(`^\\[\\s*${pageIds[1]}\\s+0\\s+R`));
      expect(
        [...objects.values()].some(
          (body) =>
            /\/Subtype\s*\/Link\b/.test(body) &&
            body.includes("/S/GoTo") &&
            body.includes("/D(bm:later)"),
        ),
      ).toBe(true);
      if (hasPdftotext) {
        const pages = pdfText(pdf).split("\f");
        expect(pages[0]).toContain("PAR36LINK");
        expect(pages[1]).toContain("PAR36ANCHOR");
      }
    },
    120_000,
  );
});
