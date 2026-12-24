export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      customers: {
        Row: {
          id: string;
          name: string;
          phone: string | null;
          address: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          phone?: string | null;
          address?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          phone?: string | null;
          address?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      sales: {
        Row: {
          id: string;
          customer_id: string;
          sale_date: string;
          quantity_kg: number;
          unit_price: number;
          total_amount: number;
          amount_paid: number;
          overpaid_amount: number;
          credit_applied: number;
          balance: number;
          notes: string | null;
          sale_unit: "500g" | "1kg" | "bulk";
          sale_quantity: number;
          rate_per_unit: number;
          discount_amount: number;
          payment_method: "cash" | "upi";
          status: "completed" | "cancelled";
          cancelled_at: string | null;
          cancel_reason: string | null;
          created_at: string;
          bill_id: string | null;
          bill_line: number;
        };
        Insert: {
          id?: string;
          customer_id: string;
          sale_date?: string;
          quantity_kg: number;
          unit_price: number;
          total_amount: number;
          amount_paid: number;
          overpaid_amount?: number;
          credit_applied?: number;
          balance: number;
          notes?: string | null;
          sale_unit?: "500g" | "1kg" | "bulk";
          sale_quantity?: number;
          rate_per_unit?: number;
          discount_amount?: number;
          payment_method?: "cash" | "upi";
          status?: "completed" | "cancelled";
          cancelled_at?: string | null;
          cancel_reason?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          customer_id?: string;
          sale_date?: string;
          quantity_kg?: number;
          unit_price?: number;
          total_amount?: number;
          amount_paid?: number;
          overpaid_amount?: number;
          credit_applied?: number;
          balance?: number;
          notes?: string | null;
          sale_unit?: "500g" | "1kg" | "bulk";
          sale_quantity?: number;
          rate_per_unit?: number;
          discount_amount?: number;
          payment_method?: "cash" | "upi";
          status?: "completed" | "cancelled";
          cancelled_at?: string | null;
          cancel_reason?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      payments: {
        Row: {
          id: string;
          customer_id: string;
          payment_date: string;
          amount: number;
          notes: string | null;
          payment_method: "cash" | "upi" | "bank" | "other";
          reference: string | null;
          paid_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          customer_id: string;
          payment_date?: string;
          amount: number;
          notes?: string | null;
          payment_method?: "cash" | "upi" | "bank" | "other";
          reference?: string | null;
          paid_at?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          customer_id?: string;
          payment_date?: string;
          amount?: number;
          notes?: string | null;
          payment_method?: "cash" | "upi" | "bank" | "other";
          reference?: string | null;
          paid_at?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      customer_opening_balances: {
        Row: {
          id: string;
          customer_id: string;
          amount: number;
          effective_date: string;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          customer_id: string;
          amount: number;
          effective_date?: string;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          customer_id?: string;
          amount?: number;
          effective_date?: string;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      stock_entries: {
        Row: {
          id: string;
          stock_unit: "500g" | "1kg" | "bulk";
          quantity: number;
          added_on: string;
          note: string | null;
          cost_per_unit: number | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          stock_unit: "500g" | "1kg" | "bulk";
          quantity: number;
          added_on?: string;
          note?: string | null;
          cost_per_unit?: number | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          stock_unit?: "500g" | "1kg" | "bulk";
          quantity?: number;
          added_on?: string;
          note?: string | null;
          cost_per_unit?: number | null;
          created_at?: string;
        };
        Relationships: [];
      };
      expenses: {
        Row: {
          id: string;
          spent_on: string;
          category: string;
          amount: number;
          payment_method: "cash" | "upi" | "bank" | "other";
          note: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          spent_on: string;
          category: string;
          amount: number;
          payment_method: "cash" | "upi" | "bank" | "other";
          note?: string | null;
          created_at?: string;
        };
        Update: Record<string, never>;
        Relationships: [];
      };
      shop_settings: {
        Row: { id: boolean; upi_id: string; upi_name: string };
        Insert: { id?: boolean; upi_id: string; upi_name: string };
        Update: { id?: boolean; upi_id?: string; upi_name?: string };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      fetch_customers_with_balances: {
        Args: Record<string, never>;
        Returns: {
          id: string;
          name: string;
          phone: string | null;
          address: string | null;
          created_at: string;
          pending_balance: number;
          advance_balance: number;
          opening_balance: number;
        }[];
      };
      add_sale: {
        Args: {
          p_customer_id: string;
          p_sale_unit: "500g" | "1kg" | "bulk";
          p_quantity: number;
          p_rate_per_unit: number;
          p_amount_paid?: number;
          p_sale_date?: string;
          p_notes?: string | null;
          p_discount?: number;
          p_payment_method?: "cash" | "upi";
        };
        Returns: {
          id: string;
          total_amount: number;
          amount_paid: number;
          balance: number;
        }[];
      };
      add_sale_once: {
        Args: {
          p_id: string;
          p_customer_id: string;
          p_sale_unit: "500g" | "1kg" | "bulk";
          p_quantity: number;
          p_rate_per_unit: number;
          p_amount_paid?: number;
          p_sale_date?: string;
          p_notes?: string | null;
          p_discount?: number;
          p_payment_method?: "cash" | "upi";
        };
        Returns: {
          id: string;
          total_amount: number;
          amount_paid: number;
          balance: number;
        }[];
      };
      update_sale: {
        Args: {
          p_sale_id: string;
          p_sale_unit: "500g" | "1kg" | "bulk";
          p_quantity: number;
          p_rate_per_unit: number;
          p_amount_paid?: number;
          p_discount?: number;
          p_payment_method?: "cash" | "upi";
          p_sale_date?: string;
          p_notes?: string | null;
        };
        Returns: {
          id: string;
          total_amount: number;
          amount_paid: number;
          balance: number;
        }[];
      };
      cancel_sale: {
        Args: {
          p_sale_id: string;
          p_reason?: string | null;
          p_cash_action?: "refunded" | "keep" | null;
        };
        Returns: undefined;
      };
      delete_customer: {
        Args: { p_customer_id: string };
        Returns: undefined;
      };
      delete_payment: {
        Args: { p_payment_id: string };
        Returns: undefined;
      };
      fetch_dashboard_summary: {
        Args: Record<string, never>;
        Returns: {
          customers: {
            id: string;
            name: string;
            phone: string | null;
            address: string | null;
            created_at: string;
            total_billed: number;
            total_paid: number;
            pending_balance: number;
            advance_balance: number;
            opening_balance: number;
            advance_adjustments: number;
            last_payment_date: string | null;
          }[];
          daily_totals: Record<string, { sales: number; collection: number }>;
        };
      };
      add_bill_once: {
        Args: {
          p_id: string;
          p_customer_id: string;
          p_items: Json;
          p_amount_paid?: number;
          p_sale_date?: string;
          p_notes?: string | null;
          p_discount?: number;
          p_payment_method?: "cash" | "upi";
        };
        Returns: string;
      };
      cancel_bill: {
        Args: {
          p_bill_id: string;
          p_reason?: string | null;
          p_cash_action?: "refunded" | "keep" | null;
        };
        Returns: undefined;
      };
      set_buying_price: {
        Args: { p_stock_unit: "500g" | "1kg" | "bulk"; p_cost: number };
        Returns: undefined;
      };
      fetch_profit: {
        Args: { p_from: string; p_to: string };
        Returns: {
          sales: number;
          goods_cost: number;
          expenses: number;
          stock_paid: number;
          missing_price: ("500g" | "1kg" | "bulk")[];
        };
      };
      fetch_day_closing: {
        Args: { p_date: string; p_timezone?: string };
        Returns: {
          bill_count: number;
          bill_total: number;
          methods: Partial<
            Record<
              "cash" | "upi" | "bank" | "other",
              { came_in: number; went_out: number; spent: number }
            >
          >;
        };
      };
      fetch_stock_sold: {
        Args: Record<string, never>;
        Returns: {
          sale_unit: "500g" | "1kg" | "bulk";
          sale_date: string;
          sale_quantity: number;
        }[];
      };
      fetch_dashboard_stats: {
        Args: { p_sale_date: string };
        Returns: {
          todays_sale: number;
          todays_cash_collected: number;
        }[];
      };
      record_old_due_payment: {
        Args: {
          p_customer_id: string;
          p_amount: number;
          p_payment_date?: string;
          p_notes?: string | null;
        };
        Returns: string;
      };
      record_customer_payment: {
        Args: {
          p_customer_id: string;
          p_amount: number;
          p_payment_date?: string;
          p_notes?: string | null;
          p_payment_method?: "cash" | "upi" | "bank" | "other";
          p_reference?: string | null;
          p_paid_at?: string;
          p_id?: string;
        };
        Returns: string;
      };
      set_customer_opening_balance: {
        Args: {
          p_customer_id: string;
          p_amount: number;
          p_effective_date?: string;
          p_notes?: string | null;
        };
        Returns: string;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
