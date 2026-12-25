import {
  PLATFORM_SPECS,
  PLATFORMS,
  type Platform,
  type PlatformValidationResult,
  type ValidationCheckItem,
  type VideoMetadata
} from '@droply/contracts';

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${sec.toString().padStart(2, '0')}`;
}

export function formatAspectRatio(width: number, height: number): string {
  if (!width || !height) return '-';
  const ratio = width / height;
  if (Math.abs(ratio - 9 / 16) < 0.04) return '9:16';
  if (Math.abs(ratio - 4 / 5) < 0.04) return '4:5';
  if (Math.abs(ratio - 1) < 0.04) return '1:1';
  if (Math.abs(ratio - 16 / 9) < 0.06) return '16:9';
  return `${ratio.toFixed(2)}:1`;
}

export function validateVideoForPlatform(
  meta: VideoMetadata,
  platform: Platform
): PlatformValidationResult {
  const spec = PLATFORM_SPECS[platform];
  const durationSec = meta.durationMs / 1000;
  const sizeMb = meta.fileSizeBytes / (1024 * 1024);
  const targetRatio = 9 / 16;
  const ratioDiff = Math.abs(meta.aspectRatio - targetRatio);

  const checks: ValidationCheckItem[] = [
    {
      key: 'format',
      label: 'Format',
      status: spec.allowedMimeTypes.includes(meta.mimeType) ? 'pass' : 'fail',
      detail: spec.allowedMimeTypes.includes(meta.mimeType)
        ? `${meta.mimeType.replace('video/', '').toUpperCase()} didukung`
        : `${meta.mimeType || 'Format tidak dikenal'} tidak didukung`
    },
    {
      key: 'ratio',
      label: 'Rasio',
      status:
        ratioDiff <= spec.aspectRatioTolerance
          ? 'pass'
          : meta.height >= meta.width
            ? 'warn'
            : 'fail',
      detail:
        ratioDiff <= spec.aspectRatioTolerance
          ? `${formatAspectRatio(meta.width, meta.height)} (vertikal ideal)`
          : `${formatAspectRatio(meta.width, meta.height)} (rekomendasi ${spec.recommendedRatio})`
    },
    {
      key: 'resolution',
      label: 'Resolusi',
      status:
        meta.width >= spec.minWidth && meta.height >= spec.minHeight
          ? 'pass'
          : meta.width >= 360
            ? 'warn'
            : 'fail',
      detail: `${meta.width}×${meta.height}px`
    },
    {
      key: 'duration',
      label: 'Durasi',
      status:
        durationSec >= spec.minDurationSec && durationSec <= spec.maxDurationSec
          ? 'pass'
          : 'fail',
      detail: `${formatDuration(meta.durationMs)} (maks ${Math.floor(spec.maxDurationSec / 60)}m)`
    },
    {
      key: 'size',
      label: 'Ukuran',
      status: sizeMb <= spec.maxFileSizeMb ? 'pass' : 'fail',
      detail: `${formatBytes(meta.fileSizeBytes)} (maks ${spec.maxFileSizeMb >= 1024 ? `${spec.maxFileSizeMb / 1024} GB` : `${spec.maxFileSizeMb} MB`})`
    }
  ];

  const compatible = checks.every((c) => c.status !== 'fail');
  return { platform, compatible, checks };
}

export function validateVideoAllPlatforms(
  meta: VideoMetadata
): Record<Platform, PlatformValidationResult> {
  return PLATFORMS.reduce(
    (acc, platform) => {
      acc[platform] = validateVideoForPlatform(meta, platform);
      return acc;
    },
    {} as Record<Platform, PlatformValidationResult>
  );
}

export function inferMimeType(file: File): string {
  if (file.type) return file.type;
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.mov')) return 'video/quicktime';
  if (lower.endsWith('.webm')) return 'video/webm';
  return 'video/mp4';
}

export async function probeVideoFile(file: File, signal?: AbortSignal): Promise<{
  metadata: VideoMetadata;
  previewUrl: string;
}> {
  signal?.throwIfAborted();
  const video = document.createElement('video');
  const previewUrl = URL.createObjectURL(file);
  const mimeType = inferMimeType(file);
  return new Promise((resolve, reject) => {
    let metadata: VideoMetadata | undefined;
    const finish = (error?: Error) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      video.onloadedmetadata = video.onerror = video.onseeked = null;
      video.removeAttribute('src');
      video.load();
      if (metadata && !error) resolve({ metadata, previewUrl });
      else {
        URL.revokeObjectURL(previewUrl);
        reject(error ?? new Error('Metadata video tidak bisa dibaca.'));
      }
    };
    const timer = setTimeout(() => finish(), 8000);
    const abort = () => finish(new Error('Pembacaan dibatalkan.'));
    signal?.addEventListener('abort', abort, { once: true });
    video.onerror = () => finish(new Error('File video tidak bisa dibaca.'));
    video.onloadedmetadata = () => {
      const { videoWidth: width, videoHeight: height, duration } = video;
      if (!width || !height || !file.size || !Number.isFinite(duration) || duration <= 0) {
        finish(new Error('Metadata video tidak valid.'));
        return;
      }
      metadata = {
        fileName: file.name, filePath: file.name, fileSizeBytes: file.size, mimeType,
        width, height, durationMs: Math.max(1, Math.round(duration * 1000)), aspectRatio: width / height
      };
      video.onseeked = () => {
        try {
          const canvas = document.createElement('canvas');
          const scale = Math.min(1, 270 / width, 480 / height);
          canvas.width = Math.max(1, Math.round(width * scale));
          canvas.height = Math.max(1, Math.round(height * scale));
          const ctx = canvas.getContext('2d');
          if (ctx && metadata) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            metadata.thumbnailDataUrl = canvas.toDataURL('image/jpeg', 0.72);
          }
        } catch {
          // Thumbnail is optional; the measured metadata is still usable.
        }
        finish();
      };
      try { video.currentTime = Math.min(0.4, duration * 0.1); }
      catch { finish(); }
    };
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.src = previewUrl;
  });
}