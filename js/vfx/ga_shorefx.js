
(function(){var live=[];
window.GA_ShoreFX=function(kind,host,src,tos,lvl){
  if(!host||!src||matchMedia("(prefers-reduced-motion:reduce)").matches)return;
  var W=innerWidth,H=innerHeight,low=lvl==="low"||W<640,dpr=Math.min(devicePixelRatio||1,1.5);
  var cv=document.createElement("canvas");cv.setAttribute("aria-hidden","true");cv.style.cssText="position:fixed;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:99990";
  cv.width=W*dpr;cv.height=H*dpr;host.appendChild(cv);live.push(cv);while(live.length>3)live.shift().remove();
  var g=cv.getContext("2d");if(!g){cv.remove();return;}g.scale(dpr,dpr);
  var big=kind==="ult",evo=kind==="evolve",dur=big?3400:evo?2200:kind==="basic"?800:1500,t0=performance.now();
  if(!tos.length)tos=[src];
  var stars=[];for(var i=0;i<(big||evo?(low?50:110):0);i++)stars.push([Math.random()*W,Math.random()*H,Math.random()*1.8+.4,Math.random()*6]);
  function cl(v){return v<0?0:v>1?1:v;}
  function fly(x,y,s,t,col,a){g.save();g.translate(x,y);g.globalAlpha=a;g.fillStyle=col;var f=.35+.65*Math.abs(Math.sin(t*11));
    [-1,1].forEach(function(d){g.save();g.scale(d*f,1);g.beginPath();g.moveTo(0,0);g.bezierCurveTo(s*.4,-s*1.3,s*1.5,-s*.8,s*.9,0);g.bezierCurveTo(s*1.2,s*.7,s*.4,s,0,s*.15);g.fill();g.restore();});
    g.fillStyle="#fff";g.fillRect(-1,-s*.4,2,s*.8);g.restore();}
  function star(x,y,r,a){g.globalAlpha=a;g.fillStyle="#fff";g.beginPath();for(var i=0;i<8;i++){var q=i*Math.PI/4,d=i%2?r*.25:r;g.lineTo(x+Math.cos(q)*d,y+Math.sin(q)*d);}g.fill();}
  function ring(x,y,r,a,col,rot,dash){if(r<=0)return;g.globalAlpha=a;g.strokeStyle=col;g.lineWidth=2;g.setLineDash(dash||[]);g.lineDashOffset=rot;g.beginPath();g.arc(x,y,r,0,7);g.stroke();g.setLineDash([]);}
  (function frame(now){
    var p=((now||t0)-t0)/dur,t=p*dur/1000;if(p>=1||!cv.isConnected){cv.remove();var k=live.indexOf(cv);if(k>=0)live.splice(k,1);return;}
    var a=cl(p*6)*cl((1-p)*4),i,j;g.clearRect(0,0,W,H);
    if(big||evo){g.globalAlpha=a*(big?.82:.55);var bg=g.createRadialGradient(W/2,H/2,0,W/2,H/2,Math.max(W,H)*.75);bg.addColorStop(0,evo?"#3b1f78":"#152a6e");bg.addColorStop(1,"#030516");g.fillStyle=bg;g.fillRect(0,0,W,H);
      for(i=0;i<stars.length;i++){var s=stars[i];star(s[0],(s[1]+t*14)%H,s[2]*2,a*(.4+.6*Math.abs(Math.sin(t*3+s[3]))));}
      for(i=0;i<4;i++){g.globalAlpha=a*.3;g.strokeStyle=i%2?"#a67cff":"#6fc3ff";g.lineWidth=2;g.beginPath();for(j=0;j<=W+40;j+=40)g.lineTo(j,H*(.62+i*.09)+Math.sin(j/90+t*2+i)*18);g.stroke();}}
    if(big){var n=low?10:22,go=cl((p-.1)/.4);for(i=0;i<n;i++){var q=i*6.283/n+t*.6,d=go*Math.min(W,H)*(.15+(i%5)*.09);fly(src.x+Math.cos(q)*d,src.y+Math.sin(q)*d*.7-go*40,8+i%3*4,t+i,i%2?"#b99bff":"#7fd4ff",a);}
      var R=cl((p-.3)/.35);R=1-Math.pow(1-R,3);var M=Math.max(W,H)*.48;
      ring(W/2,H/2,M*R,a,"#9fc0ff",t*40,[14,10]);ring(W/2,H/2,M*R*.72,a,"#c3a2ff",-t*60,[40,16]);ring(W/2,H/2,M*R*.44,a,"#fff",0);
      for(i=0;i<12;i++){q=i*.5236+t*.3;star(W/2+Math.cos(q)*M*R*.72,H/2+Math.sin(q)*M*R*.72,7,a*R);}
      if(p>.35){g.globalAlpha=a*cl((p-.35)*6);g.fillStyle="#fff";g.textAlign="center";g.font="700 "+(W<640?24:40)+"px serif";g.fillText("END LOOP",W/2,H*.2);}}
    if(evo){var r=Math.min(W,H)*.36*cl(p*2);ring(W/2,H/2,r,a,"#fff",0);ring(W/2,H/2,r*1.2,a,"#c3a2ff",t*90,[8,12]);
      g.globalAlpha=a;g.strokeStyle="#d9c4ff";g.beginPath();for(i=0;i<=7;i++){q=i*3*6.283/7+t;g.lineTo(W/2+Math.cos(q)*r,H/2+Math.sin(q)*r);}g.stroke();
      g.fillStyle="#fff";g.textAlign="center";g.font="700 "+(W<640?20:32)+"px serif";g.fillText("STELLAREALM ★ CRIT DMG +25%",W/2,H*.2,W-24);}
    if(kind==="basic")tos.forEach(function(o){var u=cl(p/.6),x=src.x+(o.x-src.x)*u,y=src.y+(o.y-src.y)*u-Math.sin(u*3.14)*60;for(i=0;i<5;i++)star(x-(o.x-src.x)*i*.03,y+Math.sin(t*20+i)*6,9-i,a);fly(x,y,14,t,"#7fd4ff",a);ring(o.x,o.y,70*cl((p-.6)/.4),a,"#9fc0ff",0);});
    else tos.forEach(function(o){var u=cl((p-(big?.55:0))/(big?.45:1));if(!u)return;var al=Math.sin(u*3.14);
      ring(o.x,o.y+20,20+55*u,al,"#9fc0ff",0);ring(o.x,o.y,34,al*.7,"#c3a2ff",t*50,[6,8]);
      for(i=0;i<(low?3:6);i++){var q=t*3+i*2.09;fly(o.x+Math.cos(q)*44,o.y+40-u*90+Math.sin(q)*14-i*5,7,t+i,i%2?"#b99bff":"#7fd4ff",al);star(o.x+Math.sin(i*7)*48,o.y+30-u*(40+i*12),5,al);}
      if(kind==="save"){ring(o.x,o.y,60,al,"#fff",0);ring(o.x,o.y,68,al,"#7fd4ff",t*80,[20,9]);}});
    g.globalAlpha=1;requestAnimationFrame(frame);
  })(t0);
};})();
