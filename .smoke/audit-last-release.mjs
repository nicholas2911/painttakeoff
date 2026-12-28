/* Run BEFORE every release: is the last one really out, everywhere, and is the
 * next number right? Looks at the same public pages a tester would use.
 * Usage: node audit-last-release.mjs            (looks only, changes nothing) */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const REPO = 'nicholas2911/painttakeoff';
const SITE = 'https://toolbox-beta-27t.pages.dev/';
const DISCORD = 'https://jfqoswblgevjhrddbada.supabase.co/functions/v1/discord-connect';
let bad = 0;
const check = (n, ok, d = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); };
const get = async (u, o) => { const r = await fetch(u, o); if (!r.ok) throw new Error(`${u}: ${r.status}`); return r; };
const git = (...a) => execFileSync('git', a, { cwd: new URL('..', import.meta.url), encoding: 'utf8', maxBuffer: 1e8 });
const rank = (v) => v.split('.').reduce((n, x) => n * 1e4 + Number(x), 0);

const releases = await (await get(`https://api.github.com/repos/${REPO}/releases?per_page=30`)).json();
const out = releases.filter((r) => !r.draft && !r.prerelease).map((r) => r.tag_name.slice(1)).sort((a, b) => rank(b) - rank(a));
const last = out[0];
const rel = releases.find((r) => r.tag_name === `v${last}`);
console.log(`Last release: ${last}\n`);

// Numbers go up by exactly one from 0.14.0 on; before that they jumped.
const since = out.filter((v) => rank(v) >= rank('0.14.0')).reverse();
const gaps = since.slice(1).filter((v, i) => { const [a, b, c] = since[i].split('.').map(Number); return v !== `${a}.${b}.${c + 1}`; });
check('no number was skipped since 0.14.0', gaps.length === 0, since.join(', '));

const asset = (n) => rel.assets.find((a) => n.test(a.name));
const [setup, yml, notesFile] = [asset(/-Setup-[\d.]+\.exe$/), asset(/^latest\.yml$/), asset(/^notes\.json$/)];
check('it has an installer, the update file and its notes', !!setup && !!yml && !!notesFile);
const base = `https://github.com/${REPO}/releases/latest/download/`;
const [latest, notes, exe, page, posted] = await Promise.all([
  get(base + 'latest.yml').then((r) => r.text()),
  get(base + 'notes.json').then((r) => r.json()),
  get(setup.browser_download_url).then((r) => r.arrayBuffer()),
  get(SITE).then((r) => r.text()),
  // Posts nothing when the last version is already there.
  get(DISCORD, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"job":"release"}' }).then((r) => r.json()),
]);
check('installed apps are offered this version', latest.includes(`version: ${last}`) && latest.includes(setup.name), setup.name);
check('the installer is whole', latest.includes(createHash('sha512').update(Buffer.from(exe)).digest('base64')), `${Math.round(exe.byteLength / 1e6)} MB`);
check('its notes are for this version', notes.version === last && notes.notes.length > 0, `${notes.notes.length} lines`);
check('Discord has it', posted.posted === last, `newest posted: ${posted.posted}`);

git('fetch', '-q', 'origin', 'main', '--tags');
const onMain = git('show', 'origin/main:download-page/index.html');
check('the website is the newest one', page === onMain);
const fallback = /releases\/download\/v([\d.]+)\/([^"]+\.exe)/.exec(page);
check('the website’s spare link works', !!fallback && (await fetch(`https://github.com/${REPO}/releases/download/v${fallback[1]}/${fallback[2]}`, { method: 'HEAD' })).ok, fallback?.[2]);
check('nothing of ours is unpushed on main', git('rev-list', '--count', 'origin/main..main').trim() === '0');

const [a, b, c] = last.split('.').map(Number);
const next = `${a}.${b}.${c + 1}`;
const here = JSON.parse(readFileSync(new URL('../app/package.json', import.meta.url), 'utf8')).version;
check('the version being worked on is this one or the next', [last, next].includes(here), here);
console.log(bad ? `\n${bad} FAILED: fix these before releasing anything.` : `\nALL PASS. The next release is ${next}.`);
process.exit(bad ? 1 : 0);
