"""Deterministic tests for the policy engine. Thresholds -> directives, pure."""

from __future__ import annotations

from dgb.contract import DirectiveKind, Role
from dgb.policy import PolicyState, Thresholds, evaluate, is_pausable

TH = Thresholds()


def kinds(directives) -> set[str]:
    return {d.kind.value for d in directives}


def test_healthy_runway_no_directives():
    assert evaluate(1.0, PolicyState()) == []
    assert evaluate(0.41, PolicyState()) == []


def test_pause_fires_below_40():
    ds = evaluate(0.39, PolicyState())
    assert DirectiveKind.PAUSE.value in kinds(ds)
    pause = next(d for d in ds if d.kind == DirectiveKind.PAUSE)
    assert pause.target == Role.SDE_2.value  # parallelism is cut first


def test_pause_is_idempotent():
    state = PolicyState(paused={Role.SDE_2})
    # Already paused -> no new pause directive at the same pressure.
    assert DirectiveKind.PAUSE.value not in kinds(evaluate(0.35, state))


def test_downgrade_fires_below_25_once():
    state = PolicyState(paused={Role.SDE_2})
    ds = evaluate(0.24, state)
    assert DirectiveKind.DOWNGRADE.value in kinds(ds)
    # Apply, then re-evaluate: no duplicate downgrade.
    state.downgraded = True
    assert DirectiveKind.DOWNGRADE.value not in kinds(evaluate(0.20, state))


def test_escalate_fires_below_15_once():
    state = PolicyState(paused={Role.SDE_2}, downgraded=True)
    ds = evaluate(0.14, state)
    assert DirectiveKind.ESCALATE.value in kinds(ds)
    state.escalated = True
    assert DirectiveKind.ESCALATE.value not in kinds(evaluate(0.10, state))


def test_severity_stacks_when_crossing_multiple_thresholds():
    # From a clean posture, a sudden drop to 10% should pause, downgrade, AND
    # escalate in one evaluation.
    ds = evaluate(0.10, PolicyState())
    assert {
        DirectiveKind.PAUSE.value,
        DirectiveKind.DOWNGRADE.value,
        DirectiveKind.ESCALATE.value,
    } <= kinds(ds)


def test_recovery_resumes_paused_agents_above_resume_line():
    state = PolicyState(paused={Role.SDE_2}, downgraded=True, escalated=True)
    ds = evaluate(0.55, state)  # above resume_pct (0.50)
    assert kinds(ds) == {DirectiveKind.RESUME.value}
    assert next(d for d in ds if d.kind == DirectiveKind.RESUME).target == Role.SDE_2.value


def test_no_flap_between_pause_and_resume_lines():
    # Between pause (40%) and resume (50%) lines, a paused agent stays paused.
    state = PolicyState(paused={Role.SDE_2})
    assert evaluate(0.45, state) == []


def test_critical_roles_are_never_pausable():
    assert not is_pausable(Role.COFOUNDER)
    assert not is_pausable(Role.TECH_LEAD)
    assert not is_pausable(Role.CFO)
    assert is_pausable(Role.SDE_1)
    assert is_pausable(Role.SDE_2)


def test_thresholds_are_the_documented_values():
    assert (TH.pause_pct, TH.downgrade_pct, TH.escalate_pct) == (0.40, 0.25, 0.15)
