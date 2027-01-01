MILITARY FORCE | MDT — نسخة واجهة رسمية جاهزة لربط Firebase

محتويات الحزمة:
- index.html: الواجهة مع الشعار الصحيح sector-logo.webp
- style.css: التنسيق
- app.js: Firebase Authentication + طلب انتساب معلق
- firestore.rules: قواعد حماية أولية
- sector-logo.webp: شعار القطاع

مهم جداً:
هذه الحزمة ليست نظاماً إنتاجياً مكتملاً بعد. يجب إعداد مشروع Firebase ونشر القواعد
وإضافة إعدادات المشروع في app.js قبل أن يعمل تسجيل الدخول وإنشاء الحسابات.
لا ترفعها وتستخدمها ببيانات حقيقية قبل إكمال إعداد Firebase واختبار القواعد.

إعداد Firebase:
1) أنشئ مشروعاً في Firebase Console.
2) أضف Web App وانسخ firebaseConfig.
3) استبدل القيم PASTE_ داخل app.js بالقيم الحقيقية.
4) فعّل Authentication > Sign-in method > Email/Password.
5) أنشئ Cloud Firestore.
6) انشر محتوى firestore.rules من تبويب Rules.
7) أضف دومين GitHub Pages ضمن Authentication > Settings > Authorized domains.

آلية الانتساب:
- المستخدم ينشئ حساب بريد/كلمة مرور.
- ينشأ طلب membershipRequests بحالة pending.
- لا يحصل على ملف مستخدم نشط ولا صلاحيات بمجرد التسجيل.
- يحتاج مسؤول مخوّل إلى مراجعة الطلب وتفعيله من خلال إجراء إداري موثوق.
- لا تمنح صلاحية canApproveMembership من واجهة المتصفح مطلقاً.

تنبيه أمني:
قواعد Firestore المرفقة بداية مقيدة وليست مصفوفة صلاحيات نهائية لكل رتبة.
قبل الاستخدام الفعلي يجب بناء Cloud Function أو بيئة إدارية موثوقة للموافقة
وإنشاء users profile، والتحقق من التسلسل الإداري، ثم كتابة قواعد مستقلة لكل مجموعة
وبياناتها. لا تضع Service Account أو مفاتيح Admin SDK في ملفات GitHub Pages.
