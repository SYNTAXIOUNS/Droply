import { PLATFORM_LIMITS } from '@droply/shared';
import {
  AdapterOperationError,
  type FirstCommentOutcome,
  type PlatformUploaderAdapter,
  type PreflightOutcome,
  type PublishOutcome,
  type UploadChunkOutcome,
  type UploadJobContext
} from '../adapter';

/**
 * InstagramBusinessAdapter — Graph / Instagram Platform API
 * Alur produksi:
 * 1. Buat media container (`media_type=REELS`, `upload_type=resumable` atau `video_url`)
 *    Parameter opsional: `share_to_feed`, `thumb_offset`, `location_id`, `collaborators`, `user_tags`, `alt_text`
 *    // VERIFY_API_PARAM: pastikan versi Graph API & izin collaborators/location_id/alt_text sesuai App Review terbaru.
 * 2. Upload byte ke `rupload.facebook.com/ig-api-upload/...`
 * 3. Polling `status_code` sampai `FINISHED`
 * 4. `media_publish`
 * 5. Post-publish hook: `POST /{media-id}/comments` untuk first comment
 */
export class InstagramBusinessAdapter implements PlatformUploaderAdapter {
  readonly platform = 'instagram' as const;
  readonly adapterName = 'InstagramBusinessAdapter (Graph API)';
  readonly capabilities = PLATFORM_LIMITS.instagram.capabilities;

  async preflight(ctx: UploadJobContext): Promise<PreflightOutcome> {
    const limits = PLATFORM_LIMITS.instagram;
    const blockers: string[] = [];
    if (ctx.resolvedCaption.length > limits.maxCaptionLength) {
      blockers.push(`Caption Instagram melebihi ${limits.maxCaptionLength} karakter.`);
    }
    return {
      ok: blockers.length === 0,
      blockers,
      warnings: [],
      manualReminders: [...limits.manualReminders]
    };
  }

  async uploadResumable(_ctx: UploadJobContext): Promise<UploadChunkOutcome> {
    // VERIFY_API_PARAM: Hubungkan ke endpoint Graph API `/{ig-user-id}/media` & `rupload.facebook.com`
    // menggunakan file streaming Rust Tauri command untuk file besar.
    throw new AdapterOperationError({
      code: 'LIVE_API_NOT_CONFIGURED',
      message: 'Instagram Business live upload belum diaktifkan (aktifkan Mode Simulasi Dry-Run atau hubungkan OAuth produksi).',
      retryable: false,
      action: 'REAUTH_ACCOUNT'
    });
  }

  async pollProcessing(_ctx: UploadJobContext, _remoteMediaId: string): Promise<void> {
    // Poll GET /{container-id}?fields=status_code,status
  }

  async publish(_ctx: UploadJobContext, remoteMediaId: string): Promise<PublishOutcome> {
    return { remoteMediaId, remoteStatus: 'PENDING_LIVE_IMPL', publishMode: 'DIRECT_POST' };
  }

  async postFirstComment(_ctx: UploadJobContext, _remoteMediaId: string): Promise<FirstCommentOutcome> {
    // Post-publish hook: POST /{ig-media-id}/comments?message=...
    // VERIFY_API_PARAM: membutuhkan scope `instagram_manage_comments`
    return { status: 'skipped', note: 'Live comment hook menunggu token produksi.' };
  }
}

/**
 * TikTokContentAdapter — TikTok Content Posting API v2
 * Alur produksi:
 * 1. Query `/v2/post/publish/creator_info/query/` untuk memvalidasi `privacy_level_options`
 * 2. Init `/v2/post/publish/inbox/video/init/` (`INBOX_DRAFT`, scope `video.upload`)
 *    atau `/v2/post/publish/video/init/` (`DIRECT_POST`, scope `video.publish` setelah lulus audit)
 *    Metadata: `title`, `privacy_level`, `disable_comment`, `disable_duet`, `disable_stitch`,
 *    `video_cover_timestamp_ms`, `brand_content_toggle`, `brand_organic_toggle`, `is_aigc`
 *    // VERIFY_API_PARAM: cek nama field disclosure terbaru pada dokumentasi TikTok Content Posting API v2.
 * 3. Upload chunked PUT dengan header `Content-Range` (5MB–64MB per chunk)
 * 4. Poll `/v2/post/publish/status/fetch/`
 */
export class TikTokContentAdapter implements PlatformUploaderAdapter {
  readonly platform = 'tiktok' as const;
  readonly adapterName = 'TikTokContentAdapter (Content Posting API v2)';
  readonly capabilities = PLATFORM_LIMITS.tiktok.capabilities;

  async preflight(ctx: UploadJobContext): Promise<PreflightOutcome> {
    const limits = PLATFORM_LIMITS.tiktok;
    const warnings: string[] = [];
    if (ctx.publishMode === 'DIRECT_POST') {
      warnings.push('Pastikan aplikasi TikTok sudah lulus audit scope `video.publish` untuk Direct Post.');
    }
    return {
      ok: ctx.resolvedCaption.length <= limits.maxCaptionLength,
      blockers:
        ctx.resolvedCaption.length > limits.maxCaptionLength
          ? [`Caption TikTok melebihi ${limits.maxCaptionLength} karakter.`]
          : [],
      warnings,
      manualReminders: [...limits.manualReminders]
    };
  }

  async uploadResumable(_ctx: UploadJobContext): Promise<UploadChunkOutcome> {
    throw new AdapterOperationError({
      code: 'LIVE_API_NOT_CONFIGURED',
      message: 'TikTok live upload belum diaktifkan (aktifkan Mode Simulasi Dry-Run atau hubungkan OAuth produksi).',
      retryable: false,
      action: 'REAUTH_ACCOUNT'
    });
  }

  async pollProcessing(_ctx: UploadJobContext, _remoteMediaId: string): Promise<void> {}

  async publish(_ctx: UploadJobContext, remoteMediaId: string): Promise<PublishOutcome> {
    return { remoteMediaId, remoteStatus: 'PENDING_LIVE_IMPL', publishMode: 'INBOX_DRAFT' };
  }

  async postFirstComment(_ctx: UploadJobContext, _remoteMediaId: string): Promise<FirstCommentOutcome> {
    return { status: 'manual_required', note: 'TikTok Content Posting API belum membuka endpoint komentar.' };
  }
}

/**
 * YouTubeShortsAdapter — YouTube Data API v3
 * Alur produksi:
 * 1. POST `https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status`
 *    Metadata: `title`, `description`, `tags[]`, `categoryId`, `privacyStatus`, `publishAt`,
 *    `selfDeclaredMadeForKids`, `defaultLanguage`
 * 2. Kirim chunk kelipatan 256 KB dengan `Content-Range` (mendukung resume byte offset via HTTP 308)
 * 3. Opsional: `thumbnails.set` (pantau kuota YouTube API)
 * 4. Post-publish hook opsional: `commentThreads.insert` (pin komentar tetap manual)
 */
export class YouTubeShortsAdapter implements PlatformUploaderAdapter {
  readonly platform = 'youtube' as const;
  readonly adapterName = 'YouTubeShortsAdapter (Data API v3)';
  readonly capabilities = PLATFORM_LIMITS.youtube.capabilities;

  async preflight(ctx: UploadJobContext): Promise<PreflightOutcome> {
    const limits = PLATFORM_LIMITS.youtube;
    const blockers: string[] = [];
    if (limits.maxTitleLength && ctx.resolvedTitle.length > limits.maxTitleLength) {
      blockers.push(`Judul YouTube melebihi ${limits.maxTitleLength} karakter.`);
    }
    return {
      ok: blockers.length === 0,
      blockers,
      warnings: [],
      manualReminders: [...limits.manualReminders]
    };
  }

  async uploadResumable(_ctx: UploadJobContext): Promise<UploadChunkOutcome> {
    throw new AdapterOperationError({
      code: 'LIVE_API_NOT_CONFIGURED',
      message: 'YouTube live upload belum diaktifkan (aktifkan Mode Simulasi Dry-Run atau hubungkan OAuth produksi).',
      retryable: false,
      action: 'REAUTH_ACCOUNT'
    });
  }

  async pollProcessing(_ctx: UploadJobContext, _remoteMediaId: string): Promise<void> {}

  async publish(_ctx: UploadJobContext, remoteMediaId: string): Promise<PublishOutcome> {
    return { remoteMediaId, remoteStatus: 'PENDING_LIVE_IMPL', publishMode: 'DIRECT_POST' };
  }

  async postFirstComment(_ctx: UploadJobContext, _remoteMediaId: string): Promise<FirstCommentOutcome> {
    // Post-publish hook: POST https://www.googleapis.com/youtube/v3/commentThreads?part=snippet
    // VERIFY_API_PARAM: membutuhkan scope `https://www.googleapis.com/auth/youtube.force-ssl`
    return { status: 'skipped', note: 'Live commentThreads hook menunggu token produksi.' };
  }
}
