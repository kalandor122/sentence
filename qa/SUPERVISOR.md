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

## 2026-11-29T19:26:00Z
- Merges: 3b3f599 (qa-518) and d5a3630 (qa-514) match their items and add tests; no assertions deleted, no smoke.mjs or UI-copy edits.
- qa-509 merge bf3a936 again proves the item was stale: a99ddde only adds src/components/MathDialog.test.tsx. The defect was already fixed in 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable" (MathDialog now uses latexHasError only). Cycle wasted; supersede stale items at import.
- Gate: qa/report.json ok=true, 39 steps, failures=[] - no check vanished. Two observations are unfixed, incl. medium "source view toggle did not reveal an editable LaTeX surface", which contradicts the passing step "source view shows the LaTeX textarea".
- Queue: qa-594..qa-598 are exact copies of qa-562 (queued superseded, keep qa-562). qa-546 is a strict subset of qa-586 and qa-531 is subsumed by qa-570 (queued superseded; the narrow item would otherwise be fixed alone and re-filed).
- Human must decide: the tree has uncommitted work outside qa/ - M src/editor/EditorSurface.tsx, ?? src/editor/commentReveal.ts, ?? src/editor/commentReveal.test.ts. It refactors the qa-518 reveal logic into commentReveal.ts; `npx vitest run src/editor/commentReveal.test.ts` passes 4/4, so it looks finishable. Until it is committed or stashed the loop only idles ("WORK IN PROGRESS outside qa/", qa/LOG.md 18:21-18:23) and no item gets fixed.
- Branches: the 3 newest qa/* branches are merged at their tip; no wip commits left behind.

## 2026-11-29T18:50:29Z
- Merges: 3b3f599 qa-518 (scroll+highlight wired through App.tsx/EditorSurface.tsx, new prop, no test/gate edits) and d5a3630 qa-514 (completeLinkAddress in src/lib/latex.ts, 6 test cases added, none removed) both match their titles; nothing weakened, no smoke.mjs or UI-copy edits.
- bf3a936 qa-509: a99ddde adds only src/components/MathDialog.test.tsx, zero product change - defect already fixed by 0176362 "qa-456: Valid math containing the literal text \"katex-error\"...". Third cycle this file repeats; supersede stale items at import.
- Gate: qa/report.json ok=true, 39 steps, failures=[], consoleErrors=[] - no check vanished. Still open: medium observation "source view toggle did not reveal an editable LaTeX surface" contradicts the passing step "source view shows the LaTeX textarea" (same report, startedAt 18:48:42Z).
- Queue: 21 open, 16 distinct. qa-599/600/603/607/608 are byte-identical to qa-562 (same title+why+hint hash) - 5 superseded queued, qa-562 kept. No open title appears in `git log --oneline -50`; no open item has attempts >= 2.
- Branches: 3 newest qa/* tips (qa-518, qa-514, qa-509) are all merged into main; no wip commit left behind.
- Human must decide (blocking, 30 min of idling): uncommitted work outside qa/ on main - M src/editor/EditorSurface.tsx, ?? src/editor/commentReveal.ts, ?? src/editor/commentReveal.test.ts (19:02-19:03). It extracts the qa-518 reveal helpers; `npx tsc -b` is clean and `npx vitest run src/editor/commentReveal.test.ts` passes 4/4, so it is finishable - but until committed or stashed the cycle only logs "WORK IN PROGRESS outside qa/" (18:21Z-18:49Z) and fixes nothing.
- Human: the importer still files the qa-562 finding verbatim on almost every explore pass (18 copies removed earlier, 5 more now). Dedupe on import (title+why hash) is the durable fix; superseding after the fact burns a cycle each time.

## 2026-11-29T19:16:05Z

- Merges read via `git diff <first-parent> <merge>` for 3b3f599 (qa-518), d5a3630 (qa-514), bf3a936 (qa-509): all three diffs match their subjects, no test/assertion deleted, no smoke.mjs or UI-copy change. `npm test` = 500 pass, 1 skipped.
- Warning on bf3a936: the merge adds only `src/components/MathDialog.test.tsx`; no `src/` production change. The exact bug was already fixed by 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected..." (merged 08d7608), so qa-509 was a duplicate of a fixed item and the merge is a second regression test. Harmless, but it burned a fix cycle and inflated the done count.
- Gate: qa/report.json ok=true, 39 steps, failures=[], consoleErrors=[]. Count unchanged, no check vanished.
- Queue: 21 open / 16 distinct. qa-609..613 are byte-identical to qa-562 (title+why+hint hash 0d4f4e5c6627); queued superseded for all five, keeping qa-562. No open title appears in `git log --oneline -50`; no open item has attempts >= 2.
- Branches: 3 newest qa/* tips (qa/518, 514, 509) are merged into main; no wip commit left behind.
- Human must decide (still blocking): uncommitted work outside qa/ on main — M src/editor/EditorSurface.tsx, ?? src/editor/commentReveal.ts, ?? src/editor/commentReveal.test.ts (19:02-19:03). It extracts the qa-518 reveal helpers; until committed or stashed the loop only logs "WORK IN PROGRESS outside qa/" (14 times in LOG.md) and fixes nothing.
- Human: import-time dedupe is still missing — the same qa-562 finding was filed verbatim 5 more times this pass (609-613) after 18 earlier copies were removed. Superseding after the fact costs a cycle every time.
- Harness: `EXPLORE links-cites-footnotes: 0 new items, agent exit 124` (19:13Z) — the explore agent timed out, so that area got no coverage this round. Worth checking the explore timeout.

## 2026-11-30T14:41:10Z

- Merge quality (`git show <fix-sha>`, merges carry no diff without `-m`): 730a8b4 (qa-518) adds the active-comment paint + off-screen scroll and unsubscribes the listener; 185da9a (qa-514) adds `completeLinkAddress` + 10 new asserts. Both address their subjects, neither deletes a test, neither touches qa/smoke.mjs; the new link error copy is not a string the gate greps for (grep of smoke.mjs = no match).
- bf3a936 (qa-509): only `src/components/MathDialog.test.tsx` added, no production change. Root cause already fixed by 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable" (merges 08d7608). Item was already `done`, so no override — but it was a duplicate at intake and burned a cycle.
- Gate: qa/report.json ok=true, 39 steps, failures=[], consoleErrors=[]. No step vanished.
- Queue: 30 open / 17 distinct. 14 copies of qa-562 are byte-identical (title+why+hint hash c5ac7eba6615): qa-562,614-622,624-627. Queued `superseded` for qa-614..622 and 624..627, keeping qa-562 (as the earlier pass did for 609-613). No open title appears in `git log --oneline -50`; no open item has attempts >= 2.
- Branches: newest qa/* tips qa-518, qa-514, qa-509 are all merged into main; no wip commit on any tip.
- Warning, math backlog: qa-586 "Equation dialog rejects every standard math delimiter, including the \(...\) form the app itself exports" vs qa-509/qa-456 — different symptom, but both live in MathDialog validation; check for overlap before the fixer starts.
- Human must decide (still stalling the loop, now ~19h): uncommitted work outside qa/ — `M src/editor/EditorSurface.tsx`, `?? src/editor/commentReveal.ts`, `?? src/editor/commentReveal.test.ts`. The diff extracts the just-merged qa-518 helper into commentReveal.ts; until committed/stashed every cycle since 2026-11-29T19:17Z logs "WORK IN PROGRESS ... idling" and fixes nothing.
- Human: import-time dedupe (title+why hash) remains missing; qa-562 was re-filed 14 more times this pass. Superseding after the fact costs a cycle each time.

## 2026-11-30T15:07:59Z

- Merges: newest three are 3b3f599 (qa-518), d5a3630 (qa-514), bf3a936 (qa-509) — same heads as the 14:41Z pass. First-parent diffs match their subjects; no test/assertion deleted; qa/smoke.mjs untouched; qa-514's new link-error copy is not a string the gate greps (grep smoke.mjs = no match).
- qa-518 caveat: committed scroll uses `scrollTop += rect delta` (screen px added to scroller px); the uncommitted commentReveal.ts replaces it with `scrollIntoView` for zoom correctness. Highlighting is sound (data-comment-id spans exist; styles.css adds the class).
- bf3a936 (qa-509) is still test-only (src/components/MathDialog.test.tsx); root cause already fixed by 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable". Item already done — no override.
- Gate: qa/report.json ok=true, 39 steps, failures=[], consoleErrors=[]. Count unchanged vs baseline 39. Two observations (Tab-indent no-op; "source toggle did not reveal editable LaTeX") are notes, not failed steps.
- Queue: 22 open / 17 distinct. New duplicates since 14:41Z: qa-628..632 are byte-identical to qa-562 (same title+why+hint). Queued superseded for qa-628,629,630,631,632, keeping qa-562.
- No open title appears in `git log --oneline -50`; no open item has attempts>=2 (open items carry no attempts field; max on any non-done item = 1). qa-555 (citation) and qa-623 (inline code) are related detached-comment bugs but distinct subjects — kept.
- Branches: 3 newest qa/* tips all merged into main; no wip commit on any tip.
- Human must decide (still blocking, ~21h): uncommitted WIP on main — `M src/editor/EditorSurface.tsx`, `?? src/editor/commentReveal.ts`, `?? src/editor/commentReveal.test.ts` (mtime 2026-11-29 19:02-19:03). jsdom ^27 is installed so the test can run; commit or discard, or the loop keeps logging "WORK IN PROGRESS ... idling" (through 15:04Z).
- Human: import-time dedupe (title+why hash) is still absent; qa-562 was re-filed 5 more times this pass (628-632) after 14 were removed at 14:41Z.

## 2026-11-30T15:36:12Z

- Merges (first-parent diffs): 3b3f599 qa-518 (comment reveal/highlight), d5a3630 qa-514 (completeLinkAddress + 10 asserts), bf3a936 qa-509. All match their subjects; no assertion deleted, qa/smoke.mjs untouched, no UI copy bent to match a gate string.
- bf3a936 (qa-509) still changes zero production files — only src/components/MathDialog.test.tsx. Root cause was fixed earlier by 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable". Item was already done, so no override; note qa-509 carries note "the fixer never ran" yet is done.
- Gate: qa/report.json ok=true, 39 steps, failures=[], consoleErrors=[]. No step vanished. The two "observations" (Tab indent no-op, source toggle "did not reveal editable LaTeX") are notes; the corresponding step passed.
- Queue: 28 open. New since 15:07Z: qa-633..636 and qa-643, all byte-identical to qa-562. Queued superseded for all five, keeping qa-562.
- Missed by hash dedupe (new finding): qa-642 duplicate of qa-559 and qa-641 duplicate of qa-560 — identical repro strings, why-similarity 0.85/0.83, only the titles were reworded. Queued superseded for qa-642 and qa-641, keeping the older qa-559 / qa-560.
- qa-555 (citation) vs qa-623 (inline code) remain distinct subjects; kept. No open title appears in git log --oneline -50; no open item has attempts >= 2 (all open attempts are null).
- Branches: 3 newest qa/* tips (qa-518, qa-514, qa-509) merged, no wip commits. One stray unmerged branch qa/damaged-by-rust-tests (e755-era subjects "base"/"feature") is not an item branch — leave it.
- Human must decide: same uncommitted WIP on main (`M src/editor/EditorSurface.tsx`, `?? src/editor/commentReveal.ts`, `?? src/editor/commentReveal.test.ts`) still idles every cycle; and import-time dedupe compares title+why+hint, so a reworded title re-files a fixed bug (qa-509) or an open one (qa-641/642).

## 2026-11-30T16:01:39Z

- Merges: 3b3f599 (qa-518), d5a3630 (qa-514), bf3a936 (qa-509) — diffs still match their subjects; no test/assertion deleted; qa/smoke.mjs untouched.
- bf3a936 (qa-509) is still test-only (src/components/MathDialog.test.tsx). Root cause was fixed by 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable". qa-509 is already done — no override.
- Gate: qa/report.json ok=true, 39 steps, failures=[], consoleErrors=[]. No check vanished.
- Queue: 29 open. New duplicates since 15:36Z: qa-644,645,646,647,648,651 are byte-identical (title+why+hint) to qa-562. Queued superseded for all six, keeping qa-562.
- New root cause for those duplicates: qa/explore.py:90 does `str(f["title"]).strip()[:120]`, while stored titles were truncated to 120 and then stripped. This finding's 120th char is a space, so the incoming title ends "bar says " vs stored "bar says" and the exact-title `known` set misses every time. Reproduced read-only on a copy of the backlog: merge would add 1 more. One-line fix (strip again after truncation) belongs to a human; not an app bug.
- No other open title is an exact duplicate; no open title appears in `git log --oneline -50`; no open item has attempts>=2 (open items carry no attempts field; only closed ones do, so that check is structurally empty).
- Branches: 3 newest qa/* tips (qa-518, qa-514, qa-509) merged; no wip commits.
- Human must decide (unchanged, ~21h): uncommitted WIP on main `M src/editor/EditorSurface.tsx`, `?? src/editor/commentReveal.ts`, `?? src/editor/commentReveal.test.ts` still idles every cycle. Its test passes today (`npx vitest run src/editor/commentReveal.test.ts` 4/4), so it is finishable — commit or discard.
- Human: import dedupe still absent at import time (explore.py above); the loop spends a cycle re-filing qa-562 on each persistence pass.

## 2026-11-30T16:28:22Z

- Merges (first-parent diffs): 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" (adds activeCommentId/commentReveal, styles.css class; single EditorSurface call site passes both props), d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target" (completeLinkAddress + 10 asserts, no assert removed), bf3a936 "merge qa-509: ..." — all address their subjects; qa/smoke.mjs untouched; no gate string bent.
- bf3a936 caveat: a99ddde changes no production file (only src/components/MathDialog.test.tsx). Root cause was already fixed by 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable". qa-509 was a reworded duplicate, already done — no override.
- Gate: qa/report.json ok=true, 39 steps, 0 failures, consoleErrors=[]; no step vanished (started 16:05:14Z).
- Queue: 35 open. qa-652..655 are byte-identical to qa-562 (same title/why/hint; the 120th char is a space) — queued superseded, keeping qa-562. qa-663 rewords qa-530 (same Git-button aria-label defect) — superseded. qa-662 is the arXiv-dialog instance of qa-570 (whose repro already names arXiv) — superseded.
- Kept open: qa-658 shares qa-562's boot-restore root but adds a visual-edit path (Retry absent after a visual edit) with a different hint; qa-555 (citation) vs qa-623 (inline code) are related but distinct nodes.
- No open title appears in `git log --oneline -50`. Open items carry no attempts field at all, so the attempts>=2 check is structurally empty.
- Branches: newest tips qa-518/qa-514/qa-509 are merged into main, no wip commit. qa/damaged-by-rust-tests (f26a37c "base") is not an item branch.
- Human must decide: uncommitted WIP on main since 2026-11-29 19:02 local — `M src/editor/EditorSurface.tsx`, `?? src/editor/commentReveal.ts`, `?? src/editor/commentReveal.test.ts`; every fix cycle logs "idling" (15:35Z-16:05Z). Its test passes (`npx vitest run src/editor/commentReveal.test.ts`), so commit or discard.
- Human: qa/explore.py:90 still does `str(f.get("title","")).strip()[:120]` while stored titles were truncated then stripped, so qa-562 re-filed as qa-652..655 this pass; strip after truncation.

## 2026-11-30T16:34:58Z

- Merges (first-parent diffs, `src/` + gate): 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" (activeCommentId/commentReveal into App.tsx + EditorSurface, styles.css class) and d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target" (completeLinkAddress in latex.ts, 10 new asserts, none removed) both address their subject; qa/smoke.mjs untouched in all three.
- bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error}..." is still test-only (src/components/MathDialog.test.tsx); root cause was already fixed by 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable". New test passes (2/2). No override: qa-509 is already done.
- Gate: qa/report.json ok=true, 39 steps, 0 failures, consoleErrors=[]. No step vanished.
- Queue: 29 open; no exact/normalized duplicate titles; no open title appears in `git log --oneline -50`; open items still carry no `attempts` field, so the attempts>=2 check stays structurally empty. Nothing queued (requeue.json `[]`), matching the 16:28Z call to keep qa-658 (adds the visual-edit "Retry save stays missing" path, a different fix from qa-562's boot re-parse).
- Branches: 3 newest qa/* tips (qa-518, qa-514, qa-509) are merged, no wip commits; only unmerged branch is qa/damaged-by-rust-tests (f26a37c "base"), not an item branch.
- New observation, qa-518 fix quality: the merged scroll in src/editor/EditorSurface.tsx adds a screen-pixel delta (`box.top - viewport.top`) straight to `scroller.scrollTop`, so at zoom != 100% it over/undershoots. The uncommitted src/editor/commentReveal.ts says exactly this in its comment and fixes it with scrollIntoView.
- qa-555 (comment on a citation) and qa-623 (comment on inline code) are the same false "deleted text" detachment on different node types — kept both open, but a fix must cover node and mark selections or one will re-file.
- Human must decide (4th report, ~22h): uncommitted WIP on main `M src/editor/EditorSurface.tsx`, `?? src/editor/commentReveal.ts`, `?? src/editor/commentReveal.test.ts` still idles every cycle; its tests pass (4/4), it fixes the zoom bug above — commit or discard so the loop can work.
- Human: qa/explore.py still truncates titles after strip, so qa-562 keeps re-filing as new ids on every persistence pass.

## 2026-11-30T17:01:49Z

- Merges (first-parent diffs vs src/, qa/smoke.mjs, tests): 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document", d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target", bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka" — all address their subject; no test/assert deleted (qa-514 and qa-509 add asserts), smoke untouched, no UI copy bent.
- bf3a936 is test-only: a99ddde changes no production file; root cause was already fixed by 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable" (ancestor of 08e24d5). New test passes 2/2; qa-509 stays done, no override.
- Regression still unfiled: 3b3f599's scroll adds the screen-pixel delta `box.top - viewport.top` straight to `scrollTop` in src/editor/EditorSurface.tsx, so reveal over/undershoots when zoom != 100% (same call as 16:34Z; the uncommitted commentReveal.ts is the fix).
- Gate: qa/report.json ok=true, 39 steps, 0 failures, consoleErrors=[]; no step vanished.
- Queue: 29 open; no exact or trunc-120 duplicate titles, none appears in `git log --oneline -50`, none matches a done title; `attempts` is still absent, so attempts>=2 is structurally empty. Kept qa-658/qa-562 overlap open per the 16:34Z visual-edit-path reasoning.
- Branches: 3 newest tips qa-518, qa-514, qa-509 are merged, no wip commit; only unmerged qa/damaged-by-rust-tests (f26a37c "base") is not an item branch.
- WIP leftover unchanged: M src/editor/EditorSurface.tsx + ?? src/editor/commentReveal.{ts,test.ts}, untouched since 2026-11-29 19:02 local; 4/4 tests pass and it fixes the zoom bug above.
- Requeue: [].
- Human must decide (5th report, ~22h): commit or discard that WIP so cycles stop idling, and triage the qa-518 zoom regression above.

## 2026-11-30T17:28:14Z

- Merges read (content commits, src/ smoke.mjs latex.test.ts): 730a8b4 "qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" (effect + active class, plausible), 185da9a "qa-514: Add link accepts an address with no host and writes a dead PDF link target" (completeLinkAddress + tests), a99ddde "qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka". No deleted/weakened assertions, smoke.mjs untouched, no copy bent to a gate string.
- a99ddde still changes only src/components/MathDialog.test.tsx; the fix landed earlier in 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable". Test is a real regression guard (passes against current latexHasError). qa-509 already done, nothing queued.
- Gate: qa/report.json (17:25:32Z, after these merges) ok=true, 39 steps, 0 failures, consoleErrors=[]. No check vanished.
- Queue: 34 open. Exact duplicate titles qa-664 / qa-667 / qa-668 (identical title, why, hint — repeated tester imports at 17:24-17:25). Queued qa-667 and qa-668 -> superseded, keeping oldest qa-664. No open title appears in `git log --oneline -50`; no open item carries an `attempts` field, so attempts>=2 stays empty.
- Kept qa-658 open alongside qa-562 per 16:34Z/17:01Z: its visual-edit path (error returns but Retry stays missing) is a different fix from boot re-parse.
- Branches: 3 newest qa/* tips (qa-518, qa-514, qa-509) are merged, no wip commit. Only unmerged qa/damaged-by-rust-tests (f26a37c "base") is not an item branch.
- WIP unchanged: M src/editor/EditorSurface.tsx, ?? src/editor/commentReveal.{ts,test.ts}; 4/4 tests pass. It replaces 3b3f599's raw screen-pixel delta into scrollTop with scrollIntoView, so the merged qa-518 reveal likely mis-scrolls at zoom != 100% (unverified by me beyond reading both code paths).
- Human must decide (6th report): commit or discard that WIP so cycles stop idling, and triage the qa-518 zoom reveal.

## 2026-11-30T17:55:00Z
- Merges: 3b3f599 (qa-518), d5a3630 (qa-514), bf3a936 (qa-509). Diffs match their items; no test deleted or weakened. Only qa-518 (App.tsx/EditorSurface.tsx/styles.css) is UI-scroll work with no test, as before.
- bf3a936 (qa-509) carries a test only, no src change: the fix already landed in 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable". Legitimate regression test, worth knowing the merge itself fixed nothing.
- Gate: qa/report.json ok=true, 39 steps, 0 failures, 2 non-gating observations (Tab indent no effect; source-view toggle once showed no textarea though the step passed).
- Duplicates: qa-669/670/671/672/676 are byte-identical to open qa-664 (image wider than table cell). Queued all five -> superseded, keeping oldest qa-664. Same repeated-import pattern as qa-667/668 earlier.
- Stale: qa-555 was imported (16ca494) before qa-478's merge 0452027; that fix makes validateDialog refuse a citation-only selection via selectionHasText, so the detached-thread repro cannot occur. Queued qa-555 -> superseded. qa-623 (inline code) stays open: the Tiptap Code mark excludes other marks (`excludes: "_"`), so the comment mark is genuinely dropped.
- Branches: tips of qa-518, qa-514, qa-509 are merged, no wip commits. The uncommitted commentReveal.ts/commentReveal.test.ts + EditorSurface.tsx WIP noted at 17:31Z is still in the tree and still idling cycles.
- Human must decide: commit or discard that WIP, and triage qa-518's reveal scrolling at zoom != 100% (the WIP replaces its screen-pixel math with scrollIntoView).

## 2026-11-30T18:21:02Z
- Re-read the 3 newest merges (`git diff <base> <merge> -- src/ qa/smoke.mjs src/lib/latex.test.ts`): 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" (App.tsx + EditorSurface.tsx + styles.css, matches item), d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target" (completeLinkAddress + new test, no gate string rewritten), bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka" (test only; real fix is 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable"). No assertions deleted or weakened.
- Gate: qa/report.json ok=true, 39/39 steps, 0 failures, consoleErrors=[] — no check vanished.
- Duplicates: qa-677/678/679/680/681 are byte-identical to open qa-664 (same 120-char title, why, hint). Queued all five -> superseded, keeping qa-664.
- New near-dupes from the 18:18 tables pass: qa-684 restates qa-605 (table in list item/blockquote, Apply source refuses) and qa-685 restates qa-606 (header row loses header type on add-column + source round trip). Queued both -> superseded. Left qa-682/qa-683 open (different symptom, possibly shared column-width cause) and qa-658 open alongside qa-562 (extra visual-edit stage).
- `attempts` is absent from every open item, so the attempts>=2 check stays structurally empty.
- Branches: tips of qa-518, qa-514, qa-509 are all merged; no wip commits.
- WIP: 3 files still dirty (M src/editor/EditorSurface.tsx, ?? src/editor/commentReveal.{ts,test.ts}); every cycle since ~18:19 local logs "WORK IN PROGRESS outside qa/" and idles.
- Human: commit or discard that WIP so the loop can fix again; qa-518's reveal scroll at zoom != 100% is still untriaged (8th report).

## 2026-11-30T18:47:20Z
- Merges read (content commits, `git show` on src/, qa/smoke.mjs, src/lib/latex.test.ts): 730a8b4 "qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" (commentReveal state + active class + scroll, matches item, no test), 185da9a "qa-514: Add link accepts an address with no host and writes a dead PDF link target" (completeLinkAddress + 13 assertions), a99ddde "qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka" (test only). No assertion deleted or weakened; smoke.mjs untouched by all three; the qa-514 copy change ("Enter a complete link address...") matches no gate string.
- a99ddde/bf3a936 still fix nothing in src: the katex-error check went out in 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable". It is a reworded duplicate of qa-456 closed by a test; already `done`, nothing queued.
- Gate: qa/report.json (18:24:32Z run) ok=true, 39/39 steps, 0 failures, consoleErrors=[]. Two non-gating observations (Tab indent no effect; source-view textarea not seen once) — worth an item if they recur, not a vanished check.
- Queue: 47 open, all with no `attempts` field, so the attempts>=2 check is still structurally empty; no open title is in `git log --oneline -50`.
- Duplicates: qa-689/690/691/695/696 are byte-identical (title, why, hint) to open qa-664 — four new imports after the 18:22Z cleanup of the same finding. Queued all five -> superseded, keeping qa-664. Explorer's importer keeps re-adding it.
- qa-693 restates qa-602 (same 30-term repro, same 597px/2250px measurements); queued -> superseded. qa-586 vs qa-692 kept (delimiter rejection vs blank-line check on a labelled environment).
- Kept qa-658 open beside qa-562 (same repro but the visual-edit path is a distinct fix), per the 17:28Z decision.
- Branches: tips of qa-518, qa-514, qa-509 merged, no wip. Only qa/damaged-by-rust-tests (f26a37c "base") is unmerged, not an item branch.
- WIP: same 3 dirty files as the last four reports (M src/editor/EditorSurface.tsx, ?? src/editor/commentReveal.{ts,test.ts}); the loop has idled since 18:19Z. WIP test is jsdom-gated and jsdom is installed, so it is unlikely to break `npm test`.
- Human (9th report): commit or discard that WIP so cycles run; the merged qa-518 reveal still converts screen-pixel rect deltas straight into scrollTop, so it likely mis-scrolls at zoom != 100% — the WIP replaces it with scrollIntoView; and the explorer re-imports the same insert-media finding every cycle.

## 2026-11-30T18:53:40Z
- Merges read (`git diff <merge>^1 <merge> -- src/`): 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" (commentReveal counter + active class + off-screen scroll; matches item; no test, colour hexes match the existing .comment-highlight rule); d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target" (completeLinkAddress + 13 latex.test.ts assertions, none removed); bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka" (test only, no src).
- Confirmed 3b3f599^1 `git show 3b3f599 -- src/` is empty (merge commit) — read the first-parent diff instead; upstream subjects quoted from `git log --oneline`.
- No test/assertion deleted or weakened; qa/smoke.mjs untouched by all three. Ran `npx vitest run src/components/MathDialog.test.tsx`: 2 passed, and it would have failed pre-0176362 (aria-invalid), so it is a real but redundant regression test.
- qa-509 stays a duplicate of qa-456 (fixed in 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable"); its own note says the fixer never ran. Already `done`, left as is.
- Gate: qa/report.json 18:51:17Z ok=true, 39/39 steps true, 0 failures, consoleErrors=[]. Two non-gating observations only (Tab indent no visible change; source-view textarea not seen once).
- Queue: 46 open, none with `attempts` (field exists, always 0/None), so the attempts>=2 check is empty; no open title matches `git log --oneline -60`.
- Duplicates: qa-697/698/699/700/701 are byte-identical to open qa-664 — five fresh re-imports of the same insert-media finding after the 18:22Z and 18:47Z cleanups. Queued all five -> superseded, keeping qa-664.
- Branches: tips of qa-518, qa-514, qa-509 all merged into main, no wip commits.
- Human (10th report): importer dedupe is broken for that finding (4 cleanups, 10 dupes); commit or discard the same 3 WIP files (M src/editor/EditorSurface.tsx, ?? src/editor/commentReveal.{ts,test.ts}) so cycles run.

## 2026-11-30T19:18:36Z
- Merges read (`git diff <merge>^1 <merge> -- src/`): 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document", d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target", bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka". No assertion deleted or weakened; qa/smoke.mjs untouched by all three; no UI copy changed to a gate string.
- bf3a936/a99ddde again contain zero src/ change (test only; behaviour came from 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable"). Already `done`, left as is.
- Gate: qa/report.json 19:16:44Z ok=true, 39/39 steps, 0 failures, consoleErrors=[]. No check vanished.
- Queue: 48 open, none with attempts>=2 (`attempts` always null); no open title appears in `git log --oneline -50`.
- Duplicates: qa-702/703/706/707/708 are byte-identical (title, why, hint, source string) to open qa-664 — five fresh re-imports after 4 prior cleanups. Queued all five -> superseded, keeping qa-664.
- Branches: tips of qa-518, qa-514, qa-509 all merged into main, no wip commits.
- Human (11th): the loop has merged nothing since 3b3f599 (2026-11-29 19:00) and still idles every cycle on the same 3 files (M src/editor/EditorSurface.tsx, ?? src/editor/commentReveal.{ts,test.ts}). Commit or discard them; the importer dedupe for the insert-media finding is still broken.

## 2026-11-30T19:44:28Z
- Merges: 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document", d5a3630 "merge qa-514: ...", 3c6d32a "merge qa-508: ..." — all three diffs address the named item; no test or assertion deleted (diffs read against parents db8b457 / 7a543a3 / b542c14).
- Merge defect (3b3f599, code from 730a8b4): the reveal scroll does `scrollTop += rectDelta` in EditorSurface.tsx, but the sheet is `transform: scale(var(--editor-zoom))` (src/styles.css:1168) and every other scroll helper in that file divides the rect delta by zoom (e.g. lines 260, 320, 359). So at zoom != 100% a Review-panel click scrolls to the wrong place. Uncommitted WIP in the tree already replaces this with scrollIntoView, which corroborates.
- Gate: qa/report.json 19:42Z ok=true, 39/39 steps, 0 failures. Note report observations carry "source view toggle did not reveal an editable LaTeX surface" (medium) while step "source view shows the LaTeX textarea" passes — the step's assertion may be too loose.
- Queue: 51 open, none with attempts>=2 (all null), no open title appears in `git log --oneline -50`.
- Duplicates queued: qa-709/713/714/715/716 -> superseded (identical full title to open qa-664); qa-711 -> superseded (reworded copy of qa-623, similarity 0.93, same inline-code comment defect — reverse if judged distinct).
- Branches: tips of qa-518, qa-514, qa-509 are the merged commits themselves; no wip tips to report.
- Human: loop still idles every cycle on the same 3 files (M src/editor/EditorSurface.tsx, ?? src/editor/commentReveal.{ts,test.ts}) — that WIP is green (`npx tsc -b` clean, its vitest file 4/4) but uncommitted, so nothing merges; commit or discard. The insert-media importer keeps re-filing qa-664 copies.

## 2026-11-30T20:02:17Z
- Merges read (`git show <merge-commit> -- src/ qa/smoke.mjs src/lib/latex.test.ts` against parents): 3b3f599 "merge qa-518: ...", d5a3630 "merge qa-514: ...", bf3a936 "merge qa-509: ...". No assertion or test deleted; qa/smoke.mjs untouched; no UI copy bent to a gate string.
- bf3a936/a99ddde again ship zero src/ change (test file + backlog only). Behaviour came from 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable" (that commit did edit MathDialog.tsx/KatexMath.tsx). qa-509 was a reworded re-file of a done item; harmless duplicate test, left `done`.
- 3b3f599/730a8b4 review-reveal scroll still uses the raw rect delta (EditorSurface.tsx:1083-1119) while the sheet is `transform: scale(var(--editor-zoom))` (styles.css:1168) and sibling helpers divide by zoom (EditorSurface.tsx:260,320). Already reported 19:44Z, still unfixed on main; the uncommitted src/editor/commentReveal.{ts,test.ts} WIP is the in-progress replacement.
- Gate: qa/report.json 20:00:36Z ok=true, 39/39 steps, 0 failures, 0 consoleErrors. No check vanished. Observation "source view toggle did not reveal an editable LaTeX surface" (medium) coexists with passing step "source view shows the LaTeX textarea" — that step's assertion still looks too loose.
- Queue: 57 open, none with attempts>=2 (all null), no open title in `git log --oneline -50`.
- Duplicates queued -> superseded: qa-717, qa-723, qa-724, qa-727, qa-728 (identical full titles to open qa-664). That is 11 re-files of qa-664 across cleanups (prior: 702/703/706/707/708, 709/713/714/715/716); import-time dedupe is the failing component, not the app.
- Branches: tips of qa-518, qa-514, qa-509 are the merged commits; no wip tips among the 3 newest. Stray qa/damaged-by-rust-tests (f26a37c "base") is unrelated leftover history, not a blocked item.
- Human: (a) one of qa-664's five copies is a plausible fix target but the other ten keep re-importing — dedupe at import; (b) commit or discard the 3 WIP files so merges resume; (c) decide whether qa-518's zoom-ignorant reveal must be repaired on main.

## 2026-11-30T20:12:25Z
- Merges read against their first parents: 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document", d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target", bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} ...". No test/assertion deleted, qa/smoke.mjs untouched, no UI copy bent to a gate string.
- qa-514 genuine: completeLinkAddress in src/lib/latex.ts + 9 new test cases, rejects scheme-only addresses.
- qa-509 again zero product change: a99ddde adds only src/components/MathDialog.test.tsx (2 tests, verified passing). Behaviour came from 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable", already on main; backlog note says "the fixer never ran". Stale duplicate, left done.
- qa-518 defect persists on main: 3b3f599/730a8b4 do `scroller.scrollTop += box.top - viewport.top` in src/editor/EditorSurface.tsx, but .paper-sheet is scaled (`transform: scale(var(--editor-zoom))`, src/styles.css:1168) and sibling helpers divide by zoom (EditorSurface.tsx:260,320). Wrong scroll target at zoom != 100%. Reported 19:44Z and 20:02Z; still unfixed.
- Gate: qa/report.json 20:10:51Z ok=true, 39/39 steps, failures=[], consoleErrors=[]. No check vanished.
- Queue: 60 open, none with attempts>=2 (field always null), no open title in `git log --oneline -50`. Queued superseded: qa-729/730/731/732/736, each byte-identical (title+why+hint+source) to open qa-664 - 16 re-files of that finding across cleanups.
- Branches: tips of the 3 newest (qa-518, qa-514, qa-509) are the merged commits; no wip tip. Only unmerged branch is qa/damaged-by-rust-tests (f26a37c "base"), unrelated leftover.
- Human: (a) import-time dedupe still missing - qa-664 keeps being re-filed; (b) the fix for qa-518's zoom bug sits uncommitted in the tree (M src/editor/EditorSurface.tsx, ?? src/editor/commentReveal.{ts,test.ts}), so the loop again idles ("WORK IN PROGRESS outside qa/, 3 file(s)") - commit or discard; (c) decide whether the zoom-ignorant reveal must be reopened as its own item.

## 2026-11-30T20:33:27Z
Read: diffs of 3b3f599/730a8b4 (qa-518), d5a3630/185da9a (qa-514), bf3a936/a99ddde (qa-509); qa/report.json; qa/backlog.json; tips of the 3 newest qa/* branches.
- qa-514 and qa-518 diffs match their titles, add tests, weaken nothing. qa-509 again product-free: a99ddde adds only MathDialog.test.tsx, behaviour came from 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected..." (test passes; duplicate item, left done).
- qa-518 zoom bug still on main (see previous section): 730a8b4 adds raw screen-px deltas to scrollTop; styles.css:1168 scales .paper-sheet.
- Untracked commentReveal.{ts,test.ts} + M src/editor/EditorSurface.tsx (correct scrollIntoView version) still uncommitted on main; loop has logged "WORK IN PROGRESS outside qa/ (3 file(s))" 107 times since 2026-11-29T18:21:34Z and does no work. Human: commit on a branch or discard.
- Duplicate flood unbroken: 5 more exact copies of qa-664 since the last run (qa-737..741, same title/why/hint/source). Queued superseded for all 5.
- No open item has attempts>=2; no open title appears in `git log --oneline -50`. Newest 3 branch tips are merged commits, no wip tip. Leftover unmerged qa/damaged-by-rust-tests untouched.
- Human: import-time dedupe still missing (qa-664 now has 42 superseded copies) - harness item, not app.

## 2026-11-30T20:40:12Z
Read: first-parent diffs of 3b3f599 (qa-518), d5a3630 (qa-514), bf3a936 (qa-509); qa/report.json; qa/backlog.json (749 items, 63 open); tips of the 3 newest qa/* branches; `git branch --no-merged main`.
- Gate: report.json ok=true, 39 steps, no failures - unchanged, nothing vanished.
- 3b3f599 "merge qa-518: Clicking a comment thread..." adds active span paint + scroll, no test changes. Accepts the title, but the scroll math is still wrong at zoom: it adds `getBoundingClientRect` screen px to `scrollTop` while styles.css:1168 scales `.paper-sheet` by `--editor-zoom`. WIP in the tree already replaces it with `revealCommentMark` (scrollIntoView).
- d5a3630 qa-514 adds `completeLinkAddress` + 1 test, tightens no assertion, matches its title.
- bf3a936 qa-509 is test-only: a99ddde adds MathDialog.test.tsx, source fixed earlier by 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected...". Test passes (2/2); duplicate of a done item, left done.
- Queue: qa-745..749 are byte-identical copies of open qa-664 (title/why/hint/source compare equal). Queued superseded for all 5, keeping qa-664. No open title appears in `git log --oneline -50`. All 63 open items have attempts=null, so the attempts>=2 rule cannot fire - harness gap, needs a human.
- WIP: `git status` shows M qa/backlog.json, M src/editor/EditorSurface.tsx, ?? src/editor/commentReveal.{ts,test.ts} - untouched. Only unmerged branch qa/damaged-by-rust-tests, tip f26a37c "base", no wip commit, no work.
- Human: import-time dedupe still absent; qa-664 gains ~5 copies per loop.

## 2026-11-30T21:04:07Z
Read: fix commits of 3b3f599, d5a3630, bf3a936; qa/report.json; qa/backlog.json (754 items, 63 open); HEAD:src/editor/EditorSurface.tsx; tips of 3 newest qa/* branches; full `git log --oneline` (1671).
- Gate: ok=true, 39 steps, no failures — nothing vanished. Two soft observations (Tab indent no effect; "source view toggle did not reveal an editable LaTeX surface") are informational, not missing checks.
- qa-518 (730a8b4): real fix (paint + reveal), but the scroll math adds `getBoundingClientRect` screen px to `scrollTop` while styles.css:1168 scales the sheet by `--editor-zoom`, so the reveal overshoots at any zoom != 1. Uncommitted WIP (`src/editor/commentReveal.ts`, its test, M EditorSurface.tsx) already replaces it with `scrollIntoView`; `npx tsc -b` passes on that tree. Fixer should land it, not just review it.
- qa-514 (185da9a): adds `completeLinkAddress` + 1 test, tightens nothing; matches title. Error copy changed but smoke.mjs asserts no such string.
- qa-509 (a99ddde): test-only; the fix is 0176362 "qa-456: Valid math containing the literal text ... is rejected" — duplicate of a done item, harmless.
- Queue: queued 9 supersedes, all against older open items: qa-750->664, qa-753->666, qa-754->535, qa-733->656, qa-734->659, qa-743->661, qa-658/735->562, qa-744->570. qa-750 is byte-identical to qa-664 (5th copy after 745-749); explore:insert-media re-emits the same scenarios with reworded titles every run.
- Left open: qa-752 (image fits cell but overflows margin) is plausibly the same root cause as qa-664 but a different cell geometry — human call.
- Fix-scope gaps worth reopening as new items: qa-604 is qa-218's bug (c0b5c92 guarded only `insertPageFurniture`, App.tsx:419) for table insert. qa-535 is qa-477's bug (9d19b62 patched one ribbon button with onMouseDown preventDefault); a general ribbon-focus rule is still absent.
- WIP: git status M qa/{LOG,SUPERVISOR}.md, M qa/backlog.json, M src/editor/EditorSurface.tsx, ?? src/editor/commentReveal.{ts,test.ts} — untouched. No unmerged qa branch with a wip tip (only qa/damaged-by-rust-tests, tip "base").
- Human: import-time dedupe still absent (agent rewrites titles), and every open item has attempts=null so the attempts>=2 rule can never fire.

## 2026-11-30T22:21:00Z
Read: diffs of 3b3f599, d5a3630, bf3a936; qa/report.json; qa/backlog.json (755 items, 55 open); tips of 3 newest qa/* branches; 0176362 history; qa/backlog near-duplicate scan.
- Gate: ok=true, 39 steps, 0 failures — none missing. Soft observations only (Tab indent no effect; source toggle).
- 3b3f599 "merge qa-518: Clicking a comment thread..." matches its title (active span paint + conditional scroll, styles.css class). No test weakened. Scroll math still uses screen px for scrollTop while styles.css:1168 scales the sheet, so it overshoots at zoom != 1; uncommitted src/editor/commentReveal.ts already fixes it via scrollIntoView + its test. Fixer should land, not re-review.
- d5a3630 qa-514 real: completeLinkAddress + 1 test, no assertion loosened.
- bf3a936 qa-509 is test-only (a99ddde adds MathDialog.test.tsx, 2/2 pass): the fix already exists in 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected...". Stale item, harmless; left done.
- Queue: qa-755 is a near-verbatim copy of open qa-673 (0.92 title ratio, identical repro/source explore:lists) -> superseded. qa-752 is the same defect as open qa-664 (identical x=518 overflow on a 596px page, same probe insert-media) -> superseded, keeps qa-664.
- No open title appears in `git log --oneline -50`; no open id is merged in the last 80 commits; no open item has attempts, so the attempts>=2 rule cannot fire (harness gap, human).
- WIP: no unmerged branch with a wip tip; 3 newest qa branches all merged. Tree still holds M src/editor/EditorSurface.tsx + ?? commentReveal.{ts,test.ts} — untouched.

## 2026-11-30T21:30:28Z
Read: `git show` of 730a8b4/185da9a/a99ddde, qa/report.json, qa/backlog.json (757 items, 55 open), tips of qa-518/514/509, `git branch --no-merged main`, `git log --oneline -50`, qa/backlog why-field and title dedupe scans.
- Gate: ok=true, 39 steps, 0 failures — nothing vanished. Same two soft observations (Tab indent; source-view toggle) as last cycle, while the gate's own source-view step passes; possible flake, informational.
- 3b3f599 qa-518: adds active-span paint + conditional scroll, no test touched; matches its title. d5a3630 qa-514: real `completeLinkAddress` + 1 new test, nothing loosened. bf3a936 qa-509: test-only (a99ddde), fix already in 0176362 "qa-456: Valid math containing the literal text..." — duplicate of a done item, left done.
- Queue: qa-756 is the same defect as open qa-682 (byte-identical why, same source explore:tables) -> superseded. qa-757 same as open qa-683 -> superseded. Both filed by the 21:27 explore:tables pass; explore.py still does not dedupe against open items.
- No open title appears in `git log --oneline -50`; every open item has attempts=null, so the attempts>=2 rule cannot fire (harness gap).
- WIP: no unmerged qa branch with a wip tip (only scratch qa/damaged-by-rust-tests, tip f26a37c "base"). Tree still holds M src/editor/EditorSurface.tsx + ?? src/editor/commentReveal.{ts,test.ts}; the loop has been idling on these since 21:00 — fixer must land or drop them.
- Human: import-time dedupe still absent; a *reworded* duplicate (682/756) now costs a full fix cycle.

## 2026-11-30T21:52:02Z
Read: `git show` of 730a8b4/185da9a/a99ddde (+stats of 3b3f599/d5a3630/bf3a936), qa/report.json, qa/backlog.json (758 items, 54 open), tips of 3 newest qa/* branches, `git branch --no-merged main`, `git log --oneline -120`, open-title/why dup scans, `git diff src/`.
- Gate: ok=true, 39 steps, 0 failures — no step vanished; only the two soft observations (Tab indent no effect; source toggle) that also appear in earlier cycles.
- 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" — real fix (active-span paint, conditional scroll, .comment-highlight-active), no test/gate touched; matches its title. d5a3630 qa-514 — real `completeLinkAddress` + one new test, no assertion loosened.
- bf3a936 qa-509 is test-only (a99ddde adds MathDialog.test.tsx, no src change): fix already in 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable" (qa-456 status done). Re-filed fixed defect; left done.
- Queue: qa-758 (new 21:50 explore:math item) is the same defect as open qa-601 — 0.92 title ratio, identical repro/source, both high -> superseded, keeps qa-601. No other open pair >0.72; no open title appears in `git log --oneline -120`; every open item has attempts=null so the attempts>=2 rule still cannot fire.
- WIP: no unmerged qa branch with a wip tip (only qa/damaged-by-rust-tests, tip f26a37c "base"); 3 newest qa branches all merged.
- Human: tree has held M src/editor/EditorSurface.tsx + ?? commentReveal.{ts,test.ts} since ~21:00, so cycle.py has logged "WORK IN PROGRESS outside qa/ ... idling" on ~10 consecutive cycles while explore keeps filing duplicates. The WIP is the zoom-correct reveal fix for the qa-518 scroll math (screen px vs scaled sheet); it needs landing or dropping, and the dirty-tree stall is losing fix cycles.

## 2026-11-30T22:18:15Z
Read: `git show` of 730a8b4 / 185da9a / a99ddde, qa/report.json, qa/backlog.json (758 items, 53 open), tips of the 3 newest qa/* branches, `git branch --no-merged main`, `git log --oneline -50` and full-log title scan, `git diff src/`, `npx tsc -b`.
- Gate: ok=true, 39 steps, 0 failures — no step vanished. Same two soft observations as before (Tab indent; source-view toggle).
- 3b3f599 qa-518 paint + conditional scroll, matches title. d5a3630 qa-514 real `completeLinkAddress` + one added test, no assertion loosened. bf3a936 qa-509 test-only (a99ddde): already fixed by 0176362 "qa-456: Valid math ..."; duplicate of a done item, left done.
- Queue: no exact-duplicate open titles, no open title in `git log --oneline -50` (loosest full-log match qa-604 vs merged qa-218 is a different defect), every open item has attempts=0 — nothing to override.
- WIP: 3 newest qa branches all merged, no wip tip. Tree still holds M src/editor/EditorSurface.tsx + ?? commentReveal.{ts,test.ts}; loop has idled since 21:53.
- New: LOG 22:16:16Z EXPLORE links-cites-footnotes exit 124 (timeout) filed 0 items — that area produced nothing this pass.
- Human: land or drop the commentReveal WIP (it corrects the qa-518 scroll math, which ignores `--editor-zoom`/fit scale at src/editor/EditorSurface.tsx:1487); the dirty tree keeps costing cycles. Investigate explore timeout 124.

## 2026-11-30T22:24:31Z
Read: `git show` of 730a8b4 / 185da9a / a99ddde (+stats of 3b3f599 / d5a3630 / bf3a936), qa/report.json, qa/backlog.json (758 items, 53 open), full-log title scan (1082 qa commits), tips of the 3 newest qa/* branches, `git branch --no-merged main`, `git status`, `git show` of 24a32e4 / bb261e4 / 9d19b62 / c0b5c92 / 820425e / 5df7967.
- Gate: ok=true, 39 steps, 0 failures. But "LaTeX source contains typed text" (qa/smoke.mjs:135) did not run: the srcToggle locator matched a control that revealed nothing, so the run recorded observation "source view toggle did not reveal an editable LaTeX surface" instead. One assertion is effectively dead; the later View>LaTeX step still passes, so this is a probe bug, not an app failure. Harness decision.
- 3b3f599 qa-518 matches its title, but its scroll math mixes screen px (getBoundingClientRect) with `.visual-editor-scroll` px, so centring is wrong at any zoom != 100%. Corrected version sits uncommitted as src/editor/commentReveal.ts + `M src/editor/EditorSurface.tsx` (scrollIntoView).
- d5a3630 qa-514 real `completeLinkAddress` + one added test; side effect: `javascript:` now reports "Enter a complete link address" instead of the old "supported scheme" wording (low, cosmetic).
- bf3a936 qa-509 is test-only (a99ddde): already fixed by 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable". Re-filed fixed defect, left done.
- Queue: no exact- or near-duplicate open titles/why, no open title in git history, no open item with attempts>=2 (open items carry no attempts field at all — harness gap). Nothing to override; qa/requeue.json is [].
- Checked near-misses and confirmed distinct: qa-604 vs merged qa-218 (c0b5c92 only guards insertPageFurniture), qa-675 vs qa-227 (24a32e4 returns null for non-empty selections), qa-623 vs qa-478, qa-535 vs qa-477, qa-665 vs qa-577 (bb261e4 skips trailing breaks when bibliography exists).
- WIP: 3 newest qa branches are merged, no wip tips; qa/damaged-by-rust-tests (f26a37c "base") still unmerged and untouched.
- Human: (1) land or drop the commentReveal WIP — the dirty tree has idled the loop since 21:53 and it holds the only zoom-correct qa-518 reveal; (2) fix the dead source-view assertion in smoke.mjs; (3) explore.py still duplicates against git history, not only open items.

## 2026-11-30T22:43:40Z
Read: `git show` of 730a8b4 / 185da9a / a99ddde (+stats of 3b3f599 / d5a3630 / bf3a936), qa/report.json, qa/backlog.json (767 items), `git log --oneline -50` title scan, tips of the 3 newest qa/* branches plus `git branch --contains`, `git status`, uncommitted `src/editor/commentReveal.ts`.
- Gate: ok=true, 39 steps, 0 failures — no check vanished. Same two soft observations (Tab indent; source-view toggle).
- 3b3f599 "merge qa-518: Clicking a comment thread..." — 730a8b4 paints the active thread and scrolls it into view, matches its title; scroll math still mixes screen px with `.visual-editor-scroll` px, so centring is off at zoom != 100%.
- d5a3630 "merge qa-514: Add link accepts an address with no host..." — real `completeLinkAddress` in src/lib/latex.ts plus one added test; no assertion removed or loosened. bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error}..." is test-only (a99ddde): already fixed by 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable" — re-filed done defect, left done.
- Queue: five identical open items qa-759 / 764 / 765 / 766 / 767, same title, why and hint, all explore:links-cites-footnotes, imported one per cycle 22:25–22:40Z. Queued superseded on qa-764..767, keeping the oldest qa-759. No open title in `git log --oneline -50`; no open item with attempts>=2 (still no attempts field on open items).
- WIP: 3 newest qa branches all merged, no wip tips. Tree still dirty: `M src/editor/EditorSurface.tsx` + `?? src/editor/commentReveal.{ts,test.ts}`, so the loop has idled every cycle since 21:53 and its qa/ bookkeeping deltas keep growing uncommitted.
- Human: (1) cycle.py re-imports one tester finding every cycle — dedupe on (source, hint) against all statuses, not just open; (2) land or drop the commentReveal WIP — it is the zoom-correct qa-518 reveal and the dirty tree is costing every cycle.

## 2026-11-30T23:06:50Z
Read: `git diff <merge>^1 <merge>` for 3b3f599 / d5a3630 / bf3a936, qa/report.json, qa/backlog.json (770 items, 63 open), `git log --oneline -50` title scan, tips of the 3 newest qa/* branches, `git status`, the uncommitted commentReveal WIP, `npx tsc -b` (0) and `vitest run src/components/MathDialog.test.tsx` (2 pass).
- Gate: ok=true, 39 steps, 0 failures — nothing dropped. Same two soft observations as before (Tab indent no-op; source-view toggle).
- 3b3f599 "merge qa-518: Clicking a comment thread..." adds activeCommentId/commentReveal and paints+scrolls the mark; matches its title, no test touched. Scroll math still mixes screen px with `.visual-editor-scroll` px (zoom != 100% centring off).
- d5a3630 "merge qa-514: Add link accepts an address with no host..." real `completeLinkAddress` + one added test, nothing weakened; it rewrites the link error copy to "Enter a complete link address..." but qa/smoke.mjs does not match that string, so not gate-fitting.
- bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error}..." is test-only (a99ddde): already fixed by 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable". Third re-filed fixed defect in a row; left qa-509 done, test confirmed passing.
- Queue: qa-768..772 are byte-identical open duplicates of qa-759 (same title/why/hint, explore:links-cites-footnotes), queued superseded — the importer re-filed them right after 764-767 were superseded. Also queued qa-762 (reworded dup of qa-710, same files) and qa-763 (dup of qa-712, hint verbatim). No open title in `git log --oneline -50`; open items still carry no attempts field, so rule 3c cannot be applied.
- WIP: 3 newest qa/* branches all merged, no wip tips. Tree still dirty (`M src/editor/EditorSurface.tsx`, `?? src/editor/commentReveal.{ts,test.ts}`); tsc passes, so it is not broken, but the loop has idled since 21:53 and the WIP is unverified by any gate run.
- Human: (1) land or drop the commentReveal WIP — the loop is idling every cycle on it; (2) dedupe in cycle.py/explore.py on (source, hint) against all statuses: 7 items filed for two already-known defects in 40 min; (3) land (2) or the backlog keeps growing faster than the fixer drains it.

## 2026-11-30T23:31:30Z
Read: `git diff <merge>^1 <merge>` for 3b3f599 / d5a3630 / bf3a936, qa/report.json, qa/backlog.json (781 items, 65 open), `git log --oneline -50` title scan, tips of the 3 newest qa/* branches, `git status`, the uncommitted commentReveal WIP, `npm test`.
- Gate: ok=true, 39 steps, 0 failures — no check vanished. Dead assertion persists: qa/smoke.mjs:134 records the medium observation "source view toggle did not reveal an editable LaTeX surface" (the srcToggle locator matches the wrong control) while the hard step at :198 passes. Harness bug, not an app defect.
- 3b3f599 "merge qa-518: Clicking a comment thread..." paints the active thread and scrolls it in; matches its title, touches no test. Scroll math still mixes screen px with `.visual-editor-scroll` px although styles.css:1152 scales the sheet with `transform: scale(var(--editor-zoom))`, so centring is off at any zoom != 100%.
- d5a3630 "merge qa-514: Add link accepts an address with no host..." is a real `completeLinkAddress` plus one added test, nothing loosened; it rewrites the link error copy, but smoke.mjs does not match that string, so not gate-fitting.
- bf3a936 "merge qa-509: Math dialog rejects..." is test-only (a99ddde); already fixed by 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected...". Left qa-509 done; `npm test` = 500 pass, 1 skip, so the added test runs.
- Queue: five more byte-identical re-imports of qa-759 (qa-773/776/777/780/781) queued superseded, keeping qa-759. qa-779 is qa-725 reworded ("H4+" vs "H4", same paste payload) queued superseded. No open title appears in `git log --oneline -50`; open items still carry no attempts field, so the attempts>=2 rule cannot be applied.
- WIP: the 3 newest qa/* branches are merged, no wip tips. Tree still dirty since 21:53 (`M src/editor/EditorSurface.tsx`, `?? src/editor/commentReveal.{ts,test.ts}`), so the loop idles every cycle and that is the only zoom-correct qa-518 reveal.
- Human: (1) land or drop the commentReveal WIP; (2) dedupe the importer on (source, hint) against all statuses — 8 items filed in two hours for two known defects; (3) fix or delete the dead source-view assertion in smoke.mjs.

## 2026-11-30T23:53:00Z
Read: `git show --first-parent` (src/, qa/smoke.mjs, src/lib/latex.test.ts) for 3b3f599 / d5a3630 / bf3a936; qa/report.json; qa/backlog.json (792 items, 70 open); `git log --oneline -50`; tips of the 3 newest qa/* branches; `git status`; `npx vitest run src/components/MathDialog.test.tsx`; grep of src/styles.css.
- Gate: ok=true, 39 steps, 0 failures — no check vanished, no step renamed. Report still carries the medium observation "source view toggle did not reveal an editable LaTeX surface" beside a passing "source view shows the LaTeX textarea" step (harness bug already logged).
- 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" — App.tsx passes activeCommentId/commentReveal, EditorSurface.tsx paints `.comment-highlight-active` and scrolls; addresses its title, deletes no test, no copy-gating.
- d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target" — adds `completeLinkAddress` + 1 test, nothing loosened. Leaves qa-761 ("bare mailto:/tel: exports an empty target") genuinely open: the opaque-scheme branch returns trimmed `mailto:` as-is, so no override there.
- bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error}..." is test-only again (a99ddde, no src/): the defect was already fixed by 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable". Rendered, the new test passes (2/2) — harmless but redundant; explorer keeps re-filing fixed defects.
- Queue: 12 open items queued superseded — 5 byte-identical re-imports of qa-759 (782/783/784/785/790), qa-786+qa-791 vs qa-656, qa-789+qa-792 vs qa-562, and reworded twins qa-778 vs qa-649 (same 50-h2 paste → 109 pages), qa-787 vs qa-659 (no focus after reload), qa-788 vs qa-657 (failed write lost). No open title matches `git log --oneline -50`; no open item duplicates a done title; open items still carry no `attempts` field.
- WIP: 3 newest qa/* branches all merged, no wip tips. Tree dirty since 21:53 (`M src/editor/EditorSurface.tsx` now refactoring the qa-518 effect onto `./commentReveal`, `?? src/editor/commentReveal.{ts,test.ts}`) — untouched, loop keeps idling.
- Human: (1) the commentReveal WIP is the only zoom-correct qa-518 reveal (styles.css:1168 scales the sheet, scroll math is unscaled) — land or drop it; (2) dedupe by (source, hint) across all statuses, now 12 dupes; (3) tick qa-509-style items against the fix history before filing.

## 2026-12-01T00:08:31Z
Read: `git diff <merge>^1 <merge>` over src/, qa/smoke.mjs, src/lib/latex.test.ts for 3b3f599 / d5a3630 / bf3a936; `git show --stat` on a99ddde; qa/report.json; qa/backlog.json (812 items, 78 open); `git log --oneline -50` title scan; tips of the 3 newest qa/* branches; `git status`; `npx vitest run src/components/MathDialog.test.tsx`; `git log --oneline -6 -- src/components/MathDialog.tsx`.
- Gate: ok=true, 39 steps, all steps ok, 0 failures — no step vanished. The "source view toggle" observation beside a passing step is the already-logged harness bug, unchanged.
- 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" — real fix (App.tsx bumps commentReveal, EditorSurface.tsx paints .comment-highlight-active); no test touched, no copy fitted to the gate. Its scroll math is still unscaled under zoom, which the uncommitted WIP fixes.
- d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target" — adds `completeLinkAddress` + 1 new test, nothing loosened; error copy changed but smoke.mjs does not match it.
- bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error}..." is test-only: a99ddde adds `src/components/MathDialog.test.tsx` and no src/ change. The defect was already fixed by 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable". Test passes (2/2), so no harm — but this merge cycle changed no behaviour and qa-509 should be superseded by qa-456, not "fixed".
- Queue: 15 open items queued superseded, all byte-identical re-imports of three known open defects — qa-793/796/799/802/805 vs qa-759, qa-794/797/800/803/806 vs qa-656, qa-795/798/801/804/807 vs qa-562. No open title appears in `git log --oneline -50`; no `attempts` field anywhere, so the attempts>=2 rule cannot fire.
- WIP: 3 newest qa/* branches (518/514/509) all merged, no wip tips. Tree dirty since 21:53 (`M src/editor/EditorSurface.tsx`, `?? src/editor/commentReveal.{ts,test.ts}`) — a zoom-correct rewrite of the qa-518 effect; left alone, and the loop will keep idling while it exists.
- Human: (1) dedupe the importer on (source, hint) across all statuses — 15 new dupes in one hour for three unfixed defects; (2) land or drop the commentReveal WIP, otherwise the qa-518 reveal stays zoom-blind; (3) check new items against the fix history before filing (qa-509 pattern).

## 2026-12-01T00:16:00Z
Read: `git diff <merge>^ <merge>` over src/, qa/smoke.mjs, src/lib/latex.test.ts for 3b3f599 / d5a3630 / bf3a936; qa/report.json; qa/backlog.json (827 items, 78 open); `git log --oneline -50`; tips of the 3 newest qa/* branches; `git status`; qa/smoke.mjs:125-134,198; `npx tsc -b` (0); `npm test` (500 pass, 1 skip).
- Gate: ok=true, 39 steps, 0 failures — no step vanished. qa/smoke.mjs:125 picks a control (.first()) that reveals nothing, so :134 records the same medium "source view toggle" observation while the real step at :198 passes: dead probe, harness not app.
- 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" — App.tsx bumps commentReveal, EditorSurface.tsx paints `.comment-highlight-active` + scrolls; matches title, no test touched, no copy fitted to gate. Scroll math still unscaled under zoom.
- d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target" — adds `completeLinkAddress` + 1 test, nothing removed; validateDialog (App.tsx:2209) gates submit, so the `?? value` fallback at :2275 is unreachable.
- bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error}..." — test-only (a99ddde, no src/); already fixed by 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable". Redundant but harmless; test passes.
- Queue: 15 exact re-imports queued superseded — qa-813/816/819/822/825 -> qa-759; qa-814/817/820/823/826 -> qa-656; qa-815/818/821/824/827 -> qa-562. No open title appears in `git log --oneline -50`; 0 open items have attempts>=2 (open items carry no attempts field, so that rule cannot fire).
- WIP: 3 newest qa/* branches all merged, no wip tips; qa/damaged-by-rust-tests still unmerged/untouched. The tree has been dirty since 19:02 local (`M src/editor/EditorSurface.tsx`, `?? src/editor/commentReveal.{ts,test.ts}`), so the loop has idled every cycle; last merge 3b3f599 is 2026-11-29 19:00:18 +0100, ~6h ago. tsc and npm test are green with the WIP present.
- Human: (1) land or drop the commentReveal WIP — it is blocking every merge, not just qa-518; (2) dedupe the importer on (source, hint) across all statuses (15 dupes in 4 cycles); (3) fix or delete the dead source-view probe at qa/smoke.mjs:125.

## 2026-12-01T00:33:48Z
Read: `git diff <merge-parent> <merge>` over src/ and tests for 3b3f599 / d5a3630 / bf3a936 (plus its commit a99ddde); qa/report.json; qa/backlog.json (844 items, 80 open); `git log --oneline -50` title scan vs open titles; tips of the 3 newest qa/* branches; `git status`; src/styles.css:1168 and src/editor/commentReveal.ts (WIP, read-only); `npx vitest run src/components/MathDialog.test.tsx`.
- Gate: ok=true, 39 steps, every step ok, 0 failures — nothing vanished. The "source view toggle" observation still sits beside a passing step (dead probe, as logged before): harness, not app.
- 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" — matches its title, no test weakened, no copy fitted to the gate; backlog line flipped to done. But the shipped scroll math (EditorSurface.tsx, `scrollTop += box.top - viewport.top`) mixes screen px with scroller px while styles.css:1168 scales the sheet by `--editor-zoom`, so reveal overshoots at any zoom != 1. Real residual defect in a merged fix; the uncommitted commentReveal.ts already fixes it with scrollIntoView.
- d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target" — adds `completeLinkAddress` + 1 test, no assertion removed; smoke.mjs untouched.
- bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error}..." — content commit a99ddde is test-only (new src/components/MathDialog.test.tsx, no src/ change); defect already fixed by 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable". Test passes 2/2, harmless, but the cycle fixed nothing.
- Queue: 15 exact re-imports queued superseded — qa-828/833/836/839/842 -> qa-759; qa-829/834/837/840/843 -> qa-656; qa-830/835/838/841/844 -> qa-562 (each group also duplicates itself; kept the pre-existing canonical qa-759/656/562, which stay open). qa-831/832 are genuinely new. No open title appears in `git log --oneline -50`; 0 open items have attempts>=2 (open items carry no attempts field).
- WIP: 3 newest qa/* branches (518/514/509) all merged, no wip tips. Tree still dirty (`M src/editor/EditorSurface.tsx`, `?? src/editor/commentReveal.{ts,test.ts}`) so the loop keeps idling; untouched.
- Human: (1) land or drop the commentReveal WIP — it fixes the qa-518 zoom bug and is blocking every merge; (2) importer dedupe on (source, hint) across all statuses — 30 identical re-files for three unfixed defects in ~2h, and it will keep re-filing qa-759/656/562 after this override; (3) fix the dead source-view probe at qa/smoke.mjs:125.

## 2026-12-01T00:59:18Z
Read: `git diff <merge>~1 <merge> -- src/ qa/smoke.mjs` for 3b3f599 / d5a3630 / bf3a936, source commits 730a8b4 / 185da9a / a99ddde, qa/report.json, qa/backlog.json (859 items, 80 open), `git log --oneline -50` vs open titles, tips of the 3 newest qa/* branches, `git status`, vitest on MathDialog.test.tsx and the uncommitted commentReveal.test.ts.
- Gate: ok=true, 39 steps, 0 failures, nothing dropped. The medium "source view toggle did not reveal an editable LaTeX surface" observation still sits beside a passing step — dead probe in the harness, as logged before.
- 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" — matches its title, no test weakened, no copy fitted to the gate. But the merged scroll math (`scrollTop += box.top - viewport.top`) mixes screen px with scroller px while the sheet is zoom/fit-scaled, so reveal still overshoots at zoom != 1; the uncommitted commentReveal.ts already fixes it with scrollIntoView.
- d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target" — adds `completeLinkAddress` plus one test, additions only, smoke.mjs untouched.
- bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} ..." — content commit a99ddde is test-only (new MathDialog.test.tsx, no src/ change); the defect was already fixed by 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable", and qa-509's own note says "the fixer never ran". Test passes 2/2, so harmless, but the cycle credits a fix it did not make.
- Queue: 20 overrides. 15 exact re-imports -> qa-845/848/851/854/857 -> qa-759, qa-846/849/852/855/858 -> qa-656, qa-847/850/853/856/859 -> qa-562 (canonicals stay open). 5 same-defect pairs, oldest kept: qa-812 -> qa-530, qa-810 -> qa-661, qa-811 -> qa-570, qa-809 -> qa-742, qa-808 -> qa-660. No open title appears in `git log --oneline -50`; 0 open items have attempts>=2.
- WIP: branches 518/514/509 all merged, no wip tips. Tree still dirty (`M src/editor/EditorSurface.tsx`, `?? src/editor/commentReveal.{ts,test.ts}`); LOG shows the loop idling on it every ~40s since 00:32, and only the tester importer runs. WIP test passes 4/4.
- Human: (1) land or drop the commentReveal WIP — it fixes the qa-518 zoom bug and blocks every merge while the tree is dirty; (2) dedupe the importer on (source, hint) across all statuses, it re-filed the same 3 findings 5x again this cycle; (3) fix or delete the dead source-view probe.

## 2026-12-01T01:10:00Z

- Gate: qa/report.json ok=true, 39/39 steps (no step lost), 0 failures; 2 low/medium observations (Tab indent no-op, source view not exposed) are already known.
- 730a8b4 "merge qa-518: Clicking a comment thread ... does not reveal or mark the commented text" — addresses the item, but its scroll math (`scroller.scrollTop += box.top - viewport.top ...`) mixes screen-pixel rects with scrollTop, exactly what the untracked `src/editor/commentReveal.ts` warns against, so reveal mis-centres off 100% zoom. No test accompanies the merged UI change. The corrected version (helpers + commentReveal.test.ts) is uncommitted.
- 185da9a "merge qa-514: Add link accepts an address with no host ..." — adds `completeLinkAddress`, one test; scheme-less completion reaches export; no test weakened, smoke.mjs untouched. Clean.
- bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} ..." — content commit a99ddde is test-only; defect was already fixed by 0176362 "qa-456: Valid math containing the literal text ... is rejected by the dialog as unrenderable". Harmless regression test, but the cycle is credited with no fix.
- Queue: 83 open. 16 open copies of 3 persistence defects (qa-562/656/759 families), re-filed after the 01:00 supersession round — the importer is not deduping against superseded items. Queued 15 overrides: qa-860/863/866/874/880 -> qa-759, qa-861/864/867/878/881 -> qa-656, qa-862/865/868/879/882 -> qa-562. No open title appears in `git log --oneline -50`; 0 open items have attempts>=2.
- WIP: branches qa-518/514/509 all merged, no wip tips. Tree dirty (`M src/editor/EditorSurface.tsx`, `?? src/editor/commentReveal.{ts,test.ts}`); LOG shows the loop idling since ~01:00 on it while tester imports keep landing.
- Human: (1) land or drop the commentReveal WIP — it fixes the qa-518 zoom bug and nothing can merge while the tree is dirty; (2) make the importer skip findings that match a superseded item, else it will keep adding ~3 dups/cycle indefinitely.

## 2026-12-01T01:35:46Z

- Read: `git diff <merge>~1 <merge> -- src/ qa/smoke.mjs` for 3b3f599/730a8b4, d5a3630/185da9a, bf3a936/a99ddde; qa/report.json; qa/backlog.json (899 items, 85 open); `git log --oneline -50` vs open titles; tips of the 3 newest qa/* branches; `git status` + the uncommitted commentReveal files.
- Gate: ok=true, 39/39 steps, 0 failures, nothing lost.
- 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" — matches its title, additions only, no test weakened, smoke.mjs untouched. But it still ships the zoom-unaware scroll math (`scrollTop += box.top - viewport.top` over screen-pixel rects) while styles.css scales the sheet; the untracked `src/editor/commentReveal.ts` (mtime 19:02, ~2 min after the merge) fixes it with `scrollIntoView` and is still uncommitted.
- d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target" — adds `completeLinkAddress` + one test, additions only. Clean.
- bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} ..." — content commit a99ddde is test-only (new MathDialog.test.tsx); the defect was already fixed by 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable", so the cycle is credited with no fix. Harmless.
- Queue: 21 overrides. 15 exact re-imports: qa-883/886/889/892/897 -> qa-759, qa-884/887/890/893/898 -> qa-656, qa-885/888/891/894/899 -> qa-562 (canonicals 759/656/562 stay open). 6 same-repro re-files, oldest kept: qa-869 -> qa-682, qa-870 -> qa-683, qa-871 -> qa-606, qa-872 -> qa-687, qa-873 -> qa-688, qa-875 -> qa-673.
- No open title appears in `git log --oneline -50`; 0 open items have attempts>=2.
- WIP: branches qa-518/514/509 all merged, no wip tips. Tree dirty (`M src/editor/EditorSurface.tsx`, `?? src/editor/commentReveal.{ts,test.ts}`), so qa/LOG.md shows every cycle since 01:12 doing "WORK IN PROGRESS ... idling" and only the tester importer running.
- Human: the loop has merged nothing since 2026-11-29 19:00 — the dirty tree is the stall, and it is also the only queued fix for the qa-518 zoom bug. Land or revert it, then make the importer dedupe findings against superseded items too (15 duplicates arrived in one import round).

## 2026-12-01T01:59:04Z

- Read: `git show 3b3f599 -- src/ qa/smoke.mjs src/lib/latex.test.ts` (empty; combined diff hides merge content, so re-ran as `git diff db8b457 3b3f599 -- ...`), `git show 185da9a -- ...`, `git show a99ddde -- ...`; qa/report.json; qa/backlog.json (918 items); open titles vs `git log --oneline -50`; tips of the 3 newest qa/* branches; `git status`.
- Merges: 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" — additive (App state + EditorSurface effect + CSS), matches its title, smoke.mjs/tests untouched. 185da9a "qa-514: Add link accepts an address with no host and writes a dead PDF link target" — `completeLinkAddress` + one test, no deletions. Both clean.
- a99ddde "qa-509: Math dialog rejects the valid formula \text{katex-error} ..." stays test-only; confirmed MathDialog.tsx has no change since 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable", so this test asserts behavior fixed before the item was filed. Ran it: 2/2 pass.
- Gate: ok=true, 39 steps, 0 failures — unchanged. One inconsistency: observation "source view toggle did not reveal an editable LaTeX surface" (medium) coexists with step "source view shows the LaTeX textarea" ok=true; either the observation is stale or it drives a control the step does not.
- Queue: no open title matches `git log --oneline -50`; 0 open items have attempts>=2. 19 overrides, all re-imports since the 01:35 pass: qa-900/903/906/909/912/916 -> qa-759, qa-901/904/907/910/913 -> qa-656, qa-902/905/908/911/914 -> qa-562 (canonicals stay open), plus qa-915 -> qa-704, qa-917 -> qa-760, qa-918 -> qa-705 (identical repro text, reworded titles).
- WIP: qa-518/514/509 branches are all merged, no wip tips. Tree still dirty (M src/editor/EditorSurface.tsx, ?? src/editor/commentReveal.ts, commentReveal.test.ts) — the refactor of the 3b3f599 scroll logic.
- Human: duplicate inflow doubled in one round (15 -> 19) because the six canonicals (759/656/562/704/705/760, all high/medium) are never attempted while the loop idles on the dirty tree; dedupe in the importer is still the missing fix. Also qa-917 carries a copy-pasted `source` string from the footnote finding, so the explorer's re-filing is mechanical.

## 2026-12-01T02:04:28Z

- Read: `git show --stat` + full `src/`+test diffs for 3b3f599/730a8b4, d5a3630/185da9a, bf3a936/a99ddde; qa/report.json; qa/backlog.json (933 items, 79 open); open titles vs `git log --oneline -50`; tips of the 3 newest qa/* branches; `git status`.
- Gate: ok=true, 39 steps, 0 failures — no check lost.
- 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" — additive (App state + EditorSurface effect + CSS), matches its title, no test/smoke change. 185da9a "qa-514: Add link accepts an address with no host and writes a dead PDF link target" — adds `completeLinkAddress` + one test, no deletions. Both clean.
- a99ddde "qa-509: Math dialog rejects the valid formula \text{katex-error} ..." is test-only (new MathDialog.test.tsx); `src/components/MathDialog.tsx` was last changed by 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable". The merge is credited with a defect fixed before it was filed — no source regression, so no override.
- Queue: 15 overrides, all exact re-imports of three still-open canonicals — qa-919/922/925/928/931 -> qa-759, qa-920/923/926/929/932 -> qa-656, qa-921/924/927/930/933 -> qa-562 (canonicals 562/656/759 stay open). No open title appears in `git log --oneline -50`; 0 open items have attempts>=2.
- WIP: newest qa/* branches (518/514/509) are all merged, no wip tips. Tree still dirty: `M src/editor/EditorSurface.tsx`, `?? src/editor/commentReveal.ts`, `?? src/editor/commentReveal.test.ts` — a refactor of the 3b3f599 scroll math to `scrollIntoView`; I ran its test (4/4 pass) but it is still nothing but local after ~2 days.
- Consequence: newest commit is still 3b3f599, so no merge since 2026-11-29 19:00; qa/LOG.md shows every cycle idling on those 3 files while the tester re-files the same 3 defects (933 items now, +15 in the last hour).
- Human: land or drop the commentReveal WIP — it blocks every fixer cycle and it is also the only queued fix for the qa-518 zoom-unaware scroll — then make the importer dedupe against superseded items, or the backlog grows ~3 items per cycle forever.

## 2026-12-01T02:25:46Z

- Read: `git show --stat` + `src/`/test diffs for 3b3f599/730a8b4 ("merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document"), d5a3630/185da9a ("qa-514: Add link accepts an address with no host and writes a dead PDF link target"), bf3a936/a99ddde; qa/report.json; qa/backlog.json (949 items, 80 open); open titles vs `git log --oneline -50` (also Jaccard>=0.6 token match); `git for-each-ref --sort=-committerdate` for qa/* tips; `git status`.
- Gate: ok=true, 39 steps, 0 failures — no check lost. Changed files in the last 20 commits show qa/smoke.mjs untouched since adab8c0 "qa+docs: gate the Zotero import panel, document the Zotero setup".
- Merges clean: 3b3f599 additive (App state + EditorSurface effect + CSS), 185da9a adds `completeLinkAddress` plus one test with no deletions, both match their titles. bf3a936 ("merge qa-509: Math dialog rejects the valid formula \text{katex-error} ...") is still test-only — MathDialog.tsx last touched by 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable" — so the item was already fixed; harmless regression test, no override.
- 16 overrides, all re-import floods, no canonicals touched: qa-934/938/941/944/947 -> qa-759, qa-935/939/942/945/948 -> qa-656, qa-936/940/943/946/949 -> qa-562, plus qa-937 -> qa-623 ("Commenting inline code creates a detached thread with a false deleted-text warning", same defect reworded). Titles are paraphrased ("so a reload" vs "so reloading"), so plain-title dedupe misses them.
- Open titles vs last 50 commits: no match. Open items with attempts>=2: none (the canonicals 562/656/759 have attempts=None — never attempted).
- WIP: tips of qa-518/514/509 branches are the fix commits, all merged, no wip tips. Tree still dirty: `M src/editor/EditorSurface.tsx`, `?? src/editor/commentReveal.{ts,test.ts}` — unchanged refactor of the 3b3f599 scroll math; nothing landed since 3b3f599 (2026-11-29 19:00).
- Human: the tester now re-files the same 3 findings every ~39s (qa/LOG.md 02:21:27, 02:22:07, 02:22:46, 02:23:26 -> backlog 933 -> 949 in 20 min), because the importer dedupes only against open items and the loop is stuck idling on those 3 dirty files. Land/revert the commentReveal WIP and dedupe imports against superseded ids, or the backlog grows ~12 items per 3 min indefinitely.

## 2026-12-01T02:44:36Z

Checked: merges 3b3f599 / d5a3630 / bf3a936 (show --stat + src diff), qa/report.json gate, qa/backlog.json (84 open of 969), tips of the 3 newest qa/* branches.
- Merge quality: no findings. 730a8b4 adds App state + EditorSurface effect + CSS for the named comment-reveal defect; 185da9a adds `completeLinkAddress` and one new test, no deletions, no copy aligned to the gate (`grep` of qa/smoke.mjs finds no link-error string). a99ddde (merged by bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} ...") is test-only because 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable" already fixed it — real bug, item was a duplicate, test passes (500 passed, 1 skipped).
- Gate: ok true, 39 steps, 0 failures, 0 console errors, finishedAt 02:43:08. report.json observation "source view toggle did not reveal an editable LaTeX surface" conflicts with step "source view shows the LaTeX textarea" ok — observation noise, not a dropped check.
- Queue: 20 overrides, all duplicates of older open items; canonicals 562/656/719/720/721/759/775/718 untouched. Re-import flood is unabated: 950-969 landed in ~2 min, titles reworded ("so a reload" vs "so reloading", "dead link" vs "bogus link") so exact-title dedupe misses them, and 956-960 re-file source-editor items 718/720/721/775/719 filed earlier today. No open item has attempts>=2; no open title appears in git log -50.
- WIP: branch tips 730a8b4 / 185da9a / a99ddde are the fix commits, all merged, no wip tips. Tree still dirty with the same 3 files, nothing landed since 3b3f599 (2026-11-29 19:00).
- Human: superseding re-imports one cycle at a time will not fix this. The importer needs to dedupe against superseded ids / normalized titles, and the idle loop needs the `src/editor/commentReveal.{ts,test.ts}` + `EditorSurface.tsx` WIP landed or reverted, or the backlog grows without bound.

## 2026-12-01T03:12:41Z

- Read: `git show --stat` + src/test diffs for 3b3f599 ("merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document"), d5a3630 ("merge qa-514: Add link accepts an address with no host and writes a dead PDF link target"), bf3a936 ("merge qa-509: Math dialog rejects the valid formula \text{katex-error} ..."); qa/report.json; qa/backlog.json (984 items, 79 open); `git log --oneline -50`; tips of the 3 newest qa/* branches; `git status`.
- Merge quality: no findings. 3b3f599 is additive (App state + EditorSurface effect + `.comment-highlight-active` CSS) and matches its title; d5a3630 adds `completeLinkAddress` + one new test, no deletions, and the changed link-error copy matches no string in qa/smoke.mjs (grepped "complete link address", "supported scheme"). bf3a936 is test-only again: MathDialog.tsx was last fixed by 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable", so qa-509 was a reworded duplicate that got closed with a regression test — harmless, no override.
- Gate: ok=true, 39 steps, 0 failures, 0 console errors (finishedAt 03:08:37). qa/smoke.mjs untouched since adab8c0 "qa+docs: gate the Zotero import panel, document the Zotero setup".
- Queue: 15 overrides, all re-import floods, canonicals untouched: qa-970/973/976/979/982 -> qa-759, qa-971/974/977/980/983 -> qa-656, qa-972/975/978/981/984 -> qa-562. No other exact-duplicate open titles, no open title in `git log --oneline -50`, no open item with attempts>=2.
- WIP: tips of qa-518/514/509 branches are the fix commits, all merged, no wip tips. Tree still dirty since 3b3f599 (2026-11-29 19:00): `M src/editor/EditorSurface.tsx`, `?? src/editor/commentReveal.{ts,test.ts}` — a refactor of the qa-518 scroll math that never landed; loop logs "WORK IN PROGRESS outside qa/ (3 file(s)) — idling" every cycle.
- Human: 15 new items (970-984) arrived in three imports (02:46, 02:47, 03:08) — the importer still dedupes only against open ids, so the same three findings re-enter every cycle and this queue never drains. Land or drop the commentReveal WIP so fixer cycles can run, then fix importer dedupe against superseded/normalized titles; that is a harness change, not something I can queue as a backlog item.

## 2026-12-01T03:39:36Z

- Read: `git show --stat` + parent diffs for 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document", d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target", bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka"; qa/report.json; qa/backlog.json (1004 items, 82 open); tips of qa-518/514/509; `git status`.
- Merges: no findings. 3b3f599 is additive (App state + EditorSurface effect + `.comment-highlight-active` CSS) and matches its title; d5a3630 adds `completeLinkAddress` + one new test, no deletions, error copy matches no string in qa/smoke.mjs; bf3a936 is test-only because 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable" already fixed it — regression test passes (2/2), no override.
- Gate: ok=true, 39 steps, 0 failures, 0 console errors — no check lost.
- Queue: 18 overrides, all paraphrased re-imports of still-open canonicals: qa-985/988/992/995/1000 -> qa-759; qa-986/990/993/996/998/1001 -> qa-656; qa-987/991/994/997/999/1002 -> qa-562; qa-989 -> qa-649 "Fifty consecutive headings accumulate page-sized padding and turn a 200-word document into 109 pages".
- No open title appears in `git log --oneline -50`; no open item has attempts>=2; canonicals 562/649/656/759 stay open.
- WIP: newest qa/* branch tips (730a8b4/185da9a/a99ddde) are merged fix commits, no wip tips. Tree still dirty since 3b3f599 (2026-11-29 19:00): `M src/editor/EditorSurface.tsx`, `?? src/editor/commentReveal.{ts,test.ts}`; the loop logs "WORK IN PROGRESS outside qa/ (3 file(s)) — idling" every cycle.
- Human: the importer still dedupes only against open ids, so 985-1002 re-filed qa-759/656/562 (and 989 re-filed qa-649) within minutes of the last supersede; land or drop the commentReveal WIP so fixer cycles can run, then dedupe imports against superseded ids/normalized titles.

## 2026-12-01T04:06:08Z

- Read: `git show --stat` + src/test diffs for 3b3f599, d5a3630, bf3a936; qa/report.json; qa/backlog.json (1019 items, 81 open); `git log --oneline -12/-50`; tips of qa-518/514/509; `git status`.
- Merges: 3b3f599/d5a3630/bf3a936 match their titles; no test or assertion deleted; bf3a936 is test-only because 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable" already fixed it (new test passes 2/2); no copy changed to match the gate (`grep` of qa/smoke.mjs for "complete link address"/"supported scheme": none).
- Defect in 3b3f599 (qa-518): the reveal does `scrollTop += rectDelta`, but the sheet is `transform: scale(var(--editor-zoom))` (src/styles.css:1168), so at zoom != 100% the scroll overshoots/under-centres. The uncommitted `src/editor/commentReveal.ts` fixes exactly this (`scrollIntoView({block:"center"})`, with tests). Needs an item or the WIP landed.
- Gate: ok=true, 39 steps, 0 failures, 0 console errors. Observation "source view toggle did not reveal an editable LaTeX surface" contradicts the passing "source view shows the LaTeX textarea" step — probe noise, not a dropped check.
- Queue: 14 overrides, all paraphrased re-imports: qa-1003/1006/1009/1012/1015 -> qa-759; qa-1004/1007/1010/1013 -> qa-656; qa-1005/1008/1011/1014/1017 -> qa-562. Canonicals stay open. No other duplicate open titles; no open title in `git log --oneline -50`; no open item with attempts>=2.
- WIP: every qa/* branch tip is a merged fix commit, no wip tips. Tree still dirty since 3b3f599: `M src/editor/EditorSurface.tsx`, `?? src/editor/commentReveal.{ts,test.ts}`; loop idles ("WORK IN PROGRESS outside qa/ (3 file(s))") since 03:43:44, and its last explore exited 124.
- Human: qa-1019 (open, low) is a *new* trigger, not a qa-527 re-file — qa-527 was merged in 0772675 "merge qa-527: Hand-written LaTeX comments, table specs and short captions vanish on reload..." and 1019 reports the comment dropped on the next visual keystroke with "Saved locally" still shown, so treat it as a regression of that fix. Importer still dedupes only against open ids.

## 2026-12-01T04:12:26Z

- Read: `git show --stat` + src/test diffs for 3b3f599, d5a3630, bf3a936; qa/report.json; qa/backlog.json (1024 items, 72 open); `git log --oneline -12/-50`; tips of qa-518/514/509; `git status`; ran the touched tests.
- Merges: all three match their subjects; no test or assertion deleted; qa/smoke.mjs untouched by them (grep "complete link address"/"supported scheme": no hits). 185da9a "qa-514: Add link accepts an address with no host..." and 730a8b4 "qa-518: Clicking a comment thread in the Review panel..." are real fixes. a99ddde "qa-509: Math dialog rejects the valid formula \text{katex-error}..." is test-only: 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable" had already fixed the code; new test passes (164 tests).
- Defect still in 3b3f599 (qa-518): the reveal does `scrollTop += rect delta` although the sheet is transform-scaled by zoom (src/styles.css:1168), so it over/undershoots away from 100%. The uncommitted src/editor/commentReveal.ts replaces it with `scrollIntoView`; no gate step covers the zoomed case.
- Gate: ok=true, 39 steps (unchanged), 0 failures, 0 console errors, 0 skipped. Observation "source view toggle did not reveal an editable LaTeX surface" contradicts the passing "source view shows the LaTeX textarea" step — probe noise.
- Queue: 7 overrides. qa-1020/1021/1022/1023/1024 are exact re-files of qa-759 (fourth such batch; 1003-1015 were already superseded). qa-1016 duplicates qa-657 and qa-1018 duplicates qa-659 — reworded, so the exact-title dedupe missed both.
- No open title appears in `git log --oneline -50`; no open item has attempts>=2; canonicals 657/659/759 stay open.
- WIP: every qa/* branch tip (730a8b4/185da9a/a99ddde) is a merged fix commit, no blocked branch. Tree still dirty since 3b3f599: `M src/editor/EditorSurface.tsx`, `?? src/editor/commentReveal.{ts,test.ts}`; `npx tsc -b` passes and jsdom is installed, so the refactor is landable — the loop has idled every cycle since 03:43:44 on it.
- Human: the explorer re-files the same persistence/link findings every few minutes (759 now has 5 clones, 656 9, 562 6). Land or discard the commentReveal WIP so fix cycles resume, and dedupe imports on normalized title against superseded ids too, or the backlog regrows faster than the fixer drains it.

## 2026-12-01T04:35:46Z

- Read: `git diff <merge>^1 <merge> -- src/ qa/smoke.mjs` for 3b3f599/d5a3630/bf3a936; qa/report.json; qa/backlog.json (1034 items, 75 open); `git log --oneline -50/-200`; tips of qa-518/514/509; `git status`; ran MathDialog.test.tsx + commentReveal.test.ts (6 passed).
- Merges: subjects match the diffs; no test or assertion deleted; qa/smoke.mjs untouched by all three (no "complete link address"/"supported scheme" copy in the gate). 185da9a "qa-514: Add link accepts an address with no host and writes a dead PDF link target" is a real fix (new pure fn + test, no assertions removed).
- bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} ..." is test-only: 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable" already shipped the fix, so a whole cycle was spent re-fixing a done item. Merge is harmless (2 new tests green), the queue call was not.
- Live defect in 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document": the reveal does `scrollTop += rect delta`, but the sheet is `transform: scale(var(--editor-zoom))` (src/styles.css:1168), so off-screen comments are centred wrongly at any zoom != 100%. No gate step covers it. The uncommitted refactor (src/editor/commentReveal.ts, which documents exactly this) fixes it and its tests pass.
- Gate: ok=true, 39 steps (unchanged), 0 failures, 0 console errors. Observation "source view toggle did not reveal an editable LaTeX surface" still contradicts the passing "source view shows the LaTeX textarea" step — probe noise, not a dropped check.
- Queue: 6 overrides. qa-1025/1031/1032/1033/1034 are exact re-files of qa-759 (third batch tonight; 1003-1015 and 1020-1024 already superseded). qa-1026 duplicates qa-665 (only "the"/"a" differ, same why). Canonicals 759/665 stay open. No other exact dup; no open title in `git log --oneline -200`; no open item with attempts>=2.
- WIP: 730a8b4/185da9a/a99ddde are all merged fix commits, no wip tips. Tree dirty since 3b3f599 (`M src/editor/EditorSurface.tsx`, `?? src/editor/commentReveal.{ts,test.ts}`); LOG shows "WORK IN PROGRESS outside qa/ (3 file(s)) — leaving the tree alone, idling" on every cycle from 04:07:21 to 04:33:22, so ~30 min of fix cycles were lost and only tester imports ran.
- Human: land or discard the commentReveal WIP (I ran only its 6 tests, green; I did not run `npx tsc -b` on the dirty tree) so fix cycles restart; and make the importer dedupe against superseded ids plus near-title matches, or the link finding will keep costing a cycle per batch.

## 2026-12-01T05:01:55Z

- Read: `git show --stat`/src diff of 3b3f599+730a8b4, d5a3630+185da9a, bf3a936+a99ddde; qa/report.json; qa/backlog.json (1043 items, 78 open); `git log --oneline -12/-60`; tips of qa-518/514/509; `git status`; styles.css:1152/1168; ran `npx tsc -b` (0), MathDialog.test.tsx (2), commentReveal.test.ts (4).
- 185da9a "qa-514: Add link accepts an address with no host and writes a dead PDF link target" — real fix (completeLinkAddress + tests, no assertions removed). 730a8b4 "qa-518: ..." — real fix, new props threaded through both EditorSurface call sites; `.visual-editor-scroll` exists. qa/smoke.mjs untouched by all three, no copy changed to match the gate.
- a99ddde "qa-509: Math dialog rejects the valid formula \text{katex-error} ..." is test-only: 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable" already shipped the code change on Nov 29. Harmless merge, but a cycle spent on an already-fixed defect the dedupe did not catch. (Same waste the last run reported; it recurred.)
- Live defect in 3b3f599 (qa-518): reveal still does `scrollTop += rect delta` while the sheet is `transform: scale(var(--editor-zoom))` (src/styles.css:1168), so off-screen comments centre wrongly at any zoom != 100%. Uncommitted src/editor/commentReveal.ts fixes it; `npx tsc -b` and its 4 tests pass on the dirty tree.
- Gate: ok=true, 39 steps, 0 failures, 0 console errors — no check vanished. Observation "source view toggle did not reveal an editable LaTeX surface" still contradicts the passing "source view shows the LaTeX textarea" step (probe noise).
- Queue: 7 overrides, all re-files — qa-1035/1036/1041/1042/1043 -> qa-759 (identical titles; 1003-1034 already superseded), qa-1037 -> qa-673, qa-1040 -> qa-674 (reworded pairs, r=0.92/0.93, same repro and expected). No open title appears in `git log --oneline -60`; no open item has attempts>=2; no in_progress or blocked items.
- WIP: 730a8b4/185da9a/a99ddde are merged fix tips, no wip branch, none unmerged. Tree dirty since 3b3f599: `M src/editor/EditorSurface.tsx`, `?? src/editor/commentReveal.{ts,test.ts}` — the loop has idled on it since 04:31 ("WORK IN PROGRESS outside qa/ ... idling"), so only tester imports ran for ~30 min. No src commit since 3b3f599.
- Human: land or discard the commentReveal WIP so fix cycles resume (it is green under tsc + its unit tests); the zoom!=100% centring bug in merged qa-518 needs a backlog item, which only a human or the explorer can create. Explorer still re-files qa-759 every ~10 min; import dedupe should compare against superseded ids and near-titles, or the backlog outgrows the fixer.

## 2026-12-01T05:23:51Z

- Read: `git diff <merge>^1 <merge> -- src/ qa/smoke.mjs src/lib/latex.test.ts` for 3b3f599/d5a3630/bf3a936; qa/report.json; qa/backlog.json (1049 items, 77 open); `git log --oneline -50`; tips of qa-518/514/509; `git status`; ran MathDialog.test.tsx (2 passed). qa/smoke.mjs untouched by all three merges; no test or assertion deleted; no UI copy changed to match a gate string.
- 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" — real fix (highlight paint + scroll on `activeCommentId`/`commentReveal`); props wired at the single `<EditorSurface` call site (src/App.tsx:2971), `.visual-editor-scroll` exists. Defect remains: reveal adds a screen-space rect delta to `scrollTop` while the sheet is `transform: scale(var(--editor-zoom))` (src/styles.css:1168), so off-screen comments centre wrongly at zoom != 100%. No backlog item covers it.
- d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target" — real fix (`completeLinkAddress` in src/lib/latex.ts + 9 new assertions); validation and submit both use it.
- bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} ..." is test-only: 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable" already shipped the code change. Harmless (tests green) but another cycle spent on an already-done item; import dedupe still ignores finished/superseded ids.
- Gate: ok=true, 39 steps, 0 failures, 0 console errors — no check vanished. Observation "source view toggle did not reveal an editable LaTeX surface" still contradicts the passing "source view shows the LaTeX textarea" step (probe noise, unchanged across runs).
- Queue: 5 overrides, all re-files of qa-759 — qa-1044/1045/1046/1048/1049 have identical titles and identical `why` to qa-759 (1003-1043 already superseded the same finding). No other exact dup among open items; no open title appears in `git log --oneline -50`; no open item has attempts>=2; no in_progress or blocked items.
- WIP: tips of qa-518/514/509 are merged fix commits (730a8b4/185da9a/a99ddde), no wip commit, nothing unmerged. Tree dirty since 3b3f599: `M src/editor/EditorSurface.tsx`, `?? src/editor/commentReveal.{ts,test.ts}` — LOG.md shows "WORK IN PROGRESS outside qa/ (3 file(s)) — leaving the tree alone, idling" every cycle from 04:37 to 05:22, so only tester imports ran for ~45 min and nothing merged after 05:00.
- Human: land or discard the commentReveal WIP so fix cycles resume; add a backlog item for the zoom!=100% reveal centring in merged qa-518 (I cannot create items); make the importer dedupe normalised titles against superseded/done ids, or every ~10 min the explorer re-bills qa-759 as a new cycle's worth of work.

## 2026-12-01T05:49:18Z

- Checked: `git show --stat` + src/test diff for 3b3f599, d5a3630, bf3a936 (all equal to their branch tips, no conflict rewrites); qa/report.json; qa/backlog.json (1054 items, 77 open); `git log --oneline -50/-60`; tips of qa-518/514/509/508; `git status`; styles.css:1168.
- 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" — real fix, props wired at the single EditorSurface call site. Defect stays: reveal adds a screen-pixel rect delta to `scrollTop` while the sheet is `transform: scale(var(--editor-zoom))` (src/styles.css:1168), so off-screen comments centre wrongly at zoom != 100%. No open backlog item covers it.
- d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target" — real fix (`completeLinkAddress` + 9 assertions, none removed). Note: internal `#anchor` links are now rejected; no anchor-link feature exists, so this is a narrowing, not a broken promise.
- bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} ..." is test-only: 08d7608 "merge qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable" already shipped the code change. Harmless, but a third cycle spent on an already-fixed defect; dedupe still ignores done ids.
- Gate: ok=true, 39 steps, 0 failures, 0 console errors — no check vanished. Observation "source view toggle did not reveal an editable LaTeX surface" still contradicts the passing source-view step (probe noise).
- Queue: 5 overrides — qa-1050/1051/1052/1053/1054 -> superseded, all re-files of qa-759 (same repro/expected, titles differ only "a reload"/"reloading", "bogus"/"dead"; 1003-1049 already superseded). No other exact dup among open items; no open title appears in `git log --oneline -50`; nothing open with attempts>=2; no in_progress/blocked items.
- WIP: qa-518/514/509/508 tips are merged fix commits, no wip commit, nothing unmerged. Tree still dirty with the previous run's fix: `M src/editor/EditorSurface.tsx`, `?? src/editor/commentReveal.{ts,test.ts}` (uses `scrollIntoView({block:"center"})`). LOG.md shows "WORK IN PROGRESS outside qa/ (3 file(s)) — leaving the tree alone, idling" every cycle since 05:03, so only tester imports ran for ~45 min and nothing merged after 05:00.
- Human: land or discard the commentReveal WIP so fix cycles resume; add a backlog item for the zoom!=100% reveal centring (I cannot create items); make the importer dedupe normalised titles against done/superseded ids, or qa-759 returns every ~10 min.

## 2026-12-01T06:03:10Z

- Checked: `git diff <merge>^1 <merge> -- src/ qa/smoke.mjs src/lib/latex.test.ts` for 3b3f599/d5a3630/bf3a936; qa/report.json; qa/backlog.json (1063 items, 81 open); `git log --oneline -50`; tips of the 3 newest qa/* branches; `git status`; ran `npx tsc -b` (exit 0), MathDialog.test.tsx (2 passed), commentReveal.test.ts (4 passed).
- Merges: all three address their subjects, delete no test or assertion, and leave qa/smoke.mjs untouched; no UI copy matches a gate string. 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" and d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target" are real fixes.
- bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka" is test-only again: 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable" already shipped the code change. Fourth consecutive run reporting this; harmless but another cycle burnt on a fixed item.
- Gate: ok=true, 39 steps, 0 failures, 0 console errors — no check vanished, so no harness item.
- Queue: 7 overrides, all duplicates of already-open items. qa-1055/1056/1057/1058/1059/1061 -> superseded, byte-identical `why` to qa-759 (sixth batch of re-files of the same finding). qa-1062 -> superseded, same bare-`mailto:` defect as qa-761 (r=0.90, same repro/expected).
- No open title appears in `git log --oneline -50`; no open item has attempts>=2; no in_progress or blocked items. Backlog rose 77 -> 81 open since 05:49 with zero merges — all growth is duplicates.
- qa-761 is still a live defect in d5a3630's `completeLinkAddress`: an opaque scheme with nothing after the colon (`mailto:`) returns the bare string instead of null.
- WIP: tree unchanged for ~2.5 h — `M src/editor/EditorSurface.tsx`, `?? src/editor/commentReveal.{ts,test.ts}`. LOG.md shows "WORK IN PROGRESS outside qa/ (3 file(s)) — leaving the tree alone, idling" every cycle since 05:25; no merge after 05:00. No wip branch: all 3 newest qa/* tips are merged fix commits.
- Human must decide: (1) land or discard the commentReveal WIP — it is green (tsc 0, 4/4 tests) and no fix can merge while it sits there; (2) importer dedupe still ignores done/superseded ids and near-titles, so qa-759 has been re-filed 6 times and qa-761 twice; (3) a backlog item for the zoom!=100% reveal centring that qa-518 shipped is still owned by nobody, and I cannot create items.

## 2026-12-01T06:09:52Z

- Checked: diffs of 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document", d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target", bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka"; qa/report.json; qa/backlog.json (1067 items, 78 open); `git log --oneline -50`; tips of the 3 newest qa/* branches; `git branch --no-merged main`; `git status`.
- All three diffs match their subjects, add tests/assertions, delete none, leave qa/smoke.mjs untouched, and change no UI copy the gate looks for. qa-518 wires the two new props at the single `<EditorSurface` call site (src/App.tsx:2971); qa-514's latex.test.ts change is additive (+14, -0).
- bf3a936 is still test-only (5th run reporting it): the code fix shipped earlier as 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable", so qa-509 duplicated a done item; its new MathDialog.test.tsx is genuine and passes (2/2).
- Gate: ok=true, 39 steps, 0 failures, 0 console errors, finished 06:07:07Z — no check vanished.
- Queue: 5 overrides queued, all duplicates created by the 06:01 explore pass, oldest twin kept: qa-1060->superseded (qa-704, identical footnote repro), qa-1063 (qa-551), qa-1064 (qa-601), qa-1065 (qa-692, r=0.94), qa-1067 (qa-694).
- No exact duplicate open titles; no open title appears in `git log --oneline -50`; no open item has attempts>=2; no in_progress or blocked items. Open count 81 -> 78 only because the last run's 7 requeues landed; the new pass added 8 items, 5 of them re-files of already-open defects.
- WIP: unchanged for ~1 h — `M src/editor/EditorSurface.tsx`, `?? src/editor/commentReveal.{ts,test.ts}`; LOG.md says "leaving the tree alone, idling" every cycle, no merge since 05:00.
- No wip branch: all 3 newest qa/* tips are merged fix commits; the only unmerged branch, qa/damaged-by-rust-tests, is a stale 2026-11-23 "base" branch, not an item.
- Human must decide: (1) land or discard the commentReveal WIP so fix cycles resume; (2) the importer's dedupe matches exact titles only, so one explore pass re-filed 5 already-open defects and qa-759 keeps returning; (3) qa-518's reveal still adds a screen-pixel delta to `scrollTop` under `transform: scale(var(--editor-zoom))`, so centring is wrong at zoom != 100% and no open item owns it (I cannot create items).

## 2026-12-01T06:36:11Z

- Checked: diffs (vs first parent) of 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document", d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target", bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka"; qa/report.json; qa/backlog.json (1070 items, 76 open); `git log --oneline -50`; tips of the 3 newest qa/* branches; `git status`.
- All three diffs match their subjects, add tests/assertions (+14 for qa-514, new MathDialog.test.tsx for qa-509), delete none, and leave qa/smoke.mjs and existing test assertions untouched. No UI copy was changed to match a gate string.
- bf3a936 remains test-only (6th run reporting it): the real fix came earlier as 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable". The queued test is genuine and green (2/2).
- Gate: ok=true, 39 steps, 0 failures, 0 console errors — no check vanished.
- Queue: 2 overrides queued, both from the 06:33 import, older twin kept: qa-1069->superseded (qa-623), qa-1068->superseded (qa-710). No exact duplicate open titles; no open title appears in `git log --oneline -50`; no attempts>=2; no in_progress/blocked items.
- qa-761 is still live despite d5a3630: `completeLinkAddress("mailto:")` returns the bare scheme (opaque-scheme branch), so the empty target is still accepted.
- WIP unchanged for ~1.5 h: `M src/editor/EditorSurface.tsx` + `?? src/editor/commentReveal.{ts,test.ts}`; LOG.md idles "leaving the tree alone" every cycle and no merge has landed since 06:04. Newest 3 qa/* branches are all merged fix commits; only unmerged branch is stale qa/damaged-by-rust-tests ("base", 2026-11-23).
- Human must decide: (1) land or discard the commentReveal WIP so fix cycles resume — it duplicates the logic already inline in 3b3f599; (2) importer dedupe still matches exact titles only, so this pass re-filed two already-open defects under reworded titles; (3) qa-518's reveal adds a screen-pixel delta to `scrollTop` under `transform: scale(var(--editor-zoom))`, so centring is wrong at zoom != 100% and no item owns it.

## 2026-12-01T07:03:00Z

- Checked: 3 newest merges 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document", d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target", bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka" (no new merge since 06:04; diffs unchanged); qa/report.json; backlog (1070 items, 74 open); `git log --oneline -50`; 3 newest branch tips; `git status`.
- Merge quality: all three add-only, qa/smoke.mjs untouched, no UI copy aligned to a gate string. bf3a936 is still test-only because 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable" shipped the code; the new MathDialog.test.tsx is genuine and green (2/2).
- Gate: ok=true, 39 steps, 0 failures, 0 console errors, finished 07:00:11Z — nothing vanished. Observation "source view toggle did not reveal an editable LaTeX surface" looks like a probe artifact: step 5 clicks the first /source|split|visual/ button while step 7's `textarea[aria-label="LaTeX source"]` hard check passes. Harness softness, not an app regression.
- Queue: 0 exact duplicate open titles, 0 open ids in `git log --oneline -50`, 0 open items with attempts>=2, no in_progress/blocked. requeue.json = []. qa-1070 (prose+code selection) kept open: qa-623 is the detached-thread/false-warning defect, a different symptom.
- WIP unchanged since Nov 29 19:02: `M src/editor/EditorSurface.tsx`, `?? src/editor/commentReveal.{ts,test.ts}`; the loop idles every cycle. This tree is green (`npx tsc -b` exit 0; commentReveal.test.ts 4/4) and commentReveal.ts uses `scrollIntoView`, addressing the zoom caveat earlier reported. Human must land or discard it so fix cycles resume.
- Explore timed out twice (06:31, 06:58, exit 124, 0 new items); explorer may be spending its whole budget. Human should check its timeout.

## 2026-12-01T07:27:57Z
- Checked: 3 newest merges 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document", d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target", bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka"; qa/report.json; all 80 open backlog items; newest 10 qa/* branches; `git status`.
- Merge quality: no findings. 3b3f599 adds state + a paint/scroll effect + one CSS class, matches its title. d5a3630 adds `completeLinkAddress` and one new test, deletes nothing; grep of qa/smoke.mjs for "complete link address"/"supported scheme" — no hits, so no copy was bent to the gate. bf3a936 is test-only: 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable" already fixed the code; the new MathDialog.test.tsx passes 2/2.
- Gate: ok=true, 39 steps, 0 failures, 0 console errors (finished 07:24:53Z); qa/smoke.mjs last changed adab8c0 "qa+docs: gate the Zotero import panel, document the Zotero setup", not by these merges. `npx tsc -b` exit 0; `npm test` 500 passed / 1 skipped.
- Queue: 0 exact duplicate open titles, 0 open ids matching `git log --oneline -50`, 0 open items with attempts>=2, none in_progress/blocked. qa-1075 kept open: qa-486 (done) covers parse-error toasts, a different path from unsupported command/environment errors. requeue.json = [].
- Unmerged branch check: top 10 qa/* tips are all ancestors of HEAD; no wip-only branch.
- Human decision, unchanged since the previous section: `M src/editor/EditorSurface.tsx` + `?? src/editor/commentReveal.{ts,test.ts}` (+ qa files) are still sitting uncommitted, so the loop keeps idling. The WIP replaces 3b3f599's hand-rolled `scrollTop +=` centring (unscaled by `--editor-zoom`) with `scrollIntoView`; it is green, but it is untracked, so qa-518's zoom behaviour is only fixed in the working tree.

## 2026-12-01T07:54:49Z
- Checked: merges 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" (pair 730a8b4), d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target" (pair 185da9a), bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka"; qa/report.json; all 80 open items (token-overlap vs open and vs done, plus prefix match against the full 1671-commit log); branch tips; `git status`; `npx tsc -b` (exit 0); `npx vitest run src/editor/commentReveal.test.ts` (4/4 green).
- No merge is a fake: all three diffs do what their subject says, delete no test or assertion, and qa/smoke.mjs is untouched (last change adab8c0 "qa+docs: gate the Zotero import panel, document the Zotero setup"). qa-518 ships no regression test, so the reveal/scroll behaviour is only covered by the uncommitted WIP.
- bf3a936 is test-only, now for the 7th pass: the code fix is 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable"; the new MathDialog.test.tsx is genuine and passes 10/10 together with KatexMath.test.ts.
- Gate: ok=true, 39 steps, 0 failures, 0 console errors — no check vanished.
- Queue: 0 exact duplicate open titles, 0 open title found anywhere in `git log --oneline` (all 1671), 0 near-duplicates above 0.55 Jaccard against other open items, 0 attempts>=2. Previous overrides landed (qa-1068/qa-1069 are superseded).
- Not duplicates after reading the code: qa-675 is the hole 24a32e4 "qa-227: Both Bulleted and Numbered list buttons show as active in a mixed nested list" opened — its `documentHasList` makes Ctrl+A report both lists; qa-604 likewise bypasses the heading guard c0b5c92 "qa-218: Inserting a table of contents or a page break with the caret inside a heading splits the heading into two headings" because table insert never calls that helper. Both stay open.
- Deadlock, now 37 h: last merge 3b3f599 at 2026-11-29 19:00, all 80 open items at attempts=0. Cause: `qa/cycle.py:295-307` idles on any dirty/untracked file outside qa/ with no staleness timeout, and `M src/editor/EditorSurface.tsx` + `?? src/editor/commentReveal.{ts,test.ts}` have sat untouched since 19:02 that day.
- Human must decide: (1) commit the WIP (tree is green: tsc -b 0, commentReveal tests 4/4) or discard it — until then no item can ever be attempted; (2) add a max WIP age to cycle.py so one crashed fixer cannot freeze the loop indefinitely.

## 2026-12-01T08:21:11Z
- Checked: merges 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" (730a8b4), d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target" (185da9a), bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka" (a99ddde); qa/report.json; qa/backlog.json (1077 items, 81 open); top-10 qa/* tips; git status; `npx tsc -b` (exit 0); `npx vitest run src/editor/commentReveal.test.ts` (4/4).
- No fake merge: 3b3f599 adds the reveal/paint effect + active-comment CSS and 730a8b4's stat matches; d5a3630 adds `completeLinkAddress` with 10 assertions in latex.test.ts and no deletions; qa/smoke.mjs untouched by all three, no assertion removed, no UI copy bent to a gate string.
- bf3a936 is test-only (8th pass): the fix is 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable"; the new MathDialog.test.tsx is genuine and passes. qa-509 is a duplicate of an already-fixed bug, not a new fix.
- Gate: ok=true, 39 steps, 0 failures, 0 console errors — no check vanished. Its two observations (Tab indent, source view) are old qa-146/qa-115, both done; harmless noise, steps pass.
- Queue: 0 exact duplicate open titles, 0 near-duplicates ≥0.72 Jaccard among open, 0 open titles in the full 1671-commit log, 0 open items at attempts>=2 (all 81 open sit at attempts=null). Prior dedup work holds (74 copies of qa-562 already superseded onto the oldest).
- WIP leftover, unchanged for ~38 h: `M src/editor/EditorSurface.tsx` + `?? src/editor/commentReveal.{ts,test.ts}`; last merge still 3b3f599 (Nov 29 19:00) and LOG at 08:19:04 is still "leaving the tree alone, idling", so no item can be attempted.
- Overrides: none (qa/requeue.json = []).
- Human must decide, unchanged: commit or discard the green WIP (tsc -b 0, commentReveal 4/4), and add a max WIP age to qa/cycle.py so one dirty file cannot freeze the loop indefinitely.

## 2026-12-01T08:26:50Z
- Checked: merges 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" (730a8b4), d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target" (185da9a), bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka" (a99ddde); qa/report.json; qa/backlog.json (1077 items, 81 open, all attempts=null); 3 newest qa/* tips; git status; `npx tsc -b` (0); `npx vitest run src/editor/commentReveal.test.ts` (4/4).
- Still no fake merge. 3b3f599/730a8b4 add the reveal effect + CSS, 57 lines, no test or smoke change. d5a3630/185da9a add `completeLinkAddress` plus 10 new assertions and delete nothing. bf3a936/a99ddde are test-only: the real fix is 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable", so qa-509 was a duplicate of a fixed bug, not a fix.
- New, concrete: the merged qa-518 scroll code is wrong off 100% zoom. 730a8b4 does `scroller.scrollTop += box.top - viewport.top` using rect deltas, but the sheet is `transform: scale(var(--editor-zoom))` (styles.css:1168) so scrollTop is unscaled while rects are scaled; every other caret/zoom path divides by zoom first (EditorSurface.tsx:320 and :359). The sitting WIP is exactly that follow-up: commentReveal.ts switches to scrollIntoView and its zoom test passes — so the dirty tree is a real fix, not junk.
- qa-761 "Add link accepts a bare mailto: or tel: address and exports an empty link target" is correctly still open: 185da9a returns opaque mailto:/tel: addresses unchanged, so the empty-target case is untouched.
- Queue: 0 exact duplicate open titles, 0 near-duplicates >=0.86, 0 open titles matching an old commit subject. Closest three are genuinely distinct: qa-674 (blockquote nesting) vs 8c0cdc4 top-level list; qa-623 (inline code) vs 0452027 citation; qa-535 (image picker focus) vs 6dd91dc track-changes focus.
- WIP: 3 newest branches (qa-518, qa-514, qa-509) are all merged, no wip commits, nothing to hold back.
- Gate: ok=true, 39 steps, 0 failures, 0 console errors — no check vanished.
- Overrides: none (qa/requeue.json = []); reopening qa-518 would collide with the uncommitted fix that already covers it.
- Human must decide, unchanged ~38 h: commit or discard `M src/editor/EditorSurface.tsx` + `?? src/editor/commentReveal.{ts,test.ts}` (green: tsc 0, 4/4) — until then the loop idles and no item can run; and give qa/cycle.py a max WIP age so one dirty file cannot freeze the queue.

## 2026-12-01T08:49:48Z
- Checked: merges 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" (730a8b4), d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target" (185da9a), bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka" (a99ddde); qa/report.json; qa/backlog.json (1080 items, 84 open); 3 newest qa/* tips; git status; `npx vitest run src/components/MathDialog.test.tsx` (2/2).
- No fake merge. 730a8b4 adds the reveal/paint effect + CSS, 57 lines, no smoke/test edits, no copy bent to a gate string. 185da9a adds `completeLinkAddress` with 10 assertions in latex.test.ts, deletes nothing; its error-copy rewrite is not a string qa/smoke.mjs greps for.
- bf3a936 is test-only: the fix landed earlier in 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable". qa-509 was a duplicate refile, merged as a regression test — harmless but it shows the explorer still files already-fixed defects.
- Gate: ok=true, 39 steps, 0 failures, 0 console errors — no check vanished, step count matches today's baseline.
- Queue: 0 exact duplicate open titles, 0 open titles matching a commit subject in `git log --oneline -50`, 0 open items at attempts>=2 (max attempts in file is 2, none open). Two verbatim duplicates found by body, still open: qa-1078==qa-832 (identical why and repro) and qa-1079==qa-1028 (same Git-panel Escape loss).
- Overrides queued: qa-1078 -> superseded (dup of qa-832), qa-1079 -> superseded (dup of qa-1028); oldest kept in both pairs.
- WIP: 3 newest branches (qa-518, qa-514, qa-509) all merged, no wip commits. Tree still dirty >38 h: `M src/editor/EditorSurface.tsx`, `?? src/editor/commentReveal.{ts,test.ts}` — the zoom-correct follow-up to qa-518's scroll maths (730a8b4 uses unscaled rect deltas), not junk.
- Human must decide, unchanged: commit or discard the green WIP (commentReveal tests passed on the previous cycle) and give qa/cycle.py a max WIP age so one dirty file cannot keep the loop idling.

## 2026-12-01T09:18:17Z
- Checked: merges 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" (730a8b4), d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target" (185da9a), bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka" (a99ddde), diffed against their first parents; qa/report.json; qa/backlog.json (1083 items, 85 open); 3 newest qa/* tips; `git status`; `npx tsc -b` (no errors); `npm test` (500 passed, 1 skipped); `npx vitest run src/editor/commentReveal.test.ts` (4/4).
- No fake merges. 730a8b4 adds the reveal effect + CSS (57 lines, no test/smoke edit, no gate-string copy). 185da9a adds `completeLinkAddress` plus 10 assertions in latex.test.ts, deletes nothing. a99ddde is test-only: the real fix is 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable", so qa-509 refiled an already-fixed defect — the explorer is still filing done bugs.
- Gate: ok=true, 39 steps, 0 failures, 0 console errors — no check vanished.
- Queue: 0 exact duplicate open titles, 0 open items with attempts>=2, 0 open titles matching `git log --oneline -50`. One body-identical pair: qa-1030 vs qa-1080 (same Text color menu, same repro, only Tab count 10 vs 11).
- Override queued: qa-1080 -> superseded (duplicate of qa-1030, oldest kept).
- WIP: 3 newest branches (qa-518, qa-514, qa-509) all merged, no wip commits. Tree still dirty with `M src/editor/EditorSurface.tsx`, `?? src/editor/commentReveal.{ts,test.ts}` — the zoom-correct follow-up to 730a8b4's unscaled rect scroll maths; still green, now ~50 h old and blocking every cycle.
- qa-665 is legitimately still open: bb261e4's filler is gated on `index < firstTrailingBreak`, so two breaks directly before the bibliography still lose their blank page.
- Human must decide, unchanged: commit or discard the green WIP, and give qa/cycle.py a max WIP age so one dirty file cannot freeze the queue indefinitely.

## 2026-12-01T09:47:02Z
- State unchanged since 09:18:17Z — newest merge is still 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document"; then d5a3630 "merge qa-514: ..." and bf3a936 "merge qa-509: ...". Re-diffed all three against their first parents: no test/smoke deletion, no gate-string UI copy, no unrelated change. Details already in the 09:18 entry, including bf3a936 being test-only because 0176362 "qa-456: ..." had already fixed it.
- Gate: ok=true, 39 steps, 0 failures, 0 console errors (finishedAt 09:42:32Z). Nothing vanished; same soft step-5 observation as previous runs (smoke.mjs:125 matches the "Visual" button first, so the textarea absence never hard-fails there — only later at :198), already reported.
- Queue: 84 open, 0 exact duplicate open titles, 0 open titles matching `git log --oneline -50`, 0 open items with attempts>=2 — in fact every open item still has no attempts key, because no fix cycle has run since 2026-11-29.
- Intake weakness for a human: qa/explore.py:85,91 dedups on exact lowercase title only, so ~600 superseded rows are reworded repeats of a handful of defects (e.g. 30x "Add link's temporary https:// placeholder is autosaved"); that is what let qa-509 refile done qa-456.
- WIP: 3 newest qa/* branches end in real fix commits (730a8b4, 185da9a, a99ddde), none wip. The same 3 uncommitted files (`M src/editor/EditorSurface.tsx`, `?? src/editor/commentReveal.{ts,test.ts}`) are still in the tree; `npx tsc -b` clean, `npm test` 500 passed / 1 skipped, so it is green — but it is now past 50 h and the loop has logged "WORK IN PROGRESS ... idling" every ~40 s since 08:28.
- Overrides queued: none ([]). Human must still decide on that WIP, and on making cycle.py stop idling on it.

## 2026-12-01T10:13:05Z

Checked: 3 newest merges (3b3f599, d5a3630, bf3a936) vs their branch commits; qa/report.json; qa/backlog.json (88 open); all qa/* branch heads; qa/LOG.md tail.

- Merge quality: qa-518 (730a8b4) and qa-514 (185da9a) match their items; qa-514 only adds assertions (latex.test.ts +14) and weakens nothing.
- bf3a936/qa-509 carries **no production change**: the diff is a new `src/components/MathDialog.test.tsx` only. The defect was already fixed by 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable" (MathDialog.tsx dropped the `html.includes("katex-error")` test). qa-509 was a duplicate of done qa-456; a whole cycle bought only a regression test. Item is already `done`, so no override is possible — flagging for a human: the fixer should check history for an existing fix before branching.
- Gate: ok=true, 39/39 steps, 0 failures, 0 console errors (report 10:10:33Z–10:10:52Z). No step lost.
- Queue: no exact-duplicate open titles, no open item present in `git log --oneline -50`, no open item with attempts>=2. Nearest pairs are distinct bugs: qa-1073 (\\newline rejected) vs qa-1074 (\\url rejected); qa-710 (reject a tracked split) vs merged qa-277 (reject a merge). qa-1075 is *not* a re-file of done qa-486: latex.ts:2103 still throws "unsupported command" with no line, while latex.ts:2935 adds "(line N)" only for the environment errors.
- WIP: every `qa/*` branch is an ancestor of main — no unmerged wip branch, nothing blocked to note.
- Human decision: qa/LOG.md shows EXPLORE exiting 124 (timeout) three times in a row (09:12, 09:41, 10:10) yet importing tester findings afterwards; the explore deadline looks too short, but that is harness tuning, not an app defect.
- Tree still dirty with the same WIP seen at 09:47: `M src/editor/EditorSurface.tsx` (25 lines) plus untracked `src/editor/commentReveal.ts` (33) and `commentReveal.test.ts` (98) — a refactor of the just-merged qa-518 reveal logic, uncommitted for ~55 h, which is why the loop keeps idling.
Overrides queued: none ([]).

## 2026-12-01T10:39:27Z
Checked: merges 3b3f599, d5a3630, bf3a936 (each diffed against first parent); qa/report.json; qa/backlog.json (1087 items, 88 open); 3 newest qa/* branches vs main; qa/LOG.md tail; `npx tsc -b` + `npm test` on the working tree.
- Merge quality: 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" and d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target" match their items and delete no test/assertion. bf3a936 "merge qa-509: ..." is still test-only (new src/components/MathDialog.test.tsx) because 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable" already fixed it; that test passes, item already done, so nothing to override.
- Gate: ok=true, 39/39 steps, 0 failures, 0 console errors (10:16:50Z–10:17:09Z). Step 5's "source view toggle ... no editable surface" observation is the known smoke.mjs:125 locator matching the Visual button; the real step (:198) passes. No check vanished.
- Queue: no exact-duplicate open titles, no open title in `git log --oneline -50`, no open item with attempts>=2 (no fix cycle has run since 2026-11-29). Near pairs are genuinely distinct: qa-675 (Ctrl+A selection; 24a32e4's qa-227 fixed only the caret case), qa-1084 vs qa-1086 (same unexported table-cell block, different symptoms).
- WIP: no unmerged qa/* branch; the 3 newest heads are real fix commits. Tree still dirty: `M src/editor/EditorSurface.tsx` + untracked commentReveal.ts/commentReveal.test.ts, mtime 2026-11-29T19:02Z, ~40 h old. Tree is green (tsc exit 0, 500 passed, 1 skipped).
- Overrides queued: none ([]).
- Human must decide: (a) commit or discard that WIP — it is what keeps the loop logging "WORK IN PROGRESS ... idling"; (b) explore is now 5 consecutive timeouts with 0 items (LOG 08:19, 09:12, 09:41, 10:10, 10:37 all "agent exit 124"; 31 such lines overall), so the explore deadline needs raising or the pass disabling; (c) qa/explore.py:85,91 dedups on exact lowercase title, which is how done qa-456 was refiled as qa-509.

## 2026-12-01T10:47:00Z
Checked: diffs of 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document", d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target", bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka"; qa/report.json; qa/backlog.json (1091 items, 92 open); 3 newest qa/* branches; ran vitest on src/lib/latex.test.ts + src/components/MathDialog.test.tsx (164 passed).
- Merge quality: all three address their items and delete no test or assertion. 185da9a adds completeLinkAddress with 12 assertions, no existing test touched; 730a8b4 adds the reveal effect, no test. Its unchanged old error copy was not relied on by the gate (no "supported scheme"/"link address" string in qa/smoke.mjs), so the 185da9a copy change is not gate-fitting.
- Still open from earlier runs, no change: 730a8b4 centres with raw rect deltas (`scroller.scrollTop += box.top - viewport.top`) while the sheet is `transform: scale(var(--editor-zoom))` (src/styles.css:1168) and every other zoom path divides by zoom (EditorSurface.tsx:320, :359) — off-100% centring is wrong and no open item owns it (I cannot create items).
- Gate: ok=true, 39/39 steps, 0 failures, 0 console errors. No check vanished.
- Queue: 0 exact-duplicate open titles, 0 open titles inside `git log --oneline -50`, 0 open items with attempts>=2 (field still absent/0 on every open item). bf3a936 remains test-only because 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable" already fixed it.
- WIP: no unmerged branch — qa-518/qa-514/qa-509 heads are all ancestors of main, none ends in wip. The tree is still dirty: `M src/editor/EditorSurface.tsx` + `?? src/editor/commentReveal.{ts,test.ts}` (mtime 2026-11-29T19:02Z, ~40 h), and the loop has logged "WORK IN PROGRESS ... idling" every cycle since 09:20.
- Overrides queued: none ([]).
- Human must decide, unchanged for ~10 reports: land or discard that commentReveal WIP so fix cycles resume; give someone ownership of the qa-518 zoom-centring defect; raise the explore deadline (EXPLORE still exits 124 with 0 items).

## 2026-12-01T11:12:03Z
- Merges read: 3b3f599/730a8b4 (qa-518), d5a3630/185da9a (qa-514), bf3a936/a99ddde (qa-509).
- qa-518: real fix (activeCommentId+commentReveal wired in src/App.tsx, paint/scroll effect in src/editor/EditorSurface.tsx, .comment-highlight-active CSS). No test added, no assertion removed, no gate copy touched. Merge tree == branch tip (git diff 730a8b4 3b3f599 empty).
- qa-514: real fix (completeLinkAddress in src/lib/latex.ts wired into dialog validation + Insert path); only adds cases to src/lib/latex.test.ts, none removed.
- PROBLEM qa-509: bf3a936 merges a99ddde, which adds only src/components/MathDialog.test.tsx - zero product change. src/components/MathDialog.tsx last changed in 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable"; the new test passes against that old fix. Stale item bought a cycle again; supersede before dispatch.
- Gate: qa/report.json ok=true, 39 steps, failures=[], consoleErrors=[] (startedAt 11:09:25Z). Intact. Note the medium observation "source view toggle did not reveal an editable LaTeX surface" still coexists with the passing step "source view shows the LaTeX textarea"; not overridden.
- Queue: 95 open; 3 near-duplicates queued superseded - qa-1089 -> qa-1066 (Update-caret), qa-1088 -> qa-601 (mathBlock NodeSelection), qa-1090 -> qa-692 (labelled environment read as blank line). No open title appears in `git log --oneline -50`; no open item has attempts >= 2; earlier qa-562 copies (qa-594..qa-611) are already superseded.
- Residual, not overridden: qa-1094 (bare `localhost:3000` link still rejected) is a gap the qa-514 fix left open, and qa-586 (MathDialog rejects \(...\)/$$...$$) is real - src/components/MathDialog.tsx passes delimiters straight to latexHasError.
- Branches: 3 newest qa/* tips are merged; only unmerged ref is qa/damaged-by-rust-tests, no wip commit.
- Human must decide (unblocks the loop): uncommitted work outside qa/ - M src/editor/EditorSurface.tsx, ?? src/editor/commentReveal.ts, ?? src/editor/commentReveal.test.ts, on the already-merged qa-518 fix. `npx vitest run src/editor/commentReveal.test.ts` passes 4/4; qa/LOG.md 11:08-11:10 shows the loop idling on it.

## 2026-12-01T11:38:57Z
- Merges read (diff vs first parent): 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document", d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target", bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka". None deletes or weakens a test; no gate copy changed (no link/math string from qa/smoke.mjs touched).
- PROBLEM bf3a936 (unchanged, 3rd report): a99ddde adds only src/components/MathDialog.test.tsx, zero product change, because 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable" already fixed it. I ran the new file: 2/2 pass against old code. qa-509 is already done; qa/explore.py dedup is still exact-title, so this will recur.
- Residual of d5a3630, not a duplicate: src/lib/latex.ts completeLinkAddress returns opaque schemes unchanged, so qa-761 (bare "mailto:"/"tel:" exports an empty target) and qa-1094 (bare "localhost:port" rejected while "host.com:port" is completed) both still reproduce on the merged code. Fixer should take the two together with qa-514's helper, not as separate cycles.
- Queue: 94 open, 0 exact-duplicate open titles, 0 open titles inside `git log --oneline -50`, 0 open items with attempts>=2 (no attempts field on any item). qa-604 ("Inserting a table with the caret inside a heading splits the heading") is NOT a duplicate of done qa-218: c0b5c92 "qa-218: Inserting a table of contents or a page break with the caret inside a heading splits the heading into two headings" guarded only insertPageFurniture, and src/App.tsx:423 insertBlockContent still has no heading guard. qa-1095 vs qa-710 and qa-1087 vs qa-896 are distinct symptoms.
- Gate: qa/report.json ok=true, 39 steps, failures=[], consoleErrors=[] (11:35:39Z). No step vanished.
- Branches: 3 newest qa/* heads (730a8b4, 185da9a, a99ddde) are all merged into main; no wip commit.
- Overrides queued: none ([]). Nothing found that is provably duplicate or already fixed.
- Human must decide (blocks the loop, now ~41 h): uncommitted M src/editor/EditorSurface.tsx + ?? src/editor/commentReveal.{ts,test.ts} (mtime 2026-11-29T19:02Z) keep every cycle logging "WORK IN PROGRESS ... idling"; `npx vitest run src/editor/commentReveal.test.ts` is 4/4 green, and it replaces the merged qa-518 centring arithmetic with scrollIntoView, so landing it also fixes the zoom bug noted at 10:47.
- Also unresolved: EXPLORE has now exited 124 with 0 items 33 times (last three 10:37, 11:07, 11:34) — raise its deadline or drop the pass.

## 2026-12-01T11:53:29Z
- Merges read (git diff vs first parent, -- src/ qa/smoke.mjs src/lib/latex.test.ts): 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document", d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target", bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka". qa-518 and qa-514 are real fixes (activeCommentId/commentReveal paint+scroll; completeLinkAddress helper wired into validation and Insert); neither touches qa/smoke.mjs and neither drops an assertion.
- PROBLEM bf3a936 (4th report): qa-509's branch adds only src/components/MathDialog.test.tsx, zero product change. src/components/MathDialog.tsx last changed in 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable", so the item was already fixed before dispatch and the new test passes against old code.
- Queue: 97 open, 0 open titles in `git log --oneline -50`, 0 open items with attempts>=2. Three paraphrase duplicates from the 11:50 long-document explore are now queued superseded: qa-1098 -> qa-725 (H4+ paste flattening), qa-1099 -> qa-1072 (Heading 2 option makes an H3), qa-1097 -> qa-649 (50 headings -> 109 pages, identical repro).
- Not overridden, for the fixer: qa-1071 (H1+H2 page-sized gap) is probably the same page-snapping root cause as qa-649 but has a different repro, so it was kept; qa-1094 (bare `localhost:3000`) and qa-761 (bare `mailto:`/`tel:`) both still reproduce on the merged completeLinkAddress and should be fixed together with it.
- Gate: qa/report.json ok=true, 39 steps, failures=[], consoleErrors=[] (startedAt 11:51:06Z). No step vanished.
- Branches: 3 newest qa/* tips (730a8b4, 185da9a, a99ddde) are merged into main, no wip commit. Only unmerged ref is qa/damaged-by-rust-tests, whose head f26a37c is "base" - a stale fixture, not a blocked fix.
- Human must decide (unchanged, ~44 h): uncommitted M src/editor/EditorSurface.tsx plus ?? src/editor/commentReveal.{ts,test.ts} keep every cycle logging "WORK IN PROGRESS ... idling"; EXPLORE also still exits 124 with 0 items (11:07, 11:34), so raise its deadline or drop the pass.

## 2026-12-01T12:22:34Z
- Checked: diffs vs first parent of 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document", d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target", bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka"; qa/report.json; qa/backlog.json (1099 items, 94 open); 3 newest qa/* branches; working tree.
- qa-518 (730a8b4) and qa-514 (185da9a) are real fixes and match their titles; neither weakens a test nor touches qa/smoke.mjs or gate copy.
- PROBLEM bf3a936 (5th report): a99ddde adds only src/components/MathDialog.test.tsx - zero product change, because 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable" already fixed it. I ran the file: 2/2 pass against the old code.
- Gate: ok=true, 39/39 steps, failures=[], consoleErrors=[]. No check vanished.
- Queue: 0 exact-duplicate open titles; token-similarity scan's only 0.5 pair is qa-666 vs qa-751 (start-of-document vs two-column break), genuinely different causes. 0 open titles in `git log --oneline -50`. No `attempts` field exists on any item, so attempts>=2 cannot be evaluated.
- Residuals kept, not overridden: qa-665 is the same defect as qa-577 but on an untouched branch of bb261e4's `(!bibliography || index < firstTrailingBreak)` filler condition; qa-1094 and qa-761 still reproduce on qa-514's completeLinkAddress - fix with that helper.
- Branches: 3 newest qa/* tips are ancestors of main; only unmerged ref is qa/damaged-by-rust-tests; no wip commit.
- Overrides: none ([]).
- Human must decide (unchanged, ~46 h): uncommitted M src/editor/EditorSurface.tsx + ?? src/editor/commentReveal.{ts,test.ts} (mtime 2026-11-29T19:02Z) block every fix cycle; EXPLORE still exits 124 with 0 items (11:34, 12:17); triage dedup is exact-title only, so already-fixed items like qa-509 keep buying cycles.

## 2026-12-01T12:52:00Z

- Merges: qa-514 (d5a3630/185da9a) genuine — completeLinkAddress + test in latex.test.ts, no assertion removed. qa-508 (3c6d32a/daa4cac) genuine. qa-518 (3b3f599/730a8b4) genuine in intent, but the reveal scroll adds a screen-pixel rect delta to `scrollTop` without dividing by zoom; the sheet is `transform: scale(var(--editor-zoom))` (styles.css:1168) and sibling helpers divide rects by zoom (src/editor/EditorSurface.tsx:320). At zoom!=100% the comment scrolls past centre.
- qa-509 (bf3a936/a99ddde) changes no source at all: only adds src/components/MathDialog.test.tsx. The bug was already fixed by 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable"; both items are done, test passes (500 tests). Subject line claims a fix the commit does not make.
- Gate: qa/report.json ok=true, 39/39 steps ok, 0 failures — unchanged.
- Queue: 95 open, 0 exact duplicate titles, no item has an `attempts` field (>=2 unverifiable), no open id in `git log --oneline -50`. One real duplicate missed by exact-title matching: qa-1100 == qa-1030 (same colour-menu focus/10-Tab repro; qa-1080 already superseded into qa-1030).
- Branches: 4 newest qa/* are merged into main, tips are real fix commits, no wip commit left on a branch.
- Tree still dirty with the qa-518 fixer's own follow-up: M src/editor/EditorSurface.tsx, ?? src/editor/commentReveal.{ts,test.ts} (mtime 19:02Z, 17 h). It replaces the merged scroll math with scrollIntoView and adds a test. Every cycle since logs "WORK IN PROGRESS outside qa/ (3 file(s)) — idling".
- Overrides: qa-1100 -> superseded (qa-1030); qa-518 -> open (zoom bug above — analysis, not browser-reproduced).
- Human: decide commit-or-discard the 3 unstaged src/ files; they block the loop and are the better version of the merged fix.

## 2026-12-01T12:57:21Z
- Checked: qa/report.json (ok=true, 39/39 steps, 0 failures, startedAt 12:54:08Z); qa/backlog.json (1108 items, 103 open); newest 3 merges via `git diff <sha>^1 <sha> -- src/ qa/smoke.mjs`; 3 newest qa/* branches; `git status`.
- Merges: qa-514 (d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target") is a genuine completeLinkAddress change plus new tests, no assertion removed. qa-518 (3b3f599) is a genuine paint/scroll change; its unscaled-rect-delta zoom bug was already requeued open at 12:51 and is still unfixed.
- PROBLEM bf3a936 (6th report): qa-509's branch a99ddde adds only src/components/MathDialog.test.tsx, no product change; the defect was fixed earlier by 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable", and the new test passes against unchanged source.
- Queue: 0 open items with attempts>=2 (no item has an attempts value); the only open id in `git log --oneline -50` is qa-518, deliberately open per the 12:51 zoom note.
- Overrides queued (7): qa-1102 -> qa-656, qa-1104 -> qa-659, and qa-1103/1105/1106/1107/1108 -> qa-562 (1105-1108 are exact duplicates of 1103, same tester finding).
- Branches: 3 newest qa/* tips (730a8b4, 185da9a, a99ddde) are ancestors of main; no wip commit left on a branch.
- Human: the tester-finding import emitted qa-1103, 1105, 1106, 1107, 1108 from one finding (four `IMPORTED 1 tester findings` lines 12:51-12:54); importer dedup is broken. Unchanged: 3 uncommitted src/ files (M EditorSurface.tsx, ?? commentReveal.{ts,test.ts}) keep the loop idling; EXPLORE still exits 124 with 0 items.

## 2026-12-01T13:07:30Z
- Checked: 3 newest merges (`git show --stat` + `git show <sha> -- src/ qa/smoke.mjs src/lib/latex.test.ts`), qa/report.json, qa/backlog.json, tips of the 3 newest qa/* branches, `git status`.
- Gate: ok=true, 39/39 steps ok, 0 failures, startedAt 13:04:50Z — no check lost.
- qa-518 (3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document") genuinely paints the active range and scrolls it; its unscaled rect delta into `scrollTop` (src/editor/EditorSurface.tsx:1110) still ignores zoom while the sibling at line 320 divides by zoom — already requeued open at 12:51, unchanged.
- qa-514 (d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target"): genuine `completeLinkAddress` plus 9 new assertions, none removed. Edge it leaves open: bare `mailto:` returns unchanged, so qa-761 stays valid.
- PROBLEM (5th report) bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka": a99ddde adds only src/components/MathDialog.test.tsx. Source is untouched; the defect was fixed by 0176362 qa-456. I re-ran the file: 2/2 pass against unchanged source, so it is a regression test for a duplicate, not the named fix.
- Queue: 101 open; the importer emitted five copies of the same finding again — qa-1109/1110/1111/1112/1113 all carry the qa-562 title verbatim.
- Overrides (5): qa-1109..qa-1113 -> superseded, duplicate of qa-562 (oldest kept). No open item has attempts>=2 (no `attempts` field at all); no open title matches a subject in `git log --oneline -50` other than qa-518.
- Branches: 730a8b4, 185da9a, a99ddde are all ancestors of main; no unmerged wip branch.
- Human: importer dedup is still broken (13:03-13:05 logged IMPORTED 4x yet five new ids 1109-1113 appeared); the 3 unstaged files (M src/editor/EditorSurface.tsx, ?? commentReveal.ts, ?? commentReveal.test.ts) still block the loop — commit or discard.

## 2026-12-01T13:35:10Z
- Checked: 3 newest merges via `git diff <sha>^1 <sha> -- src/ qa/smoke.mjs src/lib/latex.test.ts`, qa/report.json, qa/backlog.json (1118 items, 101 open), tips of 3 newest qa/* branches, `git status`.
- Gate: ok=true, 39/39 steps ok, 0 failures, startedAt 13:31:09Z — no check lost.
- qa-518 (3b3f599 "merge qa-518: Clicking a comment thread...") really paints and scrolls the range, but the merged scroll adds an unscaled screen-pixel delta to `scrollTop` (HEAD:src/editor/EditorSurface.tsx:1110) while the sibling at :320 divides by zoom — off-centre at zoom != 100%. Left it open (attempts=1, not superseded) rather than marking a defective fix done.
- qa-514 (d5a3630 "merge qa-514: Add link accepts an address with no host...") is a genuine `completeLinkAddress` + 9 new assertions, nothing removed, no smoke.mjs copy change. OK.
- PROBLEM (6th report) bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error}...": a99ddde adds only src/components/MathDialog.test.tsx, source untouched; defect was fixed by 0176362 qa-456. Re-ran the file: 2/2 pass against unchanged code — a regression test for a duplicate, not the named fix.
- Queue: importer again emitted five copies of the qa-562 finding (qa-1114..1118, LOG 13:30-13:31), all exact duplicates of the open qa-562.
- Overrides (5): qa-1114..qa-1118 -> superseded, duplicate of qa-562 (oldest kept). No open item has attempts>=2; no other open title matches `git log --oneline -50`.
- Branches: 730a8b4, 185da9a, a99ddde are all ancestors of main; no wip commit left on a branch.
- Human: importer dedup still broken — 21 duplicate ids (1103, 1105-1118) for one qa-562 finding; and the 3 unstaged files (M src/editor/EditorSurface.tsx, ?? commentReveal.{ts,test.ts}, 17 h old, better scrollIntoView fix) keep the loop idling — commit or discard. EXPLORE exits 124 with 0 items.

## 2026-12-01T14:00:40Z
- Checked: 3 newest merges (`git diff <sha>^1 <sha> -- src/ qa/smoke.mjs src/lib/latex.test.ts`), qa/report.json, live qa/backlog.json (1128 items, 106 open), tips of the 3 newest qa/* branches, `git status`.
- Gate: ok=true, 39/39 steps ok, 0 failures, startedAt 13:57:24Z — no check lost.
- No merge newer than 13:35; the three judged are unchanged: 3b3f599 "merge qa-518: ..." (real paint+scroll, but unscaled rect into `scrollTop` at src/editor/EditorSurface.tsx:1110 vs zoom-divided sibling :320), d5a3630 "merge qa-514: ..." (genuine `completeLinkAddress` + tests), bf3a936 "merge qa-509: ..." (test-only; source untouched, fixed earlier by 0176362 "qa-456: ...").
- Queue: importer emitted five more copies of the qa-562 finding as qa-1124..1128 (all pairwise title-identical, repro and files match qa-562). qa-562 stays the oldest open copy.
- Overrides (5): qa-1124..qa-1128 -> superseded, duplicate of qa-562.
- No open item has attempts>=2 (no `attempts` field); no open title other than qa-518 matches a subject in `git log --oneline -50`, and qa-518 is open for a real reason (LOG 12:51: zoom bug), so not superseded.
- Branches: qa-518 (730a8b4), qa-514 (185da9a), qa-509 (a99ddde) are all ancestors of main; no unmerged wip commit.
- Human (unchanged): importer dedup still broken — 26 duplicate ids now filed for the one qa-562 finding (1103, 1105-1118, 1124-1128). The 3 unstaged files (M src/editor/EditorSurface.tsx, ?? commentReveal.{ts,test.ts}) still block the loop, which idled all 13:08-13:57; commit or discard. EXPLORE still exits 124 with 0 items.

## 2026-12-01T14:23:40Z
- Checked: 3 newest merges (`git show --stat`, `git show <change-sha> -- src/ qa/smoke.mjs src/lib/latex.test.ts`), qa/report.json, qa/backlog.json (1139 items, 112 open), tips of the 3 newest qa/* branches, `git status`, fuzzy dup scan of open titles vs each other and `git log --oneline -60`.
- Gate: ok=true, 39/39 steps ok, 0 failures, startedAt 14:21:27Z — no check lost.
- qa-518 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document": real paint+reveal change, no test touched. Merged scroll (src/editor/EditorSurface.tsx, `scroller.scrollTop += box.top - viewport.top`) uses screen px while the sibling at :320 divides by zoom, so it drifts when zoom != 100%; item stays open (LOG 12:51) — not superseded.
- qa-514 d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target": genuine `completeLinkAddress` + 9 new assertions, nothing removed.
- PROBLEM (still) bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka": a99ddde adds only src/components/MathDialog.test.tsx. I re-ran it: 2/2 pass on untouched source, so it is regression cover for a defect already fixed by 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable" — the merge message claims a fix it does not contain.
- Dups: qa-1129/1132/1133/1134/1139 are title-identical to open qa-562; qa-1137 ≈ qa-692 (0.94); qa-1138 ≈ qa-1091 (0.94).
- Overrides (7): the five qa-562 copies and qa-1137, qa-1138 -> superseded, oldest of each family kept.
- No open item carries attempts>=2 (no `attempts` field at all). qa-518 is the only open title matching `git log --oneline -50` and is open deliberately.
- Branches: 730a8b4, 185da9a, a99ddde are all ancestors of main; no unmerged wip branch.
- Human: the 17 h-old unstaged trio (M src/editor/EditorSurface.tsx, ?? src/editor/commentReveal.ts, ?? src/editor/commentReveal.test.ts) is exactly the zoom-correct reveal helper qa-518 needs; the loop ids while it sits (LOG "WORK IN PROGRESS outside qa/") — someone must commit/merge or discard it. Importer dedup still files the same finding 5x per pass (7th report).

## 2026-12-01T14:45:23Z
- Checked: 3 newest merges (`git show --stat`, `git show <sha> -- src/ qa/smoke.mjs src/lib/latex.test.ts`), qa/report.json, qa/backlog.json (1150 items, 116 open), tips of the 3 newest qa/* branches, `git status`, open-title dup scan (pairwise + vs `git log --oneline -50`).
- Gate: ok=true, 39/39 steps ok, 0 failures. No check lost.
- qa-518 3b3f599 "merge qa-518: ... does not reveal or mark the commented text in the document": real paint+reveal change, but the shipped scroll math is still wrong at zoom != 100% (`scroller.scrollTop += box.top - viewport.top`, screen px) while the sibling at src/editor/EditorSurface.tsx:320 divides by zoom and the sheet is `transform: scale(var(--editor-zoom))` (styles.css:1152). Item correctly stays open.
- qa-514 d5a3630 "merge qa-514: Add link accepts an address with no host...": genuine `completeLinkAddress` + 9 new assertions, no test weakened. The `href: "https://"` placeholder behind qa-1149 predates it (1f0d77d "qa-237: Undo after adding a hyperlink leaves a placeholder https:// link"), so not a regression from this merge.
- bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error}...": still test-only (a99ddde adds MathDialog.test.tsx), behaviour already fixed by 0176362 "qa-456: ..."; passes on untouched source. Benign, already done — 2nd pass on this note.
- New this pass: qa-1140/1141/1142/1143/1144 are title-identical duplicates of open qa-562 — importer dedupe still not applied (8th report of the same defect).
- Overrides (5): qa-1140..qa-1144 -> superseded, qa-562 kept as oldest.
- No open item has attempts>=2; qa-1145..1150 (new links-cites explore) are distinct. The 3 newest branches are merged into main and no tip is a wip commit.
- Human: unchanged and now ~2h stalled — the loop idles on the unstaged trio (M src/editor/EditorSurface.tsx, ?? src/editor/commentReveal.ts, ?? src/editor/commentReveal.test.ts), which is the zoom-correct reveal qa-518 needs and is unsaved to any branch. Someone must commit it or discard it; the loop will not touch it.

## 2026-12-01T14:51:20Z
- Checked: stat+src diff of 3 newest merges (3b3f599, d5a3630, bf3a936), qa/report.json, open items in qa/backlog.json (1155 items, 116 open/in_progress), tips of the 3 newest qa/* branches, `git status`.
- Gate: ok=true, 39/39 steps ok, 0 failures, 2 observations. No check lost. Observation "source view toggle did not reveal an editable LaTeX surface" (medium) is tolerated by the gate, not failed.
- 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" / 730a8b4 same subject: real paint+reveal work, no test touched. Shipped scroll math is still zoom-blind (`scrollTop += box.top - viewport.top` in screen px, sheet scaled by --editor-zoom at styles.css:1152); the zoom-safe `commentReveal.ts` version sits uncommitted. qa-518 correctly stays open.
- d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target" / 185da9a: `completeLinkAddress` + 9 assertions added, no test weakened, no copy-string edit.
- bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error}...": test-only again (a99ddde adds MathDialog.test.tsx; source untouched since 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable"). Benign, 3rd pass on this note.
- Queue: qa-1151..1155 repeat qa-562 verbatim (5 more after qa-1140..1144, 9th report of the same defect) — importer dedupe still not applied. Near-dupes found by title+hint comparison: qa-1145/qa-704, qa-1147/qa-705, qa-1148/qa-1093, qa-1149/qa-759, qa-1150/qa-551, qa-1130/qa-606, qa-1131/qa-687, qa-1136/qa-1066.
- Overrides (13): qa-1151..qa-1155 -> superseded (dup of qa-562); qa-1145, qa-1147, qa-1148, qa-1149, qa-1150, qa-1130, qa-1131, qa-1136 -> superseded (older duplicate kept). Left qa-1135 (cancel-path repro) and qa-1146 (figure label) as distinct.
- No open item has attempts>=2 (max is qa-518 at 1). The 3 newest branches are merged into main; no tip is a wip commit.
- Human: 3rd pass, still stalled — M src/editor/EditorSurface.tsx, ?? src/editor/commentReveal.ts, ?? src/editor/commentReveal.test.ts hold the zoom-correct reveal qa-518 needs and are on no branch; commit them or discard them.

## 2026-12-01T15:16:05Z
- Checked: `git show --stat` + `-- src/` for the 3 newest merges (3b3f599, d5a3630, bf3a936), qa/report.json, qa/backlog.json (1165 items, 113 open), tips of the 3 newest qa/* branches, `git status`, open-title dup scan (pairwise + vs `git log --oneline -50`).
- Gate: ok=true, 39/39 steps, 0 failures, no check lost. But observation "source view toggle did not reveal an editable LaTeX surface" (medium) coexists with passing step "source view shows the LaTeX textarea" — the observation looks flaky/wrong; needs a harness-side look, not an app item.
- 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document": real paint+reveal, no test added, and the shipped scroll math stays zoom-blind (`scrollTop += box.top - viewport.top` in screen px) while the sheet is `scale(var(--editor-zoom))` (styles.css:1152) and caretDocumentBox divides by zoom (src/editor/EditorSurface.tsx:320). qa-518 correctly open; 4th pass on this note.
- d5a3630 "merge qa-514: Add link accepts an address with no host...": genuine `completeLinkAddress` + 9 assertions, nothing weakened.
- bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error}...": test-only (a99ddde adds MathDialog.test.tsx); behaviour already fixed by 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected...". Ran it: 2/2 pass. Benign, but the merge fixes nothing.
- Importer dedupe still absent: qa-1156, qa-1162..qa-1165 repeat qa-562 (identical repro, 0.98 title); qa-1157 repeats qa-1095 (same AAA keep BBB repro, same files); qa-1160 repeats qa-1096 (same italic-run repro, same files). 10th+ report of the qa-562 flood.
- Overrides (7): qa-1156, qa-1162..qa-1165 -> superseded, keep qa-562; qa-1157 -> superseded, keep qa-1095; qa-1160 -> superseded, keep qa-1096.
- No open item has attempts>=2. 3 newest qa/* branches are merged into main, no wip tip; only stale unmerged branch is qa/damaged-by-rust-tests (f26a37c "base") — ignore.
- Human: unchanged — M src/editor/EditorSurface.tsx + ?? src/editor/commentReveal.ts + ?? commentReveal.test.ts hold the zoom-correct reveal qa-518 needs and are on no branch. Commit or discard; the loop will not touch them.

## 2026-12-01T15:28:10Z
- Checked: first-parent diffs of 3 newest merges (3b3f599, d5a3630, bf3a936) over src/ + tests; qa/report.json; qa/backlog.json (1175 items, 116 open); tips of 3 newest qa/* branches; `git status`.
- Gate: ok=true, 39/39 steps, 0 failures. Two observations ("Tab indent" no effect, "source view toggle did not reveal an editable LaTeX surface") still contradict the passing step "source view shows the LaTeX textarea" — harness-side, 3rd cycle, no check lost.
- 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document": paint+scroll is real, but shipped reveal adds screen px to scrollTop while the sheet is `scale(var(--editor-zoom))` (src/styles.css:1152), so reveal drifts at any zoom != 1. qa-518 correctly stays open; the zoom-safe `src/editor/commentReveal.ts` (scrollIntoView) is still uncommitted.
- d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target": genuine `completeLinkAddress` + 9 assertions, nothing weakened, no copy edited to satisfy the gate.
- bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka": test-only again (a99ddde adds MathDialog.test.tsx). Behaviour was already fixed by 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable". Test run: 2/2 pass. Benign but fixes nothing.
- Queue: qa-1166, qa-1167, qa-1173, qa-1174, qa-1175 repeat qa-562 verbatim (4th batch of the same defect; importer dedupe still missing).
- Overrides (5): qa-1166/1167/1173/1174/1175 -> superseded, qa-562 kept as oldest.
- No open item has attempts>=2. 3 newest qa/* branches are merged, no wip tips.
- Human: unchanged — M src/editor/EditorSurface.tsx + ?? src/editor/commentReveal.ts + ?? commentReveal.test.ts hold the zoom-correct qa-518 reveal and are on no branch. Commit or discard; the loop will not touch them. Also worth deciding whether the explorer should dedupe against the backlog before filing.

## 2026-12-01T15:47:56Z
- Checked: first-parent diffs over src/ + tests for the 3 newest merges (3b3f599, d5a3630, bf3a936); qa/report.json; qa/backlog.json (118 open); tips of the 3 newest qa/* branches; `git status`.
- Gate: ok=true, 39/39 steps, 0 failures, nothing lost. The medium observation "source view toggle did not reveal an editable LaTeX surface" still contradicts the passing step "source view shows the LaTeX textarea" — 4th cycle of this mismatch; harness-side, not an app item.
- 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document": paint+reveal is real, but the reveal adds screen-pixel deltas to scrollTop while the sheet is zoom-scaled (sibling caret code divides by zoom, src/editor/EditorSurface.tsx:320). qa-518 correctly stays open; still no test for the helper.
- d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target": genuine completeLinkAddress + assertions, nothing weakened.
- bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka": test-only (a99ddde adds MathDialog.test.tsx); behaviour was already fixed by 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable". Benign, but the merge fixes nothing.
- Queue: 5 verbatim copies of qa-562 (qa-1176/1177/1178/1181/1182) plus re-files qa-1168 (qa-718), 1169 (qa-720), 1170 (qa-719), 1171 (qa-721), 1172 (qa-1075), 1158 (qa-623), 1159 (qa-1077), 1179 (qa-649), 1180 (qa-725), 1101 (qa-1030). Importer still does not dedupe; the explorer keeps re-filing items the backlog already holds.
- Overrides (15): those ten re-files and five qa-562 copies -> superseded, canonical (oldest, still open) item kept in each case.
- No open item has attempts>=2 (max 1). 3 newest qa/* branches are merged, no wip tips; only stale unmerged branch is qa/damaged-by-rust-tests (f26a37c "base").
- Human: unchanged for the 4th pass — M src/editor/EditorSurface.tsx, ?? src/editor/commentReveal.ts, ?? src/editor/commentReveal.test.ts hold the zoom-correct qa-518 reveal and exist on no branch (the loop idles while they are dirty). Commit or discard.

## 2026-12-01T16:14:33Z
- Checked: first-parent diffs over src/ + tests for 3b3f599, d5a3630, bf3a936; qa/report.json; qa/backlog.json; tips of the 3 newest qa/* branches; `git status`.
- Gate: ok=true, 39/39 steps, 0 failures — nothing lost. The medium observation "source view toggle did not reveal an editable LaTeX surface" is still unfiled and still contradicts the passing source-view step (harness-side, 5th cycle).
- 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document": reveal still adds screen-pixel rect deltas to scrollTop (src/editor/EditorSurface.tsx:1110) while the sheet is a transform scale (src/styles.css:1168); the sibling caret code divides by zoom (EditorSurface.tsx:320), so off-centre at zoom!=100%. qa-518 correctly stays open.
- d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target": real completeLinkAddress plus new assertions, nothing weakened.
- bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka": test-only (a99ddde adds MathDialog.test.tsx); behaviour was already fixed by 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable". Benign, but the merge fixes nothing.
- Queue: six verbatim copies of the qa-562 persistence defect are open (qa-1183..qa-1188); the importer still does not dedupe before filing.
- Overrides (6): qa-1183..qa-1188 -> superseded, canonical qa-562 (oldest, still open).
- No open item has attempts>=2 (max 1); the 3 newest qa/* branches are merged with no wip tips; only qa/damaged-by-rust-tests is unmerged (f26a37c "base").
- Human: unchanged for the 5th pass — M src/editor/EditorSurface.tsx, ?? src/editor/commentReveal.ts, ?? src/editor/commentReveal.test.ts hold the zoom-correct qa-518 reveal and exist on no branch; commit or discard, the loop will not touch them.

## 2026-12-01T16:41:19Z
- Checked: first-parent diffs over src/ + tests for the 3 newest merges (3b3f599, d5a3630, bf3a936); qa/report.json; qa/backlog.json (111 open); tips of the 3 newest qa/* branches; `git status`; open-title dup scan (exact + normalized) and vs `git log --oneline -50`.
- Headline: no merge since 3b3f599 (2026-11-29 19:00) — ~46h. LOG.md shows every cycle ending "WORK IN PROGRESS outside qa/ (3 file(s)) … idling". The whole loop is stalled on the same 3 dirty files; the verdicts below are unchanged for the 6th pass.
- Gate: ok=true, 39/39 steps, 0 failures, nothing lost. The medium observation "source view toggle did not reveal an editable LaTeX surface" still contradicts the passing "source view shows the LaTeX textarea" step (harness-side, unfiled, 6th cycle).
- 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document": reveal is zoom-blind — `scrollTop += box.top - viewport.top` in screen px (src/editor/EditorSurface.tsx:1110) while the sheet is `scale(var(--editor-zoom))` (src/styles.css:1168) and the sibling caret code divides by zoom (EditorSurface.tsx:320). qa-518 correctly stays open; uncommitted src/editor/commentReveal.ts already replaces it with scrollIntoView.
- d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target": genuine completeLinkAddress + 9 assertions, nothing weakened.
- bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka": test-only (a99ddde adds MathDialog.test.tsx); latexHasError has used throwOnError, not an HTML string search, since 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable". Merge fixes nothing.
- Queue: 111 open; exact dups only qa-1189..qa-1193 (same InvalidDraftPersist repro, 0.98 title match to qa-562). No open item has attempts>=2 (max 1, qa-518).
- Overrides (5): qa-1189..qa-1193 -> superseded, canonical qa-562 (oldest, open). Kept qa-518 open despite appearing in `git log -50`: its merge is defective, not done.
- Branch tips: 730a8b4, 185da9a, a99ddde all merged into HEAD; no wip tips among them. Only qa/damaged-by-rust-tests unmerged (f26a37c "base").
- Human, 6th pass, blocking everything: commit or discard M src/editor/EditorSurface.tsx, ?? src/editor/commentReveal.ts, ?? src/editor/commentReveal.test.ts. Second decision, unresolved 6 cycles: make the importer/explorer dedupe against open backlog titles — this supervisor has spent six runs superseding the same qa-562 flood.

## 2026-12-01T16:47:28Z
- Checked: first-parent diffs over src/ + tests for 3b3f599, d5a3630, bf3a936; qa/report.json; qa/backlog.json; tips of the 3 newest qa/* branches; `git status`.
- No new merge since 3b3f599 2026-11-29 19:00, so the three verdicts are re-verified, not new: d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target" is a real completeLinkAddress plus 9 new assertions (nothing weakened); bf3a936 "merge qa-509: ..." is test-only (a99ddde adds MathDialog.test.tsx) because 0176362 "qa-456: ..." already fixed the behaviour.
- 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" still adds screen-pixel rect deltas to scrollTop (EditorSurface.tsx:1110) while the sheet is zoom-scaled and the sibling caret code divides by zoom (EditorSurface.tsx:320); qa-518 correctly stays open, not superseded.
- Gate: ok=true, 39/39 steps, 0 failures — nothing dropped. The medium observation "source view toggle did not reveal an editable LaTeX surface" still coexists with the passing source-view step; harness-side, reject it if filed as an app bug.
- Queue (112 open): new exact-title-free duplicates found in the 16:42 import — qa-1198 == qa-657, qa-1202 == qa-1077, qa-1201 == qa-562 (0.73-0.75 hint/title overlap with matching probe steps). Overrides (3): those three -> superseded, keeping the oldest open item of each family.
- No open item has attempts>=2 (max 1), but 111 open items carry no attempts field at all, so the "will fail again as-is" rule cannot fire beyond qa-518.
- Branch tips 730a8b4 / 185da9a / a99ddde are all merged; no wip commits among the 3 newest qa/* branches.
- Human, 7th pass, still blocking the whole loop: commit or discard M src/editor/EditorSurface.tsx, ?? src/editor/commentReveal.ts, ?? src/editor/commentReveal.test.ts (the zoom-correct qa-518 reveal, on no branch). Second, unchanged: make the importer dedupe by probe evidence, not title text — this run again absorbed three copies of known defects.

## 2026-12-01T17:12:11Z

- Merges read: 3b3f599, d5a3630, bf3a936. qa-514 (185da9a) matches its item and only adds tests; qa-518's reveal still adds screen-pixel deltas to scrollTop (EditorSurface.tsx:1110) while the sheet is zoom-scaled (sibling caret code divides by zoom at :320) — qa-518 rightly stays open. bf3a936 (qa-509) is test-only because qa-456/0176362 already fixed it in MathDialog; the explorer refiled a fixed bug and the fixer answered with a regression test. No test weakened, smoke.mjs untouched in all three.
- Gate: ok=true, 39/39 steps, finished 17:09:28Z — nothing dropped.
- Queue (112 open): 0 exact-title duplicates, 0 open with attempts>=2, no open item matching git log -50. But 5 same-repro pairs survive as separate items: queued superseded for qa-1205 (== qa-535), qa-1161 (== qa-712), qa-1204 (== qa-664), qa-1199 (== qa-1019), qa-1197 (== qa-656). All keep the older item. qa-1199 (medium) superseded into qa-1019 (low): severity may be understated there.
- WIP leftovers: 3 newest qa/* branches end in real fix commits, no wip. The real leftover is the working tree: M src/editor/EditorSurface.tsx plus untracked src/editor/commentReveal.ts/.test.ts, dated 2026-11-29 19:03, on no branch.
- Human, 8th pass, unchanged and now costly: the loop has logged "WORK IN PROGRESS outside qa/ (3 file(s))" 417 times (18 on 11-29, 149 on 11-30, 250 today) and no fix cycle has run since qa-518 DONE 2026-11-29T18:00:48Z. Decide: commit or discard that commentReveal refactor; until then the backlog only grows through explore runs.

## 2026-12-01T17:39:40Z

- Checked: first-parent diffs over src/ + tests for 3b3f599, d5a3630, bf3a936; qa/report.json; qa/backlog.json (107 open); tips of the 3 newest qa/* branches; `git branch --no-merged main`; every open id vs `git log --no-merges -400`; open-item duplicate scan by title and by probe scenario.
- 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" is still zoom-blind: `scrollTop += box.top - viewport.top` (EditorSurface.tsx:1110) mixes screen px into unscaled scrollTop while the sheet is `transform: scale(var(--editor-zoom))` (styles.css:1168) and the sibling caret code divides by zoom (:319). qa-518 correctly stays open; the uncommitted src/editor/commentReveal.ts is the correct rewrite (scrollIntoView).
- d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target" is genuine: real completeLinkAddress + 9 assertions, no test weakened, smoke.mjs untouched.
- bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} ..." fixes nothing: a99ddde adds only MathDialog.test.tsx, because 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable" already fixed the dialog. I ran it: 2/2 pass. Harmless regression coverage, but it is an explorer refiling a done item and a fixer merging a no-op as a "fix".
- Gate: ok=true, 39/39 steps, 0 failures, finishedAt 17:36:07Z — count unchanged. The medium observation "source view toggle did not reveal an editable LaTeX surface" still coexists with the passing source-view step; harness-side, do not file it as an app bug.
- Queue: 0 exact-title duplicates, 0 open with attempts>=2, and qa-518 is the only open item that already has a fix commit on main (legitimately open). Override (1): qa-1203 -> superseded, duplicate of qa-751 (same probe scenario 'pagebreak-two-columns', same defect; qa-751 is older and also covers the TOC variant).
- WIP: all 3 newest branch tips (730a8b4, 185da9a, a99ddde) are merged, no wip commits; the only unmerged branch is qa/damaged-by-rust-tests (f26a37c "base"), which I did not touch.
- Explorer health: two explore runs were killed at the deadline today (persistence 16:11 exit 124 with 1 item, lists 17:34 exit 124 with 0 items; qa/cycles/explore-lists.log shows "deadline hit, agent status working"). The lists area may be under-probed rather than clean.
- Human, 9th pass, unchanged and still blocking every fix cycle: commit or discard M src/editor/EditorSurface.tsx, ?? src/editor/commentReveal.ts, ?? src/editor/commentReveal.test.ts (built 2026-11-29 19:03, on no branch). Second: decide whether test-only merges like bf3a936 should count as fixes, or the loop should stop refiling done items.

## 2026-12-01T18:05:17Z

- Merges: 3b3f599 (qa-518), d5a3630 (qa-514), bf3a936 (qa-509) diffed; qa/smoke.mjs untouched by all three, no test deletions or weakened assertions.
- 3b3f599 merge qa-518: the reveal adds a screen-pixel rect delta to scrollTop with no /zoom, although the sheet is CSS-scaled (src/styles.css:1168 `transform: scale(var(--editor-zoom))`) and sibling helpers divide by zoom (src/editor/EditorSurface.tsx:320) — off-centre at zoom != 100%. qa-518 is rightly still open; its fix (commentReveal.ts, scrollIntoView) is uncommitted.
- d5a3630 merge qa-514: adds completeLinkAddress in src/lib/latex.ts plus a round of assertions in src/lib/latex.test.ts; matches the item. Clean.
- bf3a936 merge qa-509: adds only src/components/MathDialog.test.tsx. The behaviour was already fixed in 0176362 qa-456 ("Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable"), so this was a test-only re-file, no app change.
- Gate: qa/report.json ok=true, 39 steps, 0 failures (18:02 run) — step count did not drop; the medium "source view toggle" observation still coexists with the passing source-view step (harness noise, not an app bug).
- Queue: no exact-title duplicates among open items, no open item with attempts >= 2.
- Overrides (3), older item kept, newer re-file superseded: qa-1200 -> qa-659 (identical reload-focus repro from the persistence probe); qa-1206 -> qa-673 (Ctrl+A on quoted list + pressed list button); qa-1207 -> qa-1121 (custom-start nested numbering loses a number on Shift+Tab).
- WIP: unchanged — M src/editor/EditorSurface.tsx, ?? src/editor/commentReveal.ts, ?? src/editor/commentReveal.test.ts sit on no branch; the loop has idled since 16:48. Human must commit or discard them.
- Human: the explorer keeps re-filing open or already-fixed defects (qa-1200/1206/1207 today; 560 of 1207 backlog items are already superseded) — it needs a dedupe step before filing.

## 2026-12-01T18:31:56Z
- Merges read vs first parent: 3b3f599, d5a3630, bf3a936. No test/assertion deletions in any of them; no smoke.mjs copy-matching (checked qa/smoke.mjs:171-180).
- 3b3f599 merge qa-518: on-topic (paints [data-comment-id] spans, which extensions.ts:568 emits). Defect: the reveal adds a screen-pixel delta to scroller.scrollTop while the page is transform: scale(var(--editor-zoom)) (styles.css:1168), so it overshoots at any zoom != 100%.
- d5a3630 merge qa-514: real fix + new latex.test.ts case; error copy changed but the gate does not look for it. Fine.
- bf3a936 merge qa-509: adds only src/components/MathDialog.test.tsx — no app change; validation already used latexHasError (0d3037b qa-541). Test passes (2/2); harmless but the message claims a fix it did not make.
- Gate: qa/report.json ok=true, 39 steps, 0 failures — count did not drop.
- Queue: qa-1214/1215/1216/1217 are byte-identical re-files of qa-1211 -> superseded (4 overrides, qa-1211 kept).
- Queue, not overridden: qa-1211 itself restates older qa-606 (same repro), and 1208/1209/1210/1212/1213 restate 683/682/604/605/687. Human/fixer should merge rather than fix twice.
- qa-518 is still open although its fix merged as 3b3f599 — left open on purpose: the zoom-correct version is the uncommitted WIP below.
- WIP unchanged (3rd cycle): M src/editor/EditorSurface.tsx, ?? src/editor/commentReveal.ts, ?? src/editor/commentReveal.test.ts (4/4 pass). The loop has idled since 17:34 because the tree is dirty. Human must commit or discard; nothing on a branch.
- Branches qa-518/514/509 all end in real commits, no wip commits.

## 2026-12-01T19:59:00Z
- Read merges 3b3f599, d5a3630, bf3a936 and 3c6d32a (qa-508). No test/assertion deletions; qa/smoke.mjs unchanged by all four (last touched in adab8c0); no UI copy aligned to a gate string.
- bf3a936 merge qa-509: commit a99ddde touches only src/components/MathDialog.test.tsx. The literal "katex-error" case was already fixed by 0176362 qa-456 (MathDialog.tsx:50 uses latexHasError, not an HTML search); item duplicated a done item and the merge changed no app code.
- 3c6d32a merge qa-508: commit daa4cac changes only the Markdown serializer (exporters.ts:217); the LaTeX `\(\)` import it names was fixed by c2b9478 qa-344 (latex.ts:1980 already pushes mathInline). Duplicate of a done item, not a bad diff.
- 3b3f599 merge qa-518: on-topic (paints [data-comment-id] spans) but ships no test; the zoom overshoot stays open in qa-518 (note 2026-11-29T18:00:46Z) — deliberately not superseded.
- d5a3630 merge qa-514: real fix + new latex.test.ts case; error copy reworded but the gate does not look for it.
- Gate: qa/report.json ok=true, 39/39 steps, 0 failures — no check silently dropped.
- Queue: qa-1218..1222 are exact-title re-files of open qa-1211 (copies 5 and 6; 1214-1217 already superseded) -> 5 overrides, qa-1211 kept.
- Queue: no open item has attempts >= 2. qa-518's title appears in git log -50 but the residual zoom defect justifies keeping it open.
- Branches: the 3 newest (qa-518/qa-514/qa-509) are merged with real commits, no wip tails; the only unmerged branch is qa/damaged-by-rust-tests, last commit "base", not a qa item.
- Human: tree still dirty — M src/editor/EditorSurface.tsx + ?? commentReveal.ts/.test.ts on no branch; loop idled since 18:35. Commit or discard or the fix cycle stalls.
- Human: explorer re-files done defects (qa-508/qa-509 today, 1218-1222 x5) and the fixer merged two already-fixed items as "done". Needs a dedupe-vs-done check.

## 2026-12-01T19:04:31Z
- Merges read: 3b3f599 (qa-518), d5a3630 (qa-514), bf3a936/a99ddde (qa-509).
- 730a8b4 qa-518 (merged as 3b3f599): on-topic, no test. Scroll math uses screen-pixel rect deltas on scrollTop without dividing by zoom; sibling caretDocumentBox (EditorSurface.tsx:310-322) divides by zoom, so at zoom != 100% the mark overshoots. Already open as qa-518, not superseded.
- a99ddde qa-509 adds only src/components/MathDialog.test.tsx; no app change because 0176362 qa-456 fixed the same bug at 12:17 today. Test-only merge of an already-fixed item - not a weakened test, but the explorer/fixer dedupe gap stands.
- 185da9a qa-514: real fix (completeLinkAddress) + new latex.test.ts case, no assertions removed. Note: validation still lets a non-http scheme through when `editor` is null; not exercised by the dialog.
- Gate: qa/report.json ok=true, 39 steps, 0 failures. Its "source view toggle did not reveal an editable LaTeX surface" observation contradicts passing step "source view shows the LaTeX textarea" - one of the two signals is wrong.
- Queue: qa-1224..1228 are 7th-11th exact re-files of open qa-1211 -> superseded (5 overrides).
- Queue: qa-606 is the same table-edge defect as qa-1211 (title differs only in wording) -> superseded into qa-1211, 1 override. Caveat: qa-606 has the lower id; if id order is meant to decide the survivor, keep qa-606 instead.
- Queue: no open item has attempts >= 2; qa-518's title appears in git log -50 but its reopened zoom note justifies it staying open.
- Branches: 3 newest are merged with real commits, no wip tails.
- Human: tree still dirty - commentReveal.ts/.test.ts untracked, EditorSurface.tsx modified on no branch (the qa-518 zoom fix in progress). An interrupted fixer leaves qa-518 unfixed and the work lost.

## 2026-12-01T19:31:00Z
- Read merges 3b3f599 (qa-518), d5a3630 (qa-514), bf3a936 (qa-509) vs first parent; qa/report.json; all open items vs each other and vs `git log --oneline -50`; 3 newest qa/* branches.
- No merge deletes or weakens a test; qa/smoke.mjs unchanged by all three; no UI copy aligned to a gate string. Diffs match the items they name.
- bf3a936 merge qa-509 still carries no src change (a99ddde adds only MathDialog.test.tsx); the fix is 0176362 qa-456. Test-only merge of an already-fixed defect — dedupe gap, not a bad diff. (Repeat of the 19:04 finding.)
- Gate: ok=true, 39/39 steps, 0 failures — no check dropped. Its "source view toggle did not reveal an editable LaTeX surface" observation has the exact title of qa-115, which is status done: either a real regression or a stale probe; not overridden without a repro.
- Queue: qa-1232/1233/1238/1240/1242 are byte-identical re-files of open qa-1211 (titles, why and hint equal) -> 5 overrides, qa-1211 kept.
- Queue: qa-1239/1241 are byte-identical re-files of open qa-1234 (reject-all tracked change) -> 2 overrides, qa-1234 kept.
- No open item has attempts >= 2. qa-518 still appears in git log -50 but is deliberately open (zoom note 2026-11-29T18:00:46Z), not superseded.
- Branches qa-518/514/509 all end in real commits, no wip tails; all merged.
- Human: tree still dirty since 2026-11-29T19:02 — M src/editor/EditorSurface.tsx + ?? src/editor/commentReveal.ts/.test.ts on no branch (commentReveal.test.ts: 4/4 pass). The loop has logged "WORK IN PROGRESS ... idling" 447 times; this is why no fix merges since qa-518. Commit or discard it.

## 2026-12-01T20:58:00Z
- Re-read the three newest merges against their first parents: 3b3f599 (qa-518), d5a3630 (qa-514), bf3a936 (qa-509). None touches qa/smoke.mjs or deletes an assertion; 185da9a qa-514 is on-topic (completeLinkAddress + a new latex.test.ts case); 3b3f599 qa-518 is on-topic but its scroll math still uses raw screen-pixel deltas on scrollTop (EditorSurface.tsx, committed hunk) while caretDocumentBox divides by zoom (EditorSurface.tsx:320) — the qa-518 zoom note stands, so it stays open.
- bf3a936/branch a99ddde qa-509 still adds only src/components/MathDialog.test.tsx; latexHasError already uses katex throwOnError from 0176362 "qa-456: ... katex-error ...". Ran it: 2/2 pass. Test-only merge of a defect fixed on 2026-11-29 — harmless, but the explorer keeps re-filing it (third cycle in a row).
- Gate: qa/report.json ok=true, 39/39 steps, 0 failures — nothing dropped. The "source view toggle did not reveal an editable LaTeX surface" observation still contradicts the passing "source view shows the LaTeX textarea" step; unchanged, needs a repro to act on.
- Queue: qa-1243/1245/1247/1249/1251 are exact re-files of open qa-1234 (high) and qa-1244/1246/1248/1250/1252 of open qa-1211 -> 10 overrides, oldest kept. No open item has attempts >= 2. Only git-log -50 title match is qa-518, deliberately open.
- Branches qa/qa-518, qa/qa-514, qa/qa-509 all end in real commits, no wip tails, all merged.
- Human: importer has no dedupe — 449 "IMPORTED" lines in qa/LOG.md and today's nine imports (19:26-19:55) produced 20 items, 12 of them byte-identical re-files of two defects. A dedupe on (title,why,hint) at import time would stop the pile-up; the requeue file is being used as a mop instead.
- Human: tree dirty since 2026-11-29 — M src/editor/EditorSurface.tsx plus untracked src/editor/commentReveal.ts/.test.ts, on no branch; 452 "WORK IN PROGRESS ... idling" cycles and no fix merged since 3b3f599. Commit it on a qa-518 branch or discard it.

## 2026-12-01T20:23Z

Checked: diffs of 3b3f599, d5a3630, bf3a936 (vs first parent, since `git show <merge>` is empty); qa/report.json; qa/backlog.json open set against git log; 3 newest qa/* branches; working tree.

- Merges 3b3f599 ("merge qa-518: Clicking a comment thread…") and d5a3630 ("merge qa-514: Add link accepts an address with no host…") match their items; qa-514 adds tests, deletes none; no smoke.mjs edits in any of the three.
- bf3a936 ("merge qa-509: Math dialog rejects the valid formula \text{katex-error}…") touched no src/ — only a new src/components/MathDialog.test.tsx. The defect was already fixed in 0176362 ("qa-456: Valid math containing the literal text \"katex-error\" is rejected…"). qa-509 was a duplicate filed against fixed code; test passes, so harmless, but fixers get credit for zero source change.
- Gate: report ok=true, 39 steps, 0 failures — intact.
- qa-518 is merged in 3b3f599 but correctly still open: 730a8b4 scrolls with raw screen-pixel deltas on scrollTop, while caretDocumentBox (EditorSurface.tsx:320) divides by zoom. Not queued.
- 10 exact duplicates open (identical title/why/hint): queued superseded qa-1259/61/63/65/67 (keep qa-1211) and qa-1253/60/62/64/66 (keep qa-1234). Same two defects were already deduped once at 19:58 (qa-1243..1252), so imports still don't dedupe — harness bug in cycle.py's import path, not the app.
- attempts>=2 open: none. Newest 3 branches are all merged; no wip leftover; only unmerged branch is the stale qa/damaged-by-rust-tests.
- Human decision: the tree is dirty with an uncommitted refactor of qa-518's merged code (src/editor/commentReveal.ts + .test.ts + EditorSurface.tsx edit) plus uncommitted qa/LOG.md, qa/backlog.json (1267 items), qa/SUPERVISOR.md. The loop has idled on this since 19:53 — commit or discard it or nothing progresses.

## 2026-12-01T20:48:57Z
- Merges read (parent-diffed): 3b3f599 merge qa-518, d5a3630 merge qa-514, bf3a936 merge qa-509. No test or assertion deleted; no smoke.mjs change in any of the three.
- qa-518 (3b3f599) still open, correctly: 730a8b4 adds raw screen-pixel deltas to scrollTop, but content is transform: scale(var(--editor-zoom)) (styles.css:1152) and the sibling caretDocumentBox divides by zoom (EditorSurface.tsx:320), so at zoom!=100% the scroll overshoots. Not queued; the existing note already says it.
- qa-514 (d5a3630): real fix (completeLinkAddress + URL host check) with new tests. UI copy did change, but smoke.mjs never asserts that string (only "Ctrl+K opens the link dialog"), so no gate coupling.
- qa-509 (bf3a936): merge touches no source file, only adds src/components/MathDialog.test.tsx. Its defect is already fixed by 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected..." (latexHasError now uses throwOnError:true), so qa-509 was a duplicate of a fixed item and the cycle bought only a redundant test.
- Gate: report.json ok=true, 39 steps, 0 failures, 0 console errors — unchanged, nothing silently dropped.
- Queue: 142 open. Ten new exact duplicates (title+why+hint identical, re-imported after the 20:24 cleanup): qa-1269/71/73/75/1286 of qa-1211 and qa-1268/70/72/74/1285 of qa-1234 -> 10 superseded queued, keeping the oldest.
- attempts>=2 open: none (most items carry no attempts field at all).
- WIP leftovers: the 3 newest qa/* branches all end in their item commit, no wip commit; all merged.
- Human decision: cycle.py's import path still does not dedupe — the same two findings have now been imported three times (1243..1252, 1259..1267, 1268..1275+1285/1286) and will keep coming. Fix dedupe there; editing the backlog by hand will not stop it. Also still dirty: uncommitted src/editor/EditorSurface.tsx + new src/editor/commentReveal.ts/.test.ts (a scrollIntoView rewrite of qa-518), plus uncommitted qa/LOG.md and qa/backlog.json — the loop has been idling on it since 19:53.

## 2026-12-01T21:15:14Z
Checked: parent-diffed 3b3f599, d5a3630, bf3a936; qa/report.json; all 142 open backlog items (title body, attempts, duplicates, log-50 titles); 3 newest qa/* branches; working tree.
- Merges match their items; no test/assertion deleted; smoke.mjs untouched by all three. qa-514 (d5a3630) real fix + new tests, UI copy change not gated (smoke only checks "Ctrl+K opens the link dialog"). qa-509 (bf3a936) again only a new MathDialog.test.tsx — 0d3037b "qa-541: Applying LaTeX source accepts malformed math..." already fixed it.
- qa-518 (3b3f599) is merged yet open with a note; confirmed: 730a8b4 adds raw screen-pixel deltas to scroller.scrollTop while the sheet is scaled and caretDocumentBox divides by zoom (EditorSurface.tsx:320). Correctly left open.
- Gate: report.json ok=true, 39 steps, 0 failures, 0 console errors — intact.
- Queue: 10 exact duplicates re-imported after the 20:48 cleanup (qa-1287/89/91/93/95 of qa-1234, qa-1288/90/92/94/96 of qa-1211; why+hint identical) -> 10 superseded queued, oldest kept. attempts>=2 open: none. No open title appears in git log -50 apart from qa-518 (see above).
- WIP: 3 newest qa/* branches end in their item commit, no wip commit. Tree still dirty: uncommitted src/editor/EditorSurface.tsx + new commentReveal.ts/.test.ts (qa-518 scrollIntoView rewrite) — loop idling since ~19:53.
- Human decision: import path still does not dedupe; same two findings have now been filed 4 times (1243..1252, 1259..1267, 1268..1275, 1285..1286, 1287..1296). Fix dedupe in cycle.py's import, and commit or discard the uncommitted qa-518 rewrite.

## 2026-12-01T21:20:41Z
Checked: parent-diffed 3b3f599, d5a3630, bf3a936 (git show of a merge shows nothing, so `git diff <sha>^1 <sha>`); qa/report.json; all 1306 backlog items / 142 open; 3 newest qa/* branches; working tree.
- Merges match their subjects; no test or assertion removed; smoke.mjs untouched by all three.
- qa-514 (d5a3630): real fix, completeLinkAddress + URL host check, 9 new assertions in latex.test.ts; UI copy change is not gated (smoke only asserts "Ctrl+K opens the link dialog").
- qa-509 (bf3a936): merge touches no source file, only adds src/components/MathDialog.test.tsx; defect was already fixed by 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable". Item was a duplicate of a fixed one; cycle bought only a redundant (passing) test.
- qa-518 (3b3f599) merged but still open, correctly: 730a8b4 adds screen-pixel deltas to scroller.scrollTop while the sheet is scaled (`.paper-stack` transform scale at styles.css:1152) and caretDocumentBox divides by zoom (EditorSurface.tsx:320), so reveal overshoots when zoom!=1. Left open, no override.
- Gate: ok=true, 39 steps, 0 failures, 0 console errors — nothing silently dropped.
- Queue: 10 exact duplicates (title+hint hash identical) re-imported after the 21:16 cleanup: qa-1298/1300/1302/1304/1306 of qa-1211, qa-1297/1299/1301/1303/1305 of qa-1234 -> 10 superseded queued, oldest kept. attempts>=2 open: none.
- WIP: 3 newest qa/* branches end in their item commit, no wip commit; all merged. Tree still dirty: uncommitted src/editor/EditorSurface.tsx + new commentReveal.ts/.test.ts (qa-518 rewrite), qa/LOG.md, qa/backlog.json.
- Human decision: import still does not dedupe — same two findings filed five times now (1243..1252, 1259..1267, 1268..1275+1285/86, 1287..1296, 1297..1306). Fix dedupe in cycle.py's import. Also commit or discard the uncommitted qa-518 rewrite; nothing progresses while it idles.

## 2026-12-01T21:44:44Z
Checked: parent-diffed 3b3f599, d5a3630, bf3a936 (`git diff <sha>^1 <sha>`); qa/report.json; all 1318 backlog items / 144 open; 3 newest qa/* branches; working tree.
- 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal..." — real change (App.tsx activeCommentId/commentReveal, EditorSurface paint+scroll effect, styles.css), no test or smoke assertion touched.
- d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target" — real fix (completeLinkAddress + URL host check) with 9 new assertions in latex.test.ts; UI copy change is not what smoke looks for.
- bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error}..." — no source change at all, only adds src/components/MathDialog.test.tsx (it passes today). Defect was already fixed by 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable", so the cycle paid for a redundant test on a duplicate item.
- Gate: report.json ok=true, 39 steps, 0 failures, 0 console errors — nothing silently stopped.
- Queue: qa-1308/1311/1313/1315/1317 are exact duplicates of qa-1234 and qa-1309/1312/1314/1316/1318 of qa-1211 (title+why+hint identical) -> 10 superseded queued, oldest kept. No open item has attempts>=2. Only qa-518's title appears in git log -50 and it is the known post-merge regression, left open.
- WIP: qa-518/514/509 branches end on their item commit, no wip commit, all merged into main.
- Human decision: cycle.py's import still dedupes nothing — the same two findings were refiled 10 times in this hour (1308..1318). qa-518's rewrite (src/editor/EditorSurface.tsx, new commentReveal.ts/.test.ts) is still uncommitted and keeps the loop idling on a dirty tree.

## 2026-12-01T22:10:02Z
Checked: `git show <sha> -- src/ qa/smoke.mjs src/lib/latex.test.ts` for 730a8b4, 185da9a, a99ddde (merges 3b3f599, d5a3630, bf3a936 are merge commits, empty diffs); qa/report.json; qa/backlog.json (1331 items, 147 open); 3 newest qa/* branches; working tree.
- 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" — real change, no test/smoke touched. Still open on purpose: 730a8b4 adds screen-pixel deltas to scroller.scrollTop while the sheet is scaled by `.paper-stage`/`--editor-zoom` (styles.css:1120-1152), so reveal overshoots when zoom or fit-scale != 1. No override.
- d5a3630 "merge qa-514: Add link accepts an address with no host..." — real fix plus 9 new assertions; copy change not gated. bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error}..." — still source-free, only adds src/components/MathDialog.test.tsx; defect was already fixed by 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable", so that cycle bought a redundant passing test (same finding as 21:44).
- Gate: report.json ok=true, 39 steps, 0 failures, 0 console errors — nothing silently dropped. Note: step-by-step ok hides two soft observations, one functional/medium ("source view toggle did not reveal an editable LaTeX surface", smoke.mjs:134); the hard path (View > LaTeX, smoke.mjs:198) still passes, so the toggle path is uncovered by a hard step.
- Queue: 10 exact duplicates filed again this hour — qa-1319/1321/1326/1328/1330 (byte-identical to qa-1234) and qa-1320/1322/1327/1329/1331 (qa-1211) -> 10 superseded queued, oldest kept. No open item has attempts>=2. qa-518 is the only open title in `git log --oneline -50`; left open as above.
- WIP: qa-518/514/509 branches all merged, last commit is the item commit. Tree dirty since 19:02: src/editor/EditorSurface.tsx + new commentReveal.ts/.test.ts — a rewrite of qa-518's reveal that switches to `scrollIntoView({block:"center"})` and therefore fixes the zoom overshoot, but it has sat uncommitted ~3h while every cycle idles on "WORK IN PROGRESS outside qa/".
- Human decision: (1) make the import dedupe by title+hint in cycle.py — the same two findings have been refiled 20+ times (1297..1306, 1308..1318, 1319..1331); (2) commit-or-discard the stale qa-518 rewrite; it is the actual fix for a committed zoom bug and nothing moves until the tree is clean.

## 2026-12-01T22:24:55Z
Checked: `git show --stat`/`git show <sha> -- src/ qa/smoke.mjs src/lib/latex.test.ts` for 730a8b4, 185da9a, a99ddde (merges 3b3f599/d5a3630/bf3a936 are merge commits); qa/report.json; qa/backlog.json (1345 items, 151 open); 3 newest qa/* branches; working tree.
- 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" (fix 730a8b4) — real change; no test/smoke touched. Still open by design: 730a8b4 uses `.visual-editor-scroll` pixel deltas while the sheet is scaled, so reveal overshoots at zoom != 1. Not superseded despite matching git log.
- d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target" (185da9a) — real fix (`completeLinkAddress` + host check) plus 9 new assertions in latex.test.ts; the rewritten error copy is not what smoke matches.
- bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error}..." (a99ddde) — still source-free: only adds src/components/MathDialog.test.tsx; defect was fixed earlier in 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable", and the item is marked done. Third report of this.
- Gate: report.json ok=true, 39 steps, 0 failures, 0 console errors — no step dropped. Observation only: functional/medium "source view toggle did not reveal an editable LaTeX surface"; the hard View > LaTeX path still passes.
- Queue: 8 more byte-identical refiles this hour — qa-1332/1334/1336/1344/1345 duplicate qa-1234, qa-1333/1335/1337 duplicate qa-1211 (title+why+hint identical) -> 8 superseded queued, oldest kept. No open item has attempts>=2.
- WIP: qa-518/514/509 branches end on their item commit, no wip commit, all merged. Tree still dirty: modified src/editor/EditorSurface.tsx plus untracked src/editor/commentReveal.ts/.test.ts — the uncommitted qa-518 reveal rewrite, idle since ~19:02 and blocking every cycle.
- Human decision: (1) dedupe on import in cycle.py — the same two findings have now been refiled 30+ times (1297..1337, 1344/45), the requeue exercise is pure overhead; (2) commit or discard the qa-518 rewrite, then either mark qa-518 done or file the zoom overshoot as its own item with a zoom!=1 repro.

## 2026-12-01T22:47:00Z
- Merges read (diff vs first parent): 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document"; bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka"; d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target".
- qa-518 (3b3f599): real fix — App bumps a reveal counter, EditorSurface paints [data-comment-id] spans and scrolls `.visual-editor-scroll` (class exists, src/editor/EditorSurface.tsx:1502). No test touched. Residual: centring math compares getBoundingClientRect (zoomed px) with scrollTop (layout px), so at zoom != 1 it over/under-scrolls; not a blocker.
- qa-514 (d5a3630): real fix, `completeLinkAddress` + test; message text not referenced by qa/smoke.mjs (gate only opens the dialog, line 180), so no copy-to-match-gate. Minor: `completeLinkAddress(value) ?? value` falls back to the raw input on submission, harmless only because validation blocks null.
- qa-509 (bf3a936): still test-only — adds src/components/MathDialog.test.tsx and no source change; defect was already fixed in 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable". Test is not vacuous (it passes against current latexHasError). Cost is a wasted cycle, not a false merge.
- Gate: qa/report.json ok=true, 39 steps, 0 failures, 0 console errors. No step dropped; smoke.mjs untouched by all three merges.
- Queue: 5 new byte-identical refiles of qa-1234 (qa-1346/1347/1348/1349/1356) -> superseded, oldest kept. No open item has attempts>=2. qa-518 was merged (3b3f599) yet still open/attempts 1 -> queued done.
- WIP: 3 newest qa/* branches all end on their item commit, no wip, all merged. Tree still dirty: src/editor/EditorSurface.tsx modified + untracked src/editor/commentReveal.ts/.test.ts (the qa-518 refactor), unchanged since ~22:44, idling every cycle.
- Human decision: (1) dedupe on import in cycle.py — qa-1234 has now been refiled 20+ times and the requeue is pure overhead; (2) commit or discard the commentReveal refactor and confirm qa-518 done; (3) make the explorer check git history before filing (qa-509 re-reported a fixed bug).

## 2026-12-01T23:00:48Z
- Merges read (diff vs first parent): 3b3f599 "merge qa-518: ..."; d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target"; bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka".
- 3b3f599 (qa-518): real fix (App.tsx reveal counter + EditorSurface paint/scroll + CSS class); no test or smoke change, no assertions removed. Residual confirmed by the stale WIP below: scrollTop adjustment mixes zoomed getBoundingClientRect px with layout px, so centring is off at zoom != 1.
- d5a3630 (qa-514): real fix; `completeLinkAddress` added to src/lib/latex.ts, used by validation and submit, one new test. No gate copy changed (smoke only opens the link dialog).
- bf3a936 (qa-509): still test-only, no src change; the defect was fixed in 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable" (qa-456 done). Wasted cycle on an already-fixed item, not a false merge.
- Gate: qa/report.json ok=true, 39 steps, 0 failures, observations only (2 low/medium UX notes). No check vanished.
- Queue: 155 open of 1363. qa-1357..1361 are byte-identical refiles of qa-1234 -> superseded (queued), qa-1234 kept as oldest. No open item has attempts>=2. qa-1362/qa-1363 are near-identical to open qa-1229/qa-1230 (0.96/0.89 title match), left alone because the titles are not exact.
- WIP: newest 3 qa/* branches end on their item commit (no wip) and are merged. Tree is still dirty with the qa-518 refactor — modified src/editor/EditorSurface.tsx, untracked src/editor/commentReveal.ts/.test.ts — mtime 2026-11-29 19:03, so untouched for ~2 days while LOG.md repeats "idling".
- Human decision: (1) commit or discard that refactor — it is the only thing blocking every cycle, and its own comment says the merged scroll math is wrong at zoom; (2) dedupe on import in cycle.py, including near-identical titles (qa-1234 now refiled ~25 times, qa-1229/1230 again as 1362/1363); (3) make the explorer search git log before filing (qa-509 = qa-456).

## 2026-12-01T23:06:35Z
- Merges read (diff vs first parent): 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document"; d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target"; bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka". No test/assertion removed, no gate copy changed (smoke.mjs untouched by all three).
- 3b3f599 (qa-518): real fix; residual scroll math mixes zoomed rect px with layout scrollTop (only correct at zoom 1). No source change since 730a8b4.
- d5a3630 (qa-514): real fix (`completeLinkAddress` in src/lib/latex.ts, used by validation + submit, 1 new test). Note side effect: bare relative targets (`#anchor`, `figures/x.pdf`) now become `https://…`, so internal links are no longer expressible.
- bf3a936 (qa-509): test-only merge, fourth report — no src change; defect already fixed in 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable", and src/editor/KatexMath.test.ts:46 already covers it. Wasted cycle, not a false merge.
- Gate: qa/report.json ok=true, 39 steps, 0 failures, no step dropped.
- Queue: 155 open. Only one exact-title dup group: qa-1364..1368 all byte-identical refiles of qa-1234 -> 5 superseded queued, qa-1234 kept. Open items record attempts only as null, so no attempts>=2 item to flag. No open title matches a merged commit subject (fuzzy scan of all history).
- WIP: newest qa/* branches (518/514/509/508/585/505/504) all merged, last commits are item commits, no wip.
- Blocking for a human (unchanged, ~2 days): dirty tree src/editor/EditorSurface.tsx + untracked src/editor/commentReveal.ts/.test.ts (mtime 2026-11-29 19:03) makes every cycle log "idling"; the loop only imports tester findings, which is why duplicate items keep appearing. Commit or discard it, and dedupe on import in cycle.py.

## 2026-12-01T23:27:00Z
- Merges read (diff vs their item commit): 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document"; d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target"; bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka". No test or assertion deleted, qa/smoke.mjs untouched by all three, no gate copy retargeted.
- bf3a936 (qa-509) is test-only again: adds src/components/MathDialog.test.tsx (passes, verified `vitest run`), no src change, because 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable" already fixed it. Fifth report of the same defect; harmless but wasted.
- 3b3f599 (qa-518) defect still unfixed: EditorSurface scroll centring mixes zoomed rect px with layout scrollTop, correct only at zoom 1; the dirty tree holds exactly that fix.
- Gate: qa/report.json ok=true, 39 steps, all ok. One inconsistency: observation "source view toggle did not reveal an editable LaTeX surface" (medium) while step "source view shows the LaTeX textarea" passed.
- Queue: 157 open. New since last run: qa-1369 byte-identical refile of qa-1234 -> superseded queued, qa-1234 kept as oldest. No other exact-title dup, no open title matching a merged subject in `git log --oneline -50`, no open item with attempts>=2.
- WIP: newest 3 qa/* branches (518/514/509) all merged into main, last commits are item commits, no wip commit.
- Human decision (unchanged, ~2 days): dirty tree src/editor/EditorSurface.tsx + untracked src/editor/commentReveal.ts/.test.ts stalls every cycle ("idling"); commit or discard it. Dedupe in cycle.py at import time is the only way to stop qa-1234 refiles.

## 2026-12-01T23:52:34Z
- Merges read (diff vs item commit, src/ + qa/smoke.mjs + src/lib/latex.test.ts): 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document"; d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target"; bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka". All three diffs address their named item; no test or assertion deleted, qa/smoke.mjs untouched.
- bf3a936 (qa-509): test-only merge (src/components/MathDialog.test.tsx, 2 tests, passes — ran vitest). Defect was already fixed by 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable". Harmless but a wasted cycle; the explorer refiled an already-fixed bug.
- Gate: qa/report.json ok=true, 39/39 steps ok, 0 failures, no step dropped since yesterday.
- Queue: 156 open. Three near-identical duplicate pairs found (exact titles absent):
  qa-1362 ~ qa-1229 (0.96; labelled-heading paste duplicates \label) -> superseded 1362, keep 1229;
  qa-1363 ~ qa-1230 (same View>LaTeX round trip clears visual undo, byte-similar repro) -> superseded 1363, keep 1230;
  qa-1355 ~ qa-1091 (0.93; numbered equation renders no number) -> superseded 1355, keep 1091.
- Checked qa-665 ("Two page breaks left before the bibliography lose the blank page") against qa-577 fix bb261e4: NOT a duplicate — bb261e4 explicitly excludes trailing breaks when a bibliography exists (`!bibliography || index < firstTrailingBreak`), so qa-665 stays open. qa-761 (bare mailto:/tel: exports empty target) also not fixed by qa-514: completeLinkAddress returns "mailto:" unchanged.
- No open title matches a merged subject in `git log --oneline -50`; no open item records attempts (field absent from all 156 open items), so the attempts>=2 rule cannot fire — harness gap.
- WIP: newest 3 qa/* branches (518/514/509) all merged; their last commits are item commits, no wip commit.
- Human decision (unchanged ~2 days): dirty tree src/editor/EditorSurface.tsx + untracked src/editor/commentReveal.ts/.test.ts keeps every cycle logging "idling" — commit or discard; dedupe on import in cycle.py stays the only fix for these refiles.

## 2026-12-02T00:06:00Z
- Merges: no new merge since 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" (Nov 29 19:00); re-read 3b3f599, d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target" and bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka". All diffs match their items, no test or assertion removed, qa/smoke.mjs untouched. qa-509 is still test-only (bug fixed earlier by 0176362 "qa-456: ...").
- Gate: qa/report.json ok=true, 39/39 steps, 0 failures — count intact. But it ran with a dirty src/ (report 00:02, WIP files dated Nov 29 19:02), so it certifies the working tree, not main.
- STALL (human): src/editor/EditorSurface.tsx modified + untracked src/editor/commentReveal.ts/.test.ts (a refactor of the already-merged qa-518 fix) make cycle.py log "WORK IN PROGRESS outside qa/ ... idling" on every cycle; the last fix merge is 3 days old and EXPLORE keeps adding items (LOG 23:23, 00:01). Commit or discard those 3 files; no QA override can clear it. This is the third cycle reporting it.
- Queue: 161 open, 0 exact-title duplicates, 0 open titles in `git log --oneline -50`, branches for the 3 newest merged items are all at 0 ahead.
- Queued 20 supersedes (older kept): qa-1383->1282, 1378->1255, 1343->687, 1375->712; 1212+1342->605, 1340+1210->604; 1281+1382->649, 1338+1208->683, 1209+1339->682; 1254+1376->718, 1377->774; 1350->1135, 1351->601, 1370->1234.
- Not merged, by judgement: qa-1071 (H1/H2 380px gap, distinct repro from qa-649), qa-1095 (single Reject vs qa-1234's Reject all), qa-601 (kept as canonical for the stale-NodeSelection family).
- All 161 open items still carry no `attempts` field, so the attempts>=2 rule cannot fire (harness gap, unchanged).

## 2026-12-02T00:31Z
- Checked the 3 newest merges: 3b3f599 (qa-518), d5a3630 (qa-514), bf3a936 (qa-509). All real fixes; no tests or assertions deleted (only additions in src/lib/latex.test.ts and src/components/MathDialog.test.tsx). qa/smoke.mjs untouched since 2026-11-25.
- qa-509 (bf3a936) is test-only: the same defect was already fixed by 0176362 "qa-456: Valid math containing the literal text "katex-error" ...", which is an ancestor of the merge base 08e24d5. Merge is a regression test, but the id was a duplicate of qa-456 and the message implies a fix that was not in the diff.
- qa-518 (3b3f599) scrolls the highlight with `scroller.scrollTop += box.top - viewport.top - ...` on screen-pixel rects; the rest of EditorSurface divides rects by `zoom` (e.g. EditorSurface.tsx:320), so reveal lands off-centre whenever zoom != 100%. The uncommitted src/editor/commentReveal.ts fixes exactly this with scrollIntoView.
- Gate: qa/report.json ok=true, 39 steps, 0 failures, finishedAt 2026-12-02T00:28:07Z; step count not dropped.
- Queue: 143 open, 0 exact-title duplicates among open, 0 open titles in `git log --oneline -80` (token match), 0 in_progress, 0 open items carrying `attempts` (harness gap: the attempts>=2 rule is inert).
- Branches for the 3 newest merges are all fully merged; no wip-tipped unmerged branch.
- STALL (human, 4th report): main's working tree still holds EditorSurface.tsx + untracked commentReveal.ts/.test.ts (the qa-518 refinement; `npx vitest run src/editor/commentReveal.test.ts` passes, `npx tsc -b` clean), so cycle.py logs "WORK IN PROGRESS ... idling" instead of fixing items. Commit or discard; no override clears it.
- qa-518's status already reads done in the on-disk backlog (HEAD still says in_progress); that bookkeeping commit cannot land until the tree is clean. No overrides queued.

## 2026-12-02T00:56Z
- Merges read (via branch commits 730a8b4, 185da9a, a99ddde): 3b3f599 qa-518, d5a3630 qa-514, bf3a936 qa-509. No test/assertion deletions, no qa/smoke.mjs edits, no UI copy bent to the gate. `npx tsc -b` clean, `npm test` 500 passed.
- qa-518 (730a8b4) scrolls with raw screen-pixel deltas added to `scrollTop`, which is scaled by zoom, so the reveal lands wrong at any zoom != 100%. The correction is sitting uncommitted: `src/editor/EditorSurface.tsx` modified plus untracked `src/editor/commentReveal.ts`/`.test.ts` (uses scrollIntoView; test passes). This is the 4th cycle of "WORK IN PROGRESS outside qa/ — idling" — the loop cannot fix anything until a human commits or discards it.
- qa-509 (bf3a936) adds only `src/components/MathDialog.test.tsx`; the behaviour was already fixed by 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable". Test-only merge, harmless, no override.
- Gate: qa/report.json ok true, 39 steps, no failures. Queue: 0 exact-duplicate titles, 0 open ids in `git log -50`; backlog has no `attempts` field, so the attempts>=2 check cannot run.
- WIP: 3 newest branches fully merged, no wip tips. Only unmerged branch is qa/damaged-by-rust-tests at f26a37c "base" (stale, not wip).
- Queued qa-1341->qa-1211, qa-1372->qa-1235, qa-1385->qa-1277 (reworded duplicates, same repro and why).
- Human: the dirty tree above; and whether qa-1019 (comment removed without a reload) is a distinct item or overlaps qa-1277.

## 2026-12-02T01:03Z
- Merges: 3b3f599 qa-518, d5a3630 qa-514, bf3a936 qa-509. No test/assertion deleted, no qa/smoke.mjs edit, no UI copy bent to the gate; `npx tsc -b` clean, MathDialog test passes.
- qa-518 (3b3f599) still ships the zoom bug: EditorSurface.tsx adds raw screen-pixel deltas to `scrollTop` while the file's own helpers divide rects by `zoom` (EditorSurface.tsx:306-324), so the reveal jumps wrong at any zoom != 100%. Confirmed at HEAD; the correction is still uncommitted.
- qa-509 (bf3a936) is test-only; real fix is 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable". Queued qa-509 -> superseded (duplicate of qa-456); it was marked done on a diff that changed nothing.
- Same pattern earlier: 6c4c8ef "merge qa-508..." merged b717bf8, which touched only qa/LOG.md + qa/backlog.json, and qa-508 was re-fixed later at 3c6d32a. The gate accepts a "fix" commit with no src/ change.
- Gate: qa/report.json ok=true, 39 steps, 0 failures, finishedAt 2026-12-02T01:00:19Z. Step count intact.
- Queue: 140 open, 0 exact-title duplicates, 0 open titles in `git log --oneline -50`, 0 attempts>=2 (still no `attempts` field on open items, so that rule stays inert).
- Backlog bloat: obsolete copies keep accumulating — qa-562 has 201 near-identical superseded twins, qa-759 115, qa-1234 58, qa-1211 57, qa-664 53. Explorer files duplicates of open items instead of deduping.
- WIP: 3 newest branches fully merged, no wip tips. Dirty tree unchanged (EditorSurface.tsx + untracked commentReveal.ts/.test.ts) — loop still idles; human must commit or discard.

## 2026-12-02T01:35Z
- Merges (diff vs first parent): 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document", d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target", bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka". No test/assertion deleted, qa/smoke.mjs untouched by all three, no UI copy bent to the gate (qa-514's reworded link error is not matched by smoke.mjs).
- qa-518 (730a8b4) still ships the zoom bug: it adds screen-pixel deltas from getBoundingClientRect to `scroller.scrollTop`, which is in layout px at zoom != 100% (EditorSurface.tsx keeps `rect / zoom` elsewhere). Its regression test never landed: the working tree still holds the corrected `scrollIntoView` version (src/editor/commentReveal.ts + .test.ts, modified EditorSurface.tsx).
- bf3a936 (qa-509) remains test-only (src/components/MathDialog.test.tsx); behaviour fixed earlier by 0176362. Status already superseded.
- Gate: qa/report.json ok=true, 39/39 steps, 0 failures, finishedAt 01:21:42Z — count intact. It ran on the dirty tree, so it certifies WIP, not main.
- Queue: 141 open, 0 exact-title duplicates, no open title matching `git log --oneline -50`, no open item carries `attempts` (harness gap: attempts>=2 cannot fire). 8 reworded duplicates queued superseded, oldest kept: 1235+1278->1077, 1256+1380->721, 1279->659, 1258->1075, 1381->637, 1379->1307.
- No branch exists for any superseded id; newest 3 qa/* branches (518/514/509) are 0 ahead of main, last commits are item commits, no wip tip.
- Not superseded: qa-1386 (Contents at the start of a list still appends after the list) is a distinct, unfixed case — aaa3659 "qa-578: Page furniture inserted at the start of a heading lands after the heading" only special-cases heading nodes. qa-1094 (bare localhost:port rejected) and qa-761 (bare mailto:/tel:) are not fixed by qa-514: completeLinkAddress returns both unchanged.
- Human: dirty tree (src/editor/EditorSurface.tsx + untracked commentReveal.ts/.test.ts) has stalled the loop for ~5 cycles — commit or discard. Also still open: qa-1019 vs qa-1277 (comment loss without vs after a reload).

## 2026-12-02T01:51Z
- Merges read (diff vs first parent): 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document", d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target", bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka". Each diff matches its item; no test or assertion removed, qa/smoke.mjs untouched, qa-514's reworded link error is not a string smoke.mjs matches.
- qa-518 (730a8b4) still ships the zoom bug already reported at 01:03/01:35: raw getBoundingClientRect deltas added to `scroller.scrollTop`. Its test also never landed — src/editor/commentReveal.ts and .test.ts are still untracked.
- bf3a936/a99ddde (qa-509) is test-only; behaviour came from 0176362. Already superseded, nothing new.
- Gate: qa/report.json ok=true, 39/39 steps, 0 failures, finishedAt 01:47:53Z. But it ran over the dirty tree, so it certifies WIP, not main.
- Queue: 133 open, 0 exact-title duplicates, no open title in `git log --oneline -50` (qa-1386 is the closest, and aaa3659 "qa-578: Page furniture inserted at the start of a heading lands after the heading" only special-cases heading nodes, so lists stay distinct). Open items carry no `attempts` value, so the attempts>=2 rule cannot fire (harness gap).
- Queued 14 reworded refiles superseded, oldest kept: 1236+1371->623, 1237+1374->1096, 1352->1066, 1353->602, 1280->562, 1277->1019, 1255->720, 1257->774, 1213->687, 1119->673, 1354+1373->742. This also closes the qa-1019/qa-1277 question left open at 01:35 (same deletion, the reload is not a separate mechanism).
- WIP: 3 newest branches fully merged, last commits are item commits, no wip tip. The dirty tree is unchanged since 2026-11-29 19:02 (EditorSurface.tsx + untracked commentReveal.ts/.test.ts); `npx vitest run src/editor/commentReveal.test.ts` passes 4/4, so it is a finished refactor, not half-written.
- Human: decide that 3-day-old refactor — commit it or discard it. Until then every fix cycle idles ("WORK IN PROGRESS outside qa/") and no gate result covers main.

## 2026-12-02T02:18Z
- Merges (first-parent diffs): 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document", d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target", bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka". No test/assertion removed, qa/smoke.mjs untouched, no UI copy bent to the gate.
- qa-514 (185da9a) is real work: completeLinkAddress plus its test in latex.test.ts. qa-509 (a99ddde) stayed test-only; real fix is 0176362, already superseded.
- qa-518 (730a8b4) still ships the zoom bug reported at 01:03/01:35/01:51: raw getBoundingClientRect deltas added to `scroller.scrollTop`. The correction is still only in the uncommitted src/editor/commentReveal.ts.
- Gate: qa/report.json ok=true, 39/39 steps, 0 failures, finishedAt 02:15:33Z. Ran over the dirty tree, so it certifies WIP, not main.
- Queue: 127 open, 0 exact-title duplicates, 0 open titles in `git log --oneline -50`; no `attempts` field on open items, so the attempts>=2 rule cannot fire.
- Queued qa-1392 -> superseded (duplicate of qa-604: same table-in-heading split) and qa-1393 -> superseded (duplicate of qa-1211: same one-row header table column defect).
- Not superseded: qa-1384 vs qa-1276 (stale restored draft vs failed save — different triggers), and qa-761/qa-1231/qa-1094 (distinct link cases).
- WIP: 3 newest branches fully merged, last commits are item commits, no wip tip. Tree still dirty (EditorSurface.tsx + untracked commentReveal.ts/.test.ts), so fix cycles keep idling.
- Human: commit or discard that refactor; still open from 01:35: qa-1019 vs qa-1277 overlap.

## 2026-12-02T02:44Z
- Merges (first-parent diffs): 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document", d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target", bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka". No test/assertion removed, qa/smoke.mjs untouched, no UI copy bent to a gate string.
- qa-514 (185da9a) is real: completeLinkAddress in src/lib/latex.ts plus 14 lines of asserts.
- qa-509 (a99ddde) is test-only; the behaviour is 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable", already done. The item was refiled from a fixed defect, not from open code; it is now superseded, so no override.
- qa-518 (730a8b4) still ships the zoom bug: it adds screen-pixel rect deltas to `scroller.scrollTop` while `.paper-sheet` is `transform: scale(var(--editor-zoom))` (src/styles.css:1168). The correct version is still only in untracked src/editor/commentReveal.ts (4/4 tests pass, ran again).
- Gate: qa/report.json ok=true, 39/39 steps, 0 failures, finishedAt 02:40:46Z — but it ran over the dirty tree, so it certifies WIP, not main.
- Queue: 127 open, 0 exact-title duplicates, 0 open titles in `git log --oneline -50`; open items still carry no `attempts` key, so the attempts>=2 rule cannot fire (harness gap).
- Queued qa-1395 -> superseded (duplicate of qa-602: same wide-equation .math-block/clientWidth 597 vs scrollWidth ~2000 overflow; third refile after qa-1353) and qa-1396 -> superseded (duplicate of qa-1091: same data-numbered=true with 0 .eqn-num).
- Not superseded after reading the code: qa-1386 vs aaa3659 "qa-578: Page furniture inserted at the start of a heading lands after the heading" (that fix special-cases headings only, so lists stay distinct); qa-665 vs qa-577 (src/lib/latex.ts:1315-1319 still suppresses the filler for trailing breaks when a bibliography exists, so the two-breaks-before-bibliography case is genuinely uncovered).
- WIP: 3 newest branches fully merged, tips are item commits, no wip commit; the only unmerged branch is qa/damaged-by-rust-tests at f26a37c "base".
- Human: the finished comment-reveal refactor has been uncommitted for 3 days; every cycle logs "WORK IN PROGRESS outside qa/" and idles, and no gate result covers main. Commit or discard it.

## 2026-12-02T03:10Z
- Merges (first-parent diffs): 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document", d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target", bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka". No test/assertion removed, qa/smoke.mjs untouched, no copy bent to a gate string (grep for the new link message in smoke.mjs: no hits).
- qa-514 (185da9a) real: completeLinkAddress in src/lib/latex.ts plus 14 asserts in latex.test.ts.
- qa-509 (a99ddde) is test-only; the behaviour shipped earlier as 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable". Merge fixes nothing new; item was a refile of a fixed defect.
- qa-518 (730a8b4, merge 3b3f599) is defective at zoom != 100%: src/editor/EditorSurface.tsx:1109 adds getBoundingClientRect deltas to scroller.scrollTop while .paper-sheet is transform: scale(var(--editor-zoom)) (src/styles.css:1168), so it over-scrolls by the zoom factor. Correct code is still only untracked src/editor/commentReveal.ts (4/4 tests pass). Queued qa-518 -> open.
- Gate: qa/report.json ok=true, 39/39 steps, 0 failures, 02:47:29-02:47:48Z. It ran over the dirty tree, so it certifies WIP, not main.
- Queue: 128 open, 0 exact or 8-word-prefix duplicate titles, 0 open titles in `git log --oneline -50`; open items still carry no `attempts` key, so attempts>=2 can never fire (harness gap, not an item).
- New items qa-1397/1398/1399 are distinct. qa-1398 is not covered by qa-154: latexReferenceTarget still strips `%` (src/lib/latex.ts:308), so the exported \cite key differs from the .bib key.
- WIP: 3 newest branches (qa-518, qa-514, qa-509) merged, tips are item commits, no wip. Tree still dirty: src/editor/EditorSurface.tsx + untracked commentReveal.ts/.test.ts.
- Human: commit or discard that refactor (loop has idled on it since 02:14, no gate run covers main). Also tables explore exited 124 twice (2026-11-29T18:21, 2026-12-02T02:14) — explore agent timing out.

## 2026-12-02T03:16Z
- Merges checked: 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document", d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target", bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka". No test/assertion removed, qa/smoke.mjs untouched, grep for the new messages ("complete link address", "comment-highlight-active") in smoke.mjs: no hits.
- qa-514 (185da9a) real: completeLinkAddress in src/lib/latex.ts plus 14 new asserts in latex.test.ts.
- qa-509 (a99ddde) is test-only: MathDialog.tsx was already fixed by 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable". Merge fixes nothing new; item already superseded, no override.
- qa-518 (730a8b4) still defective at zoom != 100% (screen-pixel rect deltas added to scroller.scrollTop, src/editor/EditorSurface.tsx:1109, while .paper-sheet is transform: scale(var(--editor-zoom)), src/styles.css:1168). Correct code sits only in untracked src/editor/commentReveal.ts (4/4 tests pass, re-ran); the uncommitted EditorSurface.tsx already wires to it. Left qa-518 open — the 03:11 requeue is still right.
- Gate: qa/report.json ok=true, 39/39 steps, 0 failures, finishedAt 03:14:11Z. Step count did not drop.
- Queue: 129 open, 0 exact-title duplicates (no pair above 0.72 similarity either), 0 open ids/titles in `git log --oneline -50` except qa-518 (open on purpose). Only qa-518 carries an `attempts` key; the other 128 have none, so the attempts>=2 rule can never fire — harness gap, not an item.
- WIP: 3 newest branches (qa-518, qa-514, qa-509) are all merged into main; tips are item commits, no wip commit.
- Human: the finished comment-reveal refactor has been uncommitted since 02:14 (src/editor/EditorSurface.tsx + untracked commentReveal.ts/.test.ts); every cycle logs "WORK IN PROGRESS outside qa/" and idles, and no gate result covers main. Commit or discard it.

## 2026-12-02T03:39Z
- Re-checked the 3 newest merges (no newer merge exists): 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document", d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target", bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka". Same verdicts as 03:16, nothing new to flag.
- qa-514 (185da9a) sound: real source fix plus 14 new asserts; no test or smoke.mjs line removed.
- qa-509 (a99ddde) still test-only (src/components/MathDialog.test.tsx, zero source lines); the behavior was already fixed by 0176362 "qa-456: ..." and the item is already superseded, so no override.
- qa-518 (730a8b4) still the wrong fix at zoom != 100%: getBoundingClientRect deltas added to scroller.scrollTop (src/editor/EditorSurface.tsx) with .paper-sheet at transform: scale(var(--editor-zoom)). Corrected code is still only in untracked src/editor/commentReveal.ts; qa-518 stays open.
- Gate: qa/report.json ok=true, 39/39 steps, 0 failures, finishedAt 03:37:29Z — count did not drop.
- Queue: 135 open, no exact-title duplicates, no near-duplicates, no open item with attempts>=2. qa-518 is the only open id in `git log --oneline -50`; left open deliberately.
- WIP: no unmerged qa/* branch except qa/damaged-by-rust-tests ("base"). The dirty tree is still src/editor/EditorSurface.tsx + untracked commentReveal.ts/.test.ts, so the loop keeps idling.
- No overrides queued.
- Human: commit or discard that comment-reveal refactor — it has been uncommitted since 02:14 and is the only thing stopping the loop.

## 2026-12-02T03:56Z
- Merges: 3b3f599 "merge qa-518: ...", d5a3630 "merge qa-514: ...", bf3a936 "merge qa-509: ...". qa-514 real fix + new asserts (latex.test.ts); no test, assertion or smoke.mjs line removed; new UI strings absent from smoke.mjs.
- bf3a936/a99ddde (qa-509) is test-only: MathDialog already fixed by 0176362 "qa-456: ..."; I ran MathDialog.test.tsx, 2/2 pass with zero source change, so the merge proves nothing about a bug. Process flag, not a requeue (qa-509 already superseded).
- qa-518 (730a8b4) still over-scrolls at zoom != 100% (screen-px rect deltas into scrollTop, src/editor/EditorSurface.tsx; .paper-sheet scaled at src/styles.css:1168); correct code remains untracked src/editor/commentReveal.ts (4/4 pass, tsc -b clean), uncommitted since 02:14. qa-518 stays open; loop still idles on the dirty tree.
- Gate: qa/report.json ok=true, 39/39 steps, finishedAt 03:54:16Z — no drop.
- Queue: 140 open, no exact-title duplicates, no attempts>=2. But the two newest explores re-filed 8 already-open defects under new wording; queued supersede for qa-1402/1403/1404/1405/1407/1408/1409/1410 against qa-1077/742/1096/712/774/720/637/1307 (each pair checked in backlog why/hint text).
- Possible same root, not superseded: qa-1400 (reject two changes duplicates text) vs qa-1234 (reject all deletes the word) — different symptoms; human decides.
- WIP: 3 newest branches all merged, no wip tip. Human: commit or discard the comment-reveal refactor.

## 2026-12-02T04:24Z
- Same three merges as 03:56Z (nothing merged since). 730a8b4 qa-518 adds mark+reveal but no regression test, and its scroll maths mixes screen rects with scrollTop while .paper-sheet is `transform: scale(var(--editor-zoom))` (src/styles.css:1168), so it is wrong at any zoom != 100% — qa-518 is already open with that note, left alone. 185da9a qa-514 is a real fix plus new assertions in src/lib/latex.test.ts (nothing removed). a99ddde qa-509 stays test-only; 0176362 "qa-456: Valid math containing the literal text "katex-error"..." already fixed it, qa-509 already superseded.
- No commit touches qa/smoke.mjs, no assertion deleted, and `comment-highlight-active` appears nowhere in the gate. EditorSurface has one call site, both new props passed.
- Gate: qa/report.json ok=true, 39 steps, finishedAt 04:20:42Z — no drop. Its medium observation "source view toggle did not reveal an editable LaTeX surface" matches no backlog item.
- Queue: 133 open, no exact-title duplicates, no attempts>=2 open, no open title in `git log --oneline -50` except qa-518 (its own merge, correctly reopened).
- qa-1411 arrived from the long-document explore that exited 124; the entry itself names a concrete repro and expected/actual, and duplicates nothing open.
- WIP: src/editor/EditorSurface.tsx modified plus untracked src/editor/commentReveal.ts/.test.ts have blocked the loop since 03:35Z. They are the supersede of the qa-518 fix; reverting the scroll maths to `scrollIntoView({block:"center"})`. Human: commit, stash or discard — the loop will idle until one happens.
- No overrides queued (requeue.json -> []).

## 2026-12-02T05:50Z
- Merges 3b3f599 "merge qa-518: ...", d5a3630 "merge qa-514: ...", bf3a936 "merge qa-509: ..." — unchanged since 04:24Z; no commit touches qa/smoke.mjs, no assertion deleted, no UI copy bent to a gate string.
- 185da9a qa-514: real fix (completeLinkAddress in src/lib/latex.ts) + new asserts; I re-checked its cases against the code, "not a url" / "https://" / "ftp://" all yield null.
- a99ddde qa-509: test-only; defect was already fixed by 0176362 "qa-456: Valid math containing the literal text "katex-error" ..." (latexHasError uses throwOnError, not an HTML substring). I ran MathDialog.test.tsx: 2/2 pass. qa-509 already superseded, no action.
- qa-518 (730a8b4) still over-scrolls at zoom != 100%: screen-pixel rect delta added to scrollTop while .paper-sheet is `transform: scale(var(--editor-zoom))` (src/styles.css:1168). Correct version still untracked (src/editor/commentReveal.ts). Already open with that note; not requeued.
- Gate: qa/report.json ok=true, 39/39 steps, finishedAt 04:44:49Z — no drop.
- Queue: 137 open, no exact-title duplicates, no open item with attempts>=2. New from the 04:44Z persistence explore, 3 refiles superseded: qa-1412→qa-1276, qa-1413→qa-1077, qa-1415→qa-562 (hints compared case by case, same repro and same root cause).
- qa-1414 (reload persists the temporary https:// link placeholder) kept open: related to but not fixed by qa-514; human can decide whether to merge them.
- WIP: 3 newest branches all end on their fix commit, none unmerged/wip. Still blocking: modified src/editor/EditorSurface.tsx plus untracked src/editor/commentReveal.ts/.test.ts keep the loop idling since 03:41Z. Human: commit, stash or discard.

## 2026-12-02T05:13Z
- Merges unchanged again: 3b3f599 "merge qa-518: ...", d5a3630 "merge qa-514: ...", bf3a936 "merge qa-509: ...". Nothing touches qa/smoke.mjs, no assertion removed, no UI copy bent to a gate string.
- qa-518 (730a8b4) is a real but incomplete fix: it marks the range and scrolls, but adds screen-pixel rect deltas to scrollTop while .paper-sheet is `transform: scale(var(--editor-zoom))` (src/styles.css:1168), so it overshoots at any zoom != 100%; no regression test added. Left open with that note, not requeued.
- qa-514 (185da9a) fine: completeLinkAddress in src/lib/latex.ts plus new asserts in src/lib/latex.test.ts, nothing weakened.
- qa-509 (a99ddde) test-only; defect already fixed by 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable". I ran MathDialog.test.tsx: 2/2 pass. Already superseded.
- Gate: qa/report.json ok=true, 39/39 steps, finishedAt 04:51:06Z, no failures — no drop.
- Queue: 134 open, no exact or high-similarity duplicate titles, no attempts>=2, only qa-518's title in `git log --oneline -50` and it is correctly reopened.
- Human: (a) commit, stash or discard the comment-reveal WIP; (b) 821 of 1,415 backlog items exist only in the uncommitted qa/backlog.json (HEAD has 594) — a stray checkout would drop the queue.
- No overrides queued (requeue.json -> []).

## 2026-12-02T05:19Z
- Re-checked the three newest merges at 3b3f599 "merge qa-518: ...", d5a3630 "merge qa-514: ...", bf3a936 "merge qa-509: ...": no qa/smoke.mjs change, no deleted assertion, no gate-string copy edit.
- qa-518 (730a8b4) confirmed incomplete: the new effect adds `box.top - viewport.top` (transform-scaled screen px) straight to `scroller.scrollTop`, while the same file divides rect deltas by `zoom` (src/editor/EditorSurface.tsx:320,359) because `.paper-sheet` is `transform: scale(var(--editor-zoom))` (src/styles.css:1168). Reveal mis-scrolls at any zoom != 100%. No regression test in the merge. Left open, as the 05:13Z entry judged.
- qa-509 (a99ddde) still test-only; main already fixed it at 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable". MathDialog.test.tsx 2/2 passes on unmodified code; item stays superseded.
- qa-514 (185da9a) real src fix (`completeLinkAddress` in src/lib/latex.ts) plus added asserts, nothing weakened. Its bare-email side effect is already tracked by open qa-1231.
- Gate: qa/report.json ok=true, 39 steps, failures [], all ok. No drop.
- Queue: 138 open; no exact duplicate open titles, no attempts>=2; only qa-518's title appears in `git log --oneline -50`, and it is deliberately open. No overrides.
- WIP unchanged and still stalling the loop since 04:20Z: M src/editor/EditorSurface.tsx plus untracked src/editor/commentReveal.ts / .test.ts (the uncommitted qa-518 refactor; its 4 tests pass). Not mine to commit; human must commit, stash or discard.
- Human: also decide whether the reveal-at-zoom defect needs its own backlog item; the loop cannot file one.

## 2026-12-02T05:45Z
- Merges 3b3f599 "merge qa-518: Clicking a comment thread...", d5a3630 "merge qa-514: Add link accepts an address with no host...", bf3a936 "merge qa-509: Math dialog rejects the valid formula..." re-read with their backlog diffs: no qa/smoke.mjs change, no assertion deleted, no UI copy bent to a gate string. Same verdicts as 05:13Z/05:19Z.
- bf3a936 ships no src/ change, only src/components/MathDialog.test.tsx; that test passes 2/2 against code already fixed by 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable". Message/diff mismatch; already superseded.
- qa-518 (3b3f599) is still the one real merge defect: rect deltas (screen px) added to a transform-scaled scrollTop. Its zoom-safe rewrite is exactly the uncommitted src/editor/commentReveal.ts work.
- Loop stall: the WIP first appears at 2026-11-29T18:21:34Z in qa/LOG.md ("WORK IN PROGRESS outside qa/ (3 file(s))") and no fix has landed after 3b3f599 (Nov 29). qa/cycle.py:307 returns "busy" for any non-qa dirty file, so every cycle idles.
- Gate: qa/report.json ok=true, 39 steps, failures [] — no check dropped.
- Queue: 139 open, none with attempts>=2, no exact-title duplicates. Five tester re-files imported 05:14Z repeat older open items and are queued superseded: qa-1414->qa-759, qa-1416->qa-1307, qa-1417->qa-660, qa-1418->qa-661, qa-1419->qa-1030.
- Newest branches qa-518/514/509 end on fix commits (no wip) and are merged into main.
- Human: commit the commentReveal work as qa-518's zoom fix, or stash/discard it to unblock the loop — no fix has merged for ~2.5 days. Also decide qa-1401 vs qa-623 and qa-1406 vs qa-718 (likely dupes, not queued: the older item is broader/lower severity).

## 2026-12-02T06:12Z
- Re-read the three newest merges: 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document", d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target", bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka". No qa/smoke.mjs edit, no deleted assertion (only 3c6d32a's 1-line test import change), no UI copy bent to a gate string.
- bf3a936 still ships only MathDialog.test.tsx (2/2 pass against code fixed earlier by 0176362 qa-456); already superseded. Verdicts unchanged from 05:19Z/05:45Z.
- qa-518 remains the one real merge defect: the effect at src/editor/EditorSurface.tsx adds transform-scaled screen-px deltas to scroller.scrollTop while the same file divides rect deltas by zoom (:320, :359) and zoom runs 70-150 (src/App.tsx:2658). Left `open` on purpose; the zoom-safe rewrite is still the untracked src/editor/commentReveal.ts.
- Gate: qa/report.json ok=true, 39/39 steps, failures [] — no check silently dropped.
- Queue: 135 open; 0 exact-title duplicates among open, 0 items with attempts>=2 (134 carry no attempts field), and no open title other than qa-518's appears in `git log --oneline -50`. Recent imports qa-1414/1416/1417/1418/1419 are already superseded by the 05:45Z requeue; qa-1411, qa-1420, qa-1421, qa-1310, qa-1386 do not duplicate any open item.
- qa-1310 (page break at start of a list item) and qa-1386 (contents at start of a list) are not duplicates of done qa-533 nor of merged qa-578: the list branch is pageBreak-only (:437) and the new at-start branch is heading-only (:484), so both reproduce independently. No override.
- Branches qa/qa-518-*, qa-qa-514-*, qa/qa-509-* end on their fix commits, not wip; all merged.
- Unchanged human item: commit/stash/discard the commentReveal WIP, or no fix can merge — the last merge is 3b3f599 (Nov 29) and qa/LOG.md has idled on "WORK IN PROGRESS outside qa/ (3 file(s))" every cycle since.
- No overrides queued (requeue.json -> []).

## 2026-12-02T22:50Z
- Re-read the three newest merges: 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document", d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target", bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka". No qa/smoke.mjs or latex.test.ts assertion removed, no UI copy bent to a gate string.
- bf3a936 still carries only src/components/MathDialog.test.tsx, no src/ change; the behaviour it tests was fixed earlier by 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable". qa-509 is already superseded in the backlog, so no new override.
- qa-518 stays open (its backlog note records that merged fix 3b3f599 over-scrolls at zoom != 100%); title is in log -50 but superseding it would hide a live defect. No override.
- Gate: qa/report.json ok=true, 39/39 steps, failures [] — no check dropped.
- Queue: 137 open; 0 exact-title duplicates, 0 open items with attempts>=2, and no open title other than qa-518's appears in `git log --oneline -50`.
- Newest branches qa/qa-518-*, qa/qa-514-*, qa/qa-509-* end on fix commits (no wip) and are all merged.
- Stall unchanged: last merge is 3b3f599 (Nov 29). The 3-file WIP outside qa/ is the zoom rewrite — modified src/editor/EditorSurface.tsx plus untracked src/editor/commentReveal.ts and commentReveal.test.ts — and qa/LOG.md still logs "WORK IN PROGRESS outside qa/" every cycle.
- Human: commit, stash or discard that WIP so the loop can merge again; no fix has landed for ~3 days. requeue.json -> [].

## 2026-12-02T23:13Z
- Merges read: 3b3f599 "merge qa-518: ..." (with 730a8b4), d5a3630 "merge qa-514: ..." (185da9a), bf3a936 "merge qa-509: ..." (a99ddde), 3c6d32a "merge qa-508: ..." (daa4cac). No test/assertion removed, qa/smoke.mjs untouched by all four, no UI copy bent to a gate string.
- qa-518's merged fix is wrong: 730a8b4 adds getBoundingClientRect deltas to scroller.scrollTop, but .paper-sheet carries transform: scale(var(--editor-zoom)) (src/styles.css:1168), so it over-scrolls at zoom != 100%. Already captured in qa-518's open note; qa-518 stays open, no override.
- bf3a936 (qa-509) still adds only src/components/MathDialog.test.tsx, no src/ change; behaviour fixed earlier by 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable". qa-509 already superseded; nothing to queue.
- Gate: qa/report.json ok=true, 39/39 steps, failures [], 0 console errors — no check dropped.
- Queue: 1427 items, 141 open; 0 exact-title duplicate groups among open, 0 open items with attempts>=2. Only qa-518's title also appears in `git log --oneline -50`, and it is a live defect (see above), so keep it open.
- Branches: the 3 newest qa/* branches end on fix commits, not wip, and are merged. Only unmerged qa branch is qa/damaged-by-rust-tests (f26a37c "base", author "Merge Tester"), a harness fixture — left alone.
- Gate observation mismatch: report.json still observes "source view toggle did not reveal an editable LaTeX surface" and "keyboard shortcut \"Tab indent\" has no visible effect", both of which qa-115 and qa-146 mark done — explorer should refile rather than the ids being reopened blind.
- Human: the loop has merged nothing since 3b3f599 (Nov 29) and idles on the 3-file WIP (modified src/editor/EditorSurface.tsx + untracked src/editor/commentReveal.ts, commentReveal.test.ts) — commit, stash or discard it. requeue.json -> [].

## 2026-12-02T23:28Z
- Merges re-read, unchanged since the previous pass: 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" (730a8b4), d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target" (185da9a), bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} ..." (a99ddde). qa/smoke.mjs untouched by all three, no assertion deleted; qa-514 adds a real test for completeLinkAddress, qa-518 adds none.
- bf3a936 is still test-only (src/components/MathDialog.test.tsx); the behaviour was fixed earlier by 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable". qa-509 is already superseded, so nothing to queue.
- Gate: qa/report.json ok=true, 39/39 steps, failures [], consoleErrors [] — no check dropped.
- Queue: 141 open of 1427; 0 duplicate titles, 0 open items with attempts>=2, max attempts on open is 1. Only qa-518's title also appears in `git log --oneline -50`, and it is a live defect (merged fix over-scrolls at zoom != 100%), so it stays open.
- Branches qa/qa-518-*, qa/qa-514-*, qa/qa-509-* end on their fix commit and are all merged; no wip leftovers.
- Stall continues: newest merge is 3b3f599 (Nov 29 19:00); qa/LOG.md has logged "WORK IN PROGRESS outside qa/ (3 file(s)) — idling" for every cycle since.
- Checked the WIP rather than assuming it is debris: modified src/editor/EditorSurface.tsx plus untracked src/editor/commentReveal.ts and commentReveal.test.ts are the finished zoom fix (scrollIntoView replaces the scale-wrong scrollTop arithmetic). jsdom is a devDependency and `npx vitest run src/editor/commentReveal.test.ts` passes 4/4.
- Human: only a human can unblock the loop — commit that 3-file change set (it closes qa-518) or discard it; no fix can merge until the tree is clean. requeue.json -> [].

## 2026-12-03T15:01Z
- Merges: 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" (730a8b4), d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target" (185da9a), bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka" (a99ddde). smoke.mjs and latex.test.ts untouched except qa-514 adding a real completeLinkAddress test; no assertion removed, no copy changed to match the gate.
- bf3a936 is still test-only (src/components/MathDialog.test.tsx) because 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable" fixed it first; test passes, qa-509 already superseded, nothing to queue.
- Gate: qa/report.json ok=true, 39/39 steps, failures [], consoleErrors [] — no check dropped. The 2026-12-03T14:31:31Z SMOKE RED was a browser-closed timeout in the harness, not an app failure.
- Queue: 141 open of 1427; no exact-title duplicates, no open item with attempts>=2. New: qa-1424 repeats qa-601 (same equation-block repro) and qa-1423 repeats qa-1211 (same header-table repro), both filed after the last pass and missed by exact-title de-dupe.
- qa-518's own record is right: the merged 730a8b4 scrolls by getBoundingClientRect deltas while .paper-sheet is transform: scale(var(--editor-zoom)) (src/styles.css:1168), so it over-scrolls at any zoom != 100%; it stays open.
- Branches qa/qa-518-*, qa/qa-514-*, qa/qa-509-* are merged and end on their fix commit, no wip leftovers.
- Overrides: qa-1424 -> superseded (of qa-601), qa-1423 -> superseded (of qa-1211); both keep the older id.
- Human: the loop is still stalled — no merge since 3b3f599, 3-file WIP (modified src/editor/EditorSurface.tsx, untracked src/editor/commentReveal.ts + .test.ts) idling since 2026-11-29T18:21. I verified it typechecks (`npx tsc -b` exit 0) and commentReveal.test.ts + latex.test.ts pass 166/166; commit it to close qa-518 or discard it.

## 2026-12-03T15:29Z
- Merges, 3 newest: 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" (730a8b4) is the intended reveal but scrolls by getBoundingClientRect deltas under a zoom transform, so qa-518 stays open with exactly that note; d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target" (185da9a) is genuine (completeLinkAddress + real test); bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka" (a99ddde) is test-only because 0176362 fixed it first — test passes 2/2, nothing to do.
- Gate: qa/report.json ok=true, 39/39 steps, failures [], consoleErrors [] — no check dropped.
- Queue: 146 open of 1434; no exact-title duplicates, no open item with attempts>=2 (max 1). The 15:02 tester import added exactly 7 items (qa-1428..qa-1434) and all 7 repeat already-open defects; 9 older duplicates were also unfiled.
- Overrides queued, all kept-oldest: 1428/1400/1234 -> qa-1095, 1429 -> qa-710, 1430/1401 -> qa-623, 1431 -> qa-1077, 1432 -> qa-1096, 1433 -> qa-1070, 1434 -> qa-712, 1421 -> qa-1389, 1422 -> qa-1394, 1425 -> qa-1135, 1426 -> qa-719, 1427 -> qa-586, 1406 -> qa-718.
- Branches qa/qa-518-*, qa/qa-514-*, qa/qa-509-* are merged and end on their fix commit; no wip leftovers.
- WIP unchanged: modified src/editor/EditorSurface.tsx plus untracked src/editor/commentReveal.ts/.test.ts are the finished zoom fix (scrollIntoView); commentReveal.test.ts 4/4 pass. Every cycle since 2026-11-29T18:21 logs "WORK IN PROGRESS outside qa/ (3 file(s)) — idling", so nothing can merge.
- Human: commit or discard that 3-file WIP (it closes qa-518); the loop cannot run a fix cycle until the tree is clean.

## 2026-12-03T15:50Z
- Merges diffed against first parent: 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document" (730a8b4), d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target" (185da9a), bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka" (a99ddde). qa/smoke.mjs untouched; no assertion deleted; no copy bent to a gate string (grep of smoke.mjs for the new messages: no hit).
- qa-514 is genuine (completeLinkAddress + test that really fails on the old code). bf3a936 remains test-only: behaviour was fixed earlier by 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable"; test passes 2/2, qa-509 already superseded.
- Gate: qa/report.json ok=true, 39/39 steps, failures [], consoleErrors [] — no check dropped.
- Queue: 137 open of 1441; 0 exact-title duplicate groups, 0 open items with attempts>=2 (max 1, qa-518). Only qa-518's title also appears in `git log --oneline -50`, and that is a live defect, so it stays open.
- New items qa-1435..qa-1441 all repeat older open defects; overrides queued keeping the oldest id: 1435->718, 1436->774, 1437->637, 1438->719, 1439->720, 1440->1307, 1441->649.
- qa-665 (two page breaks before the bibliography) is probably already fixed by bb261e4 "qa-577: Two consecutive page breaks in the middle of the document lose the blank page in the PDF", whose followedByPageBreak() inserts \mbox{} between adjacent breaks; left open for a human to confirm rather than risk hiding a live defect.
- Branches qa/qa-518-*, qa/qa-514-*, qa/qa-509-* are merged and end on their fix commit; no wip leftovers.
- WIP unchanged: modified src/editor/EditorSurface.tsx (+6/-19, scrollIntoView) plus untracked src/editor/commentReveal.ts/.test.ts; commentReveal.test.ts passes 4/4. qa/LOG.md still logs "WORK IN PROGRESS outside qa/ (3 file(s)) — idling".
- Human: commit or discard that 3-file WIP (it closes qa-518) — no merge since 3b3f599 (Nov 29). requeue.json has the 7 supersedes above.

## 2026-12-03T16:02Z
- No merge since 3b3f599 (Nov 29), so the three newest merges are the same ones 15:50 diffed; re-verified against first parents, qa/smoke.mjs untouched in all three.
- 3b3f599 "merge qa-518: ..." (730a8b4) does address its item, but its scroll maths adds a screen-pixel delta to scroller.scrollTop while .paper-sheet is transform: scale(var(--editor-zoom)) (src/styles.css:1168), so it only lands correctly at 100% zoom. No regression test was added. Correct version is the untracked src/editor/commentReveal.ts (scrollIntoView); qa-518 is already open with doneAt set, left open.
- bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} ..." remains test-only; src/components/MathDialog.tsx was last changed by 0176362 "qa-456: Valid math ...". Ran the new test: 2/2 pass, so qa-509 is a duplicate, already marked superseded — nothing left to queue.
- d5a3630 "merge qa-514: Add link accepts an address with no host ..." is genuine: completeLinkAddress + a test that asserts the null cases. No assertion removed.
- Gate: qa/report.json ok=true, 39/39 steps, failures [] — no check dropped. Queue: 130 open, 0 exact-title duplicate groups, 0 open items with attempts>=2. Only qa-518's title appears in `git log --oneline -50`, and it is a live defect.
- Branches qa/qa-518-*, qa/qa-514-*, qa/qa-509-* are merged and end on fix commits, no wip. Stray unmerged branch qa/damaged-by-rust-tests at f26a37c "base" is not a backlog item; left alone.
- requeue.json written as [] — the one actionable defect (qa-509 duplicate) was already applied, and repeating it would be a no-op.
- Human: the loop is still idle on the same 3 uncommitted files (EditorSurface.tsx, commentReveal.ts, commentReveal.test.ts). Commit them to close the qa-518 zoom defect or discard them; until then no fix cycle runs.

## 2026-12-03T16:29Z
- No merge since 3b3f599 (Nov 29); re-diffed the 3 newest against their fix commits: 730a8b4 "qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document", 185da9a "qa-514: Add link accepts an address with no host and writes a dead PDF link target", a99ddde "qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka". qa/smoke.mjs untouched by all three; no assertion deleted or weakened; qa-514's new error copy is not matched by the gate (grep: only src/App.tsx and qa/probes).
- 3b3f599/730a8b4 does address qa-518 but adds a screen-pixel delta to scroller.scrollTop while .paper-sheet is transform: scale(var(--editor-zoom)) (src/styles.css:1168), so it lands only at 100% zoom; no test. qa-518 correctly stays open (already has that note).
- a99ddde is test-only: behaviour came from 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable"; qa-509 already superseded, nothing to queue.
- Gate: qa/report.json ok=true, 39/39 steps, failures [], consoleErrors [] — no check dropped.
- Queue: 133 open of 1444, 0 exact-title duplicate groups, 0 open items with attempts>=2 (max 1, qa-518).
- The 16:26 keyboard explore filed qa-1442/1443/1444, all re-imports of open defects (qa-1440 was already superseded into qa-1307 an hour earlier). Overrides queued, oldest kept: 1442->1307, 1443->660, 1444->661.
- Branches qa/qa-518-*, qa/qa-514-*, qa/qa-509-* end on their fix commits and are merged; no wip tips. Only qa-518's title appears in `git log --oneline -50`, and it is a live defect.
- WIP unchanged: modified src/editor/EditorSurface.tsx plus untracked src/editor/commentReveal.ts/.test.ts (the scrollIntoView zoom fix); qa/LOG.md still logs "WORK IN PROGRESS outside qa/ (3 file(s)) — idling".
- Human: commit or discard that 3-file WIP (closes qa-518) — the loop cannot merge until the tree is clean. Also unresolved from 15:50: qa-665 (two breaks before the bibliography) is probably fixed by bb261e4 "qa-577: Two consecutive page breaks in the middle of the document lose the blank page in the PDF"; left open rather than risk hiding a live defect.

## 2026-12-03T16:34Z
- No merge since 3b3f599 (Nov 29); re-diffed the same 3 newest against their first parents: 3b3f599 "merge qa-518: ...", d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target", bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka". qa/smoke.mjs untouched; no test or assertion removed in any of the three.
- 3b3f599/730a8b4 ("qa-518: Clicking a comment thread ...") does mark the range, but its reveal adds getBoundingClientRect deltas to scroller.scrollTop while .paper-sheet is transform: scale(var(--editor-zoom)) (src/styles.css:1168), so it only centres at 100% zoom. qa-518 already records this (doneAt set, status open) and the correction sits untracked in src/editor/commentReveal.ts — left open, not superseded.
- a99ddde (qa-509) is test-only; behaviour came from 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable"; qa-509 already superseded.
- 185da9a (qa-514) is a genuine fix: completeLinkAddress plus tests that assert the null cases; error copy change is not matched by the gate.
- Gate: qa/report.json ok=true, 39/39 steps, failures [], consoleErrors [] — no check dropped.
- Queue: 130 open of 1444; 0 exact-title duplicate groups; 0 open items with attempts>=2 (max 1). Only qa-518's title appears in `git log --oneline -50`, and that is the live zoom defect above.
- qa/qa-518-*, qa/qa-514-*, qa/qa-509-* are all merged into main and end on fix commits; no wip tips.
- WIP unchanged: modified src/editor/EditorSurface.tsx plus untracked src/editor/commentReveal.ts/.test.ts; loop still logs "WORK IN PROGRESS outside qa/ (3 file(s)) — leaving the tree alone, idling".
- Human: commit or discard that 3-file WIP so fix cycles resume (it closes the qa-518 zoom defect). Minor: report.json's "source view toggle did not reveal an editable LaTeX surface" observation (evidence null, from a heuristic /source|split|visual/ click) conflicts with the passing View > LaTeX step; if reproducible it needs a real gate, but I did not reproduce it.
- requeue.json written as [] — no override was justified this pass.

## 2026-12-03T17:02Z
- No merge since Nov 29: `git log --oneline --since=2026-11-30` is empty, so the three newest are still 3b3f599 "merge qa-518: ...", d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target", bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} ...". Re-diffed all three; qa/smoke.mjs untouched, no test or assertion removed.
- 3b3f599/730a8b4 ("qa-518: Clicking a comment thread ...") still ships the wrong scroll: it adds getBoundingClientRect deltas to scroller.scrollTop while .paper-sheet is transform: scale(var(--editor-zoom)) (src/styles.css:1168), so it centres only at 100% zoom. qa-518 is already open with that note and attempts 1, so it is retried; left alone.
- a99ddde (qa-509) remains test-only; behaviour came from 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable". Already superseded with that note. 185da9a (qa-514) is genuine: completeLinkAddress + tests, no copy matched by the gate.
- Gate: qa/report.json ok=true, 39/39 steps, failures=[], consoleErrors=[] — no check dropped. The medium "source view toggle did not reveal an editable LaTeX surface" observation still contradicts the passing "source view shows the LaTeX textarea" step (evidence null).
- Queue: 130 open of 1444; 0 exact-title duplicate groups; 0 byte-identical `why` groups; 0 open items with attempts>=2 (max 1, qa-518). qa-1386/qa-665/qa-761/qa-832 merely resemble merged subjects and are distinct defects — qa-665 in particular survives bb261e4 because the filler still skips trailing breaks when a bibliography exists.
- Branches qa/qa-518-*, qa/qa-514-*, qa/qa-509-* all merged, tips are fix commits, no wip tips.
- EXPLORE is dead, not just idle: today 14:56, 15:23, 16:56 exit 124 (qa/LOG.md), 0 items each; ~2 days of exit-124 explores.
- Human must decide: the same 3 uncommitted files have pinned the loop for ~4 days — M src/editor/EditorSurface.tsx, ?? src/editor/commentReveal.ts, ?? src/editor/commentReveal.test.ts (the zoom-correct scrollIntoView version of qa-518). Commit or discard; also fix the explore timeout, or nothing new is found.
- requeue.json written as [] — no override was justified this pass.

## 2026-12-03T17:26Z
- No merge since Nov 29; the three newest are still 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document", d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target", bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} ...". Re-diffed against src/ and qa/smoke.mjs: no test or assertion removed, no gate copy matched.
- 3b3f599/730a8b4 still ships the zoom-wrong reveal: getBoundingClientRect deltas added to scroller.scrollTop while .paper-sheet is transform: scale(var(--editor-zoom)) (src/styles.css:1168), so it only centres at 100% zoom. qa-518 is already open with that note; left open, not superseded.
- 185da9a (qa-514) is genuine: completeLinkAddress plus a test asserting the null cases. a99ddde (qa-509) is test-only; behaviour came from 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable" and qa-509 is already superseded.
- Gate: qa/report.json ok=true, 39/39 steps, failures=[], consoleErrors=[] — no check dropped.
- Queue: 138 open of 1452; 0 exact-title duplicate groups; 0 open items with attempts>=2; only qa-518 is title-present in `git log --oneline -50` and it is live, so no override.
- The 17:22 lists explore re-filed three already-open defects under new ids with identical repros: qa-1447 dup of qa-1388, qa-1449 dup of qa-1390, qa-1446 dup of qa-1391. Queued as superseded, oldest kept; 3 overrides in qa/requeue.json.
- Branches qa/qa-518-*, qa/qa-514-*, qa/qa-509-* are merged into main and end on fix commits; no wip tips.
- WIP unchanged: M src/editor/EditorSurface.tsx, ?? src/editor/commentReveal.ts, ?? src/editor/commentReveal.test.ts (the scrollIntoView zoom fix); qa/LOG.md still logs "WORK IN PROGRESS outside qa/ (3 file(s)) — leaving the tree alone, idling".
- Human must decide: commit or discard those 3 files (it closes the qa-518 zoom defect) or the loop keeps idling. Also the 16:56 insert-media explore exited 124 yet its 3 findings (qa-1450-1452) were imported at 17:23 — the timeout drops the explore summary, not the findings.

## 2026-12-03T17:43Z
- No new merges since Nov 29; re-diffed 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document", d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target", bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} ...". qa/smoke.mjs untouched, no test or assertion removed, no UI copy matched to a gate string.
- 3b3f599/730a8b4 still over-scrolls off-centre at zoom != 100% (scrollTop += getBoundingClientRect delta while .paper-sheet is scale(var(--editor-zoom)), src/styles.css:1168); qa-518 is already open with that note, left as is.
- a99ddde (qa-509) is test-only; behaviour predates it in 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable" and qa-509 is already superseded. 185da9a (qa-514) is a real fix with its own tests.
- Gate: qa/report.json ok=true, 39/39 steps, failures=[], consoleErrors=[] — no check silently dropped.
- Queue: 137 open of 1454. New re-filed duplicates from the 17:23 and 17:39 explores queued superseded: qa-1445 -> qa-1387 (same heading->Bulleted list repro and actual), qa-1453 -> qa-1394 (same Tab/Shift-Tab cell selection), qa-1454 -> qa-1211 (same header-only table, Add column at edge). Oldest kept in each case; 3 overrides written to qa/requeue.json.
- qa-1448 left open: case 1 duplicates qa-1389 but case 2 (Backspace from the paragraph before a list) is a distinct operation; qa-1450/qa-1451 are distinct from qa-1086/qa-664.
- Branches qa/qa-518-*, qa/qa-514-*, qa/qa-509-* are merged into main and end on fix commits; no wip tips.
- Human must decide: the same 3 uncommitted files still pin the loop for ~4 days — M src/editor/EditorSurface.tsx, ?? src/editor/commentReveal.ts, ?? src/editor/commentReveal.test.ts (zoom-correct scrollIntoView version of qa-518). Commit or discard, or no fix cycle runs.
- The medium "source view toggle did not reveal an editable LaTeX surface" observation (evidence null) still contradicts the passing View > LaTeX step; the heuristic /source|split|visual/ click is the likely culprit, not confirmed as an app bug.

## 2026-12-03T18:00Z
- Merges: 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document", d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target", bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} ...". qa/smoke.mjs untouched in all three; no assertion or test removed.
- 730a8b4 (qa-518) remains zoom-wrong: adds getBoundingClientRect deltas to scroller.scrollTop while .paper-sheet is zoom/transform-scaled (src/styles.css:1168). The uncommitted src/editor/commentReveal.ts says the same in its own comment ("rect is in screen pixels while scrollTop is in the scroller's own pixels") and uses scrollIntoView. qa-518 is open, attempts 1, with that note — left alone.
- a99ddde (qa-509) is test-only; behaviour came from 0176362 "qa-456: Valid math containing the literal text "katex-error" is rejected by the dialog as unrenderable". Already superseded with that note. 185da9a (qa-514) is genuine (completeLinkAddress + null-case tests); the new error string is not looked up by the gate.
- Gate: qa/report.json ok=true, 39/39 steps, failures=[], consoleErrors=[] — no check dropped.
- Queue: 137 open of 1457; max attempts on open is 1, so no attempts>=2 retry. New: the 17:58 math explore re-filed three already-open defects — qa-1455 is qa-601, qa-1456 is qa-1135, qa-1457 is qa-1066 (same repro and actual in each pair). Queued all three superseded, oldest kept.
- qa-1450/qa-1451 left open: contents numbering vs outline entry and cell-image width are separate symptoms from qa-1086/qa-664.
- Branches qa/qa-518-*, qa/qa-514-*, qa/qa-509-* are merged into main and end on fix commits; no wip tips.
- WIP unchanged for ~5 days: M src/editor/EditorSurface.tsx, ?? src/editor/commentReveal.ts, ?? src/editor/commentReveal.test.ts; qa/LOG.md still prints "WORK IN PROGRESS outside qa/ (3 file(s)) — leaving the tree alone, idling" every cycle.
- Human must decide: commit or discard those 3 files (they look like the zoom-correct qa-518 fix) or the loop keeps idling through its fix cycles; also the explorer is re-filing known-open defects, which costs a cycle each pass.

## 2026-12-03T18:26Z
- Merges read: 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document", d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target", bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka". No test/assertion removed, qa/smoke.mjs untouched, qa-514's new error copy is not gate-matched.
- 730a8b4 (qa-518) still wrong at zoom != 100%: adds getBoundingClientRect deltas to scroller.scrollTop while .paper-sheet is scale(var(--editor-zoom)) (src/styles.css:1168). qa-518 is open, attempts 1, with that note; left alone.
- a99ddde (qa-509) is test-only; the behaviour predates it in 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable", and qa-509 is already superseded.
- daa4cac (qa-508) changes only Markdown export (src/lib/exporters.ts) and tests; the named LaTeX `\(\)` import path was unchanged (src/lib/latex.ts:1986 already matches empty content), yet the item is marked done while its note still says "the fixer never ran".
- Gate: qa/report.json ok=true, 39/39 steps, failures=[], consoleErrors=[] — no check silently dropped.
- Queue: 139 open of 1462; no exact or case/whitespace-normalized duplicate titles; no open item with attempts >= 2; the only open title in `git log --oneline -50` is qa-518, which was deliberately reopened. No overrides queued; qa/requeue.json is [].
- Branches qa/qa-518-*, qa/qa-514-*, qa/qa-509-* are merged into main and end on fix commits; no wip tips.
- WIP grew: 8 foreign paths now block the loop (M src/App.tsx, src/editor/EditorSurface.tsx, src/editor/extensions.ts, src/lib/latex.ts, src/lib/latex.test.ts, src/styles.css; ?? src/editor/commentReveal.ts, commentReveal.test.ts), plus untracked qa/arxiv-corpus.mjs and qa/arxiv-roundtrip.mjs. src mtimes moved at 18:21-18:23Z while this ran.
- No `START qa-` since qa-518 on 2026-11-29T17:54Z: the loop has idled ~4 days on this WIP. Human must decide whether to commit/split/stash it — the new latex/App changes and arXiv scripts look like active user work, not a qa fix, so cycle.py must not auto-commit them.

## 2026-12-03T18:33Z
- Merges read: 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document", d5a3630 "merge qa-514: Add link accepts an address with no host and writes a dead PDF link target", bf3a936 "merge qa-509: Math dialog rejects the valid formula \text{katex-error} because validation searches the rendered HTML for the string ka". qa/smoke.mjs untouched; no test or assertion removed.
- 540e40e "editor: open real arXiv papers — tolerant parse with raw-LaTeX blocks" adds `import { paintActiveComment, revealCommentMark } from "./commentReveal"` to src/editor/EditorSurface.tsx, but src/editor/commentReveal.ts does not exist at that commit (`git cat-file -e 540e40e:src/editor/commentReveal.ts` fails; 2efb035 adds it). That commit cannot typecheck on its own and no gate covered it.
- 540e40e also buries the zoom-correct qa-518 fix inside an arXiv feature commit, so it is not attributable to qa-518. qa-518 stays open, attempts 1: re-verify against 2efb035's commentReveal.ts, do not fix again.
- 2efb035 "latex: keep natbib citations and \url as written" also commits 2201 qa/LOG.md, 1385 qa/SUPERVISOR.md and 11176 backlog.json lines (stat read): the loop's own bookkeeping rides along in a src feature commit, so a revert of it would take the log with it.
- bf3a936 (qa-509) is test-only (MathDialog.test.tsx, 2 tests, pass); behaviour came from 0176362 "qa-456: Valid math containing the literal text \"katex-error\" is rejected by the dialog as unrenderable", and qa-509 is already superseded.
- 185da9a (qa-514) is genuine: completeLinkAddress plus null-case tests; the new dialog copy appears nowhere in qa/smoke.mjs, so the gate did not drive the wording.
- Gate: qa/report.json ok=true, 39/39 steps, failures=[], consoleErrors=[].
- Queue: 139 open; no open item has attempts>=2; qa-518 is the only open id in a "merge qa-…" subject (deliberately reopened).
- Queued superseded (oldest kept): qa-1459→qa-704, qa-1458→qa-705, qa-1460→qa-1398, qa-1461→qa-761, qa-1462→qa-1094, qa-1448→qa-1389 — identical repro and actual in each pair. qa-1450 vs qa-1086 (contents numbering vs outline entry) and qa-1451 vs qa-664 (linewidth vs natural width) left open: different actuals.
- Branches qa/qa-518-*, qa/qa-514-*, qa/qa-509-* are merged into main and end on fix commits; no wip tips; working tree is clean as of this pass.
- Human: decide what to do about the red commit 540e40e in main history and the qa-518 fix hidden in it (squash or re-attribute); the loop never gated either new commit.

## 2026-12-03T19:55Z
- Merges read: 3fbc4ba "merge qa-1468: Cannot subheading via the UI when rebuilding a real paper (2403.01616v2)", ce1e07b "merge qa-1071: An H1 directly followed by an H2 gets a ~380px page-sized gap and inflates 470 words to 5 half-empty pages", 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document".
- MISMATCH: 3fbc4ba's only src change is the qa-1135 fix (cbf8c87 adds mathSubmitted + closeMathEditor caret placement); there is no subheading/heading-level change. Its qa/rebuild-report.json switches to 2403.02176v1 and shows 8/9 with bold failing — qa-1466's paper, not qa-1468's 2403.01616v2 h3 step. Yet qa-1468 is marked done.
- qa/rebuild-paper.mjs:30-33 only extracts \section/\subsection, so today's driver cannot even produce qa-1468's h3/subsubsection step; a human should re-scope/re-file that item or restore the step.
- ce1e07b's page-gap fix is real, but the branch also merges 4cd7043 "latex: eqnarray, math labels and the ref family" (src/lib/latex.ts) and ec732b9 "editor: the sync toast reports how much was kept as raw LaTeX" into main. 4cd7043 leaves src/lib/latex.test.ts untouched (0 eqnarray/cref/eqref/autoref assertions), against AGENTS.md's round-trip rule.
- 3b3f599 (qa-518) is legitimate at HEAD (commentReveal.ts uses scrollIntoView); no smoke.mjs edit and no deleted file in any of the three merges (`--diff-filter=D` empty). No gate-string copy changes.
- Gate: qa/report.json ok=true, 39/39 steps (unchanged), failures=[], consoleErrors=[]. No check dropped.
- Queue: 139 open; no exact/normalized duplicate titles; no open item with attempts>=2; no open title in `git log --oneline -50`.
- Branches: qa-1468 tip cbf8c87 (merged); qa-1135 tip 7dcfbc7 "qa: bookkeeping before qa-1468" and qa-1466 tip 8c3c43c "qa: bookkeeping before qa-1135" are unmerged but end on bookkeeping, not wip commits (qa-1466 is superseded).
- Override queued: qa-1468 -> open, because the merge named for it fixed qa-1135 instead.
- qa-1135's fix is already in main under 3fbc4ba; the uncommitted selection.ts/selection.test.ts refactor is a better version plus tests, so do not re-fix from scratch.
- WIP pinning the loop: 4 src files (App.tsx, Ribbon.tsx, selection.ts, selection.test.ts). Ribbon.tsx relabels the style menu Title/Heading 1/Heading 2 -> Heading 1/2/3, which looks like the real qa-1468 fix. Human must commit or discard it; no fix cycle runs while it sits there.

## 2026-12-03T19:58Z
- Merges read: 3fbc4ba "merge qa-1468: Cannot subheading via the UI when rebuilding a real paper (2403.01616v2)", ce1e07b "merge qa-1071: An H1 directly followed by an H2 gets a ~380px page-sized gap and inflates 470 words to 5 half-empty pages", 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document". No qa/smoke.mjs or src/lib/latex.test.ts edits; no deleted files.
- 3fbc4ba's only src change is qa-1135's math-cancel fix (cbf8c87: mathSubmitted + closeMathEditor caret placement); no subheading/heading-level UI change. Its qa/rebuild-report.json is 2403.02176v1 (8/9, bold failed), not qa-1468's 2403.01616v2 h3 step. qa-1468 is already open again (LOG 19:54:43), so no second override; keep it open.
- ce1e07b does contain the qa-1071 fix (headingBreakAllowed/gappedBlocks/heading-run keep-with logic in src/editor/EditorSurface.tsx), but the branch also merges 4cd7043 "latex: eqnarray, math labels and the ref family" and ec732b9 "editor: the sync toast reports how much was kept as raw LaTeX" under the qa-1071 label.
- 3b3f599 (qa-518) is legitimate: activeCommentId/commentReveal plus off-screen scroll and .comment-highlight-active; item already done.
- Gate: qa/report.json ok=true, 39/39 steps, failures=[], consoleErrors=[]. No check vanished.
- Queue: 138 open; no exact/normalized duplicate open titles; no open item with attempts>=2; only qa-1468's title appears in `git log --oneline -50` and it must stay open (its merge fixed something else). requeue.json = [].
- Branches: qa-1468 tip cbf8c87 is merged; qa-1135 tip 7dcfbc7 "qa: bookkeeping before qa-1468" and qa-1466 tip 8c3c43c "qa: bookkeeping before qa-1135" end on bookkeeping, not wip (qa-1466 superseded).
- qa-1135 is in_progress but its branch has no mathSubmitted code; the fix reached main only via 3fbc4ba. Human/loop must decide whether to close qa-1135 against 3fbc4ba or re-fix on its own branch.
- WIP pinning the loop: uncommitted src/App.tsx, src/components/Ribbon.tsx and new src/editor/math.ts + math.test.ts. Ribbon relabels the style menu Title/Heading 1/Heading 2 -> Heading 1/2/3, which looks like the real qa-1468 fix; App.tsx moves the math fix into math.ts. Human must commit or discard; no fix cycle runs while it sits there.

## 2026-12-03T20:07Z
- Read merges 3fbc4ba (qa-1468), ce1e07b (qa-1071), 3b3f599 (qa-518); no qa/smoke.mjs, src/lib/latex.test.ts or deleted files in any (`--diff-filter=D` empty).
- 3fbc4ba still contains only the qa-1135 math fix (cbf8c87: mathSubmitted + closeMathEditor), and its qa/rebuild-report.json is 2403.02176v1 8/9 (bold failed), not qa-1468's h3. qa-1468 already open (attempts 1); no second override.
- HEAD qa/rebuild-report.json passes `citation` with detail "offers to add the key from Zotero" (ok=true). Commit 50bde95 (subject "qa: rebuild real papers in the UI, and file what the UI cannot do") added both the warning UI and that acceptance test, so citing a missing key counts as passing without a citation. Harness weakening, not the app being fixed.
- 50bde95 also rewrote the qa-1071 pagination code in src/editor/EditorSurface.tsx directly on main (152 lines) under a "qa:" message, after ce1e07b had merged its own version.
- ce1e07b (as before) carries unrelated ec732b9/4cd7043/2efb035 under the qa-1071 label. 3b3f599 (qa-518) is legitimate.
- Gate: qa/report.json ok=true, 39/39 steps, failures=[], consoleErrors=[]. Observations: 2 (Tab-indent no-op; "source view toggle did not reveal an editable LaTeX surface" — not covered by open qa-1474, which is about caret offset).
- Queue: 138 open; no exact/normalized duplicate titles; no open item with attempts>=2; only qa-1468's title appears in `git log --oneline -50` and must stay open.
- Override queued: qa-1470 -> superseded; same Replace-all-source undo defect as older qa-720, note keeps its wiped-history evidence.
- Branches: qa-1468 tip cbf8c87 merged; qa-1135 tip 7dcfbc7 and qa-1466 tip 8c3c43c are unmerged bookkeeping commits, not wip (qa-1466 already superseded).
- qa/qa-1095 branch (item in_progress) carries bcb6095 "qa: the loop does paper reconstruction and nothing else" — narrows pick() to rebuild work and turns the explorer and supervisor off, plus 63e489e rebuild-driver verbs; neither touches the tracked-deletion bug it is named for. Unmerged, so main is unaffected; human must decide whether a fixer may edit cycle.py/loop.sh.
- Uncommitted qa/rebuild-report.json is a 16-step 14/16 run (subheading and multicite fail) that HEAD's qa/rebuild-paper.mjs cannot produce (9 steps max); no committed driver reproduces it.
- WIP still pins the loop: uncommitted src/App.tsx, src/components/Ribbon.tsx, new src/editor/math.ts + math.test.ts. The Ribbon relabel Title/Heading 1/Heading 2 -> Heading 1/2/3 is qa-1468's real fix; a human must commit or discard before any cycle runs.

## 2026-12-03T20:14Z
- Merges read: 3fbc4ba "merge qa-1468: Cannot subheading via the UI when rebuilding a real paper (2403.01616v2)" (diff via `git diff c17842e cbf8c87`; `git show` hides it), ce1e07b "merge qa-1071: An H1 directly followed by an H2 gets a ~380px page-sized gap and inflates 470 words to 5 half-empty pages", 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document". No qa/smoke.mjs or src/lib/latex.test.ts edits, no deletions, no UI copy matched to a gate string.
- ce1e07b does fix qa-1071 (headingBreakAllowed/gappedBlocks in src/editor/EditorSurface.tsx, 77dd904). 3b3f599 is genuine (activeCommentId/commentReveal, off-screen scroll, .comment-highlight-active).
- 3fbc4ba still carries only qa-1135's math fix from cbf8c87, nothing about subheadings.
- New, not previously reported: qa/rebuild-paper.mjs at HEAD 50bde95 cannot produce qa-1468's repro at all — the recipe regex is \\(section|subsection) with headings.slice(0,2) (max ids h1/h2, no h3/\subsubsection), and its heading step (line 158) presses Control+Alt+1/2, which src/editor/extensions.ts ViewModeShortcuts has claimed for view switching since 7c708fd "qa-212: Ctrl+Alt+1/2/3 change the current block's heading level on their way to switching views" (its test asserts the block is left alone).
- But qa/rebuild-report.json claims 9/9 with h1/h2 ok — a driver version that is not the committed one. So no committed driver reproduces the harness's own evidence for either item.
- Override queued: qa-1468 -> blocked (unreproducible repro + wrong merge); its real fix is the uncommitted Ribbon relabel.
- Gate: qa/report.json ok=true, 39/39 steps, failures=[], consoleErrors=[] — nothing silently dropped.
- Queue: 137 open; no duplicate open titles; no open item with attempts>=2; only qa-1468's title is in `git log --oneline -50`.
- Branches: qa-1468 tip cbf8c87 merged; qa-1135 tip 7dcfbc7 "qa: bookkeeping before qa-1468" and qa-1466 tip 8c3c43c "qa: bookkeeping before qa-1135" are bookkeeping, no fix commit (qa-1135's fix landed on the qa-1468 branch) — neither is a wip commit, neither was merged.
- Human must decide: the loop has been idling since 19:53 on 4 uncommitted files (src/App.tsx, src/components/Ribbon.tsx, new src/editor/math.ts + math.test.ts). Commit or discard them, or no fix cycle will ever run again.

## 2026-12-03T20:22Z
- Checked merges 3fbc4ba ("merge qa-1468: Cannot subheading ... 2403.01616v2"), ce1e07b ("merge qa-1071: An H1 directly followed by an H2 ..."), 3b3f599 ("merge qa-518: Clicking a comment thread ..."). No edits to qa/smoke.mjs or src/lib/latex.test.ts, no deletions, no UI copy aligned to gate strings.
- 3fbc4ba still misattributed: cbf8c87's src/App.tsx hunk is qa-1135's cancel-math fix (mathSubmitted, closeMathEditor caret), nothing about headings; the merge also sets qa-1468 in_progress in backlog while its fix is absent. ce1e07b/3b3f599 address their items (headingBreakAllowed/gappedBlocks; activeCommentId/commentReveal).
- qa-1135 is stranded: status in_progress, its branch tip 7dcfbc7 "qa: bookkeeping before qa-1468" has no src change, its fix sits in main under cbf8c87, and babd184 "qa: the fixer only takes paper-rebuild work" narrows pick() to rebuild:/smoke-fail: sources, so recovery to `open` would never be picked.
- Gate: qa/report.json ok=true, 39/39 steps, failures=[], consoleErrors=[] — nothing dropped since yesterday's 39.
- Queue: 138 open; no duplicate open titles; no open item with attempts>=2; only rebuild: item left is qa-1469 (multicite, high). qa-1071 and qa-518 are done and their code is on main.
- Harness evidence is still weak: HEAD qa/rebuild-report.json (2403.02247v1, 7/7) records the h2 step detail as "\section{LLM Efficiency Chall" (a section, not a subsection), so that step cannot tell heading levels apart.
- Branches: qa-1468 tip cbf8c87 (merged); qa-1135 tip 7dcfbc7 and qa-1466 tip 8c3c43c (superseded) are unmerged bookkeeping, not wip.
- Overrides queued: qa-1468 -> blocked (merge is qa-1135's fix, not a heading fix); qa-1135 -> blocked (fix landed in main under the wrong item; needs UI verification and a manual close).
- Human must decide: (a) close qa-1135 after verifying the cancel-math fix, (b) the uncommitted Ribbon relabel Title/Heading 1/Heading 2 -> Heading 1/2/3 plus src/editor/math.ts is still the only real qa-1468 fix and is unpushed WIP; the loop continues to idle on those 4 files.

## 2026-12-03T20:30Z
- Merges read: 3fbc4ba "merge qa-1468: Cannot subheading via the UI when rebuilding a real paper (2403.01616v2)" (diff via `git diff c17842e cbf8c87`), ce1e07b "merge qa-1071: An H1 directly followed by an H2 gets a ~380px page-sized gap and inflates 470 words to 5 half-empty pages", 3b3f599 "merge qa-518: Clicking a comment thread in the Review panel does not reveal or mark the commented text in the document". No qa/smoke.mjs or src/lib/latex.test.ts edits, no deletions, no UI copy matched to a gate string.
- 3fbc4ba is still the misattributed one: cbf8c87's only src hunk is qa-1135's cancel-math fix (mathSubmitted/closeMathEditor caret), nothing about headings; its tree also shows qa-1468 in_progress while the fix is absent (item is blocked now). ce1e07b (headingBreakAllowed/gappedBlocks, 77dd904) and 3b3f599 (activeCommentId/commentReveal) do address their items.
- Gate: qa/report.json ok=true, 39/39 steps, failures=[], consoleErrors=[] — nothing silently dropped.
- Evidence gap: qa/rebuild-report.json records the h2 step detail as "\section{Main contributions", i.e. qa/rebuild-paper.mjs lines 30-32 picked two \section matches and never exercises \subsection; its level-2 step also presses Control+Alt+2, claimed by ViewModeShortcuts (src/editor/extensions.ts:64-79). No committed driver reproduces qa-1468 — the outside block is still correct.
- Queue: 138 open; no exact duplicate titles; no open item with attempts>=2; only qa-1095 appears in `git log --oneline -50`, and only in bookkeeping subjects ("qa: bookkeeping before qa-1095"), not a fix.
- New stale item: qa-1074 "A hand-written \url{...} is rejected although \href{...}{...} is supported" is already implemented on main by 2efb035 "latex: keep natbib citations and \url as written" (src/lib/latex.ts imports \url around line 2043; latex.test.ts adds the round-trip and drops \url from the reject list). Queued qa-1074 -> done.
- Tester re-filed five existing open items: queued superseded qa-1475 (of qa-1276), qa-1474 (of qa-1307), qa-1473 (of qa-637), qa-1472 (of qa-774), qa-1471 (of qa-718); older/ broader item kept in each pair.
- Branches: qa-1468 tip cbf8c87 (merged); qa-1135 tip 7dcfbc7 "qa: bookkeeping before qa-1468" and qa-1466 tip 8c3c43c "qa: bookkeeping before qa-1135" are bookkeeping, not wip, not merged (qa-1466 is superseded).
- Human must decide: (a) the loop still idles on 4 uncommitted src files — src/App.tsx, src/components/Ribbon.tsx, new src/editor/math.ts + math.test.ts; commit or discard. The math.ts rewrite replaces cbf8c87's qa-1135 caret fix, so verify cancel-then-insert (npm test) before committing. (b) The Ribbon relabel Title/Heading 1/Heading 2 -> Heading 1/2/3 is the real fix for qa-1072 and what makes \subsubsection reachable, not a string for a gate. (c) Re-test qa-649 (50 headings, page-sized padding) against 77dd904 before anyone re-fixes it.

## 2026-12-03T20:35Z
- Checked: merges 3fbc4ba, ce1e07b, 3b3f599; qa/report.json; qa/backlog.json (1475 items, 132 open); tips of qa-1468/qa-1135/qa-1466.
- 3fbc4ba "merge qa-1468: Cannot subheading via the UI when rebuilding a real paper (2403.01616v2)" is still misattributed: cbf8c87's only src hunk is qa-1135's cancel-math fix (mathSubmitted, closeMathEditor caret), nothing about headings.
- New: cbf8c87 also replaces qa/rebuild-report.json with a stale 2403.02176v1 report, bold ok:false, 8/9, regressing the 2403.01616v2 9/9 report that now sits only as an uncommitted worktree change. Nothing in the merge is about subheadings.
- ce1e07b "merge qa-1071: An H1 directly followed by an H2 ..." does carry the fix (77dd904 headingBreakAllowed/gappedBlocks) but also lands two unrelated feature commits, 4cd7043 "latex: eqnarray, math labels and the ref family" and ec732b9 "editor: the sync toast reports how much was kept as raw LaTeX", neither tested nor named by the item.
- 3b3f599 "merge qa-518: Clicking a comment thread ..." matches its item; no merge touches qa/smoke.mjs or src/lib/latex.test.ts, no test lines deleted.
- Gate: qa/report.json ok=true, 39/39 steps, failures=[], consoleErrors=[]. Contradiction inside it: a medium observation says "source view toggle did not reveal an editable LaTeX surface" while step "source view shows the LaTeX textarea" passes — one of the two is evidence of nothing.
- Queue: no exact duplicate open titles, no open item with attempts>=2, no open title in `git log --oneline -50`; qa-1095 appears only in "qa: bookkeeping before qa-1095" (c17842e), not a fix.
- Branches: qa-1468 tip cbf8c87 merged; qa-1135 tip 7dcfbc7 "qa: bookkeeping before qa-1468" and qa-1466 tip 8c3c43c "qa: bookkeeping before qa-1135" are bookkeeping, no wip commit, not merged.
- Overrides: none (requeue.json []). qa-1468 and qa-1135 are already blocked, and the new 3fbc4ba evidence changes nothing about their state.
- Human must decide: 4 uncommitted files (src/App.tsx, src/components/Ribbon.tsx, new src/editor/math.ts + math.test.ts) still stall every cycle; the Ribbon relabel Title/Heading 1/Heading 2 -> Heading 1/2/3 is the only real qa-1468 fix, and the math.ts rewrite replaces cbf8c87's caret fix, so run npm test on cancel-then-insert before committing or discarding.

## 2026-12-03T20:44Z
- Checked: merges 3fbc4ba, ce1e07b, 3b3f599 (`git diff <merge>^1 <merge> -- src/ qa/smoke.mjs src/lib/latex.test.ts`); qa/report.json; 138 open backlog items; tips of qa-1468/qa-1135/qa-1466.
- 3fbc4ba "merge qa-1468: Cannot subheading via the UI when rebuilding a real paper (2403.01616v2)" still carries only cbf8c87's cancel-math hunk (src/App.tsx mathSubmitted + closeMathEditor caret), i.e. qa-1135's fix, no heading change. Its committed qa/rebuild-report.json is a 2403.02176v1 run, 8/9, bold ok:false, with no h3/subheading step at all — the merge proves nothing about its item.
- Root cause of the false "cannot subheading": the committed driver cannot test it. qa/rebuild-paper.mjs:155-162 only presses Control+Alt+1/2 and only looks for \section{ or \subsection{; a level-3 step is impossible. Harness gap, not an app-only defect.
- The app defect is real at HEAD: `git show 3fbc4ba:src/components/Ribbon.tsx` lines 501-504 offer Normal text / Title / Heading 1 / Heading 2, so Heading 3 is unreachable (Control+Alt+3 is Split view). Queued qa-1468 blocked -> open.
- ce1e07b "merge qa-1071: An H1 directly followed by an H2 gets a ~380px page-sized gap ..." does carry 77dd904's fix, but lands two untested unrelated feature commits on main under a layout item: 4cd7043 "latex: eqnarray, math labels and the ref family" and ec732b9 "editor: the sync toast reports how much was kept as raw LaTeX". 4cd7043 changes latex.ts round-trip (eqnarray->align, \eqref/\cref) with zero new cases in src/lib/latex.test.ts (grep count 0), against AGENTS.md's keep-both-directions rule.
- 3b3f599 "merge qa-518: Clicking a comment thread ..." matches its item; no UI copy tuned to a gate string; no merge touches qa/smoke.mjs or deletes test lines.
- Gate: qa/report.json ok=true, 39/39 steps, failures=[], consoleErrors=[] — no check silently dropped.
- Queue: no exact duplicate open titles, no open item with attempts>=2, no open title in `git log --oneline -50` (qa-1095 appears only in c17842e "qa: bookkeeping before qa-1095").
- Branches: qa-1468 tip cbf8c87 merged; qa-1135 tip c17842e and qa-1466 tip c4756b1 are bookkeeping only, no wip commit; qa-1466 superseded.
- Human must decide: (a) 4 uncommitted files still stall the loop — the Ribbon relabel in the worktree is the actual qa-1468 fix, and src/editor/math.ts replaces cbf8c87's caret fix, so `npm test` the cancel-then-insert path before committing or discarding; (b) qa-1135 stays blocked: its fix is in main but needs a UI re-check and manual close; (c) teach qa/rebuild-paper.mjs level-3 headings before trusting any subheading verdict.

## 2026-12-03T20:51:49Z
- Checked the 3 newest merges (3fbc4ba, ce1e07b, 3b3f599), qa/report.json, qa/backlog.json (139 open/in_progress) and the 3 newest qa/* branches.
- FAIL 3fbc4ba "merge qa-1468: Cannot subheading..." / cbf8c87: its only src change is the cancel-math caret fix in src/App.tsx — qa-1135's subject, not qa-1468's. No heading code, no test/smoke edits. qa-1468 is still open at HEAD; cause is Ribbon.tsx:503 `<option value="heading-3">Heading 2</option>` (same at c17842e), so the style select offers no visible subheading.
- OK ce1e07b "merge qa-1071: An H1 directly followed by an H2...": 77dd904 touches only src/editor/EditorSurface.tsx (heading-run keep-with-body + gappedBlocks); on topic, no test edits.
- OK 3b3f599 "merge qa-518: Clicking a comment thread...": activeCommentId/commentReveal + one CSS rule; on topic, nothing weakened.
- Gate: qa/report.json ok=true, 39/39 steps ok, failures=[], consoleErrors=[] — no check silently dropped.
- Queue: no exact duplicate open titles, no open item with attempts>=2. qa-1468's title is in `git log --oneline -50` (3fbc4ba) but that merge did not fix it, so it is NOT superseded — the log-matching rule would be wrong here.
- Branches: no wip commits. qa-1468 tip cbf8c87 merged; qa-1135 tip 7dcfbc7 and qa-1466 tip 8c3c43c are bookkeeping only; qa-1466 superseded.
- Queued: qa-1468 open with a note naming Ribbon.tsx:503 and the rebuild driver's missing h3 step.
- Human must decide: 4 uncommitted files (src/App.tsx math refactor into src/editor/math.ts, Ribbon.tsx relabel) have kept the loop idling since 20:36; that relabel is the real qa-1468 fix — test and commit or discard it. qa-1135 stays blocked: its fix is in main but needs a UI re-check and manual close.

## 2026-12-03T21:00Z
- Checked merges 3fbc4ba / ce1e07b / 3b3f599 (`git diff <merge>^1 <merge> -- src/ qa/smoke.mjs src/lib/latex.test.ts`), qa/report.json, qa/backlog.json (139 open), tips of the 3 newest qa/* branches.
- FAIL 3fbc4ba "merge qa-1468: Cannot subheading via the UI when rebuilding a real paper (2403.01616v2)": its only src change is cbf8c87's math-cancel caret block in src/App.tsx — qa-1135's subject; no Ribbon or heading line. Same commit also rewrites qa/rebuild-report.json to a 2403.02176v1 run, 8/9, bold ok:false (no h3 step), and flips qa-518 open->done in qa/backlog.json: a fixer editing another item's state and the evidence file.
- Still unfixed at HEAD: `git show 3fbc4ba:src/components/Ribbon.tsx` lines 501-503 offer Normal text / Title / Heading 1 / Heading 2; the worktree relabel (Heading 1/2/3) is the real qa-1468 fix.
- OK ce1e07b "merge qa-1071: An H1 directly followed by an H2 ..." (77dd904 pagination) and 3b3f599 "merge qa-518: Clicking a comment thread ..." (commentReveal); no smoke/test lines removed.
- Gate: qa/report.json ok=true, 39/39 steps, failures=[], consoleErrors=[] — no check dropped. qa/smoke.mjs:126-134's toggle regex also matches a Visual button, so the medium "source view toggle" observation is likely selector noise.
- Queue: no exact duplicate titles, no open item with attempts>=2. Superseded 5 same-defect re-filings from later passes: qa-1483->qa-1391, qa-1482->qa-1387, qa-1478->qa-775, qa-1477->qa-1307, qa-1484->qa-1389.
- qa-518 is now done but qa-1467 (open) reports the first click still gives no active highlight — treat as a regression; human to confirm.
- Branches: qa-1468 tip cbf8c87 merged; qa-1135 tip 7dcfbc7 and qa-1466 tip 8c3c43c are bookkeeping, no wip commit.
- Human: qa-1135 stays blocked although its caret fix is on main; the worktree now rewrites it into src/editor/math.ts with src/editor/math.test.ts — run npm test before committing. qa/rebuild-paper.mjs cannot emit a level-3 step (regex 30-33, emitter 161), so no rebuild run can prove qa-1468.

## 2026-12-03T21:08Z
- Re-ran all checks; little changed since 21:00 except two green rebuilds (2403.02932v2 and 2403.02938v1, 9/9) and a newer qa/report.json.
- FAIL 3fbc4ba "merge qa-1468: Cannot subheading via the UI when rebuilding a real paper (2403.01616v2)" (cbf8c87): its only src/ hunk is the math-cancel caret code in src/App.tsx — qa-1135's subject. No heading code. At HEAD src/components/Ribbon.tsx:501-503 still offers Normal text / Title / Heading 1 / Heading 2, so qa-1468 is unfixed. The same commit also merged qa/rebuild-report.json at 8/9 (bold ok:false) for 2403.02176v1.
- OK ce1e07b "merge qa-1071: An H1 directly followed by an H2 ..." (77dd904, EditorSurface pagination) and 3b3f599 "merge qa-518: Clicking a comment thread ..." — on topic; no smoke/test deletions vs their parents.
- Gate: qa/report.json ok=true, 39/39 steps, failures=[], consoleErrors=[]. Worktree rebuild-report is now 2403.02938v1 9/9, so the 8/9 regression did not persist.
- Queue: 138 open. Exact-title and token-overlap (Jaccard >=0.62) scans find no duplicate pair except qa-1469 vs qa-1468 (same paper, multicite vs subheading — not a dup). No open title in `git log --oneline -50`, no open item with attempts>=2. Nothing to supersede.
- Branches: qa-1468 tip cbf8c87 merged; qa-1135 tip 7dcfbc7 and qa-1466 tip 8c3c43c are bookkeeping only, no wip commit; qa-1466 already superseded.
- Queued qa-1135 blocked->open: its fix is on main (cbf8c87 App.tsx) but it was parked; main's pick() has no source filter (FOCUS_PREFIXES, babd184, never merged), so it can be verified and closed rather than left blocked forever.
- Human must decide: 4 uncommitted src files still stall the loop (idling since ~20:36). The src/components/Ribbon.tsx hunk is the real qa-1468 fix (Heading 1/2/3; Title now derives from settings.title); src/editor/math.ts + math.test.ts supersede cbf8c87's caret fix and `npx vitest run src/editor/math.test.ts` passes 4/4 (tsc -b clean). Commit or discard.
- Harness: qa/rebuild-paper.mjs (lines 30-33, headings.slice(0,2)) never emits an h3 step, so no rebuild run can prove qa-1468 even after the relabel.
