require('dotenv').config();

module.exports = {
  botName: 'ZAMIN V2 MD',
  telegram: 'https://t.me/KINGPROFESSORBACK',
  youtube: 'https://www.youtube.com/@PROXZAMIN-z9l',
  prefix: process.env.PREFIX || '.',
  // Bot banane wale (aap) ka number, menu me creator ke tor par dikhega
  creatorNumber: (process.env.OWNER_NUMBER || '923000000000').replace(/\D/g, ''),
  autoReact: (process.env.AUTO_REACT || 'true') === 'true',
  reactEmojis: ['❤️', '🔥', '😎', '💀', '⚡', '👑', '😈', '🥵', '💯', '☠️'],
  antiDelete: (process.env.ANTI_DELETE || 'true') === 'true',
  welcome: (process.env.WELCOME || 'true') === 'true',
  antiLink: (process.env.ANTI_LINK || 'false') === 'true',
  sessionDir: process.env.SESSION_DIR || './sessions',
  dataFile: process.env.DATA_FILE || './data.json',
  maxUsers: Number(process.env.MAX_USERS || 30),
  maxVideoMB: 60,
};
