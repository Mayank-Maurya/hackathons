"""Invariant #3: the mock backend boots and runs without the azure stack.

Run in a clean subprocess (this pytest process may import agent_framework via
other tests, which would pollute sys.modules) to prove that importing the whole
app and running a full mock orchestration never pulls in agent_framework.
"""

from __future__ import annotations

import os
import subprocess
import sys
import textwrap

PROBE = textwrap.dedent(
    """
    import sys
    import dgb.api                      # the entire FastAPI app
    from dgb.orchestrator import Orchestrator
    from dgb.events import EventEmitter

    report = Orchestrator(
        brief="URL shortener", rounds_to_pass=3, emitter=EventEmitter([])
    ).run()
    assert report.outcome.value == "shipped", report.outcome

    leaked = "agent_framework" in sys.modules
    print("LEAKED" if leaked else "CLEAN")
    sys.exit(1 if leaked else 0)
    """
)


def test_mock_backend_never_imports_agent_framework():
    env = {**os.environ, "DGB_MODEL_BACKEND": "mock"}
    proc = subprocess.run(
        [sys.executable, "-c", PROBE],
        capture_output=True, text=True, env=env, timeout=60,
    )
    assert proc.returncode == 0, f"mock path pulled in agent_framework:\n{proc.stdout}\n{proc.stderr}"
    assert "CLEAN" in proc.stdout
