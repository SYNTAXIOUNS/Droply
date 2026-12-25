# Droply Windows x64 — uji koneksi YouTube

Instal `Droply_0.1.1_x64-setup.exe` dari artefak **Droply-Windows-x64** di GitHub Actions. Installer uji belum ditandatangani. Jalankan hanya file dari repo ini. Installer mendaftarkan protokol `droply://`; jangan langsung menjalankan executable internal dari folder build.

1. Pada Google Cloud, aktifkan **YouTube Data API v3**, lalu atur layar persetujuan OAuth. Untuk status Testing, tambahkan akun Google yang memiliki channel YouTube ke daftar test user.
2. Buat OAuth Client bertipe **Web application**. Masukkan `http://127.0.0.1:8787/auth/youtube/callback` sebagai Authorized redirect URI. Jangan memasukkan URL `droply://` ke Google Cloud.
3. Pada checkout branch `release/windows-pilot`, isi `apps/droply-server/.env` secara lokal; gunakan `.env.example` bila belum ada:

   ```dotenv
   NODE_ENV=development
   PORT=8787
   PUBLIC_BASE_URL=http://127.0.0.1:8787
   CORS_ORIGINS=http://tauri.localhost
   DROPLY_ENABLE_YOUTUBE_PILOT=true
   GOOGLE_CLIENT_ID=<OAuth client ID>
   GOOGLE_CLIENT_SECRET=<OAuth client secret>
   ```

4. Dari root repo dengan Node 22, jalankan `npm ci`, `npm run build:contracts`, lalu `npm run dev:server`. Biarkan terminal server terbuka. Tidak perlu menjalankan Vite untuk aplikasi yang sudah diinstal.
5. Di Droply, buka **Akun → Hubungkan YouTube**. Login di browser, klik **Buka Droply**, lalu izinkan browser membuka aplikasi. Nama channel dan pesan **Channel terhubung** harus muncul.

Jika tombol belum muncul, gunakan **Periksa lagi** setelah server hidup. Jika Google menampilkan `redirect_uri_mismatch`, bandingkan URI di atas karakter demi karakter. Jika akses ditolak, pastikan akun termasuk test user dan memberi izin YouTube. Jika browser tidak membuka aplikasi, pasang ulang dari `setup.exe`, lalu ulangi login dengan aplikasi tetap terbuka.

Build ini hanya menguji koneksi YouTube. Token Google hanya berada di memori server lokal. Menutup Droply menghapus sesi aplikasi. Tidak ada upload Windows, login Instagram/TikTok, maupun penyimpanan akun lintas restart. Jangan mengirim client secret melalui chat atau Git.

Untuk membangun ulang: `npm run build:windows` dengan Rust stable, Visual Studio C++ Build Tools, Windows SDK, dan WebView2.
