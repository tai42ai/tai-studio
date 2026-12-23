"""Write the docs-demo runs-index rows: the seeded traces' runs, or runs of named presets.

The docs-demo monitoring backend seeds its traces in memory when the skeleton builds it, and a
trace is served only to a caller whose runs-index row names it; only a dispatch writes that index.
For each seeded trace this writes the row the model call that recorded it writes — through the
skeleton's runs-index store, its START row then its terminal outcome — as ``--principal`` acting
through ``--key``. A row's id is its trace's id and start minute, the start the seed places relative
to today: a re-run the same day writes nothing, and a later day's seed writes the rows of that
day's traces beside the earlier ones.

With ``--preset`` the rows are ``--principal``'s runs of those presets instead, on the two days
before today and naming no trace: a reader of such a preset who is another principal lists them as
facts only.

Run with the skeleton's Python and its database settings (``TAI_DATABASE_DEFAULT_PG_*``).
"""

from __future__ import annotations

import argparse
import asyncio
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from itertools import cycle
from typing import Protocol

from tai42_contract.monitoring import MonitoringObservation, SpanKind, TokenUsage
from tai42_skeleton.operations.tools import API_TOOLS_DOOR
from tai42_skeleton.runs.models import RunKind
from tai42_skeleton.runs.store import get_run_index_store

from docs_demo_monitoring.seed import seed_store
from docs_demo_monitoring.store import TraceStore

# The starts of the preset runs, as (days before today, UTC hour): each falls between two of the
# seeded traces' starts, so a newest-first list shows both kinds of row side by side.
_PRESET_RUN_STARTS: tuple[tuple[int, int], ...] = ((1, 12), (1, 8), (2, 14), (2, 8))
_PRESET_RUN_DURATION = timedelta(milliseconds=420)
# The version a preset's create makes active.
_PRESET_VERSION = 1


@dataclass(frozen=True)
class SeededRun:
    """One seeded dispatch as its runs-index row."""

    run_id: str
    kind: RunKind
    tool: str
    started_at: str
    ended_at: str
    preset_version: int | None = None
    trace_id: str | None = None
    usage: TokenUsage | None = None


class RunIndexWriter(Protocol):
    """The runs-index store's acts this seed calls."""

    async def get(self, run_id: str) -> object | None: ...

    async def insert_start(self, run_id: str, **row: object) -> None: ...

    async def update_outcome(self, run_id: str, outcome: str, ended_at: str, **terminal: object) -> None: ...


def _instant(observation: MonitoringObservation, edge: str) -> datetime:
    value = getattr(observation, edge)
    if value is None:
        raise ValueError(f"seeded span {observation.id} has no {edge}")
    return value


def seeded_runs(store: TraceStore) -> list[SeededRun]:
    """The runs-index row of each trace ``store`` holds: a model call of its root span's tool, its times and usage."""
    runs = []
    for trace in store.all_traces():
        root = next(o for o in trace.observations if o.parent_id is None)
        generation = next(o for o in trace.observations if o.kind is SpanKind.LLM)
        started = _instant(root, "start")
        runs.append(
            SeededRun(
                run_id=f"{trace.id}-{started:%Y%m%dT%H%M}",
                kind="model-call",
                tool=root.name,
                trace_id=trace.id,
                started_at=started.isoformat(),
                ended_at=_instant(root, "end").isoformat(),
                usage=TokenUsage(
                    input_tokens=generation.input_tokens,
                    output_tokens=generation.output_tokens,
                    total_tokens=generation.total_tokens,
                    cost_usd=store.cost_of(trace.id, generation.id),
                ),
            )
        )
    return runs


def preset_runs(presets: list[str], now: datetime) -> list[SeededRun]:
    """One ``tool`` run per start of ``_PRESET_RUN_STARTS``, newest first, taking ``presets`` in turn.

    The presets named are of a tool that declares no run kind.
    """
    runs = []
    for (days_ago, hour), preset in zip(_PRESET_RUN_STARTS, cycle(presets), strict=False):
        started = (now - timedelta(days=days_ago)).replace(hour=hour, minute=5, second=0, microsecond=0)
        runs.append(
            SeededRun(
                run_id=f"docs-demo-{preset}-{started:%Y%m%dT%H%M}",
                kind="tool",
                tool=preset,
                started_at=started.isoformat(),
                ended_at=(started + _PRESET_RUN_DURATION).isoformat(),
                preset_version=_PRESET_VERSION,
            )
        )
    return runs


async def write_rows(index: RunIndexWriter, runs: list[SeededRun], *, principal: str, key: str | None) -> int:
    """Write each run's row ``index`` does not hold yet; return how many were written."""
    written = 0
    for run in runs:
        if await index.get(run.run_id) is not None:
            continue
        await index.insert_start(
            run.run_id,
            kind=run.kind,
            door=API_TOOLS_DOOR.name,
            principal=principal,
            key=key,
            tool_name=run.tool,
            preset_name=None if run.preset_version is None else run.tool,
            preset_version=run.preset_version,
            trace_id=run.trace_id,
            interaction_id=None,
            started_at=run.started_at,
        )
        await index.update_outcome(run.run_id, "success", run.ended_at, usage=run.usage)
        written += 1
    return written


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--principal", required=True, help="the principal the rows are the runs of")
    parser.add_argument("--key", help="the key those runs acted through; none on an account-bound run")
    parser.add_argument(
        "--preset", action="append", help="write runs of this preset, not the traces' runs (repeatable)"
    )
    args = parser.parse_args()

    now = datetime.now(UTC)
    if args.preset:
        runs = preset_runs(args.preset, now)
    else:
        store = TraceStore()
        seed_store(store, now)
        runs = seeded_runs(store)
    written = asyncio.run(write_rows(get_run_index_store(), runs, principal=args.principal, key=args.key))
    print(f"runs index: {written} seeded run(s) written for {args.principal}")


if __name__ == "__main__":
    main()
