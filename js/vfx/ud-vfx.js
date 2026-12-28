
/* Ultimate Dummy VFX: chỉ hiển thị, không đụng trạng thái trận */
(function(W,D){
var C='#38d9ff',P='#a45cff',G='#ffd66b',R='#ff3d6e',layer,raf;
var still=function(){return !!(W.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches);};
var small=function(){return innerWidth<700;};
var st=D.createElement('style');st.textContent=
'#udfx{position:fixed;inset:0;pointer-events:none;z-index:2147483500;overflow:hidden}#udfx>*{position:absolute;box-sizing:border-box;opacity:0}'+
'#udfx .t{white-space:nowrap;font:900 clamp(20px,6vw,44px)/1.2 system-ui,sans-serif;letter-spacing:.14em;color:#fff;text-align:center;text-shadow:0 0 8px #38d9ff,0 0 24px #a45cff;left:0;width:100%}'+
'#udfx .s{font-size:12px;color:#ffd66b}'+
'.ga-card.ud-s1{box-shadow:0 0 14px 2px #38d9ff!important}.ga-card.ud-s2{box-shadow:0 0 18px 4px #a45cff,inset 0 0 14px #a45cff!important}.ga-card.ud-s3{box-shadow:0 0 24px 6px #ffd66b,inset 0 0 18px #ff3d6e!important}'+
'.ga-card[class*="ud-s"] .ga-art{outline:2px dashed #ffd66b;outline-offset:2px}'+
'.ga-card.ud-weak{outline:2px dashed #ff3d6e;outline-offset:-4px}.ga-card.ud-weak::before{content:"▼ DMG -15%";position:absolute;right:2px;top:2px;font:800 10px system-ui;background:#4a0820;color:#ff9ab2;padding:1px 4px;z-index:2}';
D.head.appendChild(st);
function clear(){if(layer)layer.remove();layer=null;cancelAnimationFrame(raf);raf=0;}
function watch(){raf=requestAnimationFrame(function(){if(!D.getElementById('gaBattle')||!layer||!layer.firstChild)clear();else watch();});}
function L(){if(!layer||!layer.isConnected){layer=D.body.appendChild(D.createElement('div'));layer.id='udfx';}if(!raf)setTimeout(function(){if(!raf&&layer)watch();});return layer;}
function add(css,frames,ms,delay,cls,text){var n=D.createElement('div');n.style.cssText=css;if(cls)n.className=cls;if(text)n.textContent=text;L().appendChild(n);
 if(!n.animate){n.remove();return n;}var a=n.animate(frames,{duration:ms,delay:delay||0,easing:'cubic-bezier(.2,.7,.3,1)',fill:'both'});a.onfinish=a.oncancel=function(){n.remove();};return n;}
function box(p,w,h){return 'left:'+(p.x-w/2)+'px;top:'+(p.y-h/2)+'px;width:'+w+'px;height:'+h+'px;';}
function pop(a,b,r,r2){return [{opacity:0,transform:'scale('+a+') rotate('+(r||0)+'deg)'},{opacity:1,offset:.3},{opacity:0,transform:'scale('+b+') rotate('+(r2||0)+'deg)'}];}
/* vòng cơ khí: răng cưa conic + mask */
function gear(p,s,col,d,ms,spin,from,to){add(box(p,s,s)+'border-radius:50%;background:repeating-conic-gradient('+col+' 0 9deg,transparent 9deg 15deg,'+col+' 15deg 17deg,transparent 17deg 30deg);-webkit-mask:radial-gradient(closest-side,transparent 78%,#000 80%);mask:radial-gradient(closest-side,transparent 78%,#000 80%)',pop(from||.5,to||1.2,0,spin||120),ms||900,d);}
function wave(p,s,col,d,ms){add(box(p,s,s)+'border-radius:50%;border:3px solid '+col+';box-shadow:0 0 18px '+col+',inset 0 0 18px '+col,pop(.1,2),ms||600,d);}
function core(p,s,col,d,ms){add(box(p,s,s)+'border-radius:50%;background:radial-gradient(#fff 0 18%,'+col+' 45%,transparent 70%)',[{opacity:0,transform:'scale(.2)'},{opacity:1,transform:'scale(.8)',offset:.3},{opacity:.6,transform:'scale(.55)',offset:.5},{opacity:1,transform:'scale(1.15)',offset:.75},{opacity:0,transform:'scale(.3)'}],ms||700,d);}
/* tia: lõi trắng, viền màu, phóng từ a tới b */
function beam(a,b,w,col,d,ms){var x=b.x-a.x,y=b.y-a.y,n=Math.hypot(x,y),r='rotate('+Math.atan2(y,x)+'rad) ';
 add('left:'+a.x+'px;top:'+(a.y-w/2)+'px;width:'+n+'px;height:'+w+'px;transform-origin:0 50%;border-radius:'+w+'px;background:linear-gradient(transparent,'+col+' 30%,#fff 50%,'+col+' 70%,transparent)',[{opacity:0,transform:r+'scale(0,.3)'},{opacity:1,transform:r+'scale(1,1)',offset:.35},{opacity:1,transform:r+'scale(1,.7)',offset:.65},{opacity:0,transform:r+'scale(1,.05)'}],ms||500,d);}
function lock(p,col,d,ms,label){var s=small()?64:90,c='linear-gradient('+col+','+col+')';
 add(box(p,s,s)+'background:'+[['0 0','18px 3px'],['0 0','3px 18px'],['100% 0','18px 3px'],['100% 0','3px 18px'],['0 100%','18px 3px'],['0 100%','3px 18px'],['100% 100%','18px 3px'],['100% 100%','3px 18px']].map(function(q){return c+' '+q[0]+'/'+q[1]+' no-repeat';}).join(),[{opacity:0,transform:'scale(2) rotate(45deg)'},{opacity:1,transform:'none',offset:.4},{opacity:1,transform:'none',offset:.85},{opacity:0,transform:'scale(.8)'}],ms||700,d);
 if(label)add('left:'+(p.x-60)+'px;top:'+(p.y+s/2)+'px;width:120px;text-align:center;font:800 10px monospace;color:'+col+';text-shadow:0 0 4px #000',[{opacity:0},{opacity:1,offset:.3},{opacity:1,offset:.8},{opacity:0}],ms||700,d,'',label);}
function shards(p,col,d,n,far){n=small()?Math.ceil(n/2):n;for(var i=0;i<n;i++){var a=i/n*6.283+Math.random(),r=far*(.6+Math.random()*.6);add(box(p,8,18)+'background:linear-gradient(#fff,'+col+');clip-path:polygon(50% 0,100% 70%,50% 100%,0 60%)',[{opacity:0,transform:'none'},{opacity:1,offset:.1},{opacity:0,transform:'translate('+Math.cos(a)*r+'px,'+Math.sin(a)*r+'px) rotate('+(a*3)+'rad) scale(.3)'}],650,d);}}
/* mạch điện chạy quanh một điểm */
function circuit(p,col,d,ms){for(var i=0;i<8;i++){var r=i*45,l=small()?46:70;add('left:'+p.x+'px;top:'+(p.y-1)+'px;width:'+l+'px;height:3px;transform-origin:0 50%;background:linear-gradient(90deg,transparent,'+col+' 60%,#fff)',[{opacity:0,transform:'rotate('+r+'deg) translateX('+l+'px) scaleX(.2)'},{opacity:1,offset:.5},{opacity:0,transform:'rotate('+r+'deg) translateX(0) scaleX(1)'}],ms||500,(d||0)+i*25);}}
function hit(p,col,d,big){core(p,big?170:100,col,d,450);wave(p,big?130:80,col,d,550);wave(p,big?90:50,'#fff',d+90,450);shards(p,col,d,big?16:8,big?120:70);}
function dim(ms,a,d){add('inset:0;background:radial-gradient(circle,rgba(8,10,35,.5),#02030a)',[{opacity:0},{opacity:a,offset:.15},{opacity:a,offset:.75},{opacity:0}],ms,d);}
function title(t,y,d,ms,cls){add('top:'+y,[{opacity:0,transform:'scaleX(2)',clipPath:'inset(48% 0)'},{opacity:1,transform:'none',clipPath:'inset(0)',offset:.25},{opacity:1,offset:.8},{opacity:0,transform:'translateY(-10px)'}],ms,d,'t'+(cls?' '+cls:''),t);}
function scan(col,d){add('left:0;top:0;width:100%;height:3px;background:'+col+';box-shadow:0 0 16px 4px '+col,[{opacity:0,transform:'none'},{opacity:.9,offset:.1},{opacity:0,transform:'translateY(100vh)'}],700,d);}
function card(id){return D.querySelector('#gaBattle [data-aha-id="'+id+'"]');}
function pos(id){var e=card(id);if(!e)return null;var r=e.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height};}
function play(name,me,ids){
 var a=pos(me),T=(ids||[]).map(pos).filter(Boolean);if(!a)return;
 if(still()){(T.length?T:[a]).forEach(function(p){lock(p,name==='ult'?G:C,0,900,name.replace('_',' ').toUpperCase());});return;}
 if(name==='ult_charge'){dim(1500,.55);title('SYSTEM OVERDRIVE','12%',0,1400);title('CHARGING · ULTIMATE IMPACT','19%',150,1300,'s');
  for(var i=0;i<3;i++)gear(a,110+i*60,[C,P,G][i],i*140,1200,i%2?-200:200,.4,1.15);
  for(var k=0,n=small()?6:12;k<n;k++){var q=k/n*6.283;beam({x:a.x+Math.cos(q)*240,y:a.y+Math.sin(q)*240},a,6,k%2?C:P,200+k*45,520);}
  circuit(a,G,500,700);core(a,150,P,600,900);return;}
 if(name==='ult'){dim(2100,.65);title('ULTIMATE IMPACT','11%',0,1500);
  gear(a,230,P,0,1100,180,.3,1.3);gear(a,160,G,80,1000,-220,.3,1.2);circuit(a,C,0,500);core(a,190,P,100,800);
  T.forEach(function(p,i){lock(p,R,150+i*60,850,'⚠ TARGET '+(i+1));beam(a,p,2,R,250+i*40,450);});
  wave(a,200,'#fff',650,500);
  T.forEach(function(p,i){var d=700+i*70;beam(a,p,small()?30:46,i%2?P:C,d,600);beam(a,p,10,G,d+60,550);hit(p,i%2?P:C,d+230,true);gear(p,120,G,d+260,600,90,.3,1.4);});
  wave(a,Math.max(innerWidth,innerHeight)*.6,P,900,800);
  T.forEach(function(p){circuit(p,P,1300,800);});return;}
 if(name==='skill'){var m=T[0]||a;dim(1200,.35);title('SHOCKWAVE','14%',0,900);circuit(a,C,0);gear(a,130,C,0,650,160);core(a,100,C,80,500);
  T.forEach(function(p,i){lock(p,C,130+i*60,600,i?'SPLASH':'PRIMARY');});
  beam(a,m,22,C,380,450);hit(m,C,560,true);
  T.slice(1).forEach(function(p){beam(m,p,12,G,680,400);hit(p,G,820);});wave(m,240,C,620,700);return;}
 /* basic: Dummy Strike = giáo ray điện từ */
 T.forEach(function(p){
  var dx=p.x-a.x,dy=p.y-a.y,len=Math.hypot(dx,dy)||1,ux=dx/len,uy=dy/len,ang=Math.atan2(dy,dx),sz=small()?.75:1,i,k;
  function at(x,y){return{x:x,y:y};}
  function mv(o,s){return 'translate('+(dx*o)+'px,'+(dy*o)+'px) rotate('+ang+'rad) scale('+s+')';}
  dim(1700,.4);
  /* 1. nạp: hạt hút vào lõi, mạch sáng, hai bánh răng ngược chiều */
  for(i=0;i<10;i++){k=i*.628;add(box(a,22,4)+'background:linear-gradient(90deg,transparent,#fff,'+G+')',[{opacity:0,transform:'translate('+Math.cos(k)*110+'px,'+Math.sin(k)*110+'px) rotate('+k+'rad)'},{opacity:1,offset:.4},{opacity:0,transform:'rotate('+k+'rad) scale(.2)'}],420,i*18);}
  circuit(a,C,0,420);gear(a,120*sz,G,0,700,200,1.5,.6);gear(a,80*sz,C,60,650,-240,1.6,.6);core(a,120*sz,G,150,600);
  /* 2. khóa: đường ngắm chạy tới, khung ngắm siết lại */
  beam(a,p,3,R,260,520);lock(p,G,330,620,'TARGET LOCKED');gear(p,150*sz,R,330,520,-160,1.5,.6);
  /* 3. phóng: đầu giáo kim loại + 4 bóng mờ, vệt ray */
  var w=170*sz,h=60*sz;
  beam(a,p,16*sz,C,760,420);beam(a,p,4,G,790,450);
  for(i=4;i>=0;i--)add(box(a,w,h)+'background:linear-gradient(90deg,transparent,'+P+' 30%,'+C+' 65%,#fff);clip-path:polygon(0 50%,35% 30%,55% 0,62% 28%,100% 50%,62% 72%,55% 100%,35% 70%);filter:drop-shadow(0 0 8px '+C+')',[{opacity:0,transform:mv(0,.4)},{opacity:1-i*.18,transform:mv(.08,1.2),offset:.15,easing:'ease-in'},{opacity:1-i*.18,transform:mv(1,1)},{opacity:0,transform:mv(1.04,.3)}],380,720+i*30);
  wave(at(a.x+ux*40,a.y+uy*40),90*sz,G,740,320);
  /* 4. va chạm: chớp chữ X, khiên lục giác vỡ, sóng mặt đất */
  core(p,200*sz,C,990,380);
  [-1,1].forEach(function(s){add(box(p,240*sz,10)+'background:linear-gradient(90deg,transparent,'+G+',#fff,'+G+',transparent)',[{opacity:0,transform:'rotate('+s*38+'deg) scaleX(.1)'},{opacity:1,transform:'rotate('+s*38+'deg)',offset:.25},{opacity:0,transform:'rotate('+s*38+'deg) scale(1.3,.1)'}],420,990);});
  add(box(p,130*sz,130*sz)+'background:'+C+';clip-path:polygon(50% 0,93% 25%,93% 75%,50% 100%,7% 75%,7% 25%,50% 0,50% 8%,14% 29%,14% 71%,50% 92%,86% 71%,86% 29%,50% 8%)',pop(.4,1.7,0,30),480,990);
  shards(p,G,990,18,130*sz);shards(p,C,1050,10,80*sz);
  [0,110].forEach(function(t){add(box(at(p.x,p.y+(p.h||90)*.45),170*sz,44*sz)+'border:3px solid '+(t?P:G)+';border-radius:50%;box-shadow:0 0 14px '+P,pop(.2,1.6),550,1010+t);});
  var e=(ids||[]).map(card).filter(Boolean)[T.indexOf(p)];
  if(e&&e.animate)e.animate([0,-9,8,-6,4,0].map(function(v){return{translate:(ux*Math.abs(v)+v*.3)+'px '+(uy*Math.abs(v))+'px'};}),{duration:320,delay:990});
  /* 5. dư âm: tia điện giật quanh mục tiêu, mạch tắt dần */
  for(i=0;i<6;i++){k=i*1.05+.4;add(box(at(p.x+Math.cos(k)*44*sz,p.y+Math.sin(k)*44*sz),46*sz,14)+'background:'+(i%2?C:P)+';clip-path:polygon(0 45%,25% 0,45% 60%,70% 15%,100% 50%,70% 45%,45% 100%,25% 35%)',[{opacity:0,transform:'rotate('+(k+1.57)+'rad)'},{opacity:1,offset:.2},{opacity:.1,offset:.4},{opacity:.9,offset:.6},{opacity:0,transform:'rotate('+(k+1.8)+'rad) scale(.5)'}],600,1150+i*45);}
  circuit(p,P,1200,650);
 });}
function enter(el){requestAnimationFrame(function(){var p=pos(el.dataset.ahaId);if(!p||still())return;
 dim(2300,.85);scan(C,100);scan(P,350);title('ULTIMATE DUMMY','13%',900,1400);title('COMBAT SYSTEM ONLINE','21%',1100,1200,'s');
 /* 4 tấm giáp ghép lại */
 [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(function(k,i){add('left:'+(p.x+(k[0]<0?-p.w/2:0))+'px;top:'+(p.y+(k[1]<0?-p.h/2:0))+'px;width:'+p.w/2+'px;height:'+p.h/2+'px;border:2px solid '+G+';background:linear-gradient(135deg,#38d9ff55,#a45cff33);clip-path:polygon(12% 0,100% 0,100% 88%,88% 100%,0 100%,0 12%)',[{opacity:0,transform:'translate('+k[0]*130+'px,'+k[1]*90+'px) rotate('+k[0]*k[1]*40+'deg)'},{opacity:1,transform:'none',offset:.55},{opacity:1,offset:.8},{opacity:0,transform:'scale(1.15)'}],1100,250+i*90);});
 circuit(p,C,800,600);gear(p,190,C,600,1300,200);gear(p,130,G,700,1200,-200);core(p,120,P,900,900);wave(p,260,C,1600,700);
 var w=Math.min(420,innerWidth*.8),x=(innerWidth-w)/2;
 add('left:'+x+'px;top:27%;width:'+w+'px;height:10px;transform-origin:0 0;border:1px solid '+G+';background:repeating-linear-gradient(90deg,#ff3d6e 0 14px,#a45cff 14px 16px)',[{opacity:0,transform:'scaleX(0)'},{opacity:1,transform:'scaleX(1)',offset:.6},{opacity:1,offset:.85},{opacity:0}],1200,1200);});}
function die(el){var p=pos(el.dataset.ahaId);if(!p)return;if(still()){lock(p,R,0,900,'OFFLINE');return;}
 dim(2000,.55);for(var i=0;i<5;i++)core(p,110,i%2?R:C,i*130,200);circuit(p,R,100,700);
 for(var y=0,n=small()?6:10;y<n;y++){var h=p.h/n;add('left:'+(p.x-p.w/2)+'px;top:'+(p.y-p.h/2+y*h)+'px;width:'+p.w+'px;height:'+(h-2)+'px;background:linear-gradient(90deg,'+C+'aa,'+P+'66)',[{opacity:0,transform:'none'},{opacity:1,offset:.15},{opacity:0,transform:'translateX('+(y%2?-1:1)*(60+y*12)+'px) scaleX(.1)'}],800,600+y*55);}
 hit(p,G,850,true);wave(p,300,C,1100,800);title('SYSTEM OFFLINE','13%',900,1100);}
var lastBattle=null;
function sync(ch,el){
 if(ch.characterId!=='boss.ultimate-dummy'){el.classList.toggle('ud-weak',!ch.defeated&&(ch.statusEffects||[]).some(function(e){return e.effectId==='dum_weak';}));return;}
 el.dataset.ahaId=ch.instanceId;var b=el.closest('#gaBattle');if(!b)return;
 if(b!==lastBattle){clear();lastBattle=b;delete el.dataset.udDead;delete el.dataset.udS;if(!ch.defeated)enter(el);}
 var hp=ch.currentHP!=null?ch.currentHP:ch.hp,f=hp/ch.maxHP,s=ch.defeated?0:f>.66?1:f>.33?2:3;
 ['ud-s1','ud-s2','ud-s3'].forEach(function(c,i){el.classList.toggle(c,s===i+1);});
 if(s>1&&+el.dataset.udS<s&&!still()){var p=pos(ch.instanceId);if(p){var col=s===2?P:G;gear(p,170,col,0,900,200);wave(p,160,col,200);circuit(p,col,0,700);shards(p,col,200,12,100);}}
 el.dataset.udS=s;
 if(ch.defeated&&!el.dataset.udDead){el.dataset.udDead=1;die(el);}
}
var V=W.CartVFX;if(V&&V.sync){var s0=V.sync;V.sync=function(ch,el){s0.apply(this,arguments);try{sync(ch,el);}catch(e){console.warn('[UD VFX]',e);}};}
W.UDFX={play:play,clear:clear,sync:sync};
})(window,document);
