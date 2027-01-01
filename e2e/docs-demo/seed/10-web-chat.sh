# shellcheck shell=bash
# The two web routes and the entry gates the Web chat panel frames drill into; exports
# STUDIO_ENTRY_GATE_ROUTE and STUDIO_ENTRY_GATE_OPEN_ROUTE.
#
# Two routes on the `web` channel through the same management door as the conversation
# route, each texted at its own name as its identity: `relay`, whose entry gate is
# turned on with one live code labelled `launch` and which words three of the web channel's
# replies itself, and `relay-open`, gate off, no code and every reply built in.
# The gates are written through the web channel's own gate doors. A rerun against the
# persisted store first revokes every live code on both identities, so each holds exactly
# the codes seeded here.

log "seeding the web routes + their entry gates"
GATE_ROUTE="relay"
GATE_OPEN_ROUTE="relay-open"
GATE_BASE="${BASE_URL}/api/channels/web/gates"

# Create one web route, with `reply_texts` as its own reply texts (JSON, `null` for none).
seed_web_route() {
  local name="$1" reply_texts="$2" body resp
  body="$(ROUTE="${name}" REPLY_TEXTS="${reply_texts}" EXECUTION_KEY="${DEMO_USER_ID}" python3 -c '
import json, os
print(json.dumps({
    "door": "channel:web",
    "our_identity": os.environ["ROUTE"],
    "target_kind": "tool",
    "target_name": "studio_demo_echo",
    "start_expr": {"content": "{message: .message}"},
    "runs_as": os.environ["EXECUTION_KEY"],
    "reply_texts": json.loads(os.environ["REPLY_TEXTS"]),
}))')"
  resp="$(api -H "content-type: application/json" -X POST "${BASE_URL}/api/conversations/${name}" -d "${body}")"
  case "${resp}" in
    *'"route_name"'*) : ;;
    *) die "creating the web route '${name}' failed: ${resp}" ;;
  esac
}

# Revoke every live code on one identity, read through the gate read door.
revoke_entry_codes() {
  local identity="$1" code_ids code_id
  code_ids="$(api "${GATE_BASE}/${identity}" | python3 -c 'import json,sys
for code in json.load(sys.stdin)["data"]["codes"]:
    print(code["code_id"])')" \
    || die "could not read the entry gate on '${identity}'"
  for code_id in ${code_ids}; do
    api -X DELETE "${GATE_BASE}/${identity}/codes/${code_id}" | grep -q '"revoked"' \
      || die "could not revoke entry code ${code_id} on '${identity}'"
  done
}

# Set one identity's gate flag (a JSON boolean) through the toggle door.
set_entry_gate() {
  local identity="$1" enabled="$2"
  api -H "content-type: application/json" -X PUT "${GATE_BASE}/${identity}" \
    -d "{\"enabled\":${enabled}}" \
    | ENABLED="${enabled}" python3 -c 'import json,os,sys
assert json.load(sys.stdin)["data"]["enabled"] is (os.environ["ENABLED"] == "true")' \
    || die "could not set the entry gate on '${identity}' to ${enabled}"
}

seed_web_route "${GATE_ROUTE}" '{
  "page_entry_refused_heading": {"en": "Members only"},
  "page_entry_refused_text": {"en": "Ask for a fresh link to join."},
  "busy": {"en": "One moment, please send that again."}
}'
seed_web_route "${GATE_OPEN_ROUTE}" null
revoke_entry_codes "${GATE_ROUTE}"
revoke_entry_codes "${GATE_OPEN_ROUTE}"
set_entry_gate "${GATE_ROUTE}" true
set_entry_gate "${GATE_OPEN_ROUTE}" false
api -H "content-type: application/json" -X POST "${GATE_BASE}/${GATE_ROUTE}/codes" \
  -d '{"label":"launch","expires_at":null}' | grep -q '"code_id"' \
  || die "could not mint the 'launch' entry code on '${GATE_ROUTE}'"
# The gate read is the panel's own source: `relay` must be on with exactly the `launch`
# code, `relay-open` off with none.
api "${GATE_BASE}/${GATE_ROUTE}" | python3 -c 'import json,sys
gate = json.load(sys.stdin)["data"]
assert gate["enabled"] is True and [c["label"] for c in gate["codes"]] == ["launch"], gate' \
  || die "the entry gate on '${GATE_ROUTE}' is not on with exactly the 'launch' code"
api "${GATE_BASE}/${GATE_OPEN_ROUTE}" | python3 -c 'import json,sys
gate = json.load(sys.stdin)["data"]
assert gate["enabled"] is False and gate["codes"] == [], gate' \
  || die "the entry gate on '${GATE_OPEN_ROUTE}' is not off with no code"
export STUDIO_ENTRY_GATE_ROUTE="${GATE_ROUTE}"
export STUDIO_ENTRY_GATE_OPEN_ROUTE="${GATE_OPEN_ROUTE}"
