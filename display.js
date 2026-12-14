'use strict';
const $=id=>document.getElementById(id);
const root=document.documentElement;
const formats=[0,1,2].map(d=>new Intl.NumberFormat('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}));
const fmt=(v,d=0)=>formats[d].format(v);
const pc=(v,n=1)=>(100*v).toFixed(n)+'%';
const set=(el,v)=>{if(typeof el==='string')el=$(el);if(el.textContent!==v)el.textContent=v};
const quiet=matchMedia('(prefers-reduced-motion: reduce)').matches;
const buttons=sel=>Array.from(document.querySelectorAll(sel));
const plot=$('plot'),historyPlot=$('history'),TICK=.1,LEAD=50;
let box,layoutDirty=true,lastLock=false,lastBar=null;
const sizes=new WeakMap();
let C,FONT,step=1000,tab='tape',mode='Glass',tour=false,tourAt=0,scene=0,lastRibbon=0;
function colors(){
 const style=getComputedStyle(root);C={};
 for(const name of ['up','dn','hi','fg','dim','paper','rim'])C[name]=style.getPropertyValue('--'+name).trim();
 C.down=C.dn;C.accent=C.hi;FONT='11px Plex, monospace';
}
function fit(a){
 const cached=sizes.get(a);
 if(cached)return cached;
 const d=Math.min(devicePixelRatio||1,2),w=a.clientWidth,h=a.clientHeight;
 if(a.width!==Math.round(w*d)||a.height!==Math.round(h*d)){a.width=Math.round(w*d);a.height=Math.round(h*d)}
 const ctx=a.getContext('2d');ctx.setTransform(d,0,0,d,0,0);const info={w,h,ctx,dpr:d};sizes.set(a,info);return info;
}
const inputRows=[
 ['Spread',10,' USDT',1],['Book balance',1,'%',0],['Midpoint gap',20,' USDT',2],
 ['Flow · 100ms',1,'%',0],['Flow · 1s',1,'%',0],['Flow · 5s',1,'%',0],
 ['Move · 100ms',2,' bp',1],['Move · 1s',2,' bp',1],['Move · 5s',2,' bp',1],
 ['Trades · 1s',1,'',0],['Trade age',1,' ms',0]
].map(([name,divisor,unit,precision])=>{
 const row=document.createElement('div'),title=document.createElement('span');
 const chart=document.createElement('canvas'),value=document.createElement('span');
 row.className='row';title.textContent=name;value.textContent='—';
 chart.setAttribute('aria-hidden','true');row.append(title,chart,value);$('signals').append(row);
 return {chart,value,divisor,unit,precision};
});
const readings=[];
let inputsDirty=true;
function updateInputs(packet){
 const v=packet.inputs,t=packet.sampledAt;
 if(!Number.isFinite(t)||!Array.isArray(v)||v.length!==inputRows.length||
    !v.every(Number.isSafeInteger)||t<= (readings.at(-1)?.t||0))return;
 readings.push({t,v});
 while(readings.length>65 || readings[0].t<t-30000)readings.shift();
 inputsDirty=true;
}
function paintInputs(){
 const end=readings.at(-1)?.t;
 for(const [i,{chart,value,divisor,unit,precision}] of inputRows.entries()){
  const {ctx,w,h}=fit(chart);
  ctx.clearRect(0,0,w,h);
  if(!end){set(value,'—');continue}
  const last=readings.at(-1).v[i];
  set(value,i===10&&last>=10000?'≥10 s':fmt(last/divisor,precision)+unit);
  const vs=readings.map(r=>r.v[i]),lo=Math.min(0,...vs),hi=Math.max(0,...vs);
  const Y=v=>hi===lo?h/2:h-4-(h-8)*(v-lo)/(hi-lo);
  ctx.strokeStyle=C.rim;ctx.lineWidth=1;
  ctx.beginPath();ctx.moveTo(0,Y(0));ctx.lineTo(w,Y(0));ctx.stroke();
  ctx.strokeStyle=last>0?C.up:last<0?C.dn:C.hi;
  ctx.lineWidth=1.7;ctx.lineJoin='round';ctx.beginPath();
  let prior=0;
  for(const {t,v} of readings){
   const x=w-3-(end-t)*(w-6)/30000;
   if(t-prior>1300)ctx.moveTo(x,Y(v[i]));else ctx.lineTo(x,Y(v[i]));
   prior=t;
  }
  ctx.stroke();ctx.fillStyle=ctx.strokeStyle;
  ctx.beginPath();ctx.arc(w-3,Y(last),2.7,0,Math.PI*2);ctx.fill();
 }
 inputsDirty=false;
}
const resize=new ResizeObserver(entries=>{
 for(const item of entries){
  const a=item.target,prev=sizes.get(a);
  if(prev && (prev.w!==Math.round(item.contentRect.width)||prev.h!==Math.round(item.contentRect.height))){
   sizes.delete(a);layoutDirty=true;
  }
 }
});
const canvases=buttons('canvas:not(#ribbon)');
for(const a of canvases)resize.observe(a);
function invalidate(){
 for(const a of canvases)sizes.delete(a);
 layoutDirty=true;lastRibbon=0;
}
function ribbon(){
 if(mode!=='Glass')return;
 const a=$('ribbon'),d=Math.min(1,1050/innerWidth);
 if(a.width!==Math.round(innerWidth*d)||a.height!==Math.round(innerHeight*d)){a.width=Math.round(innerWidth*d);a.height=Math.round(innerHeight*d)}
 const ctx=a.getContext('2d'),w=a.width,h=a.height;
 ctx.clearRect(0,0,w,h);const g=ctx.createLinearGradient(w*.24,0,w,h*.72);
 ['#677afa00','#578fff36','#b3c6ff73','#9269ff40','#69eeff35'].forEach((s,i)=>g.addColorStop(i/4,s));
 ctx.strokeStyle=g;ctx.lineWidth=1;
 for(let j=0;j<56;j++){
  let u=j/55,z=u*1.2;
  ctx.beginPath();ctx.moveTo(-40,h*(.42+u*.27));ctx.bezierCurveTo(w*.53,h*(.74+.15*Math.cos(z)),w*(.53+.17*Math.sin(z)),h*(-.61+u*.66),w+50,h*(.49-u*.3+.13*Math.cos(z)));ctx.stroke();
 }
}
function drawDial(el,v,t,large=false){
 const {w,h,ctx}=fit(el);if(!w)return;
 const x=w/2,y=h/2,r=x*.925,k=v==null?C.dim:large?C.hi:v.up?C.up:C.dn,s=v==null?0:v.band==='High'?.88:.55;
 ctx.clearRect(0,0,w,h);
 if(!large && mode==='Glass'){
  ctx.save();ctx.beginPath();ctx.arc(x,y,r-4,0,Math.PI*2);ctx.clip();
  const grad=ctx.createLinearGradient(0,0,0,h);grad.addColorStop(0,k+'cf');grad.addColorStop(1,k+'47');
  ctx.fillStyle=grad;ctx.beginPath();ctx.moveTo(0,h);
  for(let i=0;i<=w;i+=2)ctx.lineTo(i,h*(1-s)+Math.sin(i*.075+t*.003)*3);ctx.lineTo(w,h);ctx.fill();
  const glass=ctx.createRadialGradient(.32*w,.16*h,0,x,y,r);
  glass.addColorStop(0,'#ffffff88');glass.addColorStop(.29,'#ffffff09');glass.addColorStop(.87,'#020b2740');glass.addColorStop(1,'#ffffff48');
  ctx.fillStyle=glass;ctx.fillRect(0,0,w,h);ctx.restore();
 }
 ctx.lineWidth=large?Math.max(5,w*.031):3;ctx.lineCap='round';
 function curve(amount,col){ctx.strokeStyle=col;ctx.beginPath();ctx.arc(x,y,r,-Math.PI/2,2*Math.PI*amount-Math.PI/2);ctx.stroke()}
 curve(1,C.rim);if(s>0)curve(s,k);
 if(large){ctx.strokeStyle=C.dim;ctx.lineWidth=1;ctx.globalAlpha=.6;ctx.beginPath();for(let i=0;i<100;i++){let b=i*Math.PI/50,d=r*.9,e=d-(i%10?3:8);ctx.moveTo(x+d*Math.cos(b),y+d*Math.sin(b));ctx.lineTo(x+e*Math.cos(b),y+e*Math.sin(b))}ctx.stroke();ctx.globalAlpha=1}
}
const view={lo:0,hi:0,vol:1,roll:null};
const easeUnit = v => {
 const u = Math.min(1,Math.max(0,v));
 return u*u*(3-2*u);
};
function clearRoll(){
 view.roll=null;
 historyPlot.style.transform='';
}
  const drawChart = (t, now=performance.now()) => {
    const cur = candles.cur;
    if (!cur || !box.w) return;
    const {ctx,w,h} = box;
    ctx.setTransform(box.dpr, 0, 0, box.dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    const padR = cur.c >= 100000 ? 83 : 74, top = 16, flowH = 44, priceH = h - top - flowH - 46, flowMid = top + priceH + 22 + flowH / 2;
    const pw = w - padR, ghostW = w < 450 ? 26 : 34, dataW = pw - ghostW;
    const n = Math.max(14, Math.min(75, Math.floor(dataW / 15), Math.max(16, candles.list.length + 4))), slot = dataW / n, bw = Math.max(3, slot * .62);
    const startAt = Math.max(0, candles.list.length - (n - 1));
    const total = candles.list.length - startAt + 1, start = n - total;
    // Keep the preview lane separate from observed bars, price scaling and volume.
    const X = i => (start + i + .5) * slot;

    // Only a consecutive server-confirmed call can carry over from the preview.
    const roll = view.roll;
    const u = roll ? Math.max(0,(now-roll.start)/roll.duration) : 1;
    if (roll && u >= 1) clearRoll();
    const sliding = u < 1;
    const travel = sliding ? 1 - easeUnit(u/.91) : 0;
    const laneX = dataW + ghostW / 2, openX = X(total-1);
    const shift = (laneX-openX)*travel;
    if (sliding) historyPlot.style.transform='translate3d('+(slot*travel)+'px,0,0)';

    let lo = Infinity, hi = -Infinity, vol = 1e-9, body = 0;
    for (let i = 0; i < total; i++) {
      const c = i === total - 1 ? cur : candles.list[startAt+i]; if (c.l < lo) lo = c.l; if (c.h > hi) hi = c.h; vol = Math.max(vol, c.buy, c.sell);
      if (c !== cur) body += Math.abs(c.c - c.o);
    }
    body = Math.max(body / Math.max(1, total-1), TICK * 2);
    lo -= body; hi += body;
    const pad = Math.max((hi - lo) * .16, TICK * 3); lo -= pad; hi += pad;
    if (!view.hi || quiet) { view.lo = lo; view.hi = hi; view.vol = vol; }
    else { view.lo = Math.min(lo,view.lo+(lo-view.lo)*.25);view.hi=Math.max(hi,view.hi+(hi-view.hi)*.25); view.vol = Math.max(vol,view.vol+(vol-view.vol)*.25); }
    view.settling = Math.abs(lo - view.lo) + Math.abs(hi - view.hi) > (hi - lo) * .004;
    // Stop redrawing closed bars when scale animation has visually settled.
    if (!view.settling) { view.lo=lo; view.hi=hi; }
    if (Math.abs(view.vol-vol)<vol*.004) view.vol=vol;
    const Y = v => top + (view.hi - v) / (view.hi - view.lo) * priceH, tagY = Y(cur.c);

    ctx.font = FONT; ctx.textBaseline = 'middle'; ctx.lineWidth = 1;
    ctx.strokeStyle = C.dim; ctx.fillStyle = C.dim;
    for (let k = 0; k <= 2; k++) {
      const v = view.hi - (view.hi - view.lo) * (.08 + .42 * k), yy = Math.round(Y(v)) + .5;
      ctx.globalAlpha = .2; ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(pw, yy); ctx.stroke();
      ctx.globalAlpha = 1; if (Math.abs(yy - tagY) > 17) ctx.fillText(fmt(v, 1), pw + 8, yy);
    }
    ctx.globalAlpha = .28; ctx.beginPath(); ctx.moveTo(0, Math.round(flowMid) + .5); ctx.lineTo(pw, Math.round(flowMid) + .5); ctx.stroke(); ctx.globalAlpha = 1;
    if(total === n) ctx.fillText(Math.round((n - 1) * step / 1000) + ' s ago', 0, h - 7);

    // the forming candle's slot: time sweeping across it, and the lock point near its right edge
    const slotL = (n - 1) * slot + shift, frac = Math.max(0, Math.min(1, (t - cur.t0) / step)), lockW = Math.max(2, slot * LEAD / step);
    ctx.fillStyle = C.fg; ctx.globalAlpha = .07; ctx.fillRect(slotL, top - 6, slot * frac, priceH + 12);
    ctx.fillStyle = C.accent; ctx.globalAlpha = candles.nextLocked ? .95 : .5; ctx.fillRect(slotL + slot - lockW, top - 6, lockW, priceH + 12);
    ctx.globalAlpha = 1;

    const arrow = (ctx,x, y, up, strength, size, opacity = 1) => {
      ctx.fillStyle = up ? C.up : C.down; ctx.globalAlpha = opacity * Math.max(.14, .35 + .65 * strength);
      ctx.beginPath();
      if (up) { ctx.moveTo(x, y - size); ctx.lineTo(x + size, y + size * .8); ctx.lineTo(x - size, y + size * .8); }
      else { ctx.moveTo(x, y + size); ctx.lineTo(x + size, y - size * .8); ctx.lineTo(x - size, y - size * .8); }
      ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
    };
    const sz = Math.max(3, Math.min(4.5, slot * .3));
    function bar(ctx,c,i) {
      const x = X(i), up = c.c >= c.o, col = c.c === c.o ? C.dim : up ? C.up : C.down;
      const yo = Y(c.o), yc = Y(c.c), yt = Math.min(yo, yc), bh = Math.max(1.5, Math.abs(yc - yo));
      ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x, Y(c.h)); ctx.lineTo(x, Y(c.l)); ctx.stroke();
      ctx.fillStyle = col;
      if (!c.done) { ctx.globalAlpha = .22; ctx.beginPath(); ctx.roundRect(x - bw / 2 - 3, yt - 3, bw + 6, bh + 6, 4); ctx.fill(); ctx.globalAlpha = 1; }   // glow without a blur
      ctx.beginPath(); ctx.roundRect(x - bw / 2, yt, bw, bh, Math.min(2.5, bh / 2)); ctx.fill();
      if (c.call && !(sliding && c === cur)) { arrow(ctx,x, Y(c.l) + 11, c.call.up, c.verdict === 'flat' ? -.55 : (c.call.band==='High'?1:.45), c.verdict === 'flat' ? sz * .7 : sz); }
      if (c.verdict === 'right') {
        const y = Y(c.h) - 10;
        ctx.fillStyle = C.accent; ctx.globalAlpha = .3; ctx.beginPath(); ctx.arc(x, y, sz + 2.5, 0, 7); ctx.fill();
        ctx.globalAlpha = 1; ctx.beginPath(); ctx.arc(x, y, sz - .5, 0, 7); ctx.fill();
      } else if (c.verdict === 'wrong') {
        const y = Y(c.h) - 10, r = sz - .5;
        ctx.strokeStyle = C.dim; ctx.lineWidth = 1.5; ctx.beginPath();
        ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y + r); ctx.moveTo(x + r, y - r); ctx.lineTo(x - r, y + r); ctx.stroke();
      }
      const unit = (flowH / 2 - 2) / view.vol, fw = Math.max(2, bw - 1);
      if (c.buy) { ctx.fillStyle = C.up; ctx.beginPath(); ctx.roundRect(x - fw / 2, flowMid - 1 - Math.min(flowH / 2, c.buy * unit), fw, Math.min(flowH / 2, c.buy * unit), 1.5); ctx.fill(); }
      if (c.sell) { ctx.fillStyle = C.down; ctx.beginPath(); ctx.roundRect(x - fw / 2, flowMid + 1, fw, Math.min(flowH / 2, c.sell * unit), 1.5); ctx.fill(); }
    }
    // Historical candles change only on a new bar, a rescale or a style/size change.
    const key=view.history;
    if (!key || key.bar!==cur || key.lo!==view.lo || key.hi!==view.hi || key.vol!==view.vol || key.style!==C || key.box!==box) {
      const past=fit(historyPlot).ctx;
      past.clearRect(0,0,w,h);
      for(let i=0; i<total-1; i++)bar(past,candles.list[startAt+i],i);
      view.history={bar:cur,lo:view.lo,hi:view.hi,vol:view.vol,style:C,box};
    }
    if (sliding && startAt > 0) {
      ctx.save();ctx.translate(slot*travel,0);
      bar(ctx,candles.list[startAt-1],-1);ctx.restore();
    }
    ctx.save();ctx.translate(shift,0);
    bar(ctx,cur,total-1);ctx.restore();

    // The outline is a direction cue with a height in pixels. Only the solid
    // candle uses observed OHLC, including during the transition.
    function outline(call,x,base,scale,alpha,locked) {
      const dir = call.up ? -1 : 1, col = call.up ? C.up : C.down;
      const width = Math.min(15, ghostW * .48) * (.68 + .32*scale);
      const room = call.up ? base - top : top + priceH - base;
      const height = scale * Math.max(9, Math.min(32, priceH * .14, room - 3));
      const tip = base + dir * height;
      if(alpha > .01) {
        ctx.save();ctx.fillStyle = ctx.strokeStyle = col;
        ctx.globalAlpha = alpha * (locked ? .42 : .2);
        ctx.beginPath();ctx.roundRect(x-width/2,Math.min(tip,base),width,height,2.5);ctx.fill();
        ctx.globalAlpha = alpha * (locked ? 1 : .88);ctx.lineWidth = 1.6;
        ctx.setLineDash([3,2]);ctx.stroke();ctx.setLineDash([]);
        ctx.beginPath();ctx.moveTo(x,tip);ctx.lineTo(x,tip+dir*5*scale);ctx.stroke();
        ctx.restore();
      }
      return tip + dir * 9 * scale;
    }
    if (sliding) {
      const x = openX+shift, base = Y(cur.o), call = cur.call;
      const fold = easeUnit((u-.10)/.70), settle = easeUnit((u-.32)/.61);
      const y = outline(call,x,base,1-fold,1-fold,true);
      const markerY = y + (Y(cur.l)+11-y)*settle;
      const strength = call.band==='High' ? 1 : .45;
      const pulse = easeUnit((u-.42)/.27)*(1-easeUnit((u-.69)/.31));
      ctx.save();ctx.fillStyle = call.up ? C.up : C.down;ctx.globalAlpha = pulse*.18;
      ctx.beginPath();ctx.arc(x,markerY,sz+5*pulse,0,Math.PI*2);ctx.fill();ctx.restore();
      arrow(ctx,x,markerY,call.up,1+(strength-1)*settle,4+(sz-4)*settle+pulse*.65);
    }
    const call = candles.preview;
    if (call) {
      const col = call.up ? C.up : C.down, locked = candles.nextLocked;
      const enter = sliding ? easeUnit((u-.28)/.65) : 1;
      ctx.save();ctx.fillStyle = col;
      ctx.globalAlpha = enter*(locked ? .13 : .055);
      ctx.beginPath();ctx.roundRect(dataW+2,top-6,ghostW-4,priceH+12,6);ctx.fill();
      const y = outline(call,laneX,tagY,enter,enter,locked);
      arrow(ctx,laneX,y,call.up,locked ? 1 : .78,4,enter);
      ctx.globalAlpha = enter;ctx.fillStyle = col;ctx.textAlign = 'center';
      ctx.fillText(locked ? 'Locked' : 'Next',laneX,h-7);
      ctx.restore();
    }

    // live price tag
    ctx.strokeStyle = C.accent; ctx.globalAlpha = .55; ctx.setLineDash([2, 4]); ctx.beginPath(); ctx.moveTo(0, Math.round(tagY) + .5); ctx.lineTo(pw, Math.round(tagY) + .5); ctx.stroke(); ctx.setLineDash([]);
    ctx.globalAlpha = 1; ctx.fillStyle = C.accent; ctx.beginPath(); ctx.roundRect(pw + 6, tagY - 10, padR - 6, 20, 10); ctx.fill();
    ctx.fillStyle = C.paper; ctx.fillText(fmt(cur.c, 2), pw + 10, tagY + .5);
  };


function closed(c){
 if(c.verdict==='none')return;
 const d=document.createElement('i');d.className=c.verdict;d.title=(c.call.up?'Up':'Down')+' · '+c.verdict;
 const strip=$('streak');strip.appendChild(d);if(strip.childElementCount>31)strip.firstChild.remove()
}
function stat(id,n,d){set(id,d?pc(n/d):'—');set(id+'sub',d?fmt(n)+' / '+fmt(d)+' correct':'Awaiting scored calls')}
const archive=[[250,97403,138150],[500,66622,100414],[1000,41908,67836],[2000,24010,41424],[5000,10015,18709]];
let socket=null,seq=0,timer,live=false,lastRx=0,tickAt=0,lastFrame=0;
const blank=()=>({list:[],stats:{},cur:null,preview:null,nextLocked:false});
let candles=blank();
function freshCandles(){
 clearRoll();candles=blank();view.hi=0;view.history=null;$('streak').replaceChildren();
 const row=archive.find(r=>r[0]===step);
 set('past',pc(row[1]/row[2]));set('pastsub',fmt(row[2])+' scored candles');for(const label of buttons('[data-period]'))set(label,step/1000+'s');
}
function reset(note){
 live=false;readings.length=0;inputsDirty=true;freshCandles();layoutDirty=true;
 $('waiting').hidden=false;set('waiting',note);set('state',note.startsWith('Connecting')?'Connecting':'Offline');$('lamp').className='';
 for(const id of ['mid','bid','ask','call','confidence','acc','sure','tick','events','trades'])set(id,'—');
 for(const id of ['accsub','suresub','ticksub'])set(id,'Awaiting live data');
 set('countdown','Waiting for quotes');set('locked','Lock · 50 ms before open');
 for(const a of [plot,historyPlot])a.getContext('2d').clearRect(0,0,a.width,a.height);
}
function redraw(d){
 const {market:q,stats:st,preview:pv,cur}=d;
 if(!live){live=true;$('waiting').hidden=true;set('state','Live');$('lamp').className='on'}
 const newBar=candles.cur?.t0!==cur.t0;
 if(d.list){
  candles.list=d.list;$('streak').replaceChildren();for(const c of d.list.slice(-31))closed(c)
 }
 if(newBar){
  clearRoll();
  if(!quiet && tab==='tape' && candles.cur && cur.t0===candles.cur.t0+step &&
     cur.call && candles.preview?.up===cur.call.up && d.time-cur.t0<step*.35){
   view.roll={start:performance.now(),duration:Math.min(320,step*.48)};
  }
  candles.cur=cur;
 }else Object.assign(candles.cur,cur);
 candles.stats=st;candles.preview=pv;candles.nextLocked=d.nextLocked;
 updateInputs(d);set('events',fmt(d.quotes));set('trades',fmt(d.trades));
 stat('acc',st.right,st.scored);stat('sure',st.sureRight,st.sure);stat('tick',d.hits,d.scored);
 set('mid',fmt(q.mid,2));set('bid',fmt(q.b,1));set('ask',fmt(q.a,1));
 const label=pv?pv.up?'Up':'Down':'—';
 set('call',label);set('confidence',pv?(pv.band==='High'?'▲▲':'▲'):'—');
 if(pv&&!pv.up)set('confidence',pv.band==='High'?'▼▼':'▼');
 const cls='big '+(pv?pv.up?'up':'dn':'');if($('call').className!==cls)$('call').className=cls;
 set('countdown',!q.warm?'Warming up':d.nextLocked?(pv?'Locked':'Skipped'):pv?pv.band+' score':'Stale quote');
 const l=cur.call;set('locked',l?'Current '+(l.up?'▲ Up':'▼ Down')+' · '+l.band:'No current call');
}
function disconnect(){
 seq++;clearTimeout(timer);const old=socket;socket=null;old?.close();
}
async function connect(){
 disconnect();if(document.hidden)return;
 const id=seq;reset('Connecting to live feed…');lastRx=performance.now();
 let rootURL;
 try{
  const r=await fetch('https://next-tick-btc-live.samshowcase.chatgpt.site/origin',{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(6500)});
  if(id!==seq)return;
  const address=await r.text();
  if(!r.ok||!/^https:\/\/[a-z0-9-]{5,120}\.trycloudflare\.com$/.test(address))throw new Error();
  rootURL=address.replace('https:','wss:');
 }catch{if(id===seq)retry();return}
 if(id!==seq)return;
 let ws;
 try{ws=socket=new WebSocket(rootURL+'/live/'+step)}catch{retry();return}
 ws.onmessage=e=>{
  if(id!==seq)return;
  let packet;try{packet=JSON.parse(e.data)}catch{return}
  if(!packet){reset('Feed interrupted. Waiting for fresh quotes…');lastRx=performance.now();return}
  if(packet.ms!==step||!Number.isFinite(packet.time)||!packet.cur||!packet.market)return;
  if(!live&&!packet.list)return;
  lastRx=performance.now();tickAt=packet.time;redraw(packet)
 };
 ws.onerror=()=>{if(seq===id)retry()};
 ws.onclose=()=>{if(seq===id)retry()};
}
function retry(){
 disconnect();reset('Live feed unavailable. Retrying…');
 if(!document.hidden)timer=setTimeout(connect,2500)
}
function showPage(id){
 clearRoll();tab=id;invalidate();for(let b of buttons('[data-page]')){const on=b.dataset.page===id;b.setAttribute('aria-pressed',on);$(b.dataset.page).hidden=!on}
 set('explain',id==='tape'?'Calls lock 50 ms before open. Empty ticks (unchanged midpoint) and flat candles are excluded from accuracy.':id==='inputs'?'Flow measures net buying and selling. One bp equals 0.01%.':'Recorded benchmarks · Live scores stay on the tape.')
}
function look(v){mode=v;root.dataset.look=v;$('style').value=v;colors();invalidate()}
const sequence=[['tape','Glass'],['inputs','Terminal'],['tape','Terminal'],['study','Paper'],['inputs','Glass'],['tape','Paper']];
function touring(on){
 tour=on;$('tour').setAttribute('aria-pressed',on);set('tourText',on?'Stop':'Tour');set('play',on?'Ⅱ':'▶');
 if(on){scene=0;tourAt=performance.now();showPage('tape');look('Glass')}
 else $('progress').style.transform='scaleX(0)'
}
for(let b of buttons('[data-page]'))b.onclick=()=>{touring(false);showPage(b.dataset.page)};
for(let b of buttons('[data-ms]'))b.onclick=()=>{
 const v=Number(b.dataset.ms);if(step===v)return;step=v;
 for(const a of buttons('[data-ms]'))a.setAttribute('aria-pressed',a===b);connect();
};
$('style').onchange=e=>{touring(false);look(e.target.value)};
$('tour').onclick=()=>touring(!tour);
$('expand').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await root.requestFullscreen()}catch{$('expand').hidden=true}};
if(!document.fullscreenEnabled)$('expand').hidden=true;
$('info').onclick=()=>{touring(false);$('help').showModal()};$('close').onclick=()=>$('help').close();
for(let [ms,correct,total] of archive){
 const line=document.createElement('div');line.className='barline';
 for(let [type,text] of [['span',ms<1000?ms+' ms':ms/1000+' s'],['span',fmt(correct)+' / '+fmt(total)],['b',pc(correct/total)]]){
  const el=document.createElement(type);set(el,text);line.append(el)
 }
 const bg=document.createElement('div'),fill=document.createElement('div');bg.className='track';fill.style.width=pc(correct/total,4);bg.append(fill);$('bars').append(line,bg)
}

let utcSecond=-1;
function frame(now){
 requestAnimationFrame(frame);if(document.hidden)return;
 // Use the display refresh rate during the handoff and throttle the idle chart.
 if(!layoutDirty && now-lastFrame < (view.roll ? 7.5 : 31))return;
 lastFrame=now;
 if(socket&&now-lastRx>(live?3500:12000))retry();
 const t=live?Math.min(tickAt+now-lastRx,candles.cur.t0+step):Date.now();
 if(tour){
  if(now-tourAt>=6300){tourAt=now;scene=(scene+1)%sequence.length;const [id,v]=sequence[scene];showPage(id);look(v)}
  $('progress').style.transform='scaleX('+((now-tourAt)/6300)+')'
 }
 if(utcSecond!==Math.floor(t/1000)){
  utcSecond=Math.floor(t/1000);set('utc',new Date(t).toISOString().slice(11,19)+' UTC')
 }

 if(tab==='inputs'&&(inputsDirty||layoutDirty))paintInputs();
 if(layoutDirty){
  if(tab==='tape'){box=fit(plot);fit(historyPlot);fit($('orb'));view.history=null}
  layoutDirty=false;
 }
 if(tab==='tape'){
  if(live&&candles.cur)drawChart(t,now);
  drawDial($('orb'),candles.preview,quiet?0:now);
 }
 if(mode==='Glass'&&!lastRibbon){ribbon();lastRibbon=now}
}
document.addEventListener('visibilitychange',()=>{if(document.hidden){disconnect();reset('Paused while hidden')}else connect()});
window.addEventListener('online',connect);
window.addEventListener('resize',invalidate);
colors();connect();requestAnimationFrame(frame);
