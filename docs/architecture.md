# Arsitektur JYYR-STORE

JYYR-STORE adalah aplikasi toko produk digital dan layanan online berbasis Node.js 24, Express, EJS, serta PostgreSQL/Supabase. Aplikasi menyajikan toko pelanggan dan panel Owner dalam satu server.

## Alur request

`server.js` menyiapkan konfigurasi dan middleware, lalu memasang route. Route menghubungkan path, middleware, dan controller. Controller menerjemahkan HTTP ke service; validator membatasi bentuk input; service menjalankan aturan domain dan integrasi; repository mengelola akses database. Template EJS berada di `views/`, aset browser di `public/`, dan perubahan skema di `database/`.

## Batas modul

- `src/routes/`: definisi route dan middleware, tanpa aturan bisnis.
- `src/controllers/`: adaptasi request/response HTTP.
- `src/services/`: aturan produk, cart, checkout, pembayaran, delivery, support, dan integrasi.
- `src/repositories/`: query serta perubahan data yang terikat transaksi.
- `src/validators/`: validasi input API dan form.
- `src/config/`, `src/middleware/`, `src/utils/`: konfigurasi, kontrol lintas fitur, dan helper bersama.
- `database/migrations/`, `policies/`, `functions/`, `triggers/`, `seeds/`: kontrak dan objek database.
- `tests/unit/`, `tests/integration/`, `tests/security/`: cakupan pemeriksaan otomatis.

## Prinsip perubahan

Pertahankan arah ketergantungan route → controller → service → repository. Untuk proses uang, gunakan transaksi database, lock/idempotency sesuai domain, dan audit event. Integrasi eksternal tidak boleh melewati service/provider adapter. Tes dan dokumentasi harus mengikuti perubahan kontrak.
