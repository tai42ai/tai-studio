# shellcheck shell=bash
# The presets the Presets screen lists, and the env key the create dialog picks.
#
# Two named presets over the reference tool `studio_demo_echo` (base tool + fixed
# `message` kwarg baked in) and one saved model call (a preset over `model_call` with its
# instructions, tools and step bound baked in) through the REAL create door, which calls no
# model, so the Presets screen's list renders a populated, DETERMINISTIC table — the list
# columns (Name, Base tool, Description, Active version, Tags, Combos) carry no timestamps,
# so no `nondeterministic` flag. A preset's name IS a live tool name, so these three also
# appear as tools in the tools/scoped-tools shots (an expected regen diff).
#
# A rerun keeps the presets that stand. The LIST read below is the shot's own source and is
# the authoritative post-condition: every name must be present or the table is short.

# The env key the preset-kwargs shots' secret-reference row picks. Written before any run
# is parked, so this seed comes before those of the interactions, the conversations and the
# sessions: a config apply retires the serving epoch and fails every run in flight, a
# pending question among them.
env_resp="$(api -H "content-type: application/json" -X POST "${BASE_URL}/api/config/env" \
  -d '{"env":{"SERVICE_API_TOKEN":"s3cr3t"}}')"
case "${env_resp}" in
  *'"data"'*) : ;;
  *) die "seeding the env key SERVICE_API_TOKEN failed: ${env_resp}" ;;
esac

log "seeding the demo presets (studio_demo_echo variants + a saved model call)"
seed_preset() {
  local name="$1" base_tool="$2" fixed_kwargs="$3" description="$4" body
  body="$(NAME="${name}" BASE_TOOL="${base_tool}" KWARGS="${fixed_kwargs}" DESC="${description}" python3 -c '
import json, os
print(json.dumps({
    "name": os.environ["NAME"],
    "base_tool": os.environ["BASE_TOOL"],
    "description": os.environ["DESC"],
    "fixed_kwargs": json.loads(os.environ["KWARGS"]),
}))')" || die "building the preset '${name}' body failed"
  create_or_keep preset "${name}" /api/presets "${body}"
}
seed_preset "morning_greeting" studio_demo_echo \
  '{"message": "Good morning — your daily summary is ready."}' "Posts the morning greeting."
seed_preset "shift_handover" studio_demo_echo \
  '{"message": "Shift complete. Handover notes are posted."}' "Posts the end-of-shift note."
seed_preset "status_summary" model_call \
  '{"instructions": {"content": "Summarise the status you are given in one short paragraph, then post it."}, "tools": ["studio_demo_echo"], "max_steps": 5}' \
  "Summarises a status and posts it."
for preset in morning_greeting shift_handover status_summary; do
  api "${BASE_URL}/api/presets" | grep -q "\"${preset}\"" \
    || die "the seeded preset '${preset}' is not in the presets list — the Presets screen would be short"
done
