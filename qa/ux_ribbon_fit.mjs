#!/usr/bin/env node
// UX-01 ribbon fit gate. Every ribbon tab must fit in at most two rows at the
// three audit viewports: no horizontal overflow of .ribbon-content, no clipped
// .ribbon-group, and the pinned Compile button fully inside the viewport.
// Usage: QA_BASE=http://localhost:4173 node qa/ux_ribbon_fit.mjs
import { drive } from "./lib/drive.mjs";

const VIEWPORTS = [
  { width: 960, height: 640 },
  { width: 1176, height: 629 },
  { width: 1440, height: 920 },
];

const failures = [];

function fail(viewport, tab, check, detail) {
  failures.push({ viewport: `${viewport.width}x${viewport.height}`, tab, check, detail });
  console.log(`FAIL ${viewport.width}x${viewport.height} ${tab}: ${check} (${detail})`);
}

for (const viewport of VIEWPORTS) {
  await drive(
    async (page) => {
      const tabs = await page.evaluate(() =>
        [...document.querySelectorAll(".ribbon-tabs [role=tab]")].map((tab) =>
          (tab.textContent || "").trim(),
        ),
      );
      if (tabs.length === 0) {
        fail(viewport, "-", "ribbon tabs found", "no role=tab inside .ribbon-tabs");
        return;
      }
      for (const tab of tabs) {
        const trigger = page.getByRole("tab", { name: tab, exact: true }).first();
        if ((await trigger.count()) === 0) {
          fail(viewport, tab, "tab control present", "missing");
          continue;
        }
        await trigger.click();
        await page.waitForTimeout(180);
        const metrics = await page.evaluate(() => {
          const content = document.querySelector(".ribbon-content");
          if (!content) return { error: "no .ribbon-content" };
          const contentRect = content.getBoundingClientRect();
          const groups = [...content.querySelectorAll(".ribbon-group")].map((group) => {
            const rect = group.getBoundingClientRect();
            return {
              label: group.querySelector(":scope > span")?.textContent ?? "?",
              top: rect.top,
              right: rect.right,
              width: rect.width,
            };
          });
          const compile = document.querySelector(".ribbon-compile");
          const compileRect = compile?.getBoundingClientRect();
          return {
            scrollWidth: content.scrollWidth,
            clientWidth: content.clientWidth,
            contentRight: contentRect.right,
            groupRows: new Set(groups.map((group) => Math.round(group.top))).size,
            groups,
            compile: compileRect
              ? {
                  left: compileRect.left,
                  right: compileRect.right,
                  width: compileRect.width,
                  height: compileRect.height,
                }
              : null,
            innerWidth: window.innerWidth,
          };
        });
        if (metrics.error) {
          fail(viewport, tab, "ribbon content renders", metrics.error);
          continue;
        }
        if (metrics.scrollWidth > metrics.clientWidth + 1) {
          fail(
            viewport,
            tab,
            "no horizontal overflow",
            `scrollWidth ${metrics.scrollWidth} > clientWidth ${metrics.clientWidth}`,
          );
        }
        if (metrics.groupRows > 2) {
          fail(viewport, tab, "groups span at most two rows", `${metrics.groupRows} distinct rows`);
        }
        for (const group of metrics.groups) {
          if (group.right > metrics.contentRight + 1) {
            fail(
              viewport,
              tab,
              "group not clipped",
              `${group.label} right ${group.right.toFixed(1)} > content right ${metrics.contentRight.toFixed(1)}`,
            );
          }
        }
        if (!metrics.compile || metrics.compile.width === 0) {
          fail(viewport, tab, "Compile button present", "missing");
        } else {
          if (metrics.compile.right > metrics.innerWidth + 0.5) {
            fail(
              viewport,
              tab,
              "Compile fully in viewport",
              `right ${metrics.compile.right.toFixed(1)} > innerWidth ${metrics.innerWidth}`,
            );
          }
          if (metrics.compile.left < -0.5) {
            fail(
              viewport,
              tab,
              "Compile fully in viewport",
              `left ${metrics.compile.left.toFixed(1)} < 0`,
            );
          }
        }
        console.log(
          `ok   ${viewport.width}x${viewport.height} ${tab.padEnd(10)} rows=${metrics.groupRows} groups=${metrics.groups.length} compile=[${metrics.compile ? metrics.compile.left.toFixed(0) : "?"}..${metrics.compile ? metrics.compile.right.toFixed(0) : "?"}]`,
        );
      }
    },
    { ...viewport, editor: true },
  );
}

if (failures.length > 0) {
  console.log(`\nFAIL ${failures.length} ribbon fit check(s) failed`);
  process.exit(1);
}
console.log("\nPASS all ribbon tabs fit at every audit viewport");
