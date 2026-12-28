
/* Xilonen E: activation -> S-curve skate -> power slide -> three Geo beats -> Source Samples */
window.GA_XLSK=function(from,ts,samples,card,lite){
  if(!from||!document.body.animate)return;
  var W=innerWidth,H=innerHeight,o=document.createElement("div");o.className="mvx";o.setAttribute("aria-hidden","true");document.body.appendChild(o);
  if(!ts.length)ts=[{x:W/2,y:H*.3}];
  var gfxT=window.GaP2?GaP2.tier():"high";lite=lite||gfxT!=="high";
  var G="#ffc933",Q="#35d8c4",C={geo:G,pyro:"#ff5a2a",hydro:"#2f8cff",cryo:"#8eeaff",electro:"#b06cff"};
  function T(x,y,s,r,sy){return"translate(-50%,-50%) translate("+x+"px,"+y+"px) rotate("+r+"deg) scale("+s+","+(s*sy)+")";}
  /* frames: [x,y,scale,rotate,opacity,scaleY] */
  function fx(p,w,h,html,fr,dur,d,ease){
    var e=document.createElement("i");e.style.cssText="left:"+p.x+"px;top:"+p.y+"px;width:"+w+"px;height:"+h+"px;opacity:0"+(gfxT==="high"?";filter:drop-shadow(0 0 5px "+G+")":"");GA_html(e,'<svg viewBox="-50 -50 100 100" preserveAspectRatio="none">'+html+'</svg>');o.appendChild(e);
    e.animate(fr.map(function(f){return{transform:T(f[0],f[1],f[2],f[3],f[5]==null?1:f[5]),opacity:f[4]};}),{duration:dur,delay:d,easing:ease||"ease-out",fill:"forwards"});return e;
  }
  function line(pts,col,width,d,dur,hold){
    var e=document.createElement("i");e.style.cssText="left:0;top:0;width:"+W+"px;height:"+H+"px;opacity:0";
    e.innerHTML='<svg viewBox="0 0 '+W+' '+H+'"><path d="'+pts+'" fill="none" stroke="'+col+'" stroke-width="'+width+'" stroke-linecap="round" pathLength="100" stroke-dasharray="100"/></svg>';o.appendChild(e);
    e.animate([{opacity:1},{opacity:1,offset:.7},{opacity:0}],{duration:hold,delay:d,fill:"forwards"});
    e.querySelector("path").animate([{strokeDashoffset:100},{strokeDashoffset:0}],{duration:dur,delay:d,fill:"both"});
  }
  var hex='0-46 40-23 40 23 0 46 -40 23 -40-23',
      wheel='<circle r="40" fill="#1b1408" stroke="'+G+'" stroke-width="11"/><circle r="22" fill="none" stroke="'+Q+'" stroke-width="6" stroke-dasharray="12 11"/><path d="M-30 0H30M0-30V30" stroke="#fff3b0" stroke-width="5"/>';
  function burst(p,d,n,up){if(gfxT==="low")n=Math.ceil(n/2);for(var i=0;i<n;i++){var a=up?-Math.PI*(i+.5)/n:i*6.283/n,r=35+i%3*22;fx(p,6,13,'<polygon points="0-50 50 0 0 50 -50 0" fill="'+(i%3?G:Q)+'"/>',[[0,0,1,0,1],[Math.cos(a)*r,Math.sin(a)*r,1,a*57+90,1],[Math.cos(a)*r*1.3,Math.sin(a)*r+25,.2,a*57+180,0]],430,d);}}
  var feet={x:from.x,y:from.y+34};
  /* 1: activation */
  if(card)card.animate([{transform:"translateY(0)"},{transform:"translateY(-7px) scale(1.06)"},{transform:"translateY(0)"}],{duration:300,composite:"add"});
  fx(feet,130,50,'<polygon points="'+hex+'" fill="#ffc93322" stroke="'+G+'" stroke-width="3"/><polygon points="'+hex+'" transform="rotate(30) scale(.7)" fill="none" stroke="'+Q+'" stroke-width="3"/><path d="M-22 0L0-22 22 0 0 22ZM-46 0H-26M26 0H46" fill="none" stroke="#fff3b0" stroke-width="3"/>',[[0,0,.2,0,0],[0,0,1,0,1],[0,0,1.1,0,0]],750,0);
  [-1,1].forEach(function(s){var q={x:from.x+s*27,y:feet.y};fx(q,30,30,wheel,[[0,-30,.2,0,0],[0,0,1,s*360,1],[0,0,1,s*900,0]],480,0);burst(q,120,5,true);});
  for(var i=0;i<9;i++)fx({x:from.x+(i-4)*13,y:from.y},8,70,'<rect x="-50" y="-50" width="100" height="100" fill="'+(i%2?Q:G)+'"/>',[[0,0,1,0,0,.1],[0,0,1,0,.8,.4+(i*7%9)/10],[0,0,1,0,.8,.2],[0,0,1,0,.8,.9-(i*5%7)/10],[0,0,1,0,0,.1]],600,i*12);
  /* 2: S-shaped skate with two sharp turns */
  var minX=Math.min.apply(null,ts.map(function(t){return t.x;})),maxX=Math.max.apply(null,ts.map(function(t){return t.x;})),
      mid={x:(minX+maxX)/2,y:ts.reduce(function(n,t){return n+t.y;},0)/ts.length+36},
      sw=Math.min(130,W*.3),cl=function(x){return Math.max(24,Math.min(W-24,x));},
      dy=mid.y-feet.y,end={x:cl(minX-55),y:mid.y},
      pts=[feet,{x:cl(feet.x+sw),y:feet.y+dy*.33},{x:cl(feet.x-sw),y:feet.y+dy*.68},end],
      d="M"+pts.map(function(p){return p.x+" "+p.y;}).join("L");
  line(d,G,9,300,520,1100);line(d,"#fff8d6",2,300,520,1100);
  var ride=[];pts.forEach(function(p,i){var lean=i===1?28:i===2?-28:0;ride.push([p.x-feet.x,p.y-feet.y,1,lean,1,i===1||i===2?.8:1]);});
  fx(feet,64,44,'<path d="M-40 10L-14-44 8-20 40-34 20 8Z" fill="#ffe9a0"/><g fill="#1b1408" stroke="'+G+'" stroke-width="7"><circle cx="-28" cy="28" r="17"/><circle cx="24" cy="28" r="17"/></g>',ride,520,300,"linear");
  [1,2].forEach(function(i){var p=pts[i],at=300+i*173;fx(p,54,22,'<circle r="44" fill="none" stroke="'+G+'" stroke-width="10" stroke-dasharray="20 9"/>',[[0,0,.3,0,0],[0,0,1,0,1],[0,0,1.1,0,0]],800,at);burst(p,at,lite?5:8,true);});
  for(var i=1,n=lite?6:11;i<=n;i++){var u=i/n*3,k=Math.min(2,Math.floor(u)),f=u-k,p={x:pts[k].x+(pts[k+1].x-pts[k].x)*f,y:pts[k].y+(pts[k+1].y-pts[k].y)*f},at=300+i/n*520;
    fx(p,11,20,'<polygon points="0-50 45-10 20 50 -35 30 -45-15" fill="'+(i%2?Q:G)+'"/>',[[0,12,.3,0,0],[0,-18,1,i*30,1],[0,-40,.5,i*60,0]],480,at);
    if(i%2)fx(p,46,24,'<path d="M-50 0L-35-20-20 30-5-45 10 40 25-25 36 12 50 0" fill="none" stroke="'+(i%4===1?G:Q)+'" stroke-width="8"/>',[[0,-14,.5,0,0],[0,-26,1,0,1],[0,-40,1.2,0,0]],420,at);}
  /* 3: low power slide across the enemy line */
  var sx=cl(maxX+55)-end.x;
  fx(end,70,30,'<path d="M-50 20L-10-40 0 0 50 30 0 24Z" fill="#ffe9a0"/><g fill="#1b1408" stroke="'+G+'" stroke-width="8"><circle cx="18" cy="34" r="15"/><circle cx="44" cy="36" r="15"/></g>',[[0,0,1,-8,1],[sx,0,1.15,-14,1],[sx+25,0,1,0,0]],330,850,"cubic-bezier(.1,.7,.3,1)");
  line("M"+end.x+" "+(end.y+10)+"h"+sx,"#fff3b0",4,850,320,900);
  for(var i=1;i<=3;i++)burst({x:end.x+sx*i/3.4,y:end.y+8},850+i*80,lite?5:9,true);
  var R=Math.max(200,maxX-minX+160);
  fx(mid,R,R*.34,'<g fill="none" stroke="'+G+'" stroke-width="1.6"><polygon points="'+hex+'"/><polygon points="'+hex+'" transform="scale(.66)"/><path d="M0-46V46M-40-23L40 23M-40 23L40-23"/><polygon points="'+hex+'" transform="rotate(30) scale(.35)" stroke="'+Q+'"/></g>',[[0,0,.1,0,0],[0,0,1,0,.95],[0,0,1,0,.95],[0,0,1.05,0,0]],900,950);
  /* 4: beats at 1200 / 1350 / 1500 */
  var sorted=ts.slice().sort(function(a,b){return a.x-b.x;});
  if(ts.length>1)line("M"+sorted.map(function(t){return t.x+" "+(t.y+36);}).join("L"),"#fff3b0",4,1200,140,650);
  ts.forEach(function(t,i){
    var g={x:t.x,y:t.y+36},lag=Math.min(45,130/ts.length)*i;
    var plate='<polygon points="-46-18 -30-34 30-34 46-18 46 22 30 36 -30 36 -46 22" fill="#8a6a35" stroke="'+G+'" stroke-width="4"/><path d="M-12 18V-18L18-24V10M-12 18a8 6 0 1 1-1 0M18 10a8 6 0 1 1-1 0M-38 0L-26-10-26 10ZM38 0L28-10 28 10Z" fill="none" stroke="#fff3b0" stroke-width="4"/>';
    fx(g,70,38,plate,[[0,28,.6,0,0,.2],[0,0,1,0,1,1],[0,0,1,0,1,1],[0,0,1,0,0,1]],420,950+lag);
    fx(g,70,38,plate,[[0,0,1,0,1],[0,-24,1.1,i%2?14:-14,1],[0,-14,1,i%2?-8:8,1],[0,6,.9,0,0]],600,1350+lag);
    fx(g,90,34,'<polygon points="'+hex+'" fill="#ffc93355"/>',[[0,0,.5,0,0],[0,0,1.1,0,1],[0,0,1.2,0,0]],200,1200+lag);
    [[-34,-24,42],[0,0,68],[34,24,48]].forEach(function(c){fx({x:g.x+c[0],y:g.y-c[2]*.45},22,c[2],'<polygon points="0-50 46-15 30 50 -30 50 -46-15" fill="#e8a81c" stroke="#fff3b0" stroke-width="5"/><path d="M0-50L-8 50M-46-15L10 0 46-15" stroke="#fff3b0" stroke-width="3"/>',[[0,c[2]/2,1,c[1],0,.05],[0,-4,1.05,c[1],1,1.1],[0,0,1,c[1],1,1],[0,8,.6,c[1],0,.8],[0,8,.6,c[1],0,.8]],520,1500+lag);});
    [0,1].forEach(function(j){fx(g,110,44,'<polygon points="'+hex+'" fill="none" stroke="'+(j?Q:G)+'" stroke-width="'+(j?3:5)+'"/>',[[0,0,.2,0,0],[0,0,1.2+j*.4,0,1],[0,0,1.7+j*.5,0,0]],420,1500+lag+j*110);});
    burst({x:t.x,y:t.y},1520+lag,lite?6:10);
  });
  fx({x:W/2,y:H/2},W,H,'<rect x="-50" y="-50" width="100" height="100" fill="'+G+'"/>',[[0,0,1,0,0],[0,0,1,0,.18],[0,0,1,0,0]],260,1620);
  /* Source Samples: real list; non-Geo ones open and convert one by one */
  samples.forEach(function(el,i){
    var p={x:cl(from.x+(i-(samples.length-1)/2)*54),y:from.y-(i===1?80:62)},at=1650+i*160,col=C[el]||G,conv=col!==G;
    fx(p,46,46,'<polygon points="'+hex+'" fill="#120d06cc" stroke="#fff3b0" stroke-width="4"/><polygon points="'+hex+'" transform="scale(.76)" fill="none" stroke="'+col+'" stroke-width="4" stroke-dasharray="14 8"/>',[[0,14,.2,0,0],[0,0,1,0,1],[0,-4,1,conv?240:60,1],[0,-10,.9,conv?300:100,0]],1100,at);
    [-1,1].forEach(function(s){fx(p,28,32,'<polygon points="'+(s<0?"2-48 2 48 -40 20 -40-20":"-2-48 40-20 40 20 -2 48")+'" fill="'+G+'"/>',[[0,0,1,0,1],[0,0,1,0,1],[s*10,0,1,s*16,1],[s*10,0,1,s*16,conv?0:1],[0,0,1,0,conv?0:0]],900,at);});
    fx(p,22,28,'<polygon points="0-48 38 0 0 48 -38 0" fill="'+col+'"/><path d="M-30 0L-18-14-6 16 6-20 18 12 30 0" fill="none" stroke="#fff" stroke-width="7"/>',[[0,0,.2,0,0],[0,0,1.3,0,1],[0,0,1,0,1],[0,-6,1,0,0]],700,at+350);
    fx(p,56,56,'<circle r="44" fill="none" stroke="'+col+'" stroke-width="5"/>',[[0,0,.3,0,0],[0,0,.8,0,1],[0,0,1.4,0,0]],380,at+420);
  });
  setTimeout(function(){o.remove();},3200);
};
