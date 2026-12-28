/* A stand-in for the accounts server, inside the test browser: same
 * addresses, same answers, its own signing key. The built app is tested as
 * it is; only the public key in its script is swapped on the way in, so
 * there is no test door in the app itself. Nothing reaches the internet. */
import { webcrypto as crypto } from 'node:crypto';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../app/src/auth/server.ts', import.meta.url), 'utf8');
const pick = (re) => src.match(re)[1];
export const AUTH_URL = pick(/AUTH_URL = '([^']+)'/);
const REAL = { kid: pick(/kid: '([^']+)'/), x: pick(/x: '([^']+)'/), y: pick(/y: '([^']+)'/) };
const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
export const DAY = 86_400_000;
export const ALL_TOOLS = ['paint', 'walls', 'flooring', 'gc', 'exterior', 'electrical', 'plumbing', 'concrete', 'hvac'];

export async function standin() {
  const algo = { name: 'ECDSA', namedCurve: 'P-256' };
  const keys = await crypto.subtle.generateKey(algo, true, ['sign']);
  const other = await crypto.subtle.generateKey(algo, true, ['sign']);
  const pub = await crypto.subtle.exportKey('jwk', keys.publicKey);
  const s = {
    /** ok | offline | down | busy | wifi (a hotel page answers) | nolist (address not allowed) */
    mode: 'ok',
    /** email -> { tools, ends, name, company } */
    members: {},
    /** Emails that may sign in, or null for anyone. */
    invites: null,
    code: '12345678',
    calls: [],
    /** What send_report filed, newest last. rest: ok | missing | full | lost */
    reports: [],
    rest: 'ok',
    /** null: not set up on the server. Else { ready, name } */
    discord: null,
    /** What owner_activity answers, and the only email it answers. */
    owner: '',
    invite: () => 'bad',
    activity: null,
    refresh: new Map(),
    n: 0,
    async token(email, { signedAt = Date.now(), badKey = false, claims = {} } = {}) {
      const m = (s.members[email] ??= { tools: ALL_TOOLS, ends: null });
      const iat = Math.floor(signedAt / 1000);
      const body = `${b64({ alg: 'ES256', kid: REAL.kid, typ: 'JWT' })}.${b64({
        iss: AUTH_URL, aud: 'authenticated', sub: `id-${email}`, email, role: 'authenticated', iat, exp: iat + 3600,
        user_metadata: { name: m.name ?? '', company: m.company ?? '' }, app_tools: m.tools, app_ends: m.ends, ...claims,
      })}`;
      const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, (badKey ? other : keys).privateKey, Buffer.from(body));
      return `${body}.${Buffer.from(sig).toString('base64url')}`;
    },
    async session(email, opt) {
      const refresh = `r${++s.n}`;
      s.refresh.set(refresh, email);
      return { access_token: await s.token(email, opt), refresh_token: refresh, token_type: 'bearer', expires_in: 3600 };
    },
    async install(ctx) {
      await ctx.route('**/assets/*.js', async (route) => {
        const r = await route.fetch();
        const js = (await r.text()).replace(REAL.x, pub.x).replace(REAL.y, pub.y);
        await route.fulfill({ response: r, body: js });
      });
      await ctx.route(`${new URL(AUTH_URL).origin}/**`, async (route) => {
        const q = route.request();
        const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
        if (q.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const path = q.url().slice(AUTH_URL.length);
        const body = q.postDataJSON() ?? {};
        s.calls.push({ path, body });
        const say = (status, v) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(v) });
        const no = (status, error_code) => say(status, { code: status, error_code, msg: error_code });
        if (s.mode === 'offline') return route.abort('internetdisconnected');
        if (s.mode === 'down') return say(503, { message: 'down' });
        if (s.mode === 'wifi') return route.fulfill({ status: 200, headers: cors, contentType: 'text/html', body: '<html>Log in to Wi-Fi</html>' });
        const rest = q.url().split('/rest/v1')[1];
        if (rest) {
          s.calls.at(-1).path = rest;
          const claims = JSON.parse(Buffer.from((q.headers().authorization ?? '').split('.')[1] ?? '', 'base64url').toString() || 'null');
          if (rest.endsWith('_discord')) {
            if (!s.discord) return say(404, { code: 'PGRST202', message: 'no such function' });
            if (rest === '/rpc/start_discord') return say(200, { url: 'https://discord.com/oauth2/authorize?state=abc' });
            if (rest === '/rpc/stop_discord') s.discord.name = '';
            return say(200, rest === '/rpc/my_discord' ? s.discord : {});
          }
          if (rest === '/rpc/am_owner') return say(200, { owner: !!s.owner && claims?.email === s.owner });
          if (rest === '/rpc/owner_activity') {
            if (!s.owner || claims?.email !== s.owner) return say(403, { code: 'PT403', message: 'not_owner' });
            return say(200, s.activity);
          }
          if (rest === '/rpc/owner_invite') {
            if (!s.owner || claims?.email !== s.owner) return say(403, { code: 'PT403', message: 'not_owner' });
            return say(200, { result: s.invite(body) });
          }
          if (s.rest === 'missing') return say(404, { code: 'PGRST202', message: 'no such function' });
          if (s.rest === 'full') return say(429, { code: 'PT429', message: 'too_many_reports' });
          if (!claims || claims.exp * 1000 < Date.now()) return say(401, { code: 'PGRST301', message: 'JWT expired' });
          const had = s.reports.find((x) => x.key === body.report.key);
          if (!had) s.reports.push({ ...body.report, from: claims.email, id: s.reports.length + 1 });
          // The answer gets lost on the way back.
          if (s.rest === 'lost') return route.abort('connectionreset');
          return say(200, { id: had?.id ?? s.reports.length });
        }
        if (path === '/otp') {
          if (s.mode === 'busy') return no(429, 'over_email_send_rate_limit');
          if (s.mode === 'nolist') return no(400, 'email_address_not_authorized');
          if (s.invites && !s.members[body.email] && !s.invites.includes(body.email)) return say(403, { code: 403, msg: 'not_invited' });
          const m = (s.members[body.email] ??= { tools: ALL_TOOLS, ends: null });
          m.name ??= body.data?.name;
          m.company ??= body.data?.company;
          return say(200, {});
        }
        if (path === '/verify') return body.token === s.code ? say(200, await s.session(body.email)) : no(403, 'otp_expired');
        if (path.startsWith('/token')) {
          const email = s.refresh.get(body.refresh_token);
          if (!email) return no(400, 'refresh_token_not_found');
          s.refresh.delete(body.refresh_token);
          return say(200, await s.session(email));
        }
        if (path.startsWith('/user')) return say(200, {});
        if (path.startsWith('/logout')) return route.fulfill({ status: 204, headers: cors });
        return no(404, 'unexpected');
      });
    },
  };
  return s;
}
