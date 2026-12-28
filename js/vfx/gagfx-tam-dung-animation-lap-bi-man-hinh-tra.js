/* GaGfx: tạm dừng animation lặp bị màn hình trận đấu che kín */
(function(){
var held=[],inner=[];
function covers(b){if(!b||getComputedStyle(b).position!=="fixed")return false;var r=b.getBoundingClientRect();return r.width>=innerWidth-2&&r.height>=innerHeight*.95}
function fixed(el){for(;el&&el!==document.body;el=el.parentElement)if(getComputedStyle(el).position==="fixed")return true;return false}
setInterval(function(){
 if(document.hidden||!document.getAnimations)return;
 var b=document.getElementById("gaBattle");
 var lp=window.GaGfx&&GaGfx.lowPerf();
 if(b){[].forEach.call(b.querySelectorAll("img"),function(i){if(!i._dec&&i.decode){i._dec=1;i.decode().catch(function(){})}})}
 if(lp&&b)document.getAnimations().forEach(function(a){var t=a.effect&&a.effect.target;if(t&&a.playState==="running"&&b.contains(t)&&a.effect.getTiming().iterations===Infinity){a.pause();inner.push(a)}});
 else if(inner.length){inner.forEach(function(a){if(a.playState==="paused")a.play()});inner=[]}
 inner=inner.filter(function(a){return a.effect&&a.effect.target&&a.effect.target.isConnected});
 if(!covers(b)){held.forEach(function(a){if(a.playState==="paused")a.play()});held=[];return}
 document.getAnimations().forEach(function(a){
  var t=a.effect&&a.effect.target;
  if(!t||a.playState!=="running"||a.effect.getTiming().iterations!==Infinity||b.contains(t)||t.contains(b)||fixed(t))return;
  a.pause();held.push(a)});
},1000);
})();