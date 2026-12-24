-- Day closing (money that really came in and went out on a day) and the shop's
-- UPI ID for payment QR codes.

-- ---------------------------------------------------------------------------
-- 1. Remember how much was handed back when a sale is cancelled. Without it a
--    refund given today for an older sale would not lower today's cash.
--    Only the refunded_amount line differs from the previous cancel_sale.
-- ---------------------------------------------------------------------------

alter table public.sales
  add column if not exists refunded_amount numeric(12, 2) not null default 0
    check (refunded_amount >= 0);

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
      cancel_reason = nullif(trim(p_reason), ''),
      refunded_amount = case when p_cash_action = 'refunded' then cash_received else 0 end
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
-- 2. Day closing
-- ---------------------------------------------------------------------------

create or replace function public.fetch_day_closing(
  p_date date,
  p_timezone text default 'Asia/Kolkata'
)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with moves as (
    -- A sale refunded later still brought its money in on its own day.
    select payment_method as method, amount_paid + overpaid_amount as came_in, 0 as went_out
    from public.sales
    where sale_date = p_date and (status = 'completed' or refunded_amount > 0)
    union all
    select payment_method, amount, 0
    from public.payments
    where payment_date = p_date
    union all
    select payment_method, 0, refunded_amount
    from public.sales
    where refunded_amount > 0
      and (cancelled_at at time zone p_timezone)::date = p_date
  ),
  by_method as (
    select method, sum(came_in) as came_in, sum(went_out) as went_out
    from moves
    group by method
  )
  select jsonb_build_object(
    'bill_count', (
      select count(*) from public.sales
      where sale_date = p_date and status = 'completed'
    ),
    'bill_total', (
      select coalesce(sum(total_amount), 0) from public.sales
      where sale_date = p_date and status = 'completed'
    ),
    'methods', coalesce((
      select jsonb_object_agg(
        method, jsonb_build_object('came_in', came_in, 'went_out', went_out)
      )
      from by_method
    ), '{}'::jsonb)
  );
$$;

revoke all on function public.fetch_day_closing(date, text) from public, anon;
grant execute on function public.fetch_day_closing(date, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Shop settings: always one row
-- ---------------------------------------------------------------------------

create table if not exists public.shop_settings (
  id boolean primary key default true check (id),
  upi_id text not null
    check (upi_id ~ '^[A-Za-z0-9._-]{2,100}@[A-Za-z][A-Za-z0-9.-]{1,60}$'),
  upi_name text not null check (length(trim(upi_name)) between 1 and 80)
);

alter table public.shop_settings enable row level security;
drop policy if exists "Authenticated users can manage shop settings" on public.shop_settings;
create policy "Authenticated users can manage shop settings"
  on public.shop_settings for all to authenticated
  using (true) with check (true);

revoke all on table public.shop_settings from anon, authenticated;
grant select, insert, update on public.shop_settings to authenticated;

notify pgrst, 'reload schema';
