"""Tests for the backend factory's guards (no network, no creds required)."""

from __future__ import annotations

import pytest

from dgb.contract import Role
from dgb.models import AzureConfigError, backend_name, create_chat_client, model_names


def test_backend_name_defaults_to_mock(monkeypatch):
    monkeypatch.delenv("DGB_MODEL_BACKEND", raising=False)
    assert backend_name() == "mock"


def test_model_names_defaults(monkeypatch):
    monkeypatch.delenv("DGB_MODEL_FRONTIER", raising=False)
    monkeypatch.delenv("DGB_MODEL_CHEAP", raising=False)
    assert model_names() == ("gpt-4o", "gpt-4o-mini")


def test_create_client_refuses_mock_backend(monkeypatch):
    monkeypatch.setenv("DGB_MODEL_BACKEND", "mock")
    with pytest.raises(AzureConfigError):
        create_chat_client(model="gpt-4o", role=Role.SDE_1, governor=None)


def test_create_client_requires_azure_creds(monkeypatch):
    monkeypatch.setenv("DGB_MODEL_BACKEND", "azure")
    monkeypatch.delenv("AZURE_OPENAI_ENDPOINT", raising=False)
    monkeypatch.delenv("AZURE_OPENAI_API_KEY", raising=False)
    with pytest.raises(AzureConfigError) as exc:
        create_chat_client(model="gpt-4o", role=Role.SDE_1, governor=None)
    # The message should name what's missing so a user can fix it.
    assert "AZURE_OPENAI_ENDPOINT" in str(exc.value)
