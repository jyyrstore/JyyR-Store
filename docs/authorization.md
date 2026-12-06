# Otorisasi JYYR-STORE

Autentikasi menjawab siapa pengguna; otorisasi menentukan tindakan dan data yang boleh diakses. Pemeriksaan akses dilakukan di middleware, service, repository, dan kebijakan database sesuai kebutuhan. Menyembunyikan tombol di UI bukan pemeriksaan keamanan.

## Aturan akses

- Endpoint pelanggan mensyaratkan session untuk data akun, cart, pesanan, wallet, delivery, pesan, dan tiket.
- Operasi Owner menggunakan middleware Owner di server. Role istimewa tidak dapat diberikan melalui API role biasa.
- Akses record harus dibatasi pada pemiliknya; query berdasarkan ID tetap memeriksa user ID dan status terkait.
- Supabase Row Level Security dan Storage policies membatasi akses database/bucket. Service-role key tidak pernah dikirim ke browser.
- Webhook memakai autentikasi signature provider dan aturan idempotency sendiri, bukan session pelanggan atau CSRF browser.

Saat menambah route, tetapkan akses publik/pengguna/Owner secara eksplisit, gunakan deny-by-default, dan tambahkan tes keamanan untuk akses lintas pengguna serta eskalasi role.
