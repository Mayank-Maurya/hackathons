"""
PadhAI — Offline oral-reading-fluency scorer (Phase-1 demo slice)
=================================================================
A child reads a known Hindi sentence aloud. We transcribe it with a LOCAL
(offline) ASR model and align the transcript to the reference text at the
word level to flag: correct / skipped / mispronounced / extra words, then
compute WCPM (words correct per minute) and a demo reading-level bucket.

This is the thin vertical slice for the hackathon video. It runs fully
OFFLINE once the model is cached -> put your laptop in airplane mode on
camera and let it keep working. That single move wins rural-ed judges.

Stack: faster-whisper (CTranslate2, CPU, int8) + difflib word alignment.
Phase-2 plan (deck): swap ASR to AI4Bharat IndicConformer on-device (Android).
"""

import io
import re
import difflib
import unicodedata
import tempfile

import streamlit as st
import soundfile as sf
from faster_whisper import WhisperModel

# ----------------------------------------------------------------------------
# Reference passages — real NIPUN / Grade-2-level Hindi lines.
# Keep them short for the demo. Add your own from a NIPUN reading card.
# ----------------------------------------------------------------------------
PASSAGES = {
    "Grade 1 — सरल": "राम के पास एक लाल गेंद है।",
    "Grade 2 — आसान": "सुबह सूरज निकलता है और चिड़िया गाती है।",
    "Grade 2 — कहानी": "छोटी मीना रोज़ स्कूल जाती है और किताब पढ़ती है।",
}

# ----------------------------------------------------------------------------
# Model loading (cached so it loads once). 'small' = good Hindi on CPU.
# Use 'medium' for higher accuracy, 'base'/'tiny' if you need more speed.
# ----------------------------------------------------------------------------
@st.cache_resource(show_spinner="Loading offline ASR model (one-time)…")
def load_model(size: str = "small"):
    # int8 keeps it fast on a laptop CPU and tiny enough to bundle.
    return WhisperModel(size, device="cpu", compute_type="int8")


# ----------------------------------------------------------------------------
# Hindi-aware tokenisation: NFC-normalise, strip punctuation + danda, split.
# ----------------------------------------------------------------------------
_PUNCT = re.compile(r"[।,.!?\"'()\-—:;]")

def tokenize(text: str):
    text = unicodedata.normalize("NFC", text)
    text = _PUNCT.sub(" ", text)
    return [t for t in text.split() if t.strip()]


# ----------------------------------------------------------------------------
# Word-level alignment of reference vs ASR hypothesis.
# Returns a per-reference-word status list + raw counts.
#   status: "correct" | "wrong" (substituted) | "skipped" (omitted)
# Extra/inserted words are counted separately (not part of the ref).
# ----------------------------------------------------------------------------
def align(reference: str, hypothesis: str):
    ref = tokenize(reference)
    hyp = tokenize(hypothesis)
    sm = difflib.SequenceMatcher(None, ref, hyp, autojunk=False)

    annotated = []           # list of (ref_word, status)
    correct = wrong = skipped = inserted = 0

    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == "equal":
            for w in ref[i1:i2]:
                annotated.append((w, "correct"))
            correct += (i2 - i1)
        elif tag == "replace":
            for w in ref[i1:i2]:
                annotated.append((w, "wrong"))
            wrong += (i2 - i1)
            inserted += max(0, (j2 - j1) - (i2 - i1))
        elif tag == "delete":          # in ref, missing from speech -> skipped
            for w in ref[i1:i2]:
                annotated.append((w, "skipped"))
            skipped += (i2 - i1)
        elif tag == "insert":          # extra words the child added
            inserted += (j2 - j1)

    return {
        "annotated": annotated,
        "ref_len": len(ref),
        "correct": correct,
        "wrong": wrong,
        "skipped": skipped,
        "inserted": inserted,
    }


# ----------------------------------------------------------------------------
# Demo reading-level heuristic. NOT validated — clearly a placeholder mapping
# from accuracy + WCPM to a bucket. In the deck, your eval plan = WCPM vs a
# human rater's score (rater agreement), not these thresholds.
# ----------------------------------------------------------------------------
def reading_level(accuracy: float, wcpm: float):
    if accuracy >= 0.9 and wcpm >= 45:
        return "Grade 2+ — on track"
    if accuracy >= 0.8 and wcpm >= 30:
        return "Grade 2 — emerging"
    if accuracy >= 0.6:
        return "Grade 1 — needs support"
    return "Pre-reading — needs intensive support"


def audio_duration_seconds(wav_path: str) -> float:
    info = sf.info(wav_path)
    return max(info.frames / float(info.samplerate), 0.001)


# ----------------------------------------------------------------------------
# UI
# ----------------------------------------------------------------------------
st.set_page_config(page_title="PadhAI", page_icon="📖", layout="centered")

st.markdown("## 📖 PadhAI")
st.caption("Sun ke samjhe — the teacher's ear for every child. Runs offline.")

with st.sidebar:
    st.markdown("### Settings")
    model_size = st.selectbox("ASR model", ["tiny", "base", "small", "medium"], index=2,
                              help="'small' = good Hindi on a laptop CPU. 'medium' = best, slower.")
    st.markdown("---")
    st.markdown("**Demo tip:** load the model once, then switch to airplane "
                "mode and keep using it. It stays fully offline.")

label = st.selectbox("1. Choose the passage the child will read:", list(PASSAGES.keys()))
reference = PASSAGES[label]
st.markdown(f"#### {reference}")

st.markdown("2. Record the child reading it aloud (or upload a clip):")
col1, col2 = st.columns(2)
with col1:
    recorded = st.audio_input("🎙️ Record")
with col2:
    uploaded = st.file_uploader("…or upload WAV/MP3/M4A", type=["wav", "mp3", "m4a", "ogg"])

audio_blob = recorded or uploaded

if audio_blob is not None and st.button("▶️ Score the reading", type="primary"):
    # Persist the audio to a temp file so soundfile + faster-whisper can read it.
    raw = audio_blob.read()
    with tempfile.NamedTemporaryFile(delete=False, suffix=".wav") as tf:
        # Re-encode to WAV via soundfile to normalise any input container.
        try:
            data, sr = sf.read(io.BytesIO(raw))
            sf.write(tf.name, data, sr)
        except Exception:
            # If soundfile can't parse (e.g. m4a), dump raw bytes and let
            # faster-whisper's ffmpeg backend handle decoding.
            tf.write(raw)
        wav_path = tf.name

    with st.spinner("Listening (offline)…"):
        model = load_model(model_size)
        segments, _info = model.transcribe(wav_path, language="hi", beam_size=1)
        hypothesis = " ".join(seg.text for seg in segments).strip()

    try:
        duration = audio_duration_seconds(wav_path)
    except Exception:
        duration = max(len(tokenize(hypothesis)) / 1.5, 1.0)  # fallback estimate

    res = align(reference, hypothesis)
    minutes = duration / 60.0
    wcpm = round(res["correct"] / minutes) if minutes > 0 else 0
    accuracy = res["correct"] / res["ref_len"] if res["ref_len"] else 0
    level = reading_level(accuracy, wcpm)

    # --- Highlighted reference (the "oh" moment) ---
    st.markdown("### Result")
    chips = []
    for w, status in res["annotated"]:
        if status == "correct":
            chips.append(f"<span style='color:#16a34a'>{w}</span>")
        elif status == "wrong":
            chips.append(f"<span style='color:#dc2626;font-weight:700;"
                         f"text-decoration:underline'>{w}</span>")
        else:  # skipped
            chips.append(f"<span style='color:#dc2626;font-weight:700;"
                         f"text-decoration:line-through'>{w}</span>")
    st.markdown(
        "<div style='font-size:1.6rem;line-height:2.4rem'>" + " ".join(chips) + "</div>",
        unsafe_allow_html=True,
    )
    st.caption("🟢 read correctly  🔴 underlined = mispronounced  🔴 struck-through = skipped")

    # --- Metrics ---
    m1, m2, m3 = st.columns(3)
    m1.metric("Accuracy", f"{accuracy*100:.0f}%")
    m2.metric("WCPM", wcpm, help="Words correct per minute")
    m3.metric("Reading level", "")
    m3.markdown(f"**{level}**")

    # --- Practice list: the words she got wrong/skipped ---
    practice = [w for w, s in res["annotated"] if s in ("wrong", "skipped")]
    if practice:
        st.markdown("#### 👉 Practice these words with the child:")
        st.markdown("  •  ".join(f"**{w}**" for w in practice[:5]))
    else:
        st.success("Clean read — move this child to the next level.")

    with st.expander("What the model heard (transcript)"):
        st.write(hypothesis or "_(empty)_")

st.markdown("---")
st.caption("Phase-1 demo slice. Phase 2: on-device AI4Bharat IndicConformer, "
           "teacher dashboard, sync-when-online, +1 regional language.")
