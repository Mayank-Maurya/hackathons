"""Acceptance suite for the URL-shortener brief — the real "shipped" gate.

The Validator runs this with pytest against the SDE-written artifact. The
candidate app is loaded from the path in the env var DGB_APP_PATH (set by the
sandboxed runner), falling back to ./app.py in the current working directory.

This file contains NO reference implementation. It only asserts the contract in
brief.md. A run "ships" iff every test here passes.
"""

from __future__ import annotations

import importlib.util
import os
import pathlib
import sys

import pytest
from fastapi.testclient import TestClient


def _load_app():
    path = os.environ.get("DGB_APP_PATH") or str(pathlib.Path.cwd() / "app.py")
    p = pathlib.Path(path)
    if not p.exists():
        pytest.fail(f"artifact not found at {p} — the SDEs have not shipped app.py")
    spec = importlib.util.spec_from_file_location("candidate_app", str(p))
    module = importlib.util.module_from_spec(spec)
    sys.modules["candidate_app"] = module
    assert spec and spec.loader
    spec.loader.exec_module(module)
    app = getattr(module, "app", None)
    if app is None:
        pytest.fail("app.py does not expose a FastAPI `app` object")
    return app


@pytest.fixture
def client() -> TestClient:
    # Do not auto-follow redirects: we need to inspect the 3xx + Location header.
    return TestClient(_load_app(), follow_redirects=False)


TARGET = "https://example.com/a/very/long/path?q=1"


def _shorten(client: TestClient, url: str = TARGET) -> str:
    r = client.post("/shorten", json={"url": url})
    assert r.status_code == 200, r.text
    body = r.json()
    assert "code" in body and body["code"], "response must include a non-empty code"
    return body["code"]


def test_shorten_returns_a_code(client: TestClient):
    code = _shorten(client)
    assert isinstance(code, str) and code.isalnum()


def test_get_code_redirects_to_original(client: TestClient):
    code = _shorten(client)
    r = client.get(f"/{code}")
    assert r.status_code in (302, 307), f"expected a redirect, got {r.status_code}"
    assert r.headers["location"] == TARGET


def test_unknown_code_is_404(client: TestClient):
    assert client.get("/definitelynotacode").status_code == 404
    assert client.get("/stats/definitelynotacode").status_code == 404


def test_stats_counts_clicks(client: TestClient):
    code = _shorten(client)
    # Three redirect-follows.
    for _ in range(3):
        client.get(f"/{code}")
    r = client.get(f"/stats/{code}")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["url"] == TARGET
    assert body["clicks"] == 3, f"expected 3 clicks, got {body.get('clicks')}"
