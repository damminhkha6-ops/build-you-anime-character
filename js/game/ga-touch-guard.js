
(function(){
  var ROOTS="#nvGachaHub,#gaBattle,#gaPve,#gaPvp,#gaOn,#gaOnBar,#gaColl,#gaSkills,#gaRank,#gaRkBar,#gaAcc,#gaShop";
  var ONCE=".pv-go,.pp-go,.ga-ready,.ga-leave,.ga-retry,#gaShop button";
  var g=null,scroller=null,scrolledAt=0,last=null,lastAt=0,P={capture:true,passive:true};
  function inArena(t){return t&&t.closest&&t.closest(ROOTS)}
  addEventListener("scroll",function(e){scroller=e.target;scrolledAt=performance.now();if(g&&scroller.contains&&scroller.contains(g.t))g.drag=true},P);
  addEventListener("pointerdown",function(e){
    if(!e.isPrimary)return;g=null;
    if(e.pointerType==="mouse"||!inArena(e.target))return;
    // chạm để dừng quán tính cuộn: không tính là bấm
    var fling=!!(scroller&&scroller.contains&&scroller.contains(e.target)&&performance.now()-scrolledAt<90);
    g={t:e.target,x:e.clientX,y:e.clientY,drag:fling};
  },P);
  function move(e){if(g&&e.isPrimary&&Math.hypot(e.clientX-g.x,e.clientY-g.y)>10)g.drag=true}
  addEventListener("pointermove",move,P);
  addEventListener("pointerup",move,P);
  addEventListener("pointercancel",function(e){if(g&&e.isPrimary)g.drag=true},P);
  addEventListener("click",function(e){
    if(!e.detail||!inArena(e.target))return; // bàn phím và click() bằng code đi qua
    var block=g&&g.drag;g=null;
    var b=e.target.closest(ONCE),now=performance.now();
    if(b){if(b===last&&now-lastAt<600)block=true;else if(!block){last=b;lastAt=now}}
    if(block){e.preventDefault();e.stopImmediatePropagation()}
  },true);
  if(window.visualViewport)visualViewport.addEventListener("resize",function(){
    var a=document.activeElement;
    if(a&&a.matches("input,textarea")&&inArena(a))a.scrollIntoView({block:"nearest"});
  });
})();
