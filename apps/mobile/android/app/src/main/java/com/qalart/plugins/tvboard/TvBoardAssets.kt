package com.qalart.plugins.tvboard

/**
 * Static, CSP-safe HTML/CSS/JS assets served exclusively under `/board/<token>/`.
 *
 * Design: `#7 Split Monolith` — full-viewport 55/45 split on landscape displays
 * (16:9 / 4K / ultrawide) and seamless top/bottom split on portrait displays
 * (9:16 lobby kiosks / rotated TVs / tablets / phones).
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
  <div id="app" class="monolith">
    <div id="offlineBanner" class="m-offline" hidden>Offline — showing last known queue state</div>

    <section class="m-dark" aria-label="Now Serving">
      <div class="m-label-row">
        <span class="m-live-dot" id="liveDot" aria-hidden="true"></span>
        <span class="m-label" id="nowServingLabel">NOW SERVING</span>
        <span class="m-paused" id="pausedBadge" hidden>PAUSED</span>
      </div>

      <div class="m-hero">
        <div class="m-num" id="servingCodeWrap" dir="ltr">
          <span class="m-hash" id="servingHash" hidden>#</span>
          <span class="m-digits" id="servingCode">—</span>
        </div>
      </div>

      <div class="m-bar" aria-hidden="true"></div>
      <div class="m-dotgrid" aria-hidden="true"></div>
    </section>

    <section class="m-light" aria-label="Up Next">
      <header class="m-head">
        <span class="m-store" id="storeName">Qalart</span>
      </header>

      <div class="m-list">
        <h2 class="m-list-title" id="waitingLabel">UP NEXT</h2>
        <ol class="m-rows" id="waitingList"></ol>
        <div class="m-empty" id="emptyWaiting" hidden>
          <span id="emptyWaitingTitle">No tickets waiting</span>
        </div>
      </div>

      <footer class="m-foot">
        <div class="m-qr-wrap" id="qrCard">
          <div class="m-qr-box">
            <img class="m-qr-img" id="qrImg" src="./qr.svg" alt="Join QR">
          </div>
          <div class="m-qr-meta">
            <span class="m-scan-lbl" id="scanLabel">Scan to join</span>
            <span class="m-qr-code" id="queueCode" dir="ltr"></span>
          </div>
        </div>

        <div class="m-controls" id="fsControls">
          <button type="button" class="m-ctrl" id="fullscreenBtn">Fullscreen</button>
        </div>
      </footer>
    </section>

    <div id="callBanner" class="m-callout" role="status" aria-live="assertive" aria-atomic="true" hidden>
      <div class="m-callout-panel">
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
  --dark:#0F1312;
  --dark-glow:#1E2A24;
  --cream:#F3ECDD;
  --cream-light:linear-gradient(160deg,#F8F2E5 0%,#EFE5D2 100%);
  --ink:#18211C;
  --paper:#F4EFE3;
  --forest:#20613F;
  --forest-deep:#184C32;
  --forest-grad:linear-gradient(160deg,#266F49 0%,#195032 100%);
  --honey:#E8B25C;
  --line:rgba(24,33,28,.16);
  --danger-bg:#5B261F;
  --danger-ink:#FFE9E5;
}
*{box-sizing:border-box}
[hidden]{display:none !important}
html,body{
  margin:0;
  padding:0;
  width:100%;
  height:100%;
  background:var(--cream);
  color:var(--ink);
  font-family:"Cairo","Plus Jakarta Sans","Segoe UI",system-ui,-apple-system,sans-serif;
  -webkit-font-smoothing:antialiased;
}
[dir="rtl"],
[dir="rtl"] body,
[dir="rtl"] .m-store,
[dir="rtl"] .m-label,
[dir="rtl"] .m-list-title,
[dir="rtl"] .m-tag,
[dir="rtl"] .m-callout-kicker,
[dir="rtl"] .m-callout-msg,
[dir="rtl"] .m-scan-lbl,
[dir="rtl"] .m-ctrl,
[dir="rtl"] .m-empty,
[dir="rtl"] .m-paused,
[dir="rtl"] .m-offline{
  font-family:"Cairo","Tajawal",system-ui,sans-serif;
  letter-spacing:0;
  line-height:1.3;
}
.monolith{
  position:relative;
  width:100%;
  min-height:100vh;
  display:grid;
  grid-template-columns:55% 45%;
  grid-template-rows:1fr;
  overflow:hidden;
  background:var(--cream);
}
.m-offline{
  position:fixed;
  top:14px;
  left:50%;
  transform:translateX(-50%);
  z-index:80;
  background:var(--danger-bg);
  color:var(--danger-ink);
  border:1px solid rgba(255,200,190,.38);
  border-radius:999px;
  padding:8px 20px;
  font-weight:700;
  font-size:clamp(12px,1.05vw,15px);
  letter-spacing:.02em;
  box-shadow:0 12px 28px rgba(0,0,0,.35);
  white-space:nowrap;
  max-width:92vw;
  overflow:hidden;
  text-overflow:ellipsis;
}

/* ---- Dark Monolith (Now Serving) ---- */
.m-dark{
  position:relative;
  overflow:hidden;
  color:var(--paper);
  background:
    radial-gradient(90% 78% at 18% 14%,var(--dark-glow) 0%,rgba(30,42,36,0) 60%),
    var(--dark);
  padding:clamp(28px,5.2vh,64px) clamp(28px,4.2vw,68px);
  display:flex;
  flex-direction:column;
  justify-content:space-between;
  min-width:0;
  min-height:0;
}
.m-label-row{
  position:relative;
  z-index:2;
  display:flex;
  align-items:center;
  gap:14px;
  flex-wrap:wrap;
}
.m-live-dot{
  width:clamp(8px,0.75vw,12px);
  height:clamp(8px,0.75vw,12px);
  border-radius:50%;
  background:var(--honey);
  box-shadow:0 0 0 5px rgba(232,178,92,.2);
  animation:mPulse 2s ease-in-out infinite;
  flex:0 0 auto;
}
.m-live-dot.is-off{
  background:#E35B4B;
  box-shadow:0 0 0 5px rgba(227,91,75,.2);
  animation:none;
}
.m-label{
  font-weight:700;
  font-size:clamp(13px,1.4vw,23px);
  line-height:1;
  text-transform:uppercase;
  letter-spacing:.24em;
  color:var(--honey);
}
[dir="rtl"] .m-label{letter-spacing:0;font-size:clamp(16px,1.7vw,26px);line-height:1.25}
[dir="rtl"] .m-offline,[dir="rtl"] .m-paused,[dir="rtl"] .m-callout-msg{letter-spacing:0}
.m-paused{
  padding:5px 12px;
  border-radius:999px;
  background:rgba(232,178,92,.16);
  border:1px solid rgba(232,178,92,.45);
  color:var(--honey);
  font-weight:800;
  font-size:clamp(11px,0.95vw,14px);
  letter-spacing:.12em;
  text-transform:uppercase;
}
.m-hero{
  position:relative;
  z-index:2;
  flex:1 1 auto;
  display:flex;
  flex-direction:column;
  justify-content:center;
  align-items:flex-start;
  min-width:0;
  padding:clamp(8px,2vh,24px) 0;
}
.m-num{
  display:flex;
  align-items:flex-start;
  justify-content:flex-start;
  font-family:"Cairo","Helvetica Neue","Segoe UI",Arial,sans-serif;
  font-weight:800;
  line-height:.84;
  color:var(--paper);
  font-variant-numeric:tabular-nums;
  white-space:nowrap;
  max-width:100%;
}
.m-num.bump{animation:mBump .48s cubic-bezier(.16,1,.3,1)}
.m-hash{
  font-size:clamp(36px,5.2vw,88px);
  line-height:1;
  margin-top:clamp(4px,0.6vw,10px);
  margin-inline-end:clamp(4px,0.5vw,10px);
  color:var(--honey);
  letter-spacing:-.02em;
}
.m-digits{
  display:inline-block;
  font-size:clamp(88px,19vw,320px);
  line-height:.84;
  letter-spacing:-.065em;
}
.m-bar{
  position:relative;
  z-index:2;
  width:clamp(56px,6.2vw,104px);
  height:clamp(4px,0.45vw,7px);
  background:var(--honey);
  flex:0 0 auto;
}
.m-dotgrid{
  position:absolute;
  inset-inline-end:clamp(22px,3.2vw,54px);
  bottom:clamp(28px,6vh,72px);
  width:clamp(100px,11.5vw,190px);
  height:clamp(72px,8.2vw,136px);
  pointer-events:none;
  background-image:radial-gradient(rgba(232,178,92,.55) 1.8px,transparent 1.9px);
  background-size:22px 22px;
  animation:mDots 5.5s ease-in-out infinite alternate;
}

/* ---- Light Sunlit Panel (Store Name + Up Next + Large QR) ---- */
.m-light{
  position:relative;
  background:var(--cream-light);
  color:var(--ink);
  padding:clamp(24px,4.5vh,52px) clamp(24px,3.6vw,58px) clamp(20px,3.6vh,42px);
  display:flex;
  flex-direction:column;
  justify-content:space-between;
  gap:clamp(12px,2.2vh,26px);
  min-width:0;
  min-height:0;
}
.m-head{
  position:relative;
  z-index:2;
  flex:0 0 auto;
}
.m-store{
  display:inline-block;
  font-weight:900;
  font-size:clamp(20px,2vw,32px);
  line-height:1.1;
  letter-spacing:-.02em;
  text-transform:uppercase;
  color:var(--forest-deep);
  max-width:100%;
  overflow:hidden;
  text-overflow:ellipsis;
  white-space:nowrap;
}
[dir="rtl"] .m-store{letter-spacing:0;text-transform:none;font-size:clamp(22px,2.2vw,36px)}
.m-list{
  position:relative;
  z-index:2;
  flex:1 1 auto;
  min-height:0;
  display:flex;
  flex-direction:column;
  overflow:hidden;
}
.m-list-title{
  margin:0;
  display:flex;
  align-items:center;
  gap:14px;
  font-weight:800;
  font-size:clamp(12px,1.2vw,19px);
  line-height:1;
  text-transform:uppercase;
  letter-spacing:.22em;
  color:var(--forest);
  flex:0 0 auto;
}
[dir="rtl"] .m-list-title{letter-spacing:0;font-size:clamp(15px,1.4vw,22px)}
.m-list-title::after{
  content:"";
  flex:1;
  height:1px;
  background:rgba(24,33,28,.22);
}
.m-rows{
  list-style:none;
  margin:clamp(10px,1.8vh,20px) 0 0;
  padding:0;
  flex:1 1 auto;
  min-height:0;
  overflow:hidden;
}
.m-row{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:12px;
  height:clamp(46px,7.2vh,78px);
  border-bottom:1px solid var(--line);
  padding-inline:2px;
  min-width:0;
}
.m-row-main{
  display:flex;
  align-items:baseline;
  gap:10px;
  min-width:0;
}
.m-row-num{
  font-weight:800;
  font-size:clamp(24px,2.7vw,44px);
  line-height:1;
  letter-spacing:-.03em;
  color:var(--ink);
  font-variant-numeric:tabular-nums;
  white-space:nowrap;
}
.m-row-meta{
  font-size:clamp(12px,1vw,16px);
  font-weight:600;
  color:rgba(24,33,28,.58);
  white-space:nowrap;
  overflow:hidden;
  text-overflow:ellipsis;
}
.m-tag{
  display:inline-flex;
  align-items:center;
  gap:7px;
  font-weight:800;
  font-size:clamp(10px,0.88vw,14px);
  line-height:1;
  text-transform:uppercase;
  letter-spacing:.14em;
  white-space:nowrap;
  flex:0 0 auto;
}
[dir="rtl"] .m-tag{letter-spacing:0;font-size:clamp(12px,1vw,16px)}
.m-row.is-next{
  height:clamp(54px,8.2vh,88px);
  margin-inline:-18px;
  padding-inline:18px;
  margin-bottom:4px;
  background:var(--forest-grad);
  color:var(--cream);
  border-bottom-color:transparent;
  border-radius:clamp(12px,1.2vw,18px);
  box-shadow:0 16px 32px rgba(24,76,50,.22),inset 0 1px 0 rgba(255,255,255,.16);
}
.m-row.is-next .m-row-num{
  font-weight:900;
  font-size:clamp(28px,3.1vw,50px);
  color:var(--cream);
}
.m-row.is-next .m-row-meta{color:rgba(243,236,221,.8)}
.m-row.is-next .m-tag{color:var(--cream)}
.m-row.is-next .m-tag::after{
  content:"";
  width:8px;
  height:8px;
  border-radius:50%;
  background:var(--honey);
  box-shadow:0 0 0 4px rgba(232,178,92,.22);
}
.m-row.is-called .m-tag{
  color:var(--forest-deep);
  background:rgba(32,97,63,.13);
  border:1.5px solid rgba(32,97,63,.45);
  border-radius:999px;
  padding:7px 12px;
}
.m-row.is-enroute .m-tag{
  color:var(--forest);
  border:1.5px solid rgba(32,97,63,.42);
  border-radius:999px;
  padding:7px 12px;
}
.m-row.is-enroute .m-tag::before{
  content:"";
  width:7px;
  height:7px;
  border-radius:50%;
  background:var(--honey);
}
.m-empty{
  flex:1 1 auto;
  display:flex;
  align-items:center;
  justify-content:center;
  color:rgba(24,33,28,.5);
  font-size:clamp(15px,1.3vw,22px);
  font-weight:600;
  text-align:center;
  padding:24px 8px;
}

/* ---- Footer: Large Scannable QR + Subtle Controls ---- */
.m-foot{
  position:relative;
  z-index:2;
  flex:0 0 auto;
  display:flex;
  align-items:flex-end;
  justify-content:space-between;
  gap:16px;
  padding-top:clamp(6px,1.2vh,14px);
}
.m-qr-wrap{
  display:flex;
  align-items:center;
  gap:clamp(12px,1.3vw,20px);
  min-width:0;
}
.m-qr-box{
  width:clamp(104px,14.5vh,168px);
  height:clamp(104px,14.5vh,168px);
  border-radius:16px;
  background:#FFFFFF;
  padding:8px;
  box-shadow:0 12px 28px rgba(24,33,28,.14),inset 0 0 0 1px rgba(24,33,28,.08);
  flex:0 0 auto;
}
.m-qr-img{
  display:block;
  width:100%;
  height:100%;
}
.m-qr-meta{
  display:flex;
  flex-direction:column;
  gap:4px;
  min-width:0;
}
.m-scan-lbl{
  font-weight:700;
  font-size:clamp(12px,1vw,15px);
  text-transform:uppercase;
  letter-spacing:.16em;
  color:var(--forest-deep);
}
[dir="rtl"] .m-scan-lbl{letter-spacing:0;font-size:clamp(14px,1.2vw,18px)}
.m-qr-code{
  font-weight:900;
  font-size:clamp(20px,2vw,32px);
  letter-spacing:.08em;
  color:var(--ink);
  font-variant-numeric:tabular-nums;
}
.m-controls{
  display:flex;
  flex-direction:column;
  gap:6px;
  align-items:flex-end;
  flex:0 0 auto;
}
.m-ctrl{
  border:1px solid rgba(24,33,28,.18);
  background:rgba(255,255,255,.55);
  color:var(--forest-deep);
  padding:7px 13px;
  border-radius:999px;
  font-weight:700;
  font-size:clamp(11px,0.85vw,13px);
  cursor:pointer;
  white-space:nowrap;
}
.m-ctrl.on{
  background:var(--forest);
  border-color:var(--forest);
  color:var(--cream);
}
:fullscreen .m-controls,:-webkit-full-screen .m-controls{display:none !important}

/* ---- Split Callout Curtain ---- */
.m-callout{
  position:fixed;
  inset:0;
  z-index:60;
  background:rgba(6,9,8,.34);
  display:flex;
  align-items:center;
  justify-content:center;
  animation:mFade .22s ease both;
}
.m-callout-panel{
  width:100%;
  min-height:clamp(180px,26vh,250px);
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:clamp(20px,3vw,48px);
  padding:clamp(22px,3.5vh,36px) clamp(24px,4.5vw,68px);
  background:linear-gradient(90deg,var(--dark) 0 55%,var(--honey) 55% 100%);
  border-block:1.5px solid rgba(232,178,92,.6);
  box-shadow:0 30px 72px rgba(0,0,0,.38);
  animation:mCurtain .55s cubic-bezier(.16,1,.3,1) both;
}
[dir="rtl"] .m-callout-panel{
  background:linear-gradient(270deg,var(--dark) 0 55%,var(--honey) 55% 100%);
}
.m-callout-a{
  display:flex;
  align-items:center;
  gap:clamp(14px,2vw,28px);
  min-width:0;
}
.m-callout-kicker{
  flex:0 0 auto;
  max-width:140px;
  font-weight:800;
  font-size:clamp(13px,1.25vw,19px);
  line-height:1.25;
  text-transform:uppercase;
  letter-spacing:.2em;
  color:var(--honey);
}
[dir="rtl"] .m-callout-kicker{letter-spacing:0;font-size:clamp(16px,1.5vw,23px)}
.m-callout-num{
  font-family:"Cairo","Helvetica Neue","Segoe UI",Arial,sans-serif;
  font-weight:800;
  font-size:clamp(54px,9vw,140px);
  line-height:.88;
  letter-spacing:-.05em;
  color:var(--paper);
  font-variant-numeric:tabular-nums;
  white-space:nowrap;
}
.m-callout-msg{
  margin-inline-start:auto;
  max-width:40%;
  text-align:end;
  font-weight:800;
  font-size:clamp(18px,2vw,32px);
  line-height:1.2;
  letter-spacing:-.015em;
  color:#141A16;
}

/* ---- Animations ---- */
@keyframes mPulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.55;transform:scale(.88)}}
@keyframes mDots{from{opacity:.5}to{opacity:.95}}
@keyframes mBump{0%{transform:scale(.95);opacity:.65}100%{transform:scale(1);opacity:1}}
@keyframes mFade{from{opacity:0}to{opacity:1}}
@keyframes mCurtain{from{clip-path:inset(0 0 100% 0)}to{clip-path:inset(0 0 0 0)}}

/* ---- Portrait / Vertical Screens (9:16 kiosks, rotated TVs, tablets, phones) ---- */
@media (orientation: portrait), (max-width: 719px){
  html,body{overflow-y:auto;overflow-x:hidden}
  .monolith{
    height:auto;
    min-height:100vh;
    grid-template-columns:1fr;
    grid-template-rows:minmax(36vh,42vh) minmax(58vh,auto);
  }
  .m-dark{
    padding:clamp(22px,3.2vh,44px) clamp(22px,5.5vw,44px);
    min-height:36vh;
  }
  .m-hero{
    align-items:center;
    text-align:center;
  }
  .m-num{justify-content:center}
  .m-digits{font-size:clamp(84px,26vw,210px)}
  .m-hash{font-size:clamp(34px,9vw,68px)}
  .m-bar{align-self:center;margin-top:6px}
  .m-dotgrid{
    width:clamp(84px,22vw,148px);
    height:clamp(60px,14vw,108px);
    bottom:clamp(14px,2.4vh,30px);
    inset-inline-end:clamp(16px,4vw,32px);
    opacity:.6;
  }
  .m-light{
    padding:clamp(22px,3vh,40px) clamp(20px,5.5vw,42px) clamp(20px,3vh,36px);
    gap:clamp(14px,2.2vh,24px);
  }
  .m-list{overflow:visible}
  .m-rows{overflow:visible}
  .m-row{height:clamp(54px,6.8vh,74px)}
  .m-row-num{font-size:clamp(26px,6.2vw,42px)}
  .m-row.is-next{
    height:clamp(62px,7.6vh,84px);
    margin-inline:-12px;
    padding-inline:14px;
  }
  .m-row.is-next .m-row-num{font-size:clamp(30px,7vw,48px)}
  .m-foot{
    flex-wrap:wrap;
    align-items:center;
    gap:14px;
  }
  .m-qr-box{
    width:clamp(112px,25vw,168px);
    height:clamp(112px,25vw,168px);
  }
  .m-qr-code{font-size:clamp(20px,5.2vw,30px)}
  .m-controls{
    flex-direction:row;
    margin-inline-start:auto;
  }
  .m-callout-panel{
    flex-direction:column;
    text-align:center;
    background:linear-gradient(180deg,var(--dark) 0 58%,var(--honey) 58% 100%);
    padding:28px 24px;
  }
  [dir="rtl"] .m-callout-panel{
    background:linear-gradient(180deg,var(--dark) 0 58%,var(--honey) 58% 100%);
  }
  .m-callout-a{flex-direction:column;gap:8px}
  .m-callout-msg{margin-inline-start:0;max-width:100%;text-align:center}
}

@media (orientation: landscape) and (min-width: 720px){
  html,body{overflow:hidden}
  .monolith{height:100vh}
}

@media (prefers-reduced-motion: reduce){
  .m-live-dot,.m-dotgrid,.m-num.bump,.m-callout,.m-callout-panel{animation:none !important}
}
""".trimIndent()

    val BOARD_JS: String = """
(function () {
  'use strict';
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
  var speechTimer = null;
  var lastAnnouncementKey = '';
  var lastQrJoinUrl = '';
  var lastServingKey = '';

  function byId(id) {
    return document.getElementById(id);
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
    } catch (_e) {
      /* Ignore Audio element errors. */
    }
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
    } catch (_e) {
      /* Ignore fetch errors on older TVs. */
    }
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
    } catch (_e) {
      /* Ignore decode errors. */
    }
  }

  function unlockAudio() {
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) {
        if (!audioCtx) audioCtx = new Ctx();
        if (audioCtx.state === 'suspended') audioCtx.resume().catch(function () {});
        decodeChimeIfReady();
      }
    } catch (_e) {
      /* Ignore Web Audio errors on older TVs. */
    }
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
    } catch (_e) {
      /* Ignore Web Audio errors on older TVs. */
    }
  }

  // Always plays bundled Airport Lounge Rhodes chime (./chime.mp3) on every call.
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
    } catch (_e) {
      /* Fall through to HTMLAudioElement. */
    }

    if (chimeAudioEl) {
      try {
        chimeAudioEl.currentTime = 0;
        var p = chimeAudioEl.play();
        if (p && typeof p.catch === 'function') {
          p.catch(function () { playSynthFallback(); });
        }
        return;
      } catch (_e) {
        /* Fall through to synth fallback. */
      }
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
        if (!isNaN(parsed) && parsed >= 0 && parsed <= 9999) {
          return arabicNumberToWords(parsed);
        }
        return match;
      }).replace(/\s+/g, ' ').trim();
    }
    return spaced
      .replace(/\b0+(\d+)\b/g, '$1')
      .replace(/([A-Za-z])0+(\d+)/g, '$1 $2')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function refreshVoices() {
    try {
      if (typeof window.speechSynthesis !== 'undefined' && typeof window.speechSynthesis.getVoices === 'function') {
        var list = window.speechSynthesis.getVoices();
        if (Array.isArray(list) && list.length > 0) {
          availableVoices = list.slice();
        }
      }
    } catch (_e) {
      /* Ignore voice enumeration errors. */
    }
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
    if (name.indexOf('natural') >= 0) score += 90;
    if (name.indexOf('neural') >= 0) score += 90;
    if (name.indexOf('wavenet') >= 0) score += 85;
    if (name.indexOf('online') >= 0) score += 50;
    if (name.indexOf('google') >= 0) score += 45;
    if (name.indexOf('enhanced') >= 0) score += 60;
    if (name.indexOf('premium') >= 0) score += 55;
    if (name.indexOf('siri') >= 0) score += 50;
    if (name.indexOf('samantha') >= 0 || name.indexOf('maged') >= 0 || name.indexOf('tarik') >= 0 ||
        name.indexOf('laila') >= 0 || name.indexOf('zariyah') >= 0 || name.indexOf('hamed') >= 0 ||
        name.indexOf('salma') >= 0 || name.indexOf('shakir') >= 0) {
      score += 40;
    }
    if (name.indexOf('espeak') >= 0) score -= 220;
    if (name.indexOf('compact') >= 0) score -= 110;
    if (name.indexOf('pico') >= 0) score -= 80;
    if (targetLang === 'ar' && (vLocale.indexOf('ar-sa') === 0 || vLocale.indexOf('ar-ae') === 0 || vLocale.indexOf('ar-eg') === 0)) {
      score += 15;
    }
    return score < 1 ? 1 : score;
  }

  function stopVoicePlayback() {
    if (activeVoiceSource) {
      try { activeVoiceSource.stop(); } catch (_e) {}
      activeVoiceSource = null;
    }
    if (activeVoiceAudioEl) {
      try { activeVoiceAudioEl.pause(); } catch (_e) {}
      activeVoiceAudioEl = null;
    }
    try {
      if (typeof window.speechSynthesis !== 'undefined') {
        window.speechSynthesis.cancel();
      }
    } catch (_e) {}
  }

  function playVoiceWav(url, onFail) {
    var failed = false;
    function failOnce() {
      if (failed) return;
      failed = true;
      if (typeof onFail === 'function') onFail();
    }
    function playViaElement() {
      try {
        if (typeof window.Audio !== 'function') {
          failOnce();
          return;
        }
        var el = new window.Audio(url);
        activeVoiceAudioEl = el;
        el.onended = function () {
          if (activeVoiceAudioEl === el) activeVoiceAudioEl = null;
        };
        el.onerror = function () {
          if (activeVoiceAudioEl === el) activeVoiceAudioEl = null;
          failOnce();
        };
        var p = el.play();
        if (p && typeof p.catch === 'function') {
          p.catch(function () {
            if (activeVoiceAudioEl === el) activeVoiceAudioEl = null;
            failOnce();
          });
        }
      } catch (_e) {
        failOnce();
      }
    }

    if (typeof window.fetch !== 'function') {
      playViaElement();
      return;
    }
    try {
      window.fetch(url, { cache: 'no-store' }).then(function (r) {
        if (!r || !r.ok) {
          throw new Error('voice wav unavailable');
        }
        return r.arrayBuffer();
      }).then(function (buf) {
        if (!voiceEnabled || !buf || buf.byteLength === 0) return;
        var Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) {
          playViaElement();
          return;
        }
        if (!audioCtx) audioCtx = new Ctx();
        if (audioCtx.state === 'suspended') {
          audioCtx.resume().catch(function () {});
        }
        var played = false;
        var fellBack = false;
        var fallbackOnce = function () {
          if (played || fellBack) return;
          fellBack = true;
          playViaElement();
        };
        var playDecoded = function (decoded) {
          if (played || !voiceEnabled || !decoded) return;
          played = true;
          try {
            var src = audioCtx.createBufferSource();
            src.buffer = decoded;
            src.connect(audioCtx.destination);
            src.onended = function () {
              if (activeVoiceSource === src) activeVoiceSource = null;
            };
            activeVoiceSource = src;
            src.start(0);
          } catch (_e) {
            played = false;
            fallbackOnce();
          }
        };
        var maybePromise = audioCtx.decodeAudioData(buf.slice(0), playDecoded, fallbackOnce);
        if (maybePromise && typeof maybePromise.then === 'function') {
          maybePromise.then(playDecoded).catch(fallbackOnce);
        }
      }).catch(function () {
        playViaElement();
      });
    } catch (_e) {
      playViaElement();
    }
  }

  function speakBrowserFallback(ann, locale) {
    if (!voiceEnabled) return;
    if (typeof window.speechSynthesis === 'undefined' || typeof window.SpeechSynthesisUtterance === 'undefined') {
      return;
    }
    try {
      var lbl = labelsFor(locale);
      var langPrefix = lbl.speechLang.slice(0, 2).toLowerCase();
      var voices = refreshVoices();
      var bestVoice = null;
      var bestScore = -1;
      for (var i = 0; i < voices.length; i++) {
        var s = scoreBrowserVoice(voices[i], langPrefix, lbl.speechLang);
        if (s > bestScore) {
          bestScore = s;
          bestVoice = voices[i];
        }
      }
      // CRITICAL: Never let an English-only browser read Arabic text in an English voice.
      if (langPrefix === 'ar' && !bestVoice) {
        return;
      }

      var spokenNum = formatSpokenCode(ann.ticketCode, locale);
      if (!spokenNum) return;
      var dest = '';
      if (ann.calledByIdentity && String(ann.calledByIdentity).trim()) {
        dest = String(ann.calledByIdentity).trim();
      } else if (ann.subQueueName && String(ann.subQueueName).trim()) {
        dest = String(ann.subQueueName).trim();
      }
      var text = dest ? lbl.speakNamed(spokenNum, dest) : lbl.speakCounter(spokenNum);
      var synth = window.speechSynthesis;
      synth.cancel();
      var utter = new window.SpeechSynthesisUtterance(text);
      utter.lang = lbl.speechLang;
      utter.rate = 0.95;
      utter.pitch = 1.0;
      utter.volume = 1.0;
      if (bestVoice) {
        utter.voice = bestVoice;
      }
      synth.speak(utter);
    } catch (_e) {
      /* Ignore TTS errors on browsers without speech engines. */
    }
  }

  function speakCall(ann, locale) {
    if (!voiceEnabled || !ann || !ann.ticketCode) return;
    stopVoicePlayback();
    if (ann.hasVoiceAudio) {
      var url = './voice.wav?k=' + encodeURIComponent(String(ann.announcedAtMs || 0));
      playVoiceWav(url, function () {
        speakBrowserFallback(ann, locale);
      });
      return;
    }
    speakBrowserFallback(ann, locale);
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
    if (ann.calledByIdentity) parts.push(String(ann.calledByIdentity));
    if (ann.subQueueName) parts.push(String(ann.subQueueName));
    byId('callBannerMeta').textContent = parts.length > 0 ? parts.join(' · ') : lbl.proceed;
    banner.hidden = false;

    if (key !== lastAnnouncementKey) {
      lastAnnouncementKey = key;
      playChime();
      if (speechTimer) clearTimeout(speechTimer);
      if (voiceEnabled) {
        speechTimer = setTimeout(function () {
          speakCall(ann, locale);
        }, 1650);
      }
    }

    if (bannerTimer) clearTimeout(bannerTimer);
    var remaining = Number(ann.durationMs) || 8000;
    if (ann.expiresAtMs && typeof Date.now === 'function') {
      var delta = Number(ann.expiresAtMs) - Date.now();
      if (delta > 0 && delta < remaining) remaining = delta;
    }
    bannerTimer = setTimeout(function () {
      banner.hidden = true;
    }, Math.max(1000, Math.min(remaining, 15000)));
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
        if (speechTimer) {
          clearTimeout(speechTimer);
          speechTimer = null;
        }
        stopVoicePlayback();
      }
    }
    var locale = state.locale || 'en';
    var lang = String(locale).slice(0, 2).toLowerCase() || 'en';
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';

    var lbl = labelsFor(locale);
    document.title = lbl.pageTitle;
    var darkSec = document.querySelector('.m-dark');
    if (darkSec) darkSec.setAttribute('aria-label', lbl.nowServing);
    var lightSec = document.querySelector('.m-light');
    if (lightSec) lightSec.setAttribute('aria-label', lbl.upNext);
    // Strict minimal header: Store Name ONLY (zero logo box, queue name, or merchant metadata)
    byId('storeName').textContent = state.storeName || 'Qalart';
    byId('nowServingLabel').textContent = lbl.nowServing;
    byId('waitingLabel').textContent = lbl.upNext;
    byId('scanLabel').textContent = lbl.scan;
    byId('qrImg').setAttribute('alt', lbl.scan);
    byId('emptyWaitingTitle').textContent = lbl.empty;
    byId('offlineBanner').textContent = lbl.offline;
    byId('offlineBanner').hidden = !state.isOffline;

    byId('liveDot').className = state.isOffline ? 'm-live-dot is-off' : 'm-live-dot';

    var pausedBadge = byId('pausedBadge');
    pausedBadge.textContent = lbl.paused;
    pausedBadge.hidden = !state.isPaused;

    updateFullscreenLabel();

    var rawServing = state.nowServingCode ? String(state.nowServingCode) : '';
    var hasHash = rawServing.charAt(0) === '#';
    var digits = hasHash ? rawServing.slice(1) : (rawServing || '—');
    byId('servingHash').hidden = !hasHash;
    byId('servingCode').textContent = digits;

    var wrap = byId('servingCodeWrap');
    if (rawServing !== lastServingKey) {
      lastServingKey = rawServing;
      wrap.className = 'm-num';
      void wrap.offsetWidth;
      wrap.className = 'm-num bump';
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
    var ul = byId('waitingList');
    clearChildren(ul);
    byId('emptyWaiting').hidden = list.length > 0;

    var maxRows = Math.min(list.length, 7);
    for (var i = 0; i < maxRows; i++) {
      var entry = list[i];
      if (!entry) continue;
      var li = document.createElement('li');
      var cls = 'm-row';
      if (i === 0) {
        cls += ' is-next';
      } else if (entry.status === 'called') {
        cls += ' is-called';
      } else if (entry.status === 'en_route') {
        cls += ' is-enroute';
      }
      li.className = cls;

      var main = document.createElement('div');
      main.className = 'm-row-main';
      var codeEl = document.createElement('span');
      codeEl.className = 'm-row-num';
      codeEl.setAttribute('dir', 'ltr');
      codeEl.textContent = String(entry.ticketCode || '');
      main.appendChild(codeEl);

      if (entry.subQueueName) {
        var metaEl = document.createElement('span');
        metaEl.className = 'm-row-meta';
        metaEl.textContent = String(entry.subQueueName);
        main.appendChild(metaEl);
      }
      li.appendChild(main);

      if (i === 0) {
        var nTag = document.createElement('span');
        nTag.className = 'm-tag';
        nTag.textContent = entry.status === 'called' ? lbl.called : (entry.status === 'en_route' ? lbl.enRoute : lbl.next);
        li.appendChild(nTag);
      } else if (entry.status === 'called') {
        var cTag = document.createElement('span');
        cTag.className = 'm-tag';
        cTag.textContent = lbl.called;
        li.appendChild(cTag);
      } else if (entry.status === 'en_route') {
        var eTag = document.createElement('span');
        eTag.className = 'm-tag';
        eTag.textContent = lbl.enRoute;
        li.appendChild(eTag);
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

  // Unlock browser audio automatically on the first tap/click/key anywhere on the screen.
  document.addEventListener('pointerdown', unlockAudio, { passive: true });
  document.addEventListener('keydown', unlockAudio, { passive: true });

  var fsBtn = byId('fullscreenBtn');
  if (fsBtn) {
    fsBtn.addEventListener('click', function () {
      unlockAudio();
      var doc = document;
      var root = doc.documentElement;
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
    } catch (_e) {
      /* Ignore voiceschanged listener errors. */
    }
  }
  updateFullscreenLabel();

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
      startPollingFallback();
    };
  } else {
    startPollingFallback();
  }
})();
""".trimIndent()
}
