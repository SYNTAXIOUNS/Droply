import type { InstagramSettings } from '@droply/contracts';
import { normalizeUploadError, type UploadResult, type UploadTargetInput } from './types';

const GRAPH_BASE = 'https://graph.facebook.com/v21.0';
const RUPLOAD_BASE = 'https://rupload.facebook.com/ig-api-upload/v21.0';

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Upload Instagram Reels melalui Graph API (Resumable upload `rupload.facebook.com`
 * atau `video_url` HTTPS staging bila tersedia).
 * Membutuhkan akun Instagram Business/Creator yang terhubung ke Facebook Page.
 */
export async function uploadToInstagram(input: UploadTargetInput): Promise<UploadResult> {
  const settings = input.settings as InstagramSettings;

  try {
    input.onProgress({
      targetId: input.targetId,
      platform: 'instagram',
      status: 'uploading',
      progress: 12,
      message: 'Membuat container Reels di Instagram...'
    });

    const params = new URLSearchParams({
      media_type: 'REELS',
      caption: input.caption,
      share_to_feed: String(Boolean(settings.shareToFeed)),
      access_token: input.accessToken
    });

    if (input.publicVideoUrl) {
      params.set('video_url', input.publicVideoUrl);
    } else {
      params.set('upload_type', 'resumable');
    }

    const createRes = await fetch(`${GRAPH_BASE}/${input.providerUserId}/media?${params.toString()}`, {
      method: 'POST',
      signal: input.signal
    });
    const created = (await createRes.json()) as {
      id?: string;
      uri?: string;
      error?: { message?: string };
    };
    if (!createRes.ok || !created.id) {
      throw new Error(created.error?.message ?? `HTTP ${createRes.status} saat membuat container.`);
    }

    const containerId = created.id;

    // Jika mode resumable, unggah byte langsung dari desktop ke endpoint rupload Meta
    if (!input.publicVideoUrl) {
      input.onProgress({
        targetId: input.targetId,
        platform: 'instagram',
        status: 'uploading',
        progress: 42,
        message: 'Mengunggah video ke server Meta...'
      });

      const uploadUrl = created.uri ?? `${RUPLOAD_BASE}/${containerId}`;
      const uploadRes = await fetch(uploadUrl, {
        method: 'POST',
        signal: input.signal,
        headers: {
          Authorization: `OAuth ${input.accessToken}`,
          offset: '0',
          file_size: String(input.file.size)
        },
        body: input.file
      });

      if (!uploadRes.ok) {
        const errText = await uploadRes.text();
        throw new Error(`HTTP ${uploadRes.status} saat upload ke Meta: ${errText.slice(0, 180)}`);
      }
    }

    // Polling status pemrosesan container sebelum publish
    input.onProgress({
      targetId: input.targetId,
      platform: 'instagram',
      status: 'processing',
      progress: 72,
      message: 'Menunggu Instagram memproses Reels...'
    });

    let statusCode = 'IN_PROGRESS';
    for (let attempt = 0; attempt < 20; attempt++) {
      await sleep(3000);
      const statusRes = await fetch(
        `${GRAPH_BASE}/${containerId}?fields=status_code,status&access_token=${encodeURIComponent(input.accessToken)}`,
        { signal: input.signal }
      );
      const statusData = (await statusRes.json()) as {
        status_code?: string;
        status?: string;
      };
      statusCode = statusData.status_code ?? 'IN_PROGRESS';
      if (statusCode === 'FINISHED') break;
      if (statusCode === 'ERROR' || statusCode === 'EXPIRED') {
        throw new Error(`Pemrosesan Reels gagal (${statusCode}): ${statusData.status ?? ''}`);
      }
    }

    if (statusCode !== 'FINISHED') {
      throw new Error('Waktu tunggu pemrosesan Reels habis. Cek status di aplikasi sebelum Retry.');
    }

    input.onProgress({
      targetId: input.targetId,
      platform: 'instagram',
      status: 'processing',
      progress: 90,
      message: 'Mempublikasikan Reels...'
    });

    const pubParams = new URLSearchParams({
      creation_id: containerId,
      access_token: input.accessToken
    });
    const pubRes = await fetch(`${GRAPH_BASE}/${input.providerUserId}/media_publish?${pubParams.toString()}`, {
      method: 'POST',
      signal: input.signal
    });
    const pubData = (await pubRes.json()) as { id?: string; error?: { message?: string } };
    if (!pubRes.ok || !pubData.id) {
      throw new Error(pubData.error?.message ?? `HTTP ${pubRes.status} saat publish Reels.`);
    }

    input.onProgress({
      targetId: input.targetId,
      platform: 'instagram',
      status: 'success',
      progress: 100,
      remoteId: pubData.id,
      message: 'Reels berhasil dipublikasikan!'
    });

    return {
      targetId: input.targetId,
      platform: 'instagram',
      status: 'success',
      remoteId: pubData.id,
      remoteStatus: 'PUBLISHED'
    };
  } catch (err) {
    const normalized = normalizeUploadError('instagram', err);
    input.onProgress({
      targetId: input.targetId,
      platform: 'instagram',
      status: 'failed',
      progress: 0,
      errorCode: normalized.code,
      message: normalized.message
    });
    return {
      targetId: input.targetId,
      platform: 'instagram',
      status: 'failed',
      errorCode: normalized.code,
      errorMessage: normalized.message
    };
  }
}
