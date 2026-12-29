# نشر بوابة مِرسال — customer

1. ارفع هذا المجلد كمستودع مستقل باسم `MERSAL-CUSTOMER`.
2. اربط المستودع بمشروع Vercel مستقل.
3. من Vercel Project Settings → Environment Variables أضف: `VITE_PORTAL_TARGET=customer` و`VITE_SUPABASE_URL` و`VITE_SUPABASE_PUBLISHABLE_KEY`.
4. استخدم Build Command: `npm run build` وOutput Directory: `dist`.
5. لا تضف Service Role Key أو مفاتيح LeadersMS إلى متغيرات `VITE_` أو الواجهة.
6. اختبر تسجيل الدخول والصلاحية الخاصة بهذه البوابة قبل تحويل النطاق للإنتاج.

كل البوابات تستخدم مشروع Supabase نفسه؛ لا تنفذ migrations من كل بوابة. نفّذها مرة واحدة بعد مراجعتها على قاعدة البيانات المشتركة.
