## 2026-11-29T15:53:17Z

Checked: merges 6c4c8ef (qa-508), 28cfa14 (qa-505), d753b2e (qa-504) via diff vs first parent; qa/report.json; open items in qa/backlog.json vs `git log --oneline -50`; 3 newest qa/* branches.
- FAIL qa-508: merge 6c4c8ef and fix commit b717bf8 change only qa/LOG.md + qa/backlog.json. No src/ or test change; no commit touched src/lib/latex.ts after 14:34. Item was closed with tests green because nothing changed. Requeued open; needs a round-trip test for `\(\)`.
- qa-505 (28cfa14) and qa-504 (d753b2e) are genuine: CSS nested-list markers match LaTeX's en dash/asterisk; listToggle.ts start=0 fix has 2 new tests.
- Gate: report.json ok=true, 39 steps, no failures. Intact.
- Queue: 19 exact-duplicate open items qa-562/563-568/571-576/579-584 (same "restored invalid LaTeX draft" title). Kept oldest qa-562, superseded the other 18.
- Also superseded: qa-547 (dup of qa-509), qa-556 (dup of qa-518), and qa-520/521/522/523/538/539 (already fixed as qa-482/484/486/504/505).
- No open item has attempts >= 2. Newest 3 qa/* branches are all merged, no wip leftovers.
- Human decision: duplicate filing rate is the real harness bug — 19 identical items imported from repeated tester runs; dedupe on import is needed. Also qa-531 (arXiv dialog opens on Close) is subsumed by qa-570 (all dialogs), left open.
