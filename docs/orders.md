# Pesanan JYYR-STORE

JYYR-STORE memiliki pesanan produk digital/layanan toko dan alur pesanan supplier Sprintpedia. Keduanya memakai status dan aturan fulfillment berbeda; perubahan satu domain tidak boleh diasumsikan berlaku pada domain lainnya.

## Produk digital

Checkout memeriksa cart, harga server, ketersediaan, metode pembayaran, dan kunci idempotency. Pembayaran gateway membuat pesanan lokal pending; callback valid mengonfirmasi pembayaran. Pembelian saldo Wallet memverifikasi debit ledger. Delivery hanya diberikan setelah entitlement aktif dan status produk/pembayaran memenuhi syarat. Konten produk privat disajikan melalui pemeriksaan akses dan signed URL berumur pendek.

## Layanan Sprintpedia

Alur supplier, feature gate, harga snapshot, pembayaran, reservasi, dan pemulihan timeout dijelaskan di `docs/sprintpedia-order-lifecycle.md`. Checkout supplier tetap mengikuti gate konfigurasi dan verifikasi yang dinyatakan di dokumen tersebut.

## Aturan umum

- Harga dan status ditentukan server, tidak diterima dari nilai UI.
- Retry checkout harus mengembalikan hasil transaksi yang sama dan tidak menggandakan debit, charge, atau pengiriman supplier.
- Perubahan status finansial memakai transaksi, lock atau compare-and-set yang sesuai, serta catatan audit.
- Pengembalian dana dan pembatalan harus memiliki bukti settlement yang sesuai; status gagal eksternal yang ambigu perlu rekonsiliasi.
