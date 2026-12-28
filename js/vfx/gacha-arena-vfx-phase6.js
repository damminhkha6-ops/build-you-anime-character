
/* Phase 6: VFX Yae / Raiden / Sara / Zhezhi (chỉ hình ảnh) */
(function(R){
var T=Math.PI*2,cv,g,W,H,low,calm,raf=0,L=[];
function cl(v){return v<0?0:v>1?1:v}function sg(p,a,b){return cl((p-a)/(b-a))}function ez(k){return 1-Math.pow(1-k,3)}
function rn(i){var x=Math.sin(i*127.1+3.7)*43758.5;return x-Math.floor(x)}
function clear(){cancelAnimationFrame(raf);raf=0;L=[];if(cv)cv.remove();cv=null}
function add(dur,draw,delay){
 low=innerWidth<700;calm=matchMedia("(prefers-reduced-motion: reduce)").matches;
 if(!cv||!cv.isConnected){cv=document.createElement("canvas");cv.className="p6fx";cv.setAttribute("aria-hidden","true");cv.style.cssText="position:fixed;inset:0;width:100%;height:100%;z-index:2147483300;pointer-events:none";
  var d=Math.min(devicePixelRatio||1,low?1.25:1.5);W=innerWidth;H=innerHeight;cv.width=W*d;cv.height=H*d;g=cv.getContext("2d");g.setTransform(d,0,0,d,0,0);document.body.appendChild(cv)}
 if(L.length>11)L.shift();L.push({s:performance.now()+(delay||0),d:calm?600:dur,f:draw});if(!raf)raf=requestAnimationFrame(tick)}
function tick(n){var h=document.getElementById("gaBattle");if(!cv||!cv.isConnected||document.hidden||(h&&!h.getClientRects().length))return clear();
 g.clearRect(0,0,W,H);L=L.filter(function(s){var p=(n-s.s)/s.d;if(p>=1)return false;if(p>=0){g.save();try{s.f(p)}catch(e){console.warn("P6",e);g.restore();return false}g.restore()}return true});
 if(L.length)raf=requestAnimationFrame(tick);else clear()}
function A(a){g.globalAlpha=cl(a)}
function poly(q,f,s,w){g.beginPath();q.forEach(function(p,i){g[i?"lineTo":"moveTo"](p[0],p[1])});if(f){g.closePath();g.fillStyle=f;g.fill()}if(s){g.strokeStyle=s;g.lineWidth=w||2;g.lineCap=g.lineJoin="round";g.stroke()}}
function ring(x,y,r,c,w,f){if(r<=0)return;g.beginPath();g.ellipse(x,y,r,r*(f||1),0,0,T);g.strokeStyle=c;g.lineWidth=w;g.stroke()}
function glow(x,y,r,c){if(r<=0)return;var q=g.createRadialGradient(x,y,0,x,y,r);q.addColorStop(0,c);q.addColorStop(1,"transparent");g.fillStyle=q;g.fillRect(x-r,y-r,2*r,2*r)}
function dim(c,a){var o=g.globalAlpha;A(a);g.fillStyle=c;g.fillRect(0,0,W,H);g.globalAlpha=o}
function bolt(a,b,w,c,seed){var q=[[a.x,a.y]],i,n=low?7:11;for(i=1;i<n;i++)q.push([a.x+(b.x-a.x)*i/n+(rn(seed+i)-.5)*38,a.y+(b.y-a.y)*i/n+(rn(seed-i)-.5)*24]);q.push([b.x,b.y]);poly(q,0,c,w*3.4);poly(q,0,"#fff",w)}
function bz(a,b,k,bend){var u=1-k,mx=(a.x+b.x)/2,my=(a.y+b.y)/2-bend;return{x:u*u*a.x+2*u*k*mx+k*k*b.x,y:u*u*a.y+2*u*k*my+k*k*b.y}}
function leaf(x,y,s,r,c){g.save();g.translate(x,y);g.rotate(r);g.beginPath();g.moveTo(0,-s);g.quadraticCurveTo(s*.8,0,0,s);g.quadraticCurveTo(-s*.8,0,0,-s);g.fillStyle=c;g.fill();g.restore()}
function scatter(x,y,k,n,r,c,sz){for(var i=0,m=low?n>>1:n;i<m;i++){var a=rn(i)*T,d=r*ez(k)*(.35+rn(i+5));leaf(x+Math.cos(a)*d,y+Math.sin(a)*d+k*k*40,sz*(1-k*.5),a+k*6,c)}}
/* YAE: bùa cong, 3 trụ Sakura khác dáng, đền cáo */
function ofuda(p,r){g.save();g.translate(p.x,p.y);g.rotate(r);g.fillStyle="#fff1fa";g.fillRect(-6,-11,12,22);g.fillStyle="#d62d55";g.fillRect(-2,-8,4,16);g.fillRect(-5,-3,10,2);g.restore()}
function totem(x,y,i,k,p){var h=46*ez(k);g.save();g.translate(x,y);poly([[-13,0],[-7,-8],[7,-8],[13,0]],"#3b1452","#f472b6");g.fillStyle="#8b2f6b";g.fillRect(-4,-h,8,h-7);
 if(i==0)poly([[-12,-h],[-14,-h-18],[-5,-h-10],[5,-h-10],[14,-h-18],[12,-h],[0,-h+8]],"#f9a8d4","#fff",1.5);
 else if(i==1){poly([[-17,-h-10],[17,-h-10]],0,"#e11d48",5);poly([[-13,-h-2],[13,-h-2]],0,"#e11d48",3);poly([[-9,-h-10],[-9,-h+5]],0,"#e11d48",3);poly([[9,-h-10],[9,-h+5]],0,"#e11d48",3)}
 else for(var j=0;j<5;j++)leaf(Math.cos(j*T/5)*10,-h-8+Math.sin(j*T/5)*10,9,j*T/5+1.57,"#c084fc");
 glow(0,-h-8,12+10*Math.abs(Math.sin(p*25+i)),"#a855f7cc");g.restore()}
function spots(m,n){return[[-48,20],[48,20],[0,-52]].slice(0,n||1).map(function(o){return{x:m.x+o[0],y:m.y+o[1]+30}})}
var Y={basic:function(m,t){add(900,function(p){for(var i=0;i<3;i++){var k=sg(p,i*.08,.5+i*.08);if(k>0&&k<1){for(var j=1;j<7;j++){var q=bz(m,t,cl(k-j*.035),(i-1)*130+40);A(1-j/7);glow(q.x,q.y,11-j,"#f472b6")}A(1);ofuda(bz(m,t,k,(i-1)*130+40),k*9)}}
  var h=sg(p,.6,1);if(h>0){A(1-h);for(i=0;i<4;i++)bolt(t,{x:t.x+Math.cos(i*1.57+.5)*60*ez(h),y:t.y+Math.sin(i*1.57+.5)*60*ez(h)},1.5,"#a855f7",i*9);ring(t.x,t.y,65*ez(h),"#fff",3);scatter(t.x,t.y,h,14,80,"#f9a8d4",8)}})},
 summon:function(m,n){add(1400,function(p){A(1-sg(p,.8,1));spots(m,n).forEach(function(s,i){var k=sg(p,i*.1,.35+i*.1);ring(s.x,s.y,26*k,"#f472b6",2,.35);if(k>0){totem(s.x,s.y,i,k,p);if(p>.55)bolt({x:s.x,y:s.y-54*k},{x:s.x+(rn(i+(p*20|0))-.5)*44,y:s.y-74},1,"#c084fc",p*99|0)}})})},
 strike:function(m,t,n){add(1100,function(p){A(1-sg(p,.82,1));spots(m,n).forEach(function(s,i){totem(s.x,s.y,i,1,p);var a={x:s.x,y:s.y-54},h=sg(p,.3+i*.12,.55+i*.12);if(h>0&&h<1){bolt(a,t,2.4,"#a855f7",(p*30|0)+i*7);glow(t.x,t.y,55,"#e879f9aa")}});var e=sg(p,.6,1);if(e)scatter(t.x,t.y,e,12,70,"#f9a8d4",7)})},
 ult:function(m,ts,n){add(4200,function(p){var f=1-sg(p,.88,1),cx=W/2,cy=H*.3,s=Math.min(W,600)/600;dim("#1a0520",.5*f);A(f*sg(p,0,.12));
  var by=H*.62;[-1,1].forEach(function(d){poly([[cx+d*180*s,by],[cx+d*170*s,by-230*s]],0,"#b91c3c",18*s)});poly([[cx-240*s,by-245*s],[cx,by-228*s],[cx+240*s,by-245*s]],0,"#e11d48",22*s);poly([[cx-200*s,by-190*s],[cx+200*s,by-190*s]],0,"#b91c3c",12*s);
  var k=sg(p,.14,.35);A(f*k*.75);g.save();g.translate(cx,cy);g.scale(s*(1.6-.6*ez(k)),s*(1.6-.6*ez(k)));poly([[0,110],[-85,30],[-105,-105],[-40,-45],[40,-45],[105,-105],[85,30]],"#7e22ce55","#f9a8d4",5);[-1,1].forEach(function(d){poly([[d*62,0],[d*22,18],[d*46,-10]],"#fff")});g.restore();
  A(f);glow(cx,cy-60,190*s*sg(p,.25,.45),"#c084fcaa");
  for(var w=0,N=3+(n||0);w<N;w++){var a=.4+w*.3/N,h=sg(p,a,a+.09);if(h>0&&h<1)ts.forEach(function(t,i){A(1-h);bolt({x:t.x+(rn(w+i)-.5)*120,y:0},t,3,"#a855f7",(p*40|0)+w*11+i);ring(t.x,t.y+25,70*h,"#e879f9",3,.4)})}
  var c=sg(p,.73,.88);if(c>0&&c<1){dim("#f5d0fe",.55*(1-sg(c,0,.35)));A(1-c);ts.forEach(function(t,i){bolt({x:t.x,y:0},t,8,"#7e22ce",(p*30|0)+i);glow(t.x,t.y,130,"#e879f9");ring(t.x,t.y,150*ez(c),"#fff",5)})}
  var e=sg(p,.74,1);if(e){A(1-e*e);for(var i=0;i<(low?22:46);i++)leaf((rn(i)*W+e*70)%W,rn(i+2)*H*.6+e*H*.45*rn(i+3),8,i+e*7,i%4?"#f9a8d4":"#c084fc")}})}};
R.GA_YaeFX={basic:Y.basic,summon:Y.summon,strike:Y.strike,ult:Y.ult,stop:clear};
/* RAIDEN: trăng kiếm, Mắt Lôi, nhất đao */
function slash(x,y,an,len,k){if(k<=0)return;g.save();g.translate(x,y);g.rotate(an);var h=ez(sg(k,0,.45))*len,o=-len/2;A(1-sg(k,.55,1));poly([[o,0],[o+h*.55,-14],[o+h,0],[o+h*.55,-3]],"#8b5cf6","#4c1d95",3);poly([[o,0],[o+h*.55,-9],[o+h,0]],"#fff");
 bolt({x:o,y:6},{x:o+h,y:-8},1,"#c084fc",k*30|0);g.restore()}
function eye(x,y,s,o,p){g.save();g.translate(x,y);g.scale(s,s);glow(0,0,95*o,"#7c3aed99");var h=38*o;g.beginPath();g.moveTo(-72,0);g.quadraticCurveTo(0,-h*1.6,72,0);g.quadraticCurveTo(0,h*1.6,-72,0);g.fillStyle="#17052e";g.fill();g.strokeStyle="#ffd76a";g.lineWidth=3;g.stroke();
 if(o>.3){ring(0,0,h*.7,"#c084fc",5);ring(0,0,h*.35,"#fff",3);poly([[0,-h*.6],[4,0],[0,h*.6],[-4,0]],"#fff")}
 for(var i=0;i<8;i++){var a=p*5+i*T/8,X=Math.cos(a)*92,Yy=Math.sin(a)*52;poly([[X,Yy-7],[X+4,Yy],[X,Yy+7],[X-4,Yy]],i%2?"#ffd76a":"#a855f7")}ring(0,0,92,"#a855f766",2,.57);g.restore()}
var P={rai_basic:function(m,ts){add(800,function(p){ts.forEach(function(t){slash(t.x,t.y,-.65,150,sg(p,0,.7));slash(t.x,t.y,.55,130,sg(p,.22,.95));var h=sg(p,.3,1);if(h>0&&h<1){A(1-h);for(var i=0;i<4;i++)bolt(t,{x:t.x+(rn(i)-.5)*130*h,y:t.y+(rn(i+4)-.5)*110*h},.8,"#a855f7",i)}})})},
 rai_skill:function(m,ts){add(2100,function(p){A(1-sg(p,.82,1));eye(m.x,m.y-85,low?.8:1.1,ez(sg(p,.08,.4)),p);ts.forEach(function(t,i){var h=sg(p,.5+i*.04,.75+i*.04);if(h>0&&h<1){bolt({x:m.x,y:m.y-85},t,2,"#7c3aed",(p*30|0)+i);ring(t.x,t.y,55*h,"#ffd76a",3)}})})},
 rai_drum:function(m,ts){add(900,function(p){ts.forEach(function(t){A(1-sg(p,.75,1));eye(t.x,t.y-105,.45,ez(sg(p,0,.3)),p);var h=sg(p,.3,.8);if(h>0&&h<1){bolt({x:t.x,y:t.y-90},t,5,"#6d28d9",p*30|0);ring(t.x,t.y+20,80*ez(h),"#ffd76a",4,.35);slash(t.x,t.y,1.57,120,h)}})})},
 rai_ult:function(m,ts){add(5000,function(p){var f=1-sg(p,.86,1);dim("#0b0218",.58*f*sg(p,0,.1));var c=sg(p,.08,.45);
  if(p<.46){A(1);ring(m.x,m.y,95*(1-c)+20,"#c084fc",3);glow(m.x,m.y,40+60*c,"#a855f7cc");var l=40+150*ez(c);poly([[m.x-20,m.y+30],[m.x-20+l*.5,m.y+30-l*.87]],0,"#a855f7",10);poly([[m.x-20,m.y+30],[m.x-20+l*.5,m.y+30-l*.87]],0,"#fff",3);for(var i=0;i<5;i++)bolt({x:m.x+(rn(i)-.5)*220*(1-c),y:m.y+(rn(i+9)-.5)*220*(1-c)},m,.8,"#7c3aed",(p*60|0)+i)}
  var k=sg(p,.46,.52),a={x:-40,y:H*.82},b={x:W+40,y:H*.18};
  if(k>0){var e={x:a.x+(b.x-a.x)*k,y:a.y+(b.y-a.y)*k},o=(1-sg(p,.56,.84))*26*f;A(f*(1-sg(p,.75,.95)));
   poly([[a.x,a.y],[(a.x+e.x)/2,(a.y+e.y)/2-o-7],[e.x,e.y],[(a.x+e.x)/2,(a.y+e.y)/2+o+7]],"#05000c","#a855f7",6);poly([[a.x,a.y-o],[e.x,e.y-o]],0,"#fff",4);poly([[a.x,a.y+o],[e.x,e.y+o]],0,"#ffd76a",2);
   for(i=0;i<6;i++){var u=(i+.5)/6;bolt({x:W*u,y:a.y+(b.y-a.y)*u},{x:W*u+(rn(i)-.3)*130,y:a.y+(b.y-a.y)*u+(i%2?-90:90)},1,"#8b5cf6",(p*25|0)+i)}}
  var x=sg(p,.52,.8);if(x>0&&x<1){dim("#fff",.6*(1-sg(x,0,.25)));A(1-x);ring(W/2,H/2,ez(x)*Math.max(W,H)*.7,"#e9d5ff",10*(1-x)+1);ts.forEach(function(t){slash(t.x,t.y,-.6,200,x)})}})},
/* SARA: cung, tên, lông quạ, trận Tengu */
 sara_basic:function(m,ts){var t=ts[0];if(t)add(800,function(p){var an=Math.atan2(t.y-m.y,t.x-m.x);g.save();g.translate(m.x,m.y);g.rotate(an);A(1-sg(p,.35,.6));var d=18*sg(p,0,.28)*(1-sg(p,.28,.34));g.beginPath();g.arc(0,0,34,-1.2,1.2);g.strokeStyle="#ffd66b";g.lineWidth=4;g.stroke();poly([[12,-32],[-d,0],[12,32]],0,"#fff",1.5);g.restore();
  var k=sg(p,.28,.56);if(k>0&&k<1){var D=Math.hypot(t.x-m.x,t.y-m.y)*k;g.save();g.translate(m.x,m.y);g.rotate(an);A(1);bolt({x:Math.max(0,D-110),y:0},{x:D,y:0},1.6,"#7e22ce",p*40|0);poly([[D-38,0],[D,0]],0,"#ffd66b",4);poly([[D+14,0],[D-4,-7],[D-4,7]],"#fff");poly([[D-44,-8],[D-30,0],[D-44,8]],0,"#dc2626",4);g.restore()}
  var h=sg(p,.56,1);if(h>0){A(1-h);ring(t.x,t.y,55*ez(h),"#c084fc",4);bolt({x:t.x-45,y:t.y-30},{x:t.x+40,y:t.y+34},1.5,"#a855f7",h*20|0);scatter(t.x,t.y,h,10,85,"#171020",13);scatter(t.x,t.y,h,6,60,"#a855f7",6)}})},
 sara_skill:function(m,ts){var t=ts[0]||m;add(1800,function(p){var c=sg(p,0,.3);A(1-sg(p,.85,1));if(p<.32){ring(m.x,m.y,75*(1-c)+18,"#ffd66b",3);glow(m.x,m.y,50*c,"#a855f7cc")}
  var k=sg(p,.15,.45),q=bz(m,{x:t.x,y:t.y-80},ez(k),90);if(k>0&&p<.65){glow(q.x,q.y,35+15*Math.sin(p*40),"#a855f7cc");leaf(q.x,q.y,30,.5,"#120a1c");poly([[q.x+13,q.y-24],[q.x-13,q.y+24]],0,"#ffd66b",2)}
  if(p>.55&&p<.75)bolt({x:t.x,y:0},t,4,"#7e22ce",p*40|0);
  var b=sg(p,.6,.85);if(b>0){for(var i=0;i<6;i++){var u=(b*1.4+i/6)%1,s=bz(m,t,u,70);glow(s.x,s.y,9,"#ffd66b")}ring(t.x,t.y+30,48*ez(b),"#dc2626",3,.4);[-1,1].forEach(function(d){for(var j=0;j<4;j++)poly([[t.x+d*14,t.y-8+j*5],[t.x+d*(58-j*7)*b,t.y-40+j*13]],0,j%2?"#a855f7":"#ffd66b",3)})}})},
 sara_ult:function(m,ts,al){add(3600,function(p){var f=1-sg(p,.86,1),c={x:W/2,y:H*.46},r=Math.min(W*.42,250)*ez(sg(p,0,.25));dim("#0d0314",.48*f);A(f);
  [1,.72].forEach(function(s,j){var q=[],i;for(i=0;i<=8;i++){var a=i*T/8+(j?-p:p)*1.5;q.push([c.x+Math.cos(a)*r*s,c.y+Math.sin(a)*r*s*.45])}poly(q,0,j?"#dc2626":"#ffd66b",3)});
  var w=ez(sg(p,.18,.4));[-1,1].forEach(function(d){for(var i=0;i<(low?6:9);i++)poly([[c.x+d*12,c.y-70],[c.x+d*(70+i*20)*w,c.y-170+i*(low?26:20)],[c.x+d*(30+i*9)*w,c.y-90+i*14]],i%2?"#1b0f26":"#2e1065","#a855f7",1.5)});
  var h=sg(p,.4,.52);if(h>0&&h<1){bolt({x:c.x,y:0},c,9,"#7e22ce",p*40|0);glow(c.x,c.y,160,"#c084fc")}
  [.5,.62,.74].forEach(function(a,w2){var k=sg(p,a,a+.11);if(k>0&&k<1){ring(c.x,c.y,r*1.5*ez(k),"#a855f7",5*(1-k)+1,.5);ts.forEach(function(t,i){bolt(c,t,2.5-w2*.4,"#9333ea",(p*30|0)+i+w2*9);glow(t.x,t.y,45,"#ffd66baa")})}});
  (al||[]).forEach(function(t){var k=sg(p,.7,.9);if(k>0){poly([[c.x,c.y],[c.x+(t.x-c.x)*k,c.y+(t.y-c.y)*k]],0,"#ffd66b",2);ring(t.x,t.y,36*k,"#ffd66b",3)}});
  var e=sg(p,.5,1);if(e){A((1-e)*f);scatter(c.x,c.y,e,28,W*.45,"#171020",15)}})}};
/* ZHEZHI: nét cọ, hạc mực, cuộn tranh */
function brush(a,b,bend,k,w){var n=Math.max(24,Math.hypot(b.x-a.x,b.y-a.y)/(low?4:3)|0),i;for(i=0;i<=n*k;i++){var u=i/n,q=bz(a,b,u,bend),r=w*(.25+Math.sin(u*Math.PI)*.75);g.beginPath();g.arc(q.x,q.y,r,0,T);g.fillStyle=i%5?"#0b2233":"#1d5570";g.fill();if(i%3==0){g.fillStyle="#9fe7f5";g.fillRect(q.x-r*.4,q.y-r,2,2)}}}
function ice(x,y,k,s){for(var i=0;i<6;i++){var a=i*T/6+.3,d=s*ez(k),X=x+Math.cos(a)*d,Yy=y+Math.sin(a)*d;poly([[x,y],[X-Math.sin(a)*7,Yy+Math.cos(a)*7],[x+Math.cos(a)*d*1.4,y+Math.sin(a)*d*1.4],[X+Math.sin(a)*7,Yy-Math.cos(a)*7]],"#bff4ffcc","#3fb6c9",1.5)}}
var CR=[[[-10,0],[-35,-22],[-70,-34],[-52,-12],[-12,8]],[[10,0],[35,-22],[70,-34],[52,-12],[12,8]],[[0,14],[-2,-6],[6,-26],[20,-32],[34,-28]],[[0,12],[-10,32],[-24,48]],[[2,12],[6,34],[2,54]]];
function crane(x,y,s,k,flap){g.save();g.translate(x,y);g.scale(s,s);glow(0,0,70,"#7fe0ee66");CR.forEach(function(st,i){var u=cl(k*CR.length-i);if(!u)return;var q=st.map(function(v){return[v[0],i<2?v[1]+flap*Math.abs(v[0])/3:v[1]]}).slice(0,Math.max(2,Math.ceil(u*st.length)));poly(q,0,"#0b2233",9);poly(q,0,"#d9fbff",3)});g.restore()}
function splat(t,k){A(1-sg(k,.6,1));for(var i=0;i<9;i++){var a=rn(i)*T,d=55*ez(k)*(.3+rn(i+2));g.beginPath();g.arc(t.x+Math.cos(a)*d,t.y+Math.sin(a)*d,3+7*rn(i+4)*(1-k*.6),0,T);g.fillStyle="#0b2233";g.fill()}ice(t.x,t.y,k,34)}
var Z={zbasic:function(m,ts){add(1000,function(p){ts.forEach(function(t){A(1-sg(p,.6,.85));brush(m,t,120,ez(sg(p,0,.5)),10);var h=sg(p,.48,1);if(h>0)splat(t,h)})})},
 zskill:function(m,ts){add(1900,function(p){A(1-sg(p,.85,1));var f=sg(p,.55,.85),t=ts[0]||m,q=bz({x:m.x,y:m.y-80},t,f,60);ring(m.x,m.y+35,55*sg(p,0,.2),"#7fe0ee",3,.35);crane(q.x,q.y,.9,sg(p,.05,.5),Math.sin(p*30));var h=sg(p,.82,1);if(h>0)ts.forEach(function(x){splat(x,h)})})},
 zassist:function(m,ts){add(900,function(p){ts.forEach(function(t){var k=sg(p,0,.55);if(k<1){brush(m,t,90,k,4);var q=bz(m,t,k,90);crane(q.x,q.y,.45,1,Math.sin(p*35))}else splat(t,sg(p,.55,1))})})},
 zbless:function(m,ts){add(1100,function(p){A(1-sg(p,.75,1));ts.forEach(function(t){brush({x:t.x-55,y:t.y+40},{x:t.x+55,y:t.y-40},-90,ez(sg(p,0,.6)),6);ring(t.x,t.y,50*ez(sg(p,.4,.8)),"#7fe0ee",3)})})},
 zult:function(m,ts){add(4400,function(p){var f=1-sg(p,.86,1),o=ez(sg(p,0,.18)),w=Math.min(W*.94,760),h=Math.min(H*.42,330),x=W/2,y=H*.42;dim("#041421",.45*f);A(.92*f);g.fillStyle="#e6f4f2";g.fillRect(x-w*o/2,y-h/2,w*o,h);[-1,1].forEach(function(d){g.fillStyle="#123a4a";g.fillRect(x+d*w*o/2-5,y-h/2-8,10,h+16)});A(f);
  brush({x:x-w*.45,y:y+h*.3},{x:x+w*.05,y:y+h*.3},h*.9,ez(sg(p,.14,.3)),9);brush({x:x-w*.12,y:y+h*.34},{x:x+w*.45,y:y+h*.28},h*.6,ez(sg(p,.24,.4)),7);brush({x:x-w*.4,y:y+h*.4},{x:x+w*.4,y:y+h*.4},-20,ez(sg(p,.32,.46)),5);
  var c=sg(p,.38,.56),z=sg(p,.56,.72);crane(x,y-h*.12-z*h*.5,(low?.9:1.3)*(1+z),c,Math.sin(p*28));
  ts.forEach(function(t,i){var k=sg(p,.58,.72);if(k>0){A(f);brush({x:x,y:y},t,(i%2?-1:1)*80,ez(k),6);if(k>.6)ice((x+t.x)/2,(y+t.y)/2,k,16)}var b=sg(p,.72,.9);if(b>0){A(f);ring(t.x,t.y,110*ez(b),"#bff4ff",5*(1-b)+1);splat(t,b);ice(t.x,t.y,b,60)}});
  var e=sg(p,.75,1);if(e){A(1-e);for(var i=0;i<(low?25:55);i++)glow(x+(rn(i)-.5)*w,y+(rn(i+7)-.5)*h-e*90*rn(i+3),5,i%3?"#9fe7f5":"#fff")}})}};
for(var k in Z)P[k]=Z[k];
R.GA_P6={clear:clear,kinds:Object.keys(P),play:function(k,m,ts,al,d){if(!P[k]||!m)return false;ts=(ts||[]).filter(Boolean);if(calm=matchMedia("(prefers-reduced-motion: reduce)").matches){add(600,function(p){A(1-p);ts.concat([m]).forEach(function(t){ring(t.x,t.y,44,"#c4b5fd",4)})});return true}
 var fn=function(){P[k](m,ts,al)};fn();if(d&&L.length)L[L.length-1].s+=d;return true}};
var B=R.GA_BotanicInkVFX;if(B&&B.play){var op=B.play,oc=B.clear;B.play=function(k,o){if(Z[k]&&R.GA_P6.play(k,o.from,o.to,null,o.delay))return;return op.apply(this,arguments)};B.clear=function(){clear();return oc&&oc.apply(this,arguments)}}
})(window);
