import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Film,
  Hash,
  Rocket,
  Save,
  Sparkles,
  Trash2,
  UploadCloud,
  XCircle
} from 'lucide-react';
import {
  PLATFORM_SPECS,
  PLATFORMS,
  type AccountRecord,
  type AiCaptionResponse,
  type CaptionMode,
  type InstagramSettings,
  type Platform,
  type PlatformValidationResult,
  type TemplateRecord,
  type TikTokPrivacy,
  type TikTokSettings,
  type VideoMetadata,
  type YouTubePrivacy,
  type YouTubeSettings
} from '@droply/contracts';
import {
  formatAspectRatio,
  formatBytes,
  formatDuration,
  probeVideoFile,
  validateVideoAllPlatforms
} from '../lib/videoValidator';
import { AiCaptionStudio } from './AiCaptionStudio';
import { PlatformIcon, platformBadgeClasses } from './PlatformIcon';

export interface ComposerSubmitPayload {
  metadata: VideoMetadata | null;
  file: File | null;
  selectedPlatforms: Platform[];
  captionMode: CaptionMode;
  masterCaption: string;
  perPlatformCaptions: Record<Platform, string>;
  instagramSettings: InstagramSettings;
  tiktokSettings: TikTokSettings;
  youtubeSettings: YouTubeSettings;
}

interface ComposerViewProps {
  accounts: AccountRecord[];
  templates: TemplateRecord[];
  defaultCaptionMode: CaptionMode;
  serverUrl: string;
  preferredAiModel?: string;
  initialCaption?: string;
  onSaveDraft: (payload: ComposerSubmitPayload) => void;
  onUploadNow: (payload: ComposerSubmitPayload) => void;
  onGoToAccounts: () => void;
  onChangePreferredAiModel?: (model: string) => void;
}

export function ComposerView({
  accounts,
  templates,
  defaultCaptionMode,
  serverUrl,
  preferredAiModel,
  initialCaption,
  onSaveDraft,
  onUploadNow,
  onGoToAccounts,
  onChangePreferredAiModel
}: ComposerViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [metadata, setMetadata] = useState<VideoMetadata | null>(null);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [isProbing, setIsProbing] = useState(false);

  const [selectedPlatforms, setSelectedPlatforms] = useState<Platform[]>([
    'instagram',
    'tiktok',
    'youtube'
  ]);
  const [captionMode, setCaptionMode] = useState<CaptionMode>(defaultCaptionMode);
  const [activePlatformTab, setActivePlatformTab] = useState<Platform>('instagram');
  const [masterCaption, setMasterCaption] = useState(initialCaption ?? '');
  const [perPlatformCaptions, setPerPlatformCaptions] = useState<Record<Platform, string>>({
    instagram: initialCaption ?? '',
    tiktok: initialCaption ?? '',
    youtube: initialCaption ?? ''
  });

  const [instagramSettings, setInstagramSettings] = useState<InstagramSettings>({
    shareToFeed: true
  });
  const [tiktokSettings, setTiktokSettings] = useState<TikTokSettings>({
    privacy: 'PUBLIC_TO_EVERYONE',
    disableComment: false,
    disableDuet: false,
    disableStitch: false
  });
  const [youtubeSettings, setYoutubeSettings] = useState<YouTubeSettings>({
    title: '',
    description: initialCaption ?? '',
    tags: ['shorts', 'creator'],
    privacy: 'public'
  });
  const [tagInput, setTagInput] = useState('shorts, creator');
  const [showTemplatesPopover, setShowTemplatesPopover] = useState(false);
  const [showAiStudio, setShowAiStudio] = useState(false);

  const validations = useMemo<Record<Platform, PlatformValidationResult> | null>(() => {
    if (!metadata) return null;
    return validateVideoAllPlatforms(metadata);
  }, [metadata]);

  const handleFileSelected = async (picked: File | null) => {
    if (!picked) return;
    setProbeError(null);
    setIsProbing(true);
    try {
      const result = await probeVideoFile(picked);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setFile(picked);
      setPreviewUrl(result.previewUrl);
      setMetadata(result.metadata);
      if (!youtubeSettings.title) {
        const cleanTitle = picked.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
        setYoutubeSettings((prev) => ({ ...prev, title: cleanTitle.slice(0, 100) }));
      }
    } catch (err) {
      setProbeError(err instanceof Error ? err.message : 'Gagal membaca file video.');
    } finally {
      setIsProbing(false);
    }
  };

  const clearVideo = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl(null);
    setMetadata(null);
    setProbeError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const togglePlatform = (platform: Platform) => {
    setSelectedPlatforms((prev) =>
      prev.includes(platform) ? prev.filter((p) => p !== platform) : [...prev, platform]
    );
  };

  const applyTemplate = (tpl: TemplateRecord) => {
    const combined = [tpl.caption.trim(), tpl.hashtags.join(' ')].filter(Boolean).join('\n\n');
    if (captionMode === 'shared') {
      setMasterCaption(combined);
    } else {
      setPerPlatformCaptions((prev) => ({ ...prev, [activePlatformTab]: combined }));
      if (activePlatformTab === 'youtube') {
        setYoutubeSettings((prev) => ({
          ...prev,
          description: combined,
          tags: tpl.hashtags.map((h) => h.replace(/^#/, ''))
        }));
        setTagInput(tpl.hashtags.map((h) => h.replace(/^#/, '')).join(', '));
      }
    }
    setShowTemplatesPopover(false);
  };

  const applyAiMaster = (text: string) => {
    if (captionMode === 'shared') {
      setMasterCaption(text);
    } else {
      setPerPlatformCaptions((prev) => ({ ...prev, [activePlatformTab]: text }));
      if (activePlatformTab === 'youtube') {
        setYoutubeSettings((prev) => ({ ...prev, description: text }));
      }
    }
  };

  const applyAiPerPlatform = (ai: AiCaptionResponse) => {
    const tagsStr = ai.hashtags.join(' ');
    const master = [ai.masterCaption, tagsStr].filter(Boolean).join('\n\n');
    const ig = ai.perPlatform.instagram
      ? [ai.perPlatform.instagram.caption, ai.perPlatform.instagram.hashtags.join(' ')]
          .filter(Boolean)
          .join('\n\n')
      : master;
    const tt = ai.perPlatform.tiktok
      ? [ai.perPlatform.tiktok.caption, ai.perPlatform.tiktok.hashtags.join(' ')]
          .filter(Boolean)
          .join('\n\n')
      : master;
    const ytDesc = ai.perPlatform.youtube
      ? [ai.perPlatform.youtube.caption, ai.perPlatform.youtube.hashtags.join(' ')]
          .filter(Boolean)
          .join('\n\n')
      : master;

    setMasterCaption(master);
    setPerPlatformCaptions({ instagram: ig, tiktok: tt, youtube: ytDesc });
    if (ai.perPlatform.youtube) {
      const nextTags = ai.perPlatform.youtube.hashtags.map((h) => h.replace(/^#/, ''));
      setYoutubeSettings((prev) => ({
        ...prev,
        title: ai.perPlatform.youtube?.title ?? prev.title,
        description: ytDesc,
        tags: nextTags.length > 0 ? nextTags : prev.tags
      }));
      if (nextTags.length > 0) setTagInput(nextTags.join(', '));
    }
    setCaptionMode('per_platform');
  };

  const handleToggleCaptionMode = () => {
    if (captionMode === 'shared') {
      // Salin master caption ke semua tab agar user tidak mengetik ulang dari nol
      setPerPlatformCaptions({
        instagram: masterCaption,
        tiktok: masterCaption,
        youtube: masterCaption
      });
      setYoutubeSettings((prev) => ({
        ...prev,
        description: prev.description || masterCaption
      }));
      setCaptionMode('per_platform');
    } else {
      setCaptionMode('shared');
    }
  };

  const buildPayload = (): ComposerSubmitPayload => ({
    metadata,
    file,
    selectedPlatforms,
    captionMode,
    masterCaption,
    perPlatformCaptions,
    instagramSettings,
    tiktokSettings,
    youtubeSettings: {
      ...youtubeSettings,
      tags: tagInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
    }
  });

  const canUpload = Boolean(metadata && selectedPlatforms.length > 0);
  const canSaveDraft = Boolean(
    metadata || masterCaption.trim() || Object.values(perPlatformCaptions).some((c) => c.trim())
  );

  const masterOverLimit = selectedPlatforms.filter(
    (p) => masterCaption.length > PLATFORM_SPECS[p].maxCaptionLength
  );

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-white tracking-tight">
            Composer
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Drop satu video vertikal, atur caption sepuasnya, lalu luncurkan ke semua platform sekaligus.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-400 bg-white/[0.04] border border-white/[0.08] px-3 py-1.5 rounded-full">
          <Sparkles className="w-3.5 h-3.5 text-blue-400" />
          <span>Upload paralel aktif • Retry per platform</span>
        </div>
      </header>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* KOLOM KIRI: Dropzone, Preview 9:16, Validasi */}
        <section className="xl:col-span-5 space-y-4">
          <div className="droply-card p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <Film className="w-4 h-4 text-blue-400" />
                Video Sumber
              </h2>
              {metadata && (
                <button
                  type="button"
                  onClick={clearVideo}
                  className="text-xs text-slate-400 hover:text-rose-300 flex items-center gap-1 transition cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Ganti video
                </button>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
              className="hidden"
              onChange={(e) => void handleFileSelected(e.target.files?.[0] ?? null)}
            />

            {!previewUrl ? (
              <div
                role="button"
                tabIndex={0}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  void handleFileSelected(e.dataTransfer.files?.[0] ?? null);
                }}
                className={`group rounded-2xl border-2 border-dashed p-8 text-center transition-all cursor-pointer flex flex-col items-center justify-center min-h-[340px] ${
                  isDragging
                    ? 'border-[#4969EA] bg-[#4969EA]/15'
                    : 'border-white/15 bg-white/[0.02] hover:border-[#4969EA]/60 hover:bg-[#4969EA]/[0.06]'
                }`}
              >
                <div className="w-16 h-16 rounded-2xl bg-[#4969EA]/20 border border-[#4969EA]/40 flex items-center justify-center mb-4 group-hover:scale-105 transition">
                  <UploadCloud className="w-8 h-8 text-blue-300" />
                </div>
                <p className="font-display font-bold text-base text-white">
                  {isProbing ? 'Mengecek metadata video...' : 'Drop video kamu di sini'}
                </p>
                <p className="text-xs text-slate-400 mt-1.5 max-w-[260px] leading-relaxed">
                  Tarik & lepas file <span className="text-slate-200 font-medium">MP4 / MOV</span> vertikal 9:16, atau klik buat pilih dari komputermu.
                </p>
                <span className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded-xl bg-white/[0.06] text-slate-200 border border-white/10 group-hover:bg-[#4969EA] group-hover:border-[#4969EA] transition">
                  Pilih File Video
                </span>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="relative mx-auto w-full max-w-[240px] aspect-[9/16] rounded-2xl overflow-hidden bg-black border border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.5)]">
                  <video
                    src={previewUrl}
                    controls
                    className="w-full h-full object-contain bg-black"
                  />
                </div>

                {metadata && (
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] p-2.5">
                      <div className="text-slate-500">Nama File</div>
                      <div className="text-slate-100 font-medium truncate mt-0.5" title={metadata.fileName}>
                        {metadata.fileName}
                      </div>
                    </div>
                    <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] p-2.5">
                      <div className="text-slate-500">Ukuran</div>
                      <div className="text-slate-100 font-medium mt-0.5">
                        {formatBytes(metadata.fileSizeBytes)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] p-2.5">
                      <div className="text-slate-500">Resolusi & Rasio</div>
                      <div className="text-slate-100 font-medium mt-0.5">
                        {metadata.width}×{metadata.height} ({formatAspectRatio(metadata.width, metadata.height)})
                      </div>
                    </div>
                    <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] p-2.5">
                      <div className="text-slate-500">Durasi</div>
                      <div className="text-slate-100 font-medium mt-0.5">
                        {formatDuration(metadata.durationMs)}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {probeError && (
              <div className="mt-3 rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-200 flex items-start gap-2">
                <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{probeError}</span>
              </div>
            )}
          </div>

          {/* Checklist Kompatibilitas */}
          <div className="droply-card p-5">
            <h3 className="text-sm font-bold text-white mb-3">Checklist Kompatibilitas Otomatis</h3>
            {!validations ? (
              <p className="text-xs text-slate-400 leading-relaxed">
                Pilih video terlebih dahulu untuk mengecek kecocokan resolusi, rasio 9:16, durasi, dan ukuran di Instagram Reels, TikTok, serta YouTube Shorts.
              </p>
            ) : (
              <div className="space-y-2.5">
                {PLATFORMS.map((platform) => {
                  const result = validations[platform];
                  const failed = result.checks.filter((c) => c.status === 'fail');
                  const warned = result.checks.filter((c) => c.status === 'warn');
                  return (
                    <div
                      key={platform}
                      className="rounded-xl bg-white/[0.03] border border-white/[0.06] p-3"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                          <PlatformIcon platform={platform} className="w-3.5 h-3.5 text-blue-300" />
                          {PLATFORM_SPECS[platform].label}
                        </span>
                        {result.compatible ? (
                          warned.length > 0 ? (
                            <span className="text-[11px] font-semibold text-amber-300 flex items-center gap-1">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              Siap (catatan)
                            </span>
                          ) : (
                            <span className="text-[11px] font-semibold text-emerald-300 flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Siap upload
                            </span>
                          )
                        ) : (
                          <span className="text-[11px] font-semibold text-rose-300 flex items-center gap-1">
                            <XCircle className="w-3.5 h-3.5" />
                            Perlu disesuaikan
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {result.checks.map((c) => (
                          <span
                            key={c.key}
                            title={c.detail}
                            className={`text-[10px] px-2 py-0.5 rounded-full border ${
                              c.status === 'pass'
                                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20'
                                : c.status === 'warn'
                                  ? 'bg-amber-500/10 text-amber-200 border-amber-500/25'
                                  : 'bg-rose-500/10 text-rose-300 border-rose-500/25'
                            }`}
                          >
                            {c.label}: {c.detail}
                          </span>
                        ))}
                      </div>
                      {failed.length > 0 && (
                        <p className="text-[11px] text-rose-300 mt-1.5">
                          Cek lagi: {failed.map((f) => `${f.label} (${f.detail})`).join(', ')}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* KOLOM KANAN: Platform Tujuan, Toggle Caption, Settings Spesifik, Actions */}
        <section className="xl:col-span-7 space-y-4">
          {/* Pemilihan Platform */}
          <div className="droply-card p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-white">Target Platform</h2>
              <button
                type="button"
                onClick={onGoToAccounts}
                className="text-xs text-blue-300 hover:text-blue-200 transition cursor-pointer"
              >
                Kelola akun
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {PLATFORMS.map((platform) => {
                const spec = PLATFORM_SPECS[platform];
                const checked = selectedPlatforms.includes(platform);
                const acc = accounts.find((a) => a.platform === platform && a.status === 'connected');
                return (
                  <button
                    key={platform}
                    type="button"
                    onClick={() => togglePlatform(platform)}
                    className={`rounded-xl p-3.5 text-left border transition-all cursor-pointer ${
                      checked
                        ? 'bg-[#4969EA]/15 border-[#4969EA]/60'
                        : 'bg-white/[0.02] border-white/[0.08] hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span
                        className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2 py-0.5 rounded-full border ${platformBadgeClasses(platform)}`}
                      >
                        <PlatformIcon platform={platform} className="w-3.5 h-3.5" />
                        {spec.shortLabel}
                      </span>
                      <span
                        className={`w-4 h-4 rounded-md border flex items-center justify-center text-[10px] ${
                          checked
                            ? 'bg-[#4969EA] border-[#4969EA] text-white'
                            : 'border-white/25 bg-transparent'
                        }`}
                      >
                        {checked ? '✓' : ''}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-white truncate">
                      {acc ? acc.handle : 'Belum terhubung'}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {acc ? acc.displayName : 'Klik "Kelola akun"'}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Caption & Pengaturan */}
          <div className="droply-card p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-white">Samakan Caption di Semua Platform</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {captionMode === 'shared'
                    ? 'Aktif: 1 master caption langsung dipakai ke semua platform.'
                    : 'Nonaktif: atur gaya bahasa, hashtag, dan setting tiap platform.'}
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setShowAiStudio(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#4969EA]/20 hover:bg-[#4969EA]/35 text-blue-200 border border-[#4969EA]/45 transition cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-blue-300" />
                  AI Caption
                </button>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowTemplatesPopover((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] text-slate-200 border border-white/10 transition cursor-pointer"
                  >
                    <Hash className="w-3.5 h-3.5 text-blue-400" />
                    Template
                  </button>
                  {showTemplatesPopover && (
                    <div className="absolute right-0 mt-2 w-72 rounded-xl bg-[#232A35] border border-white/15 shadow-2xl p-2 z-20 space-y-1">
                      {templates.length === 0 ? (
                        <p className="text-xs text-slate-400 p-2">Belum ada template tersimpan.</p>
                      ) : (
                        templates.map((tpl) => (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() => applyTemplate(tpl)}
                            className="w-full text-left p-2.5 rounded-lg hover:bg-white/[0.06] transition cursor-pointer"
                          >
                            <div className="text-xs font-semibold text-white">{tpl.name}</div>
                            <div className="text-[11px] text-slate-400 truncate mt-0.5">
                              {tpl.caption}
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={captionMode === 'shared'}
                  onClick={handleToggleCaptionMode}
                  className={`relative w-12 h-6 rounded-full transition-colors cursor-pointer ${
                    captionMode === 'shared' ? 'bg-[#4969EA]' : 'bg-white/15'
                  }`}
                >
                  <span
                    className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white transition-transform ${
                      captionMode === 'shared' ? 'translate-x-6' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>

            {captionMode === 'shared' ? (
              <div className="space-y-3">
                <textarea
                  rows={6}
                  value={masterCaption}
                  onChange={(e) => setMasterCaption(e.target.value)}
                  placeholder="Tulis caption kece buat semua platform sekaligus... Tambahkan hashtag favoritmu juga ✨"
                  className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] focus:ring-2 focus:ring-[#4969EA]/25 outline-none p-4 text-sm text-slate-100 placeholder:text-slate-500 resize-y"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap gap-2">
                    {selectedPlatforms.map((p) => {
                      const max = PLATFORM_SPECS[p].maxCaptionLength;
                      const over = masterCaption.length > max;
                      return (
                        <span
                          key={p}
                          className={`px-2 py-0.5 rounded-full border ${
                            over
                              ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                              : 'bg-white/[0.04] text-slate-400 border-white/[0.08]'
                          }`}
                        >
                          {PLATFORM_SPECS[p].shortLabel}: {masterCaption.length}/{max}
                        </span>
                      );
                    })}
                  </div>
                  {masterOverLimit.length > 0 && (
                    <span className="text-rose-300 font-medium">
                      Melebihi batas {masterOverLimit.join(', ')}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex gap-2 p-1 rounded-xl bg-[#111419] border border-white/[0.08]">
                  {PLATFORMS.map((platform) => {
                    const active = activePlatformTab === platform;
                    return (
                      <button
                        key={platform}
                        type="button"
                        onClick={() => setActivePlatformTab(platform)}
                        className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition cursor-pointer ${
                          active
                            ? 'bg-[#4969EA] text-white'
                            : 'text-slate-400 hover:text-slate-100'
                        }`}
                      >
                        <PlatformIcon platform={platform} className="w-3.5 h-3.5" />
                        {PLATFORM_SPECS[platform].shortLabel}
                      </button>
                    );
                  })}
                </div>

                {activePlatformTab === 'instagram' && (
                  <div className="space-y-3">
                    <div>
                      <textarea
                        rows={5}
                        value={perPlatformCaptions.instagram}
                        onChange={(e) =>
                          setPerPlatformCaptions((prev) => ({ ...prev, instagram: e.target.value }))
                        }
                        placeholder="Caption khusus Instagram Reels..."
                        className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] focus:ring-2 focus:ring-[#4969EA]/25 outline-none p-4 text-sm text-slate-100 placeholder:text-slate-500"
                      />
                      <div className="text-right text-xs text-slate-400 mt-1">
                        {perPlatformCaptions.instagram.length}/{PLATFORM_SPECS.instagram.maxCaptionLength} karakter
                      </div>
                    </div>
                    <label className="flex items-center justify-between rounded-xl bg-white/[0.03] border border-white/[0.07] p-3.5 cursor-pointer">
                      <div>
                        <div className="text-xs font-semibold text-white">Bagikan ke Feed Utama</div>
                        <div className="text-[11px] text-slate-400">
                          Tampilkan Reels ini di grid profil utama Instagram kamu.
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={instagramSettings.shareToFeed}
                        onChange={(e) =>
                          setInstagramSettings({ shareToFeed: e.target.checked })
                        }
                        className="w-4 h-4 accent-[#4969EA]"
                      />
                    </label>
                  </div>
                )}

                {activePlatformTab === 'tiktok' && (
                  <div className="space-y-3">
                    <div>
                      <textarea
                        rows={5}
                        value={perPlatformCaptions.tiktok}
                        onChange={(e) =>
                          setPerPlatformCaptions((prev) => ({ ...prev, tiktok: e.target.value }))
                        }
                        placeholder="Caption TikTok + hashtag FYP..."
                        className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] focus:ring-2 focus:ring-[#4969EA]/25 outline-none p-4 text-sm text-slate-100 placeholder:text-slate-500"
                      />
                      <div className="text-right text-xs text-slate-400 mt-1">
                        {perPlatformCaptions.tiktok.length}/{PLATFORM_SPECS.tiktok.maxCaptionLength} karakter
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="block space-y-1.5">
                        <span className="text-xs font-semibold text-slate-300">Privasi / Mode Post</span>
                        <select
                          value={tiktokSettings.privacy}
                          onChange={(e) =>
                            setTiktokSettings((prev) => ({
                              ...prev,
                              privacy: e.target.value as TikTokPrivacy
                            }))
                          }
                          className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] outline-none px-3 py-2.5 text-xs text-slate-100"
                        >
                          <option value="PUBLIC_TO_EVERYONE">Public (Langsung Tayang)</option>
                          <option value="MUTUAL_FOLLOW_FRIENDS">Friends Only</option>
                          <option value="SELF_ONLY">Private (Hanya Saya)</option>
                          <option value="INBOX_DRAFT">Inbox Draft (Aman, edit di app)</option>
                        </select>
                      </label>
                      <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-3 flex flex-col justify-center gap-1.5 text-xs">
                        <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={!tiktokSettings.disableComment}
                            onChange={(e) =>
                              setTiktokSettings((prev) => ({
                                ...prev,
                                disableComment: !e.target.checked
                              }))
                            }
                            className="accent-[#4969EA]"
                          />
                          Izinkan komentar
                        </label>
                        <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={!tiktokSettings.disableDuet}
                            onChange={(e) =>
                              setTiktokSettings((prev) => ({
                                ...prev,
                                disableDuet: !e.target.checked
                              }))
                            }
                            className="accent-[#4969EA]"
                          />
                          Izinkan Duet & Stitch
                        </label>
                      </div>
                    </div>
                  </div>
                )}

                {activePlatformTab === 'youtube' && (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                        Judul YouTube Shorts
                      </label>
                      <input
                        type="text"
                        maxLength={100}
                        value={youtubeSettings.title}
                        onChange={(e) =>
                          setYoutubeSettings((prev) => ({ ...prev, title: e.target.value }))
                        }
                        placeholder="Judul singkat yang bikin penasaran..."
                        className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] outline-none px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500"
                      />
                      <div className="text-right text-[11px] text-slate-500 mt-1">
                        {youtubeSettings.title.length}/100 karakter
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                        Deskripsi
                      </label>
                      <textarea
                        rows={4}
                        value={youtubeSettings.description}
                        onChange={(e) => {
                          const val = e.target.value;
                          setYoutubeSettings((prev) => ({ ...prev, description: val }));
                          setPerPlatformCaptions((prev) => ({ ...prev, youtube: val }));
                        }}
                        placeholder="Deskripsi untuk YouTube Shorts..."
                        className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] outline-none p-3.5 text-sm text-slate-100 placeholder:text-slate-500"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="block space-y-1.5">
                        <span className="text-xs font-semibold text-slate-300">Tags (pisahkan koma)</span>
                        <input
                          type="text"
                          value={tagInput}
                          onChange={(e) => setTagInput(e.target.value)}
                          placeholder="shorts, tutorial, viral"
                          className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] outline-none px-3 py-2.5 text-xs text-slate-100"
                        />
                      </label>
                      <label className="block space-y-1.5">
                        <span className="text-xs font-semibold text-slate-300">Privasi Video</span>
                        <select
                          value={youtubeSettings.privacy}
                          onChange={(e) =>
                            setYoutubeSettings((prev) => ({
                              ...prev,
                              privacy: e.target.value as YouTubePrivacy
                            }))
                          }
                          className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] outline-none px-3 py-2.5 text-xs text-slate-100"
                        >
                          <option value="public">Public</option>
                          <option value="unlisted">Unlisted</option>
                          <option value="private">Private</option>
                        </select>
                      </label>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Tombol Aksi */}
            <div className="flex flex-wrap items-center justify-end gap-3 pt-3 border-t border-white/[0.08]">
              <button
                type="button"
                disabled={!canSaveDraft}
                onClick={() => onSaveDraft(buildPayload())}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-200 bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
              >
                <Save className="w-4 h-4" />
                Simpan Draf
              </button>
              <button
                type="button"
                disabled={!canUpload}
                onClick={() => onUploadNow(buildPayload())}
                className="droply-glow-btn inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-bold text-white disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
              >
                <Rocket className="w-4 h-4" />
                Unggah Sekarang ({selectedPlatforms.length})
              </button>
            </div>
          </div>
        </section>
      </div>

      <AiCaptionStudio
        open={showAiStudio}
        onClose={() => setShowAiStudio(false)}
        serverUrl={serverUrl}
        selectedPlatforms={selectedPlatforms}
        preferredModel={preferredAiModel}
        currentCaption={
          captionMode === 'shared'
            ? masterCaption
            : activePlatformTab === 'youtube'
              ? youtubeSettings.description
              : perPlatformCaptions[activePlatformTab]
        }
        videoFileName={metadata?.fileName}
        durationSec={metadata ? metadata.durationMs / 1000 : undefined}
        onApplyMaster={applyAiMaster}
        onApplyPerPlatform={applyAiPerPlatform}
        onChangePreferredModel={onChangePreferredAiModel}
      />
    </div>
  );
}
