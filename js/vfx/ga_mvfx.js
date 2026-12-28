
window.GA_MVFX=function(kind,from,ts,img,wait,opt){
  if(!from||!document.body.animate)return;
  opt=opt||{};wait=wait||0;
  var gfxT=window.GaP2?GaP2.tier():"high",calm=matchMedia("(prefers-reduced-motion: reduce)").matches,lite=opt.lite||gfxT!=="high",W=innerWidth,H=innerHeight,M=Math.min(W,H),PI=Math.PI;
  var o=document.createElement("div");o.className="mvx";o.setAttribute("aria-hidden","true");document.body.appendChild(o);
  if(!ts.length)ts=[{x:W/2,y:H*.3}];
  function T(x,y,s,r,sy){return"translate(-50%,-50%) translate("+x+"px,"+y+"px) rotate("+(r||0)+"deg) scale("+s+","+(sy==null?s:sy)+")";}
  /* frames: [x, y, scale, rotation, opacity] */
  function fx(p,w,h,css,fr,dur,d,html){
    var e=document.createElement("i");e.style.cssText="left:"+p.x+"px;top:"+p.y+"px;width:"+w+"px;height:"+h+"px;opacity:0;"+(gfxT==="high"?css:css.replace(/filter:drop-shadow\([^)]*\)\)?;?/,""));if(html)GA_html(e,html);o.appendChild(e);
    if(calm){var m=fr[fr.length>2?1:0],t=T(m[0],m[1],m[2],m[3]);fr=[[0,0,0,0,0],[0,0,0,0,.8],[0,0,0,0,0]].map(function(f){return{transform:t,opacity:f[4]};});}
    else fr=fr.map(function(f){return{transform:T(f[0],f[1],f[2],f[3]),opacity:f[4]};});
    e.animate(fr,{duration:dur,delay:wait+(d||0),easing:"cubic-bezier(.25,.7,.35,1)",fill:"forwards"});return e;
  }
  function svg(b){return'<svg viewBox="-50 -50 100 100">'+b+'</svg>';}
  var FLAME="M0-46C6-26 26-20 20 8C17 30 6 40 0 42C-14 40-26 24-18 4C-14-6-8-8-8-20C-1-14 2-8 1 0C9-12 6-30 0-46Z";
  function flame(p,size,d,dur,x,y,r){fx(p,size,size,"filter:drop-shadow(0 0 6px #ff3b00)",[[x||0,(y||0)+12,.2,r||0,0],[x||0,y||0,1,r||0,1],[x||0,(y||0)-size*.7,.4,(r||0)+12,0]],dur,d,svg('<path d="'+FLAME+'" fill="#ff5a1e"/><path d="'+FLAME+'" fill="#ffd35a" transform="translate(0 14) scale(.55)"/>'));}
  /* original sun emblem: two ray crowns and three rings */
  function sun(p,size,fr,dur,d){
    var rays="";for(var i=0;i<16;i++)rays+='<path d="M-3-30L0-'+(i%2?41:50)+'L3-30Z" fill="'+(i%2?"#ff7a1e":"#ffd35a")+'" transform="rotate('+i*22.5+')"/>';
    fx(p,size,size,"filter:drop-shadow(0 0 10px #ff6a00)",fr,dur,d,svg(rays+'<circle r="28" fill="none" stroke="#fff1a8" stroke-width="2"/><circle r="21" fill="none" stroke="#ffb12e" stroke-width="3" stroke-dasharray="9 5"/><circle r="13" fill="none" stroke="#fff8e8" stroke-width="1.5" stroke-dasharray="3 3"/>'));
  }
  function sparks(p,d,k,n){if(gfxT==="low")n=Math.ceil(n/2);for(var i=0;i<n;i++){var a=i*2*PI/n+i%3*.2,r=(55+i%4*22)*k;fx(p,4,i%2?16:9,"border-radius:4px;background:"+(i%3?"#ffb12e":"#fff1a8"),[[0,0,1,a*180/PI+90,1],[Math.cos(a)*r*.7,Math.sin(a)*r*.7,1,a*180/PI+90,1],[Math.cos(a)*r,Math.sin(a)*r+45*k,.2,a*180/PI+120,0]],600+i%3*120,d);}}
  function cracks(p,d,size,dur){fx({x:p.x,y:p.y+22},size,size*.42,"filter:drop-shadow(0 0 5px #ff6a00)",[[0,0,.2,0,0],[0,0,1,0,1],[0,0,1.05,0,.85],[0,0,1.05,0,0]],dur||900,d,'<svg viewBox="-50 -20 100 40" preserveAspectRatio="none"><path d="M0 0L-12 3-20-3-34 4-48 1M0 0L9-6 22-4 30-12M0 0L14 5 27 3 46 10M-12 3L-18 13-30 16M14 5L12 14 20 19" fill="none" stroke="#ffb12e" stroke-width="1.6"/></svg>');}
  function boom(p,d,k){
    fx(p,90*k,90*k,"border-radius:50%;background:radial-gradient(#fff 0 18%,#ffd35a 35%,#ff4a00 55%,transparent 70%)",[[0,0,.1,0,1],[0,0,1.1,0,1],[0,0,1.5,0,0]],480,d);
    [0,1].forEach(function(i){fx(p,110*k,110*k,"border-radius:50%;border:"+(6-i*3)+"px solid "+(i?"#ff5a1e":"#ffe08a"),[[0,0,.15,0,1],[0,0,1.2+i*.5,0,.8],[0,0,1.5+i*.6,0,0]],520,d+i*100);});
    [-1,0,1].forEach(function(i){flame(p,(i?48:76)*k,d+60+Math.abs(i)*70,650,i*30*k,-12*k,i*18);});
    sparks(p,d,k,lite?6:12);cracks(p,d,150*k);
  }
  /* layered crescent slash: dark, body and white-hot edges drawn in sequence */
  function slash(p,d,size,rot,flip){
    [["#b3200f",1.12],["#ff6a1e",1],["#fff4c2",.86]].forEach(function(c,i){fx(p,size*c[1],size*c[1],"filter:drop-shadow(0 0 7px #ff4a00)",[[0,0,.55,rot-110*flip,0],[0,0,1,rot,1],[0,0,1.12,rot+45*flip,0]],380,d+i*45,svg('<path d="M-42-18C-14-52 40-36 44 14C28-18-4-30-42-18Z" fill="'+c[0]+'"/>'));});
  }
  /* curved charge: two spinning fire wheels and a trail that follows the same arc */
  function charge(a,b,d,dur,k){
    var mx=(a.x+b.x)/2+(b.y-a.y)*.3,my=(a.y+b.y)/2-Math.abs(b.x-a.x)*.3-40,N=lite?8:14;
    function at(t){return{x:(1-t)*(1-t)*a.x+2*(1-t)*t*mx+t*t*b.x,y:(1-t)*(1-t)*a.y+2*(1-t)*t*my+t*t*b.y};}
    [0,1].forEach(function(w){var fr=[];for(var i=0;i<=6;i++){var t=i/6,q=at(t),n=at(Math.min(1,t+.08)),g=Math.atan2(n.y-q.y,n.x-q.x),off=w?-24*k:24*k;fr.push([q.x-a.x+Math.cos(g)*off,q.y-a.y+Math.sin(g)*off,1,i*240,i<6?1:0]);}
      fx(a,40*k,40*k,"border-radius:50%;border:6px dashed #ffd35a;box-shadow:0 0 14px #ff4a00,inset 0 0 10px #ff6a00",fr,dur,d);});
    for(var i=1;i<=N;i++){var t=i/N,q=at(t);flame(q,(22+t*24)*k,d+t*dur*.8,420,0,0,Math.atan2(b.y-a.y,b.x-a.x)*180/PI-90);}
    var g=Math.atan2(b.y-my,b.x-mx)*180/PI;
    [-12,12].forEach(function(y){fx({x:b.x-Math.cos(g*PI/180)*55,y:b.y-Math.sin(g*PI/180)*55+y},130*k,5,"border-radius:5px;background:linear-gradient(90deg,transparent,#ff4a00,#fff1a8)",[[0,0,.2,g,0],[0,0,1,g,1],[0,0,1,g,0]],600,d+dur*.8);});
  }
  var life=1400,hk=opt.hot?1.4:1;
  if(kind==="basic"){ts.forEach(function(t){
    fx(t,70,70,"border-radius:50%;border:2px solid #ffb12e",[[0,0,1.6,0,0],[0,0,.6,0,1],[0,0,.3,0,0]],180);
    slash(t,120,170,15,1);boom(t,300,.65*hk);});
  }else if(kind==="crucible"){ts.forEach(function(t){
    sun(t,190,[[0,0,.2,0,0],[0,0,1,90,.9],[0,0,1.3,160,0]],800);
    slash(t,100,240,-35,-1);slash(t,300,270,40,1);boom(t,480,1.3);boom({x:t.x+50,y:t.y-30},680,.7);});life=1700;
  }else if(kind==="ride"){ts.forEach(function(t,i){charge(from,t,i*80,480,1.15*hk);slash(t,440+i*80,230,160,-1);boom(t,520+i*80,1.1*hk);});life=1800;
  }else if(kind==="bike"){
    /* Flamestrider: summon -> curved drift -> sliding impact -> return */
    var t=ts[0],dir=t.x>=from.x?1:-1,a={x:from.x+dir*55,y:from.y},dx=t.x-a.x,dy=t.y-a.y,L=Math.hypot(dx,dy)||1,nx=-dy/L*dir,ny=dx/L*dir,bend=Math.min(150,W*.28);
    var c1={x:Math.max(30,Math.min(W-30,a.x+dx*.35+nx*bend)),y:a.y+dy*.35+ny*bend},c2={x:Math.max(30,Math.min(W-30,t.x-dx*.1+nx*bend*.9)),y:t.y-dy*.1+ny*bend*.9};
    function path(u){var v=1-u;return{x:v*v*v*a.x+3*v*v*u*c1.x+3*v*u*u*c2.x+u*u*u*t.x,y:v*v*v*a.y+3*v*v*u*c1.y+3*v*u*u*c2.y+u*u*u*t.y};}
    function head(u){var p=path(Math.max(0,u-.03)),q=path(Math.min(1,u+.03));return Math.atan2(q.y-p.y,q.x-p.x)*180/PI;}
    function linear(e){e.getAnimations().forEach(function(n){n.effect.updateTiming({easing:"linear"});});}
    var wheel=function(x){return'<g transform="translate('+x+' 14)"><g><circle r="15" fill="#1a0703" stroke="#ff7a1e" stroke-width="6" stroke-dasharray="11 4"/><path d="M-12 0H12M0-12V12" stroke="#ffe08a" stroke-width="2"/><circle r="4" fill="#fff8e8"/><animateTransform attributeName="transform" type="rotate" from="0" to="360" dur=".22s" repeatCount="indefinite"/></g></g>';};
    var body=svg('<path d="M-30-2Q-50-6-49 6Q-38 1-28 7Z" fill="#ff4a00"/>'+wheel(-25)+wheel(27)+'<path d="M-34 0L-16-13 2-8 16-20 30-17 38 2 24-5 12 8H-10Z" fill="#7a1608" stroke="#ffd35a" stroke-width="2.5" stroke-linejoin="round"/><path d="M16-20L23-31 31-29M-10 2L12 1" fill="none" stroke="#fff1a8" stroke-width="2.5"/>');
    var bw=110,flip=dir<0?-1:1,rest=flip<0?180:0;
    /* summon: wheels ignite one at a time, gold outline assembles */
    [-25,27].forEach(function(x,i){var q={x:a.x+x*flip*1.1,y:a.y+15};fx(q,38,38,"border-radius:50%;border:4px solid #ffb12e;box-shadow:0 0 16px #ff4a00",[[0,0,2,0,0],[0,0,1,0,1],[0,0,1,0,0]],380,i*130);sparks(q,i*130+60,.4,5);});
    fx(a,bw,bw,"filter:drop-shadow(0 0 4px #ffd35a)",[[0,0,1.5,rest,0],[0,0,1,rest,1],[0,0,1,rest,0]],480,90,svg('<path d="M-34 0L-16-13 2-8 16-20 30-17 38 2 24-5 12 8H-10Z M-40 14a15 15 0 1 0 30 0a15 15 0 1 0-30 0M12 14a15 15 0 1 0 30 0a15 15 0 1 0-30 0" fill="none" stroke="#ffd35a" stroke-width="1.5" stroke-dasharray="5 3"/>'));
    /* tyre mark + fire trail drawn along the real curve */
    var d="M"+a.x+" "+a.y+"C"+c1.x+" "+c1.y+" "+c2.x+" "+c2.y+" "+t.x+" "+t.y;
    var mark=fx({x:W/2,y:H/2},W,H,"",[[0,0,1,0,1],[0,0,1,0,1],[0,0,1,0,0]],1500,450,'<svg viewBox="0 0 '+W+' '+H+'">'+[["#2a0b02",22],["#ff4a00",12],["#ffe08a",3]].map(function(c){return'<path d="'+d+'" fill="none" stroke="'+c[0]+'" stroke-width="'+c[1]+'" stroke-linecap="round" pathLength="100" stroke-dasharray="100"/>';}).join("")+'</svg>');
    if(!calm)mark.querySelectorAll("path").forEach(function(p){p.animate([{strokeDashoffset:100},{strokeDashoffset:0}],{duration:500,delay:wait+450,easing:"linear",fill:"both"});});
    var go=[[0,0,1,rest,0,flip]],back=[];
    for(var i=0;i<=10;i++){var u=i/10,q=path(u),drift=u>.55?-dir*60*(u-.55)/.45:0;go.push([q.x-a.x,q.y-a.y,1,head(u)+drift,1,flip]);}
    for(var i=10;i>=0;i--){var u=i/10,q=path(u);back.push([q.x-a.x,q.y-a.y,1-(1-u)*.2,head(u)+180,i?1:0,-flip]);}
    linear(fx(a,bw,bw,"filter:drop-shadow(0 0 10px #ff4a00)",go,550,420,body));
    linear(fx(a,bw,bw,"filter:drop-shadow(0 0 8px #ff4a00)",back,520,1180,body));
    for(var i=1,n=lite?7:13;i<=n;i++){var u=i/n,q=path(u),at0=450+u*480;flame(q,(24+u*20)*hk,at0,500,0,0,head(u)-90);
      if(i%2)sparks({x:q.x,y:q.y+14},at0,.45,lite?3:5);
      fx(q,44,3,"background:linear-gradient(90deg,transparent,#fff1a8)",[[0,(i%2?-22:22),1,head(u),0],[0,(i%2?-22:22),1,head(u),1],[0,(i%2?-22:22),.3,head(u),0]],240,at0);}
    /* directional impact along the incoming heading */
    var h=head(1),r=h*PI/180;
    [-38,0,38].forEach(function(k){var g=r+k*PI/180;fx(t,(k?110:170)*hk,k?7:12,"background:linear-gradient(90deg,#fff8e8,#ff4a00,transparent);border-radius:8px",[[0,0,.1,h+k,1],[Math.cos(g)*60,Math.sin(g)*60,1,h+k,1],[Math.cos(g)*95,Math.sin(g)*95,.4,h+k,0]],330,950);});
    cracks(t,950,210*hk,900);boom(t,970,.8*hk);
    for(var i=0,n=lite?6:11;i<n;i++){var g=r+(i/(n-1)-.5)*2,R=60+i%3*35;fx(t,8+i%3*4,7+i%2*5,"background:#3a1206;border:2px solid #ff8a1e",[[0,0,1,0,1],[Math.cos(g)*R,Math.sin(g)*R-25,1,i*80,1],[Math.cos(g)*R*1.3,Math.sin(g)*R+45,.5,i*160,0]],650,960);}
    life=1950;
  }else if(kind==="skill"){
    /* Ring of Searing Radiance: awakening -> burning ring -> eruption from below -> aftershock */
    var feet={x:from.x,y:from.y+34};
    if(opt.card&&!calm)opt.card.animate([{transform:"scale(1)"},{transform:"scale(1.09)"},{transform:"scale(1)"}],{duration:700,delay:wait,composite:"add"});
    cracks(feet,60,170,1100);
    sun(from,150,[[0,0,1.5,-60,0],[0,0,1,30,.9],[0,0,1,80,0]],750);
    [0,1].forEach(function(i){fx(from,120+i*34,120+i*34,"border-radius:50%;border:2px "+(i?"dotted":"dashed")+" #ffd35a",[[0,0,.3,0,0],[0,0,1,i?-150:150,1],[0,0,1.1,i?-260:260,0]],700,i*90);});
    for(var i=0,n=lite?8:14;i<n;i++){var a=i*1.3,f=[];for(var j=0;j<=5;j++){var q=a+j*1.1;f.push([Math.cos(q)*48,50-j*24+Math.sin(q)*14,1-j*.1,0,j&&j<5?1:0]);}fx(from,9,18,"border-radius:50%;background:"+(i%2?"#ffd35a":"#ff5a1e")+";box-shadow:0 0 9px #ff4a00",f,650,i*25);}
    var tongues="",inner="";for(var i=0;i<14;i++)tongues+='<path d="'+FLAME+'" fill="'+(i%2?"#ff4a00":"#ff8a1e")+'" transform="rotate('+i*360/14+') translate(0 -36) scale(.26 .3)"/>';
    for(var i=0;i<10;i++)inner+='<path d="M-5-27Q6-40 0-47Q14-36 7-26Z" fill="#ffd35a" transform="rotate('+i*36+')"/>';
    fx(from,260,260,"filter:drop-shadow(0 0 12px #ff4a00)",[[0,0,.15,0,0],[0,0,1,70,1],[0,0,1.08,140,1],[0,0,.7,210,0]],1050,350,svg(tongues+'<circle r="34" fill="none" stroke="#ffb12e" stroke-width="5"/>'));
    fx(from,190,190,"filter:drop-shadow(0 0 8px #ffb12e)",[[0,0,.15,0,0],[0,0,1,-100,1],[0,0,1.08,-190,1],[0,0,.7,-260,0]],1050,380,svg(inner+'<circle r="30" fill="none" stroke="#fff1a8" stroke-width="2" stroke-dasharray="6 4"/>'));
    sun(from,100,[[0,0,.2,0,0],[0,0,1,60,1],[0,0,1,120,0]],800,450);
    var gap=Math.min(70,210/ts.length);
    ts.forEach(function(t,i){
      var d=i*gap,g={x:t.x,y:t.y+36},ph=150*hk;
      /* warning seal lies flat on the ground */
      fx(g,100,100,"filter:drop-shadow(0 0 7px #ff6a00)",[[0,0,1.4,0,0,.55],[0,0,1,0,1,.4],[0,0,1,0,1,.4],[0,0,1.1,0,0,.44]],720,560+d,svg('<circle r="46" fill="#ff5a1e33" stroke="#ffd35a" stroke-width="3"/><circle r="32" fill="none" stroke="#ffb12e" stroke-width="3" stroke-dasharray="8 6"/><path d="M0-28L7-7 28 0 7 7 0 28-7 7-28 0-7-7Z" fill="#fff1a8"/>'));
      cracks(g,620+d,160,950);
      var col=svg('<path d="M-26 50C-40 20-12 8-24-16C-8-8-12-30-2-50C4-24 20-28 14-6C30-20 34 18 24 50Z" fill="#ff4a00"/><path d="M-15 50C-22 22 0 14-8-18C8-4 4-20 8-30C12-4 24 14 14 50Z" fill="#ff9a1e"/><path d="M-7 50C-10 30 0 20 0 2C10 20 12 32 6 50Z" fill="#fff1a8"/>');
      fx(g,80*hk,ph,"filter:drop-shadow(0 0 10px #ff3b00)",[[0,0,1,0,0,.02],[0,-ph*.55,1,0,1,1.1],[0,-ph*.5,1.15,0,1,1],[0,-ph*.6,.3,0,0,1.2]],560,820+d,col).firstChild.setAttribute("preserveAspectRatio","none");
      [-1,1].forEach(function(s){fx({x:g.x,y:g.y-28},96,96,"",[[0,10,.3,0,0],[0,0,1,s*200,1],[0,-30,1.2,s*330,0]],520,860+d,svg('<path d="M-42 8C-40-32 20-46 40-10C16-28-24-22-42 8Z" fill="'+(s>0?"#ffd35a":"#ff6a1e")+'"/>'));
        flame({x:g.x+s*38,y:g.y-6},42*hk,890+d,480,s*16,-6,s*55);});
      for(var j=0;j<(lite?3:6);j++){var x=(j-2.5)*19;fx(g,9,8,"background:#3a1206;border:2px solid #ff8a1e",[[0,0,1,0,1],[x,-70-j%3*25,1,j*90,1],[x*1.6,10,.5,j*170,0]],600,860+d);}
      /* aftershock */
      fx(g,130,130,"border-radius:50%;border:5px solid #ffb12e;box-shadow:0 0 16px #ff4a00",[[0,0,.2,0,1,.08],[0,0,1.3,0,.9,.5],[0,0,1.8,0,0,.7]],430,1150+d);
      boom({x:t.x-34,y:t.y+14},1180+d,.3*hk);boom({x:t.x+36,y:t.y-4},1260+d,.28*hk);
      for(var j=0;j<(lite?3:7);j++)fx({x:g.x+(j-3)*13,y:g.y},4,4,"border-radius:50%;background:#ffd35a;box-shadow:0 0 6px #ff6a00",[[0,0,1,0,0],[j%2?8:-8,-40,1,0,1],[0,-90-j%3*20,.3,0,0]],600,1150+d+j*25);
    });
    life=2100;
}else if(kind==="ring"){
    sun(from,150*hk,[[0,0,.5,0,0],[0,0,1,90,1],[0,0,1,160,0]],650);
    ts.forEach(function(t,i){var d=200+i*110;sun({x:t.x,y:t.y+28},110*hk,[[0,0,.1,0,0],[0,0,1,70,1],[0,0,1.1,110,0]],450,d);
      for(var j=0;j<3;j++)flame({x:t.x+(j-1)*24,y:t.y+25},(j==1?100:65)*hk,d+220+j*50,550);
      boom(t,d+330,.6*hk);boom({x:t.x+18,y:t.y-20},d+520,.35*hk);});life=1600+ts.length*110;
  }else if(kind==="ult"){
    var c={x:W/2,y:H*.4},hit={x:0,y:0};ts.forEach(function(t){hit.x+=t.x/ts.length;hit.y+=t.y/ts.length;});
    fx({x:W/2,y:H/2},W,H,"background:radial-gradient(circle at 50% 40%,#5a1605dd,#0c0503ee 70%)",[[0,0,1,0,0],[0,0,1,0,1],[0,0,1,0,1],[0,0,1,0,1],[0,0,1,0,0]],2700);
    /* 1: motes rise, sun appears */
    for(var i=0,n=lite?14:30;i<n;i++){var x=(i*137%100)/100*W;fx({x:x,y:H+10},5+i%3*2,5+i%3*2,"border-radius:50%;background:#ffd35a;box-shadow:0 0 9px #ff8a00",[[0,0,1,0,0],[(from.x-x)*.5,(from.y-H)*.5-60,1,0,1],[from.x-x,from.y-H,.3,0,0]],800,i*22);}
    sun(c,M*.95,[[0,60,.1,0,0],[0,0,.8,40,.8],[0,0,1,110,.9],[0,0,1.25,160,0]],2100,150);
    /* 2: framed portrait, emblems, spiral into a fireball */
    if(img&&img.src){var pw=Math.min(W*.5,230),ph=Math.min(H*.45,310),pf=fx(c,pw,ph,"border:3px solid #ffd35a;border-radius:10px;overflow:hidden;box-shadow:0 0 0 6px #7a1d08,0 0 45px #ff6a00",[[-W*.5,0,.8,-6,0],[0,0,1,0,1],[0,0,1.06,0,1],[0,0,1.2,0,0]],1200,550);var im=new Image();im.src=img.src;im.style.cssText="width:100%;height:100%;object-fit:cover";pf.appendChild(im);}
    [-1,1].forEach(function(s){sun({x:W/2+s*M*.36,y:H*.22},M*.24,[[0,0,.1,0,0],[0,0,1,s*120,1],[0,0,.8,s*260,0]],1300,600);});
    var ball={x:W/2,y:H*.17};
    for(var i=0,n=lite?12:24;i<n;i++){var a=i*2*PI/n*3,f=[];for(var j=0;j<=5;j++){var r=(1-j/5)*M*.55,q=a+j*.8;f.push([Math.cos(q)*r,Math.sin(q)*r,1-j*.1,q*180/PI,j%5?1:0]);}fx(ball,12,32,"border-radius:50%;background:linear-gradient(#fff1a8,#ff4a00,transparent)",f,750,750+i*30);}
    var R=Math.min(M*.38,170);
    [0,1,2].forEach(function(i){fx(ball,R*(1.1+i*.35),R*(1.1+i*.35),"border-radius:50%;border:2px solid #ffb12e88;box-shadow:0 0 22px #ff6a0099",[[0,0,.5,0,0],[0,0,1.15,0,.8],[0,0,1.5,0,0]],500,1200+i*180);});
    var core=svg('<circle r="46" fill="#ff5a0f"/><circle r="31" fill="#ffc43a"/><circle r="15" fill="#fff8e8"/><path d="M-40-14L-18-8-12-26 2-6 26-22 20 2 42 10M-30 30L-10 12 6 30 16 12 30 28" fill="none" stroke="#fff1a8" stroke-width="3"/>');
    /* 3: hold, then launch */
    fx(ball,R,R,"filter:drop-shadow(0 0 28px #ff4a00)",[[0,0,.05,0,0],[0,0,.7,60,1],[0,0,1,120,1],[0,0,1.25,160,1],[0,-25,1.1,180,1]],1150,850,core);
    var dx=hit.x-ball.x,dy=hit.y-ball.y;
    fx(ball,R,R,"filter:drop-shadow(0 0 30px #ff4a00)",[[0,-25,1.1,0,1],[dx*.35,dy*.35-40,1.3,120,1],[dx,dy,1.6,300,1]],330,2000,core);
    fx({x:W/2,y:H/2},W,H,"background:#ffe7a0",[[0,0,1,0,0],[0,0,1,0,.8],[0,0,1,0,0]],380,2300);
    boom(hit,2300,3);
    ts.forEach(function(t,i){boom(t,2430+i*90,1.2);boom({x:t.x+(i%2?45:-45),y:t.y-25},2680+i*90,.7);});
    cracks(hit,2320,Math.min(W*.95,700),1300);
    for(var i=0,n=lite?8:18;i<n;i++){var x=(i*61%100-50)/100*W*.9;fx(hit,9+i%4*3,8+i%3*3,"background:#3a1206;border:2px solid #ff8a1e",[[0,0,1,0,1],[x*.6,-80-i%5*30,1,i*70,1],[x,90,.5,i*140,0]],950,2330+i%4*40);
      flame({x:hit.x+x*.8,y:hit.y+30+i%3*14},34+i%3*14,2650+i*25,800);}
    life=3700;
  }
  setTimeout(function(){o.remove();},wait+life+200);
};
