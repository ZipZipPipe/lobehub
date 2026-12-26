import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ToolExecutionContext } from '../../types';

const mockToolsEnv = vi.hoisted(() => ({
  MULTIMODAL_UNDERSTANDING_IMAGE_FORMATS: ['image/png', 'image/jpeg'],
  MULTIMODAL_UNDERSTANDING_MODEL: 'media-model',
  MULTIMODAL_UNDERSTANDING_PROVIDER: 'test-provider',
}));
const mockChat = vi.hoisted(() => vi.fn());
const mockImageUrlToBase64 = vi.hoisted(() => vi.fn());
const mockModels = vi.hoisted(() => [
  {
    abilities: { audio: true, video: true, vision: true },
    id: 'media-model',
    providerId: 'test-provider',
  },
  {
    abilities: { audio: false, video: false, vision: true },
    id: 'image-model',
    providerId: 'test-provider',
  },
]);

vi.mock('@/envs/tools', () => ({ toolsEnv: mockToolsEnv }));
vi.mock('@/server/modules/ModelRuntime', () => ({
  initModelRuntimeFromDB: async () => ({ chat: mockChat }),
}));
vi.mock('@lobechat/model-runtime', () => ({ consumeStreamUntilDone: async () => {} }));
vi.mock('@lobechat/utils', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  imageUrlToBase64: (...args: unknown[]) => mockImageUrlToBase64(...args),
}));
vi.mock('@/business/client/model-bank/loadModels', () => ({ loadModels: async () => mockModels }));
vi.mock('model-bank', () => ({ LOBE_DEFAULT_MODEL_LIST: mockModels }));

const { lobeAgentRuntime } = await import('../lobeAgent');

const context: ToolExecutionContext = {
  messageId: 'msg-1',
  serverDB: {} as any,
  toolManifestMap: {},
  userId: 'user-1',
};

// A LobeHub file link carries no extension, so its type is unknown until read.
const FILE_URL = 'https://example.com/f/file_abc';

describe('analyzeMedia with an extensionless url', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockToolsEnv.MULTIMODAL_UNDERSTANDING_MODEL = 'media-model';
    mockToolsEnv.MULTIMODAL_UNDERSTANDING_PROVIDER = 'test-provider';
    mockChat.mockImplementation(async (_payload, options) => {
      options?.callback?.onText?.('media answer');
      return new Response('ok');
    });
  });

  it.each([
    ['audio/mpeg', { audio_url: { url: FILE_URL }, type: 'audio_url' }],
    ['video/mp4', { type: 'video_url', video_url: { url: FILE_URL } }],
  ])('sends %s as its real type', async (mimeType, part) => {
    mockImageUrlToBase64.mockResolvedValue({ base64: 'SUQz', mimeType });

    const result = await lobeAgentRuntime
      .factory(context)
      .analyzeMedia({ question: 'what is this?', urls: [FILE_URL] });

    expect(result.success).toBe(true);
    expect(mockChat.mock.calls[0][0].messages[0].content).toContainEqual(part);
  });

  it.each([
    ['google', 'gemini-helium', 'minimal'],
    ['google', 'gemini-3.5-flash-lite', undefined],
    ['test-provider', 'gemini-helium', undefined],
  ] as const)(
    'sets the audio reasoning level only for Google Helium (%s/%s)',
    async (provider, model, effort) => {
      mockToolsEnv.MULTIMODAL_UNDERSTANDING_PROVIDER = provider;
      mockToolsEnv.MULTIMODAL_UNDERSTANDING_MODEL = model;

      mockImageUrlToBase64.mockResolvedValue({ base64: 'SUQz', mimeType: 'audio/mpeg' });
      const result = await lobeAgentRuntime.factory(context).analyzeMedia({
        question: 'Transcribe this recording.',
        urls: [FILE_URL],
      });

      expect(result.content).toBe('media answer');
      const [payload] = mockChat.mock.calls[0];
      expect(payload).toMatchObject({ max_tokens: 4096, model, stream: false });
      if (effort) expect(payload.reasoning_effort).toBe(effort);
      else expect(payload).not.toHaveProperty('reasoning_effort');
    },
  );

  it('names the missing ability when the model cannot take the real type', async () => {
    mockToolsEnv.MULTIMODAL_UNDERSTANDING_MODEL = 'image-model';
    mockImageUrlToBase64.mockResolvedValue({ base64: 'SUQz', mimeType: 'audio/mpeg' });

    const result = await lobeAgentRuntime
      .factory(context)
      .analyzeMedia({ question: 'what is this?', urls: [FILE_URL] });

    expect(result).toMatchObject({
      error: { code: 'MULTIMODAL_MODEL_AUDIO_UNSUPPORTED' },
      success: false,
    });
    expect(mockChat).not.toHaveBeenCalled();
  });
});
