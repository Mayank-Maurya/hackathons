"""middleware.py — the cost hook for the real (azure) backend.

A chat middleware wraps every model call. After the call returns, it reads the
real token usage off the response and debits the treasury through
`governor.record(...)`. This is the clean accounting seam the BUILD_PLAN calls
for: on the azure path the orchestrator never calls `record` by hand — this does.

Budget math stays in the Governor (invariant #1); this only reports usage.

No agent-framework import at module load, so importing this never pulls the
azure stack onto the mock path (invariant #3). The decorator is applied lazily
where a client is built (see models.py).
"""

from __future__ import annotations

from typing import Any, Awaitable, Callable

from .contract import Role, Usage

# Token-count key/attr names seen across model providers; we read defensively
# because the exact field can vary and we can't pin it without a live call.
_IN_KEYS = ("input_token_count", "prompt_tokens", "input_tokens", "prompt_token_count")
_OUT_KEYS = ("output_token_count", "completion_tokens", "output_tokens", "completion_token_count")


def _get(obj: Any, keys: tuple[str, ...]) -> int:
    for k in keys:
        if isinstance(obj, dict) and k in obj and obj[k] is not None:
            return int(obj[k])
        v = getattr(obj, k, None)
        if v is not None:
            return int(v)
    return 0


def extract_tokens(usage: Any) -> tuple[int, int]:
    """Pull (input_tokens, output_tokens) from a UsageDetails-like object."""
    if usage is None:
        return 0, 0
    return _get(usage, _IN_KEYS), _get(usage, _OUT_KEYS)


def find_usage(result: Any) -> Any:
    """Locate the usage object on a ChatResponse/AgentResponse, defensively."""
    if result is None:
        return None
    for attr in ("usage_details", "usage", "usage_detail"):
        u = getattr(result, attr, None)
        if u:
            return u
    # Some responses aggregate usage across constituent messages.
    for attr in ("messages", "value"):
        seq = getattr(result, attr, None)
        if isinstance(seq, (list, tuple)):
            for m in seq:
                u = getattr(m, "usage_details", None) or getattr(m, "usage", None)
                if u:
                    return u
    return None


def make_cost_chat_middleware(governor: Any, role: Role, model_name: str):
    """Build a chat-middleware callable that debits real token usage for `role`.

    Signature matches agent_framework's ChatMiddlewareCallable:
        async def mw(context, next) -> None
    `context.result` holds the ChatResponse once `await next()` returns.
    """

    async def cost_middleware(context: Any, next: Callable[[], Awaitable[None]]) -> None:
        await next()
        usage = find_usage(getattr(context, "result", None))
        tokens_in, tokens_out = extract_tokens(usage)
        if tokens_in or tokens_out:
            governor.record(
                Usage(role=role, model=model_name, tokens_in=tokens_in, tokens_out=tokens_out)
            )

    cost_middleware.__name__ = f"cost_mw_{role.value}"
    return cost_middleware


__all__ = ["extract_tokens", "find_usage", "make_cost_chat_middleware"]
