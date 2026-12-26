/**
 * Everything that talks to Discord. Three jobs:
 *   GET  ?code&state     someone pressed Connect Discord and said yes
 *   POST {job:"tickets"} open a private ticket for each report without one
 *   POST {job:"setup"}   build the server's roles and channels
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

type Json = Record<string, any>;
const env = (k: string) => Deno.env.get(k) ?? '';

class Refused extends Error {
  constructor(what: string, readonly status: number, readonly code: number) {
    super(`${what}: ${status}${code ? ` (${code})` : ''}`);
  }
}

/** Call one of the database functions kept for this one. */
async function db(fn: string, args: Json = {}): Promise<Json> {
  const keys = env('SUPABASE_SECRET_KEYS');
  const key = keys ? JSON.parse(keys).default : env('SUPABASE_SERVICE_ROLE_KEY');
  const headers: Record<string, string> = { apikey: key, 'Content-Type': 'application/json' };
  // The older kind of key goes in both places.
  if (key.startsWith('ey')) headers.Authorization = `Bearer ${key}`;
  const r = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/${fn}`, { method: 'POST', headers, body: JSON.stringify(args) });
  if (!r.ok) throw new Error(`database ${fn}: ${r.status}`);
  return await r.json();
}

/** Ask Discord as the bot. Waits and tries again when told to slow down. */
async function bot(method: string, path: string, body?: unknown): Promise<any> {
  for (let go = 0; ; go++) {
    const r = await fetch(API + path, {
      method,
      headers: {
        Authorization: `Bot ${env('DISCORD_BOT_TOKEN').trim()}`,
        'User-Agent': 'DiscordBot (https://toolbox-beta-27t.pages.dev, 1)',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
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
    name: 'announcements',
    topic: 'New versions and big news',
    all: [[], [P.view, ...TALK, P.invite]],
    helper: [[P.view, P.history, P.react], []],
    tester: [[P.view, P.history, P.react], []],
  },
  {
    name: 'small-updates',
    topic: 'Minor fixes and changes',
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
];

// In a code box, where bold and headings don't work: plain text, short lines.
const WELCOME = [
  '```',
  'WELCOME TO THE TOOL BOX BETA',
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
  'A FEW RULES',
  '1. Be decent to each other.',
  '2. Don’t post other people’s plans, prices or',
  '   client details in the chat.',
  '3. The beta is by invitation, so please don’t pass',
  '   on the download link. Know someone who’d be a',
  '   good tester? Tell us.',
  '```',
].join('\n');
const SUPPORT = 'To get help, click **Report a problem** in the app. Your ticket opens here, and other testers can’t see it.';

async function setup(): Promise<Json> {
  const me = (await bot('GET', '/users/@me')).v;
  const guilds = (await bot('GET', '/users/@me/guilds')).v as Json[];
  if (guilds.length !== 1) throw new Error(guilds.length ? `the bot is in ${guilds.length} servers and should be in one` : 'the bot isn’t in a server yet');
  const g = guilds[0].id as string;
  const guild = (await bot('GET', `/guilds/${g}`)).v;
  const did: string[] = [];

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
  for (const c of CHANNELS) {
    const rule = (id: string, type: number, [allow, deny]: [bigint[], bigint[]]) => ({ id, type, allow: bits(...allow), deny: bits(...deny) });
    const permission_overwrites = [
      // The bot first, or hiding the channel would lock it out too.
      rule(me.id, 1, [[P.view, P.history, P.send, P.embed, P.sendInThreads, P.privateThreads, P.manageThreads], []]),
      rule(g, 0, c.all),
      ...(c.helper ? [rule(role.Helper, 0, c.helper)] : []),
      ...(c.tester ? [rule(role.Tester, 0, c.tester)] : []),
    ];
    const had = here.find((x) => x.type === 0 && x.name === c.name);
    if (had) await bot('PATCH', `/channels/${had.id}`, { topic: c.topic, permission_overwrites });
    else did.push(`#${c.name}`);
    channel[c.name] = had?.id ?? (await bot('POST', `/guilds/${g}/channels`, { name: c.name, type: 0, topic: c.topic, permission_overwrites })).v.id;
  }

  // One message of ours in each, kept up to date.
  for (const [name, content] of [['start-here', WELCOME], ['support', SUPPORT]] as const) {
    const at = `/channels/${channel[name]}/messages`;
    const ours = ((await bot('GET', `${at}?limit=50`)).v as Json[]).filter((m) => m.author?.id === me.id && m.type === 0).at(-1);
    if (!ours) await bot('POST', at, { content, allowed_mentions: { parse: [] } });
    else if (ours.content !== content) await bot('PATCH', `${at}/${ours.id}`, { content, allowed_mentions: { parse: [] } });
  }

  const extra = here.filter((x) => !CHANNELS.some((c) => c.name === x.name && x.type === 0)).map((x) => x.name);
  return {
    guild: g,
    owner: guild.owner_id,
    tester_role: role.Tester,
    support: channel.support,
    owner_only: channel['owner-only'],
    result: `done. Made: ${did.join(', ') || 'nothing new'}.${extra.length ? ` Not ours, left alone: ${extra.join(', ')}.` : ''}`,
  };
}

// ---------- tickets ----------

const KIND: Record<string, string> = { broken: 'Broken', numbers: 'Numbers look wrong', idea: 'Idea' };
const isId = (v: unknown): v is string => typeof v === 'string' && /^\d{15,20}$/.test(v);

/** Open one, and say where. */
async function ticket(r: Json, s: Json): Promise<string> {
  const label = KIND[r.kind] ?? 'Report';
  const title = `#${r.id} ${label}`;
  const first = String(r.message).trim().split(/[\r\n]/)[0];
  const linked = isId(r.discord);
  const who = String(r.name || 'A tester').slice(0, 100);
  const about = [r.trade, r.place, r.version && `version ${r.version}`].filter(Boolean).join(' · ');
  const embeds = [{
    title,
    description: `${r.message}${r.detail ? `\n\n**Error:** ${r.detail}` : ''}`.slice(0, 4000),
    footer: { text: about.slice(0, 300) || ' ' },
  }];
  // Nobody can be tagged by what someone typed, or by their name.
  const tag = (...users: string[]) => ({ parse: [], users: users.filter(isId) });

  if (!linked) {
    const m = await bot('POST', `/channels/${s.owner_only}/messages`, {
      content: `<@${s.owner}> From **${who}**, who hasn’t linked Discord. Their email is in the members table.`,
      embeds,
      allowed_mentions: tag(s.owner),
    });
    return m.v.id;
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
        ? `Thanks <@${r.discord}>. This ticket is private: write here if there’s more to add, and <@${s.owner}> will answer you here.`
        : `<@${s.owner}> From **${who}**, who has left this server. Answer them by email.`,
      embeds,
      allowed_mentions: tag(s.owner, ...(here ? [r.discord] : [])),
    });
  } catch (e) {
    // Don't leave an empty ticket behind: it is tried again later.
    await bot('DELETE', `/channels/${t}`).catch(() => {});
    throw e;
  }
  return t;
}

async function tickets(): Promise<number> {
  const s = await db('discord_settings');
  let n = 0;
  for (;;) {
    const { reports } = await db('claim_reports');
    for (const r of reports as Json[]) {
      try {
        await db('set_ticket', { report: r.id, thread: await ticket(r, s) });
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
  const job = await req.json().then((v) => v?.job, () => '');
  try {
    if (job === 'tickets') return say(200, { opened: await tickets() });
    if (job === 'setup') {
      if (!(await db('take_setup')).go) return say(403, { error: 'nobody asked' });
      const done = await setup().catch((e) => ({ result: `failed: ${(e as Error).message}` }));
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
