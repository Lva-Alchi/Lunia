const fs = require('fs');
const path = require('path');

const errorDir = path.join(__dirname, '../../logs');

if (!fs.existsSync(errorDir)) {
    fs.mkdirSync(errorDir, { recursive: true });
}

const getFileTimestamp = (date) => {
    return date.toISOString()
        .replace(/[-:]/g, '')
        .replace('T', '-')
        .replace(/\.(\d{3})Z$/, '-$1Z');
};

const writeErrorLog = (type, details, error) => {
    const now = new Date();
    const fileName = `${type}_${getFileTimestamp(now)}.log`;
    const filePath = path.join(errorDir, fileName);
    const content = [
        `${type} error | ${now.toLocaleString('id-ID')}`,
        ...details,
        `error: ${error.name || 'Error'}: ${error.message || 'No message'}`,
        `stack:\n${error.stack || 'Unavailable'}`,
        ''
    ].join('\n');

    fs.writeFileSync(filePath, content, 'utf8');
    console.error(`[logger] ${type} error saved: ${fileName}`);
};

const logSystemError = (error) => {
    writeErrorLog('sys', [], error);
};

const logUserError = (error, ctx) => {
    const userId = ctx?.from?.id || 'unknown';
    const username = ctx?.from?.username;
    const input = ctx?.message?.text || ctx?.callbackQuery?.data || 'unknown';
    const user = username ? `${userId} (@${username})` : userId;

    writeErrorLog('user', [`user: ${user}`, `input: ${input}`], error);
};

module.exports = { logSystemError, logUserError };
