const fs = require('fs');
const path = require('path');
const pino = require('pino');
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  Browsers,
} = require('@whiskeysockets/baileys');
const config = require('./config');
const { handleMessage, handleGroupUpdate } = require('./handler');

// number -> { sock, connected, timer }
const sessions = new Map();

const dirOf = (number) => path.join(config.sessionDir, number);

async function connect(number) {
  const { state, saveCreds } = await useMultiFileAuthState(dirOf(number));
  const { version } = await fetchLatestBaileysVersion();

  const sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'silent' }),
    browser: Browsers.ubuntu('Chrome'),
    printQRInTerminal: false,
    markOnlineOnConnect: false,
  });

  const entry = sessions.get(number) || { connected: false };
  entry.sock = sock;
  sessions.set(number, entry);

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
    // Purana socket ho to ignore karo
    if (sessions.get(number)?.sock !== sock) return;

    if (connection === 'open') {
      entry.connected = true;
      if (entry.timer) clearTimeout(entry.timer);
      console.log(`[${number}] connected`);
      const me = (sock.user?.id || '').split(':')[0].split('@')[0];
      const caption = `☠️ *${config.botName}* connect ho gaya!\n\nMenu dekhne ke liye likho: *${config.prefix}menu*\n\n📢 Telegram: ${config.telegram}\n▶️ YouTube: ${config.youtube}`;
      let logo = null;
      try { logo = fs.readFileSync(path.join(__dirname, 'public', 'logo.jpg')); } catch {}
      sock
        .sendMessage(me + '@s.whatsapp.net', logo ? { image: logo, caption } : { text: caption })
        .catch(() => {});
    }

    if (connection === 'close') {
      entry.connected = false;
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) {
        console.log(`[${number}] logged out`);
        destroy(number);
        return;
      }
      setTimeout(() => {
        if (sessions.get(number)?.sock === sock) connect(number).catch(() => {});
      }, 3000);
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const msg of messages) {
      try {
        await handleMessage(sock, msg);
      } catch (e) {
        console.log(`[${number}] message error:`, e.message);
      }
    }
  });

  sock.ev.on('group-participants.update', async (u) => {
    try {
      await handleGroupUpdate(sock, u);
    } catch (e) {
      console.log(`[${number}] group error:`, e.message);
    }
  });

  return sock;
}

function destroy(number) {
  const e = sessions.get(number);
  sessions.delete(number);
  if (e?.timer) clearTimeout(e.timer);
  try { e?.sock?.end(undefined); } catch {}
  try { fs.rmSync(dirOf(number), { recursive: true, force: true }); } catch {}
}

async function pair(number) {
  const existing = sessions.get(number);
  if (existing?.connected) return { connected: true };
  if (!existing && sessions.size >= config.maxUsers) {
    const err = new Error('Server full hai. Baad me try karo.');
    err.status = 503;
    throw err;
  }

  // Naye sire se shuru
  if (existing) destroy(number);
  sessions.set(number, { connected: false });

  const sock = await connect(number);
  await new Promise((r) => setTimeout(r, 2500));
  const code = await sock.requestPairingCode(number);

  // 3 minute me link na hua to session hata do
  const entry = sessions.get(number);
  entry.timer = setTimeout(() => {
    const e = sessions.get(number);
    if (e && !e.connected) destroy(number);
  }, 3 * 60 * 1000);

  return { code: code.match(/.{1,4}/g).join('-') };
}

function status(number) {
  const e = sessions.get(number);
  return { exists: !!e, connected: !!e?.connected };
}

// Server restart ke baad purane users ko wapis connect karo
async function restoreAll() {
  if (!fs.existsSync(config.sessionDir)) return;
  const nums = fs.readdirSync(config.sessionDir).filter((n) => /^\d{10,15}$/.test(n));
  for (const n of nums) {
    sessions.set(n, { connected: false });
    connect(n).catch((e) => console.log(`[${n}] restore error:`, e.message));
    await new Promise((r) => setTimeout(r, 1500));
  }
  console.log(`Restored ${nums.length} session(s)`);
}

module.exports = { pair, status, restoreAll, count: () => sessions.size };
