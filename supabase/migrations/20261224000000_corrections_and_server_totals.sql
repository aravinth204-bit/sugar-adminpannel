-- Corrections (cancel with cash, delete payment / stock) and server-side totals.
-- No existing ledger row is changed by this migration.

-- ---------------------------------------------------------------------------
-- 1. Cancelling a sale must say what happened to the money received on it.
--    'refunded': the cash went back, so it leaves the books with the sale.
--    'keep'    : the shop still holds it, so it becomes a customer payment
--                dated like the sale (that day's collection does not change).
-- ---------------------------------------------------------------------------

drop function if exists public.cancel_sale(uuid, text);

create or replace function public.cancel_sale(
  p_sale_id uuid,
  p_reason text default null,
  p_cash_action text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  target public.sales%rowtype;
  cash_received numeric(12, 2);
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  -- The row lock makes a second cancel wait, then see 'cancelled', so the
  -- kept payment can never be inserted twice.
  select sale.* into target
  from public.sales sale
  where sale.id = p_sale_id;
  if not found then
    raise exception 'Sale not found';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(target.customer_id::text, 0));
  select sale.* into target
  from public.sales sale
  where sale.id = p_sale_id
  for update;
  if target.status = 'cancelled' then
    raise exception 'This sale is already cancelled';
  end if;

  cash_received := target.amount_paid + target.overpaid_amount;
  if cash_received > 0
    and (p_cash_action is null or p_cash_action not in ('refunded', 'keep')) then
    raise exception 'Choose whether the money received was returned or kept. Refresh the app if you do not see this choice.';
  end if;

  update public.sales as sale
  set status = 'cancelled',
      cancelled_at = now(),
      cancel_reason = nullif(trim(p_reason), '')
  where sale.id = p_sale_id;

  if cash_received > 0 and p_cash_action = 'keep' then
    insert into public.payments (
      customer_id, amount, payment_date, notes, payment_method, paid_at
    ) values (
      target.customer_id, cash_received, target.sale_date,
      'Kept from cancelled sale #' || upper(left(p_sale_id::text, 8)),
      target.payment_method, target.created_at
    );
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Remove a payment entered by mistake. payments_audit_trigger keeps a copy
--    (amount, date, method, who, when) in payment_audit_log.
-- ---------------------------------------------------------------------------

create or replace function public.delete_payment(p_payment_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  target_customer uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select payment.customer_id into target_customer
  from public.payments payment
  where payment.id = p_payment_id;
  if not found then
    raise exception 'Payment not found. It may already be deleted.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(target_customer::text, 0));
  delete from public.payments where id = p_payment_id;
end;
$$;

-- 3. Remove a stock entry added by mistake. The RLS policy already allows it.
grant delete on public.stock_entries to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Totals computed in the database, so the app never downloads every sale.
--    Returned as one jsonb value: the API row limit does not apply to it.
-- ---------------------------------------------------------------------------

create or replace function public.fetch_dashboard_summary()
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with sale_totals as (
    select
      customer_id,
      sum(total_amount) as billed,
      sum(amount_paid + overpaid_amount) as paid,
      sum(credit_applied) as advance_used,
      max(sale_date) filter (where amount_paid + overpaid_amount > 0) as last_paid
    from public.sales
    where status = 'completed'
    group by customer_id
  ),
  payment_totals as (
    select customer_id, sum(amount) as paid, max(payment_date) as last_paid
    from public.payments
    group by customer_id
  ),
  customer_rows as (
    select
      c.id, c.name, c.phone, c.address, c.created_at,
      coalesce(s.billed, 0) as total_billed,
      coalesce(s.paid, 0) + coalesce(p.paid, 0) as total_paid,
      coalesce(o.amount, 0) as opening_balance,
      coalesce(s.advance_used, 0) as advance_adjustments,
      greatest(s.last_paid, p.last_paid) as last_payment_date
    from public.customers c
    left join sale_totals s on s.customer_id = c.id
    left join payment_totals p on p.customer_id = c.id
    left join public.customer_opening_balances o on o.customer_id = c.id
  ),
  day_totals as (
    select day, sum(sales) as sales, sum(collection) as collection
    from (
      select sale_date as day, total_amount as sales,
        amount_paid + overpaid_amount as collection
      from public.sales
      where status = 'completed'
      union all
      select payment_date, 0, amount from public.payments
    ) entries
    group by day
  )
  select jsonb_build_object(
    'customers', coalesce((
      select jsonb_agg(
        to_jsonb(r) || jsonb_build_object(
          'pending_balance',
            greatest(r.total_billed + r.opening_balance - r.total_paid, 0),
          'advance_balance',
            greatest(r.total_paid - r.total_billed - r.opening_balance, 0)
        )
        order by r.name, r.id
      )
      from customer_rows r
    ), '[]'::jsonb),
    'daily_totals', coalesce((
      select jsonb_object_agg(
        d.day, jsonb_build_object('sales', d.sales, 'collection', d.collection)
      )
      from day_totals d
    ), '{}'::jsonb)
  );
$$;

-- Quantity sold per packet size per day (completed sales only).
create or replace function public.fetch_stock_sold()
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select coalesce(jsonb_agg(to_jsonb(sold)), '[]'::jsonb)
  from (
    select sale_unit, sale_date, sum(sale_quantity) as sale_quantity
    from public.sales
    where status = 'completed'
    group by sale_unit, sale_date
  ) sold;
$$;

revoke all on function public.cancel_sale(uuid, text, text) from public, anon;
grant execute on function public.cancel_sale(uuid, text, text) to authenticated;
revoke all on function public.delete_payment(uuid) from public, anon;
grant execute on function public.delete_payment(uuid) to authenticated;
revoke all on function public.fetch_dashboard_summary() from public, anon;
grant execute on function public.fetch_dashboard_summary() to authenticated;
revoke all on function public.fetch_stock_sold() from public, anon;
grant execute on function public.fetch_stock_sold() to authenticated;

notify pgrst, 'reload schema';
