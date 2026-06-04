"""Tests for the cost middleware's token extraction + record path.

These run with no agent_framework objects — we feed fakes shaped like the real
ChatContext/ChatResponse so the accounting logic is verified without a live call.
"""

from __future__ import annotations

import asyncio

from dgb.contract import Role, Usage
from dgb.middleware import extract_tokens, find_usage, make_cost_chat_middleware


class FakeResp:
    def __init__(self, usage):
        self.usage_details = usage


class FakeCtx:
    def __init__(self):
        self.result = None


class RecordingGovernor:
    def __init__(self):
        self.records: list[Usage] = []

    def record(self, usage: Usage) -> None:
        self.records.append(usage)


def test_extract_from_usagedetails_keys():
    assert extract_tokens({"input_token_count": 10, "output_token_count": 20}) == (10, 20)


def test_extract_from_provider_fallback_keys():
    assert extract_tokens({"prompt_tokens": 5, "completion_tokens": 7}) == (5, 7)


def test_extract_from_object_attrs():
    class U:
        input_token_count = 3
        output_token_count = 4

    assert extract_tokens(U()) == (3, 4)


def test_extract_handles_none():
    assert extract_tokens(None) == (0, 0)


def test_find_usage_reads_result():
    usage = {"input_token_count": 1, "output_token_count": 2}
    assert find_usage(FakeResp(usage)) == usage


def test_middleware_records_real_usage():
    gov = RecordingGovernor()
    mw = make_cost_chat_middleware(gov, Role.SDE_1, "gpt-4o")
    ctx = FakeCtx()

    async def call_next():
        ctx.result = FakeResp({"input_token_count": 100, "output_token_count": 250})

    asyncio.run(mw(ctx, call_next))

    assert len(gov.records) == 1
    u = gov.records[0]
    assert (u.role, u.model, u.tokens_in, u.tokens_out) == (Role.SDE_1, "gpt-4o", 100, 250)


def test_middleware_is_noop_without_usage():
    gov = RecordingGovernor()
    mw = make_cost_chat_middleware(gov, Role.TECH_LEAD, "gpt-4o-mini")
    ctx = FakeCtx()

    async def call_next():
        ctx.result = FakeResp(None)

    asyncio.run(mw(ctx, call_next))
    assert gov.records == []
