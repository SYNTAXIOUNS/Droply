import type { FirstCommentStatus, Platform, PublishMode } from '@droply/shared';
import {
  AdapterOperationError,
  classifyUploadError,
  type ErrorActionKey,
  type PlatformUploaderAdapter,
  type UploadJobContext
} from './adapter';

/**
 * TokenRefreshMutex memastikan hanya ada 1 request refresh token aktif per accountId.
 * Jika 3 target akun yang sama gagal 401 bersamaan, semuanya menunggu promise yang sama.
 */
export class TokenRefreshMutex {
  private readonly inflight = new Map<string, Promise<string>>();

  async refresh(accountId: string, refresher: () => Promise<string>): Promise<string> {
    const existing = this.inflight.get(accountId);
    if (existing) return existing;

    const promise = refresher().finally(() => {
      this.inflight.delete(accountId);
    });
    this.inflight.set(accountId, promise);
    return promise;
  }

  isRefreshing(accountId: string): boolean {
    return this.inflight.has(accountId);
  }
}

/**
 * ConcurrencyPool membatasi jumlah upload paralel per platform sekaligus
 * mencegah dua job berjalan bersamaan pada accountId yang sama (hindari 429).
 */
export class ConcurrencyPool {
  private readonly activeByPlatform = new Map<Platform, number>();
  private readonly activeAccounts = new Set<string>();
  private readonly waitQueue = new Set<() => void>();
  private maxPerPlatform = 2;

  constructor(maxPerPlatform = 2) {
    this.setLimit(maxPerPlatform);
  }

  setLimit(limit: number): void {
    this.maxPerPlatform = Number.isFinite(limit) ? Math.max(1, Math.trunc(limit)) : 2;
    this.drain();
  }

  async run<T>(platform: Platform, accountId: string, fn: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    await this.acquire(platform, accountId, signal);
    try {
      signal?.throwIfAborted();
      return await fn();
    } finally {
      this.activeByPlatform.set(platform, (this.activeByPlatform.get(platform) ?? 1) - 1);
      this.activeAccounts.delete(accountId);
      this.drain();
    }
  }

  private drain(): void {
    for (const wake of this.waitQueue) wake();
  }

  private acquire(platform: Platform, accountId: string, signal?: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      const abort = () => {
        this.waitQueue.delete(wake);
        reject(new Error('Upload aborted'));
      };
      const wake = () => {
        const count = this.activeByPlatform.get(platform) ?? 0;
        if (count >= this.maxPerPlatform || this.activeAccounts.has(accountId)) return;
        this.activeByPlatform.set(platform, count + 1);
        this.activeAccounts.add(accountId);
        this.waitQueue.delete(wake);
        signal?.removeEventListener('abort', abort);
        resolve();
      };
      if (signal?.aborted) return abort();
      this.waitQueue.add(wake);
      signal?.addEventListener('abort', abort, { once: true });
      wake();
    });
  }
}

export interface OrchestratorOptions {
  maxConcurrentPerPlatform?: number;
  maxRetries?: number;
  baseBackoffMs?: number;
  jitterRatio?: number;
  sleepFn?: (ms: number, signal?: AbortSignal) => Promise<void>;
  refreshTokenFn?: (accountId: string, platform: Platform) => Promise<string>;
}

export interface OrchestratorJobResult {
  targetId: string;
  platform: Platform;
  status: 'succeeded' | 'failed' | 'paused';
  attempts: number;
  remoteMediaId?: string;
  remotePostUrl?: string;
  publishMode: PublishMode;
  firstCommentStatus: FirstCommentStatus;
  manualReminders: string[];
  errorCode?: string;
  errorMessage?: string;
  errorAction?: ErrorActionKey;
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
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
 * Orkestrator upload paralel produksi Droply Pro v2.0.
 * Urutan eksekusi: Pre-flight -> Resumable Upload -> Processing Poll -> Publish
 * -> Delay Opsional -> Post-Publish Hook (First Comment).
 */
export class UploadOrchestrator {
  private readonly pool: ConcurrencyPool;
  readonly tokenMutex = new TokenRefreshMutex();
  private readonly maxRetries: number;
  private readonly baseBackoffMs: number;
  private readonly jitterRatio: number;
  private readonly sleepFn: (ms: number, signal?: AbortSignal) => Promise<void>;
  private readonly refreshTokenFn?: (accountId: string, platform: Platform) => Promise<string>;

  constructor(options: OrchestratorOptions = {}) {
    this.pool = new ConcurrencyPool(options.maxConcurrentPerPlatform ?? 2);
    this.maxRetries = options.maxRetries ?? 2;
    this.baseBackoffMs = options.baseBackoffMs ?? 500;
    this.jitterRatio = options.jitterRatio ?? 0.25;
    this.sleepFn = options.sleepFn ?? defaultSleep;
    this.refreshTokenFn = options.refreshTokenFn;
  }

  setConcurrency(limit: number): void {
    this.pool.setLimit(limit);
  }

  private computeBackoffMs(attemptIndex: number): number {
    const exp = this.baseBackoffMs * Math.pow(2, attemptIndex);
    const jitter = exp * this.jitterRatio * Math.random();
    return Math.round(exp + jitter);
  }

  async runTarget(
    adapter: PlatformUploaderAdapter,
    ctx: UploadJobContext
  ): Promise<OrchestratorJobResult> {
    try {
      return await this.pool.run(ctx.platform, ctx.accountId, () => this.executeWithRetry(adapter, ctx), ctx.signal);
    } catch (err) {
      if (!ctx.signal?.aborted) throw err;
      ctx.onLog('warn', 'paused', 'Target dijeda saat menunggu slot antrean.');
      return { targetId: ctx.targetId, platform: ctx.platform, status: 'paused', attempts: 0,
        publishMode: ctx.publishMode, firstCommentStatus: 'none', manualReminders: [] };
    }
  }

  async runBatch(
    jobs: Array<{ adapter: PlatformUploaderAdapter; ctx: UploadJobContext }>
  ): Promise<OrchestratorJobResult[]> {
    return Promise.all(jobs.map((job) => this.runTarget(job.adapter, job.ctx)));
  }

  private async executeWithRetry(
    adapter: PlatformUploaderAdapter,
    ctx: UploadJobContext
  ): Promise<OrchestratorJobResult> {
    let attempts = 0;
    let refreshedOnce = false;
    let manualReminders: string[] = [];

    let replacementToken: string | undefined;
    let bytes = ctx.resumeFromBytes;
    let session = ctx.uploadSessionUrl;
    const refresh = this.refreshTokenFn;
    const wrappedCtx: UploadJobContext = {
      ...ctx,
      get resumeFromBytes() { return bytes; },
      get uploadSessionUrl() { return session; },
      onCheckpoint: (checkpoint) => {
        bytes = checkpoint.bytesUploaded;
        session = checkpoint.uploadSessionUrl ?? session;
        ctx.onCheckpoint(checkpoint);
      },
      getAccessToken: async () => {
        if (replacementToken !== undefined) return replacementToken;
        if (ctx.publishMode !== 'DRY_RUN' && refresh && ctx.tokenExpiresAt !== null && ctx.tokenExpiresAt <= Date.now()) {
          refreshedOnce = true;
          replacementToken = await this.tokenMutex.refresh(ctx.accountId, () => refresh(ctx.accountId, ctx.platform));
          return replacementToken;
        }
        return ctx.getAccessToken();
      }
    };

    while (true) {
      attempts++;
      try {
        if (ctx.signal?.aborted) {
          throw new AdapterOperationError({
            code: 'PAUSED_BY_USER',
            message: 'Upload dijeda oleh pengguna.',
            retryable: false
          });
        }

        // 1. Pre-flight check
        ctx.onStatus({
          phase: 'preflight',
          progress: Math.round((bytes / Math.max(1, ctx.totalBytes)) * 75),
          message: `Pre-flight check ${ctx.accountHandle}...`,
          bytesUploaded: bytes
        });
        ctx.onLog('info', 'preflight', `Memvalidasi target ${ctx.accountHandle} via ${adapter.adapterName}`);
        const preflight = await adapter.preflight(wrappedCtx);
        manualReminders = preflight.manualReminders;
        for (const w of preflight.warnings) {
          ctx.onLog('warn', 'preflight', w);
        }
        if (!preflight.ok) {
          throw new AdapterOperationError({
            code: 'PREFLIGHT_BLOCKED',
            message: preflight.blockers.join(' • ') || 'Pre-flight check gagal.',
            retryable: false,
            action: 'EDIT_CAPTION'
          });
        }

        // 2. Resumable Upload (melewati byte yang sudah ter-checkpoint)
        const uploadOutcome = await adapter.uploadResumable(wrappedCtx);
        bytes = uploadOutcome.bytesUploaded;
        session = uploadOutcome.sessionUrl;

        // 3. Processing Polling
        ctx.onStatus({
          phase: 'processing',
          progress: 82,
          bytesUploaded: uploadOutcome.bytesUploaded,
          remoteId: uploadOutcome.remoteMediaId,
          message: `Menunggu pemrosesan di ${ctx.platform}...`
        });
        await adapter.pollProcessing(wrappedCtx, uploadOutcome.remoteMediaId);

        // 4. Publish
        ctx.onStatus({
          phase: 'publishing',
          progress: 90,
          bytesUploaded: uploadOutcome.bytesUploaded,
          remoteId: uploadOutcome.remoteMediaId,
          message:
            ctx.publishMode === 'INBOX_DRAFT'
              ? 'Mengirim ke Inbox Draft...'
              : `Mempublikasikan ke ${ctx.platform}...`
        });
        const published = await adapter.publish(wrappedCtx, uploadOutcome.remoteMediaId);

        // 5. Delay opsional & Post-publish hook (First Comment)
        let firstCommentStatus: FirstCommentStatus = 'none';
        if (ctx.firstCommentText.trim().length > 0) {
          if (adapter.capabilities.firstComment === 'manual_reminder') {
            firstCommentStatus = 'manual_required';
            ctx.onLog(
              'warn',
              'first_comment',
              `${ctx.platform} tidak mendukung API komentar pertama — ditandai sebagai manual reminder.`
            );
          } else {
            ctx.onStatus({
              phase: 'first_comment',
              progress: 96,
              bytesUploaded: uploadOutcome.bytesUploaded,
              remoteId: published.remoteMediaId,
              remotePostUrl: published.remotePostUrl,
              firstCommentStatus: 'scheduled',
              message: `Menunggu delay ${ctx.firstCommentDelaySec}s sebelum komentar pertama...`
            });
            await this.sleepFn(Math.min(ctx.firstCommentDelaySec * 1000, 1500), ctx.signal);
            const fcRes = await adapter.postFirstComment(wrappedCtx, published.remoteMediaId);
            firstCommentStatus = fcRes.status;
            ctx.onLog(
              fcRes.status === 'posted' ? 'info' : 'warn',
              'first_comment',
              fcRes.note ?? `Status komentar pertama: ${fcRes.status}`
            );
          }
        }

        ctx.onStatus({
          phase: 'succeeded',
          progress: 100,
          bytesUploaded: ctx.totalBytes,
          remoteId: published.remoteMediaId,
          remotePostUrl: published.remotePostUrl,
          firstCommentStatus,
          message:
            published.publishMode === 'DRY_RUN'
              ? 'Simulasi Dry-Run selesai!'
              : published.publishMode === 'INBOX_DRAFT'
                ? 'Terkirim ke Inbox Draft!'
                : 'Berhasil dipublikasikan!'
        });
        ctx.onLog('info', 'done', `Selesai pada percobaan ke-${attempts} (remoteId: ${published.remoteMediaId})`);

        return {
          targetId: ctx.targetId,
          platform: ctx.platform,
          status: 'succeeded',
          attempts,
          remoteMediaId: published.remoteMediaId,
          remotePostUrl: published.remotePostUrl,
          publishMode: published.publishMode,
          firstCommentStatus,
          manualReminders
        };
      } catch (err) {
        const classified = classifyUploadError(ctx.platform, err);

        if (classified.code === 'PAUSED_BY_USER') {
          ctx.onStatus({
            phase: 'paused',
            progress: Math.round((bytes / Math.max(1, ctx.totalBytes)) * 75),
            bytesUploaded: bytes,
            message: classified.message
          });
          ctx.onLog('warn', 'paused', classified.message);
          return {
            targetId: ctx.targetId,
            platform: ctx.platform,
            status: 'paused',
            attempts,
            publishMode: ctx.publishMode,
            firstCommentStatus: 'none',
            manualReminders,
            errorCode: classified.code,
            errorMessage: classified.message
          };
        }

        // Token refresh recovery 1x jika HTTP 401
        if (ctx.publishMode !== 'DRY_RUN' && classified.httpStatus === 401 && refresh && !refreshedOnce) {
          refreshedOnce = true;
          ctx.onLog('warn', 'auth_401', `401 terdeteksi untuk ${ctx.accountHandle}. Mengambil token baru lewat mutex...`);
          try {
            replacementToken = await this.tokenMutex.refresh(ctx.accountId, () => refresh(ctx.accountId, ctx.platform));
            continue;
          } catch {
            ctx.onLog('error', 'token_refresh_failed', 'Refresh gagal. Hubungkan ulang akun.');
          }
        }

        if (classified.retryable && attempts <= this.maxRetries) {
          const waitMs = this.computeBackoffMs(attempts - 1);
          ctx.onLog(
            'warn',
            'retry_backoff',
            `${classified.message} Retry ke-${attempts + 1} dalam ${waitMs}ms...`
          );
          try { await this.sleepFn(waitMs, ctx.signal); }
          catch (sleepError) {
            if (!ctx.signal?.aborted) throw sleepError;
            ctx.onLog('warn', 'paused', 'Upload dijeda saat menunggu retry.');
            return { targetId: ctx.targetId, platform: ctx.platform, status: 'paused', attempts,
              publishMode: ctx.publishMode, firstCommentStatus: 'none', manualReminders };
          }
          continue;
        }

        ctx.onStatus({
          phase: 'failed',
          progress: Math.round((bytes / Math.max(1, ctx.totalBytes)) * 75),
          bytesUploaded: bytes,
          message: classified.message
        });
        ctx.onLog('error', classified.code, classified.message);

        return {
          targetId: ctx.targetId,
          platform: ctx.platform,
          status: 'failed',
          attempts,
          publishMode: ctx.publishMode,
          firstCommentStatus: 'none',
          manualReminders,
          errorCode: classified.code,
          errorMessage: classified.message,
          errorAction: classified.action
        };
      }
    }
  }
}
