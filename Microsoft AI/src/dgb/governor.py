"""governor.py — LiveGovernor: the deterministic cost-governance control plane.

Implements contract.Governor. Every method here is plain Python arithmetic and
policy lookups; no LLM ever decides a number (invariant #1). The orchestrator
talks to this object ONLY through the protocol methods (invariant #4).

Responsibilities:
  * hold the treasury and debit it for salaries (per round) and compute (per action)
  * admission control: authorize() may downgrade the model or deny an action
    BEFORE any spend
  * run the deterministic policy engine each tick: pause / downgrade / escalate
  * apply the CEO's escalation choice deterministically (capital / fire / scope)

Every state change emits a GovernorEvent through the EventEmitter.
"""

from __future__ import annotations

from .contract import (
    Authorization,
    Decision,
    Directive,
    DirectiveKind,
    Escalation,
    EscalationOption,
    EventType,
    Role,
    TickResult,
    Usage,
)
from .cost_model import DEFAULT_PAYROLL, DEMO_COST_MODEL, CostModel
from .events import EventEmitter
from .policy import PolicyState, Thresholds, evaluate, is_pausable

# Default global daily cap (credits of real spend) protecting a public deploy.
DEFAULT_GLOBAL_DAILY_CAP = 5_000.0


class LiveGovernor:
    """The single source of truth for money. Implements contract.Governor."""

    def __init__(
        self,
        *,
        emitter: EventEmitter,
        cost_model: CostModel = DEMO_COST_MODEL,
        treasury: float | None = None,
        thresholds: Thresholds | None = None,
        global_daily_cap: float = DEFAULT_GLOBAL_DAILY_CAP,
        payroll: list[Role] | None = None,
    ) -> None:
        self.cost_model = cost_model
        self.emitter = emitter
        self.thresholds = thresholds or Thresholds()
        self.starting = float(treasury if treasury is not None else cost_model.starting_treasury)
        self._balance = self.starting
        self.payroll: list[Role] = list(payroll if payroll is not None else DEFAULT_PAYROLL)
        self.policy = PolicyState()
        self._global_cap_remaining = float(global_daily_cap)
        self._escalations: dict[str, Escalation] = {}
        self._esc_counter = 0
        self._round = 0
        # Orchestrator reads this to know if scope was cut (a feature dropped).
        self.scope_cuts = 0

    # ----------------------------------------------------------------- state
    def balance(self) -> float:
        return self._balance

    def global_cap_remaining(self) -> float:
        return self._global_cap_remaining

    def runway_pct(self) -> float:
        if self.starting <= 0:
            return 0.0
        return max(0.0, self._balance) / self.starting

    @property
    def downgraded(self) -> bool:
        return self.policy.downgraded

    def is_paused(self, role: Role) -> bool:
        return role in self.policy.paused

    def on_payroll(self, role: Role) -> bool:
        return role in self.payroll

    def effective_model(self, requested: str) -> str:
        """The model an agent will actually run on, given global posture."""
        if self.policy.downgraded and self.cost_model.is_frontier(requested):
            return self.cost_model.cheap.name
        return requested

    # ------------------------------------------------------------- emit RUN
    def emit_run_started(self, brief: str) -> None:
        self.emitter.emit(
            EventType.RUN_STARTED,
            brief=brief,
            treasury=self.starting,
            starting_treasury=self.starting,
            balance=self._balance,
            runway_pct=self.runway_pct(),
            agents=[
                {
                    "role": r.value,
                    "label": r.label,
                    "salary": self.cost_model.salary(r),
                    "model": self.cost_model.frontier.name,
                }
                for r in self.payroll
            ],
            cost_model={
                "frontier": self.cost_model.frontier.name,
                "cheap": self.cost_model.cheap.name,
            },
        )

    # -------------------------------------------------------- admission ctrl
    def authorize(
        self,
        role: Role,
        *,
        model: str,
        est_tokens_in: int,
        est_tokens_out: int,
        critical: bool,
    ) -> Authorization:
        """Pre-flight: downgrade or deny before spending. Deterministic."""
        # A paused, non-critical agent may not act (its compute is cut).
        if self.is_paused(role) and not critical:
            auth = Authorization(
                decision=Decision.DENY,
                model=model,
                est_cost=0.0,
                reason=f"{role.label} is paused under budget policy.",
            )
            self._emit_auth(role, auth)
            return auth

        eff_model = self.effective_model(model)
        est_cost = self.cost_model.token_cost(eff_model, est_tokens_in, est_tokens_out)

        if est_cost > self._balance:
            auth = Authorization(
                decision=Decision.DENY,
                model=eff_model,
                est_cost=est_cost,
                reason=(
                    f"Estimated {est_cost:.1f} exceeds treasury {self._balance:.1f}; "
                    f"cannot afford this action."
                ),
            )
            self._emit_auth(role, auth)
            return auth

        if eff_model != model:
            auth = Authorization(
                decision=Decision.DOWNGRADE,
                model=eff_model,
                est_cost=est_cost,
                reason=f"Budget posture: {role.label} downgraded to {eff_model}.",
            )
            self._emit_auth(role, auth)
            return auth

        return Authorization(
            decision=Decision.ALLOW,
            model=eff_model,
            est_cost=est_cost,
            reason="ok",
        )

    def _emit_auth(self, role: Role, auth: Authorization) -> None:
        # Only the interesting decisions hit the feed; ALLOW is the silent path.
        self.emitter.emit(
            EventType.AUTHORIZED,
            round=self._round,
            role=role.value,
            decision=auth.decision.value,
            model=auth.model,
            est_cost=round(auth.est_cost, 2),
            reason=auth.reason,
            balance=self._balance,
            runway_pct=self.runway_pct(),
        )

    # ------------------------------------------------------------- debit
    def record(self, usage: Usage) -> None:
        """Charge actual compute after an action completes."""
        cost = self.cost_model.token_cost(usage.model, usage.tokens_in, usage.tokens_out)
        self._balance -= cost
        # Real spend (azure) counts against the daily self-protection cap; the
        # api decides whether the backend is live. We decrement optimistically;
        # the mock path simply never exhausts it because the api gates first.
        self._global_cap_remaining -= cost
        self.emitter.emit(
            EventType.COMPUTE_CHARGED,
            round=self._round,
            role=usage.role.value,
            model=usage.model,
            tokens_in=usage.tokens_in,
            tokens_out=usage.tokens_out,
            cost=round(cost, 2),
            balance=self._balance,
            runway_pct=self.runway_pct(),
        )

    # ------------------------------------------------------------- round tick
    def tick(self, round_no: int) -> TickResult:
        """Charge salaries, recompute runway, run policy, maybe escalate."""
        self._round = round_no
        self.emitter.emit(
            EventType.ROUND_STARTED,
            round=round_no,
            balance=self._balance,
            runway_pct=self.runway_pct(),
        )

        # 1) Salaries — everyone on payroll, even paused/idle agents.
        per_agent = [
            {"role": r.value, "amount": self.cost_model.salary(r)} for r in self.payroll
        ]
        total = self.cost_model.salary_total(self.payroll)
        self._balance -= total
        self.emitter.emit(
            EventType.SALARY_CHARGED,
            round=round_no,
            total=round(total, 2),
            per_agent=per_agent,
            balance=self._balance,
            runway_pct=self.runway_pct(),
        )

        # 2) Bankruptcy check at the round boundary.
        if self._balance <= 0:
            return TickResult(
                round=round_no,
                balance=self._balance,
                runway_pct=self.runway_pct(),
                bankrupt=True,
            )

        # 3) Deterministic policy: pause / downgrade / escalate.
        directives = evaluate(self.runway_pct(), self.policy, thresholds=self.thresholds)
        escalation: Escalation | None = None
        for d in directives:
            applied = self._apply_directive(d)
            if applied is not None:
                escalation = applied

        return TickResult(
            round=round_no,
            balance=self._balance,
            runway_pct=self.runway_pct(),
            bankrupt=False,
            directives=directives,
            escalation=escalation,
        )

    def _apply_directive(self, d: Directive) -> Escalation | None:
        """Mutate posture for a directive and emit the matching events."""
        if d.kind == DirectiveKind.PAUSE:
            role = Role(d.target)
            self.policy.paused.add(role)
        elif d.kind == DirectiveKind.RESUME:
            role = Role(d.target)
            self.policy.paused.discard(role)
        elif d.kind == DirectiveKind.DOWNGRADE:
            self.policy.downgraded = True
        elif d.kind == DirectiveKind.ESCALATE:
            self.policy.escalated = True

        self.emitter.emit(
            EventType.POLICY_DIRECTIVE,
            round=self._round,
            kind=d.kind.value,
            target=d.target,
            reason=d.reason,
            balance=self._balance,
            runway_pct=self.runway_pct(),
        )

        if d.kind == DirectiveKind.ESCALATE:
            return self._open_escalation(d.reason)
        return None

    # ------------------------------------------------------------- escalation
    def _open_escalation(self, reason: str) -> Escalation:
        self._esc_counter += 1
        esc_id = f"esc-{self._esc_counter}"
        options: list[EscalationOption] = [
            EscalationOption(
                id="inject",
                label=f"Inject {int(self.starting * 0.5)} credits (emergency funding)",
                effect="inject_capital",
                arg=round(self.starting * 0.5, 2),
            ),
        ]
        # Offer a layoff only if more than one non-critical agent remains (never
        # fire the last builder). Prefer cutting an already-paused, idle agent —
        # that stops a salary without losing any active throughput.
        pausables = [r for r in self.payroll if is_pausable(r)]
        if len(pausables) > 1:
            paused_pausables = [r for r in pausables if r in self.policy.paused]
            fireable = (paused_pausables or pausables)[-1]
            options.append(
                EscalationOption(
                    id="fire",
                    label=f"Lay off {fireable.label} (stop their salary)",
                    effect="fire_agent",
                    arg=fireable.value,
                )
            )
        options.append(
            EscalationOption(
                id="cut_scope",
                label="Cut a feature — ship a smaller MVP (less work to pass)",
                effect="cut_scope",
                arg=1,
            )
        )

        esc = Escalation(
            id=esc_id,
            round=self._round,
            reason=reason,
            runway_pct=self.runway_pct(),
            balance=self._balance,
            options=options,
        )
        self._escalations[esc_id] = esc
        self.emitter.emit(
            EventType.ESCALATION,
            id=esc_id,
            round=self._round,
            reason=reason,
            balance=self._balance,
            runway_pct=self.runway_pct(),
            options=[
                {"id": o.id, "label": o.label, "effect": o.effect, "arg": o.arg}
                for o in esc.options
            ],
        )
        return esc

    def resolve_escalation(self, escalation_id: str, option_id: str) -> None:
        """Apply the CEO's chosen option deterministically, then emit DECISION.

        Governor-side effects only (treasury, payroll, scope flag). Any
        orchestrator-side consequence (reassigning a fired agent's task, dropping
        a feature from the build) is the orchestrator's job — it inspects the
        same chosen option it handed us."""
        esc = self._escalations.get(escalation_id)
        if esc is None or esc.resolved:
            return
        option = next((o for o in esc.options if o.id == option_id), None)
        if option is None:
            return

        if option.effect == "inject_capital":
            self._balance += float(option.arg)
            # Recovered: allow the policy to re-escalate on a future dip.
            self.policy.escalated = False
        elif option.effect == "fire_agent":
            role = Role(str(option.arg))
            if role in self.payroll:
                self.payroll.remove(role)
            # A fired agent is no longer paused (it's gone, not idle).
            self.policy.paused.discard(role)
        elif option.effect == "cut_scope":
            self.scope_cuts += 1

        esc.resolved = True
        esc.chosen_option_id = option_id
        self.emitter.emit(
            EventType.DECISION,
            escalation_id=escalation_id,
            option_id=option_id,
            label=option.label,
            effect=option.effect,
            arg=option.arg,
            balance=self._balance,
            runway_pct=self.runway_pct(),
        )

    # ---------------------------------------------------------- introspection
    def open_escalation(self) -> Escalation | None:
        for esc in self._escalations.values():
            if not esc.resolved:
                return esc
        return None


__all__ = ["LiveGovernor", "DEFAULT_GLOBAL_DAILY_CAP"]
