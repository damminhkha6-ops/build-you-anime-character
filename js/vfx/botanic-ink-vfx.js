
(function(W){
var D=document,T=Math.PI*2,list=[],cv,g,raf=0,lite=false;
function cl(v){return v<0?0:v>1?1:v}
function ph(t,a,b){return cl((t-a)/(b-a))}
function out(v){return 1-Math.pow(1-v,3)}
function rnd(i){var v=Math.sin(i*127.1+9.7)*43758.5453;return v-Math.floor(v)}
function bez(a,c,d,b){return function(u){var v=1-u,k=v*v*v,l=3*v*v*u,m=3*v*u*u,n=u*u*u;return{x:k*a.x+l*c.x+m*d.x+n*b.x,y:k*a.y+l*c.y+m*d.y+n*b.y}}}
function arc(a,b,h){var dx=b.x-a.x,dy=b.y-a.y;return bez(a,{x:a.x+dx*.2-dy*h,y:a.y+dy*.2+dx*h},{x:a.x+dx*.75+dy*h*.5,y:a.y+dy*.75-dx*h*.5},b)}
function P(x,y){return{x:x,y:y}}
function ang(f,u){var a=f(cl(u-.01)),b=f(cl(u+.01));return Math.atan2(b.y-a.y,b.x-a.x)}
function begin(x,y,r,s){g.save();g.translate(x,y);g.rotate(r||0);if(s!=null)g.scale(s,s);g.beginPath()}
function glow(x,y,r,c,a){if(a<=0||r<=0)return;var q=g.createRadialGradient(x,y,0,x,y,r);q.addColorStop(0,"rgba("+c+","+a+")");q.addColorStop(1,"rgba("+c+",0)");g.fillStyle=q;g.fillRect(x-r,y-r,r*2,r*2)}
function text(s,x,y,a,c,sz){if(a<=0)return;g.save();g.globalAlpha=a;g.font="italic 700 "+sz+"px serif";g.textAlign="center";g.lineWidth=4;g.strokeStyle=c[1];g.strokeText(s,x,y);g.fillStyle=c[0];g.fillText(s,x,y);g.restore()}
/* ---- botany ---- */
function leaf(x,y,r,s,a){if(s<=0||a<=0)return;begin(x,y,r,s);g.globalAlpha=a;g.moveTo(0,0);g.quadraticCurveTo(7,-11,22,0);g.quadraticCurveTo(9,9,0,0);g.fillStyle="#79c957";g.fill();g.beginPath();g.moveTo(1,0);g.quadraticCurveTo(10,-2,19,0);g.strokeStyle="#e7ffb0";g.lineWidth=1;g.stroke();g.restore()}
function petal(L,w,c,c2){var q=g.createLinearGradient(0,0,0,-L);q.addColorStop(0,c);q.addColorStop(1,c2);g.beginPath();g.moveTo(0,0);g.bezierCurveTo(-w,-L*.25,-w*.8,-L*.75,0,-L);g.bezierCurveTo(w*.8,-L*.75,w,-L*.25,0,0);g.fillStyle=q;g.fill();g.strokeStyle="rgba(255,255,235,.7)";g.lineWidth=1;g.stroke()}
function flower(x,y,r,o,rot,a){if(o<=0||a<=0)return;g.save();g.translate(x,y);g.rotate(rot);g.globalAlpha=a;for(var i=0;i<6;i++){g.save();g.rotate(i*T/6*o);petal(r*(.4+.6*o),r*.45*(.3+.7*o),"#e9d85a","#fffbe6");g.restore()}g.beginPath();g.arc(0,0,r*.22*o,0,T);g.fillStyle="#ffb938";g.fill();g.restore()}
function vine(f,grow,a,t,wd){if(grow<=0||a<=0)return;var n=34,k,s,i,p,q,u,w,r;g.save();g.globalAlpha=a;g.lineCap="round";
 for(s=0;s<2;s++)for(i=1;i<=n*grow;i++){g.beginPath();for(k=0;k<2;k++){u=(i-1+k)/n;p=f(u);r=ang(f,u)+Math.PI/2;w=s?Math.sin(u*22-t*5)*9*(1-u*.5):0;q=P(p.x+Math.cos(r)*w,p.y+Math.sin(r)*w);k?g.lineTo(q.x,q.y):g.moveTo(q.x,q.y)}g.strokeStyle=s?"#b8e66a":"#2f7d4a";g.lineWidth=(s?1.6:wd)*(1.15-i/n*.8);g.stroke()}
 g.restore();
 for(i=1;i<8;i++){u=i/8;var born=out(cl((grow-u)*4));p=f(u);r=ang(f,u);leaf(p.x,p.y,r+(i%2?1:-1)*(1.1+Math.sin(t*3+i)*.15),born*(wd/7),a);if(i%3==0)flower(p.x,p.y,wd*1.7,out(cl((grow-u-.1)*3)),t+i,a)}}
function circle(x,y,r,t,a){if(a<=0)return;g.save();g.translate(x,y);g.scale(1,.34);g.globalAlpha=a;g.strokeStyle="#e9f58a";g.lineWidth=2;[1,.82,.45].forEach(function(k){g.beginPath();g.arc(0,0,r*k,0,T);g.stroke()});g.rotate(t);for(var i=0;i<10;i++){g.rotate(T/10);leaf(r*.5,0,.45,r/70,a)}g.restore()}
function wave(x,y,v,R,a){if(v<=0||v>=1)return;var r=R*out(v),i,q;g.save();g.globalAlpha=(1-v)*a;for(i=0;i<3;i++){g.beginPath();g.ellipse(x,y,r*(1-i*.16),r*(1-i*.16)*.55,0,0,T);g.strokeStyle=["#fff8c0","#c5ee66","#48c9a0"][i];g.lineWidth=7-i*2;g.stroke()}g.restore();for(i=0;i<14;i++){q=i*T/14+v;leaf(x+Math.cos(q)*r,y+Math.sin(q)*r*.55,q+1.6,.8,(1-v)*a)}}
function drift(x,y,n,v,R,fn){for(var i=0;i<n;i++){var q=rnd(i)*T,d=R*(.2+rnd(i+40))*out(v);fn(x+Math.cos(q)*d+Math.sin(v*7+i)*9,y+Math.sin(q)*d*.6+v*v*60,q+v*5,i)}}
function petals(x,y,v,R,n){if(v<=0||v>=1)return;drift(x,y,n,v,R,function(px,py,r,i){if(i%3==0)leaf(px,py,r,.7,1-v);else if(i%3==1){begin(px,py,r);g.globalAlpha=1-v;petal(12,6,"#f3df63","#fffbe6");g.restore()}else glow(px,py,7,"255,240,150",1-v)})}
function heal(p,t,s,label){var o=out(ph(t,s,s+.45)),a=1-ph(t,s+.8,s+1.3);if(t<s||a<=0)return;glow(p.x,p.y,70,"200,245,110",.55*a);wave(p.x,p.y+18,ph(t,s,s+.8),95,1);
 [-1,1].forEach(function(d){vine(bez(P(p.x+d*38,p.y+42),P(p.x+d*62,p.y),P(p.x+d*10,p.y+5),P(p.x+d*30,p.y-40)),o,a,t,4)});
 flower(p.x,p.y-34,27,o,Math.sin(t*2)*.2,a);petals(p.x,p.y-20,ph(t,s+.45,s+1.35),65,12);if(label)text(label,p.x,p.y+40-18*o,a*o,["#fbffd0","#173d27"],13)}
/* ---- ink ---- */
var INK="21,38,66",BLUE="38,103,176",VIO="106,70,168";
function brush(f,from,to,w,c,a,seed){if(to<=from||a<=0)return;g.save();g.lineCap="round";for(var b=0;b<7;b++){var off=(b-3)/6,edge=Math.abs(off)*2,end=to-rnd(seed+b)*.09*edge,n=26,i,u,p,r,prev=null,pr;
 for(i=0;i<=n;i++){u=from+(end-from)*i/n;if(u<0)break;p=f(u);r=ang(f,u)+1.5708;pr=Math.pow(Math.sin(Math.PI*cl(u*.9+.05)),.6);var q=P(p.x+Math.cos(r)*off*w*pr,p.y+Math.sin(r)*off*w*pr);
  if(prev&&!(edge>.6&&u>.6&&rnd(seed+b*31+i)>.7)){g.beginPath();g.moveTo(prev.x,prev.y);g.lineTo(q.x,q.y);g.lineWidth=Math.max(.6,w/5*pr);g.strokeStyle="rgba("+c+","+a*(1-edge*.45)+")";g.stroke()}prev=q}}g.restore()}
function blot(x,y,r,seed,c,a){if(r<=0||a<=0)return;for(var l=0;l<4;l++){g.beginPath();var R=r*(1-l*.2),i,q,m,pts=[];for(i=0;i<18;i++){q=i/18*T;m=R*(.75+rnd(seed+l*19+i)*.5);pts.push(P(x+Math.cos(q)*m,y+Math.sin(q)*m*.8))}g.moveTo((pts[17].x+pts[0].x)/2,(pts[17].y+pts[0].y)/2);for(i=0;i<18;i++){var p=pts[i],n=pts[(i+1)%18];g.quadraticCurveTo(p.x,p.y,(p.x+n.x)/2,(p.y+n.y)/2)}g.fillStyle="rgba("+c+","+a*(.14+l*.09)+")";g.fill()}}
function crane(x,y,s,r,t,c,a){if(a<=0||s<=0)return;var f=Math.sin(t*13)*22;g.save();g.translate(x,y);g.rotate(r);if(Math.cos(r)<0)g.scale(1,-1);g.scale(s,s);g.globalAlpha=a;
 function wing(dx,h,al){g.beginPath();g.moveTo(8,0);g.quadraticCurveTo(dx,-h*.8,dx-30,-h-12);g.quadraticCurveTo(dx-12,-h*.45,-12,2);g.fillStyle="rgba("+c+","+al+")";g.fill();for(var i=0;i<3;i++){g.beginPath();g.moveTo(-6-i*5,0);g.quadraticCurveTo(dx-12-i*6,-h*.5,dx-30-i*9,-h-10+i*9);g.strokeStyle="rgba("+c+",.8)";g.lineWidth=2.4-i*.6;g.stroke()}}
 wing(16,20+f*.7,.4);g.beginPath();g.moveTo(34,-6);g.quadraticCurveTo(14,-8,6,-4);g.quadraticCurveTo(-8,-8,-22,2);g.quadraticCurveTo(-2,11,12,3);g.quadraticCurveTo(22,-3,34,-6);g.fillStyle="rgb("+c+")";g.fill();wing(4,28+f,.85);
 g.strokeStyle="rgb("+c+")";g.lineWidth=1.6;for(var i=0;i<3;i++){g.beginPath();g.moveTo(-18,2);g.quadraticCurveTo(-36,i*5-2,-56,i*9-6+Math.sin(t*9+i)*4);g.stroke()}g.restore()}
function flick(x,y,v,R,c,seed){if(v<=0||v>=1)return;for(var i=0;i<11;i++){var q=i*T/11+rnd(seed+i),r0=R*.3+R*out(v)*rnd(seed+i+9),r1=r0+R*.45*(1-v);brush(arc(P(x+Math.cos(q)*r0,y+Math.sin(q)*r0),P(x+Math.cos(q+.2)*r1,y+Math.sin(q+.2)*r1),.3),0,1,7*(1-v)+2,c,1-v,seed+i)}}
function enso(x,y,r,v,w,c,a,seed){brush(function(u){var q=-1.9+u*5.9;return P(x+Math.cos(q)*r*(1+u*.08),y+Math.sin(q)*r*.85)},0,v,w,c,a,seed)}
var FX={
 vskill:{d:2.5,run:function(e,t){var o=e.from,ch=ph(t,0,.45),a=1-ph(t,1.8,2.45),i;
  for(i=0;i<22;i++){var v=cl(ch*1.3-rnd(i)*.3),q=rnd(i+5)*T+v*4,r=90*(1-v)+8;if(v>0&&v<1)glow(o.x+Math.cos(q)*r,o.y+Math.sin(q)*r*.7,9,i%2?"240,255,140":"120,235,160",v)}
  glow(o.x,o.y,85,"215,250,120",.6*ch*(1-ph(t,.8,1.4)));circle(o.x,o.y+32,62,t,ch*a);
  e.to.forEach(function(p,i){var s=.35+i*.08;if(Math.hypot(p.x-o.x,p.y-o.y)>30)vine(arc(o,p,i%2?.38:-.38),out(ph(t,s,s+.75)),a,t,7);heal(p,t,s+.65,e.label)})}},
 vult:{d:3,dim:1,run:function(e,t,w,h){var a=ph(t,0,.3)*(1-ph(t,2.4,3)),cx=w/2,by=h*.66,R=Math.min(w*.3,h*.24,190),o=out(ph(t,.7,1.65)),rise=out(ph(t,.2,.9)),i,l;
  var q=g.createLinearGradient(0,0,0,h);q.addColorStop(0,"rgba(6,62,62,0)");q.addColorStop(.45,"rgba(10,104,88,"+.82*a+")");q.addColorStop(.75,"rgba(186,139,40,"+.7*a+")");q.addColorStop(1,"rgba(20,50,30,0)");g.fillStyle=q;g.fillRect(0,0,w,h);
  glow(cx,by-R*.6,R*2.2,"255,226,120",.6*o*a);circle(cx,by,R*1.35,t*.8,ph(t,0,.4)*a);
  [-1,1].forEach(function(d){vine(bez(P(cx,by),P(cx+d*R*2,by-R*.1),P(cx-d*R*.4,by-R*1.5),P(cx+d*R*1.25,by-R*1.75)),out(ph(t,.25,1.5)),a,t,11)});
  g.save();g.translate(cx,by-R*.15*rise);g.globalAlpha=a;
  [[7,1.25,1.5,"#1f8a68","#9fe08a"],[6,1.1,1.1,"#cfae35","#fff0a0"],[5,.85,.65,"#f0d870","#fffdf0"]].forEach(function(L,l){for(i=0;i<L[0];i++){g.save();g.rotate((i/(L[0]-1)-.5)*2*(.12+L[2]*o));petal(R*L[1]*rise*(l?1:.9),R*(.2+.16*o),L[3],L[4]);g.restore()}});
  g.restore();glow(cx,by-R*.45,R*.6,"255,255,215",o*a);
  wave(cx,by-R*.4,ph(t,1.55,2.35),Math.max(w,h)*.8,1);
  e.to.forEach(function(p,i){heal(p,t,1.75+i*.08,e.label)});
  e.foes.forEach(function(p){vine(function(u){var q=u*T*1.3+1;return P(p.x+Math.cos(q)*38,p.y+40-u*70+Math.sin(q)*10)},out(ph(t,1.8,2.4)),1-ph(t,2.5,3),t,3.5)});
  petals(cx,by-R*.6,ph(t,1.6,3),R*2.4,lite?20:48);text(e.title,cx,h*.2,ph(t,.5,.9)*a,["#fdffd8","#0d3d33"],Math.min(38,w*.08))}},
 zskill:{d:2.2,run:function(e,t){var o=e.from;enso(o.x,o.y,44,out(ph(t,0,.4)),13,INK,1-ph(t,.5,1),3);
  e.to.forEach(function(p,i){var f=arc(o,p,i%2?-.5:.5),dr=out(ph(t,.25,.75)),fly=ph(t,.55,1.35),m=fly*fly*(3-2*fly),a=1-ph(t,1.35,1.9);
   brush(f,m*.8,dr,22,INK,.75*a,i*7);brush(arc(o,p,i%2?-.38:.38),m*.7,out(ph(t,.45,1.1)),10,VIO,.5*a,i+50);
   if(t>.55&&t<1.4){var c=f(m);blot(c.x,c.y,20,i,BLUE,.35);crane(c.x,c.y,.5+.5*out(ph(t,.55,.85)),ang(f,m),t,BLUE,1)}
   var b=ph(t,1.33,1.65);blot(p.x,p.y,56*out(b),i+2,INK,b*(1-ph(t,1.6,2.2)));blot(p.x+14,p.y-8,34*out(b),i+8,VIO,b*(1-ph(t,1.6,2.2)));flick(p.x,p.y,ph(t,1.35,2.15),75,INK,i*3)})}},
 zassist:{d:1.45,run:function(e,t){var o=e.from;e.to.forEach(function(p){
  [[-105,-65],[115,-35],[-20,105]].forEach(function(s,i){var st=P(p.x+s[0],p.y+s[1]),f=arc(st,P(p.x-s[0]*.45,p.y-s[1]*.45),.22),ch=ph(t,0,.3),v=ph(t,.25+i*.11,.62+i*.11);
   blot(st.x,st.y,18*out(ch),i,VIO,ch*(1-ph(t,.3,.6)));brush(f,Math.max(0,v-.55),v,15,i==1?BLUE:VIO,1-ph(t,.85,1.2),i*13);
   if(v>0&&v<1){var c=f(v);crane(c.x,c.y,.42,ang(f,v),t*2+i,i==1?BLUE:VIO,1)}});
  [1,-1].forEach(function(d,i){brush(arc(P(p.x-55*d,p.y-55),P(p.x+55*d,p.y+55),.12*d),0,out(ph(t,.72+i*.07,.86+i*.07)),20,INK,1-ph(t,1,1.4),i+90)});
  blot(p.x,p.y,42*out(ph(t,.8,1)),4,BLUE,1-ph(t,.95,1.4));flick(p.x,p.y,ph(t,.82,1.42),58,VIO,21)});
  brush(arc(P(o.x-30,o.y+10),P(o.x+30,o.y-18),.4),0,out(ph(t,0,.25)),9,BLUE,1-ph(t,.3,.6),61)}},
 zbasic:{d:.9,run:function(e,t){e.to.forEach(function(p){var f=arc(e.from,p,.18),v=ph(t,0,.5);brush(f,Math.max(0,v-.4),out(v),12,INK,1-ph(t,.5,.8),40);blot(p.x,p.y,30*out(ph(t,.4,.6)),6,INK,1-ph(t,.55,.9));flick(p.x,p.y,ph(t,.45,.9),40,BLUE,12)})}},
 zbless:{d:1.8,run:function(e,t){e.to.forEach(function(p){var a=1-ph(t,1.2,1.8);enso(p.x,p.y,52,out(ph(t,.3,.9)),12,BLUE,a,8);enso(p.x,p.y,66,out(ph(t,.5,1.1)),5,VIO,a,15);var v=ph(t,.7,1.7);if(v>0)crane(p.x+Math.sin(v*5)*22,p.y-v*80,.6,-1.2,t,BLUE,Math.sin(v*Math.PI));flick(p.x,p.y,ph(t,1.1,1.75),55,VIO,33)})}},
 zult:{d:3,dim:1,run:function(e,t,w,h){var a=ph(t,0,.25)*(1-ph(t,2.15,2.7)),y0=h*.18,H=h*.6,i,k;
  g.save();g.globalAlpha=a*.95;var half=w*.52*out(ph(t,0,.45));g.fillStyle="#f1ead8";g.fillRect(w/2-half,y0,half*2,H);g.fillStyle="#5a3a2a";g.fillRect(w/2-half-8,y0-8,9,H+16);g.fillRect(w/2+half-1,y0-8,9,H+16);
  g.beginPath();g.rect(w/2-half,y0,half*2,H);g.clip();
  for(i=0;i<130;i++){g.fillStyle="rgba(120,100,70,.14)";g.fillRect(rnd(i)*w,y0+rnd(i+300)*H,1+rnd(i+7)*7,1)}
  for(k=0;k<3;k++){var v=out(ph(t,.25+k*.22,.95+k*.22)),base=y0+H*(.62+k*.15);if(v<=0)continue;var q=g.createLinearGradient(0,base-H*.35,0,base+H*.15);q.addColorStop(0,"rgba("+INK+","+(.28+k*.2)*v+")");q.addColorStop(1,"rgba("+INK+",0)");g.beginPath();g.moveTo(0,y0+H);for(i=0;i<=24;i++){var x=i/24*w;g.lineTo(x,base-Math.pow(Math.abs(Math.sin(i*.42+k*2.1)),2.2)*H*(.34-k*.07)*v+rnd(i+k*40)*9)}g.lineTo(w,y0+H);g.fillStyle=q;g.fill()}
  for(k=0;k<4;k++){var cx=w*(.12+k*.27)+Math.sin(t+k)*14,cy=y0+H*(.25+(k%2)*.24);[0,1,2].forEach(function(j){enso(cx+j*25-25,cy+(j==1?-9:0),17,out(ph(t,.6+k*.1+j*.08,1.1+k*.1+j*.08)),4,BLUE,.6,k*5+j)})}
  for(i=0;i<6;i++){var b=ph(t,.8+i*.08,2.4);if(b>0)crane(w*(1.1-b*1.2)+i*22,y0+H*(.14+rnd(i)*.3),.3,Math.PI+.1,t+i,INK,.8)}
  g.restore();
  [[.02,.32,.98,.22,.35],[.95,.8,.05,.66,-.3]].forEach(function(s,i){brush(arc(P(w*s[0],h*s[1]),P(w*s[2],h*s[3]),s[4]*.5),ph(t,1.9,2.5),out(ph(t,.15+i*.25,.75+i*.25)),Math.min(40,w*.07),INK,.85,i*17)});
  var d=ph(t,.9,2.3);if(d>0&&t<2.6){var path=function(u){return P(-w*.15+u*w*1.3,y0+H*.5+Math.sin(u*T*1.6)*H*.27)},head=d*1.35,al=1-ph(t,2.2,2.6);
   brush(path,Math.max(0,head-.55),Math.min(1,head),Math.min(46,w*.09),BLUE,.9*al,71);
   for(i=1;i<14;i++){var u=head-i*.032;if(u<0||u>1)continue;var p=path(u),r=ang(path,u);blot(p.x,p.y,24-i,i,i%2?VIO:INK,.6*al);brush(arc(p,P(p.x+Math.cos(r-2.3)*(34-i),p.y+Math.sin(r-2.3)*(34-i)),.5),0,1,6,VIO,al,i)}
   if(head<=1){var hp=path(head),hr=ang(path,head);blot(hp.x,hp.y,34,5,INK,.9*al);[-1,1].forEach(function(s){brush(arc(hp,P(hp.x-Math.cos(hr-s*.8)*85,hp.y-Math.sin(hr-s*.8)*85+Math.sin(t*9)*12),.45*s),0,1,8,INK,al,s+9);brush(arc(hp,P(hp.x+Math.cos(hr+s*.6)*48,hp.y+Math.sin(hr+s*.6)*48),.4*s),0,1,5,VIO,al,s+4);glow(hp.x+Math.cos(hr+s*.9)*14,hp.y+Math.sin(hr+s*.9)*14,8,"235,250,255",al)})}}
  e.to.forEach(function(p,i){for(k=0;k<3;k++){var v=ph(t,1.85+k*.14+i*.05,2.55+k*.14+i*.05);if(v>0&&v<1)enso(p.x,p.y,18+95*out(v),1,16*(1-v)+3,[INK,BLUE,VIO][k],1-v,i*9+k)}var b=ph(t,1.9,2.2);blot(p.x,p.y,50*out(b),i,VIO,b*(1-ph(t,2.3,3)));flick(p.x,p.y,ph(t,2,2.9),85,INK,i*5)});
  var m=ph(t,2.2,3);if(m>0&&m<1)for(i=0;i<(lite?18:40);i++){var x=rnd(i)*w,y=y0+rnd(i+80)*H-m*45;if(i%2)blot(x,y,5+rnd(i+3)*16*(1-m),i,INK,1-m);else glow(x,y,8,i%4?"90,170,255":"170,130,240",1-m)}
  text(e.title,w/2,y0+34,ph(t,.5,.9)*a,["#14263f","#f1ead8"],Math.min(34,w*.075))}}
};
function clear(){if(raf)W.cancelAnimationFrame(raf);raf=0;list.length=0;if(cv)cv.remove();cv=null}
function frame(){raf=0;if(!cv||!cv.isConnected)return clear();var now=performance.now(),w=W.innerWidth,h=W.innerHeight,s=Math.min(W.devicePixelRatio||1,lite?1:1.5);
 if(cv.width!==Math.round(w*s)||cv.height!==Math.round(h*s)){cv.width=Math.round(w*s);cv.height=Math.round(h*s)}g.setTransform(s,0,0,s,0,0);g.clearRect(0,0,w,h);
 list=list.filter(function(e){var t=(now-e.t0)/1000;if(t<0)return true;var d=FX[e.kind];if(t>=d.d)return false;g.save();try{d.run(e,t,w,h)}catch(err){console.warn("botanic-ink vfx",err);g.restore();return false}g.restore();return true});
 if(list.length)raf=W.requestAnimationFrame(frame);else clear()}
function play(kind,o){if(!FX[kind]||!o.from)return false;lite=o.level==="reduced";
 if(!cv||!cv.isConnected){clear();cv=D.createElement("canvas");cv.className="bi-vfx";cv.setAttribute("aria-hidden","true");cv.style.cssText="position:fixed;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:61";o.box.appendChild(cv);g=cv.getContext("2d")}
 list.push({kind:kind,from:o.from,to:(o.to||[]).filter(Boolean),foes:(o.foes||[]).filter(Boolean),title:o.title||"",label:o.label||"",t0:performance.now()+(o.delay||0)});if(!raf)raf=W.requestAnimationFrame(frame);return true}
W.GA_BotanicInkVFX={play:play,clear:clear,kinds:Object.keys(FX)};
})(window);
