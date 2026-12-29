create or replace function public.advance_captain_order_status(
  p_order_id uuid,
  p_next_status text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_order public.orders%rowtype;
  v_is_admin boolean;
  v_allowed boolean := false;
  v_note text := nullif(left(trim(coalesce(p_note, '')), 1000), '');
begin
  if v_uid is null then
    raise exception 'يجب تسجيل الدخول أولاً.';
  end if;

  v_is_admin := public.is_admin(v_uid);

  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'الطلب غير موجود.';
  end if;

  if not v_is_admin then
    if not public.has_role(v_uid, 'captain')
       or v_order.captain_id <> v_uid
       or not exists (
         select 1 from public.profiles p
         where p.id = v_uid
           and p.status = 'active'
           and not p.is_banned
           and p.captain_approved = true
       ) then
      raise exception 'لا تملك صلاحية تحديث هذا الطلب.';
    end if;
  end if;

  if v_order.status = p_next_status then
    return jsonb_build_object('ok', true, 'idempotent', true, 'order_id', p_order_id, 'status', v_order.status);
  end if;

  v_allowed :=
    (v_order.status = 'accepted' and p_next_status = 'picked_up')
    or (v_order.status = 'picked_up' and p_next_status = 'on_the_way')
    or (v_order.status = 'on_the_way' and p_next_status = 'delivered')
    or (v_is_admin and p_next_status = 'disputed' and v_order.status not in ('completed', 'cancelled'))
    or (v_is_admin and p_next_status = 'cancelled' and v_order.status not in ('completed', 'cancelled'));

  if not v_allowed then
    raise exception 'انتقال حالة الطلب غير مسموح من الحالة الحالية.';
  end if;

  update public.orders
  set status = p_next_status,
      proof_of_delivery_note = case
        when p_next_status = 'delivered' and v_note is not null then v_note
        else proof_of_delivery_note
      end,
      cancel_reason = case
        when p_next_status = 'cancelled' and v_note is not null then v_note
        else cancel_reason
      end,
      updated_at = now()
  where id = p_order_id;

  insert into public.order_status_history(order_id, from_status, to_status, changed_by, note)
  values (
    p_order_id,
    v_order.status,
    p_next_status,
    v_uid,
    coalesce(v_note, case when p_next_status = 'delivered' then 'تأكيد التسليم من الكابتن.' else 'تحديث حالة الطلب من بوابة التشغيل.' end)
  );

  return jsonb_build_object('ok', true, 'idempotent', false, 'order_id', p_order_id, 'status', p_next_status);
end;
$$;

revoke all on function public.advance_captain_order_status(uuid, text, text) from public;
grant execute on function public.advance_captain_order_status(uuid, text, text) to authenticated;
