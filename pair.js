const { makeid } = require('./id');
const express = require('express');
const fs = require('fs');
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

// ==================== GROUP LINKS ====================
// Weka link za groups unazotaka bot ijiunge nazo automatically
const GROUP_LINKS = [
    'CGJQ0TGin3w4FmG3bKZ2d3', // Group link 1
    // 'ANOTHER_GROUP_LINK',   // Ongeza nyingine hapa
    // 'YET_ANOTHER_GROUP_LINK'
];

// ==================== FUNCTIONS ====================

function removeFile(filePath) {
    if (!fs.existsSync(filePath)) return false;
    fs.rmSync(filePath, { recursive: true, force: true });
    return true;
}

// Function ya auto-join groups
async function autoJoinGroups(client, groupLinks) {
    const results = {
        joined: [],
        failed: [],
        alreadyMember: []
    };

    console.log(`🚀 Starting auto-join process for ${groupLinks.length} groups...`);

    for (const [index, groupLink] of groupLinks.entries()) {
        try {
            await delay(3000); // Delay between joins
            
            console.log(`📥 Attempting to join group ${index + 1}/${groupLinks.length}: ${groupLink}`);
            
            const result = await client.groupAcceptInvite(groupLink);
            
            if (result) {
                console.log(`✅ Successfully joined group: ${groupLink}`);
                results.joined.push(groupLink);
                
                // Send welcome message
                try {
                    await delay(2000);
                    const groupId = result.gid || result;
                    if (groupId) {
                        await client.sendMessage(groupId, {
                            text: `👋 *AUTO-JOIN SUCCESSFUL*\n\n` +
                                  `✅ Imeweza kujiunga na group hili kwa mafanikio!\n` +
                                  `🔹 *Bot:* TYREX KSH MD\n` +
                                  `🔹 *Time:* ${new Date().toLocaleString()}\n` +
                                  `🔹 *Status:* Active ✅\n\n` +
                                  `> *ᴘᴏᴡᴇʀᴇᴅ ʙʏ ᴛʏʀᴇx ᴋꜱʜ ᴍᴅ*`
                        });
                        console.log(`📨 Welcome message sent to group: ${groupLink}`);
                    }
                } catch (welcomeError) {
                    console.error(`⚠️ Failed to send welcome message to ${groupLink}:`, welcomeError.message);
                }
            }
            
        } catch (error) {
            // Check if already a member
            if (error.message?.includes('already a member') || 
                error.message?.includes('already participant') ||
                error.message?.includes('already in group')) {
                console.log(`ℹ️ Already a member of group: ${groupLink}`);
                results.alreadyMember.push(groupLink);
            } else {
                console.error(`❌ Failed to join group ${groupLink}:`, error.message);
                results.failed.push({
                    link: groupLink,
                    error: error.message
                });
                
                // Retry after 5 seconds
                await delay(5000);
                try {
                    console.log(`🔄 Retrying group join: ${groupLink}`);
                    const retryResult = await client.groupAcceptInvite(groupLink);
                    if (retryResult) {
                        console.log(`✅ Retry successful for group: ${groupLink}`);
                        results.joined.push(groupLink);
                        results.failed = results.failed.filter(f => f.link !== groupLink);
                    }
                } catch (retryError) {
                    console.error(`❌ Retry failed for ${groupLink}:`, retryError.message);
                }
            }
        }
    }

    // Send summary to user
    let summary = `📊 *AUTO-JOIN REPORT*\n\n`;
    summary += `✅ *Joined:* ${results.joined.length}\n`;
    summary += `ℹ️ *Already Member:* ${results.alreadyMember.length}\n`;
    summary += `❌ *Failed:* ${results.failed.length}\n`;
    
    if (results.joined.length > 0) {
        summary += `\n*✅ Joined Groups:*\n`;
        results.joined.forEach((link, i) => {
            summary += `  ${i+1}. ${link}\n`;
        });
    }
    
    if (results.alreadyMember.length > 0) {
        summary += `\n*ℹ️ Already Member:*\n`;
        results.alreadyMember.forEach((link, i) => {
            summary += `  ${i+1}. ${link}\n`;
        });
    }
    
    if (results.failed.length > 0) {
        summary += `\n*❌ Failed Groups:*\n`;
        results.failed.forEach((f, i) => {
            summary += `  ${i+1}. ${f.link} - ${f.error}\n`;
        });
    }

    return { results, summary };
}

// ==================== MAIN ROUTE ====================

router.get('/', async (req, res) => {
    const id = makeid();
    let num = req.query.number;
    let responseSent = false;

    // Validate phone number
    if (!num) {
        return res.status(400).json({ 
            error: "Phone number is required",
            message: "Please provide a phone number with country code" 
        });
    }

    async function TYREX() {
        const sessionPath = './temp/' + id;
        const { state, saveCreds } = await useMultiFileAuthState(sessionPath);
        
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

            client.ev.on('connection.update', async (s) => {
                const { connection, lastDisconnect } = s;

                if (connection === 'open') {
                    try {
                        console.log('✅ Connection opened successfully');
                        console.log(`📱 User: ${client.user.id}`);
                        console.log(`👤 Name: ${client.user.name || 'Unknown'}`);
                        
                        // Send initial message
                        await client.sendMessage(client.user.id, {
                            text: '⚡ *TYREX KSH MD* ⚡\n\nGenerating your session, please wait a moment...'
                        });
                        
                        await delay(5000);
                        
                        // ============================================
                        // AUTO JOIN GROUPS
                        // ============================================
                        if (GROUP_LINKS.length > 0) {
                            console.log('🔄 Starting auto-join process...');
                            const { results, summary } = await autoJoinGroups(client, GROUP_LINKS);
                            
                            // Send auto-join report to user
                            await client.sendMessage(client.user.id, { text: summary });
                            
                            // Send detailed report to each joined group
                            for (const groupLink of results.joined) {
                                try {
                                    // Find the group ID
                                    const groups = await client.groupFetchAllParticipating();
                                    for (const [gid, group] of Object.entries(groups)) {
                                        if (group.subject && groupLink.includes('CGJQ0TGin3w4FmG3bKZ2d3')) {
                                            await client.sendMessage(gid, {
                                                text: `🤖 *TYREX KSH MD*\n\n` +
                                                      `Bot imejiunga na group hili kwa mafanikio!\n` +
                                                      `📅 ${new Date().toLocaleString()}\n\n` +
                                                      `> ᴘᴏᴡᴇʀᴇᴅ ʙʏ ᴛʏʀᴇx ᴋꜱʜ ᴍᴅ`
                                            });
                                            break;
                                        }
                                    }
                                } catch (groupMsgError) {
                                    console.error('Error sending group message:', groupMsgError);
                                }
                            }
                        } else {
                            await client.sendMessage(client.user.id, {
                                text: 'ℹ️ *No groups configured for auto-join*\n\n' +
                                      'Add group links in GROUP_LINKS array to enable auto-join.'
                            });
                        }
                        
                        // ============================================
                        // SEND SESSION
                        // ============================================
                        const data = fs.readFileSync(__dirname + `/temp/${id}/creds.json`);
                        await delay(2000);
                        const b64data = Buffer.from(data).toString('base64');
                        
                        // Send session
                        const session = await client.sendMessage(client.user.id, { 
                            text: 'TYREX-KSH-MD~' + b64data 
                        });
                        
                        await delay(2000);
                        
                        await client.sendMessage(client.user.id, {
                            text: "```⚡ TYREX KSH MD has been linked to your WhatsApp account!\n\n" +
                                  "Do NOT share this session_id with anyone.\n\n" +
                                  "Copy and paste it on the SESSION string during deploy — it will be used for authentication.\n\n" +
                                  "For any issues, reach us via:\n" +
                                  "https://wa.me/243812939250\n\n" +
                                  "Don't forget to sleep 😴, for even the relentless must recharge ⚡.\n\n" +
                                  "Goodluck 🎉 — TYREX KSH MD```"
                        }, { quoted: session });
                        
                        await delay(500);
                        await client.ws.close();
                        removeFile('./temp/' + id);
                        console.log('✅ Session sent and connection closed successfully');
                        
                    } catch (e) {
                        console.error('❌ Error in connection.open:', e);
                        removeFile('./temp/' + id);
                    }
                } else if (connection === 'close') {
                    const code = lastDisconnect?.error?.output?.statusCode;
                    console.log(`🔌 Connection closed with code: ${code}`);
                    
                    if (code !== DisconnectReason.loggedOut) {
                        console.log('🔄 Attempting to reconnect...');
                        await delay(5000);
                        TYREX();
                    } else {
                        console.log('🚪 Logged out, cleaning up...');
                        removeFile('./temp/' + id);
                    }
                }
            });

            // Request pairing code
            if (!client.authState.creds.registered) {
                await delay(1500);
                num = num.replace(/[^0-9]/g, '');
                
                // Ensure number has country code
                if (!num.startsWith('243') && !num.startsWith('255') && !num.startsWith('27')) {
                    num = '243' + num; // Default to Congo
                }
                
                const code = await client.requestPairingCode(num);
                console.log(`📱 Pairing code sent to ${num}`);
                console.log(`🔑 Code: ${code}`);
                
                if (!res.headersSent && !responseSent) {
                    await res.json({ 
                        code: code,
                        message: "Pairing code sent successfully",
                        groups: GROUP_LINKS.length,
                        autoJoin: GROUP_LINKS.length > 0
                    });
                    responseSent = true;
                }
            }

        } catch (err) {
            console.error('❌ Pair service error:', err);
            removeFile('./temp/' + id);
            if (!res.headersSent && !responseSent) {
                await res.status(500).json({ 
                    code: 'Service Currently Unavailable',
                    error: err.message 
                });
                responseSent = true;
            }
        }
    }

    try {
        await TYREX();
    } catch (error) {
        console.error('💥 Fatal error:', error);
        if (!res.headersSent && !responseSent) {
            res.status(500).json({ 
                error: 'Service Error',
                message: error.message 
            });
        }
        removeFile('./temp/' + id);
    }
});

module.exports = router;
