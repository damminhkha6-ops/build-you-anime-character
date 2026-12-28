
/* Megumi: Madness quote, Great Serpent, Chimera Shadow Garden. Display only. */
(function(){
var NS="http://www.w3.org/2000/svg",field=null;
function div(p,css,html){var n=document.createElement("div");n.style.cssText="position:absolute;pointer-events:none;"+css;if(html)n.innerHTML=html;p.appendChild(n);return n;}
function S(p,tag,at){var n=document.createElementNS(NS,tag),k;for(k in at)n.setAttribute(k,at[k]);p.appendChild(n);return n;}
function A(n,f,delay,dur){return n.animate(f,{delay:delay||0,duration:dur,fill:"both",easing:"ease-out"});}
function shake(n,delay,px){if(n)n.animate([{transform:"none"},{transform:"translate("+px+"px,2px)"},{transform:"translate("+-px+"px,-2px)"},{transform:"none"}],{delay:delay,duration:220});}
function clearField(){if(!field)return;var f=field;field=null;clearInterval(f.timer);if(!f.node)return;
  var a=A(f.node,[{opacity:1},{opacity:0}],0,500);a.onfinish=function(){f.node.remove();};}
/* Tint lives inside .ga-field at z-index 0: the teams (z-index 1) always paint above it. */
function holdField(box,active,delay){clearField();var f=field={node:null};
  function tick(){if(field!==f)return;if(!box.isConnected||!active())return clearField();
    var host=box.querySelector(".ga-field");if(!host)return;
    if(!f.node||!f.node.isConnected){f.node=div(host,"inset:-10px;z-index:0;border-radius:18px;background:radial-gradient(ellipse at 50% 60%,#05010df2,#1e1650cc 65%,#4c1d9566);box-shadow:0 0 40px 12px #12082eaa");
      A(f.node,[{opacity:0},{opacity:1}],delay,500);delay=0;
      for(var i=0;i<4;i++){var r=div(f.node,"left:"+(8+i*24)+"%;top:"+(62+(i%2)*18)+"%;width:18%;height:10%;border:1px solid #8b5cf6aa;border-radius:50%");
        r.animate([{transform:"scale(.3)",opacity:.8},{transform:"scale(1.7)",opacity:0}],{duration:2400,delay:i*600,iterations:Infinity});}}}
  function rise(){if(!f.node||!f.node.isConnected)return;var p=div(f.node,"bottom:"+(Math.random()*30)+"%;left:"+(Math.random()*94)+"%;width:"+(8+Math.random()*14)+"px;height:"+(40+Math.random()*70)+"px;transform-origin:bottom;border-radius:50% 50% 0 0;background:linear-gradient(#7c3aed88,#020005 40%)");
    p.animate([{transform:"scaleY(0)",opacity:0},{transform:"scaleY(1) skewX(8deg)",opacity:.9},{transform:"scaleY(0)",opacity:0}],{duration:1800}).onfinish=function(){p.remove();};}
  var n=0;tick();f.timer=setInterval(function(){tick();if(++n%3===0&&field===f&&!(window.GaGfx&&GaGfx.lowPerf()))rise();},300);}

/* Original stylised ten-finger interlock: two palms, crossing fingers, raised thumbs. */
var HANDS=(function(){var s="",i,y;
  for(i=0;i<5;i++){y=92+i*19;s+='<path d="M62 '+(y+22)+'Q105 '+(y-4)+' 176 '+y+'"/><path d="M238 '+(y+31)+'Q195 '+(y+5)+' 124 '+(y+9)+'"/>';}
  return '<svg viewBox="0 0 300 260" style="width:100%;height:100%;overflow:visible"><g fill="none" stroke-linecap="round">'+
  '<g stroke="#a78bfa" stroke-width="17">'+s+'<path d="M82 118Q108 52 142 42M218 118Q192 52 158 42"/></g>'+
  '<g stroke="#12082b" stroke-width="12">'+s+'<path d="M82 118Q108 52 142 42M218 118Q192 52 158 42"/></g></g>'+
  '<path fill="#12082b" stroke="#a78bfa" stroke-width="3" d="M70 108Q30 150 8 235L62 258Q75 205 96 180ZM230 108Q270 150 292 235L238 258Q225 205 204 180Z"/></svg>';})();

function frames(p,x,y,t){
  var n=div(p,"z-index:70;opacity:0;width:140px;height:140px;left:"+(x-70)+"px;top:"+(y-70)+"px;border-radius:50%;background:repeating-conic-gradient(#fff 0 2deg,transparent 2deg 20deg);-webkit-mask-image:radial-gradient(circle,transparent 30%,#000 45%,transparent 70%);mask-image:radial-gradient(circle,transparent 30%,#000 45%,transparent 70%)");
  n.animate([{opacity:0,transform:"scale(.7)"},{opacity:.45,transform:"scale(1)",offset:.35},{opacity:0,transform:"scale(1.15)"}],{delay:t,duration:320});setTimeout(function(){n.remove();},t+400);}
/* Chimera goo: lives on every card while the domain holds, shatters when Megumi hits it. */
var goo={timer:0,cards:[]};
function coat(card){if(!card||card.querySelector(".mg-goo"))return;if(getComputedStyle(card).position==="static")card.style.position="relative";
  var g=div(card,"inset:0;z-index:5;overflow:hidden;border-radius:inherit");g.className="mg-goo";
  g.innerHTML='<svg width="0" height="0"><filter id="mgGoo"><feGaussianBlur stdDeviation="5"/><feColorMatrix values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 22 -9"/></filter></svg>';
  var w=div(g,"inset:-6px;filter:url(#mgGoo);opacity:.82");div(w,"left:0;right:0;bottom:0;height:26%;background:#0a0316");
  for(var i=0;i<7;i++){var d=div(w,"left:"+i*15+"%;bottom:12%;width:22px;height:22px;border-radius:50%;background:"+(i%3?"#0a0316":"#2e1065"));
    d.animate([{transform:"translateY(8px) scale(1)"},{transform:"translateY(-"+(18+i%3*12)+"px) scale(.7,1.4)"}],{duration:900+i*130,iterations:Infinity,direction:"alternate"});}}
function gooOn(cards,active,delay){clearInterval(goo.timer);goo.cards=cards;var began=Date.now()+delay;
  goo.timer=setInterval(function(){if(Date.now()<began)return;var on=active();if(!on)clearInterval(goo.timer);
    goo.cards.forEach(function(c){var g=c&&c.querySelector(".mg-goo");if(!on){if(g)g.remove();}else if(!c.mgBroke||Date.now()>c.mgBroke)coat(c);});},200);}
window.gaGooShatter=function(box,cards,delay){setTimeout(function(){var b=box.getBoundingClientRect();cards.forEach(function(c){
  var g=c&&c.querySelector(".mg-goo");if(!g)return;g.remove();c.mgBroke=Date.now()+1100;
  var r=c.getBoundingClientRect(),x=r.left-b.left+r.width/2,y=r.top-b.top+r.height/2;frames(box,x,y,0);
  for(var i=0;i<18;i++){var a=i*.35+i%3*.2,d=60+i%5*22,n=div(box,"z-index:71;left:"+x+"px;top:"+y+"px;width:"+(12+i%4*6)+"px;height:"+(18+i%3*9)+"px;background:"+(i%3?"linear-gradient(135deg,#fff,#4c1d95 35%,#05010d)":"#05010d")+";clip-path:polygon(50% 0,100% 70%,15% 100%)");
    n.animate([{transform:"none",opacity:1},{transform:"translate("+Math.cos(a)*d+"px,"+(Math.sin(a)*d+30)+"px) rotate("+i*70+"deg)",opacity:0}],{delay:200,duration:700,fill:"both",easing:"ease-out"});setTimeout(n.remove.bind(n),950);}
  c.animate([{transform:"translateX(8px)"},{transform:"translateX(-8px)"},{transform:"none"}],{delay:200,duration:250});});},delay);};

window.gaMgHands=HANDS;
window.gaMgHold=function(o){holdField(o.box,o.active,3600);gooOn(o.enemies.map(o.cardEl).filter(Boolean),o.active,2600);};
window.gaMegumiPlus=function(o){
  var box=o.box,F=window.AyCFX;if(!box||!box.animate||o.level==="off"||(F&&F.isEnabled&&!F.isEnabled()))return null;
  var calm=o.level==="reduced"||matchMedia("(prefers-reduced-motion: reduce)").matches;
  var nodes=[],timers=[],raf=0,b=box.getBoundingClientRect(),W=b.width,H=b.height;
  function at(id){var n=o.cardEl(id);if(!n)return null;var r=n.getBoundingClientRect();return{x:r.left-b.left+r.width/2,y:r.top-b.top+r.height/2,el:n};}
  function add(p,css,html){var n=div(p,css,html);nodes.push(n);return n;}
  function stop(){timers.forEach(clearTimeout);cancelAnimationFrame(raf);nodes.forEach(function(n){n.remove();});}
  function done(impact,dur){timers.push(setTimeout(stop,dur));return{impact:impact,dur:dur,stop:stop};}
  var me=at(o.actor)||{x:W/2,y:H*.7};

  if(o.skill==="megumi.ult"){
    var bg=add(box,"inset:0;z-index:60;backdrop-filter:grayscale(1) contrast(1.1);-webkit-backdrop-filter:grayscale(1) contrast(1.1);background:repeating-conic-gradient(at "+me.x+"px "+me.y+"px,#0008 0 .8deg,transparent .8deg 7deg);-webkit-mask-image:radial-gradient(circle at "+me.x+"px "+me.y+"px,transparent 90px,#000 260px);mask-image:radial-gradient(circle at "+me.x+"px "+me.y+"px,transparent 90px,#000 260px)");
    var w=Math.min(250,W-24),q=add(box,"z-index:61;box-sizing:border-box;width:"+w+"px;left:"+Math.max(12,Math.min(W-w-18,me.x-w/2))+"px;top:0;padding:12px;text-align:center;background:#fff;color:#000;border:5px solid #000;outline:2px solid #fff;box-shadow:9px 9px 0 #000;font:900 italic 17px/1.25 Arial,sans-serif;text-transform:uppercase");
    q.setAttribute("role","status");q.textContent="Picture it in your head! With no boundaries!";
    var up=me.y-q.offsetHeight-55;q.style.top=(up>=12?up:Math.min(H-q.offsetHeight-12,me.y+55))+"px";
    A(bg,[{opacity:0},{opacity:1,offset:.05},{opacity:1,offset:.9},{opacity:0}],0,3800);
    A(q,[{opacity:0,transform:"scale(1.5) rotate(-4deg)"},{opacity:1,transform:"rotate(-2deg)",offset:.06},{opacity:1,transform:"rotate(-2deg)",offset:.92},{opacity:0,transform:"rotate(-2deg)"}],0,3800);
    if(!calm)frames(box,me.x,me.y,0);
    return done(200,3800);
  }

  if(o.skill==="megumi.chimera"){
    var dim=add(box,"inset:0;z-index:61;background:radial-gradient(circle,#2e106599,#030008ee 75%);display:flex;flex-direction:column;align-items:center;justify-content:center");
    var art=div(dim,"position:relative;width:min(300px,70vw,44vh);aspect-ratio:300/260",HANDS);
    for(var k=0;k<8;k++){var wisp=div(art,"left:"+(k*13-4)+"%;bottom:0;width:14px;height:70%;z-index:-1;border-radius:50%;background:linear-gradient(transparent,#7c3aed,#05010d);filter:blur(5px)");
      A(wisp,[{transform:"translateY(40px) scaleY(.3)",opacity:0},{opacity:.9,offset:.4},{transform:"translateY(-70px) skewX("+(k%2?14:-14)+"deg)",opacity:0}],k*40,750);}
    div(dim,"position:relative;margin-top:14px;padding:0 12px;text-align:center;color:#ede9fe;font:700 clamp(16px,4.5vw,28px) Times New Roman,serif;text-shadow:0 0 14px #7c3aed","Domain Expansion: Chimera Shadow Garden");
    A(art,[{transform:"scale(1.25)"},{transform:"scale(1)"}],0,300);
    var full="polygon(0 0,100% 0,100% 100%,0 100%)";
    A(dim,[{opacity:0,clipPath:full},{opacity:1,clipPath:full,offset:.08},{opacity:1,clipPath:full,offset:.94},{opacity:0,clipPath:"polygon(0 0,100% 0,100% 0,0 35%)"}],0,2500);
    var host=box.querySelector(".ga-field");
    if(host){var h=host.getBoundingClientRect(),fl=add(host,"inset:-10px;z-index:0;overflow:hidden;border-radius:18px"),x=me.x+b.left-h.left+10,y=me.y+b.top-h.top+10,R=Math.hypot(h.width,h.height)+40;
      [["#020005",0],["#4338ca",110],["#05010d",190],["#7c3aed",300],["#08031a",380]].forEach(function(c,i){
        var d=div(fl,"left:"+(x-R)+"px;top:"+(y-R)+"px;width:"+2*R+"px;height:"+2*R+"px;border-radius:50%;"+(i%2?"border:5px solid "+c[0]+";box-shadow:0 0 18px "+c[0]:"background:"+c[0]));
        A(d,[{transform:"scale(0)"},{transform:"scale(1)"}],2400+c[1]*(calm?.5:1),520);});
      for(var j=0;j<12;j++){var t=div(fl,"left:"+(j*9-2)+"%;bottom:-6px;width:"+(14+j%3*8)+"px;height:"+(40+j%4*18)+"px;border-radius:50% 50% 0 0;background:#020005;border-top:3px solid #6d28d9;transform-origin:bottom");
        A(t,[{transform:"scaleY(0)"},{transform:"scaleY(1.2) skewX(10deg)",offset:.6},{transform:"scaleY(0)"}],2550+j%5*60,620);}
      A(fl,[{opacity:1},{opacity:1,offset:.8},{opacity:0}],2400,900);
      if(!calm)shake(host,2500,7);}
    holdField(box,o.active,2900);
    gooOn((o.enemies||[]).map(o.cardEl).filter(Boolean),o.active,2700);
    if(!calm)frames(box,W/2,H/2,2500);
    return done(2800,3400);
  }

  if(o.skill==="megumi.serpent"){
    var ts=o.targets.map(at).filter(Boolean).slice(0,2);if(!ts.length)return null;
    var svg=S(box,"svg",{viewBox:"0 0 "+W+" "+H});svg.style.cssText="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:29;overflow:hidden";nodes.push(svg);
    var t1=ts[0],dir=t1.x>=me.x?1:-1,px=me.x+dir*38,py=me.y;
    function pool(x,y,delay,dur){var e=S(svg,"ellipse",{cx:x,cy:y,rx:42,ry:17,fill:"#030008",stroke:"#6d28d9","stroke-width":4});e.style.transformOrigin=x+"px "+y+"px";
      A(e,[{transform:"scale(0)",opacity:0},{transform:"scale(1)",opacity:1,offset:.2},{transform:"scale(1.1)",opacity:1,offset:.75},{transform:"scale(0)",opacity:0}],delay,dur);}
    pool(px,py,0,2200);
    var d="M"+px+" "+py+"C"+(px+dir*70)+" "+(py-150)+" "+(t1.x-dir*130)+" "+(t1.y+110)+" "+t1.x+" "+t1.y;
    if(ts[1])d+="Q"+((t1.x+ts[1].x)/2+70)+" "+((t1.y+ts[1].y)/2-40)+" "+ts[1].x+" "+ts[1].y;
    var snake=S(svg,"g",{}),guide=S(svg,"path",{d:d,fill:"none",stroke:"none"});
    var aura=S(snake,"path",{fill:"none",stroke:"#6d28d9","stroke-width":12,"stroke-linejoin":"round",opacity:.45});
    var skin=S(snake,"path",{fill:"#f4f4f5",stroke:"#18181b","stroke-width":3,"stroke-linejoin":"round"});
    var belly=S(snake,"path",{fill:"none",stroke:"#d4d4d8","stroke-width":9,"stroke-linecap":"round"});
    var scales=S(snake,"path",{fill:"none",stroke:"#a1a1aa","stroke-width":2,"stroke-linecap":"round"});
    var head=S(snake,"g",{});
    head.innerHTML='<path class="tongue" d="M36 0L66 0 78-7M66 0L78 7" fill="none" stroke="#dc2626" stroke-width="3" stroke-linecap="round"/><g class="low"><path d="M-14 6Q14 8 46 12Q30 30-4 24Z" fill="#e4e4e7" stroke="#18181b" stroke-width="3"/><path d="M30 13L34 3 38 14Z" fill="#fff" stroke="#18181b"/></g><g class="up"><path d="M-20-18Q6-34 34-20Q54-12 52-4Q30 2-12 8Q-26-4-20-18Z" fill="#fff" stroke="#18181b" stroke-width="3"/><path d="M28-1L32 15 37-2ZM40-3L43 9 47-5Z" fill="#fff" stroke="#18181b"/><path d="M4-20Q14-24 22-15Q12-10 4-20Z" fill="#dc2626" stroke="#18181b" stroke-width="2"/><path d="M13-20L15-13" stroke="#000" stroke-width="2.5"/><circle cx="43" cy="-11" r="2" fill="#18181b"/></g>';
    var up=head.querySelector(".up"),low=head.querySelector(".low"),size=W<600?.7:1;
    head.querySelector(".tongue").animate([{opacity:0},{opacity:1},{opacity:1},{opacity:0}],{duration:280,iterations:8});
    var L=guide.getTotalLength(),start=performance.now();
    (function frame(now){var t=(now||start)-start,k=Math.max(0,Math.min(1,(t-300)/1100)),l=L*k,N=48,left=[],right=[],mid=[],sc="",n;
      for(n=0;n<=N;n++){var u=n/N,q=l*u,a=guide.getPointAtLength(q),b=guide.getPointAtLength(Math.min(L,q+2)),c=guide.getPointAtLength(Math.max(0,q-2));
        var dx=b.x-c.x,dy=b.y-c.y,m=Math.hypot(dx,dy)||1,nx=-dy/m,ny=dx/m,wave=Math.sin(q/34-t/110)*16*size*Math.min(1,(1-u)*3),r=(20+12*Math.min(1,u*2))*size*(u>.92?1-(u-.92)*1.5:1);
        var x=a.x+nx*wave,y=a.y+ny*wave;mid.push((x+nx*r*.45)+" "+(y+ny*r*.45));left.push((x+nx*r)+" "+(y+ny*r));right.push((x-nx*r)+" "+(y-ny*r));
        if(n>3&&n%2===0&&n<N-1){var fx=dx/m*r*.45,fy=dy/m*r*.45;sc+="M"+(x+nx*r*.8)+" "+(y+ny*r*.8)+"Q"+(x+fx)+" "+(y+fy)+" "+(x-nx*r*.8)+" "+(y-ny*r*.8);}}
      var outline="M"+left.join("L")+"L"+right.reverse().join("L")+"A"+20*size+" "+20*size+" 0 0 0 "+left[0]+"Z";
      skin.setAttribute("d",outline);aura.setAttribute("d",outline);belly.setAttribute("d","M"+mid.join("L"));scales.setAttribute("d",sc);
      var e=guide.getPointAtLength(l),p0=guide.getPointAtLength(Math.max(0,l-8)),ang=Math.atan2(e.y-p0.y,e.x-p0.x)*180/Math.PI,bite=k<.75?8:k<1?28:2;
      head.setAttribute("transform","translate("+e.x+" "+e.y+") rotate("+ang+") scale("+1.5*size+","+1.5*size*(Math.abs(ang)>90?-1:1)+")");
      up.setAttribute("transform","rotate("+-bite*.6+" -18 0)");low.setAttribute("transform","rotate("+bite+" -14 6)");
      snake.style.visibility=k?"visible":"hidden";if(t<2200)raf=requestAnimationFrame(frame);})();
    A(snake,[{transform:"none",opacity:1},{transform:"translateY(80px)",opacity:0}],1850,350);
    ts.forEach(function(t,i){var hit=ts.length>1&&!i?960:1400;pool(t.x,t.y+28,1850,400);if(!calm)frames(box,t.x,t.y,hit);
      if(!calm)shake(t.el,hit,9);
      var cut=S(svg,"path",{d:"M"+(t.x-34)+" "+(t.y-30)+"Q"+t.x+" "+t.y+" "+(t.x+22)+" "+(t.y+34)+"M"+(t.x-14)+" "+(t.y-36)+"Q"+(t.x+16)+" "+(t.y-4)+" "+(t.x+36)+" "+(t.y+24),fill:"none",stroke:"#f43f5e","stroke-width":6,"stroke-linecap":"round"});
      A(cut,[{opacity:0},{opacity:1,offset:.2},{opacity:0}],hit,260);
      for(var n=0;n<10;n++){var a=n*.63,c=S(svg,"circle",{cx:t.x,cy:t.y,r:3+n%3*2,fill:n%3?"#0b0418":"#be123c",stroke:"#7c3aed"});
        A(c,[{transform:"none",opacity:0},{opacity:1,offset:.1},{transform:"translate("+Math.cos(a)*55+"px,"+Math.sin(a)*45+"px)",opacity:0}],hit,330);}});
    return done(1500,2300);
  }
  return null;
};
})();
