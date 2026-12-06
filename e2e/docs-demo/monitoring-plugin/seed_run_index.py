"""Write the runs-index rows of the docs-demo dataset's seeded traces.

The docs-demo monitoring backend seeds its traces in memory when the skeleton builds it, and a
trace is served only to a caller whose runs-index row names it; only a dispatch writes that index.
For each seeded trace this writes the row the dispatch that recorded it writes — through the
skeleton's runs-index store, its START row then its terminal outcome — as ``--principal`` acting
through ``--key``. A row's id is its trace's id and start minute, the start the seed places relative
to today: a re-run the same day writes nothing, and a later day's seed writes the rows of that
day's traces beside the earlier ones.

Run with the skeleton's Python and its database settings (``TAI_DATABASE_DEFAULT_PG_*``).
"""

from __future__ import annotations

import argparse
import asyncio
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Protocol

from tai42_contract.monitoring import MonitoringObservation, SpanKind, TokenUsage
from tai42_skeleton.runs.store import get_run_index_store

from docs_demo_monitoring.seed import seed_store
from docs_demo_monitoring.store import TraceStore

#: The door a tool dispatch through the API records.
TOOL_DOOR = "api:tools"


@dataclass(frozen=True)
class SeededRun:
    """One seeded trace as the runs-index row of the tool dispatch that recorded it."""

    run_id: str
    tool: str
    trace_id: str
    started_at: str
    ended_at: str
    usage: TokenUsage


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
    """The runs-index row of each trace ``store`` holds: its root span's tool, times and the generation's usage."""
    runs = []
    for trace in store.all_traces():
        root = next(o for o in trace.observations if o.parent_id is None)
        generation = next(o for o in trace.observations if o.kind is SpanKind.LLM)
        started = _instant(root, "start")
        runs.append(
            SeededRun(
                run_id=f"{trace.id}-{started:%Y%m%dT%H%M}",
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


async def write_rows(index: RunIndexWriter, runs: list[SeededRun], *, principal: str, key: str) -> int:
    """Write each run's row ``index`` does not hold yet; return how many were written."""
    written = 0
    for run in runs:
        if await index.get(run.run_id) is not None:
            continue
        await index.insert_start(
            run.run_id,
            kind="tool",
            door=TOOL_DOOR,
            principal=principal,
            key=key,
            tool_name=run.tool,
            preset_name=None,
            preset_version=None,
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
    parser.add_argument("--key", required=True, help="the key those runs acted through")
    args = parser.parse_args()

    store = TraceStore()
    seed_store(store, datetime.now(UTC))
    written = asyncio.run(write_rows(get_run_index_store(), seeded_runs(store), principal=args.principal, key=args.key))
    print(f"runs index: {written} seeded run(s) written for {args.principal}")


if __name__ == "__main__":
    main()
