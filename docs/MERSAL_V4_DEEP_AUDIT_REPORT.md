# MERSAL V4 — تقرير الفحص والتحليل والإصلاح الشامل (Deep Audit Report)

**تاريخ الفحص:** 26 ديسمبر 2026  
**المشروع:** مِرسال للنقليات والخدمات اللوجستية (`MERSAL Logistics`)  
**القاعدة الفعلية النشطة حالياً:** **Firebase Firestore** (`ai-studio-c71a2e60-cc73-4b77-8f21-387c3d99b6f3` ضمن المشروع `project-1d4ab4c7-951b-47ce-93b`)

---

## 1. حقيقة قاعدة البيانات الحالية (Firebase مقابل Supabase)

- **الواقع الفعلي داخل الكود:**
  - يوجد **19 ملفاً** داخل `src/` تستورد `firebase/*` وتعمل فعلياً ضد Firebase Auth وFirestore.
  - يوجد **0 ملفات تشغيلية** تستورد عميل Supabase.
  - الموجود محلياً لـ Supabase هو ملفات ترحيل SQL جاهزة (`supabase/migrations/`) وهيكل Edge Function (`supabase/functions/payment-webhook/index.ts`) ومتغيرات فارغة في `.env.example` فقط.
- **المبدأ المتبع:** لم يتم حذف أو تعطيل أو تصفير أي بيانات في Firebase Firestore، ولن يتم التحويل إلى Supabase قبل استيراد البيانات والتحقق الكامل من تطابق الأعداد وأرصدة المحافظ.

---

## 2. الثغرات والمشاكل الحقيقية المكتشفة والإصلاحات المنفّذة

| # | الملف / الدالة | المشكلة المكتشفة | سبب الخطورة | الإصلاح المنفّذ |
|---|---|---|---|---|
| 1 | `src/services/mersalService.ts` → `createDeliveryOrder` | فرع الدفع من المحفظة لم يتحقق صراحةً من `actorUid === params.profile.uid` و`w.ownerId === actorUid` و`!w.isSuspended` | خطر استخدام معرّف محفظة غير مملوك أو محفظة موقوفة | تمت إضافة تحقق صارم قبل الخصم داخل `runTransaction` |
| 2 | `src/services/mersalService.ts` → `transferBetweenWallets` | غياب التحقق من المالك وحالة الإيقاف، وعدم وجود معرّفات مستندات حتمية (deterministic) تمنع تكرار القيد | خطر تكرار التحويل عند إعادة المحاولة أو التحويل من محفظة موقوفة | إضافة تحقق المالك وحالة الإيقاف للمرسل والمستقبل، ومعرّفات حتمية `trfout_${safeKey}` / `trfin_${safeKey}` مع `tx.get(outRef)` داخل المعاملة (قراءة قبل الكتابة) |
| 3 | `src/services/mersalService.ts` → `createTopupRequest` | غياب التحقق من حدود المبلغ ومن أن `targetWalletId` يخص المستخدم المسجّل حالياً | إمكانية إرسال طلب شحن بمبلغ غير صالح أو مرتبط بمعرّف محفظة شخص آخر | فرض `1 <= amount <= 500000` والتحقق أن `targetWalletId` ضمن `{actorUid, cap_${actorUid}, mer_${actorUid}}` |
| 4 | `src/services/mersalService.ts` → `createWithdrawalRequest` | غياب تحقق `actorUid` و`w.ownerId === actorUid` والقيمة الموجبة المنتهية | إمكانية محاولة سحب من حساب/محفظة غير مطابقة | تمت إضافة التحقق داخل المعاملة |
| 5 | `src/services/mersalService.ts` → `adminCreateReversalEntry` | كان يولّد مفتاح منع تكرار يحتوي `Date.now()` ومعرّفاً عشوائياً | إمكانية عكس نفس الحركة المالية مرتين بالخطأ | منع عكس قيد `reversal` نفسه، واعتماد معرّف حتمي `rev_${origTx.id}` مع فحص `tx.get(revRef)` داخل `runTransaction` |
| 6 | `server/jawwalPayAdapter.ts` و`server.ts` و`supabase/functions/payment-webhook/index.ts` | غياب تحقق توقيع HMAC-SHA256 الفعلي الآمن زمنياً وغياب تقييد معدل الطلبات (Rate Limit) على مساري webhook و`hash-nid` | خطر قبول طلبات webhook مزوّرة أو إغراق الخادم | إضافة `verifyWebhookHmacSignature` باستخدام `crypto.timingSafeEqual` و`express.json({ verify })` لالتقاط `rawBody` وتفعيل Rate Limit، وإرجاع `503 awaiting_credentials` بصدق عند غياب الأسرار، و`401` للتوقيع الخاطئ، و`202` دون إضافة رصيد وهمي عند صحة التوقيع قبل ربط القيد الخادمي الرسمي |
| 7 | `src/lib/profitReports.ts` و`src/components/AdminProfitReportsPanel.tsx` | غياب التقارير اليومية والشهرية والسنوية وغياب مؤشر `totalRefunds` المنفصل | نقص التغطية المحاسبية الكاملة في لوحة الإدارة | إضافة `buildDailyProfitReport` و`buildMonthlyProfitReport` و`buildAnnualProfitReport` ومؤشر `totalRefunds` (خارج `netProfit`) مع تبويبات وتصدير CSV لكل تقرير |

---

## 3. سياسات الصلاحيات وعزل البيانات (RBAC & RLS)

### أولاً: القواعد النشطة فعلياً (`firestore.rules`)
- **المواطن (`citizen`):** يحصل تلقائياً عند إنشاء حسابه على دوره ومحفظته المستقلة وصلاحية إنشاء الطلبات وعرض/تتبع/إلغاء طلباته الخاصة والدردشة ومحفظته دون موافقة إدارية يدوية.
- **الكابتن (`captain`):** يقبل فقط الطلبات المعروضة عليه في `offeredCaptainIds` أو `offerCaptainId` إذا كان معتمداً وغير موقوف، ويُمنع من قبول طلب مقبول مسبقاً أو تعديل طلب كابتن آخر.
- **التاجر/المطعم (`merchant`):** يُدار من خلال ملكية المتجر (`merchantOwnerId`) ولا يمكنه تعديل طلبات تاجر آخر.
- **المحافظ والحركات (`wallets` / `wallet_transactions`):** عزل كامل حسب `ownerId`؛ لا يرى أي مستخدم رصيد أو حركات مستخدم آخر.

### ثانياً: القواعد المُجهّزة لـ Supabase (لم تُنفّذ بعد لعدم وجود ربط حي)
- `supabase/migrations/20261226000001_auto_role_permissions_and_rls.sql`: تفعيل الصلاحيات التلقائية للمواطن والكابتن وسياسات RLS.
- `supabase/migrations/20261226000002_hardened_wallets_payments_audit_rls.sql`:
  - جداول: `payment_reference_registry` بقيد فريد `UNIQUE(provider, normalized_ref)`، `support_conversations`، `support_messages`، `audit_logs`، `migration_audit_log`.
  - تفعيل RLS على جميع الجداول ومنع `UPDATE` المباشر على `wallets` و`INSERT/UPDATE/DELETE` المباشر على `wallet_transactions` من دور `authenticated`.
  - دوال RPC ذرية (`SECURITY DEFINER`): `transfer_between_wallets` و`reverse_wallet_transaction` (منع عكس نفس الحركة مرتين).

---

## 4. دورة حياة الطلبات والصدق في القيود المعمارية

- تمر الطلبات بحالات مضبوطة عبر `ALLOWED_STATUS_TRANSITIONS`، وحالتا `completed` و`cancelled` نهائيتان لا يمكن إرجاعهما.
- **قيد معماري مهم (Starter Tier في Firebase):** نظراً لعدم توفر صلاحية الكتابة الخادمية عبر Firebase Admin SDK في هذه البيئة، فإن التحويلات بين المحافظ وتسويات الطلبات واستردادات الإلغاء المجاني تُنفّذ حالياً عبر `runTransaction` من جهة العميل محمية بقواعد `firestore.rules` (وتحديداً فرع الإيداع فقط في `wallets`). نقل جميع العمليات المالية لتصبح خادمية 100% يتطلب إما **ربط Supabase وتشغيل دوال `SECURITY DEFINER` المجهّزة** أو **خادم مزوّد بصلاحيات Firebase Admin SDK**.

---

## 5. المدفوعات الخارجية والإشعارات والـ SMS

- **Jawwal Pay / PalPay / Bank of Palestine:** لا توجد مفاتيح تاجر رسمية أو مواصفات Endpoint معتمدة في هذه البيئة؛ النظام يعيد بصدق الحالة `awaiting_credentials` ولا يضيف أي أرصدة وهمية.
- **الرقم المرجعي للإيصالات اليدوية:** يُوحّد مع الحفاظ على الأصفار البادئة (`00012345` ≠ `12345`) ويُحجز ذرياً داخل `payment_reference_registry` لمنع التكرار تماماً.
- **TweetSMS / Web Push (VAPID):** تعمل فقط عند تزويد متغيرات البيئة الرسمية في `.env` الخادمي؛ بدونها تظهر رسائل صريحة بعدم توفر الإرسال المباشر ولا يتم تسريب أي رمز OTP في الاستجابة.

---

## 6. تعريف التقارير المحاسبية (أرقام حقيقية فقط)

- **صافي ربح المنصة (`netProfit`):** `عمولة التوصيل + عمولة التاجر/المطعم + رسوم التسجيل المعتمدة`.
- **الاستردادات (`totalRefunds`):** تُعرض كمؤشر محاسبي مستقل تماماً ولا تُجمع داخل صافي الربح.
- **التحويلات الداخلية (`totalInternalTransfers`):** تُحسب من جانب الإرسال فقط (`transfer_out`) لمنع الاحتساب المزدوج.
- **التقارير المتاحة:** يومي (14 يوماً)، أسبوعي (12 أسبوعاً)، شهري (12 شهراً)، نصف سنوي (H1 مقابل H2)، وسنوي (3 سنوات)، جميعها قابلة للتصدير بصيغة CSV.

---

## 7. فحص الاعتماديات (`bun audit --prod`)

- أظهر الفحص **3 تنبيهات متوسطة (Moderate)** ضمن اعتماديات فرعية لأدوات البناء/التدقيق (`glob@11.1.0` و`minimatch` داخل `vite-plugin-pwa` و`eslint` و`@firebase/eslint-plugin-security-rules`)، و**0 ثغرات عالية أو حرجة (High / Critical)**.
- لم يتم فرض ترقيات كاسرة للإصدارات الكبرى (`npm audit fix --force`) تجنباً لتعطيل البناء.

---

## 8. خطة الترحيل الآمن من Firebase إلى Supabase والعودة للوراء (Rollback)

1. تصدير نسخة احتياطية JSON من مجموعات Firestore الحالية (`profiles`, `wallets`, `wallet_transactions`, `orders`, `topup_requests`, `withdrawal_requests`, `payment_reference_registry`, `merchants`).
2. إنشاء مشروع Supabase وتطبيق ملفي الترحيل بالترتيب:
   - `20261226000001_auto_role_permissions_and_rls.sql`
   - `20261226000002_hardened_wallets_payments_audit_rls.sql`
3. استيراد البيانات على بيئة تجريبية (Staging) أولاً مع تسجيل أي صف يفشل داخل `migration_audit_log`.
4. تشغيل سكريبت التحقق للقراءة فقط:
   ```bash
   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/verify-migration-counts.mjs ./backup/firestore-export.json
   ```
5. التحقق من **0 اختلافات** في أعداد السجلات وفي `SUM(wallets.balance)` قبل أي تحويل فعلي.
6. **خطة التراجع (Rollback):** يبقى Firebase Firestore نشطاً ومحتفظاً ببياناته بالكامل طوال فترة التحقق؛ في حال ظهور أي خلل يُعاد توجيه التطبيق إلى إعدادات Firebase فوراً دون فقدان البيانات.

---

## 9. ما يحتاجه النشر الإنتاجي (GitHub / Vercel) والمتغيرات المطلوبة منك

لتشغيل النشر الإنتاجي وربط الخدمات الحقيقية، يلزم تزويد المتغيرات التالية في بيئة الاستضافة (Vercel / الخادم) **وليس داخل الكود**:
- **لترحيل Supabase (اختياري عند الجاهزية):** `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`.
- **لبوابات الدفع الرسمية:** `JAWWAL_PAY_MERCHANT_ID`, `JAWWAL_PAY_API_KEY`, `JAWWAL_PAY_BASE_URL`, `JAWWAL_PAY_WEBHOOK_SECRET`, `PALPAY_TERMINAL_ID`, `PALPAY_SECRET_KEY`, `PALPAY_WEBHOOK_SECRET`.
- **لرسائل OTP وWeb Push:** `TWEETSMS_API_KEY`, `TWEETSMS_SENDER`, `OTP_RECEIPT_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`.
- **تصدير المشروع / GitHub:** يمكنك مزامنة المشروع مع GitHub أو تنزيله مباشرةً من أزرار مساحة العمل في AI Studio.
