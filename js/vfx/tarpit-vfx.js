
(function(W,D){
var G=W.GA_VFX,V=W.CartVFX;if(!G||!V)return;
var ID="boss.tarpit-leviathan",T="#5dffc0",P="#7b3fc4",K="#09060e",live=[],timers=[];
var css=D.createElement("style");css.textContent=".tl{position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:30}.tl>*{position:absolute;left:0;top:0;opacity:0}.tl-bind{position:absolute;inset:0;pointer-events:none;z-index:4;border-radius:inherit;background:repeating-linear-gradient(155deg,transparent 0 18px,#09060ecc 19px 24px,#7b3fc488 25px 27px,transparent 28px 40px);animation:tlW 1.6s ease-in-out infinite alternate}.tl-bind:after{content:attr(data-t);position:absolute;bottom:2px;left:0;right:0;text-align:center;font:700 10px sans-serif;color:#5dffc0;background:#09060ee6}.tl-armor{box-shadow:inset 0 -26px 22px -8px #09060e,0 0 14px #5dffc0!important}@keyframes tlW{to{background-position:0 14px;opacity:.6}}@media(prefers-reduced-motion:reduce){.tl-bind{animation:none}}";D.head.appendChild(css);
function box(){return D.getElementById("gaBattle");}
function calm(){return W.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches;}
function later(f,ms){timers.push(setTimeout(f,ms));}
function clear(){timers.forEach(clearTimeout);live.forEach(function(n){n.remove();});timers=[];live=[];}
function layer(ms){var l=D.createElement("div");l.className="tl";l.setAttribute("aria-hidden","true");box().appendChild(l);live.push(l);later(function(){l.remove();live.splice(live.indexOf(l),1);},ms);return l;}
function at(l,id){var e=box().querySelector('[data-aha-id="'+id+'"]');if(!e)return null;var r=e.getBoundingClientRect(),b=l.getBoundingClientRect();return{x:r.left-b.left+r.width/2,y:r.top-b.top+r.height/2,w:r.width,h:r.height};}
function add(l,x,y,w,h,style,frames,ms,d,html){var n=D.createElement("i");n.style.cssText="left:"+(x-w/2)+"px;top:"+(y-h/2)+"px;width:"+w+"px;height:"+h+"px;"+style;n.innerHTML=html||"";l.appendChild(n);if(calm())frames=[{opacity:0},{opacity:.8},{opacity:0}];if(n.animate)n.animate(frames,{duration:ms,delay:d||0,easing:"ease-out",fill:"both"});return n;}
function f(o,t,off){var k={opacity:o,transform:t};if(off!=null)k.offset=off;return k;}
function svg(vb,body){return '<svg viewBox="'+vb+'" preserveAspectRatio="none" width="100%" height="100%" style="overflow:visible">'+body+'</svg>';}
function pool(l,p,d,ms,s){s=s||1;add(l,p.x,p.y+p.h*.45,p.w*1.5*s,p.h*.3*s,"background:radial-gradient(#000 30%,"+K+" 50%,"+P+"88 62%,transparent 70%);border-radius:50%",[f(0,"scale(.1)"),f(.95,"scale(1)",.25),f(.9,"scale(1.05)",.75),f(0,"scale(.4)")],ms,d);
for(var i=0;i<3;i++)add(l,p.x+(i-1)*p.w*.35,p.y+p.h*.45,9,9,"border:2px solid "+T+";border-radius:50%",[f(0,"translateY(0) scale(.3)"),f(1,"translateY(-18px) scale(1)",.6),f(0,"translateY(-26px) scale(1.6)")],700,d+150+i*140);}
function cracks(l,p,d,s){var path="M50 50L32 44 24 30 6 24M50 50L68 58 74 76 94 82M50 50L58 36 76 30 88 10M50 50L42 66 20 72 12 92";add(l,p.x,p.y,p.w*1.8*s,p.h*1.3*s,"",[f(0,"scale(.2)"),f(1,"scale(1)",.2),f(1,"scale(1)",.7),f(0,"scale(1)")],900,d,svg("0 0 100 100",'<path d="'+path+'" fill="none" stroke="'+K+'" stroke-width="5"/><path d="'+path+'" fill="none" stroke="'+T+'" stroke-width="1.2"/>'));}
function splash(l,p,d){cracks(l,p,d,1);var n=innerWidth<700?7:12;for(var i=0;i<n;i++){var a=i*6.283/n,r=45+i%3*18;add(l,p.x,p.y,8+i%3*4,14+i%3*5,"background:"+(i%4?K:T)+";border:1px solid "+P+";border-radius:50% 50% 50% 50%/65% 65% 35% 35%",[f(1,"translate(0,0) rotate("+(a+1.57)+"rad)"),f(1,"translate("+Math.cos(a)*r+"px,"+(Math.sin(a)*r-20)+"px) rotate("+(a+1.57)+"rad)",.55),f(0,"translate("+Math.cos(a)*r*1.2+"px,"+(Math.sin(a)*r+30)+"px) scale(.3)")],650,d);}}
/* xúc tu: vươn từ a tới b rồi rút về */
function tentacle(l,a,b,d,w,bend){var W2=l.clientWidth,H=l.clientHeight,mx=(a.x+b.x)/2+bend,my=(a.y+b.y)/2,p="M"+a.x+" "+(a.y+a.h*.4)+"Q"+mx+" "+my+" "+b.x+" "+b.y;
var n=add(l,W2/2,H/2,W2,H,"",[f(1,"none"),f(1,"none",.8),f(0,"none")],900,d,svg("0 0 "+W2+" "+H,[[w+5,P],[w,K],[2,T]].map(function(s){return '<path d="'+p+'" pathLength="100" stroke-dasharray="100 200" fill="none" stroke-linecap="round" stroke="'+s[1]+'" stroke-width="'+s[0]+'"/>';}).join("")));
if(!calm())[].forEach.call(n.querySelectorAll("path"),function(q){q.animate([{strokeDashoffset:100},{strokeDashoffset:0,offset:.45},{strokeDashoffset:0,offset:.65},{strokeDashoffset:100}],{duration:900,delay:d,fill:"both"});});}
function ghost(l,p,d,ms){var s=Math.min(l.clientWidth*.9,420);add(l,p.x,p.y,s,s,"",[f(0,"translateY(60px) scale(.7)"),f(.6,"translateY(0) scale(1)",.3),f(.5,"scale(1.05)",.75),f(0,"translateY(40px) scale(1.15)")],ms,d,svg("0 0 100 100",'<path d="M8 96C4 70 22 72 20 52 4 48 8 30 2 18 16 28 24 30 30 36 34 14 44 10 50 2 56 10 66 14 70 36 76 30 84 28 98 18 92 30 96 48 80 52 78 72 96 70 92 96 74 80 66 90 50 78 34 90 26 80 8 96Z" fill="#1a0b2c" stroke="'+P+'" stroke-width="1.5"/><path d="M32 46L45 52 33 55ZM68 46L55 52 67 55ZM36 66L43 62 50 68 57 62 64 66" fill="'+T+'" stroke="'+T+'"/>'));}
function dim(l,ms,o){add(l,l.clientWidth/2,l.clientHeight/2,l.clientWidth,l.clientHeight,"background:radial-gradient(transparent 15%,#04020a)",[f(0,"none"),f(o,"none",.2),f(o,"none",.7),f(0,"none")],ms,0);}
function title(l,text,d){add(l,l.clientWidth/2,l.clientHeight*.4,l.clientWidth,44,"text-align:center;font:900 clamp(20px,6vw,38px) Georgia,serif;letter-spacing:3px;color:#d9fff0;text-shadow:0 0 12px "+T+",0 3px 0 "+K+",0 0 28px "+P,[f(0,"scale(1.5)"),f(1,"scale(1)",.2),f(1,"scale(1)",.8),f(0,"scale(.95)")],1500,d,text);}
function wave(l,a,T2,d){var w=l.clientWidth,h=l.clientHeight,ys=T2.map(function(p){return p.y;}),end=ys.reduce(function(s,y){return s+y;},0)/ys.length,dy=end-a.y;
[[P,0,110],["#180d28",110,90],[K,220,70]].forEach(function(c){add(l,w/2,a.y,w*1.3,c[2],"",[f(0,"translateY(0) scaleY(.3)"),f(.9,"translateY("+dy*.35+"px) scaleY(1)",.3),f(.85,"translateY("+dy+"px) scaleY(1.25)",.75),f(0,"translateY("+(dy+40)+"px) scaleY(.1)")],1100,d+c[1],svg("0 0 100 40",'<path d="M0 22Q12 0 25 18T50 16T75 18T100 14V34Q75 44 50 34T0 36Z" fill="'+c[0]+'" stroke="'+T+'" stroke-width=".5"/>'));});}
function boss(ev,api){ev.forEach(function(e){
 if(!box())return;var me=e.actorId;
 if(e.eventType==="EFFECT_BLOCKED"){var l0=layer(800),q=at(l0,e.targetIds[0]||me);if(q)add(l0,q.x,q.y,q.w*1.2,q.h*1.1,"border:5px solid "+K+";outline:2px solid "+T+";border-radius:45%",[f(0,"scale(.6)"),f(1,"scale(1)",.4),f(0,"scale(1.2)")],700);return;}
 if(e.eventType==="ACTION_USED"){var l1=layer(1500),a1=at(l1,me),b1=at(l1,e.targetIds[0]);if(!a1||!b1)return;pool(l1,a1,0,1200);tentacle(l1,a1,b1,150,16,60);splash(l1,b1,550);return;}
 var name=String(e.raw.message).split(": ").slice(1).join(": "),ult=/Miasma/.test(name),start=900;
 later(function(){if(!box())return;var l=layer(ult?3800:2100),a=at(l,me);if(!a)return;
  var ids=e.targetIds,key=/Sludge/.test(name)?"gaw_sludge":/Venom/.test(name)?"gaw_stun":null;
  var list=ids.filter(function(id){var c=api.battle.getCharacter(id);if(!c)return false;if(/Devour/.test(name))return name.indexOf(c.characterName)>=0;return !key||c.statusEffects.some(function(x){return x.effectId===key;});});
  var tg=list.map(function(id){return at(l,id);}).filter(Boolean);if(!tg.length)return;
  if(ult){dim(l,3200,.65);pool(l,a,0,3300,2);cracks(l,a,200,2);ghost(l,a,500,2800);title(l,"MIASMA BREATH",800);[-1,1].forEach(function(k){tentacle(l,a,{x:a.x+k*a.w*1.6,y:a.y-a.h},700,20,k*90);});wave(l,a,tg,1300);
   tg.forEach(function(p,i){tentacle(l,a,p,1600+i*90,12,i%2?70:-70);splash(l,p,2050+i*90);pool(l,p,2100+i*90,1400);});return;}
  pool(l,a,0,1300);
  tg.forEach(function(p,i){var d=i*110;
   if(/Claws/.test(name)){[-22,0,22].forEach(function(o){add(l,p.x+o,p.y,16,p.h*1.3,"background:linear-gradient(transparent,"+K+" 30%,"+T+");clip-path:polygon(50% 0,100% 75%,50% 100%,0 75%)",[f(0,"translate(30px,-60px) rotate(30deg) scaleY(.2)"),f(1,"rotate(30deg)",.45),f(0,"translate(-20px,35px) rotate(30deg)")],520,d+250);});cracks(l,p,d+480,.8);}
   else if(/Sludge/.test(name)){add(l,p.x,p.y,30,38,"background:radial-gradient(circle at 35% 30%,"+T+","+K+" 45%);border-radius:45% 55% 50% 50%",[f(1,"translate("+(a.x-p.x)+"px,"+(a.y-p.y)+"px)"),f(1,"translate("+(a.x-p.x)/2+"px,"+((a.y-p.y)/2-90)+"px) scale(1.4)",.5),f(1,"none",.95),f(0,"none")],600,d+150);splash(l,p,d+740);}
   else if(/Venom/.test(name)){tentacle(l,a,p,d+150,8,i?110:-110);[-1,0,1].forEach(function(k){add(l,p.x,p.y+k*p.h*.25,p.w*1.25,p.h*.22,"border:4px solid "+K+";border-bottom-color:"+T+";border-radius:50%",[f(0,"scale(1.9) rotate("+k*40+"deg)"),f(1,"scale(1) rotate("+k*9+"deg)",.5),f(0,"scale(.85)")],900,d+550);});}
   else{[-1,1].forEach(function(k){add(l,p.x,p.y+k*p.h*.3,p.w*1.5,p.h*.6,"background:"+K+";filter:drop-shadow(0 0 5px "+T+");clip-path:polygon("+(k<0?"0 0,100% 0,88% 100%,75% 35%,62% 100%,50% 35%,38% 100%,25% 35%,12% 100%":"0 100%,12% 0,25% 65%,38% 0,50% 65%,62% 0,75% 65%,88% 0,100% 100%")+")",[f(0,"translateY("+k*90+"px)"),f(1,"translateY("+k*45+"px)",.5),f(1,"none",.65),f(0,"scale(.6)")],800,200);});splash(l,p,720);}
  });
 },start);
});}
G.register(ID,{name:"TarpitVFX",ownUlt:true,types:["ACTION_USED","GAW_SKILL","EFFECT_BLOCKED"],run:boss});
["a","b","c"].forEach(function(s,n){G.register("boss.ooze-"+s,{name:"OozeVFX",ownUlt:true,types:["ACTION_USED"],run:function(ev){ev.forEach(function(e){if(!box())return;var l=layer(1300),a=at(l,e.actorId),b=at(l,e.targetIds[0]);if(!a||!b)return;
 add(l,a.x,a.y,a.w,a.h,"border:3px solid "+T+";border-radius:45% 55% 40% 60%",[f(0,"scale(1)"),f(1,"scale(1.15,.8)",.4),f(0,"scale(.85,1.2)")],500);
 for(var i=0;i<3;i++)add(l,b.x,b.y,22-i*5,22-i*5,"background:radial-gradient("+T+" 15%,"+K+" 55%);border-radius:50%",[f(1,"translate("+(a.x-b.x)+"px,"+(a.y-b.y)+"px)"),f(1,"none",.9),f(0,"none")],420,150+i*60+n*20);pool(l,b,620,650,.7);});}});});
var s0=V.sync;V.sync=function(ch,el){
 var tl=ch.characterId===ID,oz=/^boss\.ooze/.test(ch.characterId),dead=ch.defeated;
 if(oz&&!dead)delete el.dataset.dead;
 if((tl||oz)&&dead&&!el.dataset.dead){el.dataset.dead=1;later(function(){if(!box())return;var l=layer(2400),p=at(l,ch.instanceId);if(!p)return;pool(l,p,0,2200,tl?2:1);splash(l,p,oz?0:700);
  if(tl){dim(l,2100,.5);cracks(l,p,0,2.2);ghost(l,p,0,1900);}
  for(var i=0;i<(tl?14:6);i++)add(l,p.x+(i%5-2)*p.w*.2,p.y+(i%3-1)*p.h*.25,12,18,"background:"+(i%3?K:T)+";border-radius:50% 50% 45% 45%",[f(0,"none"),f(1,"none",.2),f(0,"translateY("+p.h+"px) scale(.3,1.8)")],1100,(tl?700:0)+i*50);},0);}
 s0(ch,el);
 var bx=box();if(!bx||!bx.contains(el))return;
 var bad=ch.statusEffects.map(function(x){return{gaw_sludge:"SLUDGE",gaw_stun:"STUCK",gaw_devour:"DEVOURED",gaw_rot:"ROT"}[x.effectId];}).filter(Boolean),m=el.querySelector(":scope>.tl-bind");
 if(bad.length&&!dead){if(!m){m=el.appendChild(D.createElement("i"));m.className="tl-bind";}m.dataset.t=bad.join(" · ");}else if(m)m.remove();
 if((tl||oz)&&!bx.dataset.tlIn){bx.dataset.tlIn=1;clear();later(function(){if(!box())return;var l=layer(3600),all=box().querySelectorAll('[data-aha-id]'),b=null;var bossEl=tl?ch.instanceId:null;if(!bossEl)[].forEach.call(all,function(n){if(!b&&/Tarpit/.test(n.textContent))b=n.dataset.ahaId;});var p=at(l,bossEl||b||ch.instanceId);if(!p)return;dim(l,3200,.75);cracks(l,p,200,2.2);pool(l,p,400,3000,2.2);ghost(l,p,800,2500);[-1,1].forEach(function(k){tentacle(l,p,{x:p.x+k*p.w*1.5,y:p.y-p.h*.8},1300,18,k*80);});splash(l,p,2000);title(l,"TARPIT LEVIATHAN",2000);},80);}
 if(tl){var shield=!dead&&!!bx.dataset.tlOoze;el.classList.toggle("tl-armor",shield);}
 if(oz){var set=(bx.dataset.tlOoze||"").split(",").filter(function(x){return x&&x!==ch.instanceId;});if(!dead)set.push(ch.instanceId);bx.dataset.tlOoze=set.join(",");}
};
/* rời trận / chơi lại: dọn sạch */
new MutationObserver(function(){if(live.length+timers.length&&!box())clear();}).observe(D.body,{childList:true});
W.GA_TARPIT={run:boss,clear:clear};
})(window,document);
