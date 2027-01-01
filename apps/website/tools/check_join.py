import os, sys, json, re, copy, threading, base64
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
    'en': dict(store='Corner Coffee', queue='Morning line', name='Layan Ahmed', subs=['Seating', 'Car'], caller='Counter 2', caller2='Counter 9',
               take='Take a number', ahead='3 people ahead of you', ahead5='5 people ahead of you', pushon='Notifications on', code='RB7K42',
               menuJoin='Join Queue', confirmJoin='Confirm & Join', joinWithout='Join queue without ordering', allCat='All', done='Done', noItems='No items here'),
    'ar': dict(store='قهوة الركن', queue='طابور الصباح', name='ليان أحمد', subs=['الجلسات', 'السيارة'], caller='الشباك 2', caller2='الشباك 9',
               take='خذ رقمًا', ahead='3 أشخاص أمامك', ahead5='5 أشخاص أمامك', pushon='الإشعارات مفعّلة', code='RB7K42',
               menuJoin='انضمام للطابور', confirmJoin='تأكيد وانضمام', joinWithout='الانضمام للطابور بدون طلب', allCat='الكل', done='تم', noItems='لا توجد أصناف هنا'),
    'de': dict(store='Eck Café', queue='Morgenschlange', name='Layan Ahmed', subs=['Sitzen', 'Auto'], caller='Schalter 2', caller2='Schalter 9',
               take='Nummer ziehen', ahead='3 Personen vor dir', ahead5='5 Personen vor dir', pushon='Benachrichtigungen aktiviert', code='RB7K42'),
    'fr': dict(store='Café du Coin', queue='File du matin', name='Layan Ahmed', subs=['Assis', 'Voiture'], caller='Comptoir 2', caller2='Comptoir 9',
               take='Prendre un numéro', ahead='3 personnes devant vous', ahead5='5 personnes devant vous', pushon='Notifications activées', code='RB7K42'),
}
LOCALE_TAGS = {'en': 'en-US', 'ar': 'ar-EG', 'de': 'de-DE', 'fr': 'fr-FR'}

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
        'called2': state(ticket('called', eventSeq=7, calledAtMs=now + 60000, calledByIdentity=x['caller2']), ahead=0),
        'enroute': state(ticket('en_route', eventSeq=8, calledAtMs=now, enRouteAtMs=now, calledByIdentity=x['caller']), ahead=0),
        'completed': state(ticket('completed', eventSeq=10, calledAtMs=now, completedAtMs=now), ahead=0),
        'cancelled': state(ticket('cancelled', eventSeq=10, cancelledAtMs=now), ahead=0),
        'now': now,
    }

def catalog_body(loc):
    cats = [{'id': f'c{i+1}', 'name': f'Category {i+1}' if loc == 'en' else f'قسم {i+1}', 'sortOrder': i, 'itemCount': 8} for i in range(8)]
    items = []
    for i in range(60):
        n = i + 1
        items.append({'id': f'it{n}', 'categoryId': f'c{(i % 8) + 1}', 'name': f'Product {n}', 'description': '',
                      'price': 2.5, 'trackStock': False, 'stock': None, 'isAvailable': True, 'variants': [],
                      'imagePath': None, 'foodArt': None, 'sortOrder': n})
    items[0].update(name='Latte', price=4.5, variants=[
        {'id': 'v_sm', 'label': 'Small', 'price': 4.5}, {'id': 'v_lg', 'label': 'Large', 'price': 6.25},
        {'id': 'v_rg', 'label': 'Regular', 'price': 0}])
    items[1].update(name='Croissant', price=2.5)
    items[2].update(name='Sold Out Bun', trackStock=True, stock=0)
    items[3].update(name='A very long product name that keeps going and going to test wrapping on small screens',
                    price=12.0, imagePath='/v1/images/op1/img1')
    items[4].update(name='Mystery Box', price=7.0, imagePath='https://evil.example/x.jpg')
    return {'operatorId': 'op1', 'categories': cats, 'items': items}

WEBP_1PX = base64.b64decode('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA')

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
        self.catalog = (200, catalog_body(loc))
        self.join_bodies = []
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
            if tail.endswith('/catalog'):
                fulfill(route, scen.catalog[0], scen.catalog[1]); return
            if tail.endswith('/public/queues/join'):
                try:
                    jb = req.post_data_json or {}
                except Exception:
                    jb = {}
                scen.join_bodies.append(jb)
                if scen.join:
                    st, bd = scen.join
                else:
                    st, bd = 201, copy.deepcopy(scen.b['waiting'])
                    oi = jb.get('orderItems') or []
                    if oi:
                        cat = {it['id']: it for it in scen.catalog[1].get('items', [])}
                        lines, total = [], 0
                        for l in oi:
                            it = cat.get(l['itemId'], {})
                            v = next((y for y in it.get('variants', []) if y['id'] == l.get('variantId')), None)
                            unit = v['price'] if v and v['price'] > 0 else it.get('price', 0)
                            minor = int(round(unit * 100))
                            lines.append({'itemId': l['itemId'], 'variantId': l.get('variantId'), 'variantLabel': v['label'] if v else None,
                                          'name': it.get('name', ''), 'foodArt': None, 'imagePath': None, 'qty': l['qty'],
                                          'unitPriceMinor': minor, 'lineTotalMinor': minor * l['qty']})
                            total += minor * l['qty']
                        bd['ticket']['orderItems'] = lines
                        bd['ticket']['orderTotalMinor'] = total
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
    def img_handler(route):
        lib = next((os.path.join(DIST, 'assets/library', n) for n in sorted(os.listdir(os.path.join(DIST, 'assets/library'))) if n.startswith('c_')), None)
        body = open(lib, 'rb').read() if lib else WEBP_1PX
        route.fulfill(status=200, content_type='image/webp', body=body)
    page.route('**/api/**', handler)
    page.route('**/v2/stream/**', stream_handler)
    page.route('**/v1/images/**', img_handler)

def attach(page, base, tag):
    def on_console(msg):
        t = msg.text or ''
        if 'Content Security Policy' in t or 'Refused to' in t:
            ERRORS.append(f'{tag}: CSP/console: {t[:180]}')
    def on_pageerror(e):
        ERRORS.append(f'{tag}: pageerror {str(e)[:180]}')
    def on_failed(req):
        # A picture still loading when the page moves on is aborted by the browser, not missing.
        if req.url.startswith(base) and '/api/' not in req.url and 'ERR_ABORTED' not in str(req.failure):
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
    ctx = browser.new_context(viewport={'width': width, 'height': height}, locale=LOCALE_TAGS[loc],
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

    # sound switch must not resurrect the first render's count
    ahead5 = copy.deepcopy(scen.b['waiting'])
    ahead5['aheadCount'] = 5
    scen.state = (200, ahead5)
    page.evaluate("() => document.dispatchEvent(new Event('visibilitychange'))")
    page.wait_for_timeout(600)
    page.locator('.swrow').click()
    page.wait_for_timeout(300)
    if x['ahead5'] not in body_text(page):
        ERRORS.append(f'{tag}: sound switch brought back an old count (missing "{x["ahead5"]}")')
    page.locator('.swrow').click()  # back on
    scen.set_state('waiting')
    page.evaluate("() => document.dispatchEvent(new Event('visibilitychange'))")
    page.wait_for_timeout(500)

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
            if page.evaluate('() => location.hash') != saved_hash:
                ERRORS.append(f'{tag}: closing the steps removed the ticket from the address before "Add to Home Screen"')
            page.goto(base + '/j/RB7K42' + saved_hash, wait_until='load')
            page.reload(wait_until='load')  # a Home Screen launch is a fresh load, not a same-page hash change
            if not visible(page, '.pst .hrd', tag + ' hash reload'):
                ctx.close(); return
            h2 = page.evaluate('() => location.hash')
            if h2:
                ERRORS.append(f'{tag}: hash not removed after handoff: {h2}')
            # the icon is opened again later: a newer ticket in its storage must win over the old address
            page.goto(base + '/support', wait_until='load')  # away from the live page, which writes its own ticket
            page.evaluate("() => { const k = 'qalart.web.ticket.v1'; const o = JSON.parse(localStorage.getItem(k)); o.ticketId = 'tk_newer'; localStorage.setItem(k, JSON.stringify(o)); }")
            page.goto(base + '/j/RB7K42' + saved_hash, wait_until='load')
            page.wait_for_timeout(500)
            if not any('tk_newer/state' in u for m, u in scen.log):
                ERRORS.append(f'{tag}: the old address of the icon replaced a newer ticket')

    # reload keeps the same ticket
    page.reload(wait_until='load')
    if not visible(page, '.pst .hrd', tag + ' reload'):
        ctx.close(); return

    # turn: stream event drives a state re-read
    scen.set_state('called')
    if visible(page, '.trn', tag + ' turn', timeout=20000):
        shot(page, f'{loc}-{width}-turn.png')
        overflow(page, tag + ' turn')
        # recall while the turn screen is open: the new caller must show
        scen.set_state('called2')
        page.evaluate("() => document.dispatchEvent(new Event('visibilitychange'))")
        try:
            page.wait_for_function("(txt) => document.querySelector('.tx h2')?.textContent === txt", arg=x['caller2'], timeout=8000)
        except Exception:
            ERRORS.append(f'{tag}: recall did not update the caller on the turn screen')
        page.locator('.tx .bt.p').click()
        if not visible(page, '.pst', tag + ' en-route'):
            ctx.close(); return
        enroute_cta_hidden = page.evaluate("() => document.querySelector('.cta')?.hidden === true")
        if not enroute_cta_hidden:
            ERRORS.append(f'{tag}: en route must hide the notify button')
        shot(page, f'{loc}-{width}-enroute.png')
        # back to waiting: the notify button comes back (the server counts every change up)
        scen.set_state('waiting')
        scen.state[1]['ticket']['eventSeq'] = 9
        page.evaluate("() => document.dispatchEvent(new Event('visibilitychange'))")
        page.wait_for_timeout(700)
        cta_back = page.evaluate("() => document.querySelector('.cta')?.hidden === false && document.querySelectorAll('.cta button').length === 1")
        if not cta_back:
            ERRORS.append(f'{tag}: notify button did not come back on waiting')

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

def join_once(browser, base, loc, tag, width=360, height=740, init_script=None):
    scen = Scenario(loc)
    ctx = browser.new_context(viewport={'width': width, 'height': height}, locale=LOCALE_TAGS[loc],
                              user_agent=PHONE_UA, has_touch=True, is_mobile=True)
    if init_script:
        ctx.add_init_script(init_script)
    page = ctx.new_page()
    attach(page, base, tag)
    install(page, scen, base)
    page.goto(base + '/j/RB7K42', wait_until='load')
    if not visible(page, '#guest-name', tag):
        ctx.close(); return ctx, page, scen, False
    page.locator('.jf .bt.p').click()
    if not visible(page, '.pst .hrd', tag + ' joined'):
        ctx.close(); return ctx, page, scen, False
    return ctx, page, scen, True

def run_notfound_button(browser, base, loc):
    tag = f'notfound-button-{loc}'
    ctx, page, scen, ok = join_once(browser, base, loc, tag)
    if not ok:
        return
    scen.state = (404, {'error': 'Ticket not found.'})
    page.evaluate("() => document.dispatchEvent(new Event('visibilitychange'))")
    if visible(page, '.endwrap', tag):
        if not page.locator('.msgbox .bt.p').is_visible():
            ERRORS.append(f'{tag}: notfound ended screen has no new-number button')
        else:
            page.locator('.msgbox .bt.p').click()
            if not visible(page, '#guest-name', tag + ' back to join'):
                pass
    ctx.close()

def run_unauthorized(browser, base, loc):
    tag = f'unauthorized-{loc}'
    ctx, page, scen, ok = join_once(browser, base, loc, tag)
    if not ok:
        return
    joins_before = sum(1 for m, u in scen.log if m == 'POST' and 'queues/join' in u)
    scen.state = (401, {'error': 'Invalid or expired ticket token.'})
    page.evaluate("() => document.dispatchEvent(new Event('visibilitychange'))")
    if visible(page, '#guest-name', tag + ' join screen'):
        joins_after = sum(1 for m, u in scen.log if m == 'POST' and 'queues/join' in u)
        if joins_after != joins_before:
            ERRORS.append(f'{tag}: 401 sent a silent new join ({joins_before} -> {joins_after})')
        shot(page, f'{tag}.png')
    ctx.close()

FAKE_SW = """(() => {
  // Like the browser's own object: no `keys` property, only toJSON().
  const sub = {endpoint: 'https://push.example/abc', toJSON: () => ({endpoint: 'https://push.example/abc', keys: {p256dh: 'P', auth: 'A'}})};
  const reg = {pushManager: {getSubscription: async () => sub}};
  try { Object.defineProperty(window, 'Notification', {value: {permission: 'granted', requestPermission: async () => 'granted'}, configurable: true}); } catch {}
  if (!('PushManager' in window)) window.PushManager = class PushManager {};
  try { Object.defineProperty(navigator, 'serviceWorker', {value: {getRegistration: async () => reg, register: async () => reg, ready: Promise.resolve(reg)}, configurable: true}); } catch {}
})()"""

def run_push_resubscribe(browser, base, loc):
    tag = f'push-resubscribe-{loc}'
    x = TEXTS[loc]
    ctx, page, scen, ok = join_once(browser, base, loc, tag, init_script=FAKE_SW)
    if not ok:
        return
    page.wait_for_timeout(800)
    puts1 = sum(1 for m, u in scen.log if m == 'PUT' and 'web-push' in u)
    if puts1 < 1:
        ERRORS.append(f'{tag}: existing subscription was not sent for the first ticket')
    if x['pushon'] not in body_text(page):
        ERRORS.append(f'{tag}: push-on notice not shown for the first ticket')
    # finish this ticket, take a new number: the same browser subscription must be sent again
    scen.set_state('completed')
    page.evaluate("() => document.dispatchEvent(new Event('visibilitychange'))")
    if not visible(page, '.msgbox .bt.p', tag + ' ended'):
        ctx.close(); return
    scen.b['waiting']['ticket']['id'] = 'tk_test2'
    scen.state = (200, copy.deepcopy(scen.b['waiting']))
    page.locator('.msgbox .bt.p').click()
    if visible(page, '#guest-name', tag + ' join again'):
        page.locator('.jf .bt.p').click()
        if not visible(page, '.pst .hrd', tag + ' second ticket'):
            ERRORS.append(f'{tag}: second join page text: {body_text(page)[:220]!r} log={scen.log[-6:]}')
        else:
            page.wait_for_timeout(800)
            puts2 = sum(1 for m, u in scen.log if m == 'PUT' and 'web-push' in u)
            if puts2 < 2:
                ERRORS.append(f'{tag}: subscription not sent again for the second ticket (PUTs={puts2})')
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

def menu_page(browser, base, scen, loc, w, h, tag):
    ctx = browser.new_context(viewport={'width': w, 'height': h}, locale=LOCALE_TAGS[loc],
                              user_agent=PHONE_UA, has_touch=True, is_mobile=True)
    page = ctx.new_page()
    attach(page, base, tag)
    install(page, scen, base)
    page.goto(base + '/j/RB7K42', wait_until='load')
    return ctx, page

def open_menu(page, loc, tag):
    x = TEXTS[loc]
    if not visible(page, '#guest-name', tag + ' join'):
        return False
    label = page.locator('.jf .bt.p').inner_text().strip()
    if label != x['menuJoin']:
        ERRORS.append(f'{tag}: join button is "{label}", want "{x["menuJoin"]}"')
    page.locator('#guest-name').fill(x['name'])
    page.locator('.jf .bt.p').click()
    return visible(page, '.mn-grid', tag + ' menu')

def run_menu_flow(browser, base, loc, w, h):
    x = TEXTS[loc]
    tag = f'menu-{loc}-{w}x{h}'
    scen = Scenario(loc)
    scen.lookup[1]['store']['queueMode'] = 'product_menu'
    scen.lookup[1]['store']['allowJoinWithoutOrdering'] = True
    ctx, page = menu_page(browser, base, scen, loc, w, h, tag)
    if not open_menu(page, loc, tag):
        ctx.close(); return
    cards = page.locator('.mn-it-main[data-item-id]').count()
    if cards != 60:
        ERRORS.append(f'{tag}: want 60 product cards, got {cards}')
    chips = page.locator('.mn-chip').count()
    if chips != 9:
        ERRORS.append(f'{tag}: want 9 category chips (All + 8), got {chips}')
    if not page.locator('[data-item-id="it3"]').is_disabled():
        ERRORS.append(f'{tag}: sold-out product is tappable')
    dock_label = page.locator('.mn-dock .bt').inner_text().strip()
    if dock_label != x['joinWithout']:
        ERRORS.append(f'{tag}: empty-tray dock is "{dock_label}", want join-without-ordering')
    up_src = page.locator('[data-item-id="it4"] img').get_attribute('src') or ''
    if not up_src.startswith('https://qalart-22edwadwq134r.quantomatter.uk/v1/images/'):
        ERRORS.append(f'{tag}: uploaded photo src is {up_src[:80]!r}')
    page.wait_for_timeout(300)
    shot(page, f'menu-top-{loc}-{w}.png')
    overflow(page, tag + ' top')
    # no-choice product: tap twice (Croissant 2 x 2.50)
    page.locator('[data-item-id="it2"]').click()
    page.locator('[data-item-id="it2"]').click()
    if page.locator('.mn-it:has(> .mn-it-main[data-item-id="it2"]) .mn-minus').is_visible() is False:
        ERRORS.append(f'{tag}: no-choice product shows no visible minus on its card')
    # a long name with a quantity: never under the picture, price never under the minus; minus takes it away
    page.locator('[data-item-id="it4"]').click()
    page.wait_for_timeout(250)
    shot(page, f'menu-chosen-{loc}-{w}.png')
    hit = page.evaluate("""() => {
        const r = (e) => e.getBoundingClientRect();
        const cross = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
        const out = [];
        for (const c of document.querySelectorAll('.mn-it')) {
            const id = c.querySelector('.mn-it-main').dataset.itemId;
            if (cross(r(c.querySelector('strong')), r(c.querySelector('.mn-pic')))) out.push(id + ' name/picture');
            const m = c.querySelector('.mn-minus');
            if (!m.hidden && cross(r(m), r(c.querySelector('.mny')))) out.push(id + ' minus/price');
        }
        const gap = r(document.querySelector('.mn-chips')).top - r(document.querySelector('.mn-scroll')).top;
        if (gap > 1) out.push('strip above chips ' + gap);
        return out;
    }""")
    if hit:
        ERRORS.append(f'{tag}: {hit[:4]}')
    page.locator('.mn-it:has(> .mn-it-main[data-item-id="it4"]) .mn-minus').click()
    # choice product: sheet, Large x2 + Small x1, browser back closes the sheet to the menu
    page.locator('[data-item-id="it1"]').click()
    if not visible(page, '.mn-sheet', tag + ' sheet'):
        ctx.close(); return
    shot(page, f'menu-sheet-{loc}-{w}.png')
    page.locator('.mn-sheet .rw').nth(1).locator('.stp button').nth(1).click()
    page.locator('.mn-sheet .rw').nth(1).locator('.stp button').nth(1).click()
    page.locator('.mn-sheet .rw').nth(0).locator('.stp button').nth(1).click()
    page.go_back()
    try:
        page.wait_for_selector('.mn-sheet', state='detached', timeout=6000)
    except Exception:
        ERRORS.append(f'{tag}: browser back did not close the choice sheet')
        ctx.close(); return
    if not page.locator('.mn-grid').is_visible():
        ERRORS.append(f'{tag}: browser back from the sheet left the menu')
    # reopen and close with Done
    page.locator('[data-item-id="it1"]').click()
    page.locator('.mn-sheet .bt.p').click()
    try:
        page.wait_for_selector('.mn-sheet', state='detached', timeout=6000)
    except Exception:
        ERRORS.append(f'{tag}: Done did not close the choice sheet')
    total_text = page.locator('.mn-total').inner_text()
    if '22' not in total_text:
        ERRORS.append(f'{tag}: dock total is "{total_text}", want 22')
    # scroll to the end: chips stay visible, last row clears the dock, no sideways scroll
    page.evaluate("() => { const s = document.querySelector('.mn-scroll'); s.scrollTop = s.scrollHeight; }")
    page.wait_for_timeout(300)
    geo = page.evaluate("""() => {
        const c = document.querySelector('.mn-chips').getBoundingClientRect();
        const d = document.querySelector('.mn-dock').getBoundingClientRect();
        const items = [...document.querySelectorAll('.mn-it')];
        const l = items[items.length - 1].getBoundingClientRect();
        const s = document.querySelector('.mn-scroll');
        return {chipsBottom: c.bottom, chipsTop: c.top, dockTop: d.top, dockBottom: d.bottom, lastBottom: l.bottom,
                sw: document.documentElement.scrollWidth, iw: innerWidth, ih: innerHeight, scrollerSw: s.scrollWidth, scrollerCw: s.clientWidth};
    }""")
    if geo['chipsBottom'] > geo['dockTop'] or geo['chipsTop'] > 200:
        ERRORS.append(f'{tag}: category chips not stuck at the top after scrolling {geo}')
    if geo['lastBottom'] > geo['dockTop'] + 1:
        ERRORS.append(f'{tag}: last row hidden by the dock {geo}')
    if geo['dockBottom'] > geo['ih'] + 1 or geo['dockTop'] < 0:
        ERRORS.append(f'{tag}: dock not fixed inside the viewport {geo}')
    if geo['sw'] > geo['iw']:
        ERRORS.append(f'{tag}: horizontal page overflow {geo}')
    shot(page, f'menu-scrolled-{loc}-{w}.png')
    # back arrow -> join screen, name kept; reopening the menu keeps the tray
    page.locator('.mn-back').click()
    if not visible(page, '#guest-name', tag + ' back to join'):
        ctx.close(); return
    if page.locator('#guest-name').input_value() != x['name']:
        ERRORS.append(f'{tag}: name lost after back from the menu')
    page.locator('.jf .bt.p').click()
    if visible(page, '.mn-grid', tag + ' menu again'):
        badge = page.locator('[data-item-id="it2"] .mn-count').inner_text().strip()
        if badge != '2':
            ERRORS.append(f'{tag}: tray lost after back (Croissant badge "{badge}")')
    # failed join: message on the menu page, tray kept, catalog reloaded
    scen.join = (409, {'error': 'This queue is currently paused.'})
    page.locator('.mn-dock .bt.p').click()
    try:
        page.wait_for_selector('.errt:not([hidden])', timeout=8000)
    except Exception:
        ERRORS.append(f'{tag}: failed join showed no message on the menu page')
    badge = page.locator('[data-item-id="it2"] .mn-count').inner_text().strip()
    if badge != '2':
        ERRORS.append(f'{tag}: tray lost after failed join (badge "{badge}")')
    # success: posted orderItems correct, pass shows the order
    scen.join = None
    page.locator('.mn-dock .bt.p').click()
    if not visible(page, '.pst', tag + ' pass'):
        ERRORS.append(f'{tag}: join after failure did not reach the pass: {body_text(page)[:200]!r}')
        ctx.close(); return
    page.wait_for_timeout(400)
    posted = (scen.join_bodies[-1].get('orderItems') or []) if scen.join_bodies else []
    want = sorted([('it1', 'v_lg', 2), ('it1', 'v_sm', 1), ('it2', None, 2)])
    got = sorted((l.get('itemId'), l.get('variantId'), l.get('qty')) for l in posted)
    if got != want:
        ERRORS.append(f'{tag}: posted orderItems {got}, want {want}')
    t = body_text(page)
    for need in ['Latte (Large)', 'Latte (Small)', 'Croissant', '22']:
        if need not in t:
            ERRORS.append(f'{tag}: pass order missing "{need}" (page: {t[:200]!r})')
    shot(page, f'menu-pass-{loc}-{w}.png')
    overflow(page, tag + ' pass')
    ctx.close()

def run_menu_required(browser, base, loc):
    x = TEXTS[loc]
    tag = f'menu-required-{loc}'
    scen = Scenario(loc)
    scen.lookup[1]['store']['queueMode'] = 'product_menu'
    scen.lookup[1]['store']['allowJoinWithoutOrdering'] = False
    ctx, page = menu_page(browser, base, scen, loc, 390, 844, tag)
    if not open_menu(page, loc, tag):
        ctx.close(); return
    dock = page.locator('.mn-dock .bt.p')
    if not dock.is_disabled():
        ERRORS.append(f'{tag}: main button enabled with an empty tray while ordering is required')
    if dock.inner_text().strip() != x['confirmJoin']:
        ERRORS.append(f'{tag}: disabled main button label is "{dock.inner_text().strip()}"')
    page.locator('[data-item-id="it2"]').click()
    if page.locator('.mn-dock .bt.p').is_disabled():
        ERRORS.append(f'{tag}: main button still disabled after choosing a product')
    ctx.close()

def run_menu_empty(browser, base, loc):
    x = TEXTS[loc]
    tag = f'menu-empty-{loc}'
    scen = Scenario(loc)
    scen.lookup[1]['store']['queueMode'] = 'product_menu'
    scen.lookup[1]['store']['allowJoinWithoutOrdering'] = True
    scen.catalog = (404, {'error': 'Not found.'})
    ctx, page = menu_page(browser, base, scen, loc, 390, 844, tag)
    if not open_menu(page, loc, tag):
        ctx.close(); return
    t = body_text(page)
    if x['noItems'] not in t:
        ERRORS.append(f'{tag}: catalog 404 did not show the empty menu (page: {t[:160]!r})')
    page.locator('.mn-dock .bt').click()
    if not visible(page, '.pst', tag + ' pass'):
        ERRORS.append(f'{tag}: join-without-ordering from the empty menu failed')
    elif scen.join_bodies and 'orderItems' in scen.join_bodies[-1]:
        ERRORS.append(f'{tag}: empty join posted orderItems')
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
        for loc in ['en', 'ar', 'de', 'fr']:
            for w, h in [(320, 640), (360, 740), (393, 852)]:
                run_flow(browser, base, loc, w, h)
        for loc in ['en', 'ar']:
            run_notfound_button(browser, base, loc)
            run_unauthorized(browser, base, loc)
            run_push_resubscribe(browser, base, loc)
        # product menu mode: full flow at phone and wide sizes, required order, empty catalog
        for loc in ['en', 'ar']:
            for w, h in [(360, 640), (390, 844), (1280, 800)]:
                run_menu_flow(browser, base, loc, w, h)
            run_menu_required(browser, base, loc)
            run_menu_empty(browser, base, loc)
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
                        page.locator('#guest-name').fill(TEXTS[loc]['name'])
                        page.locator('.jf .bt.p').click()
                        page.wait_for_timeout(900)
                        t = body_text(page)
                        for need in expect[loc]:
                            if need not in t:
                                ERRORS.append(f'{tag}: missing "{need}"')
                        if page.locator('#guest-name').input_value() != TEXTS[loc]['name']:
                            ERRORS.append(f'{tag}: typed name lost after failed join')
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

if __name__ == '__main__':
    sys.exit(main())
