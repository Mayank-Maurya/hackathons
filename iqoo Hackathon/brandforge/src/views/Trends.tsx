import React, { useEffect, useState } from 'react';
import { useAppStore } from '../state/store';

const TREND_POOL = [
  { id: 't1', title: 'Late-night coding sprint filter coffee runs', category: 'Dev Culture', popularity: 94, source: 'LinkedIn India' },
  { id: 't2', title: 'Why cold brews beat high-stress standup meetings', category: 'Corporate Satire', popularity: 88, source: 'X / Twitter' },
  { id: 't3', title: 'Monsoon season dark roast pairings in Bengaluru', category: 'Lifestyle', popularity: 91, source: 'Instagram' },
  { id: 't4', title: 'Zero-sugar energy alternative: black coffee shots', category: 'Fitness', popularity: 76, source: 'Youtube Shorts' },
  { id: 't5', title: 'Founders swear by this morning coffee ritual before pitching VCs', category: 'Startup Life', popularity: 92, source: 'X / Twitter' },
  { id: 't6', title: 'South Indian filter kaapi is the new oat latte - gen Z approves', category: 'Food Trends', popularity: 89, source: 'Instagram Reels' },
  { id: 't7', title: 'Work-from-home desk setups with pour-over stations trending', category: 'Remote Work', popularity: 85, source: 'Pinterest India' },
  { id: 't8', title: 'Devanahalli to Koramangala: Bengalurus specialty coffee map', category: 'Local Discovery', popularity: 78, source: 'Google Trends' },
  { id: 't9', title: '"Chai vs Coffee" debate reignites after viral LinkedIn post', category: 'Viral Debate', popularity: 96, source: 'LinkedIn India' },
  { id: 't10', title: 'Micro-roasters disrupting Starbucks India with ₹80 single-origin cups', category: 'D2C Movement', popularity: 87, source: 'Economic Times' },
];

export default function Trends() {
  const {
    synthesizeOnDeviceSeed,
    setScreen,
    logAgentAction,
    brandProfile,
  } = useAppStore();

  const [trends] = useState(TREND_POOL);
  const [jackingId, setJackingId] = useState<string | null>(null);

  const handleJackTrend = async (trend: typeof TREND_POOL[0]) => {
    setJackingId(trend.id);

    await logAgentAction(
      'Trend Scout',
      'Jacking trend into content pipeline',
      'running',
      `Seeding "${trend.title}" into on-device Gemma content creator...`
    );

    try {
      // Create a rich prompt seed from the trend
      const seedText = `Trending topic: "${trend.title}" (${trend.category}, ${trend.source}, ${trend.popularity}% popularity). Write a brand post for ${brandProfile?.name || 'our D2C coffee brand'} that rides this trend with our signature voice.`;

      // Store the seed so Synthesis page picks it up
      localStorage.setItem('brandforge_synthesis_seed', seedText);

      // Also directly create the draft via the content creator agent
      const draftId = await synthesizeOnDeviceSeed('text', seedText);

      await logAgentAction(
        'Trend Scout',
        'Trend jacked successfully',
        'success',
        `Draft created from trend "${trend.title.substring(0, 40)}..." → navigating to Create`
      );

      // Navigate to synthesis / create page
      setScreen('synthesis');
    } catch (err: any) {
      await logAgentAction(
        'Trend Scout',
        'Trend jack failed',
        'failed',
        `Error: ${err.message || err}`
      );
    } finally {
      setJackingId(null);
    }
  };

  return (
    <div className="flex flex-col gap-5 font-body-md bg-background text-on-background">

      {/* Header */}
      <section className="glass-panel rounded-2xl p-5 shadow-sm">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2.5">
            <span className="material-symbols-outlined text-primary text-[22px]">trending_up</span>
            <h2 className="text-[17px] font-black text-on-surface tracking-tight">Trend Scout</h2>
          </div>
          <span className="px-2.5 py-1 rounded-full text-[9px] font-black uppercase tracking-wider bg-orange-500/15 text-orange-400">
            {trends.length} Active
          </span>
        </div>
        <p className="text-[11px] text-on-surface-variant leading-relaxed">
          Live social trends from Indian networks. Tap <strong className="text-primary">"Jack This"</strong> to instantly create on-brand content from any trend using on-device Gemma.
        </p>
      </section>

      {/* Trend Cards */}
      <section className="flex flex-col gap-3">
        {trends.map((trend) => {
          const isJacking = jackingId === trend.id;
          return (
            <div
              key={trend.id}
              className="glass-panel rounded-2xl overflow-hidden border border-outline-variant/30 transition-all hover:border-primary/20"
            >
              <div className="flex items-start justify-between p-4 gap-3">
                {/* Left: Trend info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1.5">
                    <span className="px-2 py-0.5 rounded-full text-[8px] font-bold uppercase tracking-wider bg-surface-container border border-outline-variant/30 text-on-surface-variant">
                      {trend.category}
                    </span>
                    <span className="text-[8px] font-mono text-on-surface-variant">
                      {trend.source}
                    </span>
                  </div>

                  <p className="text-[13px] font-bold text-on-surface leading-snug">
                    {trend.title}
                  </p>

                  {/* Popularity bar */}
                  <div className="flex items-center gap-2 mt-2.5">
                    <div className="flex-1 h-1 bg-surface-variant rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          trend.popularity > 90 ? 'bg-emerald-400' :
                          trend.popularity > 80 ? 'bg-primary' : 'bg-amber-400'
                        }`}
                        style={{ width: `${trend.popularity}%` }}
                      />
                    </div>
                    <span className={`text-[10px] font-black font-mono ${
                      trend.popularity > 90 ? 'text-emerald-400' :
                      trend.popularity > 80 ? 'text-primary' : 'text-amber-400'
                    }`}>
                      {trend.popularity}%
                    </span>
                  </div>
                </div>

                {/* Right: Jack button */}
                <button
                  onClick={() => handleJackTrend(trend)}
                  disabled={isJacking || jackingId !== null}
                  className="shrink-0 flex items-center gap-1.5 px-4 py-2.5 bg-primary text-on-primary hover:bg-opacity-90 transition-all font-label-mono text-[11px] font-bold rounded-xl cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  {isJacking ? (
                    <>
                      <span className="material-symbols-outlined text-[15px] animate-spin">progress_activity</span>
                      <span>Creating...</span>
                    </>
                  ) : (
                    <>
                      <span className="material-symbols-outlined text-[15px]">bolt</span>
                      <span>Jack This</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </section>

      {/* Footer */}
      <section className="mt-2 mb-8">
        <div className="font-label-mono text-label-mono bg-surface-container rounded-full px-5 py-2.5 border border-outline-variant/40 flex items-center justify-center gap-2 text-on-surface-variant text-[10px]">
          <span className="material-symbols-outlined text-[14px] text-primary">auto_awesome</span>
          <span>
            Trend → <strong className="text-on-surface">On-device Gemma draft</strong> → Create page in one tap
          </span>
        </div>
      </section>
    </div>
  );
}
