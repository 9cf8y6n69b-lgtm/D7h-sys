const db = require('./db');
const { UserError, ok, fail, isHigh } = require('./utils');

function allowed(member, cmd, g) {
  if (isHigh(member, g)) return true;
  const roles = g.perms[cmd.name];
  if (roles && roles.length) return roles.some(r => member.roles.cache.has(r));
  return member.permissions.has('Administrator');
}
const LOGGED = ['admin', 'roles', 'channels', 'voice', 'messages', 'jail', 'protection'];

// تنفيذ موحد: يستخدمه امر البادئة وامر السلاش
async function exec(client, cmd, msg, args, g) {
  if (!cmd.public && !allowed(msg.member, cmd, g)) return fail(msg, 'ما عندك صلاحية لاستخدام هذا الأمر.');
  try {
    const r = await cmd.run({ msg, args, client, g, db });
    if (LOGGED.includes(cmd.category)) client.emit('cmdUsed', { guild: msg.guild, user: msg.author, cmd: cmd.name, channel: msg.channel, args: args.join(' ') });
    if (!r?.silent) await ok(msg);
  } catch (e) {
    if (e instanceof UserError) await fail(msg, e.message);
    else { console.error(e); await fail(msg, 'صار خطأ غير متوقع.'); }
  }
}
module.exports = { exec, allowed };
