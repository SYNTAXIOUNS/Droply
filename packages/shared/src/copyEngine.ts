import { PLATFORM_LIMITS, safeTruncateText } from './platformLimits.js';
import {
  CopyBatchRequestSchema,
  type CopyBatchRequest,
  type CopyBatchResult,
  type CopyTierLayer,
  type MentionContact,
  type MissingMention,
  type OverrideMode,
  type Platform,
  type RenderedTargetCopy,
  type SimilarityPair
} from './schemas.js';

/**
 * Deterministic 32-bit FNV-1a string hash untuk membentuk seed PRNG konsisten
 * agar teks hasil preview selalu identik dengan teks yang benar-benar diunggah.
 */
export function hashSeedString(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/**
 * Mulberry32 deterministic PRNG mengembalikan angka [0, 1).
 */
export function createSeededRng(seed: string): () => number {
  let state = hashSeedString(seed) || 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Parser nested Spintax `{a|b|{c|d}}` dari terdalam ke terluar secara deterministik.
 * Mendukung escape `\{` / `\}` tidak merusak kurung ganda variabel `{{...}}`.
 */
export function renderNestedSpintax(input: string, rng: () => number): string {
  // Lindungi placeholder variabel `{{...}}` agar tidak disentuh parser Spintax
  const placeholders: string[] = [];
  let working = input.replace(/\{\{([^{}]+)\}\}/g, (match) => {
    const idx = placeholders.push(match) - 1;
    return `\u0000VAR_${idx}\u0000`;
  });

  // Ulangi resolusi grup `{...}` terdalam (tanpa `{` atau `}` di dalamnya)
  const innermostGroup = /\{([^{}]+)\}/g;
  for (let depth = 0; depth < 24; depth++) {
    if (!innermostGroup.test(working)) break;
    innermostGroup.lastIndex = 0;
    let changed = false;
    working = working.replace(innermostGroup, (fullMatch, body: string) => {
      if (!body.includes('|')) {
        // Bukan spintax jika tidak ada pemisah `|`
        return fullMatch;
      }
      changed = true;
      const options = body.split('|');
      const idx = Math.floor(rng() * options.length);
      return options[idx] ?? options[0] ?? '';
    });
    if (!changed) break;
  }

  // Kembalikan placeholder variabel
  return working.replace(/\u0000VAR_(\d+)\u0000/g, (_m, idxStr: string) => {
    const idx = Number(idxStr);
    return placeholders[idx] ?? '';
  });
}

/**
 * Resolve `{{@alias}}` menjadi `@handle_sesuai_platform` dari kamus MentionContact.
 * Mengembalikan teks teresolusi, daftar mention sukses, dan daftar missingMentions.
 */
export function resolveSmartMentions(params: {
  text: string;
  platform: Platform;
  contacts: readonly MentionContact[];
  missingPolicy: 'fallback_display_name' | 'block';
}): {
  text: string;
  resolved: Array<{ alias: string; output: string }>;
  missing: MissingMention[];
} {
  const { text, platform, contacts, missingPolicy } = params;
  const contactMap = new Map<string, MentionContact>();
  for (const contact of contacts) {
    contactMap.set(contact.alias.toLowerCase(), contact);
  }

  const resolved: Array<{ alias: string; output: string }> = [];
  const missing: MissingMention[] = [];

  const replaced = text.replace(/\{\{@([a-zA-Z0-9_.-]+)\}\}/g, (_match, rawAlias: string) => {
    const key = rawAlias.toLowerCase();
    const contact = contactMap.get(key);
    if (!contact) {
      missing.push({
        alias: rawAlias,
        platform,
        reason: 'alias_not_found'
      });
      return missingPolicy === 'fallback_display_name' ? rawAlias : `{{@${rawAlias}}}`;
    }

    const platformHandle = contact.handles.find((h) => h.platform === platform);
    if (!platformHandle || !platformHandle.handleWithoutAt.trim()) {
      missing.push({
        alias: rawAlias,
        displayName: contact.displayName,
        platform,
        reason: 'missing_platform_handle'
      });
      return missingPolicy === 'fallback_display_name'
        ? contact.displayName
        : `{{@${rawAlias}}}`;
    }

    const normalized = `@${platformHandle.handleWithoutAt.replace(/^@+/, '').trim()}`;
    resolved.push({ alias: contact.alias, output: normalized });
    return normalized;
  });

  return { text: replaced, resolved, missing };
}

/**
 * Interpolasi variabel dinamis `{{judul}}`, `{{brand}}`, `{{tanggal}}`, `{{hari}}`,
 * `{{cta}}`, `{{link_bio}}`, `{{akun_pengirim}}`, `{{urutan_batch}}`.
 */
export function renderDynamicVariables(
  text: string,
  variables: Record<string, string>
): string {
  return text.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (match, rawKey: string) => {
    const key = rawKey.toLowerCase();
    const val = variables[key];
    return val !== undefined ? val : match;
  });
}

/**
 * Rotasi hashtag unik secara deterministik berdasarkan PRNG dan menghormati batas platform.
 */
export function pickRotatedHashtags(params: {
  pools: ReadonlyArray<{ id: string; tags: string[] }>;
  selectedPoolIds: readonly string[];
  requestedCount: number;
  maxAllowed: number;
  exclude?: readonly string[];
  rng: () => number;
}): string[] {
  const { pools, selectedPoolIds, requestedCount, maxAllowed, rng } = params;
  if (requestedCount <= 0 || selectedPoolIds.length === 0 || maxAllowed <= 0) {
    return [];
  }

  const seen = new Set((params.exclude ?? []).map((tag) => tag.toLowerCase()));
  const candidates: string[] = [];
  for (const poolId of selectedPoolIds) {
    const pool = pools.find((p) => p.id === poolId);
    if (!pool) continue;
    for (const rawTag of pool.tags) {
      const cleaned = rawTag.trim();
      if (!cleaned) continue;
      const formatted = cleaned.startsWith('#') ? cleaned : `#${cleaned}`;
      const lower = formatted.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        candidates.push(formatted);
      }
    }
  }

  // Fisher-Yates shuffle deterministik
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = candidates[i];
    const swapVal = candidates[j];
    if (tmp !== undefined && swapVal !== undefined) {
      candidates[i] = swapVal;
      candidates[j] = tmp;
    }
  }

  const limit = Math.min(requestedCount, maxAllowed, candidates.length);
  return candidates.slice(0, limit);
}

/**
 * Menghitung token normalisasi untuk Jaccard similarity check antar caption dalam batch.
 */
function tokenizeForSimilarity(text: string): Set<string> {
  const cleaned = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}#@]+/gu, ' ')
    .trim();
  if (!cleaned) return new Set();
  const tokens = cleaned.split(/\s+/).filter((t) => t.length > 1);
  return new Set(tokens);
}

export function calculateJaccardSimilarity(textA: string, textB: string): number {
  const setA = tokenizeForSimilarity(textA);
  const setB = tokenizeForSimilarity(textB);
  if (setA.size === 0 && setB.size === 0) return 100;
  if (setA.size === 0 || setB.size === 0) return 0;

  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : Math.round((intersection / union) * 100);
}

function resolve3TierField(
  globalVal: string,
  platformLayer: CopyTierLayer | undefined,
  accountLayer: CopyTierLayer | undefined,
  field: 'title' | 'caption' | 'firstComment'
): { value: string; inheritedFrom: 'global' | 'platform' | 'account'; mode: OverrideMode } {
  if (accountLayer && accountLayer.mode !== 'inherit') {
    const v = accountLayer[field];
    if (v !== undefined) {
      return { value: v, inheritedFrom: 'account', mode: accountLayer.mode };
    }
  }
  if (platformLayer && platformLayer.mode !== 'inherit') {
    const v = platformLayer[field];
    if (v !== undefined) {
      return { value: v, inheritedFrom: 'platform', mode: platformLayer.mode };
    }
  }
  return {
    value: globalVal,
    inheritedFrom: 'global',
    mode:
      accountLayer && accountLayer.mode !== 'inherit'
        ? accountLayer.mode
        : platformLayer && platformLayer.mode !== 'inherit'
          ? platformLayer.mode
          : 'inherit'
  };
}

function hashtagsInText(text: string): string[] {
  return text.match(/(?<![\p{L}\p{N}_#])#[\p{L}\p{M}\p{N}_]+/gu) ?? [];
}

export function countHashtagsInText(text: string): number {
  return hashtagsInText(text).length;
}

export function countMentionsInText(text: string): number {
  const matches = text.match(/(^|\s)@[a-zA-Z0-9_.-]+/g);
  return matches ? matches.length : 0;
}

function getDefaultDateVariables(): { tanggal: string; hari: string } {
  const now = new Date();
  const tanggal = now.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric'
  });
  const hari = now.toLocaleDateString('id-ID', { weekday: 'long' });
  return { tanggal, hari };
}

/**
 * Pipeline inti Copy Engine Droply Pro v2.0:
 * 1. Validasi input via Zod
 * 2. Resolve 3-tier inheritance (global -> platform -> account)
 * 3. Resolve Smart Mention lintas platform `{{@alias}}`
 * 4. Render variabel dinamis `{{judul}}`, `{{brand}}`, dll.
 * 5. Render nested Spintax deterministik menggunakan `spintaxSeed`
 * 6. Rotasi hashtag pool unik sesuai batas platform
 * 7. Safe truncate guard & validasi karakter/hashtag/mention
 * 8. Hitung Jaccard similarity lintas seluruh target dalam batch
 */
export function renderCopyBatch(rawInput: CopyBatchRequest): CopyBatchResult {
  const input = CopyBatchRequestSchema.parse(rawInput);
  const defaults = getDefaultDateVariables();

  const renderedList: RenderedTargetCopy[] = input.targets.map((target) => {
    const limits = PLATFORM_LIMITS[target.platform];
    const rng = createSeededRng(target.spintaxSeed);
    const warnings: string[] = [];
    const blockers: string[] = [];

    const titleTier = resolve3TierField(
      input.globalLayer.title,
      target.platformLayer,
      target.accountLayer,
      'title'
    );
    const captionTier = resolve3TierField(
      input.globalLayer.caption,
      target.platformLayer,
      target.accountLayer,
      'caption'
    );
    const commentTier = resolve3TierField(
      input.globalLayer.firstComment,
      target.platformLayer,
      target.accountLayer,
      'firstComment'
    );

    const vars: Record<string, string> = {
      judul: input.baseVariables.judul ?? '',
      brand: input.baseVariables.brand ?? '',
      tanggal: input.baseVariables.tanggal ?? defaults.tanggal,
      hari: input.baseVariables.hari ?? defaults.hari,
      cta: input.baseVariables.cta ?? '',
      link_bio: input.baseVariables.link_bio ?? '',
      akun_pengirim: target.accountHandle,
      urutan_batch: String(target.batchIndex),
      ...(target.variablesOverride ?? {})
    };

    const processField = (
      rawText: string,
      fieldRng: () => number
    ): {
      text: string;
      resolvedMentions: Array<{ alias: string; output: string }>;
      missingMentions: MissingMention[];
    } => {
      const mentionRes = resolveSmartMentions({
        text: rawText,
        platform: target.platform,
        contacts: input.mentionContacts,
        missingPolicy: input.missingMentionPolicy
      });
      const withVars = renderDynamicVariables(mentionRes.text, vars);
      const spun = renderNestedSpintax(withVars, fieldRng);
      return {
        text: spun.trim(),
        resolvedMentions: mentionRes.resolved,
        missingMentions: mentionRes.missing
      };
    };

    const titleRes = processField(titleTier.value, rng);
    const captionRes = processField(captionTier.value, rng);
    const commentRes = processField(commentTier.value, rng);

    const allMissing = [
      ...titleRes.missingMentions,
      ...captionRes.missingMentions,
      ...commentRes.missingMentions
    ];
    const allResolved = [
      ...titleRes.resolvedMentions,
      ...captionRes.resolvedMentions,
      ...commentRes.resolvedMentions
    ];

    if (allMissing.length > 0) {
      const uniqueAliases = Array.from(new Set(allMissing.map((m) => `@${m.alias}`))).join(', ');
      if (input.missingMentionPolicy === 'block') {
        blockers.push(
          `Handle ${limits.shortLabel} belum ada untuk mention: ${uniqueAliases}`
        );
      } else {
        warnings.push(
          `Fallback teks biasa dipakai karena handle ${limits.shortLabel} belum ada: ${uniqueAliases}`
        );
      }
    }

    // Hitung hashtag yang sudah tertulis manual sebelum menambahkan pool
    const existingHashtags = hashtagsInText(captionRes.text);
    const remainingHashtagBudget = Math.max(0, limits.maxHashtags - existingHashtags.length);
    const pickedHashtags = pickRotatedHashtags({
      pools: input.hashtagPools,
      selectedPoolIds: target.hashtagPoolIds,
      requestedCount: target.hashtagPickCount,
      maxAllowed: remainingHashtagBudget,
      exclude: existingHashtags,
      rng
    });

    let finalCaption = [captionRes.text, pickedHashtags.join(' ')]
      .filter((part) => part.length > 0)
      .join('\n\n');
    let finalTitle = titleRes.text;
    let wasTruncated = false;

    if (input.autoTruncate) {
      const capTrunc = safeTruncateText(finalCaption, limits.maxCaptionLength);
      finalCaption = capTrunc.text;
      wasTruncated = capTrunc.wasTruncated;
      if (limits.maxTitleLength) {
        const titleTrunc = safeTruncateText(finalTitle, limits.maxTitleLength);
        finalTitle = titleTrunc.text;
        wasTruncated = wasTruncated || titleTrunc.wasTruncated;
      }
    }

    const charLength = Array.from(finalCaption).length;
    if (charLength > limits.maxCaptionLength) {
      blockers.push(
        `Caption ${limits.shortLabel} melebihi batas (${charLength}/${limits.maxCaptionLength} karakter)`
      );
    }

    if (limits.maxTitleLength && Array.from(finalTitle).length > limits.maxTitleLength) {
      blockers.push(
        `Judul ${limits.shortLabel} melebihi batas (${Array.from(finalTitle).length}/${limits.maxTitleLength} karakter)`
      );
    }

    const hashtagCount = countHashtagsInText(finalCaption);
    if (hashtagCount > limits.maxHashtags) {
      warnings.push(
        `Jumlah hashtag (${hashtagCount}) melebihi batas rekomendasi ${limits.shortLabel} (${limits.maxHashtags})`
      );
    }

    const mentionCount = countMentionsInText(finalCaption);
    if (mentionCount > limits.maxMentions) {
      warnings.push(
        `Jumlah @mention (${mentionCount}) melebihi batas ${limits.shortLabel} (${limits.maxMentions})`
      );
    }

    if (
      commentRes.text.length > 0 &&
      limits.capabilities.firstComment === 'manual_reminder'
    ) {
      warnings.push(
        `${limits.shortLabel} tidak membuka API komentar pertama — akan ditampilkan sebagai checklist manual.`
      );
    }

    if (commentRes.text.length > limits.maxFirstCommentLength) {
      blockers.push(
        `Komentar pertama ${limits.shortLabel} melebihi batas (${commentRes.text.length}/${limits.maxFirstCommentLength})`
      );
    }

    return {
      targetId: target.targetId,
      accountId: target.accountId,
      accountHandle: target.accountHandle,
      platform: target.platform,
      spintaxSeed: target.spintaxSeed,
      effectiveMode: captionTier.mode,
      inheritedFrom: captionTier.inheritedFrom,
      resolvedTitle: finalTitle,
      resolvedCaption: finalCaption,
      resolvedFirstComment: commentRes.text,
      pickedHashtags,
      resolvedMentions: allResolved,
      missingMentions: allMissing,
      hashtagCount,
      mentionCount,
      charLength,
      maxCharLimit: limits.maxCaptionLength,
      wasTruncated,
      similarityScore: 0,
      mostSimilarTargetId: null,
      warnings,
      blockers,
      canPublish: blockers.length === 0
    };
  });

  // Hitung skor kemiripan Jaccard antar seluruh pasangan target
  const similarityPairs: SimilarityPair[] = [];
  let maxSimilarity = 0;

  for (let i = 0; i < renderedList.length; i++) {
    for (let j = i + 1; j < renderedList.length; j++) {
      const a = renderedList[i];
      const b = renderedList[j];
      if (!a || !b) continue;
      const score = calculateJaccardSimilarity(a.resolvedCaption, b.resolvedCaption);
      similarityPairs.push({ targetA: a.targetId, targetB: b.targetId, score });
      if (score > maxSimilarity) maxSimilarity = score;

      if (score > a.similarityScore) {
        a.similarityScore = score;
        a.mostSimilarTargetId = b.targetId;
      }
      if (score > b.similarityScore) {
        b.similarityScore = score;
        b.mostSimilarTargetId = a.targetId;
      }
    }
  }

  for (const item of renderedList) {
    if (renderedList.length > 1 && item.similarityScore >= input.similarityThreshold) {
      item.warnings.push(
        `Caption ${item.similarityScore}% mirip dengan target lain (ambang: ${input.similarityThreshold}%). Gunakan Spintax/override akun agar lebih unik.`
      );
    }
  }

  return {
    targets: renderedList,
    similarityPairs,
    maxSimilarity,
    hasBlockers: renderedList.some((t) => t.blockers.length > 0),
    hasWarnings: renderedList.some((t) => t.warnings.length > 0)
  };
}
