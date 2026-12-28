
/* Extra Mahoraga effects on top of the existing ones. Display only. */
(function(){
var base=window.gaMegumiFx,T={maho:[2550,3700],strike:[760,2400],quake:[950,2900],slash:[1700,4200],adapt:[0,1300]};
window.gaMegumiFx=function(o){
  var r=base(o),d=T[o.kind];if(!r||!d)return r;
  var box=o.box,W=box.clientWidth,H=box.clientHeight,K=o.kind,a=o.from||{x:W/2,y:H*.7},to=o.to.length?o.to:[{x:W/2,y:H*.35}];
  var cv=document.createElement("canvas"),g=cv.getContext("2d"),q=Math.min(1.5,window.devicePixelRatio||1),raf,t0;
  cv.width=W*q;cv.height=H*q;cv.style.cssText="position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:30";box.appendChild(cv);
  function k(t,s,e){return Math.max(0,Math.min(1,(t-s)/(e-s)));}
  function R(i){var x=Math.sin(i*78.2)*9431.7;return x-Math.floor(x);}
  function line(pts,c,w){g.strokeStyle=c;g.lineWidth=w;g.lineJoin=g.lineCap="round";g.beginPath();pts.forEach(function(p,i){g[i?"lineTo":"moveTo"](p[0],p[1]);});g.stroke();}
  function ell(x,y,rx,ry,c,w){g.strokeStyle=c;g.lineWidth=w;g.beginPath();g.ellipse(x,y,rx,ry,0,0,7);g.stroke();}
  function cracks(x,y,len,u,c){for(var i=0;i<8;i++){var an=i*.8+R(i),p=[[x,y]];for(var j=1;j<5;j++)p.push([x+Math.cos(an+(R(i*j)-.5)*.6)*len*u*j/4,y+Math.sin(an+(R(i*j)-.5)*.6)*len*u*j/9]);line(p,"#05010d",6);line(p,c,2);}}
  var draw={
    maho:function(t){var x=W/2,y=H*.62,u=k(t,300,1500),f=1-k(t,3200,3700),i;g.globalAlpha=f;
      for(i=0;i<3;i++){g.setLineDash([4+i*8,10]);g.lineDashOffset=t/(20+i*9)*(i%2?1:-1);ell(x,y,(90+i*55)*u,(26+i*16)*u,i%2?"#f4d88a":"#e5e7eb",3);}g.setLineDash([]);
      var v=k(t,1700,2500);if(v){var gr=g.createLinearGradient(x-90,0,x+90,0);gr.addColorStop(0,"#0000");gr.addColorStop(.5,"rgba(254,243,199,.18)");gr.addColorStop(1,"#0000");g.fillStyle=gr;g.fillRect(x-90,y-y*v,180,y*v);}
      for(i=0;i<22;i++){var m=(t/1100+R(i))%1;g.fillStyle=i%3?"#a78bfa":"#f4d88a";g.fillRect(x+(R(i+9)-.5)*320*u,y-m*230,3,3+9*(1-m));}},
    strike:function(t){to.forEach(function(p){
      var w=p.w||160,h=p.h||200,f=1-k(t,1100,1600),c=k(t,HIT,HIT+180);
      if(c){g.save();g.beginPath();g.rect(p.x-w/2,p.y-h/2,w,h);g.clip();g.globalAlpha=1-k(t,1900,2400);
        for(var i=0;i<11;i++){var an=i*.571+R(i)*.3,pts=[[p.x,p.y]];for(var j=1;j<=5;j++){var d=Math.max(w,h)*.38*c*j/5,v=an+(R(i*7+j)-.5)*.5;pts.push([p.x+Math.cos(v)*d*(w/h),p.y+Math.sin(v)*d]);}line(pts,"#05010d",6);line(pts,"#fde68a",2);}
        g.restore();}
      [[480,1],[620,-1]].forEach(function(q){var u=k(t,q[0],q[0]+140);if(!u||!f)return;var x0=p.x-150*q[1],y0=p.y-130,x=x0+300*q[1]*u,y=y0+260*u;g.globalAlpha=f;
        [["#1e0b3a",44],["#b45309",28],["#fde68a",15],["#fff",6]].forEach(function(st){g.fillStyle=st[0];g.beginPath();g.moveTo(x0,y0);g.quadraticCurveTo((x0+x)/2+st[1]*q[1],(y0+y)/2-st[1],x,y);g.quadraticCurveTo((x0+x)/2-st[1]*.4*q[1],(y0+y)/2+st[1]*.4,x0,y0);g.fill();});});
      var z=k(t,HIT,HIT+450);if(z&&z<1){g.globalAlpha=1-z;ell(p.x,p.y,40+150*z,30+100*z,"#fff",10*(1-z)+1);
        for(var n=0;n<18;n++){var m=n*.35+R(n),d0=(50+R(n+2)*130)*Math.sqrt(z);line([[p.x+Math.cos(m)*d0,p.y+Math.sin(m)*d0*.7],[p.x+Math.cos(m)*(d0+30*(1-z)),p.y+Math.sin(m)*(d0+30*(1-z))*.7]],n%3?"#fde68a":"#fff",3);}}});},
    quake:function(t){var h=t-HIT,end=1-k(t,2400,2900),j,cx=a.x,cy=a.y+45;g.globalAlpha=.45*k(t,0,500)*end;g.fillStyle="#1a0d02";g.fillRect(0,0,W,H);g.globalAlpha=end;
      cracks(cx,cy,Math.max(W,H)*.85,k(t,HIT-350,HIT+100),"#ffb347");
      for(j=0;j<4;j++){var v=k(h,j*140,j*140+650);if(v&&v<1){g.globalAlpha=1-v;ell(cx,cy,W*.8*v,H*.28*v,j%2?"#fff":"#f59e0b",22*(1-v)+2);}}
      g.globalAlpha=end;for(j=0;j<34;j++){var m=k(h,R(j)*200,900+R(j+2)*600);if(!m||m>=1)continue;var bx=R(j+5)*W,by=H*.92-Math.sin(m*Math.PI)*H*(.15+R(j+7)*.45),z=5+R(j+1)*20;g.fillStyle=j%3?"#6b5a4a":"#a8947a";g.beginPath();g.moveTo(bx-z,by);g.lineTo(bx-z*.2,by-z);g.lineTo(bx+z,by-z*.3);g.lineTo(bx+z*.4,by+z*.8);g.fill();}
      if(h>0&&h<250){g.globalAlpha=.18*(1-h/250);g.fillStyle="#fff1d6";g.fillRect(0,0,W,H);}
      g.globalAlpha=1-k(t,1900,2500);to.forEach(function(p,n){var u=k(t,HIT+n*80-200,HIT+n*80+150);if(!u)return;cracks(p.x,p.y+40,120,u,"#d6b37a");
      for(var i=0;i<7;i++){var m=k(t,HIT+n*80,HIT+1000),x=p.x+(R(i+n)-.5)*150,y=p.y+45-Math.sin(m*Math.PI)*(40+R(i)*90),s=6+R(i+3)*12;g.fillStyle=i%2?"#78716c":"#57534e";g.beginPath();g.moveTo(x-s,y);g.lineTo(x,y-s);g.lineTo(x+s,y-s*.2);g.lineTo(x+s*.3,y+s*.7);g.fill();}});},
    slash:function(t){var y=H*.48,u=k(t,HIT-150,HIT),f=1-k(t,3000,3600),i;g.globalAlpha=f;
      for(i=0;i<10;i++){var m=k(t,600+i*60,HIT);if(m){var x=W*R(i),yy=H*R(i+4);line([[x,yy],[x+(R(i+1)-.5)*90*m,yy+30*m],[x+(R(i+2)-.5)*130*m,yy+75*m]],"#e9d5ff",1.5);}}
      if(!u)return;var x2=-40+(W+80)*u,sl=function(o){return[[-40,y+H*.14+o],[x2,y+H*.14+o-(x2+40)/(W+80)*H*.28]];},gap=Math.sin(Math.PI*k(t,HIT,HIT+1800))*55,h=t-HIT,j;
      if(h>0){g.globalAlpha=f*(1-k(h,600,1600));for(j=0;j<14;j++){var rx=R(j)*W,ry=y+H*.14-rx/W*H*.28,len=(40+R(j+3)*150)*k(h,0,250),dir=j%2?1:-1;line([[rx,ry],[rx+25*dir,ry+len*.45*dir],[rx-10,ry+len*dir]],"#fff",2.5);}
        g.globalAlpha=f;for(j=0;j<30;j++){var m=k(h,0,1500),sx=R(j+8)*W,sy=y+H*.14-sx/W*H*.28+(j%2?1:-1)*(20+R(j)*H*.4)*m,z=5+R(j+4)*18;g.fillStyle=j%3?"#c4b5fd":"#fff";g.beginPath();g.moveTo(sx,sy-z);g.lineTo(sx+z*.6,sy+z*.2);g.lineTo(sx-z*.4,sy+z*.6);g.fill();}}
      g.globalAlpha=f;
      line(sl(0),"#05010d",54+gap*2);[["#7c3aed",30],["#fde68a",16],["#fff",8]].forEach(function(s){line(sl(-gap),s[0],s[1]);line(sl(gap),s[0],s[1]);});
      var fl=Math.max(h>0&&h<220?1-h/220:0,h>420&&h<560?.6*(1-(h-420)/140):0);if(fl&&!calm){g.globalAlpha=.25*fl;g.fillStyle="#fff";g.fillRect(0,0,W,H);}},
    adapt:function(t){var n=o.pts||0;g.globalAlpha=1-k(t,1000,1300);to.forEach(function(p){for(var i=0;i<6;i++){var s=-1.57+i*1.047,on=i<n&&t>i*70;g.strokeStyle=on?(n>=6?"#fff":"#f4d88a"):"#47415e";g.lineWidth=on?8:4;g.beginPath();g.arc(p.x,p.y,62,s+.08,s+.96);g.stroke();}
      var m=k(t,200,900);if(m&&m<1)ell(p.x,p.y,62+70*m,62+70*m,"#fde68a",4*(1-m));
      g.fillStyle="#fff";g.font="700 13px Arial";g.textAlign="center";g.fillText(n>=6?"WORLD-CUTTING SLASH UNLOCKED":"ADAPTATION "+n+"/6",p.x,p.y+86);});}
  }[K],HIT=d[0],DUR=d[1];
  var calm=o.level==="reduced"||matchMedia("(prefers-reduced-motion: reduce)").matches,jolt=null;
  if(!calm&&(K==="quake"||K==="slash")&&box.animate){var fr=[{translate:"0 0"}],i,px=K==="quake"?11:8;for(i=0;i<10;i++)fr.push({translate:(i%2?1:-1)*px*(1-i/10)+"px "+(i%3-1)*px*.6*(1-i/10)+"px"});fr.push({translate:"0 0"});jolt=box.animate(fr,{delay:HIT,duration:K==="quake"?700:450});}
  function stop(){cancelAnimationFrame(raf);cv.remove();if(jolt)jolt.cancel();}
  raf=requestAnimationFrame(function f(now){if(!cv.isConnected)return;t0=t0||now;var t=now-t0;g.setTransform(q,0,0,q,0,0);g.clearRect(0,0,W,H);g.globalAlpha=1;draw(t);if(t<DUR)raf=requestAnimationFrame(f);else stop();});
  var old=r.stop;return{impact:r.impact,dur:Math.max(r.dur,DUR),stop:function(){old();stop();}};
};
})();
