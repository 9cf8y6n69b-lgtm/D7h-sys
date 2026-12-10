const fs = require('fs'), path = require('path');
const AdmZip = require('adm-zip');
const { AttachmentBuilder, ActivityType } = require('discord.js');
const db = require('../db');
const { StringSelectMenuBuilder } = require('discord.js');
const { card, row, eph, imgFile, emo, UserError, usage, findChannel, send } = require('../utils');
const { META, CATS, optsUsage } = require('../meta');

const ROOT = path.join(__dirname, '..', '..');
const TYPES = { playing: ActivityType.Playing, streaming: ActivityType.Streaming, watching: ActivityType.Watching, listening: ActivityType.Listening, competing: ActivityType.Competing };
const AR = { لعب: 'playing', بث: 'streaming', مشاهدة: 'watching', استماع: 'listening', منافسة: 'competing' };

function applyStatus(client) {
  const s = db.global().status; if (!s) return;
  client.user.setPresence({ status: 'online', activities: [{ name: s.text, type: TYPES[s.type], ...(s.type === 'streaming' ? { url: s.url } : {}) }] });
}
async function backupCh(client) { const id = process.env.BACKUP_CHANNEL_ID; return id ? client.channels.fetch(id).catch(() => null) : null; }
async function pushDb(client) {
  const ch = await backupCh(client); if (!ch || !fs.existsSync(db.FILE)) return;
  await ch.send({ content: `نسخة إعدادات • <t:${Math.floor(Date.now() / 1e3)}:F>`, files: [new AttachmentBuilder(db.FILE, { name: 'db-backup.json' })] }).catch(() => {});
  const old = (await ch.messages.fetch({ limit: 50 }).catch(() => null))?.filter(m => m.author.id === client.user.id && m.attachments.some(a => a.name === 'db-backup.json'));
  if (old) for (const m of [...old.values()].slice(10)) m.delete().catch(() => {});
}
async function pullDb(client) {
  const ch = await backupCh(client); if (!ch) return false;
  const ms = await ch.messages.fetch({ limit: 50 }).catch(() => null);
  const m = ms?.find(x => x.attachments.some(a => a.name === 'db-backup.json')); if (!m) return false;
  const txt = await (await fetch(m.attachments.find(a => a.name === 'db-backup.json').url)).text();
  JSON.parse(txt); fs.mkdirSync(path.dirname(db.FILE), { recursive: true }); fs.writeFileSync(db.FILE, txt); db.reload(); return true;
}

const commands = [
  { name: 'help', aliases: ['مساعدة', 'اوامر'], category: 'info', async run({ msg, g, client }) {
    const counts = {}; client.commands.forEach(c => { counts[c.category] = (counts[c.category] || 0) + 1; });
    const sel = new StringSelectMenuBuilder().setCustomId('help:cat').setPlaceholder('اختر القسم لعرض أوامره')
      .addOptions(Object.entries(CATS).filter(([k]) => counts[k]).map(([k, v]) => ({ label: v, value: k, description: `${counts[k]} أمر` })));
    await msg.channel.send({ files: [imgFile('help.png', 'help.png')], components: [row(sel)] });
    return { silent: true };
  } },
  { name: 'rules', aliases: ['قوانين', 'القوانين'], category: 'settings', async run({ msg, args }) {
    const ch = findChannel(msg.guild, args[0]) || msg.channel;
    for (const f of ['rules-cover.png', 'rules-list.png', 'wavy-divider.png']) await ch.send({ files: [imgFile(f, f)] });
  } },
  { name: 'say', aliases: ['قل'], category: 'messages', async run({ msg, args, g }) {
    const ch = findChannel(msg.guild, args[0]); const text = args.slice(1).join(' ');
    if (!ch || !text) throw usage(g, 'say <#الروم> <الكلام>');
    await ch.send({ content: text, allowedMentions: { parse: [] } }).catch(() => { throw new UserError('ما قدرت أرسل في هذا الروم.'); });
  } },
  { name: 'setstatus', aliases: ['حالة-البوت'], category: 'settings', async run({ args, g, client }) {
    const t = AR[args[0]] || args[0];
    if (args[0] === 'off') { db.global().status = null; client.user.setPresence({ activities: [] }); db.save(); return; }
    if (!TYPES[t] || !args[1]) throw usage(g, 'setstatus <playing|streaming|watching|listening|competing|off> <النص> [رابط البث لـ streaming]');
    let url; const last = args[args.length - 1];
    if (t === 'streaming') { if (!/^https?:\/\/(www\.)?(twitch\.tv|youtube\.com)/.test(last)) throw new UserError('البث يحتاج رابط تويتش أو يوتيوب في آخر الأمر.'); url = last; args = args.slice(0, -1); }
    db.global().status = { type: t, text: args.slice(1).join(' '), url }; db.save(); applyStatus(client);
  } },
  { name: 'addemoji', aliases: ['ايموجي', 'اضافة-ايموجي'], category: 'settings', async run({ msg, args, g }) {
    const found = [...msg.content.matchAll(/<(a?):(\w+):(\d+)>/g)].map(m => ({ name: m[2], url: `https://cdn.discordapp.com/emojis/${m[3]}.${m[1] ? 'gif' : 'png'}?size=128` }));
    for (const a of msg.attachments.values()) found.push({ name: (args[0] || a.name.split('.')[0]).replace(/\W/g, '_').slice(0, 32), url: a.url });
    if (!found.length && /^https?:\/\//.test(args[0] || '')) found.push({ name: (args[1] || 'emoji').replace(/\W/g, '_'), url: args[0] });
    if (!found.length) throw usage(g, 'addemoji <ايموجي من أي سيرفر> [أكثر من وحد]  — أو رابط/صورة مع اسم');
    let n = 0; for (const e of found) { if (await msg.guild.emojis.create({ attachment: e.url, name: e.name.length < 2 ? e.name + '_' : e.name }).then(() => 1).catch(() => 0)) n++; }
    if (!n) throw new UserError('ما قدرت أضيف الايموجي (السيرفر ممتلئ أو الملف غير صالح).');
  } },
  { name: 'backup', aliases: ['نسخة-احتياطية'], category: 'settings', async run({ msg, client }) {
    const ch = (await backupCh(client)) || msg.channel; const z = new AdmZip();
    z.addLocalFolder(path.join(ROOT, 'src'), 'src'); z.addLocalFolder(path.join(ROOT, 'assets'), 'assets');
    for (const f of ['package.json', '.env.example', 'README.md']) if (fs.existsSync(path.join(ROOT, f))) z.addLocalFile(path.join(ROOT, f));
    if (fs.existsSync(db.FILE)) z.addLocalFile(db.FILE, 'data');
    await ch.send({ content: 'نسخة كاملة: نظام البوت + الإعدادات', files: [new AttachmentBuilder(z.toBuffer(), { name: `bot-backup-${new Date().toISOString().slice(0, 10)}.zip` })] });
    await pushDb(client);
  } },
  { name: 'restore', aliases: ['استرجاع'], category: 'settings', async run({ client }) {
    if (!(await pullDb(client).catch(() => false))) throw new UserError('ما لقيت نسخة في روم النسخ الاحتياطي (BACKUP_CHANNEL_ID).');
  } },
];

function init(client) {
  client.once(require('discord.js').Events.ClientReady, async () => {
    if (!fs.existsSync(db.FILE) && await pullDb(client).catch(() => false)) console.log('تم استرجاع الإعدادات من النسخة الاحتياطية');
    applyStatus(client);
    let last = 0, tm; // نسخة تلقائية بعد أي تعديل (حد أدنى ٥ دقايق)
    db.onSave(() => { clearTimeout(tm); tm = setTimeout(() => { last = Date.now(); pushDb(client); }, Math.max(60000, 300000 - (Date.now() - last))); tm.unref?.(); });
  });
}
async function interaction(i) {
  if (!i.isStringSelectMenu() || i.customId !== 'help:cat') return false;
  const key = i.values[0], g = db.guild(i.guildId), list = [...i.client.commands.values()].filter(c => c.category === key);
  const body = list.map(c => {
    const al = (c.aliases || []).slice(0, 2).map(a => `\`${a}\``).join(' ');
    return `**${c.name}** — ${c.desc || '-'}\n\`${optsUsage(c.name, g.prefix)}\`${al ? `  |  اختصار: ${al}` : ''}`;
  }).join('\n\n');
  await i.reply(eph(`## ${CATS[key]}\n${body}\n\n-# تقدر تستخدمها بالبادئة \`${g.prefix}\` أو بالسلاش \`/\``));
  return true;
}
module.exports = { commands, init, interaction };
