// MILITARY FORCE MDT — Firebase Auth + Firestore + callable Cloud Functions
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import { getFirestore, doc, setDoc, getDoc, collection, query, where, getDocs, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-functions.js";

const firebaseConfig = {
  apiKey: "AIzaSyC4GGL1MYyACRi_eD013Io7Tvzgr5QDxK4",
  authDomain: "newhaven-a0beb.firebaseapp.com",
  projectId: "newhaven-a0beb",
  storageBucket: "newhaven-a0beb.firebasestorage.app",
  messagingSenderId: "276712471898",
  appId: "1:276712471898:web:2ff195af8ca8c47a6a8763"
};
const $ = id => document.getElementById(id);
const ranks = ["PVT","PV2","PFC","SPC","CPL","SGT","SSG","SFC","MSG","1SG","SGM","CSM","2LT","1LT","CPT","MAJ","LTC","COL","BG","MG","LTG","GEN"];
const titles = {dashboard:"لوحة القيادة",applications:"طلبات الانتساب",personnel:"شؤون الأفراد",reports:"التقارير",history:"الترقيات والعقوبات",requests:"الإجازات والشكاوى",ranks:"الرتب الأمريكية",regulations:"الأنظمة والتعليمات",permissions:"مصفوفة الصلاحيات",audit:"سجل العمليات الإدارية",commander:"لوحة القائد العام"};
const FULL_ACCESS = new Set(["admin","mtf_chief","mtf_deputy_chief"]);
let auth, db, functions, currentProfile = null;
const call = name => httpsCallable(functions, name);
function message(id, text, error=true) { const el=$(id); if(el){el.textContent=text;el.style.color=error?"#ff9999":"#8ee0b3";} }
function configured(){return firebaseConfig.apiKey.startsWith("PASTE_")||firebaseConfig.projectId.startsWith("PASTE_");}
function showLogin(){$("appShell").classList.add("hidden");$("loginScreen").classList.remove("hidden");}
function showPending(){
  $("appShell").classList.add("hidden"); $("loginScreen").classList.remove("hidden");
  $("loginScreen").innerHTML=`<div class="login-card"><div class="brand-center"><img class="sector-logo" src="./sector-logo.webp" alt="شعار MTF"><h2>الطلب قيد المراجعة</h2><small>MEMBERSHIP APPLICATION</small></div><p style="line-height:2;color:#d5dee6">حسابك مسجل، لكن طلب الانتساب لم تتم الموافقة عليه بعد. لا يمكنك دخول النظام قبل اعتماد الطلب من MTF CHIEF أو MTF DEPUTY CHIEF أو ADMIN.</p><button class="btn secondary" id="pendingLogout">تسجيل الخروج</button></div>`;
  const boot=document.createElement("button"); boot.className="btn secondary"; boot.textContent="تهيئة حساب مالك الموقع (ADMIN)"; boot.style.marginTop="10px";
  boot.onclick=async()=>{const secret=prompt("أدخل رمز تهيئة المالك الذي أعددته في Firebase Secret Manager:");if(!secret)return;try{await call("bootstrapOwner")({bootstrapSecret:secret});await auth.currentUser.getIdToken(true);await routeUser(auth.currentUser);}catch(e){alert(friendly(e));}};
  $("loginScreen").querySelector(".login-card").appendChild(boot);
  $("pendingLogout").onclick=()=>signOut(auth);
}
function go(view){if(!titles[view])return;document.querySelectorAll(".view").forEach(x=>x.classList.remove("active"));$("view-"+view)?.classList.add("active");document.querySelectorAll("#sideNav button").forEach(x=>x.classList.toggle("active",x.dataset.view===view));$("pageTitle").textContent=titles[view];}
function applyPermissions(profile){
  const full=FULL_ACCESS.has(profile.role);
  document.querySelectorAll("#sideNav [data-view]").forEach(b=>{
    const v=b.dataset.view;
    const allowed=full || ["dashboard","ranks","regulations"].includes(v);
    b.classList.toggle("hidden",!allowed);
  });
  document.querySelectorAll(".perm-manage,.perm-audit,.perm-commander").forEach(el=>el.classList.toggle("hidden",!full));
  $("applicationsNav").classList.toggle("hidden",!full);$("ownerRolePanel").classList.toggle("hidden",profile.role!=="admin");
  document.querySelectorAll("#appShell button[data-action]").forEach(b=>b.disabled=!full);
  if(!full){document.querySelectorAll(".view").forEach(x=>x.classList.remove("active"));$("view-dashboard").classList.add("active");}
}
function showApp(profile){
  currentProfile=profile; $("loginScreen").classList.add("hidden");$("appShell").classList.remove("hidden");
  $("userDisplay").textContent=profile.displayName||"منتسب";
  const roleNames={admin:"ADMIN • مالك الموقع",mtf_chief:"MTF CHIEF",mtf_deputy_chief:"MTF DEPUTY CHIEF",member:"MEMBER"};
  $("userMeta").textContent=(roleNames[profile.role]||"MEMBER")+" • "+(profile.rank||"—")+" • "+(profile.unit||"—");
  $("userAvatar").textContent=profile.role==="admin"?"AD":profile.role==="mtf_chief"?"CH":profile.role==="mtf_deputy_chief"?"DC":"MF";
  applyPermissions(profile); go(FULL_ACCESS.has(profile.role)?"applications":"dashboard");
  if(FULL_ACCESS.has(profile.role)) loadApplications();
}
async function routeUser(user){
  const snap=await getDoc(doc(db,"users",user.uid));
  if(!snap.exists()||snap.data().status!=="active"){showPending();return;}
  // The custom claim is the authorization source; profile data is display-only.
  await user.getIdToken(true); const token=await user.getIdTokenResult();
  const role=token.claims.role;
  if(!["admin","mtf_chief","mtf_deputy_chief","member"].includes(role)){showPending();return;}
  showApp({...snap.data(),role});
}
async function handleLogin(e){e.preventDefault();if(configured())return message("loginError","إعداد Firebase غير مكتمل. أكمل firebaseConfig أولاً.");try{const c=await signInWithEmailAndPassword(auth,$("loginUsername").value.trim(),$("loginPassword").value);await routeUser(c.user);}catch(err){message("loginError",friendly(err));}}
async function handleRegister(e){e.preventDefault();if(configured())return message("registerMessage","إعداد Firebase غير مكتمل.");let credential;try{
  credential=await createUserWithEmailAndPassword(auth,$("regEmail").value.trim(),$("regPassword").value);
  await setDoc(doc(db,"membershipRequests",credential.user.uid),{uid:credential.user.uid,email:credential.user.email,displayName:$("regName").value.trim(),serviceNo:$("regServiceNo").value.trim(),requestedRank:$ ("regRank").value,unit:$ ("regUnit").value.trim(),status:"pending",createdAt:serverTimestamp()});
  await signOut(auth);message("registerMessage","تم إرسال الطلب بنجاح. يبقى قيد المراجعة ولا تُمنح أي رتبة أو صلاحية تلقائياً.",false);$("registerForm").reset();
 }catch(err){if(credential?.user)try{await signOut(auth);}catch{}message("registerMessage",friendly(err));}}
function friendly(err){const map={"auth/invalid-credential":"البريد أو كلمة المرور غير صحيحة.","auth/email-already-in-use":"هذا البريد مستخدم مسبقاً.","auth/weak-password":"كلمة المرور يجب أن تكون 8 أحرف على الأقل.","auth/invalid-email":"صيغة البريد الإلكتروني غير صحيحة.","auth/too-many-requests":"محاولات كثيرة. حاول لاحقاً.","functions/permission-denied":"ليس لديك صلاحية لتنفيذ هذا الإجراء.","functions/failed-precondition":"تعذر تنفيذ الطلب بسبب حالة الحساب أو إعدادات النظام."};return map[err.code]||err.message||"تعذّر إكمال العملية. تحقق من Firebase.";}
function safe(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
async function loadApplications(){
  if(!currentProfile||!FULL_ACCESS.has(currentProfile.role))return;
  const tbody=$("applicationsBody");tbody.innerHTML="<tr><td colspan='7'>جارٍ تحميل الطلبات…</td></tr>";
  try{const q=query(collection(db,"membershipRequests"),where("status","==","pending"));const snap=await getDocs(q);
    if(snap.empty){tbody.innerHTML="<tr><td colspan='7'>لا توجد طلبات معلّقة حالياً.</td></tr>";return;}
    tbody.innerHTML=snap.docs.map(d=>{const x=d.data();return `<tr><td>${safe(x.displayName)}</td><td>${safe(x.email)}</td><td style="direction:ltr;max-width:140px;word-break:break-all">${safe(d.id)}</td><td>${safe(x.serviceNo)}</td><td>${safe(x.requestedRank)}</td><td>${safe(x.unit)}</td><td><select class="field application-rank" data-uid="${safe(d.id)}">${ranks.map(r=>`<option ${r===x.requestedRank?"selected":""}>${r}</option>`).join("")}</select><button class="btn small-btn" data-approve="${safe(d.id)}">قبول</button> <button class="btn danger small-btn" data-reject="${safe(d.id)}">رفض</button></td></tr>`;}).join("");
  }catch(e){tbody.innerHTML=`<tr><td colspan='7'>${safe(friendly(e))}</td></tr>`;}
}
async function approve(uid,rank){if(!FULL_ACCESS.has(currentProfile?.role))return;try{await call("reviewMembership")({uid,decision:"approved",rank});await loadApplications();toast("تم قبول الطلب وتفعيل الحساب.");}catch(e){toast(friendly(e));}}
async function reject(uid){if(!FULL_ACCESS.has(currentProfile?.role))return;try{await call("reviewMembership")({uid,decision:"rejected"});await loadApplications();toast("تم رفض الطلب.");}catch(e){toast(friendly(e));}}
function toast(t){const el=$("toast");if(el){el.textContent=t;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),3500);}}
$("showLogin").onclick=()=>{$("loginForm").classList.remove("hidden");$("registerForm").classList.add("hidden");$("showLogin").classList.add("active");$("showRegister").classList.remove("active");};
$("showRegister").onclick=()=>{$("registerForm").classList.remove("hidden");$("loginForm").classList.add("hidden");$("showRegister").classList.add("active");$("showLogin").classList.remove("active");};
$("loginForm").addEventListener("submit",handleLogin);$("registerForm").addEventListener("submit",handleRegister);
$("sideNav").addEventListener("click",e=>{const b=e.target.closest("[data-view]");if(b&&!b.classList.contains("hidden"))go(b.dataset.view);});
document.addEventListener("click",e=>{const b=e.target.closest("[data-goto]");if(b&&FULL_ACCESS.has(currentProfile?.role))go(b.dataset.goto);const a=e.target.closest("[data-approve]");if(a){const uid=a.dataset.approve;const rank=document.querySelector(`[data-uid="${CSS.escape(uid)}"]`)?.value||"PVT";approve(uid,rank);}const r=e.target.closest("[data-reject]");if(r)reject(r.dataset.reject);});
$("refreshApplications").onclick=loadApplications;
$("assignLeadership").onclick=async()=>{if(currentProfile?.role!=="admin")return;const uid=$("leadershipUid").value.trim();const role=$("leadershipRole").value;if(!uid)return toast("أدخل UID للحساب أولاً.");try{await call("setLeadershipRole")({uid,role});toast("تم تحديث صلاحية الحساب.");$("leadershipUid").value="";}catch(e){toast(friendly(e));}};
$("logoutBtn").onclick=()=>signOut(auth);$("openPassModalBtn").onclick=()=>toast("استخدم خيار إعادة تعيين كلمة المرور من Firebase حالياً.");$("modalCloseBtn")?.addEventListener("click",()=>$ ("modalOverlay").classList.add("hidden"));
$("regRank").innerHTML=ranks.map(r=>`<option value="${r}">${r}</option>`).join("");
if(configured()){message("loginError","أضف إعدادات Firebase داخل app.js حتى يعمل الموقع.");}
else{const app=initializeApp(firebaseConfig);auth=getAuth(app);db=getFirestore(app);functions=getFunctions(app);onAuthStateChanged(auth,user=>{if(user)routeUser(user).catch(()=>showPending());else{currentProfile=null;showLogin();}});}
