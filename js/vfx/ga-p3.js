/* VFX Phase 3: Cartethyia, Changli, Zani, Lupa. Chỉ hình ảnh. */
window.GaP3=function(box,cls,want){var t=window.GaGfx?window.GaGfx.tier():"high",cap=t==="low"?20:t==="medium"?36:64;
 if(t==="medium")want=Math.ceil(want*.7);return Math.max(0,Math.min(want,cap-box.getElementsByClassName(cls).length))};