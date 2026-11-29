## 2026-11-29T15:53:17Z

Checked: merges 6c4c8ef (qa-508), 28cfa14 (qa-505), d753b2e (qa-504) via diff vs first parent; qa/report.json; open items in qa/backlog.json vs `git log --oneline -50`; 3 newest qa/* branches.
- FAIL qa-508: merge 6c4c8ef and fix commit b717bf8 change only qa/LOG.md + qa/backlog.json. No src/ or test change; no commit touched src/lib/latex.ts after 14:34. Item was closed with tests green because nothing changed. Requeued open; needs a round-trip test for `\(\)`.
- qa-505 (28cfa14) and qa-504 (d753b2e) are genuine: CSS nested-list markers match LaTeX's en dash/asterisk; listToggle.ts start=0 fix has 2 new tests.
- Gate: report.json ok=true, 39 steps, no failures. Intact.
- Queue: 19 exact-duplicate open items qa-562/563-568/571-576/579-584 (same "restored invalid LaTeX draft" title). Kept oldest qa-562, superseded the other 18.
- Also superseded: qa-547 (dup of qa-509), qa-556 (dup of qa-518), and qa-520/521/522/523/538/539 (already fixed as qa-482/484/486/504/505).
- No open item has attempts >= 2. Newest 3 qa/* branches are all merged, no wip leftovers.
- Human decision: duplicate filing rate is the real harness bug — 19 identical items imported from repeated tester runs; dedupe on import is needed. Also qa-531 (arXiv dialog opens on Close) is subsumed by qa-570 (all dialogs), left open.

## 2026-11-29T17:53:03Z
- Merges read: d5a3630 (qa-514), bf3a936 (qa-509), 3c6d32a (qa-508); item commits 185da9a, a99ddde, daa4cac.
- qa-514: genuine fix (completeLinkAddress in src/lib/latex.ts wired into dialog validation and the Insert path in src/App.tsx). Tests added, none weakened, no gate-copy edits.
- qa-508: real but narrow fix (src/lib/exporters.ts, empty inline formula exported as `$ $` instead of `$$`); the LaTeX import was already correct and only gains regression tests. Acceptable.
- PROBLEM qa-509: merge bf3a936 adds only src/components/MathDialog.test.tsx - zero product change. Same defect was already fixed by 0176362 "qa-456: Valid math containing the literal text "katex-error"..." (merge 08d7608, ancestor of main). A duplicate bought a cycle; it should have been superseded.
- Gate: qa/report.json ok=true, 39 steps, failures=[]; `npx tsc -b` clean, `npm test` 496 passed / 1 skipped.
- Queue: qa-587..qa-593 are byte-identical to qa-562 (same truncated title and same `why`) - queued superseded for all seven, keeping qa-562. The earlier supervisor already removed 18 copies of this exact item, so the importer is still re-filing known findings.
- Not overridden, but related: qa-546 (display delimiters) and qa-586 (all delimiters incl. `\(...\)`) are one MathDialog defect; the fixer should handle them in one pass.
- WIP: the 3 newest qa/* branches are all merged, no wip commits.
- Human: dedupe at import time (title+why hash) is the durable fix; otherwise qa-562/qa-509-class duplicates keep consuming fix cycles.
