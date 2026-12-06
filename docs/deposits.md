# Deposit dan Wallet JYYR-STORE

Deposit menambah saldo Wallet pelanggan hanya setelah pembayaran diverifikasi server. Deposit dan perubahan saldo tersimpan sebagai record finansial; tampilan saldo di browser tidak dapat mengubah ledger.

## Alur

1. Pengguna membuat deposit dengan nominal dan metode yang tersedia. Server memvalidasi nominal serta membuat deposit/payment placeholder dengan kunci idempotency.
2. Untuk pembayaran gateway, provider membuat instruksi QRIS. Callback diverifikasi menggunakan signature dan dicocokkan dengan referensi serta total yang tersimpan.
3. Transisi sukses mengubah deposit dan mencatat transaksi wallet secara atomik. Callback duplikat tidak mengkredit saldo dua kali.
4. Deposit kedaluwarsa atau gagal tidak menambah saldo. Ketidakpastian callback ditangani melalui status/reconciliation dan tidak boleh dianggap sukses oleh klien.

Detail nominal, expiry, dan provider ada di `docs/payments.md` dan implementasi service/repository deposit serta wallet. Jangan menganggap fitur deposit supplier Sprintpedia sama dengan Wallet pelanggan JYYR-STORE.
