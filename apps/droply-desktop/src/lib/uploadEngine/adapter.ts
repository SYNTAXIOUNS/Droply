import type {
  FirstCommentStatus,
  Platform,
  PlatformCapabilityMap,
  PlatformMetadataUnion,
  PublishMode
} from '@droply/shared';

export type ErrorActionKey = 'REAUTH_ACCOUNT' | 'COMPRESS_VIDEO' | 'EDIT_CAPTION' | null;
export type DryRunScenario = 'normal' | 'transient_429' | 'expired_token';

export interface UploadJobError {
  code: string;
  message: string;
  retryable: boolean;
  httpStatus?: number;
  action?: ErrorActionKey;
}

export class AdapterOperationError extends Error {
  readonly code: string;
  readonly retryable: boolean;
  readonly httpStatus?: number;
  readonly action: ErrorActionKey;

  constructor(params: UploadJobError) {
    super(params.message);
    this.name = 'AdapterOperationError';
    this.code = params.code;
    this.retryable = params.retryable;
    this.httpStatus = params.httpStatus;
    this.action = params.action ?? null;
  }
}

export interface UploadJobContext {
  targetId: string;
  postId: string;
  accountId: string;
  accountHandle: string;
  platform: Platform;
  publishMode: PublishMode;
  resolvedTitle: string;
  resolvedCaption: string;
  firstCommentText: string;
  firstCommentDelaySec: number;
  totalBytes: number;
  resumeFromBytes: number;
  uploadSessionUrl?: string | null;
  metadata: PlatformMetadataUnion;
  tokenExpiresAt: number | null;
  hasMissingBlocker?: boolean;
  dryRunScenario?: DryRunScenario;
  signal?: AbortSignal;
  getAccessToken: () => Promise<string>;
  onCheckpoint: (checkpoint: {
    bytesUploaded: number;
    uploadSessionUrl?: string | null;
    progress: number;
  }) => void;
  onStatus: (status: {
    phase: 'preflight' | 'uploading' | 'processing' | 'publishing' | 'first_comment' | 'succeeded' | 'failed' | 'paused';
    progress: number;
    message: string;
    bytesUploaded?: number;
    remoteId?: string;
    remotePostUrl?: string;
    firstCommentStatus?: FirstCommentStatus;
  }) => void;
  onLog: (level: 'info' | 'warn' | 'error' | 'debug', step: string, message: string) => void;
}

export interface PreflightOutcome {
  ok: boolean;
  blockers: string[];
  warnings: string[];
  manualReminders: string[];
}

export interface UploadChunkOutcome {
  sessionUrl: string;
  remoteMediaId: string;
  bytesUploaded: number;
}

export interface PublishOutcome {
  remoteMediaId: string;
  remotePostUrl?: string;
  remoteStatus: string;
  publishMode: PublishMode;
}

export interface FirstCommentOutcome {
  status: FirstCommentStatus;
  remoteCommentId?: string;
  note?: string;
}

/**
 * Kontrak seragam adapter platform untuk Droply Pro v2.0.
 * Memisahkan kemampuan API resmi (`capabilities`) sehingga UI tidak menjanjikan
 * fitur yang diblokir oleh API platform.
 */
export interface PlatformUploaderAdapter {
  readonly platform: Platform;
  readonly adapterName: string;
  readonly capabilities: PlatformCapabilityMap;
  preflight(ctx: UploadJobContext): Promise<PreflightOutcome>;
  uploadResumable(ctx: UploadJobContext): Promise<UploadChunkOutcome>;
  pollProcessing(ctx: UploadJobContext, remoteMediaId: string): Promise<void>;
  publish(ctx: UploadJobContext, remoteMediaId: string): Promise<PublishOutcome>;
  postFirstComment(ctx: UploadJobContext, remoteMediaId: string): Promise<FirstCommentOutcome>;
}

/**
 * Klasifikasi error teknis ke pesan Bahasa Indonesia yang actionable + status retryable.
 */
export function classifyUploadError(platform: Platform, err: unknown): UploadJobError {
  if (err instanceof AdapterOperationError) {
    return {
      code: err.code,
      message: err.message,
      retryable: err.retryable,
      httpStatus: err.httpStatus,
      action: err.action
    };
  }

  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (lower.includes('abort')) {
    return {
      code: 'PAUSED_BY_USER',
      message: `Upload ${platform} dijeda. Klik Resume untuk melanjutkan dari byte terakhir.`,
      retryable: false,
      action: null
    };
  }

  if (lower.includes('401') || lower.includes('invalid_grant') || lower.includes('token') || lower.includes('unauthorized')) {
    return {
      code: 'AUTH_EXPIRED',
      message: `Token akses ${platform} kedaluwarsa atau dicabut. Hubungkan ulang akun lalu coba lagi.`,
      retryable: false,
      httpStatus: 401,
      action: 'REAUTH_ACCOUNT'
    };
  }

  if (lower.includes('403') || lower.includes('permission') || lower.includes('scope')) {
    return {
      code: 'PERMISSION_DENIED',
      message: `Izin API ${platform} belum lengkap untuk aksi ini. Periksa scope OAuth akun.`,
      retryable: false,
      httpStatus: 403,
      action: 'REAUTH_ACCOUNT'
    };
  }

  if (lower.includes('format') || lower.includes('codec') || lower.includes('resolution') || lower.includes('size limit')) {
    return {
      code: 'MEDIA_REJECTED',
      message: `Video ditolak oleh ${platform}: format atau ukuran tidak memenuhi syarat.`,
      retryable: false,
      action: 'COMPRESS_VIDEO'
    };
  }

  if (lower.includes('caption') || lower.includes('too long') || lower.includes('character')) {
    return {
      code: 'CAPTION_INVALID',
      message: `Caption/judul melebihi batas ${platform}. Edit teks terlebih dahulu.`,
      retryable: false,
      action: 'EDIT_CAPTION'
    };
  }

  if (lower.includes('429') || lower.includes('rate limit') || lower.includes('quota')) {
    return {
      code: 'RATE_LIMITED',
      message: `Rate limit sementara dari ${platform} (HTTP 429). Sistem akan mencoba ulang otomatis.`,
      retryable: true,
      httpStatus: 429,
      action: null
    };
  }

  if (
    lower.includes('timeout') ||
    lower.includes('network') ||
    lower.includes('fetch') ||
    lower.includes('500') ||
    lower.includes('502') ||
    lower.includes('503') ||
    lower.includes('504')
  ) {
    return {
      code: 'TRANSIENT_NETWORK',
      message: `Gangguan jaringan sementara ke ${platform}. Aman di-retry otomatis.`,
      retryable: true,
      action: null
    };
  }

  return {
    code: 'UPLOAD_FAILED',
    message: raw || `Upload ke ${platform} gagal.`,
    retryable: false,
    action: null
  };
}
