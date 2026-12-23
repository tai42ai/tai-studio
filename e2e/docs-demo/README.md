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

Unlike the lean end-to-end boot (`e2e/boot/manifest.yml`, which stays separate and
untouched), the **docs-demo backend** (`manifest.yml` here) loads every UI-facing
router plus the real plugins so no screen is empty:

| Screen                                        | Populated by                                                                                             |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| tools / tool-run                              | the reference-plugin demo tools                                                                          |
| tool-run-attach                               | the live `model_call` tool's run panel: a typed image link's chip and a refused link                     |
| settings                                      | the auto-populated settings schema                                                                       |
| settings-access                               | the API keys tab's Access control card: the boot's `studio` scope, every unmapped route, the public pins |
| settings-env-recycle                          | the Environment tab's save report from a forced worker-recycle roll (the demo stack runs bare)           |
| profile-apply-recycle-stopped                 | the profile apply report from a forced stopped recycle roll and its awaiting-a-restart verdict           |
| backup-restore-recycle-stopped                | the Backup import report from a forced stopped env-restore roll and its awaiting-a-restart verdict       |
| agents                                        | forced agent templates (the demo seeds one)                                                              |
| sessions                                      | a forced listing of three sessions in three states                                                       |
| session-open                                  | the seeded `assistant` agent, on the scripted kind; the runner also opens two sessions of it             |
| session-detail                                | a forced running session: its reads, its event stream and the question it waits on                       |
| session-expired                               | a forced expired session: its reads and its event stream                                                 |
| session-calls-not-stored                      | a forced session whose log kept no call's arguments and no platform call's result                        |
| presets                                       | two seeded presets of the reference plugin's echo tool and a seeded saved model call, `status_summary`   |
| preset-model-call                             | the create-preset dialog filled over the live `model_call` tool                                          |
| dashboard                                     | the seeded `docs_demo_monitoring` backend (real trend + by-model)                                        |
| runs                                          | the seeded model calls as the owner's own rows, and a member's runs of the demo presets as facts only    |
| runs-error                                    | a forced failed run (every seeded run succeeds), its Error disclosure open                               |
| manifest                                      | a non-empty `user_tools` set, the loaded `ask_external` and the manifest's extension settings            |
| storage                                       | `tai42-storage-local` + the files in `templates/`, uploaded through the storage door                     |
| storage-delete-held                           | the seeded hook `gate-watch`, whose condition names `jq/gate`                                            |
| system                                        | the `health` + `metrics` routers (loaded before the SPA catch-all)                                       |
| system-kinds                                  | the `system_kinds` router's `/api/system/kinds` (Plugin-kinds table)                                     |
| members                                       | the generic Members directory + the accounts provider's declared member actions (seeded membership)      |
| login                                         | the signed-out credential screen                                                                         |
| hooks-trigger-link / -execution-key           | the hooks page's mint→QR flow and its execution-key + trigger-auth controls                              |
| scoped-tools / -interactions / -notifications | the runner-minted **owned key** + the inbox rows it writes itself                                        |
| mint-claim-link                               | the mint flow (a key granted the `studio` scope) driven to the minted-key dialog's claim-link QR step    |

The manifest loads two agent kinds: the agents plugin's `claude_code`, which no capture
opens a session of, and the monorepo's scripted `e2e-fake-kind`, which runs no model and is
the kind of the sessions the runner opens.

The runner builds the SPA, boots the docs-demo skeleton via a parametrized
`e2e/boot/boot.sh` (`MANIFEST_PATH` + `EXTRA_PLUGINS`), warms up the Prometheus
counters with real tool runs, seeds the demo accounts and the scoped surfaces (an
owned key whose capability projection is jq-fenced to the tools / tool-runs /
interactions / channels / notifications / auth routes — every door the
scoped pages hit — plus a notification and a pending question the owned key writes
itself), then
runs `e2e/scripts/docs-screenshots.mjs`, which
asserts populated content per screen and **fails rather than shipping an empty or
broken shot**. The capability-scoped screens authenticate as that owned key, so
they render the projection-filtered view (trimmed nav, sliced tools list, and
inboxes limited to the key's own records). No `/login#claim=` shot exists — the claim token burns
on first load, so that leg is covered by the Playwright e2e suite, not a screenshot.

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
- `templates/` — the files the runner uploads for the Storage screens.
- `monitoring-plugin/` — the seeded, self-contained monitoring backend.
