import type { AIASRModelCard } from '../../types';

/**
 * Dedicated Gemini speech-to-text models billed per audio input token and text output token.
 * @see https://ai.google.dev/gemini-api/docs/pricing
 */
export const googleASRModels: AIASRModelCard[] = [
  {
    contextWindowTokens: 1_048_576,
    description: 'Transcribe recorded audio with Gemini Transcribe 1 in up to 93 languages.',
    displayName: 'Gemini Transcribe 1',
    id: 'gemini-transcribe-1',
    isOfficial: true,
    maxOutput: 262_144,
    pricing: {
      units: [
        { name: 'audioInput', rate: 1.25, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'textOutput', rate: 7.5, strategy: 'fixed', unit: 'millionTokens' },
      ],
    },
    type: 'asr',
  },
  {
    description:
      'Gemini 3.5 Transcribe is Google’s dedicated speech-to-text model for accurate multilingual audio transcription.',
    displayName: 'Gemini 3.5 Transcribe',
    enabled: true,
    id: 'gemini-3.5-transcribe',
    isOfficial: true,
    pricing: {
      units: [
        { name: 'audioInput', rate: 2, strategy: 'fixed', unit: 'millionTokens' },
        { name: 'textOutput', rate: 12, strategy: 'fixed', unit: 'millionTokens' },
      ],
    },
    type: 'asr',
  },
];
