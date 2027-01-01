// MILITARY FORCE MDT — Firebase Authentication + Firestore
// Configure firebaseConfig below before deploying. No demo credentials or localStorage auth.
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword,
  createUserWithEmailAndPassword, signOut
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import {
  getFirestore, doc, setDoc, getDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

const firebaseConfig = {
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
const titles = {dashboard:"لوحة القيادة",personnel:"شؤون الأفراد",reports:"التقارير",history:"الترقيات والعقوبات",requests:"الإجازات والشكاوى",ranks:"الرتب الأمريكية",regulations:"الأنظمة والتعليمات",permissions:"مصفوفة الصلاحيات",audit:"سجل العمليات الإدارية",commander:"لوحة القائد العام"};
let auth, db, app, currentProfile = null;

function message(id, text, error=true) {
  const el=$(id); if (!el) return;
  el.textContent=text; el.style.color=error?"#ff9999":"#8ee0b3";
}
function configured() {
  return firebaseConfig.apiKey.startsWith("PASTE_") ||
    firebaseConfig.projectId.startsWith("PASTE_");
}
function showLogin() {
  $("appShell").classList.add("hidden");
  $("loginScreen").classList.remove("hidden");
}
function showPending() {
  $("loginScreen").innerHTML = `<div class="login-card"><div class="brand-center">
    <img class="sector-logo" src="./sector-logo.webp" alt="شعار القطاع">
    <h2>الطلب قيد المراجعة</h2><small>MEMBERSHIP APPLICATION</small></div>
    <p style="line-height:2;color:#d5dee6">تم إنشاء حسابك بنجاح، لكن لم تتم الموافقة على طلب الانتساب بعد. ستتمكن من الدخول بعد اعتماد الطلب من مسؤول مخوّل.</p>
    <button class="btn secondary" id="pendingLogout">تسجيل الخروج</button></div>`;
  $("pendingLogout").onclick=()=>signOut(auth);
}
function go(view) {
  if (!titles[view]) return;
  document.querySelectorAll(".view").forEach(x=>x.classList.remove("active"));
  $("view-"+view)?.classList.add("active");
  document.querySelectorAll("#sideNav button").forEach(x=>x.classList.toggle("active",x.dataset.view===view));
  $("pageTitle").textContent=titles[view];
}
function showApp(profile) {
  currentProfile=profile;
  $("loginScreen").classList.add("hidden");
  $("appShell").classList.remove("hidden");
  $("userDisplay").textContent=profile.displayName || "منتسب";
  $("userMeta").textContent=(profile.rank||"—")+" • "+(profile.unit||"—");
  $("userAvatar").textContent=(profile.rank||"MF").slice(0,2);
  // Sections remain hidden until role-based authorization is implemented in Firestore Rules.
  go("dashboard");
}
async function handleLogin(e) {
  e.preventDefault();
  if (configured()) return message("loginError","إعداد Firebase غير مكتمل. افتح README واتبع خطوات الربط.");
  try {
    const cred=await signInWithEmailAndPassword(auth,$("loginUsername").value.trim(),$("loginPassword").value);
    await routeUser(cred.user);
  } catch(err) { message("loginError",friendly(err)); }
}
async function handleRegister(e) {
  e.preventDefault();
  if (configured()) return message("registerMessage","إعداد Firebase غير مكتمل. أكمل الربط أولاً.");
  try {
    const cred=await createUserWithEmailAndPassword(auth,$("regEmail").value.trim(),$("regPassword").value);
    await setDoc(doc(db,"membershipRequests",cred.user.uid),{
      uid:cred.user.uid, email:cred.user.email,
      displayName:$("regName").value.trim(),
      serviceNo:$("regServiceNo").value.trim(),
      requestedRank:$("regRank").value,
      unit:$("regUnit").value.trim(),
      status:"pending", createdAt:serverTimestamp()
    });
    await signOut(auth);
    message("registerMessage","تم إرسال طلبك. يبقى الحساب بانتظار موافقة المسؤول المخوّل.",false);
    $("registerForm").reset();
  } catch(err) { message("registerMessage",friendly(err)); }
}
async function routeUser(user) {
  const snap=await getDoc(doc(db,"users",user.uid));
  if (!snap.exists() || snap.data().status!=="active") {
    showPending(); return;
  }
  showApp(snap.data());
}
function friendly(err) {
  const map={
    "auth/invalid-credential":"بيانات الدخول غير صحيحة.",
    "auth/email-already-in-use":"هذا البريد مستخدم مسبقاً.",
    "auth/weak-password":"كلمة المرور يجب أن تكون 8 أحرف على الأقل.",
    "auth/invalid-email":"صيغة البريد الإلكتروني غير صحيحة.",
    "auth/too-many-requests":"محاولات كثيرة. حاول لاحقاً."
  };
  return map[err.code] || "تعذّر إكمال العملية. تحقق من إعدادات Firebase والاتصال.";
}
$("showLogin").onclick=()=>{
  $("loginForm").classList.remove("hidden");$("registerForm").classList.add("hidden");
  $("showLogin").classList.add("active");$("showRegister").classList.remove("active");
};
$("showRegister").onclick=()=>{
  $("registerForm").classList.remove("hidden");$("loginForm").classList.add("hidden");
  $("showRegister").classList.add("active");$("showLogin").classList.remove("active");
};
$("loginForm").addEventListener("submit",handleLogin);
$("registerForm").addEventListener("submit",handleRegister);
$("sideNav").addEventListener("click",e=>{const b=e.target.closest("[data-view]");if(b)go(b.dataset.view)});
document.addEventListener("click",e=>{const b=e.target.closest("[data-goto]");if(b)go(b.dataset.goto)});
$("logoutBtn").onclick=()=>signOut(auth);
$("openPassModalBtn").onclick=()=>message("loginError","تغيير كلمة المرور سيُفعّل بعد ربط صفحة إعدادات الحساب.",false);
$("modalCloseBtn")?.addEventListener("click",()=>$("modalOverlay").classList.add("hidden"));
$("regRank").innerHTML=ranks.map(r=>`<option value="${r}">${r}</option>`).join("");

if (configured()) {
  message("loginError","الموقع جاهز للربط، لكن إعدادات Firebase لم تُضاف بعد.");
} else {
  app=initializeApp(firebaseConfig); auth=getAuth(app); db=getFirestore(app);
  onAuthStateChanged(auth, user=>{ if(user) routeUser(user).catch(()=>showPending()); else showLogin(); });
}
