import type { GoogleGenAI, Part } from '@google/genai';
import { Buffer } from 'buffer.js';

import type { CreateMusicOptions, CreateMusicPayload, CreateMusicResult } from '../../types/music';
import { imageUrlToBase64, readBlobWithLimit } from '../../utils/imageToBase64';
import { ssrfFetch } from '../../utils/ssrfFetch';

const maxBytes = 14 * 1024 * 1024;

export async function createGoogleMusic(
  client: GoogleGenAI,
  { model, params: p }: CreateMusicPayload,
  options?: CreateMusicOptions,
): Promise<CreateMusicResult> {
  const signal = options?.signal;
  const parts: Part[] = [];
  if (p.referenceAudioUrl) {
    const response = await ssrfFetch(
      p.referenceAudioUrl,
      { signal },
      { maxContentLength: maxBytes + 1 },
    );
    if (!response.ok) throw new Error('Unable to load reference audio');
    const bytes = Buffer.from(await (await readBlobWithLimit(response, maxBytes)).arrayBuffer());
    const wav =
      bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WAVE';
    const mp3 =
      bytes.toString('ascii', 0, 3) === 'ID3' || (bytes[0] === 255 && (bytes[1] & 224) === 224);
    if (!wav && !mp3) throw new Error('Lyria requires instrumental MP3 or WAV audio');
    parts.push({
      inlineData: { data: bytes.toString('base64'), mimeType: wav ? 'audio/wav' : 'audio/mpeg' },
    });
  }
  if (p.referenceImageUrl) {
    const { base64, mimeType } = await imageUrlToBase64(p.referenceImageUrl, { maxBytes, signal });
    if (!mimeType.startsWith('image/')) throw new Error('Expected a reference image');
    parts.push({ inlineData: { data: base64, mimeType } });
  }
  const text = [
    'Create an original song.',
    p.prompt,
    p.title && 'Title: ' + p.title,
    p.style && 'Style: ' + p.style,
    p.duration && 'Target duration in seconds: ' + p.duration,
    p.instrumental
      ? 'Instrumental only. No vocals.'
      : p.lyrics
        ? 'Sing these lyrics exactly:\n' + p.lyrics
        : p.lyricsOptimizer
          ? 'Write and sing original lyrics.'
          : '',
  ]
    .filter(Boolean)
    .join('\n');
  parts.push({ text });
  const wav = p.format === 'wav';
  const response = await client.models.generateContent({
    model,
    contents: [{ role: 'user', parts }],
    config: {
      abortSignal: signal,
      httpOptions: {
        apiVersion: 'v1beta',
        timeout: 300000,
        ...(wav && {
          extraBody: { generationConfig: { responseFormat: { audio: { mimeType: 'AUDIO_WAV' } } } },
        }),
      },
    },
  });
  const candidate = response.candidates?.[0];
  const audio = candidate?.content?.parts?.find((part) =>
    part.inlineData?.mimeType?.startsWith('audio/'),
  )?.inlineData;
  if (!audio?.data)
    throw new Error(
      'Lyria returned no audio: ' +
        (response.promptFeedback?.blockReason ?? candidate?.finishReason ?? 'empty response'),
    );
  const bytes = Uint8Array.from(Buffer.from(audio.data, 'base64'));
  return {
    status: 'success',
    tracks: [{ audio: bytes.buffer, contentType: audio.mimeType, title: p.title }],
  };
}
