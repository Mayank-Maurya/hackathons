"""tools.py — the sandboxed hands of the SDE agents.

Two tools, deliberately small and safe:
  * write_file(path, content) — write a source file, but ONLY inside the per-run
    workspace. Path traversal (.. / absolute paths) is refused.
  * run_tests() — run the brief's acceptance suite against the workspace in a
    subprocess with a timeout, and report pass/fail.

This is what makes "shipped" real (invariant #5): the Validator runs a real test
suite against real files the agents wrote, not a model's say-so. The agents only
ever *write files* and *run the known acceptance suite* — they never execute
arbitrary shell, and nothing is written outside the workspace.

Pure Python: this module imports no agent framework and is fully testable on its
own.
"""

from __future__ import annotations

import os
import subprocess
import sys
import uuid
from dataclasses import dataclass
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
WORKSPACES_DIR = REPO_ROOT / "workspaces"
BRIEFS_DIR = Path(__file__).resolve().parent / "briefs"

DEFAULT_APP_FILENAME = "app.py"
DEFAULT_TEST_TIMEOUT = 60.0


class WorkspaceError(ValueError):
    """Raised when a write would escape the sandbox."""


# --------------------------------------------------------------------------- #
# Workspace + brief locations                                                  #
# --------------------------------------------------------------------------- #
def make_workspace(run_id: str | None = None) -> Path:
    """Create (or reuse) a per-run sandbox dir under workspaces/."""
    run_id = run_id or uuid.uuid4().hex[:8]
    ws = (WORKSPACES_DIR / run_id).resolve()
    ws.mkdir(parents=True, exist_ok=True)
    return ws


def brief_test_file(slug: str) -> Path:
    return BRIEFS_DIR / slug / "test_acceptance.py"


def brief_doc(slug: str) -> Path:
    return BRIEFS_DIR / slug / "brief.md"


# --------------------------------------------------------------------------- #
# write_file — sandboxed                                                        #
# --------------------------------------------------------------------------- #
def _resolve_within(workspace: Path, rel_path: str) -> Path:
    """Resolve rel_path under workspace, refusing anything that escapes it."""
    if os.path.isabs(rel_path):
        raise WorkspaceError(f"absolute paths are not allowed: {rel_path!r}")
    workspace = workspace.resolve()
    resolved = (workspace / rel_path).resolve()
    if resolved != workspace and workspace not in resolved.parents:
        raise WorkspaceError(f"path escapes the workspace sandbox: {rel_path!r}")
    if resolved == workspace:
        raise WorkspaceError("path must name a file, not the workspace root")
    return resolved


def safe_write(workspace: Path, rel_path: str, content: str) -> Path:
    """Write content to workspace/rel_path, guaranteed inside the sandbox."""
    target = _resolve_within(workspace, rel_path)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(content, encoding="utf-8")
    return target


# --------------------------------------------------------------------------- #
# run_tests — real acceptance suite in a subprocess                            #
# --------------------------------------------------------------------------- #
@dataclass
class TestRun:
    passed: bool
    returncode: int
    summary: str
    output: str


def _summarize_pytest(output: str, passed: bool) -> str:
    """Pull the most informative one-liner out of pytest's output."""
    lines = [ln.strip() for ln in output.splitlines() if ln.strip()]
    for ln in reversed(lines):
        if "passed" in ln or "failed" in ln or "error" in ln.lower():
            return ln.strip("= ").strip()
    return "tests passed" if passed else "tests failed"


def execute_tests(
    workspace: Path,
    test_file: Path,
    *,
    timeout: float = DEFAULT_TEST_TIMEOUT,
    app_filename: str = DEFAULT_APP_FILENAME,
) -> TestRun:
    """Run `pytest test_file` against workspace/app.py in a sandboxed subprocess."""
    app_path = (workspace / app_filename).resolve()
    env = dict(os.environ)
    env["DGB_APP_PATH"] = str(app_path)
    cmd = [
        sys.executable, "-m", "pytest", str(test_file),
        "-q", "-p", "no:cacheprovider",
    ]
    try:
        proc = subprocess.run(
            cmd, cwd=str(workspace), env=env,
            capture_output=True, text=True, timeout=timeout,
        )
    except subprocess.TimeoutExpired as exc:
        out = exc.output if isinstance(exc.output, str) else ""
        return TestRun(False, -1, f"timed out after {timeout:.0f}s", out)
    output = (proc.stdout or "") + (proc.stderr or "")
    passed = proc.returncode == 0
    return TestRun(passed, proc.returncode, _summarize_pytest(output, passed), output)


# --------------------------------------------------------------------------- #
# Workspace-bound tool callables handed to the SDE agents                       #
# --------------------------------------------------------------------------- #
def build_tools(
    workspace: Path, test_file: Path, *, timeout: float = DEFAULT_TEST_TIMEOUT
):
    """Return (write_file, run_tests) closures bound to this run's sandbox.

    The function names, signatures, and docstrings ARE the tool schema the
    agent framework exposes to the model — keep them clear and model-facing.
    """

    def write_file(path: str, content: str) -> str:
        """Write a source file into the project. `path` is relative to the
        project root (e.g. "app.py"). Overwrites if it exists."""
        try:
            safe_write(workspace, path, content)
        except WorkspaceError as exc:
            return f"ERROR: {exc}"
        return f"wrote {path} ({len(content)} bytes)"

    def run_tests() -> str:
        """Run the acceptance test suite against the current app.py and return
        the pass/fail summary. Call this after writing the code."""
        result = execute_tests(workspace, test_file, timeout=timeout)
        head = "PASS — " if result.passed else "FAIL — "
        return head + result.summary

    return write_file, run_tests


__all__ = [
    "WorkspaceError",
    "make_workspace",
    "brief_test_file",
    "brief_doc",
    "safe_write",
    "execute_tests",
    "build_tools",
    "TestRun",
    "WORKSPACES_DIR",
    "BRIEFS_DIR",
]
