import { useState } from 'react';
import {
  FlaskConical,
  FolderPlus,
  Plus,
  ShieldCheck,
  Unlink
} from 'lucide-react';
import { PLATFORM_SPECS, type Platform } from '@droply/contracts';
import type { Workspace } from '@droply/shared';
import type { DesktopAccountRecord } from '../lib/db';
import { PlatformIcon, platformBadgeClasses } from './PlatformIcon';

interface AccountsViewProps {
  workspaces: Workspace[];
  accounts: DesktopAccountRecord[];
  onCreateWorkspace: (name: string, colorHex: string) => void;
  onConnectDemoAccount: (platform: Platform, workspaceId: string, handle: string, displayName: string) => void;
  onDisconnectAccount: (accountId: string) => void;
}

export function AccountsView({
  workspaces,
  accounts,
  onCreateWorkspace,
  onConnectDemoAccount,
  onDisconnectAccount
}: AccountsViewProps) {
  const [selectedWs, setSelectedWs] = useState<string>('all');
  const [newWsName, setNewWsName] = useState('');
  const [newWsColor, setNewWsColor] = useState('#4969EA');
  const [addPlatform, setAddPlatform] = useState<Platform>('instagram');
  const [addHandle, setAddHandle] = useState('');
  const [addDisplayName, setAddDisplayName] = useState('');
  const [addWsId, setAddWsId] = useState(workspaces[0]?.id ?? 'ws_default');
  const visibleAccounts = selectedWs === 'all' ? accounts : accounts.filter((a) => a.workspaceId === selectedWs);

  const handleAddWorkspace = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWsName.trim()) return;
    onCreateWorkspace(newWsName.trim(), newWsColor);
    setNewWsName('');
  };

  const handleAddDemoAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!addHandle.trim()) return;
    const normalized = addHandle.trim().startsWith('@') ? addHandle.trim() : `@${addHandle.trim()}`;
    onConnectDemoAccount(
      addPlatform,
      addWsId,
      normalized,
      addDisplayName.trim() || normalized.replace(/^@/, '')
    );
    setAddHandle('');
    setAddDisplayName('');
  };

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-display text-2xl font-extrabold text-white tracking-tight">
          Akun & ruang kerja
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Kelompokkan akun dan pilih tujuan posting berdasarkan ruang kerja.
        </p>
      </header>

      <div className="droply-card p-4 flex items-start gap-3 bg-blue-500/[0.06] border-blue-500/20">
        <ShieldCheck className="w-5 h-5 text-blue-300 shrink-0 mt-0.5" />
        <div className="text-xs text-slate-300 leading-relaxed">
          <span className="font-semibold text-white">Akun di bawah hanya untuk simulasi.</span>{' '}
          Akun demo tidak terhubung ke Instagram, TikTok, atau YouTube.
        </div>
      </div>


      {/* Workspace Filter + Create */}
      <div className="droply-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedWs('all')}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
              selectedWs === 'all'
                ? 'bg-[#4969EA] text-white border-[#4969EA]'
                : 'bg-white/[0.04] text-slate-400 border-white/10 hover:text-white'
            }`}
          >
            Semua ({accounts.length})
          </button>
          {workspaces.map((ws) => (
            <button
              key={ws.id}
              type="button"
              onClick={() => setSelectedWs(ws.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
                selectedWs === ws.id
                  ? 'bg-[#4969EA]/25 text-white border-[#4969EA]/60'
                  : 'bg-white/[0.04] text-slate-400 border-white/10 hover:text-white'
              }`}
            >
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: ws.colorHex }} />
              {ws.name} ({accounts.filter((a) => a.workspaceId === ws.id).length})
            </button>
          ))}
        </div>

        <form onSubmit={handleAddWorkspace} className="flex items-center gap-2">
          <input
            type="color"
            value={newWsColor}
            onChange={(e) => setNewWsColor(e.target.value)}
            className="w-8 h-8 rounded-lg bg-transparent border border-white/10 cursor-pointer"
          />
          <input
            type="text"
            value={newWsName}
            onChange={(e) => setNewWsName(e.target.value)}
            placeholder="Workspace klien baru..."
            className="rounded-xl bg-[#111419] border border-white/10 px-3 py-1.5 text-xs text-slate-100 outline-none focus:border-[#4969EA]"
          />
          <button
            type="submit"
            disabled={!newWsName.trim()}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white/[0.08] hover:bg-[#4969EA] text-white disabled:opacity-40 transition cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            Tambah
          </button>
        </form>
      </div>

      {/* Daftar Akun */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {visibleAccounts.map((acc) => {
          const ws = workspaces.find((w) => w.id === acc.workspaceId);
          return (
            <div key={acc.id} className="droply-card p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${platformBadgeClasses(acc.platform)}`}
                  >
                    <PlatformIcon platform={acc.platform} className="w-3.5 h-3.5" />
                    {PLATFORM_SPECS[acc.platform].shortLabel}
                  </span>
                  <span className="text-xs font-medium text-slate-400 inline-flex items-center gap-1"><FlaskConical className="w-3.5 h-3.5" /> Demo</span>
                </div>

                <div>
                  <div className="text-sm font-bold text-white">{acc.displayName}</div>
                  <div className="text-xs font-mono text-blue-300">{acc.handle}</div>
                  {ws && (
                    <div className="mt-1 inline-flex items-center gap-1.5 text-[10px] text-slate-400">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: ws.colorHex }} />
                      {ws.name} • {acc.accountType}
                    </div>
                  )}
                </div>

              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => onDisconnectAccount(acc.id)}
                  className="inline-flex items-center justify-center px-3 py-2 rounded-xl text-xs font-semibold bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/25 transition cursor-pointer"
                  title="Putuskan akun"
                >
                  <Unlink className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Tambah Multi-Akun Demo / Sandbox */}
      <form onSubmit={handleAddDemoAccount} className="droply-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Plus className="w-4 h-4 text-blue-400" />
              Tambah akun demo
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Coba antrean dan pratinjau menggunakan akun contoh, tanpa masuk ke platform.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <select
            value={addPlatform}
            onChange={(e) => setAddPlatform(e.target.value as Platform)}
            className="rounded-xl bg-[#111419] border border-white/10 px-3 py-2 text-xs text-slate-100 outline-none"
          >
            <option value="instagram">Instagram Reels</option>
            <option value="tiktok">TikTok</option>
            <option value="youtube">YouTube Shorts</option>
          </select>
          <select
            value={addWsId}
            onChange={(e) => setAddWsId(e.target.value)}
            className="rounded-xl bg-[#111419] border border-white/10 px-3 py-2 text-xs text-slate-100 outline-none"
          >
            {workspaces.map((ws) => (
              <option key={ws.id} value={ws.id}>
                {ws.name}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={addHandle}
            onChange={(e) => setAddHandle(e.target.value)}
            placeholder="@username_baru"
            className="rounded-xl bg-[#111419] border border-white/10 px-3 py-2 text-xs font-mono text-slate-100 outline-none focus:border-[#4969EA]"
          />
          <button
            type="submit"
            disabled={!addHandle.trim()}
            className="droply-glow-btn py-2 rounded-xl text-xs font-bold text-white disabled:opacity-40 cursor-pointer"
          >
            Tambah Akun
          </button>
        </div>
        <input
          type="text"
          value={addDisplayName}
          onChange={(e) => setAddDisplayName(e.target.value)}
          placeholder="Nama tampilan akun (opsional)"
          className="w-full sm:w-1/2 rounded-xl bg-[#111419] border border-white/10 px-3 py-2 text-xs text-slate-100 outline-none focus:border-[#4969EA]"
        />
      </form>
    </div>
  );
}
