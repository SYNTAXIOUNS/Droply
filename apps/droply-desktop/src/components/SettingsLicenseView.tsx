import { useState } from 'react';
import {
  CheckCircle2,
  FlaskConical,
  KeyRound,
  Laptop,
  Server,
  ShieldAlert,
  Sliders,
  Sparkles
} from 'lucide-react';
import type { LicenseRecord } from '@droply/contracts';
import type { DesktopSettings } from '../lib/db';
import { createServerClient } from '../lib/serverClient';

interface SettingsLicenseViewProps {
  settings: DesktopSettings;
  license: LicenseRecord | null;
  deviceId: string;
  onUpdateSettings: (next: DesktopSettings) => void;
  onUpdateLicense: (next: LicenseRecord | null) => void;
}

export function SettingsLicenseView({
  settings,
  license,
  deviceId,
  onUpdateSettings,
  onUpdateLicense
}: SettingsLicenseViewProps) {
  const [serverUrl, setServerUrl] = useState(settings.serverUrl);
  const [licenseKey, setLicenseKey] = useState('DROPLY-DEV-2026-0001');
  const [deviceName, setDeviceName] = useState('Komputer Utama');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [healthStatus, setHealthStatus] = useState<string | null>(null);

  const handleSaveSettings = () => {
    onUpdateSettings({ ...settings, serverUrl: serverUrl.trim() });
    setFeedback({ type: 'ok', text: 'Pengaturan Droply Pro berhasil disimpan.' });
  };

  const handleCheckServer = async () => {
    setHealthStatus('Mengecek...');
    try {
      const res = await createServerClient(serverUrl).health();
      const aiText = res.ai?.enabled ? ` • ClassAI aktif (${res.ai.defaultModel})` : ' • ClassAI belum diset';
      setHealthStatus(`Online (v${res.version})${aiText}`);
    } catch (err) {
      setHealthStatus(`Offline: ${err instanceof Error ? err.message : 'gagal konek'}`);
    }
  };

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await createServerClient(serverUrl).activateLicense(
        licenseKey.trim(),
        deviceId,
        deviceName.trim() || 'Desktop'
      );
      onUpdateLicense({
        id: 1,
        licenseRef: `keychain://droply/license/${deviceId}`,
        maskedKey: res.maskedKey,
        deviceId,
        deviceName: deviceName.trim() || 'Desktop',
        status: 'active',
        plan: res.plan,
        maxDevices: res.maxDevices,
        activeDevices: res.activeDevices,
        leaseExpiresAt: res.leaseExpiresAt,
        lastVerifiedAt: Date.now(),
        updatedAt: Date.now()
      });
      setFeedback({ type: 'ok', text: res.message ?? 'Lisensi berhasil diaktifkan!' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal menghubungi droply-server. Pastikan server aktif di port 8787.'
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDeactivate = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      await createServerClient(serverUrl).deactivateLicense(licenseKey.trim(), deviceId);
      onUpdateLicense(null);
      setFeedback({ type: 'ok', text: 'Perangkat dilepas dari lisensi.' });
    } catch (err) {
      onUpdateLicense(null);
      setFeedback({
        type: 'ok',
        text: `Cache lisensi lokal dibersihkan. (${err instanceof Error ? err.message : 'server offline'})`
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-display text-2xl font-extrabold text-white tracking-tight">
          Settings & License
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Aktivasi Lifetime License (maks 2 perangkat + grace period offline 14 hari), Mode Dry-Run, Copy Engine, dan BYOK AI.
        </p>
      </header>

      {feedback && (
        <div
          className={`rounded-xl p-3.5 text-xs border flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 text-emerald-200 border-emerald-500/30'
              : 'bg-rose-500/10 text-rose-200 border-rose-500/30'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <ShieldAlert className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Global Dry-Run & Upload Orchestrator Settings */}
        <div className="droply-card p-6 space-y-4">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Sliders className="w-4 h-4 text-blue-400" />
            Mesin Upload & Copy Engine
          </h2>

          <label className="flex items-center justify-between rounded-xl bg-amber-500/[0.08] border border-amber-500/25 p-3.5 cursor-pointer">
            <div>
              <div className="text-xs font-bold text-amber-200 flex items-center gap-1.5">
                <FlaskConical className="w-3.5 h-3.5" />
                Mode Simulasi Global (Dry-Run)
              </div>
              <div className="text-[11px] text-amber-100/75 mt-0.5">
                Simulasi tidak memakai kuota API. Mematikan sakelar ini tidak mengaktifkan publikasi live.
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.dryRunMode}
              onChange={(e) => onUpdateSettings({ ...settings, dryRunMode: e.target.checked })}
              className="w-4 h-4 accent-amber-400"
            />
          </label>

          <div className="space-y-2">
            <div className="flex justify-between text-xs">
              <span className="text-slate-300 font-semibold">Ambang Peringatan Kemiripan (Jaccard)</span>
              <span className="font-mono text-blue-300">{settings.similarityThreshold}%</span>
            </div>
            <input
              type="range"
              min={50}
              max={95}
              step={5}
              value={settings.similarityThreshold}
              onChange={(e) =>
                onUpdateSettings({ ...settings, similarityThreshold: Number(e.target.value) })
              }
              className="w-full accent-[#4969EA]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-300">Concurrency / Platform</span>
              <input
                type="number"
                min={1}
                max={5}
                value={settings.maxConcurrentPerPlatform}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    maxConcurrentPerPlatform: Math.max(1, Math.min(5, Number(e.target.value) || 1))
                  })
                }
                className="w-full rounded-xl bg-[#111419] border border-white/10 px-3 py-2 text-xs text-slate-100"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-300">Delay First Comment (detik)</span>
              <input
                type="number"
                min={0}
                max={300}
                value={settings.defaultFirstCommentDelaySec}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    defaultFirstCommentDelaySec: Math.max(0, Number(e.target.value) || 0)
                  })
                }
                className="w-full rounded-xl bg-[#111419] border border-white/10 px-3 py-2 text-xs text-slate-100"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-300">Kebijakan Missing @Mention</span>
            <select
              value={settings.missingMentionPolicy}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  missingMentionPolicy: e.target.value as DesktopSettings['missingMentionPolicy']
                })
              }
              className="w-full rounded-xl bg-[#111419] border border-white/10 px-3 py-2 text-xs text-slate-100"
            >
              <option value="fallback_display_name">Fallback ke Nama Tampilan (tampilkan peringatan)</option>
              <option value="block">Blokir sebelum upload sampai handle dilengkapi</option>
            </select>
          </label>

          <label className="flex items-center justify-between rounded-xl bg-white/[0.03] border border-white/[0.07] p-3 cursor-pointer">
            <div>
              <div className="text-xs font-semibold text-white">Auto-Truncate Guard</div>
              <div className="text-[11px] text-slate-400">
                Potong aman di batas kata jika caption melebihi batas karakter platform.
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.autoTruncate}
              onChange={(e) => onUpdateSettings({ ...settings, autoTruncate: e.target.checked })}
              className="w-4 h-4 accent-[#4969EA]"
            />
          </label>
        </div>

        {/* License Key Card */}
        <div className="droply-card p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-blue-400" />
              Lifetime License Key
            </h2>
            <span
              className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                license?.status === 'active'
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  : 'bg-amber-500/15 text-amber-200 border-amber-500/30'
              }`}
            >
              {license?.status === 'active' ? 'Aktif' : 'Belum diaktivasi'}
            </span>
          </div>

          {license?.status === 'active' ? (
            <div className="space-y-4">
              <div className="rounded-xl bg-[#111419] border border-white/[0.08] p-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Paket</span>
                  <span className="font-semibold text-white">{license.plan}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">License Key</span>
                  <span className="font-mono text-blue-300">{license.maskedKey}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Slot Perangkat</span>
                  <span className="font-semibold text-emerald-300">
                    {license.activeDevices} / {license.maxDevices} perangkat
                  </span>
                </div>
                {license.leaseExpiresAt && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">Grace period offline s/d</span>
                    <span className="text-slate-200">
                      {new Date(license.leaseExpiresAt).toLocaleDateString('id-ID')}
                    </span>
                  </div>
                )}
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDeactivate()}
                className="w-full py-2.5 rounded-xl text-xs font-semibold bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/25 transition cursor-pointer"
              >
                Nonaktifkan Perangkat Ini
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => void handleActivate(e)} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  License Key
                </label>
                <input
                  type="text"
                  value={licenseKey}
                  onChange={(e) => setLicenseKey(e.target.value)}
                  placeholder="DROPLY-XXXX-XXXX-XXXX"
                  className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] outline-none px-3.5 py-2.5 text-sm font-mono text-slate-100"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Key demo development: <code>DROPLY-DEV-2026-0001</code>
                </p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Nama Perangkat
                </label>
                <input
                  type="text"
                  value={deviceName}
                  onChange={(e) => setDeviceName(e.target.value)}
                  className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] outline-none px-3.5 py-2.5 text-sm text-slate-100"
                />
              </div>
              <div className="flex items-center gap-2 text-[11px] text-slate-500">
                <Laptop className="w-3.5 h-3.5" />
                Device ID: <span className="font-mono text-slate-400">{deviceId}</span>
              </div>
              <button
                type="submit"
                disabled={busy || !licenseKey.trim()}
                className="droply-glow-btn w-full py-2.5 rounded-xl text-xs font-bold text-white disabled:opacity-40 cursor-pointer"
              >
                {busy ? 'Memvalidasi...' : 'Aktivasi Lisensi'}
              </button>
            </form>
          )}
        </div>

        {/* BYOK AI Keychain Reference */}
        <div className="droply-card p-6 space-y-4">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-blue-400" />
            AI Provider & BYOK Keychain
          </h2>
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-300">Provider AI Caption</span>
            <select
              value={settings.byokProvider}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  byokProvider: e.target.value as DesktopSettings['byokProvider']
                })
              }
              className="w-full rounded-xl bg-[#111419] border border-white/10 px-3 py-2 text-xs text-slate-100"
            >
              <option value="classai">ClassAI Router (via droply-server)</option>
              <option value="gemini">Google Gemini (BYOK — OS Keychain)</option>
              <option value="openai">OpenAI (BYOK — OS Keychain)</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-300">Referensi OS Keychain</span>
            <input
              type="text"
              value={settings.byokKeychainRef}
              onChange={(e) => onUpdateSettings({ ...settings, byokKeychainRef: e.target.value })}
              placeholder="keychain://droply/ai/gemini_default"
              className="w-full rounded-xl bg-[#111419] border border-white/10 px-3 py-2 text-xs font-mono text-slate-100"
            />
            <p className="text-[11px] text-slate-500">
              Secret API Key tidak pernah disimpan plaintext di SQLite — hanya referensi vault.
            </p>
          </label>
        </div>

        {/* Server Config */}
        <div className="droply-card p-6 space-y-4">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Server className="w-4 h-4 text-blue-400" />
            URL droply-server (Thin OAuth Proxy)
          </h2>
          <div className="flex gap-2">
            <input
              type="url"
              value={serverUrl}
              onChange={(e) => setServerUrl(e.target.value)}
              className="flex-1 rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] outline-none px-3.5 py-2.5 text-xs text-slate-100"
            />
            <button
              type="button"
              onClick={() => void handleCheckServer()}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-white/[0.06] hover:bg-white/[0.1] text-slate-200 border border-white/10 cursor-pointer"
            >
              Cek
            </button>
          </div>
          {healthStatus && <p className="text-[11px] text-slate-400">Status: {healthStatus}</p>}
          <button
            type="button"
            onClick={handleSaveSettings}
            className="w-full py-2.5 rounded-xl text-xs font-semibold bg-white/[0.06] hover:bg-white/[0.1] text-white border border-white/10 transition cursor-pointer"
          >
            Simpan Pengaturan
          </button>
        </div>
      </div>
    </div>
  );
}
