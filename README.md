# Droply

**Siapkan batch video pendek × akun Instagram, TikTok, dan YouTube dalam satu Composer. Uji alur tanpa kredensial menggunakan Dry-Run; publikasi live belum aktif.**

Dibangun sebagai monorepo dengan arsitektur:
- **`packages/contracts`** — Tipe TypeScript, aturan validasi video per platform, dan kontrak API bersama.
- **`apps/droply-desktop`** — Aplikasi desktop **Tauri v2 + React 19 + TypeScript + Tailwind CSS v4 + SQLite (`tauri-plugin-sql`)**.
- **`apps/droply-server`** — Backend **Node.js + Hono + TypeScript** untuk OAuth 2.0 Proxy (PKCE + AES-256-GCM handoff) dan validasi License Key (maksimal 2 perangkat per lisensi).

---

## Struktur Monorepo

```text
Droply/
├── packages/
│   ├── contracts/                    # Tipe bersama dan kontrak OAuth/lisensi/AI yang sudah dipakai
│   └── shared/                       # Skema Zod Pro, batas/capability platform, Copy Engine + tes
├── apps/
│   ├── droply-desktop/
│   │   ├── src/
│   │   │   ├── components/           # Sidebar, Composer, Queue & History, Accounts, Templates, Settings
│   │   │   ├── lib/
│   │   │   │   ├── db.ts             # Repository lokal (preview fallback; SQLite di Tauri)
│   │   │   │   ├── serverClient.ts   # PKCE S256 + client droply-server
│   │   │   │   ├── videoValidator.ts # Probe metadata & checklist kompatibilitas otomatis
│   │   │   │   ├── batchMatrix.ts    # Pre-flight & satu preview per pasangan video × akun
│   │   │   │   ├── batchRecords.ts   # Snapshot preview untuk draf dan antrean
│   │   │   │   ├── uploadEngine/     # Pool, retry, simulasi, kontrak & skeleton adapter resmi
│   │   │   │   └── uploaders/        # Implementasi awal; tidak dipanggil dari Composer Pro
│   │   │   ├── App.tsx
│   │   │   └── index.css             # Tema dark navy #0A0B1A + card #121428 + electric purple #7C3AED
│   │   └── src-tauri/                # Konfigurasi Tauri v2 & migrasi SQLite
│   │       ├── migrations/                  # 001_init.sql + 002_pro_v2.sql
│   │       ├── capabilities/default.json
│   │       ├── src/lib.rs
│   │       └── tauri.conf.json
│   └── droply-server/
│       ├── .env.example
│       └── src/
│           ├── app.ts                # Endpoint /health, /auth/:platform/*, /license/*
│           ├── config.ts
│           ├── crypto.ts             # PKCE S256, AES-256-GCM, HMAC-SHA256 lease token
│           ├── providers.ts          # Google, Meta, TikTok OAuth & refresh
│           ├── store.ts              # Transaksi OAuth, handoff one-time, lisensi atomik
│           └── server.test.ts        # Unit & integration tests
└── package.json
```

---

## Branch dan Rilis

- `staging`: demo untuk pratinjau dan simulasi antrean, tanpa OAuth atau publikasi live dari UI.
- `main`: rilis yang lolos review. GitHub Actions menjalankan tes dan build tanpa kredensial.
- `release/youtube-pilot`: uji upload YouTube Private via web lokal. Ikuti [panduan pilot web](docs/YOUTUBE_PILOT.md).
- `release/windows-pilot`: installer Windows x64 untuk uji koneksi YouTube. Ikuti [panduan Windows](docs/WINDOWS_PILOT.md).

## Cara Menjalankan

### 1. Install dependencies & build seluruh workspace
```bash
npm install
npm run build
```

### 2. Jalankan tes `droply-server`
```bash
npm run test:server
```

### 3. Jalankan `droply-server`
```bash
cp apps/droply-server/.env.example apps/droply-server/.env
npm run dev:server
```
Endpoint utama:
- `GET /health`
- `POST /auth/:platform/start` (`instagram` | `tiktok` | `youtube`)
- `GET /auth/:platform/callback`
- `POST /auth/:platform/exchange`
- `POST /auth/:platform/refresh`
- `POST /license/activate` *(key demo dev: `DROPLY-DEV-2026-0001`)*
- `POST /license/verify`
- `POST /license/deactivate`

### 4. Jalankan `droply-desktop` (Web Preview)
```bash
npm run dev:desktop
```
Buka `http://localhost:5173`. Untuk mencoba alur batch, gunakan akun demo yang sudah tersedia, pilih skenario **Simulasi 429** lalu klik **Tes Simulasi (Dry-Run)**. Video tidak wajib untuk simulasi, tetapi memasukkan dua video memungkinkan pemeriksaan `{{judul}}` (default nama file), `{{urutan_batch}}` (urutan video), override video × akun, dan cover per video. Di Queue Anda bisa menjeda target yang sedang antre maupun berjalan, lalu melanjutkan dari checkpoint byte simulasi. Retry manual mengulang target gagal dengan skenario Normal.

Dry-Run tidak memanggil API platform dan tidak menghasilkan tautan posting asli. Draf, antrean dan checkpoint masih disimpan di `localStorage`; repository SQLite native dan vault belum dihubungkan ke Composer. Upload massal di Composer tetap simulasi. Pilot YouTube lokal terpisah tersedia di halaman Akun sesuai [panduan pilot](docs/YOUTUBE_PILOT.md).

Jalankan `npm test` untuk tes Copy Engine, matriks, antrean dan server. `python docs/SQLITE_SMOKE.py` memeriksa SQLite baru dan upgrade v1 yang berisi data. Jika ada database native yang sudah menjalankan `002_pro_v2.sql` versi sebelumnya, jangan timpa riwayat migrasi produksi: verifikasi checksum dan siapkan migrasi lanjutan yang kompatibel sebelum rilis.

Smoke test UI opsional (setelah `npm run build:desktop`): `node --experimental-websocket docs/BROWSER_SMOKE.mjs "C:\Program Files\Google\Chrome\Application\chrome.exe"` pada Node 20. Tes ini menjalankan build di browser dengan profil terpisah, tanpa kredensial platform.

### 5. Build Native Windows / macOS dengan Tauri v2
Untuk mengkompilasi `.exe` / `.dmg` native, pastikan **Rust (`rustup` / `cargo`)** dan **MSVC Build Tools** (Windows) atau **Xcode Command Line Tools** (macOS) sudah terinstall, lalu tambahkan `@tauri-apps/cli` pada `apps/droply-desktop` dan jalankan `npx tauri dev` atau `npx tauri build`.

---

## Catatan Keamanan & API Platform

1. **OAuth 2.0 + PKCE dua hop**: Client Secret Meta/Google/TikTok hanya berada di `droply-server`. Callback provider masuk ke HTTPS server, lalu server mengalihkan ke `droply://auth/callback` (atau loopback `127.0.0.1`) membawa **kode handoff sekali pakai** — bukan token mentah.
2. **Token di Desktop**: Skema `001_init.sql` hanya menyimpan `credential_ref` (referensi OS Keychain), bukan access/refresh token plaintext.
3. **Instagram Reels**: Memerlukan akun Instagram Business/Creator yang terhubung ke Facebook Page (`instagram_content_publish`). Mode container `video_url` memerlukan URL HTTPS publik yang bisa di-fetch Meta; mode resumable memakai `rupload.facebook.com`.
4. **TikTok Content Posting API**: Mendukung `FILE_UPLOAD` chunked — `INBOX_DRAFT` (`video.upload`) untuk akun/app yang belum diaudit, serta Direct Post (`video.publish`) setelah lolos audit TikTok.
5. **YouTube Data API v3**: Memakai `videos.insert` (`uploadType=resumable`). Tidak ada endpoint upload khusus Shorts; klasifikasi Shorts dilakukan oleh YouTube berdasarkan rasio vertikal dan durasi.
6. **Bukan exactly-once publishing**: Bila koneksi terputus saat status ambigu, simpan `remote_id` dan cek status provider sebelum melakukan retry agar tidak terjadi duplikasi postingan.
