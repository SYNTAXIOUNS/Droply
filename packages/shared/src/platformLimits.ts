import type { Platform } from './schemas.js';

export type CapabilitySupport =
  | 'direct_api'
  | 'post_publish_hook'
  | 'draft_only'
  | 'manual_reminder'
  | 'unsupported';

export interface PlatformCapabilityMap {
  directPublish: CapabilitySupport;
  inboxDraft: CapabilitySupport;
  resumableUpload: CapabilitySupport;
  firstComment: CapabilitySupport;
  pinComment: CapabilitySupport;
  customCover: CapabilitySupport;
  collaborators: CapabilitySupport;
  locationTag: CapabilitySupport;
  userTags: CapabilitySupport;
  trendingAudio: CapabilitySupport;
  nativeScheduling: CapabilitySupport;
  commercialDisclosure: CapabilitySupport;
  aiLabel: CapabilitySupport;
}

export interface PlatformLimitConfig {
  id: Platform;
  label: string;
  shortLabel: string;
  accentColor: string;
  maxCaptionLength: number;
  maxTitleLength?: number;
  maxDescriptionLength?: number;
  maxFirstCommentLength: number;
  maxHashtags: number;
  maxMentions: number;
  maxCollaborators: number;
  maxTagsCount: number;
  minDurationSec: number;
  maxDurationSec: number;
  maxFileSizeMb: number;
  recommendedChunkBytes: number;
  minWidth: number;
  minHeight: number;
  allowedMimeTypes: readonly string[];
  recommendedRatio: string;
  aspectRatioTolerance: number;
  apiVersionNote: string;
  capabilities: PlatformCapabilityMap;
  manualReminders: readonly string[];
}

export const PLATFORM_LIMITS: Record<Platform, PlatformLimitConfig> = {
  instagram: {
    id: 'instagram',
    label: 'Instagram Reels',
    shortLabel: 'Instagram',
    accentColor: '#E1306C',
    maxCaptionLength: 2200,
    maxFirstCommentLength: 2200,
    maxHashtags: 30,
    maxMentions: 20,
    maxCollaborators: 3, // VERIFY_API_PARAM: batas collaborators Graph API dapat berubah (saat ini maks 3-5)
    maxTagsCount: 20,
    minDurationSec: 3,
    maxDurationSec: 180,
    maxFileSizeMb: 300,
    recommendedChunkBytes: 8 * 1024 * 1024,
    minWidth: 540,
    minHeight: 960,
    allowedMimeTypes: ['video/mp4', 'video/quicktime'],
    recommendedRatio: '9:16',
    aspectRatioTolerance: 0.08,
    apiVersionNote: 'Instagram Graph / Platform API (Business/Creator account)',
    capabilities: {
      directPublish: 'direct_api',
      inboxDraft: 'unsupported',
      resumableUpload: 'direct_api',
      firstComment: 'post_publish_hook',
      pinComment: 'manual_reminder',
      customCover: 'direct_api',
      collaborators: 'direct_api', // VERIFY_API_PARAM: memerlukan akun publik & izin endpoint
      locationTag: 'direct_api', // VERIFY_API_PARAM: memerlukan Pages Search / location_id valid
      userTags: 'direct_api',
      trendingAudio: 'manual_reminder',
      nativeScheduling: 'unsupported',
      commercialDisclosure: 'unsupported',
      aiLabel: 'unsupported'
    },
    manualReminders: [
      'Audio/musik tren Instagram tidak bisa dipilih lewat API — pastikan musik sudah tertanam di file video.',
      'Jika ingin menyematkan (pin) komentar pertama, lakukan manual di aplikasi Instagram.'
    ]
  },
  tiktok: {
    id: 'tiktok',
    label: 'TikTok',
    shortLabel: 'TikTok',
    accentColor: '#25F4EE',
    maxCaptionLength: 2200,
    maxFirstCommentLength: 150,
    maxHashtags: 20, // Rekomendasi aman TikTok agar tidak terdeteksi spam
    maxMentions: 10,
    maxCollaborators: 0,
    maxTagsCount: 0,
    minDurationSec: 3,
    maxDurationSec: 600,
    maxFileSizeMb: 4096,
    recommendedChunkBytes: 10 * 1024 * 1024, // TikTok: 5MB–64MB per chunk
    minWidth: 540,
    minHeight: 960,
    allowedMimeTypes: ['video/mp4', 'video/quicktime'],
    recommendedRatio: '9:16',
    aspectRatioTolerance: 0.1,
    apiVersionNote: 'TikTok Content Posting API v2 (Inbox Draft & Direct Post)',
    capabilities: {
      directPublish: 'draft_only', // Berubah menjadi direct_api otomatis saat scope video.publish & audit aktif
      inboxDraft: 'direct_api',
      resumableUpload: 'direct_api',
      firstComment: 'manual_reminder',
      pinComment: 'manual_reminder',
      customCover: 'direct_api',
      collaborators: 'unsupported',
      locationTag: 'unsupported',
      userTags: 'unsupported',
      trendingAudio: 'manual_reminder',
      nativeScheduling: 'unsupported',
      commercialDisclosure: 'direct_api', // brand_content_toggle / brand_organic_toggle
      aiLabel: 'direct_api' // is_aigc
    },
    manualReminders: [
      'Pilih lagu tren langsung di aplikasi TikTok (terutama bila memakai mode Inbox Draft).',
      'Komentar pertama & pin komentar belum dibuka oleh TikTok Content Posting API.'
    ]
  },
  youtube: {
    id: 'youtube',
    label: 'YouTube Shorts',
    shortLabel: 'YouTube',
    accentColor: '#FF0033',
    maxCaptionLength: 5000,
    maxTitleLength: 100,
    maxDescriptionLength: 5000,
    maxFirstCommentLength: 10000,
    maxHashtags: 15, // YouTube mengabaikan hashtag bila terlalu banyak (>15-60)
    maxMentions: 10,
    maxCollaborators: 0,
    maxTagsCount: 30,
    minDurationSec: 1,
    maxDurationSec: 180,
    maxFileSizeMb: 2048,
    recommendedChunkBytes: 8 * 1024 * 1024, // Harus kelipatan 256 KB
    minWidth: 540,
    minHeight: 960,
    allowedMimeTypes: ['video/mp4', 'video/quicktime', 'video/webm'],
    recommendedRatio: '9:16',
    aspectRatioTolerance: 0.12,
    apiVersionNote: 'YouTube Data API v3 (videos.insert resumable)',
    capabilities: {
      directPublish: 'direct_api',
      inboxDraft: 'unsupported',
      resumableUpload: 'direct_api',
      firstComment: 'post_publish_hook', // commentThreads.insert
      pinComment: 'manual_reminder',
      customCover: 'direct_api', // thumbnails.set (menambah biaya kuota)
      collaborators: 'unsupported',
      locationTag: 'unsupported',
      userTags: 'unsupported',
      trendingAudio: 'manual_reminder',
      nativeScheduling: 'direct_api', // status.publishAt saat privacyStatus === 'private'
      commercialDisclosure: 'unsupported',
      aiLabel: 'unsupported'
    },
    manualReminders: [
      'YouTube API tidak menyediakan endpoint untuk menyematkan (pin) komentar pertama — lakukan manual di YouTube Studio.',
      'Klasifikasi Shorts dilakukan otomatis oleh YouTube berdasarkan rasio vertikal & durasi ≤ 3 menit.'
    ]
  }
};

export interface TruncateResult {
  text: string;
  wasTruncated: boolean;
  originalLength: number;
  limit: number;
}

/**
 * Safe truncate guard agar caption/judul tidak terpotong di tengah surrogate pair emoji
 * maupun di tengah kata bila memungkinkan.
 */
export function safeTruncateText(input: string, maxLength: number): TruncateResult {
  const chars = Array.from(input);
  if (chars.length <= maxLength) {
    return {
      text: input,
      wasTruncated: false,
      originalLength: chars.length,
      limit: maxLength
    };
  }
  const sliced = chars.slice(0, Math.max(0, maxLength - 1)).join('');
  const lastSpace = sliced.lastIndexOf(' ');
  const cleanCut =
    lastSpace > maxLength * 0.7 ? sliced.slice(0, lastSpace).trimEnd() : sliced.trimEnd();
  return {
    text: `${cleanCut}…`,
    wasTruncated: true,
    originalLength: chars.length,
    limit: maxLength
  };
}

export function getCapabilityBadgeLabel(support: CapabilitySupport): string {
  switch (support) {
    case 'direct_api':
      return 'API Langsung';
    case 'post_publish_hook':
      return 'Post-Publish Hook';
    case 'draft_only':
      return 'Draft / Butuh Audit';
    case 'manual_reminder':
      return 'Manual';
    case 'unsupported':
      return 'Tidak Didukung';
  }
}
