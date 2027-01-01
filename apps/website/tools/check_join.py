import os, sys, json, re, copy, threading
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
WEBSITE = os.path.dirname(HERE)
DIST = os.path.join(WEBSITE, 'dist')
OUT = os.environ.get('JOIN_CHECK_OUT') or (sys.argv[1] if len(sys.argv) > 1 else os.path.join(WEBSITE, 'join-shots'))
os.makedirs(OUT, exist_ok=True)
ERRORS = []

PHONE_UA = ('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 '
            '(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1')

def join_csp():
    src = open(os.path.join(WEBSITE, 'worker.mjs'), encoding='utf8').read()
    m = re.search(r'const JOIN_CSP =\s*([\s\S]*?);', src)
    parts = re.findall(r'"([^"]+)"', m.group(1))
    return ''.join(parts)

def global_csp():
    txt = open(os.path.join(DIST, '_headers'), encoding='utf8').read()
    m = re.search(r'Content-Security-Policy:\s*(.+)', txt)
    return m.group(1).strip() if m else ''

JCSP = join_csp()
GCSP = global_csp()
MIME = {'.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
        '.mjs': 'text/javascript; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.ico': 'image/x-icon',
        '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.json': 'application/json',
        '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml'}

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass
    def _send_file(self, path, csp):
        if not os.path.isfile(path):
            self.send_response(404); self.end_headers(); self.wfile.write(b'Not found'); return
        ext = os.path.splitext(path)[1].lower()
        self.send_response(200)
        self.send_header('Content-Type', MIME.get(ext, 'application/octet-stream'))
        if csp:
            self.send_header('Content-Security-Policy', csp)
        self.send_header('Content-Length', str(os.path.getsize(path)))
        self.end_headers()
        if self.command != 'HEAD':
            with open(path, 'rb') as f:
                self.wfile.write(f.read())
    def do_GET(self):
        self._handle()
    def do_HEAD(self):
        self._handle()
    def _handle(self):
        raw = self.path.split('?')[0].split('#')[0]
        if re.fullmatch(r'/j/[A-Za-z0-9]{6,16}', raw):
            self._send_file(os.path.join(DIST, 'join.html'), JCSP)
            return
        rel = raw.lstrip('/')
        self._send_file(os.path.join(DIST, rel), GCSP)

TEXTS = {
    'en': dict(store='Corner Coffee', queue='Morning line', name='Layan Ahmed', subs=['Seating', 'Car'], caller='Counter 2',
               take='Take a number', ahead='3 people ahead of you', code='RB7K42'),
    'ar': dict(store='قهوة الركن', queue='طابور الصباح', name='ليان أحمد', subs=['الجلسات', 'السيارة'], caller='الشباك 2',
               take='خذ رقمًا', ahead='3 أشخاص أمامك', code='RB7K42'),
}

def bodies(loc, status):
    x = TEXTS[loc]
    sub1 = {'id': 'sq1', 'queueId': 'q1', 'name': x['subs'][0], 'code': 'SUB111', 'capacity': None,
            'manualRelease': False, 'availability': 'open', 'effectiveAvailability': 'open', 'activeCount': 2, 'createdAtMs': 1}
    sub2 = dict(sub1, id='sq2', name=x['subs'][1], code='SUB222')
    queue = {'id': 'q1', 'name': x['queue'], 'code': 'RB7K42', 'status': 'open', 'capacity': None, 'version': 7,
             'nowServingSeq': 42, 'createdAtMs': 1700000000000, 'subQueuePickerEnabled': True, 'waitingCount': 3}
    store = {'id': 's1', 'displayName': x['store'], 'specialty': 'cafe_bakery', 'locale': loc, 'currency': 'SAR',
             'openingHours': '08:00 - 22:00', 'queueMode': 'standard', 'subQueuePickerEnabled': True,
             'allowGuestOrders': False, 'allowJoinWithoutOrdering': True}
    lookup = {'queue': queue, 'store': store, 'matchedSubQueue': None, 'subQueuePickerEnabled': True,
              'availableSubQueues': [sub1, sub2]}
    # local time 10:24 for the joined row
    import datetime
    joined = int(datetime.datetime.now().replace(hour=10, minute=24, second=0, microsecond=0).timestamp() * 1000)
    now = int(datetime.datetime.now().timestamp() * 1000)
    def ticket(st, **kw):
        t = {'id': 'tk_test1', 'queueId': 'q1', 'subQueueId': 'sq1', 'ticketSeq': 45, 'eventSeq': 3, 'code': '#045',
             'status': st, 'guestName': x['name'], 'locale': loc, 'calledByIdentity': None, 'orderTotalMinor': 0,
             'sortOrder': 45, 'createdAtMs': joined, 'calledAtMs': None, 'enRouteAtMs': None,
             'completedAtMs': None, 'cancelledAtMs': None}
        t.update(kw)
        return t
    def state(tk, ahead=3):
        return {'ticket': tk, 'queue': queue, 'store': store, 'subQueue': sub1, 'availableSubQueues': [sub2],
                'subQueuePickerEnabled': True, 'aheadCount': ahead, 'ticketToken': 'tok-0'}
    return {
        'lookup': lookup,
        'waiting': state(ticket('waiting')),
        'called': state(ticket('called', eventSeq=4, calledAtMs=now, calledByIdentity=x['caller']), ahead=0),
        'enroute': state(ticket('en_route', eventSeq=5, calledAtMs=now, enRouteAtMs=now, calledByIdentity=x['caller']), ahead=0),
        'completed': state(ticket('completed', eventSeq=6, calledAtMs=now, completedAtMs=now), ahead=0),
        'cancelled': state(ticket('cancelled', eventSeq=6, cancelledAtMs=now), ahead=0),
        'now': now,
    }

class Scenario:
    def __init__(self, loc):
        self.loc = loc
        self.b = bodies(loc, 'waiting')
        self.lookup = (200, copy.deepcopy(self.b['lookup']))
        self.join = None            # (status, body) override; None -> current waiting state
        self.state = (200, copy.deepcopy(self.b['waiting']))
        self.enroute = (200, copy.deepcopy(self.b['enroute']))
        self.cancel = (200, copy.deepcopy(self.b['cancelled']))
        self.key = 'B' + 'A' * 86
        self.abort_lookup = False
        self.log = []
        self.tokens = []
    def set_state(self, name):
        self.state = (200, copy.deepcopy(self.b[name]))

def install(page, scen, base):
    def fulfill(route, status, body):
        route.fulfill(status=status, content_type='application/json', body=json.dumps(body, ensure_ascii=False))
    def handler(route):
        req = route.request
        url = req.url
        scen.log.append((req.method, url.split('/api/')[-1] if '/api/' in url else url))
        tail = url.split('?')[0]
        try:
            if tail.endswith('/public/queues/lookup'):
                if scen.abort_lookup:
                    route.abort('connectionrefused'); return
                fulfill(route, scen.lookup[0], scen.lookup[1]); return
            if tail.endswith('/public/queues/join'):
                st, bd = scen.join if scen.join else (201, copy.deepcopy(scen.b['waiting']))
                fulfill(route, st, bd); return
            if tail.endswith('/public/web-push-key'):
                fulfill(route, 200, {'publicKey': scen.key}); return
            if tail.endswith('/state'):
                st, bd = scen.state
                bd = copy.deepcopy(bd)
                if st == 200:
                    scen.tokens.append(req.headers.get('authorization', ''))
                    bd['ticketToken'] = f'tok-{len(scen.tokens)}'
                fulfill(route, st, bd); return
            if tail.endswith('/en-route'):
                fulfill(route, scen.enroute[0], copy.deepcopy(scen.enroute[1])); return
            if tail.endswith('/cancel'):
                fulfill(route, scen.cancel[0], copy.deepcopy(scen.cancel[1])); return
            if tail.endswith('/web-push'):
                fulfill(route, 200, {'subscribed': req.method == 'PUT'}); return
            fulfill(route, 404, {'error': 'not found'})
        except Exception as e:
            ERRORS.append(f'fake api handler: {e}')
    def stream_handler(route):
        req = route.request
        scen.log.append(('STREAM', req.headers.get('authorization', '')))
        cors = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Accept',
                'Access-Control-Allow-Methods': 'GET, OPTIONS'}
        if req.method == 'OPTIONS':
            route.fulfill(status=204, headers=cors, body='')
            return
        frame = 'data: {"type":"ticket_called","queueId":"q1","ticketId":"tk_test1","version":11,"eventSeq":4}\n\n'
        route.fulfill(status=200, content_type='text/event-stream', headers=cors, body=frame)
    page.route('**/api/**', handler)
    page.route('**/v2/stream/**', stream_handler)

def attach(page, base, tag):
    def on_console(msg):
        t = msg.text or ''
        if 'Content Security Policy' in t or 'Refused to' in t:
            ERRORS.append(f'{tag}: CSP/console: {t[:180]}')
    def on_pageerror(e):
        ERRORS.append(f'{tag}: pageerror {str(e)[:180]}')
    def on_failed(req):
        if req.url.startswith(base) and '/api/' not in req.url:
            ERRORS.append(f'{tag}: failed local request {req.url[:140]} ({req.failure})')
    page.on('console', on_console)
    page.on('pageerror', on_pageerror)
    page.on('requestfailed', on_failed)

def overflow(page, tag):
    w = page.evaluate('() => ({sw: document.documentElement.scrollWidth, iw: innerWidth})')
    if w['sw'] > w['iw'] + 1:
        ERRORS.append(f'{tag}: horizontal overflow {w}')

def shot(page, name):
    page.screenshot(path=os.path.join(OUT, name))

def visible(page, selector, tag, timeout=15000):
    try:
        page.locator(selector).first.wait_for(state='visible', timeout=timeout)
        return True
    except Exception:
        ERRORS.append(f'{tag}: not visible: {selector}')
        return False

def body_text(page):
    return page.evaluate("() => document.body.innerText")

def run_flow(browser, base, loc, width, height):
    tag = f'{loc}@{width}'
    x = TEXTS[loc]
    scen = Scenario(loc)
    ctx = browser.new_context(viewport={'width': width, 'height': height}, locale='ar-EG' if loc == 'ar' else 'en-US',
                              user_agent=PHONE_UA, has_touch=True, is_mobile=True)
    page = ctx.new_page()
    attach(page, base, tag)
    install(page, scen, base)
    page.goto(base + '/j/RB7K42', wait_until='load')
    if not visible(page, 'text=' + x['queue'], tag):
        ctx.close(); return
    shot(page, f'{loc}-{width}-join.png')
    overflow(page, tag + ' join')
    page.locator('#guest-name').fill(x['name'])
    page.locator('.jf .bt.p').click()
    if not visible(page, '.pst .hrd', tag):
        ctx.close(); return
    t = body_text(page)
    for need in [x['ahead'], x['name'], '045', '042']:
        if need not in t:
            ERRORS.append(f'{tag}: waiting missing "{need}"')
    shot(page, f'{loc}-{width}-waiting.png')
    overflow(page, tag + ' waiting')

    # iPhone steps sheet (393 only): hash handoff, then a fresh load from the hash
    saved_hash = None
    if width == 393:
        page.locator('.cta .bt.p').click()
        if visible(page, '.sheet .rws2', tag + ' ios sheet'):
            shot(page, f'{loc}-{width}-ios-sheet.png')
            saved_hash = page.evaluate('() => location.hash')
            if 'ticket=' not in saved_hash:
                ERRORS.append(f'{tag}: ios sheet did not put the ticket in the address: {saved_hash}')
            page.locator('.sheet .bt.p').click()
            page.wait_for_timeout(200)
            page.goto(base + '/j/RB7K42' + saved_hash, wait_until='load')
            page.reload(wait_until='load')  # a Home Screen launch is a fresh load, not a same-page hash change
            if not visible(page, '.pst .hrd', tag + ' hash reload'):
                ctx.close(); return
            h2 = page.evaluate('() => location.hash')
            if h2:
                ERRORS.append(f'{tag}: hash not removed after handoff: {h2}')

    # reload keeps the same ticket
    page.reload(wait_until='load')
    if not visible(page, '.pst .hrd', tag + ' reload'):
        ctx.close(); return

    # turn: stream event drives a state re-read
    scen.set_state('called')
    if visible(page, '.trn', tag + ' turn', timeout=20000):
        shot(page, f'{loc}-{width}-turn.png')
        overflow(page, tag + ' turn')
        page.locator('.tx .bt.p').click()
        if not visible(page, '.pst', tag + ' en-route'):
            ctx.close(); return
        shot(page, f'{loc}-{width}-enroute.png')

    # ended
    scen.set_state('completed')
    page.evaluate("() => document.dispatchEvent(new Event('visibilitychange'))")
    if visible(page, '.endwrap', tag + ' ended'):
        shot(page, f'{loc}-{width}-ended.png')
        overflow(page, tag + ' ended')
        page.locator('.msgbox .bt.p').click()  # take a new number
        if not visible(page, '#guest-name', tag + ' new number'):
            ctx.close(); return
    ctx.close()

def run_error(browser, base, loc, name, setup, expect_texts):
    tag = f'error-{name}-{loc}'
    scen = Scenario(loc)
    setup(scen)
    ctx = browser.new_context(viewport={'width': 360, 'height': 740}, locale='ar-EG' if loc == 'ar' else 'en-US',
                              user_agent=PHONE_UA, has_touch=True, is_mobile=True)
    page = ctx.new_page()
    attach(page, base, tag)
    install(page, scen, base)
    page.goto(base + '/j/RB7K42', wait_until='load')
    page.wait_for_timeout(700)
    t = body_text(page)
    for need in expect_texts:
        if need not in t:
            ERRORS.append(f'{tag}: missing "{need}" (page: {t[:160]!r})')
    shot(page, f'{tag}.png')
    overflow(page, tag)
    ctx.close()

def main():
    server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{server.server_address[1]}'
    try:
        pw = sync_playwright().start()
        browser = pw.chromium.launch(channel='msedge')
    except Exception as e:
        print('BROWSER LAUNCH FAIL', e)
        return 1
    try:
        for loc in ['en', 'ar']:
            for w, h in [(320, 640), (360, 740), (393, 852)]:
                run_flow(browser, base, loc, w, h)
        # error states at 360
        en = TEXTS['en']; ar = TEXTS['ar']
        E = {
            'notfound': (lambda s: setattr(s, 'lookup', (404, {'error': 'Queue not found.'})),
                         {'en': ['No queue found for that code.'], 'ar': ['لم يتم العثور على طابور لهذا الرمز.']}),
            'paused': (lambda s: s.lookup[1]['queue'].__setitem__('status', 'paused'),
                       {'en': ['This queue is paused right now.'], 'ar': ['هذا الطابور متوقف مؤقتاً حالياً.']}),
            'closed': (lambda s: s.lookup[1]['queue'].__setitem__('status', 'closed'),
                       {'en': ['This queue is closed.'], 'ar': ['هذا الطابور مغلق.']}),
            'banned': (lambda s: setattr(s, 'join', (403, {'error': 'This device is banned from this queue.'})),
                       {'en': ['This device cannot join this queue.'], 'ar': ['لا يمكن لهذا الجهاز الانضمام إلى هذا الطابور.']}),
            'full': (lambda s: setattr(s, 'join', (409, {'error': 'This queue has reached capacity.'})),
                     {'en': ['This queue has reached capacity.'], 'ar': ['وصل هذا الطابور إلى السعة القصوى.']}),
            'ratelimit': (lambda s: setattr(s, 'join', (429, {'error': 'Too many requests.'})),
                          {'en': ['Too many requests.'], 'ar': ['طلبات كثيرة جدًا.']}),
        }
        for name, (setup, expect) in E.items():
            for loc in ['en', 'ar']:
                if name in ('banned', 'full', 'ratelimit'):
                    # join-attempt errors need a name + tap; handled by a small inline flow below
                    tag = f'error-{name}-{loc}'
                    scen = Scenario(loc)
                    setup(scen)
                    ctx = browser.new_context(viewport={'width': 360, 'height': 740}, locale='ar-EG' if loc == 'ar' else 'en-US',
                                              user_agent=PHONE_UA, has_touch=True, is_mobile=True)
                    page = ctx.new_page(); attach(page, base, tag); install(page, scen, base)
                    page.goto(base + '/j/RB7K42', wait_until='load')
                    if visible(page, '#guest-name', tag):
                        page.locator('.jf .bt.p').click()
                        page.wait_for_timeout(900)
                        t = body_text(page)
                        for need in expect[loc]:
                            if need not in t:
                                ERRORS.append(f'{tag}: missing "{need}"')
                        shot(page, f'{tag}.png')
                    ctx.close()
                else:
                    run_error(browser, base, loc, name, setup, expect[loc])
        # network failure on lookup
        for loc in ['en', 'ar']:
            def net(s):
                s.abort_lookup = True
            run_error(browser, base, loc, 'network', net,
                      ['No connection. Check your internet and try again.'] if loc == 'en' else ['لا يوجد اتصال.'])
    finally:
        try: browser.close()
        except Exception: pass
        try: pw.stop()
        except Exception: pass
        server.shutdown()
    if ERRORS:
        print(f'JOIN BROWSER FAIL ({len(ERRORS)}) screenshots in {OUT}')
        for e in list(dict.fromkeys(ERRORS))[:40]:
            print('  -', e)
        return 1
    print(f'JOIN BROWSER PASS screenshots in {OUT}')
    return 0

sys.exit(main())
