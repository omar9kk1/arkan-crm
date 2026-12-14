# تشخيص تجمّد تبويب «متابعات الموظفين» — Manager Follow-ups Supervision Freeze

**التاريخ:** 2026-12-13

**النوع:** تشخيص فقط — لم يُعدّل أي كود تطبيق، ولم تُنفّذ أي migration/seed/reset، ولم تُلمس قاعدة `arkan_crm`.

**الصفحة:** `/manager/followups` → تبويب «متابعات الموظفين».

---

## 1. الملخص التنفيذي

**السبب الجذري المؤكد:** `SupervisionSection` لا يستدعي دالة `load()` عند التركيب (mount) ولا عند تغيير الفلاتر. حالة `loading` تبدأ `true`، والدالة `load` هي المسار الوحيد الذي يضبطها إلى `false` ويجلب:

- `GET /follow-ups/manager/overview`
- `GET /follow-ups/manager/summary`

تم حذف الـ`useEffect` المسؤول عن ذلك في commit `86868b8` أثناء إعادة بناء pagination، ولم يُعَد عند إضافة فصل summary/employees في `712fafe0`. لذلك يبقى القسم في حالة تحميل دائمة.

**تصنيف العطل:** عطل واجهة (React effect) وليس عطل خادم أو مصادقة.

**هل هو تجمّد كامل للتطبيق؟** لم يثبت. الدليل البرمجي يؤكد أن **قسم المتابعات** يبقى عالقًا في التحميل، بينما لا يوجد infinite render loop أو main-thread block واضح. طلب `/notifications` استمر في الشبكة، ما يدعم أن التطبيق لم يكن متوقفًا بالكامل.

---

## 2. خطوات إعادة الإنتاج

الخطوات المبلّغ عنها:

1. تسجيل الدخول كـ OWNER.
2. فتح `/manager/followups`.
3. اختيار تبويب «متابعات الموظفين».
4. تظهر رسالة «جارٍ تحميل متابعات الموظفين...» ولا تختفي.
5. الانتظار/التحديث لا يحل المشكلة.
6. تظهر طلبات `/follow-ups?limit=50` و`/employees?limit=100`، لكن طلبات supervision الثلاثة لا تظهر.

**محاولة إعادة الإنتاج في المتصفح المتاح:** تم فتح الصفحة، لكن جلسة المتصفح غير مسجّلة الدخول وتم التحويل إلى `/login`. لم يتم إدخال بيانات اعتماد. لذلك **لم يتم تأكيد العطل بصريًا في جلسة OWNER حقيقية**؛ التأكيد جاء من الكود وتاريخ الـcommits. يلزم تحقق بصري بعد الإصلاح.

---

## 3. مسار التنفيذ الدقيق

### عند فتح الصفحة

1. `ManagerFollowups` في
   `apps/frontend/features/manager-followups/components/manager-followups-page.tsx:30`
   يعرض القسمين معًا، أحدهما `hidden`.
2. `SupervisionSection` يُركَّب دائمًا، حتى وهو مخفي:
   - `manager-followups-page.tsx:76-81`
3. الحالة الأولية:
   - `const [loading, setLoading] = useState(true);`
   - `supervision-section.tsx:88`
4. عند الضغط على «متابعات الموظفين»:
   - يتغير `section` في الصفحة الأم إلى `employees`.
   - لا يحدث mount جديد؛ المكوّن كان مركّبًا بالفعل.
5. لا يوجد Effect يستدعي `load` عند mount أو عند تغيّر `load`.

### أين تُطلب البيانات؟

دالة `load`:

- `supervision-section.tsx:126-165`
- تستدعي:
  - `listSupervisionFollowUps(...)` → `/follow-ups/manager/overview` (`followups-api.ts:98-109`)
  - `getSupervisionSummary(...)` → `/follow-ups/manager/summary` (`followups-api.ts:112-121`)
- وتضبط في النهاية:
  - `setLoading(false)` (`supervision-section.tsx:160-163`)

### لماذا لا تُستدعى `load`؟

الاستدعاءات الحالية لـ`load()`:

1. Effect خاص بـ`refreshSignal`:
   - `supervision-section.tsx:265-271`
   - يشترط `refreshSignal !== firstRefreshSignal.current` و`refreshSignal > 0`.
2. زر «إعادة المحاولة»:
   - `supervision-section.tsx:416`
   - لا يظهر إلا عند `!busy && error && rows.length === 0`، لكن `busy` يبقى `true`.

الصفحة الأم تمرر قيمة ثابتة:

```tsx
<SupervisionSection refreshSignal={0} />
```

- `manager-followups-page.tsx:80`

لذلك:

- `refreshSignal` لا يتغير.
- لا يوجد استدعاء أولي.
- لا يوجد استدعاء عند تغيير `tab`/`status`/`employeeUserId`/البحث.
- `load` نفسها تعتمد على هذه القيم (`supervision-section.tsx:165`)، لكن لا يوجد Effect يعيد تشغيلها عند تغيرها.

### لماذا تبقى رسالة التحميل؟

```tsx
const busy = loading && rows.length === 0;
```

- `supervision-section.tsx:404`

القيم الأولية:

- `loading = true`
- `rows = []`

إذن `busy = true` دائمًا.

عند `busy`:

- تُعرض رسالة التحميل فقط:
  - `supervision-section.tsx:408-411`
- كل التبويبات والفلاتر والقائمة مخفية خلف:
  - `{!busy && (!error || rows.length > 0) && ( ... )}`
  - `supervision-section.tsx:420`

بما أن `load` لا تعمل:

- لا توجد استجابة ناجحة.
- لا توجد استجابة فاشلة.
- `error` يبقى `null`.
- زر إعادة المحاولة لا يظهر.
- `loading` لا يصبح `false`.

هذا يفسر بقاء الرسالة لأي مدة، وعدم حلّها بتحديث الصفحة: إعادة التحميل تعيد نفس الحالة الأولية.

---

## 4. لماذا طلبات supervision لا تظهر؟

### مؤكد

`/follow-ups/manager/overview` و`/follow-ups/manager/summary` لا يُطلبان أبدًا في المسار الحالي، لأنهما داخل `load`، و`load` لا تُستدعى.

### `/follow-ups/manager/employees`

هذا الطلب مختلف:

- يوجد Effect مستقل عند mount:
  - `supervision-section.tsx:259-263`
- يستدعي:
  - `loadEmployeeOptions(false)`
  - ثم `listSupervisionEmployees(...)`
  - `followups-api.ts:124-135`

لذلك **الكود الحالي يقول إن `/follow-ups/manager/employees` يجب أن يُطلب** حتى لو كان القسم مخفيًا. عدم ظهوره في اللقطات لا يمكن تفسيره قاطعًا من الكود وحده. الاحتمالات:

1. لم تلتقطه لقطات Network (فلترة/تمرير/تبويب آخر).
2. كان الطلب معلقًا أو فشل مبكرًا بسبب الجلسة/401.
3. الصفحة التي التُقطت لم تكن تحتوي هذا المكوّن في تلك اللحظة (مثلاً قبل hot reload).

**لا يمكن تأكيد أنه لم يُستدعَ أبدًا** دون سجل طلبات خادم أو Network كامل من نفس الجلسة. المؤكد فقط أن غيابه ليس سبب بقاء `loading`، لأن `loading` لا يعتمد على `loadEmployeeOptions`.

### `/employees?limit=100`

هذا ليس endpoint supervision. هو طلب دليل الموظفين (`GET /employees`) وغالبًا جاء من صفحة/مكوّن آخر أو من تحميل سابق. لا علاقة له بـ`/follow-ups/manager/employees`.

---

## 5. هل الخادم سبب المشكلة؟

لا.

- المسارات الثلاثة موجودة ومسجلة:
  - `apps/backend/src/followups/followups.controller.ts:45-52` → `manager/overview`
  - `apps/backend/src/followups/followups.controller.ts:56-63` → `manager/employees`
  - `apps/backend/src/followups/followups.controller.ts:65-72` → `manager/summary`
- كلها محمية بـ`OWNER/MANAGER` (`@Roles(Role.OWNER, Role.MANAGER)`).
- سجل تشغيل backend الحالي يظهر:
  - `Mapped {/follow-ups/manager/overview, GET}`
  - `Mapped {/follow-ups/manager/employees, GET}`
  - `Mapped {/follow-ups/manager/summary, GET}`
- لا يوجد دليل على خطأ في `followups.service.ts` أو صلاحيات OWNER.
- `listSupervision` و`supervisionSummary` و`listSupervisionEmployees` لا تستدعي `sync` الكتابي؛ فهي قراءة/تجميع.
- `GET /follow-ups` الشخصي هو الذي يستدعي `sync(viewer)` عند أول صفحة، وليس supervision.

**الخلاصة:** الخادم ليس سبب التحميل. المشكلة أن الواجهة لا ترسل الطلبين الأساسيين.

---

## 6. هل المصادقة/refresh سبب المشكلة؟

لا كسبب جذري.

- `authorizedRequest` يعيد محاولة واحدة فقط عند `401`:
  - `apps/frontend/lib/api/authorized.ts`
- `403` لا يُعامَل كخروج/انتهاء جلسة.
- `refreshAccessToken` يستخدم single-flight وWeb Locks:
  - `apps/frontend/features/auth/session.ts`
- `401` ثم CSRF/refresh ثم نجاح هو سلوك متوقع، وليس loop.
- طلبات overview/summary لا تُرسَل أصلًا، لذلك لا يمكن أن تكون فشل 401/CSRF هو سبب عدم اكتمال `loading`.
- قد تتأثر طلبات أخرى (مثل employee options) بـ401، لكنها ليست سبب بقاء `loading` الدائم.

**لا يوجد دليل على session-refresh deadlock.**

---

## 7. هل Notification polling سبب المشكلة؟

لا.

- الـpoll الواحد كل 15 ثانية:
  - `apps/frontend/features/notifications/store.ts:27`
  - `store.ts:91-97`
- يوجد `inFlight` guard يمنع التداخل:
  - `store.ts:138-141`
- التبويب المخفي يوقف الطلبات.
- استمرار طلبات الإشعارات في الشبكة يدعم أن التطبيق لم يتوقف بالكامل.

قد تسبب طلبات الإشعارات 401 عرضيًا، لكن `authorizedRequest` يعالجه مرة واحدة. لا علاقة مباشرة بعطل supervision.

---

## 8. هل Finance FX worker سبب المشكلة؟

لا.

- الـworker backend فقط:
  - `apps/backend/src/finance/finance-fx-reconciliation.service.ts`
- يعمل بدفعات صغيرة كل 300 ثانية.
- لا يتصل بالواجهة ولا يشارك حالة React.
- العطل في supervision موجود في الكود منذ commit `86868b8` (2026-11-09)، قبل إضافة worker FX (2026-12-12/13).
- لا يوجد دليل على أنه يسبب main-thread block في المتصفح.

---

## 9. هل هو regression؟ وما الـcommit المسؤول؟

**نعم، regression مؤكد.**

### Commit `86868b8` — 2026-11-09

`feat: security, owner hierarchy and performance hardening`

- أثناء تحويل supervision إلى pagination، حُذف الـEffect:

```tsx
useEffect(() => {
  void load();
}, [load]);
```

- وأُضيف `loadMore`/`refreshSignal` بدلًا منه.
- هذا الحذف هو نقطة الانحدار.

### Commit `712fafe0` — 2026-11-12

`feat(frontend): deals, finance, notifications, sold-property visibility and UI fixes`

- أضاف فصل summary/employees و`loadEmployeeOptions`.
- أضاف Effect خاصًا بـemployee options فقط:
  - `supervision-section.tsx:261-263`
- **لم يُعِد** Effect `load` الأولي.
- لذلك بقي العطل.

### المقارنة مع `FollowUpsBoard`

`FollowUpsBoard` (المسار الشخصي) يحتوي على الـEffect الصحيح:

- `apps/frontend/features/employee-followups/components/followups-board.tsx:169-171`

```tsx
useEffect(() => {
  void load();
}, [load]);
```

وهو يعمل، بينما `SupervisionSection` يفتقده.

---

## 10. الأدوار والصفحات المتأثرة

| الصفحة/الدور | التأثر |
|---|---|
| OWNER → `/manager/followups` → «متابعات الموظفين» | **متأثر** |
| MANAGER → `/manager/followups` → «متابعات الموظفين» | **متأثر** بنفس الكود |
| OWNER/MANAGER → «متابعاتي» الشخصية | غير متأثر (يستخدم `FollowUpsBoard`) |
| EMPLOYEE → `/employee/followups` | غير متأثر (يستخدم `FollowUpsBoard`) |
| باقي صفحات الإدارة | لا دليل على تأثرها |

العطل ليس خاصًا بـOWNER؛ الكود نفسه يُستخدم لـMANAGER أيضًا. ظهوره لدى OWNER فقط في البلاغ لا يعني أن MANAGER محصن.

---

## 11. هل التطبيق كله متجمد أم القسم فقط؟

**المؤكد:** القسم يبقى في حالة تحميل دائمة، ولا يعرض تبويباته/فلاتره/قائمته.

**غير المؤكد:** تجمّد التطبيق بالكامل. لا يوجد في الكود:

- infinite render loop واضح.
- Effect غير مستقر يعيد setState بلا نهاية.
- حجب متزامن طويل على main thread.

استمرار network polling يدعم أن التطبيق لم يكن متجمدًا بالكامل. قد يكون المستخدم رأى «عدم استجابة» لأن تبويبات القسم وأدواته غير مرسومة أصلًا، أو لأن المتصفح كان بطيئًا/مشغولًا بسبب آخر. يلزم Performance trace في جلسة مسجّلة لتأكيد أي main-thread block مستقل.

---

## 12. الحل الدائم المقترح (بدون تنفيذ الآن)

إضافة Effect واحد في `SupervisionSection`، بنفس نمط `FollowUpsBoard`:

```tsx
useEffect(() => {
  void load();
}, [load]);
```

المكان المقترح: بعد تعريف `loadMore` وقبل Effect `refreshSignal` (حاليًا حول `supervision-section.tsx:265`).

الأثر:

- تحميل أولي عند mount.
- إعادة تحميل عند تغيير `tab` أو `status` أو `employeeUserId` أو البحث المؤجل، لأن `load` هي `useCallback` تعتمد على هذه القيم (`supervision-section.tsx:165`).
- `loading` يصبح `false` بعد نجاح/فشل الطلب.
- تظهر التبويبات والفلاتر والقائمة.
- زر إعادة المحاولة يصبح متاحًا عند الفشل.

لا حاجة لتغيير الخادم أو الصلاحيات أو قاعدة البيانات. لا يُنصح باستخدام `refreshSignal={1}` كحل دائم لأنه لا يعالج تغييرات الفلاتر والبحث.

### ملاحظة عن Strict Mode

في التطوير قد يظهر طلبان أوليان بسبب React Strict Mode. هذا متوقع، ويجب ألا يكون infinite loop. `requestIdRef` و`busyRef` الحاليان يمنعان تطبيق استجابة قديمة على الحالة الجديدة. لا حاجة لتعطيل Strict Mode.

---

## 13. اختبارات الانحدار المطلوبة بعد الإصلاح

1. اختبار مكوّن/تكامل للواجهة:
   - Mount `SupervisionSection` مع mock لـ`followups-api`.
   - التأكد من استدعاء `listSupervisionFollowUps` و`getSupervisionSummary` عند mount.
   - التأكد من اختفاء رسالة التحميل بعد resolve.
2. اختبار تغيير الفلاتر:
   - تغيير `tab` → إعادة طلب overview/summary.
   - تغيير `status` → إعادة طلب.
   - اختيار موظف → إعادة طلب.
   - البحث بعد debounce → إعادة طلب.
3. اختبار الفشل:
   - رفض API → `loading=false`، ظهور خطأ وزر إعادة المحاولة، وليس تحميلًا أبديًا.
4. اختبار `loadEmployeeOptions`:
   - يُطلب `/follow-ups/manager/employees` مرة عند mount.
   - لا يتسبب في loop.
5. E2E/متصفح:
   - OWNER وMANAGER يدخلان `/manager/followups` ويختاران «متابعات الموظفين».
   - تظهر البيانات/الفراغ، ويختفي التحميل.
   - Network يحتوي overview/summary/employees.
6. التأكد من أن «متابعاتي» و`/employee/followups` لم تتأثرا.
7. فحص عدم وجود طلبات متكررة لا نهائية أو 401/403 loops.

---

## 14. ما لم يتم تأكيده (uncertainties)

- لم يتم إعادة إنتاج العطل بصريًا في جلسة OWNER مسجّلة؛ المتصفح المتاح غير مسجّل.
- لم يتم التقاط Network كامل من جلسة المستخدم، لذلك لا يمكن الجزم هل `/follow-ups/manager/employees` استُدعي فعلًا أم لا. الكود يقول إنه يجب أن يُستدعى.
- لم يتم إثبات وجود main-thread freeze مستقل؛ المؤكد هو loading دائم للقسم.
- لم يتم فحص أداء المتصفح بـtrace/CPU profile.
- لا توجد اختبارات مكوّن/E2E حالية لهذا القسم، وهذا سبب عدم اكتشاف الانحدار.

---

## 15. حالة Git

لم يتم تعديل أي ملف مصدري في هذه المهمة. التغييرات غير الملتزمة السابقة الخاصة بـFinance FX بقيت كما هي، ولم تُلمس:

- `PROJECT_CONTEXT.md`
- `README.md`
- `TODO.md`
- `apps/backend/.env.example`
- `apps/backend/src/config/environment.ts`
- `apps/backend/src/finance/finance.module.ts`
- `apps/frontend/next-env.d.ts` (تغيير مولّد من Next)
- `apps/backend/src/finance/finance-fx-reconciliation.service.ts`
- `apps/backend/test/finance-fx-reconciliation.spec.ts`
- `docs/reports/finance-automatic-historical-fx-reconciliation.md`
- `docs/reports/finance-fx-worker-real-activation.md`

هذا التقرير هو الملف الوحيد المضاف في هذه المهمة. لا commit ولا push.
