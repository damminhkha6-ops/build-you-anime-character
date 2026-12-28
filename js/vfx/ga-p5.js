
/* Phase 5: Shorekeeper, Phoebe, Brant, Verina. Chỉ hình ảnh; 1 canvas + 1 vòng rAF dùng chung. */
(function(W,D){
var list=[],cv,g,raf=0,T=6.2832,oldPFX=W.GA_PFX;
function P(d){return new Path2D(d)}
var S={fly:P("M0 0C.2-.9 1.2-1.1 1-.3C.9 0 .4 .1 0 0C.5 .1 .9 .5 .5 .8C.2 .9 0 .4 0 0C0 .4-.2 .9-.5 .8C-.9 .5-.5 .1 0 0C-.4 .1-.9 0-1-.3C-1.2-1.1-.2-.9 0 0Z"),
gem:P("M0-1L.35-.1 0 1-.35-.1Z"),star:P("M0-1L.14-.14 1 0 .14.14 0 1-.14.14-1 0-.14-.14Z"),
leaf:P("M0-1C.8-.5 .6 .5 0 1C-.6 .5-.8-.5 0-1Z"),plus:P("M-.25-1H.25V-.25H1V.25H.25V1H-.25V.25H-1V-.25H-.25Z")};
function c01(v){return v<0?0:v>1?1:v}
function seg(t,a,b){return c01((t-a)/(b-a))}
function out(t){return 1-Math.pow(1-t,3)}
function env(t){return c01(Math.min(t*7,(1-t)*4))}
function sh(n,x,y,s,r,c,a){if(a<=0||s<=0)return;g.save();g.globalAlpha=c01(a);g.translate(x,y);g.rotate(r);g.scale(s,s);g.fillStyle=c;g.fill(S[n]);g.restore()}
function line(pts,c,w,a){if(a<=0||pts.length<2)return;g.strokeStyle=c;for(var k=0;k<2;k++){g.globalAlpha=c01(k?a:a*.25);g.lineWidth=k?w:w*3.5;g.beginPath();g.moveTo(pts[0].x,pts[0].y);for(var i=1;i<pts.length;i++)g.lineTo(pts[i].x,pts[i].y);g.stroke()}}
function arc(x,y,r,c,w,a,s,e,sy){var p=[],i;s=s||0;e=e===undefined?T:e;for(i=0;i<=36;i++){var q=s+(e-s)*i/36;p.push({x:x+Math.cos(q)*r,y:y+Math.sin(q)*r*(sy||1)})}line(p,c,w,a)}
var GS={},last=0;
function glow(x,y,r,c,a){if(a<=0||r<=0)return;var s=GS[c];if(!s){s=GS[c]=D.createElement("canvas");s.width=s.height=128;var x2=s.getContext("2d"),q=x2.createRadialGradient(64,64,0,64,64,64);q.addColorStop(0,c);q.addColorStop(1,"transparent");x2.fillStyle=q;x2.fillRect(0,0,128,128)}g.globalAlpha=c01(a);g.drawImage(s,x-r,y-r,r*2,r*2)}
function bez(a,b,t,h){var u=1-t,mx=(a.x+b.x)/2+h,my=Math.min(a.y,b.y)-90;return{x:u*u*a.x+2*u*t*mx+t*t*b.x,y:u*u*a.y+2*u*t*my+t*t*b.y}}
function trail(a,b,t,h,c,w){var p=[],i;for(i=0;i<=10;i++)p.push(bez(a,b,c01(t-.3+i*.03),h));line(p,c,w,t>0&&t<1?.85:0);return bez(a,b,t,h)}
function burst(p,t,n,shape,cols,r,size){if(t<=0||t>=1)return;for(var i=0;i<n;i++){var q=i*T/n+i%3*.3,d=out(t)*r*(.6+i%4*.15);sh(shape,p.x+Math.cos(q)*d,p.y+Math.sin(q)*d+t*t*25,size*(1-t*.6),q+1.57+t*2,cols[i%cols.length],1-t)}}
function heals(e,t,c){e.allies.forEach(function(p){for(var i=0;i<e.n/3;i++){var u=seg(t,i*.07,.55+i*.07);if(u>0&&u<1)sh("plus",p.x+Math.sin(i*2.4)*32,p.y+30-u*90,5+i%2*3,0,c,env(u))}})}
/* nền ultimate: chỉ tô trong sân đấu để không che nút/điều khiển */
function sky(e,c,a){var f=e.box.querySelector(".ga-field"),r=f?f.getBoundingClientRect():{left:0,top:0,width:e.W,height:e.H*.7};g.globalCompositeOperation="source-over";g.globalAlpha=c01(a);g.fillStyle=c;g.fillRect(r.left,r.top,r.width,r.height);g.globalCompositeOperation="lighter"}
var FX={
shorekeeper:{
basic:function(e,t){var a=e.from;e.hit.forEach(function(b){for(var i=0;i<3;i++){var u=seg(t,.08+i*.08,.6+i*.08),p=trail(a,b,u,(i-1)*110,i%2?"#c9b6ff":"#7fe8ff",2.5);sh("fly",p.x,p.y,15*(.8+.2*Math.sin(t*40+i)),(i-1)*.3,"#e8fbff",u<1?seg(t,0,.1):0)}burst(b,seg(t,.62,1),e.n,"gem",["#fff","#7fe8ff","#b9a0ff"],65,11)})},
skill:function(e,t){var a=env(t);e.allies.forEach(function(p){glow(p.x,p.y,75,"#3d7bd9",a*.45);[52,66].forEach(function(r,k){arc(p.x,p.y+30,r*out(seg(t,0,.4)),k?"#c9b6ff":"#7fe8ff",1.5,a,0,T,.35)});for(var i=0;i<6;i++){var q=i*T/6+t*2;sh("star",p.x+Math.cos(q)*60,p.y+30+Math.sin(q)*21,6,q,"#fff",a);var u=seg(t,.1,.5),v=seg(t,.5,1),d=v?v*70:(1-u)*85;sh("gem",p.x+Math.cos(q)*d,p.y+Math.sin(q)*d,6,q+1.57,"#bff3ff",a)}});heals(e,t,"#8ffff0")},
ult:function(e,t){var c=e.c,m=Math.min(e.W,e.H),a=env(t),i;sky(e,"#050a24",a*.62);for(i=0;i<e.n*4;i++){var s=e.r[i%48];sh("star",(s*7919+i*83)%e.W,(s*3571+i*47)%(e.H*.75),1.5+s*3,0,"#dff",a*(.4+.6*Math.abs(Math.sin(t*9+i))))}
for(i=0;i<3;i++){var r=m*(.18+i*.09)*out(seg(t,i*.08,.45)),q=t*(i%2?-5:4)+i;arc(c.x,c.y,r,i%2?"#c9b6ff":"#7fe8ff",1.5,a,0,T,.4+i*.12);sh("star",c.x+Math.cos(q)*r,c.y+Math.sin(q)*r*(.4+i*.12),9,q,"#fff",a)}
glow(c.x,c.y,m*.2*seg(t,.15,.55),"#e8fbff",t<.55?1:0);var b=seg(t,.55,.82);if(b>0&&b<1){glow(c.x,c.y,m*.6*out(b),"#8fb8ff",1-b);burst(c,b,e.n*2,"gem",["#fff","#7fe8ff","#b9a0ff"],m*.5,15)}
var w=out(seg(t,.45,.75));[-1,1].forEach(function(k){sh("fly",c.x+k*m*.2*w,c.y,m*.13*w,k*.4,k<0?"#7fe8ff":"#c9b6ff",a*.75)});
for(i=0;i<e.n;i++){var u=seg(t,.65,1),x=c.x+(e.r[i]-.5)*e.W*.8;sh("fly",x+Math.sin(u*8+i)*14,c.y+e.r[i+9]*180-u*130,6,0,"#bff3ff",a*u)}heals(e,seg(t,.55,1),"#8ffff0")}},
phoebe:{
basic:function(e,t){var a=e.from;arc(a.x,a.y,42*out(seg(t,0,.25)),"#ffe39a",2,1-seg(t,.25,.45));e.hit.forEach(function(b){var q=Math.atan2(b.y-a.y,b.x-a.x)+1.57;for(var i=-1;i<2;i++){var u=seg(t,.2+Math.abs(i)*.06,.55+Math.abs(i)*.06),k=u*u,x=a.x+(b.x-a.x)*k+Math.cos(q)*i*55*(1-k),y=a.y+(b.y-a.y)*k+Math.sin(q)*i*55*(1-k);if(u>0&&u<1){line([{x:x-(b.x-a.x)*.12,y:y-(b.y-a.y)*.12},{x:x,y:y}],"#a9d8ff",2,.8);sh("gem",x,y,24,q,"#fffdf2",1)}}var v=seg(t,.6,1);if(v){sh("star",b.x,b.y,55*out(v),0,"#ffe39a",1-v);line([{x:b.x,y:b.y-70},{x:b.x,y:b.y+70}],"#fff",2,1-v);arc(b.x,b.y,50*out(v),"#a9d8ff",2,1-v)}})},
skill:function(e,t){var a=env(t);e.hit.forEach(function(b){circle(b.x,b.y,68,t,a);for(var i=0;i<8;i++){var q=i*T/8-1.57,u=seg(t,.15+i*.05,.25+i*.05);sh(i%2?"gem":"plus",b.x+Math.cos(q)*68,b.y+Math.sin(q)*68,i%2?11:6,q+1.57,"#fff6c8",u*a)}var v=seg(t,.6,.9);line([{x:b.x,y:b.y-200},{x:b.x,y:b.y}],"#fff6c8",12*(1-v),v?1-v:0);burst(b,seg(t,.65,1),e.n,"star",["#fff","#ffe39a","#a9d8ff"],80,9)})},
ult:function(e,t){var c=e.from,m=Math.min(e.W,e.H),a=env(t),i;sky(e,"#0b1030",a*.58);circle(c.x,c.y,m*.3*out(seg(t,0,.35)),t,a);
e.hit.forEach(function(b){for(i=0;i<5;i++){var u=seg(t,.3+i*.03,.6),x=b.x+(i-2)*110*(1-u*.9);line([{x:x,y:-10},{x:b.x+(i-2)*8,y:b.y}],i%2?"#a9d8ff":"#ffe39a",3,u*(1-seg(t,.62,.7)))}var v=seg(t,.62,.95);if(v>0&&v<1){glow(b.x,b.y,150*out(v),"#fffdf2",1-v);for(i=0;i<3;i++){var w=seg(v,i*.15,.7+i*.15);arc(b.x,b.y,40+w*(70+i*35),["#fff","#ffe39a","#a9d8ff"][i],3,1-w)}sh("gem",b.x,b.y,130*out(v),0,"#fff6c8",(1-v)*.8);sh("gem",b.x,b.y,80*out(v),1.57,"#fff6c8",(1-v)*.8);burst(b,v,e.n*2,"gem",["#fff","#ffe39a","#a9d8ff"],m*.3,13)}})}},
brant:{
basic:function(e,t){e.hit.forEach(function(b){[0,1].forEach(function(k){var u=seg(t,.15+k*.2,.5+k*.2),f=seg(t,.45+k*.2,.8+k*.2),d=k?-1:1;if(u>0){var p=[],i;for(i=0;i<=14;i++){var q=c01(f+(out(u)-f)*i/14);p.push({x:b.x+d*(q-.5)*150,y:b.y-60+q*120-Math.sin(q*3.14)*45})}line(p,k?"#ffb42e":"#ff4326",9*(1-f),1-f);line(p,"#fff3c4",2,1-f)}burst(b,seg(t,.4+k*.2,.85+k*.2),e.n/2,"gem",["#ff6a2a","#ffd35a"],85,9)})})},
skill:function(e,t){var a=env(t),c=e.from;spot(c.x,c.y,-.2,seg(t,0,.25)*a);e.allies.concat(e.hit).forEach(function(b,j){var u=out(seg(t,.2+j*.03,.55+j*.03)),p=[],i;for(i=0;i<=20;i++){var q=u*i/20,v=bez(c,b,q,j%2?80:-80);v.y+=Math.sin(q*18-t*25)*9;p.push(v)}line(p,"#c9182b",5,a);line(p,"#ffc94a",1.5,a);var w=seg(t,.55,1);if(w)for(i=0;i<6;i++)sh("leaf",b.x+(i-2.5)*13,b.y+35-w*(35+i%3*20),10*(1-w),Math.sin(t*20+i)*.3,i%2?"#ff4a1f":"#ffb42e",1-w)});heals(e,seg(t,.5,1),"#ffe28a")},
ult:function(e,t){var c={x:e.c.x,y:e.c.y},m=Math.min(e.W,e.H),a=env(t),i;sky(e,"#120205",a*.66);[-1,1].forEach(function(k){spot(c.x+k*(1-out(seg(t,0,.35)))*e.W*.4,c.y+40,k*.45,a*.9);var cur=e.W*.5*(1-seg(t,0,.22)+seg(t,.86,1));g.globalAlpha=.85;g.fillStyle="#8d0f20";g.fillRect(k<0?0:e.W-cur,0,cur,e.H*.62)});
for(i=0;i<3;i++){var u=seg(t,.2+i*.12,.5+i*.12),p=[],j;for(j=0;j<=24;j++){var q=u*j/24;p.push({x:(i%2?1-q:q)*e.W,y:c.y+(i-1)*70+Math.sin(q*9+i*2)*45})}line(p,["#ff4326","#ffb42e","#fff0b0"][i],4,u*(1-seg(t,.62,.75)))}
if(e.img&&e.img.complete&&e.img.naturalWidth){var s=m*.4,h=s*e.img.naturalHeight/e.img.naturalWidth;g.globalAlpha=a*seg(t,.25,.4);g.globalCompositeOperation="source-over";g.drawImage(e.img,c.x-s/2,c.y-h/2,s,h);g.globalCompositeOperation="lighter"}
var v=seg(t,.62,.95);if(v>0&&v<1){glow(c.x,c.y,m*.55*out(v),"#ff6a2a",1-v);e.hit.concat(c).forEach(function(b){burst(b,v,e.n,"star",["#ffd35a","#ff4326","#fff"],m*.28,16)})}
for(i=0;i<e.n*2;i++){var f=seg(t,.66,1);sh("gem",e.r[i%48]*e.W+Math.sin(f*7+i)*20,e.r[(i+7)%48]*e.H*.3+f*e.H*.35,6,f*9+i,["#ffd35a","#ff4326","#fff"][i%3],f*(1-seg(t,.9,1)))}heals(e,seg(t,.62,1),"#ffe28a")}},
verina:{
basic:function(e,t){var a=e.from;e.hit.forEach(function(b){var u=seg(t,.05,.55),p=trail(a,b,u,60,"#a8e05f",3);if(u<1){sh("leaf",p.x,p.y,13,u*14,"#fff3a0",1);sh("leaf",p.x,p.y,8,u*14+1.57,"#7ccf5a",1)}var v=out(seg(t,.55,.8)),a2=1-seg(t,.8,1);for(var i=0;i<5;i++){var q=i*T/5-.3,x=b.x+Math.cos(q)*55*v,y=b.y+Math.sin(q)*55*v;if(v){line([b,{x:(b.x+x)/2+Math.sin(q)*12,y:(b.y+y)/2-Math.cos(q)*12},{x:x,y:y}],"#d9ef6b",2,a2);sh("leaf",x,y,11*v,q+1.57,"#8fd46a",a2)}}})},
skill:function(e,t){var a=env(t);e.allies.forEach(function(p){vine(p,t,a,70);for(var i=0;i<3;i++)flower(p.x+(i-1)*38,p.y+38-i%2*30,13*out(seg(t,.35+i*.12,.6+i*.12)),t,a);var w=seg(t,.45,1);arc(p.x,p.y+35,20+w*65,"#fff3a0",2,w?1-w:0,0,T,.4)});heals(e,seg(t,.4,1),"#c9ff8a")},
ult:function(e,t){var c=e.c,m=Math.min(e.W,e.H),a=env(t),i;sky(e,"#06180f",a*.5);for(i=0;i<5;i++){var x=e.W*(i+.3)/5;g.globalAlpha=a*seg(t,.3,.55)*.14;g.fillStyle="#fff2a8";g.beginPath();g.moveTo(x+60,0);g.lineTo(x+100,0);g.lineTo(x-20,e.H*.7);g.lineTo(x-90,e.H*.7);g.fill()}
for(i=0;i<7;i++)vine({x:e.W*(i+.5)/7,y:e.H*.68},c01(t-i%3*.07),a,110+i%3*50);e.allies.forEach(function(p,j){vine(p,t,a,65);flower(p.x,p.y+32,24*out(seg(t,.5+j*.04,.78+j*.04)),t,a)});
for(i=0;i<3;i++){var w=seg(t,.45+i*.1,.85+i*.05);if(w>0&&w<1)arc(c.x,c.y,w*e.W*.6,i%2?"#fff3a0":"#9be870",3,1-w,0,T,.55)}flower(c.x,c.y,m*.13*out(seg(t,.62,.85)),t,a*.8);
for(i=0;i<e.n*2;i++){var u=seg(t,.7,1);sh(i%3?"star":"leaf",e.r[i%48]*e.W,e.H*(.35+e.r[(i+5)%48]*.35)-u*110,3+i%3*3,u*5+i,i%2?"#fff3a0":"#c9ff8a",env(u))}heals(e,seg(t,.55,1),"#c9ff8a")}}
};
function add(who,k,f){var o=FX[who][k];FX[who][k]=function(e,t){o(e,t);f(e,t)}}
/* Phoebe: debuff Frazzle / giảm SPD */
function frazzle(e,t){var u=seg(t,.66,1);if(u<=0||u>=1)return;e.hit.forEach(function(b){for(var i=0;i<3;i++){var y=b.y-25+i*16+u*18;line([{x:b.x-16,y:y},{x:b.x,y:y+9},{x:b.x+16,y:y}],"#ffc85a",2,env(u));var q=i*T/3+u*9;sh("star",b.x+Math.cos(q)*44,b.y+Math.sin(q)*15,7,q,"#ffb020",env(u))}})}
add("phoebe","skill",frazzle);add("phoebe","ult",frazzle);
/* Brant: khiên đội hình bánh lái tàu */
function helm(e,t){var u=seg(t,.6,1);if(u<=0||u>=1)return;var a=env(u),r=30+18*out(u);e.allies.forEach(function(p){arc(p.x,p.y,r,"#ffd35a",2.5,a);arc(p.x,p.y,r*.55,"#ff6a2a",1.5,a);for(var i=0;i<8;i++){var q=i*T/8+u*1.6;line([{x:p.x+Math.cos(q)*r*.55,y:p.y+Math.sin(q)*r*.55},{x:p.x+Math.cos(q)*(r+9),y:p.y+Math.sin(q)*(r+9)}],"#ffe9a8",2,a)}})}
add("brant","skill",helm);add("brant","ult",helm);
add("brant","basic",function(e,t){var u=seg(t,.55,.75);if(u>0&&u<1)e.hit.forEach(function(b){sh("star",b.x,b.y,60*out(u),.4,"#fff3c4",1-u)})});
/* Verina: hạt giống dẫn đầu đòn đánh */
add("verina","basic",function(e,t){var u=seg(t,.05,.55);if(u>0&&u<1)e.hit.forEach(function(b){var p=bez(e.from,b,u,60);glow(p.x,p.y,24,"#fff3a0",.9);sh("leaf",p.x,p.y,9,u*9,"#d8a43c",1)})});
function circle(x,y,r,t,a){if(r<=0)return;[1,.82,.5].forEach(function(k,j){arc(x,y,r*k,j%2?"#a9d8ff":"#ffe39a",j?1.2:2,a)});[0,1].forEach(function(j){var p=[],i,q=t*(j?-3:3)+j*.52;for(i=0;i<=6;i++)p.push({x:x+Math.cos(q+i*2*T/6)*r*.82,y:y+Math.sin(q+i*2*T/6)*r*.82});line(p.slice(0,4),j?"#a9d8ff":"#fff6c8",1,a);line(p.slice(0,4).map(function(v){return{x:2*x-v.x,y:2*y-v.y}}),"#ffe39a",1,a)})}
function spot(x,y,k,a){if(a<=0)return;g.globalAlpha=c01(a*.22);g.fillStyle="#ffdf9a";g.beginPath();g.moveTo(x+k*260,0);g.lineTo(x+55,y+45);g.lineTo(x-55,y+45);g.fill();glow(x,y+45,70,"#ffb42e",a*.5)}
function vine(p,t,a,h){var u=out(seg(t,0,.6));[-1,1].forEach(function(k){var pts=[],i;for(i=0;i<=16;i++){var q=u*i/16;pts.push({x:p.x+k*(48-q*20)+Math.sin(q*7)*12*k,y:p.y+50-q*h*1.5})}line(pts,"#4fae5c",3,a);for(i=4;i<=16;i+=4)if(u>0)sh("leaf",pts[i].x+k*8,pts[i].y,9*seg(u,i/20,i/20+.2),k*(.9+Math.sin(t*9+i)*.2),"#9be870",a)})}
function flower(x,y,s,t,a){for(var i=0;i<6;i++){var q=i*T/6+t;sh("leaf",x+Math.sin(q)*s*.8,y-Math.cos(q)*s*.8,s*.8,q,i%2?"#fffbe0":"#ffe08a",a)}sh("star",x,y,s*.6,-t*3,"#fff",a)}
function clear(){list.length=0;if(raf)cancelAnimationFrame(raf);raf=0;if(cv)cv.remove()}
function frame(now){raf=0;list=list.filter(function(e){return e.box.isConnected&&now-e.t0<e.dur});if(!list.length)return clear();
if(list.every(function(e){return e.lite})&&now-last<30){raf=requestAnimationFrame(frame);return}last=now;
var box=list[list.length-1].box;if(cv.parentNode!==box)box.appendChild(cv);
var dpr=list[0].lite?1:Math.min(W.devicePixelRatio||1,1.5),w=Math.round(innerWidth*dpr),h=Math.round(innerHeight*dpr);if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h}
g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,w,h);g.setTransform(dpr,0,0,dpr,0,0);g.lineCap=g.lineJoin="round";
list.forEach(function(e){e.W=innerWidth;e.H=innerHeight;e.c={x:e.W/2,y:e.H*.42};g.save();g.globalCompositeOperation="lighter";e.draw(e,c01((now-e.t0)/e.dur));g.restore()});
raf=requestAnimationFrame(frame)}
function play(who,kind,o){var draw=FX[who][kind],box=o.box||D.getElementById("gaBattle");if(!draw||!box||!o.from||o.level==="off"||W.matchMedia("(prefers-reduced-motion:reduce)").matches)return;
if(!cv){cv=D.createElement("canvas");cv.id="ga-p5cv";cv.setAttribute("aria-hidden","true");cv.style.cssText="position:fixed;left:0;top:0;width:100vw;height:100vh;height:100dvh;z-index:30;pointer-events:none";g=cv.getContext("2d")}
if(!g)return;var lite=o.level==="low"||innerWidth<640||!!(W.GaGfx&&W.GaGfx.tier()==="low"),r=[],i,img;for(i=0;i<60;i++)r.push(Math.random());if(o.img){img=new Image();img.src=o.img}
var allies=(o.allies||[]).filter(Boolean),hit=(o.hit||[]).filter(Boolean);
if(kind==="ult"&&list.some(function(e){return e.ult}))list=list.filter(function(e){return!e.ult});
list.push({box:box,draw:draw,from:o.from,hit:hit.length?hit:[o.from],allies:allies.length?allies:[o.from],img:img,r:r,lite:lite,n:lite?8:14,ult:kind==="ult",t0:performance.now(),dur:kind==="ult"?3200:kind==="skill"?1700:950});
if(list.length>5){var x=0;while(x<list.length-1&&list[x].ult)x++;list.splice(x,1)}box.appendChild(cv);if(!raf)raf=requestAnimationFrame(frame)}
W.GA_P5={play:play,clear:clear};
W.GA_ShoreFX=function(kind,host,src,tos,lvl){play("shorekeeper",kind==="evolve"||kind==="save"?"skill":kind,{box:host,from:src,hit:tos,allies:tos,level:lvl})};
W.GA_PFX=function(msg,a,ts){var k=String(msg).split(".")[1];if(String(msg).indexOf("phoebe.")===0&&FX.phoebe[k])play("phoebe",k,{from:a,hit:ts});else if(oldPFX)oldPFX(msg,a,ts)};
W.GA_BRFX=function(kind,o){play("brant",kind==="fua"?"basic":kind,{from:o.from,hit:o.hit,allies:o.allies,img:o.img,level:o.lite?"low":""})};
})(window,document);
