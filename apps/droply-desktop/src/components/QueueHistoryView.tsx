import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Film,
  FlaskConical,
  Loader2,
  MessageSquare,
  Pause,
  Play,
  RotateCw,
  Terminal,
  Trash2,
  XCircle
} from 'lucide-react';
import { PLATFORM_SPECS, type PostRecord, type TargetStatus } from '@droply/contracts';
import type { UploadLogEntry } from '@droply/shared';
import type { DesktopPostTargetRecord } from '../lib/db';
import { formatBytes, formatDuration } from '../lib/videoValidator';
import { PlatformIcon, platformBadgeClasses } from './PlatformIcon';

interface QueueHistoryViewProps {
  posts: PostRecord[];
  targets: DesktopPostTargetRecord[];
  uploadLogs: UploadLogEntry[];
  dryRunMode: boolean;
  onRetryTarget: (targetId: string) => void;
  onPauseTarget: (targetId: string) => void;
  onResumeTarget: (targetId: string) => void;
  onRetryAllFailed: (postId: string) => void;
  onDeletePost: (postId: string) => void;
  onGoToComposer: () => void;
  onGoToAccounts: () => void;
}

type FilterKey = 'all' | 'active' | 'draft' | 'failed' | 'succeeded';

function statusPill(status: TargetStatus) {
  switch (status) {
    case 'succeeded':
      return {
        label: 'Sukses',
        cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
        icon: CheckCircle2
      };
    case 'uploading':
      return {
        label: 'Uploading',
        cls: 'bg-blue-500/20 text-blue-200 border-blue-500/40',
        icon: Loader2
      };
    case 'processing':
      return {
        label: 'Processing',
        cls: 'bg-indigo-500/20 text-indigo-200 border-indigo-500/40',
        icon: Loader2
      };
    case 'queued':
      return {
        label: 'Antre',
        cls: 'bg-sky-500/15 text-sky-200 border-sky-500/30',
        icon: Clock
      };
    case 'failed':
      return {
        label: 'Gagal',
        cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
        icon: XCircle
      };
    case 'cancelled':
      return {
        label: 'Dijeda',
        cls: 'bg-amber-500/15 text-amber-200 border-amber-500/30',
        icon: Pause
      };
    case 'draft':
    default:
      return {
        label: 'Draf',
        cls: 'bg-white/[0.06] text-slate-300 border-white/10',
        icon: Clock
      };
  }
}

export function QueueHistoryView({
  posts,
  targets,
  uploadLogs,
  dryRunMode,
  onRetryTarget,
  onPauseTarget,
  onResumeTarget,
  onRetryAllFailed,
  onDeletePost,
  onGoToComposer,
  onGoToAccounts
}: QueueHistoryViewProps) {
  const [filter, setFilter] = useState<FilterKey>('all');
  const [expandedLogTargetId, setExpandedLogTargetId] = useState<string | null>(null);

  const sortedPosts = useMemo(
    () => [...posts].sort((a, b) => b.updatedAt - a.updatedAt),
    [posts]
  );

  const filteredPosts = useMemo(() => {
    return sortedPosts.filter((post) => {
      const postTargets = targets.filter((t) => t.postId === post.id);
      if (filter === 'all') return true;
      if (filter === 'active') {
        return postTargets.some((t) => ['queued', 'uploading', 'processing'].includes(t.status));
      }
      if (filter === 'draft') {
        return postTargets.length === 0 || postTargets.every((t) => t.status === 'draft');
      }
      if (filter === 'failed') {
        return postTargets.some((t) => t.status === 'failed');
      }
      return postTargets.length > 0 && postTargets.every((t) => t.status === 'succeeded');
    });
  }, [sortedPosts, targets, filter]);

  const filters: Array<{ id: FilterKey; label: string }> = [
    { id: 'all', label: 'Semua' },
    { id: 'active', label: 'Berjalan' },
    { id: 'failed', label: 'Gagal' },
    { id: 'succeeded', label: 'Sukses' },
    { id: 'draft', label: 'Draf' }
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-white tracking-tight">
            Queue & Monitor
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Monitor byte chunk resumable, status komentar pertama, reminder manual, dan log teknis per target.
          </p>
        </div>
        {dryRunMode && (
          <span className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full bg-amber-500/10 text-amber-200 border border-amber-500/30">
            <FlaskConical className="w-3.5 h-3.5" />
            Mode Simulasi (Dry-Run) aktif
          </span>
        )}
      </header>

      <div className="flex flex-wrap gap-2">
        {filters.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={`text-xs font-semibold px-3.5 py-1.5 rounded-full border transition cursor-pointer ${
              filter === f.id
                ? 'bg-[#4969EA] text-white border-[#4969EA]'
                : 'bg-white/[0.03] text-slate-400 border-white/[0.08] hover:text-slate-100'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {filteredPosts.length === 0 ? (
        <div className="droply-card p-12 text-center">
          <div className="w-14 h-14 rounded-2xl bg-white/[0.05] border border-white/10 flex items-center justify-center mx-auto mb-3">
            <Film className="w-6 h-6 text-blue-300" />
          </div>
          <p className="font-display font-bold text-white">Belum ada batch di daftar ini</p>
          <p className="text-xs text-slate-400 mt-1 mb-5">
            Jalankan "Tes Simulasi (Dry-Run)" di Composer Pro untuk menguji seluruh alur antrean.
          </p>
          <button
            type="button"
            onClick={onGoToComposer}
            className="droply-glow-btn px-5 py-2.5 rounded-xl text-xs font-bold text-white cursor-pointer"
          >
            Buka Composer Pro
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredPosts.map((post) => {
            const postTargets = targets.filter((t) => t.postId === post.id);
            const failedCount = postTargets.filter((t) => t.publishMode === 'DRY_RUN' && t.status === 'failed' && t.lastErrorCode !== 'SIMULATION_SNAPSHOT_ERROR').length;
             const running = postTargets.some((t) => ['queued', 'uploading', 'processing'].includes(t.status));

            return (
              <div key={post.id} className="droply-card p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="w-14 h-20 rounded-xl overflow-hidden bg-black/50 border border-white/10 shrink-0 flex items-center justify-center">
                      {post.thumbnailDataUrl ? (
                        <img
                          src={post.thumbnailDataUrl}
                          alt={post.videoFileName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Film className="w-5 h-5 text-slate-500" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-white truncate">
                        {post.title || post.videoFileName || 'Batch Postingan'}
                      </h3>
                      <p className="text-xs text-slate-400 line-clamp-2 mt-0.5 max-w-xl">
                        {post.masterCaption || '(tanpa caption global)'}
                      </p>
                      <div className="flex flex-wrap gap-2 mt-2 text-[11px] text-slate-500">
                        {post.videoSizeBytes ? <span>{formatBytes(post.videoSizeBytes)}</span> : null}
                        {post.durationMs ? <span>• {formatDuration(post.durationMs)}</span> : null}
                        <span>• {postTargets.length} target</span>
                        <span>• {new Date(post.updatedAt).toLocaleString('id-ID')}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {failedCount > 0 && (
                      <button
                        type="button"
                        onClick={() => onRetryAllFailed(post.id)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#4969EA] hover:bg-blue-500 text-white transition cursor-pointer"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                        Retry Gagal ({failedCount})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeletePost(post.id)}
                      className="p-2 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 transition cursor-pointer"
                      disabled={running}
                      title={running ? "Jeda target sebelum menghapus" : "Hapus postingan"}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {postTargets.length > 0 && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-3">
                    {postTargets.map((target) => {
                      const pill = statusPill(target.status);
                      const PillIcon = pill.icon;
                      const spinning =
                        target.status === 'uploading' || target.status === 'processing';
                      const logsOpen = expandedLogTargetId === target.id;
                      const targetLogs = uploadLogs.filter((l) => l.postTargetId === target.id);

                      return (
                        <div
                          key={target.id}
                          className="rounded-xl bg-[#111419]/80 border border-white/[0.08] p-3.5 space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`inline-flex items-center gap-1.5 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${platformBadgeClasses(target.platform)}`}
                            >
                              <PlatformIcon platform={target.platform} className="w-3 h-3" />
                              {target.accountHandle || PLATFORM_SPECS[target.platform].shortLabel}
                            </span>
                            <div className="flex items-center gap-1">
                              <span
                                className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${
                                  target.publishMode === 'DRY_RUN'
                                    ? 'bg-amber-500/10 text-amber-200 border-amber-500/25'
                                    : target.publishMode === 'INBOX_DRAFT'
                                      ? 'bg-cyan-500/10 text-cyan-200 border-cyan-500/25'
                                      : 'bg-emerald-500/10 text-emerald-200 border-emerald-500/25'
                                }`}
                              >
                                {target.publishMode === 'DRY_RUN'
                                  ? 'DRY-RUN'
                                  : target.publishMode === 'INBOX_DRAFT'
                                    ? 'DRAFT'
                                    : 'DIRECT'}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${pill.cls}`}
                              >
                                <PillIcon className={`w-3 h-3 ${spinning ? 'animate-spin' : ''}`} />
                                {pill.label}
                              </span>
                            </div>
                          </div>

                          {/* Chunk Byte Progress Bar */}
                          <div className="space-y-1">
                            <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${
                                  target.status === 'succeeded'
                                    ? 'bg-emerald-400'
                                    : target.status === 'failed'
                                      ? 'bg-rose-400'
                                      : target.status === 'cancelled'
                                        ? 'bg-amber-400'
                                        : 'bg-gradient-to-r from-[#4969EA] to-violet-400'
                                }`}
                                style={{ width: `${target.progress}%` }}
                              />
                            </div>
                            <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                              <span>
                                {target.totalBytes
                                  ? `${formatBytes(target.bytesUploaded ?? 0)} / ${formatBytes(target.totalBytes)}`
                                  : `${target.progress}%`}
                              </span>
                              <span>percobaan #{target.attempts}</span>
                            </div>
                          </div>

                          {/* Resolved Caption Snippet */}
                          {target.resolvedCaption && (
                            <p className="text-[11px] text-slate-300 line-clamp-2 bg-white/[0.02] rounded-lg px-2 py-1.5 border border-white/[0.05]">
                              {target.resolvedCaption}
                            </p>
                          )}

                          {/* First Comment Status */}
                          {target.firstCommentText && (
                            <div className="flex items-center justify-between text-[10px] rounded-lg bg-[#1C2129] border border-white/[0.06] px-2 py-1">
                              <span className="flex items-center gap-1 text-slate-400 truncate">
                                <MessageSquare className="w-3 h-3 text-blue-400 shrink-0" />
                                First Comment
                              </span>
                              <span
                                className={`font-semibold shrink-0 ml-2 ${
                                  target.firstCommentStatus === 'posted'
                                    ? 'text-emerald-300'
                                    : target.firstCommentStatus === 'manual_required'
                                      ? 'text-amber-300'
                                      : 'text-slate-400'
                                }`}
                              >
                                {target.firstCommentStatus === 'posted'
                                  ? target.publishMode === 'DRY_RUN' ? 'Simulasi berhasil' : 'Terkirim'
                                  : target.firstCommentStatus === 'manual_required'
                                    ? 'Manual'
                                    : target.firstCommentStatus ?? 'Menunggu'}
                              </span>
                            </div>
                          )}

                          {/* Error Message + Concrete Action */}
                          {target.lastErrorMessage && (
                            <div className="rounded-lg bg-rose-500/10 border border-rose-500/25 p-2 text-[10px] text-rose-200 space-y-1.5">
                              <div>{target.lastErrorMessage}</div>
                              {target.errorAction === 'REAUTH_ACCOUNT' && (
                                <button
                                  type="button"
                                  onClick={onGoToAccounts}
                                  className="px-2 py-1 rounded bg-rose-500/20 hover:bg-rose-500/35 text-white font-semibold cursor-pointer"
                                >
                                  Hubungkan Ulang Akun
                                </button>
                              )}
                            </div>
                          )}

                          {/* Manual Reminders */}
                          {target.manualReminders && target.manualReminders.length > 0 && target.status === 'succeeded' && (
                            <div className="rounded-lg bg-amber-500/[0.07] border border-amber-500/20 p-2 text-[10px] text-amber-200/90 space-y-1">
                              <div className="font-bold flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3" />
                                Checklist Manual:
                              </div>
                              <ul className="list-disc list-inside space-y-0.5 text-amber-100/80">
                                {target.manualReminders.slice(0, 2).map((r, i) => (
                                  <li key={i}>{r}</li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {/* Controls + Log Drawer */}
                          <div className="flex items-center justify-between gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedLogTargetId(logsOpen ? null : target.id)
                              }
                              className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-400 hover:text-blue-300 cursor-pointer"
                            >
                              <Terminal className="w-3 h-3" />
                              Logs ({targetLogs.length})
                              {logsOpen ? (
                                <ChevronUp className="w-3 h-3" />
                              ) : (
                                <ChevronDown className="w-3 h-3" />
                              )}
                            </button>

                            <div className="flex items-center gap-1.5">
                              {(target.publishMode === 'DRY_RUN' && ['queued', 'uploading', 'processing'].includes(target.status)) && (
                                <button
                                  type="button"
                                  onClick={() => onPauseTarget(target.id)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-500/20 text-amber-200 text-[10px] font-semibold cursor-pointer"
                                >
                                  <Pause className="w-3 h-3" />
                                  Pause
                                </button>
                              )}
                              {target.publishMode === 'DRY_RUN' && target.status === 'cancelled' && (
                                <button
                                  type="button"
                                  onClick={() => onResumeTarget(target.id)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/20 text-emerald-200 text-[10px] font-semibold cursor-pointer"
                                >
                                  <Play className="w-3 h-3" />
                                  Resume
                                </button>
                              )}
                              {target.publishMode === 'DRY_RUN' && target.status === 'failed' && target.lastErrorCode !== 'SIMULATION_SNAPSHOT_ERROR' && (
                                <button
                                  type="button"
                                  onClick={() => onRetryTarget(target.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#4969EA] hover:bg-blue-500 text-white text-[10px] font-semibold cursor-pointer"
                                >
                                  <RotateCw className="w-3 h-3" />
                                  Retry
                                </button>
                              )}
                            </div>
                          </div>

                          {logsOpen && (
                            <div className="rounded-lg bg-black/60 border border-white/10 p-2 max-h-40 overflow-y-auto space-y-1 font-mono text-[10px]">
                              {targetLogs.length === 0 ? (
                                <div className="text-slate-500">Belum ada log teknis.</div>
                              ) : (
                                targetLogs.map((log) => (
                                  <div
                                    key={log.id}
                                    className={
                                      log.level === 'error'
                                        ? 'text-rose-300'
                                        : log.level === 'warn'
                                          ? 'text-amber-300'
                                          : 'text-slate-300'
                                    }
                                  >
                                    <span className="text-slate-500">[{log.step}]</span> {log.message}
                                  </div>
                                ))
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
