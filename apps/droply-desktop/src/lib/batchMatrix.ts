import type { Platform, VideoMetadata } from '@droply/contracts';
import {
  PLATFORM_LIMITS, PlatformMetadataUnionSchema, renderCopyBatch,
  type CopyBatchRequest, type CopyStrategy, type CopyTierLayer,
  type InstagramMetadata, type RenderedTargetCopy, type TikTokMetadata, type YouTubeMetadata
} from '@droply/shared';
import type { DesktopAccountRecord } from './db';
import { validateVideoAllPlatforms } from './videoValidator';

export interface MatrixMedia {
  id: string;
  metadata: VideoMetadata;
  coverOffsetMs: number;
}

interface MatrixInput extends Omit<CopyBatchRequest, 'targets'> {
  mediaItems: readonly MatrixMedia[];
  accounts: readonly DesktopAccountRecord[];
  strategy: CopyStrategy;
  platformLayers: Record<Platform, CopyTierLayer>;
  accountLayers: Record<string, CopyTierLayer>;
  targetLayers: Record<string, CopyTierLayer>;
  seeds: Record<string, string>;
  hashtagPoolIds: string[];
  hashtagPickCount: number;
  metadata: { instagram: InstagramMetadata; tiktok: TikTokMetadata; youtube: YouTubeMetadata };
}

type MediaSlot = { id: string; media: MatrixMedia | null; title: string };
export interface MatrixTarget extends RenderedTargetCopy {
  mediaId: string;
  metadata: InstagramMetadata | TikTokMetadata | YouTubeMetadata;
}

export function matrixTargetKey(mediaId: string, accountId: string): string {
  return JSON.stringify([mediaId, accountId]);
}

export function getMediaSlots(mediaItems: readonly MatrixMedia[], title?: string): MediaSlot[] {
  return mediaItems.length
    ? mediaItems.map((media) => ({
        id: media.id, media,
        title: title?.trim() || media.metadata.fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ')
      }))
    : [{ id: 'simulation-sample', media: null, title: title?.trim() || 'Video simulasi' }];
}

export function planBatchMatrix(input: MatrixInput) {
  const slots = getMediaSlots(input.mediaItems, input.baseVariables.judul);
  const rows = slots.flatMap((slot, index) => input.accounts.map((account) => {
    const targetId = matrixTargetKey(slot.id, account.id);
    const baseAccountLayer = input.accountLayers[account.id];
    const instance = input.targetLayers[targetId];
    const accountLayer = instance && instance.mode !== 'inherit'
      ? { ...(baseAccountLayer?.mode !== 'inherit' ? baseAccountLayer : undefined), ...instance }
      : baseAccountLayer;
    const allowPlatform = input.strategy === 'per_platform' || input.strategy === 'per_account';
    const platformLayer = allowPlatform ? input.platformLayers[account.platform] : undefined;
    const ytTitle = account.platform === 'youtube' ? input.metadata.youtube.title.trim() : '';
    const resolvedPlatformLayer: CopyTierLayer | undefined = ytTitle
      ? { ...(platformLayer?.mode !== 'inherit' ? platformLayer : undefined), mode: platformLayer && platformLayer.mode !== 'inherit' ? platformLayer.mode : 'custom', title: ytTitle }
      : platformLayer;
    return {
      slot,
      copy: {
        targetId, accountId: account.id, accountHandle: account.handle, platform: account.platform,
        spintaxSeed: input.strategy === 'shared' ? 'shared-copy' : input.seeds[targetId] ?? targetId,
        batchIndex: index + 1,
        variablesOverride: { judul: slot.title },
        platformLayer: resolvedPlatformLayer,
        accountLayer: input.strategy === 'per_account' ? accountLayer : undefined,
        hashtagPoolIds: input.hashtagPoolIds, hashtagPickCount: input.hashtagPickCount
      }
    };
  }));
  const empty = { slots, targets: [] as MatrixTarget[], maxSimilarity: 0, hasBlockers: false };
  if (!rows.length) return empty;
  const result = renderCopyBatch({ ...input, targets: rows.map((row) => row.copy) });
  const validations = new Map(input.mediaItems.map((item) => [item.id, validateVideoAllPlatforms(item.metadata)]));
  const targets = result.targets.map((copy, i): MatrixTarget => {
    const { slot } = rows[i];
    const offset = slot.media?.coverOffsetMs ?? 0;
    const metadata = copy.platform === 'instagram'
      ? { ...input.metadata.instagram, thumbOffsetMs: offset }
      : copy.platform === 'tiktok'
        ? { ...input.metadata.tiktok, videoCoverTimestampMs: offset }
        : { ...input.metadata.youtube, title: copy.resolvedTitle };
    const blockers = [...copy.blockers];
    const warnings = [...copy.warnings];
    const limit = PLATFORM_LIMITS[copy.platform];
    for (const check of validations.get(slot.id)?.[copy.platform].checks ?? []) {
      if (check.status !== 'pass') (check.status === 'fail' ? blockers : warnings).push(`${check.label}: ${check.detail}`);
    }
    const parsed = PlatformMetadataUnionSchema.safeParse(metadata);
    if (!parsed.success) {
      blockers.push(...parsed.error.issues.map((issue) => `Metadata ${limit.shortLabel} tidak valid: ${issue.path.join('.')}`));
    }
    if (metadata.platform === 'instagram' && metadata.collaborators.length > limit.maxCollaborators) {
      blockers.push(`Maksimal ${limit.maxCollaborators} kolaborator untuk simulasi Instagram.`);
    }
    if (metadata.platform === 'youtube' && metadata.publishAt && (
      metadata.privacyStatus !== 'private' || !Number.isFinite(Date.parse(metadata.publishAt)) || Date.parse(metadata.publishAt) <= Date.now()
    )) {
      blockers.push('Jadwal YouTube harus di masa depan dengan privasi Private.');
    }
    return { ...copy, mediaId: slot.id, metadata, blockers, warnings, canPublish: blockers.length === 0 };
  });
  return { slots, targets, maxSimilarity: result.maxSimilarity, hasBlockers: targets.some((target) => !target.canPublish) };
}

export type BatchMatrix = ReturnType<typeof planBatchMatrix>;
