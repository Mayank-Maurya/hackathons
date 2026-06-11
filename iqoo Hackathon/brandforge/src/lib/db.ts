// IndexedDB Manager for BrandForge PWA
import { openDB, IDBPDatabase } from 'idb';

const DB_NAME = 'brandforge_db';
const DB_VERSION = 1;

export interface BrandProfile {
  id: string;
  name: string;
  bio: string;
  website: string;
  voiceTraits?: {
    tone: string;
    style: string;
    topics: string[];
  };
}

export interface CorpusItem {
  id: string;
  text: string;
  embedding?: number[];
  createdAt: number;
}

export interface ContentDraft {
  id: string;
  title: string;
  status: 'draft' | 'approved' | 'published';
  sourceType: 'photo' | 'voice' | 'text' | 'trend';
  sourceInputUrl?: string; // photo dataUrl or voice blobUrl reference if any
  sourceTextInput?: string;
  reel?: {
    hook: string;
    script: string[];
    onScreenText: string[];
    caption: string;
    hashtags: string[];
  };
  carousel?: {
    slide: number;
    headline: string;
    body: string;
  }[];
  xThread?: string[];
  score?: number; // voice consistency score
  createdAt: number;
}

export interface InboxComment {
  id: string;
  author: string;
  avatar: string;
  text: string;
  platform: 'instagram' | 'twitter' | 'linkedin';
  intent: 'lead' | 'complaint' | 'praise' | 'spam' | 'pr_risk';
  sentiment: 'pos' | 'neu' | 'neg';
  priority: number; // 1-5
  suggestedReply?: string;
  status: 'unread' | 'replied' | 'ignored';
  timestamp: number;
}

export interface AgentLog {
  id: string;
  agent: 'Brand Brain' | 'Trend Scout' | 'Content Creator' | 'Community Manager' | 'Image Generator' | 'Caption Specialist';
  action: string;
  status: 'running' | 'success' | 'failed';
  details: string;
  timestamp: number;
}

export interface TrendItem {
  id: string;
  title: string;
  category: string;
  popularity: number;
  fitScore?: number;
  analyzedAngle?: string;
  source: string;
}

let dbPromise: Promise<IDBPDatabase> | null = null;

export function getDB() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        // Brand Profile
        if (!db.objectStoreNames.contains('brand')) {
          db.createObjectStore('brand', { keyPath: 'id' });
        }
        // Corpus for RAG
        if (!db.objectStoreNames.contains('corpus')) {
          db.createObjectStore('corpus', { keyPath: 'id' });
        }
        // Generated/Saved Drafts
        if (!db.objectStoreNames.contains('drafts')) {
          db.createObjectStore('drafts', { keyPath: 'id' });
        }
        // Social Media Comments
        if (!db.objectStoreNames.contains('comments')) {
          db.createObjectStore('comments', { keyPath: 'id' });
        }
        // Multi-Agent Logs
        if (!db.objectStoreNames.contains('agent_logs')) {
          db.createObjectStore('agent_logs', { keyPath: 'id' });
        }
        // Social media metrics / performance
        if (!db.objectStoreNames.contains('metrics')) {
          db.createObjectStore('metrics', { keyPath: 'key' });
        }
        // Active trends
        if (!db.objectStoreNames.contains('trends')) {
          db.createObjectStore('trends', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

// Helper database operations
export async function getValue<T>(storeName: string, key: string): Promise<T | undefined> {
  const db = await getDB();
  return db.get(storeName, key);
}

export async function setValue(storeName: string, value: any) {
  const db = await getDB();
  return db.put(storeName, value);
}

export async function deleteValue(storeName: string, key: string) {
  const db = await getDB();
  return db.delete(storeName, key);
}

export async function getAllValues<T>(storeName: string): Promise<T[]> {
  const db = await getDB();
  return db.getAll(storeName);
}

export async function clearStore(storeName: string) {
  const db = await getDB();
  return db.clear(storeName);
}
