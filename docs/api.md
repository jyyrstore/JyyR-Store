# API JYYR-STORE

API browser dan integrasi eksternal JYYR-STORE menggunakan route Express di `src/routes/`, controller di `src/controllers/`, validasi di `src/validators/`, lalu service dan repository untuk aturan bisnis serta data. Route adalah sumber kebenaran untuk path dan middleware; jangan menyalin daftar endpoint dari dokumen ini sebagai pengganti kode.

## Batas API

- Route `/api` melayani sesi dan profil, katalog dan pencarian produk, cart, checkout, pesanan, wallet/deposit, notifikasi, pesan/tiket, serta operasi Owner.
- Route `/api/payment/webhook/...` menerima callback provider pembayaran. Route webhook dipasang sebelum parser JSON agar signature dapat diverifikasi terhadap raw body.
- Route `/api/sprintpedia/...` menangani katalog dan pesanan supplier. Pemrosesan pembelian dikendalikan feature gate server-side.
- Halaman toko seperti `/`, `/store`, `/product/:slug`, `/checkout`, `/orders`, dan `/owner` dirender oleh route halaman dan bukan API JSON.

## Kontrak untuk perubahan

1. Validasi setiap input di server; harga, role, status pembayaran, kepemilikan, dan hak akses tidak dipercaya dari browser.
2. Gunakan envelope respons dan kode error yang sudah dipakai controller/API client. Jangan mengirim stack trace, kredensial, atau pesan mentah provider.
3. Operasi finansial dan retry memakai idempotency key yang terikat ke pengguna serta maksud transaksi.
4. Perubahan pembayaran hanya dilakukan setelah verifikasi provider dan repository menyimpan transisi secara atomik.
5. Perubahan route harus mencakup middleware autentikasi/otorisasi, rate limit, CSRF bila berlaku, serta tes kontrak di `tests/`.

Lihat `docs/payments.md`, `docs/orders.md`, `docs/webhooks.md`, dan `docs/authorization.md` untuk kontrak domain terkait.
