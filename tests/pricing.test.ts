import {
  ALLOWED_STATUS_TRANSITIONS,
  calculateDeliveryPrice,
  calculateOrderSettlementBreakdown,
  compareSemver,
  DEFAULT_SETTINGS,
  INITIAL_GAZA_ZONES,
  isServiceOpenForOrders,
  isVersionOlder,
  makePaymentRefKey,
  maskNationalId,
  normalizeNationalId,
  normalizePalestinianPhoneClient,
  normalizePhoneKey,
  normalizeReceiptReference,
  phoneToAuthEmail,
} from '../src/lib/pricing.ts';
import {
  getRoleOperationalCheck,
  hasPermission,
  resolveEffectiveRole,
} from '../src/lib/permissions.ts';
import crypto from 'node:crypto';
import {
  buildAnnualProfitReport,
  buildDailyProfitReport,
  buildFilteredAccountingSummary,
  buildMonthlyProfitReport,
  buildSemiAnnualProfitReport,
  buildWeeklyProfitReport,
} from '../src/lib/profitReports.ts';
import { jawwalPayAdapter, verifyWebhookHmacSignature } from '../server/jawwalPayAdapter.ts';
import {
  classifyTweetSmsCode,
  clearOtpChallenge,
  createAndHashOtpChallenge,
  HONEST_OTP_UNAVAILABLE_MSG,
  maskPhone,
  verifyOtpChallenge,
} from '../server/smsGateway.ts';

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`TEST FAILED: ${msg}`);
}

const settings = { ...DEFAULT_SETTINGS, updatedAt: new Date().toISOString() };
const rimal = { ...INITIAL_GAZA_ZONES[0], updatedAt: new Date().toISOString() };

// 1. Base fee within included distance (5 km)
const est1 = calculateDeliveryPrice(rimal, 4, settings);
assert(est1.totalPrice === 7, `Expected 7 ILS, got ${est1.totalPrice}`);
assert(est1.companyShare === 1.4, `Expected 1.4 company share, got ${est1.companyShare}`);
assert(est1.captainShare === 5.6, `Expected 5.6 captain share, got ${est1.captainShare}`);

// 2. Extra distance pricing (7 km = 5 included + 2 extra * 1.50 = 10 ILS)
const est2 = calculateDeliveryPrice(rimal, 7, settings);
assert(est2.totalPrice === 10, `Expected 10 ILS, got ${est2.totalPrice}`);
assert(est2.extraDistanceFee === 3, `Expected 3 ILS extra, got ${est2.extraDistanceFee}`);
assert(est2.companyShare === 2, `Expected 2 ILS company share, got ${est2.companyShare}`);
assert(est2.captainShare === 8, `Expected 8 ILS captain share, got ${est2.captainShare}`);

// 3. Coupon discount cap (never negative)
const est3 = calculateDeliveryPrice(rimal, 3, settings, 50);
assert(est3.totalPrice === 0, `Expected clamped 0 ILS, got ${est3.totalPrice}`);

// 4. Phone normalization for blocked_phones & directory
assert(normalizePhoneKey('059-123-4567') === 'p_0591234567', 'Phone key normalization failed');

// 5. Order lifecycle guardrails (completed and cancelled are terminal)
assert(ALLOWED_STATUS_TRANSITIONS.completed.length === 0, 'Completed status must be terminal');
assert(ALLOWED_STATUS_TRANSITIONS.cancelled.length === 0, 'Cancelled status must be terminal');

// 6. All 15 Gaza zones present
assert(INITIAL_GAZA_ZONES.length === 15, `Expected 15 Gaza zones, got ${INITIAL_GAZA_ZONES.length}`);

// 7. Settlement breakdown exact spec: 100 products + 10 delivery (5% merchant, 80% captain)
const sb = calculateOrderSettlementBreakdown({
  productsSubtotal: 100,
  deliveryFee: 10,
  merchantCommissionPct: 5,
  captainSharePct: 80,
});
assert(sb.merchantNet === 95, `Expected merchantNet 95, got ${sb.merchantNet}`);
assert(sb.companyFromMerchant === 5, `Expected companyFromMerchant 5, got ${sb.companyFromMerchant}`);
assert(sb.captainNet === 8, `Expected captainNet 8, got ${sb.captainNet}`);
assert(sb.companyFromDelivery === 2, `Expected companyFromDelivery 2, got ${sb.companyFromDelivery}`);
assert(sb.companyTotal === 7, `Expected companyTotal 7, got ${sb.companyTotal}`);
assert(sb.totalOrderAmount === 110, `Expected totalOrderAmount 110, got ${sb.totalOrderAmount}`);

// 8. Palestinian phone normalization & synthetic auth email
const p59 = normalizePalestinianPhoneClient('059-912-3456');
assert(p59 === '0599123456', '059 normalization failed');
const p970 = normalizePalestinianPhoneClient('+970 56 811 2233');
assert(p970 === '0568112233', '+970 056 normalization failed');
assert(normalizePalestinianPhoneClient('0521234567') === null, 'Invalid prefix must be rejected');
assert(phoneToAuthEmail('0599123456') === '0599123456@phone.mersal.ps', 'phoneToAuthEmail mismatch');

// 9. TweetSMS error classification & honest messaging
assert(classifyTweetSmsCode(999).category === 'ok', '999 must classify as ok');
assert(classifyTweetSmsCode(-124).category === 'insufficient_credit', '-124 must be insufficient_credit');
assert(classifyTweetSmsCode(-110).category === 'invalid_api_key', '-110 must be invalid_api_key');
assert(classifyTweetSmsCode(-115).category === 'invalid_sender', '-115 must be invalid_sender');
assert(maskPhone('970599123456').includes('***'), 'maskPhone must mask middle digits');
assert(HONEST_OTP_UNAVAILABLE_MSG.includes('غير متاحة'), 'Honest Arabic unavailable message required');

// 10. OTP challenge hashing, wrong code rejection, single-use, zero leakage
const testPhone = '970599000111';
clearOtpChallenge(testPhone);
const challenge = createAndHashOtpChallenge(testPhone);
const badCheck = verifyOtpChallenge(testPhone, challenge.otp === '000000' ? '111111' : '000000');
assert(!badCheck.ok, 'Wrong OTP must be rejected');
assert(!JSON.stringify(badCheck).includes(challenge.otp), 'Error response must NEVER leak OTP');
const goodCheck = verifyOtpChallenge(testPhone, challenge.otp);
assert(goodCheck.ok === true, 'Correct OTP must succeed');
const reuseCheck = verifyOtpChallenge(testPhone, challenge.otp);
assert(!reuseCheck.ok, 'OTP must be single-use');

// 11. V12 semver comparison & version check
assert(compareSemver('12.0.0', '12.1.0') === -1, '12.0.0 must be older than 12.1.0');
assert(compareSemver('v12.0.0', '12.0.0') === 0, 'v12.0.0 must equal 12.0.0');
assert(compareSemver('12.2.0', '12.1.9') === 1, '12.2.0 must be newer than 12.1.9');
assert(isVersionOlder('11.9.9', '12.0.0') === true, '11.9.9 must be older than 12.0.0');
assert(isVersionOlder('12.0.0', '12.0.0') === false, 'Equal version must not be older');

// 12. V16 receipt reference normalization & collision-safe key
assert(
  normalizeReceiptReference(' ab-123 / 456_78 ') === 'AB12345678',
  'Receipt reference normalization must strip spaces/punctuation and uppercase',
);
assert(
  makePaymentRefKey('Jawwal Pay', 'tx-99 88 77') === makePaymentRefKey('Jawwal Pay', 'TX998877'),
  'Different formatting of same receipt reference must collapse to the same key',
);

// 13. V16 National ID normalization & masking
assert(normalizeNationalId('401234567') === '401234567', 'Valid 9-digit NID must pass');
assert(normalizeNationalId('401-234-567') === '401234567', 'Formatted NID digits must normalize');
assert(normalizeNationalId('12345') === null, 'Short NID must be rejected');
assert(normalizeNationalId('abc') === null, 'Alpha-only NID must be rejected');
const maskedNid = maskNationalId('401234567');
assert(maskedNid.endsWith('4567') && !maskedNid.includes('40123'), 'Masked NID must keep only last 4 digits');

// 14. V4 service reception gate
assert(isServiceOpenForOrders(settings, rimal, false).allowed === true, 'Open service must allow orders');
assert(
  isServiceOpenForOrders({ ...settings, serviceStatus: 'paused' }, rimal, false).allowed === false,
  'Paused service must block new orders',
);
assert(
  isServiceOpenForOrders({ ...settings, serviceStatus: 'closed' }, rimal, false).allowed === false,
  'Closed service must block new orders',
);
assert(
  isServiceOpenForOrders({ ...settings, restaurantsOrdersEnabled: false }, rimal, true).allowed === false,
  'Disabled restaurantsOrdersEnabled must block merchant orders',
);
assert(
  isServiceOpenForOrders(settings, { ...rimal, isActive: false }, false).allowed === false,
  'Inactive zone must block orders',
);

// 15. V14 RBAC hasPermission precedence
assert(hasPermission('captain', 'captain.orders.accept') === true, 'Captain default must allow accept');
assert(
  hasPermission('captain', 'captain.orders.accept', {
    uid: 'u1',
    overrides: { 'captain.orders.accept': false },
    updatedAt: '',
    updatedBy: 'admin',
  }) === false,
  'Explicit user revoke must override role default',
);
assert(
  hasPermission('merchant', 'captain.orders.accept', {
    uid: 'u2',
    overrides: { 'captain.orders.accept': true },
    updatedAt: '',
    updatedBy: 'admin',
  }) === true,
  'Explicit user grant must override role default',
);
assert(hasPermission('admin', 'admin.releases.manage') === true, 'Admin default must pass');
assert(hasPermission(undefined, 'captain.orders.accept') === false, 'Undefined role must be denied');

// 16. V15 Jawwal Pay adapter honesty when unconfigured
async function runAsyncChecks() {
  const prevKey = process.env.JAWWAL_PAY_API_KEY;
  delete process.env.JAWWAL_PAY_API_KEY;
  const dep = await jawwalPayAdapter.createDeposit({
    amount: 50,
    customerPhone: '0599123456',
    reference: 'TEST-1',
  });
  assert(dep.ok === false && dep.status === 'awaiting_credentials', 'Unconfigured createDeposit must be awaiting_credentials');
  const bal = await jawwalPayAdapter.getMerchantBalance();
  assert(bal.ok === false && bal.status === 'awaiting_credentials', 'Unconfigured getMerchantBalance must be awaiting_credentials');
  if (prevKey !== undefined) process.env.JAWWAL_PAY_API_KEY = prevKey;

  // 17. Weekly profit report aggregation (completed orders + registration fees, excludes cancelled)
  const refNow = new Date('2026-11-18T12:00:00.000Z');
  const sampleOrders = [
    {
      id: 'o1',
      orderCode: 'MRS-1',
      citizenId: 'c1',
      citizenName: 'مواطن 1',
      zoneId: 'rimal',
      zoneName: 'الرمال',
      orderType: 'food' as const,
      pickupAddress: 'أ',
      dropoffAddress: 'ب',
      distanceKm: 3,
      totalPrice: 110,
      companyShare: 7,
      companyFromMerchant: 5,
      companyFromDelivery: 2,
      captainShare: 8,
      merchantNet: 95,
      paymentMethod: 'wallet' as const,
      paymentStatus: 'paid' as const,
      status: 'completed' as const,
      settled: true,
      createdAt: '2026-11-16T10:00:00.000Z',
      updatedAt: '2026-11-16T10:30:00.000Z',
    },
    {
      id: 'o2',
      orderCode: 'MRS-2',
      citizenId: 'c2',
      citizenName: 'مواطن 2',
      zoneId: 'rimal',
      zoneName: 'الرمال',
      orderType: 'parcel' as const,
      pickupAddress: 'أ',
      dropoffAddress: 'ج',
      distanceKm: 4,
      totalPrice: 50,
      companyShare: 10,
      captainShare: 40,
      paymentMethod: 'cash' as const,
      paymentStatus: 'pending' as const,
      status: 'cancelled' as const,
      settled: false,
      createdAt: '2026-11-17T08:00:00.000Z',
      updatedAt: '2026-11-17T08:15:00.000Z',
    },
    {
      id: 'o3',
      orderCode: 'MRS-3',
      citizenId: 'c1',
      citizenName: 'مواطن 1',
      zoneId: 'rimal',
      zoneName: 'الرمال',
      orderType: 'parcel' as const,
      pickupAddress: 'أ',
      dropoffAddress: 'د',
      distanceKm: 2,
      totalPrice: 100,
      companyShare: 20,
      captainShare: 80,
      paymentMethod: 'wallet' as const,
      paymentStatus: 'paid' as const,
      status: 'completed' as const,
      settled: true,
      createdAt: '2026-04-10T09:00:00.000Z',
      updatedAt: '2026-04-10T09:30:00.000Z',
    },
  ];
  const sampleTxs = [
    {
      id: 't1',
      walletId: 'company',
      ownerId: 'company',
      type: 'registration_fee' as const,
      amount: 50,
      balanceBefore: 0,
      balanceAfter: 50,
      referenceCode: 'REG-1',
      idempotencyKey: 'k1',
      description: 'رسوم تسجيل متجر',
      createdBy: 'admin',
      createdAt: '2026-11-16T11:00:00.000Z',
    },
  ];

  const weekly = buildWeeklyProfitReport(sampleOrders, sampleTxs, 12, refNow);
  assert(weekly.totalOrders === 1, `Expected 1 completed order in 12w window, got ${weekly.totalOrders}`);
  assert(weekly.totalOrdersCommission === 7, `Expected 7 orders commission, got ${weekly.totalOrdersCommission}`);
  assert(weekly.totalRegistrationFees === 50, `Expected 50 registration fees, got ${weekly.totalRegistrationFees}`);
  assert(weekly.totalNetProfit === 57, `Expected 57 net profit, got ${weekly.totalNetProfit}`);
  assert(weekly.currentWeekProfit === 57, `Expected 57 current week profit, got ${weekly.currentWeekProfit}`);

  // 18. Semi-annual profit report splits H1 vs H2 accurately
  const semi = buildSemiAnnualProfitReport(sampleOrders, sampleTxs, refNow);
  assert(semi.currentHalf.id === '2026-H2', `Expected 2026-H2, got ${semi.currentHalf.id}`);
  assert(semi.currentHalf.netProfit === 57, `Expected 57 H2 net profit, got ${semi.currentHalf.netProfit}`);
  assert(semi.currentHalf.months.length === 6, 'H2 must have 6 month buckets');
  assert(semi.previousHalf.id === '2026-H1', `Expected 2026-H1, got ${semi.previousHalf.id}`);
  assert(semi.previousHalf.netProfit === 20, `Expected 20 H1 net profit, got ${semi.previousHalf.netProfit}`);
  assert(semi.halfOverHalfPct === 185, `Expected +185% HoH growth, got ${semi.halfOverHalfPct}`);

  // 19. Receipt reference leading-zero preservation
  assert(
    normalizeReceiptReference('00012345') === '00012345',
    'Leading zeros in receipt reference MUST be preserved',
  );
  assert(
    normalizeReceiptReference(' 00-01 2345 ') === '00012345',
    'Formatted leading zeros in receipt reference MUST be preserved after normalization',
  );
  assert(
    makePaymentRefKey('jawwal_pay', '00012345') !== makePaymentRefKey('jawwal_pay', '12345'),
    'References differing only by leading zeros must produce distinct lock keys',
  );

  // 20. Accounting summary metrics & filtering (deposits, withdrawals, transfers, cancelled vs completed)
  const extraTxs = [
    ...sampleTxs,
    {
      id: 't2',
      walletId: 'u1',
      ownerId: 'u1',
      type: 'topup' as const,
      amount: 200,
      balanceBefore: 0,
      balanceAfter: 200,
      referenceCode: 'TOP-1',
      idempotencyKey: 'k2',
      description: 'إيداع معتمد',
      createdBy: 'admin',
      createdAt: '2026-11-16T09:00:00.000Z',
    },
    {
      id: 't3',
      walletId: 'u1',
      ownerId: 'u1',
      type: 'transfer_out' as const,
      amount: 40,
      balanceBefore: 200,
      balanceAfter: 160,
      referenceCode: 'TRF-1',
      idempotencyKey: 'k3',
      description: 'تحويل داخلي',
      createdBy: 'u1',
      createdAt: '2026-11-16T09:30:00.000Z',
    },
    {
      id: 't4',
      walletId: 'u2',
      ownerId: 'u2',
      type: 'transfer_in' as const,
      amount: 40,
      balanceBefore: 0,
      balanceAfter: 40,
      referenceCode: 'TRF-1',
      idempotencyKey: 'k3_in',
      description: 'تحويل داخلي وارد',
      createdBy: 'u1',
      createdAt: '2026-11-16T09:30:00.000Z',
    },
  ];
  const accSummary = buildFilteredAccountingSummary(
    sampleOrders,
    extraTxs,
    [],
    [],
    [],
    { dateFrom: '2026-11-01', dateTo: '2026-11-30' },
    refNow,
  );
  assert(accSummary.completedOrdersCount === 1, `Expected 1 completed in Nov, got ${accSummary.completedOrdersCount}`);
  assert(accSummary.cancelledOrdersCount === 1, `Expected 1 cancelled in Nov, got ${accSummary.cancelledOrdersCount}`);
  assert(accSummary.totalDeposits === 200, `Expected 200 deposits, got ${accSummary.totalDeposits}`);
  assert(accSummary.totalInternalTransfers === 40, `Expected 40 transfers (no double count), got ${accSummary.totalInternalTransfers}`);
  assert(accSummary.netProfit === 57, `Expected 57 netProfit in Nov, got ${accSummary.netProfit}`);

  // 21. Granular admin accounting & diagnostics RBAC defaults
  assert(hasPermission('admin', 'admin.accounting.view') === true, 'Admin must have accounting view');
  assert(hasPermission('admin', 'admin.reports.export') === true, 'Admin must have reports export');
  assert(hasPermission('admin', 'admin.diagnostics.view') === true, 'Admin must have diagnostics view');
  assert(hasPermission('citizen', 'admin.accounting.view') === false, 'Citizen must NOT have accounting view');
  assert(hasPermission('captain', 'admin.reports.export') === false, 'Captain must NOT have reports export');

  // 22. Automatic citizen operational permissions (no manual approval required)
  const citizenProfile = {
    uid: 'cit_1',
    role: 'citizen' as const,
    status: 'active' as const,
    isBanned: false,
    captainApproved: false,
  };
  for (const key of [
    'citizen.orders.create',
    'citizen.orders.view',
    'citizen.orders.track',
    'citizen.orders.cancel',
    'citizen.chat.use',
    'citizen.assistant.use',
    'citizen.wallet.view',
    'wallet.topup.submit',
    'wallet.transfer.send',
  ] as const) {
    assert(
      getRoleOperationalCheck(citizenProfile, key, { isSignedIn: true }).allowed === true,
      `Active citizen must automatically have ${key}`,
    );
  }
  assert(
    getRoleOperationalCheck(citizenProfile, 'captain.orders.accept', { isSignedIn: true }).code === 'captain_not_approved',
    'Unapproved citizen must be blocked from captain accept with clear code',
  );
  assert(
    hasPermission('citizen', 'captain.orders.accept') === false,
    'Citizen must NOT have captain.orders.accept by default',
  );

  // 23. Approved captain automatic permissions (including legacy role='citizen' with captainApproved=true)
  const legacyApprovedCaptain = {
    uid: 'cap_1',
    role: 'citizen' as const,
    status: 'active' as const,
    isBanned: false,
    captainApproved: true,
  };
  assert(resolveEffectiveRole(legacyApprovedCaptain) === 'captain', 'Approved captain must resolve to captain role');
  assert(
    getRoleOperationalCheck(legacyApprovedCaptain, 'captain.orders.accept', {
      isSignedIn: true,
      orderStatus: 'offered',
      offeredCaptainIds: ['cap_1'],
      offerCaptainId: 'cap_1',
    }).allowed === true,
    'Approved captain must accept offered order automatically',
  );
  assert(
    getRoleOperationalCheck(legacyApprovedCaptain, 'captain.orders.accept', {
      isSignedIn: true,
      orderStatus: 'offered',
      offeredCaptainIds: ['cap_other'],
    }).code === 'order_not_assigned',
    'Captain must NOT accept an order offered to another captain',
  );
  assert(
    getRoleOperationalCheck(legacyApprovedCaptain, 'captain.orders.accept', {
      isSignedIn: true,
      orderStatus: 'accepted',
      orderCaptainId: 'cap_other',
    }).code === 'order_already_taken',
    'Captain must NOT hijack an order already taken by another captain',
  );
  assert(
    getRoleOperationalCheck(legacyApprovedCaptain, 'captain.orders.accept', {
      isSignedIn: true,
      orderStatus: 'delivered',
      offeredCaptainIds: ['cap_1'],
      offerCaptainId: 'cap_1',
    }).code === 'invalid_status',
    'Captain must NOT accept an order whose status changed',
  );

  // 24. Suspended / banned / signed-out explicit Arabic errors
  const bannedCheck = getRoleOperationalCheck(
    { ...citizenProfile, isBanned: true, banReason: 'مخالفة السياسة' },
    'citizen.orders.create',
    { isSignedIn: true },
  );
  assert(!bannedCheck.allowed && bannedCheck.code === 'banned' && Boolean(bannedCheck.reasonAr?.includes('محظور')), 'Banned check must give clear Arabic reason');

  const suspendedCheck = getRoleOperationalCheck(
    { ...legacyApprovedCaptain, status: 'suspended' as const },
    'captain.orders.accept',
    { isSignedIn: true, offerCaptainId: 'cap_1', orderStatus: 'offered' },
  );
  assert(!suspendedCheck.allowed && suspendedCheck.code === 'suspended' && Boolean(suspendedCheck.reasonAr?.includes('موقوف')), 'Suspended captain check must give clear Arabic reason');

  const signedOutCheck = getRoleOperationalCheck(null, 'citizen.orders.create', { isSignedIn: false });
  assert(!signedOutCheck.allowed && signedOutCheck.code === 'unauthenticated' && Boolean(signedOutCheck.reasonAr?.includes('الجلسة')), 'Signed-out check must mention session expiry');

  // 25. Cross-captain & cross-merchant modification isolation
  assert(
    getRoleOperationalCheck(legacyApprovedCaptain, 'captain.orders.update_status', {
      isSignedIn: true,
      orderCaptainId: 'cap_other',
    }).code === 'order_not_assigned',
    'Captain must NOT modify another captain order',
  );
  assert(
    getRoleOperationalCheck(
      { uid: 'mer_1', role: 'merchant' as const, status: 'active' as const, isBanned: false, captainApproved: false },
      'merchant.orders.accept',
      { isSignedIn: true, merchantOwnerId: 'mer_other' },
    ).code === 'merchant_not_owner',
    'Merchant must NOT modify another merchant order',
  );

  // 26. Daily profit report (14-day buckets & todayProfit)
  const daily = buildDailyProfitReport(sampleOrders, sampleTxs, 14, refNow);
  assert(daily.days.length === 14, `Expected 14 daily buckets, got ${daily.days.length}`);
  assert(daily.totalOrders === 1, `Expected 1 completed order in 14d window, got ${daily.totalOrders}`);
  assert(daily.totalNetProfit === 57, `Expected 57 net profit in 14d window, got ${daily.totalNetProfit}`);
  assert(daily.todayProfit === 0, `Expected 0 profit on 2026-11-18, got ${daily.todayProfit}`);

  // 27. Monthly profit report (12 months for 2026)
  const monthly = buildMonthlyProfitReport(sampleOrders, sampleTxs, 2026);
  assert(monthly.year === 2026 && monthly.months.length === 12, 'Monthly report must contain 12 months');
  assert(monthly.totalOrders === 2, `Expected 2 completed orders in 2026, got ${monthly.totalOrders}`);
  assert(monthly.totalNetProfit === 77, `Expected 77 net profit in 2026 (H1:20 + H2:57), got ${monthly.totalNetProfit}`);

  // 28. Annual profit report (multi-year aggregation)
  const annual = buildAnnualProfitReport(sampleOrders, sampleTxs, 3, refNow);
  assert(annual.length === 3, `Expected 3 annual buckets, got ${annual.length}`);
  assert(annual[2].year === 2026 && annual[2].netProfit === 77, `Expected 2026 annual profit 77, got ${annual[2].netProfit}`);
  assert(annual[0].netProfit === 0 && annual[1].netProfit === 0, 'Prior empty years must be 0');

  // 29. totalRefunds tracked separately and NOT counted as netProfit
  const txsWithRefund = [
    ...extraTxs,
    {
      id: 't_ref',
      walletId: 'u1',
      ownerId: 'u1',
      type: 'refund' as const,
      amount: 35,
      balanceBefore: 160,
      balanceAfter: 195,
      referenceCode: 'REF-1',
      idempotencyKey: 'k_ref',
      description: 'استرداد طلب ملغى مجاناً',
      createdBy: 'u1',
      createdAt: '2026-11-16T10:15:00.000Z',
    },
  ];
  const accWithRefund = buildFilteredAccountingSummary(
    sampleOrders,
    txsWithRefund,
    [],
    [],
    [],
    { dateFrom: '2026-11-01', dateTo: '2026-11-30' },
    refNow,
  );
  assert(accWithRefund.totalRefunds === 35, `Expected 35 totalRefunds, got ${accWithRefund.totalRefunds}`);
  assert(accWithRefund.netProfit === 57, `Refund must NOT inflate netProfit (expected 57, got ${accWithRefund.netProfit})`);

  // 30. HMAC-SHA256 webhook signature verification (timing-safe)
  const hookSecret = 'test-webhook-secret-mersal';
  const hookBody = JSON.stringify({ event: 'deposit.succeeded', amount: 100, currency: 'ILS' });
  const validHex = crypto.createHmac('sha256', hookSecret).update(hookBody, 'utf8').digest('hex');
  assert(verifyWebhookHmacSignature(hookBody, validHex, hookSecret) === true, 'Valid raw hex HMAC must pass');
  assert(verifyWebhookHmacSignature(hookBody, `sha256=${validHex}`, hookSecret) === true, 'Valid sha256= prefixed HMAC must pass');
  assert(verifyWebhookHmacSignature(hookBody + ' ', validHex, hookSecret) === false, 'Tampered body must fail HMAC check');
  assert(verifyWebhookHmacSignature(hookBody, validHex, 'wrong-secret') === false, 'Wrong secret must fail HMAC check');
  assert(verifyWebhookHmacSignature(hookBody, '', hookSecret) === false, 'Empty signature must fail HMAC check');

  console.log('ALL MERSAL CORE, SETTLEMENT, TWEETSMS, V12-V16/V4, PROFIT, ACCOUNTING, HMAC & AUTO-RBAC TESTS PASSED (30/30)');
}

runAsyncChecks().catch((err) => {
  console.error(err);
  process.exit(1);
});
