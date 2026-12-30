/* ================= page around the phones ================= */
const $1=q=>document.querySelector(q),OP=new App($1('.fh .dv>div'),'op'),GU=new App($1('.fg .dv>div'),'gu');
let CURM=-1,lastSig='',STD=0;
const FLAT=[];MAP.forEach(([g,,l])=>l.forEach(e=>FLAT.push({g,t:e[0],src:e[1],p:e[2],fn:e[3],id:g+'/'+e[0]})));
const DONE=(()=>{try{return new Set(JSON.parse(localStorage.getItem('qalart-port')||'[]'))}catch(e){return new Set}})();
const guestCalled=()=>{const t=me();return t&&t.s==='called'?t.n:0};let wasCalled=0;
const sig=()=>JSON.stringify([S,G]);
function sync(a){const s=sig();if(s===lastSig)return;lastSig=s;const o=a===OP?GU:OP,c=guestCalled();
 if(c&&!wasCalled&&GU.c.id!=='onb'){GU.sh=[];GU.mn='';GU.st=[{id:'turn'}];GU.draw();GU.el.classList.add('in9');setTimeout(()=>GU.el.classList.remove('in9'),1900);ding();if(S.nt.vib)navigator.vibrate?.([200,90,200])}
 else if(!c&&wasCalled&&GU.c.id==='turn'){GU.st=[{id:'gpass'}];GU.draw()}
 else if(!o.busy)o.draw();
 wasCalled=c;drawW();CA=a}
const SZ={tv:[1280,720,980],a4:[595,842,470],a5:[420,595,400],tt:[420,1190,300],rc:[320,0,320],kt:[320,0,320],tab:[1100,900,980]},WN={tv:'شاشة التلفاز',a4:'ملصق A4',a5:'حامل A5',tt:'بطاقة طاولة',rc:'إيصال 80 مم',kt:'تذكرة المطبخ',tab:'شاشة لوحية'};
function drawW(){const f=$1('.wf'),[w,h,m]=SZ[W.k];f.className='wf '+W.k;f.dir=G.loc==='ar'?'rtl':'ltr';f.innerHTML=`<div style="width:${w}px" inert>${WD[W.k]()||`<div class="emp"><h2>${T('tv.noQueueTitle')}</h2></div>`}</div>`;const z=Math.min(m,innerWidth<=860?innerWidth-24:$1('.main').clientWidth-60)/w,d=f.firstChild;d.style.transform=`scale(${z})`;f.style.width=w*z+'px';f.style.height=(h||d.offsetHeight)*z+'px';document.querySelectorAll('.wide nav button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.w===W.k))}
const redraw=()=>{OP.draw();GU.draw();wasCalled=guestCalled();drawW();lastSig=sig()};
const fresh=sp=>{S=seed(sp);if(STD)S.menu=0;OP.reset();GU.reset();OP.tr=GU.tr=0;OP.busy=GU.busy=0;W.call=0;CA=OP};
const run=i=>{const e=FLAT[i];CURM=i;fresh(S.spec);AFT=0;if(!/OnboardingFlow|SpotlightTour/.test(e.src)&&innerWidth<=860)delete document.body.dataset.w;CA=e.p==='g'?GU:OP;e.fn();redraw();if(AFT)AFT();focusP(e.p==='g'?'g':'h');if(e.p==='w')document.body.dataset.w=1;delete document.body.dataset.m;paint();paintM()};
const respec=(k,bar)=>{const s=[...OP.st];fresh(k);if(bar&&CURM>=0)return run(CURM);if(!bar)OP.st=s;redraw();paint()};
const focusP=k=>{document.body.dataset.s=k;$1('.fh').classList.toggle('fo',k==='h');$1('.fg').classList.toggle('fo',k==='g');paintM()};
const paintM=()=>document.querySelectorAll('.mb button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.b===(document.body.dataset.m?'m':document.body.dataset.w?'w':document.body.dataset.s)));
const fltr=()=>{const q=$1('#fq').value.trim().toLowerCase();document.querySelectorAll('.tree section').forEach(s=>{let n=0;s.querySelectorAll('div').forEach(d=>{const ok=!q||d.textContent.toLowerCase().includes(q)||s.querySelector('h2').textContent.includes(q);d.hidden=!ok;d.style.display=ok?'':'none';n+=ok});s.style.display=n?'':'none'})};
const paint=()=>{document.querySelectorAll('.tree div').forEach(d=>{const on=+d.dataset.n===CURM;d.classList.toggle('on',on);if(on&&!d.matches(':hover'))d.scrollIntoView({block:'nearest'})});$1('#cnt').textContent=`${DONE.size} من ${FLAT.length} نُقلت`;document.querySelectorAll('.bz button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.k===S.spec))};
{let n=0;$1('.tree').innerHTML=MAP.map(([g,,l])=>`<section><h2>${g}<b class="num">${l.length}</b></h2>${l.map(e=>`<div data-n="${n}"><button>${e[0]}<small>${e[1]}</small></button><input type="checkbox" ${DONE.has(g+'/'+e[0])?'checked':''} aria-label="نُقلت: ${e[0]}"></div>${n++,''}`).join('')}</section>`).join('')}
$1('.tree').onclick=e=>{const d=e.target.closest('div[data-n]');if(!d)return;const i=+d.dataset.n;if(e.target.type==='checkbox'){e.target.checked?DONE.add(FLAT[i].id):DONE.delete(FLAT[i].id);try{localStorage.setItem('qalart-port',JSON.stringify([...DONE]))}catch(x){}return paint()}run(i)};
$1('#fq').oninput=fltr;
$1('.bz').innerHTML=Object.entries(SPEC).map(([k,s])=>`<button data-k="${k}"><img src="${A['c_'+k+0]}" alt="">${s.nm[0]}</button>`).join('');$1('.bz').onclick=e=>{const b=e.target.closest('button');b&&respec(b.dataset.k,1)};
$1('#lng').innerHTML=LC.map(l=>`<option value="${l}">${LN[l]}</option>`).join('');$1('#lng').onchange=e=>{G.loc=e.target.value;redraw()};
$1('#drk').onchange=e=>{G.dark=+e.target.checked;redraw()};$1('#std').onchange=e=>{STD=e.target.checked;S.menu=STD?0:1;OP.st=[{id:'home'}];GU.st=[{id:'ghome'}];OP.sh=[];GU.sh=[];redraw()};
$1('.rst').onclick=()=>{CURM=-1;fresh(S.spec);redraw();paint()};
$1('.wide nav').insertAdjacentHTML('beforeend',Object.entries(WN).map(([k,v])=>`<button data-w="${k}">${v}</button>`).join(''));$1('.wide nav').onclick=e=>{const b=e.target.closest('button');if(b){W.k=b.dataset.w;drawW()}};
$1('.mb').onclick=e=>{const b=e.target.closest('button');if(!b)return;const k=b.dataset.b;delete document.body.dataset.m;delete document.body.dataset.w;if(k==='m')document.body.dataset.m=1;else if(k==='w'){document.body.dataset.w=1;drawW()}else focusP(k);paintM()};
const fit=()=>{const t=$1('.two'),B=$1('.bar');innerWidth<=860?$1('.side header').append(B):$1('.main').prepend(B);innerWidth<=860?t.style.setProperty('--z',Math.min(innerWidth/390,(innerHeight-46)/844)):t.style.removeProperty('--z');drawW()};
fresh('cafe');redraw();focusP('h');paint();addEventListener('resize',fit);fit();
