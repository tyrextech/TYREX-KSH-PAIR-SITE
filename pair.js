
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
    DisconnectReason
} = require('@whiskeysockets/baileys');

const router = express.Router();

const TEMP_DIR = path.join(__dirname, 'temp');
const sessions = new Map();

// Ensure temp directory exists
if (!fs.existsSync(TEMP_DIR)) {
    fs.mkdirSync(TEMP_DIR, { recursive: true });
}

// International phone number validation
function normalizeNumber(value) {
    let number = String(value || '').replace(/\D/g, '');

    // International numbers must include their country calling code.
    if (!/^[1-9]\d{7,14}$/.test(number)) {
        throw new Error(
            'Invalid phone number. Enter country code and number, e.g. 2557XXXXXXXX'
        );
    }

    return number;
}

function removeSession(id) {
    const sessionPath = path.join(TEMP_DIR, id);

    try {
        fs.rmSync(sessionPath, {
            recursive: true,
            force: true
        });
    } catch (error) {
        console.error('Session cleanup error:', error.message);
    }

    sessions.delete(id);
}

// Pairing route
router.get('/', async (req, res) => {
    let number;

    try {
        number = normalizeNumber(req.query.number);
    } catch (error) {
        return res.status(400).json({
            success: false,
            error: error.message
        });
    }

    const id = require('crypto').randomUUID();
    const sessionPath = path.join(TEMP_DIR, id);

    let client;
    let responseSent = false;
    let finished = false;

    try {
        fs.mkdirSync(sessionPath, { recursive: true });

        const { state, saveCreds } =
            await useMultiFileAuthState(sessionPath);

        const logger = pino({ level: 'silent' });

        const { version } = await fetchLatestBaileysVersion();

        client = makeWASocket({
            version,
            logger,
            printQRInTerminal: false,
            browser: Browsers.ubuntu('Chrome'),
            auth: {
                creds: state.creds,
                keys: makeCacheableSignalKeyStore(
                    state.keys,
                    logger
                )
            },
            connectTimeoutMs: 60000,
            defaultQueryTimeoutMs: 60000,
            keepAliveIntervalMs: 15000,
            markOnlineOnConnect: false,
            syncFullHistory: false
        });

        sessions.set(id, client);

        client.ev.on('creds.update', async () => {
            try {
                await saveCreds();
            } catch (error) {
                console.error('Credentials save error:', error.message);
            }
        });

        client.ev.on('connection.update', async (update) => {
            const { connection, lastDisconnect } = update;

            if (connection === 'open' && !finished) {
                finished = true;

                try {
                    console.log('WhatsApp connected:', number);

                    // Save latest authentication credentials
                    await saveCreds();

                    await delay(1500);

                    const credsFile = path.join(
                        sessionPath,
                        'creds.json'
                    );

                    if (!fs.existsSync(credsFile)) {
                        throw new Error('Session credentials not found');
                    }

                    const credentials = fs.readFileSync(credsFile);
                    const sessionString =
                        'TYREX-KSH-MD~' +
                        Buffer.from(credentials).toString('base64');

                    // Deliver session to the linked account itself
                    const selfJid = client.user.id;

                    await client.sendMessage(selfJid, {
                        text: sessionString
                    });

                    await delay(1000);

                    await client.sendMessage(selfJid, {
                        text:
                            '*TYREX KSH MD SESSION GENERATED* ⚡\n\n' +
                            'Your WhatsApp device has been linked successfully.\n\n' +
                            'Keep your session private. Anyone with this session may access your WhatsApp account.'
                    });

                    console.log('Session delivered successfully');

                } catch (error) {
                    console.error('Session generation error:', error);
                } finally {
                    await delay(2000);

                    try {
                        client.end(undefined);
                    } catch (e) {}

                    removeSession(id);
                }
            }

            if (connection === 'close' && !finished) {
                const statusCode =
                    lastDisconnect?.error?.output?.statusCode;

                console.error('WhatsApp connection closed:', statusCode);

                finished = true;

                if (statusCode === DisconnectReason.loggedOut) {
                    console.error('WhatsApp logged out');
                }

                removeSession(id);
            }
        });

        // Request pairing code
        if (!client.authState.creds.registered) {
            await delay(2000);

            const pairingCode =
                await client.requestPairingCode(number);

            if (!responseSent && !res.headersSent) {
                responseSent = true;

                return res.status(200).json({
                    success: true,
                    code: pairingCode,
                    number: number,
                    message: 'TYREX KSH pairing code generated successfully'
                });
            }
        } else {
            throw new Error('This session is already registered');
        }

    } catch (error) {
        console.error('PAIRING ERROR:', error);

        if (!responseSent && !res.headersSent) {
            responseSent = true;

            return res.status(500).json({
                success: false,
                error: error.message || 'Pairing service failed'
            });
        }

        if (client) {
            try {
                client.end(undefined);
            } catch (e) {}
        }

        removeSession(id);
    }
});

module.exports = router;
