#!/usr/bin/env bash
#
# docs-screenshots.sh — the ONE-COMMAND, permanent Studio docs-screenshot
# pipeline. Regenerates EVERY Studio screen (light + dark, two PNGs each) into
# tai-docs/images/studio/, each populated and showing the current Studio build
# (branding included) — the full-admin screens plus the capability-scoped screens
# (the owned-key views + the mint→claim-link QR). Rerun it after any UI or branding
# change.
#
#   cd tai-studio && bash e2e/scripts/docs-screenshots.sh
#
# What it does, end to end:
#   1. builds the Studio SPA + reference-plugin bundle, boots the minimal
#      marketplace registry (e2e/docs-demo/marketplace-registry.py, one seeded
#      generic route-carrying plugin) and points MARKETPLACE_URL at it, then boots a
#      DOCS-DEMO tai42-skeleton (e2e/docs-demo/manifest.yml) via e2e/boot/boot.sh,
#      installing the agents / storage-local / toolbox / channel-web /
#      seeded-monitoring plugins into the skeleton venv;
#   2. waits for /health, initializes the owner, seeds the demo members and the owned key
#      the capability-scoped screens sign in with, then sources each screen's own seed,
#      e2e/docs-demo/seed/<nn>-<screen>.sh, in name order;
#   3. captures every screen in both themes with e2e/scripts/docs-screenshots.mjs, which
#      reads its frames from e2e/scripts/docs-screenshots/frames/<nn>-<screen>.mjs
#      (and FAILS the run rather than shipping an empty/broken shot); and
#   4. copies the two shell shots the tai-studio README embeds (tools and tool-run,
#      light theme) into docs/screenshots/, from the same capture (one source of truth).
#
# NOT A PRODUCTION TEMPLATE — it inherits boot.sh's test-only key + loopback
# Redis/Postgres.
#
# Prerequisites:
#   - a Unix host (macOS or Linux): the runner uses curl + pkill (boot.sh also
#     uses shasum). curl is required — its absence surfaces as a failed
#     boot/readiness (a loud non-zero exit), not a captured shot.
#   - docker (boot.sh brings up its own loopback Redis + Postgres compose)
#   - pnpm + uv on PATH; the e2e workspace installed (pnpm -w install)
#   - the Playwright chromium browser: pnpm --dir e2e exec playwright install chromium
#
# Env knobs (all default to sibling checkouts / sensible values):
#   MONOREPO_DIR     the tai42 monorepo checkout (skeleton + plugins + workspace venv)
#   TAI_DOCS_DIR     the tai-docs checkout (where the PNGs land)
#   OUT_DIR          where the PNGs are written (default: <tai-docs>/images/studio)
#   STUDIO_PORT      skeleton port (default 8765)
#   TAI_E2E_TARGET   origin of an already-running stack to capture against — a BARE
#                    origin only (scheme + host + optional port, e.g.
#                    http://127.0.0.1:8765; a trailing slash is stripped), never a
#                    target-file name. When set, the runner builds and boots NOTHING — no
#                    SPA build, no compose, no marketplace registry, no skeleton — and
#                    points BASE_URL at that origin. The capture still initializes and
#                    seeds the demo through the API, so the target has to be a docs-demo
#                    stack that was never initialized and carries this script's setup
#                    token; any other stack stops the run at setup. Unset, it builds and
#                    boots the docs-demo stack as described above.
#   SKIP_SPA_BUILD   set to 1 to reuse an existing apps/studio/dist (fast reruns)
#   KEEP_UP          set to 1 to leave the skeleton and its sessions' computes running
#                    after capture (debug)
#   ONLY             comma-separated frame names to capture just those screens (e.g.
#                    ONLY=states-list,states-record); unset captures every screen. The
#                    full seed always runs — ONLY narrows only the capture shot list.
set -euo pipefail

log() { printf '\033[1;35m[docs-shots]\033[0m %s\n' "$*" >&2; }
die() { printf '\033[1;31m[docs-shots] ERROR:\033[0m %s\n' "$*" >&2; exit 1; }
count_pngs() { find "$1" -maxdepth 1 -name '*.png' | wc -l | tr -d ' '; }

# Launch "$@" in the background as its own process-group leader, so a later
# `kill -- -PID` reaps the whole group. Job control (set -m) makes the backgrounded
# job a group leader; the assignment persists after set +m. The leader PID lands in
# SPAWNED_PID. Redirections belong on the CALL — they apply to the whole function
# body, hence to the backgrounded child (and absorb job-control chatter).
spawn_group() {
  set -m
  "$@" &
  SPAWNED_PID=$!
  set +m
}

# --- 1. Resolve paths -------------------------------------------------------
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
E2E_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
STUDIO_REPO="$(cd "${E2E_DIR}/.." && pwd)"

require_dir() {
  local var="$1" path="$2"
  [[ -d "$path" ]] || die "${var} not found at '${path}' — set ${var} to the checkout path"
  ( cd "$path" && pwd )
}
# The tai42 monorepo: skeleton at core/skeleton, plugins under plugins/, and the
# uv workspace venv at its root .venv (boot.sh derives all three from this). Only the
# stack this runner boots needs it, so a TAI_E2E_TARGET run does not require the checkout.
if [[ -z "${TAI_E2E_TARGET:-}" ]]; then
  MONOREPO_DIR="$(require_dir MONOREPO_DIR "${MONOREPO_DIR:-${STUDIO_REPO}/../tai42}")"
else
  MONOREPO_DIR="${MONOREPO_DIR:-}"
fi
TAI_DOCS_DIR="$(require_dir TAI_DOCS_DIR "${TAI_DOCS_DIR:-${STUDIO_REPO}/../tai-docs}")"
PLUGINS_DIR="${MONOREPO_DIR}/plugins"

STUDIO_PORT="${STUDIO_PORT:-8765}"
# TAI_E2E_TARGET, when set, names an already-running stack to capture against: the runner
# builds and boots nothing and points BASE_URL at that origin (a trailing slash is
# stripped). This capture takes a BARE ORIGIN only — not a target-file name, unlike the
# Playwright suites. Unset, BASE_URL is the loopback stack this run boots on STUDIO_PORT.
if [[ -n "${TAI_E2E_TARGET:-}" ]]; then
  case "${TAI_E2E_TARGET}" in
    http://?* | https://?*) ;;
    *) die "TAI_E2E_TARGET must be a bare http(s) origin here (e.g. http://127.0.0.1:8765) — the capture takes an origin, not a target name; got '${TAI_E2E_TARGET}'" ;;
  esac
  BASE_URL="$(printf '%s' "${TAI_E2E_TARGET}" | sed 's:/*$::')"
else
  BASE_URL="http://127.0.0.1:${STUDIO_PORT}"
fi
OUT_DIR="${OUT_DIR:-${TAI_DOCS_DIR}/images/studio}"
# The full-admin key the runner mints through POST /api/setup after boot (§6). It is
# unknown until then — assigned there and exported as STUDIO_API_KEY for the capture
# script (docs-screenshots.mjs reads it from there).
DEMO_KEY=""
PROM_DIR="${TMPDIR:-/tmp}/tai-docs-demo-prometheus"
REGISTRY_PORT="${MARKETPLACE_REGISTRY_PORT:-8799}"
REGISTRY_URL="http://127.0.0.1:${REGISTRY_PORT}"

[[ -d "${E2E_DIR}/node_modules/@playwright/test" ]] || \
  die "Playwright is not installed in e2e/ — run: pnpm -w install"

mkdir -p "${OUT_DIR}" "${PROM_DIR}"

# --- 2. Docs-demo configuration (exported into boot.sh) ---------------------
export MANIFEST_PATH="${E2E_DIR}/docs-demo/manifest.yml"
# Seed no identity in boot.sh: the runner initializes the deployment itself through the
# REAL POST /api/setup door (§6), so it boots uninitialized (needs_setup) and owns the
# minted owner key it captures with.
export STUDIO_SEED_AUTH=0
export STUDIO_PORT
export MONOREPO_DIR
# Extra plugins the docs-demo manifest loads, installed into the skeleton venv. The
# accounts-postgres plugin's lifecycle module + login router power the login screen's
# password form, and its declared member-admin actions back the generic Members page;
# the web channel serves the entry-gate doors and ships the entry-gate panel's studio
# dist; the rest back the toolbox/agents/storage surfaces. The RQ backend and the docs-demo
# monitoring backend are installed by boot.sh (both manifests declare
# `backend_module: tai42_backend_rq` and `monitoring_module: docs_demo_monitoring`), and
# the RQ_REDIS_URL / TAI_BUS_REDIS_URL wiring lives there too, so none is repeated here.
export EXTRA_PLUGINS="${PLUGINS_DIR}/agents ${PLUGINS_DIR}/storage-local ${PLUGINS_DIR}/toolbox[prometheus] ${PLUGINS_DIR}/accounts-postgres ${PLUGINS_DIR}/channel-web"
# Accounts world: order the identity resolution (accounts claims tai-sess- sessions,
# redis claims sk- keys), pin the setup-door token to a known value so the runner can
# initialize the owner deterministically through POST /api/setup. boot.sh migrates the
# installed accounts plugin's chain with the rest (its tables live in the `default` named
# database boot.sh configures via TAI_DATABASE_DEFAULT_PG_*). Setup mints the owner's
# first key through the redis provider (an sk- key that authenticates every signed-in
# shot) and attaches the owner's password login through the accounts provider, which also
# powers the password-login + Members surfaces.
# The claude_code kind the manifest loads requires its base image as a digest reference: the
# published session image's. No capture opens a session of the kind, so the image is never
# pulled.
export TAI_AGENTS_CLAUDE_BASE_IMAGE="docker.io/tai42/tai-sandbox-claude-code@sha256:ab56945848c0efe4668aa0e5f91d748e6b22ee80ef22eb600289fccc2ed7c120"
export ACCESS_CONTROL_AUTH_PROVIDERS='["accounts-postgres", "redis"]'
export TAI_SETUP_TOKEN="docs-demo-setup-token"
# The accounts plugin's login throttle keeps its failure counters in Redis, and every
# password login fails when no connection is configured. Point it at boot.sh's compose Redis
# on its own db (8), apart from the stores boot.sh places on db 0-7.
export TAI_ACCOUNTS_REDIS_URL="redis://127.0.0.1:${REDIS_HOST_PORT:-6380}/8"
# The web channel keeps its entry gates and codes in its own Redis store, and every gate
# door answers 501 when none is configured. Point it at boot.sh's compose Redis on db 9.
export CHANNEL_WEB_REDIS_URL="redis://127.0.0.1:${REDIS_HOST_PORT:-6380}/9"
# Storage backend: an empty root of this run's own. A stored file is an object plus its
# ownership record, and an object at a key with no record is no stored file (and blocks an
# upload there), so the demo files in docs-demo/templates are uploaded through the storage
# door (its seed), never served from that folder. The store keeps its default of creating
# directories, so a nested id (`jq/gate`) gets its parent.
STORAGE_DIR="${TMPDIR:-/tmp}/tai-docs-demo-storage"
rm -rf "${STORAGE_DIR}"
mkdir -p "${STORAGE_DIR}"
export STORAGE_LOCAL_ROOT_PATH="${STORAGE_DIR}"
# Plugins directory: the install preview of a packaged plugin is refused while none is set.
# No capture installs one, so an empty directory of this run's own serves.
PLUGINS_INSTALL_DIR="${TMPDIR:-/tmp}/tai-docs-demo-plugins"
rm -rf "${PLUGINS_INSTALL_DIR}"
mkdir -p "${PLUGINS_INSTALL_DIR}"
export TAI_PLUGINS_DIR="${PLUGINS_INSTALL_DIR}"
# Publish domain: publishing is off under an address, and the boot's base URL is one, so the
# publications stand under a name.
export TAI_PUBLICATIONS_DOMAIN="${TAI_PUBLICATIONS_DOMAIN:-localhost}"
# Prometheus multiproc dir (absolute — the validator rejects relative paths).
export PROMETHEUS_MULTIPROC_DIR="${PROM_DIR}"
# Marketplace registry: point the skeleton's outbound RegistryClient at the minimal
# seeded registry this runner boots below (one generic route-carrying plugin), so the
# Marketplace detail page and its install dialog render real routes + preview. The
# skeleton reads MARKETPLACE_URL from its environment, so it MUST be exported before
# the skeleton launches. Turn the background advisory poll OFF — nothing is installed,
# so it would only be a no-op background task against the fixture.
export MARKETPLACE_URL="${REGISTRY_URL}"
export MARKETPLACE_ADVISORIES_POLL="false"

# Platform state store (the States screens). The kit DB component `states`
# (TAI_DB_BINDING_STATES) DEFAULTS to the `default` database; bind it instead to a
# DEDICATED database on boot.sh's own compose Postgres (the `default` group's
# TAI_DATABASE_DEFAULT_PG_* host/port, database `docs_demo_states`). A distinct
# database name keeps the store's tables off the skeleton/accounts `tai` database, so a
# concurrent Playwright e2e run (it shares boot.sh's Postgres) is never touched.
# Exported BEFORE boot.sh starts: it resolves this binding both for its migration-chain
# apply (states_entry()) and for the skeleton it then launches, so the database itself
# must already exist — §3b creates it.
STATES_DB_NAME="docs_demo_states"
export TAI_DB_BINDING_STATES="${STATES_DB_NAME}"
export TAI_DATABASE_DOCS_DEMO_STATES_PG_HOST="${TAI_DATABASE_DEFAULT_PG_HOST:-127.0.0.1}"
export TAI_DATABASE_DOCS_DEMO_STATES_PG_PORT="${PG_HOST_PORT:-55432}"
export TAI_DATABASE_DOCS_DEMO_STATES_PG_USER="${TAI_DATABASE_DEFAULT_PG_USER:-postgres}"
export TAI_DATABASE_DOCS_DEMO_STATES_PG_PASSWORD="${TAI_DATABASE_DEFAULT_PG_PASSWORD:-postgres}"
export TAI_DATABASE_DOCS_DEMO_STATES_PG_DB="${STATES_DB_NAME}"

# The stack this runner builds and boots itself. A TAI_E2E_TARGET run targets an
# already-running stack, so none of this — the port pre-flight, the states database,
# the marketplace registry, the skeleton boot and its teardown — runs.
if [[ -z "${TAI_E2E_TARGET:-}" ]]; then
  # --- 3. Pre-flight: STUDIO_PORT must be free --------------------------------
  # A server already answering on STUDIO_PORT — a leftover KEEP_UP session, or a
  # prior run whose EXIT teardown never fired (e.g. kill -9) — would make the
  # readiness poll below pass against the WRONG backend on its first iteration,
  # long before the freshly-launched skeleton binds. The result: you rerun to
  # regenerate shots after a UI/branding change but silently capture the STALE
  # server. Fail fast instead of capturing the wrong target.
  if curl -s -m 2 "${BASE_URL}/health" >/dev/null 2>&1; then
    die "a server is already listening on ${BASE_URL} — it would be captured instead of a fresh skeleton. Stop it first (e.g. 'pkill -f \"tai serve\"') and rerun."
  fi
  # The registry port must be free too — a leftover fixture would serve a stale seed.
  if curl -s -m 2 "${REGISTRY_URL}/healthz" >/dev/null 2>&1; then
    die "a server is already listening on ${REGISTRY_URL} — stop it first and rerun."
  fi

  # --- 3b. Provision the states store database --------------------------------
  # The states component is bound to a dedicated database on boot.sh's compose Postgres
  # (§2), and boot.sh applies the states chain — with every other chain — before it
  # launches the skeleton, so the database must exist before boot.sh runs. Bring that
  # Postgres up with boot.sh's own idempotent compose command (boot.sh repeats it for the
  # whole stack), then create the database when it is absent; guarded on pg_database, so a
  # rerun against the persisted compose Postgres is a no-op. Nothing is spawned yet, so a
  # failure here exits with no process to reap.
  log "provisioning the states store database '${STATES_DB_NAME}'"
  docker compose -f "${E2E_DIR}/boot/compose.yaml" up -d --wait postgres \
    || die "the compose Postgres that holds the states database did not come up"
  pg_admin() { docker compose -f "${E2E_DIR}/boot/compose.yaml" exec -T postgres psql -q -U "${TAI_DATABASE_DOCS_DEMO_STATES_PG_USER}" -d postgres "$@"; }
  if ! pg_admin -tAc "SELECT 1 FROM pg_database WHERE datname = '${STATES_DB_NAME}'" | grep -q 1; then
    pg_admin -c "CREATE DATABASE \"${STATES_DB_NAME}\"" >/dev/null \
      || die "could not create the states database '${STATES_DB_NAME}'"
  fi

  # --- 3c. Boot the minimal marketplace registry ------------------------------
  # A stdlib-only fixture serving the registry public read API with ONE generic
  # route-carrying plugin (acme/alerts-relay), so the Marketplace detail page and its
  # install dialog render real routes + preview. Booted BEFORE the skeleton so
  # MARKETPLACE_URL (exported above) is live in the skeleton's environment; reaped by
  # teardown alongside the skeleton.
  log "booting the minimal marketplace registry (${REGISTRY_URL})"
  REGISTRY_LOG="$(mktemp "${TMPDIR:-/tmp}/docs-shots-registry.XXXXXX")"
  MARKETPLACE_REGISTRY_PORT="${REGISTRY_PORT}" spawn_group \
    "${MONOREPO_DIR}/.venv/bin/python" "${E2E_DIR}/docs-demo/marketplace-registry.py" >"${REGISTRY_LOG}" 2>&1 </dev/null
  REGISTRY_PID="${SPAWNED_PID}"

  # --- 4. Boot the docs-demo skeleton -----------------------------------------
  log "booting docs-demo skeleton (manifest: ${MANIFEST_PATH})"
  BOOT_LOG="$(mktemp "${TMPDIR:-/tmp}/docs-shots-boot.XXXXXX")"
  # The sandbox root is this run's own: teardown ends every compute under it.
  SANDBOX_FAKE_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/docs-shots-sandbox.XXXXXX")"
  export SANDBOX_FAKE_ROOT
  # Boot in its own process group so teardown reaps the whole group in one kill.
  spawn_group bash "${E2E_DIR}/boot/boot.sh" >"${BOOT_LOG}" 2>&1 </dev/null
  BOOT_PID="${SPAWNED_PID}"

  # A session's compute outlives the server that started it. A boot that failed before its
  # server made one left the root empty, and its interpreter may lack the fixtures.
  end_sandbox_computes() {
    if [[ -n "$(ls -A "${SANDBOX_FAKE_ROOT}")" ]]; then
      log "ending the sandbox computes under ${SANDBOX_FAKE_ROOT}"
      "${MONOREPO_DIR}/.venv/bin/python" - "${SANDBOX_FAKE_ROOT}" <<'PY' || die "the sandbox computes under ${SANDBOX_FAKE_ROOT} were not ended cleanly"
import asyncio
import sys
from pathlib import Path

from tai42_e2e_fixtures.sandbox_compute_processes import end_processes_under

leaks = asyncio.run(end_processes_under(Path(sys.argv[1]).resolve()))
sys.exit("\n".join(leak.describe_leak() for leak in leaks) or None)
PY
    fi
    rm -rf "${SANDBOX_FAKE_ROOT}"
  }

  teardown() {
    # The registry fixture is reaped even under KEEP_UP — it is capture-only scaffolding,
    # not part of the skeleton a debugger keeps up.
    kill -- -"${REGISTRY_PID}" 2>/dev/null || true
    if [[ "${KEEP_UP:-0}" == "1" ]]; then
      log "KEEP_UP=1 — leaving the skeleton running on ${BASE_URL} (pid ${BOOT_PID})"
      return
    fi
    # Job control made BOOT_PID a process-group leader; kill the whole group.
    kill -- -"${BOOT_PID}" 2>/dev/null || true
    pkill -f "tai serve .*--port ${STUDIO_PORT}" 2>/dev/null || true
    # The status is the kill's own; the wait is for the server's end, after which nothing
    # starts a compute.
    wait "${BOOT_PID}" 2>/dev/null || true
    end_sandbox_computes
  }
  trap teardown EXIT

  # Registry readiness: fail loudly if the fixture never bound, rather than capturing
  # an install dialog that meets a dead upstream.
  registry_ready=0
  for _ in $(seq 1 30); do
    if [[ "$(curl -s -m 2 "${REGISTRY_URL}/healthz" 2>/dev/null || true)" == *'"OK"'* ]]; then
      registry_ready=1; break
    fi
    sleep 1
  done
  [[ "${registry_ready}" == 1 ]] || { tail -40 "${REGISTRY_LOG}" >&2; die "the marketplace registry never answered ${REGISTRY_URL}/healthz"; }
  log "marketplace registry is up"
fi

# --- 5. Wait for readiness --------------------------------------------------
# /health returning the literal OK proves BOTH the server is up AND the health
# router beat the SPA catch-all (otherwise it would serve index.html). First run
# builds the SPA + resolves the agent deps, so allow a generous window.
log "waiting for ${BASE_URL}/health (up to 600s)"
ready=0
for _ in $(seq 1 600); do
  # A self-booted skeleton that exits early is a hard failure — its log is the
  # diagnosis. A TAI_E2E_TARGET run booted nothing, so it only polls the target.
  if [[ -z "${TAI_E2E_TARGET:-}" ]] && ! kill -0 "${BOOT_PID}" 2>/dev/null; then
    log "boot process exited early — last 60 log lines:"; tail -60 "${BOOT_LOG}" >&2
    die "docs-demo skeleton failed to boot"
  fi
  if [[ "$(curl -s -m 2 "${BASE_URL}/health" 2>/dev/null || true)" == "OK" ]]; then
    ready=1; break
  fi
  sleep 1
done
if [[ "${ready}" != 1 ]]; then
  [[ -n "${TAI_E2E_TARGET:-}" ]] || tail -60 "${BOOT_LOG}" >&2
  die "/health never returned OK at ${BASE_URL}"
fi
log "target is up"

api() { curl -s -m 8 -H "x-api-key: ${DEMO_KEY}" -H "accept: application/json" "$@"; }

# create_or_keep <noun> <name> <path> <body>: POST a record to its create door. A name that is
# taken answers 409 "already exists": on a rerun the record persists, so that answer is kept;
# any other refusal dies with its status and body.
create_or_keep() {
  local what="$1 '$2'" path="$3" body="$4" reply status
  reply="$(api -w '\n%{http_code}' -H "content-type: application/json" -X POST "${BASE_URL}${path}" -d "${body}")" \
    || die "creating the ${what} got no answer from ${BASE_URL}"
  status="${reply##*$'\n'}"
  reply="${reply%$'\n'*}"
  case "${status}" in
    2??) ;;
    409)
      [[ "${reply}" == *"already exists"* ]] \
        || die "creating the ${what} was refused (HTTP 409): ${reply}"
      log "the ${what} already exists — kept"
      ;;
    *) die "creating the ${what} was refused (HTTP ${status}): ${reply}" ;;
  esac
}

# seed_preset <name> <base-tool> <fixed-kwargs> <description> [<more-fields>]: create a preset, or
# keep the one that stands. The kwargs and the further fields of its body are JSON objects.
seed_preset() {
  local name="$1" base_tool="$2" fixed_kwargs="$3" description="$4" more='{}' body
  [[ $# -lt 5 ]] || more="$5"
  body="$(NAME="${name}" BASE_TOOL="${base_tool}" KWARGS="${fixed_kwargs}" DESC="${description}" MORE="${more}" python3 -c '
import json, os
print(json.dumps({
    "name": os.environ["NAME"],
    "base_tool": os.environ["BASE_TOOL"],
    "description": os.environ["DESC"],
    "fixed_kwargs": json.loads(os.environ["KWARGS"]),
    **json.loads(os.environ["MORE"]),
}))')" || die "building the preset '${name}' body failed"
  create_or_keep preset "${name}" /api/presets "${body}"
}

# --- 6. Initialize the owner + seed a realistic membership (login + Members) ---
# Through the REAL public setup door and the REAL generic member-action invoke door
# (never poking Postgres): initialize the deployment (the owner principal + its admin key
# + the owner's password login), then invite an editor + a viewer and accept their invites
# (Active members), and leave one editor invite pending (a Pending invitation row) — a
# realistic membership directory. The owner's minted key is admin, so it authorizes every
# invoke below; no separate session is needed to populate the directory.
log "initializing the deployment via POST /api/setup (owner + first key + password login)"
DEMO_PASSWORD="demo-password-4242"
OWNER_EMAIL="ada.lovelace@demo.tai"

# POST /api/setup is the public, token-gated, ONE-SHOT owner-initializing door: it
# creates the owner principal, mints the owner's first (admin) key, and — the accounts
# provider is active — attaches the owner's password login from the request. The raw key
# is returned exactly ONCE; the runner owns it from here. Because the door is one-shot it
# 409s once any principal exists, and the key it minted is then unknowable, so an
# already-initialized deployment is a hard failure — bring the stack down and rerun.
setup_body="$(SETUP_TOKEN="${TAI_SETUP_TOKEN}" OWNER_EMAIL="${OWNER_EMAIL}" \
  OWNER_DISPLAY="Ada Lovelace" DEMO_PASSWORD="${DEMO_PASSWORD}" python3 -c '
import json, os
print(json.dumps({
    "setup_token": os.environ["SETUP_TOKEN"],
    "owner_display_name": os.environ["OWNER_DISPLAY"],
    "login": {"kind": "password", "email": os.environ["OWNER_EMAIL"], "password": os.environ["DEMO_PASSWORD"]},
}))')"
setup_resp="$(curl -s -m 8 -H "content-type: application/json" -H "accept: application/json" \
  -X POST "${BASE_URL}/api/setup" -d "${setup_body}")"
DEMO_KEY="$(printf '%s' "${setup_resp}" | python3 -c 'import json,sys; print(json.load(sys.stdin).get("data", {}).get("api_key", ""))' 2>/dev/null || true)"
if [[ "${DEMO_KEY}" != sk-* ]]; then
  case "${setup_resp}" in
    *'Already initialized'*) die "the deployment is already initialized — POST /api/setup 409s and the minted owner key is unknowable; bring the stack down ('docker compose -f ${E2E_DIR}/boot/compose.yaml down -v') and rerun" ;;
    *) die "POST /api/setup did not return an api_key: ${setup_resp}" ;;
  esac
fi
# The capture script (docs-screenshots.mjs) reads STUDIO_API_KEY; export the minted
# owner key so it authenticates every full-admin shot.
export STUDIO_API_KEY="${DEMO_KEY}"

# The owner and the id of its first key, as the setup door named them.
read -r SETUP_OWNER_ID SETUP_KEY_ID < <(printf '%s' "${setup_resp}" \
  | python3 -c 'import json,sys; d=json.load(sys.stdin)["data"]; print(d["owner_user_id"], d["key_user_id"])')
[[ -n "${SETUP_OWNER_ID:-}" && -n "${SETUP_KEY_ID:-}" ]] \
  || die "POST /api/setup did not name the owner and its key: ${setup_resp}"

# The page-scoped member action that creates a new member (invite a user). Its opaque
# catalog key is read from the LIVE catalog (GET /api/auth/member-actions) rather than
# encoded here — the runner never mints the key itself. Exactly one page-scoped action is
# expected (the invite); none or several is a seed fault, caught loudly.
INVITE_ACTION_KEY="$(api "${BASE_URL}/api/auth/member-actions" \
  | python3 -c 'import json,sys
data = json.load(sys.stdin).get("data", {})
page = [a for a in data.get("actions", []) if a.get("scope") == "page"]
print(page[0]["key"] if len(page) == 1 else "")' || true)"
[[ -n "${INVITE_ACTION_KEY}" ]] \
  || die "could not resolve a single page-scoped invite member-action from the catalog — the Members seed cannot create members"

# Invite a member through the generic member-action invoke door (the admin DEMO_KEY
# authorizes it, target_handle is null for a page action), then — when mode=accept —
# consume the one-time invite to set a password so the person reads as an Active member
# rather than a Pending invitation. A rerun whose email already exists carries no invite
# token and is treated as already-seeded.
seed_member() {
  local email="$1" role="$2" mode="${3:-invite}" resp token
  resp="$(api -H "content-type: application/json" -X POST "${BASE_URL}/api/auth/member-actions/invoke" \
    -d "$(ACTION_KEY="${INVITE_ACTION_KEY}" EMAIL="${email}" ROLE="${role}" python3 -c '
import json, os
print(json.dumps({
    "action_key": os.environ["ACTION_KEY"],
    "target_handle": None,
    "input": {"email": os.environ["EMAIL"], "role": os.environ["ROLE"]},
}))')")"
  # The minted invite token rides on the opaque result; a conflict rerun carries none.
  token="$(printf '%s' "${resp}" | python3 -c 'import json,sys; print(json.load(sys.stdin).get("data", {}).get("result", {}).get("invite_token", ""))' || true)"
  if [[ -z "${token}" ]]; then
    case "${resp}" in
      *'already registered'*) log "  ${email}: already seeded"; return 0 ;;
      *) die "seed_member ${email}: unexpected response: ${resp}" ;;
    esac
  fi
  if [[ "${mode}" == "accept" ]]; then
    api -H "content-type: application/json" -X POST "${BASE_URL}/api/login/invite/accept" \
      -d "{\"invite_token\":\"${token}\",\"password\":\"${DEMO_PASSWORD}\",\"password_confirm\":\"${DEMO_PASSWORD}\"}" >/dev/null \
      || die "seed_member ${email}: invite accept failed"
  fi
}

seed_member "grace.hopper@demo.tai"      editor accept
seed_member "alan.turing@demo.tai"       viewer accept
seed_member "katherine.johnson@demo.tai" editor  # left pending → a Pending invitation row

# Fail loudly before capture if the members directory is empty (a broken shot the .mjs
# would refuse anyway — but a clearer message here).
if ! api "${BASE_URL}/api/auth/members" | grep -q "${OWNER_EMAIL}"; then
  die "members list is missing the seeded owner — the Members screen would be empty"
fi

# --- 7. Mint the owned key (the capability-scoped screens) ------------------
# The scoped Studio shots authenticate as a NON-admin OWNED key. Minting one through
# the REAL /api/auth/api-keys door (as the admin DEMO_KEY) stamps its owner_user_id
# (the seeded editor) and fences it with a jq condition, so its capability projection
# — and thus the scoped nav + tools slice — covers only the tools / interactions /
# notifications / auth surfaces. An owned key is restricted: it reads only the records
# and asks its own acts wrote, so the notification and the PENDING question are
# written by their seeds AS the owned key — the rows the scoped inboxes render.
log "minting the scoped owned key"

# The owned key's identity: the id it is minted under, and the `key` its own acts
# stamp on the records it writes; the key's owner_user_id (grace, resolved below)
# marks it owned.
OWNED_KEY_ID="svc-demo-owned"

# The owner identity: the seeded editor (grace). Read her platform principal user_id back
# from the Members directory — robust across reruns (the row persists in the compose
# Postgres) by matching her email among the members and taking her principal's user_id.
# Empty on no match → the die below fires.
MEMBER_USER_ID="$(api "${BASE_URL}/api/auth/members" \
  | python3 -c 'import json,sys; members=json.load(sys.stdin)["data"]["members"]; print(next((m["principals"][0]["user_id"] for m in members if m["email"]=="grace.hopper@demo.tai" and m["principals"]), ""))' || true)"
[[ -n "${MEMBER_USER_ID}" ]] || die "could not resolve the seeded editor's user_id — the scoped owner is unknown"

# The jq fence: the owned key reaches only these route prefixes, so its projection
# (the scoped nav + tools slice) is limited to them. It must cover EVERY door the
# scoped pages hit: /api/tools* (tools list + tags) AND /api/tool-meta* (the tools
# page's organizational overlay — display names / folders / tags — read on mount; the
# path does NOT start with /api/tools, so it needs its own clause, else the scoped
# tools page meets a loud overlay-read error), /api/tool-runs* (the background-runs
# door — the one tool-run door a non-admin key reaches, as /api/run-tool is admin-only —
# so reaching it makes the projection's `tools` list the full registry rather than
# empty, and the owned key raises its own pending question through it; without
# it a non-admin key projects ZERO tools and the scoped tools page is empty), /api/interactions* (the
# inbox SSE stream + answer door) AND /api/channels (the interactions ChannelsCard),
# /api/notifications* (the notifications inbox), and /api/auth* (the shell's /me
# projection + the settings self-service surfaces). The only non-public scope with a
# route mapping in this boot is 'studio' (studio_authed → studio), so the key carries
# THAT scope and the fence narrows it — '*' has no mapping and the mint door rejects it.
OWNED_CONDITION='(.request.path | startswith("/api/tools")) or (.request.path | startswith("/api/tool-meta")) or (.request.path | startswith("/api/tool-runs")) or (.request.path | startswith("/api/interactions")) or (.request.path | startswith("/api/channels")) or (.request.path | startswith("/api/notifications")) or (.request.path | startswith("/api/auth"))'

# Mint is NOT idempotent (a duplicate user_id hits the door's duplicate guard) and a
# raw key is returned ONLY at mint, so revoke any prior owned key first, then re-mint
# to obtain a fresh raw sk- key. The revoke 404s on a first run — ignored. (The key
# the mint-claim-link shot mints live needs no pre-revoke: its frame deletes it.)
api -X DELETE "${BASE_URL}/api/auth/api-keys/${OWNED_KEY_ID}" >/dev/null 2>&1 || true

# Build the mint body with python3 (robust JSON quoting for the jq condition).
mint_body="$(OWNER_USER_ID="${MEMBER_USER_ID}" OWNED_CONDITION="${OWNED_CONDITION}" OWNED_KEY_ID="${OWNED_KEY_ID}" python3 -c '
import json, os
print(json.dumps({
    "user_id": os.environ["OWNED_KEY_ID"],
    "description": "Demo owned service key",
    "scopes": ["studio"],
    "owner_user_id": os.environ["OWNER_USER_ID"],
    "condition": {"content": os.environ["OWNED_CONDITION"]},
}))')"
mint_resp="$(api -H "content-type: application/json" -X POST "${BASE_URL}/api/auth/api-keys" -d "${mint_body}")"
# The mint reply is `{"data": {"api_key": "sk-…", "key_fingerprint": "…"}}` — the raw
# sk- key (surfaced exactly once) is `data.api_key`, alongside the key's per-mint
# fingerprint. We only need the raw key here.
OWNED_KEY="$(printf '%s' "${mint_resp}" | python3 -c 'import json,sys; print(json.load(sys.stdin)["data"]["api_key"])' 2>/dev/null || true)"
[[ "${OWNED_KEY}" == sk-* ]] || die "minting the scoped owned key failed: ${mint_resp}"
export STUDIO_OWNED_KEY="${OWNED_KEY}"
owned_api() { curl -s -m 8 -H "x-api-key: ${OWNED_KEY}" -H "accept: application/json" "$@"; }

# --- 8. Seed the screens -----------------------------------------------------
# The identity the demo key resolves to, read back from its own projection rather than
# assumed: the seeded routes and hooks run as it.
DEMO_USER_ID="$(api "${BASE_URL}/api/auth/me" \
  | python3 -c 'import json,sys; print(json.load(sys.stdin)["data"]["user_id"])' 2>/dev/null || true)"
[[ -n "${DEMO_USER_ID}" ]] || die "could not resolve the demo key's own user_id — the seeded routes and hooks have no execution key"

# Deterministic inboxes and threads across reruns: the compose Redis persists, and neither
# store exposes an HTTP clear door, so a rerun would stack another copy of every seeded
# question, notification and exchange. db 2 holds ONLY the interactions and the
# notifications, db 5 ONLY the conversation routes and records, so the flush touches no
# seeded key (db 0). A TAI_E2E_TARGET run has no such stack: the target's state is captured
# as it stands.
if [[ -z "${TAI_E2E_TARGET:-}" ]]; then
  for redis_db in 2 5; do
    docker compose -f "${E2E_DIR}/boot/compose.yaml" exec -T redis redis-cli -n "${redis_db}" FLUSHDB >/dev/null \
      || die "could not flush the compose Redis db ${redis_db} — the inboxes and the threads would not be deterministic"
  done
else
  log "TAI_E2E_TARGET is set — the target's interactions (db 2) and conversations (db 5) are not flushed"
fi

# Each screen's seed runs in this shell: it writes through `api` (the owner's key),
# `create_or_keep` and `seed_preset` (the same key) and `owned_api` (the owned key), stops the
# run through `die`, reads BASE_URL, E2E_DIR, DEMO_USER_ID, MEMBER_USER_ID, SETUP_OWNER_ID,
# SETUP_KEY_ID, OWNER_EMAIL and DEMO_PASSWORD, and exports what its screen's frames read.
for seed_file in "${E2E_DIR}"/docs-demo/seed/*.sh; do
  # shellcheck source=/dev/null
  source "${seed_file}"
done

# --- 9. Capture every screen (light + dark) ---------------------------------
log "capturing screenshots into ${OUT_DIR}"
STUDIO_URL="${BASE_URL}" OUT_DIR="${OUT_DIR}" node "${E2E_DIR}/scripts/docs-screenshots.mjs"

# --- 10. Refresh the tai-studio README shell shots ---------------------------
# The README shell set: the two shots README.md embeds (tools and tool-run, light
# theme); refresh them from the SAME capture so there is a single source of truth and
# no stale branding lingers. A run narrowed with ONLY captures a subset, so it leaves
# the README set alone: refreshing part of it from one build and the rest from an older
# one is exactly the mix this step exists to prevent.
README_SHOTS_DIR="${STUDIO_REPO}/docs/screenshots"
if [[ -n "${ONLY:-}" ]]; then
  log "ONLY is set — README shell shots in ${README_SHOTS_DIR} left untouched"
else
  mkdir -p "${README_SHOTS_DIR}"
  for shot in tools-light tool-run-light; do
    cp "${OUT_DIR}/${shot}.png" "${README_SHOTS_DIR}/${shot}.png"
  done
  log "refreshed ${README_SHOTS_DIR} (the README's 2 shell shots)"
fi

# Success: drop the boot log. On any failure path execution exits before this line
# (via die, or set -e on the capture/refresh steps), so the log survives on disk
# for post-mortem (the readiness dies also tail it first).
[[ -n "${TAI_E2E_TARGET:-}" ]] || rm -f "${BOOT_LOG}" "${REGISTRY_LOG}"
log "done — $(count_pngs "${OUT_DIR}") PNGs in ${OUT_DIR}, $(count_pngs "${README_SHOTS_DIR}") in ${README_SHOTS_DIR}"
