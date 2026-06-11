// Seed data for direct trade Specialty Coffee Brand "Bharat Brews" D2C.
import { setValue, getDB, getValue } from './db';

export async function initSeedData(force = false) {
  await getDB();
  
  // Check if seeded already
  const existingProfile = await getValue('brand', 'main');
  if (existingProfile && !force) {
    console.log('Database already has data. Skipping seed step.');
    return;
  }

  console.log('Seeding BrandForge database with default "Bharat Brews" brand...');

  // 1. Brand Profile
  const d2cBrand = {
    id: 'main',
    name: 'Bharat Brews',
    bio: 'Premium direct-trade specialty coffee roasters from Chickmagalur. Crafting warm, witty cup stories for Bengaluru startup hustle. Fueling late-night git pushes with heavy hinglish sarcasm and authentic Indian roasts.',
    website: 'https://bharatbrews.in',
    voiceTraits: {
      tone: 'Warm, witty, caffeinated Hinglish (Hindi + English blend)',
      style: 'Conversational, humorous tech startups references, bold hooks, spacious lists, relatable local slang',
      topics: ['specialty coffee', 'startup life', 'Chickmagalur coffee direct trade', 'caffeine energy hacks']
    }
  };
  await setValue('brand', d2cBrand);

  // 2. Reference Corpus (RAG Base Posts)
  const corpusPosts = [
    {
      id: 'c1',
      text: 'Production bug at 2 AM? Our single-origin Chickmagalur dark roast has a lower latency than your fallback cluster. Double-shot express git push is officially live! 💻☕️ #BengaluruHustle #SpecialtyCoffee',
      createdAt: Date.now() - 500000,
      embedding: [] // Will be populated when embedding pipeline initializes
    },
    {
      id: 'c2',
      text: 'Direct trade of specialty beans is not about corporate ESG paperwork. It is about sitting under the jackfruit trees with farmers in Karnataka, tasting the soil, paying 45% premium directly, and bringing you the sweetest Arabica. That is honest fuel. 🌱🇮🇳',
      createdAt: Date.now() - 400000,
      embedding: []
    },
    {
      id: 'c3',
      text: 'Hot take: your 10 AM scrum meeting could have been a sweet cold brew shot. Saves the standing posture, saves the team morale, is actually 100% productive. What is your go-to meeting escape cup? 👇 #CorporateSatire #BharatBrews',
      createdAt: Date.now() - 300000,
      embedding: []
    },
    {
      id: 'c4',
      text: 'Why do startup founders love our medium roasts? It is acidic enough to match their pitch decks, smooth enough to swallow their valuation cuts, and strong enough to outlast their cash runway. Bengaluru specialty standard is here! ☕️🔥',
      createdAt: Date.now() - 200000,
      embedding: []
    }
  ];

  for (const post of corpusPosts) {
    await setValue('corpus', post);
  }

  // 3. Social Media Comments Stream (Inbox)
  const incomingInbox = [
    {
      id: 'com1',
      author: 'Rohan Sharma (@rohan_dev)',
      avatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=100&h=100&q=80',
      text: 'Ordered Chickmagalur Roast last week, open bag today and found mold inside! Absolutely disgusting and unacceptable service! 😡 My family got sick after sniffing it! Need instant refund!',
      platform: 'instagram',
      intent: 'pr_risk',
      sentiment: 'neg',
      priority: 5,
      suggestedReply: 'Escalated to crisis specialists...',
      status: 'unread',
      timestamp: Date.now() - 1000 * 60 * 15 // 15 mins ago
    },
    {
      id: 'com2',
      author: 'Nehabhatnagar_officials',
      avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=100&h=100&q=80',
      text: 'Hey! I Love Bharat Brews cold brew sets! Ordering again. Quick question: do you have bulk office pricing? We need 50 units for our office pantry in Indiranagar. Please send the quotation bulk rates!',
      platform: 'instagram',
      intent: 'lead',
      sentiment: 'pos',
      priority: 4,
      suggestedReply: 'Hey Neha! Absolutely, we have curated corporate bulk boxes. Replying in your DMs with our special Indiranagar tech office subscription discount sheets!',
      status: 'unread',
      timestamp: Date.now() - 1000 * 60 * 30 // 30 mins ago
    },
    {
      id: 'com3',
      author: 'Amit Tech_VC',
      avatar: 'https://images.unsplash.com/photo-1570295999919-56ceb5ecca61?auto=format&fit=crop&w=100&h=100&q=80',
      text: 'Your medium roast is literally fueling our investment committee meetings this entire quarter. Highly recommend to everyone in the tech ecosystem. Outstanding product consistency!',
      platform: 'linkedin',
      intent: 'praise',
      sentiment: 'pos',
      priority: 2,
      suggestedReply: 'Wow, thank you Amit! Glad we could premium-fuel those investment decisions! Keep brewing, keep disrupting! 🚀☕️',
      status: 'unread',
      timestamp: Date.now() - 1000 * 60 * 120 // 2 hours ago
    },
    {
      id: 'com4',
      author: 'Cryptobot2094',
      avatar: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=100&h=100&q=80',
      text: 'Get 5000 fast instagram followers free check link in bio free click now crypto air drop bounty',
      platform: 'instagram',
      intent: 'spam',
      sentiment: 'neu',
      priority: 1,
      suggestedReply: 'Auto-ignore bot activity...',
      status: 'unread',
      timestamp: Date.now() - 1000 * 60 * 240 // 4 hours ago
    }
  ];

  for (const comment of incomingInbox) {
    await setValue('comments', comment as any);
  }

  // 4. Seeding Trends
  const initialTrends = [
    { id: 't1', title: 'Late-night coding sprint filter coffee runs', category: 'Dev Vibe', popularity: 94, source: 'LinkedIn India' },
    { id: 't2', title: 'Why cold brews are superior to high-stress meetings', category: 'Corporate Satire', popularity: 88, source: 'X / Twitter' },
    { id: 't3', title: 'Monsoon season arrival in Bengaluru and dark roasts', category: 'Lifestyle', popularity: 91, source: 'Instagram' },
    { id: 't4', title: 'Zero-sugar energy drink alternative: black coffee shots', category: 'Fitness / Health', popularity: 76, source: 'Youtube Shorts' }
  ];

  for (const t of initialTrends) {
    await setValue('trends', t);
  }

  // 5. Seeding Agent logs
  const preseedLogs = [
    {
      id: 'l1',
      agent: 'Brand Brain',
      action: 'Analyzed organic bio context',
      status: 'success',
      details: 'Identified Hinglish brand voice and custom Bengaluru startup demographics grounding index',
      timestamp: Date.now() - 1000 * 60 * 60 // 1 hour ago
    },
    {
      id: 'l2',
      agent: 'Trend Scout',
      action: 'Seeded Indian social trends cache',
      status: 'success',
      details: 'Imported micro-insights from Tech-Twitter and Indiranagar office slack threads',
      timestamp: Date.now() - 1000 * 60 * 45 // 45 mins ago
    }
  ];

  for (const log of preseedLogs) {
    await setValue('agent_logs', log);
  }

  console.log('Seed data successfully loaded.');
}
