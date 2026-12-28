
/* Test Mode: its own entry in the Gacha Arena hub. PvE and PvP keep their normal rules. */
(function(){
  var cards=document.querySelector("#nvGachaHub .gh-cards"),NS=window.GachaArena;
  if(!cards||!NS||!NS.BattleUI)return;
  function node(tag,parent,text,cls){var n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;parent.appendChild(n);return n;}
  var hub=document.getElementById("nvGachaHub"),small="padding:6px 10px;border-radius:8px;border:1px solid #fff8;cursor:pointer;font:700 12px system-ui,sans-serif;";
  var go=node("button",hub.parentNode,"🧪 Test");go.type="button";go.title="Test Mode";
  go.style.cssText=small+"position:fixed;right:calc(10px + env(safe-area-inset-right,0px));bottom:calc(10px + env(safe-area-inset-bottom,0px));z-index:20;background:#17103d;color:#fff;display:none";
  setInterval(function(){go.style.display=hub.classList.contains("on")?"block":"none";},300);

  var mine=["jjk.megumi"];
  go.onclick=function(){
    var all=NS.CharacterDB.getAll(),ids=all.map(function(c){return c.id;});
    ids.forEach(function(id){if(mine.length<4&&mine.indexOf(id)<0)mine.push(id);});
    var o=node("div",document.body);o.setAttribute("data-nv-keep","");o.setAttribute("data-noi18n","");o.setAttribute("role","dialog");
    o.style.cssText="position:fixed;inset:0;z-index:2147483200;overflow:auto;background:#07050f;color:#f4effc;display:flex;flex-direction:column;align-items:center;gap:12px;padding:56px 16px;font:700 16px system-ui,sans-serif";
    node("h2",o,"Test Mode: pick your team");
    var css="width:min(320px,100%);padding:10px;border-radius:8px;border:2px solid #8b5cf6;background:#17103d;color:#fff;font:inherit";
    var picks=mine.map(function(id,i){var sel=node("select",o);sel.style.cssText=css;sel.setAttribute("aria-label","Character "+(i+1));
      all.forEach(function(c){node("option",sel,c.name).value=c.id;});sel.value=id;return sel;});
    var size=mine.size||4,sizeRow=node("div",o);sizeRow.style.cssText="display:flex;gap:8px;align-items:center;order:-1";node("span",sizeRow,"Characters:");
      var sizes=[1,2,3,4].map(function(n){var b=node("button",sizeRow,String(n));b.type="button";b.style.cssText="padding:10px 16px;border-radius:8px;border:2px solid #8b5cf6;color:#fff;font:inherit;cursor:pointer";b.onclick=function(){size=n;showSize();};return b;});
      function showSize(){picks.forEach(function(p,i){p.style.display=i<size?"":"none";});sizes.forEach(function(b,i){b.style.background=i+1===size?"#7c3aed":"#17103d";b.setAttribute("aria-pressed",i+1===size);});}showSize();
      var count=1,row=node("div",o);row.style.cssText="display:flex;gap:8px;align-items:center";node("span",row,"Targets:");
      var opts=[1,2,3,4].map(function(n){var b=node("button",row,n+"x");b.type="button";b.style.cssText="padding:10px 16px;border-radius:8px;border:2px solid #8b5cf6;color:#fff;font:inherit;cursor:pointer";b.onclick=function(){count=n;paint();};return b;});
      function paint(){opts.forEach(function(b,i){b.style.background=i+1===count?"#7c3aed":"#17103d";b.setAttribute("aria-pressed",i+1===count);});}paint();
      var warn=node("p",o),start=node("button",o,"Start test battle"),back=node("button",o,"Back");
    start.style.cssText=back.style.cssText=css+";cursor:pointer";
    back.onclick=function(){o.remove();};
    start.onclick=function(){
      var all4=picks.map(function(p){return p.value;}),team=all4.slice(0,size);
      if(team.some(function(id,i){return team.indexOf(id)!==i;})){warn.textContent="Pick a different character in each slot.";return;}
      mine=all4;mine.size=size;o.remove();
      if(!NS.CharacterDB.get("test.dummy")){var reg=NS.CharacterDB.register({id:"test.dummy",name:"Dummy",gameId:"hsr",rarity:4,element:"physical",primaryRole:"main_dps",description:"Test Mode target with 10000 HP.",dataStatus:"unverified",sourceNote:"Test Mode only.",baseStats:{hp:10000,atk:1,def:100,spd:100,critRate:0,critDmg:0},energy:{start:0,max:100,ultCost:100},uniqueMechanics:[],metadata:{hidden:true},skills:[{id:"dummy.basic",name:"Tap",type:"basic",targetType:"single_enemy",spCost:0,description:"A harmless tap.",effects:[{id:"dmg",type:"damage",value:0.01,target:"single_enemy"}]}]});if(!NS.CharacterDB.get("test.dummy")){alert("Dummy failed: "+JSON.stringify(reg));return;}}
      NS.BattleUI.open({testMode:true,encounter:{playerTeam:team,enemyTeam:Array(count).fill("test.dummy")},onChangeTeams:go.onclick});
    };
  };

  /* Skill list in the bottom right corner, only inside a test battle. */
  var list=document.createElement("div"),last="";
  list.style.cssText="position:fixed;right:calc(10px + env(safe-area-inset-right,0px));bottom:calc(10px + env(safe-area-inset-bottom,0px));z-index:2147483250;display:flex;flex-direction:column;gap:4px;max-height:45vh;overflow-y:auto";
  function draw(){
    var host=window.GA_TEST&&document.getElementById("gaBattle");
    if(!host){list.remove();return;}
    var s=window.gaTest?window.gaTest.skills():[],key=JSON.stringify(s);
    if(list.parentNode!==host){host.appendChild(list);last="";}
    if(key===last)return;last=key;list.textContent="";
    var heal=node("button",list,"❤️ Restore Dummy HP");heal.type="button";
    heal.style.cssText="padding:6px 8px;border-radius:6px;border:1px solid #fff8;cursor:pointer;font:700 11px system-ui,sans-serif;color:#fff;background:#166534";
    heal.onclick=function(){window.gaTest.restoreDummy();};
    s.forEach(function(k){var b=node("button",list,k.name+" ("+k.type+")");b.type="button";
      b.style.cssText="padding:4px 8px;border-radius:6px;border:1px solid #fff8;cursor:pointer;font:700 11px system-ui,sans-serif;color:"+(k.on?"#000":"#fff")+";background:"+(k.on?"#fde047":"#111");
      b.onclick=function(){window.gaTest.pick(k.id,k.type);draw();};});
  }
  setInterval(draw,300);
})();
