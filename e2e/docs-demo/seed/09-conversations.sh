# shellcheck shell=bash
# The conversation route and the threads the `conversations` frame deep-links; exports
# STUDIO_CONVERSATION_ROUTE and STUDIO_CONVERSATION_THREAD.
#
# The Conversations shot deep-links a route's thread list beside one thread's transcript,
# so both must hold real records: a route is created through the REAL management door and
# four messages are then driven through the REAL authed api door, each running a turn whose
# answer is stored and read back by the screen's own read doors.
#
# The target is a TOOL (`studio_demo_echo`) rather than an agent: a tool turn needs no LLM
# credentials and answers identically every run, so the transcript is reproducible. The jq
# `start_expr` maps the inbound message onto the tool's `message` kwarg (the default
# mapping also passes `sender`, which that tool does not take) and `reply_expr` maps the
# echoed text onto the reply the visitor gets.

log "seeding the conversation route + its threads"
CONVERSATION_ROUTE="docs-demo-chat"

# A reply per inbound message, mapped from the echoed text, so the transcript reads
# as a conversation and not as an echo of itself.
CONVERSATION_REPLY_EXPR='if (.original | test("where|status"; "i")) then
  "Your task completed this morning — reference is TAI42-99183, and the summary is ready to view."
elif (.original | test("restart|rerun"; "i")) then
  "Done — I have restarted it for you; it is running again now and the fresh summary is due shortly."
else
  "Thanks for getting in touch — I have passed this to the team and someone will reply here shortly."
end'

# `door=api` demands an absolute https `callback_url`, but nothing is ever POSTed to it:
# every message below waits for its turn inline, which suppresses the callback. The sink is
# therefore a reserved `.invalid` host — a demo has no real answer sink, and naming a
# reachable one would invite a delivery this run never intends to make.
route_body="$(EXECUTION_KEY="${DEMO_USER_ID}" REPLY_EXPR="${CONVERSATION_REPLY_EXPR}" python3 -c '
import json, os
print(json.dumps({
    "door": "api:conversations-messages",
    "target_kind": "tool",
    "target_name": "studio_demo_echo",
    "start_expr": {"content": "{message: .message}"},
    "reply_expr": {"content": os.environ["REPLY_EXPR"]},
    "runs_as": os.environ["EXECUTION_KEY"],
    "callback_url": "https://docs-demo.invalid/conversations/answers",
}))')"
route_resp="$(api -H "content-type: application/json" -X POST "${BASE_URL}/api/conversations/${CONVERSATION_ROUTE}" -d "${route_body}")"
case "${route_resp}" in
  *'"route_name"'*) : ;;
  *) die "creating the demo conversation route failed: ${route_resp}" ;;
esac

# One message through the api door, printing the thread it opened. `wait_seconds` makes the
# door wait for the turn and confirm the record DELIVERED inline (the callback is suppressed
# on that path), so every row shows a settled "Delivered" state rather than a delivery still
# chasing a sink that does not exist. A reply that did not arrive inline is a broken seed:
# the shot would show a half-finished turn, so it dies here.
send_conversation_message() {
  local external_user_id="$1" text="$2" resp
  resp="$(api -H "content-type: application/json" \
    -X POST "${BASE_URL}/api/conversations/${CONVERSATION_ROUTE}/messages" \
    -d "$(EXTERNAL_USER_ID="${external_user_id}" TEXT="${text}" python3 -c '
import json, os
print(json.dumps({"external_user_id": os.environ["EXTERNAL_USER_ID"], "text": os.environ["TEXT"], "wait_seconds": 30}))')")"
  case "${resp}" in
    *'"answer"'*) : ;;
    *) die "the conversation message from ${external_user_id} was not answered inline: ${resp}" ;;
  esac
  printf '%s' "${resp}" | python3 -c 'import json,sys; print(json.load(sys.stdin)["data"]["thread_id"])'
}

# Three addresses so the thread LIST is a list, and two exchanges on the one the shot opens
# so its transcript reads as a conversation. Ada speaks last, so her thread is the newest —
# the listing's own order — and it is her thread the capture deep-links.
send_conversation_message "grace.hopper@demo.tai" "Are you available in the Netherlands?" >/dev/null
send_conversation_message "alan.turing@demo.tai" "Where has my request got to?" >/dev/null
send_conversation_message "ada.lovelace@demo.tai" "Hi — where is my request? It should have completed on Tuesday." >/dev/null
CONVERSATION_THREAD="$(send_conversation_message "ada.lovelace@demo.tai" "Thanks. Can you restart it for me instead?")"
export STUDIO_CONVERSATION_ROUTE="${CONVERSATION_ROUTE}"
export STUDIO_CONVERSATION_THREAD="${CONVERSATION_THREAD}"
