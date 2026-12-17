import type { AIText2MusicModelCard } from '../../types/aiModel';

const common = {
  instrumental: { default: false },
  lyrics: { default: null },
  prompt: { default: '' },
  style: { default: null },
  title: { default: null },
};

export const googleMusicModels: AIText2MusicModelCard[] = [
  {
    id: 'lyria-4',
    displayName: 'Lyria 4',
    enabled: true,
    description:
      '48 kHz stereo songs. Reference audio must be instrumental MP3 or WAV without voices.',
    parameters: {
      ...common,
      duration: { default: null, min: 45, max: 300, step: 1 },
      format: { default: 'mp3', enum: ['mp3', 'wav'] },
      referenceAudioUrl: {
        default: null,
        minDuration: 3,
        maxDuration: 300,
        maxFileSize: 14 * 1024 * 1024,
      },
    },
    pricing: { units: [{ name: 'musicGeneration', rate: 0.1, strategy: 'fixed', unit: 'song' }] },
    type: 'text2music',
  },
  {
    id: 'lyria-3.5',
    displayName: 'Lyria 3.5',
    enabled: true,
    description: 'Generate songs up to three minutes from text or an image.',
    parameters: {
      ...common,
      duration: { default: null, min: 1, max: 180, step: 1 },
      format: { default: 'mp3', enum: ['mp3', 'wav'] },
      referenceImageUrl: { default: null },
    },
    pricing: { units: [{ name: 'musicGeneration', rate: 0.08, strategy: 'fixed', unit: 'song' }] },
    type: 'text2music',
  },
  {
    id: 'lyria-3-clip-preview',
    displayName: 'Lyria 3 Clip',
    enabled: true,
    description: 'Generate a 30-second music clip from text or an image.',
    parameters: { ...common, referenceImageUrl: { default: null } },
    pricing: { units: [{ name: 'musicGeneration', rate: 0.04, strategy: 'fixed', unit: 'song' }] },
    type: 'text2music',
  },
];
