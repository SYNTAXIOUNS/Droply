import type { Platform } from '@droply/contracts';
import { uploadToInstagram } from './instagram';
import { uploadToTikTok } from './tiktok';
import type { UploadProgressEvent, UploadResult, UploadTargetInput } from './types';
import { uploadToYouTube } from './youtube';

export type { UploadProgressEvent, UploadResult, UploadTargetInput } from './types';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function uploadSingleTarget(input: UploadTargetInput): Promise<UploadResult> {
  switch (input.platform) {
    case 'youtube':
      return uploadToYouTube(input);
    case 'instagram':
      return uploadToInstagram(input);
    case 'tiktok':
      return uploadToTikTok(input);
  }
}

/**
 * Menjalankan upload paralel ke semua target sekaligus.
 * Jika satu platform gagal, platform lain tetap lanjut sampai selesai.
 */
export async function uploadAllParallel(inputs: UploadTargetInput[]): Promise<UploadResult[]> {
  return Promise.all(inputs.map((input) => uploadSingleTarget(input)));
}

/**
 * Simulasi upload paralel untuk preview lokal (tanpa token OAuth asli).
 */
export async function simulateTargetUpload(params: {
  targetId: string;
  platform: Platform;
  onProgress: (event: UploadProgressEvent) => void;
  forceFail?: boolean;
}): Promise<UploadResult> {
  const { targetId, platform, onProgress, forceFail } = params;
  const steps = [15, 34, 58, 79];
  for (const pct of steps) {
    onProgress({
      targetId,
      platform,
      status: 'uploading',
      progress: pct,
      message: `Mengunggah ke ${platform}... (${pct}%)`
    });
    await sleep(320 + Math.random() * 260);
  }

  if (forceFail) {
    const errorMessage = `Simulasi koneksi ke ${platform} terputus. Klik "Retry" untuk mengulang hanya platform ini.`;
    onProgress({
      targetId,
      platform,
      status: 'failed',
      progress: 0,
      errorCode: 'SIMULATED_NETWORK_ERROR',
      message: errorMessage
    });
    return {
      targetId,
      platform,
      status: 'failed',
      errorCode: 'SIMULATED_NETWORK_ERROR',
      errorMessage
    };
  }

  onProgress({
    targetId,
    platform,
    status: 'processing',
    progress: 92,
    message: `Memproses video di ${platform}...`
  });
  await sleep(450 + Math.random() * 250);

  const remoteId = `${platform}_${Date.now().toString(36)}`;
  onProgress({
    targetId,
    platform,
    status: 'success',
    progress: 100,
    remoteId,
    message: 'Selesai diunggah (mode preview)!'
  });

  return {
    targetId,
    platform,
    status: 'success',
    remoteId,
    remoteStatus: 'SIMULATED_PUBLISHED'
  };
}
