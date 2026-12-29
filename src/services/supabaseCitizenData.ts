import { supabase } from '../lib/supabase';
import type { DeliveryZone, Merchant, MerchantProduct, Order } from '../types';

const asNumber = (value: unknown, fallback = 0) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

export function subscribeApprovedMerchants(onData: (items: Merchant[]) => void, onError?: (error: Error) => void) {
  let alive = true;
  const load = async () => {
    const { data, error } = await supabase.from('merchants').select('*').eq('is_approved', true).eq('is_active', true).order('created_at', { ascending: false }).limit(100);
    if (error) { if (alive) onError?.(error); return; }
    if (!alive) return;
    onData((data || []).map((r: any) => ({
      id: r.id, ownerId: r.owner_id, name: r.name, businessType: r.business_type,
      phone: r.phone, zoneId: r.zone_id, address: r.address, description: r.description || '',
      commissionPct: asNumber(r.commission_pct, 20), isActive: Boolean(r.is_active),
      isApproved: Boolean(r.is_approved), createdAt: r.created_at, updatedAt: r.updated_at,
    } as Merchant)));
  };
  void load();
  const channel = supabase.channel('citizen-approved-merchants').on('postgres_changes', { event: '*', schema: 'public', table: 'merchants' }, () => void load()).subscribe();
  return () => { alive = false; void supabase.removeChannel(channel); };
}

export function subscribeCitizenOrders(userId: string, onData: (items: Order[]) => void, onError?: (error: Error) => void) {
  let alive = true;
  const load = async () => {
    const { data, error } = await supabase.from('orders').select('*').eq('citizen_id', userId).order('created_at', { ascending: false }).limit(80);
    if (error) { if (alive) onError?.(error); return; }
    if (!alive) return;
    onData((data || []).map((r: any) => ({
      id: r.id, orderCode: r.order_code, citizenId: r.citizen_id, captainId: r.captain_id || undefined,
      merchantId: r.merchant_id || undefined, zoneId: r.zone_id, orderType: r.order_type,
      pickupAddress: r.pickup_address, dropoffAddress: r.dropoff_address, distanceKm: asNumber(r.distance_km),
      description: r.description || '', baseFee: asNumber(r.base_fee), extraDistanceFee: asNumber(r.extra_distance_fee),
      discountAmount: asNumber(r.discount_amount), totalPrice: asNumber(r.total_price),
      companyShare: asNumber(r.company_share), captainShare: asNumber(r.captain_share),
      merchantShare: asNumber(r.merchant_share), paymentMethod: r.payment_method, paymentStatus: r.payment_status,
      status: r.status, dispatchMode: r.dispatch_mode, cancelReason: r.cancel_reason || undefined,
      proofOfDeliveryNote: r.proof_of_delivery_note || undefined, settled: Boolean(r.settled),
      createdAt: r.created_at, updatedAt: r.updated_at,
    } as Order)));
  };
  void load();
  const channel = supabase.channel(`citizen-orders-${userId}`).on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: `citizen_id=eq.${userId}` }, () => void load()).subscribe();
  return () => { alive = false; void supabase.removeChannel(channel); };
}

export function subscribeCitizenUnreadChats(userId: string, onCount: (count: number) => void) {
  let alive = true;
  const load = async () => {
    const { data, error } = await supabase.from('support_conversations').select('unread_by_user').eq('user_id', userId).limit(30);
    if (!error && alive) onCount((data || []).reduce((sum, row: any) => sum + asNumber(row.unread_by_user), 0));
  };
  void load();
  const channel = supabase.channel(`citizen-chat-unread-${userId}`).on('postgres_changes', { event: '*', schema: 'public', table: 'support_conversations', filter: `user_id=eq.${userId}` }, () => void load()).subscribe();
  return () => { alive = false; void supabase.removeChannel(channel); };
}

export async function fetchMerchantProductsFromSupabase(merchantId: string): Promise<MerchantProduct[]> {
  const { data, error } = await supabase.from('merchant_products').select('*').eq('merchant_id', merchantId).eq('is_available', true).order('created_at', { ascending: false }).limit(100);
  if (error) throw error;
  return (data || []).map((r: any) => ({
    id: r.id, merchantId: r.merchant_id, name: r.name, category: r.category,
    price: asNumber(r.price), description: r.description || '', imageUrl: r.image_url || undefined,
    isAvailable: Boolean(r.is_available), createdAt: r.created_at, updatedAt: r.updated_at,
  } as MerchantProduct));
}

export function mapSupabaseZone(r: any): DeliveryZone {
  return { id: r.id, nameAr: r.name_ar, nameEn: r.name_en || undefined, baseFee: asNumber(r.base_fee, 7), includedKm: asNumber(r.included_km, 5), extraKmRate: asNumber(r.extra_km_rate, 1.5), isActive: Boolean(r.is_active), notes: r.notes || undefined, updatedAt: r.updated_at };
}
