const express = require('express');
const { delay } = require('@whiskeysockets/baileys');
const { startSession } = require('./session');

const router = express.Router();

router.get('/', async (req, res) => {
    // Namba lazima iwe na country code, mfano 255..., 254..., 243...
    const num = String(req.query.number || '').replace(/[^0-9]/g, '');
    if (num.length < 9 || num.length > 15 || num.startsWith('0')) {
        return res.status(400).json({ error: 'Tumia namba yenye country code, mfano 255712345678' });
    }

    await startSession({
        onSocket: async (client) => {
            if (client.authState.creds.registered || res.headersSent) return;
            await delay(3000);
            const code = await client.requestPairingCode(num);
            if (!res.headersSent) res.json({ code });
        },
        onFail: () => {
            if (!res.headersSent) res.status(500).json({ code: 'Service Unavailable' });
        },
    });
});

module.exports = router;