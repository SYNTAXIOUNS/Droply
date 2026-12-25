import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MockDryRunAdapter } from './adapters/mockDryRun';
import { ConcurrencyPool, TokenRefreshMutex, UploadOrchestrator } from './orchestrator';
import type { UploadJobContext } from './adapter';

function makeContext(overrides: Partial<UploadJobContext> = {}): UploadJobContext {
  const platform = overrides.platform ?? 'instagram';
  return {
    targetId: overrides.targetId ?? 'tgt_1',
    postId: 'post_1',
    accountId: overrides.accountId ?? 'acc_1',
    accountHandle: '@droplystudio',
    platform,
    publishMode: 'DRY_RUN',
    resolvedTitle: 'Judul Tes',
    resolvedCaption: 'Caption tes #droply',
    firstCommentText: 'Komentar pertama!',
    firstCommentDelaySec: 0,
    totalBytes: 4_000_000,
    resumeFromBytes: 0,
    metadata: {
      platform: 'instagram',
      shareToFeed: true,
      thumbOffsetMs: 0,
      collaborators: [],
      userTags: [],
      firstCommentDelaySec: 0
    },
    tokenExpiresAt: Date.now() + 60_000,
    getAccessToken: async () => 'tok_ok',
    onCheckpoint: () => {},
    onStatus: () => {},
    onLog: () => {},
    ...overrides
  };
}

describe('UploadOrchestrator', () => {
  it('TokenRefreshMutex menggabungkan refresh paralel untuk akun yang sama menjadi 1 panggilan', async () => {
    const mutex = new TokenRefreshMutex();
    let callCount = 0;
    const refresher = async () => {
      callCount++;
      await new Promise((r) => setTimeout(r, 25));
      return 'new_token';
    };

    const results = await Promise.all([
      mutex.refresh('acc_same', refresher),
      mutex.refresh('acc_same', refresher),
      mutex.refresh('acc_same', refresher)
    ]);

    assert.equal(callCount, 1);
    assert.deepEqual(results, ['new_token', 'new_token', 'new_token']);
  });

  it('ConcurrencyPool mencegah dua job berjalan bersamaan di accountId yang sama', async () => {
    const pool = new ConcurrencyPool(3);
    let runningSameAccount = 0;
    let maxConcurrentSameAccount = 0;

    const job = async () =>
      pool.run('instagram', 'acc_locked', async () => {
        runningSameAccount++;
        maxConcurrentSameAccount = Math.max(maxConcurrentSameAccount, runningSameAccount);
        await new Promise((r) => setTimeout(r, 20));
        runningSameAccount--;
      });

    await Promise.all([job(), job(), job()]);
    assert.equal(maxConcurrentSameAccount, 1);
  });

  it('berhasil melakukan auto-retry untuk skenario transient_429 pada MockDryRunAdapter', async () => {
    const orchestrator = new UploadOrchestrator({
      maxRetries: 2,
      baseBackoffMs: 10,
      jitterRatio: 0,
      sleepFn: async () => {}
    });
    const adapter = new MockDryRunAdapter('instagram', { stepDelayMs: 0 });
    const logs: string[] = [];

    const res = await orchestrator.runTarget(
      adapter,
      makeContext({
        targetId: 'tgt_429',
        dryRunScenario: 'transient_429',
        onLog: (_lvl, step) => logs.push(step)
      })
    );

    assert.equal(res.status, 'succeeded');
    assert.equal(res.attempts, 2);
    assert.equal(res.firstCommentStatus, 'posted');
    assert.ok(logs.includes('retry_backoff'));
  });

  it('menghentikan retry seketika untuk error permanen expired_token', async () => {
    const orchestrator = new UploadOrchestrator({
      maxRetries: 3,
      baseBackoffMs: 10,
      sleepFn: async () => {}
    });
    const adapter = new MockDryRunAdapter('youtube', { stepDelayMs: 0 });

    const res = await orchestrator.runTarget(
      adapter,
      makeContext({
        targetId: 'tgt_expired',
        platform: 'youtube',
        dryRunScenario: 'expired_token'
      })
    );

    assert.equal(res.status, 'failed');
    assert.equal(res.attempts, 1);
    assert.equal(res.errorCode, 'AUTH_EXPIRED');
    assert.equal(res.errorAction, 'REAUTH_ACCOUNT');
  });

  it('menandai firstCommentStatus manual_required pada TikTok', async () => {
    const orchestrator = new UploadOrchestrator({
      sleepFn: async () => {}
    });
    const adapter = new MockDryRunAdapter('tiktok', { stepDelayMs: 0 });
    const res = await orchestrator.runTarget(
      adapter,
      makeContext({
        targetId: 'tgt_tt',
        platform: 'tiktok',
        firstCommentText: 'Cek bio!'
      })
    );
    assert.equal(res.status, 'succeeded');
    assert.equal(res.firstCommentStatus, 'manual_required');
  });

  it('retry 429 mempertahankan checkpoint bahkan untuk file kecil', async () => {
    const runner = new UploadOrchestrator({ sleepFn: async () => {} });
    const starts: number[] = [];
    const chunks: number[] = [];
    const result = await runner.runTarget(new MockDryRunAdapter('instagram', { stepDelayMs: 0 }), makeContext({
      totalBytes: 200, dryRunScenario: 'transient_429',
      onCheckpoint: (e) => chunks.push(e.bytesUploaded),
      onStatus: (e) => { if (e.phase === 'preflight') starts.push(e.bytesUploaded ?? 0); }
    }));
    assert.equal(result.status, 'succeeded');
    assert.deepEqual(starts, [0, 50]);
    assert.equal(chunks.at(-1), 200);
    assert.ok(chunks.every((bytes, i) => i === 0 || bytes > chunks[i - 1]));
  });

  it('jeda target yang menunggu slot tanpa memblokir platform lain atau memulai preflight', async () => {
    const runner = new UploadOrchestrator({ maxConcurrentPerPlatform: 1 });
    const adapter = new MockDryRunAdapter('instagram', { stepDelayMs: 0 });
    const controller = new AbortController();
    let release = () => {};
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const first = runner.runTarget({
      platform: adapter.platform, adapterName: adapter.adapterName, capabilities: adapter.capabilities,
      preflight: async (ctx) => { await gate; return adapter.preflight(ctx); },
      uploadResumable: adapter.uploadResumable.bind(adapter), pollProcessing: adapter.pollProcessing.bind(adapter),
      publish: adapter.publish.bind(adapter), postFirstComment: adapter.postFirstComment.bind(adapter)
    }, makeContext());
    const queued = runner.runTarget(adapter, makeContext({ targetId: 'queued', accountId: 'other', signal: controller.signal,
      onStatus: (event) => assert.notEqual(event.phase, 'preflight') }));
    const other = runner.runTarget(new MockDryRunAdapter('tiktok', { stepDelayMs: 0 }), makeContext({ platform: 'tiktok', accountId: 'tiktok' }));
    controller.abort();
    assert.equal((await queued).status, 'paused');
    assert.equal((await other).status, 'succeeded');
    release();
    assert.equal((await first).status, 'succeeded');
  });

  it('jeda saat backoff tetap menghasilkan status paused', async () => {
    const controller = new AbortController();
    const runner = new UploadOrchestrator({ sleepFn: async (_ms, signal) => {
      controller.abort();
      signal?.throwIfAborted();
    } });
    const result = await runner.runTarget(new MockDryRunAdapter('instagram', { stepDelayMs: 0 }), makeContext({
      dryRunScenario: 'transient_429', signal: controller.signal
    }));
    assert.equal(result.status, 'paused');
    assert.equal(result.attempts, 1);
  });

});
