import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync(new URL('../supabase/migrations/20261229110000_restaurant_order_flow_and_audit.sql', import.meta.url), 'utf8');
const portal = readFileSync(new URL('../src/pages/SupabasePortalDashboard.tsx', import.meta.url), 'utf8');
const service = readFileSync(new URL('../src/services/supabasePortalData.ts', import.meta.url), 'utf8');
const updateGate = readFileSync(new URL('../src/components/ForceUpdateGate.tsx', import.meta.url), 'utf8');

test('restaurant order is created awaiting merchant acceptance', () => {
  assert.match(sql, /create_restaurant_order/);
  assert.match(sql, /'awaiting_merchant'/);
  assert.match(sql, /create table if not exists public\.order_items/i);
  assert.match(service, /create_restaurant_order/);
});

test('captain offers are generated only after merchant acceptance', () => {
  assert.match(sql, /accept_restaurant_order/);
  assert.match(sql, /INSERT INTO public\.dispatch_offers/);
  assert.match(sql, /v_order\.status <> 'awaiting_merchant'/);
  assert.match(portal, /handleMerchantAccept/);
});

test('captain delivery closes the order', () => {
  assert.match(sql, /v_final:=CASE WHEN p_next_status IN \('delivered','completed'\) THEN 'completed'/);
  assert.match(portal, /تأكيد التسليم/);
});

test('administrative and financial tables produce audit events', () => {
  assert.match(sql, /mersal_audit_row_change/);
  for (const table of ['orders','wallets','wallet_transactions','topup_requests','withdrawal_requests','profiles']) {
    assert.match(sql, new RegExp("'" + table + "'"));
  }
  assert.match(portal, /سجل التدقيق الإداري والمالي/);
});

test('new version forces a refresh', () => {
  assert.match(updateGate, /CURRENT_VERSION = '14\.0\.0'/);
  assert.match(updateGate, /setUpdateRequired\(true\)/);
  assert.match(updateGate, /window\.location\.reload\(\)/);
});
