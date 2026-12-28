/* Firebase dùng chung cho Gacha Arena (cấu hình và cách đăng nhập giữ nguyên bản gốc) */
(function(){
"use strict";
const FIREBASE_CONFIG=window.AYC_FIREBASE_CONFIG||{
  apiKey:"AIzaSyBoLYt6R1KvH1V2y0S8HfQ-eFmx519BVb8",
  authDomain:"anime-character-online.firebaseapp.com",
  databaseURL:"https://anime-character-online-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId:"anime-character-online",
  appId:"1:117873627105:web:44d2a800bbb728b9a10ca0"
};
const SDK_URL="https://www.gstatic.com/firebasejs/10.12.2/";
const configured=()=>!!window.firebase||!Object.values(FIREBASE_CONFIG).some(v=>/YOUR_/.test(String(v)));
const E=(m,code)=>Object.assign(new Error(m),{code});
let fbReady=null;
function loadScript(src){return new Promise((res,rej)=>{const s=document.createElement("script");s.src=src;s.onload=res;s.onerror=()=>rej(E("Không tải được "+src,"sdk"));document.head.appendChild(s)})}
function ensureFirebase(){
  if(fbReady)return fbReady;
  fbReady=(async()=>{
    if(!window.firebase){
      if(!configured())throw E("Firebase chưa được cấu hình.","noconfig");
      for(const f of["app","auth","database"])await loadScript(SDK_URL+"firebase-"+f+"-compat.js");
    }
    if(!firebase.apps||!firebase.apps.length)firebase.initializeApp(FIREBASE_CONFIG);
    await new Promise(r=>{const off=firebase.auth().onAuthStateChanged(()=>{setTimeout(()=>off(),0);r()})});
    if(!firebase.auth().currentUser)await firebase.auth().signInAnonymously();
  })().catch(e=>{fbReady=null;throw e});
  return fbReady;
}
window.AycFirebase={ensure:ensureFirebase,load:loadScript,sdk:SDK_URL};
})();
