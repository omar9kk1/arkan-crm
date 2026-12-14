# Remaining Work — Arkan CRM

آخر مراجعة للكود: **2026-12-13**. هذا الملف يعكس حالة الكود الحالية، وليس توقعات أو خطة قديمة.

**عدد المهام المفتوحة:** 9 محاور قبل VPS (34 بندًا) + 3 محاور لتحويل العملات (2 بنود) + 8 محاور مؤجلة (22 بندًا) = 58 بندًا مفتوحًا.

> لا تمنح هذه القائمة إذنًا لتغيير قاعدة بيانات حقيقية أو أسرار أو صلاحيات. راجع `AGENTS.md` و`PROJECT_CONTEXT.md` قبل التنفيذ.

## تم إنجازه ولا يحتاج إعادة فتح

هذه بنود كانت مفتوحة في التوثيق القديم وتم التحقق من تنفيذها في الكود الحالي:

- [x] مصادقة حقيقية: JWT access + opaque refresh + HttpOnly cookies + CSRF + rate limiting + `authVersion`.
- [x] أدوار OWNER/MANAGER/EMPLOYEE مع حُرّاس خادم وعزل صفوف على مستوى الاستعلام.
- [x] إدارة الحسابات والمديرين والفريق وصلاحيات المراجعة المستقلة.
- [x] العملاء وجهات الاتصال والملاك مع سياسات خصوصية.
- [x] العقارات: CRUD، P/A codes، مراجعة، طلب تعديلات، إعادة إرسال، Trash OWNER، صور خاصة.
- [x] الصفقات والعمولات وتأكيد الصرف داخل معاملات ذرية.
- [x] المالية: دفتر موحد، مصاريف يدوية، ملخصات KWD، صرف عمولات idempotent.
- [x] تحويل EGP→KWD التلقائي مع حفظ سعر تاريخي ثابت وBackfill preview/apply محمي.
- [x] المتابعات والمواعيد والتذكيرات والإشراف.
- [x] الإشعارات داخل التطبيق + Web Push اختياري + سجل نظام OWNER.
- [x] تخزين صور محلي خاص مع فحص بايتات وإعادة ترميز وإزالة metadata.
- [x] Finance FX background reconciliation worker: discovery دوري، دفعات صغيرة، سعر تاريخي، تحديثات شرطية، retry/backoff، shutdown نظيف، ومُختبر على قاعدة الاختبار.
- [x] تفعيل Finance FX worker على `arkan_crm` بتاريخ `2026-12-13` والتحقق من أول تحويل تاريخي بنجاح بعد نسخة احتياطية متحققة.
- [x] **27 migration** متعقبة، و**101 ملف spec**، وبناء/typecheck/lint ناجح.

## 1. قبل VPS (9 مهام)

### 1.1 حماية اختبارات Backend من قاعدة غير الاختبار

- [ ] إضافة تحقق `SELECT current_database()` داخل `resetDatabase` ورفض أي اسم غير `arkan_crm_api_test` قبل `TRUNCATE`.
- [ ] رفض `TEST_DATABASE_URL` إذا كان اسم القاعدة لا يطابق الاسم المسموح.
- [ ] إضافة اختبار يثبت أن الحارس يمنع `arkan_crm`.

**الملف:** `apps/backend/test/support/test-app.ts`.

### 1.2 مسار إنتاجي لإنشاء أول OWNER

- [ ] إنشاء `create-owner.cjs` آمن (بريد + كلمة مرور + `--apply --confirm`) أو توسيع `promote-owner` لإنشاء MANAGER أولي.
- [ ] منع seed في production (موجود) وتوثيق مسار أول OWNER في runbook.
- [ ] اختبار العملية على قاعدة فارغة ثم تسجيل دخول OWNER.

**الحالة الحالية:** seed ينشئ MANAGER/EMPLOYEE فقط، و`promote-owner.cjs` يرقّي MANAGER موجودًا فقط.

### 1.3 الحضور والانصراف

- [ ] تنفيذ حضور خادمي حقيقي (API + `AttendanceRecord` + AuditLog + صلاحيات + منع تكرار) **أو** إزالة المسارات من التنقل نهائيًا حتى التنفيذ.
- [ ] إزالة/عزل مكوّنات mock غير المستخدمة.
- [ ] اختبارات backend + browser للحضور.

**الحالة الحالية:** `/manager/attendance` و`/employee/attendance` Coming Soon، ولا API حضور، وبعض مكوّنات mock ما زالت في `features/`.

### 1.4 Docker إنتاجي آمن وقاعدة غير مكشوفة

- [ ] عدم نشر PostgreSQL على `0.0.0.0:5433` في الإنتاج؛ ربطه بشبكة داخلية فقط.
- [ ] كلمة مرور من secret/env غير متتبعة، وعدم استخدام بيانات Compose التطويرية.
- [ ] Compose إنتاجي يضم frontend/backend/proxy/healthchecks/restart policy.
- [ ] فصل شبكات DB/Redis عن الواجهة العامة.

**الملف الحالي:** `docker-compose.yml` مخصص للتطوير ويكشف 5433 ببيانات افتراضية.

### 1.5 بناء Frontend للمصادقة وAPI وCSP

- [ ] تمرير `NEXT_PUBLIC_API_URL` إلزاميًا في بناء الإنتاج (لا default localhost).
- [ ] تمرير `NEXT_PUBLIC_AUTH_MODE=cookie` أو `dual` بما يطابق الخادم.
- [ ] اختيار `CSP_MODE` بوعي (`report-only` مؤقتًا أو `enforce` بعد المراجعة).
- [ ] التحقق من الحزمة الناتجة وعدم وجود عنوان localhost أو legacy افتراضي.

**الملف:** `docker/frontend.Dockerfile` و`apps/frontend/lib/auth-mode.ts` و`lib/csp.ts`.

### 1.6 تخزين دائم لصور العقارات

- [ ] وضع `STORAGE_ROOT` على volume دائم (أو storage خارجي).
- [ ] نسخ احتياطي دوري واختبار استعادة للصور.
- [ ] التأكد من بقاء الصور بعد إعادة نشر الحاوية.

**الحالة الحالية:** `StorageService` يكتب على filesystem محلي، والافتراضي `%USERPROFILE%\.arkan-crm\storage`.

### 1.7 HTTPS وReverse Proxy وإعدادات الأمان

- [ ] TLS/HTTPS + domain + reverse proxy (Nginx/Caddy/Traefik).
- [ ] HSTS وSecurity headers المناسبة للـproxy.
- [ ] ضبط `TRUST_PROXY` على عناوين الـproxy فقط، وليس `true/*`.
- [ ] التأكد من `COOKIE_SECURE=true` و`FRONTEND_ORIGIN` النهائي.

### 1.8 النسخ الاحتياطي والاستعادة والمراقبة

- [ ] Backup دوري لقاعدة البيانات + الصور + الأسرار (بشكل منفصل).
- [ ] اختبار Restore فعلي على قاعدة disposable.
- [ ] Monitoring/alerting أساسي + قنوات تنبيه.
- [ ] خطة retention وتوثيق runbook.

### 1.9 الاختبارات النهائية من المتصفح

- [ ] Login cookie + CSRF + refresh + logout.
- [ ] أدوار OWNER/MANAGER/EMPLOYEE وعدم وجود 401/403 loops.
- [ ] رفع/عرض الصور الخاصة وسياسة الرؤية.
- [ ] الإشعارات وService Worker/Web Push.
- [ ] الصفقات + المالية + تحويل EGP→KWD + unresolved warning.
- [ ] Trash/restore/review flow.

## 2. تحويل العملات (3 محاور)

### 2.1 قاعدة جديدة وفارغة

- [ ] بعد `db:deploy` على قاعدة جديدة، تحقق أن **كل الـ27 migration** مطبقة، بما فيها `20261122120000_finance_fx_reporting`.
- [ ] لا Backfill مطلوب لقاعدة فارغة؛ لا توجد حركات EGP قديمة.

### 2.2 قاعدة `arkan_crm` القديمة

- [x] Migration رقم 27 مطبّق على `arkan_crm`، و`schemaReady=true` في معاينة القراءة فقط.
- [x] أخذ نسخة احتياطية متحققة وموافقة صريحة قبل تفعيل الـworker.
- [x] تفعيل `FINANCE_FX_WORKER_ENABLED=true` بعد المراجعة، ومراقبة أول تحويل.
- [x] إبقاء الـworker معطّلًا افتراضيًا في الكود وتوثيق مفتاح الإيقاف الفوري.
- [x] إبقاء `finance:fx:backfill:test` محصورًا بقاعدة `arkan_crm_api_test`.

### 2.3 الحركة القديمة EGP

- [x] معاينة القراءة فقط لحركة EGP تاريخية غير محوّلة، دون حفظ أو تعديل أي بيانات.
- [x] بعد تفعيل الـworker: تم التحقق من حفظ السعر والمبلغ المعادل وتاريخ السعر والمزوّد وحالة `CONVERTED`.
- [x] التحقق من عدم تغيّر المبلغ الأصلي والعملة والاتجاه و`sourceId` وعدد حركات `FinanceMovement`.
- [x] الـCLI اليدوي يبقى fallback فقط، وليس مطلوبًا للتشغيل العادي.

> **مهم:** هذه البنود لا تنطبق على جهاز جديد بقاعدة فارغة. الجهاز الجديد يطبّق الـ27 migrations فقط.

## 3. تحسينات مؤجلة (8 مهام)

### 3.1 Finance غير المحدود

- [ ] تجميع ملخصات Finance في SQL (`groupBy`/`SUM` أو endpoint ملخص) بدل قراءة كل الحركات في Node لكل صفحة.

### 3.2 تحميل الصفقات والخيارات

- [ ] إضافة pagination/إحصاءات خادمية للصفقات.
- [ ] إزالة العملاء من `/deals/options` والاعتماد على `/deals/client-options`.
- [ ] إضافة فلتر `propertyId` لربط صفقة العقار دون مسح كل الصفقات.

### 3.3 البحث والتوصيات

- [ ] وضع حد/ترتيب خادمي لـ`recommendationCandidates`، أو إرجاع أفضل المرشحين فقط.
- [ ] مراجعة كفاءة البحث والفلترة مع نمو البيانات.

### 3.4 تنظيم الخدمات والمكونات

- [ ] تقسيم `properties.service.ts` و`followups.service.ts` عند أول تعديل وظيفي.
- [ ] استخراج المكونات المشتركة بين manager/employee.
- [ ] تحسين وصولية بطاقة الإشعار، وحذف المكونات/الوحدات الميتة.

### 3.5 الاختبارات المتقطعة

- [ ] تثبيت الفشل العابر في `owner-manager-employee-hierarchy.spec.ts` (login cookie 500 مرة واحدة).
- [ ] تسجيل الاستجابة/stack عند الفشل.

### 3.6 CI وE2E وcoverage

- [ ] GitHub Actions يشغّل `check` + `test` + `build`.
- [ ] E2E/Playwright لمسارات المصادقة والصور والمالية.
- [ ] Coverage thresholds مناسبة.

### 3.7 الاعتماديات وCSP والمراقبة المتقدمة

- [ ] خطة ترقية Prisma 7 لمعالجة تحذيرات `deepmerge-ts` بدل `npm audit fix --force`.
- [ ] تفعيل CSP `enforce` بعد مراقبة `report-only`.
- [ ] Request IDs + structured logging + metrics.

### 3.8 المميزات غير المكتملة

- [ ] التقارير والتسويق (Coming Soon).
- [ ] واجهة/API الرواتب (`PayrollModule` فارغ).
- [ ] S3-compatible storage بدل filesystem محلي.
- [ ] Smart Paste خادمي/AI بدل regex فقط.
- [ ] أي تكاملات بريد/SMS/مدفوعات عند الحاجة.

## Explicitly Deferred

- Reports and marketing remain Coming Soon حتى طلب صريح.
- لا تبدأ توسعات Rate Limiting أو تغييرات Prisma schema أو CSP enforcement جديدة خارج البنود أعلاه دون طلب.
- لا تمسح أي مهمة قديمة قبل التحقق من الكود الحالي.

## Verification Notes

- هذا الملف لا يعدو كونه خطة؛ الكود هو المرجع.
- أي مهمة تلمس قاعدة بيانات حقيقية تحتاج موافقة صريحة ونسخة احتياطية.
- أي تغيير في الصلاحيات/المصادقة/الماليات/الصور يحتاج مراجعة أمنية واختبارات.
- راجع `PROJECT_CONTEXT.md` للتفاصيل، و`docs/reports/` للتقارير الحديثة.
