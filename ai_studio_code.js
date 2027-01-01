require('dotenv').config();
const fs = require('fs');
const path = require('path');
const express = require('express');
const session = require('express-session');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const Database = require('better-sqlite3');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 16) {
  console.error('❌ خطأ: يرجى ضبط SESSION_SECRET في ملف .env (16 حرفاً على الأقل).');
  process.exit(1);
}

// ==========================================
// الرتب الأمريكية ومستويات الصلاحيات
// ==========================================
const RANKS = [
  { code: 'PVT', en: 'Private', ar: 'جندي', tier: 1 },
  { code: 'PV2', en: 'Private Second Class', ar: 'جندي درجة ثانية', tier: 1 },
  { code: 'PFC', en: 'Private First Class', ar: 'جندي أول', tier: 1 },
  { code: 'SPC', en: 'Specialist', ar: 'أخصائي', tier: 1 },
  { code: 'CPL', en: 'Corporal', ar: 'عريف', tier: 1 },
  { code: 'SGT', en: 'Sergeant', ar: 'رقيب', tier: 1 },
  { code: 'SSG', en: 'Staff Sergeant', ar: 'رقيب أركان', tier: 1 },
  { code: 'SFC', en: 'Sergeant First Class', ar: 'رقيب أول درجة أولى', tier: 1 },
  { code: 'MSG', en: 'Master Sergeant', ar: 'رقيب رئيسي', tier: 1 },
  { code: '1SG', en: 'First Sergeant', ar: 'رقيب أول وحدة', tier: 2 },
  { code: 'SGM', en: 'Sergeant Major', ar: 'رقيب قيادة', tier: 2 },
  { code: 'CSM', en: 'Command Sergeant Major', ar: 'رقيب قيادة رئيسي', tier: 2 },
  { code: '2LT', en: 'Second Lieutenant', ar: 'ملازم ثان', tier: 3 },
  { code: '1LT', en: 'First Lieutenant', ar: 'ملازم أول', tier: 3 },
  { code: 'CPT', en: 'Captain', ar: 'نقيب', tier: 3 },
  { code: 'MAJ', en: 'Major', ar: 'رائد', tier: 3 },
  { code: 'LTC', en: 'Lieutenant Colonel', ar: 'مقدم', tier: 3 },
  { code: 'COL', en: 'Colonel', ar: 'عقيد', tier: 3 },
  { code: 'BG',  en: 'Brigadier General', ar: 'عميد', tier: 4 },
  { code: 'MG',  en: 'Major General', ar: 'لواء', tier: 4 },
  { code: 'LTG', en: 'Lieutenant General', ar: 'فريق', tier: 4 },
  { code: 'GEN', en: 'General', ar: 'فريق أول (القائد العام)', tier: 4 }
];

const RANK_MAP = Object.fromEntries(RANKS.map(r => [r.code, r]));
const getTier = (rank) => (RANK_MAP[rank] ? RANK_MAP[rank].tier : 1);

const perms = {
  canReview: (u) => u && (u.role === 'commander' || getTier(u.rank) >= 2),
  canManage: (u) => u && (u.role === 'commander' || getTier(u.rank) >= 3),
  canAudit: (u) => u && (u.role === 'commander' || getTier(u.rank) >= 4 || u.rank === 'COL'),
  isCommander: (u) => u && (u.role === 'commander' || u.rank === 'GEN')
};

// ==========================================
// إعداد قاعدة البيانات SQLite
// ==========================================
const dataDir = path.join(__dirname, 'data');
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

const db = new Database(path.join(dataDir, 'mdt.sqlite'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    display_name TEXT NOT NULL,
    service_no TEXT UNIQUE NOT NULL,
    rank TEXT NOT NULL DEFAULT 'PVT',
    unit TEXT NOT NULL DEFAULT 'General',
    role TEXT NOT NULL DEFAULT 'soldier',
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS personnel (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    service_no TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    rank TEXT NOT NULL,
    unit TEXT NOT NULL DEFAULT 'General',
    status TEXT NOT NULL DEFAULT 'نشط',
    notes TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    report_code TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    priority TEXT NOT NULL DEFAULT 'عادية',
    details TEXT NOT NULL,
    author_id INTEGER NOT NULL,
    author_name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'قيد المراجعة',
    reviewed_by TEXT DEFAULT NULL,
    reviewed_at TEXT DEFAULT NULL,
    updated_by TEXT DEFAULT NULL,
    updated_at TEXT DEFAULT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS service_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    service_no TEXT NOT NULL,
    action_type TEXT NOT NULL,
    from_rank TEXT DEFAULT '',
    to_rank TEXT DEFAULT '',
    details TEXT NOT NULL,
    issued_by TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL,
    applicant_id INTEGER NOT NULL,
    applicant_name TEXT NOT NULL,
    title TEXT NOT NULL,
    date_range TEXT DEFAULT '',
    details TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'قيد المراجعة',
    reviewed_by TEXT DEFAULT NULL,
    reviewed_at TEXT DEFAULT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS regulations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    updated_by TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_username TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    actor_rank TEXT NOT NULL,
    action TEXT NOT NULL,
    target TEXT DEFAULT '',
    details TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );
`);

function logAudit(user, action, target, details) {
  db.prepare(`
    INSERT INTO audit_logs (actor_username, actor_name, actor_rank, action, target, details)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(user.username, user.display_name, user.rank, action, target || '', details);
}

// إنشاء حساب القائد العام والأنظمة الافتراضية عند أول تشغيل
function seedDefaults() {
  const countUsers = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (countUsers === 0) {
    const adminUser = (process.env.ADMIN_USERNAME || 'commander').trim();
    const adminPass = process.env.ADMIN_PASSWORD;
    const adminName = (process.env.ADMIN_DISPLAY_NAME || 'القائد العام').trim();
    const adminNo = (process.env.ADMIN_SERVICE_NO || 'MF-0001').trim();

    if (!adminPass || adminPass.length < 8) {
      console.error('❌ خطأ: يجب ضبط ADMIN_PASSWORD في ملف .env (8 أحرف على الأقل) لإنشاء حساب القائد العام.');
      process.exit(1);
    }

    const hash = bcrypt.hashSync(adminPass, 12);
    const tx = db.transaction(() => {
      db.prepare(`
        INSERT INTO users (username, password_hash, display_name, service_no, rank, unit, role, active)
        VALUES (?, ?, ?, ?, 'GEN', 'القيادة العليا', 'commander', 1)
      `).run(adminUser, hash, adminName, adminNo);

      db.prepare(`
        INSERT OR IGNORE INTO personnel (service_no, full_name, rank, unit, status, notes)
        VALUES (?, ?, 'GEN', 'القيادة العليا', 'نشط', 'الحساب التأسيسي للقائد العام')
      `).run(adminNo, adminName);
    });
    tx();
    console.log(`✅ تم إنشاء حساب القائد العام الأول: ${adminUser}`);
  }

  const countRegs = db.prepare('SELECT COUNT(*) AS c FROM regulations').get().c;
  if (countRegs === 0) {
    const defaultRegs = [
      ['نظام الانضباط والسلوك المهني', 'الالتزام بالتسلسل الإداري والقيادي، واحترام الرتب الأعلى، والمحافظة على سرية التقارير وسجلات الأفراد.'],
      ['نظام التقارير والتوثيق', 'يُرفع كل تقرير بعنوان واضح ووقائع دقيقة. يُمنع تعديل التقارير بعد اعتمادها، وتُسجل كل عملية تعديل أو اعتماد في سجل العمليات الإدارية.'],
      ['نظام الترقيات والعقوبات', 'تُمنح الترقيات وفق الكفاءة ومدة الخدمة بتوصية الضباط واعتماد القيادة، وتُوثق العقوبات والإنذارات في السجل الإداري للفرد.'],
      ['نظام الإجازات والشكاوى', 'تُرفع طلبات الإجازة والشكاوى عبر البوابة الرسمية، وتُراجع من قِبل أصحاب الصلاحية (من رتبة 1SG فأعلى).'],
      ['أمن المعلومات والصلاحيات', 'كل عسكري مسؤول عن حسابه وكلمة مروره، ولا يُسمح بمشاركة الحسابات أو استخراج البيانات خارج نطاق العمل.']
    ];
    const stmt = db.prepare('INSERT INTO regulations (title, content, updated_by) VALUES (?, ?, ?)');
    for (const [title, content] of defaultRegs) {
      stmt.run(title, content, 'القيادة العليا');
    }
  }
}
seedDefaults();

// ==========================================
// الوسائط والأمان (Middleware)
// ==========================================
app.use(helmet());
app.use(express.json({ limit: '512kb' }));

if (process.env.NODE_ENV === 'production') {
  app.set('trust proxy', 1);
}

app.use(session({
  name: 'mf_mdt_sid',
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === 'true',
    maxAge: 1000 * 60 * 60 * 12 // 12 ساعة
  }
}));

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  message: { error: 'محاولات دخول كثيرة، يرجى الانتظار 15 دقيقة.' }
});

app.use(express.static(path.join(__dirname, 'public')));

// التحقق من الجلسة وتحديث بيانات المستخدم من القاعدة في كل طلب
function requireAuth(req, res, next) {
  if (!req.session.userId) {
    return res.status(401).json({ error: 'يرجى تسجيل الدخول أولاً.' });
  }
  const user = db.prepare(`
    SELECT id, username, display_name, service_no, rank, unit, role, active
    FROM users WHERE id = ?
  `).get(req.session.userId);

  if (!user || !user.active) {
    req.session.destroy(() => {});
    return res.status(401).json({ error: 'الحساب غير نشط أو غير موجود.' });
  }

  req.user = {
    ...user,
    permissions: {
      canReview: perms.canReview(user),
      canManage: perms.canManage(user),
      canAudit: perms.canAudit(user),
      isCommander: perms.isCommander(user)
    }
  };
  next();
}

function requirePerm(checkFn, msg) {
  return (req, res, next) => {
    if (!checkFn(req.user)) {
      return res.status(403).json({ error: msg || 'ليست لديك صلاحية لتنفيذ هذا الإجراء.' });
    }
    next();
  };
}

// ==========================================
// مسارات المصادقة (Auth)
// ==========================================
app.post('/api/login', loginLimiter, (req, res) => {
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');

  if (!username || !password) {
    return res.status(400).json({ error: 'أدخل اسم المستخدم وكلمة المرور.' });
  }

  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة.' });
  }

  if (!user.active) {
    return res.status(403).json({ error: 'تم تعطيل هذا الحساب من قِبل القيادة.' });
  }

  req.session.userId = user.id;
  logAudit(user, 'تسجيل دخول', user.service_no, 'دخول ناجح إلى البوابة');

  res.json({
    user: {
      id: user.id,
      username: user.username,
      display_name: user.display_name,
      service_no: user.service_no,
      rank: user.rank,
      unit: user.unit,
      role: user.role,
      permissions: {
        canReview: perms.canReview(user),
        canManage: perms.canManage(user),
        canAudit: perms.canAudit(user),
        isCommander: perms.isCommander(user)
      }
    }
  });
});

app.post('/api/logout', (req, res) => {
  if (req.session.userId) {
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.session.userId);
    if (user) logAudit(user, 'تسجيل خروج', user.service_no, 'تسجيل خروج من الجلسة');
  }
  req.session.destroy(() => {
    res.clearCookie('mf_mdt_sid');
    res.json({ ok: true });
  });
});

app.get('/api/me', requireAuth, (req, res) => {
  res.json({ user: req.user, ranks: RANKS });
});

app.post('/api/change-password', requireAuth, (req, res) => {
  const currentPassword = String(req.body.currentPassword || '');
  const newPassword = String(req.body.newPassword || '');

  if (newPassword.length < 8) {
    return res.status(400).json({ error: 'كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل.' });
  }

  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!bcrypt.compareSync(currentPassword, row.password_hash)) {
    return res.status(400).json({ error: 'كلمة المرور الحالية غير صحيحة.' });
  }

  const hash = bcrypt.hashSync(newPassword, 12);
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, req.user.id);
  logAudit(req.user, 'تغيير كلمة المرور', req.user.service_no, 'قام المستخدم بتحديث كلمة مروره');
  res.json({ ok: true });
});

// ==========================================
// لوحة القيادة (Dashboard)
// ==========================================
app.get('/api/dashboard', requireAuth, (req, res) => {
  const personnelCount = db.prepare('SELECT COUNT(*) AS c FROM personnel').get().c;
  const activeUsers = db.prepare('SELECT COUNT(*) AS c FROM users WHERE active = 1').get().c;
  const totalReports = db.prepare('SELECT COUNT(*) AS c FROM reports').get().c;
  const pendingReports = db.prepare("SELECT COUNT(*) AS c FROM reports WHERE status = 'قيد المراجعة'").get().c;
  const pendingRequests = db.prepare("SELECT COUNT(*) AS c FROM requests WHERE status = 'قيد المراجعة'").get().c;
  const promotionsCount = db.prepare("SELECT COUNT(*) AS c FROM service_history WHERE action_type = 'ترقية'").get().c;
  const penaltiesCount = db.prepare("SELECT COUNT(*) AS c FROM service_history WHERE action_type = 'عقوبة'").get().c;

  const recentReports = db.prepare(`
    SELECT report_code, title, category, status, author_name, created_at
    FROM reports ORDER BY id DESC LIMIT 5
  `).all();

  let recentAudit = [];
  if (perms.canAudit(req.user)) {
    recentAudit = db.prepare(`
      SELECT actor_name, actor_rank, action, target, details, created_at
      FROM audit_logs ORDER BY id DESC LIMIT 8
    `).all();
  }

  res.json({
    stats: {
      personnelCount,
      activeUsers,
      totalReports,
      pendingReports,
      pendingRequests,
      promotionsCount,
      penaltiesCount
    },
    recentReports,
    recentAudit
  });
});

// ==========================================
// شؤون الأفراد (Personnel)
// ==========================================
app.get('/api/personnel', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM personnel ORDER BY id DESC').all();
  res.json(rows);
});

app.post('/api/personnel', requireAuth, requirePerm(perms.canManage, 'إضافة الأفراد متاحة للضباط (2LT فأعلى) فقط.'), (req, res) => {
  const service_no = String(req.body.service_no || '').trim();
  const full_name = String(req.body.full_name || '').trim();
  const rank = String(req.body.rank || 'PVT').trim();
  const unit = String(req.body.unit || 'General').trim();
  const status = String(req.body.status || 'نشط').trim();
  const notes = String(req.body.notes || '').trim();

  if (!service_no || !full_name || !RANK_MAP[rank]) {
    return res.status(400).json({ error: 'بيانات الفرد غير مكتملة أو الرتبة غير صالحة.' });
  }

  const exists = db.prepare('SELECT id FROM personnel WHERE service_no = ?').get(service_no);
  if (exists) {
    return res.status(409).json({ error: 'الرقم العسكري مسجل مسبقاً.' });
  }

  db.prepare(`
    INSERT INTO personnel (service_no, full_name, rank, unit, status, notes)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(service_no, full_name, rank, unit, status, notes);

  logAudit(req.user, 'إضافة فرد', service_no, `إضافة الفرد ${full_name} برتبة ${rank} في وحدة ${unit}`);
  res.status(201).json({ ok: true });
});

app.patch('/api/personnel/:id', requireAuth, requirePerm(perms.canManage, 'تعديل سجلات الأفراد متاح للضباط فقط.'), (req, res) => {
  const id = Number(req.params.id);
  const person = db.prepare('SELECT * FROM personnel WHERE id = ?').get(id);
  if (!person) return res.status(404).json({ error: 'الفرد غير موجود.' });

  const full_name = String(req.body.full_name || person.full_name).trim();
  const rank = String(req.body.rank || person.rank).trim();
  const unit = String(req.body.unit || person.unit).trim();
  const status = String(req.body.status || person.status).trim();
  const notes = req.body.notes !== undefined ? String(req.body.notes).trim() : person.notes;

  if (!RANK_MAP[rank]) return res.status(400).json({ error: 'الرتبة غير صالحة.' });

  const tx = db.transaction(() => {
    db.prepare(`
      UPDATE personnel
      SET full_name = ?, rank = ?, unit = ?, status = ?, notes = ?, updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(full_name, rank, unit, status, notes, id);

    // مزامنة الرتبة والوحدة مع حساب المستخدم إن وُجد
    db.prepare(`UPDATE users SET rank = ?, unit = ?, display_name = ? WHERE service_no = ?`)
      .run(rank, unit, full_name, person.service_no);
  });
  tx();

  logAudit(req.user, 'تعديل سجل فرد', person.service_no, `تحديث بيانات ${full_name} (الرتبة: ${rank}, الحالة: ${status})`);
  res.json({ ok: true });
});

// ==========================================
// التقارير (Reports) - إنشاء / تعديل / اعتماد
// ==========================================
app.get('/api/reports', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM reports ORDER BY id DESC').all();
  res.json(rows);
});

app.post('/api/reports', requireAuth, (req, res) => {
  const title = String(req.body.title || '').trim();
  const category = String(req.body.category || 'عام').trim();
  const priority = String(req.body.priority || 'عادية').trim();
  const details = String(req.body.details || '').trim();

  if (!title || !details) {
    return res.status(400).json({ error: 'يرجى إدخال عنوان التقرير وتفاصيله.' });
  }

  const last = db.prepare('SELECT MAX(id) AS m FROM reports').get().m || 0;
  const report_code = 'RPT-' + (1001 + last);

  db.prepare(`
    INSERT INTO reports (report_code, title, category, priority, details, author_id, author_name)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(report_code, title, category, priority, details, req.user.id, `${req.user.display_name} (${req.user.service_no})`);

  logAudit(req.user, 'تسجيل تقرير', report_code, `عنوان التقرير: ${title} | التصنيف: ${category}`);
  res.status(201).json({ ok: true, report_code });
});

app.put('/api/reports/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const report = db.prepare('SELECT * FROM reports WHERE id = ?').get(id);
  if (!report) return res.status(404).json({ error: 'التقرير غير موجود.' });

  const isAuthorPending = report.author_id === req.user.id && report.status === 'قيد المراجعة';
  if (!perms.canManage(req.user) && !isAuthorPending) {
    return res.status(403).json({ error: 'لا تملك صلاحية تعديل هذا التقرير.' });
  }

  const title = String(req.body.title || report.title).trim();
  const category = String(req.body.category || report.category).trim();
  const priority = String(req.body.priority || report.priority).trim();
  const details = String(req.body.details || report.details).trim();

  if (!title || !details) {
    return res.status(400).json({ error: 'العنوان والتفاصيل مطلوبان.' });
  }

  const editorLabel = `${req.user.rank} ${req.user.display_name} (${req.user.service_no})`;
  db.prepare(`
    UPDATE reports
    SET title = ?, category = ?, priority = ?, details = ?, updated_by = ?, updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(title, category, priority, details, editorLabel, id);

  logAudit(req.user, 'تعديل تقرير', report.report_code, `تم تعديل التقرير "${title}" (العنوان السابق: "${report.title}")`);
  res.json({ ok: true });
});

app.patch('/api/reports/:id/review', requireAuth, requirePerm(perms.canReview, 'اعتماد ورفض التقارير متاح من رتبة 1SG فأعلى.'), (req, res) => {
  const id = Number(req.params.id);
  const status = String(req.body.status || '').trim();
  if (!['معتمد', 'مرفوض', 'قيد المراجعة'].includes(status)) {
    return res.status(400).json({ error: 'حالة غير صالحة.' });
  }

  const report = db.prepare('SELECT * FROM reports WHERE id = ?').get(id);
  if (!report) return res.status(404).json({ error: 'التقرير غير موجود.' });

  const reviewerLabel = `${req.user.rank} ${req.user.display_name} (${req.user.service_no})`;
  db.prepare(`
    UPDATE reports
    SET status = ?, reviewed_by = ?, reviewed_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(status, reviewerLabel, id);

  logAudit(req.user, 'مراجعة تقرير', report.report_code, `تغيير حالة التقرير "${report.title}" إلى: ${status}`);
  res.json({ ok: true });
});

// ==========================================
// سجل الترقيات والعقوبات (Service History)
// ==========================================
app.get('/api/history', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM service_history ORDER BY id DESC').all();
  res.json(rows);
});

app.post('/api/history', requireAuth, requirePerm(perms.canManage, 'إصدار الترقيات والعقوبات متاح للضباط (2LT فأعلى) فقط.'), (req, res) => {
  const service_no = String(req.body.service_no || '').trim();
  const action_type = String(req.body.action_type || '').trim();
  const to_rank = String(req.body.to_rank || '').trim();
  const details = String(req.body.details || '').trim();

  if (!service_no || !['ترقية', 'عقوبة', 'تنويه', 'نقل وحدة'].includes(action_type) || !details) {
    return res.status(400).json({ error: 'أكمل الرقم العسكري ونوع الإجراء والتفاصيل.' });
  }

  const person = db.prepare('SELECT * FROM personnel WHERE service_no = ?').get(service_no);
  if (!person) {
    return res.status(404).json({ error: 'الرقم العسكري غير موجود في سجل الأفراد.' });
  }

  if (action_type === 'ترقية' && (!to_rank || !RANK_MAP[to_rank])) {
    return res.status(400).json({ error: 'يرجى تحديد الرتبة الجديدة للترقية.' });
  }

  const issuerLabel = `${req.user.rank} ${req.user.display_name}`;
  const from_rank = person.rank;

  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO service_history (service_no, action_type, from_rank, to_rank, details, issued_by)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(service_no, action_type, from_rank, action_type === 'ترقية' ? to_rank : '', details, issuerLabel);

    if (action_type === 'ترقية') {
      db.prepare(`UPDATE personnel SET rank = ?, updated_at = datetime('now', 'localtime') WHERE service_no = ?`)
        .run(to_rank, service_no);
      db.prepare(`UPDATE users SET rank = ? WHERE service_no = ?`)
        .run(to_rank, service_no);
    }
  });
  tx();

  const auditDetail = action_type === 'ترقية'
    ? `ترقية ${person.full_name} من ${from_rank} إلى ${to_rank} — ${details}`
    : `${action_type} بحق ${person.full_name} (${service_no}) — ${details}`;

  logAudit(req.user, action_type, service_no, auditDetail);
  res.status(201).json({ ok: true });
});

// ==========================================
// الإجازات والشكاوى (Requests)
// ==========================================
app.get('/api/requests', requireAuth, (req, res) => {
  // المراجعون يرون كافة الطلبات؛ الأفراد العاديون يرون طلباتهم فقط حفاظاً على خصوصية الشكاوى
  if (perms.canReview(req.user)) {
    const rows = db.prepare('SELECT * FROM requests ORDER BY id DESC').all();
    return res.json(rows);
  }
  const rows = db.prepare('SELECT * FROM requests WHERE applicant_id = ? ORDER BY id DESC').all(req.user.id);
  res.json(rows);
});

app.post('/api/requests', requireAuth, (req, res) => {
  const type = String(req.body.type || '').trim();
  const title = String(req.body.title || '').trim();
  const date_range = String(req.body.date_range || '').trim();
  const details = String(req.body.details || '').trim();

  if (!['إجازة', 'شكوى'].includes(type) || !title || !details) {
    return res.status(400).json({ error: 'يرجى تحديد نوع الطلب والعنوان والتفاصيل.' });
  }

  db.prepare(`
    INSERT INTO requests (type, applicant_id, applicant_name, title, date_range, details)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(type, req.user.id, `${req.user.rank} ${req.user.display_name} (${req.user.service_no})`, title, date_range, details);

  logAudit(req.user, `رفع ${type}`, req.user.service_no, title);
  res.status(201).json({ ok: true });
});

app.patch('/api/requests/:id/review', requireAuth, requirePerm(perms.canReview, 'مراجعة الطلبات متاحة من رتبة 1SG فأعلى.'), (req, res) => {
  const id = Number(req.params.id);
  const status = String(req.body.status || '').trim();
  if (!['معتمد', 'مرفوض'].includes(status)) {
    return res.status(400).json({ error: 'حالة غير صالحة.' });
  }

  const reqRow = db.prepare('SELECT * FROM requests WHERE id = ?').get(id);
  if (!reqRow) return res.status(404).json({ error: 'الطلب غير موجود.' });

  const reviewerLabel = `${req.user.rank} ${req.user.display_name}`;
  db.prepare(`
    UPDATE requests SET status = ?, reviewed_by = ?, reviewed_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(status, reviewerLabel, id);

  logAudit(req.user, `مراجعة ${reqRow.type}`, `#${id}`, `القرار: ${status} | مقدم الطلب: ${reqRow.applicant_name}`);
  res.json({ ok: true });
});

// ==========================================
// الأنظمة والتعليمات (Regulations)
// ==========================================
app.get('/api/regulations', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM regulations ORDER BY id ASC').all();
  res.json(rows);
});

app.post('/api/regulations', requireAuth, requirePerm(perms.isCommander, 'إضافة الأنظمة مقتصرة على القائد العام.'), (req, res) => {
  const title = String(req.body.title || '').trim();
  const content = String(req.body.content || '').trim();
  if (!title || !content) return res.status(400).json({ error: 'العنوان والنص مطلوبان.' });

  db.prepare('INSERT INTO regulations (title, content, updated_by) VALUES (?, ?, ?)').run(title, content, req.user.display_name);
  logAudit(req.user, 'إضافة نظام', title, 'تمت إضافة مادة تنظيمية جديدة');
  res.status(201).json({ ok: true });
});

app.delete('/api/regulations/:id', requireAuth, requirePerm(perms.isCommander, 'حذف الأنظمة مقتصر على القائد العام.'), (req, res) => {
  const id = Number(req.params.id);
  const reg = db.prepare('SELECT * FROM regulations WHERE id = ?').get(id);
  if (!reg) return res.status(404).json({ error: 'النظام غير موجود.' });

  db.prepare('DELETE FROM regulations WHERE id = ?').run(id);
  logAudit(req.user, 'حذف نظام', reg.title, 'تم حذف مادة تنظيمية');
  res.json({ ok: true });
});

// ==========================================
// سجل العمليات الإدارية (Audit Log)
// ==========================================
app.get('/api/audit', requireAuth, requirePerm(perms.canAudit, 'سجل التدقيق متاح للقيادة العليا (COL فأعلى) فقط.'), (req, res) => {
  const rows = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 300').all();
  res.json(rows);
});

// ==========================================
// لوحة تحكم القائد العام - إدارة الحسابات
// ==========================================
app.get('/api/commander/users', requireAuth, requirePerm(perms.isCommander, 'هذا القسم مخصص للقائد العام فقط.'), (req, res) => {
  const rows = db.prepare(`
    SELECT id, username, display_name, service_no, rank, unit, role, active, created_at
    FROM users ORDER BY id DESC
  `).all();
  res.json(rows);
});

app.post('/api/commander/users', requireAuth, requirePerm(perms.isCommander, 'إنشاء الحسابات مخصص للقائد العام فقط.'), (req, res) => {
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');
  const display_name = String(req.body.display_name || '').trim();
  const service_no = String(req.body.service_no || '').trim();
  const rank = String(req.body.rank || 'PVT').trim();
  const unit = String(req.body.unit || 'General').trim();
  const role = ['soldier', 'officer', 'commander'].includes(req.body.role) ? req.body.role : 'soldier';

  if (!username || password.length < 8 || !display_name || !service_no || !RANK_MAP[rank]) {
    return res.status(400).json({ error: 'تأكد من تعبئة جميع الحقول وأن كلمة المرور 8 أحرف على الأقل.' });
  }

  const dup = db.prepare('SELECT id FROM users WHERE username = ? OR service_no = ?').get(username, service_no);
  if (dup) {
    return res.status(409).json({ error: 'اسم المستخدم أو الرقم العسكري مسجل مسبقاً.' });
  }

  const hash = bcrypt.hashSync(password, 12);
  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO users (username, password_hash, display_name, service_no, rank, unit, role, active)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1)
    `).run(username, hash, display_name, service_no, rank, unit, role);

    db.prepare(`
      INSERT OR IGNORE INTO personnel (service_no, full_name, rank, unit, status)
      VALUES (?, ?, ?, ?, 'نشط')
    `).run(service_no, display_name, rank, unit);
  });
  tx();

  logAudit(req.user, 'إنشاء حساب عسكري', service_no, `حساب: ${username} | الاسم: ${display_name} | الرتبة: ${rank}`);
  res.status(201).json({ ok: true });
});

app.patch('/api/commander/users/:id/active', requireAuth, requirePerm(perms.isCommander), (req, res) => {
  const id = Number(req.params.id);
  const active = req.body.active ? 1 : 0;

  if (id === req.user.id && !active) {
    return res.status(400).json({ error: 'لا يمكنك تعطيل حسابك الشخصي أثناء الجلسة.' });
  }

  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!u) return res.status(404).json({ error: 'الحساب غير موجود.' });

  db.prepare('UPDATE users SET active = ? WHERE id = ?').run(active, id);
  logAudit(req.user, active ? 'تفعيل حساب' : 'تعطيل حساب', u.service_no, `الحساب: ${u.username}`);
  res.json({ ok: true });
});

app.patch('/api/commander/users/:id/reset-password', requireAuth, requirePerm(perms.isCommander), (req, res) => {
  const id = Number(req.params.id);
  const newPassword = String(req.body.newPassword || '');
  if (newPassword.length < 8) {
    return res.status(400).json({ error: 'كلمة المرور يجب أن تكون 8 أحرف على الأقل.' });
  }

  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!u) return res.status(404).json({ error: 'الحساب غير موجود.' });

  const hash = bcrypt.hashSync(newPassword, 12);
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, id);
  logAudit(req.user, 'إعادة تعيين كلمة مرور', u.service_no, `تم تحديث كلمة مرور الحساب: ${u.username}`);
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`🚀 MILITARY FORCE MDT يعمل الآن على: http://localhost:${PORT}`);
});