import type {
  InstagramSettings,
  Platform,
  TikTokSettings,
  UploadStepStatus,
  YouTubeSettings
} from '@droply/contracts';

export interface UploadProgressEvent {
  targetId: string;
  platform: Platform;
  status: UploadStepStatus;
  progress: number;
  message: string;
  remoteId?: string;
  errorCode?: string;
}

export interface UploadTargetInput {
  targetId: string;
  platform: Platform;
  accessToken: string;
  providerUserId: string;
  caption: string;
  file: Blob | File;
  fileName: string;
  mimeType: string;
  settings: InstagramSettings | TikTokSettings | YouTubeSettings;
  publicVideoUrl?: string; // Opsional untuk Instagram Graph API container mode
  onProgress: (event: UploadProgressEvent) => void;
  signal?: AbortSignal;
}

export interface UploadResult {
  targetId: string;
  platform: Platform;
  status: 'success' | 'failed';
  remoteId?: string;
  remoteStatus?: string;
  errorCode?: string;
  errorMessage?: string;
}

export function normalizeUploadError(platform: Platform, err: unknown): {
  code: string;
  message: string;
} {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('401') || raw.toLowerCase().includes('invalid_grant') || raw.toLowerCase().includes('token')) {
    return {
      code: 'AUTH_EXPIRED',
      message: `Sesi ${platform} habis. Hubungkan ulang akun di halaman Accounts lalu klik Retry.`
    };
  }
  if (raw.includes('429') || raw.toLowerCase().includes('quota') || raw.toLowerCase().includes('rate')) {
    return {
      code: 'RATE_LIMITED',
      message: `Batas upload/kuota ${platform} sementara penuh. Tunggu sebentar lalu coba Retry.`
    };
  }
  if (raw.toLowerCase().includes('network') || raw.toLowerCase().includes('failed to fetch')) {
    return {
      code: 'NETWORK_ERROR',
      message: `Koneksi ke server ${platform} terputus. Kamu bisa langsung Retry hanya platform ini.`
    };
  }
  return {
    code: 'UPLOAD_FAILED',
    message: raw || `Upload ke ${platform} gagal. Silakan coba lagi.`
  };
}
