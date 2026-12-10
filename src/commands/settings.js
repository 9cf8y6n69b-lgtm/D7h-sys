const { UserError, idOf, getMember, findRole, findChannel, checkRole, usage, send } = require('../utils');
const db = require('../db');

const toggle = (arr, v) => { const i = arr.indexOf(v); i < 0 ? arr.push(v) : arr.splice(i, 1); return i < 0; };
const FEATURES = { badwords: 'فلتر الكلمات', spam: 'السبام', invites: 'الدعوات', links: 'الروابط', repeat: 'تكرار الكلام', imgmulti: 'الصور في أكثر من روم' };
const SPECIAL = { images: ['صور', 'صور'], here: ['هير', 'هير'], live: ['لايف', 'لايف'] };

const cmds = [
  { name: 'setprefix', aliases: ['بادئة', 'تغيير-البادئة'], category: 'settings', async run({ args, g }) {
    if (!args[0] || args[0].length > 3) throw new UserError('اكتب بادئة من ١ إلى ٣ رموز.');
    g.prefix = args[0]; db.save();
  } },
  { name: 'perm', aliases: ['صلاحية', 'صلاحيات'], category: 'settings', async run({ msg, args, g, client }) {
    const cmd = client.commands.get((args[0] || '').toLowerCase()) || client.aliasMap.get((args[0] || '').toLowerCase());
    if (!cmd) throw usage(g, 'perm <الأمر> <@رتبة ...|clear>');
    if (!args[1]) {
      const r = g.perms[cmd.name] || [];
      await send(msg, `**${cmd.name}** يستخدمه: ${r.length ? r.map(x => `<@&${x}>`).join(' ') : 'الأدمن فقط (افتراضي)'}`);
      return { silent: true };
    }
    if (args[1] === 'clear' || args[1] === 'مسح') delete g.perms[cmd.name];
    else {
      const roles = args.slice(1).map(a => findRole(msg.guild, a)).filter(Boolean);
      if (!roles.length) throw new UserError('ما لقيت الرتب.');
      g.perms[cmd.name] = roles.map(r => r.id);
    }
    db.save();
  } },
  { name: 'highrole', aliases: ['رتبة-عليا', 'الرتبة-العليا'], category: 'settings', async run({ msg, args, g }) {
    const r = findRole(msg.guild, args.join(' ')); if (!r) throw usage(g, 'highrole <الرتبة>');
    g.highRole = r.id; db.save();
  } },
  { name: 'setwarnrole', aliases: ['رتبة-التحذير'], category: 'settings', async run({ msg, args, g }) {
    const r = findRole(msg.guild, args.join(' ')); if (!r) throw usage(g, 'setwarnrole <الرتبة>');
    g.warnRole = r.id; db.save();
  } },
  { name: 'alias', aliases: ['اختصار', 'اختصارات'], category: 'settings', async run({ msg, args, g, client }) {
    const [op, a, c] = args;
    if (op === 'list' || op === 'عرض') {
      const e = Object.entries(g.aliases); if (!e.length) throw new UserError('ما فيه اختصارات.');
      await send(msg, '### الاختصارات\n' + e.map(([k, v]) => `\`${k}\` ← \`${v}\``).join('\n')); return { silent: true };
    }
    if ((op === 'add' || op === 'اضافة') && a && c) {
      const cmd = client.commands.get(c.toLowerCase()) || client.aliasMap.get(c.toLowerCase());
      if (!cmd) throw new UserError('الأمر غير موجود.');
      g.aliases[a.toLowerCase()] = cmd.name;
    } else if ((op === 'remove' || op === 'حذف') && a) {
      if (!g.aliases[a.toLowerCase()]) throw new UserError('الاختصار غير موجود.');
      delete g.aliases[a.toLowerCase()];
    } else throw usage(g, 'alias add <الاختصار> <الأمر> | alias remove <الاختصار> | alias list');
    db.save();
  } },
  { name: 'setspecial', aliases: ['تحديد-رتبة-خاصة'], category: 'settings', async run({ msg, args, g }) {
    const k = args[0], r = findRole(msg.guild, args.slice(1).join(' '));
    if (!SPECIAL[k] || !r) throw usage(g, 'setspecial <images|here|live> <الرتبة>');
    g.special[k] = r.id; db.save();
  } },
  { name: 'blockimg', aliases: ['بلوك-صور'], category: 'admin', async run({ msg, args, g }) {
    const id = idOf(args[0]); if (!id) throw usage(g, 'blockimg <@العضو>');
    toggle(g.blockedImg, id); db.save();
  } },
  { name: 'blockvoice', aliases: ['بلوك-فويس'], category: 'admin', async run({ msg, args, g }) {
    const id = idOf(args[0]); if (!id) throw usage(g, 'blockvoice <@العضو>');
    toggle(g.blockedVoice, id); db.save();
    const m = await getMember(msg.guild, id); if (m?.voice.channelId && g.blockedVoice.includes(id)) m.voice.disconnect().catch(() => {});
  } },
  { name: 'protect', aliases: ['حماية'], category: 'protection', async run({ msg, args, g }) {
    const [f, s, n] = args;
    if (!f) {
      await send(msg, '### الحماية\n' + Object.entries(FEATURES).map(([k, v]) => `${g.protect[k].on ? '🟢' : '🔴'} **${v}** — \`${k}\``).join('\n')
        + `\n\nالتشغيل: \`${g.prefix}protect <الاسم> on|off\``); return { silent: true };
    }
    if (!FEATURES[f]) throw new UserError('اسم الحماية غير صحيح: ' + Object.keys(FEATURES).join(' / '));
    if (s === 'on' || s === 'off') g.protect[f].on = s === 'on';
    else if (f === 'spam' && s === 'set' && +n) g.protect.spam.count = +n;
    else if (f === 'repeat' && s === 'set' && +n) g.protect.repeat.count = +n;
    else throw usage(g, `protect ${f} on|off`);
    db.save();
  } },
  { name: 'badword', aliases: ['كلمة-ممنوعة', 'كلمات'], category: 'protection', async run({ msg, args, g }) {
    const [op, ...w] = args, word = w.join(' ').toLowerCase(), l = g.protect.badwords.list;
    if (op === 'list' || op === 'عرض') {
      if (!l.length) throw new UserError('القائمة فاضية.');
      await send(msg, '### الكلمات الممنوعة\n||' + l.join('، ') + '||'); return { silent: true };
    }
    if (!word) throw usage(g, 'badword add|remove|list <الكلمة>');
    if (op === 'add' || op === 'اضافة') { if (l.includes(word)) throw new UserError('الكلمة موجودة.'); l.push(word); }
    else if (op === 'remove' || op === 'حذف') { if (!l.includes(word)) throw new UserError('الكلمة مو موجودة.'); l.splice(l.indexOf(word), 1); }
    else throw usage(g, 'badword add|remove|list <الكلمة>');
    db.save(); msg.delete().catch(() => {});
    return { silent: true };
  } },
  { name: 'exempt', aliases: ['استثناء', 'اعفاء'], category: 'protection', async run({ msg, args, g }) {
    const p = g.protect;
    const r = findRole(msg.guild, args.join(' ')), c = findChannel(msg.guild, args[0]);
    if (c) toggle(p.exemptChannels, c.id);
    else if (r) toggle(p.exemptRoles, r.id);
    else throw usage(g, 'exempt <#روم | رتبة>');
    db.save();
  } },
];

for (const [k, [ar]] of Object.entries(SPECIAL)) cmds.push({
  name: k, aliases: [ar], category: 'roles',
  async run({ msg, args, g }) {
    const id = idOf(args[0]); if (!id) throw usage(g, `${k} <@العضو>`);
    const role = msg.guild.roles.cache.get(g.special[k]); if (!role) throw new UserError(`رتبة ${k} ما انحددت. استخدم setspecial.`);
    const m = await getMember(msg.guild, id); if (!m) throw new UserError('ما لقيت العضو.');
    checkRole(msg, role);
    await (m.roles.cache.has(role.id) ? m.roles.remove(role) : m.roles.add(role)).catch(() => { throw new UserError('ما قدرت أعدل الرتبة.'); });
  },
});
module.exports = cmds;
