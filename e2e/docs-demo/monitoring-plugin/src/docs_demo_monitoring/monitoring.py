"""The registered docs-demo monitoring backend: one writer + one reader over a shared, seeded trace store.

Importing this module fires ``@tai42_app.monitoring.register_monitoring`` on the
zero-arg builder, so naming ``docs_demo_monitoring`` in a manifest's
``monitoring_module`` installs it (replacing the no-op default). The builder
seeds the store with the demo dataset — that is the package's whole purpose.
"""

from __future__ import annotations

from datetime import UTC, datetime

from tai42_contract.app import tai42_app

from docs_demo_monitoring.reader import DemoReader
from docs_demo_monitoring.seed import seed_store
from docs_demo_monitoring.store import TraceStore
from docs_demo_monitoring.writer import DemoWriter


class DemoMonitoring:
    """One backend, two faces: a recording writer and an aggregating reader."""

    def __init__(self, store: TraceStore) -> None:
        """Put both faces over ``store``."""
        self._store = store
        self._writer = DemoWriter(store)
        self._reader = DemoReader(store)

    @property
    def writer(self) -> DemoWriter:
        """The face that records."""
        return self._writer

    @property
    def reader(self) -> DemoReader:
        """The face that aggregates."""
        return self._reader


@tai42_app.monitoring.register_monitoring
def build_monitoring() -> DemoMonitoring:
    """Build the docs-demo backend, pre-seeded with the demo dataset."""
    store = TraceStore()
    seed_store(store, datetime.now(UTC))
    return DemoMonitoring(store)
