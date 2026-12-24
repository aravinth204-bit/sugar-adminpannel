import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

export type PaymentMethod = "cash" | "upi" | "bank" | "other";

export type Customer = Database["public"]["Tables"]["customers"]["Row"] & {
  total_billed: number | null;
  total_paid: number | null;
  pending_balance: number | null;
  advance_balance: number | null;
  opening_balance: number | null;
  advance_adjustments: number | null;
  last_payment_date: string | null;
};

export type DailyTotals = {
  sales: number;
  collection: number;
};

export type RecentSale = {
  id: string;
  customer_id: string;
  sale_date: string;
  total_amount: number;
  amount_paid: number;
  overpaid_amount: number;
  credit_applied: number;
  balance: number;
  sale_unit: "500g" | "1kg" | "bulk";
  sale_quantity: number;
  rate_per_unit: number;
  notes: string | null;
  discount_amount: number;
  payment_method: "cash" | "upi";
  status: "completed" | "cancelled";
  cancelled_at: string | null;
  cancel_reason: string | null;
  created_at: string;
};

export type SaleRecord = RecentSale;

export type RecentPayment = {
  id: string;
  customer_id: string;
  payment_date: string;
  amount: number;
  notes: string | null;
  payment_method: PaymentMethod;
  reference: string | null;
  paid_at: string;
  created_at: string;
};

export type CustomerSummaryResult = {
  customers: Customer[];
  outstanding: number;
  totalAdvance: number;
  dueCustomerCount: number;
  collectedToday: number;
  collectedThisMonth: number;
  dailyTotals: Record<string, DailyTotals>;
  recentSales: RecentSale[];
  recentPayments: RecentPayment[];
};

export type LedgerEntry =
  | {
      id: string;
      kind: "sale";
      date: string;
      description: string;
      quantity_kg: number;
      unit_price: number;
      sale_unit: "500g" | "1kg" | "bulk";
      sale_quantity: number;
      rate_per_unit: number;
      overpaid_amount: number;
      credit_applied: number;
      debit: number;
      credit: number;
      balance: number;
      payment_method: "cash" | "upi";
      reference: null;
      paid_at: string;
      created_at: string;
    }
  | {
      id: string;
      kind: "payment";
      date: string;
      description: string;
      quantity_kg: null;
      unit_price: null;
      sale_unit: null;
      sale_quantity: null;
      rate_per_unit: null;
      overpaid_amount: null;
      credit_applied: null;
      debit: number;
      credit: number;
      balance: number;
      payment_method: PaymentMethod;
      reference: string | null;
      paid_at: string;
      created_at: string;
    }
  | {
      id: string;
      kind: "opening";
      date: string;
      description: string;
      quantity_kg: null;
      unit_price: null;
      sale_unit: null;
      sale_quantity: null;
      rate_per_unit: null;
      overpaid_amount: null;
      credit_applied: null;
      debit: number;
      credit: number;
      balance: number;
      payment_method: null;
      reference: null;
      paid_at: string;
      created_at: string;
    };

export type StockUnit = "500g" | "1kg" | "bulk";

export type StockEntry =
  Database["public"]["Tables"]["stock_entries"]["Row"];

export type StockUnitSummary = {
  unit: StockUnit;
  added: number;
  sold: number;
  remaining: number;
  trackingSince: string | null;
  lastEntry: StockEntry | null;
  soldSinceLastEntry: number;
};

export type StockOverview = {
  available: boolean;
  entries: StockEntry[];
  units: Record<StockUnit, StockUnitSummary>;
  totalStockedPackets: number;
  totalSoldPackets: number;
  packetsInHand: number;
  bulkRemaining: number;
  lastEntry: StockEntry | null;
  soldSinceByEntry: Record<string, number>;
  warning: string | null;
};

export type DashboardStats = {
  todaysSale: number;
  todaysCashCollected: number;
};

const QUERY_PAGE_SIZE = 500;
const MAX_DASHBOARD_ROWS = 10_000;
const SALE_COLUMNS =
  "id, customer_id, sale_date, total_amount, amount_paid, overpaid_amount, credit_applied, balance, sale_unit, sale_quantity, rate_per_unit, notes, discount_amount, payment_method, status, cancelled_at, cancel_reason, created_at";

type QueryError = {
  code?: string;
  message: string;
};

class SupabaseQueryError extends Error {
  constructor(readonly code: string | undefined, message: string) {
    super(message);
    this.name = "SupabaseQueryError";
  }
}

type PagedRows<T> = {
  rows: T[];
  complete: boolean;
};

async function fetchAllPages<T>(
  fetchPage: (
    from: number,
    to: number,
  ) => Promise<{
    data: T[] | null;
    error: QueryError | null;
    count: number | null;
  }>,
  maxRows = MAX_DASHBOARD_ROWS,
): Promise<PagedRows<T>> {
  const rows: T[] = [];
  let expectedCount: number | null = null;
  let from = 0;

  while (rows.length < maxRows) {
    const pageSize = Math.min(QUERY_PAGE_SIZE, maxRows - rows.length);
    const { data, error, count } = await fetchPage(
      from,
      from + pageSize - 1,
    );
    if (error) throw new SupabaseQueryError(error.code, error.message);
    if (!data) throw new Error("Supabase returned no data for a dashboard query.");

    if (from === 0) {
      expectedCount = count;
      rows.push(...data);
      from = data.length;
      if (expectedCount === null) return { rows, complete: false };
      if (rows.length >= expectedCount) return { rows, complete: true };
      if (data.length === 0) return { rows, complete: false };
      continue;
    }

    rows.push(...data);
    from += data.length;
    if (expectedCount !== null && rows.length >= expectedCount) {
      return { rows, complete: true };
    }
    if (data.length === 0) return { rows, complete: false };
  }

  return { rows, complete: expectedCount !== null && rows.length >= expectedCount };
}

let client: SupabaseClient<Database> | undefined;

export function getSupabaseClient(): SupabaseClient<Database> {
  if (client) return client;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    const missing = [
      !url && "NEXT_PUBLIC_SUPABASE_URL",
      !anonKey && "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    ].filter(Boolean);
    throw new Error(
      `Supabase is not configured. Set ${missing.join(" and ")} in .env.local.`,
    );
  }

  client = createClient<Database>(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  return client;
}

function toError(error: QueryError): Error {
  // The database does not have this function (202) or table (205) yet.
  return new Error(
    error.code === "PGRST202" || error.code === "PGRST205"
      ? "The database is not up to date. Apply the latest file in supabase/migrations/ to your Supabase project, then refresh."
      : error.message,
  );
}

/**
 * Id for one opened form. Saving that form again after a lost reply sends the
 * same id, so nothing is stored twice. (crypto.randomUUID is missing on plain
 * http:// addresses such as a phone opening the app over the local network.)
 */
export function newRequestId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

/** requireData for saves that carry a request id and are safe to repeat. */
function requireSaved<T>(data: T | null, error: QueryError | null): T {
  if (error && /failed to fetch|network ?error|load failed|connection was lost/i.test(error.message)) {
    throw new Error(
      "No reply from the server. Check the internet and tap Save again here. It will not be saved twice.",
    );
  }
  return requireData(data, error);
}

/**
 * Bill amount before discount, rounded exactly like the database. Whole grams
 * and paise avoid decimal errors (0.35 * 42.5 is 14.874999… in JavaScript).
 */
export function billAmount(quantity: number, ratePerUnit: number): number {
  const grams = Math.round(quantity * 1000);
  const paise = Math.round(ratePerUnit * 100);
  return Math.round((grams * paise) / 1000) / 100;
}

function requireData<T>(data: T | null, error: QueryError | null): T {
  if (error) throw toError(error);
  if (data === null) throw new Error("Supabase returned no data.");
  return data;
}

export async function fetchCustomers(): Promise<Customer[]> {
  return (await fetchCustomersWithTotals()).customers;
}

export function getBusinessDate(date = new Date()): string {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 10);
}

const RECENT_ROWS = 25;

function sumMoney(values: number[]): number {
  return Math.round(values.reduce((sum, value) => sum + value, 0) * 100) / 100;
}

export async function fetchCustomersWithTotals(): Promise<CustomerSummaryResult> {
  const supabase = getSupabaseClient();
  const [summaryResult, salesResult, paymentsResult] = await Promise.all([
    supabase.rpc("fetch_dashboard_summary"),
    supabase
      .from("sales")
      .select(SALE_COLUMNS)
      .order("sale_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(RECENT_ROWS),
    supabase
      .from("payments")
      .select(
        "id, customer_id, payment_date, amount, notes, payment_method, reference, paid_at, created_at",
      )
      .order("payment_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(RECENT_ROWS),
  ]);
  const { customers, daily_totals: dailyTotals } = requireData(
    summaryResult.data,
    summaryResult.error,
  );
  // "Today" is the shop's local date, which the database does not know.
  const businessDate = getBusinessDate();
  const businessMonth = businessDate.slice(0, 7);

  return {
    customers,
    outstanding: sumMoney(customers.map((customer) => customer.pending_balance)),
    totalAdvance: sumMoney(customers.map((customer) => customer.advance_balance)),
    dueCustomerCount: customers.filter((customer) => customer.pending_balance > 0)
      .length,
    collectedToday: dailyTotals[businessDate]?.collection ?? 0,
    collectedThisMonth: sumMoney(
      Object.entries(dailyTotals)
        .filter(([date]) => date.startsWith(businessMonth))
        .map(([, totals]) => totals.collection),
    ),
    dailyTotals,
    recentSales: requireData(salesResult.data, salesResult.error),
    recentPayments: requireData(paymentsResult.data, paymentsResult.error),
  };
}

async function handleMissingTable<T>(
  error: unknown,
): Promise<PagedRows<T> | null> {
  if (
    error instanceof SupabaseQueryError &&
    (error.code === "42P01" || error.code === "PGRST205")
  ) {
    return null;
  }
  throw error;
}

export async function addCustomer(input: {
  id: string;
  name: string;
  phone?: string;
  address?: string;
}): Promise<Database["public"]["Tables"]["customers"]["Row"]> {
  const name = input.name.trim();
  if (!name) throw new Error("Customer name is required.");

  const row = {
    id: input.id,
    name,
    phone: input.phone?.trim() || null,
    address: input.address?.trim() || null,
  };
  const { data, error } = await getSupabaseClient()
    .from("customers")
    .insert(row)
    .select("id, name, phone, address, created_at")
    .single();

  if (error?.code === "23505") {
    // Same id: an earlier try was saved. Same phone only: a real duplicate.
    const { data: saved } = await getSupabaseClient()
      .from("customers")
      .select("id, name, phone, address, created_at")
      .eq("id", input.id)
      .maybeSingle();
    if (saved) {
      if (
        saved.name === row.name &&
        saved.phone === row.phone &&
        saved.address === row.address
      ) {
        return saved;
      }
      throw new Error(
        `${saved.name} was already saved. Close this form, refresh, and choose or edit that customer.`,
      );
    }
  }
  return requireSaved(data, error);
}

export async function updateCustomer(input: {
  id: string;
  name: string;
  phone?: string | null;
  address?: string | null;
}): Promise<Database["public"]["Tables"]["customers"]["Row"]> {
  const name = input.name.trim();
  if (!name) throw new Error("Customer name is required.");
  if (!input.id) throw new Error("Customer ID is required.");

  const { data, error } = await getSupabaseClient()
    .from("customers")
    .update({
      name,
      phone: input.phone ? input.phone.trim() : null,
      address: input.address ? input.address.trim() : null,
    })
    .eq("id", input.id)
    .select("id, name, phone, address, created_at")
    .single();

  return requireData(data, error);
}

export async function addDailySale(input: {
  id: string;
  customerId: string;
  saleUnit: "500g" | "1kg" | "bulk";
  quantity: number;
  ratePerUnit: number;
  amountPaid?: number;
  discount?: number;
  paymentMethod?: "cash" | "upi";
  saleDate?: string;
  notes?: string;
}): Promise<{
  id: string;
  total_amount: number;
  amount_paid: number;
  balance: number;
}> {
  if (!input.customerId) throw new Error("Select a customer.");
  if (!Number.isFinite(input.quantity) || input.quantity <= 0) {
    throw new Error("Quantity must be greater than zero.");
  }
  if (
    input.saleUnit !== "bulk" &&
    (!Number.isInteger(input.quantity) || input.quantity < 1)
  ) {
    throw new Error("Packet quantity must be a whole number.");
  }
  if (!Number.isFinite(input.ratePerUnit) || input.ratePerUnit < 0.01) {
    throw new Error("Rate per unit must be at least 0.01.");
  }
  if (
    !Number.isFinite(input.amountPaid ?? 0) ||
    (input.amountPaid ?? 0) < 0
  ) {
    throw new Error("Amount paid cannot be negative.");
  }
  const gross = billAmount(input.quantity, input.ratePerUnit);
  const discount = Math.round((input.discount ?? 0) * 100) / 100;
  if (!Number.isFinite(discount) || discount < 0 || discount > gross) {
    throw new Error("Discount must be between zero and the bill total.");
  }
  const { data, error } = await getSupabaseClient().rpc("add_sale_once", {
    p_id: input.id,
    p_customer_id: input.customerId,
    p_sale_unit: input.saleUnit,
    p_quantity: input.quantity,
    p_rate_per_unit: input.ratePerUnit,
    p_amount_paid: input.amountPaid ?? 0,
    p_sale_date: input.saleDate || getBusinessDate(),
    p_notes: input.notes?.trim() || null,
    p_discount: discount,
    p_payment_method: input.paymentMethod ?? "cash",
  });
  const result = requireSaved(data, error);
  const sale = result[0];
  if (!sale) throw new Error("Sale was not created.");
  return sale;
}

export async function fetchSale(saleId: string): Promise<SaleRecord> {
  const { data, error } = await getSupabaseClient()
    .from("sales")
    .select(SALE_COLUMNS)
    .eq("id", saleId)
    .single();
  return requireData(data, error);
}

export async function updateSale(input: {
  saleId: string;
  saleUnit: "500g" | "1kg" | "bulk";
  quantity: number;
  ratePerUnit: number;
  amountPaid?: number;
  discount?: number;
  paymentMethod?: "cash" | "upi";
  saleDate?: string;
  notes?: string;
}): Promise<{
  id: string;
  total_amount: number;
  amount_paid: number;
  balance: number;
}> {
  if (!input.saleId) throw new Error("Sale ID is required.");
  if (!Number.isFinite(input.quantity) || input.quantity <= 0) {
    throw new Error("Quantity must be greater than zero.");
  }
  if (
    input.saleUnit !== "bulk" &&
    (!Number.isInteger(input.quantity) || input.quantity < 1)
  ) {
    throw new Error("Packet quantity must be a whole number.");
  }
  if (!Number.isFinite(input.ratePerUnit) || input.ratePerUnit < 0.01) {
    throw new Error("Rate per unit must be at least 0.01.");
  }
  const gross = billAmount(input.quantity, input.ratePerUnit);
  const discount = Math.round((input.discount ?? 0) * 100) / 100;
  if (!Number.isFinite(discount) || discount < 0 || discount > gross) {
    throw new Error("Discount must be between zero and the bill total.");
  }
  if (!Number.isFinite(input.amountPaid ?? 0) || (input.amountPaid ?? 0) < 0) {
    throw new Error("Amount paid cannot be negative.");
  }

  const { data, error } = await getSupabaseClient().rpc("update_sale", {
    p_sale_id: input.saleId,
    p_sale_unit: input.saleUnit,
    p_quantity: input.quantity,
    p_rate_per_unit: input.ratePerUnit,
    p_amount_paid: input.amountPaid ?? 0,
    p_discount: discount,
    p_payment_method: input.paymentMethod ?? "cash",
    p_sale_date: input.saleDate || getBusinessDate(),
    p_notes: input.notes?.trim() || null,
  });
  const result = requireData(data, error);
  const sale = result[0];
  if (!sale) throw new Error("Sale was not updated.");
  return sale;
}

export async function cancelSale(
  saleId: string,
  reason?: string,
  cashAction?: "refunded" | "keep",
): Promise<void> {
  if (!saleId) throw new Error("Sale ID is required.");
  const { error } = await getSupabaseClient().rpc("cancel_sale", {
    p_sale_id: saleId,
    p_reason: reason?.trim() || null,
    p_cash_action: cashAction ?? null,
  });
  if (error) throw toError(error);
}

export async function deleteCustomer(customerId: string): Promise<void> {
  const { error } = await getSupabaseClient().rpc("delete_customer", {
    p_customer_id: customerId,
  });
  if (error) throw toError(error);
}

export async function deletePayment(paymentId: string): Promise<void> {
  const { error } = await getSupabaseClient().rpc("delete_payment", {
    p_payment_id: paymentId,
  });
  if (error) throw toError(error);
}

export async function deleteStockEntry(entryId: string): Promise<void> {
  // .select().single() turns "nothing was deleted" into an error.
  const { error } = await getSupabaseClient()
    .from("stock_entries")
    .delete()
    .eq("id", entryId)
    .select("id")
    .single();
  if (error) throw toError(error);
}

/** Sales from `since` (YYYY-MM-DD) onwards, or every sale when it is null. */
export async function fetchSalesHistory(
  since: string | null,
): Promise<SaleRecord[]> {
  const supabase = getSupabaseClient();
  const result = await fetchAllPages<SaleRecord>(async (from, to) => {
    let query = supabase
      .from("sales")
      .select(SALE_COLUMNS, { count: from === 0 ? "exact" : undefined });
    if (since) query = query.gte("sale_date", since);
    return await query
      .order("sale_date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to);
  }, Infinity);
  if (!result.complete) {
    throw new Error("Some sales did not load. Tap refresh to try again.");
  }
  return result.rows;
}

export async function fetchDashboardStats(
  saleDate: string,
): Promise<DashboardStats> {
  const { data, error } = await getSupabaseClient().rpc(
    "fetch_dashboard_stats",
    { p_sale_date: saleDate },
  );
  const [stats] = requireData(data, error);
  if (!stats) throw new Error("Dashboard statistics were not returned.");
  return {
    todaysSale: Number(stats.todays_sale),
    todaysCashCollected: Number(stats.todays_cash_collected),
  };
}

export async function recordStandalonePayment(input: {
  id: string;
  customerId: string;
  amount: number;
  paymentDate?: string;
  paidAt?: string;
  paymentMethod?: PaymentMethod;
  reference?: string;
  notes?: string;
}): Promise<string> {
  if (!input.customerId) throw new Error("Select a customer.");
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error("Payment must be greater than zero.");
  }
  if (
    input.paymentMethod &&
    !["cash", "upi", "bank", "other"].includes(input.paymentMethod)
  ) {
    throw new Error("Select a valid payment method.");
  }

  const { data, error } = await getSupabaseClient().rpc(
    "record_customer_payment",
    {
      p_id: input.id,
      p_customer_id: input.customerId,
      p_amount: Math.round(input.amount * 100) / 100,
      p_payment_date:
        input.paymentDate || getBusinessDate(),
      p_notes: input.notes?.trim() || null,
      p_payment_method: input.paymentMethod ?? "cash",
      p_reference: input.reference?.trim() || null,
      p_paid_at: input.paidAt || new Date().toISOString(),
    },
  );
  return requireSaved(data, error);
}

export async function setOpeningBalance(input: {
  customerId: string;
  amount: number;
  effectiveDate?: string;
  notes?: string;
}): Promise<string> {
  if (!input.customerId) throw new Error("Select a customer.");
  if (!Number.isFinite(input.amount) || input.amount < 0) {
    throw new Error("Opening balance cannot be negative.");
  }

  const { data, error } = await getSupabaseClient().rpc(
    "set_customer_opening_balance",
    {
      p_customer_id: input.customerId,
      p_amount: Math.round(input.amount * 100) / 100,
      p_effective_date:
        input.effectiveDate || getBusinessDate(),
      p_notes: input.notes?.trim() || null,
    },
  );
  return requireData(data, error);
}

export async function fetchCustomerLedger(
  customerId: string,
): Promise<LedgerEntry[]> {
  const supabase = getSupabaseClient();
  const [salesResult, paymentsResult, openingResult] = await Promise.all([
    fetchAllPages(
      async (from, to) =>
        await supabase
          .from("sales")
          .select(
            "id, sale_date, quantity_kg, unit_price, sale_unit, sale_quantity, rate_per_unit, total_amount, amount_paid, overpaid_amount, credit_applied, balance, notes, payment_method, status, created_at",
            { count: from === 0 ? "exact" : undefined },
          )
          .eq("customer_id", customerId)
          .order("id")
          .range(from, to),
      Infinity,
    ),
    fetchAllPages(
      async (from, to) =>
        await supabase
          .from("payments")
          .select(
            "id, payment_date, amount, notes, payment_method, reference, paid_at, created_at",
            { count: from === 0 ? "exact" : undefined },
          )
          .eq("customer_id", customerId)
          .order("id")
          .range(from, to),
      Infinity,
    ),
    supabase
      .from("customer_opening_balances")
      .select("id, amount, effective_date, notes, created_at")
      .eq("customer_id", customerId)
      .maybeSingle(),
  ]);
  // A missing row would make every running balance after it wrong.
  if (openingResult.error) throw toError(openingResult.error);
  if (!salesResult.complete || !paymentsResult.complete) {
    throw new Error("Some history did not load. Tap refresh to try again.");
  }
  const sales = salesResult.rows;
  const payments = paymentsResult.rows;
  const opening = openingResult.data;

  const entries: LedgerEntry[] = [
    ...(opening && Number(opening.amount) > 0
      ? [
          {
            id: opening.id,
            kind: "opening" as const,
            date: opening.effective_date,
            description:
              opening.notes ||
              "Opening balance carried forward from the previous ledger",
            quantity_kg: null,
            unit_price: null,
            sale_unit: null,
            sale_quantity: null,
            rate_per_unit: null,
            overpaid_amount: null,
            credit_applied: null,
            debit: Number(opening.amount),
            credit: 0,
            balance: 0,
            payment_method: null,
            reference: null,
            paid_at: opening.created_at,
            created_at: opening.created_at,
          },
        ]
      : []),
    ...sales
      .filter((sale) => sale.status === "completed")
      .map((sale): LedgerEntry => ({
        id: sale.id,
        kind: "sale",
        date: sale.sale_date,
        description: sale.notes || "Cane sugar sale",
        quantity_kg: Number(sale.quantity_kg),
        unit_price: Number(sale.unit_price),
        sale_unit: sale.sale_unit,
        sale_quantity: Number(sale.sale_quantity),
        rate_per_unit: Number(sale.rate_per_unit),
        overpaid_amount: Number(sale.overpaid_amount),
        credit_applied: Number(sale.credit_applied),
        debit: Number(sale.total_amount),
        credit: Number(sale.amount_paid) + Number(sale.overpaid_amount),
        balance: Number(sale.balance),
        payment_method: sale.payment_method,
        reference: null,
        paid_at: sale.created_at,
        created_at: sale.created_at,
      })),
    ...payments.map((payment): LedgerEntry => ({
      id: payment.id,
      kind: "payment",
      date: payment.payment_date,
      description: payment.notes || "Customer payment received",
      quantity_kg: null,
      unit_price: null,
      sale_unit: null,
      sale_quantity: null,
      rate_per_unit: null,
      overpaid_amount: null,
      credit_applied: null,
      debit: 0,
      credit: Number(payment.amount),
      balance: 0,
      payment_method: payment.payment_method,
      reference: payment.reference,
      paid_at: payment.paid_at,
      created_at: payment.created_at,
    })),
  ];

  const chronological = entries.sort(
    (left, right) =>
      left.date.localeCompare(right.date) ||
      // The payment form has no seconds, so compare minutes. Otherwise a payment
      // in the same minute as its sale is listed before the sale.
      left.paid_at.slice(0, 16).localeCompare(right.paid_at.slice(0, 16)) ||
      left.created_at.localeCompare(right.created_at),
  );
  let runningBalance = 0;
  return chronological
    .map((entry) => {
      runningBalance += entry.debit - entry.credit;
      return { ...entry, balance: runningBalance };
    })
    .reverse();
}

const STOCK_UNITS: StockUnit[] = ["500g", "1kg", "bulk"];

function emptyStockUnit(unit: StockUnit): StockUnitSummary {
  return {
    unit,
    added: 0,
    sold: 0,
    remaining: 0,
    trackingSince: null,
    lastEntry: null,
    soldSinceLastEntry: 0,
  };
}

export async function fetchStockOverview(): Promise<StockOverview> {
  const supabase = getSupabaseClient();
  const [entriesResult, salesResult] = await Promise.all([
    fetchAllPages<StockEntry>(async (from, to) =>
      await supabase
        .from("stock_entries")
        .select("id, stock_unit, quantity, added_on, note, created_at", {
          count: from === 0 ? "exact" : undefined,
        })
        .order("added_on", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to),
    ).catch((error: unknown) => handleMissingTable<StockEntry>(error)),
    supabase.rpc("fetch_stock_sold"),
  ]);

  // Newest first, independent of the order the API returned.
  const entries = [...(entriesResult?.rows ?? [])].sort(
    (left, right) =>
      right.added_on.localeCompare(left.added_on) ||
      right.created_at.localeCompare(left.created_at),
  );
  const sales = requireData(salesResult.data, salesResult.error);
  const available = entriesResult !== null;
  const warnings: string[] = [];

  if (!entriesResult) {
    warnings.push(
      "Stock tracking is not set up yet. Apply supabase/migrations/20261023000000_stock_entries.sql to your Supabase project.",
    );
  }
  if (entriesResult && !entriesResult.complete) {
    warnings.push(
      "Stock entries exceed the dashboard safety limit; stock totals may be incomplete.",
    );
  }
  const units = Object.fromEntries(
    STOCK_UNITS.map((unit) => [unit, emptyStockUnit(unit)]),
  ) as Record<StockUnit, StockUnitSummary>;

  for (const entry of entries) {
    units[entry.stock_unit].added += Number(entry.quantity);
  }

  // Only sales recorded from the first stock update for a packet size are
  // deducted, so sales that happened before stock tracking started do not
  // create a false negative balance.
  for (const unit of STOCK_UNITS) {
    const firstEntry = [...entries]
      .reverse()
      .find((entry) => entry.stock_unit === unit);
    units[unit].trackingSince = firstEntry?.added_on ?? null;
  }
  for (const sale of sales) {
    const since = units[sale.sale_unit].trackingSince;
    if (since && sale.sale_date >= since) {
      units[sale.sale_unit].sold += Number(sale.sale_quantity);
    }
  }

  for (const unit of STOCK_UNITS) {
    const summary = units[unit];
    summary.remaining = summary.added - summary.sold;
    summary.lastEntry =
      entries.find((entry) => entry.stock_unit === unit) ?? null;
  }

  const soldSinceByEntry: Record<string, number> = {};
  for (const entry of entries) {
    soldSinceByEntry[entry.id] = sales.reduce(
      (sum, sale) =>
        sale.sale_unit === entry.stock_unit &&
        sale.sale_date >= entry.added_on
          ? sum + Number(sale.sale_quantity)
          : sum,
      0,
    );
  }
  for (const unit of STOCK_UNITS) {
    const lastEntry = units[unit].lastEntry;
    units[unit].soldSinceLastEntry = lastEntry
      ? soldSinceByEntry[lastEntry.id] ?? 0
      : 0;
  }

  return {
    available,
    entries,
    units,
    totalStockedPackets: units["500g"].added + units["1kg"].added,
    totalSoldPackets: units["500g"].sold + units["1kg"].sold,
    packetsInHand: units["500g"].remaining + units["1kg"].remaining,
    bulkRemaining: units.bulk.remaining,
    lastEntry: entries[0] ?? null,
    soldSinceByEntry,
    warning: warnings.length ? warnings.join(" ") : null,
  };
}

export async function addStockEntry(input: {
  id: string;
  stockUnit: StockUnit;
  quantity: number;
  addedOn?: string;
  note?: string;
}): Promise<StockEntry> {
  if (!STOCK_UNITS.includes(input.stockUnit)) {
    throw new Error("Select a valid stock type.");
  }
  if (!Number.isFinite(input.quantity) || input.quantity <= 0) {
    throw new Error("Stock quantity must be greater than zero.");
  }
  if (input.stockUnit !== "bulk" && !Number.isInteger(input.quantity)) {
    throw new Error("Packet quantity must be a whole number.");
  }

  const row = {
    id: input.id,
    stock_unit: input.stockUnit,
    quantity: input.quantity,
    added_on: input.addedOn || getBusinessDate(),
    note: input.note?.trim() || null,
  };
  const { data, error } = await getSupabaseClient()
    .from("stock_entries")
    .insert(row)
    .select("id, stock_unit, quantity, added_on, note, created_at")
    .single();

  if (error?.code === "23505") {
    // An earlier try with this id was saved.
    const saved = await getSupabaseClient()
      .from("stock_entries")
      .select("id, stock_unit, quantity, added_on, note, created_at")
      .eq("id", input.id)
      .single();
    const entry = requireSaved(saved.data, saved.error);
    if (
      entry.stock_unit === row.stock_unit &&
      Number(entry.quantity) === row.quantity &&
      entry.added_on === row.added_on &&
      entry.note === row.note
    ) {
      return entry;
    }
    throw new Error(
      "This stock entry was already saved with the earlier details. Close this form, refresh, and check the stock history.",
    );
  }
  return requireSaved(data, error);
}

export type DayClosing =
  Database["public"]["Functions"]["fetch_day_closing"]["Returns"];

export async function fetchDayClosing(date: string): Promise<DayClosing> {
  const { data, error } = await getSupabaseClient().rpc("fetch_day_closing", {
    p_date: date,
    p_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
  return requireData(data, error);
}

export type ShopSettings = { upi_id: string; upi_name: string };

export async function fetchShopSettings(): Promise<ShopSettings | null> {
  const { data, error } = await getSupabaseClient()
    .from("shop_settings")
    .select("upi_id, upi_name")
    .maybeSingle();
  if (error) throw toError(error);
  return data;
}

export async function saveShopSettings(
  settings: ShopSettings,
): Promise<ShopSettings> {
  const upi_id = settings.upi_id.trim();
  const upi_name = settings.upi_name.trim();
  if (!/^[A-Za-z0-9._-]{2,100}@[A-Za-z][A-Za-z0-9.-]{1,60}$/.test(upi_id)) {
    throw new Error("Enter a valid UPI ID, like name@bank.");
  }
  if (!upi_name) throw new Error("Enter the name on the bank account.");
  const { data, error } = await getSupabaseClient()
    .from("shop_settings")
    .upsert({ id: true, upi_id, upi_name })
    .select("upi_id, upi_name")
    .single();
  return requireData(data, error);
}
