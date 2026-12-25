import assert from 'node:assert/strict';
import { test } from 'node:test';
import { InstagramMetadataSchema, TikTokMetadataSchema, YouTubeMetadataSchema } from '@droply/shared';
import { matrixTargetKey, planBatchMatrix, type MatrixMedia } from './batchMatrix';
import { createBatchRecords } from './batchRecords';
import { loadDatabase, recoverInterruptedTargets } from './db';

const accounts = loadDatabase().accounts.filter((account) => ['acc_ig_demo', 'acc_yt_demo'].includes(account.id));
const makeMedia = (id: string, width = 1080, height = 1920): MatrixMedia => ({
  id, coverOffsetMs: id === 'satu' ? 500 : 1500,
  metadata: { fileName: `${id}.mp4`, filePath: `${id}.mp4`, fileSizeBytes: 2400,
    width, height, aspectRatio: width / height, mimeType: 'video/mp4', durationMs: 20_000 }
});

function input(overrides: Partial<Parameters<typeof planBatchMatrix>[0]> = {}): Parameters<typeof planBatchMatrix>[0] {
  return {
    mediaItems: [makeMedia('satu'), makeMedia('dua')], accounts,
    strategy: 'per_account', globalLayer: { title: '{{judul}}', caption: 'Video {{urutan_batch}}: {{judul}}', firstComment: '' },
    baseVariables: {}, mentionContacts: [], hashtagPools: [], missingMentionPolicy: 'block',
    similarityThreshold: 80, autoTruncate: false, seeds: {}, hashtagPoolIds: [], hashtagPickCount: 0,
    platformLayers: { instagram: { mode: 'inherit' }, tiktok: { mode: 'inherit' }, youtube: { mode: 'inherit' } },
    accountLayers: {}, targetLayers: {},
    metadata: {
      instagram: InstagramMetadataSchema.parse({ platform: 'instagram' }),
      tiktok: TikTokMetadataSchema.parse({ platform: 'tiktok' }),
      youtube: YouTubeMetadataSchema.parse({ platform: 'youtube' })
    }, ...overrides
  };
}

test('merender setiap video × akun, lalu menyimpan hasil preview dan cover yang persis sama', () => {
  const targetId = matrixTargetKey('dua', 'acc_ig_demo');
  const request = input({ targetLayers: { [targetId]: { mode: 'custom', caption: 'Khusus {{judul}} nomor {{urutan_batch}}' } } });
  const matrix = planBatchMatrix(request);
  assert.equal(matrix.hasBlockers, false);
  assert.equal(matrix.targets.length, 4);
  assert.equal(new Set(matrix.targets.map((row) => row.spintaxSeed)).size, 4);
  assert.deepEqual(matrix, planBatchMatrix(request));
  assert.equal(matrix.targets.find((row) => row.targetId === targetId)?.resolvedCaption, 'Khusus dua nomor 2');
  assert.equal(matrix.targets.find((row) => row.mediaId === 'satu')?.resolvedCaption, 'Video 1: satu');
  const records = createBatchRecords(matrix, request.globalLayer.caption, request.strategy, 'queued');
  for (const [index, target] of records.targets.entries()) {
    assert.equal(target.resolvedCaption, matrix.targets[index].resolvedCaption);
    assert.equal(target.spintaxSeed, matrix.targets[index].spintaxSeed);
    assert.deepEqual(JSON.parse(target.settingsJson), matrix.targets[index].metadata);
  }
  assert.equal(JSON.parse(records.targets[0].settingsJson).thumbOffsetMs, 500);
  assert.equal(JSON.parse(records.targets[2].settingsJson).thumbOffsetMs, 1500);
});

test('video tidak kompatibel di posisi kedua memblokir seluruh batch, tetapi draf masih bisa disimpan', () => {
  const request = input({ mediaItems: [makeMedia('satu'), makeMedia('dua', 1920, 1080)] });
  const matrix = planBatchMatrix(request);
  assert.equal(matrix.hasBlockers, true);
  assert.ok(matrix.targets.filter((row) => row.mediaId === 'satu').every((row) => row.canPublish));
  assert.ok(matrix.targets.filter((row) => row.mediaId === 'dua').every((row) => !row.canPublish));
  assert.throws(() => createBatchRecords(matrix, '', request.strategy, 'queued'), /pre-flight/);
  assert.doesNotThrow(() => createBatchRecords(matrix, '', request.strategy, 'draft'));
});

test('simulasi tanpa file bisa dicoba, dan target terputus dipulihkan sebagai dijeda tanpa kehilangan offset', () => {
  const matrix = planBatchMatrix(input({ mediaItems: [] }));
  assert.equal(matrix.hasBlockers, false);
  assert.equal(matrix.targets.length, 2);
  const [target] = createBatchRecords(matrix, '', 'shared', 'queued').targets;
  const [paused, legacy] = recoverInterruptedTargets([
    { ...target, bytesUploaded: 50, status: 'uploading' },
    { ...target, publishMode: 'DIRECT_POST', status: 'processing' }
  ]);
  assert.equal(paused.status, 'cancelled');
  assert.equal(paused.bytesUploaded, 50);
  assert.equal(legacy.status, 'failed');
  assert.equal(legacy.lastErrorCode, 'LIVE_STATUS_UNKNOWN');
});
