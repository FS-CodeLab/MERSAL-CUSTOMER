-- Correct dispatch-offer relationship in participant order visibility.
-- Applied to mersal-v4-production as migration 20261228092538.
DROP POLICY IF EXISTS orders_read_participants ON public.orders;
CREATE POLICY orders_read_participants
ON public.orders
FOR SELECT
TO authenticated
USING (
  is_admin(auth.uid())
  OR citizen_id = auth.uid()
  OR captain_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.merchants m
    WHERE m.id = orders.merchant_id AND m.owner_id = auth.uid()
  )
  OR EXISTS (
    SELECT 1 FROM public.dispatch_offers d
    WHERE d.order_id = orders.id AND d.captain_id = auth.uid()
  )
);
