# Uji upload YouTube lokal

Branch `staging` tetap demo. Branch `release/youtube-pilot` menambahkan uji satu file MP4/MOV (maks. 50 MiB) ke channel YouTube sendiri. Video selalu **Private**, tanpa jadwal, komentar otomatis, atau retry otomatis. Pilot hanya tersedia di web dev lokal, bukan build produksi, aplikasi Tauri, atau Composer batch.

## Konfigurasi

1. Di Google Cloud, aktifkan **YouTube Data API v3**, konfigurasikan layar persetujuan, dan tambahkan akun Google yang punya channel YouTube sebagai test user jika aplikasi dalam status Testing.
2. Buat OAuth client bertipe **Web application**. Di Authorized redirect URIs, masukkan **`http://127.0.0.1:8787/auth/youtube/callback`**. URI harus identik dengan `PUBLIC_BASE_URL` ditambah `/auth/youtube/callback`.
3. Gunakan Node ≥20.19. Salin `.env.example` ke `.env` di `apps/droply-server` **hanya jika file belum ada**. Isi secara lokal:

   ```dotenv
   NODE_ENV=development
   PORT=8787
   PUBLIC_BASE_URL=http://127.0.0.1:8787
   CORS_ORIGINS=http://localhost:5173
   DROPLY_ENABLE_YOUTUBE_PILOT=true
   GOOGLE_CLIENT_ID=<client ID Google Cloud>
   GOOGLE_CLIENT_SECRET=<client secret Google Cloud>
   ```

   Jangan masukkan secret ke Git, chat, atau variabel `VITE_*`. Server pilot hanya bind ke `127.0.0.1`; jangan mengekspos port 8787 dengan tunnel atau reverse proxy.
4. Dari root repo jalankan `npm ci` dan `npm run build:contracts`. Buka dua terminal: `npm run dev:server` dan `npm run dev:desktop`. Di `http://localhost:5173`, set **Server URL** di Pengaturan ke `http://127.0.0.1:8787`.
5. Di **Akun**, klik **Hubungkan YouTube**, pilih channel yang benar, lalu pilih satu file dan audiens. Centang konfirmasi dan klik **Unggah sebagai Private**. Buka YouTube Studio untuk memeriksa pemrosesan dan privasi. Kalau respons upload putus, periksa Studio sebelum mengirim ulang.

Token provider dan sesi upload hanya ada di memori server. Browser menyimpan state dan verifier sementara untuk menyelesaikan redirect di tab yang sama, lalu menghapusnya; ID sesi upload hanya disimpan di memori tab. Reload memerlukan login ulang. Keberhasilan menerima ID tidak berarti pemrosesan YouTube sudah selesai atau formatnya sudah diklasifikasikan Shorts.

## Sebelum merge untuk produksi

- [ ] Konfirmasi upload sungguhan dari channel uji, termasuk visibilitas Private dan pembatalan login.
- [ ] Tentukan penyimpanan kredensial dan database native, serta recovery upload lintas restart.
- [ ] Verifikasi syarat izin dan audit provider; Instagram (akun profesional + izin Meta) dan TikTok (Inbox Draft / audit Direct Post) masih simulasi.
- [ ] Pasang proteksi branch `main`, wajibkan workflow Verify Droply dan review PR. Jangan mengaktifkan flag pilot di deployment produksi.
