"""The runs-index seed writes the row of each seeded trace's dispatch, or of each preset run, once."""

from __future__ import annotations

import asyncio
import importlib.util
import sys
from datetime import UTC, datetime
from pathlib import Path
from types import ModuleType
from typing import Any

import pytest
from docs_demo_monitoring.seed import seed_store
from docs_demo_monitoring.store import TraceStore
from tai42_skeleton.operations.tools import API_TOOLS_DOOR

NOW = datetime(2026, 3, 10, 12, 0, tzinfo=UTC)


def _seed_module() -> ModuleType:
    path = Path(__file__).resolve().parent.parent / "seed_run_index.py"
    spec = importlib.util.spec_from_file_location("seed_run_index", path)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


seed = _seed_module()


class RecordingIndex:
    """A runs-index store that holds the rows it is given and records each act."""

    def __init__(self, held: set[str] | None = None) -> None:
        self.held = set(held or ())
        self.starts: list[dict[str, Any]] = []
        self.outcomes: list[dict[str, Any]] = []

    async def get(self, run_id: str) -> object | None:
        return run_id if run_id in self.held else None

    async def insert_start(self, run_id: str, **row: Any) -> None:
        self.held.add(run_id)
        self.starts.append({"run_id": run_id, **row})

    async def update_outcome(self, run_id: str, outcome: str, ended_at: str, **terminal: Any) -> None:
        self.outcomes.append({"run_id": run_id, "outcome": outcome, "ended_at": ended_at, **terminal})


def _store() -> TraceStore:
    store = TraceStore()
    seed_store(store, NOW)
    return store


def test_each_seeded_trace_is_one_run_of_its_root_tool_with_the_generation_usage() -> None:
    store = _store()
    runs = seed.seeded_runs(store)

    assert sorted(run.trace_id for run in runs) == sorted(trace.id for trace in store.all_traces())
    newest = next(run for run in runs if run.trace_id == "docs-demo-024")
    trace = store.get("docs-demo-024")
    assert trace is not None
    root = next(o for o in trace.observations if o.parent_id is None)
    assert root.start is not None
    assert root.end is not None
    assert newest.run_id == f"docs-demo-024-{root.start:%Y%m%dT%H%M}"
    assert newest.tool == "model_call"
    assert newest.started_at == root.start.isoformat()
    assert newest.ended_at == root.end.isoformat()
    assert (newest.usage.input_tokens, newest.usage.output_tokens, newest.usage.cost_usd) == (2700, 750, 0.004)


def test_writes_each_row_as_a_model_call_of_the_principal_through_the_key() -> None:
    runs = seed.seeded_runs(_store())
    index = RecordingIndex()

    written = asyncio.run(seed.write_rows(index, runs, principal="owner-1", key="owner-1-key"))

    assert written == len(runs) == 24
    first = index.starts[0]
    assert first == {
        "run_id": runs[0].run_id,
        "kind": "model-call",
        "door": API_TOOLS_DOOR.name,
        "principal": "owner-1",
        "key": "owner-1-key",
        "tool_name": "model_call",
        "preset_name": None,
        "preset_version": None,
        "trace_id": runs[0].trace_id,
        "interaction_id": None,
        "started_at": runs[0].started_at,
    }
    assert index.outcomes[0] == {
        "run_id": runs[0].run_id,
        "outcome": "success",
        "ended_at": runs[0].ended_at,
        "usage": runs[0].usage,
    }


def test_preset_runs_are_another_principals_dispatches_that_name_no_trace() -> None:
    runs = seed.preset_runs(["morning_greeting", "shift_handover"], NOW)
    index = RecordingIndex()

    written = asyncio.run(seed.write_rows(index, runs, principal="member-1", key=None))

    assert written == len(runs) == 4
    assert [start["preset_name"] for start in index.starts] == ["morning_greeting", "shift_handover"] * 2
    assert len({start["run_id"] for start in index.starts}) == 4
    assert index.starts[0] == {
        "run_id": "docs-demo-morning_greeting-20260309T1205",
        "kind": "tool",
        "door": API_TOOLS_DOOR.name,
        "principal": "member-1",
        "key": None,
        "tool_name": "morning_greeting",
        "preset_name": "morning_greeting",
        "preset_version": 1,
        "trace_id": None,
        "interaction_id": None,
        "started_at": "2026-03-09T12:05:00+00:00",
    }
    assert index.outcomes[0] == {
        "run_id": "docs-demo-morning_greeting-20260309T1205",
        "outcome": "success",
        "ended_at": "2026-03-09T12:05:00.420000+00:00",
        "usage": None,
    }


def test_each_preset_run_is_listed_between_two_seeded_traces_runs() -> None:
    traces = seed.seeded_runs(_store())
    presets = seed.preset_runs(["morning_greeting"], NOW)
    listed = sorted([*traces, *presets], key=lambda run: run.started_at, reverse=True)

    for place, run in enumerate(listed):
        if run in presets:
            assert listed[place - 1] in traces
            assert listed[place + 1] in traces


def test_the_preset_argument_writes_the_presets_runs_in_place_of_the_traces(monkeypatch: pytest.MonkeyPatch) -> None:
    index = RecordingIndex()
    monkeypatch.setattr(seed, "get_run_index_store", lambda: index)

    monkeypatch.setattr(sys, "argv", ["seed_run_index.py", "--principal", "member-1", "--preset", "morning_greeting"])
    seed.main()
    assert [(start["principal"], start["key"], start["preset_name"]) for start in index.starts] == [
        ("member-1", None, "morning_greeting")
    ] * 4

    index.starts.clear()
    monkeypatch.setattr(sys, "argv", ["seed_run_index.py", "--principal", "owner-1", "--key", "owner-1-key"])
    seed.main()
    assert len(index.starts) == 24
    assert {(start["principal"], start["key"], start["preset_name"]) for start in index.starts} == {
        ("owner-1", "owner-1-key", None)
    }


def test_a_row_already_held_is_left_as_it_is() -> None:
    runs = seed.seeded_runs(_store())
    index = RecordingIndex(held={run.run_id for run in runs[:20]})

    written = asyncio.run(seed.write_rows(index, runs, principal="owner-1", key="owner-1-key"))

    assert written == 4
    assert [start["run_id"] for start in index.starts] == [run.run_id for run in runs[20:]]
