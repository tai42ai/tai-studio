"""The writer and reader carry every member of their contract protocols; one a class only inherits from the
protocol is the protocol's empty stub, so it is missing."""

from __future__ import annotations

import typing

import pytest
from docs_demo_monitoring.reader import DemoReader
from docs_demo_monitoring.store import TraceStore
from docs_demo_monitoring.writer import DemoWriter
from tai42_contract.monitoring import MonitoringReader, MonitoringWriter


@pytest.mark.parametrize(("face", "protocol"), [(DemoWriter, MonitoringWriter), (DemoReader, MonitoringReader)])
def test_each_face_implements_every_protocol_member(face: type, protocol: type) -> None:
    carried = set(vars(face(TraceStore()))).union(*(vars(base) for base in face.__mro__ if base is not protocol))
    assert sorted(typing.get_protocol_members(protocol) - carried) == []
