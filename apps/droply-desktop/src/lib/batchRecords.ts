import type { PostRecord } from '@droply/contracts';
import type { CopyStrategy } from '@droply/shared';
import type { BatchMatrix } from './batchMatrix';
import { generateId, type DesktopPostTargetRecord } from './db';

const DEMO_SIZE = 6_291_456;

/** Snapshot the exact rows shown in Composer. Never render again at execution time. */
export function createBatchRecords(
  matrix: BatchMatrix, masterCaption: string, strategy: CopyStrategy, status: 'draft' | 'queued'
): { posts: PostRecord[]; targets: DesktopPostTargetRecord[] } {
  if (status === 'queued' && (matrix.hasBlockers || matrix.targets.length === 0)) {
    throw new Error('Perbaiki pre-flight sebelum menjalankan simulasi.');
  }
  const posts: PostRecord[] = [];
  const targets: DesktopPostTargetRecord[] = [];
  const now = Date.now();
  for (const slot of matrix.slots) {
    const postId = generateId('post');
    const meta = slot.media?.metadata;
    posts.push({
      id: postId, title: slot.title, videoPath: meta?.filePath ?? '',
      videoFileName: meta?.fileName ?? 'simulasi-dry-run.mp4', videoSizeBytes: meta?.fileSizeBytes ?? DEMO_SIZE,
      videoFingerprint: null, width: meta?.width ?? 1080, height: meta?.height ?? 1920,
      durationMs: meta?.durationMs ?? 28_000, mimeType: meta?.mimeType ?? 'video/mp4',
      thumbnailDataUrl: meta?.thumbnailDataUrl ?? null,
      captionMode: strategy === 'shared' ? 'shared' : 'per_platform', masterCaption,
      validationJson: null, createdAt: now, updatedAt: now
    });
    for (const row of matrix.targets.filter((target) => target.mediaId === slot.id)) {
      targets.push({
        id: generateId('tgt'), postId, accountId: row.accountId, accountHandle: row.accountHandle,
        platform: row.platform, overrideMode: row.effectiveMode, resolvedTitle: row.resolvedTitle,
        resolvedCaption: row.resolvedCaption, captionSnapshot: row.resolvedCaption, spintaxSeed: row.spintaxSeed,
        firstCommentText: row.resolvedFirstComment, firstCommentStatus: row.resolvedFirstComment ? 'pending' : 'none',
        publishMode: 'DRY_RUN', settingsJson: JSON.stringify(row.metadata), status,
        progress: 0, bytesUploaded: 0, totalBytes: meta?.fileSizeBytes ?? DEMO_SIZE,
        attempts: 0, nextRetryAt: null, remoteId: null, remoteStatus: null,
        similarityScore: row.similarityScore, lastErrorCode: null, lastErrorMessage: null,
        startedAt: null, completedAt: null, createdAt: now, updatedAt: now
      });
    }
  }
  return { posts, targets };
}
