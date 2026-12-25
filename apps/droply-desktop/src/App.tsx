import { PlatformMetadataUnionSchema } from '@droply/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LicenseRecord, Platform } from '@droply/contracts';
import type {
  CopyTemplatePro,
  HashtagPool,
  MentionContact,
  UploadLogEntry
} from '@droply/shared';
import {
  ComposerProView,
  type ComposerProSubmitPayload
} from './components/ComposerProView';
import { AccountsView } from './components/AccountsView';
import { YouTubePilotPanel } from './components/YouTubePilotPanel';
import { getLocalPilotUrl, YOUTUBE_CALLBACK } from './lib/youtubePilot';
import { MentionVaultView } from './components/MentionVaultView';
import { QueueHistoryView } from './components/QueueHistoryView';
import { SettingsLicenseView } from './components/SettingsLicenseView';
import { Sidebar, type NavTab } from './components/Sidebar';
import {
  generateId,
  getOrCreateDeviceId,

  loadDatabase,
  loadSettings,
  saveDatabase,
  saveSettings,
  type DesktopAccountRecord,
  type DesktopPostTargetRecord,
  type DesktopSettings,
  type LocalDatabaseSnapshot
} from './lib/db';
import { getRuntimeBadgeLabel, getRuntimeInfo } from './lib/platform';
import { UploadOrchestrator } from './lib/uploadEngine/orchestrator';
import { MockDryRunAdapter } from './lib/uploadEngine/adapters/mockDryRun';
import { createBatchRecords } from './lib/batchRecords';
import type { DryRunScenario } from './lib/uploadEngine/adapter';

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>(() => window.location.pathname === YOUTUBE_CALLBACK ? 'accounts' : 'composer');
  const [db, setDb] = useState<LocalDatabaseSnapshot>(() => loadDatabase());
  const [settings, setSettings] = useState<DesktopSettings>(() => loadSettings());
  const [toast, setToast] = useState<string | null>(null);
  const [initialTemplate, setInitialTemplate] = useState<CopyTemplatePro | null>(null);
  const [composerKey, setComposerKey] = useState(0);

  const toastTimerRef = useRef<number | null>(null);
  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());
  const [orchestrator] = useState(() => new UploadOrchestrator({ maxRetries: 2, baseBackoffMs: 400, jitterRatio: 0.2 }));
  useEffect(() => orchestrator.setConcurrency(settings.maxConcurrentPerPlatform), [orchestrator, settings.maxConcurrentPerPlatform]);
  const deviceId = useMemo(() => getOrCreateDeviceId(), []);
  const runtimeInfo = useMemo(() => getRuntimeInfo(), []);
  const runtimeLabel = useMemo(() => getRuntimeBadgeLabel(runtimeInfo), [runtimeInfo]);
  const windowsPilot = runtimeInfo.isTauri && runtimeInfo.platform === 'windows';
  const pilotUrl = windowsPilot ? 'http://127.0.0.1:8787' :
    import.meta.env.DEV && !runtimeInfo.isTauri && getLocalPilotUrl(window.location.origin) ? getLocalPilotUrl(settings.serverUrl) : null;
  const showAccounts = useCallback(() => setActiveTab('accounts'), []);


  useEffect(() => {
    saveDatabase(db);
  }, [db]);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const appendLog = useCallback(
    (
      postTargetId: string,
      level: UploadLogEntry['level'],
      step: string,
      message: string
    ) => {
      const entry: UploadLogEntry = {
        id: generateId('log'),
        postTargetId,
        level,
        step,
        message,
        createdAt: Date.now()
      };
      setDb((prev) => ({
        ...prev,
        uploadLogs: [entry, ...prev.uploadLogs].slice(0, 400)
      }));
    },
    []
  );

  const executeOrchestratorTarget = async (target: DesktopPostTargetRecord, scenario: DryRunScenario = 'normal') => {
    if (target.publishMode !== 'DRY_RUN' || abortControllersRef.current.has(target.id)) return;
    const controller = new AbortController();
    abortControllersRef.current.set(target.id, controller);
    const update = (patch: Partial<DesktopPostTargetRecord>) => setDb((prev) => ({
      ...prev, postTargets: prev.postTargets.map((t) => t.id === target.id
        ? { ...t, ...patch, updatedAt: Date.now() } : t)
    }));
    update({ status: 'queued', startedAt: target.startedAt ?? Date.now(), lastErrorCode: null, lastErrorMessage: null, errorAction: null });
    try {
      const rawMetadata: unknown = JSON.parse(target.settingsJson);
      const metadata = PlatformMetadataUnionSchema.parse(rawMetadata);
      if (metadata.platform !== target.platform) throw new Error('Platform metadata tidak cocok.');
      const result = await orchestrator.runTarget(new MockDryRunAdapter(target.platform, { stepDelayMs: 260 }), {
        targetId: target.id, postId: target.postId, accountId: target.accountId,
        accountHandle: target.accountHandle ?? `@${target.platform}`, platform: target.platform,
        publishMode: 'DRY_RUN', resolvedTitle: target.resolvedTitle ?? '',
        resolvedCaption: target.resolvedCaption ?? target.captionSnapshot,
        firstCommentText: target.firstCommentText ?? '',
        firstCommentDelaySec: 'firstCommentDelaySec' in metadata ? metadata.firstCommentDelaySec : 0,
        metadata, totalBytes: target.totalBytes ?? 6_291_456, resumeFromBytes: target.bytesUploaded ?? 0,
        uploadSessionUrl: target.uploadSessionUrl, tokenExpiresAt: null, dryRunScenario: scenario,
        signal: controller.signal,
        getAccessToken: async () => { throw new Error('Mode simulasi tidak mengakses token.'); },
        onCheckpoint: ({ bytesUploaded, progress, uploadSessionUrl }) => update({ bytesUploaded, progress, uploadSessionUrl }),
        onStatus: (ev) => update({
          status: ev.phase === 'paused' ? 'cancelled' : ev.phase === 'failed' || ev.phase === 'succeeded' ? ev.phase
            : ['processing', 'publishing', 'first_comment'].includes(ev.phase) ? 'processing' : 'uploading',
          progress: ev.progress,
          ...(ev.bytesUploaded !== undefined && { bytesUploaded: ev.bytesUploaded }),
          ...(ev.remoteId && { remoteId: ev.remoteId }),
          ...(ev.firstCommentStatus && { firstCommentStatus: ev.firstCommentStatus })
        }),
        onLog: (level, step, message) => appendLog(target.id, level, step, message)
      });
      update({
        status: result.status === 'paused' ? 'cancelled' : result.status,
        attempts: target.attempts + result.attempts, remoteId: result.remoteMediaId ?? target.remoteId,
        firstCommentStatus: result.status === 'succeeded' ? result.firstCommentStatus : target.firstCommentStatus,
        manualReminders: result.manualReminders, lastErrorCode: result.status === 'paused' ? null : result.errorCode ?? null,
        lastErrorMessage: result.status === 'paused' ? null : result.errorMessage ?? null,
        errorAction: result.errorAction ?? null, completedAt: result.status === 'succeeded' ? Date.now() : null
      });
    } catch {
      const message = 'Snapshot metadata tidak valid atau simulasi tidak dapat dilanjutkan. Buat simulasi baru dari Composer.';
      update({ status: 'failed', lastErrorCode: 'SIMULATION_SNAPSHOT_ERROR', lastErrorMessage: message });
      appendLog(target.id, 'error', 'snapshot', message);
    } finally {
      abortControllersRef.current.delete(target.id);
    }
  };

  const handleSaveDraft = (payload: ComposerProSubmitPayload) => {
    const { posts, targets } = createBatchRecords(payload.matrix, payload.globalCaption, payload.copyStrategy, 'draft');
    setDb((prev) => ({
      ...prev,
      posts: [...posts, ...prev.posts],
      postTargets: [...targets, ...prev.postTargets]
    }));
    showToast(`Draf tersimpan (${targets.length} target)!`);
  };

  const handleSubmitBatch = (payload: ComposerProSubmitPayload) => {
    const { posts, targets } = createBatchRecords(payload.matrix, payload.globalCaption, payload.copyStrategy, 'queued');
    setDb((prev) => ({
      ...prev,
      posts: [...posts, ...prev.posts],
      postTargets: [...targets, ...prev.postTargets]
    }));
    setActiveTab('queue');
    showToast(`Simulasi dimulai untuk ${targets.length} target.`);

    targets.forEach((target) => {
      void executeOrchestratorTarget(target, payload.dryRunScenario);
    });
  };

  const handleRetryTarget = (targetId: string) => {
    const existing = db.postTargets.find((t) => t.id === targetId);
    if (existing?.publishMode !== 'DRY_RUN' || existing.status !== 'failed' || existing.lastErrorCode === 'SIMULATION_SNAPSHOT_ERROR') return;
    void executeOrchestratorTarget(existing);
  };

  const handleRetryAllFailed = (postId: string) => {
    const failed = db.postTargets.filter((t) => t.postId === postId && t.status === 'failed');
    failed.forEach((t) => handleRetryTarget(t.id));
  };

  const handlePauseTarget = (targetId: string) => {
    abortControllersRef.current.get(targetId)?.abort();
  };

  const handleResumeTarget = (targetId: string) => {
    const existing = db.postTargets.find((t) => t.id === targetId);
    if (existing?.publishMode !== 'DRY_RUN' || existing.status !== 'cancelled') return;
    showToast(`Melanjutkan upload dari checkpoint byte...`);
    void executeOrchestratorTarget(existing, 'normal');
  };

  const handleDeletePost = (postId: string) => {
    const ids = new Set(db.postTargets.filter((t) => t.postId === postId).map((t) => t.id));
    if (Array.from(ids).some((id) => abortControllersRef.current.has(id))) return;
    setDb((prev) => ({
      ...prev,
      posts: prev.posts.filter((p) => p.id !== postId),
      uploadLogs: prev.uploadLogs.filter((log) => !ids.has(log.postTargetId)),
      postTargets: prev.postTargets.filter((t) => t.postId !== postId)
    }));
    showToast('Batch postingan dihapus.');
  };

  const handleCreateWorkspace = (name: string, colorHex: string) => {
    const now = Date.now();
    setDb((prev) => ({
      ...prev,
      workspaces: [
        ...prev.workspaces,
        { id: generateId('ws'), name, description: '', colorHex, createdAt: now, updatedAt: now }
      ]
    }));
    showToast(`Workspace "${name}" dibuat.`);
  };

  const handleConnectDemoAccount = (
    platform: Platform,
    workspaceId: string,
    handle: string,
    displayName: string
  ) => {
    const now = Date.now();
    const acc: DesktopAccountRecord = {
      id: generateId(`acc_${platform}`),
      workspaceId,
      platform,
      providerUserId: `${platform}_${now}`,
      displayName,
      handle,
      accountType: platform === 'youtube' ? 'channel' : 'creator',
      capabilities: {
        directPublish: platform !== 'tiktok',
        inboxDraft: platform === 'tiktok',
        firstComment: platform !== 'tiktok',
        collaborators: platform === 'instagram',
        commercialDisclosure: platform === 'tiktok',
        aiLabel: platform === 'tiktok',
        nativeSchedule: platform === 'youtube',
        auditStatus: platform === 'tiktok' ? 'draft_only' : 'audited'
      },
      status: 'connected',
      scopes:
        platform === 'instagram'
          ? ['instagram_basic', 'instagram_content_publish']
          : platform === 'tiktok'
            ? ['user.info.basic', 'video.upload']
            : ['youtube.upload', 'youtube.force-ssl'],
      credentialRef: `keychain://droply/${platform}/${now}`,
      tokenExpiresAt: now + 30 * 86400000,
      createdAt: now,
      updatedAt: now
    };
    setDb((prev) => ({ ...prev, accounts: [...prev.accounts, acc] }));
    showToast(`Akun ${handle} ditambahkan!`);
  };

  const handleDisconnectAccount = (accountId: string) => {
    setDb((prev) => ({ ...prev, accounts: prev.accounts.filter((a) => a.id !== accountId) }));
    showToast('Akun diputuskan.');
  };

  const handleCreateContact = (contact: Omit<MentionContact, 'id' | 'createdAt' | 'updatedAt'>) => {
    const now = Date.now();
    setDb((prev) => ({
      ...prev,
      mentionContacts: [
        { ...contact, id: generateId('mc'), createdAt: now, updatedAt: now },
        ...prev.mentionContacts
      ]
    }));
    showToast(`Alias {{@${contact.alias}}} disimpan!`);
  };

  const handleDeleteContact = (id: string) => {
    setDb((prev) => ({
      ...prev,
      mentionContacts: prev.mentionContacts.filter((c) => c.id !== id)
    }));
  };

  const handleCreatePool = (pool: Omit<HashtagPool, 'id' | 'createdAt' | 'updatedAt'>) => {
    const now = Date.now();
    setDb((prev) => ({
      ...prev,
      hashtagPools: [
        { ...pool, id: generateId('pool'), createdAt: now, updatedAt: now },
        ...prev.hashtagPools
      ]
    }));
    showToast(`Hashtag pool "${pool.name}" disimpan!`);
  };

  const handleDeletePool = (id: string) => {
    setDb((prev) => ({ ...prev, hashtagPools: prev.hashtagPools.filter((p) => p.id !== id) }));
  };

  const handleCreateCopyTemplate = (tpl: Omit<CopyTemplatePro, 'id' | 'createdAt' | 'updatedAt'>) => {
    const now = Date.now();
    setDb((prev) => ({
      ...prev,
      copyTemplates: [
        { ...tpl, id: generateId('ctpl'), createdAt: now, updatedAt: now },
        ...prev.copyTemplates
      ]
    }));
    showToast(`Template "${tpl.name}" disimpan!`);
  };

  const handleDeleteCopyTemplate = (id: string) => {
    setDb((prev) => ({
      ...prev,
      copyTemplates: prev.copyTemplates.filter((t) => t.id !== id)
    }));
  };

  const handleUseCopyTemplate = (tpl: CopyTemplatePro) => {
    setInitialTemplate(tpl);
    setComposerKey((k) => k + 1);
    setActiveTab('composer');
    showToast(`Template "${tpl.name}" dimuat ke Composer Pro!`);
  };

  const handleUpdateLicense = (next: LicenseRecord | null) => {
    setDb((prev) => ({ ...prev, license: next }));
  };

  const activeQueueCount = useMemo(
    () => db.postTargets.filter((t) => ['queued', 'uploading', 'processing'].includes(t.status)).length,
    [db.postTargets]
  );

  const connectedAccountsCount = useMemo(
    () => db.accounts.filter((a) => a.status === 'connected').length,
    [db.accounts]
  );

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[#111419] text-slate-100">
      <Sidebar
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        activeQueueCount={activeQueueCount}
        connectedAccountsCount={connectedAccountsCount}
        mentionCount={db.mentionContacts.length}
        dryRunMode={settings.dryRunMode}
        licenseActive={db.license?.status === 'active'}

        runtimeLabel={runtimeLabel}
      />

      <main className="flex-1 min-w-0 overflow-y-auto px-4 py-5 pb-24 md:px-6 md:py-6 lg:px-8">
        <div className="max-w-[1480px] mx-auto">
          {activeTab === 'composer' && (
            <ComposerProView
              key={composerKey}
              workspaces={db.workspaces}
              accounts={db.accounts}
              mentionContacts={db.mentionContacts}
              hashtagPools={db.hashtagPools}
              copyTemplates={db.copyTemplates}
              serverUrl={settings.serverUrl}
              preferredAiModel={settings.preferredAiModel}
              defaultDryRunMode={settings.dryRunMode}
              similarityThreshold={settings.similarityThreshold}
              missingMentionPolicy={settings.missingMentionPolicy}
              autoTruncate={settings.autoTruncate}
              defaultFirstCommentDelaySec={settings.defaultFirstCommentDelaySec}
              initialTemplate={initialTemplate}
              onClearInitialTemplate={() => setInitialTemplate(null)}
              onSaveDraft={handleSaveDraft}
              onSubmitBatch={handleSubmitBatch}
              onGoToAccounts={() => setActiveTab('accounts')}
              onGoToVault={() => setActiveTab('vault')}
              onChangePreferredAiModel={(model) =>
                setSettings((prev) => ({ ...prev, preferredAiModel: model }))
              }
            />
          )}

          {activeTab === 'queue' && (
            <QueueHistoryView
              posts={db.posts}
              targets={db.postTargets}
              uploadLogs={db.uploadLogs}
              dryRunMode={settings.dryRunMode}
              onRetryTarget={handleRetryTarget}
              onPauseTarget={handlePauseTarget}
              onResumeTarget={handleResumeTarget}
              onRetryAllFailed={handleRetryAllFailed}
              onDeletePost={handleDeletePost}
              onGoToComposer={() => setActiveTab('composer')}
              onGoToAccounts={() => setActiveTab('accounts')}
            />
          )}

          {activeTab === 'vault' && (
            <MentionVaultView
              mentionContacts={db.mentionContacts}
              hashtagPools={db.hashtagPools}
              copyTemplates={db.copyTemplates}
              onCreateContact={handleCreateContact}
              onDeleteContact={handleDeleteContact}
              onCreatePool={handleCreatePool}
              onDeletePool={handleDeletePool}
              onCreateCopyTemplate={handleCreateCopyTemplate}
              onDeleteCopyTemplate={handleDeleteCopyTemplate}
              onUseCopyTemplate={handleUseCopyTemplate}
            />
          )}

          {pilotUrl && <div hidden={activeTab !== 'accounts'} className="mb-5"><YouTubePilotPanel key={pilotUrl} serverUrl={pilotUrl} windows={windowsPilot} onReturn={showAccounts} /></div>}
          {activeTab === 'accounts' && (
            <AccountsView
              workspaces={db.workspaces}
              accounts={db.accounts}
              onCreateWorkspace={handleCreateWorkspace}
              onConnectDemoAccount={handleConnectDemoAccount}
              onDisconnectAccount={handleDisconnectAccount}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsLicenseView
              settings={settings}
              license={db.license}
              deviceId={deviceId}
              onUpdateSettings={setSettings}
              onUpdateLicense={handleUpdateLicense}
            />
          )}
        </div>
      </main>

      {toast && (
        <div className="fixed bottom-20 md:bottom-6 right-4 md:right-6 z-50 rounded-xl bg-[#242C38] border border-[#4969EA]/50 px-4 py-3 text-xs font-semibold text-white">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
