// @vitest-environment node
import { EventEmitter } from 'node:events';

import { describe, expect, it, vi } from 'vitest';

import { LobeOpenAI } from './index';

const mock = vi.hoisted(() => ({ connect: vi.fn() }));

vi.mock('openai/realtime/ws', () => ({
  OpenAIRealtimeWS: class {
    constructor(...args: unknown[]) {
      return mock.connect(...args);
    }
  },
}));
vi.mock('../../utils/getModelPricing', () => ({ getModelPricing: async () => undefined }));

const input = '你好，今天阳光很好。';
const model = 'gpt-realtime-2.1-mini';
const voice = 'marin';
const makeRuntime = () => new LobeOpenAI({ apiKey: 'test', baseURL: 'https://proxy.example/v1' });

const fixture = (respond: (events: EventEmitter) => void) => {
  const events = new EventEmitter();
  const socket = new EventEmitter();
  const close = vi.fn();
  const send = vi.fn(() => respond(events));
  mock.connect.mockImplementationOnce(() => {
    queueMicrotask(() => events.emit('session.created', {}));
    return Object.assign(events, { close, send, socket });
  });
  const runtime = makeRuntime();
  const http = vi
    .spyOn(runtime.client.audio.speech, 'create')
    .mockRejectedValue(new Error('HTTP speech called'));
  return { close, http, runtime, send, socket };
};

describe('OpenAI Realtime speech', () => {
  it('uses the configured client, reads a script and joins only complete PCM into a WAV', async () => {
    const { runtime, send, close, http } = fixture((events) => {
      events.emit('response.output_audio.delta', { delta: 'AQI=' });
      events.emit('response.output_audio.delta', { delta: 'AwQ=' });
      events.emit('response.done', {
        response: {
          status: 'completed',
          usage: {
            input_tokens: 10,
            output_tokens: 5,
            total_tokens: 15,
            input_token_details: { text_tokens: 8, audio_tokens: 2 },
            output_token_details: { audio_tokens: 4, text_tokens: 1 },
          },
        },
      });
    });
    const onUsage = vi.fn();
    const result = await runtime.textToSpeech(
      { input, model, params: { format: 'wav', instructions: 'Calm.' }, voice },
      { onUsage },
    );
    expect(mock.connect).toHaveBeenCalledWith(expect.objectContaining({ model }), runtime.client);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        response: expect.objectContaining({
          audio: { output: { format: { rate: 24000, type: 'audio/pcm' }, voice } },
          input: [
            { content: [{ text: input, type: 'input_text' }], role: 'user', type: 'message' },
          ],
          instructions: expect.stringContaining('Calm.'),
          output_modalities: ['audio'],
        }),
        type: 'response.create',
      }),
    );
    expect(http).not.toHaveBeenCalled();
    expect(result.format).toBe('wav');
    const wav = Buffer.from(result.audio);
    expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
    expect(wav.readUInt32LE(24)).toBe(24000);
    expect([...wav.subarray(44)]).toEqual([1, 2, 3, 4]);
    expect(onUsage).toHaveBeenCalledWith(
      expect.objectContaining({ inputTextTokens: 8, outputAudioTokens: 4, totalTokens: 15 }),
    );
    expect(close).toHaveBeenCalledOnce();
  });

  it.each(['incomplete', 'empty', 'error', 'abort', 'close'])(
    'rejects %s without returning partial speech',
    async (kind) => {
      const controller = new AbortController();
      const { runtime, close, socket } = fixture((events) => {
        if (kind === 'error') return events.emit('error', new Error('rejected'));
        if (kind === 'abort') return controller.abort();
        if (kind === 'close') return socket.emit('close');
        if (kind === 'incomplete') events.emit('response.output_audio.delta', { delta: 'AQI=' });
        events.emit('response.done', {
          response: { status: kind === 'empty' ? 'completed' : 'incomplete' },
        });
      });
      const onUsage = vi.fn();
      await expect(
        runtime.textToSpeech({ input, model, voice }, { onUsage, signal: controller.signal }),
      ).rejects.toBeDefined();
      expect(onUsage).not.toHaveBeenCalled();
      expect(close).toHaveBeenCalledOnce();
    },
  );

  it('keeps other OpenAI models on the speech endpoint', async () => {
    const runtime = makeRuntime();
    const http = vi
      .spyOn(runtime.client.audio.speech, 'create')
      .mockResolvedValue(new Response('audio') as any);
    await runtime.textToSpeech({ input, model: 'tts-1', voice: 'alloy' });
    expect(http).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'tts-1' }),
      expect.anything(),
    );
  });
});
