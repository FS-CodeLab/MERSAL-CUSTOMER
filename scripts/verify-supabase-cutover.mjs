import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const checks = [
  ['Supabase client uses public env vars only', /VITE_SUPABASE_URL/.test(read('src/lib/supabase.ts')) && /VITE_SUPABASE_PUBLISHABLE_KEY/.test(read('src/lib/supabase.ts')) && !/SERVICE_ROLE/i.test(read('src/lib/supabase.ts'))],
  ['Portal data access derives identity from Supabase session', /supabase\.auth\.getUser\(\)/.test(read('src/services/supabasePortalData.ts'))],
  ['Orders are scoped by portal ownership', /citizen_id/.test(read('src/services/supabasePortalData.ts')) && /captain_id/.test(read('src/services/supabasePortalData.ts')) && /owner_id/.test(read('src/services/supabasePortalData.ts'))],
  ['Wallet reads are scoped to authenticated owner', /eq\('owner_id', user\.id\)/.test(read('src/services/supabasePortalData.ts'))],
  ['Captain and merchant applications are pending by default', /status: 'pending'/.test(read('src/services/supabasePortalData.ts'))],
  ['Firebase is still present and cutover is not complete', fs.existsSync(path.join(root, 'src/lib/firebase.ts')) && /not yet a production migration|not complete|غير مكتمل/i.test(read('SUPABASE_CUTOVER_STATUS.md'))],
];
let failed = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (!ok) failed++;
}
console.log(`\n${checks.length - failed}/${checks.length} checks passed.`);
if (failed) process.exitCode = 1;
