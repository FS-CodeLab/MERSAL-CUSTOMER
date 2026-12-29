revoke all on function public.advance_captain_order_status(uuid, text, text) from public, anon;
grant execute on function public.advance_captain_order_status(uuid, text, text) to authenticated;
