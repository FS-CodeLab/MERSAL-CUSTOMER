import { supabase } from '../lib/supabase';

export type PortalRole = 'citizen' | 'captain' | 'merchant' | 'admin';
export type PortalProfile = {
  id: string; full_name: string; phone: string; role: PortalRole; status: string;
  is_banned: boolean; captain_approved: boolean; captain_available: boolean;
};

function fail<T>(error: { message: string } | null, data: T): T {
  if (error) throw new Error(error.message);
  return data;
}

export async function getCurrentPortalProfile(): Promise<PortalProfile | null> {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!user) return null;
  const { data, error } = await supabase.from('profiles')
    .select('id,full_name,phone,role,status,is_banned,captain_approved,captain_available')
    .eq('id', user.id).maybeSingle();
  return fail(error, data as PortalProfile | null);
}

export async function getCurrentWallet() {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!user) return null;
  const { data, error } = await supabase.from('wallets')
    .select('id,owner_id,wallet_type,balance,total_credited,total_debited,currency,updated_at')
    .eq('owner_id', user.id).maybeSingle();
  return fail(error, data);
}

export async function getPortalOrders(role: Exclude<PortalRole, 'admin'>, limit = 80) {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!user) throw new Error('يجب تسجيل الدخول أولاً.');
  const ownerColumn = role === 'citizen' ? 'citizen_id' : role === 'captain' ? 'captain_id' : 'merchant_id';
  let query = supabase.from('orders').select('*,order_items(id,product_name,unit_price,quantity,line_total)').order('created_at', { ascending: false }).limit(limit);
  if (role === 'merchant') {
    const { data: merchant, error } = await supabase.from('merchants').select('id').eq('owner_id', user.id).maybeSingle();
    if (error) throw error;
    if (!merchant) return [];
    query = query.eq(ownerColumn, merchant.id);
  } else query = query.eq(ownerColumn, user.id);
  const { data, error } = await query;
  return fail(error, data ?? []);
}

export async function getOwnedMerchant() {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!user) throw new Error('يجب تسجيل الدخول أولاً.');
  const { data, error } = await supabase.from('merchants').select('*').eq('owner_id', user.id).order('updated_at', { ascending: false }).limit(1).maybeSingle();
  return fail(error, data);
}

export async function saveMerchantProduct(input: {
  id?: string; merchantId: string; name: string; category: string; price: number;
  description?: string; imageUrl?: string; isAvailable?: boolean;
}) {
  if (!input.name.trim() || !Number.isFinite(input.price) || input.price < 0) {
    throw new Error('تحقق من اسم المنتج والسعر.');
  }
  const payload = {
    merchant_id: input.merchantId, name: input.name.trim(), category: input.category.trim(),
    price: input.price, description: input.description?.trim() || null,
    image_url: input.imageUrl || null, is_available: input.isAvailable ?? true,
  };
  const request = input.id
    ? supabase.from('merchant_products').update(payload).eq('id', input.id).eq('merchant_id', input.merchantId)
    : supabase.from('merchant_products').insert(payload);
  const { data, error } = await request.select('*').single();
  return fail(error, data);
}

export async function setCaptainAvailability(available: boolean) {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!user) throw new Error('يجب تسجيل الدخول أولاً.');
  const { data, error } = await supabase.from('profiles').update({ captain_available: available })
    .eq('id', user.id).eq('captain_approved', true)
    .select('captain_available').maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('الحساب غير معتمد ككابتن أو لا تملك صلاحية التعديل.');
  return data.captain_available as boolean;
}

export async function submitCaptainApplication(input: {
  fullName: string; phone: string; vehicleType: string; plateNumber?: string; zoneIds: string[];
}) {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!user) throw new Error('يجب تسجيل الدخول أولاً.');
  const { data, error } = await supabase.from('captain_applications').insert({
    user_id: user.id, full_name: input.fullName.trim(), phone: input.phone.trim(),
    vehicle_type: input.vehicleType, plate_number: input.plateNumber?.trim() || null,
    requested_zone_ids: input.zoneIds, status: 'pending',
  }).select('*').single();
  return fail(error, data);
}

export async function submitMerchantApplication(input: {
  businessName: string; businessType: 'restaurant' | 'store' | 'service'; phone: string;
  zoneId: string; address: string; description?: string;
}) {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!user) throw new Error('يجب تسجيل الدخول أولاً.');
  const { data, error } = await supabase.from('merchant_applications').insert({
    user_id: user.id, business_name: input.businessName.trim(), business_type: input.businessType,
    phone: input.phone.trim(), zone_id: input.zoneId, address: input.address.trim(),
    description: input.description?.trim() || null, status: 'pending',
  }).select('*').single();
  return fail(error, data);
}

export function subscribeToOwnNotifications(userId: string, onChange: (items: any[]) => void) {
  let active = true;
  const load = async () => {
    const { data, error } = await supabase.from('user_notifications').select('*')
      .eq('user_id', userId).order('created_at', { ascending: false }).limit(50);
    if (!error && active) onChange(data ?? []);
  };
  void load();
  const channel = supabase.channel(`portal-notifications-${userId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'user_notifications', filter: `user_id=eq.${userId}` }, () => void load())
    .subscribe();
  return () => { active = false; void supabase.removeChannel(channel); };
}

export function subscribeToOwnWallet(userId: string, onChange: (wallet: any | null) => void, walletType?: string) {
  let active = true;
  const load = async () => {
    let query = supabase.from('wallets').select('*').eq('owner_id', userId).order('updated_at', { ascending: false }).limit(1);
    if (walletType) query = query.eq('wallet_type', walletType);
    const { data, error } = await query.maybeSingle();
    if (!error && active) onChange(data);
  };
  void load();
  const channel = supabase.channel(`portal-wallet-${userId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'wallets', filter: `owner_id=eq.${userId}` }, () => void load())
    .subscribe();
  return () => { active = false; void supabase.removeChannel(channel); };
}

export async function createCitizenOrder(input: {
  zoneId: string; orderType: 'parcel' | 'food' | 'grocery' | 'pharmacy' | 'documents';
  pickupAddress: string; dropoffAddress: string; distanceKm: number; description?: string;
  paymentMethod: 'cash' | 'wallet' | 'jawwal_pay' | 'palpay' | 'bank_transfer';
}) {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!user) throw new Error('يجب تسجيل الدخول أولاً.');
  if (!input.zoneId || !input.pickupAddress.trim() || !input.dropoffAddress.trim()) throw new Error('يرجى تحديد المنطقة وعنوان الاستلام والتسليم.');
  if (!Number.isFinite(input.distanceKm) || input.distanceKm <= 0 || input.distanceKm > 100) throw new Error('المسافة غير صالحة.');
  const { data, error } = await supabase.from('orders').insert({
    order_code: '', citizen_id: user.id, zone_id: input.zoneId, order_type: input.orderType,
    pickup_address: input.pickupAddress.trim(), dropoff_address: input.dropoffAddress.trim(),
    distance_km: input.distanceKm, description: input.description?.trim() || null,
    payment_method: input.paymentMethod,
  }).select('*').single();
  return fail(error, data);
}

export async function getMyCaptainDispatchOffers(limit = 40) {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!user) throw new Error('يجب تسجيل الدخول أولاً.');
  const { data: offers, error } = await supabase.from('dispatch_offers').select('id,order_id,dispatch_mode,status,expires_at,created_at')
    .eq('captain_id', user.id).eq('status', 'pending').order('created_at', { ascending: false }).limit(limit);
  if (error) throw error;
  const ids = (offers || []).map(row => row.order_id);
  if (!ids.length) return [];
  const { data: orders, error: ordersError } = await supabase.from('orders').select('*,order_items(id,product_name,unit_price,quantity,line_total)').in('id', ids);
  if (ordersError) throw ordersError;
  const byId = new Map((orders || []).map(row => [row.id, row]));
  return (offers || []).map(offer => ({ ...offer, orders: byId.get(offer.order_id) || null }));
}

export async function acceptCaptainDispatchOffer(orderId: string) {
  const { data, error } = await supabase.rpc('accept_order', { p_order_id: orderId });
  return fail(error, data);
}

export async function cancelCitizenOrder(orderId: string, reason?: string) {
  const { data, error } = await supabase.rpc('cancel_own_order', { p_order_id: orderId, p_reason: reason || 'إلغاء من المواطن' });
  return fail(error, data);
}

export async function createManualTopupRequest(input: { amount: number; paymentMethod: string; referenceNumber: string; receiptUrl?: string; walletId?: string }) {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!user) throw new Error('يجب تسجيل الدخول أولاً.');
  if (!Number.isFinite(input.amount) || input.amount <= 0) throw new Error('مبلغ الشحن غير صالح.');
  if (!input.referenceNumber.trim()) throw new Error('أدخل الرقم المرجعي لإيصال الدفع.');
  const { data, error } = await supabase.from('topup_requests').insert({
    user_id: user.id, wallet_id: input.walletId || null, amount: input.amount,
    payment_method: input.paymentMethod, reference_number: input.referenceNumber.trim(),
    receipt_url: input.receiptUrl || null, status: 'pending', reviewed_by: null,
  }).select('*').single();
  return fail(error, data);
}

export async function createWithdrawalRequest(input: { amount: number; payoutMethod: string; accountDetails: string; walletId?: string }) {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!user) throw new Error('يجب تسجيل الدخول أولاً.');
  if (!Number.isFinite(input.amount) || input.amount <= 0) throw new Error('مبلغ السحب غير صالح.');
  if (!input.accountDetails.trim()) throw new Error('أدخل بيانات محفظة الاستلام.');
  const { data, error } = await supabase.from('withdrawal_requests').insert({
    user_id: user.id, wallet_id: input.walletId || null, amount: input.amount,
    payout_method: input.payoutMethod, account_details: input.accountDetails.trim(),
    status: 'pending', reviewed_by: null,
  }).select('*').single();
  return fail(error, data);
}


export async function advanceCaptainOrderStatus(orderId: string, nextStatus: 'picked_up' | 'on_the_way' | 'delivered', note?: string) {
  const { data, error } = await supabase.rpc('advance_captain_order_status', {
    p_order_id: orderId, p_next_status: nextStatus, p_note: note || null,
  });
  return fail(error, data);
}

export async function getApprovedRestaurants() {
  const { data, error } = await supabase.from('merchants')
    .select('id,name,phone,zone_id,address,description')
    .eq('business_type', 'restaurant').eq('is_active', true).eq('is_approved', true)
    .order('name', { ascending: true });
  return fail(error, data ?? []);
}

export async function getRestaurantMenu(merchantId: string) {
  const { data, error } = await supabase.from('merchant_products')
    .select('id,name,category,price,description,image_url')
    .eq('merchant_id', merchantId).eq('is_available', true).order('category').order('name');
  return fail(error, data ?? []);
}

export async function createRestaurantOrder(input: {
  merchantId: string; zoneId: string; dropoffAddress: string; distanceKm: number;
  items: Array<{ product_id: string; quantity: number }>; note?: string; paymentMethod?: 'cash' | 'wallet';
}) {
  if (!input.merchantId || !input.zoneId || input.items.length === 0) throw new Error('اختر المطعم وأضف المنتجات أولاً.');
  if (!input.dropoffAddress.trim() || !Number.isFinite(input.distanceKm) || input.distanceKm <= 0) throw new Error('تحقق من عنوان التوصيل والمسافة.');
  const { data, error } = await supabase.rpc('create_restaurant_order', {
    p_merchant_id: input.merchantId,
    p_zone_id: input.zoneId,
    p_dropoff_address: input.dropoffAddress.trim(),
    p_distance_km: input.distanceKm,
    p_items: input.items,
    p_note: input.note?.trim() || null,
    p_payment_method: input.paymentMethod || 'cash',
  });
  return fail(error, data);
}

export async function acceptRestaurantOrder(orderId: string) {
  const { data, error } = await supabase.rpc('accept_restaurant_order', { p_order_id: orderId });
  return fail(error, data);
}
