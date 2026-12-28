
(function(W){
var live=[],COL=["#e3245b","#ff6fb5","#9b4dff","#ffd36b"];
var MASK='<svg viewBox="-50 -50 100 100" width="100%" height="100%"><path d="M-40-32Q-20-46 0-34Q20-46 40-32Q42 14 0 44Q-42 14-40-32Z" fill="#fff0f4" stroke="#ffd36b" stroke-width="3"/><path d="M-30-12Q-17-24-6-8Q-18 0-30-12ZM30-12Q17-24 6-8Q18 0 30-12Z" fill="#5b1277"/><path d="M-18 15Q0 31 18 15Q0 22-18 15Z" fill="#d3124f"/><path d="M0-34L7-20L0-8L-7-20ZM22 4l5 10-5 10-5-10Z" fill="#e3245b"/></svg>';
function isLite(level){return level==="reduced"||W.matchMedia("(prefers-reduced-motion:reduce)").matches}
function timing(kind,level){var k=isLite(level)?.55:1;return{k:k,dur:(kind==="ult"?7000:kind==="basic"?900:2700)*k,hit:(kind==="ult"?4850:kind==="basic"?520:1500)*k}}
function clear(){live.slice().forEach(function(h){h.stop()})}
function play(kind,from,tos,sp,level){
  if(level==="off"||!from)return null;
  clear();
  var ult=kind==="ult",lite=isLite(level),
    W0=innerWidth,H=innerHeight,u=Math.min(W0,H),low=!!(W.GaGfx&&W.GaGfx.lowPerf()),N=low?.18:lite?.3:W0<640?.55:1,tm=timing(kind,level),k=tm.k,
    dur=tm.dur,hit=tm.hit,timers=[],box=document.createElement("div");
  box.className="spkfx";box.setAttribute("aria-hidden","true");box.dataset.kind=kind;document.body.appendChild(box);
  function mid(n){if(!n)return{x:W0/2,y:H/2,w:100,h:100};var r=n.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height}}
  var S=mid(from),T=tos.map(mid),C={x:W0/2,y:H*.45};
  function el(css,cls,html){var n=document.createElement("div");n.className=cls||"";n.style.cssText=css;if(html)n.innerHTML=html;box.appendChild(n);return n}
  function an(n,frames,at,d,ease){if(n.animate)n.animate(frames,{delay:at*k,duration:d*k,easing:ease||"ease-out",fill:"both"});return n}
  function tf(p,s,r){return"translate("+p.x+"px,"+p.y+"px) scale("+(s==null?1:s)+") rotate("+(r||0)+"deg)"}
  function at(n,p,at_,d,s0,s1,r){return an(n,[{transform:tf(p,s0),opacity:0},{transform:tf(p,(s0+s1)/2,r/2),opacity:1,offset:.25},{transform:tf(p,s1,r*.8),opacity:1,offset:.78},{transform:tf(p,s1*1.1,r),opacity:0}],at_,d)}
  function node(css,cls,html){return el("left:0;top:0;opacity:0;"+css,cls,html)}
  var nm=0;function mask(p,size,t,d,r){if(low&&nm++%3)return;return at(node("width:"+size+"px;height:"+size+"px;margin:"+(-size/2)+"px;filter:drop-shadow(0 0 8px #9b4dff)","",MASK),p,t,d,.3,1,r||0)}
  var nr=0;function ring(p,size,t,d,flat){if(low&&nr++%2)return;var o=node("width:0;height:0"),r=document.createElement("div");r.className="r";r.style.cssText="width:"+size+"px;height:"+size+"px;left:"+(-size/2)+"px;top:"+(-size/2)+"px;border-style:"+(flat?"double;border-width:7px":"dashed");o.appendChild(r);
    an(o,[{transform:tf(p,.2)+(flat?" scaleY(.35)":""),opacity:0},{opacity:1,offset:.25},{transform:tf(p,1.1)+(flat?" scaleY(.35)":""),opacity:0}],t,d);if(!flat)an(r,[{transform:"rotate(0)"},{transform:"rotate(300deg)"}],t,d,"linear")}
  function card(path,t,d,i){var f=path.map(function(p,j){return{transform:tf(p,.6+j*.2,i*40+j*200),opacity:j===path.length-1?0:1}});return an(node("","c",["♠","♥","♦","♣"][i%4]),f,t,d,"ease-in-out")}
  function orbit(p,rx,ry,t,d,n,turn){if(low)n=Math.min(n,6);for(var i=0;i<n;i++){var f=[];for(var j=0;j<=10;j++){var a=i/n*6.283+j/10*turn,g=.4+.6*Math.min(1,j/5);f.push({transform:tf({x:p.x+Math.cos(a)*rx*g,y:p.y+Math.sin(a)*ry*g},.8+.3*Math.sin(a),a*57),opacity:j&&j<10?1:0})}an(node("","c",["♠","♥","♦","♣"][i%4]),f,t,d,"linear")}}
  function burst(p,n,R,t,d,shard){n=Math.round(n*N);for(var i=0;i<n;i++){var a=i*2.39996,q=R*(.35+(i*37%100)/150),c=COL[i%4],
      s=node(shard?"width:"+(7+i%5*4)+"px;height:"+(10+i%7*4)+"px;background:"+(i%3?c:"#fff0f4")+";clip-path:polygon(50% 0,100% 70%,15% 100%)":"color:"+c,shard?"":"b");
      an(s,[{transform:tf(p,1),opacity:0},{opacity:1,offset:.06},{transform:tf({x:p.x+Math.cos(a)*q,y:p.y+Math.sin(a)*q+q*.25},.3,i*47),opacity:0}],t,d,"cubic-bezier(.1,.7,.3,1)")}}
  function beam(p,t,d,sweep,col){if(low)return;var n=el("left:"+(p.x-u*.2)+"px;top:-10px;width:"+u*.4+"px;height:"+(p.y+40)+"px;transform-origin:50% 0;opacity:0;background:linear-gradient("+(col||"#fff3c4cc")+",#ff6fb533);clip-path:polygon(46% 0,54% 0,100% 100%,0 100%);mix-blend-mode:screen");
    an(n,[{transform:"rotate("+sweep+"deg)",opacity:0},{opacity:.8,offset:.3},{transform:"rotate("+-sweep/3+"deg)",opacity:.6,offset:.75},{transform:"rotate(0)",opacity:0}],t,d)}
  function ribbons(p,R,t,d){if(low)return;var s=el("left:"+(p.x-R)+"px;top:"+(p.y-R)+"px;width:"+2*R+"px;height:"+2*R+"px;opacity:0","",'<svg viewBox="-100 -100 200 200" width="100%" height="100%" fill="none" stroke-linecap="round"><path d="M-90 50C-40-30 40 90 80-10S20-90-30-50" stroke="#c4103f" stroke-width="7"/><path d="M85 55C30 0-30 90-75 5S0-95 55-55" stroke="#ff4f9a" stroke-width="4"/><path d="M-70 70C0 20 60 80 90 30" stroke="#ffd36b" stroke-width="2"/></svg>');
    an(s,[{transform:"rotate(-120deg) scale(.3)",opacity:0},{opacity:1,offset:.3},{opacity:.9,offset:.7},{transform:"rotate(140deg) scale(1.15)",opacity:0}],t,d)}
  function label(txt,p,t,d){at(node("","t",txt),p,t,d,.6,1,0)}
  function curve(a,b,side){return[a,{x:(a.x+b.x)/2+side*u*.22,y:Math.min(a.y,b.y)-u*(.18+.04*side)},{x:b.x+side*30,y:b.y-30},b]}
  function buff(p,t,text){ring(p,p.w*1.5,t,1100,true);ring(p,p.w*1.2,t+120,900,true);orbit(p,p.w*.65,p.h*.45,t,1100,lite?3:6,5);mask({x:p.x-p.w*.5,y:p.y-p.h*.4},34,t+100,900,-20);mask({x:p.x+p.w*.5,y:p.y-p.h*.4},34,t+220,900,20);burst(p,26,u*.2,t,800,true);label(text,{x:p.x,y:p.y-p.h*.6},t,1150)}
  function veil(o,t,d){an(el("inset:0;opacity:0;background:radial-gradient(circle at 50% 45%,#4a0d52,#12001c 75%)"),[{opacity:0},{opacity:o,offset:.1},{opacity:o,offset:.9},{opacity:0}],t,d,"linear")}
  function portal(p,size,t,d){if(low)return;var n=node("width:"+size+"px;height:"+size+"px;margin:"+(-size/2)+"px;border-radius:50%;background:conic-gradient(#e3245b,#9b4dff,#ffd36b,#e3245b);-webkit-mask:radial-gradient(circle,#0006 30%,#000 55%,#000 66%,#0000 71%);mask:radial-gradient(circle,#0006 30%,#000 55%,#000 66%,#0000 71%)");
    an(n,[{transform:tf(p,.1,0),opacity:0},{transform:tf(p,1,240),opacity:1,offset:.3},{transform:tf(p,1.05,520),opacity:1,offset:.75},{transform:tf(p,.1,720),opacity:0}],t,d,"linear")}
  if(kind==="basic"){
    var E=T[0]||S;mask({x:S.x,y:S.y-S.h*.5},44,0,500);
    for(var b0=0;b0<3;b0++)card(curve(S,E,b0-1),60+b0*50,420,b0);
    burst(E,28,u*.18,520,370,true);ring(E,E.w*1.2,500,380);
  }else if(!ult){
    veil(.55,0,2700);beam(S,0,1300,22);ribbons(S,S.w*.95,0,1300);orbit(S,S.w*.7,S.h*.5,100,1000,lite?4:8,4.5);mask({x:S.x,y:S.y-S.h*.65},u*.14,150,1100);
    var B=T[0]||S,me=Math.abs(B.x-S.x)+Math.abs(B.y-S.y)<5;
    ring(S,S.w*1.7,650,900);ring(S,S.w*1.2,750,800);
    portal(S,S.w*1.6,500,1100);portal(B,B.w*1.8,900,1300);
    for(var i=0;i<Math.max(5,12*N);i++)card(curve(S,B,i%2?1:-1),800+i*35,650,i);
    buff(B,1450,"CRIT DMG UP");burst(B,30,u*.25,1480,700);
    if(!me){ring(B,B.w*1.3,1600,900);var h=node("width:4px;height:"+B.h*.5+"px;margin:-"+B.h*.5+"px -2px 0;transform-origin:50% 100%;background:#ffd36b;box-shadow:0 0 9px #fff");
      an(h,[{transform:tf(B,1,0),opacity:0},{opacity:1,offset:.15},{opacity:1,offset:.8},{transform:tf(B,1,1080),opacity:0}],1600,900,"ease-in");label("ACTION ADVANCE ⏩",{x:B.x,y:B.y+B.h*.6},1750,900)}
    beam(B,2000,700,-8);
  }else{
    veil(1,0,7000);
    an(el("left:0;bottom:0;width:100%;height:28%;opacity:0;background:repeating-linear-gradient(90deg,#3a0820 0 60px,#240413 60px 63px);border-top:4px solid #ffd36b"),[{opacity:0},{opacity:1,offset:.1},{opacity:1,offset:.9},{opacity:0}],200,6600);
    [-1,1].forEach(function(s){var c=el("top:0;width:51%;height:100%;"+(s<0?"left:0":"right:0")+";background:repeating-linear-gradient(90deg,#5c0320 0,#c4103f 4%,#5c0320 8%);border-bottom:6px solid #ffd36b"),o="translateX("+s*88+"%)";
      an(c,[{transform:"translateX(0)"},{transform:"translateX(0)",offset:.04},{transform:o,offset:.19},{transform:o,offset:.89},{transform:"translateX(0)",offset:.95},{transform:"translateX(0)",opacity:0}],0,7000,"ease-in-out");
      beam({x:C.x+s*W0*.3,y:H*.85},400,2400,s*40);beam({x:C.x+s*W0*.12,y:C.y+u*.2},3000,1800,s*45)});
    for(var m=0;m<9;m++){var a=m/9*6.283;mask({x:C.x+Math.cos(a)*W0*.36,y:C.y+Math.sin(a)*H*.32},u*.09,500+m*90,1500,m%2?25:-25);card([{x:C.x+Math.cos(a)*W0*.45,y:H+40},{x:C.x+Math.cos(a)*W0*.3,y:C.y+Math.sin(a)*H*.3}, {x:C.x,y:-60}],500+m*60,1700,m)}
    label("The Hero with a Thousand Faces",{x:C.x,y:H*.12},600,2200);
    for(var j=0;j<(lite?6:12);j++){var b=j/(lite?6:12)*6.283,P={x:C.x+Math.cos(b)*u*.3,y:C.y+Math.sin(b)*u*.3};mask(P,u*.11,1450+j*40,1500,200);if(!lite)mask(P,u*.11,1650+j*40,1100,-160)}
    orbit(C,u*.42,u*.16,1500,1600,Math.round(26*N)+4,9);orbit(C,u*.24,u*.34,1700,1400,Math.round(14*N)+3,-7);
    ring(C,u*.5,1500,1400);ring(C,u*.75,1800,1300);ring(C,u,2100,1200);
    mask(C,u*.72,2900,1950);ribbons(C,u*.55,2900,1700);ribbons(C,u*.42,3200,1500);
    for(var q=0;q<Math.round(24*N)+6;q++){var x=W0*((q*61%100)/100);card([S,{x:(S.x+x)/2,y:H*.5},{x:x,y:-60}],3000+q*28,900,q)}
    [[.2,.22],[.8,.2],[.35,.12],[.68,.3]].forEach(function(f,i){burst({x:W0*f[0],y:H*f[1]},22,u*.22,3100+i*220,850)});
    for(var v=0;v<3;v++)ring(C,u*(1.2-v*.3),3900+v*120,500);
    an(el("inset:0;opacity:0;background:radial-gradient(circle,#fff,#ffd36b 25%,#e3245bcc 50%,#7a1fd0aa 80%)"),[{opacity:0},{opacity:.85,offset:.15},{opacity:0}],4550,800);
    burst(C,260,Math.max(W0,H)*.65,4600,1500,true);ring(C,u*1.6,4600,900);label("CIPHER",C,4700,1300);
    T.forEach(function(p,i){for(var z=0;z<3;z++)card(curve(S,p,z-1),4650+z*60+i*40,620,i+z);buff(p,5250+i*50,"CIPHER")});
    var bar=sp&&mid(sp);
    if(bar){label("+4 SP",{x:bar.x,y:bar.y-34},5300,1400);for(var n=0;n<4;n++){var pip=node("width:22px;height:22px;margin:-11px;border:2px solid #fff;background:#ffd36b;box-shadow:0 0 14px #ff6fb5;border-radius:4px"),m1=curve(C,bar,n%2?1:-1);
      an(pip,[{transform:tf(C,0,45),opacity:0},{transform:tf(m1[1],1.6,225),opacity:1,offset:.4},{transform:tf(bar,1,405),opacity:1,offset:.9},{transform:tf(bar,2,405),opacity:0}],4900+n*140,1000,"ease-in")}ring(bar,90,5900,600)}
    [[.18,.25],[.82,.28],[.5,.14],[.32,.38],[.7,.16]].forEach(function(f,i){burst({x:W0*f[0],y:H*f[1]},32,u*.26,5500+i*130,1000)});
    orbit(C,u*.3,u*.1,5700,850,10,6);
  }
  var h={el:box,dur:dur,hit:hit,stop:function(){timers.forEach(clearTimeout);box.remove();var i=live.indexOf(h);if(i>=0)live.splice(i,1)}};
  timers.push(setTimeout(h.stop,dur+100));live.push(h);return h;
}
function paint(card,ch,on){
  var a=card.querySelector(":scope>.spk-aura"),has=function(id){return ch.statusEffects.filter(function(e){return e.effectId===id})[0]};
  if(on&&has("spk_cipher")){if(!a){a=document.createElement("span");a.className="spk-aura";a.innerHTML=MASK;a.setAttribute("aria-hidden","true");card.appendChild(a)}}else if(a)a.remove();
  var h=has("spk_herring"),n=h?h.metadata.stacks:0,old=card.spkN||0;card.spkN=n;
  if(on&&n>old&&card.animate){var c=document.createElement("span");c.textContent="🃏×"+n;c.setAttribute("aria-hidden","true");c.style.cssText="position:absolute;right:2px;top:-4px;pointer-events:none;font:800 13px system-ui;color:#ffe29a;text-shadow:0 0 6px #e3245b";card.appendChild(c);
    c.animate([{transform:"translateY(12px) rotate(-25deg)",opacity:0},{opacity:1,offset:.3},{transform:"translateY(-10px) rotate(10deg)",opacity:0}],{duration:1100});setTimeout(function(){c.remove()},1150)}
}
W.gaSpk={play:play,paint:paint,timing:timing,clear:clear};
})(window);
