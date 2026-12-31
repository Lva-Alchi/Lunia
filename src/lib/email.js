const nodemailer = require('nodemailer');

let transporter = null;
let fromAddr = null;

function getTransporter() {
    if (transporter) return transporter;
    const host = process.env.SMTP_HOST;
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;
    if (!host || !user || !pass) {
        throw new Error('SMTP belum dikonfigurasi. Isi SMTP_HOST, SMTP_USER, SMTP_PASS di .env');
    }
    const port = parseInt(process.env.SMTP_PORT, 10) || 587;
    fromAddr = process.env.SMTP_FROM || user;
    transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass },
    });
    return transporter;
}

/**
 * Kirim email dengan lampiran.
 * @param {string} to - alamat tujuan
 * @param {string} subject
 * @param {string} text
 * @param {Array<{filename:string,path:string}>} attachments
 */
async function sendFiles(to, subject, text, attachments) {
    const t = getTransporter();
    await t.sendMail({
        from: fromAddr,
        to,
        subject,
        text,
        attachments,
    });
}

module.exports = { sendFiles, getTransporter };
