#!/usr/bin/env bash
#
# End-to-end boot recipe. Brings up everything the Playwright suites drive:
#
#   1. a throwaway loopback Redis (docker compose)
#   2. the built Studio SPA and the reference plugin's front-end bundle
#   3. the reference Studio plugin, the seeded docs-demo monitoring backend, and the
#      monorepo's scripted agent kind with its sandbox provider, installed into the
#      tai42-skeleton env
#   4. a tai42-skeleton with ACCESS CONTROL ON, the two-tier route mappings, the
#      setup-token door, studio_dist_path pointing at the SPA dist, and — when
#      STUDIO_SEED_AUTH=1 (the default) — a seeded owner principal plus its
#      test-only API key, written directly to the stores so Playwright has a pinned
#      raw key before the server is up
#
# Steps 2 and 3 are in that order on purpose — see the note at step 2.
#
# It runs the skeleton in the FOREGROUND so Playwright's `webServer` can own its
# lifecycle (it polls the skeleton URL, then kills this process on teardown).
#
# NOT A PRODUCTION TEMPLATE. The seeded API key and setup token are obviously
# test-only, Redis has no auth, the crypto keys are throwaway, and the owner's key
# is granted a wildcard scope. A real deployment initializes through POST /api/setup
# with an operator-held token, provisions keys out of band, runs a managed Redis,
# and uses least-privilege scopes.
#
# Env knobs (all have safe defaults for local runs):
#   STUDIO_SEED_AUTH set to 1 (the default) to seed the owner principal and its key
#                    the shape POST /api/setup produces (Playwright needs a pinned
#                    raw key before the server is up); set to 0 to seed no identity
#                    at all — a fresh deployment where /api/login/methods reports
#                    needs_setup and POST /api/setup is the way in
#   STUDIO_OWNER_ID  the owner principal the seeded key belongs to (default below)
#   STUDIO_API_KEY   the seeded key the Studio pastes at /login (default below)
#   STUDIO_USER_ID   the user_id that key resolves to (default below)
#   TAI_SETUP_TOKEN  the token POST /api/setup requires; always exported so the
#                    setup door is reachable with a known token (default below)
#   MONOREPO_DIR     path to the tai42 monorepo checkout (default: sibling repo);
#                    the skeleton lives at its core/skeleton and the uv workspace
#                    venv at its .venv
#   STUDIO_PORT      skeleton port (default 8765)
#   SKIP_SPA_BUILD   set to 1 to reuse an existing apps/studio/dist instead of
#                    building it; unset (or anything else) builds the SPA AND every
#                    workspace package it depends on from the working tree, so the
#                    suites test the code they are run against. Playwright's
#                    webServer passes it explicitly.
#   MANIFEST_PATH    the skeleton manifest to serve (default: boot/manifest.yml,
#                    the lean e2e manifest; the docs-screenshot runner overrides
#                    this with boot/../docs-demo/manifest.yml)
#   EXTRA_PLUGINS    space-separated uv-pip install specs installed into the
#                    skeleton venv IN ADDITION to the reference plugin (paths must
#                    not contain spaces); the docs-screenshot runner uses it to add
#                    the agents/storage/toolbox/accounts plugins
#   SANDBOX_FAKE_ROOT  the directory the sandbox provider keeps its disks and computes
#                    under (default: boot/.sandbox-state). A session's compute outlives
#                    the server; the docs-screenshot runner passes a root of its own and
#                    ends the computes under it
set -euo pipefail

# --- Paths ------------------------------------------------------------------
BOOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
E2E_DIR="$(cd "${BOOT_DIR}/.." && pwd)"
STUDIO_REPO="$(cd "${E2E_DIR}/.." && pwd)"
# The tai42 monorepo: skeleton at core/skeleton, plugins under plugins/, and the
# single uv workspace venv at its root .venv.
MONOREPO_DIR="${MONOREPO_DIR:-$(cd "${STUDIO_REPO}/../tai42" && pwd)}"

STUDIO_DIST="${STUDIO_REPO}/apps/studio/dist"
MANIFEST_PATH="${MANIFEST_PATH:-${BOOT_DIR}/manifest.yml}"
COMPOSE_FILE="${BOOT_DIR}/compose.yaml"

# --- Test-only configuration (see the header — NOT for production) ----------
# Whether to seed the owner principal + its key (1) or boot a fresh, uninitialized
# deployment (0) whose only door in is POST /api/setup.
STUDIO_SEED_AUTH="${STUDIO_SEED_AUTH:-1}"
export STUDIO_API_KEY="${STUDIO_API_KEY:-sk-e2e-DO-NOT-USE-IN-PRODUCTION-000}"
STUDIO_PORT="${STUDIO_PORT:-8765}"
# The seeded key's user_id (the identity it resolves to) and the owner principal it
# belongs to — every api key belongs to a principal.
export STUDIO_USER_ID="${STUDIO_USER_ID:-studio-e2e}"
export STUDIO_OWNER_ID="${STUDIO_OWNER_ID:-studio-owner}"
# The setup-door token. Always exported so POST /api/setup is reachable with a known
# token whether or not the identity is seeded (an operator sets a real one in prod).
export TAI_SETUP_TOKEN="${TAI_SETUP_TOKEN:-e2e-setup-token-DO-NOT-USE-IN-PRODUCTION}"

# Loopback host ports for the compose Redis/Postgres. Default to 6380/55432 (not
# 6379/5432) so the recipe never collides with a Redis/Postgres a developer runs
# locally; export REDIS_HOST_PORT / PG_HOST_PORT to bind elsewhere when those
# defaults are taken. Exported so compose.yaml reads them at `docker compose up`.
export REDIS_HOST_PORT="${REDIS_HOST_PORT:-6380}"
REDIS_URL="redis://127.0.0.1:${REDIS_HOST_PORT}/0"
CONNECTOR_STORE_REDIS_URL="redis://127.0.0.1:${REDIS_HOST_PORT}/1"
INTERACTIONS_REDIS_URL="redis://127.0.0.1:${REDIS_HOST_PORT}/2"
TOOL_RUNS_REDIS_URL="redis://127.0.0.1:${REDIS_HOST_PORT}/3"
HOOKS_REDIS_URL="redis://127.0.0.1:${REDIS_HOST_PORT}/4"
CONVERSATIONS_REDIS_URL="redis://127.0.0.1:${REDIS_HOST_PORT}/5"
# The RQ task backend both manifests declare (`backend_module: tai42_backend_rq`): its
# schedule store (db 6) and the worker bus a registered backend requires (db 7,
# `TAI_BUS_REDIS_URL`), isolated from the stores on db 0-5. The suites never run a
# schedule, so no RQ worker is started — these satisfy the Schedules list door and the
# backend-needs-bus boot invariant.
RQ_REDIS_URL="redis://127.0.0.1:${REDIS_HOST_PORT}/6"
BUS_REDIS_URL="redis://127.0.0.1:${REDIS_HOST_PORT}/7"
# db 8 and 9 are the docs-screenshot runner's.
SESSIONS_REDIS_URL="redis://127.0.0.1:${REDIS_HOST_PORT}/10"
SANDBOX_REDIS_URL="redis://127.0.0.1:${REDIS_HOST_PORT}/11"
export PG_HOST_PORT="${PG_HOST_PORT:-55432}"

# The one named "default" database every store binds to (TAI_DB_BINDING_* unset, so
# each component's chain, guard, and stores resolve to `default`): the access-control
# policy store, the versioning history, the tool-meta overlay, the connector store, and
# the accounts plugin's own tables all read this single TAI_DATABASE_DEFAULT_PG_* group.
# Points at the compose Postgres the DDL is applied to and the seeds are written to.
# Exported before the accounts DDL apply and the skeleton launch, both of which read it.
export TAI_DATABASE_DEFAULT_PG_HOST=127.0.0.1
export TAI_DATABASE_DEFAULT_PG_PORT="${PG_HOST_PORT}"
export TAI_DATABASE_DEFAULT_PG_USER=postgres
export TAI_DATABASE_DEFAULT_PG_PASSWORD=postgres
export TAI_DATABASE_DEFAULT_PG_DB=tai

# A deterministic throwaway base64 32-byte key (test-only).
TEST_B64_KEY="AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="

log() { printf '\033[1;34m[boot]\033[0m %s\n' "$*" >&2; }

# --- 1. Redis + Postgres ----------------------------------------------------
log "starting loopback Redis + Postgres (docker compose)"
docker compose -f "${COMPOSE_FILE}" up -d --wait

redis_cli() { docker compose -f "${COMPOSE_FILE}" exec -T redis redis-cli "$@"; }
pg_exec() { docker compose -f "${COMPOSE_FILE}" exec -T postgres psql -q -U postgres -d tai "$@"; }

# --- 2. Build the SPA and the reference-plugin bundle ------------------------
# BEFORE step 3. `uv pip install` COPIES the plugin package into the venv, bundle
# and all, and the skeleton serves that copy — so a bundle built after the install
# reaches site-packages only on the NEXT boot, and the suites judge the previous
# run's `studio-src`. Neither the SPA build nor the bundle build touches the venv,
# so both belong here.
if [[ "${SKIP_SPA_BUILD:-0}" == "1" && -f "${STUDIO_DIST}/index.html" ]]; then
  log "reusing existing SPA dist (SKIP_SPA_BUILD=1)"
else
  log "building the Studio SPA + reference plugin bundle"
  # `@tai42/studio-app...` — the trailing `...` selects the app AND every workspace
  # package it depends on, in topological order. The app resolves each of those
  # through its `dist/` (`exports` points there), so filtering to the app alone
  # rebuilds the SPA around whatever `dist/` happens to be on disk: a source change
  # anywhere outside `apps/studio` would be invisible to the suites under a green
  # exit code, which is the same staleness this step exists to prevent.
  ( cd "${STUDIO_REPO}" && pnpm --filter '@tai42/studio-app...' run build && pnpm --filter @tai42/e2e run build:reference-plugin )
fi

# --- 3. Reference plugin into the skeleton env ------------------------------
VENV_PY="${MONOREPO_DIR}/.venv/bin/python"
if [[ ! -x "${VENV_PY}" ]]; then
  log "ERROR: workspace venv not found at ${VENV_PY} (set MONOREPO_DIR; sync it with 'uv sync' from the monorepo root)"
  exit 1
fi
log "installing reference-plugin into the skeleton env"
uv pip install --python "${VENV_PY}" --quiet "${E2E_DIR}/reference-plugin"

# The seeded neutral monitoring backend both manifests name (`monitoring_module:
# docs_demo_monitoring`): a real MonitoringWriter/MonitoringReader over an in-memory
# store seeded at build. The observability suite's live legs open its seeded traces and
# read their recorded references through the real resolved route; the docs-screenshot
# runner shoots the same data.
log "installing the docs-demo monitoring backend into the skeleton env"
uv pip install --python "${VENV_PY}" --quiet "${E2E_DIR}/docs-demo/monitoring-plugin"

# The GitHub webhook-verifier plugin; its import registers a "github" verifier on the
# app's `webhook_verifiers` facet. Import-only, no env config.
WEBHOOK_VERIFIER_DIR="${MONOREPO_DIR}/plugins/webhook-verifier-github"
if [[ -d "${WEBHOOK_VERIFIER_DIR}" ]]; then
  log "installing webhook-verifier-github into the skeleton env"
  uv pip install --python "${VENV_PY}" --quiet "${WEBHOOK_VERIFIER_DIR}"
else
  log "ERROR: webhook-verifier-github not found at ${WEBHOOK_VERIFIER_DIR}"
  exit 1
fi

# The RQ task backend both manifests declare (`backend_module: tai42_backend_rq`); its
# import registers the scheduling marker tools, so the Schedules screen's list/create
# doors are available. RQ_REDIS_URL + TAI_BUS_REDIS_URL below point it at the boot Redis.
BACKEND_RQ_DIR="${MONOREPO_DIR}/plugins/backend-rq"
if [[ -d "${BACKEND_RQ_DIR}" ]]; then
  log "installing backend-rq into the skeleton env"
  uv pip install --python "${VENV_PY}" --quiet "${BACKEND_RQ_DIR}"
else
  log "ERROR: backend-rq not found at ${BACKEND_RQ_DIR}"
  exit 1
fi

# The scripted agent kind and the process-based sandbox provider both manifests load
# (`tai42_e2e_kinds`, `tai42_e2e_fixtures`), shipped by the monorepo's e2e package.
# `--no-deps`: the two need only the contract and the kit the venv holds, while the
# package's own dependencies are every plugin of the monorepo and would move the venv's
# locked versions.
E2E_PACKAGE_DIR="${MONOREPO_DIR}/e2e"
if [[ -d "${E2E_PACKAGE_DIR}" ]]; then
  log "installing the scripted agent kind and its sandbox provider into the skeleton env"
  uv pip install --python "${VENV_PY}" --quiet --no-deps "${E2E_PACKAGE_DIR}"
else
  log "ERROR: the monorepo's e2e package not found at ${E2E_PACKAGE_DIR}"
  exit 1
fi

# Extra plugin packages installed into the skeleton venv (space-separated uv-pip
# install specs; paths must not contain spaces). The docs-screenshot runner uses
# this to add the agents/storage/toolbox/accounts plugins the docs-demo manifest
# loads. Unset for the lean e2e boot (no extra installs). `set -f` disables
# pathname expansion for the split so a pip extras spec like
# `/abs/plugins/toolbox[prometheus]` is passed literally (the `[...]` is a glob
# bracket that must not be expanded against on-disk paths).
if [[ -n "${EXTRA_PLUGINS:-}" ]]; then
  set -f
  for plugin_spec in ${EXTRA_PLUGINS}; do
    log "installing extra plugin: ${plugin_spec}"
    uv pip install --python "${VENV_PY}" --quiet "${plugin_spec}"
  done
  set +f
fi

# The file config backend anchors its `.env` (and its lock) at TAI_CONFIG_DIR_PATH,
# which defaults to `/app` — a path that exists only inside the deployment image, not
# on a bare runner. Point it at a writable directory so the config doors work (e.g.
# POST /api/config/env, which a suite seeds an env key through) rather than failing on
# a missing path. It also holds the manifest the server serves, which the
# migration step below reads first.
# Every boot starts it fresh: an empty env file, which every config reload reads (a
# missing one fails the reload), and a copy of MANIFEST_PATH. The server rewrites the
# manifest it serves (a config door's save writes it back, with a lock file beside it),
# so serving the copy means a run never rewrites the checked-in manifest.
export TAI_CONFIG_DIR_PATH="${BOOT_DIR}/.config-state"
rm -rf "${TAI_CONFIG_DIR_PATH}"
mkdir -p "${TAI_CONFIG_DIR_PATH}"
: > "${TAI_CONFIG_DIR_PATH}/.env"
SERVED_MANIFEST_PATH="${TAI_CONFIG_DIR_PATH}/manifest.yml"
cp "${MANIFEST_PATH}" "${SERVED_MANIFEST_PATH}"

# Apply the platform migration chains the way production does: `tai db migrate`, the kit
# Flyway-model runner over every chain the boot-time schema gate checks, recorded in
# `tai_schema_history`. It discovers the skeleton chains (the baseline and the `states`
# record store), the chain of every plugin installed into the venv above (the accounts
# plugin's accounts_* tables when the docs-screenshot runner installs it) and of every
# plugin the served manifest loads — so the chains migrated are the chains the skeleton
# refuses to start without. A chain binds to its component's database when a
# TAI_DB_BINDING_<COMPONENT> is exported and to the `default` database
# (TAI_DATABASE_DEFAULT_PG_* exported above) otherwise. The compose Postgres is up (step
# 1), the plugins are installed above and the served manifest is in place, so this runs
# cleanly here; a discovery/apply failure exits non-zero.
log "applying the platform migration chains (tai db migrate)"
( cd "${MONOREPO_DIR}" && uv run --no-sync tai db migrate ) >&2

# --- 4. Route mappings (always) + seeded identity (STUDIO_SEED_AUTH=1) --------
# Route mappings — Postgres `access_control_routes`. Each row's `url` is the route
# TEMPLATE the ACCESS_CONTROL_PATH_PATTERNS regexes below resolve to (the verifier
# fullmatches a request path to a template, then reads the template's row). "public"
# is the access-control public_resource_id; "studio" is the single protected
# resource the wildcard key is authorized for. These are deployment wiring, not
# identity, so they are seeded whether or not the owner + key are.
log "seeding the route mappings (Postgres)"
pg_exec -c "INSERT INTO access_control_routes (url, scope_id) VALUES ('/studio_authed','studio'),('/public_spa','public'),('/public_assets','public') ON CONFLICT (url) DO UPDATE SET scope_id = EXCLUDED.scope_id;" >/dev/null

# Seeded identity — the owner principal + its key, written directly to the stores in
# EXACTLY the shape POST /api/setup and the mint produce, because Playwright needs a
# pinned raw key before the server is up. Skipped when STUDIO_SEED_AUTH=0: no principal
# exists, so /api/login/methods reports needs_setup and POST /api/setup is the door in.
# Every statement is idempotent, so a boot re-run against the persisted stores is a no-op.
if [[ "${STUDIO_SEED_AUTH}" == "1" ]]; then
  log "seeding the owner principal + its test-only API key (Redis + Postgres)"
  KEY_HASH="$(printf '%s' "${STUDIO_API_KEY}" | shasum -a 256 | cut -d' ' -f1)"

  # (a) The owner PRINCIPAL — access_control_principals. A `human`, no creator, enabled.
  # Mirrors create_first_principal (the setup door's owner insert): kind, display_name,
  # created_by NULL, disabled FALSE, created_at now().
  pg_exec -c "INSERT INTO access_control_principals (user_id, kind, display_name, created_by, disabled, created_at) VALUES ('${STUDIO_OWNER_ID}', 'human', 'Studio owner', NULL, FALSE, now()) ON CONFLICT (user_id) DO NOTHING;" >/dev/null

  # (b) The owner's ADMIN policy — access_control_policies. The reserved admin role is
  # allow_all: a condition-free ['*'] policy whose empty policy_data (no role pointer,
  # no key_fingerprint) the discriminator reads as full admin. Mirrors apply_role(admin).
  pg_exec -c "INSERT INTO access_control_policies (user_id, scopes, policy_data, condition) VALUES ('${STUDIO_OWNER_ID}', ARRAY['*']::text[], '{}'::jsonb, NULL) ON CONFLICT (user_id) DO UPDATE SET scopes = EXCLUDED.scopes, policy_data = EXCLUDED.policy_data, condition = EXCLUDED.condition;" >/dev/null

  # (c) The KEY's policy — access_control_policies, keyed on the key's own user_id. A
  # full-privilege wildcard scope; policy_data carries the two claims the mint stamps:
  # `key_fingerprint` (the immutable per-mint identity a hook binding resolves at fire —
  # this key is seeded out of band, so a stable test-only value) and `owner_user_id`
  # (the management/listing home of the key's owner). Mirrors add_user_api_key's body.
  STUDIO_KEY_FINGERPRINT="e2e00000000000000000000000000000"
  pg_exec -c "INSERT INTO access_control_policies (user_id, scopes, policy_data) VALUES ('${STUDIO_USER_ID}', ARRAY['*']::text[], jsonb_build_object('key_fingerprint', '${STUDIO_KEY_FINGERPRINT}', 'owner_user_id', '${STUDIO_OWNER_ID}')) ON CONFLICT (user_id) DO UPDATE SET scopes = EXCLUDED.scopes, policy_data = EXCLUDED.policy_data;" >/dev/null

  # (d) The identity record — PLAIN Redis HASH `ac:key:{sha256(raw)}` ->
  # {user_id, description, owner_user_id} — plus the provider's `user_id -> hash` reverse
  # lookup `ac:management:key:{user_id}`. The identity-redis provider reads the hash with
  # HGETALL and REQUIRES the owner claim (an ownerless record is refused and the key
  # denied); it keeps the reverse index for revoke/edit. Mirrors provider.provision.
  redis_cli HSET "ac:key:${KEY_HASH}" user_id "${STUDIO_USER_ID}" description "e2e studio key" owner_user_id "${STUDIO_OWNER_ID}" >/dev/null
  redis_cli SET "ac:management:key:${STUDIO_USER_ID}" "${KEY_HASH}" >/dev/null

  # (e) The runs-index rows of the docs-demo backend's seeded traces, as the owner's runs
  # through the seeded key: a trace is served only to the caller whose runs-index row names
  # it, and the backend seeds its traces in memory, never through a dispatch. Written
  # through the skeleton's own runs-index store; a row already held is left as it is.
  log "seeding the runs-index rows of the docs-demo traces (Postgres)"
  "${VENV_PY}" "${E2E_DIR}/docs-demo/monitoring-plugin/seed_run_index.py" \
    --principal "${STUDIO_OWNER_ID}" --key "${STUDIO_USER_ID}" >&2
else
  log "STUDIO_SEED_AUTH=0 — seeding no identity; the deployment needs POST /api/setup"
fi

# Tier one: path regex -> route template (fully-anchored via fullmatch in the
# verifier). The public matchers match ONLY their intended shape:
#   - public_assets:  the plugin bundle files (NOT the /api/plugins registry)
#   - public_spa:     everything that is not /api (the SPA, static files, vendor)
#   - studio_authed:  every other /api route (incl. the /api/plugins registry) —
#                     a negative lookahead excludes the plugin studio-asset door so
#                     the registry listing stays authed (the prefix-collision pin).
# The interactions callback and served-media doors register authed=False, so the
# verifier's declared-public tier publics them from the route registration — the
# studio_authed catch-all may cover them; the declared-public tier short-circuits
# above the route table, so no template/row is needed here.
export ACCESS_CONTROL_PATH_PATTERNS='{"/api/(?!plugins/[^/]+/studio/).*":"/studio_authed","/(?!api(?:/|$)).*":"/public_spa","/api/plugins/[^/]+/studio/.*":"/public_assets"}'

# --- 5. Skeleton env + launch -----------------------------------------------
export ACCESS_CONTROL_ENABLE=true
export ACCESS_CONTROL_REDIS_URL="${REDIS_URL}"
# The redis-backed identity provider owns its own Redis connection (TAI_IDENTITY_*,
# falling back to TAI_DEFAULT_REDIS_URL). Point it at the SAME Redis db the identity
# records are seeded into above — the `ac:key:{sha256(raw)}` hashes and the
# `ac:management:key:{user_id}` reverse index live on db 0 (REDIS_URL), the same db
# access control reads — so `probe_identity_provider` reaches a live store at boot and
# token validation finds the seeded key. Without this the provider's redis_url is unset
# and the probe aborts the boot.
export TAI_IDENTITY_REDIS_URL="${REDIS_URL}"
# The ownership completer the skeleton runs every interval: its Redis holds only the
# one-at-a-time lock every worker takes before a pass (the acts it completes are rows of
# the skeleton's Postgres database), so any db every worker names serves; with none set
# every tick fails. Point it at db 0 (REDIS_URL).
export TAI_OWNERSHIP_COMPLETE_REDIS_URL="${REDIS_URL}"
# The access-control policy store (policy bodies + route mappings), the versioned-document
# store (the policy-version history every api-key mint/edit appends), and the tool-metadata
# overlay store (the tools page's folder tree + per-tool overlay, read on every ToolsPage
# mount) all bind to the `default` named database exported above, so no per-store DSN is set
# here. Their tables ship in the skeleton migration chain applied above.
export STUDIO_DIST_PATH="${STUDIO_DIST}"

# Interactions (ask): its Redis defaults to loopback :6379 and always
# connects (never in-memory), so it must be pointed at the compose Redis. The
# deployment's public address is the skeleton's own origin — the external-question
# callback URL is minted from it, so an ask_external question fails without it
# (http:// is accepted for a loopback host).
export INTERACTIONS_REDIS_URL="${INTERACTIONS_REDIS_URL}"
export TAI_PUBLIC_BASE_URL="http://127.0.0.1:${STUDIO_PORT}"

# Background tool-runs (the `tool_runs` router in the manifest): its run store
# defaults to loopback :6379 and always connects, so point it at the compose Redis
# (db 3, isolated from access-control/connector/interactions). Every RunPanel GETs
# `/api/tool-runs?tool_name=...` on mount, so this must resolve.
export TAI_TOOL_RUNS_REDIS_URL="${TOOL_RUNS_REDIS_URL}"

# The RQ task backend (`backend_module` in the manifest): point its schedule store
# (db 6) and the worker bus a registered backend requires (db 7) at the compose Redis.
# Without the bus the boot refuses a registered backend; without the store the Schedules
# list door cannot answer. Only the doors are exercised, so no RQ worker is started.
export RQ_REDIS_URL="${RQ_REDIS_URL}"
export TAI_BUS_REDIS_URL="${BUS_REDIS_URL}"

# Hooks registry: with no HOOKS_REDIS_URL the hooks manager runs in-memory
# per-process, and trigger links (a durable public URL must be shared across
# workers) refuse with a loud 501. Point it at the compose Redis (db 4, isolated
# from the stores above) so the hooks-page trigger-link flow works end to end.
export HOOKS_REDIS_URL="${HOOKS_REDIS_URL}"

# Conversation bridge: the routing rows and every conversation record live in this
# Redis; with no url the manager is in-memory and every routing door refuses with a loud
# 501, so the docs-demo manifest's conversations router would serve a Conversations screen
# that can hold nothing. Point it at the compose Redis (db 5, isolated from the stores
# above).
export CONVERSATIONS_REDIS_URL="${CONVERSATIONS_REDIS_URL}"

# Sessions: their live stream and wake stream (db 10) and the sandbox ledger (db 11). The
# process-based provider keeps its disks under one root, which outlives a boot as the
# ledger in the compose Redis does, and offers no isolation, so the floor is `none`.
export TAI_SESSIONS_REDIS_URL="${SESSIONS_REDIS_URL}"
export TAI_SANDBOX_REDIS_URL="${SANDBOX_REDIS_URL}"
export SANDBOX_FAKE_ROOT="${SANDBOX_FAKE_ROOT:-${BOOT_DIR}/.sandbox-state}"
export TAI_MCP_SANDBOX_ISOLATION=none

# Connectors engine: a throwaway HMAC/KEK so the connectors router boots and the
# oauth/complete route can sign/verify state. The bridge origin (optional) and
# the redirect allow-list include the app origin so a Connect flow would validate.
export CONNECTORS_STATE_HMAC_KEY="${TEST_B64_KEY}"
export CONNECTORS_KEK="${TEST_B64_KEY}"
export CONNECTORS_REDIRECT_URI_ALLOWLIST="http://127.0.0.1:${STUDIO_PORT}"
# export CONNECTORS_OAUTH_BRIDGE_URL="http://127.0.0.1:${STUDIO_PORT}"  # opt-in bridge
export CONNECTOR_STORE_REDIS_URL="${CONNECTOR_STORE_REDIS_URL}"

log "launching tai serve on http://127.0.0.1:${STUDIO_PORT} (access control ON)"
log "  API key (test-only): ${STUDIO_API_KEY}"
cd "${MONOREPO_DIR}"
# The server keeps an idle connection longer than any test lives, so it never closes one a test still sends on.
exec uv run --no-sync tai serve \
  --manifest-path "${SERVED_MANIFEST_PATH}" \
  --host 127.0.0.1 \
  --port "${STUDIO_PORT}" \
  --timeout-keep-alive 3600
