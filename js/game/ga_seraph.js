
/* Seraph VFX: visual only */
(function(W,D){
var ID="boss.hourglass-seraph",G="#ffd66b",I="#fff8e6",B="#9fdcff";
var calm=function(){return W.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches;};
D.head.appendChild(D.createElement("style")).textContent="#gaBattle .hsl{position:absolute;inset:0;pointer-events:none;overflow:hidden}#gaBattle .hsl.back{z-index:-1}#gaBattle .hsl.front{z-index:40;mix-blend-mode:screen}.hsl>*{position:absolute;left:0;top:0;opacity:0}.hsl svg{overflow:visible}#gaBattle [data-hs-lock]{outline:2px dashed #ffd66b;outline-offset:2px}";
function card(id){return D.querySelector('#gaBattle [data-aha-id="'+id+'"]');}
function layer(back,ms){var f=D.querySelector("#gaBattle .ga-field");if(!f)return null;var l=D.createElement("div");l.className="hsl "+(back?"back":"front");f.appendChild(l);setTimeout(function(){l.remove();},ms);return l;}
function pos(l,id){var r=l.getBoundingClientRect(),e=card(id),c=e&&e.getBoundingClientRect();return c?{x:c.left+c.width/2-r.left,y:c.top+c.height/2-r.top,w:c.width}:{x:r.width/2,y:r.height/2,w:90};}
function put(l,html,x,y,w,h,frames,ms,delay){var n=D.createElement("div");n.innerHTML=html;n.style.cssText="width:"+w+"px;height:"+h+"px;margin:"+(-h/2)+"px 0 0 "+(-w/2)+"px;translate:"+x+"px "+y+"px";l.appendChild(n);if(n.animate)n.animate(frames,{duration:ms,delay:delay||0,fill:"both",easing:"ease-in-out"});return n;}
function svg(b){return '<svg viewBox="-50 -50 100 100" width="100%" height="100%" fill="none" stroke-linecap="round">'+b+'</svg>';}
function dial(c){var t="";for(var i=0;i<12;i++)t+='<path d="M0-46v'+(i%3?4:9)+'" transform="rotate('+i*30+')"/>';return svg('<g stroke="'+c+'" stroke-width="1.4"><circle r="47"/><circle r="39" stroke-dasharray="3 5"/>'+t+'</g>');}
var HAND=svg('<path d="M0 6V-38M-4-30 0-40 4-30" stroke="#fff8e6" stroke-width="2.5"/><path d="M0 0H24" stroke="#ffd66b" stroke-width="3.5"/>');
var GLASS=svg('<path d="M-26-44h52M-26 44h52M-22-42C-22-14-3-8-3 0S-22 14-22 42M22-42C22-14 3-8 3 0S22 14 22 42" stroke="#ffd66b" stroke-width="3"/><path d="M-14-28H14L0-5ZM-18 40Q0 14 18 40Z" fill="#fff0b8"/>');
var WING=svg((function(){var s="";[1,-1].forEach(function(k){for(var i=0;i<6;i++)s+='<path d="M'+k*5+' '+(i*4-6)+'Q'+k*(25+i)+' '+(i*9-48)+' '+k*(49-i*3)+' '+(i*11-34)+'" stroke="'+(i%2?"#9fdcff":"#fff8e6")+'" stroke-width="'+(3.4-i*.35)+'"/>';});return s;})());
function spin(a,b,s){return[{opacity:0,transform:"rotate("+a+"deg) scale("+(s||.3)+")"},{opacity:1,offset:.25},{opacity:.9,offset:.75},{opacity:0,transform:"rotate("+b+"deg) scale(1.15)"}];}
function clock(l,p,s,ms,d,c){put(l,dial(c||G),p.x,p.y,s,s,spin(0,c===B?-200:120),ms,d);put(l,HAND,p.x,p.y,s,s,spin(-300,c===B?-660:360),ms,d);}
function sand(l,p,n,up,d,spread){if(innerWidth<700)n=Math.ceil(n/2);for(var i=0;i<n;i++){var x=p.x+((i*47)%101/100-.5)*spread;put(l,'<div style="width:100%;height:100%;border-radius:50%;background:'+(i%3?G:I)+'"></div>',x,p.y,4,7,[{opacity:0,transform:"translateY("+(up?70:-90)+"px)"},{opacity:1,offset:.3},{opacity:0,transform:"translateY("+(up?-90:70)+"px)"}],900,(d||0)+(i%8)*70);}}
var RUNE="ᚠᛉᛟᚱᛞᛇᛗᛊ";
function runes(l,p,r,ms,d){for(var i=0;i<8;i++){var a=i*Math.PI/4;put(l,'<b style="color:'+(i%2?B:G)+';font-size:17px">'+RUNE[i]+'</b>',p.x+Math.cos(a)*r,p.y+Math.sin(a)*r*.7,20,24,[{opacity:0,transform:"scale(2)"},{opacity:1,transform:"scale(1)",offset:.3},{opacity:0}],ms,(d||0)+i*70);}}
function shards(l,p,d,n){for(var i=0;i<(n||9);i++){var a=i*6.283/(n||9);put(l,svg('<path d="M0-45 18 10-8 40-16-8Z" fill="'+(i%2?B:G)+'"/>'),p.x,p.y,18,18,[{opacity:0},{opacity:1,offset:.05},{opacity:0,transform:"translate("+Math.cos(a)*70+"px,"+Math.sin(a)*70+"px) rotate("+i*80+"deg)"}],650,d);}}
function beam(l,a,b,d,w,c){var x=b.x-a.x,y=b.y-a.y,len=Math.hypot(x,y),rot="rotate("+Math.atan2(y,x)+"rad) ";put(l,'<div style="width:100%;height:100%;border-radius:50%;background:linear-gradient(90deg,transparent,'+(c||G)+',#fff)"></div>',(a.x+b.x)/2,(a.y+b.y)/2,len,w,[{opacity:0,transform:rot+"scale(.05,.3)"},{opacity:1,transform:rot+"scale(1,1)",offset:.55},{opacity:0,transform:rot+"scale(1,.1)"}],520,d);}
function crack(l,p,s,ms,d){put(l,svg('<path d="M-6-48 4-22-9-4 8 15-3 30 5 48M-9-4-30 4M8 15 28 8M4-22 24-32" stroke="#dff4ff" stroke-width="2"/>'),p.x,p.y,s,s,[{opacity:0,transform:"scale(1,0)"},{opacity:1,transform:"scale(1)",offset:.3},{opacity:.9,offset:.7},{opacity:0,transform:"scale(0,1)"}],ms,d);}
function dim(l,ms,o){var r=l.getBoundingClientRect();put(l,'<div style="width:100%;height:100%;background:#050a22"></div>',r.width/2,r.height/2,r.width,r.height,[{opacity:0},{opacity:o,offset:.2},{opacity:o,offset:.75},{opacity:0}],ms);}
function title(l,text,ms,d){var r=l.getBoundingClientRect();put(l,'<div style="text-align:center;font:700 '+(r.width<500?18:28)+'px Georgia,serif;letter-spacing:4px;color:#fff8e6;text-shadow:0 0 10px #ffb400">'+text+'</div>',r.width/2,22,r.width,36,[{opacity:0,transform:"scale(1.5)"},{opacity:1,transform:"scale(1)",offset:.2},{opacity:1,offset:.8},{opacity:0}],ms,d);}

function impact(label,boss,id){var l=layer(0,1800);if(!l)return;var a=pos(l,boss),t=pos(l,id),s=t.w*1.1;
 if(/Judgement/.test(label)){clock(l,a,50,700);beam(l,a,t,250,16);clock(l,t,s,800,600);shards(l,t,950);}
 else if(/Pillarfall/.test(label)){[-1,0,1].forEach(function(k){beam(l,{x:t.x+k*24,y:t.y-170},t,120+(k+1)*110,14,B);});runes(l,t,s/2,900,300);shards(l,t,600,6);}
 else if(/Doom/.test(label)){clock(l,t,s*1.3,1000);crack(l,t,s*1.3,900,400);beam(l,{x:t.x,y:t.y-230},t,500,40);shards(l,t,850,12);}
 else if(/Reversal/.test(label)){clock(l,t,s,1100,200,B);crack(l,t,s,900,350);shards(l,t,500,12);sand(l,t,12,1,450,t.w);}}
function cast(msg,boss,ids){var rev=/REVERSAL/.test(msg),l=layer(0,rev?4400:2200);if(!l)return;var a=pos(l,boss),r=l.getBoundingClientRect(),mid={x:r.width/2,y:r.height/2};
 if(rev){var back=layer(1,4400),b=pos(back,boss),big=Math.min(r.width,r.height)*.95;
  dim(back,4200,.75);title(l,"REVERSAL",2600);
  put(back,WING,b.x,b.y,big,big*.8,[{opacity:0,transform:"scale(.1,.5)"},{opacity:1,transform:"scale(1)",offset:.3},{opacity:.9,offset:.8},{opacity:0,transform:"scale(1.2)"}],4000,200);
  [1,.72,.48].forEach(function(k,i){clock(back,b,big*k,3600-i*200,300+i*200,i%2?B:G);});
  sand(l,a,24,1,700,r.width*.7);runes(l,a,big*.3,2200,900);crack(l,{x:r.width*.2,y:mid.y},130,2200,1200);crack(l,{x:r.width*.8,y:mid.y},160,2100,1400);
  put(back,GLASS,b.x,b.y,big*.55,big*.7,[{opacity:0,transform:"scale(.4)"},{opacity:1,transform:"scale(1)",offset:.3},{opacity:1,transform:"rotate(0)",offset:.6},{opacity:1,transform:"rotate(180deg)",offset:.75},{opacity:0,transform:"rotate(180deg) scale(1.3)"}],2400,1500);
  [0,150,300].forEach(function(d,i){put(l,dial(i%2?B:I),a.x,a.y,100,100,[{opacity:0},{opacity:1,offset:.1},{opacity:0,transform:"scale("+r.width/45+")"}],900,2900+d);});
  ids.forEach(function(id){var t=pos(l,id);beam(l,a,t,2900,22);clock(l,t,t.w,1100,3150);shards(l,t,3350);});
  sand(l,mid,20,0,3300,r.width);return;}
 if(/Judgement/.test(msg)){clock(l,a,a.w,900);}
 else if(/Wings/.test(msg)){title(l,"Wings of Silence",1300);put(l,WING,a.x,a.y,a.w*3,a.w*2.4,spin(0,0,.2),1300);ids.forEach(function(id,i){var t=pos(l,id);beam(l,a,t,350+i*60,9,I);put(l,WING,t.x,t.y,t.w*1.3,t.w,[{opacity:0,transform:"scale(1.6)"},{opacity:1,transform:"scale(.6)",offset:.5},{opacity:0,transform:"scale(.3)"}],800,700);});}
 else if(/Pillarfall/.test(msg)){title(l,"Pillarfall",1300);runes(l,a,a.w,1200);D.querySelectorAll('#gaBattle [data-hs-pillar]:not([data-dead])').forEach(function(p){var q=pos(l,p.dataset.ahaId);beam(l,q,a,0,8,B);clock(l,q,q.w*.8,900,100);});}
 else if(/Column/.test(msg)){dim(l,1800,.35);title(l,"Column of Light",1600);put(l,GLASS,a.x,a.y,a.w,a.w*1.3,spin(0,180),1100);ids.forEach(function(id,i){var t=pos(l,id);runes(l,t,t.w/2,1200,300);beam(l,{x:t.x,y:-20},t,600+i*80,t.w*.45);clock(l,t,t.w,900,900+i*80,B);sand(l,t,8,0,900,t.w);});}
 else if(/marked for Doom/.test(msg)){title(l,"DOOM",1100);}}
function enter(boss){var l=layer(0,3600),k=layer(1,3600);if(!l)return;var a=pos(l,boss),s=a.w*3;
 dim(k,3200,.7);sand(l,{x:a.x,y:a.y+40},24,1,0,s);clock(k,a,s,3000,300);clock(k,a,s*.65,2800,600,B);runes(l,a,s*.4,1800,800);
 put(k,WING,a.x,a.y,s*1.2,s,spin(0,0,.1),2200,900);crack(l,a,a.w*1.8,1300,1300);
 put(l,dial(I),a.x,a.y,80,80,[{opacity:0},{opacity:1,offset:.1},{opacity:0,transform:"scale(8)"}],800,2200);
 title(l,"HOURGLASS SERAPH",1400,2100);var c=card(boss);if(c&&c.animate)c.animate([{opacity:0,filter:"brightness(4)"},{opacity:0,offset:.6},{opacity:1,filter:"brightness(1)"}],{duration:2600});}
function death(boss){var l=layer(0,2800);if(!l)return;var a=pos(l,boss),s=a.w*1.8;
 put(l,dial(G),a.x,a.y,s,s,[{opacity:1},{opacity:1,offset:.6},{opacity:0}],900);put(l,HAND,a.x,a.y,s,s,[{opacity:1,transform:"rotate(-90deg)"},{opacity:1,transform:"rotate(0)",offset:.4},{opacity:0,transform:"rotate(0)"}],1100);
 put(l,GLASS,a.x,a.y,a.w,a.w*1.3,[{opacity:1},{opacity:1,offset:.7},{opacity:0}],1200);crack(l,a,a.w*1.4,1100,300);shards(l,a,900,16);
 put(l,WING,a.x,a.y,s*1.5,s,[{opacity:0},{opacity:1,offset:.3},{opacity:0,transform:"translateY(-60px) scale(1.3)"}],1500,700);sand(l,a,24,0,1100,s);}
function pillarFx(id,dead){var l=layer(0,1800);if(!l)return;var p=pos(l,id);
 if(dead){crack(l,p,p.w*1.3,800);put(l,'<div style="width:100%;height:100%;border-radius:50%;background:radial-gradient(#fff,#9fdcff,transparent 70%)"></div>',p.x,p.y,50,50,[{opacity:1},{opacity:.3,offset:.2},{opacity:1,transform:"scale(1.4)",offset:.4},{opacity:0,transform:"scale(.1)"}],800);shards(l,p,600,10);return;}
 runes(l,{x:p.x,y:p.y+30},p.w*.55,1300);clock(l,{x:p.x,y:p.y+30},p.w,1400,0,B);beam(l,{x:p.x,y:p.y+50},{x:p.x,y:p.y-60},500,26,B);}

if(W.GA_VFX)W.GA_VFX.register(ID,{name:"SeraphVFX",ownUlt:true,types:["GAW_SKILL","DAMAGE_DEALT","EFFECT_BLOCKED"],run:function(ev){if(calm())return;ev.forEach(function(e){
 var msg=String(e.raw&&e.raw.message||""),ids=e.targetIds||[];
 if(e.eventType==="GAW_SKILL")cast(msg,e.actorId,ids);
 else if(e.eventType==="EFFECT_BLOCKED"){var l=layer(0,1200),id=ids[0]||e.actorId;if(l){var p=pos(l,id);clock(l,p,p.w,900,0,B);runes(l,p,p.w/2,900);}}
 else{var m=msg.match(/Judgement|Pillarfall|Doom|Reversal/);if(m)ids.forEach(function(t){impact(m[0],e.actorId,t);});}});}});
var V=W.CartVFX;if(V){var old=V.sync;V.sync=function(ch,el){old(ch,el);
 var box=el.closest&&el.closest("#gaBattle");if(!box)return;
 var boss=ch.characterId===ID,pil=/^boss\.fate-pillar/.test(ch.characterId);
 if(!boss&&!pil){if(box.querySelector('[data-hs-boss]:not([data-dead])'))el.toggleAttribute("data-hs-lock",/gaw_(judge|silence|burn|light|reversal)/.test(JSON.stringify(ch.effects||ch.statuses||[])));else el.removeAttribute("data-hs-lock");return;}
 el.setAttribute(boss?"data-hs-boss":"data-hs-pillar","");
 var first=!el.dataset.hsSeen;el.dataset.hsSeen=1;var key=(boss?"hsIn":"hsP"+ch.instanceId.replace(/\W/g,""));
 if(!box.dataset[key]&&!ch.defeated){box.dataset[key]=1;if(!calm())setTimeout(function(){boss?enter(ch.instanceId):pillarFx(ch.instanceId);},boss?60:1500);}
 var dk=key+"Dead";if(ch.defeated&&!box.dataset[dk]){box.dataset[dk]=1;if(!calm())boss?death(ch.instanceId):pillarFx(ch.instanceId,true);}
 if(boss&&!ch.defeated){var rv=Math.min(3,ch.metadata.gawR||0);if(rv>(+box.dataset.hsRv||0)&&!calm()){var l=layer(0,1500);if(l){var p=pos(l,ch.instanceId);for(var i=0;i<rv;i++)clock(l,p,p.w*(1+i*.35),1100,i*120,i%2?B:G);if(rv===3)title(l,"REVERSAL READY",1300);}}box.dataset.hsRv=rv;}};}
W.GA_SERAPH={cast:cast,impact:impact,enter:enter,death:death,pillar:pillarFx};
})(window,document);
