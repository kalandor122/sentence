#!/usr/bin/env python3
"""Supervisor: the third role. The explorer finds defects, the fixer builds,
the supervisor judges the result and keeps the queue honest.

Runs every 5th cycle (loop.sh). Powers: read everything, write qa/requeue.json
(applied by cycle.py under its lock) and qa/SUPERVISOR.md. It cannot merge,
push, or touch src/ — a supervisor that can edit the thing it reviews is just
a second fixer.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

QA = Path(__file__).resolve().parent
ROOT = QA.parent
VALID = {"open", "in_progress", "done", "blocked", "superseded"}


def now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def log(line: str) -> None:
    with open(QA / "LOG.md", "a") as f:
        f.write(f"{now()} {line}\n")
    print(f"{now()} {line}", flush=True)


def tail(path: Path, n: int) -> str:
    try:
        return "\n".join(path.read_text().splitlines()[-n:])
    except OSError:
        return "(unreadable)"


def git(*args: str) -> str:
    p = subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True, timeout=60)
    return (p.stdout + p.stderr).strip()


def prompt() -> str:
    return f"""You are the supervisor in an automated QA loop for Sentence, a Word-like visual
LaTeX editor (React 19 + Tiptap 3 + Tauri 2) at {ROOT}. Two other agents work here:
an explorer files defects, a fixer merges fixes. Your job is to catch what they get wrong.

GROUND TRUTH (already collected, do not re-read these files)
--- qa/LOG.md, last 30 lines ---
{tail(QA / "LOG.md", 30)}

--- git log, last 12 ---
{git("log", "--oneline", "-12")}

--- newest qa/* branches ---
{git("branch", "--list", "qa/*", "--sort=-committerdate")[:1200]}

CHECKS — do these in order, stop when you have enough, ~15 minutes max
1. MERGE QUALITY: take the 2 or 3 newest merges from the git log. For each,
   `git show --stat <sha>` and `git show <sha> -- src/ qa/smoke.mjs src/lib/latex.test.ts`.
   Flag a merge when the diff does not address the item its message names, when it
   deletes or weakens tests/assertions, or when it changes UI copy to match a string
   the gate looks for. "Plausible but unrelated" is the failure you exist to catch.
2. GATE INTEGRITY: read qa/report.json. `ok` must be true AND the step count must not
   have dropped (it is 39 today; fewer means checks silently stopped running). If a
   check vanished, that is a backlog item against the harness, not the app.
3. QUEUE HYGIENE: read qa/backlog.json. Report: open items whose title is an exact
   duplicate of another open item (keep the oldest, supersede the rest), items whose
   title already appears in `git log --oneline -50` (already fixed, supersede), and
   items with attempts >= 2 that are still open (they will fail again as-is).
4. WIP LEFTOVERS: for the 3 newest qa/* branches, `git log --oneline -3 <branch>`.
   An unmerged branch whose last commit is a wip commit belongs to a blocked item;
   note it, do not merge it.

WRITE (only these two files, nothing else)
- qa/requeue.json — a JSON array of overrides, [] if you changed nothing:
  [{{"id": "qa-123", "status": "superseded", "note": "duplicate of qa-098"}}]
  status must be one of open|in_progress|done|blocked|superseded. Only ids that exist
  in qa/backlog.json. cycle.py applies this file under its lock, so never edit
  qa/backlog.json yourself.
- qa/SUPERVISOR.md — append (do not overwrite) a section:
  `## <timestamp>` then at most 15 lines: what you checked, each problem found with
  the sha/item id that proves it, each override you queued and why, and anything a
  human must decide.

RULES
- Never edit src/, qa/smoke.mjs, qa/cycle.py, qa/backlog.json, qa/STOP, or any test.
- When you cite a commit, quote the sha together with its subject line from
  `git log --oneline`, never from memory: a wrong id makes the whole report untrustworthy.
- No git commands that write: no commit, merge, push, checkout, branch -D, reset.
- Report only what you actually read. "No findings" with the checks named is a good
  result; invented problems are worse than none.
- Be brief. Your output goes to a log nobody reads twice."""


def validate(d: Path = QA) -> tuple[int, str]:
    path = d / "requeue.json"
    if not path.exists():
        return 0, "no requeue file"
    try:
        raw = json.loads(path.read_text())
        ids = {i["id"] for i in json.loads((d / "backlog.json").read_text())["items"]}
    except Exception as exc:  # malformed agent output must never reach cycle.py
        path.unlink(missing_ok=True)
        return 0, f"unusable ({exc})"
    clean = [r for r in raw if isinstance(r, dict) and r.get("id") in ids
             and r.get("status") in VALID] if isinstance(raw, list) else []
    dropped = (len(raw) if isinstance(raw, list) else 1) - len(clean)
    path.write_text(json.dumps(clean, indent=2) + "\n")
    return len(clean), f"{dropped} dropped" if dropped else "all valid"


def main() -> int:
    pf = QA / "cycles" / "supervisor.prompt"
    pf.parent.mkdir(exist_ok=True)
    pf.write_text(prompt())
    log("SUPERVISE start")
    env = dict(os.environ, QA_AGENT_TIMEOUT=os.environ.get("QA_AGENT_TIMEOUT", "1800"))
    rc = subprocess.run([str(QA / "herdr-run.sh"), f"supervisor-{int(datetime.now().timestamp())}", str(pf)],
                        cwd=ROOT, env=env, timeout=1900).returncode
    kept, verdict = validate()
    log(f"SUPERVISE done: exit {rc}, {kept} requeues queued ({verdict})")
    return 0  # a supervisor that fails must never stop the loop


if __name__ == "__main__":
    if "--selftest" in sys.argv:
        import tempfile
        d = Path(tempfile.mkdtemp())
        (d / "backlog.json").write_text('{"items":[{"id":"qa-1"},{"id":"qa-2"}]}')
        (d / "requeue.json").write_text('[{"id":"qa-1","status":"superseded"},'
                                        '{"id":"qa-404","status":"open"},'
                                        '{"id":"qa-2","status":"nonsense"}]')
        kept, verdict = validate(d)
        assert kept == 1 and json.loads((d / "requeue.json").read_text())[0]["id"] == "qa-1", verdict
        (d / "requeue.json").write_text("not json")
        assert validate(d)[0] == 0 and not (d / "requeue.json").exists()
        print("ok: unknown ids and statuses dropped, malformed file removed")
        sys.exit(0)
    sys.exit(main())
