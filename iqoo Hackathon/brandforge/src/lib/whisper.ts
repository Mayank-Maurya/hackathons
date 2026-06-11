// On-device audio transcription using Hugging Face Transformers.js Whisper
import { pipeline, AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';

let transcriber: AutomaticSpeechRecognitionPipeline | null = null;
let isInitializing = false;

export interface WhisperStatus {
  status: 'idle' | 'loading' | 'ready' | 'transcribing' | 'error';
  progress: number;
  message: string;
}

export async function initWhisper(onProgress?: (progress: number, msg: string) => void): Promise<AutomaticSpeechRecognitionPipeline> {
  if (transcriber) return transcriber;
  if (isInitializing) {
    throw new Error('Whisper is already initializing.');
  }

  isInitializing = true;
  try {
    if (onProgress) onProgress(10, 'Downloading on-device Whisper model (~75MB)...');
    
    // Multilingual whisper-tiny: small + fast on-device, and (unlike the .en model) it accepts
    // `task`/`language`, so it supports Hinglish (Hindi + English) voice input.
    const pipelineObj = await (pipeline as any)(
      'automatic-speech-recognition',
      'Xenova/whisper-tiny',
      {
        device: 'webgpu', // automatically fallbacks to WASM if webgpu isn't available
        progress_callback: (data: any) => {
          if (data.status === 'progress' && onProgress) {
            onProgress(Math.round(data.progress), `Downloading: ${data.file} (${Math.round(data.progress)}%)`);
          }
        }
      }
    );
    transcriber = pipelineObj as AutomaticSpeechRecognitionPipeline;

    if (onProgress) onProgress(100, 'Whisper model ready!');
    isInitializing = false;
    return transcriber;
  } catch (err: any) {
    isInitializing = false;
    console.error('Failed to load Whisper:', err);
    if (onProgress) onProgress(0, `Error loading model: ${err.message || err}`);
    throw err;
  }
}

/**
 * Decodes record audio blob to 16kHz Float32 mono audio tensor required by Whisper
 */
export async function decodeAudio(audioBlob: Blob): Promise<Float32Array> {
  const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)({
    sampleRate: 16000,
  });

  const arrayBuffer = await audioBlob.arrayBuffer();
  const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
  
  // Convert stereo/multi-channel to mono
  const channelData = audioBuffer.getChannelData(0);
  await audioContext.close();
  return channelData;
}

export async function transcribeAudio(audioBlob: Blob, onProgress?: (msg: string) => void): Promise<string> {
  if (!transcriber) {
    if (onProgress) onProgress('Initializing Whisper on the fly...');
    await initWhisper();
  }

  if (!transcriber) throw new Error('Whisper failed to initialize.');

  try {
    if (onProgress) onProgress('Decoding vocal recording to 16kHz mono...');
    const audioData = await decodeAudio(audioBlob);

    if (onProgress) onProgress('Transcribing audio on-device...');
    const result = await transcriber(audioData, {
      chunk_length_s: 30,
      stride_length_s: 5,
      task: 'transcribe', // transcribe in the spoken language (don't translate)
      // language intentionally omitted → Whisper auto-detects (handles Hinglish: Hindi + English)
    });

    const text = Array.isArray(result) ? result[0].text : (result as any).text;
    console.log('Transcribed Text:', text);
    return text || '';
  } catch (err) {
    console.error('Error during audio transcription:', err);
    throw err;
  }
}

export function destroyWhisper() {
  transcriber = null;
}
