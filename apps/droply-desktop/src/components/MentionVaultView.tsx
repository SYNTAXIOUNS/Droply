import { useState } from 'react';
import {
  AtSign,
  Copy,
  FileText,
  Hash,
  Plus,
  Send,
  Trash2
} from 'lucide-react';
import type { CopyTemplatePro, HashtagPool, MentionContact, Platform } from '@droply/shared';
import { PlatformIcon, platformBadgeClasses } from './PlatformIcon';

interface MentionVaultViewProps {
  mentionContacts: MentionContact[];
  hashtagPools: HashtagPool[];
  copyTemplates: CopyTemplatePro[];
  onCreateContact: (contact: Omit<MentionContact, 'id' | 'createdAt' | 'updatedAt'>) => void;
  onDeleteContact: (id: string) => void;
  onCreatePool: (pool: Omit<HashtagPool, 'id' | 'createdAt' | 'updatedAt'>) => void;
  onDeletePool: (id: string) => void;
  onCreateCopyTemplate: (tpl: Omit<CopyTemplatePro, 'id' | 'createdAt' | 'updatedAt'>) => void;
  onDeleteCopyTemplate: (id: string) => void;
  onUseCopyTemplate: (tpl: CopyTemplatePro) => void;
}

type VaultTab = 'mentions' | 'pools' | 'templates';

export function MentionVaultView({
  mentionContacts,
  hashtagPools,
  copyTemplates,
  onCreateContact,
  onDeleteContact,
  onCreatePool,
  onDeletePool,
  onCreateCopyTemplate,
  onDeleteCopyTemplate,
  onUseCopyTemplate
}: MentionVaultViewProps) {
  const [tab, setTab] = useState<VaultTab>('mentions');

  // Form Smart Mention
  const [alias, setAlias] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [category, setCategory] = useState('Brand / Klien');
  const [igHandle, setIgHandle] = useState('');
  const [ttHandle, setTtHandle] = useState('');
  const [ytHandle, setYtHandle] = useState('');
  const [notes, setNotes] = useState('');

  // Form Hashtag Pool
  const [poolName, setPoolName] = useState('');
  const [poolNiche, setPoolNiche] = useState('Edukasi');
  const [poolTagsInput, setPoolTagsInput] = useState('');
  const [poolPickCount, setPoolPickCount] = useState(4);

  // Form Copy Template Pro
  const [tplName, setTplName] = useState('');
  const [tplCategory, setTplCategory] = useState('Campaign');
  const [tplScope, setTplScope] = useState<'all' | Platform>('all');
  const [tplBody, setTplBody] = useState('');
  const [tplComment, setTplComment] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleSubmitContact = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanAlias = alias.trim().replace(/[^a-zA-Z0-9_.-]/g, '_');
    if (!cleanAlias || !displayName.trim()) return;
    const handles: MentionContact['handles'] = [];
    if (igHandle.trim()) handles.push({ platform: 'instagram', handleWithoutAt: igHandle.trim().replace(/^@+/, '') });
    if (ttHandle.trim()) handles.push({ platform: 'tiktok', handleWithoutAt: ttHandle.trim().replace(/^@+/, '') });
    if (ytHandle.trim()) handles.push({ platform: 'youtube', handleWithoutAt: ytHandle.trim().replace(/^@+/, '') });

    onCreateContact({
      alias: cleanAlias,
      displayName: displayName.trim(),
      category: category.trim() || 'Umum',
      notes: notes.trim(),
      handles
    });
    setAlias('');
    setDisplayName('');
    setIgHandle('');
    setTtHandle('');
    setYtHandle('');
    setNotes('');
  };

  const handleSubmitPool = (e: React.FormEvent) => {
    e.preventDefault();
    if (!poolName.trim()) return;
    const tags = Array.from(
      new Set(
        poolTagsInput
          .split(/[\s,]+/)
          .map((t) => t.trim())
          .filter(Boolean)
          .map((t) => (t.startsWith('#') ? t : `#${t}`))
      )
    );
    if (tags.length === 0) return;
    onCreatePool({
      name: poolName.trim(),
      niche: poolNiche.trim() || 'Umum',
      tags,
      pickCount: Math.max(1, Math.min(30, poolPickCount))
    });
    setPoolName('');
    setPoolTagsInput('');
  };

  const handleSubmitTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplName.trim() || !tplBody.trim()) return;
    const vars = Array.from(tplBody.matchAll(/\{\{([a-zA-Z0-9_]+)\}\}/g)).map((m) => m[1] ?? '').filter(Boolean);
    onCreateCopyTemplate({
      name: tplName.trim(),
      category: tplCategory.trim() || 'Umum',
      platformScope: tplScope,
      bodyTemplate: tplBody.trim(),
      defaultFirstComment: tplComment.trim(),
      variables: Array.from(new Set(vars)),
      hashtags: []
    });
    setTplName('');
    setTplBody('');
    setTplComment('');
  };

  const copySnippet = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text).catch(() => {});
    setCopiedId(key);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-white tracking-tight">
            Contacts & Mention Vault
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Satu alias <code className="text-blue-300">{'{{@alias}}'}</code> otomatis berubah menjadi username IG, TikTok, dan YouTube yang tepat.
          </p>
        </div>

        <div className="flex gap-1.5 p-1 rounded-xl bg-[#1C2129] border border-white/[0.08]">
          {[
            { id: 'mentions' as const, label: `Smart @Mention (${mentionContacts.length})`, icon: AtSign },
            { id: 'pools' as const, label: `Hashtag Pools (${hashtagPools.length})`, icon: Hash },
            { id: 'templates' as const, label: `Copy Templates (${copyTemplates.length})`, icon: FileText }
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  tab === item.id
                    ? 'bg-[#4969EA] text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* TAB 1: SMART MENTION DIRECTORY */}
      {tab === 'mentions' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <form onSubmit={handleSubmitContact} className="xl:col-span-5 droply-card p-5 space-y-3.5">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Plus className="w-4 h-4 text-blue-400" />
              Tambah Alias @Mention
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-300">Alias (unik)</span>
                <input
                  type="text"
                  value={alias}
                  onChange={(e) => setAlias(e.target.value)}
                  placeholder="klien_kopi"
                  className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] outline-none px-3 py-2 text-xs font-mono text-blue-200"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-300">Kategori</span>
                <input
                  type="text"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="Brand / Kolaborator"
                  className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] outline-none px-3 py-2 text-xs text-slate-100"
                />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-300">Nama Tampilan (Fallback)</span>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Kopi Nusantara"
                className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] outline-none px-3 py-2 text-xs text-slate-100"
              />
            </label>
            <div className="space-y-2 pt-1">
              <div className="text-[11px] font-semibold text-slate-400">Username per Platform (tanpa @)</div>
              <input
                type="text"
                value={igHandle}
                onChange={(e) => setIgHandle(e.target.value)}
                placeholder="Instagram: klienkopi.id"
                className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-pink-500/60 outline-none px-3 py-2 text-xs text-slate-100"
              />
              <input
                type="text"
                value={ttHandle}
                onChange={(e) => setTtHandle(e.target.value)}
                placeholder="TikTok: klien_kopi"
                className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-cyan-400/60 outline-none px-3 py-2 text-xs text-slate-100"
              />
              <input
                type="text"
                value={ytHandle}
                onChange={(e) => setYtHandle(e.target.value)}
                placeholder="YouTube: KlienKopiOfficial"
                className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-red-500/60 outline-none px-3 py-2 text-xs text-slate-100"
              />
            </div>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Catatan (opsional)"
              className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] outline-none px-3 py-2 text-xs text-slate-100"
            />
            <button
              type="submit"
              disabled={!alias.trim() || !displayName.trim()}
              className="droply-glow-btn w-full py-2.5 rounded-xl text-xs font-bold text-white disabled:opacity-40 cursor-pointer"
            >
              Simpan Alias Kontak
            </button>
          </form>

          <div className="xl:col-span-7 space-y-3">
            {mentionContacts.map((c) => {
              const token = `{{@${c.alias}}}`;
              return (
                <div key={c.id} className="droply-card p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-white">{c.displayName}</span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/[0.06] text-slate-300 border border-white/10">
                          {c.category}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void copySnippet(c.id, token)}
                        className="mt-1 inline-flex items-center gap-1 text-xs font-mono text-blue-300 hover:text-blue-200 cursor-pointer"
                      >
                        {token}
                        <Copy className="w-3 h-3" />
                        {copiedId === c.id && <span className="text-[10px] text-emerald-300">Tersalin</span>}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteContact(c.id)}
                      className="p-2 rounded-lg text-slate-500 hover:text-rose-300 hover:bg-rose-500/10 transition cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {(['instagram', 'tiktok', 'youtube'] as const).map((p) => {
                      const found = c.handles.find((h) => h.platform === p);
                      return (
                        <div
                          key={p}
                          className={`rounded-xl border px-3 py-2 flex items-center gap-2 text-xs ${
                            found
                              ? 'bg-[#111419] border-white/[0.08] text-slate-100'
                              : 'bg-amber-500/[0.06] border-amber-500/20 text-amber-200/80'
                          }`}
                        >
                          <span className={`p-1 rounded-md border ${platformBadgeClasses(p)}`}>
                            <PlatformIcon platform={p} className="w-3 h-3" />
                          </span>
                          <span className="truncate font-mono text-[11px]">
                            {found ? `@${found.handleWithoutAt}` : 'Belum diisi'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: HASHTAG ROTATION POOLS */}
      {tab === 'pools' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <form onSubmit={handleSubmitPool} className="xl:col-span-5 droply-card p-5 space-y-3.5">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Plus className="w-4 h-4 text-blue-400" />
              Buat Hashtag Rotation Pool
            </h2>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-300">Nama Pool</span>
              <input
                type="text"
                value={poolName}
                onChange={(e) => setPoolName(e.target.value)}
                placeholder="Contoh: Niche Kuliner Jakarta"
                className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] outline-none px-3 py-2 text-xs text-slate-100"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-300">Niche</span>
                <input
                  type="text"
                  value={poolNiche}
                  onChange={(e) => setPoolNiche(e.target.value)}
                  className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] outline-none px-3 py-2 text-xs text-slate-100"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-300">Ambil Acak (N)</span>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={poolPickCount}
                  onChange={(e) => setPoolPickCount(Number(e.target.value) || 1)}
                  className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] outline-none px-3 py-2 text-xs text-slate-100"
                />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-300">Daftar Hashtag (pisahkan spasi / koma)</span>
              <textarea
                rows={4}
                value={poolTagsInput}
                onChange={(e) => setPoolTagsInput(e.target.value)}
                placeholder="#kulinerjakarta #jktfoodies #makanenak #fyp #viral"
                className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] outline-none p-3 text-xs text-slate-100"
              />
            </label>
            <button
              type="submit"
              disabled={!poolName.trim() || !poolTagsInput.trim()}
              className="droply-glow-btn w-full py-2.5 rounded-xl text-xs font-bold text-white disabled:opacity-40 cursor-pointer"
            >
              Simpan Hashtag Pool
            </button>
          </form>

          <div className="xl:col-span-7 space-y-3">
            {hashtagPools.map((pool) => (
              <div key={pool.id} className="droply-card p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold text-white">{pool.name}</h3>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/25">
                        Rotasi {pool.pickCount} dari {pool.tags.length} tag
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">Niche: {pool.niche}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeletePool(pool.id)}
                    className="p-2 rounded-lg text-slate-500 hover:text-rose-300 hover:bg-rose-500/10 transition cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {pool.tags.map((tag) => (
                    <span
                      key={tag}
                      className="text-[11px] px-2.5 py-0.5 rounded-full bg-[#4969EA]/15 text-blue-200 border border-[#4969EA]/25"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: COPY TEMPLATES PRO */}
      {tab === 'templates' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <form onSubmit={handleSubmitTemplate} className="xl:col-span-5 droply-card p-5 space-y-3.5">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Plus className="w-4 h-4 text-blue-400" />
              Buat Copy Template Pro
            </h2>
            <input
              type="text"
              value={tplName}
              onChange={(e) => setTplName(e.target.value)}
              placeholder="Nama Template (mis: Launch Produk Spintax)"
              className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] outline-none px-3 py-2 text-xs text-slate-100"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                value={tplCategory}
                onChange={(e) => setTplCategory(e.target.value)}
                placeholder="Kategori"
                className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] outline-none px-3 py-2 text-xs text-slate-100"
              />
              <select
                value={tplScope}
                onChange={(e) => setTplScope(e.target.value as 'all' | Platform)}
                className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] outline-none px-3 py-2 text-xs text-slate-100"
              >
                <option value="all">Semua Platform</option>
                <option value="instagram">Instagram</option>
                <option value="tiktok">TikTok</option>
                <option value="youtube">YouTube</option>
              </select>
            </div>
            <textarea
              rows={5}
              value={tplBody}
              onChange={(e) => setTplBody(e.target.value)}
              placeholder="{Halo|Hai} {{@klien_kopi}}! Cek {{judul}} hari {{hari}}..."
              className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] outline-none p-3 text-xs text-slate-100"
            />
            <input
              type="text"
              value={tplComment}
              onChange={(e) => setTplComment(e.target.value)}
              placeholder="Default First Comment (opsional)"
              className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] outline-none px-3 py-2 text-xs text-slate-100"
            />
            <button
              type="submit"
              disabled={!tplName.trim() || !tplBody.trim()}
              className="droply-glow-btn w-full py-2.5 rounded-xl text-xs font-bold text-white disabled:opacity-40 cursor-pointer"
            >
              Simpan Template Pro
            </button>
          </form>

          <div className="xl:col-span-7 space-y-3">
            {copyTemplates.map((tpl) => (
              <div key={tpl.id} className="droply-card p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold text-white">{tpl.name}</h3>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/[0.06] text-slate-300 border border-white/10 uppercase">
                        {tpl.platformScope}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 whitespace-pre-wrap mt-1.5 leading-relaxed">
                      {tpl.bodyTemplate}
                    </p>
                    {tpl.defaultFirstComment && (
                      <div className="mt-2 rounded-lg bg-[#111419] border border-white/[0.07] px-3 py-2 text-[11px] text-slate-400">
                        <span className="text-blue-300 font-semibold">First Comment:</span>{' '}
                        {tpl.defaultFirstComment}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteCopyTemplate(tpl.id)}
                    className="p-2 rounded-lg text-slate-500 hover:text-rose-300 hover:bg-rose-500/10 transition cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex items-center gap-2 pt-2 border-t border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => onUseCopyTemplate(tpl)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#4969EA]/20 text-blue-200 border border-[#4969EA]/40 hover:bg-[#4969EA]/30 transition cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Pakai di Composer Pro
                  </button>
                  <button
                    type="button"
                    onClick={() => void copySnippet(tpl.id, tpl.bodyTemplate)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-slate-300 border border-white/[0.08] transition cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {copiedId === tpl.id ? 'Tersalin!' : 'Salin'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
