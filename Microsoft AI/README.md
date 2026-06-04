# Don't Go Bankrupt 🏢💸

**An AI startup that has to ship before it runs out of money.**

You're the CEO. You give a one-line product brief. A swarm of AI employees —
co-founder, tech lead, two engineers, and a CFO — self-organizes to build and
ship a *working* software product. Every salary and every token they spend
drains a fixed treasury. A **cost-governing CFO agent** watches the runway: it
forces the team onto cheaper models under pressure, pauses non-critical work,
and escalates to you when it can't keep the company solvent on its own. Ship
before the money runs out, or go bankrupt trying.

> **Thesis:** the hard problem with agent swarms isn't getting them to talk —
> it's *governing* them once they run unattended. We make agent labor
> budgeted, accountable, and survivable. The budget is a first-class control
> primitive, not an afterthought.

**Theme:** Agent Swarms · **Built with:** Microsoft Agent Framework + Azure AI Foundry

---

## What makes this different

Multi-agent "software company" demos exist (ChatDev, MetaGPT). They make agents
*role-play a team*. We make agent labor **governable under a hard budget**:

- **A deterministic cost-governance control plane.** Budget enforcement and
  admission control are plain code — never an LLM decision. The LLM only
  decides *what to cut* and *how to phrase an escalation*.
- **Graceful degradation under budget pressure.** As runway drops, the swarm
  automatically goes lean: cheaper models, less parallelism, paused agents.
- **Human-in-the-loop with real stakes.** When the CFO can't stay solvent, it
  pauses the swarm and asks the CEO to make a hard call (fire an agent, cut a
  feature, inject capital).
- **Verifiable output.** "Shipped" means a real artifact passes a real test
  suite — not vibes.

---

## How it works

```mermaid
flowchart LR
    CEO["CEO (human)<br/>one-line brief"] --> CF["Co-founder<br/>(orchestrator)"]
    CF --> TL["Tech Lead"]
    TL --> S1["SDE-1"]
    TL --> S2["SDE-2"]
    S1 --> V["Validator<br/>(runs tests)"]
    S2 --> V
    V -->|reject| TL
    V -->|pass| SHIP["SHIPPED ✅"]

    S1 -.every action.-> GOV
    S2 -.every action.-> GOV
    CF -.every action.-> GOV
    TL -.every action.-> GOV

    subgraph GOV["CFO / Governor (deterministic)"]
        T["Treasury + cost model"]
        P["Policy engine<br/>downgrade · pause · escalate"]
    end

    GOV -->|directives| CF
    GOV -->|escalation| CEO
    GOV -->|events| DASH["Live Dashboard<br/>runway · burn · feed"]
```

**The loop, per round:**
1. **Salaries are charged** for every agent on payroll (idle agents still cost money).
2. The **Co-founder** plans and assigns work; **SDEs** build; the **Tech Lead**
   reviews and can *reject*, sending work back (another round of burn).
3. Every agent action passes through the **Governor** (via Agent Framework
   middleware): admission control before, compute debit after.
4. The **Governor's policy engine** reacts to the runway: downgrade models,
   pause agents, or escalate to the CEO.
5. The **Validator** runs the acceptance test suite. Pass → **shipped**.
   Treasury hits zero first → **bankrupt**.

---

## The economic model

| Concept | Rule |
|---|---|
| **Treasury** | Fixed starting credits = your runway. |
| **Salary** | Fixed per-round debit per agent on payroll, even when idle. |
| **Compute** | Token cost per action, priced per model (frontier vs cheap). |
| **Shipped** | Validator's acceptance tests pass before treasury hits zero. |
| **Bankrupt** | Treasury ≤ 0 before the tests pass. |

Policy thresholds (deterministic): `<40%` pause non-critical agents · `<25%`
downgrade to the cheap model · `<15%` escalate to the CEO.

---

## Architecture

| Layer | Tech | Responsibility |
|---|---|---|
| Orchestration | Microsoft Agent Framework (Python) | Role agents, group-chat/handoff, pause/resume, middleware |
| Governor | Plain Python + `@agent_middleware` | Treasury, cost model, policy, admission control, escalation |
| Models | Azure AI Foundry / Azure OpenAI | Frontier + cheap models; downgrade swaps between them |
| Tools | Sandboxed subprocess | `write_file`, `run_tests` — the swarm produces real code |
| API | FastAPI + WebSocket | Event stream, start-run, CEO decisions, replay list |
| Dashboard | Static HTML/JS | Runway bar, per-agent burn, activity feed, escalation modal |
| Replay | SQLite/JSON | Records every run; replays event streams with zero token spend |
| Deploy | Docker → Azure Container Apps | One interactive public URL |

**Key files** (`src/dgb/`): `contract.py` (the shared types — the seam between
orchestration and the Governor), `governor.py`, `policy.py`, `orchestrator.py`,
`middleware.py`, `escalation.py`, `replay.py`, `api.py`.

---

## Run it

### Prerequisites
- Python 3.11+
- (Live mode only) An Azure OpenAI / Azure AI Foundry deployment + credentials

### Install
```bash
git clone <repo-url> && cd dont-go-bankrupt
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # fill in Azure creds for live mode
```

### Two backends, one flag
The whole app runs against a **mock model** with no credentials and no token
spend — this is also what powers replay mode.

```bash
# Mock backend (no creds, free, deterministic) — great for dev + the demo
DGB_MODEL_BACKEND=mock python -m dgb.api

# Live backend (real Azure models, real token cost, governed + capped)
DGB_MODEL_BACKEND=azure python -m dgb.api
```

Then open `http://localhost:8000`, type a brief (or use the default URL
shortener), and watch the company try to survive.

### Quick CLI smoke test (no server)
```bash
python -m dgb.orchestrator   # runs one swarm round in the terminal
```

---

## Live demo & replay

The public URL defaults to **replay mode**: it re-plays a recorded "barely
ships" run so judges see the full arc instantly, for free. A **Run Live**
button executes a real (cheap-model, hard-capped) run. A global daily cap
(`global_cap_remaining`) protects the deployment from token-cost runaway — the
same governance logic the product is about, applied to itself.

- **Live URL:** _<add deployment link — must stay up 30 days>_
- **Demo video:** _<YouTube unlisted link>_

---

## AI tools used

- **Microsoft Agent Framework** — multi-agent orchestration (group-chat /
  handoff / manager patterns), `@agent_middleware` for the Governor hook,
  human-in-the-loop pause/resume, streaming.
- **Azure AI Foundry / Azure OpenAI** — frontier model (`gpt-4o`) for
  co-founder & tech lead, cheap model (`gpt-4o-mini`) for engineers and as the
  budget-pressure downgrade target.
- **Claude Code** — used to build the project.

---

## Team

| Name | Role |
|---|---|
| _[Your name]_ | Governor / infra: treasury, policy engine, middleware, HITL, deploy |
| _[Teammate name]_ | Orchestration & product: agents, tools, build loop, dashboard |

---

## Project status & roadmap

Prototype built for the Microsoft Build AI hackathon. Future: configurable
teams, multiple brief types, revenue/milestone mechanics, and a real
billing-backed treasury for production agent-cost governance.
