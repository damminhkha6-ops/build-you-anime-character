
(function(){var seen={};
function mid(el){var r=el&&el.getBoundingClientRect();return r&&r.width?{x:r.left+r.width/2,y:r.top+r.height/2}:{x:innerWidth/2,y:innerHeight/2};}
function add(L,c,p,d,tag){var e=document.createElement(tag||"i");e.className="yaoguang-vfx-"+c;e.style.left=p.x+"px";e.style.top=p.y+"px";e.style.animationDelay=(d||0)+"s";L.appendChild(e);return e;}
function play(ev,card){var L=document.createElement("div");L.className="yaoguang-vfx-layer";document.body.appendChild(L);
var from=mid(card),mobile=innerWidth<600,c={x:innerWidth/2,y:innerHeight/2};
var T=ev.t.map(function(id){return mid(document.querySelector('[data-aha-id="'+id+'"]'));});
function ring(p,s,r,d){var e=add(L,"ring",p,d);e.style.width=e.style.height=s+"px";e.style.setProperty("--r",r+"deg");}
function shoot(a,b,d){var e=add(L,"feather",a,d);e.style.setProperty("--x",(b.x-a.x)+"px");e.style.setProperty("--y",(b.y-a.y)+"px");add(L,"burst",b,d+.55);}
if(ev.k==="basic"){add(L,"lot",from);T.forEach(function(t,i){shoot(from,t,.2+i*.08);shoot({x:from.x+18,y:from.y},t,.32+i*.08);});}
if(ev.k==="boon")T.forEach(function(t){shoot(from,t,0);});
if(ev.k==="skill"){[90,150,230].forEach(function(s,i){ring(from,s,i%2?-200:200,i*.1);});ring(c,Math.max(innerWidth,innerHeight)*.8,90,.4);for(var i=0;i<(mobile?6:12);i++)add(L,"lot",{x:from.x+(i%6-3)*24,y:from.y},i*.05).className="yaoguang-vfx-feather";}
if(ev.k==="ult"){add(L,"sky",{x:0,y:0},0,"div");var m=Math.min(innerWidth,innerHeight);[.85,.65,.45,.25].forEach(function(s,i){ring(c,m*s,i%2?-240:240,i*.08);});add(L,"lot",c,.2).style.scale="3";for(var j=0;j<(mobile?8:18);j++)add(L,"lot",{x:innerWidth*((j*37)%100)/100,y:innerHeight*((j*53)%100)/100},j*.04);}
if(ev.k==="elation"){for(var k=0;k<(mobile?6:10);k++)add(L,"lot",{x:c.x+Math.cos(k*.63)*innerWidth*.35,y:c.y+Math.sin(k*.63)*innerHeight*.28},k*.05);T.forEach(function(t){ring(t,80,180,.5);add(L,"burst",t,.8);});for(var n=0;n<5&&T.length;n++)add(L,"burst",T[n%T.length],1.1+n*.12);add(L,"ring",from,1.7).style.cssText+=";width:60px;height:60px";}
if(ev.k==="ult")L.firstChild.style.animationDuration="3.6s";var h=setTimeout(function(){L.remove();},ev.k==="ult"?3700:2600);timers.push(h);fx2(ev.k,from,T);}
var timers=[],acts=[],cv,g,raf=0,anchor,busy=0,W,H,TAU=Math.PI*2;
var GOLD="#ffd978",JADE="#43e6c0",SKY="#8fd8ff",VIO="#b795ff",RED="#e8553d",PEARL="#fffaf0";
var DUR={basic:1.15,skill:2,ult:3.6,boon:.8,elation:1.7};
function still(){return matchMedia("(prefers-reduced-motion:reduce)").matches;}
function run(e,card){if(still()||document.hidden)return;anchor=card;var now=performance.now(),at=Math.max(now,busy);busy=at+(e.k==="ult"?3500:e.k==="elation"?1500:e.k==="skill"?900:250);timers.push(setTimeout(function(){if(card.isConnected)play(e,card);},at-now));}
function clamp(v){return v<0?0:v>1?1:v;}
function seg(t,a,b){return clamp((t-a)/(b-a));}
function ease(v){return v*v*(3-2*v);}
function rnd(i){var v=Math.sin(i*127.1+7)*43758.5453;return v-Math.floor(v);}
function line(pts,col,w,a){if(a<=0)return;g.globalAlpha=a;g.strokeStyle=col;g.lineWidth=w;g.beginPath();pts.forEach(function(p,i){i?g.lineTo(p.x,p.y):g.moveTo(p.x,p.y);});g.stroke();}
function ring(x,y,r,col,w,a,prog){if(a<=0||r<=0)return;g.globalAlpha=a;g.strokeStyle=col;g.lineWidth=w;g.beginPath();g.arc(x,y,r,-1.57,-1.57+TAU*(prog===undefined?1:prog));g.stroke();}
function glow(x,y,r,col,a){if(a<=0||r<=0)return;var q=g.createRadialGradient(x,y,0,x,y,r);q.addColorStop(0,col);q.addColorStop(1,"transparent");g.globalAlpha=a;g.fillStyle=q;g.fillRect(x-r,y-r,r*2,r*2);}
function star(x,y,r,col,a){if(a<=0)return;g.globalAlpha=a;g.fillStyle=col;g.beginPath();for(var i=0;i<8;i++){var k=i*TAU/8,d=i%2?r*.25:r;g.lineTo(x+Math.cos(k)*d,y+Math.sin(k)*d);}g.fill();}
function shard(x,y,r,rot,col,a){if(a<=0)return;g.globalAlpha=a;g.fillStyle=col;g.save();g.translate(x,y);g.rotate(rot);g.beginPath();g.moveTo(0,-r);g.lineTo(r*.4,0);g.lineTo(0,r);g.lineTo(-r*.4,0);g.fill();g.restore();g.globalAlpha=a*.8;g.fillStyle=PEARL;g.fillRect(x-.5,y-.5,1.5,1.5);}
/* astrolabe: rings drawn inside-out, counter-rotating trigrams, ticks and star polygons */
function astro(x,y,R,t,prog,a){if(a<=0)return;[.3,.52,.74,.86,1].forEach(function(k,i){ring(x,y,R*k,i%2?JADE:GOLD,i===4?2:1,a,clamp(prog*2-i*.22));});
var p=clamp(prog*1.6-.4);g.save();g.translate(x,y);
g.rotate(t*.5);for(var i=0;i<48;i++){if(i/48>p)break;var k=i*TAU/48,c=Math.cos(k),n=Math.sin(k),l=i%4?.95:.91;line([{x:c*R*l,y:n*R*l},{x:c*R,y:n*R}],GOLD,1,a);}
g.rotate(-t*1.2);for(var j=0;j<8;j++){if(j/8>p)break;g.save();g.rotate(j*TAU/8);var w=R*.055;for(var r=0;r<3;r++){var yy=-R*(.6+r*.045);if((j>>r)&1)line([{x:-w,y:yy},{x:w,y:yy}],PEARL,1.5,a);else{line([{x:-w,y:yy},{x:-w*.25,y:yy}],PEARL,1.5,a);line([{x:w*.25,y:yy},{x:w,y:yy}],PEARL,1.5,a);}}g.restore();}
g.rotate(t*1.5);[[VIO,0],[SKY,TAU/16]].forEach(function(q){var v=[];for(var m=0;m<9;m++){var k=m*3*TAU/8+q[1];v.push({x:Math.cos(k)*R*.52,y:Math.sin(k)*R*.52});}line(v.slice(0,1+Math.floor(p*8)),q[0],1,a*.8);});
for(var o=0;o<3;o++){var k=t*(1+o*.6)+o*2,rr=R*[.3,.74,1][o];star(Math.cos(k)*rr,Math.sin(k)*rr,4,PEARL,a*p);}
g.restore();ring(x,y,R*.12,RED,2,a*p);}
function consts(x,y,R,seed,prog,a){if(a<=0)return;var v=[];for(var i=0;i<6;i++)v.push({x:x+(i/5-.5)*2*R+(rnd(seed+i)-.5)*R*.4,y:y+(rnd(seed+i+20)-.5)*R});var n=prog*5,m=Math.floor(n),d=v.slice(0,m+1);if(m<5){var f=n-m;d.push({x:v[m].x+(v[m+1].x-v[m].x)*f,y:v[m].y+(v[m+1].y-v[m].y)*f});}line(d,GOLD,1,a*.6);v.forEach(function(p,i){if(i<=n){star(p.x,p.y,3+rnd(seed+i)*3,PEARL,a);glow(p.x,p.y,10,SKY,a*.5);}});}
function bz(a,c,b,t){var u=1-t;return{x:u*u*a.x+2*u*t*c.x+t*t*b.x,y:u*u*a.y+2*u*t*c.y+t*t*b.y};}
/* layered comet: jade and violet helices around a white-gold core */
function trail(a,b,bend,q,al){if(q<=0||q>=1.35||al<=0)return;var c={x:(a.x+b.x)/2+bend,y:Math.min(a.y,b.y)-Math.abs(bend)-40};
[[JADE,2,.45,9,0],[VIO,1.5,.55,9,3.14],[GOLD,6,.28,0,0],[PEARL,2,.2,0,0]].forEach(function(L){var v=[];for(var i=0;i<=16;i++){var k=ease(clamp(q-L[2]*(1-i/16))),p=bz(a,c,b,k),w=Math.sin(k*18+L[4])*L[3]*Math.sin(k*3.14);p.x+=w;p.y+=w*.6;v.push(p);}line(v,L[0],L[1],al*.9);});
if(q<1){var h=bz(a,c,b,ease(q));glow(h.x,h.y,22,GOLD,al);star(h.x,h.y,9,PEARL,al);for(var i=1;i<5;i++){var p=bz(a,c,b,ease(clamp(q-i*.09)));shard(p.x+(rnd(i)-.5)*22,p.y+(rnd(i+9)-.5)*22,5,q*6+i,i%2?JADE:GOLD,al*(1-i/6));}}}
function impact(p,v,size,seed){if(v<=0||v>=1)return;var f=1-v,e=1-f*f*f;glow(p.x,p.y,size*(.5+e*.5),PEARL,f*.8);astro(p.x,p.y,size*(.4+e*.45),v*2,e,f);ring(p.x,p.y,size*e,GOLD,3*f,f);ring(p.x,p.y,size*1.3*ease(seg(v,.15,1)),JADE,2*f,f);
for(var i=0;i<(W<600?7:14);i++){var k=rnd(seed+i)*TAU,d=e*size*(.6+rnd(seed+i+3));shard(p.x+Math.cos(k)*d,p.y+Math.sin(k)*d+v*v*18,4+rnd(i)*4,k+v*4,[GOLD,JADE,PEARL][i%3],f);}
consts(p.x,p.y,size*.8,seed,seg(v,0,.6),f);}
function sky(t,a){g.globalCompositeOperation="source-over";g.globalAlpha=a*.55;g.fillStyle="#050a22";g.fillRect(0,0,W,H);g.globalCompositeOperation="lighter";
[[.2,.3,JADE],[.8,.55,VIO],[.45,.85,SKY]].forEach(function(n,i){glow(W*n[0]+Math.sin(t+i)*30,H*n[1],Math.max(W,H)*.35,n[2],a*.16);});
for(var i=0;i<(W<600?50:130);i++){var z=rnd(i+50),x=(rnd(i)*W+t*z*18)%W,y=rnd(i+200)*H;star(x,y,1+z*2.5,i%9?PEARL:GOLD,a*(.35+.35*Math.sin(t*2+i))*seg(t,z*.5,z*.5+.3));}}
function bird(x,y,sc,t,a){[-1,1].forEach(function(d){for(var i=0;i<7;i++){var sp=sc*(1-i*.09),lift=Math.sin(t*9)*sc*.15;g.globalAlpha=a*(1-i*.08);g.strokeStyle=[PEARL,GOLD,JADE][i%3];g.lineWidth=4-i*.4;g.beginPath();g.moveTo(x,y+i*4);g.quadraticCurveTo(x+d*sp*.45,y-sc*.5+lift+i*8,x+d*sp,y-sc*.12+lift+i*13);g.stroke();}});
for(var j=-2;j<=2;j++){g.globalAlpha=a*.8;g.strokeStyle=j?GOLD:RED;g.lineWidth=2;g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(x+j*sc*.15,y+sc*.4,x+j*sc*.3+Math.sin(t*6+j)*14,y+sc*.8);g.stroke();}star(x,y-6,10,PEARL,a);}
var draw={
basic:function(t,A,T){var a=1-seg(t,.5,.8);astro(A.x,A.y+24,46,t*3,seg(t,0,.35),a);glow(A.x,A.y,55,JADE,a*.35);
for(var i=0;i<10;i++){var k=rnd(i)*TAU,d=70*(1-ease(seg(t,0,.32)));star(A.x+Math.cos(k)*d,A.y+Math.sin(k)*d,3,GOLD,a*(d>2?1:0));}
T.forEach(function(B,j){var q=seg(t,.24+j*.06,.6+j*.06);trail(A,B,j%2?70:-70,q,1-seg(t,.62,.85));impact(B,seg(t,.58+j*.06,1.1+j*.03),j?38:58,j*31+3);});},
skill:function(t,A,T){var a=seg(t,0,.25)*(1-seg(t,1.65,2)),R=Math.min(W,H)*.2;sky(t,a*.6);
ring(A.x,A.y,R*1.2,GOLD,5,a*.25);astro(A.x,A.y,R*1.15,-t,seg(t,.1,.8),a*.55);astro(A.x,A.y+28,R*.65,t*1.4,seg(t,0,.6),a);
for(var i=0;i<3;i++)consts(A.x+Math.cos(t+i*2.1)*R,A.y+Math.sin(t+i*2.1)*R*.7,R*.45,i*11,seg(t,.4,1.1),a);
for(var j=0;j<14;j++){var k=j*.45+t*2,d=R*(1.5-seg(t,.7,1.2));shard(A.x+Math.cos(k)*d,A.y+Math.sin(k)*d*.5,5,k,j%2?JADE:GOLD,a*(1-seg(t,1.1,1.3)));}
T.forEach(function(B,i){trail(A,B,i%2?90:-90,seg(t,.8,1.3),a);var v=seg(t,1.25,2);if(v>0){consts(B.x,B.y-48,30,i*7,seg(v,0,.5),1-seg(v,.7,1));ring(B.x,B.y,70*(1-ease(v))+12,JADE,2,1-v);ring(B.x,B.y,90*ease(v),GOLD,3*(1-v),1-v);glow(B.x,B.y,60,GOLD,Math.sin(v*3.14)*.4);astro(B.x,B.y+28,30,t,seg(v,0,.5),1-v);}});},
ult:function(t,A,T){var a=seg(t,0,.55)*(1-seg(t,3.05,3.6)),m=Math.min(W,H),C={x:W/2,y:H*.45},charge=ease(seg(t,1.6,2.3)),rel=seg(t,2.45,3.2),shrink=1-.45*ease(seg(t,3,3.6));sky(t,a);
line([{x:0,y:H*.45},{x:W*ease(seg(t,.2,.8)),y:H*.45}],GOLD,2,(1-seg(t,.8,1.2))*.9);
[[0,0],[W,0],[0,H],[W,H]].forEach(function(p){astro(p[0],p[1],m*.2,t,seg(t,.2,1),a*.6);});
var R=m*.4*shrink*(1+.12*ease(rel)),spin=t*.6+charge*charge*5;astro(C.x,C.y,R,spin,seg(t,.45,1.5),a*.9);ring(C.x,C.y,R*1.14,VIO,1,a*seg(t,.9,1.4));astro(A.x,A.y,m*.13,-spin,seg(t,.3,1),a*.7);
for(var i=0;i<(W<600?4:7);i++){var x=W*(.1+.8*rnd(i+4)),y=H*(.08+.8*rnd(i+14)),pull=charge*.35;consts(x+(C.x-x)*pull,y+(C.y-y)*pull,m*.09,i*13,seg(t,.6+i*.08,1.5+i*.08),a);line([{x:x+(C.x-x)*pull,y:y+(C.y-y)*pull},{x:x+(C.x-x)*(pull+(1-pull)*charge),y:y+(C.y-y)*(pull+(1-pull)*charge)}],GOLD,1,a*charge*(1-rel));}
for(var b=0;b<3;b++){var v=[];for(var k=0;k<=24;k++){var u=k/24;v.push({x:u*W,y:H*(.25+b*.25)+Math.sin(u*7+t*1.8+b*2)*H*.05});}line(v,[JADE,GOLD,VIO][b],3,a*.28);line(v,PEARL,.7,a*.35);}
for(var j=0;j<(W<600?18:40);j++){var sx=(rnd(j)*W+t*(20+rnd(j+1)*50))%W,sy=rnd(j+2)*H;shard(sx+(C.x-sx)*charge*(1-rel),sy+(C.y-sy)*charge*(1-rel),3+rnd(j+3)*7,t+j,j%3?JADE:GOLD,a*.8);}
for(var s=0;s<4;s++){var z=[];for(var n=0;n<=20;n++){var k2=n/20*3+s*1.57+t*4,d=R*(1-n/22);z.push({x:C.x+Math.cos(k2)*d,y:C.y+Math.sin(k2)*d});}line(z,s%2?JADE:GOLD,2,charge*(1-rel)*a);}
glow(C.x,C.y,m*.22*charge,GOLD,charge*a*(1-rel)*.7);
var cut=Math.sin(seg(t,2.28,2.5)*3.14);if(cut>0){g.globalCompositeOperation="source-over";g.globalAlpha=cut*.7;g.fillStyle="#02030c";g.fillRect(0,0,W,H);g.globalCompositeOperation="lighter";}
if(rel>0){var f=1-rel;glow(C.x,C.y,m*.55,PEARL,Math.sin(rel*3.14)*.55);[0,.18,.36].forEach(function(d,i){var q=seg(rel,d,d+.64);ring(C.x,C.y,m*.75*ease(q),[GOLD,JADE,PEARL][i],5*(1-q),1-q);});
for(var r=0;r<16;r++){var k3=r*TAU/16+t*.3;line([{x:C.x+Math.cos(k3)*R*.3,y:C.y+Math.sin(k3)*R*.3},{x:C.x+Math.cos(k3)*R*(.5+rel),y:C.y+Math.sin(k3)*R*(.5+rel)}],r%2?GOLD:PEARL,2,f);}
T.forEach(function(B,i){trail(C,B,i%2?120:-120,seg(t,2.45,2.95),a);impact(B,seg(t,2.9,3.55),55,i*17);});
bird(-60+(W+120)*ease(seg(t,2.45,3.35)),H*.32-Math.sin(seg(t,2.45,3.35)*3.14)*H*.1,m*.2,t,1-seg(t,3.1,3.35));}
ring(C.x,C.y,m*ease(seg(t,3.05,3.6)),GOLD,2,1-seg(t,3.05,3.6));},
boon:function(t,A,T){var a=1-seg(t,.45,.8);star(A.x,A.y-30,14*ease(seg(t,0,.2)),GOLD,a);astro(A.x,A.y,32,t*4,seg(t,0,.25),a);
T.forEach(function(B,i){line([A,B],GOLD,1,a*.5*seg(t,.1,.3));trail(A,B,i%2?-50:50,seg(t,.12,.45),a);impact(B,seg(t,.42,.8),34,i+5);});
g.globalAlpha=a;g.fillStyle=PEARL;g.font="700 13px system-ui";g.textAlign="center";g.fillText("Great Boon",A.x,A.y-48);},
elation:function(t,A,T){var a=seg(t,0,.2)*(1-seg(t,1.3,1.7));sky(t,a*.5);astro(A.x,A.y,70,t*2,seg(t,0,.5),a);
T.forEach(function(B,i){line([A,{x:(A.x+B.x)/2,y:Math.min(A.y,B.y)-60},B],VIO,1,a*.6*seg(t,.2,.5));astro(B.x,B.y,44,-t*3,seg(t,.2,.7),a);impact(B,seg(t,.75,1.35),75,i*23);});
for(var n=0;n<5&&T.length;n++)impact(T[n%T.length],seg(t,1.05+n*.1,1.45+n*.06),30,n*41);}};
function loop(now){raf=0;if(!anchor||!anchor.isConnected||!anchor.getClientRects().length)return cleanup();
g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,cv.width,cv.height);var d=cv.width/W;g.setTransform(d,0,0,d,0,0);g.lineCap="round";
acts=acts.filter(function(e){var t=(now-e.at)/1000;if(t>DUR[e.k])return false;g.save();g.globalCompositeOperation="lighter";draw[e.k](t,e.A,e.T);window.P10&&P10.y(e.k,g,t/DUR[e.k],e.A,e.T,W,H);g.restore();return true;});
if(acts.length)raf=requestAnimationFrame(loop);else{cv.remove();cv=null;}}
function fx2(k,A,T){if(!draw[k]||still())return;W=innerWidth;H=innerHeight;
if(!cv){cv=document.createElement("canvas");cv.className="yaoguang-vfx-canvas";var d=Math.min(devicePixelRatio||1,W<600?1.25:1.5);cv.width=W*d;cv.height=H*d;document.body.appendChild(cv);g=cv.getContext("2d");}
if(acts.length>5)acts.shift();acts.push({k:k,A:A,T:T,at:performance.now()});if(!raf)raf=requestAnimationFrame(loop);}
function cleanup(){timers.forEach(clearTimeout);timers=[];acts=[];busy=0;cancelAnimationFrame(raf);raf=0;if(cv)cv.remove();cv=null;document.querySelectorAll(".yaoguang-vfx-layer").forEach(function(n){n.remove();});}
addEventListener("pagehide",cleanup);document.addEventListener("visibilitychange",function(){if(document.hidden)cleanup();});
function manual(k){return function(card,targets){anchor=card;play({k:k,t:targets||[]},card);};}
window.YaoGuangVFX={basic:manual("basic"),skill:manual("skill"),ultimate:manual("ult"),passive:manual("boon"),elation:manual("elation"),cleanup:cleanup};
window.YaoVFX={sync:function(ch,card){var m=ch.metadata,id=ch.instanceId,me=ch.characterId==="hsr.yaoguang",fx=m.ygFx,b=card.ygB,t=[],down=!!ch.defeated;
card.dataset.ahaId=id;
if(me){var last=seen[id],s=fx?fx.s:0;seen[id]=s;if(last!==undefined&&s>last){var boon=null;fx.q.forEach(function(e){if(e.s<=last)return;if(e.k!=="boon")return run(e,card);if(!boon)boon={k:"boon",t:[]};e.t.forEach(function(x){if(boon.t.indexOf(x)<0)boon.t.push(x);});});if(boon)run(boon,card);}
var sp=ch.currentStats.spd,el=sp>=120?30+Math.min(30,Math.floor(sp-120)):0;
if(m.ygZ>0)t.push("Zone "+m.ygZ+" · Share +"+(el*0.2).toFixed(1)+"% Elation");if(m.ahaCB)t.push("Banger "+m.ahaCB.v+" · Great Boon");}
if(m.ygRP>0)t.push("RES PEN 20% ("+m.ygRP+")");if(m.ygWW>0)t.push("Woe's Whisper ("+m.ygWW+")");
card.classList.toggle("yaoguang-vfx-aura",me&&m.ygZ>0&&!down);
if(!t.length&&!b)return;if(!b||!b.isConnected){b=card.ygB=document.createElement("div");b.className="yaoguang-vfx-badge";card.appendChild(b);}
b.hidden=down||!t.length;b.textContent=t.join(" · ");}};})();
