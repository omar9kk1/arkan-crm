# Arkan Real Estate CRM — Project Context

آخر مراجعة للكود: **2026-12-13**، قبل commit تحديث التوثيق. الفرع: `main`.

هذا الملف يصف **حالة الكود الفعلي** في المستودع، وليس خطة مستقبلية ولا ادعاء جاهزية إنتاجية. لا يحتوي أي أسرار أو قيم بيئة حقيقية. عند التعارض بين هذا الملف وتقرير قديم، فالكود الحالي هو المرجع.

## Project Overview

Arkan CRM (أركان الخليج العقارية) تطبيق عربي RTL لإدارة أعمال شركة عقارية. يربط:

- الملاك والعقارات والعمولات.
- العملاء والطلبات والاهتمامات العقارية.
- المراجعات والموافقات وطلبات التعديل.
- الصفقات والعمولات والدفتر المالي.
- المتابعات اليومية والتنبيهات وسجل النظام.
- الحضور والانصراف — **غير منفّذ خادميًا بعد**.

الأدوار الأساسية:

- **OWNER:** أعلى سلطة، المالية، إدارة الحسابات والمديرين، سلة المحذوفات، سجل النظام.
- **MANAGER:** إدارة فريقه وعقاراته وعملائه وصفقاته ضمن نطاق الفريق.
- **EMPLOYEE:** عقاراته وعملاؤه ومتابعاته وطلباته فقط.

## Current Project Status

### منفّذ ومختبر

- Monorepo عبر npm workspaces: `apps/frontend`, `apps/backend`, `packages/shared`.
- مصادقة حقيقية: JWT access + opaque refresh، HttpOnly cookies + CSRF في وضع cookie، تدوير refresh، `authVersion` لإبطال الجلسات، rate limiting.
- صلاحيات خادمية `OWNER/MANAGER/EMPLOYEE` مع عزل صفوف على مستوى الاستعلام، وليس على مستوى الواجهة فقط.
- إدارة حسابات المديرين والموظفين، تعيين الفريق، نقل الموظف، وصلاحيات مراجعة مستقلة لكل مدير.
- العملاء والملاك وجهات الاتصال مع سياسات خصوصية وعزل بين الفرق.
- العقارات: إنشاء، تعديل، مراجعة، طلب تعديلات، إعادة إرسال، رموز P/A، سلة محذوفات OWNER، صور خاصة.
- الصفقات والعمولات: إنشاء صفقة ذريًا، عمولات موظف العقار/العميل، تأكيد صرف العمولة، وحركات دفتر مالي مرتبطة.
- المالية: دفتر موحد، ملخصات KWD، مصاريف يدوية، وصرف عمولات idempotent.
- تحويل EGP→KWD التلقائي للمصاريف اليدوية مع حفظ سعر تاريخي ثابت.
- المتابعات: مواضيع متابعة دائمة، تاريخ، إعادة جدولة، تذكيرات، وإشراف مدير/مالك.
- الإشعارات داخل التطبيق، Web Push اختياري، وسجل نظام OWNER مبني على `AuditLog`.
- لوحات المدير والموظف تعتمد على بيانات حقيقية في معظم بطاقاتها.
- تخزين صور محلي خاص مع إعادة ترميز وإزالة metadata وفحص بايتات.
- **27 migration** متعقبة، و**101 ملف spec** في الخادم، وبناء/typecheck/lint ناجح.

### منفّذ لكنه يحتاج إعدادًا أو تفعيلًا

- **Finance FX:** migration رقم 27 مطبّق على `arkan_crm`، والـworker التلقائي مفعّل محليًا منذ `2026-12-13`. تم التحقق من تحويل حركة EGP تاريخية بنجاح، والـworker يبقى مفعّلًا للمعالجة المستقبلية. الكود يظل `FINANCE_FX_WORKER_ENABLED=false` افتراضيًا للبيئات الأخرى.
- **Web Push:** الكود موجود، لكنه يحتاج مفاتيح VAPID وHTTPS واشتراك متصفح.
- **CSP:** خط إنتاج التجزئة والتحقق موجود، والوضع المحلي `report-only`؛ لم يُفعّل `enforce` على التطبيق الفعلي.
- **الصور:** التخزين الحالي على filesystem محلي عبر `STORAGE_ROOT`؛ يحتاج volume دائمًا ونسخًا احتياطيًا على VPS.
- **Cookie auth:** الوضع المحلي الحالي `cookie`، لكن الإنتاج يحتاج HTTPS و`COOKIE_SECURE=true` وإعدادًا متطابقًا بين الواجهة والخادم.
- **Docker:** توجد Dockerfiles، لكن Compose الحالي يشغّل PostgreSQL وRedis فقط، وليس تطبيقًا إنتاجيًا كاملًا.

### غير منفّذ

- حضور وانصراف خادمي حقيقي؛ الواجهات الحالية Coming Soon وتوجد مكوّنات mock غير موصولة.
- إنشاء رواتب من الواجهة/الخادم؛ `PayrollModule` ما زال هيكلًا فارغًا، رغم أن دفتر المالية يعرف مصدر `PAYROLL`.
- تقارير وتسويق؛ الصفحتان Coming Soon.
- تخزين S3-compatible، رفع ملفات عام، أو Smart Paste بالذكاء الاصطناعي.
- إنشاء أول OWNER في الإنتاج: seed معطّل في production، و`promote-owner` يرقّي MANAGER موجودًا فقط.
- CI، E2E، coverage gates، ومراقبة/قياس إنتاجي.
- بريد/SMS/مدفوعات/تكاملات خارجية.

### تحسين مؤجل

- ملخصات Finance تقرأ كل الصفوف في كل صفحة.
- تحميل كل الصفقات وخيارات المعالج بلا حدود.
- `recommendationCandidates` بلا حد.
- خدمات ومكوّنات كبيرة تحتاج تقسيمًا عند أول تعديل وظيفي.
- اختبار هيكلي ظهر فيه فشل عابر مرة واحدة.
- تحذيرات اعتماديات Prisma CLI.

## Tech Stack

| الطبقة | الحالة الفعلية |
|---|---|
| Runtime | Node.js `>=22`؛ تم التحقق محليًا بـ `24.16.0`؛ Dockerfiles تستخدم `node:22-bookworm-slim` |
| Frontend | Next.js `16.4.5` App Router، React `19.2.8`، TypeScript `5.9.3` |
| Backend | NestJS core/common `11.2.3`، platform-express `11.2.8` |
| Database | PostgreSQL `16` عبر Compose، Prisma `6.19.3` |
| Queue | Redis `7-alpine`، BullMQ `5.x` |
| Auth | JWT HS256 + opaque refresh + scrypt؛ HttpOnly cookies + CSRF في cookie mode |
| Validation | Joi `18.x`، class-validator `0.14.x`، class-transformer `0.5.x` |
| Styling | CSS Modules، تصميم Astra-glass عربي RTL، IBM Plex Sans Arabic |
| Tests | Jest `30.x`، Supertest `7.x`، 101 ملف spec |
| Storage | Filesystem محلي خاص، قابل للاستبدال بـ S3 لاحقًا |
| Hosting | لا مزوّد إنتاج أو domain/TLS/CI/CD مثبت في المستودع |

## Architecture

### Frontend

- `apps/frontend/app`: routes/layouts، مع حماية `RequireRole` على مستوى التنقل.
- `apps/frontend/features`: ميزات manager/employee، نماذج، موديلات، ودرجات.
- `apps/frontend/components`: عناصر مشتركة، overlays، تنقل.
- `apps/frontend/lib/api`: عملاء API مركزيون، ومنهم `authorized.ts`.
- `apps/frontend/lib/drafts`: استعادة نماذج مؤقتة في المتصفح.
- `apps/frontend/lib/csp.ts` و`scripts/csp-*`: سياسة CSP وتجزئة/manifest.
- `apps/frontend/styles`: tokens وCSS عام.

الواجهة تستخدم:

- `authorizedRequest` مع cookies + CSRF في cookie mode.
- `401` فقط يعيد محاولة refresh واحدة؛ `403` لا يُعامَل كخروج.
- Server guards هي المرجع، و`RequireRole` مجرد حماية تنقل.

### Backend

- NestJS modules/controllers/services لكل مجال.
- `JwtAuthGuard` + `RolesGuard` + CSRF guard + Throttler.
- `ValidationPipe` مع `whitelist` و`forbidNonWhitelisted`.
- استجابة ناجحة `{ data: ... }`، وخطأ `{ error: { statusCode, message, path } }`.
- لا يوجد `/api` prefix.
- الخادم يستمع على `0.0.0.0`.
- Prisma هو مصدر العلاقات، مع CHECK constraints للثوابت التي لا يعبر عنها Prisma.

### Authentication Flow

- تسجيل الدخول يتحقق من كلمة المرور scrypt وحالة الحساب داخل معاملة.
- Access token HS256 قصير العمر؛ refresh token عشوائي opaque ويُخزن hash فقط.
- وضع cookie الحالي: access/refresh في HttpOnly cookies، وCSRF double-submit.
- `GET /auth/me` يستعيد الجلسة؛ `401` يفعّل refresh واحدًا.
- تغيير الدور/التعطيل يرفع `authVersion` ويُبطل الجلسات القديمة.
- `403` قد يكون CSRF أو صلاحية، وليس انتهاء جلسة.

### Authorization and Data Scoping

- **OWNER:** كل العقارات غير المحذوفة، كل العملاء/جهات الاتصال، المالية، سلة المحذوفات، سجل النظام، إدارة الحسابات والمديرين.
- **MANAGER:** العقارات المنشورة شركة-wide + عقاراته + مراجعات فريقه الحالي؛ العملاء/جهات الاتصال ضمن فريقه؛ الصفقات؛ لا مالية/سلة/سجل نظام؛ لا يراجع طلبه الخاص.
- **EMPLOYEE:** العقارات المنشورة + عقاراته PENDING/REJECTED؛ عملاؤه/المسؤول عنهم؛ متابعاته؛ لا صفقات/مالية/إدارة.
- نقل الموظف يغيّر نطاق الرؤية والمراجعة فورًا.
- الصفوف المخفية تُرجع **404** بدل **403** حيث يلزم منع تسريب الوجود.
- صلاحيات مراجعة العقار لكل مدير مستقلة: `PROPERTY_APPROVE` و`PROPERTY_REJECT`.

### API Surface

لا يوجد `/api` prefix. أهم المجموعات:

| المجموعة | المسار | الوصول |
|---|---|---|
| Health | `/health`, `/health/ready` | عام |
| Auth | `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/csrf`, `/auth/me` | حسب المسار |
| Employees | `/employees`, `/employees/:id`, `/employees/:id/properties` | OWNER/MANAGER، والكتابة OWNER |
| Managers | `/managers`, `/managers/:id/permissions` | OWNER |
| Clients | `/clients`, `/clients/stats`, `/clients/:id` | مُقيّد بالملكية |
| Client Reviews | `/client-reviews` | EMPLOYEE submit، MANAGER/OWNER decide |
| Contacts | `/contacts` | مُقيّد بالملكية |
| Properties | `/properties`, `/properties/:id`, الصور، المراجعة، Trash | حسب الصلاحية |
| Deals | `/deals`, `/deals/options`, `/deals/client-options` | OWNER/MANAGER |
| Finance | `/finance`, `/finance/options`, المصاريف، صرف العمولة | OWNER فقط |
| Follow-ups | `/follow-ups`, إشراف المدير، التذكيرات | حسب النطاق |
| Notifications | `/notifications`, `/notifications/system-log` | المستخدم نفسه؛ سجل النظام OWNER |
| Push | `/push/config`, `/push/subscriptions`, `/push/test` | OWNER/MANAGER |
| Users | `/users/me/notification-preferences` | OWNER/MANAGER |
| Dashboard | `/dashboard/manager` | OWNER/MANAGER |

## Project Structure

| المسار | المسؤولية |
|---|---|
| `apps/frontend/app` | Routes/layouts |
| `apps/frontend/features` | ميزات manager/employee، نماذج، موديلات |
| `apps/frontend/components` | عناصر مشتركة وتنقل |
| `apps/frontend/lib/api` | عملاء API والعقود |
| `apps/frontend/lib/drafts` | استعادة النماذج المؤقتة |
| `apps/frontend/lib/csp.ts` و`scripts/csp-*` | CSP |
| `apps/backend/src/auth`, `common`, `config` | المصادقة والأمان والتحقق |
| `apps/backend/src/prisma`, `health`, `jobs` | Prisma، الصحة، Redis queue |
| `apps/backend/src/*` | وحدات المجال (بعضها منفّذ وبعضها placeholder) |
| `apps/backend/prisma` | schema، migrations، seed، promote-owner |
| `apps/backend/test` | 101 ملف spec |
| `packages/shared` | عقود مشتركة وأنواع الأدوار |
| `scripts` | أدوات تطوير وفحص draft/NFC |
| `docker` و`docker-compose.yml` | صور تطبيق وخدمات بيانات محلية |
| `docs/reports` | تقارير التنفيذ والتدقيق والتسليم |

## Database

### الحجم الحالي

- **33 model**.
- **18 enum**.
- **27 migration**.

### مجموعات النماذج

| المجموعة | النماذج |
|---|---|
| الهوية والجلسات | `User`, `RefreshToken`, `PushSubscription`, `EmployeeProfile`, `ManagerCapability` |
| CRM والعقارات | `Client`, `Owner`, `Contact`, `Property`, `PropertyCodeSequence`, `PropertyTombstone`, `PropertyFloor`, `RequestedProperty`, `ClientPropertyInterest`, `PropertyRevision`, `ClientReviewRequest`, `PropertyAssignment`, `PropertyApprovalRequest`, `PropertyRegistrant` |
| المتابعات | `FollowUp`, `FollowUpSubject`, `FollowUpEntry`, `FollowUpReminder`, `Setting` |
| الصفقات والمالية | `Deal`, `Commission`, `PayrollEntry`, `ManualExpense`, `FinanceMovement` |
| التشغيل | `AttendanceRecord`, `Notification`, `AuditLog`, `FileAsset` |

### دقة المبالغ

- `Deal.price`, `Deal.companyCommission`, `Commission.amount`, `PayrollEntry.*`, `ManualExpense.amount`, `FinanceMovement.amount`, `FinanceMovement.reportingAmount`: `Decimal(15,3)` — ثلاثة منازل كويتية.
- `FinanceMovement.fxRate`: `Decimal(24,12)`.
- `Property.sizeSqm`, `RequestedProperty.budgetMin/Max`, `EmployeeProfile.baseSalary`: `Decimal(14,2)` — بيانات legacy/غير مرتبطة بدفتر KWD.
- التطبيق يستخدم `Prisma.Decimal` أو integer fils (`bigint`) ولا يستخدم حسابات float للماليات.

### Finance FX

- `FinanceMovement` يحفظ: المبلغ الأصلي والعملة، `reportingAmount` بالدينار، `fxStatus` (`NOT_REQUIRED` / `CONVERTED` / `UNRESOLVED`)، `fxRate`، `fxRateDate`، `fxProvider`.
- التحويل التلقائي للمصروفات EGP فقط حاليًا.
- مصدر السعر: Frankfurter v2 عبر HTTPS مع host مثبت ورفض redirects ومهلة 8 ثوانٍ.
- السعر يُجلب بتاريخ الحركة، ويُرفض المستقبل، ويُقبل أحدث سعر سابق ضمن 7 أيام كحد أقصى.
- التحويل يتم خارج معاملة قاعدة البيانات؛ تعطّل المزود يفشل مغلقًا دون حفظ المصروف.
- السعر والمبلغ المحفوظان ثابتان ولا يُعاد حسابهما لاحقًا.
- ملخصات Finance بالدينار فقط وتعتمد `reportingAmount`؛ الصفوف `UNRESOLVED` تُستبعد وتُعدّ في `unresolvedCount` وتظهر تحذيرًا.
- بطاقة الحركة تعرض المبلغ الأصلي؛ التفاصيل تعرض المعادل وسعر الصرف وتاريخه والمزود.
- يوجد **worker مصالحة تاريخية تلقائي** داخل الخادم (بدون Redis أو queue): يكتشف `reportingAmount = null` أو `UNRESOLVED`، يعالج دفعات صغيرة، يبدأ بعد startup، ويتكرر بفترة قابلة للضبط، مع backoff عند فشل المزوّد وإيقاف نظيف.
- الـworker **معطّل افتراضيًا في الكود** عبر `FINANCE_FX_WORKER_ENABLED=false`، لكنه **مفعّل محليًا على `arkan_crm`** منذ `2026-12-13`. التفعيل على أي بيئة أخرى يحتاج مراجعة ونسخة احتياطية. الـCLI الحالي يبقى fallback محميًا.
- نتيجة التفعيل المحلي: تم تحويل حركة EGP تاريخية واحدة بنجاح، وحُفظ سعر المزوّد وتاريخه والمبلغ المعادل، دون تغيير المبلغ الأصلي أو العملة أو الاتجاه أو `sourceId`.

### Migrations وبيانات جديدة/قديمة

- كل الـ27 migration موجودة في `apps/backend/prisma/migrations`.
- أحدث migration: `20261122120000_finance_fx_reporting`.
- **قاعدة جديدة وفارغة:** `prisma migrate deploy` يطبّق الـ27، ومنها FX. لا Backfill مطلوب.
- **قاعدة `arkan_crm` القديمة:** migration رقم 27 مطبّق، و`financeSchemaReady` صحيح. الـworker مفعّل محليًا، وتم تحويل الحركة القديمة EGP تلقائيًا. أي بيئة أخرى تحتاج تفعيلًا معتمدًا ونسخة احتياطية.
- سكربت FX Backfill (fallback محمي):
  - `finance:fx:preview` للقراءة فقط.
  - `finance:fx:backfill:test` محصور حاليًا بقاعدة `arkan_crm_api_test`.

### Seed وأول OWNER

- `db:seed` ينشئ حسابي MANAGER وEMPLOYEE تجريبيين فقط، وليس OWNER.
- `apps/backend/prisma/promote-owner.cjs` يرقّي MANAGER نشطًا موجودًا إلى OWNER.
- الترقيـة:
  - Dry-run افتراضيًا.
  - تتطلب `--apply --confirm`.
  - ترفض وجود OWNER مسبقًا أو تعدد المديرين دون `--email`.
  - ترفع `authVersion` وتُبطل الجلسات داخل معاملة.
- **لا يوجد مسار إنتاجي مدعوم لإنشاء أول OWNER**؛ seed معطّل في production، والترقية تحتاج MANAGER موجودًا. هذه مهمة مفتوحة قبل VPS.

### فجوات المخطط/الميزات

- `AttendanceRecord` model موجود، لكن لا يوجد API حضور.
- `PayrollModule` و`CommissionsModule` و`OwnersModule` و`SmartPasteModule` ما زالت وحدات placeholder، رغم وجود منطق مالي للعمولات والرواتب داخل deals/finance.
- التقارير والتسويق لا يملكان backend.
- لا S3 ولا AI parser خادمي.

## User Roles and Permissions

| الدور | الواجهات الحالية | الحدود |
|---|---|---|
| OWNER | كل لوحات الإدارة، المالية، الموظفون/المديرون، المراجعات، سلة المحذوفات، سجل النظام | أعلى سلطة؛ لا يُنشئ أول OWNER من الواجهة |
| MANAGER | لوحة المدير، العقارات، العملاء، الصفقات، الموظفون (قراءة)، المتابعات، الإشعارات، الإعدادات الجزئية | فريقـه فقط؛ لا مالية/سلة/سجل نظام؛ لا يراجع طلبه |
| EMPLOYEE | لوحة الموظف، العقارات، العملاء، المتابعات، الإشعارات | عقاراته/عملاؤه/متابعاته؛ لا صفقات/مالية/إدارة |
| Unauthenticated | Login وhealth فقط | بقية المسارات ترفض غياب الجلسة |

- `RolesGuard` هو الحارس، لكن الخدمات تعيد فرض النطاق أيضًا.
- الواجهة ليست سلطة أمان.
- تغيير الدور/التعطيل/النقل يُبطل الجلسات أو يغيّر النطاق فورًا.

## Main Features

| الميزة/المسار | الحالة الفعلية |
|---|---|
| `/manager`, `/employee` | لوحات ببيانات حقيقية في معظم البطاقات؛ بعض الأقسام لا تزال تلخيصية/فارغة |
| `/manager/properties`, `/employee/properties` | CRUD حقيقي، صور، رموز P/A، مراجعة، طلب تعديلات، سلة محذوفات OWNER |
| `/manager/clients`, `/employee/clients` | عملاء/جهات اتصال حقيقية، طلبات واهتمامات، مراجعات EMPLOYEE→MANAGER/OWNER |
| `/manager/deals` | صفقات حقيقية، عمولات، دفتر مالي، صرف عمولة |
| `/manager/finance` | دفتر مالي حقيقي OWNER-only، مصاريف يدوية، تحويل EGP→KWD، ملخصات KWD |
| `/manager/employees`, `/manager/employees/...` | إدارة حسابات/فريق/صلاحيات، مقاييس حقيقية |
| `/manager/followups`, `/employee/followups` | متابعات حقيقية، تاريخ، إشراف، تذكيرات |
| `/manager/notifications`, `/employee/notifications` | إشعارات حقيقية؛ سجل النظام OWNER |
| `/manager/settings` | تفضيلات إشعارات وPush حقيقية؛ أقسام أخرى معاينة |
| `/manager/attendance`, `/employee/attendance` | Coming Soon؛ لا API حضور |
| `/manager/reports`, `/manager/marketing`, `/employee/marketing`, `/employee/settings` | Coming Soon |
| Web Push | حقيقي اختياري عند ضبط VAPID + HTTPS |
| Smart Paste | Regex/keyword في الواجهة فقط، ليس AI |

## Property Lifecycle and Privacy

- الموظف ينشئ عقارًا بحالة `PENDING` ورمز P مؤقت.
- المدير/المالك يراجع حسب hierarchy والصلاحيات.
- عند الموافقة يُخصص رمز A رسمي ويصبح `AVAILABLE`.
- المدير/المالك قد ينشئ عقارًا رسميًا مباشرًا.
- الرفض/طلب التعديل لا ينشئ مالكًا رسميًا.
- إعادة الإرسال تحافظ على دورة الحياة.
- سلة المحذوفات soft-delete + tombstone؛ الاستعادة OWNER، والحذف النهائي OWNER فقط.
- المالك/جهة الاتصال المقترحة تصبح رسمية فقط عبر دورة الموافقة.
- رؤية العقار تختلف حسب الدور والفريق والحالة.
- صور العقار تُقرأ بنفس سياسة رؤية التفاصيل؛ لا تُكشف المسارات أو المفاتيح.

## Property Images and Storage

- `FilesService` يقبل JPEG/PNG/WebP فقط بفحص magic bytes.
- الحد الأقصى 5MB.
- يعيد ترميز الصورة ويزيل metadata.
- `StorageService` يخزن تحت `STORAGE_ROOT` أو `%USERPROFILE%\.arkan-crm\storage` افتراضيًا.
- المفاتيح server-generated، وليست اسم الملف الأصلي.
- القراءة عبر `/properties/:id/image` محمية بسياسة رؤية العقار.
- `FileAsset` يحمل metadata؛ لا تُعاد المسارات للمتصفح.
- للإنتاج: `STORAGE_ROOT` على volume دائم + Backup/Restore + اختبار استعادة.

## Finance Rules

- الصفقة والعمولات وحركات الدفتر تُكتب في معاملة واحدة.
- `FinanceMovement` يمنع التكرار عبر `@@unique([sourceType, sourceId])`.
- العمولة المعلقة لا تُخصم من صافي الخارج حتى تأكيد الصرف.
- تأكيد الصرف idempotent، ويُحدّث نفس الحركة ولا ينشئ أخرى.
- المصروف اليدوي idempotent عبر `requestId`.
- مبالغ KWD بثلاثة منازل، وEGP الأصلي محفوظ، والمعادل KWD محفوظ.
- لا حساب أسعار صرف جديدة لحركة قديمة.
- `UNRESOLVED` لا تُحسب صفرًا؛ تُستبعد وتُبلّغ.
- لا Cache لأسعار FX حاليًا؛ كل مصروف EGP يستدعي المزوّد.
- Frankfurter أسعار مرجعية وليست أسعار سوق لحظية.

## Notifications and System Log

- إشعارات داخل التطبيق لكل مستخدم، مع `eventKey` فريد لمنع التكرار.
- إشعارات العقارات/العملاء/المتابعات تُكتب داخل معاملات العمليات نفسها.
- Web Push اختياري مع allowlist لمضيفي Push ومنع IPs الخاصة (SSRF).
- سجل النظام OWNER-only، مبني على `AuditLog`، للقراءة فقط، ولا يعرض JSON خامًا.
- لا بريد/SMS/WhatsApp.

## Forms, Drafts and Smart Paste

- Property/Client wizards متعددة الخطوات، مع تحرير/تحليل/مراجعة.
- `lib/drafts` يحفظ مؤقتًا في localStorage/sessionStorage، مع debounce وفلترة مفاتيح حساسة.
- Drafts ليست سجلًا دائمًا ولا نسخة احتياطية.
- Smart Paste الحالي regex/keyword helpers، وليس AI.
- بعض الحقول القديمة/الأنواع قد تختلف بين parser وeditor.

## Environment Variables

لا تُوثّق القيم، فقط الأسماء. الملفات المحلية: `apps/backend/.env` و`apps/frontend/.env.local`.

### Backend

- `NODE_ENV`, `PORT`, `FRONTEND_ORIGIN`
- `DATABASE_URL`
- `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD` (اختياري)
- `JWT_ACCESS_SECRET` (إلزامي، ≥32 حرفًا، يُولّد محليًا)
- `JWT_ACCESS_TTL_SECONDS` (اختياري)
- `JWT_ISSUER`, `JWT_AUDIENCE`
- `AUTH_COOKIE_MODE` (`legacy` / `dual` / `cookie`)
- `COOKIE_SECURE`
- `STORAGE_ROOT` (اختياري)
- `FINANCE_FX_WORKER_ENABLED` (افتراضي `false`؛ لا تفعّله على قاعدة حقيقية دون مراجعة)
- `FINANCE_FX_WORKER_INTERVAL_SECONDS` (افتراضي `300`)
- `FINANCE_FX_WORKER_STARTUP_DELAY_SECONDS` (افتراضي `10`)
- `FINANCE_FX_WORKER_BATCH_SIZE` (افتراضي `5`)
- `PUSH_VAPID_PUBLIC_KEY`, `PUSH_VAPID_PRIVATE_KEY`, `PUSH_VAPID_SUBJECT` (اختيارية)
- `RATE_LIMIT_*` (اختيارية)
- `TRUST_PROXY` (اختياري)
- `FOLLOWUP_*` (اختيارية لجدولة المتابعات)

### Frontend

- `NEXT_PUBLIC_API_URL`
- `NEXT_PUBLIC_AUTH_MODE`
- `CSP_MODE` (`off` / `report-only` / `enforce`)

الوضع المحلي الحالي: `AUTH_COOKIE_MODE=cookie`، `NEXT_PUBLIC_AUTH_MODE=cookie`، `CSP_MODE=report-only`، ومنافذ 3001/4001/5433/6379.

## Local Development

- راجع `README.md` للأوامر التفصيلية.
- Node.js `>=22`، npm، Docker Compose.
- الواجهة: `http://localhost:3001`.
- الخادم: `http://localhost:4001`.
- PostgreSQL: `localhost:5433`.
- Redis: `localhost:6379`.
- قاعدة التطوير: `arkan_crm`.
- قاعدة الاختبار: `arkan_crm_api_test` فقط.
- `npm run db:generate` ثم `npm run build -w @arkan/shared` قبل التشغيل.
- `npm run dev` يشغّل backend process manager ثم frontend.
- يمكن تشغيلهما منفصلين: `npm run backend:start` و`npm run dev:frontend`.
- لا تشغّل `db:seed` تلقائيًا؛ افحص `seed.cjs` أولًا.
- لا توجّه `TEST_DATABASE_URL` إلى `arkan_crm`.
- `resetDatabase` في الاختبارات لا يزال بلا حارس اسم قاعدة مستقل؛ تحقق يدويًا قبل الاختبارات.

## Build and Production

- `npm run build` يبني shared ثم backend ثم frontend.
- بناء الواجهة يشغّل `next build` ثم `scripts/csp-hashes.mjs`.
- `npm run csp:verify -w @arkan/frontend` بعد البناء الإنتاجي.
- `npm run csp:preview -w @arkan/frontend` لمعاينة enforce محلية مع إيقاف dev frontend.
- Dockerfiles: `docker/backend.Dockerfile` و`docker/frontend.Dockerfile`.
- Compose الحالي يشغّل PostgreSQL وRedis فقط.
- لا توجد خدمة frontend/backend/migration/proxy إنتاجية في Compose.
- لا توجد TLS/HSTS/Reverse Proxy/Backups/CI/CD مضبوطة في المستودع.
- راجع `TODO.md` لقائمة ما قبل VPS.

## Testing

| الأمر | النطاق |
|---|---|
| `npm run test -w @arkan/backend` | كل اختبارات الخادم؛ تحتاج `TEST_DATABASE_URL` |
| `npm run test -w @arkan/backend -- finance.spec.ts ...` | اختبارات مركزة |
| `npm run typecheck` | typecheck لكل workspaces |
| `npm run lint` | ESLint |
| `npm run check` | typecheck + lint |
| `npm run build` | بناء كامل |
| `npm run db:validate -w @arkan/backend` | Prisma validate |
| `npm run csp:test -w @arkan/frontend` | اختبارات CSP |
| `node scripts/test-form-drafts.cjs` | draft harness |
| `node scripts/test-nfc-attendance.cjs` | NFC mock logic |

- 101 ملف spec في `apps/backend/test`.
- اختبارات التكامل تستخدم PostgreSQL حقيقية مع `TEST_DATABASE_URL`.
- لا E2E/Playwright/Cypress، ولا CI، ولا coverage thresholds.
- اختبار الهيكل ظهر فيه فشل عابر مرة واحدة؛ يحتاج تثبيتًا.
- `resetDatabase` يفرّغ أي قاعدة موصولة دون التحقق من اسمها — خطر HIGH.

## Security

### نقاط قوة مؤكدة

- HttpOnly cookies + CSRF double-submit + Origin/Fetch-Metadata في cookie flow.
- `authVersion` يبطل الجلسات بعد تغيير الدور/التعطيل.
- Rate limiting على login/refresh/global/upload/push، مع Redis اختياري.
- عزل صفوف على مستوى الاستعلام، و404 للصفوف المخفية.
- رفع الصور: 5MB، magic bytes، re-encode، إزالة metadata، تخزين خاص، وقراءة بنفس سياسة العقار.
- Web Push SSRF allowlist + فحص DNS/IP.
- لا أسرار متتبعة في Git حسب الفحص الحالي.
- `npm audit` يظهر تحذيرات high في أدوات Prisma CLI؛ تحتاج خطة ترقية.

### مخاطر نشر

- `docker-compose.yml` يكشف PostgreSQL على `5433` ويستخدم بيانات تطوير افتراضية.
- بناء الواجهة الإنتاجي لا يضبط `NEXT_PUBLIC_API_URL`/`NEXT_PUBLIC_AUTH_MODE`/`CSP_MODE` كـ ARGs إلزامية.
- لا volume دائم لصور العقارات.
- لا TLS/Reverse Proxy/HSTS/TRUST_PROXY موثق.
- لا مسار إنتاجي لأول OWNER.
- `resetDatabase` بلا حارس اسم قاعدة.
- لا Backup/Restore/Monitoring إنتاجي.

## Known Issues

1. الحضور غير منفّذ خادميًا؛ الواجهات Coming Soon ومكوّنات mock غير موصولة.
2. `resetDatabase` يفرّغ أي قاعدة دون التحقق من `current_database()`.
3. PostgreSQL مكشوف ببيانات تطوير افتراضية في Compose.
4. بناء الواجهة لا يضبط auth/CSP/API الإنتاجية افتراضيًا.
5. صور العقارات على filesystem محلي بلا volume دائم في النشر.
6. لا HTTPS/Reverse Proxy/Backups/Monitoring موثق.
7. لا مسار إنتاجي لإنشاء أول OWNER.
8. ملخصات Finance تقرأ كل الصفوف لكل صفحة.
9. الصفقات والخيارات والتوصيات تُحمّل بلا حدود في بعض المسارات.
10. خدمات/مكونات كبيرة ترفع مخاطر التغيير.
11. فشل اختبار هيكلي عابر غير مثبت السبب.
12. لا CI/E2E/coverage gates.
13. تحذيرات اعتماديات Prisma CLI.
14. التقارير/التسويق/الرواتب/S3/AI غير مكتملة.

## Important Technical Decisions

- Server guards وسياسات الصفوف هي سلطة الأمان.
- Prisma هو مصدر العلاقات؛ CHECK constraints للثوابت.
- `FinanceMovement` مركز الدفتر المالي مع منع تكرار على مستوى DB.
- الماليات `Decimal`/integer fils، لا float.
- سعر الصرف التاريخي immutable، والملخصات KWD فقط.
- دورة حياة العقار P/A والمراجعة مقصودة ولا تُختصر.
- خصوصية المالك/جهة الاتصال والصور تتبع نفس سياسة رؤية العقار.
- Cookie + CSRF هو الاتجاه الآمن؛ legacy/dual موجودة للتوافق.
- لا migrations تدميرية ولا حذف بيانات لتجاوز فشل migration.
- الحضور/التقارير/التسويق لا تُوصف كجاهزة.

## Things That Must Not Be Changed Without Review

- صيغة الجلسات/التدوير/الحُرّاس/الـ hash وCSRF.
- Schema/migrations/CHECK constraints/`Decimal(15,3)`/سجل FX.
- دورة حياة العقار، P/A، المراجعات، proposedOwner، Trash.
- سياسات رؤية العقارات/العملاء/جهات الاتصال/الصور.
- حدود mock/real: لا كتابة API صامتة من معاينات.
- RTL/glass/ responsive/خطوات intake.
- `.env`/CORS/Docker/الشبكات/الأسرار/الاستدعاءات الخارجية.
- اختبارات قاعدة البيانات: لا تشغيل على `arkan_crm`.

## External Services

| الخدمة | الحالة |
|---|---|
| PostgreSQL | Prisma + Compose محلي |
| Redis | BullMQ + readiness + rate limiting اختياري |
| Frankfurter | EGP→KWD reference rates، host مثبت، HTTPS |
| Google Fonts | IBM Plex Sans Arabic مع fallback |
| Web Push | VAPID + allowlist SSRF عند الإعداد |
| S3 | غير منفّذ |
| AI/Smart Paste | غير منفّذ خادميًا؛ regex فقط |
| Email/SMS/WhatsApp/Payments | غير منفّذ |

GitHub يستضيف الكود فقط، وليس قاعدة البيانات أو الصور أو الأسرار.

## Deployment

- Local topology: Next `3001`، Nest `4001`، PostgreSQL `5433`، Redis `6379`.
- Compose الحالي: PostgreSQL + Redis فقط.
- لا provider/domain/TLS/CI/CD/Reverse Proxy/Backups إنتاجية.
- قاعدة جديدة: طبّق كل الـ27 migrations.
- قاعدة `arkan_crm` القديمة: migration 27 مطبّق، والـworker مفعّل محليًا؛ تم تحويل الحركة القديمة EGP بنجاح.
- VPS غير جاهز قبل `TODO.md` — قسم «قبل VPS».

## Current Data Flows

1. **Login:** form → API → `/auth/login` → scrypt + active + session/audit transaction → cookies/CSRF أو legacy tokens → `/auth/me` → role workspace.
2. **Property:** employee/manager form → multipart/JSON → validation + image sanitize → Prisma transaction → P/A lifecycle → review notification/audit → visibility-scoped read.
3. **Client review:** employee proposal → `ClientReviewRequest` → manager/owner decision in transaction → materialize/approve → notification/audit.
4. **Deal/Finance:** deal create transaction → Deal + Commission rows + FinanceMovement(s) + audit; payout claim → movement update + notification.
5. **Finance FX:** manual EGP expense → provider quote outside transaction → Decimal conversion → persist original + reporting + rate/date/provider → KWD summaries; unresolved legacy rows flagged.
6. **FX reconciliation worker:** startup/periodic pass → bounded batch of missing metadata → historical quote per transaction date → conditional update only FX columns → summaries update on next normal Finance read/refresh.
7. **Follow-up:** canonical data sync → subject → entry/reschedule → notification/reminder → supervision/history.
8. **Attendance:** Coming Soon، لا data flow خادمي.
9. **Reports/Marketing:** Coming Soon.

## Next Recommended Tasks

راجع `TODO.md` بالتفصيل. الأولوية الحالية:

1. حماية اختبارات DB من `arkan_crm`.
2. مسار إنتاجي لأول OWNER.
3. إخفاء/تنفيذ الحضور.
4. Docker إنتاجي آمن + DB غير مكشوف.
5. بناء Frontend صحيح (API/auth/CSP).
6. تخزين صور دائم.
7. HTTPS/Reverse Proxy/Backups/Monitoring.
8. اختبارات متصفح نهائية.
9. مراقبة دورات Finance FX worker والتأكد من استمرار المعالجة التلقائية. التفعيل المحلي والتحويل الأول تمّا بنجاح.

## AI Agent Handoff Instructions

- اقرأ `AGENTS.md` ثم هذا الملف، ثم افحص الكود ذا الصلة.
- لا تفترض أن تقريرًا قديمًا يطابق الكود؛ تحقق من الملفات الحالية.
- حافظ على العمارة والتصميم والصلاحيات والخصوصية.
- لا تكشف أسرارًا، ولا تلمس `.env` أو قاعدة `arkan_crm` دون موافقة.
- لا تشغّل migration/seed/reset/backfill على قاعدة حقيقية دون طلب صريح.
- استخدم `arkan_crm_api_test` فقط لاختبارات التكامل.
- حدّث `TODO.md`/`PROJECT_CONTEXT.md` عند تغيير سلوك جوهري.
- لا تدفع إلى Git دون طلب.

## Verification and Uncertainty

- المصدر: الكود، `package.json`، Prisma schema/migrations، الاختبارات، وDocker/CSP config.
- لم يتم فحص قاعدة إنتاج حية أو بيانات عملاء أو أسرار أو خدمات منشورة.
- جاهزية VPS غير مؤكدة؛ راجع `TODO.md` والتقارير الحديثة:
  - `docs/reports/arkan-code-quality-architecture-audit.md`
  - `docs/reports/finance-automatic-fx-conversion.md`
  - `docs/reports/finance-automatic-historical-fx-reconciliation.md`
  - `docs/reports/finance-fx-worker-real-activation.md`
  - `docs/reports/arkan-second-computer-handover.md`
