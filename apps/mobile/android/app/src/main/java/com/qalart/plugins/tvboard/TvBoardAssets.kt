package com.qalart.plugins.tvboard

/**
 * Static, CSP-safe HTML/CSS/JS assets served exclusively under `/board/<token>/`.
 *
 * Design: v3 `WD.tv` — full-viewport color-band monolith matching the approved prototype
 * at 1280x720 (and scaling proportionally to 1920x1080 via `--u`), with a dark `#1C130C`
 * Up-Next rail and offline-friendly QR footer.
 *
 * Performance invariant: runs smoothly on weak television browsers — animates ONLY
 * `transform` and `opacity` (zero `backdrop-filter`, zero `clip-path` animations,
 * zero external libraries). Polling diffs state signatures so identical snapshots never
 * rebuild DOM nodes or re-trigger animations.
 *
 * Security invariant: `BOARD_JS` uses STRICTLY `document.createElement` + `textContent`
 * (zero dynamic markup insertion, zero string evaluation, zero external assets).
 */
object TvBoardAssets {
    val INDEX_HTML: String = """
<!doctype html>
<html lang="en" dir="ltr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Qalart TV Display</title>
  <link rel="stylesheet" href="./board.css">
</head>
<body>
  <div id="app" class="TV k-a">
    <div id="offlineBanner" class="tvo" role="status" hidden>Offline — showing last known queue state</div>

    <section class="t1 m-dark" aria-label="Now Serving">
      <header class="t1-hd">
        <b id="storeName">Qalart</b>
        <span id="queueNameWrap">
          <span id="queueName"></span>
          <span class="t1-paused" id="pausedBadge" hidden>PAUSED</span>
        </span>
      </header>

      <div class="t1-label-row">
        <span class="m-live-dot" id="liveDot" aria-hidden="true"></span>
        <small id="nowServingLabel">NOW SERVING</small>
      </div>

      <div class="m-num" id="servingCodeWrap" dir="ltr">
        <span class="m-hash" id="servingHash" hidden>#</span>
        <span class="m-digits dg" id="servingCode">—</span>
      </div>

      <h2 id="servingMeta"></h2>
    </section>

    <aside class="t2 m-light" aria-label="Up Next">
      <div class="t2-hd">
        <small class="t2-title" id="waitingLabel">UP NEXT</small>
        <div class="m-controls" id="fsControls">
          <button type="button" class="m-ctrl" id="fullscreenBtn">Fullscreen</button>
        </div>
      </div>
      <ol class="m-rows" id="waitingList"></ol>
      <p class="m-empty" id="emptyWaiting" hidden>
        <span id="emptyWaitingTitle">No tickets waiting</span>
      </p>

      <footer class="tqr">
        <div class="m-qr-wrap" id="qrCard">
          <div class="qrs">
            <img class="m-qr-img" id="qrImg" src="./qr.svg" alt="Join QR">
          </div>
          <div class="tqr-meta">
            <small id="scanLabel">Scan to join</small>
            <b class="num" id="queueCode" dir="ltr"></b>
          </div>
        </div>
      </footer>
    </aside>

    <div id="callBanner" class="m-callout" role="status" aria-live="assertive" aria-atomic="true" hidden>
      <div class="m-callout-panel" id="callBannerPanel">
        <div class="m-callout-a">
          <span class="m-callout-kicker" id="callBannerLabel">NOW CALLING</span>
          <span class="m-callout-num" id="callBannerCode" dir="ltr"></span>
        </div>
        <div class="m-callout-msg" id="callBannerMeta"></div>
      </div>
    </div>
  </div>
  <script src="./board.js"></script>
</body>
</html>
""".trimIndent()

    val BOARD_CSS: String = """
@font-face{
  font-family:"Cairo";
  font-style:normal;
  font-weight:600;
  font-display:swap;
  src:url("./fonts/cairo-ar-600.woff2") format("woff2");
  unicode-range:U+0600-06FF,U+0750-077F,U+08A0-08FF,U+FB50-FDFF,U+FE70-FEFF;
}
@font-face{
  font-family:"Cairo";
  font-style:normal;
  font-weight:700;
  font-display:swap;
  src:url("./fonts/cairo-ar-700.woff2") format("woff2");
  unicode-range:U+0600-06FF,U+0750-077F,U+08A0-08FF,U+FB50-FDFF,U+FE70-FEFF;
}
@font-face{
  font-family:"Cairo";
  font-style:normal;
  font-weight:800;
  font-display:swap;
  src:url("./fonts/cairo-ar-800.woff2") format("woff2");
  unicode-range:U+0600-06FF,U+0750-077F,U+08A0-08FF,U+FB50-FDFF,U+FE70-FEFF;
}
@font-face{
  font-family:"Cairo";
  font-style:normal;
  font-weight:700;
  font-display:swap;
  src:url("./fonts/cairo-lat-700.woff2") format("woff2");
  unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;
}
@font-face{
  font-family:"Cairo";
  font-style:normal;
  font-weight:800;
  font-display:swap;
  src:url("./fonts/cairo-lat-800.woff2") format("woff2");
  unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;
}
:root{
  --u:min(calc(100vw / 1280), calc(100vh / 720));
  --rail:#1C130C;
  --cream:#FFF9EF;
  --honey:#FFC73A;
  --danger:#B3261E;
}
.k-a{--b:#F6E4C8;--k:#2A1608}
.k-b{--b:#F9C6D0;--k:#3A0E1B}
.k-c{--b:#45132C;--k:#FFE9CF}
.k-d{--b:#FF6A3A;--k:#2A0C02}
.k-e{--b:#BDE4C6;--k:#0F2E19}
.k-f{--b:#2340E8;--k:#FFFFFF}
.k-g{--b:#FFC73A;--k:#40140A}
*{box-sizing:border-box;margin:0;padding:0}
[hidden]{display:none !important}
html,body{
  width:100%;
  height:100%;
  overflow:hidden;
  background:var(--rail);
  color:var(--cream);
  font-family:"Cairo","Segoe UI",system-ui,-apple-system,sans-serif;
  -webkit-font-smoothing:antialiased;
}
.TV{
  position:relative;
  width:100vw;
  height:100vh;
  display:grid;
  grid-template-columns:1fr calc(430 * var(--u));
  overflow:hidden;
  background:var(--b);
  color:var(--k);
}
.TV.has-offline .t1,
.TV.has-offline .t2{
  padding-top:calc(62 * var(--u));
}
.tvo{
  position:fixed;
  top:0;
  left:0;
  right:0;
  z-index:80;
  background:var(--danger);
  color:#FFFFFF;
  font-weight:800;
  font-size:calc(22 * var(--u));
  line-height:1.3;
  text-align:center;
  padding:calc(10 * var(--u)) calc(24 * var(--u));
  white-space:nowrap;
  overflow:hidden;
  text-overflow:ellipsis;
  animation:tvReconnectPulse 2.4s ease-in-out infinite;
  will-change:opacity;
}

/* ---- Primary Serving Canvas (.t1) ---- */
.t1{
  position:relative;
  display:flex;
  flex-direction:column;
  justify-content:flex-start;
  padding:calc(38 * var(--u)) calc(54 * var(--u));
  min-width:0;
  min-height:0;
  overflow:hidden;
}
.t1-hd{
  display:flex;
  align-items:baseline;
  gap:calc(22 * var(--u));
  flex-wrap:wrap;
}
.t1-hd b{
  font-size:calc(30 * var(--u));
  font-weight:900;
  line-height:1.2;
}
.t1-hd span{
  font-size:calc(24 * var(--u));
  font-weight:700;
  opacity:.86;
}
.t1-paused{
  display:inline-block;
  margin-inline-start:calc(12 * var(--u));
  padding:calc(2 * var(--u)) calc(14 * var(--u));
  border-radius:999px;
  background:var(--k);
  color:var(--b);
  font-size:calc(18 * var(--u));
  font-weight:900;
  vertical-align:middle;
}
.t1-label-row{
  display:flex;
  align-items:center;
  gap:calc(14 * var(--u));
  margin-top:calc(26 * var(--u));
}
.t1-label-row small{
  font-size:calc(36 * var(--u));
  font-weight:900;
  line-height:1.2;
}
.m-live-dot{
  width:calc(16 * var(--u));
  height:calc(16 * var(--u));
  border-radius:50%;
  background:var(--k);
  opacity:.85;
  flex:0 0 auto;
  will-change:transform,opacity;
}
.m-live-dot.is-wait{
  animation:tvWaitBreath 2.6s ease-in-out infinite;
}
.m-live-dot.is-off{
  background:var(--danger);
  animation:tvReconnectPulse 1.8s ease-in-out infinite;
}
.m-num{
  display:flex;
  align-items:baseline;
  justify-content:flex-start;
  margin-top:calc(10 * var(--u));
  margin-inline-start:calc(-6 * var(--u));
  font-variant-numeric:tabular-nums;
  white-space:nowrap;
  max-width:100%;
  transform-origin:0% 50%;
  will-change:transform,opacity;
}
[dir="rtl"] .m-num{
  transform-origin:100% 50%;
}
.m-num.settle{
  animation:tvHeroSettle 560ms cubic-bezier(.2,.9,.25,1) both;
}
.m-num.is-idle{
  display:none;
}
.m-hash{
  font-size:calc(96 * var(--u));
  font-weight:900;
  line-height:1;
  margin-inline-end:calc(8 * var(--u));
  opacity:.72;
}
.m-digits{
  font-size:calc(340 * var(--u));
  font-weight:900;
  line-height:.88;
  letter-spacing:calc(-12 * var(--u));
  font-variant-numeric:tabular-nums;
}
.m-digits.is-mid{
  font-size:calc(250 * var(--u));
  letter-spacing:calc(-8 * var(--u));
}
.m-digits.is-long{
  font-size:calc(176 * var(--u));
  letter-spacing:calc(-4 * var(--u));
}
.t1 h2{
  margin-top:auto;
  font-size:calc(40 * var(--u));
  font-weight:900;
  line-height:1.25;
  white-space:nowrap;
  overflow:hidden;
  text-overflow:ellipsis;
}

/* ---- Up Next Dark Rail (.t2) ---- */
.t2{
  background:var(--rail);
  color:var(--cream);
  padding:calc(26 * var(--u)) 0 0;
  display:flex;
  flex-direction:column;
  min-width:0;
  min-height:0;
  overflow:hidden;
}
.t2-hd{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:calc(12 * var(--u));
  padding:0 calc(26 * var(--u)) calc(12 * var(--u));
}
.t2-title{
  display:block;
  font-size:calc(30 * var(--u));
  font-weight:900;
  line-height:1.25;
  min-width:0;
  overflow:hidden;
  text-overflow:ellipsis;
  white-space:nowrap;
}
.m-rows{
  list-style:none;
  display:flex;
  flex-direction:column;
  flex:1 1 auto;
  min-height:0;
  overflow:hidden;
}
.m-row{
  position:relative;
  flex:1 1 0;
  max-height:calc(94 * var(--u));
  background:var(--b);
  color:var(--k);
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:calc(14 * var(--u));
  padding:0 calc(26 * var(--u));
  min-width:0;
  will-change:transform,opacity;
}
.m-row.is-enter{
  animation:tvRowArrive 420ms cubic-bezier(.2,.9,.25,1) both;
}
.m-row-main{
  display:flex;
  align-items:baseline;
  gap:calc(14 * var(--u));
  min-width:0;
}
.m-row-num{
  font-size:calc(74 * var(--u));
  font-weight:900;
  line-height:.95;
  font-variant-numeric:tabular-nums;
  letter-spacing:calc(-2 * var(--u));
  white-space:nowrap;
}
.m-row-num.is-long{
  font-size:calc(48 * var(--u));
  letter-spacing:0;
}
.m-row-meta{
  font-size:calc(22 * var(--u));
  font-weight:800;
  white-space:nowrap;
  overflow:hidden;
  text-overflow:ellipsis;
  opacity:.9;
}
.m-tag{
  flex:0 0 auto;
  font-size:calc(16 * var(--u));
  font-weight:900;
  padding:calc(4 * var(--u)) calc(12 * var(--u));
  border-radius:999px;
  background:var(--k);
  color:var(--b);
  white-space:nowrap;
}
.m-empty{
  padding:calc(30 * var(--u));
  font-size:calc(24 * var(--u));
  font-weight:700;
  opacity:.72;
}

/* ---- QR Footer (.tqr) ---- */
.tqr{
  margin-top:auto;
  display:flex;
  align-items:center;
  gap:calc(16 * var(--u));
  padding:calc(18 * var(--u)) calc(26 * var(--u));
}
.m-qr-wrap{
  display:flex;
  align-items:center;
  gap:calc(18 * var(--u));
  width:100%;
  min-width:0;
}
.qrs{
  width:calc(112 * var(--u));
  height:calc(112 * var(--u));
  background:#FFFFFF;
  border-radius:calc(14 * var(--u));
  padding:calc(9 * var(--u));
  flex:0 0 auto;
}
.m-qr-img{
  display:block;
  width:100%;
  height:100%;
}
.tqr-meta{
  display:flex;
  flex-direction:column;
  flex:1 1 auto;
  min-width:0;
  overflow:hidden;
}
.tqr-meta small{
  font-size:calc(20 * var(--u));
  font-weight:700;
  opacity:.85;
  white-space:nowrap;
  overflow:hidden;
  text-overflow:ellipsis;
}
.tqr-meta b{
  display:block;
  align-self:flex-start;
  font-size:calc(42 * var(--u));
  font-weight:900;
  line-height:1.1;
  letter-spacing:calc(1.5 * var(--u));
  font-variant-numeric:tabular-nums;
  white-space:nowrap;
  overflow:hidden;
  text-overflow:ellipsis;
}
.m-controls{
  display:flex;
  align-items:center;
  flex:0 0 auto;
}
.m-ctrl{
  border:calc(2 * var(--u)) solid rgba(255,249,239,.35);
  background:rgba(255,249,239,.1);
  color:var(--cream);
  padding:calc(6 * var(--u)) calc(12 * var(--u));
  border-radius:999px;
  font:700 calc(13 * var(--u))/1.2 "Cairo",sans-serif;
  cursor:pointer;
  white-space:nowrap;
}
:fullscreen .m-controls,:-webkit-full-screen .m-controls{display:none !important}

/* ---- Call Overlay: ONLY transform and opacity ---- */
.m-callout{
  position:fixed;
  inset:0;
  z-index:60;
  background:rgba(12,8,5,.58);
  display:flex;
  align-items:center;
  justify-content:center;
  opacity:0;
  transform:translate3d(0,0,0);
  transition:opacity 280ms ease;
  will-change:opacity;
}
.m-callout.is-in{
  opacity:1;
}
.m-callout.is-settle{
  opacity:0;
  transition:opacity 420ms ease;
}
.m-callout-panel{
  width:100%;
  min-height:calc(220 * var(--u));
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:calc(36 * var(--u));
  padding:calc(32 * var(--u)) calc(64 * var(--u));
  background:linear-gradient(90deg,var(--rail) 0 58%,var(--honey) 58% 100%);
  transform:translate3d(0,calc(32 * var(--u)),0) scale(.96);
  opacity:0;
  transition:transform 460ms cubic-bezier(.2,.9,.25,1),opacity 320ms ease;
  will-change:transform,opacity;
}
[dir="rtl"] .m-callout-panel{
  background:linear-gradient(270deg,var(--rail) 0 58%,var(--honey) 58% 100%);
}
.m-callout.is-in .m-callout-panel{
  transform:translate3d(0,0,0) scale(1);
  opacity:1;
}
.m-callout.is-settle .m-callout-panel{
  transform:translate3d(calc(-40 * var(--u)),calc(26 * var(--u)),0) scale(.9);
  opacity:0;
  transition:transform 420ms cubic-bezier(.6,0,.9,.4),opacity 360ms ease;
}
[dir="rtl"] .m-callout.is-settle .m-callout-panel{
  transform:translate3d(calc(40 * var(--u)),calc(26 * var(--u)),0) scale(.9);
}
.m-callout-a{
  display:flex;
  align-items:center;
  gap:calc(28 * var(--u));
  min-width:0;
}
.m-callout-kicker{
  max-width:calc(180 * var(--u));
  font-size:calc(28 * var(--u));
  font-weight:900;
  line-height:1.25;
  color:var(--honey);
}
.m-callout-num{
  font-size:calc(146 * var(--u));
  font-weight:900;
  line-height:.9;
  letter-spacing:calc(-4 * var(--u));
  color:var(--cream);
  font-variant-numeric:tabular-nums;
  white-space:nowrap;
}
.m-callout-msg{
  max-width:38%;
  text-align:end;
  font-size:calc(32 * var(--u));
  font-weight:900;
  line-height:1.25;
  color:var(--rail);
}

/* ---- Quiet GPU-only keyframes (transform & opacity ONLY) ---- */
@keyframes tvHeroSettle{
  0%{transform:scale(1.06);opacity:.72}
  100%{transform:scale(1);opacity:1}
}
@keyframes tvRowArrive{
  from{transform:translate3d(calc(28 * var(--u)),0,0);opacity:0}
  to{transform:translate3d(0,0,0);opacity:1}
}
@keyframes tvWaitBreath{
  0%,100%{opacity:.55;transform:scale(.96)}
  50%{opacity:.95;transform:scale(1.04)}
}
@keyframes tvReconnectPulse{
  0%,100%{opacity:.78}
  50%{opacity:1}
}

/* ---- Portrait / Kiosk Fallback ---- */
@media (orientation: portrait), (max-width: 719px){
  :root{--u:min(calc(100vw / 720), calc(100vh / 1080))}
  .TV{
    grid-template-columns:1fr;
    grid-template-rows:44% 56%;
  }
  .t1{padding:calc(28 * var(--u)) calc(32 * var(--u))}
  .m-digits{font-size:calc(260 * var(--u))}
  .m-callout-panel{
    flex-direction:column;
    text-align:center;
    background:linear-gradient(180deg,var(--rail) 0 58%,var(--honey) 58% 100%);
  }
  [dir="rtl"] .m-callout-panel{
    background:linear-gradient(180deg,var(--rail) 0 58%,var(--honey) 58% 100%);
  }
  .m-callout-msg{max-width:100%;text-align:center}
}

@media (prefers-reduced-motion: reduce){
  .m-live-dot,.m-num,.m-row,.tvo,.m-callout,.m-callout-panel{
    animation:none !important;
    transition-duration:120ms !important;
  }
}
""".trimIndent()

    val BOARD_JS: String = """
(function () {
  'use strict';
  var COLORS = ['k-a', 'k-b', 'k-c', 'k-d', 'k-e', 'k-f', 'k-g'];
  var voiceEnabled = true;
  var audioCtx = null;
  var chimeBuffer = null;
  var chimeRawArrayBuf = null;
  var chimeAudioEl = null;
  var activeVoiceSource = null;
  var activeVoiceAudioEl = null;
  var availableVoices = [];
  var pollTimer = null;
  var bannerTimer = null;
  var settleTimer = null;
  var speechTimer = null;
  var lastAnnouncementKey = '';
  var lastQrJoinUrl = '';
  var lastServingKey = null;
  var lastWaitingSig = null;

  function byId(id) {
    return document.getElementById(id);
  }

  function colorForCode(code, fallbackIdx) {
    var s = String(code || '');
    var digits = s.replace(/\D+/g, '');
    if (digits) {
      var n = parseInt(digits, 10);
      if (!isNaN(n)) return COLORS[n % COLORS.length];
    }
    var h = fallbackIdx || 0;
    for (var i = 0; i < s.length; i++) {
      h = (h * 31 + s.charCodeAt(i)) % COLORS.length;
    }
    return COLORS[Math.abs(h) % COLORS.length];
  }

  function labelsFor(locale) {
    var code = String(locale || 'en').slice(0, 2).toLowerCase();
    if (code === 'ar') {
      return {
        pageTitle: 'شاشة عرض Qalart',
        offline: 'غير متصل — عرض آخر حالة محفوظة',
        paused: 'متوقف مؤقتاً',
        nowServing: 'قيد الخدمة الآن',
        nowCalling: 'النداء الحالي',
        waitingNext: 'بانتظار الضيف التالي',
        upNext: 'التالي في الدور',
        next: 'التالي',
        called: 'تم النداء',
        enRoute: 'في الطريق',
        empty: 'لا توجد تذاكر بالانتظار',
        scan: 'امسح للانضمام',
        fullscreen: 'ملء الشاشة',
        proceed: 'يرجى التوجه إلى الشباك',
        speechLang: 'ar-SA',
        speakCounter: function (num) { return 'التَّذْكِرَةُ رَقْمُ ' + num + '، تَفَضَّلْ إِلَى الشُّبَّاكِ.'; },
        speakNamed: function (num, dest) {
          var d = String(dest || '').replace(/الشباك/g, 'الشُّبَّاكِ').replace(/شباك/g, 'شُبَّاكِ').replace(/الطاولة/g, 'الطَّاوِلَةِ').replace(/طاولة/g, 'طَاوِلَةِ');
          return 'التَّذْكِرَةُ رَقْمُ ' + num + '، تَفَضَّلْ إِلَى ' + d + '.';
        }
      };
    }
    if (code === 'fr') {
      return {
        pageTitle: 'Écran TV Qalart',
        offline: 'Hors ligne — dernier état affiché',
        paused: 'EN PAUSE',
        nowServing: 'En cours',
        nowCalling: 'Appel',
        waitingNext: 'En attente du prochain client',
        upNext: 'Suivants',
        next: 'Suivant',
        called: 'Appelé',
        enRoute: 'En route',
        empty: 'Aucun ticket en attente',
        scan: 'Scanner pour rejoindre',
        fullscreen: 'Plein écran',
        proceed: 'Présentez-vous au comptoir',
        speechLang: 'fr-FR',
        speakCounter: function (num) { return 'Ticket numéro ' + num + ', veuillez vous présenter au comptoir.'; },
        speakNamed: function (num, dest) { return 'Ticket numéro ' + num + ', veuillez vous présenter : ' + dest + '.'; }
      };
    }
    if (code === 'es') {
      return {
        pageTitle: 'Pantalla TV Qalart',
        offline: 'Sin conexión — último estado guardado',
        paused: 'EN PAUSA',
        nowServing: 'Atendiendo',
        nowCalling: 'Llamando',
        waitingNext: 'Esperando al próximo turno',
        upNext: 'Siguientes',
        next: 'Siguiente',
        called: 'Llamado',
        enRoute: 'En camino',
        empty: 'No hay turnos en espera',
        scan: 'Escanea para unirte',
        fullscreen: 'Pantalla completa',
        proceed: 'Pase al mostrador',
        speechLang: 'es-ES',
        speakCounter: function (num) { return 'Turno número ' + num + ', por favor pase al mostrador.'; },
        speakNamed: function (num, dest) { return 'Turno número ' + num + ', por favor acuda a ' + dest + '.'; }
      };
    }
    if (code === 'de') {
      return {
        pageTitle: 'Qalart TV-Anzeige',
        offline: 'Offline — letzter bekannter Stand',
        paused: 'PAUSIERT',
        nowServing: 'Jetzt dran',
        nowCalling: 'Aufruf',
        waitingNext: 'Warten auf nächsten Gast',
        upNext: 'Als Nächstes',
        next: 'Als Nächstes',
        called: 'Aufgerufen',
        enRoute: 'Unterwegs',
        empty: 'Keine wartenden Tickets',
        scan: 'Scannen zum Beitreten',
        fullscreen: 'Vollbild',
        proceed: 'Bitte zum Schalter',
        speechLang: 'de-DE',
        speakCounter: function (num) { return 'Ticket Nummer ' + num + ', bitte kommen Sie zum Schalter.'; },
        speakNamed: function (num, dest) { return 'Ticket Nummer ' + num + ', bitte kommen Sie zu ' + dest + '.'; }
      };
    }
    if (code === 'tr') {
      return {
        pageTitle: 'Qalart TV Ekranı',
        offline: 'Çevrimdışı — son bilinen durum',
        paused: 'DURAKLATILDI',
        nowServing: 'Şimdi',
        nowCalling: 'Çağrı',
        waitingNext: 'Sonraki misafir bekleniyor',
        upNext: 'Sıradakiler',
        next: 'Sıradaki',
        called: 'Çağrıldı',
        enRoute: 'Yolda',
        empty: 'Bekleyen bilet yok',
        scan: 'Katılmak için okutun',
        fullscreen: 'Tam ekran',
        proceed: 'Lütfen bankoya gelin',
        speechLang: 'tr-TR',
        speakCounter: function (num) { return 'Bilet numarası ' + num + ', lütfen bankoya geliniz.'; },
        speakNamed: function (num, dest) { return 'Bilet numarası ' + num + ', lütfen ' + dest + ' noktasına geliniz.'; }
      };
    }
    return {
      pageTitle: 'Qalart TV Display',
      offline: 'Offline — showing last known queue state',
      paused: 'PAUSED',
      nowServing: 'Now serving',
      nowCalling: 'Now calling',
      waitingNext: 'Waiting for the next guest',
      upNext: 'Up next',
      next: 'Next',
      called: 'Called',
      enRoute: 'En route',
      empty: 'No tickets waiting',
      scan: 'Scan to join',
      fullscreen: 'Fullscreen',
      proceed: 'Please proceed to the counter',
      speechLang: 'en-US',
      speakCounter: function (num) { return 'Ticket number ' + num + ', please proceed to the counter.'; },
      speakNamed: function (num, dest) { return 'Ticket number ' + num + ', please proceed to ' + dest + '.'; }
    };
  }

  function preloadChime() {
    try {
      if (typeof window.Audio === 'function' && !chimeAudioEl) {
        chimeAudioEl = new window.Audio('./chime.mp3');
        chimeAudioEl.preload = 'auto';
      }
    } catch (_e) {}
    try {
      if (typeof window.fetch === 'function') {
        window.fetch('./chime.mp3').then(function (r) {
          if (!r.ok) return null;
          return r.arrayBuffer();
        }).then(function (buf) {
          if (!buf) return;
          chimeRawArrayBuf = buf;
          decodeChimeIfReady();
        }).catch(function () {});
      }
    } catch (_e) {}
  }

  function decodeChimeIfReady() {
    if (!audioCtx || !chimeRawArrayBuf || chimeBuffer) return;
    try {
      var copy = chimeRawArrayBuf.slice(0);
      var maybePromise = audioCtx.decodeAudioData(copy, function (decoded) {
        chimeBuffer = decoded;
      }, function () {});
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(function (decoded) {
          chimeBuffer = decoded;
        }).catch(function () {});
      }
    } catch (_e) {}
  }

  function unlockAudio() {
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) {
        if (!audioCtx) audioCtx = new Ctx();
        if (audioCtx.state === 'suspended') audioCtx.resume().catch(function () {});
        decodeChimeIfReady();
      }
    } catch (_e) {}
  }

  function playSynthFallback() {
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(function () {});
      var now = audioCtx.currentTime;
      function note(freq, offset, dur, peak) {
        var osc = audioCtx.createOscillator();
        var gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + offset);
        gain.gain.setValueAtTime(0.0008, now + offset);
        gain.gain.exponentialRampToValueAtTime(peak, now + offset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + offset + dur);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + dur + 0.04);
      }
      note(523.25, 0.00, 0.75, 0.22);
      note(659.25, 0.34, 0.80, 0.22);
      note(783.99, 0.70, 1.10, 0.24);
    } catch (_e) {}
  }

  function playChime() {
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) {
        if (!audioCtx) audioCtx = new Ctx();
        if (audioCtx.state === 'suspended') audioCtx.resume().catch(function () {});
        if (chimeBuffer) {
          var src = audioCtx.createBufferSource();
          src.buffer = chimeBuffer;
          src.connect(audioCtx.destination);
          src.start(0);
          return;
        }
        decodeChimeIfReady();
      }
    } catch (_e) {}
    if (chimeAudioEl) {
      try {
        chimeAudioEl.currentTime = 0;
        var p = chimeAudioEl.play();
        if (p && typeof p.catch === 'function') {
          p.catch(function () { playSynthFallback(); });
        }
        return;
      } catch (_e) {}
    }
    playSynthFallback();
  }

  function arabicUnder100(n) {
    var ones = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة', 'عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
    var tens = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
    if (n <= 0) return '';
    if (n < 20) return ones[n];
    var o = n % 10;
    var t = Math.floor(n / 10);
    return o === 0 ? tens[t] : ones[o] + ' و' + tens[t];
  }

  function arabicUnder1000(n) {
    var hundreds = ['', 'مئة', 'مئتان', 'ثلاثمئة', 'أربعمئة', 'خمسمئة', 'ستمئة', 'سبعمئة', 'ثمانمئة', 'تسعمئة'];
    if (n <= 0) return '';
    if (n < 100) return arabicUnder100(n);
    var h = Math.floor(n / 100);
    var r = n % 100;
    return r === 0 ? hundreds[h] : hundreds[h] + ' و' + arabicUnder100(r);
  }

  function arabicNumberToWords(n) {
    var num = parseInt(n, 10);
    if (isNaN(num) || num < 0 || num > 9999) return String(n);
    if (num === 0) return 'صفر';
    if (num < 1000) return arabicUnder1000(num);
    var ones = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة'];
    var th = Math.floor(num / 1000);
    var r = num % 1000;
    var thWord = th === 1 ? 'ألف' : (th === 2 ? 'ألفان' : ones[th] + ' آلاف');
    return r === 0 ? thWord : thWord + ' و' + arabicUnder1000(r);
  }

  function formatSpokenCode(rawCode, locale) {
    var clean = String(rawCode || '').replace(/^#/, '').trim();
    if (!clean) return '';
    var lang = String(locale || 'en').slice(0, 2).toLowerCase();
    var spaced = clean
      .replace(/[-_]+/g, ' ')
      .replace(/([A-Za-z])(\d+)/g, '$1 $2')
      .replace(/(\d+)([A-Za-z])/g, '$1 $2')
      .replace(/\s+/g, ' ')
      .trim();
    if (lang === 'ar') {
      return spaced.replace(/\d+/g, function (match) {
        var parsed = parseInt(match, 10);
        if (!isNaN(parsed) && parsed >= 0 && parsed <= 9999) return arabicNumberToWords(parsed);
        return match;
      }).replace(/\s+/g, ' ').trim();
    }
    return spaced.replace(/\b0+(\d+)\b/g, '$1').replace(/([A-Za-z])0+(\d+)/g, '$1 $2').replace(/\s+/g, ' ').trim();
  }

  function refreshVoices() {
    try {
      if (typeof window.speechSynthesis !== 'undefined' && typeof window.speechSynthesis.getVoices === 'function') {
        var list = window.speechSynthesis.getVoices();
        if (Array.isArray(list) && list.length > 0) availableVoices = list.slice();
      }
    } catch (_e) {}
    return availableVoices;
  }

  function scoreBrowserVoice(voice, targetLang, fullLocale) {
    if (!voice) return -1;
    var vLocale = String(voice.lang || '').toLowerCase().replace(/_/g, '-');
    var vLang = vLocale.split('-')[0];
    if (vLang !== targetLang) return -1;
    var name = String(voice.name || '').toLowerCase();
    var score = 100;
    if (vLocale === String(fullLocale || '').toLowerCase()) score += 25;
    if (name.indexOf('natural') >= 0 || name.indexOf('neural') >= 0) score += 90;
    if (name.indexOf('wavenet') >= 0) score += 85;
    if (name.indexOf('online') >= 0 || name.indexOf('siri') >= 0) score += 50;
    if (name.indexOf('google') >= 0) score += 45;
    if (name.indexOf('enhanced') >= 0) score += 60;
    if (name.indexOf('premium') >= 0) score += 55;
    if (name.indexOf('espeak') >= 0) score -= 220;
    if (name.indexOf('compact') >= 0) score -= 110;
    if (name.indexOf('pico') >= 0) score -= 80;
    if (targetLang === 'ar' && (vLocale.indexOf('ar-sa') === 0 || vLocale.indexOf('ar-ae') === 0 || vLocale.indexOf('ar-eg') === 0)) score += 15;
    return score < 1 ? 1 : score;
  }

  function stopVoicePlayback() {
    if (activeVoiceSource) { try { activeVoiceSource.stop(); } catch (_e) {} activeVoiceSource = null; }
    if (activeVoiceAudioEl) { try { activeVoiceAudioEl.pause(); } catch (_e) {} activeVoiceAudioEl = null; }
    try { if (typeof window.speechSynthesis !== 'undefined') window.speechSynthesis.cancel(); } catch (_e) {}
  }

  function playVoiceWav(url, onFail) {
    var failed = false;
    function failOnce() { if (!failed) { failed = true; if (typeof onFail === 'function') onFail(); } }
    function playViaElement() {
      try {
        if (typeof window.Audio !== 'function') { failOnce(); return; }
        var el = new window.Audio(url);
        activeVoiceAudioEl = el;
        el.onended = function () { if (activeVoiceAudioEl === el) activeVoiceAudioEl = null; };
        el.onerror = function () { if (activeVoiceAudioEl === el) activeVoiceAudioEl = null; failOnce(); };
        var p = el.play();
        if (p && typeof p.catch === 'function') p.catch(function () { if (activeVoiceAudioEl === el) activeVoiceAudioEl = null; failOnce(); });
      } catch (_e) { failOnce(); }
    }
    if (typeof window.fetch !== 'function') { playViaElement(); return; }
    try {
      window.fetch(url, { cache: 'no-store' }).then(function (r) {
        if (!r || !r.ok) throw new Error('unavailable');
        return r.arrayBuffer();
      }).then(function (buf) {
        if (!voiceEnabled || !buf || buf.byteLength === 0) return;
        var Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) { playViaElement(); return; }
        if (!audioCtx) audioCtx = new Ctx();
        if (audioCtx.state === 'suspended') audioCtx.resume().catch(function () {});
        var played = false, fellBack = false;
        var fallbackOnce = function () { if (!played && !fellBack) { fellBack = true; playViaElement(); } };
        var playDecoded = function (decoded) {
          if (played || !voiceEnabled || !decoded) return;
          played = true;
          try {
            var src = audioCtx.createBufferSource();
            src.buffer = decoded;
            src.connect(audioCtx.destination);
            src.onended = function () { if (activeVoiceSource === src) activeVoiceSource = null; };
            activeVoiceSource = src;
            src.start(0);
          } catch (_e) { played = false; fallbackOnce(); }
        };
        var mp = audioCtx.decodeAudioData(buf.slice(0), playDecoded, fallbackOnce);
        if (mp && typeof mp.then === 'function') mp.then(playDecoded).catch(fallbackOnce);
      }).catch(function () { playViaElement(); });
    } catch (_e) { playViaElement(); }
  }

  function speakBrowserFallback(ann, locale) {
    if (!voiceEnabled || typeof window.speechSynthesis === 'undefined' || typeof window.SpeechSynthesisUtterance === 'undefined') return;
    try {
      var lbl = labelsFor(locale);
      var langPrefix = lbl.speechLang.slice(0, 2).toLowerCase();
      var voices = refreshVoices();
      var bestVoice = null, bestScore = -1;
      for (var i = 0; i < voices.length; i++) {
        var s = scoreBrowserVoice(voices[i], langPrefix, lbl.speechLang);
        if (s > bestScore) { bestScore = s; bestVoice = voices[i]; }
      }
      if (langPrefix === 'ar' && !bestVoice) return;
      var spokenNum = formatSpokenCode(ann.ticketCode, locale);
      if (!spokenNum) return;
      var dest = '';
      if (ann.calledByIdentity && String(ann.calledByIdentity).trim()) dest = String(ann.calledByIdentity).trim();
      else if (ann.subQueueName && String(ann.subQueueName).trim()) dest = String(ann.subQueueName).trim();
      var text = dest ? lbl.speakNamed(spokenNum, dest) : lbl.speakCounter(spokenNum);
      var synth = window.speechSynthesis;
      synth.cancel();
      var utter = new window.SpeechSynthesisUtterance(text);
      utter.lang = lbl.speechLang;
      utter.rate = 0.95;
      if (bestVoice) utter.voice = bestVoice;
      synth.speak(utter);
    } catch (_e) {}
  }

  function speakCall(ann, locale) {
    if (!voiceEnabled || !ann || !ann.ticketCode) return;
    stopVoicePlayback();
    if (ann.hasVoiceAudio) {
      playVoiceWav('./voice.wav?k=' + encodeURIComponent(String(ann.announcedAtMs || 0)), function () {
        speakBrowserFallback(ann, locale);
      });
      return;
    }
    speakBrowserFallback(ann, locale);
  }

  function clearChildren(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  function showAnnouncement(ann, locale) {
    if (!ann || !ann.ticketCode) return;
    var key = String(ann.ticketCode) + '@' + String(ann.announcedAtMs || 0);
    var lbl = labelsFor(locale);
    var banner = byId('callBanner');
    byId('callBannerLabel').textContent = lbl.nowCalling;
    byId('callBannerCode').textContent = String(ann.ticketCode);
    var parts = [];
    if (ann.calledByIdentity) parts.push(String(ann.calledByIdentity));
    if (ann.subQueueName) parts.push(String(ann.subQueueName));
    byId('callBannerMeta').textContent = parts.length > 0 ? parts.join(' · ') : lbl.proceed;

    if (key !== lastAnnouncementKey) {
      lastAnnouncementKey = key;
      if (bannerTimer) clearTimeout(bannerTimer);
      if (settleTimer) clearTimeout(settleTimer);
      banner.hidden = false;
      banner.className = 'm-callout';
      void banner.offsetWidth;
      banner.className = 'm-callout is-in';

      playChime();
      if (speechTimer) clearTimeout(speechTimer);
      if (voiceEnabled) {
        speechTimer = setTimeout(function () { speakCall(ann, locale); }, 1650);
      }

      var remaining = Number(ann.durationMs) || 8000;
      if (ann.expiresAtMs && typeof Date.now === 'function') {
        var delta = Number(ann.expiresAtMs) - Date.now();
        if (delta > 0 && delta < remaining) remaining = delta;
      }
      var holdMs = Math.max(1000, Math.min(remaining, 15000));
      bannerTimer = setTimeout(function () {
        banner.className = 'm-callout is-settle';
        var wrap = byId('servingCodeWrap');
        wrap.className = 'm-num';
        void wrap.offsetWidth;
        wrap.className = 'm-num settle';
        settleTimer = setTimeout(function () {
          banner.hidden = true;
          banner.className = 'm-callout';
        }, 440);
      }, holdMs);
    }
  }

  function updateFullscreenLabel() {
    var wrap = byId('fsControls');
    var btn = byId('fullscreenBtn');
    if (!btn) return;
    var lbl = labelsFor(document.documentElement.lang);
    var isFs = !!(document.fullscreenElement || document.webkitFullscreenElement);
    if (wrap) wrap.hidden = isFs;
    btn.textContent = lbl.fullscreen;
  }

  function renderState(state) {
    if (!state || typeof state !== 'object') return;
    if (typeof state.voiceEnabled === 'boolean') {
      voiceEnabled = state.voiceEnabled;
      if (!voiceEnabled) {
        if (speechTimer) { clearTimeout(speechTimer); speechTimer = null; }
        stopVoicePlayback();
      }
    }
    var locale = state.locale || 'en';
    var lang = String(locale).slice(0, 2).toLowerCase() || 'en';
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';

    var lbl = labelsFor(locale);
    document.title = lbl.pageTitle;

    var rawServing = state.nowServingCode ? String(state.nowServingCode) : '';
    var hasHash = rawServing.charAt(0) === '#';
    var digits = hasHash ? rawServing.slice(1) : (rawServing || '—');
    var isWaitingOnly = !rawServing;

    var app = byId('app');
    var bgClass = colorForCode(rawServing || (state.waitingList && state.waitingList[0] && state.waitingList[0].ticketCode) || state.queueCode || '0', 0);
    app.className = 'TV ' + bgClass + (state.isOffline ? ' has-offline' : '');

    byId('storeName').textContent = state.storeName || 'Qalart';
    byId('queueName').textContent = state.queueName || '';
    byId('nowServingLabel').textContent = isWaitingOnly ? lbl.waitingNext : lbl.nowServing;
    byId('waitingLabel').textContent = lbl.upNext;
    byId('scanLabel').textContent = lbl.scan;
    byId('qrImg').setAttribute('alt', lbl.scan);
    byId('emptyWaitingTitle').textContent = lbl.empty;
    byId('offlineBanner').textContent = lbl.offline;
    byId('offlineBanner').hidden = !state.isOffline;

    var dot = byId('liveDot');
    dot.className = state.isOffline
      ? 'm-live-dot is-off'
      : (isWaitingOnly ? 'm-live-dot is-wait' : 'm-live-dot');

    var pausedBadge = byId('pausedBadge');
    pausedBadge.textContent = lbl.paused;
    pausedBadge.hidden = !state.isPaused;

    var metaParts = [];
    if (state.nowServingGuest) metaParts.push(String(state.nowServingGuest));
    if (state.calledByIdentity) metaParts.push(String(state.calledByIdentity));
    else if (state.nowServingSubQueue) metaParts.push(String(state.nowServingSubQueue));
    byId('servingMeta').textContent = rawServing ? metaParts.join(' · ') : '';

    updateFullscreenLabel();

    byId('servingHash').hidden = !hasHash;
    var codeEl = byId('servingCode');
    codeEl.textContent = digits;
    codeEl.className = digits.length >= 6
      ? 'm-digits dg is-long'
      : (digits.length >= 4 ? 'm-digits dg is-mid' : 'm-digits dg');

    var wrap = byId('servingCodeWrap');
    if (rawServing !== lastServingKey) {
      var isInitial = lastServingKey === null;
      lastServingKey = rawServing;
      if (isWaitingOnly) {
        wrap.className = 'm-num is-idle';
      } else if (!isInitial) {
        wrap.className = 'm-num';
        void wrap.offsetWidth;
        wrap.className = 'm-num settle';
      } else {
        wrap.className = 'm-num';
      }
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
    var maxRows = Math.min(list.length, 5);
    var sigParts = [];
    for (var k = 0; k < maxRows; k++) {
      var e = list[k] || {};
      sigParts.push([e.ticketCode || '', e.guestName || '', e.subQueueName || '', e.status || ''].join('|'));
    }
    var nextWaitingSig = sigParts.join('||');
    if (nextWaitingSig !== lastWaitingSig) {
      var animateRows = lastWaitingSig !== null;
      lastWaitingSig = nextWaitingSig;
      var ul = byId('waitingList');
      clearChildren(ul);
      byId('emptyWaiting').hidden = list.length > 0;
      for (var i = 0; i < maxRows; i++) {
        var entry = list[i];
        if (!entry) continue;
        var li = document.createElement('li');
        var rowColor = colorForCode(entry.ticketCode, i + 1);
        li.className = 'm-row ' + rowColor + (animateRows ? ' is-enter' : '');

        var main = document.createElement('div');
        main.className = 'm-row-main';
        var numEl = document.createElement('span');
        var tCode = String(entry.ticketCode || '');
        numEl.className = tCode.length >= 5 ? 'm-row-num is-long' : 'm-row-num';
        numEl.setAttribute('dir', 'ltr');
        numEl.textContent = tCode;
        main.appendChild(numEl);

        var rowSub = entry.guestName || entry.subQueueName || '';
        if (rowSub) {
          var metaEl = document.createElement('span');
          metaEl.className = 'm-row-meta';
          metaEl.textContent = String(rowSub);
          main.appendChild(metaEl);
        }
        li.appendChild(main);

        if (entry.status === 'called' || entry.status === 'en_route') {
          var tag = document.createElement('span');
          tag.className = 'm-tag';
          tag.textContent = entry.status === 'called' ? lbl.called : lbl.enRoute;
          li.appendChild(tag);
        }
        ul.appendChild(li);
      }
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
        try { renderState(JSON.parse(xhr.responseText)); } catch (_e) {}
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

  document.addEventListener('pointerdown', unlockAudio, { passive: true });
  document.addEventListener('keydown', unlockAudio, { passive: true });

  var fsBtn = byId('fullscreenBtn');
  if (fsBtn) {
    fsBtn.addEventListener('click', function () {
      unlockAudio();
      var root = document.documentElement;
      if (root.requestFullscreen) root.requestFullscreen();
      else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen();
    });
    document.addEventListener('fullscreenchange', updateFullscreenLabel);
    document.addEventListener('webkitfullscreenchange', updateFullscreenLabel);
  }

  preloadChime();
  if (typeof window.speechSynthesis !== 'undefined') {
    refreshVoices();
    try {
      if (typeof window.speechSynthesis.addEventListener === 'function') {
        window.speechSynthesis.addEventListener('voiceschanged', refreshVoices);
      } else {
        window.speechSynthesis.onvoiceschanged = refreshVoices;
      }
    } catch (_e) {}
  }
  updateFullscreenLabel();
  fetchState();

  if (typeof window.EventSource === 'function') {
    var es = new window.EventSource('./events');
    es.onopen = function () { stopPollingFallback(); };
    es.addEventListener('state', function (ev) {
      try { renderState(JSON.parse(ev.data)); } catch (_e) {}
    });
    es.addEventListener('call_announcement', function (ev) {
      try { showAnnouncement(JSON.parse(ev.data), document.documentElement.lang); } catch (_e) {}
    });
    es.onerror = function () { startPollingFallback(); };
  } else {
    startPollingFallback();
  }
})();
""".trimIndent()
}
