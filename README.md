# Arkan Real Estate CRM

نظام CRM عقاري عربي RTL لإدارة العقارات والعملاء والملاك والمتابعات والصفقات والمالية والحضور، بواجهة Next.js وخادم NestJS وقاعدة PostgreSQL.

**الحالة الحالية:** المشروع يملك backend وواجهات حقيقية لمعظم مجالات العمل (المصادقة، الصلاحيات، العقارات، العملاء، الصفقات، المالية، المتابعات، الإشعارات). الحضور والتقارير والتسويق والرواتب ما زالت غير مكتملة. راجع [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) للحالة التفصيلية، و[TODO.md](TODO.md) لما تبقى قبل VPS.

> هذا الدليل مخصص لجهاز Windows جديد مع **قاعدة بيانات فارغة جديدة**. GitHub ينقل الكود فقط؛ لا تنقل قاعدة `arkan_crm` القديمة ولا صور العملاء/العقارات القديمة إلى هذا الجهاز.

## المتطلبات

| المكوّن | المطلوب |
|---|---|
| Git | أي إصدار حديث |
| Node.js | `>=22` (تم التحقق بـ `24.16.0`) |
| npm | يأتي مع Node؛ تم التحقق بـ `11.13.0` |
| Docker Desktop | مع Docker Compose |
| PowerShell | Windows 10/11 |

## المنافذ الفعلية

| الخدمة | المنفذ |
|---|---|
| Frontend | `3001` |
| Backend | `4001` |
| PostgreSQL | `5433` |
| Redis | `6379` |

> لا تعتمد على أرقام 3000/4000/5432 القديمة. المنافذ أعلاه هي إعدادات المشروع الحالية.

## 1. استنساخ المشروع

```powershell
git clone https://github.com/omar9kk1/arkan-crm.git
Set-Location arkan-crm
```

## 2. إنشاء ملفات البيئة

```powershell
Copy-Item apps/backend/.env.example apps/backend/.env
Copy-Item apps/frontend/.env.local.example apps/frontend/.env.local
```

لا تضع أي ملف `.env` أو `.env.local` في Git. هما مستثنيان بالفعل.

### `apps/backend/.env`

اضبط الأسماء التالية (القيم أدناه أمثلة محلية، وليست أسرارًا إنتاجية). استبدل `<user>` و`<password>` بقيم PostgreSQL المحلية، واستبدل placeholder السر بقيمة عشوائية:

```dotenv
NODE_ENV=development
PORT=4001
FRONTEND_ORIGIN=http://localhost:3001
DATABASE_URL=postgresql://<user>:<password>@localhost:5433/arkan_crm?schema=public
REDIS_HOST=localhost
REDIS_PORT=6379
JWT_ACCESS_SECRET=<generate-a-random-secret-at-least-32-chars>
JWT_ISSUER=arkan-crm
JWT_AUDIENCE=arkan-crm-users
AUTH_COOKIE_MODE=cookie
COOKIE_SECURE=false
```

مهم:

- `DATABASE_URL` يجب أن يطابق إعدادات PostgreSQL في `docker-compose.yml` المحلي. لا تنسخ قيمة إنتاجية.
- `JWT_ACCESS_SECRET` يجب أن يكون عشوائيًا و32 حرفًا على الأقل. أنشئه محليًا:

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

- `AUTH_COOKIE_MODE=cookie` هو الوضع المحلي الحالي. يجب أن يطابق `NEXT_PUBLIC_AUTH_MODE` في الواجهة.
- `COOKIE_SECURE=false` مسموح محليًا على HTTP فقط. الإنتاج يحتاج HTTPS و`true`.
- `STORAGE_ROOT` اختياري لتحديد مكان صور العقارات. الافتراضي `%USERPROFILE%\.arkan-crm\storage`.
- `FINANCE_FX_WORKER_ENABLED` اختياري، افتراضي `false`. تم تفعيله محليًا على `arkan_crm` بتاريخ `2026-12-13`؛ لا تفعّله على بيئة أخرى دون مراجعة/نسخة احتياطية.
- `FINANCE_FX_WORKER_INTERVAL_SECONDS` اختياري، افتراضي `300`.
- `FINANCE_FX_WORKER_STARTUP_DELAY_SECONDS` اختياري، افتراضي `10`.
- `FINANCE_FX_WORKER_BATCH_SIZE` اختياري، افتراضي `5`.
- مفاتيح Web Push (`PUSH_VAPID_*`) اختيارية، وتلزم فقط عند تفعيل Push.

### `apps/frontend/.env.local`

```dotenv
NEXT_PUBLIC_API_URL=http://localhost:4001
NEXT_PUBLIC_AUTH_MODE=cookie
CSP_MODE=report-only
```

- لا تضع أسرارًا في أي متغير يبدأ بـ`NEXT_PUBLIC_`.
- `CSP_MODE=report-only` هو الوضع المحلي. `enforce` يحتاج مراجعة منفصلة.
- تغيير `NEXT_PUBLIC_API_URL` يحتاج إعادة تشغيل الواجهة، وإعادة بناء في الإنتاج.

## 3. تثبيت المكتبات وتوليد Prisma

```powershell
npm ci
npm run db:generate
npm run build -w @arkan/shared
```

## 4. تشغيل PostgreSQL وRedis

```powershell
docker compose up -d postgres redis
docker compose ps
docker compose exec postgres pg_isready -U postgres
docker compose exec redis redis-cli ping
```

انتظر حتى يصبح PostgreSQL جاهزًا وRedis يرد `PONG`.

> Compose الحالي مخصص للتطوير المحلي. لا تستخدم بيانات الاعتماد الافتراضية أو منفذ 5433 المكشوف في VPS.

## 5. تهيئة قاعدة جديدة وفارغة

هذه الخطوة مخصصة لقاعدة جديدة فقط. **لا تشغّلها على قاعدة `arkan_crm` القديمة** ولا على أي قاعدة تحتوي بيانات شركة.

```powershell
npm run db:deploy -w @arkan/backend
```

هذا يطبّق **جميع الـ27 migration**، بما فيها:

- `20261122120000_finance_fx_reporting` — تحويل العملات وحقول KWD/FX.

على قاعدة فارغة لا يوجد Backfill مطلوب. الـBackfill يخص فقط قاعدة قديمة تحتوي حركات EGP سابقة.

للتحقق من الحالة:

```powershell
Set-Location apps/backend
npx prisma migrate status
Set-Location ../..
```

يجب أن تظهر قاعدة `arkan_crm` وأن كل الـ27 migrations مطبقة.

### هل أحتاج `db:seed`؟

**لا تلقائيًا.** `npm run db:seed` ينشئ حسابي MANAGER وEMPLOYEE تجريبيين فقط، وليس OWNER. لا تشغّله إلا إذا أردت حسابات تجريبية في التطوير. افحص `apps/backend/prisma/seed.cjs` أولًا، ولا تشغّله في production.

## 6. إنشاء أول حساب OWNER

لا توجد حاليًا واجهة أو API لإنشاء أول OWNER من الصفر. المسار المدعوم محليًا هو:

1. إنشاء حساب MANAGER تجريبي عبر seed (اختياري لكنه أسرع مسار محلي):

```powershell
npm run db:seed -w @arkan/backend
```

هذا ينشئ `manager@arkan.test` و`employee@arkan.test`. كلمة المرور التجريبية معرفة داخل `seed.cjs`؛ لا تُستخدم خارج التطوير.

2. معاينة ترقية المدير إلى OWNER (Dry-run، بلا كتابة):

```powershell
node --env-file=apps/backend/.env apps/backend/prisma/promote-owner.cjs --email manager@arkan.test
```

3. تنفيذ الترقية:

```powershell
node --env-file=apps/backend/.env apps/backend/prisma/promote-owner.cjs --email manager@arkan.test --apply --confirm
```

الترقية:

- ترفض وجود OWNER مسبقًا.
- ترفض التخمين عند وجود أكثر من MANAGER نشط دون `--email`.
- ترفع `authVersion` وتُبطل كل الجلسات السابقة.
- تتطلب تسجيل دخول جديد بعدها.

> **قبل VPS:** لا يوجد مسار إنتاجي مدعوم لأول OWNER. هذه مهمة مفتوحة في [TODO.md](TODO.md).

## 7. تشغيل التطبيقات

```powershell
npm run dev
```

أو منفصلين:

```powershell
npm run backend:start
npm run dev:frontend
```

أوامر إدارة الخادم:

```powershell
npm run backend:status
npm run backend:logs
npm run backend:stop
npm run backend:restart
```

### روابط التشغيل

- تسجيل الدخول: `http://localhost:3001/login`
- الواجهة: `http://localhost:3001`
- صحة الخادم: `http://localhost:4001/health`
- جاهزية قاعدة البيانات والطابور: `http://localhost:4001/health/ready`

## 8. أوامر التطوير

| الهدف | الأمر |
|---|---|
| تشغيل الكل | `npm run dev` |
| Backend فقط | `npm run backend:start` |
| Frontend فقط | `npm run dev:frontend` |
| Typecheck + lint | `npm run check` |
| Typecheck فقط | `npm run typecheck` |
| Lint فقط | `npm run lint` |
| بناء كامل | `npm run build` |
| بناء shared فقط | `npm run build -w @arkan/shared` |
| Prisma generate | `npm run db:generate` |
| Prisma validate | `npm run db:validate -w @arkan/backend` |
| Prisma deploy | `npm run db:deploy -w @arkan/backend` |

بعد تغيير أي عقد في `packages/shared`:

```powershell
npm run build -w @arkan/shared
```

## 9. الاختبارات والفحص

### اختبارات الخادم

اختبارات التكامل تحتاج PostgreSQL حقيقية. استخدم قاعدة الاختبار المعزولة فقط:

```powershell
$env:TEST_DATABASE_URL="postgresql://<user>:<password>@localhost:5433/arkan_crm_api_test?schema=public"
npm run test -w @arkan/backend
```

**ممنوع** توجيه `TEST_DATABASE_URL` إلى `arkan_crm` أو أي قاعدة شركة. أداة `resetDatabase` تفرّغ الجداول، ويجب التحقق يدويًا من اسم القاعدة قبل التشغيل حتى يُضاف الحارس البرمجي.

اختبارات مركزة:

```powershell
npm run test -w @arkan/backend -- finance-fx-reconciliation.spec.ts finance.spec.ts fx-rate.spec.ts finance-fx-backfill.spec.ts finance-fx-backfill-guard.spec.ts frontend-finance-model.spec.ts
```

يوجد حاليًا **101 ملف spec** في `apps/backend/test`.

### فحوصات الجودة

```powershell
npm run typecheck
npm run lint
npm run build
npm run db:validate -w @arkan/backend
npm run csp:test -w @arkan/frontend
```

### فحوصات CSP بعد البناء الإنتاجي

```powershell
npm run csp:verify -w @arkan/frontend
npm run csp:preview -w @arkan/frontend
```

`csp:preview` يحتاج إيقاف dev frontend أولًا.

### سكربتات مساندة

```powershell
node scripts/test-form-drafts.cjs
node scripts/test-nfc-attendance.cjs
```

## 10. البناء وDocker

```powershell
npm run build
```

البناء:

1. يبني `packages/shared`.
2. يبني `apps/backend`.
3. يبني `apps/frontend` ثم يشغّل `scripts/csp-hashes.mjs`.

لتشغيل الإنتاج محليًا بعد البناء:

```powershell
npm run start -w @arkan/backend
npm run start -w @arkan/frontend
```

Dockerfiles موجودة:

```powershell
docker build -f docker/backend.Dockerfile -t arkan-backend .
docker build -f docker/frontend.Dockerfile --build-arg NEXT_PUBLIC_API_URL=<public-api-origin> -t arkan-frontend .
```

**مهم:** Compose الحالي لا يشغّل frontend/backend/migration/proxy. لا تعتبره نشرًا إنتاجيًا. راجع [TODO.md](TODO.md) قبل VPS.

### Finance FX worker

المعالجة التاريخية التلقائية موجودة داخل backend. تم تفعيلها محليًا على `arkan_crm` بتاريخ `2026-12-13`، وتم التحقق من أول تحويل تاريخي بنجاح. الكود يظل `FINANCE_FX_WORKER_ENABLED=false` افتراضيًا للبيئات الأخرى. لا تفعّلها على بيئة أخرى قبل:
1. التحقق من migration 27 ونسخة احتياطية.
2. معاينة الحركات غير المحوّلة للقراءة فقط.
3. تفعيل `FINANCE_FX_WORKER_ENABLED=true` بعد المراجعة.
4. مراقبة أول تحويل والتحقق من عدم تغيّر المبالغ الأصلية.

خطة التفعيل الكاملة في `docs/reports/finance-automatic-historical-fx-reconciliation.md`، ونتيجة التفعيل الفعلية في `docs/reports/finance-fx-worker-real-activation.md`. لا يوجد زر تحويل أو حقل سعر يدوي.

## 11. ما لا ينتقل عبر GitHub

- بيانات PostgreSQL (قاعدة `arkan_crm`).
- صور العقارات والملفات داخل `STORAGE_ROOT`.
- ملفات `.env` و`.env.local` والأسرار.
- مفاتيح VAPID.
- النسخ الاحتياطية والسجلات المحلية.
- `node_modules`, `.next`, `dist`.

**لهذا الجهاز الجديد:** ابدأ بقاعدة فارغة جديدة، ولا تستعد قاعدة `arkan_crm` القديمة، ولا تنسخ صور العملاء/العقارات القديمة. إن احتجت بيانات قديمة مستقبلًا فهذا قرار منفصل يحتاج موافقة ونسخة احتياطية متحققة.

## 12. قيود حالية قبل VPS

- الحضور غير منفّذ خادميًا؛ الصفحات Coming Soon.
- لا مسار إنتاجي لأول OWNER.
- PostgreSQL في Compose مكشوف ببيانات تطوير افتراضية.
- بناء الواجهة لا يضبط auth/CSP/API الإنتاجية افتراضيًا.
- صور العقارات على filesystem محلي بلا volume دائم.
- لا HTTPS/Reverse Proxy/Backups/Monitoring موثق.
- لا CI/E2E/coverage gates.
- Finance/Deals/Recommendations فيها استعلامات غير محدودة.
- تقارير/تسويق/رواتب/S3/AI غير مكتملة.

راجع [TODO.md](TODO.md) للقائمة المرتبة، و[PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) للتفاصيل المعمارية.
