package com.qalart.plugins.tvboard

/**
 * Static, CSP-safe HTML/CSS/JS assets served exclusively under `/board/<token>/`.
 *
 * Design: exact v3 `WD.tv` / `tv-ar.webp` — full-viewport color-band monolith at 1280x720
 * (scaling proportionally to 1920x1080 via `--u`), Barlow Condensed Black photo-textured
 * numerals, large product cutout standing in front of the hero number, `#1C130C` Up-Next rail
 * with photo-textured row numerals and small cutouts, and rounded QR footer.
 *
 * Performance invariant: built for weak television browsers — animates ONLY `transform`
 * and `opacity` (zero `backdrop-filter`, zero `clip-path` animations, zero external libs).
 * Incoming textures and cutouts are decoded via `Image.decode()` before moving. Polling diffs
 * state signatures so identical snapshots never rebuild DOM nodes or re-trigger animations.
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

    <div class="t1" id="heroPane" aria-label="Now Serving">
      <header>
        <b id="storeName">Qalart</b>
        <span id="queueName"></span>
      </header>

      <small id="nowServingLabel">Now serving</small>
      <b class="num dg" id="servingCode" dir="ltr"></b>
      <h2 id="servingMeta"></h2>
      <img class="cut" id="heroCut" alt="" decoding="async" hidden>
    </div>

    <div class="t2" aria-label="Up Next">
      <small id="waitingLabel">Up next</small>
      <div id="waitingList" class="t2-list"></div>
      <p id="emptyWaiting" hidden>No tickets waiting</p>

      <div class="tqr" id="qrCard">
        <div class="qrs">
          <img id="qrImg" src="./qr.svg" alt="Join QR">
        </div>
        <div class="tqr-meta">
          <small id="scanLabel">Join a queue</small>
          <b class="num" id="queueCode" dir="ltr"></b>
        </div>
      </div>
    </div>

    <button type="button" class="tv-fs" id="fullscreenBtn" aria-label="Fullscreen">Fullscreen</button>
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
@font-face{
  font-family:"Barlow Condensed";
  font-style:normal;
  font-weight:900;
  font-display:swap;
  src:url("./fonts/barlow-condensed-900.woff2") format("woff2");
}

:root{
  --u:min(calc(100vw / 1280), calc(100vh / 720));
  --rail:#1C130C;
  --cream:#FFF9EF;
  --danger:#B3261E;
}

*{box-sizing:border-box;margin:0;padding:0}
html,body{
  width:100%;
  height:100%;
  overflow:hidden;
  background:var(--rail);
  font-family:"Cairo",system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;
  line-height:1.6;
  -webkit-font-smoothing:antialiased;
}
[hidden]{display:none!important}

/* Exact v3 library color bands */
.k-a{--b:#F6E4C8;--k:#2A1608}
.k-b{--b:#F9C6D0;--k:#3A0E1B}
.k-c{--b:#45132C;--k:#FFE9CF}
.k-d{--b:#FF6A3A;--k:#2A0C02}
.k-e{--b:#BDE4C6;--k:#0F2E19}
.k-f{--b:#2340E8;--k:#FFFFFF}
.k-g{--b:#FFC73A;--k:#40140A}

/* Photo-filled Barlow Condensed Black numerals (matching full.css .dg) */
.num{font-family:"Barlow Condensed","Cairo",sans-serif;font-variant-numeric:tabular-nums}
.dg{
  font-family:"Barlow Condensed","Cairo",sans-serif;
  background-size:cover;
  background-position:center;
  -webkit-background-clip:text;
  background-clip:text;
  color:transparent;
  direction:ltr;
  font-weight:900;
  letter-spacing:-0.018em;
}
.dg.no-tex{
  background-image:none!important;
  -webkit-background-clip:border-box;
  background-clip:border-box;
  color:var(--k);
}

/* Main 1280x720 scaled canvas (exact WD.tv) */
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

/* Offline banner (exact .TV .tvo) */
.tvo{
  position:absolute;
  z-index:5;
  inset:0 0 auto;
  background:var(--danger);
  color:#FFFFFF;
  font-weight:800;
  font-size:calc(24 * var(--u));
  text-align:center;
  padding:calc(10 * var(--u));
  animation:tvOfflinePulse 2.4s ease-in-out infinite;
  will-change:opacity;
}

/* Hero Pane (.t1) */
.t1{
  position:relative;
  padding:calc(40 * var(--u)) calc(54 * var(--u));
  min-width:0;
  min-height:0;
  overflow:hidden;
}
.TV.has-offline .t1{
  padding-top:calc(86 * var(--u));
}
.TV.has-offline .t2{
  padding-top:calc(72 * var(--u));
}
.t1 header{
  display:flex;
  gap:calc(22 * var(--u));
  align-items:baseline;
  font-size:calc(30 * var(--u));
  font-weight:900;
  position:relative;
  z-index:3;
}
.t1 header span{
  font-weight:700;
  font-size:calc(24 * var(--u));
}
.t1>small{
  display:block;
  font-size:calc(36 * var(--u));
  font-weight:900;
  margin-top:calc(18 * var(--u));
  position:relative;
  z-index:3;
}
.TV.nn .t1>small{
  animation:tvWaitBreath 2.8s ease-in-out infinite;
  will-change:opacity;
}
.t1>.dg{
  font-size:calc(470 * var(--u));
  line-height:calc(400 * var(--u));
  display:block;
  width:max-content;
  margin-inline-start:calc(-10 * var(--u));
  position:relative;
  z-index:1;
  transform-origin:50% 60%;
  will-change:transform,opacity;
}
.t1>.dg.is-mid{
  font-size:calc(320 * var(--u));
  line-height:calc(340 * var(--u));
}
.t1>.dg.is-long{
  font-size:calc(210 * var(--u));
  line-height:calc(300 * var(--u));
}
.t1>.dg.is-takeover{
  animation:tvHeroTakeover 520ms cubic-bezier(.2,.9,.25,1) both;
}
.t1 h2{
  font-size:calc(40 * var(--u));
  font-weight:900;
  position:relative;
  z-index:3;
  white-space:nowrap;
  overflow:hidden;
  text-overflow:ellipsis;
  max-width:calc(520 * var(--u));
  padding-bottom:.08em;
  margin-bottom:-.08em;
}
.t1 .cut{
  position:absolute;
  inset-inline-end:calc(-10 * var(--u));
  bottom:calc(40 * var(--u));
  width:calc(330 * var(--u));
  height:calc(300 * var(--u));
  object-fit:contain;
  object-position:50% 100%;
  z-index:2;
  pointer-events:none;
  will-change:transform,opacity;
}
.t1 .cut.is-takeover{
  animation:tvCutArrive 560ms cubic-bezier(.2,.9,.25,1) both;
}
.TV.nn .t1 .cut{
  width:calc(560 * var(--u));
  height:calc(500 * var(--u));
  inset-inline-end:calc(80 * var(--u));
  bottom:calc(20 * var(--u));
}
.t1 .cut.is-framed{
  width:calc(300 * var(--u));
  height:calc(300 * var(--u));
  object-fit:cover;
  object-position:50% 50%;
  border-radius:calc(34 * var(--u));
  box-shadow:0 calc(16 * var(--u)) calc(32 * var(--u)) calc(-10 * var(--u)) rgba(0,0,0,.4);
}
.TV.nn .t1 .cut.is-framed{
  width:calc(500 * var(--u));
  height:calc(500 * var(--u));
  border-radius:calc(44 * var(--u));
}

/* Right/Left Rail (.t2) */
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
.t2>small{
  display:block;
  font-size:calc(30 * var(--u));
  font-weight:900;
  padding:0 calc(30 * var(--u)) calc(12 * var(--u));
}
.t2-list{
  display:flex;
  flex-direction:column;
  flex:1 1 auto;
  min-height:0;
  overflow:hidden;
}
.t2-list>div{
  position:relative;
  flex:1 1 0;
  max-height:calc(94 * var(--u));
  background:var(--b);
  color:var(--k);
  display:flex;
  align-items:center;
  gap:calc(18 * var(--u));
  padding:0 calc(26 * var(--u));
  font-size:calc(24 * var(--u));
  font-weight:900;
  min-width:0;
  overflow:hidden;
  will-change:transform,opacity;
}
.t2-list>div.is-enter{
  animation:tvRowArrive 420ms cubic-bezier(.2,.9,.25,1) both;
}
.t2 .dg{
  font-size:calc(92 * var(--u));
  line-height:calc(88 * var(--u));
  flex:0 0 auto;
}
.t2 .dg.is-long{
  font-size:calc(58 * var(--u));
  line-height:calc(80 * var(--u));
}
.t2-list>div>span{
  min-width:0;
  overflow:hidden;
  text-overflow:ellipsis;
  line-height:1.5;
  padding-block:.12em;
  display:-webkit-box;
  -webkit-line-clamp:2;
  -webkit-box-orient:vertical;
}
.t2 .cut{
  margin-inline-start:auto;
  width:calc(76 * var(--u));
  height:calc(70 * var(--u));
  object-fit:contain;
  flex:0 0 auto;
}
.t2 .cut.is-framed{
  width:calc(70 * var(--u));
  height:calc(70 * var(--u));
  object-fit:cover;
  border-radius:calc(14 * var(--u));
  box-shadow:0 calc(6 * var(--u)) calc(12 * var(--u)) calc(-4 * var(--u)) rgba(0,0,0,.35);
}
.t2 p{
  padding:calc(30 * var(--u));
  font-size:calc(24 * var(--u));
  font-weight:700;
  opacity:.82;
}

/* QR Footer (.tqr) */
.tqr{
  margin-top:auto;
  display:flex;
  gap:calc(22 * var(--u));
  align-items:center;
  padding:calc(18 * var(--u)) calc(26 * var(--u));
}
.tqr .qrs{
  width:calc(112 * var(--u));
  height:calc(112 * var(--u));
  padding:calc(9 * var(--u));
  border-radius:calc(14 * var(--u));
  background:#FFFFFF;
  flex:0 0 auto;
}
.tqr .qrs img{
  display:block;
  width:100%;
  height:100%;
}
.tqr-meta{
  min-width:0;
  flex:1 1 auto;
}
.tqr small{
  display:block;
  font-size:calc(21 * var(--u));
  font-weight:700;
}
.tqr b{
  display:block;
  font-family:"Barlow Condensed","Cairo",sans-serif;
  font-size:calc(50 * var(--u));
  font-weight:900;
  letter-spacing:calc(3 * var(--u));
  line-height:1.1;
  width:max-content;
  max-width:100%;
}

/* Subtle fullscreen trigger (only shown on hover/focus so layout matches WD.tv cleanly) */
.tv-fs{
  position:absolute;
  top:calc(12 * var(--u));
  inset-inline-end:calc(12 * var(--u));
  z-index:6;
  border:0;
  border-radius:999px;
  background:rgba(28,19,12,.78);
  color:#FFF9EF;
  font-family:inherit;
  font-size:calc(14 * var(--u));
  font-weight:800;
  padding:calc(6 * var(--u)) calc(14 * var(--u));
  cursor:pointer;
  opacity:0;
  transition:opacity 200ms ease;
}
.tv-fs:hover,.tv-fs:focus-visible{opacity:1}

/* GPU-only motion (transform + opacity only, safe for weak TV browsers) */
@keyframes tvHeroTakeover{
  0%{opacity:0;transform:translate3d(0,calc(28 * var(--u)),0) scale(.86)}
  62%{opacity:1;transform:translate3d(0,calc(-6 * var(--u)),0) scale(1.03)}
  100%{opacity:1;transform:translate3d(0,0,0) scale(1)}
}
@keyframes tvCutArrive{
  0%{opacity:0;transform:translate3d(calc(24 * var(--u)),calc(22 * var(--u)),0) scale(.9)}
  100%{opacity:1;transform:translate3d(0,0,0) scale(1)}
}
@keyframes tvRowArrive{
  0%{opacity:0;transform:translate3d(0,calc(18 * var(--u)),0)}
  100%{opacity:1;transform:translate3d(0,0,0)}
}
@keyframes tvWaitBreath{
  0%,100%{opacity:1}
  50%{opacity:.58}
}
@keyframes tvOfflinePulse{
  0%,100%{opacity:1}
  50%{opacity:.82}
}

@media (prefers-reduced-motion:reduce){
  .t1>.dg.is-takeover,
  .t1 .cut.is-takeover,
  .t2-list>div.is-enter,
  .TV.nn .t1>small,
  .tvo{
    animation:none!important;
  }
}
""".trimIndent()

    val BOARD_JS: String = """
(function () {
  'use strict';

  var COLORS = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
  var lastServingKey = null;
  var lastAnnouncementKey = null;
  var lastWaitingSig = null;
  var lastQrJoinUrl = '';
  var lastHeroTex = '';
  var lastHeroCut = '';
  var pollTimer = null;
  var audioCtx = null;
  var chimeBuffer = null;
  var speechTimer = null;
  var activeVoiceSource = null;
  var activeVoiceAudioEl = null;
  var availableVoices = [];
  var voiceEnabled = true;

  var LABELS = {
    en: {
      pageTitle: 'Qalart TV Display',
      nowServing: 'Now serving',
      waitingNext: 'Waiting for the next guest',
      upNext: 'Up next',
      empty: 'No tickets waiting',
      scan: 'Join a queue',
      offline: 'Offline — showing last known queue state',
      paused: 'Paused',
      called: 'Called',
      enRoute: 'En route',
      fullscreen: 'Fullscreen',
      speechLang: 'en-US',
      speakCounter: function (n) { return 'Ticket number ' + n + ', please proceed to the counter.'; },
      speakNamed: function (n, d) { return 'Ticket number ' + n + ', please proceed to ' + d + '.'; }
    },
    ar: {
      pageTitle: 'شاشة عرض Qalart',
      nowServing: 'قيد الخدمة الآن',
      waitingNext: 'بانتظار الضيف التالي',
      upNext: 'التالي في الدور',
      empty: 'لا توجد تذاكر في الانتظار',
      scan: 'الانضمام إلى طابور',
      offline: 'انقطع الاتصال السحابي — الشاشة تعرض تنبيه عدم الاتصال',
      paused: 'موقوف مؤقتاً',
      called: 'تم النداء',
      enRoute: 'في الطريق',
      fullscreen: 'ملء الشاشة',
      speechLang: 'ar-SA',
      speakCounter: function (n) { return 'تذكرة رقم ' + n + '، يرجى التوجه إلى الكاونتر.'; },
      speakNamed: function (n, d) { return 'تذكرة رقم ' + n + '، يرجى التوجه إلى ' + d + '.'; }
    },
    fr: {
      pageTitle: 'Affichage TV Qalart',
      nowServing: 'En cours',
      waitingNext: 'En attente du prochain client',
      upNext: 'À suivre',
      empty: 'Aucun ticket en attente',
      scan: 'Rejoindre une file',
      offline: 'Hors ligne — dernier état connu',
      paused: 'En pause',
      called: 'Appelé',
      enRoute: 'En route',
      fullscreen: 'Plein écran',
      speechLang: 'fr-FR',
      speakCounter: function (n) { return 'Ticket numéro ' + n + ', veuillez vous présenter au comptoir.'; },
      speakNamed: function (n, d) { return 'Ticket numéro ' + n + ', veuillez vous présenter à ' + d + '.'; }
    },
    es: {
      pageTitle: 'Pantalla TV Qalart',
      nowServing: 'Atendiendo ahora',
      waitingNext: 'Esperando al siguiente cliente',
      upNext: 'Siguientes',
      empty: 'No hay tickets en espera',
      scan: 'Unirse a una fila',
      offline: 'Sin conexión — último estado conocido',
      paused: 'En pausa',
      called: 'Llamado',
      enRoute: 'En camino',
      fullscreen: 'Pantalla completa',
      speechLang: 'es-ES',
      speakCounter: function (n) { return 'Ticket número ' + n + ', por favor acérquese al mostrador.'; },
      speakNamed: function (n, d) { return 'Ticket número ' + n + ', por favor acérquese a ' + d + '.'; }
    },
    de: {
      pageTitle: 'Qalart TV-Anzeige',
      nowServing: 'Jetzt dran',
      waitingNext: 'Warten auf den nächsten Gast',
      upNext: 'Als Nächstes',
      empty: 'Keine Tickets in der Warteschlange',
      scan: 'Warteschlange beitreten',
      offline: 'Offline — letzter bekannter Stand',
      paused: 'Pausiert',
      called: 'Aufgerufen',
      enRoute: 'Unterwegs',
      fullscreen: 'Vollbild',
      speechLang: 'de-DE',
      speakCounter: function (n) { return 'Ticket Nummer ' + n + ', bitte zum Schalter kommen.'; },
      speakNamed: function (n, d) { return 'Ticket Nummer ' + n + ', bitte zu ' + d + ' kommen.'; }
    },
    tr: {
      pageTitle: 'Qalart TV Ekranı',
      nowServing: 'Şimdi servis ediliyor',
      waitingNext: 'Sıradaki misafir bekleniyor',
      upNext: 'Sıradakiler',
      empty: 'Bekleyen bilet yok',
      scan: 'Sıraya katıl',
      offline: 'Çevrimdışı — son bilinen durum',
      paused: 'Duraklatıldı',
      called: 'Çağrıldı',
      enRoute: 'Yolda',
      fullscreen: 'Tam ekran',
      speechLang: 'tr-TR',
      speakCounter: function (n) { return 'Bilet numarası ' + n + ', lütfen bankoya ilerleyin.'; },
      speakNamed: function (n, d) { return 'Bilet numarası ' + n + ', lütfen ' + d + ' noktasına ilerleyin.'; }
    }
  };

  function byId(id) { return document.getElementById(id); }

  function labelsFor(locale) {
    var code = String(locale || 'en').slice(0, 2).toLowerCase();
    return LABELS[code] || LABELS.en;
  }

  function safeColorKey(raw, fallbackCode, index) {
    var c = String(raw || '').trim().toLowerCase();
    if (c.length === 1 && COLORS.indexOf(c) >= 0) return c;
    var s = String(fallbackCode || '');
    var m = s.match(/\d+/);
    var n = m ? parseInt(m[0], 10) : (index || 0);
    if (isNaN(n)) n = index || 0;
    return COLORS[Math.abs(n + (index || 0)) % COLORS.length];
  }

  function safeAssetUrl(raw) {
    var v = String(raw || '').trim();
    if (!v) return '';
    if (v.indexOf('media/') === 0 || v.indexOf('img/') === 0) return './' + v;
    return '';
  }

  function formatDigits(code) {
    var raw = String(code || '').trim().replace(/^#/, '');
    if (/^\d+$/.test(raw)) return raw.length >= 3 ? raw : ('000' + raw).slice(-3);
    return raw;
  }

  function decodeImage(url) {
    if (!url || typeof window.Image !== 'function') return Promise.resolve(false);
    return new Promise(function (resolve) {
      var img = new window.Image();
      img.decoding = 'async';
      img.src = url;
      if (typeof img.decode === 'function') {
        img.decode().then(function () { resolve(true); }).catch(function () { resolve(false); });
      } else {
        img.onload = function () { resolve(true); };
        img.onerror = function () { resolve(false); };
      }
    });
  }

  function applyTexture(el, texUrl) {
    if (texUrl) {
      el.style.backgroundImage = 'url("' + texUrl.replace(/"/g, '') + '")';
      el.classList.remove('no-tex');
    } else {
      el.style.backgroundImage = 'none';
      el.classList.add('no-tex');
    }
  }

  function preloadChime() {
    if (typeof window.fetch !== 'function') return;
    window.fetch('./chime.mp3', { cache: 'force-cache' })
      .then(function (r) { return r && r.ok ? r.arrayBuffer() : null; })
      .then(function (buf) {
        if (!buf) return;
        var Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        if (!audioCtx) audioCtx = new Ctx();
        audioCtx.decodeAudioData(buf.slice(0), function (decoded) {
          chimeBuffer = decoded;
        }, function () {});
      })
      .catch(function () {});
  }

  function unlockAudio() {
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(function () {});
    }
  }

  function playChime() {
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(function () {});
    }
    if (chimeBuffer) {
      try {
        var src = audioCtx.createBufferSource();
        src.buffer = chimeBuffer;
        src.connect(audioCtx.destination);
        src.start(0);
        return;
      } catch (_e) {}
    }
    try {
      var now = audioCtx.currentTime;
      var osc = audioCtx.createOscillator();
      var gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, now);
      osc.frequency.setValueAtTime(880, now + 0.14);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.24, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.75);
    } catch (_e) {}
  }

  function arabicNumberToWords(n) {
    if (typeof n !== 'number' || isNaN(n) || n < 0 || n > 9999) return String(n);
    var num = Math.floor(n);
    if (num === 0) return 'صفر';
    var ones = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة', 'عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
    var tens = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
    var hundreds = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة'];
    var thousands = ['', 'ألف', 'ألفان', 'ثلاثة آلاف', 'أربعة آلاف', 'خمسة آلاف', 'ستة آلاف', 'سبعة آلاف', 'ثمانية آلاف', 'تسعة آلاف'];
    var parts = [];
    var th = Math.floor(num / 1000);
    var h = Math.floor((num % 1000) / 100);
    var rem = num % 100;
    if (th > 0) parts.push(thousands[th]);
    if (h > 0) parts.push(hundreds[h]);
    if (rem > 0) {
      if (rem < 20) parts.push(ones[rem]);
      else {
        var o = rem % 10;
        var t = Math.floor(rem / 10);
        parts.push(o > 0 ? (ones[o] + ' و' + tens[t]) : tens[t]);
      }
    }
    return parts.join(' و');
  }

  function formatSpokenCode(code, locale) {
    var lang = String(locale || 'en').slice(0, 2).toLowerCase();
    var spaced = String(code || '').replace(/^#/, '').replace(/[-_]+/g, ' ').replace(/([A-Za-z])(\d)/g, '$1 $2').replace(/(\d)([A-Za-z])/g, '$1 $2').trim();
    if (lang === 'ar') {
      return spaced.replace(/\d+/g, function (match) {
        var parsed = parseInt(match, 10);
        return (!isNaN(parsed) && parsed >= 0 && parsed <= 9999) ? arabicNumberToWords(parsed) : match;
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

  function triggerHeroTakeover(codeEl, cutEl) {
    codeEl.classList.remove('is-takeover');
    void codeEl.offsetWidth;
    codeEl.classList.add('is-takeover');
    if (cutEl && !cutEl.hidden) {
      cutEl.classList.remove('is-takeover');
      void cutEl.offsetWidth;
      cutEl.classList.add('is-takeover');
    }
  }

  function handleAnnouncement(ann, locale) {
    if (!ann || !ann.ticketCode) return;
    var key = String(ann.ticketCode) + '@' + String(ann.announcedAtMs || 0);
    if (key === lastAnnouncementKey) return;
    lastAnnouncementKey = key;
    playChime();
    if (speechTimer) clearTimeout(speechTimer);
    if (voiceEnabled) {
      speechTimer = setTimeout(function () { speakCall(ann, locale); }, 1650);
    }
  }

  function updateFullscreenLabel() {
    var btn = byId('fullscreenBtn');
    if (!btn) return;
    var lbl = labelsFor(document.documentElement.lang);
    var isFs = !!(document.fullscreenElement || document.webkitFullscreenElement);
    btn.hidden = isFs;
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
    var isWaitingOnly = !rawServing;
    var list = Array.isArray(state.waitingList) ? state.waitingList : [];
    var isStandard = !!state.standardMode;

    var heroColor = isWaitingOnly
      ? safeColorKey(state.fallbackColorKey || (list[0] && list[0].colorKey), (list[0] && list[0].ticketCode) || state.queueCode || '0', 0)
      : safeColorKey(state.nowServingColorKey, rawServing, 0);
    var heroTex = isWaitingOnly
      ? safeAssetUrl(state.fallbackTexture || (list[0] && list[0].texture))
      : safeAssetUrl(state.nowServingTexture);
    var heroCut = isStandard
      ? ''
      : (isWaitingOnly
          ? safeAssetUrl(state.fallbackCutout || (list[0] && list[0].cutout))
          : safeAssetUrl(state.nowServingCutout));
    var heroFramed = !isStandard && (isWaitingOnly
      ? (!!state.fallbackFramed || !!(list[0] && list[0].framed))
      : !!state.nowServingFramed);
    var heroFallback = isStandard
      ? ''
      : (isWaitingOnly
          ? safeAssetUrl(state.fallbackFallbackCutout || (list[0] && list[0].fallbackCutout))
          : safeAssetUrl(state.nowServingFallbackCutout));

    var app = byId('app');
    var nextAppCls = 'TV k-' + heroColor + (isWaitingOnly ? ' nn' : '') + (state.isOffline ? ' has-offline' : '');
    if (app.className !== nextAppCls) app.className = nextAppCls;

    byId('storeName').textContent = state.storeName || 'Qalart';
    byId('queueName').textContent = (state.queueName || '') + (state.isPaused ? (' · ' + lbl.paused) : '');
    byId('nowServingLabel').textContent = isWaitingOnly ? lbl.waitingNext : lbl.nowServing;
    byId('waitingLabel').textContent = lbl.upNext;
    byId('scanLabel').textContent = lbl.scan;
    byId('qrImg').setAttribute('alt', lbl.scan);
    byId('emptyWaiting').textContent = lbl.empty;
    byId('offlineBanner').textContent = lbl.offline;
    byId('offlineBanner').hidden = !state.isOffline;

    var metaParts = [];
    if (state.nowServingGuest) metaParts.push(String(state.nowServingGuest));
    if (state.calledByIdentity) metaParts.push(String(state.calledByIdentity));
    else if (state.nowServingSubQueue) metaParts.push(String(state.nowServingSubQueue));
    byId('servingMeta').textContent = isWaitingOnly ? '' : metaParts.join(' · ');

    updateFullscreenLabel();

    var codeEl = byId('servingCode');
    var cutEl = byId('heroCut');
    var digits = isWaitingOnly ? '' : formatDigits(rawServing);
    var servingKey = rawServing + '|' + heroTex + '|' + heroCut + '|' + (heroFramed ? '1' : '0') + '|' + heroFallback;
    var isInitial = lastServingKey === null;
    var servingChanged = servingKey !== lastServingKey;

    if (isWaitingOnly) {
      codeEl.hidden = true;
      codeEl.textContent = '';
    } else {
      codeEl.hidden = false;
      codeEl.textContent = digits;
      codeEl.className = 'num dg' + (digits.length >= 6 ? ' is-long' : (digits.length >= 4 ? ' is-mid' : '')) + (heroTex ? '' : ' no-tex');
    }

    if (servingChanged) {
      lastServingKey = servingKey;
      var applyHeroMedia = function () {
        if (heroTex !== lastHeroTex) {
          lastHeroTex = heroTex;
          applyTexture(codeEl, heroTex);
        } else if (!heroTex) {
          applyTexture(codeEl, '');
        }
        if (heroCut) {
          if (heroCut !== lastHeroCut) {
            lastHeroCut = heroCut;
            cutEl.dataset.fallback = heroFallback || '';
            cutEl.dataset.fbTried = '';
            cutEl.onerror = function () {
              if (this.dataset.fallback && !this.dataset.fbTried) {
                this.dataset.fbTried = '1';
                this.classList.remove('is-framed');
                this.src = this.dataset.fallback;
              } else {
                this.hidden = true;
              }
            };
            cutEl.src = heroCut;
          }
          cutEl.classList.toggle('is-framed', heroFramed);
          cutEl.hidden = false;
        } else {
          lastHeroCut = '';
          cutEl.removeAttribute('src');
          cutEl.hidden = true;
        }
        if (!isInitial && !isWaitingOnly) {
          triggerHeroTakeover(codeEl, cutEl);
        }
      };

      if (!isInitial && (heroTex || heroCut)) {
        var tasks = [];
        if (heroTex) tasks.push(decodeImage(heroTex));
        if (heroCut) tasks.push(decodeImage(heroCut));
        Promise.all(tasks).then(applyHeroMedia);
      } else {
        applyHeroMedia();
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

    var maxRows = Math.min(list.length, 5);
    var sigParts = [];
    for (var k = 0; k < maxRows; k++) {
      var e = list[k] || {};
      sigParts.push([e.ticketCode || '', e.guestName || '', e.status || '', e.colorKey || '', e.texture || '', e.cutout || '', e.framed ? '1' : '0', e.fallbackCutout || ''].join('|'));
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
        var rColor = safeColorKey(entry.colorKey, entry.ticketCode, i + 1);
        var rTex = safeAssetUrl(entry.texture);
        var rCut = isStandard ? '' : safeAssetUrl(entry.cutout);
        var rFramed = !isStandard && !!entry.framed;
        var rFallback = isStandard ? '' : safeAssetUrl(entry.fallbackCutout);

        var row = document.createElement('div');
        row.className = 'k-' + rColor + (animateRows ? ' is-enter' : '');

        var numEl = document.createElement('b');
        var tDigits = formatDigits(entry.ticketCode);
        numEl.className = 'num dg' + (tDigits.length >= 5 ? ' is-long' : '') + (rTex ? '' : ' no-tex');
        numEl.setAttribute('dir', 'ltr');
        numEl.textContent = tDigits;
        applyTexture(numEl, rTex);
        row.appendChild(numEl);

        var nameSpan = document.createElement('span');
        nameSpan.textContent = entry.guestName || '';
        row.appendChild(nameSpan);

        if (rCut) {
          var img = document.createElement('img');
          img.className = 'cut' + (rFramed ? ' is-framed' : '');
          img.alt = '';
          img.decoding = 'async';
          if (rFallback) {
            img.dataset.fallback = rFallback;
            img.onerror = function () {
              if (this.dataset.fallback && !this.dataset.fbTried) {
                this.dataset.fbTried = '1';
                this.classList.remove('is-framed');
                this.src = this.dataset.fallback;
              } else {
                this.remove();
              }
            };
          }
          img.src = rCut;
          row.appendChild(img);
        }
        ul.appendChild(row);
      }
    }

    if (state.activeAnnouncement) {
      handleAnnouncement(state.activeAnnouncement, locale);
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
      try { handleAnnouncement(JSON.parse(ev.data), document.documentElement.lang); } catch (_e) {}
    });
    es.onerror = function () { startPollingFallback(); };
  } else {
    startPollingFallback();
  }
})();
""".trimIndent()
}
