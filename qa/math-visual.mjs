#!/usr/bin/env node
// Sentence visual math QA. Drives the real equation dialog in Chromium against
// the Vite dev server and checks the MathLive field, palette templates,
// validation, editing and LaTeX export paths. Prints PASS/FAIL per check and
// exits non-zero when any check fails.
//
// QA_BASE=http://localhost:1424 node qa/math-visual.mjs

import { chromium } from "playwright-core";
import { readdirSync } from "node:fs";
import { join } from "node:path";

const BASE = process.env.QA_BASE || "http://localhost:1420";
const failures = [];
const results = [];

function chromiumPath() {
  const root = `${process.env.HOME}/.cache/ms-playwright`;
  const dirs = readdirSync(root).filter((d) => d.startsWith("chromium-")).sort();
  for (const d of dirs.reverse()) {
    for (const sub of ["chrome-linux64/chrome", "chrome-linux/chrome"]) {
      const p = join(root, d, sub);
      try { readdirSync(p.replace(/\/chrome$/, "")); return p; } catch {}
    }
  }
  throw new Error("no chromium in ~/.cache/ms-playwright");
}

function check(name, ok, detail) {
  results.push({ name, ok });
  if (ok) console.log(`PASS ${name}`);
  else {
    failures.push({ name, detail: detail ?? null });
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

const browser = await chromium.launch({ executablePath: chromiumPath(), args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

const dialogOpen = () =>
  page.evaluate(() => Boolean(document.querySelector('[role="dialog"]')));
const mathFieldValue = () =>
  page.evaluate(() => document.querySelector("math-field")?.value ?? null);
const primaryButtonDisabled = () =>
  page.evaluate(() => document.querySelector("button.primary-button")?.disabled ?? null);

async function waitForMathField() {
  await page.waitForFunction(() => {
    const field = document.querySelector("math-field");
    return Boolean(customElements.get("math-field")) &&
      Boolean(field) &&
      field.mathVirtualKeyboardPolicy === "manual";
  });
  await page.waitForTimeout(120);
}

function ribbonTab(name) {
  return page
    .getByRole("tab", { name, exact: true })
    .or(page.getByRole("button", { name, exact: true }))
    .first();
}

async function openEquationDialog(label) {
  await ribbonTab("Insert").click();
  await page.waitForTimeout(120);
  await page.getByRole("button", { name: new RegExp(label, "i") }).first().click();
  await page.waitForFunction(() => Boolean(document.querySelector('[role="dialog"]')));
  await waitForMathField();
}

async function clearMathField() {
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await page.waitForTimeout(100);
}

try {
  // 1. Start screen -> new project -> Insert tab -> Equation block
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.waitForTimeout(600);
  const startText = await page.evaluate(() => document.body.innerText);
  check("start screen renders", /New document|Create a project/i.test(startText));

  await page.getByRole("button", { name: /create a project|new document/i }).first().click();
  await page.waitForTimeout(900);
  const editorText = await page.evaluate(() => document.body.innerText);
  check("editor opens", /Insert/i.test(editorText));

  await ribbonTab("Insert").click();
  await page.waitForTimeout(150);
  await page.getByRole("button", { name: /Equation block/i }).first().click();
  await page.waitForFunction(() => Boolean(document.querySelector('[role="dialog"]')));
  await waitForMathField();
  check(
    "Equation block opens the dialog with an upgraded math-field",
    (await dialogOpen()) &&
      (await page.evaluate(() => Boolean(customElements.get("math-field")) && Boolean(document.querySelector("math-field")))),
  );

  // 2. Virtual keyboard cannot cover the dialog; palette and Insert stay clickable
  const visual = await page.evaluate(() => {
    const field = document.querySelector("math-field");
    const root = field?.shadowRoot;
    const toggle = root?.querySelector('[part="virtual-keyboard-toggle"]');
    const toggleStyle = toggle ? getComputedStyle(toggle) : null;
    const hit = (selector) => {
      const element = document.querySelector(selector);
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      const target = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return {
        visible: rect.width > 0 && rect.height > 0,
        hitSelf: Boolean(target && (target === element || element.contains(target))),
      };
    };
    const keyboard = document.querySelector(".ML__keyboard, math-virtual-keyboard");
    const keyboardRect = keyboard?.getBoundingClientRect();
    const labels = Object.fromEntries(
      [...document.querySelectorAll(".math-palette-buttons button")].map((button) => [
        button.getAttribute("aria-label"),
        {
          text: button.textContent ?? "",
          fontSize: getComputedStyle(button).fontSize,
          clipped: button.scrollWidth > button.clientWidth + 1,
        },
      ]),
    );
    return {
      togglePresent: Boolean(toggle),
      toggleHidden: Boolean(toggleStyle && (toggleStyle.display === "none" || toggleStyle.visibility === "hidden")),
      keyboardVisible: Boolean(keyboardRect && keyboardRect.width > 0 && keyboardRect.height > 0),
      palette: hit('button[aria-label="Insert fraction"]'),
      insert: hit("button.primary-button"),
      fieldRect: field?.getBoundingClientRect().toJSON() ?? null,
      labels,
    };
  });
  check(
    "MathLive virtual keyboard toggle is hidden",
    !visual.togglePresent || visual.toggleHidden,
    JSON.stringify({ present: visual.togglePresent }),
  );
  check(
    "no virtual keyboard covers the dialog",
    !visual.keyboardVisible &&
      Boolean(visual.palette?.visible && visual.palette?.hitSelf) &&
      Boolean(visual.insert?.visible && visual.insert?.hitSelf),
    JSON.stringify({ keyboardVisible: visual.keyboardVisible, palette: visual.palette, insert: visual.insert }),
  );
  const sqrtLabel = visual.labels["Insert square root"];
  const cbrtLabel = visual.labels["Insert cube root"];
  const nthrootLabel = visual.labels["Insert nth root"];
  check(
    "palette root labels are legible at the same size as √",
    Boolean(
      sqrtLabel && cbrtLabel && nthrootLabel &&
        !cbrtLabel.clipped && !nthrootLabel.clipped &&
        cbrtLabel.fontSize === sqrtLabel.fontSize &&
        nthrootLabel.fontSize === sqrtLabel.fontSize &&
        cbrtLabel.text.length > 1 && nthrootLabel.text.length > 1,
    ),
    JSON.stringify({ sqrtLabel, cbrtLabel, nthrootLabel }),
  );

  // Click where the toggle used to be (top-right of the field) and press
  // MathLive's keyboard shortcut; neither may open a keyboard.
  const fieldRect = visual.fieldRect;
  if (fieldRect) {
    await page.mouse.click(fieldRect.right - 34, fieldRect.top + 32);
    await page.waitForTimeout(250);
  }
  await page.keyboard.press("Alt+Shift+Space");
  await page.waitForTimeout(350);
  const afterKeyboardAttempts = await page.evaluate(() => {
    const keyboard = document.querySelector(".ML__keyboard, math-virtual-keyboard");
    const rect = keyboard?.getBoundingClientRect();
    const hit = (selector) => {
      const element = document.querySelector(selector);
      if (!element) return false;
      const r = element.getBoundingClientRect();
      const target = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return Boolean(target && (target === element || element.contains(target)));
    };
    return {
      keyboardVisible: Boolean(rect && rect.width > 0 && rect.height > 0),
      dialogOpen: Boolean(document.querySelector('[role="dialog"]')),
      paletteReachable: hit('button[aria-label="Insert fraction"]'),
      insertReachable: hit("button.primary-button"),
    };
  });
  check(
    "virtual keyboard stays closed after toggle click and shortcut",
    !afterKeyboardAttempts.keyboardVisible &&
      afterKeyboardAttempts.dialogOpen &&
      afterKeyboardAttempts.paletteReachable &&
      afterKeyboardAttempts.insertReachable,
    JSON.stringify(afterKeyboardAttempts),
  );

  // 3. Fraction: Insert fraction -> 1 -> ArrowDown -> 2
  await page.locator('button[aria-label="Insert fraction"]').click();
  await page.waitForTimeout(120);
  await page.keyboard.type("1");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.type("2");
  await page.waitForTimeout(150);
  const fractionValue = await mathFieldValue();
  check(
    "palette fraction and ArrowDown build 1/2",
    Boolean(fractionValue && /\\frac\s*(?:\{\s*1\s*\}\s*\{\s*2\s*\}|12)/.test(fractionValue)),
    String(fractionValue),
  );

  // 4. Square root: Insert square root -> x
  await clearMathField();
  await page.locator('button[aria-label="Insert square root"]').click();
  await page.waitForTimeout(120);
  await page.keyboard.type("x");
  await page.waitForTimeout(150);
  const sqrtValue = await mathFieldValue();
  check(
    "palette square root plus x inserts a radical",
    Boolean(sqrtValue && sqrtValue.includes("\\sqrt") && sqrtValue.includes("x")),
    String(sqrtValue),
  );

  // 5. Sum template: Tab/Tab walks lower -> upper -> body
  await clearMathField();
  await page.locator('button[aria-label="Insert summation"]').click();
  await page.waitForTimeout(120);
  await page.keyboard.type("i=1");
  await page.keyboard.press("Tab");
  await page.waitForTimeout(80);
  await page.keyboard.type("n");
  await page.keyboard.press("Tab");
  await page.waitForTimeout(80);
  await page.keyboard.type("x");
  await page.waitForTimeout(150);
  const sumValue = await mathFieldValue();
  check(
    "sum template Tab through lower, upper and body boxes",
    Boolean(sumValue && sumValue.includes("\\sum") && sumValue.includes("i=1") && sumValue.includes("n") && sumValue.includes("x")),
    String(sumValue),
  );

  // 6. Escape closes the dialog
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
  check("Escape closes the dialog", !(await dialogOpen()));

  // 7. Placeholder-only template keeps Insert disabled; 2+2 enables; Ctrl+Enter submits
  await openEquationDialog("Equation block");
  await page.locator('button[aria-label="Insert fraction"]').click();
  await page.waitForTimeout(150);
  const placeholderValue = await mathFieldValue();
  const disabledForTemplate = await primaryButtonDisabled();
  check(
    "unfilled template keeps Insert disabled",
    Boolean(placeholderValue && placeholderValue.includes("\\placeholder") && disabledForTemplate === true),
    `value=${placeholderValue} disabled=${disabledForTemplate}`,
  );

  await page.keyboard.type("2+2");
  await page.waitForTimeout(200);
  const typedValue = await mathFieldValue();
  const disabledAfterTyping = await primaryButtonDisabled();
  check(
    "typing 2+2 enables Insert",
    Boolean(typedValue && typedValue.includes("2+2") && disabledAfterTyping === false),
    `value=${typedValue} disabled=${disabledAfterTyping}`,
  );

  await page.keyboard.press("ControlOrMeta+Enter");
  await page.waitForTimeout(500);
  const blockLatexBefore = await page.locator(".math-block").first().getAttribute("data-latex").catch(() => null);
  check(
    "Ctrl+Enter submits and inserts the equation block",
    !(await dialogOpen()) &&
      (await page.locator(".math-block").count()) === 1 &&
      Boolean(blockLatexBefore && blockLatexBefore.includes("2+2")),
    `latex=${blockLatexBefore}`,
  );

  // 8. Clicking the inserted block reopens it; Update changes the value
  await page.locator(".math-block").first().click();
  await page.waitForFunction(() => Boolean(document.querySelector('[role="dialog"]')));
  await waitForMathField();
  const reopenedBlockValue = await mathFieldValue();
  check(
    "clicking the equation block reopens the dialog pre-filled",
    (await dialogOpen()) &&
      Boolean(reopenedBlockValue && reopenedBlockValue.trim() === String(blockLatexBefore ?? "").trim()),
    `value=${reopenedBlockValue}`,
  );

  await clearMathField();
  await page.keyboard.type("x=1");
  await page.waitForTimeout(200);
  await page.locator("button.primary-button").click();
  await page.waitForTimeout(400);
  const blockLatexAfter = await page.locator(".math-block").first().getAttribute("data-latex").catch(() => null);
  check(
    "Update changes the equation block",
    !(await dialogOpen()) &&
      Boolean(blockLatexAfter && blockLatexAfter.includes("x=1") && blockLatexAfter !== blockLatexBefore),
    `before=${blockLatexBefore} after=${blockLatexAfter}`,
  );

  // 9. Inline equation from the end of the editor
  await page.locator(".ProseMirror p").last().click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.waitForTimeout(150);
  await openEquationDialog("Inline equation");
  await page.keyboard.type("x");
  await page.waitForTimeout(200);
  await page.locator("button.primary-button").click();
  await page.waitForTimeout(400);
  check(
    "inserted inline equation appears in the editor",
    !(await dialogOpen()) && (await page.locator(".math-inline").count()) === 1,
  );

  await page.locator(".math-inline").first().click();
  await page.waitForFunction(() => Boolean(document.querySelector('[role="dialog"]')));
  await waitForMathField();
  const reopenedInlineValue = await mathFieldValue();
  check(
    "clicking the inline equation reopens the dialog pre-filled",
    (await dialogOpen()) && Boolean(reopenedInlineValue && reopenedInlineValue.trim() === "x"),
    `value=${reopenedInlineValue}`,
  );

  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
  check("Escape closes the inline equation dialog", !(await dialogOpen()));

  // 10. Export styling UI path: bold the inline equation, align the block left
  await page.keyboard.press("ControlOrMeta+a");
  await page.waitForTimeout(120);
  await ribbonTab("Home").click();
  await page.waitForTimeout(120);
  await page.getByRole("button", { name: "Bold (Ctrl+B)", exact: true }).click();
  await page.waitForTimeout(250);
  const inlineBold = await page.evaluate(() => {
    const inline = document.querySelector(".math-inline");
    if (!inline) return false;
    const weight = Number(getComputedStyle(inline).fontWeight);
    return Boolean(inline.closest("strong") || (Number.isFinite(weight) && weight >= 700));
  });
  check("Bold applies to the inline equation in the editor", inlineBold);

  await page.locator(".math-block").first().click();
  await page.waitForFunction(() => Boolean(document.querySelector('[role="dialog"]')));
  await waitForMathField();
  await page.locator("button.primary-button").click();
  await page.waitForTimeout(350);
  await ribbonTab("Home").click();
  await page.waitForTimeout(150);
  await page.getByRole("button", { name: "Align left", exact: true }).click();
  await page.waitForTimeout(300);
  const alignedLeft = await page.locator(".math-block").first().getAttribute("data-math-align");
  check("Align left marks the equation block left", alignedLeft === "left", `align=${alignedLeft}`);

  await ribbonTab("View").click();
  await page.waitForTimeout(150);
  await page
    .getByRole("tab", { name: "LaTeX", exact: true })
    .or(page.getByRole("button", { name: "LaTeX", exact: true }))
    .first()
    .click();
  await page.waitForTimeout(600);
  const source = await page.locator('textarea[aria-label="LaTeX source"]').first().inputValue();
  check(
    "exported LaTeX bolds the inline equation with \\boldsymbol",
    source.includes("\\boldsymbol"),
    source.split("\n").filter((line) => line.includes("\\(") || line.includes("x=1")).slice(-4).join(" | "),
  );
  check(
    "exported LaTeX aligns the equation block with flalign* and &&",
    source.includes("\\begin{flalign*}") && source.includes("&&"),
    source.split("\n").filter((line) => line.includes("equation") || line.includes("flalign") || line.includes("x=1")).slice(-4).join(" | "),
  );
} catch (error) {
  check("harness completed", false, String(error).slice(0, 500));
} finally {
  await browser.close();
  const passed = results.filter((r) => r.ok).length;
  console.log(`${failures.length ? "FAIL" : "PASS"} ${passed}/${results.length} checks passed`);
  for (const failure of failures) {
    console.log(`  FAIL ${failure.name}: ${failure.detail ?? ""}`);
  }
  process.exit(failures.length ? 1 : 0);
}
