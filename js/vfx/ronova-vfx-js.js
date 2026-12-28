
/* RonovaVFX "Final Eclipse": visuals only. Lives inside #gaBattle below .ga-fx (damage numbers). */
(function(root){
  var M=Math,T=M.PI*2,main=null,all=[];
  function cl(v){return v<0?0:v>1?1:v}
  function ease(v){v=cl(v);return v*v*(3-2*v)}
  function env(t,a,b,f){return ease((t-a)/(f||200))*ease((b-t)/(f||200))}
  function hash(n){n=M.sin(n*127.1)*43758.5;return n-M.floor(n)}
  function stopAll(){all.slice().forEach(function(s){s()});main=null}
  function play(kind,me,tg,calm){
    var host=document.getElementById("gaBattle")||document.body,extra=kind==="exec"||kind==="soul"||kind==="ash";
    if(!extra&&main)main();
    if(extra&&all.length>5)return;
    var cv=document.createElement("canvas");cv.className="rn-cv";cv.setAttribute("aria-hidden","true");host.appendChild(cv);
    var W=innerWidth,H=innerHeight,small=W<700||(navigator.hardwareConcurrency||8)<5,dpr=M.min(devicePixelRatio||1,small?1.25:1.75),g=cv.getContext("2d");
    cv.width=W*dpr;cv.height=H*dpr;
    var D={basic:1100,skill:2000,ult:4300,exec:600,soul:900,ash:1100}[kind],N=GaP2.tier()==="low"?.3:small||calm||GaP2.tier()!=="high"?.5:1,S=M.min(W,H),t0=performance.now(),raf,to;
    function stop(){cancelAnimationFrame(raf);clearTimeout(to);cv.remove();var i=all.indexOf(stop);if(i>=0)all.splice(i,1);if(main===stop)main=null}
    all.push(stop);if(!extra)main=stop;to=setTimeout(stop,D+600);
    function path(pts,c,w,a){g.globalAlpha=cl(a);g.strokeStyle=c;g.lineWidth=w;g.beginPath();pts.forEach(function(p,i){g[i?"lineTo":"moveTo"](p[0],p[1])});g.stroke()}
    function ring(x,y,r,c,w,a,sq){if(r<=0||a<=0)return;g.globalAlpha=cl(a);g.strokeStyle=c;g.lineWidth=w;g.beginPath();g.ellipse(x,y,r,r*(sq||1),0,0,T);g.stroke()}
    function glow(x,y,r,c,a){if(r<=0||a<=0)return;g.globalAlpha=cl(a);g.drawImage(GaP2.sprite([0,c,1,"rgba(0,0,0,0)"]),x-r,y-r,r*2,r*2)}
    /* pointed blade shape: feathers, flames, slashes, shards */
    function leaf(x,y,ang,len,wid,fill,rim,a){
      if(a<=0||len<=0)return;g.save();g.translate(x,y);g.rotate(ang);g.globalAlpha=cl(a);g.beginPath();g.moveTo(0,0);g.quadraticCurveTo(len*.35,-wid,len,0);g.quadraticCurveTo(len*.45,wid*.55,0,0);
      g.fillStyle=fill;g.fill();g.strokeStyle=rim;g.lineWidth=1.3;g.stroke();g.restore();
    }
    function eye(x,y,r,open,a,t,lock){
      if(a<=0||r<=0)return;var h=r*.6*M.max(.03,open);
      function lid(k){g.beginPath();g.moveTo(x-r*k,y);g.bezierCurveTo(x-r*.45,y-h*1.4*k,x+r*.45,y-h*1.4*k,x+r*k,y);g.bezierCurveTo(x+r*.45,y+h*1.25*k,x-r*.45,y+h*1.25*k,x-r*k,y)}
      g.save();glow(x,y,r*1.5,"rgba(220,20,60,.55)",a);g.globalAlpha=cl(a);lid(1);g.fillStyle="#09000a";g.fill();
      g.save();lid(1);g.clip();var R=r*.5,q=g.createRadialGradient(x,y,0,x,y,R);q.addColorStop(0,"#ffd0c0");q.addColorStop(.2,"#ff6a2a");q.addColorStop(.45,"#e0103a");q.addColorStop(.8,"#5a0020");q.addColorStop(1,"#1c0030");
      g.fillStyle=q;g.beginPath();g.arc(x,y,R,0,T);g.fill();
      for(var i=0;i<28;i++){var p=i*T/28+t/1400;path([[x+M.cos(p)*R*.32,y+M.sin(p)*R*.32],[x+M.cos(p+.12)*R*.65,y+M.sin(p+.12)*R*.65],[x+M.cos(p)*R*.96,y+M.sin(p)*R*.96]],i%4?"#ff4a62":"#ffc4a8",M.max(.6,r*.007),a*.75)}
      ring(x,y,R*.96,"#b030a0",r*.025,a);ring(x,y,R*.66,"#ff8a5c",M.max(.7,r*.008),a*.8);
      for(i=0;i<8;i++){var s=i<4?-1:1,v=(i%4-1.5)*.4;path([[x+s*r,y],[x+s*r*.78,y+v*h*.7],[x+s*r*.66,y+v*h*.4],[x+s*R,y+v*h]],"#c01030",1,a*.8)}
      var pw=R*(.3-.22*ease(lock||0));g.globalAlpha=cl(a);g.fillStyle="#030004";g.beginPath();g.moveTo(x,y-R*.82);g.quadraticCurveTo(x+pw,y,x,y+R*.82);g.quadraticCurveTo(x-pw,y,x,y-R*.82);g.fill();g.strokeStyle="#ff9aa8";g.lineWidth=1;g.stroke();
      glow(x+M.cos(t/500)*R*.3,y-R*.3+M.sin(t/700)*R*.08,R*.22,"#fff4f0",a);g.restore();
      g.globalAlpha=cl(a);[[1,"#ff2448",M.max(1.5,r*.03)],[1.09,"#5c0a52",r*.045],[1.17,"#ff6b81",1]].forEach(function(l){lid(l[0]);g.strokeStyle=l[1];g.lineWidth=l[2];g.stroke()});
      [-1,1].forEach(function(s){leaf(x+s*r,y,s>0?0:M.PI,r*.5,r*.09,"#14000c","#ff2448",a)});g.restore();
    }
    function wings(x,y,s,o,a,t){
      if(a<=0||o<=0)return;glow(x,y,s*1.1,"rgba(150,0,50,.6)",a*.8);
      [-1,1].forEach(function(d){
        var tip=[];for(var i=0;i<9;i++){var u=i/8,bx=x+d*s*(.12+.55*M.sin(u*2))*o,by=y-s*(.5*M.sin(u*2.6))*o+u*s*.12,flap=M.sin(t/380+i*.5)*.05,an=-1.15+u*2.35+flap,dir=d>0?an*o:M.PI-an*o,len=s*(.85-.35*u)*o;
          leaf(bx,by,dir,len,s*.1,"#0d0210","#e0183a",a);leaf(bx,by,dir+d*.07,len*.68,s*.05,"#5c0624","#ff5a3c",a*.9);leaf(bx,by,dir,len*.4,s*.018,"#ff2448","#ffd0c8",a*.8);tip.push([bx,by])}
        path([[x,y+s*.1]].concat(tip),"#ff3355",3,a);
        for(var j=0;j<10*N;j++){var v=(t/1300+hash(j+d))%1;leaf(x+d*s*(.6+v*.8)*o,y-s*.5+hash(j*3+d)*s-v*s*.3,v*5+j,14*(1-v),4,"#1a0014","#ff2448",a*(1-v))}
      });
    }
    function chain(x1,y1,x2,y2,u,a,t){
      if(u<=0||a<=0)return;var n=M.min(34,M.hypot(x2-x1,y2-y1)/13|0)||1,an=M.atan2(y2-y1,x2-x1);
      for(var i=0;i<=n*u;i++){var k=i/n,w=M.sin(k*9+t/160)*14*M.sin(k*M.PI),x=x1+(x2-x1)*k-M.sin(an)*w,y=y1+(y2-y1)*k+M.cos(an)*w;
        g.save();g.translate(x,y);g.rotate(an);ring(0,0,8,"#12000c",5,a,i%2?.3:.62);ring(0,0,8,"#ff3355",1.4,a,i%2?.3:.62);g.restore()}
    }
    function crack(x,y,len,u,a,seed){
      if(u<=0||a<=0)return;
      for(var i=0;i<6;i++){var an=i*T/6+hash(seed+i),p=[[x,y]],cx=x,cy=y;
        for(var j=1;j<=5*u;j++){an+=(hash(seed*9+i*7+j)-.5)*1.1;cx+=M.cos(an)*len/5;cy+=M.sin(an)*len/5*.7;p.push([cx,cy]);
          if(j===2||j===4){var b=an+(hash(i+j+seed)>.5?.9:-.9),br=[[cx,cy],[cx+M.cos(b)*len*.14,cy+M.sin(b)*len*.1],[cx+M.cos(b+.4)*len*.25,cy+M.sin(b+.4)*len*.18]];path(br,"#000",3,a);path(br,"#ff2448",1,a)}}
        path(p,"#4a0030",7,a*.6);path(p,"#000",4,a);path(p,"#ff2e50",1.4,a)}
    }
    /* divine death sigil: eclipse crescents, fang spikes, hand-cut glyphs */
    function sigil(x,y,r,u,a,rot,sq){
      if(a<=0||u<=0)return;g.save();g.translate(x,y);g.scale(1,sq||1);glow(0,0,r*1.2,"rgba(170,0,45,.5)",a);
      [[1,3],[.93,1],[.58,1.5]].forEach(function(c){g.globalAlpha=a;g.strokeStyle="#ff2448";g.lineWidth=c[1];g.beginPath();g.arc(0,0,r*c[0],rot,rot+T*u);g.stroke()});
      for(var i=0;i<6;i++){var p=i*T/6-rot;leaf(M.cos(p)*r,M.sin(p)*r,p,r*.34*u,r*.08,"#16000e","#ff3355",a);
        path([[M.cos(p)*r*.58,M.sin(p)*r*.58],[M.cos(p+2.094)*r*.58,M.sin(p+2.094)*r*.58]],"#8a1a70",1.4,a*u)}
      for(i=0;i<18*u;i++){var q=i*T/18+rot*.6;g.save();g.rotate(q);g.translate(r*.76,0);var h=hash(i+3)*8-4;path([[-r*.08,-4],[0,h],[r*.07,-3]],"#ff8095",1.3,a);path([[0,h],[h*.4,6]],"#ff8095",1.3,a);g.restore()}
      g.restore();
    }
    function ash(x,y,R,t,a,up,seed){for(var i=0;i<30*N;i++){var v=(t/(900+hash(i)*900)+hash(i+seed))%1,p=hash(i*5+seed)*T+v*3,d=R*(up?1-v:.2+v);
      g.globalAlpha=cl(a*(1-v));g.fillStyle=i%5?(i%2?"#ff3b55":"#35101c"):"#ff8a3c";g.fillRect(x+M.cos(p)*d,y+M.sin(p)*d*.7-(up?0:v*30),3+i%3,3)}}
    function flames(x,y,s,t,a){for(var i=0;i<9;i++){var k=(i-4)/4,h=s*(1-M.abs(k)*.5)*(.8+.3*M.sin(t/110+i*2)),an=-M.PI/2+k*.25+M.sin(t/170+i)*.12;leaf(x+k*s*.6,y,an,h,s*.17,"#12000f","#c0102e",a);leaf(x+k*s*.6,y,an,h*.5,s*.07,"#70082a","#ff7a30",a)}}
    function burst(p,t,at,r,seed){
      var u=(t-at)/800;if(u<0||u>1)return;var e=1-M.pow(1-u,3),a=1-u,x=p.x,y=p.y,i;
      glow(x,y,r*(.6+e),"rgba(20,0,35,.95)",a);
      g.globalCompositeOperation="lighter";glow(x,y,r*(.3+e*.8),"rgba(255,20,70,.9)",a);glow(x,y,r*.55*(1-u),"#fff3ee",1-u*2);g.globalCompositeOperation="source-over";
      for(i=0;i<11;i++){var an=i*T/11+hash(seed+i),L=r*e*(1+hash(i)),mx=x+M.cos(an+.2)*L*.5,my=y+M.sin(an+.2)*L*.5,ray=[[x,y],[mx,my],[x+M.cos(an)*L,y+M.sin(an)*L]];path(ray,"#ff2448",4*a,a);path(ray,"#ffe0d8",1.2,a);path([[mx,my],[mx+M.cos(an+.9)*L*.25,my+M.sin(an+.9)*L*.25]],"#ff6a3c",1.5,a)}
      for(i=0;i<20*N;i++){var q=i*2.4+seed,d=r*e*(.7+hash(i+seed));leaf(x+M.cos(q)*d,y+M.sin(q)*d+u*u*40,q+u*7,18*a,5,"#14000e","#ff3355",a)}
      ring(x,y,r*e*1.6,"#ff2448",6*a,a);ring(x,y,r*e*1.25,"#000",12*a,a*.8);ring(x,y,r*e*1.25,"#8a2aa0",2,a);
      crack(x,y,r*1.5,e*2,a,seed);ash(x,y,r*1.2,t,a,false,seed);if(u>.3)flames(x,y+r*.3,r*.6,t,(1-u)*1.4);
    }
    /* cut the caster's card out of backdrop layers so they read as BEHIND her */
    function behind(){g.save();g.globalCompositeOperation="destination-out";glow(me.x,me.y,72,"#000",1);g.globalAlpha=.85;g.fillStyle="#000";g.fillRect(me.x-32,me.y-48,64,96);g.restore()}
    var vq;function veil(a){if(!vq){vq=g.createRadialGradient(W/2,H*.4,S*.1,W/2,H*.4,M.max(W,H)*.8);vq.addColorStop(0,"#26001a");vq.addColorStop(1,"#040008")}g.globalAlpha=cl(a);g.fillStyle=vq;g.fillRect(0,0,W,H)}
    function basic(t){
      var side=me.y>H/2?-1:1,x=me.x,y=me.y+side*85,r=M.min(70,S*.17),p=tg[0]||me;
      ash(x,y,r*2,t,env(t,0,500),true,3);glow(x,y,20,"#ff1f45",env(t,0,300,100));
      for(var i=0;i<6;i++){var an=i*T/6;path([[x+M.cos(an)*r*1.2,y+M.sin(an)*r],[x+M.cos(an+.3)*r*1.7,y+M.sin(an+.3)*r*1.3]],"#ff2448",1.5,env(t,100,650))}
      eye(x,y,r,ease(t/260),env(t,60,800,130),t,(t-280)/160);
      var u=ease((t-430)/170),an2=M.atan2(p.y-y,p.x-x);
      if(t>430&&t<700)for(var k=0;k<4;k++){var v=cl(u-k*.11),bx=x+(p.x-x)*v,by=y+(p.y-y)*v,f=1-k*.23;
        [-.3,0,.3].forEach(function(o){leaf(bx-M.cos(an2+o)*60*f,by-M.sin(an2+o)*60*f,an2+o*.4,85*f,15*f,"#10000c","#ff2448",f);leaf(bx-M.cos(an2+o)*35*f,by-M.sin(an2+o)*35*f,an2+o*.4,52*f,5*f,"#e0103a","#fff0ec",f)})}
      var a=env(t,590,900,60);[-22,0,22].forEach(function(o){leaf(p.x-55+o,p.y+48,-.72,145*ease((t-590)/90),11,"#150010","#ff2448",a);path([[p.x-45+o,p.y+40],[p.x+45+o,p.y-38]],"#fff0ec",2,a)});
      if(t>620){sigil(p.x,p.y,30,ease((t-620)/150),env(t,620,1080,100),t/300);burst(p,t,620,44,2)}
    }
    function skill(t){
      var tgt=tg[0]||me,side=me.y>H/2?-1:1;veil(.42*env(t,0,D,350));
      sigil(me.x,me.y+40,M.min(120,S*.3),ease(t/600),env(t,0,1700,250),t/900,.45);
      eye(me.x,me.y+40,26,ease((t-250)/250),env(t,250,900),t);behind();
      for(var i=0;i<14*N;i++){var v=(t/1100+i/14)%1;leaf(me.x+M.sin(i*3+v*6)*(30+v*50),me.y+55-v*150,-1.6+M.sin(i+t/300)*.7,22,6,"#0b0008","#d01838",env(t,200,1300)*(1-v))}
      tg.forEach(function(p,n){
        var u=ease((t-550-n*70)/350),a=env(t,550,1400);
        for(var s=-1;s<=1;s+=2){var pts=[];for(var k=0;k<=20*u;k++){var q=k/20,w=M.sin(q*M.PI)*(34*s+10*M.sin(q*12-t/100));pts.push([me.x+(p.x-me.x)*q+w,me.y+(p.y-me.y)*q])}path(pts,"#3a0030",6,a);path(pts,"#ff3355",1.8,a)}
        chain(p.x-90,p.y+70,p.x,p.y,u,a,t);chain(p.x+90,p.y+60,p.x,p.y,u,a,t);
        sigil(p.x,p.y,n?40:62,u,env(t,650,1650,150),-t/400);
        eye(p.x,p.y,n?24:38,ease((t-800)/350),env(t,750,1350,100),t,(t-1100)/150);
        crack(p.x,p.y,75,ease((t-900)/350),env(t,900,1750),n+4);
        ash(p.x,p.y,110,t,env(t,800,1250),true,n);
        for(var j=0;j<10;j++){var an=j*T/10,d=85*(1-ease((t-1050)/220))+10;leaf(p.x+M.cos(an)*d,p.y+M.sin(an)*d,an,34,8,"#100010","#ff2448",env(t,1000,1300,60))}
        burst(p,t,1270+n*60,n?55:80,n*3+1);ring(p.x,p.y,(t-1400)/3.5,"#c01040",2,env(t,1400,1800));
        ash(p.x,p.y,70,t,env(t,1500,2000,250),false,n+8);
      });
    }
    function ult(t){
      var k=t,end=ease((4300-k)/600),ex=W/2,ey=M.max(H*.27,120),R=M.min(S*.3,H*.2),i;
      if(me.y<H*.55)ey=M.min(H*.5,me.y+R);
      veil(.82*ease(k/700)*end);
      for(i=0;i<7;i++){var sx=W*(i+.5)/7;crack(sx,H*(.06+hash(i)*.2),70,ease((k-350-i*60)/600),env(k,350,3900,400)*.8,i+11)}
      ring(me.x,me.y,54,"#ff2448",2,env(k,250,3900));for(i=0;i<3;i++)ring(me.x,me.y+20,60+i*18+M.sin(k/200+i)*5,i%2?"#ff2448":"#000",5,env(k,100,1400)*.8,.35);
      for(i=0;i<22*N;i++){var v=(M.min(k,900)/1400+hash(i))%1;leaf(hash(i*7)*W,H*(1-v*.8),-1.5+hash(i)*.8,20,5,"#0a0006","#c01838",env(k,100,1800)*.9)}
      /* 2: crimson solar eclipse, obsidian wings */
      var ec=env(k,900,4100,550);
      if(ec){glow(ex,ey,R*2.3,"rgba(230,10,50,.75)",ec);
        for(i=0;i<30;i++){var an=i*T/30+k/2600,h=R*(.35+.3*hash(i)+.1*M.sin(k/130+i*3));leaf(ex+M.cos(an)*R*.95,ey+M.sin(an)*R*.95,an+.35+M.sin(k/300+i)*.2,h,R*.09,i%3?"#c00c30":"#14000f","#ff6a3c",ec*.9)}
        g.globalAlpha=ec;g.fillStyle="#050006";g.beginPath();g.arc(ex,ey,R,0,T);g.fill();ring(ex,ey,R,"#ff2448",5,ec);ring(ex,ey,R*1.04,"#ffd0c0",1.5,ec);
        for(i=0;i<5;i++)chain(i%2?W:0,H*(.2+i*.17),ex+(i%2?R:-R),ey+(i-2)*R*.3,ease((k-1200-i*100)/700),ec*(1-ease((k-3700)/350)),k);
      }
      wings(me.x,me.y-12,M.min(S*.34,190),ease((k-1100)/600)*(1+.3*ease((k-2300)/500))*(1-.5*ease((k-3750)/450)),env(k,1100,4200,350),k);
      behind();
      eye(ex,ey,R*.95*(1+.18*ease((k-2900)/200)),ease((k-1350)/600)*ease((4050-k)/350),env(k,1350,4100,300),k,((k-2150)/300)*(1-ease((k-2950)/150)));
      /* 3: judgment */
      var j=env(k,2000,3350,250);
      for(i=0;i<34*N&&j;i++){var u=(k/700+i/34)%1,an3=i*2.4,d=S*.65*(1-u);path([[ex+M.cos(an3)*d,ey+M.sin(an3)*d],[ex+M.cos(an3)*d*.8,ey+M.sin(an3)*d*.8]],i%3?"#ff2448":"#a040c0",2.5,j*u)}
      tg.forEach(function(p,n){
        var s=ease((k-2100-n*90)/350);
        sigil(p.x,p.y,48,s,env(k,2100,3450,120),k/350);eye(p.x,p.y-44,17,s,env(k,2200,3000),k,1);
        chain(p.x+(n%2?70:-70),H,p.x,p.y,s,env(k,2200,3600),k);
        crack(p.x,p.y+35,110,ease((k-2350)/700),env(k,2350,4000,300),n+21);
        if(n){var o=tg[n-1];path([[o.x,o.y],[(o.x+p.x)/2,(o.y+p.y)/2+24],[p.x,p.y]],"#ff2448",2,j)}
      });
      glow(ex,ey,R*.45*ease((k-2600)/400),"#ffb0a0",env(k,2600,3150,120));
      /* 4: the final eclipse (a short held breath, then release) */
      tg.forEach(function(p,n){var b=env(k,3120,3550,90),w=b*(n?.8:1);
        leaf(ex,ey,M.atan2(p.y-ey,p.x-ex),M.hypot(p.x-ex,p.y-ey),50*w,"#12001c","#8a2aa0",b);
        path([[ex,ey],[p.x,p.y]],"#e0103a",18*w,b);path([[ex,ey],[p.x,p.y]],"#fff0ec",5*w,b);
        burst(p,k,3200+n*50,M.min(105,S*.24),n*5+2);burst(p,k,3440+n*50,M.min(70,S*.17),n+9);
      });
      var wv=cl((k-3150)/650);if(wv>0&&wv<1)[-1,1].forEach(function(d){for(var i=0;i<7;i++)leaf(W/2+d*wv*W*.55,ey+i*H*.09,d>0?M.PI-.5+i*.16:.5-i*.16,W*.3*(1-wv*.5),24,"#16001a","#ff2448",1-wv)});
      if(!calm)glow(ex,ey,M.max(W,H)*.6,"#ffd8d0",env(k,3150,3400,110)*.45);
      /* 5: aftermath */
      if(k>3500){var f=env(k,3500,4300,250);ash(W/2,H*.5,W*.5,k,f,false,40);tg.forEach(function(p){flames(p.x,p.y+40,42,k,f)});
        for(i=0;i<10;i++){var q=(k-3500)/1100;leaf(hash(i+2)*W,H*(.2+hash(i)*.4)+q*180,1.2+M.sin(k/200+i),20,6,"#0a0006","#c01838",f)}}
      g.globalAlpha=env(k,2900,4000,200);g.textAlign="center";g.font="700 "+M.max(18,M.min(36,W*.05))+"px serif";g.lineWidth=5;g.strokeStyle="#12000a";g.strokeText("THE FINAL ECLIPSE",W/2,H*.9);g.fillStyle="#fff4f2";g.fillText("THE FINAL ECLIPSE",W/2,H*.9);
    }
    var draw={basic:basic,skill:skill,ult:ult,
      exec:function(t){tg.forEach(function(p){var a=env(t,0,D,120);leaf(p.x-60,p.y-45,.64,150*ease(t/160),12,"#14000e","#ff6a3c",a);sigil(p.x,p.y,34,ease(t/200),a*.8,t/150)})},
      soul:function(t){var a=env(t,0,D,200);tg.forEach(function(p){for(var i=0;i<10;i++){var u=ease(t/650-i*.03);leaf(p.x+(me.x-p.x)*u+M.sin(i*3)*50*(1-u),p.y+(me.y-p.y)*u+M.cos(i*5)*50*(1-u),M.atan2(me.y-p.y,me.x-p.x),20,5,"#c01038","#ffd0c8",a)}});ring(me.x,me.y,20+t/18,"#ff2448",3,a)},
      ash:function(t){var a=env(t,0,D,200);tg.forEach(function(p){glow(p.x,p.y,70,"rgba(120,0,30,.8)",a*(1-t/D));ash(p.x,p.y,75,t*1.6,a,false,5);flames(p.x,p.y+35,50*(1-t/D),t,a)})}};
    var o,oAt=0;
    (function frame(){
      var now=performance.now(),t=now-t0;if(t>=D||!cv.isConnected){stop();return}
      if(GaP2.skip(cv,now)){raf=requestAnimationFrame(frame);return}
      if(now-oAt>250){o=cv.getBoundingClientRect();oAt=now}g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,W,H);g.save();g.translate(-o.left,-o.top);g.lineCap="round";draw[kind](calm&&kind==="ult"?t:t);g.restore();raf=requestAnimationFrame(frame);
    })();
  }
  var AURA='<svg class="rn-aura" viewBox="0 0 100 150" preserveAspectRatio="none" aria-hidden="true"><circle cx="50" cy="42" r="30" fill="#07000a" stroke="#d01238" stroke-width="2"/><path class="v" d="M4 120C30 100 12 70 26 44S20 14 34 4M96 112C70 92 90 70 74 48S82 20 66 6" fill="none" stroke="#ff2448"/><g fill="#12000e" stroke="#c0102e"><path class="f" d="M2 150Q-2 118 14 98Q10 126 24 150Z"/><path class="f" style="--d:-.8s" d="M20 150Q22 128 36 118Q32 136 44 150Z"/><path class="f" style="--d:-.4s" d="M58 150Q72 134 66 116Q84 132 80 150Z"/><path class="f" style="--d:-1.2s" d="M78 150Q92 126 88 96Q104 120 98 150Z"/><path class="p" d="M14 120q10-8 7-20q-10 9-7 20"/><path class="p" style="--d:-2s" d="M84 110q-9-8-6-19q10 8 6 19"/></g><g fill="#ff3b55"><circle class="p" style="--d:-1s" cx="30" cy="132" r="1.6"/><circle class="p" style="--d:-2.6s" cx="70" cy="126" r="1.4"/><circle class="p" style="--d:-3.4s" cx="52" cy="140" r="1.8"/></g><g class="e"><path d="M32 22Q50 8 68 22Q50 36 32 22Z" fill="#14000c" stroke="#ff2448"/><circle cx="50" cy="22" r="6" fill="#e0103a"/><path d="M50 16Q53 22 50 28Q47 22 50 16" fill="#000"/></g></svg>';
  function aura(card,on,ready){
    var a=card.rnA;if(!on){if(a){a.remove();card.rnA=null}return}
    if(!a||!a.isConnected){var d=document.createElement("div");d.innerHTML=AURA;a=card.rnA=d.firstChild;card.insertBefore(a,card.firstChild)}
    a.classList.toggle("ready",!!ready);
  }
  root.GA_RonovaVFX={play:play,aura:aura,stopAll:stopAll};
})(window);
