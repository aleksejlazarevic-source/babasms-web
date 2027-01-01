/* week-plan.js: a week of meals from whole packs, for one or two shopping days, and as healthy as she asks. No page in here.
   Asked for on 31 Dec 2026: "how many times do you plan to shop a week", "how healthy or like what's your nutritional target", "how good the whole week is". */
(function(root){'use strict';
var LESS=.85;     /* (guess) one pack may be up to 15 % short of one dish */
var LESSMANY=.96; /* (guess) but only 4 % short when several dishes share it: the last one must not run out */
var KEEPMAX=20000; /* (tested 31 Dec 2026): results kept in memory; without a limit twelve runs filled 30 GB */
var SHOP=200;     /* cents (guess): one more shop on one shopping day has to be worth this much */
var MAXSHOPS=3;   /* (guess) shops on one shopping day */
var MISSING=5000; /* cents (guess): a dish whose food nobody sells that day does not belong in the week */
var FREEZE=80;    /* cents (guess): meat that has to be frozen and thawed is less nice than fresh */
var WASTE=.5;     /* (guess) share of the price of fresh food that is left and will not keep */
var NEXTDAY=250;  /* cents (guess): the same kind of food two days in a row */
var TWICE=2500;   /* cents (guess): the same dish twice in a week */
var AGAIN=150;    /* cents (guess): the same breakfast or snack two days in a row; three in a row cost it twice */
var REST=3;       /* (guess) evenings a week when she eats the rest of the lunch */
var SMALL=3000;   /* cents (guess): a pot or a whole chicken that is too much for so few people */
var SAMEDAY=900;   /* cents (guess): beans for breakfast and beans for lunch; also eggs, pasta, cabbage */
var MAIN={befizol:'b',rjfizol:'b',befizolsuh:'b',cicerika:'b',cicerikasuha:'b',leca:'b',jajca:'e',spageti:'p',testenine:'p',lazanja:'p',zelje:'c',kislozelje:'c',zeljesarma:'c'},FROM={b:35,e:1.2,p:40,c:100}; /* from this much for one person on it is what the dish is about (guess) */
var OTHER=2500;   /* cents (guess): a dish of the week she has just seen, when she asks for another one */
var STALE=12;     /* cents (guess) for every day that vegetables, bread, milk or meat wait at home: with two shopping days the second half is bought fresh */
var SHORT=60,OVER=2;           /* cents for a gram below, above the protein goal (guess) */
var ENERGY=[1700,2400],KCAL=1; /* kcal a day for one adult, and cents for each kcal outside (guess; 2000 is the reference intake, EU 1169/2011) */
/* How healthy, counted over the whole week. green: vegetables and fruit in g a day (WHO: at least 400; 5 more, so that rounding never falls below), lunch: vegetables in g at one lunch when only lunches are planned,
   fish: dishes a week (NIJZ, 12 korakov: at least twice), red: g of raw red meat a week (WCRF: at most 350 to 500 g cooked, 500 g is about 700 raw), cured: dishes with sausage or smoked meat (WCRF: very little, if any),
   sweet: sweet main dishes, sat: saturated fat as a share of energy (WHO: under 10 %), force: how much money it may cost to keep to it (guess). The numbers without a source are (guess). */
var LEVEL=[
 {force:0},
 {green:305,lunch:155,fish:1,red:900,cured:2,sweet:1,sat:.14,force:1},
 {green:405,lunch:205,fish:2,red:700,cured:0,sweet:1,sat:.098,force:2},
 {green:500,lunch:245,fish:3,red:350,cured:0,sweet:0,sat:.095,force:4}];
var D=86400000,day=function(s){return Date.parse(s+'T00:00:00Z')/D};
var SLOTS={dan:['zajtrk','kosilo','vecerja','malica'],kosila:['kosilo']};

/* ctx: {foods:{k:{keep:[days,open],freeze}}, offers:{k:[{s,n,c,size,w,from,to,reg}]}, meals:{id:{slots,need:[[food,amount]],tag,nut,and more}}, days:[iso], trips:[iso]} */
function make(ctx){
 var F=ctx.foods,O=ctx.offers,X=ctx.meals,days=ctx.days.map(day),trips=ctx.trips.map(day),shops=[],sets=[],memo=Object.create(null),kept=0;
 Object.keys(O).forEach(function(k){O[k].forEach(function(o){if(shops.indexOf(o.s)<0)shops.push(o.s);o.a=o.from?day(o.from):0;o.b=o.to?day(o.to):1e9})});
 if(shops.length>8)throw new Error('more shops than bits');for(var m=1;m<1<<shops.length;m++){var c=0;for(var i=0;i<shops.length;i++)if(m>>i&1)c++;if(c<=MAXSHOPS)sets.push(m)}
 var bit=function(o){return 1<<shops.indexOf(o.s)},N=sets.length;
 var ofSlot=function(slot){return Object.keys(X).filter(function(id){return X[id].slots.indexOf(slot)>=0})};

 /* these uses of one food, bought on shopping day t in the shops of this set: the cheapest way. An open pack keeps only so long, then a new one is needed. */
 function buy(food,uses,t,set){var keep=F[food].keep,best=null;if(!uses.length)return{c:0,f:0,o:0,L:[]};
  var old=keep[0]>14?0:uses.reduce(function(a,u){return a+Math.max(0,u.day-trips[t])},0);
  var cold=[],i;for(i=0;i<uses.length;i++){if(uses[i].day<trips[t])return null;if(uses[i].day-trips[t]>keep[0]){if(!F[food].freeze)return null;cold.push(uses[i])}}
  var G=[[uses[0]]];for(i=1;i<uses.length;i++){var g=G[G.length-1];if(keep[1]&&uses[i].day-g[0].day>keep[1])G.push([uses[i]]);else g.push(uses[i])}
  O[food].forEach(function(o){if(!(set&bit(o))||o.a>trips[t]||o.b<trips[t])return;var cost=0,q=0,need=0;
   if(o.w){need=uses.reduce(function(a,u){return a+u.a},0);cost=Math.round(o.c*need/1000)}
   else G.forEach(function(g){var n=g.reduce(function(a,u){return a+u.a},0),k=Math.max(1,Math.ceil(n*(g.length>1?LESSMANY:LESS)/o.size-1e-9));q+=k;need+=n;cost+=k*o.c});
   if(!best||cost<best.c)best={c:cost,f:cold.length,o:old,L:[{food:food,cold:cold,o:o,t:t,q:q,need:need,cost:cost,uses:uses,left:o.w?0:Math.max(0,q*o.size-need)}]}});return best}
 /* one food, all its uses: for every set of shops the best split over the shopping days */
 function food(k,uses){var key=k+uses.map(function(u){return'|'+u.i+':'+u.a}).join('');if(memo[key])return memo[key];if(++kept>KEEPMAX){memo=Object.create(null);kept=0}
  var r={c:new Float64Array(N),w:new Float64Array(N),v:[new Uint8Array(N),new Uint8Array(N)],miss:new Uint8Array(N),L:[]};
  sets.forEach(function(set,s){var best=null;
   for(var n=uses.length;n>=0;n--){if(trips.length<2&&n<uses.length)break;var a=buy(k,uses.slice(0,n),0,set),b=a&&(n<uses.length?buy(k,uses.slice(n),1,set):{c:0,f:0,o:0,L:[]});if(!a||!b)continue;
    var x={c:a.c+b.c,f:FREEZE*(a.f+b.f)+STALE*(a.o+b.o),L:a.L.concat(b.L)};if(!best||x.c+x.f<best.c+best.f)best=x}
   if(!best){r.miss[s]=1;r.L.push(null);return}
   var w=best.f;best.L.forEach(function(l){r.v[l.t][s]|=bit(l.o);if(l.left&&F[k].keep[0]<=14)w+=l.o.c*l.left/l.o.size*WASTE});r.c[s]=best.c;r.w[s]=w;r.L.push(best.L)});
  return memo[key]=r}

 /* a week w: for every day {zajtrk,kosilo,vecerja,malica}: the id of a dish; vecerja may be '=' : the rest of the lunch */
 function mealsOf(w,o){var L=[];w.forEach(function(d,i){SLOTS[o.what].forEach(function(slot){if(slot==='vecerja'&&d[slot]==='=')return;L.push({i:i,slot:slot,id:d[slot],portions:o.n*(slot==='kosilo'&&d.vecerja==='='?2:1)})})});return L}
 /* a food that does not keep until that day (green salad) gives way to one that does (cabbage): late: [food, times the amount] */
 var lastTrip=function(i){var t=trips[0];trips.forEach(function(x){if(x<=days[i])t=x});return t};
 function needOf(id,i){return X[id].need.map(function(x){var l=F[x[0]].late;return l&&days[i]-lastTrip(i)>F[x[0]].keep[0]?[l[0],x[1]*l[1],x[0]]:x})}
 function usesOf(L,only){var U=Object.create(null);L.forEach(function(m){needOf(m.id,m.i).forEach(function(x){if(only&&!only[x[0]])return;var a=x[1]*m.portions;(U[x[0]]=U[x[0]]||[]).push({day:days[m.i],i:m.i,id:m.id,slot:m.slot,a:F[x[0]].pcs?Math.ceil(a-1e-9):Math.round(a)})})});return U}
 function price(R){var K=Object.keys(R),best=null,B=function(x){for(var n=0;x;x>>=1)n+=x&1;return n};
  for(var s=0;s<N;s++){var c=0,w=0,miss=0,v0=0,v1=0;for(var j=0;j<K.length;j++){var r=R[K[j]];c+=r.c[s];w+=r.w[s];miss+=r.miss[s];v0|=r.v[0][s];v1|=r.v[1][s]}
   var visits=B(v0)+B(v1),score=c+w+SHOP*visits+MISSING*miss;if(!best||score<best.score-1e-6)best={score:score,cost:c,visits:visits,miss:miss,s:s}}
  return best}
 function results(w,o,old,only){var U=usesOf(mealsOf(w,o),only),R=Object.create(null);if(old)Object.keys(old).forEach(function(k){if(!only[k])R[k]=old[k]});Object.keys(U).forEach(function(k){R[k]=food(k,U[k])});return R}

 /* what the whole week gives one person */
 function week(w,o){var T={kcal:0,protein:0,sat:0,fibre:0,veg:0,fruit:0,red:0,fish:0,cured:0,sweet:0,meatless:0},seen=Object.create(null);
  w.forEach(function(d){SLOTS[o.what].forEach(function(slot){var id=d[slot]==='='?d.kosilo:d[slot],x=X[id],n=x.nut;['kcal','protein','sat','fibre','veg','fruit','red'].forEach(function(k){T[k]+=n[k]});
   if(slot==='kosilo'||(slot==='vecerja'&&d[slot]!=='=')){T.fish+=x.fish?1:0;T.cured+=x.cured?1:0;T.sweet+=x.sweet?1:0;if(slot==='kosilo'&&!x.meat&&!x.fish)T.meatless++}})});
  return T}
 function unhealthy(w,o){var L=LEVEL[o.level||0];if(!L.force)return 0;var T=week(w,o),n=w.length,p=0,up=function(x){return x>0?x:0};
  if(o.what==='dan'){p+=up(L.green-(T.veg+T.fruit)/n)*3;p+=up(T.sat*9/T.kcal-L.sat)*60000}
  else p+=up(L.lunch-T.veg/n)*60;
  if(o.floor){var B=o.floor;p+=up((o.what==='dan'?B.veg+B.fruit-T.veg-T.fruit:B.veg-T.veg)/n)*200+up(B.fish-T.fish)*1500+up(T.cured-B.cured)*1500+up(T.red-B.red)*4+up(T.sat*9/T.kcal-B.sat*9/B.kcal)*60000} /* never less healthy than the step before: floor is the sum of that week (catch-up thread, 31 Dec 2026) */
  p+=up(L.fish-T.fish)*700+up(T.red-L.red*(o.what==='dan'?1:.8))*8+up(T.cured-L.cured)*1500+up(T.sweet-L.sweet)*300;return p*L.force*(.5+o.n/2)} /* food for six costs more, so the wish has to weigh more too (guess) */
 /* what a dish is mainly made of, as letters */
 function mains(id){var x=X[id];if(x.mains===undefined){var t='';x.need.forEach(function(n){var m=MAIN[n[0]];if(m&&n[1]>=FROM[m]&&t.indexOf(m)<0)t+=m});x.mains=t}return x.mains}
 function twice(d,o){var seen='',n=0;SLOTS[o.what].forEach(function(s){if(d[s]==='=')return;var m=mains(d[s]);for(var i=0;i<m.length;i++)if(seen.indexOf(m[i])>=0)n++;seen+=m});return n}
 function dull(w,o){var p=0,had=Object.create(null),rest=0;
  w.forEach(function(d,i){var y=i&&w[i-1],a=X[d.kosilo],b=y&&X[y.kosilo];if(b&&a.tag===b.tag)p+=NEXTDAY;had[d.kosilo]=(had[d.kosilo]||0)+1;
   if((a.people||1)>o.n*(d.vecerja==='='?2:1))p+=SMALL;
   if(o.avoid&&o.avoid.indexOf(d.kosilo)>=0)p+=OTHER;
   if(o.what!=='dan')return;
   p+=twice(d,o)*SAMEDAY;
   if(d.vecerja==='='){rest++}else{had[d.vecerja]=(had[d.vecerja]||0)+1;if(X[d.vecerja].tag===a.tag)p+=NEXTDAY}
   if(y&&y.zajtrk===d.zajtrk)p+=AGAIN*(i>1&&w[i-2].zajtrk===d.zajtrk?2:1);if(y&&y.malica===d.malica)p+=AGAIN*(i>1&&w[i-2].malica===d.malica?2:1);
   var g=dayOf(d,o);p+=(g.kcal<ENERGY[0]?ENERGY[0]-g.kcal:g.kcal>ENERGY[1]?g.kcal-ENERGY[1]:0)*KCAL;if(o.goal){var x=g.protein-o.goal;p+=x<0?-x*SHORT:x*OVER}});
  Object.keys(had).forEach(function(k){p+=(had[k]-1)*TWICE});p+=Math.max(0,rest-REST)*400;return p}
 function dayOf(d,o){var t={kcal:0,protein:0,veg:0,fruit:0};SLOTS[o.what].forEach(function(slot){var n=X[d[slot]==='='?d.kosilo:d[slot]].nut;t.kcal+=n.kcal;t.protein+=n.protein;t.veg+=n.veg;t.fruit+=n.fruit});return t}

 function look(w,o,old,only){var R=results(w,o,old,only),b=price(R),x={week:w,cost:b.cost,visits:b.visits,R:R,s:b.s,score:b.score+unhealthy(w,o)+dull(w,o)};return x}
 /* the same with the shopping written out */
 function full(x,o){var items=[],miss=[];Object.keys(x.R).forEach(function(k){var L=x.R[k].L[x.s];if(L)items=items.concat(L);else miss.push(k)});
  return{week:x.week,cost:x.cost,visits:x.visits,score:x.score,items:items,miss:miss,sum:week(x.week,o)}}
 /* dishes she can cook for this many (nobody buys half a chicken) */
 function fits(id,o,slot){var x=X[id],p=o.n*(slot==='kosilo'&&o.what==='dan'&&x.keeps?2:1);return(x.people||1)<=p}
 function choices(slot,d,o){var L=ofSlot(slot).filter(function(id){return fits(id,o,slot)});if(slot==='vecerja'&&X[d.kosilo].keeps)L=L.concat('=');return L}
 function change(w,i,slot,id){return w.map(function(d,j){if(j!==i)return d;var e={};for(var k in d)e[k]=d[k];e[slot]=id;if(slot==='kosilo'&&e.vecerja==='='&&!X[id].keeps)e.vecerja=ofSlot('vecerja')[i%ofSlot('vecerja').length];return e})}
 function touched(a,b,o){var t=Object.create(null);SLOTS[o.what].forEach(function(s){[a[s],b[s]].forEach(function(id){if(id!=='=')X[id].need.forEach(function(x){t[x[0]]=1;if(F[x[0]].late)t[F[x[0]].late[0]]=1})})});return t}
 /* change one meal, or trade two days, as long as the week gets better; from several starts */
 function best(o){var S=SLOTS[o.what],top=null;
  for(var n=o.also?-1:0;n<(o.from?1:o.starts||4);n++){var P={};S.forEach(function(s){P[s]=ofSlot(s).filter(function(id){return fits(id,o,s)})});
   var cur=look(n<0?o.also:o.from||days.map(function(_,i){var d={};S.forEach(function(s,k){d[s]=P[s][(n*7+i*(n%2?5:1)+k)%P[s].length]});return d}),o);
   /* meal by meal: the best dish for this one meal, then the next; until a whole round changes nothing. (tested 31 Dec 2026: five times as fast as looking for the best change of the whole week, same or better weeks) */
   for(var turn=0,moved=true;moved&&turn<30;turn++){moved=false; /* 30 (guess): it always stopped before 12 */
    for(var i=0;i<days.length;i++)for(var q=0;q<S.length;q++){var s1=S[q],d1=cur.week[i],next=null;choices(s1,d1,o).forEach(function(id){if(id===d1[s1])return;var w=change(cur.week,i,s1,id),l=look(w,o,cur.R,touched(d1,w[i],o));if(l.score<(next||cur).score-1e-6)next=l});if(next){cur=next;moved=true}}
    for(i=0;i<days.length;i++)for(var j=i+1;j<days.length;j++)for(q=0;q<S.length;q++){s1=S[q];var a1=cur.week[i],b1=cur.week[j];if(a1[s1]===b1[s1]||s1==='kosilo'&&X[a1.kosilo].keeps!==X[b1.kosilo].keeps||s1==='vecerja'&&(a1[s1]==='='||b1[s1]==='='))continue;
     var w2=change(change(cur.week,i,s1,b1[s1]),j,s1,a1[s1]),t1=touched(a1,w2[i],o),t2=touched(b1,w2[j],o);for(var k1 in t2)t1[k1]=1;var l2=look(w2,o,cur.R,t1);if(l2.score<cur.score-1e-6){cur=l2;moved=true}}}
   if(!top||cur.score<top.score)top=cur}
  return full(top,o)}
 /* every other dish for this meal, with what the whole week costs then; the best for the week first */
 function others(w,i,slot,o){var now=w[i];return choices(slot,now,o).filter(function(id){return id!==now[slot]&&(id==='='||!w.some(function(d){return d[slot]===id&&slot!=='zajtrk'&&slot!=='malica'}))})
  .map(function(id){var l=look(change(w,i,slot,id),o),f=full(l,o);f.id=id;return f}).filter(function(f){return!f.miss.length}).sort(function(a,b){return a.score-b.score})}
 return{needOf:needOf,best:best,look:function(w,o){return full(look(w,o),o)},others:others,change:change,dayOf:dayOf,twice:twice,mealsOf:mealsOf,level:LEVEL,slots:SLOTS}}
root.WeekPlan={make:make,level:LEVEL};if(typeof module!=='undefined'&&module.exports)module.exports=root.WeekPlan;
})(typeof window!=='undefined'?window:globalThis);
