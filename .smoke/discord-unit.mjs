/* supabase/functions/discord-connect against a stand-in Discord and
 * database: linking, tickets, building the server, and who can see what.
 * Nothing reaches the internet. Usage: node discord-unit.mjs */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
if (!process.execArgv.some((a) => a.includes('transform-types'))) {
  try {
    execFileSync(process.execPath, ['--experimental-transform-types', '--no-warnings', process.argv[1]], { stdio: 'inherit' });
  } catch (e) {
    process.exit(e.status || 1);
  }
  process.exit(0);
}
const fails = [];
const check = (n, ok, d = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`);
  if (!ok) fails.push(n);
};
const id = (n) => String(900000000000000000n + BigInt(n));
const [GUILD, OWNER, BOT, SAM, KIM] = [1, 2, 3, 4, 5].map(id);
let next = 100;
const discord = {
  guilds: [{ id: GUILD }], roles: [{ id: GUILD, name: '@everyone' }, { id: id(9), name: 'Beta Testers', managed: true }],
  channels: [{ id: id(20), type: 0, name: 'general' }], members: { [OWNER]: [], [BOT]: [] }, messages: {}, threads: {}, slow: 0, fail: null, calls: [], revoked: [], user: SAM, badCode: false,
};
const data = { links: {}, saved: {}, reports: [], tickets: {}, asked: false, settings: { app_id: '1', guild: '', owner: '', tester_role: '', support: '', owner_only: '' }, setup: null, keys: new Set() };
const PERMS = 395405552721n;

globalThis.Deno = { env: { get: (k) => ({ SUPABASE_URL: 'https://db.test', SUPABASE_SECRET_KEYS: '{"default":"sb_secret_test"}', DISCORD_BOT_TOKEN: 'bot-key\n', DISCORD_CLIENT_SECRET: 'client-key' })[k] }, serve: (h) => (globalThis.handler = h) };
const reply = (status, v) => new Response(v === undefined || status === 204 ? null : JSON.stringify(v), { status });
globalThis.fetch = async (url, o = {}) => {
  const u = new URL(url);
  const h = o.headers ?? {};
  if (u.host === 'db.test') {
    data.keys.add(h.apikey);
    const a = JSON.parse(o.body);
    const fn = u.pathname.split('/').pop();
    if (fn === 'take_discord_link') { const member = data.links[a.link] ?? null; delete data.links[a.link]; return reply(200, { member }); }
    if (fn === 'discord_settings') return reply(200, data.settings);
    if (fn === 'save_discord') { data.saved[a.who] = [a.discord, a.called]; return reply(200, {}); }
    if (fn === 'claim_reports') return reply(200, { reports: data.reports.splice(0, 5) });
    if (fn === 'set_ticket') { data.tickets[a.report] = a.thread; return reply(200, {}); }
    if (fn === 'take_setup') { const go = data.asked; data.asked = false; return reply(200, { go }); }
    if (fn === 'save_setup') { data.setup = a.done; Object.assign(data.settings, a.done); return reply(200, {}); }
    return reply(404, {});
  }
  if (u.host !== 'discord.com') throw new Error(`reached ${u.host}`);
  const path = u.pathname.replace('/api/v10', '');
  const m = o.method ?? 'GET';
  discord.calls.push(`${m} ${path}`);
  if (path === '/oauth2/token') return discord.badCode ? reply(400, {}) : h.Authorization === `Basic ${btoa('1:client-key')}` && o.body.get('redirect_uri').endsWith('/discord-connect') ? reply(200, { access_token: 'their-key' }) : reply(401, {});
  if (path === '/oauth2/token/revoke') { discord.revoked.push(o.body.get('token')); return reply(200, {}); }
  if (path === '/users/@me' && h.Authorization === 'Bearer their-key') return reply(200, { id: discord.user, username: 'sam', global_name: 'Sammy' });
  if (h.Authorization !== 'Bot bot-key') return reply(401, {});
  if (discord.slow) { discord.slow--; return reply(429, { retry_after: 0.05 }); }
  if (discord.fail?.test(`${m} ${path}`)) return reply(500, {});
  const b = o.body ? JSON.parse(o.body) : null;
  let q;
  if (path === '/users/@me') return reply(200, { id: BOT });
  if (path === '/users/@me/guilds') return reply(200, discord.guilds);
  if (path === `/guilds/${GUILD}`) return reply(200, { owner_id: OWNER, roles: discord.roles });
  if (path === `/guilds/${GUILD}/roles`) { const r = { id: id(next++), ...b }; discord.roles.push(r); return reply(200, r); }
  if (path === `/guilds/${GUILD}/channels`) {
    if (m === 'GET') return reply(200, discord.channels);
    if (b.permission_overwrites.some((x) => ((BigInt(x.allow) | BigInt(x.deny)) & ~PERMS) !== 0n)) return reply(403, { code: 50013 });
    const c = { id: id(next++), ...b }; discord.channels.push(c); return reply(201, c);
  }
  if ((q = path.match(/^\/guilds\/\d+\/members\/(\d+)$/))) { if (discord.members[q[1]]) return reply(204); discord.members[q[1]] = b.roles; return reply(201, {}); }
  if ((q = path.match(/^\/guilds\/\d+\/members\/(\d+)\/roles\/(\d+)$/))) { if (!discord.members[q[1]]) return reply(404, { code: 10007 }); discord.members[q[1]].push(q[2]); return reply(204); }
  if ((q = path.match(/^\/channels\/(\d+)\/threads$/))) { const t = { id: id(next++), parent: q[1], people: [BOT], ...b }; discord.threads[t.id] = t; return reply(201, t); }
  if ((q = path.match(/^\/channels\/(\d+)\/thread-members\/(\d+)$/))) { if (!discord.members[q[2]]) return reply(403, { code: 50001 }); discord.threads[q[1]].people.push(q[2]); return reply(204); }
  if ((q = path.match(/^\/channels\/(\d+)\/messages$/))) {
    const l = (discord.messages[q[1]] ??= []);
    if (m === 'GET') return reply(200, [...l].reverse());
    const x = { id: id(next++), type: 0, author: { id: BOT }, ...b }; l.push(x); return reply(200, x);
  }
  if ((q = path.match(/^\/channels\/(\d+)\/messages\/(\d+)$/))) { Object.assign(discord.messages[q[1]].find((x) => x.id === q[2]), b); return reply(200, {}); }
  if ((q = path.match(/^\/channels\/(\d+)$/))) { if (m === 'DELETE') { delete discord.threads[q[1]]; return reply(200, {}); } Object.assign(discord.channels.find((c) => c.id === q[1]), b); return reply(200, {}); }
  return reply(404, {});
};
console.error = () => {};
await import('../supabase/functions/discord-connect/index.ts');
const post = (job) => handler(new Request('https://x.test/functions/v1/discord-connect', { method: 'POST', body: JSON.stringify({ job }) }));
const visit = async (qs) => { const r = await handler(new Request(`https://x.test/functions/v1/discord-connect?${qs}`)); return `${r.status} ${r.headers.get('Location')}`; };
const ends = (s, r) => s === `302 https://toolbox-beta-27t.pages.dev/discord?r=${r}`;

// ---------- the database script ----------
// Supabase refuses an update or delete with no "where" from the app or a function.
const sql = ['reports', 'discord'].map((f) => readFileSync(new URL(`../supabase/${f}.sql`, import.meta.url), 'utf8')).join('\n').replace(/--.*/g, '');
const loose = (sql.match(/\b(update public\.|delete from )[^;]*;/g) ?? []).filter((s) => !/\bwhere\b/.test(s));
check('every update and delete says which rows', loose.length === 0, loose.join(' | '));

// ---------- building the server ----------
check('nobody asked for a setup: refused, and Discord isn’t touched', (await post('setup')).status === 403 && discord.calls.length === 0);
data.asked = true;
discord.slow = 2;
await post('setup');
check('setup finishes, even when told to slow down', /^done\./.test(data.setup?.result ?? ''), data.setup?.result);
check('…it made the roles and channels', ['Owner', 'Helper', 'Tester'].every((r) => discord.roles.some((x) => x.name === r)) && ['start-here', 'announcements', 'small-updates', 'chat', 'support', 'owner-only'].every((c) => discord.channels.some((x) => x.name === c)));
check('…no role can do anything by itself', discord.roles.filter((r) => 'permissions' in r).every((r) => r.permissions === '0'));
check('…and you got the Owner role', discord.members[OWNER].includes(discord.roles.find((r) => r.name === 'Owner').id));
/** Discord's own rules for who can do what in a channel. */
const BIT = { see: 10n, write: 11n, invite: 0n, reply: 38n, thread: 35n, private: 36n, allTickets: 34n };
const can = (channel, roles, what, user) => {
  let p = (1n << 0n) | (1n << 6n) | (1n << 10n) | (1n << 11n) | (1n << 15n) | (1n << 16n) | (1n << 35n) | (1n << 36n) | (1n << 38n); // a new server's @everyone
  const o = discord.channels.find((c) => c.name === channel).permission_overwrites;
  const put = (l) => { for (const x of l) p &= ~BigInt(x.deny); for (const x of l) p |= BigInt(x.allow); };
  put(o.filter((x) => x.id === GUILD));
  put(o.filter((x) => roles.some((r) => discord.roles.find((y) => y.name === r).id === x.id)));
  put(o.filter((x) => x.id === user));
  return (p & (1n << BIT.see)) !== 0n && (p & (1n << BIT[what])) !== 0n;
};
const all = ['start-here', 'announcements', 'small-updates', 'chat', 'support', 'owner-only'];
const who = (what, roles) => all.filter((c) => can(c, roles, what)).join();
check('someone who isn’t a linked tester sees only start-here', who('see', []) === 'start-here', who('see', []));
check('…and can’t write anywhere', who('write', []) === '');
check('a Tester sees everything but owner-only', who('see', ['Tester']) === 'start-here,announcements,small-updates,chat,support', who('see', ['Tester']));
check('…writes only in chat', who('write', ['Tester']) === 'chat', who('write', ['Tester']));
check('…answers inside tickets, but can’t see other people’s', can('support', ['Tester'], 'reply') && !can('support', ['Tester'], 'allTickets'));
check('…and can’t start threads or invite people', ['thread', 'private', 'invite'].every((w) => who(w, ['Tester']) === ''));
check('a Helper can see every ticket, not owner-only', can('support', ['Helper'], 'allTickets') && !can('owner-only', ['Helper'], 'see'));
check('the bot can write in all of them', all.every((c) => can(c, [], 'write', BOT)));
check('your own “general” is left alone, and mentioned', !discord.channels[0].permission_overwrites && /general/.test(data.setup.result));
const count = () => [discord.roles.length, discord.channels.length, Object.values(discord.messages).flat().length].join();
const before = count();
data.asked = true;
await post('setup');
check('running it again adds nothing', count() === before && /nothing new/.test(data.setup.result), data.setup.result);
data.asked = true;
discord.guilds.push({ id: id(77) });
await post('setup');
check('in two servers by mistake: it stops and says so', /2 servers/.test(data.setup.result) && data.settings.guild === GUILD, data.setup.result);
discord.guilds.pop();

// ---------- linking ----------
const S = 'a'.repeat(64);
check('a made-up link does nothing', ends(await visit(`code=x&state=${S}`), 'old'));
check('saying no on Discord’s page is fine', ends(await visit('error=access_denied&state=' + S), 'no'));
data.links[S] = 'sam';
discord.revoked = [];
check('linking works', ends(await visit(`code=x&state=${S}`), 'ok'));
check('…saved with their name', data.saved.sam?.join() === `${SAM},Sammy`, data.saved.sam?.join());
check('…added to the server as a Tester', discord.members[SAM]?.join() === data.settings.tester_role);
check('…and their key is given back, not kept', discord.revoked.join() === 'their-key');
check('the same link doesn’t work twice', ends(await visit(`code=x&state=${S}`), 'old'));
data.links[S] = 'owner';
discord.user = OWNER;
await visit(`code=x&state=${S}`);
check('someone already in the server still gets the role', discord.members[OWNER].includes(data.settings.tester_role));
data.links[S] = 'x';
discord.badCode = true;
check('Discord says no: an error page, nothing saved', ends(await visit(`code=x&state=${S}`), 'error') && !data.saved.x);

// ---------- tickets ----------
const rep = (o) => ({ id: 7, kind: 'numbers', message: 'Wall too long\nPage 3 @everyone <@' + KIM + '>', trade: 'Walls', place: 'a plan open', version: '0.12.0', detail: '', name: 'Sam Test', discord: SAM, ...o });
data.reports = [rep()];
await post('tickets');
const t = discord.threads[data.tickets[7]];
const msg = discord.messages[t?.id]?.[0];
check('a report opens a private ticket in support', t?.type === 12 && t.parent === data.settings.support && t.invitable === false && t.name === '#7 Numbers look wrong: Wall too long', t?.name);
check('…with them, you and the bot, nobody else', [...t.people].sort().join() === [OWNER, BOT, SAM].sort().join());
check('…their words are in it', msg.embeds[0].description.includes('Wall too long\nPage 3') && /Walls · a plan open · version 0\.12\.0/.test(msg.embeds[0].footer.text));
check('…only you two are tagged, whatever was typed', msg.allowed_mentions.parse.length === 0 && msg.allowed_mentions.users.join() === `${OWNER},${SAM}`);
data.reports = [rep({ id: 8, discord: '', name: '<@' + KIM + '>' })];
await post('tickets');
const own = discord.messages[data.settings.owner_only]?.at(-1);
check('not linked: it goes to owner-only and tags only you', own?.allowed_mentions.users.join() === OWNER && /hasn’t linked/.test(own.content) && data.tickets[8] === own.id);
data.reports = [rep({ id: 9, discord: KIM })];
await post('tickets');
check('left the server: you still get the ticket, and it says so', /has left this server/.test(discord.messages[data.tickets[9]][0].content) && !discord.threads[data.tickets[9]].people.includes(KIM));
const had = Object.keys(discord.threads).length;
discord.fail = /POST .*\/messages/;
data.reports = [rep({ id: 10 })];
await post('tickets');
check('Discord breaks halfway: no empty ticket is left, and it stays to be tried again', Object.keys(discord.threads).length === had && !(10 in data.tickets));
discord.fail = null;
data.reports = Array.from({ length: 12 }, (_, i) => rep({ id: 20 + i }));
await post('tickets');
check('twelve waiting: all twelve are opened', Array.from({ length: 12 }, (_, i) => data.tickets[20 + i]).every(Boolean));
data.reports = [rep({ id: 40, message: 'x'.repeat(3000), detail: 'e'.repeat(500), name: 'n'.repeat(300) })];
await post('tickets');
const big = discord.messages[data.tickets[40]][0];
check('a very long one fits Discord’s limits', discord.threads[data.tickets[40]].name.length <= 100 && big.embeds[0].description.length <= 4096 && big.content.length <= 2000);
check('anything else is refused', (await post('delete')).status === 400 && (await handler(new Request('https://x.test/', { method: 'POST', body: 'junk' }))).status === 400);

console.log(fails.length ? `\n${fails.length} FAILED:\n${fails.join('\n')}` : '\nALL PASS');
process.exit(fails.length ? 1 : 0);
