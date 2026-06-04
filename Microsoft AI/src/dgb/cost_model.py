"""cost_model.py — the deterministic price list for agent labor.

This is plain data + arithmetic. No LLM ever computes a cost (invariant #1).
The Governor reads these numbers to charge salaries and token compute.

Credits are an abstract treasury unit. Token prices are credits-per-1K-tokens
and are scaled so the demo arc (frontier burn -> downgrade -> survive) is legible
on a dashboard, while keeping the ~25x frontier/cheap ratio of real models
(gpt-4o vs gpt-4o-mini).
"""

from __future__ import annotations

from dataclasses import dataclass, field

from .contract import Role


@dataclass(frozen=True)
class ModelPrice:
    name: str
    in_per_1k: float    # credits per 1K input tokens
    out_per_1k: float   # credits per 1K output tokens


@dataclass(frozen=True)
class CostModel:
    """All the knobs the Governor needs to charge for labor."""

    starting_treasury: float
    salaries: dict[Role, float]          # per-round salary, charged even when idle
    frontier: ModelPrice                  # the expensive, capable model
    cheap: ModelPrice                     # the downgrade target
    # Deterministic token estimates per action kind: kind -> (tokens_in, tokens_out).
    # Used both by authorize() pre-flight estimates and by the mock to simulate
    # token usage with zero real spend.
    est_tokens: dict[str, tuple[int, int]] = field(
        default_factory=lambda: {
            "plan": (800, 1200),
            "build": (1500, 2500),
            "review": (1200, 600),
            "rework": (1500, 2000),
            "test": (200, 100),
        }
    )

    # --- lookups -----------------------------------------------------------
    def price(self, model_name: str) -> ModelPrice:
        if model_name == self.cheap.name:
            return self.cheap
        return self.frontier

    def is_frontier(self, model_name: str) -> bool:
        return model_name == self.frontier.name

    def token_cost(self, model_name: str, tokens_in: int, tokens_out: int) -> float:
        p = self.price(model_name)
        return (tokens_in / 1000.0) * p.in_per_1k + (tokens_out / 1000.0) * p.out_per_1k

    def estimate(self, kind: str) -> tuple[int, int]:
        return self.est_tokens.get(kind, (1000, 1000))

    def salary(self, role: Role) -> float:
        return self.salaries.get(role, 0.0)

    def salary_total(self, payroll: "set[Role] | list[Role]") -> float:
        return sum(self.salaries.get(r, 0.0) for r in payroll)


# Which agents draw a salary at run start. CFO is overhead; SDE_2 is the
# parallelism the policy engine can pause under pressure.
DEFAULT_PAYROLL: list[Role] = [
    Role.COFOUNDER,
    Role.TECH_LEAD,
    Role.SDE_1,
    Role.SDE_2,
    Role.CFO,
]


# The tuned demo economy. Numbers chosen so that, on a tight treasury, a healthy
# run ships and a stalling run (many rework rounds) goes bankrupt — and the
# seeded scenario "barely ships at ~8% runway."
DEMO_COST_MODEL = CostModel(
    starting_treasury=1000.0,
    salaries={
        Role.COFOUNDER: 20.0,
        Role.TECH_LEAD: 18.0,
        Role.SDE_1: 12.0,
        Role.SDE_2: 12.0,
        Role.CFO: 8.0,
    },
    # ~25x ratio. A typical frontier action (~1.5K in / 2.5K out) ≈ 45 credits;
    # the same on cheap ≈ 1.8 credits.
    frontier=ModelPrice(name="gpt-4o", in_per_1k=5.0, out_per_1k=15.0),
    cheap=ModelPrice(name="gpt-4o-mini", in_per_1k=0.15, out_per_1k=0.60),
)


__all__ = ["ModelPrice", "CostModel", "DEMO_COST_MODEL", "DEFAULT_PAYROLL"]
