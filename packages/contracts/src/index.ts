export type Platform = 'instagram' | 'tiktok' | 'youtube';

export const PLATFORMS: readonly Platform[] = ['instagram', 'tiktok', 'youtube'] as const;

export type CaptionMode = 'shared' | 'per_platform';

export type AccountStatus = 'connected' | 'reauth_required' | 'disconnected';

export type TargetStatus =
  | 'draft'
  | 'queued'
  | 'uploading'
  | 'processing'
  | 'succeeded'
  | 'failed'
  | 'cancelled';

export type UploadStepStatus = 'idle' | 'uploading' | 'processing' | 'success' | 'failed';

export type TikTokPrivacy =
  | 'PUBLIC_TO_EVERYONE'
  | 'MUTUAL_FOLLOW_FRIENDS'
  | 'SELF_ONLY'
  | 'INBOX_DRAFT';

export type YouTubePrivacy = 'public' | 'unlisted' | 'private';

export interface InstagramSettings {
  shareToFeed: boolean;
}

export interface TikTokSettings {
  privacy: TikTokPrivacy;
  disableComment: boolean;
  disableDuet: boolean;
  disableStitch: boolean;
}

export interface YouTubeSettings {
  title: string;
  description: string;
  tags: string[];
  privacy: YouTubePrivacy;
}

export interface PlatformSettingsMap {
  instagram: InstagramSettings;
  tiktok: TikTokSettings;
  youtube: YouTubeSettings;
}

export type PlatformSettings<P extends Platform = Platform> = P extends 'instagram'
  ? InstagramSettings
  : P extends 'tiktok'
    ? TikTokSettings
    : YouTubeSettings;

export interface PlatformSpec {
  id: Platform;
  label: string;
  shortLabel: string;
  accentColor: string;
  maxCaptionLength: number;
  maxTitleLength?: number;
  maxDurationSec: number;
  minDurationSec: number;
  maxFileSizeMb: number;
  minWidth: number;
  minHeight: number;
  allowedMimeTypes: readonly string[];
  recommendedRatio: string;
  aspectRatioTolerance: number;
  apiNote: string;
}

export const PLATFORM_SPECS: Record<Platform, PlatformSpec> = {
  instagram: {
    id: 'instagram',
    label: 'Instagram Reels',
    shortLabel: 'Instagram',
    accentColor: '#E1306C',
    maxCaptionLength: 2200,
    minDurationSec: 3,
    maxDurationSec: 180,
    maxFileSizeMb: 300,
    minWidth: 540,
    minHeight: 960,
    allowedMimeTypes: ['video/mp4', 'video/quicktime'],
    recommendedRatio: '9:16',
    aspectRatioTolerance: 0.08,
    apiNote: 'Instagram Graph API (Business/Creator account)'
  },
  tiktok: {
    id: 'tiktok',
    label: 'TikTok',
    shortLabel: 'TikTok',
    accentColor: '#25F4EE',
    maxCaptionLength: 2200,
    minDurationSec: 3,
    maxDurationSec: 600,
    maxFileSizeMb: 4096,
    minWidth: 540,
    minHeight: 960,
    allowedMimeTypes: ['video/mp4', 'video/quicktime'],
    recommendedRatio: '9:16',
    aspectRatioTolerance: 0.1,
    apiNote: 'TikTok Content Posting API (Inbox Draft & Direct Post)'
  },
  youtube: {
    id: 'youtube',
    label: 'YouTube Shorts',
    shortLabel: 'YouTube',
    accentColor: '#FF0033',
    maxCaptionLength: 5000,
    maxTitleLength: 100,
    minDurationSec: 1,
    maxDurationSec: 180,
    maxFileSizeMb: 2048,
    minWidth: 540,
    minHeight: 960,
    allowedMimeTypes: ['video/mp4', 'video/quicktime', 'video/webm'],
    recommendedRatio: '9:16',
    aspectRatioTolerance: 0.12,
    apiNote: 'YouTube Data API v3 (resumable videos.insert)'
  }
};

export interface VideoMetadata {
  fileName: string;
  filePath: string;
  fileSizeBytes: number;
  mimeType: string;
  width: number;
  height: number;
  durationMs: number;
  aspectRatio: number;
  thumbnailDataUrl?: string;
}

export interface ValidationCheckItem {
  key: 'format' | 'ratio' | 'resolution' | 'duration' | 'size';
  label: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
}

export interface PlatformValidationResult {
  platform: Platform;
  compatible: boolean;
  checks: ValidationCheckItem[];
}

export interface AccountRecord {
  id: string;
  platform: Platform;
  providerUserId: string;
  displayName: string;
  handle: string;
  avatarUrl?: string;
  status: AccountStatus;
  scopes: string[];
  credentialRef: string | null;
  tokenExpiresAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface PostRecord {
  id: string;
  title: string | null;
  videoPath: string;
  videoFileName: string;
  videoSizeBytes: number | null;
  videoFingerprint: string | null;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  mimeType: string | null;
  thumbnailDataUrl?: string | null;
  captionMode: CaptionMode;
  masterCaption: string;
  validationJson: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface PostTargetRecord {
  id: string;
  postId: string;
  accountId: string;
  platform: Platform;
  captionSnapshot: string;
  settingsJson: string;
  status: TargetStatus;
  progress: number;
  attempts: number;
  nextRetryAt: number | null;
  remoteId: string | null;
  remoteStatus: string | null;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  startedAt: number | null;
  completedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface TemplateRecord {
  id: string;
  name: string;
  caption: string;
  hashtags: string[];
  createdAt: number;
  updatedAt: number;
}

export interface LicenseRecord {
  id: 1;
  licenseRef: string;
  maskedKey: string;
  deviceId: string;
  deviceName: string;
  status: 'active' | 'expired' | 'revoked';
  plan: string;
  maxDevices: number;
  activeDevices: number;
  leaseExpiresAt: number | null;
  lastVerifiedAt: number | null;
  updatedAt: number;
}

export interface OAuthStartRequest {
  codeChallenge: string;
  codeChallengeMethod: 'S256';
  state: string;
  redirectMode?: 'deep_link' | 'loopback' | 'web_callback' | 'windows_callback';
  loopbackPort?: number;
}

export interface OAuthStartResponse {
  transactionId: string;
  authorizationUrl: string;
  expiresAt: number;
}

export interface OAuthExchangeRequest {
  handoffCode: string;
  codeVerifier: string;
  state: string;
}

export interface OAuthTokenBundle {
  platform: Platform;
  providerUserId: string;
  displayName: string;
  handle: string;
  accessToken: string;
  refreshToken?: string;
  expiresInSec: number;
  scopes: string[];
}

export interface OAuthRefreshRequest {
  refreshToken: string;
}

export interface LicenseActivateRequest {
  licenseKey: string;
  deviceId: string;
  deviceName: string;
}

export interface LicenseVerifyRequest {
  licenseKey: string;
  deviceId: string;
}

export interface LicenseResponse {
  valid: boolean;
  status: 'active' | 'expired' | 'revoked' | 'invalid';
  plan: string;
  maskedKey: string;
  maxDevices: number;
  activeDevices: number;
  devices: Array<{
    deviceId: string;
    deviceName: string;
    activatedAt: number;
    lastSeenAt: number;
  }>;
  leaseToken: string;
  leaseExpiresAt: number;
  message?: string;
}

export interface ApiErrorPayload {
  code: string;
  message: string;
  retryable?: boolean;
}

// ==========================================
// Hybrid Multi-Platform Runtime Contracts
// ==========================================

export type RuntimePlatform = 'web' | 'windows' | 'macos' | 'linux' | 'android' | 'ios';

export interface RuntimeInfo {
  platform: RuntimePlatform;
  isNative: boolean;
  isTauri: boolean;
  isMobile: boolean;
  isDesktop: boolean;
  isWeb: boolean;
  isStandalonePwa: boolean;
  oauthRedirectMode: 'deep_link' | 'loopback' | 'web_callback';
  storageBackend: 'sqlite' | 'browser_storage';
}

// ==========================================
// ClassAI Router AI Contracts
// ==========================================

export type AiTone = 'santai' | 'edukatif' | 'profesional' | 'soft_sell' | 'storytelling';

export type AiLanguage = 'id' | 'en';

export interface AiModelOption {
  id: string;
  label: string;
  tier: 'hemat' | 'seimbang' | 'premium';
  bestFor: string;
}

export interface AiStatusResponse {
  enabled: boolean;
  provider: 'classai';
  defaultModel: string;
  models: AiModelOption[];
}

export interface AiCaptionRequest {
  topic: string;
  platforms: Platform[];
  tone: AiTone;
  language?: AiLanguage;
  niche?: string;
  targetAudience?: string;
  callToAction?: string;
  videoFileName?: string;
  durationSec?: number;
  model?: string;
}

export interface AiGeneratedPlatformCaption {
  caption: string;
  hashtags: string[];
  title?: string;
}

export interface AiCaptionResponse {
  model: string;
  masterCaption: string;
  hooks: string[];
  hashtags: string[];
  perPlatform: Partial<Record<Platform, AiGeneratedPlatformCaption>>;
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  };
}

export interface AiRewriteRequest {
  text: string;
  tone: AiTone;
  platform?: Platform;
  language?: AiLanguage;
  instruction?: string;
  model?: string;
}

export interface AiRewriteResponse {
  model: string;
  rewritten: string;
  hashtags: string[];
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  };
}
