/* Versions go up one at a time: after 0.14.0 comes 0.14.1, then 0.14.2, with
 * none skipped. Run before a release, by hand and by the release workflow:
 *   node .github/check-version.cjs 0.14.1 0.14.0     (new one, last released)
 * Also writes the notes file for Discord when given a place to put it. */
const fs = require('node:fs');
const path = require('node:path');
const [now, last, out] = process.argv.slice(2).map((v) => v.replace(/^v/, ''));
const stop = (why) => {
  console.error(`::error::${why}`);
  process.exit(1);
};
const parts = (v) => (/^\d+\.\d+\.\d+$/.test(v ?? '') ? v.split('.').map(Number) : stop(`"${v}" is not a version`));
const app = path.join(__dirname, '..', 'app');
const news = JSON.parse(fs.readFileSync(path.join(app, 'src', 'whatsNew.json'), 'utf8'));
parts(now);
if (JSON.parse(fs.readFileSync(path.join(app, 'package.json'), 'utf8')).version !== now) stop(`the app says it is another version, not ${now}`);
const [a, b, c] = parts(last);
const next = `${a}.${b}.${c + 1}`;
// The same version again is a second try at one that failed halfway.
if (now !== last && now !== next) stop(`${now} is out of step: the last release is ${last}, so the next one is ${next}`);
if (!news[now]?.length) stop(`${now} has nothing in whatsNew.json, so Discord and the app would have nothing to say`);
// The website's spare link, used when it can't look up the newest version.
const site = fs.readFileSync(path.join(__dirname, '..', 'download-page', 'index.html'), 'utf8');
if (!site.includes(`/releases/download/v${now}/Pricing-Toolbox-Setup-${now}.exe"`)) stop(`the spare link in download-page/index.html doesn't lead to ${now}`);
const rank = (v) => v.split('.').reduce((n, x) => n * 1e4 + Number(x), 0);
// The ones before go along too, so a post that failed is made up next time.
const earlier = Object.fromEntries(Object.entries(news).filter(([v]) => rank(v) < rank(now)).sort((x, y) => rank(x[0]) - rank(y[0])).slice(-10));
if (out) fs.writeFileSync(out, JSON.stringify({ version: now, notes: news[now], earlier }));
console.log(now === last ? `${now} again.` : `${now} follows ${last}.`);
