# BrandForge — Locked End-to-End Architecture (On-Device → Cloud)

**PS3 · iQOO Hackathon 2026 · Team Mayank / Ritik**
*Supersedes v1. This is the build-from version.*

> **Updated since first v2:** (1) runtime is a verified **fork** — MediaPipe LLM Web for full multimodal vs WebLLM for robustness (§2a); WebLLM **cannot** take audio, so Whisper is the audio fallback on that path. (2) Prefer **q4f16_1** + a mandatory **coherence smoke test** after a `q4f32` build produced garbage on an old Adreno (§8.4a). (3) Confirmed event constraints — **your laptop, their phone, laptop locked the first 3 h** — so model delivery is **CDN in Red Light**, laptop-served only in Green Light (§8). Frontend screens are specified separately in **BrandForge_Frontend_Spec.md**.

One input — a photo, a spoken idea, or text — becomes a Reel script, an Instagram carousel, and an X thread in the brand's voice; the engine jacks trends, watches the inbox 24/7, escalates real leads and PR risks, and runs the week from one dashboard. **A web app on the iQOO that thinks on-device and scales to the cloud.**

---

## 0. The single architectural idea

Route every task by its nature, because that's how the rubric pays:

- **On-device (free, private, offline, instant)** → anything high-frequency, sensitive, or latency-critical: photo/voice understanding, comment triage, instant drafts, RAG, voice-consistency scoring. → **R2 (25%) + R3 (20%)**.
- **Cloud (quality, heavy)** → the polished multi-format generation and careful escalation replies. → "scales on the laptop/cloud".
- **The bridge** → you build through the iQOO Office Kit all day, and optionally offload heavy synthesis to a laptop helper in Green Light. → **R1 (25%)**.

On-device is **load-bearing, not decorative** — every on-device use must have a reason the cloud couldn't do it as well (cost, privacy, latency, or being offline). That "why" is what wins the room.

---

## 1. The three layers

```mermaid
flowchart TB
    subgraph DEVICE["📱 ON-DEVICE — iQOO browser (React PWA)"]
        UI["UI · 5 screens"]
        GEMMA["Gemma 4 E2B — WebLLM\n(WebGPU → WASM fallback)\nvision + instant draft + triage"]
        WHISPER["Whisper — Transformers.js\nvoice → text"]
        MINILM["MiniLM — LiteRT.js\n(WebGPU + WASM)\nRAG embeddings"]
        IDB[("IndexedDB\nbrand · corpus+vectors · drafts\nphotos · comments · metrics")]
        UI <--> GEMMA & WHISPER & MINILM
        UI <--> IDB
    end

    subgraph BRIDGE["🔌 iQOO Office Kit (phone ↔ laptop)"]
        BR["build-time: code via bridge + file transfer  →  R1\nruntime (optional, Green Light): laptop 'scale' helper"]
    end

    subgraph CLOUD["☁️ CLOUD — OpenRouter (internet)"]
        SYNTH["Content Creator\nheavy 3-format synthesis"]
        ESC["Careful escalation replies\n(PR-risk de-escalation)"]
        IMG["(optional) 1 hero image"]
    end

    UI -->|"PII-redacted content seed"| SYNTH
    UI -->|"flagged pr_risk only"| ESC
    SYNTH -->|"reel + carousel + thread (JSON)"| UI
    DEVICE -. build + optional scale .- BRIDGE
    DEVICE ==>|HTTPS| CLOUD
```

**Read it as:** the phone does the thinking and holds the data; the cloud is called only for the two things on-device can't do well (high-quality long-form generation, and careful PR replies); the Office Kit bridge is how you build and, optionally, where heavy work scales.

---

## 2. On-device stack (the differentiator)

| Component | Tool / runtime | Job | Footprint | Fallback |
|---|---|---|---|---|
| **Gemma 4 (E2B/E4B)** | **MediaPipe LLM Web** (all 3 modalities) *or* **WebLLM** (text+vision, has WASM fallback) | Photo + voice + text understanding, instant brand-voice drafts, comment triage, voice-consistency score | ~1.3 GB disk, 2–3 GB RAM | **Qwen2.5-1.5B / Llama-3.2-1B** (prefer **q4f16_1**) if E2B is too heavy or incoherent on the device |
| **Whisper (base)** — *audio fallback* | Transformers.js (WebGPU+WASM) | Voice → text, **whenever you're on WebLLM** (which can't take audio) or MediaPipe audio won't run | ~150 MB | type the idea instead |
| **MiniLM (all-MiniLM-L6-v2)** | LiteRT.js (WebGPU+WASM) | Embeddings for RAG over brand voice | ~90 MB | keyword match / context-stuff (long context) |
| **Storage** | IndexedDB | Brand profile, voice corpus + vectors, drafts, photo blobs, comments, metrics | — | — (use IndexedDB, **not** localStorage — photos blow the 5 MB quota) |

### 2a. Runtime selection — the verified fork (this changed)

No single browser runtime gives you both full multimodal **and** a fallback. Pick per priority:

- **Want text + image + audio on-device** → **MediaPipe LLM Inference API (Web)** + a Gemma 4 `.litertlm` model. *Confirmed:* it's the only browser lib that accepts an ordered mix of image, audio, and text. **But WebGPU-only (no WASM fallback)**, bigger footprint, and the multimodal-web support is recent — this is the high-flex, higher-risk path. Attempt it on the **venue flagship**.
- **Want robustness** → **WebLLM** (WebGPU **with** WASM fallback) for text + limited vision. **WebLLM cannot take audio** (verified) — so on this path, voice goes through **Whisper → text** first.
- **Embeddings** → **LiteRT.js** (tensor runtime, WebGPU+WASM). Raw LiteRT.js is *not* an LLM chat engine — use it only for MiniLM.

**Quant note (from testing):** prefer **`q4f16_1`** builds. A `q4f32_1` build produced incoherent/garbage output on an older Adreno (iQOO 9 SE) — a WebGPU compute-correctness issue on old mobile GPUs. The venue flagship is unlikely to hit it, but **q4f16_1 is the safer default**.

**Why MiniLM stays on LiteRT.js:** tensor-in/out is its sweet spot, and its WASM path guarantees RAG works even if WebGPU is flaky.

**Critical input/output rule:** Gemma 4 is multimodal on *input* (text + image + audio) but **text-only on output** — it cannot generate images. Image *generation* is out of scope (the PS asks for scripts/copy); render carousels as styled text slides.

---

## 3. Cloud stack (the muscle)

- **OpenRouter (provided credits)** — strong model (e.g. a top chat model) for the **Content Creator** agent's 3-format synthesis (quality matters here), and a careful model for **PR-risk de-escalation** replies. Cheap/fast model for any utility calls.
- **(Optional) one hero image** — a single cloud image-gen call for the Reel cover, wired only if everything else is done. Never in the critical path. Confirm whether OpenRouter credits cover image models; otherwise skip.

---

## 4. The four agents (genuinely separate calls — not one prompt in a trenchcoat)

| Agent | Runs on | What it does |
|---|---|---|
| **Brand Brain** | On-device (Gemma + MiniLM) | Extracts voice traits from sample posts; embeds the corpus; scores voice-consistency of drafts |
| **Trend Scout** | On-device (MiniLM fit-scoring) + cheap cloud angle | Ranks cached trends by brand fit; drafts a jack angle |
| **Content Creator** | On-device seed → **Cloud** expansion | Photo/voice/text → seed (on-device) → Reel + carousel + thread (cloud) |
| **Community Manager** | On-device (Gemma) + cloud for hard cases | Triage every comment; quick replies on-device; escalate leads & PR risks |

Make the agents **visible** in the UI (an activity log on the dashboard) — judges asked for multi-agent; show it working.

---

## 5. End-to-end data flow, per screen (what runs where)

### Screen 1 — Digital Twin Setup *(Brand Brain, fully on-device)*
Input: sample posts + bio + website text → store in IndexedDB. On-device: Gemma extracts `{tone, style, topics}`; MiniLM (LiteRT.js) embeds each sample post → vectors in IndexedDB. **This is your real, on-device "RAG over brand voice."**

### Screen 2 — Trend Jacking *(Trend Scout)*
Seeded/cached trend list (optional one cloud fetch — don't build a crawler). On-device: MiniLM cosine-scores each trend against the brand corpus → brand-fit %; Gemma drafts a one-line angle. Tap **"Jack this"** → routes the trend into Content Creator.

### Screen 3 — Multi-Modal Synthesis *(Content Creator — the hero)*
1. **Input (on-device):** photo (camera) and/or voice and/or text.
2. **Understand (on-device):** Gemma takes the photo + spoken idea + text directly — **native vision and ASR in one pass** — and produces a **content seed** (key message in brand voice, grounded by top-k RAG snippets). Instant, offline. *(Whisper only enters here if the runtime can't feed Gemma audio.)*
3. **Handoff:** Gemma **redacts PII** from the seed on-device → send seed + voice spec to cloud.
4. **Expand (cloud):** OpenRouter returns structured JSON:
```json
{ "reel": { "hook": "", "script": [""], "onScreenText": [""], "caption": "", "hashtags": [""] },
  "carousel": [ { "slide": 1, "headline": "", "body": "" } ],
  "xThread": ["", "", ""] }
```
5. **Render:** styled carousel slides (text), reel script, thread tabs. Optional 1 hero image (cloud).

### Screen 4 — Social Listener *(Community Manager — the on-device showcase)*
Seeded incoming comment/DM stream. **On-device (Gemma), continuously, free, offline:**
```json
{ "intent": "lead|complaint|praise|spam|pr_risk", "sentiment": "pos|neu|neg",
  "priority": 1-5, "suggestedReply": "" }
```
Routing: normal → on-device quick reply; **lead** → Lead queue + on-device outreach draft; **pr_risk** → Risk queue + **cloud** careful de-escalation reply. **Stage moment: turn Wi-Fi off — triage keeps running.**

### Screen 5 — Performance Dashboard
Aggregates from IndexedDB: content pipeline (status), engagement (seeded + live), Lead & Risk queues with drafted replies, **agent activity log**, and **brand-health** = on-device voice-consistency score (computed by Gemma, so it's a real number, not a hardcoded 92%).

---

## 6. The on-device → cloud routing rules (one place)

- **Stay on-device** when: classifying comments, transcribing voice, understanding a photo, producing an instant first draft, embedding/retrieving for RAG, scoring voice consistency, redacting PII. *(free / private / instant / offline)*
- **Go to cloud** when: expanding a seed into the polished 3-format drop, or writing a careful PR-risk reply. *(quality / long-form)*
- **Always** redact on-device before any cloud call. Surface the routing in the UI ("drafted on your phone" vs "polished in the cloud") — it makes the architecture legible and is a great pitch beat.

---

## 7. Build-time bridge = R1 (don't forget this — it's 25%)

R1 is scored on **HackTracker bridge time during the build**, not your product architecture. So:
- **Red Light (phone only):** code in a cloud IDE (Codespaces/Replit) through the **Office-Kit-bridged laptop keyboard + screen**; transfer files phone↔laptop. Work through the bridge deliberately, all session.
- **Green Light:** optionally stand up a thin **laptop "scale" helper** that the PWA offloads heavy synthesis to over the local bridge — this both honors the PS's literal "scales on the laptop" and adds bridge traffic.
- Aim for the **"Most iQOO Usage"** award too — it's called out at close.

---

## 8. Prep for the confirmed setup: **your laptop, their phone, laptop locked for the first 3 h**

**Confirmed constraints (from organizer mail):** you bring your **own laptop**; the **iQOO phone is provided on the spot**; for the **first 3 hours (Red Light) the laptop is NOT free — you work only through the iQOO Office Kit**; the **laptop unlocks in Green Light** (last ~2 h). So you can't test or pre-cache on the target phone, and you can't lean on the laptop as an independent machine until Green Light. Strategy: build device-agnostic + self-configuring, validate on a proxy, deliver the model via CDN, and rehearse the bridge workflow now.

**8.1 Build & debug now on a proxy.** Develop on **desktop Chrome** (fast iteration, WebGPU) plus a **Snapdragon-8-series Android** if you can borrow one. ⚠️ Note: the **iQOO 9 SE is too old a proxy for the *model* path** — its Adreno 660 produced garbage output on a q4f32 build (a WebGPU compute-correctness issue). Use the 9 SE to validate the **app, UI, cloud path, and the 1B fallback**, but treat E2B/coherence as only confirmable on the venue flagship.

**8.2 Find out the exact phone now.** Ask the organizers (Discord/FAQ/email) which iQOO model they're handing out — chipset (Snapdragon 8 Gen 3 vs 8 Elite), RAM, and default browser. Knowing this removes most of the guesswork on E2B feasibility.

**8.3 Make the app self-configuring (the real insurance).** Auto-detect at runtime and pick the best path — no manual switches on the day:
- WebGPU + MediaPipe loads Gemma 4 multimodal? → full image+voice+text on-device. Else →
- WebLLM loads E2B (prefer q4f16_1) and output is **coherent**? → text+vision on-device, **voice via Whisper**. Else →
- 1B model (Qwen2.5-1.5B / Llama-3.2-1B)? → text on-device, image via cloud vision, voice via Whisper. Else →
- everything via cloud (still demoable, but you lose the on-device points).
Build graceful degradation so it runs on *whatever they hand you*.

**8.4 Model delivery — laptop is locked in Red Light, so CDN is the Red-Light path.** A fresh phone has no cached weights, and ~1.5 GB over venue Wi-Fi is a disaster.
- **Red Light (laptop locked):** phone pulls weights from a **fast CDN you pre-upload to** (HF / Cloudflare / your static host). Load **first thing**, behind a progress screen; budget 1–3 min for download + shader compile.
- **Green Light (laptop free):** optionally re-serve weights **from the laptop over the local bridge/LAN** for speed — and that transfer is real Office Kit bridge traffic → R1.

**8.4a Coherence smoke test (mandatory, on the venue phone).** Because old/again-unknown GPUs can silently emit garbage (we saw it on the 9 SE), the first thing after the model loads is a **fixed prompt with a known-good answer** ("What is an LLM? Answer in one sentence."). If the output is incoherent → the self-config drops to the next path (1B, then cloud). Never put an unverified on-device model in the live demo.

**8.5 Use a cloud IDE so the build env doesn't touch venue Wi-Fi.** Codespaces/Replit run the toolchain and `npm install` on fast cloud internet; only the preview + model load happen on the phone. This also makes "maybe a laptop too" a non-issue — any laptop with a browser works.

**8.6 Arrival runbook (rehearse it).** First 15 min on the provided gear: (1) clone repo into the cloud IDE, (2) pair the Office Kit, (3) open the app on the iQOO, (4) start the model load from the laptop-served weights, (5) smoke-test each capability so the self-config locks in its paths, (6) confirm the demo arc end-to-end. Then build.

**8.7 Proxy go/no-go checklist (run now, on your own devices):**
1. **MediaPipe LLM Web + Gemma 4** — does the multimodal sample load and accept image+audio+text? (decides if the full-multimodal hero path is viable on the flagship)
2. **WebLLM + Gemma 4 / 1B** — loads without OOM? Output **coherent** (not garbage)? Prefer `q4f16_1`; vision input works?
3. **MiniLM / LiteRT.js** — embeds + ranks <~1 s? WASM path works with WebGPU off?
4. **Whole chain** — cloud IDE through Office Kit → app on the proxy phone → model loads **from CDN** → coherence smoke test passes.

---

## 9. Key snippets

**WebLLM — Gemma 4 E2B with fallback:**
```ts
import { CreateMLCEngine } from "@mlc-ai/web-llm";
const PRIMARY = "gemma-4-E2B-it-q4f16_1-MLC";          // confirm exact id in prebuiltAppConfig
const FALLBACK = "Qwen2.5-1.5B-Instruct-q4f16_1-MLC";
export async function initLLM(onProgress) {
  const id = navigator.gpu ? PRIMARY : FALLBACK;        // basic capability gate
  try { return await CreateMLCEngine(id, { initProgressCallback: onProgress }); }
  catch { return await CreateMLCEngine(FALLBACK, { initProgressCallback: onProgress }); }
}
```

**Whisper — Transformers.js (FALLBACK ONLY, if runtime can't feed Gemma audio):**
```ts
import { pipeline } from "@huggingface/transformers";
const asr = await pipeline("automatic-speech-recognition", "onnx-community/whisper-base",
  { device: "webgpu" }); // falls back to wasm automatically
const { text } = await asr(audioBlobUrl);
// default path is Gemma's native ASR — only wire this if the audio go/no-go fails
```

**OpenRouter — heavy synthesis (cloud):**
```ts
const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
  method: "POST",
  headers: { Authorization: `Bearer ${OPENROUTER_KEY}`, "Content-Type": "application/json" },
  body: JSON.stringify({ model: "<strong-model>", messages: [
    { role: "system", content: voiceSpec + " Return ONLY JSON matching the schema." },
    { role: "user", content: seed }] }),
});
```

---

## 10. Repo structure (PWA, no heavy backend)

```
brandforge/
  src/
    views/{Onboarding,Trends,Synthesis,Inbox,Dashboard}.tsx
    agents/{brandBrain,trendScout,contentCreator,communityMgr}.ts
    lib/{webllm.ts,whisper.ts,embeddings_litert.ts,openrouter.ts,db.ts}
    state/store.ts
  public/wasm/         # LiteRT.js + runtime wasm, served locally
  seed/                # demo brand, posts, trends, comments, metrics
  (optional) laptop-helper/   # thin Node service for Green-Light scale
```

---

## 11. Seed data (prepare before the day)

Demo brand **"Bharat Brews"** (Bengaluru specialty-coffee D2C; voice: warm, witty, light Hinglish): 4 sample posts (RAG corpus), 5 cached trends, a 10-comment inbox containing **one clear lead** ("need 50 units for my office pantry — bulk pricing?") and **one PR risk** ("ordered last week, found mold, disgusting 😡"), plus seeded weekly metrics for the charts. You control the inputs → the demo can't fail.

---

## 12. Build sequence & labor split

**Prep (the win is mostly here — done on your own devices, since the iQOO arrives on the day):** build & debug the whole app on desktop Chrome + a proxy Snapdragon Android; run the §8.7 go/no-go checklist; make the app self-configuring (§8.3); set up laptop-served model weights (§8.4); write the 4 agent prompts; **finalize all seed/corpus data**; rehearse the arrival runbook (§8.6).

**Red Light (phone only, ~3 h):** both in the cloud IDE via the bridged laptop. Build the **PWA + on-device layer** (Twin setup, Gemma voice-in + photo-in, the social-listener triage). Bank bridge time → R1.

**Green Light (~2 h):** Mayank wires the **cloud synthesis** (OpenRouter) + optional laptop scale helper; Ritik polishes the **carousel/reel/thread rendering, dashboard, agent log**, and the demo flow. Integrate, rehearse twice.

**Split:** Mayank → agents, on-device model glue, routing, OpenRouter. Ritik → 5 views, rendering, dashboard, polish.

**Demo arc (≤2 min):** onboard Bharat Brews → Trends, "Jack this" → **speak an idea in Hindi / snap a photo** → instant on-device seed → cloud returns Reel + carousel + thread → open Inbox, **turn Wi-Fi off**, on-device triage flags the lead + PR risk live → Dashboard shows pipeline, queues, agent log, real voice-consistency score → close on the one-line pitch.

---

## 13. Scoring map

- **R1 (25%) Office Kit** — build through the bridge all day + optional laptop scale helper + chase Most iQOO Usage.
- **R2 (25%) Phone-first** — PWA + three on-device models run on the iQOO; demo entirely on the phone; network-off triage.
- **R3 (20%) AI-native** — multi-agent, on-device RAG, deliberate model choice (Gemma 4 E2B), shown mobile latency, hybrid routing.
- **R4 (20%) Problem fit** — all three PS capabilities + dashboard; vernacular voice input; privacy story for Indian SMBs.
- **R5 (10%) Pitch** — the Wi-Fi-off moment, the one-input-three-formats reveal, and "look what the iQOO does with no cloud."

---

## 14. The one-line pitch

> *"Because Gemma 4 runs on the iQOO itself, BrandForge watches your inbox 24/7 for free, keeps your customers' data on your phone, and turns a photo or a spoken idea into a week of on-brand content — even in airplane mode — while the cloud handles the heavy polish."*
