"""Pins the reader aggregation the Studio dashboard depends on.

Seeds the store with a fixed ``now`` and asserts the exact typed metric-row shape
the observability support layer reads: the neutral measures off an ungrouped
summary row, a per-day trend series carrying a ``bucket`` label, and a by-model
breakdown keyed on the ``MODEL`` dimension — plus the declared capability and that
an unserved measure or dimension raises loudly.
"""

from __future__ import annotations

import asyncio
import re
from collections.abc import Mapping
from datetime import UTC, datetime, timedelta
from operator import itemgetter

import pytest
from docs_demo_monitoring.reader import DemoReader, _sorted_missing_last
from docs_demo_monitoring.seed import seed_store
from docs_demo_monitoring.store import TraceStore
from tai42_contract.monitoring import (
    Dimension,
    Measure,
    MetricsQuery,
    MonitoringReadNotServedError,
    SpanKind,
    TraceNotFoundError,
)

NOW = datetime(2026, 7, 13, 12, 0, 0, tzinfo=UTC)
FROM = NOW - timedelta(days=30)
TO = NOW + timedelta(days=1)
MEASURES = [Measure.COUNT, Measure.COST, Measure.TOKENS, Measure.LATENCY]


def _reader() -> DemoReader:
    store = TraceStore()
    seed_store(store, NOW)
    return DemoReader(store)


def _measured(measures: Mapping[Measure, float | None], measure: Measure) -> float:
    """The value of a measure the query served."""
    value = measures[measure]
    assert value is not None
    return value


def test_capability_declares_served_measures_and_dimensions() -> None:
    cap = _reader().metrics_capability()
    assert cap.measures == {Measure.COUNT, Measure.COST, Measure.TOKENS, Measure.LATENCY}
    assert cap.dimensions == {Dimension.MODEL}


def test_summary_row_shape_and_values() -> None:
    reader = _reader()
    res = asyncio.run(reader.query_metrics(MetricsQuery(measures=MEASURES, from_timestamp=FROM, to_timestamp=TO)))
    assert len(res.rows) == 1
    row = res.rows[0]
    assert row.dimensions == {}
    assert row.bucket is None
    m = row.measures
    assert set(m) == {Measure.COUNT, Measure.COST, Measure.TOKENS, Measure.LATENCY}
    assert m[Measure.COUNT] == 24
    assert 0.70 < _measured(m, Measure.COST) < 0.85
    assert _measured(m, Measure.TOKENS) > 100_000
    assert _measured(m, Measure.LATENCY) > 2000  # ms — mean per-trace wall-clock span


def test_day_series_buckets() -> None:
    reader = _reader()
    res = asyncio.run(
        reader.query_metrics(MetricsQuery(measures=MEASURES, from_timestamp=FROM, to_timestamp=TO, granularity="day"))
    )
    # 13 distinct days_ago values in the seed → 13 buckets.
    assert len(res.rows) == 13
    buckets: list[str] = []
    for row in res.rows:
        # The bucket label the observability support layer reads straight off the row.
        assert isinstance(row.bucket, str)
        assert re.match(r"\d{4}-\d{2}-\d{2}", row.bucket)
        buckets.append(row.bucket)
    # Sorted ascending by bucket date.
    assert buckets == sorted(buckets)


def test_by_model_breakdown() -> None:
    reader = _reader()
    res = asyncio.run(
        reader.query_metrics(
            MetricsQuery(
                measures=MEASURES,
                from_timestamp=FROM,
                to_timestamp=TO,
                dimensions=[Dimension.MODEL],
            )
        )
    )
    by_model = {r.dimensions[Dimension.MODEL]: r.measures for r in res.rows}
    assert set(by_model) == {"claude-sonnet-4-5", "gpt-4o-mini", "llama-3.3-70b"}
    assert by_model["claude-sonnet-4-5"][Measure.COUNT] == 12
    assert by_model["gpt-4o-mini"][Measure.COUNT] == 7
    assert by_model["llama-3.3-70b"][Measure.COUNT] == 5
    # claude dominates cost, so it ranks first in the "Cost by model" bars.
    cost = {model: _measured(measures, Measure.COST) for model, measures in by_model.items()}
    assert cost["claude-sonnet-4-5"] > cost["gpt-4o-mini"]
    assert cost["claude-sonnet-4-5"] > cost["llama-3.3-70b"]


def test_unsupported_granularity_raises() -> None:
    # A granularity outside the served set is loud, never silently bucketed wrong.
    # (A measure/dimension outside the capability is unconstructable — the contract's
    # typed ``MetricsQuery`` rejects a non-enum member before the reader is reached —
    # so the reader's served-check guards the case where the contract enums grow.)
    reader = _reader()
    with pytest.raises(MonitoringReadNotServedError):
        asyncio.run(
            reader.query_metrics(
                MetricsQuery(measures=MEASURES, from_timestamp=FROM, to_timestamp=TO, granularity="month")
            )
        )


def test_get_trace_found_and_absent() -> None:
    reader = _reader()
    one = asyncio.run(reader.get_trace("docs-demo-001"))
    assert one.id == "docs-demo-001"
    with pytest.raises(TraceNotFoundError):
        asyncio.run(reader.get_trace("does-not-exist"))


def test_a_trace_read_without_payloads_differs_in_them_alone() -> None:
    reader = _reader()
    full = asyncio.run(reader.get_trace("docs-demo-001"))
    assert any(o.input is not None for o in full.observations)
    none = {"input": None, "output": None}
    expected = full.model_copy(
        update={**none, "observations": [o.model_copy(update=none) for o in full.observations]}, deep=True
    )
    assert asyncio.run(reader.get_trace("docs-demo-001", with_payloads=False)) == expected
    assert any(o.input is not None for o in asyncio.run(reader.get_trace("docs-demo-001")).observations)


def test_list_spans_in_window() -> None:
    reader = _reader()
    spans = asyncio.run(reader.list_spans_in_window(FROM, TO))
    # One item per step: every trace's root, plus the newest trace's model step and its
    # two reference steps; a generation is never an item.
    assert len(spans) == 27
    assert spans[0].start >= spans[-1].start  # newest-first default
    assert asyncio.run(reader.list_spans_in_window(FROM, TO, kind=SpanKind.LLM)) == []
    assert len(asyncio.run(reader.list_spans_in_window(FROM, TO, kind=SpanKind.CHAIN))) == 27


def test_sorted_missing_last_places_none_last_in_both_directions() -> None:
    # An item with a None sort value (e.g. an open span's end) sorts LAST
    # regardless of direction, per the monitoring OrderBy contract.
    items = [{"v": 3, "id": "a"}, {"v": None, "id": "b"}, {"v": 1, "id": "c"}]
    val = itemgetter("v")
    idf = itemgetter("id")
    desc = _sorted_missing_last(items, val, idf, reverse=True)
    assert [x["id"] for x in desc] == ["a", "c", "b"]  # 3, 1, then None last
    asc = _sorted_missing_last(items, val, idf, reverse=False)
    assert [x["id"] for x in asc] == ["c", "a", "b"]  # 1, 3, then None last


def test_get_observation_found_and_absent() -> None:
    from datetime import UTC, datetime

    import pytest
    from docs_demo_monitoring.reader import DemoReader
    from docs_demo_monitoring.seed import seed_store
    from docs_demo_monitoring.store import TraceStore
    from tai42_contract.monitoring import ObservationNotFoundError, TraceNotFoundError

    store = TraceStore()
    seed_store(store, datetime(2026, 7, 14, tzinfo=UTC))
    reader = DemoReader(store)
    obs = asyncio.run(reader.get_observation("docs-demo-001", "docs-demo-001-gen"))
    assert obs.name == "chat"
    with pytest.raises(ObservationNotFoundError):
        asyncio.run(reader.get_observation("docs-demo-001", "nope"))
    with pytest.raises(TraceNotFoundError):
        asyncio.run(reader.get_observation("missing", "docs-demo-001-gen"))


def test_the_seeded_references_resolve_and_one_is_unavailable() -> None:
    from datetime import UTC, datetime

    import pytest
    from docs_demo_monitoring.reader import DemoReader
    from docs_demo_monitoring.seed import NEWEST_ANSWER, seed_store
    from docs_demo_monitoring.store import TraceStore
    from tai42_contract.monitoring import PayloadRefUnresolvedError
    from tai42_kit.monitoring import resolve_refs

    store = TraceStore()
    seed_store(store, datetime(2026, 7, 14, tzinfo=UTC))
    newest = max(store.all_traces(), key=lambda t: t.timestamp or datetime.min.replace(tzinfo=UTC))
    reader = DemoReader(store)
    by_name = {o.name: o for o in newest.observations}
    resolved = asyncio.run(resolve_refs(by_name["summarise"].input, reader, trace_id=newest.id))
    assert resolved == {"from_model": NEWEST_ANSWER}
    with pytest.raises(PayloadRefUnresolvedError, match="not yet available or lost"):
        asyncio.run(resolve_refs(by_name["follow_up"].input, reader, trace_id=newest.id))


def test_the_newest_model_step_records_its_message_member_wise_by_reference() -> None:
    """The model step's update holds the generated message with every container member a
    reference to the model call's recorded message, and the references resolve to it."""
    from tai42_contract.monitoring import GENERATION_MESSAGE_METADATA_KEY
    from tai42_kit.monitoring import resolve_refs

    store = TraceStore()
    seed_store(store, NOW)
    newest = max(store.all_traces(), key=lambda t: t.timestamp or NOW)
    by_name = {o.name: o for o in newest.observations}
    model_step, generation = by_name["model"], by_name["chat"]
    assert model_step.kind is SpanKind.CHAIN
    assert generation.parent_id == model_step.id
    assert generation.metadata is not None
    message = generation.metadata[GENERATION_MESSAGE_METADATA_KEY]
    [step] = model_step.output
    assert step["graph"] is None
    assert step["resume"] is None
    assert step["goto"] == []
    [recorded] = step["update"]["messages"]
    for key, member in message.items():
        if isinstance(member, (dict, list)):
            assert recorded[key] == {
                "$tai42_ref": {
                    "span_id": generation.id,
                    "field": "metadata",
                    "pointer": f"/{GENERATION_MESSAGE_METADATA_KEY}/{key}",
                }
            }, key
        else:
            assert recorded[key] == member, key
    reader = DemoReader(store)
    resolved = asyncio.run(resolve_refs(model_step.output, reader, trace_id=newest.id))
    assert resolved == [{"graph": None, "update": {"messages": [message]}, "resume": None, "goto": []}]


def test_every_seeded_model_call_records_the_gen_ai_message_shape() -> None:
    """A model call's input and output are lists of ``{role, parts}`` messages, as a model call records them.

    The input is the prompt as one user message of one text part; the output is the
    generated answer as one assistant message of one text part with its finish reason.
    """
    store = TraceStore()
    seed_store(store, NOW)
    traces = store.all_traces()
    assert len(traces) == 24
    for trace in traces:
        generation = next(o for o in trace.observations if o.kind is SpanKind.LLM)
        root = next(o for o in trace.observations if o.parent_id is None)
        prompt = root.input["messages"][0]["content"]
        assert generation.input == [{"role": "user", "parts": [{"type": "text", "content": prompt}]}], trace.id
        assert isinstance(generation.output, list), trace.id
        [answer] = generation.output
        assert answer["role"] == "assistant", trace.id
        assert answer["finish_reason"] == "stop", trace.id
        [part] = answer["parts"]
        assert part["type"] == "text", trace.id
        assert isinstance(part["content"], str), trace.id
        assert part["content"].strip(" …"), trace.id
