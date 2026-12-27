package com.qalart.plugins.tvboard

/**
 * Static, CSP-safe HTML/CSS/JS assets served exclusively under `/board/<token>/`.
 *
 * Security invariant: `BOARD_JS` uses STRICTLY `document.createElement` + `textContent`
 * (zero dynamic markup insertion, zero string evaluation).
 */
object TvBoardAssets {
    val INDEX_HTML: String = """
<!doctype html>
<html lang="en" dir="ltr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Qalart TV Board</title>
  <link rel="stylesheet" href="./board.css">
</head>
<body>
  <div id="app" class="tv-shell">
    <div id="offlineBanner" class="tv-offline" hidden>Offline — showing last known queue state</div>
    <div id="callBanner" class="tv-callout" role="alert" hidden>
      <div class="tv-callout-kicker" id="callBannerLabel">NOW CALLING</div>
      <div class="tv-callout-code" id="callBannerCode"></div>
      <div class="tv-callout-meta" id="callBannerMeta"></div>
    </div>

    <header class="tv-head">
      <div class="tv-brand">
        <div class="tv-store" id="storeName">Qalart</div>
        <div class="tv-queue" id="queueMeta">Waiting for queue…</div>
      </div>
      <div class="tv-head-actions">
        <span class="tv-pill" id="liveStatus">LIVE</span>
        <button type="button" class="tv-sound-btn" id="soundBtn">Enable sound</button>
      </div>
    </header>

    <main class="tv-grid">
      <section class="tv-hero" aria-label="Now Serving">
        <div class="tv-hero-top">
          <span class="tv-kicker" id="nowServingLabel">NOW SERVING</span>
          <span class="tv-badge" id="pausedBadge" hidden>PAUSED</span>
        </div>
        <div class="tv-serving-code" id="servingCode">—</div>
        <div class="tv-serving-sub" id="servingSub"></div>
        <div class="tv-caller" id="servingCaller" hidden></div>

        <div class="tv-qr-card" id="qrCard">
          <img class="tv-qr-img" id="qrImg" src="./qr.svg" alt="Join QR">
          <div class="tv-qr-meta">
            <div class="tv-qr-lbl" id="scanLabel">Scan to join</div>
            <div class="tv-qr-code" id="queueCode"></div>
          </div>
        </div>
      </section>

      <section class="tv-waiting" aria-label="Up Next">
        <div class="tv-wait-head">
          <span class="tv-kicker" id="waitingLabel">UP NEXT</span>
          <span class="tv-count" id="waitingCount">0</span>
        </div>
        <ul class="tv-wait-list" id="waitingList"></ul>
        <div class="tv-empty" id="emptyWaiting" hidden>No tickets waiting</div>
      </section>
    </main>
  </div>
  <script src="./board.js"></script>
</body>
</html>
""".trimIndent()

    val BOARD_CSS: String = """
:root{
  --bg:#0E1E15;
  --panel:#162D20;
  --panel-alt:#1E3A2A;
  --cream:#FAF7F0;
  --muted:#B6C8BC;
  --forest:#236B43;
  --mint:#CFEAD9;
  --accent:#67D594;
  --warn:#F6C453;
  --danger:#E35B4B;
  --line:rgba(250,247,240,0.12);
}
*{box-sizing:border-box}
html,body{margin:0;padding:0;height:100%;background:var(--bg);color:var(--cream);font-family:system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans Arabic",sans-serif}
.tv-shell{min-height:100vh;display:flex;flex-direction:column;padding:24px 28px;gap:18px}
.tv-offline{background:#5B261F;color:#FFE9E5;border:1px solid rgba(255,200,190,0.35);border-radius:16px;padding:12px 18px;font-weight:700;text-align:center;font-size:18px}
.tv-callout{position:fixed;inset:24px 28px auto 28px;z-index:20;background:linear-gradient(135deg,#236B43,#17472C);border:3px solid var(--accent);border-radius:26px;padding:26px 32px;text-align:center;box-shadow:0 24px 70px rgba(0,0,0,0.55)}
.tv-callout-kicker{font-size:18px;letter-spacing:.14em;font-weight:800;color:var(--mint)}
.tv-callout-code{font-size:clamp(54px,9vw,112px);font-weight:900;line-height:1.05;margin:6px 0;color:#fff;font-variant-numeric:tabular-nums}
.tv-callout-meta{font-size:clamp(20px,2.5vw,32px);font-weight:700;color:var(--mint)}
.tv-head{display:flex;align-items:center;justify-content:space-between;gap:16px;padding-bottom:14px;border-bottom:1px solid var(--line)}
.tv-store{font-size:clamp(24px,3vw,36px);font-weight:800;letter-spacing:-.02em}
.tv-queue{font-size:18px;color:var(--muted);margin-top:2px}
.tv-head-actions{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.tv-pill{padding:8px 16px;border-radius:999px;background:rgba(103,213,148,0.18);color:var(--accent);font-weight:800;letter-spacing:.08em;font-size:14px}
.tv-pill.off{background:rgba(227,91,75,0.22);color:#FFC4BC}
.tv-sound-btn{border:1px solid var(--line);background:var(--panel-alt);color:var(--cream);padding:10px 18px;border-radius:999px;font-weight:700;font-size:15px;cursor:pointer}
.tv-sound-btn.on{background:var(--forest);border-color:var(--accent);color:#fff}
.tv-grid{flex:1;display:grid;grid-template-columns:minmax(320px,1.25fr) minmax(280px,1fr);gap:22px;align-items:stretch}
.tv-hero{background:var(--panel);border:2px solid var(--forest);border-radius:28px;padding:28px;display:flex;flex-direction:column;justify-content:space-between;gap:18px}
.tv-hero-top{display:flex;align-items:center;justify-content:space-between;gap:12px}
.tv-kicker{font-size:16px;letter-spacing:.12em;font-weight:800;color:var(--accent)}
.tv-badge{background:rgba(246,196,83,0.2);color:var(--warn);padding:6px 14px;border-radius:999px;font-weight:800;font-size:14px}
.tv-serving-code{font-size:clamp(68px,11vw,148px);font-weight:900;line-height:1;letter-spacing:-.04em;color:#fff;font-variant-numeric:tabular-nums}
.tv-serving-sub{font-size:clamp(20px,2.4vw,30px);color:var(--mint);font-weight:700;min-height:1.2em}
.tv-caller{display:inline-flex;align-self:flex-start;padding:10px 18px;border-radius:14px;background:rgba(103,213,148,0.16);color:#E8FBF0;font-weight:800;font-size:20px}
.tv-qr-card{display:flex;align-items:center;gap:18px;background:rgba(255,255,255,0.06);border:1px solid var(--line);border-radius:20px;padding:14px 18px}
.tv-qr-img{width:120px;height:120px;border-radius:14px;background:#fff;padding:6px;flex:0 0 120px}
.tv-qr-lbl{font-size:16px;color:var(--muted);font-weight:600}
.tv-qr-code{font-size:32px;font-weight:900;letter-spacing:.08em;color:#fff;font-variant-numeric:tabular-nums;margin-top:4px}
.tv-waiting{background:var(--panel);border:1px solid var(--line);border-radius:28px;padding:24px;display:flex;flex-direction:column;gap:14px}
.tv-wait-head{display:flex;align-items:center;justify-content:space-between}
.tv-count{background:var(--panel-alt);color:var(--mint);padding:4px 14px;border-radius:999px;font-weight:800;font-size:18px;font-variant-numeric:tabular-nums}
.tv-wait-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px}
.tv-wait-row{display:flex;align-items:center;justify-content:space-between;gap:12px;background:var(--panel-alt);border-radius:18px;padding:14px 18px;border:1px solid var(--line)}
.tv-wait-row.called{border-color:var(--accent);background:rgba(35,107,67,0.45)}
.tv-wait-code{font-size:28px;font-weight:900;font-variant-numeric:tabular-nums;color:#fff}
.tv-wait-guest{font-size:17px;color:var(--muted);margin-top:2px}
.tv-wait-tag{padding:6px 12px;border-radius:999px;background:rgba(207,234,217,0.14);color:var(--mint);font-weight:700;font-size:14px;white-space:nowrap}
.tv-empty{color:var(--muted);font-size:18px;text-align:center;padding:28px 12px}
@media (max-width:860px){.tv-grid{grid-template-columns:1fr}}
""".trimIndent()

    val BOARD_JS: String = """
(function () {
  'use strict';
  var soundEnabled = false;
  var audioCtx = null;
  var pollTimer = null;
  var bannerTimer = null;
  var lastAnnouncementKey = '';
  var lastQrJoinUrl = '';

  function byId(id) {
    return document.getElementById(id);
  }

  function labelsFor(locale) {
    var code = String(locale || 'en').slice(0, 2).toLowerCase();
    if (code === 'ar') {
      return {
        live: 'مباشر',
        offline: 'غير متصل — عرض آخر حالة محفوظة',
        paused: 'متوقف مؤقتاً',
        nowServing: 'يُخدم الآن',
        nowCalling: 'النداء الحالي',
        upNext: 'التالي في الدور',
        empty: 'لا توجد تذاكر بالانتظار',
        scan: 'امسح الرمز للانضمام',
        soundOff: 'تفعيل الصوت',
        soundOn: 'الصوت مفعّل'
      };
    }
    return {
      live: 'LIVE',
      offline: 'Offline — showing last known queue state',
      paused: 'PAUSED',
      nowServing: 'NOW SERVING',
      nowCalling: 'NOW CALLING',
      upNext: 'UP NEXT',
      empty: 'No tickets waiting',
      scan: 'Scan to join',
      soundOff: 'Enable sound',
      soundOn: 'Sound enabled'
    };
  }

  function playChime() {
    if (!soundEnabled) return;
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      var now = audioCtx.currentTime;
      function tone(freq, offset, dur) {
        var osc = audioCtx.createOscillator();
        var gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + offset);
        gain.gain.setValueAtTime(0.001, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.22, now + offset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + dur + 0.03);
      }
      tone(783.99, 0, 0.42);
      tone(987.77, 0.22, 0.6);
    } catch (_e) {
      /* Ignore Web Audio errors on older TVs. */
    }
  }

  function clearChildren(el) {
    while (el.firstChild) {
      el.removeChild(el.firstChild);
    }
  }

  function showAnnouncement(ann, locale) {
    if (!ann || !ann.ticketCode) return;
    var key = String(ann.ticketCode) + '@' + String(ann.announcedAtMs || 0);
    var lbl = labelsFor(locale);
    var banner = byId('callBanner');
    byId('callBannerLabel').textContent = lbl.nowCalling;
    byId('callBannerCode').textContent = String(ann.ticketCode);
    var parts = [];
    if (ann.subQueueName) parts.push(String(ann.subQueueName));
    if (ann.calledByIdentity) parts.push(String(ann.calledByIdentity));
    else if (ann.counterName) parts.push(String(ann.counterName));
    byId('callBannerMeta').textContent = parts.join(' · ');
    banner.hidden = false;

    if (key !== lastAnnouncementKey) {
      lastAnnouncementKey = key;
      playChime();
    }

    if (bannerTimer) clearTimeout(bannerTimer);
    var remaining = Number(ann.durationMs) || 10000;
    if (ann.expiresAtMs && typeof Date.now === 'function') {
      var delta = Number(ann.expiresAtMs) - Date.now();
      if (delta > 0 && delta < remaining) remaining = delta;
    }
    bannerTimer = setTimeout(function () {
      banner.hidden = true;
    }, Math.max(1000, Math.min(remaining, 15000)));
  }

  function renderState(state) {
    if (!state || typeof state !== 'object') return;
    var locale = state.locale || 'en';
    var isAr = String(locale).slice(0, 2).toLowerCase() === 'ar';
    document.documentElement.lang = isAr ? 'ar' : 'en';
    document.documentElement.dir = isAr ? 'rtl' : 'ltr';

    var lbl = labelsFor(locale);
    byId('storeName').textContent = state.storeName || 'Qalart';
    var qMeta = [];
    if (state.queueName) qMeta.push(state.queueName);
    if (state.queueCode) qMeta.push(state.queueCode);
    byId('queueMeta').textContent = qMeta.join(' · ');
    byId('nowServingLabel').textContent = lbl.nowServing;
    byId('waitingLabel').textContent = lbl.upNext;
    byId('scanLabel').textContent = lbl.scan;
    byId('emptyWaiting').textContent = lbl.empty;
    byId('offlineBanner').textContent = lbl.offline;
    byId('offlineBanner').hidden = !state.isOffline;

    var livePill = byId('liveStatus');
    livePill.textContent = state.isOffline ? 'OFFLINE' : lbl.live;
    livePill.className = state.isOffline ? 'tv-pill off' : 'tv-pill';

    var pausedBadge = byId('pausedBadge');
    pausedBadge.textContent = lbl.paused;
    pausedBadge.hidden = !state.isPaused;

    var soundBtn = byId('soundBtn');
    soundBtn.textContent = soundEnabled ? lbl.soundOn : lbl.soundOff;

    byId('servingCode').textContent = state.nowServingCode || '—';
    var subParts = [];
    if (state.nowServingGuest) subParts.push(String(state.nowServingGuest));
    if (state.nowServingSubQueue) subParts.push(String(state.nowServingSubQueue));
    byId('servingSub').textContent = subParts.join(' · ');

    var callerEl = byId('servingCaller');
    if (state.calledByIdentity) {
      callerEl.textContent = String(state.calledByIdentity);
      callerEl.hidden = false;
    } else {
      callerEl.textContent = '';
      callerEl.hidden = true;
    }

    byId('queueCode').textContent = state.queueCode || '';
    var qrCard = byId('qrCard');
    if (state.joinUrl) {
      qrCard.hidden = false;
      if (state.joinUrl !== lastQrJoinUrl) {
        lastQrJoinUrl = state.joinUrl;
        byId('qrImg').setAttribute('src', './qr.svg?v=' + encodeURIComponent(String(state.version || 0)));
      }
    } else {
      qrCard.hidden = true;
    }

    var list = Array.isArray(state.waitingList) ? state.waitingList : [];
    byId('waitingCount').textContent = String(list.length);
    var ul = byId('waitingList');
    clearChildren(ul);
    byId('emptyWaiting').hidden = list.length > 0;

    for (var i = 0; i < list.length; i++) {
      var entry = list[i];
      if (!entry) continue;
      var li = document.createElement('li');
      li.className = (entry.status === 'called' || entry.status === 'en_route')
        ? 'tv-wait-row called'
        : 'tv-wait-row';

      var left = document.createElement('div');
      var codeEl = document.createElement('div');
      codeEl.className = 'tv-wait-code';
      codeEl.textContent = String(entry.ticketCode || '');
      left.appendChild(codeEl);

      if (entry.guestName) {
        var guestEl = document.createElement('div');
        guestEl.className = 'tv-wait-guest';
        guestEl.textContent = String(entry.guestName);
        left.appendChild(guestEl);
      }
      li.appendChild(left);

      if (entry.subQueueName) {
        var tag = document.createElement('span');
        tag.className = 'tv-wait-tag';
        tag.textContent = String(entry.subQueueName);
        li.appendChild(tag);
      }
      ul.appendChild(li);
    }

    if (state.activeAnnouncement) {
      showAnnouncement(state.activeAnnouncement, locale);
    }
  }

  function fetchState() {
    var xhr = new XMLHttpRequest();
    xhr.open('GET', './state', true);
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.onreadystatechange = function () {
      if (xhr.readyState === 4 && xhr.status === 200) {
        try {
          renderState(JSON.parse(xhr.responseText));
        } catch (_e) {
          /* Ignore malformed snapshot. */
        }
      }
    };
    xhr.send();
  }

  function startPollingFallback() {
    if (pollTimer) return;
    pollTimer = setInterval(fetchState, 3000);
  }

  function stopPollingFallback() {
    if (!pollTimer) return;
    clearInterval(pollTimer);
    pollTimer = null;
  }

  byId('soundBtn').addEventListener('click', function () {
    soundEnabled = true;
    var btn = byId('soundBtn');
    btn.className = 'tv-sound-btn on';
    btn.textContent = labelsFor(document.documentElement.lang).soundOn;
    playChime();
  });

  fetchState();

  if (typeof window.EventSource === 'function') {
    var es = new window.EventSource('./events');
    es.onopen = function () {
      stopPollingFallback();
    };
    es.addEventListener('state', function (ev) {
      try {
        renderState(JSON.parse(ev.data));
      } catch (_e) {
        /* Ignore malformed SSE payload. */
      }
    });
    es.addEventListener('call_announcement', function (ev) {
      try {
        showAnnouncement(JSON.parse(ev.data), document.documentElement.lang);
      } catch (_e) {
        /* Ignore malformed announcement payload. */
      }
    });
    es.onerror = function () {
      /* Older Smart TVs fall back to /state polling when SSE drops. */
      startPollingFallback();
    };
  } else {
    startPollingFallback();
  }
})();
""".trimIndent()
}
