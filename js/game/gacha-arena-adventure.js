
/* ===== ADVENTURE MODE (all tuning lives in CFG) ===== */
(function(W){"use strict";var D=W.document,G=W.GachaArena;if(!G||!G.PvE)return;
var CFG={key:"GachaArena:Adventure",replays:2,replayCoinMult:0.1,
 coins:[300,400,500,650,1000,1200,1400,1600,1800,2500,2800,3100,3400,3800,5000,5500,6000,6500,7500,12000],
 credits:[5,7,9,11,18,16,18,20,22,33,28,30,33,35,50,45,50,55,60,100],
 bonus:{5:[500,5],10:[1000,10],15:[2000,15],20:[5000,25]},costs:[5,10,18,28,40,45,50,55,60,65,70,75,80,85,90,95,100,105,110,115],
 up:{atk:["Attack","+7% damage"],hp:["HP","+9% max HP"],critDmg:["Critical Damage","+12% crit damage"],critRate:["Critical Chance","+6% crit chance"],def:["Defense","-6% damage taken (-3% per level after Lv 5)"],heal:["Healing","+12% healing"],ls:["Lifesteal","heal 3% of damage dealt"],en:["Ultimate Energy","+10 starting energy, +2 per hit"]},
 /* name, icon, HP, ATK, abilities */
 foes:[["Slime","🟢",18000,600,""],["Goblin","👺",21600,720,""],["Skeleton","💀",25200,840,"armor"],["Orc Warrior","👹",30000,984,"berserk"],["Dark Mage","🧙",36000,1296,"ward burst"],
 ["Dark Knight","🛡️",37200,1104,"armor"],["Venom Spider","🕷️",39600,1128,"drain"],["Shadow Assassin","🥷",38400,1200,"critres burst"],["Ancient Golem","🗿",43200,1152,"armor ward"],["Demon Lord","😈",50400,1260,"burst phase drain"],
 ["Cursed Knight","⚔️",48000,1176,"armor enrage"],["Vampire Lord","🧛",49200,1188,"drain critres"],["Abyssal Beast","🐙",52800,1176,"berserk ward"],["Dragon Warden","🐲",54000,1200,"armor burst"],["Ancient Dragon","🐉",57600,1200,"ward burst phase enrage"],
 ["Void Reaper","☠️",55200,1248,"critres enrage"],["Fallen Angel","🪽",56400,1248,"drain ward burst"],["Chaos Overlord","🌀",60000,1248,"berserk armor enrage"],["Abyssal Emperor","👑",62400,1272,"critres drain burst phase"],["World Destroyer","🌋",57600,1188,"armor ward burst drain phase enrage"]]};
var TXT={armor:"Armored: non-critical hits deal 30% less",ward:"Ward: every 3rd hit on it deals 60% less",berserk:"Berserk: up to +50% damage as HP falls",drain:"Drain: heals from the damage it deals",burst:"Burst: every 4th hit deals +60%",critres:"Crit resistant: critical hits deal 30% less",phase:"Phase 2 below 50% HP: +25% damage, takes 15% less",enrage:"Enrage: +2% damage per hit it lands (max +60%)"};
var BOSS={5:"Mini Boss",10:"Boss",15:"Elite Boss",20:"Final Boss"};
function num(v,max){v=Math.floor(Number(v));return v>0?Math.min(v,max):0;}
function load(){var r={};try{r=JSON.parse(localStorage.getItem(CFG.key))||{};}catch(e){}
 var d={cleared:num(r.cleared,20),credits:num(r.credits,1e6),earned:num(r.earned,1e9),up:{},day:num(r.day,1e7),used:num(r.used,CFG.replays),team:Array.isArray(r.team)?r.team.filter(function(i){return G.CharacterDB.has(i);}).slice(0,4):[]};
 for(var k in CFG.up)d.up[k]=num(r.up&&r.up[k],CFG.costs.length);
 var today=Math.floor(Date.now()/864e5);if(today>d.day){d.day=today;d.used=0;} /* 00:00 UTC */
 return d;}
function save(d){try{localStorage.setItem(CFG.key,JSON.stringify(d));return true;}catch(e){return false;}}
function foe(n){var f=CFG.foes[n-1],id="adv.foe"+n,boss=!!BOSS[n];
 function sk(s,name,type,tt,mult,x){return Object.assign({id:id+"."+s,name:name,type:type,targetType:tt,spCost:0,description:name,effects:[{id:"dmg",type:"damage",value:mult,target:tt}]},x||{});}
 var skills=[sk("basic","Strike","basic","single_enemy",1)];
 if(boss||n>10)skills.push(sk("skill","Cataclysm","skill","all_enemies",boss?0.7:0.55,{cooldown:3}));
 return{id:id,name:f[0],gameId:"original",rarity:boss?5:4,element:"physical",primaryRole:"main_dps",description:f[4].split(" ").map(function(a){return TXT[a]||"";}).join(". "),
  baseStats:{hp:f[2],atk:f[3],def:90+n*2,spd:96+n,critRate:5,critDmg:50,critRateCap:100},energy:{start:0,max:100,ultCost:100},uniqueMechanics:[],skills:skills};}
var DB=G.CharacterDB,db=Object.assign({},DB,{get:function(id){var m=/^adv\.foe(\d+)$/.exec(id);return m?foe(+m[1]):DB.get(id);},has:function(id){return /^adv\.foe\d+$/.test(id)||DB.has(id);}});
/* Battle hooks: keyed by this battle only, so nothing leaks into other modes. */
function boost(n,u){return function(b){var has={},hits=0,taken=0,busy=false;CFG.foes[n-1][4].split(" ").forEach(function(a){has[a]=1;});
 (W.gaBoost||(W.gaBoost=new WeakMap())).set(b,{dmg:0,def:0,heal:u.heal*0.12});
 b.getCharacters().forEach(function(c){if(c.teamId!=="A")return;var id=c.instanceId,h=Math.round(c.maxHP*(1+u.hp*0.09));
  b.setResourceMax(id,"hp",h);b.setResource(id,"hp",h);
  b.setCurrentStat(id,"critRate",Math.min(c.baseStats.critRateCap||100,c.currentStats.critRate+u.critRate*6));
  b.setCurrentStat(id,"critDmg",c.currentStats.critDmg+u.critDmg*12);
  if(u.en)b.setResource(id,"energy",Math.min(c.maxEnergy,c.currentEnergy+u.en*10));});
 function heal(id,v){var c=b.getCharacter(id);if(c&&!c.defeated&&v>=1)b.setResource(id,"hp",Math.min(c.maxHP,c.currentHP+Math.round(v)));}
 (W.gaAdv||(W.gaAdv=new WeakMap())).set(b,function(src,cur,dmg,meta){
  if(src.teamId===cur.teamId)return dmg;var m=1,hp;
  if(src.teamId==="A"){hp=cur.currentHP/cur.maxHP;m=1+u.atk*0.07;
   if(has.armor&&!meta.isCrit)m*=0.7;if(has.critres&&meta.isCrit)m*=0.7;
   if(has.ward&&++taken%3===0)m*=0.4;if(has.phase&&hp<0.5)m*=0.85;
   dmg=Math.round(dmg*m);
   if(u.ls)heal(src.instanceId,dmg*u.ls*0.03);
   if(u.en){var c=b.getCharacter(src.instanceId);if(c)b.setResource(c.instanceId,"energy",Math.min(c.maxEnergy,c.currentEnergy+u.en*2));}
  }else{hp=src.currentHP/src.maxHP;hits++;
   if(has.berserk)m*=1+0.5*(1-hp);if(has.burst&&hits%4===0)m*=1.6;if(has.phase&&hp<0.5)m*=1.25;if(has.enrage)m*=1+Math.min(0.6,hits*0.02);
   dmg=Math.round(dmg*m*(1-Math.min(u.def,5)*0.06-Math.max(0,u.def-5)*0.03));
   if(has.drain)heal(src.instanceId,dmg*0.5);}
  return dmg;});};}
function options(n,team,u){return{characterDB:db,boost:boost(n,u),encounter:{id:"adv-"+n,name:"Adventure "+n+": "+CFG.foes[n-1][0],difficulty:"Hard",playerTeam:team.slice(),enemyTeam:["adv.foe"+n]}};}
/* Called once per finished battle (BattleUI caches the answer). */
function settle(n,won){var d=load();if(!won)return["Defeat. No rewards, and no replay attempt used."];
 var first=n===d.cleared+1,replay=n<=d.cleared;if(!first&&!replay)return["This level is locked."];
 if(replay&&d.used>=CFG.replays)return["No daily replays left. No reward."];
 var coins=Math.round(CFG.coins[n-1]*(replay?CFG.replayCoinMult:1)),cr=CFG.credits[n-1],bc=0,bu=0;
 if(first){d.cleared=n;if(CFG.bonus[n]){bc=CFG.bonus[n][0];bu=CFG.bonus[n][1];}}else d.used++;
 d.credits+=cr+bu;d.earned+=coins+bc;
 if(!save(d))return["Progress could not be saved, so no reward was given."];
 G.PvE.adjust(coins+bc);
 var out=["+"+coins+" Arena Coins · +"+cr+" Upgrade Credits"];if(bc)out.push("First-clear bonus: +"+bc+" Coins · +"+bu+" Credits");
 out.push(replay?"Daily Replays left: "+(CFG.replays-d.used)+"/"+CFG.replays:n<20?"Level "+(n+1)+" unlocked!":"Adventure complete!");return out;}
function buy(k){if(W.GASync&&!W.GASync.guard())return "";var d=load(),l=d.up[k],c=CFG.costs[l];if(c===undefined)return"Already at max level.";if(d.credits<c)return"Not enough Upgrade Credits: need "+c+", you have "+d.credits+".";
 d.credits-=c;d.up[k]++;return save(d)?CFG.up[k][0]+" upgraded to level "+d.up[k]+".":"Could not save the purchase.";}
function canPlay(n,d){return n>=1&&n<=d.cleared+1&&n<=20&&(n>d.cleared||d.used<CFG.replays);}
/* ---- UI (reuses the PvE screen styles) ---- */
var box=null,sel=0,msg="";
function el(t,c,p,x){var e=D.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;if(p)p.appendChild(e);return e;}
function btn(p,c,x,f){var b=el("button",c,p,x);b.type="button";b.onclick=f;return b;}
function close(){mapY=null;if(!box)return;box.remove();box=null;var n=D.getElementById("navRoot");if(n)n.removeAttribute("inert");}
function open(){if(box||G.BattleUI.isOpen())return;box=el("div","",D.body);box.id="gaPve";box.setAttribute("data-nv-keep","");box.setAttribute("data-noi18n","");box.onkeydown=function(e){e.stopPropagation();if(e.key==="Escape")close();};
 var n=D.getElementById("navRoot");if(n)n.setAttribute("inert","");sel=Math.min(20,load().cleared+1);render();}
function play(n){var d=load();if(!canPlay(n,d)||d.team.length!==4||G.BattleUI.isOpen())return;close();
 var o=options(n,d.team,d.up);o.resultView=function(c){var p=el("div","pr-box");settle(n,c.winner()==="A").forEach(function(t){el("p","pr-note",p,t);});return p;};
 o.onRetry=function(){open();sel=n;render();};G.BattleUI.open(o);}
function T(e,v){return localStorage.getItem("ayc_lang")==="en"?e:v;}
var ZN=[["Ancient Stone Dungeon","Hầm Đá Cổ"],["Cursed Catacombs","Hầm Mộ Nguyền Rủa"],["Abyssal Sanctuary","Thánh Điện Vực Sâu"],["World Destroyer's Domain","Lãnh Địa Kẻ Hủy Diệt"]];
var PAS={armor:["🛡️","Giáp: đòn không chí mạng gây ít hơn 30%"],ward:["🔯","Kết giới: mỗi đòn thứ 3 lên nó gây ít hơn 60%"],berserk:["🩸","Cuồng nộ: HP càng thấp, sát thương tăng tới 50%"],drain:["🦇","Hút máu: hồi HP theo sát thương gây ra"],burst:["💥","Bộc phá: mỗi đòn thứ 4 gây thêm 60%"],critres:["💠","Kháng chí mạng: đòn chí mạng gây ít hơn 30%"],phase:["🌗","Giai đoạn 2 dưới 50% HP: +25% sát thương, nhận ít hơn 15%"],enrage:["🔥","Phẫn nộ: +2% sát thương mỗi đòn trúng (tối đa 60%)"]};
var q="",mapY=null;
function diff(n){return[T("Very Easy","Rất dễ"),T("Easy","Dễ"),T("Medium","Vừa"),T("Hard","Khó"),T("Very Hard","Rất khó"),T("Extreme","Cực hạn")][n<2?0:n<4?1:n<8?2:n<13?3:n<18?4:5];}
function shop(){var keep=sel;function back(){open();sel=keep;render();}
 var A=W.gaAccount;close();if(A&&A.official())W.GachaShop.open("adv",back);else if(A)A.open();}
function shopView(p,again){var d=load();el("p","",p,"⬢ "+d.credits+" Upgrade Credits · "+T("Adventure Mode only","Chỉ áp dụng cho Adventure"));el("p","",p,msg).setAttribute("role","status");var g=el("div","g",p);
 Object.keys(CFG.up).forEach(function(k){var l=d.up[k],max=l>=CFG.costs.length,c=el("div","i",g);el("b","",c,CFG.up[k][0]+" · Lv "+l+"/"+CFG.costs.length);el("p","",c,max?"MAX":CFG.up[k][1]);if(!max)btn(c,"",T("Buy","Mua")+" · "+CFG.costs[l]+" credits",function(){msg=buy(k);again();});});}
function render(){var d=load(),y=box.scrollTop,old=box.querySelector(".ad-map"),ry=(box.querySelector(".ad-roster")||{}).scrollTop||0;if(old)mapY=old.scrollTop;
 box.textContent="";box.className="adv-d";var w=el("div","pv-wrap",box);btn(w,"pv-back","← "+T("Back","Quay lại"),close);
 el("h2","ad-title",w,"Adventure Mode");var st=el("div","ad-stats",w);
 ["◆ "+G.PvE.progress().coins+" Arena Coins","⬢ "+d.credits+" Upgrade Credits","↻ Daily Replays "+(CFG.replays-d.used)+"/"+CFG.replays+" (00:00 UTC)","✔ "+d.cleared+"/20"].forEach(function(t){el("span","",st,t);});
 btn(st,"",T("⚒ Upgrade Shop","⚒ Shop nâng cấp"),shop);
 var cols=el("div","ad-cols",w),map=el("div","ad-map",cols),side=el("div","",cols),cur=null,path;
 CFG.foes.forEach(function(f,i){var n=i+1,z=i/5|0,lock=n>d.cleared+1,done=n<=d.cleared;
  if(i%5===0){path=el("section","z z"+z,map);el("h3","",path,T(ZN[z][0],ZN[z][1]));}
  var b=btn(path,"nd p"+(i%5)+(lock?" lock":done?" done":" now")+(BOSS[n]?" boss b"+n:""),null,function(){sel=n;render();});b.disabled=lock;b.setAttribute("aria-pressed",sel===n);
  el("span","ic",b,lock?"🔒":f[1]);var tx=el("span","tx",b);el("b","",tx,n+". "+f[0]);el("small","",tx,(BOSS[n]?"★ "+BOSS[n]+" · ":"")+(lock?T("Sealed","Phong ấn"):done?"✔ "+T("Conquered","Đã chinh phục"):T("Current","Hiện tại")));if(sel===n)cur=b;});
 var f=CFG.foes[sel-1],fd=foe(sel),done=sel<=d.cleared,info=el("div","ad-panel"+(BOSS[sel]?" bp b"+sel:""),side);
 el("small","",info,(BOSS[sel]?BOSS[sel]+" · ":"")+"Level "+sel+" · "+diff(sel));el("h3","",info,f[1]+" "+f[0]);
 var g=el("div","ad-grid",info);[["HP",f[2]],["ATK",f[3]],["DEF",fd.baseStats.def],["Crit","5%"]].forEach(function(a){var c=el("span","",g,a[0]);el("b","",c,a[1]);});
 el("h4","",info,T("Combat traits","Đặc tính chiến đấu"));f[4].split(" ").forEach(function(a){if(a)el("p","",info,PAS[a][0]+" "+T(TXT[a],PAS[a][1]));});
 if(fd.skills[1])el("p","",info,"☄️ Cataclysm: "+T("hits your whole team (cooldown 3)","đánh cả đội (hồi 3 lượt)"));if(!f[4]&&!fd.skills[1])el("p","",info,T("None","Không có"));
 el("h4","",info,T("Rewards","Phần thưởng"));el("p","",info,"◆ "+Math.round(CFG.coins[sel-1]*(done?CFG.replayCoinMult:1))+" Arena Coins · ⬢ "+CFG.credits[sel-1]+" Upgrade Credits");
 if(CFG.bonus[sel])el("p","",info,"🎁 First Clear Bonus: ◆ "+CFG.bonus[sel][0]+" · ⬢ "+CFG.bonus[sel][1]+(done?" ("+T("claimed","đã nhận")+")":""));
 el("p","",info,done?"✔ "+T("Completed","Đã hoàn thành"):"○ "+T("Not completed","Chưa hoàn thành"));
 function tog(id){var x=load(),i=x.team.indexOf(id);if(i>=0)x.team.splice(i,1);else if(x.team.length<4)x.team.push(id);save(x);render();}
 function face(p,id){var a=el("span","pv-art",p,DB.get(id).name.slice(0,2));if(G.Images)G.Images.mount(a,id,"portrait");}
 function meta(c){return[c.element,String(c.primaryRole||"").replace(/_/g," ")].filter(Boolean).join(" · ");}
 el("h3","",side,T("Your team","Đội hình")+" "+d.team.length+"/4");var sl=el("div","ad-slots",side);
 for(var s=0;s<4;s++)(function(id){var b=btn(sl,id?"on":"",null,function(){if(id)tog(id);});if(!id){b.disabled=true;el("span","plus",b,"+");return;}var c=DB.get(id);face(b,id);el("b","",b,c.name);el("small","",b,meta(c));el("small","",b,"✕ "+T("Remove","Gỡ"));})(d.team[s]);
 var inp=el("input","",side);inp.type="search";inp.placeholder=T("Search character…","Tìm nhân vật…");inp.value=q;var ro=el("div","ad-roster",side);
 DB.getAll().forEach(function(c){var on=d.team.indexOf(c.id)>=0,b=btn(ro,"",null,function(){tog(c.id);});face(b,c.id);el("b","",b,c.name);el("small","",b,meta(c));b.setAttribute("aria-pressed",on);b.disabled=!on&&d.team.length>=4;b.hidden=c.name.toLowerCase().indexOf(q.toLowerCase())<0;});
 inp.oninput=function(){q=inp.value;DB.getAll().forEach(function(c,i){ro.children[i].hidden=c.name.toLowerCase().indexOf(q.toLowerCase())<0;});};
 var go=btn(side,"pv-go",d.team.length<4?T("Pick 4 characters","Chọn đủ 4 nhân vật"):!canPlay(sel,d)?T("No replays left today","Hết lượt đánh lại hôm nay"):"⚔ Enter Dungeon · Level "+sel+(done?" (Replay)":""),function(){play(sel);});go.disabled=d.team.length<4||!canPlay(sel,d);
 box.scrollTop=y;ro.scrollTop=ry;if(mapY===null&&cur)map.scrollTop+=cur.getBoundingClientRect().top-map.getBoundingClientRect().top-80;else map.scrollTop=mapY;}
el("style","",D.head,"#gaPve.adv-d{background:repeating-linear-gradient(0deg,#0000 0 39px,#0007 39px 41px),repeating-linear-gradient(90deg,#0000 0 79px,#0005 79px 81px),radial-gradient(circle at 50% 0,#3b2358,#121015 65%);color:#eee6d6;font-family:Georgia,serif}#gaPve.adv-d .pv-wrap{max-width:1000px}#gaPve.adv-d button,#gaPve.adv-d input{font:inherit;color:#eee6d6;background:linear-gradient(#34303a,#19171d);border:2px solid #8a6a32;border-radius:6px;min-height:44px;box-shadow:inset 0 0 0 1px #000,0 3px 8px #0008}#gaPve.adv-d button:enabled:hover{filter:brightness(1.25)}#gaPve.adv-d button:enabled:active{transform:translateY(2px)}#gaPve.adv-d button:disabled{opacity:.5}#gaPve .ad-title{color:#e9c46a;text-align:center;letter-spacing:2px;text-shadow:0 0 14px #9b5cff}#gaPve .ad-stats{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;align-items:center}#gaPve .ad-stats span{border:1px solid #8a6a32;background:#0008;padding:6px 10px}#gaPve .ad-cols{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:12px}#gaPve .ad-cols>*{min-width:0}#gaPve .ad-map{max-height:75vh;overflow:auto;border:3px double #8a6a32;border-radius:8px}#gaPve .z{padding:10px;display:flex;flex-direction:column;--c:#9b978c;background:linear-gradient(#35332fdd,#1b1a18dd)}#gaPve .z1{--c:#78c69a;background:linear-gradient(#19281f,#101512)}#gaPve .z2{--c:#9b7cff;background:linear-gradient(#1d163b,#0b0a1c)}#gaPve .z3{--c:#ff4f8b;background:linear-gradient(#34101f,#150710)}#gaPve .z h3{color:var(--c);text-align:center;border-bottom:1px solid var(--c);padding-bottom:6px}#gaPve.adv-d .nd{position:relative;display:flex;gap:10px;align-items:center;text-align:left;width:74%;margin:10px 0;border-color:var(--c)}#gaPve .nd.p1,#gaPve .nd.p3{align-self:center}#gaPve .nd.p2{align-self:flex-end}#gaPve .nd:after{content:\"\";position:absolute;left:50%;top:100%;height:20px;border-left:4px dotted #555}#gaPve .nd.done:after{border-color:#ffd36a;filter:drop-shadow(0 0 5px #ffb52e)}#gaPve .nd.p4:after{display:none}#gaPve .ic{font-size:30px;flex:none}#gaPve .tx{display:flex;flex-direction:column;min-width:0}#gaPve.adv-d .lock{filter:grayscale(1);background:repeating-linear-gradient(90deg,#0000 0 14px,#777 14px 17px),#111}#gaPve .lock .tx{background:#111d}#gaPve.adv-d .now:before{content:\"\";position:absolute;inset:-6px;border:2px solid #c79bff;border-radius:9px;box-shadow:0 0 14px #9b5cff;animation:adP 1.6s ease-in-out infinite;pointer-events:none}#gaPve.adv-d [aria-pressed=true]{outline:3px solid #ffd36a;outline-offset:2px;box-shadow:0 0 16px #ffd36a88}#gaPve.adv-d .boss{width:90%;min-height:84px;border-width:4px;align-self:center}#gaPve .boss .ic{font-size:44px;z-index:1}#gaPve .boss .tx{z-index:1}#gaPve.adv-d .b5{border-color:#b377ff;background:#24113f}#gaPve .b5 .ic{border:3px dashed #c79bff;border-radius:50%;padding:4px}#gaPve .b5 .tx:before{content:\"\u16b1 \u16df \u16a6 \u16c9\";color:#c79bff;animation:adP 2s infinite}#gaPve.adv-d .b10{border-style:ridge;border-color:#d92b1c;background:radial-gradient(ellipse at 20% 120%,#ff6a00aa,#0000 55%),radial-gradient(ellipse at 80% 120%,#d0140faa,#0000 60%),#180605}#gaPve .b10 .ic{animation:adF .7s ease-in-out infinite alternate}#gaPve.adv-d .b15{border-style:double;border-width:7px;border-color:#d8ac45;background:radial-gradient(circle at 50% 0,#0000 9px,#c9982f66 10px 11px,#0000 12px) 0 0/22px 14px,#2b2008}#gaPve .b15 .ic{filter:drop-shadow(0 0 10px #ffd36a);animation:adF 2.4s ease-in-out infinite alternate}#gaPve.adv-d .b20{border-color:#ff2f7d;background:radial-gradient(circle at 14% 50%,#8d2cff,#3a0618 45%,#100208)}#gaPve .b20 .ic{position:relative}#gaPve .b20 .ic:after{content:\"\";position:absolute;inset:0;border:3px solid #ff3b6b;border-radius:50%;animation:adW 1.8s ease-out infinite}#gaPve.adv-d .lock.boss{filter:grayscale(.55) brightness(.65)}#gaPve .ad-panel{border:4px double #c9a14a;background:linear-gradient(#2b251d,#151216);padding:12px;border-radius:4px}#gaPve .ad-panel h4{margin:10px 0 4px;color:#e9c46a;border-bottom:1px solid #8a6a32}#gaPve .ad-panel p{margin:4px 0}#gaPve .bp.b5{border-color:#b377ff}#gaPve .bp.b10{border-color:#e0321f}#gaPve .bp.b20{border-color:#ff2f7d}#gaPve .ad-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;text-align:center}#gaPve .ad-grid b{display:block;color:#ffd36a}#gaPve .ad-slots,#gaPve .ad-roster{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}#gaPve .ad-roster{max-height:250px;overflow:auto;padding:5px;margin-top:6px}#gaPve.adv-d .ad-slots button,#gaPve.adv-d .ad-roster button{display:flex;flex-direction:column;align-items:center;padding:5px 2px;min-width:0;overflow-wrap:anywhere;font-size:12px}#gaPve .ad-roster button[hidden]{display:none!important}#gaPve.adv-d .ad-slots .on{border-color:#c79bff;box-shadow:0 0 12px #9b5cff}#gaPve .plus{font-size:30px;line-height:80px;color:#c79bff}#gaPve small{font-size:11px}#gaPve .pv-art{display:grid;place-items:center;width:100%;max-width:64px;aspect-ratio:1;overflow:hidden;background:#251a48}#gaPve .pv-art img{width:100%;height:100%;object-fit:cover}#gaPve.adv-d input{width:100%;box-sizing:border-box;margin-top:8px;padding:8px;font-size:16px}#gaPve.adv-d .pv-go{width:100%;position:sticky;bottom:8px;margin-top:10px;min-height:60px;font-size:18px;font-weight:bold;background:linear-gradient(#5a2d91,#24103f);border:4px double #ffd36a;box-shadow:0 0 18px #9b5cff}@keyframes adP{50%{opacity:.35}}@keyframes adF{to{transform:translateY(-4px) scale(1.08)}}@keyframes adW{from{opacity:1}to{transform:scale(2);opacity:0}}@media(max-width:700px){#gaPve .ad-cols{grid-template-columns:1fr}#gaPve .ad-map{max-height:52vh}#gaPve .ad-slots,#gaPve .ad-roster{gap:4px}}@media(prefers-reduced-motion:reduce){#gaPve.adv-d *,#gaPve.adv-d *:before,#gaPve.adv-d *:after{animation:none!important}}");
var hub=D.querySelector("#nvGachaHub .ga-play");if(hub)btn(hub.parentNode,"ga-pvp ga-adv","Adventure Mode",open);
var lb=D.getElementById("langBtn");if(lb)lb.addEventListener("click",function(){setTimeout(function(){if(box)render();},0);});
W.addEventListener("ga-sync",function(){if(box)render();});
W.GAAdventure={shopView:shopView,cfg:CFG,open:open,load:load,save:save,buy:buy,settle:settle,canPlay:canPlay,options:options};
})(window);
