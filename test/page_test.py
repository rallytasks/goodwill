"""The redesigned interview page, with a stand-in call (no ElevenLabs session): every state, what is sent, what is saved, what is copied."""
import json, sys, time
from harness import Page
import os
A = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'assets', '')
fails = []
def check(name, ok, detail=''):
    print(('  ok   ' if ok else '  FAIL ') + name + (('  -> ' + str(detail)[:400]) if detail and not ok else ''))
    if not ok: fails.append(name)

BRIEF_APP = """What I'm building: a web app that lets store managers enter weekly numbers on a phone. The details are not decided yet.
My AI and my level: Claude · build with it
The problem: Numbers come in late.
Who uses it: store managers
What it does, step by step:
1. A manager enters numbers.
2. A reviewer checks them.
Pages: Enter numbers, Review.
Done when: On the Review page, when the reviewer opens it, then they see every store."""
BRIEF_SKILL = BRIEF_APP.replace('a web app that lets store managers enter weekly numbers on a phone. The details are not decided yet.', 'a skill that turns store emails into one recap.').replace('Claude · build with it', 'Copilot · new to AI')
CLOSE = "Great work. Press End. The page writes your brief. Copy it into your AI, and it walks you through the build one step at a time. This is yours."
HELLO = "Hi, this is Andy Downard's AI. Ready?"
def talk(pg, n=4):
    pg.ai(HELLO); pg.me('Yes.')
    pg.ai('How much have you used AI, and which AI do you use at work?'); pg.me('I build with it. I use Claude at work.')
    for i in range(n): pg.ai(f'Question {i}?'); pg.me(f'Answer {i}.')
def begin(pg, email=None):
    if email: pg.p.fill('#email', email)
    pg.p.click('#start'); assert pg.wait(lambda: pg.js('!!window.__convo'), 10), pg.status()
def end_with(pg, brief, expect_dialog):
    p = pg.p; seen = []
    if expect_dialog: p.once('dialog', lambda d: (seen.append(d.message), d.accept()))
    p.click('#end')
    ok = pg.wait(lambda: any(s[0] == 'sendUserMessage' and 'pressed End' in s[1] for s in pg.sent()), 5)
    check('End asks Andy\'s AI for the brief', bool(ok))
    check('status says Writing your brief', pg.status() == 'Writing your brief…', pg.status())
    pg.ai(brief)
    check('done block shows', bool(pg.wait(lambda: pg.vis('#done'), 5)))
    return seen
on = lambda pg, sel: pg.js("s => { const r = document.querySelector(s).getBoundingClientRect(); return r.width > 0 && r.top >= -1 && r.bottom <= innerHeight + 1; }", sel)

print('A. computer, the open page, web app brief')
with Page('/new', fake=True) as pg:
    p = pg.p
    check('framing', p.inner_text('.kicker') == 'AI ENABLEMENT FOR GOODWILL' and p.inner_text('h1') == 'Plan the first version of your AI-built solution.' and p.inner_text('.lede') == 'Built to make your work more efficient. About 15 minutes, by voice. Use earbuds.', [p.inner_text('.kicker'), p.inner_text('h1'), p.inner_text('.lede')])
    check('three icon steps', [t.strip() for t in p.locator('ol.how li').all_inner_texts()] == ['Talk', 'Add context', 'Copy brief'] and p.locator('ol.how svg').count() == 3, p.locator('ol.how li').all_inner_texts())
    check('Andy\'s photo and name sit in the call card', pg.js("document.querySelector('#card .whois img').naturalWidth > 0") and p.inner_text('#card .whois b') == "Andy Downard's AI")
    check('asks for email, not last name', pg.vis('#email') and p.inner_text('label[for=email]') == 'Email' and p.locator('#last').count() == 0 and 'last name' not in p.inner_text('body').lower())
    check('asks for context, not a one-pager or photo', p.inner_text('#attach').strip() == 'Add context' and 'one-pager' not in p.inner_text('body').lower() and p.inner_text('#ctx-hint') == 'Optional. A blank form, a screenshot or made-up rows that show how the work is done today. You can also add them during the talk.', p.inner_text('#ctx-hint'))
    check('the privacy line says whose names, so it does not clash with the email ask', p.inner_text('#safe').strip() == "Leave out other people's names and private details.", p.inner_text('#safe'))
    check('Start comes before Add context', pg.js("document.getElementById('start').getBoundingClientRect().top < document.getElementById('attach').getBoundingClientRect().top"))
    check('one main button, and the talk is hidden until it starts', pg.vis('#start') and not pg.vis('#end') and not pg.vis('#done') and not pg.vis('#log') and p.locator('.btn-primary:visible').count() == 1)
    p.click('#start'); p.wait_for_timeout(200)
    check('empty email: hint shown and no call', pg.vis('#email-hint') and p.inner_text('#email-hint') == 'Enter your email to start.' and not pg.js('!!window.__convo'))
    p.fill('#email', 'pat@'); p.click('#start'); p.wait_for_timeout(200)
    check('bad email: hint shown and no call', pg.vis('#email-hint') and not pg.js('!!window.__convo'))
    begin(pg, ' Pat.Rivera@Example.org ')
    uid = pg.js('window.__opts.userId') or ''
    check('ElevenLabs gets a random id for the talk, never the email, and nothing else is sent at the start', len(uid) == 36 and '@' not in uid and pg.js('window.__opts.overrides') is False and pg.sent() == [], [pg.js('window.__opts'), pg.sent()])
    check('the email line says what the email is for', p.inner_text('#email-why') == 'So Andy can send your brief if you lose it, and two questions a week later.', p.inner_text('#email-why'))
    check('in a call: form gone, Add context and End shown', not pg.vis('#who') and not pg.vis('#ctx') and not pg.vis('#safe') and pg.vis('#attach') and pg.vis('#end') and not pg.vis('#start'))
    talk(pg); pg.ai(CLOSE)
    rows = pg.js("[...document.querySelectorAll('#log .row')].map(r => [r.className, r.querySelectorAll('img.face').length])")
    check('Andy\'s photo is beside each thing his AI says, and not beside the person\'s words', all((c == 'row' and n == 1) or (c == 'row mine' and n == 0) for c, n in rows) and len(rows) == 13, rows[:4])
    seen = end_with(pg, BRIEF_APP, expect_dialog=False)
    check('no confirm when Andy\'s AI has finished', seen == [], seen)
    check('status says the brief is ready', pg.status() == 'Your brief is ready.', pg.status())
    check('Copy for Claude', p.inner_text('#copy-text') == 'Copy for Claude', p.inner_text('#copy-text'))
    check('Share hidden, Download and Start over shown on a computer', not pg.vis('#share') and pg.vis('#download') and pg.vis('#over'))
    check('Open hidden before copy', not pg.vis('#open'))
    check('the person is told Andy has a copy', bool(pg.wait(lambda: pg.vis('#saved'), 5)) and p.inner_text('#saved') == 'Saved. Andy can send it to you if you lose it.')
    p.click('#copy'); p.wait_for_timeout(200); clip = pg.js('navigator.clipboard.readText()')
    check('Open Claude after copy', pg.vis('#open') and p.inner_text('#open-text') == 'Open Claude' and p.get_attribute('#open', 'href') == 'https://claude.ai/new')
    check('goal uses the first sentence only', 'Goal: help me build a web app that lets store managers enter weekly numbers on a phone, one step at a time, until it works.' in clip, [l for l in clip.split('\n') if l.startswith('Goal')])
    check('paste has the web app line and not the skill line', 'Sign-in, real data and hosting come later, with IT.' in clip and 'A skill is plain instructions' not in clip and 'as one page' not in clip)
    check('paste carries the brief', clip.rstrip().endswith('then they see every store.'))
    check('peek shows the same text', p.evaluate("document.getElementById('peek-text').textContent") == clip)
    t = pg.talks()
    check('the server saved one record with the email, the brief and the paste', len(t) == 1 and t[0]['email'] == 'Pat.Rivera@Example.org' and t[0]['slug'] == 'new' and t[0]['state'] == 'done' and t[0]['brief'].startswith("What I'm building: a web app") and t[0]['paste'] == clip and len(t[0]['lines']) == 13 and t[0]['ai'] == 'Claude', {k: (v if k != 'lines' and k != 'paste' and k != 'brief' else len(v)) for k, v in (t[0] if t else {}).items()})
    first_id, first_started = t[0]['id'], t[0]['started']
    p.reload(); p.wait_for_timeout(600)
    check('after a reload the brief is still there to copy', pg.vis('#done') and p.inner_text('#copy-text') == 'Copy for Claude' and len(pg.msgs()) == 13 and not pg.vis('#who'))
    t = pg.talks()
    check('saving again updates the same record', len(t) == 1 and t[0]['id'] == first_id and t[0]['started'] == first_started, [x['id'] for x in t])
    seen = []; p.once('dialog', lambda d: (seen.append(d.message), d.accept())); p.click('#over'); p.wait_for_timeout(300)
    check('Start over clears the talk and keeps the email', len(pg.msgs()) == 0 and pg.vis('#who') and p.input_value('#email') == 'Pat.Rivera@Example.org' and not pg.vis('#done') and pg.vis('#start') and not pg.vis('#log'), [len(pg.msgs()), p.input_value('#email')])
    pg.js('window.__convo = null'); begin(pg); pg.ai(HELLO); pg.me('Yes.'); p.wait_for_timeout(100)
    pg.js("dispatchEvent(new Event('pagehide'))"); p.wait_for_timeout(900); ok = len(pg.talks()) == 2   # the wait lets the test harness pass the save along
    t = pg.talks()
    check('closing the tab in a call saves what was said, under a new id', bool(ok) and t[0]['state'] == 'left' and t[0]['id'] != first_id and len(t[0]['lines']) == 2, [(x['state'], len(x['lines'])) for x in t])

print('B. dropped, then resume after a long talk')
with Page('/whitaker', fake=True) as pg:
    p = pg.p
    check('a leader\'s page: no email, context offered', not pg.vis('#who') and pg.vis('#attach') and p.inner_text('.kicker') == 'AI ENABLEMENT FOR BETH WHITAKER')
    begin(pg)
    check('a leader\'s page sends nothing at the start, and the caller id is a random id', pg.sent() == [] and len(pg.js('window.__opts.userId')) == 36, pg.sent())
    talk(pg, 0)
    for i in range(60): pg.ai(f'Question {i}: ' + 'tell me more about how that works today. ' * 3); pg.me(f'Answer {i}: ' + 'we do it by hand in a sheet every week. ' * 3)
    pg.ai('LAST QUESTION: who catches a wrong total?')
    pg.drop(); p.wait_for_timeout(300)
    check('dropped status', pg.status().startswith('The call dropped'), pg.status())
    check('button says Keep talking, Start over hidden, Copy still offered', p.inner_text('#start-text') == 'Keep talking' and not pg.vis('#over') and pg.vis('#copy') and not pg.vis('#attach'))
    t = pg.talks(); check('a dropped call is saved', len(t) == 1 and t[0]['state'] == 'dropped' and t[0]['email'] == '' and t[0]['slug'] == 'whitaker' and len(t[0]['lines']) == 125, [(x['state'], len(x['lines'])) for x in t])
    pg.js('window.__convo = null; window.__vol = []'); p.click('#start'); assert pg.wait(lambda: pg.js('!!window.__convo'), 10)
    sent = pg.sent(); msg = sent[0][1] if sent else ''
    check('resume sends one page note', len(sent) == 1 and sent[0][0] == 'sendUserMessage' and msg.startswith('[page] The call dropped'), [s[0] for s in sent])
    check('resume note keeps the start of the talk (level and AI)', 'I use Claude at work.' in msg)
    check('resume note keeps the end of the talk', msg.rstrip().endswith('LAST QUESTION: who catches a wrong total?'))
    check('resume note marks the cut and stays small', '[The middle is cut.]' in msg and len(msg) < 12600, len(msg))
    check('sound off while the call starts again', pg.js('window.__vol') == [0] and pg.status() == 'Picking up where you left off…', [pg.js('window.__vol'), pg.status()])
    n = len(pg.msgs()); pg.ai(HELLO); pg.me('...')
    check('standard hello and silence marks left out, sound still off', len(pg.msgs()) == n and pg.js('window.__vol') == [0], [x['text'][:40] for x in pg.msgs()[n:]])
    pg.ai('Welcome back. Who catches a wrong total?'); m = pg.msgs()
    check('the reply is shown and the sound is back', len(m) == n + 1 and m[-1]['text'].startswith('Welcome back') and pg.js('window.__vol') == [0, 1] and pg.status() == 'Your turn', [pg.js('window.__vol'), pg.status()])
    pg.ai(CLOSE); end_with(pg, BRIEF_SKILL, expect_dialog=False); pg.wait(lambda: pg.vis('#saved'), 5)
    t = pg.talks(); check('after the resume it is still one record, now done with a brief', len(t) == 1 and t[0]['state'] == 'done' and t[0]['brief'].startswith("What I'm building: a skill"), [(x['state'], len(x['lines'])) for x in t])

print('B2. resume when the service skips the hello, and when it says nothing')
with Page('/herr', fake=True) as pg:
    p = pg.p
    begin(pg); talk(pg, 2); pg.drop(); p.wait_for_timeout(200)
    pg.js('window.__convo = null; window.__vol = []'); p.click('#start'); assert pg.wait(lambda: pg.js('!!window.__convo'), 10)
    n = len(pg.msgs()); pg.ai('Welcome back. Question 1?'); m = pg.msgs()
    check('reply shown when the hello never comes, sound back at once', len(m) == n + 1 and m[-1]['text'] == 'Welcome back. Question 1?' and pg.js('window.__vol') == [0, 1], [x['text'][:40] for x in m[n:]])
    pg.drop(); p.wait_for_timeout(200)
    pg.js('window.__convo = null; window.__vol = []'); p.click('#start'); assert pg.wait(lambda: pg.js('!!window.__convo'), 10)
    p.wait_for_timeout(5400)
    check('sound comes back by itself if nothing is said', pg.js('window.__vol') == [0, 1], pg.js('window.__vol'))
    n = len(pg.msgs()); pg.me('...'); pg.me('…'); pg.me(' . . . ')
    check('silence marks are left out of the talk', len(pg.msgs()) == n, [x['text'] for x in pg.msgs()[n:]])
    pg.me('OK'); check('real words still show', len(pg.msgs()) == n + 1 and pg.msgs()[-1] == {'who': 'me', 'text': 'OK'})
    note = p.inner_text('.note')
    check('footer is honest about where words go and what Andy keeps', 'the AI models it uses, mainly Claude' in note and 'Your voice is not recorded.' in note and 'He and ElevenLabs keep it for 30 days.' in note and 'copy of his voice' in note, note)
    pg.drop(); p.wait_for_timeout(200)
    pg.js('window.__convo = null; window.__vol = []'); p.click('#start'); assert pg.wait(lambda: pg.js('!!window.__convo'), 10)
    p.once('dialog', lambda d: d.accept()); p.click('#end')
    pg.wait(lambda: any(s[0] == 'sendUserMessage' and 'pressed End' in s[1] for s in pg.sent()), 5)
    p.wait_for_timeout(5400)
    check('sound stays off while the brief is written', 1 not in pg.js('window.__vol'), pg.js('window.__vol'))
    pg.ai(BRIEF_SKILL); check('done block shows', bool(pg.wait(lambda: pg.vis('#done'), 5)))

print('C. phone, skill brief')
with Page('/herr', fake=True, mobile=True) as pg:
    p = pg.p
    check('page reads as a phone', pg.js("matchMedia('(pointer: coarse)').matches"))
    check('Start is on the first screen of a phone', on(pg, '#start') and on(pg, '#attach') and on(pg, 'h1'), pg.js("document.getElementById('start').getBoundingClientRect().bottom"))
    w = pg.js('document.documentElement.scrollWidth'); check('no sideways scroll on a phone', w <= 390, w)
    begin(pg); talk(pg)
    seen = end_with(pg, BRIEF_SKILL, expect_dialog=True)
    check('confirm when Andy\'s AI has not finished', len(seen) == 1 and seen[0].startswith('End now?'), seen)
    check('Copy for Copilot', p.inner_text('#copy-text') == 'Copy for Copilot', p.inner_text('#copy-text'))
    check('Share shown and Download hidden on a phone', pg.vis('#share') and not pg.vis('#download'))
    p.click('#copy'); p.wait_for_timeout(200); clip = pg.js('navigator.clipboard.readText()')
    check('Share is a full button with the laptop line, before and after copy', pg.vis('#share-why') and p.inner_text('#share-why') == 'Building on a laptop? Share it to yourself by email.' and 'btn' in p.get_attribute('#share', 'class'), p.inner_text('#share-why'))
    check('paste has the skill line only', 'A skill is plain instructions' in clip and 'Build the version I run by hand first' not in clip and 'hosting come later' not in clip)
    p.click('#share'); p.wait_for_timeout(200)
    check('Share hands over the same text', (pg.js('window.__shared') or {}).get('text') == clip)
    w = pg.js('document.documentElement.scrollWidth'); check('no sideways scroll when done', w <= 390, w)

print('C2. a leader with a guide')
with Page('/fitzpatrick', fake=True) as pg:
    p = pg.p
    pg.wait(lambda: p.locator('#ctx-list li').count() == 1, 10)
    chips = [t.strip() for t in p.locator('#ctx-list li').all_inner_texts()]
    check('the guide is held as context from the start', chips == ['my-guide.md'], chips)
    p.click('#start'); p.wait_for_timeout(200)
    check('the page asks for an email before the call', pg.vis('#email-hint') and not pg.js('!!window.__convo'))

print('D. context before and during the call; a short talk with no brief')
with Page('/whitaker', fake=True) as pg:
    p = pg.p
    p.set_input_files('#file', [A + 'notes.csv', A + 'form-photo.png', A + 'old.doc']); pg.wait(lambda: p.locator('#ctx-list li').count() == 2, 10)
    chips = [t.strip() for t in p.locator('#ctx-list li').all_inner_texts()]
    check('context picked before the call is held as chips', chips == ['notes.csv', 'form-photo.png'], chips)
    check('a file that can\'t be read is named, and the rest stay', 'old.doc' in p.inner_text('#toast') and "doesn't work here" in p.inner_text('#toast'), p.inner_text('#toast'))
    p.click('#ctx-list li:first-child button'); p.wait_for_timeout(100)
    check('a chip can be removed', [t.strip() for t in p.locator('#ctx-list li').all_inner_texts()] == ['form-photo.png'] and p.get_attribute('#ctx-list li button', 'aria-label') == 'Remove form-photo.png')
    many = [{'name': f'sheet-{i}.csv', 'mimeType': 'text/csv', 'buffer': f'store,sales\nStore {i},{1000 + i}\n'.encode()} for i in range(14)]
    p.set_input_files('#file', many); pg.wait(lambda: p.locator('#ctx-list li').count() == 15, 10)
    check('no limit on how much context', p.locator('#ctx-list li').count() == 15, p.locator('#ctx-list li').count())
    check('nothing is sent before the call', not pg.js('!!window.__convo'))
    begin(pg)
    MM = lambda: [s for s in pg.sent() if s[0] == 'sendMultimodalMessage']
    ok = pg.wait(lambda: len(MM()) == 1, 25); mm = MM()
    check('the first 5 go in one page note that says more is coming', bool(ok) and len(mm[0][1]['fileIds']) == 5 and mm[0][1]['text'] == '[page] Here is context from my work: form-photo.png, sheet-0.csv, sheet-1.csv, sheet-2.csv, sheet-3.csv. More is coming.', mm[0][1] if mm else pg.sent())
    p.wait_for_timeout(3000)
    check("the next 5 wait until Andy's AI has answered", len(MM()) == 1 and len(pg.msgs()) == 5, (len(MM()), len(pg.msgs())))
    pg.ai('Got it.'); ok = pg.wait(lambda: len(MM()) == 2, 10); pg.ai('Got it.'); ok2 = pg.wait(lambda: len(MM()) == 3, 10); mm = MM()
    check('then the rest, 5 at a time, and the last note says what to do', bool(ok and ok2) and [len(m[1]['fileIds']) for m in mm] == [5, 5, 5] and mm[1][1]['text'].endswith('sheet-8.csv. More is coming.') and mm[2][1]['text'] == '[page] Here is context from my work: sheet-9.csv, sheet-10.csv, sheet-11.csv, sheet-12.csv, sheet-13.csv. Look at it, then follow your instructions for context sent before the talk.', [m[1]['text'][-60:] for m in mm])
    added = lambda: [m['text'] for m in pg.msgs() if m['text'].startswith('Added context: ')]
    pg.wait(lambda: len(added()) == 15, 5)
    check('each one shows in the talk, and the chips are gone', added()[:2] == ['Added context: form-photo.png', 'Added context: sheet-0.csv'] and len(added()) == 15 and not pg.vis('#ctx'), added()[:3])
    pg.ai(HELLO); pg.me('Yes. I use Gemini at work.')
    p.set_input_files('#file', {'name': 'contacts.csv', 'mimeType': 'text/csv', 'buffer': b'name,email\nA,a@x.org\nB,b@x.org\nC,c@x.org\n'}); p.wait_for_timeout(400)
    check('a file with emails is refused', 'emails or phone numbers' in p.inner_text('#toast') and len(MM()) == 3, p.inner_text('#toast'))
    p.set_input_files('#file', {'name': 'payroll.csv', 'mimeType': 'text/csv', 'buffer': b'role,id\nCashier,123-45-6789\n'}); p.wait_for_timeout(400)
    check('a file with a Social Security number is refused', 'Social Security numbers' in p.inner_text('#toast') and len(MM()) == 3, p.inner_text('#toast'))
    pg.js("window.__refuse = 'too_many_files'"); p.set_input_files('#file', A + 'notes.csv'); pg.wait(lambda: len(MM()) == 4, 25); p.wait_for_timeout(2200)
    check('when the service turns a message down, the page says so and does not show it as added', "didn't go through" in p.inner_text('#toast') and len(added()) == 15 and pg.status() == 'Your turn', (p.inner_text('#toast'), len(added()), pg.status()))
    pg.js("window.__refuse = ''"); p.set_input_files('#file', A + 'notes.csv'); ok = pg.wait(lambda: len(MM()) == 5, 25)
    mm = MM()
    check('context added in the call is sent right away', bool(ok) and mm[-1][1]['fileIds'] == ['file_notes.txt'] and mm[-1][1]['text'] == 'Here is context from my work: notes.csv.', mm[-1])
    pg.wait(lambda: len(added()) == 16, 5)
    check('and shows in the talk', pg.msgs()[-1]['text'] == 'Added context: notes.csv', pg.msgs()[-1])
    seen = []; p.once('dialog', lambda d: (seen.append(d.message), d.accept())); p.click('#end')
    check('done block shows after a short talk', bool(pg.wait(lambda: pg.vis('#done'), 5)))
    check('a short talk asks for no brief', not any(s[0] == 'sendUserMessage' for s in pg.sent()) and pg.status() == 'Done. Copy your talk.', pg.status())
    check('AI read from the person\'s own words', p.inner_text('#copy-text') == 'Copy for Gemini', p.inner_text('#copy-text'))
    p.click('#copy'); p.wait_for_timeout(200); clip = pg.js('navigator.clipboard.readText()')
    check('paste falls back to the talk and names the context', 'Our talk is below.' in clip and 'Me: Yes. I use Gemini at work.' in clip and 'In the interview I showed: form-photo.png, sheet-0.csv' in clip)
    t = pg.talks(); check('a talk with no brief is saved too, with its context names', len(t) == 1 and t[0]['brief'] == '' and t[0]['paste'] == clip and len(t[0]['files']) == 16, (len(t), t and len(t[0]['files'])))
    seen = []; p.once('dialog', lambda d: (seen.append(d.message), d.dismiss())); p.click('#over'); p.wait_for_timeout(200)
    check('Start over asks first, and Cancel keeps the talk', len(seen) == 1 and seen[0].startswith('Start over?') and len(pg.msgs()) > 0, seen)
    errs = [c for c in pg.console if 'PAGEERROR' in c or (c.startswith('error') and 'Nope' not in c and 'refused' not in c)]   # the refusal above is logged on purpose
    check('no page errors', errs == [], errs)

print('E. long talk: the buttons stay on screen')
for tag, kw in (('computer', {}), ('phone', {'mobile': True})):
    with Page('/whitaker', fake=True, **kw) as pg:
        p = pg.p
        begin(pg)
        for i in range(12):
            pg.ai(f'Question {i}: tell me more about how that works today, step by step, and who touches it next.'); pg.me(f'Answer {i}: we do it by hand in a sheet every week, and it takes a long time.')
        p.wait_for_timeout(2000)   # 24 lines at once is a long smooth scroll; real lines come one at a time
        check(f'{tag}: End, Add context, the status and Andy\'s photo stay on screen in a long talk', on(pg, '#end') and on(pg, '#attach') and on(pg, '#status-text') and on(pg, '#card .whois img'))
        gap = pg.js("(() => { const m = document.querySelector('#log .row:last-child').getBoundingClientRect(), c = document.getElementById('card').getBoundingClientRect(); return { top: Math.round(m.top), bottom: Math.round(m.bottom), cardBottom: Math.round(c.bottom), vh: innerHeight }; })()")
        check(f'{tag}: the newest line is on screen and not under the card', gap['bottom'] <= gap['vh'] + 1 and gap['top'] >= gap['cardBottom'], gap)
        check(f'{tag}: the card takes under a third of the screen', gap['cardBottom'] < gap['vh'] / 3, gap)
        pg.drop(); p.wait_for_timeout(400)
        check(f'{tag}: Keep talking and the dropped status are on screen after a drop', on(pg, '#start') and on(pg, '#status-text') and pg.status().startswith('The call dropped'))
        pg.js('window.__convo = null'); p.click('#start'); assert pg.wait(lambda: pg.js('!!window.__convo'), 10)
        pg.ai('hello'); pg.ai('Welcome back.'); p.wait_for_timeout(600)
        p.once('dialog', lambda d: d.accept()); p.click('#end')
        pg.wait(lambda: any(s[0] == 'sendUserMessage' and 'pressed End' in s[1] for s in pg.sent()), 5)
        check(f'{tag}: Writing your brief on screen', on(pg, '#status-text') and pg.status() == 'Writing your brief…', pg.status())
        pg.ai(BRIEF_SKILL); pg.wait(lambda: pg.vis('#done'), 5); p.wait_for_timeout(700)
        check(f'{tag}: Copy on screen when done', on(pg, '#copy'))

print('E2. a small phone')
with Page('/new', fake=True, mobile=True, viewport={'width': 375, 'height': 553}) as pg:
    p = pg.p
    check('Start is on the first screen of a small phone, with the email box', on(pg, '#start') and on(pg, '#email'), pg.js("document.getElementById('start').getBoundingClientRect().bottom"))
    p.fill('#email', 'pat@example.org'); pg.js("scrollTo(0, 400)"); pg.js("window.__failWith = 'This AI agent is currently at max capacity. Please try again later.'"); p.click('#start', force=True); p.wait_for_timeout(700)
    check('a refusal scrolls into view', on(pg, '#status'), pg.js("document.getElementById('status').getBoundingClientRect().top"))

print('F. errors before a call')
BUSY, DAILY = 'This AI agent is currently at max capacity. Please try again later.', 'This AI agent has reached its daily limit. Please try again tomorrow.'
with Page('/new', fake=True) as pg:
    p = pg.p
    p.fill('#email', 'pat@example.org'); pg.js("window.__failWith = %r" % BUSY); p.click('#start'); p.wait_for_timeout(500)
    check('busy message (the real text ElevenLabs sends at the account limit)', pg.status() == "Andy's AI is on as many calls as it can take right now. Try again in a few minutes.", pg.status())
    check('Start works again after busy, and the email stays', p.is_enabled('#start') and pg.vis('#who') and p.input_value('#email') == 'pat@example.org')
    pg.js("window.__failWith = %r" % DAILY); p.click('#start'); p.wait_for_timeout(500)
    check('daily limit message', pg.status() == "Andy's AI has taken all its calls for today. Try again tomorrow.", pg.status())
    pg.js("window.__failWith = 'Agent has exceeded its daily call limit of 300'"); p.click('#start'); p.wait_for_timeout(500)
    check('daily limit message, in the words the ElevenLabs help page uses', pg.status() == "Andy's AI has taken all its calls for today. Try again tomorrow.", pg.status())
    pg.js("window.__failWith = 'quota_exceeded: This request exceeds your quota.'; window.__failCode = 0"); p.click('#start'); p.wait_for_timeout(500)
    check('out of credits, even with no close code', pg.status() == "Andy's AI can't take calls right now. Please tell Andy.", pg.status())
    pg.js("window.__failCode = undefined")
    pg.js("window.__failWith = 'Quota exceeded for this workspace.'"); p.click('#start'); p.wait_for_timeout(500)
    check('any other refusal by the service', pg.status() == "Andy's AI can't take calls right now. Please tell Andy.", pg.status())
    pg.js("window.__failWith = 'socket closed'; window.__failCode = 0"); p.click('#start'); p.wait_for_timeout(500)
    check('a connection problem on a computer', pg.status() == 'Could not connect. Try again, or open this link on your phone.', pg.status())
    check('nothing is saved when no call happened', pg.talks() == [], pg.talks())
with Page('/herr', fake=True, mobile=True) as pg:
    p = pg.p
    pg.js("window.__failWith = 'socket closed'; window.__failCode = 0"); p.click('#start'); p.wait_for_timeout(500)
    check('a connection problem on a phone', pg.status() == 'Could not connect. Check your signal and press Start again.', pg.status())

print('E3. a reload in the middle of a talk')
with Page('/new', fake=True) as pg:
    p = pg.p
    begin(pg, 'kim@example.org'); talk(pg, 2); p.wait_for_timeout(300); p.reload(); p.wait_for_timeout(700)
    check('a reload in the middle of a talk keeps the words and offers Keep talking', pg.vis('#start') and p.inner_text('#start-text') == 'Keep talking' and len(pg.msgs()) == 8 and pg.status().startswith('The call dropped.') and not pg.vis('#who') and not pg.vis('#over'), (pg.status(), len(pg.msgs())))
    t = pg.talks(); check("Andy's copy has it as a dropped call", len(t) == 1 and t[0]['state'] == 'dropped' and len(t[0]['lines']) == 8 and t[0]['email'] == 'kim@example.org', [(x['state'], len(x['lines'])) for x in t])
    first = t[0]['id'] if t else ''
    p.click('#start'); pg.wait(lambda: pg.js('!!window.__convo'), 10); p.wait_for_timeout(200)
    note = [s for s in pg.sent() if s[0] == 'sendUserMessage']
    check('Keep talking sends the talk so far, under the same talk id', len(note) == 1 and note[0][1].startswith('[page] The call dropped and the person is back.') and 'Me: Answer 1.' in note[0][1] and pg.js('window.__opts.userId') == first, note[0][1][:80] if note else pg.sent())
    pg.ai('Welcome back. Question 2?'); pg.me('Answer 2.'); pg.ai('Question 3?'); pg.me('Answer 3.'); pg.ai(CLOSE)
    end_with(pg, BRIEF_SKILL, expect_dialog=False); pg.wait(lambda: pg.vis('#saved'), 5)
    t = pg.talks(); check('and it ends as the same record, done', len(t) == 1 and t[0]['id'] == first and t[0]['state'] == 'done' and len(t[0]['lines']) == 13, [(x['state'], len(x['lines'])) for x in t])
    p.reload(); p.wait_for_timeout(700)
    check('a reload after the end shows the brief, not Keep talking', pg.vis('#done') and pg.vis('#copy') and not pg.vis('#start') and pg.vis('#over') and pg.status() == 'Your brief is ready.', pg.status())

print('E4. Keep talking cannot connect')
for mobile in (False, True):
    with Page('/herr', fake=True, mobile=mobile) as pg:
        p = pg.p
        begin(pg); talk(pg, 2); pg.drop(); p.wait_for_timeout(400)
        pg.js("window.__failWith = 'quota_exceeded'"); p.click('#start'); p.wait_for_timeout(600)
        check(f"{'phone' if mobile else 'computer'}: the person is told to tell Andy, and that Copy still works", pg.status() == "Andy's AI can't take calls right now. Please tell Andy. Your words are saved. Press Copy to build from what you have." and pg.vis('#copy') and p.is_enabled('#start'), pg.status())
        pg.js("window.__failWith = 'socket closed'; window.__failCode = 0"); p.click('#start'); p.wait_for_timeout(600)
        want = ('Could not connect. Check your signal and press Keep talking again.' if mobile else 'Could not connect. Try again, or open this link on your phone.') + ' Your words are saved. Press Copy to build from what you have.'
        check(f"{'phone' if mobile else 'computer'}: a lost signal names the right button", pg.status() == want, pg.status())

print("G. Andy's copy: a hidden tab, a failed save, a closing tab")
HIDE = "v => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => v }); if (v) document.dispatchEvent(new Event('visibilitychange')); }"
with Page('/new', fake=True) as pg:
    p = pg.p
    check('the small print names the voice, says it is not recorded, and who keeps the talk', 'Your voice, words and files go to ElevenLabs, a voice AI service' in p.inner_text('.note') and 'Your voice is not recorded. Andy can read your talk. He and ElevenLabs keep it for 30 days. ElevenLabs may keep your files longer.' in p.inner_text('.note') and '{{' not in p.content(), p.inner_text('.note')[:200])
    begin(pg, 'sam@example.org'); pg.ai(HELLO); pg.me('Yes.'); p.wait_for_timeout(100)
    pg.js(HIDE, True); p.wait_for_timeout(900)
    t = pg.talks(); check('a hidden tab in a call saves what was said so far', len(t) == 1 and t[0]['state'] == 'left' and len(t[0]['lines']) == 2 and t[0]['email'] == 'sam@example.org', [(x['state'], len(x['lines'])) for x in t])
    pg.js(HIDE, False)
    pg.ai('How much have you used AI, and which AI do you use at work?'); pg.me('I am new. We have Copilot.')
    for i in range(3): pg.ai(f'Question {i}?'); pg.me(f'Answer {i}.')
    pg.ai(CLOSE); pg.save_fail = 1
    end_with(pg, BRIEF_SKILL, expect_dialog=False); p.wait_for_timeout(800)
    check('a failed save does not say Saved', not pg.vis('#saved') and pg.save_log[-1][-1] == 503, pg.save_log)
    t = pg.talks(); check("Andy's copy is still the earlier one", len(t) == 1 and t[0]['state'] == 'left', [(x['state'], len(x['lines'])) for x in t])
    pg.js("dispatchEvent(new Event('pagehide'))"); p.wait_for_timeout(900)
    t = pg.talks(); check('closing the tab after a failed save sends the finished talk', len(t) == 1 and t[0]['state'] == 'done' and t[0]['brief'].startswith("What I'm building: a skill") and len(t[0]['lines']) == 11, [(x['state'], len(x['lines'])) for x in t])
with Page('/herr', fake=True) as pg:
    p = pg.p; note = p.inner_text('.note')
    check('a leader page has the same small print', 'Your voice, words and files go to ElevenLabs, a voice AI service' in note and '{{' not in p.content(), note[:80])
    begin(pg); talk(pg, 3); pg.ai(CLOSE); pg.save_fail = 1
    end_with(pg, BRIEF_SKILL, expect_dialog=False); p.wait_for_timeout(800)
    check('nothing is saved while the save fails', pg.talks() == [] and not pg.vis('#saved'), pg.save_log)
    ok = pg.wait(lambda: pg.vis('#saved'), 22)
    t = pg.talks(); check('the page tries again, then says Saved', bool(ok) and len(t) == 1 and t[0]['state'] == 'done' and t[0]['brief'].startswith("What I'm building: a skill"), pg.save_log)
    n = len(pg.save_log); pg.js("dispatchEvent(new Event('pagehide'))"); pg.js(HIDE, True); p.wait_for_timeout(900)
    check("nothing more is sent once Andy's copy is up to date", len(pg.save_log) == n, pg.save_log)

print('\nFAILED: ' + ', '.join(fails) if fails else '\nALL PASSED')
sys.exit(1 if fails else 0)
