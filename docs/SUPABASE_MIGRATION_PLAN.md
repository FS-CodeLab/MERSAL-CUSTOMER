# MERSAL V4 — خطة الترحيل الآمن من Firebase Firestore إلى Supabase (PostgreSQL)

> **حالة الربط الحالية (بصراحة تامة):**
> يعمل النظام حالياً بشكل حيّ وآمن على **Firebase Firestore** (`ai-studio-c71a2e60-cc73-4b77-8f21-387c3d99b6f3`).
> مشروع Supabase الخارجي (`mersal-v4-production`) **غير مربوط بعد** في هذه البيئة لعدم توفر مفاتيح الربط الرسمية (`VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` / `SUPABASE_SECRET_KEY`).
> **لم يتم حذف أو تعديل أي بيانات حية في Firestore.**

## 1. جرد المجموعات (Firestore → PostgreSQL)

| مجموعة Firestore الحالية | جدول Supabase المقترح | سياسة الأمان (RLS) |
| --- | --- | --- |
| `profiles` | `public.profiles` | المستخدم يقرأ/يعدّل ملفه فقط؛ الإدارة تقرأ الكل |
| `wallets` | `public.wallets` (محفظة واحدة لكل `owner_id`) | `owner_id = auth.uid()` أو `is_admin()` |
| `wallet_transactions` | `public.wallet_transactions` (قيد مزدوج غير قابل للتعديل) | قراءة المالك أو الإدارة فقط؛ الإدخال عبر دالة `SECURITY DEFINER` ذرية |
| `topup_requests` | `public.topup_requests` | المستخدم يرى طلباته فقط؛ الاعتماد/الرفض عبر الإدارة |
| `payment_reference_registry` | `public.payment_reference_registry` (قيد `UNIQUE(provider, normalized_ref)`) | يمنع التكرار ذرياً على مستوى قاعدة البيانات مع الحفاظ على الأصفار البادئة |
| `withdrawal_requests` | `public.withdrawal_requests` | محجوبة عن المواطنين (V8)؛ متاحة للكباتن والتجار فقط |
| `orders` | `public.orders` | حسب `citizen_id` / `captain_id` / `merchant_id` / `is_admin()` |
| `merchants` + `products` | `public.merchants` + `public.merchant_products` | القراءة عامة للمتاجر المعتمدة؛ التعديل لصاحب المتجر أو الإدارة |
| `app_releases` | `public.app_releases` | القراءة عامة؛ التعديل للإدارة فقط |
| `permission_roles` + `user_permissions` | `public.permission_roles` + `public.user_permissions` | الإدارة فقط |

## 2. خطوات التنفيذ عند توفر مفاتيح Supabase
1. أخذ نسخة احتياطية كاملة (JSON Export) من جميع مجموعات Firestore.
2. تشغيل ملف الترحيل الأولي `supabase/migrations/20261225000001_mersal_initial_schema.sql` في Supabase SQL Editor ومراجعة جميع سياسات RLS وقيود `UNIQUE`.
3. تشغيل سكربت ترحيل البيانات على دفعات (Batch) مع التحقق من مطابقة الأرصدة (`SUM(wallets.balance)` + `COUNT(orders)` + `COUNT(wallet_transactions)`).
4. تفعيل مفاتيح البيئة في الخادم فقط (عدم وضع `SUPABASE_SECRET_KEY` أبداً في كود الواجهة أو أي متغير `VITE_`).
5. اختبار الإيداع، التحويل الداخلي، عدم تكرار الرقم المرجعي (بما فيها الأصفار البادئة مثل `00012345`)، والتقارير الأسبوعية والنصف سنوية.
6. التحويل التدريجي (Feature Flag) بعد التحقق والمطابقة الكاملة.

## 3. النشر على Vercel
- تمت إضافة `vercel.json` جاهز لتوجيه SPA (`/* → /index.html`) ومنع تخزين `version.json` في الكاش.
- يتطلب النشر الفعلي ربط المستودع بحساب Vercel وضبط متغيرات البيئة يدوياً من لوحة Vercel.
