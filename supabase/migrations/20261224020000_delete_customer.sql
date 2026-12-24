-- Delete a customer added by mistake. Refused while the customer has anything
-- that counts in the books. Cancelled sales count nowhere, so they go too.

create or replace function public.delete_customer(p_customer_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  -- Same lock as the sale and payment functions, so none can slip in between.
  perform pg_advisory_xact_lock(hashtextextended(p_customer_id::text, 0));

  if exists (
    select 1 from public.sales
    where customer_id = p_customer_id and status = 'completed'
  ) then
    raise exception 'This customer has sales, so they cannot be deleted. Cancel the sales first if they were a mistake.';
  end if;
  if exists (select 1 from public.payments where customer_id = p_customer_id) then
    raise exception 'This customer has payments, so they cannot be deleted. Delete the payments first if they were a mistake.';
  end if;
  if exists (
    select 1 from public.customer_opening_balances
    where customer_id = p_customer_id and amount > 0
  ) then
    raise exception 'This customer has an old balance, so they cannot be deleted. Set the old balance to 0 first if it was a mistake.';
  end if;

  delete from public.sales where customer_id = p_customer_id;
  delete from public.customer_opening_balances where customer_id = p_customer_id;
  delete from public.customers where id = p_customer_id;
  if not found then
    raise exception 'Customer not found. They may already be deleted.';
  end if;
end;
$$;

revoke all on function public.delete_customer(uuid) from public, anon;
grant execute on function public.delete_customer(uuid) to authenticated;

notify pgrst, 'reload schema';
