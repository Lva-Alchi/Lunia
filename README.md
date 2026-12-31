<div align="center">
  <img src="./src/images/logo.png" width="240" alt="Lunia bot logo">
</div>

# Lunia Telegram Bot

Template bot Telegram modular berbasis Node.js dan [grammY](https://grammy.dev/), dengan dukungan penyimpanan JSON lokal atau MongoDB, pemuatan perintah otomatis, dan penanganan error terintegrasi.

<div align="center">

[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D16-brightgreen)](https://nodejs.org/)
[![grammY](https://img.shields.io/badge/Framework-grammY-blue)](https://grammy.dev/)
[![Database](https://img.shields.io/badge/Database-JSON%20%7C%20MongoDB-orange)](https://www.mongodb.com/)
[![License](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

</div>

---

## Fitur

- **Arsitektur modular** dengan pemuatan perintah otomatis dari direktori `commands/`.
- **Database fleksibel** menggunakan JSON lokal atau MongoDB melalui Mongoose.
- **Registrasi dan bahasa pengguna** dengan dukungan lokal `en` dan `id`.
- **Menu dan kategori dinamis** berdasarkan struktur folder.
- **Logging terpusat** untuk error sistem dan kesalahan eksekusi perintah.
- **Developer tools** untuk admin melalui eval JavaScript dan eksekusi shell.
- **Shutdown aman** melalui sinyal `SIGINT` dan `SIGTERM`.

---

## Prasyarat

- Node.js 16 atau lebih baru
- npm
- Token bot Telegram dari [@BotFather](https://t.me/BotFather)

## Instalasi

```bash
git clone https://github.com/Lva-Alchi/base-telegram-bot.git
cd base-telegram-bot
npm install
cp sample.env .env
```

Isi variabel lingkungan di file `.env`:

```env
TELEGRAM_BOT_TOKEN=123456789:replace_with_your_bot_token
ADMIN_IDS=123456789,987654321

# Gunakan "local" atau "mongodb"
DB_ENGINE=local
MONGODB_URI=

# Grup wajib (kosongkan untuk menonaktifkan)
REQUIRED_GROUPS=@grupwajib1,-1001234567890|https://t.me/+HASH

# SMTP untuk kirim file backup/log ke email (opsional)
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USER=user@example.com
SMTP_PASS=your_password
SMTP_FROM=backup@domain.com
APP_NAME=Lunia
```

| Variabel | Wajib | Keterangan |
| --- | --- | --- |
| `TELEGRAM_BOT_TOKEN` | Ya | Token API bot dari BotFather |
| `ADMIN_IDS` | Tidak | ID Telegram admin, dipisahkan koma |
| `DB_ENGINE` | Ya | `local` untuk JSON atau `mongodb` untuk MongoDB |
| `MONGODB_URI` | Untuk MongoDB | Connection string MongoDB |
| `REQUIRED_GROUPS` | Tidak | Grup wajib sebelum pakai bot, dipisah koma. Public: `@username` / link t.me, Private: ID grup (bot harus admin), opsional ID|LINK untuk tombol join tanpa bot admin. Kosong = nonaktif |
| `SMTP_HOST` | Tidak | Host SMTP (contoh: `smtp.mx.cloudflare.net`) |
| `SMTP_PORT` | Tidak | Port SMTP (465 untuk TLS implisit, 587 untuk STARTTLS) |
| `SMTP_USER` | Tidak | Username SMTP (Cloudflare: `api_token`) |
| `SMTP_PASS` | Tidak | Password/API token SMTP |
| `SMTP_FROM` | Tidak | Alamat pengirim email (wajib jika SMTP aktif) |
| `APP_NAME` | Tidak | Nama aplikasi di subject email (default: `Lunia`) |

Untuk MongoDB, ubah `DB_ENGINE=mongodb` dan isi `MONGODB_URI`. Untuk penyimpanan lokal, gunakan `DB_ENGINE=local` dan biarkan URI kosong.

---

## Menjalankan Bot

Mode pengembangan:

```bash
npm run dev
```

Mode produksi:

```bash
npm start
```

---

## Perintah Developer

Fitur ini hanya dapat digunakan oleh ID Telegram yang terdaftar pada `ADMIN_IDS`.

| Awalan | Fungsi | Contoh |
| --- | --- | --- |
| `$ ` | Eksekusi perintah shell | `$ npm install` |
| `> ` | Evaluasi JavaScript satu baris | `> ctx.me` |
| `=> ` | Evaluasi JavaScript async | `=> await ctx.reply('Halo')` |
| `>` sebagai balasan | Menampilkan metadata pesan | Balas pesan, lalu kirim `>` |

> Developer tools dapat menjalankan perintah shell dan kode JavaScript. Gunakan hanya di lingkungan yang aman dan jangan membuka akses kepada pengguna yang tidak dipercaya.

---

## Fitur Baru: Backup Database & Kirim Email

### Backup Database (`/backup`)

Backup otomatis database (JSON lokal atau MongoDB koleksi `users`) ke folder `backups/` dengan nama versioned `db-<timestamp>.json`.

| Subcommand | Fungsi |
| --- | --- |
| `on` / `off` | Aktifkan/nonaktifkan job backup otomatis |
| `interval <jam>` | Set interval backup (default 24 jam) |
| `maxage <jam>` | Hapus backup lebih tua dari N jam (default 168 = 7 hari) |
| `zip on/off` | Zip sebelum hapus backup lama |
| `run` | Jalankan job backup sekali (snapshot + cleanup) |
| `snapshot` | Buat snapshot manual saja |
| `sendmail <email> [seleksi]` | Kirim file backup ke email |

**Seleksi file** (untuk `sendmail`):
- `all` — semua file
- `1,3,5` — indeks tertentu (dari daftar terbaru)
- `1...5` — rentang indeks
- Kosong — hanya file terbaru

Contoh:
```
/backup sendmail admin@example.com
/backup sendmail admin@example.com 1...3
/backup sendmail admin@example.com all
```

### Log Maintenance (`/logmaintenance`)

Ditambah subcommand `sendmail` untuk kirim file log ke email:

```
/logmaintenance sendmail admin@example.com
/logmaintenance sendmail admin@example.com 1,2
/logmaintenance sendmail admin@example.com all
```

### Konfigurasi Email (SMTP)

Isi di `.env` (contoh generik):
```env
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USER=user@example.com
SMTP_PASS=your_password
SMTP_FROM=backup@domain.com
APP_NAME=Lunia
```

Gunakan informasi SMTP dari penyedia layanan email Anda (Cloudflare, Gmail, SendGrid, Mailgun, dll). `SMTP_FROM` **wajib** diisi alamat email valid — jika kosong, nodemailer fallback ke `SMTP_USER` dan ditolak server. Contoh port umum: 465 (TLS implisit), 587 (STARTTLS).

---

## Struktur Perintah

Tambahkan modul perintah sebagai berkas JavaScript di bawah `commands/`. Folder tingkat pertama secara otomatis digunakan sebagai kategori.

```text
commands/
├── admin/
├── games/
├── general/
└── user/
```

Contoh format modul:

```js
module.exports = {
  name: 'contoh',
  category: 'General',
  execute: async (ctx) => {
    await ctx.reply('Contoh respons bot');
  }
};
```

## Struktur Direktori

```text
.
├── commands/              # Handler perintah bot
├── logs/                  # Log error aplikasi
├── src/
│   ├── database/          # Koneksi, model, dan layanan data
│   ├── lib/               # Fungsi aplikasi
│   ├── locales/           # Terjemahan
│   └── utils/             # Logger, i18n, dan developer tools
├── index.js               # Entry point aplikasi
├── nodemon.json           # Konfigurasi pengembangan
├── package.json           # Dependensi dan npm scripts
└── sample.env             # Template variabel lingkungan
```

## Lisensi

Proyek ini dilisensikan di bawah [MIT License](LICENSE).

---

## Dukungan

Jika proyek ini membantu pengembangan bot Anda, dukung pengembangan melalui:

<div align="center">

[![Ko-fi](https://img.shields.io/badge/Ko--fi-Donate-ff5e5b?logo=kofi&logoColor=white)](https://ko-fi.com/alchi)
[![Trakteer](https://img.shields.io/badge/Trakteer-Donate-ee4d2d?logo=buymeacoffee&logoColor=white)](https://trakteer.id/alchiwak/gift)

</div>
