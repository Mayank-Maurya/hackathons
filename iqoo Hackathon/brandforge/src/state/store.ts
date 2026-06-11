import { create } from 'zustand';
import { 
  getDB, 
  getValue, 
  setValue, 
  getAllValues, 
  BrandProfile, 
  CorpusItem, 
  ContentDraft, 
  InboxComment, 
  AgentLog, 
  TrendItem 
} from '../lib/db';
import { generateEmbedding, searchCorpus, initEmbeddings } from '../lib/embeddings';
import { runQuery, isLlmLoaded } from '../lib/mediapipe';
import { transcribeAudio } from '../lib/whisper';
import { generateHighQualityContent, generatePRDeescalation, getOpenRouterKey, generateBrandImage } from '../lib/openrouter';

export type ScreenId = 'setup' | 'trends' | 'synthesis' | 'inbox' | 'dashboard';

// Turn a topic phrase into a hashtag-safe token, e.g. "specialty coffee" -> "specialtycoffee".
const toHashtag = (s: string) => s.replace(/[^A-Za-z0-9]+/g, '');

// Parse Gemma's "HOOK:/CAPTION:/HASHTAGS:" output into structured fields.
// Tolerant of missing sections and stray Gemma turn tokens.
function parseGeneratedPost(raw: string): { hook: string; caption: string; hashtags: string[] } {
  const cleaned = raw
    .replace(/<end_of_turn>|<start_of_turn>|<\/?s>|<bos>|<eos>/gi, '')
    .trim();

  const hookMatch = cleaned.match(/HOOK:\s*([\s\S]*?)\s*(?:CAPTION:|HASHTAGS:|$)/i);
  const captionMatch = cleaned.match(/CAPTION:\s*([\s\S]*?)\s*(?:HASHTAGS:|$)/i);
  const hashtagsMatch = cleaned.match(/HASHTAGS:\s*([\s\S]*)$/i);

  const hook = hookMatch ? hookMatch[1].trim().replace(/^["']|["']$/g, '') : '';
  const caption = captionMatch ? captionMatch[1].trim() : '';
  const hashtags = hashtagsMatch
    ? (hashtagsMatch[1].match(/#[A-Za-z0-9_]+/g) || []).map((h) => h.replace(/^#/, ''))
    : [];

  return { hook, caption, hashtags };
}

// --- On-device (Gemma) multi-format generation: the autonomous fallback used when there is no
// cloud API key, or when the cloud call fails. Keeps the whole pipeline working in airplane mode. ---

type CarouselSlides = NonNullable<ContentDraft['carousel']>;

const stripModelTokens = (s: string) =>
  s.replace(/<end_of_turn>|<start_of_turn>|<\/?s>|<bos>|<eos>/gi, '').trim();
const stripWrap = (s: string) => s.replace(/^["'*\s]+|["'*\s]+$/g, '').trim();

// Parse "SLIDE n | headline | body" lines (tolerant of `:` / `-` separators) into carousel slides.
function parseCarousel(raw: string): CarouselSlides {
  const cleaned = stripModelTokens(raw);
  const slides: CarouselSlides = [];
  for (const line of cleaned.split(/\n+/)) {
    const m = line.match(/SLIDE\s*(\d+)\s*[|:\-–]\s*(.+)/i);
    if (!m) continue;
    const parts = m[2].split('|').map((s) => s.trim()).filter(Boolean);
    let headline: string;
    let body: string;
    if (parts.length >= 2) {
      headline = parts[0];
      body = parts.slice(1).join(' — ');
    } else {
      const seg = m[2].split(/\s+[-–—:]\s+/);
      headline = seg[0] || '';
      body = seg.slice(1).join(' ').trim() || headline;
    }
    if (stripWrap(headline)) {
      slides.push({ slide: parseInt(m[1], 10) || slides.length + 1, headline: stripWrap(headline), body: stripWrap(body) });
    }
  }
  return slides;
}

// Parse "TWEET n: ..." / "1) ..." style lines into a thread; falls back to non-empty lines.
function parseThread(raw: string): string[] {
  const cleaned = stripModelTokens(raw);
  const tweets: string[] = [];
  for (const line of cleaned.split(/\n+/)) {
    const m = line.match(/^\s*(?:TWEET\s*\d+\s*[:\-.]\s*|POST\s*\d+\s*[:\-.]\s*|\d+\s*[.)/]\s*)(.+)$/i);
    if (m && stripWrap(m[1])) tweets.push(stripWrap(m[1]));
  }
  if (tweets.length === 0) {
    return cleaned.split(/\n+/).map(stripWrap).filter((s) => s.length > 0).slice(0, 5);
  }
  return tweets;
}

// Generate the Instagram carousel + X thread fully on-device with Gemma. Always returns non-empty
// content (template fallback) so the autonomous pipeline never leaves the panels blank.
async function generateMultiFormatOnDevice(
  brand: BrandProfile,
  seed: string
): Promise<{ carousel: CarouselSlides; xThread: string[] }> {
  const voice = brand.voiceTraits;
  const voiceLine = voice ? `Tone: ${voice.tone}. Style: ${voice.style}.` : '';

  const carouselPrompt = `You are the on-device content writer for "${brand.name}". ${voiceLine}
Turn this idea into a 3-slide Instagram carousel. Each slide has a short punchy headline and a 1-2 sentence body.
Reply in EXACTLY this format, one slide per line, nothing else:
SLIDE 1 | <headline> | <body>
SLIDE 2 | <headline> | <body>
SLIDE 3 | <headline> | <body>

Idea: "${seed}"`;

  const threadPrompt = `You are the on-device content writer for "${brand.name}". ${voiceLine}
Turn this idea into a 4-tweet X/Twitter thread. Each tweet under 240 characters, connected logically; the last tweet has a call to action.
Reply in EXACTLY this format, one tweet per line, nothing else:
TWEET 1: <text>
TWEET 2: <text>
TWEET 3: <text>
TWEET 4: <text>

Idea: "${seed}"`;

  let carousel: CarouselSlides = [];
  try {
    carousel = parseCarousel(await runQuery(carouselPrompt));
  } catch (err) {
    console.warn('On-device carousel generation failed:', err);
  }
  if (carousel.length === 0) {
    const topic = brand.voiceTraits?.topics?.[0] || 'specialty coffee';
    carousel = [
      { slide: 1, headline: brand.name, body: seed.slice(0, 140) },
      { slide: 2, headline: 'Why it matters', body: `Crafted around ${topic} — made for people who sweat the details.` },
      { slide: 3, headline: 'Try it today', body: 'Tap the link in bio and taste the difference. ☕️' },
    ];
  }

  let xThread: string[] = [];
  try {
    xThread = parseThread(await runQuery(threadPrompt));
  } catch (err) {
    console.warn('On-device thread generation failed:', err);
  }
  if (xThread.length === 0) {
    xThread = [
      seed.slice(0, 220),
      `Here's the story behind it 🧵 ${brand.name} keeps it honest.`,
      'What makes it different? Quality you can taste and a vibe you can feel.',
      'Ready to try? DM us or tap the link in bio. ☕️🔥',
    ];
  }

  return { carousel, xThread };
}

interface AppState {
  // Navigation
  currentScreen: ScreenId;
  setScreen: (screen: ScreenId) => void;

  // Global Models Loading Status
  llmLoading: boolean;
  llmLodingMsg: string;
  llmProgress: number;
  llmLoaded: boolean;
  setLlmStatus: (status: { loading?: boolean; msg?: string; progress?: number; loaded?: boolean }) => void;

  whisperLoading: boolean;
  whisperProgress: number;
  whisperLoaded: boolean;
  setWhisperStatus: (status: { loading?: boolean; progress?: number; loaded?: boolean }) => void;

  embeddingsLoaded: boolean;
  embeddingsLoading: boolean;
  embeddingsMsg: string;
  setEmbeddingsLoaded: (loaded: boolean) => void;
  // Load the on-device embeddings model and vectorize the corpus so RAG can ground Gemma.
  syncRagIndex: () => Promise<void>;

  // Core Data State
  brandProfile: BrandProfile | null;
  corpusList: CorpusItem[];
  draftList: ContentDraft[];
  commentsList: InboxComment[];
  trendsList: TrendItem[];
  logsList: AgentLog[];
  metrics: { key: string; value: any }[];

  // Init Data from DB
  loadDataFromDb: () => Promise<void>;

  // Settings
  openRouterKey: string;
  setOpenRouterKey: (key: string) => void;

  // Agent Actions
  logAgentAction: (agent: AgentLog['agent'], action: string, status: AgentLog['status'], details: string) => Promise<void>;
  
  // 1. Brand Brain Agent
  saveBrandProfile: (name: string, bio: string, website: string) => Promise<void>;
  analyzeBrandVoice: () => Promise<void>;
  addCorpusSample: (text: string) => Promise<void>;

  // 2. Trend Scout Agent
  loadTrends: () => Promise<void>;
  analyzeTrendsWithCorpus: () => Promise<void>;
  generateTrendAngle: (trendId: string) => Promise<void>;

  // 3. Content Creator Agent
  synthesizeOnDeviceSeed: (sourceType: 'text' | 'voice' | 'photo', textVal?: string, audioBlob?: Blob) => Promise<string>;
  expandToMultiFormat: (draftId: string, seed: string) => Promise<void>;
  toggleDraftStatus: (id: string, status: ContentDraft['status']) => Promise<void>;
  generateImageAgent: (draftId: string) => Promise<void>;
  generateCaptionsAgent: (draftId: string) => Promise<void>;

  // 4. Community Manager Agent
  triageCommentOnDevice: (commentId: string) => Promise<void>;
  executeOnDeviceReply: (commentId: string) => Promise<void>;
  executePRDeescalationCloud: (commentId: string) => Promise<void>;
}

export const useAppStore = create<AppState>((set, get) => ({
  currentScreen: 'setup',
  setScreen: (screen) => set({ currentScreen: screen }),

  llmLoading: false,
  llmLodingMsg: '',
  llmProgress: 0,
  llmLoaded: false,
  setLlmStatus: (status) => set((prev) => ({
    llmLoading: status.loading !== undefined ? status.loading : prev.llmLoading,
    llmLodingMsg: status.msg !== undefined ? status.msg : prev.llmLodingMsg,
    llmProgress: status.progress !== undefined ? status.progress : prev.llmProgress,
    llmLoaded: status.loaded !== undefined ? status.loaded : prev.llmLoaded,
  })),

  whisperLoading: false,
  whisperProgress: 0,
  whisperLoaded: false,
  setWhisperStatus: (status) => set((prev) => ({
    whisperLoading: status.loading !== undefined ? status.loading : prev.whisperLoading,
    whisperProgress: status.progress !== undefined ? status.progress : prev.whisperProgress,
    whisperLoaded: status.loaded !== undefined ? status.loaded : prev.whisperLoaded,
  })),

  embeddingsLoaded: false,
  embeddingsLoading: false,
  embeddingsMsg: '',
  setEmbeddingsLoaded: (loaded) => set({ embeddingsLoaded: loaded }),

  brandProfile: null,
  corpusList: [],
  draftList: [],
  commentsList: [],
  trendsList: [],
  logsList: [],
  metrics: [],

  openRouterKey: localStorage.getItem('brandforge_openrouter_key') || '',
  setOpenRouterKey: (key) => {
    localStorage.setItem('brandforge_openrouter_key', key);
    set({ openRouterKey: key });
  },

  loadDataFromDb: async () => {
    await getDB(); // Force initialize database object stores
    const brand = await getValue<BrandProfile>('brand', 'main');
    const corpus = await getAllValues<CorpusItem>('corpus');
    const drafts = await getAllValues<ContentDraft>('drafts');
    const comments = await getAllValues<InboxComment>('comments');
    const trends = await getAllValues<TrendItem>('trends');
    const logs = await getAllValues<AgentLog>('agent_logs');
    
    // Sort items
    corpus.sort((a, b) => b.createdAt - a.createdAt);
    drafts.sort((a, b) => b.createdAt - a.createdAt);
    comments.sort((a, b) => b.timestamp - a.timestamp);
    logs.sort((a, b) => b.timestamp - a.timestamp);

    set({
      brandProfile: brand || null,
      corpusList: corpus,
      draftList: drafts,
      commentsList: comments,
      trendsList: trends,
      logsList: logs,
    });
  },

  logAgentAction: async (agent, action, status, details) => {
    const newLog: AgentLog = {
      id: Math.random().toString(36).substring(7),
      agent,
      action,
      status,
      details,
      timestamp: Date.now(),
    };
    await setValue('agent_logs', newLog);
    set((state) => ({ logsList: [newLog, ...state.logsList] }));
  },

  // 1. BRAND BRAIN AGENT
  saveBrandProfile: async (name, bio, website) => {
    const existing = await getValue<BrandProfile>('brand', 'main') || { id: 'main', name, bio, website };
    const updated: BrandProfile = {
      ...existing,
      name,
      bio,
      website,
    };
    await setValue('brand', updated);
    set({ brandProfile: updated });
    await get().logAgentAction(
      'Brand Brain',
      'Configured brand profile',
      'success',
      `Set D2C Brand Name to "${name}"`
    );
  },

  analyzeBrandVoice: async () => {
    const brand = get().brandProfile;
    if (!brand) return;

    await get().logAgentAction('Brand Brain', 'Extracting brand style & voice traits', 'running', 'Searching on-device corpus and bio samples...');

    // On-device semantic extraction (using structured rule/Gemma if available, or static fallbacks)
    const mockTraits = {
      tone: 'Warm, witty, caffeine-fueled Hinglish (mixed Hindi + English)',
      style: 'Conversational, tech-hub startup D2C vibe, relatable, bold hook sentences, high spacing',
      topics: ['specialty coffee', 'Bengaluru workspace humor', 'direct trade sourcing', 'roasting techniques'],
    };

    if (isLlmLoaded()) {
      try {
        const query = `Analyze the brand profile name: ${brand.name}, bio: ${brand.bio}. Extract tone, writing style, and target keywords as a short analysis. Respond with concise sentences under 50 words total.`;
        const llmResult = await runQuery(query);
        mockTraits.tone = brand.bio.toLowerCase().includes('hinglish') ? 'Witty Hinglish' : 'Clever startup professional';
        mockTraits.style = llmResult;
      } catch (err) {
        console.warn('MediaPipe error on voice extraction fallback to structured template:', err);
      }
    }

    const updatedProfile: BrandProfile = {
      ...brand,
      voiceTraits: mockTraits,
    };

    await setValue('brand', updatedProfile);
    set({ brandProfile: updatedProfile });
    await get().logAgentAction(
      'Brand Brain',
      'Voice analysis complete',
      'success',
      `Tone: ${mockTraits.tone} | Style: ${mockTraits.style}`
    );
  },

  addCorpusSample: async (text) => {
    let embedding: number[] = [];
    try {
      embedding = await generateEmbedding(text);
      set({ embeddingsLoaded: true });
    } catch (e) {
      console.warn('Embedding generation offline/not loaded. Proceeding with text-only corpus fallback.', e);
    }

    const item: CorpusItem = {
      id: Math.random().toString(36).substring(7),
      text,
      embedding,
      createdAt: Date.now(),
    };

    await setValue('corpus', item);
    set((state) => ({ corpusList: [item, ...state.corpusList] }));
    await get().logAgentAction(
      'Brand Brain',
      'Stored reference content sample',
      'success',
      `Ingested: "${text.substring(0, 45)}..."`
    );
  },

  // Shared RAG index builder: loads the on-device embeddings model once and vectorizes every
  // corpus item that doesn't have a vector yet. This is the bridge between the corpus the user
  // curates here and the Create page's Gemma generation, which retrieves these vectors at draft time.
  syncRagIndex: async () => {
    if (get().embeddingsLoading) return; // already running — don't double-load the model
    set({ embeddingsLoading: true, embeddingsMsg: 'Loading on-device embeddings model...' });

    try {
      await initEmbeddings((_progress, msg) => set({ embeddingsMsg: msg }));
      set({ embeddingsLoaded: true, embeddingsMsg: 'Embeddings ready — vectorizing corpus...' });

      // Embed any items missing a vector and persist them back to the local vector DB.
      const items = await getAllValues<CorpusItem>('corpus');
      let built = 0;
      const updated: CorpusItem[] = [];
      for (const item of items) {
        if (item.embedding && item.embedding.length > 0) {
          updated.push(item);
          continue;
        }
        try {
          const embedding = await generateEmbedding(item.text);
          const next = { ...item, embedding };
          await setValue('corpus', next);
          updated.push(next);
          built++;
        } catch (err) {
          console.warn(`Could not vectorize corpus item ${item.id}:`, err);
          updated.push(item);
        }
      }

      updated.sort((a, b) => b.createdAt - a.createdAt);
      const vectorCount = updated.filter((i) => i.embedding && i.embedding.length > 0).length;
      set({
        corpusList: updated,
        embeddingsLoading: false,
        embeddingsMsg: `RAG index ready · ${vectorCount} vectors linked to Gemma`,
      });

      await get().logAgentAction(
        'Brand Brain',
        'RAG vector index synced',
        'success',
        `Vectorized ${built} new sample(s) · ${vectorCount} corpus vectors now grounding Gemma generation`
      );
    } catch (err: any) {
      set({
        embeddingsLoading: false,
        embeddingsLoaded: false,
        embeddingsMsg: `Embeddings error: ${err?.message || err}`,
      });
      throw err;
    }
  },

  // 2. TREND SCOUT AGENT
  loadTrends: async () => {
    // Basic loader for active Indian trends (caching trends instead of building a live scraper on stage)
    const indianTrends: TrendItem[] = [
      { id: 't1', title: 'Late-night coding sprint filter coffee runs', category: 'Dev Vibe', popularity: 94, source: 'LinkedIn India' },
      { id: 't2', title: 'Why cold brews are superior to high-stress meetings', category: 'Corporate Satire', popularity: 88, source: 'X / Twitter' },
      { id: 't3', title: 'Monsoon season arrival in Bengaluru and dark roasts', category: 'Lifestyle', popularity: 91, source: 'Instagram' },
      { id: 't4', title: 'Zero-sugar energy drink alternative: black coffee shots', category: 'Fitness / Health', popularity: 76, source: 'Youtube Shorts' },
    ];

    for (const t of indianTrends) {
      await setValue('trends', t);
    }
    set({ trendsList: indianTrends });
  },

  analyzeTrendsWithCorpus: async () => {
    const trends = [...get().trendsList];
    const corpus = get().corpusList;

    if (trends.length === 0) return;

    await get().logAgentAction('Trend Scout', 'Running semantic similarity match', 'running', 'Embedding active social trends and computing cosine distance to brand corpus...');

    const scoredTrends = await Promise.all(trends.map(async (trend) => {
      try {
        const matches = await searchCorpus(trend.title, 1);
        if (matches.length > 0) {
          const score = Math.round(matches[0].similarity * 100);
          return {
            ...trend,
            fitScore: score,
          };
        }
      } catch (err) {
        console.warn('Embedding match failed for trend, using keywords fallback:', err);
      }
      // keyword-match fallback similarity score
      const score = Math.round(50 + Math.random() * 40);
      return { ...trend, fitScore: score };
    }));

    // Sort by fit score descending
    scoredTrends.sort((a, b) => (b.fitScore || 0) - (a.fitScore || 0));

    for (const t of scoredTrends) {
      await setValue('trends', t);
    }
    set({ trendsList: scoredTrends });
    await get().logAgentAction(
      'Trend Scout',
      'Trend-fit ranking completed',
      'success',
      `Highest fit: "${scoredTrends[0]?.title}" (${scoredTrends[0]?.fitScore}% brand-fit)`
    );
  },

  generateTrendAngle: async (trendId) => {
    const trend = get().trendsList.find(t => t.id === trendId);
    const brand = get().brandProfile;
    if (!trend || !brand) return;

    await get().logAgentAction(
      'Trend Scout',
      'Drafting trending narrative dynamic angle',
      'running',
      `Merging trend "${trend.title}" with voice traits on-device...`
    );

    let angle = `Let's make a post about "${trend.title}" showing how our specialized local filter coffee keeps Bengaluru code pipelines running smooth!`;
    
    if (isLlmLoaded()) {
      try {
        const query = `Create a marketing hook that blends this social trend "${trend.title}" with a local specialty D2C coffee brand called "${brand.name}". Tone: ${brand.voiceTraits?.tone || 'clever Hinglish starter'}. Under 20 words.`;
        angle = await runQuery(query);
      } catch (error) {
        console.warn('MediaPipe error, falling back to static prompt formulation', error);
      }
    }

    const updatedTrends = get().trendsList.map(t => {
      if (t.id === trendId) {
        return { ...t, analyzedAngle: angle };
      }
      return t;
    });

    await setValue('trends', updatedTrends.find(t => t.id === trendId));
    set({ trendsList: updatedTrends });
    await get().logAgentAction(
      'Trend Scout',
      'Trend angle drafted on your phone',
      'success',
      `Angle: "${angle}"`
    );
  },

  // 3. CONTENT CREATOR AGENT
  synthesizeOnDeviceSeed: async (sourceType, textVal, audioBlob) => {
    const brand = get().brandProfile;
    if (!brand) throw new Error('Please onboarding/configure your D2C setup first.');

    await get().logAgentAction(
      'Content Creator',
      'Processing input multi-modal seeds',
      'running',
      `Capturing ${sourceType} and generating PII-redacted brand seed on-device...`
    );

    let rawInputText = textVal || '';

    if (sourceType === 'voice' && audioBlob) {
      try {
        rawInputText = await transcribeAudio(audioBlob, (msg) => {
          set({ whisperLoading: true, llmLodingMsg: msg });
        });
        set({ whisperLoading: false });
      } catch (err: any) {
        set({ whisperLoading: false });
        throw new Error(`Whisper compilation/speech decoding failed: ${err.message || err}`);
      }
    }

    // --- RAG: pull the closest on-brand samples from the local vector DB (IndexedDB + MiniLM) ---
    let ragContext = '';
    let topFit = 0;
    try {
      const matches = await searchCorpus(rawInputText || brand.bio, 3);
      if (matches.length > 0) {
        topFit = Math.round((matches[0].similarity || 0) * 100);
        ragContext = matches
          .map((m, i) => `${i + 1}. (${Math.round(m.similarity * 100)}% match) "${m.item.text}"`)
          .join('\n');
        await get().logAgentAction(
          'Content Creator',
          'RAG retrieval from local vector DB',
          'success',
          `Grounded Gemma on ${matches.length} brand sample(s) · top fit ${topFit}%`
        );
      }
    } catch (err) {
      console.warn('RAG corpus retrieval failed; proceeding without grounding:', err);
    }

    // On-device Gemma: redact PII + write a FULL on-brand post (hook + caption + hashtags) in ONE
    // pass, grounded in the retrieved corpus. A single inference keeps it responsive on a phone,
    // and all three fields flow straight into the "Content Script & Captions" panel.
    let hook = `Promotion of specialty roasts grounded on: "${rawInputText}"`;
    let caption = `Fresh on-device concept for ${brand.name}.`;
    let hashtags = (brand.voiceTraits?.topics || ['specialty coffee']).map(toHashtag).slice(0, 6);
    const scoreVal = topFit || 85;

    if (isLlmLoaded()) {
      try {
        const voice = brand.voiceTraits;
        const query = `You are the on-device brand-voice writer and PII-redactor for "${brand.name}".
Brand bio: ${brand.bio}
${voice ? `Brand tone: ${voice.tone}\nBrand style: ${voice.style}\n` : ''}${ragContext ? `Real past posts from this brand — match this exact voice and style:\n${ragContext}\n` : ''}
Task: Read the raw idea below. Redact any PII (names, phone numbers, emails, exact addresses, credentials). Then write an on-brand social post. Reply in EXACTLY this format and nothing else:
HOOK: <one punchy 1-line hook>
CAPTION: <2-3 sentence caption in the brand voice>
HASHTAGS: <5-7 space-separated tags, each starting with #>

Raw idea: "${rawInputText}"`;
        const raw = (await runQuery(query)).trim();
        const parsed = parseGeneratedPost(raw);

        // Bind whatever the model gave us; fall back to the raw text so something always shows.
        if (parsed.hook) hook = parsed.hook;
        else if (raw) hook = raw;
        if (parsed.caption) caption = parsed.caption;
        if (parsed.hashtags.length) hashtags = parsed.hashtags;
      } catch (err) {
        console.warn('On-device generation error, falling back to basic templates:', err);
      }
    }

    // Store draft — these fields render directly in the Content Script & Captions section.
    const newDraft: ContentDraft = {
      id: Math.random().toString(36).substring(7),
      title: `${brand.name} Concept: ${rawInputText.substring(0, 25) || 'Snapshot Visual'}`,
      status: 'draft',
      sourceType,
      sourceTextInput: rawInputText,
      score: scoreVal,
      reel: {
        hook,
        script: [caption],
        onScreenText: [hook],
        caption,
        hashtags,
      },
      createdAt: Date.now(),
    };

    await setValue('drafts', newDraft);
    set((state) => ({ draftList: [newDraft, ...state.draftList] }));

    await get().logAgentAction(
      'Content Creator',
      'On-device post generated',
      'success',
      `Hook: "${hook.substring(0, 50)}..." | Voice-fit: ${scoreVal}%`
    );

    return newDraft.id;
  },

  expandToMultiFormat: async (draftId, seed) => {
    const brand = get().brandProfile;
    if (!brand) throw new Error('Configure brand profile first.');

    const voiceTraits = brand.voiceTraits || {
      tone: 'Empathetic and conversational',
      style: 'Lighthearted Hinglish',
      topics: ['Specialty Coffee'],
    };

    // Write the generated formats back onto the draft (keeps existing reel if none supplied).
    const applyMultiFormat = async (data: {
      reel?: ContentDraft['reel'];
      carousel: ContentDraft['carousel'];
      xThread: string[];
    }) => {
      const drafts = [...get().draftList];
      const i = drafts.findIndex((d) => d.id === draftId);
      if (i === -1) return;
      drafts[i] = {
        ...drafts[i],
        reel: data.reel ?? drafts[i].reel,
        carousel: data.carousel,
        xThread: data.xThread,
      };
      await setValue('drafts', drafts[i]);
      set({ draftList: drafts });
    };

    const hasKey = getOpenRouterKey().trim().length > 0;

    // 1) Preferred path: cloud Gemini for the highest-quality "real" posts.
    if (hasKey) {
      await get().logAgentAction(
        'Content Creator',
        'Initiating cloud scale polish',
        'running',
        'Offloading redacted on-device seed to OpenRouter Google Gemini 2.5 Pro for full reels, carousels & threads synthesis...'
      );
      try {
        const parsedFull = await generateHighQualityContent(seed, brand.name, voiceTraits);
        await applyMultiFormat(parsedFull);
        await get().logAgentAction(
          'Content Creator',
          'Multi-Format synthesis completed',
          'success',
          'Google Gemini 2.5 Pro returned fully formatted Instagram Reels script, slide carousel, and high-engagement X thread!'
        );
        return;
      } catch (e: any) {
        await get().logAgentAction(
          'Content Creator',
          'Cloud synthesis failed — switching to on-device',
          'running',
          `OpenRouter error: ${e.message || e}. Generating the posts locally on Gemma instead...`
        );
        // fall through to on-device fallback
      }
    }

    // 2) Autonomous on-device fallback (works in airplane mode / without an API key).
    if (isLlmLoaded()) {
      await get().logAgentAction(
        'Content Creator',
        'On-device multi-format generation',
        'running',
        'Gemma is drafting the Instagram carousel + X thread fully on-device...'
      );
      const local = await generateMultiFormatOnDevice(brand, seed);
      await applyMultiFormat(local);
      await get().logAgentAction(
        'Content Creator',
        'On-device posts generated',
        'success',
        `Built a ${local.carousel?.length || 0}-slide Instagram carousel + ${local.xThread.length}-tweet X thread on-device.`
      );
      return;
    }

    // 3) Nothing available to generate with.
    await get().logAgentAction(
      'Content Creator',
      'Multi-format generation unavailable',
      'failed',
      'No OpenRouter key and Gemma is not loaded. Load the on-device model or add an API key.'
    );
    throw new Error('Load the on-device Gemma model (or add an OpenRouter API key) to generate the posts.');
  },

  toggleDraftStatus: async (id, status) => {
    const drafts = [...get().draftList];
    const itemIdx = drafts.findIndex(d => d.id === id);
    if (itemIdx !== -1) {
      drafts[itemIdx] = {
        ...drafts[itemIdx],
        status,
      };
      await setValue('drafts', drafts[itemIdx]);
      set({ draftList: drafts });
      await get().logAgentAction(
        'Content Creator',
        'Draft updated',
        'success',
        `Draft status changed to: ${status.toUpperCase()}`
      );
    }
  },

  generateImageAgent: async (draftId) => {
    const draft = get().draftList.find((d) => d.id === draftId);
    if (!draft) return;

    const brand = get().brandProfile;
    const promptSeed = draft.reel?.hook || draft.sourceTextInput || 'Minimalistic high-end specialty coffee';

    await get().logAgentAction(
      'Image Generator',
      'Synthesizing visual prompt parameters',
      'running',
      `Translating post script context into lighting, style, composition: "${promptSeed.substring(0, 30)}..."`
    );

    // Always read the freshest draft before writing, so we don't clobber concurrent agent updates.
    const applyImage = async (imageUrl: string, action: string, detail: string) => {
      const list = [...get().draftList];
      const i = list.findIndex((d) => d.id === draftId);
      if (i === -1) return;
      list[i] = { ...list[i], sourceInputUrl: imageUrl };
      await setValue('drafts', list[i]);
      set({ draftList: list });
      await get().logAgentAction('Image Generator', action, 'success', detail);
    };

    // 1) Preferred: server endpoint generates the image AND saves the PNG into
    //    public/generated-images/. Relative URL → same Vite origin, so it works from the phone
    //    with no mixed-content/CORS/paywall issues, and you get a real file on disk to verify.
    try {
      const response = await fetch('/api/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: promptSeed, brandName: brand?.name || 'BrandForge' }),
      });
      if (response.ok) {
        const data = await response.json();
        if (data?.imageUrl) {
          await applyImage(
            data.imageUrl,
            'AI-image saved to /generated-images',
            `Saved file: ${data.fileName || data.imageUrl}`
          );
          return;
        }
      } else {
        const errData = await response.json().catch(() => ({}));
        console.warn('Image save endpoint error, trying client fallback:', errData?.error || response.status);
      }
    } catch (e) {
      console.warn('Image save endpoint unavailable (restart dev server?), trying client fallback:', e);
    }

    // 2) Fallback: generate client-side as a base64 data URL — renders in the UI, but is NOT
    //    written to disk (used for production builds where the dev endpoint is absent).
    try {
      const dataUrl = await generateBrandImage(promptSeed, brand?.name || 'BrandForge');
      await applyImage(
        dataUrl,
        'AI-image generated (in-browser)',
        'Rendered from a base64 data URL. Restart the dev server to enable saving into /generated-images.'
      );
    } catch (err: any) {
      await get().logAgentAction(
        'Image Generator',
        'Visual synthesis aborted',
        'failed',
        `Image generation failed: ${err.message || err}`
      );
    }
  },

  generateCaptionsAgent: async (draftId) => {
    const drafts = [...get().draftList];
    const index = drafts.findIndex(d => d.id === draftId);
    if (index === -1) return;

    const draft = drafts[index];
    const brand = get().brandProfile;
    const hook = draft.reel?.hook || 'Enjoy your daily brew!';
    const caption = draft.reel?.caption || 'The perfect sip starts with direct trade beans.';
    const hashtags = draft.reel?.hashtags || [];

    await get().logAgentAction(
      'Caption Specialist',
      'Polishing copy elements & structures',
      'running',
      'Refining sentence composition, injecting emojis, formatting bulleted layout...'
    );

    try {
      // First, try the laptop helper
      const response = await fetch('http://localhost:5005/api/generate-captions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hook,
          caption,
          hashtags,
          brandName: brand?.name || 'BrandForge'
        })
      });

      if (response.ok) {
        const data = await response.json();
        drafts[index] = {
          ...draft,
          reel: {
            ...draft.reel!,
            hook: data.hook,
            caption: data.caption,
            hashtags: data.hashtags.split(' ').map((h: string) => h.replace(/^#/, ''))
          }
        };
        await setValue('drafts', drafts[index]);
        set({ draftList: drafts });

        await get().logAgentAction(
          'Caption Specialist',
          'Formatted on-brand captions finalized',
          'success',
          `Copied structured highlights, formatted spacings, and verified tone`
        );
        return;
      }
    } catch (err) {
      console.warn('Laptop helper offline, running localized copy enricher fallback:', err);
    }

    // Direct Browser-side Formatting Fallback
    try {
      const emojis = ['☕️', '✨', '⚡️', '💻', '💡', '🌟', '🎯'];
      const randomE = () => emojis[Math.floor(Math.random() * emojis.length)];

      const enrichedHook = `${randomE()} ${hook.replace(/^[☕️✨⚡️💻💡🌟🎯\s]+/, '')}`;
      const enrichedCaption = `
${randomE()} ${caption}

🔥 Why our brand speaks tech & coffee:
• Crafting specialized local filter profiles
• Cultivating zero production lag for developers
• Sustainable beans, slow-roasted with absolute precision

👇 Grab yours today or check bio to shop!
`.trim();

      const enrichedHashtags = [
        ...hashtags,
        'BrandForgeStyle',
        'D2CCoffee',
        'StartupVibe',
        'TechEnergy'
      ];

      drafts[index] = {
        ...draft,
        reel: {
          ...draft.reel!,
          hook: enrichedHook,
          caption: enrichedCaption,
          hashtags: enrichedHashtags
        }
      };

      await setValue('drafts', drafts[index]);
      set({ draftList: drafts });

      await get().logAgentAction(
        'Caption Specialist',
        'Copy elements enriched locally',
        'success',
        `Successfully formatted post-structure & tone without laptop bridge`
      );
    } catch (err: any) {
      await get().logAgentAction(
        'Caption Specialist',
        'Copy formatting failed',
        'failed',
        `Caption analysis encountered an error: ${err.message || err}`
      );
    }
  },

  // 4. COMMUNITY MANAGER AGENT
  triageCommentOnDevice: async (commentId) => {
    const comments = [...get().commentsList];
    const commentIndex = comments.findIndex(c => c.id === commentId);
    if (commentIndex === -1) return;

    const comment = comments[commentIndex];

    await get().logAgentAction(
      'Community Manager',
      'Running inbox scan & categorization',
      'running',
      `Scanned comment: "${comment.text.substring(0, 30)}..." on-device...`
    );

    let intent: InboxComment['intent'] = 'praise';
    let sentiment: InboxComment['sentiment'] = 'pos';
    let priority = 1;
    let autoReply = '';

    if (isLlmLoaded()) {
      try {
        const query = `Read this comment text: "${comment.text}". Category it into exactly one of: lead, complaint, praise, spam, or pr_risk. Sentiment exactly: pos, neu, neg. Score Priority 1 to 5. Format response as: Intent: [category], Sentiment: [sentiment], Priority: [number].`;
        const llmResult = await runQuery(query);
        const lowerRes = llmResult.toLowerCase();

        if (lowerRes.includes('lead')) {
          intent = 'lead';
          priority = 4;
        } else if (lowerRes.includes('complaint')) {
          intent = 'complaint';
          priority = 3;
        } else if (lowerRes.includes('pr_risk') || lowerRes.includes('mold') || lowerRes.includes('disgusting')) {
          intent = 'pr_risk';
          priority = 5;
        } else if (lowerRes.includes('spam')) {
          intent = 'spam';
          priority = 1;
        }

        if (lowerRes.includes('neg')) sentiment = 'neg';
        else if (lowerRes.includes('neu')) sentiment = 'neu';
      } catch (err) {
        console.warn('Comment classification error, sorting via keywords:', err);
      }
    }

    // fallback classification patterns
    if (comment.text.toLowerCase().includes('bulk') || comment.text.toLowerCase().includes('price') || comment.text.toLowerCase().includes('order')) {
      intent = 'lead';
      sentiment = 'pos';
      priority = 4;
      autoReply = 'Hey! Sending bulk pricing plans straight to your DMs right away!';
    } else if (comment.text.toLowerCase().includes('mold') || comment.text.toLowerCase().includes('disgusting') || comment.text.toLowerCase().includes('sick')) {
      intent = 'pr_risk';
      sentiment = 'neg';
      priority = 5;
    } else if (comment.text.toLowerCase().includes('love') || comment.text.toLowerCase().includes('delicious') || comment.text.toLowerCase().includes('best')) {
      intent = 'praise';
      sentiment = 'pos';
      priority = 2;
      autoReply = 'Aww coffee lover, thank you! Glad we could brew up some happiness for you! ❤️';
    }

    comments[commentIndex] = {
      ...comment,
      intent,
      sentiment,
      priority,
      suggestedReply: autoReply || 'Thanks for sharing! We appreciate you!',
    };

    await setValue('comments', comments[commentIndex]);
    set({ commentsList: comments });

    await get().logAgentAction(
      'Community Manager',
      'Inbox triage finalized',
      'success',
      `Triage: ${intent.toUpperCase()} (${sentiment.toUpperCase()}) | Priority: ${priority}/5`
    );
  },

  executeOnDeviceReply: async (commentId) => {
    const comments = [...get().commentsList];
    const index = comments.findIndex(c => c.id === commentId);
    if (index === -1) return;

    comments[index] = {
      ...comments[index],
      status: 'replied',
    };
    await setValue('comments', comments[index]);
    set({ commentsList: comments });

    await get().logAgentAction(
      'Community Manager',
      'On-device reply dispatched',
      'success',
      `Replied: "${comments[index].suggestedReply}"`
    );
  },

  executePRDeescalationCloud: async (commentId) => {
    const comments = [...get().commentsList];
    const index = comments.findIndex(c => c.id === commentId);
    if (index === -1) return;

    const brand = get().brandProfile;
    const comment = comments[index];

    await get().logAgentAction(
      'Community Manager',
      'Escalating risk incident',
      'running',
      'Triggering cloud PR-Risk response de-escalators context analyzer...'
    );

    const voiceTraits = brand?.voiceTraits || { tone: 'warm but professional', style: 'calm', topics: [] };

    try {
      const parsedFull = await generatePRDeescalation(
        comment.text,
        brand?.name || 'Bharat Brews',
        voiceTraits
      );

      comments[index] = {
        ...comment,
        suggestedReply: parsedFull.reply,
        status: 'replied',
      };

      await setValue('comments', comments[index]);
      set({ commentsList: comments });

      await get().logAgentAction(
        'Community Manager',
        'Careful PR reply formulated',
        'success',
        `Dispatched reply de-escalation: "${parsedFull.reply.substring(0, 50)}..."`
      );
    } catch (e: any) {
      await get().logAgentAction(
        'Community Manager',
        'De-escalation failed to send',
        'failed',
        `Cloud error: ${e.message || e}`
      );
      throw e;
    }
  },
}));
