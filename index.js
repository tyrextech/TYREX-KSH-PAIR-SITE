const express = require('express');
const path = require('path');
const qrRoute = require('./qr');
const pairRoute = require('./pair');

const app = express();
const port = process.env.PORT || 8000;

// Usitumie express.static kwenye folder nzima: ingeonyesha temp/creds.json kwa kila mtu
app.use('/qr', qrRoute);
app.use('/code', pairRoute);
app.get('/pair', (req, res) => res.sendFile(path.join(__dirname, 'pair.html')));
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'main.html')));

app.listen(port, () => console.log(`📡 Server running on port ${port}`));

module.exports = app;