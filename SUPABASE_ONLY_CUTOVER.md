# MERSAL — Supabase-only cutover record

## Active runtime

The current application entry graph (`src/main.tsx`) has been traced through 23 local modules. No Firebase/Firestore import or Firebase reference exists in that active graph. The active paths now use Supabase for:

- Phone/password sign-up and sign-in through Supabase Auth.
- Auth session restoration and sign-out.
- Profile and role loading from `profiles` and `user_roles`.
- Wallet and notification live subscriptions through Supabase Realtime.
- Public platform settings and delivery zones.
- Customer/captain/merchant order reads under RLS.
- Merchant ownership and product writes.
- Captain availability and captain/merchant application inserts.
- The four route entry points render the Supabase dashboard instead of the Firebase-era portal screens.

The legacy Firebase-era source files remain as retired, unreferenced code for audit/reference only; root Firebase server/config/rules artifacts were moved under `legacy/firebase-retired/`. They are excluded from the active TypeScript entry scope and are not imported by the current app graph. No Firebase project is contacted by the active UI.

## Supabase target

- Project ref: `lweprsuyfnxtqkotzjmp`
- URL: `https://lweprsuyfnxtqkotzjmp.supabase.co`
- Existing schema and RLS are retained; no data deletion was performed.
- 32/32 public tables have RLS enabled (last verified before this cutover).
- 15 active Gaza delivery zones.

## Authentication configuration required

The app uses Supabase Phone Auth and expects a phone/password session. In Supabase Dashboard → Authentication → Providers → Phone:

1. Enable Phone provider.
2. Disable phone confirmation if the product policy remains phone + password without OTP at sign-up/sign-in.
3. Save the provider settings.

The app deliberately does not silently create a Firebase alias email or bypass Supabase Auth. If phone confirmation remains enabled, Supabase may return a user without an active session and the UI will explain the required setting.

## Not yet production-certified

This is a Supabase-only active UI foundation, not a completed production migration of every feature in the legacy portal code. The current dashboard provides account/role display, wallet balance/history, customer order creation/cancellation, captain offer acceptance/availability, merchant product creation, manual top-up requests, captain/merchant withdrawal requests, admin application review, top-up approval, and withdrawal rejection/refund. The following work is still required before describing MERSAL as fully integrated:

- Full order creation, dispatch rounds, captain offer acceptance and lifecycle transitions wired to verified RPCs.
- Full finance UX: manual top-up review, withdrawal review, ledger reversal, transfer and receipts.
- Admin screens for approvals, account moderation, price matrix, provider settings, audit and reports.
- Support conversations, push notifications, app update enforcement and storage uploads.
- LeadersMS payment Edge Functions, webhook signature verification and idempotent settlement. Automatic payout must wait for an official provider payout endpoint and credentials.
- End-to-end test accounts for customer, captain, merchant and admin. The target project had zero `auth.users` and zero profiles at last count, so real sign-in and role tests have not yet been possible.
- Install dependencies, run TypeScript and production build, then deploy to Vercel and validate the live deployment.

No fake test account, balance, order, payout, or deployment URL is included.


## Phase 5 — Operations and PWA expansion (2026-12-28)

- Added a visible install action in all four signed-in portal dashboards. The install control uses the browser install prompt when available and shows device-specific manual instructions otherwise; iOS receives the Safari Add to Home Screen guide.
- Added the root manifest link and retained portal-specific manifests for customer, captain, merchant, and admin routes.
- Added authenticated notifications page backed by `user_notifications`, including realtime refresh and mark-as-read updates under the existing owner RLS policies.
- Added support ticket creation and personal ticket history using `support_tickets`; added an admin inbox to reply and resolve open tickets. Existing RLS policies are used; no policy broadening was made.
- Added `advance_captain_order_status` RPC with row locking, captain ownership/approval checks, strict `accepted → picked_up → on_the_way → delivered` transitions, admin-only dispute/cancel overrides, and order status history. It does not settle or move money.
- Explicitly revoked RPC execution from `anon`; execution remains available to authenticated users and is guarded by role/ownership checks.
- Updated PWA release metadata to 13.0.0 and changed offline messaging so it does not imply private Supabase data is cached.

### Verification and remaining limitations

- Supabase migration `20261228093658_captain_order_lifecycle_status_rpc` and permission hardening migration `20261228093715_restrict_order_status_rpc_to_authenticated` are applied.
- Verified `authenticated` can execute the status RPC and `anon` cannot.
- Supabase issue scan returned no critical issues. Existing warning-level performance/security lints remain in the project; they include older policies/functions and are not represented as fixed.
- TypeScript/TSX transpile syntax scan: 59 source files, zero syntax diagnostics. Full `tsc` and Vite production build remain unverified because dependency installation timed out and `node_modules` is unavailable.
- No live user-account tests have been run; the project currently has no real Auth users.
- No payout automation was enabled: the documented LeadersMS material still does not establish a payout endpoint.
- Four GitHub repositories and Vercel deployments are not yet created.
- Final hardening migration `20261228093919_harden_captain_order_assignment_check` uses `IS DISTINCT FROM` for captain ownership so a NULL/unassigned captain cannot pass the ownership guard.
