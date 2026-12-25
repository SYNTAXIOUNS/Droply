import type {
  AiCaptionRequest,
  AiCaptionResponse,
  AiGeneratedPlatformCaption,
  AiModelOption,
  AiRewriteRequest,
  AiRewriteResponse,
  AiStatusResponse,
  AiTone,
  Platform
} from '@droply/contracts';
import type { ServerConfig } from './config.js';

const MODEL_CATALOG: Record<string, AiModelOption> = {
  'qwen3.7-plus': {
    id: 'qwen3.7-plus',
    label: 'Qwen 3.7 Plus',
    tier: 'hemat',
    bestFor: 'Paling hemat untuk caption & hashtag harian'
  },
  'deepseek-v4.1-flash': {
    id: 'deepseek-v4.1-flash',
    label: 'DeepSeek V4.1 Flash',
    tier: 'hemat',
    bestFor: 'Cepat, tajam, cocok untuk hook & variasi multi-platform'
  },
  'glm-5.3-flash': {
    id: 'glm-5.3-flash',
    label: 'GLM 5.3 Flash',
    tier: 'hemat',
    bestFor: 'Alternatif cepat & ringan untuk konten singkat'
  },
  'claude-haiku-4.5': {
    id: 'claude-haiku-4.5',
    label: 'Claude Haiku 4.5',
    tier: 'seimbang',
    bestFor: 'Gaya bahasa natural & ringkas ala kreator'
  },
  'gpt-5.6-luna': {
    id: 'gpt-5.6-luna',
    label: 'GPT-5.6 Luna',
    tier: 'seimbang',
    bestFor: 'Kreatif & konsisten untuk copywriting sosmed'
  },
  'claude-sonnet-5.5': {
    id: 'claude-sonnet-5.5',
    label: 'Claude Sonnet 5.5',
    tier: 'premium',
    bestFor: 'Kualitas copywriting & storytelling terbaik'
  }
};

const TONE_LABELS: Record<AiTone, string> = {
  santai: 'santai, relatable, ramah Gen-Z, ringan tanpa terasa kaku',
  edukatif: 'informatif, ringkas, mudah disimpan/di-share, jelas poinnya',
  profesional: 'rapi, kredibel, persuasif sopan, cocok untuk brand & B2B',
  soft_sell: 'soft-selling natural, tidak memaksa, mengarah ke rasa penasaran & CTA',
  storytelling: 'naratif, membuka dengan emosi/situasi nyata, menutup dengan refleksi atau CTA'
};

export class AiServiceError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: 400 | 502 | 503 | 504 = 502,
    public readonly retryable = false
  ) {
    super(message);
    this.name = 'AiServiceError';
  }
}

export function getAiStatus(config: ServerConfig): AiStatusResponse {
  const models: AiModelOption[] = config.classai.allowedModels.map(
    (id) =>
      MODEL_CATALOG[id] ?? {
        id,
        label: id,
        tier: 'seimbang',
        bestFor: 'Model ClassAI Router'
      }
  );
  const defaultModel = config.classai.allowedModels.includes(config.classai.defaultModel)
    ? config.classai.defaultModel
    : models[0]?.id ?? 'deepseek-v4.1-flash';

  return {
    enabled: Boolean(config.classai.apiKey),
    provider: 'classai',
    defaultModel,
    models
  };
}

function resolveModel(requested: string | undefined, config: ServerConfig): string {
  const allowed = config.classai.allowedModels;
  if (requested && allowed.includes(requested)) {
    return requested;
  }
  if (requested && !allowed.includes(requested)) {
    throw new AiServiceError(
      'AI_MODEL_NOT_ALLOWED',
      `Model "${requested}" tidak masuk daftar model yang diizinkan server.`,
      400,
      false
    );
  }
  return allowed.includes(config.classai.defaultModel)
    ? config.classai.defaultModel
    : allowed[0] ?? 'deepseek-v4.1-flash';
}

interface ChatCompletionPayload {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;

  try {
    const parsed = JSON.parse(candidate);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // fallback: cari blok kurung kurawal pertama s/d terakhir
  }

  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start !== -1 && end > start) {
    try {
      const parsed = JSON.parse(candidate.slice(start, end + 1));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  return null;
}

function normalizeHashtags(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of input) {
    if (typeof item !== 'string') continue;
    const clean = item
      .trim()
      .replace(/^#+/, '')
      .replace(/\s+/g, '');
    if (!clean) continue;
    const tag = `#${clean}`;
    const key = tag.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(tag);
    }
  }
  return out.slice(0, 12);
}

async function callClassAiChat(
  config: ServerConfig,
  model: string,
  system: string,
  prompt: string,
  maxTokens: number,
  fetchImpl: typeof fetch = fetch
): Promise<{ content: string; usage?: AiCaptionResponse['usage'] }> {
  if (!config.classai.apiKey) {
    throw new AiServiceError(
      'AI_NOT_CONFIGURED',
      'CLASSAI_API_KEY belum diatur pada droply-server. Tambahkan key di file .env server untuk mengaktifkan AI Caption Studio.',
      503,
      false
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.classai.timeoutMs);

  try {
    const res = await fetchImpl(`${config.classai.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.classai.apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        temperature: 0.7,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: prompt }
        ]
      }),
      signal: controller.signal
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new AiServiceError(
        'AI_UPSTREAM_ERROR',
        `ClassAI Router mengembalikan status ${res.status}. ${errText ? errText.slice(0, 160) : ''}`.trim(),
        502,
        res.status >= 500 || res.status === 429
      );
    }

    const data = (await res.json()) as ChatCompletionPayload;
    const content = data.choices?.[0]?.message?.content?.trim();
    if (!content) {
      throw new AiServiceError(
        'AI_EMPTY_RESPONSE',
        'ClassAI Router tidak mengembalikan teks. Silakan coba lagi.',
        502,
        true
      );
    }

    return {
      content,
      usage: data.usage
        ? {
            promptTokens: data.usage.prompt_tokens,
            completionTokens: data.usage.completion_tokens,
            totalTokens: data.usage.total_tokens
          }
        : undefined
    };
  } catch (err) {
    if (err instanceof AiServiceError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new AiServiceError(
        'AI_TIMEOUT',
        'Permintaan ke ClassAI Router melewati batas waktu. Coba lagi sebentar ya.',
        504,
        true
      );
    }
    throw new AiServiceError(
      'AI_NETWORK_ERROR',
      err instanceof Error ? err.message : 'Gagal menghubungi ClassAI Router.',
      502,
      true
    );
  } finally {
    clearTimeout(timer);
  }
}

export async function generateAiCaptions(
  config: ServerConfig,
  input: AiCaptionRequest,
  fetchImpl: typeof fetch = fetch
): Promise<AiCaptionResponse> {
  const model = resolveModel(input.model, config);
  const langLabel = input.language === 'en' ? 'English' : 'Bahasa Indonesia';
  const platforms = input.platforms.length > 0 ? input.platforms : (['instagram', 'tiktok', 'youtube'] as Platform[]);

  const system = [
    'Kamu adalah Social Media Copywriter senior spesialis video pendek vertikal (Instagram Reels, TikTok, YouTube Shorts).',
    'Selalu balas HANYA dalam format JSON valid tanpa teks tambahan di luar JSON.',
    'Patuhi skema JSON berikut secara ketat:',
    '{',
    '  "masterCaption": "string (caption universal tanpa hashtag berlebihan, maksimal 450 karakter)",',
    '  "hooks": ["string (3 ide kalimat pembuka 3 detik pertama yang bikin berhenti scroll)"],',
    '  "hashtags": ["string (5-8 hashtag relevan diawali #)"],',
    '  "perPlatform": {',
    '    "instagram": { "caption": "string (estetik, CTA simpan/share)", "hashtags": ["#..."] },',
    '    "tiktok": { "caption": "string (punchy, memicu komentar)", "hashtags": ["#..."] },',
    '    "youtube": { "title": "string (maks 95 karakter, SEO + bikin klik)", "caption": "string (deskripsi singkat)", "hashtags": ["#shorts", "#..."] }',
    '  }',
    '}'
  ].join('\n');

  const details = [
    `Bahasa: ${langLabel}`,
    `Topik video: ${input.topic}`,
    `Gaya bahasa (tone): ${TONE_LABELS[input.tone]}`,
    `Platform tujuan: ${platforms.join(', ')}`,
    input.niche ? `Niche / kategori: ${input.niche}` : null,
    input.targetAudience ? `Target audiens: ${input.targetAudience}` : null,
    input.callToAction ? `Call to Action (CTA): ${input.callToAction}` : null,
    input.videoFileName ? `Nama file video: ${input.videoFileName}` : null,
    typeof input.durationSec === 'number' ? `Durasi video: ${Math.round(input.durationSec)} detik` : null
  ]
    .filter(Boolean)
    .join('\n');

  const { content, usage } = await callClassAiChat(config, model, system, details, 1400, fetchImpl);
  const parsed = extractJsonObject(content);

  if (!parsed) {
    return {
      model,
      masterCaption: content.slice(0, 1000),
      hooks: [],
      hashtags: [],
      perPlatform: {},
      usage
    };
  }

  const perPlatformRaw =
    parsed.perPlatform && typeof parsed.perPlatform === 'object'
      ? (parsed.perPlatform as Record<string, unknown>)
      : {};

  const perPlatform: Partial<Record<Platform, AiGeneratedPlatformCaption>> = {};
  for (const platform of platforms) {
    const entry = perPlatformRaw[platform];
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const caption = typeof obj.caption === 'string' ? obj.caption.trim() : '';
    const hashtags = normalizeHashtags(obj.hashtags);
    const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 100) : undefined;
    if (caption || title) {
      perPlatform[platform] = { caption, hashtags, ...(title ? { title } : {}) };
    }
  }

  const hooks = Array.isArray(parsed.hooks)
    ? parsed.hooks.filter((h): h is string => typeof h === 'string' && h.trim().length > 0).slice(0, 5)
    : [];

  return {
    model,
    masterCaption:
      typeof parsed.masterCaption === 'string' && parsed.masterCaption.trim()
        ? parsed.masterCaption.trim()
        : content.slice(0, 1000),
    hooks,
    hashtags: normalizeHashtags(parsed.hashtags),
    perPlatform,
    usage
  };
}

export async function rewriteAiCaption(
  config: ServerConfig,
  input: AiRewriteRequest,
  fetchImpl: typeof fetch = fetch
): Promise<AiRewriteResponse> {
  const model = resolveModel(input.model, config);
  const langLabel = input.language === 'en' ? 'English' : 'Bahasa Indonesia';

  const system = [
    'Kamu adalah editor copywriting video pendek untuk kreator.',
    'Tulis ulang caption sesuai instruksi tanpa mengubah makna inti.',
    'Balas HANYA JSON valid dengan format: { "rewritten": "string", "hashtags": ["#..."] }'
  ].join('\n');

  const prompt = [
    `Bahasa: ${langLabel}`,
    `Gaya bahasa (tone): ${TONE_LABELS[input.tone]}`,
    input.platform ? `Platform fokus: ${input.platform}` : null,
    input.instruction ? `Instruksi tambahan: ${input.instruction}` : null,
    'Caption asli:',
    input.text
  ]
    .filter(Boolean)
    .join('\n');

  const { content, usage } = await callClassAiChat(config, model, system, prompt, 800, fetchImpl);
  const parsed = extractJsonObject(content);

  if (!parsed || typeof parsed.rewritten !== 'string') {
    return {
      model,
      rewritten: content,
      hashtags: [],
      usage
    };
  }

  return {
    model,
    rewritten: parsed.rewritten.trim(),
    hashtags: normalizeHashtags(parsed.hashtags),
    usage
  };
}
