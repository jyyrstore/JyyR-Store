# Kontribusi ke JYYR-STORE

JYYR-STORE menggunakan CommonJS, Express, EJS, dan pemisahan modul backend yang dijelaskan di `architecture.md`. Gunakan nama file backend lowercase kebab-case dan pertahankan modul tetap fokus pada tanggung jawabnya.

## Alur perubahan

1. Telusuri route, service, repository, view, dan tes yang sudah ada untuk fitur terkait sebelum mengubah perilaku.
2. Tempatkan aturan bisnis di service, akses data di repository, validasi input di validator, dan adaptasi HTTP di controller.
3. Untuk perubahan perilaku, perbarui tes unit/integrasi/keamanan yang sesuai dan dokumentasikan kontrak API, konfigurasi, database, atau UI jika berubah.
4. Perubahan schema dibuat sebagai migration baru; jangan mengedit migration yang sudah diterapkan pada lingkungan bersama.
5. Jangan commit `.env`, kredensial, data produksi, atau dump berisi data pribadi.
6. Perubahan autentikasi, otorisasi, pembayaran, wallet, storage, webhook, upload, dan akses Owner perlu diperiksa dari sisi keamanan.

## Pemeriksaan lokal

Gunakan Node.js 24.x dan dependency lockfile repo. Jalankan `npm test`, `npm run lint`, `npm run build`, dan `npm run verify` sebelum mengajukan perubahan. Pemeriksaan database, storage, email, payment, atau integrasi live memerlukan kredensial lingkungan yang memang disediakan untuk tugas tersebut; laporkan bila tidak dijalankan.
