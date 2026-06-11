import React, { useState } from 'react';
import { useAppStore } from '../state/store';
import { initLlmWithFile, initLlmFromUrl } from '../lib/mediapipe';
import { Cpu, Send, CheckCircle, FileCode, AlertCircle, Plus, Sparkles, Loader } from 'lucide-react';

export default function Onboarding() {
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
    llmProgress
  } = useAppStore();

  const [brandName, setBrandName] = useState(brandProfile?.name || 'Bharat Brews');
  const [brandBio, setBrandBio] = useState(brandProfile?.bio || '');
  const [brandWeb, setBrandWeb] = useState(brandProfile?.website || '');
  const [newPost, setNewPost] = useState('');
  
  // Custom weights path
  const [localModelPath, setLocalModelPath] = useState('/gemma-4-E2B-it-web.task');
  const [llmError, setLlmError] = useState('');

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveBrandProfile(brandName, brandBio, brandWeb);
  };

  const handleExtractBrandBrain = async () => {
    try {
      await analyzeBrandVoice();
    } catch (err: any) {
      console.error(err);
    }
  };

  const handleAddSample = async () => {
    if (!newPost.trim()) return;
    await addCorpusSample(newPost);
    setNewPost('');
  };

  const handleFileDrop = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setLlmStatus({ loading: true, msg: 'Inspecting upload...', progress: 10, loaded: false });
    setLlmError('');

    try {
      await initLlmWithFile(file, (msg) => {
        setLlmStatus({ msg, progress: 50 });
      });
      setLlmStatus({ loading: false, msg: 'Ready', progress: 100, loaded: true });
    } catch (err: any) {
      console.error(err);
      setLlmError(err.message || 'Error occurred during shader compilation on GPU.');
      setLlmStatus({ loading: false, loaded: false, progress: 0 });
    }
  };

  const handleLocalLoad = async () => {
    setLlmStatus({ loading: true, msg: 'Loading local task file...', progress: 0, loaded: false });
    setLlmError('');

    try {
      await initLlmFromUrl(localModelPath, (percent, msg) => {
        setLlmStatus({ progress: percent, msg });
      });
      setLlmStatus({ loading: false, msg: 'Ready', progress: 100, loaded: true });
    } catch (err: any) {
      console.error(err);
      setLlmError(err.message || 'Error loading local model or loading WebGPU.');
      setLlmStatus({ loading: false, loaded: false, progress: 0 });
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
      {/* LEFT SECTION: PROFILE & GENERAL BUILDER */}
      <div className="lg:col-span-7 space-y-6">
        
        {/* BRAND IDENTITY CARD */}
        <div className="p-6 bg-zinc-900 border border-zinc-850 rounded-2xl shadow-xl">
          <div className="flex items-center gap-3 mb-4">
            <Cpu className="h-6 w-6 text-orange-500" />
            <div>
              <h3 className="text-lg font-black tracking-wide">Digital Twin Configuration</h3>
              <p className="text-xs text-zinc-400">Define your custom D2C voice profile traits</p>
            </div>
          </div>

          <form onSubmit={handleProfileSave} className="space-y-4 font-sans">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-bold text-zinc-400 block mb-1.5 uppercase">Brand Name</label>
                <input
                  type="text"
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  className="w-full px-4 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-orange-500 placeholder-zinc-700"
                  placeholder="e.g., Bharat Brews"
                  required
                />
              </div>
              <div>
                <label className="text-xs font-bold text-zinc-400 block mb-1.5 uppercase">Website Link</label>
                <input
                  type="url"
                  value={brandWeb}
                  onChange={(e) => setBrandWeb(e.target.value)}
                  className="w-full px-4 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-orange-500 placeholder-zinc-700"
                  placeholder="https://bharatbrews.in"
                  required
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-zinc-400 block mb-1.5 uppercase">Organic Brand Bio</label>
              <textarea
                value={brandBio}
                onChange={(e) => setBrandBio(e.target.value)}
                rows={3}
                className="w-full px-4 py-3 bg-zinc-950 border border-zinc-800 rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-orange-500 placeholder-zinc-700 leading-relaxed"
                placeholder="Mention chickmagalur beans specialty roasters, Indiranagar hubs, caffeinating software programmers..."
                required
              />
            </div>

            <button
              type="submit"
              className="w-full cursor-pointer bg-zinc-800 hover:bg-zinc-750 text-white font-black py-2.5 px-4 rounded-xl text-sm transition-colors uppercase tracking-wide shadow-md"
            >
              Update Core Profile
            </button>
          </form>
        </div>

        {/* VOICE BRAIN EXTRACTION CARD */}
        <div className="p-6 bg-zinc-900 border border-zinc-850 rounded-2xl shadow-xl">
          <div className="flex justify-between items-center mb-4">
            <div>
              <h3 className="text-lg font-black tracking-wide flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-orange-500" /> Voice Extraction Engine
              </h3>
              <p className="text-xs text-zinc-400">Derives tone and styled templates using LLM Brain on-device</p>
            </div>
            
            <button
              onClick={handleExtractBrandBrain}
              disabled={!brandProfile}
              className={`px-4 py-2 font-black text-xs uppercase cursor-pointer tracking-wider rounded-xl transition-all shadow-md flex items-center gap-1.5 ${
                brandProfile 
                  ? 'bg-orange-600 hover:bg-orange-500 text-white shadow-orange-600/10' 
                  : 'bg-zinc-800 text-zinc-550 border border-zinc-850 cursor-not-allowed'
              }`}
            >
              Run On-Device Extraction
            </button>
          </div>

          {brandProfile?.voiceTraits ? (
            <div className="p-4 rounded-xl bg-zinc-950/80 border border-emerald-500/15 text-xs space-y-3 font-mono">
              <div className="flex items-center gap-1.5 text-emerald-400 font-bold uppercase">
                <CheckCircle className="h-4 w-4" /> Loaded Digital Twin Speech Matrices
              </div>
              <p><strong className="text-orange-400 text-[11px] uppercase block mb-0.5">TONE:</strong> {brandProfile.voiceTraits.tone}</p>
              <p><strong className="text-orange-400 text-[11px] uppercase block mb-0.5">STYLE:</strong> {brandProfile.voiceTraits.style}</p>
              <p><strong className="text-orange-400 text-[11px] uppercase block mb-0.5">FOCUS TOPICS:</strong> {brandProfile.voiceTraits.topics.join(', ')}</p>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-zinc-950/50 border border-zinc-850 text-xs text-center text-zinc-400 italic">
              Tap "Run On-Device Extraction" to extract tone and style traits.
            </div>
          )}
        </div>
      </div>

      {/* RIGHT SECTION: HARDWARE LLM CONFIG & CORPUS */}
      <div className="lg:col-span-5 space-y-6">
        
        {/* MODEL COMPILER DRAG BOX */}
        <div className="p-6 bg-zinc-900 border border-zinc-850 rounded-2xl shadow-xl flex flex-col justify-between">
          <div>
            <h3 className="text-lg font-black tracking-wide flex items-center gap-2">
              <Cpu className="h-5 w-5 text-orange-500" />
              On-Device Gemma4 compiler
            </h3>
            <p className="text-xs text-zinc-400 mb-4">Upload or sync model files (.task format) directly into browser memory</p>
          </div>

          <div className="space-y-4">
            {/* File upload connector */}
            <div className="border border-dashed border-zinc-800 hover:border-orange-500/55 rounded-xl p-6 text-center cursor-pointer transition-colors relative bg-zinc-950/20">
              <input
                type="file"
                accept=".task"
                onChange={handleFileDrop}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
              <FileCode className="h-10 w-10 text-zinc-550 mx-auto mb-2 animate-bounce" />
              <p className="text-xs font-bold text-slate-200">Drag & Drop your Gemma .task file here</p>
              <p className="text-[10px] text-zinc-500 mt-1">Select from computer disk. Launches instantly on local GPU.</p>
            </div>

            {/* Local file fallback */}
            <div className="pt-2 border-t border-zinc-850">
              <label className="text-[10px] font-bold text-zinc-400 block mb-1 leading-none uppercase">Or load from Local Path</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={localModelPath}
                  onChange={(e) => setLocalModelPath(e.target.value)}
                  className="flex-1 px-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-lg text-xs leading-none"
                  placeholder="/gemma-4-E2B-it-web.task"
                />
                <button
                  onClick={handleLocalLoad}
                  disabled={llmLoading}
                  className="px-3.5 py-1.5 bg-orange-600 hover:bg-orange-500 disabled:bg-zinc-800 text-xs font-bold rounded-lg cursor-pointer transition-colors"
                >
                  {llmLoading ? <Loader className="h-3 w-3 animate-spin mx-auto" /> : 'Load Model'}
                </button>
              </div>
            </div>

            {llmError && (
              <div className="p-3 bg-red-950/15 border border-red-500/15 text-[11px] text-red-400 rounded-lg flex items-start gap-2">
                <AlertCircle className="h-4 w-4 mt-0.5" />
                <span>{llmError}</span>
              </div>
            )}
          </div>
        </div>

        {/* REFERENCE CORPUS (RAG INDEXER) */}
        <div className="p-6 bg-zinc-900 border border-zinc-850 rounded-2xl shadow-xl flex flex-col justify-between">
          <div>
            <h3 className="text-lg font-black tracking-wide">On-Device Semantic RAG</h3>
            <p className="text-xs text-zinc-400 mb-4">Feed brand memory index corpus (e.g. good previous social posts)</p>
          </div>

          <div className="space-y-4">
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Paste an old high-engagement post..."
                value={newPost}
                onChange={(e) => setNewPost(e.target.value)}
                className="flex-1 px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs placeholder-zinc-700 focus:outline-none focus:ring-1 focus:ring-orange-500"
              />
              <button
                onClick={handleAddSample}
                className="px-3 py-2 bg-zinc-800 hover:bg-zinc-750 text-xs font-bold rounded-xl flex items-center gap-1 cursor-pointer"
              >
                <Plus className="h-3 w-3 text-orange-500" /> Store
              </button>
            </div>

            {/* List */}
            <div className="max-h-52 overflow-y-auto space-y-2.5 pr-1">
              {corpusList.map((item) => (
                <div key={item.id} className="p-3 bg-zinc-950/60 border border-zinc-850 rounded-xl relative group">
                  <p className="text-xs text-slate-300 leading-relaxed font-sans">{item.text}</p>
                  <span className="text-[9px] text-zinc-650 mt-1.5 block font-mono">
                    Vectorized Dimensions: {item.embedding && item.embedding.length > 0 ? '384-DIM' : 'TEXT ONLY'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}