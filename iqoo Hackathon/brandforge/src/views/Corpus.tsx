import React, { useState, useEffect } from 'react';
import { useAppStore } from '../state/store';
import { initLlmWithFile, initLlmFromUrl } from '../lib/mediapipe';

interface ConsoleLog {
  time: string;
  text: string;
  type: 'info' | 'success' | 'warn';
}

export default function Corpus() {
  const {
    brandProfile,
    corpusList,
    saveBrandProfile,
    analyzeBrandVoice,
    addCorpusSample,
    setLlmStatus,
    llmLoaded,
    llmLoading,
    llmLodingMsg,
    llmProgress,
    embeddingsLoaded,
    embeddingsLoading,
    embeddingsMsg,
    syncRagIndex
  } = useAppStore();

  const vectorizedCount = corpusList.filter((c) => c.embedding && c.embedding.length > 0).length;

  const [brandName, setBrandName] = useState(brandProfile?.name || 'Bharat Brews');
  const [brandBio, setBrandBio] = useState(brandProfile?.bio || '');
  const [brandWeb, setBrandWeb] = useState(brandProfile?.website || '');
  const [copiedText, setCopiedText] = useState('');
  
  const [localModelPath, setLocalModelPath] = useState('/gemma-4-E2B-it-web.task');
  const [llmError, setLlmError] = useState('');
  const [isSyncing, setIsSyncing] = useState(false);

  const [consoleLogs, setConsoleLogs] = useState<ConsoleLog[]>([
    { time: '14:02:11', text: '[E2B] Analyzing database...', type: 'info' },
    { time: '14:02:11', text: 'SUCCESS: Vector database linked locally.', type: 'success' },
    { time: '14:02:12', text: 'Ready for brand voice query...', type: 'info' }
  ]);

  const addLog = (text: string, type: 'info' | 'success' | 'warn' = 'info') => {
    const now = new Date();
    const timeStr = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`;
    setConsoleLogs((prev) => [...prev, { time: timeStr, text, type }].slice(-6));
  };

  const handleSyncRag = async () => {
    addLog('Vectorizing corpus into local RAG index...', 'info');
    try {
      await syncRagIndex();
      addLog('SUCCESS: Corpus linked to Gemma via RAG vectors.', 'success');
    } catch (err: any) {
      addLog(`ERROR: RAG sync failed: ${err.message || err}`, 'warn');
    }
  };

  useEffect(() => {
    const needsIndex = corpusList.some((c) => !c.embedding || c.embedding.length === 0);
    if (needsIndex && !embeddingsLoading) {
      syncRagIndex().catch(() => {});
    }
  }, [corpusList.length]);

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSyncing(true);
    addLog(`Initiating brand profile update: "${brandName}"...`, 'info');
    await saveBrandProfile(brandName, brandBio, brandWeb);
    addLog(`SUCCESS: Brand profile weights synced.`, 'success');
    setTimeout(() => setIsSyncing(false), 800);
  };

  const handleAddTextSample = async () => {
    if (!copiedText.trim()) return;
    setIsSyncing(true);
    addLog('Generating vector token values on local GPU...', 'info');
    try {
      await addCorpusSample(copiedText);
      addLog(`SUCCESS: Vector insertion completed.`, 'success');
      setCopiedText('');
    } catch (err: any) {
      addLog(`ERROR: Vector generation failed: ${err.message || err}`, 'warn');
    } finally {
      setTimeout(() => setIsSyncing(false), 800);
    }
  };

  const handleFileDrop = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLlmStatus({ loading: true, msg: 'Inspecting upload...', progress: 10, loaded: false });
    setLlmError('');
    addLog('Inspecting local file upload...', 'info');
    try {
      await initLlmWithFile(file, (msg) => {
        setLlmStatus({ msg, progress: 50 });
        addLog(msg, 'info');
      });
      setLlmStatus({ loading: false, msg: 'Ready', progress: 100, loaded: true });
      addLog('On-device Gemma is ready! GPU shaders fully compiled.', 'success');
    } catch (err: any) {
      const errMsg = err.message || 'Error occurred during shader compilation on GPU.';
      setLlmError(errMsg);
      setLlmStatus({ loading: false, loaded: false, progress: 0 });
      addLog(`ERROR: ${errMsg}`, 'warn');
    }
  };

  const handleLocalLoad = async () => {
    setLlmStatus({ loading: true, msg: 'Loading local task file...', progress: 0, loaded: false });
    setLlmError('');
    addLog(`Streaming local task file from ${localModelPath}...`, 'info');
    try {
      await initLlmFromUrl(localModelPath, (percent, msg) => {
        setLlmStatus({ progress: percent, msg });
        if (msg) addLog(msg, 'info');
      });
      setLlmStatus({ loading: false, msg: 'Ready', progress: 100, loaded: true });
      addLog('On-device Gemma is prime & ready from local path!', 'success');
    } catch (err: any) {
      const errMsg = err.message || 'Error files fetch or loading WebGPU.';
      setLlmError(errMsg);
      setLlmStatus({ loading: false, loaded: false, progress: 0 });
      addLog(`ERROR: ${errMsg}`, 'warn');
    }
  };

  return (
    <div className="flex flex-col gap-6 font-sans">

      {/* Title */}
      <section className="bg-surface border border-outline-variant/35 rounded-2xl p-5 shadow-sm">
        <div className="mono text-[10px] text-on-surface-variant flex items-center gap-2 mb-1.5 uppercase font-medium tracking-wide">
          <span className="material-symbols-outlined text-[13px]">sensors</span>
          Setup Environment
        </div>
        <h1 className="text-3xl font-extrabold tracking-tight text-on-surface">
          {brandProfile?.name || 'Bharat Brews'}
        </h1>
        <p className="text-[11px] text-secondary mt-1 font-mono tracking-tight uppercase">
          Digital Twin RAG Corpus Engine
        </p>
      </section>

      {/* Gemma Model Loader */}
      <section className="bg-surface border border-outline-variant/35 rounded-2xl p-5 flex flex-col gap-4 shadow-sm">
        <div className="flex items-center gap-2 border-b border-outline-variant/30 pb-2 mb-1">
          <span className="material-symbols-outlined text-[18px] text-primary">memory</span>
          <h2 className="mono text-xs font-bold uppercase tracking-wider text-on-surface">On-Device Gemma</h2>
        </div>

        <div className="flex flex-col gap-3 font-sans">
          {llmLoaded ? (
            <div className="p-4 bg-emerald-500/10 border border-emerald-500/25 rounded-xl flex items-start gap-2.5">
              <span className="material-symbols-outlined text-emerald-500 text-lg mt-0.5">check_circle</span>
              <div className="leading-snug">
                <p className="text-xs font-bold text-on-surface">On-device Gemma is live &amp; shared</p>
                <p className="text-[10px] text-on-surface-variant mt-0.5">
                  Loaded once and reused across all pages — no need to load it again.
                </p>
              </div>
            </div>
          ) : (
            <>
              <div className="border border-dashed border-outline-variant/40 hover:border-primary/55 rounded-xl p-5 text-center cursor-pointer transition-colors relative bg-surface-variant/15 flex flex-col items-center justify-center">
                <input type="file" onChange={handleFileDrop} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" />
                <span className="material-symbols-outlined text-zinc-400 text-3xl mb-1.5 animate-bounce" style={{ animationDuration: '2.5s' }}>upload_file</span>
                <p className="text-xs font-bold text-on-surface">Drag & Drop your Gemma .task file here</p>
                <p className="text-[10px] text-on-surface-variant/70 mt-1 leading-tight">Launches instantly on local GPU.</p>
              </div>

              <div className="pt-2 border-t border-outline-variant/25">
                <label className="text-[10px] font-bold text-secondary uppercase block mb-1">Or load from Local Path</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={localModelPath}
                    onChange={(e) => setLocalModelPath(e.target.value)}
                    className="flex-1 px-3 py-1.5 bg-surface-variant/50 border border-outline-variant/30 text-xs rounded leading-none text-on-surface outline-none focus:ring-1 focus:ring-primary"
                    placeholder="/gemma-4-E2B-it-web.task"
                  />
                  <button
                    type="button"
                    onClick={handleLocalLoad}
                    disabled={llmLoading}
                    className="px-3.5 py-1.5 bg-primary text-black font-semibold text-xs rounded transition-colors cursor-pointer hover:bg-opacity-95 disabled:opacity-50"
                  >
                    {llmLoading ? 'Loading...' : 'Load Model'}
                  </button>
                </div>
              </div>
            </>
          )}

          {llmError && (
            <div className="p-3 bg-red-950/15 border border-red-500/15 text-[11px] text-red-500 rounded flex items-start gap-2 leading-relaxed">
              <span className="material-symbols-outlined text-red-500 text-sm mt-0.5">error</span>
              <span>{llmError}</span>
            </div>
          )}
        </div>
      </section>

      {/* Brand Profile */}
      <section className="bg-surface border border-outline-variant/35 rounded-2xl p-5 flex flex-col gap-4 shadow-sm">
        <div className="flex items-center gap-2 border-b border-outline-variant/30 pb-2 mb-1">
          <span className="material-symbols-outlined text-[18px] text-secondary">account_circle</span>
          <h2 className="mono text-xs font-bold uppercase tracking-wider text-on-surface">Brand Identity</h2>
        </div>

        <form onSubmit={handleProfileSave} className="flex flex-col gap-3 font-sans">
          <div>
            <label className="text-[10px] font-bold text-secondary uppercase block mb-1">Brand Name</label>
            <input
              type="text"
              value={brandName}
              onChange={(e) => setBrandName(e.target.value)}
              className="w-full px-3 py-2 bg-surface-variant/50 border border-outline-variant/30 text-xs rounded font-medium focus:ring-1 focus:ring-primary focus:outline-none"
              placeholder="e.g., Bharat Brews"
              required
            />
          </div>
          <div>
            <label className="text-[10px] font-bold text-secondary uppercase block mb-1">Website</label>
            <input
              type="url"
              value={brandWeb}
              onChange={(e) => setBrandWeb(e.target.value)}
              className="w-full px-3 py-2 bg-surface-variant/50 border border-outline-variant/30 text-xs rounded font-medium focus:ring-1 focus:ring-primary focus:outline-none"
              placeholder="https://bharatbrews.in"
              required
            />
          </div>
          <div>
            <label className="text-[10px] font-bold text-secondary uppercase block mb-1">Brand Bio / Persona</label>
            <textarea
              value={brandBio}
              onChange={(e) => setBrandBio(e.target.value)}
              rows={2}
              className="w-full px-3 py-2 bg-surface-variant/50 border border-outline-variant/30 text-xs rounded font-medium leading-relaxed focus:ring-1 focus:ring-primary focus:outline-none"
              placeholder="Describe your brand voice, audience, and style..."
              required
            />
          </div>
          <button
            type="submit"
            className="w-full bg-primary-container text-on-primary-container font-black py-2.5 px-4 rounded font-mono text-[11px] tracking-wider transition-all hover:scale-[1.01] active:scale-98 shadow-sm flex items-center justify-center gap-1.5 uppercase cursor-pointer"
          >
            <span className="material-symbols-outlined text-sm font-bold">save</span>
            Update Persona
          </button>
        </form>
      </section>

      {/* RAG Corpus: Paste + Vectorize + Index Status + Samples */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center gap-2 border-b border-outline-variant/35 pb-1 mb-1">
          <span className="material-symbols-outlined text-[18px] text-secondary">folder_open</span>
          <h2 className="mono text-xs font-bold uppercase tracking-wider text-on-surface">RAG Corpus</h2>
        </div>

        <div className="grid gap-3">
          {/* Paste text sample */}
          <div className="p-4 bg-surface border border-outline-variant/35 rounded-xl flex flex-col gap-2.5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="font-bold text-xs flex items-center gap-1.5 text-on-surface">
                <span className="material-symbols-outlined text-sm">content_paste</span>
                Add Reference Post
              </span>
              <span className="text-[8px] font-mono bg-surface-variant border border-outline-variant/20 px-1.5 py-0.5 rounded uppercase font-bold text-secondary">
                RAG Injection
              </span>
            </div>
            <textarea
              placeholder="Paste an old high-engagement post or brand tone reference here..."
              value={copiedText}
              onChange={(e) => setCopiedText(e.target.value)}
              rows={2}
              className="w-full text-[11px] bg-surface-variant/50 border border-outline-variant/30 rounded p-2.5 outline-none focus:ring-1 focus:ring-primary font-medium"
            />
            <button
              onClick={handleAddTextSample}
              disabled={!copiedText.trim()}
              className="px-3.5 py-2 rounded bg-zinc-900 border border-zinc-800 text-white font-mono text-[10px] font-bold tracking-wide hover:bg-zinc-800 transition-colors uppercase self-end flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <span className="material-symbols-outlined text-xs font-bold">add</span>
              Vectorize & Add
            </button>
          </div>

          {/* RAG Vector Index status */}
          <div className="p-4 bg-surface border border-outline-variant/35 rounded-xl flex items-center justify-between gap-3 shadow-sm">
            <div className="min-w-0">
              <span className="font-bold text-xs flex items-center gap-1.5 text-on-surface">
                <span className="material-symbols-outlined text-sm text-primary">hub</span>
                RAG Vector Index
              </span>
              <p className="text-[10px] text-on-surface-variant mt-1 font-mono truncate">
                {embeddingsLoading
                  ? (embeddingsMsg || 'Vectorizing corpus...')
                  : `${vectorizedCount}/${corpusList.length} samples linked to Gemma${embeddingsLoaded ? ' · model ready' : ''}`}
              </p>
            </div>
            <button
              onClick={handleSyncRag}
              disabled={embeddingsLoading}
              className="shrink-0 px-3.5 py-2 rounded bg-primary text-black font-mono text-[10px] font-bold tracking-wide uppercase hover:bg-opacity-90 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1"
            >
              <span className={`material-symbols-outlined text-xs font-bold ${embeddingsLoading ? 'animate-spin' : ''}`}>
                {embeddingsLoading ? 'progress_activity' : 'sync'}
              </span>
              {embeddingsLoading ? 'Syncing' : embeddingsLoaded ? 'Re-sync' : 'Connect RAG'}
            </button>
          </div>

          {/* Stored corpus samples */}
          {corpusList.length > 0 && (
            <div className="p-4 bg-surface border border-outline-variant/35 rounded-xl space-y-2.5">
              <span className="font-bold text-xs flex items-center gap-1.5 text-on-surface mb-1">
                <span className="material-symbols-outlined text-sm text-primary">data_array</span>
                Stored Samples ({corpusList.length})
              </span>
              <div className="max-h-[160px] overflow-y-auto space-y-2 pr-1 divide-y divide-outline-variant/10">
                {corpusList.map((item, idx) => (
                  <div key={item.id} className="pt-2 flex flex-col gap-0.5 first:pt-0">
                    <p className="text-[11px] text-on-surface-variant leading-relaxed">
                      "{item.text.substring(0, 110)}{item.text.length > 110 ? '...' : ''}"
                    </p>
                    <div className="flex justify-between items-center text-[8px] font-mono text-secondary mt-1 uppercase">
                      <span>#{corpusList.length - idx}</span>
                      <span className="text-primary font-bold">
                        {item.embedding && item.embedding.length > 0 ? '384-DIM Vector' : 'TEXT ONLY'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Console Logs */}
      <section className="bg-inverse-surface border border-outline/35 text-white/90 p-4 rounded-xl font-mono text-[9.5px] leading-normal space-y-1 shadow-inner h-[115px] flex flex-col justify-end">
        {consoleLogs.map((log, idx) => (
          <div key={idx} className="flex gap-2 font-mono">
            <span className="w-12 opacity-60 text-secondary-fixed shrink-0">{log.time}</span>
            <span className={`leading-tight truncate ${
              log.type === 'success' ? 'text-primary font-bold' :
              log.type === 'warn' ? 'text-red-400' : 'text-slate-300'
            }`}>
              {log.text}
            </span>
          </div>
        ))}
        <div className="flex gap-2 text-primary animate-pulse font-mono">
          <span className="w-12 shrink-0">_</span>
          <span>Standby...</span>
        </div>
      </section>
    </div>
  );
}
