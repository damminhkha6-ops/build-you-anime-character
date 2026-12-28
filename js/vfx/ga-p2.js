/* VFX Phase 2: Castorice, Evernight, Hyacine, Lingsha. Chỉ hình ảnh, dùng tier của GaGfx. */
(function(W,D){
var cache={};
function tier(){return W.GaGfx?W.GaGfx.tier():"high"}
var TPL=new Map();
W.GA_html=function(el,h){var t=TPL.get(h);if(!t){t=D.createElement("template");t.innerHTML=h;if(h.length<4000){if(TPL.size>=200)TPL.delete(TPL.keys().next().value);TPL.set(h,t)}}el.appendChild(t.content.cloneNode(true))};
W.GaP2={tier:tier,
 /* sprite glow dựng một lần cho mỗi bộ màu */
 sprite:function(stops){var k=stops.join("|"),c=cache[k];if(c)return c;c=cache[k]=D.createElement("canvas");c.width=c.height=128;
  var x=c.getContext("2d"),q=x.createRadialGradient(64,64,0,64,64,64);for(var i=0;i<stops.length;i+=2)q.addColorStop(stops[i],stops[i+1]);x.fillStyle=q;x.fillRect(0,0,128,128);return c},
 /* LOW: vẽ khoảng 30fps; thời lượng vẫn tính theo đồng hồ */
 skip:function(cv,now){if(tier()!=="low")return false;if(cv._t&&now-cv._t<30)return true;cv._t=now;return false}};
var w=W.innerWidth;W.addEventListener("resize",function(){if(W.innerWidth===w)return;w=W.innerWidth;[].forEach.call(D.querySelectorAll("canvas.ga-p2"),function(c){c.remove()})});
})(window,document);