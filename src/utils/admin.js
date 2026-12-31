// Helper admin terpusat: membaca ADMIN_IDS dari .env (dipisah koma, boleh kosong).
// Tanpa fallback || '', env yang hilang membuat command admin crash (audit finding 7).

function adminIds() {
    return (process.env.ADMIN_IDS || '').split(',').map(s => s.trim()).filter(Boolean);
}

function isAdminId(id) {
    return adminIds().includes(String(id));
}

module.exports = { adminIds, isAdminId };
