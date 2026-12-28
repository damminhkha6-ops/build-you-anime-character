
(function(){var D=document,TAU=Math.PI*2,live=[];
var st=D.createElement("style");st.textContent=`#gaBattle>.nbg-layer{position:absolute;inset:0;width:100%;height:100%;z-index:29;pointer-events:none}
.nbg-pips{position:absolute;left:4px;top:4px;z-index:6;pointer-events:none;display:flex;gap:2px}.nbg-pips b{width:7px;height:11px;clip-path:polygon(50% 0,100% 60%,50% 100%,0 60%);background:linear-gradient(#fffdf4,#3fe0b0,#c79bff)}
.nbg-aura{position:absolute;inset:0;z-index:0;pointer-events:none;border-radius:inherit;box-shadow:inset 0 0 14px #57f0c066}
.nbg-aura:before{content:"";position:absolute;right:6%;top:10%;width:34px;height:34px;border-radius:50%;border:1px dashed #f3dca088;animation:nbgTurn 14s linear infinite}
.nbg-aura i{position:absolute;bottom:4px;width:5px;height:9px;border-radius:80% 0;background:linear-gradient(#fff,#ffc4dc,#5ff0c4);opacity:0;animation:nbgRise 4s ease-in infinite}
.nb-guard{position:absolute;right:4px;top:22px;width:30px;height:30px;z-index:6;pointer-events:none}
.nbg-aura.ready{box-shadow:inset 0 0 20px #f6e3a6aa}
@keyframes nbgTurn{to{rotate:360deg}}@keyframes nbgRise{20%{opacity:.8}100%{opacity:0;translate:8px -60px;rotate:140deg}}
@media(prefers-reduced-motion:reduce){.nbg-aura *,.nbg-aura:before{animation:none}}`;D.head.appendChild(st);
var cl=function(v){return v<0?0:v>1?1:v},ease=function(v){v=cl(v);return 1-Math.pow(1-v,3)},seg=function(t,a,b){return cl((t-a)/(b-a))},env=function(t,a,b){return t<a||t>b?0:Math.min(1,(t-a)/.18,(b-t)/.3)};
var JADE="#35d9a5",MINT="#a6ffdc",PEARL="#fffaf0",GOLD="#f1d790",ROSE="#ffbfd8",ORCHID="#b98cf0";
function play(kind,actor,targets,healed){
  var box=D.getElementById("gaBattle");if(!box||D.hidden)return;
  var cv=D.createElement("canvas");cv.className="nbg-layer";cv.setAttribute("aria-hidden","true");cv.dataset.kind=kind;box.appendChild(cv);
  var W=box.clientWidth,H=box.clientHeight,dpr=Math.min(devicePixelRatio||1,W<700?1.25:1.75),x=cv.getContext("2d"),calm=matchMedia("(prefers-reduced-motion:reduce)").matches,q=W<700?.55:1,last={},raf,t0=performance.now();
  cv.width=W*dpr;cv.height=H*dpr;
  var dur={basic:1.15,skill:2.1,ult:4.3,guard:.8,save:1.5}[kind];
  function pos(id){var el=box.querySelector('[data-aha-id="'+id+'"]');if(el){var r=el.getBoundingClientRect(),o=cv.getBoundingClientRect(),s=o.width/W||1;last[id]={x:(r.left+r.width/2-o.left)/s,y:(r.top+r.height/2-o.top)/s};}return last[id]||{x:W/2,y:H/2};}
  function glow(px,py,r,c,a){if(r<=0||a<=0)return;var g=x.createRadialGradient(px,py,0,px,py,r);g.addColorStop(0,c);g.addColorStop(1,"transparent");x.globalAlpha=a;x.fillStyle=g;x.beginPath();x.arc(px,py,r,0,TAU);x.fill();}
  function line(pts,c,w,a){x.globalAlpha=a;x.strokeStyle=c;x.lineWidth=w;x.beginPath();pts.forEach(function(p,i){i?x.lineTo(p[0],p[1]):x.moveTo(p[0],p[1])});x.stroke();}
  function ring(px,py,r,c,w,a,sq){if(r<=0||a<=0)return;x.globalAlpha=a;x.strokeStyle=c;x.lineWidth=w;x.beginPath();x.ellipse(px,py,r,r*(sq||1),0,0,TAU);x.stroke();}
  function petal(px,py,len,wid,ang,c1,c2,a,shine){if(len<1||a<=0)return;x.save();x.translate(px,py);x.rotate(ang);
    var g=x.createLinearGradient(0,0,len,0);g.addColorStop(0,PEARL);g.addColorStop(.4,c1);g.addColorStop(1,c2);
    x.globalAlpha=a;x.fillStyle=g;x.beginPath();x.moveTo(0,0);x.bezierCurveTo(len*.25,-wid,len*.75,-wid*.8,len,0);x.bezierCurveTo(len*.75,wid*.8,len*.25,wid,0,0);x.fill();
    line([[0,0],[len*.9,0]],GOLD,1,a);[.3,.5,.68].forEach(function(k){line([[len*k,0],[len*(k+.18),-wid*.4]],MINT,.6,a*.7);line([[len*k,0],[len*(k+.18),wid*.4]],MINT,.6,a*.7);});
    if(shine!=null){x.globalCompositeOperation="lighter";glow(len*shine,0,wid*.6,PEARL,a*.7);}x.restore();}
  /* layered bloom: outer jade, pointed orchid, rose, champagne; each layer opens later */
  function flower(px,py,R,open,a,t){if(a<=0||open<=0)return;glow(px,py,R*1.15,"#1f8f7a",a*.45);
    [[11,1,.19,JADE,"#0f6b63"],[9,.8,.1,MINT,ORCHID],[7,.6,.16,ROSE,"#e58ac0"],[5,.36,.13,GOLD,"#fff2c4"]].forEach(function(l,j){var o=ease(open*1.6-j*.18);
      for(var k=0;k<l[0];k++){var an=k*TAU/l[0]+j*.35-Math.PI/2+(1-o)*.7;petal(px,py,R*l[1]*o,R*l[2]*(.3+.7*o),an,l[3],l[4],a*(.5+j*.1),(t*.7+k*.13+j*.2)%1);}});
    glow(px,py,R*.22*(1+.15*Math.sin(t*9)),PEARL,a);ring(px,py,R*.12*open,GOLD,1.5,a);}
  function seed(px,py,r,a,t){if(a<=0||r<=0)return;glow(px,py,r*2.2,JADE,a*.6);[[1,JADE],[.72,MINT],[.45,PEARL]].forEach(function(l){var s=r*l[0];x.globalAlpha=a*.55;x.fillStyle=l[1];x.strokeStyle=GOLD;x.lineWidth=1;x.beginPath();x.moveTo(px,py-s*1.6);x.quadraticCurveTo(px+s*1.3,py,px,py+s);x.quadraticCurveTo(px-s*1.3,py,px,py-s*1.6);x.fill();x.stroke();});glow(px,py,r*.5*(1+.3*Math.sin(t*12)),PEARL,a);}
  function quad(A,C,B,k){var m=1-k;return[m*m*A.x+2*m*k*C.x+k*k*B.x,m*m*A.y+2*m*k*C.y+k*k*B.y];}
  /* living filament: twin strands (helix) along a curve, with travelling cells */
  function vine(A,B,grow,a,t,bend){if(a<=0||grow<=0)return;var C={x:(A.x+B.x)/2+bend,y:Math.min(A.y,B.y)-70},n=34,s=[[],[]];
    for(var i=0;i<=n*grow;i++){var k=i/n,p=quad(A,C,B,k),w=Math.sin(k*22-t*10)*7*Math.sin(k*Math.PI);s[0].push([p[0]+w,p[1]+w*.6]);s[1].push([p[0]-w,p[1]-w*.6]);if(i%4==0)line([s[0][i],s[1][i]],GOLD,.8,a*.6);if(i%9==5)line([p,[p[0]+Math.sin(i)*22,p[1]-18]],MINT,1,a*.7);}
    line(s[0],JADE,2.5,a);line(s[1],ORCHID,1.6,a);for(var j=0;j<3;j++){var u=(t*.9+j/3)%1;if(u<grow){var d=quad(A,C,B,u);glow(d[0],d[1],8,PEARL,a);}}}
  function branch(px,py,len,ang,d,grow,a){if(d<1||grow<=0)return;var g=cl(grow),ex=px+Math.cos(ang)*len*g,ey=py+Math.sin(ang)*len*g;line([[px,py],[ex,ey]],d>2?JADE:MINT,d*.8,a);if(d<3)glow(ex,ey,5,GOLD,a);branch(ex,ey,len*.72,ang-.5,d-1,grow*1.7-.7,a);branch(ex,ey,len*.68,ang+.42,d-1,grow*1.7-.7,a);}
  function circle(px,py,R,p,a,t){if(a<=0)return;[1,.82,.55].forEach(function(f,i){ring(px,py,R*f*ease(p*1.4-i*.15),[JADE,GOLD,MINT][i],1.5,a,.38);});
    for(var k=0;k<12;k++){if(p*14<k)break;var an=k*TAU/12+t*.4,cx=px+Math.cos(an)*R*.82,cy=py+Math.sin(an)*R*.31;ring(cx,cy,9,MINT,1,a,.6);glow(cx,cy,5,PEARL,a);
      var n=an+TAU*5/12;line([[cx,cy],[px+Math.cos(n)*R*.55,py+Math.sin(n)*R*.21]],GOLD,.6,a*.5);
      var rx=px+Math.cos(an+.26)*R*.92,ry=py+Math.sin(an+.26)*R*.35;line([[rx,ry-6],[rx+4,ry],[rx,ry+6],[rx-4,ry],[rx,ry-6]],GOLD,1,a);}}
  function spiral(px,py,R,a,t,n,inward){for(var k=0;k<n*q;k++){var u=(k*.618+t*.6)%1,r=R*(inward?1-u:u),an=k*2.4+t*2;petal(px+Math.cos(an)*r,py+Math.sin(an)*r*.7-(inward?0:u*20),5+k%4*2,3,an+t*3,k%3?MINT:ROSE,k%2?JADE:ORCHID,a*(1-Math.abs(u-.5)*1.6));}}
  function butterfly(px,py,s,a,t){var f=.35+.65*Math.abs(Math.sin(t*11));[-1,1].forEach(function(d){petal(px,py,s*f+1,s*.55,d>0?-.6:Math.PI+.6,MINT,ORCHID,a);petal(px,py,s*.65*f+1,s*.35,d>0?.6:Math.PI-.6,ROSE,GOLD,a);});}
  function burst(p,t,a0,b0,R){var e=env(t,a0,b0),g=seg(t,a0,a0+.45);if(!e)return;flower(p.x,p.y,R,g,e*.85,t);ring(p.x,p.y,R*2*ease(seg(t,a0,a0+.5)),PEARL,3,e*(1-g));ring(p.x,p.y,R*1.6*ease(seg(t,a0+.1,a0+.7)),JADE,2,e*.7);
    for(var k=0;k<6;k++){var an=k*TAU/6+.3;branch(p.x,p.y,R*.55,an,3,g,e*.7);}spiral(p.x,p.y,R*1.7,e,t,14,false);}
  var S=Math.min(W,H);
  function frame(now){
    var t=(now-t0)/1000;if(t>=dur||!cv.isConnected){done();return;}
    x.setTransform(dpr,0,0,dpr,0,0);x.clearRect(0,0,W,H);x.globalCompositeOperation="source-over";x.lineCap="round";
    var me=pos(actor),P=targets.map(pos),front={x:me.x,y:me.y-52};
    if(calm){P.concat([me]).forEach(function(p){flower(p.x,p.y,40,1,env(t,0,dur)*.6,0);});}
    else if(kind==="basic"){var T=P[0]||me,a=env(t,0,.55);seed(front.x,front.y,14*ease(t/.3),a,t);spiral(front.x,front.y,60,a,t,14,true);flower(front.x,front.y,42,seg(t,.28,.55),env(t,.28,.65),t);
      var k=ease(seg(t,.45,.72));if(t>.45&&t<.78){var C={x:(front.x+T.x)/2,y:Math.min(front.y,T.y)-40};vine(front,T,k,.85,t,0);
        for(var i=3;i>=0;i--){var p=quad(front,C,T,cl(k-i*.07)),o=quad(front,C,T,cl(k-i*.07-.04));petal(o[0],o[1],38,10,Math.atan2(p[1]-o[1],p[0]-o[0]),MINT,JADE,1-i*.24);}}
      seed(T.x,T.y,11,env(t,.7,.9),t);burst(T,t,.74,1.15,44);if(healed){var h=pos(healed);vine(T,h,seg(t,.72,.98),env(t,.72,1.15),t,40);glow(h.x,h.y,45,MINT,env(t,.92,1.15)*.7);}}
    else if(kind==="skill"){circle(me.x,me.y+34,Math.min(150,S*.32),seg(t,0,.6),env(t,0,1.7),t);flower(me.x,me.y+20,62,seg(t,.15,.8),env(t,.15,1.5)*.6,t);spiral(me.x,me.y,70,env(t,.2,1.4),t,12,false);
      P.forEach(function(p,i){vine(me,p,ease(seg(t,.4+i*.07,1.05+i*.07)),env(t,.4,1.75),t,(i%2?1:-1)*45);ring(p.x,p.y,34,MINT,1,env(t,.8,1.6),.5);seed(p.x,p.y,9,env(t,.85,1.25),t);burst(p,t,1.15+i*.05,2.1,48);});}
    else if(kind==="ult"){var R=Math.min(260,S*.42),c={x:me.x,y:Math.max(R*.75,me.y-45)},dim=env(t,0,4.2);
      x.globalAlpha=dim*.5;x.fillStyle="#04201d";x.fillRect(0,0,W,H);
      for(var m=0;m<3;m++)glow(W*(.2+.3*m),H*(.75-.1*m)+Math.sin(t+m)*20,S*.35,m==1?ORCHID:JADE,dim*.14);
      /* 1 first seed */
      seed(c.x,c.y,34*ease(t/.8),env(t,0,1.25),t);spiral(c.x,c.y,R,env(t,.1,1.1),t,30,true);[.3,.5].forEach(function(f){ring(c.x,c.y,R*f*seg(t,.3,1),GOLD,1,env(t,.3,1.2));});
      /* 2 ascension */
      var gone=1-ease(seg(t,3.6,4.2)),F=env(t,.85,4.15);ring(c.x,c.y,R*1.08*ease(seg(t,.9,1.7)),GOLD,2,F*.8);ring(c.x,c.y,R*1.16*seg(t,1,1.9),MINT,.8,F*.6);
      [-2.75,-2.2,-.95,-.4,.35,2.8].forEach(function(an){branch(c.x,c.y,R*.45,an,5,seg(t,1.1,2.2)*gone,F*.7);});
      flower(c.x,c.y,R*(1+.08*ease(seg(t,2.7,2.95)))*(.4+.6*gone),seg(t,.9,2.9),F*(t>2.7&&t<3.3?.85:.62),t);
      x.globalCompositeOperation="destination-out";glow(me.x,me.y,85,"#000",F*.75);x.globalCompositeOperation="source-over";
      for(var b=0;b<7*q;b++){var an=b*.9+t*(b%2?.9:-.7);butterfly(c.x+Math.cos(an)*R*(.7+b%3*.25),c.y+Math.sin(an*1.3)*R*.6,13,env(t,1.2,3.9),t+b);}
      /* 3 primordial garden */
      var n=Math.round(11*q)+2;for(var g=0;g<n;g++){var gx=W*(g+.5)/n,gy=H-18-(g%3)*26,d=1.65+Math.abs(g-n/2)*.09;branch(gx,H,(H-gy)*.55,-1.57+Math.sin(g)*.3,3,seg(t,d-.3,d+.3),env(t,d-.3,4));flower(gx,gy,18+g%3*7,seg(t,d,d+.7),env(t,d,4),t);}
      for(var h=-1;h<2;h+=2){var s=[];for(var i2=0;i2<=26;i2++){var u=i2/26,w=Math.sin(u*14+t*5*h)*26;s.push([me.x+w+h*62,me.y+90-u*190]);if(i2%2==0)glow(me.x+w+h*62,me.y+90-u*190,4,h>0?GOLD:MINT,env(t,1.7,3.3));}line(s,JADE,1.5,env(t,1.7,3.3));}
      circle(me.x,me.y+38,R*.75,seg(t,1.6,2.5),env(t,1.6,3.6),t);
      P.forEach(function(p,i){vine(c,p,ease(seg(t,1.9+i*.06,2.6+i*.06)),env(t,1.9,3.5),t,(i%2?1:-1)*60);var k=ease(seg(t,2.1,2.65)),m=quad(c,{x:(c.x+p.x)/2,y:c.y-80},p,k);seed(m[0],m[1],9,env(t,2.1,2.85),t);
        /* 4 divine genesis */
        burst(p,t,2.85+i*.04,3.75,56);
        /* 5 eternal life: seeds come home */
        var back=quad(p,{x:(c.x+p.x)/2,y:p.y-110},me,ease(seg(t,3.55,4.15)));seed(back[0],back[1],7,env(t,3.5,4.2),t);});
      glow(c.x,c.y,R*1.2,PEARL,env(t,2.72,3.15)*.75);[0,.14,.3].forEach(function(d,i){var k=seg(t,2.8+d,3.6+d),r=ease(k)*Math.max(W,H)*.75;if(k>0&&k<1){ring(c.x,c.y,r,[PEARL,JADE,GOLD][i],5-i,1-k);for(var j=0;j<18*q;j++){var an=j*TAU/18*(1/q)+i*.2;petal(c.x+Math.cos(an)*r,c.y+Math.sin(an)*r,22,8,an+k*2,ROSE,i?JADE:ORCHID,(1-k)*.9);}}});
      spiral(c.x,c.y,R*2.1,env(t,2.9,4.1),t,70,false);ring(me.x,me.y,70*(1-seg(t,3.9,4.3))+20,GOLD,2,env(t,3.85,4.3));}
    else if(kind==="guard"){var p=P[0]||me,e=env(t,0,dur);vine(me,p,ease(t/.35),e,t,30);x.globalCompositeOperation="lighter";ring(p.x,p.y,48,MINT,2,e,.85);
      for(var v=0;v<7;v++)ring(p.x+Math.cos(v*TAU/7+t)*30,p.y+Math.sin(v*TAU/7+t)*26,11,v%2?GOLD:JADE,1,e);butterfly(p.x+Math.cos(t*6)*38,p.y-30,12,e,t);}
    else{var s2=P[0]||me,e2=env(t,0,dur);spiral(s2.x,s2.y,110,e2,t,30,true);seed(s2.x,s2.y,16,env(t,0,.6),t);burst(s2,t,.45,1.5,68);ring(s2.x,s2.y,56,PEARL,3,env(t,.7,1.5),1.15);}
    x.globalAlpha=1;raf=requestAnimationFrame(frame);
  }
  function done(){cancelAnimationFrame(raf);clearTimeout(to);cv.remove();var i=live.indexOf(done);if(i>=0)live.splice(i,1);}
  var to=setTimeout(done,dur*1000+250);live.push(done);raf=requestAnimationFrame(frame);
}
function make(el,cls){var n=el.querySelector(":scope>."+cls);if(!n){n=D.createElement("div");n.className=cls;el.appendChild(n);}return n;}
function drop(el,cls){var n=el.querySelector(":scope>."+cls);if(n)n.remove();}
window.NaberiusVFX={play:play,cleanup:function(){live.slice().forEach(function(f){f();});},sync:function(ch,el){
  el.dataset.ahaId=ch.instanceId;
  var s=ch.alive&&ch.statusEffects.filter(function(e){return e.effectId==="nb_seed";})[0];
  if(!s)drop(el,"nbg-pips");else{var p=make(el,"nbg-pips");p.innerHTML="<b></b>".repeat(s.metadata.n);p.title="Life Seed "+s.metadata.n+"/3";}
  var mine=ch.characterId==="genshin.naberius"&&ch.alive;
  if(!mine){drop(el,"nbg-aura");drop(el,"nb-guard");return;}
  var a=make(el,"nbg-aura");if(!a.firstChild)a.innerHTML=[12,38,66,86].map(function(l,i){return'<i style="left:'+l+'%;animation-delay:'+i+'s"></i>';}).join("");
  a.classList.toggle("ready",ch.currentEnergy>=ch.maxEnergy);
  if(!(ch.metadata.nbG>0))drop(el,"nb-guard");else{var g=make(el,"nb-guard");g.title="Alchemical Guardian: "+ch.metadata.nbG;if(!g.firstChild)g.innerHTML=GUARD;}}};
addEventListener("pagehide",window.NaberiusVFX.cleanup);
var GUARD='<svg viewBox="0 0 40 40" width="100%" height="100%"><circle cx="20" cy="20" r="17" fill="none" stroke="#ffd97a" stroke-dasharray="5 3"/><path d="M18 20L3 9l6 17zM22 20L37 9l-6 17z" fill="#8ff5e0"/><path d="M20 7l7 11-7 12-7-12z" fill="#fff3c4" stroke="#35d9a0"/><path d="M20 30q2 8 12 6" fill="none" stroke="#6fe9ff" stroke-width="3"/><circle cx="17" cy="17" r="1.8" fill="#6a45c9"/><circle cx="23" cy="17" r="1.8" fill="#6a45c9"/></svg>';
var seen=0;
if(window.GA_VFX)window.GA_VFX.register("genshin.naberius",{name:"NaberiusVFX",ownUlt:true,types:["ACTION_USED","NB_GUARD","NB_SAVE"],run:function(evs,api){
  var h=api.battle.getLog().filter(function(e){return e.eventType==="NB_HEAL";}).pop();
  evs.forEach(function(e){var t=e.targetIds||[];
    if(!e.skillId){var raw=api.battle.getLog().filter(function(l){return l.eventType==="NB_GUARD"||l.eventType==="NB_SAVE";}).pop();if(raw)play(raw.eventType==="NB_SAVE"?"save":"guard",e.actorId,raw.targetInstanceIds);return;}
    var k=/ult$/.test(e.skillId)?"ult":/skill$/.test(e.skillId)?"skill":"basic";
    if(k!=="basic"){var me=api.battle.getCharacter(e.actorId);t=api.battle.getActiveCharacters(me.teamId).filter(function(c){return c.alive;}).map(function(c){return c.instanceId;});}
    play(k,e.actorId,t,k==="basic"&&h&&h.sequenceNumber>seen?h.targetInstanceIds[0]:null);});
  if(h)seen=h.sequenceNumber;}});
})();
