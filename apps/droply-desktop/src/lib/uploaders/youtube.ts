import type { YouTubeSettings } from '@droply/contracts';
import { normalizeUploadError, type UploadResult, type UploadTargetInput } from './types';

/**
 * Upload ke YouTube Data API v3 menggunakan Resumable Upload (`videos.insert`).
 * Catatan: YouTube mengklasifikasikan video sebagai Shorts berdasarkan rasio vertikal
 * dan durasi saat pemrosesan — tidak ada endpoint khusus Shorts.
 */
export async function uploadToYouTube(input: UploadTargetInput): Promise<UploadResult> {
  const settings = input.settings as YouTubeSettings;
  const title = (settings.title?.trim() || input.caption.slice(0, 95) || input.fileName).slice(0, 100);
  const description = settings.description?.trim() || input.caption;

  try {
    input.onProgress({
      targetId: input.targetId,
      platform: 'youtube',
      status: 'uploading',
      progress: 8,
      message: 'Membuka sesi resumable YouTube...'
    });

    const initRes = await fetch(
      'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
      {
        method: 'POST',
        signal: input.signal,
        headers: {
          Authorization: `Bearer ${input.accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Length': String(input.file.size),
          'X-Upload-Content-Type': input.mimeType || 'video/mp4'
        },
        body: JSON.stringify({
          snippet: {
            title,
            description,
            tags: settings.tags ?? [],
            categoryId: '22' // People & Blogs
          },
          status: {
            privacyStatus: settings.privacy ?? 'public',
            selfDeclaredMadeForKids: false
          }
        })
      }
    );

    if (!initRes.ok) {
      const errText = await initRes.text();
      throw new Error(`HTTP ${initRes.status}: ${errText.slice(0, 180)}`);
    }

    const uploadUrl = initRes.headers.get('location');
    if (!uploadUrl) {
      throw new Error('YouTube tidak mengembalikan Location URL untuk sesi resumable.');
    }

    input.onProgress({
      targetId: input.targetId,
      platform: 'youtube',
      status: 'uploading',
      progress: 40,
      message: 'Mengirim byte video ke YouTube...'
    });

    const uploadRes = await fetch(uploadUrl, {
      method: 'PUT',
      signal: input.signal,
      headers: {
        'Content-Type': input.mimeType || 'video/mp4',
        'Content-Length': String(input.file.size)
      },
      body: input.file
    });

    if (!uploadRes.ok) {
      const errText = await uploadRes.text();
      throw new Error(`HTTP ${uploadRes.status}: ${errText.slice(0, 180)}`);
    }

    const data = (await uploadRes.json()) as { id?: string; status?: { uploadStatus?: string } };
    input.onProgress({
      targetId: input.targetId,
      platform: 'youtube',
      status: 'success',
      progress: 100,
      remoteId: data.id,
      message: 'Berhasil tayang di YouTube Shorts!'
    });

    return {
      targetId: input.targetId,
      platform: 'youtube',
      status: 'success',
      remoteId: data.id,
      remoteStatus: data.status?.uploadStatus ?? 'uploaded'
    };
  } catch (err) {
    const normalized = normalizeUploadError('youtube', err);
    input.onProgress({
      targetId: input.targetId,
      platform: 'youtube',
      status: 'failed',
      progress: 0,
      errorCode: normalized.code,
      message: normalized.message
    });
    return {
      targetId: input.targetId,
      platform: 'youtube',
      status: 'failed',
      errorCode: normalized.code,
      errorMessage: normalized.message
    };
  }
}
