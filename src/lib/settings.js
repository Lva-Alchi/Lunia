const fs = require('fs');
const path = require('path');

const SETTINGS_PATH = path.join(__dirname, '..', '..', 'settings.json');

const DEFAULTS = {
    logMaintenance: {
        enabled: false,
        intervalHours: 24,
        maxAgeHours: 24,
        zipBeforeDelete: true
    },
    backup: {
        enabled: false,
        intervalHours: 24,
        maxAgeHours: 168,
        zipBeforeDelete: true
    }
};

function readSettings() {
    try {
        const raw = fs.readFileSync(SETTINGS_PATH, 'utf8');
        const data = JSON.parse(raw);
        // Merge dengan default agar kunci baru tidak hilang setelah update
        return mergeDefaults(data);
    } catch (err) {
        if (err.code === 'ENOENT') {
            writeSettings(DEFAULTS);
            return { ...DEFAULTS };
        }
        console.error('[settings] Gagal baca settings.json:', err.message);
        return { ...DEFAULTS };
    }
}

function writeSettings(data) {
    try {
        fs.writeFileSync(SETTINGS_PATH, JSON.stringify(data, null, 2), 'utf8');
        return true;
    } catch (err) {
        console.error('[settings] Gagal tulis settings.json:', err.message);
        return false;
    }
}

function mergeDefaults(data) {
    const result = { ...DEFAULTS };
    if (data && data.logMaintenance && typeof data.logMaintenance === 'object') {
        result.logMaintenance = { ...DEFAULTS.logMaintenance, ...data.logMaintenance };
    }
    if (data && data.backup && typeof data.backup === 'object') {
        result.backup = { ...DEFAULTS.backup, ...data.backup };
    }
    return result;
}

function getLogMaintenance() {
    return readSettings().logMaintenance;
}

function updateLogMaintenance(patch) {
    const settings = readSettings();
    settings.logMaintenance = { ...settings.logMaintenance, ...patch };
    return writeSettings(settings) ? settings.logMaintenance : null;
}

function getBackup() {
    return readSettings().backup;
}

function updateBackup(patch) {
    const settings = readSettings();
    settings.backup = { ...settings.backup, ...patch };
    return writeSettings(settings) ? settings.backup : null;
}

module.exports = {
    readSettings,
    writeSettings,
    getLogMaintenance,
    updateLogMaintenance,
    getBackup,
    updateBackup,
    SETTINGS_PATH,
    DEFAULTS
};
