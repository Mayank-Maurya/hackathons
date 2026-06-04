"""policy.py — deterministic budget-pressure policy. Thresholds -> directives.

This is the "what to do under pressure" brain, and it is 100% plain Python
(invariant #1). `evaluate()` is a pure function: it reads the current runway and
posture and returns the directives needed to reach the correct posture. It never
mutates anything and never calls a model. The Governor owns the mutable
`PolicyState`, applies the directives, and emits the events.

Thresholds (fraction of starting treasury remaining):
  < 40%  pause non-critical agents      (less parallelism)
  < 25%  downgrade to the cheap model   (cheaper labor)
  < 15%  escalate to the CEO            (human makes the hard call)
"""

from __future__ import annotations

from dataclasses import dataclass, field

from .contract import Directive, DirectiveKind, Role

# Roles the policy will never pause — orchestration, review, and governance
# are load-bearing. Parallelism (the second engineer) is what gets cut first.
CRITICAL_ROLES: frozenset[Role] = frozenset(
    {Role.COFOUNDER, Role.TECH_LEAD, Role.CFO}
)

# Order in which non-critical agents are paused under pressure.
PAUSE_ORDER: tuple[Role, ...] = (Role.SDE_2,)


@dataclass(frozen=True)
class Thresholds:
    pause_pct: float = 0.40
    downgrade_pct: float = 0.25
    escalate_pct: float = 0.15
    # Hysteresis: only resume paused agents once runway recovers comfortably
    # above the pause line (e.g. after a capital injection), to avoid flapping.
    resume_pct: float = 0.50


@dataclass
class PolicyState:
    """Mutable posture, owned and updated by the Governor."""
    downgraded: bool = False
    escalated: bool = False
    paused: set[Role] = field(default_factory=set)


def evaluate(
    runway_pct: float,
    state: PolicyState,
    *,
    thresholds: Thresholds = Thresholds(),
) -> list[Directive]:
    """Pure: return the NEW directives required to move `state` into the posture
    that `runway_pct` demands. Idempotent — already-applied postures produce no
    directive, so the Governor won't spam duplicate events."""
    directives: list[Directive] = []

    # --- Recovery first: if we've climbed back up, unwind the posture. -------
    if runway_pct >= thresholds.resume_pct and state.paused:
        for role in sorted(state.paused, key=lambda r: r.value):
            directives.append(
                Directive(
                    kind=DirectiveKind.RESUME,
                    target=role.value,
                    reason=(
                        f"Runway recovered to {runway_pct:.0%}; "
                        f"resuming {role.label}."
                    ),
                )
            )
        return directives

    # --- Tightening: pause -> downgrade -> escalate, in severity order. ------
    if runway_pct < thresholds.pause_pct:
        for role in PAUSE_ORDER:
            if role not in state.paused:
                directives.append(
                    Directive(
                        kind=DirectiveKind.PAUSE,
                        target=role.value,
                        reason=(
                            f"Runway {runway_pct:.0%} < {thresholds.pause_pct:.0%}; "
                            f"pausing {role.label} to cut parallel burn."
                        ),
                    )
                )

    if runway_pct < thresholds.downgrade_pct and not state.downgraded:
        directives.append(
            Directive(
                kind=DirectiveKind.DOWNGRADE,
                target="all",
                reason=(
                    f"Runway {runway_pct:.0%} < {thresholds.downgrade_pct:.0%}; "
                    f"downgrading the swarm to the cheap model."
                ),
            )
        )

    if runway_pct < thresholds.escalate_pct and not state.escalated:
        directives.append(
            Directive(
                kind=DirectiveKind.ESCALATE,
                target="ceo",
                reason=(
                    f"Runway {runway_pct:.0%} < {thresholds.escalate_pct:.0%}; "
                    f"the CFO cannot stay solvent alone — escalating to the CEO."
                ),
            )
        )

    return directives


def is_pausable(role: Role) -> bool:
    return role not in CRITICAL_ROLES


__all__ = [
    "Thresholds",
    "PolicyState",
    "evaluate",
    "CRITICAL_ROLES",
    "PAUSE_ORDER",
    "is_pausable",
]
