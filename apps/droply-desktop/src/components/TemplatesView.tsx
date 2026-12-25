import { useState } from 'react';
import { Copy, Hash, Plus, Send, Trash2 } from 'lucide-react';
import type { TemplateRecord } from '@droply/contracts';

interface TemplatesViewProps {
  templates: TemplateRecord[];
  onCreateTemplate: (name: string, caption: string, hashtags: string[]) => void;
  onDeleteTemplate: (id: string) => void;
  onUseTemplate: (tpl: TemplateRecord) => void;
}

export function TemplatesView({
  templates,
  onCreateTemplate,
  onDeleteTemplate,
  onUseTemplate
}: TemplatesViewProps) {
  const [name, setName] = useState('');
  const [caption, setCaption] = useState('');
  const [hashtagInput, setHashtagInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !caption.trim()) return;
    const hashtags = hashtagInput
      .split(/[\s,]+/)
      .map((t) => t.trim())
      .filter(Boolean)
      .map((t) => (t.startsWith('#') ? t : `#${t}`));
    onCreateTemplate(name.trim(), caption.trim(), hashtags);
    setName('');
    setCaption('');
    setHashtagInput('');
  };

  const handleCopy = async (tpl: TemplateRecord) => {
    const text = [tpl.caption, tpl.hashtags.join(' ')].filter(Boolean).join('\n\n');
    await navigator.clipboard.writeText(text).catch(() => {});
    setCopiedId(tpl.id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-display text-2xl font-extrabold text-white tracking-tight">Templates</h1>
        <p className="text-sm text-slate-400 mt-1">
          Simpan preset caption & hashtag favorit biar bikin postingan harian makin sat-set.
        </p>
      </header>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleSubmit} className="xl:col-span-5 droply-card p-5 space-y-4">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Plus className="w-4 h-4 text-blue-400" />
            Buat Template Baru
          </h2>
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Nama Template
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Review Gadget Singkat"
              className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] outline-none px-3.5 py-2.5 text-sm text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Isi Caption
            </label>
            <textarea
              rows={4}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Tulis hook & call-to-action yang sering kamu pakai..."
              className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] outline-none p-3.5 text-sm text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Hashtag (pisahkan spasi atau koma)
            </label>
            <input
              type="text"
              value={hashtagInput}
              onChange={(e) => setHashtagInput(e.target.value)}
              placeholder="#reviewgadget #fyp #shorts"
              className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] outline-none px-3.5 py-2.5 text-xs text-slate-100"
            />
          </div>
          <button
            type="submit"
            disabled={!name.trim() || !caption.trim()}
            className="droply-glow-btn w-full py-2.5 rounded-xl text-xs font-bold text-white disabled:opacity-40 cursor-pointer"
          >
            Simpan Template
          </button>
        </form>

        <div className="xl:col-span-7 space-y-3">
          {templates.map((tpl) => (
            <div key={tpl.id} className="droply-card p-5 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-white">{tpl.name}</h3>
                  <p className="text-xs text-slate-300 mt-1 whitespace-pre-wrap leading-relaxed">
                    {tpl.caption}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteTemplate(tpl.id)}
                  className="p-2 rounded-lg text-slate-500 hover:text-rose-300 hover:bg-rose-500/10 transition cursor-pointer"
                  title="Hapus template"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              {tpl.hashtags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {tpl.hashtags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-0.5 text-[11px] px-2 py-0.5 rounded-full bg-[#4969EA]/15 text-blue-200 border border-[#4969EA]/25"
                    >
                      <Hash className="w-2.5 h-2.5" />
                      {tag.replace(/^#/, '')}
                    </span>
                  ))}
                </div>
              )}
              <div className="flex items-center gap-2 pt-2 border-t border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => onUseTemplate(tpl)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#4969EA]/20 text-blue-200 border border-[#4969EA]/40 hover:bg-[#4969EA]/30 transition cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  Pakai di Composer
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopy(tpl)}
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
    </div>
  );
}
