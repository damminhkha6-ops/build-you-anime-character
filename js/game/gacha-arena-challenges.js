
(function(){"use strict";
var W=window,D=document,G=W.GachaArena;
/* Damage counter: total per action (like Honkai: Star Rail) + running total per character */
var st=new WeakMap();
W.gaHud=function(c,box,cards){
  var h=st.get(c); if(!h){h={seq:0,by:{},act:0,who:"",key:""};st.set(c,h);}
  if(!h.q)h.q=[];
  c.battle.getLog().forEach(function(e){
    if(e.sequenceNumber<=h.seq)return; h.seq=e.sequenceNumber;
    if(e.eventType==="TURN_STARTED"){h.q.push({reset:true});return;}
    if(e.eventType!=="DAMAGE_DEALT")return;
    var id=e.sourceInstanceId,n=(e.data&&e.data.damage)||0; if(!id||!n)return;
    var src=c.battle.getCharacter(id); if(!src)return;
    h.q.push({id:id,n:n,who:src.characterName,to:(e.targetInstanceIds||[])[0]});
  });
  function count(x){
    if(x.reset){h.act=0;h.who="";return;}
    h.by[x.id]=(h.by[x.id]||0)+x.n;
    h.act+=x.n;
  }
  function paint(){
    var t=box.querySelector(".ga-total"); if(!t){t=D.createElement("div");t.className="ga-total";box.appendChild(t);}
    t.hidden=!h.act; var key="turn|"+h.act; if(t.dataset.v!==key){t.dataset.v=key; t.classList.remove("pop"); void t.offsetWidth; t.classList.add("pop"); t.innerHTML=""; t.append("Turn · Total DMG"); var b=D.createElement("b");b.textContent=h.act.toLocaleString("en-US");t.append(b);}
    Object.keys(cards).forEach(function(id){var d=cards[id].card.querySelector(".ga-dmg");if(d)d.textContent="DMG "+(h.by[id]||0).toLocaleString("en-US");});
  }
  /* called by the VFX layer at the moment a damage number appears */
  W.gaHit=function(hit){
    var at=-1,i,x;
    for(i=0;i<h.q.length;i++){x=h.q[i];if(x.reset||x.to!==hit.targetId)continue;if(at<0)at=i;if(x.n===hit.damage){at=i;break;}}
    if(at<0)return;
    h.q.splice(0,at+1).forEach(count); paint();
  };
  if(!c.view.animating)h.q.splice(0).forEach(count);
  while(h.q.length&&h.q[0].reset)count(h.q.shift()); /* hide the last total as soon as a new turn starts */
  Object.keys(cards).forEach(function(id){
    var card=cards[id].card,d=card.querySelector(".ga-dmg"),ch=c.battle.getCharacter(id);
    if(!d){d=D.createElement("span");d.className="ga-dmg";card.appendChild(d);}
    card.classList.toggle("charging",!!ch.metadata.dumC);
  });
  paint();
};
if(!G||!G.PvE||!G.BattleUI)return;
var DB=G.CharacterDB,REWARD={daily:500,weekly:2500},DMG_COINS=1500,KILL_COINS=1000,TICKETS=3,TKEY="GachaArena:weekly",H7=252e5,DAY=864e5;
var TEAMS=[ /* Monday → Sunday */
["wuwa.changli","wuwa.lupa","wuwa.brant","wuwa.verina"],
["wuwa.jinhsi","hsr.sunday","wuwa.zhezhi","wuwa.verina"],
["hsr.jing-yuan","hsr.sunday","hsr.sparkle","wuwa.verina"],
["hsr.castorice","hsr.hyacine","hsr.evernight","hsr.sparkle"],
["hsr.hiyuki","hsr.lucilla","hsr.suisui","wuwa.verina"],
["jjk.megumi","hsr.kafka","hsr.hysilens","wuwa.verina"],
["wuwa.zani","wuwa.phoebe","wuwa.verina","wuwa.shorekeeper"]];
function sk(id,name,type,tt,d,fx,x){return Object.assign({id:"dummy."+id,name:name,type:type,targetType:tt,spCost:0,description:d,effects:fx},x||{});}
function dmg(v){return{id:"dmg",type:"damage",value:v,target:"single_enemy"};}
var BOSSES=[ /* add more bosses here; they rotate weekly */
{id:"boss.ultimate-dummy",name:"Ultimate Dummy",gameId:"original",rarity:5,element:"physical",primaryRole:"main_dps",
 description:"A training dummy designed to test the limits of even the strongest characters.",
 baseStats:{hp:15000,atk:800,def:100,spd:90,critRate:5,critDmg:50,critRateCap:100},energy:{start:0,max:100,ultCost:100},uniqueMechanics:[],
 skills:[sk("basic","Dummy Strike","basic","single_enemy","200% ATK to one target. +20 Energy.",[dmg(2)]),
  sk("skill","Shockwave","skill","single_enemy","200% ATK to one target, 100% ATK to adjacent targets. +40 Energy. Cooldown 3 turns.",[dmg(2),{id:"en",type:"energy_mod",value:10,target:"self"}],{cooldown:3}),
  sk("ult","Ultimate Impact","ultimate","self","First turn: charges, no damage. Next turn: 300% ATK to all enemies and DMG -15% for 2 turns.",[{id:"mark",type:"buff",value:0.001,duration:1,target:"self",config:{kind:"healing_received",effectId:"dum_cast"}}])]}];
function minion(id,name,hp,spd,desc,power){return{id:id,name:name,gameId:"original",rarity:4,element:"physical",primaryRole:"main_dps",description:desc,
 baseStats:{hp:hp,atk:500,def:100,spd:spd,critRate:5,critDmg:50,critRateCap:100},energy:{start:0,max:100,ultCost:100},uniqueMechanics:[],
 skills:[sk("gaw-minion-"+id.slice(5),"Lash","basic","single_enemy",desc,[dmg(power)])]};}
function raid(id,name,el_,hp,desc,adds,moves){var b={id:id,name:name,gameId:"original",rarity:5,element:el_,primaryRole:"main_dps",description:desc,adds:adds,moves:moves,
 baseStats:{hp:hp,atk:800,def:100,spd:100,critRate:5,critDmg:50,critRateCap:100},energy:{start:0,max:100,ultCost:100},uniqueMechanics:[],
 skills:[sk("basic","Onslaught","basic","single_enemy","Attacks one target and uses the next move in its rotation.",[dmg(1)])]};
 b.skills[0].id="gaw."+id.slice(5);return b;}
BOSSES.push(raid("boss.tarpit-leviathan","Tarpit Leviathan","physical",30000,"A mountain of living tar that feeds through its oozes.",["boss.ooze-a","boss.ooze-b","boss.ooze-c"],[
 ["Cold Hide (passive)","Immune to debuffs except damage over time. Takes 40% less damage while any ooze is alive."],
 ["Ooze Link (passive)","The boss also loses HP equal to 80% of damage dealt to its oozes, plus 5000 HP when an ooze dies. A defeated ooze is summoned back on the boss’s next turn. Stunning or freezing an ooze makes it take 6% more damage (max 5 stacks)."],
 ["Rotation","Tar Claws (hits everyone) → Sludge Volley (poison + slow) → Sticky Venom (stuns 2) → Devour (highest max HP: 24% max HP + stun) → Miasma Breath (team damage, rot, -30% healing)."]]));
BOSSES.push(raid("boss.hourglass-seraph","Hourglass Seraph","light",26000,"A faceless judge of time, guarded by three fate pillars.",["boss.fate-pillar","boss.fate-pillar-b","boss.fate-pillar-c"],[
 ["Reversal (passive)","Immune to all debuffs. Each blocked debuff (not damage over time) adds a stack and 15% damage resistance. At 3 stacks its next attack hits everyone for 40% max HP and stuns them."],
 ["Cracked Halo (passive)","Takes 45% more damage."],
 ["Fate Pillars","Each breaks after 6 hits. Standing pillars make Pillarfall deal 4.8% max HP each to your team."],
 ["Rotation","Judgement → Wings of Silence → Pillarfall + Doom mark → Column of Light. Doom hits the marked ally for 80% max HP on the boss's next attack: a shield can save them."]]));
var MINIONS={};
var BOSS_HP=35000,ACTIONS=6,HPKEY="GachaArena:bossDamage";
BOSSES.forEach(function(b){b.baseStats.hp=b.id==="boss.tarpit-leviathan"?BOSS_HP:BOSS_HP-10000;});
var TIPS={
 "boss.ultimate-dummy":{ids:["wuwa.jinhsi","hsr.sunday","wuwa.zhezhi","wuwa.verina"],why:"One target only, so power up Jinhsi as your main attacker. Sunday and Zhezhi support her; Verina keeps everyone alive."},
 "boss.tarpit-leviathan":{ids:["wuwa.changli","wuwa.lupa","wuwa.brant","wuwa.verina"],why:"Hit everything at once: clearing the oozes removes the boss’s 40% damage reduction."},
 "boss.hourglass-seraph":{ids:["hsr.jing-yuan","hsr.sunday","hsr.aventurine","wuwa.verina"],why:"Extra hits break the pillars, Aventurine’s shields can save the Doom target, and the team does not rely on debuffs."}};
/* damage already dealt to each boss this week */
var dmgMem=null;
function carried(n,id){var v=dmgMem;try{v=JSON.parse(localStorage.getItem(HPKEY))||dmgMem;}catch(e){}return v&&v.n===n?Math.max(0,Math.min(BOSS_HP-1,Math.floor(v.d[id])||0)):0;}
function carry(n,id,total){var d={};d[id]=total;dmgMem={n:n,d:d};try{localStorage.setItem(HPKEY,JSON.stringify(dmgMem));}catch(e){}}
["a","b","c"].forEach(function(x){MINIONS["boss.ooze-"+x]=minion("boss.ooze-"+x,"Tar Ooze "+x.toUpperCase(),4000,75,"A small attack that splashes tar.",0.35);});
["","-b","-c"].forEach(function(x){MINIONS["boss.fate-pillar"+x]=minion("boss.fate-pillar"+x,"Fate Pillar",600,60,"A faint pulse of light.",0.1);});
function boss(id){return BOSSES.filter(function(b){return b.id===id;})[0]||MINIONS[id];}
var db=Object.assign({},DB,{get:function(id){var b=boss(id);return b?JSON.parse(JSON.stringify(b)):DB.get(id);},has:function(id){return !!boss(id)||DB.has(id);}});
function period(kind){
  var local=Date.now()+H7,day=Math.floor(local/DAY),week=Math.floor((day+3)/7);
  return kind==="daily"?{n:day,i:(day+3)%7,end:(day+1)*DAY-local}:{n:week,i:week%BOSSES.length,end:((week+1)*7-3)*DAY-local};
}
function left(ms){var s=Math.ceil(ms/1000),d=Math.floor(s/86400),p=function(n){return String(n).padStart(2,"0");};return(d?d+"d ":"")+p(Math.floor(s/3600)%24)+":"+p(Math.floor(s/60)%60)+":"+p(s%60);}
var box=null,tab="daily",team=[],shown=0,timer=0,pick=null;
function el(tag,cls,par,text){var n=D.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;if(par)par.appendChild(n);return n;}
function fig(par,id){var f=el("figure","",par),a=el("span","",f,DB.get(id).name.slice(0,2));if(G.Images)G.Images.mount(a,id,"portrait");el("figcaption","",f,DB.get(id).name);}
function close(){clearInterval(timer);if(box)box.remove();box=null;}
function claimed(kind,n){return(G.PvE.progress().claim||{})[kind]>=n;}
function isClaimed(kind,n){try{return claimed(kind,n);}catch(e){return false;}}
function used(n){var v=mem;try{v=JSON.parse(localStorage.getItem(TKEY))||mem;}catch(e){}return v&&v.n===n?Math.max(0,Math.min(TICKETS,Math.floor(v.used)||0)):0;}
var mem=null;
function spend(n){mem={n:n,used:used(n)+1};try{localStorage.setItem(TKEY,JSON.stringify(mem));}catch(e){}}
function start(kind,practice){
  var p=period(kind),wb=kind==="weekly"?BOSSES[practice&&pick!=null?pick:p.i]:null,real=!!wb&&!practice,before=0,mine=team.slice(),enemy=kind==="daily"?TEAMS[p.i].slice():[wb.id].concat(wb.adds||[]);
  if(real&&(isClaimed(kind,p.n)||used(p.n)>=TICKETS))return;
  if(real&&W.GASync&&!W.GASync.guard())return;
  var bt=null,paid=null;
  /* weekly: coins follow the damage done to the boss; runs once per ticket, however the battle ends */
  function settle(){
    if(paid||!bt)return paid;
    var b=bt.getCharacter("B1");if(!b)return null;
    var dead=!!b.defeated,dealt=dead?before:Math.max(0,before-b.currentHP);
    if(!dead)carry(p.n,wb.id,Math.max(0,b.maxHP-b.currentHP));
    var pay=Math.round((DMG_COINS*dealt/b.maxHP+(dead?KILL_COINS:0))*(1+(W.gaShopCoin?W.gaShopCoin():0)));
    var r=G.PvE.adjust(pay);if(dead)G.PvE.claim("weekly",p.n,0);
    W.removeEventListener("pagehide",settle);
    return paid={pay:pay,dealt:dealt,dead:dead,ok:r.ok,left:dead?0:b.currentHP};
  }
  close();
  G.BattleUI.open({characterDB:db,limit:wb?ACTIONS:0,boost:function(b){bt=b;if(W.gaShopBoost)W.gaShopBoost(b);
      if(wb){if(real)b.setResource("B1","hp",Math.max(1,b.getCharacter("B1").maxHP-carried(p.n,wb.id)));before=b.getCharacter("B1").currentHP;}},
    onExit:function(){if(real)settle();G.BattleUI.close();},
    encounter:{id:"challenge-"+kind,name:kind==="daily"?"Daily Challenge":real?"Weekly Challenge":"Boss Practice",difficulty:"Hard",playerTeam:mine,enemyTeam:enemy},
    resultView:function(c){
      var out=el("div","pr-box");
      if(wb&&!real){var bb=bt.getCharacter("B1");el("p","pr-note",out,"Practice damage: "+Math.max(0,before-(bb.defeated?0:bb.currentHP)).toLocaleString("en-US")+". No tickets used, nothing saved.");}
      else if(real){
        var s=settle();
        if(s){el("p","pr-note",out,"Boss damage: "+s.dealt.toLocaleString("en-US")+" · +"+s.pay+" Arena Coins");
          el("p","pr-note",out,s.dead?"Boss defeated! It is locked until the weekly reset.":"Boss HP left: "+s.left.toLocaleString("en-US")+" · Tickets left: "+(TICKETS-used(p.n))+"/"+TICKETS);}
      }else if(c.winner()==="A"){
        var pay=Math.round(REWARD[kind]*(1+(W.gaShopCoin?W.gaShopCoin():0))),r=G.PvE.claim(kind,p.n,pay);
        el("p","pr-note",out,r.ok?"Reward claimed: +"+pay+" Arena Coins":"Period reward already claimed.");
        if(!r.ok&&!c.repeatPaid&&W.gaPay){c.repeatPaid=true;W.gaPay(40,"Repeat win");}
        if(r.persisted===false)el("p","pr-note",out,"Progress could not be saved in this browser.");
      }else el("p","pr-note",out,"No reward yet. You can retry.");
      el("p","pr-note",out,"Balance: "+G.PvE.progress().coins+" Arena Coins");
      return out;
    },
    onRetry:function(){if(real)settle();open(kind);}});
  if(real&&bt){spend(p.n);W.addEventListener("pagehide",settle);}
}
function render(){
  var p=period(tab),sel=pick!=null?pick:period("weekly").i,b=BOSSES[tab==="weekly"?sel:p.i],live=tab==="weekly"&&sel===p.i,done=isClaimed(tab,p.n);shown=p.n;
  box.innerHTML="";var w=el("div","pv-wrap",box),back=el("button","",w,"Back");back.onclick=close;
  var top=el("div","pv-top",w);el("h2","",top,"Challenges");el("div","pv-coins",top,"◆ "+G.PvE.progress().coins+" Arena Coins");
  var tabs=el("div","ch-tabs",w);["daily","weekly"].forEach(function(k){var t=el("button","ch-tab",tabs,k==="daily"?"Daily Challenge":"Weekly Challenge");t.setAttribute("aria-pressed",k===tab);t.onclick=function(){tab=k;render();};});
  if(W.gaShopBanner)W.gaShopBanner(w);
  var panel=el("section","ch-panel",w);
  if(tab==="weekly"){var bs=el("div","ch-tabs",panel);BOSSES.forEach(function(x,i){var t=el("button","ch-tab",bs,x.name+(i===p.i?" (this week)":""));t.setAttribute("aria-pressed",i===sel);t.onclick=function(){var y=box.scrollTop;pick=i;render();box.scrollTop=y;};});}
  el("h3","",panel,tab==="daily"?["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"][p.i]+" – Enemy Team "+(p.i+1):b.name);
  el("p","",panel,tab==="daily"?"Defeat all 4 AI-controlled enemies with your own team.":b.description);
  var tk=TICKETS-used(p.n);
  var chips=el("div","ch-chips",panel);el("span","",chips,tab==="daily"?"◆ "+REWARD.daily+" Arena Coins":"◆ Up to "+DMG_COINS+" for damage + "+KILL_COINS+" for the kill, per ticket");el("span","",chips,tab==="daily"?(done?"✔ Reward claimed":"Not completed"):done?"✔ Boss defeated":"Tickets "+tk+"/"+TICKETS);
  var cd=el("span","",chips,"");cd.id="chCd";cd.textContent="Resets in "+left(p.end);
  if(tab==="daily"){var row=el("div","pv-team",panel);TEAMS[p.i].forEach(function(id){fig(row,id);});}
  else{
    var art=el("div","",panel);art.innerHTML='<svg class="ch-boss" viewBox="0 0 100 120" role="img" aria-label="Boss"><path d="M45 80h10v34H45zM20 114h60v6H20zM10 48h80v9H10z" fill="#7a5230"/><ellipse cx="50" cy="62" rx="24" ry="30" fill="#d8ad6a"/><circle cx="50" cy="22" r="18" fill="#e8c384"/><circle cx="50" cy="62" r="15" fill="none" stroke="#e23b4e" stroke-width="5"/><circle cx="50" cy="62" r="4" fill="#e23b4e"/><path d="M39 17l8 8m0-8l-8 8M53 17l8 8m0-8l-8 8" stroke="#3a2410" stroke-width="3"/></svg>';
    var s=b.baseStats;el("p","",panel,"HP "+(live?(done?0:Math.max(1,s.hp-carried(p.n,b.id)))+" / "+s.hp:s.hp)+" · ATK "+s.atk+" · DEF "+s.def+" · SPD "+s.spd);
    el("p","",panel,"Each of your characters gets "+ACTIONS+" actions per battle. "+(live?"Damage you deal stays until the weekly reset.":"Practice only until this boss’s week."));
    var box2=el("div","ch-move",panel);W.gaSuggest(box2,b,fig,function(ids){var y=box.scrollTop;team=ids.slice();render();box.scrollTop=y;});
    (b.moves||b.skills.map(function(k){return[k.name,k.description];})).forEach(function(k){var q=el("div","ch-move",panel);el("b","",q,k[0]+": ");q.append(k[1]);});
  }
  el("h3","ch-yours",w,"Your team ("+team.length+"/4)");
  var roster=el("div","pv-roster",w);
  DB.getAll().forEach(function(ch){
    var at=team.indexOf(ch.id),btn=el("button","pv-pick",roster),a=el("span","pv-art",btn,ch.name.slice(0,2));
    if(G.Images)G.Images.mount(a,ch.id,"portrait");el("b","",btn,ch.name);if(at>=0)el("i","",btn,String(at+1));
    btn.setAttribute("aria-pressed",at>=0);
    btn.onclick=function(){var y=box.scrollTop;if(at>=0)team.splice(at,1);else if(team.length<4)team.push(ch.id);render();box.scrollTop=y;};
  });
  var go=el("button","pv-go",w,tab==="daily"?"Start Challenge":"Start Battle");go.disabled=team.length!==4||(tab==="weekly"&&(!live||done||tk<=0));if(tab==="weekly"&&!live)go.textContent="Not this week’s boss";else if(tab==="weekly"&&done)go.textContent="Defeated this week";else if(tab==="weekly"&&tk<=0)go.textContent="No tickets left";go.onclick=function(){start(tab);};
  if(tab==="weekly"){var pr=el("button","pv-go",w,"Practice "+b.name);pr.disabled=team.length!==4;pr.onclick=function(){start("weekly",true);};}
}
function open(k){
  if(box||G.BattleUI.isOpen())return;
  tab=typeof k==="string"?k:tab;box=el("div","",D.body);box.id="gaPve";box.className="ch";box.setAttribute("data-nv-keep","");box.setAttribute("data-noi18n","");
  render();
  timer=setInterval(function(){var p=period(tab);if(p.n!==shown)render();else{var n=box.querySelector("#chCd");n.textContent="Resets in "+left(p.end);}},1000);
}
var play=D.querySelector("#nvGachaHub .ga-play");
if(play){var btn=el("button","ga-pvp ga-ch",play.parentNode,"Challenges");btn.type="button";btn.onclick=function(){open();};}
W.addEventListener("ga-sync",function(){if(box){var y=box.scrollTop;render();box.scrollTop=y;}});
W.GachaChallenges={open:open,period:period,teams:TEAMS,db:db,start:function(k,t){team=t;start(k);}};
})();
