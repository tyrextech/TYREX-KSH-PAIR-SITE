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
} = require('@whiskeysockets/baileys');
const { makeid } = require('./id');

const TIMEOUT_MS = 3 * 60 * 1000; // muda wa mtumiaji kuunganisha
const MAX_RETRIES = 5;

// onSocket: pairing code | onQR: QR code | onFail: kosa
async function startSession({ onSocket, onQR, onFail }) {
    const dir = path.join(__dirname, 'temp', makeid(12));
    let client;
    let finished = false;
    let retries = 0;

    const cleanup = () => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        try { client?.end(); } catch {}
        fs.rmSync(dir, { recursive: true, force: true });
    };

    const fail = (err) => {
        console.error('❌ Session error:', err.message);
        cleanup();
        onFail(err);
    };

    const timer = setTimeout(() => fail(new Error('Timeout')), TIMEOUT_MS);

    async function connect() {
        const { state, saveCreds } = await useMultiFileAuthState(dir);
        const { version } = await fetchLatestBaileysVersion();
        const logger = pino({ level: 'silent' });
        if (finished) return;

        client = makeWASocket({
            version,
            logger,
            auth: {
                creds: state.creds,
                keys: makeCacheableSignalKeyStore(state.keys, logger),
            },
            printQRInTerminal: false,
            browser: Browsers.ubuntu('Chrome'),
            connectTimeoutMs: 60000,
            keepAliveIntervalMs: 10000,
        });

        client.ev.on('creds.update', saveCreds);

        client.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
            if (finished) return;
            try {
                if (qr && onQR) await onQR(qr);

                if (connection === 'open') {
                    await delay(8000);
                    await saveCreds();
                    const creds = fs.readFileSync(path.join(dir, 'creds.json'));
                    const me = client.user.id;

                    const session = await client.sendMessage(me, {
                        text: 'TYREX-KSH-MD~' + creds.toString('base64'),
                    });
                    await client.sendMessage(me, {
                        text: '⚡ *TYREX KSH MD* imeunganishwa!\n\n' +
                              '⚠️ Usimpe mtu yeyote SESSION_ID hii.\n' +
                              'Ibandike kwenye SESSION wakati wa deploy.\n\n' +
                              'Msaada: https://wa.me/243812939250',
                    }, { quoted: session });

                    await delay(3000);
                    cleanup();
                    console.log('✅ Session imetumwa');
                } else if (connection === 'close') {
                    const status = lastDisconnect?.error?.output?.statusCode;
                    console.log(`🔌 Connection closed: ${status}`);
                    if (status === DisconnectReason.loggedOut || ++retries > MAX_RETRIES) {
                        return fail(new Error('Connection closed'));
                    }
                    await delay(2000);
                    await connect();
                }
            } catch (err) {
                fail(err);
            }
        });

        if (onSocket) await onSocket(client);
    }

    try {
        await connect();
    } catch (err) {
        fail(err);
    }
}

module.exports = { startSession };