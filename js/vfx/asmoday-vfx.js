
(function(){
var W=window,D=document,TAU=6.2832,live=null,marks=new Set,mraf=0,last=0;
function cl(v){return v<0?0:v>1?1:v}
function sg(p,a,b){return cl((p-a)/(b-a))}
function io(v){return v*v*(3-2*v)}
function rn(i){var v=Math.sin(i*127.1+5)*43758.5453;return v-Math.floor(v)}
function small(){var G=W.GachaArena;return innerWidth<700||!!(G&&G.CombatVFX&&G.CombatVFX.Settings.get()==="reduced")}
function level(){var G=W.GachaArena,l=G&&G.CombatVFX?G.CombatVFX.Settings.get():"full";if(l==="off")return l;return (W.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches)?"reduced":"full"}
function el(id){return D.querySelector('[data-aha-id="'+id+'"]')}
function mid(id){var e=el(id);if(!e)return null;var r=e.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height}}
/* ---------- drawing kit ---------- */
var g;
function path(p){g.beginPath();p.forEach(function(v,i){g[i?"lineTo":"moveTo"](v[0],v[1])});g.closePath()}
function seg(a,b,c,w,al){if(al<=0)return;g.globalAlpha=cl(al);g.strokeStyle=c;g.lineWidth=w;g.beginPath();g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1]);g.stroke()}
function glow(x,y,r,c,al){if(r<=0||al<=0)return;var q=g.createRadialGradient(x,y,0,x,y,r);q.addColorStop(0,c);q.addColorStop(1,"rgba(0,0,0,0)");g.globalAlpha=cl(al);g.globalCompositeOperation="lighter";g.fillStyle=q;g.fillRect(x-r,y-r,r*2,r*2);g.globalCompositeOperation="source-over"}
var V=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]],F=[[0,1,2,3],[5,4,7,6],[4,0,3,7],[1,5,6,2],[4,5,1,0],[3,2,6,7]];
/* true 3D cube: rotation, perspective, back-face sorting, lit faces, inner sigil, reflection */
function cube(x,y,s,rx,ry,al,open){if(s<1||al<=0)return;var cx=Math.cos(rx),sx=Math.sin(rx),cy=Math.cos(ry),sy=Math.sin(ry);
  function pr(v){var X=v[0]*cy+v[2]*sy,Z=v[2]*cy-v[0]*sy,Y=v[1]*cx-Z*sx,z=v[1]*sx+Z*cx,k=s*4.5/(4.5+z);return[x+X*k,y+Y*k,z]}
  F.map(function(f,i){var n=[0,0,0];f.forEach(function(j){for(var a=0;a<3;a++)n[a]+=V[j][a]/4});var p=f.map(function(j){return pr(V[j].map(function(c,a){return c+n[a]*(open||0)}))});return{p:p,i:i,z:(p[0][2]+p[2][2])/2}})
  .sort(function(a,b){return b.z-a.z}).forEach(function(f){var p=f.p,l=cl(.5-f.z*.45);g.globalAlpha=cl(al)*(f.z>0?.55:.96);path(p);g.fillStyle="rgb("+(18+150*l*l|0)+","+(2+14*l|0)+","+(10+34*l|0)+")";g.fill();
    g.strokeStyle="#ff2f5b";g.lineWidth=Math.max(1,s*.14);g.globalAlpha=cl(al)*.25;g.stroke();g.lineWidth=Math.max(.7,s*.035);g.globalAlpha=cl(al);g.stroke();
    if(s>9&&f.z<.2){function at(u,v){var a=[p[0][0]+(p[1][0]-p[0][0])*u,p[0][1]+(p[1][1]-p[0][1])*u],b=[p[3][0]+(p[2][0]-p[3][0])*u,p[3][1]+(p[2][1]-p[3][1])*u];return[a[0]+(b[0]-a[0])*v,a[1]+(b[1]-a[1])*v]}
      var ph=(ry*.35+f.i*.17)%1;if(ph<0)ph++;g.strokeStyle="#ff7a92";g.lineWidth=1;g.globalAlpha=al*.7;path([at(.5,.18),at(.82,.5),at(.5,.82),at(.18,.5)]);g.stroke();path([at(.34,.34),at(.66,.34),at(.66,.66),at(.34,.66)]);g.stroke();
      seg(at(0,ph),at(.34,ph),"#ffd48a",1,al*.8);seg(at(.66,1-ph),at(1,1-ph),"#ffd48a",1,al*.8);seg(at(ph,0),at(cl(ph-.3),1),"#eef4ff",s*.05,al*.3)}})}
/* jagged dimensional rift */
function rift(x1,y1,x2,y2,open,al,seed){if(open<=0||al<=0)return;var a=[],b=[],dx=x2-x1,dy=y2-y1,L=Math.hypot(dx,dy)||1,nx=-dy/L,ny=dx/L,i;for(i=0;i<=12;i++){var t=i/12,j=(rn(i+seed)-.5)*L*.09,o=Math.sin(t*3.1416)*open,X=x1+dx*t+nx*j,Y=y1+dy*t+ny*j;a.push([X+nx*o,Y+ny*o]);b.unshift([X-nx*o,Y-ny*o])}
  g.globalAlpha=cl(al);path(a.concat(b));g.fillStyle="#0a0006";g.fill();g.strokeStyle="#e0123f";g.lineWidth=7;g.globalAlpha=al*.35;g.stroke();g.lineWidth=1.4;g.strokeStyle="#fff0f3";g.globalAlpha=al;g.stroke()}
/* geometric seal: nested counter-rotating polygons + ticks. tilt<1 lays it on the floor */
function seal(x,y,r,t,al,tilt,sides){if(r<=0||al<=0)return;for(var k=0;k<3;k++){var R=r*(1-k*.26),p=[],i,n=sides||4;for(i=0;i<n;i++){var q=t*(k&1?-1.6:1)+k*.785+i*TAU/n;p.push([x+Math.cos(q)*R,y+Math.sin(q)*R*tilt])}g.globalAlpha=cl(al);path(p);g.strokeStyle=k===1?"#e8c372":"#f0224e";g.lineWidth=k?1.2:2.5;g.stroke();p.forEach(function(v,i){seg(v,p[(i+1)%n],"#f0224e",6,al*.18);seg([x+(v[0]-x)*.78,y+(v[1]-y)*.78],v,"#eef4ff",1,al*.6)})}}
/* folded pane of space */
function pane(x,y,w,h,fold,al){if(al<=0)return;var k=Math.cos(fold)*w/2,s=Math.sin(fold)*h*.18,p=[[x-k,y-h/2+s],[x+k,y-h/2-s],[x+k,y+h/2+s],[x-k,y+h/2-s]];g.globalAlpha=al*.16;path(p);g.fillStyle="#d0103c";g.fill();g.globalAlpha=cl(al*.8);g.strokeStyle="#ff5573";g.lineWidth=1;g.stroke();seg(p[0],p[2],"#eef4ff",.7,al*.45)}
function burst(x,y,p,R,n,seed){if(p<=0||p>=1)return;for(var i=0;i<n;i++){var a=rn(i+seed)*TAU,d=R*(1-Math.pow(1-p,3))*(.3+rn(i+seed+7)),X=x+Math.cos(a)*d,Y=y+Math.sin(a)*d+p*p*30,s=4+rn(i+2)*9;if(i%3===0)cube(X,Y,s*.7,p*7+i,p*5,1-p);else{g.globalAlpha=1-p;path([[X+Math.cos(p*8+i)*s,Y+Math.sin(p*8+i)*s],[X+Math.cos(p*8+i+2.3)*s*.6,Y+Math.sin(p*8+i+2.3)*s*.6],[X+Math.cos(p*8+i+4)*s*.4,Y+Math.sin(p*8+i+4)*s*.4]]);g.fillStyle=i%5?"#c4143d":"#eef4ff";g.fill()}}}
/* shared impact: flash, cracks, layered square shockwaves, shards */
function impact(t,p,R,seed){if(p<=0||p>=1)return;glow(t.x,t.y,R*.8,"#ffe6ea",1-sg(p,0,.18));for(var i=0;i<7;i++){var a=i*.9+rn(seed+i),m=[t.x+Math.cos(a)*R*.55*io(sg(p,0,.35)),t.y+Math.sin(a)*R*.55*io(sg(p,0,.35))];seg([t.x,t.y],m,"#fff0f3",1.5,1-p);seg(m,[m[0]+Math.cos(a+.7)*R*.5*sg(p,.1,.4),m[1]+Math.sin(a+.7)*R*.5*sg(p,.1,.4)],"#f0224e",2.5,1-p)}
  [0,.16,.34].forEach(function(o,i){var q=sg(p,o,o+.6);if(q>0&&q<1){g.save();g.translate(t.x,t.y);g.rotate(.785+i*.4+q*.5);g.globalAlpha=1-q;g.strokeStyle=["#f0224e","#1b0008","#e8c372"][i];g.lineWidth=[4,9,1.5][i];var r=R*(.2+q);g.strokeRect(-r*.7,-r*.7,r*1.4,r*1.4);g.restore()}});burst(t.x,t.y,p,R*1.3,small()?9:18,seed)}
/* ---------- ability choreography. p = 0..1 ---------- */
var KIT={
basic:{dur:1150,hit:700,draw:function(p,A,T){var t=T[0],o=[A.x,A.y-A.h*.55],e=[t.x-t.w*.6,t.y-t.h*.2],i;
  for(i=0;i<5;i++)rift(A.x+(i-2)*A.w*.3,A.y-A.h*.6,A.x+(i-2)*A.w*.55,A.y+(rn(i)-.5)*A.h,2*sg(p,0,.15),1-sg(p,.3,.45),i*9);
  if(p<.42){var f=io(sg(p,0,.25));for(i=0;i<8;i++){var d=13+(1-f)*55;cube(o[0]+(i&1?d:-d)*.8,o[1]+(i&2?d:-d)*.8+(i&4?7:-7),9,p*5,p*7,f)}cube(o[0],o[1],22*f,.5+p*4,p*9,1);for(i=0;i<4;i++){var q=p*14+i*1.57;cube(o[0]+Math.cos(q)*44,o[1]+Math.sin(q)*18,6,q,q,f)}glow(o[0],o[1],46,"#ff1f4f",f*.8)}
  rift(o[0]+38,o[1]-44,o[0]+38,o[1]+44,13*Math.sin(sg(p,.3,.52)*3.14),1,3);rift(e[0],e[1]-48,e[0],e[1]+48,14*Math.sin(sg(p,.38,.62)*3.14),1,8);
  var m=sg(p,.38,.52);if(m>0&&m<1)for(i=-1;i<2;i+=2)seg([o[0]+38,o[1]+i*16],[e[0],e[1]+i*16],"#f0224e",1.2,Math.sin(m*3.14));
  if(p>.44&&p<.62){var n=io(sg(p,.44,.56));for(i=3;i>=0;i--)cube(e[0]+(t.x-e[0])*cl(n-i*.14),e[1]+(t.y-e[1])*cl(n-i*.14),21,p*9,p*11,i?.25/i:1,.5*sg(p,.5,.6))}
  if(p>.46&&p<.64){var c=io(sg(p,.5,.61)),R=t.w*.9*(1-c)+8;for(i=0;i<8;i++){var q=i*.785+.39;cube(t.x+Math.cos(q)*R,t.y+Math.sin(q)*R,9,q+p*6,p*8,1)}for(i=-1;i<2;i+=2){pane(t.x+i*R,t.y,t.w*.55,t.h*.8,.9*i,1-c*.3);seg([t.x-t.w*.7,t.y+i*t.h*.17],[t.x+t.w*.7,t.y+i*t.h*.17],"#ff5573",1,c);seg([t.x+i*t.w*.17,t.y-t.h*.6],[t.x+i*t.w*.17,t.y+t.h*.6],"#ff5573",1,c)}}
  impact(t,sg(p,.61,1),t.w*.85,5)}},
skill:{dur:2400,hit:1700,draw:function(p,A,T){var a=1-sg(p,.82,1),i,u=Math.min(innerWidth,innerHeight);
  g.globalAlpha=.45*sg(p,0,.15)*a;g.fillStyle="#0c0007";g.fillRect(0,0,innerWidth,innerHeight);
  seal(A.x,A.y+A.h*.42,A.w*1.25*io(sg(p,0,.2)),p*5,a,.34);rift(A.x-u*.22,A.y-A.h*.85,A.x+u*.22,A.y-A.h*.65,22*io(sg(p,.08,.3))*(1-sg(p,.7,.85)),1,21);
  var pts=[],N=small()?3:4,form=io(sg(p,.18,.42)),re=io(sg(p,.42,.55));
  for(i=0;i<N*3;i++){var cx=i%N-(N-1)/2,cy=(i/N|0)-1,s=Math.min(44,u*.085),X=A.x+cx*s*(1+re*.3*(cy&1?-1:1)),Y=A.y-A.h*.9+cy*s*.75+cx*cx*5*re;pts.push([A.x+(X-A.x)*form,A.y-A.h*.75+(Y-A.y+A.h*.75)*form])}
  var k=a*sg(p,.18,.25)*(1-sg(p,.64,.72));pts.forEach(function(v,i){if(i%N<N-1)seg(v,pts[i+1],"#f0224e",1.5,k);if(i+N<pts.length)seg(v,pts[i+N],"#f0224e",1.5,k);if(i%2)pane(v[0],v[1],34,34,p*7+i,k*.7)});
  pts.forEach(function(v,i){cube(v[0],v[1],11,.6+re*1.571*(i%2),p*3+re*1.571,k)});glow(A.x,A.y-A.h*.9,70,"#ffb3c0",k*.7*form);
  T.forEach(function(t,n){var o=sg(p,.36,.5),c=io(sg(p,.52,.7)),R=(t.w*.85)*(1-c*.55),h=(t.h*.55)*(1-c*.4),v=[],i;
    if(p>.36&&p<.71){for(i=0;i<8;i++){var q=(i%4)*1.571+p*2.5*(i<4?1:-1)*(1-c)+.785;v.push([t.x+Math.cos(q)*R,t.y+(i<4?-h:h)+Math.sin(q)*R*.3])}
      for(i=0;i<4;i++){seg(v[i],v[(i+1)%4],"#f0224e",2,o);seg(v[i+4],v[(i+1)%4+4],"#f0224e",2,o);seg(v[i],v[i+4],"#ff8095",1.5,o)}pane(t.x-R*.7,t.y,t.w*.4,h*2,.8,o*c);pane(t.x+R*.7,t.y,t.w*.4,h*2,-.8,o*c);v.forEach(function(q,i){cube(q[0],q[1],9,p*4+i,p*6,o)});
      var f=sg(p,.4,.54);seg([A.x,A.y-A.h*.9],[A.x+(t.x-A.x)*f,A.y-A.h*.9+(t.y-A.y+A.h*.9)*f],"#b0103a",1,o*(1-c))}
    glow(t.x,t.y,t.w*(1-sg(p,.66,.71)*.8),"#ffdfe6",sg(p,.62,.7)*(1-sg(p,.7,.73)));
    impact(t,sg(p,.72+n*.012,.98),t.w,n*31+9)});
  g.globalAlpha=.8*Math.sin(sg(p,.695,.725)*3.14);g.fillStyle="#000";g.fillRect(0,0,innerWidth,innerHeight)}},
ult:{dur:4000,hit:2800,draw:function(p,A,T){var w=innerWidth,h=innerHeight,u=Math.min(w,h),a=1-sg(p,.87,1),cx=w/2,cy=h*.34,i,k,few=small();
  /* 1: silence */
  g.globalAlpha=.93*Math.min(sg(p,0,.12),a)*(1-.7*sg(p,.72,.8));var bg=g.createRadialGradient(cx,cy,0,cx,cy,Math.max(w,h));bg.addColorStop(0,"#3a0314");bg.addColorStop(1,"#040003");g.fillStyle=bg;g.fillRect(0,0,w,h);
  for(i=0;i<(few?22:50);i++){var drift=io(sg(p,0,.2));g.globalAlpha=a*.6;g.fillStyle=i%7?"#c2163f":"#e8c372";g.fillRect(rn(i)*w,(rn(i+90)*h-drift*(20+rn(i+4)*60)+h)%h,2,2)}
  rift(w*.04,h*.13,w*.96,h*.2,u*.055*io(sg(p,.05,.28)),a*sg(p,.03,.08),44);glow(cx,h*.17,u*.5,"#a80f36",sg(p,.1,.25)*a*.6);
  for(i=0;i<4;i++){var m=10+i*9,f=io(sg(p,.08,.24))*a;seg([m,m],[m+w*.22*f,m],"#e8c372",1,f/(i+1));seg([m,m],[m,m+h*.22*f],"#e8c372",1,f/(i+1));seg([w-m,h-m],[w-m-w*.22*f,h-m],"#e8c372",1,f/(i+1));seg([w-m,h-m],[w-m,h-m-h*.22*f],"#e8c372",1,f/(i+1))}
  /* 2: deep space, far cubes and panes */
  var s2=sg(p,.18,.32)*a;for(i=0;i<(few?4:8);i++){var X=rn(i+11)*w,Y=rn(i+31)*h*.75+Math.sin(p*5+i)*14;pane(X,Y,u*.13,u*.09,p*3+i,s2*.5);cube(rn(i+61)*w,rn(i+71)*h*.6,u*.022+rn(i)*u*.02,p*2+i,p*1.5,s2*.5)}
  var close=io(sg(p,.6,.69)),gone=sg(p,.7,.76),S=u*.3*io(sg(p,.14,.34))*(1-close*.68);
  if(gone<1){var al=1-gone,spin=p*4+Math.pow(sg(p,.4,.62),2)*8;seal(cx,cy,S*1.55,spin*.5,al*.8,1,8);
    for(k=1;k>=0;k--)for(i=0;i<(k?12:8);i++){var q=i*TAU/(k?12:8)+spin*(k?-.35:.6),R=S*(k?1.28:.78)*(1+.16*Math.sin(p*13+i)*(1-close));cube(cx+Math.cos(q)*R,cy+Math.sin(q)*R*(k?.55:.8),S*(k?.085:.13),spin*.6+i,q*(1-close)+close*.785,al)}
    cube(cx,cy,S*.42,.62+spin*.25*(1-close),.785+spin*(1-close),al,.28*Math.sin(sg(p,.3,.6)*9.42)*(1-close));
    glow(cx,cy,S*(.55+.12*Math.sin(p*40))+close*u*.1,"#ff2a55",al*sg(p,.25,.4));glow(cx,cy,S*.3,"#ffffff",al*(.35*sg(p,.4,.6)+close*.65))}
  /* 3: reality tiles shift apart */
  var fr=sg(p,.4,.58),fa=fr*(1-sg(p,.74,.86));if(fa>0){var c=u/(few?3:4);for(i=0;i*c<w;i++)for(k=0;k*c<h;k++){var j=i*13+k,o=io(sg(p,.42+rn(j)*.1,.6));g.save();g.translate((i+.5)*c+(rn(j+1)-.5)*16*o,(k+.5)*c+(rn(j+2)-.5)*16*o);g.rotate((rn(j+3)-.5)*.16*o);g.globalAlpha=fa*(rn(j)<fr?.55:0);g.strokeStyle=j%4?"#d41844":"#ffeef1";g.lineWidth=j%4?1.5:.8;g.strokeRect(-c/2+3,-c/2+3,c-6,c-6);g.restore()}
    for(i=0;i<(few?8:16);i++){var t0=sg(p,.46+i*.006,.62);cube(cx+(rn(i+5)-.5)*w*(1-t0),cy+(rn(i+6)-.3)*h*(1-t0),9,p*9+i,p*7,t0>0&&t0<1?1:0)}}
  /* 4: judgment */
  T.forEach(function(t,n){var d=n*.022,v=sg(p,.62+d,.72+d),drop=Math.pow(sg(p,.66+d,.72+d),3),s=t.w*.42;
    rift(t.x-t.w*.8,t.y-t.h*.75,t.x+t.w*.8,t.y-t.h*.75,11*Math.sin(sg(p,.6+d,.8+d)*3.14),1,n*5);
    if(v>0&&v<1){seg([cx,cy],[t.x,t.y-t.h*.75],"#f0224e",1,v);cube(t.x,t.y-t.h*.95*(1-drop),s*io(sg(v,0,.4)),.62,.785+v*6*(1-drop),1);for(k=0;k<4;k++){var q=k*1.571,R=t.w*(1.1-drop*.75);pane(t.x+Math.cos(q)*R,t.y+Math.sin(q)*R*.8,t.w*.5,t.h*.5,q+v*3,v)}}
    impact(t,sg(p,.72+d,.93+d*.4),t.w*1.15,n*47+3);var r=sg(p,.79+d,.95);if(r>0&&r<1){g.globalAlpha=1-r;g.strokeStyle="#f0224e";g.lineWidth=2;g.beginPath();g.ellipse(t.x,t.y,t.w*(.5+r*1.3),t.h*(.2+r*.5),0,0,TAU);g.stroke()}});
  /* foreground: crystals and cubes near the camera */
  for(i=0;i<(few?3:7);i++){var fx=(rn(i+2)*w+(i&1?1:-1)*p*w*.25),fy=h*(.8+rn(i+8)*.25)-p*h*.22;cube(fx,fy,u*(.03+rn(i)*.035),p*4+i,p*3,.8*s2);seg([fx-u*.2,fy+u*.08],[fx+u*.2,fy-u*.08],"#ffd9e0",1,s2*.3*Math.sin(sg(p,.2+i*.07,.4+i*.07)*3.14))}
  g.globalAlpha=Math.sin(sg(p,.685,.72)*3.14)*.92;g.fillStyle="#000";g.fillRect(0,0,w,h);glow(cx,cy,u*.8,"#ffc4cf",Math.sin(sg(p,.715,.79)*3.14)*.7);
  /* 5: collapse back into her hand */
  var back=io(sg(p,.76,.9));if(back>0&&back<1)for(i=0;i<(few?14:30);i++){var q=rn(i)*TAU,R=u*(.2+rn(i+3)*.45)*(1-back);cube(cx+Math.cos(q+back*3)*R,cy+Math.sin(q+back*3)*R,4+rn(i+9)*7,q+p*9,q,1-back*.5)}
  cube(A.x+A.w*.35,A.y-A.h*.1,15*Math.sin(sg(p,.85,.99)*3.14),.62,sg(p,.85,.99)*TAU,1);
  var tl=Math.min(sg(p,.05,.12),1-sg(p,.26,.34));if(tl>0){g.globalAlpha=tl;g.fillStyle="#f4ecff";g.textAlign="center";g.font="700 "+Math.max(15,u*.036)+"px serif";g.fillText("DECREE OF THE SUSTAINER",cx,h*.56)}}}};
/* ---------- cast player ---------- */
function stop(){if(!live)return;var l=live;live=null;cancelAnimationFrame(l.raf);clearTimeout(l.to);clearTimeout(l.th);l.cv.remove();flush()}
function canvas(css,w,h,d){var c=D.createElement("canvas");c.setAttribute("aria-hidden","true");c.style.cssText=css;c.width=w*d;c.height=h*d;c.getContext("2d").setTransform(d,0,0,d,0,0);return c}
function play(kind,actor,targets){
  var lv=level(),A=mid(actor),T=(targets||[]).map(mid).filter(Boolean),k=KIT[kind];
  if(lv==="off"||!k||!A||!T.length||D.hidden)return null;
  var key=kind+actor+targets.join();if(live&&live.key===key&&performance.now()-live.t0<150)return live.info;
  stop();var calm=lv==="reduced",dur=calm?600:k.dur,hit=calm?300:k.hit,w=innerWidth,h=innerHeight;
  var cv=canvas("position:fixed;left:0;top:0;width:100vw;height:100dvh;pointer-events:none;z-index:2147483647",w,h,Math.min(devicePixelRatio||1,small()?1.1:1.5));
  cv.className="asmo-fx";D.body.appendChild(cv);var cg=cv.getContext("2d"),me=live={cv:cv,key:key,t0:performance.now(),held:true,info:{impact:Math.max(0,hit-150),dur:dur,stop:stop}};
  var amp=targets.filter(function(id){var e=el(id);return e&&e.asHeld});
  function frame(now){if(live!==me)return;var p=cl((now-me.t0)/dur);g=cg;g.clearRect(0,0,w,h);g.save();
    if(calm)T.forEach(function(t){seal(t.x,t.y,t.w*.6,.4,Math.sin(p*3.14),1)});else{k.draw(p,A,T);if(amp.length)api.passive(A,amp.map(mid).filter(Boolean),sg(p,k.hit/k.dur-.05,k.hit/k.dur+.2))}
    g.restore();if(p<1)me.raf=requestAnimationFrame(frame);else stop()}
  me.raf=requestAnimationFrame(frame);me.th=setTimeout(function(){if(live===me){me.held=false;flush()}},hit);me.to=setTimeout(stop,dur+500);return me.info}
/* ---------- persistent Cubes on cards: mirrors engine state only ---------- */
function flush(){D.querySelectorAll("[data-aha-id]").forEach(function(c){if(c.asWant)apply(c)})}
function sync(ch,card){var asmo=ch.characterId==="genshin.asmoday",hp=ch.currentHP+(ch.shield||0);
  if(asmo){if(card.asHP>hp&&level()==="full")setTimeout(function(){mark(card).guard=performance.now();run()},250);card.asHP=hp}
  card.asWant={n:ch.alive===false||ch.defeated?0:ch.metadata.asC||0,h:!ch.defeated&&ch.statusEffects.some(function(e){return e.effectId==="as_restrict_spd"})};
  if(!(live&&live.held))apply(card)}
function mark(card){var m=card.asMark;if(!m||m.cv.parentNode!==card){var w=card.clientWidth||120,h=card.clientHeight||170;if(!card.style.position&&getComputedStyle(card).position==="static")card.style.position="relative";
    m=card.asMark={card:card,w:w+24,h:h+24,n:0,h_:false,gain:0,lock:0,brk:0,guard:0,lost:0,cv:canvas("position:absolute;left:-12px;top:-12px;width:"+(w+24)+"px;height:"+(h+24)+"px;pointer-events:none;z-index:5",w+24,h+24,Math.min(devicePixelRatio||1,1.5))};card.appendChild(m.cv)}
  marks.add(m);return m}
function apply(card){var s=card.asWant,m=card.asMark,old=m&&m.cv.isConnected?m.n:0,was=!!card.asHeld;card.asHeld=s.h;
  if(!s.n&&!old&&!s.h&&!was)return;m=mark(card);var now=performance.now();
  if(s.n>m.n)api.cubeGain(m,now);if(s.n<m.n){m.lost=m.n;api.cubeConsume(m,now)}if(s.h&&!was)api.spatialRestriction(m,now);if(!s.h&&was){m.lost=Math.max(m.lost,3);m.brk=now}
  m.n=s.n;m.h_=s.h;run()}
function run(){if(!mraf&&marks.size)mraf=requestAnimationFrame(tick)}
function tick(now){mraf=0;if(now-last>32){last=now;var still=level()!=="full";marks.forEach(function(m){
    var idle=!m.n&&!m.h_&&now-m.brk>900&&now-m.guard>800;if(!m.cv.isConnected||idle){m.cv.remove();if(m.card.asMark===m)m.card.asMark=null;marks.delete(m);return}
    g=m.cv.getContext("2d");g.clearRect(0,0,m.w,m.h);var cx=m.w/2,cy=m.h*.36,t=still?0:now/1000,hot=sg(now-m.gain,0,600),pts=[],i;
    for(i=0;i<m.n;i++){var q=t*(m.n>1?.9+(1-hot)*3:.4)+i*TAU/Math.max(1,m.n)+.5;pts.push([cx+Math.cos(q)*(m.w/2-11),cy+Math.sin(q)*m.h*.17])}
    if(m.n===1)seg(pts[0],[cx,cy],"#f0224e",.8,.55);else for(i=0;i<m.n;i++)if(m.n>2||i)seg(pts[i],pts[(i+1)%m.n],"#f0224e",1,.6);
    if(m.n>1)for(i=0;i<m.n;i++)rift(pts[i][0]-9,pts[i][1]+12,pts[i][0]+8,pts[i][1]+20,1.3,.6,i*7);
    if(m.h_){var b=[[14,14],[m.w-14,14],[m.w-14,m.h-14],[14,m.h-14]],l=io(sg(now-m.lock,0,700)),off=(1-l)*30;for(i=0;i<4;i++){var v=b[i],n=b[(i+1)%4];seg([v[0]-(i%3?-off:off),v[1]],[n[0],n[1]],"#f0224e",1.5,l*(.6+.25*Math.sin(t*3)));cube(v[0],v[1],6,.6,t+i,l)}seal(cx,m.h-20,m.w*.34,t*.6,.55*l,.25);var sh=sg(now-m.lock,500,1100);if(sh<1&&sh>0){g.globalAlpha=1-sh;g.strokeStyle="#ff5573";g.lineWidth=3;g.strokeRect(12-sh*11,12-sh*11,m.w-24+sh*22,m.h-24+sh*22)}}
    pts.forEach(function(v){cube(v[0],v[1],6+(1-hot)*5,.6+t,t*1.4+(1-hot)*5,1);if(hot<1)glow(v[0],v[1],20,"#ff2a55",1-hot)});
    var br=sg(now-m.brk,0,800);if(br>0&&br<1)for(i=0;i<m.lost;i++)burst(cx+(i-1)*m.w*.3,cy,cl(br*1.4-i*.2),28,9,i*13);
    var gd=sg(now-m.guard,0,800);if(gd<1){var al=Math.sin(gd*3.14);for(i=0;i<6;i++){var q=i*1.047;pane(cx+Math.cos(q)*m.w*.3,m.h*.45+Math.sin(q)*m.h*.3,m.w*.3,m.h*.2,q*.7,al)}rift(cx-m.w*.25,m.h*.3,cx+m.w*.2,m.h*.6,2,al*(1-gd),2);burst(cx,m.h*.45,sg(gd,.2,.8),30,7,77)}
    g.globalAlpha=1;if(still){m.gain=m.brk=m.lock=0}})}
  if(marks.size&&level()==="full"&&!D.hidden)mraf=requestAnimationFrame(tick)}
function cleanup(){stop();cancelAnimationFrame(mraf);mraf=0;marks.forEach(function(m){m.cv.remove();m.card.asMark=null;m.card.asHeld=false;m.card.asWant=null});marks.clear()}
var api=W.AsmodayVFX={
  basic:function(a,t){return play("basic",a,t)},skill:function(a,t){return play("skill",a,t)},ultimate:function(a,t){return play("ult",a,t)},
  cubeGain:function(m,now){m.gain=now},cubeConsume:function(m,now){m.brk=now},spatialRestriction:function(m,now){m.lock=now},
  passive:function(A,T,p){if(p<=0||p>=1)return;T.forEach(function(t){var i,b=[A.x,A.y],e=[t.x,t.y];seg(b,e,"#f0224e",5,(1-p)*.35);seg(b,e,"#ffdfe6",1,1-p);cube(b[0]+(e[0]-b[0])*p,b[1]+(e[1]-b[1])*p,8,p*9,p*9,1-p*.5)})},
  play:play,sync:sync,cleanup:cleanup};
W.addEventListener("pagehide",cleanup);D.addEventListener("visibilitychange",function(){if(D.hidden)stop();else run()});
if(W.GA_VFX)W.GA_VFX.register("genshin.asmoday",{name:"AsmodayVFX",ownUlt:true,types:["ACTION_USED"],run:function(evs){
  evs.forEach(function(e){var k=/ult$/.test(e.skillId)?"ult":/skill$/.test(e.skillId)?"skill":"basic";if(!(live&&live.held))play(k,e.actorId,e.targetIds)})}});
})();
