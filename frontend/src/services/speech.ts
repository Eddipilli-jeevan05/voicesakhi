import { apiRequest } from './apiClient';
import { config } from '@/lib/config';

export interface TranscriptionData {
  transcript: string;
  languageCode: string;
  languageProbability: number | null;
  requestId: string | null;
  provider: 'sarvam';
  model: 'saaras:v4';
  mode: 'codemix' | 'transcribe';
}

export interface TranscriptionResponse {
  success: boolean;
  data: TranscriptionData;
}

export interface OrchestratorActionPlan {
  intent: string;
  entity: string;
  action: string;
  requiresConfirmation: boolean;
  confirmed: boolean;
  missingFields: string[];
  targetService: string;
}

export interface OrchestratorProcessResponse {
  status: 'draft' | 'confirmation_required' | 'success' | 'clarification_needed' | 'unsupported' | 'error';
  operationStatus?: 'draft' | 'confirmation_required' | 'success' | 'clarification_needed' | 'unsupported' | 'error';
  intent: string;
  message: string;
  displayText?: string;
  spokenText?: string;
  data: any;
  structuredResult?: any;
  requiresConfirmation?: boolean;
  operationId?: string;
  actionPlan: OrchestratorActionPlan;
  clarificationQuestion?: string | null;
  conversationId?: string;
  voiceResponse?: {
    en: string;
    te: string;
  };
}

export async function uploadAudioForTranscription(
  audioBlob: Blob,
  options: { language?: string; mode?: string } = {},
  token?: string | null
): Promise<TranscriptionResponse> {
  const formData = new FormData();
  // Ensure the file has an appropriate extension and audio MIME type
  const mimeType = audioBlob.type || 'audio/webm';
  const extension = mimeType.includes('wav') ? 'wav' : mimeType.includes('mp4') ? 'm4a' : 'webm';
  formData.append('file', audioBlob, `recording.${extension}`);

  if (options.language) {
    formData.append('language', options.language);
  }
  if (options.mode) {
    formData.append('mode', options.mode);
  }

  return apiRequest<TranscriptionResponse>(
    '/speech/transcribe',
    {
      method: 'POST',
      body: formData,
    },
    token
  );
}

export async function submitToOrchestrator(
  text: string,
  confirmed: boolean = false,
  overrideParameters?: Record<string, any>,
  token?: string | null,
  conversationId?: string | null
): Promise<{ status: string; data: OrchestratorProcessResponse }> {
  return apiRequest<{ status: string; data: OrchestratorProcessResponse }>(
    '/orchestrator/process',
    {
      method: 'POST',
      body: JSON.stringify({
        text,
        confirmed,
        overrideParameters,
        conversationId: conversationId || undefined,
      }),
    },
    token
  );
}

export async function resetConversationSession(
  token?: string | null
): Promise<{ status: string; data: { conversationId: string; message: string } }> {
  return apiRequest<{ status: string; data: { conversationId: string; message: string } }>(
    '/orchestrator/conversation/reset',
    {
      method: 'POST',
    },
    token
  );
}

/**
 * Request streaming text-to-speech synthesis using Sarvam Bulbul v4 Flash.
 * Returns raw audio/mpeg Blob.
 */
export async function synthesizeSpeechAudio(
  text: string,
  language?: string,
  token?: string | null,
  signal?: AbortSignal
): Promise<Blob> {
  const url = `${config.apiUrl}/speech/synthesize`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const normalizedLang =
    language && language !== 'unknown' && language.trim() !== ''
      ? language.trim()
      : undefined;

  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      text,
      language: normalizedLang,
    }),
    signal,
  });

  if (!response.ok) {
    let errorMsg = `Speech synthesis failed (${response.status})`;
    try {
      const errJson = await response.json();
      errorMsg = errJson.message || errorMsg;
    } catch {}
    throw new Error(errorMsg);
  }

  const arrayBuffer = await response.arrayBuffer();
  if (!arrayBuffer || arrayBuffer.byteLength === 0) {
    throw new Error('Received empty audio payload from speech synthesis service.');
  }

  return new Blob([arrayBuffer], { type: 'audio/mpeg' });
}
