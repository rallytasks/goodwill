"""Drive the real interview page from a local copy, on the real origin, with a fake microphone."""
import json, os, subprocess, tempfile, time, urllib.request
from playwright.sync_api import sync_playwright
SITE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))   # the repo root
ORIGIN = 'https://goodwill.thriftly.com'
TALKS_KEY = 'test-key-0123456789abcdef0123456789'
WRAP = """import * as real from '/vendor/elevenlabs-client.real.js';
// Test wrapper. Records what the page sends. With window.__fake it stands in for the call, so page states can be tested without one.
export const Conversation = { startSession: async (o) => {
  if (window.__failWith) { const e = new Error(window.__failWith); const code = window.__failCode === undefined ? 4300 : window.__failCode; if (code) { e.closeCode = code; e.closeReason = window.__failWith; } e.name = 'SessionConnectionError'; throw e; }
  window.__o = o; window.__sent = [];
  window.__opts = { userId: o.userId, first: o.overrides && o.overrides.agent && o.overrides.agent.firstMessage, overrides: !!o.overrides };
  let c;
  if (window.__fake) {
    c = { sendUserMessage() {}, sendContextualUpdate() {},
      // window.__refuse stands in for the service turning a message down, the way it does for more than 5 files
      sendMultimodalMessage() { if (window.__refuse) setTimeout(() => o.onDebug && o.onDebug({ type: 'client_error', error_event: { code: 400, error_name: window.__refuse, message: 'refused' } }), 60); },
      uploadFile: async (f) => ({ fileId: 'file_' + f.name }),
      setVolume: (v) => { (window.__vol = window.__vol || []).push(v.volume); }, setMicMuted: (m) => { window.__muted = m; },
      endSession: async () => { setTimeout(() => o.onDisconnect && o.onDisconnect({ reason: 'user' }), 0); } };
    o.onConnect && o.onConnect({ conversationId: 'fake' });
    setTimeout(() => o.onModeChange && o.onModeChange({ mode: 'listening' }), 0);
  } else c = await real.Conversation.startSession(o);
  for (const k of ['sendUserMessage', 'sendMultimodalMessage', 'sendContextualUpdate']) {
    const f = c[k].bind(c);
    c[k] = (...a) => { window.__sent.push([k, ...a]); return f(...a); };
  }
  window.__convo = c;
  return c;
} };"""

class Page:
    def __init__(self, path, wrap=True, viewport=None, talk=True, mobile=False, fake=False, mic=None, live=False, engine='chromium'):
        self.path, self.wrap, self.talk, self.mobile, self.fake, self.mic = path, wrap, talk, mobile, fake, mic
        self.live, self.engine = live, engine   # live: the real site and server. Only the call library is wrapped, so typed words can be sent.
        self.viewport = viewport or ({'width': 390, 'height': 844} if mobile else {'width': 1100, 'height': 900})
    def __enter__(self):
        self.data = tempfile.mkdtemp(prefix='gw-data-')
        env = dict(os.environ, PORT='3987', DATA_DIR=self.data, TALKS_KEY=TALKS_KEY)
        self.srv = None if self.live else subprocess.Popen(['node', 'server.js'], cwd=SITE, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        time.sleep(0.6)
        self.pw = sync_playwright().start()
        args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required']
        if self.mic: args.append('--use-file-for-fake-audio-capture=' + self.mic)   # a WAV file played as the microphone
        proxy = {'server': os.environ['HTTPS_PROXY']} if os.environ.get('HTTPS_PROXY') else None
        self.b = self.pw.chromium.launch(args=args, proxy=proxy) if self.engine == 'chromium' else getattr(self.pw, self.engine).launch(proxy=proxy)
        self.ctx = self.b.new_context(permissions=['microphone', 'clipboard-read', 'clipboard-write'] if self.engine == 'chromium' else [], viewport=self.viewport, ignore_https_errors=False,
                                      **({'has_touch': True, 'is_mobile': True} if self.mobile else {}))
        if self.fake: self.ctx.add_init_script('window.__fake = true;')
        if self.mobile: self.ctx.add_init_script('navigator.share = async (d) => { window.__shared = d; };')
        self.p = self.ctx.new_page()
        self.console = []; self.save_log = []; self.save_fail = 0
        self.p.on('console', lambda m: self.console.append(m.type + ': ' + m.text[:400]))
        self.p.on('pageerror', lambda e: self.console.append('PAGEERROR: ' + str(e)[:400]))
        def local(route):
            u = route.request.url.replace(ORIGIN, '')
            if self.wrap and u == '/vendor/elevenlabs-client.js':
                return route.fulfill(status=200, content_type='text/javascript', body=WRAP)
            if self.live:   # everything else is the real site
                if u == '/vendor/elevenlabs-client.real.js':
                    r = self.ctx.request.get(ORIGIN + '/vendor/elevenlabs-client.js')
                    return route.fulfill(status=r.status, content_type='text/javascript', body=r.body())
                return route.continue_()
            if u == '/vendor/elevenlabs-client.real.js': u = '/vendor/elevenlabs-client.js'
            try:
                rq = route.request
                heads = {k: v for k, v in rq.headers.items() if k.lower() in ('origin', 'content-type')}
                body = rq.post_data_buffer if rq.method == 'POST' else None
                saving = rq.method == 'POST' and u in ('/save', '/nps')
                if saving: self.save_log.append([rq.resource_type, None if body is None else len(body)])
                if saving and self.save_fail > 0:   # stand in for a server or Wi-Fi problem
                    self.save_fail -= 1; self.save_log[-1].append(503)
                    return route.fulfill(status=503, headers={'content-type': 'text/plain'}, body='Not saved')
                r = urllib.request.urlopen(urllib.request.Request('http://127.0.0.1:3987' + u, data=body, headers=heads, method=rq.method), timeout=10)
                route.fulfill(status=r.status, headers={'content-type': r.headers.get('content-type', 'text/plain')}, body=r.read())
            except urllib.error.HTTPError as e:
                if rq.method == 'POST' and u in ('/save', '/nps') and self.save_log: self.save_log[-1].append(e.code)
                route.fulfill(status=e.code, headers={k: v for k, v in e.headers.items() if k.lower() in ('location', 'content-type')}, body=e.read())
        self.p.route(ORIGIN + '/**', local)
        self.p.goto(ORIGIN + self.path)
        return self
    def __exit__(self, *a):
        try: self.p.evaluate('window.__convo && window.__convo.endSession()')
        except Exception: pass
        time.sleep(1)
        self.b.close(); self.pw.stop()
        if self.srv: self.srv.terminate()
    def js(self, s, *a): return self.p.evaluate(s, *a) if a else self.p.evaluate(s)
    def msgs(self): return self.js("[...document.querySelectorAll('#log .msg')].map(m => ({who: m.classList.contains('ai') ? 'ai' : 'me', text: m.childNodes[1].textContent}))")
    def status(self): return self.js("document.getElementById('status-text').textContent")
    def wait(self, fn, timeout=45, poll=0.25):
        t = time.time()
        while time.time() - t < timeout:
            r = fn()
            if r: return r
            try: self.p.wait_for_timeout(int(poll * 1000))   # not time.sleep: the page's requests are passed along only while Playwright runs
            except Exception: time.sleep(poll)
        return None
    def wait_ai(self, n_before, timeout=45):
        """Wait for a new AI line after n_before lines, then for Andy's AI to stop talking."""
        r = self.wait(lambda: (lambda m: m[-1] if len([x for x in m if x['who'] == 'ai']) > n_before else None)(self.msgs()), timeout)
        self.wait(lambda: self.status() == 'Your turn', 40)
        return r
    def n_ai(self): return len([x for x in self.msgs() if x['who'] == 'ai'])
    def say(self, text, timeout=45):
        n = self.n_ai()
        # Typed test words are not echoed back the way spoken words are, so show them on the page the way the SDK reports speech.
        self.js("t => { window.__o.onMessage({ message: t, source: 'user' }); window.__convo.sendUserMessage(t); }", text)
        r = self.wait_ai(n, timeout)
        print('  ME:', text); print('  AI:', r['text'] if r else None)
        return r

    # ---- helpers for the stand-in call (fake=True) ----
    def ai(self, text): self.js("t => window.__o.onMessage({ message: t, source: 'ai' })", text)
    def me(self, text): self.js("t => window.__o.onMessage({ message: t, source: 'user' })", text)
    def drop(self): self.js("window.__o.onDisconnect({ reason: 'error' })")
    def sent(self): return self.js('window.__sent')
    def vis(self, sel): return self.p.is_visible(sel)
    def answers(self): return self.talks('nps')
    def talks(self, kind='talks'):
        """What the server saved, newest first."""
        d = os.path.join(self.data, kind)
        out = [json.load(open(os.path.join(d, n))) for n in os.listdir(d) if n.endswith('.json')] if os.path.isdir(d) else []
        return sorted(out, key=lambda t: t['at'], reverse=True)
