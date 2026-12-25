import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ExternalLink, Lock, Upload } from 'lucide-react';
import { createServerClient } from '../lib/serverClient';
import { cancelPilotLogin, disconnectPilot, exchangePilotCallback, finishPilotLogin, listenForWindowsPilot, MAX_PILOT_BYTES, startPilotLogin, submitPrivateVideo, type YouTubePilotSession } from '../lib/youtubePilot';

export function YouTubePilotPanel({ serverUrl, windows, onReturn }: { serverUrl: string; windows: boolean; onReturn: () => void }) {
  const [availability, setAvailability] = useState<'checking' | 'offline' | 'unconfigured' | 'ready'>('checking');
  const [waiting, setWaiting] = useState(false);
  const [listenerReady, setListenerReady] = useState(!windows);
  const [healthCheck, setHealthCheck] = useState(0);
  const ready = availability === 'ready' && listenerReady;
  const [session, setSession] = useState<YouTubePilotSession | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [videoId, setVideoId] = useState<string | null>(null);
  const [verifyStudio, setVerifyStudio] = useState(false);
  const inFlight = useRef(false);
  const didReadCallback = useRef(false);

  useEffect(() => {
    let current = true;
    setAvailability('checking');
    createServerClient(serverUrl).health()
      .then((health) => { if (current) setAvailability(health?.youtubePilot === true ? 'ready' : 'unconfigured'); })
      .catch(() => { if (current) setAvailability('offline'); });
    return () => { current = false; };
  }, [serverUrl, healthCheck]);

  useEffect(() => {
    if (!windows) return;
    let current = true;
    let stop: (() => void) | undefined;
    void listenForWindowsPilot((params) => {
      if (!current || inFlight.current) return;
      onReturn();
      setWaiting(false);
      setMessage('');
      inFlight.current = true;
      setBusy(true);
      void exchangePilotCallback(serverUrl, params).then((account) => {
        if (current) setSession(account);
      }).catch((err: unknown) => {
        if (current) setMessage(err instanceof Error ? err.message : 'Koneksi YouTube tidak berhasil.');
      }).finally(() => {
        inFlight.current = false;
        if (current) setBusy(false);
      });
    }).then((unlisten) => {
      if (!current) { unlisten(); return; }
      stop = unlisten;
      setListenerReady(true);
    }).catch(() => { if (current) setMessage('Droply tidak bisa menerima tautan Windows. Pasang ulang dari installer.'); });
    return () => { current = false; stop?.(); };
  }, [windows, onReturn, serverUrl]);

  useEffect(() => {
    if (windows || didReadCallback.current) return;
    didReadCallback.current = true;
    void finishPilotLogin(serverUrl).then(setSession).catch((err: unknown) => {
      setMessage(err instanceof Error ? err.message : 'Koneksi YouTube tidak berhasil.');
    });
  }, [serverUrl, windows]);

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || !session || inFlight.current || verifyStudio) return;
    if (session.expiresAt <= Date.now()) {
      setSession(null);
      setMessage('Sesi habis. Hubungkan kembali akun YouTube.');
      return;
    }
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const video = form.get('video');
    if (!(video instanceof File) || !video.size || video.size > MAX_PILOT_BYTES) {
      setMessage('Pilih file video berukuran maksimal 50 MB.');
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setMessage('');
    setVideoId(null);
    try {
      const result = await submitPrivateVideo(serverUrl, session, form);
      setVideoId(result.videoId);
      formElement.reset();
    } catch (err) {
      const text = err instanceof Error ? err.message : 'Upload gagal.';
      if (text.startsWith('Status upload belum pasti')) setVerifyStudio(true);
      setMessage(text);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function handleConnect() {
    if (!ready || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage('');
    try {
      await startPilotLogin(serverUrl, windows);
      if (windows) setWaiting(true);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Login Google tidak bisa dimulai.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function handleDisconnect() {
    if (!session || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try { await disconnectPilot(serverUrl, session); }
    catch { /* Drop the local session even if the server is offline. */ }
    finally { setSession(null); setBusy(false); inFlight.current = false; }
  }

  const field = 'block w-full rounded-lg border border-white/15 bg-[#111419] px-3 py-2 text-sm mt-1';
  return (
    <section className="droply-card p-5 space-y-4" aria-labelledby="youtube-pilot-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="youtube-pilot-title" className="text-base font-semibold text-white">{windows ? 'Koneksi akun YouTube' : 'Uji upload YouTube'}</h2>
          <p className="mt-1 text-sm text-slate-400">{windows ? 'Masuk lewat browser bawaan. Build Windows ini tidak mengunggah video.' : 'Satu video MP4 atau MOV, maksimal 50 MB. Video tidak tayang ke publik.'}</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-md border border-white/15 px-2 py-1 text-xs text-slate-300"><Lock size={14} /> {windows ? 'Uji koneksi' : 'Private'}</span>
      </div>
      {availability === 'checking' && <p role="status" className="text-sm text-slate-400">Memeriksa server lokal…</p>}
      {(availability === 'offline' || availability === 'unconfigured') && <div className="space-y-2 text-sm text-slate-400">
        <p role="status">{availability === 'offline' ? `Server lokal tidak dapat dijangkau di ${serverUrl}.` : 'Server berjalan, tetapi pilot atau konfigurasi OAuth belum siap. Periksa flag, kredensial, dan CORS_ORIGINS.'}</p>
        <button type="button" className="text-blue-300 underline" onClick={() => setHealthCheck((count) => count + 1)}>Periksa lagi</button>
      </div>}
      {ready && !session && !waiting && <button type="button" disabled={busy} className="droply-glow-btn rounded-lg px-4 py-2 text-sm font-semibold" onClick={() => void handleConnect()}>Hubungkan YouTube</button>}
      {waiting && <div className="space-y-2 text-sm text-slate-300">
        <p role="status">Selesaikan login Google di browser, lalu klik <strong>Buka Droply</strong>.</p>
        <button type="button" className="text-blue-300 underline" onClick={() => { cancelPilotLogin(); setWaiting(false); }}>Batalkan login</button>
      </div>}
      {ready && session && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 border-y border-white/10 py-3 text-sm">
            <span><strong>{session.channel.name}</strong> <span className="text-slate-400">{session.channel.handle}</span></span>
            <button type="button" disabled={busy} className="text-slate-300 underline underline-offset-4" onClick={() => void handleDisconnect()}>Putuskan sesi</button>
          </div>
          {windows ? <p role="status" className="text-sm text-emerald-200">Channel terhubung untuk sesi ini. Menutup aplikasi akan mengakhiri sesi di perangkat.</p> : <form className="space-y-3" onSubmit={(event) => void handleUpload(event)}>
            <fieldset disabled={busy} className="grid gap-3 text-sm sm:grid-cols-2">
              <label>Video<input required name="video" type="file" accept="video/mp4,video/quicktime,.mp4,.mov" className={field} /></label>
              <label>Judul<input required name="title" maxLength={100} className={field} /></label>
              <label className="sm:col-span-2">Deskripsi<textarea name="description" rows={3} maxLength={5000} className={field} /></label>
              <label>Audiens<select name="madeForKids" defaultValue="" required className={field}><option value="" disabled>Pilih audiens</option><option value="false">Tidak dibuat untuk anak-anak</option><option value="true">Dibuat untuk anak-anak</option></select></label>
              <label className="flex items-center gap-2 text-slate-300"><input type="checkbox" required /> Saya ingin mengirim video ini ke channel di atas sebagai Private.</label>
            </fieldset>
            {verifyStudio && <button type="button" className="block text-sm text-blue-300 underline" onClick={() => setVerifyStudio(false)}>Saya sudah memeriksa YouTube Studio</button>}
            <button type="submit" disabled={busy || verifyStudio} className="droply-glow-btn inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50"><Upload size={16} /> {busy ? 'Mengirim video…' : 'Unggah sebagai Private'}</button>
          </form>}
        </>
      )}
      {message && <p role="alert" className="text-sm text-amber-200">{message}</p>}
      {videoId && <p role="status" className="text-sm text-emerald-200">YouTube menerima video Private. <a className="inline-flex items-center gap-1 underline" href={`https://studio.youtube.com/video/${videoId}/edit`} target="_blank" rel="noopener noreferrer">Lihat di YouTube Studio <ExternalLink size={14} /></a></p>}
    </section>
  );
}
