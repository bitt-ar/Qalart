(function () {
  var menu = document.getElementById('mobile-menu');
  if (menu) {
    var sum = menu.querySelector('summary');
    var syncMenu = function () {
      sum.setAttribute('aria-expanded', menu.open ? 'true' : 'false');
      document.documentElement.classList.toggle('menu-open', menu.open);
    };
    syncMenu();
    menu.addEventListener('toggle', function () {
      syncMenu();
      if (menu.open) {
        var first = menu.querySelector('.mlink');
        if (first) first.focus({ preventScroll: true });
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && menu.open) {
        menu.open = false;
        sum.focus();
      }
    });
    menu.querySelectorAll('.menu-panel a').forEach(function (a) {
      a.addEventListener('click', function () { menu.open = false; });
    });
  }

  var boardEl = document.querySelector('.board');
  if (!boardEl) return;
  var rowsEl = document.getElementById('rows');
  if (!rowsEl) return;
  var rows = Array.prototype.slice.call(rowsEl.querySelectorAll('.row'));
  var mainEl = document.getElementById('main');
  var stageEl = document.getElementById('stage');
  var big = document.getElementById('big');
  var digits = Array.prototype.slice.call(big.querySelectorAll('.rd'));
  var bigCut = document.getElementById('bigCut');
  var bigPhone = document.getElementById('bigPhone');
  var bigPhoneImg = document.getElementById('bigPhoneImg');
  var bigTv = document.getElementById('bigTv');
  var mText = document.getElementById('mText');
  var mTitle = document.getElementById('mTitle');
  var mBody = document.getElementById('mBody');
  var RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var items = [{
    num: boardEl.dataset.num,
    surf: boardEl.dataset.surf,
    tex: boardEl.dataset.tex,
    cut: bigCut.getAttribute('src'),
    cutSrcset: bigCut.getAttribute('srcset') || '',
    cutAlt: bigCut.getAttribute('alt') || ''
  }];
  rows.forEach(function (r) {
    items.push({
      num: r.dataset.num,
      surf: r.dataset.surf,
      tex: r.dataset.tex,
      cut: r.dataset.cut,
      cutSrcset: r.dataset.cutSrcset || '',
      cutAlt: r.dataset.cutAlt || '',
      phone: r.dataset.phone || '',
      phoneSrcset: r.dataset.phoneSrcset || '',
      tv: r.dataset.tv || '',
      tvSrcset: r.dataset.tvSrcset || '',
      shot: r.dataset.shot || '',
      alt: r.dataset.alt || '',
      title: r.dataset.title || '',
      body: r.dataset.body || ''
    });
  });
  var sel = 0;

  function select(i, roll, focusRow) {
    i = Math.max(0, Math.min(items.length - 1, i));
    var prev = sel;
    sel = i;
    var it = items[i];
    mainEl.className = 'main ' + it.surf;
    digits.forEach(function (d, k) {
      d.textContent = it.num.charAt(k);
      d.className = 'rd ' + it.tex;
      if (roll && !RM) {
        d.classList.remove('roll');
        void d.offsetWidth;
        d.classList.add('roll');
      } else {
        d.classList.remove('roll');
      }
    });
    bigCut.setAttribute('src', it.cut);
    if (it.cutSrcset) bigCut.setAttribute('srcset', it.cutSrcset);
    else bigCut.removeAttribute('srcset');
    bigCut.setAttribute('alt', it.cutAlt);
    bigCut.hidden = i !== 0;
    var showPhone = i > 0 && it.shot !== 'tv';
    var showTv = i > 0 && it.shot === 'tv';
    stageEl.classList.toggle('is-tv', showTv);
    bigPhone.hidden = !showPhone;
    bigTv.hidden = !showTv;
    mText.hidden = i === 0;
    if (i > 0) {
      mTitle.textContent = it.title;
      mBody.textContent = it.body;
      if (showPhone) {
        bigPhoneImg.setAttribute('src', it.phone);
        if (it.phoneSrcset) bigPhoneImg.setAttribute('srcset', it.phoneSrcset);
        bigPhoneImg.setAttribute('alt', it.alt);
      } else {
        bigTv.setAttribute('src', it.tv);
        if (it.tvSrcset) bigTv.setAttribute('srcset', it.tvSrcset);
        bigTv.setAttribute('alt', it.alt);
      }
    }
    rowsEl.classList.toggle('has-sel', i > 0);
    rows.forEach(function (r) {
      if (Number(r.dataset.i) === i) r.setAttribute('aria-current', 'true');
      else r.removeAttribute('aria-current');
    });
    if (focusRow && i > 0 && i !== prev) {
      rows[i - 1].focus({ preventScroll: true });
    }
  }

  rows.forEach(function (r) {
    r.addEventListener('click', function (e) {
      e.preventDefault();
      select(Number(r.dataset.i), true, false);
    });
  });

  addEventListener('keydown', function (e) {
    var keys = ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'];
    if (keys.indexOf(e.key) === -1) return;
    if (menu && menu.open) return;
    if (e.target && e.target.closest && e.target.closest('input,textarea,select')) return;
    var rect = boardEl.getBoundingClientRect();
    if (rect.bottom < 80 || rect.top < -innerHeight * 0.5) return;
    e.preventDefault();
    var d = 0;
    var rtl = document.documentElement.dir === 'rtl';
    if (e.key === 'ArrowDown') d = 1;
    else if (e.key === 'ArrowUp') d = -1;
    else if (e.key === 'ArrowRight') d = rtl ? -1 : 1;
    else if (e.key === 'ArrowLeft') d = rtl ? 1 : -1;
    var n = items.length;
    select((sel + d + n) % n, true, true);
  });

  select(0, false, false);
})();

/* Inner pages: scroll scenes, FAQ tools, entry motion. Without this file, or with
   reduced motion, the same markup reads as a normal page. */
(function () {
  var MM = matchMedia('(prefers-reduced-motion:no-preference) and (min-height:560px)');
  var SMALL = matchMedia('(max-width:1100px)');
  var rtl = document.documentElement.dir === 'rtl';
  var $ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var cl = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var ease = function (x) { return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  var OPEN = 0.58; // share of each step spent opening; the rest stays open

  var root = document.querySelector('[data-scene=fx],[data-scene=jr],[data-scene=st]');
  if (root) scene(root);
  function scene(root) {
    var kind = root.dataset.scene;
    var pin = root.querySelector('.pin');
    var P = $(kind === 'fx' ? '.fp' : kind === 'jr' ? '.jp' : '.sp', pin);
    var N = P.length - 1;
    var W = 0, H = 0, M = [], cur = -1, raf = 0, last = 0, live = false, now = -1;
    var track = pin.querySelector('.track'), links = $('.map a', pin);
    var fig = pin.querySelector('.jr-phone'), imgs = $('.jr-phone .ph img', pin), pops = pin.querySelector('.pops'), tk = $('.tk', pin);
    var FRONT = [0, 0, 1, 2, 3, 4, 5], ME = [3, 3, 3, 3, 3, 7, 7];

    function measure() {
      W = pin.clientWidth; H = pin.clientHeight;
      if (kind === 'fx') {
        var cs = getComputedStyle(root);
        var B = parseFloat(cs.getPropertyValue('--bar')), V = parseFloat(cs.getPropertyValue('--v'));
        M = P.map(function (p) {
          var copy = p.querySelector('.fp-copy'), art = p.querySelector('.fp-art');
          if (SMALL.matches) art.style.top = copy.offsetTop + copy.offsetHeight + 14 + 'px'; else art.style.top = '';
          var d = p.querySelector('.trav'), m = { B: B, V: V };
          if (d) {
            var s = Math.min(1, (B - 14) / d.offsetHeight), w = d.offsetWidth * s;
            var gut = parseFloat(getComputedStyle(p.querySelector('.fp-bar')).paddingLeft);
            m.d = d; m.s = s;
            m.dx = (rtl ? gut + w / 2 : W - gut - w / 2) - (art.offsetLeft + d.offsetLeft);
            m.dy = B / 2 - (art.offsetTop + d.offsetTop + d.offsetHeight / 2);
          }
          return m;
        });
      } else if (kind === 'jr') {
        if (SMALL.matches) {
          var low = 0;
          P.forEach(function (p) { var c = p.querySelector('.jp-copy'); low = Math.max(low, c.offsetTop + c.offsetHeight); });
          fig.style.top = low + 16 + 'px';
        } else fig.style.top = '';
        M = [Math.hypot(W / 2, H * 0.74) * 1.03, tk[0].offsetWidth];
      } else {
        M = P.map(function (p) { return track.offsetLeft + p.offsetLeft + p.offsetWidth / 2; });
      }
    }
    function target() {
      var r = root.getBoundingClientRect();
      return cl(-r.top / (r.height - H), 0, 1) * N;
    }
    function lerpAt(a, i, f) { return a[i] + (a[Math.min(N, i + 1)] - a[i]) * f; }
    function wake(i) { // pictures of the next parts start loading before they are needed
      if (i === now) return; now = i;
      P.slice(0, i + 3).forEach(function (p) { $('img[loading=lazy]', p).forEach(function (m) { m.loading = 'eager'; }); });
      imgs.slice(0, i + 3).forEach(function (m) { m.loading = 'eager'; });
      links.forEach(function (a, k) { if (k === i - 1) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
      if (pops) $('img', pops).forEach(function (m) { m.loading = 'eager'; });
    }
    function draw(t) {
      var i = Math.min(N - 1, Math.floor(t)), f = t - i;
      var q = ease(cl(f / OPEN, 0, 1)), h = cl((f - OPEN) / (1 - OPEN), 0, 1), Q = i + q;
      wake(Math.round(Q));
      P.forEach(function (p, k) {
        var pq = k === 0 ? 1 : cl(Q - k + 1, 0, 1), ph = k <= i ? 1 : k === i + 1 ? h : 0;
        p.style.setProperty('--q', pq.toFixed(4));
        p.style.setProperty('--h', ph.toFixed(4));
        var on = Math.abs(Q - k) < 0.12;
        p.classList.toggle('rang', on);
        if (kind === 'fx') {
          var u = k - Q, m = M[k], y;
          if (u <= 0) y = 0;
          else if (u < 1) y = u * (H - m.B * m.V);
          else y = Math.min(H, H - m.B * (m.V + 1 - u));
          p.style.transform = 'translate3d(0,' + y.toFixed(1) + 'px,0)';
          p.style.visibility = u <= -1 || y >= H ? 'hidden' : '';
          if (m.d) {
            var g = 1 - pq;
            m.d.style.transform = 'translate(calc(-50% + ' + (m.dx * g).toFixed(1) + 'px),' + (m.dy * g).toFixed(1) + 'px) scale(' + (m.s + (1 - m.s) * pq).toFixed(4) + ')';
          }
        } else if (kind === 'jr') {
          if (k) p.style.setProperty('--r', (pq * M[0]).toFixed(1));
          p.style.visibility = k && pq === 0 || Q - k >= 1 ? 'hidden' : '';
        } else {
          p.style.visibility = Math.abs(Q - k) > 1.6 ? 'hidden' : '';
        }
      });
      if (kind === 'jr') {
        imgs.forEach(function (m, k) { m.style.setProperty('--y', (cl(k - Q, 0, 1) * 101).toFixed(2)); });
        fig.classList.toggle('rang', Math.abs(Q - 4) < 0.12);
        fig.style.setProperty('--tilt', (Math.sin(q * Math.PI) * -7).toFixed(2) + 'deg');
        pops.style.setProperty('--p', cl((Q - 5.5) * 2, 0, 1).toFixed(3));
        var front = lerpAt(FRONT, i, q), me = lerpAt(ME, i, q);
        tk.forEach(function (el, k) {
          var pos = (k === 3 ? me : k) - front, lift = k === 3 ? Math.sin((me - Math.floor(me)) * Math.PI) * -26 : 0;
          el.style.transform = 'translate3d(' + ((rtl ? -1 : 1) * pos * M[1]).toFixed(1) + 'px,' + lift.toFixed(1) + 'px,0)';
        });
      }
      if (kind === 'st') {
        var at = lerpAt(M, i, q);
        track.style.transform = 'translate3d(' + (W / 2 - at).toFixed(1) + 'px,0,0)';
        P.forEach(function (p, k) {
          var c = (M[k] - at) / W;
          p.style.setProperty('--c', c.toFixed(4)); p.style.setProperty('--a', Math.abs(c).toFixed(4));
        });
      }
    }
    function tick(ts) {
      raf = 0;
      if (!live) return;
      var t = target(), dt = Math.min(64, ts - last || 16); last = ts;
      cur = cur < 0 ? t : cur + (t - cur) * (1 - Math.exp(-dt / 85));
      if (Math.abs(t - cur) < 0.0006) cur = t;
      draw(cur);
      if (cur !== t) raf = requestAnimationFrame(tick);
    }
    function ask() { if (live && !raf) { last = performance.now(); raf = requestAnimationFrame(tick); } }
    function go(id, jump) {
      var k = P.findIndex(function (p) { return p.id === id; });
      if (k < 0 || !live) return false;
      var y = root.getBoundingClientRect().top + scrollY + (k - 1 + OPEN + 0.24) / N * (root.offsetHeight - H);
      scrollTo({ top: y, behavior: jump ? 'instant' : 'smooth' });
      if (jump) { cur = -1; ask(); }
      return true;
    }
    function start() {
      live = MM.matches;
      if (live) { measure(); cur = -1; now = -1; ask(); return; }
      P.concat(tk, imgs, $('.trav,.fp-art,.track,.jr-phone,.pops', pin)).forEach(function (e) { e.removeAttribute('style'); e.classList.remove('rang'); });
    }
    MM.addEventListener('change', start);
    addEventListener('scroll', ask, { passive: true });
    var rz; new ResizeObserver(function () { clearTimeout(rz); rz = setTimeout(start, 60); }).observe(pin);
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href^="#"]');
      if (a && go(a.hash.slice(1), false)) { e.preventDefault(); history.replaceState(null, '', a.hash); }
    });
    addEventListener('hashchange', function () { go(location.hash.slice(1), true); });
    start();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { start(); if (location.hash) go(location.hash.slice(1), true); });
    addEventListener('load', function () { if (location.hash) go(location.hash.slice(1), true); });
  }

  /* questions: open and close smoothly, filter, search */
  var faq = document.querySelector('[data-scene=faq]');
  if (faq) {
    var rows = $('.faq-row'), input = faq.querySelector('input'), chips = $('button', faq), none = document.querySelector('.faq-none'), cat = 'all';
    var plain = function (s) { return s.toLowerCase().replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي'); };
    var text = rows.map(function (r) { return plain(r.textContent); });
    var apply = function () {
      var words = plain(input.value).split(/\s+/).filter(Boolean), n = 0;
      rows.forEach(function (r, i) {
        var ok = (cat === 'all' || r.dataset.cat === cat) && words.every(function (w) { return text[i].indexOf(w) >= 0; });
        if (ok) { n++; if (r.hidden && MM.matches) r.animate([{ opacity: 0, transform: 'translateY(24px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.9,.25,1)' }); }
        r.hidden = !ok; if (ok) r.classList.remove('wait');
      });
      none.hidden = n > 0;
    };
    input.addEventListener('input', apply);
    faq.addEventListener('submit', function (e) { e.preventDefault(); });
    chips.forEach(function (b) {
      b.addEventListener('click', function () {
        cat = b.dataset.cat;
        chips.forEach(function (o) { o.setAttribute('aria-pressed', String(o === b)); });
        apply();
      });
    });
    rows.forEach(function (r) {
      var sum = r.querySelector('summary'), an = null, want = r.open;
      sum.addEventListener('click', function (e) {
        if (!MM.matches) return;
        e.preventDefault();
        var from = r.offsetHeight; want = !want;
        if (an) an.cancel();
        r.open = true;
        var to = want ? sum.offsetHeight + r.querySelector('.faq-a').offsetHeight : sum.offsetHeight;
        an = r.animate([{ height: from + 'px' }, { height: to + 'px' }], { duration: 420, easing: 'cubic-bezier(.2,.9,.25,1)' });
        an.onfinish = function () { an = null; r.open = want; };
        if (want) r.querySelector('.cut').animate([{ transform: 'translateY(70%) rotate(24deg) scale(.6)' }, { transform: 'none' }], { duration: 620, easing: 'cubic-bezier(.2,1.3,.4,1)' });
      });
    });
  }

  /* parts below the fold arrive as you reach them */
  var late = $('.rv,.faq-row,.legal-card');
  if (late.length && MM.matches && 'IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.remove('wait'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -12% 0px' });
    late.forEach(function (el) { if (el.getBoundingClientRect().top > innerHeight) { el.classList.add('wait'); io.observe(el); } });
  }

  /* contents list follows the reading position */
  var toc = $('.toc a');
  if (toc.length) {
    var secs = toc.map(function (a) { return document.getElementById(a.hash.slice(1)); });
    var mark = function () {
      var k = 0;
      secs.forEach(function (s, i) { if (s && s.getBoundingClientRect().top < innerHeight * 0.35) k = i; });
      toc.forEach(function (a, i) { if (i === k) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    };
    addEventListener('scroll', mark, { passive: true }); mark();
  }
})();
