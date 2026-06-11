// Cloud OpenRouter integration for heavy synthesis and careful escalation replies.
export interface MultiFormatOutput {
  reel: {
    hook: string;
    script: string[];
    onScreenText: string[];
    caption: string;
    hashtags: string[];
  };
  carousel: {
    slide: number;
    headline: string;
    body: string;
  }[];
  xThread: string[];
}

export interface PRDeescalationOutput {
  reply: string;
  strategy: string;
}

// Allow user to supply dynamic key or fallback to environment
let dynamicApiKey = localStorage.getItem('brandforge_openrouter_key') || '';

export function setOpenRouterKey(key: string) {
  dynamicApiKey = key;
  localStorage.setItem('brandforge_openrouter_key', key);
}

export function getOpenRouterKey(): string {
  return dynamicApiKey || (import.meta.env.VITE_OPENROUTER_API_KEY as string) || '';
}

export async function checkHasKey(): Promise<boolean> {
  return getOpenRouterKey().trim().length > 0;
}

export async function generateHighQualityContent(
  seedText: string,
  brandName: string,
  voiceTraits: { tone: string; style: string; topics: string[] }
): Promise<MultiFormatOutput> {
  const key = getOpenRouterKey();
  if (!key) {
    throw new Error('OpenRouter API Key is missing. Please set it in Settings/Dashboard.');
  }

  const prompt = `
You are the "Content Creator" agent for BrandForge.
Brand Name: ${brandName}
Tone: ${voiceTraits.tone}
Style: ${voiceTraits.style}
Focus Topics: ${voiceTraits.topics.join(', ')}

We have generated an on-device content seed:
"${seedText}"

Your task is to expand this content seed into exactly three polished marketing formats in the brand's voice:
1. An Instagram Reel Script (hook, sequential script scene lines, corresponding on-screen text, caption, hashtags).
2. An Instagram Carousel slide-deck (min 3 slides, each slide has headline and body text).
3. An X / Twitter Thread (array of sequential tweets, each under 240 chars, connected logically).

You MUST respond with a valid, clean, single JSON object matching the exact schema below. Do not wrap the JSON in markdown codeblocks (no \`\`\`json).

SCHEMA:
{
  "reel": {
    "hook": "reels hook",
    "script": ["scene 1 description & speech", "scene 2 description & speech"],
    "onScreenText": ["Text overlay 1", "Text overlay 2"],
    "caption": "Instagram reel caption",
    "hashtags": ["list", "of", "tags"]
  },
  "carousel": [
    { "slide": 1, "headline": "Slide 1 Head", "body": "Slide 1 content body" },
    { "slide": 2, "headline": "Slide 2 Head", "body": "Slide 2 content body" }
  ],
  "xThread": [
    "Tweet 1...",
    "Tweet 2...",
    "Tweet 3..."
  ]
}
`;

  try {
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://brandforge.pwa',
        'X-Title': 'BrandForge App',
      },
      body: JSON.stringify({
        model: 'google/gemini-2.5-pro', // heavy multi-format model of choice
        messages: [{ role: 'user', content: prompt }],
        response_format: { type: 'json_object' },
      }),
    });

    if (!res.ok) {
      throw new Error(`OpenRouter error: ${res.statusText}`);
    }

    const data = await res.json();
    const content = data.choices?.[0]?.message?.content;
    if (!content) throw new Error('Empty response from OpenRouter.');

    return JSON.parse(content) as MultiFormatOutput;
  } catch (error) {
    console.error('Error expanding content in OpenRouter:', error);
    throw error;
  }
}

export async function generatePRDeescalation(
  complaintText: string,
  brandName: string,
  voiceTraits: { tone: string; style: string; topics: string[] }
): Promise<PRDeescalationOutput> {
  const key = getOpenRouterKey();
  if (!key) {
    throw new Error('OpenRouter API Key is missing. Please set it in Settings/Dashboard.');
  }

  const prompt = `
You are the "Crisis Specialist / Community Manager" agent for BrandForge.
Brand Name: ${brandName}
Standard Tone: ${voiceTraits.tone}

We received a critical PR-risk complaint / comment on our social inbox:
"${complaintText}"

Your goal is to draft a careful, calm, professional, and empathetic de-escalation response that defuses the situation, prevents a PR disaster, and maintains brand integrity. Even if the standard brand tone is witty/light, make this response respectful and constructive.

You MUST respond with a valid, clean JSON object matching the exact schema below.

SCHEMA:
{
  "reply": "The de-escalation draft to reply with",
  "strategy": "A brief explanation of the psychological or brand strategy used here"
}
`;

  try {
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://brandforge.pwa',
        'X-Title': 'BrandForge App',
      },
      body: JSON.stringify({
        model: 'google/gemini-2.5-flash', // fast high-reasoning flash model
        messages: [{ role: 'user', content: prompt }],
        response_format: { type: 'json_object' },
      }),
    });

    if (!res.ok) {
      throw new Error(`OpenRouter error: ${res.statusText}`);
    }

    const data = await res.json();
    const content = data.choices?.[0]?.message?.content;
    if (!content) throw new Error('Empty de-escalation response from OpenRouter.');

    return JSON.parse(content) as PRDeescalationOutput;
  } catch (error) {
    console.error('Error in PR de-escalation reply generation:', error);
    throw error;
  }
}

// Client-side image generation fallback (used when the Vite save-to-folder endpoint is
// unavailable, e.g. a production build). Returns a base64 data URL that renders directly
// in an <img> with no CORS issues — but it is NOT saved to disk like the server endpoint.
export async function generateBrandImage(promptSeed: string, brandName: string): Promise<string> {
  const key = getOpenRouterKey();
  if (!key) {
    throw new Error('OpenRouter API Key is missing — cannot generate the post visual.');
  }

  const prompt = `Create a single, scroll-stopping social media visual for the brand "${brandName}".
Concept: ${promptSeed}
Style: premium commercial product photography, vibrant, clean composition, social-media ready, no text or watermark.`;

  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://brandforge.pwa',
      'X-Title': 'BrandForge App',
    },
    body: JSON.stringify({
      model: 'google/gemini-2.5-flash-image',
      messages: [{ role: 'user', content: prompt }],
      modalities: ['image', 'text'],
    }),
  });

  if (!res.ok) {
    const txt = await res.text().catch(() => res.statusText);
    throw new Error(`OpenRouter image error ${res.status}: ${String(txt).slice(0, 160)}`);
  }

  const data = await res.json();
  const url: string | undefined = data?.choices?.[0]?.message?.images?.[0]?.image_url?.url;
  if (!url || typeof url !== 'string') {
    throw new Error('OpenRouter returned no image data.');
  }
  return url; // data:image/png;base64,...
}
