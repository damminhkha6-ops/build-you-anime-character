
window.AhaVFX=(function(){
var G='#ffd66b',V='#9b4dff',P='#ff4fc3',C='#4be8ff',W='#fff8e0',R='#c0143c',COL=[G,V,P,C],T=Math.PI*2;
var cv,x,w,h,jobs=[],queue=[],raf=0,anchor=null,low=false;
function cl(v){return v<0?0:v>1?1:v}
function seg(p,a,b){return cl((p-a)/(b-a))}
function ease(v){return 1-Math.pow(1-v,3)}
function rnd(i){var v=Math.sin(i*127.1)*43758.5453;return v-Math.floor(v)}
function N(n){return low?Math.ceil(n*.5):n}
function find(id){return document.querySelector('[data-aha-id="'+CSS.escape(String(id))+'"]')}
function pt(e){var r=e.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height*.4,b:r.bottom-8,r:Math.max(30,Math.min(r.width,r.height)*.45)}}
function alpha(a){x.globalAlpha=cl(a)}
function stroke(c,l){x.strokeStyle=c;x.lineWidth=l;x.stroke()}
function ring(X,Y,r,c,l,a,sy,rot,dash){if(r<=0||a<=0)return;alpha(a);x.setLineDash(dash||[]);x.beginPath();x.ellipse(X,Y,r,r*(sy||1),rot||0,0,T);stroke(c,l);x.setLineDash([])}
function glow(X,Y,r,c,a){if(r<=0||a<=0)return;var g=x.createRadialGradient(X,Y,0,X,Y,r);g.addColorStop(0,c);g.addColorStop(1,'transparent');alpha(a);x.fillStyle=g;x.fillRect(X-r,Y-r,r*2,r*2)}
function poly(X,Y,r,n,inner,rot,c,a){alpha(a);x.beginPath();for(var i=0;i<n*2;i++){var q=rot+i*Math.PI/n,d=i%2?r*inner:r;x[i?'lineTo':'moveTo'](X+Math.cos(q)*d,Y+Math.sin(q)*d)}x.closePath();x.fillStyle=c;x.fill()}
/* theatre mask: outline draws itself (v), eyes light one by one, grin opens (o) */
function mask(X,Y,r,v,o,a,rot){if(a<=0||r<=0)return;x.save();x.translate(X,Y);x.rotate(rot||0);x.scale(r/50,r/50);alpha(a);var len=420;
 function face(){x.beginPath();x.moveTo(0,-48);x.bezierCurveTo(30,-66,58,-36,46,-4);x.bezierCurveTo(40,30,18,50,0,58);x.bezierCurveTo(-18,50,-40,30,-46,-4);x.bezierCurveTo(-58,-36,-30,-66,0,-48)}
 x.setLineDash([len*v,len]);face();stroke(V,8);face();stroke(G,3);x.setLineDash([]);
 [-1,1].forEach(function(d,i){var e=seg(v,.55+i*.2,.75+i*.2);alpha(a*e);x.beginPath();x.moveTo(d*7,-13);x.quadraticCurveTo(d*21,-32-o*5,d*37,-19);x.quadraticCurveTo(d*21,-18+o*4,d*7,-13);x.fillStyle=d<0?C:P;x.fill();stroke(W,1.5);
  x.beginPath();x.moveTo(d*22,-6);x.lineTo(d*26,6);x.lineTo(d*22,14);x.lineTo(d*18,6);x.fillStyle=R;x.fill()});
 alpha(a*seg(v,.7,1));x.beginPath();x.moveTo(-28,18);x.quadraticCurveTo(0,28,28,18);x.quadraticCurveTo(0,34+o*30,-28,18);x.fillStyle='#2a0540';x.fill();stroke(G,2.5);x.restore()}
function confetti(X,Y,p,n,sp,seed){for(var i=0;i<N(n);i++){var q=rnd(i+seed)*T,d=ease(p)*sp*(.3+rnd(i+seed+9)),s=3+rnd(i+3)*5;x.save();x.translate(X+Math.cos(q)*d,Y+Math.sin(q)*d+p*p*sp*.5);x.rotate(p*9+i);alpha(1-p);x.fillStyle=COL[i%4];x.fillRect(-s/2,-s/4,s,s/2*Math.abs(Math.cos(p*14+i))+1);x.restore()}}
function bez(a,c1,c2,b,t){var u=1-t;return{x:u*u*u*a.x+3*u*u*t*c1.x+3*u*t*t*c2.x+t*t*t*b.x,y:u*u*u*a.y+3*u*u*t*c1.y+3*u*t*t*c2.y+t*t*t*b.y}}
function stream(a,b,p,amp,width){var c1={x:a.x+(b.x-a.x)*.2+amp,y:a.y-amp},c2={x:a.x+(b.x-a.x)*.75-amp,y:b.y+amp*.6},head=ease(p),tail=Math.max(0,head-.45);
 [G,V,C,W].forEach(function(col,k){x.beginPath();for(var i=0;i<=22;i++){var t=tail+(head-tail)*i/22,q=bez(a,c1,c2,b,t),o=k<3?Math.sin(t*22+k*2.09-p*12)*width*1.6*Math.sin(t*Math.PI):0;x[i?'lineTo':'moveTo'](q.x+o,q.y+o*.6)}alpha(k<3?.9:1);stroke(col,k<3?width*.6:width*.35)});
 var q=bez(a,c1,c2,b,head);glow(q.x,q.y,width*6,P,1);poly(q.x,q.y,width*2.4,4,.35,p*14,W,1);
 for(var i=1;i<N(8);i++){var t=head-i*.06;if(t>0){var s=bez(a,c1,c2,b,t);poly(s.x+Math.sin(i*9+p*8)*18,s.y+Math.cos(i*7)*18,5,3+i%3,i%2?.45:1,p*8+i,COL[i%4],1-i/9)}}}
function stage(X,Y,r,p,a){[[1,G,1,[18,8]],[.8,V,-1.6,[4,6]],[.58,P,2.2,[24,6,3,6]]].forEach(function(l){ring(X,Y,r*l[0],l[1],2.5,a,.32,0,l[3]);x.lineDashOffset=0;for(var i=0;i<6;i++){var q=p*T*l[2]+i*T/6;poly(X+Math.cos(q)*r*l[0],Y+Math.sin(q)*r*l[0]*.32,4,4,.4,q,l[1],a)}})}
function cracks(X,Y,len,p,a){for(var i=0;i<N(7);i++){var q=rnd(i+40)*T,px=X,py=Y;x.beginPath();x.moveTo(px,py);for(var j=1;j<=5;j++){var d=len*ease(p)/5;px+=Math.cos(q+(rnd(i*7+j)-.5)*1.6)*d;py+=Math.sin(q+(rnd(i*5+j)-.5)*1.6)*d;x.lineTo(px,py)}alpha(a);stroke(i%2?C:V,4);stroke(W,1)}}
function burst(q,p,big){if(p<=0||p>=1)return;var o=ease(p),r=q.r*big;glow(q.x,q.y,r*(.6+o*2),W,seg(p,0,.05)*(1-seg(p,.05,.25)));glow(q.x,q.y,r*(1+o*1.5),P,1-p);
 ring(q.x,q.y,r*o*2.2,V,9*(1-p),1-p);ring(q.x,q.y,r*ease(seg(p,.12,1))*3,G,4*(1-p),1-p);
 for(var i=0;i<N(14);i++){var a=i*T/14+rnd(i),d=r*o*2.4;x.beginPath();x.moveTo(q.x+Math.cos(a)*d*.5,q.y+Math.sin(a)*d*.5);x.lineTo(q.x+Math.cos(a)*d,q.y+Math.sin(a)*d);alpha(1-p);stroke(i%3?G:W,3*(1-p)+.5)}
 mask(q.x,q.y,r*(.5+o*.8),1,o,(1-seg(p,.25,.7))*.9);confetti(q.x,q.y,p,26,r*2.8,5)}
function label(t,X,Y,a){alpha(a);x.globalCompositeOperation='source-over';x.font='900 '+Math.max(13,Math.min(24,w*.035))+'px sans-serif';x.textAlign='center';x.lineWidth=4;x.strokeStyle='#2a0540';X=Math.max(90,Math.min(w-90,X));x.strokeText(t,X,Y);x.fillStyle=G;x.fillText(t,X,Y);x.globalCompositeOperation='lighter'}
function dim(a){x.globalCompositeOperation='source-over';alpha(a);x.fillStyle='#0c0320';x.fillRect(0,0,w,h);x.globalCompositeOperation='lighter'}

var FX={
basic:[1100,function(p,s,t){var m={x:s.x,y:s.y-s.r*1.1},v=seg(p,0,.3),a=1-seg(p,.55,.72);mask(m.x,m.y,s.r*.8,v,seg(p,.25,.38),a);
 for(var i=0;i<3;i++)ring(m.x,m.y,s.r*(1.1+i*.12),COL[i],2,a*v,.35,p*6+i*2,[14,10]);
 for(i=0;i<N(16);i++){var k=seg(p,i*.008,.34),q=i*2.4,d=s.r*2*(1-k);if(k<1)poly(m.x+Math.cos(q+k*3)*d,m.y+s.r*.3+Math.sin(q+k*3)*d,4,4,.3,q,COL[i%4],k)}
 t.forEach(function(e,n){if(p>.3&&p<.62)stream({x:m.x,y:m.y+s.r*.3},e,seg(p,.3,.6),n%2?-90:90,5);
  var c=seg(p,.58,.65);if(c>0&&c<1)glow(e.x,e.y,e.r*(1.4-c),W,1);burst(e,seg(p,.65,1),1)})}],
skill:[2400,function(p,s,t){var out=1-seg(p,.88,1),up={x:s.x,y:Math.max(s.r*1.6,s.y-s.r*2.2)},a=seg(p,.08,.25)*(1-seg(p,.55,.66));dim(.35*seg(p,0,.1)*out);
 var g=x.createLinearGradient(0,0,0,s.b);g.addColorStop(0,'transparent');g.addColorStop(1,G);alpha(.28*out*(1-seg(p,.55,.7)));x.fillStyle=g;x.beginPath();x.moveTo(s.x-12,0);x.lineTo(s.x+12,0);x.lineTo(s.x+s.r*1.5,s.b);x.lineTo(s.x-s.r*1.5,s.b);x.fill();
 stage(s.x,s.b,s.r*2*ease(seg(p,0,.18)),p,out*(1-seg(p,.6,.72)));
 mask(up.x,up.y+Math.sin(p*20)*4,s.r*1.3,seg(p,.1,.35),.5+.5*Math.sin(p*30),a,Math.sin(p*14)*.14);
 [G,V].forEach(function(c,k){x.beginPath();for(var i=0;i<=50;i++){var q=i/50*T*1.5+p*7+k*Math.PI,d=s.r*(1.5+.3*Math.sin(i*.4));x[i?'lineTo':'moveTo'](up.x+Math.cos(q)*d,up.y+(i/50-.5)*s.r*2+Math.sin(q)*d*.3)}alpha(a);stroke(c,4)});
 for(var i=0;i<N(15);i++){var q=i*T/15+p*(i%3-1)*3,d=s.r*(1.3+(i%3)*.45);poly(up.x+Math.cos(q)*d,up.y+Math.sin(q)*d*.7,5+i%3*2,i%2?5:4,.45,p*6+i,COL[i%4],a)}
 for(i=0;i<6;i++){q=i*T/6-p*4;mask(up.x+Math.cos(q)*s.r*2.4,up.y+Math.sin(q)*s.r*1.2,s.r*.22,1,0,a*.8)}
 var orb=seg(p,.4,.56);if(p<.62)glow(up.x,up.y,s.r*.9*orb,W,orb);
 t.forEach(function(e){var f=seg(p,.55,.74);if(f>0&&f<1){stream(up,e,f,110,3);stream(up,e,f,-110,3)}
  var m=seg(p,.72,.86);mask(e.x,e.y-e.r,e.r*.55,seg(p,.72,.8),.6,m*(1-seg(p,.8,.87))*3);
  var z=seg(p,.83,1);if(z>0){ring(e.x,e.y,e.r*(.4+ease(z)*1.8),G,6*(1-z),1-z);glow(e.x,e.y,e.r*1.7,V,(1-z)*.8);stage(e.x,e.b,e.r*1.2,p,1-z*z);
   for(var i=0;i<N(18);i++){var k=(z*1.5+rnd(i))%1;poly(e.x+(rnd(i+2)-.5)*e.r*2,i<8?e.y-e.r+(e.r*1.2)*z+rnd(i)*20:e.b-k*e.r*2.2,4,5,.45,i,COL[i%4],(1-k)*(1-z*.5))}
   label('Divine Prank',e.x,e.y-e.r*1.2,1-seg(z,.6,1))}})}],
ult:[3800,function(p,s,t){var end=1-seg(p,.86,.97),cx=w/2,cy=h*.3,R0=Math.min(w,h)*.2,live=seg(p,.04,.2)*(1-seg(p,.8,.92)),spin=p*6+Math.pow(seg(p,.4,.62),2)*9;
 var blink=seg(p,.585,.6)*(1-seg(p,.62,.64));dim((.72*seg(p,0,.12))*end);
 ring(cx,cy,R0*ease(seg(p,.02,.16))*1.2,G,5,1-seg(p,.16,.3));
 alpha(live);x.strokeStyle=V;x.lineWidth=10;x.strokeRect(5,5,w-10,h-10);
 /* background: constellations, reality cracks, orbit rings */
 for(var i=0;i<N(36);i++){var X=rnd(i)*w,Y=rnd(i+50)*h*.75;poly(X,Y+Math.min(p,.2)*60,3+rnd(i+1)*4,4,.25,0,G,live*(.5+.5*Math.sin(p*30+i)));if(i%5){x.beginPath();x.moveTo(X,Y+12);x.lineTo(rnd(i-1)*w,rnd(i+49)*h*.75+12);alpha(live*.15);stroke(G,1)}}
 if(p>.22)cracks(cx,cy,Math.max(w,h)*.55,seg(p,.22,.4),.55*live);
 for(i=0;i<4;i++)ring(cx,cy,R0*(1.35+i*.42)*ease(seg(p,.18+i*.03,.34+i*.03)),COL[i],3,live*.8,.45+i*.14,spin*(i%2?-.3:.3)+i,[30,12,4,12]);
 /* midground: ribbons, tilted reality shards, fireworks */
 var r=seg(p,.2,.34)*(1-seg(p,.66,.76));
 for(i=0;i<N(6);i++){x.beginPath();for(var j=0;j<=30;j++){var u=j/30;x[j?'lineTo':'moveTo'](u*w,h*(.12+i*.14)+Math.sin(u*7+spin+i)*h*.07*(i%2?1:-1))}x.setLineDash([w*.4,w*.6]);x.lineDashOffset=-spin*w*.12*(1+i*.1);alpha(r);stroke(COL[i%4],5);x.setLineDash([])}
 for(i=0;i<N(14);i++){var pull=seg(p,.45,.6),X2=rnd(i+7)*w,Y2=rnd(i+8)*h;X2+=(cx-X2)*pull;Y2+=(cy-Y2)*pull;x.save();x.translate(X2,Y2);x.rotate(spin*.3+i);x.scale(Math.cos(spin+i),1);alpha(r*.6*(1-pull*.5));x.beginPath();x.moveTo(-18,-12);x.lineTo(22,-4);x.lineTo(-4,20);x.closePath();stroke(i%2?C:P,2);x.restore()}
 for(i=0;i<N(5);i++){var f=seg(p,.22+i*.05,.34+i*.05),fx=w*(.1+.2*i),fy=h*(.18+rnd(i+3)*.3);if(f>0&&f<1){glow(fx,h-(h-fy)*ease(f),10,G,1)}var b=seg(p,.34+i*.05,.5+i*.05);if(b>0&&b<1)confetti(fx,fy,b,28,R0,i*31)}
 /* the great mask */
 var m=seg(p,.08,.36),rev=seg(p,.46,.58),ma=(1-seg(p,.78,.86))*(1-blink);
 ring(cx,cy,R0*1.25,G,8*rev,rev*ma);glow(cx,cy,R0*(1.4+rev),V,.5*m*ma);
 mask(cx,cy,R0*(1+.08*Math.sin(seg(p,.46,.62)*T*3)),m,Math.max(seg(p,.3,.38)*.4,rev),ma);
 for(i=0;i<N(8);i++){var q=spin*.5+i*T/8;mask(cx+Math.cos(q)*R0*1.9,cy+Math.sin(q)*R0*.85,R0*.14,1,.3,r)}
 var c=seg(p,.44,.585);if(c>0&&c<1)for(i=0;i<N(24);i++){q=i*T/24;var d=(1-((c*3+rnd(i))%1))*Math.max(w,h)*.6+R0*.4;x.beginPath();x.moveTo(cx+Math.cos(q)*d,cy+Math.sin(q)*d);x.lineTo(cx+Math.cos(q)*(d+40),cy+Math.sin(q)*(d+40));alpha(c);stroke(COL[i%4],3)}
 if(blink>0){x.globalCompositeOperation='source-over';alpha(blink);x.fillStyle='#000';x.fillRect(0,0,w,h);x.globalCompositeOperation='lighter'}
 /* punchline beam + per-target impact */
 var f2=seg(p,.63,.74),fade=1-seg(p,.76,.83),o={x:cx,y:cy+R0*.4};
 t.forEach(function(e,n){if(f2>0&&fade>0){var ex=o.x+(e.x-o.x)*ease(f2),ey=o.y+(e.y-o.y)*ease(f2),L=Math.hypot(ex-o.x,ey-o.y),A=Math.atan2(ey-o.y,ex-o.x);
   x.save();x.translate(o.x,o.y);x.rotate(A);[[34,V],[22,P],[13,G],[6,W]].forEach(function(l){alpha(fade*.8);x.beginPath();x.moveTo(0,0);x.lineTo(L,0);stroke(l[1],l[0]*fade)});
   [C,P,G].forEach(function(col,k){x.beginPath();for(var j=0;j<=36;j++){var d=L*j/36,y=Math.sin(j*.7-p*90+k*2.09)*26;x[j?'lineTo':'moveTo'](d,y)}alpha(fade);stroke(col,3)});
   for(var j=1;j<4;j++){var k=(f2*1.6+j/4)%1;ring(L*k,0,30+k*18,COL[j],2,fade,2,0);mask(L*k,Math.sin(k*12+n)*34,18,1,.8,fade)}x.restore()}
  var z=seg(p,.72,.93);burst(e,z,1.5);if(z>0&&z<1){cracks(e.x,e.y,e.r*2.6,seg(z,0,.3),1-z);for(var i=0;i<N(10);i++){var X=e.x+(rnd(i+n)-.5)*e.r*4,Y=e.y-e.r*2+z*e.r*4*(.6+rnd(i));poly(X,Y,6,5,.45,z*6,COL[i%4],1-z);x.beginPath();x.moveTo(X,Y);x.lineTo(X,Y-26);stroke(G,1.5)}}});
 /* final encore */
 var fin=seg(p,.84,.91);if(p<.91)mask(cx,cy,R0*.4,1,1,fin);var br=seg(p,.91,1);if(br>0){glow(cx,cy,R0*(1-br),G,1-br);confetti(cx,cy,br,60,R0*1.6,99);ring(cx,cy,R0*ease(br)*1.5,V,4,1-br)}
 label("Aha's Divine Comedy",cx,h*.08+10,seg(p,.1,.18)*(1-seg(p,.6,.66)))}],
instant:[1300,pass('AHA INSTANT',true)],
fua:[900,pass('Emanator follow-up')],
full:[900,pass('Punchline MAX')],
gain:[750,function(p,s,t){var e=t[0],a=1-seg(p,.8,1),q={x:s.x,y:s.y-s.r},k=ease(seg(p,.45,1));poly(q.x+(e.x-q.x)*k,q.y+(e.y-q.y)*k-Math.sin(k*Math.PI)*30,11-4*k,5,.45,p*T*2,G,a);ring(e.x,e.y,30*seg(p,.8,1),G,3,1-seg(p,.8,1))}],
use:[700,function(p,s,t){for(var i=0;i<N(10);i++){var k=seg(p,i*.04,.6+i*.04),e=t[0];if(k<1)poly(e.x+(s.x-e.x)*k+Math.sin(k*Math.PI)*(i-5)*9,e.y+(s.y-e.y)*k,6,4,.35,p*9+i,COL[i%4],1)}glow(e.x,e.y,45,V,1-p)}]};
function pass(name,big){return function(p,s,t){var a=1-seg(p,.7,1),y=s.y-s.r;mask(s.x,y,s.r*(big?.9:.6),seg(p,0,.25),.7,a,Math.sin(p*12)*.15);ring(s.x,y,s.r*ease(p)*2,G,4,1-p);ring(s.x,y,s.r*ease(seg(p,.1,1))*1.6,V,7,a*(1-p));
 t.forEach(function(e,i){var f=seg(p,.2,.6);if(f>0&&f<1)stream({x:s.x,y:y},e,f,i%2?-50:50,2.5);var z=seg(p,.58,1);if(z>0){ring(e.x,e.y,e.r*ease(z)*1.4,P,5*(1-z),1-z);poly(e.x,e.y,e.r*.5*(1-z),4,.2,z*3,W,1-z)}});
 label(name,s.x,y-s.r*.9,a)}}

function cleanup(){if(raf)cancelAnimationFrame(raf);raf=0;jobs=[];queue=[];if(cv){cv.remove();cv=x=null}}
function off(){try{return window.GachaArena.CombatVFX.Settings.get()==='off'}catch(e){return false}}
function tick(now){
 if(!anchor||!anchor.isConnected||!anchor.getClientRects().length||document.hidden){cleanup();return}
 var major=jobs.some(function(j){return j.major});
 if(!major&&queue.length){var q=queue.shift();q.t0=now;jobs.push(q)}
 if(!jobs.length){cleanup();return}
 var d=Math.min(devicePixelRatio||1,low?1:1.5);if(w!==innerWidth||h!==innerHeight||!cv.width){w=innerWidth;h=innerHeight;cv.width=w*d;cv.height=h*d}
 x.setTransform(d,0,0,d,0,0);x.clearRect(0,0,w,h);
 jobs=jobs.filter(function(j){var p=(now-j.t0)/j.dur;if(p>=1)return false;var s=find(j.from),t=j.to.map(find).filter(Boolean);if(!s||!t.length)return false;
  x.save();x.globalCompositeOperation='lighter';x.lineCap='round';
  if(j.still){var e=pt(t[0]);mask(e.x,e.y,e.r*.7,1,.5,.9)}else{FX[j.k][1](p,pt(s),t.map(pt));window.P10&&P10.a(j.k,x,p,pt(s),t.map(pt),low,w,h)}x.restore();return true});
 raf=requestAnimationFrame(tick)}
function play(k,from,to,card){if(off()||!FX[k])return;anchor=card;low=innerWidth<700||(navigator.hardwareConcurrency||8)<=4;
 var still=matchMedia('(prefers-reduced-motion: reduce)').matches,major=k==='basic'||k==='skill'||k==='ult'||k==='instant';
 var j={k:k,from:from,to:to&&to.length?to:[from],major:major,still:still,dur:still?500:FX[k][0]*(low&&k==='ult'?.8:1),t0:performance.now()};
 if(!cv){cv=document.createElement('canvas');cv.setAttribute('aria-hidden','true');cv.style.cssText='position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:2147483300;pointer-events:none';document.body.appendChild(cv);x=cv.getContext('2d');w=0}
 if(major){if(queue.length<4)queue.push(j)}else{jobs=jobs.filter(function(o){return o.k!==k});jobs.push(j)}
 if(!raf)raf=requestAnimationFrame(tick)}
/* called on every card render; reads synced state only, so host and client each draw locally */
function sync(ch,card,badge){var m=ch.metadata,id=ch.instanceId,fx=m.ahaFx;
 var isAha=ch.characterId==='hsr.aha',W2=m.ahaW||0,old=card.ahaPrev;
 if(isAha){var bar=document.createElement('span');bar.className='aha-w';bar.innerHTML='<i style="width:'+Math.min(100,W2*10)+'%"></i>';badge.appendChild(bar);badge.classList.toggle('aha-ready',W2>=8)}
 card.ahaPrev={w:W2,f:m.ahaFull?1:0,s:fx?fx.s:0};if(!old)return;
 if(fx&&fx.s>old.s)fx.q.forEach(function(e){if(e.s>old.s)play(e.k,id,e.t,card)});
 if(isAha&&W2!==old.w){badge.classList.remove('aha-pulse');void badge.offsetWidth;badge.classList.add('aha-pulse');play(W2>old.w?'gain':'use',id,[id],card)}
 if(isAha&&m.ahaFull&&!old.f)play('full',id,[id],card)}
return{sync:sync,cleanup:cleanup,play:play,FX:FX,
 basic:function(a,t,c){play('basic',a,t,c)},skill:function(a,t,c){play('skill',a,t,c)},ultimate:function(a,t,c){play('ult',a,t,c)},
 wishpowerGain:function(a,c){play('gain',a,[a],c)},wishpowerConsume:function(a,c){play('use',a,[a],c)},passive:function(a,t,c){play('fua',a,t,c)}};
})();
