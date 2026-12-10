const { AttachmentBuilder } = require('discord.js');
const path = require('path');
const db = require('../db');
const { card, usage, UserError, findChannel, send, asset } = require('../utils');

const norm = s => s.toLowerCase().replace(/[\u064B-\u065F\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').trim();
const cool = new Map();
const isImg = a => a.contentType?.startsWith('image/') || /\.(png|jpe?g|gif|webp)$/i.test(a.name || '');
const tog = (a, v) => { const i = a.indexOf(v); i < 0 ? a.push(v) : a.splice(i, 1); return i < 0; };

const commands = [
  { name: 'autoreply', aliases: ['رد-تلقائي', 'ردود'], category: 'settings', async run({ msg, args, g }) {
    const op = args[0], rest = args.slice(1).join(' ');
    if (op === 'list') { if (!g.autoreplies.length) throw new UserError('ما فيه ردود.'); await send(msg, '### الردود التلقائية\n' + g.autoreplies.map(a => `\`${a.t}\` ← ${a.r.slice(0, 80)}`).join('\n')); return { silent: true }; }
    if (op === 'remove') { const i = g.autoreplies.findIndex(a => norm(a.t) === norm(rest)); if (i < 0) throw new UserError('الرد غير موجود.'); g.autoreplies.splice(i, 1); db.save(); return; }
    const [t, ...r] = rest.split('|'); if (op !== 'add' || !t?.trim() || !r.join('|').trim()) throw usage(g, 'autoreply add <الكلمة> | <الرد>   — أو remove <الكلمة> — أو list');
    g.autoreplies.push({ t: t.trim(), r: r.join('|').trim() }); db.save();
  } },
  { name: 'autoline', aliases: ['خط-تلقائي'], category: 'settings', async run({ msg, args, g }) {
    const c = findChannel(msg.guild, args[0]); if (!c) throw usage(g, 'autoline <#روم>   (مرة تفعل ومرة تعطل)');
    tog(g.autoline.channels, c.id); db.save();
  } },
  { name: 'setline', aliases: ['صورة-الخط'], category: 'settings', async run({ args, g }) {
    if (args[0] !== 'default' && !/^https?:\/\//.test(args[0] || '')) throw usage(g, 'setline <رابط الصورة|default>');
    g.autoline.image = args[0] === 'default' ? '' : args[0]; db.save();
  } },
  { name: 'autoreact', aliases: ['رياكشن-تلقائي'], category: 'settings', async run({ msg, args, g }) {
    const c = findChannel(msg.guild, args[0]); if (!c) throw usage(g, 'autoreact <#روم> <text|image|all> <الايموجيات...>   — أو autoreact <#روم> off');
    if (args[1] === 'off') { delete g.autoreact[c.id]; db.save(); return; }
    const type = args[1], emojis = args.slice(2);
    if (!['text', 'image', 'all'].includes(type) || !emojis.length) throw usage(g, 'autoreact <#روم> <text|image|all> <الايموجيات...>');
    g.autoreact[c.id] = { type, emojis }; db.save();
  } },
];

function init(client) {
  client.on('messageCreate', async msg => {
    if (!msg.guild || msg.author.id === client.user.id) return;
    const g = db.guild(msg.guildId), hasImg = msg.attachments.some(isImg);
    // خط تلقائي
    if (g.autoline.channels.includes(msg.channelId)) {
      const files = g.autoline.image ? [new AttachmentBuilder(g.autoline.image, { name: 'line.png' })] : [new AttachmentBuilder(path.join(__dirname, '..', '..', 'assets', 'divider.png'), { name: 'line.png' })];
      msg.channel.send({ files }).catch(() => {});
    }
    // رياكشن تلقائي
    const ar = g.autoreact[msg.channelId];
    if (ar && !msg.author.bot) {
      const ok = ar.type === 'all' || (ar.type === 'image' ? hasImg : (!hasImg && msg.content));
      if (ok) for (const e of ar.emojis) { await msg.react(e).catch(() => {}); }
    }
    // ردود تلقائية
    if (msg.author.bot || !msg.content || msg.content.startsWith(g.prefix)) return;
    const hit = g.autoreplies.find(a => norm(a.t) === norm(msg.content));
    if (hit) {
      const k = msg.channelId + hit.t; if (Date.now() - (cool.get(k) || 0) < 3000) return; cool.set(k, Date.now());
      msg.reply({ ...card(hit.r.replace(/{user}/g, `<@${msg.author.id}>`)), allowedMentions: { parse: [], repliedUser: false } }).catch(() => {});
    }
  });
}
module.exports = { commands, init };
