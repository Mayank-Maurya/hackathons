// app.js — renders the GovernorEvent stream from /api/stream.
// The dashboard is a pure projection of events; it never computes budget itself.

const $ = (id) => document.getElementById(id);
const fmt = (n) => (n == null ? "—" : Math.round(n).toLocaleString());
const pct = (p) => (p == null ? "—" : Math.round(p * 100) + "%");

const ROLE_ICON = {
  cofounder: "🧭", tech_lead: "🔭", sde_1: "⚙️", sde_2: "⚙️", cfo: "🏦",
};
const KIND_ICON = {
  plan: "🧭", build: "⚙️", review: "🔭", rework: "🔁", test: "✅", idle: "💤", handoff: "🤝",
};
const OPT_ICON = { inject_capital: "💰", fire_agent: "✂️", cut_scope: "📉" };

const state = {
  lastSeq: 0,
  starting: 1000,
  agents: {},     // role -> {label, model, burn, status}
  round: 0,
  lastRoundBalance: null,
  downgraded: false,
};

// ---------------------------------------------------------------- websocket
let ws;
function connect() {
  const proto = location.protocol === "https:" ? "wss" : "ws";
  ws = new WebSocket(`${proto}://${location.host}/api/stream`);
  ws.onmessage = (m) => handle(JSON.parse(m.data));
  ws.onclose = () => setTimeout(connect, 1000);
}
connect();

fetch("/api/health").then(r => r.json()).then(h => {
  $("backend-badge").textContent = h.backend || "mock";
}).catch(() => {});

// ---------------------------------------------------------------- controls
$("rounds").addEventListener("input", (e) => ($("rounds-val").textContent = e.target.value));
$("start").addEventListener("click", startRun);

async function startRun() {
  const body = {
    brief: $("brief").value || "URL shortener",
    rounds_to_pass: parseInt($("rounds").value, 10),
    treasury: $("treasury").value ? parseFloat($("treasury").value) : null,
  };
  $("start").disabled = true;
  clearBoard();
  const r = await fetch("/api/run", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  if (r.status === 409) {
    toast("A run is already in progress.");
    $("start").disabled = false;
  }
}

// Clear the board for a fresh run. Does NOT touch lastSeq — that's reset in
// handle() the moment a run_started event arrives, so runs started from
// anywhere (button, replay, another tab) render correctly.
function clearBoard() {
  state.agents = {}; state.round = 0; state.lastRoundBalance = null; state.downgraded = false;
  $("feed").innerHTML = ""; $("agents").innerHTML = "";
  $("event-count").textContent = "0 events";
  $("result").className = "result hidden";
  $("modal").classList.add("hidden");
  $("model-note").textContent = "";
  setStatus("running");
}

// ---------------------------------------------------------------- dispatch
function handle(ev) {
  // A new run restarts seq at 1; reset our cursor + board before the dedupe
  // check so the fresh run isn't mistaken for already-seen events.
  if (ev.type === "run_started") { state.lastSeq = 0; clearBoard(); $("start").disabled = true; }
  if (ev.seq <= state.lastSeq) return;   // dedupe (backlog + live can overlap)
  state.lastSeq = ev.seq;
  const p = ev.payload || {};
  (HANDLERS[ev.type] || (() => {}))(p, ev);
  if (p.balance != null) updateRunway(p.balance, p.runway_pct);
  $("event-count").textContent = `${ev.seq} events`;
}

const HANDLERS = {
  run_started(p) {
    state.starting = p.starting_treasury || p.treasury || 1000;
    $("treasury-start").textContent = fmt(state.starting);
    (p.agents || []).forEach(a => {
      state.agents[a.role] = { label: a.label, model: a.model, burn: 0, status: "active" };
    });
    renderAgents();
    feed("🏁", "run_started", `<b>${esc(p.brief)}</b> — runway ${fmt(p.treasury)} credits, 5 agents hired`, "");
  },
  round_started(p) {
    state.round = p.round;
    $("round-badge").textContent = `round ${p.round}`;
    if (state.lastRoundBalance != null) {
      $("burn-rate").textContent = fmt(state.lastRoundBalance - p.balance);
    }
    state.lastRoundBalance = p.balance;
    feed("🗓️", "round_started", `<span class="who-tag">Round ${p.round}</span> begins`, "");
  },
  salary_charged(p) {
    (p.per_agent || []).forEach(s => { if (state.agents[s.role]) state.agents[s.role].burn += s.amount; });
    renderAgents();
    feed("🏦", "salary_charged", `Payroll for ${p.per_agent?.length || 0} agents`, `−${fmt(p.total)}`);
  },
  action(p) {
    const a = state.agents[p.role];
    if (a) {
      a.doing = p.detail;
      if (p.kind === "idle") a.status = "paused";
      renderAgents(p.role);
    }
    if (p.kind === "idle") return; // idle already conveyed by the paused card
    feed(KIND_ICON[p.kind] || "•", "action", `<span class="who-tag">${label(p.role)}</span> ${esc(p.detail)}`, "");
  },
  authorized(p) {
    const a = state.agents[p.role];
    if (p.decision === "downgrade" && a) { a.model = p.model; renderAgents(p.role); }
    if (p.decision === "deny" && a && /paused/i.test(p.reason)) { a.status = "paused"; renderAgents(p.role); }
    if (p.decision === "deny" && !/paused/i.test(p.reason)) {
      feed("⛔", "policy_directive", `<span class="who-tag">${label(p.role)}</span> denied — ${esc(p.reason)}`, "");
    }
  },
  compute_charged(p) {
    const a = state.agents[p.role];
    if (a) { a.burn += p.cost; a.model = p.model; renderAgents(p.role); }
  },
  policy_directive(p) {
    if (p.kind === "downgrade") { state.downgraded = true; $("model-note").textContent = "downgraded → cheap model"; }
    if (p.kind === "pause" && state.agents[p.target]) { state.agents[p.target].status = "paused"; renderAgents(); }
    if (p.kind === "resume" && state.agents[p.target]) { state.agents[p.target].status = "active"; renderAgents(); }
    const ic = { pause: "⏸️", downgrade: "📉", escalate: "🚨", resume: "▶️", none: "•" }[p.kind] || "•";
    feed(ic, "policy_directive", `<b>${p.kind.toUpperCase()}</b> — ${esc(p.reason)}`, "");
  },
  review(p) {
    const cls = p.verdict === "pass" ? "pass" : "reject";
    feed(p.verdict === "pass" ? "✅" : "↩️", "review " + cls, `<b>${p.verdict.toUpperCase()}</b> — ${esc(p.reason)}`, "");
  },
  escalation(p) { showModal(p); feed("🚨", "escalation", `Escalation: ${esc(p.reason)}`, ""); },
  decision(p) {
    hideModal();
    if (p.effect === "fire_agent" && state.agents[p.arg]) { state.agents[p.arg].status = "fired"; renderAgents(); }
    feed("👤", "decision", `<b>CEO decided:</b> ${esc(p.label)}`, "");
  },
  run_finished(p) { setStatus(p.outcome); showResult(p.outcome); feed("🏁", "run_finished", `${p.outcome.toUpperCase()} after ${p.round} rounds`, fmt(p.balance)); $("start").disabled = false; },
  cap_blocked(p) { toast(p.reason || "Live run blocked by the global cap — showing replay."); setStatus("idle"); $("start").disabled = false; },
};

// ---------------------------------------------------------------- renderers
function updateRunway(balance, runwayPct) {
  if (runwayPct == null && state.starting) runwayPct = Math.max(0, balance) / state.starting;
  const clamped = Math.max(0, Math.min(1, runwayPct));
  $("runway-pct").textContent = pct(runwayPct);
  $("balance").textContent = fmt(balance);
  const fill = $("runway-fill");
  fill.style.width = (clamped * 100).toFixed(1) + "%";
  let g;
  if (runwayPct < 0.15) g = "linear-gradient(90deg,#c83545,var(--red))";
  else if (runwayPct < 0.25) g = "linear-gradient(90deg,#e08a2a,var(--amber))";
  else if (runwayPct < 0.40) g = "linear-gradient(90deg,#d9a93a,#f5d138)";
  else g = "linear-gradient(90deg,#2bbf8f,var(--green))";
  fill.style.background = g;
}

function renderAgents(flashRole) {
  const order = ["cofounder", "tech_lead", "sde_1", "sde_2", "cfo"];
  const wrap = $("agents");
  if (wrap.children.length === 0) {
    wrap.innerHTML = order.filter(r => state.agents[r]).map(r => agentHTML(r)).join("");
  }
  order.forEach(r => {
    const a = state.agents[r]; if (!a) return;
    const el = document.getElementById("ag-" + r); if (!el) return;
    el.className = "agent" + (a.status === "paused" ? " paused" : a.status === "fired" ? " fired" : "");
    el.querySelector(".doing").textContent = a.status === "fired" ? "laid off" : a.status === "paused" ? "paused — saving runway" : (a.doing || "");
    const tag = a.status === "paused" ? '<span class="tagchip paused">PAUSED</span>' : a.status === "fired" ? '<span class="tagchip fired">LAID OFF</span>' : "";
    el.querySelector(".role").innerHTML = a.label + tag;
    const isCheap = a.model && a.model.includes("mini");
    el.querySelector(".model").className = "model" + (isCheap ? " cheap" : "");
    el.querySelector(".model").textContent = a.model || "";
    el.querySelector(".burn").textContent = fmt(a.burn);
    if (r === flashRole) { el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 280); }
  });
}

function agentHTML(r) {
  const a = state.agents[r];
  return `<div class="agent" id="ag-${r}">
    <span class="dot"></span>
    <div class="who"><span class="role">${a.label}</span><span class="doing"></span></div>
    <div class="meta"><div class="model">${a.model || ""}</div><div class="burn">0</div></div>
  </div>`;
}

function feed(ico, type, msg, amt) {
  const li = document.createElement("li");
  li.className = "t-" + type;
  const amtCls = (typeof amt === "string" && amt.startsWith("−")) ? "amt neg" : "amt";
  li.innerHTML = `<span class="ico">${ico}</span><span class="msg">${msg}</span><span class="${amtCls}">${amt || ""}</span>`;
  const f = $("feed");
  f.prepend(li);
  while (f.children.length > 80) f.removeChild(f.lastChild);
}

// ---------------------------------------------------------------- modal
function showModal(p) {
  $("modal-reason").textContent = p.reason;
  $("modal-runway").textContent = pct(p.runway_pct);
  $("modal-balance").textContent = fmt(p.balance);
  $("modal-options").innerHTML = "";
  (p.options || []).forEach(o => {
    const b = document.createElement("button");
    b.className = "opt opt-" + o.effect;
    b.innerHTML = `<span class="opt-ico">${OPT_ICON[o.effect] || "•"}</span><span>${esc(o.label)}</span>`;
    b.onclick = () => decide(o.id);
    $("modal-options").appendChild(b);
  });
  $("modal").classList.remove("hidden");
}
function hideModal() { $("modal").classList.add("hidden"); }
async function decide(optionId) {
  hideModal();
  await fetch("/api/decision", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ option_id: optionId }),
  });
}

// ---------------------------------------------------------------- misc UI
function setStatus(s) {
  const pill = $("status-pill");
  pill.className = "pill " + s;
  pill.textContent = ({ running: "RUNNING", shipped: "SHIPPED ✅", bankrupt: "BANKRUPT 💀", max_rounds: "OUT OF TIME", idle: "IDLE" }[s] || s.toUpperCase());
}
function showResult(outcome) {
  if (outcome !== "shipped" && outcome !== "bankrupt") return;
  const r = $("result");
  r.className = "result " + outcome;
  $("result-text").textContent = outcome === "shipped" ? "SHIPPED 🚀" : "BANKRUPT 💀";
  setTimeout(() => (r.className = "result hidden"), 2600);
}
let toastTimer;
function toast(msg) {
  const t = $("toast"); t.textContent = msg; t.classList.remove("hidden");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add("hidden"), 3200);
}

function label(role) { return state.agents[role]?.label || role; }
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
