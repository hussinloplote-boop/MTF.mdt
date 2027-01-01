/* نسخة واجهة تجريبية ثابتة: البيانات تحفظ محلياً في نفس المتصفح فقط.
   لا تستخدمها لحسابات أو بيانات حقيقية؛ GitHub Pages لا يوفر خادماً آمناً. */
const $=id=>document.getElementById(id);
const store=(k,v)=>localStorage.setItem("mf_"+k,JSON.stringify(v));
const load=(k,d=[])=>{try{return JSON.parse(localStorage.getItem("mf_"+k))??d}catch{return d}};
const demoUser={username:"demo",display:"حساب تجريبي",rank:"GEN",unit:"الإدارة",role:"commander"};
let currentUser=null;
const titles={dashboard:"لوحة القيادة",personnel:"شؤون الأفراد",reports:"التقارير",history:"الترقيات والعقوبات",requests:"الإجازات والشكاوى",ranks:"الرتب الأمريكية",regulations:"الأنظمة والتعليمات",permissions:"مصفوفة الصلاحيات",audit:"سجل العمليات الإدارية",commander:"لوحة القائد العام"};
const ranks=["PVT","PV2","PFC","SPC","CPL","SGT","SSG","SFC","MSG","1SG","SGM","CSM","2LT","1LT","CPT","MAJ","LTC","COL","BG","MG","LTG","GEN"];
function toast(s){const t=$("toast");t.textContent=s;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2400)}
function audit(action,detail=""){let a=load("audit");a.unshift({time:new Date().toLocaleString("ar-IQ"),name:currentUser?.display||"زائر",rank:currentUser?.rank||"-",action,detail});store("audit",a)}
function go(view){if(!titles[view])return;document.querySelectorAll(".view").forEach(x=>x.classList.remove("active"));$("view-"+view)?.classList.add("active");document.querySelectorAll("#sideNav button").forEach(x=>x.classList.toggle("active",x.dataset.view===view));$("pageTitle").textContent=titles[view];renderAll()}
function showApp(){ $("loginScreen").classList.add("hidden");$("appShell").classList.remove("hidden");$("userDisplay").textContent=currentUser.display;$("userMeta").textContent=currentUser.rank+" • "+currentUser.unit;$("userAvatar").textContent=currentUser.rank.slice(0,2);document.querySelectorAll(".perm-commander,.perm-audit,.perm-manage").forEach(x=>x.classList.remove("hidden"));go("dashboard")}
$("loginForm").addEventListener("submit",e=>{e.preventDefault();const u=$("loginUsername").value.trim(),p=$("loginPassword").value;if(u==="demo"&&p==="demo1234"){currentUser=demoUser;showApp();audit("تسجيل دخول","وضع تجريبي")}else{$("loginError").textContent="بيانات الدخول غير صحيحة. جرّب الحساب التجريبي الموضح أدناه."}});
$("loginError").textContent="للتجربة فقط: اسم المستخدم demo وكلمة المرور demo1234";
$("logoutBtn").addEventListener("click",()=>{currentUser=null;$("appShell").classList.add("hidden");$("loginScreen").classList.remove("hidden");$("loginPassword").value=""});
$("sideNav").addEventListener("click",e=>{const b=e.target.closest("[data-view]");if(b)go(b.dataset.view)});
document.addEventListener("click",e=>{const b=e.target.closest("[data-goto]");if(b)go(b.dataset.goto)});
function rows(id,arr,cols){const body=$(id);if(!body)return;body.innerHTML=arr.length?arr.map(x=>"<tr>"+cols.map(c=>"<td>"+esc(x[c]??"—")+"</td>").join("")+"</tr>").join(""):`<tr><td colspan="${cols.length}">لا توجد سجلات حالياً</td></tr>`}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function addForm(id,key,mapper,bodyId,cols){const f=$(id);if(!f)return;f.addEventListener("submit",e=>{e.preventDefault();const item=mapper();if(!item)return;let a=load(key);a.unshift(item);store(key,a);f.reset();f.classList.add("hidden");audit("إضافة سجل",key);toast("تم الحفظ في هذا المتصفح");renderAll()})}
addForm("personForm","people",()=>({no:$("pNo").value,name:$("pName").value,rank:$("pRank").value,unit:$("pUnit").value,status:$("pStatus").value}),"peopleBody");
addForm("reportForm","reports",()=>({no:"R-"+Date.now().toString().slice(-5),title:$("rTitle").value,category:$("rCategory").value,author:currentUser.display,status:"قيد المراجعة",date:new Date().toLocaleDateString("ar-IQ"),details:$("rDetails").value}),"reportsBody");
addForm("historyForm","history",()=>({date:new Date().toLocaleDateString("ar-IQ"),no:$("hServiceNo").value,type:$("hType").value,rank:$("hToRank").value,details:$("hDetails").value,approver:currentUser.display}),"historyBody");
addForm("leaveForm","requests",()=>({no:"Q-"+Date.now().toString().slice(-5),type:"إجازة",author:currentUser.display,title:$("leaveTitle").value,duration:$("leaveDates").value,status:"قيد المراجعة",reviewer:"—",details:$("leaveDetails").value}),"requestsBody");
addForm("complaintForm","requests",()=>({no:"Q-"+Date.now().toString().slice(-5),type:"شكوى",author:currentUser.display,title:$("compTitle").value,duration:"—",status:"قيد المراجعة",reviewer:"—",details:$("compDetails").value}),"requestsBody");
addForm("regForm","regs",()=>({title:$("regTitle").value,content:$("regContent").value}),"regulationsList");
addForm("createUserForm","users",()=>({username:$("cuUsername").value,display:$("cuDisplay").value,no:$("cuServiceNo").value,rank:$("cuRank").value,role:$("cuRole").value,status:"تجريبي"}),"usersBody");
function renderAll(){
const people=load("people"),reports=load("reports"),req=load("requests");
$("stPeople").textContent=people.length;$("stReports").textContent=reports.length;$("stPendingReports").textContent=reports.filter(x=>x.status==="قيد المراجعة").length;$("stPendingReq").textContent=req.filter(x=>x.status==="قيد المراجعة").length;
rows("peopleBody",people,["no","name","rank","unit","status"]);rows("reportsBody",reports,["no","title","category","author","status","date"]);rows("historyBody",load("history"),["date","no","type","rank","details","approver"]);rows("requestsBody",req,["no","type","author","title","duration","status","reviewer"]);rows("auditBody",load("audit"),["time","name","rank","action","detail"]);rows("usersBody",load("users"),["username","display","no","rank","role","status"]);
$("dashRecentReports").innerHTML=reports.slice(0,5).map(x=>`<div class="record"><b>${esc(x.title)}</b><small> • ${esc(x.status)} • ${esc(x.date)}</small></div>`).join("")||'<p class="muted">لا توجد تقارير بعد.</p>';
$("regulationsList").innerHTML=load("regs").map(x=>`<div class="record"><b>${esc(x.title)}</b><p>${esc(x.content)}</p></div>`).join("")||"لا توجد تعليمات مضافة.";
$("rankList").innerHTML=ranks.map((r,i)=>`<div><b>${r}</b><span style="color:#91a4b5"> — ${i<12?"Enlisted":"Officer"}</span></div>`).join("");
["pRank","hToRank","cuRank"].forEach(id=>{const s=$(id);if(s&&s.options.length===0)s.innerHTML=ranks.map(r=>`<option>${r}</option>`).join("")});
$("cmdActiveUsers").textContent=load("users").length+1;$("cmdPromotions").textContent=load("history").filter(x=>x.type==="ترقية").length;$("cmdPenalties").textContent=load("history").filter(x=>x.type==="عقوبة").length;
}
["togglePersonFormBtn","toggleReportFormBtn","toggleHistoryFormBtn","toggleRegFormBtn"].forEach((id,i)=>$(id)?.addEventListener("click",()=>{const form=$(["personForm","reportForm","historyForm","regForm"][i]);form.classList.toggle("hidden")}));
$("openPassModalBtn").addEventListener("click",()=>toast("تغيير كلمة المرور غير متاح في النسخة الثابتة التجريبية"));
$("modalCloseBtn").addEventListener("click",()=>$("modalOverlay").classList.add("hidden"));
$("personSearch").addEventListener("input",e=>filterTable("peopleBody",e.target.value));
$("reportSearch").addEventListener("input",e=>filterTable("reportsBody",e.target.value));
$("auditSearch").addEventListener("input",e=>filterTable("auditBody",e.target.value));
$("reportFilter").addEventListener("change",e=>{document.querySelectorAll("#reportsBody tr").forEach(r=>r.style.display=!e.target.value||r.textContent.includes(e.target.value)?"":"none")});
function filterTable(id,q){document.querySelectorAll("#"+id+" tr").forEach(r=>r.style.display=r.textContent.toLowerCase().includes(q.toLowerCase())?"":"none")}
renderAll();
