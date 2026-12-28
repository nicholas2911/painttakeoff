/**
 * Everything that talks to Discord:
 *   GET  ?code&state      someone pressed Connect Discord and said yes
 *   POST signed by Discord someone pressed a button in the server
 *   POST {job:"tickets"}  open a private ticket for each report without one
 *   POST {job:"removals"} take out people who are off the invite list
 *   POST {job:"release"}  post each version that hasn't been, in order
 *   POST {job:"welcome"}  email people just added to the invite list
 *   POST {job:"daily"}    log tickets that went quiet, and all of the above
 *   POST {job:"setup"}    build the server's roles and channels
 *   POST {job:"retire"}   delete #small-updates, once #updates has it all
 *
 * Anyone can call this address, so it takes no orders: it only does what it
 * finds waiting in the database (supabase/discord.sql). The keys are Edge
 * Function secrets and never leave here.
 *
 * Kept to one file with no imports, so it can be pasted into the dashboard.
 */
const API = 'https://discord.com/api/v10';
const SELF = 'https://jfqoswblgevjhrddbada.supabase.co/functions/v1/discord-connect';
/** Edge Functions can't show a web page, so people land on one of ours. */
const PAGE = 'https://toolbox-beta-27t.pages.dev/discord';
/** What's in the newest version, put there by the release workflow. */
const NOTES = 'https://github.com/nicholas2911/painttakeoff/releases/latest/download/notes.json';

type Json = Record<string, any>;
declare const EdgeRuntime: { waitUntil(work: Promise<unknown>): void };
const env = (k: string) => Deno.env.get(k) ?? '';

class Refused extends Error {
  constructor(what: string, readonly status: number, readonly code: number) {
    super(`${what}: ${status}${code ? ` (${code})` : ''}`);
  }
}

function secret(): string {
  const keys = env('SUPABASE_SECRET_KEYS');
  return keys ? JSON.parse(keys).default : env('SUPABASE_SERVICE_ROLE_KEY');
}

/** Call one of the database functions kept for this one. */
async function db(fn: string, args: Json = {}): Promise<Json> {
  const key = secret();
  const headers: Record<string, string> = { apikey: key, 'Content-Type': 'application/json' };
  // The older kind of key goes in both places.
  if (key.startsWith('ey')) headers.Authorization = `Bearer ${key}`;
  const r = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/${fn}`, { method: 'POST', headers, body: JSON.stringify(args) });
  if (!r.ok) throw new Error(`database ${fn}: ${r.status}`);
  return await r.json();
}

/** Ask Discord as the bot. Waits and tries again when told to slow down. */
async function bot(method: string, path: string, body?: unknown): Promise<any> {
  const file = body instanceof FormData;
  for (let go = 0; ; go++) {
    const r = await fetch(API + path, {
      method,
      headers: {
        Authorization: `Bot ${env('DISCORD_BOT_TOKEN').trim()}`,
        'User-Agent': 'DiscordBot (https://toolbox-beta-27t.pages.dev, 1)',
        ...(body === undefined || file ? {} : { 'Content-Type': 'application/json' }),
      },
      body: file ? (body as FormData) : body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await r.text();
    let v: any = null;
    try {
      v = text ? JSON.parse(text) : null;
    } catch {
      /* an error page */
    }
    if (r.status === 429 && go < 4) {
      await new Promise((ok) => setTimeout(ok, Math.min(5, Number(v?.retry_after) || 1) * 1000 + 100));
      continue;
    }
    if (!r.ok) throw new Refused(`${method} ${path.replace(/\d{15,}/g, 'id')}`, r.status, Number(v?.code) || 0);
    return { status: r.status, v };
  }
}

// ---------- the server ----------

const P = {
  invite: 1n << 0n, react: 1n << 6n, view: 1n << 10n, send: 1n << 11n, manageMessages: 1n << 13n, embed: 1n << 14n, attach: 1n << 15n, history: 1n << 16n,
  manageThreads: 1n << 34n, publicThreads: 1n << 35n, privateThreads: 1n << 36n, sendInThreads: 1n << 38n,
};
const bits = (...l: bigint[]) => l.reduce((a, b) => a | b, 0n).toString();
const TALK = [P.send, P.sendInThreads, P.publicThreads, P.privateThreads];

const ROLES = [
  { name: 'Owner', color: 0x1f5c45, hoist: true },
  { name: 'Helper', color: 0x3d8f6c, hoist: true },
  { name: 'Tester', color: 0xb08d57, hoist: false },
  // Only for people who press the button in start-here.
  { name: 'Update pings', color: 0, hoist: false },
];

/** What each channel is for, and who can do what. `all` is everyone in the
 *  server, linked or not. The server's owner can always do everything. */
const CHANNELS: { name: string; topic: string; all: [bigint[], bigint[]]; helper?: [bigint[], bigint[]]; tester?: [bigint[], bigint[]] }[] = [
  {
    name: 'start-here',
    topic: 'How this works, and how to get help',
    all: [[P.view, P.history, P.react], [...TALK, P.invite]],
  },
  {
    // Yours to write in. The bot never posts here.
    name: 'announcements',
    topic: 'News about the beta, from Nick',
    all: [[], [P.view, ...TALK, P.invite]],
    helper: [[P.view, P.history, P.react], []],
    tester: [[P.view, P.history, P.react], []],
  },
  {
    // The bot's: one post per version.
    name: 'updates',
    topic: 'Every new version, one by one. The newest is at the bottom.',
    all: [[], [P.view, ...TALK, P.invite]],
    helper: [[P.view, P.history, P.react], []],
    tester: [[P.view, P.history, P.react], []],
  },
  {
    name: 'chat',
    topic: 'Talk with other testers. Please don’t post anyone’s plans, prices or client details.',
    all: [[], [P.view, P.publicThreads, P.privateThreads, P.invite]],
    helper: [[P.view, P.history, P.send, P.react, P.attach, P.embed, P.manageMessages], []],
    tester: [[P.view, P.history, P.send, P.react, P.attach, P.embed], []],
  },
  {
    name: 'support',
    topic: 'Your private tickets open here. Start one with Report a problem in the app.',
    all: [[], [P.view, P.send, P.publicThreads, P.privateThreads, P.invite]],
    // Manage Threads lets Helpers see every ticket. Testers see only their own.
    helper: [[P.view, P.history, P.sendInThreads, P.react, P.attach, P.embed, P.manageThreads], []],
    tester: [[P.view, P.history, P.sendInThreads, P.react, P.attach, P.embed], []],
  },
  {
    name: 'owner-only',
    topic: 'Reports from people who haven’t linked Discord. Answer them by email.',
    all: [[], [P.view, ...TALK, P.invite]],
  },
  {
    name: 'ticket-logs',
    topic: 'A copy of every closed ticket, to download',
    all: [[], [P.view, ...TALK, P.invite]],
  },
];

/** Small versions used to go here. Its posts are copied into #updates and
 *  only the server's owner still sees it, until the retire job deletes it. */
const RETIRED = 'small-updates';

// In a code box, where bold and headings don't work: plain text, short lines.
const WELCOME = [
  '```',
  'WELCOME TO THE PRICING TOOLBOX BETA',
  'Get help here, and hear what’s new.',
  '',
  'CAN’T SEE THE OTHER CHANNELS?',
  'Click "Connect Discord" on the app’s home screen.',
  '',
  'FOUND A PROBLEM, OR HAVE AN IDEA?',
  'Click "Report a problem" at the top of the app and',
  'type what happened. A private ticket opens here.',
  'Other testers can’t see it.',
  '',
  'WANT TO KNOW WHEN THERE’S AN UPDATE?',
  'Press the button below. Press it again to stop.',
  '',
  'A FEW RULES',
  '1. Be decent to each other.',
  '2. Don’t post other people’s plans, prices or',
  '   client details in the chat.',
  '3. The beta is by invitation, so please don’t pass',
  '   on the download link. Know someone who’d be a',
  '   good tester? Tell us.',
  '',
  // Must stay true: check it against reports.ts and the download page's note.
  'YOUR PRIVACY',
  'Your plans, measurements and prices stay on your',
  'computer. We can’t see them, even when you open a',
  'ticket. We only see:',
  '- what you write or attach yourself',
  '- what the app lists before you send a report: your',
  '  name, email, app version, and the tool, screen and',
  '  any error you had open',
  '- your account: name, email, company, tools, Discord',
  '  name if you connect it, and when you last used the',
  '  app',
  'We keep a copy of closed tickets. We never sell any',
  'of this.',
  '```',
].join('\n');
const SUPPORT = 'To get help, click **Report a problem** in the app. Your ticket opens here, and other testers can’t see it.';

const button = (custom_id: string, label: string, style: number) => [{ type: 1, components: [{ type: 2, style, label, custom_id }] }];

/** The bot's own settings: where button presses go, and being allowed to
 *  read what people write, for the ticket logs. */
async function appSettings(): Promise<string> {
  const app = (await bot('GET', '/applications/@me')).v;
  const readsMessages = 1 << 19;
  const want: Json = {};
  if (app.interactions_endpoint_url !== SELF) want.interactions_endpoint_url = SELF;
  if (!(app.flags & (readsMessages | (1 << 18)))) want.flags = app.flags | readsMessages;
  const failed: string[] = [];
  // One at a time, so one being refused doesn't stop the other.
  for (const k of Object.keys(want)) await bot('PATCH', '/applications/@me', { [k]: want[k] }).catch(() => failed.push(k === 'flags' ? 'reading messages for the logs' : 'the buttons'));
  return failed.length ? ` Couldn’t turn on: ${failed.join(', ')}.` : '';
}

async function setup(): Promise<Json> {
  const me = (await bot('GET', '/users/@me')).v;
  const guilds = (await bot('GET', '/users/@me/guilds')).v as Json[];
  if (guilds.length !== 1) throw new Error(guilds.length ? `the bot is in ${guilds.length} servers and should be in one` : 'the bot isn’t in a server yet');
  const g = guilds[0].id as string;
  const guild = (await bot('GET', `/guilds/${g}`)).v;
  const did: string[] = [];
  const saved = await db('discord_settings');

  const role: Record<string, string> = {};
  for (const r of ROLES) {
    const had = guild.roles.find((x: Json) => x.name === r.name && !x.managed);
    if (!had) did.push(`role ${r.name}`);
    role[r.name] = had?.id ?? (await bot('POST', `/guilds/${g}/roles`, { ...r, permissions: '0', mentionable: false })).v.id;
  }
  // Only a coloured name: the server's owner can already do everything.
  await bot('PUT', `/guilds/${g}/members/${guild.owner_id}/roles/${role.Owner}`).catch(() => did.push('couldn’t give you the Owner role: add it by hand'));

  const here = (await bot('GET', `/guilds/${g}/channels`)).v as Json[];
  const channel: Record<string, string> = {};
  // The one the bot posts versions in stays that one, whatever it's called now.
  const posting = here.find((x) => x.type === 0 && x.id === (saved.announcements || null));
  let above: Json | undefined;
  for (const c of CHANNELS) {
    const rule = (id: string, type: number, [allow, deny]: [bigint[], bigint[]]) => ({ id, type, allow: bits(...allow), deny: bits(...deny) });
    const permission_overwrites = [
      // The bot first, or hiding the channel would lock it out too.
      rule(me.id, 1, [[P.view, P.history, P.send, P.embed, P.sendInThreads, P.privateThreads, P.manageThreads], []]),
      rule(g, 0, c.all),
      ...(c.helper ? [rule(role.Helper, 0, c.helper)] : []),
      ...(c.tester ? [rule(role.Tester, 0, c.tester)] : []),
    ];
    const had = (c.name === 'updates' && posting) || here.find((x) => x.type === 0 && x.name === c.name && x !== posting);
    if (had) await bot('PATCH', `/channels/${had.id}`, { name: c.name, topic: c.topic, permission_overwrites });
    else did.push(`#${c.name}`);
    // A new one goes next to the one before it in the list.
    const where = above ? { position: above.position, parent_id: above.parent_id } : {};
    above = had ?? ((await bot('POST', `/guilds/${g}/channels`, { name: c.name, type: 0, topic: c.topic, permission_overwrites, ...where })).v as Json);
    channel[c.name] = above.id;
  }

  const old = here.find((x) => x.type === 0 && x.name === RETIRED);
  let left = '';
  if (old) {
    await gather(channel.updates, old.id, me.id);
    await bot('PATCH', `/channels/${old.id}`, {
      topic: 'Not used any more: every version is in #updates. Safe to delete.',
      permission_overwrites: [
        { id: me.id, type: 1, allow: bits(P.view, P.history), deny: '0' },
        { id: g, type: 0, allow: '0', deny: bits(P.view, ...TALK, P.invite) },
      ],
    });
    left = ` #${RETIRED}: ${(await leftIn(old.id, channel.updates, me.id)) || 'every post is in #updates, so it can go'}.`;
  }

  // One message of ours in each, kept up to date.
  for (const [name, content, components] of [['start-here', WELCOME, button('pings', 'Update pings on / off', 1)], ['support', SUPPORT, []]] as const) {
    const at = `/channels/${channel[name]}/messages`;
    const ours = ((await bot('GET', `${at}?limit=50`)).v as Json[]).filter((m) => m.author?.id === me.id && m.type === 0).at(-1);
    if (!ours) await bot('POST', at, { content, components, allowed_mentions: { parse: [] } });
    else if (ours.content !== content || (ours.components?.length ?? 0) !== components.length) await bot('PATCH', `${at}/${ours.id}`, { content, components, allowed_mentions: { parse: [] } });
  }

  const can = BigInt(guilds[0].permissions ?? '0');
  const lacks = can & 8n ? [] : [can & 2n ? '' : 'Kick Members', can & (1n << 17n) ? '' : 'Mention @everyone, @here and All Roles'].filter(Boolean);
  const settings = await appSettings();
  const extra = here.filter((x) => !Object.values(channel).includes(x.id) && x !== old).map((x) => x.name);
  return {
    guild: g,
    owner: guild.owner_id,
    tester_role: role.Tester,
    support: channel.support,
    owner_only: channel['owner-only'],
    updates_role: role['Update pings'],
    announcements: channel.updates,
    small_updates: '',
    ticket_logs: channel['ticket-logs'],
    result: `done. Made: ${did.join(', ') || 'nothing new'}.${left}${extra.length ? ` Not ours, left alone: ${extra.join(', ')}.` : ''}${settings}${lacks.length ? ` Turn on for the bot’s role: ${lacks.join('; ')}.` : ''}`,
  };
}

/** '0.12.10' sorts after '0.12.9'. */
const rank = (v: string) => v.split('.').reduce((n, x) => n * 1e4 + Number(x), 0);
const versionOf = (e: Json) => /^Version (\d+\.\d+\.\d+) is out$/.exec(e?.title ?? '')?.[1];

/** Copy versions posted in `from` into the post in `to` that came just before
 *  them, so one channel has every version in order. Nobody is pinged again. */
async function gather(to: string, from: string, me: string): Promise<void> {
  const posts = async (c: string) => ((await bot('GET', `/channels/${c}/messages?limit=100`)).v as Json[]).filter((m) => m.author?.id === me && m.embeds?.some(versionOf));
  const kept = await posts(to);
  const have = new Set(kept.flatMap((m) => m.embeds.map(versionOf)));
  const first = (m: Json) => rank(versionOf(m.embeds.find(versionOf))!);
  const add = new Map<Json, Json[]>();
  for (const e of (await posts(from)).flatMap((m) => m.embeds as Json[])) {
    const v = versionOf(e);
    if (!v || have.has(v)) continue;
    const home = kept.filter((m) => first(m) < rank(v)).sort((a, b) => first(b) - first(a))[0];
    if (home) add.set(home, [...(add.get(home) ?? []), e]);
  }
  for (const [m, more] of add) {
    const embeds = [...m.embeds, ...more]
      .sort((a: Json, b: Json) => rank(versionOf(a) ?? '0') - rank(versionOf(b) ?? '0'))
      .map(({ title, description, color }: Json) => ({ title, description, color }));
    await bot('PATCH', `/channels/${to}/messages/${m.id}`, { embeds });
  }
}

/** What would be lost if `from` was deleted. Empty: nothing. */
async function leftIn(from: string, to: string, me: string): Promise<string> {
  const read = async (c: string) => (await bot('GET', `/channels/${c}/messages?limit=100`)).v as Json[];
  const [there, kept] = [await read(from), await read(to)];
  const have = new Set(kept.filter((m) => m.author?.id === me).flatMap((m) => (m.embeds ?? []).map(versionOf)));
  const lost = there.filter((m) => m.author?.id !== me || !m.embeds?.length || !m.embeds.every((e: Json) => have.has(versionOf(e)))).length;
  return there.length === 100 ? 'too many posts to check' : lost ? `${lost} of its ${there.length} posts aren’t in #updates` : '';
}

/** Delete the old channel for good, if nothing in it would be lost. */
async function retire(): Promise<Json> {
  const s = await db('discord_settings');
  const me = (await bot('GET', '/users/@me')).v;
  const here = (await bot('GET', `/guilds/${s.guild}/channels`)).v as Json[];
  const old = here.find((x) => x.type === 0 && x.name === RETIRED);
  if (!old) return { result: `done. #${RETIRED} was already gone.` };
  if (!here.some((x) => x.id === s.announcements)) throw new Error('#updates is missing');
  const lost = await leftIn(old.id, s.announcements, me.id);
  if (lost) throw new Error(`#${RETIRED} kept: ${lost}`);
  await bot('DELETE', `/channels/${old.id}`);
  return { result: `done. #${RETIRED} is deleted.` };
}

// ---------- the welcome email ----------

/** Email the people just added to the invite list. The words are Supabase's
 *  "Invite user" email. One that can't be sent now is tried again later. */
async function welcome(): Promise<number> {
  const key = secret();
  let sent = 0;
  for (const p of (await db('claim_welcomes')).people as { email: string; last: boolean }[]) {
    const r = await fetch(`${env('SUPABASE_URL')}/auth/v1/invite`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: p.email.trim().toLowerCase() }),
    }).catch(() => null);
    const v: Json = (await r?.json().catch(() => null)) ?? {};
    const why = String(v.error_code ?? v.code ?? '').replace(/[^\w]/g, '').slice(0, 60);
    let result = 'sent';
    if (r?.ok) sent++;
    else if (why === 'email_exists') result = 'already signed in before, so no email was needed';
    else {
      console.error(`welcome: ${r?.status ?? 'no answer'} ${why}`);
      const passing = !r || r.status >= 500 || r.status === 429 || r.status === 401 || r.status === 403;
      if (passing && !p.last) continue;
      result = `failed: ${why || r?.status || 'no answer'}`;
    }
    await db('set_welcome', { address: p.email, result });
    if (result.startsWith('failed')) await tellOwner('A welcome email couldn’t be sent. The **welcome** column in the invite list says which one: check the address there.');
  }
  return sent;
}

/** A note in owner-only. It never stops the work it is about. */
async function tellOwner(text: string): Promise<void> {
  const s = await db('discord_settings');
  if (s.owner_only) await bot('POST', `/channels/${s.owner_only}/messages`, { content: `<@${s.owner}> ${text}`, allowed_mentions: { parse: [], users: [s.owner] } }).catch((e) => console.error(`owner note: ${e.message}`));
}

// ---------- tickets ----------

const KIND: Record<string, string> = { broken: 'Broken', numbers: 'Numbers look wrong', idea: 'Idea' };
const isId = (v: unknown): v is string => typeof v === 'string' && /^\d{15,20}$/.test(v);

const aboutOf = (r: Json) => [r.trade, r.place, r.version && `version ${r.version}`].filter(Boolean).join(' · ');

/** Open one, and say where. */
async function ticket(r: Json, s: Json): Promise<{ thread: string; private: boolean }> {
  const label = KIND[r.kind] ?? 'Report';
  const title = `#${r.id} ${label}`;
  const first = String(r.message).trim().split(/[\r\n]/)[0];
  const linked = isId(r.discord);
  const who = String(r.name || 'A tester').slice(0, 100);
  const embeds = [{
    title,
    description: `${r.message}${r.detail ? `\n\n**Error:** ${r.detail}` : ''}`.slice(0, 4000),
    footer: { text: aboutOf(r).slice(0, 300) || ' ' },
  }];
  // Nobody can be tagged by what someone typed, or by their name.
  // Your own reports tag you once: Discord refuses the same person twice.
  const tag = (...users: string[]) => ({ parse: [], users: [...new Set(users.filter(isId))] });

  if (!linked) {
    const m = await bot('POST', `/channels/${s.owner_only}/messages`, {
      content: `<@${s.owner}> From **${who}**, who hasn’t linked Discord. Their email is in the members table.`,
      embeds,
      allowed_mentions: tag(s.owner),
    });
    return { thread: m.v.id, private: false };
  }

  const t = (await bot('POST', `/channels/${s.support}/threads`, { name: `${title}: ${first}`.slice(0, 100), type: 12, invitable: false, auto_archive_duration: 10080 })).v.id;
  try {
    // They may have left the server since linking.
    const here = await bot('PUT', `/channels/${t}/thread-members/${r.discord}`).then(() => true, (e) => {
      if (e instanceof Refused && e.status < 500) return false;
      throw e;
    });
    await bot('PUT', `/channels/${t}/thread-members/${s.owner}`);
    await bot('POST', `/channels/${t}/messages`, {
      content: here
        ? `Thanks <@${r.discord}>. This ticket is private: write here if there’s more to add, and <@${s.owner}> will answer you here. When it’s sorted, press Close ticket. We keep a copy of the conversation.`
        : `<@${s.owner}> From **${who}**, who has left this server. Answer them by email.`,
      embeds,
      components: button('close', 'Close ticket', 2),
      allowed_mentions: tag(s.owner, ...(here ? [r.discord] : [])),
    });
  } catch (e) {
    // Don't leave an empty ticket behind: it is tried again later.
    await bot('DELETE', `/channels/${t}`).catch(() => {});
    throw e;
  }
  return { thread: t, private: true };
}

/** Everything said in a ticket, as plain text. */
async function transcript(r: Json, thread: string, by: string): Promise<string> {
  const said: Json[] = [];
  for (let before = ''; said.length < 2000; ) {
    const page = (await bot('GET', `/channels/${thread}/messages?limit=100${before && `&before=${before}`}`)).v as Json[];
    said.push(...page);
    if (page.length < 100) break;
    before = page[page.length - 1].id;
  }
  const when = (t: string) => `${new Date(t).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
  const lines = said.reverse().filter((m) => !m.author?.bot && (m.type === 0 || m.type === 19)).map((m) => {
    const names = new Map(((m.mentions ?? []) as Json[]).map((u) => [u.id, u.global_name || u.username]));
    const text = String(m.content ?? '').replace(/<@!?(\d+)>/g, (all, id) => (names.has(id) ? `@${names.get(id)}` : all));
    const files = ((m.attachments ?? []) as Json[]).map((a) => `[file: ${a.filename}]`);
    const what = [text, ...files].filter(Boolean).join('\n') || '[something that isn’t text]';
    return `[${when(m.timestamp)}] ${m.author?.global_name || m.author?.username || 'Someone'}:\n${what}\n`;
  });
  return [
    `Ticket #${r.id}: ${KIND[r.kind] ?? 'Report'}`,
    `From:   ${r.name || 'A tester'}`,
    `Sent:   ${when(r.sent)}`,
    `About:  ${aboutOf(r) || '-'}`,
    `Closed: ${when(new Date().toISOString())}, ${by}`,
    '',
    '--- THE REPORT ---',
    r.message,
    ...(r.detail ? [`Error: ${r.detail}`] : []),
    '',
    '--- THE CONVERSATION ---',
    ...(lines.length ? lines : ['Nobody wrote anything else.']),
    '',
  ].join('\r\n').replace(/\r?\n/g, '\r\n');
}

/** Put a copy in ticket-logs, then close it for good. */
async function close(r: Json, thread: string, by: string, tell?: (text: string) => Promise<unknown>): Promise<void> {
  const s = await db('discord_settings');
  const form = new FormData();
  form.append('payload_json', JSON.stringify({
    content: `**#${r.id} ${KIND[r.kind] ?? 'Report'}** from ${String(r.name || 'a tester').slice(0, 100)}, ${by}. <#${thread}>`,
    allowed_mentions: { parse: [] },
    attachments: [{ id: 0, filename: `ticket-${r.id}.txt` }],
  }));
  // The mark at the start makes Windows show accents and quotes properly.
  form.append('files[0]', new Blob(['\ufeff', await transcript(r, thread, by)], { type: 'text/plain; charset=utf-8' }), `ticket-${r.id}.txt`);
  await bot('POST', `/channels/${s.ticket_logs}/messages`, form);
  await db('set_closed', { report: r.id });
  // Before it is locked, or this would open it again.
  await tell?.('This ticket is closed. If it happens again, send a new report from the app.');
  await bot('PATCH', `/channels/${thread}`, { archived: true, locked: true });
}

/** Discord puts a ticket away after a week of silence. Log those too. */
async function quiet(): Promise<void> {
  for (const thread of (await db('open_tickets')).threads as string[]) {
    try {
      const gone = await bot('GET', `/channels/${thread}`).then((x) => !!x.v.thread_metadata?.archived, (e) => {
        if (e instanceof Refused && e.status === 404) return null;
        throw e;
      });
      if (gone === false) continue;
      const { report } = await db('claim_close', { thread });
      if (!report) continue;
      // Deleted by hand: there is nothing left to copy.
      if (gone === null) await db('set_closed', { report: report.id });
      else await close(report, thread, 'after a week with no messages');
    } catch (e) {
      console.error(`quiet ticket: ${(e as Error).message}`);
    }
  }
}

// ---------- people and news ----------

async function removals(): Promise<void> {
  const s = await db('discord_settings');
  for (const p of (await db('to_remove')).people as Json[]) {
    try {
      const at = `/guilds/${s.guild}/members/${p.discord}`;
      const who = `**${String(p.name || 'Someone').slice(0, 100)}** (<@${p.discord}>)`;
      let said = `${who} is off the invite list, so I removed them from this server.`;
      if (p.discord === s.owner) said = '';
      else {
        await bot('DELETE', at).catch(async (e) => {
          if (!(e instanceof Refused) || e.status >= 500) throw e;
          // They had left already.
          if (e.status === 404) return void (said = '');
          for (const r of [s.tester_role, s.updates_role]) await bot('DELETE', `${at}/roles/${r}`).catch(() => {});
          said = `${who} is off the invite list. I took their Tester role away but I’m not allowed to remove them: right-click their name and choose Kick.`;
        });
      }
      await db('set_removed', { who: p.member });
      if (said) await bot('POST', `/channels/${s.owner_only}/messages`, { content: said, allowed_mentions: { parse: [] } });
    } catch (e) {
      console.error(`removal: ${(e as Error).message}`);
    }
  }
}

/** Post every version that hasn't been posted, one by one and in order, and
 *  say which is the newest posted. */
async function release(): Promise<string> {
  const s = await db('discord_settings');
  if (!s.announcements) return s.last_release;
  const r = await fetch(NOTES);
  // Older versions have no notes file.
  if (r.status === 404) return s.last_release;
  if (!r.ok) throw new Error(`notes: ${r.status}`);
  const { version, notes, earlier } = await r.json();
  const all = Object.entries({ ...(earlier ?? {}), [version]: notes }) as [string, unknown][];
  if (all.length > 20 || !all.every(([v, n]) => /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(v) && Array.isArray(n))) throw new Error('notes: not as expected');
  let last = s.last_release as string;
  for (const [v, n] of all.sort((a, b) => rank(a[0]) - rank(b[0]))) {
    const { go, was } = await db('take_release', { version: v });
    if (!go) continue;
    // Only the newest pings, however many were waiting.
    const ping = s.updates_role && v === version;
    try {
      await bot('POST', `/channels/${s.announcements}/messages`, {
        content: ping ? `<@&${s.updates_role}>` : '',
        embeds: [{
          title: `Version ${v} is out`,
          description: `${(n as unknown[]).map((x) => `• ${x}`).join('\n')}`.slice(0, 3800) + '\n\nOpen the app and it offers the update at the top of the window.',
          color: 0x1f5c45,
        }],
        allowed_mentions: { parse: [], roles: ping ? [s.updates_role] : [] },
      });
    } catch (e) {
      await db('undo_release', { version: v, was });
      throw e;
    }
    last = v;
  }
  return last;
}

async function tickets(): Promise<number> {
  const s = await db('discord_settings');
  let n = 0;
  for (;;) {
    const { reports } = await db('claim_reports');
    for (const r of reports as Json[]) {
      try {
        await db('set_ticket', { report: r.id, ...(await ticket(r, s)) });
        n++;
      } catch (e) {
        console.error(`report ${r.id}: ${(e as Error).message}`);
      }
    }
    if (reports.length < 5) return n;
  }
}

// ---------- linking ----------

async function link(url: URL): Promise<string> {
  const state = url.searchParams.get('state') ?? '';
  const code = url.searchParams.get('code') ?? '';
  // "Cancel" on Discord's page.
  if (!code) return 'no';
  if (!/^[0-9a-f]{64}$/.test(state)) return 'old';
  const { member } = await db('take_discord_link', { link: state });
  if (!member) return 'old';
  const s = await db('discord_settings');

  const basic = { Authorization: `Basic ${btoa(`${s.app_id}:${env('DISCORD_CLIENT_SECRET').trim()}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' };
  const got = await fetch(`${API}/oauth2/token`, { method: 'POST', headers: basic, body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: SELF }) });
  if (!got.ok) throw new Refused('token', got.status, 0);
  const { access_token } = await got.json();
  try {
    const r = await fetch(`${API}/users/@me`, { headers: { Authorization: `Bearer ${access_token}` } });
    if (!r.ok) throw new Refused('who', r.status, 0);
    const u = await r.json();
    if (!isId(u.id)) throw new Error('no id');
    const added = await bot('PUT', `/guilds/${s.guild}/members/${u.id}`, { access_token, roles: [s.tester_role] });
    // Already in the server: that call changes nothing, so give the role here.
    if (added.status === 204) await bot('PUT', `/guilds/${s.guild}/members/${u.id}/roles/${s.tester_role}`);
    await db('save_discord', { who: member, discord: u.id, called: u.global_name || u.username || 'Discord' });
    return 'ok';
  } finally {
    // It has done its job. We never keep it.
    await fetch(`${API}/oauth2/token/revoke`, { method: 'POST', headers: basic, body: new URLSearchParams({ token: access_token, token_type_hint: 'access_token' }) }).catch(() => {});
  }
}

// ---------- buttons ----------

let verifyKey: Promise<CryptoKey> | null = null;
const hex = (s: string) => new Uint8Array((s.match(/../g) ?? []).map((x) => parseInt(x, 16)));

/** Did Discord really send this? */
async function fromDiscord(signature: string, time: string, body: string): Promise<boolean> {
  if (!/^[0-9a-f]{128}$/i.test(signature)) return false;
  verifyKey ??= bot('GET', '/applications/@me').then((x) => crypto.subtle.importKey('raw', hex(x.v.verify_key), { name: 'Ed25519' }, false, ['verify']));
  // Not remembered if it failed.
  verifyKey.catch(() => (verifyKey = null));
  return crypto.subtle.verify({ name: 'Ed25519' }, await verifyKey, hex(signature), new TextEncoder().encode(time + body));
}

/** What to answer, within Discord's 3 seconds. */
async function pressed(i: Json): Promise<Json> {
  if (i.type === 1) return { type: 1 };
  const whisper = (content: string) => ({ type: 4, data: { content, flags: 64, allowed_mentions: { parse: [] } } });
  const who = i.member?.user;
  if (i.type !== 3 || !who) return whisper('That button doesn’t do anything any more.');

  if (i.data?.custom_id === 'pings') {
    const s = await db('discord_settings');
    const on = !(i.member.roles as string[]).includes(s.updates_role);
    await bot(on ? 'PUT' : 'DELETE', `/guilds/${s.guild}/members/${who.id}/roles/${s.updates_role}`);
    return whisper(on ? 'Done. You’ll get a ping when there’s an update. Press the button again to stop.' : 'Done. No more update pings.');
  }
  if (i.data?.custom_id === 'close') {
    const { report } = await db('claim_close', { thread: i.channel_id });
    if (!report) return whisper('This ticket is already closed, or is closing now.');
    const answer = (content: string) =>
      fetch(`${API}/webhooks/${i.application_id}/${i.token}/messages/@original`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content }) }).catch(() => {});
    const name = String(who.global_name || who.username).slice(0, 100);
    // Copying it takes longer than 3 seconds.
    EdgeRuntime.waitUntil(
      close(report, i.channel_id, `closed by ${name}`, answer).catch(async (e) => {
        console.error(`close: ${(e as Error).message}`);
        await answer('That didn’t work. Please try again in five minutes.');
      }),
    );
    return { type: 5 };
  }
  return whisper('That button doesn’t do anything any more.');
}

Deno.serve(async (req: Request) => {
  if (req.method === 'GET') {
    let how = 'error';
    try {
      how = await link(new URL(req.url));
    } catch (e) {
      console.error(`link: ${(e as Error).message}`);
    }
    return new Response(null, { status: 302, headers: { Location: `${PAGE}?r=${how}`, 'Cache-Control': 'no-store' } });
  }
  const say = (status: number, v: Json) => new Response(JSON.stringify(v), { status, headers: { 'Content-Type': 'application/json' } });
  if (req.method !== 'POST') return say(405, {});
  const text = await req.text();
  const signature = req.headers.get('X-Signature-Ed25519');
  if (signature !== null) {
    try {
      if (!(await fromDiscord(signature, req.headers.get('X-Signature-Timestamp') ?? '', text))) return say(401, {});
      return say(200, await pressed(JSON.parse(text)));
    } catch (e) {
      console.error(`button: ${(e as Error).message}`);
      return say(500, {});
    }
  }
  let job: unknown = '';
  try {
    job = JSON.parse(text)?.job;
  } catch {
    /* not for us */
  }
  try {
    if (job === 'tickets') return say(200, { opened: await tickets() });
    if (job === 'removals') return await removals(), say(200, {});
    if (job === 'release') return say(200, { posted: await release() });
    if (job === 'welcome') return say(200, { sent: await welcome() });
    if (job === 'daily') {
      for (const part of [tickets, quiet, removals, release, welcome]) await part().catch((e) => console.error(`daily: ${(e as Error).message}`));
      return say(200, {});
    }
    if (job === 'setup' || job === 'retire') {
      if (!(await db('take_setup')).go) return say(403, { error: 'nobody asked' });
      const done = await (job === 'setup' ? setup : retire)().catch((e) => ({ result: `failed: ${(e as Error).message}` }));
      await db('save_setup', { done });
      // Reports that came in before there was anywhere to put them.
      await tickets();
      return say(200, {});
    }
    return say(400, {});
  } catch (e) {
    console.error(`${job}: ${(e as Error).message}`);
    return say(500, {});
  }
});
