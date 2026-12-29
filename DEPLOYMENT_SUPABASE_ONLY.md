# Vercel deployment — Supabase-only MERSAL

1. Import this repository into Vercel.
2. Framework preset: Vite.
3. Build command: `npm run build`.
4. Output directory: `dist`.
5. Add these environment variables for Production, Preview, and Development:
   - `VITE_SUPABASE_URL=https://lweprsuyfnxtqkotzjmp.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_FBA0vyJb38Yrk0y4HzH3Mw_T087bcAK`
6. Deploy only after `npm install` and `npm run build` succeed in the deployment environment.

The publishable key is intended for browser use and is not a service-role key. Do not add Supabase service-role, LeadersMS, SMS, or encryption secrets to any `VITE_` variable. Those belong in Supabase Edge Function secrets.

This file is deployment configuration guidance, not proof that a Vercel deployment has already been created.
