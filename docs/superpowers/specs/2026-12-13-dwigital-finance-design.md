# Keuangan Dwigital — Design

## Intent

Tambahkan halaman **Keuangan Dwigital** di Owner Panel JYYR-STORE. Owner dapat melihat saldo akun Dwigital secara live dan membuat deposit saldo Dwigital melalui QRIS tanpa meninggalkan panel. Saldo provider, bukan saldo customer JYYR, yang diisi.

## Goals

- Tampilkan saldo, tier, batas harian, pemakaian harian, dan lingkungan API dari `GET /api/v1/balance`.
- Buat deposit live melalui `POST /api/v1/deposits` dengan nilai deposit Rp10.000–Rp2.000.000. Biaya dan total QRIS ditampilkan terpisah dari respons provider.
- Tampilkan reference, nilai deposit, bonus, biaya pembayar, total yang dibayar, masa berlaku, serta tautan checkout/QR yang dikembalikan Dwigital.
- Catat deposit lokal dan perbarui status dari webhook `deposit.updated`; gunakan `GET /api/v1/deposits/{ref}` sebagai refresh/reconciliation cadangan.
- Setelah status `paid`, muat ulang saldo live.
- Lindungi halaman dan semua endpoint mutasi dengan autentikasi Owner, CSRF, validasi server, rate limit, dan idempotensi lokal.

## Non-goals

- Mengisi saldo customer Wallet JYYR atau memproses pembayaran customer.
- Menjalankan top up otomatis atau menjadwalkan deposit.
- Mengubah kontrak database Dwigital atau memanggil endpoint live selama test/build.
- Menambahkan layanan QR eksternal; gunakan `checkout_url` dan/atau `qr_string` dari Dwigital.

## Anti-goals

- Jangan menaruh API key Dwigital di HTML/browser atau log.
- Jangan otomatis mengirim ulang `POST /deposits` jika hasil request tidak diketahui. Dokumentasi API tidak menjanjikan idempotensi untuk endpoint ini.
- Jangan menampilkan status deposit sebagai `paid` hanya karena redirect kembali dari checkout; status harus datang dari webhook terverifikasi atau pemeriksaan status API.

## Constraints and current state

- Aplikasi memakai Express, EJS, PostgreSQL, dan struktur Owner Panel `/owner/*`.
- Owner page/API sudah memakai middleware `requireAuth` + `requireOwner`.
- Dwigital API client saat ini hanya mendukung katalog dan pesanan; request helper sudah menjaga API key di server.
- Endpoint webhook Dwigital memverifikasi HMAC `X-Dwigital-Signature`, tetapi pemroses saat ini hanya menangani `order.updated`; event `deposit.updated` perlu jalur pencatatan tersendiri.
- API deposit mengembalikan `ref_id`, status, amount, bonus, fee, `total_amount`, `checkout_url`, `qr_string`, dan expiry. Status deposit dapat dibaca lewat endpoint per-reference.
- Endpoint deposit hanya untuk key Production; UI dan server harus memastikan tidak membuat top up ketika kredensial/environment tidak live.

## Approaches considered

1. **Saldo + deposit tanpa ledger lokal.** Membaca saldo live, membuat QRIS, lalu mengecek status dari response saat halaman tetap terbuka. Implementasi lebih kecil, tetapi reference/status mudah hilang setelah reload dan callback tidak tercatat.
2. **Saldo + ledger deposit lokal + webhook + status-check fallback (dipilih).** Setiap upaya memiliki local idempotency key dan reference provider unik setelah tersedia. Webhook diverifikasi, dide-duplikasi, dan mengubah status secara idempotent; Owner dapat membuka kembali deposit dan refresh status. Dipilih agar riwayat finansial dan timeout dapat ditangani dengan aman.

## Design

- Tambah item nav Owner **Keuangan Dwigital** dan route page `/owner/dwigital-finance`.
- Tambah Dwigital client methods untuk balance, create deposit, dan read deposit status. Semua pemanggilan terjadi di backend dengan `DWIGITAL_API_KEY`.
- Tambah repository/service khusus saldo dan deposit Dwigital serta migration untuk tabel deposit lokal dan event dedup. Simpan nominal, status, reference, timestamps, owner pembuat, idempotency key, dan payload checkout/QR yang diperlukan agar Owner dapat melanjutkan pembayaran; batasi aksesnya lewat Owner API dan jangan log payload mentah.
- Tambah Owner API untuk membaca saldo+deposit terbaru, membuat deposit, dan refresh status deposit. Mutasi hanya menerima nominal integer dalam batas API dan local idempotency key. Kunci idempotensi mengembalikan deposit yang sama untuk retry browser.
- Saat membuat deposit, simpan placeholder lokal sebelum request provider. Jika hasil provider definitif, simpan reference dan detail checkout. Jika timeout/response ambigu tanpa reference, tandai `unknown`, tampilkan instruksi rekonsiliasi, dan jangan otomatis memanggil `POST /deposits` lagi.
- Deposit berstatus `unknown` memblokir pembuatan deposit baru sampai Owner menyelesaikan rekonsiliasi manual di akun Dwigital. Jika ditemukan, Owner dapat memasukkan reference; server memeriksa `GET /deposits/{ref}` dan mencocokkan nominal sebelum menautkannya. Jika dipastikan tidak dibuat, Owner mengonfirmasi hasil pemeriksaan dengan alasan; simpan aktor/waktu/alasan sebelum membuka kembali pembuatan deposit.
- Perluas webhook Dwigital setelah HMAC diverifikasi: `deposit.updated` harus dicocokkan berdasarkan `ref_id`, environment, dan data deposit; simpan event key unik dan transisi status dengan lock/guard. Event duplikat mengembalikan 2xx tanpa side effect tambahan. Event deposit tidak masuk ke handler order.
- Simpan status provider `pending`, `paid`, `expired`, `failed`, atau `rejected`. Transisi idempotent tidak boleh menurunkan `paid` kembali ke status lain; webhook `paid` yang sah boleh menyelesaikan record yang sebelumnya masih pending/expired/failed.
- Halaman menampilkan saldo live, indikator environment/last refresh, form nominal, deposit aktif/riwayat terbaru, biaya dan total, serta tombol checkout/refresh status. Setelah status paid, refresh balance.
- Jika API tidak tersedia, halaman tetap bisa menampilkan riwayat lokal dengan pesan saldo live tidak dapat diambil.

## Verification

- Unit tests untuk client request (metode/path/body/authorization tidak bocor), validasi nominal, idempotensi deposit, hasil timeout tidak retry, deduplikasi webhook, dan status transitions.
- Route/security tests untuk Owner-only + CSRF dan validasi payload.
- Build/lint/tests lokal. Simulasikan respons API dan webhook; jangan membuat deposit live saat pengujian.

## Open implementation calls

- Reuse helper request dan pola Owner yang sudah ada.
- Gunakan `checkout_url` yang diberikan Dwigital untuk membuka halaman pembayaran; tampilkan `qr_string` agar mudah disalin/diteruskan tanpa layanan QR eksternal.
- Jangan menambahkan cron baru; status diperbarui oleh webhook dan pemeriksaan manual dari halaman.

## Reference

- [Dokumentasi API Reseller Dwigital](https://dwigital.id/dokumentasi-api)
