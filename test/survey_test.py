"""The two-question survey page: each step, what is saved and when, the email link, a phone."""
import sys
from harness import Page, ORIGIN, SITE, TALKS_KEY as KEY
fails = []
def check(name, ok, detail=''):
    print(('  ok   ' if ok else '  FAIL ') + name + (('  -> ' + str(detail)[:400]) if detail and not ok else ''))
    if not ok: fails.append(name)
Q1 = 'Based on your experience with the Thriftly AI enablement, how likely are you to recommend it to a friend?'

print('1. on a computer, from a plain link')
with Page('/nps/answer', wrap=False) as pg:
    p = pg.p
    check('question 1 is in Andy\'s words', p.inner_text('#q1') == Q1 and p.inner_text('#count') == 'Question 1 of 2', p.inner_text('#q1'))
    check('eleven numbers, 0 to 10, in one row', [b.strip() for b in p.locator('#scale button').all_inner_texts()] == [str(n) for n in range(11)] and len({round(b['y']) for b in p.evaluate("[...document.querySelectorAll('#scale button')].map(b => b.getBoundingClientRect())")}) == 1)
    check('the ends are named, and it says comments show without a name', ' '.join(p.inner_text('#step1 .hint').split()) == '0 is not likely. 10 is extremely likely.' and p.inner_text('#anon') == 'Your comment shows on the shared results page without your name.')
    check('Andy\'s photo and name are on it', pg.js("document.querySelector('.whois img').naturalWidth > 0") and p.inner_text('.whois b') == 'Andy Downard')
    check('one of two progress marks is filled', pg.js("document.querySelectorAll('.steps i.on').length") == 1 and pg.js("document.querySelectorAll('.steps i').length") == 2)
    check('only question 1 shows', pg.vis('#step1') and not pg.vis('#step2') and not pg.vis('#step3') and pg.answers() == [])
    p.click('#scale button >> nth=9'); ok = pg.wait(lambda: len(pg.answers()) == 1, 5)
    a = pg.answers()
    check('a tap saves the number right away', bool(ok) and a[0]['score'] == 9 and a[0]['why'] == '', a)
    check('question 2 names the number', pg.vis('#step2') and not pg.vis('#step1') and p.inner_text('#q2') == 'Tell me why you chose 9.' and p.inner_text('#count') == 'Question 2 of 2', p.inner_text('#q2'))
    check('focus moves to question 2 for screen readers', pg.js("document.activeElement.id") == 'q2')
    p.click('#back'); check('Change my number goes back, with 9 marked', pg.vis('#step1') and p.get_attribute('#scale button >> nth=9', 'aria-pressed') == 'true' and p.get_attribute('#scale button >> nth=3', 'aria-pressed') == 'false')
    p.click('#scale button >> nth=8'); pg.wait(lambda: pg.answers()[0]['score'] == 8, 5)
    check('a new number updates the same answer', len(pg.answers()) == 1 and pg.answers()[0]['score'] == 8 and p.inner_text('#q2') == 'Tell me why you chose 8.', pg.answers())
    p.fill('#why', '  It showed me I can build this myself. <b>Really</b>.  '); pg.save_fail = 1; p.click('#send'); p.wait_for_timeout(600)
    check('a failed send says so and keeps the words', pg.vis('#err') and p.inner_text('#err') == "That didn't send. Check your connection and press Send again." and pg.vis('#step2') and 'build this myself' in p.input_value('#why') and p.is_enabled('#send'), p.inner_text('#err'))
    p.click('#send'); ok = pg.wait(lambda: pg.vis('#step3'), 5); a = pg.answers()
    check('Send saves the comment and says thank you', bool(ok) and len(a) == 1 and a[0]['score'] == 8 and a[0]['why'] == 'It showed me I can build this myself. <b>Really</b>.' and p.inner_text('#q3') == 'Thank you.' and p.inner_text('#count') == 'Done' and not pg.vis('#anon'), a)
    first = a[0]['id']
    check('the thank you has one main button, to the shared results', p.get_attribute('#step3 a.btn', 'href') == '/nps' and p.inner_text('#step3 a.btn') == 'See all responses' and p.locator('#step3 .btn').count() == 1)
    check('both progress marks are filled at the end', pg.js("document.querySelectorAll('.steps i.on').length") == 2)
    p.reload(); p.wait_for_timeout(400)
    check('coming back later shows the thank you', pg.vis('#step3') and not pg.vis('#step1'))
    p.click('#again'); check('Change my answers starts at question 1 with the number marked', pg.vis('#step1') and p.get_attribute('#scale button >> nth=8', 'aria-pressed') == 'true')
    p.click('#scale button >> nth=10'); p.wait_for_timeout(500); check('and keeps the earlier comment to edit', p.input_value('#why').startswith('It showed me'))
    p.click('#send'); pg.wait(lambda: pg.vis('#step3'), 5); a = pg.answers()
    check('still one answer, under the same id', len(a) == 1 and a[0]['id'] == first and a[0]['score'] == 10, a)
    other = pg.ctx.new_page(); other.route(ORIGIN + '/**', lambda r: r.fulfill(status=200, content_type='text/html', body=open(SITE + '/nps.html').read()) if r.request.url.endswith('/nps?s=3') else r.continue_())
    other.goto(ORIGIN + '/nps?s=3'); other.wait_for_timeout(500)
    check("the next person on the same computer sees none of the first person's answer", other.inner_text('#q2') == 'Tell me why you chose 3.' and other.input_value('#why') == '' and other.evaluate("JSON.parse(sessionStorage.getItem('gos-nps')).id") != first, other.input_value('#why'))
    other.close()
    check('no page errors', [c for c in pg.console if 'PAGEERROR' in c or (c.startswith('error') and '503' not in c and 'save 503' not in c)] == [], pg.console)

print('2. from a number tapped in the email')
with Page('/nps?s=7', wrap=False) as pg:
    p = pg.p; p.wait_for_timeout(1500)
    check('the page opens on question 2 with that number', pg.vis('#step2') and p.inner_text('#q2') == 'Tell me why you chose 7.')
    check('a page opened from the email does not animate, so nothing moves under a still mouse', pg.js("document.querySelectorAll('.moved').length") == 0)
    check('opening the link saves nothing, so a mail scanner never counts', pg.answers() == [] and pg.save_log == [], pg.save_log)
    p.click('#why'); ok = pg.wait(lambda: len(pg.answers()) == 1, 5)
    check('the first tap by a person saves the number', bool(ok) and pg.answers()[0]['score'] == 7 and pg.answers()[0]['why'] == '', pg.answers())
    p.click('#send'); ok = pg.wait(lambda: pg.vis('#step3'), 5)
    check('Send with no comment still works', bool(ok) and len(pg.answers()) == 1 and pg.answers()[0]['score'] == 7)
    p.goto(ORIGIN + '/nps?s=2'); p.wait_for_timeout(500)
    check('tapping another number in the email later reopens question 2', pg.vis('#step2') and p.inner_text('#q2') == 'Tell me why you chose 2.')
    p.keyboard.press('Tab'); pg.wait(lambda: pg.answers()[0]['score'] == 2, 5)
    check('and a key press counts as the person too', len(pg.answers()) == 1 and pg.answers()[0]['score'] == 2, pg.answers())
with Page('/nps?s=5', wrap=False) as pg:
    p = pg.p; p.wait_for_timeout(600); p.mouse.move(200, 200); p.mouse.move(260, 240); ok = pg.wait(lambda: len(pg.answers()) == 1, 5)
    check('moving the mouse counts as the person, so a number tapped in the email is not lost on a computer', bool(ok) and pg.answers()[0]['score'] == 5, pg.answers())
for bad in ('11', '-1', '9.5', 'x', ''):
    with Page('/nps?s=' + bad, wrap=False) as pg:
        check(f'a bad number in the link ({bad or "empty"}) shows question 1', pg.vis('#step1') and not pg.vis('#step2') and pg.answers() == [])

print('3. on a phone')
with Page('/nps/answer', wrap=False, mobile=True, viewport={'width': 375, 'height': 553}) as pg:
    p = pg.p
    boxes = p.evaluate("[...document.querySelectorAll('#scale button')].map(b => { const r = b.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), Math.round(r.y)]; })")
    check('one row of numbers on a phone, each at least 44 tall and 24 wide', len({b[2] for b in boxes}) == 1 and min(b[0] for b in boxes) >= 24 and min(b[1] for b in boxes) >= 44, boxes)
    w = pg.js('document.documentElement.scrollWidth'); check('no sideways scroll', w <= 375, w)
    check('the question and every number fit on the first screen', pg.js("document.querySelector('#scale button:last-child').getBoundingClientRect().bottom <= innerHeight"), pg.js("document.querySelector('#scale button:last-child').getBoundingClientRect().bottom"))
    p.tap('#scale button >> nth=6'); pg.wait(lambda: len(pg.answers()) == 1, 5)
    check('Send is on screen on question 2', pg.js("(() => { const r = document.getElementById('send').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })()"))

import hmac as _h, hashlib as _hl, base64 as _b
_tk = _b.urlsafe_b64encode(b'pat@goodwill.example').decode().rstrip('=') + '.' + _h.new(KEY.encode(), b'nps:pat@goodwill.example', _hl.sha256).hexdigest()[:20]
with Page('/nps?t=' + _tk + '&s=8', wrap=False) as pg:
    p = pg.p; p.wait_for_timeout(600)
    check('a personal link says Andy sees the name', 'Andy sees your name' in p.inner_text('#anon'))
    p.mouse.move(40, 40); p.mouse.move(80, 90); p.wait_for_timeout(800)
    p.fill('#why', 'Personal link works.'); p.click('#send'); p.wait_for_timeout(800)
    import json as _j, os as _o
    d = _o.path.join(pg.data, 'nps'); saved = [_j.load(open(_o.path.join(d, n))) for n in _o.listdir(d) if n.endswith('.json')]
    check('a personal link answer is saved under that email', 'Thank you' in p.inner_text('#q3') and len(saved) == 1 and saved[0].get('email') == 'pat@goodwill.example' and saved[0]['why'] == 'Personal link works.', saved)

_nt = _b.urlsafe_b64encode(b'sam@goodwill.example').decode().rstrip('=') + '.' + _b.urlsafe_b64encode(b'Sam Lee').decode().rstrip('=') + '.' + _h.new(KEY.encode(), b'nps:sam@goodwill.example\nSam Lee', _hl.sha256).hexdigest()[:20]
with Page('/nps?t=' + _nt + '&s=10', wrap=False) as pg:
    p = pg.p; p.wait_for_timeout(1200)
    check('a link with a name says the name will show', p.inner_text('#anon') == 'Your name shows with your response on the shared results page.', p.inner_text('#anon'))
    d = _o.path.join(pg.data, 'nps')
    check('opening a named link saves nothing', not _o.path.isdir(d) or _o.listdir(d) == [])
    p.fill('#why', 'Named link works.'); p.click('#send'); pg.wait(lambda: pg.vis('#step3'), 5)
    saved = [_j.load(open(_o.path.join(d, n))) for n in _o.listdir(d) if n.endswith('.json')]
    check('a named link answer is saved with the name and email', len(saved) == 1 and saved[0].get('name') == 'Sam Lee' and saved[0].get('email') == 'sam@goodwill.example' and saved[0]['score'] == 10, saved)
    check('the chosen number wears its group color', pg.js("document.getElementById('n').className") == 'pro')
with Page('/nps/answer', wrap=False) as pg:
    check('the eleven numbers are tinted by group', pg.js("[...document.querySelectorAll('#scale button')].map(b => b.className).join(' ')") == ' '.join(['det'] * 7 + ['pas'] * 2 + ['pro'] * 2))
    pg.p.mouse.move(300, 300); pg.p.wait_for_timeout(200)

print('\nFAILED: ' + ', '.join(fails) if fails else '\nALL PASSED')
sys.exit(1 if fails else 0)
