const fs = require('fs');
const path = require('path');

const errorDir = path.join(__dirname, '../../logs');

if (!fs.existsSync(errorDir)) {
    fs.mkdirSync(errorDir, { recursive: true });
}

const getFileTimestamp = () => {
    const now = new Date();
    const date = now.toISOString().split('T')[0];
    const time = now.toTimeString().split(' ')[0].replace(/:/g, '-');
    return `${date}_${time}`;
};

const logSystemError = (error) => {
    const fileName = `systemError_${getFileTimestamp()}.txt`;
    const filePath = path.join(errorDir, fileName);

    const content = `
========================================
🚨 SYSTEM FATAL ERROR (STARTUP/RUNTIME)
========================================
DATE/TIME : ${new Date().toLocaleString('id-ID')}
----------------------------------------
ERROR   : ${error.name || 'Error'}
MESSAGE : ${error.message || 'No message'}
----------------------------------------
STACK TRACE :
${error.stack || 'No stack trace available'}
========================================
`;

    fs.writeFileSync(filePath, content, 'utf8');
    console.error(`[LOGGER] 🚨 System Crash log saved : ${fileName}`);
};

const logUserError = (error, ctx) => {
    const fileName = `userError_${getFileTimestamp()}.txt`;
    const filePath = path.join(errorDir, fileName);

    const userId = ctx?.from?.id || 'Unknown';
    const username = ctx?.from?.username || 'Unknown';
    const input = ctx?.message?.text || ctx?.callbackQuery?.data || 'Unknown Input';

    const content = `
========================================
❌ USER INTERACTION ERROR REPORT
========================================
Date/Time : ${new Date().toLocaleString('id-ID')}
User ID       : ${userId}
Username      : @${username}
Input User    : ${input}
----------------------------------------
ERROR   : ${error.name || 'Error'}
MESSAGE : ${error.message || 'No message'}
----------------------------------------
STACK TRACE :
${error.stack || 'No stack trace available'}
========================================
`;

    fs.writeFileSync(filePath, content, 'utf8');
    console.error(`[LOGGER] ❌ User Error log saved: ${fileName}`);
};

module.exports = { logSystemError, logUserError };