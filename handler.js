const fs = require('fs');
const path = require('path');
const config = require('./config');

let logoBuf = null;
try { logoBuf = fs.readFileSync(path.join(__dirname, 'public', 'logo.jpg')); } catch {}
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const ytdl = require('@distube/ytdl-core');
const yts = require('yt-search');

// ---------- Har user (bot number) ki apni settings ----------
let db = {};
try {
  if (fs.existsSync(config.dataFile)) db = JSON.parse(fs.readFileSync(config.dataFile));
} catch {}
const save = () => {
  try { fs.writeFileSync(config.dataFile, JSON.stringify(db, null, 2)); } catch {}
};
function getState(botNum) {
  db[botNum] = {
    autoReact: config.autoReact,
    antiLink: config.antiLink,
    antiDelete: config.antiDelete,
    antiVV: false,
    welcomeGroups: {},
    mutedBot: false,
    ...(db[botNum] || {}),
  };
  return db[botNum];
}

// Har bot ke recent messages (delete recover ke liye, sirf memory me)
const caches = {};
function getCache(botNum) {
  if (!caches[botNum]) caches[botNum] = new Map();
  return caches[botNum];
}

// View-once media nikalna
function findMedia(msg = {}, onlyViewOnce) {
  const w = msg.viewOnceMessageV2?.message || msg.viewOnceMessage?.message || msg.viewOnceMessageV2Extension?.message;
  const inner = w || msg;
  const pick = (k, type) => inner[k] && (!onlyViewOnce || w || inner[k].viewOnce) ? { type, media: inner[k] } : null;
  return pick('imageMessage', 'image') || pick('videoMessage', 'video') || pick('audioMessage', 'audio');
}

async function sendMedia(sock, jid, found, caption) {
  const stream = await downloadContentFromMessage(found.media, found.type);
  const buf = await streamToBuffer(stream);
  const content =
    found.type === 'image' ? { image: buf, caption }
    : found.type === 'video' ? { video: buf, caption }
    : { audio: buf, mimetype: 'audio/mp4', ptt: !!found.media.ptt };
  await sock.sendMessage(jid, content);
}

const rand = (arr) => arr[Math.floor(Math.random() * arr.length)];
const num = (jid = '') => jid.split('@')[0].split(':')[0];
const startTime = Date.now();

function uptime() {
  const s = Math.floor((Date.now() - startTime) / 1000);
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m ${s % 60}s`;
}

function getText(m) {
  const msg = m.message || {};
  return (
    msg.conversation ||
    msg.extendedTextMessage?.text ||
    msg.imageMessage?.caption ||
    msg.videoMessage?.caption ||
    ''
  );
}

async function streamToBuffer(stream) {
  const chunks = [];
  for await (const c of stream) chunks.push(c);
  return Buffer.concat(chunks);
}

// ---------- Menu ----------
function menuText(p, botNum) {
  return `╔═══════☠️═══════╗
   *ZAMIN V2 MD BOT*
╚═══════☠️═══════╝

⚠️ *DANGER MODE: ON* ⚠️
👑 Owner: wa.me/${botNum}
🛠️ Creator: wa.me/${config.creatorNumber}
⚡ Prefix: ${p}
⏱️ Uptime: ${uptime()}

┏━━━━━━ ☠️ *MAIN* ☠️ ━━━━━━┓
┃ ${p}menu
┃ ${p}ping
┃ ${p}alive
┃ ${p}owner
┃ ${p}channel
┗━━━━━━━━━━━━━━━━━━┛

┏━━━━ 📥 *DOWNLOADER* 📥 ━━━━┓
┃ ${p}play <song name>
┃ ${p}video <name / YouTube link>
┃ ${p}ytmp3 <YouTube link>
┃ ${p}ytmp4 <YouTube link>
┗━━━━━━━━━━━━━━━━━━┛

┏━━━━ 👥 *GROUP* 👥 ━━━━┓
┃ ${p}tagall
┃ ${p}hidetag <text>
┃ ${p}kick @user
┃ ${p}promote @user
┃ ${p}demote @user
┃ ${p}mute / ${p}unmute
┃ ${p}link
┃ ${p}groupinfo
┃ ${p}welcome on/off
┃ ${p}antilink on/off
┗━━━━━━━━━━━━━━━━━━┛

┏━━━━ 👁️ *PRIVACY* 👁️ ━━━━┓
┃ ${p}vv (view-once par reply)
┃ ${p}antivv on/off
┃ ${p}antidelete on/off
┗━━━━━━━━━━━━━━━━━━┛

┏━━━━ 👑 *OWNER* 👑 ━━━━┓
┃ ${p}autoreact on/off
┃ ${p}botmute on/off
┗━━━━━━━━━━━━━━━━━━┛

📢 *Telegram:* ${config.telegram}
▶️ *YouTube:* ${config.youtube}

☠️ _Powered by ZAMIN V2 MD_ ☠️`;
}

// ---------- Group welcome / goodbye ----------
async function handleGroupUpdate(sock, { id, participants, action }) {
  const botNum = num(sock.user?.id);
  const state = getState(botNum);
  if (state.welcomeGroups[id] === false) return;
  if (state.welcomeGroups[id] === undefined && !config.welcome) return;
  const meta = await sock.groupMetadata(id);
  for (const p of participants) {
    const jid = typeof p === 'string' ? p : p.id;
    let pp;
    try { pp = await sock.profilePictureUrl(jid, 'image'); } catch {}
    if (action === 'add') {
      const caption = `☠️ *WELCOME* ☠️\n\n@${num(jid)} *${meta.subject}* me khush aamdeed! 🔥\n\n📜 Group ke rules follow karo.\n👥 Members: ${meta.participants.length}`;
      if (pp) await sock.sendMessage(id, { image: { url: pp }, caption, mentions: [jid] });
      else await sock.sendMessage(id, { text: caption, mentions: [jid] });
    } else if (action === 'remove') {
      await sock.sendMessage(id, {
        text: `👋 @${num(jid)} group chor gaya. Allah Hafiz! 💔`,
        mentions: [jid],
      });
    }
  }
}

// ---------- Commands ----------
async function handleMessage(sock, m) {
  if (!m.message || !sock.user) return;
  const from = m.key.remoteJid;
  if (from === 'status@broadcast') return;

  const botNum = num(sock.user.id);
  const state = getState(botNum);
  const selfJid = botNum + '@s.whatsapp.net';
  const cache = getCache(botNum);

  // Delete kiya hua message wapas (sirf owner ki apni chat me aata hai)
  const proto = m.message.protocolMessage;
  if (proto && proto.type === 0) {
    if (state.antiDelete && !m.key.fromMe) {
      const old = cache.get(proto.key?.id);
      if (old) {
        const who = num(old.key.participant || old.key.remoteJid);
        const where = old.key.remoteJid.endsWith('@g.us') ? 'Group' : 'Chat';
        await sock.sendMessage(selfJid, {
          text: `🗑️ *Deleted message recovered*\n👤 From: @${who}\n📍 ${where}: ${num(old.key.remoteJid)}`,
          mentions: [who + '@s.whatsapp.net'],
        });
        await sock.sendMessage(selfJid, { forward: old }).catch(() => {});
      }
    }
    return;
  }

  // Message cache + auto view-once save
  if (!m.key.fromMe) {
    cache.set(m.key.id, m);
    if (cache.size > 1000) cache.delete(cache.keys().next().value);
    if (state.antiVV) {
      const vo = findMedia(m.message, true);
      if (vo) {
        const who = num(m.key.participant || m.key.remoteJid);
        await sendMedia(sock, selfJid, vo, `👁️ View-once saved\nFrom: ${who}`).catch(() => {});
      }
    }
  }

  const isGroup = from.endsWith('@g.us');
  const sender = isGroup ? m.key.participant || m.participant : from;
  const senderNum = num(sender);
  const isOwner = m.key.fromMe || senderNum === botNum;
  const text = getText(m).trim();

  // Auto react
  if (state.autoReact && !m.key.fromMe && text) {
    sock.sendMessage(from, { react: { text: rand(config.reactEmojis), key: m.key } }).catch(() => {});
  }

  // Group data
  let isAdmin = false, isBotAdmin = false, meta = null;
  if (isGroup) {
    meta = await sock.groupMetadata(from);
    const admins = meta.participants.filter((x) => x.admin).map((x) => num(x.id));
    isAdmin = admins.includes(senderNum) || isOwner;
    isBotAdmin = admins.includes(botNum);
  }

  // Anti link
  if (isGroup && state.antiLink && /(https?:\/\/|chat\.whatsapp\.com)/i.test(text) && !isAdmin && !m.key.fromMe) {
    if (isBotAdmin) {
      await sock.sendMessage(from, { delete: m.key });
      await sock.sendMessage(from, {
        text: `🚫 @${senderNum} link bhejna mana hai!`,
        mentions: [sender],
      });
      await sock.groupParticipantsUpdate(from, [sender], 'remove').catch(() => {});
    }
    return;
  }

  if (!text.startsWith(config.prefix)) return;
  if (state.mutedBot && !isOwner) return;

  const [cmdRaw, ...args] = text.slice(config.prefix.length).split(/\s+/);
  const cmd = cmdRaw.toLowerCase();
  const q = args.join(' ');
  const reply = (t, extra = {}) => sock.sendMessage(from, { text: t, ...extra }, { quoted: m });

  const needGroup = () => (!isGroup ? (reply('❌ Ye command sirf group me chalti hai.'), true) : false);
  const needAdmin = () => (!isAdmin ? (reply('❌ Sirf admins ye command use kar sakte hain.'), true) : false);
  const needBotAdmin = () => (!isBotAdmin ? (reply('❌ Pehle bot ko group admin banao.'), true) : false);
  const needOwner = () => (!isOwner ? (reply('❌ Sirf owner ye command use kar sakta hai.'), true) : false);

  const mentioned =
    m.message.extendedTextMessage?.contextInfo?.mentionedJid ||
    (m.message.extendedTextMessage?.contextInfo?.participant
      ? [m.message.extendedTextMessage.contextInfo.participant]
      : []);

  switch (cmd) {
    case 'menu':
    case 'help':
    case 'start':
      if (logoBuf)
        return sock.sendMessage(from, { image: logoBuf, caption: menuText(config.prefix, botNum) }, { quoted: m });
      return reply(menuText(config.prefix, botNum));

    case 'channel':
    case 'support':
      return reply(`📢 *Telegram:* ${config.telegram}\n▶️ *YouTube:* ${config.youtube}\n\n☠️ Join karo aur subscribe karo!`);

    case 'ping': {
      const t = Date.now();
      await reply('🏓 Pong!');
      return reply(`⚡ Speed: ${Date.now() - t} ms`);
    }

    case 'alive':
      return reply(`☠️ *${config.botName}* zinda hai!\n⏱️ Uptime: ${uptime()}`);

    case 'owner':
      return reply(`👑 Owner: wa.me/${botNum}\n🛠️ Creator: wa.me/${config.creatorNumber}`);

    // ---------- Downloader ----------
    case 'play':
    case 'song':
    case 'ytmp3':
    case 'video':
    case 'ytmp4': {
      if (!q) return reply(`❌ Naam ya link do.\nMisal: ${config.prefix}${cmd} despacito`);
      const isAudio = ['play', 'song', 'ytmp3'].includes(cmd);
      await reply('⏳ Download ho raha hai, thora intezar karo...');
      try {
        let url = q;
        let title = '';
        if (!ytdl.validateURL(q)) {
          const r = await yts(q);
          const v = r.videos[0];
          if (!v) return reply('❌ Kuch nahi mila.');
          url = v.url;
          title = v.title;
        }
        const info = await ytdl.getInfo(url);
        title = title || info.videoDetails.title;
        if (Number(info.videoDetails.lengthSeconds) > 20 * 60)
          return reply('❌ Video 20 minute se lambi hai.');

        const stream = isAudio
          ? ytdl(url, { filter: 'audioonly', quality: 'highestaudio' })
          : ytdl(url, { quality: '18' });
        const buf = await streamToBuffer(stream);
        if (buf.length > config.maxVideoMB * 1024 * 1024)
          return reply(`❌ File ${config.maxVideoMB}MB se bari hai.`);

        if (isAudio) {
          await sock.sendMessage(from, { audio: buf, mimetype: 'audio/mp4', fileName: title + '.mp3' }, { quoted: m });
        } else {
          await sock.sendMessage(from, { video: buf, caption: `🎬 ${title}\n\n☠️ ${config.botName}` }, { quoted: m });
        }
      } catch (e) {
        console.log('DL error:', e.message);
        return reply('❌ Download fail ho gaya. Dobara try karo ya dusra link do.');
      }
      return;
    }

    // ---------- Group ----------
    case 'tagall': {
      if (needGroup() || needAdmin()) return;
      const list = meta.participants.map((x) => x.id);
      const body = `📢 *TAG ALL*\n${q ? '💬 ' + q + '\n' : ''}\n` + list.map((j) => `☠️ @${num(j)}`).join('\n');
      return sock.sendMessage(from, { text: body, mentions: list }, { quoted: m });
    }

    case 'hidetag': {
      if (needGroup() || needAdmin()) return;
      return sock.sendMessage(from, { text: q || '👀', mentions: meta.participants.map((x) => x.id) });
    }

    case 'kick':
    case 'promote':
    case 'demote': {
      if (needGroup() || needAdmin() || needBotAdmin()) return;
      if (!mentioned.length) return reply(`❌ User ko mention ya reply karo.\nMisal: ${config.prefix}${cmd} @user`);
      const act = cmd === 'kick' ? 'remove' : cmd;
      await sock.groupParticipantsUpdate(from, mentioned, act);
      return reply('✅ Ho gaya!');
    }

    case 'mute':
    case 'unmute': {
      if (needGroup() || needAdmin() || needBotAdmin()) return;
      await sock.groupSettingUpdate(from, cmd === 'mute' ? 'announcement' : 'not_announcement');
      return reply(cmd === 'mute' ? '🔇 Group band (sirf admins likh sakte hain).' : '🔊 Group khul gaya.');
    }

    case 'link': {
      if (needGroup() || needAdmin() || needBotAdmin()) return;
      const code = await sock.groupInviteCode(from);
      return reply(`🔗 https://chat.whatsapp.com/${code}`);
    }

    case 'groupinfo': {
      if (needGroup()) return;
      const admins = meta.participants.filter((x) => x.admin).length;
      return reply(`👥 *${meta.subject}*\n\nMembers: ${meta.participants.length}\nAdmins: ${admins}\n\n📝 ${meta.desc || 'No description'}`);
    }

    case 'welcome': {
      if (needGroup() || needAdmin()) return;
      if (!['on', 'off'].includes(q)) return reply(`Use: ${config.prefix}welcome on/off`);
      state.welcomeGroups[from] = q === 'on';
      save();
      return reply(`✅ Welcome ${q.toUpperCase()}`);
    }

    case 'antilink': {
      if (needGroup() || needAdmin()) return;
      if (!['on', 'off'].includes(q)) return reply(`Use: ${config.prefix}antilink on/off`);
      state.antiLink = q === 'on';
      save();
      return reply(`✅ Anti-link ${q.toUpperCase()} (bot ka admin hona zaroori hai)`);
    }

    // ---------- Privacy ----------
    case 'vv': {
      if (needOwner()) return;
      const quoted = m.message.extendedTextMessage?.contextInfo?.quotedMessage;
      const found = quoted && findMedia(quoted, false);
      if (!found) return reply('❌ View-once photo/video par reply karke likho: ' + config.prefix + 'vv');
      try {
        await sendMedia(sock, selfJid, found, '👁️ View-once saved');
        return reply('✅ Aapki apni chat (Message yourself) me bhej diya.');
      } catch (e) {
        console.log('vv error:', e.message);
        return reply('❌ Ye media ab download nahi ho saka.');
      }
    }

    case 'antivv':
    case 'antidelete': {
      if (needOwner()) return;
      if (!['on', 'off'].includes(q)) return reply(`Use: ${config.prefix}${cmd} on/off`);
      state[cmd === 'antivv' ? 'antiVV' : 'antiDelete'] = q === 'on';
      save();
      return reply(`✅ ${cmd} ${q.toUpperCase()}`);
    }

    // ---------- Owner ----------
    case 'autoreact': {
      if (needOwner()) return;
      if (!['on', 'off'].includes(q)) return reply(`Use: ${config.prefix}autoreact on/off`);
      state.autoReact = q === 'on';
      save();
      return reply(`✅ Auto React ${q.toUpperCase()}`);
    }

    case 'botmute': {
      if (needOwner()) return;
      if (!['on', 'off'].includes(q)) return reply(`Use: ${config.prefix}botmute on/off`);
      state.mutedBot = q === 'on';
      save();
      return reply(`✅ Bot mute ${q.toUpperCase()} (sirf owner use kar sakega)`);
    }
  }
}

module.exports = { handleMessage, handleGroupUpdate };
