
(function(){var I=window.I18N;document.querySelectorAll("#nvGachaHub button:not(.ga-rank):not(.ga-ch):not(.nv-back):not([data-nv-resume])").forEach(function(b){
var t=(I&&I.source?I.source(b):b).textContent;
var k=/pve|start battle/i.test(t)?"pve":/local/i.test(t)?"pvp":/shop/i.test(t)?"shop":/collection/i.test(t)?"coll":/online|match/i.test(t)?"online":"";
if(k)b.setAttribute("data-th",k);});})();
