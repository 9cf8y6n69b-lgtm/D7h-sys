const db = require('./db');
const { UserError, ok, fail, isHigh } = require('./utils');

function allowed(member, cmd, g) {
  if (isHigh(member, g)) return true;
  const roles = g.perms[cmd.name];
  if (roles && roles.length) return roles.some(r => member.roles.cache.has(r));
  return member.permissions.has('Administrator');
}
const LOGGED = ['admin', 'channels', 'roles', 'messages', 'voice', 'protection', 'settings'];

module.exports = client => client.on('messageCreate', async msg => {
  if (msg.author.bot || !msg.guild || !msg.member) return;
  const g = db.guild(msg.guildId);
  if (!msg.content.startsWith(g.prefix)) return;
  const [first, ...args] = msg.content.slice(g.prefix.length).trim().split(/\s+/);
  if (!first) return;
  let n = first.toLowerCase();
  n = g.aliases[n] || n;
  const cmd = client.commands.get(n) || client.aliasMap.get(n);
  if (!cmd) return;
  if (!allowed(msg.member, cmd, g)) return fail(msg, 'ما عندك صلاحية لاستخدام هذا الأمر.');
  try {
    const r = await cmd.run({ msg, args, client, g, db });
    if (LOGGED.includes(cmd.category)) client.emit('cmdUsed', { guild: msg.guild, user: msg.author, cmd: cmd.name, channel: msg.channel, args: args.join(' ') });
    if (!r?.silent) ok(msg);
  } catch (e) {
    if (e instanceof UserError) fail(msg, e.message);
    else { console.error(e); fail(msg, 'صار خطأ غير متوقع.'); }
  }
});
