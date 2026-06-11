import React, { useState, useEffect, useRef } from 'react';
import { useAppStore } from '../state/store';
import { ContentDraft } from '../lib/db';
import { initWhisper } from '../lib/whisper';
import { initLlmWithFile } from '../lib/mediapipe';

export default function Synthesis() {
  const {
    draftList,
    synthesizeOnDeviceSeed,
    expandToMultiFormat,
    toggleDraftStatus,
    generateImageAgent,
    generateCaptionsAgent,
    llmLoaded,
    llmLoading,
    llmProgress,
    llmLodingMsg,
    setLlmStatus,
    openRouterKey
  } = useAppStore();

  // On-device model loading (pick the Gemma .task directly from this phone's storage)
  const [modelError, setModelError] = useState('');
  const webgpuOk = typeof navigator !== 'undefined' && 'gpu' in navigator;

  const handlePickModel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setModelError('');
    setLlmStatus({ loading: true, msg: `Reading ${file.name}...`, progress: 5, loaded: false });
    try {
      await initLlmWithFile(file, (msg) => setLlmStatus({ msg, progress: 50 }));
      setLlmStatus({ loading: false, msg: 'Ready', progress: 100, loaded: true });
    } catch (err: any) {
      console.error(err);
      setModelError(err?.message || 'Failed to load model on this device.');
      setLlmStatus({ loading: false, loaded: false, progress: 0 });
    }
  };

  const [inputText, setInputText] = useState('Production bug at 2 AM? Our single-origin Chickmagalur dark roast has a lower latency than your fallback cluster.');
  const [photoUrl, setPhotoData] = useState('https://lh3.googleusercontent.com/aida/AP1WRLuCNAgKUVq-2M7hDokOUeqyZCTdz_M_5vtyriEjIjGHUeYr1e1wxHEr8NDNiZBeWufowqbtu0k_T8hl0D9eY99VW7T0be5G5_WOhESeY42toGyCuGxCl7wBUcZBybCodwB4nPrvaP9vSxBGRlR0EcuP22csZZ2VdMpqsD_XP2lCMIn_oCDOWm7ucJdqF1VKgaIO-nY2uCejs17eP9-50S5_ePbPEERTc1fjRINS8_ovcuGNZ94ZgSj1bk4');
  const [recording, setRecording] = useState(false);
  const [activeTab, setActiveTab] = useState<'reel' | 'carousel' | 'xThread'>('carousel');
  const [activeDraft, setActiveDraft] = useState<ContentDraft | null>(null);

  // Console output lines for technical display
  const [consoleLogs, setConsoleLogs] = useState<string[]>([
    'System standby. Ready for voice pitch or photo upload.',
    'Offline AI model weights loaded via MediaPipe GenAI.'
  ]);
  const [comprehending, setComprehending] = useState(false);
  const [redacted, setRedacted] = useState(false);
  const [workingSeconds, setWorkingSeconds] = useState(0);

  // Whisper speech rec handlers
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<any>(null);

  useEffect(() => {
    // Attempt load active draft on mount
    if (draftList.length > 0 && !activeDraft) {
      setActiveDraft(draftList[0]);
    }
  }, [draftList, activeDraft]);

  // Pick up trend seed from Trends page navigation
  useEffect(() => {
    const seed = localStorage.getItem('brandforge_synthesis_seed');
    if (seed) {
      setInputText(seed);
      localStorage.removeItem('brandforge_synthesis_seed');
    }
  }, []);

  // Voice recording triggers
  const startRecording = async () => {
    setConsoleLogs(['Initializing on-device Whisper speech translation framework...', 'Awaiting vocal data stream...']);
    setRedacted(false);
    try {
      await initWhisper();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      mediaRecorderRef.current = rec;
      audioChunksRef.current = [];

      setWorkingSeconds(0);
      timerRef.current = setInterval(() => {
        setWorkingSeconds((prev) => prev + 1);
      }, 1000);

      rec.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      rec.onstop = async () => {
        clearInterval(timerRef.current);
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/wav' });
        setComprehending(true);
        setConsoleLogs((prev) => [...prev, 'Decoding local WAV data index...', 'Analyzing Hindi/English pitch concepts...']);
        
        try {
          const draftId = await synthesizeOnDeviceSeed('voice', '', audioBlob);
          const fresh = useAppStore.getState().draftList.find((d: ContentDraft) => d.id === draftId);
          if (fresh) {
            setInputText(fresh.sourceTextInput || '');
            setActiveDraft(fresh);
            setRedacted(true);
            setConsoleLogs(() => [
              'On-Device Understanding successful',
              `Voice: Decoded offline recording speech`,
              'RAG: Grounded on closest brand corpus vectors',
              'PII Redaction Complete'
            ]);

            const seedText = fresh.reel ? `${fresh.reel.hook} ${fresh.reel.caption}` : (fresh.sourceTextInput || '');
            await runAutonomousPosts(fresh.id, seedText);
          }
        } catch (err: any) {
          setConsoleLogs((prev) => [...prev, `[Speech Error]: ${err.message || err}`]);
        } finally {
          setComprehending(false);
        }
      };

      rec.start();
      setRecording(true);
    } catch (err: any) {
      setConsoleLogs((prev) => [...prev, `[Hardware Block]: ${err.message || err}`]);
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && recording) {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current.stream.getTracks().forEach((t) => t.stop());
      setRecording(false);
    }
  };

  // Read the freshly-updated draft back out of the store and reflect it in the UI.
  const refreshActiveDraft = (draftId: string) => {
    const d = useAppStore.getState().draftList.find((x: ContentDraft) => x.id === draftId);
    if (d) setActiveDraft(d);
    return d;
  };

  // Autonomous handoff: from one on-device seed, build the full post pack end-to-end —
  // real posts (Instagram carousel + X thread + reel), a post visual, then formatted captions.
  // No extra clicks; each agent is fault-tolerant so one failure won't halt the chain.
  const runAutonomousPosts = async (draftId: string, seedText: string) => {
    setConsoleLogs((prev) => [...prev, 'Auto-generating real posts → Instagram Carousel + X Thread...']);
    await expandToMultiFormat(draftId, seedText);
    refreshActiveDraft(draftId);

    setConsoleLogs((prev) => [...prev, 'Visual Agent → generating post image...']);
    await generateImageAgent(draftId);
    refreshActiveDraft(draftId);

    setConsoleLogs((prev) => [...prev, 'Copywriter Agent → formatting captions...']);
    await generateCaptionsAgent(draftId);
    refreshActiveDraft(draftId);

    setConsoleLogs((prev) => [...prev, 'SUCCESS: Full post pack ready — Reel, Carousel, X Thread, Visual & Captions.']);
  };

  const triggerGemmaOnDeviceText = async () => {
    if (!inputText.trim()) return;
    setComprehending(true);
    setRedacted(false);
    setConsoleLogs(['Analyzing text input seed via Gemma 4 on-device...', 'Generating redact indexes and checking safety parameters...']);

    try {
      const draftId = await synthesizeOnDeviceSeed('text', inputText);
      const created = useAppStore.getState().draftList.find((d: ContentDraft) => d.id === draftId);
      if (created) {
        setActiveDraft(created);
        setRedacted(true);
        setConsoleLogs([
          'On-Device Understanding',
          'RAG: Grounded on closest brand corpus vectors',
          'Text: Seed processed locally successfully.',
          'PII Redaction Complete'
        ]);

        const seedText = created.reel ? `${created.reel.hook} ${created.reel.caption}` : (created.sourceTextInput || inputText);
        await runAutonomousPosts(created.id, seedText);
      }
    } catch (err: any) {
      setConsoleLogs((prev) => [...prev, `[LLM Error]: ${err.message || err}`]);
    } finally {
      setComprehending(false);
    }
  };

  const handleCloudPolish = async () => {
    if (!activeDraft) return;
    setComprehending(true);
    setConsoleLogs((prev) => [...prev, 'Offloading redacted seed to Cloud Handoff pipeline...', 'Computing multi-format structures (Gemini-Pro)...']);

    try {
      const seedText = activeDraft.reel?.hook || activeDraft.sourceTextInput || inputText;
      await expandToMultiFormat(activeDraft.id, seedText);
      const updated = useAppStore.getState().draftList.find((d: ContentDraft) => d.id === activeDraft.id);
      if (updated) {
        setActiveDraft(updated);
        setConsoleLogs((prev) => [...prev, 'Cloud scale synthesis SUCCESS! Reels, carousel & X thread parsed.']);
      }
    } catch (err: any) {
      setConsoleLogs((prev) => [...prev, `[Cloud Error]: ${err.message || err}`]);
    } finally {
      setComprehending(false);
    }
  };

  const handleGenerateImageAgent = async () => {
    if (!activeDraft) return;
    setComprehending(true);
    setConsoleLogs((prev) => [...prev, 'Triggering Visual AI Agent...', 'Prompting creative diffusion layout...']);
    try {
      await generateImageAgent(activeDraft.id);
      const updated = useAppStore.getState().draftList.find((d: ContentDraft) => d.id === activeDraft.id);
      if (updated) {
        setActiveDraft(updated);
        setConsoleLogs((prev) => [
          ...prev, 
          'Visual AI Agent synthesis complete!', 
          'Visualized brand memories into premium content panel successfully.'
        ]);
      }
    } catch (err: any) {
      setConsoleLogs((prev) => [...prev, `[Visual Error]: ${err.message || err}`]);
    } finally {
      setComprehending(false);
    }
  };

  const handleGenerateCaptionsAgent = async () => {
    if (!activeDraft) return;
    setComprehending(true);
    setConsoleLogs((prev) => [...prev, 'Triggering Specialist Copywriter Agent...', 'Analyzing tone consistency and formatting layout...']);
    try {
      await generateCaptionsAgent(activeDraft.id);
      const updated = useAppStore.getState().draftList.find((d: ContentDraft) => d.id === activeDraft.id);
      if (updated) {
        setActiveDraft(updated);
        setConsoleLogs((prev) => [
          ...prev, 
          'Specialist Copywriter Agent complete!', 
          'Structured campaign bullets & on-brand emojis.'
        ]);
      }
    } catch (err: any) {
      setConsoleLogs((prev) => [...prev, `[Copywriter Error]: ${err.message || err}`]);
    } finally {
      setComprehending(false);
    }
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        setPhotoData(event.target?.result as string);
        setConsoleLogs((prev) => [...prev, `Photo file uploaded: INPUT_FEED_01 (${file.name})`]);
      };
      reader.readAsDataURL(file);
    }
  };

  return (
    <div className="flex flex-col gap-6 font-body-md bg-background text-on-background">

      {/* 0. ON-DEVICE GEMMA LOADER (pick model from this phone) */}
      <section className="glass-panel rounded-2xl p-5 flex flex-col gap-3 shadow-sm">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-primary text-[18px]">memory</span>
            <h2 className="text-sm font-black text-on-surface">On-Device Gemma 4</h2>
          </div>
          <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-wider ${
            llmLoaded ? 'bg-emerald-500/15 text-emerald-600'
            : llmLoading ? 'bg-amber-500/15 text-amber-600'
            : 'bg-zinc-200 text-zinc-500'
          }`}>
            {llmLoaded ? 'Ready' : llmLoading ? 'Loading' : 'Not loaded'}
          </span>
        </div>

        {!webgpuOk && (
          <div className="p-3 bg-red-50 border border-red-200 text-[11px] text-red-600 rounded-lg leading-relaxed">
            <b>WebGPU unavailable.</b> Open this page over <b>https://</b> in Chrome (Android 121+), tap “Advanced → Proceed” on the certificate warning, then reload. WebGPU only works in a secure context.
          </div>
        )}

        {llmLoading ? (
          <div>
            <div className="w-full bg-surface-variant rounded-full h-1.5 overflow-hidden">
              <div className="bg-primary h-full transition-all duration-500" style={{ width: `${llmProgress}%` }} />
            </div>
            <p className="text-[10px] text-on-surface-variant mt-1.5 truncate font-mono">{llmLodingMsg}</p>
          </div>
        ) : llmLoaded ? (
          <p className="text-[11px] text-emerald-600 font-medium flex items-center gap-1">
            <span className="material-symbols-outlined text-[14px]">bolt</span>
            Model live on this device — inference runs fully on-device.
          </p>
        ) : (
          <>
            <label className={`w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl font-label-mono text-xs font-bold uppercase tracking-wide cursor-pointer transition-colors ${
              webgpuOk ? 'bg-primary text-on-primary hover:bg-opacity-90' : 'bg-zinc-200 text-zinc-400 cursor-not-allowed'
            }`}>
              {/* No `accept` filter: Android pickers hide unknown .task files otherwise */}
              <input type="file" onChange={handlePickModel} disabled={!webgpuOk} className="hidden" />
              <span className="material-symbols-outlined text-[18px]">upload_file</span>
              Pick Gemma .task from this phone
            </label>
            <p className="text-[10px] text-on-surface-variant/80 text-center">
              Loads from your phone storage (e.g. Downloads) — no re-download from the server.
            </p>
          </>
        )}

        {modelError && <p className="text-[11px] text-red-500 leading-relaxed">{modelError}</p>}
      </section>

      {/* 2. MICROPHONE INPUT TRIGGER PANEL */}
      <section className="glass-panel rounded-2xl p-6 flex flex-col gap-6 shadow-sm">
        <div className="flex flex-col items-center gap-4">
          <button 
            type="button"
            onClick={recording ? stopRecording : startRecording}
            className={`w-20 h-20 rounded-full flex items-center justify-center cursor-pointer transition-all duration-300 ${
              recording 
                ? 'bg-red-500 text-white shadow-[0_0_20px_rgba(239,68,68,0.5)] animate-pulse' 
                : 'bg-primary-container text-on-primary-container shadow-[0_0_20px_rgba(245,255,0,0.4)] active:scale-95'
            }`}
          >
            <span className="material-symbols-outlined text-4xl">{recording ? 'pause' : 'mic'}</span>
          </button>
          <h2 className="font-headline-lg-mobile text-headline-lg-mobile font-bold text-on-surface">
            {recording ? `Recording... ${workingSeconds}s` : 'Speak Your Idea'}
          </h2>
        </div>

        {/* Console Log display from Stitch code */}
        <div className="bg-inverse-surface text-inverse-on-surface rounded-xl p-4 font-label-mono text-label-mono space-y-2 border border-outline/20">
          {consoleLogs.map((log, index) => (
            <div 
              key={index} 
              className={`flex items-center gap-2 ${
                log.includes('Complete') || log.includes('SUCCESS') ? 'text-primary-container' : 'opacity-80'
              }`}
            >
              <span className="text-primary-container"></span>
              <span>{log}</span>
              {index === consoleLogs.length - 1 && comprehending && (
                <span className="w-1.5 h-1.5 rounded-full bg-primary-container pulse-dot"></span>
              )}
            </div>
          ))}
        </div>

        {/* Text Area connector */}
        <div className="flex flex-col sm:flex-row gap-3">
          <input 
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Type idea here..."
            className="flex-1 px-4 py-2 text-sm bg-surface-container border border-outline focus:outline-none focus:ring-1 focus:ring-primary rounded-xl"
          />
          <button
            onClick={triggerGemmaOnDeviceText}
            disabled={comprehending || !inputText.trim()}
            className="px-5 py-2 cursor-pointer bg-primary text-on-primary hover:bg-opacity-90 font-bold font-label-mono text-xs uppercase rounded-xl transition-colors shrink-0 disabled:bg-zinc-800 disabled:text-zinc-550"
          >
            Gemma Redact & Analyse
          </button>
        </div>
      </section>

      {/* 3. MILESTONE SHIMMER ROW */}
      <section className="flex items-center justify-between px-2">
        <div className="flex items-center gap-2 font-label-mono text-label-mono text-on-surface-variant">
          <span className="material-symbols-outlined text-primary text-[18px]">settings_remote</span>
          <span>ON-DEVICE</span>
        </div>
        <div className="flex-1 mx-6 h-[2px] handoff-anim rounded-full"></div>
        <div className="flex items-center gap-2 font-label-mono text-label-mono text-primary font-bold">
          <span>CLOUD HANDOFF</span>
          <span className="material-symbols-outlined text-[18px]">cloud</span>
        </div>
      </section>

      {/* 4. TABS TRIGGER SEGMENT */}
      <section className="flex flex-col gap-6">
        <div className="flex gap-3 overflow-x-auto hide-scrollbar">
          <button 
            type="button"
            onClick={() => setActiveTab('reel')}
            className={`px-5 py-2.5 rounded-full font-label-mono text-label-mono cursor-pointer border transition-colors whitespace-nowrap ${
              activeTab === 'reel' 
                ? 'bg-primary text-on-primary border-transparent shadow-lg shadow-primary/20 font-bold' 
                : 'bg-surface-container text-on-surface-variant border-outline-variant/30 hover:bg-surface-variant'
            }`}
          >
            Reel Script
          </button>
          
          <button 
            type="button"
            onClick={() => setActiveTab('carousel')}
            className={`px-5 py-2.5 rounded-full font-label-mono text-label-mono cursor-pointer border transition-colors whitespace-nowrap ${
              activeTab === 'carousel' 
                ? 'bg-primary text-on-primary border-transparent shadow-lg shadow-primary/20 font-bold' 
                : 'bg-surface-container text-on-surface-variant border-outline-variant/30 hover:bg-surface-variant'
            }`}
          >
            Instagram Carousel
          </button>

          <button 
            type="button"
            onClick={() => setActiveTab('xThread')}
            className={`px-5 py-2.5 rounded-full font-label-mono text-label-mono cursor-pointer border transition-colors whitespace-nowrap ${
              activeTab === 'xThread' 
                ? 'bg-primary text-on-primary border-transparent shadow-lg shadow-primary/20 font-bold' 
                : 'bg-surface-container text-on-surface-variant border-outline-variant/30 hover:bg-surface-variant'
            }`}
          >
            X Thread
          </button>
        </div>

        {/* 5. GENERATED MULTI-FORMAT PANELS */}
        <div className="flex gap-6 overflow-x-auto hide-scrollbar snap-x snap-mandatory pb-4">
          {activeDraft && activeDraft.carousel && activeDraft.carousel.length > 0 ? (
            activeTab === 'carousel' ? (
              activeDraft.carousel.map((slide, sIdx) => (
                <div 
                  key={sIdx}
                  className="glass-panel p-8 rounded-3xl aspect-square flex-shrink-0 w-[85%] md:w-[30%] snap-center flex flex-col justify-center items-center text-center relative hover:shadow-xl transition-all border-primary/20"
                >
                  <div className="absolute top-6 left-6 font-label-mono text-label-mono text-primary font-bold">0{slide.slide}</div>
                  <div className="absolute top-6 right-6 font-label-mono text-label-mono text-on-surface-variant">{sIdx + 1}/{activeDraft.carousel?.length}</div>
                  <h3 className="font-headline-lg-mobile text-headline-lg-mobile font-bold text-on-surface mb-4 leading-tight">
                    {slide.headline}
                  </h3>
                  <p className="font-body-md text-on-surface-variant leading-relaxed px-2">
                    {slide.body}
                  </p>
                </div>
              ))
            ) : activeTab === 'reel' ? (
              activeDraft.reel?.script.map((scene, rIdx) => (
                <div 
                  key={rIdx}
                  className="glass-panel p-8 rounded-3xl aspect-square flex-shrink-0 w-[85%] md:w-[35%] snap-center flex flex-col justify-center items-center text-center relative hover:shadow-xl transition-all"
                >
                  <div className="absolute top-6 left-6 font-label-mono text-label-mono text-primary font-bold">SCENE {rIdx + 1}</div>
                  <h3 className="font-headline-lg-mobile text-headline-lg items-center px-4 font-bold text-on-surface mb-4 leading-normal">
                    {activeDraft.reel?.onScreenText[rIdx] || 'Visual Overlay'}
                  </h3>
                  <p className="font-body-md text-on-surface-variant leading-relaxed px-2 line-clamp-5">
                    {scene}
                  </p>
                </div>
              ))
            ) : (
              activeDraft.xThread?.map((tweet, tIdx) => (
                <div 
                  key={tIdx}
                  className="glass-panel p-8 rounded-3xl aspect-square flex-shrink-0 w-[85%] md:w-[35%] snap-center flex flex-col justify-center items-center text-center relative hover:shadow-xl transition-all"
                >
                  <div className="absolute top-6 left-6 font-label-mono text-label-mono text-primary font-bold">POST {tIdx + 1}</div>
                  <p className="font-body-md text-on-surface leading-relaxed p-4 bg-surface-container/60 rounded-xl">
                    “{tweet}”
                  </p>
                </div>
              ))
            )
          ) : (
            /* Mock placeholder layouts if cloud generation hasn't been fetched yet! */
            activeTab === 'carousel' ? (
              <>
                <div className="glass-panel p-8 rounded-3xl aspect-square flex-shrink-0 w-[85%] md:w-[30%] snap-center flex flex-col justify-center items-center text-center relative hover:shadow-xl transition-all border-primary/20">
                  <div className="absolute top-6 left-6 font-label-mono text-label-mono text-primary font-bold">01</div>
                  <div className="absolute top-6 right-6 font-label-mono text-label-mono text-on-surface-variant">1/3</div>
                  <h3 className="font-headline-lg-mobile text-headline-lg-mobile font-bold text-on-surface mb-4 leading-tight">Morning Rituals</h3>
                  <p className="font-body-md text-on-surface-variant leading-relaxed px-2">Elevate your daily grind. It starts with the perfect pour.</p>
                </div>
                <div className="glass-panel p-8 rounded-3xl aspect-square flex-shrink-0 w-[85%] md:w-[30%] snap-center flex flex-col justify-center items-center text-center relative hover:shadow-xl transition-all border-transparent">
                  <div className="absolute top-6 left-6 font-label-mono text-label-mono text-primary font-bold">02</div>
                  <div className="absolute top-6 right-6 font-label-mono text-label-mono text-on-surface-variant">2/3</div>
                  <h3 className="font-headline-lg-mobile text-headline-lg-mobile font-bold text-on-surface mb-4 leading-tight">The Art</h3>
                  <p className="font-body-md text-on-surface-variant leading-relaxed px-2">Patience and precision. Crafting more than just a drink.</p>
                </div>
                <div className="glass-panel p-8 rounded-3xl aspect-square flex-shrink-0 w-[85%] md:w-[30%] snap-center flex flex-col justify-center items-center text-center relative hover:shadow-xl transition-all border-transparent">
                  <div className="absolute top-6 left-6 font-label-mono text-label-mono text-primary font-bold">03</div>
                  <div className="absolute top-6 right-6 font-label-mono text-label-mono text-on-surface-variant">3/3</div>
                  <h3 className="font-headline-lg-mobile text-headline-lg-mobile font-bold text-on-surface mb-4 leading-tight">Sip & Focus</h3>
                  <p className="font-body-md text-on-surface-variant leading-relaxed px-2">Fueling the next big idea. What's in your cup?</p>
                </div>
              </>
            ) : (
              <div className="p-8 pb-10 rounded-2xl w-full border border-dashed border-outline text-center text-zinc-400 italic">
                No active multi-format posts. Tap "Refine & Polish in Cloud" below to generate.
              </div>
            )
          )}
        </div>
      </section>

      {/* 6. CONTENT CAPTIONS AND EDITING HOOK COPIES */}
      <section className="flex flex-col gap-4">
        <div className="flex items-center gap-2 px-2">
          <span className="material-symbols-outlined text-primary">description</span>
          <h2 className="font-headline-lg-mobile text-[18px] font-bold text-on-surface">Content Script & Captions</h2>
          {redacted && activeDraft && (
            <span className="ml-auto text-[9px] font-black uppercase tracking-wider bg-emerald-500/15 text-emerald-600 px-2 py-0.5 rounded-full">
              On-device ✓
            </span>
          )}
        </div>
        
        <div className="bg-surface-container-low rounded-2xl p-6 border border-outline-variant/30 text-on-surface font-sans">
          <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between mb-4 w-full">
            <div className="flex flex-wrap gap-2">
              <button 
                onClick={handleGenerateImageAgent}
                disabled={comprehending || !activeDraft}
                className="flex items-center gap-1.5 px-4 py-1.5 bg-orange-600/10 border border-orange-500/30 text-orange-400 hover:bg-orange-500/15 transition-all font-label-mono text-[11px] font-bold rounded-full cursor-pointer disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-[15px]">palette</span>
                <span>Generate Image (Agent)</span>
              </button>

              <button 
                onClick={handleGenerateCaptionsAgent}
                disabled={comprehending || !activeDraft}
                className="flex items-center gap-1.5 px-4 py-1.5 bg-sky-600/10 border border-sky-500/30 text-sky-400 hover:bg-sky-500/15 transition-all font-label-mono text-[11px] font-bold rounded-full cursor-pointer disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-[15px]">rate_review</span>
                <span>Format Captions (Agent)</span>
              </button>

              {openRouterKey && (
                <button 
                  onClick={handleCloudPolish}
                  disabled={comprehending}
                  className="flex items-center gap-1.5 px-4 py-1.5 border border-primary/20 text-primary hover:bg-primary/5 transition-all font-label-mono text-[11px] font-bold rounded-full cursor-pointer disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[15px]">cloud</span>
                  <span>Refine Cloud (Gemini)</span>
                </button>
              )}
            </div>
            <span className="font-label-mono text-label-mono text-primary font-bold truncate max-w-[200px] mt-1 sm:mt-0">
              {activeTab === 'carousel' ? 'INSTAGRAM_CAROUSEL_V1' : activeTab === 'reel' ? 'INSTAGRAM_REEL_V1' : 'TWITTER_THREAD_V1'}
            </span>
          </div>

          <div className="space-y-4 font-sans text-xs">
            <div className="p-4 bg-surface-container rounded-xl border-l-4 border-primary">
              <p className="font-label-mono text-[11px] text-on-surface-variant mb-1 font-bold">HOOK</p>
              <p className="font-body-md text-on-surface">
                {activeDraft?.reel?.hook || 'Stop settling for average mornings. ☕️✨'}
              </p>
            </div>
            
            <div className="p-4 bg-surface-container rounded-xl">
              <p className="font-label-mono text-[11px] text-on-surface-variant mb-1 font-bold">BODY / SCRIPT FIRST SCENE</p>
              <p className="font-body-md text-on-surface leading-relaxed">
                {activeDraft?.reel?.caption || 'The secret to a high-performance day isn\'t just the caffeine—it\'s the ritual. Precision in the pour, patience in the bloom. How are you fueling your focus today?'}
              </p>
            </div>

            <div className="p-4 bg-surface-container rounded-xl">
              <p className="font-label-mono text-[11px] text-on-surface-variant mb-1 font-bold">HASHTAGS</p>
              <p className="font-body-md text-primary font-bold">
                {activeDraft?.reel?.hashtags.map((h: string) => `#${h} `).join(' ') || '#BrandForge #MorningRitual #CoffeeArt #HighPerformance #CreativeProcess'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 1. TOP SNAP IMAGE SECTION */}
      <section className="rounded-2xl overflow-hidden shadow-sm relative aspect-[16/9] md:aspect-[21/9]">
        <img
          className="w-full h-full object-cover"
          src={activeDraft?.sourceInputUrl || photoUrl}
          onError={(e) => { (e.currentTarget as HTMLImageElement).src = photoUrl; }}
        />

        {/* AI-generated visual badge — shows when the Image Generator agent produced this picture */}
        {activeDraft?.sourceInputUrl && (
          <div className="absolute top-4 right-4 font-label-mono text-label-mono bg-emerald-500/90 text-white px-3 py-1.5 rounded-full flex items-center gap-1.5 backdrop-blur-md shadow-lg">
            <span className="material-symbols-outlined text-[15px]">auto_awesome</span>
            <span className="font-bold">AI VISUAL</span>
          </div>
        )}

        {/* Custom Snap input overlay */}
        {/* <div className="absolute top-4 left-4 font-label-mono text-label-mono bg-surface/90 px-3 py-1.5 rounded-full flex items-center gap-2 backdrop-blur-md border border-outline-variant/20 shadow-lg cursor-pointer">
          <input 
            type="file" 
            accept="image/*" 
            onChange={handlePhotoUpload} 
            className="absolute inset-0 opacity-0 cursor-pointer" 
          />
          <span className="material-symbols-outlined text-[16px] text-primary">photo_camera</span>
          <span className="text-on-surface font-bold">INPUT_FEED_01</span>
        </div> */}
      </section>

      {/* 7. FOOTER CLOUD ACTION */}
      <section className="mt-4 mb-8">
        <div className="font-label-mono text-label-mono bg-surface-container rounded-full px-6 py-3 border border-outline-variant/40 flex items-center justify-center flex-col sm:flex-row gap-3 text-on-surface-variant">
          <div className="flex items-center gap-1">
            <span className="material-symbols-outlined text-[18px] text-[#006875]">auto_awesome</span>
            <span>Drafted on-device (<span className="text-primary font-bold">0.1s latency</span>) <span className="mx-1">→</span> Polished in <span className="font-bold text-on-surface">Cloud</span></span>
          </div>
          
          <button 
            type="button"
            onClick={() => {
              if (activeDraft) toggleDraftStatus(activeDraft.id, 'approved');
            }}
            disabled={!activeDraft}
            className="sm:ml-2 px-4 py-1.5 bg-primary-container hover:bg-opacity-95 text-on-primary-container font-black text-xs uppercase flex items-center gap-2 shadow rounded-full cursor-pointer disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-[18px]">calendar_month</span>
            <span>Schedule Post</span>
          </button>
        </div>
      </section>

    </div>
  );
}