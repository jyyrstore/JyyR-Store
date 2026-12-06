# Peta Struktur JYYR-STORE

Peta ini menunjukkan lokasi implementasi utama di repository JYYR-STORE.

- `server.js`: bootstrap Express, pemasangan middleware dan route, serta lifecycle server.
- `src/routes/`: route halaman pelanggan, autentikasi, API, webhook, dan panel Owner.
- `src/controllers/`: adaptasi HTTP untuk halaman dan API.
- `src/services/`: aturan domain toko, checkout, pembayaran, delivery, support, dan integrasi provider.
- `src/repositories/`: operasi data PostgreSQL/Supabase.
- `src/validators/`: validasi input.
- `src/config/`, `src/middleware/`, `src/utils/`: konfigurasi, kontrol request, dan helper bersama.
- `src/templates/email/`: template email aplikasi.
- `views/`: shell EJS, partial, halaman toko/pelanggan, dan halaman Owner.
- `public/css/`: token tema, layout, komponen, navigasi, halaman, toko, animasi, dan responsivitas.
- `public/js/`: API client browser dan interaksi navigasi/halaman.
- `database/migrations/`: perubahan schema berurutan; `policies/`, `functions/`, `triggers/`, dan `seeds/` berisi objek serta data database.
- `scripts/`: pemeriksaan build/proyek, migrasi, seed, dan verifikasi konfigurasi/integrasi.
- `tests/unit/`, `tests/integration/`, `tests/security/`: validasi perilaku modul, kontrak lintas modul, dan kontrol keamanan.
- `docs/`: panduan operasional dan kontrak fitur JYYR-STORE.

Struktur direktori dapat berkembang. File dan konfigurasi yang ada di repository merupakan sumber kebenaran bila peta ini tertinggal.
