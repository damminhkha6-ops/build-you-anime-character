
(function(){"use strict";
var W=window,D=document,G=W.GachaArena;if(!G)return;
/* art: add new bosses to ART, VFX and PLAN */
function svg(b){return'url("data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'+b+'</svg>')+'")';}
function P(d,f,st,w){return'<path d="'+d+'" fill="'+f+'"'+(st?' stroke="'+st+'" stroke-width="'+(w||2)+'"':'')+'/>';}
function C(x,y,r,f,st){return'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+f+'"'+(st?' stroke="'+st+'" stroke-width="2"':'')+'/>';}
var bg=function(c){return'<rect width="100" height="100" fill="'+c+'"/>';};
var ART={"boss.ultimate-dummy":bg('#240d0b')+P('M36 8h28l6 24-10 10H40L30 32z','#c9923e','#ffd98a')+P('M37 22h26v7H37z','#2a0d08')+P('M42 24h16v3H42z','#ff5a2a')+P('M20 44h60l-8 44H28z','#9e2b20','#d9a04a',3)+P('M4 42l20-4 6 20-18 8zM96 42l-20-4-6 20 18 8z','#c9923e','#5a3512')+C(50,62,14,'#3a120c','#e8b45c')+C(50,62,8,'#ff8a2a')+C(50,62,3,'#fff')+P('M30 80h40M34 46l8 10M66 46l-8 10','none','#ffb347'),
"boss.tarpit-leviathan":bg('#12081c')+P('M2 100C6 60 14 44 26 40L16 12l22 20L50 4l12 28 22-20-10 28c14 8 22 30 24 60z','#17121d','#7b3fc4')+P('M24 50l14 4-10 6zM76 50l-14 4 10 6z','#8dff4a')+P('M28 68q22 18 44 0l-4 22q-18 10-36 0z','#05030a','#a45cff')+P('M32 70l4 9 5-6 5 10 5-9 5 9 5-10 4 6 3-9z','#cfe8b0')+P('M18 62q-4 18 2 24 6-6-2-24zM80 64q-5 20 2 27 6-8-2-27z','#3b2352'),
"boss.hourglass-seraph":bg('#141a3a')+P('M46 44C24 8 8 14 2 8c2 22 6 26 14 30-8 0-10-2-12-2 6 16 14 16 22 18-6 4-8 2-10 2 10 14 22 8 32-2zM54 44C76 8 92 14 98 8c-2 22-6 26-14 30 8 0 10-2 12-2-6 16-14 16-22 18 6 4 8 2 10 2-10 14-22 8-32-2z','#fff1bd','#d8a93a',1)+C(50,30,22,'none','#ffd66b')+P('M42 6h16L42 22h16z','#bfe6ff','#ffd66b')+P('M50 44L32 96h36z','#e9e4ff','#8a6fd6')+P('M41 26q9-6 18 0l-3 20q-6 8-12 0z','#fdfbf4','#c9a54a')+P('M50 28v18M44 34h12','none','#c9a54a',1),
"boss.ooze":bg('#0e0a14')+P('M8 90q4-20 16-26Q20 26 50 22t28 42q14 6 14 26-20 8-42 4-22 6-42-4z','#1d1527','#8a4fd0')+C(38,52,6,'#8dff4a')+C(62,50,8,'#8dff4a')+P('M36 72q14 10 28 0','none','#a45cff',3),
"boss.fate-pillar":bg('#101533')+P('M32 20h36v8H32zM38 28h24v54H38zM28 82h44v10H28z','#d9d3f2','#e5bd58')+P('M50 4l10 12-10 6-10-6z','#8fd8ff','#fff')+P('M43 40h14L43 68h14z','#ffd66b')};
var css='[data-c^="boss."] .ga-art img{position:relative}.bx{position:fixed;inset:0;pointer-events:none;z-index:2147483500;overflow:hidden}.bx i{position:absolute;display:block}[data-doom]{box-shadow:0 0 0 3px #ffd66b,0 0 22px #b77cff!important}[data-doom]:after{content:"DOOM";position:absolute;top:0;left:50%;translate:-50%;background:#2a114d;color:#ffe29a;font:700 11px sans-serif;padding:1px 8px;z-index:9}[data-rv]:before{content:"Reversal " attr(data-rv) "/3";position:absolute;top:14px;left:2px;background:#10163acc;color:#bfe6ff;font:700 10px sans-serif;z-index:9;padding:1px 4px}[data-rv="3"]{box-shadow:0 0 24px 6px #ff6bd0!important}';
Object.keys(ART).forEach(function(k){var q=k==="boss.ooze"||k==="boss.fate-pillar"?'^="'+k:'="'+k;css+='[data-gacha-id'+q+'"],.ga-card[data-c'+q+'"] .ga-art{background:'+svg(ART[k])+' center/contain no-repeat!important;color:transparent!important}';});
D.head.appendChild(D.createElement("style")).textContent=css;
/* VFX: visual only, never touches battle state */
function at(id){var e=D.querySelector('#gaBattle [data-aha-id="'+id+'"]')||D.querySelector('[data-aha-id="'+id+'"]'),r=e&&e.getBoundingClientRect();return r?{x:r.left+r.width/2,y:r.top+r.height/2}:{x:innerWidth/2,y:innerHeight/2};}
function fx(layer,x,y,w,h,style,frames,ms,delay){var n=layer.appendChild(D.createElement("i"));n.style.cssText="left:"+(x-w/2)+"px;top:"+(y-h/2)+"px;width:"+w+"px;height:"+h+"px;opacity:0;"+style;if(n.animate)n.animate(frames,{duration:ms,delay:delay||0,easing:"ease-out",fill:"forwards"});}
var grow=function(a,b,r){r=r||0;return[{opacity:0,transform:"rotate("+r+"deg) scale("+a+")"},{opacity:1,offset:.35},{opacity:0,transform:"rotate("+r+"deg) scale("+b+")"}];};
function ring(l,p,c,d,s){fx(l,p.x,p.y,s||90,s||90,"border:4px double "+c+";border-radius:50%;box-shadow:0 0 16px "+c,grow(.2,1.8),600,d);}
function burst(l,p,c,d){ring(l,p,c,d);for(var i=0,n=innerWidth<700?5:10;i<n;i++)fx(l,p.x,p.y,7,20,"background:"+c+";border-radius:50%",[{opacity:1,transform:"rotate("+i*360/n+"deg) translateY(0)"},{opacity:0,transform:"rotate("+i*360/n+"deg) translateY(-70px)"}],550,d);}
function fly(l,a,b,c,d,w){var dx=b.x-a.x,dy=b.y-a.y;[0,60,120].forEach(function(t,i){fx(l,a.x,a.y,w-i*6,w-i*6,"background:radial-gradient("+c+",#160c22 70%);border-radius:45% 55% 60% 40%;box-shadow:0 0 12px "+c,[{opacity:1,transform:"none"},{opacity:1-i*.3,transform:"translate("+dx+"px,"+dy+"px)"}],450,d+t);});}
function beam(l,p,c,d,w){fx(l,p.x,p.y/2,w,p.y,"background:linear-gradient(90deg,transparent,"+c+",#fff,"+c+",transparent)",[{opacity:0,transform:"scaleX(.1)"},{opacity:1,transform:"scaleX(1)",offset:.4},{opacity:0,transform:"scaleX(.3)"}],750,d);burst(l,p,c,d+300);}
var GOLD="#ffd66b",TOX="#8dff4a",VIO="#a45cff",RED="#ff5a2a";
function play(name,me,ids){
 if(W.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches)return;
 var l=D.body.appendChild(D.createElement("div"));l.className="bx";setTimeout(function(){l.remove();},2200);
 var a=at(me),T=ids.map(at);if(!T.length)T=[a];
 function each(f){T.forEach(function(p,i){f(p,i*90);});}
 if(/Claws/.test(name))each(function(p,d){[-30,0,30].forEach(function(o){fx(l,p.x+o,p.y,14,150,"background:linear-gradient(transparent,#08050d,"+VIO+");border-radius:100% 0",grow(.2,1.2,35),650,d);});burst(l,p,VIO,d+250);});
 else if(/Sludge/.test(name))each(function(p,d){fly(l,{x:a.x,y:a.y-60},p,VIO,d,34);burst(l,p,TOX,d+450);});
 else if(/Venom/.test(name))each(function(p,d){fly(l,a,p,TOX,d,22);[-25,0,25].forEach(function(o){fx(l,p.x,p.y+o,110,14,"border-block:5px solid #0b0710;border-radius:50%;box-shadow:0 0 8px "+TOX,grow(1.8,.8,o/2),900,d+400);});});
 else if(/Devour/.test(name))each(function(p){ring(l,p,RED,0,150);[-1,1].forEach(function(k){fx(l,p.x,p.y+k*40,150,60,"background:#0b0710;border:2px solid "+VIO+";clip-path:polygon("+(k<0?"0 0,100% 0,90% 100%,75% 40%,60% 100%,45% 40%,30% 100%,15% 40%":"0 100%,100% 100%,90% 0,75% 60%,60% 0,45% 60%,30% 0,15% 60%")+")",[{opacity:0,transform:"translateY("+k*80+"px)"},{opacity:1,offset:.5},{opacity:1,transform:"translateY("+-k*14+"px)",offset:.75},{opacity:0}],900,200);});burst(l,p,TOX,850);});
 else if(/Miasma/.test(name))each(function(p,d){for(var i=0;i<4;i++)fx(l,p.x+i*24-36,p.y,110,90,"background:radial-gradient("+(i%2?TOX:VIO)+",transparent 70%)",[{opacity:0,transform:"translate("+(a.x-p.x)+"px,"+(a.y-p.y)+"px) scale(.3)"},{opacity:.85,offset:.5},{opacity:0,transform:"translateY(-30px) scale(1.6)"}],1400,d+i*80);});
 else if(/Judgement|Column|REVERSAL/.test(name)){if(/REVERSAL|Column/.test(name))fx(l,innerWidth/2,innerHeight/2,innerWidth,innerHeight,"background:#0a0e2a",[{opacity:0},{opacity:.45,offset:.3},{opacity:0}],1500);each(function(p,d){ring(l,p,GOLD,d,130);ring(l,p,"#bfe6ff",d+120,80);beam(l,p,GOLD,d+300,/Column/.test(name)?110:50);});}
 else if(/Wings/.test(name))each(function(p,d){for(var i=0;i<8;i++)fx(l,p.x,p.y-60+i*16,54,10,"background:linear-gradient(90deg,transparent,#fff,"+GOLD+");border-radius:100% 0",[{opacity:0,transform:"translate("+(a.x-p.x)+"px,"+(a.y-p.y)+"px)"},{opacity:1,offset:.4},{opacity:0,transform:"translate(40px,25px) rotate("+i*20+"deg)"}],900,d+i*35);});
 else if(/Pillarfall/.test(name)){var n=+(name.split("x")[1]||1);each(function(p,d){for(var i=0;i<n;i++)beam(l,{x:p.x+(i-(n-1)/2)*34,y:p.y},"#8fd8ff",d+i*120,26);});}
 else if(/Doom/.test(name))each(function(p){ring(l,p,VIO,0,170);beam(l,p,GOLD,350,90);});
 else if(/ult_charge/.test(name)){for(var i=0;i<4;i++)fx(l,a.x,a.y,190,190,"border:5px dashed "+RED+";border-radius:50%",grow(1.4,.1,i*30),800,i*180);}
 else if(/ult/.test(name)){ring(l,a,"#fff",0,140);each(function(p,d){fly(l,a,p,RED,d+200,48);burst(l,p,"#ff9b2a",d+620);ring(l,p,GOLD,d+760,140);});}
 else if(/skill/.test(name)){ring(l,a,GOLD,0,160);each(function(p,d){burst(l,p,"#ff9b2a",d+250);ring(l,p,"#fff",d+400,130);});}
 else each(function(p,d){fly(l,a,p,"#ff9b2a",d,26);burst(l,p,GOLD,d+430);});
}
if(W.GA_VFX){["boss.tarpit-leviathan","boss.hourglass-seraph","boss.ultimate-dummy"].forEach(function(id){var dummy=/dummy/.test(id);
 W.GA_VFX.register(id,{name:"BossVFX",ownUlt:true,types:dummy?["ACTION_USED"]:["GAW_SKILL","EFFECT_BLOCKED"],run:function(ev){ev.forEach(function(e){
  if(e.eventType==="EFFECT_BLOCKED"){var p=at(e.targetIds[0]||e.actorId),l=D.body.appendChild(D.createElement("div"));l.className="bx";ring(l,p,"#bfe6ff",0,120);setTimeout(function(){l.remove();},900);return;}
  if(dummy){var n=e.skillId.slice(6),m=D.querySelector('#gaBattle [data-aha-id="'+e.actorId+'"]');if(n==="ult"&&m&&!m.classList.contains("charging"))n="ult_charge";(W.UDFX?W.UDFX.play:play)(n,e.actorId,n==="ult"?e.enemies:e.targetIds);return;}
  var t=String(e.raw.message).split(": ").slice(1).join(": ");if(/marked for Doom/.test(t))return;play(t,e.actorId,e.targetIds);});}});});}
var V=W.CartVFX;if(V){var s0=V.sync;V.sync=function(ch,el){s0(ch,el);el.dataset.ahaId=ch.instanceId;
 if(ch.characterId==="boss.hourglass-seraph"){el.dataset.rv=Math.min(3,ch.metadata.gawR||0);D.querySelectorAll("#gaBattle [data-doom]").forEach(function(n){n.removeAttribute("data-doom");});var t=ch.metadata.gawD&&!ch.defeated&&D.querySelector('#gaBattle [data-aha-id="'+ch.metadata.gawD+'"]');if(t)t.setAttribute("data-doom","1");}
 if(/^boss\./.test(ch.characterId)&&ch.defeated&&!el.dataset.dead){el.dataset.dead=1;var l=D.body.appendChild(D.createElement("div"));l.className="bx";burst(l,at(ch.instanceId),/seraph|pillar/.test(ch.characterId)?GOLD:/dummy/.test(ch.characterId)?RED:VIO,0);setTimeout(function(){l.remove();},1000);}};}
/* Team Suggest: tags come from each character's in-game kit text */
var TAG={aoe:/all enemies|adjacent|toàn bộ địch/i,multi:/\bhits\b|follow-up|bounce|random enem|summon/i,heal:/\bheal|restores? .{0,20}hp|hồi máu/i,shield:/shield|khiên/i,cleanse:/cleanse|(remove|dispel)s? .{0,20}debuff|thanh tẩy/i,buff:/all(y|ies).{0,60}(atk|dmg|crit)|(atk|dmg|crit).{0,60}all(y|ies)/i,advance:/advance|action forward|extra turn/i,brk:/toughness|super break/i,debuff:/reduces? .{0,30}(def|res)|vulnerab|debuff on|inflicts?/i};
var NAME={aoe:"area damage",multi:"multiple hits",heal:"healing",shield:"shields",cleanse:"cleanse",buff:"team damage buffs",advance:"action support",brk:"Toughness break",debuff:"relies on debuffs"};
var PLAN={"boss.ultimate-dummy":{threat:"Medium",tip:"Single target: one main damage dealer with buffs. Keep healing for Ultimate Impact.",w:{buff:4,advance:4,heal:2,shield:2,aoe:-1}},
"boss.tarpit-leviathan":{threat:"High",tip:"Clear the oozes to remove the 40% damage reduction. Bring healing and cleanse.",w:{aoe:6,multi:2,heal:4,cleanse:4,buff:2,advance:2,debuff:-4}},
"boss.hourglass-seraph":{threat:"Very high",tip:"Break pillars with many hits, shield the Doom target, avoid debuffs.",w:{multi:5,shield:7,heal:3,buff:3,advance:2,aoe:2,debuff:-6}}};
var cache={};
function info(c){var t=JSON.stringify([c.skills,c.uniqueMechanics,c.passive,c.description]),f={};Object.keys(TAG).forEach(function(k){f[k]=TAG[k].test(t);});return{c:c,f:f,r:c.primaryRole};}
function suggest(id){if(cache[id])return cache[id];var w=(PLAN[id]||{w:{}}).w,all=G.CharacterDB.getAll().filter(function(c){return!/^boss\./.test(c.id);}).map(info),out=[];
 [["Best Overall",1,1],["High Damage",2.2,.4],["Safe Team",.5,2.5]].forEach(function(m){
  all.forEach(function(x){var s=(x.c.rarity||4)*2+(x.r==="main_dps"?6*m[1]:0)+(x.r==="sub_dps"?3*m[1]:0);Object.keys(w).forEach(function(k){if(x.f[k])s+=w[k]*(/heal|shield|cleanse/.test(k)?m[2]:1);});if(x.f.buff)s+=3*m[1];x.s=s;});
  var pool=[];["main_dps","sub_dps","support","tank"].forEach(function(r){pool=pool.concat(all.filter(function(x){return x.r===r;}).sort(function(a,b){return b.s-a.s;}).slice(0,6));});
  var best=null,bs=-1e9,n=pool.length,i,j,k,q;
  for(i=0;i<n;i++)for(j=i+1;j<n;j++)for(k=j+1;k<n;k++)for(q=k+1;q<n;q++){var t=[pool[i],pool[j],pool[k],pool[q]];
   if(out.some(function(o){return t.filter(function(x){return o.t.indexOf(x.c.id)>=0;}).length>2;}))continue;
   var sum=0,dps=0,sus=0,has={},games={};t.forEach(function(x){sum+=x.s;if(x.r==="main_dps")dps++;if(x.f.heal||x.f.shield)sus++;games[x.c.gameId]=1;Object.keys(x.f).forEach(function(k){if(x.f[k])has[k]=1;});});
   Object.keys(w).forEach(function(k){if(has[k]&&w[k]>0)sum+=w[k]*2;});
   sum+=(dps?8:-40)-(dps>2?25:0)+(sus?10:-30)+(m[0]==="Safe Team"&&sus>1?15:0)+(4-Object.keys(games).length);
   if(sum>bs){bs=sum;best=t;}}
  if(best){var has={};best.forEach(function(x){Object.keys(x.f).forEach(function(k){if(x.f[k])has[k]=1;});});var want=Object.keys(w).filter(function(k){return w[k]>0;}),got=want.filter(function(k){return has[k];});
   out.push({label:m[0],t:best.map(function(x){return x.c.id;}),members:best,fit:Math.round(100*got.length/(want.length||1)),got:got,miss:want.filter(function(k){return!has[k];})});}});
 return cache[id]=out;}
W.gaSuggest=function(box,b,fig,use){var plan=PLAN[b.id]||{threat:"Unknown",tip:""};
 function el(t,p,x){var n=p.appendChild(D.createElement(t));if(x)n.textContent=x;return n;}
 el("b",box,"Recommended teams");el("p",box,"Threat level: "+plan.threat+". "+plan.tip);
 suggest(b.id).forEach(function(s){el("h4",box,s.label+" (covers "+s.fit+"% of boss needs)");var row=el("div",box);row.className="pv-team";s.members.forEach(function(x){fig(row,x.c.id);var cap=row.lastChild;el("small",cap," "+x.r.replace("_"," ")+": "+(Object.keys(x.f).filter(function(k){return x.f[k];}).slice(0,3).map(function(k){return NAME[k];}).join(", ")||"raw stats"));});
  el("p",box,"Why this team? Strengths: "+(s.got.map(function(k){return NAME[k];}).join(", ")||"raw power")+". Weak points: "+(s.miss.map(function(k){return"no "+NAME[k];}).join(", ")||"none detected")+".");
  var u=el("button",box,"Use This Team");u.className="ch-tab";u.onclick=function(){use(s.t);};});};
W.GachaBoss={suggest:suggest,play:play};
})();
