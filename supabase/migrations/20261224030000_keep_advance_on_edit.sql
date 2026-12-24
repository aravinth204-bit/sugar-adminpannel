-- Editing a sale recalculated its advance from today's position, so changing
-- only a note could rewrite the bill ("advance used", "extra paid"). Keep the
-- advance the bill used when it was made. Customer totals never depended on it.
-- Only the credit_value rule differs from the previous update_sale.

create or replace function public.update_sale(
  p_sale_id uuid,
  p_sale_unit text,
  p_quantity numeric,
  p_rate_per_unit numeric,
  p_amount_paid numeric default 0,
  p_discount numeric default 0,
  p_payment_method text default 'cash',
  p_sale_date date default current_date,
  p_notes text default null
)
returns table(id uuid, total_amount numeric, amount_paid numeric, balance numeric)
language plpgsql
security definer
set search_path = public
as $$
declare
  package_weight numeric(12, 3);
  kilograms numeric(12, 3);
  price_per_kg numeric(12, 2);
  sale_quantity_value numeric(12, 3);
  rate_value numeric(12, 2);
  gross_total numeric(12, 2);
  discount_value numeric(12, 2);
  calculated_total numeric(12, 2);
  target_customer uuid;
  target_status text;
  old_total numeric(12, 2);
  old_credit numeric(12, 2);
  billed_total numeric(12, 2);
  cash_total numeric(12, 2);
  payments_total numeric(12, 2);
  opening_total numeric(12, 2);
  available_advance numeric(12, 2);
  credit_value numeric(12, 2);
  remaining_total numeric(12, 2);
  cash_received numeric(12, 2);
  amount_paid_value numeric(12, 2);
  overpaid_value numeric(12, 2);
  balance_value numeric(12, 2);
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if p_sale_unit is null or p_sale_unit not in ('500g', '1kg', 'bulk') then
    raise exception 'Select 500g, 1kg, or bulk';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Quantity must be greater than zero';
  end if;
  if p_sale_unit <> 'bulk' and p_quantity <> trunc(p_quantity) then
    raise exception 'Packet quantity must be a whole number';
  end if;
  if round(p_quantity, 3) <= 0 then
    raise exception 'Quantity must be at least 0.001';
  end if;
  if p_rate_per_unit is null or round(p_rate_per_unit, 2) <= 0 then
    raise exception 'Rate per unit must be at least 0.01';
  end if;
  if p_payment_method is null or p_payment_method not in ('cash', 'upi') then
    raise exception 'Payment method must be cash or UPI';
  end if;
  if p_amount_paid is not null and round(p_amount_paid, 2) < 0 then
    raise exception 'Amount paid cannot be negative';
  end if;

  select sale.customer_id, sale.status into target_customer, target_status
  from public.sales sale
  where sale.id = p_sale_id;
  if not found then
    raise exception 'Sale not found';
  end if;
  if target_status = 'cancelled' then
    raise exception 'Cancelled sales cannot be edited';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(target_customer::text, 0));

  package_weight := case p_sale_unit
    when '500g' then 0.5
    when '1kg' then 1
    else 1
  end;
  sale_quantity_value := round(p_quantity, 3);
  rate_value := round(p_rate_per_unit, 2);
  kilograms := round(sale_quantity_value * package_weight, 3);
  price_per_kg := round(rate_value / package_weight, 2);
  gross_total := round(sale_quantity_value * rate_value, 2);
  discount_value := round(coalesce(p_discount, 0), 2);

  if discount_value < 0 or discount_value > gross_total then
    raise exception 'Discount must be between zero and the bill total';
  end if;
  calculated_total := gross_total - discount_value;

  -- Read under the lock, so a concurrent edit cannot change them.
  select sale.total_amount, sale.credit_applied into old_total, old_credit
  from public.sales sale
  where sale.id = p_sale_id;

  select
    coalesce(sum(sale.total_amount), 0),
    coalesce(sum(sale.amount_paid + sale.overpaid_amount), 0)
  into billed_total, cash_total
  from public.sales sale
  where sale.customer_id = target_customer
    and sale.status = 'completed'
    and sale.id <> p_sale_id;

  select coalesce(sum(payment.amount), 0)
  into payments_total
  from public.payments payment
  where payment.customer_id = target_customer;

  select coalesce(amount, 0)
  into opening_total
  from public.customer_opening_balances
  where customer_id = target_customer;

  billed_total := billed_total + coalesce(opening_total, 0);
  available_advance := greatest(cash_total + payments_total - billed_total, 0);
  if old_credit < old_total then
    -- The advance ran out on this bill back then. Money received later must
    -- not be moved into it.
    credit_value := least(old_credit, calculated_total);
  else
    -- Advance covered the whole bill, so a bigger bill may use more of it.
    credit_value := least(greatest(available_advance, old_credit), calculated_total);
  end if;
  remaining_total := calculated_total - credit_value;
  cash_received := round(coalesce(p_amount_paid, 0), 2);

  if cash_received >= remaining_total then
    amount_paid_value := remaining_total;
    overpaid_value := cash_received - remaining_total;
    balance_value := 0;
  else
    amount_paid_value := cash_received;
    overpaid_value := 0;
    balance_value := remaining_total - cash_received;
  end if;

  return query
  update public.sales as updated
  set sale_unit = p_sale_unit,
      sale_quantity = sale_quantity_value,
      rate_per_unit = rate_value,
      quantity_kg = kilograms,
      unit_price = price_per_kg,
      total_amount = calculated_total,
      amount_paid = amount_paid_value,
      balance = balance_value,
      overpaid_amount = overpaid_value,
      credit_applied = credit_value,
      discount_amount = discount_value,
      payment_method = p_payment_method,
      sale_date = coalesce(p_sale_date, current_date),
      notes = nullif(trim(p_notes), '')
  where updated.id = p_sale_id
  returning updated.id, updated.total_amount, updated.amount_paid, updated.balance;
end;
$$;

notify pgrst, 'reload schema';
