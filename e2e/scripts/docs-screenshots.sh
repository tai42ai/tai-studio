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
#   2. waits for /health, then seeds the demo accounts, the scoped surfaces (an
#      owned key plus the notification + pending question it writes itself), the
#      named settings profile the Profiles tab lists, the conversation route
#      whose threads the Conversations screen reads, two web routes whose entry
#      gates the entry-gate panel reads, the stored files the Storage screens list
#      (uploaded from docs-demo/templates), the agent the session-open screen chooses and
#      two sessions of it, and the platform state store
#      (a declared state with an attached template, subject records and a consumer hook —
#      its own dedicated database, created in §3b and migrated by boot.sh);
#   3. captures every screen in both themes with e2e/scripts/docs-screenshots.mjs
#      (which FAILS the run rather than shipping an empty/broken shot); and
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
# door (§7e3), never served from that folder. The store keeps its default of creating
# directories, so a nested id (`jq/gate`) gets its parent.
STORAGE_DIR="${TMPDIR:-/tmp}/tai-docs-demo-storage"
rm -rf "${STORAGE_DIR}"
mkdir -p "${STORAGE_DIR}"
export STORAGE_LOCAL_ROOT_PATH="${STORAGE_DIR}"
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
    python3 "${E2E_DIR}/docs-demo/marketplace-registry.py" >"${REGISTRY_LOG}" 2>&1 </dev/null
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

# Write seeded rows through the skeleton's own runs-index store into the boot's `default`
# database; the arguments are seed_run_index.py's.
seed_run_index() {
  TAI_DATABASE_DEFAULT_PG_HOST="${TAI_DATABASE_DEFAULT_PG_HOST:-127.0.0.1}" \
    TAI_DATABASE_DEFAULT_PG_PORT="${PG_HOST_PORT:-55432}" \
    TAI_DATABASE_DEFAULT_PG_USER="${TAI_DATABASE_DEFAULT_PG_USER:-postgres}" \
    TAI_DATABASE_DEFAULT_PG_PASSWORD="${TAI_DATABASE_DEFAULT_PG_PASSWORD:-postgres}" \
    TAI_DATABASE_DEFAULT_PG_DB="${TAI_DATABASE_DEFAULT_PG_DB:-tai}" \
    "${MONOREPO_DIR}/.venv/bin/python" "${E2E_DIR}/docs-demo/monitoring-plugin/seed_run_index.py" "$@"
}

# The runs-index rows of the docs-demo backend's seeded traces, as the owner's runs through
# the key setup minted: the Runs tab lists them and their traces open, since a trace is
# served only to the caller whose runs-index row names it and the backend seeds its traces
# in memory, never through a dispatch. A target stack keeps its own index.
if [[ -z "${TAI_E2E_TARGET:-}" ]]; then
  read -r SETUP_OWNER_ID SETUP_KEY_ID < <(printf '%s' "${setup_resp}" \
    | python3 -c 'import json,sys; d=json.load(sys.stdin)["data"]; print(d["owner_user_id"], d["key_user_id"])')
  [[ -n "${SETUP_OWNER_ID:-}" && -n "${SETUP_KEY_ID:-}" ]] \
    || die "POST /api/setup did not name the owner and its key: ${setup_resp}"
  log "seeding the runs-index rows of the docs-demo traces for ${SETUP_OWNER_ID}"
  seed_run_index --principal "${SETUP_OWNER_ID}" --key "${SETUP_KEY_ID}" \
    || die "seeding the runs-index rows of the docs-demo traces failed"
fi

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

# --- 7c. Seed the capability-scoped surfaces (owned key + its own inbox rows) ---
# The scoped Studio shots authenticate as a NON-admin OWNED key. Minting one through
# the REAL /api/auth/api-keys door (as the admin DEMO_KEY) stamps its owner_user_id
# (the seeded editor) and fences it with a jq condition, so its capability projection
# — and thus the scoped nav + tools slice — covers only the tools / interactions /
# notifications / auth surfaces. An owned key is restricted: it reads only the records
# and asks its own acts wrote, so the notification and the PENDING question below are
# written through calls made AS the owned key — the rows the scoped inboxes render.
log "seeding the scoped owned key + its own inbox rows"

# The owned key's identity: the id it is minted under, and the `key` its own acts
# stamp on the records it writes; the key's owner_user_id (grace, resolved below)
# marks it owned.
OWNED_KEY_ID="svc-demo-owned"

# The owner identity: the seeded editor (grace). Read her platform principal user_id back
# from the Members directory — robust across reruns (the row persists in the compose
# Postgres) by matching her email among the members and taking her principal's user_id.
# Empty on no match → the die below fires.
OWNER_USER_ID="$(api "${BASE_URL}/api/auth/members" \
  | python3 -c 'import json,sys; members=json.load(sys.stdin)["data"]["members"]; print(next((m["principals"][0]["user_id"] for m in members if m["email"]=="grace.hopper@demo.tai" and m["principals"]), ""))' || true)"
[[ -n "${OWNER_USER_ID}" ]] || die "could not resolve the seeded editor's user_id — the scoped owner is unknown"

# The jq fence: the owned key reaches only these route prefixes, so its projection
# (the scoped nav + tools slice) is limited to them. It must cover EVERY door the
# scoped pages hit: /api/tools* (tools list + tags) AND /api/tool-meta* (the tools
# page's organizational overlay — display names / folders / tags — read on mount; the
# path does NOT start with /api/tools, so it needs its own clause, else the scoped
# tools page meets a loud overlay-read error), /api/tool-runs* (the background-runs
# door — the one tool-run door a non-admin key reaches, as /api/run-tool is admin-only —
# so reaching it makes the projection's `tools` list the full registry rather than
# empty, and the owned key raises its own pending question through it, below; without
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
# the mint-claim-link shot mints live needs no pre-revoke: that action mints a unique
# per-invocation user_id, so it never collides with a persisted row.)
api -X DELETE "${BASE_URL}/api/auth/api-keys/${OWNED_KEY_ID}" >/dev/null 2>&1 || true

# Build the mint body with python3 (robust JSON quoting for the jq condition).
mint_body="$(OWNER_USER_ID="${OWNER_USER_ID}" OWNED_CONDITION="${OWNED_CONDITION}" OWNED_KEY_ID="${OWNED_KEY_ID}" python3 -c '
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

# Deterministic inboxes across reruns: the interactions store AND the internal
# notifications sink share the dedicated interactions Redis (db 2, isolated from the
# access-control db 0), and neither exposes an HTTP clear door — so flush db 2 before
# seeding the two inbox rows below. Without this, every rerun against the persisted
# backend stacks another copy of the same question/notification and the scoped inboxes
# read as duplicated. db 2 holds ONLY interactions/notifications state, so the flush
# never touches the seeded api keys (db 0).
# The flush resets this runner's own compose Redis. A TAI_E2E_TARGET run has no such
# stack, so the target's interactions state is captured as it stands.
if [[ -z "${TAI_E2E_TARGET:-}" ]]; then
  docker compose -f "${E2E_DIR}/boot/compose.yaml" exec -T redis redis-cli -n 2 FLUSHDB >/dev/null \
    || die "could not flush the interactions Redis (db 2) — the scoped inboxes would not be deterministic"
else
  log "TAI_E2E_TARGET is set — the target's interactions state (db 2) is not flushed"
fi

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

# The env key the preset-kwargs shots' secret-reference row picks. Written before any run
# is parked: a config apply retires the serving epoch and fails every run in flight, the
# pending questions below among them.
env_resp="$(api -H "content-type: application/json" -X POST "${BASE_URL}/api/config/env" \
  -d '{"env":{"SERVICE_API_TOKEN":"s3cr3t"}}')"
case "${env_resp}" in
  *'"data"'*) : ;;
  *) die "seeding the env key SERVICE_API_TOKEN failed: ${env_resp}" ;;
esac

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

# Confirm both inbox rows are readable AS the owned key before capture: page the authed
# pending door (GET /api/interactions, following next_cursor) for the pending question, and
# a direct read of the notifications feed.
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
if ! owned_api "${BASE_URL}/api/notifications" | grep -q "nightly export finished"; then
  die "the owned key's notification is not in its feed — the scoped-notifications screen would be empty"
fi

# --- 7d. Seed a settings profile (Profiles-tab screen) ----------------------
# One named profile through the REAL profile PUT door (create-or-replace: a rerun
# simply appends a version, so it is idempotent against the persisted store). A small
# fixed env map with exactly ONE secret-marked key (UPSTREAM_API_TOKEN, listed in
# secret_keys) so the profile is an honest secret holder. The profiles-tab shot
# switches to the Profiles tab and waits on this profile's row.
log "seeding the 'production' settings profile"
profile_body='{"description":"Production fleet settings","env":{"LOG_LEVEL":"info","REQUEST_TIMEOUT_SECONDS":"30","UPSTREAM_API_TOKEN":"prod-upstream-secret-value"},"secret_keys":["UPSTREAM_API_TOKEN"]}'
profile_resp="$(api -H "content-type: application/json" -X PUT "${BASE_URL}/api/config/profiles/production" -d "${profile_body}")"
# Verify through the LIST route (the shot's own source): the profile name must be
# present, else the Profiles tab would frame an empty table.
if ! api "${BASE_URL}/api/config/profiles" | grep -q '"production"'; then
  die "the seeded 'production' profile is not in the profiles list — the Profiles-tab screen would be empty (PUT reply: ${profile_resp})"
fi

# --- 7d2. Seed the presets (Presets screen) ---------------------------------
# Two named presets over the reference tool `studio_demo_echo` (base tool + fixed
# `message` kwarg baked in) and one saved model call (a preset over `model_call` with its
# instructions, tools and step bound baked in) through the REAL create door, which calls no
# model, so the Presets screen's list renders a populated, DETERMINISTIC table — the list
# columns (Name, Base tool, Description, Active version, Tags, Combos) carry no timestamps,
# so no `nondeterministic` flag. A preset's name IS a live tool name, so these three also
# appear as tools in the tools/scoped-tools shots (an expected regen diff).
#
# Create is NOT idempotent (a duplicate name hits the store's name pre-check), so a
# rerun against the persisted versioning store answers 409 "already exists" — the
# record persists, so that answer is kept; any other refusal dies with its status and
# body. The LIST read below is the shot's own source and is the authoritative
# post-condition: every name must be present or the table is short.
log "seeding the demo presets (studio_demo_echo variants + a saved model call)"
seed_preset() {
  local name="$1" base_tool="$2" fixed_kwargs="$3" description="$4" body reply status
  body="$(NAME="${name}" BASE_TOOL="${base_tool}" KWARGS="${fixed_kwargs}" DESC="${description}" python3 -c '
import json, os
print(json.dumps({
    "name": os.environ["NAME"],
    "base_tool": os.environ["BASE_TOOL"],
    "description": os.environ["DESC"],
    "fixed_kwargs": json.loads(os.environ["KWARGS"]),
}))')" || die "building the preset '${name}' body failed"
  reply="$(api -w '\n%{http_code}' -H "content-type: application/json" -X POST "${BASE_URL}/api/presets" -d "${body}")" \
    || die "creating the preset '${name}' got no answer from ${BASE_URL}"
  status="${reply##*$'\n'}"
  reply="${reply%$'\n'*}"
  case "${status}" in
    2??) ;;
    409)
      [[ "${reply}" == *"already exists"* ]] \
        || die "creating the preset '${name}' was refused (HTTP 409): ${reply}"
      log "the preset '${name}' already exists — kept"
      ;;
    *) die "creating the preset '${name}' was refused (HTTP ${status}): ${reply}" ;;
  esac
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

# The seeded editor's runs of the two echo presets: the owner reads the presets and not the
# editor's rows, so the Runs tab lists them as facts only. A target stack keeps its own index.
if [[ -z "${TAI_E2E_TARGET:-}" ]]; then
  log "seeding the runs-index rows of ${OWNER_USER_ID}'s runs of the demo presets"
  seed_run_index --principal "${OWNER_USER_ID}" --preset morning_greeting --preset shift_handover \
    || die "seeding the runs-index rows of the demo presets' runs failed"
fi

# --- 7e. Seed the conversation route + its threads (Conversations screen) ---
# The Conversations shot deep-links a route's thread list beside one thread's transcript,
# so both must hold real records: a route is created through the REAL management door and
# four messages are then driven through the REAL authed api door, each running a turn whose
# answer is stored and read back by the screen's own read doors.
#
# The target is a TOOL (`studio_demo_echo`) rather than an agent: a tool turn needs no LLM
# credentials and answers identically every run, so the transcript is reproducible. The jq
# `start_expr` maps the inbound message onto the tool's `message` kwarg (the default
# mapping also passes `sender`, which that tool does not take) and `reply_expr` maps the
# echoed text onto the reply the visitor gets.
log "seeding the conversation route + its threads"
CONVERSATION_ROUTE="docs-demo-chat"

# Deterministic threads across reruns: the routing rows AND every conversation record live
# in the conversations Redis (db 5), which the compose backend persists, so a rerun would
# stack another pair of exchanges onto the same threads and the shot would read as a
# duplicated conversation. Flush db 5 first — it holds ONLY conversation state — then seed
# the route into it.
# The flush resets this runner's own compose Redis; a TAI_E2E_TARGET run captures the
# target's conversation state as it stands.
if [[ -z "${TAI_E2E_TARGET:-}" ]]; then
  docker compose -f "${E2E_DIR}/boot/compose.yaml" exec -T redis redis-cli -n 5 FLUSHDB >/dev/null \
    || die "could not flush the conversations Redis (db 5) — the Conversations screen would not be deterministic"
else
  log "TAI_E2E_TARGET is set — the target's conversation state (db 5) is not flushed"
fi

# The identity the demo key resolves to, read back from its own projection rather than
# assumed: it is the route's `runs_as`, the identity every turn runs AS.
DEMO_USER_ID="$(api "${BASE_URL}/api/auth/me" \
  | python3 -c 'import json,sys; print(json.load(sys.stdin)["data"]["user_id"])' 2>/dev/null || true)"
[[ -n "${DEMO_USER_ID}" ]] || die "could not resolve the demo key's own user_id — the conversation route has no execution key"

# A reply per inbound message, mapped from the echoed text, so the transcript reads
# as a conversation and not as an echo of itself.
CONVERSATION_REPLY_EXPR='if (.original | test("where|status"; "i")) then
  "Your task completed this morning — reference is TAI42-99183, and the summary is ready to view."
elif (.original | test("restart|rerun"; "i")) then
  "Done — I have restarted it for you; it is running again now and the fresh summary is due shortly."
else
  "Thanks for getting in touch — I have passed this to the team and someone will reply here shortly."
end'

# `door=api` demands an absolute https `callback_url`, but nothing is ever POSTed to it:
# every message below waits for its turn inline, which suppresses the callback. The sink is
# therefore a reserved `.invalid` host — a demo has no real answer sink, and naming a
# reachable one would invite a delivery this run never intends to make.
route_body="$(EXECUTION_KEY="${DEMO_USER_ID}" REPLY_EXPR="${CONVERSATION_REPLY_EXPR}" python3 -c '
import json, os
print(json.dumps({
    "door": "api:conversations-messages",
    "target_kind": "tool",
    "target_name": "studio_demo_echo",
    "start_expr": {"content": "{message: .message}"},
    "reply_expr": {"content": os.environ["REPLY_EXPR"]},
    "runs_as": os.environ["EXECUTION_KEY"],
    "callback_url": "https://docs-demo.invalid/conversations/answers",
}))')"
route_resp="$(api -H "content-type: application/json" -X POST "${BASE_URL}/api/conversations/${CONVERSATION_ROUTE}" -d "${route_body}")"
case "${route_resp}" in
  *'"route_name"'*) : ;;
  *) die "creating the demo conversation route failed: ${route_resp}" ;;
esac

# One message through the api door, printing the thread it opened. `wait_seconds` makes the
# door wait for the turn and confirm the record DELIVERED inline (the callback is suppressed
# on that path), so every row shows a settled "Delivered" state rather than a delivery still
# chasing a sink that does not exist. A reply that did not arrive inline is a broken seed:
# the shot would show a half-finished turn, so it dies here.
send_conversation_message() {
  local external_user_id="$1" text="$2" resp
  resp="$(api -H "content-type: application/json" \
    -X POST "${BASE_URL}/api/conversations/${CONVERSATION_ROUTE}/messages" \
    -d "$(EXTERNAL_USER_ID="${external_user_id}" TEXT="${text}" python3 -c '
import json, os
print(json.dumps({"external_user_id": os.environ["EXTERNAL_USER_ID"], "text": os.environ["TEXT"], "wait_seconds": 30}))')")"
  case "${resp}" in
    *'"answer"'*) : ;;
    *) die "the conversation message from ${external_user_id} was not answered inline: ${resp}" ;;
  esac
  printf '%s' "${resp}" | python3 -c 'import json,sys; print(json.load(sys.stdin)["data"]["thread_id"])'
}

# Three addresses so the thread LIST is a list, and two exchanges on the one the shot opens
# so its transcript reads as a conversation. Ada speaks last, so her thread is the newest —
# the listing's own order — and it is her thread the capture deep-links.
send_conversation_message "grace.hopper@demo.tai" "Are you available in the Netherlands?" >/dev/null
send_conversation_message "alan.turing@demo.tai" "Where has my request got to?" >/dev/null
send_conversation_message "ada.lovelace@demo.tai" "Hi — where is my request? It should have completed on Tuesday." >/dev/null
CONVERSATION_THREAD="$(send_conversation_message "ada.lovelace@demo.tai" "Thanks. Can you restart it for me instead?")"
export STUDIO_CONVERSATION_ROUTE="${CONVERSATION_ROUTE}"
export STUDIO_CONVERSATION_THREAD="${CONVERSATION_THREAD}"

# --- 7e2. Seed two web routes + their entry gates (the entry-gate panel) ------
# Two routes on the `web` channel through the same management door as the conversation
# route above, each texted at its own name as its identity: `relay`, whose entry gate is
# turned on with one live code labelled `launch`, and `relay-open`, gate off and no code.
# The gates are written through the web channel's own gate doors. A rerun against the
# persisted store first revokes every live code on both identities, so each holds exactly
# the codes seeded here.
log "seeding the web routes + their entry gates"
GATE_ROUTE="relay"
GATE_OPEN_ROUTE="relay-open"
GATE_BASE="${BASE_URL}/api/channels/web/gates"

seed_web_route() {
  local name="$1" body resp
  body="$(ROUTE="${name}" EXECUTION_KEY="${DEMO_USER_ID}" python3 -c '
import json, os
print(json.dumps({
    "door": "channel:web",
    "our_identity": os.environ["ROUTE"],
    "target_kind": "tool",
    "target_name": "studio_demo_echo",
    "start_expr": {"content": "{message: .message}"},
    "runs_as": os.environ["EXECUTION_KEY"],
}))')"
  resp="$(api -H "content-type: application/json" -X POST "${BASE_URL}/api/conversations/${name}" -d "${body}")"
  case "${resp}" in
    *'"route_name"'*) : ;;
    *) die "creating the web route '${name}' failed: ${resp}" ;;
  esac
}

# Revoke every live code on one identity, read through the gate read door.
revoke_entry_codes() {
  local identity="$1" code_ids code_id
  code_ids="$(api "${GATE_BASE}/${identity}" | python3 -c 'import json,sys
for code in json.load(sys.stdin)["data"]["codes"]:
    print(code["code_id"])')" \
    || die "could not read the entry gate on '${identity}'"
  for code_id in ${code_ids}; do
    api -X DELETE "${GATE_BASE}/${identity}/codes/${code_id}" | grep -q '"revoked"' \
      || die "could not revoke entry code ${code_id} on '${identity}'"
  done
}

# Set one identity's gate flag (a JSON boolean) through the toggle door.
set_entry_gate() {
  local identity="$1" enabled="$2"
  api -H "content-type: application/json" -X PUT "${GATE_BASE}/${identity}" \
    -d "{\"enabled\":${enabled}}" \
    | ENABLED="${enabled}" python3 -c 'import json,os,sys
assert json.load(sys.stdin)["data"]["enabled"] is (os.environ["ENABLED"] == "true")' \
    || die "could not set the entry gate on '${identity}' to ${enabled}"
}

seed_web_route "${GATE_ROUTE}"
seed_web_route "${GATE_OPEN_ROUTE}"
revoke_entry_codes "${GATE_ROUTE}"
revoke_entry_codes "${GATE_OPEN_ROUTE}"
set_entry_gate "${GATE_ROUTE}" true
set_entry_gate "${GATE_OPEN_ROUTE}" false
api -H "content-type: application/json" -X POST "${GATE_BASE}/${GATE_ROUTE}/codes" \
  -d '{"label":"launch","expires_at":null}' | grep -q '"code_id"' \
  || die "could not mint the 'launch' entry code on '${GATE_ROUTE}'"
# The gate read is the panel's own source: `relay` must be on with exactly the `launch`
# code, `relay-open` off with none.
api "${GATE_BASE}/${GATE_ROUTE}" | python3 -c 'import json,sys
gate = json.load(sys.stdin)["data"]
assert gate["enabled"] is True and [c["label"] for c in gate["codes"]] == ["launch"], gate' \
  || die "the entry gate on '${GATE_ROUTE}' is not on with exactly the 'launch' code"
api "${GATE_BASE}/${GATE_OPEN_ROUTE}" | python3 -c 'import json,sys
gate = json.load(sys.stdin)["data"]
assert gate["enabled"] is False and gate["codes"] == [], gate' \
  || die "the entry gate on '${GATE_OPEN_ROUTE}' is not off with no code"
export STUDIO_ENTRY_GATE_ROUTE="${GATE_ROUTE}"
export STUDIO_ENTRY_GATE_OPEN_ROUTE="${GATE_OPEN_ROUTE}"

# --- 7e3. Seed the stored files (the Storage screens) -------------------------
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

# --- 7e4. Seed an agent + two sessions of it (the session-open screen) --------
# One agent on the scripted kind the manifest loads, which calls no model, and two sessions
# opened on it through the REAL doors. The session-open screen chooses the agent by its name.
log "seeding the 'assistant' agent + its two sessions"
agent_resp="$(api -H "content-type: application/json" -X POST "${BASE_URL}/api/agents" \
  -d '{"name":"assistant","kind":"e2e-fake-kind","instructions":"Answer in one line."}')"
case "${agent_resp}" in
  *'"data"'*) : ;;
  *) die "creating the agent 'assistant' failed: ${agent_resp}" ;;
esac
for _ in 1 2; do
  session_resp="$(api -H "content-type: application/json" -X POST "${BASE_URL}/api/sessions" \
    -d '{"agent":"assistant"}')"
  case "${session_resp}" in
    *'"data"'*) : ;;
    *) die "opening a session of 'assistant' failed: ${session_resp}" ;;
  esac
done
api "${BASE_URL}/api/sessions?agent=assistant" | python3 -c 'import json,sys
listing = json.load(sys.stdin)["data"]
assert listing["total"] == 2, listing' \
  || die "the sessions list does not hold exactly the two sessions of 'assistant'"

# --- 7f. Seed the platform state store (the States screens) ------------------
# One declared state, one uploaded template attached to it, a second typed template left
# unattached (the state-template screen's frame), two subject records (one
# written straight through the record door, one built by a `set_by_key` delta so the
# record page's Writes audit carries an `api:states`-door row), and one consumer (a hook
# whose subject kind the state declares, so the Consumers tab lists it). Every body is
# built with python3 for safe JSON quoting; each step's LIST read is the authoritative
# post-condition, so a broken seed dies here rather than shipping an empty States shot.
#
# Idempotent against the persisted compose Postgres: the declaration PUT and record PUT
# are create-or-replace, the module PUT carries `?replace=true`, the delta carries a
# fixed `op_id` the store's op-ledger dedupes, and the attachment + hook are re-created after
# a best-effort delete.
log "seeding the state store (state + template attachment + records + a consumer hook)"
STATE_NAME="notes"
STATE_TEMPLATE="preferences"
# The subject's conversation-target scope (a real demo tool; target_kind is agent|tool).
STATE_TARGET_KIND="tool"
STATE_TARGET_NAME="studio_demo_echo"
REC_BASE="${BASE_URL}/api/states/${STATE_NAME}/records/${STATE_TARGET_KIND}/${STATE_TARGET_NAME}"

# 1. Declare the state: a small generic schema (a keyed `items` list), the subject kinds
#    it serves (thread + the platform `person` kind) with `thread` the default.
declaration_body="$(python3 -c '
import json
print(json.dumps({"declaration": {
    "name": "notes",
    "description": "Per-subject notes — a keyed list of items, one document per subject.",
    "schema": {
        "type": "object",
        "properties": {
            "items": {
                "type": "array",
                "title": "Items",
                "items": {
                    "type": "object",
                    "properties": {
                        "id": {"type": "string", "title": "Id"},
                        "text": {"type": "string", "title": "Text"},
                    },
                    "required": ["id"],
                },
            }
        },
    },
    "subject_kinds": ["thread", "person"],
    "default_subject_kind": "thread",
}}))')"
decl_resp="$(api -H "content-type: application/json" -X PUT "${BASE_URL}/api/states/${STATE_NAME}" -d "${declaration_body}")"
case "${decl_resp}" in
  *'"data"'*) : ;;
  *) die "declaring state '${STATE_NAME}' failed: ${decl_resp}" ;;
esac

# 2. Upload a template document and attach it on the state at `prefs` (a read-only subtree
#    the Declaration tab badges and the Modules tab lists). Mount is re-created after a
#    best-effort detach so a rerun does not hit the already-attached conflict; the program
#    drops the subtree from the records an earlier run wrote.
template_body="$(python3 -c '
import json
print(json.dumps({"document": {
    "kind": "state-template",
    "name": "preferences",
    "description": "Per-subject display preferences.",
    "schema": {
        "type": "object",
        "properties": {"locale": {"type": "string", "title": "Locale"}},
    },
    "parameters": {},
    "regimes": [],
}}))')"
template_resp="$(api -H "content-type: application/json" -X PUT "${BASE_URL}/api/state-templates/${STATE_TEMPLATE}?replace=true" -d "${template_body}")"
case "${template_resp}" in
  *'"data"'*) : ;;
  *) die "uploading state template '${STATE_TEMPLATE}' failed: ${template_resp}" ;;
esac
api -H "content-type: application/json" -X DELETE "${BASE_URL}/api/states/${STATE_NAME}/attachments/${STATE_TEMPLATE}" \
  -d '{"migration":{"program":"del(.prefs)"}}' >/dev/null 2>&1 || true
attach_resp="$(api -H "content-type: application/json" -X PUT "${BASE_URL}/api/states/${STATE_NAME}/attachments/${STATE_TEMPLATE}" \
  -d '{"path":["prefs"],"parameters":{},"declarations":{}}')"
case "${attach_resp}" in
  *'"data"'*) : ;;
  *) die "attaching template '${STATE_TEMPLATE}' on '${STATE_NAME}' failed: ${attach_resp}" ;;
esac

# 2b. A second, unattached template whose typed sections all render on the state-template
#     screen: a write policy, a parameter with a default, and trace writes on.
typed_template_body="$(python3 -c '
import json
print(json.dumps({"document": {
    "kind": "state-template",
    "name": "display",
    "description": "Per-subject display density, one policy per field.",
    "schema": {
        "type": "object",
        "properties": {"density": {"type": "string", "title": "Density"}},
    },
    "parameters": {
        "default_density": {
            "schema": {"type": "string", "enum": ["compact", "comfortable"]},
            "default": "comfortable",
        }
    },
    "regimes": [{"path": ["density"], "regime": "single"}],
    "trace": {"enabled": True},
}}))')"
typed_resp="$(api -H "content-type: application/json" -X PUT "${BASE_URL}/api/state-templates/display?replace=true" -d "${typed_template_body}")"
case "${typed_resp}" in
  *'"data"'*) : ;;
  *) die "uploading state template 'display' failed: ${typed_resp}" ;;
esac

# 3. Two subject records. `t-001` is written whole through the record door; `t-002` is
#    seeded empty and then grown by a `set_by_key` delta, so its Writes audit shows both
#    an `api:states` replace and an `api:states` delta row.
rec1_resp="$(api -H "content-type: application/json" -X PUT "${REC_BASE}/thread/t-001" \
  -d '{"items":[{"id":"n1","text":"Acme welcome note — captured for the docs demo."}]}')"
case "${rec1_resp}" in
  *'"data"'*) : ;;
  *) die "writing record thread/t-001 failed: ${rec1_resp}" ;;
esac
rec2_resp="$(api -H "content-type: application/json" -X PUT "${REC_BASE}/thread/t-002" -d '{"items":[]}')"
case "${rec2_resp}" in
  *'"data"'*) : ;;
  *) die "seeding record thread/t-002 failed: ${rec2_resp}" ;;
esac
delta_resp="$(api -H "content-type: application/json" -X POST "${REC_BASE}/thread/t-002/deltas" \
  -d "$(python3 -c '
import json
print(json.dumps({
    "op_id": "docs-demo-notes-t002-delta",
    "ops": [
        {"op": "set_by_key", "path": ["items"], "key_field": "id",
         "value": {"id": "n2", "text": "Follow-up recorded through the API delta door."}}
    ],
}))')")"
case "${delta_resp}" in
  *'"data"'*) : ;;
  *) die "applying the set_by_key delta to thread/t-002 failed: ${delta_resp}" ;;
esac

# 4. A consumer: a hook whose subject `kind` the state declares, so the Consumers tab
#    lists it (its `Open` link points at the Hooks screen). Re-created after a best-effort
#    delete so a rerun does not hit the duplicate-name guard. `runs_as` is the demo
#    key's own identity (resolved in §7e); `key_expr` is unevaluated at register time.
api -X DELETE "${BASE_URL}/api/hooks/notes-updater" >/dev/null 2>&1 || true
hook_resp="$(api -H "content-type: application/json" -X POST "${BASE_URL}/api/hooks" \
  -d "$(EXECUTION_KEY="${DEMO_USER_ID}" TARGET_KIND="${STATE_TARGET_KIND}" TARGET_NAME="${STATE_TARGET_NAME}" python3 -c '
import json, os
print(json.dumps({
    "name": "notes-updater",
    "topic": "notes",
    "target_kind": "tool",
    "target_name": "studio_demo_echo",
    "runs_as": os.environ["EXECUTION_KEY"],
    "subject": {
        "target_kind": os.environ["TARGET_KIND"],
        "target_name": os.environ["TARGET_NAME"],
        "kind": "thread",
        "key_expr": {"content": ".thread_id"},
    },
}))')")"
case "${hook_resp}" in
  *'"data"'*) : ;;
  *) die "registering the consumer hook 'notes-updater' failed: ${hook_resp}" ;;
esac

# 5. A holder of a stored template: a hook whose `condition` names `jq/gate`, so the
#    storage-delete-held shot's Delete is refused with the hook as its holder.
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

# Post-conditions (each shot's own read): the state is listed, the consumer hook binds
# it, and the delta subject's Writes audit carries an `api:states`-door row.
api "${BASE_URL}/api/states" | grep -q "\"${STATE_NAME}\"" \
  || die "state '${STATE_NAME}' is not in the states list — the States screen would be empty"
api "${BASE_URL}/api/states/${STATE_NAME}/consumers" | grep -q "notes-updater" \
  || die "the consumer hook is not in the state's consumers — the Consumers tab would be empty"
api "${REC_BASE}/thread/t-002/writes" | grep -q '"api:states"' \
  || die "record thread/t-002 has no api:states write — the record page's Writes audit would be empty"
api "${BASE_URL}/api/state-templates/display" | grep -q '"default_density"' \
  || die "state template 'display' carries no parameter — the typed state-template frame would show no Parameters"

# --- 8. Capture every screen (light + dark) ---------------------------------
log "capturing screenshots into ${OUT_DIR}"
STUDIO_URL="${BASE_URL}" OUT_DIR="${OUT_DIR}" node "${E2E_DIR}/scripts/docs-screenshots.mjs"

# --- 9. Refresh the tai-studio README shell shots ---------------------------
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
