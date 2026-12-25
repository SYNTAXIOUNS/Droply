import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Loader2,
  Sparkles,
  Wand2,
  X
} from 'lucide-react';
import {
  PLATFORM_SPECS,
  type AiCaptionResponse,
  type AiLanguage,
  type AiModelOption,
  type AiTone,
  type Platform
} from '@droply/contracts';
import { createServerClient } from '../lib/serverClient';
import { PlatformIcon } from './PlatformIcon';

const TONE_OPTIONS: Array<{ id: AiTone; label: string; desc: string }> = [
  { id: 'santai', label: 'Santai', desc: 'Gen-Z & ringan' },
  { id: 'edukatif', label: 'Edukatif', desc: 'Save-worthy' },
  { id: 'storytelling', label: 'Story', desc: 'Emosional' },
  { id: 'soft_sell', label: 'Soft-Sell', desc: 'Natural & CTA' },
  { id: 'profesional', label: 'Pro', desc: 'Brand & B2B' }
];

interface AiCaptionStudioProps {
  open: boolean;
  onClose: () => void;
  serverUrl: string;
  selectedPlatforms: Platform[];
  preferredModel?: string;
  currentCaption: string;
  videoFileName?: string;
  durationSec?: number;
  onApplyMaster: (caption: string) => void;
  onApplyPerPlatform: (result: AiCaptionResponse) => void;
  onChangePreferredModel?: (model: string) => void;
}

export function AiCaptionStudio({
  open,
  onClose,
  serverUrl,
  selectedPlatforms,
  preferredModel,
  currentCaption,
  videoFileName,
  durationSec,
  onApplyMaster,
  onApplyPerPlatform,
  onChangePreferredModel
}: AiCaptionStudioProps) {
  const [mode, setMode] = useState<'generate' | 'rewrite'>('generate');
  const [topic, setTopic] = useState('');
  const [niche, setNiche] = useState('');
  const [cta, setCta] = useState('');
  const [rewriteText, setRewriteText] = useState(currentCaption);
  const [tone, setTone] = useState<AiTone>('santai');
  const [language, setLanguage] = useState<AiLanguage>('id');
  const [models, setModels] = useState<AiModelOption[]>([]);
  const [selectedModel, setSelectedModel] = useState(preferredModel || 'deepseek-v4.1-flash');
  const [aiEnabled, setAiEnabled] = useState<boolean | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AiCaptionResponse | null>(null);
  const [rewritten, setRewritten] = useState<{ text: string; hashtags: string[] } | null>(null);
  const [appliedHook, setAppliedHook] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setRewriteText(currentCaption);
    setError(null);
    let cancelled = false;
    createServerClient(serverUrl)
      .getAiStatus()
      .then((res) => {
        if (cancelled) return;
        setAiEnabled(res.enabled);
        setModels(res.models);
        setStatusError(null);
        if (
          res.models.length > 0 &&
          !res.models.some((m) => m.id === (preferredModel || selectedModel))
        ) {
          setSelectedModel(res.defaultModel);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setAiEnabled(false);
        setStatusError(
          err instanceof Error
            ? `Server tidak terjangkau (${err.message}). Pastikan droply-server aktif.`
            : 'Gagal mengecek status ClassAI di server.'
        );
      });
    return () => {
      cancelled = true;
    };
  }, [open, serverUrl]);

  if (!open) return null;

  const handleModelChange = (nextModel: string) => {
    setSelectedModel(nextModel);
    onChangePreferredModel?.(nextModel);
  };

  const handleGenerate = async () => {
    if (topic.trim().length < 3) {
      setError('Ceritakan singkat isi videomu (minimal 3 karakter).');
      return;
    }
    setLoading(true);
    setError(null);
    setResult(null);
    setAppliedHook(null);
    try {
      const res = await createServerClient(serverUrl).generateAiCaptions({
        topic: topic.trim(),
        platforms: selectedPlatforms.length > 0 ? selectedPlatforms : ['instagram', 'tiktok', 'youtube'],
        tone,
        language,
        niche: niche.trim() || undefined,
        callToAction: cta.trim() || undefined,
        videoFileName,
        durationSec,
        model: selectedModel
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat caption dengan ClassAI.');
    } finally {
      setLoading(false);
    }
  };

  const handleRewrite = async () => {
    if (rewriteText.trim().length < 3) {
      setError('Masukkan caption yang ingin diperbaiki terlebih dahulu.');
      return;
    }
    setLoading(true);
    setError(null);
    setRewritten(null);
    try {
      const res = await createServerClient(serverUrl).rewriteAiCaption({
        text: rewriteText.trim(),
        tone,
        language,
        model: selectedModel
      });
      setRewritten({ text: res.rewritten, hashtags: res.hashtags });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menulis ulang caption.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/70 backdrop-blur-sm p-0 md:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="ClassAI Caption Studio"
    >
      <div className="w-full md:max-w-2xl max-h-[92vh] flex flex-col rounded-t-3xl md:rounded-2xl bg-[#101228] border border-white/15 shadow-[0_25px_80px_rgba(0,0,0,0.65)] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08] bg-[#141731]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#8B5CF6] to-[#4F46E5] flex items-center justify-center">
              <Sparkles className="w-4.5 h-4.5 text-white" />
            </div>
            <div>
              <h2 className="font-display text-sm font-extrabold text-white">
                AI Caption Studio
              </h2>
              <p className="text-[11px] text-slate-400">
                Didukung ClassAI Router • Aman via droply-server
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] flex items-center justify-center text-slate-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {aiEnabled === false && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3.5 text-xs text-amber-200 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
              <div className="space-y-1">
                <div className="font-semibold text-amber-100">
                  ClassAI belum aktif di server
                </div>
                <p className="leading-relaxed text-amber-200/90">
                  {statusError ??
                    'Tambahkan CLASSAI_API_KEY pada apps/droply-server/.env lalu restart droply-server. API key tidak pernah disimpan di aplikasi web/HP/desktop.'}
                </p>
              </div>
            </div>
          )}

          {/* Switch Mode */}
          <div className="flex gap-1.5 p-1 rounded-xl bg-[#111419] border border-white/[0.08]">
            <button
              type="button"
              onClick={() => {
                setMode('generate');
                setError(null);
              }}
              className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                mode === 'generate'
                  ? 'bg-[#4969EA] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Buat dari Ide
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('rewrite');
                setError(null);
              }}
              className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                mode === 'rewrite'
                  ? 'bg-[#4969EA] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Wand2 className="w-3.5 h-3.5" />
              Rapikan Caption
            </button>
          </div>

          {mode === 'generate' ? (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Topik / isi video singkat
                </label>
                <textarea
                  rows={3}
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="Contoh: Tutorial bikin kopi susu gula aren enak cuma pakai 3 bahan di kosan..."
                  className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] outline-none p-3 text-sm text-slate-100 placeholder:text-slate-500"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-slate-400">Niche (opsional)</span>
                  <input
                    type="text"
                    value={niche}
                    onChange={(e) => setNiche(e.target.value)}
                    placeholder="Kuliner / Tech / UMKM / Edukasi"
                    className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] outline-none px-3 py-2 text-xs text-slate-100"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-slate-400">CTA (opsional)</span>
                  <input
                    type="text"
                    value={cta}
                    onChange={(e) => setCta(e.target.value)}
                    placeholder="Cek link di bio / komen mau resep"
                    className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] outline-none px-3 py-2 text-xs text-slate-100"
                  />
                </label>
              </div>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Caption yang ingin dipoles
              </label>
              <textarea
                rows={4}
                value={rewriteText}
                onChange={(e) => setRewriteText(e.target.value)}
                placeholder="Tempel draf caption kamu di sini..."
                className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] outline-none p-3 text-sm text-slate-100 placeholder:text-slate-500"
              />
            </div>
          )}

          {/* Tone & Model */}
          <div className="space-y-3">
            <div>
              <span className="block text-[11px] font-semibold text-slate-400 mb-1.5">
                Gaya Bahasa (Tone)
              </span>
              <div className="flex flex-wrap gap-1.5">
                {TONE_OPTIONS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTone(t.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
                      tone === t.id
                        ? 'bg-[#4969EA]/25 border-[#4969EA] text-white'
                        : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-slate-200'
                    }`}
                    title={t.desc}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="sm:col-span-2 block space-y-1">
                <span className="text-[11px] font-semibold text-slate-400">Model ClassAI</span>
                <select
                  value={selectedModel}
                  onChange={(e) => handleModelChange(e.target.value)}
                  className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] outline-none px-3 py-2 text-xs text-slate-100"
                >
                  {(models.length > 0
                    ? models
                    : [
                        { id: 'deepseek-v4.1-flash', label: 'DeepSeek V4.1 Flash', tier: 'hemat', bestFor: 'Default cepat & hemat' },
                        { id: 'qwen3.7-plus', label: 'Qwen 3.7 Plus', tier: 'hemat', bestFor: 'Paling hemat' },
                        { id: 'claude-sonnet-5.5', label: 'Claude Sonnet 5.5', tier: 'premium', bestFor: 'Copywriting terbaik' }
                      ]
                  ).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} ({m.tier}) — {m.bestFor}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-slate-400">Bahasa</span>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as AiLanguage)}
                  className="w-full rounded-xl bg-[#111419] border border-white/10 focus:border-[#4969EA] outline-none px-3 py-2 text-xs text-slate-100"
                >
                  <option value="id">Indonesia</option>
                  <option value="en">English</option>
                </select>
              </label>
            </div>
          </div>

          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {/* Hasil Generate */}
          {mode === 'generate' && result && (
            <div className="space-y-3 pt-2 border-t border-white/[0.08]">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-emerald-300 flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5" />
                  Hasil Siap Pakai ({result.model})
                </span>
                {result.usage?.totalTokens && (
                  <span className="text-[10px] text-slate-500">
                    {result.usage.totalTokens} tokens
                  </span>
                )}
              </div>

              <div className="rounded-xl bg-[#111419] border border-white/[0.08] p-3.5 space-y-2">
                <div className="text-[11px] font-semibold text-blue-300">Master Caption</div>
                <p className="text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">
                  {result.masterCaption}
                </p>
                {result.hashtags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {result.hashtags.map((tag) => (
                      <span
                        key={tag}
                        className="text-[10px] px-2 py-0.5 rounded-full bg-[#4969EA]/15 text-blue-200 border border-[#4969EA]/30"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {result.hooks.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-400">
                    Ide Hook 3 Detik Pertama (klik untuk pakai di awal)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {result.hooks.map((hook) => (
                      <button
                        key={hook}
                        type="button"
                        onClick={() => setAppliedHook(appliedHook === hook ? null : hook)}
                        className={`text-left text-[11px] px-2.5 py-1.5 rounded-lg border transition cursor-pointer ${
                          appliedHook === hook
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                            : 'bg-white/[0.03] border-white/10 text-slate-300 hover:border-blue-400/50'
                        }`}
                      >
                        “{hook}”
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {Object.keys(result.perPlatform).length > 0 && (
                <div className="grid grid-cols-1 gap-2">
                  {(['instagram', 'tiktok', 'youtube'] as Platform[]).map((p) => {
                    const entry = result.perPlatform[p];
                    if (!entry) return null;
                    return (
                      <div
                        key={p}
                        className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-3 text-xs space-y-1"
                      >
                        <div className="flex items-center gap-1.5 font-semibold text-slate-200">
                          <PlatformIcon platform={p} className="w-3.5 h-3.5 text-blue-300" />
                          {PLATFORM_SPECS[p].label}
                        </div>
                        {entry.title && (
                          <div className="text-[11px] text-amber-200 font-medium">
                            Judul: {entry.title}
                          </div>
                        )}
                        <p className="text-slate-300 leading-relaxed whitespace-pre-wrap">
                          {entry.caption}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const text = [
                      appliedHook ? `${appliedHook}\n` : '',
                      result.masterCaption,
                      result.hashtags.length ? `\n\n${result.hashtags.join(' ')}` : ''
                    ].join('');
                    onApplyMaster(text.trim());
                    onClose();
                  }}
                  className="flex-1 py-2.5 px-4 rounded-xl text-xs font-semibold bg-white/[0.07] hover:bg-white/[0.12] text-white border border-white/10 cursor-pointer"
                >
                  Pakai sebagai Master Caption
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onApplyPerPlatform(result);
                    onClose();
                  }}
                  className="flex-1 droply-glow-btn py-2.5 px-4 rounded-xl text-xs font-bold text-white cursor-pointer"
                >
                  Terapkan ke Semua Tab Platform
                </button>
              </div>
            </div>
          )}

          {/* Hasil Rewrite */}
          {mode === 'rewrite' && rewritten && (
            <div className="space-y-3 pt-2 border-t border-white/[0.08]">
              <div className="rounded-xl bg-[#111419] border border-white/[0.08] p-3.5 space-y-2">
                <div className="text-[11px] font-semibold text-emerald-300">Caption Hasil Rewrite</div>
                <p className="text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">
                  {rewritten.text}
                </p>
                {rewritten.hashtags.length > 0 && (
                  <p className="text-[11px] text-blue-300">{rewritten.hashtags.join(' ')}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  const full = [rewritten.text, rewritten.hashtags.join(' ')]
                    .filter(Boolean)
                    .join('\n\n');
                  onApplyMaster(full);
                  onClose();
                }}
                className="w-full droply-glow-btn py-2.5 px-4 rounded-xl text-xs font-bold text-white cursor-pointer"
              >
                Gunakan Caption Ini
              </button>
            </div>
          )}
        </div>

        {/* Footer Action */}
        <div className="safe-pb px-5 py-3.5 border-t border-white/[0.08] bg-[#141731] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-white/[0.06] cursor-pointer"
          >
            Tutup
          </button>
          <button
            type="button"
            disabled={loading || aiEnabled === false}
            onClick={() => void (mode === 'generate' ? handleGenerate() : handleRewrite())}
            className="droply-glow-btn inline-flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-bold text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Membuat...
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                {mode === 'generate' ? 'Generate dengan ClassAI' : 'Rewrite dengan ClassAI'}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
