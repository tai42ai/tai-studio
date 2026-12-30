# shellcheck shell=bash
# The sharing of the owner's things the My things screen lists.
#
# The other seeds make the owner's things, all private. Here the agent `assistant` is shared
# with the seeded editor and the stored file `release-notes.md` with everyone, through the REAL
# share doors, so the list shows each reach. A key shares nothing with everyone, so the owner
# signs in with the password for that share. Sharing again leaves the same record, so a rerun
# is safe.

log "sharing two of the owner's things (the My things screen)"
login_resp="$(curl -s -m 8 -H "content-type: application/json" -H "accept: application/json" \
  -X POST "${BASE_URL}/api/login/password" \
  -d "$(OWNER_EMAIL="${OWNER_EMAIL}" DEMO_PASSWORD="${DEMO_PASSWORD}" python3 -c '
import json, os
print(json.dumps({"email": os.environ["OWNER_EMAIL"], "password": os.environ["DEMO_PASSWORD"]}))')")"
OWNER_SESSION="$(printf '%s' "${login_resp}" \
  | python3 -c 'import json,sys; print(json.load(sys.stdin)["data"]["token"])' 2>/dev/null || true)"
[[ -n "${OWNER_SESSION}" ]] || die "the owner's password login failed: ${login_resp}"

# share_thing <share path> <body>
share_thing() {
  local resp
  resp="$(curl -s -m 8 -H "x-api-key: ${OWNER_SESSION}" -H "content-type: application/json" \
    -H "accept: application/json" -X POST "${BASE_URL}$1" -d "$2")"
  case "${resp}" in
    *'"data"'*) : ;;
    *) die "the share at '$1' failed: ${resp}" ;;
  esac
}
share_thing "/api/agents/assistant/share" "{\"with\":[\"${MEMBER_USER_ID}\"]}"
share_thing "/api/storage/resources/release-notes.md/share" '{"with":"*"}'

# The shot's own source holds a thing of each reach.
api "${BASE_URL}/api/ownership/my-things" | MEMBER_USER_ID="${MEMBER_USER_ID}" python3 -c 'import json, os, sys
shared = {(row["kind"], row["name"]): row["shared_with"] for row in json.load(sys.stdin)["data"]["items"]}
assert shared["agents", "assistant"] == [os.environ["MEMBER_USER_ID"]], shared
assert shared["files", "release-notes.md"] == "*", shared
assert shared["presets", "morning_greeting"] is None, shared' \
  || die "the owner's things do not hold a private one, one shared with a person and one with everyone"
