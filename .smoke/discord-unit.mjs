/* supabase/functions/discord-connect against a stand-in Discord and
 * database: linking, tickets, building the server, and who can see what.
 * Nothing reaches the internet. Usage: node discord-unit.mjs */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { generateKeyPairSync, sign } from 'node:crypto';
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
  guilds: [{ id: GUILD, permissions: String(395405552721n | 2n | (1n << 17n)) }], app: { flags: 0, interactions_endpoint_url: null }, answers: {}, files: {}, noKick: false, roles: [{ id: GUILD, name: '@everyone' }, { id: id(9), name: 'Beta Testers', managed: true }],
  channels: [{ id: id(20), type: 0, name: 'general' }], members: { [OWNER]: [], [BOT]: [] }, messages: {}, threads: {}, slow: 0, fail: null, calls: [], revoked: [], user: SAM, badCode: false,
};
const data = { links: {}, saved: {}, reports: [], tickets: {}, asked: false, settings: { app_id: '1', guild: '', owner: '', tester_role: '', support: '', owner_only: '' }, setup: null, keys: new Set(), open: {}, closed: [], people: [], last: '0.11.1', notes: null };
const mail = { waiting: [], asked: [], said: {}, no: {} };
const pair = generateKeyPairSync('ed25519');
const publicKey = pair.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex');
const later = [];
globalThis.EdgeRuntime = { waitUntil: (p) => later.push(p) };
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
    if (u.pathname === '/auth/v1/invite') { mail.asked.push([a.email, h.apikey === 'sb_secret_test' && h.Authorization === 'Bearer sb_secret_test']); const no = mail.no[a.email]; if (no === 'down') throw new Error('no network'); return no ? reply(...no) : reply(200, { id: 'x' }); }
    if (fn === 'claim_welcomes') return reply(200, { people: mail.waiting.splice(0, 5) });
    if (fn === 'set_welcome') { mail.said[a.address] = a.result; return reply(200, {}); }
    if (fn === 'take_discord_link') { const member = data.links[a.link] ?? null; delete data.links[a.link]; return reply(200, { member }); }
    if (fn === 'discord_settings') return reply(200, { ...data.settings, last_release: data.last });
    if (fn === 'save_discord') { data.saved[a.who] = [a.discord, a.called]; return reply(200, {}); }
    if (fn === 'claim_reports') return reply(200, { reports: data.reports.splice(0, 5) });
    if (fn === 'set_ticket') { data.tickets[a.report] = a.thread; if (a.private) data.open[a.thread] = { id: a.report, kind: 'numbers', message: 'Wall too long', trade: 'Walls', place: '', version: '0.12.0', detail: '', sent: '2026-12-25T10:00:00+00:00', name: 'Sam Test' }; return reply(200, {}); }
    if (fn === 'claim_close') { const r = data.open[a.thread]; if (!r || r.taken) return reply(200, { report: null }); r.taken = true; return reply(200, { report: r }); }
    if (fn === 'set_closed') { data.closed.push(a.report); for (const k in data.open) if (data.open[k].id === a.report) delete data.open[k]; return reply(200, {}); }
    if (fn === 'open_tickets') return reply(200, { threads: Object.keys(data.open) });
    if (fn === 'to_remove') return reply(200, { people: data.people });
    if (fn === 'set_removed') { data.people = data.people.filter((p) => p.member !== a.who); return reply(200, {}); }
    if (fn === 'take_release') { const n = (v) => v.split('.').reduce((x, y) => x * 1e4 + +y, 0); if (n(a.version) <= n(data.last)) return reply(200, { go: false }); const was = data.last; data.last = a.version; return reply(200, { go: true, was }); }
    if (fn === 'undo_release') { data.last = a.was; return reply(200, {}); }
    if (fn === 'take_setup') { const go = data.asked; data.asked = false; return reply(200, { go }); }
    if (fn === 'save_setup') { data.setup = a.done; Object.assign(data.settings, a.done); return reply(200, {}); }
    return reply(404, {});
  }
  if (u.host === 'github.com') return data.notes ? reply(200, data.notes) : reply(404, {});
  if (u.host !== 'discord.com') throw new Error(`reached ${u.host}`);
  const path = u.pathname.replace('/api/v10', '');
  const m = o.method ?? 'GET';
  discord.calls.push(`${m} ${path}`);
  if (path === '/oauth2/token') return discord.badCode ? reply(400, {}) : h.Authorization === `Basic ${btoa('1:client-key')}` && o.body.get('redirect_uri').endsWith('/discord-connect') ? reply(200, { access_token: 'their-key' }) : reply(401, {});
  if (path === '/oauth2/token/revoke') { discord.revoked.push(o.body.get('token')); return reply(200, {}); }
  if (path === '/users/@me' && h.Authorization === 'Bearer their-key') return reply(200, { id: discord.user, username: 'sam', global_name: 'Sammy' });
  let q;
  if ((q = path.match(/^\/webhooks\/1\/(\w+)\/messages\/@original$/))) { discord.answers[q[1]] = JSON.parse(o.body).content; return reply(200, {}); }
  if (h.Authorization !== 'Bot bot-key') return reply(401, {});
  if (discord.slow) { discord.slow--; return reply(429, { retry_after: 0.05 }); }
  if (discord.fail?.test(`${m} ${path}`)) return reply(500, {});
  const file = o.body instanceof FormData ? o.body.get('files[0]') : null;
  const b = file ? { ...JSON.parse(o.body.get('payload_json')), file: await file.text(), filename: file.name } : o.body ? JSON.parse(o.body) : null;
  if (path === '/applications/@me') {
    if (m === 'GET') return reply(200, { id: '1', verify_key: publicKey, ...discord.app });
    // Discord tries the address before it accepts it.
    if (b.interactions_endpoint_url && ((await press({ type: 1 })).body?.type !== 1 || (await press({ type: 1 }, true)).status !== 401)) return reply(400, {});
    Object.assign(discord.app, b);
    return reply(200, {});
  }
  if (path === '/users/@me') return reply(200, { id: BOT });
  if (path === '/users/@me/guilds') return reply(200, discord.guilds);
  if (path === `/guilds/${GUILD}`) return reply(200, { owner_id: OWNER, roles: discord.roles });
  if (path === `/guilds/${GUILD}/roles`) { const r = { id: id(next++), ...b }; discord.roles.push(r); return reply(200, r); }
  if (path === `/guilds/${GUILD}/channels`) {
    if (m === 'GET') return reply(200, discord.channels);
    if (b.permission_overwrites.some((x) => ((BigInt(x.allow) | BigInt(x.deny)) & ~PERMS) !== 0n)) return reply(403, { code: 50013 });
    const c = { id: id(next++), ...b }; discord.channels.push(c); return reply(201, c);
  }
  if (m === 'DELETE' && (q = path.match(/^\/guilds\/\d+\/members\/(\d+)$/))) { if (!discord.members[q[1]]) return reply(404, {}); if (discord.noKick) return reply(403, { code: 50013 }); delete discord.members[q[1]]; return reply(204); }
  if (m === 'DELETE' && (q = path.match(/^\/guilds\/\d+\/members\/(\d+)\/roles\/(\d+)$/))) { discord.members[q[1]] = discord.members[q[1]].filter((x) => x !== q[2]); return reply(204); }
  if ((q = path.match(/^\/guilds\/\d+\/members\/(\d+)$/))) { if (discord.members[q[1]]) return reply(204); discord.members[q[1]] = b.roles; return reply(201, {}); }
  if ((q = path.match(/^\/guilds\/\d+\/members\/(\d+)\/roles\/(\d+)$/))) { if (!discord.members[q[1]]) return reply(404, { code: 10007 }); discord.members[q[1]].push(q[2]); return reply(204); }
  if ((q = path.match(/^\/channels\/(\d+)\/threads$/))) { const t = { id: id(next++), parent: q[1], people: [BOT], ...b }; discord.threads[t.id] = t; return reply(201, t); }
  if ((q = path.match(/^\/channels\/(\d+)\/thread-members\/(\d+)$/))) { if (!discord.members[q[2]]) return reply(403, { code: 50001 }); discord.threads[q[1]].people.push(q[2]); return reply(204); }
  if ((q = path.match(/^\/channels\/(\d+)\/messages$/))) {
    const l = (discord.messages[q[1]] ??= []);
    if (m === 'GET') { const before = u.searchParams.get('before'); return reply(200, [...l].reverse().filter((x) => !before || BigInt(x.id) < BigInt(before)).slice(0, +u.searchParams.get('limit'))); }
    // Discord refuses the same person twice.
    if (new Set(b.allowed_mentions?.users).size !== (b.allowed_mentions?.users?.length ?? 0)) return reply(400, { code: 50035 });
    if (b.components?.length && b.components[0].components[0].type !== 2) return reply(400, {});
    const x = { id: id(next++), type: 0, author: { id: BOT, bot: true }, timestamp: '2026-12-25T10:00:01+00:00', ...b }; l.push(x); return reply(200, x);
  }
  if ((q = path.match(/^\/channels\/(\d+)\/messages\/(\d+)$/))) { Object.assign(discord.messages[q[1]].find((x) => x.id === q[2]), b); return reply(200, {}); }
  if ((q = path.match(/^\/channels\/(\d+)$/)) && (m === 'GET' || discord.threads[q[1]]) && m !== 'DELETE') { const t = discord.threads[q[1]]; if (!t) return reply(404, {}); if (m === 'PATCH') Object.assign(t, b); return reply(200, { id: t.id, thread_metadata: { archived: !!t.archived } }); }
  if ((q = path.match(/^\/channels\/(\d+)$/))) { if (m === 'DELETE') { delete discord.threads[q[1]]; discord.channels = discord.channels.filter((c) => c.id !== q[1]); return reply(200, {}); } Object.assign(discord.channels.find((c) => c.id === q[1]), b); return reply(200, {}); }
  return reply(404, {});
};
console.error = () => {};
await import('../supabase/functions/discord-connect/index.ts');
const post = (job) => handler(new Request('https://x.test/functions/v1/discord-connect', { method: 'POST', body: JSON.stringify({ job }) }));
const press = async (body, forged) => {
  const raw = JSON.stringify(body);
  const time = '1790000000';
  const signature = sign(null, Buffer.from(time + raw + (forged ? 'x' : '')), pair.privateKey).toString('hex');
  const r = await handler(new Request('https://x.test/', { method: 'POST', body: raw, headers: { 'X-Signature-Ed25519': signature, 'X-Signature-Timestamp': time } }));
  return { status: r.status, body: await r.json() };
};
const visit = async (qs) => { const r = await handler(new Request(`https://x.test/functions/v1/discord-connect?${qs}`)); return `${r.status} ${r.headers.get('Location')}`; };
const ends = (s, r) => s === `302 https://toolbox-beta-27t.pages.dev/discord?r=${r}`;

// ---------- the database script ----------
// Supabase refuses an update or delete with no "where" from the app or a function.
const sql = ['reports', 'discord', 'welcome'].map((f) => readFileSync(new URL(`../supabase/${f}.sql`, import.meta.url), 'utf8')).join('\n').replace(/--.*/g, '');
const loose = (sql.match(/\b(update public\.|delete from )[^;]*;/g) ?? []).filter((s) => !/\bwhere\b/.test(s));
check('every update and delete says which rows', loose.length === 0, loose.join(' | '));

// ---------- building the server ----------
check('nobody asked for a setup: refused, and Discord isn’t touched', (await post('setup')).status === 403 && discord.calls.length === 0);
data.asked = true;
discord.slow = 2;
await post('setup');
check('setup finishes, even when told to slow down', /^done\./.test(data.setup?.result ?? ''), data.setup?.result);
check('…it made the roles and channels', ['Owner', 'Helper', 'Tester'].every((r) => discord.roles.some((x) => x.name === r)) && ['start-here', 'announcements', 'updates', 'chat', 'support', 'owner-only', 'ticket-logs'].every((c) => discord.channels.some((x) => x.name === c)));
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
const all = ['start-here', 'announcements', 'updates', 'chat', 'support', 'owner-only', 'ticket-logs'];
const who = (what, roles) => all.filter((c) => can(c, roles, what)).join();
check('someone who isn’t a linked tester sees only start-here', who('see', []) === 'start-here', who('see', []));
check('…and can’t write anywhere', who('write', []) === '');
check('ticket-logs is yours alone', !['Tester', 'Helper', 'Update pings'].some((r) => can('ticket-logs', [r], 'see')) && !can('ticket-logs', [], 'see'));
check('a Tester sees everything but owner-only', who('see', ['Tester']) === 'start-here,announcements,updates,chat,support', who('see', ['Tester']));
check('…writes only in chat', who('write', ['Tester']) === 'chat', who('write', ['Tester']));
check('…answers inside tickets, but can’t see other people’s', can('support', ['Tester'], 'reply') && !can('support', ['Tester'], 'allTickets'));
check('…and can’t start threads or invite people', ['thread', 'private', 'invite'].every((w) => who(w, ['Tester']) === ''));
check('a Helper can see every ticket, not owner-only', can('support', ['Helper'], 'allTickets') && !can('owner-only', ['Helper'], 'see'));
check('the bot can write in all of them', all.every((c) => can(c, [], 'write', BOT)));
check('your own “general” is left alone, and mentioned', !discord.channels[0].permission_overwrites && /general/.test(data.setup.result));
check('the bot can read messages for the logs, and buttons reach it', discord.app.flags === 1 << 19 && /discord-connect$/.test(discord.app.interactions_endpoint_url));
check('…and nothing is left for you to turn on', !/Turn on|Couldn/.test(data.setup.result));
const hello = discord.messages[discord.channels.find((x) => x.name === 'start-here').id][0].content;
check('the welcome fits in one message, with the privacy note', hello.length <= 2000 && /YOUR PRIVACY/.test(hello) && hello.startsWith('```') && hello.endsWith('```') && hello.split('\n').every((l) => l.length <= 54), `${hello.length} characters`);
const count = () => [discord.roles.length, discord.channels.length, Object.values(discord.messages).flat().length].join();
const before = count();
data.asked = true;
await post('setup');
check('running it again adds nothing', count() === before && /nothing new/.test(data.setup.result), data.setup.result);
data.asked = true;
discord.guilds[0].permissions = '395405552721';
await post('setup');
check('missing permissions are named', /Turn on for the bot’s role: Kick Members; Mention @everyone, @here and All Roles/.test(data.setup.result), data.setup.result);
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
data.reports = [rep({ id: 11, discord: OWNER })];
await post('tickets');
check('your own report opens a ticket too', discord.threads[data.tickets[11]]?.people.includes(OWNER) && discord.messages[data.tickets[11]][0].allowed_mentions.users.join() === OWNER);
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
// ---------- buttons ----------
const by = (user, roles, more) => ({ type: 3, application_id: '1', token: 'tok', member: { user: { id: user, username: 'sam', global_name: 'Sammy' }, roles }, ...more });
check('a press that isn’t signed by Discord is refused', (await press(by(SAM, [], { data: { custom_id: 'pings' } }), true)).status === 401);
const pings = data.settings.updates_role;
const say1 = await press(by(SAM, discord.members[SAM], { data: { custom_id: 'pings' } }));
check('the ping button gives the role, and only they see the answer', discord.members[SAM].includes(pings) && say1.body.data.flags === 64, say1.body.data.content);
await press(by(SAM, discord.members[SAM], { data: { custom_id: 'pings' } }));
check('…and pressing it again takes it away', !discord.members[SAM].includes(pings) && discord.members[SAM].includes(data.settings.tester_role));
const thread = data.tickets[7];
check('a ticket has a Close button, and says a copy is kept', discord.messages[thread][0].components[0].components[0].custom_id === 'close' && /keep a copy/.test(discord.messages[thread][0].content));
for (let i = 0; i < 130; i++) discord.messages[thread].push({ id: id(next++), type: 0, author: { id: SAM, username: 'sam', global_name: 'Sammy' }, content: i === 129 ? 'thanks <@' + OWNER + '> é' : `line ${i}`, mentions: i === 129 ? [{ id: OWNER, username: 'boss' }] : [], attachments: i === 3 ? [{ filename: 'photo.png' }] : [], timestamp: '2026-12-25T11:00:00+00:00' });
const closing = by(SAM, [], { data: { custom_id: 'close' }, channel_id: thread });
const [c1, c2] = [await press(closing), await press(closing)];
await Promise.all(later.splice(0));
const logs = () => discord.messages[data.settings.ticket_logs] ?? [];
const kept = logs()[0];
check('Close: the ticket is locked and says so', c1.body.type === 5 && discord.threads[thread].locked && discord.threads[thread].archived && /closed/.test(discord.answers.tok));
check('…pressing twice logs it once', /already closed/.test(c2.body.data.content) && logs().length === 1);
check('…the file has the whole conversation, in order', kept.filename === 'ticket-7.txt' && ['Ticket #7', 'Wall too long', 'line 0\r', 'line 128', '[file: photo.png]', 'thanks @boss é', 'closed by Sammy'].every((x) => kept.file.includes(x)) && kept.file.indexOf('line 0\r') < kept.file.indexOf('line 128'));
check('…and it isn’t offered as open again', data.closed.includes(7) && !data.open[thread]);
check('Close somewhere that isn’t a ticket does nothing', /already closed/.test((await press(by(SAM, [], { data: { custom_id: 'close' }, channel_id: data.settings.support }))).body.data.content));
discord.fail = /POST .*\/messages/;
await press(by(SAM, [], { data: { custom_id: 'close' }, channel_id: data.tickets[20] }));
await Promise.all(later.splice(0));
discord.fail = null;
check('the log can’t be saved: the ticket stays open, and it says so', !discord.threads[data.tickets[20]].locked && /didn’t work/.test(discord.answers.tok));

// ---------- once a day ----------
discord.threads[data.tickets[21]].archived = true;
delete discord.threads[data.tickets[22]];
await post('daily');
check('a ticket gone quiet is logged and locked', logs().at(-1).filename === 'ticket-21.txt' && discord.threads[data.tickets[21]].locked && /week/.test(logs().at(-1).file));
check('…a deleted one is dropped, an open one is left alone', data.closed.includes(22) && !discord.threads[data.tickets[23]].locked && logs().length === 2);

// ---------- off the invite list ----------
const boss = () => discord.messages[data.settings.owner_only].at(-1).content;
data.people = [{ member: 'sam', name: 'Sam Test', discord: SAM }];
await post('removals');
check('off the invite list: out of the server, and you’re told', !discord.members[SAM] && data.people.length === 0 && /Sam Test.*removed them/.test(boss()));
discord.members[KIM] = [data.settings.tester_role, pings];
discord.noKick = true;
data.people = [{ member: 'kim', name: 'Kim', discord: KIM }];
await post('removals');
check('…not allowed to: their roles go, and it tells you what to do', discord.members[KIM].length === 0 && /choose Kick/.test(boss()));
discord.noKick = false;
data.people = [{ member: 'me', name: 'Me', discord: OWNER }, { member: 'gone', name: 'Gone', discord: id(88) }];
await post('removals');
check('…never you, and someone who already left is fine', !!discord.members[OWNER] && data.people.length === 0 && /choose Kick/.test(boss()));

// ---------- the welcome email ----------
const notes = () => discord.messages[data.settings.owner_only] ?? [];
const quietly = notes().length;
check('nobody is waiting: no email goes out', (await (await post('welcome')).json()).sent === 0 && mail.asked.length === 0);
mail.no = { 'old@x.test': [422, { code: 422, error_code: 'email_exists' }], 'busy@x.test': [429, { error_code: 'over_email_send_rate_limit' }], 'gone@x.test': 'down' };
mail.waiting = [{ email: ' New@X.test', last: false }, { email: 'old@x.test', last: false }, { email: 'busy@x.test', last: false }, { email: 'gone@x.test', last: false }];
check('someone new is emailed, with stray spaces and capitals tidied', (await (await post('welcome')).json()).sent === 1 && mail.asked[0].join() === 'new@x.test,true' && mail.said[' New@X.test'] === 'sent', JSON.stringify(mail.said));
check('…someone who already signed in isn’t, and the list says so', /^already signed in/.test(mail.said['old@x.test']));
check('…too many emails, or no answer: left waiting for the next try', !('busy@x.test' in mail.said) && !('gone@x.test' in mail.said) && notes().length === quietly);
mail.waiting = [{ email: 'busy@x.test', last: true }];
await post('welcome');
check('the last try fails too: the list says why, and you are told', mail.said['busy@x.test'] === 'failed: over_email_send_rate_limit' && notes().length === quietly + 1 && notes().at(-1).allowed_mentions.users.join() === OWNER, mail.said['busy@x.test']);
mail.no['typo@x'] = [400, { error_code: 'validation_failed', msg: 'no' }];
mail.waiting = [{ email: 'typo@x', last: false }];
discord.fail = /POST .*\/messages/;
await post('welcome');
discord.fail = null;
check('a bad address fails straight away, even if Discord is down', mail.said['typo@x'] === 'failed: validation_failed');
check('…and the address itself never goes to Discord', !JSON.stringify(discord.messages).includes('x.test'));
mail.waiting = [{ email: 'daily@x.test', last: false }];
await post('daily');
check('the daily check sends any that were missed', mail.said['daily@x.test'] === 'sent');

// ---------- new versions ----------
const news = () => (discord.messages[data.settings.announcements] ?? []).length + (discord.messages[data.settings.small_updates] ?? []).length;
await post('release');
check('no notes yet: nothing is posted', news() === 0);
data.notes = { version: '0.12.0', notes: ['One', 'Two @everyone'] };
discord.fail = /POST .*\/messages/;
await post('release');
discord.fail = null;
check('posting fails: it will be tried again', data.last === '0.11.1' && news() === 0);
await Promise.all([post('release'), post('release')]);
const big1 = discord.messages[data.settings.announcements]?.[0];
check('a new version is posted once, in updates', news() === 1 && big1.embeds[0].title === 'Version 0.12.0 is out' && /• One\n• Two/.test(big1.embeds[0].description));
check('…and pings only the people who asked', big1.allowed_mentions.parse.length === 0 && big1.allowed_mentions.roles.join() === pings && big1.content === `<@&${pings}>`);
const up = () => discord.messages[data.settings.announcements];
const titles = () => up().flatMap((m) => m.embeds.map((e) => e.title.split(' ')[1])).join();
const said = async () => (await (await post('release')).json()).posted;
data.notes = { version: '0.12.1', notes: ['Fix'] };
check('a small one goes to the same channel, and it says what is posted', (await said()) === '0.12.1' && titles() === '0.12.0,0.12.1', titles());
data.notes = { version: '0.12.10', notes: ['Ten'], earlier: { '0.12.9': ['Nine'], '0.12.0': ['a'], '0.12.1': ['b'], '0.12.2': ['Two'] } };
await post('release');
check('some were missed: all are made up, once, in order', titles() === '0.12.0,0.12.1,0.12.2,0.12.9,0.12.10', titles());
check('…and only the newest pings', up().slice(2).map((m) => m.allowed_mentions.roles.length).join() === '0,0,1');
data.notes = { version: '0.12.0', notes: ['Old'] };
check('an old one is ignored, and it still says the newest', (await said()) === '0.12.10' && news() === 5);
data.notes = { version: '9.9.9; drop', notes: ['x'] };
check('an odd one is refused', (await post('release')).status === 500 && news() === 5);

// ---------- the real server: #updates has the posts, #small-updates is going ----------
discord.channels = discord.channels.filter((c) => c.name !== 'announcements');
const upd = discord.channels.find((c) => c.name === 'updates');
upd.name = 'renamed-by-hand';
Object.assign(discord.channels.find((c) => c.name === 'start-here'), { position: 4, parent_id: '77' });
const small = { id: id(next++), type: 0, name: 'small-updates', topic: '', permission_overwrites: [] };
discord.channels.push(small);
const made = (v) => ({ id: id(next++), type: 0, author: { id: BOT }, content: `<@&${pings}>`, embeds: [{ type: 'rich', title: `Version ${v} is out`, description: `• ${v}`, color: 1 }] });
discord.messages[upd.id] = [made('0.12.0'), { ...made('0'), author: { id: OWNER }, embeds: [], content: 'hi all' }];
discord.messages[small.id] = [made('0.12.1'), made('0.12.2')];
discord.messages[upd.id].push(made('0.13.0'));
discord.messages[small.id].push(made('0.13.1'));
discord.messages[upd.id].push(made('0.14.0'));
const posts = () => discord.messages[upd.id].map((m) => m.embeds.map((e) => e.title.split(' ')[1]).join('+')).join(' | ');
const n0 = discord.calls.length;
data.asked = true;
await post('setup');
check('the bot keeps posting in the same channel, called updates', upd.name === 'updates' && data.settings.announcements === upd.id && discord.channels.filter((c) => c.name === 'updates').length === 1, data.setup.result);
const ann = discord.channels.filter((c) => c.name === 'announcements');
check('announcements is a new, empty channel of its own, next to start-here', ann.length === 1 && ann[0].id !== upd.id && ann[0].position === 4 && ann[0].parent_id === '77' && !discord.messages[ann[0].id]?.length && /Made: #announcements\./.test(data.setup.result), data.setup.result);
check('…testers read it, only you write in it', can('announcements', ['Tester'], 'see') && !can('announcements', ['Tester'], 'write') && !can('announcements', ['Helper'], 'write') && !can('announcements', [], 'see'));
check('every version is in it, in order, under the post it followed', posts() === '0.12.0+0.12.1+0.12.2 |  | 0.13.0+0.13.1 | 0.14.0', posts());
check('…without posting or deleting anything', !discord.calls.slice(n0).some((c) => /^DELETE|^POST .*messages/.test(c)) && discord.messages[small.id].length === 3);
check('…and only you still see the old channel', !can('small-updates', ['Tester'], 'see') && !can('small-updates', ['Helper'], 'see') && can('small-updates', [], 'see', BOT));
const same = posts();
data.asked = true;
await post('setup');
check('running it again changes nothing', posts() === same);
check('it says the old channel can go', /#small-updates: every post is in #updates, so it can go\./.test(data.setup.result), data.setup.result);
const old = () => discord.channels.some((c) => c.name === 'small-updates');
check('nobody asked: the old channel can’t be deleted', (await post('retire')).status === 403 && old());
const retire = async () => { data.asked = true; await post('retire'); return data.setup.result; };
discord.messages[small.id].push({ ...made('0'), author: { id: OWNER }, embeds: [], content: 'mine' });
check('something in it isn’t in updates: kept, and it says so', /^failed: #small-updates kept: 1 of its 4 posts/.test(await retire()) && old(), data.setup.result);
discord.messages[small.id].splice(-1, 1, made('0.13.2'));
check('…the same for a version', /^failed: .*kept: 1 of its 4/.test(await retire()) && old(), data.setup.result);
discord.messages[small.id].pop();
const rooms = discord.channels.length;
const n1 = discord.calls.length;
check('nothing would be lost: only that channel is deleted', /^done\. #small-updates is deleted/.test(await retire()) && !old() && discord.channels.length === rooms - 1 && posts() === same, data.setup.result);
check('…with one delete', discord.calls.slice(n1).filter((c) => c.startsWith('DELETE')).join() === `DELETE /channels/${small.id}`);
check('asking again is fine', /already gone/.test(await retire()));
data.asked = true;
await post('setup');
check('it stays gone', /^done/.test(data.setup.result) && !old() && posts() === same);
data.last = '0.14.0';
data.notes = { version: '0.14.1', notes: ['Next'] };
await post('release');
check('the next version goes in updates, never in announcements', /0\.14\.1$/.test(posts()) && !discord.messages[ann[0].id]?.length, posts());

check('anything else is refused', (await post('delete')).status === 400 && (await handler(new Request('https://x.test/', { method: 'POST', body: 'junk' }))).status === 400);

console.log(fails.length ? `\n${fails.length} FAILED:\n${fails.join('\n')}` : '\nALL PASS');
process.exit(fails.length ? 1 : 0);
