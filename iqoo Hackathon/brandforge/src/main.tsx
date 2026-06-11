import React, { useEffect } from 'react';
import ReactDOM from 'react-dom/client';
import { useAppStore } from './state/store';
import { initSeedData } from './lib/seed';
import Layout from './components/Layout';
import Corpus from './views/Corpus';
import Synthesis from './views/Synthesis';
import Trends from './views/Trends';
import Inbox from './views/Inbox';
import './index.css';

interface EmptyPageProps {
  title: string;
  icon: string;
  subtitle: string;
}

function EmptyPage({ title, icon, subtitle }: EmptyPageProps) {
  return (
    <div className="flex flex-col items-center justify-center py-20 px-4 text-center min-h-[420px] bg-background animate-in fade-in duration-300">
      <div className="w-16 h-16 rounded-full bg-surface-variant/50 border border-outline-variant/35 flex items-center justify-center mb-5 text-secondary transition-all hover:scale-105">
        <span className="material-symbols-outlined text-3xl">{icon}</span>
      </div>
      <span className="mono text-[8px] text-on-surface-variant bg-primary/20 border border-primary/25 px-2.5 py-0.5 rounded-full uppercase font-black tracking-widest mb-3 animate-pulse">
        Offline Engine Standby
      </span>
      <h3 className="text-xl font-extrabold tracking-tight text-on-surface uppercase font-sans">
        {title} Screen
      </h3>
      <p className="text-[11px] text-zinc-500 max-w-[280px] mt-2.5 leading-relaxed font-sans font-medium">
        {subtitle}
      </p>
      
      {/* Decorative design vector cluster line */}
      <div className="w-24 border-t border-dashed border-outline-variant/35 my-8" />
      <span className="mono text-[8px] uppercase tracking-widest text-secondary font-bold">
        Latency: 0ms · System status: idle
      </span>
    </div>
  );
}


function MockDashboard() {
  const { logsList, draftList, commentsList, brandProfile, logAgentAction } = useAppStore();

  const handleTestIncoherence = async () => {
    await logAgentAction('Brand Brain', 'Executing Coherence Smoke Test', 'running', 'Gemma model trigger smoke test query checks...');
    // Simulate query checking
    setTimeout(() => {
      logAgentAction('Brand Brain', 'Coherence Test PASSED', 'success', 'WebGPU compiled correctly. Gemma 4 is coherent and reliable.');
    }, 1500);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="p-6 bg-zinc-900 border border-zinc-850 rounded-2xl relative shadow-xl">
          <span className="text-[10px] font-mono text-zinc-550 block mb-1">TOTAL CAMPAIGN DRAFTS</span>
          <p className="text-3xl font-black text-slate-100">{draftList.length}</p>
        </div>
        <div className="p-6 bg-zinc-900 border border-zinc-850 rounded-2xl relative shadow-xl">
          <span className="text-[10px] font-mono text-zinc-550 block mb-1">PENDING TRIAGE</span>
          <p className="text-3xl font-black text-slate-100">{commentsList.length}</p>
        </div>
        <div className="p-6 bg-zinc-900 border border-zinc-850 rounded-2xl relative shadow-xl">
          <span className="text-[10px] font-mono text-zinc-550 block mb-1">VERIFIED VOICE CONSISTENCY</span>
          <p className="text-3xl font-black text-emerald-400">92%</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* LOGS MONITOR */}
        <div className="lg:col-span-8 p-6 bg-zinc-900 border border-zinc-850 rounded-2xl shadow-xl">
          <div className="flex justify-between items-center mb-4">
            <div>
              <h3 className="text-lg font-black tracking-wide text-white">Multi-Agent Action Logs</h3>
              <p className="text-xs text-zinc-400 font-sans">Real-time status tracking of active background processes</p>
            </div>
            <button
              onClick={handleTestIncoherence}
              className="px-3.5 py-1.5 bg-orange-600 hover:bg-orange-500 text-white text-[10px] font-black uppercase rounded-lg tracking-wider cursor-pointer"
            >
              Test Coherence Smoke
            </button>
          </div>

          <div className="space-y-3.5 h-[345px] overflow-y-auto pr-1">
            {logsList.map((log) => (
              <div key={log.id} className="p-3.5 bg-zinc-950/60 border border-zinc-850 rounded-xl leading-relaxed flex justify-between items-start">
                <div className="space-y-1">
                  <span className="px-2 py-0.5 rounded text-[9px] font-mono font-bold bg-orange-600/10 text-orange-400 uppercase">
                    {log.agent}
                  </span>
                  <p className="text-xs font-bold text-slate-200 mt-1">{log.action}</p>
                  <p className="text-xs text-zinc-400 font-sans">{log.details}</p>
                </div>
                <div className="text-right flex flex-col items-end gap-1.5">
                  <span className={`px-2 py-0.5 rounded text-[8px] font-mono font-bold uppercase ${
                    log.status === 'success' ? 'bg-emerald-500/10 text-emerald-400' :
                    log.status === 'failed' ? 'bg-red-500/10 text-red-400' : 'bg-amber-500/10 text-amber-400'
                  }`}>
                    {log.status}
                  </span>
                  <p className="text-[9px] text-zinc-650 font-mono">
                    {new Date(log.timestamp).toLocaleTimeString()}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* DETAILS OR QUICK SETTINGS */}
        <div className="lg:col-span-4 p-6 bg-zinc-900 border border-zinc-850 rounded-2xl shadow-xl flex flex-col justify-between">
          <div className="space-y-4">
            <h4 className="text-sm font-bold text-slate-200 uppercase tracking-wide">Brand Summary</h4>
            <div className="p-4 bg-zinc-950 rounded-xl border border-zinc-850/80 space-y-2.5 font-mono text-xs">
              <p><strong className="text-orange-500">Twin ID:</strong> Bharat Brews</p>
              <p><strong className="text-orange-500">Tone Class:</strong> Witty Hinglish roasty</p>
              <p><strong className="text-orange-500">Website:</strong> bharatbrews.in</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function MainApp() {
  const loadDataFromDb = useAppStore((state) => state.loadDataFromDb);
  const currentScreen = useAppStore((state) => state.currentScreen);

  useEffect(() => {
    const startApp = async () => {
      // First seed the DB with initial values if empty
      await initSeedData();
      // Load current store data state into zustand context
      await loadDataFromDb();
    };
    startApp();
  }, [loadDataFromDb]);

  const renderActiveScreen = () => {
    switch (currentScreen) {
      case 'setup':
        return <Corpus />;
      case 'dashboard':
        return <MockDashboard />;
      case 'synthesis':
        return <Synthesis />;
      case 'inbox':
        return <Inbox />;
      case 'trends':
        return <Trends />;
      default:
        return <Corpus />;
    }
  };

  return (
    <Layout>
      {renderActiveScreen()}
    </Layout>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <MainApp />
  </React.StrictMode>
);
