# PadhAI — Phase-1 demo slice

Offline oral-reading-fluency scorer. Child reads a Hindi sentence aloud →
local ASR transcribes → word-level alignment flags correct / mispronounced /
skipped words → WCPM + reading level + "practice these words".

## Run (5 minutes)

```bash
cd padhai
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
# ffmpeg is needed only for mp3/m4a decoding (wav works without it):
#   mac:   brew install ffmpeg
#   linux: sudo apt install ffmpeg
streamlit run app.py
```

First run downloads the ASR model once (~480MB for `small`). **After that it
runs fully offline** — that's the airplane-mode demo.

## Demo-night checklist (do this BEFORE you record)

1. Run it once with internet ON so the model caches. Then **turn wifi OFF.**
2. Pick the "Grade 2 — कहानी" passage.
3. Record one clean read (all correct) → show the green + the "clean read" message.
4. Record one read where you deliberately **skip one word and fumble another**
   → show the red strike-through + underline + the practice list. THIS is the
   "oh" moment. Design the 30-sec clip around it.
5. Keep a screen-recording of a good run as a fallback in case the mic fails live.

## What to say on camera (the AI-necessity line — worth 25%)

> "There is no template or rule that can tell you whether a child can *read*.
> You have to *listen*. That requires speech recognition — and it has to work
> offline, in Hindi, on the cheap phone the teacher already has. That's PadhAI."

## Phase-2 (put in the deck, don't build tonight)

- Swap ASR to **AI4Bharat IndicConformer**, quantised, **on-device Android**.
- Teacher dashboard: whole-class view, who's stuck on what, progress over weeks.
- Sync-when-online; +1 regional language; align reading levels to NIPUN benchmarks.
- Eval plan: WCPM/flagging vs human-rater scores → report rater agreement.

## Honest caveats (say these before a judge does — it builds trust)

- The reading-level buckets here are a **demo heuristic**, not validated. The
  real metric is WCPM + agreement with a human rater.
- Child speech ASR is genuinely hard; `small` Whisper is a Phase-1 stand-in.
  Phase 2 is where the on-device Indic model + accuracy work happens.
