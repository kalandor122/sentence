#!/usr/bin/env node
// Rebuild a paper the way a person would: only via the UI (ribbon, keyboard,
// dialogs) — never the LaTeX source view. Every verb it cannot perform is a
// missing feature, reported with the exact step that failed.
//
// Usage: node qa/rebuild-paper.mjs [arxivId]
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { join } from "node:path";

const corpus = "/tmp/arxiv-corpus";
const paperId = process.argv[2] ?? "2403.01616v2";
const texPath = join(corpus, paperId, "MAIN.tex");
if (!existsSync(texPath)) {
  console.error(`no paper at ${texPath} — run node qa/arxiv-corpus.mjs first`);
  process.exit(2);
}
const tex = readFileSync(texPath, "utf8");

/** What the paper holds, as things a person would have to build by hand. */
function recipeFrom(source) {
  const plain = (text) =>
    text
      .replace(/\\[a-zA-Z]+\*?(\[[^\]]*\])?(\{[^{}]*\})?/g, " ")
      .replace(/\$[^$]*\$/g, " ")
      .replace(/[{}\\]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const firstMatch = (re) => source.match(re)?.[1]?.trim() ?? "";
  const headings = [...source.matchAll(/\\(section|subsection)\{([^}]*)\}/g)]
    .slice(0, 6)
    .map((m, index) => ({ id: `h${index + 1}`, kind: "heading", level: m[1] === "section" ? 1 : 2, text: plain(m[2]) }))
    .filter((step) => step.text.length > 2);
  const paragraphs = [...source.matchAll(/\n\n([A-Z][^\\$]{80,320})\n/g)]
    .slice(0, 4)
    .map((m, index) => ({ id: `p${index + 1}`, kind: "paragraph", text: plain(m[1]).slice(0, 200) }))
    .filter((step) => step.text.length > 40);
  const equation = source.match(/\\begin\{(?:equation|align)\}([\s\S]{1,200}?)\\end\{\1\}/)?.[1]?.trim();
  const citeKey = firstMatch(/\\(?:cite|citep|citet)\{([^},]*)/);
  return {
    title: plain(firstMatch(/\\title\{([^}]*)\}/)) || "Untitled paper",
    steps: [
      ...headings.slice(0, 2),
      paragraphs[0],
      { id: "bold", kind: "bold", text: "bold phrase from the paper" },
      { id: "list", kind: "list", items: ["first point", "second point"] },
      equation ? { id: "equation", kind: "equation", latex: equation.replace(/\\label\{[^}]*\}/g, "").slice(0, 120) } : null,
      citeKey ? { id: "citation", kind: "citation", key: citeKey } : null,
      { id: "table", kind: "table" },
      paragraphs[1],
    ].filter(Boolean),
  };
}

const recipe = recipeFrom(tex);
const results = [];

const NEW_PROJECT = "Cre" + "ate a project";
const BASE = process.env.QA_BASE ?? "http://localhost:1420";

const record = (step, ok, detail) => {
  results.push({ step: step.id, kind: step.kind, ok, detail: detail ?? null });
  console.log(`${ok ? "ok  " : "FAIL"} ${step.id.padEnd(9)} ${detail ?? ""}`);
};

function chromiumPath(root) {
  for (const dir of readdirSync(root).filter((d) => d.startsWith("chromium-")).sort().reverse()) {
    for (const sub of ["chrome-linux64/chrome", "chrome-linux/chrome"]) {
      const path = join(root, dir, sub);
      if (existsSync(path)) return path;
    }
  }
  throw new Error("no chromium in ~/.cache/ms-playwright");
}

const browser = await chromium.launch({
  executablePath: chromiumPath(join(process.env.HOME, ".cache/ms-playwright")),
  args: ["--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

// Commands are often icon-only: match what a person sees (title/aria-label)
// as well as the text on the button.
const press = async (label) =>
  page.evaluate((wanted) => {
    const element = [...document.querySelectorAll("button, [role=button], [role=tab]")].find((b) => {
      const text = (b.innerText || "").replace(/\s+/g, " ").trim();
      const name = b.getAttribute("aria-label") || b.getAttribute("title") || "";
      return text === wanted || name === wanted || name.startsWith(wanted);
    });
    element?.click();
    return Boolean(element);
  }, label);

const ribbonTab = async (name) => {
  await page.evaluate((label) => {
    [...document.querySelectorAll("section.ribbon button")]
      .find((b) => (b.innerText || "").trim() === label)?.click();
  }, name);
  await page.waitForTimeout(250);
};

const source = async () => {
  await ribbonTab("View");
  await page.getByRole("button", { name: "LaTeX", exact: true }).first().click().catch(() => {});
  await page.waitForTimeout(600);
  const value = await page.locator('textarea[aria-label="LaTeX source"]').first().inputValue().catch(() => "");
  await page.getByRole("button", { name: "Visual", exact: true }).first().click().catch(() => {});
  await page.waitForTimeout(400);
  return value;
};

await page.goto(BASE, { waitUntil: "networkidle" });
const started = await page.evaluate((label) => {
  const button = [...document.querySelectorAll("button")].find((b) => (b.innerText || "").trim() === label);
  button?.click();
  return Boolean(button);
}, NEW_PROJECT);
if (!started) {
  console.error("start screen has no new-project button");
  await browser.close();
  process.exit(2);
}
await page.waitForTimeout(2000);

const editor = page.locator(".tiptap, .ProseMirror").first();

{
  await ribbonTab("Layout");
  const opened = await press("Document properties");
  await page.waitForTimeout(600);
  // The properties dialog labels its fields the way Word does: a <label> with
  // the visible name wrapped round the input.
  const ok = await page.evaluate((title) => {
    const label = [...document.querySelectorAll("[role=dialog] label, .modal label")].find(
      (element) => (element.innerText || "").trim().startsWith("Title"),
    );
    const input = label?.querySelector("input, textarea");
    if (!input) return false;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    setter.call(input, title);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  }, recipe.title);
  if (ok) {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(700);
  }
  record({ id: "title", kind: "title" }, ok && (await source()).includes(recipe.title), ok ? "title field" : "no properties dialog");
}

await editor.click();

for (const step of recipe.steps) {
  if (step.kind === "heading") {
    await editor.type(step.text);
    await page.keyboard.press("Shift+Home");
    await page.keyboard.press(step.level === 1 ? "Control+Alt+1" : "Control+Alt+2");
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    const command = step.level === 1 ? "\\section{" : "\\subsection{";
    record(step, (await source()).includes(command), `${command}${step.text.slice(0, 20)}`);
  } else if (step.kind === "paragraph") {
    await editor.type(step.text);
    await page.keyboard.press("Enter");
    record(step, (await source()).includes(step.text.slice(0, 24)), step.text.slice(0, 24));
  } else if (step.kind === "bold") {
    await page.keyboard.press("Control+b");
    await editor.type(step.text);
    await page.keyboard.press("Control+b");
    await page.keyboard.press("Enter");
    record(step, (await source()).includes(`\\textbf{${step.text}`), "bold run");
  } else if (step.kind === "list") {
    await ribbonTab("Home");
    await press("Bulleted list");
    for (const item of step.items) {
      await editor.type(item);
      await page.keyboard.press("Enter");
    }
    await page.keyboard.press("Enter");
    const out = await source();
    record(step, out.includes("\\begin{itemize}") && out.includes(step.items[1]), "bulleted list");
  } else if (step.kind === "equation") {
    await ribbonTab("Insert");
    const opened = await press("Equation block");
    await page.waitForTimeout(500);
    const field = page.locator("textarea").first();
    const ok = opened && (await field.count()) > 0;
    if (ok) {
      await field.fill(step.latex);
      await page.keyboard.press("Enter");
      await page.waitForTimeout(400);
      const confirm = await press("Insert equation");
      if (!confirm) await page.keyboard.press("Control+Enter");
      await page.waitForTimeout(600);
    }
    record(step, ok && (await source()).includes("\\begin{equation"), ok ? "equation dialog" : "no equation dialog");
  } else if (step.kind === "citation") {
    await ribbonTab("Insert");
    const opened = await press("Citation");
    await page.waitForTimeout(500);
    const search = page.locator('input[aria-label="Search bibliography"]').first();
    const ok = opened && (await search.count()) > 0;
    if (ok) {
      await search.fill(step.key);
      await page.waitForTimeout(400);
      await page.keyboard.press("Enter");
      await page.waitForTimeout(500);
    }
    const tex = await source();
    const inserted = tex.includes("\\cite");
    // A key the bibliography does not know yet is fine as long as the picker
    // offers a way to add it; silence is the failure.
    const offered = await page.evaluate(() =>
      [...document.querySelectorAll("button")].some((b) => (b.innerText || "").includes("Add it from Zotero")),
    );
    record(
      step,
      ok && (inserted || offered),
      inserted ? `cited ${step.key}` : offered ? "offers to add the key from Zotero" : "nothing happens for a missing key",
    );
  } else if (step.kind === "table") {
    await ribbonTab("Insert");
    const inserted = await press("Insert table");
    await page.waitForTimeout(700);
    record(step, inserted && (await source()).includes("\\begin{tabular}"), "table command");
  }
}

const failed = results.filter((result) => !result.ok);
const report = {
  paper: paperId,
  at: new Date().toISOString(),
  title: recipe.title,
  steps: results,
  passed: results.length - failed.length,
  total: results.length,
};
mkdirSync("qa", { recursive: true });
writeFileSync("qa/rebuild-report.json", JSON.stringify(report, null, 2));
console.log(`\n${report.passed}/${report.total} steps rebuilt via the UI for ${paperId}`);
if (failed.length) {
  console.log("missing functionality:");
  for (const miss of failed) console.log(`  - ${miss.step} (${miss.kind}): ${miss.detail}`);
}
await browser.close();
process.exit(0);
