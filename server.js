// Tiny static server for goodwill.thriftly.com. No dependencies.
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = process.env.PORT || 3000;
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};
const ROUTES = {
  '/': 'index.html',
  '/one-pager': 'one-pager.html',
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
};
const ALLOWED = new Set(['index.html', 'skill.html', 'one-pager.html', 'Goodwill-Operating-System-one-pager.pdf',
  'skills/interview-me.md', 'skills/starter-instructions.md', 'skills/red-team.md',
  'claude-instructions.txt', 'vendor/elevenlabs-client.js']);
// One interview page per person: goodwill.thriftly.com/<slug>. Agent IDs live in people.json.
const PEOPLE = JSON.parse(fs.readFileSync(path.join(ROOT, 'people.json'), 'utf8'));
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, '&#39;').replace(/"/g, '&quot;');

function send(res, status, headers, body) {
  res.writeHead(status, {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Strict-Transport-Security': 'max-age=31536000',
    ...headers,
  });
  res.end(body);
}

http.createServer((req, res) => {
  let url;
  try { url = new URL(req.url, 'http://localhost'); } catch (e) { return send(res, 400, {}, 'Bad request'); }
  const p = decodeURIComponent(url.pathname);
  if (p === '/health') return send(res, 200, { 'Content-Type': 'text/plain' }, 'ok');
  if (REDIRECTS[p]) return send(res, 302, { Location: REDIRECTS[p] }, '');
  const slug = p.replace(/^\/+|\/+$/g, '').toLowerCase();
  if (Object.prototype.hasOwnProperty.call(PEOPLE, slug) && PEOPLE[slug].agent) {
    const person = PEOPLE[slug];
    return fs.readFile(path.join(ROOT, 'first-version.html'), 'utf8', (err, html) => {
      if (err) return send(res, 500, { 'Content-Type': 'text/plain' }, 'Error');
      const fill = { TITLE: esc(person.title), HEADLINE: esc(person.first ? `${person.first}, let's shape your first version.` : "Let's shape your first version."), AGENT_ID: esc(person.agent), SLUG: esc(slug) };
      const out = html.replace(/{{(\w+)}}/g, (m, k) => (k in fill ? fill[k] : m));
      send(res, 200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, out);
    });
  }
  const rel = ROUTES[p] || p.replace(/^\/+/, '');
  if (!ALLOWED.has(rel)) return send(res, 404, { 'Content-Type': 'text/plain' }, 'Not found');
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
