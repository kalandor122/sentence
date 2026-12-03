#!/usr/bin/env node
// Fidelity report: open every corpus paper in Sentence's own converter, write it
// back out, and measure what survived. Run qa/arxiv-corpus.mjs first.
// Usage: node qa/arxiv-roundtrip.mjs [corpusDir]
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { execFileSync } from "node:child_process";

const corpusDir = process.argv[2] ?? process.env.ARXIV_CORPUS ?? "/tmp/arxiv-corpus";
const corpusFile = join(corpusDir, "corpus.json");
if (!existsSync(corpusFile)) {
  console.error(`no corpus at ${corpusFile} — run qa/arxiv-corpus.mjs first`);
  process.exit(1);
}

// The converter is TypeScript; bundle it once so plain node can import it.
const bundleDir = "node_modules/.arxiv";
execFileSync("npx", [
  "esbuild", "src/lib/latex.ts", "src/lib/defaults.ts",
  "--bundle", "--format=esm", "--platform=node",
  "--loader:.css=empty", "--loader:.woff2=empty", "--loader:.woff=empty", "--loader:.ttf=empty",
  `--outdir=${bundleDir}`, "--log-level=error",
]);
const { latexToDocument, documentToLatex } = await import(`../${bundleDir}/latex.js`);
const { DEFAULT_SETTINGS } = await import(`../${bundleDir}/defaults.js`);

const envs = (tex) => {
  const found = {};
  for (const match of tex.matchAll(/\\begin\{([^}]+)\}/g)) found[match[1]] = (found[match[1]] ?? 0) + 1;
  return found;
};
const commands = (tex) => {
  const found = {};
  for (const match of tex.matchAll(/\\([a-zA-Z]{2,})/g)) found[match[1]] = (found[match[1]] ?? 0) + 1;
  return found;
};
const words = (tex) =>
  tex
    .replace(/\\begin\{[^}]*\}(\{[^}]*\})?/g, " ")
    .replace(/\\end\{[^}]*\}/g, " ")
    .replace(/\\[a-zA-Z]+\*?(\[[^\]]*\])?(\{[^}]*\})?/g, " ")
    .replace(/[{}$&_^~%]/g, " ")
    .split(/\s+/)
    .filter(Boolean).length;

/** Papers split sections into \input files; a Word-like editor sees one document. */
const inline = (file, depth = 0, seen = new Set()) => {
  if (depth > 6 || seen.has(file)) return "";
  seen.add(file);
  return readFileSync(file, "utf8").replace(/\\(?:input|include)\{([^}]+)\}/g, (whole, name) => {
    for (const candidate of [name, `${name}.tex`]) {
      const path = resolve(dirname(file), candidate);
      if (existsSync(path)) return inline(path, depth + 1, seen);
    }
    return whole;
  });
};

const rows = [];
for (const paper of JSON.parse(readFileSync(corpusFile, "utf8"))) {
  const main = join(paper.dir, "MAIN.tex");
  const raw = readFileSync(main, "utf8");
  const tex = inline(main);
  const row = { id: paper.id, split: /\\input\{|\\include\{/.test(raw), srcWords: words(tex), srcEnvs: envs(tex) };
  try {
    const parsed = latexToDocument(tex, DEFAULT_SETTINGS, true);
    const out = documentToLatex(parsed.document, parsed.settings);
    row.outWords = words(out);
    row.rawBlocks = parsed.document.content.filter((node) => node.type === "rawLatex").length;
    row.kept = Math.round((row.outWords / Math.max(row.srcWords, 1)) * 100);
    const src = commands(tex);
    const dst = commands(out);
    row.dropped = Object.entries(src)
      .filter(([name]) => !dst[name])
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([name, count]) => `${name}(${count})`);
    row.missingEnvs = Object.keys(row.srcEnvs).filter((name) => !(envs(out)[name] > 0));
    row.stable = documentToLatex(latexToDocument(out, parsed.settings, true).document, parsed.settings).length === out.length;
    row.error = null;
  } catch (error) {
    row.error = String(error.message ?? error).slice(0, 160);
    row.outWords = 0;
    row.kept = 0;
  }
  rows.push(row);
  console.log(
    `${paper.id.padEnd(14)} words ${String(row.srcWords).padStart(6)} → ${String(row.outWords).padStart(6)} ` +
      `(${String(row.kept).padStart(3)}%) ${row.error ? "ERROR " + row.error : ""}`,
  );
  if (row.missingEnvs?.length) console.log(`   missing envs: ${row.missingEnvs.join(", ")}`);
  if (row.dropped?.length) console.log(`   dropped commands: ${row.dropped.join(", ")}`);
}

const ok = rows.filter((row) => !row.error).sort((a, b) => a.kept - b.kept);
console.log(
  `\n${ok.length}/${rows.length} parsed · median fidelity ${ok.length ? ok[Math.floor(ok.length / 2)].kept : 0}%` +
    ` · stable ${rows.filter((row) => row.stable).length}/${rows.length}` +
    ` · split sources ${rows.filter((row) => row.split).length}`,
);
writeFileSync(join(corpusDir, "report.json"), JSON.stringify(rows, null, 2));
process.exitCode = rows.length && ok.length === rows.length ? 0 : 1;
