# DESIGN.md JYYR-STORE

Dokumen ini menjelaskan sistem UI/UX yang digunakan JYYR-STORE. Nilai visual diambil dari token CSS dan pola antarmuka yang ada di `public/css/` dan `views/`.

## Arah desain

JYYR-STORE memakai antarmuka toko digital yang ringkas, jelas, dan berorientasi pada penyelesaian tugas: menemukan produk, memahami harga dan stok, membeli, lalu mengakses pesanan atau bantuan. Tampilan mengutamakan keterbacaan, permukaan yang terstruktur, status yang mudah dikenali, dan navigasi yang konsisten di desktop maupun ponsel.

Gaya visual menggunakan fondasi gelap bernuansa biru sebagai tema dasar stylesheet, dengan tema terang sebagai tema awal aplikasi ketika belum ada pilihan tersimpan. Pengguna dapat mengganti tema melalui kontrol tema di header. Antarmuka tidak bergantung pada aset atau tipografi Apple; identitas merek menggunakan font `JyyrBrand` dan stack sistem.

## Warna dan tema

Token utama didefinisikan di `public/css/variables.css`. Gunakan token CSS, bukan warna literal baru, untuk menjaga konsistensi.

| Peran | Tema gelap | Tema terang |
|---|---|---|
| Latar halaman | `#090F16` | `#F1F6FA` |
| Permukaan | `#181D24` | `#FCFCFC` |
| Permukaan terangkat | `#242930` | `#EBEBED` |
| Teks utama | `#F5F9FE` | `#000000` |
| Teks sekunder | `#9BA0A6` | `#6E6E73` |
| Batas | `#30353B` | `#D2D2D7` |
| Aksi utama / fokus | `#0071E3` | `#0071E3` |
| Aksen biru | `#2997FF` | `#0066CC` |
| Sukses | `#45C48A` | `#18794E` |
| Peringatan | `#E4AA52` | `#9A5700` |
| Kesalahan | `#EB6F73` | `#B42318` |

Status sukses, peringatan, kesalahan, dan informasi harus disertai teks atau ikon yang menjelaskan maknanya; jangan mengandalkan warna saja. Kontrol interaktif, permukaan kartu, dan latar halaman memakai token terpisah agar batas komponen tetap terlihat pada kedua tema.

## Tipografi

- Merek: `JyyrBrand`, lalu `Inter`, `ui-sans-serif`, `system-ui`, dan sans-serif sistem.
- Teks isi dan kontrol menggunakan ukuran yang nyaman dibaca serta hierarki heading yang jelas.
- Gunakan weight dan ukuran heading yang sudah didefinisikan komponen; hindari teks panjang dalam huruf kapital.
- Harga, jumlah, status pembayaran, stok, dan informasi pesanan harus mudah dipindai.

## Spasi, bentuk, dan kedalaman

Skala spasi tersedia sebagai `--space-1` sampai `--space-10` (4, 8, 12, 16, 20, 24, 32, 40, 48, dan 64 piksel). Gunakan skala ini untuk jarak antarkontrol, padding kartu, dan pemisah bagian.

Radius token: `--radius-xs` 6px, `--radius-sm` 8px, `--radius-md` 10px, `--radius-lg` 14px, dan `--radius-full` 999px. Kartu dan panel memakai radius sedang; chip dan kontrol kapsul dapat memakai radius penuh. Gunakan bayangan yang tersedia secara hemat; perbedaan warna permukaan dan border menjadi penanda hierarki utama.

Lebar konten maksimum menggunakan `--content: 1240px`. Header berukuran token `--header: 68px`; navigasi memakai `--nav: 64px`.

## Komponen dan pola UI

- **Header:** identitas toko, aksi akun, kontrol tema, dan tombol menu pada layar kecil.
- **Navigasi:** sidebar berkelompok untuk layar lebar; drawer dan navigasi bawah untuk perangkat mobile. Item aktif harus tampak jelas dan tetap memiliki label aksesibel.
- **Toko dan produk:** kartu produk mengutamakan gambar, nama, harga, kategori, dan ketersediaan. Pilihan varian menggunakan kontrol terstruktur, bukan input JSON. Informasi stok harus merefleksikan ketersediaan yang dapat dibeli.
- **Tombol:** tombol utama untuk aksi paling penting pada konteksnya; tombol sekunder dan ikon untuk aksi pendamping. Label aksi menyebutkan hasil yang akan terjadi.
- **Formulir:** label dan pesan validasi harus terlihat, pilihan dibuat eksplisit, dan input yang saling terkait dikelompokkan. Tampilkan status proses agar aksi tidak dikirim berulang.
- **Kartu dan panel:** gunakan permukaan tema dan border token. Kelompokkan informasi terkait, terutama ringkasan checkout, wallet, pesanan, dan panel Owner.
- **Status dan notifikasi:** gunakan badge, toast, dan status inline secara konsisten untuk hasil berhasil, gagal, tertunda, atau membutuhkan tindakan.
- **Dialog dan lembar aksi:** gunakan untuk konfirmasi atau aksi kontekstual, dengan fokus dan jalur penutupan yang dapat dipahami.
- **Ikon:** gunakan registry ikon bersama yang dipakai oleh template; jangan menambahkan ikon inline yang menduplikasi ikon terdaftar.
- **Owner Panel:** tabel, kartu, filter, dan formulir harus tetap mudah digunakan pada layar sempit; aksi destruktif memiliki affordance yang jelas.

## Responsif

CSS responsif berada di `public/css/responsive.css`; layout dasar dan komponen ada di `layout.css`, `components.css`, `navigation.css`, `store.css`, dan `pages.css`.

- Mulai dari layout yang dapat dipakai pada layar kecil, lalu tambah kolom dan ruang saat viewport tersedia.
- Hindari overflow horizontal pada halaman, tabel, kartu, dan formulir; tabel kompleks dapat menyajikan label baris yang membantu pemindaian mobile.
- Navigasi mobile menyediakan drawer dan bottom navigation sesuai konteks.
- Target sentuh harus cukup besar dan memiliki jarak; kontrol utama tidak boleh hanya dapat diakses dengan hover.
- Gambar produk harus mempertahankan rasio dan area fokus yang sesuai dengan komponen.

## Interaksi dan aksesibilitas

- Semua aksi dapat dijalankan dengan keyboard; urutan fokus mengikuti urutan baca.
- Fokus keyboard harus terlihat menggunakan token `--focus`.
- Tombol ikon memiliki nama aksesibel; ikon dekoratif disembunyikan dari pembaca layar.
- Gunakan elemen semantik, label form yang terhubung, heading berurutan, serta teks tautan yang menjelaskan tujuan.
- Berikan umpan balik saat aksi sedang berlangsung, berhasil, atau gagal. Cegah pengiriman ganda pada mutasi.
- Hormati pilihan tema pengguna dan preferensi gerakan yang dikurangi bila animasi digunakan.
- Pastikan kontras teks, kontrol, dan status tetap memadai pada tema terang dan gelap.

## Aturan implementasi

1. Periksa token di `public/css/variables.css` sebelum menambahkan warna, radius, atau nilai spasi baru.
2. Tempatkan aturan umum di stylesheet komponen yang sesuai dan aturan viewport di `responsive.css`.
3. Pertahankan pola dan bahasa visual yang sama pada halaman pelanggan dan Owner Panel.
4. Perubahan pola UI yang terlihat atau perilaku responsif harus menjaga kontrak antarmuka yang diuji di `tests/`.
5. Jadikan template dan stylesheet aplikasi sebagai sumber kebenaran implementasi; dokumen ini merangkum pola yang sedang digunakan.
