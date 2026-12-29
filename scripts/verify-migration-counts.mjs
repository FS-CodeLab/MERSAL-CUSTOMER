#!/usr/bin/env node
/**
 * MERSAL V4 — Safe Read-Only Migration Count & Wallet Balance Verification Script
 *
 * Compares a Firestore JSON backup export against a live Supabase PostgreSQL instance
 * (strictly read-only — never inserts, updates, or deletes any records).
 *
 * Usage:
 *   node scripts/verify-migration-counts.mjs ./backup/firestore-export.json
 *
 * Optional env vars (read from environment only, never hardcoded):
 *   SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
 */

import fs from 'node:fs';
import path from 'node:path';

const COLLECTIONS = [
  'profiles',
  'wallets',
  'wallet_transactions',
  'orders',
  'topup_requests',
  'withdrawal_requests',
  'payment_reference_registry',
  'merchants',
];

function roundMoney(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function loadBackup(filePath) {
  if (!filePath) {
    return null;
  }
  const abs = path.resolve(process.cwd(), filePath);
  if (!fs.existsSync(abs)) {
    throw new Error(`Backup file not found: ${abs}`);
  }
  return JSON.parse(fs.readFileSync(abs, 'utf8'));
}

async function fetchSupabaseCount(baseUrl, serviceKey, table) {
  const url = `${baseUrl.replace(/\/+$/, '')}/rest/v1/${encodeURIComponent(table)}?select=id`;
  const resp = await fetch(url, {
    method: 'HEAD',
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      Prefer: 'count=exact',
    },
  });
  if (!resp.ok) {
    throw new Error(`Supabase HEAD ${table} failed (${resp.status})`);
  }
  const range = resp.headers.get('content-range') || '';
  const totalPart = range.split('/')[1];
  const parsed = Number(totalPart);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Invalid content-range for ${table}: "${range}"`);
  }
  return parsed;
}

async function fetchSupabaseWalletSum(baseUrl, serviceKey) {
  const url = `${baseUrl.replace(/\/+$/, '')}/rest/v1/wallets?select=balance`;
  const resp = await fetch(url, {
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
    },
  });
  if (!resp.ok) {
    throw new Error(`Supabase GET wallets failed (${resp.status})`);
  }
  const rows = await resp.json();
  return roundMoney(rows.reduce((sum, r) => sum + (Number(r.balance) || 0), 0));
}

async function main() {
  const backupArg = process.argv[2];
  const supabaseUrl = process.env.SUPABASE_URL?.trim();
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  const report = {
    generatedAt: new Date().toISOString(),
    mode: supabaseUrl && supabaseKey ? 'live_compare' : 'dry_run_no_supabase_env',
    backupFile: backupArg || null,
    collections: {},
    walletBalanceCheck: null,
    mismatches: [],
    errors: [],
  };

  let backup = null;
  if (backupArg) {
    try {
      backup = loadBackup(backupArg);
    } catch (err) {
      report.errors.push(err instanceof Error ? err.message : String(err));
    }
  }

  for (const col of COLLECTIONS) {
    const srcRows = backup && Array.isArray(backup[col]) ? backup[col] : null;
    const entry = {
      firestoreExportCount: srcRows ? srcRows.length : null,
      supabaseCount: null,
      matched: null,
    };

    if (supabaseUrl && supabaseKey) {
      try {
        entry.supabaseCount = await fetchSupabaseCount(supabaseUrl, supabaseKey, col);
        if (entry.firestoreExportCount !== null) {
          entry.matched = entry.firestoreExportCount === entry.supabaseCount;
          if (!entry.matched) {
            report.mismatches.push({
              table: col,
              firestoreExportCount: entry.firestoreExportCount,
              supabaseCount: entry.supabaseCount,
            });
          }
        }
      } catch (err) {
        report.errors.push(`${col}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    report.collections[col] = entry;
  }

  const srcWallets = backup && Array.isArray(backup.wallets) ? backup.wallets : null;
  const firestoreSum = srcWallets
    ? roundMoney(srcWallets.reduce((s, w) => s + (Number(w.balance) || 0), 0))
    : null;

  if (supabaseUrl && supabaseKey) {
    try {
      const supabaseSum = await fetchSupabaseWalletSum(supabaseUrl, supabaseKey);
      const matched = firestoreSum !== null ? Math.abs(firestoreSum - supabaseSum) < 0.01 : null;
      report.walletBalanceCheck = { firestoreSum, supabaseSum, matched };
      if (matched === false) {
        report.mismatches.push({
          table: 'wallets.balance_sum',
          firestoreSum,
          supabaseSum,
        });
      }
    } catch (err) {
      report.errors.push(`wallets.balance_sum: ${err instanceof Error ? err.message : String(err)}`);
    }
  } else {
    report.walletBalanceCheck = {
      firestoreSum,
      supabaseSum: null,
      matched: null,
      note: 'Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to compare against live Supabase.',
    };
  }

  const outPath = path.resolve(process.cwd(), 'migration-verification-report.json');
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2), 'utf8');

  console.log(`Verification report written to: ${outPath}`);
  console.log(`Mode: ${report.mode}`);
  console.log(`Mismatches: ${report.mismatches.length}`);
  console.log(`Errors: ${report.errors.length}`);

  if (report.mismatches.length > 0 || report.errors.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
