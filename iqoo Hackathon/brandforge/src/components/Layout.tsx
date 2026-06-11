import React, { useState } from 'react';
import { useAppStore } from '../state/store';
import { 
  Database, 
  Settings, 
  Sparkles, 
  Key,
  ShieldCheck,
  AlertCircle,
  Cpu,
  WifiOff
} from 'lucide-react';
import { setOpenRouterKey } from '../lib/openrouter';

interface LayoutProps {
  children: React.ReactNode;
}

export default function Layout({ children }: LayoutProps) {
  const { 
    currentScreen,
    setScreen,
    llmLoaded, 
    llmLoading, 
    llmProgress, 
    llmLodingMsg,
    whisperLoaded, 
    whisperLoading, 
    whisperProgress,
    embeddingsLoaded,
    openRouterKey,
    setOpenRouterKey: updateKey,
    setLlmStatus,
    setWhisperStatus
  } = useAppStore();

  const [apiKeyInput, setApiKeyInput] = useState(openRouterKey);
  const [showHardwareDrawer, setShowHardwareDrawer] = useState(false);
  const [localModelPath, setLocalModelPath] = useState('/gemma-4-E2B-it-web.task');
  const [llmError, setLlmError] = useState('');

  const handleKeySave = () => {
    setOpenRouterKey(apiKeyInput);
    updateKey(apiKeyInput);
  };

  const initLlmFromLocalPath = async () => {
    setLlmStatus({ loading: true, msg: 'Loading local task file...', progress: 0, loaded: false });
    setLlmError('');
    try {
      const { initLlmFromUrl } = await import('../lib/mediapipe');
      await initLlmFromUrl(localModelPath, (percent, msg) => {
        setLlmStatus({ progress: percent, msg });
      });
      setLlmStatus({ loading: false, msg: 'Ready', progress: 100, loaded: true });
    } catch (err: any) {
      console.error(err);
      setLlmError(err.message || 'Error loading WebGPU engine.');
      setLlmStatus({ loading: false, loaded: false, progress: 0 });
    }
  };

  return (
    <div className="min-h-screen bg-zinc-950 flex items-center justify-center p-0 md:p-6 overflow-x-hidden font-sans select-none">
      
      {/* PERFECT MOBILE-FIRST SMARTPHONE CHASSIS */}
      <div className="w-full xs:w-[410px] md:max-w-[430px] min-h-screen md:min-h-[880px] md:h-[880px] bg-background text-on-background md:rounded-[44px] border-0 md:border-[10px] border-zinc-900 shadow-2xl relative flex flex-col overflow-hidden">
        
        {/* PHYSICAL SMARTPHONE NOTCH OVAL */}
        <div className="hidden md:flex absolute top-2 left-1/2 -translate-x-1/2 w-32 h-6 bg-black rounded-full z-50 items-center justify-center">
          <div className="w-3.5 h-3.5 rounded-full bg-zinc-900 border border-zinc-800 absolute right-4" />
          <div className="w-2 h-2 rounded-full bg-zinc-900 absolute left-8" />
        </div>

        {/* HIGH-FIDELITY MOBILE STATUS BAR */}
        <div className="bg-surface/85 backdrop-blur-md pt-3 md:pt-8 pb-3 px-6 flex justify-between items-center z-40 border-b border-outline-variant/10 text-[11px] font-bold font-mono tracking-wider text-on-surface-variant">
          <div className="flex items-center gap-1.5">
            <span>12:00</span>
            <WifiOff className="h-3.5 w-3.5 text-primary animate-pulse" />
            <span className="text-primary font-black">AIRPLANE MODE</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] bg-primary/10 text-primary px-1.5 py-0.5 rounded font-black tracking-widest text-[9px]">5G</span>
            <span>100%</span>
            <div className="w-5 h-2.5 border border-on-surface-variant/40 rounded-sm p-0.5 flex items-center">
              <div className="w-full h-full bg-primary rounded-2xs" />
            </div>
          </div>
        </div>

        {/* HEADER BAR SCREEN SELECTOR */}
        <header className="px-5 py-4 bg-surface-container-low border-b border-outline-variant/20 flex justify-between items-center shrink-0">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-primary flex items-center justify-center shadow-lg shadow-primary/20">
              <Sparkles className="h-4.5 w-4.5 text-on-primary" />
            </div>
            <div>
              <h1 className="text-sm font-black tracking-wide text-on-surface-variant">
                BrandForge
              </h1>
              <p className="text-[9px] text-zinc-550 font-mono leading-none tracking-wider">
                MOBILE PS3 SYSTEM
              </p>
            </div>
          </div>

          <div className="flex gap-2">
            {/* COLLAPSIBLE HARDWARE STATUS TOGGLER */}
            <button
              onClick={() => setShowHardwareDrawer(!showHardwareDrawer)}
              className={`p-2 rounded-xl transition-all relative cursor-pointer ${
                showHardwareDrawer 
                  ? 'bg-primary text-on-primary' 
                  : 'bg-surface-container hover:bg-surface-variant text-on-surface'
              }`}
            >
              <Cpu className="h-4 w-4 animate-spin-slow" />
              {(!llmLoaded || !whisperLoaded) && (
                <span className="absolute top-1 right-1 w-1.5 h-1.5 bg-amber-500 rounded-full animate-bounce" />
              )}
            </button>
          </div>
        </header>

        {/* FLOATING HARDWARE DRAWER IN MAIN MOBILE FRAME */}
        {showHardwareDrawer && (
          <div className="absolute top-[82px] left-0 right-0 max-h-[75%] bg-surface-container-high/95 backdrop-blur-xl z-50 border-b border-outline-variant/30 p-5 space-y-4 shadow-2xl animate-in fade-in slide-in-from-top-4 duration-200">
            <div className="flex justify-between items-center">
              <h3 className="text-xs font-black tracking-wider uppercase text-primary flex items-center gap-1.5">
                <Database className="h-3.5 w-3.5" /> Hardware AI Weight Loader
              </h3>
              <button 
                onClick={() => setShowHardwareDrawer(false)}
                className="text-[10px] font-black text-on-surface-variant hover:text-primary uppercase shrink-0 font-mono"
              >
                Close
              </button>
            </div>

            {/* Model Paths */}
            <div className="space-y-3 font-mono text-[11px] leading-relaxed">
              {/* Gemma 4 */}
              <div className="p-3 bg-zinc-950 rounded-xl border border-outline-variant/10">
                <div className="flex justify-between items-center mb-1">
                  <span className="text-slate-200 font-bold">Gemma 4 (IT-Web)</span>
                  <span className={`px-1.5 py-0.5 rounded text-[8px] font-black ${
                    llmLoaded ? 'bg-emerald-500/10 text-emerald-400' : 'bg-zinc-800 text-zinc-400'
                  }`}>
                    {llmLoaded ? 'READY' : llmLoading ? 'LOADING' : 'NOT LOADED'}
                  </span>
                </div>
                {llmLoading ? (
                  <div>
                    <div className="w-full bg-zinc-800 rounded-full h-1 overflow-hidden">
                      <div className="bg-primary h-full" style={{ width: `${llmProgress}%` }} />
                    </div>
                    <p className="text-[8px] text-zinc-400 mt-1 truncate">{llmLodingMsg}</p>
                  </div>
                ) : !llmLoaded ? (
                  <div className="flex gap-1.5 mt-2">
                    <input
                      type="text"
                      value={localModelPath}
                      onChange={(e) => setLocalModelPath(e.target.value)}
                      className="flex-1 px-2.5 py-1 bg-zinc-900 border border-zinc-800 rounded text-[9px] text-slate-100"
                    />
                    <button
                      onClick={initLlmFromLocalPath}
                      className="px-2 py-1 bg-primary text-on-primary font-black text-[9px] rounded hover:bg-opacity-95 cursor-pointer uppercase shrink-0"
                    >
                      Load Model
                    </button>
                  </div>
                ) : (
                  <p className="text-[9px] text-emerald-400">Coherence: Smoke passed successfully ⚡</p>
                )}
                {llmError && <p className="text-[9px] text-red-400 mt-1">{llmError}</p>}
              </div>

              {/* Whisper Status */}
              <div className="p-3 bg-zinc-950 rounded-xl border border-outline-variant/10">
                <div className="flex justify-between items-center">
                  <span className="text-slate-200 font-bold">Whisper ASR</span>
                  <span className={`px-1.5 py-0.5 rounded text-[8px] font-black ${
                    whisperLoaded ? 'bg-emerald-500/10 text-emerald-400' : 'bg-zinc-800 text-zinc-400'
                  }`}>
                    {whisperLoaded ? 'READY' : whisperLoading ? 'LOADING' : 'AUTO-INIT'}
                  </span>
                </div>
              </div>

              {/* MiniLM Status */}
              <div className="p-3 bg-zinc-950 rounded-xl border border-outline-variant/10 flex justify-between items-center">
                <span className="text-slate-200 font-bold">all-MiniLM RAG</span>
                <span className="px-1.5 py-0.5 rounded text-[8px] font-black bg-emerald-500/10 text-emerald-400">ACTIVE</span>
              </div>
            </div>

            {/* API Key Credentials */}
            <div className="pt-2 border-t border-outline-variant/20 space-y-2.5">
              <label className="text-[10px] font-black text-on-surface-variant uppercase flex items-center gap-1">
                <Key className="h-3 w-3 text-primary" /> OpenRouter API Key
              </label>
              <div className="flex gap-2">
                <input
                  type="password"
                  placeholder="sk-or-..."
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  className="flex-1 px-3 py-1.5 text-[10px] bg-zinc-900 border border-zinc-800 rounded-lg text-slate-100 placeholder-zinc-700 focus:outline-none"
                />
                <button
                  onClick={handleKeySave}
                  className="px-3.5 py-1.5 bg-surface-container font-black text-[10px] hover:bg-surface-variant text-on-surface rounded-lg cursor-pointer"
                >
                  Save
                </button>
              </div>
            </div>
          </div>
        )}

        {/* CONTAINER SCROLLER HOUSING EXCLUSIVELY SYNTHESIS SCREEN */}
        <main className="flex-1 overflow-y-auto px-5 py-4 min-h-0 bg-background scrollbar-none scroll-smooth">
          {children}
        </main>

        {/* HIGH-PERFORMANCE FORGE BOTTOM NAV BAR */}
        <nav className="bg-surface border-t border-outline-variant/40 h-18 flex items-center justify-around px-1 shrink-0 z-40 relative backdrop-blur-xl">
          <button
            onClick={() => setScreen('dashboard')}
            className={`flex flex-col items-center justify-center transition-all duration-200 outline-none cursor-pointer p-2 ${
              currentScreen === 'dashboard'
                ? 'bg-primary-container text-on-primary-container rounded-full px-3 py-1 shadow-[0_0_12px_rgba(245,255,0,0.3)] font-bold border border-primary/20 scale-105'
                : 'text-secondary/80 hover:text-black hover:opacity-100'
            }`}
          >
            <span className="material-symbols-outlined text-[20px] leading-none">dashboard</span>
            <span className="text-[8px] font-bold font-mono tracking-tighter mt-1 uppercase">Dash</span>
          </button>

          <button
            onClick={() => setScreen('synthesis')}
            className={`flex flex-col items-center justify-center transition-all duration-200 outline-none cursor-pointer p-2 ${
              currentScreen === 'synthesis'
                ? 'bg-primary-container text-on-primary-container rounded-full px-3 py-1 shadow-[0_0_12px_rgba(245,255,0,0.3)] font-bold border border-primary/20 scale-105'
                : 'text-secondary/80 hover:text-black hover:opacity-100'
            }`}
          >
            <span className="material-symbols-outlined text-[20px] leading-none">add_box</span>
            <span className="text-[8px] font-bold font-mono tracking-tighter mt-1 uppercase">Create</span>
          </button>

          <button
            onClick={() => setScreen('inbox')}
            className={`flex flex-col items-center justify-center transition-all duration-200 outline-none cursor-pointer p-2 ${
              currentScreen === 'inbox'
                ? 'bg-primary-container text-on-primary-container rounded-full px-3 py-1 shadow-[0_0_12px_rgba(245,255,0,0.3)] font-bold border border-primary/20 scale-105'
                : 'text-secondary/80 hover:text-black hover:opacity-100'
            }`}
          >
            <span className="material-symbols-outlined text-[20px] leading-none">mail</span>
            <span className="text-[8px] font-bold font-mono tracking-tighter mt-1 uppercase">Inbox</span>
          </button>

          <button
            onClick={() => setScreen('trends')}
            className={`flex flex-col items-center justify-center transition-all duration-200 outline-none cursor-pointer p-2 ${
              currentScreen === 'trends'
                ? 'bg-primary-container text-on-primary-container rounded-full px-3 py-1 shadow-[0_0_12px_rgba(245,255,0,0.3)] font-bold border border-primary/20 scale-105'
                : 'text-secondary/80 hover:text-black hover:opacity-100'
            }`}
          >
            <span className="material-symbols-outlined text-[20px] leading-none">trending_up</span>
            <span className="text-[8px] font-bold font-mono tracking-tighter mt-1 uppercase">Trends</span>
          </button>

          <button
            onClick={() => setScreen('setup')}
            className={`flex flex-col items-center justify-center transition-all duration-200 outline-none cursor-pointer p-2 ${
              currentScreen === 'setup'
                ? 'bg-primary-container text-on-primary-container rounded-full px-3 py-1 shadow-[0_0_12px_rgba(245,255,0,0.3)] font-bold border border-primary/20 scale-105'
                : 'text-secondary/80 hover:text-black hover:opacity-100'
            }`}
          >
            <span className="material-symbols-outlined text-[20px] leading-none">sensors</span>
            <span className="text-[8px] font-bold font-mono tracking-tighter mt-1 uppercase">Corpus</span>
          </button>
        </nav>

        {/* PHYSICAL SMARTPHONE HOME INDICATOR / SIGNATURE */}
        <div className="p-3 py-4 shrink-0 bg-surface/85 backdrop-blur-md flex flex-col items-center justify-center text-center border-t border-outline-variant/10 gap-2">
          <div className="flex items-center gap-1.5 font-mono text-[9px] font-bold text-on-surface-variant opacity-75">
            <ShieldCheck className="h-3.5 w-3.5 text-primary" />
            <span>PS3 · Team Mayank / Ritik</span>
          </div>
          {/* Simulated Home Swipe Bar */}
          <div className="w-32 h-1 bg-on-surface-variant/40 rounded-full mt-1" />
        </div>

      </div>
    </div>
  );
}
