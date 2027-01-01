"""The docs-demo monitoring writer — a real, fail-safe recorder.

Emit methods record live spans/events into the shared ``TraceStore`` (so a tool
run during a capture session lands in the same dashboard as the seed), while
honoring the contract's FAIL-SAFE invariant: an emit never raises into
application code — it catches and logs. The only precondition that raises is
``record_span`` with no ``trace_id`` (a caller bug, per the contract).

Every recorded input, output and metadata value goes through the kit encoder, so a
``SecretValue`` is stored as ``"[secret]"`` and a ``payload_ref`` as its one-key
reference object — exactly the form a production writer records. An in-memory store
has nothing to deliver, so its export health is always zero.
"""

from __future__ import annotations

import contextlib
import logging
import secrets
import uuid
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from contextvars import ContextVar, Token
from datetime import UTC, datetime
from typing import Any, override

import meteorjson
from tai42_contract.monitoring import (
    DEFAULT_LEVEL,
    MonitoringExportHealth,
    MonitoringLevel,
    MonitoringObservation,
    MonitoringWriter,
    RecordId,
    Span,
    SpanKind,
    TokenUsage,
    TraceContext,
    is_span_id,
    is_trace_id,
)
from tai42_kit.monitoring import encode_payload

from docs_demo_monitoring.store import TraceStore

logger = logging.getLogger(__name__)

# Ambient stack of the activated spans of the current async context, and a
# suppression flag toggled by ``disable()``. An ended span stays listed when it
# was ended from another context, but never counts as current.
_SPAN_STACK: ContextVar[tuple[DemoSpan | _ContextSpan, ...]] = ContextVar("docs_demo_span_stack", default=())
_DISABLED: ContextVar[bool] = ContextVar("docs_demo_disabled", default=False)


def _now() -> datetime:
    return datetime.now(UTC)


def _recorded(value: Any) -> Any:
    """``value`` in the form a production writer records it (``None`` stays ``None``)."""
    if value is None:
        return None
    try:
        return meteorjson.loads(encode_payload(value))
    except Exception:
        logger.exception("docs-demo writer could not encode a %s value", type(value).__qualname__)
        return {"$tai42_unencodable": type(value).__qualname__}


def _current() -> DemoSpan | _ContextSpan | None:
    for span in reversed(_SPAN_STACK.get()):
        if not span.ended:
            return span
    return None


class _InertSpan:
    """Returned when emission is disabled or setup failed — records nothing."""

    @property
    def id(self) -> str:
        return ""

    def update(self, **_: Any) -> None:
        pass

    def set_trace_metadata(self, **_: Any) -> None:
        pass

    def end(self, *, end_time: datetime | None = None) -> None:
        pass


class _ContextSpan:
    """A span a ``TraceContext`` names, made current by ``use_trace_context``.

    It is not this writer's to end or amend: it only parents the spans started under it.
    """

    ended = False

    def __init__(self, trace_id: str, span_id: str) -> None:
        self.trace_id = trace_id
        self.id = span_id


class DemoSpan:
    """A handle to a recorded observation. Every method is fail-safe."""

    def __init__(self, store: TraceStore, trace_id: str, observation: MonitoringObservation) -> None:
        """Hold ``observation``, which ``store`` keeps in the trace ``trace_id``."""
        self._store = store
        self.trace_id = trace_id
        self._obs = observation
        self.ended = False
        self._token: Token[tuple[DemoSpan | _ContextSpan, ...]] | None = None

    @property
    def id(self) -> str:
        """The observation's id."""
        return self._obs.id

    @property
    def observation(self) -> MonitoringObservation:
        """The recorded observation itself."""
        return self._obs

    def activate(self) -> None:
        """Make this the current span of the calling context until it ends."""
        self._token = _SPAN_STACK.set((*_SPAN_STACK.get(), self))

    def update(
        self,
        *,
        output: Any = None,
        model: str | None = None,
        usage: TokenUsage | None = None,
        metadata: dict[str, Any] | None = None,
        level: MonitoringLevel | None = None,
        status_message: str | None = None,
    ) -> None:
        """Amend the observation with what is given; metadata merges key-wise into what it holds."""
        try:
            if output is not None:
                self._obs.output = _recorded(output)
            if model is not None:
                self._obs.model = model
            if usage is not None:
                self._obs.input_tokens = usage.input_tokens
                self._obs.output_tokens = usage.output_tokens
                self._obs.total_tokens = usage.total_tokens
                if usage.cost_usd is not None:
                    self._store.record_cost(self.trace_id, self._obs.id, usage.cost_usd)
            if metadata:
                self._obs.metadata = {**(self._obs.metadata or {}), **_recorded(metadata)}
            if level is not None:
                self._obs.level = level.value
            if status_message is not None:
                self._obs.status_message = status_message
        except Exception:  # fail-safe: a monitoring outage must not break the caller
            logger.exception("DemoSpan.update failed")

    def set_trace_metadata(self, *, name: str | None = None, tags: list[str] | None = None) -> None:
        """Set the enclosing trace's tags, and its name in the trace metadata."""
        try:
            trace = self._store.get(self.trace_id)
            if trace is None:
                return
            if tags is not None:
                trace.tags = list(tags)
            if name is not None:
                trace.metadata = {**(trace.metadata or {}), "name": name}
        except Exception:  # fail-safe
            logger.exception("DemoSpan.set_trace_metadata failed")

    def end(self, *, end_time: datetime | None = None) -> None:
        """End the span at ``end_time``, else now; an ended span stays as it is."""
        if self.ended:
            return
        self.ended = True
        self._obs.end = end_time or _now()
        token, self._token = self._token, None
        if token is not None:
            # Ended from another context than the one that activated it: ``ended`` keeps
            # it from ever being current there.
            with contextlib.suppress(ValueError):
                _SPAN_STACK.reset(token)


class DemoWriter(MonitoringWriter):
    """Write half of the docs-demo backend: records real spans into the store."""

    def __init__(self, store: TraceStore) -> None:
        """Record into ``store``."""
        self._store = store
        self._listener: Callable[[MonitoringExportHealth], None] | None = None

    # --- emit (fail-safe) --------------------------------------------------

    @override
    def open_span(
        self,
        *,
        name: str,
        kind: SpanKind,
        trace_context: TraceContext | None = None,
        input_: Any = None,
        model: str | None = None,
        model_parameters: dict[str, Any] | None = None,
        metadata: dict[str, Any] | None = None,
        start_time: datetime | None = None,
        activate: bool = False,
    ) -> Span:
        """Record a span opened at ``start_time``, else now, and return its handle; an inert one while disabled."""
        if _DISABLED.get():
            return _InertSpan()
        try:
            now = start_time or _now()
            trace_id = self._resolve_trace_id(trace_context)
            self._store.ensure_trace(
                trace_id,
                timestamp=now,
                tags=list(trace_context.tags) if trace_context and trace_context.tags else None,
                metadata=trace_context.metadata if trace_context else None,
            )
            obs = MonitoringObservation(
                id=secrets.token_hex(8),
                trace_id=trace_id,
                parent_id=self._parent_id(trace_context),
                kind=kind,
                name=name,
                level=DEFAULT_LEVEL.value,
                input=_recorded(input_),
                model=model,
                metadata=_recorded(metadata) if metadata else None,
                start=now,
            )
            self._store.add_observation(trace_id, obs)
            span = DemoSpan(self._store, trace_id, obs)
            if activate:
                span.activate()
        except Exception:  # fail-safe: never break the caller
            logger.exception("DemoWriter.open_span failed")
            return _InertSpan()
        return span

    @override
    @contextmanager
    def start_span(
        self,
        *,
        name: str,
        kind: SpanKind,
        trace_context: TraceContext | None = None,
        input_: Any = None,
        model: str | None = None,
        model_parameters: dict[str, Any] | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> Iterator[Span]:
        """Open a span that is current for the block and ends with it."""
        span = self.open_span(
            name=name,
            kind=kind,
            trace_context=trace_context,
            input_=input_,
            model=model,
            model_parameters=model_parameters,
            metadata=metadata,
            activate=True,
        )
        try:
            yield span
        finally:
            span.end()

    @override
    @contextmanager
    def use_span(self, span: Span) -> Iterator[None]:
        """Make ``span`` current for the block without ending it (fail-safe).

        The inert span changes nothing; a span this writer did not open is logged and changes nothing.
        """
        if isinstance(span, _InertSpan):
            yield
            return
        if not isinstance(span, DemoSpan) or span._store is not self._store:
            logger.error("DemoWriter.use_span got a span this writer did not open: %s", type(span).__qualname__)
            yield
            return
        token = _SPAN_STACK.set((*_SPAN_STACK.get(), span))
        try:
            yield
        finally:
            _SPAN_STACK.reset(token)

    @override
    @contextmanager
    def use_trace_context(self, trace_context: TraceContext) -> Iterator[None]:
        """Make the span ``trace_context`` names current for the block (fail-safe).

        That span parents every span started in the block; it is not this writer's, so
        ``update_current_span`` amends nothing under it. A span already current changes
        nothing; a context naming no valid span is logged and changes nothing.
        """
        trace_id, span_id = trace_context.trace_id, trace_context.parent_span_id
        if not (trace_id and is_trace_id(trace_id) and span_id and is_span_id(span_id)):
            logger.error("DemoWriter.use_trace_context got a context naming no valid span: %r", trace_context)
            yield
            return
        current = _current()
        if current is not None and (current.trace_id, current.id) == (trace_id, span_id):
            yield
            return
        token = _SPAN_STACK.set((*_SPAN_STACK.get(), _ContextSpan(trace_id, span_id)))
        try:
            yield
        finally:
            _SPAN_STACK.reset(token)

    @override
    def record_span(
        self,
        *,
        name: str,
        kind: SpanKind,
        start: datetime,
        end: datetime,
        trace_context: TraceContext,
        input_: Any = None,
        output: Any = None,
        level: MonitoringLevel | None = None,
        status_message: str | None = None,
        model: str | None = None,
        usage: TokenUsage | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> None:
        """Record a span that already ran from ``start`` to ``end``.

        This path has no ambient context to fall back to, so a context with no
        ``trace_id`` is a caller bug and raises ``ValueError``.
        """
        if not trace_context.trace_id:
            raise ValueError("record_span requires trace_context.trace_id")
        span = self.open_span(
            name=name,
            kind=kind,
            trace_context=trace_context,
            input_=input_,
            model=model,
            metadata=metadata,
            start_time=start,
        )
        span.update(output=output, usage=usage, level=level, status_message=status_message)
        span.end(end_time=end)

    @override
    def create_event(
        self,
        *,
        name: str,
        level: MonitoringLevel = DEFAULT_LEVEL,
        trace_context: TraceContext | None = None,
        input_: Any = None,
        output: Any = None,
        status_message: str | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> RecordId | None:
        """Record an event, a span of no duration; its record id, or ``None`` when nothing was recorded."""
        span = self.open_span(
            name=name, kind=SpanKind.EVENT, trace_context=trace_context, input_=input_, metadata=metadata
        )
        if not isinstance(span, DemoSpan):
            return None
        span.update(output=output, level=level, status_message=status_message)
        span.end(end_time=span.observation.start)
        return RecordId(trace_id=span.trace_id, span_id=span.id)

    @override
    def update_current_span(
        self,
        *,
        level: MonitoringLevel | None = None,
        status_message: str | None = None,
        metadata: dict[str, Any] | None = None,
        input_: Any = None,
        output: Any = None,
    ) -> None:
        """Amend the current span, when it is one this writer opened."""
        if _DISABLED.get():
            return
        span = _current()
        if not isinstance(span, DemoSpan):
            return
        try:
            if input_ is not None:
                span.observation.input = _recorded(input_)
        except Exception:  # fail-safe
            logger.exception("DemoWriter.update_current_span failed")
        span.update(output=output, metadata=metadata, level=level, status_message=status_message)

    @override
    @contextmanager
    def trace_attributes(
        self,
        *,
        name: str | None = None,
        tags: list[str] | None = None,
        metadata: dict[str, Any] | None = None,
        user_id: str | None = None,
        session_id: str | None = None,
    ) -> Iterator[None]:
        """Set the current trace's attributes, which stay after the block; none is written while disabled.

        ``user_id`` and ``session_id`` go into the trace metadata, since ``MonitoringTrace`` has no
        field for them.
        """
        if not _DISABLED.get():
            try:
                span = _current()
                trace = self._store.get(span.trace_id) if span is not None else None
                if trace is not None:
                    if tags is not None:
                        trace.tags = list(tags)
                    if metadata is not None or name is not None or user_id is not None or session_id is not None:
                        extra = dict(_recorded(metadata) or {})
                        if name is not None:
                            extra["name"] = name
                        if user_id is not None:
                            extra["user_id"] = user_id
                        if session_id is not None:
                            extra["session_id"] = session_id
                        trace.metadata = {**(trace.metadata or {}), **extra}
            except Exception:  # fail-safe
                logger.exception("DemoWriter.trace_attributes failed")
        yield

    # --- queries (never raise) --------------------------------------------

    @override
    def current_trace_id(self) -> str | None:
        """The current span's trace id, or ``None`` outside a span."""
        span = _current()
        return span.trace_id if span is not None else None

    @override
    def current_span_id(self) -> str | None:
        """The current span's id, or ``None`` outside a span."""
        span = _current()
        return span.id if span is not None else None

    @override
    def is_recording(self) -> bool:
        """Always true: it records into its store."""
        return True

    @override
    def export_health(self) -> MonitoringExportHealth:
        """Zero health: an in-memory store has nothing to deliver, so nothing can fail."""
        return MonitoringExportHealth()

    @override
    def set_health_listener(self, listener: Callable[[MonitoringExportHealth], None] | None) -> None:
        """Have ``listener`` called with the health at each flush and shutdown; ``None`` removes it."""
        self._listener = listener

    # --- suppression ------------------------------------------------------

    @override
    @contextmanager
    def disable(self) -> Iterator[None]:
        """Suppress every emission in the block."""
        token = _DISABLED.set(True)
        try:
            yield
        finally:
            _DISABLED.reset(token)

    # --- lifecycle ---------------------------------------------------------

    @override
    def flush(self) -> None:
        """Report the health; an in-memory store buffers nothing."""
        self._notify()

    @override
    def shutdown(self) -> None:
        """Report the health; there is no background client to evict."""
        self._notify()

    def _notify(self) -> None:
        listener = self._listener
        if listener is None:
            return
        try:
            listener(self.export_health())
        except Exception:
            logger.exception("docs-demo health listener failed")

    # --- helpers -----------------------------------------------------------

    def _resolve_trace_id(self, trace_context: TraceContext | None) -> str:
        if trace_context and trace_context.trace_id:
            return trace_context.trace_id
        span = _current()
        if span is not None:
            return span.trace_id
        return uuid.uuid4().hex

    def _parent_id(self, trace_context: TraceContext | None) -> str | None:
        if trace_context and trace_context.trace_id:
            return trace_context.parent_span_id
        span = _current()
        return span.id if span is not None else None
