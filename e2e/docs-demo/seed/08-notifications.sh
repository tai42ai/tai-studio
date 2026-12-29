# shellcheck shell=bash
# The notification the notifications inbox shows, under the full key and under the owned key.

log "seeding the notifications"

# A notification recorded twice with the same message: once by the owned key, on its own
# feed only (the scoped-notifications shot), and once by the full key, on the feed every
# administrator reads (the notifications shot). Both shots wait on this exact message.
DEMO_NOTIFICATION="Your nightly export finished — 1,204 rows written."
notify_body="$(MESSAGE="${DEMO_NOTIFICATION}" python3 -c '
import json, os
print(json.dumps({"message": os.environ["MESSAGE"]}))')"
notify_resp="$(owned_api -H "content-type: application/json" -X POST "${BASE_URL}/api/notifications" -d "${notify_body}")"
case "${notify_resp}" in
  *'"data"'*) : ;;
  *) die "seeding the owned key's notification failed: ${notify_resp}" ;;
esac
admin_notify_resp="$(api -H "content-type: application/json" -X POST "${BASE_URL}/api/notifications" -d "${notify_body}")"
case "${admin_notify_resp}" in
  *'"data"'*) : ;;
  *) die "seeding the full key's notification failed: ${admin_notify_resp}" ;;
esac

# Confirm the notification is readable AS the owned key.
if ! owned_api "${BASE_URL}/api/notifications" | grep -q "nightly export finished"; then
  die "the owned key's notification is not in its feed — the scoped-notifications screen would be empty"
fi
