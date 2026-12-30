# shellcheck shell=bash
# The stored files the Storage screens list, and a holder of one of them.
#
# Every file under docs-demo/templates is uploaded as the admin DEMO_KEY through the REAL
# upload door, keyed by its path under that folder, so each is a stored file the admin owns
# (a create on a fresh store, the owner's edit on a rerun against the persisted records).
# The Storage list then reads, as its post-condition, that every one is there.

log "seeding the stored files (the Storage screens)"
SEED_FILES_DIR="${E2E_DIR}/docs-demo/templates"
mapfile -t SEED_FILE_IDS < <(cd "${SEED_FILES_DIR}" && find . -type f | sed 's:^\./::' | sort)
[[ "${#SEED_FILE_IDS[@]}" -gt 0 ]] || die "no demo files under ${SEED_FILES_DIR} — the Storage screens would be empty"
for file_id in "${SEED_FILE_IDS[@]}"; do
  upload_resp="$(api -H "content-type: application/json" -X POST "${BASE_URL}/api/storage/resources" \
    -d "$(FILE_ID="${file_id}" FILE_PATH="${SEED_FILES_DIR}/${file_id}" python3 -c '
import json, os
with open(os.environ["FILE_PATH"], encoding="utf-8") as f:
    print(json.dumps({"id": os.environ["FILE_ID"], "content_text": f.read()}))')")"
  case "${upload_resp}" in
    *'"data"'*) : ;;
    *) die "uploading the stored file '${file_id}' failed: ${upload_resp}" ;;
  esac
done
stored_ids="$(api "${BASE_URL}/api/storage/resources")"
for file_id in "${SEED_FILE_IDS[@]}"; do
  grep -qF "\"${file_id}\"" <<<"${stored_ids}" \
    || die "the stored file '${file_id}' is not in the Storage list — the Storage screens would miss it"
done

# A holder of a stored template: a hook whose `condition` names `jq/gate`, so the
# `storage-delete-held` shot's Delete is refused with the hook as its holder.
api -X DELETE "${BASE_URL}/api/hooks/gate-watch" >/dev/null 2>&1 || true
gate_resp="$(api -H "content-type: application/json" -X POST "${BASE_URL}/api/hooks" \
  -d "$(EXECUTION_KEY="${DEMO_USER_ID}" python3 -c '
import json, os
print(json.dumps({
    "name": "gate-watch",
    "topic": "notes",
    "target_kind": "tool",
    "target_name": "studio_demo_echo",
    "runs_as": os.environ["EXECUTION_KEY"],
    "condition": {"id": "jq/gate"},
}))')")"
case "${gate_resp}" in
  *'"data"'*) : ;;
  *) die "registering the template-holding hook 'gate-watch' failed: ${gate_resp}" ;;
esac
