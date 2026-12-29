// Tiny server for goodwill.thriftly.com. No dependencies.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const PORT = process.env.PORT || 3000;
const SITE_ORIGIN = process.env.SITE_ORIGIN || 'https://goodwill.thriftly.com';
const DU_ORIGIN = process.env.DU_ORIGIN || 'https://du.thriftly.com';
// du.thriftly.com is the University of Denver site: same server, its own pages.
const isDu = (req) => /^du\./i.test(String(req.headers['x-forwarded-host'] || req.headers.host || ''));
const DU_ROUTES = { '/': 'du/index.html', '/walkthrough': 'du/walkthrough.html', '/walkthrough/': 'du/walkthrough.html' };
const DU_PAGES = { '/instructions': 'du-instructions', '/skill': 'du-skill', '/billy': 'du-billy', '/joshua': 'du-joshua', '/peter': 'du-peter', '/leah': 'du-leah' };
// Saved talks: one small JSON file per talk, on a disk that outlives deploys.
const DATA = process.env.DATA_DIR || path.join(ROOT, 'data');
const TALKS_DIR = path.join(DATA, 'talks');
const NPS_DIR = path.join(DATA, 'nps');          // answers to the two-question survey, with no name or email
const NPS_DU_DIR = path.join(DATA, 'nps-du');    // the DU survey keeps its own answers
const TALKS_KEY = process.env.TALKS_KEY || '';   // the private link for Andy is /talks/<TALKS_KEY>. With no key, that page is off.
const KEEP_MS = 30 * 24 * 3600 * 1000;           // talks are deleted after 30 days
const MAX_BODY = 200 * 1024, MAX_TALKS = 2000, SHOW_TALKS = 200, MAX_NPS = 5000;
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};
const ROUTES = {
  '/': 'deck/index.html',
  '/deck': 'deck/index.html',
  '/deck/': 'deck/index.html',
  '/resources': 'index.html',
  '/resources/': 'index.html',
  '/one-pager': 'one-pager.html',
  '/nps': 'nps.html',
  '/one-pager.pdf': 'Goodwill-Operating-System-one-pager.pdf',
  '/skill': 'skill.html',
  '/skill/': 'skill.html',
  '/skill.md': 'skills/interview-me.md',
  '/cloudinstructions.txt': 'claude-instructions.txt',
  '/claudeinstructions.txt': 'claude-instructions.txt',
};
const REDIRECTS = {
  '/march': 'https://wireframes.thriftly.com/deck/',
  '/march/': 'https://wireframes.thriftly.com/deck/',
  '/interview': '/new',
  '/interview/': '/new',
};
const ALLOWED = new Set(['index.html', 'deck/index.html', ...fs.readdirSync(path.join(__dirname, 'deck/img')).map(f => 'deck/img/' + f), 'skill.html', 'one-pager.html', 'nps.html', 'Goodwill-Operating-System-one-pager.pdf',
  'skills/interview-me.md', 'skills/starter-instructions.md', 'skills/red-team.md', 'skills/add-20-iq-points-to-your-ai.md',
  'claude-instructions.txt', 'vendor/elevenlabs-client.js', 'vendor/xlsx.full.min.js', 'andy.jpg',
  'emails/nps-survey.html', 'emails/nps-survey.txt', 'emails/face-low.png', 'emails/face-high.png',
  'beth/marion-lift.png', 'beth/rebalancing-options.md', 'beth/rebalancing-build.md', 'brandon/getting-started.md', 'fitzpatrick/door-to-sale.md', 'wheeler/start.md', 'tway/start.md', 'miller/start.md', 'butler/start.md', 'mathias/start.md', 'grimm/start.md', 'wingader/start.md', 'wink/start.md', 'cunningham/start.md', 'payton/start.md']);   // the survey email, so the session that drafts it reads the exact text
// One interview page per person: goodwill.thriftly.com/<slug>. Agent IDs live in people.json.
// /new is the same page for anyone: it asks for an email.
const PEOPLE = JSON.parse(fs.readFileSync(path.join(ROOT, 'people.json'), 'utf8'));
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, '&#39;').replace(/"/g, '&quot;');

function send(res, status, headers, body) {
  res.writeHead(status, {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Strict-Transport-Security': 'max-age=31536000',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'microphone=(self)',
    ...headers,
  });
  res.end(body);
}
const text = (res, status, body) => send(res, status, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }, body);

// ---- Saved talks ------------------------------------------------------------
for (const d of [TALKS_DIR, NPS_DIR, NPS_DU_DIR]) { try { fs.mkdirSync(d, { recursive: true }); } catch (e) { console.error('nothing can be saved here:', e.code); } }
const str = (v, n) => (typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : '').slice(0, n);
const EMAIL = /^[^\s@,;:<>"'()\[\]\\]+@[^\s@,;:<>"'()\[\]\\]+\.[a-z]{2,}$/i;   // one plain address and nothing else
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function cleanTalk(b) {
  if (!b || typeof b !== 'object') return null;
  const id = str(b.id, 40);
  if (!ID.test(id)) return null;
  const slug = str(b.slug, 40);
  if (!Object.prototype.hasOwnProperty.call(PEOPLE, slug)) return null;
  const lines = (Array.isArray(b.lines) ? b.lines : []).slice(0, 600)
    .map(l => ({ who: l && l.who === 'ai' ? 'ai' : 'me', text: str(l && l.text, 3000) })).filter(l => l.text);
  if (!lines.length) return null;
  return {
    id, slug, email: EMAIL.test(str(b.email, 120).trim()) ? str(b.email, 120).trim() : '', state: ['done', 'dropped', 'left'].includes(b.state) ? b.state : 'done',
    ai: str(b.ai, 20), brief: str(b.brief, 8000), paste: str(b.paste, 30000), lines,
    files: (Array.isArray(b.files) ? b.files : []).slice(0, 300).map(f => str(f, 80)),
  };
}
function sweep() {   // delete talks older than 30 days
  fs.readdir(TALKS_DIR, (err, names) => {
    if (err) return;
    for (const n of names) {
      const f = path.join(TALKS_DIR, n);
      fs.stat(f, (e, st) => { if (!e && Date.now() - st.mtimeMs > KEEP_MS) fs.unlink(f, () => {}); });
    }
  });
}
sweep();
setInterval(sweep, 6 * 3600 * 1000).unref();
const hits = new Map();   // saves per address in the last 5 minutes
function tooMany(ip) {
  const now = Date.now(), list = (hits.get(ip) || []).filter(t => now - t < 5 * 60 * 1000);
  list.push(now); hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > 1000;   // a whole room can share one address
}
// Every save: only from this site's own pages, not too often, not too big.
function posted(req, res, max, then) {
  const origin = req.headers.origin || '';
  if (origin !== SITE_ORIGIN && origin !== DU_ORIGIN) return text(res, 403, 'Forbidden');
  const ip = str(req.headers['cf-connecting-ip'] || (req.headers['x-forwarded-for'] || '').split(',')[0] || req.socket.remoteAddress, 60);
  if (tooMany(ip)) return text(res, 429, 'Too many');
  const chunks = []; let size = 0, over = false;
  req.on('data', (c) => { size += c.length; if (size > max) over = true; else chunks.push(c); });
  req.on('error', () => {});
  req.on('end', () => {
    if (over) return text(res, 413, 'Too big');
    try { then(JSON.parse(Buffer.concat(chunks).toString('utf8')), size); }
    catch (e) { if (!res.headersSent) text(res, 400, 'Bad request'); }
  });
}
const saved = (res) => send(res, 200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, '{"ok":true}');
// One file per record, named by its id. Saving the same id again updates that file. keep(old) says when the stored copy should stay.
function store(res, dir, rec, most, label, size, keep) {
  const file = path.join(dir, rec.id + '.json');
  fs.readFile(file, 'utf8', (err, old) => {
    let was = {};
    try { was = JSON.parse(old) || {}; } catch (e) {}
    if (keep && keep(was)) return saved(res);
    const write = (names) => {
      if (!was.started && names && names.length >= most) return text(res, 507, 'Full');
      rec.at = new Date().toISOString(); rec.started = was.started || rec.at;
      const tmp = file + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
      fs.writeFile(tmp, JSON.stringify(rec), (e1) => {
        if (e1) return text(res, 503, 'Not saved');
        fs.rename(tmp, file, (e2) => {
          if (e2) return text(res, 503, 'Not saved');
          console.log('saved', label, rec.id.slice(0, 8), rec.state || '', size + 'B');   // ids only, never emails or words
          saved(res);
        });
      });
    };
    if (was.started) write(null); else fs.readdir(dir, (e, names) => (e ? text(res, 503, 'Not saved') : write(names)));
  });
}
function saveTalk(req, res) {
  posted(req, res, MAX_BODY, (body, size) => {
    const talk = cleanTalk(body);
    if (!talk) return text(res, 400, 'Bad request');
    // A late, older copy never replaces a fuller one.
    store(res, TALKS_DIR, talk, MAX_TALKS, 'talk', size, (was) => {
      const had = (was.lines || []).length;
      return had > talk.lines.length || (was.brief && !talk.brief && had >= talk.lines.length);
    });
  });
}
// Per-person survey links: the token names the email and is signed with TALKS_KEY, so nobody can vote as someone else.
const b64u = s => Buffer.from(s, 'utf8').toString('base64url');
const sig = (what) => crypto.createHmac('sha256', TALKS_KEY).update(what).digest('hex');
const cleanName = (v) => str(v, 80).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim();
// With a name the token is email.name.signature, and the signature covers both, so neither can be swapped.
const npsToken = (email, name) => {
  const e = email.toLowerCase();
  return name ? `${b64u(e)}.${b64u(name)}.${sig('nps:' + e + '\n' + name).slice(0, 20)}` : `${b64u(e)}.${sig('nps:' + e).slice(0, 20)}`;
};
// Who a token names: { email, name }, or null when it is not one this server signed. Links sent before names were added have no name.
function tokenWho(t) {
  if (!TALKS_KEY || TALKS_KEY.length < 24 || typeof t !== 'string' || t.length > 400) return null;
  const parts = t.split('.');
  if ((parts.length !== 2 && parts.length !== 3) || parts.some(x => !x)) return null;
  let email = '', name = '';
  try {
    email = Buffer.from(parts[0], 'base64url').toString('utf8').toLowerCase();
    if (parts.length === 3) name = Buffer.from(parts[1], 'base64url').toString('utf8');
  } catch (err) { return null; }
  if (!EMAIL.test(email) || (parts.length === 3 && (!name || cleanName(name) !== name))) return null;
  const want = Buffer.from(sig(name ? 'nps:' + email + '\n' + name : 'nps:' + email).slice(0, 20)), got = Buffer.from(parts[parts.length - 1]);
  return want.length === got.length && crypto.timingSafeEqual(want, got) ? { email, name } : null;
}
// One answer per person: the same email always maps to the same record.
const emailId = (email) => { const h = sig('npsid:' + email); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`; };
function saveNps(req, res, dir) {
  posted(req, res, 8 * 1024, (b, size) => {
    let id = str(b && b.id, 40); const score = b && b.score;
    // The name and email come only from the signed token. Anything the page sends in their place is ignored.
    let email = '', name = '';
    if (b && b.t !== undefined) { const who = tokenWho(b.t); if (!who) return text(res, 400, 'Bad request'); email = who.email; name = who.name; id = emailId(email); }
    if (!ID.test(id) || !Number.isInteger(score) || score < 0 || score > 10) return text(res, 400, 'Bad request');
    const rec = { id, score, why: str(b.why, 1000).trim() };
    if (email) rec.email = email;
    if (name) rec.name = name;
    store(res, dir, rec, MAX_NPS, 'answer', size);
  });
}
const keyOk = (k) => {
  if (!TALKS_KEY || TALKS_KEY.length < 24) return false;
  const a = Buffer.from(String(k)), b = Buffer.from(TALKS_KEY);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
const when = (iso) => { try { return new Date(iso).toLocaleString('en-US', { timeZone: 'America/Denver', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; } };
// The newest records in a folder, and how many there are in all. keepMs leaves out older ones.
function newest(dir, most, keepMs) {
  let names = [];
  try { names = fs.readdirSync(dir); } catch (e) {}
  const found = [];
  for (const n of names) {
    if (!n.endsWith('.json')) continue;
    try { const m = fs.statSync(path.join(dir, n)).mtimeMs; if (!keepMs || Date.now() - m <= keepMs) found.push({ n, m }); } catch (e) {}
  }
  found.sort((a, b) => b.m - a.m);
  const recs = [];
  for (const f of found.slice(0, most)) {
    try { recs.push(JSON.parse(fs.readFileSync(path.join(dir, f.n), 'utf8'))); } catch (e) {}
  }
  recs.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return { recs, total: found.length };
}
const monthDay = (iso) => { try { return new Date(iso).toLocaleDateString('en-US', { timeZone: 'America/Denver', month: 'short', day: 'numeric' }); } catch (e) { return ''; } };
const day = (iso) => { try { return new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Denver' }); } catch (e) { return ''; } };   // 2026-12-15, Mountain Time
// Who talked and on which day, one per line, for sending the survey. A leader's own page has no email, so it shows the leader's name.
function emailsList(res) {
  const seen = new Map();
  for (const t of newest(TALKS_DIR, MAX_TALKS, KEEP_MS).recs.reverse()) {
    if (!t.brief && (t.lines || []).length < 8) continue;   // said hello and left
    const email = str(t.email, 120).toLowerCase();
    if (PEOPLE[t.slug] && PEOPLE[t.slug].site === 'du') continue;   // DU talks never go on the Goodwill survey list
    const who = EMAIL.test(email) ? email : (!email && PEOPLE[t.slug] && !PEOPLE[t.slug].open ? PEOPLE[t.slug].title + ' (own page, no email)' : '');
    if (who) seen.set(who, day(t.started || t.at));
  }
  const lines = [...seen].map(([who, d]) => d + '\t' + who);
  send(res, 200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }, lines.join('\n') + '\n');
}
// The survey: the score, the count, and each answer, newest first.
function surveyHtml() {
  const { recs, total } = newest(NPS_DIR, 1000);
  if (!recs.length) return '';
  const pro = recs.filter(r => r.score >= 9).length, det = recs.filter(r => r.score <= 6).length, pas = recs.length - pro - det;
  const nps = Math.round((pro - det) / recs.length * 100);
  const n = (k, one, many) => k + ' ' + (k === 1 ? one : many);
  const rows = recs.map(r => `<li class="ans"><b class="${r.score >= 9 ? 'pro' : r.score <= 6 ? 'det' : ''}">${r.score}</b><span>${r.why ? esc(r.why) : '<i>No comment</i>'}${r.email ? `<br><i>${r.name ? esc(r.name) + ', ' : ''}${esc(r.email)}</i>` : ''}</span><time>${esc(monthDay(r.at))}</time></li>`).join('\n');
  return `<h1>Survey</h1>
<p class="sub"><b class="nps">NPS ${nps}</b> from ${n(recs.length, 'answer', 'answers')}${total > recs.length ? ' (the newest of ' + total + ')' : ''}. ${n(pro, 'promoter', 'promoters')} (9 or 10), ${n(pas, 'passive', 'passives')} (7 or 8), ${n(det, 'detractor', 'detractors')} (0 to 6). Answers from a personal link show the email here only. The shared page shows the name.</p>
<ul>
${rows}
</ul>
`;
}
function talksPage(res) {
  {
    const { recs: talks, total } = newest(TALKS_DIR, SHOW_TALKS, KEEP_MS);
    const rows = talks.map((t, i) => {
      const who = t.email || (PEOPLE[t.slug] && !PEOPLE[t.slug].open ? PEOPLE[t.slug].title : 'No email');
      const what = ((String(t.brief).match(/^What I['’]m building:\s*(.+)$/mi) || [])[1] || '').split(/\.\s+(?=[A-Z])/)[0].replace(/\.$/, '');
      const state = t.state === 'dropped' ? 'Call dropped' : t.state === 'left' ? 'Not finished' : t.brief ? '' : 'Ended early, no brief';
      let talk = (t.lines || []).map(l => (l.who === 'ai' ? "Andy's AI: " : 'Them: ') + l.text).join('\n\n');
      if (talk.length > 60000) talk = talk.slice(0, 60000) + '\n\n[The rest is not shown here.]';
      const mail = t.email ? `<a class="btn" data-copy="p${i}" href="mailto:${encodeURIComponent(t.email)}?subject=${encodeURIComponent('Your brief from the Goodwill AI workshop')}">Copy and email</a>` : '';
      return `<li>
  <p class="who"><b>${esc(who)}</b> <span>${esc(when(t.at))} MT${t.ai ? ' · ' + esc(t.ai) : ''}${state ? ' · <em>' + state + '</em>' : ''}</span></p>
  <p class="what">${what ? esc(what.charAt(0).toUpperCase() + what.slice(1)) + '.' : esc((t.lines || []).length + ' lines of talk.')}${(t.files || []).length ? ' <span>Showed ' + esc(t.files.join(', ')) + '.</span>' : ''}</p>
  <p class="acts"><button class="btn" type="button" data-copy="p${i}">Copy</button>${mail}</p>
  <details><summary>Read it</summary><pre id="p${i}">${esc(t.paste || t.brief || talk)}</pre><pre>${esc(talk)}</pre></details>
</li>`;
    }).join('\n');
    const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow">
<title>Saved talks · Goodwill Operating System</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Inter, 'Segoe UI', -apple-system, Arial, sans-serif; color: #12284C; background: #fff; line-height: 1.5; font-size: 17px; }
  main { max-width: 760px; margin: 0 auto; padding: 36px 20px 64px; }
  h1 { font-size: 30px; line-height: 1.1; margin: 0 0 6px; }
  .sub { color: #55606F; margin: 0 0 20px; }
  ul { list-style: none; margin: 0; padding: 0; }
  li { border-top: 1px solid #D5DDEA; padding: 16px 0; }
  p { margin: 0; }
  .who span, .what span { color: #55606F; font-size: 15px; }
  .who em { color: #8B1E28; font-style: normal; font-weight: 600; }
  .what { margin-top: 2px; }
  .acts { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 10px; }
  .btn { display: inline-flex; align-items: center; min-height: 44px; padding: 0 16px; border-radius: 10px; border: 2px solid #1A4790; background: #fff; color: #1A4790; font: inherit; font-weight: 700; font-size: 16px; text-decoration: none; cursor: pointer; }
  .btn.ok { background: #1A4790; color: #fff; }
  .btn:focus-visible, summary:focus-visible { outline: 3px solid #C26A00; outline-offset: 2px; }
  summary { cursor: pointer; color: #1A4790; text-decoration: underline; min-height: 44px; display: flex; align-items: center; width: fit-content; }
  pre { margin: 0 0 12px; padding: 14px; background: #F3F6FB; border-radius: 10px; font: inherit; font-size: 15px; white-space: pre-wrap; overflow-wrap: anywhere; }
  ul + h1 { margin-top: 44px; }
  .nps { font-size: 22px; color: #12284C; }
  .ans { display: grid; grid-template-columns: 34px 1fr auto; gap: 4px 12px; align-items: baseline; padding: 12px 0; }
  .ans b { font-size: 20px; font-variant-numeric: tabular-nums; }
  .ans .pro { color: #186A3B; }
  .ans .det { color: #8B1E28; }
  .ans span { overflow-wrap: anywhere; white-space: pre-wrap; }
  .ans i, .ans time { color: #55606F; font-size: 15px; font-style: normal; }
</style></head><body><main>
${surveyHtml()}<h1>Saved talks</h1>
<p class="sub">${total > talks.length ? 'The newest ' + talks.length + ' of ' + total + ' talks' : talks.length + (talks.length === 1 ? ' talk' : ' talks') + ', newest first'}. Copy gets what the person would paste into their AI. Each talk is deleted after 30 days.</p>
<ul>
${rows}
</ul>
</main>
<script>
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-copy]'); if (!b) return;
  const mail = b.tagName === 'A';
  if (mail) e.preventDefault();   // the mail app opens only after the copy worked
  const was = b.textContent;
  try { await navigator.clipboard.writeText(document.getElementById(b.dataset.copy).textContent); }
  catch (err) { b.textContent = 'Copy failed. Try again.'; setTimeout(() => { b.textContent = was; }, 2500); return; }
  b.classList.add('ok'); b.textContent = mail ? 'Copied. Paste it in the email.' : 'Copied';
  setTimeout(() => { b.classList.remove('ok'); b.textContent = was; }, 2500);
  if (mail) location.href = b.href;
});
</script>
</body></html>`;
    send(res, 200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }, html);
  }
}

// Line icons, one style: 24 by 24, 1.8 stroke, round ends, in the color of the text around them.
const ICONS = {
  low: '<circle cx="12" cy="12" r="9"/><path d="M9 9.5v.5M15 9.5v.5M8.5 16c1-1.3 2.2-2 3.5-2s2.5.7 3.5 2"/>',
  mid: '<circle cx="12" cy="12" r="9"/><path d="M9 9.5v.5M15 9.5v.5M8.5 15h7"/>',
  high: '<circle cx="12" cy="12" r="9"/><path d="M9 9.5v.5M15 9.5v.5M8.5 14c1 1.3 2.2 2 3.5 2s2.5-.7 3.5-2"/>',
  people: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c.4-3.4 2.8-5.2 6-5.2s5.6 1.8 6 5.2M15.5 4.9a3.2 3.2 0 0 1 0 6.2M17.5 15.2c2 .7 3.2 2.3 3.5 4.8"/>',
  chat: '<path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-8l-5 4v-4H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/>',
  trend: '<path d="M3 17l5.5-6 4 3.5L20 6M14.5 6H20v5.5"/>',
  bars: '<path d="M5 20v-6M12 20V4M19 20v-10M3 20h18"/>',
  gauge: '<path d="M4 17a8.5 8.5 0 1 1 16 0M12 13l4-5"/><circle cx="12" cy="14" r="1.3"/>',
  pen: '<path d="M4 20l1-4.5L16.5 4a2 2 0 0 1 3 0l.5.5a2 2 0 0 1 0 3L8.5 19z"/><path d="M14.5 6l3.5 3.5"/>',
  person: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c.6-3.6 3.3-5.5 7-5.5s6.4 1.9 7 5.5"/>',
};
const icon = (k, size = 20) => `<svg class="ic" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[k]}</svg>`;
// The shared results page at /nps: the score, the split, and each comment with the name of the person who wrote it. Never an email.
// DU pages reuse the Goodwill survey design in DU crimson and gold.
const DU_COLORS = [[/#1A4790/gi, '#8A1538'], [/#12366F/gi, '#6B0F2B'], [/#12284C/gi, '#2B1A1E'], [/#E89831/gi, '#A89968'], [/#EBF0F9/gi, '#F7EDEF'], [/#DCE3EE/gi, '#E3E1DC']];
const duColors = (h) => DU_COLORS.reduce((t, [a, b]) => t.replace(a, b), h);
function duSurvey(res) {
  fs.readFile(path.join(ROOT, 'nps.html'), 'utf8', (err, h) => {
    if (err) return text(res, 404, 'Not found');
    h = duColors(h).replace('<title>Thriftly AI enablement survey</title>', '<title>Thriftly AI enablement survey · DU Athletics</title>');
    h = h.replace('<main', '<main data-site="du"').replace(/(<main[^>]*>)/, '$1<p class="du-kick" style="font-size:14px;font-weight:700;letter-spacing:.08em;color:#8A1538;margin:0 0 8px">DU ATHLETICS</p>');
    send(res, 200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }, h);
  });
}
function npsDashboard(res, du) {
  const { recs } = newest(du ? NPS_DU_DIR : NPS_DIR, 1000);
  const n = recs.length;
  const counts = Array.from({ length: 11 }, (_, s) => recs.filter(r => r.score === s).length);
  const pro = counts[9] + counts[10], det = counts.slice(0, 7).reduce((a, b) => a + b, 0), pas = n - pro - det;
  const nps = n ? Math.round((pro - det) / n * 100) : null;
  const signed = v => (v > 0 ? '+' + v : String(v));
  const top = Math.max(1, ...counts);
  const cls = s => (s >= 9 ? 'pro' : s >= 7 ? 'pas' : 'det');
  const face = { pro: 'high', pas: 'mid', det: 'low' }, one = { pro: 'Promoter', pas: 'Passive', det: 'Detractor' };
  // Emoji-style faces, colored by score band.
  const EMO = { pro: ['#2FA36B', '<path d="M8 13.5c1 1.8 2.4 2.7 4 2.7s3-.9 4-2.7" fill="none" stroke="#1B3A2A" stroke-width="1.6" stroke-linecap="round"/>'], pas: ['#F2B632', '<path d="M8.5 15h7" stroke="#4A3A10" stroke-width="1.6" stroke-linecap="round"/>'], det: ['#E0533D', '<path d="M8 16.2c1-1.6 2.4-2.4 4-2.4s3 .8 4 2.4" fill="none" stroke="#4A1A12" stroke-width="1.6" stroke-linecap="round"/>'] };
  const emoji = (k, size = 28) => { const [c, m] = EMO[k], e = k === 'pro' ? '#1B3A2A' : k === 'pas' ? '#4A3A10' : '#4A1A12'; return `<svg class="emo" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="${c}"/><circle cx="8.6" cy="9.6" r="1.3" fill="${e}"/><circle cx="15.4" cy="9.6" r="1.3" fill="${e}"/>${m}</svg>`; };
  const bars = counts.map((c, s) => `<div class="col ${cls(s)}"><span class="c">${c || ''}</span><i style="height:${Math.round(c / top * 100)}%"></i><b>${s}</b></div>`).join('');
  const pct = k => (n ? Math.round(k / n * 100) : 0);
  const many = (k, a, more) => `${k} ${k === 1 ? a : more}`;
  const sum = `${many(pro, 'promoter', 'promoters')} (9 or 10), ${many(pas, 'passive', 'passives')} (7 or 8) and ${many(det, 'detractor', 'detractors')} (0 to 6)`;
  // Three parts, each labeled where it sits: no legend to look up.
  const seg = (k, name, range, c) => `<div class="seg ${k}"><p class="who">${emoji(k, 32)}<span><b>${name}</b> <span>${range}</span></span></p><p class="num"><b>${pct(c)}%</b> <span>${many(c, 'response', 'responses')}</span></p><div class="track"><i style="width:${pct(c)}%"></i></div></div>`;
  const split = seg('pro', 'Promoters', '9 or 10', pro) + seg('pas', 'Passives', '7 or 8', pas) + seg('det', 'Detractors', '0 to 6', det);
  // The score after each response, oldest first, as one small line.
  let trend = '';
  if (n >= 3) {
    let p = 0, d = 0;
    const run = recs.slice().reverse().map((r, i) => { if (r.score >= 9) p++; else if (r.score <= 6) d++; return Math.round((p - d) / (i + 1) * 100); });
    const lo = Math.min(...run), hi = Math.max(...run), span = Math.max(1, hi - lo), W = 240, H = 56;
    const pts = run.map((v, i) => [(5 + i / (run.length - 1) * (W - 10)).toFixed(1), (5 + (hi - v) / span * (H - 10)).toFixed(1)]);
    const end = pts[pts.length - 1];
    trend = `<figure class="trend"><figcaption>${icon('trend')}<span>From <b>${signed(run[0])}</b> to <b>${signed(nps)}</b> as responses came in</span></figcaption><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="The score after each response, from ${signed(run[0])} to ${signed(nps)}"><polyline points="${pts.map(q => q.join(',')).join(' ')}" fill="none" stroke="#1A4790" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${end[0]}" cy="${end[1]}" r="4.5" fill="#E89831" stroke="#12284C" stroke-width="1.5"/></svg></figure>`;
  }
  const said = recs.filter(r => r.why);
  const initials = name => name.split(' ').filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase();
  const rows = said.map(r => {
    const k = cls(r.score), name = cleanName(r.name);
    return `<li><span class="badge ${k}" aria-label="Score ${r.score}">${emoji(k, 26)}<span>${r.score}</span></span><div><p class="by"><span class="av">${name ? esc(initials(name)) : icon('person', 18)}</span><b>${name ? esc(name) : 'Unknown'}</b><span class="tag ${k}">${emoji(k, 18)}${one[k]}</span><time>${esc(monthDay(r.at))}</time></p><p class="said">${esc(r.why)}</p></div></li>`;
  }).join('\n');
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Survey results · Goodwill Operating System</title>
<style>
  :root { --ink: #12284C; --soft: #55606F; --brand: #1A4790; --line: #DCE3EE; --tint: #EBF0F9; --orange: #E89831; --pro: #1A4790; --pro-tint: #EBF0F9; --pas: #5F6E87; --pas-tint: #EEF1F5; --det: #B4532A; --det-tint: #FBEFE7; --focus: #C26A00; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Inter, 'Segoe UI', -apple-system, Arial, sans-serif; color: var(--ink); background: #fff; line-height: 1.5; font-size: 17px; -webkit-font-smoothing: antialiased; }
  .ic { flex: none; vertical-align: -4px; }
  .band { height: 8px; background: linear-gradient(to bottom, var(--brand) 0 6px, var(--orange) 6px); }
  main { max-width: 960px; margin: 0 auto; padding: 0 32px 96px; }
  header { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 20px 24px; padding: 56px 0 0; }
  .kick { display: inline-block; margin: 0 0 12px; padding-top: 12px; border-top: 4px solid var(--orange); font-size: 13px; font-weight: 700; letter-spacing: .08em; color: var(--brand); }
  h1 { margin: 0; font-size: clamp(28px, 5vw, 40px); line-height: 1.12; letter-spacing: -.02em; }
  .btn { display: inline-flex; align-items: center; gap: 10px; min-height: 52px; padding: 0 26px; border-radius: 26px; background: var(--brand); color: #fff; font-weight: 700; text-decoration: none; }
  .btn:hover { background: #12366F; }
  .btn:focus-visible { outline: 3px solid var(--focus); outline-offset: 3px; }
  .hero { display: grid; grid-template-columns: auto 1fr; gap: 32px 88px; align-items: end; padding: 72px 0 0; }
  .lab { display: flex; align-items: center; gap: 8px; margin: 0 0 12px; font-weight: 700; color: var(--brand); }
  .big { display: block; font-size: clamp(120px, 30vw, 224px); line-height: .82; font-weight: 800; font-variant-numeric: tabular-nums; letter-spacing: -.05em; margin-left: -.04em; color: var(--ink); }
  .facts { display: flex; flex-wrap: wrap; gap: 20px 48px; align-items: flex-end; padding-bottom: 6px; }
  .fact { margin: 0; color: var(--soft); line-height: 1.2; }
  .fact .ic { display: block; margin-bottom: 10px; color: var(--brand); }
  .fact b { display: block; font-size: 36px; letter-spacing: -.02em; color: var(--ink); font-variant-numeric: tabular-nums; }
  .trend { margin: 0; flex: 1 1 240px; }
  .trend figcaption { display: flex; gap: 8px; align-items: center; margin-bottom: 10px; color: var(--soft); }
  .trend figcaption .ic { color: var(--brand); }
  .trend figcaption b { color: var(--ink); }
  .trend svg { display: block; overflow: visible; max-width: 100%; }
  .split { display: grid; grid-template-columns: repeat(3, 1fr); gap: 40px; margin-top: 72px; }
  .seg { padding-top: 20px; border-top: 4px solid; }
  .seg.pro { border-color: var(--pro); color: var(--pro); } .seg.pas { border-color: var(--pas); color: var(--pas); } .seg.det { border-color: var(--det); color: var(--det); }
  .seg p { margin: 0; }
  .who { display: flex; align-items: center; gap: 10px; line-height: 1.25; }
  .who b { display: block; color: var(--ink); }
  .who span span { font-size: 14px; color: var(--soft); }
  .num { margin-top: 16px !important; color: var(--soft); }
  .num b { font-size: 44px; line-height: 1; letter-spacing: -.03em; color: var(--ink); font-variant-numeric: tabular-nums; margin-right: 6px; }
  .track { height: 8px; margin-top: 16px; border-radius: 4px; background: var(--tint); overflow: hidden; }
  .track i { display: block; height: 100%; border-radius: 4px; background: currentColor; }
  h2 { display: flex; align-items: center; gap: 10px; font-size: 20px; letter-spacing: -.01em; margin: 88px 0 24px; }
  h2 .ic { color: var(--brand); }
  h2 small { font-size: 15px; font-weight: 400; color: var(--soft); }
  .dist { display: grid; grid-template-columns: repeat(11, 1fr); gap: 10px; height: 180px; border-bottom: 1px solid var(--ink); }
  .col { display: flex; flex-direction: column; justify-content: flex-end; align-items: center; position: relative; }
  .col i { display: block; width: 100%; max-width: 52px; min-height: 0; border-radius: 4px 4px 0 0; }
  .col.pro i { background: var(--pro); } .col.pas i { background: var(--pas); } .col.det i { background: var(--det); }
  .col .c { font-size: 15px; font-weight: 700; font-variant-numeric: tabular-nums; margin-bottom: 6px; }
  .col b { position: absolute; bottom: -28px; font-size: 15px; color: var(--soft); font-weight: 600; font-variant-numeric: tabular-nums; }
  .axis { display: flex; justify-content: space-between; margin-top: 40px; font-size: 15px; color: var(--soft); }
  .axis span { display: flex; align-items: center; gap: 6px; }
  .axis span:first-child { color: var(--det); } .axis span:last-child { color: var(--pro); }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 16px; }
  li { display: grid; grid-template-columns: 56px 1fr; gap: 20px; padding: 24px; border: 1px solid var(--line); border-radius: 16px; background: #fff; box-shadow: 0 1px 2px rgba(18, 40, 76, .04); }
  .badge { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; width: 56px; height: 72px; border-radius: 14px; color: #fff; font-size: 22px; font-weight: 800; font-variant-numeric: tabular-nums; }
  .badge.pro { background: var(--pro); } .badge.pas { background: var(--pas); } .badge.det { background: var(--det); }
  .emo { flex: none; vertical-align: -6px; }
  .by { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; margin: 0; }
  .av { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; background: var(--tint); color: var(--brand); font-size: 12px; font-weight: 700; }
  .av .ic { vertical-align: 0; }
  .tag { display: inline-flex; align-items: center; gap: 5px; padding: 3px 10px 3px 6px; border-radius: 14px; font-size: 14px; font-weight: 600; }
  .tag .ic { vertical-align: 0; }
  .tag.pro { background: var(--pro-tint); color: var(--pro); } .tag.pas { background: var(--pas-tint); color: #47546B; } .tag.det { background: var(--det-tint); color: #8F3F1D; }
  .by time { margin-left: auto; color: var(--soft); font-size: 15px; }
  .said { margin: 10px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; max-width: 64ch; font-size: 18px; line-height: 1.5; }
  .empty { margin: 72px 0 0; padding: 64px 24px; border-radius: 20px; background: var(--tint); text-align: center; }
  .empty .ic { color: var(--brand); }
  .empty b { display: block; margin-top: 12px; font-size: 24px; letter-spacing: -.01em; }
  .none { margin: 0; color: var(--soft); }
  .bench { gap: 0; }
  .bench li { display: grid; grid-template-columns: 260px 1fr 56px; gap: 20px; align-items: center; padding: 12px 0; border: 0; border-bottom: 1px solid var(--line); border-radius: 0; box-shadow: none; background: none; }
  .bench .bn { margin: 0; font-size: 15px; color: var(--soft); line-height: 1.3; }
  .bench .bn small { display: block; font-size: 13px; }
  .bench .bt { height: 6px; border-radius: 3px; background: var(--tint); overflow: hidden; }
  .bench .bt i { display: block; height: 100%; border-radius: 3px; background: #B9C3D3; }
  .bench li > b { text-align: right; font-size: 17px; font-variant-numeric: tabular-nums; color: var(--soft); }
  .bench .ours .bn, .bench .ours > b { color: var(--ink); font-weight: 700; } .bench .ours .bn small { font-weight: 400; color: var(--soft); } .bench .ours i { background: var(--pas); }
  .bench .now .bn, .bench .now > b { color: var(--brand); font-weight: 700; } .bench .now i { background: var(--brand); }
  @media (max-width: 720px) { .bench li { grid-template-columns: 1fr 48px; row-gap: 8px; } .bench .bt { grid-column: 1 / -1; grid-row: 2; } }
  .note { margin: 72px 0 0; padding-top: 20px; border-top: 1px solid var(--line); max-width: 64ch; color: var(--soft); font-size: 15px; }
  @media (max-width: 720px) {
    main { padding: 0 20px 64px; }
    header { padding-top: 32px; }
    .btn { width: 100%; justify-content: center; }
    .hero { grid-template-columns: 1fr; padding-top: 48px; gap: 36px; }
    .facts { gap: 24px 40px; }
    .trend { flex-basis: 100%; }
    .split { grid-template-columns: 1fr; gap: 28px; margin-top: 48px; }
    .seg { display: grid; grid-template-columns: 1fr auto; column-gap: 16px; align-items: center; }
    .num { margin-top: 0 !important; text-align: right; }
    .num b { font-size: 32px; display: block; margin: 0 0 2px; }
    .track { grid-column: 1 / -1; }
    h2 { margin: 64px 0 20px; }
    .dist { gap: 4px; height: 140px; }
    li { grid-template-columns: 44px 1fr; gap: 14px; padding: 18px 16px; }
    .badge { width: 44px; height: 60px; border-radius: 12px; font-size: 18px; }
    .said { font-size: 17px; }
    h2 small { display: none; }
    .trend figcaption { font-size: 15px; }
    .by time { order: 2; }
    .tag { order: 3; }
    .by b { max-width: calc(100% - 110px); overflow-wrap: anywhere; }
  }
</style></head><body><div class="band"></div><main>
<header><div><p class="kick">${du ? 'DU ATHLETICS' : 'GOODWILL OPERATING SYSTEM'}</p><h1>How the AI ${du ? 'session' : 'sessions'} landed</h1></div><a class="btn" href="/nps/answer">${icon('pen')}Take the survey</a></header>
${n ? `<section class="hero" aria-label="Net Promoter Score ${signed(nps)} from ${many(n, 'response', 'responses')}: ${sum}."><div><p class="lab">${icon('gauge', 22)}Net Promoter Score</p><span class="big">${signed(nps)}</span></div><div class="facts"><p class="fact">${icon('people', 26)}<b>${n}</b>${n === 1 ? 'response' : 'responses'}</p><p class="fact">${icon('chat', 26)}<b>${said.length}</b>${said.length === 1 ? 'comment' : 'comments'}</p>${trend}</div></section>
<div class="split">${split}</div>
<h2>${icon('bars', 24)}Every response, 0 to 10</h2><div class="dist" role="img" aria-label="Responses by score: ${counts.map((c, s) => `${s} chosen ${c} ${c === 1 ? 'time' : 'times'}`).join(', ')}">${bars}</div><div class="axis"><span>${emoji('det', 20)}Not likely</span><span>Extremely likely${emoji('pro', 20)}</span></div>
<h2>${icon('chat', 24)}Why people chose their number${said.length ? ` <small>${many(said.length, 'comment', 'comments')}</small>` : ''}</h2>${said.length ? `<ul>${rows}</ul>` : '<p class="none">No comments yet.</p>'}`
  : `<p class="empty">${icon('chat', 40)}<b>No responses yet. Be the first.</b></p>`}
${(() => {
  // Benchmarks, quiet, below the comments. Our own reference points first, then public ones.
  const B = [
    ['Happy Returns, lifetime', 92, 'Tens of millions of returns. Andy was its first product hire; UPS bought it for $465M.', 'ours'],
    ...(du ? [] : [['Goodwill donor door, Thriftly', 71, '215 donors, Dec 2024 to Mar 2026', 'ours']]),
    ['Apple', 70, '68 to 72, Ringly 2026', ''],
    ['Costco', 62, 'QuestionPro, Q4 2025', ''],
    ['Retail average', 42, 'CustomerGauge, 2026', ''],
    ['Target', 40, 'About 40, Comparably', ''],
  ];
  if (n) B.push(['This survey', nps, many(n, 'response', 'responses'), 'now']);
  B.sort((a, b) => b[1] - a[1]);
  const x = v => ((v + 100) / 2).toFixed(1);
  return `<h2>${icon('trend', 24)}How it compares</h2><ul class="bench">${B.map(([name, v, src, k]) => `<li class="${k}"><p class="bn">${esc(name)}<small>${esc(src)}</small></p><span class="bt"><i style="width:${Math.max(0, Math.min(100, v))}%"></i></span><b>${signed(v)}</b></li>`).join('')}</ul>`;
})()}
<p class="note">The question: Based on your experience with the Thriftly AI enablement, how likely are you to recommend it to a friend? The score is the share of promoters minus the share of detractors. A comment from a personal link shows the name of the person who wrote it, never an email.</p>
</main></body></html>`;
  send(res, 200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }, du ? duColors(html) : html);
}
// Private: the survey email for one person, with links that carry their signed token.
function npsEmail(res, to, who) {
  const email = String(to || '').trim().toLowerCase();
  if (!EMAIL.test(email)) return text(res, 400, 'Give one address: ?to=name@example.org&name=First%20Last');
  const name = cleanName(who);
  fs.readFile(path.join(ROOT, 'emails/nps-survey.html'), 'utf8', (err, html) => {
    if (err) return text(res, 500, 'Error');
    const tok = npsToken(email, name);
    let out = html.replace(/\/nps\?s=(\d{1,2})/g, (m, s) => `/nps?t=${tok}&amp;s=${s}`).replace(/https:\/\/goodwill\.thriftly\.com\/nps(\/answer)?(?=["<\s])/g, `https://goodwill.thriftly.com/nps?t=${tok}`);
    send(res, 200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }, out);
  });
}

// The interview page, filled in for one person or one DU tool.
function interviewPage(res, slug) {
  const person = PEOPLE[slug];
  if (!person || !person.agent) return send(res, 404, { 'Content-Type': 'text/plain' }, 'Not found');
  fs.readFile(path.join(ROOT, 'first-version.html'), 'utf8', (err, html) => {
    if (err) return send(res, 500, { 'Content-Type': 'text/plain' }, 'Error');
    const du = person.site === 'du';
    const fill = {
      TITLE: esc(person.title),
      KICKER: esc(du ? 'AI ENABLEMENT FOR DU ATHLETICS' : `AI ENABLEMENT FOR ${person.open ? 'GOODWILL' : person.title.toUpperCase()}`),
      OPEN: person.open ? '1' : '',
      PASTE: du ? '1' : '',
      AGENT_ID: esc(person.agent),
      SLUG: esc(slug),
      BRAND: du ? 'DU Athletics' : 'Goodwill Operating System',
      ORG: du ? 'DU Athletics' : 'Goodwill',
      LEDE: esc(person.lede || 'Built to make your work more efficient. About 15 minutes, by voice. Use earbuds.'),
      EMAILWHY: du ? 'So Andy can send your result if you lose it.' : 'So Andy can send your brief if you lose it, and two questions a week later.',
      HEADLINE: person.headline ? esc(person.headline) : 'Plan the first version of your <span class="nb">AI-built</span> solution.',
      COPYSTEP: esc(person.copystep || 'Copy brief'),
      GUIDE: person.guide && ALLOWED.has(person.guide) ? '/' + person.guide : '',
      NEXT: esc(person.next || 'Copied. Paste it into a new chat in your Goodwill work account. Your AI takes it from there, one step at a time.'),
    };
    const out = html.replace(/{{(\w+)}}/g, (m, k) => (k in fill ? fill[k] : m));
    send(res, 200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, out);
  });
}

const server = http.createServer((req, res) => {
  let url;
  try { url = new URL(req.url, 'http://localhost'); } catch (e) { return text(res, 400, 'Bad request'); }
  let p;
  try { p = decodeURIComponent(url.pathname); } catch (e) { return text(res, 400, 'Bad request'); }
  if (req.method === 'POST' && p === '/save') return saveTalk(req, res);
  if (req.method === 'POST' && p === '/nps') return saveNps(req, res, isDu(req) ? NPS_DU_DIR : NPS_DIR);
  if (req.method !== 'GET' && req.method !== 'HEAD') return text(res, 405, 'Method not allowed');
  if (p === '/health') return send(res, 200, { 'Content-Type': 'text/plain' }, 'ok');
  if (p.startsWith('/talks/')) {
    const [key, sub] = p.slice(7).split('/');
    if (!keyOk(key) || (sub !== undefined && sub !== 'emails' && sub !== 'nps-email') || p.slice(7).split('/').length > 2) return text(res, 404, 'Not found');
    return sub === 'emails' ? emailsList(res) : sub === 'nps-email' ? npsEmail(res, url.searchParams.get('to'), url.searchParams.get('name')) : talksPage(res);
  }
  if (!isDu(req) && (p === '/nps' || p === '/nps/')) {
    if (!url.searchParams.has('s') && !url.searchParams.has('t')) return npsDashboard(res);
  }
  if (!isDu(req) && (p === '/nps/answer' || p === '/nps/answer/')) p = '/nps';
  if (isDu(req) && (p === '/nps' || p === '/nps/') && !url.searchParams.has('s') && !url.searchParams.has('t')) return npsDashboard(res, true);
  if (isDu(req) && (p === '/nps' || p === '/nps/' || p === '/nps/answer' || p === '/nps/answer/')) return duSurvey(res);
  // The DU site answers only on du.thriftly.com, never on the Goodwill host.
  if (isDu(req)) {
    if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
    if (DU_PAGES[p]) return interviewPage(res, DU_PAGES[p]);
    const rel = DU_ROUTES[p] || (p.startsWith('/img/') ? 'du' + p : p.replace(/^\/+/, ''));
    if (!(DU_ROUTES[p] || /^du\/img\/[a-z0-9-]+\.png$/.test(rel) || ['andy.jpg', 'vendor/elevenlabs-client.js', 'vendor/xlsx.full.min.js'].includes(rel))) return send(res, 404, { 'Content-Type': 'text/plain' }, 'Not found');
    return fs.readFile(path.join(ROOT, rel), (err, data) => {
      if (err) return send(res, 404, { 'Content-Type': 'text/plain' }, 'Not found');
      send(res, 200, { 'Content-Type': TYPES[path.extname(rel)] || 'application/octet-stream', 'Cache-Control': 'public, max-age=300' }, data);
    });
  }
  if (REDIRECTS[p]) return send(res, 302, { Location: REDIRECTS[p] }, '');
  const slug = p.replace(/^\/+|\/+$/g, '').toLowerCase();
  if (Object.prototype.hasOwnProperty.call(PEOPLE, slug) && PEOPLE[slug].agent && PEOPLE[slug].site !== 'du') return interviewPage(res, slug);
  const rel = ROUTES[p] || p.replace(/^\/+/, '');
  if (!ALLOWED.has(rel)) {
    // A last name with no page of its own goes to the page anyone can use.
    if (/^[a-z][a-z'-]{1,39}$/.test(slug)) return send(res, 302, { Location: '/new' }, '');
    return send(res, 404, { 'Content-Type': 'text/plain' }, 'Not found');
  }
  const file = path.join(ROOT, rel);
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, { 'Content-Type': 'text/plain' }, 'Not found');
    if (rel === 'skill.html') {
      // Put the skill text in the page itself, so AI tools that read the page see it.
      const md = fs.readFileSync(path.join(ROOT, 'skills/interview-me.md'), 'utf8');
      const esc = md.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      data = Buffer.from(data.toString('utf8').replace('{{SKILL}}', () => esc));
    }
    const type = TYPES[path.extname(file)] || 'application/octet-stream';
    const how = url.searchParams.get('download') === '1' ? 'attachment' : 'inline';
    const extra = rel.endsWith('.md') ? { 'Content-Disposition': `${how}; filename="${path.basename(rel)}"` } : {};
    send(res, 200, { 'Content-Type': type, 'Cache-Control': 'public, max-age=300', ...extra }, data);
  });
}).listen(PORT, () => console.log(`goodwill site on ${PORT}`));
// One bad request must never take the site down for a whole room.
process.on('uncaughtException', (e) => console.error('uncaught:', e && e.message));
// Railway stops the old copy with SIGTERM on every deploy. Finish the requests in flight and exit 0.
// Any other exit counts as a crash, and Railway emails "Deploy crashed" while the site is up.
// The signal reaches this process only when it is the one npm started: see "start" in package.json.
process.on('SIGTERM', () => {
  setTimeout(() => process.exit(0), 250);   // the cap: one slow request must not hold up a deploy
  server.close(() => process.exit(0));      // take no new requests, and exit when those in flight are done
  server.closeIdleConnections();            // Node 18 keeps idle browser connections open: drop them
});
