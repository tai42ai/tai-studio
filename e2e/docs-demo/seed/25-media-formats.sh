# shellcheck shell=bash
# What the Media formats screen shows beyond the platform's own conversions: three converting
# presets, the owner's own conversions made with them, and the lines of a route and of a preset.
#
# The presets stand over the fixture tool `e2e_convert_to_text`, which converts nothing real;
# no file is converted here. Their names are live tool names, so they also stand in the tools
# and the presets shots. A rerun keeps the presets and the conversions that stand.

MEDIA_FORMATS_ROUTE="${CONVERSATION_ROUTE}"
MEDIA_FORMATS_PRESET="summarise_document"

log "seeding the converting presets, the owner's conversions and the lines of two places"
seed_preset "acme_ocr" e2e_convert_to_text '{}' "Reads the text of a scan or a picture."
seed_preset "acme_reader" e2e_convert_to_text '{}' "Reads the text of a document."
seed_preset "acme_transcriber" e2e_convert_to_text '{}' "Writes down what a recording says."

# A preset that takes a file: its input schema marks `document`, and its input map hands the
# text of the file to the model call.
seed_preset "${MEDIA_FORMATS_PRESET}" model_call \
  '{"instructions": {"content": "Summarise the document in one short paragraph."}}' \
  "Summarises a document." \
  '{
    "input_schema": {
      "type": "object",
      "properties": {"document": {"type": "string", "x-tai42-attachment": true}},
      "required": ["document"]
    },
    "input_map": {"content": "{input: {text: $converted[.document].text}}"}
  }'

# A preset is bound as a live tool a moment after its create answers; a conversion and a place
# need the tool.
for preset in acme_ocr acme_reader acme_transcriber "${MEDIA_FORMATS_PRESET}"; do
  bound=0
  for _ in {1..30}; do
    if api "${BASE_URL}/api/tools" | grep -q "\"${preset}\""; then
      bound=1
      break
    fi
    sleep 1
  done
  [[ "${bound}" == 1 ]] || die "the preset '${preset}' was not bound as a tool within 30 s"
done

# seed_own_conversion <from-format> <tool>: declare that the tool turns the format into text in
# the owner's own list. The first tool of a format is its default.
seed_own_conversion() {
  local from="$1" tool="$2" stands reply
  stands="$(api "${BASE_URL}/api/media-formats/conversions" | FROM="${from}" TOOL="${tool}" python3 -c '
import json, os, sys
wanted = (os.environ["FROM"], "text/plain", os.environ["TOOL"])
own = [row for row in json.load(sys.stdin)["data"]["items"] if row["owner"] is not None]
print(wanted in [(row["from_format"], row["to_format"], row["tool"]) for row in own])')" \
    || die "could not read the media conversions"
  [[ "${stands}" == "False" ]] || return 0
  reply="$(api -H "content-type: application/json" -X POST "${BASE_URL}/api/media-formats/my-conversions" \
    -d "{\"from_format\":\"${from}\",\"to_format\":\"text/plain\",\"tool\":\"${tool}\"}")"
  case "${reply}" in
    *'"data"'*) : ;;
    *) die "declaring '${tool}' for ${from} failed: ${reply}" ;;
  esac
}
seed_own_conversion "application/pdf" "acme_ocr"
seed_own_conversion "application/pdf" "acme_reader"
seed_own_conversion "image/png" "acme_ocr"
seed_own_conversion "audio/ogg" "acme_transcriber"

# seed_place_lines <kind> <name> <from-format>...: set the formats the place turns into text.
seed_place_lines() {
  local kind="$1" name="$2" body reply
  shift 2
  body="$(python3 -c '
import json, sys
print(json.dumps({"conversions": [{"from_format": each, "to_format": "text/plain"} for each in sys.argv[1:]]}))' "$@")" \
    || die "building the lines of '${name}' failed"
  reply="$(api -H "content-type: application/json" \
    -X PUT "${BASE_URL}/api/media-formats/places/${kind}/${name}" -d "${body}")"
  case "${reply}" in
    *'"data"'*) : ;;
    *) die "setting the lines of '${name}' failed: ${reply}" ;;
  esac
}
seed_place_lines routes "${MEDIA_FORMATS_ROUTE}" "application/pdf" "image/png" "audio/ogg"
seed_place_lines presets "${MEDIA_FORMATS_PRESET}" "application/pdf" "text/csv"

# The shots' own source: each line of the two places is done by the tool the owner's list or
# the one for everyone names.
api "${BASE_URL}/api/media-formats/places" \
  | ROUTE="${MEDIA_FORMATS_ROUTE}" PRESET="${MEDIA_FORMATS_PRESET}" python3 -c '
import json, os, sys
tools = {
    (place["kind"], place["name"]): [line["tool"] for line in place["conversions"]]
    for place in json.load(sys.stdin)["data"]["items"]
}
assert tools["routes", os.environ["ROUTE"]] == ["acme_ocr", "acme_ocr", "acme_transcriber"], tools
assert tools["presets", os.environ["PRESET"]] == ["acme_ocr", "document_link_to_text"], tools' \
  || die "the places that convert files do not hold the seeded lines"
