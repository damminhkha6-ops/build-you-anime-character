
/* The Dahlia VFX — "a stage that burns beautifully": layered dahlias, smouldering petals, silk ribbons, fire butterflies,
   baroque filigree and stage light. Visual only: reads rects and status effects, never touches battle state. */
(function(W){
  var TAU=Math.PI*2,cv=null,cx=null,dpr=1,raf=0,list=[],SP=null,token=0,arrive={},timers=[];
  var FIRE=["#fff3d6","#ffd27a","#ff8a3c","#ff3d5e","#b3124f","#4a0b3a"];

  function level(){var V=W.GachaArena&&W.GachaArena.CombatVFX,l=V?V.Settings.get():"full";if(l==="off"||(W.matchMedia&&W.matchMedia("(prefers-reduced-motion: reduce)").matches))return 0;return l==="full"&&W.innerWidth>700?2:1;}
  function cl(v){return v<0?0:v>1?1:v;}
  function ease(v){v=cl(v);return 1-Math.pow(1-v,3);}
  function io(v){v=cl(v);return v*v*(3-2*v);}
  function env(p,a,b){return cl(Math.min(p/(a||.001),(1-p)/(b||.001)));}
  function mix(a,b,t){return a+(b-a)*t;}
  function rnd(i){var s=Math.sin(i*127.1+31.7)*43758.5453;return s-Math.floor(s);}

  /* ---- sprites, painted once ---- */
  function off(w,h,fn){var c=document.createElement("canvas");c.width=w;c.height=h;fn(c.getContext("2d"));return c;}
  /* A dahlia petal: cupped, pointed, rolled edges, lit veins. Base at (0,32), tip to the right. */
  function petalSprite(stops,rim){
    return off(128,64,function(g){
      function shape(){g.beginPath();g.moveTo(3,32);g.bezierCurveTo(28,4,82,1,124,31);g.lineTo(116,33);g.bezierCurveTo(86,62,30,61,3,32);g.closePath();}
      var gr=g.createLinearGradient(0,32,128,32);stops.forEach(function(s,i){gr.addColorStop(i/(stops.length-1),s);});
      shape();g.fillStyle=gr;g.fill();
      var sh=g.createLinearGradient(0,4,0,60);sh.addColorStop(0,"rgba(255,255,255,.28)");sh.addColorStop(.42,"rgba(255,255,255,0)");sh.addColorStop(1,"rgba(20,0,18,.55)");
      shape();g.fillStyle=sh;g.fill();
      g.strokeStyle=rim;g.lineWidth=5;g.globalAlpha=.35;shape();g.stroke();g.globalAlpha=1;g.lineWidth=1.6;shape();g.stroke();
      g.globalAlpha=.6;g.lineWidth=1.1;g.strokeStyle="#ffd9a0";
      g.beginPath();g.moveTo(8,32);g.quadraticCurveTo(60,30,110,31);g.stroke();
      [[-13,1],[13,1],[-7,.7],[7,.7]].forEach(function(v){g.globalAlpha=.42*v[1];g.beginPath();g.moveTo(14,32);g.quadraticCurveTo(48,32+v[0],92,32+v[0]*1.1);g.stroke();});
    });
  }
  function glowSprite(c){return off(64,64,function(g){var r=g.createRadialGradient(32,32,0,32,32,32);r.addColorStop(0,c);r.addColorStop(.35,c+"88");r.addColorStop(1,c+"00");g.fillStyle=r;g.fillRect(0,0,64,64);});}
  function flameSprite(a,b,c){
    return off(48,96,function(g){
      function f(s,col){g.fillStyle=col;g.beginPath();g.moveTo(24,96-6);g.bezierCurveTo(24-22*s,88,24-20*s,62,24-5*s,48);g.bezierCurveTo(24-12*s,36,24+2*s,26,24+4*s,96-90*s);g.bezierCurveTo(24+6*s,34,24+24*s,52,24+17*s,70);g.bezierCurveTo(24+18*s,84,24+10*s,90,24,90);g.fill();}
      var gr=g.createLinearGradient(0,96,0,0);gr.addColorStop(0,a);gr.addColorStop(.6,b);gr.addColorStop(1,b+"00");f(1,gr);f(.6,a);f(.3,c);
    });
  }
  /* One butterfly wing (right side); the body edge is x=0. */
  function wingSprite(){
    return off(64,80,function(g){
      var gr=g.createRadialGradient(0,40,2,8,40,62);gr.addColorStop(0,"#fff3d6");gr.addColorStop(.3,"#ff9a3c");gr.addColorStop(.65,"#e01f5c");gr.addColorStop(1,"#4a0b3a");
      g.fillStyle=gr;g.beginPath();g.moveTo(0,38);g.bezierCurveTo(8,4,44,-4,62,8);g.bezierCurveTo(64,26,48,38,30,40);g.bezierCurveTo(48,44,52,60,42,66);g.bezierCurveTo(38,68,40,76,34,79);g.bezierCurveTo(26,68,8,62,0,44);g.fill();
      g.strokeStyle="#ffd9a0";g.lineWidth=1;g.globalAlpha=.75;[[56,10],[50,28],[40,62],[22,58]].forEach(function(p){g.beginPath();g.moveTo(0,41);g.quadraticCurveTo(p[0]*.4,p[1]*.5+22,p[0],p[1]);g.stroke();});
      g.fillStyle="#fff3d6";[[52,12],[46,24],[38,60]].forEach(function(p){g.beginPath();g.ellipse(p[0],p[1],2.6,1.6,.6,0,TAU);g.fill();});
    });
  }
  function sprites(){
    if(SP)return SP;
    SP={petal:[petalSprite(["#2a0322","#7c0b33","#d11648","#ff6a4a"],"#ffa24a"),petalSprite(["#4a0526","#a80f44","#ff3f72","#ffb38a"],"#ffd27a"),
      petalSprite(["#12021a","#3c0a45","#8d1455","#e0345a"],"#ff6a8d"),petalSprite(["#7a1020","#e8491f","#ffab3c","#fff0b8"],"#fff3d6"),petalSprite(["#14090c","#3a2830","#6c5560","#b79a92"],"#ff8a4c")],
      gold:glowSprite("#ffd27a"),red:glowSprite("#ff2455"),vio:glowSprite("#7a1c8c"),white:glowSprite("#fff3d6"),
      flame:flameSprite("#ffb03c","#e4143f","#fff3d6"),vflame:flameSprite("#ff4f7a","#5a1070","#ffd27a"),wing:wingSprite()};
    return SP;
  }

  /* ---- primitives ---- */
  function glow(x,y,r,k,a){if(a<=0||r<1)return;cx.globalAlpha=cl(a);cx.globalCompositeOperation="lighter";cx.drawImage(sprites()[k],x-r,y-r,r*2,r*2);cx.globalCompositeOperation="source-over";}
  function petal(x,y,len,wid,rot,a,k){if(a<=0||len<1)return;cx.save();cx.globalAlpha=cl(a);cx.translate(x,y);cx.rotate(rot);cx.drawImage(sprites().petal[k],0,-wid/2,len,wid);cx.restore();}
  function flame(x,y,h,t,a,seed,rot,k){
    if(a<=0||h<2)return;var f=1+Math.sin(t*13+seed*2.3)*.18+Math.sin(t*23+seed)*.1;
    cx.save();cx.translate(x,y);cx.rotate((rot||0)+Math.sin(t*7+seed)*.16);cx.globalAlpha=cl(a);cx.globalCompositeOperation="lighter";cx.drawImage(sprites()[k||"flame"],-h*.25,-h*f*.92,h*.5,h*f);cx.restore();
  }
  function butterfly(x,y,s,rot,t,a,seed){
    if(a<=0||s<2)return;var flap=.18+.82*Math.abs(Math.cos(t*11+seed*1.7));
    glow(x,y,s*1.1,"red",a*.55);cx.save();cx.translate(x,y);cx.rotate(rot);cx.globalAlpha=cl(a);
    [-1,1].forEach(function(m){cx.save();cx.scale(m*flap,1);cx.drawImage(sprites().wing,0,-s*.62,s,s*1.24);cx.restore();});
    cx.fillStyle="#2a0322";cx.beginPath();cx.ellipse(0,0,s*.07,s*.42,0,0,TAU);cx.fill();
    cx.strokeStyle="#ffd27a";cx.lineWidth=1;cx.beginPath();cx.moveTo(0,-s*.36);cx.quadraticCurveTo(-s*.1,-s*.7,-s*.24,-s*.74);cx.moveTo(0,-s*.36);cx.quadraticCurveTo(s*.1,-s*.7,s*.24,-s*.74);cx.stroke();cx.restore();
  }
  /* Layered dahlia. open 0..1 unfolds ring by ring (outer first), tilt gives depth, fire lights the petal edges. */
  function dahlia(x,y,R,open,rot,a,t,o){
    if(a<=0||R<3||open<=0)return;o=o||{};var rings=o.rings||4,tilt=o.tilt||.82,ash=o.ash||0;
    glow(x,y,R*1.45,"red",a*open*.55*(1-ash));
    cx.save();cx.translate(x,y);cx.scale(1,tilt);
    for(var l=0;l<rings;l++){
      var q=ease((open-l*.13)/(1-(rings-1)*.13));if(q<=0)continue;
      var k=l/rings,n=Math.max(6,Math.round((o.count||15)-l*2.4)),len=R*(1-k*.72)*(.35+.65*q),wid=len*(.5+.12*k),col=ash>.5?4:[2,0,1,3,3][l],tw=rot*(l%2?-.7:1)+l*.37+(1-q)*(l%2?-.9:.9);
      for(var i=0;i<n;i++){
        var ang=i/n*TAU+tw,br=1+Math.sin(t*3+i*1.7+l)*.035;
        petal(0,-l*R*.035,len*br,wid*(.4+.6*q),ang,a*(.55+.45*q),col);
      }
      if(o.fire&&l<2&&q>.45)for(var j=0;j<n;j+=o.fire){var fa=j/n*TAU+tw,fr=len*.9;flame(Math.cos(fa)*fr,Math.sin(fa)*fr,R*(.2-l*.04)*q,t,a*(q-.45)*1.6*(1-ash),j+l*9,0);}
      if(o.veins&&q>.6){cx.globalCompositeOperation="lighter";cx.strokeStyle="#ffb35c";cx.lineWidth=Math.max(.8,R*.006);cx.globalAlpha=a*(q-.6)*1.8*(.6+.4*Math.sin(t*6+l));
        for(var v=0;v<n;v++){var va=v/n*TAU+tw,d=((t*1.3+v*.13+l*.3)%1);cx.beginPath();cx.moveTo(Math.cos(va)*len*.12,Math.sin(va)*len*.12);cx.quadraticCurveTo(Math.cos(va+.07)*len*.45,Math.sin(va+.07)*len*.45,Math.cos(va)*len*(.35+.55*d),Math.sin(va)*len*(.35+.55*d));cx.stroke();}
        cx.globalCompositeOperation="source-over";}
    }
    cx.restore();
    /* stamens: a golden crown of seeds with sparks rising out of it */
    var c=ease(open*1.6-.5);if(c>0&&ash<.6){glow(x,y-R*.1,R*.34*c,"gold",a*c);cx.globalAlpha=a*c;
      for(var s=0;s<16;s++){var sa=s*2.399,sr=R*.14*Math.sqrt(s/16)*c;cx.fillStyle=s%3?"#ffd27a":"#fff3d6";cx.save();cx.translate(x+Math.cos(sa)*sr,y-R*.1+Math.sin(sa)*sr*tilt);cx.rotate(sa);cx.fillRect(-R*.02,-R*.006,R*.04,R*.014);cx.restore();}
      for(var m=0;m<7;m++){var u=(t*.7+m*.143)%1;glow(x+Math.sin(m*5+t*2)*R*.16,y-R*.1-u*R*.75,R*.05+1.5,"gold",a*c*(1-u));}}
  }
  /* Classic filigree: mirrored scroll curls and leaf points around a centre (never a plain ring). */
  function filigree(x,y,r,rot,a,squash,draw){
    if(a<=0||r<4)return;var d=draw==null?1:draw;cx.save();cx.translate(x,y);cx.scale(1,squash||1);cx.rotate(rot);cx.lineCap="round";cx.globalCompositeOperation="lighter";
    for(var i=0;i<8;i++){
      var lit=cl(d*8-i);if(lit<=0)continue;cx.save();cx.rotate(i*TAU/8);cx.globalAlpha=cl(a*lit);
      [-1,1].forEach(function(m){cx.strokeStyle="#ffb36b";cx.lineWidth=Math.max(1,r*.022);cx.beginPath();cx.moveTo(r*.56,0);cx.bezierCurveTo(r*.66,m*r*.04,r*.62,m*r*.34,r*.84,m*r*.3);cx.bezierCurveTo(r*1.01,m*r*.26,r*.95,m*r*.08,r*.83,m*r*.14);cx.stroke();
        cx.strokeStyle="#ff2e63";cx.lineWidth=Math.max(.7,r*.012);cx.beginPath();cx.moveTo(r*.45,m*r*.06);cx.quadraticCurveTo(r*.7,m*r*.2,r*.62,m*r*.36);cx.stroke();});
      cx.fillStyle="#ffe0b0";cx.beginPath();cx.moveTo(r*.9,0);cx.quadraticCurveTo(r*1,-r*.055,r*1.2,0);cx.quadraticCurveTo(r*1,r*.055,r*.9,0);cx.fill();
      cx.strokeStyle="#e0245a";cx.lineWidth=Math.max(.7,r*.012);cx.beginPath();cx.moveTo(r*.18,0);cx.quadraticCurveTo(r*.36,-r*.16,r*.52,0);cx.quadraticCurveTo(r*.36,r*.16,r*.18,0);cx.stroke();
      cx.restore();
    }
    cx.restore();
  }
  function curve(A,B,u,bend){var mx=(A.cx+B.cx)/2-(B.cy-A.cy)*bend,my=(A.cy+B.cy)/2+(B.cx-A.cx)*bend,v=1-u;return[v*v*A.cx+2*v*u*mx+u*u*B.cx,v*v*A.cy+2*v*u*my+u*u*B.cy];}
  /* Silk ribbon between two points: tapered, twisting, with a bright hem. head/tail are 0..1 along the path. */
  function ribbon(A,B,bend,head,tail,wid,t,a,cols){
    if(a<=0||head<=tail)return;cols=cols||["#4a0b3a","#e0245a","#ffb36b"];var N=26,up=[],dn=[],mid=[];
    for(var i=0;i<=N;i++){var u=tail+(head-tail)*i/N,p=curve(A,B,u,bend),q=curve(A,B,Math.min(1,u+.02),bend),r=curve(A,B,Math.max(0,u-.02),bend),dx=q[0]-r[0],dy=q[1]-r[1],d=Math.hypot(dx,dy)||1,nx=-dy/d,ny=dx/d,
        w=Math.sin(i/N*Math.PI)*wid*(.35+.65*Math.abs(Math.sin(u*9-t*5))),s=Math.sin(u*13-t*7)*wid*.8*Math.sin(u*Math.PI);
      up.push([p[0]+nx*(s+w),p[1]+ny*(s+w)]);dn.push([p[0]+nx*(s-w),p[1]+ny*(s-w)]);mid.push([p[0]+nx*(s+w*.2),p[1]+ny*(s+w*.2)]);}
    var g=cx.createLinearGradient(up[0][0],up[0][1],up[N][0],up[N][1]);g.addColorStop(0,cols[0]+"00");g.addColorStop(.4,cols[0]);g.addColorStop(.75,cols[1]);g.addColorStop(1,cols[2]);
    cx.globalAlpha=cl(a*.82);cx.fillStyle=g;cx.beginPath();up.forEach(function(p,i){i?cx.lineTo(p[0],p[1]):cx.moveTo(p[0],p[1]);});for(var j=N;j>=0;j--)cx.lineTo(dn[j][0],dn[j][1]);cx.closePath();cx.fill();
    cx.globalCompositeOperation="lighter";cx.lineWidth=1.3;cx.strokeStyle=cols[2];cx.globalAlpha=cl(a*.9);[up,mid].forEach(function(line,k){if(k)cx.globalAlpha=cl(a*.4);cx.beginPath();line.forEach(function(p,i){i?cx.lineTo(p[0],p[1]):cx.moveTo(p[0],p[1]);});cx.stroke();});
    cx.globalCompositeOperation="source-over";
  }
  /* Petals braided around a curved path: the dahlia's signature "shot". */
  function petalStream(A,B,u,bend,n,size,t,a,k){
    for(var s=0;s<2;s++){
      var tail=cl(u-.5);ribbon(A,B,bend+(s?-.07:.07),u,tail,size*.55,t+s,a*.9,s?["#3c0a45","#a0145a","#ff6a8d"]:["#7c0b33","#e4143f","#ffd27a"]);
      for(var i=n-1;i>=0;i--){var v=u-i*.045;if(v<=0||v>=1)continue;var p=curve(A,B,v,bend),q=curve(A,B,Math.min(1,v+.02),bend),dir=Math.atan2(q[1]-p[1],q[0]-p[0]),sw=v*17-t*4+s*Math.PI,rad=size*1.5*Math.sin(v*Math.PI),
          x=p[0]-Math.sin(dir)*Math.sin(sw)*rad,y=p[1]+Math.cos(dir)*Math.sin(sw)*rad,z=1+Math.cos(sw)*.25;
        petal(x,y,size*2*z*(1-i/n*.45),size*1.05*z,dir+Math.PI+Math.sin(sw)*.7,a*(1-i/n*.6),k!=null?k:(i+s)%3);
        if(i%2===0)flame(x,y+size*.4,size*1.7*(1-i/n),t,a*.75,i+s*7,dir-Math.PI/2);}
    }
    var h=curve(A,B,u,bend);if(u>0&&u<1){glow(h[0],h[1],size*3.2,"red",a*.8);glow(h[0],h[1],size*1.4,"gold",a);}
  }
  function burstPetals(x,y,n,rad,p,a,seed,pal){
    for(var i=0;i<n;i++){var q=i*2.399+seed,d=rad*ease(p)*(.45+rnd(i+seed)*.75),px=x+Math.cos(q)*d,py=y+Math.sin(q)*d*.78+p*p*rad*.45,l=rad*(.2+rnd(i*3)*.14)*(1-p*.45);
      petal(px,py,l,l*.52*(.3+.7*Math.abs(Math.cos(p*8+i))),q+p*4*(i%2?1:-1),a,pal?pal[i%pal.length]:i%4);
      if(i%3===0)flame(px,py,l*.9*(1-p),p*6,a*.9,i,q+Math.PI/2);}
  }
  function embers(x,y,n,rx,p,t,a,seed){
    cx.globalCompositeOperation="lighter";
    for(var i=0;i<n;i++){var px=x+(rnd(i+seed)-.5)*rx*2+Math.sin(t*3+i)*7,py=y+(rnd(i*5+seed)-.5)*rx*.8+p*p*rx*(.5+rnd(i*2))-ease(p)*rx*.35,s=1+rnd(i*9)*2.4;
      cx.globalAlpha=cl(a*(.5+.5*Math.sin(t*9+i)));cx.fillStyle=FIRE[1+i%3];cx.beginPath();cx.moveTo(px,py-s*1.8);cx.lineTo(px+s*.7,py);cx.lineTo(px,py+s);cx.lineTo(px-s*.7,py);cx.fill();}
    cx.globalCompositeOperation="source-over";
  }
  /* Scalloped shockwave: a flower-shaped front, three layers. */
  function scallop(x,y,r,a,sq,rot){
    if(a<=0||r<4)return;cx.globalCompositeOperation="lighter";
    [["#ff2455",9,1,.45],["#ffb03c",3.5,.93,.9],["#fff3d6",1.2,.8,.8]].forEach(function(k){
      cx.globalAlpha=cl(a*k[3]);cx.strokeStyle=k[0];cx.lineWidth=k[1];cx.beginPath();
      for(var i=0;i<=72;i++){var q=i/72*TAU,rr=r*k[2]*(1+.09*Math.abs(Math.sin(q*6+(rot||0)))),X=x+Math.cos(q)*rr,Y=y+Math.sin(q)*rr*(sq||.62);i?cx.lineTo(X,Y):cx.moveTo(X,Y);}cx.stroke();});
    cx.globalCompositeOperation="source-over";
  }
  /* Glowing fissures in the floor with flames running along them. */
  function cracks(x,y,r,p,t,a,seed){
    if(a<=0)return;var grow=ease(p*3.5);cx.lineJoin="round";
    for(var i=0;i<7;i++){var q=i/7*TAU+seed,pts=[[x,y]];for(var k=1;k<=5;k++){var f=k/5*grow,j=(rnd(i*11+k+seed)-.5)*.55;pts.push([x+Math.cos(q+j)*r*f,y+Math.sin(q+j)*r*f*.38]);}
      [["#3c0a45",6],["#ff3d4e",2.8],["#ffd27a",1]].forEach(function(c){cx.globalAlpha=cl(a);cx.strokeStyle=c[0];cx.lineWidth=c[1];cx.beginPath();pts.forEach(function(v,n){n?cx.lineTo(v[0],v[1]):cx.moveTo(v[0],v[1]);});cx.stroke();});
      var at=pts[1+Math.floor(((t*2+i*.37)%1)*5)];flame(at[0],at[1],r*.2,t,a,i,0);}
  }
  function label(text,x,y,size,p,a,c1,c2){
    if(a<=0)return;var pop=1+(1-ease(p*5))*.9;x=Math.max(size*text.length*.34,Math.min(W.innerWidth-size*text.length*.34,x));y=Math.max(size,y);
    cx.save();cx.translate(x,y);cx.scale(pop,pop);cx.globalAlpha=cl(a);cx.textAlign="center";cx.textBaseline="middle";cx.font="italic 900 "+size+"px Georgia,'Times New Roman',serif";
    var w=cx.measureText(text).width;
    [-1,1].forEach(function(m){petal(m*w*.42,0,w*.34*ease(p*3),size*.62,m>0?-.12:Math.PI+.12,a*.9,0);petal(m*w*.46,size*.16,w*.22*ease(p*3),size*.4,m>0?.3:Math.PI-.3,a*.8,2);});
    cx.globalAlpha=cl(a);cx.lineJoin="round";cx.strokeStyle="#22021a";cx.lineWidth=size*.26;cx.strokeText(text,0,0);
    var g=cx.createLinearGradient(0,-size*.55,0,size*.55);g.addColorStop(0,"#fff7e6");g.addColorStop(.5,c1||"#ffb03c");g.addColorStop(1,c2||"#d1164f");cx.fillStyle=g;cx.fillText(text,0,0);
    cx.restore();
  }
  /* Dim the field, leaving soft windows so portraits, HP and Toughness stay readable. */
  var shade=null;
  function darkness(a,holes,tint){
    if(a<=0)return;var w=W.innerWidth,h=W.innerHeight,s=.35;
    if(!shade)shade=document.createElement("canvas");var sw=Math.ceil(w*s),sh=Math.ceil(h*s);if(shade.width!==sw||shade.height!==sh){shade.width=sw;shade.height=sh;}
    var g=shade.getContext("2d");g.setTransform(s,0,0,s,0,0);g.globalCompositeOperation="source-over";g.clearRect(0,0,w,h);
    g.fillStyle=tint||"#12020d";g.fillRect(0,0,w,h);g.globalCompositeOperation="destination-out";
    (holes||[]).forEach(function(B){if(!B||!B.w)return;g.save();g.translate(B.cx,B.cy);g.scale(B.w*.78,B.h*.82);var r=g.createRadialGradient(0,0,0,0,0,1);r.addColorStop(0,"rgba(0,0,0,.88)");r.addColorStop(.6,"rgba(0,0,0,.7)");r.addColorStop(1,"rgba(0,0,0,0)");g.fillStyle=r;g.fillRect(-1,-1,2,2);g.restore();});
    cx.globalAlpha=cl(a);cx.drawImage(shade,0,0,w,h);
  }
  function spotlight(x,y,wid,a,sway){
    if(a<=0)return;var tx=x+(sway||0),g=cx.createLinearGradient(tx,0,x,y);g.addColorStop(0,"rgba(255,60,90,.5)");g.addColorStop(.7,"rgba(200,10,70,.22)");g.addColorStop(1,"rgba(255,140,90,.05)");
    cx.globalCompositeOperation="lighter";cx.globalAlpha=cl(a);cx.fillStyle=g;[1,.55].forEach(function(k){cx.beginPath();cx.moveTo(tx-wid*.16*k,-10);cx.lineTo(tx+wid*.16*k,-10);cx.lineTo(x+wid*k,y);cx.quadraticCurveTo(x,y+wid*.34*k,x-wid*k,y);cx.closePath();cx.fill();});
    cx.globalCompositeOperation="source-over";glow(x,y,wid*1.1,"red",a*.45);
  }
  function curtains(a,cover){
    if(a<=0)return;var w=W.innerWidth,h=W.innerHeight;
    [0,1].forEach(function(side){cx.save();if(side){cx.translate(w,0);cx.scale(-1,1);}var cw=w*(w>700?.085:.07)*cover,g=cx.createLinearGradient(0,0,cw,0);
      ["#12010a","#5c0626","#1c0210","#7a0c30","#22031a","#4a0626"].forEach(function(c,i){g.addColorStop(i/5,c);});
      cx.globalAlpha=cl(a*.82);cx.fillStyle=g;cx.beginPath();cx.moveTo(0,0);cx.lineTo(cw*1.25,0);cx.bezierCurveTo(cw*.9,h*.25,cw*.35,h*.34,cw*.42,h*.5);cx.bezierCurveTo(cw*.5,h*.7,cw*1.05,h*.82,cw*.9,h);cx.lineTo(0,h);cx.fill();
      cx.strokeStyle="#ffb36b";cx.lineWidth=1.5;cx.globalAlpha=cl(a*.55);cx.beginPath();cx.moveTo(cw*1.25,0);cx.bezierCurveTo(cw*.9,h*.25,cw*.35,h*.34,cw*.42,h*.5);cx.bezierCurveTo(cw*.5,h*.7,cw*1.05,h*.82,cw*.9,h);cx.stroke();cx.restore();});
  }

  /* ---- one canvas, one loop; removed as soon as nothing is left ---- */
  function clear(){cancelAnimationFrame(raf);raf=0;list=[];if(cv)cv.remove();cv=null;cx=null;shade=null;token++;}
  function ensure(){
    if(cv&&cv.isConnected)return true;var host=document.querySelector("#gaBattle");if(!host)return false;
    clear();cv=document.createElement("canvas");cv.className="dl-cv";cv.setAttribute("aria-hidden","true");cv.style.cssText="position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:29";
    dpr=W.innerWidth>700?Math.min(W.devicePixelRatio||1,1.5):1;cv.width=Math.round(W.innerWidth*dpr);cv.height=Math.round(W.innerHeight*dpr);
    var fx=host.querySelector(":scope > .ga-fx");host.insertBefore(cv,fx);cx=cv.getContext("2d");return true;
  }
  /* draw(progress, seconds); z orders layers (darkness first, text last). */
  function scene(delay,dur,draw,z){if(!level()||!ensure())return;list.push({at:performance.now()+Math.max(0,delay),dur:Math.max(60,dur),draw:draw,z:z||1});list.sort(function(a,b){return a.z-b.z;});if(!raf)raf=requestAnimationFrame(frame);}
  function frame(now){
    raf=0;if(!cv||!cv.isConnected||!level())return clear();
    cx.setTransform(1,0,0,1,0,0);cx.clearRect(0,0,cv.width,cv.height);cx.setTransform(dpr,0,0,dpr,0,0);
    list=list.filter(function(s){var p=(now-s.at)/s.dur;if(p>=1)return false;if(p>=0){cx.save();s.draw(p,now/1000);cx.restore();}return true;});
    if(list.length)raf=requestAnimationFrame(frame);else clear();
  }
  function later(ms,fn){var k=token,id=setTimeout(function(){var i=timers.indexOf(id);if(i>=0)timers.splice(i,1);if(k===token)fn();},ms);timers.push(id);}

  /* ================= Basic attack ================= */
  function basic(A,T,o){
    var sc=o.sc,hit=o.at*sc,n=o.n,dir=(T[0].cx<A.cx?-1:1),F={cx:A.cx+dir*Math.max(34,A.w*.3),cy:A.cy-Math.min(34,A.h*.3)};
    if(F.cy<60)F.cy=A.cy+10;
    scene(0,hit+500*sc,function(p){darkness(env(p,.14,.28)*.46,[A].concat(T));},0);
    /* 1-4: the flower appears beside her and opens ring by ring, fire running along the edges */
    scene(60*sc,hit*.72,function(p,t){
      var go=p>.78?(p-.78)/.22:0,open=ease(p/.72),R=Math.max(34,Math.min(60,A.h*.55))*(1-go*.55);
      spotlight(A.cx,A.cy+A.h*.35,A.w*.42,env(p,.2,.25)*.55,-30);
      filigree(F.cx,F.cy,R*1.25,t*.8,env(p,.25,.2)*.75,.8,p*1.7);
      dahlia(F.cx,F.cy,R,open,t*.5,1-go,t,{fire:n>1?2:3,veins:1});
    },3);
    /* 5-7: she flicks the energy forward; petals braid into a crimson current */
    var start=hit*.56;
    T.forEach(function(B,i){
      scene(start-90*sc,260*sc,function(p){ribbon(A,F,-.55,ease(p*1.6),ease(p*1.6-.6),16,p*3,1);glow(F.cx,F.cy,60*ease(p),"gold",1-p);},4);
      scene(start,hit-start+160*sc,function(p,t){var u=io(p/((hit-start)/(hit-start+160*sc)));petalStream(F,B,u,dir*(i%2?-.34:.34),n>1?9:6,9,t,p>.86?(1-p)/.14:1);},5);
    });
  }
  /* 8: the bloom bursts on the target and burns out */
  function impactBasic(B,o){
    var sc=o.sc,n=o.n,R=Math.max(34,Math.min(78,B.h*.72,B.w*.66)),seed=B.cx%7;
    scene(0,950*sc,function(p,t){
      var a=env(p,.06,.45);
      glow(B.cx,B.cy,R*1.7*(1-p*.4),"red",(1-p)*.9);
      dahlia(B.cx,B.cy,R*(.85+.3*ease(p)),ease(p*3.4),p*1.4,a*(1-cl(p*1.6-.7)),t,{fire:2,tilt:.74,ash:cl(p*1.8-.8)});
      glow(B.cx,B.cy,R*(1-p)*1.2,"gold",1-p*1.5);glow(B.cx,B.cy,R*.55*(1-p),"white",1-p*2.2);
      burstPetals(B.cx,B.cy,n>1?18:10,R*1.7,p,1-p*p,seed,[0,1,0,2]);
      for(var k=0;k<3;k++){var q=k*TAU/3+p*4,C={cx:B.cx+Math.cos(q)*R*1.15,cy:B.cy+Math.sin(q)*R*.75},D={cx:B.cx+Math.cos(q+2.4)*R*.8,cy:B.cy+Math.sin(q+2.4)*R*.55};ribbon(C,D,.6,ease(p*2.4),ease(p*2.4-.7),5,t,(1-p),["#7c0b33","#ff3d4e","#ffe0a0"]);}
      scallop(B.cx,B.cy+B.h*.2,R*1.6*ease(p*1.4),1-p*1.3,.42,p*3);
      embers(B.cx,B.cy,n>1?22:12,R*1.1,p,t,1-p,seed);
    },6);
    scene(750*sc,650*sc,function(p,t){for(var i=0;i<4;i++)flame(B.cx+(i-1.5)*B.w*.16,B.cy+B.h*.34,16*(1-p)+4,t,(1-p)*.8,i);embers(B.cx,B.cy,8,B.w*.45,p,t,1-p,9);},2);
  }

  /* ================= Skill: opening → bloom → blessing → activation ================= */
  function skill(A,T,o){
    var sc=o.sc,n=o.n,R=Math.max(62,Math.min(105,Math.min(W.innerWidth,W.innerHeight)*.14)),F={cx:A.cx,cy:Math.max(R+8,A.cy-A.h*.5)},all=[A].concat(T);
    scene(0,3050*sc,function(p){darkness(env(p,.12,.2)*.55,all);},0);
    scene(0,2100*sc,function(p){spotlight(A.cx,A.cy+A.h*.45,A.w*.6,env(p,.15,.25),Math.sin(p*5)*26);},1);
    /* 1: petals rise from her feet, silk drifts around her */
    scene(0,1500*sc,function(p,t){
      var fy=A.cy+A.h*.5;
      for(var i=0;i<(n>1?18:10);i++){var u=cl(p*1.5-i*.03),q=i*2.4+u*3,x=A.cx+Math.cos(q)*A.w*.55*(.4+u*.6),y=fy-u*A.h*1.25+Math.sin(q)*9;petal(x,y,18,9*Math.abs(Math.cos(q*2))+2,q+1.2,env(u,.1,.3),i%3);}
      [-1,1].forEach(function(m){ribbon({cx:A.cx+m*A.w*.75,cy:fy+12},{cx:A.cx-m*A.w*.35,cy:A.cy-A.h*.75},m*.55,ease(p*1.5),ease(p*1.7-.7),11,t,env(p,.1,.3));});
      filigree(A.cx,fy,A.w*.62,t*.6,env(p,.2,.25)*.8,.3,p*1.8);
    },3);
    /* 2: the great dahlia takes shape */
    scene(520*sc,1150*sc,function(p,t){
      var a=env(p,.08,.14),open=io(p/.7);
      filigree(F.cx,F.cy,R*1.3,-t*.4,a*.6,.86,p*1.5);
      dahlia(F.cx,F.cy,R*(.85+.15*open)*(1-cl((p-.86)/.14)*.3),open,t*.25,a,t,{rings:4,count:16,fire:n>1?2:4,veins:1,tilt:.84});
      for(var i=0;i<12*n;i++){var u=(p*1.4+i*.083)%1;glow(F.cx+Math.sin(i*7+t)*R*.42*u,F.cy-u*R*1.3,3+rnd(i)*4,"gold",a*(1-u)*open);}
    },4);
    /* 3: it splits into petals that sweep to the blessed allies and wrap them */
    T.forEach(function(B,j){
      var self=Math.abs(B.cx-A.cx)<4&&Math.abs(B.cy-A.cy)<4,top={cx:B.cx,cy:Math.max(16,B.y-12)};
      scene(1520*sc,700*sc,function(p,t){
        var from=F,bend=(j%2?-1:1)*(self?.9:.42);
        petalStream(from,self?{cx:B.cx+1,cy:B.cy}:B,io(p),bend,n>1?10:6,9,t,env(p,.08,.1));
        ribbon(from,B,-bend*.8,ease(p*1.25),ease(p*1.4-.5),9,t,env(p,.1,.2));
      },5);
      scene(2080*sc,720*sc,function(p,t){
        var a=env(p,.12,.3);
        for(var i=0;i<(n>1?16:10);i++){var q=i/(n>1?16:10)*TAU+p*6.5,rr=1.25-.55*ease(p),x=B.cx+Math.cos(q)*B.w*.58*rr,y=B.cy+Math.sin(q)*B.h*.55*rr,z=Math.sin(q);petal(x,y,20+z*5,10+z*3,q+Math.PI*.62,a,i%3);if(i%2===0)flame(x,y+5,17,t,a*.8,i);}
        filigree(top.cx,top.cy,30,t*1.4,a,.9,p*2.5);
        dahlia(top.cx,top.cy,24*ease(p*2),io(p*1.5),t,a,t,{rings:3,count:11});
      },6);
      /* 4: activation — the seal blooms, red-gold light spreads, silk burns away into embers */
      scene(2400*sc,800*sc,function(p,t){
        var a=1-p;
        dahlia(top.cx,top.cy,24+20*ease(p*2),1,t*1.6,cl(1-p*1.3),t,{rings:3,count:12,fire:2});
        glow(B.cx,B.cy,B.w*.5*(.5+ease(p)),"gold",a*.4);glow(B.cx,B.cy,B.w*(.45+ease(p)*.3),"red",a*.45);
        scallop(B.cx,B.cy,B.w*.3+B.w*.32*ease(p),a*.8,.7,p*2);
        burstPetals(B.cx,B.cy,n>1?12:7,B.w*.75,p,a,j+2,[1,0,3]);
        embers(B.cx,B.cy,n>1?24:12,B.w*.6,p,t,a,j*13);
      },7);
    });
  }

  /* ================= Ultimate ================= */
  function ult(A,T,o){
    var sc=o.sc,n=o.n,w=W.innerWidth,h=W.innerHeight,S=Math.min(w,h),hit=o.at*sc,step=75*sc,end=hit+1650*sc,
        R=Math.max(130,S*.4),C={cx:Math.max(R*.62,Math.min(w-R*.62,mix(A.cx,w/2,.42))),cy:Math.max(R*.6,Math.min(h-R*.6,mix(A.cy,h*.46,.45)))};
    function T0(ms){return ms*sc;}
    var rel=hit-560*sc;                                  /* the finale is released here and arrives exactly on the damage numbers */
    /* 1: curtain of darkness */
    scene(0,end,function(p){var t=p*end;darkness(cl(t/T0(650))*cl((end-t)/T0(600))*.86,[A].concat(T),"#0d010b");},0);
    scene(0,end,function(p,t){var at=p*end,a=cl(at/T0(700))*cl((end-at)/T0(550));curtains(a,ease(at/T0(800)));
      spotlight(A.cx,A.cy+A.h*.45,A.w*.7,a*(.8+.2*cl((at-T0(2100))/T0(900))),Math.sin(at/900)*40);
      spotlight(C.cx,C.cy+R*.6,R*.62,a*.5*cl((at-T0(700))/T0(600)),-Math.sin(at/1100)*90);},1);
    scene(0,hit,function(p,t){for(var i=0;i<(n>1?26:13);i++){var u=(rnd(i)+p*.7)%1,x=rnd(i+40)*w+Math.sin(t*1.4+i)*22;petal(x,u*h,14+rnd(i*3)*12,(7+rnd(i)*5)*Math.abs(Math.cos(t*2+i))+1.5,t*.8+i,env(p,.1,.1)*.75,i%3);}},2);
    scene(T0(150),hit-T0(150),function(p,t){var a=env(p,.08,.1);
      [-1,1].forEach(function(m){var from={cx:m<0?-40:w+40,cy:h*.2},to={cx:A.cx-m*A.w*.2,cy:A.cy-A.h*.2};ribbon(from,to,m*.28,ease(p*3.2),ease(p*1.7-.75),22,t,a);ribbon({cx:from.cx,cy:h*.86},{cx:A.cx+m*A.w*.4,cy:A.cy+A.h*.4},-m*.3,ease(p*2.8-.25),ease(p*1.9-.95),15,t+2,a*.8,["#2a0334","#7a1c8c","#ff5a8c"]);});},4);
    scene(T0(350),T0(650),function(p,t){var fx=A.cx,fy=Math.max(34,A.y-8);filigree(fx,fy,46,t,env(p,.2,.2),.85,p*1.8);dahlia(fx,fy,34,io(p),t*.6,env(p,.1,.15),t,{rings:3,count:12,veins:1});},8);
    /* 2: the crimson dahlia — the giant bloom stands behind her (her card is cut out of it) */
    scene(T0(850),rel-T0(850),function(p,t){
      var dur=(rel-T0(850))/1000,s=p*dur,open=io(s/(1.35*sc||1)),a=cl(s/.25),charge=io((p-.58)/.42),pulse=1+Math.sin(t*9)*.02*charge;
      filigree(C.cx,C.cy,R*1.18*(.8+.2*open),t*.22,a*.75,.9,s/sc*.9);
      filigree(C.cx,C.cy,R*.82,-t*.5,a*.45*charge,.9);
      dahlia(C.cx,C.cy,R*pulse*(1-charge*.1),open,t*.14+charge*.7,a*.94,t,{rings:5,count:19,fire:n>1?2:4,veins:1,tilt:.86});
      if(charge>0){glow(C.cx,C.cy-R*.1,R*(.35+charge*.55),"gold",charge*.8);glow(C.cx,C.cy-R*.1,R*.3*charge,"white",charge);}
      cx.globalCompositeOperation="destination-out";cx.globalAlpha=1;cx.save();cx.translate(A.cx,A.cy);cx.scale(A.w*.66,A.h*.74);var g=cx.createRadialGradient(0,0,0,0,0,1);g.addColorStop(0,"rgba(0,0,0,.97)");g.addColorStop(.74,"rgba(0,0,0,.9)");g.addColorStop(1,"rgba(0,0,0,0)");cx.fillStyle=g;cx.fillRect(-1,-1,2,2);cx.restore();cx.globalCompositeOperation="source-over";
    },3);
    /* 3: burning garden — flowers sprout from energy rings, butterflies cross, everything is drawn into her */
    var gDur=rel-T0(1700),garden=[];
    for(var i=0;i<(n>1?9:5);i++){var fr=(i+.5)/(n>1?9:5);garden.push({x:w*(.06+.88*fr),y:h*(.66+.24*rnd(i+3))-(i%2)*h*.05,r:S*(.045+.032*rnd(i+11)),d:rnd(i+7)*.32});}
    scene(T0(1700),gDur+T0(450),function(p,t){
      var total=gDur+T0(450),at=p*total,a=cl(at/T0(200))*cl((total-at)/T0(450));
      garden.forEach(function(f,i){var q=cl((at/gDur-f.d)*2.4);if(q<=0)return;
        filigree(f.x,f.y+f.r*.55,f.r*1.7*ease(q*2),t*(i%2?1:-1),a*.8,.3,q*1.5);
        ribbon({cx:f.x+(i%2?18:-18),cy:f.y+f.r*2.4},{cx:f.x,cy:f.y},i%2?.4:-.4,ease(q*1.5),0,4,t,a*.85,["#1c0612","#5c0a3a","#c4124f"]);
        dahlia(f.x,f.y,f.r,io(q*1.3-.3),t*.5+i,a,t,{rings:3,count:12,fire:3,tilt:.7});});
    },5);
    scene(T0(1850),gDur,function(p,t){
      var a=env(p,.1,.12);
      for(var i=0;i<(n>1?44:20);i++){var u=(p*2.2+rnd(i)*1)%1,g=garden[i%garden.length],P=curve({cx:g.x,cy:g.y},A,u*u,(i%2?.35:-.35));glow(P[0],P[1],3+5*(1-u),i%3?"gold":"red",a*u);}
      [-1,1].forEach(function(m){ribbon({cx:C.cx+m*R*1.25,cy:C.cy+R*.5},{cx:C.cx-m*R*1.1,cy:C.cy-R*.45},m*.62,ease(p*2.4),ease(p*2.4-1.1),18,t,a);});
      for(var b=0;b<(n>1?9:5);b++){var q=b/(n>1?9:5)*TAU+p*3.4*(b%2?1:-1),rr=R*(.75+.45*rnd(b+2))*(1-p*.25),x=C.cx+Math.cos(q)*rr,y=C.cy+Math.sin(q*1.3)*rr*.6;butterfly(x,y,13+rnd(b)*13,Math.sin(q)*.5,t,a,b);embers(x,y+8,3,9,(t*1.7+b)%1,t,a*.7,b);}
      glow(A.cx,A.cy,A.w*(.3+p*.75),"gold",a*p*.55);glow(A.cx,A.cy,A.w*(.5+p),"red",a*p*.5);
    },6);
    /* 4: grand finale — the bloom bursts apart into burning blades */
    scene(rel,T0(420),function(p,t){
      dahlia(C.cx,C.cy,R*(.9+ease(p)*.45),1,t*.14+p*2,cl(1-p*1.5),t,{rings:5,count:19,fire:2,veins:1,tilt:.86});
      glow(C.cx,C.cy,R*(.5+p),"gold",(1-p)*.85);glow(C.cx,C.cy,R*.4*(1-p),"white",1-p*1.6);
      scallop(C.cx,C.cy,R*1.5*ease(p),1-p,.8,p*2);
      burstPetals(C.cx,C.cy,n>1?36:18,R*1.6,p,cl(1.4-p*1.4),3);
    },7);
    T.forEach(function(B,j){
      var arr=(o.times&&o.times[j]!=null?o.times[j]*sc:hit+j*step),st=rel+T0(40),fly=arr-st,dur=fly+T0(230);
      scene(st,dur,function(p,t){
        var at=p*dur,fade=at>fly?cl(1-(at-fly)/T0(230)):1;
        [[.3,0,3],[-.22,1,0],[.08,2,2]].forEach(function(k,m){
          var u=Math.pow(cl((at-T0(m*28))/(fly-T0(m*28))),1.7),bend=k[0]*(j%2?-1:1);
          ribbon(C,B,bend,u,cl(u-.62),m?11:17,t+m,fade,[["#7c0b33","#e4143f","#ffd27a"],["#8a1a10","#ff7a1f","#fff0b8"],["#3c0a45","#c4127a","#ff8ab0"]][k[1]]);
          if(u>0&&u<1){var P=curve(C,B,u,bend),Q=curve(C,B,Math.min(1,u+.03),bend),d=Math.atan2(Q[1]-P[1],Q[0]-P[0]);glow(P[0],P[1],30,"red",.8);petal(P[0]-Math.cos(d)*38,P[1]-Math.sin(d)*38,S*.11,S*.035,d,1,k[2]);flame(P[0],P[1],38,t,1,m,d-Math.PI/2);}
        });
        for(var b=0;b<2;b++){var u=cl(at/fly-b*.14),P=curve(C,B,u,(b?.55:-.5));if(u>0&&u<1)butterfly(P[0],P[1],16,(b?.4:-.4),t,fade,b+j);}
      },8);
    });
    /* 5: ashes of the garden */
    scene(hit+T0(420),T0(1230),function(p,t){
      var a=1-p;
      garden.forEach(function(f,i){dahlia(f.x,f.y+p*8,f.r*(1-p*.3),1,i,a*a,t,{rings:3,count:12,ash:cl(p*2.4),tilt:.7});embers(f.x,f.y,6,f.r,p,t,a,i*17);});
      for(var i=0;i<(n>1?30:14);i++){var x=rnd(i+90)*w+Math.sin(t*1.2+i)*20,y=rnd(i+91)*h*.7+p*h*(.12+rnd(i)*.12);petal(x,y,15,8*Math.abs(Math.cos(t*1.6+i))+1.5,i+t*.5,env(p,.15,.45),i%3?4:0);}
      for(var b=0;b<6;b++){var bx=C.cx+Math.cos(b*1.05)*R*(1+p*.3),by=C.cy+Math.sin(b*1.05)*R*.55-p*50;butterfly(bx,by,17*(1-p),0,t,a*(1-cl(p*2-.8)),b);embers(bx,by,9,22+p*30,p,t,cl(p*2)*a,b*5);}
    },2);
  }
  /* Per-target fire flower; spawned by the damage cue itself, so light and number always coincide. */
  function impactUlt(B,o){
    var sc=o.sc,n=o.n,R=Math.max(40,Math.min(92,B.h*.82,B.w*.66)),seed=(B.cx+B.cy)%9;
    scene(0,1250*sc,function(p,t){
      cracks(B.cx,B.cy+B.h*.4,B.w*.9,p,t,env(p,.04,.45),seed);
    },5);
    scene(0,1150*sc,function(p,t){
      glow(B.cx,B.cy,R*2*(.6+p*.4),"red",(1-p)*.8);
      dahlia(B.cx,B.cy,R*(.75+.4*ease(p*1.6)),ease(p*3.6),p*1.1,cl(1.7-p*2),t,{rings:4,count:15,fire:2,veins:1,tilt:.72,ash:cl(p*2-.9)});
      glow(B.cx,B.cy,R*.8*(1-p),"gold",.75-p*2);glow(B.cx,B.cy,R*.4*(1-p),"white",.8-p*3);
      for(var k=0;k<3;k++){var q=cl(p*1.8-k*.14);scallop(B.cx,B.cy+B.h*.18,B.w*(.22+k*.1+ease(q)*.55),q>0?(1-q)*.75:0,.45,k+p*2);}
      burstPetals(B.cx,B.cy,n>1?20:11,R*1.8,p,1-p*p,seed,[0,1,3,2]);
      for(var i=0;i<6;i++)flame(B.cx+(i-2.5)*B.w*.15,B.cy+B.h*.42,R*(.75-Math.abs(i-2.5)*.13)*env(p,.1,.7),t,env(p,.08,.6),i,0,i%2?"vflame":"flame");
      embers(B.cx,B.cy,n>1?24:12,R,p,t,1-p,seed);
    },7);
  }

  /* ================= Talent, partnership, Break, Super Break ================= */
  /* Talent follow-up: seal lights petal by petal, red energy runs round it, then a slim flame blooms toward the target. */
  function talent(A,B,o){
    var sc=o.sc,dur=o.dur,top={cx:A.cx,cy:Math.max(34,A.y-6)};
    scene(0,dur*.75+320*sc,function(p,t){
      var a=env(p,.1,.3);filigree(top.cx,top.cy,34,t*1.2,a,.9,p*2.6);
      for(var i=0;i<8;i++){var q=cl(p*2.6*8/8*4-i*.45);petal(top.cx,top.cy,24*ease(q),12*ease(q),i*TAU/8-Math.PI/2,a*q,i%2?1:0);}
      glow(top.cx,top.cy,30*ease(p*2),"gold",a);
      var e=p*TAU*2.2;glow(top.cx+Math.cos(e)*26,top.cy+Math.sin(e)*23,9,"red",a);
    },6);
    scene(dur*.3,dur*.7+90*sc,function(p,t){var u=io(p*(dur*.7+90*sc)/(dur*.7));petalStream(top,B,u,(o.i%3-1)*.34||.16,o.n>1?5:3,7,t,p>.85?(1-p)/.15:1,null);},7);
  }
  function impactFollow(B,o){
    var R=Math.max(30,B.h*.4);
    scene(0,520*o.sc,function(p,t){dahlia(B.cx,B.cy,R*(.8+.4*p),ease(p*3),p*2,1-p,t,{rings:3,count:11});glow(B.cx,B.cy,R*1.1,"gold",1-p*1.6);burstPetals(B.cx,B.cy,o.n>1?9:5,R*1.7,p,1-p,B.cx%5,[0,1]);flame(B.cx,B.cy+R*.5,R*1.6*(1-p),t,1-p,2);},6);
  }
  /* She lends her fire to a partner's attack: a ribbon of petals from her to the ally. */
  function link(D,A,o){
    var sc=o.sc;
    scene(0,620*sc,function(p,t){
      var u=ease(p*1.7);ribbon(D,A,.3,u,ease(p*1.7-.75),13,t,env(p,.05,.25),o.ff?["#7c0b33","#ff5a1f","#fff0b8"]:null);
      for(var i=0;i<(o.n>1?8:5);i++){var v=u-i*.09;if(v>0&&v<1){var P=curve(D,A,v,.3);petal(P[0],P[1]+Math.sin(i*3+t*8)*7,17,9,v*8+i,env(p,.05,.25),o.ff&&i%2?3:i%3);flame(P[0],P[1]+4,15,t,(1-p),i);}}
      dahlia(D.cx,Math.max(30,D.y),20,io(p*2.5),t,env(p,.1,.4),t,{rings:3,count:10});
      if(p>.45){glow(A.cx,A.cy,A.w*.45,o.ff?"gold":"red",(1-p)*1.4);filigree(A.cx,A.cy+A.h*.42,A.w*.5,t,(1-p)*1.5,.3);}
    },4);
  }
  /* Petals accompany the ally's own strike. Additive only: the ally's animation is untouched. */
  function assist(A,T,o){
    var sc=o.sc;
    T.forEach(function(B,i){
      scene(o.from,o.to-o.from+200*sc,function(p,t){
        var u=io(p*(o.to-o.from+200*sc)/(o.to-o.from)),a=p>.82?(1-p)/.18:1,bend=(i%2?-.26:.26);
        if(o.ff){[bend,-bend*.55].forEach(function(b,k){ribbon(A,B,b,u,cl(u-.4),k?6:10,t+k,a,k?["#7c0b33","#e4143f","#ff8ab0"]:["#c4124f","#ff6a13","#fff0b8"]);
            for(var j=0;j<(o.n>1?6:4);j++){var v=u-j*.07;if(v>0&&v<1){var P=curve(A,B,v,b);petal(P[0],P[1],18-j,9,v*11+j+k,a*(1-j*.12),(j+k)%2?3:0);flame(P[0],P[1]+4,18-j*2,t,a*.8,j+k*5);}}});}
        else petalStream(A,B,u,bend,o.n>1?4:3,6,t,a*.85);
      },3);
    });
  }
  function impactAssist(B,o){
    var R=Math.max(30,B.h*.42);
    scene(0,560*o.sc,function(p,t){dahlia(B.cx,B.cy,R*(.6+.6*ease(p)),ease(p*3),-p*2,(1-p)*.9,t,{rings:3,count:10});burstPetals(B.cx,B.cy,o.n>1?8:5,R*1.9,p,1-p,B.cy%6,o.ff?[3,0]:[0,2]);if(o.ff){glow(B.cx,B.cy,R*1.5,"gold",(1-p)*.7);scallop(B.cx,B.cy,R*1.5*ease(p),1-p,.6,p);}},5);
  }
  /* Weakness Break: the Toughness bar shatters into a fire flower. Starts on the Break damage cue. */
  function brk(B,bar,o){
    var sc=o.sc,n=o.n,R=Math.max(34,Math.min(B.h*.68,B.w*.66)),by=bar?bar.cy:B.cy+B.h*.2,bx=bar?bar.cx:B.cx,bw=bar?bar.w:B.w*.85;
    scene(0,620*sc,function(p){
      for(var i=0;i<12;i++){var x=bx-bw/2+bw*(i+.5)/12,d=ease(p);cx.save();cx.translate(x+(i-5.5)*d*7,by+(rnd(i)-.65)*d*40+p*p*46);cx.rotate((rnd(i+4)-.5)*p*9);cx.globalAlpha=1-p;cx.fillStyle=i%2?"#fff3d6":"#ffb03c";cx.beginPath();cx.moveTo(-bw/26,-3);cx.lineTo(bw/22,-1);cx.lineTo(bw/30,4);cx.lineTo(-bw/22,2);cx.fill();cx.restore();}
      glow(bx,by,bw*.55*(1-p*.5),"gold",1-p*1.6);
    },9);
    scene(60*sc,1150*sc,function(p,t){
      cracks(B.cx,B.cy,B.w*.66,p,t,env(p,.05,.4),B.cx%5);
      dahlia(B.cx,B.cy,R*(.85+.3*ease(p)),ease(p*2.2),p*.9,cl(1.9-p*2.2),t,{rings:4,count:14,fire:2,tilt:.76});
      burstPetals(B.cx,B.cy,n>1?14:8,R*1.9,cl(p*1.3),1-p,4,[0,1,2]);
      scallop(B.cx,B.cy,R*1.7*ease(p),1-p*1.2,.6,p);
      label("BREAK",B.cx,B.y-24-ease(p)*10,Math.max(B.w<120?14:22,Math.min(32,B.w*.17)),p,env(p,.03,.25),"#ffcf6a","#e01850");
    },8);
  }
  /* Super Break: seal flares and petals spin up during o.lead, a lance of fire pierces the flower exactly at o.lead. */
  function superBreak(B,o){
    var sc=o.sc,n=o.n,lead=o.lead,R=Math.max(34,Math.min(B.h*(o.lite?.45:.64),B.w*(o.lite?.45:.62))),c1=o.ff?"#ffb020":"#ffd27a";
    if(!o.again&&lead>40)scene(0,lead+40,function(p,t){
      var a=cl(p*3);filigree(B.cx,B.cy,R*1.15,t*4,a,.78,p*1.6);glow(B.cx,B.cy,R*(.4+p*.7),"red",a*.8);
      for(var i=0;i<(o.lite?7:12);i++){var q=i/(o.lite?7:12)*TAU+p*p*9,rr=R*(1.5-p*.95);petal(B.cx+Math.cos(q)*rr,B.cy+Math.sin(q)*rr*.7,22,11,q+Math.PI*.6,a,o.ff&&i%2?3:i%3);}
      dahlia(B.cx,B.cy,R*.62,io(p),t*3,a,t,{rings:3,count:11});
    },6);
    scene(lead,(o.again?420:900)*sc,function(p,t){
      if(o.again){glow(B.cx,B.cy,R*.9,"gold",1-p);burstPetals(B.cx,B.cy,6,R*1.3,p,1-p,t%3,o.ff?[3,0]:[0,1]);return;}
      var L={cx:B.cx-R*2.1,cy:B.cy+R*.95},H={cx:B.cx+R*2.1,cy:B.cy-R*.95};
      ribbon(L,H,0,ease(p*5),ease(p*3-.5),o.lite?9:15,t*3,1-p,o.ff?["#c4124f","#ff6a13","#fff3d6"]:["#7c0b33","#ff3d4e","#fff3d6"]);
      for(var i=0;i<5;i++){var u=cl(p*4-i*.2);flame(mix(L.cx,H.cx,u),mix(L.cy,H.cy,u),R*.6,t,(1-p)*(u<1?1:.4),i,Math.atan2(H.cy-L.cy,H.cx-L.cx)-Math.PI/2);}
      dahlia(B.cx,B.cy,R*(.9+.55*ease(p*1.5)),1,p*2.2,cl(1-p*1.6),t,{rings:4,count:15,fire:2,veins:1,tilt:.76});
      glow(B.cx,B.cy,R*1.4*(1-p),"gold",1-p*1.7);
      burstPetals(B.cx,B.cy,o.lite?10:(n>1?24:13),R*2.2,p,1-p*p,7,o.ff?[3,0,3,1]:[0,1,3]);
      scallop(B.cx,B.cy+B.h*.1,R*(.5+1.55*ease(p)),(1-p)*.8,.55,p*3);
      if(!o.lite)scallop(B.cx,B.cy+B.h*.1,R*(.3+1.4*ease(p*1.3)),1-p*1.2,.55,1);
      embers(B.cx,B.cy,o.lite?8:(n>1?20:10),R,p,t,1-p,3);
    },8);
    if(!o.again)scene(lead,950*sc,function(p){label("SUPER BREAK",B.cx,B.y-30-ease(p)*10-(o.row||0)*24,Math.max(B.w<120?12:17,Math.min(30,B.w*.14))*(o.lite?.8:1),p,env(p,.03,.3),c1,"#d1164f");},10);
  }

  /* ---- public hooks used by the director ---- */
  var lastSB=[];
  W.gaDlClear=function(){timers.forEach(clearTimeout);timers=[];lastSB=[];arrive={};clear();};
  W.gaDlFx=function(cat,A,T,o){
    var n=level();T=(T||[]).filter(Boolean);if(!n||!A||!A.w||!T.length)return;o=o||{};o.n=n;o.sc=o.sc||1;
    if(cat==="skill"){arrive.partner=performance.now()+2400*o.sc;skill(A,T,o);}
    else if(cat==="ultimate"){arrive.wilt=performance.now()+(o.at||4000)*o.sc+120;o.at=o.at||4000;ult(A,T,o);
      /* gentle camera push toward her; transforms only, released before the finale */
      var f=document.querySelector("#gaBattle .ga-field");if(f&&f.animate){var r=f.getBoundingClientRect(),org=Math.round(A.cx-r.left)+"px "+Math.round(A.cy-r.top)+"px",k=n>1?1.05:1.025;
        f.animate([{transformOrigin:org,transform:"scale(1)"},{transformOrigin:org,transform:"scale("+k+")",offset:.3},{transformOrigin:org,transform:"scale("+k+")",offset:.7},{transformOrigin:org,transform:"scale(1)"}],{duration:(o.at-200)*o.sc,easing:"ease-in-out"});}}
    else{o.at=o.at||1200;basic(A,T,o);}
  };
  W.gaDlImpact=function(B,o){var n=level();if(!n||!B||!B.w)return;o.n=n;o.sc=o.sc||1;(o.cat==="ultimate"?impactUlt:o.cat==="follow"?impactFollow:o.cat==="assist"?impactAssist:impactBasic)(B,o);};
  W.gaDlCue=function(kind,a,b,o){
    var n=level();if(!n||!a||!a.w)return;o.n=n;o.sc=o.sc||1;
    if(kind==="talent")talent(a,b,o);
    else if(kind==="link")link(a,b,o);
    else if(kind==="assist")assist(a,b.filter(Boolean),o);
    else if(kind==="break")brk(a,b,o);
    else if(kind==="super"){
      /* queue: same target again → small pulse; several at once → lighter blooms with stacked captions, timing unchanged */
      var now=performance.now();lastSB=lastSB.filter(function(s){return now-s.t<600*o.sc;});
      o.again=lastSB.some(function(s){return Math.abs(s.x-a.cx)<8&&Math.abs(s.y-a.cy)<8;});o.lite=lastSB.length>0;o.row=0;
      if(!o.again)lastSB.push({t:now,x:a.cx,y:a.cy});superBreak(a,o);
    }
  };

  /* ---- persistent card states (called on every card refresh, local and online alike) ---- */
  var PETAL='<path d="M1 7C3 1 8 0 11 7C9 12 5 15 4 14C1 12 0 10 1 7Z" fill="url(#dlG)" stroke="#ffb36b" stroke-width=".5"/>';
  function defs(){
    if(document.getElementById("dlDefs"))return;var d=document.createElement("div");d.id="dlDefs";d.setAttribute("aria-hidden","true");d.style.cssText="position:absolute;width:0;height:0;overflow:hidden";
    d.innerHTML='<svg width="0" height="0"><defs><linearGradient id="dlG" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#4a0526"/><stop offset=".55" stop-color="#d11648"/><stop offset="1" stop-color="#ff9a6a"/></linearGradient><linearGradient id="dlF" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#c4124f"/><stop offset=".55" stop-color="#ff6a13"/><stop offset="1" stop-color="#fff0b8"/></linearGradient><linearGradient id="dlW" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#12021a"/><stop offset=".6" stop-color="#6b0f4a"/><stop offset="1" stop-color="#e0345a"/></linearGradient></defs></svg>';
    document.body.appendChild(d);
  }
  function mark(wilt){
    var s='<svg class="dl-mk'+(wilt?" w":"")+'" viewBox="0 0 26 26"><g class="c">';
    [[8,12.5,0],[8,9,22.5],[5,6,0]].forEach(function(r,l){var out='<g class="'+(l?"":"o")+'">';for(var i=0;i<r[0];i++){var L=r[1],w=L*.3;out+='<path d="M13 13Q'+(13+L*.55)+" "+(13-w)+" "+(13+L)+" 13Q"+(13+L*.55)+" "+(13+w)+' 13 13Z" fill="url(#'+(wilt?"dlW":"dlG")+')" stroke="'+(wilt?"#ff5a7a":"#ffc27a")+'" stroke-width=".6" transform="rotate('+(i*360/r[0]+r[2])+' 13 13)"/>';}s+=out+"</g>";});
    return s+'<path d="M13 10L15.4 13L13 16L10.6 13Z" fill="'+(wilt?"#ff8a9c":"#ffe0a0")+'"/></g></svg>';
  }
  function build(kind,ff){
    var e=document.createElement("span"),h='<span class="dl-glow"></span>';e.className="dl-au "+kind+(ff?" ff":"");e.setAttribute("aria-hidden","true");
    if(kind==="partner"){
      h+='<span class="dl-fire">';for(var f=0;f<9;f++)h+='<i style="left:'+(f*11.4)+'%;animation-delay:-'+(rnd(f)*1.1).toFixed(2)+'s"></i>';h+="</span>";
      [["-5px","58%"],["-6px","14%"],["96%","66%"],["95%","24%"],["28%","92%"],["70%","90%"]].forEach(function(p,i){h+='<svg class="dl-pt" viewBox="0 0 12 15" style="left:'+p[0]+";top:"+p[1]+";animation-delay:-"+(i*1.07).toFixed(2)+'s">'+(ff&&i%2?PETAL.replace("dlG","dlF"):PETAL)+"</svg>";});
    }else h+='<svg class="dl-scar" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M1 30C9 24 4 12 16 7S30 4 34 1M99 68C90 74 96 87 84 93S70 95 66 99M2 74C8 82 3 92 17 98M98 28C91 20 97 9 83 2"/></svg>';
    e.innerHTML=h+mark(kind==="wilt");return e;
  }
  function sync(card,kind,on,ff,dead){
    var key="dl_"+kind,el=card[key];
    if(el&&!el.isConnected)el=card[key]=null;
    if(on&&!el){defs();el=card[key]=build(kind,ff);var wait=(arrive[kind]||0)-performance.now();if(wait>0&&wait<8000&&level())el.style.animationDelay=Math.round(wait)+"ms";card.appendChild(el);}
    else if(on)el.classList.toggle("ff",!!ff);
    else if(el){card[key]=null;if(dead){el.remove();return;}el.style.animationDelay="";el.classList.add("dl-out");setTimeout(function(){el.remove();},1000);}
  }
  W.gaDlCard=function(card,ch){
    function has(id){return !ch.defeated&&ch.statusEffects.some(function(e){return e.effectId===id;});}
    var p=has("dl_partner"),w=has("dl_wilt");card.classList.toggle("dl-partner",p);card.classList.toggle("dl-wilt",w);
    sync(card,"partner",p,ch.characterId==="hsr.firefly",ch.defeated);sync(card,"wilt",w,false,ch.defeated);
  };
  /* A state reacting (partner attacking / wilted enemy being hit). */
  W.gaDlReact=function(card,kind){
    var el=card&&card["dl_"+kind];if(!el||!el.isConnected||el.classList.contains("dl-react"))return;el.classList.add("dl-react");setTimeout(function(){el.classList.remove("dl-react");},900);
    if(kind==="wilt"&&level()){var r=card.getBoundingClientRect();scene(0,620,function(p,t){for(var i=0;i<3;i++)flame(r.left+14+i*9,r.top+14,26*(1-p)+4,t,1-p,i,(i-1)*.4);glow(r.left+6,r.top+4,30*(1-p*.5),"red",1-p);},4);}
  };
})(window);
