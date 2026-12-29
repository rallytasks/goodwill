"""Stopping the site the way Railway stops it on every deploy (no browser).

Railway starts the site with `npm run start`. When a new deploy takes over, Railway sends SIGTERM to
the old copy. That stop must end with exit code 0. Any other exit counts as a crash, and Railway
emails "Deploy crashed" while the site is up.
"""
import os, signal, socket, subprocess, sys, tempfile, time, urllib.request
SITE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))   # the repo root
PORT = 3993
fails = []
def check(name, ok, detail=''):
    print(('  ok   ' if ok else '  FAIL ') + name + (('  -> ' + str(detail)[:500]) if detail and not ok else ''))
    if not ok: fails.append(name)

def answers():
    """True when a copy of the site answers on the test port."""
    try: urllib.request.urlopen(f'http://127.0.0.1:{PORT}/health', timeout=1); return True
    except Exception: return False

class Site:
    """One running copy of the site, started with the given command."""
    def __init__(self, cmd):
        if answers(): sys.exit(f'Port {PORT} is in use. Stop what is running there, then run this test again.')
        self.data = tempfile.mkdtemp(prefix='gw-stop-')
        self.logfile = os.path.join(self.data, 'server.log')
        self.log = open(self.logfile, 'w')
        env = dict(os.environ, PORT=str(PORT), DATA_DIR=self.data)
        # Its own process group, so cleanup() can end every process the command started.
        self.p = subprocess.Popen(cmd, cwd=SITE, env=env, stdout=self.log, stderr=subprocess.STDOUT, start_new_session=True)
        self.up = False
        for _ in range(100):
            if answers(): self.up = True; break
            time.sleep(0.1)
    def stop(self):
        """Send SIGTERM to the command, as Railway does. Returns the exit code and the seconds it took."""
        t = time.time()
        self.p.send_signal(signal.SIGTERM)
        return self.wait(t)
    def wait(self, t):
        try: code = self.p.wait(10)
        except subprocess.TimeoutExpired: code = 'still running after 10 seconds'
        took = time.time() - t
        self.left = answers()   # a copy the stop did not reach
        self.cleanup()
        return code, took
    def cleanup(self):
        try: os.killpg(self.p.pid, signal.SIGKILL)
        except OSError: pass
        self.p.wait(); self.log.close()
    def out(self): return open(self.logfile).read()

print('1. started with npm, the way Railway starts it')
s = Site(['npm', 'run', 'start'])
check('the site came up', s.up, s.out())
code, took = s.stop()
check('SIGTERM ends it with exit code 0', code == 0, f'exit code {code}')
check('it stops in under 2 seconds', took < 2, f'{took:.2f} s')
check('npm reports no error', 'npm error' not in s.out() and 'npm ERR' not in s.out(), s.out())
check('no copy of the site is left running', not s.left)

print('2. started with node alone')
s = Site(['node', 'server.js'])
check('the site came up', s.up, s.out())
code, took = s.stop()
check('SIGTERM ends it with exit code 0', code == 0, f'exit code {code}')
check('it stops in under 1 second', took < 1, f'{took:.2f} s')

print('3. a request in flight when the stop arrives still gets its answer')
s = Site(['node', 'server.js'])
c = socket.create_connection(('127.0.0.1', PORT), timeout=5)
c.sendall(b'GET /health HTTP/1.1\r\nHost: localhost\r\n')   # the request has started and is not finished
time.sleep(0.1)
t = time.time(); s.p.send_signal(signal.SIGTERM)
time.sleep(0.05)
answer = b''
try:
    c.sendall(b'Connection: close\r\n\r\n')
    while True:
        part = c.recv(4096)
        if not part: break
        answer += part
except OSError as e: answer += b' [' + str(e).encode() + b']'
c.close()
check('the request got its 200', answer.startswith(b'HTTP/1.1 200') and b'ok' in answer.split(b'\r\n\r\n', 1)[-1], answer)
code, took = s.wait(t)
check('then the site exits with code 0', code == 0, f'exit code {code}')

print('4. a browser that never finishes its request cannot hold up a deploy')
s = Site(['node', 'server.js'])
c = socket.create_connection(('127.0.0.1', PORT), timeout=5)
c.sendall(b'GET /health HTTP/1.1\r\nHost: localhost\r\n')   # never finished
time.sleep(0.1)
code, took = s.stop()
c.close()
check('the site still exits with code 0', code == 0, f'exit code {code}')
check('within 1 second', took < 1, f'{took:.2f} s')

print('\nFAILED: ' + ', '.join(fails) if fails else '\nALL PASSED')
sys.exit(1 if fails else 0)
