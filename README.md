# MERSAL — Supabase Core

منصة مِرسال بواجهة عربية RTL وهوية Royal Navy & Champagne Gold. تم تحويل مسار التشغيل الأساسي الحالي إلى Supabase: جلسات Phone/Password، ملفات المستخدمين، الصلاحيات، المحافظ، الطلبات، وإدارة المنتجات.

## تشغيل محلي

```bash
npm install
npm run dev
```

## إعداد Supabase

أضف في Vercel Environment Variables:

- `VITE_SUPABASE_URL` — عنوان مشروع Supabase.
- `VITE_SUPABASE_PUBLISHABLE_KEY` — المفتاح العام publishable فقط.

لا تضع `service_role` أو مفاتيح LeadersMS في متغيرات `VITE_` أو داخل المتصفح.

## المصادقة

المصادقة عبر Supabase Auth باستخدام رقم الهاتف الفلسطيني بصيغة E.164 وكلمة المرور. لتفعيل تجربة بدون OTP، يجب ضبط Phone confirmations في Supabase Auth حسب سياسة الحساب المتفق عليها. لا يوجد تسجيل إداري عام؛ دور الإدارة يأتي من `user_roles` وصلاحيات RLS.

## البوابات

- `/customer` — المواطن.
- `/captain` — الكابتن المعتمد.
- `/merchant` — التاجر المعتمد.
- `/admin` — الإدارة المصرح لها فقط.

## الحالة الحالية والحدود

الواجهة الأساسية ومسارات المصادقة ولوحة العرض الحالية تستخدم Supabase. بعض وحدات الإصدار القديم (المراسلات والدعم المتقدم، بعض شاشات الإدارة والتقارير، بعض عمليات الطلبات والتسوية) ما زالت موجودة كملفات قديمة غير مستوردة في مسار التطبيق الجديد، ولم تُعتمد كوظائف إنتاجية بعد. لا تعتبر عمليات الدفع LeadersMS أو الصرف الآلي مفعلة حتى نشر واختبار Edge Functions الرسمية الخاصة بها.

قاعدة البيانات المستهدفة: `mersal-v4-production` (ref: `lweprsuyfnxtqkotzjmp`). لم تُحذف بيانات ولا مشاريع. لا توجد حسابات Auth حقيقية في المشروع وقت إعداد هذه النسخة، لذلك يلزم إنشاء حسابات اختبار معتمدة قبل اختبار الدخول والأدوار فعلياً.


### بوابة التثبيت والتشغيل الموسعة
- زر «تثبيت تطبيق مِرسال» ظاهر في كل بوابة، مع تعليمات Android/iOS عند عدم إتاحة نافذة التثبيت.
- الإشعارات: `/notifications` — قراءة وإشعارات مباشرة من Supabase.
- الدعم: `/support` — تذاكر للمستخدم وردود الإدارة.
- دورة الكابتن: قبول العرض ثم تأكيد الاستلام ثم بدء التوصيل ثم تأكيد التسليم عبر RPC آمن يسجل سجل الحالات ولا ينفذ تسوية مالية تلقائية.


## Payout Gateway

See `SUPABASE_PAYOUT_SETUP.md` for the encrypted provider configuration, Edge Function secret, and the current LeadersMS Payout contract limitation.

## V14 — Restaurant acceptance and mandatory release updates

V14 adds a complete restaurant order workflow: citizen order submission to the selected restaurant, merchant acceptance, zone-based captain offers, captain acceptance, and automatic final closure when the captain confirms delivery. See `SUPABASE_V14_RESTAURANT_FLOW_SETUP.md` and apply the additive SQL migration in `supabase/migrations/20261229110000_restaurant_order_flow_and_audit.sql` before deploying the V14 frontend.

The release includes a mandatory version gate driven by `public/version.json`, Arabic RTL base direction, and append-only database audit triggers for administrative and financial records. Run `npm run test:flow` before deployment.
