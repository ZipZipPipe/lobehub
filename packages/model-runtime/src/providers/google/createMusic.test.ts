import type { GoogleGenAI } from '@google/genai';
import { expect, it, vi } from 'vitest';

import { createGoogleMusic } from './createMusic';

it('requests v1beta WAV and decodes audio after text without sending instrumental lyrics', async () => {
  const generateContent = vi.fn().mockResolvedValue({
    candidates: [
      {
        content: {
          parts: [{ text: 'plan' }, { inlineData: { mimeType: 'audio/wav', data: 'UklGRg==' } }],
        },
      },
    ],
  });
  const result = await createGoogleMusic(
    { models: { generateContent } } as unknown as GoogleGenAI,
    {
      model: 'lyria-4',
      params: { prompt: 'jazz', instrumental: true, lyrics: 'unused', duration: 60, format: 'wav' },
    },
  );
  expect(generateContent.mock.calls[0][0].config.httpOptions).toMatchObject({
    apiVersion: 'v1beta',
    extraBody: { generationConfig: { responseFormat: { audio: { mimeType: 'AUDIO_WAV' } } } },
  });
  expect(JSON.stringify(generateContent.mock.calls)).not.toContain('unused');
  expect(result).toMatchObject({
    status: 'success',
    tracks: [{ audio: new TextEncoder().encode('RIFF').buffer, contentType: 'audio/wav' }],
  });
});
it('rejects blocked responses', async () => {
  const generateContent = vi.fn().mockResolvedValue({ promptFeedback: { blockReason: 'SAFETY' } });
  await expect(
    createGoogleMusic({ models: { generateContent } } as unknown as GoogleGenAI, {
      model: 'lyria-3-clip-preview',
      params: { prompt: 'jazz' },
    }),
  ).rejects.toThrow('SAFETY');
});
