"use client";

import {
  ArrowLeft,
  ArrowUpRight,
  Ban,
  Banknote,
  BookOpen,
  Boxes,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  CircleHelp,
  Download,
  Edit,
  Eye,
  HandCoins,
  IndianRupee,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  Menu,
  MessageCircle,
  MoreVertical,
  Phone,
  Plus,
  PackagePlus,
  Printer,
  QrCode,
  ReceiptIndianRupee,
  RefreshCw,
  Search,
  Settings,
  ShoppingBag,
  SlidersHorizontal,
  Trash2,
  Users,
  Wallet,
  X,
} from "lucide-react";
import {
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import qrcode from "qrcode-generator";
import {
  addCustomer,
  addBill,
  addExpense,
  addStockEntry,
  billAmount,
  cancelSale,
  deleteCustomer,
  deletePayment,
  deleteStockEntry,
  fetchCustomerLedger,
  fetchDayClosing,
  fetchBill,
  fetchExpenses,
  fetchProfit,
  groupBills,
  setBuyingPrice,
  deleteExpense,
  fetchSalesHistory,
  fetchShopSettings,
  fetchStockOverview,
  getBusinessDate,
  getSupabaseClient,
  newRequestId,
  recordStandalonePayment,
  saveShopSettings,
  setOpeningBalance,
  updateSale,
  type Customer,
  type CustomerSummaryResult,
  type DailyTotals,
  type DayClosing,
  type LedgerEntry,
  type PaymentMethod,
  type Bill,
  type BillItem,
  type Expense,
  type Profit,
  type SaleRecord,
  type ShopSettings,
  type StockEntry,
  type StockOverview,
  type StockUnit,
} from "@/lib/supabase";
import { dateLocale, setLanguage, t, useLanguage, type Language } from "@/lib/i18n";
import {
  createCustomer,
  editCustomer,
  getCustomersWithBalance,
} from "@/lib/db";

const money = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const moneyWhole = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

function formatMoney(amount: number) {
  const rounded = Math.round(amount * 100) / 100;
  return Number.isInteger(rounded)
    ? moneyWhole.format(rounded)
    : money.format(rounded);
}

function formatOptionalMoney(amount: number | null) {
  return amount === null ? t("Unavailable") : formatMoney(amount);
}

/** Running balance in plain words: positive = customer owes, negative = advance. */
function formatSignedBalance(amount: number) {
  const rounded = Math.round(amount * 100) / 100;
  if (rounded > 0) return t("{amount} due", { amount: formatMoney(rounded) });
  if (rounded < 0) return t("{amount} advance", { amount: formatMoney(Math.abs(rounded)) });
  return t("Settled");
}

function formatMetric(
  amount: number | null | undefined,
  loading: boolean,
  stale: boolean,
  countUp = false,
) {
  if (loading) {
    return (
      <span
        role="img"
        aria-label={t("Loading…")}
        className="skeleton inline-block h-[0.8em] w-[4em] max-w-full rounded-md bg-current align-middle"
      />
    );
  }
  if (stale || amount == null) return t("Unavailable");
  return countUp ? <CountUp amount={amount} /> : formatMoney(amount);
}

/** Set after the first count, so it runs once per app open and not on refresh. */
let countUpDone = false;

function CountUp({ amount }: { amount: number }) {
  const [progress, setProgress] = useState(() =>
    countUpDone || window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 1
      : 0,
  );

  useEffect(() => {
    if (countUpDone) return;
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const next = Math.min(1, Math.max(0, (now - start) / 500));
      setProgress((current) => Math.max(current, next));
      if (next < 1) frame = requestAnimationFrame(step);
      else countUpDone = true;
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  if (progress === 1) return formatMoney(amount);
  return formatMoney(Math.round(amount * (1 - (1 - progress) ** 3)));
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(dateLocale(), {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(`${value.slice(0, 10)}T00:00:00`));
}

function formatShortDate(value: string) {
  const date = value.slice(0, 10);
  if (date === getBusinessDate()) return t("Today");
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (date === getBusinessDate(yesterday)) return t("Yesterday");
  return new Intl.DateTimeFormat(dateLocale(), { day: "numeric", month: "short" }).format(
    new Date(`${date}T12:00:00`),
  );
}

function formatBusinessDate(value: string) {
  return new Intl.DateTimeFormat(dateLocale(), {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(`${value.slice(0, 10)}T12:00:00`));
}

function today() {
  return getBusinessDate();
}

function localDateTimeInputValue(date = new Date()) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function safeWhatsAppPhone(phone: string | null) {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  if (digits.startsWith("0") && digits.length === 11) return `91${digits.slice(1)}`;
  if (digits.length >= 11 && digits.length <= 15) return digits;
  return "";
}

/** The Sales page loads this many days first; "Show all" loads the rest. */
const RECENT_SALES_DAYS = 90;

const SALE_SAVED = "Sale saved ✓";

const NAV_ITEMS = [
  { tab: "overview", label: "Home", short: "Home", title: "Home", icon: LayoutDashboard },
  { tab: "customers", label: "Customers", short: "People", title: "Customers", icon: Users },
  { tab: "payments", label: "Dues & Payments", short: "Dues", title: "Dues & Payments", icon: HandCoins },
  { tab: "sales", label: "Sales", short: "Sales", title: "Sales", icon: ShoppingBag },
  { tab: "stock", label: "Stock", short: "Stock", title: "Stock", icon: Boxes },
  { tab: "expenses", label: "Expenses & Profit", short: "Expenses", title: "Expenses & Profit", icon: ReceiptIndianRupee },
] as const;

/** Pages that share the "Sales" button of the bottom menu, as tabs. */
const SALES_TABS = ["sales", "stock", "expenses"] as const;

type CustomerStatusFilter = "all" | "due" | "advance" | "settled" | "no-sales";

function matchesCustomerStatus(
  customer: Customer,
  filter: CustomerStatusFilter,
): boolean {
  const pending = customer.pending_balance;
  const advance = customer.advance_balance;
  const activity = (customer.total_billed ?? 0) + (customer.opening_balance ?? 0);
  switch (filter) {
    case "due":
      return pending !== null && pending > 0;
    case "advance":
      return advance !== null && advance > 0;
    case "settled":
      return (
        pending === 0 && (advance === 0 || advance === null) && activity > 0
      );
    case "no-sales":
      return (
        (customer.total_billed === null && pending === null) ||
        (customer.total_billed !== null && activity === 0)
      );
    default:
      return true;
  }
}

type ModalKind =
  | "customer"
  | "edit-customer"
  | "sale"
  | "edit-sale"
  | "cancel-sale"
  | "receipt"
  | "payment"
  | "ledger"
  | "reminder"
  | "opening-balance"
  | "stock"
  | "day-closing"
  | "expense"
  | "shop-settings"
  | null;

type Question = {
  title: string;
  detail: string;
  yes: string;
  no: string;
  answer: (yes: boolean) => void;
};

/** Chrome's install event; not in TypeScript's DOM types. */
type InstallPrompt = Event & { prompt: () => Promise<unknown> };

export default function Home() {
  const language = useLanguage();
  // Kept here, not in the menu: the browser may offer this before sign-in.
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt | null>(null);
  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPrompt);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);
  const [configured, setConfigured] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [dashboardData, setDashboardData] =
    useState<CustomerSummaryResult | null>(null);
  const [businessDate, setBusinessDate] = useState(today);
  const [dataStale, setDataStale] = useState(false);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<CustomerStatusFilter>("all");
  const [modal, setModal] = useState<ModalKind>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [selectedSale, setSelectedSale] = useState<Bill | null>(null);
  // Empty: cancel the whole bill. Otherwise the one item to cancel.
  const [cancelItemId, setCancelItemId] = useState("");
  // Changes when saved data may have changed the profit page.
  const [moneyVersion, setMoneyVersion] = useState(0);
  const [saleFormCustomerId, setSaleFormCustomerId] = useState("");
  const [viewingCustomer, setViewingCustomer] = useState<Customer | null>(null);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [ledgerInitialKind, setLedgerInitialKind] = useState<
    "all" | "sale" | "payment" | "opening"
  >("all");
  const [salesHistory, setSalesHistory] = useState<SaleRecord[]>([]);
  const [salesHistoryLoading, setSalesHistoryLoading] = useState(false);
  const [salesHistoryError, setSalesHistoryError] = useState("");
  const [showAllSales, setShowAllSales] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [savedSale, setSavedSale] = useState<Bill | null>(null);
  const [activeTab, setActiveTab] = useState<
    (typeof NAV_ITEMS)[number]["tab"]
  >("overview");
  const [mobileMenu, setMobileMenu] = useState(false);

  const [shop, setShop] = useState<ShopSettings | null>(null);
  const [stock, setStock] = useState<StockOverview | null>(null);
  const [stockLoading, setStockLoading] = useState(false);
  const [stockError, setStockError] = useState("");

  useEffect(() => {
    let supabase: ReturnType<typeof getSupabaseClient>;
    try {
      supabase = getSupabaseClient();
    } catch (error) {
      setConfigured(false);
      setAuthError(
        error instanceof Error ? error.message : "Supabase configuration is missing.",
      );
      setAuthLoading(false);
      return;
    }

    void supabase.auth.getSession().then(({ data, error }) => {
      if (error) setAuthError(error.message);
      setAuthenticated(Boolean(data.session));
      setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setAuthenticated(Boolean(session));
      setAuthError("");
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!successMessage) return;
    // Android only: iPhone browsers have no vibration.
    navigator.vibrate?.(30);
    const timer = window.setTimeout(
      () => setSuccessMessage(""),
      // Longer after a sale: there is a "Send bill" button to tap.
      successMessage === SALE_SAVED ? 10_000 : 4500,
    );
    return () => window.clearTimeout(timer);
  }, [successMessage]);

  // Keep "today" correct when the app stays open past midnight: if the
  // dashboard was showing the old today, move it to the new day.
  const knownToday = useRef(today());
  const [, setDayTick] = useState(0);
  useEffect(() => {
    const checkDay = () => {
      const now = today();
      if (now === knownToday.current) return;
      const previous = knownToday.current;
      knownToday.current = now;
      setBusinessDate((current) => (current === previous ? now : current));
      setDayTick((tick) => tick + 1);
    };
    const interval = window.setInterval(checkDay, 60_000);
    document.addEventListener("visibilitychange", checkDay);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", checkDay);
    };
  }, []);

  const refreshCustomers = useCallback(async () => {
    setDataLoading(true);
    setDataError("");
    setDataStale(false);
    try {
      const result = await getCustomersWithBalance();
      setCustomers(result.customers);
      setDashboardData(result);
      // Keep any open customer profile or details modal in sync with the
      // freshly calculated billed / paid / pending balances.
      setViewingCustomer((current) =>
        current
          ? (result.customers.find((customer) => customer.id === current.id) ??
            current)
          : current,
      );
      setSelectedCustomer((current) =>
        current
          ? (result.customers.find((customer) => customer.id === current.id) ??
            current)
          : current,
      );
      return true;
    } catch (error) {
      setDataStale(true);
      setDataError(
        error instanceof Error ? error.message : t("Unable to load customer records."),
      );
      return false;
    } finally {
      setDataLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authenticated) return;
    void refreshCustomers();
    // Only the payment QR needs this; without it the form says how to set it.
    void fetchShopSettings().then(setShop, () => {});
  }, [authenticated, refreshCustomers]);

  const refreshStock = useCallback(async () => {
    setStockLoading(true);
    setStockError("");
    try {
      setStock(await fetchStockOverview());
    } catch (error) {
      setStockError(
        error instanceof Error ? error.message : t("Unable to load stock records."),
      );
    } finally {
      setStockLoading(false);
    }
  }, []);

  useEffect(() => {
    if (
      authenticated &&
      (activeTab === "stock" || activeTab === "overview") &&
      !stock
    ) {
      void refreshStock();
    }
  }, [authenticated, activeTab, stock, refreshStock]);

  const refreshSalesHistory = useCallback(async () => {
    setSalesHistoryLoading(true);
    setSalesHistoryError("");
    try {
      const since = new Date();
      since.setDate(since.getDate() - RECENT_SALES_DAYS);
      setSalesHistory(
        await fetchSalesHistory(showAllSales ? null : getBusinessDate(since)),
      );
    } catch (error) {
      setSalesHistoryError(
        error instanceof Error ? error.message : t("Unable to load sales history."),
      );
    } finally {
      setSalesHistoryLoading(false);
    }
  }, [showAllSales]);

  useEffect(() => {
    if (authenticated && activeTab === "sales") void refreshSalesHistory();
  }, [authenticated, activeTab, refreshSalesHistory]);

  // The profile page and the ledger window share `ledger`. Only the customer
  // opened last may fill it, so a slow reply for another customer is dropped.
  const ledgerCustomerId = useRef<string | null>(null);
  const ledgerRequest = useRef(0);

  async function loadLedger(customerId: string): Promise<boolean> {
    const request = ++ledgerRequest.current;
    try {
      const entries = await fetchCustomerLedger(customerId);
      if (request === ledgerRequest.current) setLedger(entries);
      return true;
    } catch (error) {
      if (request === ledgerRequest.current) {
        setFormError(
          error instanceof Error
            ? error.message
            : t("Unable to load transaction history."),
        );
      }
      return false;
    } finally {
      if (request === ledgerRequest.current) setLedgerLoading(false);
    }
  }

  function openLedgerFor(customerId: string) {
    ledgerCustomerId.current = customerId;
    setLedger([]);
    setLedgerLoading(true);
    void loadLedger(customerId);
  }

  /** Reload the ledger on screen, if it belongs to this customer (or any). */
  async function reloadLedger(customerId = ledgerCustomerId.current) {
    if (!customerId || ledgerCustomerId.current !== customerId) return true;
    return loadLedger(customerId);
  }

  async function refreshSaleData() {
    const customersRefreshed = await refreshCustomers();
    // Other tabs reload the sales list when it is opened.
    if (activeTab === "sales") await refreshSalesHistory();
    if (stock || activeTab === "stock" || activeTab === "overview") {
      await refreshStock();
    }
    void reloadLedger();
    setMoneyVersion((version) => version + 1);
    return customersRefreshed;
  }

  const visibleCustomers = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return customers.filter((customer) => {
      const matchesQuery =
        !normalizedQuery ||
        [customer.name, customer.phone ?? "", customer.address ?? ""]
          .join(" ")
          .toLowerCase()
          .includes(normalizedQuery);
      if (!matchesQuery) return false;

      return matchesCustomerStatus(customer, statusFilter);
    });
  }, [customers, query, statusFilter]);

  const statusCounts = useMemo(() => {
    const counts: Record<Exclude<CustomerStatusFilter, "all">, number> = {
      due: 0,
      advance: 0,
      settled: 0,
      "no-sales": 0,
    };
    for (const customer of customers) {
      for (const key of Object.keys(counts) as (keyof typeof counts)[]) {
        if (matchesCustomerStatus(customer, key)) counts[key] += 1;
      }
    }
    return counts;
  }, [customers]);

  const activeCustomer = useMemo(() => {
    if (!viewingCustomer) return null;
    return (
      customers.find((customer) => customer.id === viewingCustomer.id) ??
      viewingCustomer
    );
  }, [customers, viewingCustomer]);

  const dailyTotals: DailyTotals | undefined =
    dashboardData?.dailyTotals[businessDate];
  // Also before the first request starts, or "Unavailable" flashes.
  const homeLoading = dataLoading || (!dashboardData && !dataError);
  const dailySales = dashboardData ? dailyTotals?.sales ?? 0 : null;
  const dailyCollection = dashboardData ? dailyTotals?.collection ?? 0 : null;

  const savedSaleWhatsAppUrl = savedSale
    ? getBillWhatsAppUrl(
        savedSale,
        customers.find((customer) => customer.id === savedSale.customer_id),
      )
    : null;

  // Columns of the bottom menu; 2 is the + button. Stock is a tab inside Sales.
  const navColumn = { overview: 0, customers: 1, payments: 3, sales: 4, stock: 4, expenses: 4 }[activeTab];

  const cancelTarget = selectedSale?.items.find((item) => item.id === cancelItemId);
  const cancelMoney =
    Number((cancelTarget ?? selectedSale)?.amount_paid ?? 0) +
    Number((cancelTarget ?? selectedSale)?.overpaid_amount ?? 0);

  const monthKey = businessDate.slice(0, 7);
  const monthLabel = new Intl.DateTimeFormat(dateLocale(), {
    month: "short",
    year: "numeric",
  }).format(new Date(`${monthKey}-01T12:00:00`));
  const monthlySales =
    dashboardData && !dataStale
      ? Object.entries(dashboardData.dailyTotals).reduce(
          (sum, [date, totals]) =>
            date.startsWith(monthKey) ? sum + totals.sales : sum,
          0,
        )
      : null;

  async function handleSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthBusy(true);
    setAuthError("");
    try {
      const { error } = await getSupabaseClient().auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) throw error;
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : t("Unable to sign in."));
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleSignOut() {
    try {
      const { error } = await getSupabaseClient().auth.signOut();
      if (error) throw error;
    } catch (error) {
      setDataError(error instanceof Error ? error.message : "Unable to sign out.");
    }
  }

  // One id per opened form; see newRequestId.
  const requestId = useRef("");

  function openModal(kind: Exclude<ModalKind, null>, customer?: Customer) {
    setFormError("");
    setSuccessMessage("");
    setSelectedCustomer(customer ?? null);
    setSelectedSale(null);
    setSaleFormCustomerId("");
    requestId.current = newRequestId();
    formDirty.current = false;
    setModal(kind);
    if (kind === "ledger" && customer) {
      openLedgerFor(customer.id);
    }
  }

  function openLedger(
    customer: Customer,
    kind: "all" | "sale" | "payment" | "opening" = "all",
  ) {
    setLedgerInitialKind(kind);
    openModal("ledger", customer);
  }

  function openSaleModal(
    kind: "edit-sale" | "cancel-sale" | "receipt",
    sale: Bill,
  ) {
    if (kind === "edit-sale") {
      // Items are edited one at a time, from the bill.
      if (sale.items.length > 1) kind = "receipt";
      else sale = { ...sale.items[0], items: sale.items, partOfBill: sale.partOfBill };
    }
    setCancelItemId("");
    setFormError("");
    setSuccessMessage("");
    setSelectedCustomer(null);
    setSelectedSale(sale);
    formDirty.current = false;
    setModal(kind);
  }

  // Set once something is typed in the open form.
  const formDirty = useRef(false);

  const [question, setQuestion] = useState<Question | null>(null);

  /** Asks in the app's own popup; false when it is closed in any other way. */
  function ask(details: Omit<Question, "answer">) {
    return new Promise<boolean>((resolve) => {
      setQuestion({
        ...details,
        answer: (yes) => {
          setQuestion(null);
          resolve(yes);
        },
      });
    });
  }

  /** Close by back button, backdrop or Escape: easy to do by accident. */
  async function dismissModal() {
    // Escape and "back" reach the form too while the question is open.
    if (question) return question.answer(false);
    if (saving) return;
    if (
      formDirty.current &&
      !(await ask({
        title: t("Close without saving?"),
        detail: t("What you typed will be lost."),
        yes: t("Close"),
        no: t("Keep typing"),
      }))
    ) {
      return;
    }
    closeModal();
  }

  // Phone back button: close what is on top instead of leaving the app. While
  // anything is open, one extra history entry is there for "back" to use up.
  const layerOpen =
    authenticated &&
    (question !== null ||
      modal !== null ||
      mobileMenu ||
      viewingCustomer !== null ||
      activeTab !== "overview");
  const backEntry = useRef(false);
  const ignorePop = useRef(false);
  const [backPresses, setBackPresses] = useState(0);
  const goBack = useRef(() => {});
  goBack.current = () => {
    if (question) question.answer(false);
    else if (modal) void dismissModal();
    else if (mobileMenu) setMobileMenu(false);
    else if (viewingCustomer) closeCustomerPage();
    else setActiveTab("overview");
  };
  useEffect(() => {
    const onPopState = () => {
      if (ignorePop.current) {
        ignorePop.current = false;
        return;
      }
      if (!backEntry.current) return;
      backEntry.current = false;
      goBack.current();
      // Re-run the effect below even when nothing closed (saving, or "stay").
      setBackPresses((count) => count + 1);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);
  useEffect(() => {
    if (layerOpen && !backEntry.current) {
      window.history.pushState(null, "");
      backEntry.current = true;
    } else if (!layerOpen && backEntry.current) {
      // Closed from the screen: take our entry out again.
      backEntry.current = false;
      ignorePop.current = true;
      window.history.back();
    }
  }, [layerOpen, backPresses]);

  function closeModal() {
    if (saving) return;
    setModal(null);
    ledgerCustomerId.current = viewingCustomer?.id ?? null;
    setSelectedCustomer(null);
    setSelectedSale(null);
    setFormError("");
  }

  function openCustomerPage(customer: Customer) {
    setFormError("");
    setSuccessMessage("");
    setViewingCustomer(customer);
    openLedgerFor(customer.id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function goToTab(tab: (typeof NAV_ITEMS)[number]["tab"]) {
    setActiveTab(tab);
    setMobileMenu(false);
    if (viewingCustomer) closeCustomerPage();
    window.scrollTo({ top: 0 });
  }

  function closeCustomerPage() {
    setViewingCustomer(null);
    ledgerCustomerId.current = null;
    setLedger([]);
    setLedgerLoading(false);
    setFormError("");
  }

  async function handleNewCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    const form = new FormData(event.currentTarget);
    try {
      const createdCustomer = await createCustomer({
        id: requestId.current,
        name: String(form.get("name") ?? ""),
        phone: String(form.get("phone") ?? ""),
        address: String(form.get("address") ?? ""),
      });
      const refreshed = await refreshCustomers();
      setCustomers((current) => {
        if (current.some((customer) => customer.id === createdCustomer.id)) {
          return current;
        }
        return [
          ...current,
          {
            ...createdCustomer,
            total_billed: null,
            total_paid: null,
            pending_balance: null,
            advance_balance: null,
          },
        ].sort((left, right) => left.name.localeCompare(right.name));
      });
      setModal(null);
      setSuccessMessage(
        refreshed
          ? t("Customer added ✓")
          : "Customer added. Some balances did not load — tap refresh.",
      );
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Unable to add customer.");
    } finally {
      setSaving(false);
    }
  }

  async function handleEditCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedCustomer) return;
    setSaving(true);
    setFormError("");
    const form = new FormData(event.currentTarget);
    try {
      const updated = await editCustomer({
        id: selectedCustomer.id,
        name: String(form.get("name") ?? ""),
        phone: String(form.get("phone") ?? ""),
        address: String(form.get("address") ?? ""),
      });
      const refreshed = await refreshCustomers();
      setCustomers((current) =>
        current.map((cust) =>
          cust.id === updated.id
            ? {
                ...cust,
                name: updated.name,
                phone: updated.phone,
                address: updated.address,
              }
            : cust,
        ),
      );
      setModal(null);
      setSelectedCustomer(null);
      setSuccessMessage(
        refreshed
          ? t("Customer details updated successfully.")
          : t("Customer details updated."),
      );
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Unable to update customer details.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleNewSale(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    const form = new FormData(event.currentTarget);
    let createdCustomer: { id: string; name: string } | null = null;
    try {
      let customerId = String(form.get("customerId") ?? "");
      const items = JSON.parse(String(form.get("items"))) as BillItem[];
      if (!customerId) throw new Error("Select a customer.");
      if (customerId === "__new_customer__") {
        const phone = String(form.get("newCustomerPhone") ?? "").trim();
        if (phone && !/^\d{10}$/.test(phone)) {
          throw new Error("Enter a valid 10-digit phone number for the new customer.");
        }
        const customer = await addCustomer({
          id: requestId.current,
          name: String(form.get("newCustomerName") ?? ""),
          phone,
        });
        customerId = customer.id;
        createdCustomer = customer;
      }

      const savedId = await addBill({
        id: requestId.current,
        customerId,
        items,
        amountPaid: Number(form.get("amountPaid") || 0),
        discount: Number(form.get("discount") || 0),
        paymentMethod: form.get("paymentMethod") === "upi" ? "upi" : "cash",
        saleDate: String(form.get("saleDate") ?? today()),
        notes: String(form.get("notes") ?? ""),
      });
      const [customersRefreshed, savedRecord] = await Promise.all([
        refreshSaleData(),
        fetchBill(savedId).catch(() => null),
      ]);
      setSavedSale(savedRecord);
      setModal(null);
      setSuccessMessage(
        customersRefreshed
          ? SALE_SAVED
          : t("Saved, but the list did not reload. Tap refresh."),
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unable to record sale.";
      if (createdCustomer) {
        // The customer was saved before the sale failed. Switch the form to
        // that customer so a retry does not create a duplicate.
        await refreshCustomers();
        setSaleFormCustomerId(createdCustomer.id);
        setFormError(
          `${createdCustomer.name} was added as a customer, but the sale was not saved: ${message} Fix the details and save again.`,
        );
      } else {
        setFormError(message);
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleEditSale(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedSale) return;
    setSaving(true);
    setFormError("");
    const form = new FormData(event.currentTarget);
    try {
      const saleUnit = form.get("saleUnit");
      if (saleUnit !== "500g" && saleUnit !== "1kg" && saleUnit !== "bulk") {
        throw new Error("Select a valid packet weight.");
      }
      await updateSale({
        saleId: selectedSale.id,
        saleUnit,
        quantity: Number(form.get("quantity")),
        ratePerUnit: Number(form.get("ratePerUnit")),
        amountPaid: Number(form.get("amountPaid") || 0),
        discount: Number(form.get("discount") || 0),
        paymentMethod: form.get("paymentMethod") === "upi" ? "upi" : "cash",
        saleDate: String(form.get("saleDate") ?? selectedSale.sale_date),
        notes: String(form.get("notes") ?? ""),
      });
      const customersRefreshed = await refreshSaleData();
      setModal(null);
      setSelectedSale(null);
      setSuccessMessage(
        customersRefreshed
          ? t("Sale updated ✓")
          : t("Saved, but the list did not reload. Tap refresh."),
      );
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Unable to update sale.");
    } finally {
      setSaving(false);
    }
  }

  async function handleCancelSale(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedSale) return;
    setSaving(true);
    setFormError("");
    const form = new FormData(event.currentTarget);
    try {
      const cashAction = form.get("cashAction");
      await cancelSale(
        cancelItemId || (selectedSale.bill_id ?? selectedSale.id),
        !cancelItemId && selectedSale.bill_id !== null,
        String(form.get("reason") ?? ""),
        cashAction === "refunded" || cashAction === "keep"
          ? cashAction
          : undefined,
      );
      const customersRefreshed = await refreshSaleData();
      setModal(null);
      setSelectedSale(null);
      setSuccessMessage(
        customersRefreshed
          ? t("Sale cancelled ✓")
          : t("Saved, but the list did not reload. Tap refresh."),
      );
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Unable to cancel sale.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleNewPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    const form = new FormData(event.currentTarget);
    try {
      const paymentCustomerId = String(form.get("customerId") ?? "");
      const paymentAmount = Number(form.get("amount") || 0);
      const customerBeforePayment = customers.find(
        (customer) => customer.id === paymentCustomerId,
      );
      const dueBeforePayment = customerBeforePayment?.pending_balance ?? 0;
      const advanceAdded = Math.max(
        0,
        Math.round((paymentAmount - dueBeforePayment) * 100) / 100,
      );
      const paidAtValue = String(form.get("paidAt") ?? "");
      const paidAt = paidAtValue ? new Date(paidAtValue) : new Date();
      const paymentMethod = String(
        form.get("paymentMethod") ?? "cash",
      ) as PaymentMethod;
      await recordStandalonePayment({
        id: requestId.current,
        customerId: paymentCustomerId,
        amount: paymentAmount,
        paymentDate: paidAtValue
          ? paidAtValue.slice(0, 10)
          : today(),
        paidAt: paidAt.toISOString(),
        paymentMethod,
        reference: String(form.get("reference") ?? ""),
        notes: String(form.get("notes") ?? ""),
      });
      const customersRefreshed = await refreshCustomers();
      const ledgerRefreshed = await reloadLedger(paymentCustomerId);
      setModal(null);
      setSuccessMessage(
        !ledgerRefreshed
          ? "Payment saved ✓ (history did not reload — open the customer again)"
          : customersRefreshed
            ? advanceAdded > 0
              ? t("Payment saved ✓ {amount} kept as advance.", { amount: formatMoney(advanceAdded) })
              : t("Payment saved ✓")
            : t("Saved, but the list did not reload. Tap refresh."),
      );
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Unable to record payment.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteCustomer(customer: Customer) {
    if (
      saving ||
      !(await ask({
        title: t("Delete {name}?", { name: customer.name }),
        detail: t("Their cancelled sales are deleted too. This cannot be undone."),
        yes: t("Delete"),
        no: t("Cancel"),
      }))
    ) {
      return;
    }
    setSaving(true);
    setFormError("");
    try {
      await deleteCustomer(customer.id);
      closeCustomerPage();
      const refreshed = await refreshCustomers();
      setSuccessMessage(
        refreshed
          ? t("Customer deleted ✓")
          : t("Deleted, but the list did not reload. Tap refresh."),
      );
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Unable to delete the customer.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDeletePayment(entry: LedgerEntry) {
    if (
      saving ||
      !(await ask({
        title: t("Delete this {amount} payment?", { amount: formatMoney(entry.credit) }),
        detail: t("Received on {date}. The customer's due will go up by this amount.", { date: formatDate(entry.date) }),
        yes: t("Delete"),
        no: t("Cancel"),
      }))
    ) {
      return;
    }
    setSaving(true);
    setFormError("");
    try {
      await deletePayment(entry.id);
      const customersRefreshed = await refreshCustomers();
      await reloadLedger();
      setSuccessMessage(
        customersRefreshed
          ? t("Payment deleted ✓")
          : t("Deleted, but the list did not reload. Tap refresh."),
      );
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Unable to delete the payment.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteStock(entry: StockEntry) {
    if (
      saving ||
      !(await ask({
        title: t("Delete this stock entry?"),
        detail: t("{quantity} ({size}) added on {date}. Stock in hand will go down by this much.", { quantity: Number(entry.quantity), size: t(STOCK_UNIT_META[entry.stock_unit].shortLabel), date: formatDate(entry.added_on) }),
        yes: t("Delete"),
        no: t("Cancel"),
      }))
    ) {
      return;
    }
    setSaving(true);
    try {
      await deleteStockEntry(entry.id);
      setSuccessMessage("Stock entry deleted ✓");
      await refreshStock();
    } catch (error) {
      setStockError(
        error instanceof Error ? error.message : "Unable to delete the stock entry.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleAddExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    const form = new FormData(event.currentTarget);
    try {
      await addExpense({
        id: requestId.current,
        spentOn: String(form.get("spentOn") ?? today()),
        category: String(form.get("category") ?? "other"),
        amount: Number(form.get("amount")),
        paymentMethod: String(form.get("paymentMethod") ?? "cash") as PaymentMethod,
        note: String(form.get("note") ?? ""),
      });
      setModal(null);
      setSuccessMessage("Expense saved ✓");
      setMoneyVersion((version) => version + 1);
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Unable to save the expense.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteExpense(expense: Expense) {
    if (
      saving ||
      !(await ask({
        title: t("Delete this {amount} expense?", { amount: formatMoney(Number(expense.amount)) }),
        detail: `${expenseLabel(expense.category)} · ${formatDate(expense.spent_on)}`,
        yes: t("Delete"),
        no: t("Cancel"),
      }))
    ) {
      return;
    }
    setSaving(true);
    try {
      await deleteExpense(expense.id);
      setSuccessMessage("Expense deleted ✓");
      setMoneyVersion((version) => version + 1);
    } catch (error) {
      setDataError(
        error instanceof Error ? error.message : "Unable to delete the expense.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleShopSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    const form = new FormData(event.currentTarget);
    try {
      setShop(
        await saveShopSettings({
          upi_id: String(form.get("upiId") ?? ""),
          upi_name: String(form.get("upiName") ?? ""),
        }),
      );
      setModal(null);
      setSuccessMessage("Shop settings saved ✓");
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Unable to save the settings.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleOpeningBalance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    const form = new FormData(event.currentTarget);
    try {
      const customerId = String(form.get("customerId") ?? "");
      await setOpeningBalance({
        customerId,
        amount: Number(form.get("amount") || 0),
        effectiveDate: String(form.get("effectiveDate") ?? today()),
        notes: String(form.get("notes") ?? ""),
      });
      const refreshed = await refreshCustomers();
      void reloadLedger(customerId);
      setModal(null);
      setSelectedCustomer(null);
      setSuccessMessage(
        refreshed
          ? t("Old balance saved ✓")
          : t("Saved, but the list did not reload. Tap refresh."),
      );
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : "Unable to save the opening balance.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleAddStock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    const form = new FormData(event.currentTarget);
    const stockUnit = String(form.get("stockUnit") ?? "");
    try {
      if (stockUnit !== "500g" && stockUnit !== "1kg" && stockUnit !== "bulk") {
        throw new Error("Select a valid packet size.");
      }
      await addStockEntry({
        id: requestId.current,
        stockUnit: stockUnit as StockUnit,
        quantity: Number(form.get("quantity")),
        addedOn: String(form.get("addedOn") ?? today()),
        note: String(form.get("note") ?? ""),
        costPerUnit: form.get("costPerUnit") ? Number(form.get("costPerUnit")) : null,
      });
      setModal(null);
      setMoneyVersion((version) => version + 1);
      setSuccessMessage("Stock update saved. Current stock is refreshed below.");
      await refreshStock();
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Unable to save the stock update.",
      );
    } finally {
      setSaving(false);
    }
  }

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <LoaderCircle className="animate-spin text-[#285d42]" size={28} />
      </div>
    );
  }

  if (!configured || !authenticated) {
    return (
      <main className="flex min-h-screen items-center justify-center px-5 py-10">
        <section className="w-full max-w-[430px] rounded-[28px] border border-[#e9ebe6] bg-white p-8 shadow-[0_20px_70px_rgba(28,43,34,0.08)] sm:p-10">
          <BrandMark />
          <div className="mt-10">
            <h1 className="text-3xl font-bold tracking-[-0.04em]">
              {t("Welcome back")}
            </h1>
            <p className="mt-2 text-sm leading-6 text-[#5f6c63]">
              {t("Sign in to see your sales and dues.")}
            </p>
          </div>
          {configured ? (
            <form onSubmit={handleSignIn} className="mt-8 space-y-4">
              <label className="block text-sm font-medium text-[#37463a]">
                {t("Email address")}
                <input
                  className={inputClass}
                  type="email"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder={t("Email")}
                />
              </label>
              <label className="block text-sm font-medium text-[#37463a]">
                {t("Password")}
                <input
                  className={inputClass}
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder={t("Password")}
                />
              </label>
              {authError && <ErrorNotice>{t(authError)}</ErrorNotice>}
              <button className={`${primaryButton} w-full`} disabled={authBusy}>
                {authBusy ? <LoaderCircle className="animate-spin" size={17} /> : null}
                {t("Sign in")}
              </button>

            </form>
          ) : (
            <div className="mt-8">
              <ErrorNotice>{t(authError)}</ErrorNotice>
              <p className="mt-4 text-sm leading-6 text-[#5f6c63]">
                Copy{" "}
                <code className="rounded bg-[#f3f4f1] px-1.5 py-1">
                  .env.local.example
                </code>{" "}
                to{" "}
                <code className="rounded bg-[#f3f4f1] px-1.5 py-1">
                  .env.local
                </code>{" "}
                and replace the placeholders with your Supabase project URL and
                publishable anon key. Find them in your Supabase project API
                settings, then restart the development server. Do not use a
                service-role key here.
              </p>
            </div>
          )}
          <div className="mt-8">
            <LanguageSwitch language={language} />
          </div>
          <p className="mt-6 flex items-center gap-1.5 text-xs text-[#5f6c63]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#6da57a]" />
            {t("Your data is private and safe")}
          </p>
        </section>
      </main>
    );
  }

  return (
    <div className="min-h-screen">
      {mobileMenu && (
        <button
          type="button"
          aria-label={t("Close navigation")}
          className="fixed inset-0 z-30 bg-[#14241b]/35 lg:hidden"
          onClick={() => setMobileMenu(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[252px] flex-col border-r border-[#e9ebe6] bg-white px-5 py-6 transition-transform lg:translate-x-0 ${
          mobileMenu ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <BrandMark />
        <div className="mt-10">
          <p className="mb-3 px-3 text-xs font-semibold uppercase tracking-[0.2em] text-[#5f6c63]">
            {t("Workspace")}
          </p>
          {NAV_ITEMS.map(({ tab, label, icon: Icon }) => (
            <button
              key={tab}
              type="button"
              onClick={() => goToTab(tab)}
              aria-current={activeTab === tab && !activeCustomer ? "page" : undefined}
              className={`mt-1 flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm transition lg:py-2.5 ${
                activeTab === tab
                  ? "bg-[#eef4ee] font-semibold text-[#285d42]"
                  : "font-medium text-[#5f6c63] hover:bg-[#f7f8f5] hover:text-[#25372c]"
              }`}
            >
              <Icon size={18} strokeWidth={1.8} />
              {t(label)}
            </button>
          ))}
        </div>

        <div className="mt-auto">
          <LanguageSwitch language={language} />
          <div className="mt-4 rounded-2xl bg-[#f5f7f3] p-4">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-[#598365] shadow-sm">
              <CircleHelp size={18} />
            </div>
            <p className="mt-3 text-sm font-semibold text-[#25372c]">{t("Tip")}</p>
            <p className="mt-1 text-xs leading-5 text-[#5f6c63]">
              {t("Save every sale and payment the same day.")}
            </p>
          </div>
          <InstallButton prompt={installPrompt} onDone={() => setInstallPrompt(null)} />
          <button
            type="button"
            onClick={() => {
              setMobileMenu(false);
              openModal("shop-settings");
            }}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-[#5f6c63] hover:bg-[#f7f8f5] hover:text-[#25372c]"
          >
            <Settings size={17} />
            {t("Shop settings")}
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-[#5f6c63] hover:bg-[#f7f8f5] hover:text-[#25372c]"
          >
            <LogOut size={17} />
            {t("Sign out")}
          </button>
          <p className="mt-3 px-3 text-xs text-[#5f6c63]">Karumbu Ledger · v1.0</p>
        </div>
      </aside>

      <main className="min-h-screen lg:pl-[252px]">
        <header className="sticky top-0 z-20 border-b border-[#e9ebe6]/80 bg-[#f7f7f3]/85 px-4 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] backdrop-blur-xl sm:px-8 sm:py-4 lg:px-10">
          <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                aria-label={t("Open navigation")}
                className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#47574b] hover:bg-white active:bg-white lg:hidden"
                onClick={() => setMobileMenu(true)}
              >
                <Menu size={21} />
              </button>
              <div className="min-w-0">
                <h1 className="truncate text-[17px] font-bold tracking-[-0.02em] text-[#25372c] sm:text-xl">
                  கரும்பு சர்க்கரை
                </h1>
                <p className="hidden text-xs text-[#5f6c63] sm:block">
                  {t("Sales, dues & stock")}
                </p>
              </div>
            </div>
            <button
              type="button"
              aria-label={t("Refresh all data")}
              title={t("Refresh")}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#e2e6df] bg-white text-[#47574b] shadow-sm transition active:scale-95 disabled:opacity-60"
              disabled={dataLoading || salesHistoryLoading || stockLoading}
              onClick={() => void refreshSaleData()}
            >
              <RefreshCw
                size={17}
                className={dataLoading || salesHistoryLoading || stockLoading ? "animate-spin" : ""}
              />
            </button>
          </div>
        </header>

        <div className="mx-auto max-w-[1440px] px-4 pb-[calc(7rem+env(safe-area-inset-bottom))] pt-4 sm:px-8 sm:pt-8 lg:px-10 lg:pb-12">
          {!activeCustomer && SALES_TABS.some((tab) => tab === activeTab) && (
            <div className="relative grid grid-cols-3 rounded-2xl bg-[#e9ede6] p-1 lg:hidden">
              <span
                aria-hidden="true"
                className={`absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/3)] rounded-xl bg-white shadow-sm transition-transform duration-200 ease-out motion-reduce:transition-none`}
                style={{
                  transform: `translateX(${SALES_TABS.findIndex((tab) => tab === activeTab) * 100}%)`,
                }}
              />
              {SALES_TABS.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  aria-current={activeTab === tab ? "page" : undefined}
                  onClick={() => goToTab(tab)}
                  className={`relative min-h-11 rounded-xl text-sm font-semibold transition ${
                    activeTab === tab
                      ? "text-[#285d42]"
                      : "text-[#5f6c63]"
                  }`}
                >
                  {tab === "sales" ? t("Sales") : tab === "stock" ? t("Stock") : t("Expenses")}
                </button>
              ))}
            </div>
          )}
          <div key={activeCustomer?.id ?? activeTab} className="page-in">
          {activeCustomer ? (
            <CustomerProfilePage
              customer={activeCustomer}
              entries={ledger}
              loading={ledgerLoading}
              error={formError}
              onBack={closeCustomerPage}
              onReceivePayment={() => openModal("payment", activeCustomer)}
              onNewSale={() => openModal("sale", activeCustomer)}
              onEditCustomer={() => openModal("edit-customer", activeCustomer)}
              onDeleteCustomer={() => void handleDeleteCustomer(activeCustomer)}
              onDeletePayment={(entry) => void handleDeletePayment(entry)}
            />
          ) : (
            <>
          {activeTab !== "overview" && (
            <h2
              className={`text-2xl font-bold tracking-[-0.035em] text-[#25372c] sm:text-[32px] ${
                SALES_TABS.some((tab) => tab === activeTab) ? "max-lg:sr-only" : ""
              }`}
            >
              {t(NAV_ITEMS.find((item) => item.tab === activeTab)?.title ?? "")}
            </h2>
          )}

          {dataError && (
            <div className="mb-4 mt-4 flex flex-col gap-2 rounded-2xl border border-[#f0d9d4] bg-[#fff6f3] px-4 py-3 text-sm text-[#a64836] first:mt-0 sm:flex-row sm:items-center sm:justify-between">
              <span>{t(dataError)}</span>
              <button
                type="button"
                className="font-semibold underline underline-offset-2"
                onClick={() => void refreshCustomers()}
              >
                {dataStale ? t("Retry") : t("Refresh")}
              </button>
            </div>
          )}

          {activeTab === "overview" && (
            <section aria-label="Dashboard" className="space-y-4 sm:space-y-5">
              <div className="relative overflow-hidden rounded-[26px] bg-gradient-to-br from-[#2f6b4b] via-[#285d42] to-[#1d4631] p-5 text-white shadow-[0_18px_40px_rgba(40,93,66,0.28)] sm:p-7">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-white/10 blur-2xl"
                />
                <div className="relative flex items-center justify-between gap-3">
                  <p className="text-sm font-medium text-white/80">
                    {businessDate === today() ? t("Today's sales") : t("Sales on this day")}
                  </p>
                  <label className="relative flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-white/15 px-3 text-xs font-semibold text-white backdrop-blur transition active:scale-95">
                    <Calendar size={14} />
                    {businessDate === today() ? t("Today") : formatBusinessDate(businessDate)}
                    <ChevronDown size={14} />
                    <input
                      aria-label={t("Choose date")}
                      className="absolute inset-0 cursor-pointer opacity-0"
                      type="date"
                      value={businessDate}
                      max={today()}
                      onChange={(event) =>
                        setBusinessDate(event.target.value || today())
                      }
                    />
                  </label>
                </div>
                <p className="relative mt-2 text-[40px] font-bold leading-none tracking-[-0.04em] tabular-nums sm:text-5xl">
                  {formatMetric(dailySales, homeLoading, dataStale, true)}
                </p>
                <div className="relative mt-5 grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => openModal("day-closing")}
                    className="rounded-2xl bg-white/12 px-3.5 py-3 text-left backdrop-blur transition active:scale-[0.98]"
                  >
                    <span className="flex items-center justify-between text-xs font-medium text-white/75">
                      <span>{t("Money received")}</span>
                      <ChevronRight size={14} />
                    </span>
                    <span className="mt-1 block text-lg font-bold tabular-nums">
                      {formatMetric(dailyCollection, homeLoading, dataStale, true)}
                    </span>
                  </button>
                  <div className="rounded-2xl bg-white/12 px-3.5 py-3 backdrop-blur">
                    <p className="truncate text-xs font-medium text-white/75">
                      {monthLabel} {t("sales")}
                    </p>
                    <p className="mt-1 text-lg font-bold tabular-nums">
                      {formatMetric(monthlySales, homeLoading, dataStale, true)}
                    </p>
                  </div>
                </div>
                {businessDate !== today() && (
                  <button
                    type="button"
                    onClick={() => setBusinessDate(today())}
                    className="relative mt-3 text-xs font-semibold text-white/85 underline underline-offset-4"
                  >
                    {t("Back to today")}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 sm:gap-4">
                <button
                  type="button"
                  onClick={() => goToTab("payments")}
                  className="rounded-[22px] border border-[#f1dcd7] bg-white p-4 text-left shadow-[0_1px_2px_rgba(25,45,32,0.04)] transition active:scale-[0.98] sm:p-5"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-50 text-red-600">
                    <IndianRupee size={18} />
                  </span>
                  <p className="mt-3 text-xs font-semibold text-[#5f6c63]">
                    {t("Due to collect")}
                  </p>
                  <p className="mt-0.5 truncate text-xl font-bold tracking-[-0.03em] text-red-600 tabular-nums">
                    {formatMetric(dashboardData?.outstanding, homeLoading, dataStale, true)}
                  </p>
                  <p className="mt-1 text-xs text-[#5f6c63]">
                    {dashboardData?.dueCustomerCount != null && !dataStale
                      ? t(dashboardData.dueCustomerCount === 1 ? "{count} customer" : "{count} customers", { count: dashboardData.dueCustomerCount })
                      : "\u00a0"}
                  </p>
                </button>
                <div className="rounded-[22px] border border-[#d9e8f1] bg-white p-4 shadow-[0_1px_2px_rgba(25,45,32,0.04)] sm:p-5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
                    <Wallet size={18} />
                  </span>
                  <p className="mt-3 text-xs font-semibold text-[#5f6c63]">
                    {t("Advance with us")}
                  </p>
                  <p className="mt-0.5 truncate text-xl font-bold tracking-[-0.03em] text-sky-700 tabular-nums">
                    {formatMetric(dashboardData?.totalAdvance, homeLoading, dataStale, true)}
                  </p>
                  <p className="mt-1 text-xs text-[#5f6c63]">{t("Extra paid by customers")}</p>
                </div>
              </div>

              <div className="grid gap-4 sm:gap-5 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
                <StockAlerts
                  data={stock}
                  loading={stockLoading}
                  onManage={() => goToTab("stock")}
                />
                <DashboardTransactions
                  loading={homeLoading && !dashboardData}
                  sales={groupBills(dashboardData?.recentSales ?? [])}
                  payments={dashboardData?.recentPayments ?? []}
                  customers={customers}
                  onViewAll={() => goToTab("sales")}
                />
              </div>
            </section>
          )}

          {activeTab === "customers" && (
            <section id="customers" className="mt-4 sm:mt-6">
            <div className="flex gap-2">
              <div className="relative flex-1 lg:max-w-md">
                <Search
                  size={17}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5f6c63]"
                />
                <input
                  type="search"
                  className="h-12 w-full rounded-2xl border border-[#e5e8e1] bg-white pl-10 pr-10 text-sm shadow-[0_1px_2px_rgba(25,45,32,0.04)] outline-none placeholder:text-[#7f8981] focus:border-[#9ab59e] focus:ring-2 focus:ring-[#e7f0e7]"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={t("Search name or phone")}
                />
                {query && (
                  <button
                    type="button"
                    aria-label={t("Clear search")}
                    onClick={() => setQuery("")}
                    className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-xl text-[#5f6c63] hover:bg-[#f0f3ee]"
                  >
                    <X size={15} />
                  </button>
                )}
              </div>
              <button
                type="button"
                className={`${primaryButton} !h-12 !rounded-2xl`}
                onClick={() => openModal("customer")}
              >
                <Plus size={18} />
                <span className="hidden sm:inline">{t("Add customer")}</span>
                <span className="sm:hidden">{t("Add")}</span>
              </button>
            </div>

            <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0">
              {(
                [
                  ["all", t("All"), customers.length],
                  ["due", t("Has due"), statusCounts.due],
                  ["advance", t("Advance"), statusCounts.advance],
                  ["settled", t("Fully paid"), statusCounts.settled],
                  ["no-sales", t("No sales yet"), statusCounts["no-sales"]],
                ] as const
              ).map(([value, label, count]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setStatusFilter(value)}
                  aria-pressed={statusFilter === value}
                  className={`flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-xs font-semibold transition active:scale-95 ${
                    statusFilter === value
                      ? "border-[#285d42] bg-[#285d42] text-white"
                      : "border-[#e2e6df] bg-white text-[#5f6c63]"
                  }`}
                >
                  {label}
                  <span
                    className={`rounded-full px-1.5 text-xs ${
                      statusFilter === value ? "bg-white/20" : "bg-[#f0f3ee]"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              ))}
            </div>

            <div className="mt-3 overflow-hidden rounded-[22px] border border-[#e9ebe6] bg-white shadow-[0_1px_2px_rgba(25,45,32,0.04)]">
              {dataLoading && customers.length === 0 ? (
                <SkeletonRows label={t("Loading customers…")} />
              ) : visibleCustomers.length === 0 ? (
                <div className="flex flex-col items-center px-5 py-14 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#f1f5ef] text-[#5c8264]">
                    {query ? <Search size={21} /> : <Users size={21} />}
                  </div>
                  <p className="mt-4 text-sm font-semibold text-[#37463a]">
                    {query || statusFilter !== "all"
                      ? t("No customers found")
                      : t("No customers yet")}
                  </p>
                  <p className="mt-1 text-sm text-[#5f6c63]">
                    {query || statusFilter !== "all"
                      ? t("Try another name or clear the filter.")
                      : t("Add your first customer to start.")}
                  </p>
                  {(query || statusFilter !== "all") && (
                    <button
                      type="button"
                      className={`${secondaryButton} mt-4`}
                      onClick={() => {
                        setQuery("");
                        setStatusFilter("all");
                      }}
                    >
                      {t("Clear filter")}
                    </button>
                  )}
                  {!query && statusFilter === "all" && (
                    <button
                      type="button"
                      className={`${secondaryButton} mt-4`}
                      onClick={() => openModal("customer")}
                    >
                      <Plus size={16} />
                      {t("Add customer")}
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {/* Desktop Table View */}
                  <div className="hidden overflow-x-auto lg:block">
                    <table className="w-full min-w-[1120px] border-collapse text-left">
                      <thead className="border-b border-[#eef0eb] bg-[#fbfcfa]">
                        <tr className="text-xs font-semibold uppercase tracking-[0.13em] text-[#5f6c63]">
                          <th className="px-5 py-3">{t("Customer Name")}</th>
                          <th className="px-4 py-3">{t("Contact & Area")}</th>
                          <th className="px-4 py-3 text-right">{t("Total bills")}</th>
                          <th className="px-4 py-3 text-right">{t("Paid")}</th>
                          <th className="px-4 py-3 text-right">{t("Advance")}</th>
                          <th className="px-4 py-3 text-right">{t("Due / பாக்கி")}</th>
                          <th className="px-4 py-3 text-center">{t("Status")}</th>
                          <th className="px-5 py-3 text-right">{t("Actions")}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#eef0eb]">
                        {visibleCustomers.map((customer) => {
                          const hasDue =
                            customer.pending_balance !== null &&
                            customer.pending_balance > 0;
                          const hasAdvance =
                            customer.advance_balance !== null &&
                            customer.advance_balance > 0;
                          const isSettled =
                            customer.total_billed !== null &&
                            customer.total_billed > 0 &&
                            customer.pending_balance === 0 &&
                            !hasAdvance;

                          return (
                            <tr
                              key={customer.id}
                              onClick={() => openCustomerPage(customer)}
                              title={`Open ${customer.name}'s details`}
                              className="group cursor-pointer transition hover:bg-[#fafbf9]"
                            >
                              <td className="px-5 py-4">
                                <div className="flex items-center gap-3">
                                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#edf3ec] text-sm font-semibold text-[#52755a]">
                                    {customer.name.trim().charAt(0).toUpperCase()}
                                  </span>
                                  <div>
                                    <span className="block text-sm font-semibold text-[#25372c] transition group-hover:text-[#285d42]">
                                      {customer.name}
                                    </span>
                                    <span className="mt-0.5 flex items-center gap-1 text-xs text-[#5f6c63]">
                                      {t("Joined")} {formatDate(customer.created_at)}
                                    </span>
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-4">
                                <span className="block text-sm text-[#47574b]">
                                  {customer.phone || (
                                    <span className="italic text-[#5f6c63]">{t("No phone")}</span>
                                  )}
                                </span>
                                <span className="mt-0.5 block max-w-[200px] truncate text-xs text-[#5f6c63]">
                                  {customer.address || t("Area not provided")}
                                </span>
                              </td>
                              <td className="px-4 py-4 text-right text-sm text-[#47574b]">
                                {formatOptionalMoney(customer.total_billed)}
                              </td>
                              <td className="px-4 py-4 text-right text-sm text-[#47574b]">
                                {formatOptionalMoney(customer.total_paid)}
                              </td>
                              <td
                                className={`px-4 py-4 text-right text-sm font-semibold ${
                                  hasAdvance
                                    ? "text-sky-700"
                                    : "text-[#5f6c63]"
                                }`}
                              >
                                {hasAdvance
                                  ? formatMoney(customer.advance_balance as number)
                                  : "—"}
                              </td>
                              <td
                                className={`px-4 py-4 text-right text-sm font-bold ${
                                  hasDue
                                    ? "text-red-600"
                                    : customer.pending_balance == null
                                      ? "text-[#5f6c63]"
                                      : "text-emerald-700"
                                }`}
                              >
                                {formatOptionalMoney(customer.pending_balance)}
                              </td>
                              <td className="px-4 py-4 text-center">
                                {hasDue ? (
                                  <span className="inline-block rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700">
                                    {t("Due")}
                                  </span>
                                ) : hasAdvance ? (
                                  <span className="inline-block rounded-full bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-700">
                                    {t("Advance")}
                                  </span>
                                ) : isSettled ? (
                                  <span className="inline-block rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                                    {t("Paid")}
                                  </span>
                                ) : (
                                  <span className="inline-block rounded-full bg-[#edf0eb] px-2 py-0.5 text-xs font-medium text-[#5f6c63]">
                                    {t("No Sales")}
                                  </span>
                                )}
                              </td>
                              <td
                                className="px-5 py-4 text-right"
                                onClick={(event) => event.stopPropagation()}
                              >
                                <div className="flex justify-end">
                                  <CustomerActionsMenu
                                    customer={customer}
                                    onDetails={() => openCustomerPage(customer)}
                                    onReceive={() =>
                                      openModal("payment", customer)
                                    }
                                    onLedger={() => openModal("ledger", customer)}
                                    onEdit={() =>
                                      openModal("edit-customer", customer)
                                    }
                                  />
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile & tablet: simple contact-style list */}
                  <ul className="divide-y divide-[#f0f2ed] lg:hidden">
                    {visibleCustomers.map((customer) => {
                      const hasDue =
                        customer.pending_balance !== null &&
                        customer.pending_balance > 0;
                      const hasAdvance =
                        customer.advance_balance !== null &&
                        customer.advance_balance > 0;
                      const isSettled = matchesCustomerStatus(customer, "settled");
                      return (
                        <li key={customer.id}>
                          <button
                            type="button"
                            onClick={() => openCustomerPage(customer)}
                            className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition active:bg-[#f6f8f4]"
                          >
                            <CustomerAvatar name={customer.name} tone={hasDue ? "due" : hasAdvance ? "advance" : "clear"} />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[15px] font-semibold text-[#25372c]">
                                {customer.name}
                              </span>
                              <span className="mt-0.5 block truncate text-xs text-[#5f6c63]">
                                {[customer.phone, customer.address].filter(Boolean).join(" · ") || t("No phone")}
                              </span>
                            </span>
                            <span className="shrink-0 text-right">
                              {hasDue ? (
                                <>
                                  <span className="block text-[15px] font-bold text-red-600 tabular-nums">
                                    {formatMoney(customer.pending_balance as number)}
                                  </span>
                                  <span className="block text-xs font-semibold uppercase tracking-wide text-red-600">
                                    {t("Due")}
                                  </span>
                                </>
                              ) : hasAdvance ? (
                                <>
                                  <span className="block text-[15px] font-bold text-sky-700 tabular-nums">
                                    {formatMoney(customer.advance_balance as number)}
                                  </span>
                                  <span className="block text-xs font-semibold uppercase tracking-wide text-sky-700">
                                    {t("Advance")}
                                  </span>
                                </>
                              ) : (
                                <span
                                  className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                                    isSettled
                                      ? "bg-emerald-50 text-emerald-700"
                                      : "bg-[#f0f3ee] text-[#5f6c63]"
                                  }`}
                                >
                                  {isSettled ? t("Paid") : t("New")}
                                </span>
                              )}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
              <div className="flex items-center justify-between border-t border-[#eef0eb] bg-[#fbfcfa] px-5 py-3 text-xs text-[#5f6c63]">
                <span>
                  {dataStale
                    ? t("{count} customers (old data, refresh to update)", { count: visibleCustomers.length })
                    : t("{shown} of {total} customers", { shown: visibleCustomers.length, total: customers.length })}
                </span>
                {dataLoading && (
                  <LoaderCircle size={14} className="animate-spin text-[#78927d]" />
                )}
              </div>
            </div>
          </section>
        )}

          {activeTab === "payments" && (
            <PaymentsDueLedgerPage
              customers={customers}
              summary={dashboardData}
              loading={dataLoading}
              stale={dataStale}
              error={dataError}
              onRefresh={() => void refreshCustomers()}
              onReceivePayment={(customer) => openModal("payment", customer)}
              onViewLedger={(customer) => openLedger(customer, "all")}
              onReminder={(customer) => openModal("reminder", customer)}
              onOpeningBalance={(customer) =>
                openModal("opening-balance", customer)
              }
            />
          )}

          {activeTab === "expenses" && (
            <ExpensesPage
              version={moneyVersion}
              onAdd={() => openModal("expense")}
              onDelete={(expense) => void handleDeleteExpense(expense)}
              onAddStock={() => openModal("stock")}
              onPriceSaved={() => {
                setSuccessMessage("Buying price saved ✓");
                setMoneyVersion((version) => version + 1);
              }}
            />
          )}

          {activeTab === "stock" && (
            <StockPage
              data={stock}
              loading={stockLoading}
              error={stockError}
              onAddStock={() => openModal("stock")}
              onDeleteEntry={(entry) => void handleDeleteStock(entry)}
              onRetry={() => void refreshStock()}
            />
          )}

          {activeTab === "sales" && (
            <div className="mt-4 space-y-4 sm:mt-6">
              <div className="hidden justify-end gap-2 lg:flex">
                <button
                  type="button"
                  className={secondaryButton}
                  onClick={() => void refreshSalesHistory()}
                  disabled={salesHistoryLoading}
                >
                  <RefreshCw
                    size={15}
                    className={salesHistoryLoading ? "animate-spin" : ""}
                  />
                  {t("Refresh")}
                </button>
                <button
                  type="button"
                  className={primaryButton}
                  onClick={() => openModal("sale")}
                >
                  <Plus size={16} />
                  {t("New sale")}
                </button>
              </div>

              <p className="flex flex-wrap items-center gap-x-2 text-xs text-[#5f6c63]">
                {showAllSales
                  ? t("Showing all sales.")
                  : t("Showing sales and totals of the last {days} days.", { days: RECENT_SALES_DAYS })}
                <button
                  type="button"
                  className="font-semibold text-[#285d42] underline underline-offset-4 disabled:opacity-50"
                  disabled={salesHistoryLoading}
                  onClick={() => setShowAllSales((current) => !current)}
                >
                  {showAllSales
                    ? t("Last {days} days only", { days: RECENT_SALES_DAYS })
                    : t("Show all sales")}
                </button>
              </p>

              <SalesManagement
                sales={salesHistory}
                customers={customers}
                loading={salesHistoryLoading}
                error={salesHistoryError}
                onEdit={(sale) => openSaleModal("edit-sale", sale)}
                onCancel={(sale) => openSaleModal("cancel-sale", sale)}
                onReceipt={(sale) => openSaleModal("receipt", sale)}
                onRetry={() => void refreshSalesHistory()}
              />
            </div>
          )}

            </>
          )}
          </div>

          <footer className="mt-8 hidden flex-col gap-2 lg:flex border-t border-[#e7eae4] pt-5 text-xs text-[#5f6c63] sm:flex-row sm:items-center sm:justify-between">
            <span>Simple books. Strong roots.</span>
            <span className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-[#6da57a]" />
              Your ledger is protected
            </span>
          </footer>
        </div>
      </main>

      {successMessage && !modal && (
        <div
          role="status"
          className="toast-in fixed inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md items-start gap-3 rounded-2xl bg-[#1f3a2b] px-4 py-3.5 text-sm font-medium text-white shadow-[0_16px_40px_rgba(15,30,20,0.35)] lg:bottom-6"
        >
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
            className="tick -my-0.5 h-6 w-6 shrink-0 rounded-full bg-[#6fcf8f]"
          >
            <path
              d="M7 12.5l3.4 3.4L17 9"
              pathLength={1}
              fill="none"
              stroke="#123020"
              strokeWidth={2.6}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="flex-1 leading-5">{t(successMessage).replace(/ ✓$/, "")}</span>
          {successMessage === SALE_SAVED &&
            savedSale &&
            (savedSaleWhatsAppUrl ? (
              <a
                href={savedSaleWhatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="-my-2 inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#25a35a] px-3.5 text-xs font-bold text-white"
              >
                <MessageCircle size={15} />
                {t("Send bill")}
              </a>
            ) : (
              <button
                type="button"
                className="-my-2 min-h-10 rounded-full bg-white/15 px-3.5 text-xs font-bold text-white"
                onClick={() => openSaleModal("receipt", savedSale)}
              >
                {t("View bill")}
              </button>
            ))}
          <button
            type="button"
            aria-label={t("Dismiss notification")}
            className="-m-1 p-1 text-white/70"
            onClick={() => setSuccessMessage("")}
          >
            <X size={16} />
          </button>
        </div>
      )}

      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[#e6e9e3] bg-white/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden"
      >
        <div className="relative mx-auto grid max-w-md grid-cols-5 items-end px-2">
          {/* One pill that slides to the open tab; hidden on a customer's page. */}
          <span
            aria-hidden="true"
            className={`nav-pill absolute left-2 top-1 flex w-[calc((100%-1rem)/5)] justify-center ${
              activeCustomer ? "opacity-0" : ""
            }`}
            style={{ transform: `translateX(${navColumn * 100}%)` }}
          >
            <span className="h-8 w-14 rounded-full bg-[#dcebdc]" />
          </span>
          {[NAV_ITEMS[0], NAV_ITEMS[1], null, NAV_ITEMS[2], NAV_ITEMS[3]].map(
            (item) => {
              if (!item) {
                return (
                  <div key="new-sale" className="flex justify-center">
                    <button
                      type="button"
                      aria-label={t("Record a new sale")}
                      onClick={() =>
                        openModal("sale", activeCustomer ?? undefined)
                      }
                      className="nav-add relative -mt-6 mb-1 flex h-14 w-14 flex-col items-center justify-center rounded-2xl btn-green text-white"
                    >
                      <Plus size={24} strokeWidth={2.4} />
                    </button>
                  </div>
                );
              }
              const Icon = item.icon;
              const active =
                !activeCustomer &&
                (activeTab === item.tab ||
                  // On phones the other two are tabs inside Sales.
                  (item.tab === "sales" && SALES_TABS.some((tab) => tab === activeTab)));
              return (
                <button
                  key={item.tab}
                  type="button"
                  onClick={() => goToTab(item.tab)}
                  aria-current={active ? "page" : undefined}
                  className={`relative flex min-h-[60px] flex-col items-center justify-center gap-1 text-xs font-semibold transition active:scale-95 ${
                    active ? "text-[#285d42]" : "text-[#5f6c63]"
                  }`}
                >
                  <span
                    className={`flex h-8 w-14 items-center justify-center ${
                      active ? "nav-pop" : ""
                    }`}
                  >
                    <Icon size={20} strokeWidth={active ? 2.2 : 1.8} />
                  </span>
                  {t(item.short)}
                </button>
              );
            },
          )}
        </div>
      </nav>

      {question && <QuestionPopup question={question} />}

      {modal && (
        <Modal
          title={modalTitle(modal)}
          onClose={closeModal}
          onDismiss={() => void dismissModal()}
          onType={() => {
            formDirty.current = true;
          }}
          maxWidth="max-w-lg"
        >
          {modal === "customer" && (
            <form onSubmit={handleNewCustomer} className="space-y-4">
              <Field label={t("Customer name")} required>
                <input
                  className={inputClass}
                  name="name"
                  autoFocus
                  required
                  maxLength={120}
                  placeholder={t("e.g. Lakshmi Stores")}
                />
              </Field>
              <Field label={t("Phone number")}>
                <input
                  className={inputClass}
                  name="phone"
                  type="tel"
                  inputMode="numeric"
                  pattern="[0-9]{10}"
                  minLength={10}
                  maxLength={10}
                  required
                  title={t("Enter a 10-digit phone number.")}
                  placeholder="9876543210"
                />
              </Field>
              <Field label={t("Address")}>
                <input
                  className={inputClass}
                  name="address"
                  maxLength={240}
                  placeholder={t("Area, town, or village")}
                />
              </Field>
              <FormError message={formError} />
              <ModalActions
                onCancel={closeModal}
                saving={saving}
                submitLabel={t("Add customer")}
              />
            </form>
          )}

          {modal === "edit-customer" && selectedCustomer && (
            <form onSubmit={handleEditCustomer} className="space-y-4">
              <Field label={t("Customer name")} required>
                <input
                  className={inputClass}
                  name="name"
                  defaultValue={selectedCustomer.name}
                  autoFocus
                  required
                  maxLength={120}
                  placeholder={t("e.g. Lakshmi Stores")}
                />
              </Field>
              <Field label={t("Phone number")}>
                <input
                  className={inputClass}
                  name="phone"
                  defaultValue={selectedCustomer.phone ?? ""}
                  type="tel"
                  inputMode="numeric"
                  pattern="[0-9]{10}"
                  minLength={10}
                  maxLength={10}
                  title={t("Enter a 10-digit phone number.")}
                  placeholder={t("9876543210 (optional)")}
                />
              </Field>
              <Field label={t("Address")}>
                <input
                  className={inputClass}
                  name="address"
                  defaultValue={selectedCustomer.address ?? ""}
                  maxLength={240}
                  placeholder={t("Area, town, or village (optional)")}
                />
              </Field>
              <FormError message={formError} />
              <ModalActions
                onCancel={closeModal}
                saving={saving}
                submitLabel={t("Save changes")}
              />
            </form>
          )}

          {modal === "sale" && (
            <SaleForm
              shop={shop}
              customers={customers}
              initialCustomerId={selectedCustomer?.id}
              forcedCustomerId={saleFormCustomerId}
              saving={saving}
              error={formError}
              onSubmit={handleNewSale}
              onCancel={closeModal}
            />
          )}

          {modal === "edit-sale" && selectedSale && (
            <SaleForm
              shop={shop}
              customers={customers}
              sale={selectedSale}
              saving={saving}
              error={formError}
              onSubmit={handleEditSale}
              onCancel={closeModal}
              submitLabel={t("Save changes")}
            />
          )}

          {modal === "cancel-sale" && selectedSale && (
            <form onSubmit={handleCancelSale} className="space-y-4">
              <div className="rounded-xl border border-[#f0d9d4] bg-[#fff8f5] p-4">
                <p className="text-sm font-semibold text-[#8f4030]">
                  {t("Cancel this sale?")}
                </p>
                <p className="mt-1 text-xs leading-5 text-[#9a6a60]">
                  {t("The sale will be marked cancelled and removed from customer balances and stock calculations. This cannot be undone from the app.")}
                </p>
                <div className="mt-3 space-y-1 border-t border-[#f0d9d4] pt-3 text-xs text-[#7d5a52]">
                  <div className="flex justify-between gap-3">
                    <span>{t("Customer")}</span>
                    <span className="font-semibold text-[#5e3f38]">
                      {customers.find(
                        (customer) => customer.id === selectedSale.customer_id,
                      )?.name ?? t("Customer")}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span>{t("Date")}</span>
                    <span className="font-semibold text-[#5e3f38]">
                      {formatDate(selectedSale.sale_date)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span>{t("Items")}</span>
                    <span className="font-semibold text-[#5e3f38]">
                      {saleItemsLabel(cancelTarget ?? selectedSale)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span>{t("Total")}</span>
                    <span className="font-semibold text-[#5e3f38]">
                      {formatMoney(Number((cancelTarget ?? selectedSale).total_amount))}
                    </span>
                  </div>
                </div>
              </div>
              {selectedSale.items.length > 1 && (
                <fieldset className="rounded-xl border border-[#e4e8e1] p-4">
                  <legend className="px-1 text-sm font-medium text-[#47574b]">
                    {t("What do you want to cancel?")}
                  </legend>
                  {[{ id: "", label: t("The whole bill") }]
                    .concat(
                      selectedSale.items.map((item) => ({
                        id: item.id,
                        label: t("Only {item}", { item: saleItemsLabel(item) }),
                      })),
                    )
                    .map(({ id, label }) => (
                      <label
                        key={id}
                        className="flex min-h-11 items-center gap-3 text-sm text-[#25372c]"
                      >
                        <input
                          type="radio"
                          name="cancelItem"
                          checked={cancelItemId === id}
                          onChange={() => setCancelItemId(id)}
                        />
                        {label}
                      </label>
                    ))}
                </fieldset>
              )}
              {cancelMoney > 0 && (
                <fieldset className="rounded-xl border border-[#e4e8e1] p-4">
                  <legend className="px-1 text-sm font-medium text-[#47574b]">
                    {formatMoney(cancelMoney)}{" "}
                    {t("was received on this sale. Where is it now?")}
                  </legend>
                  <label className="flex min-h-11 items-center gap-3 text-sm text-[#25372c]">
                    <input type="radio" name="cashAction" value="refunded" required />
                    {t("Returned to the customer")}
                  </label>
                  <label className="flex min-h-11 items-center gap-3 text-sm text-[#25372c]">
                    <input type="radio" name="cashAction" value="keep" required />
                    {t("Still with us (use it for their due or as advance)")}
                  </label>
                </fieldset>
              )}
              <Field label={t("Cancellation reason (optional)")}>
                <textarea
                  className={`${inputClass} min-h-20 resize-y`}
                  name="reason"
                  maxLength={300}
                  placeholder={t("e.g. Wrong packet size or customer returned the sale")}
                />
              </Field>
              <FormError message={formError} />
              <div className="flex justify-end gap-2 border-t border-[#eef0eb] pt-4">
                <button
                  type="button"
                  className={secondaryButton}
                  onClick={closeModal}
                  disabled={saving}
                >
                  {t("Keep sale")}
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#b25543] px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-[#9c4737] disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={saving}
                >
                  {saving ? (
                    <LoaderCircle size={16} className="animate-spin" />
                  ) : (
                    <Ban size={16} />
                  )}
                  {saving ? t("Cancelling…") : t("Cancel sale")}
                </button>
              </div>
            </form>
          )}

          {modal === "receipt" && selectedSale && (
            <ReceiptView
              sale={selectedSale}
              customer={customers.find(
                (customer) => customer.id === selectedSale.customer_id,
              )}
              onEdit={(item) =>
                openSaleModal("edit-sale", {
                  ...item,
                  items: [item],
                  partOfBill: selectedSale.items.length > 1,
                })
              }
              onCancel={() => openSaleModal("cancel-sale", selectedSale)}
            />
          )}

          {modal === "payment" && (
            <PaymentForm
              shop={shop}
              customers={customers}
              saving={saving}
              error={formError}
              onSubmit={handleNewPayment}
              onCancel={closeModal}
              initialCustomerId={selectedCustomer?.id ?? ""}
            />
          )}

          {modal === "ledger" && selectedCustomer && (
            <LedgerView
              customer={selectedCustomer}
              entries={ledger}
              loading={ledgerLoading}
              error={formError}
              initialKind={ledgerInitialKind}
              onReceivePayment={() => openModal("payment", selectedCustomer)}
              onReminder={() => openModal("reminder", selectedCustomer)}
              onDeletePayment={(entry) => void handleDeletePayment(entry)}
            />
          )}

          {modal === "reminder" && selectedCustomer && (
            <ReminderModal
              customer={selectedCustomer}
              onClose={closeModal}
            />
          )}

          {modal === "opening-balance" && (
            <OpeningBalanceForm
              customers={customers}
              saving={saving}
              error={formError}
              onSubmit={handleOpeningBalance}
              onCancel={closeModal}
              initialCustomerId={selectedCustomer?.id ?? ""}
            />
          )}

          {modal === "day-closing" && <DayClosingView initialDate={businessDate} />}

          {modal === "shop-settings" && (
            <form onSubmit={handleShopSettings} className="space-y-4">
              <p className="rounded-2xl bg-[#f4f8f3] px-4 py-3 text-sm leading-5 text-[#47574b]">
                {t("Payment QR codes send money to this UPI ID. Check it carefully.")}
              </p>
              <Field label="UPI ID" required>
                <input
                  className={inputClass}
                  name="upiId"
                  defaultValue={shop?.upi_id ?? ""}
                  required
                  maxLength={160}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="name@bank"
                />
              </Field>
              <Field label={t("Name on the bank account")} required>
                <input
                  className={inputClass}
                  name="upiName"
                  defaultValue={shop?.upi_name ?? ""}
                  required
                  maxLength={80}
                />
              </Field>
              <FormError message={formError} />
              <ModalActions onCancel={closeModal} saving={saving} submitLabel={t("Save")} />
            </form>
          )}

          {modal === "expense" && (
            <ExpenseForm
              saving={saving}
              error={formError}
              onSubmit={handleAddExpense}
              onCancel={closeModal}
            />
          )}

          {modal === "stock" && (
            <StockForm
              saving={saving}
              error={formError}
              onSubmit={handleAddStock}
              onCancel={closeModal}
            />
          )}
        </Modal>
      )}
    </div>
  );
}

const STOCK_UNIT_META: Record<
  StockUnit,
  { label: string; shortLabel: string; unitLabel: string; isBulk: boolean }
> = {
  "500g": {
    label: "500g packets",
    shortLabel: "500g",
    unitLabel: "packets",
    isBulk: false,
  },
  "1kg": {
    label: "1kg packets",
    shortLabel: "1kg",
    unitLabel: "packets",
    isBulk: false,
  },
  bulk: {
    label: "Bulk sugar",
    shortLabel: "Bulk",
    unitLabel: "kg",
    isBulk: true,
  },
};

const STOCK_UNIT_ORDER: StockUnit[] = ["500g", "1kg", "bulk"];

function formatStockQty(value: number, isBulk: boolean) {
  return new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: isBulk ? 3 : 0,
  }).format(value);
}

/** Grey rows in the shape of a list, shown while it loads. */
function SkeletonRows({ label, rows = 5 }: { label: string; rows?: number }) {
  return (
    <div role="status" className="divide-y divide-[#eef0eb]">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="skeleton flex items-center gap-3 px-4 py-4">
          <span className="h-10 w-10 shrink-0 rounded-full bg-[#5c6f61]" />
          <span className="flex-1 space-y-2">
            <span className="block h-3 w-2/5 rounded bg-[#5c6f61]" />
            <span className="block h-2.5 w-3/5 rounded bg-[#5c6f61]" />
          </span>
          <span className="h-3.5 w-14 shrink-0 rounded bg-[#5c6f61]" />
        </div>
      ))}
    </div>
  );
}

function StockStat({
  label,
  value,
  detail,
  icon,
  tone,
}: {
  label: string;
  value: string;
  detail: string;
  icon: React.ReactNode;
  tone: "green" | "amber" | "red" | "neutral";
}) {
  const tones = {
    green: "bg-[#eef4ee] text-[#52755a]",
    amber: "bg-amber-50 text-amber-700",
    red: "bg-red-50 text-red-600",
    neutral: "bg-[#f2f4ef] text-[#5f6c63]",
  };

  return (
    <div className="rounded-2xl border border-[#e8ece5] bg-white p-4 shadow-[0_2px_8px_rgba(24,40,30,0.03)]">
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#5f6c63]">
          {label}
        </span>
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${tones[tone]}`}
        >
          {icon}
        </span>
      </div>
      <p className="mt-2.5 text-xl font-bold tracking-[-0.03em] text-[#25372c]">
        {value}
      </p>
      <p className="mt-1 text-xs leading-4 text-[#5f6c63]">{detail}</p>
    </div>
  );
}

function StockPage({
  data,
  loading,
  error,
  onAddStock,
  onDeleteEntry,
  onRetry,
}: {
  data: StockOverview | null;
  loading: boolean;
  error: string;
  onAddStock: () => void;
  onDeleteEntry: (entry: StockEntry) => void;
  onRetry: () => void;
}) {
  if (!data && loading) {
    return (
      <div className="mt-4 rounded-2xl border border-[#e9ebe6] bg-white lg:mt-8">
        <SkeletonRows label={t("Loading stock details…")} />
      </div>
    );
  }

  const units = data?.units;
  const lastEntry = data?.lastEntry ?? null;
  const packetsInHand = data?.packetsInHand ?? 0;
  const lowStock = packetsInHand <= 0;

  return (
    <section className="mt-4 space-y-5 lg:mt-8">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-lg font-semibold tracking-[-0.025em]">
              {t("Packet Stock")}
            </h3>
            {data && (
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                  lowStock
                    ? "bg-red-50 text-red-700"
                    : "bg-[#e9eee8] text-[#5f6c63]"
                }`}
              >
                {lowStock ? t("Stock empty") : t("In stock")}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-[#5f6c63]">
            {t("What came in, what was sold, what is left.")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className={secondaryButton}
            onClick={onRetry}
            disabled={loading}
          >
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
            {t("Refresh")}
          </button>
          <button
            type="button"
            className={primaryButton}
            onClick={onAddStock}
            disabled={data ? !data.available : false}
          >
            <PackagePlus size={16} />
            {t("Add Stock")}
          </button>
        </div>
      </div>

      <FormError message={error} />

      {data && !data.available && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-sm leading-6 text-amber-900">
          <p className="font-semibold">Stock tracking is not set up yet</p>
          <p className="mt-0.5 text-xs leading-5 text-amber-800">
            Apply{" "}
            <code className="rounded bg-amber-100 px-1 py-0.5">
              supabase/migrations/20261023000000_stock_entries.sql
            </code>{" "}
            in your Supabase project, then press Refresh.
          </p>
        </div>
      )}

      {data?.warning && data.available && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900">
          {data.warning}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StockStat
          label={t("Packets In Hand")}
          value={`${formatStockQty(packetsInHand, false)} ${t("packets")}`}
          detail={
            units
              ? `500g: ${formatStockQty(units["500g"].remaining, false)} · 1kg: ${formatStockQty(units["1kg"].remaining, false)} · ${t("Loose")}: ${formatStockQty(units.bulk.remaining, true)} kg`
              : t("Unavailable")
          }
          icon={<Boxes size={16} />}
          tone={lowStock ? "red" : "green"}
        />
        <StockStat
          label={t("Total Stocked")}
          value={`${formatStockQty(data?.totalStockedPackets ?? 0, false)} ${t("packets")}`}
          detail={t("All stock added so far")}
          icon={<PackagePlus size={16} />}
          tone="amber"
        />
        <StockStat
          label={t("Total Sold")}
          value={`${formatStockQty(data?.totalSoldPackets ?? 0, false)} ${t("packets")}`}
          detail={t("All sold so far")}
          icon={<ShoppingBag size={16} />}
          tone="neutral"
        />
        <StockStat
          label={t("Last Stock Update")}
          value={lastEntry ? formatDate(lastEntry.added_on) : "—"}
          detail={
            lastEntry
              ? t("{quantity} {unit} added", { quantity: formatStockQty(Number(lastEntry.quantity), lastEntry.stock_unit === "bulk"), unit: t(STOCK_UNIT_META[lastEntry.stock_unit].unitLabel) })
              : t("No stock update yet")
          }
          icon={<Calendar size={16} />}
          tone="neutral"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {STOCK_UNIT_ORDER.map((unit) => {
          const meta = STOCK_UNIT_META[unit];
          const summary = units?.[unit];
          const added = summary?.added ?? 0;
          const sold = summary?.sold ?? 0;
          const remaining = summary?.remaining ?? 0;
          const lastUnitEntry = summary?.lastEntry ?? null;
          const soldSince = summary?.soldSinceLastEntry ?? 0;
          const soldPercent =
            added > 0
              ? Math.min(100, Math.max(0, Math.round((sold / added) * 100)))
              : 0;
          const empty = remaining <= 0;

          return (
            <div
              key={unit}
              className="rounded-2xl border border-[#e8ece5] bg-white p-5 shadow-[0_2px_8px_rgba(24,40,30,0.03)]"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-[#25372c]">
                    {t(meta.label)}
                  </p>
                  <p className="mt-0.5 text-xs text-[#5f6c63]">
                    {lastUnitEntry
                      ? t("Last updated {date}", { date: formatDate(lastUnitEntry.added_on) })
                      : t("No stock added yet")}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                    empty
                      ? "bg-red-50 text-red-700"
                      : "bg-emerald-50 text-emerald-800"
                  }`}
                >
                  {empty ? t("Empty") : t("Available")}
                </span>
              </div>

              <div className="mt-4 flex items-end gap-1.5">
                <span
                  className={`text-3xl font-bold tracking-[-0.04em] ${
                    empty ? "text-red-600" : "text-[#25372c]"
                  }`}
                >
                  {formatStockQty(remaining, meta.isBulk)}
                </span>
                <span className="pb-1 text-xs font-medium text-[#5f6c63]">
                  {t(meta.unitLabel)} {t("left")}
                </span>
              </div>

              <div className="mt-3">
                <div className="flex items-center justify-between text-xs font-medium text-[#5f6c63]">
                  <span>{t("Sold")} {formatStockQty(sold, meta.isBulk)}</span>
                  <span>{soldPercent}{t("% of stock")}</span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#edf1ea]">
                  <div
                    className={`h-full rounded-full ${
                      soldPercent >= 100
                        ? "bg-red-500"
                        : soldPercent >= 75
                          ? "bg-amber-500"
                          : "bg-[#5d8f6b]"
                    }`}
                    style={{ width: `${soldPercent}%` }}
                  />
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2 border-t border-[#eef0eb] pt-3 text-xs">
                <div>
                  <span className="block text-xs uppercase tracking-wider text-[#5f6c63]">
                    {t("Total stocked")}
                  </span>
                  <span className="mt-0.5 block font-semibold text-[#37463a]">
                    {formatStockQty(added, meta.isBulk)} {t(meta.unitLabel)}
                  </span>
                </div>
                <div>
                  <span className="block text-xs uppercase tracking-wider text-[#5f6c63]">
                    {t("Sold")}
                  </span>
                  <span className="mt-0.5 block font-semibold text-[#37463a]">
                    {formatStockQty(sold, meta.isBulk)} {t(meta.unitLabel)}
                  </span>
                </div>
              </div>

              <p className="mt-3 rounded-lg bg-[#f7faf5] px-2.5 py-2 text-xs leading-4 text-[#5f6c63]">
                {lastUnitEntry
                  ? t("Last added {quantity} {unit} · {sold} sold after that", { quantity: formatStockQty(Number(lastUnitEntry.quantity), meta.isBulk), unit: t(meta.unitLabel), sold: formatStockQty(soldSince, meta.isBulk) })
                  : t("No stock added yet.")}
              </p>
            </div>
          );
        })}
      </div>

      <div className="overflow-hidden rounded-2xl border border-[#e9ebe6] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eef0eb] px-5 py-4">
          <div>
            <h3 className="text-sm font-semibold tracking-[-0.02em] text-[#25372c]">
              {t("Stock Update History")}
            </h3>
            <p className="mt-0.5 text-xs text-[#5f6c63]">
              {t("Each time stock was added.")}
            </p>
          </div>
          <span className="rounded-full bg-[#edf2eb] px-2.5 py-1 text-xs font-semibold text-[#47574b]">
            {data?.entries.length ?? 0} {t("updates")}
          </span>
        </div>

        {!data || data.entries.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <PackagePlus className="mx-auto text-[#8ca18d]" size={24} />
            <p className="mt-2 text-sm font-semibold text-[#37463a]">
              {t("No stock updates yet")}
            </p>
            <p className="mt-1 text-xs text-[#5f6c63]">
              {t("Add your first stock entry to start tracking packets in hand.")}
            </p>
            <button
              type="button"
              className={`${primaryButton} mt-4`}
              onClick={onAddStock}
              disabled={data ? !data.available : false}
            >
              <PackagePlus size={16} />
              {t("Add Stock")}
            </button>
          </div>
        ) : (
          <>
          <ul className="divide-y divide-[#eef0eb] md:hidden">
            {data.entries.slice(0, 25).map((entry) => {
              const meta = STOCK_UNIT_META[entry.stock_unit];
              const soldSince = data.soldSinceByEntry[entry.id] ?? 0;
              return (
                <li key={entry.id} className="flex items-start justify-between gap-3 px-4 py-3.5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-[#eef2eb] px-2 py-0.5 text-xs font-semibold text-[#5f6c63]">
                        {t(meta.shortLabel)}
                      </span>
                      <span className="text-xs font-medium text-[#5f6c63]">
                        {formatDate(entry.added_on)}
                      </span>
                    </div>
                    {entry.note && (
                      <p className="mt-1 truncate text-xs text-[#5f6c63]">{entry.note}</p>
                    )}
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-bold text-[#25372c]">
                      +{formatStockQty(Number(entry.quantity), meta.isBulk)} {t(meta.unitLabel)}
                    </p>
                    <p className="mt-0.5 text-xs text-[#47574b]">
                      {formatStockQty(soldSince, meta.isBulk)} {t(meta.unitLabel)} {t("sold since")}
                    </p>
                    <DeleteButton
                      label={t("Delete stock entry")}
                      onClick={() => onDeleteEntry(entry)}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="border-b border-[#eef0eb] bg-[#fbfcfa] text-xs font-semibold uppercase tracking-[0.1em] text-[#5f6c63]">
                <tr>
                  <th className="px-5 py-2.5">{t("Date")}</th>
                  <th className="px-4 py-2.5">{t("Packet size")}</th>
                  <th className="px-4 py-2.5 text-right">{t("Stock added")}</th>
                  <th className="px-4 py-2.5 text-right">{t("Sold since")}</th>
                  <th className="px-4 py-2.5">{t("Note")}</th>
                  <th className="px-5 py-2.5 text-right">{t("Updated")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef0eb]">
                {data.entries.slice(0, 25).map((entry) => {
                  const meta = STOCK_UNIT_META[entry.stock_unit];
                  const soldSince = data.soldSinceByEntry[entry.id] ?? 0;
                  return (
                    <tr key={entry.id} className="hover:bg-[#fafbf9]">
                      <td className="whitespace-nowrap px-5 py-3 font-medium text-[#5f6c63]">
                        {formatDate(entry.added_on)}
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded-full bg-[#eef2eb] px-2 py-0.5 text-xs font-semibold text-[#5f6c63]">
                          {t(meta.shortLabel)}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-[#25372c]">
                        +{formatStockQty(Number(entry.quantity), meta.isBulk)}{" "}
                        {t(meta.unitLabel)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right text-[#47574b]">
                        {formatStockQty(soldSince, meta.isBulk)}{" "}
                        {t(meta.unitLabel)}
                      </td>
                      <td className="max-w-[220px] truncate px-4 py-3 text-[#5f6c63]">
                        {entry.note || "—"}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 text-right text-xs text-[#5f6c63]">
                        {new Intl.DateTimeFormat(dateLocale(), {
                          day: "2-digit",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        }).format(new Date(entry.created_at))}
                        <DeleteButton
                          label={t("Delete stock entry")}
                          onClick={() => onDeleteEntry(entry)}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
        <div className="border-t border-[#eef0eb] bg-[#fbfcfa] px-5 py-3 text-xs leading-5 text-[#5f6c63]">
          {t("Stock left = stock added − sold.")}
        </div>
      </div>
    </section>
  );
}

function StockForm({
  saving,
  error,
  onSubmit,
  onCancel,
}: {
  saving: boolean;
  error: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}) {
  const [stockUnit, setStockUnit] = useState<StockUnit>("500g");
  const isBulk = stockUnit === "bulk";

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <Field label={t("Packet size")} required>
        <select
          className={inputClass}
          name="stockUnit"
          value={stockUnit}
          onChange={(event) => setStockUnit(event.target.value as StockUnit)}
          required
        >
          <option value="500g">{t("500g packets")}</option>
          <option value="1kg">{t("1kg packets")}</option>
          <option value="bulk">{t("Bulk sugar (kg)")}</option>
        </select>
      </Field>
      <Field label={isBulk ? t("Quantity (kg)") : t("Number of packets")} required>
        <input
          className={inputClass}
          name="quantity"
          type="number"
          inputMode="decimal"
          min={isBulk ? "0.001" : "1"}
          step={isBulk ? "0.001" : "1"}
          required
          placeholder={isBulk ? "e.g. 50" : "e.g. 200"}
        />
      </Field>
      <Field label={isBulk ? t("Buying price per kg (₹)") : t("Buying price per packet (₹)")}>
        <input
          className={inputClass}
          name="costPerUnit"
          type="number"
          inputMode="decimal"
          min="0.01"
          step="0.01"
          placeholder={t("Optional, needed for profit")}
        />
      </Field>
      <Field label={t("Stock added on")} required>
        <input
          className={inputClass}
          name="addedOn"
          type="date"
          defaultValue={today()}
          max={today()}
          required
        />
      </Field>
      <Field label={t("Note")}>
        <input
          className={inputClass}
          name="note"
          maxLength={240}
          placeholder={t("e.g. Weekly stock from supplier")}
        />
      </Field>
      <FormError message={error} />
      <ModalActions
        onCancel={onCancel}
        saving={saving}
        submitLabel={t("Save stock")}
      />
    </form>
  );
}

function CustomerProfilePage({
  customer,
  entries,
  loading,
  error,
  onBack,
  onReceivePayment,
  onNewSale,
  onEditCustomer,
  onDeleteCustomer,
  onDeletePayment,
}: {
  customer: Customer;
  entries: LedgerEntry[];
  loading: boolean;
  error: string;
  onBack: () => void;
  onReceivePayment: () => void;
  onNewSale: () => void;
  onEditCustomer: () => void;
  onDeleteCustomer: () => void;
  onDeletePayment: (entry: LedgerEntry) => void;
}) {
  const hasDue =
    customer.pending_balance !== null && customer.pending_balance > 0;
  const hasAdvance =
    customer.advance_balance !== null && customer.advance_balance > 0;
  const isSettled =
    (customer.total_billed ?? 0) + (customer.opening_balance ?? 0) > 0 &&
    customer.pending_balance === 0 &&
    !hasAdvance;
  const closingBalance =
    customer.pending_balance !== null && customer.pending_balance > 0
      ? customer.pending_balance
      : customer.advance_balance !== null && customer.advance_balance > 0
        ? -customer.advance_balance
        : 0;
  const whatsappHref = getWhatsAppUrl(customer);
  const salesCount = entries.filter((entry) => entry.kind === "sale").length;
  const paymentCount = entries.filter((entry) => entry.kind === "payment").length;
  const totalObligation =
    (customer.total_billed ?? 0) + (customer.opening_balance ?? 0);
  const paidPercent =
    totalObligation > 0 && customer.total_paid !== null
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round((customer.total_paid / totalObligation) * 100),
          ),
        )
      : null;

  // fetchCustomerLedger already returns newest first with the running balance.
  const history = useMemo(
    () => entries.map((entry) => ({ entry, running: entry.balance })),
    [entries],
  );

  const opening = customer.opening_balance ?? 0;
  const actionClass =
    "flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-[#e6eae3] bg-white py-3 text-xs font-semibold text-[#37463a] shadow-[0_1px_2px_rgba(25,45,32,0.04)] transition active:scale-95 disabled:opacity-40";

  return (
    <div>
      <button
        type="button"
        onClick={onBack}
        className="-ml-1 inline-flex h-10 items-center gap-1.5 rounded-full pr-3 text-sm font-semibold text-[#5f6c63] transition active:bg-white"
      >
        <ArrowLeft size={18} />
        {t("Customers")}
      </button>

      <section className="mt-2 overflow-hidden rounded-[26px] border border-[#e8ece5] bg-white shadow-[0_1px_2px_rgba(25,45,32,0.04)]">
        <div className="flex items-center gap-3.5 p-4 sm:p-6">
          <CustomerAvatar
            name={customer.name}
            size="lg"
            tone={hasDue ? "due" : hasAdvance ? "advance" : "clear"}
          />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-xl font-bold tracking-[-0.03em] text-[#25372c] sm:text-2xl">
              {customer.name}
            </h2>
            <p className="mt-0.5 truncate text-sm text-[#5f6c63]">
              {[customer.phone, customer.address].filter(Boolean).join(" · ") ||
                t("No phone or area saved")}
            </p>
          </div>
          <IconAction label={t("Edit customer")} onClick={onEditCustomer}>
            <Edit size={17} />
          </IconAction>
          <IconAction label={t("Delete customer")} tone="danger" onClick={onDeleteCustomer}>
            <Trash2 size={17} />
          </IconAction>
        </div>

        <div
          className={`mx-4 rounded-2xl p-4 sm:mx-6 ${
            hasDue
              ? "bg-gradient-to-br from-[#fff1ee] to-[#fde4df]"
              : hasAdvance
                ? "bg-gradient-to-br from-[#eef7fd] to-[#dceefa]"
                : "bg-gradient-to-br from-[#eef6ee] to-[#dfeedd]"
          }`}
        >
          <p
            className={`text-xs font-semibold ${
              hasDue ? "text-[#a3503f]" : hasAdvance ? "text-[#2f6f95]" : "text-[#3c6b4b]"
            }`}
          >
            {hasDue
              ? t("Has to pay you · பாக்கி")
              : hasAdvance
                ? t("Advance with us · முன்பணம்")
                : isSettled
                  ? t("All paid")
                  : t("No sales yet")}
          </p>
          <p
            className={`mt-1 text-[32px] font-bold leading-none tracking-[-0.04em] tabular-nums ${
              hasDue ? "text-red-600" : hasAdvance ? "text-sky-700" : "text-emerald-700"
            }`}
          >
            {formatMoney(
              hasDue
                ? (customer.pending_balance as number)
                : hasAdvance
                  ? (customer.advance_balance as number)
                  : 0,
            )}
          </p>
          {hasAdvance && (
            <p className="mt-1.5 text-xs text-[#2f6f95]">
              {t("Used automatically on the next sale")}
            </p>
          )}
          {paidPercent !== null && hasDue && (
            <div className="mt-3">
              <div className="h-1.5 overflow-hidden rounded-full bg-white/70">
                <div
                  className="h-full rounded-full bg-[#2f7a50]"
                  style={{ width: `${paidPercent}%` }}
                />
              </div>
              <p className="mt-1 text-xs text-[#8a6a64]">{paidPercent}{t("% paid so far")}</p>
            </div>
          )}
        </div>

        <dl className="grid grid-cols-3 divide-x divide-[#eef0eb] px-1 py-4 text-center sm:px-3">
          <div className="px-2">
            <dt className="text-xs text-[#5f6c63]">{t("Total bills")}</dt>
            <dd className="mt-0.5 truncate text-[15px] font-bold text-[#25372c] tabular-nums">
              {formatOptionalMoney(customer.total_billed)}
            </dd>
          </div>
          <div className="px-2">
            <dt className="text-xs text-[#5f6c63]">{t("Total paid")}</dt>
            <dd className="mt-0.5 truncate text-[15px] font-bold text-[#285d42] tabular-nums">
              {formatOptionalMoney(customer.total_paid)}
            </dd>
          </div>
          <div className="px-2">
            <dt className="text-xs text-[#5f6c63]">
              {opening > 0 ? t("Old balance") : t("Last paid")}
            </dt>
            <dd
              className={`mt-0.5 truncate text-[15px] font-bold tabular-nums ${
                opening > 0 ? "text-[#8b6139]" : "text-[#25372c]"
              }`}
            >
              {opening > 0
                ? formatMoney(opening)
                : customer.last_payment_date
                  ? formatShortDate(customer.last_payment_date)
                  : "—"}
            </dd>
          </div>
        </dl>
      </section>

      <div className="mt-3 grid grid-cols-4 gap-2">
        <button
          type="button"
          className={`${actionClass} btn-green !border-[#285d42] !text-white`}
          onClick={onNewSale}
        >
          <Plus size={20} />
          {t("New sale")}
        </button>
        <button
          type="button"
          className={actionClass}
          disabled={customer.pending_balance === null}
          onClick={onReceivePayment}
        >
          <Banknote size={20} className="text-[#285d42]" />
          {t("Receive")}
        </button>
        {customer.phone ? (
          <a className={actionClass} href={`tel:${customer.phone}`}>
            <Phone size={20} className="text-[#285d42]" />
            {t("Call")}
          </a>
        ) : (
          <button type="button" className={actionClass} disabled>
            <Phone size={20} />
            {t("Call")}
          </button>
        )}
        {whatsappHref ? (
          <a
            className={actionClass}
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
          >
            <MessageCircle size={20} className="text-[#1f8a4c]" />
            <span className="text-[11px]">{t("Remind")}</span>
          </a>
        ) : (
          <button
            type="button"
            className={actionClass}
            disabled
            title={t("Needs a phone number and some due amount")}
          >
            <MessageCircle size={20} />
            <span className="text-[11px]">{t("Remind")}</span>
          </button>
        )}
      </div>

      {error && (
        <div className="mt-3">
          <FormError message={error} />
        </div>
      )}

      <section className="mt-4 overflow-hidden rounded-[22px] border border-[#e9ebe6] bg-white shadow-[0_1px_2px_rgba(25,45,32,0.04)]">
        <div className="flex items-center justify-between gap-2 border-b border-[#eef0eb] px-4 py-3.5 sm:px-5">
          <h3 className="text-base font-semibold tracking-[-0.02em] text-[#25372c]">
            {t("History")}
          </h3>
          <span className="text-xs text-[#5f6c63]">
            {t("{count} sales · {payments} payments", { count: salesCount, payments: paymentCount })}
          </span>
        </div>

        {loading ? (
          <SkeletonRows label={t("Loading history…")} />
        ) : history.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <ShoppingBag className="mx-auto text-[#8ca18d]" size={24} />
            <p className="mt-2 text-sm font-semibold text-[#37463a]">
              {t("Nothing here yet")}
            </p>
            <p className="mt-1 text-xs text-[#5f6c63]">
              {t("Sales and payments will show here.")}
            </p>
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead className="border-b border-[#eef0eb] bg-[#fbfcfa] text-xs font-semibold uppercase tracking-[0.1em] text-[#5f6c63]">
                  <tr>
                    <th className="px-5 py-2.5">{t("Date")}</th>
                    <th className="px-4 py-2.5">{t("Type & Description")}</th>
                    <th className="px-4 py-2.5 text-right">{t("Bill")}</th>
                    <th className="px-4 py-2.5 text-right">{t("Paid")}</th>
                    <th className="px-5 py-2.5 text-right">{t("Balance after")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef0eb]">
                  {history.map(({ entry, running }) => (
                    <tr
                      key={`${entry.kind}-${entry.id}`}
                      className="hover:bg-[#fafbf9]"
                    >
                      <td className="whitespace-nowrap px-5 py-3 font-medium text-[#5f6c63]">
                        {formatDate(entry.date)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-full px-2 py-0.5 text-xs font-bold uppercase tracking-wide ${
                              entry.kind === "sale"
                                ? "bg-amber-50 text-amber-700"
                                : "bg-emerald-50 text-emerald-700"
                            }`}
                          >
                            {entry.kind === "sale"
                              ? t("Sale")
                              : entry.kind === "opening"
                                ? t("Opening")
                                : t("Payment")}
                          </span>
                          <span className="font-semibold text-[#25372c]">
                            {entry.description}
                          </span>
                        </div>
                        {entry.kind === "sale" && (
                          <span className="mt-0.5 block text-xs text-[#5f6c63]">
                            {entry.sale_unit === "bulk"
                              ? `${entry.sale_quantity} kg @ ${formatMoney(entry.rate_per_unit)}`
                              : `${entry.sale_quantity} × ${entry.sale_unit} @ ${formatMoney(entry.rate_per_unit)}`}
                          </span>
                        )}
                        {entry.kind === "sale" && ledgerAdvanceNote(entry) && (
                          <span className="mt-0.5 block text-xs font-medium text-sky-700">
                            {ledgerAdvanceNote(entry)}
                          </span>
                        )}
                        {entry.kind === "payment" && (
                          <DeleteButton
                            label={t("Delete payment")}
                            onClick={() => onDeletePayment(entry)}
                          />
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right text-[#47574b]">
                        {entry.debit ? formatMoney(entry.debit) : "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-medium text-[#285d42]">
                        {entry.credit ? formatMoney(entry.credit) : "—"}
                      </td>
                      <td
                        className={`whitespace-nowrap px-5 py-3 text-right font-semibold ${
                          running > 0
                            ? "text-red-600"
                            : running < 0
                              ? "text-sky-700"
                              : "text-[#47574b]"
                        }`}
                      >
                        {formatSignedBalance(running)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-[#e5e9e2] bg-[#f8faf7]">
                  <tr className="text-xs font-semibold text-[#37463a]">
                    <td className="px-5 py-3" colSpan={2}>
                      {t("Totals")}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {formatOptionalMoney(customer.total_billed)}
                    </td>
                    <td className="px-4 py-3 text-right text-[#285d42]">
                      {formatOptionalMoney(customer.total_paid)}
                    </td>
                    <td
                      className={`px-5 py-3 text-right ${
                        closingBalance > 0
                          ? "text-red-600"
                          : closingBalance < 0
                            ? "text-sky-700"
                            : "text-emerald-700"
                      }`}
                    >
                      {formatSignedBalance(closingBalance)}
                    </td>
                  </tr>
                  <tr className="border-t border-[#e5e9e2] text-xs">
                    <td
                      className="px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.08em] text-[#5f6c63]"
                      colSpan={4}
                    >
                      {t("Balance now")}
                    </td>
                    <td
                      className={`px-5 py-2.5 text-right text-sm font-bold ${
                        closingBalance > 0
                          ? "text-red-600"
                          : closingBalance < 0
                            ? "text-sky-700"
                            : "text-emerald-700"
                      }`}
                    >
                      {formatSignedBalance(closingBalance)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <ul className="divide-y divide-[#f0f2ed] md:hidden">
              {history.map(({ entry, running }) => {
                const isSale = entry.kind === "sale";
                const isOpening = entry.kind === "opening";
                return (
                  <li key={`${entry.kind}-${entry.id}`} className="flex gap-3 px-4 py-3.5">
                    <span
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        isSale
                          ? "bg-amber-50 text-amber-700"
                          : isOpening
                            ? "bg-[#f8f1e7] text-[#8b6139]"
                            : "bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      {isSale ? (
                        <ShoppingBag size={16} />
                      ) : isOpening ? (
                        <BookOpen size={16} />
                      ) : (
                        <Banknote size={16} />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate text-sm font-semibold text-[#25372c]">
                          {isSale
                            ? entry.sale_unit === "bulk"
                              ? t("{count} kg sugar", { count: entry.sale_quantity })
                              : t("{count} × {size} packet", { count: entry.sale_quantity, size: entry.sale_unit })
                            : isOpening
                              ? t("Old balance")
                              : t("Paid · {method}", { method: paymentMethodLabel(entry.payment_method ?? "cash") })}
                        </p>
                        <p
                          className={`shrink-0 text-sm font-bold tabular-nums ${
                            isSale || isOpening ? "text-[#25372c]" : "text-[#285d42]"
                          }`}
                        >
                          {isSale || isOpening
                            ? formatMoney(entry.debit)
                            : `+${formatMoney(entry.credit)}`}
                        </p>
                      </div>
                      <div className="mt-0.5 flex items-start justify-between gap-2 text-xs">
                        <span className="min-w-0 text-[#5f6c63]">
                          {formatShortDate(entry.date)}
                          {isSale && entry.credit > 0 && (
                            <span className="text-[#285d42]">
                              {" "}{t("· paid")} {formatMoney(entry.credit)}
                            </span>
                          )}
                          {isSale && ledgerAdvanceNote(entry) && (
                            <span className="block text-sky-700">{ledgerAdvanceNote(entry)}</span>
                          )}
                          {entry.kind === "payment" && (
                            <DeleteButton
                              label={t("Delete payment")}
                              onClick={() => onDeletePayment(entry)}
                            />
                          )}
                        </span>
                        <span
                          className={`shrink-0 font-semibold ${
                            running > 0
                              ? "text-red-600"
                              : running < 0
                                ? "text-sky-600"
                                : "text-[#5f6c63]"
                          }`}
                        >
                          {formatSignedBalance(running)}
                        </span>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}

const inputClass =
  "mt-1.5 h-11 w-full rounded-xl border border-[#e4e8e1] bg-white px-3.5 text-sm text-[#25372c] outline-none placeholder:text-[#7f8981] focus:border-[#8eae94] focus:ring-2 focus:ring-[#e7f0e7]";

const primaryButton =
  "inline-flex btn-green h-11 sm:h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-65";

const secondaryButton =
  "inline-flex btn-soft h-11 sm:h-10 items-center justify-center gap-2 rounded-xl border border-[#e2e6df] bg-white px-3.5 text-sm font-semibold text-[#47574b] transition hover:bg-[#f9faf7] disabled:cursor-not-allowed disabled:opacity-65";

function CustomerAvatar({
  name,
  tone = "clear",
  size = "md",
}: {
  name: string;
  tone?: "due" | "advance" | "clear";
  size?: "md" | "lg";
}) {
  const tones = {
    due: "bg-gradient-to-br from-[#fde8e4] to-[#f9d4cd] text-[#b4412f]",
    advance: "bg-gradient-to-br from-[#e3f1fb] to-[#cfe6f6] text-[#1d6c9b]",
    clear: "bg-gradient-to-br from-[#e8f2e7] to-[#d5e8d4] text-[#2f6646]",
  };
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-full font-bold ${tones[tone]} ${
        size === "lg" ? "h-14 w-14 text-xl" : "h-11 w-11 text-base"
      }`}
    >
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

function BrandMark() {
  return (
    <div className="flex items-center gap-3">
      <img
        src="/logo.png"
        alt="Karumbu - Cane Sugar Ledger"
        className="h-12 w-auto object-contain"
      />
    </div>
  );
}

function getWhatsAppUrl(customer: Customer) {
  const phone = safeWhatsAppPhone(customer.phone);
  if (!phone || (customer.pending_balance ?? 0) <= 0) return null;
  const message = `Hello ${customer.name}, your pending balance for Karumbu Sakkarai is ${formatOptionalMoney(customer.pending_balance)}. Please let us know when convenient. Thank you.`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

function LanguageSwitch({ language }: { language: Language }) {
  return (
    <div
      role="group"
      aria-label="Language / மொழி"
      className="grid grid-cols-2 gap-1 rounded-xl border border-[#e2e6df] bg-white p-1"
    >
      {(
        [
          ["ta", "தமிழ்"],
          ["en", "English"],
        ] as const
      ).map(([value, label]) => (
        <button
          key={value}
          type="button"
          lang={value}
          aria-pressed={language === value}
          onClick={() => setLanguage(value)}
          className={`min-h-10 rounded-lg text-sm font-semibold ${
            language === value ? "bg-[#285d42] text-white" : "text-[#5f6c63]"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function DeleteButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="ml-2 inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-[#b25543]"
    >
      <Trash2 size={13} />
      {t("Delete")}
    </button>
  );
}

function IconAction({
  label,
  tone = "neutral",
  onClick,
  children,
}: {
  label: string;
  tone?: "neutral" | "danger";
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`flex h-10 w-10 items-center justify-center rounded-full border transition active:scale-95 ${
        tone === "danger"
          ? "border-[#f3dcd6] bg-[#fff8f6] text-[#b25543]"
          : "border-[#e6eae4] bg-white text-[#47574b]"
      }`}
    >
      {children}
    </button>
  );
}

const menuItemClass =
  "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium text-[#37463a] transition hover:bg-[#f4f8f2] focus:bg-[#f4f8f2] focus:outline-none disabled:cursor-not-allowed disabled:text-[#5f6c63] disabled:hover:bg-transparent";

function CustomerActionsMenu({
  customer,
  onDetails,
  onReceive,
  onLedger,
  onEdit,
  triggerClassName = "",
}: {
  customer: Customer;
  onDetails: () => void;
  onReceive: () => void;
  onLedger: () => void;
  onEdit: () => void;
  triggerClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{
    top?: number;
    bottom?: number;
    right: number;
    maxHeight: number;
  } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const close = useCallback((refocus = false) => {
    setOpen(false);
    setPosition(null);
    if (refocus) triggerRef.current?.focus({ preventScroll: true });
  }, []);

  const toggle = () => {
    if (open) {
      close();
      return;
    }

    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;

    const width = 224;
    const estimatedHeight = 268;
    const spaceBelow = window.innerHeight - rect.bottom;

    const right = Math.max(
      8,
      Math.min(
        window.innerWidth - rect.right,
        Math.max(8, window.innerWidth - width - 8),
      ),
    );

    if (spaceBelow < estimatedHeight && rect.top > spaceBelow) {
      const bottom = window.innerHeight - rect.top + 6;
      setPosition({
        bottom,
        right,
        maxHeight: Math.max(180, window.innerHeight - bottom - 12),
      });
    } else {
      const top = rect.bottom + 6;
      setPosition({
        top,
        right,
        maxHeight: Math.max(180, window.innerHeight - top - 12),
      });
    }
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        menuRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return;
      }
      close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close(true);
      }
    };
    const onReposition = () => close();

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onReposition);
    window.addEventListener("scroll", onReposition, true);

    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onReposition);
      window.removeEventListener("scroll", onReposition, true);
    };
  }, [open, close]);

  const hasDue =
    customer.pending_balance !== null && customer.pending_balance > 0;
  const hasAdvance =
    customer.advance_balance !== null && customer.advance_balance > 0;
  const canReceive = customer.pending_balance !== null;
  const whatsappUrl = getWhatsAppUrl(customer);

  return (
    <div className="relative inline-flex">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Actions for ${customer.name}`}
        title={t("More actions")}
        onClick={toggle}
        className={`inline-flex shrink-0 items-center justify-center rounded-lg transition ${
          open
            ? "bg-[#e7efe6] text-[#285d42]"
            : "text-[#5f6c63] hover:bg-[#edf2eb] hover:text-[#285d42]"
        } ${triggerClassName || "h-8 w-8"}`}
      >
        <MoreVertical size={17} />
      </button>

      {open && position && (
        <div
          ref={menuRef}
          role="menu"
          aria-label={`Actions for ${customer.name}`}
          style={{
            position: "fixed",
            top: position.top,
            bottom: position.bottom,
            right: position.right,
            width: 224,
            maxHeight: position.maxHeight,
          }}
          className="z-50 overflow-y-auto rounded-xl border border-[#e4e9e1] bg-white p-1.5 shadow-[0_12px_30px_rgba(24,40,30,0.16)]"
        >
          <button
            type="button"
            role="menuitem"
            className={menuItemClass}
            onClick={() => {
              close();
              onDetails();
            }}
          >
            <Eye size={15} className="text-[#5f6c63]" />
            {t("Details")}
          </button>

          <button
            type="button"
            role="menuitem"
            disabled={!canReceive}
            title={
              canReceive
                ? "Collect dues or save an extra payment as advance"
                : "Customer balances are unavailable"
            }
            className={menuItemClass}
            onClick={() => {
              close();
              onReceive();
            }}
          >
            <Banknote size={15} className="text-[#5f6c63]" />
            {t("Receive / Advance")}
            {hasDue && (
              <span className="ml-auto text-xs font-semibold text-red-600">
                {formatMoney(customer.pending_balance as number)}
              </span>
            )}
            {hasAdvance && (
              <span className="ml-auto text-xs font-semibold text-sky-700">
                {formatMoney(customer.advance_balance as number)}
              </span>
            )}
          </button>

          <button
            type="button"
            role="menuitem"
            className={menuItemClass}
            onClick={() => {
              close();
              onLedger();
            }}
          >
            <BookOpen size={15} className="text-[#5f6c63]" />
            {t("Ledger")}
          </button>

          {whatsappUrl ? (
            <a
              role="menuitem"
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={menuItemClass}
              onClick={() => close()}
            >
              <MessageCircle size={15} className="text-emerald-700" />
              WhatsApp
            </a>
          ) : (
            <button
              type="button"
              role="menuitem"
              disabled
              title={
                customer.pending_balance === null
                  ? "The current balance is unavailable."
                  : "A valid 10-digit phone number is required for WhatsApp."
              }
              className={menuItemClass}
            >
              <MessageCircle size={15} className="text-[#5f6c63]" />
              WhatsApp
            </button>
          )}

          <div className="my-1 h-px bg-[#eef1eb]" />

          <button
            type="button"
            role="menuitem"
            className={menuItemClass}
            onClick={() => {
              close();
              onEdit();
            }}
          >
            <Edit size={15} className="text-[#5f6c63]" />
            {t("Edit customer")}
          </button>
        </div>
      )}
    </div>
  );
}

function StockAlerts({
  data,
  loading,
  onManage,
}: {
  data: StockOverview | null;
  loading: boolean;
  onManage: () => void;
}) {
  const units = STOCK_UNIT_ORDER.map((unit) => ({
    unit,
    meta: STOCK_UNIT_META[unit],
    summary: data?.units[unit],
  }));
  const alerts = units.filter(({ meta, summary }) => {
    // Never stocked: the shop does not track this size, so nothing ran out.
    if (!summary?.trackingSince) return false;
    const threshold = meta.isBulk ? 10 : 20;
    return summary.remaining <= threshold;
  });

  const tracking =
    data?.available && units.some(({ summary }) => summary?.trackingSince);

  return (
    <section className="flex flex-col rounded-[22px] border border-[#e8ece5] bg-white p-4 shadow-[0_1px_2px_rgba(25,45,32,0.04)] sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold tracking-[-0.02em] text-[#25372c]">
              {t("Stock")}
            </h3>
            {tracking && (
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                  alerts.length
                    ? "bg-red-50 text-red-700"
                    : "bg-emerald-50 text-emerald-800"
                }`}
              >
                {alerts.length
                  ? t("{count} running low", { count: alerts.length })
                  : t("All good")}
              </span>
            )}
          </div>

        </div>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#edf4eb] text-[#52795a]">
          <Boxes size={18} />
        </span>
      </div>

      {loading && !data ? (
        <SkeletonRows label={t("Checking stock…")} rows={2} />
      ) : !tracking ? (
        <div className="mt-4 flex-1 rounded-xl border border-dashed border-[#e2e6df] bg-[#fafbf9] px-4 py-6 text-center">
          <p className="text-sm font-semibold text-[#37463a]">
            {t("Stock tracking is not set up")}
          </p>
          <p className="mt-1 text-xs leading-5 text-[#5f6c63]">
            {t("Add your first stock entry to see alerts here.")}
          </p>
        </div>
      ) : alerts.length === 0 ? (
        <div className="mt-4 flex flex-1 items-center gap-2.5 rounded-xl border border-[#dceade] bg-[#f3f9f1] px-4 py-5">
          <Check size={18} className="shrink-0 text-[#3f7a56]" />
          <div>
            <p className="text-sm font-semibold text-[#356347]">
              {t("Stock is fine")}
            </p>
            <p className="mt-0.5 text-xs text-[#5f6c63]">
              {t("Nothing is running low.")}
            </p>
          </div>
        </div>
      ) : (
        <ul className="mt-3 flex-1 space-y-2">
          {alerts.map(({ unit, meta, summary }) => {
            const remaining = summary?.remaining ?? 0;
            const empty = remaining <= 0;
            return (
              <li
                key={unit}
                className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 ${
                  empty
                    ? "border-[#f3d9d4] bg-[#fff7f4]"
                    : "border-[#f0e4c8] bg-[#fffcf2]"
                }`}
              >
                <div className="min-w-0">
                  <span className="block text-xs font-semibold text-[#37463a]">
                    {t(meta.label)}
                  </span>
                  <span className="mt-0.5 block text-xs text-[#5f6c63]">
                    {t("Only {quantity} {unit} left", { quantity: formatStockQty(remaining, meta.isBulk), unit: t(meta.unitLabel) })}
                  </span>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${
                    empty
                      ? "bg-red-100 text-red-700"
                      : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {empty ? t("Out of stock") : t("Low stock")}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <button
        type="button"
        onClick={onManage}
        className="mt-3 inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#e2e7e0] bg-white px-3 text-xs font-semibold text-[#37463a] transition active:scale-[0.98]"
      >
        {t("Open stock")}
        <ArrowUpRight size={13} />
      </button>
    </section>
  );
}

function DashboardTransactions({
  loading,
  sales,
  payments,
  customers,
  onViewAll,
}: {
  loading: boolean;
  sales: CustomerSummaryResult["recentSales"];
  payments: CustomerSummaryResult["recentPayments"];
  customers: Customer[];
  onViewAll: () => void;
}) {
  const customerNames = new Map(
    customers.map((customer) => [customer.id, customer.name]),
  );

  const currentDues = currentSaleDues(sales, customers);
  const rows: Array<{
    key: string;
    kind: "sale" | "payment";
    customerId: string;
    date: string;
    createdAt: string;
    amount: number;
    balance: number | null;
    status: "completed" | "cancelled" | null;
  }> = [
    ...sales.map((sale) => ({
      key: `sale-${sale.id}`,
      kind: "sale" as const,
      customerId: sale.customer_id,
      date: sale.sale_date,
      createdAt: sale.created_at,
      amount: Number(sale.total_amount),
      balance: currentDues.get(sale.id) ?? 0,
      status: sale.status,
    })),
    ...payments.map((payment) => ({
      key: `payment-${payment.id}`,
      kind: "payment" as const,
      customerId: payment.customer_id,
      date: payment.payment_date,
      createdAt: payment.created_at,
      amount: Number(payment.amount),
      balance: null,
      status: null,
    })),
  ]
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .slice(0, 8);

  return (
    <section className="flex flex-col overflow-hidden rounded-[22px] border border-[#e8ece5] bg-white shadow-[0_1px_2px_rgba(25,45,32,0.04)]">
      <div className="flex items-center justify-between gap-3 border-b border-[#eef0eb] px-4 py-3.5 sm:px-5">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base font-semibold tracking-[-0.02em] text-[#25372c]">
              {t("Recent activity")}
            </h3>
          </div>
        </div>
        <button
          type="button"
          onClick={onViewAll}
          className="inline-flex h-9 items-center gap-1 rounded-full bg-[#f0f5ef] px-3 text-xs font-semibold text-[#285d42] transition active:scale-95"
        >
          {t("See all")}
          <ArrowUpRight size={13} />
        </button>
      </div>

      {loading ? (
        <SkeletonRows label={t("Loading…")} />
      ) : rows.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center px-5 py-10 text-center">
          <ShoppingBag className="text-[#8ca18d]" size={22} />
          <p className="mt-2 text-sm font-semibold text-[#37463a]">
            {t("No transactions yet")}
          </p>
          <p className="mt-1 text-xs text-[#5f6c63]">
            {t("New sales and payments show here.")}
          </p>
        </div>
      ) : (
        <ul className="flex-1 divide-y divide-[#eef0eb]">
          {rows.map((row) => (
            <li
              key={row.key}
              className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                    row.kind === "sale"
                      ? "bg-amber-50 text-amber-700"
                      : "bg-emerald-50 text-emerald-700"
                  }`}
                >
                  {row.kind === "sale" ? (
                    <ShoppingBag size={15} />
                  ) : (
                    <Banknote size={15} />
                  )}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[#25372c]">
                    {customerNames.get(row.customerId) ?? t("Customer")}
                  </p>
                  <p className="mt-0.5 text-xs text-[#5f6c63]">
                    {formatShortDate(row.date)} ·{" "}
                    {row.kind === "sale" ? t("Sale") : t("Payment")}
                    {row.status === "cancelled" ? ` ${t("· Cancelled")}` : ""}
                  </p>
                </div>
              </div>
              <div className="shrink-0 text-right">
                <p
                  className={`text-sm font-bold ${
                    row.status === "cancelled"
                      ? "text-[#5f6c63] line-through"
                      : row.kind === "payment"
                        ? "text-emerald-700"
                        : "text-[#25372c]"
                  }`}
                >
                  {row.kind === "payment" ? "+" : ""}
                  {formatMoney(row.amount)}
                </p>
                <p
                  className={`mt-0.5 text-xs ${
                    row.status === "cancelled"
                      ? "text-[#5f6c63]"
                      : row.kind === "sale" && (row.balance ?? 0) > 0
                        ? "text-red-600"
                        : "text-[#5f6c63]"
                  }`}
                >
                  {row.status === "cancelled"
                    ? t("Cancelled")
                    : row.kind === "sale"
                      ? (row.balance ?? 0) > 0
                        ? t("{amount} due", { amount: formatMoney(row.balance ?? 0) })
                        : t("Fully paid")
                      : t("Payment received")}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}

    </section>
  );
}

function saleItemsLabel(sale: SaleRecord | Bill): string {
  if ("items" in sale && sale.items.length > 1) {
    return sale.items.map((item) => saleItemsLabel(item)).join(" + ");
  }
  return sale.sale_unit === "bulk"
    ? t("{count} kg bulk", { count: Number(sale.sale_quantity) })
    : `${Number(sale.sale_quantity)} × ${sale.sale_unit}`;
}

function ledgerAdvanceNote(entry: LedgerEntry) {
  if (entry.kind !== "sale") return "";
  const parts: string[] = [];
  if (entry.credit_applied > 0) {
    parts.push(t("Advance used {amount}", { amount: formatMoney(entry.credit_applied) }));
  }
  if (entry.overpaid_amount > 0) {
    parts.push(t("Extra to advance {amount}", { amount: formatMoney(entry.overpaid_amount) }));
  }
  return parts.join(" · ");
}

function paymentMethodLabel(method: PaymentMethod) {
  if (method === "upi") return "UPI";
  if (method === "bank") return t("Bank transfer");
  if (method === "other") return t("Other");
  return t("Cash");
}

/**
 * What is still unpaid on each sale *today*. A sale's stored `balance` is the
 * amount left unpaid at the moment of the sale; later payments reduce the
 * customer's total due but never touch that column. Payments clear the oldest
 * bills first, so the customer's current due is assigned to their newest
 * unpaid bills, each capped at what cash did not cover on that bill (advance
 * used on it can disappear later, when its payment or sale is removed).
 */
function currentSaleDues(
  sales: SaleRecord[],
  customers: Customer[],
): Map<string, number> {
  const dueByCustomer = new Map(
    customers.map((customer) => [customer.id, customer.pending_balance]),
  );
  const newestFirst = sales
    .filter((sale) => sale.status === "completed")
    .sort(
      (left, right) =>
        right.sale_date.localeCompare(left.sale_date) ||
        right.created_at.localeCompare(left.created_at),
    );
  const remaining = new Map<string, number>();
  const result = new Map<string, number>();
  for (const sale of newestFirst) {
    const unpaidAtSale = Math.max(0, Number(sale.balance));
    const customerDue = dueByCustomer.get(sale.customer_id);
    if (customerDue == null) {
      result.set(sale.id, unpaidAtSale);
      continue;
    }
    const left = remaining.get(sale.customer_id) ?? customerDue;
    const notPaidInCash = Number(sale.total_amount) - Number(sale.amount_paid);
    const due = Math.round(Math.min(notPaidInCash, Math.max(0, left)) * 100) / 100;
    remaining.set(sale.customer_id, left - due);
    result.set(sale.id, due);
  }
  return result;
}

function saleStatusBadge(sale: SaleRecord, currentDue = Number(sale.balance)) {
  if (sale.status === "cancelled") {
    return { label: t("Cancelled"), className: "bg-slate-100 text-slate-600" };
  }
  const payable =
    Number(sale.total_amount) - Number(sale.credit_applied ?? 0);
  if (currentDue <= 0) {
    return { label: t("Paid"), className: "bg-emerald-50 text-emerald-700" };
  }
  if (currentDue < payable) {
    return { label: t("Part paid"), className: "bg-amber-50 text-amber-700" };
  }
  return { label: t("Not paid"), className: "bg-red-50 text-red-700" };
}

function SalesManagement({
  sales: saleRows,
  customers,
  loading,
  error,
  onEdit,
  onCancel,
  onReceipt,
  onRetry,
}: {
  sales: SaleRecord[];
  customers: Customer[];
  loading: boolean;
  error: string;
  onEdit: (sale: Bill) => void;
  onCancel: (sale: Bill) => void;
  onReceipt: (sale: Bill) => void;
  onRetry: () => void;
}) {
  const sales = useMemo(() => groupBills(saleRows), [saleRows]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "completed" | "cancelled"
  >("all");
  const [paymentFilter, setPaymentFilter] = useState<"all" | "cash" | "upi">(
    "all",
  );
  const customerMap = new Map(
    customers.map((customer) => [customer.id, customer]),
  );

  const query = search.trim().toLowerCase();
  const filtered = sales.filter((sale) => {
    const customer = customerMap.get(sale.customer_id);
    const matchesSearch =
      !query ||
      (customer?.name ?? "").toLowerCase().includes(query) ||
      (customer?.phone ?? "").toLowerCase().includes(query) ||
      (sale.notes ?? "").toLowerCase().includes(query);
    const matchesStatus =
      statusFilter === "all" || sale.status === statusFilter;
    const matchesPayment =
      paymentFilter === "all" || sale.payment_method === paymentFilter;
    return matchesSearch && matchesStatus && matchesPayment;
  });

  const dues = useMemo(
    () => currentSaleDues(sales, customers),
    [sales, customers],
  );
  const completed = filtered.filter((sale) => sale.status === "completed");
  const billed = completed.reduce(
    (sum, sale) => sum + Number(sale.total_amount),
    0,
  );
  const collected = completed.reduce(
    (sum, sale) =>
      sum + Number(sale.amount_paid) + Number(sale.overpaid_amount),
    0,
  );
  const stillDue = completed.reduce(
    (sum, sale) => sum + (dues.get(sale.id) ?? 0),
    0,
  );
  const discounts = completed.reduce(
    (sum, sale) => sum + Number(sale.discount_amount),
    0,
  );

  const firstLoad = loading && sales.length === 0;
  const summaryItems = [
    { label: t("Total bills"), value: formatMetric(billed, firstLoad, false), tone: "text-[#25372c]" },
    { label: t("Paid at sale"), value: formatMetric(collected, firstLoad, false), tone: "text-[#285d42]" },
    {
      label: t("Still due"),
      value: formatMetric(stillDue, firstLoad, false),
      tone: stillDue > 0 ? "text-red-600" : "text-emerald-700",
    },
    { label: t("Discount given"), value: formatMetric(discounts, firstLoad, false), tone: "text-[#9a6133]" },
  ];

  return (
    <section
      aria-label={t("Sales")}
      className="overflow-hidden rounded-[22px] border border-[#e8ece5] bg-white shadow-[0_1px_2px_rgba(25,45,32,0.04)]"
    >
      <div className="grid grid-cols-2 gap-px border-b border-[#eef0eb] bg-[#eef0eb] lg:grid-cols-4">
        {summaryItems.map((item) => (
          <div key={item.label} className="bg-white px-4 py-3.5 sm:px-6">
            <span className="block text-xs font-medium text-[#5f6c63]">
              {item.label}
            </span>
            <span
              className={`mt-0.5 block truncate text-base font-bold tracking-[-0.02em] tabular-nums ${item.tone}`}
            >
              {item.value}
            </span>
          </div>
        ))}
      </div>

      <div className="space-y-2.5 border-b border-[#eef0eb] px-4 py-3 sm:flex sm:items-center sm:gap-3 sm:space-y-0 sm:px-6">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search
            size={16}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5f6c63]"
          />
          <input
            type="search"
            className={`${inputClass} !mt-0 pl-10`}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("Search customer or note")}
            aria-label={t("Search sales")}
          />
        </div>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
          {(
            [
              ["all", "all", t("All")],
              ["completed", "all", t("Active")],
              ["all", "cash", t("Cash")],
              ["all", "upi", "UPI"],
              ["cancelled", "all", t("Cancelled")],
            ] as const
          ).map(([status, method, label]) => {
            const active = statusFilter === status && paymentFilter === method;
            return (
              <button
                key={label}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setStatusFilter(status);
                  setPaymentFilter(method);
                }}
                className={`h-9 shrink-0 rounded-full border px-3.5 text-xs font-semibold transition active:scale-95 ${
                  active
                    ? "border-[#285d42] bg-[#285d42] text-white"
                    : "border-[#e2e6df] bg-white text-[#5f6c63]"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
        <span className="hidden text-xs text-[#5f6c63] sm:ml-auto sm:block">
          {filtered.length} {t("of")} {sales.length}
        </span>
      </div>

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-100 bg-amber-50 px-5 py-3 text-xs text-amber-900 sm:px-6">
          <span>{t(error)}</span>
          <button
            type="button"
            className="rounded-lg border border-amber-200 bg-white px-2.5 py-1 font-semibold text-amber-900"
            onClick={onRetry}
          >
            {t("Try again")}
          </button>
        </div>
      )}

      {loading && sales.length === 0 ? (
        <SkeletonRows label={t("Loading sales…")} />
      ) : filtered.length === 0 ? (
        <div className="px-5 py-14 text-center">
          <ShoppingBag className="mx-auto text-[#8ca18d]" size={24} />
          <p className="mt-2 text-sm font-semibold text-[#37463a]">
            {sales.length === 0 ? t("No sales yet") : t("No sales found")}
          </p>
          <p className="mt-1 text-xs text-[#5f6c63]">
            {sales.length === 0
              ? t("Tap + to record your first sale.")
              : t("Try another name or filter.")}
          </p>
        </div>
      ) : (
        <>
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full min-w-[1080px] text-left">
              <thead className="border-b border-[#eef0eb] bg-[#fbfcfa]">
                <tr className="text-xs font-semibold uppercase tracking-[0.12em] text-[#5f6c63]">
                  <th className="px-5 py-3">{t("Date")}</th>
                  <th className="px-4 py-3">{t("Customer")}</th>
                  <th className="px-4 py-3">{t("Sale details")}</th>
                  <th className="px-4 py-3">{t("Paid at sale")}</th>
                  <th className="px-4 py-3 text-right">{t("Bill")}</th>
                  <th className="px-4 py-3 text-right">{t("Due now")}</th>
                  <th className="px-4 py-3 text-center">{t("Status")}</th>
                  <th className="px-5 py-3 text-right">{t("Actions")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef0eb]">
                {filtered.map((sale) => {
                  const customer = customerMap.get(sale.customer_id);
                  const currentDue = dues.get(sale.id) ?? 0;
                  const status = saleStatusBadge(sale, currentDue);
                  const total = Number(sale.total_amount);
                  const paidNow = Number(sale.amount_paid);
                  const overpaid = Number(sale.overpaid_amount);
                  const creditUsed = Number(sale.credit_applied ?? 0);
                  const balance = Number(sale.balance);
                  const isCancelled = sale.status === "cancelled";

                  return (
                    <tr
                      key={sale.id}
                      className={`transition-colors hover:bg-[#fafbf9] ${
                        isCancelled ? "bg-[#fbfbfb] text-[#5f6c63]" : ""
                      }`}
                    >
                      <td className="whitespace-nowrap px-5 py-3.5">
                        <span className="block text-xs font-semibold text-[#37463a]">
                          {formatDate(sale.sale_date)}
                        </span>
                        <span className="mt-0.5 block text-xs text-[#5f6c63]">
                          {new Intl.DateTimeFormat(dateLocale(), {
                            hour: "2-digit",
                            minute: "2-digit",
                          }).format(new Date(sale.created_at))}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="block text-sm font-semibold text-[#25372c]">
                          {customer?.name ?? t("Customer")}
                        </span>
                        <span className="mt-0.5 block text-xs text-[#5f6c63]">
                          {customer?.phone || t("No phone")}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="inline-flex rounded-md bg-[#f2f5ef] px-2 py-0.5 text-xs font-semibold text-[#47574b]">
                          {saleItemsLabel(sale)}
                        </span>
                        {sale.items.length === 1 && (
                          <span className="mt-1 block text-xs text-[#5f6c63]">
                            @ {formatMoney(Number(sale.rate_per_unit))}
                            {sale.sale_unit === "bulk" ? ` ${t("/ kg")}` : ` ${t("each")}`}
                          </span>
                        )}
                        {Number(sale.discount_amount) > 0 && (
                          <span className="mt-0.5 block text-xs font-medium text-[#9a6133]">
                            {t("Discount")} {formatMoney(Number(sale.discount_amount))}
                          </span>
                        )}
                        {sale.notes && (
                          <span className="mt-0.5 block max-w-[190px] truncate text-xs italic text-[#5f6c63]">
                            {sale.notes}
                          </span>
                        )}
                        {sale.status === "cancelled" && sale.cancel_reason && (
                          <span className="mt-0.5 block max-w-[190px] truncate text-xs text-[#9a6a60]">
                            {t("Cancelled:")} {sale.cancel_reason}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-bold ${
                            sale.payment_method === "upi"
                              ? "bg-sky-50 text-sky-700"
                              : "bg-emerald-50 text-emerald-700"
                          }`}
                        >
                          {paymentMethodLabel(sale.payment_method)}
                        </span>
                        <div className="mt-2 space-y-1 text-xs">
                          <div className="flex items-baseline justify-between gap-3">
                            <span className="text-[#5f6c63]">{t("Paid now")}</span>
                            <span className="font-semibold text-[#285d42]">
                              {formatMoney(paidNow)}
                            </span>
                          </div>
                          {creditUsed > 0 && (
                            <div className="flex items-baseline justify-between gap-3">
                              <span className="text-[#5f6c63]">
                                {t("Advance used")}
                              </span>
                              <span className="font-semibold text-sky-700">
                                {formatMoney(creditUsed)}
                              </span>
                            </div>
                          )}
                          {overpaid > 0 && (
                            <div className="flex items-baseline justify-between gap-3">
                              <span className="text-[#5f6c63]">
                                {t("Extra → advance")}
                              </span>
                              <span className="font-semibold text-sky-700">
                                {formatMoney(overpaid)}
                              </span>
                            </div>
                          )}
                        </div>
                      </td>
                      <td
                        className={`whitespace-nowrap px-4 py-3.5 text-right align-top text-sm font-semibold ${
                          isCancelled
                            ? "text-[#5f6c63] line-through"
                            : "text-[#37463a]"
                        }`}
                      >
                        {formatMoney(total)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right align-top">
                        {isCancelled ? (
                          <span className="text-sm font-semibold text-[#5f6c63]">
                            —
                          </span>
                        ) : currentDue > 0 ? (
                          <>
                            <span className="block text-sm font-bold text-red-600">
                              {t("Due")} {formatMoney(currentDue)}
                            </span>
                            <span className="mt-0.5 block text-xs text-[#8f4030]">
                              {t("still to pay")}
                            </span>
                          </>
                        ) : balance > 0 ? (
                          <>
                            <span className="block text-sm font-bold text-emerald-700">
                              {t("Paid")}
                            </span>
                            <span className="mt-0.5 block text-xs text-[#5f6c63]">
                              {t("paid later")}
                            </span>
                          </>
                        ) : overpaid > 0 ? (
                          <>
                            <span className="block text-sm font-bold text-sky-700">
                              {t("Advance")} {formatMoney(overpaid)}
                            </span>
                            <span className="mt-0.5 block text-xs text-[#2f6f95]">
                              {t("saved for next sale")}
                            </span>
                          </>
                        ) : creditUsed > 0 ? (
                          <>
                            <span className="block text-sm font-bold text-emerald-700">
                              {t("Settled")}
                            </span>
                            <span className="mt-0.5 block text-xs text-[#5f6c63]">
                              {t("covered by advance")}
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="block text-sm font-bold text-emerald-700">
                              {t("Settled")}
                            </span>
                            <span className="mt-0.5 block text-xs text-[#5f6c63]">
                              {t("fully paid")}
                            </span>
                          </>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${status.className}`}
                        >
                          {status.label}
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            title={t("Print receipt")}
                            aria-label={`Print receipt for ${customer?.name ?? "sale"}`}
                            onClick={() => onReceipt(sale)}
                            className="rounded-lg border border-[#e6eae4] bg-white p-1.5 text-[#5f6c63] transition hover:bg-[#f3f6f1]"
                          >
                            <Printer size={14} />
                          </button>
                          {sale.status === "completed" && (
                            <>
                              <button
                                type="button"
                                title={t("Edit sale")}
                                aria-label={t("Edit sale")}
                                onClick={() => onEdit(sale)}
                                className="rounded-lg border border-[#e6eae4] bg-white p-1.5 text-[#5f6c63] transition hover:bg-[#f3f6f1]"
                              >
                                <Edit size={14} />
                              </button>
                              <button
                                type="button"
                                title={t("Cancel sale")}
                                aria-label={t("Cancel sale")}
                                onClick={() => onCancel(sale)}
                                className="rounded-lg border border-[#f0d9d4] bg-white p-1.5 text-[#b25543] transition hover:bg-[#fff4f1]"
                              >
                                <Ban size={14} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <ul className="divide-y divide-[#f0f2ed] lg:hidden">
            {filtered.map((sale) => {
              const customer = customerMap.get(sale.customer_id);
              const currentDue = dues.get(sale.id) ?? 0;
              const status = saleStatusBadge(sale, currentDue);
              const isCancelled = sale.status === "cancelled";
              const discount = Number(sale.discount_amount);

              return (
                <li key={sale.id} className={isCancelled ? "opacity-70" : ""}>
                  <button
                    type="button"
                    onClick={() => onReceipt(sale)}
                    className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition active:bg-[#f6f8f4]"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold text-[#25372c]">
                        {customer?.name ?? t("Customer")}
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-[#5f6c63]">
                        {saleItemsLabel(sale)} · {formatShortDate(sale.sale_date)} ·{" "}
                        {paymentMethodLabel(sale.payment_method)}
                        {discount > 0 ? ` · ${t("{amount} off", { amount: formatMoney(discount) })}` : ""}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span
                        className={`block text-[15px] font-bold tabular-nums ${
                          isCancelled ? "text-[#5f6c63] line-through" : "text-[#25372c]"
                        }`}
                      >
                        {formatMoney(Number(sale.total_amount))}
                      </span>
                      <span
                        className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${status.className}`}
                      >
                        {currentDue > 0 && !isCancelled
                          ? t("{amount} due", { amount: formatMoney(currentDue) })
                          : status.label}
                      </span>
                    </span>
                    <ChevronRight size={16} className="shrink-0 text-[#5f6c63]" />
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#eef0eb] bg-[#fbfcfa] px-5 py-3 text-xs text-[#5f6c63]">
        <span>
          {t(filtered.length === 1 ? "{count} sale · newest first" : "{count} sales · newest first", { count: filtered.length })}
        </span>
        <span>{t("Cancelled sales are not counted")}</span>
      </div>
    </section>
  );
}

function ReceiptView({
  sale,
  customer,
  onEdit,
  onCancel,
}: {
  sale: Bill;
  customer: Customer | undefined;
  onEdit: (item: SaleRecord) => void;
  onCancel: () => void;
}) {
  const total = Number(sale.total_amount);
  const discount = Number(sale.discount_amount);
  const gross = total + discount;
  const overpaid = Number(sale.overpaid_amount);
  const creditUsed = Number(sale.credit_applied ?? 0);
  const paid = Number(sale.amount_paid) + overpaid;
  const balance = Number(sale.balance);
  const whatsappUrl = getBillWhatsAppUrl(sale, customer);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#e4e8e1] bg-[#fdfcf8] p-5 font-mono text-xs leading-5 text-[#37463a]">
        <div className="text-center">
          <p className="text-sm font-bold tracking-[0.2em] text-[#25372c]">
            KARUMBU SAKKARAI
          </p>
          <p className="text-xs uppercase tracking-[0.14em] text-[#5f6c63]">
            {t("Cane sugar ledger")}
          </p>
          <p className="mt-1 text-xs text-[#5f6c63]">
            {t("Receipt #")}{sale.id.slice(0, 8).toUpperCase()}
          </p>
        </div>
        <div className="my-3 border-t border-dashed border-[#cfd6cc]" />
        <div className="flex justify-between gap-4">
          <span className="text-[#5f6c63]">{t("Date")}</span>
          <span className="font-semibold">{formatDate(sale.sale_date)}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-[#5f6c63]">{t("Customer")}</span>
          <span className="text-right font-semibold">
            {customer?.name ?? t("Customer")}
          </span>
        </div>
        {customer?.phone && (
          <div className="flex justify-between gap-4">
            <span className="text-[#5f6c63]">{t("Phone")}</span>
            <span>{customer.phone}</span>
          </div>
        )}
        <div className="my-3 border-t border-dashed border-[#cfd6cc]" />
        {sale.items.map((item) => (
          <div key={item.id} className="flex items-center justify-between gap-3">
            <span className="min-w-0">
              <span className="font-semibold">{saleItemsLabel(item)}</span>
              <span className="text-[#5f6c63]">
                {" "}@ {formatMoney(Number(item.rate_per_unit))}
              </span>
            </span>
            <span className="flex items-center gap-1">
              {formatMoney(Number(item.total_amount) + Number(item.discount_amount))}
              {sale.items.length > 1 && sale.status === "completed" && (
                <button
                  type="button"
                  aria-label={t("Edit {item}", { item: saleItemsLabel(item) })}
                  onClick={() => onEdit(item)}
                  className="-my-1 -mr-3 flex h-10 w-10 items-center justify-center text-[#285d42]"
                >
                  <Edit size={15} />
                </button>
              )}
            </span>
          </div>
        ))}
        {discount > 0 && (
          <>
            <div className="flex justify-between gap-4">
              <span className="text-[#5f6c63]">{t("Amount")}</span>
              <span>{formatMoney(gross)}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-[#5f6c63]">{t("Discount")}</span>
              <span>- {formatMoney(discount)}</span>
            </div>
          </>
        )}
        <div className="my-3 border-t border-dashed border-[#cfd6cc]" />
        <div className="flex justify-between gap-4 text-sm font-bold text-[#25372c]">
          <span>{t("Bill total")}</span>
          <span>{formatMoney(total)}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-[#5f6c63]">{t("Paid")}</span>
          <span className="font-semibold text-[#285d42]">
            {formatMoney(paid)}
          </span>
        </div>
        {creditUsed > 0 && (
          <div className="flex justify-between gap-4">
            <span className="text-[#5f6c63]">{t("Advance used")}</span>
            <span className="font-semibold text-sky-700">
              {formatMoney(creditUsed)}
            </span>
          </div>
        )}
        {overpaid > 0 && (
          <div className="flex justify-between gap-4">
            <span className="text-[#5f6c63]">{t("Extra (kept as advance)")}</span>
            <span className="font-semibold text-[#285d42]">
              {formatMoney(overpaid)}
            </span>
          </div>
        )}
        <div className="flex justify-between gap-4 font-bold">
          <span>{t("Unpaid on this bill")}</span>
          <span className={balance > 0 ? "text-red-600" : "text-emerald-700"}>
            {formatMoney(balance)}
          </span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-[#5f6c63]">{t("Paid by")}</span>
          <span className="font-semibold">
            {paymentMethodLabel(sale.payment_method)}
          </span>
        </div>
        {sale.status === "cancelled" && (
          <p className="mt-3 rounded-md border border-red-200 bg-red-50 py-1 text-center text-xs font-bold tracking-[0.18em] text-red-600">
            {t("CANCELLED")}
          </p>
        )}
        {sale.notes && (
          <p className="mt-3 border-t border-dashed border-[#cfd6cc] pt-2 text-xs text-[#5f6c63]">
            {t("Note:")} {sale.notes}
          </p>
        )}
        {sale.status === "cancelled" && sale.cancel_reason && (
          <p className="mt-1 text-xs text-[#9a6a60]">
            {t("Cancelled:")} {sale.cancel_reason}
          </p>
        )}
        <p className="mt-4 text-center text-xs text-[#5f6c63]">
          {t("Thank you!")}
        </p>
      </div>
      {whatsappUrl ? (
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex h-12 items-center justify-center gap-2 rounded-xl bg-[#1f8a4c] text-sm font-semibold text-white transition active:scale-[0.98]"
        >
          <MessageCircle size={18} />
          {t("Send bill on WhatsApp")}
        </a>
      ) : (
        <p className="rounded-xl bg-[#f6f8f4] px-4 py-3 text-center text-xs text-[#5f6c63]">
          {t("Add a phone number to this customer to send the bill on WhatsApp.")}
        </p>
      )}
      <div
        className={`grid gap-2 ${
          sale.status !== "completed"
            ? "grid-cols-1"
            : sale.items.length > 1
              ? "grid-cols-2"
              : "grid-cols-3"
        }`}
      >
        <button
          type="button"
          className={secondaryButton}
          onClick={() => printReceipt(sale, customer)}
        >
          <Printer size={15} />
          {t("Print")}
        </button>
        {sale.status === "completed" && (
          <>
            {sale.items.length === 1 && (
              <button
                type="button"
                className={secondaryButton}
                onClick={() => onEdit(sale.items[0])}
              >
                <Edit size={15} />
                {t("Edit")}
              </button>
            )}
            <button
              type="button"
              className={`${secondaryButton} whitespace-nowrap !px-2 !text-[#b25543]`}
              onClick={onCancel}
            >
              <Ban size={15} className="shrink-0" />
              {t("Cancel sale")}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** wa.me link with the bill as text, or null without a usable phone number. */
function getBillWhatsAppUrl(sale: Bill, customer: Customer | undefined) {
  const phone = safeWhatsAppPhone(customer?.phone ?? null);
  if (!customer || !phone) return null;
  const total = Number(sale.total_amount);
  const discount = Number(sale.discount_amount);
  const paid = Number(sale.amount_paid) + Number(sale.overpaid_amount);
  const creditUsed = Number(sale.credit_applied);
  const lines = [
    `*Karumbu Sakkarai* - ${t("Bill")} #${sale.id.slice(0, 8).toUpperCase()}`,
    `${customer.name} · ${formatDate(sale.sale_date)}`,
    ...(sale.status === "cancelled" ? [`*${t("CANCELLED")}*`] : []),
    "",
    ...sale.items.map(
      (item) =>
        `${saleItemsLabel(item)} @ ${formatMoney(Number(item.rate_per_unit))} = ${formatMoney(Number(item.total_amount) + Number(item.discount_amount))}`,
    ),
    ...(discount > 0 ? [`${t("Discount")}: -${formatMoney(discount)}`] : []),
    `*${t("Bill total")}: ${formatMoney(total)}*`,
    ...(creditUsed > 0 ? [`${t("Advance used")}: ${formatMoney(creditUsed)}`] : []),
    `${t("Paid")}: ${formatMoney(paid)}${paid > 0 ? ` (${paymentMethodLabel(sale.payment_method)})` : ""}`,
    ...(customer.pending_balance !== null && customer.pending_balance > 0
      ? ["", `*${t("Total due now (பாக்கி)")}: ${formatMoney(customer.pending_balance)}*`]
      : []),
    ...(customer.advance_balance !== null && customer.advance_balance > 0
      ? ["", `${t("Advance with us (முன்பணம்)")}: ${formatMoney(customer.advance_balance)}`]
      : []),
    "",
    "நன்றி! Thank you!",
  ];
  return `https://wa.me/${phone}?text=${encodeURIComponent(lines.join("\n"))}`;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}

function printReceipt(sale: Bill, customer: Customer | undefined) {
  const total = Number(sale.total_amount);
  const discount = Number(sale.discount_amount);
  const gross = total + discount;
  const overpaid = Number(sale.overpaid_amount);
  const creditUsed = Number(sale.credit_applied ?? 0);
  const paid = Number(sale.amount_paid) + overpaid;
  const balance = Number(sale.balance);
  const receiptNumber = sale.id.slice(0, 8).toUpperCase();
  const windowRef = window.open("", "_blank", "width=420,height=640");
  if (!windowRef) {
    window.alert(t("Allow pop-ups to print the receipt."));
    return;
  }
  windowRef.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Receipt ${receiptNumber}</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 16px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; color: #29382e; font-size: 12px; }
    .receipt { max-width: 360px; margin: 0 auto; }
    .center { text-align: center; }
    .brand { font-size: 16px; font-weight: 700; letter-spacing: 3px; margin: 0; }
    .muted { color: #7d877f; }
    .small { font-size: 10px; }
    .divider { border-top: 1px dashed #b9c2b7; margin: 10px 0; }
    .row { display: flex; justify-content: space-between; gap: 16px; margin: 3px 0; }
    .strong { font-weight: 700; }
    .total { font-size: 15px; font-weight: 700; }
    .cancelled { margin-top: 10px; border: 1px solid #efc4bc; background: #fff4f1; color: #b23b2a; text-align: center; font-weight: 700; letter-spacing: 2px; padding: 4px; }
    .footer { margin-top: 14px; text-align: center; font-size: 10px; color: #7d877f; }
    @media print { body { padding: 0; } }
  </style>
</head>
<body>
  <div class="receipt">
    <div class="center">
      <p class="brand">KARUMBU SAKKARAI</p>
      <div class="small muted">${t("Cane sugar ledger")}</div>
      <div class="small muted">Receipt #${escapeHtml(receiptNumber)}</div>
    </div>
    <div class="divider"></div>
    <div class="row"><span class="muted">${t("Date")}</span><span class="strong">${escapeHtml(formatDate(sale.sale_date))}</span></div>
    <div class="row"><span class="muted">${t("Customer")}</span><span class="strong">${escapeHtml(customer?.name ?? t("Customer"))}</span></div>
    ${customer?.phone ? `<div class="row"><span class="muted">${t("Phone")}</span><span>${escapeHtml(customer.phone)}</span></div>` : ""}
    <div class="divider"></div>
    ${sale.items
      .map(
        (item) =>
          `<div class="row"><span><span class="strong">${escapeHtml(saleItemsLabel(item))}</span> <span class="muted">@ ${escapeHtml(formatMoney(Number(item.rate_per_unit)))}</span></span><span>${escapeHtml(formatMoney(Number(item.total_amount) + Number(item.discount_amount)))}</span></div>`,
      )
      .join("")}
    ${discount > 0 ? `<div class="row"><span class="muted">${t("Amount")}</span><span>${escapeHtml(formatMoney(gross))}</span></div><div class="row"><span class="muted">${t("Discount")}</span><span>- ${escapeHtml(formatMoney(discount))}</span></div>` : ""}
    <div class="divider"></div>
    <div class="row total"><span>${t("Bill total")}</span><span>${escapeHtml(formatMoney(total))}</span></div>
    <div class="row"><span class="muted">${t("Paid")}</span><span class="strong">${escapeHtml(formatMoney(paid))}</span></div>
    ${creditUsed > 0 ? `<div class="row"><span class="muted">${t("Advance used")}</span><span class="strong">${escapeHtml(formatMoney(creditUsed))}</span></div>` : ""}
    ${overpaid > 0 ? `<div class="row"><span class="muted">${t("Extra (kept as advance)")}</span><span class="strong">${escapeHtml(formatMoney(overpaid))}</span></div>` : ""}
    <div class="row strong"><span>${t("Unpaid on this bill")}</span><span>${escapeHtml(formatMoney(balance))}</span></div>
    <div class="row"><span class="muted">${t("Paid by")}</span><span class="strong">${escapeHtml(paymentMethodLabel(sale.payment_method))}</span></div>
    ${sale.status === "cancelled" ? `<div class="cancelled">${t("CANCELLED")}</div>` : ""}
    ${sale.notes ? `<div class="divider"></div><div class="small muted">Note: ${escapeHtml(sale.notes)}</div>` : ""}
    <div class="footer">${t("Thank you!")}</div>
  </div>
  <script>window.onload = function () { window.print(); };</script>
</body>
</html>`);
  windowRef.document.close();
  windowRef.focus();
}


function QuestionPopup({ question }: { question: Question }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      role="alertdialog"
      aria-labelledby="question-title"
      aria-describedby="question-detail"
      onCancel={(event) => {
        event.preventDefault();
        question.answer(false);
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) question.answer(false);
      }}
      className="question-popup m-auto w-[calc(100%-2.5rem)] max-w-[340px] rounded-[26px] bg-white p-0 text-center shadow-[0_25px_80px_rgba(17,35,23,0.3)]"
    >
      <div className="px-5 pb-5 pt-6">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#fdeeea] text-[#b4412f]">
          <CircleAlert size={26} />
        </span>
        <h2
          id="question-title"
          className="mt-4 break-words text-lg font-bold tracking-[-0.02em] text-[#25372c]"
        >
          {question.title}
        </h2>
        <p id="question-detail" className="mt-1.5 text-sm leading-6 text-[#5f6c63]">
          {question.detail}
        </p>
        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            autoFocus
            className={`${secondaryButton} !h-12`}
            onClick={() => question.answer(false)}
          >
            {question.no}
          </button>
          <button
            type="button"
            className="btn-red inline-flex h-12 items-center justify-center rounded-xl px-3 text-sm font-semibold text-white"
            onClick={() => question.answer(true)}
          >
            {question.yes}
          </button>
        </div>
      </div>
    </dialog>
  );
}

/** Puts the app on the phone's home screen. Hidden once it runs from there. */
function InstallButton({
  prompt,
  onDone,
}: {
  prompt: InstallPrompt | null;
  onDone: () => void;
}) {
  const [showSteps, setShowSteps] = useState(false);
  const [isIphone, setIsIphone] = useState(false);
  useEffect(() => {
    // iPhones have no install prompt, only the Share menu.
    setIsIphone(
      /iPhone|iPad|iPod/.test(navigator.userAgent) &&
        !window.matchMedia("(display-mode: standalone)").matches,
    );
  }, []);

  if (!prompt && !isIphone) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (!prompt) return setShowSteps((current) => !current);
          // One prompt can be used once.
          void prompt.prompt();
          onDone();
        }}
        className="mt-3 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-[#285d42] hover:bg-[#f7f8f5]"
      >
        <Download size={17} />
        {t("Install app")}
      </button>
      {showSteps && (
        <p className="px-3 pb-2 text-xs leading-5 text-[#5f6c63]">
          {t("In Safari, tap the Share button, then “Add to Home Screen”.")}
        </p>
      )}
    </>
  );
}

function Modal({
  title,
  onClose,
  onDismiss,
  onType,
  children,
  maxWidth = "max-w-[520px]",
}: {
  title: string;
  onClose: () => void;
  onDismiss: () => void;
  onType: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  // Lock the page behind the sheet and close on Escape.
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Or the same key press also closes the question it just opened.
      event.preventDefault();
      onDismissRef.current();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  return (
    <div
      className="modal-backdrop fixed inset-0 z-50 flex items-end justify-center bg-[#18231c]/40 p-0 backdrop-blur-[3px] sm:items-center sm:p-5"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onDismiss();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        onInput={(event) => {
          const field = event.target as HTMLInputElement;
          if (field.type !== "search" && field.closest("form")) onType();
        }}
        className={`modal-sheet soft-scrollbar max-h-[92dvh] w-full ${maxWidth} overflow-y-auto overscroll-contain rounded-t-[28px] bg-white px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-2 shadow-[0_25px_80px_rgba(17,35,23,0.2)] sm:rounded-[24px] sm:p-7`}
      >
        <div
          aria-hidden="true"
          className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#dfe4dc] sm:hidden"
        />
        <div className="mb-5 flex items-start justify-between gap-4 sm:mb-6">
          <div>
            <h2
              id="modal-title"
              className="mt-1 text-xl font-bold tracking-[-0.03em] text-[#25372c]"
            >
              {title}
            </h2>
          </div>
          <button
            type="button"
            aria-label={t("Close dialog")}
            className="-mr-2 flex h-11 w-11 items-center justify-center rounded-full text-[#5f6c63] hover:bg-[#f3f5f1] active:bg-[#eaeee7]"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

function modalTitle(modal: Exclude<ModalKind, null>) {
  switch (modal) {
    case "customer":
      return t("New customer");
    case "edit-customer":
      return t("Edit customer");
    case "sale":
      return t("New sale");
    case "edit-sale":
      return t("Edit sale");
    case "cancel-sale":
      return t("Cancel sale");
    case "receipt":
      return t("Bill");
    case "payment":
      return t("Receive money");
    case "ledger":
      return t("Account history");
    case "reminder":
      return t("WhatsApp reminder");
    case "opening-balance":
      return t("Old balance");
    case "expense":
      return t("Add expense");
    case "day-closing":
      return t("Day closing");
    case "shop-settings":
      return t("Shop settings");
    case "stock":
      return t("Add stock");
  }
}

function Field({
  label,
  required = false,
  asGroup = false,
  children,
}: {
  label: string;
  required?: boolean;
  /** Render as a plain group (not a <label>) when it wraps several controls. */
  asGroup?: boolean;
  children: React.ReactNode;
}) {
  const content = (
    <>
      {label}
      {required && <span className="ml-1 text-[#9a6133]">*</span>}
      {children}
    </>
  );
  return asGroup ? (
    <div className="block text-sm font-medium text-[#47574b]">{content}</div>
  ) : (
    <label className="block text-sm font-medium text-[#47574b]">{content}</label>
  );
}

function FormError({ message }: { message: string }) {
  return message ? (
    <div className="rounded-xl border border-[#f0d9d4] bg-[#fff6f3] px-3.5 py-3 text-sm text-[#a64836]">
      {t(message)}
    </div>
  ) : null;
}

function ErrorNotice({ children }: { children: React.ReactNode }) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-[#f0d9d4] bg-[#fff6f3] px-3.5 py-3 text-sm leading-5 text-[#a64836]"
    >
      {children}
    </div>
  );
}

function ModalActions({
  onCancel,
  saving,
  submitLabel,
}: {
  onCancel: () => void;
  saving: boolean;
  submitLabel: string;
}) {
  return (
    <div className="sticky bottom-0 z-10 -mx-5 flex gap-2 border-t border-[#eef0eb] bg-white/95 px-5 py-3 backdrop-blur sm:static sm:mx-0 sm:justify-end sm:bg-transparent sm:px-0 sm:pb-0 sm:pt-4">
      <button
        type="button"
        className={`${secondaryButton} flex-1 sm:flex-none`}
        onClick={onCancel}
        disabled={saving}
      >
        {t("Cancel")}
      </button>
      <button
        type="submit"
        className={`${primaryButton} flex-[2] sm:flex-none`}
        disabled={saving}
      >
        {saving ? <LoaderCircle size={16} className="animate-spin" /> : <Check size={16} />}
        {saving ? t("Saving…") : submitLabel}
      </button>
    </div>
  );
}

function customerBalanceLabel(customer: Customer) {
  if (customer.pending_balance != null && customer.pending_balance > 0) {
    return { text: t("{amount} due", { amount: formatMoney(customer.pending_balance) }), tone: "due" as const };
  }
  if (customer.advance_balance != null && customer.advance_balance > 0) {
    return {
      text: t("{amount} advance", { amount: formatMoney(customer.advance_balance) }),
      tone: "advance" as const,
    };
  }
  return { text: t("No due"), tone: "clear" as const };
}

const NEW_CUSTOMER_ID = "__new_customer__";

function CustomerSelect({
  customers,
  selectedId,
  onChange,
  includeBalances = false,
  allowNew = false,
}: {
  customers: Customer[];
  selectedId: string;
  onChange: (id: string) => void;
  includeBalances?: boolean;
  allowNew?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const selected = customers.find((customer) => customer.id === selectedId);
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    const matches = query
      ? customers.filter((customer) =>
          [customer.name, customer.phone ?? "", customer.address ?? ""]
            .join(" ")
            .toLowerCase()
            .includes(query),
        )
      : customers;
    return matches.slice(0, 60);
  }, [customers, search]);

  const choose = (id: string) => {
    onChange(id);
    setOpen(false);
    setSearch("");
  };

  const triggerLabel =
    selectedId === NEW_CUSTOMER_ID
      ? t("＋ New customer")
      : (selected?.name ?? t("Select a customer"));
  const badge = selected && includeBalances ? customerBalanceLabel(selected) : null;

  return (
    <div className="mt-1.5">
      <input type="hidden" name="customerId" value={selectedId} />
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className={`${inputClass} !mt-0 flex items-center justify-between gap-2 text-left`}
      >
        <span
          className={`min-w-0 truncate ${selected || selectedId === NEW_CUSTOMER_ID ? "font-medium" : "text-[#5f6c63]"}`}
        >
          {triggerLabel}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {badge && <BalanceChip tone={badge.tone}>{badge.text}</BalanceChip>}
          <ChevronDown
            size={16}
            className={`text-[#5f6c63] transition ${open ? "rotate-180" : ""}`}
          />
        </span>
      </button>
      {open && (
        <div className="mt-2 overflow-hidden rounded-xl border border-[#e4e8e1] bg-white shadow-[0_12px_32px_rgba(24,40,30,0.12)]">
          <div className="relative border-b border-[#eef0eb] p-2">
            <Search
              size={16}
              className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-[#5f6c63]"
            />
            <input
              autoFocus
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  if (filtered[0]) choose(filtered[0].id);
                }
                if (event.key === "Escape") {
                  event.stopPropagation();
                  setOpen(false);
                }
              }}
              placeholder={t("Search name, phone or area…")}
              className="h-11 w-full rounded-lg bg-[#f6f8f4] pl-10 pr-3 text-sm outline-none placeholder:text-[#7f8981] focus:ring-2 focus:ring-[#e7f0e7]"
            />
          </div>
          <ul role="listbox" className="soft-scrollbar max-h-64 overflow-y-auto py-1">
            {allowNew && (
              <li>
                <button
                  type="button"
                  onClick={() => choose(NEW_CUSTOMER_ID)}
                  className="flex min-h-12 w-full items-center gap-2 px-4 text-left text-sm font-semibold text-[#285d42] active:bg-[#eef4ee]"
                >
                  <Plus size={16} />
                  {t("Create new customer")}
                </button>
              </li>
            )}
            {filtered.map((customer) => {
              const balance = includeBalances ? customerBalanceLabel(customer) : null;
              const active = customer.id === selectedId;
              return (
                <li key={customer.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => choose(customer.id)}
                    className={`flex min-h-12 w-full items-center justify-between gap-3 px-4 py-2 text-left transition active:bg-[#eef4ee] ${
                      active ? "bg-[#f1f6f0]" : "hover:bg-[#f8faf7]"
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-[#25372c]">
                        {customer.name}
                      </span>
                      {(customer.phone || customer.address) && (
                        <span className="block truncate text-xs text-[#5f6c63]">
                          {[customer.phone, customer.address].filter(Boolean).join(" · ")}
                        </span>
                      )}
                    </span>
                    {balance && <BalanceChip tone={balance.tone}>{balance.text}</BalanceChip>}
                    {active && !balance && <Check size={16} className="shrink-0 text-[#285d42]" />}
                  </button>
                </li>
              );
            })}
            {filtered.length === 0 && (
              <li className="px-4 py-6 text-center text-sm text-[#5f6c63]">
                {t("No customers match “{query}”.", { query: search })}
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

function BalanceChip({
  tone,
  children,
}: {
  tone: "due" | "advance" | "clear";
  children: React.ReactNode;
}) {
  const styles = {
    due: "bg-red-50 text-red-700",
    advance: "bg-sky-50 text-sky-700",
    clear: "bg-[#eef4ee] text-[#40684b]",
  }[tone];
  return (
    <span
      className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${styles}`}
    >
      {children}
    </span>
  );
}

function SaleForm({
  shop,
  customers,
  sale,
  initialCustomerId,
  forcedCustomerId,
  saving,
  error,
  onSubmit,
  onCancel,
  submitLabel,
}: {
  shop: ShopSettings | null;
  customers: Customer[];
  sale?: Bill | null;
  initialCustomerId?: string;
  forcedCustomerId?: string;
  saving: boolean;
  error: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
  submitLabel?: string;
}) {
  const isEditing = Boolean(sale);
  const [customerId, setCustomerId] = useState(
    sale
      ? sale.customer_id
      : initialCustomerId
        ? initialCustomerId
        : customers.length === 0
          ? "__new_customer__"
          : "",
  );
  // When the parent switches the form to a customer (e.g. one that was just
  // created before a failed sale), follow it without resetting other fields.
  const [syncedForcedId, setSyncedForcedId] = useState(forcedCustomerId);
  if (forcedCustomerId && forcedCustomerId !== syncedForcedId) {
    setSyncedForcedId(forcedCustomerId);
    setCustomerId(forcedCustomerId);
  }
  const [saleUnit, setSaleUnit] = useState<"500g" | "1kg" | "bulk">(
    sale?.sale_unit ?? "500g",
  );
  const [quantity, setQuantity] = useState(
    sale ? String(Number(sale.sale_quantity)) : "",
  );
  const [price, setPrice] = useState(() =>
    sale ? String(Number(sale.rate_per_unit)) : rememberedRate("500g"),
  );
  const [paid, setPaid] = useState(
    sale
      ? String(Number(sale.amount_paid) + Number(sale.overpaid_amount))
      : "",
  );
  const [discount, setDiscount] = useState(
    sale ? String(Number(sale.discount_amount)) : "",
  );
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "upi">(
    sale?.payment_method ?? "cash",
  );
  // Items already put on this bill; the fields below hold the next one.
  const [added, setAdded] = useState<BillItem[]>([]);
  const usesFields = added.length === 0 || quantity !== "";
  const current: BillItem = {
    unit: saleUnit,
    quantity: Number(quantity || 0),
    rate: Number(price || 0),
  };
  const items = usesFields ? [...added, current] : added;
  const gross =
    Math.round(
      items.reduce((sum, item) => sum + billAmount(item.quantity, item.rate), 0) * 100,
    ) / 100;
  const quantityRef = useRef<HTMLInputElement>(null);
  const priceRef = useRef<HTMLInputElement>(null);

  function addItem() {
    if (!quantityRef.current?.reportValidity() || !priceRef.current?.reportValidity()) {
      return;
    }
    const next = [...added, current];
    setAdded(next);
    setQuantity("");
    // Most bills do not repeat a size, so offer one that is not used yet.
    const unit =
      STOCK_UNIT_ORDER.find((value) => !next.some((item) => item.unit === value)) ??
      saleUnit;
    setSaleUnit(unit);
    setPrice(rememberedRate(unit));
  }
  const discountValue = Math.max(0, Number(discount || 0));
  const total = Math.max(0, Math.round((gross - discountValue) * 100) / 100);
  const isNewCustomer = !isEditing && customerId === NEW_CUSTOMER_ID;
  const selectedCustomer = customers.find(
    (customer) => customer.id === customerId,
  );
  // Mirrors the database: when editing, the advance available to this sale is
  // the customer's position computed from every *other* completed sale.
  const advanceAvailable = (() => {
    if (!selectedCustomer) return 0;
    if (!sale) return Math.max(0, selectedCustomer.advance_balance ?? 0);
    if (
      sale.status !== "completed" ||
      selectedCustomer.total_billed === null ||
      selectedCustomer.total_paid === null
    ) {
      return 0;
    }
    const otherBilled =
      selectedCustomer.total_billed - Number(sale.total_amount);
    const otherPaid =
      selectedCustomer.total_paid -
      Number(sale.amount_paid) -
      Number(sale.overpaid_amount);
    return Math.max(
      0,
      Math.round(
        (otherPaid - otherBilled - (selectedCustomer.opening_balance ?? 0)) *
          100,
      ) / 100,
    );
  })();
  // Same rule as update_sale: a bill keeps the advance it used when it was
  // made. Only a bill fully covered by advance may use more when it grows.
  const usedBefore = sale ? Number(sale.credit_applied) : 0;
  const advanceApplied = !sale
    ? Math.min(advanceAvailable, total)
    : usedBefore < Number(sale.total_amount)
      ? Math.min(usedBefore, total)
      : Math.min(Math.max(advanceAvailable, usedBefore), total);
  const payableTotal = Math.max(0, Math.round((total - advanceApplied) * 100) / 100);
  const paidValue = Math.max(0, Number(paid || 0));
  const balance = Math.max(0, Math.round((payableTotal - paidValue) * 100) / 100);
  const overpaid = Math.max(0, Math.round((paidValue - payableTotal) * 100) / 100);
  const discountTooBig = discountValue > gross && gross > 0;
  const [showMore, setShowMore] = useState(
    Boolean(sale && (Number(sale.discount_amount) > 0 || sale.notes)),
  );

  const unitOptions = [
    { value: "500g", label: t("500 g"), hint: t("packet") },
    { value: "1kg", label: t("1 kg"), hint: t("packet") },
    { value: "bulk", label: t("Loose"), hint: t("per kg") },
  ] as const;

  const changeUnit = (unit: "500g" | "1kg" | "bulk") => {
    setSaleUnit(unit);
    if (!isEditing) setPrice(rememberedRate(unit));
  };
  const step = (delta: number) => {
    const current = Number(quantity || 0);
    const next = Math.max(saleUnit === "bulk" ? 0 : 1, current + delta);
    setQuantity(String(Math.round(next * 1000) / 1000));
  };

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <Field label={t("Customer")} required asGroup>
        {isEditing ? (
          <input
            className={`${inputClass} bg-[#f5f7f3] text-[#5f6c63]`}
            value={selectedCustomer?.name ?? t("Customer")}
            disabled
          />
        ) : (
          <CustomerSelect
            customers={customers}
            selectedId={customerId}
            onChange={setCustomerId}
            includeBalances
            allowNew
          />
        )}
      </Field>
      {isNewCustomer && (
        <div className="grid grid-cols-2 gap-3 rounded-2xl border border-dashed border-[#d5e2d3] bg-[#f8fbf7] p-3">
          <Field label={t("Name")} required>
            <input
              className={inputClass}
              name="newCustomerName"
              required
              maxLength={120}
              placeholder={t("Customer name")}
            />
          </Field>
          <Field label={t("Phone")}>
            <input
              className={inputClass}
              name="newCustomerPhone"
              type="tel"
              inputMode="numeric"
              pattern="[0-9]{10}"
              minLength={10}
              maxLength={10}
              title={t("Enter a 10-digit phone number.")}
              placeholder={t("10 digits")}
            />
          </Field>
        </div>
      )}

      <input type="hidden" name="items" value={JSON.stringify(items)} />
      {added.length > 0 && (
        <ul className="divide-y divide-[#e2ebe0] rounded-2xl border border-[#d5e2d3] bg-[#f8fbf7] px-4">
          {added.map((item, index) => (
            <li key={index} className="flex items-center gap-2 py-1.5 text-sm">
              <span className="min-w-0 flex-1">
                <span className="font-semibold text-[#25372c]">
                  {item.unit === "bulk"
                    ? t("{count} kg bulk", { count: item.quantity })
                    : `${item.quantity} × ${item.unit}`}
                </span>
                <span className="text-[#5f6c63]"> @ {formatMoney(item.rate)}</span>
              </span>
              <span className="font-bold tabular-nums text-[#25372c]">
                {formatMoney(billAmount(item.quantity, item.rate))}
              </span>
              <button
                type="button"
                aria-label={t("Remove item")}
                onClick={() => setAdded(added.filter((_, other) => other !== index))}
                className="-mr-3 flex h-11 w-11 items-center justify-center text-[#b25543]"
              >
                <X size={17} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div>
        <p className="text-sm font-medium text-[#47574b]">
          {added.length > 0 ? t("Next item") : t("What was sold?")}
        </p>
        <div className="mt-1.5 grid grid-cols-3 gap-2">
          {unitOptions.map((option) => {
            const active = saleUnit === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => changeUnit(option.value)}
                className={`flex h-14 flex-col items-center justify-center rounded-2xl border text-sm font-bold transition active:scale-95 ${
                  active
                    ? "border-[#285d42] bg-[#285d42] text-white shadow-[0_6px_16px_rgba(40,93,66,0.25)]"
                    : "border-[#e2e6df] bg-white text-[#37463a]"
                }`}
              >
                {option.label}
                <span
                  className={`text-xs font-medium ${active ? "text-white/75" : "text-[#5f6c63]"}`}
                >
                  {option.hint}
                </span>
              </button>
            );
          })}
        </div>
        <input type="hidden" name="saleUnit" value={saleUnit} />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label={saleUnit === "bulk" ? t("How many kg?") : t("How many packets?")} required asGroup>
          <div className="mt-1.5 flex h-12 items-stretch overflow-hidden rounded-xl border border-[#e4e8e1] bg-white focus-within:border-[#8eae94] focus-within:ring-2 focus-within:ring-[#e7f0e7]">
            <button
              type="button"
              aria-label={t("Less")}
              onClick={() => step(saleUnit === "bulk" ? -0.5 : -1)}
              className="w-10 shrink-0 text-xl font-semibold text-[#5f6c63] active:bg-[#f2f5f0]"
            >
              −
            </button>
            <input
              className="w-full min-w-0 bg-transparent text-center text-base font-bold text-[#25372c] outline-none"
              type="number"
              inputMode={saleUnit === "bulk" ? "decimal" : "numeric"}
              name="quantity"
              ref={quantityRef}
              min={saleUnit === "bulk" ? "0.001" : "1"}
              step={saleUnit === "bulk" ? "0.001" : "1"}
              required={usesFields}
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              placeholder="0"
            />
            <button
              type="button"
              aria-label={t("More")}
              onClick={() => step(saleUnit === "bulk" ? 0.5 : 1)}
              className="w-10 shrink-0 text-xl font-semibold text-[#285d42] active:bg-[#f2f5f0]"
            >
              +
            </button>
          </div>
        </Field>
        <Field label={saleUnit === "bulk" ? t("Rate per kg (₹)") : t("Rate per packet (₹)")} required>
          <input
            className={`${inputClass} !h-12 text-base font-bold`}
            type="number"
            inputMode="decimal"
            name="ratePerUnit"
            ref={priceRef}
            min="0.01"
            step="0.01"
            required={usesFields}
            value={price}
            onChange={(event) => {
              setPrice(event.target.value);
              if (!isEditing) rememberRate(saleUnit, event.target.value);
            }}
            placeholder="0"
          />
        </Field>
      </div>

      {!isEditing && added.length < 9 && Number(quantity) > 0 && (
        <button
          type="button"
          onClick={addItem}
          className={`${secondaryButton} !-mt-2 w-full border-dashed !text-[#285d42]`}
        >
          <Plus size={16} />
          {t("Add another item")}
        </button>
      )}

      <div className="rounded-2xl bg-[#f4f8f3] p-4">
        <div className="flex items-baseline justify-between">
          <span className="text-sm font-semibold text-[#47574b]">{t("Bill amount")}</span>
          <span className="text-2xl font-bold tracking-[-0.03em] text-[#25372c] tabular-nums">
            {formatMoney(total)}
          </span>
        </div>
        {discountValue > 0 && gross > 0 && (
          <p className="mt-0.5 text-right text-xs text-[#9a6133]">
            {formatMoney(gross)} − {formatMoney(Math.min(discountValue, gross))} {t("discount")}
          </p>
        )}
        {advanceApplied > 0 && (
          <div className="mt-2 flex items-center justify-between border-t border-[#e2ebe0] pt-2 text-sm">
            <span className="text-sky-700">{t("Advance used")}</span>
            <span className="font-semibold text-sky-700 tabular-nums">
              − {formatMoney(advanceApplied)}
            </span>
          </div>
        )}
        {advanceApplied > 0 && (
          <div className="mt-1 flex items-center justify-between text-sm">
            <span className="font-semibold text-[#37463a]">{t("To collect now")}</span>
            <span className="font-bold text-[#25372c] tabular-nums">
              {formatMoney(payableTotal)}
            </span>
          </div>
        )}
        {!sale && advanceAvailable > advanceApplied && total === 0 && (
          <p className="mt-1 text-xs text-sky-700">
            {formatMoney(advanceAvailable)} {t("advance available")}
          </p>
        )}
      </div>

      <div>
        <div className="flex items-end justify-between gap-2">
          <label htmlFor="sale-paid" className="text-sm font-medium text-[#47574b]">
            {t("Money received now (₹)")}
          </label>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setPaid(payableTotal ? String(payableTotal) : "")}
              className="h-8 rounded-full border border-[#cfe0cc] bg-[#f2f8f1] px-3 text-xs font-semibold text-[#285d42] active:scale-95"
            >
              {t("Full")}
            </button>
            <button
              type="button"
              onClick={() => setPaid("")}
              className="h-8 rounded-full border border-[#e2e6df] bg-white px-3 text-xs font-semibold text-[#5f6c63] active:scale-95"
            >
              {t("None")}
            </button>
          </div>
        </div>
        <div className="mt-1.5 grid grid-cols-[1fr_auto] gap-2">
          <input
            id="sale-paid"
            className={`${inputClass} !mt-0 !h-12 text-base font-bold`}
            type="number"
            inputMode="decimal"
            name="amountPaid"
            min="0"
            step="0.01"
            value={paid}
            onChange={(event) => setPaid(event.target.value)}
            placeholder="0"
          />
          <div className="flex h-12 rounded-xl border border-[#e2e6df] bg-white p-1">
            {(["cash", "upi"] as const).map((method) => (
              <button
                key={method}
                type="button"
                aria-pressed={paymentMethod === method}
                disabled={sale?.partOfBill}
                onClick={() => setPaymentMethod(method)}
                className={`rounded-lg px-3.5 text-sm font-semibold transition ${
                  paymentMethod === method
                    ? "bg-[#285d42] text-white"
                    : "text-[#5f6c63]"
                }`}
              >
                {method === "cash" ? t("Cash") : "UPI"}
              </button>
            ))}
          </div>
        </div>
        <input type="hidden" name="paymentMethod" value={paymentMethod} />
        {paymentMethod === "upi" && <UpiQr shop={shop} amount={paidValue} />}
        {total > 0 && (
          <p
            className={`mt-2 rounded-xl px-3 py-2 text-sm font-semibold ${
              balance > 0
                ? "bg-[#fff4f1] text-[#b4412f]"
                : overpaid > 0
                  ? "bg-sky-50 text-sky-700"
                  : "bg-emerald-50 text-emerald-700"
            }`}
          >
            {balance > 0
              ? t("{amount} will be added to due", { amount: formatMoney(balance) })
              : overpaid > 0
                ? t("{amount} extra will be kept as advance", { amount: formatMoney(overpaid) })
                : t("Fully paid ✓")}
          </p>
        )}
      </div>

      <div>
        <button
          type="button"
          aria-expanded={showMore}
          onClick={() => setShowMore((current) => !current)}
          className="flex w-full items-center justify-between rounded-xl px-1 py-1 text-sm font-semibold text-[#47574b]"
        >
          {t("More options (date, discount, note)")}
          <ChevronDown size={17} className={`transition ${showMore ? "rotate-180" : ""}`} />
        </button>
        <div
          hidden={!showMore}
          onInvalidCapture={() => setShowMore(true)}
          className="mt-2 space-y-3"
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("Sale date")} required>
              <input
                className={inputClass}
                type="date"
                name="saleDate"
                defaultValue={sale?.sale_date ?? today()}
                max={today()}
                // The other items of the bill keep the date.
                readOnly={sale?.partOfBill}
                required
              />
            </Field>
            <Field label={t("Discount (₹)")}>
              <input
                className={inputClass}
                type="number"
                inputMode="decimal"
                name="discount"
                min="0"
                step="0.01"
                value={discount}
                onChange={(event) => setDiscount(event.target.value)}
                placeholder="0"
              />
            </Field>
          </div>
          <Field label={t("Note")}>
            <input
              className={inputClass}
              name="notes"
              maxLength={500}
              defaultValue={sale?.notes ?? ""}
              placeholder={t("Optional")}
            />
          </Field>
        </div>
      </div>

      {discountTooBig && (
        <FormError message="Discount cannot be more than the bill amount." />
      )}
      <FormError message={error} />
      <ModalActions
        onCancel={onCancel}
        saving={saving}
        submitLabel={submitLabel ?? t("Save sale")}
      />
    </form>
  );
}

/** QR code any UPI app can scan to pay this amount to the shop. */
function UpiQr({ shop, amount }: { shop: ShopSettings | null; amount: number }) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  // Otherwise the Save bar covers half of the code on a phone.
  useEffect(() => {
    if (open) boxRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [open]);

  if (!shop) {
    return (
      <p className="mt-2 rounded-xl bg-[#f6f8f4] px-3 py-2 text-xs text-[#5f6c63]">
        {t("To show a payment QR, add your UPI ID in Menu → Shop settings.")}
      </p>
    );
  }
  if (amount <= 0) {
    return (
      <p className="mt-2 rounded-xl bg-[#f6f8f4] px-3 py-2 text-xs text-[#5f6c63]">
        {t("Enter the money received to show the payment QR.")}
      </p>
    );
  }
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`${secondaryButton} mt-2 w-full`}
      >
        <QrCode size={16} />
        {t("Show payment QR")}
      </button>
    );
  }

  const code = qrcode(0, "M");
  code.addData(
    `upi://pay?pa=${shop.upi_id}&pn=${encodeURIComponent(shop.upi_name)}&am=${amount.toFixed(2)}&cu=INR`,
  );
  code.make();
  const size = code.getModuleCount();
  let path = "";
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      if (code.isDark(row, column)) path += `M${column} ${row}h1v1h-1z`;
    }
  }

  return (
    <div
      ref={boxRef}
      className="mt-2 rounded-2xl border border-[#e4e8e1] bg-white p-4 text-center"
    >
      {/* Scanners need the empty border of 4 modules. */}
      <svg
        role="img"
        aria-label={t("Payment QR")}
        viewBox={`-4 -4 ${size + 8} ${size + 8}`}
        shapeRendering="crispEdges"
        className="mx-auto w-full max-w-[240px]"
      >
        <path d={path} fill="#000" />
      </svg>
      <p className="mt-1 text-lg font-bold tabular-nums">{formatMoney(amount)}</p>
      <p className="truncate text-xs text-[#5f6c63]">
        {shop.upi_name} · {shop.upi_id}
      </p>
      <p className="mt-2 text-xs font-medium text-[#9a6133]">
        {t("Check that the money reached your bank before saving.")}
      </p>
    </div>
  );
}

const PAYMENT_METHODS: PaymentMethod[] = ["cash", "upi", "bank", "other"];

const EXPENSE_CATEGORIES: Record<string, string> = {
  stock: "Sugar purchase",
  transport: "Transport",
  packing: "Packing",
  salary: "Salary",
  rent: "Rent & bills",
  food: "Tea & food",
  other: "Other",
};

function expenseLabel(category: string) {
  return t(EXPENSE_CATEGORIES[category] ?? "Other");
}

/** Buttons of which exactly one is on, sent with the form as `name`. */
function ChoiceButtons({
  name,
  value,
  options,
  onChange,
}: {
  name: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="mt-1.5 flex flex-wrap gap-2">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={`h-10 rounded-full border px-3.5 text-sm font-semibold transition active:scale-95 ${
            value === option.value
              ? "border-[#285d42] bg-[#285d42] text-white"
              : "border-[#e2e6df] bg-white text-[#5f6c63]"
          }`}
        >
          {option.label}
        </button>
      ))}
      <input type="hidden" name={name} value={value} />
    </div>
  );
}

function ExpenseForm({
  saving,
  error,
  onSubmit,
  onCancel,
}: {
  saving: boolean;
  error: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}) {
  const [category, setCategory] = useState("transport");
  const [method, setMethod] = useState("cash");

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <Field label={t("Amount spent (₹)")} required>
        <input
          className={`${inputClass} !h-12 text-base font-bold`}
          name="amount"
          type="number"
          inputMode="decimal"
          min="0.01"
          step="0.01"
          required
          placeholder="0"
        />
      </Field>
      <Field label={t("Spent on")} asGroup>
        <ChoiceButtons
          name="category"
          value={category}
          onChange={setCategory}
          options={Object.keys(EXPENSE_CATEGORIES).map((value) => ({
            value,
            label: expenseLabel(value),
          }))}
        />
      </Field>
      {category === "stock" && (
        <p className="rounded-xl bg-[#f4f8f3] px-3 py-2 text-xs leading-5 text-[#47574b]">
          {t("This lowers the cash, not the profit. Profit uses the buying price you enter in Stock.")}
        </p>
      )}
      <Field label={t("Paid with")} asGroup>
        <ChoiceButtons
          name="paymentMethod"
          value={method}
          onChange={setMethod}
          options={PAYMENT_METHODS.map((value) => ({
            value,
            label: paymentMethodLabel(value),
          }))}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("Date")} required>
          <input
            className={inputClass}
            name="spentOn"
            type="date"
            defaultValue={today()}
            max={today()}
            required
          />
        </Field>
        <Field label={t("Note")}>
          <input
            className={inputClass}
            name="note"
            maxLength={240}
            placeholder={t("Optional")}
          />
        </Field>
      </div>
      <FormError message={error} />
      <ModalActions onCancel={onCancel} saving={saving} submitLabel={t("Save expense")} />
    </form>
  );
}

/** First and last day of a "YYYY-MM" month. */
function monthRange(month: string): [string, string] {
  const [year, number] = month.split("-").map(Number);
  const days = new Date(year, number, 0).getDate();
  return [`${month}-01`, `${month}-${days}`];
}

function ExpensesPage({
  version,
  onAdd,
  onDelete,
  onAddStock,
  onPriceSaved,
}: {
  version: number;
  onAdd: () => void;
  onDelete: (expense: Expense) => void;
  onAddStock: () => void;
  onPriceSaved: () => void;
}) {
  const [month, setMonth] = useState(() => today().slice(0, 7));
  const [loaded, setLoaded] = useState<{
    month: string;
    profit: Profit;
    expenses: Expense[];
  } | null>(null);
  const [error, setError] = useState("");
  const [retries, setRetries] = useState(0);

  useEffect(() => {
    let current = true;
    setError("");
    const [from, to] = monthRange(month);
    Promise.all([fetchProfit(from, to), fetchExpenses(from, to)]).then(
      ([profit, expenses]) => {
        if (current) setLoaded({ month, profit, expenses });
      },
      (reason: unknown) => {
        if (!current) return;
        setLoaded(null);
        setError(
          reason instanceof Error ? reason.message : "Unable to load expenses.",
        );
      },
    );
    return () => {
      current = false;
    };
  }, [month, version, retries]);

  const moveMonth = (step: number) => {
    const [year, number] = month.split("-").map(Number);
    const next = new Date(year, number - 1 + step, 1);
    setMonth(
      `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`,
    );
  };
  const monthName = new Intl.DateTimeFormat(dateLocale(), {
    month: "long",
    year: "numeric",
  }).format(new Date(`${month}-01T12:00:00`));

  // Never show another month's numbers under this month's name.
  const data = loaded?.month === month ? loaded : null;
  const profit = data?.profit;
  const missing = profit?.missing_price ?? [];
  const result = profit
    ? Math.round((profit.sales - profit.goods_cost - profit.expenses) * 100) / 100
    : 0;

  return (
    <section className="mt-4 space-y-4 lg:mt-8 lg:max-w-2xl">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center rounded-xl border border-[#e2e6df] bg-white">
          <button
            type="button"
            aria-label={t("Previous month")}
            onClick={() => moveMonth(-1)}
            className="flex h-11 w-10 items-center justify-center text-[#47574b]"
          >
            <ChevronRight size={18} className="rotate-180" />
          </button>
          <span className="min-w-[6.5rem] text-center text-sm font-semibold text-[#25372c]">
            {monthName}
          </span>
          <button
            type="button"
            aria-label={t("Next month")}
            onClick={() => moveMonth(1)}
            disabled={month >= today().slice(0, 7)}
            className="flex h-11 w-10 items-center justify-center text-[#47574b] disabled:opacity-30"
          >
            <ChevronRight size={18} />
          </button>
        </div>
        <button
          type="button"
          className={`${primaryButton} whitespace-nowrap !px-3.5`}
          onClick={onAdd}
        >
          <Plus size={16} />
          {t("Add expense")}
        </button>
      </div>

      {error && (
        <div className="space-y-2">
          <FormError message={error} />
          <button
            type="button"
            className={secondaryButton}
            onClick={() => setRetries((count) => count + 1)}
          >
            {t("Try again")}
          </button>
        </div>
      )}

      {!data && !error && (
        <div className="rounded-[22px] border border-[#e8ece5] bg-white">
          <SkeletonRows label={t("Loading…")} />
        </div>
      )}

      {data && profit && (
        <>
          <div className="rounded-[22px] border border-[#e8ece5] bg-white p-4 shadow-[0_1px_2px_rgba(25,45,32,0.04)] sm:p-5">
            <dl className="space-y-2.5 text-sm">
              {(
                [
                  [t("Sales"), formatMoney(profit.sales)],
                  [
                    t("Buying price of sugar sold"),
                    missing.length > 0 ? "?" : `− ${formatMoney(profit.goods_cost)}`,
                  ],
                  [t("Expenses"), `− ${formatMoney(profit.expenses)}`],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="flex items-baseline justify-between gap-3">
                  <dt className="text-[#5f6c63]">{label}</dt>
                  <dd className="whitespace-nowrap font-semibold tabular-nums text-[#25372c]">{value}</dd>
                </div>
              ))}
              <div className="flex items-baseline justify-between gap-3 border-t border-[#eef0eb] pt-3">
                <dt className="text-base font-bold text-[#25372c]">
                  {missing.length > 0 || result >= 0 ? t("Profit") : t("Loss")}
                </dt>
                <dd
                  className={`text-2xl font-bold tracking-[-0.03em] tabular-nums ${
                    missing.length > 0
                      ? "text-[#5f6c63]"
                      : result >= 0
                        ? "text-[#285d42]"
                        : "text-red-600"
                  }`}
                >
                  {missing.length > 0 ? "?" : formatMoney(Math.abs(result))}
                </dd>
              </div>
            </dl>
            <p className="mt-3 text-xs leading-5 text-[#5f6c63]">
              {t("Sales include money customers still owe.")}
              {profit.stock_paid > 0 &&
                ` ${t("{amount} paid for sugar purchases is not taken off again; the buying price covers it.", { amount: formatMoney(profit.stock_paid) })}`}
            </p>
          </div>

          {missing.length > 0 && (
            <div className="space-y-3 rounded-[22px] border border-amber-200 bg-amber-50 p-4">
              <p className="text-sm font-semibold text-amber-900">
                {t("To see the profit, enter what you pay for the sugar.")}
              </p>
              {STOCK_UNIT_ORDER.filter((unit) => missing.includes(unit)).map((unit) => (
                <BuyingPriceForm
                  key={unit}
                  unit={unit}
                  onSaved={onPriceSaved}
                  onAddStock={onAddStock}
                />
              ))}
            </div>
          )}

          <div className="overflow-hidden rounded-[22px] border border-[#e8ece5] bg-white shadow-[0_1px_2px_rgba(25,45,32,0.04)]">
            <h3 className="border-b border-[#eef0eb] px-4 py-3.5 text-base font-semibold text-[#25372c]">
              {t("Expenses")}
            </h3>
            {data.expenses.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-[#5f6c63]">
                {t("No expenses this month")}
              </p>
            ) : (
              <ul className="divide-y divide-[#eef0eb]">
                {data.expenses.map((expense) => (
                  <li key={expense.id} className="flex items-center gap-3 py-2.5 pl-4 pr-2">
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-semibold text-[#25372c]">
                        {expenseLabel(expense.category)}
                      </span>
                      <span className="block truncate text-xs text-[#5f6c63]">
                        {formatShortDate(expense.spent_on)} ·{" "}
                        {paymentMethodLabel(expense.payment_method)}
                        {expense.note ? ` · ${expense.note}` : ""}
                      </span>
                    </span>
                    <span className="text-[15px] font-bold tabular-nums text-[#25372c]">
                      {formatMoney(Number(expense.amount))}
                    </span>
                    <button
                      type="button"
                      aria-label={t("Delete expense")}
                      onClick={() => onDelete(expense)}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#b25543] active:bg-[#fdeeea]"
                    >
                      <Trash2 size={16} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}

function BuyingPriceForm({
  unit,
  onSaved,
  onAddStock,
}: {
  unit: StockUnit;
  onSaved: () => void;
  onAddStock: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cost = Number(new FormData(event.currentTarget).get("cost"));
    setSaving(true);
    setError("");
    try {
      await setBuyingPrice(unit, cost);
      onSaved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save the price.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save}>
      <label className="text-xs font-medium text-amber-900">
        {unit === "bulk"
          ? t("Buying price of 1 kg loose sugar (₹)")
          : t("Buying price of one {size} packet (₹)", { size: unit })}
        <span className="mt-1.5 flex gap-2">
          <input
            className={`${inputClass} !mt-0 min-w-0 flex-1`}
            name="cost"
            type="number"
            inputMode="decimal"
            min="0.01"
            step="0.01"
            required
            placeholder="0"
          />
          <button type="submit" className={primaryButton} disabled={saving}>
            {t("Save")}
          </button>
        </span>
      </label>
      {error && (
        <div className="mt-2 space-y-2">
          <FormError message={error} />
          <button type="button" className={secondaryButton} onClick={onAddStock}>
            {t("Add Stock")}
          </button>
        </div>
      )}
    </form>
  );
}

function DayClosingView({ initialDate }: { initialDate: string }) {
  const [date, setDate] = useState(initialDate);
  const [closing, setClosing] = useState<DayClosing | null>(null);
  const [error, setError] = useState("");
  const [startCash, setStartCash] = useState("");
  const [countedCash, setCountedCash] = useState("");

  useEffect(() => {
    let current = true;
    setClosing(null);
    setError("");
    fetchDayClosing(date).then(
      (result) => {
        if (current) setClosing(result);
      },
      (reason: unknown) => {
        if (current) {
          setError(
            reason instanceof Error ? reason.message : t("Unable to load this day."),
          );
        }
      },
    );
    return () => {
      current = false;
    };
  }, [date]);

  const rows = PAYMENT_METHODS.map((method) => ({
    method,
    cameIn: closing?.methods[method]?.came_in ?? 0,
    wentOut: closing?.methods[method]?.went_out ?? 0,
    spent: closing?.methods[method]?.spent ?? 0,
  }));
  const cash = rows[0];
  const expectedCash =
    Math.round((Number(startCash || 0) + cash.cameIn - cash.wentOut - cash.spent) * 100) / 100;
  const difference =
    Math.round((Number(countedCash || 0) - expectedCash) * 100) / 100;

  return (
    <div className="space-y-4">
      <input
        aria-label={t("Choose date")}
        className={`${inputClass} !mt-0`}
        type="date"
        value={date}
        max={today()}
        onChange={(event) => setDate(event.target.value || today())}
      />
      <FormError message={error} />
      {!closing && !error && (
        <SkeletonRows label={t("Loading…")} rows={3} />
      )}
      {closing && (
        <>
          <div className="flex items-baseline justify-between rounded-2xl bg-[#f4f8f3] px-4 py-3 text-sm">
            <span className="font-semibold text-[#47574b]">
              {t("Bills ({count})", { count: closing.bill_count })}
            </span>
            <span className="text-lg font-bold tabular-nums">
              {formatMoney(closing.bill_total)}
            </span>
          </div>
          <dl className="divide-y divide-[#eef0eb] rounded-2xl border border-[#e4e8e1] px-4">
            {rows
              .filter(
                ({ method, cameIn, wentOut, spent }) =>
                  method === "cash" ||
                  method === "upi" ||
                  cameIn > 0 ||
                  wentOut > 0 ||
                  spent > 0,
              )
              .map(({ method, cameIn, wentOut, spent }) => (
                <div key={method} className="flex items-start justify-between gap-3 py-3">
                  <dt className="text-sm font-medium text-[#47574b]">
                    {paymentMethodLabel(method)}
                    {wentOut > 0 && (
                      <span className="mt-0.5 block text-xs font-normal text-[#b25543]">
                        {t("Returned to customers")}
                      </span>
                    )}
                    {spent > 0 && (
                      <span className="mt-0.5 block text-xs font-normal text-[#b25543]">
                        {t("Expenses")}
                      </span>
                    )}
                  </dt>
                  <dd className="text-right text-base font-bold text-[#285d42] tabular-nums">
                    {formatMoney(cameIn)}
                    {wentOut > 0 && (
                      <span className="mt-0.5 block text-xs font-semibold text-[#b25543]">
                        − {formatMoney(wentOut)}
                      </span>
                    )}
                    {spent > 0 && (
                      <span className="mt-0.5 block text-xs font-semibold text-[#b25543]">
                        − {formatMoney(spent)}
                      </span>
                    )}
                  </dd>
                </div>
              ))}
          </dl>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("Cash at day start (₹)")}>
              <input
                className={inputClass}
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={startCash}
                onChange={(event) => setStartCash(event.target.value)}
                placeholder="0"
              />
            </Field>
            <Field label={t("Cash counted now (₹)")}>
              <input
                className={inputClass}
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={countedCash}
                onChange={(event) => setCountedCash(event.target.value)}
                placeholder="0"
              />
            </Field>
          </div>
          <div className="rounded-2xl bg-[#285d42] px-4 py-3.5 text-white">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm font-medium">{t("Cash you should have")}</span>
              <span className="text-2xl font-bold tabular-nums">
                {formatMoney(expectedCash)}
              </span>
            </div>
            {countedCash !== "" && (
              <p className="mt-1 text-right text-sm font-semibold">
                {difference === 0
                  ? t("Matches ✓")
                  : difference < 0
                    ? t("{amount} short", { amount: formatMoney(-difference) })
                    : t("{amount} extra", { amount: formatMoney(difference) })}
              </p>
            )}
          </div>
          <p className="text-xs leading-5 text-[#5f6c63]">
            {t("Money spent is taken off only if you added it in Expenses. These two amounts are not saved.")}
          </p>
        </>
      )}
    </div>
  );
}

const RATE_KEY = "karumbu-last-rate-";

function rememberedRate(unit: "500g" | "1kg" | "bulk") {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(`${RATE_KEY}${unit}`) ?? "";
  } catch {
    return "";
  }
}

function rememberRate(unit: "500g" | "1kg" | "bulk", value: string) {
  if (!value || Number(value) <= 0) return;
  try {
    window.localStorage.setItem(`${RATE_KEY}${unit}`, value);
  } catch {
    // Storage can be unavailable in private mode; remembering is optional.
  }
}


function downloadCsv(
  filename: string,
  headers: string[],
  rows: (string | number | null | undefined)[][],
) {
  const escape = (value: string | number | null | undefined) => {
    const text = value == null ? "" : String(value);
    return `"${text.replace(/"/g, '""')}"`;
  };
  const csv = [headers, ...rows]
    .map((row) => row.map(escape).join(","))
    .join("\r\n");
  const blob = new Blob([`\uFEFF${csv}`], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function PaymentsDueLedgerPage({
  customers,
  summary,
  loading,
  stale,
  error,
  onRefresh,
  onReceivePayment,
  onViewLedger,
  onReminder,
  onOpeningBalance,
}: {
  customers: Customer[];
  summary: CustomerSummaryResult | null;
  loading: boolean;
  stale: boolean;
  error: string;
  onRefresh: () => void;
  onReceivePayment: (customer: Customer) => void;
  onViewLedger: (customer: Customer) => void;
  onReminder: (customer: Customer) => void;
  onOpeningBalance: (customer?: Customer) => void;
}) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<
    "all" | "due" | "settled" | "advance"
  >("due");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [sort, setSort] = useState<"outstanding" | "name" | "recent">(
    "outstanding",
  );
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [showFilters, setShowFilters] = useState(false);

  useEffect(() => {
    setPage(1);
  }, [search, status, fromDate, toDate, sort, pageSize]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return customers
      .filter((customer) => {
        if (
          query &&
          ![customer.name, customer.phone ?? "", customer.address ?? ""]
            .join(" ")
            .toLowerCase()
            .includes(query)
        ) {
          return false;
        }
        const due = customer.pending_balance ?? 0;
        const advance = customer.advance_balance ?? 0;
        if (status === "due" && due <= 0) return false;
        if (status === "advance" && advance <= 0) return false;
        if (
          status === "settled" &&
          (due > 0 ||
            advance > 0 ||
            (customer.total_billed ?? 0) +
              (customer.opening_balance ?? 0) +
              (customer.total_paid ?? 0) <=
              0)
        ) {
          return false;
        }
        const lastDate = customer.last_payment_date;
        if (fromDate && (!lastDate || lastDate < fromDate)) return false;
        if (toDate && (!lastDate || lastDate > toDate)) return false;
        return true;
      })
      .sort((left, right) => {
        if (sort === "name") return left.name.localeCompare(right.name);
        if (sort === "recent") {
          return (right.last_payment_date ?? "").localeCompare(
            left.last_payment_date ?? "",
          );
        }
        return (
          (right.pending_balance ?? 0) - (left.pending_balance ?? 0) ||
          left.name.localeCompare(right.name)
        );
      });
  }, [customers, search, status, fromDate, toDate, sort]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const paginated = filtered.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );
  const exportDues = () =>
    downloadCsv(
      `customer-dues-${today()}.csv`,
      [
        t("Customer name"),
        t("Phone"),
        "Opening balance",
        "Total purchases",
        "Total payments received",
        "Advance adjustments",
        "Outstanding due",
        "Available advance",
        "Last payment date",
      ],
      filtered.map((customer) => [
        customer.name,
        customer.phone,
        customer.opening_balance,
        customer.total_billed,
        customer.total_paid,
        customer.advance_adjustments,
        customer.pending_balance,
        customer.advance_balance,
        customer.last_payment_date,
      ]),
    );

  const filterCount = (fromDate ? 1 : 0) + (toDate ? 1 : 0) + (sort !== "outstanding" ? 1 : 0);

  return (
    <section className="mt-4 space-y-4 sm:mt-6 sm:space-y-5">
      <div className="rounded-[22px] border border-[#f1dcd7] bg-gradient-to-br from-white to-[#fff6f4] p-4 shadow-[0_1px_2px_rgba(25,45,32,0.04)] sm:p-5">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#8a6a64]">{t("Total due to collect")}</p>
            <p className="mt-1 truncate text-3xl font-bold tracking-[-0.04em] text-red-600 tabular-nums">
              {formatMetric(summary?.outstanding, loading, stale)}
            </p>
          </div>
          {summary && !stale && !loading && (
            <p className="shrink-0 text-xs text-[#7d5a52]">
              {t(summary.dueCustomerCount === 1 ? "{count} customer" : "{count} customers", { count: summary.dueCustomerCount })}
            </p>
          )}
        </div>
        <dl className="mt-3 grid grid-cols-3 divide-x divide-[#f1e2de] border-t border-[#f1e2de] pt-3">
          {(
            [
              [t("Received today"), summary?.collectedToday, "text-[#285d42]"],
              [t("This month"), summary?.collectedThisMonth, "text-[#285d42]"],
              [t("Advance"), summary?.totalAdvance, "text-sky-700"],
            ] as const
          ).map(([label, value, tone]) => (
            <div key={label} className="min-w-0 px-2 first:pl-0 last:pr-0">
              <dt className="truncate text-xs text-[#5f6c63]">{label}</dt>
              <dd className={`mt-0.5 truncate text-[15px] font-bold tabular-nums ${tone}`}>
                {formatMetric(value, loading, stale)}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="overflow-hidden rounded-[22px] border border-[#e8ece5] bg-white shadow-[0_1px_2px_rgba(25,45,32,0.04)]">
        <div className="flex items-center justify-between gap-3 border-b border-[#eef0eb] px-4 py-3.5 sm:px-5">
          <h3 className="text-base font-semibold tracking-[-0.02em] text-[#25372c]">
            {t("Customer dues")}
          </h3>
          <div className="flex items-center gap-2">
            <span className="hidden sm:block">
              <button
                type="button"
                className={secondaryButton}
                onClick={exportDues}
                disabled={filtered.length === 0}
              >
                <Download size={15} />
                {t("Export")}
              </button>
            </span>
            <button
              type="button"
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#f0f5ef] px-3.5 text-xs font-semibold text-[#285d42] transition active:scale-95"
              onClick={() => onOpeningBalance()}
            >
              <Plus size={14} />
              {t("Old balance")}
            </button>
          </div>
        </div>

        <div className="space-y-2.5 border-b border-[#eef0eb] px-4 py-3 sm:px-5">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search
                size={16}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5f6c63]"
              />
              <input
                type="search"
                className={`${inputClass} !mt-0 pl-10`}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t("Search name or phone")}
              />
            </div>
            <button
              type="button"
              aria-expanded={showFilters}
              onClick={() => setShowFilters((current) => !current)}
              className={`relative flex h-11 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition active:scale-95 ${
                showFilters || filterCount
                  ? "border-[#285d42] bg-[#f0f5ef] text-[#285d42]"
                  : "border-[#e4e8e1] bg-white text-[#5f6c63]"
              }`}
            >
              <SlidersHorizontal size={15} />
              <span className="hidden sm:inline">{t("Filters")}</span>
              {filterCount > 0 && (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#285d42] px-1 text-xs text-white">
                  {filterCount}
                </span>
              )}
            </button>
          </div>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
            {(
              [
                ["due", t("Has due")],
                ["advance", t("Advance")],
                ["settled", t("Fully paid")],
                ["all", t("All")],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={status === value}
                onClick={() => setStatus(value)}
                className={`h-9 shrink-0 rounded-full border px-3.5 text-xs font-semibold transition active:scale-95 ${
                  status === value
                    ? "border-[#285d42] bg-[#285d42] text-white"
                    : "border-[#e2e6df] bg-white text-[#5f6c63]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {showFilters && (
            <div className="grid gap-2.5 rounded-2xl bg-[#f7f9f5] p-3 sm:grid-cols-3">
              <label className="block text-xs font-semibold text-[#5f6c63]">
                {t("Sort by")}
                <select
                  className={`${inputClass} !mt-1`}
                  value={sort}
                  onChange={(event) =>
                    setSort(event.target.value as "outstanding" | "name" | "recent")
                  }
                >
                  <option value="outstanding">{t("Highest due first")}</option>
                  <option value="recent">{t("Recently paid")}</option>
                  <option value="name">{t("Name (A–Z)")}</option>
                </select>
              </label>
              <label className="block text-xs font-semibold text-[#5f6c63]">
                {t("Last paid from")}
                <input
                  type="date"
                  className={`${inputClass} !mt-1`}
                  value={fromDate}
                  onChange={(event) => setFromDate(event.target.value)}
                />
              </label>
              <label className="block text-xs font-semibold text-[#5f6c63]">
                {t("Last paid to")}
                <input
                  type="date"
                  className={`${inputClass} !mt-1`}
                  value={toDate}
                  onChange={(event) => setToDate(event.target.value)}
                />
              </label>
              {filterCount > 0 && (
                <button
                  type="button"
                  className="justify-self-start text-xs font-semibold text-[#285d42] underline underline-offset-4"
                  onClick={() => {
                    setFromDate("");
                    setToDate("");
                    setSort("outstanding");
                  }}
                >
                  {t("Reset filters")}
                </button>
              )}
            </div>
          )}
        </div>

        {error && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#f0d9d4] bg-[#fff6f3] px-4 py-3 text-xs text-[#a64836] sm:px-5">
            <span>{t(error)}</span>
            <button
              type="button"
              onClick={onRefresh}
              className="font-semibold underline underline-offset-2"
            >
              {t("Try again")}
            </button>
          </div>
        )}

        {loading && !summary ? (
          <SkeletonRows label={t("Loading dues…")} />
        ) : filtered.length === 0 ? (
          <div className="px-5 py-14 text-center">
            <HandCoins className="mx-auto text-[#8ca18d]" size={26} />
            <p className="mt-3 text-sm font-semibold text-[#37463a]">
              {status === "due" && !search ? t("No one owes you money 🎉") : t("No customers found")}
            </p>
            <p className="mt-1 text-xs text-[#5f6c63]">
              {status === "due" && !search ? t("All dues are collected.") : t("Try another name or filter.")}
            </p>
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto xl:block">
              <table className="w-full min-w-[1080px] text-left text-xs">
                <thead className="border-b border-[#eef0eb] bg-[#fbfcfa] text-xs font-semibold uppercase tracking-[0.1em] text-[#5f6c63]">
                  <tr>
                    <th className="px-5 py-3">{t("Customer")}</th>
                    <th className="px-3 py-3 text-right">{t("Old balance")}</th>
                    <th className="px-3 py-3 text-right">{t("Total bills")}</th>
                    <th className="px-3 py-3 text-right">{t("Paid")}</th>
                    <th className="px-3 py-3 text-right">{t("Due")}</th>
                    <th className="px-3 py-3 text-right">{t("Advance")}</th>
                    <th className="px-3 py-3">{t("Last paid")}</th>
                    <th className="px-5 py-3 text-right">{t("Actions")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef0eb]">
                  {paginated.map((customer) => {
                    const due = customer.pending_balance ?? 0;
                    const advance = customer.advance_balance ?? 0;
                    return (
                      <tr key={customer.id} className="hover:bg-[#fafbf9]">
                        <td className="px-5 py-3.5">
                          <button
                            type="button"
                            className="text-left"
                            onClick={() => onViewLedger(customer)}
                          >
                            <span className="block text-sm font-semibold text-[#25372c] hover:text-[#285d42]">
                              {customer.name}
                            </span>
                            <span className="mt-0.5 block text-xs text-[#5f6c63]">
                              {customer.phone || t("No phone")}
                            </span>
                          </button>
                        </td>
                        <td className="px-3 py-3.5 text-right">
                          <button
                            type="button"
                            title={t("Set or correct old balance")}
                            onClick={() => onOpeningBalance(customer)}
                            className="rounded-md px-1.5 py-0.5 font-medium text-[#8b6139] hover:bg-[#f8f1e7]"
                          >
                            {formatMoney(customer.opening_balance ?? 0)}
                          </button>
                        </td>
                        <td className="px-3 py-3.5 text-right font-medium text-[#37463a]">
                          {formatMoney(customer.total_billed ?? 0)}
                        </td>
                        <td className="px-3 py-3.5 text-right font-medium text-[#285d42]">
                          {formatMoney(customer.total_paid ?? 0)}
                        </td>
                        <td
                          className={`px-3 py-3.5 text-right text-sm font-bold ${
                            due > 0 ? "text-red-600" : "text-emerald-700"
                          }`}
                        >
                          {formatMoney(due)}
                        </td>
                        <td
                          className={`px-3 py-3.5 text-right text-sm font-bold ${
                            advance > 0 ? "text-sky-700" : "text-[#5f6c63]"
                          }`}
                        >
                          {formatMoney(advance)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3.5 text-xs text-[#5f6c63]">
                          {customer.last_payment_date
                            ? formatDate(customer.last_payment_date)
                            : "—"}
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              className="inline-flex h-9 items-center gap-1.5 btn-green rounded-full px-3.5 text-xs font-semibold text-white"
                              onClick={() => onReceivePayment(customer)}
                            >
                              <Banknote size={14} />
                              {t("Receive")}
                            </button>
                            <IconAction label={t("History")} onClick={() => onViewLedger(customer)}>
                              <BookOpen size={16} />
                            </IconAction>
                            {due > 0 && (
                              <IconAction label={t("WhatsApp reminder")} onClick={() => onReminder(customer)}>
                                <MessageCircle size={16} />
                              </IconAction>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-[#f0f2ed] xl:hidden">
              {paginated.map((customer) => {
                const due = customer.pending_balance ?? 0;
                const advance = customer.advance_balance ?? 0;
                const opening = customer.opening_balance ?? 0;
                return (
                  <li key={customer.id} className="px-4 py-4">
                    <button
                      type="button"
                      onClick={() => onViewLedger(customer)}
                      className="flex w-full items-center gap-3 text-left"
                    >
                      <CustomerAvatar
                        name={customer.name}
                        tone={due > 0 ? "due" : advance > 0 ? "advance" : "clear"}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-semibold text-[#25372c]">
                          {customer.name}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-[#5f6c63]">
                          {customer.last_payment_date
                            ? t("Last paid {date}", { date: formatShortDate(customer.last_payment_date) })
                            : t("No payment yet")}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span
                          className={`block text-lg font-bold tracking-[-0.02em] tabular-nums ${
                            due > 0 ? "text-red-600" : advance > 0 ? "text-sky-700" : "text-emerald-700"
                          }`}
                        >
                          {formatMoney(due > 0 ? due : advance)}
                        </span>
                        <span
                          className={`block text-xs font-semibold uppercase tracking-wide ${
                            due > 0 ? "text-red-600" : advance > 0 ? "text-sky-700" : "text-emerald-700"
                          }`}
                        >
                          {due > 0 ? t("Due") : advance > 0 ? t("Advance") : t("Paid")}
                        </span>
                      </span>
                    </button>
                    <div className="mt-3 flex items-center gap-x-4 gap-y-1 rounded-xl bg-[#f7f9f5] px-3 py-2 text-xs text-[#5f6c63]">
                      <span>
                        {t("Bills")}{" "}
                        <strong className="font-semibold text-[#37463a]">
                          {formatMoney(customer.total_billed ?? 0)}
                        </strong>
                      </span>
                      <span>
                        {t("Paid")}{" "}
                        <strong className="font-semibold text-[#285d42]">
                          {formatMoney(customer.total_paid ?? 0)}
                        </strong>
                      </span>
                      {opening > 0 && (
                        <button
                          type="button"
                          onClick={() => onOpeningBalance(customer)}
                          className="ml-auto text-[#8b6139]"
                        >
                          {t("Old")}{" "}
                          <strong className="font-semibold">{formatMoney(opening)}</strong>
                        </button>
                      )}
                    </div>
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        className="inline-flex h-11 flex-1 items-center justify-center gap-2 btn-green rounded-xl text-sm font-semibold text-white"
                        onClick={() => onReceivePayment(customer)}
                      >
                        <Banknote size={17} />
                        {t("Receive money")}
                      </button>
                      <button
                        type="button"
                        aria-label={`${customer.name} history`}
                        className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#e2e6df] bg-white text-[#47574b] transition active:scale-95"
                        onClick={() => onViewLedger(customer)}
                      >
                        <BookOpen size={18} />
                      </button>
                      <button
                        type="button"
                        aria-label={`WhatsApp reminder to ${customer.name}`}
                        disabled={due <= 0}
                        className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#cfe6d4] bg-[#f2faf3] text-[#1f8a4c] transition active:scale-95 disabled:opacity-35"
                        onClick={() => onReminder(customer)}
                      >
                        <MessageCircle size={18} />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}

        {pageCount > 1 || filtered.length > 10 ? (
          <div className="flex items-center justify-between gap-3 border-t border-[#eef0eb] bg-[#fbfcfa] px-4 py-3 text-xs text-[#5f6c63] sm:px-5">
            <span>
              {filtered.length === 0 ? 0 : (currentPage - 1) * pageSize + 1}–
              {Math.min(currentPage * pageSize, filtered.length)} {t("of")} {filtered.length}
            </span>
            <div className="flex items-center gap-2">
              <select
                aria-label={t("Rows per page")}
                className="hidden h-9 rounded-lg border border-[#e2e6df] bg-white px-2 text-xs sm:block"
                value={pageSize}
                onChange={(event) => setPageSize(Number(event.target.value))}
              >
                <option value={10}>10 / page</option>
                <option value={25}>25 / page</option>
                <option value={50}>50 / page</option>
              </select>
              <IconAction
                label={t("Previous page")}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
              >
                <ChevronDown size={17} className="rotate-90" />
              </IconAction>
              <span className="min-w-10 text-center font-semibold text-[#47574b]">
                {currentPage} / {pageCount}
              </span>
              <IconAction
                label={t("Next page")}
                onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
              >
                <ChevronDown size={17} className="-rotate-90" />
              </IconAction>
            </div>
          </div>
        ) : (
          <div className="border-t border-[#eef0eb] bg-[#fbfcfa] px-4 py-3 text-xs text-[#5f6c63] sm:px-5">
            {t(filtered.length === 1 ? "{count} customer" : "{count} customers", { count: filtered.length })}
          </div>
        )}
      </div>
    </section>
  );
}

function OpeningBalanceForm({
  customers,
  saving,
  error,
  onSubmit,
  onCancel,
  initialCustomerId,
}: {
  customers: Customer[];
  saving: boolean;
  error: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
  initialCustomerId: string;
}) {
  const [customerId, setCustomerId] = useState(initialCustomerId);
  const customer = customers.find((item) => item.id === customerId);
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <p className="rounded-2xl bg-[#fffaf2] px-4 py-3 text-sm leading-5 text-[#8a6137]">
        {t("Money the customer owed before you started this app (from your old notebook). Saving again replaces the old amount.")}
      </p>
      <Field label={t("Customer")} required asGroup>
        <CustomerSelect
          customers={customers}
          selectedId={customerId}
          onChange={setCustomerId}
          includeBalances
        />
      </Field>
      {customer && (
        <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#f6f8f4] px-3.5 py-3 text-xs">
          <div>
            <span className="block text-xs uppercase tracking-wider text-[#5f6c63]">
              {t("Old balance now")}
            </span>
            <span className="mt-1 block font-semibold text-[#8b6139]">
              {formatOptionalMoney(customer.opening_balance)}
            </span>
          </div>
          <div className="text-right">
            <span className="block text-xs uppercase tracking-wider text-[#5f6c63]">
              {t("Total due now")}
            </span>
            <span className="mt-1 block font-semibold text-red-600">
              {formatOptionalMoney(customer.pending_balance)}
            </span>
          </div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("Old balance (₹)")} required>
          <input
            key={customerId}
            className={inputClass}
            name="amount"
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            required
            defaultValue={customer?.opening_balance ?? ""}
            placeholder="0"
          />
        </Field>
        <Field label={t("As on date")} required>
          <input
            className={inputClass}
            name="effectiveDate"
            type="date"
            required
            defaultValue={today()}
          />
        </Field>
      </div>
      <Field label={t("Note")}>
        <input
          className={inputClass}
          name="notes"
          maxLength={500}
          defaultValue=""
          placeholder={t("e.g. From old notebook")}
        />
      </Field>
      <FormError message={error} />
      <ModalActions
        onCancel={onCancel}
        saving={saving}
        submitLabel={t("Save")}
      />
    </form>
  );
}

function ReminderModal({
  customer,
  onClose,
}: {
  customer: Customer;
  onClose: () => void;
}) {
  const phone = safeWhatsAppPhone(customer.phone);
  const due = Math.max(0, customer.pending_balance ?? 0);
  const [language, setLanguage] = useState<"ta" | "en">(() => {
    if (typeof window === "undefined") return "ta";
    return window.localStorage.getItem("reminder-language") === "en"
      ? "en"
      : "ta";
  });
  const defaultMessage =
    language === "ta"
      ? `Vanakkam ${customer.name},\n\nUngal Karumbu Sakkarai account-la ${formatMoney(due)} pending balance irukku.\n\nUngalukku vasadhiyaana nerathula payment settle pannunga.\n\nThank you!`
      : `Hello ${customer.name},\n\nYour Karumbu Sakkarai account has a pending balance of ${formatMoney(due)}.\n\nPlease settle the payment at your convenience.\n\nThank you!`;
  const [message, setMessage] = useState(defaultMessage);

  function changeLanguage(next: "ta" | "en") {
    setLanguage(next);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("reminder-language", next);
    }
    setMessage(
      next === "ta"
        ? `Vanakkam ${customer.name},\n\nUngal Karumbu Sakkarai account-la ${formatMoney(due)} pending balance irukku.\n\nUngalukku vasadhiyaana nerathula payment settle pannunga.\n\nThank you!`
        : `Hello ${customer.name},\n\nYour Karumbu Sakkarai account has a pending balance of ${formatMoney(due)}.\n\nPlease settle the payment at your convenience.\n\nThank you!`,
    );
  }

  const whatsappHref = phone
    ? `https://wa.me/${phone}?text=${encodeURIComponent(message)}`
    : null;

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#e4e9e1] bg-[#f8faf7] p-4 text-sm">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-semibold text-[#25372c]">{customer.name}</p>
            <p className="mt-0.5 text-xs text-[#5f6c63]">
              {customer.phone || t("No phone number saved")}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs uppercase tracking-wider text-[#5f6c63]">
              {t("Due")}
            </p>
            <p className="mt-0.5 font-bold text-red-600">{formatMoney(due)}</p>
          </div>
        </div>
      </div>
      {due <= 0 && (
        <ErrorNotice>
          {t("This customer has no outstanding due. Payment reminders are only available when an amount is pending.")}
        </ErrorNotice>
      )}
      {!phone && (
        <ErrorNotice>
          {t("Add a valid phone number to this customer before creating a WhatsApp reminder.")}
        </ErrorNotice>
      )}
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-[#47574b]">{t("Language")}</p>
        <div className="flex rounded-xl border border-[#e2e6df] bg-white p-1">
          {(
            [
              ["ta", "தமிழ்"],
              ["en", "English"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => changeLanguage(value)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                language === value
                  ? "bg-[#edf4eb] text-[#285d42]"
                  : "text-[#5f6c63]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <Field label={t("Message (you can edit)")}>
        <textarea
          className={`${inputClass} h-40 resize-none py-3`}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          maxLength={1200}
        />
      </Field>
      <p className="rounded-lg border border-dashed border-[#dce5da] bg-[#fbfcfa] px-3 py-2 text-xs leading-4 text-[#5f6c63]">
        {t("Opens WhatsApp. Check the message, then press send.")}
      </p>
      <div className="flex flex-col-reverse gap-2 border-t border-[#eef0eb] pt-4 sm:flex-row sm:justify-end">
        <button type="button" className={secondaryButton} onClick={onClose}>
          {t("Close")}
        </button>
        {whatsappHref && due > 0 ? (
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className={primaryButton}
          >
            <MessageCircle size={15} />
            {t("Open WhatsApp")}
          </a>
        ) : (
          <button type="button" className={primaryButton} disabled>
            <MessageCircle size={15} />
            {t("Open WhatsApp")}
          </button>
        )}
      </div>
    </div>
  );
}

function PaymentForm({
  shop,
  customers,
  saving,
  error,
  onSubmit,
  onCancel,
  initialCustomerId,
}: {
  shop: ShopSettings | null;
  customers: Customer[];
  saving: boolean;
  error: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
  initialCustomerId: string;
}) {
  const [customerId, setCustomerId] = useState(initialCustomerId);
  const [amount, setAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const customer = customers.find((item) => item.id === customerId);
  const pendingDue = Math.max(0, customer?.pending_balance ?? 0);
  const currentAdvance = Math.max(0, customer?.advance_balance ?? 0);
  const paymentAmount = Math.max(0, Number(amount || 0));
  const appliedToDue = Math.min(paymentAmount, pendingDue);
  const remainingDue = Math.max(0, pendingDue - paymentAmount);
  const advanceAdded =
    Math.round(Math.max(0, paymentAmount - pendingDue) * 100) / 100;
  const advanceAfter = currentAdvance + advanceAdded;

  const [showMore, setShowMore] = useState(false);

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      {customers.length === 0 && (
        <ErrorNotice>{t("Add a customer first.")}</ErrorNotice>
      )}
      <Field label={t("From customer")} required asGroup>
        <CustomerSelect
          customers={customers}
          selectedId={customerId}
          onChange={setCustomerId}
          includeBalances
        />
      </Field>

      {customer && (
        <div
          className={`flex items-center justify-between rounded-2xl px-4 py-3 ${
            pendingDue > 0 ? "bg-[#fff4f1]" : "bg-[#eef7fd]"
          }`}
        >
          <span
            className={`text-sm font-semibold ${pendingDue > 0 ? "text-[#a3503f]" : "text-[#2f6f95]"}`}
          >
            {pendingDue > 0 ? t("Due now") : currentAdvance > 0 ? t("Advance now") : t("No due")}
          </span>
          <span
            className={`text-xl font-bold tabular-nums ${pendingDue > 0 ? "text-red-600" : "text-sky-700"}`}
          >
            {formatMoney(pendingDue > 0 ? pendingDue : currentAdvance)}
          </span>
        </div>
      )}

      <div>
        <div className="flex items-end justify-between gap-2">
          <label htmlFor="payment-amount" className="text-sm font-medium text-[#47574b]">
            {t("Amount received (₹)")} <span className="text-[#9a6133]">*</span>
          </label>
          {pendingDue > 0 && (
            <button
              type="button"
              onClick={() => setAmount(String(pendingDue))}
              className="h-8 rounded-full border border-[#cfe0cc] bg-[#f2f8f1] px-3 text-xs font-semibold text-[#285d42] active:scale-95"
            >
              {t("Full due")}
            </button>
          )}
        </div>
        <input
          id="payment-amount"
          className={`${inputClass} !h-14 text-2xl font-bold`}
          type="number"
          inputMode="decimal"
          name="amount"
          min="0.01"
          step="0.01"
          required
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          placeholder="0"
        />
        <div className="mt-2 grid grid-cols-4 gap-1.5">
          {(
            [
              ["cash", t("Cash")],
              ["upi", "UPI"],
              ["bank", t("Bank")],
              ["other", t("Other")],
            ] as const
          ).map(([method, label]) => (
            <button
              key={method}
              type="button"
              aria-pressed={paymentMethod === method}
              onClick={() => setPaymentMethod(method)}
              className={`h-10 rounded-xl border text-sm font-semibold transition active:scale-95 ${
                paymentMethod === method
                  ? "border-[#285d42] bg-[#285d42] text-white"
                  : "border-[#e2e6df] bg-white text-[#5f6c63]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <input type="hidden" name="paymentMethod" value={paymentMethod} />
        {paymentMethod === "upi" && <UpiQr shop={shop} amount={paymentAmount} />}
        {customer && paymentAmount > 0 && (
          <p
            className={`mt-2 rounded-xl px-3 py-2 text-sm font-semibold ${
              remainingDue > 0
                ? "bg-[#fff4f1] text-[#b4412f]"
                : advanceAdded > 0
                  ? "bg-sky-50 text-sky-700"
                  : "bg-emerald-50 text-emerald-700"
            }`}
          >
            {remainingDue > 0
              ? t("{amount} will still be due", { amount: formatMoney(remainingDue) })
              : advanceAdded > 0
                ? `${pendingDue > 0 ? `${t("Due cleared ✓")} · ` : ""}${t("{amount} kept as advance", { amount: formatMoney(advanceAdded) })}${currentAdvance > 0 ? ` (${t("total {amount}", { amount: formatMoney(advanceAfter) })})` : ""}`
                : t("Due fully cleared ✓")}
          </p>
        )}
        {appliedToDue > 0 && remainingDue > 0 && (
          <p className="mt-1 px-1 text-xs text-[#5f6c63]">
            {t("{amount} goes to the due.", { amount: formatMoney(appliedToDue) })}
          </p>
        )}
      </div>

      <div>
        <button
          type="button"
          aria-expanded={showMore}
          onClick={() => setShowMore((current) => !current)}
          className="flex w-full items-center justify-between rounded-xl px-1 py-1 text-sm font-semibold text-[#47574b]"
        >
          {t("More options (date, UPI ref, note)")}
          <ChevronDown size={17} className={`transition ${showMore ? "rotate-180" : ""}`} />
        </button>
        <div
          hidden={!showMore}
          onInvalidCapture={() => setShowMore(true)}
          className="mt-2 space-y-3"
        >
          <Field label={t("Date & time")} required>
            <input
              className={inputClass}
              type="datetime-local"
              name="paidAt"
              defaultValue={localDateTimeInputValue()}
              max={`${today()}T23:59`}
              required
            />
          </Field>
          <Field label={t("UPI / bank reference")}>
            <input
              className={inputClass}
              name="reference"
              maxLength={160}
              placeholder={t("Optional")}
            />
          </Field>
          <Field label={t("Note")}>
            <input
              className={inputClass}
              name="notes"
              maxLength={500}
              placeholder={t("Optional")}
            />
          </Field>
        </div>
      </div>

      <FormError message={error} />
      <ModalActions
        onCancel={onCancel}
        saving={saving}
        submitLabel={t("Save payment")}
      />
    </form>
  );
}

function LedgerView({
  customer,
  entries,
  loading,
  error,
  initialKind,
  onReceivePayment,
  onReminder,
  onDeletePayment,
}: {
  customer: Customer;
  entries: LedgerEntry[];
  loading: boolean;
  error: string;
  initialKind: "all" | "sale" | "payment" | "opening";
  onReceivePayment: () => void;
  onReminder: () => void;
  onDeletePayment: (entry: LedgerEntry) => void;
}) {
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [kindFilter, setKindFilter] = useState<
    "all" | "sale" | "payment" | "opening"
  >(initialKind);
  const [methodFilter, setMethodFilter] = useState<"all" | PaymentMethod>("all");
  const [search, setSearch] = useState("");
  const hasAdvance =
    customer.advance_balance !== null && customer.advance_balance > 0;
  const hasDue =
    customer.pending_balance !== null && customer.pending_balance > 0;
  const balancesById = new Map<string, number>();
  const chronological = [...entries].reverse();
  let runningBalance = 0;
  for (const entry of chronological) {
    runningBalance += entry.debit - entry.credit;
    balancesById.set(`${entry.kind}-${entry.id}`, runningBalance);
  }

  const filteredEntries = entries.filter((entry) => {
    if (kindFilter !== "all" && entry.kind !== kindFilter) return false;
    if (methodFilter !== "all" && entry.payment_method !== methodFilter) {
      return false;
    }
    if (fromDate && entry.date < fromDate) return false;
    if (toDate && entry.date > toDate) return false;
    const query = search.trim().toLowerCase();
    if (
      query &&
      ![
        entry.description,
        entry.reference ?? "",
        entry.id,
        customer.name,
        entry.payment_method ? paymentMethodLabel(entry.payment_method) : "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(query)
    ) {
      return false;
    }
    return true;
  });

  const entryTypeLabel = (entry: LedgerEntry) => {
    if (entry.kind === "opening") return t("Old balance");
    if (entry.kind === "sale") {
      if (entry.credit_applied > 0) return t("Sale (advance used)");
      if (entry.overpaid_amount > 0) return t("Sale (extra paid)");
      if (entry.credit >= entry.debit) return t("Sale (fully paid)");
      if (entry.credit > 0) return t("Sale (part paid)");
      return t("Sale (not paid)");
    }
    return t("Payment received");
  };

  const entryTime = (entry: LedgerEntry) =>
    new Intl.DateTimeFormat(dateLocale(), {
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(entry.paid_at));

  const exportLedger = () =>
    downloadCsv(
      `ledger-${customer.name.replace(/[^a-z0-9]+/gi, "-")}-${today()}.csv`,
      [
        t("Date"),
        "Time",
        "Transaction ID",
        "Transaction type",
        "Description",
        "Sale / payment reference",
        "Payment method",
        t("Bill amount"),
        t("Paid"),
        "Balance after (due +, advance -)",
      ],
      filteredEntries.map((entry) => [
        entry.date,
        entryTime(entry),
        entry.id,
        entryTypeLabel(entry),
        entry.description,
        entry.kind === "sale" ? entry.id : entry.reference,
        entry.payment_method ? paymentMethodLabel(entry.payment_method) : "",
        entry.debit || "",
        entry.credit || "",
        balancesById.get(`${entry.kind}-${entry.id}`) ?? 0,
      ]),
    );

  const printLedger = () => {
    const printWindow = window.open("", "_blank", "width=900,height=720");
    if (!printWindow) return;
    const rows = filteredEntries
      .map((entry) => {
        const balance = balancesById.get(`${entry.kind}-${entry.id}`) ?? 0;
        return `<tr>
          <td>${escapeHtml(formatDate(entry.date))}<br><span class="muted">${escapeHtml(entryTime(entry))}</span></td>
          <td>${escapeHtml(entryTypeLabel(entry))}<br><span class="muted">${escapeHtml(entry.description)}</span></td>
          <td>${escapeHtml(entry.reference || (entry.kind === "sale" ? entry.id.slice(0, 8) : "—"))}</td>
          <td>${entry.payment_method ? escapeHtml(paymentMethodLabel(entry.payment_method)) : "—"}</td>
          <td class="num">${entry.debit ? escapeHtml(formatMoney(entry.debit)) : "—"}</td>
          <td class="num">${entry.credit ? escapeHtml(formatMoney(entry.credit)) : "—"}</td>
          <td class="num strong ${balance > 0 ? "due" : balance < 0 ? "advance" : ""}">${escapeHtml(formatSignedBalance(balance))}</td>
        </tr>`;
      })
      .join("");
    printWindow.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Ledger - ${escapeHtml(customer.name)}</title>
      <style>
        body{font-family:Arial,sans-serif;color:#25372c;padding:24px;font-size:12px}
        h1{font-size:20px;margin:0}.muted{color:#7f8981;font-size:10px}
        .meta{color:#68756b;margin:4px 0 16px}.sum{margin:12px 0;font-weight:700}
        table{width:100%;border-collapse:collapse}th,td{border-bottom:1px solid #e3e8df;padding:7px 6px;text-align:left;vertical-align:top}
        th{background:#f5f8f3;font-size:10px;text-transform:uppercase;letter-spacing:.06em;color:#68756b}
        .num{text-align:right}.strong{font-weight:700}.due{color:#b43d2f}.advance{color:#1d76a5}
        .legend{margin-top:14px;color:#68756b;font-size:10px}.print{margin-top:18px;font-size:11px}
        @media print{button{display:none}}
      </style></head><body>
      <h1>Karumbu Sakkarai · Customer account</h1>
      <div class="meta">${escapeHtml(customer.name)} · ${escapeHtml(customer.phone || t("No phone"))} · Generated ${escapeHtml(new Date().toLocaleString("en-IN"))}</div>
      <div class="sum">Due: ${escapeHtml(formatMoney(customer.pending_balance ?? 0))} &nbsp; | &nbsp; Advance: ${escapeHtml(formatMoney(customer.advance_balance ?? 0))}</div>
      <table><thead><tr><th>${t("Date")}</th><th>Transaction</th><th>Reference</th><th>Method</th><th class="num">${t("Bill")}</th><th class="num">${t("Paid")}</th><th class="num">${t("Balance after")}</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="print"><button onclick="window.print()">${t("Print")}</button></div>
      </body></html>`);
    printWindow.document.close();
    printWindow.focus();
  };

  const totalDebit = filteredEntries.reduce((sum, entry) => sum + entry.debit, 0);
  const totalCredit = filteredEntries.reduce((sum, entry) => sum + entry.credit, 0);

  const [showFilters, setShowFilters] = useState(false);
  const extraFilters =
    (fromDate ? 1 : 0) + (toDate ? 1 : 0) + (methodFilter !== "all" ? 1 : 0) + (search ? 1 : 0);

  return (
    <div>
      <div
        className={`flex items-center gap-3 rounded-2xl p-4 ${
          hasDue ? "bg-[#fff4f1]" : hasAdvance ? "bg-[#eef7fd]" : "bg-[#f1f7f0]"
        }`}
      >
        <CustomerAvatar
          name={customer.name}
          tone={hasDue ? "due" : hasAdvance ? "advance" : "clear"}
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold text-[#25372c]">
            {customer.name}
          </p>
          <p className="truncate text-xs text-[#5f6c63]">
            {customer.phone || t("No phone")}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p
            className={`text-xl font-bold tabular-nums ${
              hasDue ? "text-red-600" : hasAdvance ? "text-sky-700" : "text-emerald-700"
            }`}
          >
            {formatMoney(
              hasDue
                ? (customer.pending_balance as number)
                : hasAdvance
                  ? (customer.advance_balance as number)
                  : 0,
            )}
          </p>
          <p
            className={`text-xs font-semibold uppercase tracking-wide ${
              hasDue ? "text-red-600" : hasAdvance ? "text-sky-700" : "text-emerald-700"
            }`}
          >
            {hasDue ? t("Due") : hasAdvance ? t("Advance") : t("Settled")}
          </p>
        </div>
      </div>

      <div className="mt-3 flex gap-2">
        <button
          type="button"
          className="inline-flex h-11 flex-1 items-center justify-center gap-2 btn-green rounded-xl text-sm font-semibold text-white"
          onClick={onReceivePayment}
        >
          <Banknote size={17} />
          {t("Receive money")}
        </button>
        <button
          type="button"
          aria-label={t("WhatsApp reminder")}
          title={t("WhatsApp reminder")}
          disabled={!hasDue}
          onClick={onReminder}
          className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#cfe6d4] bg-[#f2faf3] text-[#1f8a4c] transition active:scale-95 disabled:opacity-35"
        >
          <MessageCircle size={18} />
        </button>
        <button
          type="button"
          aria-label={t("Print")}
          title={t("Print")}
          onClick={printLedger}
          disabled={loading || filteredEntries.length === 0}
          className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#e2e6df] bg-white text-[#47574b] transition active:scale-95 disabled:opacity-40"
        >
          <Printer size={18} />
        </button>
        <button
          type="button"
          aria-label={t("Download as Excel (CSV)")}
          title={t("Download as Excel (CSV)")}
          onClick={exportLedger}
          disabled={filteredEntries.length === 0}
          className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#e2e6df] bg-white text-[#47574b] transition active:scale-95 disabled:opacity-40"
        >
          <Download size={18} />
        </button>
      </div>

      <div className="mt-4 flex items-center gap-2">
        <div className="-mx-1 flex flex-1 gap-1.5 overflow-x-auto px-1 [scrollbar-width:none]">
          {(
            [
              ["all", t("All")],
              ["sale", t("Sales")],
              ["payment", t("Payments")],
              ["opening", t("Old balance")],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={kindFilter === value}
              onClick={() => setKindFilter(value)}
              className={`h-9 shrink-0 rounded-full border px-3.5 text-xs font-semibold transition active:scale-95 ${
                kindFilter === value
                  ? "border-[#285d42] bg-[#285d42] text-white"
                  : "border-[#e2e6df] bg-white text-[#5f6c63]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-label={t("More filters")}
          aria-expanded={showFilters}
          onClick={() => setShowFilters((current) => !current)}
          className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition ${
            showFilters || extraFilters
              ? "border-[#285d42] bg-[#f0f5ef] text-[#285d42]"
              : "border-[#e2e6df] bg-white text-[#5f6c63]"
          }`}
        >
          <SlidersHorizontal size={15} />
          {extraFilters > 0 && (
            <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#285d42] px-1 text-[10px] text-white">
              {extraFilters}
            </span>
          )}
        </button>
      </div>

      {showFilters && (
        <div className="mt-2 grid grid-cols-2 gap-2 rounded-2xl bg-[#f7f9f5] p-3">
          <input
            type="search"
            className={`${inputClass} col-span-2 !mt-0`}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("Search note or UPI ref")}
            aria-label={t("Search")}
          />
          <label className="text-xs font-semibold text-[#5f6c63]">
            {t("From")}
            <input
              type="date"
              className={`${inputClass} !mt-1`}
              value={fromDate}
              onChange={(event) => setFromDate(event.target.value)}
            />
          </label>
          <label className="text-xs font-semibold text-[#5f6c63]">
            {t("To")}
            <input
              type="date"
              className={`${inputClass} !mt-1`}
              value={toDate}
              onChange={(event) => setToDate(event.target.value)}
            />
          </label>
          <label className="col-span-2 text-xs font-semibold text-[#5f6c63]">
            {t("Paid by")}
            <select
              className={`${inputClass} !mt-1`}
              value={methodFilter}
              onChange={(event) =>
                setMethodFilter(event.target.value as "all" | PaymentMethod)
              }
            >
              <option value="all">{t("Any method")}</option>
              <option value="cash">{t("Cash")}</option>
              <option value="upi">UPI</option>
              <option value="bank">{t("Bank")}</option>
              <option value="other">{t("Other")}</option>
            </select>
          </label>
          {extraFilters > 0 && (
            <button
              type="button"
              className="col-span-2 justify-self-start text-xs font-semibold text-[#285d42] underline underline-offset-4"
              onClick={() => {
                setSearch("");
                setFromDate("");
                setToDate("");
                setMethodFilter("all");
              }}
            >
              {t("Clear filters")}
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="mt-3">
          <FormError message={error} />
        </div>
      )}

      <div className="mt-3 overflow-hidden rounded-2xl border border-[#eceee9]">
        {loading ? (
          <SkeletonRows label={t("Loading history…")} />
        ) : filteredEntries.length === 0 ? (
          <div className="py-10 text-center">
            <BookOpen className="mx-auto text-[#8ca18d]" size={22} />
            <p className="mt-2 text-sm font-semibold text-[#37463a]">
              {entries.length === 0 ? t("Nothing here yet") : t("Nothing matches")}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[#f0f2ed]">
            {filteredEntries.map((entry) => {
              const running = balancesById.get(`${entry.kind}-${entry.id}`) ?? 0;
              const isSale = entry.kind === "sale";
              const isOpening = entry.kind === "opening";
              return (
                <li key={`${entry.kind}-${entry.id}`} className="flex gap-3 px-3.5 py-3">
                  <span
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                      isSale
                        ? "bg-amber-50 text-amber-700"
                        : isOpening
                          ? "bg-[#f8f1e7] text-[#8b6139]"
                          : "bg-emerald-50 text-emerald-700"
                    }`}
                  >
                    {isSale ? (
                      <ShoppingBag size={16} />
                    ) : isOpening ? (
                      <BookOpen size={16} />
                    ) : (
                      <Banknote size={16} />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="truncate text-sm font-semibold text-[#25372c]">
                        {isSale
                          ? entry.sale_unit === "bulk"
                            ? t("Sale · {items}", { items: `${entry.sale_quantity} ${t("kg")}` })
                            : t("Sale · {items}", { items: `${entry.sale_quantity} × ${entry.sale_unit}` })
                          : isOpening
                            ? t("Old balance")
                            : t("Paid · {method}", { method: paymentMethodLabel(entry.payment_method ?? "cash") })}
                      </p>
                      <p
                        className={`shrink-0 text-sm font-bold tabular-nums ${
                          isSale || isOpening ? "text-[#25372c]" : "text-[#285d42]"
                        }`}
                      >
                        {isSale || isOpening
                          ? formatMoney(entry.debit)
                          : `+${formatMoney(entry.credit)}`}
                      </p>
                    </div>
                    <div className="mt-0.5 flex items-start justify-between gap-2 text-xs">
                      <span className="min-w-0 text-[#5f6c63]">
                        {formatShortDate(entry.date)} · {entryTime(entry)}
                        {isSale && entry.credit > 0 && (
                          <span className="text-[#285d42]">
                            {" "}{t("· paid")} {formatMoney(entry.credit)}
                          </span>
                        )}
                        {entry.reference && (
                          <span className="block truncate">{t("Ref:")} {entry.reference}</span>
                        )}
                        {isSale && ledgerAdvanceNote(entry) && (
                          <span className="block text-sky-700">{ledgerAdvanceNote(entry)}</span>
                        )}
                        {entry.kind === "payment" && (
                          <DeleteButton
                            label={t("Delete payment")}
                            onClick={() => onDeletePayment(entry)}
                          />
                        )}
                      </span>
                      <span
                        className={`shrink-0 font-semibold ${
                          running > 0
                            ? "text-red-600"
                            : running < 0
                              ? "text-sky-600"
                              : "text-[#5f6c63]"
                        }`}
                      >
                        {formatSignedBalance(running)}
                      </span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {filteredEntries.length > 0 && (
          <div className="flex items-center justify-between gap-2 border-t border-[#eef0eb] bg-[#fafbf8] px-3.5 py-2.5 text-xs text-[#5f6c63]">
            <span>{t("{count} entries", { count: filteredEntries.length })}</span>
            <span>
              {t("Bills")} <strong className="text-[#37463a]">{formatMoney(totalDebit)}</strong>
              {" · "}{t("Paid")} <strong className="text-[#285d42]">{formatMoney(totalCredit)}</strong>
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
