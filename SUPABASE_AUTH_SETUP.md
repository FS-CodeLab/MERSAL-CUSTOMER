# Supabase Auth setup — MERSAL

The client uses `signUp({ phone, password })` and `signInWithPassword({ phone, password })` with Palestinian numbers normalized to `+970...`.

For the agreed phone/password flow without OTP:

1. Open the Supabase project dashboard.
2. Go to Authentication → Providers → Phone.
3. Enable Phone authentication.
4. Turn off phone confirmation only if that is the approved security policy for MERSAL.
5. Save and test with a dedicated non-production account first.

Never place the Supabase service-role key, LeadersMS private key, or payment provider passwords in `VITE_` variables or client source. The publishable key is designed for client use and is protected by RLS.

Admin access is not publicly registrable. Grant the admin role from a trusted administrative path and verify `user_roles` plus the relevant RLS policies before using `/admin`.
