# shellcheck shell=bash
# The pending question the interactions inbox shows, under the full key and under the owned key.

log "seeding the pending questions"

# A PENDING question, raised twice with the same words: once by the owned key, whose ask
# is addressed to its own principal and read only by that key and its owner (the
# scoped-interactions shot), and once by the full key, whose unaddressed ask every
# administrator sees (the interactions shot). `ask` BLOCKS until answered/timeout, so each
# is submitted as a background run (POST /api/tool-runs answers 202 at once) with a long
# timeout: the question persists to the interactions store and the run parks there.
#
# The question carries display-only media so the inbox shot shows the media gallery
# honestly: one HERMETIC inline `data:image/png` item (a 508×318 drawing of a page in plain
# shapes, the gallery's full image height — the deployment stores it and serves it itself, so
# the shot never depends on a third-party image host) with a caption, plus one https `link`
# item exercising the second media kind.
DEMO_QUESTION="Approve the staging deploy to production?"
DEMO_MEDIA_IMAGE="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAfwAAAE+BAMAAACaXL+fAAAAGFBMVEXk6O5WYHCOmKj3+PqzvMnM09xyiKbDzt3qP+8wAAABoUlEQVR42u3bwRWDIBBAQVtIC7ZgC7ZgC7aQ9tMAGoNKcHf+0QOPOQGKwyt1Az4+Pj4+Pj4+Pn4q/rQRPj7+3xsL1TzHx8fHx7fw4SfnO/Hh4+Pj4+Pj4+Pjx+NLkiRJkiRJiteUInx8fHx8fHx8fHx8fHx8/Pa9bwofHx8ff49/1yVSfHx8fHx8fHx8/HP8tRA+Pn78Ay8+Pj4+Pj5+PP4WEx8f/zx/vi58fHx8fAsfPj4+Pj5+kf8rE7+XbQ8+Pj4+voUPHx8fHx8fHx8fH78n/volfHx8/NafORr8yoSPj4+Pj4+Pj48fnh85fHx8fHx8fHx8fHx8fPxcfEmSJEmSFK+rXyf0Ph4+Pj4+Pj4+Pj5+Tv5SXXm6/Y6Hj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+P/yy+m134+Pj4+Pj4+Bn44+GOTbff8fDx8fHx8fHt+vDx8fHx8fPw54r2ptvvePj4+Pj4Fj58fHx8fHx8fHx8fHx8/Hh8SZIkSZIkPb0ldfj4+Pj4+Pj4+Pj4+Pj4+Pj4+GH6APog3D20AyjRAAAAAElFTkSuQmCC"
DEMO_MEDIA_LINK="https://tai42.ai/concepts/interactions"
ask_body="$(QUESTION="${DEMO_QUESTION}" \
  MEDIA_IMAGE="${DEMO_MEDIA_IMAGE}" MEDIA_LINK="${DEMO_MEDIA_LINK}" python3 -c '
import json, os
print(json.dumps({"tool_name": "ask", "arguments": {
    "question": os.environ["QUESTION"], "answer_format": "text", "timeout": 3600,
    "media": [
        {"kind": "image", "url": os.environ["MEDIA_IMAGE"], "caption": "Staging build preview"},
        {"kind": "link", "url": os.environ["MEDIA_LINK"], "caption": "Release notes"},
    ],
}}))')"
ask_resp="$(owned_api -H "content-type: application/json" -X POST "${BASE_URL}/api/tool-runs" -d "${ask_body}")"
case "${ask_resp}" in
  *'"run_id"'*) : ;;
  *) die "submitting the owned key's question as a background run failed: ${ask_resp}" ;;
esac
admin_ask_resp="$(api -H "content-type: application/json" -X POST "${BASE_URL}/api/tool-runs" -d "${ask_body}")"
case "${admin_ask_resp}" in
  *'"run_id"'*) : ;;
  *) die "submitting the full key's question as a background run failed: ${admin_ask_resp}" ;;
esac

# Confirm the question is readable AS the owned key: page the authed pending door
# (GET /api/interactions, following next_cursor) for it.
sleep 2
found_question=""
cursor=""
for (( pages = 0; pages < 100; pages++ )); do
  page_body="$(owned_api "${BASE_URL}/api/interactions?page_size=50${cursor:+&cursor=${cursor}}")"
  if grep -qF "${DEMO_QUESTION}" <<<"${page_body}"; then
    found_question=1
    break
  fi
  cursor="$(printf '%s' "${page_body}" | python3 -c 'import json,sys; print(json.load(sys.stdin).get("data", {}).get("next_cursor") or "")' || true)"
  [[ -z "${cursor}" ]] && break
done
[[ -n "${found_question}" ]] \
  || die "the owned key's question is not in its pending list — the scoped-interactions screen would be empty"
