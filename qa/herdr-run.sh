#!/usr/bin/env bash
# Run one agent task in a Herdr pane, with a hard deadline, a visible terminal,
# and the scrollback saved to qa/cycles/<name>.log.
#
#   herdr-run.sh fix-qa-509 /tmp/prompt.txt     -> 0 done | 2 blocked | 3 stalled | 124 timeout | 1 setup
#
# Why: `opencode run` gives no state, so a stuck model looks identical to a slow
# one (one explore pass sat 17 min at 0.1% CPU). A Herdr agent reports
# idle/working/blocked, so the loop can time out and log what the terminal saw.
set -uo pipefail
[ $# -eq 2 ] || { echo "usage: herdr-run.sh <name> <prompt-file>" >&2; exit 1; }
NAME=$1
PROMPT_FILE=$2
ROOT=$(cd "$(dirname "$0")/.." && pwd)
WS_LABEL=${QA_HERDR_WS:-sentence-qa}
TIMEOUT_S=${QA_AGENT_TIMEOUT:-1200}
ENVFILE=${QA_ENV_FILE:-$HOME/.hermes/.env}
LOG=$ROOT/qa/cycles/$NAME.log
mkdir -p "$ROOT/qa/cycles"
PROMPT=$(cat "$PROMPT_FILE")

die() { echo "herdr-run: $*" >&2; [ -n "${PANE:-}" ] && herdr pane close "$PANE" >/dev/null 2>&1; exit 1; }

# No server, no panes: better a loud failure than two blocked attempts.
herdr status >/dev/null 2>&1 || die "herdr server is not running (open a herdr client, or run: herdr server)"

# one workspace for all QA panes, created once and reused
WS=$(herdr workspace list | jq -r --arg l "$WS_LABEL" '.result.workspaces[]? | select(.label==$l) | .workspace_id' | head -1)
[ -n "$WS" ] || WS=$(herdr workspace create --cwd "$ROOT" --label "$WS_LABEL" --no-focus | jq -r '.result.workspace.workspace_id')
ANCHOR=$(herdr pane list --workspace "$WS" | jq -r '.result.panes[0].pane_id')
[ -n "$ANCHOR" ] && [ "$ANCHOR" != null ] || die "no pane in workspace $WS"

PANE=$(herdr pane split "$ANCHOR" --direction down --cwd "$ROOT" --no-focus | jq -r '.result.pane.pane_id')
[ -n "$PANE" ] && [ "$PANE" != null ] || die "pane split failed"

# The pane inherits the herdr server's env, not ours: load the API key in it.
[ -f "$ENVFILE" ] && herdr pane run "$PANE" "set -a; . $ENVFILE; set +a" >/dev/null
sleep 2

herdr agent start "$NAME" --kind opencode --pane "$PANE" --timeout 120000 -- --auto >/dev/null \
  || die "agent start failed (see herdr pane read $PANE)"

SEQ_BEFORE=$(herdr agent get "$NAME" | jq -r '.result.agent.completion_seq // 0')
herdr agent prompt "$NAME" "$PROMPT" >/dev/null || die "prompt rejected"
# 90s to show it is actually working, then the real deadline.
herdr agent wait "$NAME" --until working --timeout 90000 >/dev/null
DEADLINE=$(( $(date +%s) + TIMEOUT_S ))
# opencode reports idle while a subagent it launched is still running, so the
# state alone says "done" too early. Wait for the terminal to go quiet as well.
last=""
quiet=0
while :; do
  [ "$(date +%s)" -ge "$DEADLINE" ] && { RC=124; break; }
  cur=$(herdr pane read "$PANE" --lines 200 --format text 2>/dev/null | md5sum)
  if [ "$cur" = "$last" ]; then quiet=$((quiet + 5)); else quiet=0; last=$cur; fi
  STATE=$(herdr agent get "$NAME" | jq -r '.result.agent.agent_status')
  [ "$quiet" -ge 30 ] && [ "$STATE" != "working" ] && { RC=0; break; }
  sleep 5
done
[ "$RC" -eq 124 ] || RC=0
STATE=$(herdr agent get "$NAME" | jq -r '.result.agent.agent_status')
SEQ_AFTER=$(herdr agent get "$NAME" | jq -r '.result.agent.completion_seq // 0')

herdr pane read "$PANE" --lines 5000 --format text > "$LOG" 2>/dev/null
herdr pane close "$PANE" >/dev/null 2>&1
echo "STATE=$STATE RC=$RC LOG=$LOG"

[ "$RC" -eq 0 ] || { echo "herdr-run: deadline hit, agent status $STATE" >&2; exit 124; }
case $STATE in
  blocked) exit 2 ;;
  idle|done) [ "${SEQ_AFTER:-0}" -gt "${SEQ_BEFORE:-0}" ] && exit 0 || { echo "herdr-run: turn produced no output (stalled)" >&2; exit 3; } ;;
  *) exit 3 ;;
esac
