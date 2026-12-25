# Droply — Roadmap Arsitektur Hybrid & Integrasi ClassAI

Dokumen ini menjadi panduan bertahap untuk mengubah **Droply** menjadi aplikasi **hybrid 1 codebase** yang berjalan di:
- **Web / PWA** (Chrome, Safari, Edge — installable di HP & desktop)
- **Windows & macOS** (Tauri v2 native `.exe`/`.msi` & `.dmg`)
- **Handphone (Android & iOS)** (PWA installable + Tauri v2 Mobile `.apk`/`.aab`/`.ipa`)
- **AI Engine**: **ClassAI Router** (`https://router.classai.id/v1`) melalui proxy aman di `droply-server`

---

## Arsitektur Besar (1 Codebase, 4 Target Platform)

```text
                       ┌────────────────────────────┐
                       │    packages/contracts      │
                       │  (Types, Specs, AI Schema) │
                       └──────────────┬─────────────┘
                                      │
          ┌───────────────────────────┴───────────────────────────┐
          ▼                                                       ▼
┌──────────────────────────────────┐                   ┌──────────────────────────┐
│     apps/droply-desktop (UI)     │                   │   apps/droply-server     │
│  React 19 + Vite + Tailwind v4   │◄──── HTTPS ──────►│   Hono + Node.js + Zod   │
│                                  │  (OAuth, License, │                          │
│  • Web / PWA (dist + sw.js)      │   ClassAI Proxy)  │  • OAuth PKCE Proxy      │
│  • Windows (Tauri v2)            │                   │  • License Verification  │
│  • macOS (Tauri v2)              │                   │  • ClassAI AI Proxy      │
│  • Android & iOS (Tauri v2 Mob.) │                   │    (/ai/status,          │
└─────────────────┬────────────────┘                   │     /ai/captions,        │
                  │                                    │     /ai/rewrite)         │
                  │ Upload video langsung              └────────────┬─────────────┘
                  ▼                                                 │ Bearer sk_live_...
  IG Graph API / TikTok API / YouTube Data API v3        ClassAI Router API
```

### Prinsip Keamanan Utama
1. **`CLASSAI_API_KEY` tidak pernah ditaruh di frontend** (web/desktop/HP). Semua request AI melewati `droply-server`.
2. **Model di-whitelist** di server (`CLASSAI_ALLOWED_MODELS`) agar biaya kredit terkontrol dan pengguna tidak memanggil model mahal tanpa izin.
3. **Upload video tetap langsung dari perangkat ke API resmi** (tidak membebani bandwidth server).

---

## Rencana Bertahap

### ✅ Tahap 1 — Fondasi Hybrid & ClassAI AI Proxy (SELESAI)
- [x] Kontrak bersama `RuntimePlatform`, `RuntimeInfo`, dan skema `ClassAI` di `packages/contracts/src/index.ts`
- [x] Modul proxy ClassAI (`apps/droply-server/src/ai.ts`) menggunakan endpoint OpenAI-compatible `https://router.classai.id/v1/chat/completions`
- [x] Endpoint backend: `GET /ai/status`, `POST /ai/captions`, `POST /ai/rewrite` + rate limit + timeout + JSON parser aman
- [x] Konfigurasi `.env.example` dengan model hemat default (`deepseek-v4.1-flash`) dan opsi `qwen3.7-plus`, `glm-5.3-flash`, `claude-haiku-4.5`, `gpt-5.6-luna`, `claude-sonnet-5.5`
- [x] Runtime detector (`src/lib/platform.ts`) untuk `web | windows | macos | android | ios`
- [x] PWA support: `manifest.webmanifest`, icon SVG, `sw.js`, meta safe-area (`viewport-fit=cover`)
- [x] Navigasi responsif: sidebar di desktop/tablet + bottom navigation bar di HP
- [x] **AI Caption Studio** di dalam halaman Composer (Generate ide caption/hook/hashtag/judul YT & Rewrite berdasarkan tone)
- [x] Unit & integration tests di `apps/droply-server/src/server.test.ts`

### ⏳ Tahap 2 — OAuth Multi-Platform (Web Callback + Deep Link) & Persistence SQLite
- Tambahkan mode `web_callback` di `droply-server` untuk Web/PWA (selain `deep_link` dan `loopback` untuk desktop/mobile).
- Sambungkan `db.ts` ke `tauri-plugin-sql` (SQLite) saat berjalan di Windows/macOS/Android/iOS, dan IndexedDB saat berjalan di Web/PWA (kapasitas lebih besar dari `localStorage`).
- Integrasikan handler `deep-link` (`droply://auth/callback`) + penyimpanan token aman (OS Keychain via Rust command).

### ⏳ Tahap 3 — Upload Engine Asli & Validasi Video Nyata
- Aktifkan uploader nyata untuk YouTube Data API v3 (`videos.insert` resumable), Instagram Reels (`media_type=REELS`), dan TikTok (`FILE_UPLOAD` Inbox Draft / Direct Post).
- Implementasi queue retry dengan exponential backoff & deteksi status remote untuk mencegah duplikasi postingan.
- Opsional: tombol "Generate Hook / Narasi Suara / Thumbnail" menggunakan endpoint media ClassAI Router (`speak` / `generate_image`).

### ⏳ Tahap 4 — Packaging Desktop (Windows & macOS) & Mobile (Android & iOS)
- Install `@tauri-apps/cli` + setup ikon multi-resolusi (`tauri icon`).
- **Windows**: `npx tauri build` (`.exe` / `.msi`).
- **macOS**: `npx tauri build --target universal-apple-darwin` (`.dmg`, butuh Mac/GitHub Actions macOS runner).
- **Android**: `npx tauri android init` → `npx tauri android build` (`.apk`/`.aab`, butuh Android Studio SDK + NDK).
- **iOS**: `npx tauri ios init` → `npx tauri ios build` (`.ipa`, butuh macOS + Xcode).
- **Web/PWA**: `npm run build:desktop` → deploy folder `apps/droply-desktop/dist` ke Vercel / Cloudflare Pages / Netlify (wajib HTTPS agar PWA installable).

### ⏳ Tahap 5 — Deploy Server, Proteksi AI & Rilis Produksi
- Deploy `droply-server` ke VPS / ClassAI App Hosting dengan HTTPS.
- Ganti storage JSON lokal ke PostgreSQL / SQLite server.
- Tambahkan autentikasi berbasis **license lease token / session token** pada endpoint `/ai/*` supaya kredit ClassAI hanya bisa dipakai oleh pengguna Droply yang sah (+ kuota harian per lisensi).
- Siapkan CI/CD GitHub Actions untuk build otomatis Web, Windows, macOS, dan Android.

---

## Cara Mengaktifkan ClassAI di Tahap 1 (Lokal)

1. Salin `apps/droply-server/.env.example` menjadi `apps/droply-server/.env`.
2. Isi `CLASSAI_API_KEY=sk_live_...` dari dashboard `https://router.classai.id/dashboard/api-keys`.
3. Jalankan backend & frontend:
   ```bash
   npm run dev:server
   npm run dev:desktop
   ```
4. Buka `http://localhost:5173` (atau buka dari HP pada jaringan Wi-Fi yang sama untuk menguji tampilan mobile), klik tombol **AI Caption** di halaman **Composer**.
