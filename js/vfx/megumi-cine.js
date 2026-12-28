
/* Cinematic layer over Megumi's abilities (effects only). Nue is not handled here. */
(function(){
var base=window.gaMgSet,N={basic:["Divine Dog: Totality","#a78bfa"],serpent:["Great Serpent","#fb4f7a"],elephant:["Max Elephant","#38bdf8"],ult:["Madness","#c084fc"],chimera:["Chimera Shadow Garden","#818cf8"]};
window.gaMgSet=function(o){
  var r=base(o),key=o.skill.split(".")[1],n=N[key];if(!r||!n)return r;
  var box=o.box,W=box.clientWidth,H=box.clientHeight,a=o.from||{x:W/2,y:H*.7},to=o.to.length?o.to:[{x:W/2,y:H*.35}],HIT=r.impact,DUR=r.dur,c=n[1],lite=o.level==="reduced";
  var cv=document.createElement("canvas"),g=cv.getContext("2d"),q=Math.min(1.5,window.devicePixelRatio||1),raf,t0;
  cv.width=W*q;cv.height=H*q;cv.style.cssText="position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:30";box.appendChild(cv);
  function k(t,s,e){return Math.max(0,Math.min(1,(t-s)/(e-s)));}
  function R(i){var x=Math.sin(i*63.7)*5417.3;return x-Math.floor(x);}
  function glow(x,y,rad,col,al){var d=g.createRadialGradient(x,y,0,x,y,rad);d.addColorStop(0,col);d.addColorStop(1,"transparent");g.globalAlpha=al;g.fillStyle=d;g.fillRect(x-rad,y-rad,rad*2,rad*2);}
  function arc(x,y,rx,ry,s,e,col,w){g.strokeStyle=col;g.lineWidth=w;g.lineCap="round";g.beginPath();g.ellipse(x,y,rx,ry,0,s,e);g.stroke();}
  function draw(t){
    var f=1-k(t,DUR-350,DUR),i,h=t-HIT;
    g.globalCompositeOperation="lighter";
    glow(a.x,a.y,150,c,.45*k(t,0,250)*(1-k(t,HIT,HIT+400)));
    for(i=0;i<(lite?14:36);i++){var u=k(t,i*9,HIT);if(u<=0||u>=1)continue;var an=i*2.4,d=(70+R(i)*150)*(1-u);g.globalAlpha=u;arc(a.x,a.y,d,d*.7,an,an+.35,c,2+R(i+2)*3);}
    to.forEach(function(p,j){
      if(h<-200||h>700)return;var v=k(t,HIT,HIT+500),al=1-v;
      glow(p.x,p.y,170,c,.8*(1-k(h,0,350))*k(h,-200,0));
      if(h<0)return;
      for(i=0;i<3;i++){g.globalAlpha=al;arc(p.x,p.y+35,(60+i*55)*Math.sqrt(v),(20+i*18)*Math.sqrt(v),0,7,i?c:"#fff",5-i);}
      for(i=0;i<(lite?8:22);i++){var an=i*2.4+j,d=(40+R(i)*140)*Math.sqrt(v);g.globalAlpha=al;g.strokeStyle=i%3?c:"#fff";g.lineWidth=2+R(i+1)*3;g.beginPath();
        var fall=key==="elephant"?v*v*90:0;g.moveTo(p.x+Math.cos(an)*d,p.y+Math.sin(an)*d*.7+fall);g.lineTo(p.x+Math.cos(an)*(d+24*al),p.y+Math.sin(an)*(d+24*al)*.7+fall);g.stroke();}
      var s=k(h,0,160);g.globalAlpha=1-k(h,250,550);
      if(key==="basic")for(i=-1;i<2;i++){arc(p.x+i*24-40,p.y,80,95,-.9,-.9+1.8*s,c,12);arc(p.x+i*24-40,p.y,80,95,-.9,-.9+1.8*s,"#fff",4);}
      if(key==="serpent"){arc(p.x,p.y-60+40*s,55,45,.3,2.8,c,9);arc(p.x,p.y+60-40*s,55,45,3.4,5.9,c,9);}
    });
    if(key==="serpent"||key==="elephant"){
      var water=key==="elephant",hits=water?to.map(function(p){return[p,HIT];}):to.slice(0,2).map(function(p,n){return[p,to.length>1&&!n?950:HIT];});
      hits.forEach(function(b){var p=b[0],z=t-b[1],j,v=k(z,0,750),ev=1-Math.pow(1-v,3);if(z<0||v>=1)return;
        glow(p.x,p.y,260,c,.85*(1-v));
        for(j=0;j<3;j++){g.globalAlpha=1-v;arc(p.x,p.y+30,(70+j*70)*ev,(28+j*26)*ev,0,7,j===1?"#fff":c,(14-j*3)*(1-v)+1);}
        for(j=0;j<(lite?6:14);j++){var an=j*.449+R(j),len=(90+R(j+3)*120)*ev;g.globalAlpha=1-v;g.strokeStyle=j%3?c:"#fff";g.lineWidth=5*(1-v)+1;g.beginPath();g.moveTo(p.x,p.y+40);g.lineTo(p.x+Math.cos(an)*len*.6+12,p.y+40+Math.sin(an)*len*.2);g.lineTo(p.x+Math.cos(an)*len,p.y+40+Math.sin(an)*len*.34);g.stroke();}
        if(water)for(j=0;j<(lite?10:28);j++){var m=k(z,R(j)*180,800);if(!m||m>=1)continue;var x=p.x+(R(j+5)-.5)*130*(.4+m),y=p.y+50-Math.sin(m*Math.PI)*(90+R(j+2)*190);g.globalAlpha=1-m;g.fillStyle=j%3?c:"#fff";g.beginPath();g.ellipse(x,y,3+R(j)*5,9+R(j+1)*14,0,0,7);g.fill();}
        if(!lite&&z<200){g.globalAlpha=.12*(1-z/200);g.fillStyle=water?"#dff4ff":"#ffd7e4";g.fillRect(0,0,W,H);}});
      if(water&&t>HIT-100){for(i=0;i<3;i++){var wv=k(t,HIT-100+i*170,HIT+900+i*170);if(!wv||wv>=1)continue;var bx=-W*.4+W*1.6*wv,top=H*(.72-i*.07);g.globalAlpha=.55*Math.sin(Math.PI*wv);g.fillStyle=i%2?"#38bdf8":"#0369a1";g.beginPath();g.moveTo(bx-W*.55,H);g.quadraticCurveTo(bx-W*.2,top-H*.06,bx+W*.12,top-H*.14);g.quadraticCurveTo(bx+W*.24,top,bx+W*.2,H);g.fill();arc(bx+W*.1,top-H*.08,W*.07,H*.06,3.6,6,"#e0f2fe",6);}}
    }
    g.globalCompositeOperation="source-over";
    var w=Math.min(360,W*.8),e=1-Math.pow(1-k(t,0,280),3),x=-w+(w+12)*e,y=H*.12;
    g.globalAlpha=f*(1-k(t,HIT+500,HIT+800));g.fillStyle="#07030f";g.beginPath();g.moveTo(x,y);g.lineTo(x+w,y);g.lineTo(x+w-26,y+46);g.lineTo(x,y+46);g.fill();
    g.fillStyle=c;g.fillRect(x,y+46,w-26,3);g.fillStyle="#fff";g.textAlign="left";g.textBaseline="middle";g.font="italic 800 "+Math.min(22,W/18)+"px Georgia,serif";g.fillText(n[0],x+14,y+24,w-50);
  }
  var jolts=[];
  if(!lite&&box.animate&&!matchMedia("(prefers-reduced-motion: reduce)").matches){
    function jolt(at,px,dur){var f=[{translate:"0 0"}],i;for(i=0;i<8;i++)f.push({translate:(i%2?1:-1)*px*(1-i/8)+"px "+(i%3-1)*px*.5*(1-i/8)+"px"});f.push({translate:"0 0"});jolts.push(box.animate(f,{delay:at,duration:dur}));}
    if(key==="serpent"){if(to.length>1)jolt(950,7,300);jolt(HIT,10,420);}
    if(key==="elephant")jolt(HIT,12,700);
  }
  function stop(){cancelAnimationFrame(raf);cv.remove();jolts.forEach(function(j){j.cancel();});}
  raf=requestAnimationFrame(function fr(now){if(!cv.isConnected)return;t0=t0||now;var t=now-t0;g.setTransform(q,0,0,q,0,0);g.clearRect(0,0,W,H);draw(t);if(t<DUR)raf=requestAnimationFrame(fr);else stop();});
  var old=r.stop;return{impact:HIT,dur:DUR,stop:function(){old();stop();}};
};
})();
