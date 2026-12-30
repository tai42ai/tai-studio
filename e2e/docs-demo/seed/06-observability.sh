# shellcheck shell=bash
# The runs-index rows the Dashboard's Runs tab lists beside the runs the other seeds make.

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
  log "seeding the runs-index rows of the docs-demo traces for ${SETUP_OWNER_ID}"
  seed_run_index --principal "${SETUP_OWNER_ID}" --key "${SETUP_KEY_ID}" \
    || die "seeding the runs-index rows of the docs-demo traces failed"
fi

# The seeded editor's runs of the two echo presets: the owner reads the presets and not the
# editor's rows, so the Runs tab lists them as facts only. A target stack keeps its own index.
if [[ -z "${TAI_E2E_TARGET:-}" ]]; then
  log "seeding the runs-index rows of ${MEMBER_USER_ID}'s runs of the demo presets"
  seed_run_index --principal "${MEMBER_USER_ID}" --preset morning_greeting --preset shift_handover \
    || die "seeding the runs-index rows of the demo presets' runs failed"
fi
