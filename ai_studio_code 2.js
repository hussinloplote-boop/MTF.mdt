let ME = null;
let RANKS = [];
let CACHE = {
  personnel: [],
  reports: [],
  history: [],
  requests: [],
  regulations: [],
  audit: [],
  users: []
};

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));

function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.style.display = 'block';
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.style.display = 'none'; }, 2800);
}

async function api(url, method = 'GET', body) {
  const res = await fetch('/api' + url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && url !== '/login') {
    showLoginScreen();
    throw new Error(data.error || 'انتهت الجلسة، يرجى تسجيل الدخول.');
  }
  if (!res.ok) throw new Error(data.error || 'تعذر تنفيذ الطلب');
  return data;
}

function rankLabel(code) {
  const r = RANKS.find((x) => x.code === code);
  return r ? `${r.code} — ${r.ar}` : code;
}

function fillRankSelect(selectEl) {
  if (!selectEl) return;
  selectEl.innerHTML = RANKS.map((r) => `<option value="${r.code}">${r.code} — ${r.en} (${r.ar})</option>`).join('');
}

function showLoginScreen() {
  ME = null;
  $('appShell').classList.add('hidden');
  $('loginScreen').classList.remove('hidden');
}

function showAppShell() {
  $('loginScreen').classList.add('hidden');
  $('appShell').classList.remove('hidden');

  $('userAvatar').textContent = ME.rank;
  $('userDisplay').textContent = ME.display_name;
  $('userMeta').textContent = `${rankLabel(ME.rank)} · ${ME.service_no} · ${ME.unit}`;

  const p = ME.permissions;
  document.querySelectorAll('.perm-manage').forEach((el) => el.classList.toggle('hidden', !p.canManage));
  document.querySelectorAll('.perm-audit').forEach((el) => el.classList.toggle('hidden', !p.canAudit));
  document.querySelectorAll('.perm-commander').forEach((el) => el.classList.toggle('hidden', !p.isCommander));

  fillRankSelect($('pRank'));
  fillRankSelect($('hToRank'));
  fillRankSelect($('cuRank'));
  renderRanks();
  switchView('dashboard');
}

const VIEW_TITLES = {
  dashboard: 'لوحة القيادة',
  personnel: 'شؤون الأفراد',
  reports: 'إدارة التقارير',
  history: 'سجل الترقيات والعقوبات',
  requests: 'الإجازات والشكاوى',
  ranks: 'دليل الرتب العسكرية الأمريكية',
  regulations: 'الأنظمة والتعليمات',
  permissions: 'مصفوفة الصلاحيات',
  audit: 'سجل العمليات الإدارية',
  commander: 'لوحة تحكم القائد العام'
};

async function switchView(viewId) {
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + viewId));
  document.querySelectorAll('#sideNav button').forEach((b) => b.classList.toggle('active', b.dataset.view === viewId));
  $('pageTitle').textContent = VIEW_TITLES[viewId] || 'MDT';

  try {
    if (viewId === 'dashboard') await loadDashboard();
    if (viewId === 'personnel') await loadPersonnel();
    if (viewId === 'reports') await loadReports();
    if (viewId === 'history') await loadHistory();
    if (viewId === 'requests') await loadRequests();
    if (viewId === 'regulations') await loadRegulations();
    if (viewId === 'audit') await loadAudit();
    if (viewId === 'commander') await loadCommander();
  } catch (err) {
    toast(err.message);
  }
}

// ==========================================
// تحميل البيانات وعرضها
// ==========================================
async function loadDashboard() {
  const data = await api('/dashboard');
  const s = data.stats;
  $('stPeople').textContent = s.personnelCount;
  $('stReports').textContent = s.totalReports;
  $('stPendingReports').textContent = s.pendingReports;
  $('stPendingReq').textContent = s.pendingRequests;

  $('dashRecentReports').innerHTML = data.recentReports.length
    ? data.recentReports.map((r) => `
      <div class="activity">
        <div class="dot"></div>
        <div>
          <b>${esc(r.report_code)} — ${esc(r.title)}</b>
          <p>المقدم: ${esc(r.author_name)} | التصنيف: ${esc(r.category)} | الحالة: ${esc(r.status)}</p>
          <time>${esc(r.created_at)}</time>
        </div>
      </div>`).join('')
    : '<div class="empty">لا توجد تقارير مسجلة بعد</div>';
}

async function loadPersonnel() {
  CACHE.personnel = await api('/personnel');
  renderPersonnel();
}

function renderPersonnel() {
  const q = $('personSearch').value.trim().toLowerCase();
  const rows = CACHE.personnel.filter((p) =>
    `${p.service_no} ${p.full_name} ${p.rank} ${p.unit}`.toLowerCase().includes(q)
  );

  $('peopleBody').innerHTML = rows.length ? rows.map((p) => `
    <tr>
      <td>${esc(p.service_no)}</td>
      <td>${esc(p.full_name)}</td>
      <td><span class="tag gold">${esc(rankLabel(p.rank))}</span></td>
      <td>${esc(p.unit)}</td>
      <td><span class="tag ${p.status === 'موقوف' ? 'red' : ''}">${esc(p.status)}</span></td>
      <td>${ME.permissions.canManage
        ? `<button class="btn secondary small-btn" data-action="edit-person" data-id="${p.id}">تعديل</button>`
        : '—'}</td>
    </tr>
  `).join('') : '<tr><td colspan="6" class="empty">لا توجد نتائج</td></tr>';
}

async function loadReports() {
  CACHE.reports = await api('/reports');
  renderReports();
}

function renderReports() {
  const q = $('reportSearch').value.trim().toLowerCase();
  const f = $('reportFilter').value;
  const rows = CACHE.reports.filter((r) =>
    (!f || r.status === f) &&
    `${r.report_code} ${r.title} ${r.category} ${r.author_name}`.toLowerCase().includes(q)
  );

  $('reportsBody').innerHTML = rows.length ? rows.map((r) => {
    const canEdit = ME.permissions.canManage || (r.author_id === ME.id && r.status === 'قيد المراجعة');
    const canRev = ME.permissions.canReview && r.status === 'قيد المراجعة';
    const tagCls = r.status === 'قيد المراجعة' ? 'gold' : (r.status === 'مرفوض' ? 'red' : '');

    return `
      <tr>
        <td><b>${esc(r.report_code)}</b></td>
        <td>${esc(r.title)}<br><small style="color:var(--muted)">أولوية: ${esc(r.priority)}</small></td>
        <td>${esc(r.category)}</td>
        <td>${esc(r.author_name)}</td>
        <td><span class="tag ${tagCls}">${esc(r.status)}</span></td>
        <td>
          ${r.reviewed_by ? `<small>اعتماد: ${esc(r.reviewed_by)}</small><br>` : ''}
          ${r.updated_by ? `<small>تعديل: ${esc(r.updated_by)}</small>` : ''}
          ${!r.reviewed_by && !r.updated_by ? '—' : ''}
        </td>
        <td>
          <button class="btn secondary small-btn" data-action="view-report" data-id="${r.id}">عرض</button>
          ${canEdit ? `<button class="btn secondary small-btn" data-action="edit-report" data-id="${r.id}">تعديل</button>` : ''}
          ${canRev ? `<button class="btn small-btn" data-action="approve-report" data-id="${r.id}">اعتماد</button>
                      <button class="btn danger small-btn" data-action="reject-report" data-id="${r.id}">رفض</button>` : ''}
        </td>
      </tr>`;
  }).join('') : '<tr><td colspan="7" class="empty">لا توجد تقارير</td></tr>';
}

async function loadHistory() {
  CACHE.history = await api('/history');
  $('historyBody').innerHTML = CACHE.history.length ? CACHE.history.map((h) => {
    const cls = h.action_type === 'عقوبة' ? 'red' : (h.action_type === 'ترقية' ? 'gold' : '');
    const rankChange = h.to_rank ? `${h.from_rank} ← ${h.to_rank}` : (h.from_rank || '—');
    return `
      <tr>
        <td>${esc(h.created_at)}</td>
        <td>${esc(h.service_no)}</td>
        <td><span class="tag ${cls}">${esc(h.action_type)}</span></td>
        <td>${esc(rankChange)}</td>
        <td>${esc(h.details)}</td>
        <td>${esc(h.issued_by)}</td>
      </tr>`;
  }).join('') : '<tr><td colspan="6" class="empty">لا توجد سجلات بعد</td></tr>';
}

async function loadRequests() {
  CACHE.requests = await api('/requests');
  $('requestsBody').innerHTML = CACHE.requests.length ? CACHE.requests.map((r) => {
    const tagCls = r.status === 'قيد المراجعة' ? 'gold' : (r.status === 'مرفوض' ? 'red' : '');
    const canRev = ME.permissions.canReview && r.status === 'قيد المراجعة';
    return `
      <tr>
        <td>#${r.id}</td>
        <td><span class="tag ${r.type === 'شكوى' ? 'red' : ''}">${esc(r.type)}</span></td>
        <td>${esc(r.applicant_name)}</td>
        <td><b>${esc(r.title)}</b><br><small style="color:var(--muted)">${esc(r.details)}</small></td>
        <td>${esc(r.date_range || '—')}</td>
        <td><span class="tag ${tagCls}">${esc(r.status)}</span></td>
        <td>${esc(r.reviewed_by || '—')}</td>
        <td>${canRev
          ? `<button class="btn small-btn" data-action="approve-req" data-id="${r.id}">اعتماد</button>
             <button class="btn danger small-btn" data-action="reject-req" data-id="${r.id}">رفض</button>`
          : '—'}</td>
      </tr>`;
  }).join('') : '<tr><td colspan="8" class="empty">لا توجد طلبات</td></tr>';
}

function renderRanks() {
  $('rankList').innerHTML = RANKS.map((r) => `
    <div class="rank">
      <b>${r.code} · ${r.en}</b>
      <small>${r.ar}</small>
      <em>${r.tier === 1 ? 'ENLISTED' : r.tier === 2 ? 'SENIOR NCO' : r.tier === 3 ? 'OFFICER' : 'GENERAL COMMAND'}</em>
    </div>
  `).join('');
}

async function loadRegulations() {
  CACHE.regulations = await api('/regulations');
  $('regulationsList').innerHTML = CACHE.regulations.length ? CACHE.regulations.map((reg) => `
    <div class="activity" style="justify-content:space-between">
      <div style="display:flex;gap:12px">
        <div class="dot"></div>
        <div>
          <b>${esc(reg.title)}</b>
          <p>${esc(reg.content)}</p>
          <time>آخر تحديث بواسطة: ${esc(reg.updated_by)} · ${esc(reg.updated_at)}</time>
        </div>
      </div>
      ${ME.permissions.isCommander
        ? `<button class="btn danger small-btn" data-action="del-reg" data-id="${reg.id}">حذف</button>`
        : ''}
    </div>
  `).join('') : '<div class="empty">لا توجد أنظمة مضافة</div>';
}

async function loadAudit() {
  CACHE.audit = await api('/audit');
  renderAudit();
}

function renderAudit() {
  const q = $('auditSearch').value.trim().toLowerCase();
  const rows = CACHE.audit.filter((a) =>
    `${a.actor_name} ${a.actor_username} ${a.action} ${a.target} ${a.details}`.toLowerCase().includes(q)
  );
  $('auditBody').innerHTML = rows.length ? rows.map((a) => `
    <tr>
      <td>${esc(a.created_at)}</td>
      <td>${esc(a.actor_name)} (${esc(a.actor_username)})</td>
      <td><span class="tag gold">${esc(a.actor_rank)}</span></td>
      <td>${esc(a.action)}</td>
      <td>${esc(a.target || '—')}</td>
      <td>${esc(a.details)}</td>
    </tr>
  `).join('') : '<tr><td colspan="6" class="empty">لا توجد عمليات مسجلة</td></tr>';
}

async function loadCommander() {
  const [dash, users] = await Promise.all([api('/dashboard'), api('/commander/users')]);
  $('cmdActiveUsers').textContent = dash.stats.activeUsers;
  $('cmdPromotions').textContent = dash.stats.promotionsCount;
  $('cmdPenalties').textContent = dash.stats.penaltiesCount;
  CACHE.users = users;

  $('usersBody').innerHTML = users.map((u) => `
    <tr>
      <td>${esc(u.username)}</td>
      <td>${esc(u.display_name)}</td>
      <td>${esc(u.service_no)}</td>
      <td><span class="tag gold">${esc(u.rank)}</span></td>
      <td>${esc(u.role)}</td>
      <td><span class="tag ${u.active ? '' : 'red'}">${u.active ? 'نشط' : 'معطل'}</span></td>
      <td>
        <button class="btn secondary small-btn" data-action="toggle-user" data-id="${u.id}" data-active="${u.active ? 0 : 1}">
          ${u.active ? 'تعطيل' : 'تفعيل'}
        </button>
        <button class="btn secondary small-btn" data-action="reset-pass" data-id="${u.id}" data-name="${esc(u.username)}">
          كلمة مرور
        </button>
      </td>
    </tr>
  `).join('');
}

// ==========================================
// النوافذ المنبثقة (Modals)
// ==========================================
function openModal(title, html) {
  $('modalTitle').textContent = title;
  $('modalBody').innerHTML = html;
  $('modalOverlay').classList.remove('hidden');
}

function closeModal() {
  $('modalOverlay').classList.add('hidden');
  $('modalBody').innerHTML = '';
}

// ==========================================
// ربط الأحداث (Event Listeners)
// ==========================================
$('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('loginError').textContent = '';
  try {
    const data = await api('/login', 'POST', {
      username: $('loginUsername').value.trim(),
      password: $('loginPassword').value
    });
    ME = data.user;
    $('loginPassword').value = '';
    const meData = await api('/me');
    RANKS = meData.ranks;
    ME = meData.user;
    showAppShell();
  } catch (err) {
    $('loginError').textContent = err.message;
  }
});

$('logoutBtn').addEventListener('click', async () => {
  await api('/logout', 'POST').catch(() => {});
  showLoginScreen();
});

$('sideNav').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-view]');
  if (btn) switchView(btn.dataset.view);
});

document.querySelectorAll('[data-goto]').forEach((btn) => {
  btn.addEventListener('click', () => switchView(btn.dataset.goto));
});

// نماذج الإضافة
$('togglePersonFormBtn').addEventListener('click', () => $('personForm').classList.toggle('hidden'));
$('personForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/personnel', 'POST', {
      full_name: $('pName').value,
      service_no: $('pNo').value,
      rank: $('pRank').value,
      unit: $('pUnit').value,
      status: $('pStatus').value,
      notes: $('pNotes').value
    });
    e.target.reset();
    $('personForm').classList.add('hidden');
    await loadPersonnel();
    toast('تمت إضافة الفرد وحفظه في القاعدة');
  } catch (err) { toast(err.message); }
});
$('personSearch').addEventListener('input', renderPersonnel);

$('toggleReportFormBtn').addEventListener('click', () => $('reportForm').classList.toggle('hidden'));
$('reportForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/reports', 'POST', {
      title: $('rTitle').value,
      category: $('rCategory').value,
      priority: $('rPriority').value,
      details: $('rDetails').value
    });
    e.target.reset();
    $('reportForm').classList.add('hidden');
    await loadReports();
    toast('تم تسجيل التقرير وإحالته للمراجعة');
  } catch (err) { toast(err.message); }
});
$('reportSearch').addEventListener('input', renderReports);
$('reportFilter').addEventListener('change', renderReports);

$('toggleHistoryFormBtn').addEventListener('click', () => $('historyForm').classList.toggle('hidden'));
$('hType').addEventListener('change', () => {
  $('hRankWrap').classList.toggle('hidden', $('hType').value !== 'ترقية');
});
$('historyForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/history', 'POST', {
      service_no: $('hServiceNo').value,
      action_type: $('hType').value,
      to_rank: $('hType').value === 'ترقية' ? $('hToRank').value : '',
      details: $('hDetails').value
    });
    e.target.reset();
    $('hRankWrap').classList.remove('hidden');
    $('historyForm').classList.add('hidden');
    await loadHistory();
    toast('تم تسجيل الإجراء الإداري وتحديث الرتبة تلقائياً عند الترقية');
  } catch (err) { toast(err.message); }
});

$('leaveForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/requests', 'POST', {
      type: 'إجازة',
      title: $('leaveTitle').value,
      date_range: $('leaveDates').value,
      details: $('leaveDetails').value
    });
    e.target.reset();
    await loadRequests();
    toast('تم إرسال طلب الإجازة للمراجعة');
  } catch (err) { toast(err.message); }
});

$('complaintForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/requests', 'POST', {
      type: 'شكوى',
      title: $('compTitle').value,
      date_range: '',
      details: $('compDetails').value
    });
    e.target.reset();
    await loadRequests();
    toast('تم رفع الشكوى بنجاح');
  } catch (err) { toast(err.message); }
});

$('toggleRegFormBtn').addEventListener('click', () => $('regForm').classList.toggle('hidden'));
$('regForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/regulations', 'POST', {
      title: $('regTitle').value,
      content: $('regContent').value
    });
    e.target.reset();
    $('regForm').classList.add('hidden');
    await loadRegulations();
    toast('تمت إضافة النظام');
  } catch (err) { toast(err.message); }
});

$('auditSearch').addEventListener('input', renderAudit);

$('createUserForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/commander/users', 'POST', {
      username: $('cuUsername').value,
      password: $('cuPassword').value,
      display_name: $('cuDisplay').value,
      service_no: $('cuServiceNo').value,
      rank: $('cuRank').value,
      unit: $('cuUnit').value,
      role: $('cuRole').value
    });
    e.target.reset();
    await loadCommander();
    toast('تم إنشاء حساب العسكري بنجاح');
  } catch (err) { toast(err.message); }
});

$('openPassModalBtn').addEventListener('click', () => {
  openModal('تغيير كلمة المرور', `
    <form id="selfPassForm" class="stack">
      <label>كلمة المرور الحالية<input class="field" id="spCur" type="password" required></label>
      <label>كلمة المرور الجديدة (8+ أحرف)<input class="field" id="spNew" type="password" required></label>
      <button type="submit" class="btn">تحديث كلمة المرور</button>
    </form>
  `);
  $('selfPassForm').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      await api('/change-password', 'POST', {
        currentPassword: $('spCur').value,
        newPassword: $('spNew').value
      });
      closeModal();
      toast('تم تغيير كلمة المرور بنجاح');
    } catch (err) { toast(err.message); }
  });
});

$('modalCloseBtn').addEventListener('click', closeModal);

// تفويض أحداث الجداول والقوائم (بدون onclick مباشر)
document.body.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;
  const id = Number(btn.dataset.id);

  try {
    if (action === 'edit-person') {
      const p = CACHE.personnel.find((x) => x.id === id);
      if (!p) return;
      openModal(`تعديل بيانات: ${p.service_no}`, `
        <form id="editPersonForm" class="formgrid">
          <label>الاسم الكامل<input class="field" id="epName" value="${esc(p.full_name)}" required></label>
          <label>الرتبة<select class="field" id="epRank"></select></label>
          <label>الوحدة<input class="field" id="epUnit" value="${esc(p.unit)}"></label>
          <label>الحالة
            <select class="field" id="epStatus">
              <option value="نشط">نشط</option>
              <option value="إجازة">إجازة</option>
              <option value="موقوف">موقوف</option>
              <option value="متقاعد">متقاعد</option>
            </select>
          </label>
          <label class="wide">ملاحظات<textarea class="field" id="epNotes">${esc(p.notes)}</textarea></label>
          <div class="wide"><button type="submit" class="btn">حفظ التعديلات</button></div>
        </form>
      `);
      fillRankSelect($('epRank'));
      $('epRank').value = p.rank;
      $('epStatus').value = p.status;
      $('editPersonForm').addEventListener('submit', async (ev) => {
        ev.preventDefault();
        try {
          await api('/personnel/' + id, 'PATCH', {
            full_name: $('epName').value,
            rank: $('epRank').value,
            unit: $('epUnit').value,
            status: $('epStatus').value,
            notes: $('epNotes').value
          });
          closeModal();
          await loadPersonnel();
          toast('تم تحديث بيانات الفرد');
        } catch (err) { toast(err.message); }
      });
    }

    if (action === 'view-report') {
      const r = CACHE.reports.find((x) => x.id === id);
      if (!r) return;
      openModal(`${r.report_code} — ${r.title}`, `
        <div class="stack">
          <div><b>المقدم:</b> ${esc(r.author_name)}</div>
          <div><b>التصنيف:</b> ${esc(r.category)} | <b>الأولوية:</b> ${esc(r.priority)} | <b>الحالة:</b> ${esc(r.status)}</div>
          <div><b>تاريخ الإنشاء:</b> ${esc(r.created_at)}</div>
          ${r.updated_by ? `<div><b>آخر تعديل بواسطة:</b> ${esc(r.updated_by)} (${esc(r.updated_at)})</div>` : ''}
          ${r.reviewed_by ? `<div><b>تمت المراجعة بواسطة:</b> ${esc(r.reviewed_by)} (${esc(r.reviewed_at)})</div>` : ''}
          <hr style="border-color:var(--line);width:100%">
          <div style="white-space:pre-wrap;line-height:1.8">${esc(r.details)}</div>
        </div>
      `);
    }

    if (action === 'edit-report') {
      const r = CACHE.reports.find((x) => x.id === id);
      if (!r) return;
      openModal(`تعديل التقرير ${r.report_code}`, `
        <form id="editReportForm" class="formgrid">
          <label>العنوان<input class="field" id="erTitle" value="${esc(r.title)}" required></label>
          <label>التصنيف<input class="field" id="erCategory" value="${esc(r.category)}" required></label>
          <label>الأولوية
            <select class="field" id="erPriority">
              <option>عادية</option><option>متوسطة</option><option>عالية</option>
            </select>
          </label>
          <div></div>
          <label class="wide">التفاصيل<textarea class="field" id="erDetails" required>${esc(r.details)}</textarea></label>
          <div class="wide"><button type="submit" class="btn">حفظ التعديل (سيُوثق في السجل)</button></div>
        </form>
      `);
      $('erPriority').value = r.priority;
      $('editReportForm').addEventListener('submit', async (ev) => {
        ev.preventDefault();
        try {
          await api('/reports/' + id, 'PUT', {
            title: $('erTitle').value,
            category: $('erCategory').value,
            priority: $('erPriority').value,
            details: $('erDetails').value
          });
          closeModal();
          await loadReports();
          toast('تم تعديل التقرير وتوثيق العملية');
        } catch (err) { toast(err.message); }
      });
    }

    if (action === 'approve-report' || action === 'reject-report') {
      const status = action === 'approve-report' ? 'معتمد' : 'مرفوض';
      await api(`/reports/${id}/review`, 'PATCH', { status });
      await loadReports();
      toast(`تم تحديث حالة التقرير إلى: ${status}`);
    }

    if (action === 'approve-req' || action === 'reject-req') {
      const status = action === 'approve-req' ? 'معتمد' : 'مرفوض';
      await api(`/requests/${id}/review`, 'PATCH', { status });
      await loadRequests();
      toast(`تم تحديث الطلب إلى: ${status}`);
    }

    if (action === 'del-reg') {
      await api(`/regulations/${id}`, 'DELETE');
      await loadRegulations();
      toast('تم حذف المادة التنظيمية');
    }

    if (action === 'toggle-user') {
      await api(`/commander/users/${id}/active`, 'PATCH', { active: btn.dataset.active === '1' });
      await loadCommander();
      toast('تم تحديث حالة الحساب');
    }

    if (action === 'reset-pass') {
      openModal(`إعادة تعيين كلمة مرور: ${btn.dataset.name}`, `
        <form id="resetPassForm" class="stack">
          <label>كلمة المرور الجديدة (8+ أحرف)<input class="field" id="rpNew" type="password" required></label>
          <button type="submit" class="btn">حفظ كلمة المرور</button>
        </form>
      `);
      $('resetPassForm').addEventListener('submit', async (ev) => {
        ev.preventDefault();
        try {
          await api(`/commander/users/${id}/reset-password`, 'PATCH', { newPassword: $('rpNew').value });
          closeModal();
          toast('تمت إعادة تعيين كلمة المرور');
        } catch (err) { toast(err.message); }
      });
    }
  } catch (err) {
    toast(err.message);
  }
});

// التحقق التلقائي من الجلسة عند فتح الصفحة
api('/me').then((data) => {
  RANKS = data.ranks;
  ME = data.user;
  showAppShell();
}).catch(() => {
  showLoginScreen();
});