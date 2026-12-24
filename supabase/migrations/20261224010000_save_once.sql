-- Save once: when the reply to a save is lost, the app sends the same request
-- again with the same id. The second request must not create a second row.
-- If the details were changed in between, it fails instead of hiding the change.

create or replace function public.add_sale_once(
  p_id uuid,
  p_customer_id uuid,
  p_sale_unit text,
  p_quantity numeric,
  p_rate_per_unit numeric,
  p_amount_paid numeric default 0,
  p_sale_date date default current_date,
  p_notes text default null,
  p_discount numeric default 0,
  p_payment_method text default 'cash'
)
returns table(id uuid, total_amount numeric, amount_paid numeric, balance numeric)
language plpgsql
security definer
set search_path = public
as $$
declare
  saved public.sales%rowtype;
  new_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if p_id is null then
    raise exception 'Sale ID is required';
  end if;

  -- Waits for a first request that is still running, then sees its row.
  perform pg_advisory_xact_lock(hashtextextended(p_customer_id::text, 0));

  select sale.* into saved from public.sales sale where sale.id = p_id;
  if found then
    if saved.status <> 'completed'
      or saved.customer_id is distinct from p_customer_id
      or saved.sale_unit is distinct from p_sale_unit
      or saved.sale_quantity is distinct from round(p_quantity, 3)
      or saved.rate_per_unit is distinct from round(p_rate_per_unit, 2)
      or saved.amount_paid + saved.overpaid_amount
        is distinct from round(coalesce(p_amount_paid, 0), 2)
      or saved.sale_date is distinct from coalesce(p_sale_date, current_date)
      or saved.notes is distinct from nullif(trim(p_notes), '')
      or saved.discount_amount is distinct from round(coalesce(p_discount, 0), 2)
      or saved.payment_method is distinct from p_payment_method then
      raise exception 'This sale was already saved with the earlier details. Close this form, refresh, and edit it in Sales.';
    end if;
  else
    select created.id into new_id
    from public.add_sale(
      p_customer_id, p_sale_unit, p_quantity, p_rate_per_unit, p_amount_paid,
      p_sale_date, p_notes, p_discount, p_payment_method
    ) created;
    -- Nothing references sales.id, and the row is not visible to others yet.
    update public.sales as sale set id = p_id where sale.id = new_id;
  end if;

  return query
  select sale.id, sale.total_amount, sale.amount_paid, sale.balance
  from public.sales sale
  where sale.id = p_id;
end;
$$;

-- Same function as before plus p_id. Callers that do not send it still work.
drop function if exists public.record_customer_payment(uuid, numeric, date, text, text, text, timestamptz);

create or replace function public.record_customer_payment(
  p_customer_id uuid,
  p_amount numeric,
  p_payment_date date default current_date,
  p_notes text default null,
  p_payment_method text default 'cash',
  p_reference text default null,
  p_paid_at timestamptz default now(),
  p_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  saved public.payments%rowtype;
  new_payment_id uuid := coalesce(p_id, gen_random_uuid());
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if p_amount is null or round(p_amount, 2) <= 0 then
    raise exception 'Payment must be at least 0.01';
  end if;
  if p_payment_method is null
    or p_payment_method not in ('cash', 'upi', 'bank', 'other') then
    raise exception 'Payment method must be cash, UPI, bank transfer, or other';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_customer_id::text, 0));
  perform 1 from public.customers where id = p_customer_id;
  if not found then
    raise exception 'Customer not found';
  end if;

  select payment.* into saved
  from public.payments payment
  where payment.id = new_payment_id;
  if found then
    if saved.customer_id is distinct from p_customer_id
      or saved.amount is distinct from round(p_amount, 2)
      or saved.payment_date is distinct from coalesce(p_payment_date, current_date)
      or saved.notes is distinct from nullif(trim(p_notes), '')
      or saved.payment_method is distinct from p_payment_method
      or saved.reference is distinct from nullif(trim(p_reference), '') then
      raise exception 'This payment was already saved with the earlier details. Close this form, refresh, and check the customer history.';
    end if;
    return saved.id;
  end if;

  insert into public.payments (
    id, customer_id, amount, payment_date, notes, payment_method, reference, paid_at
  ) values (
    new_payment_id,
    p_customer_id,
    round(p_amount, 2),
    coalesce(p_payment_date, current_date),
    nullif(trim(p_notes), ''),
    p_payment_method,
    nullif(trim(p_reference), ''),
    coalesce(p_paid_at, now())
  );

  return new_payment_id;
end;
$$;

revoke all on function public.add_sale_once(uuid, uuid, text, numeric, numeric, numeric, date, text, numeric, text)
  from public, anon;
grant execute on function public.add_sale_once(uuid, uuid, text, numeric, numeric, numeric, date, text, numeric, text)
  to authenticated;
revoke all on function public.record_customer_payment(uuid, numeric, date, text, text, text, timestamptz, uuid)
  from public, anon;
grant execute on function public.record_customer_payment(uuid, numeric, date, text, text, text, timestamptz, uuid)
  to authenticated;

notify pgrst, 'reload schema';
