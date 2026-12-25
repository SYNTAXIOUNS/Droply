import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  AtSign,
  CheckCircle2,
  Film,
  FlaskConical,
  Hash,
  MessageSquare,
  Plus,
  RefreshCw,
  Rocket,
  Save,
  Shuffle,
  Sparkles,
  Trash2,
  UploadCloud,
  XCircle
} from 'lucide-react';
import {
  PLATFORM_SPECS,
  PLATFORMS,
  type AiCaptionResponse,
  type Platform,
  type PlatformValidationResult
} from '@droply/contracts';
import {
  PLATFORM_LIMITS,
  type CopyStrategy,
  type CopyTemplatePro,
  type CopyTierLayer,
  type HashtagPool,
  type InstagramMetadata,
  type MentionContact,
  type MissingMentionPolicy,
  type OverrideMode,
  type TikTokMetadata,
  type TikTokPrivacyLevel,
  type Workspace,
  type YouTubeMetadata
} from '@droply/shared';
import { generateId, type DesktopAccountRecord } from '../lib/db';
import { getMediaSlots, matrixTargetKey, planBatchMatrix, type BatchMatrix, type MatrixMedia } from '../lib/batchMatrix';
import type { DryRunScenario } from '../lib/uploadEngine/adapter';
import {
  formatAspectRatio,
  formatBytes,
  formatDuration,
  probeVideoFile,
  validateVideoAllPlatforms
} from '../lib/videoValidator';
import { AiCaptionStudio } from './AiCaptionStudio';
import { PlatformIcon, platformBadgeClasses } from './PlatformIcon';

export interface BatchMediaItem extends MatrixMedia {
  previewUrl: string;
}

export interface ComposerProSubmitPayload {
  matrix: BatchMatrix;
  copyStrategy: CopyStrategy;
  globalCaption: string;
  dryRunScenario: DryRunScenario;
}

interface ComposerProViewProps {
  workspaces: Workspace[];
  accounts: DesktopAccountRecord[];
  mentionContacts: MentionContact[];
  hashtagPools: HashtagPool[];
  copyTemplates: CopyTemplatePro[];
  serverUrl: string;
  preferredAiModel?: string;
  defaultDryRunMode: boolean;
  similarityThreshold: number;
  missingMentionPolicy: MissingMentionPolicy;
  autoTruncate: boolean;
  defaultFirstCommentDelaySec: number;
  initialTemplate?: CopyTemplatePro | null;
  onClearInitialTemplate?: () => void;
  onSaveDraft: (payload: ComposerProSubmitPayload) => void;
  onSubmitBatch: (payload: ComposerProSubmitPayload) => void;
  onGoToAccounts: () => void;
  onGoToVault: () => void;
  onChangePreferredAiModel?: (model: string) => void;
}

const DYNAMIC_VARIABLES = [
  { key: 'judul', label: 'Judul video' },
  { key: 'brand', label: 'Nama brand/klien' },
  { key: 'tanggal', label: 'Tanggal hari ini' },
  { key: 'hari', label: 'Nama hari' },
  { key: 'cta', label: 'Call to Action' },
  { key: 'link_bio', label: 'Link di bio' },
  { key: 'akun_pengirim', label: 'Handle akun pengirim' },
  { key: 'urutan_batch', label: 'Nomor urut batch' }
] as const;

const SPINTAX_SNIPPETS = [
  '{Halo|Hai|Yo} {guys|teman-teman|semuanya}!',
  '{Cek|Intip|Simak} tips {cepat|praktis|simpel} ini',
  '{Simpan dulu|Catat ini} biar gak lupa ✨'
] as const;

export function ComposerProView({
  workspaces,
  accounts,
  mentionContacts,
  hashtagPools,
  copyTemplates,
  serverUrl,
  preferredAiModel,
  defaultDryRunMode,
  similarityThreshold,
  missingMentionPolicy,
  autoTruncate,
  defaultFirstCommentDelaySec,
  initialTemplate,
  onClearInitialTemplate,
  onSaveDraft,
  onSubmitBatch,
  onGoToAccounts,
  onGoToVault,
  onChangePreferredAiModel
}: ComposerProViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const captionRef = useRef<HTMLTextAreaElement | null>(null);

  // Batch media state
  const [isDragging, setIsDragging] = useState(false);
  const [isProbing, setIsProbing] = useState(false);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [mediaItems, setMediaItems] = useState<BatchMediaItem[]>([]);
  const [activeMediaId, setActiveMediaId] = useState<string | null>(null);

  // Workspace & multi-account target selection
  const [wsFilter, setWsFilter] = useState<string>('all');
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>(() =>
    accounts.filter((a) => a.status === 'connected').slice(0, 3).map((a) => a.id)
  );

  // 3-Tier Copy Cascade
  const [copyStrategy, setCopyStrategy] = useState<CopyStrategy>('template_spin');
  const [globalTitle, setGlobalTitle] = useState(
    initialTemplate ? 'Campaign Kolaborasi {{brand}}' : ''
  );
  const [globalCaption, setGlobalCaption] = useState(
    initialTemplate?.bodyTemplate ??
      '{Halo|Hai|Yo} {guys|teman-teman}! {Cek|Intip} {{judul}} bareng {{@klien_kopi}}! Jangan lupa {{cta}} ✨'
  );
  const [globalFirstComment, setGlobalFirstComment] = useState(
    initialTemplate?.defaultFirstComment ??
      '{Mau|Tertarik sama} info lengkapnya? Cek bio {{akun_pengirim}} ya!'
  );
  const [platformLayers, setPlatformLayers] = useState<Record<Platform, CopyTierLayer>>({
    instagram: { mode: 'inherit' },
    tiktok: { mode: 'inherit' },
    youtube: { mode: 'inherit' }
  });
  const [accountLayers, setAccountLayers] = useState<Record<string, CopyTierLayer>>({});
  const [targetLayers, setTargetLayers] = useState<Record<string, CopyTierLayer>>({});
  const [spintaxSeeds, setSpintaxSeeds] = useState<Record<string, string>>({});

  // Variables & Hashtag Pools
  const [varJudul, setVarJudul] = useState('');
  const [varBrand, setVarBrand] = useState('Kopi Nusantara');
  const [varCta, setVarCta] = useState('klik link di bio');
  const [varLinkBio, setVarLinkBio] = useState('https://droply.id/bio');
  const [selectedPoolIds, setSelectedPoolIds] = useState<string[]>(() =>
    hashtagPools[0] ? [hashtagPools[0].id] : []
  );
  const [hashtagPickCount, setHashtagPickCount] = useState(4);

  // Native platform metadata
  const [igMeta, setIgMeta] = useState<InstagramMetadata>({
    platform: 'instagram',
    shareToFeed: true,
    thumbOffsetMs: 0,
    locationId: '',
    collaborators: [],
    userTags: [],
    altText: '',
    firstCommentDelaySec: defaultFirstCommentDelaySec
  });
  const [collabInput, setCollabInput] = useState('');

  const [ttMeta, setTtMeta] = useState<TikTokMetadata>({
    platform: 'tiktok',
    privacyLevel: 'INBOX_DRAFT',
    disableComment: false,
    disableDuet: false,
    disableStitch: false,
    videoCoverTimestampMs: 0,
    brandContentToggle: false,
    brandOrganicToggle: false,
    isAigc: false,
    publishMode: 'INBOX_DRAFT'
  });

  const [ytMeta, setYtMeta] = useState<YouTubeMetadata>({
    platform: 'youtube',
    title: '',
    tags: ['shorts', 'creator'],
    categoryId: '22',
    privacyStatus: 'public',
    publishAt: '',
    selfDeclaredMadeForKids: false,
    defaultLanguage: 'id',
    uploadCustomThumbnail: false,
    firstCommentDelaySec: defaultFirstCommentDelaySec
  });
  const [ytTagInput, setYtTagInput] = useState('shorts, creator');

  // UI popups & tabs
  const [activeOverrideTab, setActiveOverrideTab] = useState<Platform>('instagram');
  const [activeAccountOverrideId, setActiveAccountOverrideId] = useState<string>('');
  const [autocompleteMode, setAutocompleteMode] = useState<'mention' | 'var' | null>(null);
  const [autocompleteQuery, setAutocompleteQuery] = useState('');
  const [showTemplates, setShowTemplates] = useState(false);
  const [showAiStudio, setShowAiStudio] = useState(false);
  const [previewTargetId, setPreviewTargetId] = useState<string>('');
  const [dryRunScenario, setDryRunScenario] = useState<DryRunScenario>('normal');
  const previewUrls = useRef(new Set<string>());
  const probeController = useRef<AbortController | null>(null);

  useEffect(() => () => {
    probeController.current?.abort();
    for (const url of previewUrls.current) URL.revokeObjectURL(url);
    previewUrls.current.clear();
  }, []);

  useEffect(() => {
    if (initialTemplate) onClearInitialTemplate?.();
  }, [initialTemplate, onClearInitialTemplate]);

  const activeMedia = useMemo(
    () => mediaItems.find((m) => m.id === activeMediaId) ?? mediaItems[0] ?? null,
    [mediaItems, activeMediaId]
  );

  const validations = useMemo<Record<Platform, PlatformValidationResult> | null>(() => {
    if (!activeMedia) return null;
    return validateVideoAllPlatforms(activeMedia.metadata);
  }, [activeMedia]);

  const filteredAccounts = useMemo(
    () =>
      accounts.filter(
        (a) => a.status === 'connected' && (wsFilter === 'all' || a.workspaceId === wsFilter)
      ),
    [accounts, wsFilter]
  );

  const selectedAccounts = useMemo(
    () => accounts.filter((a) => selectedAccountIds.includes(a.id) && a.status === 'connected'),
    [accounts, selectedAccountIds]
  );

  const shuffleTargetSeed = (targetId: string) => {
    const seed = generateId('seed');
    setSpintaxSeeds((prev) => ({ ...prev, [targetId]: seed }));
  };

  const matrix = useMemo(() => {
    try {
      return planBatchMatrix({
        mediaItems, accounts: selectedAccounts, strategy: copyStrategy,
        globalLayer: { title: globalTitle || '{{judul}}', caption: globalCaption, firstComment: globalFirstComment },
        baseVariables: { judul: varJudul, brand: varBrand, cta: varCta, link_bio: varLinkBio },
        mentionContacts, hashtagPools, missingMentionPolicy, similarityThreshold, autoTruncate,
        platformLayers, accountLayers, targetLayers, seeds: spintaxSeeds,
        hashtagPoolIds: selectedPoolIds, hashtagPickCount: selectedPoolIds.length ? hashtagPickCount : 0,
        metadata: {
          instagram: { ...igMeta, collaborators: collabInput.split(/[\s,]+/).map((v) => v.replace(/^@+/, '')).filter(Boolean) },
          tiktok: ttMeta,
          youtube: { ...ytMeta, tags: ytTagInput.split(',').map((v) => v.trim()).filter(Boolean) }
        }
      });
    } catch {
      return null;
    }
  }, [mediaItems, selectedAccounts, copyStrategy, globalTitle, globalCaption, globalFirstComment,
    varJudul, varBrand, varCta, varLinkBio, mentionContacts, hashtagPools, missingMentionPolicy,
    similarityThreshold, autoTruncate, platformLayers, accountLayers, targetLayers, spintaxSeeds,
    selectedPoolIds, hashtagPickCount, igMeta, collabInput, ttMeta, ytMeta, ytTagInput]);

  const shuffleAllSeeds = () => {
    setSpintaxSeeds(Object.fromEntries((matrix?.targets ?? []).map((target) => [target.targetId, generateId('seed')])));
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList?.length || probeController.current) return;
    const controller = new AbortController();
    probeController.current = controller;
    setProbeError(null);
    setIsProbing(true);
    const added: BatchMediaItem[] = [];
    const failed: string[] = [];
    try {
      for (const picked of Array.from(fileList)) {
        try {
          const res = await probeVideoFile(picked, controller.signal);
          if (controller.signal.aborted) {
            URL.revokeObjectURL(res.previewUrl);
            return;
          }
          previewUrls.current.add(res.previewUrl);
          added.push({ id: generateId('media'), previewUrl: res.previewUrl, metadata: res.metadata, coverOffsetMs: 0 });
        } catch {
          if (controller.signal.aborted) return;
          failed.push(picked.name);
        }
      }
      setMediaItems((prev) => [...prev, ...added]);
      setActiveMediaId((current) => current ?? added[0]?.id ?? null);
      if (failed.length) setProbeError(`Video tidak bisa dibaca atau format tidak didukung: ${failed.join(', ')}.`);
    } finally {
      probeController.current = null;
      if (!controller.signal.aborted) {
        setIsProbing(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    }
  };

  const removeMediaItem = (id: string) => {
    const item = mediaItems.find((media) => media.id === id);
    if (item) {
      URL.revokeObjectURL(item.previewUrl);
      previewUrls.current.delete(item.previewUrl);
    }
    setMediaItems((prev) => prev.filter((media) => media.id !== id));
    if (activeMediaId === id) setActiveMediaId(null);
  };

  const toggleAccount = (accountId: string) => {
    setSelectedAccountIds((prev) =>
      prev.includes(accountId) ? prev.filter((id) => id !== accountId) : [...prev, accountId]
    );
  };

  const togglePool = (poolId: string) => {
    setSelectedPoolIds((prev) =>
      prev.includes(poolId) ? prev.filter((id) => id !== poolId) : [...prev, poolId]
    );
  };

  // Deteksi trigger autocomplete `{{@` (Smart Mention) atau `{{` (Variabel) saat mengetik
  const handleCaptionChange = (value: string, cursorPos: number) => {
    setGlobalCaption(value);
    const before = value.slice(0, cursorPos);
    const mentionMatch = before.match(/\{\{@([a-zA-Z0-9_.-]*)$/);
    if (mentionMatch) {
      setAutocompleteMode('mention');
      setAutocompleteQuery((mentionMatch[1] ?? '').toLowerCase());
      return;
    }
    const varMatch = before.match(/\{\{([a-zA-Z0-9_]*)$/);
    if (varMatch) {
      setAutocompleteMode('var');
      setAutocompleteQuery((varMatch[1] ?? '').toLowerCase());
      return;
    }
    setAutocompleteMode(null);
    setAutocompleteQuery('');
  };

  const insertToken = (token: string, replaceTrigger = false) => {
    const el = captionRef.current;
    if (!el) {
      setGlobalCaption((prev) => `${prev}${prev.endsWith(' ') || !prev ? '' : ' '}${token}`);
      setAutocompleteMode(null);
      return;
    }
    const pos = el.selectionStart ?? globalCaption.length;
    const before = globalCaption.slice(0, pos);
    const after = globalCaption.slice(el.selectionEnd ?? pos);
    const trimmedBefore = replaceTrigger
      ? before.replace(/\{\{@?[a-zA-Z0-9_.-]*$/, '')
      : before;
    const next = `${trimmedBefore}${token}${after}`;
    setGlobalCaption(next);
    setAutocompleteMode(null);
    setAutocompleteQuery('');
    requestAnimationFrame(() => {
      el.focus();
      const nextPos = trimmedBefore.length + token.length;
      el.setSelectionRange(nextPos, nextPos);
    });
  };

  const applyCopyTemplate = (tpl: CopyTemplatePro) => {
    setGlobalCaption(tpl.bodyTemplate);
    if (tpl.defaultFirstComment) setGlobalFirstComment(tpl.defaultFirstComment);
    setShowTemplates(false);
  };

  const applyAiPerPlatform = (ai: AiCaptionResponse) => {
    const master = [ai.masterCaption, ai.hashtags.join(' ')].filter(Boolean).join('\n\n');
    setGlobalCaption(master);
    setCopyStrategy('per_platform');
    setPlatformLayers({
      instagram: {
        mode: 'ai_variant',
        caption: ai.perPlatform.instagram
          ? [ai.perPlatform.instagram.caption, ai.perPlatform.instagram.hashtags.join(' ')].filter(Boolean).join('\n\n')
          : master
      },
      tiktok: {
        mode: 'ai_variant',
        caption: ai.perPlatform.tiktok
          ? [ai.perPlatform.tiktok.caption, ai.perPlatform.tiktok.hashtags.join(' ')].filter(Boolean).join('\n\n')
          : master
      },
      youtube: {
        mode: 'ai_variant',
        title: ai.perPlatform.youtube?.title ?? globalTitle,
        caption: ai.perPlatform.youtube
          ? [ai.perPlatform.youtube.caption, ai.perPlatform.youtube.hashtags.join(' ')].filter(Boolean).join('\n\n')
          : master
      }
    });
  };

  const submit = (action: (payload: ComposerProSubmitPayload) => void) => {
    if (matrix) action({ matrix, copyStrategy, globalCaption, dryRunScenario });
  };

  const matchingMentions = mentionContacts.filter(
    (c) =>
      c.alias.toLowerCase().includes(autocompleteQuery) ||
      c.displayName.toLowerCase().includes(autocompleteQuery)
  );
  const matchingVars = DYNAMIC_VARIABLES.filter(
    (v) =>
      v.key.includes(autocompleteQuery) || v.label.toLowerCase().includes(autocompleteQuery)
  );

  const hasBlockers = !matrix || matrix.hasBlockers;
  const canLaunch = selectedAccounts.length > 0 && !hasBlockers && !isProbing;
  const maxSim = matrix?.maxSimilarity ?? 0;
  const activeSlot = getMediaSlots(activeMedia ? [activeMedia] : [], varJudul)[0];
  const selectedPlatformsSet = new Set(selectedAccounts.map((a) => a.platform));
  const previewTargets = matrix?.targets.filter((target) => target.mediaId === activeSlot.id) ?? [];
  const activePreview = previewTargets.find((t) => t.accountId === previewTargetId) ?? previewTargets[0] ?? null;
  const overrideAccountId = selectedAccounts.find((a) => a.id === activeAccountOverrideId)?.id ?? selectedAccounts[0]?.id;
  const overrideKey = overrideAccountId ? matrixTargetKey(activeSlot.id, overrideAccountId) : null;
  const blockedMedia = matrix?.slots.filter((slot) => matrix.targets.some((target) => target.mediaId === slot.id && !target.canPublish)) ?? [];

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-white tracking-tight flex items-center gap-2.5">
            Composer Pro
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#4969EA]/25 text-blue-200 border border-[#4969EA]/40">
              Posting massal
            </span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            {mediaItems.length} video · {selectedAccounts.length} akun · {matrix?.targets.length ?? 0} target
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={shuffleAllSeeds}
             disabled={copyStrategy === 'shared'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-white/[0.05] hover:bg-white/[0.1] text-slate-200 border border-white/10 transition cursor-pointer"
          >
            <Shuffle className="w-3.5 h-3.5 text-blue-300" />
            Acak variasi
          </button>
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full border ${
              defaultDryRunMode
                ? 'bg-amber-500/15 text-amber-200 border-amber-500/30'
                : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
            }`}
          >
            <FlaskConical className="w-3.5 h-3.5" />
            {defaultDryRunMode ? 'Dry-Run Aktif' : 'Publikasi Live Belum Tersedia'}
          </span>
        </div>
      </header>

      {/* 3-PANE WORKSPACE */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* ================= PANE KIRI: Batch Media Tray & Cover ================= */}
        <section className="xl:col-span-3 min-w-0 space-y-4">
          <div className="droply-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                <Film className="w-3.5 h-3.5 text-blue-400" />
                Video ({mediaItems.length})
              </h2>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-300 hover:text-blue-200 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
              className="hidden"
              onChange={(e) => void handleFilesSelected(e.target.files)}
            />

            {!activeMedia ? (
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
                  void handleFilesSelected(e.dataTransfer.files);
                }}
                className={`rounded-2xl border-2 border-dashed p-6 text-center transition cursor-pointer flex flex-col items-center justify-center min-h-[240px] ${
                  isDragging
                    ? 'border-[#4969EA] bg-[#4969EA]/15'
                    : 'border-white/15 bg-white/[0.02] hover:border-[#4969EA]/60'
                }`}
              >
                <UploadCloud className="w-8 h-8 text-blue-300 mb-3" />
                <p className="text-xs font-bold text-white">
                  {isProbing ? 'Membaca metadata...' : 'Drop 1 atau banyak video'}
                </p>
                <p className="text-[11px] text-slate-400 mt-1">
                  MP4 / MOV · disarankan 9:16
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {/* Batch Thumbnail Strip */}
                {mediaItems.length > 0 && (
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {mediaItems.map((item) => (
                      <div
                        key={item.id}
                        className={`relative shrink-0 w-14 h-20 rounded-lg overflow-hidden border cursor-pointer ${
                          item.id === activeMedia.id
                            ? 'border-[#4969EA] ring-2 ring-[#4969EA]/40'
                            : 'border-white/10 opacity-70 hover:opacity-100'
                        }`}
                        onClick={() => setActiveMediaId(item.id)}
                      >
                        {item.metadata.thumbnailDataUrl ? (
                          <img
                            src={item.metadata.thumbnailDataUrl}
                            alt={item.metadata.fileName}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full bg-black flex items-center justify-center">
                            <Film className="w-4 h-4 text-slate-500" />
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeMediaItem(item.id);
                          }}
                          className="absolute top-0.5 right-0.5 p-0.5 rounded bg-black/70 text-white hover:text-rose-300"
                          title="Hapus video"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="relative mx-auto w-full max-w-[190px] aspect-[9/16] rounded-xl overflow-hidden bg-black border border-white/10">
                  <video src={activeMedia.previewUrl} controls className="w-full h-full object-contain" />
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                  <div className="rounded-lg bg-white/[0.03] border border-white/[0.06] p-2">
                    <div className="text-slate-500">Resolusi</div>
                    <div className="text-slate-100 font-semibold">
                      {activeMedia.metadata.width}×{activeMedia.metadata.height} (
                      {formatAspectRatio(activeMedia.metadata.width, activeMedia.metadata.height)})
                    </div>
                  </div>
                  <div className="rounded-lg bg-white/[0.03] border border-white/[0.06] p-2">
                    <div className="text-slate-500">Ukuran / Durasi</div>
                    <div className="text-slate-100 font-semibold">
                      {formatBytes(activeMedia.metadata.fileSizeBytes)} •{' '}
                      {formatDuration(activeMedia.metadata.durationMs)}
                    </div>
                  </div>
                </div>

                {/* Pilih Frame Cover (Timestamp ms) */}
                <label className="block space-y-1">
                  <div className="flex justify-between text-[10px] text-slate-400">
                    <span>Cover Frame Timestamp</span>
                    <span className="font-mono text-blue-300">
                      {(activeMedia.coverOffsetMs / 1000).toFixed(1)}s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, activeMedia.metadata.durationMs - 1)}
                    step={250}
                    value={activeMedia.coverOffsetMs}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setMediaItems((prev) =>
                        prev.map((m) => (m.id === activeMedia.id ? { ...m, coverOffsetMs: val } : m))
                      );
                    }}
                    className="w-full accent-[#4969EA]"
                  />
                </label>
              </div>
            )}

            {probeError && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-2.5 text-[11px] text-rose-200 flex items-start gap-2">
                <XCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-400" />
                <span>{probeError}</span>
              </div>
            )}
          </div>

          {/* Checklist Kompatibilitas Ringkas */}
          {validations && (
            <div className="droply-card p-4 space-y-2">
              <h3 className="text-xs font-bold text-white">Kompatibilitas Platform</h3>
              {PLATFORMS.map((p) => {
                const res = validations[p];
                const warns = res.checks.filter((c) => c.status === 'warn').length;
                return (
                  <div
                    key={p}
                    className="flex items-center justify-between text-[11px] rounded-lg bg-white/[0.03] border border-white/[0.06] px-2.5 py-2"
                  >
                    <span className="flex items-center gap-1.5 font-semibold text-slate-200">
                      <PlatformIcon platform={p} className="w-3.5 h-3.5" />
                      {PLATFORM_SPECS[p].shortLabel}
                    </span>
                    {res.compatible ? (
                      <span className={`flex items-center gap-1 font-semibold ${warns > 0 ? 'text-amber-300' : 'text-emerald-300'}`}>
                        {warns > 0 ? <AlertTriangle className="w-3 h-3" /> : <CheckCircle2 className="w-3 h-3" />}
                        {warns > 0 ? 'Catatan' : 'Siap'}
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 font-semibold text-rose-300">
                        <XCircle className="w-3 h-3" />
                        Cek Video
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* ================= PANE TENGAH: Multi-Akun, 3-Tier Copy & Metadata ================= */}
        <section className="xl:col-span-5 min-w-0 space-y-4">
          {/* Multi-Select Accounts + Workspace Filter */}
          <div className="droply-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                1. Target Akun ({selectedAccounts.length})
              </h2>
              <div className="flex items-center gap-2">
                <select
                  value={wsFilter}
                  onChange={(e) => setWsFilter(e.target.value)}
                  className="rounded-lg bg-[#111419] border border-white/10 px-2 py-1 text-[11px] text-slate-200 outline-none"
                >
                  <option value="all">Semua Workspace</option>
                  {workspaces.map((ws) => (
                    <option key={ws.id} value={ws.id}>
                      {ws.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={onGoToAccounts}
                  className="text-[11px] text-blue-300 hover:text-blue-200 cursor-pointer"
                >
                  Kelola
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {filteredAccounts.map((acc) => {
                const active = selectedAccountIds.includes(acc.id);
                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => toggleAccount(acc.id)}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-left transition cursor-pointer ${
                      active
                        ? 'bg-[#4969EA]/20 border-[#4969EA] text-white'
                        : 'bg-white/[0.02] border-white/[0.08] text-slate-400 hover:text-white'
                    }`}
                  >
                    <span className={`p-1 rounded-md border ${platformBadgeClasses(acc.platform)}`}>
                      <PlatformIcon platform={acc.platform} className="w-3 h-3" />
                    </span>
                    <span className="text-[11px] font-semibold font-mono">{acc.handle}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3-Tier Copy Engine Editor */}
          <div className="droply-card p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                2. Caption & komentar
              </h2>
              <div className="flex gap-1 p-0.5 rounded-lg bg-[#111419] border border-white/[0.08]">
                {(
                  [
                    { id: 'shared', label: 'Sama' },
                    { id: 'template_spin', label: 'Spin' },
                    { id: 'per_platform', label: 'Per Platform' },
                    { id: 'per_account', label: 'Per Akun' }
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setCopyStrategy(s.id)}
                    className={`px-2.5 py-1 rounded-md text-[10px] font-semibold transition cursor-pointer ${
                      copyStrategy === s.id
                        ? 'bg-[#4969EA] text-white'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Dynamic Variables Bar */}
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={varJudul}
                onChange={(e) => setVarJudul(e.target.value)}
                placeholder="{{judul}}"
                className="rounded-lg bg-[#111419] border border-white/10 px-2.5 py-1.5 text-[11px] text-slate-100 outline-none focus:border-[#4969EA]"
              />
              <input
                type="text"
                value={varBrand}
                onChange={(e) => setVarBrand(e.target.value)}
                placeholder="{{brand}}"
                className="rounded-lg bg-[#111419] border border-white/10 px-2.5 py-1.5 text-[11px] text-slate-100 outline-none focus:border-[#4969EA]"
              />
              <input
                type="text"
                value={varCta}
                onChange={(e) => setVarCta(e.target.value)}
                placeholder="{{cta}}"
                className="rounded-lg bg-[#111419] border border-white/10 px-2.5 py-1.5 text-[11px] text-slate-100 outline-none focus:border-[#4969EA]"
              />
              <input
                type="text"
                value={varLinkBio}
                onChange={(e) => setVarLinkBio(e.target.value)}
                placeholder="{{link_bio}}"
                className="rounded-lg bg-[#111419] border border-white/10 px-2.5 py-1.5 text-[11px] text-slate-100 outline-none focus:border-[#4969EA]"
              />
            </div>

            {/* Quick Insert Toolbar */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setAutocompleteMode('mention');
                  setAutocompleteQuery('');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-blue-500/15 hover:bg-blue-500/25 text-blue-200 border border-blue-500/30 cursor-pointer"
              >
                <AtSign className="w-3 h-3" />
                Smart Mention
              </button>
              <button
                type="button"
                onClick={() => {
                  setAutocompleteMode('var');
                  setAutocompleteQuery('');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white/[0.05] hover:bg-white/[0.1] text-slate-200 border border-white/10 cursor-pointer"
              >
                {'{{var}}'}
              </button>
              <button
                type="button"
                onClick={() =>
                  insertToken(
                    SPINTAX_SNIPPETS[Math.floor(Math.random() * SPINTAX_SNIPPETS.length)] ??
                      SPINTAX_SNIPPETS[0]
                  )
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border border-emerald-500/30 cursor-pointer"
              >
                <Shuffle className="w-3 h-3" />
                + Spintax
              </button>
              <button
                type="button"
                onClick={() => setShowAiStudio(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#4969EA]/25 hover:bg-[#4969EA]/40 text-blue-100 border border-[#4969EA]/50 cursor-pointer"
              >
                <Sparkles className="w-3 h-3" />
                Asisten caption
              </button>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowTemplates((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white/[0.05] hover:bg-white/[0.1] text-slate-200 border border-white/10 cursor-pointer"
                >
                  Template
                </button>
                {showTemplates && (
                  <div className="absolute left-0 mt-1.5 w-64 rounded-xl bg-[#232A35] border border-white/15 shadow-2xl p-1.5 z-30 space-y-1">
                    {copyTemplates.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => applyCopyTemplate(tpl)}
                        className="w-full text-left p-2 rounded-lg hover:bg-white/[0.06] cursor-pointer"
                      >
                        <div className="text-[11px] font-bold text-white">{tpl.name}</div>
                        <div className="text-[10px] text-slate-400 truncate">{tpl.bodyTemplate}</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Global Caption Textarea + Autocomplete Popup */}
            <div className="relative space-y-2">
              <label className="block text-[11px] font-semibold text-slate-400">
                Level 1 — Global Master Copy (ketik <code className="text-blue-300">{'{{@'}</code> untuk @mention, <code className="text-blue-300">{'{{'}</code> untuk variabel)
              </label>
              <textarea
                ref={captionRef}
                rows={4}
                value={globalCaption}
                onChange={(e) => handleCaptionChange(e.target.value, e.target.selectionStart)}
                placeholder="{Halo|Hai} {{@klien_kopi}}! Cek {{judul}}..."
                className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] focus:ring-2 focus:ring-[#4969EA]/25 outline-none p-3 text-xs text-slate-100 leading-relaxed resize-y"
              />

              {autocompleteMode && (
                <div className="absolute left-0 right-0 top-full mt-1 rounded-xl bg-[#232A35] border border-[#4969EA]/50 shadow-2xl p-2 z-30 max-h-56 overflow-y-auto space-y-1">
                  <div className="flex items-center justify-between px-2 py-1 text-[10px] font-bold text-blue-300 uppercase">
                    <span>
                      {autocompleteMode === 'mention'
                        ? 'Pustaka mention'
                        : 'Variabel Dinamis'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setAutocompleteMode(null)}
                      className="text-slate-400 hover:text-white cursor-pointer"
                    >
                      Tutup
                    </button>
                  </div>
                  {autocompleteMode === 'mention' ? (
                    matchingMentions.length === 0 ? (
                      <button
                        type="button"
                        onClick={onGoToVault}
                        className="w-full text-left px-2.5 py-2 text-[11px] text-amber-200 hover:bg-white/[0.05] rounded-lg cursor-pointer"
                      >
                        Alias belum ditemukan — Tambah di Mention Vault →
                      </button>
                    ) : (
                      matchingMentions.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => insertToken(`{{@${c.alias}}}`, true)}
                          className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-[#4969EA]/20 transition cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-mono font-bold text-blue-200">
                              {'{{@'}{c.alias}{'}}'}
                            </span>
                            <span className="text-[10px] text-slate-400">{c.displayName}</span>
                          </div>
                          <div className="flex flex-wrap gap-1.5 mt-1 text-[10px] text-slate-400">
                            {(['instagram', 'tiktok', 'youtube'] as const).map((p) => {
                              const h = c.handles.find((x) => x.platform === p);
                              return (
                                <span
                                  key={p}
                                  className={h ? 'text-emerald-300/90' : 'text-amber-300/80'}
                                >
                                  {PLATFORM_SPECS[p].shortLabel}: {h ? `@${h.handleWithoutAt}` : 'kosong'}
                                </span>
                              );
                            })}
                          </div>
                        </button>
                      ))
                    )
                  ) : (
                    matchingVars.map((v) => (
                      <button
                        key={v.key}
                        type="button"
                        onClick={() => insertToken(`{{${v.key}}}`, true)}
                        className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[#4969EA]/20 text-xs cursor-pointer"
                      >
                        <span className="font-mono text-blue-200">{`{{${v.key}}}`}</span>
                        <span className="text-[11px] text-slate-400">{v.label}</span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* First Comment Global */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
                <MessageSquare className="w-3 h-3 text-blue-400" />
                First Comment (Post-Publish Hook IG/YT • Manual Reminder TikTok)
              </label>
              <input
                type="text"
                value={globalFirstComment}
                onChange={(e) => setGlobalFirstComment(e.target.value)}
                placeholder="Komentar pertama otomatis setelah video terbit..."
                className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] outline-none px-3 py-2 text-xs text-slate-100"
              />
            </div>

            {/* Hashtag Rotation Pools */}
            <div className="space-y-2 pt-2 border-t border-white/[0.06]">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-300 flex items-center gap-1.5">
                  <Hash className="w-3.5 h-3.5 text-blue-400" />
                  Hashtag Rotation Pools
                </span>
                <span className="text-slate-400">
                  Ambil acak{' '}
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={hashtagPickCount}
                    onChange={(e) => setHashtagPickCount(Math.max(0, Math.min(20, Math.trunc(Number(e.target.value) || 0))))}
                    className="w-11 mx-1 rounded bg-[#111419] border border-white/15 px-1.5 py-0.5 text-center text-white"
                  />{' '}
                  tag unik
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {hashtagPools.map((pool) => {
                  const active = selectedPoolIds.includes(pool.id);
                  return (
                    <button
                      key={pool.id}
                      type="button"
                      onClick={() => togglePool(pool.id)}
                      className={`px-2.5 py-1 rounded-full text-[10px] font-semibold border transition cursor-pointer ${
                        active
                          ? 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40'
                          : 'bg-white/[0.03] text-slate-400 border-white/10 hover:text-white'
                      }`}
                    >
                      {pool.name} ({pool.tags.length})
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Level 2 Override: Per Platform */}
            {(copyStrategy === 'per_platform' || copyStrategy === 'per_account') && (
              <div className="space-y-2.5 pt-2 border-t border-white/[0.06]">
                <div className="text-[11px] font-bold text-blue-300">
                  Level 2 — Override per Platform
                </div>
                <div className="flex gap-1.5">
                  {PLATFORMS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setActiveOverrideTab(p)}
                      className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                        activeOverrideTab === p
                          ? 'bg-[#4969EA] text-white border-[#4969EA]'
                          : 'bg-[#111419] text-slate-400 border-white/10'
                      }`}
                    >
                      <PlatformIcon platform={p} className="w-3 h-3" />
                      {PLATFORM_SPECS[p].shortLabel}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="text-slate-400">Mode:</span>
                  <select
                    value={platformLayers[activeOverrideTab].mode}
                    onChange={(e) =>
                      setPlatformLayers((prev) => ({
                        ...prev,
                        [activeOverrideTab]: {
                          ...prev[activeOverrideTab],
                          mode: e.target.value as OverrideMode,
                          caption: prev[activeOverrideTab].caption ?? globalCaption
                        }
                      }))
                    }
                    className="rounded-lg bg-[#111419] border border-white/10 px-2 py-1 text-slate-100"
                  >
                    <option value="inherit">inherit (ikuti Global)</option>
                    <option value="custom">custom (tulis ulang)</option>
                    <option value="template_spin">template_spin</option>
                    <option value="ai_variant">ai_variant</option>
                  </select>
                </div>
                {platformLayers[activeOverrideTab].mode !== 'inherit' && (
                  <textarea
                    rows={3}
                    value={platformLayers[activeOverrideTab].caption ?? ''}
                    onChange={(e) =>
                      setPlatformLayers((prev) => ({
                        ...prev,
                        [activeOverrideTab]: { ...prev[activeOverrideTab], caption: e.target.value }
                      }))
                    }
                    className="w-full rounded-xl bg-[#111419] border border-white/10 p-2.5 text-xs text-slate-100 outline-none focus:border-[#4969EA]"
                    placeholder={`Caption khusus ${activeOverrideTab}...`}
                  />
                )}
              </div>
            )}

            {/* Level 3 Override: Per Akun */}
            {copyStrategy === 'per_account' && selectedAccounts.length > 0 && (
              <div className="space-y-2.5 pt-2 border-t border-white/[0.06]">
                <div className="text-[11px] font-bold text-emerald-300">
                  Level 3 — Override unik per Akun
                </div>
                <select
                  value={overrideAccountId ?? ''}
                  onChange={(e) => setActiveAccountOverrideId(e.target.value)}
                  className="w-full rounded-lg bg-[#111419] border border-white/10 px-2.5 py-1.5 text-xs text-slate-100"
                >
                  {selectedAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.platform.toUpperCase()} — {acc.handle} ({acc.displayName})
                    </option>
                  ))}
                </select>
                {(() => {
                  const targetAccId = overrideAccountId ?? '';
                  const layer = accountLayers[targetAccId] ?? { mode: 'inherit' as OverrideMode };
                  return (
                    <div className="space-y-2">
                      <select
                        value={layer.mode}
                        onChange={(e) =>
                          setAccountLayers((prev) => ({
                            ...prev,
                            [targetAccId]: {
                              ...layer,
                              mode: e.target.value as OverrideMode,
                              caption: layer.caption ?? globalCaption
                            }
                          }))
                        }
                        className="rounded-lg bg-[#111419] border border-white/10 px-2 py-1 text-[11px] text-slate-100"
                      >
                        <option value="inherit">inherit (ikuti Platform/Global)</option>
                        <option value="custom">custom (unik akun ini)</option>
                        <option value="template_spin">template_spin</option>
                      </select>
                      {layer.mode !== 'inherit' && (
                        <textarea
                          rows={3}
                          value={layer.caption ?? ''}
                          onChange={(e) =>
                            setAccountLayers((prev) => ({
                              ...prev,
                              [targetAccId]: { ...layer, caption: e.target.value }
                            }))
                          }
                          placeholder="Tulis kata-kata unik khusus akun ini..."
                          className="w-full rounded-xl bg-[#111419] border border-white/10 p-2.5 text-xs text-slate-100 outline-none focus:border-emerald-500"
                        />
                      )}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>

          {/* Native Platform Settings Ringkas */}
          <div className="droply-card p-4 space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              3. Pengaturan Natif Platform
            </h2>
            {selectedPlatformsSet.has('instagram') && (
              <div className="rounded-xl bg-[#111419]/70 border border-pink-500/20 p-3 space-y-2 text-[11px]">
                <div className="font-bold text-pink-300 flex items-center gap-1.5">
                  <PlatformIcon platform="instagram" className="w-3.5 h-3.5" />
                  Instagram Reels
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={collabInput}
                    onChange={(e) => setCollabInput(e.target.value)}
                    placeholder="Collaborators (@user1, @user2)"
                    className="rounded-lg bg-[#1C2129] border border-white/10 px-2.5 py-1.5 text-[11px] text-slate-100"
                  />
                  <input
                    type="text"
                    value={igMeta.locationId ?? ''}
                    onChange={(e) => setIgMeta((p) => ({ ...p, locationId: e.target.value }))}
                    placeholder="Location ID (opsional)"
                    className="rounded-lg bg-[#1C2129] border border-white/10 px-2.5 py-1.5 text-[11px] text-slate-100"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-slate-300">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={igMeta.shareToFeed}
                      onChange={(e) => setIgMeta((p) => ({ ...p, shareToFeed: e.target.checked }))}
                      className="accent-[#4969EA]"
                    />
                    Share to Feed
                  </label>
                  <span className="text-[10px] text-amber-200/80">
                    Audio tren: gunakan audio tertanam di video
                  </span>
                </div>
              </div>
            )}

            {selectedPlatformsSet.has('tiktok') && (
              <div className="rounded-xl bg-[#111419]/70 border border-cyan-400/20 p-3 space-y-2 text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-cyan-300 flex items-center gap-1.5">
                    <PlatformIcon platform="tiktok" className="w-3.5 h-3.5" />
                    TikTok
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/[0.06] text-slate-300">
                    {ttMeta.publishMode === 'INBOX_DRAFT' ? 'Draft Inbox' : 'Direct Post'}
                  </span>
                </div>
                <select
                  value={ttMeta.privacyLevel}
                  onChange={(e) => {
                    const level = e.target.value as TikTokPrivacyLevel;
                    setTtMeta((p) => ({
                      ...p,
                      privacyLevel: level,
                      publishMode: level === 'INBOX_DRAFT' ? 'INBOX_DRAFT' : 'DIRECT_POST'
                    }));
                  }}
                  className="w-full rounded-lg bg-[#1C2129] border border-white/10 px-2.5 py-1.5 text-[11px] text-slate-100"
                >
                  <option value="INBOX_DRAFT">Inbox Draft (Tanpa wajib audit Direct Post)</option>
                  <option value="PUBLIC_TO_EVERYONE">Direct Post — Public</option>
                  <option value="MUTUAL_FOLLOW_FRIENDS">Direct Post — Friends</option>
                  <option value="SELF_ONLY">Direct Post — Private</option>
                </select>
                <div className="flex flex-wrap gap-3 text-slate-300">
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!ttMeta.disableComment}
                      onChange={(e) => setTtMeta((p) => ({ ...p, disableComment: !e.target.checked }))}
                      className="accent-[#4969EA]"
                    />
                    Komentar
                  </label>
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!ttMeta.disableDuet}
                      onChange={(e) => setTtMeta((p) => ({ ...p, disableDuet: !e.target.checked }))}
                      className="accent-[#4969EA]"
                    />
                    Duet
                  </label>
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!ttMeta.disableStitch}
                      onChange={(e) => setTtMeta((p) => ({ ...p, disableStitch: !e.target.checked }))}
                      className="accent-[#4969EA]"
                    />
                    Stitch
                  </label>
                  <label className="flex items-center gap-1 cursor-pointer text-amber-200">
                    <input
                      type="checkbox"
                      checked={ttMeta.isAigc}
                      onChange={(e) => setTtMeta((p) => ({ ...p, isAigc: e.target.checked }))}
                      className="accent-[#4969EA]"
                    />
                    Label AI
                  </label>
                  <label className="flex items-center gap-1 cursor-pointer text-blue-200">
                    <input
                      type="checkbox"
                      checked={ttMeta.brandContentToggle}
                      onChange={(e) =>
                        setTtMeta((p) => ({ ...p, brandContentToggle: e.target.checked }))
                      }
                      className="accent-[#4969EA]"
                    />
                    Paid Promo
                  </label>
                </div>
              </div>
            )}

            {selectedPlatformsSet.has('youtube') && (
              <div className="rounded-xl bg-[#111419]/70 border border-red-500/20 p-3 space-y-2 text-[11px]">
                <div className="font-bold text-red-300 flex items-center gap-1.5">
                  <PlatformIcon platform="youtube" className="w-3.5 h-3.5" />
                  YouTube Shorts
                </div>
                <input
                  type="text"
                  maxLength={100}
                  value={ytMeta.title}
                  onChange={(e) => setYtMeta((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Judul khusus YouTube Shorts (maks 100 char)"
                  className="w-full rounded-lg bg-[#1C2129] border border-white/10 px-2.5 py-1.5 text-[11px] text-slate-100"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={ytMeta.privacyStatus}
                    onChange={(e) =>
                      setYtMeta((p) => ({
                        ...p,
                        privacyStatus: e.target.value as YouTubeMetadata['privacyStatus']
                      }))
                    }
                    className="rounded-lg bg-[#1C2129] border border-white/10 px-2.5 py-1.5 text-[11px] text-slate-100"
                  >
                    <option value="public">Public</option>
                    <option value="unlisted">Unlisted</option>
                    <option value="private">Private / Terjadwal</option>
                  </select>
                  <input
                    type="text"
                    value={ytTagInput}
                    onChange={(e) => setYtTagInput(e.target.value)}
                    placeholder="tags: shorts, tips"
                    className="rounded-lg bg-[#1C2129] border border-white/10 px-2.5 py-1.5 text-[11px] text-slate-100"
                  />
                </div>
                <div className="flex flex-wrap gap-3 text-slate-300">
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ytMeta.selfDeclaredMadeForKids}
                      onChange={(e) =>
                        setYtMeta((p) => ({ ...p, selfDeclaredMadeForKids: e.target.checked }))
                      }
                      className="accent-[#4969EA]"
                    />
                    Made for Kids
                  </label>
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ytMeta.uploadCustomThumbnail}
                      onChange={(e) =>
                        setYtMeta((p) => ({ ...p, uploadCustomThumbnail: e.target.checked }))
                      }
                      className="accent-[#4969EA]"
                    />
                    Upload Thumbnail (kuota+)
                  </label>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* ================= PANE KANAN: Pratinjau target & Similarity ================= */}
        <section className="xl:col-span-4 min-w-0 space-y-4">
          <div className="droply-card p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Pratinjau target
              </h2>
              {(matrix?.targets.length ?? 0) > 1 && (
                <span
                  className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                    maxSim >= similarityThreshold
                      ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                      : maxSim >= 60
                        ? 'bg-amber-500/15 text-amber-200 border-amber-500/35'
                        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                  }`}
                >
                  Kemiripan Maks: {maxSim}%
                </span>
              )}
            </div>

            <p className="text-[11px] text-slate-400">Video: {activeMedia?.metadata.fileName ?? 'Sampel simulasi (tanpa file)'}</p>
            {previewTargets.length === 0 ? (
              <p className="text-xs text-slate-400">
                Pilih minimal 1 akun di kolom tengah untuk melihat hasil render Smart Mention & Spintax.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {previewTargets.map((t) => (
                    <button
                      key={t.targetId}
                      type="button"
                      onClick={() => setPreviewTargetId(t.accountId)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-semibold border transition cursor-pointer ${
                        activePreview?.targetId === t.targetId
                          ? 'bg-[#4969EA] text-white border-[#4969EA]'
                          : 'bg-[#111419] text-slate-400 border-white/10 hover:text-white'
                      }`}
                    >
                      <PlatformIcon platform={t.platform} className="w-3 h-3" />
                      {t.accountHandle}
                      {t.blockers.length > 0 && <XCircle className="w-3 h-3 text-rose-300" />}
                    </button>
                  ))}
                </div>

                {activePreview && (
                  <div className="rounded-xl bg-[#111419] border border-white/[0.09] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className={`p-1.5 rounded-lg border ${platformBadgeClasses(activePreview.platform)}`}>
                          <PlatformIcon platform={activePreview.platform} className="w-3.5 h-3.5" />
                        </span>
                        <div>
                          <div className="text-xs font-bold text-white">{activePreview.accountHandle}</div>
                          <div className="text-[10px] text-slate-400">
                            Sumber: <strong className="text-blue-300">{activePreview.inheritedFrom}</strong> • mode: {activePreview.effectiveMode}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => shuffleTargetSeed(activePreview.targetId)}
                         disabled={copyStrategy === 'shared'}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold bg-white/[0.06] hover:bg-[#4969EA]/30 text-slate-200 border border-white/10 cursor-pointer"
                        title="Acak ulang seed Spintax & hashtag hanya untuk video dan akun ini"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Acak
                      </button>
                    </div>

                    {activePreview.platform === 'youtube' && activePreview.resolvedTitle && (
                      <div className="text-xs font-bold text-white border-b border-white/[0.06] pb-2">
                        {activePreview.resolvedTitle}
                      </div>
                    )}

                    <div className="text-xs text-slate-100 whitespace-pre-wrap leading-relaxed min-h-[72px]">
                      {activePreview.resolvedCaption || '(caption kosong)'}
                    </div>

                    {activePreview.resolvedFirstComment && (
                      <div className="rounded-lg bg-[#1C2129] border border-white/[0.06] p-2.5 text-[11px] text-slate-300">
                        <span className="text-blue-300 font-semibold">First Comment:</span>{' '}
                        {activePreview.resolvedFirstComment}
                        {PLATFORM_LIMITS[activePreview.platform].capabilities.firstComment ===
                          'manual_reminder' && (
                          <span className="ml-1.5 text-[10px] text-amber-300">(manual reminder)</span>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-1.5 text-[10px] pt-2 border-t border-white/[0.06]">
                      <span
                        className={`px-2 py-0.5 rounded-full border ${
                          activePreview.charLength > activePreview.maxCharLimit
                            ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                            : 'bg-white/[0.04] text-slate-300 border-white/10'
                        }`}
                      >
                        {activePreview.charLength}/{activePreview.maxCharLimit} char
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-white/[0.04] text-slate-300 border border-white/10">
                        #{activePreview.hashtagCount} tag
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-white/[0.04] text-slate-300 border border-white/10">
                        @{activePreview.mentionCount} mention
                      </span>
                      {(matrix?.targets.length ?? 0) > 1 && (
                        <span
                          className={`px-2 py-0.5 rounded-full border ${
                            activePreview.similarityScore >= similarityThreshold
                              ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                              : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          }`}
                        >
                          Mirip: {activePreview.similarityScore}%
                        </span>
                      )}
                    </div>

                    {activePreview.blockers.map((b, i) => (
                      <div key={i} className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-2.5 py-1.5 text-[11px] text-rose-200 flex items-start gap-1.5">
                        <XCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-400" />
                        <span>{b}</span>
                      </div>
                    ))}
                    {activePreview.warnings.map((w, i) => (
                      <div key={i} className="rounded-lg bg-amber-500/10 border border-amber-500/25 px-2.5 py-1.5 text-[11px] text-amber-200 flex items-start gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
                        <span>{w}</span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* Pilihan skenario Dry-Run */}
            <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] p-3 space-y-2">
              <div className="text-[11px] font-semibold text-slate-300 flex items-center gap-1.5">
                <FlaskConical className="w-3.5 h-3.5 text-amber-300" />
                Skenario Simulasi (Dry-Run)
              </div>
              <select
                value={dryRunScenario}
                onChange={(e) =>
                  setDryRunScenario(e.target.value as DryRunScenario)
                }
                className="w-full rounded-lg bg-[#111419] border border-white/10 px-2.5 py-1.5 text-[11px] text-slate-200"
              >
                <option value="normal">Normal (semua target sukses + first comment)</option>
                <option value="transient_429">Simulasi 429 Rate-Limit (uji auto-retry backoff)</option>
                <option value="expired_token">Simulasi Token Expired (uji aksi Hubungkan Ulang)</option>
              </select>
            </div>

            {/* Action Buttons */}
            <div className="space-y-2 pt-1">
              <button
                type="button"
                disabled={!canLaunch}
                onClick={() => submit(onSubmitBatch)}
                className="w-full py-2.5 rounded-xl text-xs font-bold bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 border border-amber-500/40 disabled:opacity-40 flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <FlaskConical className="w-4 h-4" />
                Tes Simulasi (Dry-Run) — {matrix?.targets.length ?? 0} Target
              </button>

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={!matrix || isProbing}
                   onClick={() => submit(onSaveDraft)}
                  className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-white/[0.05] hover:bg-white/[0.1] text-slate-200 border border-white/10 flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  Draf
                </button>
                <button
                  type="button"
                  disabled
                  title="Adapter live belum terhubung"
                  className="droply-glow-btn flex-1 py-2.5 rounded-xl text-xs font-bold text-white disabled:opacity-40 flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <Rocket className="w-4 h-4" />
                  Unggah Batch (belum tersedia)
                </button>
              </div>
              {hasBlockers && (
                <p className="text-[11px] text-rose-300 text-center">
                  {!matrix ? 'Input Copy Engine tidak valid.' : 'Periksa target yang diblokir di video: ' + blockedMedia.map((slot) => slot.media?.metadata.fileName ?? slot.title).join(', ')}
                </p>
              )}
            </div>
          </div>
        </section>
      </div>

      <AiCaptionStudio
        open={showAiStudio}
        currentCaption={globalCaption}
        serverUrl={serverUrl}
        preferredModel={preferredAiModel}
        selectedPlatforms={Array.from(selectedPlatformsSet)}
        videoFileName={activeMedia?.metadata.fileName}
        durationSec={activeMedia ? Math.round(activeMedia.metadata.durationMs / 1000) : undefined}
        onApplyMaster={(txt) => setGlobalCaption(txt)}
        onApplyPerPlatform={applyAiPerPlatform}
        onChangePreferredModel={onChangePreferredAiModel}
        onClose={() => setShowAiStudio(false)}
      />
    </div>
  );
}
