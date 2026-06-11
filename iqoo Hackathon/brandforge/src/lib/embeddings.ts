// On-device RAG embeddings using Xenova/all-MiniLM-L6-v2 in Transformers.js
import { pipeline, FeatureExtractionPipeline } from '@huggingface/transformers';
import { getAllValues, setValue, CorpusItem } from './db';

let extractor: FeatureExtractionPipeline | null = null;
// Cache the in-flight init promise so concurrent callers share one load instead of racing.
let extractorPromise: Promise<FeatureExtractionPipeline> | null = null;

export async function initEmbeddings(onProgress?: (progress: number, msg: string) => void): Promise<FeatureExtractionPipeline> {
  if (extractor) return extractor;
  if (extractorPromise) return extractorPromise;

  extractorPromise = (async () => {
    // Transformers.js does NOT auto-fall back from WebGPU to WASM, so try each explicitly.
    const devices: Array<'webgpu' | 'wasm'> = ['webgpu', 'wasm'];
    let lastErr: any;

    for (const device of devices) {
      try {
        if (onProgress) onProgress(10, `Loading MiniLM-L6 embeddings on ${device.toUpperCase()} (~23MB)...`);

        const pipelineObj = await (pipeline as any)(
          'feature-extraction',
          'Xenova/all-MiniLM-L6-v2',
          {
            device,
            progress_callback: (data: any) => {
              if (data.status === 'progress' && onProgress) {
                onProgress(Math.round(data.progress), `Downloading embed model: ${data.file} (${Math.round(data.progress)}%)`);
              }
            }
          }
        );

        extractor = pipelineObj as FeatureExtractionPipeline;
        if (onProgress) onProgress(100, 'Embeddings model ready!');
        return extractor;
      } catch (err: any) {
        lastErr = err;
        console.warn(`Embeddings init failed on ${device}; trying next backend...`, err);
      }
    }

    extractorPromise = null; // allow a future retry
    console.error('Failed to load Embeddings pipeline on all backends:', lastErr);
    if (onProgress) onProgress(0, `Error loading embed model: ${lastErr?.message || lastErr}`);
    throw lastErr;
  })();

  return extractorPromise;
}

export async function generateEmbedding(text: string): Promise<number[]> {
  if (!extractor) {
    await initEmbeddings();
  }
  if (!extractor) throw new Error('Embeddings pipeline failed to initialize.');

  const result = await extractor(text, { pooling: 'mean', normalize: true });
  // Convert onnx tensor output to simple JS array
  const embedArray = Array.from(result.data as Float32Array);
  return embedArray;
}

export function cosineSimilarity(vecA: number[], vecB: number[]): number {
  if (vecA.length !== vecB.length) return 0;
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

export interface RAGMatch {
  item: CorpusItem;
  similarity: number;
}

export async function searchCorpus(queryText: string, topK = 3): Promise<RAGMatch[]> {
  await initEmbeddings();
  const queryEmbed = await generateEmbedding(queryText);
  const items = await getAllValues<CorpusItem>('corpus');

  const matches: RAGMatch[] = [];

  for (const item of items) {
    let embedding = item.embedding;

    // Backfill: seeded/imported items may have no vector yet. Embed once and persist
    // so the local vector DB becomes fully searchable on subsequent queries.
    if (!embedding || embedding.length === 0) {
      try {
        embedding = await generateEmbedding(item.text);
        await setValue('corpus', { ...item, embedding });
      } catch (err) {
        console.warn(`Could not backfill embedding for corpus item ${item.id}:`, err);
        continue;
      }
    }

    const similarity = cosineSimilarity(queryEmbed, embedding);
    matches.push({ item: { ...item, embedding }, similarity });
  }

  // Sort by similarity descending
  matches.sort((a, b) => b.similarity - a.similarity);
  return matches.slice(0, topK);
}
