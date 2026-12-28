
(function(){"use strict";var W=window,D=document,T=Math.PI*2,cv,x,acts=[],raf=0,w,h,tail=0,prev={};
var PINK="#ff9fd0",PEARL="#fff4fb",LAV="#c5a8ff",SKY="#a9e4ff",GOLD="#f7dfa5";
function off(){var G=W.GachaArena;return !!(G&&G.CombatVFX&&G.CombatVFX.Settings.get()==="off");}
function calm(){return !!(W.matchMedia&&W.matchMedia("(prefers-reduced-motion: reduce)").matches);}
function ensure(){var b=D.getElementById("gaBattle");if(!b)return false;if(!cv||!cv.isConnected){cv=D.createElement("canvas");cv.style.cssText="position:absolute;inset:0;width:100%;height:100%;z-index:31;pointer-events:none";b.appendChild(cv);x=cv.getContext("2d");}
w=cv.clientWidth;h=cv.clientHeight;if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h;}return true;}
function stop(){acts=[];tail=0;if(raf)cancelAnimationFrame(raf);raf=0;if(cv)cv.remove();cv=null;}
function cl(v){return v<0?0:v>1?1:v;}function out(p){return 1-Math.pow(1-cl(p),3);}
function frame(now){raf=0;if(!cv||!cv.isConnected)return stop();x.clearRect(0,0,w,h);acts=acts.filter(function(a){var p=(now-a.t)/a.d;if(p>=1)return false;if(p>=0){x.save();x.globalAlpha=cl(Math.min(p*5,(1-p)*3));a.f(p);x.restore();}return true;});if(acts.length)raf=requestAnimationFrame(frame);else stop();}
function add(at,d,f){if(acts.length>90)return;acts.push({t:performance.now()+at,d:d,f:f});if(!raf)raf=requestAnimationFrame(frame);}
function pos(id){var e=D.querySelector('#gaBattle [data-aha-id="'+id+'"]');if(!e)return{x:w/2,y:h/2,h:80};var a=e.getBoundingClientRect(),b=cv.getBoundingClientRect();return{x:a.left-b.left+a.width/2,y:a.top-b.top+a.height*.42,h:a.height};}
function n(k){return w<600?Math.ceil(k/2):k;}
function ink(c,l){x.strokeStyle=x.fillStyle=c;x.lineWidth=l||1.4;x.lineCap="round";x.shadowColor=c;x.shadowBlur=w<600?4:11;}
function ell(c,r,sq,rot,span){x.beginPath();x.ellipse(c.x,c.y,Math.max(0,r),Math.max(0,r*sq),rot||0,0,span===undefined?T:T*cl(span));x.stroke();}
function seg(a,b,c,d){x.beginPath();x.moveTo(a,b);x.lineTo(c,d);x.stroke();}
function at(c,a,r,sq){return{x:c.x+Math.cos(a)*r,y:c.y+Math.sin(a)*r*(sq||1)};}
function petal(q,s,a,c){ink(c,1);x.save();x.translate(q.x,q.y);x.rotate(a);x.beginPath();x.moveTo(0,0);x.bezierCurveTo(s*.2,-s*.7,s,-s*.55,s*1.1,-s*.1);x.lineTo(s*.9,0);x.lineTo(s*1.1,s*.1);x.bezierCurveTo(s,s*.55,s*.2,s*.7,0,0);x.fill();x.restore();}
function shard(q,s,a,c){ink(c||SKY,1);x.save();x.translate(q.x,q.y);x.rotate(a);x.beginPath();x.moveTo(0,-s);x.lineTo(s*.5,-s*.1);x.lineTo(s*.18,s);x.lineTo(-s*.45,s*.2);x.closePath();x.stroke();x.globalAlpha*=.3;x.fill();x.restore();}
function star(q,s,c){ink(c,1);x.beginPath();for(var i=0;i<8;i++){var r=i%2?s*.22:s,p=at(q,i*T/8,r);x[i?"lineTo":"moveTo"](p.x,p.y);}x.fill();}
function heart(q,s,c){ink(c,1.6);x.beginPath();x.moveTo(q.x,q.y+s);x.bezierCurveTo(q.x-s*1.7,q.y-s*.2,q.x-s*.6,q.y-s*1.3,q.x,q.y-s*.35);x.bezierCurveTo(q.x+s*.6,q.y-s*1.3,q.x+s*1.7,q.y-s*.2,q.x,q.y+s);x.stroke();}
/* memory seal: drawn progressively, layer by layer */
function seal(c,r,k,rot,sq){sq=sq||1;ink(GOLD,1.2);ell(c,r,sq,0,k*1.6);ell(c,r*.88,sq,0,k*1.4-.2);var i;for(i=0;i<n(12);i++){if(i/n(12)>k)break;var a=rot+i*T/n(12);ink(i%2?PINK:LAV,1.2);var p=at(c,a,r*.88,sq),q=at(c,a+.5,r*.45,sq),z=at(c,a+1.05,r*.88,sq);x.beginPath();x.moveTo(p.x,p.y);x.quadraticCurveTo(q.x,q.y,z.x,z.y);x.stroke();star(at(c,a,r,sq),3.5,PEARL);}ink(PEARL,1);ell(c,r*.4,sq,0,k*2-.6);}
function bloom(c,r,k,rot,c1){for(var l=0;l<3;l++)for(var i=0;i<5;i++){x.save();x.globalAlpha*=.75-l*.12;petal(c,r*(1-l*.27)*out(k*1.4-l*.15),rot+i*T/5+l*.62,l?l>1?PEARL:PINK:c1||LAV);x.restore();}}
/* curved silk ribbon with delayed layers */
function silk(a,b,p,bend,c){[[c,6,0,.35],[PINK,2.5,.08,.8],[PEARL,1,.14,1]].forEach(function(l){var head=out(p*1.5-l[2]),base=x.globalAlpha;x.save();x.globalAlpha=base*l[3];ink(l[0],l[1]);x.beginPath();for(var i=0;i<=28;i++){var k=Math.max(0,head-.65)+(head-Math.max(0,head-.65))*i/28,s=Math.sin(k*3.14),q={x:a.x+(b.x-a.x)*k+Math.sin(k*7+p*5)*9*s,y:a.y+(b.y-a.y)*k-bend*s+Math.cos(k*8+p*6)*8*s};x[i?"lineTo":"moveTo"](q.x,q.y);}x.stroke();x.restore();});}
function scatter(c,p,r,k,kind){for(var i=0;i<n(k);i++){var a=i*2.399,q=at(c,a,r*out(p)*(.35+(i*.37)%1*.65));q.y+=45*p*p;if(kind===0)petal(q,9,a+p*6,i%2?PINK:PEARL);else if(kind===1)shard(q,7,a+p*5,i%2?SKY:LAV);else star(q,5*(1-p)+1,i%2?GOLD:PEARL);}}
function ripple(c,p,r,col){for(var i=0;i<3;i++){var q=cl(p*1.5-i*.2);if(!q)continue;ink(i?col:PEARL,3*(1-q)+.5);ell(c,r*out(q),.42);}}
function bow(c,ang,s,draw){x.save();x.translate(c.x,c.y);x.rotate(ang);[-1,1].forEach(function(d){ink(PINK,4);x.beginPath();x.moveTo(8,d*4);x.bezierCurveTo(s*.55,d*s*.3,0,d*s*.75,-s*.3,d*s);x.stroke();ink(GOLD,1.2);x.stroke();petal({x:2,y:d*s*.45},s*.28,d*2.4,LAV);});var back=-s*.3-s*.45*draw;ink(PEARL,.8);seg(-s*.3,-s,back,0);seg(back,0,-s*.3,s);ink(PEARL,3);seg(back,0,back+s*1.15,0);heart({x:0,y:0},6,PEARL);star({x:back+s*1.15,y:0},9,PEARL);x.restore();}
function arrow(a,b,p,bend,s){var k=p*p,q=function(k){return{x:a.x+(b.x-a.x)*k,y:a.y+(b.y-a.y)*k-bend*Math.sin(k*3.14)};};for(var l=0;l<3;l++){ink([PEARL,PINK,LAV][l],(3-l)*s);x.beginPath();for(var i=0;i<=12;i++){var z=q(cl(k-i*(.018+l*.008)));x[i?"lineTo":"moveTo"](z.x,z.y+(l-1)*4*i/12);}x.stroke();}var head=q(k);star(head,13*s,PEARL);heart(head,7*s,PINK);}
function dim(k){x.save();x.globalAlpha*=k;x.fillStyle="#190b33";x.fillRect(0,0,w,h);x.restore();}
function lace(c,r,k,rot,sq){sq=sq||1;[1,.76,.5,.27].forEach(function(f,l){var q=cl(k*1.8-l*.25);if(!q)return;ink([GOLD,PINK,LAV,PEARL][l],1.3-l*.15);ell(c,r*f,sq,rot*(l%2?-1:1),q);var m=n(16-l*2);for(var i=0;i<m*q;i++){var a=rot*(l%2?-1:1)+i*T/m,u=at(c,a,r*f,sq),v=at(c,a+T/m,r*f,sq),z=at(c,a+T/m/2,r*f*1.16,sq);x.beginPath();x.moveTo(u.x,u.y);x.quadraticCurveTo(z.x,z.y,v.x,v.y);x.stroke();}});}
function rose(c,r,k,rot){for(var i=n(26)-1;i>=0;i--){var f=(i+1)/n(26),o=out(k*1.6-f*.6);if(!o)continue;var a=rot+i*2.399,q=at(c,a,r*f*.35*o,.8);x.save();x.globalAlpha*=.45+.4*(1-f);petal(q,r*(.25+.6*f)*o,a,f<.3?PEARL:f<.7?PINK:LAV);x.restore();}}
function prism(c,s,a){for(var i=0;i<6;i++){var g=a+i*T/6;shard(at(c,g,s),s*(i%2?.45:.72),g+1.57,i%2?SKY:PINK);}star(c,s*.35,PEARL);}
function memo(c,s,a,col){x.save();x.translate(c.x,c.y);x.rotate(a);ink(col,1.2);x.strokeRect(-s,-s*1.35,s*2,s*2.7);var g=x.globalAlpha;x.globalAlpha=g*.18;x.fillRect(-s,-s*1.35,s*2,s*2.7);x.globalAlpha=g;heart({x:0,y:-s*.2},s*.35,PEARL);seg(-s,s*.8,s,s*.45);x.restore();}
function crescent(a,b,p,bend){for(var l=4;l>=0;l--){var k=cl(p-l*.055),e=k*k*(3-2*k),q={x:a.x+(b.x-a.x)*e,y:a.y+(b.y-a.y)*e-bend*Math.sin(e*3.14)};x.save();x.globalAlpha*=1-l*.18;x.translate(q.x,q.y);x.rotate(Math.atan2(b.y-a.y,b.x-a.x));[[PINK,7],[PEARL,2.5]].forEach(function(z){ink(z[0],z[1]*(1-l*.15));x.beginPath();x.moveTo(-10,-25);x.quadraticCurveTo(24,0,-10,25);x.stroke();});x.restore();}}
function basic(a,t){var g={x:a.x,y:a.y-38};
add(0,420,function(p){for(var i=0;i<n(12);i++){var q=at(a,i*2.4+p*5,70*(1-out(p))+8,.7);i%2?shard(q,6,i+p*4,PINK):petal(q,8,i+p*6,PEARL);}prism(g,13*out(p),p*3);});
add(330,430,function(p){crescent(g,t,p,34);});
add(700,600,function(p){if(p<.45){lace(t,28,p*2.5,p*2);prism(t,16,-p*4);}else{var q=(p-.45)/.55;scatter(t,q,62,14,1);for(var i=0;i<6;i++){var z=i*T/6;petal(at(t,z,14+48*out(q),.6),20*(1-q),z,PINK);}ripple(t,q,72,SKY);}});}
function skill(a,t){var self=Math.abs(a.x-t.x)+Math.abs(a.y-t.y)<4,f={x:t.x,y:t.y+t.h*.3},s={x:a.x,y:a.y-14};
add(0,800,function(p){lace({x:a.x,y:a.y+a.h*.3},64,p*1.3,p*1.6,.38);rose({x:a.x,y:a.y-a.h*.4},24,p,p);scatter(a,1-p,80,10,2);});
add(380,900,function(p){var bx=self?80:55;silk(s,t,p,bx,LAV);silk(s,t,p,self?-45:-bx*.4,SKY);for(var i=0;i<n(6);i++){var k=cl(p*1.5-i*.11);if(k>0&&k<1)memo({x:s.x+(t.x-s.x)*k,y:s.y+(t.y-s.y)*k-bx*Math.sin(k*3.14)},6,Math.sin(k*9+i)*.5,i%2?PINK:PEARL);}});
add(980,950,function(p){lace(f,58,p*1.7,-p*2,.36);[-1,1].forEach(function(d){silk({x:f.x+d*34,y:f.y},{x:t.x,y:t.y-55},p,d*14,GOLD);});for(var i=0;i<n(9);i++){var g=i*T/9+p*5;petal({x:t.x+Math.cos(g)*46,y:f.y+Math.sin(g)*15-70*out(p)},11,g+1.6,i%2?PINK:PEARL);}rose({x:t.x,y:t.y-t.h*.45},22,p,-p);ripple(t,cl(p*2-1),76,GOLD);});
add(1650,600,function(p){for(var i=0;i<n(7);i++){var k=out(p*1.35-i*.05);shard({x:t.x+(a.x-t.x)*k,y:t.y+(a.y-t.y)*k-44*Math.sin(k*3.14)},6,i+p*5,LAV);}});}
function advance(t,d){add(d,1300,function(p){var g=x.createRadialGradient(t.x,t.y,12,t.x,t.y,100);g.addColorStop(0,"#170a3899");g.addColorStop(1,"#170a3800");x.fillStyle=g;x.fillRect(t.x-100,t.y-100,200,200);
var sp=-p*p*p*34,i;lace(t,54,p*2.4,sp*.15);for(var l=0;l<2;l++){var dir=l?-1:1;ink(l?LAV:SKY,2);for(i=0;i<12;i++){var a=i*T/12+sp*.3*dir;seg(t.x+Math.cos(a)*(62+l*14),t.y+Math.sin(a)*(62+l*14),t.x+Math.cos(a)*(69+l*14),t.y+Math.sin(a)*(69+l*14));}x.beginPath();x.arc(t.x,t.y,66+l*14,sp*.25*dir,sp*.25*dir+2);x.stroke();}
for(i=0;i<n(8);i++){var b=i*T/8+sp*.2;shard(at(t,b,90*(1-p)+22),6,b,PEARL);}[[sp,32],[sp/12,44]].forEach(function(z){ink(PEARL,2);var e=at(t,z[0]-1.57,z[1]);seg(t.x,t.y,e.x,e.y);});});
add(d+1150,500,function(p){ripple(t,p,100,GOLD);prism(t,30*out(p),p);ink(GOLD,3);for(var i=0;i<3;i++){var y=t.y+28-i*14-42*out(p);seg(t.x-14,y+10,t.x,y);seg(t.x,y,t.x+14,y+10);}});}
/* keep cards and bars readable under the full-screen memory space */
function holes(){var b=cv.getBoundingClientRect();x.save();x.shadowBlur=0;x.globalCompositeOperation="destination-out";x.globalAlpha=.7;x.fillStyle="#000";D.querySelectorAll("#gaBattle [data-aha-id]").forEach(function(e){var r=e.getBoundingClientRect();x.fillRect(r.left-b.left,r.top-b.top,r.width,r.height);});x.restore();}
function ult(a,ts){var m={x:w/2,y:h*.38},R=Math.min(w*.4,h*.28);
/* 1-2 silence, then endless memory space */
add(0,5800,function(p){x.globalAlpha=cl(Math.min(p*6,(1-p)*6));var g=x.createLinearGradient(0,0,0,h);g.addColorStop(0,"#0d0828e6");g.addColorStop(.6,"#3d2566d4");g.addColorStop(1,"#a8739f99");x.fillStyle=g;x.fillRect(0,0,w,h);var i,drift=cl(p*5-1);for(i=0;i<n(56);i++)star({x:(i*137.5)%w,y:(i*91.7)%h},(i%4?1.5:3)*(1+.4*Math.sin(p*25*drift+i)),i%5?PEARL:SKY);for(i=0;i<n(14);i++){var z=1+i%3;shard({x:(i*173)%w,y:((i*97-p*drift*90*z)%h+h)%h},5*z*z*.7+3,i+p*drift*z,i%2?LAV:SKY);petal({x:(i*83+p*drift*70*z)%w,y:(i*59)%h},5+z*3,i+p*drift*4,PINK);}ink(SKY,1);for(i=1;i<7;i++)ell({x:w/2,y:h*.9},w*.1*i+Math.sin(p*18-i)*5,.12);holes();});
add(0,1100,function(p){var g=x.createRadialGradient(a.x,a.y,0,a.x,a.y,100);g.addColorStop(0,"#fff4fb99");g.addColorStop(1,"#fff4fb00");x.fillStyle=g;x.fillRect(a.x-100,a.y-100,200,200);ripple(a,1-p,120,SKY);});
add(900,1900,function(p){silk({x:0,y:h*.75},m,p,100,LAV);silk({x:w,y:h*.6},m,p,120,SKY);silk({x:0,y:h*.2},{x:w,y:h*.45},p,-60,PINK);});
/* 3 manifestation: layered crest, crystals assemble */
add(1700,2500,function(p){lace(m,R*(.8+.2*out(p)),p*1.4,p*1.3);for(var i=0;i<n(18);i++){var g=i*T/18-p*1.5;shard(at(m,g,R*(2.2-1.05*out(p*1.7))),12,g+1.57,i%2?PINK:PEARL);}if(p>.35)prism(m,R*.5*out((p-.35)*2),-p*2);});
/* 4 eternal moment: giant blooms and tilted rings */
add(2900,1500,function(p){for(var i=0;i<4;i++){ink([LAV,SKY,PINK,GOLD][i],1.5);ell(m,R*(1.05+i*.14)*out(p*2),.18+i*.13,i*.8+p*(i%2?-2:2));}rose(m,R*.95,p,p*.8);rose({x:w*.06,y:h*.92},R*.9,p,-p);rose({x:w*.94,y:h*.08},R*.7,p-.12,p);ripple(m,p,w*.65,PEARL);for(i=0;i<n(20);i++)petal({x:(i*97+p*300)%(w+40)-20,y:(i*53+p*220)%h},8+i%3*5,i+p*6,i%2?PINK:PEARL);});
/* 5 blessing for each ally, Energy marks only for the others */
ts.forEach(function(t,i){var self=Math.abs(t.x-a.x)+Math.abs(t.y-a.y)<4;add(4100+i*100,1000,function(p){silk(m,t,cl(p*1.4),i%2?70:-40,i%2?SKY:LAV);if(p>.4){var q=(p-.4)/.6,f={x:t.x,y:t.y+t.h*.3};lace(f,44,q*1.8,q,.38);rose({x:t.x,y:t.y-t.h*.4},17,q,i);for(var j=0;j<n(8);j++)shard(at(t,j*T/8+q*3,60*(1-out(q))+16),5,j,PEARL);}});
if(!self)add(4850+i*80,600,function(p){ink("#8fffe0",2.5);for(var j=0;j<3;j++){var u=t.x+(j-1)*18,v=t.y+38-70*cl(p*1.4-j*.1);x.beginPath();x.moveTo(u+3,v-16);x.lineTo(u-3,v-7);x.lineTo(u+2,v-7);x.lineTo(u-3,v+2);x.stroke();}});});
/* 6 afterglow */
add(5000,900,function(p){for(var i=0;i<n(28);i++){var q={x:(i*113)%w+Math.sin(p*5+i)*12,y:(i*67)%h+80*p};i%2?petal(q,9,i+p*3,PINK):star(q,5*(1-p)+1,PEARL);}});}
function rewrite(a,t){add(0,1450,function(p){silk({x:a.x,y:a.y},t,p,85,GOLD);for(var i=3;i>0;i--){var j=cl(p*2.2-(3-i)*.25),back=cl(p*3-2);x.save();x.globalAlpha*=.35+.2*(3-i);memo({x:t.x+(i-2)*52*out(j)*(1-back),y:t.y-(1-out(j))*40},24,(i-2)*.22*(1-back),[PEARL,SKY,LAV][i-1]);x.restore();}var sp=-p*p*20;lace(t,68,p*2,sp*.2);ink(GOLD,2.5);var e=at(t,sp,50);seg(t.x,t.y,e.x,e.y);});
add(1300,700,function(p){rose(t,56,p*1.4,-p*2);ripple(t,p,125,PEARL);scatter(t,p,105,16,1);ink(PEARL,4*(1-p)+.5);seg(t.x-95*out(p),t.y,t.x+95*out(p),t.y);});}
function quiet(ts,c){add(0,500,function(){ink(c||PINK,2.5);ts.forEach(function(t){ell(t,38,1);heart(t,9,PEARL);});});}
function run(evs){evs.forEach(function(e){var type=e.eventType;if(off())return;var mine=/^cyrene\./.test(e.skillId||"");
if(type==="ACTION_USED"&&!mine)return;if(!ensure())return;var a=pos(e.actorId),ids=e.targetIds||[],ts=(ids.length?ids:[e.actorId]).map(pos),now=performance.now();
if(type==="DAMAGE_DEALT"){if(e.data&&e.data.isCrit&&!calm())add(850,550,function(p){var t=ts[0];star(t,60*out(p*2)*(1-p)+8,GOLD);ripple(t,p,110,GOLD);scatter(t,p,90,12,2);});return;}
if(type==="TIMELINE_ADVANCED"){if(calm())quiet(ts,GOLD);else advance(ts[0],Math.max(0,tail-now-300));return;}
var k=e.skillId.slice(7);if(calm()){quiet(ts);return;}
if(k==="basic"){basic(a,ts[0]);tail=now+1000;}else if(k==="skill"){skill(a,ts[0]);tail=now+1500;}else if(k==="ult"){ult(a,ts);tail=now+4900;}else if(k==="rewrite"){rewrite(a,ts[0]);tail=now+1300;}});}
/* ---- card layer: idle, Memories, buffs ---- */
function style(){if(D.getElementById("cy-css"))return;var s=D.createElement("style");s.id="cy-css";s.textContent=".cy-idle,.cy-buff{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible;z-index:6}.cy-idle .f{animation:cyF 3.6s ease-in-out infinite}.cy-idle .s{fill:none;stroke-dasharray:28 14;animation:cyS 5s linear infinite}.cy-buff{border-radius:10px;animation:cyG 2.8s ease-in-out infinite}.cy-buff span{position:absolute;right:2px;top:2px;font:700 11px sans-serif;color:#fff4fb;text-shadow:0 0 5px #ff5fb0}@keyframes cyF{50%{transform:translateY(-5px);opacity:.35}}@keyframes cyS{to{stroke-dashoffset:-84}}@keyframes cyG{50%{opacity:.45}}@media(prefers-reduced-motion:reduce){.cy-idle *,.cy-buff{animation:none!important}}";D.head.appendChild(s);}
function idle(el,key,v){var o=el.querySelector(":scope>.cy-idle");if(o&&o.dataset.k===key)return;if(o)o.remove();if(!key)return;var s=D.createElementNS("http://www.w3.org/2000/svg","svg"),full=v>=12,k=Math.min(1,v/12),i,b="";s.setAttribute("class","cy-idle");s.setAttribute("viewBox","0 0 100 100");s.setAttribute("preserveAspectRatio","none");s.dataset.k=key;
b+='<path class="s" d="M2 74C25 98 78 56 98 30" stroke="#ff9fd0" stroke-width="1"/><path class="s" d="M2 68C30 92 70 66 98 40" stroke="#c5a8ff" stroke-width=".6"/>';
if(v)b+='<path d="M4 48C-4 -4 104 -4 96 48" fill="none" stroke="#f7dfa5" pathLength="100" stroke-dasharray="'+k*100+' 100" stroke-width="'+(full?2:1)+'"/>';
for(i=0;i<3+Math.floor(v/3);i++){var px=i%2?93-(i*3)%8:4+(i*4)%8,py=12+(i*23)%74;b+='<path class="f" style="animation-delay:-'+i*.55+'s" fill="'+(i%2?"#a9e4ff":"#ffb8dc")+'" d="M'+px+" "+py+(i<v/3?"l3 4-2 6-3-5z":"q6-4 7 2q-5 4-7-2z")+'"/>';}
if(full)b+='<path class="f" fill="#fff4fb" stroke="#ff9fd0" d="M50 1l2 5 6 1-6 2-2 6-2-6-6-2 6-1z"/>';s.innerHTML=b;el.appendChild(s);}
var IDS=["cy_dmg","cy_cd","cy_ult","cy_ultcd"],COL=[PINK,GOLD,LAV,SKY],ICON=["❀","✦","♡","✧"];
function sync(ch,el){var id=ch.instanceId,m=ch.metadata,me=ch.characterId==="hsr.cyrene",v=m.cyMem||0,o=prev[id],live=ch.alive!==false&&!ch.defeated;el.dataset.ahaId=id;if(!el.style.position)el.style.position="relative";style();
var has=IDS.map(function(k){return live&&(ch.statusEffects||[]).some(function(s){return s.effectId===k;});});prev[id]={v:v,has:has};
var tag=el.querySelector(":scope>.cy-tag"),text=me?"🌸 "+v+"/24"+(v>=12&&(m.cyUse||0)<2?" · Rewrite!":""):m.cyX?"⏳ Rewritten":"";
if(text){if(!tag){tag=D.createElement("div");tag.className="cy-tag";tag.style.cssText="position:absolute;left:2px;bottom:2px;z-index:7;font:700 10px sans-serif;color:#fff0f8;background:#4a1650dd;border:1px solid #ff9fd6;border-radius:8px;padding:1px 5px;pointer-events:none;transition:box-shadow .4s";el.appendChild(tag);}if(tag.textContent!==text)tag.textContent=text;tag.style.boxShadow=me&&v>=12?"0 0 10px #ff9fd0":"none";}else if(tag)tag.remove();
if(me)idle(el,live&&!off()?"v"+v:"",v);
var b=el.querySelector(":scope>.cy-buff"),key=has.join();if(!has.some(Boolean)||off()){if(b)b.remove();}else if(!b||b.dataset.k!==key){if(b)b.remove();b=D.createElement("div");b.className="cy-buff";b.dataset.k=key;b.style.boxShadow=has.map(function(y,i){return y?"inset 0 0 0 "+(i+1)+"px "+COL[i]+"66":"";}).filter(Boolean).join();var sp=D.createElement("span");sp.textContent=ICON.filter(function(_,i){return has[i];}).join(" ");b.appendChild(sp);el.appendChild(b);}
if(!o||off()||calm()||!ensure())return;var c=pos(id),wait=Math.max(0,tail-performance.now());
has.forEach(function(y,i){if(y===o.has[i])return;add(wait+i*140,700,function(p){var q=y?p:1-p;ink(COL[i],2);ell({x:c.x,y:c.y+30-60*out(p)},36*(y?1:1+p),.3);for(var j=0;j<n(6);j++){var z=at(c,j*T/6+q*3,58*(1-out(q))+8);if(i%2)star(z,6,COL[i]);else petal(z,8,j,COL[i]);}});});
if(me&&v>o.v){var gain=Math.min(6,v-o.v);for(var j=0;j<gain;j++)(function(j){add(j*90,650,function(p){var from=at(c,j*1.7-2.6,120),k=out(p);shard({x:from.x+(c.x-from.x)*k,y:from.y+(c.y-from.y)*k},9,p*7+j,j%2?PINK:SKY);if(p>.7)ripple(c,(p-.7)/.3,48,LAV);});})(j);
if(v>=12&&o.v<12)add(700,1100,function(p){seal(c,62,p*2,p);bloom(c,44,p*1.3,p,PINK);heart({x:c.x,y:c.y-58},13,PEARL);ripple(c,p,100,GOLD);});}
if(me&&v<o.v){var lost=Math.min(12,o.v-v);add(0,600,function(p){ink(LAV,2);ell(c,70*(1-out(p))+6,1);for(var j=0;j<lost;j++)shard(at(c,j*T/lost+p*4,75*(1-out(p))),7,j+p*6,PINK);star(c,26*cl(p*2-1),PEARL);});}}
var C=W.CartVFX;if(C){var s0=C.sync,c0=C.cleanup;C.sync=function(ch,el){s0(ch,el);sync(ch,el);};C.cleanup=function(){c0();stop();prev={};};}
W.addEventListener("pagehide",stop);
if(W.GA_VFX)W.GA_VFX.register("hsr.cyrene",{name:"CyreneVFX",ownUlt:true,types:["ACTION_USED","DAMAGE_DEALT","TIMELINE_ADVANCED"],run:run});
})();
