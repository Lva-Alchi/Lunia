Saya akan merancang sistem **Referral/Invite** untuk bot Lunia. Berikut adalah rancangan lengkapnya:

---

## 📋 Rancangan Fitur: Sistem Referral/Invite

### 1. **Konsep Utama**
- Setiap user mendapat **kode referral unik** (berdasarkan `customId` atau `telegramId`)
- User baru bisa memasukkan kode referral saat `/login` (register)
- **Reward dua arah**: Penyelundup (referrer) & User baru (referred) keduanya dapat reward
- Reward default: **Quota tambahan** (bisa dikonfigurasi)

---

### 2. **Perubahan Database** (`src/database/services/jsonUserService.js` & `mongoUserService.js`)

**Field tambahan pada user object:**
```javascript
{
  // ... existing fields
  referralCode: "USER-123456789",     // Kode unik untuk dibagikan
  referredBy: "USER-987654321",       // Kode referrer (null jika tidak pakai referral)
  referralCount: 0,                    // Jumlah user yang berhasil diundang
  referralRewards: 0,                  // Total quota yang didapat dari referral
  referralHistory: [                   // Riwayat referral (opsional, untuk transparency)
    { referredId: "USER-111", reward: 10, date: "2026-11-29" },
    { referredId: "USER-222", reward: 10, date: "2026-11-30" }
  ]
}
```

---

### 3. **Konfigurasi Reward** (di `.env` atau config terpisah)
```env
REFERRAL_REWARD_REFERRER=10    # Quota untuk penyelundup
REFERRAL_REWARD_REFERRED=5     # Quota untuk user baru
REFERRAL_MAX_PER_USER=50       # Max referral per user (anti-abuse)
```

---

### 4. **Command Baru: `commands/user/referral.js`**

```javascript
// Fitur:
// - /referral          : Lihat kode referral, stats, link invite
// - /referral stats    : Statistik detail
// - /referral history  : Riwayat referral (opsional)
```

**Output contoh:**
```
🔗 **Your Referral Code:** `USER-123456789`
📊 **Stats:**
   • Total Invites: 5
   • Quota Earned: 50
   • Max Limit: 50 invites

📤 **Share Link:** 
https://t.me/YourBotUsername?start=USER-123456789

💡 **Rewards:**
   • You get: 10 Quota per invite
   • Friend gets: 5 Quota bonus
```

---

### 5. **Modifikasi Command Existing**

#### **`commands/general/login.js`**
- Terima parameter: `/login <referralCode>` atau `/start <referralCode>`
- Validasi kode referral (ada, bukan diri sendiri, belum max)
- Berikan reward ke kedua pihak saat registrasi berhasil

#### **`commands/general/start.js`**
- Deteksi `ctx.message.text` berisi referral code di deep link
- Tampilkan info referral bonus saat welcome

#### **`commands/user/profile.js`** (jika ada) / tambah di menu
- Tampilkan referral code & stats di profil

---

### 6. **Alur Kerja (Flow)**

```
User A (sudah register)          User B (baru)
─────────────────────            ─────────────────────
1. /referral → dapat kode        2. Klik link /start USER-ABC
   "USER-ABC"                       atau /login USER-ABC
                                    │
                                    ▼
                            3. Validasi kode USER-ABC
                               ✓ Ada di database
                               ✓ Bukan diri sendiri
                               ✓ User A belum max referral
                                    │
                                    ▼
                            4. Create user B dengan
                               referredBy = "USER-ABC"
                                    │
                    ┌───────────────┴───────────────┐
                    ▼                               ▼
             User B gets:                      User A gets:
             +5 Quota (welcome)               +10 Quota (referral)
             referralCode = USER-B             referralCount +1
                                                 referralRewards +10
                                                 referralHistory.push(...)
```

---

### 7. **Deep Link Support**
- Bot username: `@LuniaBot` (contoh)
- Link: `https://t.me/LuniaBot?start=USER-123456789`
- Saat user klik link → buka chat → kirim `/start USER-123456789`
- `start.js` handle payload referral

---

### 8. **Anti-Abuse / Validasi**
| Validasi | Deskripsi |
|----------|-----------|
| Kode ada | `referredBy` harus valid user existing |
| Bukan diri sendiri | `referrerId !== newUserId` |
| Belum max | `referrer.referralCount < MAX_REFERRAL` |
| User baru benar-benar baru | Hanya saat `createUser` (bukan user existing) |
| Rate limit | Optional: cooldown antar referral |

---

### 9. **File yang Perlu Dibuat/Diubah**

| File | Action | Deskripsi |
|------|--------|-----------|
| `src/database/services/jsonUserService.js` | **Update** | Tambah field referral di `createUser`, `updateUser`, logic reward |
| `src/database/services/mongoUserService.js` | **Update** | Sama seperti JSON version |
| `commands/user/referral.js` | **Create** | Command baru `/referral` |
| `commands/general/login.js` | **Update** | Terima referral code parameter |
| `commands/general/start.js` | **Update** | Handle deep link referral payload |
| `src/locales/en.json` & `id.json` | **Update** | Tambah translation keys referral |
| `.env` / `sample.env` | **Update** | Tambah config reward referral |

---

### 10. **Translation Keys Baru** (en.json / id.json)

```json
"desc": {
  "referral": "View your referral code and invite friends"
},
"referral": {
  "title": "🔗 **Referral Program**",
  "yourCode": "Your Code",
  "shareLink": "Share Link",
  "stats": {
    "totalInvites": "Total Invites",
    "quotaEarned": "Quota Earned",
    "maxLimit": "Max Limit"
  },
  "rewards": {
    "referrer": "You get {amount} Quota per invite",
    "referred": "Friend gets {amount} Quota bonus"
  },
  "noReferrer": "No referrer",
  "success": "✅ Referral applied! You got {amount} Quota bonus!",
  "referrerReward": "🎉 {name} used your code! You got {amount} Quota!",
  "error": {
    "invalidCode": "❌ Invalid referral code",
    "selfReferral": "❌ You cannot use your own referral code",
    "maxReached": "❌ This referrer has reached max invites",
    "alreadyRegistered": "❌ Referral only works for new users"
  }
}
```

---

### 11. **Implementasi Prioritas (Phased)**

| Phase | Tasks | Estimasi |
|-------|-------|----------|
| **1. Core** | Update userService (JSON + Mongo), add fields, referral logic | High |
| **2. Command** | Buat `referral.js` command | High |
| **3. Integration** | Update `login.js` & `start.js` handle referral | High |
| **4. i18n** | Tambah translation keys EN/ID | Medium |
| **5. Polish** | Deep link, anti-abuse, history, config .env | Medium |
| **6. Testing** | Test flow penuh, edge cases | High |

---

### 12. **Pertanyaan Desain untuk Konfirmasi**

| Pertanyaan | Pilihan | Rekomendasi |
|------------|---------|-------------|
| **Reward jenis apa?** | Quota only / Quota + Item / Custom | Quota only (simpel, konsisten dgn game slot) |
| **Kode referral format?** | `USER-{telegramId}` / Random 8-char / Custom | `USER-{telegramId}` (udah ada di `customId`) |
| **Max referral per user?** | Unlimited / 50 / 100 / Configurable | 50 (configurable via .env) |
| **Reward referrer dikapan?** | Saat user baru `/login` / Saat user baru aktif 7 hari | Saat `/login` (instant gratification) |
| **Riwayat referral disimpan?** | Ya (transparansi) / Tidak (hemat storage) | Ya, max 50 entry terakhir |
| **Deep link pakai `?start=`?** | Ya / Tidak | Ya (standar Telegram) |

---

Apakah Anda setuju dengan rancangan ini? Atau ada yang ingin diubah (misal: reward pakai item, format kode berbeda, dll)? Jika sudah sepakat, saya bisa lanjut ke **implementasi (Act mode)**.