const path = require('path'), crypto = require('crypto');
const express = require('express');
const db = require('../db');
const { TYPES } = require('./logs');

const ROOTS = ['prefix', 'perms', 'aliases', 'highRole', 'warnRole', 'special', 'protect', 'logs', 'welcome', 'autoreplies', 'blacklist', 'tickets', 'prison', 'autoline', 'autoreact', 'custom'];
const BLOCK = ['tickets.open', 'tickets.seq', 'prison.jailed', 'blacklist.list', 'custom.map'];

function init(client) {
  if (!process.env.DASH_PASSWORD) return console.log('لوحة التحكم معطلة (ضع DASH_PASSWORD في .env)');
  const app = express(), sessions = new Set();
  app.use(express.json({ limit: '1mb' }));
  app.get('/', (_, r) => r.sendFile(path.join(__dirname, '..', '..', 'public', 'index.html')));
  app.post('/api/login', (q, r) => {
    if (q.body.password !== process.env.DASH_PASSWORD) return r.status(401).json({ error: 'كلمة المرور خطأ' });
    const t = crypto.randomUUID(); sessions.add(t); r.json({ token: t });
  });
  app.use('/api', (q, r, n) => sessions.has(q.headers['x-token']) ? n() : r.status(401).json({ error: 'unauth' }));
  app.get('/api/guilds', (_, r) => r.json(client.guilds.cache.map(g => ({ id: g.id, name: g.name }))));
  const guildOf = (q, r) => { const g = client.guilds.cache.get(q.params.id); if (!g) r.status(404).json({ error: 'not found' }); return g; };
  app.get('/api/g/:id', async (q, r) => {
    const guild = guildOf(q, r); if (!guild) return;
    const cfg = db.guild(guild.id), safe = {}; ROOTS.forEach(k => safe[k] = cfg[k]);
    r.json({
      config: safe,
      meta: {
        roles: guild.roles.cache.filter(x => x.id !== guild.id && !x.managed).sort((a, b) => b.position - a.position).map(x => ({ id: x.id, name: x.name })),
        channels: guild.channels.cache.filter(c => [0, 2, 4, 5, 13].includes(c.type)).map(c => ({ id: c.id, name: c.name, type: c.type })),
        emojis: guild.emojis.cache.map(e => ({ str: e.toString(), name: e.name, url: e.imageURL() })),
        commands: [...client.commands.values()].map(c => ({ name: c.name, category: c.category })),
        logTypes: TYPES,
      },
    });
  });
  app.put('/api/g/:id', (q, r) => {
    const guild = guildOf(q, r); if (!guild) return;
    const { path: p, value } = q.body, parts = String(p || '').split('.');
    if (!parts.every(x => /^[A-Za-z0-9_]+$/.test(x)) || !ROOTS.includes(parts[0]) || BLOCK.includes(p) || parts.some(x => ['__proto__', 'constructor', 'prototype'].includes(x))) return r.status(400).json({ error: 'مسار غير مسموح' });
    let o = db.guild(guild.id);
    for (const k of parts.slice(0, -1)) { if (typeof o[k] !== 'object' || o[k] === null) o[k] = {}; o = o[k]; }
    o[parts.at(-1)] = value; db.save(); r.json({ ok: true });
  });
  app.get('/api/bot', (_, r) => r.json(db.global().status || {}));
  app.put('/api/bot', (q, r) => {
    const { type, text, url } = q.body;
    db.global().status = type && text ? { type, text, url } : null; db.save();
    const T = { playing: 0, streaming: 1, listening: 2, watching: 3, competing: 5 };
    client.user.setPresence({ status: 'online', activities: type && text ? [{ name: text, type: T[type], ...(type === 'streaming' ? { url } : {}) }] : [] });
    r.json({ ok: true });
  });
  app.listen(process.env.PORT || 3000, () => console.log(`لوحة التحكم: http://localhost:${process.env.PORT || 3000}`));
}
module.exports = { init };
