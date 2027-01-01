# shellcheck shell=bash
# The publications the Publishing screens show, made through the REAL doors as the owner's own.
#
# - handbook: files in three versions. The first is a stored file; the second, live, and the
#   third, published without going live, are uploads of docs-demo/site. The deployment's default
#   grants no publish that does not go live, so the owner is granted it first.
# - release-notes: a stored file, shared with the seeded editor.
# - chat-line: the chat page of the web route `relay-open`.
# - release-calendar: an app with nothing published in it yet.

log "seeding the publications (the Publishing screens)"
SITE_DIR="${E2E_DIR}/docs-demo/site"

# publishing_write <what> <path> <curl arguments of the write>...
publishing_write() {
  local what="$1" path="$2" resp
  shift 2
  resp="$(api "$@" "${BASE_URL}${path}")" || die "${what} got no answer from ${BASE_URL}"
  case "${resp}" in
    *'"data"'*) : ;;
    *) die "${what} failed: ${resp}" ;;
  esac
}

JSON_BODY=(-H "content-type: application/json" -d)
SITE_FORM=(-F kind=files)
for site_file in "${SITE_DIR}"/*; do
  SITE_FORM+=(-F "file=@${site_file}")
done

publishing_write "granting the owner a publish that does not go live" \
  "/api/limits/${SETUP_OWNER_ID}" -X PUT "${JSON_BODY[@]}" '{"publish_not_live":true}'

publishing_write "publishing handbook from Storage" /api/publications/handbook/versions \
  "${JSON_BODY[@]}" '{"kind":"files","stored":"follow-up.md"}'
publishing_write "publishing handbook from an upload" /api/publications/handbook/versions \
  "${SITE_FORM[@]}"
publishing_write "publishing handbook without going live" /api/publications/handbook/versions \
  "${SITE_FORM[@]}" -F live=false

publishing_write "publishing release-notes from Storage" /api/publications/release-notes/versions \
  "${JSON_BODY[@]}" '{"kind":"files","stored":"release-notes.md"}'
publishing_write "sharing release-notes" /api/publications/release-notes/share \
  "${JSON_BODY[@]}" "{\"with\":[\"${MEMBER_USER_ID}\"]}"

publishing_write "creating chat-line" /api/publications \
  "${JSON_BODY[@]}" '{"name":"chat-line","kind":"chat","target":"relay-open"}'
publishing_write "creating release-calendar" /api/publications \
  "${JSON_BODY[@]}" '{"name":"release-calendar","kind":"app"}'

# The shots' own sources: the list holds the four, and handbook's second version is the live one.
api "${BASE_URL}/api/publications" | python3 -c 'import json, sys
rows = {row["name"]: (row["kind"], row["live_version"]) for row in json.load(sys.stdin)["data"]["items"]}
assert rows == {
    "handbook": ("files", 2),
    "release-notes": ("files", 1),
    "chat-line": ("chat", 1),
    "release-calendar": ("app", 1),
}, rows' || die "the publications list does not hold exactly the seeded publications"
api "${BASE_URL}/api/publications/handbook/versions" | python3 -c 'import json, sys
versions = [(row["version"], row["is_live"]) for row in json.load(sys.stdin)["data"]]
assert versions == [(1, False), (2, True), (3, False)], versions' \
  || die "handbook does not hold its three versions with the second one live"
