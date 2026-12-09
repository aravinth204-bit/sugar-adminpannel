-- Lock down direct table writes.
--
-- Supabase's default privileges give the `authenticated` role full
-- insert/update/delete on every public table, and the RLS policies on these
-- tables are `for all using (true)`. That let any signed-in client change or
-- delete sales and payments straight through the REST API, bypassing the
-- add_sale / update_sale / cancel_sale / record_customer_payment functions
-- (their advance logic and per-customer locks).
--
-- All ledger writes go through SECURITY DEFINER functions, which run as the
-- function owner and are not affected by these grants. The browser only needs:
--   customers               select, insert, update  (add / edit customer)
--   stock_entries           select, insert          (add stock)
--   sales, payments,
--   customer_opening_balances,
--   audit logs              select

revoke all on table
  public.customers,
  public.sales,
  public.payments,
  public.stock_entries,
  public.customer_opening_balances,
  public.payment_audit_log,
  public.opening_balance_audit_log
from anon, authenticated;

grant select, insert, update on public.customers to authenticated;
grant select, insert on public.stock_entries to authenticated;
grant select on
  public.sales,
  public.payments,
  public.customer_opening_balances,
  public.payment_audit_log,
  public.opening_balance_audit_log
to authenticated;

notify pgrst, 'reload schema';
