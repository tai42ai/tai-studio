# shellcheck shell=bash
# The variables the Variables screen lists: one plain, one secret, made through the REAL
# create door. A rerun keeps those that stand.

log "seeding the demo variables (one plain, one secret)"
# seed_variable <name> <value> <secret: true|false>
seed_variable() {
  local name="$1" body
  body="$(NAME="${name}" VALUE="$2" SECRET="$3" python3 -c '
import json, os
print(json.dumps({
    "name": os.environ["NAME"],
    "value": os.environ["VALUE"],
    "secret": json.loads(os.environ["SECRET"]),
}))')" || die "building the variable '${name}' body failed"
  create_or_keep variable "${name}" /api/variables "${body}"
}
seed_variable "REPORT_REGION" "eu-west-1" false
seed_variable "WEATHER_API_KEY" "s3cr3t" true

# The shot's own source holds the plain value and a secret with a value it does not answer.
api "${BASE_URL}/api/variables" | python3 -c 'import json, sys
rows = {row["name"]: row for row in json.load(sys.stdin)["data"]["items"]}
plain, secret = rows["REPORT_REGION"], rows["WEATHER_API_KEY"]
assert (plain["secret"], plain["value"]) == (False, "eu-west-1"), plain
assert (secret["secret"], secret["value"], secret["has_value"]) == (True, None, True), secret' \
  || die "the variables list does not hold the seeded plain variable and the seeded secret"
