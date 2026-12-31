/* The start page: the moving phone, the guide for the iPhone and for Android, and the install button.
   Slovenian is on the page. English is here. Every other language has the older page, guide.html (see the head of index.html). */
'use strict';
const EN=document.documentElement.lang==='en';
const WORDS={ /* English: the words of setup-lang.js where it has them; the rest is ours (guess, 31 Dec 2026) */
  'Vsi tvoji popusti na enem mestu.':'All your discounts, in one place.','Namesti KinDeals':'Install KinDeals','Nazaj':'Back','Prejšnji':'Previous','Ustavi':'Pause','Predvajaj':'Play','Naslednji':'Next',
  'Zdaj namesti še ti':'Now you do it','Zdaj namesti še ti.':'Now it’s your turn.','Ikono imam':'I have the icon','Nameščeno!':'Installed!','Zdaj tapni ikono.':'Now tap the icon.',
  'Tri pike so zgoraj.':'The three dots are up here.','Tri črte so spodaj.':'The three lines are down here.','Ne vidim treh črt':'I can’t see them',
  'Odpri to stran v Safariju. Če je stran odprta v sporočilu, tapni ikono Safari.':'Open this page in Safari. If the page is open in a message, tap the Safari icon.',
  'Deli':'Share','Dodaj med zaznamke':'Add to Bookmarks','Dodaj zaznamek v …':'Add Bookmark to…','Poišči na strani':'Find on Page','Namesti aplikacijo':'Install app','Kopiraj':'Copy','Dodaj na bralni seznam':'Add to Reading List',
  'Prikaži več':'Show More','Prikaži manj':'View Less','Dodaj med priljubljene':'Add to Favourites','Dodaj v hitri zapisek':'Add to Quick Note','Dodaj na domači zaslon':'Add to Home Screen','Označevanje':'Markup','Natisni':'Print','Telefon':'Phone'
};
const t=sl=>EN&&WORDS[sl]||sl;
if(EN){
  const all=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
  while(all.nextNode()){const n=all.currentNode,sl=n.nodeValue.trim();if(WORDS[sl])n.nodeValue=n.nodeValue.replace(sl,WORDS[sl])}
  document.querySelectorAll('[aria-label]').forEach(e=>e.setAttribute('aria-label',t(e.getAttribute('aria-label'))));
}
const UA=navigator.userAgent, ANDROID=/Android/i.test(UA);
/* An iPhone, but not Safari: only Safari has the three lines the guide shows. */
const ELSEWHERE=/iPhone|iPad|iPod/.test(UA)&&(/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|DuckDuckGo|Ddg\/|Brave|FBAN|FBAV|FBIOS|Instagram|Line\/|Snapchat|Twitter|MicroMessenger/.test(UA)||!/Safari\//.test(UA));
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const main=$('main'), stage=$('#stage'), phone=$('#phone'), hand=$('#hand');
const calm=matchMedia('(prefers-reduced-motion:reduce)');

const STEPS=EN?{
  iphone:['Tap the <strong>three lines</strong>, then <strong>Share</strong>.','Tap <strong>Show More</strong>.','Pull the list <strong>up</strong> with your finger.','Tap <strong>Add to Home Screen</strong>.','Last, tap the button at the <strong>top right</strong>.'],
  android:['Tap <strong>⋮</strong> at the top right.','Then tap <strong>Install app</strong>.']
}:{
  iphone:['Tapni <strong>tri črte</strong>, nato <strong>Deli</strong>.','Tapni <strong>Prikaži več</strong>.','S prstom potegni seznam <strong>navzgor</strong>.','Tapni <strong>Dodaj na domači zaslon</strong>.','Na koncu tapni gumb <strong>zgoraj desno</strong>.'],
  android:['Tapni <strong>⋮</strong> zgoraj desno.','Nato tapni <strong>Namesti aplikacijo</strong>.']
};

/* Times in ms, slow on purpose. q: the same moment when she is in a hurry (Naslednji before the press was shown). */
const LOOK=900;    /* (guess) see the screen before the hand comes */
const POINT=2100;  /* (guess) the hand travels .7 s, then rests: time to read the sentence */
const PRESS=650;   /* (guess) long enough to see the button go down */
const RESULT=2600; /* (guess) what the press changed */
const look=(s,scene)=>({s,scene,ms:LOOK,q:60});
const point=(s,scene,at)=>({s,scene,at,ms:POINT,q:480});
const press=(s,scene,at)=>({s,scene,at,press:1,ms:PRESS,q:380});
const after=(s,scene,x)=>Object.assign({s,scene,ms:RESULT,q:620,end:1},x);

/* One line = one moment. Every step ends with what the press changed. s: step, at: where the hand is. */
const FLOW={
  pristanek:[{scene:'stores',rolled:innerWidth<900,ms:1300},{scene:'stores',rolled:1,ms:500},{scene:'stores',rolled:1,at:'shop',ms:1300},{scene:'stores',rolled:1,at:'shop',press:1,ms:450},
    {scene:'deals',rolled:1,ms:1700},{scene:'deals',at:'plus',ms:1200},{scene:'deals',at:'plus',press:1,ms:350},{scene:'deals',at:'plus',added:1,ms:500},{scene:'deals',added:1,ms:1900},
    {scene:'deals',at:'pill',added:1,ms:1200},{scene:'deals',at:'pill',added:1,press:1,ms:400},{scene:'deals',added:1,open:1,ms:4200},
    {scene:'deals',added:1,clear:724,ms:1000},{scene:'deals',added:1,clear:724,at:'kitchen',ms:1400},{scene:'deals',added:1,clear:724,at:'kitchen',press:1,ms:450},
    {scene:'cook',added:1,clear:724,ms:900},{scene:'cook',added:1,clear:524,keep:64,rolled:innerWidth<900,ms:3800}], /* clear: so much of the phone, from its top, has to be above the button: all of it with the bar (724), Kuhinja down to its first green button (524); keep: its title stays below the headline (64). Times (guess) */
  iphone:[
    look(0,'page'),point(0,'page','lines'),press(0,'page','lines'),{s:0,scene:'menu',ms:900,q:260},point(0,'menu','deli'),press(0,'menu','deli'),after(0,'sheet'),
    look(1,'sheet'),point(1,'sheet','more'),press(1,'sheet','more'),after(1,'full'),
    look(2,'full'),{s:2,scene:'full',at:'low',ms:1300,q:380,pull:1},{s:2,scene:'full',at:'low',press:1,ms:450,q:200,pull:1},{s:2,scene:'scrolled',at:'high',press:1,ms:1500,q:700,pull:1,drag:1},after(2,'scrolled',{found:1}),
    look(3,'scrolled'),point(3,'scrolled','add'),press(3,'scrolled','add'),after(3,'card'),
    look(4,'card'),point(4,'card','ok'),press(4,'card','ok'),after(4,'home',{ms:3600})],
  android:[
    look(0,'page'),point(0,'page','dots'),press(0,'page','dots'),after(0,'amenu'),
    look(1,'amenu'),point(1,'amenu','install'),press(1,'amenu','install'),after(1,'home',{ms:3600})],
  koncano:[{scene:'home',ms:1200},{scene:'home',at:'icon',ms:1500},{scene:'home',at:'icon',press:1,ms:450},{scene:'stores',ms:2600}]
};
/* Where on the target the fingertip lands, as parts of its width and height; up: the hand comes from below. */
/* The third number turns the hand, in degrees. */
const TIP={lines:[.66,.84,-42],deli:[.6,.66,-58],more:[.86,.42,-90],add:[.87,.66,-56],ok:[.74,.84,-46],dots:[.72,.8,-58],install:[.86,.66,-56],icon:[.9,.52,-80],plus:[.7,.75,-50],shop:[.76,.6,-52],pill:[.82,.72,-50],kitchen:[.66,.74,-48]};
const FREE={low:[236,640],high:[236,440]}; /* 200 apart, like the list under the finger */
/* Which end of the tall phone has to be in view. */
const LOW=new Set(['page','menu','sheet','full','scrolled']);

let flow='pristanek', i=0, timer=0, playing=false, os='iphone', shown=-1;
let only=-1;   /* the step she chose: it repeats until she moves on. -1: the whole guide */
let goal=-1;   /* the step she asked for while an earlier one has not shown its press yet */

function spot(name){
  if(FREE[name])return FREE[name];
  const el=$(`[data-t=${name}]`), [fx,fy,dir]=TIP[name];
  let x=el.offsetWidth*fx, y=el.offsetHeight*fy;
  for(let e=el;e&&e!==phone;e=e.offsetParent){x+=e.offsetLeft;y+=e.offsetTop;if(e.offsetParent)y+=e.offsetParent===phone?0:e.offsetParent.clientTop;}
  if(name==='add')y-=200;                 /* same 200 as the scrolled sheet in CSS */
  if(name==='shop')y-=ROLL;                /* the list of shops, scrolled (CSS) */
  if(name==='more')y+=336-40;             /* half-open sheet: 336 down, content 40 up (CSS) */
  return [x,y,dir];
}
let ROLL=226;
function place(){
  const W=stage.clientWidth,H=stage.clientHeight; if(!W||!H)return;
  const wide=innerWidth>=900, P=724;
  const z=wide?Math.min(1.3,Math.max(1,(H-64)/P)):Math.min(1.2,Math.max(1,(W-32)/358));  /* 1.2, 1.3 (guess); never under 1, so labels stay 16 px */
  const small=main.dataset.view==='pristanek'||main.dataset.view==='koncano';const zz=!wide&&small?z*.86:z;const top=wide?32:main.dataset.view==='pristanek'?24:small?16:24, bottom=wide?32:36;                                  /* 36 (guess): room for the hand under the phone */
  ROLL=!wide&&H<460?305:226;phone.style.setProperty('--roll',ROLL); /* 460 (tested 30 Dec 2026): on short phones E.Leclerc would lie under the button */
  const f=FLOW[flow][i], low=LOW.has(f.scene)&&phone.dataset.os==='iphone';
  const spare=H-P*zz;
  let y=spare>=top+bottom-1?spare/2:low?H-bottom-P*zz:top;
  if(f.at&&spare<0&&main.dataset.view!=='pristanek'){  /* the preview scrolls inside the phone instead */                        /* short phones: the target must never be outside the picture */
    const t=spot(f.at)[1]*zz, room=56;       /* 56 (guess): half a row plus the hand */
    y=Math.min(H-room-t,Math.max(room-t,y));
  }
  if(f.clear){                               /* the first screen: the phone goes up when the button would lie on what it shows. 12, 16 (guess) */
    const room=wide?16:parseFloat(getComputedStyle($('.ctabox')).bottom)+$('#start').offsetHeight+12;
    y=Math.min(y,H-room-(wide?P:f.clear)*zz);          /* wide: up it stays, the whole phone is in view */
    if(f.keep)y=Math.min(top,Math.max(y,20-f.keep*zz)); /* 20: the fade under the headline (CSS) */
  }
  phone.style.transform=`translateY(${y}px) scale(${zz})`;
}
function draw(){
  const f=FLOW[flow][i];
  phone.dataset.scene=f.scene;
  phone.classList.toggle('quick',goal>=0);phone.classList.toggle('rush',goal-f.s>1);phone.classList.toggle('drag',!!f.drag);phone.classList.toggle('pulling',!!f.pull);phone.classList.toggle('added',!!f.added);phone.classList.toggle('rolled',!!f.rolled);phone.classList.toggle('open',!!f.open);
  $$('[data-t]').forEach(e=>{e.classList.toggle('on',e.dataset.t===f.at||(!!f.found&&e.dataset.t==='add'));e.classList.toggle('press',e.dataset.t===f.at&&!!f.press)});
  place();
  hand.classList.toggle('show',!!f.at);
  if(f.at){const [x,y,dir]=spot(f.at);hand.style.transform=`translate(${x}px,${y}px) rotate(${dir===undefined?-52:dir}deg) scale(${f.press?.93:1})`}
  hand.classList.toggle('pressing',!!f.press);
  if(f.s!==undefined)words(f.s);
  if(calm.matches&&f.at==='deli'){$('#sentence').innerHTML=EN?'Then tap <strong>Share</strong>.':'Nato tapni <strong>Deli</strong>.';shown=-1} /* the second place of the first step has its own words, so that they are read out */
  if(calm.matches&&f.s!==undefined){const S=stops();$('#prev').disabled=i<=S[0];$('#next').disabled=i>=S[S.length-1]}
  place();
}
function words(s){
  if(s===shown)return;shown=s;const L=STEPS[flow];
  $('#sentence').innerHTML=L[s];$('#count').textContent=EN?`Step ${s+1} of ${L.length}`:`Korak ${s+1} od ${L.length}`;$('#seg').innerHTML=L.map((_,n)=>`<i class="${n<=s?'is':''}"></i>`).join('');
  $('#prev').disabled=s===0;$('#next').disabled=s===L.length-1;
}
const first=s=>FLOW[flow].findIndex(f=>f.s===s), last=s=>FLOW[flow].reduce((n,f,k)=>f.s===s?k:n,-1);
function tick(){
  clearTimeout(timer);draw();
  if(!playing)return;
  timer=setTimeout(()=>{
    const s=FLOW[flow][i].s, done=s!==undefined&&i===last(s);
    if(done&&goal>s){i=first(s+1);if(goal===s+1)goal=-1}           /* the press was shown: go where she asked */
    else if(done&&only===s)i=first(s);                              /* the chosen step once more */
    else i=(i+1)%FLOW[flow].length;
    tick()},goal>=0?FLOW[flow][i].q*(goal-FLOW[flow][i].s>1?.55:1):FLOW[flow][i].ms); /* .55 (guess): several quick taps */
}
/* Without movement: only the moments that show where to press. Naslednji and Prejšnji go from one to the next. */
const stops=()=>FLOW[flow].map((f,k)=>f.at&&!f.press?k:-1).filter(k=>k>=0);
function setPlaying(p){playing=p;$('#stop').textContent=p?t('Ustavi'):t('Predvajaj')}
function run(name){
  clearTimeout(timer);flow=name;i=0;shown=-1;only=goal=-1;
  if(calm.matches&&STEPS[name])i=stops()[0];
  setPlaying(!calm.matches);
  tick();
}
/* Naslednji: the press of this step is always shown first, quickly, then what it changes. Prejšnji: the screen goes back, and that step plays again. */
function move(by){
  $('#sentence').setAttribute('aria-live','polite');
  const s=FLOW[flow][i].s, n=STEPS[flow].length, to=Math.max(0,Math.min(n-1,(goal>=0?goal:s)+by));
  if(calm.matches){
    const S=stops(), on=by>0?S.filter(k=>k>i)[0]:S.filter(k=>k<i).pop();
    if(on!==undefined)i=on;
    only=goal=-1;setPlaying(false);tick();return}
  only=to;
  setPlaying(true);
  if(to>s){goal=to;if(i===last(s)){i=first(s+1);if(goal===s+1)goal=-1}else if(i===first(s))i++;tick()}
  else{goal=-1;i=first(to);tick()}
}
$('#next').onclick=()=>move(1);
$('#prev').onclick=()=>move(-1);
$('#stop').onclick=()=>{
  if(playing){clearTimeout(timer);goal=-1;setPlaying(false)}
  else{$('#sentence').removeAttribute('aria-live');only=-1;setPlaying(true);tick()}
};
$('#nolines').onclick=()=>{$('#foot').hidden=true;$('#help').hidden=false;$('#help').focus()};
if(ELSEWHERE)$('#turnback').parentNode.after($('#help')); /* not in Safari: where to open it is the first thing to read */

const VIEW=new Map([['iphone','demo'],['android','demo'],['iphone-ti','turn'],['android-ti','turn'],['koncano','koncano']]);
function show(first){
  const [name,sub]=(location.hash.slice(1)||'pristanek').split('/');
  const view=VIEW.get(name)||'pristanek';
  if(name.startsWith('android'))os='android';else if(name.startsWith('iphone'))os='iphone';
  else if(first)os=ANDROID?'android':'iphone';
  main.dataset.view=view;main.dataset.os=phone.dataset.os=os;
  $$('[data-for]').forEach(e=>e.hidden=e.dataset.for!==view);
  $$('[data-os-only]').forEach(e=>e.hidden=e.dataset.osOnly!==os);
  $('#help').hidden=true;
  const lost=ELSEWHERE&&os==='iphone';
  if(view==='turn'&&lost){$('#foot').hidden=true;$('#help').hidden=false}
  $('#start').href=lost?'#iphone-ti':'#'+os;$('#try').href=`#${os}-ti`;$('#turnback').href=lost?'#pristanek':'#'+os;$('#doneback').href=`#${os}-ti`;
  $('#list').innerHTML=STEPS[os].map(t=>`<li><span>${t}</span></li>`).join('');
  if(calm.matches)$('#sentence').setAttribute('aria-live','polite');else $('#sentence').removeAttribute('aria-live');
  scrollTo(0,0);
  if(view==='demo')run(os);
  else if(view==='turn'){flow=os;shown=-1;only=goal=-1;clearTimeout(timer);i=1;setPlaying(false);tick()}
  else run(view);
  if(!first)(view==='turn'&&lost?$('#help'):$(`[data-for=${view}] :is(h1,h2)`)).focus({preventScroll:true});
}
/* Nazaj goes back like the phone's own Back. So that one leaves the page afterwards and does not lead into the guide again. */
const plain=h=>h==='#pristanek'?'':h, trail=[plain(location.hash)];
let swapped=false;
addEventListener('hashchange',()=>{
  const h=plain(location.hash);
  if(swapped){swapped=false;trail.pop()}
  if(trail[trail.length-2]===h)trail.pop();else trail.push(h);
  show()});
$$('.nav a').forEach(a=>a.addEventListener('click',e=>{
  e.preventDefault();
  if(trail.length>1)history.back(); /* where she came from; the link is only for somebody who opened this screen straight away */
  else if(a.hash!==location.hash){swapped=true;location.replace(a.hash)}}));
addEventListener('resize',draw);
/* no movement while the first picture is being set */
phone.style.transition='none';show(true);requestAnimationFrame(()=>requestAnimationFrame(()=>phone.style.transition=''));
/* Pictures of the later moments, and the saved copy for no signal, come after the first screen. */
addEventListener('load',()=>{
  $$('img[data-src]').forEach(e=>{e.src=e.dataset.src});
  const sw=document.createElement('script');sw.src='sw-register.js';document.body.append(sw);
});

/* ---- Android: one press installs. The browser hands us its own install question (index.html keeps it); without it the guide shows the way. ---- */
/* Chrome itself, not a page inside another app (the same rule as in install.js). */
function realChrome(){
  if(/;\s*wv\b|Version\/4\.0/.test(UA)||/SamsungBrowser|EdgA\/|Edg\/|OPR\/|UCBrowser|YaBrowser|DuckDuckGo|GSA\/|Instagram|FBAN|FBAV|FB_IAB|Line\/|Twitter|Snapchat|MicroMessenger|MiuiBrowser|Silk\//.test(UA))return false;
  return /Chrome\/\d/.test(UA)&&!/^android-app:\/\/com\.google\.android\.gm\b/i.test(document.referrer||'');
}
function install(e){
  if(!ANDROID)return;                       /* the iPhone has no such question: the link opens the guide */
  const ask=window.__kdInstallPrompt, next=e.currentTarget.id==='try'?'#android-ti':'#android';
  if(ask){
    e.preventDefault();window.__kdInstallPrompt=null;
    const guide=()=>{location.hash=next};
    try{const p=ask.prompt();if(p&&p.then)p.then(null,guide)}catch(err){guide()}
  }else if(!realChrome()&&e.currentTarget.id==='start'){
    e.preventDefault();                     /* a page inside Gmail or another app cannot install: the same page in Chrome. Without Chrome she comes back to #android, and there the guide goes on. */
    location.href='intent://kindeals.vercel.app/#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=https%3A%2F%2Fkindeals.vercel.app%2F%23android;end';
  }
}
$('#start').addEventListener('click',install);
$('#try').addEventListener('click',install);
addEventListener('appinstalled',()=>{window.__kdInstallPrompt=null;location.hash='#koncano'});
