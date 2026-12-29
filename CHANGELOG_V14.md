# MERSAL V14 — 2026-12-29

- Added restaurant selection and menu ordering in the citizen portal.
- New orders enter `awaiting_merchant`; captain offers are not created until the merchant accepts.
- Merchant acceptance creates offers for approved, available captains in the requested delivery zone.
- A matching captain who comes online later is automatically offered orders waiting for dispatch.
- Captain delivery confirmation moves the order to final `completed` state.
- Added citizen cancellation before captain pickup begins.
- Added order item snapshots so menu price/name changes do not rewrite an existing order.
- Added audit triggers for order, wallet, top-up, withdrawal, profile, merchant, product, settings, zone, application, support, payout configuration, and role changes.
- Added mandatory app version gate; V14 version is `14.0.0`.
- Applied Arabic RTL direction at the document base level.

## Important deployment note
The SQL migration is included but has not been applied to the live database in this package operation. Apply it first, verify it, then deploy the frontend. Production build could not be run because dependency installation timed out in this environment.
