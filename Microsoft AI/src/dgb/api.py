"""api.py — FastAPI surface: start runs, stream GovernorEvents, take CEO calls.

The orchestrator is synchronous and its CEO-decision callback blocks until a
human answers. We run it in a background thread and bridge to the asyncio world
through a Hub: the orchestrator publishes events from the worker thread; the Hub
fans them out to every connected WebSocket via the running event loop.

Endpoints (all under /api so the dashboard can own the root):
  POST /api/run        start a run     {brief, rounds_to_pass, treasury, live}
  WS   /api/stream     live event feed (replays the current run's backlog first)
  POST /api/decision   CEO answers an escalation   {option_id}
  GET  /api/state      snapshot (status, history length, pending escalation)
  GET  /api/health     liveness

The whole thing boots on the mock backend with zero credentials (invariant #3).
"""

from __future__ import annotations

import asyncio
import os
import pathlib
import queue
import threading
from contextlib import asynccontextmanager

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from .contract import Escalation, EventType, GovernorEvent
from .cost_model import DEMO_COST_MODEL
from .events import EventEmitter
from .governor import LiveGovernor
from .orchestrator import Orchestrator

WEB_DIR = pathlib.Path(__file__).resolve().parents[2] / "web"
BACKEND = os.environ.get("DGB_MODEL_BACKEND", "mock").lower()
# How long the swarm waits on the CEO before proceeding with no rescue. Long
# enough for a presenter to narrate the modal; bounded so a kiosk never hangs.
DECISION_TIMEOUT_S = float(os.environ.get("DGB_DECISION_TIMEOUT", "900"))
STEP_DELAY_S = float(os.environ.get("DGB_STEP_DELAY", "0.45"))


class Hub:
    """Thread-safe broadcast + decision bridge between the worker and asyncio."""

    def __init__(self) -> None:
        self.loop: asyncio.AbstractEventLoop | None = None
        self._clients: set[asyncio.Queue] = set()
        self._history: list[dict] = []
        self._lock = threading.Lock()
        self._decision_inbox: "queue.Queue[str | None]" = queue.Queue()
        self.pending_escalation: dict | None = None
        self.status: str = "idle"          # idle | running | shipped | bankrupt | max_rounds
        self._thread: threading.Thread | None = None

    # ---- lifecycle -------------------------------------------------------
    @property
    def running(self) -> bool:
        return self._thread is not None and self._thread.is_alive()

    def reset(self) -> None:
        with self._lock:
            self._history.clear()
        # Drain any stale decision.
        while not self._decision_inbox.empty():
            try:
                self._decision_inbox.get_nowait()
            except queue.Empty:
                break
        self.pending_escalation = None
        self.status = "running"

    # ---- publish (called from the worker thread) -------------------------
    def publish(self, event: GovernorEvent) -> None:
        d = event.to_dict()
        with self._lock:
            self._history.append(d)
            clients = list(self._clients)
        # Track terminal status + pending escalation for late joiners / polling.
        if event.type == EventType.ESCALATION:
            self.pending_escalation = d["payload"]
        elif event.type == EventType.DECISION:
            self.pending_escalation = None
        elif event.type == EventType.RUN_FINISHED:
            self.status = d["payload"].get("outcome", "idle")
        if self.loop is not None:
            for q in clients:
                self.loop.call_soon_threadsafe(q.put_nowait, d)

    # ---- websocket registration (called on the event loop) ---------------
    async def register(self) -> asyncio.Queue:
        q: asyncio.Queue = asyncio.Queue()
        with self._lock:
            backlog = list(self._history)
            self._clients.add(q)
        for d in backlog:
            q.put_nowait(d)
        return q

    def unregister(self, q: asyncio.Queue) -> None:
        with self._lock:
            self._clients.discard(q)

    # ---- decisions -------------------------------------------------------
    def submit_decision(self, option_id: str | None) -> None:
        self._decision_inbox.put(option_id)

    def wait_for_decision(self) -> str | None:
        try:
            return self._decision_inbox.get(timeout=DECISION_TIMEOUT_S)
        except queue.Empty:
            return None   # no answer -> no rescue, the run continues to its fate

    # ---- starting a run --------------------------------------------------
    def start_run(self, *, brief: str, rounds_to_pass: int, treasury: float | None) -> bool:
        if self.running:
            return False
        self.reset()

        emitter = EventEmitter([self.publish])
        governor = LiveGovernor(
            emitter=emitter, cost_model=DEMO_COST_MODEL, treasury=treasury
        )

        def decide(esc: Escalation) -> str | None:
            # The pending escalation is already on the wire (ESCALATION event);
            # block here until the dashboard POSTs a decision (or we time out).
            return self.wait_for_decision()

        orc = Orchestrator(
            brief=brief,
            rounds_to_pass=rounds_to_pass,
            treasury=treasury,
            emitter=emitter,
            governor=governor,
            decide=decide,
            step_delay=STEP_DELAY_S,
            backend=BACKEND,
        )

        def runner() -> None:
            try:
                orc.run()
            except Exception as exc:  # never let a worker crash kill the server
                self.status = "error"
                # Surface it on the wire so the dashboard recovers instead of
                # spinning on RUNNING forever (e.g. azure selected without creds).
                try:
                    emitter.emit(
                        EventType.CAP_BLOCKED,
                        reason=f"run failed: {exc}",
                        global_cap_remaining=governor.global_cap_remaining(),
                    )
                except Exception:
                    pass
                print(f"[run error] {exc!r}")

        self._thread = threading.Thread(target=runner, name="dgb-run", daemon=True)
        self._thread.start()
        return True


hub = Hub()


@asynccontextmanager
async def lifespan(app: FastAPI):
    hub.loop = asyncio.get_running_loop()
    yield


app = FastAPI(title="Don't Go Bankrupt", lifespan=lifespan)


@app.get("/api/health")
async def health() -> dict:
    return {"ok": True, "backend": BACKEND, "running": hub.running, "status": hub.status}


@app.get("/api/state")
async def state() -> dict:
    return {
        "status": hub.status,
        "running": hub.running,
        "pending_escalation": hub.pending_escalation,
        "backend": BACKEND,
    }


@app.post("/api/run")
async def run(payload: dict) -> JSONResponse:
    brief = str(payload.get("brief") or "URL shortener").strip()
    rounds_to_pass = int(payload.get("rounds_to_pass", 8))
    treasury = payload.get("treasury")
    treasury = float(treasury) if treasury is not None else None

    started = hub.start_run(
        brief=brief, rounds_to_pass=rounds_to_pass, treasury=treasury
    )
    if not started:
        return JSONResponse(
            {"ok": False, "error": "a run is already in progress"}, status_code=409
        )
    return JSONResponse({"ok": True, "brief": brief})


@app.post("/api/decision")
async def decision(payload: dict) -> dict:
    option_id = payload.get("option_id")
    hub.submit_decision(str(option_id) if option_id is not None else None)
    return {"ok": True}


@app.websocket("/api/stream")
async def stream(ws: WebSocket) -> None:
    await ws.accept()
    q = await hub.register()
    try:
        while True:
            event = await q.get()
            await ws.send_json(event)
    except WebSocketDisconnect:
        pass
    finally:
        hub.unregister(q)


# The dashboard owns the root. Mounted last so /api/* always wins.
if WEB_DIR.is_dir():
    app.mount("/", StaticFiles(directory=str(WEB_DIR), html=True), name="web")


def main() -> None:
    import uvicorn

    print(f"Don't Go Bankrupt — backend={BACKEND}  http://localhost:8000")
    uvicorn.run(app, host="0.0.0.0", port=8000, log_level="info")


if __name__ == "__main__":
    main()
