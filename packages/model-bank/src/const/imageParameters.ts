import type { ModelParamsSchema } from '../standard-parameters';

const NANO_BANANA_ASPECT_RATIOS = [
  'auto',
  '1:1', // 1024x1024 / 2048x2048 / 4096x4096
  '2:3', // 848x1264 / 1696x2528 / 3392x5056
  '3:2', // 1264x848 / 2528x1696 / 5056x3392
  '3:4', // 896x1200 / 1792x2400 / 3584x4800
  '4:3', // 1200x896 / 2400x1792 / 4800x3584
  '4:5', // 928x1152 / 1856x2304 / 3712x4608
  '5:4', // 1152x928 / 2304x1856 / 4608x3712
  '9:16', // 768x1376 / 1536x2752 / 3072x5504
  '16:9', // 1376x768 / 2752x1536 / 5504x3072
  '21:9', // 1584x672 / 3168x1344 / 6336x2688
];

const NANO_BANANA_2_ASPECT_RATIOS = [...NANO_BANANA_ASPECT_RATIOS, '1:4', '4:1', '1:8', '8:1'];

// OpenAI /v1/images/edits accepts up to 16 input images for gpt-image-* models.
// https://platform.openai.com/docs/api-reference/images/createEdit
const GPT_IMAGE_MAX_REFERENCE_IMAGES = 16;

export const gptImage1Schema: ModelParamsSchema = {
  imageUrls: {
    default: [],
    maxCount: GPT_IMAGE_MAX_REFERENCE_IMAGES,
    maxFileSize: 5 * 1024 * 1024,
  },
  prompt: { default: '' },
  size: {
    default: 'auto',
    enum: ['auto', '1024x1024', '1536x1024', '1024x1536'],
  },
};

export const gptImage2Schema: ModelParamsSchema = {
  background: {
    default: 'auto',
    enum: ['auto', 'opaque', 'transparent'],
  },
  imageUrls: {
    default: [],
    maxCount: GPT_IMAGE_MAX_REFERENCE_IMAGES,
    maxFileSize: 5 * 1024 * 1024,
  },
  prompt: { default: '' },
  quality: {
    default: 'medium',
    enum: ['auto', 'low', 'medium', 'high'],
  },
  size: {
    default: 'auto',
    enum: [
      'auto',
      '1024x1024',
      '1536x1024',
      '1024x1536',
      '2048x2048',
      '2048x1152',
      '1152x2048',
      '2128x912',
      '912x2128',
      '4256x1824',
      '1824x4256',
      '3840x2160',
      '2160x3840',
    ],
  },
};

export const gptImage25Schema: ModelParamsSchema = {
  background: {
    default: 'auto',
    enum: ['auto', 'opaque', 'transparent'],
  },
  imageUrls: { default: [], maxCount: 16, maxFileSize: 50 * 1024 * 1024 },
  moderation: {
    default: 'auto',
    enum: ['auto', 'low'],
  },
  outputCompression: {
    default: 100,
    max: 100,
    min: 0,
    step: 1,
  },
  outputFormat: {
    default: 'png',
    enum: ['png', 'jpeg', 'webp'],
  },
  prompt: { default: '' },
  quality: {
    default: 'auto',
    enum: ['auto', 'low', 'medium', 'high', 'xhigh', 'max'],
  },
  size: {
    custom: {
      aspectRatioMax: 3,
      aspectRatioMin: 1 / 3,
      maxEdge: 3840,
      maxPixels: 8_294_400,
      minPixels: 655_360,
      step: 16,
    },
    default: 'auto',
    enum: ['auto', '1024x1024', '1536x1024', '1024x1536'],
  },
};

// 4K presets fit OpenAI's 8,294,400-pixel budget and 3840px edge limit.
// Non-16:9 ratios use the largest exact ratio on the 16px grid within those limits.
export const GPT_IMAGE_26_SIZE_PRESETS = [
  ['9:16', '2K', '1152x2048'],
  ['9:16', '4K', '2160x3840'],
  ['16:9', '2K', '2048x1152'],
  ['16:9', '4K', '3840x2160'],
  ['4:3', '2K', '2048x1536'],
  ['4:3', '4K', '3264x2448'],
  ['3:4', '2K', '1536x2048'],
  ['3:4', '4K', '2448x3264'],
  ['1:1', '2K', '2048x2048'],
  ['1:1', '4K', '2880x2880'],
  ['3:2', '2K', '2016x1344'],
  ['3:2', '4K', '3504x2336'],
  ['2:3', '2K', '1344x2016'],
  ['2:3', '4K', '2336x3504'],
  ['21:9', '2K', '2016x864'],
  ['21:9', '4K', '3808x1632'],
  ['9:21', '2K', '864x2016'],
  ['9:21', '4K', '1632x3808'],
  ['5:4', '2K', '2080x1664'],
  ['5:4', '4K', '3200x2560'],
  ['4:5', '2K', '1664x2080'],
  ['4:5', '4K', '2560x3200'],
  ['2:1', '2K', '2048x1024'],
  ['2:1', '4K', '3840x1920'],
  ['1:2', '2K', '1024x2048'],
  ['1:2', '4K', '1920x3840'],
].map(([aspectRatio, resolution, value]) => ({ aspectRatio, resolution, value }));

/** All current GPT Image 2.6 generation/edit controls. */
export const gptImage26Schema: ModelParamsSchema = {
  ...gptImage25Schema,
  complexity: { default: 'high', enum: ['low', 'medium', 'high'] },
  frameCount: { default: 9, max: 16, min: 2, step: 1 },
  frameDurationMs: { default: 200, max: 2000, min: 20, step: 10 },
  markupUrl: { default: '' },
  maskUrl: { default: '' },
  outputFormat: { default: 'png', enum: ['png', 'jpeg', 'webp', 'gif', 'svg'] },
  partialImages: { default: 0, min: 0, max: 3, step: 1 },
  safetyIdentifier: { default: '' },
  size: {
    ...gptImage25Schema.size!,
    enum: [
      'auto',
      '1024x1024',
      '1536x1024',
      '1024x1536',
      ...GPT_IMAGE_26_SIZE_PRESETS.map(({ value }) => value),
    ],
    presets: GPT_IMAGE_26_SIZE_PRESETS,
  },
  stream: { default: false },
  svgModel: { default: '' },
  svgReasoningEffort: {
    default: 'auto',
    enum: ['auto', 'none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'],
  },
};

export const nanoBananaParameters: ModelParamsSchema = {
  aspectRatio: {
    default: 'auto',
    enum: NANO_BANANA_ASPECT_RATIOS,
  },
  imageUrls: {
    default: [],
  },
  prompt: { default: '' },
};

export const nanoBananaProParameters: ModelParamsSchema = {
  aspectRatio: {
    default: 'auto',
    enum: NANO_BANANA_ASPECT_RATIOS,
  },
  imageUrls: {
    default: [],
  },
  prompt: { default: '' },
  resolution: {
    default: '1K',
    enum: ['1K', '2K', '4K'],
  },
};

// Nano Banana 2 Lite has no resolution control (fixed 1K output)
export const nanoBanana2LiteParameters: ModelParamsSchema = {
  aspectRatio: {
    default: 'auto',
    enum: NANO_BANANA_2_ASPECT_RATIOS,
  },
  imageUrls: {
    default: [],
  },
  prompt: { default: '' },
  thinkingLevel: {
    default: 'minimal',
    enum: ['minimal', 'high'],
  },
};

export const nanoBanana2Parameters: ModelParamsSchema = {
  aspectRatio: {
    default: 'auto',
    enum: NANO_BANANA_2_ASPECT_RATIOS,
  },
  imageUrls: {
    default: [],
  },
  prompt: { default: '' },
  resolution: {
    default: '1K',
    // Gemini image generation API accepts `"512" | "1K" | "2K" | "4K"`.
    // See https://ai.google.dev/gemini-api/docs/image-generation
    enum: ['512', '1K', '2K', '4K'],
  },
  thinkingLevel: {
    default: 'minimal',
    enum: ['minimal', 'high'],
  },
};

export const nanoBanana21Parameters: ModelParamsSchema = {
  ...nanoBanana2Parameters,
  resolution: { default: '1K', enum: ['1K', '2K', '4K'] },
  // https://ai.google.dev/gemini-api/docs/image-generation#thinking-levels
  thinkingLevel: { default: 'medium', enum: ['minimal', 'medium', 'high'] },
};

/** Image task that splits the reference image into stacked layers. */
export const IMAGE_TASK_LAYERS = 'layers';

/**
 * Upper bound of images one layer decomposition returns: the background plate plus up
 * to 6 foreground layers. Used to size the up-front budget hold.
 * @see https://docs.cloud.google.com/gemini/platform/models/capabilities/transparent-images
 */
export const MAX_IMAGE_LAYERS = 7;

/**
 * Nano Banana 3 adds 8K output and layer decomposition on top of Nano Banana 2.1.
 * @see https://aistudio.google.com/docs/models/gemini-nano-banana-3
 */
export const nanoBanana3Parameters: ModelParamsSchema = {
  ...nanoBanana21Parameters,
  imageTask: { default: 'generate', enum: ['generate', IMAGE_TASK_LAYERS] },
  // Google, fal and WaveSpeed all count 3 to 6 layers with the background included
  layerCount: { default: null, max: 6, min: 3 },
  resolution: { default: '1K', enum: ['1K', '2K', '4K', '8K'] },
};
