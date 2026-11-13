const { makeid } = require('./id');
const QRCode = require('qrcode');
const express = require('express');
const fs = require('fs');
const path = require('path');
const pino = require('pino');
const {
    default: makeWASocket,
    useMultiFileAuthState,
    Browsers,
    delay,
    makeCacheableSignalKeyStore,
    fetchLatestBaileysVersion,
    DisconnectReason,
} = require("@whiskeysockets/baileys");

const router = express.Router();

function removeFile(filePath) {
    if (!fs.existsSync(filePath)) return false;
    fs.rmSync(filePath, { recursive: true, force: true });
}

// ===== QR CODE GENERATOR =====
router.get('/', async (req, res) => {
    const id = makeid();
    let num = req.query.number;
    let device = req.query.device || 'TYREX-KSH-MD';
    let sessionType = req.query.session || 'permanent';

    // Hakikisha namba imetolewa
    if (!num) {
        return res.status(400).json({ error: 'Number is required' });
    }

    // Safisha namba
    num = num.replace(/[^0-9]/g, '');

    if (num.length < 9) {
        return res.status(400).json({ error: 'Invalid number. Use country code (e.g., 255...)' });
    }

    async function TYREX() {
        const { state, saveCreds } = await useMultiFileAuthState('./temp/' + id);
        try {
            const { version } = await fetchLatestBaileysVersion();
            const logger = pino({ level: 'silent' });

            const client = makeWASocket({
                version,
                auth: {
                    creds: state.creds,
                    keys: makeCacheableSignalKeyStore(state.keys, logger),
                },
                printQRInTerminal: false,
                logger,
                browser: Browsers.ubuntu('Chrome'),
                connectTimeoutMs: 60000,
                keepAliveIntervalMs: 10000,
            });

            client.ev.on('creds.update', saveCreds);

            // ===== QR CODE =====
            client.ev.on('connection.update', async (s) => {
                const { connection, lastDisconnect, qr } = s;

                // Tuma QR code ikiwa inapatikana
                if (qr && !res.headersSent) {
                    try {
                        const qrBuffer = await QRCode.toBuffer(qr, {
                            width: 300,
                            margin: 2,
                            color: {
                                dark: '#00ff9d',
                                light: '#0a0a1a'
                            }
                        });
                        res.setHeader('Content-Type', 'image/png');
                        await res.end(qrBuffer);
                    } catch (err) {
                        console.log('QR generation error:', err);
                        if (!res.headersSent) {
                            await res.json({ error: 'Failed to generate QR code' });
                        }
                    }
                }

                // ===== CONNECTION OPEN =====
                if (connection === 'open') {
                    try {
                        // Ujumbe wa kukaribisha
                        await client.sendMessage(client.user.id, {
                            text: `⚡ *TYREX-KSH-MD* ⚡\n\n✅ Device connected successfully!\n📱 Device: ${device}\n⏳ Session: ${sessionType}\n\nGenerating your session, please wait a moment...`
                        });

                        await delay(50000);

                        // Soma creds na ubadilishe kuwa base64
                        const credsPath = path.join(__dirname, 'temp', id, 'creds.json');
                        if (fs.existsSync(credsPath)) {
                            const data = fs.readFileSync(credsPath);
                            await delay(8000);
                            const b64data = Buffer.from(data).toString('base64');

                            // Tuma session
                            const session = await client.sendMessage(client.user.id, {
                                text: 'TYREX-KSH-MD~' + b64data
                            });

                            await client.sendMessage(client.user.id, {
                                text: `\`\`\`⚡ TYREX-KSH-MD has been linked to your WhatsApp account!

📱 Device: ${device}
⏳ Session: ${sessionType}

Do NOT share this session_id with anyone.

Copy and paste it on the SESSION string during deploy — it will be used for authentication.

For any issues, reach us via:
https://wa.me/+243 812 939 250

Don't forget to sleep 😴, for even the relentless must recharge ⚡.

Goodluck 🎉 — TYREX-KSH-MD\`\`\``
                            }, { quoted: session });

                            await delay(500);
                            await client.ws.close();
                            removeFile(path.join(__dirname, 'temp', id));
                        }
                    } catch (e) {
                        console.log('Error sending session messages:', e);
                        removeFile(path.join(__dirname, 'temp', id));
                    }
                } else if (connection === 'close') {
                    const code = lastDisconnect?.error?.output?.statusCode;
                    if (code !== DisconnectReason.loggedOut) {
                        await delay(5000);
                        TYREX();
                    } else {
                        removeFile(path.join(__dirname, 'temp', id));
                    }
                }
            });

        } catch (err) {
            console.log('QR service error:', err);
            if (!res.headersSent) {
                await res.json({ error: 'Service is Currently Unavailable' });
            }
            removeFile(path.join(__dirname, 'temp', id));
        }
    }

    return await TYREX();
});

module.exports = router;
