# docs-demo — the Studio docs-screenshot pipeline

A permanent, reproducible pipeline that regenerates **every Studio screen**
(light + dark, two PNGs each) for the documentation site and README, each fully
populated and showing the current Studio build — the full-admin screens plus the
capability-scoped screens (the owned-key views and the mint→claim-link QR). Rerun
it whenever the UI or branding changes.

## One command

```bash
cd tai-studio
bash e2e/scripts/docs-screenshots.sh
```

Outputs:

- `tai-docs/images/studio/*.png` — the documentation screens × 2 themes.
- `tai-studio/docs/screenshots/*.png` — the two shell shots the README embeds,
  from the same capture.

Assumes sibling checkouts of the `tai42` monorepo (skeleton at `core/skeleton`,
the agents / storage-local / toolbox / accounts-postgres / webhook-verifier-github plugins under `plugins/`) and `tai-docs`;
override with `MONOREPO_DIR` and `TAI_DOCS_DIR`. See
the runner's header (`e2e/scripts/docs-screenshots.sh`) for every env knob
(`SKIP_SPA_BUILD`, `KEEP_UP`, `OUT_DIR`, …) and prerequisites. Set `TAI_E2E_TARGET` to
a bare origin to capture against an already-running docs-demo stack instead of building
and booting one (this capture takes an origin, not a target-file name, and still
initializes and seeds the demo, so the stack must not have been initialized before).

## How it works

The runner builds the SPA and boots the **docs-demo backend** through a parametrized
`e2e/boot/boot.sh` (`MANIFEST_PATH` + `EXTRA_PLUGINS`). Unlike the lean end-to-end boot
(`e2e/boot/manifest.yml`, which stays separate), its manifest loads every UI-facing router
plus the real plugins, so no screen is empty. The runner then seeds the owner, the demo
members and the owned key the capability-scoped screens sign in with, sources each screen's
own seed, and runs the capture, which asserts populated content per screen and **fails rather
than shipping an empty or broken shot**.

Everything about one screen stands in two files that carry its name:

- `e2e/scripts/docs-screenshots/frames/<nn>-<screen>.mjs` — the screen's frames. The header
  says what populates the screen and what each frame shows; the capture reads the modules in
  name order, and `e2e/scripts/docs-screenshots.mjs` documents a frame's fields.
- `seed/<nn>-<screen>.sh` — what the screen's frames need on the backend, written through the
  real API doors, where they need any. The runner sources the seeds in name order; a seed
  exports the variables its frames read, and each such frame names them.

A new screen is a new frames module, and a seed when it needs one; neither the capture nor the
runner changes. What the frames of several screens share is under
`e2e/scripts/docs-screenshots/shared/`.

### The observability data (`monitoring-plugin/`)

The dashboard needs a read-capable monitoring backend with recorded runs (the
no-op default reads zeros). Rather than depend on an external Langfuse server
(live service + key provisioning + ingestion lag — fragile for a one-command
pipeline), this ships a small self-contained backend, `docs_demo_monitoring`, that
implements the real `MonitoringWriter`/`MonitoringReader` contract over an
in-memory store seeded with a deterministic demo dataset. Only the dataset is a
fixture; the read path the dashboard renders from is production code. See
`monitoring-plugin/README.md`.

### Contents

- `manifest.yml` — the docs-demo skeleton manifest.
- `seed/` — each screen's seed.
- `marketplace-registry.py` — the minimal registry behind the Marketplace screen.
- `templates/` — the files the Storage seed uploads.
- `site/` — the files the Publishing seed publishes and its upload frame chooses.
- `monitoring-plugin/` — the seeded, self-contained monitoring backend.
