# إصلاح التحميل الدائم في «متابعات الموظفين» — Manager Follow-ups Supervision Fix

**التاريخ:** 2026-12-14

**النوع:** إصلاح واجهة محدود + اختبار انحدار. لم تُعدّل قاعدة البيانات، ولم تُنفّذ migration/seed/reset، ولم يُلمس Backend أو Auth أو Notifications أو Finance/FX.

**الصفحة:** `/manager/followups` → تبويب «متابعات الموظفين».

---

## 1. السبب الجذري

السبب المؤكد من تقرير التشخيص السابق ومن الكود الحالي:

- `SupervisionSection` كانت `loading` تبدأ `true` في:
  - `apps/frontend/features/manager-followups/components/supervision-section.tsx:88`
- دالة `load` هي المسار الوحيد الذي:
  - يجلب `GET /follow-ups/manager/overview`
  - يجلب `GET /follow-ups/manager/summary`
  - يضبط `setLoading(false)` في `finally`
  - `supervision-section.tsx:126-165`
- لم يكن هناك Effect يستدعي `load` عند mount أو عند تغير `tab`/`status`/`employeeUserId`/البحث المؤجل.
- `refreshSignal` كان ثابتًا `0` من الصفحة الأم:
  - `manager-followups-page.tsx:80`
- لذلك بقي `busy = loading && rows.length === 0` صحيحًا دائمًا:
  - `supervision-section.tsx:404`
- بقيت رسالة التحميل هي المحتوى الوحيد، وبقيت التبويبات والفلاتر والقائمة مخفية خلف `!busy`:
  - `supervision-section.tsx:408-420`

هذا يفسر أيضًا غياب `/follow-ups/manager/overview` و`/follow-ups/manager/summary` من Network: لم يكونا يُطلبان أصلًا. أما `/follow-ups/manager/employees` فله Effect مستقل عند mount، ولم يكن غيابه من اللقطات كافيًا للجزم بأنه لم يُستدعَ.

---

## 2. الإصلاح المنفّذ

أُضيف Effect واحد فقط في `SupervisionSection`، بنفس نمط `FollowUpsBoard`:

```tsx
// Initial load, and a reload whenever the debounced search, tab, status or
// responsible-employee filter changes. This is the same pattern as
// FollowUpsBoard; without it the section stays at loading=true forever.
useEffect(() => {
  void load();
}, [load]);
```

**الموقع:** `supervision-section.tsx:207-212` (بعد `loadMore` وقبل `loadEmployeeOptions`).

### لماذا هذا كافٍ؟

`load` هي `useCallback` تعتمد على:

```tsx
[debouncedQuery, tab, status, employeeUserId]
```

لذلك الـEffect:

- يعمل مرة عند mount.
- يعيد الجلب عند تغيير التبويب.
- يعيد الجلب عند تغيير حالة المتابعة.
- يعيد الجلب عند اختيار موظف.
- يعيد الجلب بعد انتهاء debounce البحث.
- يضبط `loading=false` عند النجاح أو الفشل.
- يترك زر «إعادة المحاولة» يظهر عند الفشل.

لم تُضف أي حالة جديدة، ولم تُغيَّر واجهة المستخدم أو الصلاحيات أو الـAPI.

---

## 3. الملفات المعدّلة

### الكود

- `apps/frontend/features/manager-followups/components/supervision-section.tsx`
  - إضافة Effect واحد فقط (7 أسطر مع التعليق).

### الاختبارات

- `apps/backend/test/frontend-supervision-load.spec.ts` (جديد)
  - اختبار انحدار يمنع حذف Effect التحميل الأولي.
  - يتحقق من أن `load` تعتمد على `debouncedQuery/tab/status/employeeUserId` حتى تعيد الجلب عند الفلاتر.

### التوثيق

- `docs/reports/followups-supervision-freeze-fix.md` (هذا التقرير).

لم تُعدّل:
- Backend.
- Auth.
- Notifications.
- Finance / FX worker.
- Prisma schema/migrations.
- التصميم أو CSS.
- `.env`.

---

## 4. الفرق قبل/بعد

### قبل

```tsx
  }, []);

  // Host-shell refresh counter → reload the feed.
  const loadEmployeeOptions = useCallback(
```

- لا يوجد استدعاء أولي لـ`load`.
- `loading` يبقى `true`.
- التبويبات والفلاتر والقائمة لا تُرسم.

### بعد

```tsx
  }, []);

  // Initial load, and a reload whenever the debounced search, tab, status or
  // responsible-employee filter changes. This is the same pattern as
  // FollowUpsBoard; without it the section stays at loading=true forever.
  useEffect(() => {
    void load();
  }, [load]);

  // Host-shell refresh counter → reload the feed.
  const loadEmployeeOptions = useCallback(
```

- أول تحميل يبدأ فور mount.
- الفلاتر والبحث تعيد الجلب عبر تغير هوية `load`.
- `loading` يصبح `false` بعد انتهاء الطلب.

---

## 5. سلامة الأداء والسلوك

- **Infinite render loop:** لا. `load` هو `useCallback` مستقر ما دامت اعتمادياته لم تتغير؛ الـEffect لا يعيد setState بلا تغير في الاعتماديات.
- **Infinite API requests:** لا. كل تغيير فعلي في فلتر/بحث يستدعي `load` مرة واحدة. React Strict Mode قد يجعل أول Effect يعمل مرتين في التطوير، وهذا سلوك متوقع وليس loop.
- **Stale responses:** محفوظة عبر `requestIdRef` الموجود مسبقًا؛ النتيجة القديمة لا تُطبَّق.
- **Pagination:** `loadMore` لم يتغير، ويستخدم `cursorRef` و`busyRef`.
- **Debounce:** `useDebouncedValue` لم يتغير؛ البحث يعيد الجلب بعد 300ms فقط.
- **Refresh Signal:** Effect الخاص به بقي كما هو.
- **Strict Mode:** لم يُعطَّل.
- **حالة التحميل:** تُغلق في `finally` عند النجاح أو الفشل.
- **زر إعادة المحاولة:** يظهر عند `!busy && error && rows.length === 0`، وأصبح قابلًا للوصول لأن `loading` لم يعد عالقًا.

### ملاحظة أداء

بما أن القسمين يبقيان mounted في `ManagerFollowups`، فإن الإصلاح يجعل supervision يجلب overview/summary عند فتح صفحة المتابعات حتى قبل الضغط على التبويب. هذا طلبان إضافيان صغيران، مقابل ضمان جاهزية التبويب وعدم تكرار العطل. لم يُغيَّر هذا التصميم ضمن نطاق الإصلاح.

---

## 6. نتائج الاختبارات

### اختبار الانحدار الجديد

```powershell
npm run test -w @arkan/backend -- frontend-supervision-load.spec.ts
```

**النتيجة:** `1 suite passed، 2 tests passed`.

### اختبارات Follow-ups التكاملية

تم التحقق أولًا من قاعدة الاختبار:

- `DATABASE_URL = arkan_crm_api_test`
- `27 migrations found`
- `Database schema is up to date!`

ثم:

```powershell
npm run test -w @arkan/backend -- followups.spec.ts followups-manager.spec.ts followups-manager-notifications.spec.ts followups-pagination.spec.ts followup-history-authorization.spec.ts followups-sync-optimization.spec.ts followups-supervision-employees.spec.ts frontend-supervision-load.spec.ts
```

**النتيجة:** `8 suites passed، 53 tests passed`.

### اختبارات نموذج الواجهة المرتبطة

```powershell
npm run test -w @arkan/backend -- frontend-followups-model.spec.ts frontend-manager-followup-toggle.spec.ts frontend-supervision-load.spec.ts
```

**النتيجة:** `3 suites passed، 41 tests passed`.

### TypeScript / Lint / Build

- `npm run typecheck` — **ناجح** (shared + backend + frontend).
- `npm run lint` — **ناجح**.
- `npm run build` — **ناجح** (Next.js 26 routes + CSP manifest).

---

## 7. فحص الصفحة والشبكة

### ما تم تنفيذه

- تحليل المصدر يثبت أن `load` أصبحت مربوطة بـEffect أولي.
- اختبارات backend تثبت أن المسارات الثلاثة موجودة وتعمل ضمن صلاحيات OWNER/MANAGER:
  - `/follow-ups/manager/overview`
  - `/follow-ups/manager/summary`
  - `/follow-ups/manager/employees`
- الاختبارات التكاملية تغطي pagination، الفلاتر، الإشراف، والصلاحيات.

### ما تعذّر تنفيذه

لم يتم تنفيذ اختبار متصفح مسجّل الدخول كـOWNER/MANAGER:

- الجلسة المتاحة في المتصفح غير مسجّلة الدخول.
- لم يتم إدخال بيانات اعتماد أو إنشاء حساب على قاعدة الشركة.
- لذلك لا يوجد Network capture جديد يؤكد ظهور الطلبات الثلاثة بعد الإصلاح.
- لا يوجد Performance trace أو CPU profile في جلسة حقيقية.

هذا التحقق البصري/الشبكي **ما زال مطلوبًا يدويًا** بعد تسجيل الدخول.

### هل تجمّد التطبيق بالكامل؟

- المؤكد: القسم كان عالقًا في التحميل.
- غير المؤكد: تجمّد التطبيق بالكامل. لا يوجد دليل على main-thread loop من الكود. إذا استمرت أعراض تجمّد عام بعد هذا الإصلاح، فيجب فحصها بشكل مستقل بـPerformance trace وNetwork، دون تعديلات إضافية في هذه المهمة.
- استمرار Notification polling في البلاغ السابق يدعم أن التطبيق لم يكن متوقفًا بالكامل.

---

## 8. التأكد من عدم تأثر الأقسام الأخرى

- `FollowUpsBoard` الشخصي لم يُعدّل، ويحتوي أصلًا على Effect التحميل الصحيح.
- `/employee/followups` لم يُعدّل.
- «متابعاتي» في صفحة المدير لم تُعدّل.
- اختبارات `followups.spec.ts` و`followups-manager.spec.ts` وغيرها نجحت.
- Backend/Auth/Notifications/Finance لم تُعدّل.
- Finance FX worker بقي مفعّلًا ولم يُغيَّر.

---

## 9. المخاطر والمشكلات المتبقية

1. **التحقق البصري مسؤولية متابعة:** يلزم تسجيل دخول OWNER أو MANAGER وفتح `/manager/followups` للتأكد من اختفاء التحميل وظهور الطلبات الثلاثة.
2. **Strict Mode:** قد يظهر طلبان أوليان في التطوير. هذا متوقع، وليس infinite loop؛ `requestIdRef` يمنع تطبيق الاستجابة القديمة.
3. **تحميل مسبق للقسم المخفي:** overview/summary يُطلبان عند فتح الصفحة وليس فقط عند الضغط على التبويب. هذا مقصود ضمن بقاء القسمين mounted.
4. **اختبار الانحدار الحالي ساكن (source contract):** لا يوجد React component/E2E harness في المشروع. الاختبار يمنع حذف Effect، لكنه لا يثبت السلوك البصري. يوصى بإضافة E2E لاحقًا.
5. **ملاحظة غير مرتبطة:** ظهر في سجل backend القديم خطأ `FinanceFxReconciliationService` بسبب عدم وصول Prisma إلى PostgreSQL مؤقتًا، مع خطأ PushDispatcher مشابه. الـworker الحالي أُعيد تشغيله وهو enabled، ولم يُعدّل ضمن هذه المهمة. هذا لا علاقة له بعطل متابعات الموظفين.

---

## 10. الاختبارات التي تعذّرت وأسبابها

- اختبار المتصفح OWNER/MANAGER: لا توجد جلسة اختبار مسجّلة.
- Network capture بعد الإصلاح: يحتاج جلسة مسجّلة.
- Performance/CPU trace: يحتاج جلسة مسجّلة وتفاعلًا فعليًا.
- التنقل بين التبويبات/الفلاتر/البحث/تحميل المزيد من الواجهة: يحتاج جلسة مسجّلة.
- اختبار حالة الفشل وإعادة المحاولة بصريًا: يحتاج جلسة مسجّلة أو مقاطعة شبكة متعمدة.

تم تعويض جزء من ذلك بـ:
- اختبارات backend التكاملية للمسارات والصلاحيات والفلاتر/Pagination.
- اختبار انحدار ساكن يمنع حذف Effect التحميل أو فصل الفلاتر عن `load`.

---

## 11. جاهزية الرفع على GitHub

**جاهز تقنيًا للمراجعة والرفع بعد التحقق البصري اليدوي.**

الأسباب:

- التعديل أقل ما يمكن (Effect واحد).
- TypeScript/Lint/Build ناجحة.
- 8 suites / 53 اختبارًا متكاملًا و2 اختبار انحدار ناجحة.
- لا تغييرات في Backend/DB/Auth/Notifications/Finance.
- لا commit أو push في هذه المهمة.
- ما زال مطلوبًا اختبار المتصفح بجلسة OWNER/MANAGER قبل اعتبار الإصلاح مغلقًا نهائيًا.

### حالة Git

لم يتم commit أو push. التغييرات غير الملتزمة السابقة الخاصة بـFinance FX بقيت كما هي. الملفات المتعلقة بهذه المهمة:

- معدّل: `apps/frontend/features/manager-followups/components/supervision-section.tsx`
- جديد: `apps/backend/test/frontend-supervision-load.spec.ts`
- جديد: `docs/reports/followups-supervision-freeze-fix.md`

**لا commit ولا push.**
