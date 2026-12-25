import {
  AtSign,
  FlaskConical,
  KeyRound,
  Layers,
  ListVideo,
  SquarePen,
  Users
} from 'lucide-react';
import { DroplyLogo } from './PlatformIcon';

export type NavTab = 'composer' | 'queue' | 'vault' | 'accounts' | 'settings';

interface SidebarProps {
  activeTab: NavTab;
  onChangeTab: (tab: NavTab) => void;
  activeQueueCount: number;
  connectedAccountsCount: number;
  mentionCount: number;
  dryRunMode: boolean;
  licenseActive: boolean;
  runtimeLabel: string;
}

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  mobileLabel: string;
  sublabel: string;
  icon: typeof SquarePen;
}> = [
  { id: 'composer', label: 'Buat postingan', mobileLabel: 'Buat', sublabel: 'Video dan caption', icon: SquarePen },
  { id: 'queue', label: 'Antrean', mobileLabel: 'Antrean', sublabel: 'Progres dan riwayat', icon: ListVideo },
  { id: 'vault', label: 'Pustaka', mobileLabel: 'Pustaka', sublabel: 'Mention dan template', icon: AtSign },
  { id: 'accounts', label: 'Akun', mobileLabel: 'Akun', sublabel: 'Koneksi dan ruang kerja', icon: Users },
  { id: 'settings', label: 'Pengaturan', mobileLabel: 'Setelan', sublabel: 'Aplikasi dan lisensi', icon: KeyRound }
];

export function Sidebar({
  activeTab,
  onChangeTab,
  activeQueueCount,
  connectedAccountsCount,
  mentionCount,
  dryRunMode,
  licenseActive,

  runtimeLabel
}: SidebarProps) {
  return (
    <>
      {/* Header Ringkas Khusus Mobile */}
      <header className="md:hidden sticky top-0 z-30 safe-pt px-4 pb-3 bg-[#15191F]/90 backdrop-blur-md border-b border-white/[0.08] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <DroplyLogo className="w-8 h-8 shrink-0 rounded-lg" />
          <div className="min-w-0">
            <div className="font-display text-base font-extrabold tracking-tight text-white leading-none flex items-center gap-1.5">
              Droply
              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-[#4969EA]/30 text-blue-200">
                PRO
              </span>
            </div>
            <div className="text-[10px] text-slate-400 truncate mt-0.5">{runtimeLabel}</div>
          </div>
        </div>
        <span
          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border shrink-0 flex items-center gap-1 ${
            dryRunMode
              ? 'bg-amber-500/15 text-amber-200 border-amber-500/30'
              : licenseActive
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                : 'bg-white/[0.06] text-slate-300 border-white/10'
          }`}
        >
          {dryRunMode ? (
            <>
              <FlaskConical className="w-3 h-3" />
              Dry-Run
            </>
          ) : licenseActive ? (
            'Lifetime'
          ) : (
            'Trial'
          )}
        </span>
      </header>

      {/* Sidebar Desktop / Tablet */}
      <aside className="hidden md:flex w-[248px] shrink-0 border-r border-white/[0.08] bg-[#15191F]/95 flex-col justify-between p-4 select-none">
        <div>
          <div className="flex items-center gap-3 px-2 py-2 mb-5">
            <DroplyLogo className="w-10 h-10 shrink-0 rounded-xl" />
            <div className="min-w-0">
              <div className="font-display text-lg font-extrabold tracking-tight text-white flex items-center gap-1.5">
                Droply
                <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#4969EA]/25 text-blue-300 border border-[#4969EA]/30">
                  v2 Pro
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate">{runtimeLabel}</p>
            </div>
          </div>

          {dryRunMode && (
            <div className="mb-4 rounded-xl bg-amber-500/10 border border-amber-500/25 px-3 py-2 flex items-center gap-2 text-[11px] font-semibold text-amber-200">
              <FlaskConical className="w-3.5 h-3.5 shrink-0 text-amber-300" />
              <span>Mode Simulasi (Dry-Run)</span>
            </div>
          )}

          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChangeTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-all cursor-pointer ${
                    active
                      ? 'bg-[#4969EA]/20 text-white border border-[#4969EA]/40'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04] border border-transparent'
                  }`}
                >
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      active ? 'bg-[#4969EA] text-white' : 'bg-white/[0.04] text-slate-400'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold leading-tight flex items-center justify-between gap-2">
                      <span className="truncate">{item.label}</span>
                      {item.id === 'queue' && activeQueueCount > 0 && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-[#4969EA] text-white">
                          {activeQueueCount}
                        </span>
                      )}
                      {item.id === 'accounts' && (
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-white/[0.07] text-slate-300">
                          {connectedAccountsCount}
                        </span>
                      )}
                      {item.id === 'vault' && (
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-white/[0.07] text-slate-300">
                          {mentionCount}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 leading-tight mt-0.5">
                      {item.sublabel}
                    </div>
                  </div>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2.5 pt-4 border-t border-white/[0.07]">
          <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] p-3 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-blue-400" />
                Storage
              </span>
              <span className="font-medium text-emerald-300">
                Penyimpanan lokal
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">Lisensi</span>
              <span className={`font-medium ${licenseActive ? 'text-blue-300' : 'text-amber-300'}`}>
                {licenseActive ? 'Lifetime Aktif' : 'Mode Trial'}
              </span>
            </div>
          </div>
          <p className="text-[10px] text-slate-500 px-1 leading-relaxed">
            Droply untuk kreator dan tim konten.
          </p>
        </div>
      </aside>

      {/* Bottom Navigation Khusus Mobile */}
      <nav
        aria-label="Navigasi utama mobile"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 safe-pb pt-2 px-2 bg-[#15191F]/95 backdrop-blur-lg border-t border-white/[0.08] grid grid-cols-5 gap-1"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeTab(item.id)}
              className={`relative flex flex-col items-center justify-center py-1.5 px-1 rounded-xl transition cursor-pointer ${
                active ? 'text-blue-300 bg-[#4969EA]/15' : 'text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-medium mt-1 truncate max-w-full">
                {item.mobileLabel}
              </span>
              {item.id === 'queue' && activeQueueCount > 0 && (
                <span className="absolute top-1 right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#4969EA] text-[9px] font-bold text-white flex items-center justify-center">
                  {activeQueueCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </>
  );
}
