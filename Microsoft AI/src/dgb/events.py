"""events.py — build, sequence, and fan out GovernorEvents.

The Governor never constructs a GovernorEvent by hand; it goes through an
EventEmitter so sequence numbers and timestamps are assigned in one place. Sinks
are where events go: stdout for the CLI, a replay buffer, a WebSocket broadcast.
"""

from __future__ import annotations

from .contract import EventSink, EventType, GovernorEvent, now


class EventEmitter:
    """Assigns monotonic seq + timestamp and fans events out to every sink."""

    def __init__(self, sinks: "list[EventSink] | None" = None) -> None:
        self._seq = 0
        self._sinks: list[EventSink] = list(sinks or [])

    def add_sink(self, sink: EventSink) -> None:
        self._sinks.append(sink)

    def emit(self, type: EventType, **payload: object) -> GovernorEvent:
        self._seq += 1
        event = GovernorEvent(seq=self._seq, t=now(), type=type, payload=dict(payload))
        for sink in self._sinks:
            sink(event)
        return event

    @property
    def seq(self) -> int:
        return self._seq


def stdout_sink(event: GovernorEvent) -> None:
    """A human-readable console sink for the CLI smoke test."""
    p = event.payload
    tag = event.type.value if hasattr(event.type, "value") else event.type
    bal = p.get("balance")
    pct = p.get("runway_pct")
    head = f"[{event.seq:>3}] {tag:<16}"
    if bal is not None and pct is not None:
        head += f" runway={pct:>5.0%} bal={bal:>7.1f}"
    detail = _summarize(tag, p)
    print(head + (f"  {detail}" if detail else ""))


def _summarize(tag: str, p: dict) -> str:
    if tag == "run_started":
        return f'brief="{p.get("brief")}" treasury={p.get("treasury")}'
    if tag == "salary_charged":
        return f'-{p.get("total"):.1f} salaries'
    if tag == "action":
        return f'{p.get("role")} {p.get("kind")}: {p.get("detail")}'
    if tag == "authorized":
        return f'{p.get("role")} -> {p.get("decision")} ({p.get("model")}) {p.get("reason")}'
    if tag == "compute_charged":
        return f'{p.get("role")} {p.get("model")} -{p.get("cost"):.1f} ({p.get("tokens_in")}+{p.get("tokens_out")} tok)'
    if tag == "policy_directive":
        return f'{p.get("kind").upper()} {p.get("target")}: {p.get("reason")}'
    if tag == "review":
        return f'{p.get("verdict").upper()}: {p.get("reason")}'
    if tag == "escalation":
        opts = ", ".join(o["label"] for o in p.get("options", []))
        return f'!! {p.get("reason")} | options: {opts}'
    if tag == "decision":
        return f'CEO chose: {p.get("label")} ({p.get("effect")})'
    if tag == "run_finished":
        return f'>>> {p.get("outcome").upper()} after {p.get("round")} rounds'
    if tag == "cap_blocked":
        return f'live run blocked: {p.get("reason")}'
    return ""


__all__ = ["EventEmitter", "stdout_sink"]
