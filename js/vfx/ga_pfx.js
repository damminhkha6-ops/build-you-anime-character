
window.GA_PFX=function(msg,a,ts){
if(!a)return;var W=innerWidth,H=innerHeight,sm=W<640,n=sm?8:14,mid={x:W/2,y:H/2};if(!ts.length)ts=[a];
function fx(p,css,k,d,t){var o=document.createElement("div");o.className="ph-x";o.setAttribute("aria-hidden","true");o.style.cssText=css;if(!o.animate)return o;document.body.appendChild(o);
var an=o.animate(k.map(function(f){return{transform:"translate("+(p.x+f[0])+"px,"+(p.y+f[1])+"px) translate(-50%,-50%) rotate("+f[2]+"deg) scale("+f[3]+")",opacity:f[4]};}),{duration:d,delay:t||0,fill:"both",easing:"ease-out"});an.onfinish=an.oncancel=function(){o.remove();};return o;}
function box(w,h){return"width:"+w+"px;height:"+h+"px;";}
function ring(p,s,c,d,t,r){fx(p,box(s,s)+"border-radius:50%;border:4px double "+c+";box-shadow:0 0 18px "+c,[[0,0,0,.1,0],[0,0,r||60,1,1],[0,0,(r||60)*2,1.35,0]],d,t);}
function star(p,x,y,s,t){fx(p,box(s,s)+"background:#fff6c8;clip-path:polygon(50% 0,60% 40%,100% 50%,60% 60%,50% 100%,40% 60%,0 50%,40% 40%)",[[0,0,0,.2,1],[x,y,180,1,1],[x*1.3,y*1.3,270,0,0]],600,t);}
function burst(p,r,t){for(var i=0;i<n;i++){var q=i*6.283/n;star(p,Math.cos(q)*r,Math.sin(q)*r,10+i%3*6,t);}ring(p,r*1.6,"#fff1b0",500,t);}
function beam(p,q,c,d,t){var dx=q.x-p.x,dy=q.y-p.y,l=Math.hypot(dx,dy),g=Math.atan2(dy,dx)*57.3;fx({x:p.x+dx/2,y:p.y+dy/2},box(l,6)+"border-radius:6px;background:linear-gradient(90deg,transparent,"+c+",#fff,transparent)",[[0,0,g,.05,0],[0,0,g,1,1],[0,0,g,1,0]],d,t);}
function mirrors(p,r,c,t){var k=sm?6:8,pts=[];for(var i=0;i<k;i++){var q=i*6.283/k,x=Math.cos(q)*r,y=Math.sin(q)*r;pts.push({x:p.x+x,y:p.y+y});
fx(p,box(r*.3,r*.55)+"clip-path:polygon(50% 0,100% 28%,80% 100%,20% 100%,0 28%);background:linear-gradient(135deg,#fff,"+c+" 35%,#f2d479 60%,#fff)",[[0,0,0,0,0],[x,y,q*57+90,1,.9],[x*1.1,y*1.1,q*57+90,1,.85],[x*.3,y*.3,q*57+270,.2,0]],1100,t+i*30);}
pts.forEach(function(s,i){beam(s,pts[(i+3)%k],c,450,t+450+i*40);});}
function sigil(p,s,t){fx(p,box(s*.12,s)+"background:linear-gradient(transparent,#fff,#f2d479,transparent)",[[0,0,0,0,0],[0,0,0,1,1],[0,0,0,1,0]],800,t);fx(p,box(s*.6,s*.1)+"background:linear-gradient(90deg,transparent,#fff,#f2d479,transparent)",[[0,-s*.15,0,0,0],[0,-s*.15,0,1,1],[0,-s*.15,0,1,0]],800,t);}
function word(s,c,t){var o=fx(mid,"font:900 "+Math.min(40,W/13)+"px/1 serif;white-space:nowrap;color:"+c+";text-shadow:0 0 16px #f2b92e,2px 2px #123",[[0,0,0,1.8,0],[0,0,0,1,1],[0,0,0,1,1],[0,-16,0,1,0]],900,t);o.textContent=s;}
if(msg==="phoebe.ult"){
fx(mid,box(W,H)+"background:#070b1e",[[0,0,0,1,0],[0,0,0,1,.82],[0,0,0,1,.82],[0,0,0,1,.82],[0,0,0,1,0]],2600);
[[120,"#f2d479"],[220,"#a9d8ff"],[320,"#fff"]].forEach(function(r,i){ring(mid,r[0],r[1],1400,200+i*220,i%2?-90:90);});
var top={x:W/2,y:-20};for(var i=0;i<n;i++){var s={x:i*W/(n-1),y:-20};beam(s,{x:W/2,y:H*.35},i%2?"#a9d8ff":"#f2d479",600,800+i*25);}
fx({x:W/2,y:H/4},box(Math.min(160,W/3),H*.8)+"background:linear-gradient(90deg,transparent,#fff6c8,#fff,#a9d8ff,transparent)",[[0,-H*.6,0,.3,0],[0,0,0,1,1],[0,0,0,2.4,0]],800,1350);
fx(mid,box(W,H)+"background:radial-gradient(#fff8 0,#f2d47966 35%,transparent 70%)",[[0,0,0,.1,0],[0,0,0,1.2,1],[0,0,0,1.8,0]],700,1800);
ts.forEach(function(p){sigil(p,150,1800);burst(p,110,1850);});word("DAWN OF REVELATION","#fff4c4",1500);
}else if(msg==="phoebe.skill"){
ts.forEach(function(p){ring(a,90,"#a9d8ff",500,0);beam(a,p,"#f2d479",400,100);mirrors(p,sm?55:80,"#a9d8ff",250);mirrors(p,sm?35:50,"#ffd9f2",420);sigil(p,120,900);burst(p,90,1100);});
}else if(msg==="phoebe.switch"){
ring(a,100,"#a9d8ff",700,0);ring(a,150,"#f2d479",800,150,-90);sigil(a,160,200);burst(a,70,450);
}else{ts.forEach(function(p){ring(a,60,"#f2d479",350,0);beam(a,p,"#f2d479",350,80);beam({x:a.x,y:a.y-18},p,"#cfe8ff",350,160);burst(p,55,320);});}
};
