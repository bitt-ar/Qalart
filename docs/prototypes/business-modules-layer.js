/* Qalart v2 — Business Modules Prototype (Ticket #11)
   Catalog v2 · Operational Burdens & Stock Purchases · Finance | Queue Ops Statistics
   Loaded after the untouched app modules; overrides only the three business screens
   and their actions. Shell = approved Variant C responsive shell (Ticket #10). */
(function () {
  'use strict';

  var W = window;
  var A = W.QALART_ACTIONS = W.QALART_ACTIONS || {};
  var SCREENS = W.QALART_SCREENS = W.QALART_SCREENS || {};
  var UI = W.QALART_UI = W.QALART_UI || {};

  /* ============================================================
     0. HELPERS
     ============================================================ */
  function st() { return W.qState || {}; }
  function E(v) { return typeof W.esc === 'function' ? W.esc(v) : String(v == null ? '' : v); }
  function J(v) { return typeof W.jsq === 'function' ? W.jsq(v) : String(v == null ? '' : v); }
  function I(n, s) { return typeof W.qIcon === 'function' ? W.qIcon(n, s || 20) : ''; }
  function F(n, s) { return typeof W.qFood === 'function' ? W.qFood(n, s || 44) : ''; }
  function M(n) { return typeof W.money === 'function' ? W.money(Number(n) || 0) : ('$' + (Number(n) || 0).toFixed(2)); }
  function toast(title, sub, tone, act, fn) { if (typeof W.qToast === 'function') W.qToast(title, sub || '', tone || 'ok', act, fn); }
  function rerender() { if (typeof W.qRerender === 'function') W.qRerender(); }
  function openSheet(html, kind) { W.qOpenSheet(html, kind || 'v2'); }
  function closeSheet() { if (typeof W.qCloseSheet === 'function') W.qCloseSheet(); }
  function openDialog(html) { W.qOpenDialog(html); }
  function closeDialog() { if (typeof W.qCloseDialog === 'function') W.qCloseDialog(); }
  function byId(id) { try { return document.getElementById(id); } catch (e) { return null; } }
  function val(id, fb) {
    var el = byId(id);
    if (!el || typeof el.value === 'undefined' || el.value === null) return fb === undefined ? '' : fb;
    return String(el.value);
  }
  function checked(id, fb) {
    var el = byId(id);
    if (!el || typeof el.checked !== 'boolean') return !!fb;
    return el.checked;
  }
  function setText(id, txt) { var el = byId(id); if (el) el.textContent = txt; }
  function show(id, on) {
    var el = byId(id); if (!el) return;
    if (on) { el.classList.remove('is-hidden'); el.hidden = false; }
    else { el.classList.add('is-hidden'); el.hidden = true; }
  }
  function focusId(id, sel) {
    setTimeout(function () {
      try {
        var el = byId(id);
        if (!el) return;
        if (typeof el.focus === 'function') el.focus();
        if (sel && typeof el.select === 'function') el.select();
      } catch (e) { /* ignore */ }
    }, 40);
  }
  function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function todayISO() { var d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function nowHM() { var d = new Date(); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
  function newEntryDate() { var s = st(); var f = focusDate(s); return isISO(f) ? f : todayISO(); }
  function variant() { return (W.QALART_BIZ && W.QALART_BIZ.variant) || 'A'; }
  function vp() { return (W.QALART_BIZ && W.QALART_BIZ.vp) || '390'; }
  function wideC() { return variant() === 'C' && vp() === '1100'; }
  function sheetTop(title) {
    if (typeof W.qSheetTop === 'function') return W.qSheetTop(title);
    return '<div class="sheet-grip"></div><div class="sheet-head"><div class="sheet-head-left"><h3 class="sheet-title">' + E(title) + '</h3></div></div>';
  }
  function nextIdFor(list, prefix) {
    var max = 0;
    (list || []).forEach(function (x) {
      var m = String((x && x.id) || '').match(new RegExp('^' + prefix + '(\\d+)$'));
      if (m) max = Math.max(max, parseInt(m[1], 10));
    });
    return prefix + (max + 1);
  }
  function initialsOf(name) {
    var words = String(name == null ? '' : name).trim().split(/\s+/).filter(Boolean);
    if (!words.length) return '?';
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return (words[0].charAt(0) + words[1].charAt(0)).toUpperCase();
  }
  function codeOf(s) { return ((s.store && s.store.currency) || 'USD'); }

  /* ============================================================
     1. DATE + MONEY PERIOD HELPERS
     ============================================================ */
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DOWS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  function isISO(d) { return /^\d{4}-\d{2}-\d{2}$/.test(String(d == null ? '' : d)); }
  function parseISO(d) {
    var p = String(d).split('-');
    return new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])));
  }
  function fmtISO(dt) { return dt.getUTCFullYear() + '-' + pad2(dt.getUTCMonth() + 1) + '-' + pad2(dt.getUTCDate()); }
  function shiftISO(iso, days) { var dt = parseISO(iso); dt.setUTCDate(dt.getUTCDate() + days); return fmtISO(dt); }
  function dowOf(iso) { return DOWS[parseISO(iso).getUTCDay()]; }
  function humanDate(iso) {
    if (!isISO(iso)) return '';
    var dt = parseISO(iso);
    return MONTHS[dt.getUTCMonth()] + ' ' + dt.getUTCDate();
  }
  function monthName(mk) { var m = Number(String(mk || '').slice(5, 7)); return MONTHS[m - 1] || ''; }

  function focusDate(s) {
    var dates = [];
    if (!s.emptyPreview) {
      (s.expenses || []).forEach(function (x) { if (isISO(x.date)) dates.push(x.date); });
      (s.salesHistory || []).forEach(function (x) { if (isISO(x.date)) dates.push(x.date); });
    }
    dates.sort();
    return dates.length ? dates[dates.length - 1] : todayISO();
  }
  function walletPeriodKey(s) {
    var p = s.walletPeriod;
    if (p === 'month' || p === 'year' || p === 'all' || p === 'custom') return p;
    return 'day';
  }
  function walletCustom(s, focus) {
    var c = s.walletCustom;
    if (c && isISO(c.start) && isISO(c.end)) return { start: c.start, end: c.end };
    return { start: shiftISO(focus, -6), end: focus };
  }
  function walletContext(s, period) {
    var focus = focusDate(s);
    var day = isISO(s.walletDay) ? s.walletDay : focus;
    return { period: period, focus: focus, day: day, custom: walletCustom(s, focus), empty: !!s.emptyPreview };
  }
  function dateInPeriod(date, ctx) {
    if (!isISO(date)) return false;
    if (ctx.period === 'all') return true;
    if (ctx.period === 'day') return date === ctx.day;
    if (ctx.period === 'month') return date.slice(0, 7) === ctx.focus.slice(0, 7);
    if (ctx.period === 'year') return date.slice(0, 4) === ctx.focus.slice(0, 4);
    if (ctx.period === 'custom') return date >= ctx.custom.start && date <= ctx.custom.end;
    return false;
  }
  function kindOf(x) { return x && x.kind === 'stock' ? 'stock' : 'burden'; }
  function expAmount(x) { return (Number(x.qty) || 0) * (Number(x.unitPrice) || 0); }

  function walletTotals(s, ctx) {
    var expenses = [], sales = [];
    if (!ctx.empty) {
      expenses = (s.expenses || []).filter(function (x) { return dateInPeriod(x.date, ctx); });
      sales = (s.salesHistory || []).filter(function (x) { return dateInPeriod(x.date, ctx); });
    }
    var burdenTotal = 0, stockTotal = 0, fixedMonthlyTotal = 0, burdenCount = 0, stockCount = 0;
    expenses.forEach(function (x) {
      var amt = expAmount(x);
      if (kindOf(x) === 'stock') { stockTotal += amt; stockCount++; }
      else { burdenTotal += amt; burdenCount++; if (x.fixedMonthly) fixedMonthlyTotal += amt; }
    });
    var salesTotal = 0, ordered = 0;
    sales.forEach(function (x) {
      salesTotal += Number(x.amount) || 0;
      if (x.items && x.items.length) ordered++;
    });
    burdenTotal = r2(burdenTotal); stockTotal = r2(stockTotal); salesTotal = r2(salesTotal);
    var costsTotal = r2(burdenTotal + stockTotal);
    var tickets = sales.length;
    return {
      expenses: expenses, sales: sales,
      burdenTotal: burdenTotal, stockTotal: stockTotal, costsTotal: costsTotal,
      burdenCount: burdenCount, stockCount: stockCount,
      fixedMonthlyTotal: r2(fixedMonthlyTotal), dailyFixed: r2(fixedMonthlyTotal / 30),
      salesTotal: salesTotal, net: r2(salesTotal - costsTotal),
      tickets: tickets, ordered: ordered, emptyTickets: tickets - ordered,
      trueAov: ordered ? r2(salesTotal / ordered) : 0
    };
  }
  function defaultGoal(period) {
    if (period === 'day') return 150;
    if (period === 'year' || period === 'all') return 24000;
    return 2500;
  }
  function walletGoal(period, s) {
    s = s || st();
    var g = s.goals && s.goals[period];
    if (g !== undefined && g !== null && g !== '' && isFinite(Number(g)) && Number(g) > 0) return r2(Number(g));
    return defaultGoal(period);
  }
  function walletRangeLabel(ctx) {
    if (ctx.period === 'day') return humanDate(ctx.day);
    if (ctx.period === 'month') { var dt = parseISO(ctx.focus); return MONTHS[dt.getUTCMonth()] + ' ' + dt.getUTCFullYear(); }
    if (ctx.period === 'year') return ctx.focus.slice(0, 4);
    if (ctx.period === 'all') return 'All time';
    var a = ctx.custom.start, b = ctx.custom.end;
    if (a === b) return humanDate(a);
    if (a.slice(0, 4) !== b.slice(0, 4)) return a + ' – ' + b;
    return humanDate(a) + ' – ' + humanDate(b);
  }
  function prevContext(ctx) {
    if (ctx.period === 'day') { var pd = shiftISO(ctx.day, -1); return { period: 'day', day: pd, focus: ctx.focus, custom: ctx.custom, empty: ctx.empty, name: humanDate(pd) }; }
    if (ctx.period === 'month') {
      var dt = parseISO(ctx.focus.slice(0, 7) + '-15'); dt.setUTCMonth(dt.getUTCMonth() - 1);
      return { period: 'month', focus: fmtISO(dt), day: ctx.day, custom: ctx.custom, empty: ctx.empty, name: MONTHS[dt.getUTCMonth()] };
    }
    if (ctx.period === 'year') { var y = (Number(ctx.focus.slice(0, 4)) - 1) + '-06-15'; return { period: 'year', focus: y, day: ctx.day, custom: ctx.custom, empty: ctx.empty, name: y.slice(0, 4) }; }
    return null;
  }
  function deltaPill(s, ctx, current, key) {
    var p = prevContext(ctx); if (!p) return '';
    var t = walletTotals(s, p);
    if (!t.sales.length && !t.expenses.length) return '';
    var against = key === 'sales' ? t.salesTotal : t.net;
    var diff = r2(current - against);
    if (!diff) return '<span class="hs-delta">Same as ' + E(p.name) + '</span>';
    return '<span class="hs-delta ' + (diff > 0 ? 'up' : 'down') + '">' + (diff > 0 ? '▲ ' : '▼ ') + E(M(Math.abs(diff))) + ' vs ' + E(p.name) + '</span>';
  }

  /* ---- chart buckets + interactive ashop bar chart (same craft as Hub) ---- */
  function statBuckets(s, ctx) {
    var list = [], i;
    function monthNameOf(ym) { return MONTHS[Number(ym.slice(5, 7)) - 1]; }
    function dayBucket(d, small, big) { return { from: d, to: d, small: small, big: big, read: dowOf(d) + ' ' + humanDate(d), day: d }; }
    function monthBucket(ym) { return { from: ym + '-01', to: ym + '-31', small: '', big: monthNameOf(ym), read: monthNameOf(ym) + ' ' + ym.slice(0, 4) }; }
    function monthsBetween(a, b) {
      var out = [], y = Number(a.slice(0, 4)), m = Number(a.slice(5, 7));
      while (out.length < 600) {
        var ym = y + '-' + pad2(m);
        if (ym > b.slice(0, 7)) break;
        out.push(monthBucket(ym));
        m++; if (m > 12) { m = 1; y++; }
      }
      return out.slice(-12);
    }
    if (ctx.period === 'day') {
      for (i = 6; i >= 0; i--) { var d = shiftISO(ctx.focus, -i); list.push(dayBucket(d, dowOf(d), String(Number(d.slice(8, 10))))); }
    } else if (ctx.period === 'month') {
      var last = new Date(Date.UTC(Number(ctx.focus.slice(0, 4)), Number(ctx.focus.slice(5, 7)), 0)).getUTCDate();
      for (i = 1; i <= last; i++) list.push(dayBucket(ctx.focus.slice(0, 8) + pad2(i), '', (i === 1 || i % 5 === 0) ? String(i) : ''));
    } else if (ctx.period === 'year') {
      list = monthsBetween(ctx.focus.slice(0, 4) + '-01-01', ctx.focus.slice(0, 4) + '-12-01');
    } else if (ctx.period === 'custom') {
      var a = ctx.custom.start, b = ctx.custom.end;
      var span = Math.round((parseISO(b) - parseISO(a)) / 86400000) + 1;
      if (span <= 31) {
        for (i = 0; i < span; i++) { var c = shiftISO(a, i); list.push(dayBucket(c, '', (span <= 8 || i % 5 === 0) ? String(Number(c.slice(8, 10))) : '')); }
      } else list = monthsBetween(a, b);
    } else {
      var dates = (s.expenses || []).concat(s.salesHistory || []).map(function (x) { return x.date; }).filter(isISO).sort();
      var first = dates.length ? dates[0] : ctx.focus;
      var from = parseISO(ctx.focus.slice(0, 7) + '-01');
      from.setUTCMonth(from.getUTCMonth() - 5);
      list = monthsBetween(first < fmtISO(from) ? first : fmtISO(from), ctx.focus);
    }
    list.forEach(function (bk) {
      bk.sales = 0; bk.exp = 0;
      if (ctx.empty) return;
      function inside(dt) {
        return isISO(dt) && dt >= bk.from && dt <= bk.to && (ctx.period !== 'custom' || (dt >= ctx.custom.start && dt <= ctx.custom.end));
      }
      (s.salesHistory || []).forEach(function (x) { if (inside(x.date)) bk.sales += Number(x.amount) || 0; });
      (s.expenses || []).forEach(function (x) { if (inside(x.date)) bk.exp += expAmount(x); });
    });
    return list;
  }

  function statChart(s, ctx) {
    var list = statBuckets(s, ctx);
    var maxS = 0, maxE = 0;
    list.forEach(function (b) { maxS = Math.max(maxS, b.sales); maxE = Math.max(maxE, b.exp); });
    var H = 112;
    var k = (maxS + maxE) > 0 ? H / (maxS + maxE) : 0;
    var upH = k ? Math.round(maxS * k) : 80;
    var dnH = Math.round(maxE * k);
    function bar(v) { return v > 0 ? '<i style="height:' + Math.max(4, Math.round(v * k)) + 'px"></i>' : ''; }
    var sel = -1, i;
    for (i = 0; i < list.length; i++) {
      if (ctx.period === 'day') { if (list[i].day === ctx.day) sel = i; }
      else if (list[i].sales || list[i].exp) sel = i;
    }
    if (sel < 0) sel = list.length - 1;
    var cols = list.map(function (b, idx) {
      var tap = ctx.period === 'day'
        ? 'window.QALART_ACTIONS.hubPickDay(\'' + b.day + '\')'
        : 'window.QALART_ACTIONS.hubPeek(this,true)';
      return '<button type="button" class="hs-col' + (idx === sel ? ' on sel' : '') + '"' +
        ' aria-label="' + E(b.read + ': sales ' + M(b.sales) + ', costs ' + M(b.exp)) + '"' +
        ' data-read="' + E(b.read) + '" data-sales="' + E(M(b.sales)) + '" data-exp="' + E(M(b.exp)) + '"' +
        ' onpointerenter="window.QALART_ACTIONS.hubPeek(this)" onclick="' + tap + '">' +
        '<span class="hs-up" style="height:' + upH + 'px">' + bar(b.sales) + '</span>' +
        '<span class="hs-dn" style="height:' + dnH + 'px">' + bar(b.exp) + '</span>' +
        '<span class="hs-x">' + (b.small ? '<small>' + E(b.small) + '</small>' : '') + '<b class="num">' + E(b.big) + '</b></span>' +
      '</button>';
    }).join('');
    var cur = list[sel] || { read: '', sales: 0, exp: 0 };
    return '<div class="hs-read">' +
        '<span class="hs-read-when" id="hsWhen">' + E(cur.read) + '</span>' +
        '<span class="hs-key"><i class="s"></i>Sales <b class="num" id="hsSales">' + E(M(cur.sales)) + '</b></span>' +
        '<span class="hs-key"><i class="e"></i>Costs <b class="num" id="hsExp">' + E(M(cur.exp)) + '</b></span>' +
      '</div>' +
      '<div class="hs-cols' + (list.length > 14 ? ' dense' : '') + '" onpointerleave="window.QALART_ACTIONS.hubPeek(this.querySelector(\'.sel\'))">' + cols + '</div>';
  }
  A.hubPeek = function (el, pin) {
    if (!el) return;
    var cols = el.parentNode.querySelectorAll('.hs-col');
    for (var i = 0; i < cols.length; i++) {
      cols[i].classList.toggle('on', cols[i] === el);
      if (pin) cols[i].classList.toggle('sel', cols[i] === el);
    }
    setText('hsWhen', el.getAttribute('data-read'));
    setText('hsSales', el.getAttribute('data-sales'));
    setText('hsExp', el.getAttribute('data-exp'));
  };

  /* ============================================================
     2. SEED ENRICHMENT (v2 fields on the original seed, idempotent)
     ============================================================ */
  var DEFAULT_LOW = 3;
  var PRODUCT_COSTS = { p1: 1.45, p2: 0.95, p3: 0.85, p4: 0.90, p5: 1.80, p6: 1.05, p7: 3.40, p8: 1.55 };

  function enrichState(s) {
    if (!s || s.__v2biz) return s;
    s.__v2biz = true;
    s.hubTab = s.hubTab || 'finance';
    s.catalogSort = s.catalogSort || 'qty';
    s.lowStockThreshold = s.lowStockThreshold || DEFAULT_LOW;
    s.csvDupMode = s.csvDupMode || 'update';
    s.customBurdenCats = s.customBurdenCats || [];
    s.goals = s.goals || {};
    if (s.goalShow === undefined) s.goalShow = true;
    s.presets = [
      { id: 'pr1', name: 'Rent', kind: 'burden', category: 'Rent', amount: 420, fixedMonthly: true, monthly: true, note: 'Monthly shop rent' },
      { id: 'pr2', name: 'Electricity', kind: 'burden', category: 'Utilities', amount: 38, fixedMonthly: false },
      { id: 'pr3', name: 'Coffee Beans', kind: 'stock', category: 'Inventory', productId: 'p2', qty: 1, unitCost: 18.50 },
      { id: 'pr4', name: 'Oat Milk', kind: 'stock', category: 'Inventory', qty: 4, unitCost: 2.80 },
      { id: 'pr5', name: 'Internet', kind: 'burden', category: 'Utilities', amount: 24, fixedMonthly: true, monthly: true }
    ];
    s.burdenReminder = s.burdenReminder || { month: todayISO().slice(0, 7), state: 'due' };
    s.queueOps = s.queueOps || {
      queueName: 'Espresso Bar',
      served: 46, noShow: 3, cancelled: 2, enRoute: 2,
      avgWait: 6.4, avgService: 2.8,
      peak: [0, 0, 0, 0, 0, 0, 1, 4, 9, 14, 11, 7, 6, 8, 10, 7, 4, 3, 2, 1, 0, 0, 0, 0],
      subQueues: [
        { name: 'Table 1', served: 18, avgWait: 5.2 },
        { name: 'Table 2', served: 15, avgWait: 6.1 },
        { name: 'Takeaway', served: 13, avgWait: 7.4 }
      ],
      callers: [
        { name: 'Sami Benali', role: 'Owner', served: 21, avgService: 2.4 },
        { name: 'Nadia Saidi', role: 'Member', served: 16, avgService: 2.9 },
        { name: 'Yacine Mansour', role: 'Member', served: 9, avgService: 3.3 }
      ]
    };
    s.products = s.products || [];
    s.products.forEach(function (p) {
      if (p.trackStock === undefined) p.trackStock = true;
      if (p.isAvailable === undefined) p.isAvailable = true;
      if (p.costPrice === undefined && PRODUCT_COSTS[p.id] !== undefined) p.costPrice = PRODUCT_COSTS[p.id];
      if (p.lowStockThreshold === undefined) p.lowStockThreshold = DEFAULT_LOW;
    });
    if (!s.products.some(function (p) { return p.id === 'p9'; })) {
      s.products.push({ id: 'p9', cat: 'c4', name: 'Celebration Cake', desc: 'Made to order · 48h notice.', price: 28, stock: 10, food: 'layer_cake', trackStock: false, isAvailable: true, costPrice: 9.5, lowStockThreshold: DEFAULT_LOW });
    }
    var p1 = null;
    s.products.forEach(function (p) { if (p.id === 'p1') p1 = p; });
    if (p1 && !p1.variants) p1.variants = [{ name: 'Small', price: 3.80 }, { name: 'Medium', price: 4.20 }, { name: 'Large', price: 4.80 }];
    var meta = {
      x1: { kind: 'stock', category: 'Inventory', note: 'Roaster delivery' },
      x2: { kind: 'stock', category: 'Inventory', note: 'Oat milk restock' },
      x3: { kind: 'stock', category: 'Supplies', note: 'Takeout cups' },
      x4: { kind: 'stock', category: 'Inventory', note: 'Bakery butter block' }
    };
    s.expenses = s.expenses || [];
    s.expenses.forEach(function (x) {
      var m = meta[x.id];
      if (x.kind === undefined) {
        if (m) { x.kind = m.kind; x.category = m.category; x.note = m.note; }
        else { x.kind = x.category ? 'burden' : 'stock'; x.category = x.category || 'Inventory'; }
      }
    });
    var hasX = function (id) { return s.expenses.some(function (x) { return x.id === id; }); };
    if (!hasX('x5')) s.expenses.push({ id: 'x5', kind: 'burden', name: 'Payment Terminal Fee', category: 'Taxes & Fees', qty: 1, unitPrice: 6.50, fixedMonthly: false, note: 'Monthly card terminal', date: '2026-12-22', createdAt: '2026-12-22T08:20:00' });
    if (!hasX('x6')) s.expenses.push({ id: 'x6', kind: 'burden', name: 'Monthly Utilities', category: 'Utilities', qty: 1, unitPrice: 18.00, fixedMonthly: true, note: 'Fixed monthly', date: '2026-12-22', createdAt: '2026-12-22T08:00:00' });
    s.salesHistory = s.salesHistory || [];
    if (!s.salesHistory.some(function (x) { return x.id === 's6'; })) {
      s.salesHistory.push({ id: 's6', type: 'sale', label: 'Ticket #A-038', number: '#A-038', customer: 'Rania B.', queue: 'Espresso Bar', qty: 0, amount: 4.00, date: '2026-12-22', time: '09:05', createdAt: '2026-12-22T09:05:00', method: 'Cash', items: [] });
    }
    return s;
  }

  enrichState(W.qState);
  if (W.QALART_CORE) {
    var core = W.QALART_CORE;
    var origSeedState = core.seedState;
    var origSeed = core.seed;
    if (typeof origSeedState === 'function') core.seedState = function () { return enrichState(origSeedState()); };
    if (typeof origSeed === 'function') core.seed = function () { return enrichState(origSeed()); };
  }

  /* ============================================================
     3. CATALOG — shared helpers
     ============================================================ */
  var FOOD_LIST = ['matcha_cup', 'coffee_cup', 'tea_pot', 'croissant', 'bread_loaf', 'baguette', 'burger', 'layer_cake'];
  var selectMode = false;
  var selMap = {};

  function catById(s, id) {
    var found = null;
    (s.categories || []).forEach(function (c) { if (c.id === id) found = c; });
    return found;
  }
  function activeCat(s) {
    var id = s.activeCatId || 'all';
    if (id === 'all') return 'all';
    return catById(s, id) ? id : 'all';
  }
  function defaultCatId(s) {
    var cats = (s.categories || []).filter(function (c) { return c.id !== 'all'; });
    return cats.length ? cats[0].id : 'all';
  }
  function tracked(p) { return p.trackStock !== false; }
  function available(p) { return p.isAvailable !== false; }
  function thresholdOf(p, s) {
    var n = Number(p.lowStockThreshold);
    if (!isFinite(n) || n < 0) n = Number((s && s.lowStockThreshold) || DEFAULT_LOW);
    return n;
  }
  function stockInfo(p, s) {
    var tr = tracked(p), n = Number(p.stock) || 0, thr = thresholdOf(p, s);
    return { tracked: tr, stock: n, thr: thr, out: tr && n <= 0, low: tr && n <= thr, unlimited: !tr };
  }
  function stockPillV2(p, s) {
    var si = stockInfo(p, s);
    if (si.unlimited) return '<span class="stock-pill unlim">∞ Unlimited</span>';
    if (si.out) return '<span class="stock-pill out">Out · 0</span>';
    if (si.low) return '<span class="stock-pill low">Low · ' + si.stock + '</span>';
    return '<span class="stock-pill">' + si.stock + ' in stock</span>';
  }
  function marginPctOf(p) {
    if (p.costPrice === null || p.costPrice === undefined || p.costPrice === '' || !isFinite(Number(p.costPrice))) return null;
    var price = Number(p.price) || 0;
    if (price <= 0) return null;
    return Math.round((price - Number(p.costPrice)) / price * 100);
  }
  function visibleProductsV2(s) {
    var catId = activeCat(s);
    var q = String(s.searchQuery || '').trim().toLowerCase();
    return (s.products || []).filter(function (p) {
      if (catId !== 'all' && p.cat !== catId) return false;
      if (!q) return true;
      var c = catById(s, p.cat);
      return [p.name, p.desc, c ? c.name : ''].join(' ').toLowerCase().indexOf(q) >= 0;
    });
  }
  function selectedIds() {
    var s = st();
    return Object.keys(selMap).filter(function (id) {
      return (s.products || []).some(function (p) { return p.id === id; });
    });
  }
  function findProduct(id) {
    var found = null;
    (st().products || []).forEach(function (p) { if (p.id === id) found = p; });
    return found;
  }
  function persistSel() {
    W.QALART_BIZ_SEL = { mode: selectMode, map: selMap };
  }

  /* ---- selection toolbar ---- */
  function selBarHtml(visible) {
    var ids = selectedIds();
    var allSel = visible.length > 0 && visible.every(function (p) { return !!selMap[p.id]; });
    return '<div class="bm-selbar">' +
      '<div class="bm-sel-top"><span class="bm-sel-count num">' + ids.length + ' selected</span>' +
        '<span class="row" style="gap:2px">' +
          '<button type="button" class="bm-sel-all" onclick="window.QALART_ACTIONS.bmSelectAll()">' + (allSel ? 'Clear' : 'Select all') + '</button>' +
          '<button type="button" class="icon-btn flat" style="width:29px;height:29px;flex-basis:29px" aria-label="Cancel selection" onclick="window.QALART_ACTIONS.bmToggleSelectMode()">' + I('close', 14) + '</button>' +
        '</span></div>' +
      '<div class="bm-sel-acts">' +
        '<button type="button" class="bm-sel-act" title="Move Category" onclick="window.QALART_ACTIONS.bmOpenMoveDialog()">' + I('store', 14) + ' Move</button>' +
        '<button type="button" class="bm-sel-act" title="Toggle Availability" onclick="window.QALART_ACTIONS.bmToggleSelectedAvail()">' + I('eye', 14) + ' Availability</button>' +
        '<button type="button" class="bm-sel-act danger" onclick="window.QALART_ACTIONS.bmAskDeleteSelected()">' + I('trash', 14) + ' Delete</button>' +
      '</div></div>';
  }

  function emptySearchHtml() {
    return '<div class="empty-state aui-stagger">' +
      '<div class="empty-art">' + (typeof W.qScene === 'function' ? W.qScene('empty_pantry') : '') + '</div>' +
      '<div class="empty-title">No matching items</div>' +
      '<div class="empty-text">Try another category or clear your search.</div>' +
      '<button type="button" class="btn soft aui-ripple" onclick="window.QALART_ACTIONS.opSetStoreCat(\'all\')">Show All</button>' +
    '</div>';
  }

  /* ---- Variant A (and C phone) cozy product cards ---- */
  function gridHtmlA(s, visible) {
    var pastel = ['bg-butter', 'bg-peach', 'bg-mint', 'bg-sky'];
    return '<div class="grid-2 aui-stagger" id="storeGrid">' + visible.map(function (p, idx) {
      var selected = !!selMap[p.id];
      var paused = !available(p);
      var mp = marginPctOf(p);
      var metaRight = '';
      if (!selectMode) {
        if (p.variants && p.variants.length) metaRight = '<span class="bm-pcard-meta num">' + p.variants.length + ' variants</span>';
        else if (mp !== null) metaRight = '<span class="bm-pcard-meta num">' + mp + '% margin</span>';
      }
      return '<div class="p-card bm-pcard' + (paused ? ' is-paused' : '') + (selected && selectMode ? ' is-selected' : '') + '" role="button" tabindex="0" data-id="' + E(p.id) + '"' +
        ' onclick="window.QALART_ACTIONS.bmProductTap(\'' + J(p.id) + '\')" oncontextmenu="event.preventDefault();window.QALART_ACTIONS.bmHoldProduct(\'' + J(p.id) + '\')"' +
        ' onkeydown="if(event.key===\'Enter\'){window.QALART_ACTIONS.bmProductTap(\'' + J(p.id) + '\')}">' +
        '<div class="p-illu ' + pastel[idx % pastel.length] + '">' + stockPillV2(p, s) +
          '<button type="button" class="bm-avail' + (paused ? ' off' : '') + '" aria-label="' + (paused ? 'Make available: ' : 'Pause availability: ') + E(p.name) + '" aria-pressed="' + (paused ? 'true' : 'false') + '"' +
            ' onclick="event.stopPropagation();window.QALART_ACTIONS.bmToggleAvail(\'' + J(p.id) + '\')"><i></i>' + (paused ? 'Paused' : 'Live') + '</button>' +
          F(p.food || 'coffee_cup', 68) +
        '</div>' +
        '<div class="p-name">' + E(p.name) + '</div>' +
        '<div class="p-foot" style="margin-top:auto"><span class="p-price num">' + M(p.price) + '</span>' + metaRight + '</div>' +
        (selectMode ? '<button type="button" class="aui-chk' + (selected ? ' on' : '') + '" aria-label="Select ' + E(p.name) + '" style="position:absolute;right:10px;bottom:10px;z-index:3" onclick="event.stopPropagation();window.QALART_ACTIONS.bmToggleSelectProduct(\'' + J(p.id) + '\')"><svg viewBox="0 0 24 24"><path d="M5 12.5 9.5 17 19 7.5"/></svg></button>' : '') +
      '</div>';
    }).join('') + '</div>';
  }

  /* ---- Variant B structured inventory rows ---- */
  function inventoryHtml(s, visible) {
    var cats = (s.categories || []).filter(function (c) { return c.id !== 'all'; });
    var groups = [];
    cats.forEach(function (c) {
      var items = visible.filter(function (p) { return p.cat === c.id; });
      if (items.length) groups.push({ name: c.name, items: items });
    });
    var orphans = visible.filter(function (p) { return !cats.some(function (c) { return c.id === p.cat; }); });
    if (orphans.length) groups.push({ name: 'Uncategorised', items: orphans });
    if (!groups.length) return emptySearchHtml();
    var thumbBg = ['var(--butter)', 'var(--peach)', 'var(--mint)', 'var(--sky)', 'var(--lav)'];
    return '<div class="inv-grid aui-stagger" id="storeInv">' + groups.map(function (g, gi) {
      var rows = g.items.map(function (p, ii) {
        var si = stockInfo(p, s);
        var paused = !available(p);
        var selected = !!selMap[p.id];
        var mp = marginPctOf(p);
        var margin = mp !== null
          ? '<span class="inv-dot">·</span><span class="inv-margin num">' + mp + '% margin</span>'
          : (si.unlimited ? '<span class="inv-dot">·</span><span>Made to order</span>' : '');
        var actions;
        if (selectMode) {
          actions = '<span class="aui-chk inv-pick' + (selected ? ' on' : '') + '" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5 9.5 17 19 7.5"/></svg></span>';
        } else {
          var stockCtl = si.unlimited
            ? '<span class="inv-stock unlim" title="Unlimited stock">∞</span>'
            : '<span class="inv-step">' +
                '<button type="button" class="inv-step-btn" aria-label="Decrease stock of ' + E(p.name) + '"' + (si.stock <= 0 ? ' disabled' : '') + ' onclick="event.stopPropagation();window.QALART_ACTIONS.bmStockStep(\'' + J(p.id) + '\',-1)">−</button>' +
                '<span class="inv-stock num' + (si.out ? ' out' : (si.low ? ' low' : '')) + '">' + si.stock + '</span>' +
                '<button type="button" class="inv-step-btn" aria-label="Increase stock of ' + E(p.name) + '" onclick="event.stopPropagation();window.QALART_ACTIONS.bmStockStep(\'' + J(p.id) + '\',1)">+</button>' +
              '</span>';
          actions = stockCtl + '<label class="q-sw" title="Available for ordering" onclick="event.stopPropagation()"><input type="checkbox" aria-label="Availability of ' + E(p.name) + '"' + (paused ? '' : ' checked') + ' onchange="event.stopPropagation();window.QALART_ACTIONS.bmSetAvail(\'' + J(p.id) + '\',this.checked)"><span></span></label>';
        }
        return '<div class="inv-row' + (paused ? ' is-paused' : '') + (selected && selectMode ? ' is-selected' : '') + '" role="button" tabindex="0" data-id="' + E(p.id) + '"' +
          ' onclick="window.QALART_ACTIONS.bmProductTap(\'' + J(p.id) + '\')" oncontextmenu="event.preventDefault();window.QALART_ACTIONS.bmHoldProduct(\'' + J(p.id) + '\')">' +
          '<span class="inv-thumb" style="background:' + thumbBg[(gi + ii) % thumbBg.length] + '">' + F(p.food || 'coffee_cup', 32) + '</span>' +
          '<span class="inv-mid"><span class="inv-name">' + E(p.name) + '</span><span class="inv-sub"><span class="num">' + M(p.price) + '</span>' + margin + '</span></span>' +
          '<span class="inv-actions">' + actions + '</span>' +
        '</div>';
      }).join('');
      return '<section class="inv-group"><div class="inv-cat-head"><span class="inv-cat-name">' + E(g.name) + '</span><span class="inv-count num">' + g.items.length + '</span></div>' +
        '<div class="card-group">' + rows + '</div></section>';
    }).join('') + '</div>';
  }

  /* ---- Store screen ---- */
  function renderStoreV2(s) {
    s = s || st();
    var v = variant();
    var wide = wideC();
    var emptyPreview = !!s.emptyPreview;
    var cats = s.categories || [];
    var products = s.products || [];
    var itemCount = emptyPreview ? 0 : products.length;
    var lowCount = emptyPreview ? 0 : products.filter(function (p) { var si = stockInfo(p, s); return si.tracked && si.low; }).length;
    var active = activeCat(s);
    var visible = emptyPreview ? [] : visibleProductsV2(s);
    var html = '<div class="screen' + (wide ? ' bm-wide' : '') + '" id="screen-store">';

    html += '<div class="q-bar"><div class="aui-tabs" id="storeCatTabs"><span class="aui-thumb"></span>' +
      (cats.length ? cats.map(function (c) {
        return '<button type="button" class="aui-tab' + (c.id === active ? ' active' : '') + '" onclick="window.QALART_ACTIONS.opSetStoreCat(\'' + J(c.id) + '\')"' +
          (c.id === 'all'
            ? ' oncontextmenu="event.preventDefault();window.QALART_ACTIONS.opSetStoreCat(\'all\');window.QALART_ACTIONS.opOpenPantryActionsSheet()"'
            : ' data-sort="cats" data-id="' + E(c.id) + '"') + '>' + E(c.name) + '</button>';
      }).join('') : '<button type="button" class="aui-tab active" oncontextmenu="event.preventDefault();window.QALART_ACTIONS.opOpenPantryActionsSheet()">All</button>') +
    '</div></div>';

    if (emptyPreview) {
      html += '<div class="empty-state aui-stagger" style="margin-top:12px">' +
        '<div class="empty-art">' + (typeof W.qScene === 'function' ? W.qScene('empty_pantry') : '') + '</div>' +
        '<div class="empty-title">Catalog is empty</div>' +
        '<div class="empty-text">Add a category, create an item, or import a CSV to stock your menu.</div>' +
        '<div class="btn-row" style="width:100%">' +
          '<button type="button" class="btn forest aui-ripple" onclick="window.QALART_ACTIONS.opOpenAddCategoryDialog()">+ Category</button>' +
          '<button type="button" class="btn soft aui-ripple" onclick="window.qNav(\'csv_import\')">Import CSV</button>' +
        '</div>' +
      '</div></div>';
      return html;
    }

    html += '<div class="bm-store-head">' +
      '<p class="q-meta num bm-meta">' + itemCount + ' items · ' + lowCount + ' low' + (v === 'B' ? '' : ' · hold to select') + '</p>' +
      '<div class="bm-store-tools">' +
        '<button type="button" class="icon-btn flat aui-ripple" aria-label="Import CSV" title="Import CSV" onclick="window.qNav(\'csv_import\')">' + I('upload', 16) + '</button>' +
        '<button type="button" class="bm-new-btn aui-ripple" onclick="window.QALART_ACTIONS.opOpenItemEditorSheet(\'\')">' + I('plus', 15) + ' New</button>' +
      '</div>' +
    '</div>';

    if (selectMode) html += selBarHtml(visible);

    var bodyHtml;
    if (v === 'B') bodyHtml = inventoryHtml(s, visible);
    else bodyHtml = visible.length ? gridHtmlA(s, visible) : emptySearchHtml();

    if (wide) {
      html += '<div class="bm-split bm-store-split">' +
        '<div class="bm-split-main">' + bodyHtml + '</div>' +
        editorPaneHtml(s) +
      '</div>';
    } else {
      html += bodyHtml;
    }
    html += '</div>';
    return html;
  }

  /* ============================================================
     4. ITEM EDITOR (sheet + Variant C docked pane)
     ============================================================ */
  function variantRowHtml(name, price) {
    return '<div class="ie-var-row">' +
      '<input class="input ie-var-name" maxlength="24" autocomplete="off" placeholder="Size or tier" aria-label="Variant name" value="' + E(name || '') + '">' +
      '<input class="input num ie-var-price" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00" aria-label="Variant price" value="' + E(price === '' || price == null ? '' : price) + '">' +
      '<button type="button" class="ie-var-del" aria-label="Remove variant" onclick="window.QALART_ACTIONS.bmRemoveVariant(this)">' + I('close', 14) + '</button>' +
    '</div>';
  }

  function editorFieldsHtml(p, isEdit, opts) {
    opts = opts || {};
    var s = st();
    var itemId = opts.id || '';
    var cats = (s.categories || []).filter(function (c) { return c.id !== 'all'; });
    var curCode = codeOf(s);
    var selFood = p.food || 'croissant';
    if (FOOD_LIST.indexOf(selFood) < 0) selFood = 'croissant';
    var isTracked = p.trackStock !== false;
    var isAvail = p.isAvailable !== false;
    var priceVal = (p.price === '' || p.price == null) ? '' : String(p.price);
    var costVal = (p.costPrice === '' || p.costPrice == null) ? '' : String(p.costPrice);
    var stockVal = p.stock == null ? 0 : p.stock;
    var thrVal = p.lowStockThreshold == null ? (s.lowStockThreshold || DEFAULT_LOW) : p.lowStockThreshold;
    var variants = Array.isArray(p.variants) ? p.variants.slice(0, 5) : [];
    var catOptions = cats.map(function (c) {
      return '<option value="' + E(c.id) + '"' + (c.id === p.cat ? ' selected' : '') + '>' + E(c.name) + '</option>';
    }).join('') || '<option value="all">All</option>';

    var marginText = 'Add a cost price to see gross margin';
    var marginCls = ' is-empty';
    if (costVal !== '' && isFinite(Number(costVal)) && priceVal !== '' && isFinite(Number(priceVal))) {
      var mm = Number(priceVal) - Number(costVal);
      var pp = Number(priceVal) > 0 ? Math.round(mm / Number(priceVal) * 100) : 0;
      marginText = (mm < 0 ? '− ' : '') + M(Math.abs(mm)) + ' / unit · ' + pp + '% margin';
      marginCls = mm < 0 ? ' is-neg' : '';
    }

    var delBlock = '';
    if (isEdit) {
      delBlock = '<div style="margin-top:10px">' +
        '<button type="button" class="btn danger-soft aui-ripple block" onclick="window.QALART_ACTIONS.opAskDeleteItem()">' + I('trash', 16) + ' Delete Item</button>' +
        '<div class="confirm-box" id="ieDelConfirm" hidden><span>Delete this item?</span>' +
          '<div class="confirm-actions">' +
            '<button type="button" class="btn soft sm" onclick="window.QALART_ACTIONS.opCancelDeleteItem()">Cancel</button>' +
            '<button type="button" class="btn danger sm" onclick="window.QALART_ACTIONS.opDeleteProduct(\'' + J(itemId) + '\')">Delete</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    }

    var primaryLbl = isEdit ? 'Save Changes' : 'Add Item';
    var actions;
    if (opts.docked) {
      actions = '<div class="ie-actions">' +
        '<button type="button" class="btn forest aui-ripple" onclick="window.QALART_ACTIONS.bmSaveItem(\'' + J(itemId) + '\',true)">+ Save &amp; Add Another</button>' +
        '<button type="button" class="btn soft aui-ripple" onclick="window.QALART_ACTIONS.bmSaveItem(\'' + J(itemId) + '\',false)">' + primaryLbl + '</button>' +
      '</div>';
    } else {
      actions = '<div class="ie-actions">' +
        '<button type="button" class="btn forest aui-ripple" onclick="window.QALART_ACTIONS.bmSaveItem(\'' + J(itemId) + '\',false)">' + primaryLbl + '</button>' +
        '<button type="button" class="btn soft aui-ripple" onclick="window.QALART_ACTIONS.bmSaveItem(\'' + J(itemId) + '\',true)">Save &amp; Add Another</button>' +
      '</div>';
    }

    return '<div class="label" style="margin-bottom:5px">Food Illustration</div>' +
      '<div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-bottom:11px">' +
        FOOD_LIST.map(function (f) {
          var on = f === selFood;
          return '<button type="button" data-food-pick="' + E(f) + '" aria-label="' + E(f.replace(/_/g, ' ')) + '" aria-pressed="' + (on ? 'true' : 'false') + '"' +
            ' onclick="window.QALART_ACTIONS.opPickDialogFood(this, \'ieFood\', \'' + J(f) + '\')"' +
            ' style="height:54px;border-radius:14px;border:1.5px solid ' + (on ? 'var(--forest)' : 'var(--edge)') + ';background:' + (on ? 'var(--mint)' : 'var(--card)') + ';display:grid;place-items:center">' + F(f, 34) + '</button>';
        }).join('') +
      '</div>' +
      '<input type="hidden" id="ieFood" value="' + E(selFood) + '">' +
      '<div class="card well" style="padding:12px;margin-bottom:11px">' +
        '<div class="row" style="gap:8px">' +
          '<button type="button" class="mini-pill" onclick="window.QALART_ACTIONS.opPhotoMode(\'camera\')">' + I('camera', 14) + ' Camera</button>' +
          '<button type="button" class="mini-pill" onclick="window.QALART_ACTIONS.opPhotoMode(\'gallery\')">' + I('image', 14) + ' Gallery</button>' +
          '<input type="hidden" id="iePhotoMode" value="illustration">' +
        '</div>' +
        '<div class="row-sub" id="iePhotoLabel" style="margin-top:8px;white-space:normal;line-height:1.4">Illustration mode active. Camera and Gallery are a photo mockup.</div>' +
      '</div>' +
      '<div class="field"><label class="label" for="ieName">Name</label>' +
        '<input class="input" id="ieName" maxlength="60" autocomplete="off" placeholder="e.g. Matcha Oat Latte" value="' + E(p.name || '') + '"></div>' +
      '<div class="field"><label class="label" for="ieDesc">Description<span class="bm-opt">optional</span></label>' +
        '<textarea class="input" id="ieDesc" maxlength="140" placeholder="Short description">' + E(p.desc || '') + '</textarea></div>' +
      '<div class="form-2">' +
        '<div class="field"><label class="label" for="iePrice">Price (' + E(curCode) + ')</label>' +
          '<input class="input num" id="iePrice" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00" value="' + E(priceVal) + '" oninput="window.QALART_ACTIONS.bmItemPricePreview()"></div>' +
        '<div class="field"><label class="label" for="ieCostPrice">Cost Price<span class="bm-opt">operator</span></label>' +
          '<input class="input num" id="ieCostPrice" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Optional" value="' + E(costVal) + '" oninput="window.QALART_ACTIONS.bmItemPricePreview()"></div>' +
      '</div>' +
      '<div class="bm-margin"><span class="bm-margin-ico">' + I('chart', 16) + '</span>' +
        '<span class="bm-margin-txt"><span class="bm-margin-lbl">Product Gross Margin</span>' +
          '<span class="bm-margin-val num' + marginCls + '" id="ieMarginLive">' + E(marginText) + '</span></span></div>' +
      '<div class="field"><div class="bm-label-row"><label class="label" for="ieCat">Category</label>' +
          '<button type="button" class="bm-text-add" onclick="window.QALART_ACTIONS.bmItemNewCatToggle()">' + I('plus', 13) + ' New Category</button></div>' +
        '<select class="input" id="ieCat">' + catOptions + '</select>' +
        '<div class="bm-inline-add is-hidden" id="ieNewCatWrap">' +
          '<input class="input" id="ieNewCat" maxlength="32" autocomplete="off" placeholder="New category name, e.g. Cold Bar" aria-label="New category name">' +
          '<button type="button" class="btn soft aui-ripple" onclick="window.QALART_ACTIONS.bmItemAddCategory()">Add</button>' +
        '</div>' +
        '<div class="form-err" id="ieNewCatErr" hidden style="margin-top:6px"></div>' +
      '</div>' +
      '<div class="card-group bm-switches">' +
        '<div class="set-row"><span class="row-sq bg-mint">' + I('archive', 18) + '</span>' +
          '<span class="row-txt"><span class="row-title">Track stock</span><span class="row-sub">Off = unlimited ∞ for services or made-to-order</span></span>' +
          '<label class="q-sw"><input type="checkbox" id="ieTrackStock"' + (isTracked ? ' checked' : '') + ' onchange="window.QALART_ACTIONS.bmItemTrackToggle(this.checked)"><span></span></label></div>' +
        '<div class="set-row"><span class="row-sq bg-sky">' + I('eye', 18) + '</span>' +
          '<span class="row-txt"><span class="row-title">Available for ordering</span><span class="row-sub">Paused items stay in Catalog but cannot be ordered</span></span>' +
          '<label class="q-sw"><input type="checkbox" id="ieAvailable"' + (isAvail ? ' checked' : '') + '><span></span></label></div>' +
      '</div>' +
      '<div class="bm-stock-wrap' + (isTracked ? '' : ' is-hidden') + '" id="ieStockWrap">' +
        '<div class="field" style="margin-bottom:0"><label class="label" for="ieStock">Stock on hand</label>' +
          '<div class="qty-stepper">' +
            '<button type="button" class="qty-btn" aria-label="Decrease stock" onclick="window.QALART_ACTIONS.bmItemStockField(-1)">−</button>' +
            '<input id="ieStock" class="qty-val num" type="number" min="0" step="1" inputmode="numeric" value="' + E(stockVal) + '" aria-label="Stock on hand">' +
            '<button type="button" class="qty-btn" aria-label="Increase stock" onclick="window.QALART_ACTIONS.bmItemStockField(1)">+</button>' +
          '</div></div>' +
        '<div class="field" style="margin-bottom:0"><label class="label" for="ieLowThresh">Low-stock alert</label>' +
          '<input class="input num" id="ieLowThresh" type="number" min="0" step="1" inputmode="numeric" value="' + E(thrVal) + '"></div>' +
      '</div>' +
      '<div class="bm-unlim-note' + (isTracked ? ' is-hidden' : '') + '" id="ieUnlimNote"><b>∞</b><span>Unlimited stock — shown as <strong>Made to order</strong> in Catalog. No stock stepper or low-stock alerts.</span></div>' +
      '<div class="aui-acc bm-var-acc" id="ieVarAcc" data-open="' + (variants.length ? 'true' : 'false') + '">' +
        '<button type="button" class="aui-acc-btn" aria-expanded="' + (variants.length ? 'true' : 'false') + '" onclick="window.QALART_UI.toggleAcc(this)">' +
          '<span class="bm-var-head"><span class="bm-var-ico">' + I('bag', 16) + '</span><span>Item Variants</span><span class="bm-var-count num" id="ieVarCount">' + variants.length + ' / 5</span><span class="bm-opt">optional</span></span>' +
          '<span class="chev">' + I('chevron_down', 18) + '</span>' +
        '</button>' +
        '<div class="aui-acc-body"><div class="aui-acc-clip"><div class="aui-acc-in">' +
          '<div id="ieVarList">' + variants.map(function (v) { return variantRowHtml(v.name, v.price); }).join('') + '</div>' +
          '<button type="button" class="bm-var-add" id="ieVarAdd" onclick="window.QALART_ACTIONS.bmAddVariant()"' + (variants.length >= 5 ? ' disabled' : '') + '>' + I('plus', 14) + ' Add variant</button>' +
          '<p class="bm-note" style="margin:8px 2px 0">Each size or tier carries its own price. Up to 5 variants; the base price stays the default.</p>' +
        '</div></div></div>' +
      '</div>' +
      '<div class="form-err" id="ieErr" hidden></div>' +
      delBlock +
      actions;
  }

  function buildEditorSheetHtml(id) {
    var s = st();
    var editing = null;
    if (id) (s.products || []).forEach(function (p) { if (p.id === id) editing = p; });
    var p = editing || { cat: defaultCatId(s), name: '', desc: '', price: '', stock: 10, food: 'croissant', trackStock: true, isAvailable: true };
    return sheetTop(editing ? 'Edit Item' : 'New Item') + editorFieldsHtml(p, !!editing, { docked: false, id: id || '' });
  }

  function editorPaneHtml(s) {
    var id = s.editorItemId || '';
    var editing = null;
    if (id) (s.products || []).forEach(function (p) { if (p.id === id) editing = p; });
    var p = editing || { cat: defaultCatId(s), name: '', desc: '', price: '', stock: 10, food: 'croissant', trackStock: true, isAvailable: true };
    return '<aside class="bm-editor-pane" aria-label="Quick item editor"><div class="bm-editor-inner">' +
      '<div class="bm-editor-head"><span class="bm-editor-kicker"><i></i>Quick Item Editor</span><span class="bm-col-chip">Docked · Catalog stays in view</span></div>' +
      '<h3 class="bm-editor-title">' + (editing ? 'Edit · ' + E(editing.name) : 'New Item') + '</h3>' +
      editorFieldsHtml(p, !!editing, { docked: true, id: editing ? id : '' }) +
    '</div></aside>';
  }

  A.opOpenItemEditorSheet = function (id) {
    var s = st();
    if (wideC() && s.current === 'store') {
      s.editorItemId = id || '';
      rerender();
      return;
    }
    openSheet(buildEditorSheetHtml(id || ''), 'itemeditor');
  };

  A.bmProductTap = function (id) {
    if (selectMode) { A.bmToggleSelectProduct(id); return; }
    A.opOpenItemEditorSheet(id);
  };
  A.opProductCardTap = function (id) { A.bmProductTap(id); };
  A.bmHoldProduct = function (id) {
    if (selectMode) return;
    selectMode = true; selMap = {}; selMap[id] = true;
    rerender();
  };
  A.opHoldProduct = function (id) { A.bmHoldProduct(id); };
  A.bmToggleSelectMode = function () {
    selectMode = !selectMode; selMap = {};
    rerender();
  };
  A.opToggleSelectMode = function () { A.bmToggleSelectMode(); };
  A.bmToggleSelectProduct = function (id) {
    if (selMap[id]) delete selMap[id]; else selMap[id] = true;
    rerender();
  };
  A.opToggleSelectProduct = function (id) { A.bmToggleSelectProduct(id); };
  A.bmSelectAll = function () {
    var s = st();
    var visible = visibleProductsV2(s);
    var allSel = visible.length > 0 && visible.every(function (p) { return !!selMap[p.id]; });
    selMap = {};
    if (!allSel) visible.forEach(function (p) { selMap[p.id] = true; });
    rerender();
  };
  A.opSelectAllProducts = function () { A.bmSelectAll(); };

  A.bmToggleAvail = function (id) {
    if (selectMode) { A.bmToggleSelectProduct(id); return; }
    var p = findProduct(id);
    if (!p) return;
    p.isAvailable = !available(p);
    rerender();
    toast(p.isAvailable ? 'Item available' : 'Item paused', p.name, 'ok');
  };
  A.bmSetAvail = function (id, on) {
    var p = findProduct(id);
    if (!p) return;
    p.isAvailable = !!on;
    rerender();
    toast(on ? 'Item available' : 'Item paused', p.name + (on ? ' · live for ordering' : ' · still in Catalog'), 'ok');
  };
  A.bmStockStep = function (id, delta) {
    var p = findProduct(id);
    if (!p || !tracked(p)) return;
    var cur = Number(p.stock) || 0;
    var next = Math.max(0, cur + Number(delta || 0));
    if (next === cur) return;
    p.stock = next;
    rerender();
  };

  /* ---- bulk actions ---- */
  A.bmToggleSelectedAvail = function () {
    var ids = selectedIds();
    if (!ids.length) return;
    var targets = (st().products || []).filter(function (p) { return ids.indexOf(p.id) >= 0; });
    var allOn = targets.every(function (p) { return available(p); });
    var snap = targets.map(function (p) { return { id: p.id, isAvailable: available(p) }; });
    targets.forEach(function (p) { p.isAvailable = !allOn; });
    rerender();
    toast(allOn ? 'Items paused' : 'Items available', ids.length + (ids.length === 1 ? ' item' : ' items') + (allOn ? ' · still in Catalog, unavailable to order' : ' · back for ordering'), 'ok', 'Undo', function () {
      (st().products || []).forEach(function (p) {
        var f = snap.filter(function (x) { return x.id === p.id; })[0];
        if (f) p.isAvailable = f.isAvailable;
      });
      rerender();
    });
  };
  A.bmOpenMoveDialog = function () {
    var s = st();
    var ids = selectedIds();
    if (!ids.length) return;
    var cats = (s.categories || []).filter(function (c) { return c.id !== 'all'; });
    var list = cats.map(function (c) {
      var count = (s.products || []).filter(function (p) { return p.cat === c.id; }).length;
      return '<button type="button" class="sheet-opt aui-ripple" onclick="window.QALART_ACTIONS.bmMoveSelected(\'' + J(c.id) + '\')">' +
        '<span class="row-sq bg-mint" style="padding:0;overflow:hidden">' + F(c.food || 'croissant', 32) + '</span>' +
        '<span class="row-txt"><span class="row-title">' + E(c.name) + '</span><span class="row-sub num">' + count + ' item' + (count === 1 ? '' : 's') + '</span></span>' +
        '<span class="act-circle soft">' + I('chevron_right', 16) + '</span></button>';
    }).join('');
    openDialog('<div class="bm-dialog">' +
      '<div class="bm-dialog-head"><span class="row-sq bg-butter">' + I('store', 20) + '</span><h3 class="dlg-title">Move ' + ids.length + ' item' + (ids.length === 1 ? '' : 's') + '</h3></div>' +
      '<p class="bm-dialog-note">Choose the category these items should live under.</p>' +
      '<div class="bm-dialog-list">' + (list || '<div class="bm-bd-empty">No categories yet.</div>') + '</div>' +
    '</div>');
  };
  A.bmMoveSelected = function (catId) {
    var s = st();
    var ids = selectedIds();
    var cat = catById(s, catId);
    if (!ids.length || !cat) return;
    var snap = (s.products || []).filter(function (p) { return ids.indexOf(p.id) >= 0; }).map(function (p) { return { id: p.id, cat: p.cat }; });
    (s.products || []).forEach(function (p) { if (ids.indexOf(p.id) >= 0) p.cat = catId; });
    closeDialog();
    selectMode = false; selMap = {};
    rerender();
    toast('Items moved', ids.length + ' item' + (ids.length === 1 ? '' : 's') + ' → ' + cat.name, 'ok', 'Undo', function () {
      (st().products || []).forEach(function (p) {
        var f = snap.filter(function (x) { return x.id === p.id; })[0];
        if (f) p.cat = f.cat;
      });
      rerender();
    });
  };
  A.bmAskDeleteSelected = function () {
    var ids = selectedIds();
    if (!ids.length) return;
    openDialog('<div class="dlg-pop">' +
      '<span class="dlg-ico bg-peach">' + I('trash', 24) + '</span>' +
      '<h3 class="dlg-title">Delete ' + ids.length + ' item' + (ids.length === 1 ? '' : 's') + '?</h3>' +
      '<p class="dlg-text">Selected items will be removed from the Catalog.</p>' +
      '<div class="btn-row">' +
        '<button type="button" class="btn soft aui-ripple" onclick="window.qCloseDialog()">Keep</button>' +
        '<button type="button" class="btn danger aui-ripple" onclick="window.QALART_ACTIONS.bmDeleteSelected()">Delete</button>' +
      '</div></div>');
  };
  A.opConfirmDeleteSelected = function () { A.bmAskDeleteSelected(); };
  A.bmDeleteSelected = function () {
    var s = st();
    var ids = selectedIds();
    if (!ids.length) { closeDialog(); return; }
    var snapshot = (s.products || []).slice();
    s.products = (s.products || []).filter(function (p) { return ids.indexOf(p.id) < 0; });
    if (s.editorItemId && ids.indexOf(s.editorItemId) >= 0) s.editorItemId = '';
    closeDialog();
    selectMode = false; selMap = {};
    rerender();
    toast('Items deleted', ids.length + ' removed from Catalog', 'ok', 'Undo', function () {
      st().products = snapshot;
      rerender();
    });
  };
  A.opDeleteSelectedProducts = function () { A.bmDeleteSelected(); };

  /* ---- editor live helpers ---- */
  A.bmItemPricePreview = function () {
    var el = byId('ieMarginLive');
    if (!el) return;
    var priceRaw = val('iePrice', '').trim();
    var costRaw = val('ieCostPrice', '').trim();
    var price = Number(priceRaw), cost = Number(costRaw);
    if (costRaw === '' || !isFinite(cost) || cost < 0) {
      el.textContent = 'Add a cost price to see gross margin';
      el.className = 'bm-margin-val num is-empty';
      return;
    }
    if (priceRaw === '' || !isFinite(price) || price < 0) {
      el.textContent = 'Enter a selling price to see gross margin';
      el.className = 'bm-margin-val num is-empty';
      return;
    }
    var m = price - cost;
    var pct = price > 0 ? Math.round(m / price * 100) : 0;
    el.textContent = (m < 0 ? '− ' : '') + M(Math.abs(m)) + ' / unit · ' + pct + '% margin';
    el.className = 'bm-margin-val num' + (m < 0 ? ' is-neg' : '');
  };
  A.opItemPricePreview = function () { A.bmItemPricePreview(); };
  A.bmItemTrackToggle = function (on) {
    show('ieStockWrap', !!on);
    show('ieUnlimNote', !on);
  };
  A.bmItemStockField = function (delta) {
    var cur = parseInt(val('ieStock', '0'), 10);
    if (!isFinite(cur)) cur = 0;
    var el = byId('ieStock');
    if (el) el.value = String(Math.max(0, cur + Number(delta || 0)));
  };
  A.opItemStockStep = function (delta) { A.bmItemStockField(delta); };
  A.bmItemNewCatToggle = function () {
    var wrap = byId('ieNewCatWrap');
    if (!wrap) return;
    var opening = wrap.classList.contains('is-hidden');
    show('ieNewCatWrap', opening);
    if (opening) focusId('ieNewCat');
  };
  A.bmItemAddCategory = function () {
    var s = st();
    s.categories = s.categories || [];
    var errEl = byId('ieNewCatErr');
    var inp = byId('ieNewCat');
    function fail(msg) {
      if (errEl) { errEl.textContent = msg; errEl.hidden = false; errEl.style.display = 'block'; }
      if (inp) { try { inp.focus(); } catch (e) {} }
    }
    var name = inp ? String(inp.value || '').trim() : '';
    if (!name) { fail('Enter a category name.'); return; }
    if (name.length > 32) { fail('Keep category names to 32 characters.'); return; }
    var catCount = s.categories.filter(function (c) { return c.id !== 'all'; }).length;
    if (catCount >= 20) { fail('Category limit reached (20). Remove one from Pantry Actions first.'); return; }
    if (s.categories.some(function (c) { return String(c.name || '').toLowerCase() === name.toLowerCase(); })) { fail('A category with that name already exists.'); return; }
    var cat = { id: nextIdFor(s.categories, 'c'), name: name, food: 'bread_loaf' };
    s.categories.push(cat);
    var sel = byId('ieCat');
    if (sel) {
      if (sel.options.length === 1 && sel.options[0].value === 'all') sel.innerHTML = '';
      var opt = document.createElement('option');
      opt.value = cat.id; opt.textContent = name;
      sel.appendChild(opt);
      sel.value = cat.id;
    }
    if (errEl) { errEl.hidden = true; errEl.style.display = 'none'; }
    if (inp) inp.value = '';
    show('ieNewCatWrap', false);
    toast('Category added', name, 'ok');
  };
  A.bmAddVariant = function () {
    var list = byId('ieVarList');
    if (!list) return;
    var rows = list.querySelectorAll('.ie-var-row');
    if (rows.length >= 5) { toast('Up to 5 variants', 'Remove one to add another.', 'warn'); return; }
    list.insertAdjacentHTML('beforeend', variantRowHtml('', ''));
    var all = list.querySelectorAll('.ie-var-row');
    var last = all[all.length - 1];
    if (last) { var inp = last.querySelector('.ie-var-name'); if (inp) try { inp.focus(); } catch (e) {} }
    var cnt = byId('ieVarCount'); if (cnt) cnt.textContent = all.length + ' / 5';
    var add = byId('ieVarAdd'); if (add) add.disabled = all.length >= 5;
  };
  A.bmRemoveVariant = function (btn) {
    var row = btn && btn.closest ? btn.closest('.ie-var-row') : null;
    if (!row || !row.parentNode) return;
    row.parentNode.removeChild(row);
    var list = byId('ieVarList');
    var n = list ? list.querySelectorAll('.ie-var-row').length : 0;
    var cnt = byId('ieVarCount'); if (cnt) cnt.textContent = n + ' / 5';
    var add = byId('ieVarAdd'); if (add) add.disabled = n >= 5;
  };

  function saveEditor(id, addAnother) {
    var s = st();
    var editing = null;
    if (id) (s.products || []).forEach(function (p) { if (p.id === id) editing = p; });
    if (id && !editing) return;
    var docked = wideC() && s.current === 'store';
    function fail(msg, focus) {
      var el = byId('ieErr');
      if (el) { el.textContent = msg; el.hidden = false; el.style.display = 'block'; }
      if (focus) { var f = byId(focus); if (f) try { f.focus(); } catch (e) {} }
    }
    var name = val('ieName', '').trim();
    var desc = val('ieDesc', '').trim();
    var priceRaw = val('iePrice', '').trim();
    var price = Number(priceRaw);
    var costRaw = val('ieCostPrice', '').trim();
    var cost = costRaw === '' ? null : Number(costRaw);
    var isTracked = checked('ieTrackStock', true);
    var isAvail = checked('ieAvailable', true);
    var stockRaw = val('ieStock', '').trim();
    var stock = Number(stockRaw);
    var thrRaw = val('ieLowThresh', '').trim();
    var thr = thrRaw === '' ? DEFAULT_LOW : Number(thrRaw);
    var cat = val('ieCat', 'all') || 'all';
    var food = val('ieFood', 'croissant') || 'croissant';
    if (FOOD_LIST.indexOf(food) < 0) food = 'croissant';

    if (!name) { fail('Enter an item name.', 'ieName'); return; }
    if (name.length > 60) { fail('Keep the item name to 60 characters.', 'ieName'); return; }
    if (priceRaw === '' || !isFinite(price) || price < 0) { fail('Price must be zero or more.', 'iePrice'); return; }
    price = r2(price);
    if (costRaw !== '' && (!isFinite(cost) || cost < 0)) { fail('Cost price must be zero or more, or left blank.', 'ieCostPrice'); return; }
    if (cost !== null) cost = r2(cost);
    if (isTracked) {
      if (stockRaw === '' || !isFinite(stock) || stock < 0 || Math.floor(stock) !== stock) { fail('Stock must be a whole number zero or more.', 'ieStock'); return; }
      if (thrRaw === '' || !isFinite(thr) || thr < 0 || Math.floor(thr) !== thr) { fail('Low-stock alert must be a whole number zero or more.', 'ieLowThresh'); return; }
    }
    var host = docked ? byId('phoneBody') : byId('sheetBody');
    var vRows = host ? host.querySelectorAll('.ie-var-row') : [];
    var variants = [];
    for (var i = 0; i < vRows.length; i++) {
      var vn = vRows[i].querySelector('.ie-var-name');
      var vpEl = vRows[i].querySelector('.ie-var-price');
      var nval = vn ? String(vn.value || '').trim() : '';
      var pval = vpEl ? String(vpEl.value || '').trim() : '';
      if (!nval && !pval) continue;
      if (!nval) { fail('Name each variant, or remove the blank one.', null); return; }
      var pn = Number(pval);
      if (pval === '' || !isFinite(pn) || pn < 0) { fail('Variant "' + nval + '" needs a price of zero or more.', null); return; }
      variants.push({ name: nval.slice(0, 24), price: r2(pn) });
    }
    if (variants.length > 5) { fail('Up to 5 item variants.', null); return; }
    if (!editing && (s.products || []).length >= 200) { fail('Catalog limit reached (200 items). Delete an item before adding more.', null); return; }

    var rec = {
      cat: cat, name: name, desc: desc, price: price,
      /* untracked items keep a small positive fallback so untouched screens (guest menu, ticket tray) never call them "Out" */
      stock: isTracked ? stock : 10,
      trackStock: isTracked, isAvailable: isAvail,
      lowStockThreshold: isTracked ? thr : DEFAULT_LOW,
      food: food, costPrice: cost, variants: variants
    };
    var savedId = id;
    if (editing) {
      Object.keys(rec).forEach(function (k) { editing[k] = rec[k]; });
    } else {
      s.products = s.products || [];
      savedId = nextIdFor(s.products, 'p');
      rec.id = savedId;
      s.products.push(rec);
      if (cat !== 'all') s.activeCatId = cat;
    }
    var errEl = byId('ieErr');
    if (errEl) { errEl.hidden = true; errEl.style.display = 'none'; }

    if (docked) {
      if (addAnother) {
        s.editorItemId = '';
        rerender();
        toast(editing ? 'Changes saved' : 'Item added', name + ' · ' + M(price) + ' · ready for the next one', 'ok');
      } else {
        s.editorItemId = savedId;
        rerender();
        toast(editing ? 'Item updated' : 'Item added', name + ' · ' + M(price), 'ok');
      }
      return;
    }
    closeSheet();
    if (addAnother) {
      rerender();
      openSheet(buildEditorSheetHtml(''), 'itemeditor');
      toast(editing ? 'Changes saved' : 'Item added', name + ' · ' + M(price) + ' · add another', 'ok');
    } else {
      rerender();
      toast(editing ? 'Item updated' : 'Item added', name + ' · ' + M(price), 'ok');
    }
  }
  A.bmSaveItem = function (id, addAnother) { saveEditor(id || '', !!addAnother); };
  A.opSaveItem = function (id) { saveEditor(id || '', false); };

  /* ============================================================
     5. CSV IMPORT v2
     ============================================================ */
  var CSV_HEADER_V2 = 'Category,Name,Price,Description,Stock,Cost Price,Available';
  var CSV_ROWS_V2 = [
    { category: 'Cold Bar', name: 'Mint Lemonade', desc: 'Sparkling lemonade with fresh mint.', price: 3.80, stock: 10, costPrice: 1.10, available: 'yes', food: 'juice_glass' },
    { category: 'Bakery', name: 'Cinnamon Roll', desc: 'Soft brioche roll with cinnamon glaze.', price: 3.25, stock: 8, costPrice: 0.95, available: 'yes', food: 'croissant' },
    { category: 'Kitchen', name: 'Tomato Basil Soup', desc: 'Slow-simmered tomato soup with basil.', price: 5.40, stock: 6, costPrice: 1.85, available: 'yes', food: 'tea_pot' },
    { category: 'Sweets', name: 'Pistachio Baklava', desc: 'Flaky layers with pistachio cream.', price: 5.75, stock: 4, costPrice: 2.10, available: 'no', food: 'layer_cake' }
  ];
  var CSV_ERR_V2 = [
    { row: 2, col: 'Category', reason: 'Category "Snacks" is missing. Create it first or fix the spelling.' },
    { row: 3, col: 'Price', reason: 'Price must be a number, like 3.80.' },
    { row: 4, col: 'Stock', reason: 'Stock must be a whole number zero or more.' },
    { row: 5, col: 'Columns', reason: 'Name is required. Expected at least Category, Name, Price.' }
  ];
  var csvModeV2 = 'valid';
  var csvTimerV2 = null;

  function csvCatFood(name) {
    var n = String(name || '').toLowerCase();
    if (n.indexOf('drink') >= 0 || n.indexOf('bar') >= 0 || n.indexOf('coffee') >= 0 || n.indexOf('tea') >= 0 || n.indexOf('cold') >= 0) return 'coffee_cup';
    if (n.indexOf('bak') >= 0 || n.indexOf('pastry') >= 0 || n.indexOf('bread') >= 0) return 'croissant';
    if (n.indexOf('kitchen') >= 0 || n.indexOf('grill') >= 0 || n.indexOf('food') >= 0) return 'burger';
    if (n.indexOf('sweet') >= 0 || n.indexOf('dessert') >= 0 || n.indexOf('cake') >= 0) return 'layer_cake';
    return 'bread_loaf';
  }

  function renderCsvImportV2(s) {
    s = s || st();
    var job = s.csvJob || null;
    var running = !!(job && job.pct < 100);
    var totalProducts = (s.products || []).length;
    var maxProducts = 200;
    var remainingCap = Math.max(0, maxProducts - totalProducts);
    var catCount = (s.categories || []).filter(function (c) { return c.id !== 'all'; }).length;
    var dup = s.csvDupMode === 'skip' ? 'skip' : 'update';
    var html = '<div class="screen" id="screen-csv-import">';

    html += '<div class="sub-top">' +
      '<button type="button" class="icon-btn flat" aria-label="Back" onclick="window.qBack(\'store\')">' + I('back', 18) + '</button>' +
      '<h2 class="sub-title">Import CSV</h2>' +
      '<div class="sub-spacer"></div>' +
    '</div>';

    html += '<div class="csv-rules">' +
      '<span class="csv-rule">' + I('bag', 13) + '<b class="num">200</b> items max</span>' +
      '<span class="csv-rule">' + I('store', 13) + '<b class="num">20</b> categories</span>' +
      '<span class="csv-rule">' + I('upload', 13) + '<b class="num">100</b> rows / file</span>' +
      '<span class="csv-rule">' + I('check', 13) + '<b>3</b> required cols</span>' +
    '</div>';

    if (job) {
      html += '<div class="csv-prog aui-stagger">' +
        '<div class="row-between">' +
          '<span class="row-title">' + (running ? 'Importing in background…' : 'Import complete') + '</span>' +
          '<span class="chip ' + (running ? 'butter' : 'mint') + ' num">' + job.pct + '%</span>' +
        '</div>' +
        '<div class="csv-prog-bar"><div class="csv-prog-fill" style="width:' + job.pct + '%"></div></div>' +
        '<div class="row-sub">' + (running
          ? ('Added ' + job.done + ' of ' + job.total + ' items in small server-throttled batches. You can leave this page and return anytime.')
          : ('All ' + job.total + ' items added to your Catalog. You can upload another CSV now.')) + '</div>' +
      '</div>';
    }

    html += '<label class="card aui-ripple aui-stagger" ' + (running
      ? 'style="opacity:.55;pointer-events:none;display:flex;flex-direction:column;align-items:center;text-align:center;gap:6px;padding:20px 16px;border:2px dashed var(--line);background:var(--card);margin-bottom:10px"'
      : 'for="csvFile" style="display:flex;flex-direction:column;align-items:center;text-align:center;gap:6px;padding:20px 16px;border:2px dashed var(--sage);background:var(--card);cursor:pointer;margin-bottom:10px"') + '>' +
      '<span class="row-sq bg-mint" style="width:50px;height:50px;flex-basis:50px;border-radius:17px">' + I('upload', 23) + '</span>' +
      '<span class="row-title" style="font-size:15px;white-space:normal">' + (running ? 'Upload locked until import hits 100%' : 'Drop CSV or tap to browse') + '</span>' +
      '<span class="row-sub" style="white-space:normal">Category, Name &amp; Price required · ' + remainingCap + ' of ' + maxProducts + ' item slots left</span>' +
      '<input type="file" id="csvFile" accept=".csv,text/csv" style="display:none"' + (running ? ' disabled' : ' onchange="window.QALART_ACTIONS.bmCsvFilePicked(this)"') + '>' +
    '</label>';

    html += '<button type="button" class="q-format bm-format" onclick="window.QALART_ACTIONS.bmCopyCsvHeader()" title="Copy sample header">' +
      '<span>' + E(CSV_HEADER_V2.replace(/,/g, ', ')) + '</span>' + I('copy', 15) + '</button>';

    html += '<div class="bm-csv-sample">' +
      '<button type="button" class="mini-pill" onclick="window.QALART_ACTIONS.bmDownloadSampleCsv()">' + I('download', 13) + ' Download Sample CSV</button>' +
      '<span class="bm-csv-hint">Only the first 3 columns are required</span>' +
    '</div>';

    html += '<div class="aui-tabs" id="csvPreviewTabs" style="margin:4px 0 10px"><span class="aui-thumb"></span>' +
      '<button type="button" class="aui-tab' + (csvModeV2 === 'valid' ? ' active' : '') + '" onclick="window.QALART_ACTIONS.bmCsvPreview(\'valid\')">Valid (' + CSV_ROWS_V2.length + ')</button>' +
      '<button type="button" class="aui-tab' + (csvModeV2 === 'errors' ? ' active' : '') + '" onclick="window.QALART_ACTIONS.bmCsvPreview(\'errors\')">Errors (' + CSV_ERR_V2.length + ')</button>' +
    '</div>';

    if (csvModeV2 === 'valid') {
      html += '<div class="stack aui-stagger">' +
        CSV_ROWS_V2.map(function (r, idx) {
          var tones = ['bg-mint', 'bg-sky', 'bg-butter', 'bg-peach', 'bg-lav'];
          return '<div class="row-card">' +
            '<span class="row-sq ' + tones[idx % tones.length] + '" style="padding:0;overflow:hidden">' + F(r.food, 34) + '</span>' +
            '<span class="row-txt">' +
              '<span class="row-title">' + E(r.name) + '</span>' +
              '<span class="row-sub">' + E(r.category) + ' · ' + E(r.desc) + '</span>' +
            '</span>' +
            '<span style="text-align:right;flex:0 0 auto">' +
              '<span class="row-title num" style="display:block">' + M(r.price) + '</span>' +
              '<span class="row-sub num" style="display:block">Stock ' + E(r.stock) + ' · cost ' + M(r.costPrice) + '</span>' +
            '</span>' +
          '</div>';
        }).join('') +
      '</div>';

      html += '<div class="bm-csv-dup">' +
        '<span class="bm-csv-dup-ico">' + I('refresh', 17) + '</span>' +
        '<span class="bm-remind-txt"><span class="row-title">Duplicate item names</span><span class="row-sub">Existing names in Catalog</span></span>' +
        '<div class="aui-tabs bm-csv-duptabs" id="csvDupTabs"><span class="aui-thumb"></span>' +
          '<button type="button" class="aui-tab' + (dup === 'update' ? ' active' : '') + '" aria-pressed="' + (dup === 'update' ? 'true' : 'false') + '" onclick="window.QALART_ACTIONS.bmCsvDup(\'update\')">Update</button>' +
          '<button type="button" class="aui-tab' + (dup === 'skip' ? ' active' : '') + '" aria-pressed="' + (dup === 'skip' ? 'true' : 'false') + '" onclick="window.QALART_ACTIONS.bmCsvDup(\'skip\')">Skip</button>' +
        '</div>' +
      '</div>';

      var blocked = running || remainingCap <= 0;
      html += '<div class="btn-row" style="margin-top:14px">' +
        '<button type="button" class="btn forest lg aui-ripple" onclick="window.QALART_ACTIONS.bmImportCsv()"' + (blocked ? ' disabled' : '') + '>' +
          (running ? 'Importing (' + job.pct + '%)…' : remainingCap <= 0 ? 'Catalog limit reached (200)' : 'Upload & Queue Import') +
        '</button>' +
      '</div>';
      if (remainingCap < CSV_ROWS_V2.length && remainingCap > 0) {
        html += '<p class="bm-note" style="text-align:center">Only ' + remainingCap + ' slot' + (remainingCap === 1 ? '' : 's') + ' left — the first ' + remainingCap + ' valid rows will be imported.</p>';
      }
      if (catCount >= 20) {
        html += '<p class="bm-note" style="text-align:center">Category limit reached (20) — rows with new categories will use your first category.</p>';
      }
    } else {
      html += '<div class="section-head" style="margin-top:4px">' +
        '<h3 class="section-title">Row Errors</h3>' +
        '<span class="count-pill num" style="background:var(--danger-bg);color:var(--danger)">' + CSV_ERR_V2.length + '</span>' +
      '</div>';
      html += '<div class="stack aui-stagger">' +
        CSV_ERR_V2.map(function (r) {
          return '<div class="card" style="padding:12px 14px">' +
            '<div class="row" style="gap:6px;margin-bottom:6px">' +
              '<span class="chip peach num">Row ' + E(r.row) + '</span>' +
              '<span class="chip danger">' + E(r.col) + '</span>' +
            '</div>' +
            '<div style="font-family:var(--font-body);font-weight:700;font-size:13px;line-height:1.4;color:var(--ink)">' + E(r.reason) + '</div>' +
          '</div>';
        }).join('') +
      '</div>';
      html += '<div class="info-banner danger" style="margin-top:12px">' + I('warning', 16) + ' 4 rows need fixes before import. Nothing was imported.</div>';
    }

    html += '</div>';
    return html;
  }

  A.bmCsvPreview = function (mode) { csvModeV2 = mode === 'errors' ? 'errors' : 'valid'; rerender(); };
  A.opCsvPreview = function (mode) { A.bmCsvPreview(mode); };
  A.bmCsvDup = function (mode) { st().csvDupMode = mode === 'skip' ? 'skip' : 'update'; rerender(); };
  A.bmCopyCsvHeader = function () {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') navigator.clipboard.writeText(CSV_HEADER_V2);
    } catch (e) { /* clipboard optional */ }
    toast('Header copied', CSV_HEADER_V2, 'ok');
  };
  A.opCopyCsvHeader = function () { A.bmCopyCsvHeader(); };
  A.bmCsvFilePicked = function () {
    csvModeV2 = 'valid';
    rerender();
    toast('CSV ready', '4 valid rows · 0 errors · queued preview', 'ok');
  };
  A.opCsvFilePicked = function () { A.bmCsvFilePicked(); };
  A.bmDownloadSampleCsv = function () {
    var lines = [CSV_HEADER_V2];
    CSV_ROWS_V2.forEach(function (r) {
      lines.push([r.category, r.name, r.price.toFixed(2), '"' + r.desc + '"', r.stock, r.costPrice.toFixed(2), r.available].join(','));
    });
    var text = lines.join('\r\n') + '\r\n';
    try {
      var blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = 'qalart-catalog-sample.csv';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) {} }, 2000);
      toast('Sample CSV downloaded', 'qalart-catalog-sample.csv · 4 rows', 'ok');
    } catch (e) {
      toast('Sample CSV ready', 'qalart-catalog-sample.csv', 'ok');
    }
  };
  A.bmImportCsv = function () {
    var s = st();
    if (s.csvJob && s.csvJob.pct < 100) return;
    s.categories = s.categories || [];
    s.products = s.products || [];
    var remaining = Math.max(0, 200 - s.products.length);
    if (remaining <= 0) { toast('Catalog limit reached', 'Maximum 200 items allowed', 'warn'); return; }
    var queueRows = CSV_ROWS_V2.slice(0, Math.min(remaining, 100));
    s.csvJob = { done: 0, total: queueRows.length, pct: 0 };
    s.emptyPreview = false;
    if (s.current !== 'csv_import') s.current = 'csv_import';
    rerender();
    toast('CSV uploaded', 'Importing gradually in background…', 'ok');
    if (csvTimerV2) clearInterval(csvTimerV2);
    csvTimerV2 = setInterval(function () {
      var cur = st();
      if (!cur || !cur.csvJob) { clearInterval(csvTimerV2); csvTimerV2 = null; return; }
      var idx = cur.csvJob.done;
      if (idx < queueRows.length) {
        var r = queueRows[idx];
        var dupMode = cur.csvDupMode === 'skip' ? 'skip' : 'update';
        var existing = null;
        (cur.products || []).forEach(function (p) { if (String(p.name || '').toLowerCase() === String(r.name).toLowerCase()) existing = p; });
        if (existing && dupMode === 'update') {
          existing.cat = existing.cat || 'all';
          existing.desc = r.desc; existing.price = r.price; existing.stock = r.stock;
          existing.costPrice = r.costPrice; existing.isAvailable = r.available !== 'no';
          existing.trackStock = true; existing.food = r.food || existing.food;
          if (existing.lowStockThreshold === undefined) existing.lowStockThreshold = DEFAULT_LOW;
        } else if (!existing) {
          var cat = null;
          (cur.categories || []).forEach(function (c) { if (String(c.name || '').toLowerCase() === String(r.category).toLowerCase()) cat = c; });
          if (!cat) {
            var catCount = (cur.categories || []).filter(function (c) { return c.id !== 'all'; }).length;
            if (catCount >= 20) cat = (cur.categories || []).filter(function (c) { return c.id !== 'all'; })[0] || null;
            if (!cat) { cat = { id: nextIdFor(cur.categories, 'c'), name: r.category, food: csvCatFood(r.category) }; cur.categories.push(cat); }
          }
          cur.products.push({
            id: nextIdFor(cur.products, 'p'),
            cat: cat.id, name: r.name, desc: r.desc, price: r.price, stock: r.stock, costPrice: r.costPrice,
            trackStock: true, isAvailable: r.available !== 'no', lowStockThreshold: DEFAULT_LOW, food: r.food || 'croissant'
          });
        }
        cur.csvJob.done = idx + 1;
        cur.csvJob.pct = Math.round((cur.csvJob.done / cur.csvJob.total) * 100);
        if (cur.current === 'csv_import' || cur.current === 'store') rerender();
      }
      if (cur.csvJob.done >= cur.csvJob.total) {
        clearInterval(csvTimerV2); csvTimerV2 = null;
        cur.csvJob.pct = 100;
        if (cur.current === 'csv_import' || cur.current === 'store') rerender();
        toast('CSV import 100% done', cur.csvJob.total + ' items added to Catalog', 'ok');
      }
    }, 750);
  };
  A.opImportCsvValid = function () { A.bmImportCsv(); };

  /* ============================================================
     6. COST SHEET — Operational Burden / Stock Purchase
     ============================================================ */
  var BURDEN_CATS = [
    { name: 'Rent', icon: 'home' },
    { name: 'Utilities', icon: 'sun' },
    { name: 'Salaries', icon: 'users' },
    { name: 'Maintenance', icon: 'tune' },
    { name: 'Supplies', icon: 'bag' },
    { name: 'Marketing', icon: 'share' },
    { name: 'Taxes & Fees', icon: 'receipt' },
    { name: 'Other', icon: 'more' }
  ];
  var CAT_HINT = { Rent: 'Shop Rent', Utilities: 'Electricity Bill', Salaries: 'Staff Salaries', Maintenance: 'Repairs & Maintenance', Supplies: 'Packaging Supplies', Marketing: 'Local Promotion', 'Taxes & Fees': 'Taxes & Fees', Other: '' };
  var CAT_DEFAULTS = Object.keys(CAT_HINT).map(function (k) { return CAT_HINT[k]; }).filter(Boolean);
  var expDraft = null;

  function defaultDraft() {
    return {
      editingId: '', mode: 'burden', category: 'Rent', name: '', amount: '', date: newEntryDate(), note: '',
      fixedMonthly: false, qty: '', unitCost: '', productId: '', replenish: true, updateCost: false,
      savePreset: false, newCatOpen: false
    };
  }
  function draftFromEntry(x) {
    var d = defaultDraft();
    var mode = kindOf(x);
    d.editingId = x.id; d.mode = mode; d.date = isISO(x.date) ? x.date : newEntryDate(); d.note = x.note || ''; d.name = x.name || '';
    if (mode === 'stock') {
      d.category = x.category || 'Inventory';
      d.qty = String(x.qty == null ? 1 : x.qty);
      d.unitCost = String(x.unitPrice == null ? '' : x.unitPrice);
      d.productId = x.productId || '';
      d.replenish = false; d.updateCost = false;
    } else {
      d.category = x.category || 'Other';
      d.amount = String(r2(expAmount(x)));
      d.fixedMonthly = !!x.fixedMonthly;
    }
    return d;
  }
  function openExpense(id, presetMode) {
    var s = st();
    expDraft = null;
    if (id) {
      var found = null;
      (s.expenses || []).forEach(function (x) { if (x.id === id) found = x; });
      if (!found) { toast('Entry not found', '', 'warn'); return; }
      expDraft = draftFromEntry(found);
    } else {
      expDraft = defaultDraft();
      if (presetMode === 'stock') { expDraft.mode = 'stock'; expDraft.category = 'Inventory'; expDraft.qty = '1'; }
    }
    openSheet(buildExpenseSheetHtml(), 'expense');
  }
  A.openExpenseModal = function (id, mode) { openExpense(id || '', mode); };
  A.bmLogBurden = function () { openExpense('', 'burden'); };

  function syncDraft() {
    if (!expDraft) return;
    if (expDraft.mode === 'burden') {
      var amtEl = byId('expAmount'); if (amtEl) expDraft.amount = String(amtEl.value);
      var nm = byId('expName'); if (nm) expDraft.name = String(nm.value);
      var cat = byId('expCategory'); if (cat) expDraft.category = String(cat.value) || 'Rent';
      var fx = byId('expFixed'); if (fx) expDraft.fixedMonthly = !!fx.checked;
    } else {
      var q = byId('expQty'); if (q) expDraft.qty = String(q.value);
      var u = byId('expUnitCost'); if (u) expDraft.unitCost = String(u.value);
      var nm2 = byId('expName'); if (nm2) expDraft.name = String(nm2.value);
      var pr = byId('expProduct'); if (pr) expDraft.productId = String(pr.value);
      var rp = byId('expReplenish'); if (rp) expDraft.replenish = !!rp.checked;
      var uc = byId('expUpdateCost'); if (uc) expDraft.updateCost = !!uc.checked;
    }
    var dt = byId('expDate'); if (dt) expDraft.date = String(dt.value) || todayISO();
    var nt = byId('expNote'); if (nt) expDraft.note = String(nt.value);
    var sp = byId('expSavePreset'); if (sp) expDraft.savePreset = !!sp.checked;
  }

  A.bmExpenseMode = function (mode) {
    if (!expDraft) return;
    syncDraft();
    mode = mode === 'stock' ? 'stock' : 'burden';
    if (mode !== expDraft.mode) {
      expDraft.mode = mode;
      expDraft.newCatOpen = false;
      if (mode === 'stock') { expDraft.category = 'Inventory'; if (!expDraft.qty) expDraft.qty = '1'; }
      else { expDraft.category = 'Rent'; if (!expDraft.amount) expDraft.amount = ''; }
    }
    openSheet(buildExpenseSheetHtml(), 'expense');
  };

  A.bmApplyPreset = function (pid) {
    if (!expDraft) return;
    syncDraft();
    var p = null;
    (st().presets || []).forEach(function (x) { if (x.id === pid) p = x; });
    if (!p) return;
    var isStock = p.kind === 'stock';
    expDraft.mode = isStock ? 'stock' : 'burden';
    expDraft.name = p.name || '';
    expDraft.category = p.category || (isStock ? 'Inventory' : 'Other');
    expDraft.note = p.note || '';
    expDraft.date = newEntryDate();
    expDraft.newCatOpen = false;
    if (isStock) {
      expDraft.productId = p.productId || '';
      expDraft.qty = String(p.qty == null ? 1 : p.qty);
      expDraft.unitCost = String(p.unitCost == null ? '' : p.unitCost);
      expDraft.replenish = !!p.productId;
      expDraft.updateCost = false;
    } else {
      expDraft.amount = String(p.amount == null ? '' : p.amount);
      expDraft.fixedMonthly = !!p.fixedMonthly;
      expDraft.productId = '';
    }
    openSheet(buildExpenseSheetHtml(), 'expense');
    focusId(isStock ? 'expQty' : 'expAmount', true);
  };

  A.bmPickCat = function (el) {
    if (!el) return;
    var name = el.getAttribute('data-bcat') || '';
    var wrap = el.parentNode;
    if (wrap && wrap.querySelectorAll) {
      var chips = wrap.querySelectorAll('[data-bcat]');
      for (var i = 0; i < chips.length; i++) {
        var on = chips[i] === el;
        chips[i].classList.toggle('on', on);
        try { chips[i].setAttribute('aria-pressed', on ? 'true' : 'false'); } catch (e) { /* ignore */ }
      }
    }
    var hidden = byId('expCategory'); if (hidden) hidden.value = name;
    setText('expFormulaCat', name);
    if (expDraft) expDraft.category = name;
    var nm = byId('expName');
    if (nm) {
      var cur = String(nm.value || '').trim();
      var hint = CAT_HINT[name] || '';
      var isDefaultLike = CAT_DEFAULTS.indexOf(cur) >= 0 || BURDEN_CATS.some(function (c) { return c.name === cur; }) ||
        (st().presets || []).some(function (p) { return p.kind !== 'stock' && p.name === cur; });
      if (hint && (!cur || isDefaultLike)) nm.value = hint;
      else if (!hint && isDefaultLike) nm.value = '';
    }
  };

  A.bmToggleNewCat = function () {
    if (!expDraft) return;
    syncDraft();
    expDraft.newCatOpen = !expDraft.newCatOpen;
    openSheet(buildExpenseSheetHtml(), 'expense');
    if (expDraft.newCatOpen) focusId('expNewCat');
  };
  A.bmAddBurdenCat = function () {
    var s = st();
    if (!expDraft) return;
    var inp = byId('expNewCat');
    var errEl = byId('expCatErr');
    var name = inp ? String(inp.value || '').trim() : '';
    function fail(msg) {
      if (errEl) { errEl.textContent = msg; errEl.hidden = false; errEl.style.display = 'block'; }
      if (inp) try { inp.focus(); } catch (e) {}
    }
    if (!name) { fail('Enter a custom category name.'); return; }
    if (name.length > 22) { fail('Keep custom category names to 22 characters.'); return; }
    var exists = BURDEN_CATS.some(function (c) { return c.name.toLowerCase() === name.toLowerCase(); }) ||
      (s.customBurdenCats || []).some(function (c) { return String(c).toLowerCase() === name.toLowerCase(); });
    if (exists) { fail('That category already exists.'); return; }
    if ((s.customBurdenCats || []).length >= 10) { fail('Up to 10 custom categories.'); return; }
    syncDraft();
    s.customBurdenCats = s.customBurdenCats || [];
    s.customBurdenCats.push(name);
    expDraft.category = name;
    expDraft.newCatOpen = false;
    expDraft.mode = 'burden';
    openSheet(buildExpenseSheetHtml(), 'expense');
  };

  A.bmExpenseCalc = function () {
    if (!expDraft) return;
    if (expDraft.mode === 'burden') {
      var a = Number(val('expAmount', '0'));
      if (!isFinite(a) || a < 0) a = 0;
      setText('expFormula', 'Direct amount');
      setText('expTotal', M(a));
    } else {
      var q = Number(val('expQty', '0')); if (!isFinite(q) || q < 0) q = 0;
      var u = Number(val('expUnitCost', '0')); if (!isFinite(u) || u < 0) u = 0;
      setText('expFormula', q + ' × ' + M(u));
      setText('expTotal', M(q * u));
    }
  };

  A.bmExpenseProductChange = function (sel) {
    if (!expDraft) return;
    var pid = sel ? String(sel.value || '') : '';
    expDraft.productId = pid;
    var card = byId('expLinkCard');
    var p = pid ? findProduct(pid) : null;
    var rp = byId('expReplenish');
    var uc = byId('expUpdateCost');
    if (!p) {
      if (card) card.classList.add('is-hidden');
      if (rp) { rp.checked = false; rp.disabled = true; }
      if (uc) { uc.disabled = true; }
      return;
    }
    if (card) card.classList.remove('is-hidden');
    var tr = tracked(p);
    setText('expLinkName', p.name || 'Catalog item');
    setText('expLinkSub', tr
      ? ((Number(p.stock) || 0) + ' in stock' + (p.costPrice !== null && p.costPrice !== undefined && p.costPrice !== '' ? ' · cost ' + M(p.costPrice) : ''))
      : 'Made to order · stock not tracked');
    var thumb = byId('expLinkThumb');
    if (thumb) thumb.innerHTML = F(p.food || 'coffee_cup', 30);
    if (rp) { rp.disabled = !tr; rp.checked = tr && expDraft.replenish; }
    if (uc) { uc.disabled = false; }
    var unitEl = byId('expUnitCost');
    if (unitEl && !String(unitEl.value || '').trim() && p.costPrice !== null && p.costPrice !== undefined && p.costPrice !== '') unitEl.value = String(p.costPrice);
    var nm = byId('expName');
    if (nm && p.name) {
      var cur = String(nm.value || '').trim();
      if (!cur || cur.indexOf('Restock · ') === 0) nm.value = 'Restock · ' + p.name;
    }
    A.bmExpenseCalc();
  };

  function catBtnHtml(c, on, layout) {
    var tone = c.tone;
    if (layout === 'tile') {
      return '<button type="button" class="bm-cat-tile' + (on ? ' on' : '') + '" data-bcat="' + E(c.name) + '" data-tone="' + tone + '" aria-pressed="' + (on ? 'true' : 'false') + '" onclick="window.QALART_ACTIONS.bmPickCat(this)">' +
        '<span class="bm-cat-tile-ico">' + I(c.icon, 16) + '</span><span class="bm-cat-tile-lbl">' + E(c.name) + '</span></button>';
    }
    return '<button type="button" class="bm-cat' + (on ? ' on' : '') + '" data-bcat="' + E(c.name) + '" data-tone="' + tone + '" aria-pressed="' + (on ? 'true' : 'false') + '" onclick="window.QALART_ACTIONS.bmPickCat(this)">' +
      '<span class="bm-cat-ico">' + I(c.icon, 14) + '</span><span>' + E(c.name) + '</span></button>';
  }

  function burdenCatsHtml(d, s) {
    var layout = variant() === 'B' ? 'tile' : 'chip';
    var all = BURDEN_CATS.map(function (c, i) { return { name: c.name, icon: c.icon, tone: i % 5 }; })
      .concat((s.customBurdenCats || []).slice(0, 10).map(function (name, i) { return { name: name, icon: 'star', tone: (i + 2) % 5 }; }));
    var btns = all.map(function (c) { return catBtnHtml(c, d.category === c.name, layout); }).join('');
    var ghost = layout === 'tile'
      ? '<button type="button" class="bm-cat-tile ghost" onclick="window.QALART_ACTIONS.bmToggleNewCat()"><span class="bm-cat-tile-ico">' + I('plus', 16) + '</span><span class="bm-cat-tile-lbl">Custom</span></button>'
      : '<button type="button" class="bm-cat ghost" onclick="window.QALART_ACTIONS.bmToggleNewCat()"><span class="bm-cat-ico">' + I('plus', 14) + '</span><span>Custom</span></button>';
    var addRow = '';
    if (d.newCatOpen) {
      addRow = '<div class="bm-inline-add" style="margin:0 0 10px">' +
        '<input class="input" id="expNewCat" maxlength="22" autocomplete="off" placeholder="e.g. Packaging" aria-label="Custom category name">' +
        '<button type="button" class="btn forest aui-ripple" onclick="window.QALART_ACTIONS.bmAddBurdenCat()">Add</button>' +
        '<button type="button" class="icon-btn flat" aria-label="Cancel custom category" onclick="window.QALART_ACTIONS.bmToggleNewCat()">' + I('close', 15) + '</button>' +
      '</div>' +
      '<div class="form-err" id="expCatErr" hidden style="margin:-4px 0 10px"></div>';
    }
    var hidden = '<input type="hidden" id="expCategory" value="' + E(d.category || 'Rent') + '">';
    if (layout === 'tile') return '<div class="bm-cat-grid" role="group" aria-label="Burden category">' + btns + ghost + '</div>' + addRow + hidden;
    return '<div class="bm-cat-rail" role="group" aria-label="Burden category">' + btns + ghost + '</div>' + addRow + hidden;
  }

  function savePresetRow(d) {
    if (d.editingId) return '';
    return '<div class="card-group bm-switch-rows">' +
      '<div class="set-row"><span class="row-sq bg-mint">' + I('sparkles', 18) + '</span>' +
        '<span class="row-txt"><span class="row-title">Save as one-tap preset</span><span class="row-sub">Reuse this cost from the Presets bar</span></span>' +
        '<label class="q-sw"><input type="checkbox" id="expSavePreset"' + (d.savePreset ? ' checked' : '') + '><span></span></label></div>' +
    '</div>';
  }

  function totalBlockHtml(d) {
    if (d.mode === 'burden') {
      var a = Number(d.amount); if (!isFinite(a) || a < 0) a = 0;
      return '<div class="exp-total" style="margin-top:12px"><div class="exp-formula"><span>Operational Burden · <span id="expFormulaCat">' + E(d.category || 'Rent') + '</span></span><strong id="expFormula" class="num">Direct amount</strong></div>' +
        '<div class="exp-grand"><span>Total</span><strong id="expTotal" class="num">' + M(a) + '</strong></div></div>';
    }
    var q = Number(d.qty) || 0, u = Number(d.unitCost) || 0;
    return '<div class="exp-total" style="margin-top:12px"><div class="exp-formula"><span>Qty × Unit Cost</span><strong id="expFormula" class="num">' + E(q) + ' × ' + M(u) + '</strong></div>' +
      '<div class="exp-grand"><span>Total</span><strong id="expTotal" class="num">' + M(Math.max(0, q * u)) + '</strong></div></div>';
  }

  function burdenFormA(d, s) {
    var curCode = codeOf(s);
    return burdenCatsHtml(d, s) +
      '<div class="field"><label class="label" for="expName">Burden Name<span class="bm-opt">optional</span></label>' +
        '<input class="input" id="expName" maxlength="60" autocomplete="off" placeholder="e.g. Corner shop rent" value="' + E(d.name) + '"></div>' +
      '<div class="form-2">' +
        '<div class="field"><label class="label" for="expAmount">Amount (' + E(curCode) + ')</label>' +
          '<input class="input num" id="expAmount" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00" value="' + E(d.amount) + '" oninput="window.QALART_ACTIONS.bmExpenseCalc()"></div>' +
        '<div class="field"><label class="label" for="expDate">Date</label>' +
          '<input class="input num" id="expDate" type="date" value="' + E(d.date) + '"></div>' +
      '</div>' +
      '<div class="card-group bm-switch-rows">' +
        '<div class="set-row"><span class="row-sq bg-butter">' + I('calendar', 18) + '</span>' +
          '<span class="row-txt"><span class="row-title">Fixed monthly</span><span class="row-sub">Counts toward daily overhead share</span></span>' +
          '<label class="q-sw"><input type="checkbox" id="expFixed"' + (d.fixedMonthly ? ' checked' : '') + '><span></span></label></div>' +
      '</div>' +
      '<div class="field"><label class="label" for="expNote">Note<span class="bm-opt">optional</span></label>' +
        '<input class="input" id="expNote" maxlength="80" autocomplete="off" placeholder="e.g. December lease" value="' + E(d.note) + '"></div>';
  }

  function burdenFormB(d, s) {
    var curCode = codeOf(s);
    var detailsOpen = !!d.editingId;
    return burdenCatsHtml(d, s) +
      '<div class="bm-amount-panel" id="expAmtPanel">' +
        '<span class="bm-qa-cur">' + E(curCode) + '</span>' +
        '<input class="bm-qa-input num" id="expAmount" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00" aria-label="Amount" value="' + E(d.amount) + '" oninput="window.QALART_ACTIONS.bmExpenseCalc()">' +
      '</div>' +
      '<div class="aui-acc bm-acc" id="expMoreAcc" data-open="' + (detailsOpen ? 'true' : 'false') + '">' +
        '<button type="button" class="aui-acc-btn" aria-expanded="' + (detailsOpen ? 'true' : 'false') + '" onclick="window.QALART_UI.toggleAcc(this)">' +
          '<span class="bm-var-head"><span class="bm-var-ico">' + I('edit', 16) + '</span><span>Name, date, note or fixed monthly</span></span>' +
          '<span class="chev">' + I('chevron_down', 18) + '</span>' +
        '</button>' +
        '<div class="aui-acc-body"><div class="aui-acc-clip"><div class="aui-acc-in">' +
          '<div class="field"><label class="label" for="expName">Burden Name<span class="bm-opt">optional</span></label>' +
            '<input class="input" id="expName" maxlength="60" autocomplete="off" placeholder="e.g. Corner shop rent" value="' + E(d.name) + '"></div>' +
          '<div class="form-2">' +
            '<div class="field"><label class="label" for="expDate">Date</label><input class="input num" id="expDate" type="date" value="' + E(d.date) + '"></div>' +
            '<div class="field"><label class="label" for="expNote">Note</label><input class="input" id="expNote" maxlength="80" autocomplete="off" placeholder="Optional" value="' + E(d.note) + '"></div>' +
          '</div>' +
          '<div class="card-group bm-switch-rows" style="margin-bottom:0">' +
            '<div class="set-row"><span class="row-sq bg-butter">' + I('calendar', 18) + '</span>' +
              '<span class="row-txt"><span class="row-title">Fixed monthly</span><span class="row-sub">Counts toward daily overhead share</span></span>' +
              '<label class="q-sw"><input type="checkbox" id="expFixed"' + (d.fixedMonthly ? ' checked' : '') + '><span></span></label></div>' +
          '</div>' +
        '</div></div></div>' +
      '</div>';
  }

  function stockFormHtml(d, s) {
    var curCode = codeOf(s);
    var opts = '<option value="">No linked item — general stock purchase</option>' + (s.products || []).map(function (p) {
      var stockTxt = tracked(p) ? ((Number(p.stock) || 0) + ' in stock') : '∞ made to order';
      return '<option value="' + E(p.id) + '"' + (p.id === d.productId ? ' selected' : '') + '>' + E(p.name) + ' · ' + E(stockTxt) + '</option>';
    }).join('');
    var linked = d.productId ? findProduct(d.productId) : null;
    var tr = linked ? tracked(linked) : false;
    var sub = linked
      ? (tr ? ((Number(linked.stock) || 0) + ' in stock' + (linked.costPrice !== null && linked.costPrice !== undefined && linked.costPrice !== '' ? ' · cost ' + M(linked.costPrice) : '')) : 'Made to order · stock not tracked')
      : '';
    return '<div class="field"><label class="label" for="expProduct">Link Catalog Item<span class="bm-opt">optional</span></label>' +
        '<select class="input" id="expProduct" onchange="window.QALART_ACTIONS.bmExpenseProductChange(this)">' + opts + '</select></div>' +
      '<div class="bm-link-card' + (linked ? '' : ' is-hidden') + '" id="expLinkCard">' +
        '<span class="bm-link-thumb" id="expLinkThumb">' + (linked ? F(linked.food || 'coffee_cup', 30) : '') + '</span>' +
        '<span class="bm-link-txt"><span class="bm-link-name" id="expLinkName">' + E(linked ? linked.name : '') + '</span><span class="bm-link-sub num" id="expLinkSub">' + E(sub) + '</span></span>' +
      '</div>' +
      '<div class="form-2">' +
        '<div class="field"><label class="label" for="expQty">Quantity</label>' +
          '<input class="input num" id="expQty" type="number" min="1" step="1" inputmode="numeric" placeholder="1" value="' + E(d.qty) + '" oninput="window.QALART_ACTIONS.bmExpenseCalc()"></div>' +
        '<div class="field"><label class="label" for="expUnitCost">Unit Cost (' + E(curCode) + ')</label>' +
          '<input class="input num" id="expUnitCost" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00" value="' + E(d.unitCost) + '" oninput="window.QALART_ACTIONS.bmExpenseCalc()"></div>' +
      '</div>' +
      '<div class="field"><label class="label" for="expName">Purchase Name<span class="bm-opt">optional</span></label>' +
        '<input class="input" id="expName" maxlength="60" autocomplete="off" placeholder="e.g. Oat Milk Cartons" value="' + E(d.name) + '"></div>' +
      '<div class="form-2">' +
        '<div class="field"><label class="label" for="expDate">Date</label><input class="input num" id="expDate" type="date" value="' + E(d.date) + '"></div>' +
        '<div class="field"><label class="label" for="expNote">Note<span class="bm-opt">optional</span></label><input class="input" id="expNote" maxlength="80" autocomplete="off" placeholder="Supplier or invoice" value="' + E(d.note) + '"></div>' +
      '</div>' +
      '<div class="card-group bm-switch-rows">' +
        '<div class="set-row"><span class="row-sq bg-mint">' + I('archive', 18) + '</span>' +
          '<span class="row-txt"><span class="row-title">Replenish stock</span><span class="row-sub">Adds quantity to the linked catalog item</span></span>' +
          '<label class="q-sw"><input type="checkbox" id="expReplenish"' + (d.replenish && linked && tr ? ' checked' : '') + (!linked || !tr ? ' disabled' : '') + '><span></span></label></div>' +
        '<div class="set-row"><span class="row-sq bg-sky">' + I('tune', 18) + '</span>' +
          '<span class="row-txt"><span class="row-title">Update catalog cost</span><span class="row-sub">Suggests this unit cost as the new cost price</span></span>' +
          '<label class="q-sw"><input type="checkbox" id="expUpdateCost"' + (d.updateCost ? ' checked' : '') + (!linked ? ' disabled' : '') + '><span></span></label></div>' +
      '</div>';
  }

  function buildExpenseSheetHtml() {
    var s = st();
    var d = expDraft || defaultDraft();
    var isB = variant() === 'B';
    var editing = !!d.editingId;
    var title = editing ? 'Edit Entry' : 'Log Cost';
    var modeTabs = '<div class="aui-tabs bm-exp-tabs" id="expModeTabs"><span class="aui-thumb"></span>' +
      '<button type="button" class="aui-tab' + (d.mode === 'burden' ? ' active' : '') + '" aria-pressed="' + (d.mode === 'burden' ? 'true' : 'false') + '" onclick="window.QALART_ACTIONS.bmExpenseMode(\'burden\')">' + I('receipt', 15) + ' Operational Burden</button>' +
      '<button type="button" class="aui-tab' + (d.mode === 'stock' ? ' active' : '') + '" aria-pressed="' + (d.mode === 'stock' ? 'true' : 'false') + '" onclick="window.QALART_ACTIONS.bmExpenseMode(\'stock\')">' + I('store', 15) + ' Stock Purchase</button>' +
    '</div>';

    var presets = '';
    if (!editing) {
      var chips = (s.presets || []).map(function (p) {
        var isStock = p.kind === 'stock';
        var sub = isStock ? ((p.qty || 1) + ' × ' + M(p.unitCost)) : M(p.amount);
        var isOn = !isStock && d.mode === 'burden' && d.name === p.name && Number(d.amount) === Number(p.amount);
        return '<button type="button" class="bm-preset' + (isOn ? ' on' : '') + '" onclick="window.QALART_ACTIONS.bmApplyPreset(\'' + J(p.id) + '\')">' +
          '<span class="bm-preset-ico' + (isStock ? ' stock' : '') + '">' + I(isStock ? 'store' : 'receipt', 15) + '</span>' +
          '<span class="bm-preset-txt"><span class="bm-preset-name">' + E(p.name) + '</span><span class="bm-preset-sub num">' + E(sub) + '</span></span>' +
        '</button>';
      }).join('');
      if (chips) {
        presets = '<div class="bm-presets">' +
          '<div class="bm-presets-head"><span class="bm-mini-label">Presets · tap to fill</span><span class="bm-mini-hint">' + (isB ? 'then enter amount' : 'one-tap templates') + '</span></div>' +
          '<div class="bm-preset-rail">' + chips + '</div>' +
        '</div>';
      }
    }

    var body = d.mode === 'burden' ? (isB ? burdenFormB(d, s) : burdenFormA(d, s)) : stockFormHtml(d, s);

    var delBlock = '';
    if (editing) {
      delBlock = '<div class="exp-del" style="margin-top:10px">' +
        '<button type="button" class="btn danger-soft aui-ripple" style="width:100%" onclick="window.QALART_UI.expenseAskDelete()">' + I('trash', 16) + ' Delete Entry</button>' +
        '<div class="confirm-box" id="expDelConfirm" hidden><span>Delete this entry?</span>' +
          '<div class="confirm-actions">' +
            '<button type="button" class="btn soft sm" onclick="window.QALART_UI.expenseCancelDelete()">Cancel</button>' +
            '<button type="button" class="btn danger sm" onclick="window.QALART_ACTIONS.deleteExpense(\'' + J(d.editingId) + '\')">Delete</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    }

    var saveLbl = d.mode === 'burden'
      ? (editing ? 'Save Changes' : 'Log Operational Burden')
      : (editing ? 'Save Changes' : 'Log Stock Purchase');

    return sheetTop(title) +
      modeTabs +
      presets +
      body +
      totalBlockHtml(d) +
      (!editing ? savePresetRow(d) : '') +
      '<div class="form-err" id="expErr" hidden style="margin-top:8px"></div>' +
      delBlock +
      '<div class="btn-row" style="margin-top:14px">' +
        '<button type="button" class="btn forest aui-ripple" onclick="window.QALART_ACTIONS.bmSaveExpense()">' + I('check', 16) + ' ' + saveLbl + '</button>' +
      '</div>';
  }

  A.bmSaveExpense = function () {
    var s = st();
    var d = expDraft;
    if (!d) return;
    syncDraft();
    var editing = !!d.editingId;
    function fail(msg, focus) {
      var el = byId('expErr');
      if (el) { el.textContent = msg; el.hidden = false; el.style.display = 'block'; }
      if (focus) focusId(focus);
    }
    var product = d.productId ? findProduct(d.productId) : null;
    var entry = null;
    if (d.mode === 'burden') {
      var amtRaw = String(d.amount == null ? '' : d.amount).trim();
      var amount = Number(amtRaw);
      if (amtRaw === '' || !isFinite(amount) || amount <= 0) { fail('Enter an amount greater than zero.', 'expAmount'); return; }
      amount = r2(amount);
      var cat = String(d.category || 'Other').trim() || 'Other';
      var bname = String(d.name || '').trim() || CAT_HINT[cat] || cat;
      var bdate = isISO(d.date) ? d.date : todayISO();
      entry = {
        kind: 'burden', name: bname, category: cat, qty: 1, unitPrice: amount, amount: amount,
        fixedMonthly: !!d.fixedMonthly, note: String(d.note || '').trim(), date: bdate,
        productId: null, replenished: false, updatedCost: false
      };
    } else {
      var qtyRaw = String(d.qty == null ? '' : d.qty).trim();
      var qty = Number(qtyRaw);
      if (qtyRaw === '' || !isFinite(qty) || qty <= 0 || Math.floor(qty) !== qty) { fail('Quantity must be a whole number above zero.', 'expQty'); return; }
      var unitRaw = String(d.unitCost == null ? '' : d.unitCost).trim();
      var unit = Number(unitRaw);
      if (unitRaw === '' || !isFinite(unit) || unit < 0) { fail('Unit cost must be zero or more.', 'expUnitCost'); return; }
      unit = r2(unit);
      var costUpd = !!(d.updateCost && product);
      if (costUpd && unit <= 0) { fail('Enter a unit cost above zero to update the catalog cost.', 'expUnitCost'); return; }
      var linked = product;
      var sname = String(d.name || '').trim() || (linked ? 'Restock · ' + linked.name : 'Stock Purchase');
      var sdate = isISO(d.date) ? d.date : todayISO();
      entry = {
        kind: 'stock', name: sname, category: 'Inventory', qty: qty, unitPrice: unit, amount: r2(qty * unit),
        fixedMonthly: false, note: String(d.note || '').trim(), date: sdate,
        productId: linked ? linked.id : null,
        replenished: !!(d.replenish && linked && tracked(linked)),
        updatedCost: costUpd
      };
    }

    var stockTouched = false, oldStock = null, costTouched = false, oldCost = null;
    if (entry.kind === 'stock' && product) {
      if (entry.replenished) { oldStock = Number(product.stock) || 0; product.stock = oldStock + entry.qty; stockTouched = true; }
      if (entry.updatedCost) { oldCost = product.costPrice; product.costPrice = entry.unitPrice; costTouched = true; }
    }

    var addedPresetId = null;
    if (!editing && d.savePreset) {
      s.presets = s.presets || [];
      addedPresetId = nextIdFor(s.presets, 'pr');
      var preset = { id: addedPresetId, name: entry.name, kind: entry.kind, category: entry.category, fixedMonthly: !!entry.fixedMonthly };
      if (entry.kind === 'burden') preset.amount = entry.unitPrice;
      else { preset.qty = entry.qty; preset.unitCost = entry.unitPrice; if (entry.productId) preset.productId = entry.productId; }
      s.presets.push(preset);
    }

    var createdAt = entry.date + 'T' + nowHM() + ':00';
    if (editing) {
      var found = null;
      (s.expenses || []).forEach(function (x) { if (x.id === d.editingId) found = x; });
      if (found) {
        entry.id = found.id; entry.createdAt = createdAt;
        Object.keys(entry).forEach(function (k) { found[k] = entry[k]; });
      }
    } else {
      entry.id = nextIdFor(s.expenses || [], 'x');
      entry.createdAt = createdAt;
      s.expenses = s.expenses || [];
      s.expenses.push(entry);
    }

    expDraft = null;
    closeSheet();
    rerender();

    var sub = entry.name + ' · ' + M(entry.amount);
    if (entry.kind === 'stock' && product) {
      if (entry.replenished) sub += ' · ' + product.name + ' +' + entry.qty + ' stock';
      if (entry.updatedCost) sub += ' · cost ' + M(entry.unitPrice);
    }
    var title = entry.kind === 'stock'
      ? (editing ? 'Stock purchase updated' : 'Stock purchase logged')
      : (editing ? 'Burden updated' : 'Burden logged');
    var action = '', undoFn = null;
    if (!editing) {
      action = 'Undo';
      undoFn = function () {
        var cur = st();
        cur.expenses = (cur.expenses || []).filter(function (x) { return x.id !== entry.id; });
        if (product) {
          if (stockTouched && oldStock !== null) product.stock = oldStock;
          if (costTouched) product.costPrice = oldCost;
        }
        if (addedPresetId) cur.presets = (cur.presets || []).filter(function (p) { return p.id !== addedPresetId; });
        rerender();
      };
    }
    toast(title, sub, 'ok', action, undoFn);
  };

  /* ============================================================
     7. HUB — Finance | Queue Ops + Executive Pulse + ledger
     ============================================================ */
  function buildLedger(s) {
    var rows = [];
    if (s.emptyPreview) return rows;
    (s.expenses || []).forEach(function (x) {
      var qty = Number(x.qty) || 0, unit = Number(x.unitPrice) || 0;
      var kind = kindOf(x);
      var nm = x.name || (kind === 'stock' ? 'Stock Purchase' : 'Operational Burden');
      rows.push({
        type: kind, id: x.id, name: nm, date: x.date || '', qty: qty, unit: unit, total: r2(qty * unit),
        category: x.category || (kind === 'stock' ? 'Inventory' : 'Other'),
        fixedMonthly: kind === 'burden' && !!x.fixedMonthly,
        sortKey: x.createdAt || ((x.date || '') + 'T00:00:00'),
        search: [x.name, x.note, x.category, kind === 'stock' ? 'stock purchase' : 'operational burden expense', x.date].filter(Boolean).join(' ').toLowerCase()
      });
    });
    (s.salesHistory || []).forEach(function (x) {
      rows.push({
        type: 'sale', id: x.id, label: x.label || ('Ticket ' + (x.number || '')), number: x.number || '',
        customer: x.customer || '', queue: x.queue || '', time: x.time || '', date: x.date || '', method: x.method || '',
        amount: Number(x.amount) || 0, items: x.items || [],
        sortKey: x.createdAt || ((x.date || '') + 'T' + (x.time || '00:00') + ':00'),
        search: [x.label, x.number, x.customer, x.queue, x.method, 'sale', x.date].filter(Boolean).join(' ').toLowerCase()
      });
    });
    rows.sort(function (a, b) { if (a.sortKey === b.sortKey) return 0; return a.sortKey < b.sortKey ? 1 : -1; });
    return rows;
  }

  function ledgerRowHtml(item, visible) {
    var hidden = visible ? '' : ' is-hidden';
    if (item.type === 'sale') {
      return '<button type="button" class="row-card hub-ledger-row' + hidden + '" data-search="' + E(item.search) + '" onclick="window.QALART_ACTIONS.hubOpenSaleReceipt(\'' + J(item.id) + '\')">' +
        '<span class="row-sq bg-mint">' + I('bag', 20) + '</span>' +
        '<span class="row-txt"><span class="row-title">' + E(item.label) + (item.customer ? ' · ' + E(item.customer) : '') + '</span>' +
          '<span class="row-sub">' + E([item.time, item.queue].filter(Boolean).join(' · ')) + '</span></span>' +
        '<span class="hub-amt num" style="color:var(--forest-deep)">+' + M(item.amount) + '</span>' +
      '</button>';
    }
    if (item.type === 'stock') {
      return '<button type="button" class="row-card hub-ledger-row' + hidden + '" data-search="' + E(item.search) + '" onclick="window.QALART_ACTIONS.openExpenseModal(\'' + J(item.id) + '\')">' +
        '<span class="row-sq bg-butter">' + I('store', 20) + '</span>' +
        '<span class="row-txt"><span class="row-title">' + E(item.name) + '</span>' +
          '<span class="row-sub num">Stock · ' + E(item.qty) + ' × ' + M(item.unit) + '</span></span>' +
        '<span class="hub-amt num" style="color:var(--danger)">-' + M(item.total) + '</span>' +
      '</button>';
    }
    return '<button type="button" class="row-card hub-ledger-row' + hidden + '" data-search="' + E(item.search) + '" onclick="window.QALART_ACTIONS.openExpenseModal(\'' + J(item.id) + '\')">' +
      '<span class="row-sq bg-peach">' + I('receipt', 20) + '</span>' +
      '<span class="row-txt"><span class="row-title">' + E(item.name) + '</span>' +
        '<span class="row-sub">Burden · ' + E(item.category) + (item.fixedMonthly ? ' · Fixed' : '') + '</span></span>' +
      '<span class="hub-amt num" style="color:var(--danger)">-' + M(item.total) + '</span>' +
    '</button>';
  }

  function ledgerFilterKey(s) {
    var f = s.ledgerFilter;
    if (f === 'expenses') f = 'burdens';
    if (f !== 'sales' && f !== 'burdens' && f !== 'stock') f = 'all';
    s.ledgerFilter = f;
    return f;
  }
  function rowPasses(item, f) {
    if (f === 'sales') return item.type === 'sale';
    if (f === 'burdens') return item.type === 'burden';
    if (f === 'stock') return item.type === 'stock';
    return true;
  }
  A.bmLedgerFilter = function (f) {
    if (['all', 'sales', 'burdens', 'stock'].indexOf(f) < 0) return;
    var s = st();
    s.ledgerFilter = ledgerFilterKey(s) === f ? 'all' : f;
    s.ledgerExpanded = false;
    rerender();
  };
  A.hubLedgerFilter = function (f) {
    if (['all', 'sales', 'burdens', 'stock'].indexOf(f) < 0) return;
    st().ledgerFilter = f;
    st().ledgerExpanded = false;
    rerender();
  };

  function ledgerSectionHtml(s) {
    var filter = ledgerFilterKey(s);
    var allRows = buildLedger(s);
    var query = String(s.searchQuery || '').trim().toLowerCase();
    var searching = !!s.ledgerSearchOpen || !!query;
    var matching = allRows.filter(function (item) { return rowPasses(item, filter); });
    var matchedQuery = matching.filter(function (item) { return !query || item.search.indexOf(query) >= 0; });
    var visible = matchedQuery.length;
    var LIMIT = 6;
    var clipped = !searching && !s.ledgerExpanded && matching.length > LIMIT;
    var shown = clipped ? matching.slice(0, LIMIT) : matching;

    var groups = [], byDate = {};
    matching.forEach(function (item) {
      var g = byDate[item.date];
      if (!g) { g = byDate[item.date] = { date: item.date, net: 0, rows: '', shown: 0, rendered: 0 }; groups.push(g); }
      g.net += item.type === 'sale' ? item.amount : -item.total;
    });
    shown.forEach(function (item) {
      var g = byDate[item.date];
      if (!g) return;
      var ok = !query || item.search.indexOf(query) >= 0;
      g.rows += ledgerRowHtml(item, ok);
      g.rendered++;
      if (ok) g.shown++;
    });

    var title = filter === 'sales' ? 'Sales' : filter === 'burdens' ? 'Burdens' : filter === 'stock' ? 'Stock' : 'History';
    var html = '<div class="section-head"><span class="row" style="gap:6px"><h2 class="section-title">' + title + '</h2><span class="count-pill num" id="hubLedgerCount">' + visible + '</span></span>' +
      '<span class="row" style="gap:6px">' +
        '<button type="button" class="icon-btn flat" aria-label="Search ledger" aria-pressed="' + (searching ? 'true' : 'false') + '" onclick="window.QALART_ACTIONS.hubToggleSearch()">' + I(searching ? 'close' : 'search', 17) + '</button>' +
        '<button type="button" class="icon-btn flat" aria-label="Export .xlsx" title="Export .xlsx" onclick="window.QALART_ACTIONS.hubExportXlsx()">' + I('download', 17) + '</button>' +
      '</span></div>';

    if (searching) {
      html += '<div class="search-pill hub-search">' + I('search', 18) +
        '<input id="hubLedgerSearch" type="text" autocomplete="off" spellcheck="false" placeholder="Search ledger" aria-label="Search ledger" value="' + E(s.searchQuery || '') + '" oninput="window.QALART_UI.hubLedgerSearch(this.value)">' +
        '<button type="button" class="hub-search-x' + (query ? '' : ' is-hidden') + '" id="hubLedgerClear" aria-label="Clear search" onclick="window.QALART_ACTIONS.hubClearLedgerSearch()">' + I('close', 15) + '</button>' +
      '</div>';
    }

    if (!allRows.length) {
      html += '<div class="empty-state aui-stagger">' +
        '<div class="empty-art">' + (typeof W.qScene === 'function' ? W.qScene('tour_wallet') : '') + '</div>' +
        '<div class="empty-title">No ledger activity yet</div>' +
        '<div class="empty-text">Log a burden or stock purchase, or complete a sale to see history here.</div>' +
        '<button type="button" class="btn forest aui-ripple" onclick="window.QALART_ACTIONS.openExpenseModal()">' + I('plus', 16) + ' Log Cost</button>' +
      '</div>';
      return html;
    }

    html += '<div id="hubLedger">' + groups.map(function (g) {
      if (!g.rendered) return '';
      var sum = r2(g.net);
      return '<div class="hs-day' + (g.shown ? '' : ' is-hidden') + '">' +
        '<div class="hs-day-head"><span>' + E(isISO(g.date) ? dowOf(g.date) + ', ' + humanDate(g.date) : (g.date || 'Undated')) + '</span>' +
          '<span class="num">' + (sum < 0 ? '-' : '+') + M(Math.abs(sum)) + '</span></div>' +
        '<div class="card-group">' + g.rows + '</div>' +
      '</div>';
    }).join('') + '</div>' +
      (matching.length > LIMIT && !searching
        ? '<button type="button" class="hs-more" onclick="window.QALART_ACTIONS.hubLedgerMore()">' + (s.ledgerExpanded ? 'Show less' : 'Show all ' + matching.length) + '</button>'
        : '') +
      '<div class="card well empty-mini' + (visible === 0 ? '' : ' is-hidden') + '" id="hubLedgerNoMatch">No ledger entries found.</div>';
    return html;
  }

  /* ---- finance sections ---- */
  function tileHtml(o) {
    var inner = '<span class="hs-ico ' + o.tone + '">' + I(o.icon, 18) + '</span>' +
      '<span class="hs-tile-txt"><span>' + E(o.label) + '</span><strong class="num">' + E(o.value) + '</strong>' +
        (o.sub ? '<em class="bm-tile-sub">' + E(o.sub) + '</em>' : '') + '</span>';
    if (!o.filterKey) return '<div class="hs-tile">' + inner + '</div>';
    return '<button type="button" class="hs-tile' + (o.on ? ' on' : '') + '" aria-pressed="' + (o.on ? 'true' : 'false') + '" onclick="window.QALART_ACTIONS.bmLedgerFilter(\'' + o.filterKey + '\')">' + inner + '</button>';
  }

  function financeTiles(t, filter, heroMode) {
    var tiles = [];
    if (heroMode === 'sales') {
      tiles.push({ filterKey: 'burdens', icon: 'receipt', tone: 'bg-peach', label: 'Burdens', value: M(t.burdenTotal), sub: t.burdenCount + ' entr' + (t.burdenCount === 1 ? 'y' : 'ies'), on: filter === 'burdens' });
      tiles.push({ filterKey: 'stock', icon: 'store', tone: 'bg-butter', label: 'Stock', value: M(t.stockTotal), sub: t.stockCount + ' purchase' + (t.stockCount === 1 ? '' : 's'), on: filter === 'stock' });
      tiles.push({ filterKey: 'sales', icon: 'ticket', tone: 'bg-sky', label: 'Tickets', value: String(t.tickets), sub: t.ordered + ' ordered · ' + t.emptyTickets + ' empty', on: filter === 'sales' });
      tiles.push({ icon: 'chart', tone: 'bg-mint', label: 'True AOV', value: M(t.trueAov), sub: 'Ordered tickets only' });
    } else {
      tiles.push({ filterKey: 'sales', icon: 'bag', tone: 'bg-mint', label: 'Sales', value: M(t.salesTotal), sub: t.tickets + ' ticket' + (t.tickets === 1 ? '' : 's'), on: filter === 'sales' });
      tiles.push({ filterKey: 'burdens', icon: 'receipt', tone: 'bg-peach', label: 'Burdens', value: M(t.burdenTotal), sub: 'Operational', on: filter === 'burdens' });
      tiles.push({ filterKey: 'stock', icon: 'store', tone: 'bg-butter', label: 'Stock', value: M(t.stockTotal), sub: 'Purchases', on: filter === 'stock' });
      tiles.push({ icon: 'chart', tone: 'bg-sky', label: 'True AOV', value: M(t.trueAov), sub: 'Ordered tickets only' });
    }
    return '<div class="hs-tiles bm-tiles">' + tiles.map(tileHtml).join('') + '</div>';
  }

  function splitCardHtml(t) {
    var total = t.tickets;
    var ordPct = total > 0 ? Math.round(t.ordered / total * 100) : 0;
    var empPct = total > 0 ? 100 - ordPct : 0;
    return '<div class="card bm-card" style="margin-top:12px">' +
      '<div class="bm-card-head"><h3 class="bm-card-title">Ordered vs Empty</h3><span class="bm-card-chip num">True AOV ' + M(t.trueAov) + '</span></div>' +
      '<div class="bm-classbar">' +
        (ordPct > 0 ? '<span class="bm-classseg s1" style="width:' + ordPct + '%"></span>' : '') +
        (empPct > 0 ? '<span class="bm-classseg s2" style="width:' + empPct + '%"></span>' : '') +
      '</div>' +
      '<div class="bm-legend">' +
        '<span><i class="s1"></i>Ordered <b class="num">' + t.ordered + '</b> · ' + ordPct + '%</span>' +
        '<span><i class="s2"></i>Empty <b class="num">' + t.emptyTickets + '</b> · ' + empPct + '%</span>' +
      '</div>' +
      '<p class="bm-note">True AOV divides sales by ordered tickets only — ' + t.ordered + ' of ' + total + ' tickets carried an order.</p>' +
    '</div>';
  }

  function burdenBreakdownHtml(t) {
    var map = {}, list = [];
    t.expenses.forEach(function (x) {
      if (kindOf(x) !== 'burden') return;
      var cat = x.category || 'Other';
      var amt = expAmount(x);
      if (!map[cat]) { map[cat] = { name: cat, total: 0 }; list.push(map[cat]); }
      map[cat].total += amt;
    });
    list.sort(function (a, b) { return b.total - a.total; });
    var max = list.length ? list[0].total : 0;
    var total = t.burdenTotal || 1;
    var tones = ['#236B43', '#E5A23C', '#D9744A', '#3E7FA8', '#8B6BB5', '#B57B4C'];
    var rows = list.slice(0, 6).map(function (g, i) {
      var pct = Math.round(g.total / total * 100);
      return '<div class="bm-bd-row">' +
        '<div class="bm-bd-top"><span class="bm-bd-name"><i class="bm-bd-dot" style="background:' + tones[i % tones.length] + '"></i>' + E(g.name) + '</span>' +
          '<span class="bm-bd-amt num">' + M(g.total) + '<small>' + pct + '%</small></span></div>' +
        '<div class="bm-bd-track"><i class="bm-bd-fill" style="width:' + Math.max(5, Math.round(g.total / (max || 1) * 100)) + '%;background:' + tones[i % tones.length] + '"></i></div>' +
      '</div>';
    }).join('');
    if (!rows) rows = '<div class="bm-bd-empty">No operational burdens logged in this period.</div>';
    return '<div class="bm-sec-head"><h3 class="bm-sec-title">Operational Burdens</h3>' +
      '<button type="button" class="bm-sec-more" onclick="window.QALART_ACTIONS.bmLogBurden()">' + I('plus', 13) + ' Log Burden</button></div>' +
      '<div class="card bm-card">' + rows + '</div>';
  }

  function findProductForItem(s, item) {
    var found = null;
    if (item.productId) (s.products || []).forEach(function (p) { if (p.id === item.productId) found = p; });
    if (found) return found;
    (s.products || []).forEach(function (p) {
      if (!found && String(p.name || '').toLowerCase() === String(item.name || '').toLowerCase()) found = p;
    });
    return found;
  }

  function topItemsData(s, sales) {
    var map = {}, order = [];
    sales.forEach(function (x) {
      (x.items || []).forEach(function (it) {
        var key = it.productId || it.name || 'Item';
        var prod = findProductForItem(s, it);
        if (!map[key]) {
          map[key] = { name: it.name || (prod && prod.name) || 'Item', food: it.food || (prod && prod.food) || 'coffee_cup', qty: 0, revenue: 0, margin: 0, hasCost: false };
          order.push(map[key]);
        }
        var q = Number(it.qty) || 0, pr = Number(it.price) || 0;
        map[key].qty += q; map[key].revenue += q * pr;
        var hasCost = prod && prod.costPrice !== null && prod.costPrice !== undefined && prod.costPrice !== '' && isFinite(Number(prod.costPrice));
        if (hasCost) { map[key].margin += q * (pr - Number(prod.costPrice)); map[key].hasCost = true; }
      });
    });
    return order;
  }

  function topCatalogHtml(s, sales) {
    var sort = s.catalogSort === 'revenue' || s.catalogSort === 'margin' ? s.catalogSort : 'qty';
    var list = topItemsData(s, sales);
    if (!list.length) return '';
    list.sort(function (a, b) {
      if (sort === 'revenue') return b.revenue - a.revenue || b.qty - a.qty;
      if (sort === 'margin') return (b.hasCost ? b.margin : -1) - (a.hasCost ? a.margin : -1) || b.revenue - a.revenue;
      return b.qty - a.qty || b.revenue - a.revenue;
    });
    var maxTrack = list[0].qty || 1;
    if (sort === 'revenue') maxTrack = Math.max(list[0].revenue, 0.01);
    if (sort === 'margin') maxTrack = Math.max(list.filter(function (p) { return p.hasCost; }).reduce(function (m, p) { return Math.max(m, p.margin); }, 0), 0.01);
    var tabs = [['qty', 'Qty'], ['revenue', 'Revenue'], ['margin', 'Margin']].map(function (t) {
      var on = t[0] === sort;
      return '<button type="button" class="aui-tab' + (on ? ' active' : '') + '" aria-pressed="' + (on ? 'true' : 'false') + '" onclick="window.QALART_ACTIONS.bmCatalogSort(\'' + t[0] + '\')">' + t[1] + '</button>';
    }).join('');
    var tones = ['bg-butter', 'bg-peach', 'bg-mint', 'bg-sky'];
    var rows = list.slice(0, 4).map(function (p, i) {
      var val, sub, trackVal;
      if (sort === 'revenue') { val = M(p.revenue); trackVal = p.revenue; sub = p.qty + ' sold'; }
      else if (sort === 'margin') {
        val = p.hasCost ? M(p.margin) : '—';
        trackVal = p.hasCost ? Math.max(0, p.margin) : 0;
        sub = p.hasCost ? Math.round(p.margin / (p.revenue || 1) * 100) + '% gross' : 'No cost price';
      } else { val = String(p.qty); trackVal = p.qty; sub = M(p.revenue) + ' revenue'; }
      var w = trackVal > 0 ? Math.max(6, Math.round(trackVal / maxTrack * 100)) : 6;
      return '<div class="hs-top-row">' +
        '<span class="q-thumb ' + tones[i % tones.length] + '">' + F(p.food || 'coffee_cup', 28) + '</span>' +
        '<span class="hs-top-mid"><span class="hs-top-name">' + E(p.name) + '</span>' +
          '<span class="hs-top-track"><i style="width:' + w + '%"></i></span></span>' +
        '<span class="hs-top-end"><b class="num">' + E(val) + '</b><span class="num">' + E(sub) + '</span></span>' +
      '</div>';
    }).join('');
    return '<div class="bm-top-head"><h3 class="bm-sec-title">Top Catalog Items</h3>' +
      '<div class="aui-tabs bm-top-sort" id="bmTopSort"><span class="aui-thumb"></span>' + tabs + '</div></div>' +
      '<div class="card hs-top bm-top">' + rows + '</div>' +
      '<p class="bm-footnote">Product gross margin = (price − unit cost) × qty sold. It is analytical only and is never deducted again from Net Cash Profit.</p>';
  }
  A.bmCatalogSort = function (key) {
    if (['qty', 'revenue', 'margin'].indexOf(key) < 0) return;
    st().catalogSort = key;
    rerender();
  };

  function financeHeroHtml(s, ctx, t, heroMode) {
    var goal = walletGoal(ctx.period, s);
    var showGoal = s.goalShow !== false;
    var value = heroMode === 'sales' ? t.salesTotal : t.net;
    var pct = goal > 0 ? Math.round(value / goal * 100) : 0;
    if (pct < 0) pct = 0;
    var ring = 2 * Math.PI * 32;
    var dash = (Math.min(100, pct) / 100 * ring).toFixed(1);
    var signed = (value < 0 ? '-' : (value > 0 ? '+' : '')) + M(Math.abs(value));
    var delta = deltaPill(s, ctx, value, heroMode === 'sales' ? 'sales' : 'net');
    var label = (heroMode === 'sales' ? 'Sales' : 'Net Cash Profit') + ' · ' + walletRangeLabel(ctx);
    var meta = delta || ('<span class="hs-delta">' + t.tickets + ' ticket' + (t.tickets === 1 ? '' : 's') + '</span>');
    if (ctx.period === 'day') {
      meta += '<span class="hs-fixed" title="Fixed monthly burdens spread across 30 days"><i></i>Fixed overhead <b class="num">' + M(t.dailyFixed) + '</b>/day</span>';
    }
    if (!showGoal) {
      meta += '<button type="button" class="hs-fixed hs-goal-add" title="Show or edit the goal ring" onclick="window.QALART_ACTIONS.bmOpenGoalSheet()">' + I('tune', 12) + ' Goal ring</button>';
    }
    var goalBlock = showGoal
      ? '<button type="button" class="hs-goal hs-goal-edit" title="Edit goal" aria-label="Edit goal for ' + E(walletRangeLabel(ctx)) + '" onclick="window.QALART_ACTIONS.bmOpenGoalSheet()">' +
          '<span class="hs-ring"><svg width="84" height="84" viewBox="0 0 84 84" aria-hidden="true">' +
            '<circle cx="42" cy="42" r="32" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="8"></circle>' +
            (pct > 0 ? '<circle cx="42" cy="42" r="32" fill="none" stroke="#FDECA8" stroke-width="8" stroke-linecap="round" stroke-dasharray="' + dash + ' ' + ring.toFixed(1) + '" transform="rotate(-90 42 42)"></circle>' : '') +
          '</svg><b class="num">' + pct + '%</b></span>' +
          '<span class="hs-goal-txt">of <span class="num">' + M(goal) + '</span></span>' +
        '</button>'
      : '';
    return '<div class="q-tk hs-tk" id="hubWallet">' +
      '<div class="q-tk-head hs-head">' +
        '<div class="hs-main">' +
          '<div class="hs-label">' + E(label) + '</div>' +
          '<div class="hs-amount num aui-num" id="hubProfit">' + E(signed) + '</div>' +
          '<div class="hs-metarow">' + meta + '</div>' +
        '</div>' +
        goalBlock +
      '</div>' +
      '<div class="q-tk-tear" aria-hidden="true"></div>' +
      '<div class="q-tk-body">' + statChart(s, ctx) + '</div>' +
    '</div>';
  }

  function financeBodyHtml(s, ctx, t, heroMode) {
    var filter = ledgerFilterKey(s);
    return financeHeroHtml(s, ctx, t, heroMode) +
      financeTiles(t, filter, heroMode) +
      splitCardHtml(t) +
      burdenBreakdownHtml(t) +
      topCatalogHtml(s, t.sales) +
      ledgerSectionHtml(s);
  }

  /* ---- Queue Ops ---- */
  function queueOps(s) {
    var def = {
      queueName: 'Active Queue', served: 0, noShow: 0, cancelled: 0, enRoute: 0,
      avgWait: 0, avgService: 0,
      peak: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      subQueues: [], callers: []
    };
    if (s.emptyPreview) return def;
    var ops = s.queueOps || def;
    return {
      queueName: ops.queueName || 'Active Queue',
      served: Number(ops.served) || 0, noShow: Number(ops.noShow) || 0, cancelled: Number(ops.cancelled) || 0, enRoute: Number(ops.enRoute) || 0,
      avgWait: Number(ops.avgWait) || 0, avgService: Number(ops.avgService) || 0,
      peak: (ops.peak && ops.peak.length === 24) ? ops.peak : def.peak,
      subQueues: ops.subQueues || [], callers: ops.callers || []
    };
  }
  function hourRange(h) { return pad2(h) + ':00 – ' + pad2((h + 1) % 24) + ':00'; }
  function hourShort(h) { if (h === 0) return '12a'; if (h === 12) return '12p'; return h < 12 ? (h + 'a') : ((h - 12) + 'p'); }

  function queuePeakChart(ops) {
    var hours = ops.peak;
    var max = 1, sel = 0, i;
    for (i = 0; i < 24; i++) { if (hours[i] > max) max = hours[i]; }
    for (i = 0; i < 24; i++) { if (hours[i] > hours[sel]) sel = i; }
    var H = 96;
    var cols = hours.map(function (v, h) {
      var hh = v > 0 ? Math.max(4, Math.round(v / max * H)) : 0;
      var read = (v === max && max > 0 && v > 0 ? 'Peak · ' : '') + hourRange(h);
      return '<button type="button" class="hs-col' + (h === sel ? ' on sel' : '') + '" aria-label="' + E(hourRange(h) + ': ' + v + ' tickets') + '"' +
        ' data-read="' + E(read) + '" data-qty="' + v + '"' +
        ' onpointerenter="window.QALART_ACTIONS.qoPeek(this)" onclick="window.QALART_ACTIONS.qoPeek(this,true)">' +
        '<span class="hs-up" style="height:' + H + 'px">' + (v > 0 ? '<i style="height:' + hh + 'px"></i>' : '') + '</span>' +
        '<span class="hs-x">' + (h % 3 === 0 ? '<small>' + hourShort(h) + '</small>' : '<small>&nbsp;</small>') + '</span>' +
      '</button>';
    }).join('');
    var selRead = ((hours[sel] === max && max > 0 && hours[sel] > 0) ? 'Peak · ' : '') + hourRange(sel);
    return '<div class="hs-read">' +
        '<span class="hs-read-when" id="qoWhen">' + E(selRead) + '</span>' +
        '<span class="hs-key"><i class="s"></i>Tickets <b class="num" id="qoQty">' + hours[sel] + '</b></span>' +
      '</div>' +
      '<div class="hs-cols dense" onpointerleave="window.QALART_ACTIONS.qoPeek(this.querySelector(\'.sel\'))">' + cols + '</div>';
  }
  A.qoPeek = function (el, pin) {
    if (!el) return;
    var wrap = el.parentNode;
    if (!wrap) return;
    var cols = wrap.querySelectorAll('.hs-col');
    for (var i = 0; i < cols.length; i++) {
      cols[i].classList.toggle('on', cols[i] === el);
      if (pin) cols[i].classList.toggle('sel', cols[i] === el);
    }
    setText('qoWhen', el.getAttribute('data-read') || '');
    setText('qoQty', el.getAttribute('data-qty') || '0');
  };

  function queueBodyHtml(s, ctx) {
    var ops = queueOps(s);
    var total = ops.served + ops.noShow + ops.cancelled;
    var rate = total > 0 ? Math.round(ops.served / total * 100) : 0;
    var ring = 2 * Math.PI * 32;
    var dash = (Math.min(100, rate) / 100 * ring).toFixed(1);
    var hero = '<div class="q-tk hs-tk qo-hero" id="queueOpsHero">' +
      '<div class="q-tk-head hs-head">' +
        '<div class="hs-main">' +
          '<div class="hs-label">Avg Wait · ' + E(ops.queueName) + ' · ' + E(walletRangeLabel(ctx)) + '</div>' +
          '<div class="hs-amount num aui-num">' + E(ops.avgWait.toFixed(1)) + '<span class="qo-unit">m</span></div>' +
          '<div class="hs-metarow"><span class="hs-delta">Avg Service ' + E(ops.avgService.toFixed(1)) + 'm</span><span class="hs-delta">' + ops.served + ' served</span></div>' +
        '</div>' +
        '<div class="hs-goal">' +
          '<span class="hs-ring"><svg width="84" height="84" viewBox="0 0 84 84" aria-hidden="true">' +
            '<circle cx="42" cy="42" r="32" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="8"></circle>' +
            (rate > 0 ? '<circle cx="42" cy="42" r="32" fill="none" stroke="#FDECA8" stroke-width="8" stroke-linecap="round" stroke-dasharray="' + dash + ' ' + ring.toFixed(1) + '" transform="rotate(-90 42 42)"></circle>' : '') +
          '</svg><b class="num">' + rate + '%</b></span>' +
          '<span class="hs-goal-txt">of ' + total + ' tickets</span>' +
        '</div>' +
      '</div>' +
      '<div class="q-tk-tear" aria-hidden="true"></div>' +
      '<div class="q-tk-body">' + queuePeakChart(ops) + '</div>' +
    '</div>';

    var tiles = '<div class="hs-tiles bm-tiles">' +
      tileHtml({ icon: 'check', tone: 'bg-mint', label: 'Served', value: String(ops.served), sub: 'Completed' }) +
      tileHtml({ icon: 'clock', tone: 'bg-butter', label: 'No-Show', value: String(ops.noShow), sub: 'Did not arrive' }) +
      tileHtml({ icon: 'close', tone: 'bg-peach', label: 'Cancelled', value: String(ops.cancelled), sub: 'Left the line' }) +
      tileHtml({ icon: 'ticket', tone: 'bg-sky', label: 'En Route', value: String(ops.enRoute), sub: 'On the way now' }) +
    '</div>';

    var subs = ops.subQueues || [];
    var subMax = 1;
    subs.forEach(function (q) { if ((Number(q.served) || 0) > subMax) subMax = Number(q.served) || 0; });
    var subRows = subs.map(function (q, i) {
      var served = Number(q.served) || 0;
      var tones = ['bg-mint', 'bg-sky', 'bg-butter', 'bg-peach'];
      return '<div class="qo-row">' +
        '<div class="qo-row-top">' +
          '<span class="qo-row-name"><span class="row-sq ' + tones[i % tones.length] + '">' + I('qr', 16) + '</span>' + E(q.name) + '</span>' +
          '<span class="qo-row-val num"><b>' + served + '</b> served</span>' +
        '</div>' +
        '<div class="qo-track"><i class="qo-fill' + (i === 1 ? ' t1' : (i === 2 ? ' t2' : '')) + '" style="width:' + Math.max(5, Math.round(served / subMax * 100)) + '%"></i></div>' +
        '<div class="qo-row-top"><span class="qo-row-val num">Avg wait ' + E((Number(q.avgWait) || 0).toFixed(1)) + 'm</span>' +
          '<span class="qo-row-val num">' + (ops.served ? Math.round(served / Math.max(1, ops.served) * 100) : 0) + '% of served</span></div>' +
      '</div>';
    }).join('');
    var subCard = '<div class="bm-sec-head"><h3 class="bm-sec-title">Sub-Queues</h3><span class="bm-col-chip">' + subs.length + ' lanes</span></div>' +
      '<div class="card-group aui-stagger">' + (subRows || '<div class="bm-bd-empty" style="padding:13px">No sub-queue activity in this period.</div>') + '</div>';

    var callers = ops.callers || [];
    var avTones = ['background:var(--mint);color:var(--forest-deep)', 'background:var(--sky);color:var(--ink)', 'background:var(--butter);color:var(--ink)', 'background:var(--peach);color:var(--ink)', 'background:var(--lav);color:var(--ink)'];
    var callerRows = callers.map(function (c, i) {
      return '<div class="qo-caller">' +
        '<span class="qo-av" style="' + avTones[i % avTones.length] + '">' + E(initialsOf(c.name)) + '</span>' +
        '<span class="qo-caller-txt"><span class="qo-caller-name">' + E(c.name) + '</span>' +
          '<span class="qo-caller-sub">' + E(c.role || 'Member') + ' · Avg service ' + E((Number(c.avgService) || 0).toFixed(1)) + 'm</span></span>' +
        '<span class="qo-caller-end"><b class="num">' + (Number(c.served) || 0) + '</b><span>tickets</span></span>' +
      '</div>';
    }).join('');
    var callerCard = '<div class="bm-sec-head"><h3 class="bm-sec-title">Team Caller Identity</h3><span class="bm-col-chip">' + callers.length + ' callers</span></div>' +
      '<div class="card-group aui-stagger">' + (callerRows || '<div class="bm-bd-empty" style="padding:13px">No caller activity in this period.</div>') + '</div>';

    return hero + tiles + subCard + callerCard;
  }

  /* ---- Monthly reminder + Executive Pulse ---- */
  function monthlyPresets(s) {
    return (s.presets || []).filter(function (p) { return p.kind !== 'stock' && p.monthly; });
  }
  function reminderHtml(s) {
    var r = s.burdenReminder;
    if (!r || r.state !== 'due') return '';
    var list = monthlyPresets(s);
    var total = list.reduce(function (a, p) { return a + (Number(p.amount) || 0); }, 0);
    var mn = monthName(r.month || todayISO().slice(0, 7));
    var sub = list.length
      ? list.map(function (p) { return p.name + ' ' + M(p.amount); }).join(' + ') + ' · ' + mn + ' · never auto-logged'
      : 'Review fixed monthly burdens for ' + mn;
    return '<div class="card bm-remind aui-stagger" id="bmReminder">' +
      '<div class="bm-remind-top">' +
        '<span class="row-sq bg-butter">' + I('calendar', 20) + '</span>' +
        '<span class="bm-remind-txt"><span class="bm-remind-title">Monthly fixed burdens are due</span>' +
          '<span class="bm-remind-sub num">' + E(sub) + '</span></span>' +
      '</div>' +
      '<div class="btn-row">' +
        '<button type="button" class="btn forest aui-ripple" onclick="window.QALART_ACTIONS.bmConfirmMonthly()">' + I('check', 15) + ' Confirm &amp; Log · <span class="num">' + M(total) + '</span></button>' +
        '<button type="button" class="btn soft aui-ripple" onclick="window.QALART_ACTIONS.bmSnoozeReminder()">Not now</button>' +
      '</div>' +
    '</div>';
  }
  A.bmConfirmMonthly = function () {
    var s = st();
    var list = monthlyPresets(s);
    if (!list.length) { toast('No monthly presets', 'Mark a burden preset as monthly first.', 'warn'); return; }
    var added = [];
    var date = newEntryDate();
    list.forEach(function (p) {
      var entry = {
        id: nextIdFor(s.expenses || [], 'x'), kind: 'burden', name: p.name, category: p.category || 'Other',
        qty: 1, unitPrice: r2(Number(p.amount) || 0), amount: r2(Number(p.amount) || 0),
        fixedMonthly: true, note: p.note || 'Monthly preset (confirmed)', date: date,
        createdAt: date + 'T' + nowHM() + ':00', fromPreset: p.id
      };
      s.expenses = s.expenses || [];
      s.expenses.push(entry);
      added.push(entry);
    });
    var monthKey = date.slice(0, 7);
    s.burdenReminder = { month: monthKey, state: 'done' };
    var total = added.reduce(function (a, x) { return a + expAmount(x); }, 0);
    rerender();
    toast('Monthly burdens logged', added.length + ' entries · ' + M(total), 'ok', 'Undo', function () {
      var cur = st();
      var ids = added.map(function (x) { return x.id; });
      cur.expenses = (cur.expenses || []).filter(function (x) { return ids.indexOf(x.id) < 0; });
      cur.burdenReminder = { month: monthKey, state: 'due' };
      rerender();
    });
  };
  A.bmSnoozeReminder = function () {
    var s = st();
    s.burdenReminder = { month: (s.burdenReminder && s.burdenReminder.month) || todayISO().slice(0, 7), state: 'snoozed' };
    rerender();
  };

  function pulseHtml(s, ctx, t) {
    var ops = queueOps(s);
    var totalOps = ops.served + ops.noShow + ops.cancelled;
    var rate = totalOps > 0 ? Math.round(ops.served / totalOps * 100) : 0;
    var flow = t.salesTotal + t.costsTotal;
    var salesPct = flow > 0 ? Math.max(2, Math.round(t.salesTotal / flow * 100)) : 50;
    if (flow > 0 && t.costsTotal > 0 && salesPct > 98) salesPct = 98;
    var costsPct = 100 - salesPct;
    var net = t.net;
    var signed = (net < 0 ? '-' : (net > 0 ? '+' : '')) + M(Math.abs(net));
    var dp = deltaPill(s, ctx, net, 'net');
    var delta = dp ? dp.replace(/hs-delta/g, 'bm-pulse-delta') : '<span class="bm-pulse-delta flat">No prior period</span>';
    return '<div class="card bm-pulse aui-stagger" id="execPulse">' +
      '<div class="bm-pulse-top"><span class="bm-pulse-kicker">Executive Pulse</span><span class="bm-pulse-range num">Net cash · ' + E(walletRangeLabel(ctx)) + '</span></div>' +
      '<div class="bm-pulse-main"><span class="bm-pulse-amt num aui-num">' + E(signed) + '</span>' + delta + '</div>' +
      '<div class="bm-pulse-bar">' +
        '<span class="bm-pulse-seg sales" style="width:' + salesPct + '%"></span>' +
        (t.costsTotal > 0 ? '<span class="bm-pulse-seg costs" style="width:' + costsPct + '%"></span>' : '') +
      '</div>' +
      '<div class="bm-pulse-legend"><span class="sales"><i></i>Sales ' + M(t.salesTotal) + '</span><span class="costs"><i></i>Costs ' + M(t.costsTotal) + '</span></div>' +
      '<div class="bm-pulse-grid">' +
        '<div class="bm-pulse-stat"><span>True AOV</span><b class="num">' + M(t.trueAov) + '</b></div>' +
        '<div class="bm-pulse-stat"><span>Ordered</span><b class="num">' + t.ordered + ' / ' + t.tickets + '</b></div>' +
        '<div class="bm-pulse-stat"><span>Served Rate</span><b class="num">' + rate + '%</b></div>' +
      '</div>' +
      '<div class="bm-pulse-foot"><span>Cash basis · burdens + stock deducted once</span><span>Served <b class="num">' + ops.served + '</b></span></div>' +
    '</div>';
  }

  /* ---- render Account (Hub) ---- */
  function periodTabsHtml(period) {
    var tabs = [['day', 'Day'], ['month', 'Month'], ['year', 'Year'], ['all', 'All'], ['custom', 'Custom']];
    return '<div class="aui-tabs hs-tabs" id="walletTabs"><span class="aui-thumb"></span>' +
      tabs.map(function (t) {
        var on = t[0] === period;
        return '<button type="button" class="aui-tab' + (on ? ' active' : '') + '" aria-pressed="' + (on ? 'true' : 'false') + '" onclick="window.QALART_ACTIONS.hubWalletPeriod(\'' + t[0] + '\')">' + t[1] + '</button>';
      }).join('') + '</div>';
  }
  function drillTabsHtml(tab) {
    return '<div class="aui-tabs bm-hub-tabs" id="hubDrillTabs"><span class="aui-thumb"></span>' +
      '<button type="button" class="aui-tab' + (tab === 'finance' ? ' active' : '') + '" aria-pressed="' + (tab === 'finance' ? 'true' : 'false') + '" onclick="window.QALART_ACTIONS.bmHubTab(\'finance\')">' + I('chart', 15) + ' Finance</button>' +
      '<button type="button" class="aui-tab' + (tab === 'queue' ? ' active' : '') + '" aria-pressed="' + (tab === 'queue' ? 'true' : 'false') + '" onclick="window.QALART_ACTIONS.bmHubTab(\'queue\')">' + I('clock', 15) + ' Queue Ops</button>' +
    '</div>';
  }
  function hubActionsHtml() {
    return '<div class="bm-hub-actions">' +
      '<button type="button" class="btn forest aui-ripple" onclick="window.QALART_ACTIONS.bmLogBurden()">' + I('plus', 15) + ' Log Cost</button>' +
      '<button type="button" class="btn soft aui-ripple" onclick="window.QALART_ACTIONS.hubExportXlsx()">' + I('download', 15) + ' Export .xlsx</button>' +
    '</div>';
  }
  A.bmHubTab = function (tab) {
    st().hubTab = tab === 'queue' ? 'queue' : 'finance';
    rerender();
  };

  function renderAccountV2(s) {
    s = s || st();
    var v = variant();
    var wide = wideC();
    var period = walletPeriodKey(s);
    var ctx = walletContext(s, period);
    var t = walletTotals(s, ctx);
    var tab = s.hubTab === 'queue' ? 'queue' : 'finance';
    var html = '<div class="screen bm-hub' + (wide ? ' bm-wide' : '') + (v === 'B' ? ' bm-hub-b' : '') + '" id="screen-account">';
    html += periodTabsHtml(period);
    if (v === 'B') html += pulseHtml(s, ctx, t);
    html += reminderHtml(s);
    if (wide) {
      html += '<div class="bm-hub-split">' +
        '<div class="bm-col">' +
          '<div class="bm-col-head"><span class="bm-col-title"><i>' + I('chart', 13) + '</i>Finance</span><span class="bm-col-chip">Cash basis</span></div>' +
          hubActionsHtml() +
          financeBodyHtml(s, ctx, t, 'net') +
        '</div>' +
        '<div class="bm-col">' +
          '<div class="bm-col-head"><span class="bm-col-title"><i>' + I('clock', 13) + '</i>Queue Operations</span><span class="bm-col-chip">' + E(queueOps(s).queueName) + '</span></div>' +
          queueBodyHtml(s, ctx) +
        '</div>' +
      '</div>';
    } else {
      html += drillTabsHtml(tab);
      html += hubActionsHtml();
      html += tab === 'queue' ? queueBodyHtml(s, ctx) : financeBodyHtml(s, ctx, t, v === 'B' ? 'sales' : 'net');
    }
    html += '</div>';
    return html;
  }

  /* ---- editable / hideable goal ring ---- */
  function buildGoalSheet() {
    var s = st();
    var period = walletPeriodKey(s);
    var ctx = walletContext(s, period);
    var goal = walletGoal(period, s);
    var showOn = s.goalShow !== false;
    var target = variant() === 'B' ? 'Sales target' : 'Net Cash Profit target';
    return sheetTop('Goal Ring') +
      '<div class="bm-export-meta">' +
        '<span class="row-sq bg-mint">' + I('chart', 20) + '</span>' +
        '<span class="bm-export-meta-txt"><span class="bm-export-meta-name">' + E(walletRangeLabel(ctx)) + '</span>' +
          '<span class="bm-export-meta-sub num">' + target + ' · ' + E(codeOf(s)) + '</span></span>' +
      '</div>' +
      '<div class="card-group bm-switch-rows">' +
        '<div class="set-row"><span class="row-sq bg-butter">' + I('eye', 18) + '</span>' +
          '<span class="row-txt"><span class="row-title">Show goal ring</span><span class="row-sub">Display the progress ring on the hero card</span></span>' +
          '<label class="q-sw"><input type="checkbox" id="bmGoalShow"' + (showOn ? ' checked' : '') + '><span></span></label></div>' +
      '</div>' +
      '<div class="field"><label class="label" for="bmGoalValue">Goal for this period (' + E(codeOf(s)) + ')</label>' +
        '<input class="input num" id="bmGoalValue" type="number" min="0" step="1" inputmode="decimal" placeholder="0" value="' + E(goal) + '"></div>' +
      '<div class="form-err" id="bmGoalErr" hidden></div>' +
      '<p class="bm-note" style="margin:0 2px 4px">The ring compares the hero amount for the selected period against this target. Each period keeps its own goal; moving the period slider edits that period\'s goal.</p>' +
      '<div class="btn-row" style="margin-top:6px">' +
        '<button type="button" class="btn soft aui-ripple" onclick="window.QALART_ACTIONS.bmResetGoal()">Use Default</button>' +
        '<button type="button" class="btn forest aui-ripple" onclick="window.QALART_ACTIONS.bmSaveGoal()">' + I('check', 15) + ' Save Goal</button>' +
      '</div>';
  }
  A.bmOpenGoalSheet = function () { openSheet(buildGoalSheet(), 'goal'); };
  A.bmSaveGoal = function () {
    var s = st();
    var period = walletPeriodKey(s);
    var raw = String(val('bmGoalValue', '')).trim();
    var n = Number(raw);
    if (raw === '' || !isFinite(n) || n <= 0) {
      var e = byId('bmGoalErr');
      if (e) { e.textContent = 'Enter a goal above zero.'; e.hidden = false; e.style.display = 'block'; }
      return;
    }
    var show = checked('bmGoalShow', true);
    s.goalShow = show;
    s.goals = s.goals || {};
    s.goals[period] = r2(n);
    closeSheet();
    rerender();
    toast('Goal updated', walletRangeLabel(walletContext(s, period)) + ' · ' + M(n) + (show ? '' : ' · ring hidden'), 'ok');
  };
  A.bmResetGoal = function () {
    var s = st();
    var period = walletPeriodKey(s);
    if (s.goals) delete s.goals[period];
    s.goalShow = checked('bmGoalShow', true);
    closeSheet();
    rerender();
    toast('Default goal restored', walletRangeLabel(walletContext(s, period)) + ' · ' + M(walletGoal(period, s)) + (s.goalShow ? '' : ' · ring hidden'), 'ok');
  };

  /* ============================================================
     8. EXPORT .XLSX SHEET (6 sheets, on-device)
     ============================================================ */
  var EXPORT_SHEETS = [
    { id: 'exec', icon: 'sparkles', tone: 'bg-mint', title: 'Executive Summary' },
    { id: 'queue', icon: 'clock', tone: 'bg-sky', title: 'Queue Operations' },
    { id: 'sales', icon: 'bag', tone: 'bg-butter', title: 'Sales Ledger' },
    { id: 'burdens', icon: 'receipt', tone: 'bg-peach', title: 'Burdens & Purchases' },
    { id: 'catalog', icon: 'store', tone: 'bg-lav', title: 'Catalog Performance' },
    { id: 'trend', icon: 'chart', tone: 'bg-mint', title: 'Daily Trend' }
  ];
  function exportCounts(s, ctx, t) {
    var ops = queueOps(s);
    return {
      exec: 1,
      queue: 8 + (ops.subQueues || []).length + (ops.callers || []).length,
      sales: t.sales.length,
      burdens: t.expenses.length,
      catalog: topItemsData(s, t.sales).length,
      trend: statBuckets(s, ctx).length
    };
  }
  function exportSubTexts(s, ctx, t, c) {
    return {
      exec: '1 row · Net cash profit, True AOV, served rate',
      queue: c.queue + ' rows · Avg wait, peak hours, callers',
      sales: c.sales + ' rows · Ticket orders with line items',
      burdens: c.burdens + ' rows · Burdens and stock purchases',
      catalog: c.catalog + ' rows · Qty, revenue and gross margin',
      trend: c.trend + ' rows · Sales vs costs per period bucket'
    };
  }
  function buildExportSheet(s) {
    s = s || st();
    var period = walletPeriodKey(s);
    var ctx = walletContext(s, period);
    var t = walletTotals(s, ctx);
    var counts = exportCounts(s, ctx, t);
    var subs = exportSubTexts(s, ctx, t, counts);
    var store = s.store || {};
    var rowCount = 0;
    var rows = EXPORT_SHEETS.map(function (sh) {
      rowCount += counts[sh.id] || 0;
      return '<button type="button" class="set-row bm-xrow" data-sheet="' + sh.id + '" aria-pressed="true" onclick="window.QALART_ACTIONS.bmExportToggle(this)">' +
        '<span class="row-sq ' + sh.tone + '">' + I(sh.icon, 18) + '</span>' +
        '<span class="row-txt"><span class="row-title">' + E(sh.title) + '</span><span class="row-sub">' + E(subs[sh.id]) + '</span></span>' +
        '<span class="aui-chk on" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5 9.5 17 19 7.5"/></svg></span>' +
      '</button>';
    }).join('');
    return sheetTop('Export .xlsx') +
      '<div class="bm-export-meta">' +
        '<span class="row-sq bg-mint">' + I('store', 20) + '</span>' +
        '<span class="bm-export-meta-txt"><span class="bm-export-meta-name">' + E(store.name || 'Store') + '</span>' +
          '<span class="bm-export-meta-sub num">' + E(walletRangeLabel(ctx)) + ' · ' + E(codeOf(s)) + ' · ' + rowCount + ' rows</span></span>' +
        '<span class="bm-col-chip">6 sheets</span>' +
      '</div>' +
      '<div class="card-group bm-xgroup aui-stagger">' + rows + '</div>' +
      '<p class="bm-export-note">Generated on this device. Every sheet follows the selected Wallet period; Net Cash Profit never double-counts catalog cost prices.</p>' +
      '<div class="btn-row" style="margin-top:12px">' +
        '<button type="button" class="btn forest aui-ripple" onclick="window.QALART_ACTIONS.bmDoExport()">' + I('download', 16) + ' Download .xlsx</button>' +
      '</div>';
  }
  A.bmExportToggle = function (btn) {
    if (!btn) return;
    var chk = btn.querySelector ? btn.querySelector('.aui-chk') : null;
    var on = !(btn.getAttribute('aria-pressed') === 'true');
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (chk && chk.classList) chk.classList.toggle('on', on);
  };
  A.bmDoExport = function () {
    var s = st();
    var rows = [];
    try { rows = document.querySelectorAll('#sheetBody .bm-xrow'); } catch (e) { rows = []; }
    var picked = [];
    for (var i = 0; i < rows.length; i++) if (rows[i].getAttribute('aria-pressed') === 'true') picked.push(rows[i].getAttribute('data-sheet'));
    if (!picked.length) { toast('Pick at least one sheet', 'Tap a sheet row to include it in the workbook.', 'warn'); return; }
    var slug = String((s.store && s.store.name) || 'qalart-store').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'qalart-store';
    var fname = slug + '-report-' + focusDate(s) + '.xlsx';
    closeSheet();
    toast('Workbook downloaded', fname + ' · ' + picked.length + ' sheet' + (picked.length === 1 ? '' : 's'), 'ok');
  };
  A.hubExportXlsx = function () {
    var s = st();
    if (!buildLedger(s).length && s.emptyPreview) { toast('Nothing to export', 'No ledger entries yet.', 'warn'); return; }
    openSheet(buildExportSheet(s), 'export');
  };

  /* The untouched Pantry Actions category dialog also respects the v2 20-category ceiling */
  var origCreateCategory = A.opCreateCategory;
  if (typeof origCreateCategory === 'function') {
    A.opCreateCategory = function () {
      var s = st();
      var count = (s.categories || []).filter(function (c) { return c.id !== 'all'; }).length;
      if (count >= 20) {
        var err = byId('catErr');
        if (err) { err.textContent = 'Category limit reached (20). Remove one before adding another.'; err.hidden = false; err.style.display = 'block'; }
        return;
      }
      return origCreateCategory.apply(this, arguments);
    };
  }

  /* ============================================================
     9. REGISTER OVERRIDES
     ============================================================ */
  SCREENS.store = Object.assign({}, SCREENS.store || { id: 'store', shell: 'root', role: 'operator', tab: 2 }, { render: renderStoreV2 });
  SCREENS.csv_import = Object.assign({}, SCREENS.csv_import || { id: 'csv_import', shell: 'sub', role: 'operator', tab: 2 }, { render: renderCsvImportV2 });
  SCREENS.account = Object.assign({}, SCREENS.account || { id: 'account', shell: 'root', role: 'operator', tab: 3 }, { render: renderAccountV2 });

})();
