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
  '/': 'index.html',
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
  '/deck': 'https://wireframes.thriftly.com/deck/',
  '/deck/': 'https://wireframes.thriftly.com/deck/',
  '/interview': '/new',
  '/interview/': '/new',
};
const ALLOWED = new Set(['index.html', 'skill.html', 'one-pager.html', 'nps.html', 'Goodwill-Operating-System-one-pager.pdf',
  'skills/interview-me.md', 'skills/starter-instructions.md', 'skills/red-team.md',
  'claude-instructions.txt', 'vendor/elevenlabs-client.js', 'vendor/xlsx.full.min.js', 'andy.jpg',
  'emails/nps-survey.html', 'emails/nps-survey.txt']);   // the survey email, so the session that drafts it reads the exact text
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
for (const d of [TALKS_DIR, NPS_DIR]) { try { fs.mkdirSync(d, { recursive: true }); } catch (e) { console.error('nothing can be saved here:', e.code); } }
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
const npsToken = (email) => b64u(email.toLowerCase()) + '.' + sig('nps:' + email.toLowerCase()).slice(0, 20);
function tokenEmail(t) {
  if (!TALKS_KEY || TALKS_KEY.length < 24 || typeof t !== 'string' || t.length > 400) return '';
  const [e, s] = t.split('.');
  if (!e || !s) return '';
  let email = '';
  try { email = Buffer.from(e, 'base64url').toString('utf8').toLowerCase(); } catch (err) { return ''; }
  if (!EMAIL.test(email)) return '';
  const want = Buffer.from(sig('nps:' + email).slice(0, 20)), got = Buffer.from(s);
  return want.length === got.length && crypto.timingSafeEqual(want, got) ? email : '';
}
// One answer per person: the same email always maps to the same record.
const emailId = (email) => { const h = sig('npsid:' + email); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`; };
function saveNps(req, res) {
  posted(req, res, 8 * 1024, (b, size) => {
    let id = str(b && b.id, 40); const score = b && b.score;
    let email = '';
    if (b && b.t !== undefined) { email = tokenEmail(b.t); if (!email) return text(res, 400, 'Bad request'); id = emailId(email); }
    if (!ID.test(id) || !Number.isInteger(score) || score < 0 || score > 10) return text(res, 400, 'Bad request');
    const rec = { id, score, why: str(b.why, 1000).trim() };
    if (email) rec.email = email;
    store(res, NPS_DIR, rec, MAX_NPS, 'answer', size);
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
  const rows = recs.map(r => `<li class="ans"><b class="${r.score >= 9 ? 'pro' : r.score <= 6 ? 'det' : ''}">${r.score}</b><span>${r.why ? esc(r.why) : '<i>No comment</i>'}${r.email ? `<br><i>${esc(r.email)}</i>` : ''}</span><time>${esc(monthDay(r.at))}</time></li>`).join('\n');
  return `<h1>Survey</h1>
<p class="sub"><b class="nps">NPS ${nps}</b> from ${n(recs.length, 'answer', 'answers')}${total > recs.length ? ' (the newest of ' + total + ')' : ''}. ${n(pro, 'promoter', 'promoters')} (9 or 10), ${n(pas, 'passive', 'passives')} (7 or 8), ${n(det, 'detractor', 'detractors')} (0 to 6). Answers from a personal link show the email here only.</p>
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

// The shared results page at /nps: everyone can see the score and the comments, never a name or email.
function npsDashboard(res) {
  const { recs } = newest(NPS_DIR, 1000);
  const n = recs.length;
  const counts = Array.from({ length: 11 }, (_, s) => recs.filter(r => r.score === s).length);
  const pro = counts[9] + counts[10], det = counts.slice(0, 7).reduce((a, b) => a + b, 0), pas = n - pro - det;
  const nps = n ? Math.round((pro - det) / n * 100) : null;
  const top = Math.max(1, ...counts);
  const cls = s => (s >= 9 ? 'pro' : s >= 7 ? 'pas' : 'det');
  const bars = counts.map((c, s) => `<div class="col ${cls(s)}"><span class="c">${c || ''}</span><i style="height:${Math.round(c / top * 100)}%"></i><b>${s}</b></div>`).join('');
  const pct = k => (n ? Math.round(k / n * 100) : 0);
  const share = n ? `<div class="share" role="img" aria-label="${pct(pro)}% promoters, ${pct(pas)}% passives, ${pct(det)}% detractors">
    ${pro ? `<span class="pro" style="flex:${pro}">Promoters ${pct(pro)}%</span>` : ''}${pas ? `<span class="pas" style="flex:${pas}">Passives ${pct(pas)}%</span>` : ''}${det ? `<span class="det" style="flex:${det}">Detractors ${pct(det)}%</span>` : ''}</div>` : '';
  const said = recs.filter(r => r.why);
  const rows = said.map(r => `<li><b class="${cls(r.score)}">${r.score}</b><p>${esc(r.why)}</p><time>${esc(monthDay(r.at))}</time></li>`).join('\n');
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Survey results · Goodwill Operating System</title>
<style>
  :root { --ink: #12284C; --soft: #55606F; --brand: #1A4790; --line: #D5DDEA; --pro: #1A4790; --pas: #8A96A8; --det: #B4532A; --focus: #C26A00; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Inter, 'Segoe UI', -apple-system, Arial, sans-serif; color: var(--ink); background: #fff; line-height: 1.5; font-size: 17px; }
  main { max-width: 820px; margin: 0 auto; padding: 0 20px 64px; }
  .band { height: 6px; background: linear-gradient(90deg, #1A4790 0 70%, #E07B00 70%); }
  header { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 16px; padding: 32px 0 24px; border-bottom: 1px solid var(--line); }
  .kick { margin: 0 0 6px; font-size: 14px; font-weight: 700; color: var(--soft); }
  h1 { margin: 0; font-size: clamp(26px, 5vw, 34px); line-height: 1.15; letter-spacing: -.01em; }
  .btn { display: inline-flex; align-items: center; min-height: 48px; padding: 0 22px; border-radius: 10px; background: var(--brand); color: #fff; font-weight: 700; text-decoration: none; }
  .btn:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
  .hero { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px 24px; padding: 28px 0 8px; }
  .big { font-size: 96px; line-height: 1; font-weight: 800; font-variant-numeric: tabular-nums; letter-spacing: -.03em; }
  .hero p { margin: 0; color: var(--soft); max-width: 420px; }
  .hero p b { color: var(--ink); }
  h2 { font-size: 15px; font-weight: 700; color: var(--soft); margin: 36px 0 12px; }
  .share { display: flex; height: 40px; gap: 2px; }
  .share span { display: flex; align-items: center; padding: 0 10px; min-width: 0; overflow: hidden; white-space: nowrap; color: #fff; font-size: 14px; font-weight: 700; }
  .share .pro { background: var(--pro); } .share .pas { background: var(--pas); } .share .det { background: var(--det); }
  .dist { display: grid; grid-template-columns: repeat(11, 1fr); gap: 6px; height: 180px; border-bottom: 1px solid var(--ink); }
  .col { display: flex; flex-direction: column; justify-content: flex-end; align-items: center; position: relative; }
  .col i { display: block; width: 100%; min-height: 0; }
  .col.pro i { background: var(--pro); } .col.pas i { background: var(--pas); } .col.det i { background: var(--det); }
  .col .c { font-size: 14px; font-weight: 700; font-variant-numeric: tabular-nums; margin-bottom: 4px; }
  .col b { position: absolute; bottom: -26px; font-size: 14px; color: var(--soft); font-weight: 600; }
  .axis { display: flex; justify-content: space-between; margin-top: 30px; font-size: 14px; color: var(--soft); }
  ul { list-style: none; margin: 0; padding: 0; }
  li { display: grid; grid-template-columns: 40px 1fr auto; gap: 12px; padding: 14px 0; border-top: 1px solid var(--line); align-items: baseline; }
  li b { font-size: 20px; font-variant-numeric: tabular-nums; }
  li b.pro { color: var(--pro); } li b.pas { color: var(--soft); } li b.det { color: var(--det); }
  li p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
  li time, .empty, .note { color: var(--soft); font-size: 15px; }
  .note { margin-top: 28px; }
  @media (max-width: 560px) { .big { font-size: 72px; } .dist { gap: 3px; height: 140px; } }
</style></head><body><div class="band"></div><main>
<header><div><p class="kick">GOODWILL OPERATING SYSTEM</p><h1>How the AI sessions landed</h1></div><a class="btn" href="/nps/answer">Answer the survey</a></header>
${n ? `<section class="hero" aria-label="Net Promoter Score"><span class="big">${nps > 0 ? '+' + nps : nps}</span><p><b>Net Promoter Score</b> from ${n} ${n === 1 ? 'answer' : 'answers'}: ${pro} ${pro === 1 ? 'promoter' : 'promoters'} (9 or 10), ${pas} ${pas === 1 ? 'passive' : 'passives'} (7 or 8) and ${det} ${det === 1 ? 'detractor' : 'detractors'} (0 to 6).</p></section>
<h2>Share of answers</h2>${share}
<h2>Every score, 0 to 10</h2><div class="dist" role="img" aria-label="Answers by score">${bars}</div><div class="axis"><span>Not likely</span><span>Extremely likely</span></div>
<h2>Why people chose their number${said.length ? ` (${said.length})` : ''}</h2>${said.length ? `<ul>${rows}</ul>` : '<p class="empty">No comments yet.</p>'}`
  : '<p class="empty" style="padding-top:28px">No answers yet. Be the first.</p>'}
<p class="note">The question: Based on your experience with AI enablement, how likely are you to recommend it to a friend? Comments show here without names.</p>
</main></body></html>`;
  send(res, 200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }, html);
}
// Private: the survey email for one person, with links that carry their signed token.
function npsEmail(res, to) {
  const email = String(to || '').trim().toLowerCase();
  if (!EMAIL.test(email)) return text(res, 400, 'Give one address: ?to=name@example.org');
  fs.readFile(path.join(ROOT, 'emails/nps-survey.html'), 'utf8', (err, html) => {
    if (err) return text(res, 500, 'Error');
    const tok = npsToken(email);
    const out = html.replace(/\/nps\?s=(\d{1,2})/g, (m, s) => `/nps?t=${tok}&amp;s=${s}`).replace(/https:\/\/goodwill\.thriftly\.com\/nps(?=["<\s])/g, `https://goodwill.thriftly.com/nps?t=${tok}`);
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
      NEXT: esc(person.next || 'Copied. Paste it into a new chat in your Goodwill work account. Your AI takes it from there, one step at a time.'),
    };
    const out = html.replace(/{{(\w+)}}/g, (m, k) => (k in fill ? fill[k] : m));
    send(res, 200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, out);
  });
}

http.createServer((req, res) => {
  let url;
  try { url = new URL(req.url, 'http://localhost'); } catch (e) { return text(res, 400, 'Bad request'); }
  let p;
  try { p = decodeURIComponent(url.pathname); } catch (e) { return text(res, 400, 'Bad request'); }
  if (req.method === 'POST' && p === '/save') return saveTalk(req, res);
  if (req.method === 'POST' && p === '/nps') return saveNps(req, res);
  if (req.method !== 'GET' && req.method !== 'HEAD') return text(res, 405, 'Method not allowed');
  if (p === '/health') return send(res, 200, { 'Content-Type': 'text/plain' }, 'ok');
  if (p.startsWith('/talks/')) {
    const [key, sub] = p.slice(7).split('/');
    if (!keyOk(key) || (sub !== undefined && sub !== 'emails' && sub !== 'nps-email') || p.slice(7).split('/').length > 2) return text(res, 404, 'Not found');
    return sub === 'emails' ? emailsList(res) : sub === 'nps-email' ? npsEmail(res, url.searchParams.get('to')) : talksPage(res);
  }
  if (!isDu(req) && (p === '/nps' || p === '/nps/')) {
    if (!url.searchParams.has('s') && !url.searchParams.has('t')) return npsDashboard(res);
  }
  if (!isDu(req) && (p === '/nps/answer' || p === '/nps/answer/')) p = '/nps';
  // Until du.thriftly.com's DNS is live, the same DU site also answers under /du on this host.
  let du = isDu(req), duBase = '';
  if (!du && (p === '/du' || p.startsWith('/du/'))) { du = true; duBase = '/du'; p = p.slice(3) || '/'; }
  if (du) {
    if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
    if (DU_PAGES[p]) return interviewPage(res, DU_PAGES[p]);
    const rel = DU_ROUTES[p] || (p.startsWith('/img/') ? 'du' + p : p.replace(/^\/+/, ''));
    if (!(DU_ROUTES[p] || /^du\/img\/[a-z0-9-]+\.png$/.test(rel) || ['andy.jpg', 'vendor/elevenlabs-client.js', 'vendor/xlsx.full.min.js'].includes(rel))) return send(res, 404, { 'Content-Type': 'text/plain' }, 'Not found');
    return fs.readFile(path.join(ROOT, rel), (err, data) => {
      if (err) return send(res, 404, { 'Content-Type': 'text/plain' }, 'Not found');
      if (duBase && DU_ROUTES[p]) data = Buffer.from(String(data).replace(/href="\/(?!\/)/g, `href="${duBase}/`));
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
    const extra = rel.endsWith('.md') ? { 'Content-Disposition': `inline; filename="${path.basename(rel)}"` } : {};
    send(res, 200, { 'Content-Type': type, 'Cache-Control': 'public, max-age=300', ...extra }, data);
  });
}).listen(PORT, () => console.log(`goodwill site on ${PORT}`));
// One bad request must never take the site down for a whole room.
process.on('uncaughtException', (e) => console.error('uncaught:', e && e.message));
