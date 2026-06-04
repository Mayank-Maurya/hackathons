"""contract.py — the FROZEN seam between orchestration and the Governor.

These types are also the wire format for the dashboard. Treat them as frozen:
if a field here changes, the Governor, the orchestrator, AND the dashboard must
change in the same commit (CLAUDE.md invariant #2).

The orchestrator may only touch the Governor through the `Governor` Protocol
below — never its internals (invariant #4).

------------------------------------------------------------------------------
GovernorEvent payload shapes (the dashboard renders ONLY these events).
Every payload is JSON-serializable. Enums are stored as their string values.
`balance` is absolute treasury credits; `runway_pct` is balance / starting
treasury in [0, 1].

  RUN_STARTED      {brief, treasury, starting_treasury, runway_pct,
                    agents: [{role, salary, model}], cost_model: {...}}
  ROUND_STARTED    {round, balance, runway_pct}
  SALARY_CHARGED   {round, total, balance, runway_pct,
                    per_agent: [{role, amount}]}
  ACTION           {round, role, kind, detail, balance, runway_pct}
                    # kind: plan|build|review|test|handoff — the activity feed
  AUTHORIZED       {round, role, decision, model, est_cost, reason,
                    balance, runway_pct}        # decision: allow|downgrade|deny
  COMPUTE_CHARGED  {round, role, model, tokens_in, tokens_out, cost,
                    balance, runway_pct}
  POLICY_DIRECTIVE {round, kind, target, reason, runway_pct, balance}
                    # kind: pause|resume|downgrade|escalate|none
  REVIEW           {round, verdict, reason}     # verdict: pass|reject
  ESCALATION       {id, round, reason, runway_pct, balance,
                    options: [{id, label, effect, arg}]}
  DECISION         {escalation_id, option_id, label, effect, arg,
                    balance, runway_pct}
  RUN_FINISHED     {outcome, round, balance, runway_pct, artifact_path}
                    # outcome: shipped|bankrupt|max_rounds
  CAP_BLOCKED      {reason, global_cap_remaining}   # live run refused by cap
------------------------------------------------------------------------------
"""

from __future__ import annotations

import json
import time
from dataclasses import asdict, dataclass, field
from enum import Enum
from typing import Any, Callable, Protocol, runtime_checkable


# --------------------------------------------------------------------------- #
# Roles — fixed 5-agent team (scope is locked; do not add configurable teams). #
# --------------------------------------------------------------------------- #
class Role(str, Enum):
    COFOUNDER = "cofounder"      # orchestrator / planner
    TECH_LEAD = "tech_lead"      # reviews, can reject -> rework
    SDE_1 = "sde_1"              # engineer
    SDE_2 = "sde_2"              # engineer
    CFO = "cfo"                  # the Governor itself (overhead on payroll)

    @property
    def label(self) -> str:
        return {
            Role.COFOUNDER: "Co-founder",
            Role.TECH_LEAD: "Tech Lead",
            Role.SDE_1: "SDE-1",
            Role.SDE_2: "SDE-2",
            Role.CFO: "CFO",
        }[self]


# --------------------------------------------------------------------------- #
# Admission-control decision returned by Governor.authorize().                 #
# --------------------------------------------------------------------------- #
class Decision(str, Enum):
    ALLOW = "allow"          # proceed on the requested model
    DOWNGRADE = "downgrade"  # proceed, but on the cheaper model (see .model)
    DENY = "deny"            # cannot afford / not permitted right now


class Outcome(str, Enum):
    SHIPPED = "shipped"
    BANKRUPT = "bankrupt"
    MAX_ROUNDS = "max_rounds"


class DirectiveKind(str, Enum):
    NONE = "none"
    PAUSE = "pause"          # pause a non-critical agent
    RESUME = "resume"
    DOWNGRADE = "downgrade"  # global posture: prefer the cheap model
    ESCALATE = "escalate"    # hand the decision to the CEO (human)


# --------------------------------------------------------------------------- #
# Value types crossing the seam.                                              #
# --------------------------------------------------------------------------- #
@dataclass(frozen=True)
class Usage:
    """Actual token usage for one agent action, recorded after the fact."""
    role: Role
    model: str
    tokens_in: int
    tokens_out: int


@dataclass(frozen=True)
class Authorization:
    """Result of a pre-flight Governor.authorize() admission check."""
    decision: Decision
    model: str          # the model the agent should actually use
    est_cost: float     # estimated credits this action will cost
    reason: str


@dataclass(frozen=True)
class Directive:
    """A deterministic instruction emitted by the policy engine."""
    kind: DirectiveKind
    target: str         # role value, "all", or "" — what the directive acts on
    reason: str


@dataclass(frozen=True)
class EscalationOption:
    """One choice the CEO can pick when the Governor escalates."""
    id: str
    label: str
    effect: str         # "inject_capital" | "fire_agent" | "cut_scope"
    arg: Any = None     # amount / role value / scope delta


@dataclass
class Escalation:
    """An open ask to the human CEO. Resolved via resolve_escalation()."""
    id: str
    round: int
    reason: str
    runway_pct: float
    balance: float
    options: list[EscalationOption]
    resolved: bool = False
    chosen_option_id: str | None = None


@dataclass
class TickResult:
    """What one round-tick did: salaries charged, policy directives, state."""
    round: int
    balance: float
    runway_pct: float
    bankrupt: bool
    directives: list[Directive] = field(default_factory=list)
    escalation: Escalation | None = None   # set if this tick escalated


# --------------------------------------------------------------------------- #
# The wire envelope. Everything the dashboard sees is one of these.           #
# --------------------------------------------------------------------------- #
class EventType(str, Enum):
    RUN_STARTED = "run_started"
    ROUND_STARTED = "round_started"
    SALARY_CHARGED = "salary_charged"
    ACTION = "action"
    AUTHORIZED = "authorized"
    COMPUTE_CHARGED = "compute_charged"
    POLICY_DIRECTIVE = "policy_directive"
    REVIEW = "review"
    ESCALATION = "escalation"
    DECISION = "decision"
    RUN_FINISHED = "run_finished"
    CAP_BLOCKED = "cap_blocked"


@dataclass
class GovernorEvent:
    """Frozen wire envelope. seq is monotonic per run; t is unix seconds
    (used to reproduce timing on replay)."""
    seq: int
    t: float
    type: EventType
    payload: dict[str, Any]

    def to_dict(self) -> dict[str, Any]:
        return {
            "seq": self.seq,
            "t": self.t,
            "type": self.type.value if isinstance(self.type, EventType) else self.type,
            "payload": self.payload,
        }

    def to_json(self) -> str:
        return json.dumps(self.to_dict(), separators=(",", ":"))

    @classmethod
    def from_dict(cls, d: dict[str, Any]) -> "GovernorEvent":
        return cls(
            seq=d["seq"],
            t=d["t"],
            type=EventType(d["type"]),
            payload=d["payload"],
        )


# A sink consumes finished events (append to replay log, push to a WS, print).
EventSink = Callable[[GovernorEvent], None]


# --------------------------------------------------------------------------- #
# The Governor Protocol — the ONLY surface the orchestrator may call.         #
# Budget math behind these methods is deterministic Python, never an LLM      #
# (invariant #1). Implemented by governor.LiveGovernor.                       #
# --------------------------------------------------------------------------- #
@runtime_checkable
class Governor(Protocol):
    def authorize(
        self,
        role: Role,
        *,
        model: str,
        est_tokens_in: int,
        est_tokens_out: int,
        critical: bool,
    ) -> Authorization:
        """Pre-flight admission control. May DOWNGRADE the model or DENY the
        action before any spend happens. Deterministic."""
        ...

    def record(self, usage: Usage) -> None:
        """Debit the treasury for actual token usage after an action."""
        ...

    def tick(self, round_no: int) -> TickResult:
        """Advance one round: charge salaries, recompute runway, run the
        policy engine, possibly escalate. Returns the resulting state."""
        ...

    def resolve_escalation(self, escalation_id: str, option_id: str) -> None:
        """Apply the CEO's chosen option (inject capital / fire / cut scope)
        deterministically and clear the escalation."""
        ...

    def balance(self) -> float:
        """Current treasury credits remaining."""
        ...

    def global_cap_remaining(self) -> float:
        """Credits left under the global daily self-protection cap."""
        ...


def now() -> float:
    """Single clock source so replay timing is consistent."""
    return time.time()


__all__ = [
    "Role",
    "Decision",
    "Outcome",
    "DirectiveKind",
    "Usage",
    "Authorization",
    "Directive",
    "EscalationOption",
    "Escalation",
    "TickResult",
    "EventType",
    "GovernorEvent",
    "EventSink",
    "Governor",
    "now",
]
