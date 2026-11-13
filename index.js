
const express = require('express');
const bodyParser = require('body-parser');
const EventEmitter = require('events');

const app = express();
const path = require('path');

const PORT = process.env.PORT || 8000;
const ROOT = process.cwd();

EventEmitter.defaultMaxListeners = 500;

// Middleware
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// Static files
app.use(express.static(ROOT));

// Routes
const qr = require('./qr');
const pair = require('./pair');

app.use('/qr', qr);
app.use('/code', pair);

// Pair page
app.get('/pair', (req, res) => {
    res.sendFile(path.join(ROOT, 'pair.html'));
});

// Home page
app.get('/', (req, res) => {
    res.sendFile(path.join(ROOT, 'main.html'));
});

// Start server
app.listen(PORT, '0.0.0.0', () => {
    console.log(`TYREX KSH SERVER running on port ${PORT}`);
});

module.exports = app;
