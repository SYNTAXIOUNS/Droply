import type { TikTokSettings } from '@droply/contracts';
import { normalizeUploadError, type UploadResult, type UploadTargetInput } from './types';

const TIKTOK_API = 'https://open.tiktokapis.com';
const CHUNK_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Upload ke TikTok Content Posting API (`FILE_UPLOAD`).
 * - Mode `INBOX_DRAFT`: memakai endpoint `inbox/video/init/` (scope `video.upload`)
 * - Mode Direct Post (`PUBLIC_TO_EVERYONE` / `MUTUAL_FOLLOW_FRIENDS` / `SELF_ONLY`):
 *   memakai endpoint `video/init/` (scope `video.publish`).
 */
export async function uploadToTikTok(input: UploadTargetInput): Promise<UploadResult> {
  const settings = input.settings as TikTokSettings;
  const isDraft = settings.privacy === 'INBOX_DRAFT';
  const totalBytes = input.file.size;
  const chunkSize = totalBytes <= CHUNK_SIZE_BYTES ? totalBytes : CHUNK_SIZE_BYTES;
  const totalChunkCount = Math.ceil(totalBytes / chunkSize);

  try {
    input.onProgress({
      targetId: input.targetId,
      platform: 'tiktok',
      status: 'uploading',
      progress: 10,
      message: isDraft ? 'Menyiapkan Inbox Draft TikTok...' : 'Inisialisasi Direct Post TikTok...'
    });

    const initEndpoint = isDraft
      ? `${TIKTOK_API}/v2/post/publish/inbox/video/init/`
      : `${TIKTOK_API}/v2/post/publish/video/init/`;

    const initPayload = isDraft
      ? {
          source_info: {
            source: 'FILE_UPLOAD',
            video_size: totalBytes,
            chunk_size: chunkSize,
            total_chunk_count: totalChunkCount
          }
        }
      : {
          post_info: {
            title: input.caption.slice(0, 2200),
            privacy_level: settings.privacy,
            disable_comment: Boolean(settings.disableComment),
            disable_duet: Boolean(settings.disableDuet),
            disable_stitch: Boolean(settings.disableStitch)
          },
          source_info: {
            source: 'FILE_UPLOAD',
            video_size: totalBytes,
            chunk_size: chunkSize,
            total_chunk_count: totalChunkCount
          }
        };

    const initRes = await fetch(initEndpoint, {
      method: 'POST',
      signal: input.signal,
      headers: {
        Authorization: `Bearer ${input.accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8'
      },
      body: JSON.stringify(initPayload)
    });
    const initData = (await initRes.json()) as {
      data?: { publish_id?: string; upload_url?: string };
      error?: { code?: string; message?: string };
    };

    if (!initRes.ok || !initData.data?.upload_url || !initData.data.publish_id) {
      throw new Error(
        initData.error?.message ?? `HTTP ${initRes.status} saat inisialisasi TikTok.`
      );
    }

    const { publish_id: publishId, upload_url: uploadUrl } = initData.data;

    // Kirim chunk secara berurutan dengan Content-Range
    for (let i = 0; i < totalChunkCount; i++) {
      const start = i * chunkSize;
      const end = Math.min(start + chunkSize, totalBytes);
      const chunk = input.file.slice(start, end);

      const uploadRes = await fetch(uploadUrl, {
        method: 'PUT',
        signal: input.signal,
        headers: {
          'Content-Type': input.mimeType || 'video/mp4',
          'Content-Length': String(end - start),
          'Content-Range': `bytes ${start}-${end - 1}/${totalBytes}`
        },
        body: chunk
      });

      if (!uploadRes.ok) {
        throw new Error(`HTTP ${uploadRes.status} saat mengirim chunk ${i + 1}/${totalChunkCount}.`);
      }

      const pct = Math.round(15 + ((i + 1) / totalChunkCount) * 55);
      input.onProgress({
        targetId: input.targetId,
        platform: 'tiktok',
        status: 'uploading',
        progress: pct,
        message: `Mengunggah chunk ${i + 1}/${totalChunkCount} ke TikTok...`
      });
    }

    input.onProgress({
      targetId: input.targetId,
      platform: 'tiktok',
      status: 'processing',
      progress: 82,
      remoteId: publishId,
      message: 'Memverifikasi status publish TikTok...'
    });

    let remoteStatus = 'PROCESSING_UPLOAD';
    for (let attempt = 0; attempt < 15; attempt++) {
      await sleep(2500);
      const statusRes = await fetch(`${TIKTOK_API}/v2/post/publish/status/fetch/`, {
        method: 'POST',
        signal: input.signal,
        headers: {
          Authorization: `Bearer ${input.accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8'
        },
        body: JSON.stringify({ publish_id: publishId })
      });
      const statusData = (await statusRes.json()) as {
        data?: { status?: string; fail_reason?: string };
      };
      remoteStatus = statusData.data?.status ?? remoteStatus;
      if (remoteStatus === 'PUBLISH_COMPLETE' || remoteStatus === 'SEND_TO_USER_INBOX') {
        break;
      }
      if (remoteStatus === 'FAILED') {
        throw new Error(statusData.data?.fail_reason ?? 'TikTok gagal memproses video.');
      }
    }

    input.onProgress({
      targetId: input.targetId,
      platform: 'tiktok',
      status: 'success',
      progress: 100,
      remoteId: publishId,
      message: isDraft ? 'Terkirim ke Inbox Draft TikTok!' : 'Berhasil tayang di TikTok!'
    });

    return {
      targetId: input.targetId,
      platform: 'tiktok',
      status: 'success',
      remoteId: publishId,
      remoteStatus
    };
  } catch (err) {
    const normalized = normalizeUploadError('tiktok', err);
    input.onProgress({
      targetId: input.targetId,
      platform: 'tiktok',
      status: 'failed',
      progress: 0,
      errorCode: normalized.code,
      message: normalized.message
    });
    return {
      targetId: input.targetId,
      platform: 'tiktok',
      status: 'failed',
      errorCode: normalized.code,
      errorMessage: normalized.message
    };
  }
}
