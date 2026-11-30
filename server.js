const http = require('http');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const manager = require('./manager');

const hits = new Map(); // ip -> [timestamps]
function limited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  list.push(now);
  hits.set(ip, list);
  return list.length > 5;
}

function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve) => {
    let b = '';
    req.on('data', (c) => { b += c; if (b.length > 2000) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(b || '{}')); } catch { resolve({}); } });
  });
}

const validNumber = (n) => /^\d{10,15}$/.test(n);

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');

  if (req.method === 'GET' && url.pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(fs.readFileSync(path.join(__dirname, 'public', 'index.html')));
  }

  if (req.method === 'GET' && url.pathname === '/logo.jpg') {
    res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' });
    return res.end(fs.readFileSync(path.join(__dirname, 'public', 'logo.jpg')));
  }

  if (req.method === 'GET' && url.pathname === '/api/links') {
    return json(res, 200, { telegram: config.telegram, youtube: config.youtube });
  }

  if (req.method === 'POST' && url.pathname === '/api/pair') {
    const ip = req.headers['x-forwarded-for']?.split(',')[0] || req.socket.remoteAddress;
    if (limited(ip)) return json(res, 429, { error: 'Bohot requests. 10 minute baad try karo.' });
    const body = await readBody(req);
    const number = String(body.number || '').replace(/\D/g, '');
    if (!validNumber(number))
      return json(res, 400, { error: 'Number country code ke sath likho, misal 923001234567' });
    try {
      return json(res, 200, await manager.pair(number));
    } catch (e) {
      console.log('pair error:', e.message);
      return json(res, e.status || 500, { error: e.status ? e.message : 'Code nahi ban saka. Number check karo aur dobara try karo.' });
    }
  }

  if (req.method === 'GET' && url.pathname === '/api/status') {
    const number = (url.searchParams.get('number') || '').replace(/\D/g, '');
    if (!validNumber(number)) return json(res, 400, { error: 'bad number' });
    return json(res, 200, manager.status(number));
  }

  res.writeHead(404);
  res.end('Not found');
});

const PORT = Number(process.env.PORT) || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`${config.botName} web server chal raha hai, PORT = ${PORT}`);
  manager.restoreAll();
});
