-- MERSAL V14: restaurant acceptance -> captain dispatch -> delivery close.
-- Non-destructive: adds tables/functions/triggers and preserves existing rows.

ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_status_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_status_check
  CHECK (status IN ('pending','awaiting_merchant','searching_captain','offered','accepted','picked_up','on_the_way','delivered','completed','cancelled','disputed'));

CREATE TABLE IF NOT EXISTS public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  merchant_product_id uuid REFERENCES public.merchant_products(id),
  product_name text NOT NULL,
  unit_price numeric(12,2) NOT NULL CHECK (unit_price >= 0),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 99),
  line_total numeric(12,2) GENERATED ALWAYS AS (unit_price * quantity) STORED,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS order_items_participants_read ON public.order_items;
CREATE POLICY order_items_participants_read ON public.order_items FOR SELECT TO authenticated USING (
  public.is_admin(auth.uid()) OR EXISTS (
    SELECT 1 FROM public.orders o LEFT JOIN public.merchants m ON m.id=o.merchant_id
    WHERE o.id=order_items.order_id AND (o.citizen_id=auth.uid() OR o.captain_id=auth.uid() OR m.owner_id=auth.uid())
  )
);
REVOKE INSERT, UPDATE, DELETE ON public.order_items FROM anon, authenticated;
GRANT SELECT ON public.order_items TO authenticated;

CREATE OR REPLACE FUNCTION public.create_restaurant_order(
  p_merchant_id uuid, p_zone_id text, p_dropoff_address text, p_distance_km numeric,
  p_items jsonb, p_note text DEFAULT NULL, p_payment_method text DEFAULT 'cash'
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE
  v_uid uuid := auth.uid(); v_merchant public.merchants%rowtype; v_zone public.delivery_zones%rowtype;
  v_settings public.platform_settings%rowtype; v_order public.orders%rowtype;
  v_item jsonb; v_product public.merchant_products%rowtype; v_price public.delivery_prices%rowtype; v_subtotal numeric(12,2):=0;
  v_delivery numeric(12,2); v_total numeric(12,2); v_company numeric(12,2); v_captain numeric(12,2);
  v_qty integer; v_code text;
BEGIN
  IF v_uid IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=v_uid AND p.status='active' AND NOT p.is_banned) THEN RAISE EXCEPTION 'يجب تسجيل الدخول بحساب نشط.'; END IF;
  IF NOT public.has_role(v_uid,'citizen') THEN RAISE EXCEPTION 'إنشاء طلب المطعم متاح للمواطن فقط.'; END IF;
  SELECT * INTO v_merchant FROM public.merchants WHERE id=p_merchant_id AND is_active AND is_approved AND business_type='restaurant';
  IF NOT FOUND THEN RAISE EXCEPTION 'المطعم غير متاح حالياً.'; END IF;
  SELECT * INTO v_zone FROM public.delivery_zones WHERE id=p_zone_id AND is_active;
  IF NOT FOUND THEN RAISE EXCEPTION 'منطقة التوصيل غير متاحة.'; END IF;
  IF length(trim(coalesce(p_dropoff_address,''))) < 5 OR p_distance_km <= 0 OR p_distance_km > 100 THEN RAISE EXCEPTION 'تحقق من عنوان التسليم والمسافة.'; END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items)=0 THEN RAISE EXCEPTION 'أضف منتجاً واحداً على الأقل.'; END IF;
  IF p_payment_method <> 'cash' THEN RAISE EXCEPTION 'الدفع النقدي فقط متاح حالياً لطلبات المطاعم.'; END IF;
  SELECT * INTO v_settings FROM public.platform_settings WHERE id='global';
  IF NOT FOUND THEN v_settings.min_delivery_fee:=7; v_settings.included_km:=5; v_settings.extra_km_rate:=1.5; v_settings.company_share_pct:=20; END IF;
  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    SELECT * INTO v_product FROM public.merchant_products WHERE id=(v_item->>'product_id')::uuid AND merchant_id=v_merchant.id AND is_available;
    IF NOT FOUND THEN RAISE EXCEPTION 'أحد المنتجات لم يعد متاحاً في المطعم.'; END IF;
    v_qty := (v_item->>'quantity')::integer;
    IF v_qty < 1 OR v_qty > 99 THEN RAISE EXCEPTION 'كمية المنتج غير صالحة.'; END IF;
    v_subtotal := v_subtotal + v_product.price*v_qty;
  END LOOP;
  SELECT * INTO v_price FROM public.delivery_prices WHERE zone_id=v_zone.id AND order_type='food' AND is_active LIMIT 1;
  v_delivery := greatest(coalesce(v_price.base_fee,v_zone.base_fee,v_settings.min_delivery_fee),v_settings.min_delivery_fee)
    + greatest(0,p_distance_km-coalesce(v_zone.included_km,v_settings.included_km))*coalesce(v_price.extra_km_rate,v_zone.extra_km_rate,v_settings.extra_km_rate);
  v_company := round(v_delivery*coalesce(v_settings.company_share_pct,20)/100,2);
  v_captain := v_delivery-v_company; v_total:=v_subtotal+v_delivery;
  v_code := 'MRS-'||to_char(now(),'YYMMDD')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,7));
  INSERT INTO public.orders(order_code,citizen_id,merchant_id,zone_id,order_type,pickup_address,dropoff_address,distance_km,description,base_fee,extra_distance_fee,total_price,company_share,captain_share,merchant_share,payment_method,status)
  VALUES(v_code,v_uid,v_merchant.id,v_zone.id,'food',v_merchant.address,trim(p_dropoff_address),p_distance_km,left(coalesce(p_note,''),1000),v_zone.base_fee,greatest(0,v_delivery-v_zone.base_fee),v_total,v_company,v_captain,v_subtotal,p_payment_method,'awaiting_merchant') RETURNING * INTO v_order;
  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    SELECT * INTO v_product FROM public.merchant_products WHERE id=(v_item->>'product_id')::uuid AND merchant_id=v_merchant.id;
    v_qty := (v_item->>'quantity')::integer;
    INSERT INTO public.order_items(order_id,merchant_product_id,product_name,unit_price,quantity)
    VALUES(v_order.id,v_product.id,v_product.name,v_product.price,v_qty);
  END LOOP;
  INSERT INTO public.order_status_history(order_id,from_status,to_status,changed_by,note)
  VALUES(v_order.id,'pending','awaiting_merchant',v_uid,'تم إرسال طلب المطعم بانتظار قبول المطعم.');
  INSERT INTO public.audit_logs(actor_id,action,target_type,target_id,details)
  VALUES(v_uid,'restaurant_order_created','order',v_order.id::text,jsonb_build_object('merchant_id',v_merchant.id,'order_code',v_code,'total',v_total)::text);
  RETURN jsonb_build_object('ok',true,'order_id',v_order.id,'order_code',v_code,'status',v_order.status,'total_price',v_total);
END; $$;
REVOKE ALL ON FUNCTION public.create_restaurant_order(uuid,text,text,numeric,jsonb,text,text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.create_restaurant_order(uuid,text,text,numeric,jsonb,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.accept_restaurant_order(p_order_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_uid uuid:=auth.uid(); v_order public.orders%rowtype; v_merchant public.merchants%rowtype; v_count integer;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'يجب تسجيل الدخول أولاً.'; END IF;
  SELECT * INTO v_order FROM public.orders WHERE id=p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'الطلب غير موجود.'; END IF;
  SELECT * INTO v_merchant FROM public.merchants WHERE id=v_order.merchant_id;
  IF v_merchant.owner_id IS DISTINCT FROM v_uid OR v_merchant.is_active IS NOT TRUE OR v_merchant.is_approved IS NOT TRUE THEN RAISE EXCEPTION 'لا تملك صلاحية قبول هذا الطلب.'; END IF;
  IF v_order.status='searching_captain' THEN RETURN jsonb_build_object('ok',true,'idempotent',true,'status',v_order.status); END IF;
  IF v_order.status <> 'awaiting_merchant' THEN RAISE EXCEPTION 'لم يعد الطلب بانتظار قبول المطعم.'; END IF;
  INSERT INTO public.dispatch_offers(order_id,captain_id,dispatch_mode,status,expires_at)
  SELECT v_order.id,p.id,'zone_broadcast','pending',now()+interval '5 minutes'
  FROM public.profiles p
  WHERE p.captain_approved=true AND p.captain_available=true AND p.status='active' AND NOT p.is_banned
    AND EXISTS(SELECT 1 FROM public.user_roles ur WHERE ur.user_id=p.id AND ur.role='captain')
    AND EXISTS(SELECT 1 FROM public.captain_applications ca WHERE ca.user_id=p.id AND ca.status='approved' AND v_order.zone_id=ANY(coalesce(ca.requested_zone_ids,'{}'::text[])))
    AND NOT EXISTS(SELECT 1 FROM public.dispatch_offers d WHERE d.order_id=v_order.id AND d.captain_id=p.id AND d.status='pending');
  GET DIAGNOSTICS v_count=ROW_COUNT;
  UPDATE public.orders SET status=CASE WHEN v_count>0 THEN 'offered' ELSE 'searching_captain' END,updated_at=now() WHERE id=v_order.id;
  INSERT INTO public.order_status_history(order_id,from_status,to_status,changed_by,note)
  VALUES(v_order.id,'awaiting_merchant',CASE WHEN v_count>0 THEN 'offered' ELSE 'searching_captain' END,v_uid,
    CASE WHEN v_count>0 THEN 'قبل المطعم الطلب وتم إرسال عروض للكباتن المتاحين.' ELSE 'قبل المطعم الطلب؛ لا يوجد كابتن متاح حالياً.' END);
  INSERT INTO public.audit_logs(actor_id,action,target_type,target_id,details)
  VALUES(v_uid,'restaurant_order_accepted','order',v_order.id::text,'Merchant accepted order; captain offers created: '||v_count::text);
  RETURN jsonb_build_object('ok',true,'status',CASE WHEN v_count>0 THEN 'offered' ELSE 'searching_captain' END,'offers_created',v_count);
END; $$;
REVOKE ALL ON FUNCTION public.accept_restaurant_order(uuid) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.accept_restaurant_order(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.cancel_own_order(p_order_id uuid,p_reason text DEFAULT 'إلغاء من المواطن') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_uid uuid:=auth.uid(); v_order public.orders%rowtype; v_reason text:=left(trim(coalesce(p_reason,'إلغاء من المواطن')),500);
BEGIN
 IF v_uid IS NULL THEN RAISE EXCEPTION 'يجب تسجيل الدخول أولاً.'; END IF;
 SELECT * INTO v_order FROM public.orders WHERE id=p_order_id FOR UPDATE;
 IF NOT FOUND OR v_order.citizen_id IS DISTINCT FROM v_uid THEN RAISE EXCEPTION 'الطلب غير موجود أو لا تملكه.'; END IF;
 IF v_order.status NOT IN ('pending','awaiting_merchant','searching_captain','offered') THEN RAISE EXCEPTION 'لا يمكن إلغاء الطلب بعد بدء استلامه من الكابتن.'; END IF;
 UPDATE public.dispatch_offers SET status='superseded',responded_at=now() WHERE order_id=p_order_id AND status='pending';
 UPDATE public.orders SET status='cancelled',cancel_reason=v_reason,updated_at=now() WHERE id=p_order_id;
 INSERT INTO public.order_status_history(order_id,from_status,to_status,changed_by,note) VALUES(p_order_id,v_order.status,'cancelled',v_uid,v_reason);
 INSERT INTO public.audit_logs(actor_id,action,target_type,target_id,details) VALUES(v_uid,'citizen_order_cancelled','order',p_order_id::text,v_reason);
 RETURN jsonb_build_object('ok',true,'status','cancelled');
END; $$;
REVOKE ALL ON FUNCTION public.cancel_own_order(uuid,text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.cancel_own_order(uuid,text) TO authenticated;

-- If a matching captain comes online after merchant acceptance, offer waiting orders.
CREATE OR REPLACE FUNCTION public.dispatch_waiting_restaurant_orders_to_captain() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_count integer;
BEGIN
 IF NEW.captain_available IS TRUE AND OLD.captain_available IS DISTINCT FROM TRUE
    AND NEW.captain_approved IS TRUE AND NEW.status='active' AND NOT NEW.is_banned
    AND EXISTS(SELECT 1 FROM public.user_roles ur WHERE ur.user_id=NEW.id AND ur.role='captain') THEN
   INSERT INTO public.dispatch_offers(order_id,captain_id,dispatch_mode,status,expires_at)
   SELECT o.id,NEW.id,'zone_broadcast','pending',now()+interval '5 minutes'
   FROM public.orders o
   JOIN public.captain_applications ca ON ca.user_id=NEW.id AND ca.status='approved' AND o.zone_id=ANY(coalesce(ca.requested_zone_ids,'{}'::text[]))
   WHERE o.merchant_id IS NOT NULL AND o.status='searching_captain'
     AND NOT EXISTS(SELECT 1 FROM public.dispatch_offers d WHERE d.order_id=o.id AND d.captain_id=NEW.id AND d.status='pending');
   GET DIAGNOSTICS v_count=ROW_COUNT;
   IF v_count>0 THEN
     UPDATE public.orders o SET status='offered',updated_at=now()
     WHERE o.status='searching_captain' AND EXISTS(SELECT 1 FROM public.dispatch_offers d WHERE d.order_id=o.id AND d.captain_id=NEW.id AND d.status='pending');
     INSERT INTO public.audit_logs(actor_id,action,target_type,target_id,details)
     VALUES(NEW.id,'captain_online_dispatch','captain',NEW.id::text,'Newly available captain received '||v_count::text||' restaurant offers.');
   END IF;
 END IF;
 RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS trg_dispatch_waiting_restaurant_orders ON public.profiles;
CREATE TRIGGER trg_dispatch_waiting_restaurant_orders AFTER UPDATE OF captain_available ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.dispatch_waiting_restaurant_orders_to_captain();

-- Captains close the order after confirming delivery: final state is completed.
CREATE OR REPLACE FUNCTION public.advance_captain_order_status(p_order_id uuid,p_next_status text,p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_uid uuid:=auth.uid(); v_order public.orders%rowtype; v_is_admin boolean; v_final text; v_note text:=nullif(left(trim(coalesce(p_note,'')),1000),'');
BEGIN
 IF v_uid IS NULL THEN RAISE EXCEPTION 'يجب تسجيل الدخول أولاً.'; END IF;
 v_is_admin:=coalesce(public.is_admin(v_uid),false);
 SELECT * INTO v_order FROM public.orders WHERE id=p_order_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'الطلب غير موجود.'; END IF;
 IF NOT v_is_admin AND (NOT public.has_role(v_uid,'captain') OR v_order.captain_id IS DISTINCT FROM v_uid OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=v_uid AND p.status='active' AND NOT p.is_banned AND p.captain_approved)) THEN RAISE EXCEPTION 'لا تملك صلاحية تحديث هذا الطلب.'; END IF;
 IF v_order.status='completed' AND p_next_status IN ('delivered','completed') THEN RETURN jsonb_build_object('ok',true,'idempotent',true,'order_id',p_order_id,'status','completed'); END IF;
 IF p_next_status NOT IN ('picked_up','on_the_way','delivered','completed') THEN RAISE EXCEPTION 'حالة الطلب المطلوبة غير مسموحة.'; END IF;
 IF NOT ((v_order.status='accepted' AND p_next_status='picked_up') OR (v_order.status='picked_up' AND p_next_status='on_the_way') OR (v_order.status='on_the_way' AND p_next_status IN ('delivered','completed'))) THEN RAISE EXCEPTION 'انتقال حالة الطلب غير مسموح من الحالة الحالية.'; END IF;
 v_final:=CASE WHEN p_next_status IN ('delivered','completed') THEN 'completed' ELSE p_next_status END;
 UPDATE public.orders SET status=v_final,proof_of_delivery_note=CASE WHEN v_final='completed' THEN coalesce(v_note,'تم تأكيد التسليم وإغلاق الطلب من الكابتن.') ELSE proof_of_delivery_note END,updated_at=now() WHERE id=p_order_id;
 INSERT INTO public.order_status_history(order_id,from_status,to_status,changed_by,note) VALUES(v_order.id,v_order.status,v_final,v_uid,coalesce(v_note,CASE WHEN v_final='completed' THEN 'تم تسليم الطلب وإغلاقه نهائياً من الكابتن.' ELSE 'تحديث حالة الطلب من الكابتن.' END));
 INSERT INTO public.audit_logs(actor_id,action,target_type,target_id,details) VALUES(v_uid,'captain_order_status_changed','order',v_order.id::text,jsonb_build_object('from',v_order.status,'to',v_final)::text);
 RETURN jsonb_build_object('ok',true,'idempotent',false,'order_id',p_order_id,'status',v_final);
END; $$;
REVOKE ALL ON FUNCTION public.advance_captain_order_status(uuid,text,text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.advance_captain_order_status(uuid,text,text) TO authenticated;

-- Append-only audit events for administrative and financial records.
CREATE OR REPLACE FUNCTION public.mersal_audit_row_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_actor uuid:=auth.uid(); v_id text; v_action text; v_detail jsonb;
BEGIN
 v_id:=coalesce(CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD)->>'id' ELSE to_jsonb(NEW)->>'id' END,
   CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD)->>'order_id' ELSE to_jsonb(NEW)->>'order_id' END,'unknown');
 v_action:=TG_TABLE_NAME||'_'||lower(TG_OP);
 v_detail:=jsonb_build_object('operation',TG_OP,'record',
   (CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END)
   - ARRAY['phone','email','full_name','account_details','encrypted_credentials','receipt_url','address','pickup_address','dropoff_address','description']);
 INSERT INTO public.audit_logs(actor_id,action,target_type,target_id,details) VALUES(v_actor,v_action,TG_TABLE_NAME,v_id,left(v_detail::text,8000));
 IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END; $$;

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['orders','wallets','wallet_transactions','topup_requests','withdrawal_requests','profiles','merchants','merchant_products','platform_settings','delivery_zones','captain_applications','merchant_applications','support_tickets','payout_provider_config','user_roles'] LOOP
   EXECUTE format('DROP TRIGGER IF EXISTS mersal_audit_%I ON public.%I',t,t);
   EXECUTE format('CREATE TRIGGER mersal_audit_%I AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.mersal_audit_row_change()',t,t);
 END LOOP;
END $$;

-- Keep audit log immutable to application roles; only trigger/function owner writes.
REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON public.audit_logs FROM anon,authenticated;
GRANT SELECT ON public.audit_logs TO authenticated;
