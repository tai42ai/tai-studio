# shellcheck shell=bash
# The settings profile the Profiles tab lists, and the sandbox profile the Sandbox profiles tab
# lists beside the deployment's own.
#
# One named profile through the REAL profile PUT door (create-or-replace: a rerun
# simply appends a version, so it is idempotent against the persisted store). A small
# fixed env map with exactly ONE secret-marked key (UPSTREAM_API_TOKEN, listed in
# secret_keys) so the profile is an honest secret holder. The `profiles` frame
# switches to the Profiles tab and waits on this profile's row.

log "seeding the 'production' settings profile"
profile_body='{"description":"Production fleet settings","env":{"LOG_LEVEL":"info","REQUEST_TIMEOUT_SECONDS":"30","UPSTREAM_API_TOKEN":"prod-upstream-secret-value"},"secret_keys":["UPSTREAM_API_TOKEN"]}'
profile_resp="$(api -H "content-type: application/json" -X PUT "${BASE_URL}/api/config/profiles/production" -d "${profile_body}")"
# Verify through the LIST route (the shot's own source): the profile name must be
# present, else the Profiles tab would frame an empty table.
if ! api "${BASE_URL}/api/config/profiles" | grep -q '"production"'; then
  die "the seeded 'production' profile is not in the profiles list — the Profiles-tab screen would be empty (PUT reply: ${profile_resp})"
fi

# The sandbox profile is made through the REAL create door; a rerun keeps the one that stands. It
# sets no CPU and no memory limit: the demo's process-based provider holds neither, so the door
# refuses them.
log "seeding the 'short-jobs' sandbox profile"
create_or_keep "sandbox profile" short-jobs /api/sandbox/profiles \
  '{"name":"short-jobs","description":"Short jobs with no network","network":"none","idle_seconds":600}'
