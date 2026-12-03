#!/usr/bin/env node
// Download a small arXiv corpus (LaTeX sources) to /tmp/arxiv-corpus.
// Usage: node qa/arxiv-corpus.mjs [count]
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";

const count = Number(process.argv[2] ?? 10);
const out = process.env.ARXIV_CORPUS ?? "/tmp/arxiv-corpus";
mkdirSync(out, { recursive: true });

const search = "cat:cs.CL AND submittedDate:[202401010000 TO 202512310000]";
const feed = await (await fetch(
  `http://export.arxiv.org/api/query?search_query=${encodeURIComponent(search)}&start=0&max_results=${count * 4}&sortBy=relevance`,
)).text();

const entries = [...feed.matchAll(/<entry>([\s\S]*?)<\/entry>/g)]
  .map((match) => ({
    id: (/<id>http:\/\/arxiv\.org\/abs\/([^<]+)<\/id>/.exec(match[1]) ?? [])[1],
    title: (/<title>([\s\S]*?)<\/title>/.exec(match[1]) ?? [, ""])[1].replace(/\s+/g, " ").trim(),
  }))
  .filter((entry) => entry.id);

const picked = [];
for (const entry of entries) {
  if (picked.length >= count) break;
  const dir = join(out, entry.id.replace(/\//g, "_"));
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "source.eprint");
  try {
    execFileSync("curl", ["-sL", "-m", "90", "-o", file, `https://arxiv.org/e-print/${entry.id}`]);
    const main = extract(dir, file);
    if (!main) {
      console.error(`no LaTeX source: ${entry.id}`);
      continue;
    }
    picked.push({ ...entry, dir, main });
    console.log(`ok ${entry.id} (${main}) ${entry.title.slice(0, 50)}`);
  } catch (error) {
    console.error(`skip ${entry.id}: ${error.message}`);
  }
}

/** Unpack the e-print and pick the file that declares \documentclass. */
function extract(dir, file) {
  try {
    execFileSync("sh", [
      "-c",
      `cd "${dir}" && (tar xzf source.eprint 2>/dev/null || gzip -dc source.eprint > single.tex)`,
    ]);
  } catch {
    return null;
  }
  const tex = readdirSync(dir).filter((name) => name.endsWith(".tex"));
  for (const name of tex) {
    const body = execFileSync("cat", [join(dir, name)]).toString();
    if (body.includes("\\documentclass")) {
      writeFileSync(join(dir, "MAIN.tex"), body, "utf8");
      return name;
    }
  }
  if (tex.length === 1) {
    writeFileSync(join(dir, "MAIN.tex"), execFileSync("cat", [join(dir, tex[0])]).toString());
    return tex[0];
  }
  return null;
}

writeFileSync(join(out, "corpus.json"), JSON.stringify(picked, null, 2));
console.log(`\ncorpus: ${picked.length} papers in ${out}`);
