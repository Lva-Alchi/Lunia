<div align="center">
  <img src="./src/images/logo.png" width="240" alt="Lunia bot logo">
</div>

# Lunia Telegram Bot

Template bot Telegram modular berbasis Node.js dan [grammY](https://grammy.dev/), dengan dukungan penyimpanan JSON lokal atau MongoDB, pemuatan perintah otomatis, dan penanganan error terintegrasi.

[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D16-brightgreen)](https://nodejs.org/)
[![grammY](https://img.shields.io/badge/Framework-grammY-blue)](https://grammy.dev/)
[![Database](https://img.shields.io/badge/Database-JSON%20%7C%20MongoDB-orange)](https://www.mongodb.com/)
[![License](https://img.shields.io/badge/License-Apache%202.0-red.svg)](LICENSE)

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
```

| Variabel | Wajib | Keterangan |
| --- | --- | --- |
| `TELEGRAM_BOT_TOKEN` | Ya | Token API bot dari BotFather |
| `ADMIN_IDS` | Tidak | ID Telegram admin, dipisahkan koma |
| `DB_ENGINE` | Ya | `local` untuk JSON atau `mongodb` untuk MongoDB |
| `MONGODB_URI` | Untuk MongoDB | Connection string MongoDB |
| `REQUIRED_GROUPS` | Tidak | Grup wajib sebelum pakai bot, dipisah koma. Public: `@username` / link t.me, Private: ID grup (bot harus admin), opsional ID|LINK untuk tombol join tanpa bot admin. Kosong = nonaktif |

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

Proyek ini dilisensikan di bawah [Apache License 2.0](LICENSE).

---

## Dukungan

Jika proyek ini membantu pengembangan bot Anda, dukung pengembangan melalui:

- [Ko-fi](https://ko-fi.com/alchi)
- [Trakteer](https://trakteer.id/alchiwak/gift)
