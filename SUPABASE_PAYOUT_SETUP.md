# MERSAL Payout Gateway Setup

## What is already provisioned
- `payout_provider_config` stores one provider configuration row. RLS is enabled and only admins can access it.
- Provider credentials are encrypted by the `payout-gateway` Edge Function using AES-GCM before being stored.
- `withdrawal_requests` now tracks `payout_state`, provider reference, response code, message, submitted time and completed time.
- The Edge Function requires a valid Supabase JWT and checks the caller's admin role.
- An HTTP 2xx response is not treated as payment success. The configured response status must match an explicit success value.
- Unknown/timeout responses are moved to `needs_review`; do not retry until the provider status is checked.

## One-time Supabase secret
Before saving credentials in `/admin/payout-settings`, add an Edge Function secret in Supabase:

- Name: `MERSAL_PAYOUT_ENCRYPTION_KEY`
- Value: generate a random secret of at least 32 characters and store it in a password manager.

Dashboard: Project Settings → Edge Functions → Secrets (or Edge Function Secrets in the current dashboard UI).

Do not put this key in Vite environment variables, GitHub, `.env.example`, or the browser. Changing this key later makes existing encrypted credentials unreadable; rotate only with a planned re-encryption process.

## Provider fields
The admin page supports:
- Base URL and payout endpoint path
- Basic, Bearer, API Key, or HMAC-SHA256 authentication
- API username, password, private key, token or API key
- JSON request template placeholders: `${amount}`, `${mobile}`, `${reference}`, `${currency}`, `${description}`
- Response status and provider-reference JSON paths
- Explicit success status values

The HMAC adapter currently signs `timestamp + "." + compact_json_body`. Confirm this exact signing convention with the provider before enabling it. Some providers sign a different canonical request string.

## LeadersMS limitation
The LeadersMS docs available during implementation documented Pay-in operations, but did not provide a confirmed Payout endpoint/request/response contract. Therefore the admin form intentionally requires the payout path, JSON payload and response fields to be confirmed from LeadersMS before enabling. Do not assume `/v1/payouts` exists.

## Safe operating sequence
1. Obtain the official Payout endpoint, required request fields, authentication/signature canonicalization, idempotency support and final status response/webhook contract from the provider.
2. Add `MERSAL_PAYOUT_ENCRYPTION_KEY` to Supabase Edge Function secrets.
3. Open `/admin/payout-settings`, enter the provider details and test against provider sandbox if available.
4. Enable only after a real test payout is reconciled against the provider dashboard.
5. For `processing` or `needs_review`, check provider status before taking any further action.
6. Never manually mark a request paid without provider confirmation.

## Important
The current gateway supports dispatch and initial response classification. The optional `status_path` is stored for the next reconciliation adapter; automated status polling/webhook reconciliation is not yet implemented. Until that work is complete, processing requests must be checked manually with the provider.
