
(function(){
 if(!window.GA_VFX)return;
 var TAU=Math.PI*2,live=null,GOLD="#ffc53d",PALE="#fff6d0",VIO="#9b4dff",ORG="#ff7a1f";
 function rng(n){return function(){n=(n*16807)%2147483647;return n/2147483647;};}
 function cl(v){return v<0?0:v>1?1:v;}
 function seg(t,a,b){return cl((t-a)/(b-a));}
 function out(p){return 1-Math.pow(1-p,3);}
 function AugustaVFX(ev,api){
  if(live)live.stop();
  var W=innerWidth,H=innerHeight,small=W<700,dpr=Math.min(devicePixelRatio||1,small?1.25:1.75);
  var kind=ev.action==="ult"?"ult":ev.action==="skill"?"skill":"basic";
  var T={basic:900,skill:1900,ult:3800}[kind],speed=small&&kind==="ult"?1.3:1;
  var me=api.mid(ev.actorId)||{x:W*.3,y:H*.7};
  var ids=ev.enemyTargetIds.length?ev.enemyTargetIds:kind==="ult"?ev.enemies:ev.enemies.slice(0,1);
  var ts=ids.map(api.mid).filter(Boolean);if(!ts.length)ts=[{x:W*.5,y:H*.3}];
  var foe={x:0,y:0};ts.forEach(function(p){foe.x+=p.x/ts.length;foe.y+=p.y/ts.length;});
  var img=null;if(document.elementsFromPoint)document.elementsFromPoint(me.x,me.y).some(function(e){img=e.querySelector&&e.querySelector(".ga-art img");return img;});
  var c=document.createElement("canvas");c.width=W*dpr;c.height=H*dpr;
  c.style.cssText="position:fixed;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:2147483600";
  document.body.appendChild(c);var g=c.getContext("2d"),raf=0,t0=null,timer;
  function path(pts){g.beginPath();pts.forEach(function(p,i){g[i?"lineTo":"moveTo"](p[0],p[1]);});}
  function stroke(col,w,a){g.strokeStyle=col;g.lineWidth=w;g.globalAlpha=a;g.stroke();}
  function glow(x,y,r,col,a){if(r<1||a<=0)return;var q=g.createRadialGradient(x,y,0,x,y,r);q.addColorStop(0,col);q.addColorStop(1,"rgba(0,0,0,0)");g.globalAlpha=a;g.fillStyle=q;g.fillRect(x-r,y-r,r*2,r*2);}
  function fork(x1,y1,x2,y2,r,off,depth){
   var pts=[[x1,y1],[x2,y2]];
   for(var k=0;k<5;k++,off*=.55){for(var i=pts.length-1;i>0;i--){var a=pts[i-1],b=pts[i];pts.splice(i,0,[(a[0]+b[0])/2+(r()-.5)*off,(a[1]+b[1])/2+(r()-.5)*off*.5]);}}
   path(pts);stroke(VIO,depth?5:11,.35);stroke("#c99bff",depth?2:4,.9);stroke(PALE,1.3,1);
   if(!depth)for(var j=8;j<28;j+=9){var p=pts[j];fork(p[0],p[1],p[0]+(r()-.5)*180,p[1]+40+r()*90,r,50,1);}
  }
  function bolt(t,a,b,x1,y1,x2,y2){if(t>a&&t<b)fork(x1,y1,x2,y2,rng(7+Math.floor(t/60)*31+Math.floor(x2)),70,0);}
  /* lưỡi liềm quét dần, 3 lớp dư ảnh lệch pha */
  function crescent(t,a,d,x,y,R,rot,sweep,squash){
   if(t<a||t>a+d+260)return;
   [[110,VIO,1.14],[55,ORG,1.04],[0,PALE,.94]].forEach(function(l,i){
    var p=out(seg(t-l[0]*.6,a,a+d)),fade=1-seg(t,a+d,a+d+260);if(!p)return;
    g.save();g.translate(x,y);g.rotate(rot);g.scale(1,squash);
    var from=-sweep/2+sweep*Math.max(0,p-.75),to=-sweep/2+sweep*p,n=20,k,q,u,w,pts=[];
    for(k=0;k<=n;k++){q=from+(to-from)*k/n;pts.push([Math.cos(q)*R*l[2],Math.sin(q)*R*l[2]]);}
    for(k=n;k>=0;k--){q=from+(to-from)*k/n;u=k/n;w=R*(l[2]-(i<2?.34:.2)*Math.sin(u*Math.PI*.85));pts.push([Math.cos(q)*w,Math.sin(q)*w]);}
    path(pts);g.globalAlpha=fade*(i<2?.6:1);g.fillStyle=l[1];g.shadowColor=i<2?l[1]:GOLD;g.shadowBlur=small?8:22;g.fill();g.restore();
   });
  }
  function sun(t,x,y,R,a){
   if(a<=0)return;glow(x,y,R*2.4,"rgba(255,150,30,.9)",a*.7);glow(x,y,R,PALE,a);
   g.save();g.translate(x,y);
   [[1.15,3,1,[]],[1.45,9,-1,[3,14]],[1.75,2,1.6,[40,18,6,18]]].forEach(function(o){g.save();g.rotate(t*.0007*o[2]);g.setLineDash(o[3]);g.beginPath();g.arc(0,0,R*o[0],0,TAU);stroke(GOLD,o[1],a);g.restore();});
   g.rotate(t*.0004);for(var i=0;i<12;i++){g.rotate(TAU/12);path([[R*1.9,-R*.08],[R*(i%2?2.3:2.8),0],[R*1.9,R*.08]]);g.globalAlpha=a*.8;g.fillStyle=GOLD;g.fill();}
   g.restore();
  }
  function domain(t,x,y,R,a){
   if(a<=0)return;g.save();g.translate(x,y);g.scale(1,.34);
   [1,.78,.5].forEach(function(k,i){g.save();g.rotate(t*.0012*(i%2?-1:1));g.beginPath();g.arc(0,0,R*k,0,TAU);stroke(i%2?VIO:GOLD,3,a);
    for(var j=0;j<16;j++){g.rotate(TAU/16);path([[R*k*.86,-5],[R*k*.94,0],[R*k*.86,5],[R*k*.8,0],[R*k*.86,-5]]);stroke(PALE,1.5,a);}g.restore();});
   g.restore();
   for(var i=0,r=rng(5);i<(small?10:22);i++){var u=(t*.001*(.5+r())+r())%1;glow(x+(r()-.5)*R*1.8,y-u*R*1.6,3+r()*5,GOLD,a*(1-u));}
  }
  function cracks(t,a,x,y,R){
   var p=out(seg(t,a,a+250)),f=1-seg(t,a+500,a+950);if(!p||!f)return;
   for(var i=0,r=rng(11);i<9;i++){var q=i*TAU/9+r()*.5,pts=[[x,y]];for(var k=1;k<6;k++){var d=R*p*k/5;pts.push([x+Math.cos(q)*d+(r()-.5)*22,y+Math.sin(q)*d*.35+(r()-.5)*9]);}path(pts);stroke(ORG,6,f*.7);stroke(PALE,1.5,f);}
  }
  function burst(t,a,x,y,R){
   var p=seg(t,a,a+750);if(t<a||p>=1)return;var f=1-p,e=out(p),i,r=rng(3+Math.floor(x));
   for(i=0;i<5;i++)glow(x+(r()-.5)*R,y-p*R*.6+(r()-.5)*R*.5,R*(.4+p*.6),"rgba(120,70,170,.6)",f*.5);
   glow(x,y,R*(.5+e),PALE,f*f);
   [[1.5,GOLD,12,1],[1.95,VIO,7,.55],[1.1,ORG,4,.34]].forEach(function(o){g.beginPath();g.ellipse(x,y,R*o[0]*e+1,R*o[0]*e*o[3]+1,0,0,TAU);stroke(o[1],o[2]*f+.5,f);});
   for(i=0;i<(small?14:30);i++){var q=r()*TAU,v=R*(.8+r()*1.8),px=x+Math.cos(q)*v*e,py=y+Math.sin(q)*v*e+R*1.2*p*p,s=(3+r()*7)*f;
    path([[px,py],[px-Math.cos(q)*s*4,py-Math.sin(q)*s*4]]);stroke(i%3?GOLD:"#c99bff",s*.6,f);}
   if(p<.6)for(i=0;i<3;i++)bolt(t,a,a+450,x,y,x+Math.cos(i*2.1+1)*R*1.3,y+Math.sin(i*2.1+1)*R*.8);
  }
  function dim(a){g.globalCompositeOperation="source-over";g.globalAlpha=a;g.fillStyle="#12051f";g.fillRect(0,0,W,H);}
  var S=Math.min(W,H),dir=Math.atan2(foe.y-me.y,foe.x-me.x);
  function draw(t){
   g.setTransform(dpr,0,0,dpr,0,0);g.globalCompositeOperation="source-over";g.clearRect(0,0,W,H);g.lineCap=g.lineJoin="round";
   var fade=1-seg(t,T-300,T),i;
   if(kind!=="basic")dim((kind==="ult"?.9:.45)*seg(t,0,300)*fade);
   if(kind==="ult"){
    for(i=0;i<(small?9:18);i++){var r=rng(i*97+13),cx=((r()*W+t*.03*(i%2?1:-1))%W+W)%W;glow(cx,r()*H*.45,60+r()*S*.25,i%3?"rgba(75,35,120,.85)":"rgba(190,110,50,.5)",.6*fade);}
   }
   g.globalCompositeOperation="lighter";
   if(kind==="basic"){
    domain(t,me.x,me.y+30,65,1-seg(t,450,700));
    for(i=0;i<14;i++){var u=seg(t,i*12,280+i*6),q=i*2.4;if(u<1)glow(me.x+Math.cos(q)*90*(1-u),me.y+Math.sin(q)*90*(1-u),7,GOLD,u);}
    ts.forEach(function(p){crescent(t,260,220,p.x,p.y,85,-.5,2.7,.65);burst(t,450,p.x,p.y,45);});
   }else if(kind==="skill"){
    domain(t,me.x,me.y+30,130,seg(t,0,250)*fade);cracks(t,150,me.x,me.y+30,150);
    bolt(t,150,420,me.x-90,0,me.x-80,me.y+30);bolt(t,250,520,me.x+90,0,me.x+85,me.y+30);
    crescent(t,450,240,foe.x,foe.y,S*.24,dir+Math.PI/2,2.5,.45);
    ts.forEach(function(p){burst(t,640,p.x,p.y,50);});
    bolt(t,720,980,me.x,0,me.x,me.y-30);
    crescent(t,980,260,foe.x,foe.y,S*.38,dir+.75,3.3,.62);
    ts.forEach(function(p){bolt(t,1180,1450,p.x,0,p.x,p.y);burst(t,1210,p.x,p.y,85);cracks(t,1210,p.x,p.y+25,150);});
   }else{
    var sx=W/2,sy=H*.27,rise=out(seg(t,200,1100));
    sun(t,sx,sy+(1-rise)*90,S*.13*(.5+rise*.5),rise*(1-seg(t,3100,3600)));
    var pa=seg(t,550,800)*(1-seg(t,1550,1750));
    if(pa>0){
     var z=1+seg(t,550,1750)*.08,h=S*.42*z,w=img&&img.naturalWidth?h*img.naturalWidth/img.naturalHeight:h*.7;
     domain(t,sx,H*.54+h/2,S*.3,pa);
     if(img&&img.complete&&img.naturalWidth){g.globalCompositeOperation="source-over";g.globalAlpha=pa;g.drawImage(img,sx-w/2,H*.54-h/2,w,h);g.globalCompositeOperation="lighter";}
     var bx=sx+w/2+18,top=H*.54+h/2-out(seg(t,800,1500))*h*1.35;
     path([[bx-14,H*.54+h/2],[bx-9,top+35],[bx,top],[bx+9,top+35],[bx+14,H*.54+h/2]]);g.fillStyle=GOLD;g.globalAlpha=pa*.8;g.fill();stroke(PALE,3,pa);
     bolt(t,900,1600,sx,sy,bx,top);bolt(t,1150,1600,sx-S*.45,0,bx,top+h*.4);
    }
    crescent(t,1750,200,foe.x,foe.y,S*.36,Math.PI/2,2.2,.16);
    crescent(t,2000,200,foe.x,foe.y,S*.34,-.6,2.6,.34);
    crescent(t,2250,240,foe.x,foe.y+50,S*.32,-Math.PI/2,4,.9);
    ts.forEach(function(p){burst(t,1900,p.x-35,p.y,34);burst(t,2150,p.x+35,p.y-25,38);burst(t,2400,p.x,p.y+20,42);});
    bolt(t,2450,2800,sx,sy,me.x,me.y-40);
    var cut=out(seg(t,2650,2860)),cf=1-seg(t,2950,3400);
    if(cut&&cf){var y2=-40+(foe.y+S*.25+40)*cut;[[70,VIO,.5],[42,GOLD,.85],[15,PALE,1]].forEach(function(l){path([[foe.x-4,-60],[foe.x+l[0]*cf,y2-90],[foe.x,y2],[foe.x-l[0]*cf,y2-90]]);g.globalAlpha=cf*l[2];g.fillStyle=l[1];g.fill();});}
    ts.forEach(function(p){bolt(t,2750,3100,p.x,0,p.x,p.y);bolt(t,2800,3150,p.x+40,0,p.x,p.y);burst(t,2850,p.x,p.y,S*.14);cracks(t,2850,p.x,p.y+30,S*.3);});
    sun(t,me.x,me.y,34,seg(t,3200,3400)*fade);
   }
  }
  function stop(){cancelAnimationFrame(raf);clearTimeout(timer);c.remove();if(live&&live.c===c)live=null;}
  function frame(now){if(t0===null)t0=now;var t=(now-t0)*speed;if(t>=T)return stop();draw(t);raf=requestAnimationFrame(frame);}
  live={c:c,stop:stop};raf=requestAnimationFrame(frame);timer=setTimeout(stop,T/speed+600);
 }
 GA_VFX.register("wuwa.augusta",{name:"AugustaVFX",ownUlt:true,calm:true,types:["ACTION_USED"],run:function(events,api){events.forEach(function(e){AugustaVFX(e,api);});}});
})();
