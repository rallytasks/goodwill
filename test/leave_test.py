"""Safari-like browser, with nothing between the page and the server except the stand-in call: does a closing tab really save the talk?"""
import json, os, subprocess, sys, tempfile, time
from playwright.sync_api import sync_playwright
from harness import WRAP, SITE
PORT = 3992; BASE = f'http://127.0.0.1:{PORT}'
data = tempfile.mkdtemp(prefix='gw-wk-')
srv = subprocess.Popen(['node', 'server.js'], cwd=SITE, env=dict(os.environ, PORT=str(PORT), DATA_DIR=data, SITE_ORIGIN=BASE, TALKS_KEY='k' * 30), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.7)
def talks():
    d = os.path.join(data, 'talks')
    return sorted([json.load(open(os.path.join(d, n))) for n in os.listdir(d) if n.endswith('.json')], key=lambda t: t['at'])
ok_all = True
try:
    with sync_playwright() as pw:
        for engine in sys.argv[1:] or ['webkit', 'chromium']:
            b = getattr(pw, engine).launch()
            ctx = b.new_context(); ctx.add_init_script("window.__fake = true; if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => ({ getTracks: () => [] });")
            p = ctx.new_page(); errs = []
            p.on('pageerror', lambda e: errs.append(str(e)[:200]))
            p.route('**/vendor/elevenlabs-client.js', lambda r: r.fulfill(status=200, content_type='text/javascript', body=WRAP.replace("import * as real from '/vendor/elevenlabs-client.real.js';", 'const real = {};')))
            p.goto(BASE + '/new'); n0 = len(talks())
            p.fill('#email', engine + '@example.org'); p.click('#start'); p.wait_for_function('!!window.__convo', timeout=10000)
            p.evaluate("window.__o.onMessage({ message: 'Hi. Ready?', source: 'ai' }); window.__o.onMessage({ message: 'Yes.', source: 'user' })"); p.wait_for_timeout(300)
            p.goto('about:blank'); time.sleep(1.5)   # a real leave, like closing the tab
            t = [x for x in talks() if x['email'].startswith(engine)]
            good = len(t) == 1 and t[0]['state'] == 'left' and len(t[0]['lines']) == 2
            ok_all = ok_all and good
            print(f'{engine}: leaving the page in a call saved the talk:', good, [(x['state'], len(x['lines'])) for x in t], '| page errors:', errs[:2])
            b.close()
finally:
    srv.terminate()
sys.exit(0 if ok_all else 1)
