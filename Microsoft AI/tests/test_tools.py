"""Tests for the sandboxed tools — the real 'shipped' machinery (invariant #5)."""

from __future__ import annotations

import pytest

from dgb.tools import (
    WorkspaceError,
    brief_test_file,
    build_tools,
    execute_tests,
    safe_write,
)

# A correct reference artifact, used to prove the validator can PASS.
REF_APP = '''
import secrets
from fastapi import FastAPI, HTTPException
from fastapi.responses import RedirectResponse
from pydantic import BaseModel

app = FastAPI()
_db = {}

class In(BaseModel):
    url: str

@app.post("/shorten")
def shorten(b: In):
    code = secrets.token_hex(3)
    _db[code] = {"url": b.url, "clicks": 0}
    return {"code": code, "short_url": f"http://localhost/{code}"}

@app.get("/stats/{code}")
def stats(code: str):
    if code not in _db:
        raise HTTPException(404)
    return _db[code]

@app.get("/{code}")
def go(code: str):
    if code not in _db:
        raise HTTPException(404)
    _db[code]["clicks"] += 1
    return RedirectResponse(_db[code]["url"], status_code=307)
'''


@pytest.mark.parametrize("bad", ["../escape.py", "/etc/passwd", "a/../../x.py", "../../x"])
def test_sandbox_blocks_path_traversal(tmp_path, bad):
    with pytest.raises(WorkspaceError):
        safe_write(tmp_path, bad, "x")


def test_safe_write_lands_inside_workspace(tmp_path):
    target = safe_write(tmp_path, "pkg/app.py", "print('hi')")
    assert target.read_text() == "print('hi')"
    assert tmp_path.resolve() in target.resolve().parents


def test_validator_passes_on_correct_artifact(tmp_path):
    write_file, run_tests = build_tools(tmp_path, brief_test_file("url_shortener"))
    assert "wrote app.py" in write_file("app.py", REF_APP)
    assert run_tests().startswith("PASS")


def test_validator_fails_on_incomplete_artifact(tmp_path):
    safe_write(tmp_path, "app.py", "from fastapi import FastAPI\napp = FastAPI()\n")
    result = execute_tests(tmp_path, brief_test_file("url_shortener"))
    assert result.passed is False
    assert result.returncode != 0


def test_validator_fails_when_no_artifact(tmp_path):
    # No app.py written at all -> the suite fails fast, not a false PASS.
    assert execute_tests(tmp_path, brief_test_file("url_shortener")).passed is False
