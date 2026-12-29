export type UserRoleType = 'citizen' | 'captain' | 'merchant' | 'admin';

export type AccountStatus = 'active' | 'pending' | 'suspended' | 'rejected';

export type OnboardingStatus =
  | 'new'
  | 'pending'
  | 'pending_review'
  | 'documents_required'
  | 'pending_registration_fee'
  | 'approved'
  | 'active'
  | 'suspended'
  | 'rejected';

export type WithdrawalStatus =
  | 'pending'
  | 'requested'
  | 'under_review'
  | 'approved'
  | 'processing'
  | 'completed'
  | 'rejected'
  | 'cancelled';

export type OrderType =
  | 'parcel'
  | 'food'
  | 'grocery'
  | 'pharmacy'
  | 'documents'
  | 'merchant_dispatch';

export type PaymentMethod =
  | 'cash'
  | 'wallet'
  | 'jawwal_pay'
  | 'palpay'
  | 'bank_transfer';

export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';

export type OrderStatus =
  | 'pending'
  | 'searching_captain'
  | 'offered'
  | 'accepted'
  | 'picked_up'
  | 'on_the_way'
  | 'delivered'
  | 'completed'
  | 'cancelled'
  | 'disputed';

export type MerchantPrepStatus = 'pending' | 'accepted' | 'preparing' | 'ready' | 'rejected';

export type DispatchMode =
  | 'all_available'
  | 'limited_count'
  | 'progressive'
  | 'zone_only'
  | 'manual'
  | 'smart'
  | 'unassigned';

export type VerificationStatus = 'verified' | 'unverified' | 'pending_verification';

export type AdminStaffRole =
  | 'super_admin'
  | 'admin'
  | 'finance_admin'
  | 'operations_admin'
  | 'registration_reviewer'
  | 'customer_support'
  | 'viewer';

export type WalletTxType =
  | 'topup'
  | 'withdrawal'
  | 'transfer_in'
  | 'transfer_out'
  | 'order_earning'
  | 'company_commission'
  | 'merchant_payout'
  | 'order_payment'
  | 'registration_fee'
  | 'vest_deposit'
  | 'vest_refund'
  | 'refund'
  | 'reserve'
  | 'release'
  | 'fee'
  | 'reversal';

export interface Profile {
  uid: string;
  fullName: string;
  email: string;
  phone: string;
  role: UserRoleType;
  staffRole?: AdminStaffRole;
  status: AccountStatus;
  isBanned: boolean;
  banReason?: string;
  banExpiresAt?: string;
  phoneVerified?: boolean;
  verificationStatus?: VerificationStatus;
  verificationMethod?: 'otp_sms' | 'fallback_unverified' | 'google' | 'admin';
  zoneId?: string;
  zoneName?: string;
  captainApproved: boolean;
  captainAvailable: boolean;
  allowedZoneIds?: string[];
  merchantId?: string;
  avatarUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DeliveryZone {
  id: string;
  nameAr: string;
  nameEn?: string;
  baseFee: number;
  includedKm: number;
  extraKmRate: number;
  isActive: boolean;
  notes?: string;
  updatedAt: string;
}

export interface PlatformSettings {
  platformName: string;
  tagline?: string;
  minDeliveryFee: number;
  includedKm: number;
  extraKmRate: number;
  companySharePct: number;
  captainSharePct: number;
  merchantCommissionPct?: number;
  captainRegistrationFee?: number;
  merchantRegistrationFee?: number;
  minWithdrawalAmount?: number;
  maxWithdrawalAmount?: number;
  transferFeeAmount?: number;
  withdrawalFeeAmount?: number;
  transfersEnabled?: boolean;
  topupsEnabled?: boolean;
  payoutsPaused?: boolean;
  cashEnabled: boolean;
  jawwalPayEnabled?: boolean;
  palPayEnabled?: boolean;
  bankTransferEnabled?: boolean;
  maintenanceMode: boolean;
  registrationOpen: boolean;
  smartRegistrationFallbackEnabled?: boolean;
  allowUnverifiedOrders?: boolean;
  dispatchDefaultMode?: Exclude<DispatchMode, 'unassigned'>;
  dispatchAcceptTimeoutSec?: number;
  dispatchBatchDelaySec?: number;
  dispatchMaxRounds?: number;
  dispatchMaxCaptains?: number;
  companyLegalName?: string;
  officialWebsite?: string;
  officialAddress?: string;
  socialLinks?: string;
  supportPhone?: string;
  supportEmail?: string;
  supportWhatsapp?: string;
  supportWorkingHours?: string;
  supportContactName?: string;
  supportWelcomeMsg?: string;
  showSupportContact?: boolean;
  directCallEnabled?: boolean;
  whatsappEnabled?: boolean;
  autoPayoutDailyEnabled?: boolean;
  instantPayoutEnabled?: boolean;
  weeklyPayoutEnabled?: boolean;
  thresholdPayoutEnabled?: boolean;
  minAutoPayoutAmount?: number;
  // V4 Service reception gate & Delivery OTP policy
  serviceStatus?: 'open' | 'paused' | 'closed';
  serviceClosedReason?: string;
  serviceExpectedReopenAt?: string;
  serviceHoursNote?: string;
  restaurantsOrdersEnabled?: boolean;
  deliveryOtpPolicy?: 'disabled' | 'optional' | 'required_specific' | 'required_all';
  updatedAt: string;
}

export interface BlockedPhone {
  phone: string;
  reason: string;
  isPermanent: boolean;
  expiresAt?: string;
  blockedBy: string;
  createdAt: string;
}

export interface Order {
  id: string;
  orderCode: string;
  citizenId: string;
  citizenName: string;
  citizenPhone?: string;
  captainId?: string;
  captainName?: string;
  captainPhone?: string;
  merchantId?: string;
  merchantName?: string;
  merchantPrepStatus?: MerchantPrepStatus;
  merchantRejectReason?: string;
  zoneId: string;
  zoneName: string;
  orderType: OrderType;
  pickupAddress: string;
  dropoffAddress: string;
  pickupLat?: number;
  pickupLng?: number;
  dropoffLat?: number;
  dropoffLng?: number;
  distanceKm: number;
  description?: string;
  imageUrl?: string;
  baseFee?: number;
  extraDistanceFee?: number;
  discountAmount?: number;
  couponCode?: string;
  productsSubtotal?: number;
  deliveryFee?: number;
  merchantCommissionPct?: number;
  companyFromMerchant?: number;
  merchantNet?: number;
  captainSharePct?: number;
  companyFromDelivery?: number;
  totalPrice: number;
  companyShare: number;
  captainShare: number;
  merchantShare?: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  status: OrderStatus;
  settlementStatus?: 'pending' | 'settled' | 'reversed';
  dispatchMode?: DispatchMode;
  dispatchRound?: number;
  dispatchExpiresAt?: string;
  offeredCaptainIds?: string[];
  rejectedCaptainIds?: string[];
  cancelReason?: string;
  proofOfDeliveryNote?: string;
  // V4 Live tracking, contact center & optional Delivery OTP
  deliveryOtpRequired?: boolean;
  deliveryOtpVerified?: boolean;
  deliveryConfirmationMethod?: 'otp' | 'direct' | 'failed';
  contactStatus?: 'not_called' | 'called' | 'answered' | 'no_answer' | 'busy' | 'switched_off' | 'escalated';
  lastContactAt?: string;
  contactAttemptsCount?: number;
  settled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface OrderStatusHistory {
  orderId: string;
  fromStatus: string;
  toStatus: string;
  changedBy: string;
  changedByName: string;
  note?: string;
  createdAt: string;
}

export interface DispatchOffer {
  id: string;
  orderId: string;
  orderCode: string;
  zoneId: string;
  zoneName?: string;
  captainId: string;
  captainName?: string;
  pickupAddress: string;
  dropoffAddress: string;
  totalPrice: number;
  captainShare: number;
  dispatchMode?: string;
  status: 'pending' | 'accepted' | 'rejected' | 'expired' | 'superseded';
  expiresAt?: string;
  createdAt: string;
  respondedAt?: string;
}

export interface Wallet {
  id: string;
  ownerId: string;
  ownerName: string;
  ownerPhone?: string;
  walletType: 'citizen' | 'captain' | 'merchant' | 'company';
  balance: number;
  pendingBalance?: number;
  reservedBalance?: number;
  totalCredited: number;
  totalDebited: number;
  isSuspended?: boolean;
  suspendReason?: string;
  currency: string;
  updatedAt: string;
}

export interface WalletTransaction {
  id: string;
  walletId: string;
  ownerId: string;
  walletType?: string;
  type: WalletTxType;
  entrySide?: 'debit' | 'credit';
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  referenceCode: string;
  idempotencyKey: string;
  pairId?: string;
  reversalOfTxId?: string;
  counterpartyName?: string;
  orderId?: string;
  relatedTxId?: string;
  description: string;
  createdBy: string;
  createdAt: string;
}

export interface TopupRequest {
  id: string;
  userId: string;
  walletId?: string;
  userName: string;
  userPhone?: string;
  amount: number;
  paymentMethod: 'jawwal_pay' | 'palpay' | 'bank_transfer' | 'cash';
  referenceNumber: string;
  receiptNote?: string;
  receiptImageUrl?: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewedBy?: string;
  reviewNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface WithdrawalRequest {
  id: string;
  userId: string;
  walletId?: string;
  userName: string;
  userPhone?: string;
  amount: number;
  feeAmount?: number;
  payoutMethod: 'jawwal_pay' | 'palpay' | 'bank_transfer' | 'cash';
  accountDetails: string;
  payoutReference?: string;
  reservedFromBalance?: boolean;
  status: WithdrawalStatus;
  reviewedBy?: string;
  reviewNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface OrderSettlement {
  orderId: string;
  orderCode: string;
  totalPrice: number;
  companyShare: number;
  captainShare: number;
  merchantShare?: number;
  captainId?: string;
  merchantId?: string;
  status: 'settled' | 'reversed';
  reversed: boolean;
  reversedBy?: string;
  reversalReason?: string;
  createdAt: string;
  reversedAt?: string;
}

export interface PaymentTransaction {
  id: string;
  orderId?: string;
  userId: string;
  provider: 'jawwal_pay' | 'palpay' | 'bank_transfer' | 'cash';
  amount: number;
  currency: string;
  status: PaymentStatus;
  providerRef?: string;
  idempotencyKey: string;
  mode?: string;
  note?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorEmail?: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt: string;
}

export interface UserNotification {
  id: string;
  userId: string;
  title: string;
  body: string;
  category: 'order' | 'wallet' | 'payment' | 'approval' | 'system' | 'security';
  isRead: boolean;
  link?: string;
  createdAt: string;
}

export interface CaptainApplication {
  id: string;
  userId: string;
  fullName: string;
  phone: string;
  nationalId?: string;
  dateOfBirth?: string;
  residenceAddress?: string;
  personalPhotoUrl?: string;
  vehicleType: string;
  plateNumber?: string;
  vehiclePhotoUrl?: string;
  drivingLicenseUrl?: string;
  vehicleLicenseUrl?: string;
  nationalIdLast4?: string;
  requestedZoneIds?: string[];
  payoutMethod?: string;
  payoutAccount?: string;
  payoutBeneficiary?: string;
  registrationFeeAmount?: number;
  registrationFeePaid?: boolean;
  registrationFeeRef?: string;
  vestDepositStatus?: 'unpaid' | 'paid' | 'refunded';
  vestReceived?: boolean;
  officeVisitStatus?: 'pending' | 'scheduled' | 'completed';
  officeVisitDueAt?: string;
  agreementVersion?: string;
  agreementAcceptedAt?: string;
  signatureDataUrl?: string;
  termsAccepted?: boolean;
  status: OnboardingStatus;
  reviewNote?: string;
  reviewedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MerchantApplication {
  id: string;
  userId: string;
  ownerFullName?: string;
  ownerEmail?: string;
  businessName: string;
  businessType: 'restaurant' | 'store' | 'service';
  phone: string;
  altPhone?: string;
  governorate?: string;
  zoneId: string;
  address: string;
  description?: string;
  logoUrl?: string;
  coverUrl?: string;
  licenseUrl?: string;
  ownerIdUrl?: string;
  workingHours?: string;
  workingDays?: string;
  deliveryZoneIds?: string[];
  minOrderAmount?: number;
  payoutMethod?: string;
  payoutAccount?: string;
  payoutBeneficiary?: string;
  registrationFeeAmount?: number;
  registrationFeePaid?: boolean;
  registrationFeeRef?: string;
  agreementVersion?: string;
  agreementAcceptedAt?: string;
  signatureDataUrl?: string;
  agreementAccepted?: boolean;
  status: OnboardingStatus;
  reviewNote?: string;
  reviewedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Merchant {
  id: string;
  ownerId: string;
  name: string;
  businessType: 'restaurant' | 'store' | 'service';
  phone: string;
  zoneId: string;
  zoneName?: string;
  address: string;
  description?: string;
  logoUrl?: string;
  coverUrl?: string;
  workingHours?: string;
  workingDays?: string;
  minOrderAmount?: number;
  commissionPct: number;
  isActive: boolean;
  isApproved: boolean;
  registrationFeePaid?: boolean;
  payoutMethod?: string;
  payoutAccount?: string;
  payoutBeneficiary?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MerchantProduct {
  id: string;
  merchantId: string;
  name: string;
  category: string;
  price: number;
  originalPrice?: number;
  description?: string;
  imageUrl?: string;
  prepTimeMin?: number;
  isAvailable: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface Coupon {
  id: string;
  code: string;
  discountType: 'fixed' | 'percent';
  discountValue: number;
  minOrderAmount: number;
  maxUses: number;
  usedCount: number;
  isActive: boolean;
  expiresAt?: string;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  userId: string;
  userName: string;
  userPhone?: string;
  role?: string;
  subject: string;
  message: string;
  category: 'order' | 'wallet' | 'captain' | 'merchant' | 'technical' | 'complaint';
  orderCode?: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  adminReply?: string;
  createdAt: string;
  updatedAt: string;
}

export type SupportConversationStatus = 'open' | 'waiting' | 'assigned' | 'resolved' | 'closed';

export type SupportConversationCategory =
  | 'order'
  | 'wallet'
  | 'refund'
  | 'captain'
  | 'merchant'
  | 'complaint'
  | 'technical'
  | 'general';

export interface SupportConversation {
  id: string;
  userId: string;
  userName: string;
  userPhone?: string;
  userRole: UserRoleType;
  category: SupportConversationCategory;
  subject: string;
  orderCode?: string;
  status: SupportConversationStatus;
  assignedAdminId?: string;
  assignedAdminName?: string;
  internalNote?: string;
  lastMessageText?: string;
  lastMessageAt: string;
  unreadByAdmin: number;
  unreadByUser: number;
  createdAt: string;
  updatedAt: string;
}

export interface SupportMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderRole: 'citizen' | 'captain' | 'merchant' | 'admin' | 'system';
  text: string;
  imageUrl?: string;
  orderCode?: string;
  isRead: boolean;
  createdAt: string;
}

export interface ManualPaymentMethod {
  id: string;
  name: string;
  beneficiaryName: string;
  accountNumber: string;
  providerOrBank: string;
  instructions: string;
  logoUrl?: string;
  isActive: boolean;
  sortOrder: number;
  minAmount: number;
  maxAmount: number;
  createdAt: string;
  updatedAt: string;
}

export type RefundStatus = 'pending' | 'approved' | 'completed' | 'rejected';

export interface RefundRequest {
  id: string;
  orderId: string;
  orderCode: string;
  citizenId: string;
  citizenName: string;
  amount: number;
  paymentMethod: PaymentMethod;
  reason: string;
  source: 'free_cancel' | 'merchant_reject' | 'admin_cancel' | 'dispute' | 'cancel_request';
  idempotencyKey: string;
  status: RefundStatus;
  reviewedBy?: string;
  reviewNote?: string;
  walletTxId?: string;
  createdAt: string;
  updatedAt: string;
}

export type CancellationRequestStatus = 'pending' | 'approved' | 'rejected';

export interface OrderCancellationRequest {
  id: string;
  orderId: string;
  orderCode: string;
  citizenId: string;
  citizenName: string;
  orderStatusAtRequest: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  amount: number;
  reason: string;
  status: CancellationRequestStatus;
  refundCreated?: boolean;
  reviewedBy?: string;
  reviewNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AgreementAcceptance {
  id: string;
  userId: string;
  userName: string;
  role: 'citizen' | 'captain' | 'merchant';
  agreementType: 'citizen_terms' | 'captain_agreement' | 'merchant_agreement';
  version: string;
  acceptedAt: string;
  method: 'checkbox' | 'electronic_signature';
  signatureDataUrl?: string;
}

export interface VestDepositRecord {
  id: string;
  captainUserId: string;
  captainName: string;
  amount: number;
  paymentMethod: string;
  referenceCode: string;
  paymentStatus: 'paid' | 'refunded';
  vestReceived: boolean;
  refundStatus: 'none' | 'refunded';
  handledBy: string;
  note?: string;
  paidAt: string;
  refundedAt?: string;
  updatedAt: string;
}

// ============================================================
// V12 – Centralized PWA Auto Update & Force Update System
// ============================================================
export type ReleaseTargetRole = 'all' | 'citizen' | 'captain' | 'merchant' | 'admin';
export type ReleaseStatus = 'draft' | 'published' | 'paused' | 'rolled_back';

export interface AppRelease {
  id: string;
  version: string;
  buildId: string;
  title: string;
  description: string;
  features: string[];
  fixes: string[];
  isForceUpdate: boolean;
  minAllowedVersion?: string;
  targetRoles: ReleaseTargetRole[];
  status: ReleaseStatus;
  effectiveAt?: string;
  releasedAt: string;
  publishedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AppUpdateInstallation {
  id: string;
  releaseId: string;
  version: string;
  userId?: string;
  userName?: string;
  userRole?: UserRoleType;
  previousVersion: string;
  status: 'notified' | 'installing' | 'installed' | 'failed' | 'deferred';
  errorMessage?: string;
  deviceInfo?: string;
  updatedAt: string;
}

// ============================================================
// V14 – Advanced Enterprise RBAC & Permission Center
// ============================================================
export type PermissionKey =
  | 'citizen.orders.create'
  | 'citizen.orders.view'
  | 'citizen.orders.track'
  | 'citizen.orders.cancel'
  | 'citizen.chat.use'
  | 'citizen.assistant.use'
  | 'citizen.wallet.view'
  | 'captain.orders.view'
  | 'captain.orders.accept'
  | 'captain.orders.reject'
  | 'captain.orders.update_status'
  | 'captain.orders.contact_customer'
  | 'captain.finance.view_wallet'
  | 'captain.finance.request_withdrawal'
  | 'captain.profile.edit'
  | 'merchant.orders.view'
  | 'merchant.orders.accept'
  | 'merchant.orders.reject'
  | 'merchant.products.create'
  | 'merchant.products.edit'
  | 'merchant.products.delete'
  | 'merchant.finance.view_wallet'
  | 'merchant.finance.request_withdrawal'
  | 'merchant.profile.edit'
  | 'wallet.topup.submit'
  | 'wallet.transfer.send'
  | 'admin.releases.manage'
  | 'admin.providers.manage'
  | 'admin.permissions.manage'
  | 'admin.identities.manage'
  | 'admin.accounting.view'
  | 'admin.reports.export'
  | 'admin.wallets.view'
  | 'admin.profits.view'
  | 'admin.diagnostics.view';

export interface PermissionRole {
  id: string;
  name: string;
  baseRole: UserRoleType;
  description?: string;
  permissions: Record<string, boolean>;
  createdAt: string;
  updatedAt: string;
}

export interface UserPermissionsDoc {
  uid: string;
  roleTemplateId?: string;
  overrides: Record<string, boolean>;
  updatedBy: string;
  updatedAt: string;
}

// ============================================================
// V15 – Dynamic Payment Providers, Jawwal Pay & Ref Registry
// ============================================================
export type ProviderType = 'payment' | 'payout' | 'sms' | 'maps' | 'notifications' | 'other';
export type ProviderStatus = 'active' | 'inactive' | 'sandbox' | 'awaiting_credentials' | 'error';

export interface PaymentProvider {
  id: string;
  name: string;
  code: string;
  type: ProviderType;
  mode: 'sandbox' | 'production';
  status: ProviderStatus;
  baseUrl?: string;
  webhookUrl?: string;
  merchantIdHint?: string;
  supportsDeposit: boolean;
  supportsPayout: boolean;
  supportsWebhook: boolean;
  supportsRefund: boolean;
  supportsBalanceCheck: boolean;
  notes?: string;
  lastHealthCheckAt?: string;
  lastHealthStatus?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentReferenceRecord {
  id: string;
  provider: string;
  normalizedRef: string;
  rawRef: string;
  status: 'pending' | 'approved' | 'rejected' | 'duplicate_blocked';
  userId: string;
  topupId?: string;
  amount: number;
  createdAt: string;
}

// ============================================================
// V16 – Unique Identity Locks & Registration Monitoring
// ============================================================
export interface RegistrationAttempt {
  id: string;
  role: 'citizen' | 'captain' | 'merchant';
  phoneMasked: string;
  result: 'success' | 'duplicate_phone' | 'duplicate_nid' | 'invalid_input' | 'blocked';
  reason?: string;
  createdAt: string;
}

// ============================================================
// V4 – Smart Contact Center, Ratings & Complaints
// ============================================================
export interface ContactAttempt {
  id: string;
  orderId: string;
  orderCode: string;
  captainId: string;
  captainName: string;
  citizenId: string;
  channel: 'call' | 'whatsapp' | 'template' | 'admin_escalation';
  outcome: 'called' | 'answered' | 'no_answer' | 'busy' | 'switched_off' | 'message_sent' | 'escalated';
  note?: string;
  createdAt: string;
}

export interface OrderRating {
  id: string;
  orderId: string;
  orderCode: string;
  citizenId: string;
  targetType: 'captain' | 'merchant';
  targetId: string;
  targetName: string;
  stars: number;
  comment?: string;
  createdAt: string;
}

export interface OrderComplaint {
  id: string;
  orderId: string;
  orderCode: string;
  citizenId: string;
  citizenName: string;
  category: 'delay' | 'missing_item' | 'behavior' | 'pricing' | 'damage' | 'other';
  description: string;
  photoUrl?: string;
  status: 'open' | 'under_review' | 'resolved' | 'closed';
  adminReply?: string;
  createdAt: string;
  updatedAt: string;
}

