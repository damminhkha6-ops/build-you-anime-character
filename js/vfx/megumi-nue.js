
/* Megumi skill (Nue). Display only: reads card positions, draws on its own canvas. */
window.gaNue=function(o){
  var box=o.box;if(!box||o.level==="off"||!o.to.length)return null;
  var calm=o.level==="reduced",W=box.clientWidth,H=box.clientHeight,a=o.from||{x:W/2,y:H*.7},to=o.to;
  var cv=document.createElement("canvas"),dpr=Math.min(1.5,window.devicePixelRatio||1),g=cv.getContext("2d"),raf=0,end=0,TAU=Math.PI*2,HIT=1500,DUR=2500;
  cv.className="mg-nue";cv.width=W*dpr;cv.height=H*dpr;cv.style.cssText="position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:29";box.appendChild(cv);
  var mx=to.reduce(function(n,p){return n+p.x},0)/to.length,my=to.reduce(function(n,p){return n+p.y},0)/to.length;
  var S=Math.max(.6,Math.min(1.35,W/900)),sky=Math.max(150*S,my-190*S);
  function k(t,s,e){return Math.max(0,Math.min(1,(t-s)/(e-s)));}
  function out(u){return 1-Math.pow(1-u,3);}
  function rnd(n){var x=Math.sin(n*91.7)*43758.5;return x-Math.floor(x);}
  function oval(x,y,rx,ry,c){g.fillStyle=c;g.beginPath();g.ellipse(x,y,Math.max(0,rx),Math.max(0,ry),0,0,TAU);g.fill();}
  function glow(x,y,r,c,al){var q=g.createRadialGradient(x,y,0,x,y,r);q.addColorStop(0,c);q.addColorStop(1,"transparent");g.globalAlpha=al;oval(x,y,r,r,q);g.globalAlpha=1;}
  function bolt(x1,y1,x2,y2,w,seed,al){var p=[[x1,y1]],i,dx=x2-x1,dy=y2-y1,L=Math.hypot(dx,dy)||1;
    for(i=1;i<9;i++){var j=(rnd(seed+i)-.5)*Math.min(52,L*.22);p.push([x1+dx*i/9-dy/L*j,y1+dy*i/9+dx/L*j]);}p.push([x2,y2]);
    g.globalAlpha=al;g.lineJoin="round";g.lineCap="round";
    [["#6d28d9",w*4],["#38bdf8",w*2.2],["#ffffff",w]].forEach(function(s){g.strokeStyle=s[0];g.lineWidth=s[1];g.beginPath();p.forEach(function(q,n){n?g.lineTo(q[0],q[1]):g.moveTo(q[0],q[1]);});g.stroke();});g.globalAlpha=1;}
  function feather(x,y,ang,len,wid,fill){g.save();g.translate(x,y);g.rotate(ang);g.beginPath();g.moveTo(0,-wid/2);g.quadraticCurveTo(len*.65,-wid,len,0);g.quadraticCurveTo(len*.6,wid*.7,0,wid/2);g.closePath();
    g.fillStyle=fill;g.fill();g.strokeStyle="#8b9cff";g.lineWidth=1.1;g.stroke();g.beginPath();g.moveTo(3,0);g.lineTo(len*.85,0);g.strokeStyle="#c4b5fd66";g.stroke();g.restore();}
  function wing(side,flap,open,t){g.save();g.scale(side,1);g.translate(24,-6);g.rotate(flap);var i,u;
    for(i=0;i<11;i++){u=i/10;feather(30+u*118*open,-18-Math.sin(u*2.6)*38*open,1.55-u*1.5*open,(58+u*52)*(.4+.6*open),17,i%2?"#16103a":"#221a55");}
    for(i=0;i<8;i++){u=i/7;feather(14+u*104*open,-20-Math.sin(u*2.5)*34*open,1.5-u*1.05,42+u*20,15,"#2e2670");}
    g.beginPath();g.moveTo(0,0);g.quadraticCurveTo(60*open,-78*open,150*open,-42*open);g.quadraticCurveTo(80*open,-36*open,10,16);g.closePath();g.fillStyle="#0c0824";g.fill();g.strokeStyle="#a5b4fc";g.lineWidth=2.5;g.stroke();
    if(open>.7)bolt(6,-6,145*open,-42*open,1.2,Math.floor(t/90)+side*7,.85);g.restore();}
  function nue(x,y,sc,open,t){var flap=Math.sin(t/120)*.2-(k(t,1280,1420)-k(t,1420,1540)*1.7)*.55;
    g.save();g.translate(x,y);g.scale(sc,sc);glow(0,0,170,"#4f46e5",.5);wing(-1,flap,open,t);wing(1,flap,open,t);
    for(var i=-3;i<=3;i++)feather(i*6,34,1.571-i*.17,66-Math.abs(i)*7,15,"#1b1447");
    [-1,1].forEach(function(s){g.strokeStyle="#e9d27a";g.lineWidth=5;g.lineCap="round";g.beginPath();g.moveTo(s*13,30);g.lineTo(s*20,54);g.stroke();
      g.lineWidth=2.5;[-9,0,9].forEach(function(d){g.beginPath();g.moveTo(s*20,54);g.quadraticCurveTo(s*20+d,62,s*20+d*1.3,72);g.stroke();});});
    oval(0,8,31,40,"#120c32");for(i=0;i<12;i++)feather((i%4-1.5)*13,-12+Math.floor(i/4)*15,1.571+(i%4-1.5)*.12,19,11,"#2a2163");
    /* skull mask */
    g.beginPath();g.moveTo(0,-68);g.bezierCurveTo(30,-66,33,-36,20,-24);g.lineTo(8,-18);g.lineTo(0,-2);g.lineTo(-8,-18);g.lineTo(-20,-24);g.bezierCurveTo(-33,-36,-30,-66,0,-68);
    g.fillStyle="#eeeaf8";g.fill();g.strokeStyle="#1b1238";g.lineWidth=3;g.stroke();
    g.fillStyle="#1b1238";[-1,1].forEach(function(s){g.beginPath();g.moveTo(s*5,-42);g.quadraticCurveTo(s*18,-56,s*26,-44);g.quadraticCurveTo(s*16,-30,s*5,-42);g.fill();
      glow(s*15,-43,13,"#fde047",.9);oval(s*15,-43,4.5,3,"#fff7b0");});
    g.strokeStyle="#b45309";g.lineWidth=2;g.beginPath();g.moveTo(0,-66);g.lineTo(0,-47);g.moveTo(-9,-20);g.quadraticCurveTo(0,-12,9,-20);g.stroke();
    [-1,0,1].forEach(function(s){feather(s*11,-62,-1.571+s*.55,30,10,"#31207a");});g.restore();}
  function frame(now){if(!cv.isConnected)return;if(!end)end=now;var t=now-end,i,u,fade=1-k(t,2150,DUR);
    g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,W,H);
    g.globalAlpha=.62*k(t,0,350)*fade;g.fillStyle="#070316";g.fillRect(0,0,W,H);g.globalAlpha=1;
    /* shadow pool and incantation under Megumi */
    u=out(k(t,0,400))*(1-k(t,900,1300));
    if(u>0){oval(a.x,a.y+55*S,95*S*u,28*S*u,"#05010d");for(i=0;i<3;i++){var r=((t/500+i/3)%1);g.strokeStyle="#7c3aed";g.lineWidth=2;g.globalAlpha=(1-r)*u;g.beginPath();g.ellipse(a.x,a.y+55*S,120*S*r,36*S*r,0,0,TAU);g.stroke();}g.globalAlpha=1;
      for(i=0;i<(calm?8:18);i++){var q=(t/700+rnd(i))%1;oval(a.x+(rnd(i+3)-.5)*130*S,a.y+55*S-q*130*S,3*(1-q)*u,9*(1-q)*u,i%3?"#8b5cf6":"#38bdf8");}}
    /* storm */
    var storm=out(k(t,150,800))*fade;
    for(i=0;i<(calm?14:30);i++){var an=i*.83+t/1100,rr=(40+rnd(i)*190)*S*(1.35-storm*.35);glow(mx+Math.cos(an)*rr,sky-55*S+Math.sin(an)*rr*.27,(48+rnd(i+9)*40)*S,i%3?"#1e1550":"#3b2a86",storm*.85);}
    if(t>600&&t<HIT)for(i=0;i<(calm?2:5);i++){var s=Math.floor(t/110)+i*13;bolt(mx+(rnd(s)-.5)*380*S,sky-(60+rnd(s+1)*50)*S,mx,sky-45*S,1,s,.7*k(t,600,1400));}
    /* portal, then Nue bursts out */
    u=out(k(t,350,650))*(1-k(t,900,1200));if(u>0){glow(mx,sky,130*S*u,"#7c3aed",.9);oval(mx,sky,96*S*u,40*S*u,"#020007");g.strokeStyle="#a78bfa";g.lineWidth=3;g.beginPath();g.ellipse(mx,sky,96*S*u,40*S*u,0,t/200,t/200+5);g.stroke();}
    u=out(k(t,600,1100));if(u>0){g.globalAlpha=1;var leave=k(t,1950,2350);if(fade>0&&leave<1){g.save();g.globalAlpha=1-leave;nue(mx,sky+Math.sin(t/230)*6-leave*130*S,S*(.15+.85*u)*(1-leave*.3),out(k(t,750,1150)),t);g.restore();}}
    /* loose feathers */
    if(t>900)for(i=0;i<(calm?6:16);i++){u=((t-900)/1100+rnd(i))%1;g.globalAlpha=(1-u)*fade;feather(mx+(rnd(i+2)-.5)*320*S+Math.sin(u*7+i)*14,sky-20*S+u*200*S,u*5+i,17*S,6,"#4338ca");}g.globalAlpha=1;
    /* divine thunder */
    var h=t-HIT;
    if(h>-90&&h<520){var al=1-k(h,260,520),sd=Math.floor(t/70);to.forEach(function(p,n){bolt(mx,sky-10*S,p.x,p.y+20,h<200?5*S:2.5*S,sd+n*31,al);
      [.35,.65].forEach(function(f,m){var bx=mx+(p.x-mx)*f,by=sky+(p.y-sky)*f;bolt(bx,by,bx+(m?70:-70)*S,by+55*S,1.3,sd+m+n,al);});glow(p.x,p.y,90*S,"#e0f2fe",al*.9);});
      if(!calm&&h>0&&h<110){g.globalAlpha=.35*(1-h/110);g.fillStyle="#dbeafe";g.fillRect(0,0,W,H);g.globalAlpha=1;}}
    if(h>0)to.forEach(function(p,n){u=out(k(h,0,550));g.globalAlpha=1-u;g.strokeStyle="#bae6fd";g.lineWidth=6*(1-u)+1;g.beginPath();g.ellipse(p.x,p.y+55*S,150*S*u,46*S*u,0,0,TAU);g.stroke();g.globalAlpha=1;
      var c=1-k(h,500,900);for(var j=0;j<7;j++){var an=j*.9+n,len=(50+rnd(j+n)*55)*S*out(k(h,0,180));bolt(p.x,p.y+55*S,p.x+Math.cos(an)*len,p.y+55*S+Math.sin(an)*len*.3,.9,j+n*5,c);}
      if(h<900)for(j=0;j<(calm?2:4);j++){var s=Math.floor(t/120)+j*7+n;bolt(p.x+(rnd(s)-.5)*110*S,p.y+(rnd(s+1)-.5)*120*S,p.x+(rnd(s+2)-.5)*110*S,p.y+(rnd(s+3)-.5)*120*S,.8,s,c);}});
    if(t<DUR)raf=requestAnimationFrame(frame);else cv.remove();}
  raf=requestAnimationFrame(frame);
  return{impact:HIT,dur:DUR,stop:function(){cancelAnimationFrame(raf);cv.remove();}};
};
