
window.GA_ZFX=function(kind,o){
  /* Zani - Golden Spectro. Visuals only; every node lives in R and is removed when the effect ends. */
  var a=o.from,T=o.to.length?o.to:[a],b=T[0],W=innerWidth,H=innerHeight,lite=o.lite||!!(window.GaGfx&&window.GaGfx.tier()==="low"),N=lite?9:20,S=Math.min(W,H),D=o.delay||0;
  var MG="#D4AF37",RG="#FFD700",CH="#F7E7CE",PG="#FFF1B8",BG="#FFE066",WG="#FFF9E3",HL="#FFFFE0",DG="#A67C00",BZ="#6B4F12",SH="#241B0A";
  var R=document.createElement("div");R.className="znx";R.setAttribute("aria-hidden","true");R.setAttribute("data-k",kind);document.body.appendChild(R);
  var old=document.querySelectorAll('.znx[data-k]:not([data-k=ult]):not([data-k=last])'),keep=window.GaGfx&&window.GaGfx.tier()==="low"?2:3;for(var z=0;z<old.length-keep;z++)old[z].remove();
  var U="zg"+(window.GA_ZFX.uid=(window.GA_ZFX.uid||0)+1),M="url(#"+U+"m)",K="url(#"+U+"k)",C="url(#"+U+"c)",GLOW="filter:drop-shadow(0 0 4px "+PG+") drop-shadow(0 0 12px "+MG+");";
  function lg(id,x2,y2,s){return '<linearGradient id="'+U+id+'" x1="0" y1="0" x2="'+x2+'" y2="'+y2+'">'+s.map(function(c,i){return '<stop offset="'+(i/(s.length-1))+'" stop-color="'+c+'"/>';}).join("")+"</linearGradient>";}
  R.insertAdjacentHTML("beforeend",'<svg width="0" height="0" style="position:absolute"><defs>'+lg("m",1,1,[BZ,MG,PG,DG,RG,HL,MG,BZ])+lg("k",0,1,[HL,BG,RG,MG,DG])+lg("c",1,0,[MG,CH,HL,CH,MG])+"</defs></svg>");
  function rnd(x,y){return x+Math.random()*(y-x);}
  function el(css,html,p){var e=document.createElement("div");e.style.cssText=css;if(html)e.innerHTML=html;(p||R).appendChild(e);return e;}
  function an(e,k,d,t,ease){if(e.animate)e.animate(k,{duration:d,delay:D+(t||0),fill:"both",easing:ease||(k.length>2?"linear":"cubic-bezier(.2,.75,.3,1)")});return e;}
  /* element centred on p; frames are [dx,dy,rotate,scaleX,scaleY,opacity] */
  function at(p,w,h,css,f,d,t,html){return an(el("left:"+(p.x-w/2)+"px;top:"+(p.y-h/2)+"px;width:"+w+"px;height:"+h+"px;"+css,html),f.map(function(v){return{transform:"translate("+v[0]+"px,"+v[1]+"px) rotate("+v[2]+"deg) scale("+v[3]+","+v[4]+")",opacity:v[5]};}),d,t);}
  function svg(body){return '<svg viewBox="-100 -100 200 200" width="100%" height="100%" style="overflow:visible">'+body+"</svg>";}
  var STAR="M0-100C5-24 17-7 70 0C17 7 5 24 0 100C-5 24-17 7-70 0C-17-7-5-24 0-100Z";
  /* four-point twinkle */
  function star(p,s,t,d){at(p,s,s,lite?"":"filter:drop-shadow(0 0 6px "+RG+");",[[0,0,0,0,0,0],[0,0,20,1,1,1],[0,0,35,.45,.45,.6],[0,0,50,.85,.85,1],[0,0,80,0,0,0]],d,t,svg('<path d="'+STAR+'" fill="'+PG+'"/><path d="'+STAR+'" fill="'+HL+'" transform="scale(.55)"/><path d="'+STAR+'" fill="'+MG+'" opacity=".7" transform="rotate(45) scale(.45)"/><circle r="9" fill="'+WG+'"/>'));}
  function twinkle(p,n,rx,ry,t,spread,size){for(var i=0;i<n;i++)star({x:p.x+rnd(-rx,rx),y:p.y+rnd(-ry,ry)},rnd(.4,1.3)*(size||22),t+rnd(0,spread),rnd(380,760));}
  /* gold dust and glitter: three depths of size, brightness and life */
  function dust(p,n,r,t,d,fall){for(var i=0;i<n;i++){var q=Math.random()*6.283,l=r*rnd(.25,1.15),z=[2,3.5,6][i%3],c=[DG,RG,HL,MG,PG,CH][i%6],x=Math.cos(q)*l,y=Math.sin(q)*l;
    at(p,z,i%4?z:z*2.4,"background:"+c+";"+(i%4?"border-radius:50%;":"clip-path:polygon(50% 0,100% 50%,50% 100%,0 50%);")+(i%3==2?"box-shadow:0 0 7px "+RG+";":""),[[0,0,0,.4,.4,0],[x*.7,y*.7,90,1.2,1.2,1],[x,y+(fall||30)*.4,200,.7,.7,.5],[x*1.08,y+(fall||30),300,1,1,.9],[x*1.1,y+(fall||30)*1.4,380,.1,.1,0]],d*rnd(.65,1),t+rnd(0,130));}}
  /* faceted crystals that break into dust */
  function crystals(p,n,r,t,d){for(var i=0;i<n;i++){var q=i*6.283/n+rnd(-.3,.3),l=r*rnd(.55,1.2),z=rnd(9,19),x=Math.cos(q)*l,y=Math.sin(q)*l,g=q*57.3+90;
    at(p,z,z*2.1,"",[[0,0,g,.4,.4,1],[x*.75,y*.75,g+80,1.1,1.1,1],[x,y+22,g+150,.7,.7,.9],[x*1.05,y+55,g+210,0,0,0]],d,t,'<svg viewBox="0 0 20 42" width="100%" height="100%"><path d="M10 0L20 14L10 42L0 14Z" fill="'+M+'"/><path d="M10 0L20 14L10 17Z" fill="'+HL+'"/><path d="M10 0L0 14L10 17Z" fill="'+RG+'"/><path d="M10 17L20 14L10 42Z" fill="'+DG+'"/><path d="M10 0V42M0 14L10 17L20 14" fill="none" stroke="'+PG+'" stroke-width=".8"/></svg>');
    if(i%2==0)star({x:p.x+x,y:p.y+y+22},z*1.5,t+d*.6,420);}}
  /* thin tapered light rays */
  function rays(p,n,len,t,d){for(var i=0;i<n;i++){var q=i*6.283/n+rnd(-.2,.2),l=len*rnd(.45,1.15);
    an(el("left:"+p.x+"px;top:"+(p.y-1.5)+"px;width:"+l+"px;height:3px;transform-origin:0 50%;background:linear-gradient(90deg,transparent,"+HL+" 25%,"+(i%2?RG:PG)+" 60%,transparent);clip-path:polygon(0 50%,25% 0,100% 50%,25% 100%)"),[{transform:"rotate("+q+"rad) scaleX(.1)",opacity:0},{transform:"rotate("+q+"rad) scaleX(1)",opacity:1,offset:.35},{transform:"rotate("+q+"rad) translateX("+l*.35+"px) scaleX(.6)",opacity:0}],d,t+(i%3)*35);}}
  /* soft white-gold bloom */
  function bloom(p,s,t,d){at(p,s,s,"border-radius:50%;background:radial-gradient("+HL+" 0,"+PG+"e6 14%,"+RG+"99 30%,"+MG+"44 50%,transparent 70%)",[[0,0,0,.2,.2,0],[0,0,0,1,1,1],[0,0,0,1.35,1.35,0]],d||340,t);}
  /* warm light reflected onto a card */
  function lit(p,s,t,d){at(p,s,s*1.3,"border-radius:35%;mix-blend-mode:screen;background:radial-gradient(closest-side,"+PG+"aa,"+MG+"55 55%,transparent)",[[0,0,0,.7,.7,0],[0,0,0,1,1,1],[0,0,0,1.05,1.05,.35],[0,0,0,1.1,1.1,.8],[0,0,0,1.15,1.15,0]],d,t);}
  function circ(r,c,w,x){return '<circle r="'+r+'" fill="none" stroke="'+c+'" stroke-width="'+w+'" '+(x||"")+"/>";}
  function ticks(r,n,len,c){var h="";for(var i=0;i<n;i++)h+='<path d="M0 '+(-r)+"v"+(i%3?len:len*2)+'" stroke="'+c+'" stroke-width="1.4" transform="rotate('+(i*360/n)+')"/>';return h;}
  /* layered halo ring / shockwave */
  function ring(p,s,t,d,sq){sq=sq||1;at(p,s,s,"",[[0,0,0,.08,.08*sq,1],[0,0,18,1,sq,1],[0,0,30,1.5,1.5*sq,0]],d,t,svg(circ(92,MG,11,'opacity=".28"')+circ(90,M,5)+circ(83,HL,1.2)+circ(97,DG,1.5)+circ(75,RG,2,'stroke-dasharray="2 9 34 9"')));}
  function shock(p,s,t,d,sq){ring(p,s,t,d,sq);ring(p,s*.72,t+90,d,sq);ring(p,s*1.25,t+180,d,sq);}
  /* fine Spectro geometry */
  function seal(p,s,t,d,spin){var hex="0,-70 61,-35 61,35 0,70 -61,35 -61,-35",tri="0,-70 61,35 -61,35",dia="";for(var i=0;i<6;i++)dia+='<path d="M0-96L6-85L0-74L-6-85Z" fill="'+M+'" stroke="'+PG+'" stroke-width=".8" transform="rotate('+i*60+')"/>';
    at(p,s,s,lite?"":GLOW,[[0,0,-spin*.3,.4,.4,0],[0,0,0,1,1,1],[0,0,spin*.6,1.02,1.02,.95],[0,0,spin,1.12,1.12,0]],d,t,svg(circ(96,MG,1.6)+circ(85,PG,.8)+circ(74,M,3)+ticks(73,48,4,CH)+'<polygon points="'+hex+'" fill="'+MG+'" fill-opacity=".08" stroke="'+RG+'" stroke-width="1.6"/><polygon points="'+tri+'" fill="none" stroke="'+PG+'" stroke-width="1"/><polygon points="'+tri+'" fill="none" stroke="'+PG+'" stroke-width="1" transform="rotate(180)"/>'+circ(35,CH,1,'stroke-dasharray="3 5"')+circ(46,DG,2)+dia));}
  /* crescent slash: bronze rim, gold body, white-gold core, travelling light sweep, dust in its wake */
  function slash(p,s,r,t,d){var c="M-96 34Q0-108 96 34",sw;
    var e=at(p,s,s,lite?"filter:drop-shadow(0 0 7px "+MG+");":GLOW,[[-s*.12,0,r-30,.45,.45,0],[0,0,r,1,1,1],[s*.05,0,r+10,1.08,1.08,1],[s*.11,0,r+17,1.13,.96,0]],d,t,svg('<path d="'+c+'Q0-38-96 34Z" fill="'+BZ+'" transform="scale(1.1)" opacity=".9"/><path d="'+c+'Q0-48-96 34Z" fill="'+M+'"/><path d="'+c+'Q0-70-96 34Z" fill="'+RG+'"/><path d="'+c+'Q0-86-96 34Z" fill="'+PG+'"/><path d="M-80 17Q0-88 80 17" fill="none" stroke="'+HL+'" stroke-width="4" stroke-linecap="round"/><path d="M-90 55Q0-52 102 52M-72 66Q8-20 88 70" fill="none" stroke="'+MG+'" stroke-width="1.6"/><path d="M-98 26Q0-122 98 26" fill="none" stroke="'+CH+'" stroke-width=".8"/><path class="sw" d="'+c+'" fill="none" stroke="'+HL+'" stroke-width="7" stroke-linecap="round" pathLength="100" stroke-dasharray="16 200"/>'));
    sw=e.querySelector(".sw");an(sw,[{strokeDashoffset:16},{strokeDashoffset:-100}],d*.75,t+d*.1,"ease-in-out");
    var rad=r/57.3,n=lite?5:11;for(var i=0;i<n;i++){var u=i/(n-1),x=(-96+192*u)*s/200,y=(34-284*u*(1-u))*s/200,q={x:p.x+x*Math.cos(rad)-y*Math.sin(rad),y:p.y+x*Math.sin(rad)+y*Math.cos(rad)};
      dust(q,lite?1:3,s*.09,t+d*.2+u*d*.25,620,26);if(i%3==1)star(q,rnd(14,30),t+d*.3+u*d*.3,460);}}
  /* glowing cut that stays on the target, then fades */
  function scar(p,len,rot,t){at(p,len,9,"background:linear-gradient(90deg,transparent,"+DG+","+RG+" 30%,"+HL+" 50%,"+RG+" 70%,"+DG+",transparent);clip-path:polygon(0 50%,40% 10%,100% 50%,60% 90%);filter:drop-shadow(0 0 6px "+RG+")",[[0,0,rot,.05,1,0],[0,0,rot,1,1.3,1],[0,0,rot,1,.8,.9],[0,0,rot,1.05,.5,.7],[0,0,rot,1.1,.05,0]],820,t);}
  /* ground fissures: flat, uneven, branching; drawn just under the target */
  function cracks(p,s,t,d){var h="";for(var i=0;i<7;i++){var q=i*.9+rnd(-.35,.35),x=0,y=0,P="M0 0",F="",len=rnd(12,30);for(var j=1;j<5;j++){var k=q+rnd(-.65,.65);x+=Math.cos(k)*len*rnd(.6,1.2);y+=Math.sin(k)*len*rnd(.6,1.2);P+="L"+x.toFixed(0)+" "+y.toFixed(0);if(j==2&&i%2)F="M"+x.toFixed(0)+" "+y.toFixed(0)+"l"+(Math.cos(q+.8)*18).toFixed(0)+" "+(Math.sin(q+.8)*18).toFixed(0)+"l"+rnd(-4,16).toFixed(0)+" "+rnd(-9,9).toFixed(0);}
      [[BZ,3.6],[RG,1.6],[HL,.6]].forEach(function(v){h+='<path d="'+P+F+'" fill="none" stroke="'+v[0]+'" stroke-width="'+v[1]+'" stroke-linejoin="bevel"/>';});}
    at({x:p.x,y:p.y+Math.min(62,s*.2)},s,s*.34,"filter:drop-shadow(0 0 5px "+MG+");",[[0,0,0,.2,.2,1],[0,0,0,1,1,1],[0,0,0,1,1,.85],[0,0,0,1.04,1.04,0]],d,t,'<svg viewBox="-100 -100 200 200" preserveAspectRatio="none" width="100%" height="100%" style="overflow:visible">'+h+"</svg>");}
  function hit(p,t,k){lit(p,95*k,t,600);bloom(p,125*k,t,300);ring(p,95*k,t,460);rays(p,lite?7:12,95*k,t,420);star(p,110*k,t,460);twinkle(p,lite?3:7,65*k,65*k,t+90,300,24);dust(p,Math.round(N*k),95*k,t,780,45);}
  /* streams of light and dust converging on p */
  function gather(p,r,t,d){for(var i=0;i<N;i++){var q=i*6.283/N+rnd(-.15,.15),g=q*57.3,x=Math.cos(q),y=Math.sin(q),z=r*rnd(.7,1.2);
    at(p,r*.28,3,"background:linear-gradient(90deg,"+HL+","+(i%2?RG:MG)+",transparent);clip-path:polygon(0 50%,15% 0,100% 50%,15% 100%)",[[x*z,y*z,g,1,1,0],[x*z*.5,y*z*.5,g,1.5,1,1],[0,0,g,.15,.6,0]],d,t+i%5*70);
    var m=rnd(2,6);at(p,m,m,"border-radius:50%;background:"+(i%3?PG:RG)+";box-shadow:0 0 7px "+MG,[[x*z*1.1,y*z*1.1,0,1,1,0],[-y*z*.35+x*z*.45,x*z*.35+y*z*.45,0,1.2,1.2,1],[0,0,0,.3,.3,0]],d*1.15,t+i%4*90);}}
  /* orbiting ribbons of light */
  function coil(p,s,t,d){[[HL,-24],[RG,38],[CH,96]].forEach(function(v,i){var e=at(p,s,s,"",[[0,0,v[1]-60,1.25,1.25,0],[0,0,v[1],1,1,1],[0,0,v[1]+50,.9,.9,1],[0,0,v[1]+110,.55,.55,0]],d,t+i*60,svg('<ellipse rx="88" ry="30" fill="none" stroke="'+v[0]+'" stroke-width="'+(3.2-i*.6)+'" stroke-linecap="round" pathLength="100" stroke-dasharray="34 16"/><ellipse rx="96" ry="35" fill="none" stroke="'+DG+'" stroke-width="1" pathLength="100" stroke-dasharray="12 8"/>'));
    Array.prototype.forEach.call(e.querySelectorAll("ellipse"),function(n){an(n,[{strokeDashoffset:0},{strokeDashoffset:-160}],d,t,"linear");});});}
  /* radiant gauntlet-blade with a running metallic reflection */
  function blade(p,h,t,d,f){var id=U+"b"+(blade.n=(blade.n||0)+1),body="M42 0L70 40L58 140H26L14 40Z";
    var e=at(p,h*.42,h,GLOW,f,d,t,'<svg viewBox="0 0 84 200" width="100%" height="100%" style="overflow:visible"><clipPath id="'+id+'"><path d="'+body+'"/></clipPath><path d="'+body+'" fill="'+M+'" stroke="'+PG+'" stroke-width="2.5"/><path d="M42 8L58 42L50 136H42Z" fill="'+DG+'" opacity=".75"/><path d="M42 8L26 42L34 136H42Z" fill="'+K+'"/><path d="M42 14V134" stroke="'+HL+'" stroke-width="3.5"/><path d="M42 30l8 16-8 16-8-16ZM42 78l6 12-6 12-6-12Z" fill="'+WG+'" stroke="'+DG+'"/><g clip-path="url(#'+id+')"><g transform="rotate(-24 42 100)"><g class="sh"><rect x="-30" y="-10" width="144" height="18" fill="'+HL+'" opacity=".9"/><rect x="-30" y="16" width="144" height="5" fill="'+PG+'" opacity=".8"/></g></g></g><path d="M4 140Q42 128 80 140L62 156H22Z" fill="'+M+'" stroke="'+PG+'" stroke-width="1.5"/><path d="M36 156H48V188L42 200L36 188Z" fill="'+BZ+'" stroke="'+RG+'" stroke-width="1.5"/><path d="M42 140l7 7-7 7-7-7Z" fill="'+HL+'"/></svg>');
    var sh=e.querySelector(".sh");if(sh.animate)sh.animate([{transform:"translateY(-40px)"},{transform:"translateY(220px)"}],{duration:520,delay:D+t,iterations:Math.ceil(d/520),easing:"ease-in-out"});}
  function shield(p,s,t,d){var P="0,-94 76,-60 70,24 0,94 -70,24 -76,-60";at(p,s,s,GLOW,[[0,0,0,.5,.5,0],[0,0,0,1.08,1.08,1],[0,0,0,1,1,1],[0,0,0,1,1,.9],[0,0,0,1.15,1.15,0]],d,t,svg('<polygon points="'+P+'" fill="'+MG+'" fill-opacity=".22" stroke="'+M+'" stroke-width="6"/><polygon points="'+P+'" fill="none" stroke="'+HL+'" stroke-width="1.4" transform="scale(.84)"/><path d="M0-94V94M-76-60L0-20L76-60M-70 24L0-20L70 24" fill="none" stroke="'+PG+'" stroke-width="1" opacity=".7"/><path d="'+STAR+'" fill="'+HL+'" transform="translate(0 -20) scale(.3)"/>'));}
  function word(s,t,d){var fs=Math.min(52,W/12);at({x:W/2,y:H*(kind==="ult"?.89:.82)},W,fs*1.6,"text-align:center;filter:drop-shadow(0 2px 0 "+SH+") drop-shadow(0 0 12px "+MG+");",[[-50,0,0,1,1,0],[0,0,0,1,1,1],[8,0,0,1,1,1],[50,0,0,1,1,0]],d,t,'<span style="font:italic 900 '+fs+'px/'+fs*1.6+'px Times New Roman,serif;letter-spacing:.04em;background:linear-gradient(180deg,'+HL+' 25%,'+BG+' 48%,'+DG+' 56%,'+RG+' 68%,'+PG+');-webkit-background-clip:text;background-clip:text;color:transparent">'+s+"</span>");}
  function godrays(cx,cy,t,d,turn){an(el("position:absolute;left:"+cx+"px;top:"+cy+"px;width:240vmax;height:240vmax;margin:-120vmax;background:repeating-conic-gradient("+PG+"00 0deg,"+PG+"38 2.5deg,"+PG+"00 5deg,"+PG+"00 14deg,"+RG+"24 17deg,"+RG+"00 20deg,"+RG+"00 31deg);-webkit-mask:radial-gradient(#000 4%,transparent 58%);mask:radial-gradient(#000 4%,transparent 58%)"),[{transform:"rotate(0deg) scale(.6)",opacity:0},{opacity:1,offset:.25},{opacity:1,offset:.72},{transform:"rotate("+turn+"deg) scale(1.15)",opacity:0}],d,t);}
  var ang=Math.atan2(b.y-a.y,b.x-a.x)*57.3,end=1000;
  if(kind==="basic"){var r0=-30+rnd(0,16);lit(a,100,0,420);slash(b,200,r0,0,400);slash(b,150,150,170,360);scar(b,150,r0-8,190);scar(b,110,48,330);hit(b,220,.8);end=950;}
  else if(kind==="basic_enhanced"){godrays(b.x,b.y,200,900,30);lit(a,130,0,700);seal(a,150,0,800,70);
    blade(b,230,0,520,[[-90,-140,-75,.6,.6,0],[-60,-110,-60,1,1,1],[20,0,115,1,1,1],[35,20,130,1,1,0]]);slash(b,330,75,220,460);slash(b,260,-25,330,400);scar(b,230,58,330);scar(b,180,-38,420);hit(b,290,1.4);shock(b,230,320,620,.5);cracks(b,260,320,800);crystals(b,lite?6:11,140,320,700);end=1200;}
  else if(kind==="skill"){ /* rings, geometry, infuse, strike, shockwave, crystals to dust */
    lit(a,140,0,1100);gather(a,170,0,520);seal(a,220,100,1150,110);ring(a,190,200,700,.36);ring(a,230,430,700,.36);coil(a,190,250,800);
    blade(a,160,300,700,[[20,20,ang+90,.2,.2,0],[30,-10,ang+60,1,1,1],[30,-10,ang+50,1.12,1.12,1],[b.x-a.x,b.y-a.y,ang+90,1,1,0]]);
    slash(b,340,ang,880,460);slash(b,260,ang+105,990,420);scar(b,220,ang-35,990);hit(b,950,1.35);bloom(b,260,950,380);shock(b,210,1000,640,.5);shock(b,250,1100,700);crystals(b,lite?8:16,165,1020,820);cracks(b,230,980,900);seal(b,200,1050,900,-80);dust(b,N*2,150,1380,760,-40);end=2200;}
  else if(kind==="skill_enhanced"){godrays(a.x,a.y,0,1500,40);lit(a,160,0,1200);gather(a,190,0,350);seal(a,230,0,900,120);coil(a,210,60,700);
    for(var j=0;j<3;j++){slash(b,300+j*50,[50,-50,92][j],320+j*170,460);scar(b,240,[35,-40,88][j],360+j*170);}
    hit(b,360,1);hit(b,700,1.7);bloom(b,320,700,400);shock(b,280,720,680,.5);shock(b,300,800,650);crystals(b,lite?10:20,200,710,850);cracks(b,320,700,860);seal(b,300,620,950,90);word("Scorching Nightfall",250,1100);T.slice(1).forEach(function(p){slash(p,300,50,320,460);slash(p,350,-50,490,460);scar(p,240,35,360);hit(p,360,1);hit(p,700,1.7);shock(p,280,720,680,.5);});end=1600;}
  else if(kind==="counter"){bloom(a,190,0,280);lit(a,120,0,500);shield(a,150,0,620);ring(a,150,0,420);rays(a,lite?8:14,130,0,340);
    slash(b,230,ang+180,200,360);slash(b,170,ang+25,270,300);scar(b,180,ang+150,260);hit(b,260,.95);crystals(b,lite?6:10,100,270,620);end=1000;}
  else if(kind==="last"){godrays(b.x,b.y,0,1850,45);lit(a,140,0,900);gather(b,270,0,500);seal(b,340,100,1500,120);coil(b,260,100,800);
    blade({x:b.x,y:b.y-140},300,200,620,[[0,-260,180,1,1,0],[0,-120,180,1,1,1],[0,-100,180,1.1,1.1,1],[0,80,180,1,1,0]]);
    slash(b,440,90,760,520);slash(b,360,28,860,450);slash(b,360,-28,940,450);scar(b,300,90,830);hit(b,800,2);bloom(b,420,800,460);shock(b,360,830,760,.45);shock(b,330,900,700);crystals(b,lite?12:24,240,830,900);cracks(b,380,800,1000);word("The Last Stand",500,1300);end=1900;}
  else{ /* Rekindle: full-viewport golden cinematic (awaken, cut-in, gather, strike, impact, afterglow) */
    var P={x:W/2,y:H*.45},F={x:0,y:0};T.forEach(function(p){F.x+=p.x/T.length;F.y+=p.y/T.length;});
    /* 1. awakening */
    an(el("position:absolute;inset:0;background:radial-gradient(circle at 50% 45%,"+DG+" 0,"+BZ+" 24%,"+SH+" 58%,#120d05 100%)"),[{opacity:0},{opacity:.82,offset:.08},{opacity:.97,offset:.18},{opacity:.97,offset:.6},{opacity:.55,offset:.7},{opacity:.3,offset:.82},{opacity:0,offset:.98},{opacity:0}],4650,0,"linear");
    godrays(P.x,P.y,120,3300,55);
    for(var i=0;i<(lite?4:7);i++){var bx=W*(i+.5)/(lite?4:7);an(el("position:absolute;left:"+bx+"px;top:-20vh;width:"+rnd(14,46)+"px;height:140vh;transform-origin:50% 0;background:linear-gradient("+HL+"cc,"+RG+"44 55%,transparent)"),[{transform:"rotate("+rnd(18,30)+"deg) scaleY(.2)",opacity:0},{transform:"rotate("+rnd(14,24)+"deg) scaleY(1)",opacity:rnd(.25,.6),offset:.5},{transform:"rotate("+rnd(8,18)+"deg) scaleY(1)",opacity:0}],rnd(1100,1600),150+i*110);}
    at(P,S*1.15,S*1.15,"border-radius:50%;background:radial-gradient("+PG+"cc 0,"+RG+"77 22%,"+MG+"33 45%,transparent 68%)",[[0,0,0,.2,.2,0],[0,0,0,.55,.55,.7],[0,0,0,.5,.5,.5],[0,0,0,.8,.8,.85],[0,0,0,.72,.72,.65],[0,0,0,1,1,1],[0,0,0,1.25,1.25,1],[0,0,0,1.5,1.5,0]],3100,100);
    for(var k=0;k<(lite?30:75);k++){var z=rnd(2,k%9?5:10),x0=rnd(0,W),y0=rnd(0,H);at({x:x0,y:y0},z,z,"border-radius:50%;background:"+[RG,PG,MG,HL,CH][k%5]+";box-shadow:0 0 "+z+"px "+RG,[[0,20,0,1,1,0],[rnd(-15,15),0,0,1,1,rnd(.5,1)],[rnd(-25,25),-20,0,.6,.6,.3],[rnd(-35,35),-50,0,1,1,.9],[rnd(-45,45),-80,0,.3,.3,0]],rnd(1900,2600),rnd(0,650));}
    ring(P,S*.55,250,1000);ring(P,S*.7,560,1100,.34);
    /* 2. cut-in: layered parallax behind the portrait */
    var big=S*1.3;
    function mand(s,t,d,turn,op){at(P,s,s,"",[[0,0,0,.6,.6,0],[0,0,turn*.25,1,1,op],[0,0,turn*.75,1.06,1.06,op],[0,0,turn,1.3,1.3,0]],d,t,svg(circ(98,MG,.8)+ticks(97,72,3,MG)+circ(80,M,1.8,'stroke-dasharray="46 6 4 6"')+'<polygon points="0,-80 69,40 -69,40" fill="none" stroke="'+MG+'" stroke-width=".8"/><polygon points="0,80 69,-40 -69,-40" fill="none" stroke="'+MG+'" stroke-width=".8"/>'+circ(56,CH,.6,'stroke-dasharray="2 4"')+circ(40,DG,1.6)));}
    mand(big*1.25,500,2500,60,.55);mand(big*.92,620,2350,-110,.8);
    at(P,S*.92,S*.92,"filter:drop-shadow(0 0 14px "+RG+");",[[0,0,0,.4,.4,0],[0,0,20,.9,.9,1],[0,0,55,1,1,1],[0,0,80,1.22,1.22,1],[0,0,95,1.7,1.7,0]],2350,650,svg(circ(92,MG,9,'opacity=".3"')+circ(90,M,4.5)+circ(83,HL,.9)+circ(97,PG,.7)+ticks(88,60,4,HL)));
    var floatN=lite?7:16;for(var f=0;f<floatN;f++){var side=f%2?1:-1,fz=rnd(10,30),fp={x:P.x+side*rnd(W*.18,W*.48),y:rnd(H*.08,H*.85)};at(fp,fz,fz*2,f%3?"":"filter:blur(2px);",[[side*30,30,rnd(-30,30),.5,.5,0],[0,0,rnd(-30,30),1,1,1],[-side*fz,-fz*2,rnd(-60,60),1,1,.9],[-side*fz*3,-fz*3,rnd(-90,90),.3,.3,0]],2300,700+f*45,'<svg viewBox="0 0 20 40" width="100%" height="100%"><path d="M10 0L20 14L10 40L0 14Z" fill="'+M+'"/><path d="M10 0L20 14L10 18Z" fill="'+HL+'"/><path d="M10 18L20 14L10 40Z" fill="'+DG+'"/></svg>');}
    var h=Math.min(H*.64,W*1.05),w=h*.72;
    if(o.img){var pic=at(P,w,h,"overflow:hidden;clip-path:polygon(14% 0,100% 0,86% 100%,0 100%);background:"+SH+";",[[-60,0,0,1,1,0],[0,0,0,1,1,1],[0,0,0,1.06,1.06,1],[0,0,0,1.13,1.13,1],[40,0,0,1.2,1.2,0]],2250,750);
      var im=document.createElement("img");im.alt="";im.style.cssText="width:100%;height:100%;object-fit:cover;object-position:50% 20%";im.src=o.img;pic.appendChild(im);
      el("position:absolute;inset:0;mix-blend-mode:screen;background:linear-gradient(90deg,"+RG+"88,transparent 22%,transparent 78%,"+RG+"88),linear-gradient(transparent 68%,"+MG+"88)","",pic);
      an(el("position:absolute;inset:0;mix-blend-mode:screen;background:linear-gradient(112deg,transparent 36%,"+MG+"66 43%,"+HL+"dd 49%,"+PG+"88 53%,transparent 62%,transparent 66%,"+HL+"88 68%,transparent 70%)","",pic),[{transform:"translateX(-100%)"},{transform:"translateX(100%)"}],800,1100,"ease-in-out");
      at(P,w,h,"",[[-60,0,0,1,1,0],[0,0,0,1,1,1],[0,0,0,1.06,1.06,1],[0,0,0,1.13,1.13,1],[40,0,0,1.2,1.2,0]],2250,750,'<svg viewBox="0 0 100 100" preserveAspectRatio="none" width="100%" height="100%" style="overflow:visible"><path d="M14 0H100L86 100H0Z" fill="none" stroke="'+M+'" stroke-width="5" vector-effect="non-scaling-stroke"/><path d="M14 0H100L86 100H0Z" fill="none" stroke="'+HL+'" stroke-width="1.2" vector-effect="non-scaling-stroke"/></svg>');}
    twinkle(P,lite?9:20,Math.min(W*.45,S*.7),H*.38,800,1300,34);
    /* 3. energy gathering */
    var bp={x:P.x+Math.min(w*.62,W*.36),y:P.y};
    blade(bp,h*.86,1350,1500,[[0,80,16,.7,.7,0],[0,0,16,1,1,1],[0,-8,13,1.04,1.04,1],[0,-18,4,1.1,1.1,1],[0,-30,-48,1.18,1.18,0]]);
    coil(bp,h*.75,1850,900);gather(P,S*.75,1750,750);gather(P,S*.55,2050,650);gather(bp,S*.32,2150,550);
    rays(P,lite?10:22,Math.max(W,H)*.6,2300,520);star({x:bp.x,y:bp.y-h*.34},S*.28,2480,440);bloom(P,S*1.5,2500,520);
    /* 4. ultimate strike */
    var L=Math.max(W,H)*1.05,Q={x:W/2,y:H/2};
    slash(Q,L,-24,2720,620);slash(Q,L*.8,-14,2830,560);slash(Q,L*.62,-34,2930,520);
    [[HL,3.5,0],[RG,9,70],[BZ,18,130]].forEach(function(v,n){var e=at(Q,L,L*.6,"",[[0,0,-20,1,1,1],[0,0,-20,1.04,1.04,1],[0,0,-20,1.1,1.1,0]],700,2740+v[2],svg('<path d="M-112 '+(62+n*9)+'C-50 '+(10+n*9)+' 10 '+(-70+n*9)+' 112 '+(-58+n*9)+'" fill="none" stroke="'+v[0]+'" stroke-width="'+v[1]*.5+'" stroke-linecap="round" pathLength="100" stroke-dasharray="100 100"/>'));an(e.querySelector("path"),[{strokeDashoffset:100},{strokeDashoffset:0}],240,2740+v[2]);});
    (function(){var h2="",n2=lite?6:9;for(var n=0;n<n2;n++){var q=n*6.283/n2+rnd(-.3,.3),x=Math.cos(q)*rnd(4,14),y=Math.sin(q)*rnd(4,14),d2="M"+x.toFixed(0)+" "+y.toFixed(0),fk="",len=rnd(3,6);for(var j=0;j<len;j++){var k=q+rnd(-.8,.8);x+=Math.cos(k)*rnd(9,20);y+=Math.sin(k)*rnd(9,20);d2+="L"+x.toFixed(0)+" "+y.toFixed(0);if(j==1)fk="M"+x.toFixed(0)+" "+y.toFixed(0)+"l"+(Math.cos(q+1)*14).toFixed(0)+" "+(Math.sin(q+1)*14).toFixed(0)+"l"+(Math.cos(q+.4)*12).toFixed(0)+" "+(Math.sin(q+.4)*12).toFixed(0);}
        [[BZ,4.5],[RG,2],[HL,.8]].forEach(function(v){h2+='<path d="'+d2+fk+'" fill="none" stroke="'+v[0]+'" stroke-width="'+v[1]+'" stroke-linejoin="bevel" vector-effect="non-scaling-stroke"/>';});}
      at(Q,W,H,"filter:drop-shadow(0 0 6px "+MG+");",[[0,0,0,.5,.5,0],[0,0,0,1,1,1],[0,0,0,1.02,1.02,.85],[0,0,0,1.08,1.08,0]],850,2850,'<svg viewBox="-100 -100 200 200" preserveAspectRatio="none" width="100%" height="100%" style="overflow:visible">'+h2+"</svg>");})();
    for(var s=0;s<(lite?8:18);s++){var u=s/(lite?7:17);star({x:W*u+rnd(-20,20),y:H*(.72-.44*u)+rnd(-50,50)},rnd(20,54),2860+u*220,620);}
    /* 5. golden impact on every target */
    T.forEach(function(p,n){var t=3060+n*60;slash(p,300,n%2?38:-24,t-130,420);lit(p,190,t,900);bloom(p,330,t,460);star(p,230,t,520);shock(p,290,t+20,760,.5);ring(p,250,t+120,700);rays(p,lite?9:18,210,t,520);crystals(p,lite?7:15,210,t+20,900);cracks(p,340,t,1250);dust(p,N*2,170,t+200,1200,60);});
    bloom(F,S*1.05,3060,500);word("Rekindle",900,1500);word("Inferno Mode",3250,1150);
    /* 6. afterglow */
    for(var n=0;n<(lite?24:60);n++){var m=rnd(2,6);at({x:rnd(0,W),y:rnd(-40,H*.62)},m,n%4?m:m*2.4,"background:"+[RG,PG,MG,CH,BG][n%5]+";border-radius:50%;box-shadow:0 0 "+m*1.6+"px "+MG,[[0,0,0,1,1,0],[rnd(-12,12),40,60,1,1,1],[rnd(-18,18),90,120,.5,.5,.35],[rnd(-22,22),140,180,1,1,.9],[rnd(-26,26),200,240,.2,.2,0]],rnd(850,1150),3300+rnd(0,300));}
    twinkle(Q,lite?8:18,W*.45,H*.4,3500,600,28);ring(P,S*.9,3300,1100);
    end=4700;}
  setTimeout(function(){R.remove();},end+D);
};
