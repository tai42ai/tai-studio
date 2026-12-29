# shellcheck shell=bash
# The agent the open-session dialog chooses, and two sessions of it.
#
# One agent on the scripted kind the manifest loads, which calls no model, and two sessions
# opened on it through the REAL doors. The session-open screen chooses the agent by its name.

log "seeding the 'assistant' agent + its two sessions"
agent_resp="$(api -H "content-type: application/json" -X POST "${BASE_URL}/api/agents" \
  -d '{"name":"assistant","kind":"e2e-fake-kind","instructions":"Answer in one line."}')"
case "${agent_resp}" in
  *'"data"'*) : ;;
  *) die "creating the agent 'assistant' failed: ${agent_resp}" ;;
esac
for _ in 1 2; do
  session_resp="$(api -H "content-type: application/json" -X POST "${BASE_URL}/api/sessions" \
    -d '{"agent":"assistant"}')"
  case "${session_resp}" in
    *'"data"'*) : ;;
    *) die "opening a session of 'assistant' failed: ${session_resp}" ;;
  esac
done
api "${BASE_URL}/api/sessions?agent=assistant" | python3 -c 'import json,sys
listing = json.load(sys.stdin)["data"]
assert listing["total"] == 2, listing' \
  || die "the sessions list does not hold exactly the two sessions of 'assistant'"
