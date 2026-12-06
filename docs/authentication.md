# Autentikasi JYYR-STORE

Identitas akun dikelola Supabase Auth. Aplikasi memakai session server-side melalui Express; browser tidak menjadi sumber kebenaran identitas atau hak akses.

## Alur akun

- Pengguna mendaftar dan masuk melalui halaman autentikasi Jyyr Store.
- Verifikasi email pendaftaran menggunakan OTP empat digit yang dibuat aplikasi dan dikirim melalui SMTP. OTP berlaku 10 menit, maksimal lima percobaan per jam, jeda kirim ulang 60 detik, dan maksimal tiga pengiriman per jam. Database menyimpan HMAC hash OTP, bukan kode mentah.
- Setelah OTP valid, server mengonfirmasi email melalui Supabase Admin API. Supabase Auth tetap menangani identitas, password, session, dan pemulihan password.
- Logout dan route terlindungi diproses oleh middleware session server-side.

Kredensial Supabase Admin dan SMTP hanya berada di konfigurasi server. Detail variabel ada di `.env.example` dan `docs/environment.md`; aturan email ada di `docs/email.md`.
