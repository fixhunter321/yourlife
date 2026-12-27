# YourLife

**Main Brand:** YourLife  
**Sub-Brand:**

- **YourCost** — pencatatan keuangan (pendapatan, pengeluaran, kategori, dan sisa uang)
- **YourChat AI** — asisten chatbot AI yang terintegrasi dalam satu sistem

## Ide Aplikasi

Ide aplikasi ini lahir dari penggabungan dua aplikasi yang berbeda, yaitu aplikasi pencatatan keuangan dan chatbot AI. Keduanya digabungkan menjadi satu sistem utuh agar kamu bisa mencatat keuangan sekaligus menggunakan bantuan AI dalam satu aplikasi yang sama.

## Cara Instalasi Web App (PWA)

Kamu bisa memasang **YourLife** langsung ke layar utama HP tanpa perlu mengunduh lewat Play Store atau App Store. Pastikan koneksi internetmu stabil saat pertama kali membuka aplikasi.

### Android (Google Chrome / Edge)

1. Buka alamat web **YourLife** di **Google Chrome** (atau browser Edge).
2. Tunggu hingga halaman selesai dimuat.
3. Pasang aplikasi dengan salah satu cara berikut:
   - Ketuk notifikasi **Install app** / **Tambahkan ke layar utama** jika muncul di bagian bawah layar.
   - Atau ketuk ikon **⋮ (tiga titik)** di pojok kanan atas → pilih **Install app** atau **Add to Home screen**.
4. Ketuk **Install** / **Add** untuk konfirmasi.
5. Ikon **YourLife** akan muncul di layar utama HP dan siap dibuka seperti aplikasi biasa.

### iOS / iPadOS (Safari)

1. Buka alamat web **YourLife** menggunakan browser **Safari**.
2. Ketuk tombol **Share** (ikon kotak dengan panah ke atas di bagian bawah/atas layar).
3. Gulir ke bawah, lalu pilih **Add to Home Screen** (**Tambah ke Layar Utama**).
4. Pastikan nama aplikasi tertulis **YourLife**, lalu ketuk **Add** (**Tambah**).
5. Ikon **YourLife** akan muncul di layar utama dan terbuka dalam tampilan layar penuh.

## Deployment

Deploy the `frontEnd` directory as the Vercel project root. Production routes,
the manifest, and the service worker are relative to that root; do not add a
`/frontEnd` URL prefix to deployed paths.

Set the backend Vercel environment variable `FRONTEND_ORIGINS` to the exact
frontend production origin, without a path (for example,
`https://your-production-domain`). Multiple origins may be comma-separated.
Keep `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`,
`GEMINI_API_KEY`, and `GEMINI_MODEL` in the backend deployment environment only.
Never commit `.env` files.

In Supabase Authentication URL Configuration, set the Site URL to the frontend
production origin and add the production `/index.html` URL and local Live Server
URL `http://127.0.0.1:5500/frontEnd/index.html` to the redirect allow list. Keep
the Supabase `/auth/v1/callback` URL as the authorized redirect URI in Google
Cloud's OAuth client.
