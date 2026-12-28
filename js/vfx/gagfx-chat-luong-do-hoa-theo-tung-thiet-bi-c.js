/* GaGfx: chất lượng đồ họa theo từng thiết bị, chỉ tác động hình ảnh */
(function(W,D){
var K="gaGfxQuality",M=["auto","low","medium","high"],L=["low","medium","high"],mode="auto",
 auto=((navigator.deviceMemory||8)<=4||(navigator.hardwareConcurrency||8)<=4)?1:2,dbg=false,raf=0,t0=0,last=0,n=0,bad=0,good=0,changed=0,box=null;
try{var v=localStorage.getItem(K);if(M.indexOf(v)>=0)mode=v}catch(e){}
function tier(){return mode==="auto"?L[auto]:mode}
function battle(){return D.getElementById("gaBattle")}
var de=Object.getOwnPropertyDescriptor(W,"devicePixelRatio");
if(de&&de.get&&de.configurable)Object.defineProperty(W,"devicePixelRatio",{configurable:true,get:function(){
 var r=de.get.call(W),t=tier();if(!battle())return r;if(lp())return Math.min(r,deep?.85:1);if(t==="high")return r;return Math.min(r,t==="low"?1:1.25)}});
/* LOWPERF: rollback bằng localStorage.gaLowPerf="0" rồi tải lại trang */
var LP=true,deep=false,slow=0,worst=0;try{LP=localStorage.getItem("gaLowPerf")!=="0"}catch(e){}
function lp(){if(!LP)return false;if(tier()==="low")return true;var F=fx();return !!(F&&F.get()==="off")}
function apply(){var h=D.documentElement;h.setAttribute("data-gfx",tier());h.classList.toggle("ga-lp",lp())}
function loop(now){
 raf=0;if(!dbg&&!(mode!=="high"&&battle()))return;
 if(!t0||now-last>500){t0=now;n=0;worst=0}else{n++;worst=Math.max(worst,now-last)}last=now;
 if(now-t0>=1000){var fps=n*1000/(now-t0);apply();
  if(battle()&&lp()){slow=fps<24?slow+1:0;if(slow>=3)deep=true}
  if(mode==="auto"&&battle()){
   if(fps<40){bad++;good=0}else if(fps>55){good++;bad=0}else bad=good=0;
   if(now-changed>10000){if(bad>=3&&auto>0){auto--;changed=now;bad=0;apply()}else if(good>=15&&auto<2){auto++;changed=now;good=0;apply()}}}
  if(box)box.textContent="FPS "+fps.toFixed(0)+" · "+(1000/fps).toFixed(1)+" ms\nParticle DOM "+D.querySelectorAll(".fxe").length+
   "\nCanvas "+D.getElementsByTagName("canvas").length+"\nAnimation "+(D.getAnimations?D.getAnimations().filter(function(a){return a.playState==="running"}).length:"?")+
   "\nGfx "+mode+" → "+tier()+(lp()?" · LOWPERF":"")+"\nDPR "+W.devicePixelRatio+" · khung tệ nhất "+worst.toFixed(0)+" ms";
  t0=now;n=0;worst=0}
 start()}
function start(){if(!raf)raf=requestAnimationFrame(loop)}
setInterval(function(){if(!D.hidden&&!raf&&(dbg||mode!=="high"&&battle())){t0=0;start()}if(!battle()){deep=false;slow=0}},1000);
function set(m){if(M.indexOf(m)<0)return;mode=m;bad=good=0;try{localStorage.setItem(K,m)}catch(e){}apply();dispatchEvent(new Event("resize"))}
function debug(on){dbg=on;if(on&&!box){box=D.createElement("pre");box.style.cssText="position:fixed;left:4px;top:4px;z-index:2147483647;pointer-events:none;margin:0;padding:6px;font:11px monospace;background:#000c;color:#7f7";D.body.appendChild(box);start()}else if(!on&&box){box.remove();box=null}}
var NK="gaHideNums",hide=false;try{hide=localStorage.getItem(NK)==="1"}catch(e){}
D.documentElement.classList.toggle("ga-nonum",hide);
function fx(){var v=W.GachaArena&&W.GachaArena.CombatVFX;return v&&v.Settings}
function mount(btn){
 if(!btn||!btn.parentNode||btn.parentNode.querySelector(".ga-gfx"))return;
 var F=fx();btn.style.display="none";
 try{if(F&&localStorage.getItem("gaFxLevel")==="reduced")F.set("full")}catch(e){}
 var s=D.createElement("select");s.className="ga-gfx";s.setAttribute("aria-label","Hiệu ứng và chất lượng đồ họa");
 M.concat(F?["off","debug"]:["debug"]).forEach(function(m){var o=D.createElement("option");o.value=m;o.textContent=m==="debug"?"Debug FPS bật/tắt":m==="off"?"FX: TẮT":"FX: "+m.toUpperCase();s.appendChild(o)});
 function show(){s.value=F&&F.get()==="off"?"off":mode}
 show();s.onchange=function(){var v=s.value;
  if(v==="debug")debug(!dbg);else if(v==="off")F.set("off");else{if(F)F.set("full");set(v)}
  show();if(btn.onclick){var keep=F&&F.get();btn.onclick();if(F)F.set(keep==="off"?"off":"full")}apply()};
 var t=D.createElement("button");t.type="button";t.className="ga-fxbtn ga-numbtn";
 function label(){t.textContent=hide?"Số: TẮT":"Số: BẬT";t.setAttribute("aria-pressed",String(!hide))}
 t.onclick=function(){hide=!hide;try{localStorage.setItem(NK,hide?"1":"0")}catch(e){}D.documentElement.classList.toggle("ga-nonum",hide);label()};
 label();btn.parentNode.insertBefore(s,btn.nextSibling);btn.parentNode.insertBefore(t,s.nextSibling)}
var hits=[];function allow(cls,count){var t=tier(),now=Date.now();hits.push(now);while(hits.length>60||now-hits[0]>600)hits.shift();
 if(lp()&&count>=48&&!/num/.test(cls))return false;
 if(!/^(fx-)?(flow|gather|circle|petfx|p |bolt)/.test(cls))return true;var cap=lp()?18:t==="low"?30:t==="medium"?70:110;if(hits.length>40)cap=Math.round(cap*.6);return count<cap}
/* LOW: tắt glow/filter của canvas khi đang đánh */
var C2=W.CanvasRenderingContext2D&&W.CanvasRenderingContext2D.prototype;
if(C2)[["shadowBlur",0],["filter","none"]].forEach(function(p){var d=Object.getOwnPropertyDescriptor(C2,p[0]);if(!d||!d.set||!d.configurable)return;
 Object.defineProperty(C2,p[0],{configurable:true,enumerable:d.enumerable,get:d.get,set:function(v){d.set.call(this,tier()==="low"&&battle()?p[1]:v)}})});
apply();W.GaGfx={lowPerf:lp,set:set,tier:tier,mount:mount,allow:allow,debug:debug};
})(window,document);