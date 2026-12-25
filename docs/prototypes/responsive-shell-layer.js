(function () {
  'use strict';
  var W = window;
  var VARIANTS = [
    { key: 'A', label: 'A (Adaptive Side Rail + Split POS)' },
    { key: 'B', label: 'B (Docked Drawer + Side Sheet)' },
    { key: 'C', label: 'C (Floating Bottom Dock + Arc FAB)' }
  ];
  var curVariant = 'A';
  var curVp = '1100';
  var curDir = 'ltr';
  try {
    var qv = new URLSearchParams(window.location.search).get('variant');
    if (qv && VARIANTS.some(function (v) { return v.key === qv; })) curVariant = qv;
  } catch (e) {}

  function ensureControls() {
    var side = document.querySelector('.studio-side');
    if (!side || document.getElementById('protoVpCard')) return;
    var card = document.createElement('div');
    card.id = 'protoVpCard';
    card.className = 'proto-vp-card';
    card.innerHTML =
      '<div class="proto-vp-title"><span>Device Size (#10)</span><span id="protoVpTag">1100px</span></div>' +
      '<div class="proto-vp-grid">' +
        '<button type="button" class="proto-vp-btn" data-pvp="320" onclick="window.QALART_PROTO.setVp(\\'320\\')">320px Small</button>' +
        '<button type="button" class="proto-vp-btn" data-pvp="390" onclick="window.QALART_PROTO.setVp(\\'390\\')">390px Phone</button>' +
        '<button type="button" class="proto-vp-btn" data-pvp="768" onclick="window.QALART_PROTO.setVp(\\'768\\')">768px Portrait</button>' +
        '<button type="button" class="proto-vp-btn on" data-pvp="1100" onclick="window.QALART_PROTO.setVp(\\'1100\\')">1100px Tablet</button>' +
      '</div>' +
      '<div class="proto-vp-row">' +
        '<button type="button" class="proto-vp-btn on" id="protoDirLtr" onclick="window.QALART_PROTO.setDir(\\'ltr\\')">LTR · EN</button>' +
        '<button type="button" class="proto-vp-btn" id="protoDirRtl" onclick="window.QALART_PROTO.setDir(\\'rtl\\')">RTL · العربية</button>' +
      '</div>';
    var controls = side.querySelector('.studio-controls');
    if (controls && controls.parentNode) controls.parentNode.insertBefore(card, controls);
    else side.appendChild(card);
  }

  function ensureDockedRail() {
    var screen = document.getElementById('phoneScreen');
    if (!screen) return;
    var rail = document.getElementById('protoDockedRail');
    if (!rail) {
      rail = document.createElement('aside');
      rail.id = 'protoDockedRail';
      rail.className = 'proto-docked-rail';
      screen.insertBefore(rail, screen.firstChild);
    }
    var st = W.qState || {};
    var isCust = st.role === 'customer' || st.current === 'guest_home';
    var items = isCust ? [
      { id: 'guest_home', lbl: 'Home', ico: 'home' },
      { id: 'guest_pass', lbl: 'Live Pass', ico: 'ticket' },
      { id: 'guest_menu', lbl: 'Menu', ico: 'bag' },
      { id: 'account', lbl: 'Hub', ico: 'user' }
    ] : [
      { id: 'home', lbl: 'Counters', ico: 'home' },
      { id: 'ticket_order', lbl: 'Order Tray', ico: 'ticket' },
      { id: 'store', lbl: 'Store Catalog', ico: 'store' },
      { id: 'account', lbl: 'Wallet & Hub', ico: 'user' }
    ];
    var tools = isCust ? [
      { id: 'archive', lbl: 'Archive', ico: 'archive' },
      { id: 'settings', lbl: 'Settings', ico: 'settings' }
    ] : [
      { id: 'teams', lbl: 'Teams', ico: 'users' },
      { id: 'tv_board', lbl: 'TV Display', ico: 'tv' },
      { id: 'counter_sign', lbl: 'QR Stand', ico: 'qr' },
      { id: 'archive', lbl: 'Archive', ico: 'archive' },
      { id: 'settings', lbl: 'Settings', ico: 'settings' }
    ];
    rail.innerHTML =
      '<div class="proto-dr-head">' +
        '<div class="proto-dr-brand">' +
          '<span class="brand-mark">' + W.qIcon('ticket', 18) + '</span>' +
          '<div><div style="font-family:var(--font-display);font-weight:800;font-size:15px">' + W.esc((st.store && st.store.name) || 'Qalart') + '</div>' +
          '<div class="row-sub" style="font-size:11px">' + (isCust ? 'Guest Mode' : 'Operator POS') + '</div></div>' +
        '</div>' +
        '<button type="button" class="icon-btn forest" style="width:32px;height:32px;flex-basis:32px" aria-label="Quick add" onclick="window.QALART_ACTIONS.openQuickAddSheet()">' + W.qIcon('plus', 17) + '</button>' +
      '</div>' +
      '<div class="proto-dr-sec">' +
        '<div class="proto-dr-lbl">Workspace</div>' +
        items.map(function (it) {
          return '<button type="button" class="proto-dr-btn' + (st.current === it.id ? ' on' : '') + '" onclick="window.qNav(\\'' + it.id + '\\',{replace:true})">' +
            W.qIcon(it.ico, 18) + '<span>' + it.lbl + '</span></button>';
        }).join('') +
      '</div>' +
      '<div class="proto-dr-sec" style="border-top:1px solid var(--line);margin-top:4px">' +
        '<div class="proto-dr-lbl">Tools</div>' +
        tools.map(function (it) {
          return '<button type="button" class="proto-dr-btn' + (st.current === it.id ? ' on' : '') + '" onclick="window.qNav(\\'' + it.id + '\\')">' +
            W.qIcon(it.ico, 18) + '<span>' + it.lbl + '</span></button>';
        }).join('') +
      '</div>';
  }

  function applySplitPaneIfNeeded() {
    var st = W.qState || {};
    var body = document.getElementById('phoneBody');
    if (!body) return;
    var isTabletWide = curVp === '1100';
    var isOpHome = st.current === 'home' && st.role !== 'customer' && !st.emptyPreview;
    if (!isTabletWide || !isOpHome) return;
    var orderScr = W.QALART_SCREENS && W.QALART_SCREENS.ticket_order;
    if (!orderScr || typeof orderScr.render !== 'function') return;
    var homeHtml = body.innerHTML;
    var orderHtml = orderScr.render(st);
    body.innerHTML =
      '<div class="proto-split-wrap">' +
        '<div class="proto-pane-left">' + homeHtml + '</div>' +
        '<div class="proto-pane-right">' +
          '<div class="proto-pane-head"><span class="proto-pane-title">Live Ticket &amp; Order POS</span><span class="chip mint">Split-Pane</span></div>' +
          orderHtml +
        '</div>' +
      '</div>';
  }

  function applyClasses() {
    ensureControls();
    var frame = document.querySelector('.phone-frame');
    var screen = document.getElementById('phoneScreen');
    var isTab = curVp === '768' || curVp === '1100';
    if (frame) {
      frame.classList.remove('vp-320', 'vp-390', 'vp-768', 'vp-1100');
      frame.classList.add('vp-' + curVp);
    }
    if (screen) {
      screen.classList.remove('vp-320', 'vp-390', 'vp-768', 'vp-1100', 'is-tablet', 'proto-var-A', 'proto-var-B', 'proto-var-C');
      screen.classList.add('vp-' + curVp, 'proto-var-' + curVariant);
      if (isTab) screen.classList.add('is-tablet');
    }
    document.querySelectorAll('[data-pvp]').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-pvp') === curVp);
    });
    var tag = document.getElementById('protoVpTag');
    if (tag) tag.textContent = curVp + 'px';
    var vObj = VARIANTS.filter(function (v) { return v.key === curVariant; })[0] || VARIANTS[0];
    var lbl = document.getElementById('protoSwitcherLabel');
    if (lbl) lbl.textContent = vObj.label;
    ensureDockedRail();
    /* On Variant A tablet rail (top-left FAB), switch + button from upward arc to clean Quick Actions modal so items never clip off top edge */
    if (isTab && curVariant === 'A') {
      var fab = document.querySelector('#phoneBottomNav .bn-fab[data-arc]');
      if (fab) {
        fab.removeAttribute('data-arc');
        fab.setAttribute('onclick', 'window.QALART_ACTIONS.openQuickAddSheet()');
      }
    }
  }

  /* Wrap QALART_ON_RERENDER cleanly so every real screen rerender preserves tablet split-pane & docked rail */
  var origRerender = W.QALART_ON_RERENDER;
  W.QALART_ON_RERENDER = function (st) {
    if (typeof origRerender === 'function') origRerender(st);
    applyClasses();
    applySplitPaneIfNeeded();
    if (typeof W.auiSyncTabs === 'function') {
      requestAnimationFrame(function () { W.auiSyncTabs(document.getElementById('phoneScreen') || document); });
    }
  };

  /* In 1100px tablet split-pane mode, tapping a ticket updates the right POS pane inline instead of navigating away */
  var origNav = W.qNav;
  W.qNav = function (id, opts) {
    if (curVp === '1100' && id === 'ticket_order' && W.qState && W.qState.current === 'home' && W.qState.role !== 'customer') {
      if (opts && opts.ticketId) W.qState.activeTicketId = opts.ticketId;
      W.qRerender();
      return;
    }
    return origNav(id, opts);
  };

  W.QALART_PROTO = {
    setVp: function (vp) { curVp = vp; W.qRerender(); },
    setDir: function (dir) {
      curDir = dir === 'rtl' ? 'rtl' : 'ltr';
      document.documentElement.dir = curDir;
      var l = document.getElementById('protoDirLtr');
      var r = document.getElementById('protoDirRtl');
      if (l) l.classList.toggle('on', curDir === 'ltr');
      if (r) r.classList.toggle('on', curDir === 'rtl');
      W.qRerender();
    },
    cycleVariant: function (delta) {
      var idx = VARIANTS.findIndex(function (v) { return v.key === curVariant; });
      idx = (idx + delta + VARIANTS.length) % VARIANTS.length;
      curVariant = VARIANTS[idx].key;
      try {
        var u = new URL(window.location.href);
        u.searchParams.set('variant', curVariant);
        window.history.replaceState(null, '', u.toString());
      } catch (e) {}
      W.qRerender();
    }
  };

  document.addEventListener('keydown', function (e) {
    var tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target && e.target.isContentEditable)) return;
    if (e.key === 'ArrowLeft') W.QALART_PROTO.cycleVariant(-1);
    if (e.key === 'ArrowRight') W.QALART_PROTO.cycleVariant(1);
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(function () { W.qRerender(); }, 30); });
  } else {
    setTimeout(function () { W.qRerender(); }, 30);
  }
})();
