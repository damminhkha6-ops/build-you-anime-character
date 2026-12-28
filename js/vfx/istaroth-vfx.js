
(function(){
var D=document,TAU=Math.PI*2,PE="#fdf8ee",GO="#f2cf72",AM="#e89a3c",JA="#7fe8cf",SI="#9cc8f0",VI="#b9a2f5";
var cv,g,W,H,low,fx=[],raf=0,seenRw=0;
function card(id){return D.querySelector('[data-aha-id="'+id+'"]');}
function pos(id){var c=card(id);if(!c)return null;var r=c.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2,r:Math.max(30,Math.min(r.width,r.height)*.6),h:r.height};}
function clamp(v){return v<0?0:v>1?1:v;}
function seg(p,a,b){return clamp((p-a)/(b-a));}
function eo(v){return 1-Math.pow(1-v,3);}
function A(a){g.globalAlpha=clamp(a);}
function line(x1,y1,x2,y2,c,w){g.strokeStyle=c;g.lineWidth=w;g.beginPath();g.moveTo(x1,y1);g.lineTo(x2,y2);g.stroke();}
function arc(x,y,r,c,w,a,b){g.strokeStyle=c;g.lineWidth=w;g.beginPath();g.arc(x,y,Math.max(0,r),a||0,b===undefined?TAU:b);g.stroke();}
function glow(x,y,r,c,a){if(r<=0)return;var q=g.createRadialGradient(x,y,0,x,y,r);q.addColorStop(0,c);q.addColorStop(1,"transparent");A(a);g.fillStyle=q;g.fillRect(x-r,y-r,r*2,r*2);}
/* engraved dial: ticks appear one by one (k), runes are small geometric glyphs */
function dial(x,y,r,rot,a,k,sy,runes){if(a<=0||r<=0)return;g.save();g.translate(x,y);g.scale(1,sy||1);g.rotate(rot);A(a);
  arc(0,0,r,GO,2);arc(0,0,r*.92,PE,.6);arc(0,0,r*.7,JA,1,0,TAU*k);
  for(var i=0,n=60*k;i<n;i++){var t=i/60*TAU,l=i%5?.95:.86;line(Math.cos(t)*r*.92,Math.sin(t)*r*.92,Math.cos(t)*r*l,Math.sin(t)*r*l,i%5?SI:GO,i%5?.7:2);}
  if(runes)for(var j=0;j<12*k;j++){g.save();g.rotate(j/12*TAU);g.translate(0,-r*.78);var s=r*.045;g.strokeStyle=j%3?PE:VI;g.lineWidth=1.1;g.beginPath();g.moveTo(-s,-s);g.lineTo(s,j%2?-s:0);g.lineTo(-s,s);g.lineTo(s*(j%3-1),s);g.stroke();if(j%2){g.beginPath();g.arc(0,0,s*.5,0,TAU);g.stroke();}g.restore();}
  g.restore();}
function hand(x,y,len,ang,a){if(a<=0)return;g.save();g.translate(x,y);g.rotate(ang);A(a);var q=g.createLinearGradient(0,0,len,0);q.addColorStop(0,AM);q.addColorStop(.6,GO);q.addColorStop(1,PE);g.fillStyle=q;g.beginPath();g.moveTo(-len*.14,0);g.lineTo(0,-len*.035);g.lineTo(len*.72,-len*.012);g.lineTo(len*.8,-len*.045);g.lineTo(len,0);g.lineTo(len*.8,len*.045);g.lineTo(len*.72,len*.012);g.lineTo(0,len*.035);g.fill();g.restore();}
/* time sand on spiral paths; d=1 inward, d=-1 outward */
function dust(x,y,R,p,n,d,a){n=low?n>>1:n;for(var i=0;i<n;i++){var u=(p*(1+i%3*.3)+i*.137)%1,rr=R*(d>0?1-u:u),t=i*2.4+u*3*d;A(a*Math.sin(u*Math.PI));g.fillStyle=i%4?i%2?GO:JA:PE;g.fillRect(x+Math.cos(t)*rr,y+Math.sin(t)*rr,2+i%3,2+i%3);}}
/* broken ring / shards: frozen while k is flat, then drift and vanish */
function shards(x,y,r,k,a,n){for(var i=0;i<n;i++){var t=i/n*TAU,d=r*(1+k*(.6+i%3*.3)),px=x+Math.cos(t)*d,py=y+Math.sin(t)*d;A(a);if(i%2)arc(x,y,d,i%4>1?GO:SI,2.5,t,t+TAU/n*.7);else{g.fillStyle=i%4?PE:JA;g.save();g.translate(px,py);g.rotate(t+k*5);g.beginPath();g.moveTo(0,-7);g.lineTo(4,3);g.lineTo(-3,5);g.fill();g.restore();}}}
function cracks(x,y,len,k,a){A(a);for(var i=0;i<9;i++){var t=i*TAU/9+.3,px=x,py=y;for(var j=0;j<6*k;j++){var nx=px+Math.cos(t+(j%2?.45:-.35))*len/6,ny=py+Math.sin(t+(j%2?.45:-.35))*len/6;line(px,py,nx,ny,j%2?PE:JA,3-j*.4);if(j===2)line(nx,ny,nx+Math.cos(t+1.2)*len/9,ny+Math.sin(t+1.2)*len/9,VI,1);px=nx;py=ny;}}}
/* layer order inside the canvas: dim > field > aura > projectile > impact > cinematic */
function gear(x,y,r,rot,c,a,n){if(a<=0||r<=0)return;A(a);g.strokeStyle=c;g.lineWidth=1.5;g.beginPath();for(var i=0;i<n*4;i++){var t=rot+i*TAU/(n*4),q=r*(i%4<2?1:.88);g.lineTo(x+Math.cos(t)*q,y+Math.sin(t)*q);}g.closePath();g.stroke();arc(x,y,r*.6,c,.8);for(var j=0;j<5;j++){var u=rot+j*TAU/5;line(x,y,x+Math.cos(u)*r*.88,y+Math.sin(u)*r*.88,c,1);}}
function glass(x,y,s,a){if(a<=0)return;A(a);g.strokeStyle=GO;g.lineWidth=1.5;g.beginPath();g.moveTo(x-s,y-s*1.5);g.lineTo(x+s,y-s*1.5);g.lineTo(x-s,y+s*1.5);g.lineTo(x+s,y+s*1.5);g.closePath();g.stroke();line(x,y,x,y+s,JA,1);}
/* crescent blade: teal wake, gold rim, white core, stretched hour marks */
function blade(a,b,p){var dx=b.x-a.x,dy=b.y-a.y,ang=Math.atan2(dy,dx),R=Math.max(34,a.r*.9);for(var i=5;i>=0;i--){var u=p-i*.065;if(u<0)continue;g.save();g.translate(a.x+dx*u,a.y+dy*u-Math.sin(u*Math.PI)*60);g.rotate(ang);var o=1-i*.17;A(o*.7);arc(-R*.6,0,R,i?JA:GO,i?4:11,-1.05,1.05);if(!i){A(1);arc(-R*.6,0,R,PE,4,-.9,.9);glow(R*.3,0,R,"#7fe8cf88",.8);}g.restore();A(o*.5);line(a.x+dx*u,a.y+dy*u-Math.sin(u*Math.PI)*60,a.x+dx*(u-.1),a.y+dy*(u-.1)-Math.sin(u*Math.PI)*60,i%2?SI:GO,1.2);}}
function sphere(x,y,r,p,a,cr){if(r<=1)return;glow(x,y,r*1.2,"#7fe8cf55",a);glow(x-r*.35,y-r*.4,r*.6,"#fdf8ee99",a*.7);glow(x+r*.3,y+r*.35,r*.7,"#b9a2f566",a*.7);A(a);arc(x,y,r,PE,2);arc(x,y,r*1.05,GO,.8);
  for(var i=0;i<4;i++){A(a*.65);g.strokeStyle=i%2?SI:JA;g.lineWidth=1;g.beginPath();g.ellipse(x,y,r*Math.abs(Math.cos(p*4+i*.8)),r,0,0,TAU);g.stroke();g.beginPath();g.ellipse(x,y+(i-1.5)*r*.4,r*Math.sqrt(1-Math.pow((i-1.5)*.4,2)),r*.12,0,0,TAU);g.stroke();}
  dial(x-r*.3,y-r*.2,r*.25,p*9,a*.8,1);dial(x+r*.32,y+r*.25,r*.19,-p*12,a*.8,1);if(cr>0)cracks(x,y,r,cr,a);}
var DUR={basic:1150,skill:2150,rewind:2200,ult:4400,tick:700,full:1100,fade:900,kairos:800};
var draw={
basic:function(p,a,T){var f=1-seg(p,.4,.55),x=a.x,y=a.y-a.r*.2;
  dial(x,y,a.r*.95,-p*4,f,eo(seg(p,0,.3)),1,1);dial(x,y,a.r*.55,p*7,f*.8,eo(seg(p,.1,.32)));dust(x,y,a.r*1.8,p*3,28,1,f);glow(x,y,a.r,PE,seg(p,.1,.35)*f*.8);arc(x,y,a.r*(1.5-seg(p,0,.35)*1.2),SI,1);
  hand(x,y,a.r*.9,-1.57-TAU*.6+eo(seg(p,.05,.3))*TAU*.6+eo(seg(p,.32,.4))*TAU,f);
  T.forEach(function(t){var q=seg(p,.34,.6);if(q>0&&q<1)blade(a,t,q*q);var h=seg(p,.58,1);if(h<=0)return;var o=1-seg(h,.65,1);
    if(h<.22){dial(t.x,t.y,t.r,0,1,1,1,1);cracks(t.x,t.y,t.r,h/.22,1);}else{shards(t.x,t.y,t.r*.9,eo(seg(h,.5,1)),o,14);dust(t.x,t.y,t.r*1.8,h,18,-1,o);}
    glow(t.x,t.y,t.r*1.3,PE,1-seg(h,0,.3));A(1-h);arc(t.x,t.y,t.r*(.5+eo(h)*1.7),JA,4*(1-h)+.5);});},
skill:function(p,a,T,rew){var f=1-seg(p,.82,1),R=a.r*1.8,fy=a.y+a.h*.32,dir=rew?-1:1;
  glow(a.x,fy,R*1.2,"#e89a3c55",f*seg(p,0,.2));dial(a.x,fy,R,p*2.5*dir,f,eo(seg(p,0,.22)),.36,1);dial(a.x,fy,R*.66,-p*5*dir,f,eo(seg(p,.07,.27)),.36,1);dial(a.x,fy,R*.34,p*9*dir,f,eo(seg(p,.13,.3)),.36);dust(a.x,fy,R,p*2,24,dir,f);
  for(var i=0;i<8;i++){var t=i*TAU/8+p;A(seg(p,.12,.32)*f*.6);line(a.x+Math.cos(t)*R,fy+Math.sin(t)*R*.36,a.x+Math.cos(t+2.36)*R,fy+Math.sin(t+2.36)*R*.36,i%2?JA:GO,.8);}
  T.forEach(function(t){var d=seg(p,.2,.48),on=seg(p,.38,.52),col=seg(p,.7,.79),r=t.r*1.4,slow=1-Math.pow(1-seg(p,.2,.7),3);
    for(var i=1;i<4;i++){var s=Math.sin(slow*9+i*2)*11*i;A(Math.sin(d*Math.PI)*.5);g.strokeStyle=i%2?SI:VI;g.lineWidth=1.5;g.strokeRect(t.x-t.r*.8+s,t.y-t.h/2+i*3,t.r*1.6,t.h*.92);arc(t.x+s,t.y,r*(.9+i*.14+Math.sin(slow*12)*.05),SI,.8);}
    dust(t.x,t.y,r*1.6,Math.abs(Math.sin(p*5)),22,1,Math.sin(d*Math.PI));
    if(col<1&&on>0){var rr=r*eo(on)*(1-col*.65);sphere(t.x,t.y,rr,p,1,seg(p,.56,.72));hand(t.x,t.y,rr*.8,slow*14,on);hand(t.x,t.y,rr*.55,-slow*9,on);}
    var br=seg(p,.78,1);if(br>0){shards(t.x,t.y,r*.45,eo(br)*2,1-br,low?48:110);glow(t.x,t.y,r*1.6,GO,(1-br)*.6);A(1-br);arc(t.x,t.y,r*(.4+br*2),PE,3);
      dial(t.x,t.y,t.r*.75,br*2*dir,1-seg(br,.5,1),1,1,1);var up=br<.5?br*2:2-br*2;for(var j=0;j<14;j++){A((1-br)*.9);g.fillStyle=j%3?GO:JA;g.fillRect(t.x+(j-7)*t.r*.16,t.y-t.r+up*t.r*(1.4+j%4*.2),2,5);}}
    if(rew){var q=seg(p,.3,.75);dial(t.x,t.y,t.r*2,-q*TAU*2,Math.sin(q*Math.PI),1,1,1);hand(t.x,t.y,t.r*1.8,-q*TAU*3,Math.sin(q*Math.PI));dust(t.x,t.y,t.r*2.4,p*2,30,1,Math.sin(q*Math.PI));}});},
ult:function(p,a,T){var cx=W/2,cy=H*.42,R=Math.min(W,H)*.36,end=1-seg(p,.9,1),dim=seg(p,0,.12)*end,brk=seg(p,.68,.88),back=seg(p,.86,1);
  /* 1 silent moment: motes slow to a stop; a clear halo stays around Istaroth */
  var v=g.createRadialGradient(a.x,a.y,a.r*1.3,a.x,a.y,Math.max(W,H));v.addColorStop(0,"#05091600");v.addColorStop(.2,"#071027cc");v.addColorStop(1,"#12092aee");A(dim*.75);g.fillStyle=v;g.fillRect(0,0,W,H);
  glow(a.x,a.y,a.r*2.4,"#f2cf72aa",dim*.8);A(dim);arc(a.x,a.y,a.r*(1.2+eo(seg(p,0,.14))*.15),PE,3);
  var still=eo(seg(p,0,.15))*.2;for(var i=0;i<(low?22:52);i++){A(dim*.7);g.fillStyle=i%3?PE:VI;g.fillRect((i*131)%W,((i*89)%H+still*300*(i%3+1))%H,2,2);}
  /* 2 ascension: clockwork, gears, crystals, light beam */
  var op=eo(seg(p,.14,.34)),acc=Math.pow(seg(p,.14,.62),2)*9,al=op*(1-seg(p,.69,.76));
  if(al>0){var bm=g.createLinearGradient(cx,cy,a.x,a.y);bm.addColorStop(0,"#fdf8ee66");bm.addColorStop(1,"#f2cf7200");A(al);g.fillStyle=bm;g.beginPath();g.moveTo(cx-R*.2,cy);g.lineTo(cx+R*.2,cy);g.lineTo(a.x+a.r,a.y);g.lineTo(a.x-a.r,a.y);g.fill();}
  glow(cx,cy,R*1.5,"#e89a3c44",al);for(var k=0;k<6;k++){var t=k*TAU/6+acc*.15;gear(cx+Math.cos(t)*R*1.05*op,cy+Math.sin(t)*R*1.05*op,R*(k%2?.17:.25),acc*(k%2?1.6:-1),k%2?SI:AM,al*.75,k%2?10:14);}
  dial(cx,cy,R*1.16*op,-acc*.2,al*.8,op,1,1);dial(cx,cy,R*op,acc*.4,al,op,1,1);gear(cx,cy,R*.7*op,-acc*.6,GO,al*.6,36);dial(cx,cy,R*.6*op,-acc,al,op,1,1);dial(cx,cy,R*.32*op,acc*2,al,op);
  var stop=Math.min(acc,7.6);hand(cx,cy,R*.92*op,-1.57+stop*2.2,al);hand(cx,cy,R*.62*op,1.2-stop*.9,al);
  if(p>.2&&p<.66)for(var c=0;c<14;c++){var rise=(p*2+c*.07)%1;glass((c*173)%W,H-rise*H*.55,4+c%3,(1-rise)*.8*op);}
  /* 3 fractured timeline */
  var fr=seg(p,.44,.62);if(fr>0&&p<.88){cracks(cx,H*.72,R*1.3,fr,(1-brk)*.8);for(var s=0;s<(low?24:60);s++){var u=(s/60+p*2)%1,th=u*TAU*2.5+s%3*2.1;A(fr*(1-brk)*(1-u));g.fillStyle=[GO,PE,JA][s%3];g.fillRect(cx+Math.cos(th)*R*1.4*u,cy+Math.sin(th)*R*u,3,3);}
    T.forEach(function(t,i){var q=seg(fr,i*.08,.6+i*.08);dial(t.x,t.y,t.r*1.25,p*9*(i%2?1:-1),q*(1-brk),q);dial(t.x,t.y+t.h*.3,t.r*1.4,-p*5,q*(1-brk),q,.35);
      for(var j=0;j<3;j++){var w=seg(p,.48+j*.05,.57+j*.05);A(Math.sin(w*Math.PI));arc(t.x+(j-1)*14,t.y,t.r*(.7+j*.2),j%2?VI:JA,3,-2.4+j,-.4+j+w);}});}
  /* 4 eternity break: hands freeze, centre cracks, layered release */
  if(p>.63&&p<.74)cracks(cx,cy,R*1.16,seg(p,.63,.71),1);
  if(brk>0&&brk<1){var o=1-brk;shards(cx,cy,R*.55,eo(seg(brk,.25,1))*1.8-Math.sin(seg(brk,0,.3)*Math.PI)*.3,o,low?36:80);glow(cx,cy,R*(.3+brk*1.2),PE,o*.55);glow(cx,cy,R*(.8+brk*2),"#e89a3c77",o);glow(cx,cy,R*(.5+brk*1.6),"#7fe8cf55",o);
    for(var w=0;w<4;w++){var q=seg(brk,w*.12,w*.12+.6);if(q>0&&q<1){A(1-q);arc(cx,cy,R*q*2.4,[PE,GO,JA,VI][w],10*(1-q)+1);}}
    T.forEach(function(t){var q=eo(seg(brk,.05,.4));A(o);var ex=cx+(t.x-cx)*q,ey=cy+(t.y-cy)*q;line(cx,cy,ex,ey,AM,14*o);line(cx,cy,ex,ey,JA,7*o);line(cx,cy,ex,ey,PE,2);
      if(q>.9){var h=seg(brk,.35,1);glow(t.x,t.y,t.r*1.8,PE,(1-h)*.8);cracks(t.x,t.y,t.r*1.3,seg(h,0,.3),1-h);shards(t.x,t.y,t.r*.7,h,1-h,18);A(1-h);arc(t.x,t.y,t.r*(.6+h*1.6),GO,4*(1-h)+.5);}});}
  /* 5 restoration: pieces run backwards, one last ring */
  if(back>0){var k2=Math.sin(back*Math.PI);dial(cx,cy,R*.8,-back*4,k2*.6,1-back);shards(cx,cy,R*.7,(1-eo(back))*1.6,k2,36);A(k2);arc(cx,cy,R*(1.3-back),PE,2.5);T.forEach(function(t){dial(t.x,t.y+t.h*.3,t.r,-back*5,k2,1,.36);});}},
tick:function(p,a){var n=a.n||1,f=1-seg(p,.6,1);for(var i=0;i<6;i++){A(f*(i<n?1:.25));arc(a.x,a.y,a.r*1.15,i<n?GO:SI,i<n?5:2,-1.57+i*TAU/6+.08,-1.57+(i+1)*TAU/6-.08);}glass(a.x,a.y-a.r*1.45,6,f);},
full:function(p,a){var f=1-seg(p,.65,1);dial(a.x,a.y,a.r*1.2,0,f,1,1,1);hand(a.x,a.y,a.r,-1.57+eo(seg(p,0,.6))*TAU,f);glow(a.x,a.y,a.r*1.6,GO,Math.sin(p*Math.PI)*.7);},
kairos:function(p,a){var f=1-p;dial(a.x,a.y+a.h*.3,a.r*(.7+eo(p)*.5),p*9,f,1,.36);for(var i=1;i<4;i++){A(f*.5/i);g.strokeStyle=i%2?JA:VI;g.lineWidth=1.5;g.strokeRect(a.x-a.r*.8,a.y-a.h/2-eo(p)*12*i,a.r*1.6,a.h*.9);}},
fade:function(p,a){dial(a.x,a.y+a.h*.32,a.r,p,(1-p)*.7,1,.36);dust(a.x,a.y,a.r*1.4,p,18,-1,1-p);}};
function stop(){cancelAnimationFrame(raf);raf=0;fx=[];if(cv)cv.remove();cv=null;}
function loop(now){raf=0;if(!cv||!cv.isConnected)return stop();g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,cv.width,cv.height);var d=cv.width/W;g.setTransform(d,0,0,d,0,0);g.lineCap="round";
  fx=fx.filter(function(e){var p=(now-e.t0)/DUR[e.k];if(p>=1)return false;var a=pos(e.a),T=e.T.map(pos).filter(Boolean);if(!a)return false;a.n=e.n;
    if(e.calm)p=e.k==="ult"?.4:.45;g.save();draw[e.k==="rewind"?"skill":e.k](Math.max(0,p),a,T,e.k==="rewind");g.restore();return true;});
  if(fx.length)raf=requestAnimationFrame(loop);else stop();}
function play(k,actor,targets,n){var c=card(actor);if(!c||D.hidden)return;var host=c.closest("dialog, #gaBattle")||D.body;
  if(cv&&cv.parentNode!==host)stop();
  W=innerWidth;H=innerHeight;low=W<600||(navigator.hardwareConcurrency||8)<=4;
  if(!cv){cv=D.createElement("canvas");cv.className="tm-cv";var d=low?1:Math.min(devicePixelRatio||1,1.5);cv.width=W*d;cv.height=H*d;host.appendChild(cv);g=cv.getContext("2d");}
  fx=fx.filter(function(e){return!(e.k===k&&e.a===actor);});
  fx.push({k:k,a:actor,T:targets||[],n:n,t0:performance.now(),calm:matchMedia("(prefers-reduced-motion:reduce)").matches});
  if(!raf)raf=requestAnimationFrame(loop);}
window.IstarothVFX={play:play,cleanup:stop,sync:function(ch,el){
  var id=ch.instanceId;el.dataset.ahaId=id;
  var has=ch.statusEffects.some(function(e){return e.effectId.indexOf("tm_")===0;});if(el.tmB&&!has&&!ch.defeated)setTimeout(play,0,"fade",id);el.tmB=has;
  var b=el.querySelector(":scope>.tm-sand");
  if(ch.characterId!=="genshin.istaroth"){if(b)b.remove();return;}
  if(!b){b=D.createElement("div");b.className="tm-sand";b.innerHTML="<i></i><i></i><i></i><i></i><i></i><i></i>";el.appendChild(b);}
  var n=ch.metadata.tm||0;b.title="Time Sand "+n+"/6";Array.prototype.forEach.call(b.children,function(x,i){x.classList.toggle("on",i<n);});
  if(n>(el.tmS||0))setTimeout(play,0,n===6?"full":"tick",id,[],n);el.tmS=n;
  var k=ch.metadata.tmE||[];k.slice((el.tmK||[]).length).forEach(function(t){setTimeout(play,0,"kairos",t);});el.tmK=k;}};
addEventListener("pagehide",stop);D.addEventListener("visibilitychange",function(){if(D.hidden)stop();});
if(window.GA_VFX)window.GA_VFX.register("genshin.istaroth",{name:"IstarothVFX",ownUlt:true,types:["ACTION_USED"],run:function(evs,api){
  var rw=api.battle.getLog().filter(function(e){return e.eventType==="TM_REWIND";}).pop(),seq=rw?rw.sequenceNumber:0,isRw=seq>seenRw||(seq&&seq<seenRw);seenRw=seq;
  evs.forEach(function(e){var k=/ult$/.test(e.skillId)?"ult":/skill$/.test(e.skillId)?(isRw?"rewind":"skill"):"basic";play(k,e.actorId,e.targetIds);});}});
})();
