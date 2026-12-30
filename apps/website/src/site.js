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
