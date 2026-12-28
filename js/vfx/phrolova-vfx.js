
/* Phrolova VFX — "Havoc orchestra": original designs, presentation only (reads the combat log, never writes battle state). */
(function(){"use strict";
var D=document,W=window,T=Math.PI*2,CRIM="#d8143f",WINE="#7a0b2e",VIO="#9b4dff",DEEP="#2b0a4a",INK="#07010d",SIL="#f4eefc",PINK="#ff9ec4";
var st=D.createElement("style");st.textContent=
"#gaBattle>.ph-layer{position:absolute;inset:0;width:100%;height:100%;z-index:29;pointer-events:none}"+
".ph-mel{position:absolute;left:4px;right:4px;bottom:2px;height:4px;z-index:6;pointer-events:none;background:#12001ccc;border-radius:3px;overflow:hidden}"+
".ph-mel i{display:block;height:100%;background:linear-gradient(90deg,#7a0b2e,#d8143f,#9b4dff,#f4eefc);transition:width .45s cubic-bezier(.2,.8,.2,1) .45s}"+
".ph-amb,.ph-sum{position:absolute;pointer-events:none;overflow:visible}.ph-amb{inset:0;width:100%;height:100%;z-index:4}.ph-sum{right:-7px;top:-20px;width:34px;height:44px;z-index:7}"+
".ph-amb .rb{fill:none;stroke-width:1.2;stroke-dasharray:22 120;animation:phDash 5.5s linear infinite;vector-effect:non-scaling-stroke}"+
".ph-amb .sv{fill:none;stroke:#f4eefc;stroke-width:.7;opacity:0;stroke-dasharray:14 4;vector-effect:non-scaling-stroke;transition:opacity .4s}"+
".ph-n{position:absolute;font:13px/1 serif;color:#ff9ec4;text-shadow:0 0 6px #d8143f;opacity:0;animation:phNote 4.8s ease-in-out infinite}"+
".ph-s{position:absolute;width:4px;height:11px;background:linear-gradient(#f4eefc,#9b4dff 45%,#2b0a4a);clip-path:polygon(50% 0,100% 38%,62% 100%,0 55%);opacity:.55;animation:phFloat 3.6s ease-in-out infinite alternate}"+
".ph-t1{filter:drop-shadow(0 0 2px #d8143f)}.ph-t1 .rb{stroke-width:1.8}.ph-t2{filter:drop-shadow(0 0 4px #9b4dff)}.ph-t2 .rb{animation-duration:2.6s;stroke-width:2}.ph-t2 .sv{opacity:.8;animation:phDash 3s linear infinite}.ph-t2 .ph-s{opacity:1;animation-duration:1.5s}"+
".ph-sum svg{width:100%;height:100%;overflow:visible;animation:phFloat 2.4s ease-in-out infinite alternate;filter:drop-shadow(0 0 3px #9b4dff)}.ph-sum .cr{opacity:0;transition:opacity .3s}.ph-sum.ma svg{filter:drop-shadow(0 0 3px #ff9ec4) drop-shadow(0 0 7px #d8143f)}.ph-sum.ma .cr{opacity:1}"+
"@keyframes phDash{to{stroke-dashoffset:-142}}@keyframes phNote{0%,55%{opacity:0;transform:translate(0,4px) rotate(-8deg)}70%{opacity:.95}100%{opacity:0;transform:translate(4px,-16px) rotate(12deg)}}@keyframes phFloat{from{transform:translateY(2px) rotate(-5deg)}to{transform:translateY(-3px) rotate(6deg)}}"+
"@media(prefers-reduced-motion:reduce){.ph-amb .rb,.ph-amb .sv,.ph-n,.ph-s,.ph-sum svg{animation:none!important}.ph-n{opacity:.7}}";
D.head.appendChild(st);

/* ---------- math + drawing primitives ---------- */
function cl(v){return v<0?0:v>1?1:v}
function seg(t,a,b){return cl((t-a)/(b-a))}
function out(v){v=cl(v);return 1-Math.pow(1-v,3)}
function inn(v){v=cl(v);return v*v*v}
function io(v){v=cl(v);return v<.5?4*v*v*v:1-Math.pow(-2*v+2,3)/2}
function back(v){v=cl(v);var c=1.7;return 1+(c+1)*Math.pow(v-1,3)+c*Math.pow(v-1,2)}
function env(t,a,b,i,o){return cl(Math.min((t-a)/(i||.15),(b-t)/(o||.25)))}
function rnd(n){var s=Math.sin(n*127.1+311.7)*43758.5453;return s-Math.floor(s)}
function mix(a,b,u){return{x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u}}
function bez(a,b,c,d,u){var v=1-u;return{x:v*v*v*a.x+3*v*v*u*b.x+3*v*u*u*c.x+u*u*u*d.x,y:v*v*v*a.y+3*v*v*u*b.y+3*v*u*u*c.y+u*u*u*d.y}}
var x,q=1,sprites={};
function al(a){x.globalAlpha=cl(a)}
function glow(px,py,r,c,a){if(r<=0||a<=0)return;var s=sprites[c];if(!s){s=sprites[c]=D.createElement("canvas");s.width=s.height=96;var g=s.getContext("2d"),gr=g.createRadialGradient(48,48,0,48,48,48);gr.addColorStop(0,c);gr.addColorStop(.35,c+"88");gr.addColorStop(1,c+"00");g.fillStyle=gr;g.fillRect(0,0,96,96);}al(a);x.drawImage(s,px-r,py-r,r*2,r*2);}
function path(pts,close){x.beginPath();x.moveTo(pts[0][0],pts[0][1]);for(var i=1;i<pts.length;i++)x.lineTo(pts[i][0],pts[i][1]);if(close)x.closePath();}
function line(pts,c,w,a){if(a<=0||pts.length<2)return;al(a);x.strokeStyle=c;x.lineWidth=w;path(pts);x.stroke();}
function arc(px,py,rx,ry,c,w,a,rot,from,to){if(a<=0||rx<=0||ry<=0)return;al(a);x.strokeStyle=c;x.lineWidth=w;x.beginPath();x.ellipse(px,py,rx,ry,rot||0,from||0,to==null?T:to);x.stroke();}
/* notes: 0 eighth, 1 beamed pair, 2 half */
function note(px,py,s,a,v,c){if(a<=0||s<=0)return;x.save();x.translate(px,py);x.rotate(Math.sin(v*7)*.25);glow(0,-s*.4,s*2,CRIM,a*.45);al(a);x.fillStyle=x.strokeStyle=c||(v%3===0?SIL:v%3===1?PINK:"#c99bff");x.lineWidth=Math.max(1,s*.17);
 var heads=v%3===1?[0,s*1.3]:[0];heads.forEach(function(o){x.beginPath();x.ellipse(o,0,s*.5,s*.36,-.45,0,T);v%3===2?x.stroke():x.fill();x.beginPath();x.moveTo(o+s*.44,-s*.08);x.lineTo(o+s*.44,-s*1.7);x.stroke();});
 if(v%3===1){x.lineWidth=s*.32;x.beginPath();x.moveTo(s*.44,-s*1.65);x.lineTo(s*1.74,-s*1.65);x.stroke();}else if(v%3===0){x.beginPath();x.moveTo(s*.44,-s*1.7);x.bezierCurveTo(s*.6,-s*1.1,s*1.4,-s*1.1,s*.95,-s*.45);x.stroke();}x.restore();}
function shard(px,py,l,w,ang,c,a){if(a<=0||l<=0)return;x.save();x.translate(px,py);x.rotate(ang);al(a);x.fillStyle=c;path([[-l*.5,0],[-l*.08,-w],[l*.5,-w*.15],[l*.12,w*.75]],1);x.fill();al(a*.8);x.strokeStyle=SIL;x.lineWidth=.8;path([[-l*.5,0],[-l*.08,-w],[l*.5,-w*.15]]);x.stroke();x.restore();}
/* tapered ribbon between parameters u0..u1 of a curve f(u) */
function ribbon(f,u0,u1,w,c,a){if(a<=0||u1-u0<.005)return;var n=18,L=[],R=[],i;for(i=0;i<=n;i++){var u=u0+(u1-u0)*i/n,p=f(u),b=f(Math.min(1,u+.012)),o=f(Math.max(0,u-.012)),dx=b.x-o.x,dy=b.y-o.y,m=Math.hypot(dx,dy)||1,h=w*Math.sin(Math.PI*Math.pow(i/n,1.7)*.96+.02);L.push([p.x-dy/m*h,p.y+dx/m*h]);R.push([p.x+dy/m*h,p.y-dx/m*h]);}al(a);x.fillStyle=c;path(L.concat(R.reverse()),1);x.fill();}
/* five-line staff that follows a curve, drawn progressively, with bar lines */
function staff(f,p,gap,a,t,notes){if(a<=0||p<=0)return;var n=36,l,i,u,pt;for(l=-2;l<=2;l++){var pts=[];for(i=0;i<=n*p;i++){u=i/n;pt=f(u);pts.push([pt.x,pt.y+l*gap+Math.sin(u*9+t*5)*gap*.45]);}line(pts,l?"#b978ff":SIL,l?1:1.3,a*(l?.7:.85));}
 for(u=.25;u<p;u+=.25){pt=f(u);var dy=Math.sin(u*9+t*5)*gap*.45;line([[pt.x,pt.y-2*gap+dy],[pt.x,pt.y+2*gap+dy]],SIL,1,a*.6);}
 for(i=0;i<(notes||0)*q;i++){u=(rnd(i+3)+t*.22)%1;if(u<p){pt=f(u);note(pt.x,pt.y+((i%5)-2)*gap+Math.sin(u*9+t*5)*gap*.45,gap*.85+1,a,i);}}}
/* jagged crack */
function crack(px,py,ang,len,seed,p,w,a){if(p<=0||a<=0)return;var pts=[[px,py]],cx=px,cy=py,i,n=6;for(i=1;i<=n*p+.99&&i<=n;i++){var g=ang+(rnd(seed+i)-.5)*1.3,s=len/n*Math.min(1,n*p-i+1);cx+=Math.cos(g)*s;cy+=Math.sin(g)*s;pts.push([cx,cy]);if(i===3&&p>.6){var bg=ang+(i%2?.9:-.9);line([[cx,cy],[cx+Math.cos(bg)*len*.22,cy+Math.sin(bg)*len*.22]],VIO,w*.5,a);}}
 line(pts,CRIM,w*2.6,a*.45);line(pts,INK,w*1.4,a);line(pts,PINK,w*.45,a);}
function fermata(px,py,s,a,p){arc(px,py,s,s,SIL,2,a,0,Math.PI,Math.PI+Math.PI*p);arc(px,py,s*1.18,s*1.18,CRIM,1.2,a,0,Math.PI,Math.PI+Math.PI*p);glow(px,py-s*.25,s*.35,PINK,a);al(a);x.fillStyle=SIL;x.beginPath();x.arc(px,py-s*.22,s*.13,0,T);x.fill();}
/* the conductor's seal: broken rings, keyboard ticks, thread star, crossed batons */
function sigil(px,py,r,p,a,t){if(a<=0||p<=0)return;glow(px,py,r*1.35,WINE,a*.55);x.save();x.translate(px,py);
 arc(0,0,r,r,CRIM,2.2,a,t*.25,0,T*p);arc(0,0,r*.94,r*.94,SIL,.8,a*.7,-t*.3,0,T*p);
 var i,n=Math.round(48*p);for(i=0;i<n;i++){var g=i*T/48-t*.2,long=i%12===2||i%12===5||i%12===9;line([[Math.cos(g)*r*.94,Math.sin(g)*r*.94],[Math.cos(g)*r*(long?.82:.88),Math.sin(g)*r*(long?.82:.88)]],long?SIL:VIO,long?3:1.5,a);}
 for(i=0;i<3;i++)arc(0,0,r*.74,r*.74,VIO,3,a,t*.5+i*T/3,0,1.5*p);
 var pts=[];for(i=0;i<=9;i++){var h=i*4*T/9+t*.15;pts.push([Math.cos(h)*r*.66*p,Math.sin(h)*r*.66*p]);}line(pts,PINK,.9,a*.65);
 [-1,1].forEach(function(d){line([[d*r*.56*p,r*.56*p],[-d*r*.6*p,-r*.6*p]],SIL,1.8,a);glow(-d*r*.6*p,-r*.6*p,r*.1,PINK,a);});x.restore();
 fermata(px,py+r*.08,r*.3,a,p);for(var k=0;k<6;k++){var z=k*T/6+t*.6;note(px+Math.cos(z)*r*1.14*p,py+Math.sin(z)*r*1.14*p,r*.06+2,a,k);}}
/* torn space: layered jagged slit with a deep interior */
function rift(px,py,hh,ww,open,a,t,seed){if(open<=0||a<=0)return;function edge(s){var pts=[],i,n=14;for(i=0;i<=n;i++){var u=i/n;pts.push([px+Math.sin(u*Math.PI)*ww*open*s*(.7+rnd(seed+i)*.6)+(rnd(seed+i+40)-.5)*6,py-hh+u*hh*2]);}for(i=n;i>=0;i--){u=i/n;pts.push([px-Math.sin(u*Math.PI)*ww*open*s*(.7+rnd(seed+i+20)*.6)+(rnd(seed+i+40)-.5)*6,py-hh+u*hh*2]);}return pts;}
 glow(px,py,hh*1.3,CRIM,a*.35*open);[[1.55,WINE,.55],[1.25,DEEP,.9],[1,INK,1]].forEach(function(l){al(a*l[2]);x.fillStyle=l[1];path(edge(l[0]),1);x.fill();});
 x.save();path(edge(1),1);x.clip();glow(px,py+hh*.2,ww*1.4,"#4b0f7a",a*.8);for(var i=0;i<22*q;i++){al(a*(.3+.7*Math.abs(Math.sin(t*3+i))));x.fillStyle=i%3?SIL:PINK;var d=(rnd(i)+t*.12*(1+i%3))%1;x.fillRect(px+(rnd(i+9)-.5)*ww*2,py+hh-d*hh*2,1.5,1.5+i%3);}
 for(i=0;i<5;i++)line([[px-ww*2,py-18+i*9+Math.sin(t*2+i)*4],[px+ww*2,py-30+i*9]],VIO,.7,a*.35);x.restore();
 var e=edge(1);al(a);x.lineWidth=2;x.strokeStyle=CRIM;path(e,1);x.stroke();x.setLineDash([9,26]);x.lineDashOffset=-t*110;x.lineWidth=3.5;x.strokeStyle=PINK;x.stroke();x.setLineDash([]);
 for(i=0;i<8*q;i++){var k=e[(i*7+Math.floor(t*9))%e.length],o=(t*1.8+rnd(i))%1,dir=k[0]>px?1:-1;shard(k[0]+dir*o*24,k[1]-o*10,9*(1-o),2.5,o*4+i,i%2?CRIM:VIO,a*(1-o));}}

/* ---------- summon: an original choir-puppeteer — tuning-fork head, organ-pipe wings, glass-shard robe.
   Parts are [polygon, fill, edge]; while forming, every part flies in from scatter and its outline is traced. */
var PARTS=(function(){var P=[],i;
 for(i=0;i<4;i++)[-1,1].forEach(function(d){var bx=d*(.34+i*.21),top=-1.02-(i<3?i*.2:.12),bot=.12+i*.1;P.push([[[bx-d*.06,top+.12],[bx+d*.065,top],[bx+d*.1,bot-.1],[bx-d*.015,bot+.14],[bx-d*.05,bot]],i%2?DEEP:"#190427",i%2?VIO:CRIM,"w"]);});
 [[-.26,-.03,1.12],[-.1,.04,1.42],[.1,-.02,1.28],[.25,.02,1.02],[0,0,.9]].forEach(function(s,i){P.push([[[s[0]-.1,.02],[s[0]+.11,0],[s[0]*1.9+s[1]+.05,s[2]*.72],[s[0]*1.7,s[2]]],i%2?"#2a0618":INK,i%2?CRIM:VIO]);});
 P.push([[[-.27,-.66],[0,-.54],[.27,-.66],[.09,-.14],[.14,.08],[0,.2],[-.14,.08],[-.09,-.14]],INK,SIL]);
 P.push([[[0,-.55],[.055,-.34],[0,-.02],[-.055,-.34]],CRIM,PINK]);
 P.push([[[0,-.66],[.13,-.84],[.1,-1.02],[0,-1.08],[-.1,-1.02],[-.13,-.84]],"#e9e0f4",VIO]);
 [-1,1].forEach(function(d){P.push([[[d*.05,-1.07],[d*.17,-1.16],[d*.15,-1.62],[d*.09,-1.54],[d*.1,-1.2],[d*.03,-1.12]],"#cfc4e0",SIL]);});
 return P;})();
function cantor(px,py,s,form,a,t,pose,ma){if(a<=0||form<=0||s<=0)return;var bob=Math.sin(t*2.6)*s*.05;py+=bob;glow(px,py-s*.3,s*2,ma?CRIM:"#5a1590",a*.55*form);
 x.save();x.translate(px,py);x.scale(s,s);x.lineJoin="round";
 /* broken halo */
 for(var h=0;h<(ma?5:3);h++)arc(0,-.92,.46+(h>2?.16:0),.46+(h>2?.16:0),h%2?SIL:CRIM,.028,a*out(form*2-1),t*(h>2?-.9:.5)+h*2.1,0,1.25);
 PARTS.forEach(function(pt,i){var k=out(form*1.7-(i%9)*.085);if(k<=0)return;var poly=pt[0],cx=0,cy=0;poly.forEach(function(v){cx+=v[0];cy+=v[1];});cx/=poly.length;cy/=poly.length;
  var g=rnd(i)*T,d=(1-k)*(1.2+rnd(i+5)*1.4),sway=pt[3]?Math.sin(t*3+i)*.025-pose*.07*Math.sign(cx):0;x.save();x.translate(cx+Math.cos(g)*d,cy+Math.sin(g)*d);x.rotate((1-k)*(rnd(i+2)*6-3)+sway);x.translate(-cx,-cy);
  al(a*k*.95);x.fillStyle=pt[1];path(poly,1);x.fill();al(a*cl(k*1.4));x.strokeStyle=pt[2];x.lineWidth=.022;if(form<1){x.setLineDash([k*3,3]);}x.stroke();x.setLineDash([]);x.restore();});
 var arm=out(form*2-1);[-1,1].forEach(function(d){var lift=pose>0?pose:pose*.6,ex=d*.56,ey=-.34-lift*.28,hx=d*(.82-pose*.1*d*d),hy=-.3-lift*.75+Math.sin(t*3+d)*.05;
  line([[d*.24,-.62],[ex,ey],[hx,hy]],INK,.1,a*arm);line([[d*.24,-.62],[ex,ey],[hx,hy]],d>0?CRIM:VIO,.03,a*arm);
  for(var f=0;f<3;f++){var fx=hx+d*(f*.07-.03);line([[hx,hy],[fx+d*.05,hy+.1],[fx+Math.sin(t*4+f)*.04,hy+.55+f*.12]],SIL,.008,a*arm*.75);glow(fx+Math.sin(t*4+f)*.04,hy+.55+f*.12,.07,PINK,a*arm);}
  glow(hx,hy,.17,PINK,a*arm);});
 line([[0,-1.0],[0,-.76]],CRIM,.035,a*out(form*2-1));glow(0,-.88,.14,CRIM,a*form);glow(0,-1.34,.1,SIL,a*form*(.5+.5*Math.abs(Math.sin(t*9))));
 x.restore();if(form<1)for(var i=0;i<20*q;i++){var g2=i*2.4+t*3,r2=(1-form)*s*(1+rnd(i)*1.5)+s*.2;shard(px+Math.cos(g2)*r2,py-s*.4+Math.sin(g2)*r2*.8,s*.18,s*.04,g2+1.6,i%2?CRIM:VIO,a*(1-form));}}
/* ultimate-only echoes: a bow-wielding shade and a tolling bell, each with its own silhouette */
function bowShade(px,py,s,form,a,t,sw){if(a<=0||form<=0)return;var f=out(form);glow(px,py,s*1.6,"#5a1590",a*.5*f);x.save();x.translate(px,py);x.scale(s,s);
 for(var i=0;i<4;i++)ribbon(function(u){return{x:Math.sin(u*4+t*3+i)*u*.45+(i-1.5)*.16*u,y:-.2+u*(1.25+i*.09)}},0,f,.11,i%2?DEEP:"#3c0620",a*.95);
 al(a*f);x.fillStyle=INK;x.strokeStyle=VIO;x.lineWidth=.03;x.beginPath();x.moveTo(0,-.8);x.bezierCurveTo(.5,-.72,.12,-.42,.34,-.18);x.bezierCurveTo(.18,.12,-.18,.12,-.34,-.18);x.bezierCurveTo(-.12,-.42,-.5,-.72,0,-.8);x.fill();x.stroke();
 [-.06,0,.06].forEach(function(o){line([[o,-1.25],[o,.05]],SIL,.009,a*f*.8);});arc(0,-1.3,.09,.09,CRIM,.035,a*f,0,.6,T*.92);
 var g=-1.1+sw*2.1;x.rotate(g);line([[-1.15*f,0],[1.15*f,0]],SIL,.035,a);line([[-1.1*f,.02],[0,.2],[1.1*f,.02]],CRIM,.018,a);glow(1.15*f,0,.2,PINK,a);x.restore();}
function bell(px,py,s,form,a,t,sw){if(a<=0||form<=0)return;var f=back(form);glow(px,py,s*1.6,CRIM,a*.35*cl(f));x.save();x.translate(px,py-s);x.rotate(Math.sin(t*4)*.09+sw*.5);x.translate(0,s);x.scale(s*f,s*f);
 al(a);x.fillStyle="#1c0428";x.strokeStyle=SIL;x.lineWidth=.03;x.beginPath();x.moveTo(0,-.85);x.bezierCurveTo(.5,-.82,.36,.05,.82,.45);x.lineTo(.5,.36);x.lineTo(.34,.62);x.lineTo(.14,.4);x.lineTo(0,.72);x.lineTo(-.14,.4);x.lineTo(-.34,.62);x.lineTo(-.5,.36);x.lineTo(-.82,.45);x.bezierCurveTo(-.36,.05,-.5,-.82,0,-.85);x.fill();x.stroke();
 arc(0,-.98,.13,.13,CRIM,.05,a);for(var i=0;i<5;i++){var g=-Math.PI/2+(i-2)*.52;shard(Math.cos(g)*1.05,Math.sin(g)*1.05-.1,.36,.07,g,i%2?CRIM:VIO,a);}
 line([[-.33,-.3],[.33,-.3]],VIO,.035,a);line([[-.45,.08],[.45,.08]],CRIM,.035,a);fermata(0,-.02,.2,a,1);glow(Math.sin(t*4)*.2,.75,.2,PINK,a);x.restore();}

/* ---------- hit impacts: each attack type has its own shape language (k = seconds since the hit) ---------- */
function burstShards(p,k,n,reach,seed){var u=k/.75;if(u<0||u>1)return;for(var i=0;i<n*q;i++){var g=rnd(seed+i)*T,d=out(u)*reach*(.4+rnd(seed+i+7));shard(p.x+Math.cos(g)*d,p.y+Math.sin(g)*d+u*u*34,(8+rnd(i)*12)*(1-u*.6),2+rnd(i+1)*3,g+u*5,[CRIM,VIO,"#5b1390"][i%3],1-u);}}
function ripple(p,k,r,c,sides){var u=k/.6;if(u<0||u>1)return;var pts=[],i,n=sides||40;for(i=0;i<=n;i++){var g=i*T/n+(sides?u:0),rr=out(u)*r*(sides?1:1+Math.sin(g*16)*.07*(1-u));pts.push([p.x+Math.cos(g)*rr,p.y+Math.sin(g)*rr*.62]);}line(pts,c,3.5*(1-u)+.5,1-u);}
function hitBasic(p,k){if(k<0||k>.8)return;var f=1-seg(k,.12,.45),g=function(u){return bez({x:p.x-62,y:p.y+38},{x:p.x-30,y:p.y-18},{x:p.x+14,y:p.y-44},{x:p.x+66,y:p.y-36},u)};glow(p.x,p.y,58,CRIM,1-k*2.4);
 ribbon(g,0,out(k*9),13*f,CRIM,f);ribbon(g,.05,out(k*9),4.5*f,SIL,f);ribbon(function(u){var v=g(u);return{x:v.x+5,y:v.y+13}},.1,out(k*7),3*f,VIO,f);
 ripple(p,k-.05,52,PINK);burstShards(p,k-.1,11,44,2);for(var i=0;i<3;i++)staff(function(u){return{x:p.x+(i-1)*34+u*24+k*(i-1)*40,y:p.y+12+k*26+i*3}},1,2,.9-k*1.3,k,0);}
function hitSkill(p,k){if(k<0||k>1.1)return;var f=1-seg(k,.35,.9);glow(p.x,p.y,95,WINE,1-k);[[-1,0],[1,.07]].forEach(function(d){var g=function(u){return{x:p.x+d[0]*(70-140*u),y:p.y-68+136*u+Math.sin(u*Math.PI)*12*d[0]}};ribbon(g,0,out((k-d[1])*8),14*f,INK,f);ribbon(g,0,out((k-d[1])*8),7*f,CRIM,f);ribbon(g,.1,out((k-d[1])*8),2.2*f,SIL,f);});
 for(var i=0;i<5;i++)crack(p.x,p.y,i*T/5+.4,74,i*11,out((k-.12)*4),2.2,f);ripple(p,k-.12,84,VIO);ripple(p,k-.24,104,CRIM);burstShards(p,k-.14,20,70,5);for(i=0;i<6*q;i++)note(p.x+Math.cos(i*1.9)*(18+k*48),p.y+Math.sin(i*1.9)*(12+k*30)-k*18,6,1-k,i);}
function hitSummon(p,k){if(k<0||k>.95)return;var f=1-seg(k,.25,.7),i;for(i=0;i<3;i++){var sx=p.x+(i-1)*19,d=out((k+.1-i*.05)*9),ty=p.y-86+104*d;line([[sx+(i-1)*30,p.y-150],[sx,ty-22]],SIL,.9,f*.8);
  line([[sx-5,ty-30],[sx-5,ty-10],[sx,ty-4],[sx+5,ty-10],[sx+5,ty-30]],INK,5,f);line([[sx-5,ty-30],[sx-5,ty-10],[sx,ty-4],[sx+5,ty-10],[sx+5,ty-30]],"#d9c8ff",2,f);line([[sx,ty-4],[sx,ty+8]],CRIM,2.5,f);}
 var z=out((k-.1)*5),pts=[];for(i=0;i<=7;i++)pts.push([p.x-38+i*11*z,p.y+16+(i%2?-8:6)]);line(pts,PINK,1.6,f);ripple({x:p.x,y:p.y+18},k-.1,50,VIO);arc(p.x,p.y,8+k*24,44+k*16,SIL,1.2,f*.8);burstShards({x:p.x,y:p.y+12},k-.12,9,36,9);glow(p.x,p.y+8,46,VIO,1-k*2);}
function hitEnhanced(p,k){if(k<0||k>1.1)return;var f=1-seg(k,.4,.9),i;glow(p.x,p.y+20,100,CRIM,(1-k)*.8);for(i=0;i<7;i++){var d=back(seg(k,i*.025,.18+i*.025)),h=(40+(i%3===0?18:0)+(3-Math.abs(i-3))*17)*d,bx=p.x+(i-3)*13,by=p.y+44;
  al(f);x.fillStyle=i%2?"#24052f":INK;x.strokeStyle=i%2?VIO:CRIM;x.lineWidth=1.5;path([[bx-5.5,by],[bx-5.5,by-h+8],[bx+5.5,by-h],[bx+5.5,by]],1);x.fill();x.stroke();line([[bx,by-h+14],[bx,by-6]],PINK,.8,f*.7);glow(bx,by-h,11,SIL,f*(1-k));}
 ripple(p,k-.14,70,SIL,6);ripple(p,k-.24,98,CRIM,6);ripple({x:p.x,y:p.y+42},k,66,VIO);burstShards(p,k-.16,18,66,13);}
function hitCrit(p,k){if(k<0||k>.7)return;var f=1-seg(k,.15,.65),s=out(k*7),i;glow(p.x,p.y,64,"#ffd1e6",(1-k*3)*.9);for(i=0;i<8;i++){var g=i*T/8+.2,l=(i%2?36:78)*s;al(f);x.fillStyle=i%2?PINK:SIL;path([[p.x+Math.cos(g-.11)*13,p.y+Math.sin(g-.11)*13],[p.x+Math.cos(g)*l,p.y+Math.sin(g)*l],[p.x+Math.cos(g+.11)*13,p.y+Math.sin(g+.11)*13]],1);x.fill();}fermata(p.x,p.y-34-k*18,17,f,out(k*6));}

/* ---------- stage: one canvas + one rAF loop shared by every queued animation ---------- */
var acts=[],cv=null,box=null,raf=0,tail=0,W_=0,H_=0,dpr=1,level="full",last={};
function calmOS(){return !!(W.matchMedia&&W.matchMedia("(prefers-reduced-motion:reduce)").matches)}
function fxLevel(){var G=W.GachaArena;return G&&G.CombatVFX?G.CombatVFX.Settings.get():"full"}
function stop(){if(raf)cancelAnimationFrame(raf);raf=0;acts.length=0;tail=0;if(cv)cv.remove();cv=null;}
function pos(id){var e=box&&box.querySelector('[data-aha-id="'+id+'"]');if(e&&cv){var r=e.getBoundingClientRect(),o=cv.getBoundingClientRect(),k=o.width/W_||1;if(r.width)last[id]={x:(r.left+r.width/2-o.left)/k,y:(r.top+r.height/2-o.top)/k};}return last[id]||{x:W_/2,y:H_/2}}
function ensure(){var b=D.getElementById("gaBattle");if(!b||D.hidden)return false;if(box!==b){stop();box=b;last={};}if(!cv||!cv.isConnected){cv=D.createElement("canvas");cv.className="ph-layer";cv.setAttribute("aria-hidden","true");box.appendChild(cv);x=cv.getContext("2d");}
 var w=box.clientWidth,h=box.clientHeight,small=w<700,low=fxLevel()!=="full";q=low?.45:small?.6:1;var r=Math.min(W.devicePixelRatio||1,small||low?1.25:1.6);if(w!==W_||h!==H_||r!==dpr||cv.width!==Math.round(w*r)){W_=w;H_=h;dpr=r;cv.width=Math.round(w*r);cv.height=Math.round(h*r);}return true;}
function add(delay,dur,draw){if(!ensure()||acts.length>24)return;acts.push({t0:performance.now()+delay*1000,dur:dur,draw:draw});if(!raf)raf=requestAnimationFrame(frame);}
function frame(now){raf=0;if(!cv||!cv.isConnected){stop();return;}x.setTransform(dpr,0,0,dpr,0,0);x.globalAlpha=1;x.clearRect(0,0,W_,H_);
 for(var i=0;i<acts.length;i++){var a=acts[i],t=(now-a.t0)/1000;if(t<0)continue;if(t>=a.dur){acts.splice(i--,1);continue;}x.save();try{a.draw(t);}catch(e){acts.splice(i--,1);if(W.console)console.warn("[PhrolovaVFX]",e);}x.restore();}
 if(acts.length)raf=requestAnimationFrame(frame);else stop();}
function dim(a){al(a);x.fillStyle="#080010";x.fillRect(0,0,W_,H_);}
/* where the summon stands: beside her, toward the middle of the field */
function seat(me){var d=me.x<W_/2?1:-1;return{x:me.x+d*Math.min(96,W_*.2),y:Math.max(92,me.y-34)}}
function centroid(P){var c={x:0,y:0};P.forEach(function(p){c.x+=p.x/P.length;c.y+=p.y/P.length;});return c}
function targetsOf(g){var ids=[];g.hits.forEach(function(h){if(ids.indexOf(h.id)<0)ids.push(h.id);});if(!ids.length)ids=g.targets.slice();return ids}
function critOf(g,id){return g.hits.some(function(h){return h.id===id&&h.crit})}
function baton(px,py,u,a){if(a<=0)return;var f=function(v){var g=2.5-v*3.6;return{x:px+Math.cos(g)*42,y:py-14-Math.sin(g)*36}};ribbon(f,Math.max(0,u-.55),u,5,PINK,a);ribbon(f,Math.max(0,u-.3),u,2,SIL,a);var e=f(u);glow(e.x,e.y,13,SIL,a);}

/* ----- basic: prepare → conduct → curved crescent strike → shatter ----- */
function basic(g,delay){var ids=targetsOf(g);add(delay,1.45,function(t){var me=pos(g.actor),p=pos(ids[0]),d=p.x<me.x?-1:1,o={x:me.x+d*46,y:me.y-34};
 var ea=env(t,0,.55,.1,.2);arc(o.x,o.y,22*back(t/.22),22*back(t/.22),CRIM,2,ea);arc(o.x,o.y,30*out(t/.3),12*out(t/.3),VIO,1.4,ea,t*5);
 for(var i=0;i<5;i++){var st_=i*.05,gn=i*T/5+t*2.4,pull=io(seg(t,.27,.45)),r=(34-pull*30)*back((t-st_)/.16);if(t>st_)note(o.x+Math.cos(gn)*r,o.y+Math.sin(gn)*r*.8,5.5,env(t,st_,.5,.08,.1),i);}
 var sq=1-io(seg(t,.22,.42));staff(function(u){return{x:o.x+(u-.5)*110*sq,y:o.y+Math.sin(u*Math.PI*2+t*7)*24*sq}},out(t/.25),3*sq+.6,env(t,0,.46,.08,.1),t,0);
 baton(me.x,me.y,io(seg(t,.2,.42)),env(t,.2,.55,.05,.15));
 var path_=function(u){return bez(o,{x:o.x+d*20,y:o.y-105},{x:p.x-d*90,y:p.y-70},p,u)},fly=inn(seg(t,.4,.64))*.55+seg(t,.4,.64)*.45;
 if(t>.24&&t<.72){var q_=path_(fly),n_=path_(Math.min(1,fly+.02)),b_=path_(Math.max(0,fly-.02)),ang=fly<.01?Math.atan2(-1,d):Math.atan2(n_.y-b_.y,n_.x-b_.x),grow=back(seg(t,.24,.4));
  [[.02,9,CRIM,.85],[.07,6,VIO,.7],[.13,3,PINK,.6]].forEach(function(L,j){ribbon(function(u){var v=path_(u);return{x:v.x,y:v.y+(j-1)*9*Math.sin(u*Math.PI)}},Math.max(0,fly-.42-L[0]),Math.max(0,fly-L[0]),L[1],L[2],L[3]*(1-seg(t,.64,.72)));});
  x.save();x.translate(q_.x,q_.y);x.rotate(ang);x.scale(grow,grow);glow(0,0,36,CRIM,.8);al(1-seg(t,.65,.72));x.fillStyle=INK;x.strokeStyle=CRIM;x.lineWidth=2.4;x.beginPath();x.moveTo(22,0);x.bezierCurveTo(8,-30,-16,-30,-34,-18);x.bezierCurveTo(-6,-18,6,-8,0,0);x.bezierCurveTo(6,8,-6,18,-34,18);x.bezierCurveTo(-16,30,8,30,22,0);x.fill();x.stroke();line([[20,0],[-2,0]],SIL,2,1-seg(t,.65,.72));x.restore();
  for(i=1;i<5;i++){var u2=fly-i*.09;if(u2>0){var v=path_(u2);note(v.x,v.y+Math.sin(i*3+t*12)*13,5,.9-i*.15,i);}}}
 hitBasic(p,t-.63);if(critOf(g,ids[0]))hitCrit(p,t-.66);});return .7;}

/* ----- skill: prelude → resonance rift → manifestation / command → strike → resolution ----- */
function skill(g,delay){var ids=targetsOf(g);add(delay,2.6,function(t){var me=pos(g.actor),p=pos(ids[0]),sp=seat(me),s=Math.min(50,W_*.1+8),d=p.y<me.y?-1:1;
 dim(env(t,0,2.4,.3,.5)*.58);var pulse=Math.pow(Math.max(0,Math.sin(t*T*1.8)),6);glow(me.x,me.y,90+pulse*26,CRIM,env(t,0,1.3,.1,.4)*(.45+pulse*.3));
 var bend=io(seg(t,.4,.85)),fade=env(t,.05,1.9,.1,.4);for(var l=0;l<3;l++){(function(l){var flat=function(u){return{x:u*W_,y:me.y+(l-1)*62-30}},arch=function(u){var gn=Math.PI*(1+u*1.0)+(l-1)*.12+Math.sin(t+l)*.08,R=70+l*25;return{x:sp.x+Math.cos(gn)*R*1.15,y:sp.y+Math.sin(gn)*R*.9*(l%2?-.55:1)}};staff(function(u){return mix(flat(u),arch(u),bend)},out((t-l*.11)/.45),3.6,fade*.85,t,5);})(l);}
 for(var b=0;b<4;b++){var bt=.08+b*.14;if(t>bt)note(me.x+(b-1.5)*26,me.y-48-back((t-bt)/.2)*12-Math.max(0,t-.8)*30,7,env(t,bt,1.2,.08,.3),b);}
 var open=out(seg(t,.5,.95))*(1-inn(seg(t,1.95,2.35)));rift(sp.x,sp.y-s*.3,s*1.9,s*1.05,open,env(t,.5,2.4,.1,.15),t,4);
 if(g.fresh){var form=seg(t,.75,1.4),pose=back(seg(t,1.25,1.5))-back(seg(t,1.62,1.74))*1.9+io(seg(t,1.9,2.2))*.9;cantor(sp.x,sp.y+io(seg(t,.75,1.4))*4,s*(.75+.25*out(form)),form,1-seg(t,2.25,2.55),t,pose,false);}
 else{fermata(me.x,me.y-52,20,env(t,.55,1.3),out(seg(t,.55,.85)));cantor(sp.x,sp.y,s*.8,1,env(t,.75,2.3,.2,.3),t,back(seg(t,.95,1.2))*(1-seg(t,1.7,2.1)),false);}
 baton(me.x,me.y,io(seg(t,1.28,1.55)),env(t,1.28,1.7,.05,.15));
 var src=g.fresh?{x:sp.x,y:sp.y-s*.5}:me,fly=inn(seg(t,1.4,1.68));
 for(var j=-2;j<=2;j++){if(!fly)break;(function(j){var f=function(u){return bez(src,{x:src.x+j*46,y:src.y+d*30-60},{x:p.x+j*62,y:p.y-d*70},p,u)};ribbon(f,Math.max(0,fly-.55),fly,j?5.5:9,j%2?VIO:CRIM,1-seg(t,1.68,1.86));ribbon(f,Math.max(0,fly-.25),fly,2,SIL,1-seg(t,1.68,1.86));})(j);}
 hitSkill(p,t-1.66);if(critOf(g,ids[0]))hitCrit(p,t-1.72);
 for(var n=0;n<9*q;n++){var k=seg(t,1.75+n*.03,2.35+n*.025);if(k>0&&k<1){var v=mix(p,me,io(k));note(v.x+Math.sin(k*Math.PI)*(n-4)*16,v.y-Math.sin(k*Math.PI)*46,5,1-k*.5,n);}}
 arc(me.x,me.y,30+seg(t,2.15,2.55)*46,18+seg(t,2.15,2.55)*30,PINK,2.5,env(t,2.15,2.55,.05,.3));});return 1.8;}

/* ----- summon attack: cue → resonance link → delayed response → strike ----- */
function summonAtk(g,delay){var ids=targetsOf(g),emp=g.emp,dur=1.5+ids.length*.09;add(delay,dur,function(t){var me=pos(g.actor),sp=seat(me),s=Math.min(48,W_*.09+10),P=ids.map(pos),c=centroid(P);
 var cue=env(t,0,.55,.05,.2);fermata(me.x,me.y-50,18,cue,out(t/.18));baton(me.x,me.y,io(seg(t,.02,.24)),env(t,0,.38,.04,.12));
 var link=function(u){return{x:me.x+(sp.x-me.x)*u,y:me.y+(sp.y-s*.6-me.y)*u+Math.sin(u*Math.PI*5-t*20)*8*Math.sin(u*Math.PI)}};ribbon(link,0,out(seg(t,.1,.3)),2.5,CRIM,env(t,.1,.62,.05,.2));staff(link,out(seg(t,.1,.32)),2,env(t,.1,.6,.05,.2)*.6,t,0);
 var wind=back(seg(t,.34,.55)),strike=out(seg(t,.62,.74));arc(sp.x,sp.y-s*.5,s*(1+seg(t,.3,.6)),s*(1+seg(t,.3,.6)),SIL,1.5,env(t,.3,.62,.04,.2));
 cantor(sp.x,sp.y-strike*(1-seg(t,.9,1.2))*-9,s*(emp?1.08:.92),1,env(t,0,dur,.18,.3),t,wind-strike*1.9+seg(t,1,1.3)*.9,emp);
 P.forEach(function(p,i){var o=i*.09,aim=seg(t,.45+o,.68+o);if(aim>0&&aim<1)[-1,1].forEach(function(h){var f=function(u){return bez({x:sp.x+h*s*.8,y:sp.y-s*.5},{x:sp.x+h*90,y:sp.y-150},{x:p.x+h*24,y:p.y-150},{x:p.x+h*8,y:p.y-(emp?-30:40)},u)};ribbon(f,Math.max(0,aim-.7),aim,emp?4.5:2.2,emp?CRIM:SIL,.95);ribbon(f,Math.max(0,aim-.45),aim,1.4,h>0?PINK:VIO,1);});
  (emp?hitEnhanced:hitSummon)(p,t-.68-o);if(critOf(g,ids[i]))hitCrit(p,t-.73-o);});});return .95;}

/* ----- full Melody: converge → ring contracts → seal → string cleaves closed by a double bar line ----- */
function finale(g,delay){var ids=targetsOf(g);add(delay,2.2,function(t){var me=pos(g.actor),P=ids.map(pos),o={x:me.x,y:me.y-46};dim(env(t,0,2,.25,.45)*.62);
 var con=io(seg(t,0,.6));for(var i=0;i<18*q+4;i++){var gn=i*2.4+t*2,r=(1-con)*(90+rnd(i)*Math.max(W_,H_)*.4);if(t<.62)note(o.x+Math.cos(gn)*r,o.y+Math.sin(gn)*r*.7,6,cl(t*6),i);}
 var R=170*(1-inn(seg(t,.2,.66)))+12;if(t<.68)[0,1,2].forEach(function(k){arc(o.x,o.y,R+k*5,(R+k*5)*.34,k===1?SIL:VIO,1.2,env(t,0,.68,.15,.04),Math.sin(t*3)*.3+k*.02);});
 glow(o.x,o.y,20+100*seg(t,.55,.7),CRIM,env(t,.3,1,.2,.3));sigil(o.x,o.y,Math.min(96,W_*.22),out(seg(t,.62,.9)),env(t,.62,1.7,.06,.3),t*1.5);
 ripple(o,t-.66,190,SIL);ripple(o,t-.74,230,CRIM);baton(me.x,me.y,io(seg(t,.72,.98)),env(t,.72,1.1,.05,.12));
 P.forEach(function(p,i){var at=.95+i*.09,fly=seg(t,at,at+.17),f=function(u){return bez(o,{x:o.x+(i%2?-160:160),y:o.y-30},{x:p.x+(i%2?120:-120),y:p.y},p,u)};
  if(fly>0){staff(f,inn(fly),2.6,env(t,at,at+.6,.02,.3),t,0);ribbon(f,Math.max(0,fly-.6),fly,6,CRIM,1-seg(t,at+.17,at+.35));}
  var k=t-at-.17;if(k>0&&k<.9){var fd=1-seg(k,.3,.8),cut=function(u){return{x:p.x-84+168*u,y:p.y+(i%2?1:-1)*(22-44*u)}};ribbon(cut,0,out(k*10),10*fd,INK,fd);ribbon(cut,0,out(k*10),5*fd,CRIM,fd);ribbon(cut,.1,out(k*10),1.8*fd,SIL,fd);
   var h=52*back(k*5);line([[p.x-8,p.y-h],[p.x-8,p.y+h]],SIL,1.5,fd);line([[p.x+3,p.y-h],[p.x+3,p.y+h]],SIL,6,fd);for(var c_=0;c_<3;c_++)crack(p.x,p.y,c_*2.1+i,58,i*7+c_,out(k*4),1.8,fd);burstShards(p,k,14,60,i*5);ripple(p,k,70,VIO);}
  if(critOf(g,ids[i]))hitCrit(p,t-at-.22);});});return 1.7;}

/* ----- ultimate: silent prelude → conductor → manifestation → crescendo → final release → aftermath ----- */
function ultimate(g,delay){var ids=targetsOf(g),DUR=4.7;add(delay,DUR,function(t){var me=pos(g.actor),P=ids.map(pos),tc=centroid(P),mx=W_/2,my=H_*.46,S=Math.min(W_,H_),s=Math.min(104,S*.16),i,dark=env(t,0,DUR,.55,.7);
 var beat=Math.pow(Math.max(0,Math.sin(t*T*(t<2.3?1.4:t<3?2.6:1.4))),8);
 /* 1 — silence */
 dim(dark*.86);var bg=x.createLinearGradient(0,0,0,H_);bg.addColorStop(0,"#000000");bg.addColorStop(.55,"#1c0430");bg.addColorStop(1,"#3d0418");al(dark*seg(t,.5,1.5)*.75);x.fillStyle=bg;x.fillRect(0,0,W_,H_);
 glow(me.x,me.y,110,WINE,env(t,.1,1.8,.4,.5));al(env(t,.1,1.5,.5,.5)*.09);x.fillStyle=SIL;path([[me.x-18,0],[me.x+18,0],[me.x+66,me.y+30],[me.x-66,me.y+30]],1);x.fill();
 for(i=0;i<46*q;i++){var u=(rnd(i)+t*(.03+rnd(i+1)*.06))%1;glow(rnd(i+2)*W_+Math.sin(t+i)*14,H_*(1-u),2.5+rnd(i+3)*4.5,i%2?CRIM:VIO,dark*(.35+beat*.45));}
 var first=function(u){return{x:u*W_,y:my+Math.sin(u*5.5+.6)*H_*.11}};staff(first,io(seg(t,.2,1)),4,env(t,.2,1.9,.1,.5),t,0);for(i=0;i<7;i++){var nt=.35+i*.11,f_=first(.08+i*.14);if(t>nt)note(f_.x,f_.y+((i%3)-1)*8,7.5*back((t-nt)/.2),env(t,nt,1.9,.05,.4),i);}
 /* 2 — the conductor: seal, staff rings on different planes, silk, glass */
 var p2=seg(t,.9,1.6),a2=env(t,.9,3.75,.3,.3),ay=my-s*.45;
 sigil(mx,ay,Math.min(S*.36,210),out(p2),a2*.8,t*(t>2.3?1.7:.7));
 for(var r=0;r<3;r++){var rr=Math.min(W_*.47,S*(.32+r*.13))*out(seg(t,1+r*.14,1.8+r*.14)),tilt=[-.34,.28,.04][r]+Math.sin(t*.8+r)*.08,flat=[.2,.33,.52][r];for(var l=0;l<5;l++)arc(mx,my,rr+l*4,(rr+l*4)*flat,l===2?SIL:r%2?CRIM:VIO,1,a2*.65,tilt);for(i=0;i<7*q+2;i++){var an=i*T/9+t*(r%2?-1:1)*(.6+seg(t,2.3,3.1)*2.2);if(rr>0){var ex=Math.cos(an)*(rr+8),ey=Math.sin(an)*(rr+8)*flat;note(mx+ex*Math.cos(tilt)-ey*Math.sin(tilt),my+ex*Math.sin(tilt)+ey*Math.cos(tilt),7,a2,i+r);}}}
 for(var w=0;w<4;w++){(function(w){var f=function(u){return{x:(w%2?1-u:u)*(W_+160)-80,y:my+(w-1.5)*S*.17+Math.sin(u*7+t*2.6+w*2)*S*.09*(1+seg(t,2.3,3))}},h=seg(t,1.1+w*.2,2.4+w*.2);ribbon(f,Math.max(0,h-.8),h,13,w%2?WINE:"#4a1078",a2*.85);ribbon(f,Math.max(0,h-.8),h,2,w%2?PINK:VIO,a2);if(t>2.3){var h2=(t*.9+w*.27)%1;ribbon(f,Math.max(0,h2-.4),h2,5,CRIM,env(t,2.3,3.2));}})(w);}
 for(i=0;i<22*q;i++){var gx=rnd(i+50)*W_,gy=(rnd(i+70)*H_-t*14*(1+i%3)+H_)%H_;shard(gx,gy,10+rnd(i)*24,3+rnd(i+1)*7,i+t*(rnd(i)-.5)*1.6,i%3?"#3a0d63":WINE,a2*.7);}
 [.95,1.35,1.75].forEach(function(b){ripple({x:mx,y:my},t-b,S*.55,PINK);});baton(me.x,me.y,(t*1.4)%1,env(t,.9,2.9));
 /* 3 — manifestation: far rifts, then midground performers, then foreground glass */
 var gone=inn(seg(t,3.65,4.1)),ro=out(seg(t,1.35,1.85))*(1-gone),side=Math.min(W_*.34,280);
 rift(mx,my-s*.5,s*2.3,s*.8,ro,a2,t,11);rift(mx-side,my-s*.2,s*1.5,s*.42,out(seg(t,1.55,2))*(1-gone),a2*.9,t,23);rift(mx+side,my-s*.2,s*1.5,s*.42,out(seg(t,1.8,2.25))*(1-gone),a2*.9,t,37);
 var fade=1-seg(t,3.6,4.05),slash=io(seg(t,2.92,3.16)),toll=Math.sin(seg(t,3.08,3.4)*Math.PI);
 bowShade(mx-side,my,s*.82,seg(t,1.75,2.35),fade,t,t<2.92?.5-io(seg(t,2.5,2.9))*.5:slash);
 bell(mx+side,my-s*.2,s*.8,seg(t,2,2.55),fade,t,toll);
 var cp=back(seg(t,2.45,2.95))-back(seg(t,3.25,3.38))*1.9+seg(t,3.6,3.9);
 cantor(mx,my+s*.15,s*1.18,seg(t,1.5,2.4),fade,t,cp,true);
 [[mx,my],[mx-side,my],[mx+side,my]].forEach(function(c_,j){var at=[1.55,1.8,2.05][j],a_=env(t,at,3.4,.3,.3);staff(function(u){var gn=u*T+t*(j?2:-1.5);return{x:c_[0]+Math.cos(gn)*s*(j?.85:1.35),y:c_[1]+Math.sin(gn)*s*.3+s*.25}},out(seg(t,at,at+.6)),2.4,a_*.8,t,3);ripple({x:c_[0],y:c_[1]},t-at-.35,s*1.6,j?VIO:CRIM);});
 /* 4 — crescendo */
 var cr=seg(t,2.3,3),ca=env(t,2.3,3.15,.25,.12);if(ca>0){for(l=0;l<4;l++)arc(mx,my,W_*(.62-l*.07)*(1.15-.15*cr),H_*(.5-l*.075)*(1.15-.15*cr),l%2?CRIM:SIL,1.3,ca*(.3+cr*.5),Math.sin(t+l)*.05);
  for(i=0;i<34*q;i++){var k=(rnd(i+9)+t*(.5+cr*1.3))%1,g_=i*2.4+t*(1+cr),rd=(1-k)*Math.max(W_,H_)*.6;note(mx+Math.cos(g_)*rd,my+Math.sin(g_)*rd*.75,4+k*5,ca*k,i);}glow(mx,my-s*.4,S*.25+cr*S*.2,CRIM,ca*cr*(.4+beat*.4));}
 /* 5 — release: the downbeat, then bow cuts, bell tolls, organ spires */
 if(t>2.82&&t<3.1){var dn=seg(t,2.82,3);line([[mx,0],[mx,H_*dn]],SIL,2.5,1-seg(t,2.98,3.1));glow(mx,H_*dn,44,PINK,1-seg(t,3,3.1));}
 P.forEach(function(p,j){var at=3.02+j*.055,k=t-at;if(k>-.12&&k<.6){var f=function(u){return bez({x:p.x-190,y:p.y+(j%2?-95:95)},{x:p.x-50,y:p.y},{x:p.x+50,y:p.y},{x:p.x+190,y:p.y+(j%2?95:-95)},u)},h=out((k+.12)*5),fd=1-seg(k,.18,.55);ribbon(f,0,h,12*fd,INK,fd);ribbon(f,0,h,6*fd,CRIM,fd);ribbon(f,.15,h,2*fd,SIL,fd);}
  var k2=t-3.3-j*.05;if(k2>0){ripple(p,k2,72,SIL,8);ripple(p,k2-.1,100,VIO,8);if(k2<.3){var dy=p.y-150+150*inn(k2/.14);shard(p.x,Math.min(p.y,dy),86,10,Math.PI/2,DEEP,1-seg(k2,.18,.3));}}
  hitEnhanced(p,t-3.46-j*.04);if(critOf(g,ids[j]))hitCrit(p,t-3.5-j*.05);});
 var fin=t-3.55;if(fin>0){var fz=1-seg(fin,.35,.95);glow(tc.x,tc.y,S*.6,CRIM,(1-fin*1.6)*.75);for(i=0;i<11;i++)crack(tc.x,tc.y,i*T/11+.2,S*(.35+rnd(i)*.3),i*13,out(fin*3.4),3,fz);
  /* wavefront: a torn, two-sided wall of sound rather than a round blast */
  [-1,1].forEach(function(d){for(var l=0;l<3;l++){var v=out((fin-l*.07)/.65);if(v<=0||v>=1)continue;var pts=[];for(var y=0;y<=28;y++){var yy=H_*y/28;pts.push([tc.x+d*(v*W_*.72-Math.pow((yy-tc.y)/H_,2)*W_*.3)+d*(y%2?13:0)*(1-v),yy]);}line(pts,[SIL,CRIM,VIO][l],7-l*2,1-v);}});
  burstShards(tc,fin,46,S*.42,31);}
 /* 6 — aftermath: broken staff pieces, drifting shards and notes, light returns */
 var af=t-3.7;if(af>0){var fa=1-seg(t,4,DUR);for(i=0;i<14*q+4;i++){var bx=rnd(i+90)*W_,by=my+(rnd(i+91)-.5)*H_*.6+af*af*46,rot=(rnd(i)-.5)*(1.2+af*3);for(l=0;l<3;l++)line([[bx-17*Math.cos(rot),by-17*Math.sin(rot)+l*4],[bx+17*Math.cos(rot),by+17*Math.sin(rot)+l*4]],l===1?SIL:VIO,1,fa*.8);
   shard(rnd(i+95)*W_,rnd(i+96)*H_-af*34,13,4,i+af*2,i%2?CRIM:VIO,fa*.8);note(rnd(i+97)*W_,rnd(i+98)*H_*.8-af*44,5,fa*.8*seg(af,0,.3),i);}
  var sp=seat(me);cantor(sp.x,sp.y,Math.min(44,W_*.09+8),seg(t,3.85,4.3),env(t,3.85,DUR,.2,.25),t,0,true);arc(me.x,me.y,26+af*40,18+af*26,PINK,2.5,fa);}
 });return 4.1;}

/* reduced motion: a still seal and still impact marks, no travel, no flashing */
function calm(g,delay,kind){var ids=targetsOf(g),dur=kind==="ult"?1.4:.9;add(delay,dur,function(t){var me=pos(g.actor),a=env(t,0,dur,.25,.3);if(kind==="ult"||kind==="finale"){dim(a*.45);sigil(me.x,me.y-30,70,1,a,0);}else fermata(me.x,me.y-46,18,a,1);if(kind==="hecate")cantor(seat(me).x,seat(me).y,38,1,a,0,0,g.emp);
 ids.map(pos).forEach(function(p,i){line([[p.x-40,p.y+28],[p.x+40,p.y-28]],CRIM,6,a);line([[p.x-40,p.y+28],[p.x+40,p.y-28]],SIL,1.5,a);arc(p.x,p.y,42,26,VIO,2,a);if(critOf(g,ids[i]))fermata(p.x,p.y-30,14,a,1);});});return dur;}
var KINDS={basic:basic,skill:skill,ult:ultimate,hecate:summonAtk,finale:finale};

/* ---------- card-level events ---------- */
function gain(id){add(.15,1.1,function(t){var me=pos(id),d=me.x<W_/2?1:-1,a={x:me.x+d*110,y:me.y-80},k=io(seg(t,0,.6)),f=function(u){return bez(a,{x:a.x,y:a.y-50},{x:me.x+d*10,y:me.y-90},me,u)};
 if(t<.62){var v=f(k);ribbon(f,Math.max(0,k-.35),k,3,CRIM,.9);note(v.x,v.y,9,cl(t*8),0,PINK);}var r=seg(t,.58,1.05);if(r>0){arc(me.x,me.y,20+r*38,14+r*26,PINK,2.5*(1-r)+.5,1-r);arc(me.x,me.y,14+r*26,9+r*18,VIO,1.5,1-r);glow(me.x,me.y,34,CRIM,(1-r)*.7);}});}
function vanish(px){add(0,1.1,function(t){var p={x:px.x,y:px.y};cantor(p.x,p.y+t*14,30,1-inn(seg(t,0,.9)),1-seg(t,.6,1),t,0,false);for(var i=0;i<12*q;i++){var k=seg(t,.1+i*.02,1);note(p.x+Math.cos(i*2.4)*k*48,p.y-20+Math.sin(i*2.4)*k*28-k*34,5,(1-k)*seg(t,.1,.3),i);}burstShards({x:p.x,y:p.y-14},t-.15,14,40,61);});}

/* ---------- persistent card presence ---------- */
function ambient(){var s=D.createElementNS("http://www.w3.org/2000/svg","svg");s.setAttribute("class","ph-amb");s.setAttribute("viewBox","0 0 100 100");s.setAttribute("preserveAspectRatio","none");
 s.innerHTML='<path class="rb" stroke="#d8143f" d="M-2 70C10 30 -6 20 18 -2"/><path class="rb" stroke="#9b4dff" style="animation-delay:-2.4s" d="M102 24C86 46 108 72 82 102"/><path class="sv" d="M2 18C30 -8 72 -8 98 18M3 23C32 -2 70 -2 97 23M5 28C34 4 68 4 95 28"/>';return s;}
function miniSummon(){var n=D.createElement("div");n.className="ph-sum";n.setAttribute("aria-hidden","true");
 n.innerHTML='<svg viewBox="-20 -36 40 56"><g stroke="#9b4dff" stroke-width=".9" fill="#190427"><path d="M-6-16l-4-12 3-2 5 17zM-9-9l-7-14 3-2 8 16zM6-16l4-12-3-2-5 17zM9-9l7-14-3-2-8 16z"/><path fill="#07010d" stroke="#d8143f" d="M-7-12L0-9 7-12 3 0 8 17 2 10 0 20-3 10-8 16-3 0z"/><path fill="#e9e0f4" d="M0-13l4-5-1-5h-6l-1 5z"/><path fill="none" stroke="#f4eefc" stroke-width="1.3" d="M-4-34v8q0 3 4 3t4-3v-8M0-23v4"/></g><circle cy="-18" r="1.3" fill="#d8143f"/><path class="cr" fill="none" stroke="#ff9ec4" stroke-width="1.2" d="M-11-30Q0-42 11-30M-8-31l-3-5M0-36v-4M8-31l3-5"/></svg>';return n;}
function sync(ch,el){
 el.dataset.ahaId=ch.instanceId;var mel=el.querySelector(":scope>.ph-mel");
 if(ch.characterId!=="wuwa.phrolova")return;
 var m=ch.metadata,live=!!ch.alive&&!ch.defeated,v=m.phM||0,emp=m.phE||0,prev=el.phPrev,off=fxLevel()==="off",summoned=live&&!!m.phOn&&!el.phGone;
 var amb=el.querySelector(":scope>.ph-amb"),mini=el.querySelector(":scope>.ph-sum");
 if(!el.style.position)el.style.position="relative";
 if(!live){if(mel)mel.remove();mel=null;}else{if(!mel){mel=D.createElement("div");mel.className="ph-mel";mel.appendChild(D.createElement("i"));el.appendChild(mel);}mel.firstChild.style.width=v+"%";}
 if(!live||off){if(amb)amb.remove();}else{if(!amb){amb=ambient();el.appendChild(amb);for(var i=0;i<3;i++){var n=D.createElement("span");n.className="ph-n";n.setAttribute("aria-hidden","true");n.textContent=["♪","♫","♩"][i];n.style.cssText="left:"+[4,58,84][i]+"%;top:"+[52,6,46][i]+"%;animation-delay:-"+i*1.6+"s;z-index:4";el.appendChild(n);var sh=D.createElement("span");sh.className="ph-s";sh.setAttribute("aria-hidden","true");sh.style.cssText="left:"+[-3,97,70][i]+"%;top:"+[24,62,-6][i]+"%;animation-delay:-"+i*.9+"s;z-index:4";el.appendChild(sh);}}
  var tier=v>=80?2:v>=50?1:0;amb.classList.toggle("ph-t1",tier===1);amb.classList.toggle("ph-t2",tier===2);el.querySelectorAll(":scope>.ph-s").forEach(function(s){s.style.opacity=tier===2?1:tier?.8:.45;s.style.animationDuration=[3.6,2.6,1.5][tier]+"s";});}
 if(!live||off)el.querySelectorAll(":scope>.ph-n,:scope>.ph-s").forEach(function(n){n.remove();});
 if(summoned&&!off){if(!mini){mini=miniSummon();el.appendChild(mini);}mini.classList.toggle("ma",emp>0);}else if(mini){mini.remove();}
 if(prev&&!off&&!calmOS()){if(live&&v>prev.v&&true)gain(ch.instanceId);if(live&&emp>prev.e){maestro(ch.instanceId,Math.max(1.6,(tail-performance.now())/1000));}if(prev.s&&!summoned&&ensure())vanish(seat(pos(ch.instanceId)));}
 el.phPrev={v:v,e:emp,s:summoned};
}
function maestro(id,wait){add(wait,1.2,function(t){var me=pos(id),a=env(t,0,1.2,.15,.4);for(var i=0;i<10;i++){var k=(t*1.2+i/10)%1;note(me.x+Math.cos(i*2.4)*44,me.y+30-k*86,5,a*(1-k),i);}for(i=0;i<3;i++)arc(me.x,me.y+28-((t*1.3+i/3)%1)*60,48,12,i%2?CRIM:PINK,2,a);fermata(me.x,me.y-52,22,a,out(t*3));});}

/* ---------- combat-log routing: one group per attack, damage entries attached for targets and crits ---------- */
function run(evs,api){
 var groups=[],cur=null,cast=null;
 evs.forEach(function(e){var t=e.eventType;
  if(t==="ACTION_USED"){var k=/ult$/.test(e.skillId)?"ult":/skill$/.test(e.skillId)?"skill":"basic";cast=cur={k:k,actor:e.actorId,targets:k==="ult"?e.enemies:e.targetIds,hits:[],emp:false};groups.push(cur);}
  else if(t==="PH_HECATE"){cur={k:"hecate",actor:e.actorId,targets:e.targetIds,hits:[],emp:!!e.data.emp};groups.push(cur);}
  else if(t==="PH_FINALE"){cur={k:"finale",actor:e.actorId,targets:e.targetIds,hits:[],emp:true};groups.push(cur);}
  else if(t==="DAMAGE_DEALT"){if(cur&&cur.actor===e.actorId&&e.targetIds[0])cur.hits.push({id:e.targetIds[0],crit:!!e.data.isCrit});}
  else if(t==="SUMMON_CREATED"){if(cast&&cast.actor===e.actorId)cast.fresh=true;}
  else if(t==="SUMMON_EXPIRED"){var el=D.querySelector('#gaBattle [data-aha-id="'+e.actorId+'"]');if(el&&!el.phGone){el.phGone=true;var m=el.querySelector(":scope>.ph-sum");if(m){m.remove();if(!calmOS()&&ensure())vanish(seat(pos(e.actorId)));}}}
 });
 if(!groups.length||!ensure())return;
 var now=performance.now();if(tail<now||tail-now>6000)tail=now;
 groups.forEach(function(g){var delay=(tail-now)/1000,len=calmOS()?calm(g,delay,g.k):KINDS[g.k](g,delay);tail+=len*1000;});
}
W.PhrolovaVFX={sync:sync,run:run,cleanup:stop,active:function(){return acts.length}};
W.addEventListener("pagehide",stop);
if(W.GA_VFX)W.GA_VFX.register("wuwa.phrolova",{name:"PhrolovaVFX",ownUlt:true,types:["ACTION_USED","PH_HECATE","PH_FINALE","DAMAGE_DEALT","SUMMON_CREATED","SUMMON_EXPIRED"],run:run});
})();
