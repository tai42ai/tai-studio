# shellcheck shell=bash
# The platform state store the States screens read, and the hook the Hooks screen lists.
#
# One declared state, one uploaded template attached to it, a second typed template left
# unattached (the state-template screen's frame), two subject records (one
# written straight through the record door, one built by a `set_by_key` delta so the
# record page's Writes audit carries an `api:states`-door row), and one consumer (a hook
# whose state binding names the state, so the Consumers tab lists it). Every body is
# built with python3 for safe JSON quoting; each step's LIST read is the authoritative
# post-condition, so a broken seed dies here rather than shipping an empty States shot.
#
# Idempotent against the persisted compose Postgres: the declaration PUT and record PUT
# are create-or-replace, each template PUT carries `?replace=true`, the delta carries a
# fixed `op_id` the store's op-ledger dedupes, and the attachment + hook are re-created after
# a best-effort delete.

log "seeding the state store (state + template attachment + records + a consumer hook)"
STATE_NAME="notes"
STATE_TEMPLATE="preferences"
# The subject's conversation-target scope (a real demo tool; target_kind is agent|tool).
STATE_TARGET_KIND="tool"
STATE_TARGET_NAME="studio_demo_echo"
REC_BASE="${BASE_URL}/api/states/${STATE_NAME}/records/${STATE_TARGET_KIND}/${STATE_TARGET_NAME}"

# 1. Declare the state: a small generic schema (a keyed `items` list), the subject kinds
#    it serves (thread + the platform `person` kind) with `thread` the default.
declaration_body="$(python3 -c '
import json
print(json.dumps({"declaration": {
    "name": "notes",
    "description": "Per-subject notes — a keyed list of items, one document per subject.",
    "schema": {
        "type": "object",
        "properties": {
            "items": {
                "type": "array",
                "title": "Items",
                "items": {
                    "type": "object",
                    "properties": {
                        "id": {"type": "string", "title": "Id"},
                        "text": {"type": "string", "title": "Text"},
                    },
                    "required": ["id"],
                },
            }
        },
    },
    "subject_kinds": ["thread", "person"],
    "default_subject_kind": "thread",
}}))')"
decl_resp="$(api -H "content-type: application/json" -X PUT "${BASE_URL}/api/states/${STATE_NAME}" -d "${declaration_body}")"
case "${decl_resp}" in
  *'"data"'*) : ;;
  *) die "declaring state '${STATE_NAME}' failed: ${decl_resp}" ;;
esac

# 2. Upload a template document and attach it on the state at `prefs` (a read-only subtree
#    the Declaration tab badges and the Templates tab lists). The attachment is re-created after a
#    best-effort detach so a rerun does not hit the already-attached conflict; the program
#    drops the subtree from the records an earlier run wrote.
template_body="$(python3 -c '
import json
print(json.dumps({"document": {
    "kind": "state-template",
    "name": "preferences",
    "description": "Per-subject display preferences.",
    "schema": {
        "type": "object",
        "properties": {"locale": {"type": "string", "title": "Locale"}},
    },
    "parameters": {},
    "regimes": [],
}}))')"
template_resp="$(api -H "content-type: application/json" -X PUT "${BASE_URL}/api/state-templates/${STATE_TEMPLATE}?replace=true" -d "${template_body}")"
case "${template_resp}" in
  *'"data"'*) : ;;
  *) die "uploading state template '${STATE_TEMPLATE}' failed: ${template_resp}" ;;
esac
api -H "content-type: application/json" -X DELETE "${BASE_URL}/api/states/${STATE_NAME}/attachments/${STATE_TEMPLATE}" \
  -d '{"migration":{"program":"del(.prefs)"}}' >/dev/null 2>&1 || true
attach_resp="$(api -H "content-type: application/json" -X PUT "${BASE_URL}/api/states/${STATE_NAME}/attachments/${STATE_TEMPLATE}" \
  -d '{"path":["prefs"],"parameters":{},"declarations":{}}')"
case "${attach_resp}" in
  *'"data"'*) : ;;
  *) die "attaching template '${STATE_TEMPLATE}' on '${STATE_NAME}' failed: ${attach_resp}" ;;
esac

# 2b. A second, unattached template whose typed sections all render on the state-template
#     screen: a write policy, a parameter with a default, and trace writes on.
typed_template_body="$(python3 -c '
import json
print(json.dumps({"document": {
    "kind": "state-template",
    "name": "display",
    "description": "Per-subject display density, one policy per field.",
    "schema": {
        "type": "object",
        "properties": {"density": {"type": "string", "title": "Density"}},
    },
    "parameters": {
        "default_density": {
            "schema": {"type": "string", "enum": ["compact", "comfortable"]},
            "default": "comfortable",
        }
    },
    "regimes": [{"path": ["density"], "regime": "single"}],
    "trace": {"enabled": True},
}}))')"
typed_resp="$(api -H "content-type: application/json" -X PUT "${BASE_URL}/api/state-templates/display?replace=true" -d "${typed_template_body}")"
case "${typed_resp}" in
  *'"data"'*) : ;;
  *) die "uploading state template 'display' failed: ${typed_resp}" ;;
esac

# 3. Two subject records. `t-001` is written whole through the record door; `t-002` is
#    seeded empty and then grown by a `set_by_key` delta, so its Writes audit shows both
#    an `api:states` replace and an `api:states` delta row.
rec1_resp="$(api -H "content-type: application/json" -X PUT "${REC_BASE}/thread/t-001" \
  -d '{"items":[{"id":"n1","text":"Acme welcome note — captured for the docs demo."}]}')"
case "${rec1_resp}" in
  *'"data"'*) : ;;
  *) die "writing record thread/t-001 failed: ${rec1_resp}" ;;
esac
rec2_resp="$(api -H "content-type: application/json" -X PUT "${REC_BASE}/thread/t-002" -d '{"items":[]}')"
case "${rec2_resp}" in
  *'"data"'*) : ;;
  *) die "seeding record thread/t-002 failed: ${rec2_resp}" ;;
esac
delta_resp="$(api -H "content-type: application/json" -X POST "${REC_BASE}/thread/t-002/deltas" \
  -d "$(python3 -c '
import json
print(json.dumps({
    "op_id": "docs-demo-notes-t002-delta",
    "ops": [
        {"op": "set_by_key", "path": ["items"], "key_field": "id",
         "value": {"id": "n2", "text": "Follow-up recorded through the API delta door."}}
    ],
}))')")"
case "${delta_resp}" in
  *'"data"'*) : ;;
  *) die "applying the set_by_key delta to thread/t-002 failed: ${delta_resp}" ;;
esac

# 4. A consumer: a hook whose `state_binding` names the state, so the Consumers tab lists it,
#    linked to the Hooks screen. A subject alone holds no state. Re-created after a best-effort
#    delete, so every run seeds a new hook. `runs_as` is the demo key's own identity;
#    `key_expr` is unevaluated at register time.
api -X DELETE "${BASE_URL}/api/hooks/notes-updater" >/dev/null 2>&1 || true
hook_resp="$(api -H "content-type: application/json" -X POST "${BASE_URL}/api/hooks" \
  -d "$(EXECUTION_KEY="${DEMO_USER_ID}" TARGET_KIND="${STATE_TARGET_KIND}" TARGET_NAME="${STATE_TARGET_NAME}" python3 -c '
import json, os
print(json.dumps({
    "name": "notes-updater",
    "topic": "notes",
    "target_kind": "tool",
    "target_name": "studio_demo_echo",
    "runs_as": os.environ["EXECUTION_KEY"],
    "subject": {
        "target_kind": os.environ["TARGET_KIND"],
        "target_name": os.environ["TARGET_NAME"],
        "kind": "thread",
        "key_expr": {"content": ".thread_id"},
    },
    "state_binding": {"states": [{"state": "notes"}]},
}))')")"
case "${hook_resp}" in
  *'"data"'*) : ;;
  *) die "registering the consumer hook 'notes-updater' failed: ${hook_resp}" ;;
esac

# Post-conditions (each shot's own read): the state is listed, the consumer hook binds
# it, and the delta subject's Writes audit carries an `api:states`-door row.
api "${BASE_URL}/api/states" | grep -q "\"${STATE_NAME}\"" \
  || die "state '${STATE_NAME}' is not in the states list — the States screen would be empty"
api "${BASE_URL}/api/states/${STATE_NAME}/consumers" | grep -q "notes-updater" \
  || die "the consumer hook is not in the state's consumers — the Consumers tab would be empty"
api "${REC_BASE}/thread/t-002/writes" | grep -q '"api:states"' \
  || die "record thread/t-002 has no api:states write — the record page's Writes audit would be empty"
api "${BASE_URL}/api/state-templates/display" | grep -q '"default_density"' \
  || die "state template 'display' carries no parameter — the typed state-template frame would show no Parameters"
