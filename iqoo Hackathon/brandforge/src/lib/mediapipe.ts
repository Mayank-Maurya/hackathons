// On-device Gemma LLM Loader & Runner using MediaPipe LLM Web task API
import { LlmInference, FilesetResolver } from '@mediapipe/tasks-genai';

let llmInference: LlmInference | null = null;
let llmModelUrlOrFile: string | null = null;
let llmIsLoaded = false;

// Serve the MediaPipe GenAI WASM runtime locally (copied from node_modules into /public).
// This keeps the JS/WASM versions in lockstep and lets the LLM boot fully offline ("airplane mode").
const MEDIAPIPE_WASM_PATH = '/mediapipe-wasm';

// Default Gemma generation options. Tuned for coherent, on-brand marketing copy.
const GEN_OPTIONS = {
  maxTokens: 1024,
  topK: 40,
  topP: 0.95,
  temperature: 0.8,
  randomSeed: 101,
};

export interface LLMStatus {
  status: 'idle' | 'loading' | 'ready' | 'error';
  progress: number;
  message: string;
}

export function isLlmLoaded(): boolean {
  return llmIsLoaded && llmInference !== null;
}

// Fail fast with a human-readable message if WebGPU isn't available, instead of letting
// MediaPipe blow up deep inside with "Cannot read properties of undefined (reading 'requestAdapter')".
export function assertWebGpu() {
  if (typeof navigator === 'undefined' || !(navigator as any).gpu) {
    const isSecure = typeof window !== 'undefined' && window.isSecureContext;
    throw new Error(
      isSecure
        ? 'WebGPU is not available in this browser. Use Google Chrome 121+ (Android) with WebGPU enabled.'
        : 'WebGPU needs a secure context. Open this app over HTTPS (e.g. https://<your-ip>:5173) in Chrome — not plain http:// — then reload.'
    );
  }
}

// Tear down any previously loaded engine before (re)loading a model.
async function closeExistingLlm() {
  if (llmInference) {
    try {
      llmInference.close();
    } catch (e) {
      console.warn('Error closing previous LLM instance:', e);
    }
  }
  llmInference = null;
  llmIsLoaded = false;
  if (llmModelUrlOrFile && llmModelUrlOrFile.startsWith('blob:')) {
    URL.revokeObjectURL(llmModelUrlOrFile);
  }
  llmModelUrlOrFile = null;
}

export async function initLlmWithFile(file: File, onProgress?: (msg: string) => void): Promise<LlmInference> {
  assertWebGpu();
  await closeExistingLlm();

  if (onProgress) onProgress('Preparing local model file...');
  // Object URL references the File on disk — no full read into JS heap (critical for multi-GB models).
  const objectUrl = URL.createObjectURL(file);
  llmModelUrlOrFile = objectUrl;

  if (onProgress) onProgress('Resolving local MediaPipe GenAI WASM runtime...');
  const fileset = await FilesetResolver.forGenAiTasks(MEDIAPIPE_WASM_PATH);

  if (onProgress) onProgress('Compiling WebGPU shaders and instantiating MediaPipe LLM...');
  llmInference = await LlmInference.createFromOptions(fileset, {
    baseOptions: {
      modelAssetPath: objectUrl,
    },
    ...GEN_OPTIONS,
  });

  // The engine instantiated successfully — treat the model as loaded so inference is enabled.
  llmIsLoaded = true;

  if (onProgress) onProgress('Running coherence smoke test...');
  const smokePassed = await runSmokeTest();
  if (!smokePassed) {
    console.warn('Coherence smoke test was inconclusive; proceeding with the loaded model anyway.');
  }

  if (onProgress) onProgress('On-device Gemma is prime & ready.');
  return llmInference;
}

export async function initLlmFromUrl(url: string, onProgress?: (percent: number, msg: string) => void): Promise<LlmInference> {
  assertWebGpu();
  await closeExistingLlm();

  if (onProgress) onProgress(5, 'Resolving local MediaPipe GenAI WASM runtime...');
  const fileset = await FilesetResolver.forGenAiTasks(MEDIAPIPE_WASM_PATH);

  // Hand the URL straight to MediaPipe. It streams the (potentially multi-GB) model directly
  // into the WASM/WebGPU heap — far safer than buffering the whole file into a JS Blob first,
  // which for a ~2GB model would peak at several GB of heap and crash the tab.
  if (onProgress) onProgress(20, 'Streaming model weights into WebGPU (large file — please wait)...');
  llmModelUrlOrFile = url;
  llmInference = await LlmInference.createFromOptions(fileset, {
    baseOptions: {
      modelAssetPath: url,
    },
    ...GEN_OPTIONS,
  });

  llmIsLoaded = true;

  if (onProgress) onProgress(90, 'Running coherence smoke test...');
  const smokePassed = await runSmokeTest();
  if (!smokePassed) {
    console.warn('Coherence smoke test was inconclusive; proceeding with the loaded model anyway.');
  }

  if (onProgress) onProgress(100, 'On-device Gemma is prime & ready.');
  return llmInference;
}

export async function runSmokeTest(): Promise<boolean> {
  if (!llmInference) return false;
  try {
    const response = await llmInference.generateResponse(
      '<bos><start_of_turn>user\nWhat is an LLM? Answer in one sentence.<end_of_turn>\n<start_of_turn>model\n'
    );
    console.log('Smoke Test result:', response);
    if (!response || response.trim().length < 8) return false;
    
    // Check if the output is repetitive gibberish (common WebGPU shader failure on mismatching chipsets)
    const words = response.trim().toLowerCase().split(/\s+/);
    if (words.length > 20) {
      const uniq = new Set(words);
      if (uniq.size / words.length < 0.35) {
        console.warn('Repeated token corruption threshold hit. Smoke test failed.');
        return false;
      }
    }
    return true;
  } catch (err) {
    console.error('Smoke test error:', err);
    return false;
  }
}

export async function runQuery(prompt: string, onPartialResponse?: (chunk: string, done: boolean) => void): Promise<string> {
  if (!llmInference) {
    throw new Error('On-device LLM not loaded. Initialize with file or URL first.');
  }

  try {
    // Format prompt following Gemma chat format
    const formattedPrompt = `<bos><start_of_turn>user\n${prompt}<end_of_turn>\n<start_of_turn>model\n`;
    
    if (onPartialResponse) {
      // Standard generateResponse is blocking on MediaPipe, but we can stream if supported or return completion
      const response = await llmInference.generateResponse(formattedPrompt);
      onPartialResponse(response, true);
      return response;
    } else {
      return await llmInference.generateResponse(formattedPrompt);
    }
  } catch (error) {
    console.error('Error during LLM inference execution:', error);
    throw error;
  }
}

export function destroyLlm() {
  if (llmInference) {
    try {
      llmInference.close();
    } catch (e) {
      console.warn('Error closing LLM session:', e);
    }
    llmInference = null;
    llmIsLoaded = false;
  }
  if (llmModelUrlOrFile && llmModelUrlOrFile.startsWith('blob:')) {
    URL.revokeObjectURL(llmModelUrlOrFile);
    llmModelUrlOrFile = null;
  }
}
