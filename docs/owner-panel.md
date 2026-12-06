# Panel Owner JYYR-STORE

Panel Owner adalah antarmuka administrasi Jyyr Store di bawah `/owner`. Akses seluruh route dan API Owner dibatasi middleware server-side; pengguna tidak dapat memperoleh akses hanya dengan mengubah tampilan atau request dari browser.

Panel menyediakan pengelolaan sesuai modul aplikasi, termasuk ringkasan dan analytics, katalog/produk/varian/konten, kategori, pesanan dan fulfillment, pengguna dan role, deposit serta Wallet, layanan, pesan/tiket, notifikasi, pengaturan situs, maintenance, storage, dan audit.

## Pedoman operasional

- Tampilkan data dan filter dari API Owner yang berotorisasi; jangan mengandalkan cache browser untuk keputusan akses atau finansial.
- Perubahan pembayaran, refund, role, dan pengaturan sensitif harus divalidasi di server serta dicatat pada audit log bila didukung domain.
- Aksi destruktif dan transisi status memerlukan konteks yang jelas dan umpan balik hasil.
- Konfigurasi rahasia dikelola melalui environment/platform secret, bukan form yang menyimpan secret ke client.

Route aplikasi didefinisikan di `src/routes/index.js`; logika HTTP berada di controller dan tampilan Owner berada di `views/owner/`. Rujuk `docs/authorization.md`, `docs/payments.md`, dan `SECURITY.md` untuk kontrol terkait.
