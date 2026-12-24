-- Expenses, monthly profit, and bills with more than one item.

-- ---------------------------------------------------------------------------
-- 1. Expenses
-- ---------------------------------------------------------------------------

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  spent_on date not null default current_date,
  -- 'stock' is money paid for sugar. It lowers the cash, but not the profit:
  -- profit already uses the buying price of the sugar that was sold.
  category text not null
    check (category in ('stock', 'transport', 'packing', 'salary', 'rent', 'food', 'other')),
  amount numeric(12, 2) not null check (amount > 0),
  payment_method text not null default 'cash'
    check (payment_method in ('cash', 'upi', 'bank', 'other')),
  note text check (length(note) <= 240),
  created_at timestamptz not null default now()
);

create index if not exists expenses_spent_on_idx
  on public.expenses (spent_on desc, created_at desc);

alter table public.expenses enable row level security;
drop policy if exists "Authenticated users can manage expenses" on public.expenses;
create policy "Authenticated users can manage expenses"
  on public.expenses for all to authenticated
  using (true) with check (true);

revoke all on table public.expenses from anon, authenticated;
grant select, insert, delete on public.expenses to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Buying price of stock
-- ---------------------------------------------------------------------------

alter table public.stock_entries
  add column if not exists cost_per_unit numeric(12, 2)
    check (cost_per_unit > 0);

-- Fills in the price for stock that was entered without one.
create or replace function public.set_buying_price(p_stock_unit text, p_cost numeric)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if p_cost is null or round(p_cost, 2) <= 0 then
    raise exception 'Buying price must be at least 0.01';
  end if;
  update public.stock_entries
  set cost_per_unit = round(p_cost, 2)
  where stock_unit = p_stock_unit and cost_per_unit is null;
  if not found then
    raise exception 'No stock was added for this size yet. Add it in Stock with its buying price.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Profit = sales - buying price of what was sold - expenses
-- ---------------------------------------------------------------------------

create or replace function public.fetch_profit(p_from date, p_to date)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with sold as (
    select
      sale.sale_unit,
      sale.total_amount,
      round(sale.sale_quantity * price.cost_per_unit, 2) as cost
    from public.sales sale
    -- The newest price up to the sale's day; for older sales, the first price.
    left join lateral (
      select entry.cost_per_unit
      from public.stock_entries entry
      where entry.stock_unit = sale.sale_unit and entry.cost_per_unit is not null
      order by
        (entry.added_on <= sale.sale_date) desc,
        case when entry.added_on <= sale.sale_date then entry.added_on end desc nulls last,
        entry.added_on,
        entry.created_at desc
      limit 1
    ) price on true
    where sale.status = 'completed'
      and sale.sale_date between p_from and p_to
  )
  select jsonb_build_object(
    'sales', (select coalesce(sum(total_amount), 0) from sold),
    'goods_cost', (select coalesce(sum(cost), 0) from sold),
    'expenses', (
      select coalesce(sum(amount), 0) from public.expenses
      where spent_on between p_from and p_to and category <> 'stock'
    ),
    'stock_paid', (
      select coalesce(sum(amount), 0) from public.expenses
      where spent_on between p_from and p_to and category = 'stock'
    ),
    'missing_price', coalesce((
      select jsonb_agg(distinct sale_unit) from sold where cost is null
    ), '[]'::jsonb)
  );
$$;

-- ---------------------------------------------------------------------------
-- 4. Bills with several items. Every item stays its own row in sales, so dues,
--    advance and stock work as before. The rows share bill_id, which is the id
--    of the first item. A sale with one item has no bill_id.
-- ---------------------------------------------------------------------------

alter table public.sales
  add column if not exists bill_id uuid,
  add column if not exists bill_line smallint not null default 1;

create index if not exists sales_bill_id_idx
  on public.sales (bill_id) where bill_id is not null;

create or replace function public.add_bill_once(
  p_id uuid,
  p_customer_id uuid,
  p_items jsonb,
  p_amount_paid numeric default 0,
  p_sale_date date default current_date,
  p_notes text default null,
  p_discount numeric default 0,
  p_payment_method text default 'cash'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  item_count integer;
  saved_count integer;
  matching integer;
  saved_paid numeric(12, 2);
  saved_discount numeric(12, 2);
  item record;
  gross_left numeric(12, 2);
  gross_total numeric(12, 2);
  discount_total numeric(12, 2) := round(coalesce(p_discount, 0), 2);
  discount_left numeric(12, 2);
  item_discount numeric(12, 2);
  cash_left numeric(12, 2) := round(coalesce(p_amount_paid, 0), 2);
  item_cash numeric(12, 2);
  item_payable numeric(12, 2);
  advance_left numeric(12, 2);
  new_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if p_id is null then
    raise exception 'Sale ID is required';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
    or jsonb_array_length(p_items) not between 1 and 10 then
    raise exception 'A bill needs 1 to 10 items';
  end if;
  item_count := jsonb_array_length(p_items);
  if cash_left < 0 then
    raise exception 'Amount paid cannot be negative';
  end if;

  -- Waits for a first request that is still running, then sees its rows.
  perform pg_advisory_xact_lock(hashtextextended(p_customer_id::text, 0));

  select count(*), sum(sale.amount_paid + sale.overpaid_amount), sum(sale.discount_amount)
  into saved_count, saved_paid, saved_discount
  from public.sales sale
  where sale.id = p_id or sale.bill_id = p_id;

  if saved_count > 0 then
    select count(*) into matching
    from public.sales sale
    join jsonb_array_elements(p_items) with ordinality as wanted(item, line)
      on wanted.line = sale.bill_line
    where (sale.id = p_id or sale.bill_id = p_id)
      and sale.status = 'completed'
      and sale.customer_id = p_customer_id
      and sale.sale_unit = wanted.item ->> 'unit'
      and sale.sale_quantity = round((wanted.item ->> 'quantity')::numeric, 3)
      and sale.rate_per_unit = round((wanted.item ->> 'rate')::numeric, 2)
      and sale.sale_date = coalesce(p_sale_date, current_date)
      and sale.payment_method = p_payment_method
      and sale.notes is not distinct from
        case when sale.bill_line = 1 then nullif(trim(p_notes), '') end;
    if matching <> item_count or saved_count <> item_count
      or saved_paid <> cash_left or saved_discount <> discount_total then
      raise exception 'This sale was already saved with the earlier details. Close this form, refresh, and edit it in Sales.';
    end if;
    return p_id;
  end if;

  select sum(round(
    round((wanted ->> 'quantity')::numeric, 3) * round((wanted ->> 'rate')::numeric, 2), 2
  ))
  into gross_total
  from jsonb_array_elements(p_items) as wanted;
  if discount_total < 0 or discount_total > coalesce(gross_total, 0) then
    raise exception 'Discount must be between zero and the bill total';
  end if;
  gross_left := gross_total;
  discount_left := discount_total;

  -- The customer's advance, exactly as add_sale works it out. It is used up
  -- before cash, so the cash is shared over what each item still needs.
  select greatest(
    coalesce((
      select sum(sale.amount_paid + sale.overpaid_amount - sale.total_amount)
      from public.sales sale
      where sale.customer_id = p_customer_id and sale.status = 'completed'
    ), 0)
    + coalesce((
      select sum(payment.amount) from public.payments payment
      where payment.customer_id = p_customer_id
    ), 0)
    - coalesce((
      select opening.amount from public.customer_opening_balances opening
      where opening.customer_id = p_customer_id
    ), 0),
    0
  ) into advance_left;

  for item in
    select
      wanted.line,
      wanted.item ->> 'unit' as unit,
      (wanted.item ->> 'quantity')::numeric as quantity,
      (wanted.item ->> 'rate')::numeric as rate,
      round(
        round((wanted.item ->> 'quantity')::numeric, 3)
          * round((wanted.item ->> 'rate')::numeric, 2), 2
      ) as gross
    from jsonb_array_elements(p_items) with ordinality as wanted(item, line)
    order by wanted.line
  loop
    gross_left := gross_left - item.gross;
    if item.line = item_count then
      item_discount := discount_left;
    else
      -- By share of the bill, but never leave more than the rest can take.
      item_discount := greatest(
        trunc(discount_total * item.gross / nullif(gross_total, 0), 2),
        discount_left - gross_left
      );
    end if;
    discount_left := discount_left - item_discount;

    item_payable := item.gross - item_discount;
    item_payable := item_payable - least(advance_left, item_payable);
    advance_left := advance_left - (item.gross - item_discount - item_payable);
    -- Anything extra goes on the last item and becomes advance.
    item_cash := case
      when item.line = item_count then cash_left
      else least(cash_left, item_payable)
    end;
    cash_left := cash_left - item_cash;

    -- add_sale also checks the unit, quantity, rate and payment method.
    select created.id into new_id
    from public.add_sale(
      p_customer_id, item.unit, item.quantity, item.rate, item_cash,
      p_sale_date, case when item.line = 1 then p_notes end,
      item_discount, p_payment_method
    ) created;
    -- Nothing references sales.id, and the row is not visible to others yet.
    update public.sales as sale
    set id = case when item.line = 1 then p_id else sale.id end,
        bill_id = case when item_count > 1 then p_id end,
        bill_line = item.line
    where sale.id = new_id;
  end loop;

  return p_id;
end;
$$;

-- Cancels every item of a bill that is not cancelled yet, or none of them.
create or replace function public.cancel_bill(
  p_bill_id uuid,
  p_reason text default null,
  p_cash_action text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  target_customer uuid;
  line record;
  cancelled integer := 0;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  select sale.customer_id into target_customer
  from public.sales sale where sale.bill_id = p_bill_id limit 1;
  if not found then
    raise exception 'Sale not found';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(target_customer::text, 0));
  for line in
    select sale.id from public.sales sale
    where sale.bill_id = p_bill_id and sale.status = 'completed'
    order by sale.bill_line
  loop
    perform public.cancel_sale(line.id, p_reason, p_cash_action);
    cancelled := cancelled + 1;
  end loop;
  if cancelled = 0 then
    raise exception 'This sale is already cancelled';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Day closing: take off expenses, and count a bill once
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
    select payment_method as method, amount_paid + overpaid_amount as came_in,
      0::numeric as went_out, 0::numeric as spent
    from public.sales
    where sale_date = p_date and (status = 'completed' or refunded_amount > 0)
    union all
    select payment_method, amount, 0, 0
    from public.payments
    where payment_date = p_date
    union all
    select payment_method, 0, refunded_amount, 0
    from public.sales
    where refunded_amount > 0
      and (cancelled_at at time zone p_timezone)::date = p_date
    union all
    select payment_method, 0, 0, amount
    from public.expenses
    where spent_on = p_date
  ),
  by_method as (
    select method, sum(came_in) as came_in, sum(went_out) as went_out, sum(spent) as spent
    from moves
    group by method
  )
  select jsonb_build_object(
    'bill_count', (
      select count(distinct coalesce(bill_id, id)) from public.sales
      where sale_date = p_date and status = 'completed'
    ),
    'bill_total', (
      select coalesce(sum(total_amount), 0) from public.sales
      where sale_date = p_date and status = 'completed'
    ),
    'methods', coalesce((
      select jsonb_object_agg(
        method,
        jsonb_build_object('came_in', came_in, 'went_out', went_out, 'spent', spent)
      )
      from by_method
    ), '{}'::jsonb)
  );
$$;

revoke all on function public.set_buying_price(text, numeric) from public, anon;
grant execute on function public.set_buying_price(text, numeric) to authenticated;
revoke all on function public.fetch_profit(date, date) from public, anon;
grant execute on function public.fetch_profit(date, date) to authenticated;
revoke all on function public.add_bill_once(uuid, uuid, jsonb, numeric, date, text, numeric, text)
  from public, anon;
grant execute on function public.add_bill_once(uuid, uuid, jsonb, numeric, date, text, numeric, text)
  to authenticated;
revoke all on function public.cancel_bill(uuid, text, text) from public, anon;
grant execute on function public.cancel_bill(uuid, text, text) to authenticated;

notify pgrst, 'reload schema';
