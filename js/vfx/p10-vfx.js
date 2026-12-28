
/* Phase 10: presentation-only layers for Aha, Sparxie, Yaoguang. Drawn on their existing canvases and loops. */
window.P10=(function(){
var T=Math.PI*2,x,low,W,H;
function cl(v){return v<0?0:v>1?1:v}
function sg(p,a,b){return cl((p-a)/(b-a))}
function env(p,a,b){return sg(p,a,a+.08)*(1-sg(p,b-.08,b))}
function N(n){return low?Math.ceil(n/2):n}
function rn(i){var v=Math.sin(i*91.7+3)*9301.7;return v-Math.floor(v)}
function al(a){x.globalAlpha=cl(a)}
function path(v,c,l,a,fill){if(a<=0)return;al(a);x.beginPath();v.forEach(function(q,i){x[i?'lineTo':'moveTo'](q[0],q[1])});if(fill){x.fillStyle=c;x.fill()}else{x.strokeStyle=c;x.lineWidth=l;x.stroke()}}
function ng(X,Y,r,n,rot,c,l,a,fill,sy){var v=[];for(var i=0;i<=n;i++){var q=rot+i*T/n;v.push([X+Math.cos(q)*r,Y+Math.sin(q)*r*(sy||1)])}path(v,c,l,a,fill)}
function txt(t,X,Y,s,c,a,rot){if(a<=0)return;al(a);x.save();x.translate(X,Y);x.rotate(rot||0);x.font='900 '+Math.round(s)+'px serif';x.textAlign='center';x.textBaseline='middle';x.fillStyle=c;x.fillText(t,0,0);x.restore()}
/* ---- Aha: theatre ---- */
/* kind: 0 laugh, 1 weep, 2 wink, 3 shock */
function face(X,Y,r,kind,a,rot){if(a<=0||r<=1)return;x.save();x.translate(X,Y);x.rotate(rot||0);
 var c=['#ffd66b','#4be8ff','#ff4fc3','#ff3b55'][kind];ng(0,0,r,7,-1.57,'#1a0526',0,a*.85,true,1.15);ng(0,0,r,7,-1.57,c,2.5,a,false,1.15);
 [-1,1].forEach(function(d){var ex=d*r*.38,ey=-r*.2;if(kind===3)ng(ex,ey,r*.16,8,0,c,2,a);else if(kind===2&&d>0)path([[ex-r*.2,ey],[ex+r*.2,ey]],c,3,a);else path([[ex-r*.22,ey+(kind===1?-d:d)*r*.08],[ex,ey-r*.14],[ex+r*.22,ey-(kind===1?-d:d)*r*.08]],c,3,a)});
 if(kind===3)ng(0,r*.45,r*.22,8,0,c,2.5,a);else{var m=kind===1?-1:1;path([[-r*.5,r*.35],[-r*.2,r*(.35+.3*m)],[r*.2,r*(.35+.3*m)],[r*.5,r*.35]],c,3,a)}x.restore()}
function curtains(a,open){if(a<=0)return;var op=x.globalCompositeOperation;x.globalCompositeOperation='source-over';[0,1].forEach(function(side){var d=side?-1:1,e=side?W:0,wd=W*(.04+.12*(1-open));
 for(var k=0;k<3;k++){var v=[[e,0]];for(var j=0;j<=8;j++)v.push([e+d*(wd*(1-k*.25)+Math.sin(j*1.3+k)*8*(1+open)),H*j/8]);v.push([e,H]);path(v,['#4a0618','#7d0a2c','#c0143c'][k],0,a*.5,true)}});x.globalCompositeOperation=op}
function shatter(e,p,seed){if(p<=0||p>=1)return;for(var i=0;i<N(12);i++){var q=rn(i+seed)*T,d=e.r*(.3+p*2),X=e.x+Math.cos(q)*d,Y=e.y+Math.sin(q)*d+p*p*e.r,s=e.r*.22*(1-p),g=p*9+i;
 path([[X+Math.cos(g)*s,Y+Math.sin(g)*s],[X+Math.cos(g+2.2)*s,Y+Math.sin(g+2.2)*s],[X+Math.cos(g+4)*s*.6,Y+Math.sin(g+4)*s*.6]],['#ffd66b','#9b4dff','#fff8e0'][i%3],0,1-p,true)}
 for(i=0;i<3;i++)txt('HA',e.x+(i-1)*e.r*.9,e.y-e.r*(.7+p)-i%2*14,14+i*3,i%2?'#ff4fc3':'#ffd66b',1-p,(i-1)*.35)}
function warp(X,Y,r,p,a){for(var k=0;k<N(4);k++){var v=[];for(var i=0;i<=36;i++){var q=i*T/36,d=r*(1+k*.32)+Math.sin(q*5+p*20+k*2)*r*.07;v.push([X+Math.cos(q)*d,Y+Math.sin(q)*d*.55])}path(v,k%2?'#c0143c':'#9b4dff',2,a*(1-k*.18))}}
var aha={
basic:function(p,s,t){t.forEach(function(e,n){shatter(e,sg(p,.65,1),n*7)})},
skill:function(p,s,t){var a=env(p,.04,.72),R=s.r*2.3;
 var arch=[];for(var i=0;i<=20;i++){var q=Math.PI+i*Math.PI/20;arch.push([s.x+Math.cos(q)*R*(1+.08*Math.sin(i*2+p*18)),s.y+Math.sin(q)*R*1.15])}path(arch,'#c0143c',9,a);path(arch,'#ffd66b',2,a);
 for(i=0;i<4;i++){var b=sg(p,.12+i*.09,.22+i*.09),q2=Math.PI*(1.16+i*.227);face(s.x+Math.cos(q2)*R,s.y+Math.sin(q2)*R*1.15,s.r*.34*(1.5-.5*b),i,b*a,Math.sin(p*16+i)*.2)}
 t.forEach(function(e,n){shatter(e,sg(p,.83,1),n*5)})},
ult:function(p,s,t){var cx=W/2,cy=H*.3,R=Math.min(W,H)*.2,a=env(p,.06,.9);curtains(env(p,.02,.98),sg(p,.04,.22)-sg(p,.88,.98));
 warp(cx,cy,R*1.5,p,env(p,.2,.82));
 var S=['♠','♥','♦','♣','★','☽'];[1.55,2.15].forEach(function(k,ring){for(var i=0;i<N(12);i++){var q=i*T/N(12)+p*(ring?-5:7);txt(S[(i+ring*3)%6],cx+Math.cos(q)*R*k,cy+Math.sin(q)*R*k*.5,R*.17,ring?'#ff4fc3':'#ffd66b',a*sg(p,.14+ring*.07,.26+ring*.07),q)}});
 for(var i=0;i<4;i++){var f=sg(p,.14+i*.06,.22+i*.06);face(cx+(i-1.5)*R*1.15,cy+R*1.5+Math.sin(p*22+i)*5,R*.25*f,i,env(p,.14+i*.06,.62),(i-1.5)*.12)}
 for(i=0;i<5;i++){var z=sg(p,.6+i*.045,.72+i*.045);if(z>0&&z<1){var X=cx+(i-2)*W*.17,Y=cy+(i%2)*R;ng(X,Y,R*z*1.4,8,z*3,['#ffd66b','#ff4fc3','#9b4dff'][i%3],6*(1-z),1-z)}}
 var br=sg(p,.86,1);if(br>0&&br<1){[-1,1].forEach(function(d){face(cx+d*br*R*1.6,cy+br*br*R*2,R*.55*(1-br*.5),d<0?0:1,1-br,d*br*2)});
  for(i=0;i<N(46);i++){var X2=rn(i)*W+Math.sin(br*9+i)*18,Y2=rn(i+60)*H*.4+br*H*.45,g=br*14+i;path([[X2,Y2],[X2+Math.cos(g)*9,Y2+Math.sin(g)*9]],['#ffd66b','#ff4fc3','#9b4dff','#4be8ff'][i%4],4,1-br)}}
 t.forEach(function(e,n){shatter(e,sg(p,.74,.94),n*11)})}};
/* ---- Sparxie: livestream concert ---- */
var SC=['#ff3f8e','#35e0ff','#ffd34d','#ff6a1f','#a855f7'];
function heart(X,Y,r,c,a,fill){if(a<=0||r<=0)return;al(a);x.beginPath();x.moveTo(X,Y+r);x.bezierCurveTo(X-r*1.8,Y-r*.2,X-r*.7,Y-r*1.4,X,Y-r*.4);x.bezierCurveTo(X+r*.7,Y-r*1.4,X+r*1.8,Y-r*.2,X,Y+r);if(fill){x.fillStyle=c;x.fill()}else{x.strokeStyle=c;x.lineWidth=3;x.stroke()}}
function panel(X,Y,w,c,a,p,i){if(a<=0)return;var h=w*.66,l=X-w/2,t=Y-h/2;al(a*.6);x.fillStyle='#1a0620';x.fillRect(l,t,w,h);al(a);x.strokeStyle=c;x.lineWidth=2;x.strokeRect(l,t,w,h);
 ng(l+8,t+8,3,8,0,'#ff2d2d',0,a*(.6+.4*Math.sin(p*30+i)),true);path([[l+15,t+8],[l+w*.5,t+8]],c,2,a);
 for(var r=0;r<3;r++){var y=t+h*(.4+r*.2),k=rn(i*3+r+Math.floor(p*9));ng(l+9,y,3,6,0,SC[(r+i)%5],0,a,true);path([[l+17,y],[l+17+(w-26)*(.35+k*.65),y]],'#fff6e8',2,a*.8)}}
function eq(X,Y,w,p,a){var n=N(20),b=w/n;for(var i=0;i<n;i++){var h=(8+34*Math.abs(Math.sin(p*38+i*.9)))*(.5+rn(i));path([[X-w/2+i*b+b/2,Y],[X-w/2+i*b+b/2,Y-h]],SC[i%5],b*.55,a)}}
function trailIcons(s,e,p){if(p<=0||p>=1)return;for(var i=0;i<N(9);i++){var k=cl(p*1.25-i*.05);if(!k||k>=1)continue;var X=s.x+(e.x-s.x)*k,Y=s.y+(e.y-s.y)*k-Math.sin(k*Math.PI)*70+Math.sin(k*14+i)*9,a=1-i/11;
 if(!i){heart(X,Y,15,'#ff3f8e',1,true);ng(X+1,Y-1,6,3,0,'#fff6e8',0,1,true)}else if(i%2)heart(X,Y,6,SC[i%5],a,true);else ng(X,Y,6,3,0,SC[i%5],2,a)}}
function pop(e,p){if(p<=0||p>=1)return;heart(e.x,e.y,e.r*(.3+p),'#ff3f8e',1-p);ng(e.x,e.y,e.r*(.4+p*1.4),10,p*2,'#35e0ff',5*(1-p),1-p);
 for(var i=0;i<N(8);i++){var q=i*T/8,d=e.r*p*1.9;heart(e.x+Math.cos(q)*d,e.y+Math.sin(q)*d+p*p*20,5*(1-p)+2,SC[i%5],1-p,true)}}
var spx={
basic:function(p,s,t){t.forEach(function(e){trailIcons(s,e,sg(p,.2,.72));pop(e,sg(p,.68,1))})},
bloom:function(p,s,t){var w=Math.max(54,s.r*1.5);[[-1.9,-1],[1.9,-1],[-2.2,.45],[2.2,.45]].forEach(function(o,i){var f=sg(p,.06+i*.06,.18+i*.06),m=sg(p,.5+i*.03,.66+i*.03),e=t[i%t.length];
  panel(s.x+o[0]*s.r*f*(1-m)+(e.x-s.x)*m,s.y+o[1]*s.r*f*(1-m)+(e.y-s.y)*m,w*(1-m*.7),SC[i],f*(1-sg(p,.62,.72)),p,i)});
 eq(s.x,s.b,s.r*3,p,env(p,.05,.6));t.forEach(function(e){pop(e,sg(p,.74,1))})},
ult:function(p,s,t){var a=env(p,.05,.9);
 [0,.33,.67,1].forEach(function(k,i){var X=W*k+Math.sin(p*14+i*2)*W*.08;path([[X,0],[s.x-s.r*1.2,s.b],[s.x+s.r*1.2,s.b]],SC[i],0,.13*a,true)});
 var w=Math.min(130,W*.24);[[.16,.2],[.84,.2],[.14,.52],[.86,.52]].forEach(function(o,i){var f=sg(p,.1+i*.05,.2+i*.05);panel(W*o[0],H*o[1]+Math.sin(p*18+i)*6,w*f,SC[i],f*env(p,.1,.82),p,i)});
 eq(W/2,H*.72,W*.8,p,.55*env(p,.2,.82));
 for(var b=0;b<6;b++){var z=sg(p,.34+b*.07,.46+b*.07);if(z>0&&z<1)heart(s.x,s.y,s.r*(1+z*4),SC[b%5],1-z)}
 for(var i=0;i<N(18);i++){var k=(p*2.2+rn(i))%1;heart(W*(.06+.88*rn(i+30))+Math.sin(k*8+i)*10,H*(.8-k*.6),4+rn(i)*6,SC[i%5],(1-k)*env(p,.25,.85),true)}
 var fin=sg(p,.86,1);if(fin>0&&fin<1){heart(W/2,H*.36,Math.min(W,H)*(.04+fin*.3),'#ff3f8e',1-fin);heart(W/2,H*.36,Math.min(W,H)*(.02+fin*.2),'#35e0ff',1-fin)}}};
/* ---- Yaoguang: divination and stars ---- */
var TG=['☰','☱','☲','☳','☷','☶','☵','☴'],DIP=[[-1,-.3],[-.66,-.42],[-.36,-.3],[-.04,-.14],[.02,.24],[.56,.32],[.66,-.1]];
function bagua(X,Y,r,rot,a,sy){if(a<=0)return;ng(X,Y,r*1.18,8,rot,'#f3d27a',1.5,a,false,sy);ng(X,Y,r*.72,8,-rot,'#43e6c0',1,a,false,sy);for(var i=0;i<8;i++){var q=rot+i*T/8;txt(TG[i],X+Math.cos(q)*r*.94,Y+Math.sin(q)*r*.94*(sy||1),Math.max(10,r*.24),'#fffaf0',a,sy&&sy<1?0:q+1.57)}}
function charm(X,Y,s,rot,a){if(a<=0)return;x.save();x.translate(X,Y);x.rotate(rot);al(a*.9);x.fillStyle='#f3d27a';x.fillRect(-s*.3,-s*.6,s*.6,s*1.2);x.strokeStyle='#a8281c';x.lineWidth=1.5;x.strokeRect(-s*.22,-s*.5,s*.44,s);txt('☲',0,-s*.18,s*.38,'#a8281c',a);path([[0,0],[-s*.12,s*.14],[s*.12,s*.24],[0,s*.42]],'#a8281c',1.5,a);x.restore()}
function dipper(X,Y,R,p,a){var v=DIP.map(function(d){return[X+d[0]*R,Y+d[1]*R]}),n=Math.floor(cl(p)*7);path(v.slice(0,n),'#8fd8ff',1.5,a*.8);v.slice(0,n).forEach(function(q,i){ng(q[0],q[1],7+i%2*2,4,p*4,'#fffaf0',0,a,true)})}
function link(A,B,p,a){if(p<=0||a<=0)return;var v=[];for(var i=0;i<=16;i++){var k=i/16*p;v.push([A.x+(B.x-A.x)*k,A.y+(B.y-A.y)*k-Math.sin(k*Math.PI)*55])}path(v,'#43e6c0',4,a*.3);path(v,'#fffaf0',1,a);v.forEach(function(q,i){if(i%4===2)ng(q[0],q[1],4,4,0,'#ffd978',0,a,true)})}
var yg={
basic:function(p,A,T2){var a=1-sg(p,.45,.6);for(var i=0;i<3;i++){var q=i*T/3+p*14;charm(A.x+Math.cos(q)*44,A.y+Math.sin(q)*30,24,Math.sin(q)*.3,a*sg(p,0,.15))}
 T2.forEach(function(B){var z=sg(p,.52,1);if(z>0&&z<1)bagua(B.x,B.y,26+z*30,z*2,1-z)})},
skill:function(p,A,T2){var R=Math.min(W,H)*.14;bagua(A.x,A.y+A.h*.3,R,p*3,env(p,.02,.9),.42);
 T2.forEach(function(B,i){var d=.3+i*.07,a=1-sg(p,.82,1);link(A,B,sg(p,d,d+.2),a);bagua(B.x,B.y,Math.max(22,B.w*.3)*sg(p,d+.18,d+.3),-p*4,a*sg(p,d+.18,d+.3))})},
boon:function(p,A,T2){T2.forEach(function(B){link(A,B,sg(p,0,.6),1-sg(p,.75,1));charm(B.x,B.y-B.h*.3-p*14,28,0,env(p,.35,1))})},
ult:function(p,A,T2){var cx=W/2,cy=H*.34,R=Math.min(W,H)*.3;bagua(cx,cy,R*sg(p,.06,.25),p*2.4,env(p,.06,.88));bagua(cx,cy,R*.55*sg(p,.14,.34),-p*5,env(p,.14,.84));
 dipper(cx,cy-R*.15,R*1.15,sg(p,.2,.55),env(p,.2,.82));
 for(var i=0;i<N(8);i++){var q=i*T/N(8)+p*4,d=R*(1.6-1.4*sg(p,.4,.64));charm(cx+Math.cos(q)*d,cy+Math.sin(q)*d,28,q+1.57,env(p,.22,.66))}
 var f=sg(p,.64,.72),o=1-sg(p,.76,.88);if(f>0&&o>0)(T2.length?T2:[{x:cx,y:H*.6,w:120}]).forEach(function(B){var w=Math.max(24,B.w*.3),y=B.y*f;[[w,'#43e6c0',.22],[w*.5,'#ffd978',.4],[w*.15,'#fffaf0',.9]].forEach(function(L){path([[B.x,0],[B.x,y]],L[1],L[0]*o,L[2]*o)});bagua(B.x,B.y,w*(1+sg(p,.72,.86)),p*5,o*f,.45)});
 var z=sg(p,.82,1);if(z>0&&z<1)for(i=0;i<N(28);i++){var X=rn(i)*W,Y=rn(i+40)*H*.7-z*(30+rn(i)*50);if(i%3)ng(X,Y,3+rn(i+2)*4,4,0,'#ffd978',0,1-z,true);else txt(TG[i%8],X,Y,16,'#43e6c0',1-z,z*2)}}};
function run(set,k,ctx,p,a,b,lo,w,h){var f=set[k];if(!f||!b.length&&set!==yg)return;x=ctx;low=lo;W=w;H=h;ctx.save();try{ctx.globalCompositeOperation='lighter';ctx.lineCap='round';f(p,a,b)}catch(e){console.warn('[P10]',e)}ctx.restore()}
/* state marks: rebuilt from synced metadata on every card render, so they vanish with the state */
function mark(ch,card){var m=ch.metadata,on=ch.alive!==false&&!ch.defeated,list=[[m.ygRP>0,'rp','☰'],[m.ygWW>0,'ww','☵'],[!!m.ahaCB,'cb','🎭']].filter(function(v){return on&&v[0]});
 var box=card.p10M,key=list.map(function(v){return v[1]}).join();if(box&&box.isConnected&&box.dataset.k===key)return;if(box)box.remove();card.p10M=null;if(!key)return;
 box=card.p10M=document.createElement('span');box.className='p10-marks';box.dataset.k=key;box.setAttribute('aria-hidden','true');list.forEach(function(v){var i=document.createElement('i');i.className='p10-'+v[1];i.textContent=v[2];box.appendChild(i)});card.appendChild(box)}
return{mark:mark,a:function(k,c,p,s,t,lo,w,h){run(aha,k,c,p,s,t,lo,w,h)},s:function(k,c,p,s,t,lo,w,h){run(spx,k,c,p,s,t,lo,w,h)},y:function(k,c,p,A,t,w,h){run(yg,k,c,p,A,t,w<700,w,h)},_k:{aha:aha,spx:spx,yg:yg}};
})();
