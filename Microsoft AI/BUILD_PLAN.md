# BUILD_PLAN.md — Don't Go Bankrupt

End-to-end build plan, written to be driven with **Claude Code**. Each phase
ends in a **runnable checkpoint** you can verify before moving on. Work the
phases in order; don't start a phase until the previous checkpoint passes.

**Deadline:** Jun 7, 11:59 PM IST. Target submit: morning of Jun 7.
**Team:** 2. Person A = Governor/infra. Person B = orchestration/dashboard.

---

## How to drive Claude Code on this project

1. Put `README.md`, `BUILD_PLAN.md`, and `CLAUDE.md` at the repo root. Claude
   Code auto-loads `CLAUDE.md` as standing context — it holds the architecture
   invariants and the locked scope cuts, so the agent won't drift.
2. Drop the two files you already have into `src/dgb/`: rename
   `governor_contract.py` → `contract.py`, and keep `day1_swarm.py` as the
   seed you split into `orchestrator.py` + `governor.py` in Phase 1.
3. **One phase per Claude Code session.** Give it the phase goal + the
   checkpoint as the acceptance test. Make it run the checkpoint before saying
   done.
4. **Keep the mock backend working at every phase.** `DGB_MODEL_BACKEND=mock`
   must always run with no credentials. This is your dev loop and your replay
   engine. Never let a change make the app require Azure to start.
5. Treat `contract.py` types and the event payloads as **frozen**. If a phase
   must change them, change both sides (Governor + dashboard) in the same step.

---

## Target repo structure

```
dont-go-bankrupt/
├── README.md  CLAUDE.md  BUILD_PLAN.md
├── requirements.txt  pyproject.toml
├── Dockerfile  docker-compose.yml  .env.example
├── src/dgb/
│   ├── contract.py        # shared types + Protocol (from governor_contract.py)
│   ├── cost_model.py       # CostModel, DEMO_COST_MODEL, Azure price map
│   ├── models.py           # client factory: MockChatClient | AzureOpenAIChatClient
│   ├── governor.py         # LiveGovernor (implements contract.Governor)
│   ├── policy.py           # thresholds -> directives (deterministic)
│   ├── middleware.py       # @agent_middleware -> governor.record()
│   ├── agents.py           # the 5 role agents (instructions + tools)
│   ├── tools.py            # write_file, run_tests (sandboxed subprocess)
│   ├── orchestrator.py     # round-based swarm loop + Agent Framework wiring
│   ├── escalation.py       # HITL pause/resume
│   ├── replay.py           # record + replay event streams
│   ├── events.py           # emit + (de)serialize GovernorEvent
│   ├── api.py              # FastAPI: WS stream, /run, /decision, /replays
│   └── briefs/url_shortener/{brief.md, test_acceptance.py}
├── web/{index.html, app.js, styles.css}
├── runs/seed_demo.json     # the seeded "barely ships at ~8%" recorded run
└── tests/                  # unit tests for governor + policy
```

---

## Phase 0 — Skeleton ✅ DONE

You have `contract.py` and a 3-agent mock loop with the treasury decrementing.
Move them into the structure above and confirm `python -m dgb.orchestrator`
(or the existing `day1_swarm.py`) still runs.

---

## Phase 1 — Iteration loop, so bankruptcy is possible (Day 1 night → Day 2 AM)

**Goal:** add review→reject→rework rounds on the mock backend. The Tech Lead
can reject SDE output, sending it back for another round that burns more salary
+ compute. A run now resolves to **shipped** or **bankrupt** depending on how
many rounds it takes.

**Tasks**
- Split the Day-1 file: `governor.py` (the `LiveGovernor`) and
  `orchestrator.py` (the loop). Keep `cost_model.py` separate.
- Give the Tech Lead a pass/reject verdict; on reject, loop back to an SDE.
- Add a `max_rounds` safety and the bankrupt check inside the round loop.
- Make the mock's outcome tunable (e.g., "needs N rounds to pass") so you can
  force both a shipped run and a bankrupt run.

**Checkpoint:** `python -m dgb.orchestrator --rounds-to-pass 3` ships;
`--rounds-to-pass 12` goes bankrupt. Treasury decrements every round.

**Claude Code prompt (example):**
> Refactor `day1_swarm.py` into `dgb/governor.py` and `dgb/orchestrator.py`
> per the structure in BUILD_PLAN. Add a review/reject/rework loop: the Tech
> Lead returns pass|reject; on reject, send work back to the assigned SDE for
> another round, charging salaries each round. Resolve to shipped or bankrupt.
> Keep everything on the mock backend — no Azure. Then run the two checkpoint
> commands and show me the output.

---

## Phase 2 — Real Agent Framework + Azure + real artifact (Day 2)

**Goal:** swap the mock for real agents that produce *runnable code* validated
by a *real test suite*, with real token costs debited through middleware.

**Tasks**
- `models.py`: a client factory keyed on `DGB_MODEL_BACKEND`. `mock` →
  `MockChatClient`; `azure` → `from agent_framework.azure import
  AzureOpenAIChatClient`. Same interface either way.
- `agents.py`: build the 5 roles as `agent_framework.ChatAgent`s with
  instructions. SDEs get the `write_file` / `run_tests` tools.
- `tools.py`: `write_file(path, content)` into a per-run workspace dir;
  `run_tests()` runs the brief's `test_acceptance.py` via subprocess with a
  timeout. Sandbox the workspace; never write outside it.
- `middleware.py`: an `@agent_middleware` that reads real token usage off the
  response and calls `governor.record(...)`. This is the clean hook — the
  orchestrator stops calling `record` manually.
- `briefs/url_shortener/`: `brief.md` + a `test_acceptance.py` that asserts
  `POST /shorten`, `GET /{code}` redirect, `GET /stats/{code}` count.

**Checkpoint:** `DGB_MODEL_BACKEND=azure python -m dgb.orchestrator` makes the
swarm write a URL shortener into a workspace, the Validator runs the tests,
they pass, and real token costs appear in the treasury. The same command with
`mock` still runs end-to-end.

**Claude Code prompt (example):**
> Implement `models.py` (mock|azure factory), `agents.py` (5 ChatAgents),
> `tools.py` (sandboxed write_file + run_tests), and `middleware.py` (an
> @agent_middleware that debits real token usage via governor.record). Wire the
> orchestrator to use the tools so the SDEs actually write code for
> briefs/url_shortener and the Validator runs test_acceptance.py. Budget math
> stays deterministic in the Governor — do not let any LLM decide costs.

---

## Phase 3 — Governor intelligence: the wow mechanics (Day 3)

**Goal:** the Governor actively manages the company. This is the differentiator
and the demo's emotional core.

**Tasks**
- `policy.py`: deterministic thresholds → directives (pause non-critical at
  40%, downgrade to cheap model at 25%, escalate at 15%).
- Downgrade actually swaps the agent's client to the cheap model mid-run.
- `escalation.py`: on escalate, pause the swarm (Agent Framework
  pause/resume), emit an `escalation` event with options, wait for a CEO
  decision, then `resolve_escalation` applies it (fire agent / cut a feature /
  inject capital) and resumes.
- Add a "kill an agent" path: remove an agent from payroll mid-run; the
  orchestrator reassigns its open task.
- `authorize()` gains pre-flight estimation so it can DENY/DOWNGRADE *before*
  spending, not just react after.

**Checkpoint:** with a tight starting treasury, a run visibly downgrades models,
pauses an agent, and escalates to the CEO; the CEO's choice changes whether it
ships or goes bankrupt. All driven by deterministic policy.

---

## Phase 4 — API + dashboard (Day 3 PM → Day 4 AM)

**Goal:** make it interactive in a browser — the live link requirement.

**Tasks**
- `api.py` (FastAPI): `POST /run` (start a run with a brief), `WS /stream`
  (push GovernorEvents), `POST /decision` (CEO answers an escalation),
  `GET /replays` + `POST /replay/{id}`. Serve `web/` as static files.
- `web/`: dashboard rendering the event stream — runway bar, per-agent burn
  meters, live activity feed, and an escalation modal with the option buttons.
  A mode toggle: Replay vs Run Live. Use a CDN CSS (Pico.css or Tailwind) so it
  looks clean without a build step.

**Checkpoint:** open the browser, start a run, watch runway + feed update live,
get an escalation modal, click an option, see the run resume and resolve.
Screenshot this for the deck.

---

## Phase 5 — Replay, deploy, self-protection (Day 4)

**Goal:** a public URL that's gripping and can't bankrupt *you*.

**Tasks**
- `replay.py`: record every live run's event stream (+ final artifact) to
  `runs/`. Replay re-emits events with original timing over the same WS.
- Default the public URL to replay; gate `Run Live` behind the global daily
  cap (`global_cap_remaining`). When the cap is hit, live is disabled and it
  falls back to replay.
- `Dockerfile` + `docker-compose.yml`. Deploy to **Azure Container Apps**.
- Record the **seed demo**: tune the seeded scenario to the "barely ships at
  ~8% runway" arc and save it as `runs/seed_demo.json`.

**Checkpoint:** the deployed public URL plays `seed_demo` instantly for free; a
live run works but is capped; the URL is reachable and stays up.

---

## Phase 6 — Submission polish (Day 4 PM → Day 5 AM)

**Goal:** every deliverable in, early.

- [ ] **Demo video** (MP4, ≤3 min, ≥720p, voiceover): live walkthrough hitting
      the arc — runway falling → downgrade → escalation → CEO cuts scope →
      barely ships → app runs live. *Not a slideshow.*
- [ ] **Deck** (PDF, ≤10 slides, `TeamName_Deck.pdf`): problem, solution,
      architecture diagram (export the README mermaid), AI integration details,
      demo screenshots, team. ≤20 MB.
- [ ] **GitHub repo** public; finalize this README (fill team + links).
- [ ] **Live URL** with test creds if needed; confirm it stays up 30 days.
- [ ] Submit the **morning of Jun 7**, not at 11:58 PM.

---

## Locked scope cuts (do not reopen)

No voice/calls · no calendar UI · no revenue/cap-table/funding rounds · fixed
5-agent team · one brief type · event-based economy (no wall-clock) · seeded
demo. Every game mechanic must map to a real infra behavior or it gets cut.

---

## Daily map

| Day | Phases |
|---|---|
| Jun 3 (tonight) | Phase 0 cleanup, start Phase 1 |
| Jun 4 | Finish Phase 1, Phase 2 |
| Jun 5 | Phase 3, start Phase 4 |
| Jun 6 | Finish Phase 4, Phase 5, start video/deck |
| Jun 7 AM | Phase 6 finish, **submit** |
