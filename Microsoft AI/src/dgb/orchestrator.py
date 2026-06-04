"""orchestrator.py — the round-based swarm loop.

Drives the five role agents through sprints until the product ships or the
treasury runs dry. Talks to the Governor ONLY through the protocol methods
(invariant #4): authorize / record / tick / resolve_escalation / balance.

Narrative events (ACTION / REVIEW / RUN_FINISHED) are emitted by the
orchestrator onto the shared event bus; governance events come from the
Governor. Together they form the single stream the dashboard renders.

Per round:
  1. Governor.tick() charges every salary and runs the policy engine. A round
     can pause an agent, downgrade the swarm, or escalate to the CEO.
  2. The Co-founder plans; the SDEs build (skipping paused/fired ones); the
     Tech Lead reviews and either rejects (rework next round) or passes.
  3. Each unit of building is one SDE-round of progress, so cutting parallelism
     (pausing/firing an SDE) slows delivery but lowers burn — a real tradeoff.
  4. When accumulated work meets the (scope-adjusted) target, the Validator runs
     and the product ships. If the treasury hits zero first, it's bankrupt.

This loop is backend-agnostic: with the mock it simulates token usage
deterministically; with real agents (Phase 2) `act_fn`/`validate_fn` are swapped
in. The default here is the mock.
"""

from __future__ import annotations

import argparse
import time
from dataclasses import dataclass
from typing import Callable, Optional

from .contract import Escalation, EventType, Outcome, Role, Usage
from .cost_model import DEMO_COST_MODEL, CostModel
from .events import EventEmitter, stdout_sink
from .governor import LiveGovernor

# A CEO decision provider: given an open escalation, return the chosen option id
# (or None to decline / no rescue). The CLI maps --ceo-choice to this; the API
# blocks on the human's WS answer.
DecisionProvider = Callable[[Escalation], Optional[str]]

# An action executor: actually do an agent's work on the authorized model and
# return (tokens_in, tokens_out, detail). The mock simulates and reports the
# tokens it "spent"; the azure runtime runs a real agent (whose middleware has
# already recorded the spend) and returns (0, 0, detail).
ActionResult = tuple[int, int, str]
ActionFn = Callable[["Orchestrator", Role, str, str], ActionResult]

# A validator: return True if the shipped artifact passes acceptance tests.
ValidateFn = Callable[["Orchestrator"], bool]

SDES: tuple[Role, ...] = (Role.SDE_1, Role.SDE_2)

# Work units dropped per feature the CEO cuts from scope. One layoff/injection
# is a blunt lever; cutting scope is the surgical one — it removes real work.
SCOPE_CUT_UNITS = 3


def _mock_action(orc: "Orchestrator", role: Role, kind: str, model: str) -> ActionResult:
    """Deterministic mock: token usage straight from the cost model's estimate."""
    ti, to = orc.cost_model.estimate(kind)
    details = {
        "plan": "break the brief into tasks and assign them",
        "build": f"implement endpoints for {orc.brief_slug}",
        "review": "review the diff against the brief",
        "rework": "address review feedback",
        "test": "run the acceptance suite",
    }
    return ti, to, details.get(kind, kind)


def _mock_validate(orc: "Orchestrator") -> bool:
    """Mock validator: once enough work is accumulated, the suite passes."""
    return True


@dataclass
class RunReport:
    outcome: Outcome
    rounds: int
    balance: float
    runway_pct: float


class Orchestrator:
    def __init__(
        self,
        *,
        brief: str,
        rounds_to_pass: int = 3,
        treasury: float | None = None,
        max_rounds: int = 40,
        cost_model: CostModel = DEMO_COST_MODEL,
        emitter: EventEmitter | None = None,
        governor: LiveGovernor | None = None,
        decide: DecisionProvider | None = None,
        act_fn: ActionFn = _mock_action,
        validate_fn: ValidateFn = _mock_validate,
        step_delay: float = 0.0,
        backend: str = "mock",
    ) -> None:
        self.brief = brief
        self.brief_slug = brief.strip().lower().replace(" ", "_")[:40] or "product"
        self.rounds_to_pass = max(1, rounds_to_pass)
        self.max_rounds = max_rounds
        self.cost_model = cost_model
        self.emitter = emitter or EventEmitter([stdout_sink])
        self.governor = governor or LiveGovernor(
            emitter=self.emitter, cost_model=cost_model, treasury=treasury
        )
        self.decide: DecisionProvider = decide or (lambda esc: None)
        self.act_fn = act_fn
        self.validate_fn = validate_fn
        # Wall-clock pacing for the live dashboard so the runway visibly drains.
        # The CLI leaves this at 0 (instant); the API sets ~0.4s. This is a
        # display delay only — it never touches the event-based economy.
        self.step_delay = step_delay
        self.frontier = cost_model.frontier.name
        self.backend = backend
        # On the azure backend the cost middleware records real token spend, so
        # the loop must NOT also record. The mock records its simulated usage.
        self.middleware_records = False
        self.workspace = None
        # Accumulated build progress (SDE-rounds of work completed).
        self.completed = 0
        # The orchestrator owns the round counter (the Governor is told via tick).
        self.current_round = 0

        if backend == "azure":
            self._wire_azure_backend()

    # ---------------------------------------------------------------- helpers
    @property
    def effective_target(self) -> int:
        """Work units required, reduced by any scope the CEO chose to cut."""
        return max(1, self.rounds_to_pass - self.governor.scope_cuts * SCOPE_CUT_UNITS)

    def _emit_action(self, role: Role, kind: str, detail: str) -> None:
        self.emitter.emit(
            EventType.ACTION,
            round=self.current_round,
            role=role.value,
            kind=kind,
            detail=detail,
            balance=self.governor.balance(),
            runway_pct=self.governor.runway_pct(),
        )

    def _act(self, role: Role, kind: str, *, critical: bool) -> bool:
        """Admission control (pre-flight, before any spend) -> execute -> record."""
        gov = self.governor
        # Authorize on an ESTIMATE before the work happens. On azure this gates
        # real money; on mock it gates the simulated spend. Either way the
        # decision (allow/downgrade/deny) is made before act_fn runs.
        est_in, est_out = self.cost_model.estimate(kind)
        auth = gov.authorize(
            role, model=self.frontier,
            est_tokens_in=est_in, est_tokens_out=est_out, critical=critical,
        )
        if auth.decision.value == "deny":
            # Paused non-critical agent, or genuinely unaffordable.
            if gov.is_paused(role):
                self._emit_action(role, "idle", "paused to conserve runway")
            return False
        # Do the work on the authorized (possibly downgraded) model.
        ti, to, detail = self.act_fn(self, role, kind, auth.model)
        self._emit_action(role, kind, detail)
        if not self.middleware_records:
            gov.record(Usage(role=role, model=auth.model, tokens_in=ti, tokens_out=to))
        self._pace()
        return True

    def _pace(self) -> None:
        if self.step_delay > 0:
            time.sleep(self.step_delay)

    def _wire_azure_backend(self) -> None:
        """Swap in real agents + sandboxed tools. The ship gate becomes the
        brief's acceptance suite; the cost middleware records real token spend."""
        from .agents import build_azure_runtime

        workspace, act_fn, validate_fn = build_azure_runtime(
            governor=self.governor, slug=self.brief_slug, cost_model=self.cost_model
        )
        self.workspace = workspace
        self.act_fn = act_fn
        self.validate_fn = validate_fn
        self.middleware_records = True
        # Real progress is measured by the test suite, not abstract work units:
        # each round the SDEs build, then the Validator runs. One passing sprint
        # ships, however many rounds of rework that takes.
        self.rounds_to_pass = 1

    def _handle_escalation(self, esc: Escalation) -> None:
        """Ask the CEO, apply their choice on both sides of the seam."""
        option_id = self.decide(esc)
        if option_id is None:
            # No rescue: the company keeps burning toward bankruptcy.
            return
        chosen = next((o for o in esc.options if o.id == option_id), None)
        # Governor-side effect (treasury / payroll / scope flag) + DECISION event.
        self.governor.resolve_escalation(esc.id, option_id)
        # Orchestrator-side consequence of a layoff: stop assigning that agent.
        if chosen is not None and chosen.effect == "fire_agent":
            self._emit_action(
                Role.COFOUNDER, "handoff",
                f"reassigning {Role(str(chosen.arg)).label}'s open tasks after layoff",
            )

    # -------------------------------------------------------------------- run
    def run(self) -> RunReport:
        gov = self.governor
        gov.emit_run_started(self.brief)
        outcome: Outcome | None = None
        round_no = 0

        for round_no in range(1, self.max_rounds + 1):
            self.current_round = round_no
            tick = gov.tick(round_no)
            self._pace()
            if tick.bankrupt:
                outcome = Outcome.BANKRUPT
                break
            if tick.escalation is not None:
                self._handle_escalation(tick.escalation)

            # --- Co-founder plans the sprint (critical) ---
            if not self._act(Role.COFOUNDER, "plan", critical=True):
                outcome = Outcome.BANKRUPT
                break

            # --- SDEs build (parallelism = throughput) ---
            built_this_round = 0
            for sde in SDES:
                if not gov.on_payroll(sde):
                    continue
                if self._act(sde, "build", critical=False):
                    built_this_round += 1
            self.completed += built_this_round

            # --- Tech Lead reviews (critical) ---
            if not self._act(Role.TECH_LEAD, "review", critical=True):
                outcome = Outcome.BANKRUPT
                break

            # --- Verdict: pass -> validate -> ship; else reject -> rework ---
            if self.completed >= self.effective_target:
                self.emitter.emit(
                    EventType.REVIEW, round=round_no, verdict="pass",
                    reason="Meets the brief; sending to the Validator.",
                )
                self._emit_action(Role.TECH_LEAD, "test", "run acceptance suite")
                if self.validate_fn(self):
                    outcome = Outcome.SHIPPED
                    break
                # Real validator rejected: more work needed.
                self.completed = max(0, self.effective_target - 1)
                self.emitter.emit(
                    EventType.REVIEW, round=round_no, verdict="reject",
                    reason="Acceptance tests failed; back to rework.",
                )
            else:
                self.emitter.emit(
                    EventType.REVIEW, round=round_no, verdict="reject",
                    reason=(
                        f"{self.completed}/{self.effective_target} units done; "
                        f"needs another sprint."
                    ),
                )

            # --- Mid-round bankruptcy guard (compute may have drained it) ---
            if gov.balance() <= 0:
                outcome = Outcome.BANKRUPT
                break
        else:
            outcome = Outcome.MAX_ROUNDS

        if outcome is None:
            outcome = Outcome.MAX_ROUNDS

        self.emitter.emit(
            EventType.RUN_FINISHED,
            outcome=outcome.value,
            round=round_no,
            balance=round(gov.balance(), 2),
            runway_pct=gov.runway_pct(),
            artifact_path=str(self.workspace / "app.py") if self.workspace else None,
        )
        return RunReport(
            outcome=outcome,
            rounds=round_no,
            balance=gov.balance(),
            runway_pct=gov.runway_pct(),
        )


# --------------------------------------------------------------------------- #
# CLI smoke test — the Phase 1 checkpoint.                                      #
# --------------------------------------------------------------------------- #
def _cli_decider(choice: str) -> DecisionProvider:
    """Map a --ceo-choice flag to a decision provider for the headless run."""
    choice = choice.strip().lower()
    if choice in ("none", "decline", ""):
        return lambda esc: None

    def decide(esc: Escalation) -> Optional[str]:
        # Match by option id, then by effect keyword, else first option.
        for o in esc.options:
            if o.id == choice or choice in o.effect:
                return o.id
        return esc.options[0].id if esc.options else None

    return decide


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m dgb.orchestrator",
        description="Headless single-run smoke test for Don't Go Bankrupt.",
    )
    parser.add_argument("--brief", default="URL shortener", help="one-line product brief")
    parser.add_argument("--rounds-to-pass", type=int, default=3,
                        help="work units required to ship (the difficulty knob)")
    parser.add_argument("--treasury", type=float, default=None,
                        help="starting runway credits (default: cost model)")
    parser.add_argument("--max-rounds", type=int, default=40)
    parser.add_argument("--ceo-choice", default="none",
                        choices=["none", "inject", "fire", "cut_scope"],
                        help="how the CEO answers an escalation (headless)")
    args = parser.parse_args(argv)

    import os

    backend = os.environ.get("DGB_MODEL_BACKEND", "mock").lower()
    emitter = EventEmitter([stdout_sink])
    orc = Orchestrator(
        brief=args.brief,
        rounds_to_pass=args.rounds_to_pass,
        treasury=args.treasury,
        max_rounds=args.max_rounds,
        emitter=emitter,
        decide=_cli_decider(args.ceo_choice),
        backend=backend,
    )
    from .models import AzureConfigError

    try:
        report = orc.run()
    except AzureConfigError as exc:
        print(f"\n[azure] {exc}")
        return 2
    print(
        f"\n=== {report.outcome.value.upper()} === "
        f"rounds={report.rounds} balance={report.balance:.1f} "
        f"runway={report.runway_pct:.1%}"
    )
    # Exit non-zero on bankruptcy so CI/checkpoints can assert outcomes.
    return 0 if report.outcome == Outcome.SHIPPED else 1


if __name__ == "__main__":
    raise SystemExit(main())
