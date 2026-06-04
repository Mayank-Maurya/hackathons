"""Deterministic tests for the Governor — the budget control plane."""

from __future__ import annotations

import pytest

from dgb.contract import Decision, Governor, Role, Usage
from dgb.cost_model import DEMO_COST_MODEL
from dgb.governor import LiveGovernor
from dgb.policy import Thresholds


def test_satisfies_frozen_protocol(governor):
    # runtime_checkable verifies the protocol method surface is present.
    assert isinstance(governor, Governor)


def test_starts_at_full_treasury(governor):
    assert governor.balance() == 1000.0
    assert governor.runway_pct() == 1.0


def test_tick_charges_every_salary(governor):
    salaries = DEMO_COST_MODEL.salary_total(governor.payroll)
    governor.tick(1)
    assert governor.balance() == pytest.approx(1000.0 - salaries)


def test_record_debits_token_cost(governor):
    ti, to = DEMO_COST_MODEL.estimate("build")
    expected = DEMO_COST_MODEL.token_cost(DEMO_COST_MODEL.frontier.name, ti, to)
    governor.record(Usage(Role.SDE_1, DEMO_COST_MODEL.frontier.name, ti, to))
    assert governor.balance() == pytest.approx(1000.0 - expected)


def test_authorize_allows_when_affordable(governor):
    auth = governor.authorize(
        Role.SDE_1, model="gpt-4o", est_tokens_in=1500, est_tokens_out=2500, critical=False
    )
    assert auth.decision == Decision.ALLOW
    assert auth.model == "gpt-4o"
    assert auth.est_cost > 0


def test_authorize_denies_when_unaffordable(emitter):
    gov = LiveGovernor(emitter=emitter, treasury=1.0)  # basically broke
    auth = gov.authorize(
        Role.SDE_1, model="gpt-4o", est_tokens_in=1500, est_tokens_out=2500, critical=True
    )
    assert auth.decision == Decision.DENY


def test_authorize_downgrades_under_posture(governor):
    governor.policy.downgraded = True
    auth = governor.authorize(
        Role.SDE_1, model="gpt-4o", est_tokens_in=1500, est_tokens_out=2500, critical=False
    )
    assert auth.decision == Decision.DOWNGRADE
    assert auth.model == DEMO_COST_MODEL.cheap.name
    # The downgraded estimate must be far cheaper than frontier.
    assert auth.est_cost < 5.0


def test_authorize_denies_paused_noncritical_agent(governor):
    governor.policy.paused.add(Role.SDE_2)
    auth = governor.authorize(
        Role.SDE_2, model="gpt-4o", est_tokens_in=1500, est_tokens_out=2500, critical=False
    )
    assert auth.decision == Decision.DENY


def test_tick_reports_bankruptcy_at_zero(emitter):
    gov = LiveGovernor(emitter=emitter, treasury=50.0)  # less than one round of salary
    result = gov.tick(1)
    assert result.bankrupt is True
    assert gov.balance() <= 0


def test_policy_escalates_on_tight_treasury(emitter):
    # 12% of starting -> below the 15% escalate line on the very first tick.
    gov = LiveGovernor(emitter=emitter, treasury=1000.0)
    gov._balance = 120.0  # set up the pressure directly (deterministic)
    result = gov.tick(1)
    assert result.escalation is not None
    assert {o.effect for o in result.escalation.options} >= {"inject_capital", "cut_scope"}


def test_resolve_inject_capital_adds_treasury(emitter):
    gov = LiveGovernor(emitter=emitter, treasury=1000.0)
    gov._balance = 120.0
    result = gov.tick(1)
    esc = result.escalation
    before = gov.balance()
    inject = next(o for o in esc.options if o.effect == "inject_capital")
    gov.resolve_escalation(esc.id, inject.id)
    assert gov.balance() == pytest.approx(before + float(inject.arg))


def test_resolve_fire_agent_removes_from_payroll(emitter):
    gov = LiveGovernor(emitter=emitter, treasury=1000.0)
    gov._balance = 120.0
    result = gov.tick(1)
    esc = result.escalation
    fire = next((o for o in esc.options if o.effect == "fire_agent"), None)
    assert fire is not None, "a layoff option should be offered with a full team"
    fired_role = Role(str(fire.arg))
    assert gov.on_payroll(fired_role)
    gov.resolve_escalation(esc.id, fire.id)
    assert not gov.on_payroll(fired_role)


def test_resolve_cut_scope_increments_counter(emitter):
    gov = LiveGovernor(emitter=emitter, treasury=1000.0)
    gov._balance = 120.0
    result = gov.tick(1)
    esc = result.escalation
    cut = next(o for o in esc.options if o.effect == "cut_scope")
    assert gov.scope_cuts == 0
    gov.resolve_escalation(esc.id, cut.id)
    assert gov.scope_cuts == 1


def test_firing_an_agent_lowers_future_salary(emitter):
    gov = LiveGovernor(emitter=emitter, treasury=1000.0)
    gov._balance = 120.0
    esc = gov.tick(1).escalation
    fire = next(o for o in esc.options if o.effect == "fire_agent")
    salary_before = DEMO_COST_MODEL.salary_total(gov.payroll)
    gov.resolve_escalation(esc.id, fire.id)
    salary_after = DEMO_COST_MODEL.salary_total(gov.payroll)
    assert salary_after < salary_before


def test_downgrade_directive_changes_effective_model(emitter):
    gov = LiveGovernor(emitter=emitter, treasury=1000.0)
    assert gov.effective_model("gpt-4o") == "gpt-4o"
    gov._balance = 200.0  # ~20% -> below downgrade line
    gov.tick(1)
    assert gov.downgraded is True
    assert gov.effective_model("gpt-4o") == DEMO_COST_MODEL.cheap.name


def test_resolve_unknown_escalation_is_noop(governor):
    # Must not raise; just ignore unknown ids (defensive against bad input).
    governor.resolve_escalation("nope", "inject")


def test_global_cap_is_readable(governor):
    assert governor.global_cap_remaining() > 0


def test_custom_thresholds_are_respected(emitter):
    gov = LiveGovernor(
        emitter=emitter, treasury=1000.0, thresholds=Thresholds(escalate_pct=0.30)
    )
    gov._balance = 250.0  # 25% -> below the custom 30% escalate line
    assert gov.tick(1).escalation is not None
