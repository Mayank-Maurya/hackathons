"""Shared test fixtures. The whole suite is deterministic — no Azure, no network."""

from __future__ import annotations

import pytest

from dgb.contract import GovernorEvent
from dgb.cost_model import DEMO_COST_MODEL
from dgb.events import EventEmitter
from dgb.governor import LiveGovernor


class CapturingEmitter(EventEmitter):
    """An EventEmitter that also keeps every event for assertions."""

    def __init__(self) -> None:
        self.events: list[GovernorEvent] = []
        super().__init__(sinks=[self.events.append])

    def of_type(self, type_value: str) -> list[GovernorEvent]:
        return [e for e in self.events if e.type.value == type_value]

    def last(self, type_value: str) -> GovernorEvent:
        matches = self.of_type(type_value)
        assert matches, f"no event of type {type_value!r} was emitted"
        return matches[-1]


@pytest.fixture
def emitter() -> CapturingEmitter:
    return CapturingEmitter()


@pytest.fixture
def governor(emitter: CapturingEmitter) -> LiveGovernor:
    return LiveGovernor(emitter=emitter, cost_model=DEMO_COST_MODEL, treasury=1000.0)
