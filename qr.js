const express = require('express');
const QRCode = require('qrcode');
const { startSession } = require('./session');

const router = express.Router();

router.get('/', async (req, res) => {
    await startSession({
        onQR: async (qr) => {
            if (res.headersSent) return;
            const image = await QRCode.toBuffer(qr, {
                width: 300,
                margin: 2,
                color: { dark: '#0a0a1a', light: '#ffffff' },
            });
            if (!res.headersSent) res.type('png').send(image);
        },
        onFail: () => {
            if (!res.headersSent) res.status(500).json({ error: 'Service Unavailable' });
        },
    });
});

module.exports = router;