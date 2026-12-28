/* LOWPERF: trần hạt trang trí cho mọi lớp hiệu ứng, mọi nhân vật. Tắt riêng: localStorage.gaFxBudget="0" */
(function(W,D){
try{if(localStorage.getItem("gaFxBudget")==="0")return}catch(e){}
var CAP=40,ROOT="[aria-hidden=true],.znx,.hyfx,.slfx-cv,.sara-vfx-layer,.fu-vfx,.bi-vfx,.spkfx,.yaoguang-vfx-layer,.asmo-fx",use=new WeakMap(),stat={seen:0,hidden:0};
function one(n){
 if(!/^(DIV|I|B|SPAN|EM|S|U)$/.test(n.tagName)||n.childElementCount||n.onanimationend||n.textContent.trim().length>2)return;
 var r=n.parentElement&&n.parentElement.closest(ROOT);if(!r||n.closest(".ga-card,button,[class*=num]")||/inset|100%/.test(n.style.cssText))return;
 var now=performance.now(),u=use.get(r);if(!u||now-u.t>1500)use.set(r,u={t:now,n:0});
 stat.seen++;if(++u.n>CAP){n.style.display="none";stat.hidden++}}
var mo=new MutationObserver(function(L){if(!(W.GaGfx&&GaGfx.lowPerf())||!D.getElementById("gaBattle"))return;
 for(var i=0;i<L.length;i++){var a=L[i].addedNodes;for(var j=0;j<a.length;j++){var n=a[j];if(n.nodeType!==1||!n.isConnected)continue;
  if(n.childElementCount){var k=n.querySelectorAll("div,i,b,span,em,s,u");for(var z=0;z<k.length;z++)one(k[z])}else one(n)}}});
function go(){mo.observe(D.body,{childList:true,subtree:true})}
if(D.body)go();else D.addEventListener("DOMContentLoaded",go);
W.GaFxBudget=stat})(window,document);