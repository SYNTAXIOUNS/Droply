import type {
  AccountRecord,
  LicenseRecord,
  Platform,
  PostRecord,
  PostTargetRecord,
  TemplateRecord
} from '@droply/contracts';
import type {
  AccountCapability,
  CopyTemplatePro,
  FirstCommentStatus,
  HashtagPool,
  MentionContact,
  MissingMentionPolicy,
  OverrideMode,
  PublishMode,
  UploadLogEntry,
  Workspace
} from '@droply/shared';

const STORAGE_KEY = 'droply_desktop_store_v2';
const LEGACY_STORAGE_KEY = 'droply_desktop_store_v1';
const SETTINGS_KEY = 'droply_desktop_settings_v2';

export interface DesktopAccountRecord extends AccountRecord {
  workspaceId: string;
  accountType: 'business' | 'creator' | 'personal' | 'channel';
  capabilities: AccountCapability;
}

export interface DesktopPostTargetRecord extends PostTargetRecord {
  accountHandle?: string;
  accountDisplayName?: string;
  overrideMode?: OverrideMode;
  resolvedTitle?: string;
  resolvedCaption?: string;
  spintaxSeed?: string;
  firstCommentText?: string;
  firstCommentStatus?: FirstCommentStatus;
  publishMode?: PublishMode;
  bytesUploaded?: number;
  uploadSessionUrl?: string | null;
  totalBytes?: number;
  remotePostUrl?: string | null;
  similarityScore?: number;
  manualReminders?: string[];
  errorAction?: 'REAUTH_ACCOUNT' | 'COMPRESS_VIDEO' | 'EDIT_CAPTION' | null;
}

export interface DesktopSettings {
  serverUrl: string;
  simulateUploadsInPreview: boolean;
  dryRunMode: boolean;
  defaultCaptionMode: 'shared' | 'per_platform';
  preferredAiModel?: string;
  similarityThreshold: number;
  missingMentionPolicy: MissingMentionPolicy;
  autoTruncate: boolean;
  maxConcurrentPerPlatform: number;
  defaultFirstCommentDelaySec: number;
  byokProvider: 'classai' | 'openai' | 'gemini';
  byokKeychainRef: string;
}

export interface LocalDatabaseSnapshot {
  workspaces: Workspace[];
  accounts: DesktopAccountRecord[];
  posts: PostRecord[];
  postTargets: DesktopPostTargetRecord[];
  templates: TemplateRecord[];
  copyTemplates: CopyTemplatePro[];
  mentionContacts: MentionContact[];
  hashtagPools: HashtagPool[];
  uploadLogs: UploadLogEntry[];
  license: LicenseRecord | null;
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function defaultCapabilitiesForPlatform(platform: Platform): AccountCapability {
  switch (platform) {
    case 'instagram':
      return {
        directPublish: true,
        inboxDraft: false,
        firstComment: true,
        collaborators: true,
        commercialDisclosure: false,
        aiLabel: false,
        nativeSchedule: false,
        auditStatus: 'audited'
      };
    case 'tiktok':
      return {
        directPublish: false,
        inboxDraft: true,
        firstComment: false,
        collaborators: false,
        commercialDisclosure: true,
        aiLabel: true,
        nativeSchedule: false,
        auditStatus: 'draft_only'
      };
    case 'youtube':
      return {
        directPublish: true,
        inboxDraft: false,
        firstComment: true,
        collaborators: false,
        commercialDisclosure: false,
        aiLabel: false,
        nativeSchedule: true,
        auditStatus: 'audited'
      };
  }
}

export function getSeedMentionContacts(now = Date.now()): MentionContact[] {
  return [
    {
      id: 'mc_klien_kopi',
      alias: 'klien_kopi',
      displayName: 'Kopi Nusantara',
      category: 'Brand / Klien',
      notes: 'Campaign kolaborasi konten Q1',
      handles: [
        { platform: 'instagram', handleWithoutAt: 'klienkopi.id', verifiedNote: 'Akun resmi' },
        { platform: 'tiktok', handleWithoutAt: 'klien_kopi', verifiedNote: 'Official TikTok' },
        { platform: 'youtube', handleWithoutAt: 'KlienKopiOfficial', verifiedNote: 'Channel YT' }
      ],
      createdAt: now - 6 * 86400000,
      updatedAt: now
    },
    {
      id: 'mc_tim_editor',
      alias: 'tim_editor',
      displayName: 'Raka Editor',
      category: 'Kolaborator',
      notes: 'Video editor internal',
      handles: [
        { platform: 'instagram', handleWithoutAt: 'raka.edits' },
        { platform: 'tiktok', handleWithoutAt: 'rakaedits.id' }
      ],
      createdAt: now - 5 * 86400000,
      updatedAt: now
    },
    {
      id: 'mc_sponsor_tech',
      alias: 'sponsor_tech',
      displayName: 'VoltGear ID',
      category: 'Sponsor',
      notes: 'Aksesoris kamera & mic kreator',
      handles: [
        { platform: 'instagram', handleWithoutAt: 'voltgear.id' },
        { platform: 'tiktok', handleWithoutAt: 'voltgear_id' },
        { platform: 'youtube', handleWithoutAt: 'VoltGearIndonesia' }
      ],
      createdAt: now - 3 * 86400000,
      updatedAt: now
    }
  ];
}

export function getSeedHashtagPools(now = Date.now()): HashtagPool[] {
  return [
    {
      id: 'pool_editing',
      name: 'Editing & Kreator',
      niche: 'Kreator',
      tags: [
        '#editingtips',
        '#contentcreator',
        '#videoediting',
        '#creatorindonesia',
        '#reelsindonesia',
        '#belajarngedit',
        '#behindthescenes',
        '#tipskonten'
      ],
      pickCount: 4,
      createdAt: now - 7 * 86400000,
      updatedAt: now
    },
    {
      id: 'pool_edukasi',
      name: 'Edukasi & Bisnis',
      niche: 'Edukasi',
      tags: [
        '#digitalmarketing',
        '#belajardigital',
        '#tipsbisnis',
        '#socialmediatips',
        '#strategikonten',
        '#branding',
        '#edukasibisnis'
      ],
      pickCount: 3,
      createdAt: now - 5 * 86400000,
      updatedAt: now
    },
    {
      id: 'pool_promosi',
      name: 'Promosi & Soft-Sell',
      niche: 'Promosi',
      tags: [
        '#rekomendasi',
        '#racuntiktok',
        '#reviewjujur',
        '#jualanonline',
        '#promospesial',
        '#fypindo',
        '#shorts'
      ],
      pickCount: 3,
      createdAt: now - 4 * 86400000,
      updatedAt: now
    }
  ];
}

export function getSeedCopyTemplates(now = Date.now()): CopyTemplatePro[] {
  return [
    {
      id: 'ctpl_collab_spintax',
      name: 'Collab Brand (Spintax + Smart Mention)',
      category: 'Campaign',
      platformScope: 'all',
      bodyTemplate:
        '{Halo|Hai|Yo} {guys|teman-teman|sobat kreator}! Hari {{hari}} ini aku {collab|sharing|kupas tuntas} bareng {{@klien_kopi}} soal {{judul}}. {Cek|Intip|Simak} detailnya dan jangan lupa {{cta}}!',
      defaultFirstComment: '{Mau|Penasaran sama} link lengkapnya? Cek bio {{akun_pengirim}} atau mention {{@klien_kopi}} ya!',
      variables: ['judul', 'hari', 'cta', 'akun_pengirim'],
      hashtags: ['#contentcreator', '#collab'],
      createdAt: now - 3 * 86400000,
      updatedAt: now
    },
    {
      id: 'ctpl_tips_cepat',
      name: 'Tips Cepat 30 Detik',
      category: 'Edukasi',
      platformScope: 'all',
      bodyTemplate:
        '{Simpan dulu|Catat ini} biar gak lupa! ✨ {Trik|Cara} {praktis|simpel|cepat} buat {{judul}} bareng {{@tim_editor}}. {Cocok banget|Pas banget} buat pemula maupun tim agensi!',
      defaultFirstComment: 'Bagian mana yang paling membantu? Tulis di kolom komentar ya 👇',
      variables: ['judul'],
      hashtags: ['#tipskonten', '#edukasi'],
      createdAt: now - 2 * 86400000,
      updatedAt: now
    }
  ];
}

function getDefaultWorkspaces(now = Date.now()): Workspace[] {
  return [
    {
      id: 'ws_default',
      name: 'Personal Brand',
      description: 'Akun utama kreator Droply',
      colorHex: '#7C3AED',
      createdAt: now - 20 * 86400000,
      updatedAt: now
    },
    {
      id: 'ws_kopi',
      name: 'Klien: Kopi Nusantara',
      description: 'Folder distribusi kampanye F&B',
      colorHex: '#10B981',
      createdAt: now - 12 * 86400000,
      updatedAt: now
    }
  ];
}

function getDefaultAccounts(now = Date.now()): DesktopAccountRecord[] {
  return [
    {
      id: 'acc_ig_demo',
      workspaceId: 'ws_default',
      platform: 'instagram',
      providerUserId: 'ig_demo_101',
      displayName: 'Droply Studio ID',
      handle: '@droplystudio',
      accountType: 'business',
      capabilities: defaultCapabilitiesForPlatform('instagram'),
      status: 'connected',
      scopes: ['instagram_basic', 'instagram_content_publish', 'instagram_manage_comments'],
      credentialRef: 'keychain://droply/instagram/demo_1',
      tokenExpiresAt: now + 45 * 86400000,
      createdAt: now - 10 * 86400000,
      updatedAt: now
    },
    {
      id: 'acc_ig_kopi',
      workspaceId: 'ws_kopi',
      platform: 'instagram',
      providerUserId: 'ig_demo_102',
      displayName: 'Kopi Nusantara Official',
      handle: '@klienkopi.id',
      accountType: 'business',
      capabilities: defaultCapabilitiesForPlatform('instagram'),
      status: 'connected',
      scopes: ['instagram_basic', 'instagram_content_publish', 'instagram_manage_comments'],
      credentialRef: 'keychain://droply/instagram/demo_kopi',
      tokenExpiresAt: now + 22 * 86400000,
      createdAt: now - 9 * 86400000,
      updatedAt: now
    },
    {
      id: 'acc_tt_demo',
      workspaceId: 'ws_default',
      platform: 'tiktok',
      providerUserId: 'tt_demo_202',
      displayName: 'Droply Creator',
      handle: '@droply.id',
      accountType: 'creator',
      capabilities: defaultCapabilitiesForPlatform('tiktok'),
      status: 'connected',
      scopes: ['user.info.basic', 'video.upload'],
      credentialRef: 'keychain://droply/tiktok/demo_1',
      tokenExpiresAt: now + 18 * 86400000,
      createdAt: now - 8 * 86400000,
      updatedAt: now
    },
    {
      id: 'acc_tt_kopi',
      workspaceId: 'ws_kopi',
      platform: 'tiktok',
      providerUserId: 'tt_demo_203',
      displayName: 'Kopi Nusantara TikTok',
      handle: '@klien_kopi',
      accountType: 'creator',
      capabilities: {
        ...defaultCapabilitiesForPlatform('tiktok'),
        directPublish: true,
        auditStatus: 'audited'
      },
      status: 'connected',
      scopes: ['user.info.basic', 'video.upload', 'video.publish'],
      credentialRef: 'keychain://droply/tiktok/demo_kopi',
      tokenExpiresAt: now + 14 * 86400000,
      createdAt: now - 7 * 86400000,
      updatedAt: now
    },
    {
      id: 'acc_yt_demo',
      workspaceId: 'ws_default',
      platform: 'youtube',
      providerUserId: 'yt_demo_303',
      displayName: 'Droply Shorts',
      handle: '@DroplyShorts',
      accountType: 'channel',
      capabilities: defaultCapabilitiesForPlatform('youtube'),
      status: 'connected',
      scopes: ['youtube.upload', 'youtube.force-ssl'],
      credentialRef: 'keychain://droply/youtube/demo_1',
      tokenExpiresAt: now + 7 * 86400000,
      createdAt: now - 5 * 86400000,
      updatedAt: now
    }
  ];
}

function getDefaultSnapshot(): LocalDatabaseSnapshot {
  const now = Date.now();
  return {
    workspaces: getDefaultWorkspaces(now),
    accounts: getDefaultAccounts(now),
    posts: [],
    postTargets: [],
    templates: [
      {
        id: 'tpl_tips',
        name: 'Tips Konten Harian',
        caption: 'Simpan dulu biar gak lupa! ✨ Trik simpel ini bisa langsung kamu praktekin hari ini.',
        hashtags: ['#contentcreator', '#tipsediting', '#reelsindonesia', '#fyp', '#shorts'],
        createdAt: now - 4 * 86400000,
        updatedAt: now - 4 * 86400000
      },
      {
        id: 'tpl_promo',
        name: 'Soft-Sell Produk',
        caption: 'Akhirnya ketemu yang bikin kerjaan makin sat-set 🚀 Cek link di bio buat info lengkapnya!',
        hashtags: ['#rekomendasi', '#digitalcreator', '#produktivitas', '#jualanonline'],
        createdAt: now - 2 * 86400000,
        updatedAt: now - 2 * 86400000
      }
    ],
    copyTemplates: getSeedCopyTemplates(now),
    mentionContacts: getSeedMentionContacts(now),
    hashtagPools: getSeedHashtagPools(now),
    uploadLogs: [],
    license: null
  };
}

/** An interrupted simulation must not show as running after a reload. */
export function recoverInterruptedTargets(targets: DesktopPostTargetRecord[]): DesktopPostTargetRecord[] {
  return targets.map((target) => ['queued', 'uploading', 'processing'].includes(target.status)
    ? { ...target, status: target.publishMode === 'DRY_RUN' ? 'cancelled' : 'failed',
        lastErrorCode: target.publishMode === 'DRY_RUN' ? null : 'LIVE_STATUS_UNKNOWN',
        lastErrorMessage: target.publishMode === 'DRY_RUN' ? null : 'Status publikasi sebelumnya tidak diketahui. Periksa platform secara manual.' }
    : target);
}

export function loadDatabase(): LocalDatabaseSnapshot {
  try {
    const rawV2 = localStorage.getItem(STORAGE_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as Partial<LocalDatabaseSnapshot>;
      const now = Date.now();
      return {
        workspaces:
          parsed.workspaces && parsed.workspaces.length > 0
            ? parsed.workspaces
            : getDefaultWorkspaces(now),
        accounts:
          Array.isArray(parsed.accounts)
            ? parsed.accounts.map((a) => ({
                ...a,
                workspaceId: a.workspaceId ?? 'ws_default',
                accountType: a.accountType ?? (a.platform === 'youtube' ? 'channel' : 'creator'),
                capabilities: a.capabilities ?? defaultCapabilitiesForPlatform(a.platform)
              }))
            : getDefaultAccounts(now),
        posts: parsed.posts ?? [],
        postTargets: recoverInterruptedTargets(parsed.postTargets ?? []),
        templates: parsed.templates ?? [],
        copyTemplates: parsed.copyTemplates ?? getSeedCopyTemplates(now),
        mentionContacts: parsed.mentionContacts ?? getSeedMentionContacts(now),
        hashtagPools: parsed.hashtagPools ?? getSeedHashtagPools(now),
        uploadLogs: parsed.uploadLogs ?? [],
        license: parsed.license ?? null
      };
    }

    // Migrasi otomatis dari v1 jika ada
    const rawV1 = localStorage.getItem(LEGACY_STORAGE_KEY);
    const seed = getDefaultSnapshot();
    if (rawV1) {
      const parsedV1 = JSON.parse(rawV1) as Partial<LocalDatabaseSnapshot>;
      const migrated: LocalDatabaseSnapshot = {
        ...seed,
        posts: parsedV1.posts ?? [],
        postTargets: recoverInterruptedTargets(parsedV1.postTargets ?? []),
        templates: parsedV1.templates ?? seed.templates,
        license: parsedV1.license ?? null
      };
      saveDatabase(migrated);
      return migrated;
    }

    saveDatabase(seed);
    return seed;
  } catch {
    return getDefaultSnapshot();
  }
}

export function saveDatabase(snapshot: LocalDatabaseSnapshot): void {
  try {
    // Batasi upload logs lokal agar tidak membebani localStorage
    const trimmed: LocalDatabaseSnapshot = {
      ...snapshot,
      uploadLogs: snapshot.uploadLogs.slice(0, 400)
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    const slim: LocalDatabaseSnapshot = {
      ...snapshot,
      uploadLogs: snapshot.uploadLogs.slice(0, 120),
      posts: snapshot.posts.map((p) => ({ ...p, thumbnailDataUrl: null }))
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(slim));
  }
}

export function loadSettings(): DesktopSettings {
  const defaults: DesktopSettings = {
    serverUrl: 'http://localhost:8787',
    simulateUploadsInPreview: true,
    dryRunMode: true,
    defaultCaptionMode: 'shared',
    preferredAiModel: 'deepseek-v4.1-flash',
    similarityThreshold: 80,
    missingMentionPolicy: 'fallback_display_name',
    autoTruncate: false,
    maxConcurrentPerPlatform: 2,
    defaultFirstCommentDelaySec: 10,
    byokProvider: 'classai',
    byokKeychainRef: ''
  };

  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      return {
        ...defaults,
        ...JSON.parse(raw)
      };
    }
  } catch {
    // Fallback default
  }
  return defaults;
}

export function saveSettings(settings: DesktopSettings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function getOrCreateDeviceId(): string {
  const key = 'droply_device_id';
  let id = localStorage.getItem(key);
  if (!id) {
    id = generateId('dev');
    localStorage.setItem(key, id);
  }
  return id;
}

export function getAccountForPlatform(
  accounts: AccountRecord[],
  platform: Platform
): AccountRecord | undefined {
  return accounts.find((a) => a.platform === platform && a.status === 'connected');
}
