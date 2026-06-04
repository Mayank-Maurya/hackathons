"""agents.py — the five role agents and the azure runtime.

On the azure backend the swarm is real `agent_framework.Agent`s talking to Azure
OpenAI. The two SDEs hold the sandboxed `write_file` / `run_tests` tools and
actually produce code; the Co-founder plans and the Tech Lead reviews.

`build_azure_runtime()` returns the `act_fn` / `validate_fn` the orchestrator
plugs in, so the round loop is identical to the mock — only the work underneath
is real. The ship decision is NOT the model's opinion: `validate_fn` runs the
brief's acceptance suite in the sandbox (invariant #5).

agent-framework is imported lazily inside the builders, so importing this module
never pulls the azure stack onto the mock path (invariant #3).
"""

from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Any, Callable

from .contract import Role
from .cost_model import DEMO_COST_MODEL, CostModel

SDE_ROLES = (Role.SDE_1, Role.SDE_2)

ROLE_INSTRUCTIONS: dict[Role, str] = {
    Role.COFOUNDER: (
        "You are the co-founder and orchestrator of a tiny startup. Given a "
        "one-line product brief, break it into concrete engineering tasks and "
        "assign them to the two SDEs. Be decisive and brief — every token you "
        "spend drains the company's runway."
    ),
    Role.TECH_LEAD: (
        "You are the tech lead. Review whether the current code in app.py "
        "satisfies the brief's acceptance criteria. Respond with a short verdict "
        "(PASS or list the concrete problems). Do not rewrite the code yourself."
    ),
    Role.SDE_1: (
        "You are a senior engineer. Implement the brief by writing a single "
        "FastAPI app to app.py using the write_file tool, then call run_tests. "
        "If tests fail, read the output, fix app.py, and run_tests again until "
        "they pass. Keep the code minimal and correct. Be terse — tokens cost money."
    ),
    Role.SDE_2: (
        "You are an engineer pairing with SDE-1. Help implement and harden the "
        "app in app.py using write_file, and verify with run_tests. Prefer small, "
        "correct changes. Be terse — tokens cost money."
    ),
}


class AzureRuntime:
    """Holds the workspace + per-(role,model) agent cache for one azure run."""

    def __init__(self, *, governor: Any, slug: str, cost_model: CostModel = DEMO_COST_MODEL) -> None:
        # Lazy imports — only happen when the azure backend is actually used.
        import agent_framework as af  # noqa: F401  (validate availability early)

        from .tools import brief_doc, brief_test_file, build_tools, make_workspace

        self._af = af
        self.governor = governor
        self.slug = slug
        self.cost_model = cost_model
        self.frontier = cost_model.frontier.name
        self.cheap = cost_model.cheap.name

        self.workspace: Path = make_workspace()
        self.test_file: Path = brief_test_file(slug)
        doc = brief_doc(slug)
        self.brief_text = doc.read_text(encoding="utf-8") if doc.exists() else slug
        self._write_file, self._run_tests = build_tools(self.workspace, self.test_file)
        self._agents: dict[tuple[Role, str], Any] = {}

    # -------------------------------------------------------------- agents
    def _agent(self, role: Role, model: str) -> Any:
        key = (role, model)
        if key not in self._agents:
            from .models import create_chat_client

            client = create_chat_client(model=model, role=role, governor=self.governor)
            tools = [self._write_file, self._run_tests] if role in SDE_ROLES else None
            self._agents[key] = self._af.Agent(
                client,
                instructions=ROLE_INSTRUCTIONS[role],
                name=role.label,
                tools=tools,
            )
        return self._agents[key]

    def _prompt(self, role: Role, kind: str) -> str:
        b = self.brief_text
        if role == Role.COFOUNDER:
            return f"Product brief:\n{b}\n\nPlan the sprint and assign tasks to the SDEs."
        if role == Role.TECH_LEAD:
            return f"Product brief:\n{b}\n\nReview app.py against the criteria and give your verdict."
        # SDE build / rework
        return (
            f"Product brief:\n{b}\n\nImplement (or fix) app.py to satisfy the "
            f"acceptance criteria. Use write_file, then run_tests. Iterate until "
            f"run_tests reports PASS."
        )

    # ---------------------------------------------------- orchestrator hooks
    def act_fn(self, orc: Any, role: Role, kind: str, model: str) -> tuple[int, int, str]:
        """Run the role's agent on the model the Governor authorized (already
        downgraded if posture demands). The cost middleware records the real
        token spend, so we return (0, 0, detail) and let the orchestrator skip
        its own record() call (middleware_records=True)."""
        agent = self._agent(role, model)
        response = asyncio.run(agent.run(self._prompt(role, kind)))
        text = (getattr(response, "text", "") or "").strip().replace("\n", " ")
        detail = (text[:140] + "…") if len(text) > 140 else (text or kind)
        return 0, 0, detail

    def validate_fn(self, orc: Any) -> bool:
        """The real ship gate: run the acceptance suite in the sandbox."""
        from .tools import execute_tests

        return execute_tests(self.workspace, self.test_file).passed


def build_azure_runtime(*, governor: Any, slug: str, cost_model: CostModel = DEMO_COST_MODEL):
    """Construct an AzureRuntime and return (workspace, act_fn, validate_fn)."""
    rt = AzureRuntime(governor=governor, slug=slug, cost_model=cost_model)
    return rt.workspace, rt.act_fn, rt.validate_fn


__all__ = ["ROLE_INSTRUCTIONS", "AzureRuntime", "build_azure_runtime", "SDE_ROLES"]
