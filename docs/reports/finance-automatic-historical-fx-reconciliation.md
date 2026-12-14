# المصالحة التاريخية التلقائية لأسعار الصرف في Finance

**التاريخ:** 2026-12-12

**الحالة:** منفّذ ومختبر على قاعدة الاختبار المعزولة فقط. الـworker معطّل افتراضيًا، ولم تُنفّذ أي كتابة أو تفعيل على قاعدة `arkan_crm`. لم يتم commit أو push.

> **تحديث 2026-12-13:** تم تفعيل الـworker على `arkan_crm` وتحويل الحركة القديمة تلقائيًا. راجع `docs/reports/finance-fx-worker-real-activation.md`.

---

## 1. لماذا كانت المصالحة التاريخية يدوية سابقًا؟

التحويل التلقائي السابق كان يعمل فقط عند **إنشاء مصروف EGP جديد**:

1. تُجلب أسعار الصرف خارج معاملة قاعدة البيانات.
2. يُحسب `reportingAmount` بالدينار.
3. تُحفظ الحركة بحالة `CONVERTED`.

الحركات القديمة التي أُنشئت قبل إضافة الحقول أو قبل تطبيق migration 27 بقيت بحالة `UNRESOLVED` و`reportingAmount = null`. كان الحل السابق هو:

- `finance:fx:preview` لمعاينة القراءة فقط.
- `finance:fx:backfill:test` للتطبيق، لكنه محصور بقاعدة `arkan_crm_api_test`.

لذلك لم تكن هناك طريقة آمنة وتلقائية لمعالجة حركة EGP تاريخية على قاعدة `arkan_crm` دون تشغيل أمر يدوي. هذه المهمة تضيف worker خلفيًا يعالجها تلقائيًا عند تفعيله بعد المراجعة.

---

## 2. معمارية الـworker والجدولة

الملف الجديد:

`apps/backend/src/finance/finance-fx-reconciliation.service.ts`

الـworker:

- يعمل داخل عملية Nest الحالية.
- لا يستخدم Redis أو BullMQ أو خدمة خارجية جديدة.
- يُسجّل عبر `OnApplicationBootstrap` ويُنظّف عبر `OnModuleDestroy`.
- لا يمنع startup: أول تشغيل يُجدول بعد `FINANCE_FX_WORKER_STARTUP_DELAY_SECONDS` ولا يُنتظر.
- بعد كل تشغيل يجدول التشغيل التالي بعد `FINANCE_FX_WORKER_INTERVAL_SECONDS`.
- عند فشل المزوّد/الدفعة يستخدم **exponential backoff** على مستوى التشغيل:
  - `interval × 2^failures` مع سقف ساعة واحدة.
- يمنع التداخل:
  - `currentRun` مشترك، وأي استدعاء متزامن يعيد نفس الـPromise بدل بدء تشغيل ثانٍ.
  - لا يُجدول التشغيل التالي إلا بعد انتهاء الحالي.
- عند shutdown:
  - يلغي المؤقت.
  - ينتظر التشغيل الحالي إن وجد.
  - لا يجدول تشغيلًا جديدًا.

### الاكتشاف

يبحث فقط عن الحركات المؤهلة:

```text
reportingAmount = null
fxStatus != CONVERTED
currency in (EGP, KWD)
```

- `EGP`: تحويل تاريخي.
- `KWD`: إصلاح metadata فقط.
- العملات الأخرى: لا تُلمس، تبقى `UNRESOLVED`، ويُسجّل ملخص دوري مختصر لأسبابها.

### الدفعات

- `FINANCE_FX_WORKER_BATCH_SIZE` افتراضيًا `5` وبحد أقصى `50`.
- ترتيب `occurredAt` ثم `id` لضمان تقدم ثابت.
- داخل الدفعة، يُخزّن سعر كل تاريخ في `Map`؛ الحركات المتعددة بنفس التاريخ لا تكرر طلب المزوّد.
- إذا فشل طلب تاريخ داخل الدفعة، لا يُعاد الطلب لنفس التاريخ في نفس الدفعة.

---

## 3. قواعد التحويل التاريخي

لكل حركة EGP:

1. يُستخدم `occurredAt` الأصلي بصيغة `YYYY-MM-DD`.
2. يُطلب سعر EGP→KWD لذلك التاريخ من نفس `FxRateService`.
3. يُطبق نفس قواعد الأمان الحالية:
   - HTTPS فقط.
   - host مثبت.
   - رفض redirects.
   - مهلة 8 ثوانٍ.
   - رفض سعر أحدث من تاريخ الحركة.
   - قبول أحدث سعر سابق ضمن 7 أيام كحد أقصى.
4. يُحسب المبلغ باستخدام `Prisma.Decimal` و`ROUND_HALF_UP` إلى 3 منازل.
5. يُحدّث فقط:
   - `reportingAmount`
   - `fxStatus = CONVERTED`
   - `fxRate`
   - `fxRateDate`
   - `fxProvider`

مثال تحقق عام (ليس بيانات شركة):

- يُستخدم تاريخ الحركة الأصلي.
- يُقبل السعر من المزوّد وفق قواعد HTTPS والتاريخ وحد 7 أيام.
- يُحسب المعادل ويُقرب إلى 3 منازل عشرية.
- هذا مثال تحقق عام، وليس سعرًا مثبتًا في الكود.

### حركات KWD القديمة

- `reportingAmount = original amount`.
- `fxStatus = NOT_REQUIRED`.
- لا يُستدعى المزوّد.

### العملات غير المدعومة

- لا يُخترع سعر.
- تبقى `UNRESOLVED`.
- يُسجّل ملخص داخلي بأسماء العملات والأعداد، دون بيانات عملاء.

---

## 4. الأمان المالي والتزامن

الـworker لا ينشئ أي `FinanceMovement` جديد. كل كتابة هي `updateMany` شرطية:

```text
WHERE id = ...
  AND amount = القيمة الأصلية المقروءة
  AND currency = العملة الأصلية المقروءة
  AND reportingAmount IS NULL
  AND fxStatus != CONVERTED
```

البيانات المكتوبة فقط:

```text
reportingAmount, fxStatus, fxRate, fxRateDate, fxProvider
```

لا يتغير:

- المبلغ الأصلي.
- العملة الأصلية.
- الاتجاه.
- `sourceId`.
- `dealId` / `commissionId` / `manualExpenseId`.
- مبالغ الصفقات أو العمولات.
- حالة الصرف أو تاريخه.
- حالة العقار.
- أي سعر محفوظ مسبقًا.

### Idempotency والتزامن

- الحركة المحوّلة سابقًا لا يعاد حسابها لأن الاستعلام يستبعد `reportingAmount != null`.
- التحديث الشرطي يمنع سباق عمليتين من استبدال تحويل مكتمل.
- `currentRun` يمنع تشغيلين متزامنين داخل نفس العملية.
- إذا توقف العملية قبل التحديث، تبقى الحركة `UNRESOLVED`.
- لا توجد معاملة مفتوحة أثناء طلب HTTP.

### فشل المزوّد

- تبقى الحركة unresolved.
- يُحفظ المبلغ الأصلي كما هو.
- لا تُكتب قيمة صفرية أو سعر مخترع.
- يُسجّل خطأ مختصر بدون أسرار أو بيانات عملاء.
- يُعاد المحاولة لاحقًا بعد backoff.
- النجاحات السابقة لا تُعاد.

---

## 5. الملفات المعدّلة

### كود جديد

- `apps/backend/src/finance/finance-fx-reconciliation.service.ts`

### كود محدّث

- `apps/backend/src/finance/finance.module.ts` — تسجيل الـworker.
- `apps/backend/src/config/environment.ts` — متغيرات التفعيل والجدولة.
- `apps/backend/.env.example` — أسماء المتغيرات الاختيارية (بلا أسرار).

### اختبارات

- `apps/backend/test/finance-fx-reconciliation.spec.ts`

### توثيق

- `PROJECT_CONTEXT.md`
- `README.md`
- `TODO.md`
- `docs/reports/finance-automatic-historical-fx-reconciliation.md`

لم تُجرَ تغييرات على الواجهة أو التصميم أو قواعد العمل المالية الحالية.

---

## 6. الإعداد المطلوب للتفعيل

المتغيرات:

```dotenv
FINANCE_FX_WORKER_ENABLED=false
FINANCE_FX_WORKER_INTERVAL_SECONDS=300
FINANCE_FX_WORKER_STARTUP_DELAY_SECONDS=10
FINANCE_FX_WORKER_BATCH_SIZE=5
```

- `FINANCE_FX_WORKER_ENABLED` افتراضيًا `false`.
- الحد الأدنى للفاصل: 30 ثانية.
- الحد الأقصى: 24 ساعة.
- تأخير startup: 0..3600 ثانية.
- حجم الدفعة: 1..50.
- Backoff الأقصى: ساعة واحدة.

**لا تعدّل `.env` الحقيقي في هذه المهمة.** التفعيل يتم فقط بعد الموافقة والنسخة الاحتياطية.

---

## 7. معاينة القراءة فقط للحركة الحالية

تم تشغيل معاينة القراءة فقط على قاعدة التطوير المحلية:

- migration 27 مطبّق (`schemaReady=true`).
- `applyAllowed=false` لأن CLI التطبيق ما زال محصورًا بقاعدة الاختبار.
- وُجدت حركات تاريخية غير محوّلة.
- لم يتم تعديل أي صف.
- لا تُوثّق القيم المالية الحقيقية في هذا التقرير.

---

## 8. خطة التفعيل الآمنة على `arkan_crm`

### الخطوة 1 — التحقق من الترحيل

```powershell
Set-Location apps/backend
npx prisma migrate status
Set-Location ../..
```

- يجب أن تظهر `arkan_crm`.
- يجب أن تكون كل الـ27 migrations مطبقة، بما فيها `20261122120000_finance_fx_reporting`.

### الخطوة 2 — نسخة احتياطية متحققة

- `pg_dump` كامل لقاعدة `arkan_crm`.
- حفظ SHA-256.
- اختبار `pg_restore --list` أو استعادة على قاعدة disposable.
- عدم المتابعة إذا فشل التحقق.

### الخطوة 3 — جرد القراءة فقط

```powershell
node --env-file-if-exists=apps/backend/.env apps/backend/dist/scripts/finance-fx-backfill.js --preview --limit=20
```

- المتوقع: عرض الحركات التاريخية غير المحوّلة فقط؛ لا كتابة.

### الخطوة 4 — تفعيل الـworker صراحة

في `.env` الحقيقي فقط بعد الموافقة:

```dotenv
FINANCE_FX_WORKER_ENABLED=true
```

ثم أعد تشغيل backend:

```powershell
npm run backend:restart
```

اختياريًا اضبط الفاصل/الدفعة/التأخير حسب المراقبة.

### الخطوة 5 — مراقبة أول تحويل

راقب سجل backend:

```powershell
npm run backend:logs
```

ابحث عن:

```text
Finance FX reconciliation: scanned=1 converted=1 repairedKwd=... failed=0 ...
```

ثم تحقق من الصف:

- `reportingAmount` محفوظ.
- `fxStatus = CONVERTED`.
- `fxRate` و`fxRateDate` و`fxProvider` محفوظة من المزوّد.
- `amount` و`currency` و`direction` و`sourceId` لم تتغير.

### الخطوة 6 — التحقق من عدم تغيّر البيانات المالية

- عدد `FinanceMovement` قبل/بعد لم يتغير.
- مبالغ الصفقات والعمولات لم تتغير.
- حالات الصرف وتواريخ الدفع لم تتغير.
- حالة العقار لم تتغير.
- `unresolvedCount` في Finance انخفض للحركة المؤهلة.
- التحذير يختفي بعد تحديث الصفحة الطبيعي.

### الخطوة 7 — الإيقاف الفوري الآمن

عند أي مشكلة:

```dotenv
FINANCE_FX_WORKER_ENABLED=false
```

ثم:

```powershell
npm run backend:restart
```

- يتوقف الجدولة الجديدة.
- قد تكتمل دفعة جارية قصيرة قبل التوقف.
- لا تُحذف أي بيانات.
- الحركات غير المكتملة تبقى `UNRESOLVED` ويمكن معالجتها لاحقًا.

---

## 9. نتائج الاختبارات والتحقق

- `npm run typecheck` — ناجح.
- `npm run lint` — ناجح.
- `npm run build` — ناجح (Next.js 26 route + CSP manifest).
- اختبارات مركزة:
  - `finance-fx-reconciliation.spec.ts`
  - `finance.spec.ts`
  - `deals.spec.ts`
  - `fx-rate.spec.ts`
  - `finance-fx-backfill.spec.ts`
  - `finance-fx-backfill-guard.spec.ts`
  - `frontend-finance-model.spec.ts`
- النتيجة: **7 suites / 50 tests passed**.
- الاختبار الجديد وحده: **10 tests passed**.

غطّت الاختبارات:

1. الاكتشاف التلقائي للحركات unresolved.
2. استخدام تاريخ الحركة الأصلي.
3. الدقة والتقريب إلى ثلاثة منازل عشرية.
4. إصلاح حركة KWD القديمة.
5. عدم إنشاء `FinanceMovement` جديدة.
6. عدم تغيير المبلغ/العملة/الاتجاه/source.
7. عدم تغيير حالة العمولة.
8. بقاء التحويلات السابقة كما هي.
9. Idempotency عند إعادة التشغيل.
10. أمان التشغيل المتزامن.
11. فشل المزوّد ثم إعادة المحاولة.
12. بقاء العملات غير المدعومة unresolved.
13. عدم حجب startup.
14. تنظيف المؤقت عند shutdown.
15. عدم كتابة أي شيء عند تعطيل الـworker.
16. تحديث ملخصات KWD و`unresolvedCount`.
17. استمرار تحويل المصروف الجديد في الاختبارات الحالية.
18. استمرار اختبارات الصفقات/العمولات الحالية.

---

## 10. القيود والمخاطر المتبقية

- الـworker **معطّل افتراضيًا** ولم يُفعّل على `arkan_crm`.
- لا يوجد distributed lock بين أكثر من عملية backend؛ `currentRun` يحمي العملية الواحدة فقط. النشر الحالي single-instance، وأي تعدد instances يحتاج قفلًا على مستوى قاعدة البيانات أو queue.
- العملات غير EGP/KWD تبقى unresolved ولا تُحوّل تلقائيًا.
- لا يوجد cache دائم لأسعار الصرف؛ الكاش داخل الدفعة فقط.
- فشل المزوّد يؤجل المعالجة حسب backoff، ولا يحفظ سعرًا بديلًا.
- لا يوجد UI خاص بالمصالحة، ولا زر تحويل؛ هذا مقصود.
- التفعيل الحقيقي يحتاج موافقة ونسخة احتياطية ومراقبة أول تحويل.
- لم يتم commit أو push في هذه المهمة.
