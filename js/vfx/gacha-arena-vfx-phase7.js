
/* Phase 7: Kafka / Aventurine / Furina / Hysilens - chỉ thêm lớp hình ảnh */
(function(W,D){var cv,g,L=[],raf=0,T=Math.PI*2;
var G=W.GachaArena,V=G&&G.CombatVFX;if(!V)return;
function lv(){var l=V.Settings.get();return l==="off"||matchMedia("(prefers-reduced-motion:reduce)").matches?0:(l!=="full"||innerWidth<640)?.5:1}
function box(){return D.getElementById("gaBattle")}
function stop(){cancelAnimationFrame(raf);raf=0;L=[];if(cv)cv.remove()}
function add(ms,f){var q=lv(),b=box();if(!q||!b||L.length>24)return;
 if(!cv){cv=D.createElement("canvas");cv.style.cssText="position:fixed;left:0;top:0;width:100vw;height:100dvh;pointer-events:none;z-index:30";g=cv.getContext("2d")}
 if(cv.parentNode!==b)b.appendChild(cv);L.push({s:performance.now(),d:ms,f:f,q:q});if(!raf)raf=requestAnimationFrame(tick)}
function tick(n){if(!cv.isConnected)return stop();if(cv.width!==innerWidth||cv.height!==innerHeight){cv.width=innerWidth;cv.height=innerHeight}g.clearRect(0,0,cv.width,cv.height);
 L=L.filter(function(e){var p=(n-e.s)/e.d;if(p>=1)return false;g.save();g.globalAlpha=Math.min(1,(1-p)*3);e.f(Math.max(0,p),e.q);g.restore();return true});
 if(L.length)raf=requestAnimationFrame(tick);else stop()}
function path(a,c,w,fill){g.beginPath();a.forEach(function(v,i){g[i?"lineTo":"moveTo"](v[0],v[1])});if(fill){g.closePath();g.fillStyle=fill;g.fill()}if(c){g.strokeStyle=c;g.lineWidth=w;g.stroke()}}
function ngon(x,y,r,n,rot,c,w,fill){var a=[];for(var i=0;i<=n;i++)a.push([x+Math.cos(rot+i*T/n)*r,y+Math.sin(rot+i*T/n)*r]);path(a,c,w,fill)}
function dim(c){g.fillStyle=c;g.fillRect(0,0,cv.width,cv.height)}
/* Kafka: tơ điều khiển + mạng nhện điện */
function threads(a,t,p){for(var i=-1;i<2;i++){g.beginPath();g.moveTo(a.x,a.y);var k=Math.min(1,p*2.5);g.quadraticCurveTo((a.x+t.x)/2,(a.y+t.y)/2+i*80,a.x+(t.x-a.x)*k,a.y+(t.y-a.y)*k);g.strokeStyle=i?"#b26bff":"#c21f5b";g.lineWidth=1.5;g.stroke()}}
function web(t,p,r){for(var i=0;i<6;i++){var an=i*T/6+.3,R=r*(.4+p);path([[t.x,t.y],[t.x+Math.cos(an+.2)*R*.5,t.y+Math.sin(an+.2)*R*.5],[t.x+Math.cos(an)*R,t.y+Math.sin(an)*R]],"#d9a6ff",2)}ngon(t.x,t.y,r*p,6,.3,"#ff5fae",1.5)}
/* Aventurine: chip casino, khiên pha lê, xúc xắc */
function chip(x,y,r,rot){g.save();g.translate(x,y);g.scale(Math.max(.25,Math.abs(Math.cos(rot))),1);ngon(0,0,r,20,0,"#fff8dc",2,"#c9962a");for(var i=0;i<6;i++)path([[Math.cos(i*T/6)*r*.65,Math.sin(i*T/6)*r*.65],[Math.cos(i*T/6)*r,Math.sin(i*T/6)*r]],"#3fe0c0",4);ngon(0,0,r*.4,4,0,"#2a0d4a",2,"#0e5a4e");g.restore()}
function shield(t,p){var k=1-Math.pow(1-Math.min(1,p*2),3);[46,34].forEach(function(r,j){ngon(t.x,t.y,r,6,j?0:T/12,j?"#f0c24b":"#3fe0c0",2,j?null:"rgba(63,224,192,.12)")});for(var i=0;i<6;i++){var an=i*T/6,d=46+90*(1-k);ngon(t.x+Math.cos(an)*d,t.y+Math.sin(an)*d,7,4,an,"#fff",1,"#3fe0c0")}}
function die(x,y,s,rot){g.save();g.translate(x,y);g.rotate(rot);ngon(0,0,s,4,T/8,"#f0c24b",4,"#2a0d4a");[[-1,-1],[1,1],[0,0],[1,-1],[-1,1]].forEach(function(v){ngon(v[0]*s*.3,v[1]*s*.3,s*.09,10,0,null,0,"#fff8dc")});g.restore()}
/* Furina: sân khấu nước */
function bubbles(t,p,n){for(var i=0;i<n;i++)ngon(t.x+Math.sin(i*9)*50,t.y+30-p*(60+i*9),3+i%4,12,0,"#a8e6ff",1.5)}
function stage(m,p,q){dim("rgba(2,16,44,"+.38*Math.min(1,p*6)*(1-p*p)+")");var o=Math.min(1,p*4);[-1,1].forEach(function(d){path([[m.x+d*160,0],[m.x+d*15,m.y+45],[m.x+d*80,m.y+45]],null,0,"rgba(255,232,170,.13)")});
 for(var i=0;i<3;i++){g.beginPath();g.ellipse(m.x,m.y+40,(40+i*34)*o,(11+i*9)*o,0,0,T);g.strokeStyle=i%2?"#f6e2a0":"#4fa8ff";g.lineWidth=2.5;g.stroke()}
 bubbles(m,p,q<1?8:18);if(p>.55){var k=(p-.55)/.45;ngon(m.x,m.y,k*Math.max(cv.width,cv.height)*.6,48,0,"#a8e6ff",8*(1-k)+1)}}
/* Hysilens: biển sâu + kiếm khí */
function blade(t,p,s){var k=Math.min(1,p*2.2);g.save();g.translate(t.x,t.y);g.rotate(-.5);[["#8a6bff",14],["#8ff7ff",6],["#fff",2]].forEach(function(c){g.beginPath();g.arc(0,s*.6,s,-2.5,-2.5+1.9*k);g.strokeStyle=c[0];g.lineWidth=c[1]*(1-p*.7);g.stroke()});g.restore()}
function abyss(ts,p,q){dim("rgba(3,6,35,"+.5*(1-p)+")");var w=cv.width,h=cv.height;for(var i=0;i<(q<1?3:6);i++)path([[w*i/5,0],[w*i/5+30,0],[w*i/5-70,h],[w*i/5-160,h]],null,0,"rgba(143,247,255,.05)");
 for(var j=0;j<3;j++){var a=[];for(var x=0;x<=w;x+=24)a.push([x,h*(1.1-Math.min(1,p*1.6)*.55)+j*28+Math.sin(x/55+p*14+j*2)*18]);path(a,["#8a6bff","#2b4fd0","#8ff7ff"][j],4-j)}
 if(p>.45)ts.forEach(function(t){blade(t,(p-.45)/.55,110)})}
/* toạ độ: đổi từ layer của stage sang viewport */
function cards(sel){var b=box();return b?[].slice.call(b.querySelectorAll(sel)):[]}
function vp(E,o){var n=cards(".ga-card")[0];if(!n||!o)return null;var m=E.s.measure(n),r=n.getBoundingClientRect();return{x:o.cx+r.left-m.x,y:o.cy+r.top-m.y}}
function mid(n){var r=n.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2}}
function team(id,foe){var n=cards('.ga-card[data-c="'+id+'"]')[0],t=n&&n.closest(".ga-team");if(!t)return{me:null,list:[]};var all=cards(".ga-card:not(.dead)");return{me:mid(n),list:all.filter(function(c){return foe?c.closest(".ga-team")!==t:c.closest(".ga-team")===t}).map(mid)}}
function wrap(k,id,extra){var old=V.Fx[k][id];if(!old)return;V.Fx[k][id]=function(){var r=old.apply(this,arguments);try{extra.apply(null,arguments)}catch(e){}return r}}
wrap("trail","kafka",function(E,P,a,t){var m=vp(E,a),n=vp(E,t);if(m&&n)add(520,function(p){threads(m,n,p)})});
wrap("impact","kafka",function(E,P,t){var n=vp(E,t);if(n)add(600,function(p){web(n,p,55)})});
wrap("ult","kafka",function(E,P,a,ts){var m=vp(E,a),l=ts.map(function(t){return vp(E,t)}).filter(Boolean);if(m)add(1600,function(p){l.forEach(function(n){threads(m,n,p);if(p>.35)web(n,(p-.35)/.65,100)});ngon(m.x,m.y,60*(1-p)+20,6,p*9,"#c21f5b",3)})});
wrap("trail","aventurine",function(E,P,a,t){var m=vp(E,a),n=vp(E,t);if(m&&n)add(420,function(p){chip(m.x+(n.x-m.x)*p,m.y+(n.y-m.y)*p-Math.sin(p*3.14)*50,15,p*18)})});
wrap("impact","aventurine",function(E,P,t){var n=vp(E,t);if(n)add(500,function(p){for(var i=0;i<5;i++)chip(n.x+Math.cos(i*1.26)*p*60,n.y+Math.sin(i*1.26)*p*60+p*p*35,8*(1-p*.5),p*12+i)})});
wrap("cast","aventurine",function(E,P,a,o){if(o&&o.cat==="skill"){var l=team("hsr.aventurine").list;add(1100,function(p){l.forEach(function(t){shield(t,p)})})}});
wrap("ult","aventurine",function(E,P,a,ts){var l=ts.map(function(t){return vp(E,t)}).filter(Boolean);add(1300,function(p){l.forEach(function(n){var k=Math.min(1,p/.5);if(p<.5)die(n.x,n.y-150*(1-k*k),32,p*16);else{die(n.x,n.y,32,0);for(var i=0;i<8;i++)ngon(n.x+Math.cos(i*.785)*(p-.5)*190,n.y+Math.sin(i*.785)*(p-.5)*190,8,4,i,"#fff",1,i%2?"#f0c24b":"#3fe0c0")}})})});
var F=W.GA_FurinaVFX;if(F)W.GA_FurinaVFX=Object.freeze({play:function(o){var r=F.play(o);try{var t=team("genshin.furina",o.skillId!=="furina.skill"),m=t.me,k=o.skillId;if(m){if(k==="furina.ult")add(3000,function(p,q){stage(m,p,q)});else add(900,function(p){t.list.slice(0,k==="furina.skill"?4:1).forEach(function(n){bubbles(n,p,7);ngon(n.x,n.y,15+p*40,24,0,"#4fa8ff",3*(1-p))})})}}catch(e){}return r}});
wrap("impact","hysilens",function(E,P,t){var n=vp(E,t);if(n)add(550,function(p){blade(n,p,52);bubbles(n,p,5)})});
W.GA_P7={clear:stop,hy:function(E,cat,A,rs){var l=rs.map(function(t){return vp(E,t)}).filter(Boolean),m=vp(E,A);if(cat==="ultimate"||cat==="ult")add(2200,function(p,q){abyss(l,p,q)});else if(cat==="skill"&&m)add(900,function(p){for(var i=0;i<3;i++)ngon(m.x,m.y,30+i*14+p*20,40,0,i%2?"#8a6bff":"#8ff7ff",2);l.forEach(function(t){blade(t,p,75)})})}};
})(window,document);
