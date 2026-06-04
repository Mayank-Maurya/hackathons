"""Integration tests for the swarm loop. Deterministic on the mock backend."""

from __future__ import annotations

from dgb.contract import Escalation, EventType, Outcome
from dgb.events import EventEmitter
from dgb.orchestrator import Orchestrator


def run(rounds_to_pass: int, decide=None, treasury=None) -> tuple[Orchestrator, list]:
    events: list = []
    emitter = EventEmitter([events.append])
    orc = Orchestrator(
        brief="URL shortener",
        rounds_to_pass=rounds_to_pass,
        treasury=treasury,
        emitter=emitter,
        decide=decide or (lambda esc: None),
    )
    report = orc.run()
    return report, events


def test_easy_run_ships():
    report, _ = run(rounds_to_pass=3)
    assert report.outcome == Outcome.SHIPPED
    assert report.balance > 0


def test_hard_run_goes_bankrupt_without_rescue():
    report, _ = run(rounds_to_pass=12)
    assert report.outcome == Outcome.BANKRUPT
    assert report.balance <= 0


def test_capital_injection_changes_outcome_to_shipped():
    # The same hard scenario ships if the CEO injects capital — proving the
    # human decision is load-bearing.
    def inject(esc: Escalation):
        return next(o.id for o in esc.options if o.effect == "inject_capital")

    report, _ = run(rounds_to_pass=12, decide=inject)
    assert report.outcome == Outcome.SHIPPED


def test_cut_scope_lets_it_barely_ship():
    def cut(esc: Escalation):
        return next(o.id for o in esc.options if o.effect == "cut_scope")

    report, _ = run(rounds_to_pass=12, decide=cut)
    assert report.outcome == Outcome.SHIPPED


def test_event_stream_is_well_formed():
    _, events = run(rounds_to_pass=12)
    # Monotonic sequence numbers, starting at 1.
    seqs = [e.seq for e in events]
    assert seqs == list(range(1, len(events) + 1))
    # Bookended by run_started / run_finished.
    assert events[0].type == EventType.RUN_STARTED
    assert events[-1].type == EventType.RUN_FINISHED
    # The full pressure arc appears in order: pause -> downgrade -> escalate.
    directive_kinds = [
        e.payload["kind"] for e in events if e.type == EventType.POLICY_DIRECTIVE
    ]
    assert directive_kinds.index("pause") < directive_kinds.index("downgrade")
    assert directive_kinds.index("downgrade") < directive_kinds.index("escalate")


def test_every_event_round_trips_through_json():
    import json

    _, events = run(rounds_to_pass=12)
    for e in events:
        restored = type(e).from_dict(json.loads(e.to_json()))
        assert restored.seq == e.seq
        assert restored.type == e.type
        assert restored.payload == e.payload
