"""models.py — the client factory keyed on DGB_MODEL_BACKEND.

`mock`  → the orchestrator simulates token usage deterministically; it never
          constructs a real client, so nothing here imports agent-framework on
          that path (invariant #3).
`azure` → a real Azure OpenAI chat client (Microsoft Agent Framework's unified
          OpenAIChatClient, pointed at an Azure endpoint) with the cost
          middleware attached so every call debits the treasury.

agent-framework is imported lazily, inside the azure branch only.
"""

from __future__ import annotations

import os
from typing import Any

from .contract import Role


def backend_name() -> str:
    return os.environ.get("DGB_MODEL_BACKEND", "mock").lower()


def model_names() -> tuple[str, str]:
    """(frontier, cheap) deployment names for the live backend."""
    frontier = os.environ.get("DGB_MODEL_FRONTIER", "gpt-4o")
    cheap = os.environ.get("DGB_MODEL_CHEAP", "gpt-4o-mini")
    return frontier, cheap


class AzureConfigError(RuntimeError):
    """Raised when the azure backend is selected without enough configuration."""


def _require_env(*names: str) -> dict[str, str]:
    missing = [n for n in names if not os.environ.get(n)]
    if missing:
        raise AzureConfigError(
            "azure backend selected but missing env: "
            + ", ".join(missing)
            + ". Set them in .env (see .env.example) or use DGB_MODEL_BACKEND=mock."
        )
    return {n: os.environ[n] for n in names}


def create_chat_client(*, model: str, role: Role, governor: Any) -> Any:
    """Build a real chat client for `role` on `model`, wired to the Governor.

    Only valid on the azure backend. The mock backend never calls this — it
    simulates usage in the orchestrator instead.
    """
    backend = backend_name()
    if backend != "azure":
        raise AzureConfigError(
            f"create_chat_client is azure-only; backend is {backend!r}. "
            "The mock backend simulates usage and needs no client."
        )

    # Lazy imports: keep the azure stack off the mock path entirely.
    import agent_framework as af
    from agent_framework.openai import OpenAIChatClient

    from .middleware import make_cost_chat_middleware

    env = _require_env("AZURE_OPENAI_ENDPOINT", "AZURE_OPENAI_API_KEY")
    api_version = os.environ.get("AZURE_OPENAI_API_VERSION", "2024-10-21")

    cost_mw = af.chat_middleware(make_cost_chat_middleware(governor, role, model))

    return OpenAIChatClient(
        model=model,
        azure_endpoint=env["AZURE_OPENAI_ENDPOINT"],
        api_key=env["AZURE_OPENAI_API_KEY"],
        api_version=api_version,
        middleware=[cost_mw],
    )


__all__ = [
    "backend_name",
    "model_names",
    "create_chat_client",
    "AzureConfigError",
]
