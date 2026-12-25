import { PLATFORM_LIMITS, type Platform } from '@droply/shared';
import {
  AdapterOperationError,
  type FirstCommentOutcome,
  type PlatformUploaderAdapter,
  type PreflightOutcome,
  type PublishOutcome,
  type UploadChunkOutcome,
  type UploadJobContext
} from '../adapter';

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Upload aborted'));
    };
    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });
}

/**
 * MockDryRunAdapter menguji seluruh pipeline UploadOrchestrator tanpa menembak API live:
 * - Progress chunk byte 0 -> 100% dengan checkpoint resumable
 * - Skenario `transient_429`: gagal 429 pada percobaan pertama, lalu sukses saat auto-retry
 * - Skenario `expired_token`: gagal permanen AUTH_EXPIRED dengan aksi REAUTH_ACCOUNT
 * - Simulasi post-publish first comment & manual reminders asli platform
 */
export class MockDryRunAdapter implements PlatformUploaderAdapter {
  readonly adapterName: string;
  readonly capabilities;
  private readonly stepDelayMs: number;
  private readonly transientTracker = new Set<string>();

  constructor(
    readonly platform: Platform,
    options: { stepDelayMs?: number } = {}
  ) {
    this.adapterName = `MockDryRunAdapter(${platform})`;
    this.capabilities = PLATFORM_LIMITS[platform].capabilities;
    this.stepDelayMs = options.stepDelayMs ?? 180;
  }

  async preflight(ctx: UploadJobContext): Promise<PreflightOutcome> {
    const limits = PLATFORM_LIMITS[this.platform];
    const blockers: string[] = [];
    const warnings: string[] = [];

    if (ctx.hasMissingBlocker) {
      blockers.push(`Ada alias @mention yang belum memiliki handle ${limits.shortLabel}.`);
    }
    if (Array.from(ctx.resolvedCaption).length > limits.maxCaptionLength) {
      blockers.push(`Caption melebihi batas ${limits.maxCaptionLength} karakter.`);
    }
    if (ctx.dryRunScenario === 'expired_token') {
      throw new AdapterOperationError({
        code: 'AUTH_EXPIRED',
        message: `[Dry-Run] Token ${limits.shortLabel} untuk ${ctx.accountHandle} kedaluwarsa. Klik "Hubungkan Ulang Akun".`,
        retryable: false,
        httpStatus: 401,
        action: 'REAUTH_ACCOUNT'
      });
    }

    if (ctx.publishMode === 'DRY_RUN') {
      warnings.push('Mode Simulasi (Dry-Run) aktif — tidak ada kuota API yang digunakan.');
    }

    return {
      ok: blockers.length === 0,
      blockers,
      warnings,
      manualReminders: [...limits.manualReminders]
    };
  }

  async uploadResumable(ctx: UploadJobContext): Promise<UploadChunkOutcome> {
    const total = Math.max(ctx.totalBytes, 0);
    const startByte = Math.max(0, Math.min(ctx.resumeFromBytes, total));
    const chunkCount = 4;
    const remaining = Math.max(0, total - startByte);
    const chunkSize = Math.ceil(remaining / chunkCount);

    let current = startByte;
    for (let i = 0; i < chunkCount && current < total; i++) {
      await sleep(this.stepDelayMs, ctx.signal);

      // Simulasikan 1x rate limit 429 sementara pada pertengahan upload
      if (
        ctx.dryRunScenario === 'transient_429' &&
        i === 1 &&
        !this.transientTracker.has(ctx.targetId)
      ) {
        this.transientTracker.add(ctx.targetId);
        throw new AdapterOperationError({
          code: 'RATE_LIMITED',
          message: `[Dry-Run] Simulasi HTTP 429 Rate Limit dari ${this.platform} — menguji auto-retry backoff.`,
          retryable: true,
          httpStatus: 429
        });
      }

      current = Math.min(total, current + chunkSize);
      const progress = Math.min(75, Math.round((current / total) * 75));
      ctx.onCheckpoint({
        bytesUploaded: current,
        uploadSessionUrl: `dryrun://session/${ctx.targetId}`,
        progress
      });
      ctx.onStatus({
        phase: 'uploading',
        progress,
        bytesUploaded: current,
        message: `[Dry-Run] Chunk ${i + 1}/${chunkCount} (${Math.round(current / 1024 / 1024 * 10) / 10} MB)...`
      });
      ctx.onLog('debug', 'upload_chunk', `Terkirim ${current}/${total} byte (${progress}%)`);
    }

    return {
      sessionUrl: `dryrun://session/${ctx.targetId}`,
      remoteMediaId: `dry_${this.platform}_${ctx.targetId.slice(-6)}`,
      bytesUploaded: current
    };
  }

  async pollProcessing(ctx: UploadJobContext, remoteMediaId: string): Promise<void> {
    ctx.onLog('info', 'poll_processing', `[Dry-Run] Polling status container ${remoteMediaId}...`);
    await sleep(this.stepDelayMs, ctx.signal);
  }

  async publish(ctx: UploadJobContext, remoteMediaId: string): Promise<PublishOutcome> {
    await sleep(this.stepDelayMs, ctx.signal);
    return {
      remoteMediaId,
      remoteStatus: 'DRY_RUN_PUBLISHED',
      publishMode: ctx.publishMode
    };
  }

  async postFirstComment(ctx: UploadJobContext, remoteMediaId: string): Promise<FirstCommentOutcome> {
    if (this.capabilities.firstComment === 'manual_reminder') {
      return {
        status: 'manual_required',
        note: `${this.platform} memerlukan komentar pertama manual.`
      };
    }
    await sleep(Math.min(this.stepDelayMs, 150), ctx.signal);
    return {
      status: 'posted',
      remoteCommentId: `dry_cmt_${remoteMediaId.slice(-6)}`,
      note: `[Dry-Run] Komentar pertama terkirim: "${ctx.firstCommentText.slice(0, 60)}"`
    };
  }
}
