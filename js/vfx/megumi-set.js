
/* Megumi basic, serpent, elephant, Madness, domain. Display only. */
window.gaMgSet=function(o){
  var box=o.box,K=o.skill.split(".")[1],D={basic:[850,1600],serpent:[1500,2700],elephant:[1500,3100],ult:[900,3000],chimera:[2400,4300]}[K];
  if(!D||!box||o.level==="off")return null;
  var calm=o.level==="reduced",W=box.clientWidth,H=box.clientHeight,a=o.from||{x:W/2,y:H*.7},to=o.to.length?o.to:[{x:W*.7,y:H*.5}],p=to[0];
  var cv=document.createElement("canvas"),dpr=Math.min(1.5,window.devicePixelRatio||1),g=cv.getContext("2d"),raf=0,t0=0,TAU=Math.PI*2,HIT=D[0],DUR=D[1],S=Math.max(.6,Math.min(1.35,W/900)),hands=null;
  cv.className="mg-set";cv.width=W*dpr;cv.height=H*dpr;cv.style.cssText="position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:29";box.appendChild(cv);
  if(K==="chimera"&&window.gaMgHands){hands=document.createElement("div");hands.style.cssText="position:absolute;left:50%;top:45%;width:min(340px,75vw);aspect-ratio:300/260;transform:translate(-50%,-50%);pointer-events:none;z-index:29;filter:drop-shadow(0 0 18px #7c3aed)";hands.innerHTML=window.gaMgHands;box.appendChild(hands);
    hands.animate([{opacity:0,scale:1.5},{opacity:1,scale:1,offset:.3},{opacity:1,offset:.8},{opacity:0,scale:.8}],{duration:1500,fill:"forwards"});}
  function k(t,s,e){return Math.max(0,Math.min(1,(t-s)/(e-s)));}
  function ease(u){return 1-Math.pow(1-u,3);}
  function R(n){var x=Math.sin(n*91.7)*43758.5;return x-Math.floor(x);}
  function al(v){g.globalAlpha=Math.max(0,Math.min(1,v));}
  function oval(x,y,rx,ry,c){g.fillStyle=c;g.beginPath();g.ellipse(x,y,Math.abs(rx),Math.abs(ry),0,0,TAU);g.fill();}
  function path(d,fill,line,w){var q=new Path2D(d);if(fill){g.fillStyle=fill;g.fill(q);}if(line){g.strokeStyle=line;g.lineWidth=w||2;g.stroke(q);}}
  function curve(pts,c,w){g.strokeStyle=c;g.lineWidth=w;g.lineCap="round";g.beginPath();g.moveTo(pts[0],pts[1]);g.quadraticCurveTo(pts[2],pts[3],pts[4],pts[5]);g.stroke();}
  function ring(x,y,r,u,c){if(u<=0||u>=1)return;al(1-u);g.strokeStyle=c;g.lineWidth=7*(1-u)+1;g.beginPath();g.ellipse(x,y,r*ease(u),r*ease(u)*.4,0,0,TAU);g.stroke();al(1);}
  function pool(x,y,r,u,t){if(u<=0)return;oval(x,y,r*u,r*.3*u,"#04010c");for(var i=0;i<3;i++){var q=(t/600+i/3)%1;al((1-q)*u);g.strokeStyle="#7c3aed";g.lineWidth=2;g.beginPath();g.ellipse(x,y,r*1.2*q,r*.36*q,0,0,TAU);g.stroke();}al(1);}
  function burst(x,y,h,n,c){if(h<0||h>600)return;var u=h/600;al(1-u);for(var i=0;i<(calm?n>>1:n);i++){var an=i*2.4,d=(30+R(i)*110)*S*ease(u);curve([x+Math.cos(an)*d*.55,y+Math.sin(an)*d*.55,x+Math.cos(an+.2)*d*.8,y+Math.sin(an+.2)*d*.8,x+Math.cos(an)*d,y+Math.sin(an)*d],i%3?c:"#fff",4*(1-u)+1);}al(1);}
  /* Divine Dog, faces right */
  function dog(x,y,sc,dir,t){g.save();g.translate(x,y);g.scale(sc*dir,sc);var run=Math.sin(t/55);
    [[-48,1],[-30,-1],[30,-1],[46,1]].forEach(function(l,i){var s=run*l[1]*24;curve([l[0],4,l[0]+s*.2-8,34,l[0]+s,54],i%2?"#0b0910":"#1a1622",15);path("M"+(l[0]+s-6)+" 52l6 12 4-10 5 9 2-13z","#8b5cf6");});
    path("M-62-6Q-104-44-128-20Q-102-24-92-6Q-112 2-118 18Q-86 2-58 16Z","#14111b","#8b5cf6",3);
    path("M-66 0Q-50-40 0-34Q20-52 44-44L58-20 48 6Q20 26-10 14Q-46 28-66 0Z","#17141f","#8b5cf6",3);
    path("M34-42L44-78 56-52 70-80 76-46Q94-40 118-24L112-14 86-14 112-2 100 8Q66 14 48-6Z","#1d1927","#a78bfa",3);
    path("M88-14l4 8 5-7 4 8 6-8M90 2l4-8 6 6 4-9","#fff","#4c1d95",1.5);
    path("M70-38l20 6-12 6z","#d61f45");path("M-20-34q10 16 0 30M6-34q12 18 2 40M40-40l-8 18 14-4z",null,"#c4245a",3);g.restore();}
  function serpent(t){var dir=p.x>=a.x?1:-1,sx=a.x+dir*40*S,sy=a.y+40*S,two=to.length>1,p2=two?to[1]:p,io=function(v){return v*v*(3-2*v);},u=two?(t<950?.6*io(k(t,300,950)):.6+.4*io(k(t,950,HIT))):io(k(t,300,HIT)),N=two?84:60,i,fade=1-k(t,2000,2400),P=[];
    pool(sx,sy,85*S,k(t,0,250)*fade,t);if(u<=0)return;al(fade);
    for(i=0;i<=N;i++){var q=u*i/N,x,y;
      if(!two||q<=.6){var w1=two?q/.6:q,m=1-w1;x=m*m*m*sx+3*m*m*w1*(sx+dir*60)+3*m*w1*w1*(p.x-dir*200*S)+w1*w1*w1*p.x;y=m*m*m*sy+3*m*m*w1*(sy-260*S)+3*m*w1*w1*(p.y+130*S)+w1*w1*w1*p.y;}
      else{var w2=(q-.6)/.4,n2=1-w2;x=n2*n2*p.x+2*n2*w2*((p.x+p2.x)/2+dir*90*S)+w2*w2*p2.x;y=n2*n2*p.y+2*n2*w2*(Math.min(p.y,p2.y)-150*S)+w2*w2*p2.y;}
      P.push([x,y+Math.sin(q*16-t/90)*20*S*Math.sin(Math.PI*(!two?q:q<=.6?q/.6:(q-.6)/.4))]);}
    [["#6d28d9",52],["#17111f",44],["#ece9f4",36],["#c9c3da",14]].forEach(function(s){for(i=1;i<=N;i++){var w=s[1]*S*(.35+.65*i/N);g.strokeStyle=s[0];g.lineWidth=w;g.lineCap="round";g.beginPath();g.moveTo(P[i-1][0],P[i-1][1]);g.lineTo(P[i][0],P[i][1]);g.stroke();}});
    for(i=3;i<N;i+=2){var w=14*S*(.35+.65*i/N);path("M"+(P[i][0]-w)+" "+P[i][1]+"q"+w+" "+w+" "+2*w+" 0",null,"#8d86a8",2);}
    var e=P[N],f=P[N-3],open=two&&t<1100?(t<890?.6*k(t,500,750):.05):t<HIT-60?.6*k(t,two?1150:600,two?1300:900):.05;g.save();g.translate(e[0],e[1]);g.rotate(Math.atan2(e[1]-f[1],e[0]-f[0]));g.scale(1.3*S,(e[0]<f[0]?-1.3:1.3)*S);
    [-1,1].forEach(function(s){g.save();g.scale(1,s);g.rotate(open);path("M-18 0L-14 22Q14 30 58 8L56 2Z","#f4f2fb","#17111f",3);path("M18 3l5 18 6-17M38 4l4 13 6-12","#fff","#7c2d92",1.5);if(s<0){oval(10,16,8,5,"#e11d48");oval(12,16,2,5,"#000");}g.restore();});
    path("M20 0h46l14-7M66 0l14 7",null,"#e11d48",3);g.restore();al(1);
    (two?[[p,950],[p2,HIT]]:[[p,HIT]]).forEach(function(b){var h=t-b[1];burst(b[0].x,b[0].y,h,26,"#be185d");ring(b[0].x,b[0].y+30,130*S,k(h,0,500),"#a78bfa");});}
  function elephant(t){var x=Math.max(150*S,Math.min(W-150*S,a.x+(p.x-a.x)*.3)),y=Math.max(170*S,my()-150*S),dir=p.x>=x?1:-1,u=ease(k(t,350,900)),fade=1-k(t,2300,2750);
    al(.6*k(t,0,300)*fade);g.fillStyle="#04101f";g.fillRect(0,0,W,H);al(1);pool(x,y+110*S,190*S,k(t,100,500)*fade,t);
    if(u>0){al(fade);g.save();g.translate(x,y+(1-u)*120*S);g.scale(S*dir*u,S*u);
      [-70,-34,26,58].forEach(function(lx,i){path("M"+lx+" 20h32l4 92h-40z",i%2?"#4a5378":"#5d678f","#1b2142",3);path("M"+lx+" 108q6-8 11 0q5-8 11 0q5-8 11 0",null,"#e8ecff",3);});
      oval(-18,0,105,70,"#636d97");path("M-122-10q-30 20-20 60",null,"#636d97",8);
      var tip=k(t,900,1400);oval(62,-34,58,56,"#707aa6");
      path("M40-72Q-24-98-22-30Q-18 24 34 4Q52-24 40-72Z","#545e88","#aab4e8",3);
      curve([100,-30,150,30-60*tip,166,-8-34*tip],"#707aa6",30);curve([100,-30,150,30-60*tip,166,-8-34*tip],"#aab4e822",12);
      curve([88,-6,112,44,150,28],"#f8f5e8",9);oval(84,-44,9,6,"#fff");oval(86,-44,4,5,"#22d3ee");path("M42-84q22-14 46 0M60-92l6 22",null,"#c4245a",4);g.restore();
      var nx=x+dir*166*S,ny=y-42*S,c=k(t,900,HIT);
      if(c>0&&t<HIT+500){oval(nx,ny,34*S*c,34*S*c,"#38bdf8aa");oval(nx,ny,18*S*c,18*S*c,"#e0f2fe");for(var i=0;i<6;i++){var an=t/90+i;oval(nx+Math.cos(an)*50*S*(1.2-c),ny+Math.sin(an)*50*S*(1.2-c),5,5,"#bae6fd");}}
      al(1);var h=t-HIT+150,v=ease(k(h,0,260));
      if(h>0&&h<800){al(1-k(h,520,800));to.forEach(function(q){var ex=nx+(q.x-nx)*v,ey=ny+(q.y-ny)*v;[["#075985",74],["#0ea5e9",52],["#7dd3fc",30],["#fff",10]].forEach(function(s,j){curve([nx,ny,(nx+q.x)/2+Math.sin(t/60+j)*14,ny-50*S+Math.cos(t/50+j)*14,ex,ey],s[0],s[1]*S);});});al(1);}}
    var z=t-HIT;to.forEach(function(q){ring(q.x,q.y+40,170*S,k(z,0,600),"#bae6fd");ring(q.x,q.y+40,240*S,k(z,150,800),"#38bdf8");burst(q.x,q.y,z,30,"#7dd3fc");
      var d=k(z,250,450)*fade;if(d>0){al(d);g.save();g.translate(q.x,q.y-50*S);path("M-16-18h32v18q-4 16-16 24q-12-8-16-24zM0-10v22M-7 5l7 8 7-8","#2e1065","#c4b5fd",3);g.restore();al(1);}});}
  function my(){return to.reduce(function(n,q){return n+q.y;},0)/to.length;}
  function madness(t){var fade=1-k(t,2500,3000),u=k(t,0,400),h=t-HIT,i;
    al(.7*u*fade);g.fillStyle="#08000f";g.fillRect(0,0,W,H);al(fade);
    pool(a.x,a.y+60*S,150*S,ease(k(t,0,700)),t);
    for(i=0;i<(calm?14:30);i++){var q=(t/650+R(i))%1,x=a.x+(R(i+5)-.5)*190*S,y=a.y+60*S-q*330*S*u;al((1-q)*fade);curve([x,y,x+Math.sin(t/90+i)*34,y-34*S,x+Math.sin(i)*18,y-78*S],["#4c1d95","#a855f7","#38bdf8"][i%3],(9*(1-q)+1)*S);}
    al(fade);var c=k(t,300,HIT);for(i=0;i<9;i++){var an=i*.7,len=(90+R(i)*130)*S*c;path("M"+a.x+" "+(a.y+60*S)+"l"+Math.cos(an)*len*.5+" "+(Math.sin(an)*len*.15+8)+"L"+(a.x+Math.cos(an)*len)+" "+(a.y+60*S+Math.sin(an)*len*.3),null,"#c084fc",2.5);}
    ring(a.x,a.y,260*S,k(h,0,700),"#e9d5ff");ring(a.x,a.y,180*S,k(h,120,800),"#a855f7");burst(a.x,a.y,h,36,"#a855f7");
    if(h>0){var v=ease(k(h,0,220)),fs=Math.min(96,W/7);al(fade);g.save();g.translate(W/2,Math.max(90,H*.22));g.rotate(-.05);g.scale(2-v,2-v);g.textAlign="center";g.font="italic 900 "+fs+"px Arial,sans-serif";g.lineWidth=12;g.strokeStyle="#14002b";g.strokeText("MADNESS",0,0);g.fillStyle="#f5ecff";g.shadowColor="#a855f7";g.shadowBlur=26;g.fillText("MADNESS",0,0);
      g.shadowBlur=0;g.font="700 "+Math.min(17,W/26)+"px Arial,sans-serif";g.fillStyle="#d8b4fe";g.fillText("Picture it in your head! With no boundaries!",0,34);g.restore();}}
  function chimera(t){var fade=1-k(t,3800,4300),u=ease(k(t,1200,HIT)),i;
    al(.85*k(t,0,500)*fade);g.fillStyle="#03000a";g.fillRect(0,0,W,H);al(fade);
    if(u>0){var cx=a.x,cy=a.y+60*S,r=Math.hypot(W,H)*u;oval(cx,cy,r,r*.55,"#0b0424");for(i=0;i<9;i++){var q=(t/1800+i/9)%1;al((1-q)*fade*.8);g.strokeStyle=i%2?"#4338ca":"#7c3aed";g.lineWidth=3;g.beginPath();g.ellipse(cx,cy,r*q,r*q*.45,0,0,TAU);g.stroke();}al(fade);
      for(i=0;i<(calm?7:13);i++){var x=R(i)*W,y=H*(.55+R(i+2)*.4),ht=(60+R(i+4)*170)*S*ease(k(t,1500+i*80,2300+i*80)),sw=Math.sin(t/300+i)*18;
        path("M"+(x-20*S)+" "+y+"Q"+(x+sw)+" "+(y-ht*.6)+" "+(x+sw*1.6)+" "+(y-ht)+"Q"+(x+sw+12)+" "+(y-ht*.5)+" "+(x+22*S)+" "+y+"Z","#010006","#6d28d9",2);
        if(i%2)for(var j=-2;j<=2;j++)curve([x+sw*1.6,y-ht,x+sw*1.6+j*9,y-ht-16*S,x+sw*1.6+j*14,y-ht-30*S+Math.abs(j)*7],"#010006",6*S);}
      [[.14,1],[.86,-1],[.5,1]].forEach(function(q,n){al(fade*.6*k(t,2000,2600));dog(W*q[0],H*(n===2?.2:.34),.8*S,q[1],0);});al(fade);
      to.forEach(function(q){curve([cx,cy,(cx+q.x)/2,cy+70,q.x,q.y+55*S],"#7c3aed",4);pool(q.x,q.y+55*S,90*S,k(t,HIT-300,HIT),t);});}
    if(t>HIT-200){al(fade*k(t,HIT-200,HIT+200));g.textAlign="center";g.fillStyle="#f5ecff";g.shadowColor="#7c3aed";g.shadowBlur=24;g.font="700 "+Math.min(20,W/22)+"px Arial,sans-serif";g.fillText("DOMAIN EXPANSION",W/2,H*.14);g.font="900 "+Math.min(46,W/15)+"px Arial,sans-serif";g.fillText("CHIMERA SHADOW GARDEN",W/2,H*.14+Math.min(50,W/13));g.shadowBlur=0;}}
  function basic(t){var dir=p.x>=a.x?1:-1,sx=a.x+dir*70*S,u=k(t,450,HIT),fade=1-k(t,1250,1600),h=t-HIT;
    pool(sx,a.y+55*S,80*S,k(t,0,200)*(1-k(t,700,1000)),t);
    if(t>150&&t<1500){var x=sx+(p.x-dir*80*S-sx)*u*u,y=a.y+(p.y-a.y)*u-Math.sin(u*Math.PI)*90*S+(1-ease(k(t,150,450)))*80*S;
      if(u>0&&u<1)for(var i=3;i;i--){al(.14*(4-i));dog(x-dir*i*46*S,y+i*6,1.05*S,dir,t-i*40);}al(fade);dog(x,y,1.15*S,dir,u<1?t:0);al(1);}
    [-1,0,1].forEach(function(n){var c=k(h,(n+1)*90,(n+1)*90+130);if(c<=0||h>650)return;al(1-k(h,350,650));var x=p.x+n*30*S,y=p.y;
      [["#4c1d95",22],["#a78bfa",12],["#fff",5]].forEach(function(s){curve([x+55*S,y-75*S,x+55*S-75*S*c,y-30*S,x+55*S-115*S*c,y-75*S+150*S*c],s[0],s[1]*S);});al(1);});
    burst(p.x,p.y,h-100,22,"#8b5cf6");}
  var draw={basic:basic,serpent:serpent,elephant:elephant,ult:madness,chimera:chimera}[K];
  function stop(){cancelAnimationFrame(raf);cv.remove();if(hands)hands.remove();}
  function frame(now){if(!cv.isConnected)return;if(!t0)t0=now;var t=now-t0;g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,W,H);al(1);draw(t);if(t<DUR)raf=requestAnimationFrame(frame);else stop();}
  raf=requestAnimationFrame(frame);
  return{impact:HIT,dur:DUR,stop:stop};
};
