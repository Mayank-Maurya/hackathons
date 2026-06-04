# CLAUDE.md

Standing context for Claude Code. Read before every change. These are
invariants, not suggestions.

## What this project is
"Don't Go Bankrupt" — a cost-governed multi-agent swarm that runs a simulated
startup. The human is the CEO and gives a one-line product brief. Five role
agents (co-founder/orchestrator, tech lead, SDE-1, SDE-2, CFO/governor) try to
ship a real software artifact before a fixed treasury (runway) hits zero. The
CFO/Governor enforces the budget, downgrades models under pressure, and
escalates to the CEO. A dashboard streams the run live. Theme: Agent Swarms.
Stack: Microsoft Agent Framework + Azure AI Foundry, Python 3.11+, FastAPI.

## Non-negotiable invariants
1. **Budget math is deterministic code. Never an LLM decision.** Treasury,
   cost accounting, admission control, and policy thresholds live in
   `governor.py` / `policy.py` as plain Python. The LLM only decides *what to
   cut* and *how to phrase an escalation*. If you find yourself asking a model
   to compute or enforce a budget, stop.
2. **`contract.py` types and the `GovernorEvent` payload shapes are frozen.**
   They are the seam between orchestration and the Governor, and the wire
   format for the dashboard. If a change is truly required, update the
   Governor, the orchestrator, and the dashboard in the same commit, and say so.
3. **The mock backend must always run with no credentials.**
   `DGB_MODEL_BACKEND=mock` starts the whole app, spends zero tokens, and is
   deterministic. Never make the app require Azure to boot. The mock is also
   the replay engine — don't degrade it.
4. **The orchestrator only touches the Governor through its protocol methods**
   (`authorize` / `record` / `tick` / `resolve_escalation` / `balance` /
   `global_cap_remaining`). No reaching into Governor internals from the loop.
5. **"Shipped" is a real test pass**, not a model's say-so — the Validator runs
   `briefs/<brief>/test_acceptance.py` in a sandbox. SDE file writes go only
   into the per-run workspace; never write outside it or run untrusted shell.

## Run modes
- `DGB_MODEL_BACKEND=mock python -m dgb.api` — dev + demo, free, deterministic.
- `DGB_MODEL_BACKEND=azure python -m dgb.api` — real models, governed + capped.
- `python -m dgb.orchestrator` — headless single-run smoke test.

## Conventions
- Python 3.11+, type hints everywhere, dataclasses for wire types.
- Cost accounting goes through the `@agent_middleware` in `middleware.py`, not
  ad-hoc `record()` calls scattered in the loop.
- Every Governor state change emits a `GovernorEvent` (see `contract.py`
  docstring for payload shapes). The dashboard renders only those events.
- Keep functions small and testable; `tests/` covers `governor.py` and
  `policy.py` (deterministic, so they're easy to assert).
- Don't add dependencies casually. Core: `agent-framework`, `fastapi`,
  `uvicorn`, `pytest`, `python-dotenv`.

## Locked scope — do not build these
No voice/calls, no calendar UI, no revenue/cap-table/funding rounds, no
configurable arbitrary teams (fixed 5 roles), no wall-clock timer (event-based
economy). If a game mechanic doesn't map to a real infra behavior, cut it.

## Build order
Follow `BUILD_PLAN.md` phase by phase. Don't start a phase until the previous
phase's checkpoint passes. One phase per session; run the checkpoint before
declaring done.
