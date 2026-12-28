
window.SparxieVFX=(function(){
var PK='#ff3f8e',RD='#ff2d2d',OR='#ff6a1f',YL='#ffd34d',PU='#a855f7',W='#fff6e8',COL=[PK,RD,OR,YL],T=Math.PI*2;
var cv,x,w,h,jobs=[],queue=[],raf=0,anchor=null,low=false;
function vi(){try{return localStorage.getItem('ayc_lang')!=='en'}catch(e){return true}}
function cl(v){return v<0?0:v>1?1:v}
function seg(p,a,b){return cl((p-a)/(b-a))}
function ease(v){return 1-Math.pow(1-v,3)}
function rnd(i){var v=Math.sin(i*91.7)*43758.5453;return v-Math.floor(v)}
function N(n){var t=window.GaGfx&&window.GaGfx.tier();return t==='low'?Math.ceil(n*.35):low?Math.ceil(n*.5):n}
function find(id){return document.querySelector('[data-spx-id="'+CSS.escape(String(id))+'"]')}
function pt(e){var r=e.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height*.42,w:r.width,h:r.height,r:Math.max(26,Math.min(r.width,r.height)*.45)}}
function al(a){x.globalAlpha=cl(a)}
function box(X,Y,s,c,a){al(a);x.fillStyle=c;x.fillRect((X-s/2)|0,(Y-s/2)|0,s,s)}
var GL={};function glow(X,Y,r,c,a){if(r<=0||a<=0)return;var s=GL[c];if(!s){s=GL[c]=document.createElement('canvas');s.width=s.height=128;var q=s.getContext('2d'),g=q.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,c);g.addColorStop(1,'transparent');q.fillStyle=g;q.fillRect(0,0,128,128)}al(a);x.drawImage(s,X-r,Y-r,r*2,r*2)}
function ring(X,Y,r,c,l,a){if(r<=0||a<=0)return;al(a);x.strokeStyle=c;x.lineWidth=l;x.beginPath();x.arc(X,Y,r,0,T);x.stroke()}
function star(X,Y,r,rot,c,a){if(r<=0||a<=0)return;al(a);x.fillStyle=c;x.beginPath();for(var i=0;i<10;i++){var q=rot+i*Math.PI/5-Math.PI/2,d=i%2?r*.45:r;x[i?'lineTo':'moveTo'](X+Math.cos(q)*d,Y+Math.sin(q)*d)}x.closePath();x.fill()}
/* pixel sprites: heart and thumbs-up */
var HEART=['0110110','1111111','1111111','0111110','0011100','0001000'],LIKE=['0001000','0011000','0011111','1111111','1111110','1111111','1111100'];
function sprite(map,X,Y,s,c,a){al(a);x.fillStyle=c;for(var j=0;j<map.length;j++)for(var i=0;i<map[j].length;i++)if(map[j][i]==='1')x.fillRect((X+(i-3.5)*s)|0,(Y+(j-3)*s)|0,Math.ceil(s),Math.ceil(s))}
function text(t,X,Y,size,c,a){al(a);x.font='900 '+size+'px monospace';x.textAlign='center';x.textBaseline='middle';x.lineWidth=4;x.strokeStyle='#2a0a22';x.strokeText(t,X,Y);x.fillStyle=c;x.fillText(t,X,Y)}
function pixels(e,p,n,seed){for(var i=0;i<N(n);i++){var q=rnd(i+seed)*T,d=ease(p)*e.r*(1+rnd(i+seed+7)*1.8);box(e.x+Math.cos(q)*d,e.y+Math.sin(q)*d+p*p*30,4+(rnd(i+3)*6|0),COL[i%4],1-p)}}
function glitch(p,a){for(var i=0;i<N(7);i++){var Y=(rnd(i+Math.floor(p*14))*h)|0;al(a*.35);x.fillStyle=i%2?PK:'#35e0ff';x.fillRect((rnd(i+1)-.5)*40,Y,w,3+i%3*3)}}
function fireball(X,Y,r,p){glow(X,Y,r*2.6,OR,.9);for(var i=0;i<N(9);i++){var q=p*20+i*.7;box(X+Math.cos(q)*r*rnd(i)*1.4,Y+Math.sin(q)*r*rnd(i+1)*1.4,r*.4|0||3,COL[i%4],.9)}glow(X,Y,r,W,1)}
function fly(a,b,p,arc){var k=ease(p);return{x:a.x+(b.x-a.x)*k,y:a.y+(b.y-a.y)*k-Math.sin(k*Math.PI)*arc}}
function camera(X,Y,r,a){al(a);x.strokeStyle=PK;x.lineWidth=3;x.strokeRect(X-r,Y-r*.65,r*1.7,r*1.3);x.beginPath();x.moveTo(X+r*.7,Y-r*.2);x.lineTo(X+r*1.2,Y-r*.55);x.lineTo(X+r*1.2,Y+r*.55);x.lineTo(X+r*.7,Y+r*.2);x.stroke();ring(X-r*.15,Y,r*.34,YL,3,a);box(X-r*.75,Y-r*.4,6,RD,a)}
function chat(X,Y,p,a){var L=vi()?['+1 tim','hay quá!!','donate!','encore','W stream']:['+1 like','so good!!','gifted!','encore','W stream'];for(var i=0;i<N(5);i++){var k=(p*1.6+i/5)%1;al(a*(1-k));x.fillStyle='#2a0a22';x.fillRect(X,Y-k*110,66,15);x.fillStyle=COL[i%4];x.fillRect(X,Y-k*110,3,15);al(a*(1-k));x.fillStyle=W;x.font='700 10px monospace';x.textAlign='left';x.textBaseline='middle';x.fillText(L[i],X+6,Y-k*110+8)}}
function boom(e,p,big){if(p<=0||p>=1)return;glow(e.x,e.y,e.r*(1+ease(p)*1.8)*big,OR,1-p);ring(e.x,e.y,e.r*ease(p)*2.2*big,YL,7*(1-p),1-p);ring(e.x,e.y,e.r*ease(seg(p,.15,1))*2.8*big,PK,4*(1-p),1-p);pixels(e,p,Math.round(20*big),5)}
function firework(X,Y,r,p,c){if(p<=0||p>=1)return;for(var i=0;i<N(14);i++){var q=i*T/14,d=r*ease(p);box(X+Math.cos(q)*d,Y+Math.sin(q)*d+p*p*24,5,c,1-p);box(X+Math.cos(q)*d*.6,Y+Math.sin(q)*d*.6,3,W,1-p)}glow(X,Y,r*.7,c,(1-p)*.6)}
var FX={
open:[900,function(p,s){var a=1-seg(p,.75,1),r=s.r*(1.2+.3*ease(seg(p,0,.3)));camera(s.x,s.y-s.r*1.4,s.r*.45,a);al(a);x.strokeStyle=PK;x.lineWidth=3;x.strokeRect(s.x-r,s.y-r,r*2,r*2);text('LIVE',s.x-r+22,s.y-r-9,13,RD,a*(Math.sin(p*30)>-.3?1:.3));chat(s.x+r+4,s.y+r,p,a);glitch(p,1-seg(p,0,.35))}],
gift:[750,function(p,s,t,j){var o=j.x||{},gold=o.g,c=gold?YL:PU,a=1-seg(p,.7,1),Y=s.y-s.r*.6-ease(p)*s.r*1.4,X=s.x+(j.n%3-1)*s.r*.6,v=j.n%3;
 glow(X,Y,s.r*(gold?1.3:.9),c,a*.8);
 if(v===0)sprite(HEART,X,Y,gold?6:4,c,a);else if(v===1)sprite(LIKE,X,Y,gold?6:4,c,a);else{box(X,Y,gold?30:22,c,a);box(X,Y,gold?6:4,W,a);box(X,Y-(gold?18:13),gold?14:10,W,a)}
 text((gold?'STRAIGHT FIRE':'Unreal Banger')+(o.b?' +'+o.b+' Bliss':''),s.x,Y-s.r*.55,gold?15:12,c,a);
 /* flame grows with the stack count */
 var k=Math.min(20,j.n);for(var i=0;i<N(6+k);i++){var q=(p*1.7+rnd(i))%1;box(s.x+(rnd(i+2)-.5)*s.r*(1.4+k*.04),s.y+s.r-q*s.r*(1.2+k*.1),4+(i%3)*2,COL[i%4],(1-q)*a)}
 text('x'+j.n,s.x+s.r,s.y+s.r*.6,14,W,a);if(gold)ring(s.x,s.y,s.r*ease(p)*2,YL,5*(1-p),1-p)}],
basic:[1000,function(p,s,t){var cam=1-seg(p,.3,.45);camera(s.x,s.y-s.r*1.2,s.r*.5,cam);var e=t[0],k=seg(p,.22,.6);if(k>0&&k<1){var q=fly(s,e,k,50);fireball(q.x,q.y,13,p);for(var i=1;i<6;i++){var u=fly(s,e,cl(k-i*.045),50);box(u.x,u.y,12-i*1.6,COL[i%4],1-i/7)}}boom(e,seg(p,.58,1),1)}],
bloom:[2300,function(p,s,t,j){var close=seg(p,0,.18),a=1-seg(p,.14,.24),H2=s.r*2*(1-ease(close));al(a);x.strokeStyle=PK;x.lineWidth=4;x.strokeRect(s.x-s.r,s.y-H2/2,s.r*2,Math.max(2,H2));
 var grow=seg(p,.18,.42),m=t[0],up={x:s.x,y:Math.max(70,s.y-s.r*2)},go=seg(p,.44,.6);
 if(p>.18&&p<.6){var c=fly(up,m,go,40),R=s.r*(.4+ease(grow)*1.1);glow(c.x,c.y,R*2,OR,.8);star(c.x,c.y,R,p*9,RD,1);star(c.x,c.y,R*.7,-p*12,OR,1);star(c.x,c.y,R*.4,p*16,YL,1)}
 t.forEach(function(e,n){for(var i=0;i<N(3);i++){var k=seg(p,.5+i*.05+n*.02,.66+i*.05+n*.02);if(k>0&&k<1){var q=fly(up,e,k,90+i*30);box(q.x,q.y,7,COL[(i+n)%4],1)}firework(e.x+(rnd(i+n)-.5)*e.r,e.y+(rnd(i+n+4)-.5)*e.r,e.r*1.3,seg(p,.62+i*.05,.82+i*.05),COL[(i+n)%4])}});
 /* one separate spark per extra stack hit */
 for(var i=0;i<N(Math.min(20,j.n));i++){var k=seg(p,.55+i*.015,.66+i*.015),e=t[i%t.length];if(k>0&&k<1){star(e.x+(rnd(i)-.5)*e.r*1.6,e.y+(rnd(i+9)-.5)*e.r*1.6,9*(1-k)+4,i,i%2?YL:PK,1-k)}}
 t.forEach(function(e,n){boom(e,seg(p,.74,1),n?1:1.6)})}],
ult:[3200,function(p,s,t,j){var on=seg(p,0,.1)*(1-seg(p,.9,1));x.globalCompositeOperation='source-over';al(.62*on);x.fillStyle='#1a0418';x.fillRect(0,0,w,h);
 x.globalCompositeOperation='lighter';
 [-1,0,1].forEach(function(d,i){var tx=w/2+d*w*.42;al(.22*on);x.fillStyle=COL[(i*2)%4];x.beginPath();x.moveTo(tx-8,0);x.lineTo(tx+8,0);x.lineTo(s.x+s.r*1.6,s.y+s.r);x.lineTo(s.x-s.r*1.6,s.y+s.r);x.fill()});
 for(var i=0;i<N(6);i++){var lw=Math.min(150,w*.22),X=(i%3)*(w-lw)/2,Y=h*.06+(i>2?h*.2:0)+Math.sin(p*6+i)*5,a=on*seg(p,.08+i*.03,.18+i*.03);al(a);x.strokeStyle=COL[i%4];x.lineWidth=3;x.strokeRect(X+6,Y,lw-12,lw*.5);if(i%2)sprite(HEART,X+lw/2,Y+lw*.25,4,PK,a);else sprite(LIKE,X+lw/2,Y+lw*.25,4,YL,a)}
 text("Party's Wildin'!",w/2,h*.42,Math.max(20,Math.min(36,w*.05))|0,YL,on*(1-seg(p,.4,.5)));
 for(i=0;i<N(12);i++)firework(w*(.08+rnd(i)*.84),h*(.1+rnd(i+20)*.5),50+rnd(i+3)*50,seg(p,.16+i*.045,.36+i*.045),COL[i%4]);
 var f=seg(p,.5,.66);if(f>0&&f<1){var c=fly(s,{x:w/2,y:h/2},f,80);star(c.x,c.y,20+f*50,p*12,YL,1);fireball(c.x,c.y,18+f*20,p)}
 var wv=seg(p,.64,.84);if(wv>0&&wv<1){var R=ease(wv)*Math.hypot(w,h)*.75;ring(w/2,h/2,R,OR,34*(1-wv)+4,1-wv);ring(w/2,h/2,R*.82,PK,16*(1-wv)+2,1-wv);ring(w/2,h/2,R*.64,YL,8*(1-wv)+1,1-wv)}
 t.forEach(function(e){boom(e,seg(p,.7,.9),1.5)});
 var z=seg(p,.8,1);if(z>0){star(w/2,h/2,Math.min(w,h)*.18*ease(seg(z,0,.4)),(1-z),PK,1-seg(z,.6,1));star(w/2,h/2,Math.min(w,h)*.11*ease(seg(z,0,.4)),-(1-z),YL,1-seg(z,.6,1));pixels({x:w/2,y:h/2,r:Math.min(w,h)*.25},z,60,31)}}],
elation:[3000,function(p,s,t){var on=seg(p,0,.08)*(1-seg(p,.9,1));x.globalCompositeOperation='source-over';al(.55*on);x.fillStyle='#14021c';x.fillRect(0,0,w,h);x.globalCompositeOperation='lighter';
 glitch(p,on*(1-seg(p,.25,.35))+seg(p,.8,.86)*on*.5);
 for(var i=0;i<N(5);i++){var X=w*(.1+i*.2),Y=h*.12+(i%2)*40;for(var k=1;k<4;k++)ring(X,Y,k*11*((p*3+i*.2)%1+.4),COL[i%4],2,on*(1-seg(p,.3,.4)));box(X,Y,7,W,on*(1-seg(p,.3,.4)))}
 text('SIGNAL OVERFLOW',w/2,h*.3,Math.max(20,Math.min(40,w*.06))|0,PK,on*(1-seg(p,.28,.36)));
 /* twenty volleys, each landing on a living target */
 for(i=0;i<20;i++){var a=.24+i*.025,k=seg(p,a,a+.11),e=t[i%t.length];if(k>0&&k<1){var q=fly(s,e,k,40+rnd(i)*160);fireball(q.x+(1-k)*(rnd(i+5)-.5)*80,q.y,8,p+i)}var z=seg(p,a+.11,a+.2);if(z>0&&z<1){glow(e.x,e.y,e.r,OR,1-z);ring(e.x,e.y,e.r*z*1.4,COL[i%4],4*(1-z),1-z);pixels(e,z,5,i*3)}}
 var fin=seg(p,.82,1);if(fin>0){for(i=0;i<N(9);i++)firework(w*(.1+(i%3)*.4),h*(.2+((i/3)|0)*.28),Math.min(w,h)*.22,seg(fin,i*.04,.7+i*.03),COL[i%4]);glow(w/2,h/2,Math.max(w,h)*.6,OR,(1-fin)*.7)}}],
combo:[1000,function(p,s,t){var a=1-seg(p,.7,1);t.forEach(function(e){al(a);x.strokeStyle=YL;x.lineWidth=5*(1-p)+1;x.beginPath();x.moveTo(e.x,e.y);x.quadraticCurveTo((e.x+s.x)/2,Math.min(e.y,s.y)-90,s.x,s.y);x.stroke();glow(e.x,e.y,e.r*1.4,YL,a*.7)});for(var i=0;i<N(16);i++){var q=p*9+i*T/16;box(s.x+Math.cos(q)*s.r*1.4,s.y+Math.sin(q)*s.r*1.4,6,i%2?YL:OR,a)}}]};
function cleanup(){if(raf)cancelAnimationFrame(raf);raf=0;jobs=[];queue=[];if(cv){cv.remove();cv=x=null}}
function off(){try{return window.GachaArena.CombatVFX.Settings.get()==='off'}catch(e){return false}}
function tick(now){
 if(!anchor||!anchor.isConnected||!anchor.getClientRects().length||document.hidden){cleanup();return}
 if(!jobs.some(function(j){return j.major})&&queue.length){var q=queue.shift();q.t0=now;jobs.push(q)}
 if(!jobs.length){cleanup();return}
 var d=Math.min(devicePixelRatio||1,low?1:1.5);if(w!==innerWidth||h!==innerHeight||!cv.width){w=innerWidth;h=innerHeight;cv.width=w*d;cv.height=h*d}
 x.setTransform(d,0,0,d,0,0);x.clearRect(0,0,w,h);
 jobs=jobs.filter(function(j){var p=(now-j.t0)/j.dur;if(p>=1)return false;var s=find(j.from),t=j.to.map(find).filter(Boolean);if(!s)return false;if(!t.length)t=[s];
  x.save();x.globalCompositeOperation='lighter';x.imageSmoothingEnabled=false;
  if(j.still){var e=pt(t[0]);star(e.x,e.y,e.r*.7,0,YL,.8)}else{FX[j.k][1](p,pt(s),t.map(pt),j);window.P10&&P10.s(j.k,x,p,pt(s),t.map(pt),low,w,h)}x.restore();return true});
 raf=requestAnimationFrame(tick)}
function play(k,from,to,card,n,extra){if(off()||!FX[k])return;anchor=card;low=innerWidth<700||(navigator.hardwareConcurrency||8)<=4;
 var still=matchMedia('(prefers-reduced-motion: reduce)').matches,major=k==='bloom'||k==='ult'||k==='elation';
 var j={k:k,from:from,to:to&&to.length?to:[from],n:n||0,x:extra,major:major,still:still,dur:still?450:FX[k][0]*(low&&major?.8:1),t0:performance.now()};
 if(!cv){cv=document.createElement('canvas');cv.className='sparxie-vfx-canvas';cv.setAttribute('aria-hidden','true');cv.style.cssText='position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:2147483310;pointer-events:none';document.body.appendChild(cv);x=cv.getContext('2d');w=0}
 if(major){if(queue.length<3)queue.push(j)}else{jobs=jobs.filter(function(o){return o.k!==k});jobs.push(j)}
 if(!raf)raf=requestAnimationFrame(tick)}
function aura(card,level){var a=card.spxAura;if(!level){if(a){a.remove();card.spxAura=null}return}
 if(!a||!a.isConnected){a=card.spxAura=document.createElement('span');a.className='sparxie-vfx-aura';card.appendChild(a)}
 var k=Math.min(20,level-1);a.style.boxShadow='0 0 '+(8+k*1.6)+'px '+(2+k*.3)+'px '+(k>9?OR:PK)+', inset 0 0 '+(6+k*1.2)+'px '+(k>4?YL:PK)}
/* Called on every card render. Reads battle state only, so both online clients draw the same events. */
function sync(ch,card,battle){var m=ch.metadata,fx=m.spxFx,old=card.spxSeen;card.spxSeen=fx?fx.s:0;
 aura(card,m.spxL&&!ch.defeated?(m.spxS||0)+1:0);
 if(old==null||!fx||fx.s<=old)return;
 fx.q.forEach(function(e){if(e.s<=old)return;play(e.k,ch.instanceId,e.t,card,e.n,e.x);
  if(e.k==='ult'||e.k==='elation'){var yg=battle.getCharacters().filter(function(c){return c.teamId===ch.teamId&&!c.defeated&&/yao.?guang/.test(c.characterId)}).map(function(c){return c.instanceId});if(yg.length)play('combo',ch.instanceId,yg,card)}})}
/* === SparxieVFX enhancement layers: visual only, drawn over the original FX === */
var CY='#35e0ff',PAL=[PK,CY,YL,PU,OR];
function env(p,a,b,f){return seg(p,a,a+f)*(1-seg(p,b-f,b))}
function path(pts,c,l,a){if(a<=0)return;al(a);x.strokeStyle=c;x.lineWidth=l;x.beginPath();pts.forEach(function(q,i){x[i?'lineTo':'moveTo'](q[0],q[1])});x.stroke()}
function poly(X,Y,r,n,rot,c,a,sy){var v=[];for(var i=0;i<=n;i++){var q=rot+i*T/n;v.push([X+Math.cos(q)*r,Y+Math.sin(q)*r*(sy||1)])}path(v,c,1.5,a)}
function arc(X,Y,rx,ry,a0,len,c,l,a){if(a<=0||rx<=0||len<=0)return;al(a);x.strokeStyle=c;x.lineWidth=l;x.beginPath();x.ellipse(X,Y,rx,ry,0,a0,a0+len);x.stroke()}
/* hologram stage: rim draws itself, shapes counter-rotate */
function stage(s,p,a,m){if(a<=0)return;var X=s.x,Y=s.y+s.r*.95,R=s.r*1.7*m,d=ease(seg(p,0,.3));
 for(var i=0;i<3;i++){var k=1-i*.24;arc(X,Y,R*k,R*k*.32,(i%2?-1:1)*p*(5+i*2),T*d*(i?.7:1),PAL[i],3-i*.7,a)}
 poly(X,Y,R*.62,6,p*4,CY,a*.7,.32);poly(X,Y,R*.45,3,-p*7,YL,a*.8,.32);
 for(i=0;i<N(24);i++){var q=i*T/24-p*2,h2=3+7*Math.abs(Math.sin(p*25+i*1.7));path([[X+Math.cos(q)*R*1.1,Y+Math.sin(q)*R*.35],[X+Math.cos(q)*R*1.1,Y+Math.sin(q)*R*.35-h2*d]],PAL[i%4],2,a*.8)}}
/* bezier energy ribbon with helix strands and a returning spark */
function bez(a,b,k,bend){var u=1-k;return[u*u*a.x+2*u*k*(a.x+b.x)/2+k*k*b.x,u*u*a.y+2*u*k*((a.y+b.y)/2-bend)+k*k*b.y]}
function ribbon(a,b,p,bend,c,l,tail,tw){if(p<=0||p>=1)return;var head=ease(cl(p*1.35)),end=ease(cl(p*1.35-tail)),v=[],v2=[];
 for(var i=0;i<=18;i++){var k=end+(head-end)*i/18,q=bez(a,b,k,bend),o=Math.sin(k*22-p*14)*tw*Math.sin(k*Math.PI);v.push([q[0],q[1]+o]);v2.push([q[0],q[1]-o])}
 path(v,c,l*3,.2);path(v,c,l,.9);path(v,W,1,.8);if(tw){path(v2,CY,1.5,.8);var h=v2[9];star(h[0]+Math.sin(p*T*2)*tw*2,h[1]-Math.sin(p*Math.PI*3)*tw*2,4,p*9,YL,.9)}}
/* spinning glass shards */
function shards(e,p,n,m){if(p<=0||p>=1)return;for(var i=0;i<N(n);i++){var q=rnd(i+40)*T,d=ease(p)*e.r*m*(.5+rnd(i+41)*1.4),X=e.x+Math.cos(q)*d,Y=e.y+Math.sin(q)*d+p*p*40,r=(4+rnd(i+42)*9)*(1-p*.6),rot=p*(6+rnd(i)*10)*(i%2?1:-1);
 al((1-p)*.35);x.fillStyle=PAL[i%5];x.beginPath();x.moveTo(X+Math.cos(rot)*r,Y+Math.sin(rot)*r);x.lineTo(X+Math.cos(rot+2.3)*r,Y+Math.sin(rot+2.3)*r*.6);x.lineTo(X+Math.cos(rot+4)*r*.7,Y+Math.sin(rot+4)*r);x.fill();poly(X,Y,r,3,rot,PAL[i%5],1-p)}}
function impact(e,p,m){if(p<=0||p>=1)return;glow(e.x,e.y,e.r*m*(1-p*.5),W,1-seg(p,0,.3));
 for(var i=0;i<3;i++){var k=ease(seg(p,i*.12,.7+i*.1));poly(e.x,e.y,e.r*m*k*(1.2+i*.5),6+i*2,p*(i%2?-3:3),PAL[i],(1-k))}
 for(i=0;i<N(10);i++){var q=i*T/10+.3,r0=e.r*m*ease(p)*1.3,r1=r0+e.r*m*.7*(1-p);path([[e.x+Math.cos(q)*r0,e.y+Math.sin(q)*r0],[e.x+Math.cos(q)*r1,e.y+Math.sin(q)*r1]],i%2?W:CY,2,1-p)}
 shards(e,p,12,m*1.4);for(i=0;i<N(10);i++)star(e.x+(rnd(i+60)-.5)*e.r*3*m,e.y+(rnd(i+61)-.5)*e.r*2.4*m+p*20,3,p*8,i%2?W:YL,seg(p,.3,.5)*(1-p)*Math.abs(Math.sin(p*20+i))*2)}
/* energy drawn into a focal point */
function gather(c,p,R,n){if(p<=0||p>=1)return;for(var i=0;i<N(n);i++){var k=cl(p*1.4-rnd(i+70)*.4),d=R*(1-k*k),q=rnd(i+71)*T+k*2.5,X=c.x+Math.cos(q)*d,Y=c.y+Math.sin(q)*d;if(k>0&&k<1){path([[X,Y],[c.x+Math.cos(q-.18)*d*1.18,c.y+Math.sin(q-.18)*d*1.18]],PAL[i%5],2,k);if(i%3===0)poly(X,Y,7,6,q*3,CY,k)}}
 glow(c.x,c.y,20+p*60,W,p*.8);for(var j=0;j<3;j++)poly(c.x,c.y,(70-j*16)*(1.3-p),6,p*p*(14+j*5)*(j%2?-1:1),PAL[j],p)}
/* particles travelling along curves into the live resource bar */
function toBar(s,p,full){var el=document.querySelector('.sparxie-vfx-bar'),r=el&&el.getBoundingClientRect();if(!r||!r.width)return;var end={x:r.left+r.width*(parseFloat(el.firstChild.style.width)||0)/100,y:r.top+r.height/2};
 for(var i=0;i<N(8);i++){var k=ease(seg(p,i*.04,.65+i*.04));if(k>0&&k<1){var q=bez(s,end,k,(i-4)*35+60);poly(q[0],q[1],5,i%2?4:6,p*10+i,PAL[i%4],1);glow(q[0],q[1],10,PAL[i%4],.8)}}
 var z=seg(p,.65,1);if(z>0&&z<1){glow(end.x,end.y,30,YL,1-z);arc(r.left+r.width/2,end.y,r.width*(.5+z*.06),10+z*14,p*8,T*.8,PK,2,1-z);if(full){impact({x:r.left+r.width/2,y:end.y,r:40},z,1.4);text('MAX ENGAGEMENT',r.left+r.width/2,end.y-22,14,YL,1-z)}}}
var X2={
open:function(p,s){var a=1-seg(p,.75,1);stage(s,p,a,1.15);gather(s,seg(p,0,.55),s.r*2.6,18);
 [-1,1].forEach(function(d){var tx=s.x+d*s.r*(2+Math.sin(p*7)*.5);al(a*.12);x.fillStyle=d<0?PK:CY;x.beginPath();x.moveTo(tx,s.y-s.r*3.5);x.lineTo(s.x+s.r,s.y+s.r);x.lineTo(s.x-s.r,s.y+s.r);x.fill()});impact(s,seg(p,.52,.95),1.2)},
gift:function(p,s,t,j){stage(s,.3+p*.7,env(p,0,1,.25)*.8,.9);toBar(s,p,j.n>=20)},
basic:function(p,s,t){var e=t[0];stage(s,p,env(p,0,.6,.15),1);gather(s,seg(p,0,.24),s.r*1.8,10);glow(s.x,s.y+s.r,s.r*2,PK,env(p,0,.5,.1)*.4);
 var k=seg(p,.22,.64);ribbon(s,e,k,100,PK,4,.45,11);ribbon(s,e,seg(p,.24,.68),40,PU,3,.7,0);ribbon(s,e,seg(p,.26,.66),160,OR,2,.3,0);impact(e,seg(p,.56,1),1.2)},
bloom:function(p,s,t){var up={x:s.x,y:Math.max(70,s.y-s.r*2)};stage(s,p,env(p,0,.75,.1),1.3);gather(up,seg(p,.18,.45),s.r*3,26);
 t.forEach(function(e,n){ribbon(up,e,seg(p,.48+n*.02,.76+n*.02),130,PAL[n%4],5,.5,14);impact(e,seg(p,.73+n*.015,1),1.5)})},
ult:function(p,s,t){var C={x:w/2,y:h/2},m=Math.min(w,h),on=env(p,.02,.98,.08),i;
 var d=ease(seg(p,0,.22)),B=8;path([[B,h-B],[B,B],[B+(w-2*B)*d,B]],PK,3,on);path([[w-B,B],[w-B,h-B],[w-B-(w-2*B)*d,h-B]],CY,3,on);
 var show=env(p,.14,.66,.08);stage(s,seg(p,.1,.7),env(p,.08,.7,.08),2);
 for(i=0;i<4;i++)arc(C.x,C.y,m*(.18+i*.1),m*(.18+i*.1),p*(3+i*2+seg(p,.4,.62)*14)*(i%2?-1:1),T*(.35+i*.12),PAL[i],2,show*.7);
 for(i=0;i<N(5);i++)ribbon({x:i%2?w+40:-40,y:h*(.15+i*.17)},{x:i%2?-40:w+40,y:h*(.8-i*.15)},seg(p,.15+i*.05,.55+i*.05),(i%2?1:-1)*h*.3,PAL[i],4,.6,16);
 for(i=0;i<N(22);i++){var z=.4+rnd(i+80);star((rnd(i+81)*w+p*120*z*(i%2?1:-1)+w)%w,rnd(i+82)*h,3+z*5,p*4+i,PAL[i%5],show*z*.7)}
 gather(C,seg(p,.4,.61),m*.65,44);
 var hush=env(p,.605,.65,.015);if(hush>0){x.globalCompositeOperation='source-over';al(hush*.75);x.fillStyle='#05000a';x.fillRect(0,0,w,h);x.globalCompositeOperation='lighter';star(C.x,C.y,9,0,W,hush)}
 var r=seg(p,.64,.86);if(r>0&&r<1){glow(C.x,C.y,m*.5,PK,1-r);glow(C.x,C.y,m*.25,CY,1-r);glow(C.x,C.y,m*.1,W,1-r);
  for(i=0;i<N(16);i++){var q=i*T/16+r,v=[];for(var k=0;k<=10;k++){var R=k/10*m*.7*ease(r),o=q+Math.sin(k*.7+r*8)*.18;v.push([C.x+Math.cos(o)*R,C.y+Math.sin(o)*R])}path(v,PAL[i%5],i%2?2:5,(1-r)*.8)}
  for(i=0;i<N(9);i++){var a0=i*T/9,c=[[C.x,C.y]];for(k=1;k<6;k++)c.push([C.x+Math.cos(a0+(rnd(i*7+k)-.5)*.5)*k*m*.11,C.y+Math.sin(a0+(rnd(i*5+k)-.5)*.5)*k*m*.11]);path(c,i%2?W:CY,1.5,env(p,.64,.76,.02))}
  shards({x:C.x,y:C.y,r:m*.12},r,34,3)}
 t.forEach(function(e,n){impact(e,seg(p,.7+n*.012,.92+n*.012),1.6)});
 var f=seg(p,.82,1);if(f>0){for(i=0;i<3;i++)poly(C.x,C.y,m*(.4-i*.09)*(1-ease(f)),6+i*3,f*5*(i%2?-1:1),PAL[i],1-f*f);
  for(i=0;i<N(40);i++){var Y=rnd(i+90)*h*.5+f*h*.45*(.5+rnd(i+91));poly(rnd(i+92)*w+Math.sin(f*9+i)*14,Y,4,4,f*12+i,PAL[i%5],env(f,0,1,.2))}}},
elation:function(p,s,t){stage(s,p,env(p,.05,.9,.08),1.6);gather(s,seg(p,.04,.26),s.r*3.5,30);
 for(var i=0;i<20;i++){var a=.24+i*.025,e=t[i%t.length];ribbon(s,e,seg(p,a-.01,a+.13),60+rnd(i)*150*(i%2?1:-1),PAL[i%5],2,.35,0);if(i%2===0||!low)shards(e,seg(p,a+.11,a+.24),5,1.2)}
 t.forEach(function(e){impact(e,seg(p,.8,1),1.7)})},
combo:function(p,s,t){t.forEach(function(e,n){ribbon(e,s,p,120,PAL[n%4],3,.5,9)});stage(s,p,env(p,0,1,.2),1);impact(s,seg(p,.65,1),1)}};
Object.keys(X2).forEach(function(k){if(!FX[k])return;var old=FX[k][1];FX[k][1]=function(p,s,t,j){x.save();old(p,s,t,j);x.restore();x.save();x.globalCompositeOperation='lighter';x.lineCap='round';X2[k](p,s,t,j);x.restore()}});
return{sync:sync,aura:aura,play:play,cleanup:cleanup,vi:vi,FX:FX}})();
(function(){try{if(window.GA_VFX)window.GA_VFX.register('hsr.sparxie',{name:'SparxieVFX',needs:'SparxieVFX',ownUlt:true,types:['ACTION_USED'],run:function(){}})}catch(e){}})();
