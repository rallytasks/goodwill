# Google Analytics is on the public pages and never on a page that holds private data or whose address names a person.
import os, subprocess, tempfile, time, urllib.error, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KEY = 'test-key-' + 'x' * 24
BASE = 'http://localhost:3991'
TAG = "gtag('config', 'G-6K07VB2J9G')"
PUBLIC = [('goodwill', p) for p in ('/', '/deck', '/resources', '/skill', '/one-pager')] + [('du', p) for p in ('/', '/walkthrough')]
PRIVATE = ([('goodwill', p) for p in ('/talks/' + KEY, '/talks/' + KEY + '/emails', '/nps', '/nps/answer', '/nps?t=x.y&s=9', '/new', '/whitaker')]
           + [('du', p) for p in ('/nps', '/nps/answer', '/billy')])
failed = 0


def get(site, path):
    r = urllib.request.Request(BASE + path, headers={'Host': site + '.thriftly.com'})
    with urllib.request.urlopen(r, timeout=5) as res:
        return res.status, res.read().decode('utf8')


def check(ok, what):
    global failed
    print('  ok  ' if ok else '  FAIL', what)
    failed += not ok


env = dict(os.environ, PORT='3991', DATA_DIR=tempfile.mkdtemp(), TALKS_KEY=KEY)
server = subprocess.Popen(['node', 'server.js'], cwd=ROOT, env=env, stdout=subprocess.DEVNULL)
try:
    for _ in range(50):
        try:
            urllib.request.urlopen(BASE + '/health', timeout=1)
            break
        except (urllib.error.URLError, OSError):
            time.sleep(0.1)
    for site, path in PUBLIC:
        status, body = get(site, path)
        check(status == 200 and body.split('</head>')[0].count(TAG) == 1, f'{site} {path} has the tag once')
    for site, path in PRIVATE:
        status, body = get(site, path)
        check(status == 200 and 'googletagmanager' not in body, f'{site} {path.replace(KEY, "KEY")} sends nothing to Google')
finally:
    server.terminate()
    server.wait()
print('\nALL PASSED' if not failed else f'\n{failed} FAILED')
raise SystemExit(1 if failed else 0)
