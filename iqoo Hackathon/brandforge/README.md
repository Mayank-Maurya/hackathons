# 🚀 BrandForge — AI-Powered Brand Content Engine

**On-device AI meets cloud intelligence.** BrandForge is an offline-first PWA that turns any D2C brand into a content powerhouse — all running locally on your phone with Gemma 4, no server required.

> Built for the iQOO Hackathon • Powered by Google Gemma 4 (on-device) + Gemini Flash (cloud)

---

## ✨ Key Features

### 🧠 On-Device AI (Zero Latency, Full Privacy)
- **Gemma 4 runs entirely on your phone** via WebGPU + MediaPipe — no internet needed
- All content generation, comment triage, and brand analysis happens locally
- PII redaction and safety checks before any data touches the cloud
- Works in airplane mode — perfect for offline demos

### 📝 Multi-Agent Content Creation
- **Voice-to-Post**: Speak your idea → Whisper transcribes → Gemma generates a full content pack
- **Text-to-Post**: Type a seed idea → instant Instagram Carousel + Reel Script + X Thread
- **Photo-to-Post**: Upload a product photo → AI generates matching captions and hooks
- **Autonomous Pipeline**: One input triggers 4 agents in sequence — draft → cloud polish → AI visual → formatted captions

### 🔥 Trend Scout
- 10+ live trending topics from Indian social networks (LinkedIn, X, Instagram, YouTube)
- One-tap **"Jack This"** — instantly generates on-brand content from any trend
- Auto-navigates to the Create page with the draft ready to review

### 💬 Smart Community Inbox
- **Auto-triage**: Gemma classifies every comment (praise, lead, spam, complaint, PR risk)
- **One-click Gemma Reply**: Hit the button and watch the AI craft a perfect on-brand response
- **PR Risk Protection**: Dangerous comments are flagged and held — replies require your manual approval
- **Live Demo Input**: Add custom comments in real-time and watch Gemma reply them
- **Cloud De-escalation**: Escalate PR crises to Gemini Flash for carefully crafted responses

### 🎨 AI Visual Generation
- **Image Generator Agent**: Creates custom brand visuals via Pollinations AI
- Professional commercial photography style, 8K resolution prompts
- Falls back gracefully between laptop bridge → direct client → placeholder

### ✍️ Caption Specialist Agent
- Formats raw drafts into polished social media copy
- Injects on-brand emojis, bullet layouts, and structured spacing
- Generates contextual hashtags tailored to your brand voice

### 📚 RAG Corpus Engine
- **Paste your best-performing posts** → vectorized into a local 384-dim embedding index
- Gemma grounds every generation on your actual brand voice and tone
- Real-time sync status: see exactly how many samples are linked to the AI
- Add new references anytime — the index rebuilds automatically

### 🏢 Brand Digital Twin
- Configure your brand name, bio, website, and voice traits
- Gemma extracts tone, style patterns, and focus clusters from your content
- Every generation is grounded in your unique brand personality

### 🖥️ Laptop Bridge (Optional)
- Local Node.js helper service for heavy processing offload
- Image generation with base64 self-contained payloads
- Caption formatting with advanced copy enrichment
- Auto-fallback: if the bridge is offline, everything still works client-side

---

## 🏃 Quick Start

### Prerequisites
- **Node.js 18+** and **npm**
- **Chrome 121+** (for WebGPU support)
- A Gemma 4 `.task` model file ([download from Google AI](https://ai.google.dev/gemma))

### 1. Install & Run the Web App

```bash
cd brandforge
npm install
npm run dev
```

Open **https://localhost:5173** in Chrome.

> ⚠️ WebGPU requires HTTPS. The dev server auto-generates certificates. Accept the browser security warning to proceed.

### 2. Load the AI Model

1. Navigate to the **Setup** tab
2. Either drag & drop your `.task` file or click **"Load Model"** with the default path
3. Wait for GPU shader compilation (takes ~10-15 seconds on first load)
4. The green "Ready" badge confirms Gemma is live on your device

### 3. (Optional) Start the Laptop Bridge

```bash
cd brandforge/laptop-helper
npm install
node index.js
```

The bridge runs at `http://localhost:5005` and enhances image generation and caption formatting.

### 4. (Optional) Add OpenRouter API Key

For cloud-powered features (Gemini Flash polish, PR de-escalation):
- Set your OpenRouter API key in the app settings
- Without it, everything still works — just on-device only

---

## 📱 Demo Flow (Recommended)

1. **Setup** → Load Gemma model, verify brand profile, sync RAG corpus
2. **Trends** → Browse trending topics → tap "Jack This" on any trend
3. **Create** → Watch the autonomous pipeline generate a full content pack
4. **Inbox** → Add a test comment → tap "Gemma Reply" → watch the AI respond
5. **Dashboard** → Monitor all multi-agent activity logs in real-time

---

## 🏗️ Architecture

```
┌─────────────────────────────────────────┐
│           BrandForge PWA (React)        │
│  ┌─────────┐ ┌──────────┐ ┌─────────┐  │
│  │ Corpus  │ │ Synthesis│ │  Inbox  │  │
│  │  (RAG)  │ │ (Create) │ │ (Triage)│  │
│  └────┬────┘ └────┬─────┘ └────┬────┘  │
│       │           │            │        │
│  ┌────┴───────────┴────────────┴────┐   │
│  │     Zustand Store (4 Agents)     │   │
│  │  Brand Brain · Trend Scout       │   │
│  │  Content Creator · Community Mgr │   │
│  │  Image Generator · Caption Spec  │   │
│  └──────────────┬───────────────────┘   │
│                 │                        │
│  ┌──────────────┴───────────────────┐   │
│  │   On-Device Gemma 4 (WebGPU)    │   │
│  │   MediaPipe GenAI Runtime        │   │
│  │   384-dim Embedding Index (RAG)  │   │
│  └──────────────────────────────────┘   │
│                 │                        │
│  ┌──────────────┴───────────────────┐   │
│  │   IndexedDB (Offline Storage)    │   │
│  │   Brand · Corpus · Drafts        │   │
│  │   Comments · Logs · Trends       │   │
│  └──────────────────────────────────┘   │
└─────────────────────────────────────────┘
         │ (optional)          │ (optional)
    ┌────┴─────┐        ┌─────┴──────┐
    │ Laptop   │        │ OpenRouter │
    │ Bridge   │        │ (Gemini)   │
    │ :5005    │        │ Cloud API  │
    └──────────┘        └────────────┘
```

---

## 🛠️ Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 18 + TypeScript + Vite |
| Styling | Tailwind CSS (Material Design 3 tokens) |
| State | Zustand (multi-agent architecture) |
| On-Device AI | Google Gemma 4 via MediaPipe GenAI (WebGPU) |
| Embeddings | TensorFlow.js Universal Sentence Encoder |
| Speech | Whisper (on-device transcription) |
| Storage | IndexedDB via `idb` |
| Cloud AI | Google Gemini 2.5 Flash via OpenRouter |
| Image Gen | Pollinations AI (text-to-image) |
| Bridge | Express.js (optional laptop helper) |

---

## 📋 Project Structure

```
brandforge/
├── src/
│   ├── main.tsx              # App entry + Dashboard
│   ├── components/
│   │   └── Layout.tsx        # Bottom nav + shell
│   ├── views/
│   │   ├── Corpus.tsx        # RAG setup + model loader
│   │   ├── Synthesis.tsx     # Content creation studio
│   │   ├── Trends.tsx        # Trend scout + jack
│   │   └── Inbox.tsx         # Comment triage + auto-reply
│   ├── state/
│   │   └── store.ts          # Zustand store (6 agents)
│   └── lib/
│       ├── mediapipe.ts      # Gemma 4 WebGPU runtime
│       ├── embeddings.ts     # RAG vector engine
│       ├── openrouter.ts     # Cloud AI integration
│       ├── whisper.ts        # Speech-to-text
│       ├── db.ts             # IndexedDB manager
│       └── seed.ts           # Demo data seeder
├── laptop-helper/
│   └── index.js              # Optional bridge server
└── public/
    └── mediapipe-wasm/       # WebGPU runtime files
```

---

## 🏆 Why BrandForge?

- **Privacy-first**: Your brand data never leaves your device unless you explicitly choose cloud
- **Zero-latency**: On-device inference in ~0.1s — no API round-trips
- **Offline-capable**: Works in airplane mode, perfect for on-the-go creators
- **Multi-agent**: 6 specialized AI agents work together autonomously
- **One-tap content**: From trend → finished post pack in a single click
- **Smart inbox**: AI triages hundreds of comments, auto-replies safe ones, flags risks
- **RAG-powered**: Every generation is grounded in your actual brand voice

---

*Built with ❤️ for the iQOO Hackathon*
