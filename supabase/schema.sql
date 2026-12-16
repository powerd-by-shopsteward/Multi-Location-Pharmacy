-- ============================================================================
-- MEDISTORE MULTI-BRANCH PHARMACY ERP + POS (PHASE 1 + PHASE 2 SCHEMA READY)
-- Target: Supabase PostgreSQL 15+
-- Architecture:
--   * 1 Central Godown (GDN) + 3 Retail Shops (S1, S2, S3)
--   * Single GSTIN across all 4 locations; per-branch Drug Licences & Invoice Series
--   * Batch + Expiry + FEFO inventory + append-only stock_ledger
--   * Inter-Branch Transfers (Godown->Shop & Shop->Shop) with state machine
--   * POS Rate Overrides with Audit Logs + Schedule H / H1 / X Rx Compliance
--   * Pre-structured Phase 2 E-Commerce, Stock Reservations, Payments, Deliveries
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. LOCATIONS (1 CENTRAL GODOWN + 3 RETAIL SHOPS)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,                    -- 'GDN', 'S1', 'S2', 'S3'
  name TEXT NOT NULL,                           -- 'Central Godown', 'Shop 1 - Main', etc.
  location_type TEXT NOT NULL CHECK (location_type IN ('godown', 'shop')),
  address TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT '',
  pincode TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  drug_license_retail TEXT NOT NULL DEFAULT '', -- Form 20 / 21
  drug_license_wholesale TEXT NOT NULL DEFAULT '', -- Form 20B / 21B
  invoice_prefix TEXT NOT NULL,                 -- 'GDN', 'S1', 'S2', 'S3'
  is_pos_enabled BOOLEAN NOT NULL DEFAULT true,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 2. USER PROFILES & ROLE-BASED ACCESS CONTROL
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'godown_manager', 'branch_manager', 'cashier')),
  assigned_location_id UUID REFERENCES public.locations(id),
  can_override_rate BOOLEAN NOT NULL DEFAULT true,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.user_profiles(id),
  actor_name TEXT NOT NULL DEFAULT 'System',
  location_id UUID REFERENCES public.locations(id),
  action TEXT NOT NULL,                         -- 'pos_rate_override', 'stock_adjustment', 'transfer_transition', 'purchase_post'
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 3. BUSINESS SETTINGS (SINGLE GSTIN STRUCTURE)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.business_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  legal_name TEXT NOT NULL DEFAULT 'MediStore Pharmacy Pvt. Ltd.',
  trade_name TEXT NOT NULL DEFAULT 'MediStore Pharmacy',
  gstin TEXT NOT NULL DEFAULT '27AABCU9603R1ZM',
  state_code TEXT NOT NULL DEFAULT '27',
  state_name TEXT NOT NULL DEFAULT 'Maharashtra',
  pan TEXT NOT NULL DEFAULT 'AABCU9603R',
  upi_id TEXT NOT NULL DEFAULT 'medistore@upi',
  upi_payee_name TEXT NOT NULL DEFAULT 'MediStore Pharmacy',
  default_terms TEXT NOT NULL DEFAULT 'Goods once sold will not be taken back without original bill within 7 days. Cold chain & cut strips non-returnable.',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 4. ITEM MASTER & BATCHES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  gstin TEXT NOT NULL DEFAULT '',
  drug_license_no TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT 'Maharashtra',
  credit_days INTEGER NOT NULL DEFAULT 30,
  opening_balance NUMERIC(12,2) NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  phone TEXT UNIQUE NOT NULL,
  email TEXT DEFAULT '',
  gstin TEXT DEFAULT '',
  address TEXT DEFAULT '',
  pincode TEXT DEFAULT '',
  loyalty_points NUMERIC(10,2) NOT NULL DEFAULT 0,
  outstanding_balance NUMERIC(12,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku TEXT UNIQUE NOT NULL,
  barcode TEXT UNIQUE,
  name TEXT NOT NULL,
  generic_name TEXT NOT NULL DEFAULT '',
  manufacturer TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Tablets',
  hsn_code TEXT NOT NULL DEFAULT '30049099',
  gst_rate NUMERIC(5,2) NOT NULL DEFAULT 12.00 CHECK (gst_rate IN (0, 5, 12, 18, 28)),
  drug_schedule TEXT NOT NULL DEFAULT 'OTC' CHECK (drug_schedule IN ('OTC', 'H', 'H1', 'X')),
  storage_condition TEXT NOT NULL DEFAULT 'Ambient' CHECK (storage_condition IN ('Ambient', 'Cold Chain (2-8°C)', 'Cool & Dry', 'Narcotic Vault')),
  pack_unit TEXT NOT NULL DEFAULT 'Strip',
  loose_unit TEXT NOT NULL DEFAULT 'Tablet',
  units_per_pack INTEGER NOT NULL DEFAULT 10 CHECK (units_per_pack >= 1),
  allow_loose_sale BOOLEAN NOT NULL DEFAULT true,
  is_batch_tracked BOOLEAN NOT NULL DEFAULT true,
  reorder_level_godown INTEGER NOT NULL DEFAULT 50,
  reorder_level_shop INTEGER NOT NULL DEFAULT 10,
  is_ecommerce_listed BOOLEAN NOT NULL DEFAULT true, -- Phase 2 ready
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.item_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id UUID NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
  batch_no TEXT NOT NULL,
  expiry_date DATE,                             -- Nullable only when item.is_batch_tracked = false
  mrp NUMERIC(12,2) NOT NULL CHECK (mrp >= 0),
  purchase_rate NUMERIC(12,2) NOT NULL DEFAULT 0, -- PTR
  sale_rate NUMERIC(12,2) NOT NULL CHECK (sale_rate >= 0),
  supplier_id UUID REFERENCES public.suppliers(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (item_id, batch_no)
);

-- ----------------------------------------------------------------------------
-- 5. LOCATION STOCK, APPEND-ONLY LEDGER & RESERVATIONS (PHASE 2 READY)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.location_stock (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id UUID NOT NULL REFERENCES public.locations(id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES public.item_batches(id) ON DELETE CASCADE,
  qty_on_hand NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (qty_on_hand >= 0),
  qty_reserved NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (qty_reserved >= 0),
  qty_available NUMERIC(12,3) GENERATED ALWAYS AS (qty_on_hand - qty_reserved) STORED,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (location_id, batch_id)
);

CREATE TABLE IF NOT EXISTS public.stock_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id UUID NOT NULL REFERENCES public.locations(id),
  item_id UUID NOT NULL REFERENCES public.items(id),
  batch_id UUID NOT NULL REFERENCES public.item_batches(id),
  movement_type TEXT NOT NULL CHECK (movement_type IN (
    'purchase', 'purchase_return',
    'pos_sale', 'pos_return',
    'transfer_out', 'transfer_in',
    'adjustment_damage', 'adjustment_expiry', 'adjustment_company_return', 'adjustment_reconcile',
    'online_sale', 'online_return', 'opening_stock'
  )),
  qty_delta NUMERIC(12,3) NOT NULL,             -- + for inflow, - for outflow (in pack units)
  balance_after NUMERIC(12,3) NOT NULL,
  reference_type TEXT NOT NULL,
  reference_id TEXT NOT NULL,
  reference_no TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT 'System',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Phase 2 Stock Reservation table (prevents overselling between online & POS)
CREATE TABLE IF NOT EXISTS public.stock_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id UUID NOT NULL REFERENCES public.locations(id),
  item_id UUID NOT NULL REFERENCES public.items(id),
  batch_id UUID NOT NULL REFERENCES public.item_batches(id),
  qty_reserved NUMERIC(12,3) NOT NULL CHECK (qty_reserved > 0),
  source TEXT NOT NULL DEFAULT 'online_order' CHECK (source IN ('online_order', 'transfer_hold', 'pos_hold')),
  reference_id UUID,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'fulfilled', 'released', 'expired')),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '30 minutes'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 6. GODOWN PURCHASES & PURCHASE RETURNS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.purchase_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id UUID NOT NULL REFERENCES public.locations(id), -- Always Central Godown in Phase 1
  supplier_id UUID NOT NULL REFERENCES public.suppliers(id),
  grn_no TEXT UNIQUE NOT NULL,
  supplier_invoice_no TEXT NOT NULL,
  invoice_date DATE NOT NULL DEFAULT CURRENT_DATE,
  entry_type TEXT NOT NULL DEFAULT 'purchase' CHECK (entry_type IN ('purchase', 'purchase_return')),
  subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
  scheme_discount NUMERIC(12,2) NOT NULL DEFAULT 0,
  rate_diff_adjustment NUMERIC(12,2) NOT NULL DEFAULT 0,
  cgst_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  sgst_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  igst_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  round_off NUMERIC(8,2) NOT NULL DEFAULT 0,
  net_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL DEFAULT 'credit' CHECK (payment_status IN ('paid', 'partial', 'credit')),
  notes TEXT DEFAULT '',
  created_by TEXT NOT NULL DEFAULT 'Godown Manager',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.purchase_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_id UUID NOT NULL REFERENCES public.purchase_invoices(id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES public.items(id),
  batch_id UUID NOT NULL REFERENCES public.item_batches(id),
  batch_no TEXT NOT NULL,
  expiry_date DATE,
  billed_qty NUMERIC(12,3) NOT NULL,
  free_qty NUMERIC(12,3) NOT NULL DEFAULT 0,
  mrp NUMERIC(12,2) NOT NULL,
  ptr NUMERIC(12,2) NOT NULL,
  sale_rate NUMERIC(12,2) NOT NULL,
  discount_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  rate_diff NUMERIC(12,2) NOT NULL DEFAULT 0,
  gst_rate NUMERIC(5,2) NOT NULL,
  taxable_value NUMERIC(12,2) NOT NULL,
  gst_amount NUMERIC(12,2) NOT NULL,
  line_total NUMERIC(12,2) NOT NULL
);

-- ----------------------------------------------------------------------------
-- 7. INTER-BRANCH & GODOWN-TO-SHOP TRANSFERS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.stock_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_no TEXT UNIQUE NOT NULL,
  transfer_type TEXT NOT NULL CHECK (transfer_type IN ('godown_to_shop', 'shop_to_shop')),
  from_location_id UUID NOT NULL REFERENCES public.locations(id),
  to_location_id UUID NOT NULL REFERENCES public.locations(id),
  status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'approved', 'dispatched', 'received', 'cancelled')),
  requested_by TEXT NOT NULL DEFAULT '',
  approved_by TEXT DEFAULT '',
  dispatched_by TEXT DEFAULT '',
  received_by TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  discrepancy_notes TEXT DEFAULT '',
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_at TIMESTAMPTZ,
  dispatched_at TIMESTAMPTZ,
  received_at TIMESTAMPTZ,
  CHECK (from_location_id <> to_location_id)
);

CREATE TABLE IF NOT EXISTS public.stock_transfer_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_id UUID NOT NULL REFERENCES public.stock_transfers(id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES public.items(id),
  batch_id UUID NOT NULL REFERENCES public.item_batches(id),
  requested_qty NUMERIC(12,3) NOT NULL CHECK (requested_qty > 0),
  dispatched_qty NUMERIC(12,3) NOT NULL DEFAULT 0,
  received_qty NUMERIC(12,3) NOT NULL DEFAULT 0
);

-- ----------------------------------------------------------------------------
-- 8. STOCK ADJUSTMENTS (DAMAGE, EXPIRY, COMPANY RETURN, RECONCILE)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.stock_adjustments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  adjustment_no TEXT UNIQUE NOT NULL,
  location_id UUID NOT NULL REFERENCES public.locations(id),
  item_id UUID NOT NULL REFERENCES public.items(id),
  batch_id UUID NOT NULL REFERENCES public.item_batches(id),
  reason TEXT NOT NULL CHECK (reason IN ('damage', 'expiry', 'return_to_company', 'physical_count')),
  qty_delta NUMERIC(12,3) NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 9. POS INVOICE SEQUENCES, SALES INVOICES & CREDIT/DEBIT NOTES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.invoice_sequences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id UUID NOT NULL REFERENCES public.locations(id) ON DELETE CASCADE,
  doc_type TEXT NOT NULL CHECK (doc_type IN ('POS', 'RET', 'CN', 'DN', 'GRN', 'TRF', 'ADJ')),
  fiscal_year TEXT NOT NULL DEFAULT '26-27',
  prefix TEXT NOT NULL,
  last_number INTEGER NOT NULL DEFAULT 0,
  UNIQUE (location_id, doc_type, fiscal_year)
);

CREATE TABLE IF NOT EXISTS public.sales_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_no TEXT UNIQUE NOT NULL,
  location_id UUID NOT NULL REFERENCES public.locations(id),
  customer_id UUID REFERENCES public.customers(id),
  customer_name TEXT NOT NULL DEFAULT 'Walk-in Customer',
  customer_phone TEXT DEFAULT '',
  doc_type TEXT NOT NULL DEFAULT 'sale' CHECK (doc_type IN ('sale', 'return', 'exchange', 'credit_note', 'debit_note')),
  original_invoice_id UUID REFERENCES public.sales_invoices(id),
  invoice_date TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- GST & Totals (Intra-state Single GSTIN: CGST + SGST)
  subtotal_mrp NUMERIC(12,2) NOT NULL DEFAULT 0,
  discount_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  taxable_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  cgst_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  sgst_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  round_off NUMERIC(8,2) NOT NULL DEFAULT 0,
  grand_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  -- Payment & Compliance
  payment_mode TEXT NOT NULL DEFAULT 'cash' CHECK (payment_mode IN ('cash', 'upi', 'card', 'credit', 'split')),
  cash_paid NUMERIC(12,2) NOT NULL DEFAULT 0,
  upi_paid NUMERIC(12,2) NOT NULL DEFAULT 0,
  card_paid NUMERIC(12,2) NOT NULL DEFAULT 0,
  has_rate_override BOOLEAN NOT NULL DEFAULT false,
  has_schedule_h_h1 BOOLEAN NOT NULL DEFAULT false,
  doctor_name TEXT DEFAULT '',
  doctor_reg_no TEXT DEFAULT '',
  prescription_no TEXT DEFAULT '',
  patient_address TEXT DEFAULT '',
  cashier_name TEXT NOT NULL DEFAULT 'Counter Staff',
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sales_invoice_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES public.sales_invoices(id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES public.items(id),
  batch_id UUID NOT NULL REFERENCES public.item_batches(id),
  batch_no TEXT NOT NULL,
  expiry_date DATE,
  hsn_code TEXT NOT NULL,
  drug_schedule TEXT NOT NULL DEFAULT 'OTC',
  qty_packs NUMERIC(12,3) NOT NULL,              -- Fractional if loose sold (e.g. 0.4 strip)
  sold_in_loose BOOLEAN NOT NULL DEFAULT false,
  loose_units_qty INTEGER NOT NULL DEFAULT 0,
  mrp NUMERIC(12,2) NOT NULL,
  base_sale_rate NUMERIC(12,2) NOT NULL,
  final_sale_rate NUMERIC(12,2) NOT NULL,        -- Overridden rate if modified at POS
  discount_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  is_rate_overridden BOOLEAN NOT NULL DEFAULT false,
  override_reason TEXT DEFAULT '',
  gst_rate NUMERIC(5,2) NOT NULL,
  taxable_value NUMERIC(12,2) NOT NULL,
  cgst_amount NUMERIC(12,2) NOT NULL,
  sgst_amount NUMERIC(12,2) NOT NULL,
  line_total NUMERIC(12,2) NOT NULL
);

-- ----------------------------------------------------------------------------
-- 10. PHASE 2 PRE-STRUCTURED E-COMMERCE, PAYMENT & DELIVERY TABLES
-- (Inactive in Phase 1 UI; schema deployed so Phase 2 requires zero breaking rewrite)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.online_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_no TEXT UNIQUE NOT NULL,
  customer_id UUID REFERENCES public.customers(id),
  fulfilling_location_id UUID REFERENCES public.locations(id),
  order_status TEXT NOT NULL DEFAULT 'placed' CHECK (order_status IN (
    'placed', 'rx_review', 'confirmed', 'packed', 'out_for_delivery', 'delivered', 'cancelled'
  )),
  prescription_url TEXT DEFAULT '',
  delivery_address TEXT NOT NULL DEFAULT '',
  delivery_pincode TEXT NOT NULL DEFAULT '',
  subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
  delivery_fee NUMERIC(10,2) NOT NULL DEFAULT 0,
  grand_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'paid', 'failed', 'refunded')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.online_order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.online_orders(id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES public.items(id),
  allocated_batch_id UUID REFERENCES public.item_batches(id),
  qty_packs NUMERIC(12,3) NOT NULL,
  unit_price NUMERIC(12,2) NOT NULL,
  gst_rate NUMERIC(5,2) NOT NULL,
  line_total NUMERIC(12,2) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sales_invoice_id UUID REFERENCES public.sales_invoices(id),
  online_order_id UUID REFERENCES public.online_orders(id),
  gateway TEXT NOT NULL DEFAULT 'pos_counter', -- 'pos_counter', 'razorpay', 'upi_qr'
  gateway_txn_id TEXT DEFAULT '',
  amount NUMERIC(12,2) NOT NULL,
  status TEXT NOT NULL DEFAULT 'captured' CHECK (status IN ('pending', 'captured', 'failed', 'refunded')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  online_order_id UUID NOT NULL REFERENCES public.online_orders(id) ON DELETE CASCADE,
  rider_name TEXT DEFAULT '',
  rider_phone TEXT DEFAULT '',
  tracking_status TEXT NOT NULL DEFAULT 'assigned' CHECK (tracking_status IN ('assigned', 'picked_up', 'in_transit', 'delivered', 'failed')),
  otp_verified BOOLEAN NOT NULL DEFAULT false,
  dispatched_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ
);

-- ----------------------------------------------------------------------------
-- 11. PERFORMANCE INDEXES
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_items_barcode ON public.items(barcode);
CREATE INDEX IF NOT EXISTS idx_items_name ON public.items(name);
CREATE INDEX IF NOT EXISTS idx_batches_expiry ON public.item_batches(expiry_date);
CREATE INDEX IF NOT EXISTS idx_location_stock_loc_item ON public.location_stock(location_id, item_id);
CREATE INDEX IF NOT EXISTS idx_stock_ledger_item_time ON public.stock_ledger(item_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sales_invoices_loc_date ON public.sales_invoices(location_id, invoice_date DESC);
CREATE INDEX IF NOT EXISTS idx_transfers_status ON public.stock_transfers(status);

-- ----------------------------------------------------------------------------
-- 12. ATOMIC RPC FUNCTIONS
-- ----------------------------------------------------------------------------

-- Atomic Invoice Number Sequence Generator
CREATE OR REPLACE FUNCTION public.next_invoice_number(
  p_location_id UUID,
  p_doc_type TEXT,
  p_fiscal_year TEXT DEFAULT '26-27'
) RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_prefix TEXT;
  v_next INTEGER;
BEGIN
  UPDATE public.invoice_sequences
  SET last_number = last_number + 1
  WHERE location_id = p_location_id
    AND doc_type = p_doc_type
    AND fiscal_year = p_fiscal_year
  RETURNING prefix, last_number INTO v_prefix, v_next;

  IF NOT FOUND THEN
    SELECT invoice_prefix INTO v_prefix FROM public.locations WHERE id = p_location_id;
    v_prefix := COALESCE(v_prefix, 'BR') || '/' || p_doc_type || '/' || p_fiscal_year || '/';
    INSERT INTO public.invoice_sequences (location_id, doc_type, fiscal_year, prefix, last_number)
    VALUES (p_location_id, p_doc_type, p_fiscal_year, v_prefix, 1)
    RETURNING last_number INTO v_next;
  END IF;

  RETURN v_prefix || LPAD(v_next::TEXT, 5, '0');
END;
$$;

-- Real-time Cross-Shop Availability Query
CREATE OR REPLACE FUNCTION public.get_cross_location_stock(p_item_id UUID)
RETURNS TABLE (
  location_id UUID,
  location_code TEXT,
  location_name TEXT,
  location_type TEXT,
  batch_id UUID,
  batch_no TEXT,
  expiry_date DATE,
  mrp NUMERIC,
  sale_rate NUMERIC,
  qty_available NUMERIC
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    l.id,
    l.code,
    l.name,
    l.location_type,
    b.id,
    b.batch_no,
    b.expiry_date,
    b.mrp,
    b.sale_rate,
    ls.qty_available
  FROM public.location_stock ls
  JOIN public.locations l ON l.id = ls.location_id
  JOIN public.item_batches b ON b.id = ls.batch_id
  WHERE ls.item_id = p_item_id
    AND ls.qty_available > 0
  ORDER BY l.location_type ASC, l.code ASC, b.expiry_date ASC NULLS LAST;
$$;

-- Atomic POS Sale Creation (Validates Stock, Deducts FEFO/Selected Batch, Logs Overrides & Ledger)
CREATE OR REPLACE FUNCTION public.create_pos_invoice(p_payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_location_id UUID := (p_payload->>'location_id')::UUID;
  v_doc_type TEXT := COALESCE(p_payload->>'doc_type', 'sale');
  v_seq_type TEXT := CASE WHEN v_doc_type IN ('return', 'credit_note') THEN 'RET' ELSE 'POS' END;
  v_invoice_no TEXT;
  v_invoice_id UUID;
  v_item JSONB;
  v_qty NUMERIC(12,3);
  v_curr_avail NUMERIC(12,3);
  v_new_bal NUMERIC(12,3);
BEGIN
  v_invoice_no := public.next_invoice_number(v_location_id, v_seq_type);

  INSERT INTO public.sales_invoices (
    invoice_no, location_id, customer_name, customer_phone, doc_type,
    subtotal_mrp, discount_total, taxable_total, cgst_total, sgst_total, round_off, grand_total,
    payment_mode, cash_paid, upi_paid, card_paid,
    has_rate_override, has_schedule_h_h1, doctor_name, doctor_reg_no, prescription_no, patient_address,
    cashier_name, notes
  )
  VALUES (
    v_invoice_no,
    v_location_id,
    COALESCE(p_payload->>'customer_name', 'Walk-in Customer'),
    COALESCE(p_payload->>'customer_phone', ''),
    v_doc_type,
    (p_payload->>'subtotal_mrp')::NUMERIC,
    (p_payload->>'discount_total')::NUMERIC,
    (p_payload->>'taxable_total')::NUMERIC,
    (p_payload->>'cgst_total')::NUMERIC,
    (p_payload->>'sgst_total')::NUMERIC,
    COALESCE((p_payload->>'round_off')::NUMERIC, 0),
    (p_payload->>'grand_total')::NUMERIC,
    COALESCE(p_payload->>'payment_mode', 'cash'),
    COALESCE((p_payload->>'cash_paid')::NUMERIC, 0),
    COALESCE((p_payload->>'upi_paid')::NUMERIC, 0),
    COALESCE((p_payload->>'card_paid')::NUMERIC, 0),
    COALESCE((p_payload->>'has_rate_override')::BOOLEAN, false),
    COALESCE((p_payload->>'has_schedule_h_h1')::BOOLEAN, false),
    COALESCE(p_payload->>'doctor_name', ''),
    COALESCE(p_payload->>'doctor_reg_no', ''),
    COALESCE(p_payload->>'prescription_no', ''),
    COALESCE(p_payload->>'patient_address', ''),
    COALESCE(p_payload->>'cashier_name', 'Counter Staff'),
    COALESCE(p_payload->>'notes', '')
  )
  RETURNING id INTO v_invoice_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_payload->'items')
  LOOP
    v_qty := (v_item->>'qty_packs')::NUMERIC;

    IF v_doc_type IN ('sale', 'debit_note') THEN
      SELECT qty_available INTO v_curr_avail
      FROM public.location_stock
      WHERE location_id = v_location_id AND batch_id = (v_item->>'batch_id')::UUID
      FOR UPDATE;

      IF COALESCE(v_curr_avail, 0) < v_qty THEN
        RAISE EXCEPTION 'Insufficient available stock for batch %', (v_item->>'batch_no');
      END IF;

      UPDATE public.location_stock
      SET qty_on_hand = qty_on_hand - v_qty, updated_at = now()
      WHERE location_id = v_location_id AND batch_id = (v_item->>'batch_id')::UUID
      RETURNING qty_on_hand INTO v_new_bal;
    ELSE
      INSERT INTO public.location_stock (location_id, item_id, batch_id, qty_on_hand)
      VALUES (v_location_id, (v_item->>'item_id')::UUID, (v_item->>'batch_id')::UUID, v_qty)
      ON CONFLICT (location_id, batch_id)
      DO UPDATE SET qty_on_hand = public.location_stock.qty_on_hand + EXCLUDED.qty_on_hand, updated_at = now()
      RETURNING qty_on_hand INTO v_new_bal;
    END IF;

    INSERT INTO public.sales_invoice_items (
      invoice_id, item_id, batch_id, batch_no, expiry_date, hsn_code, drug_schedule,
      qty_packs, sold_in_loose, loose_units_qty, mrp, base_sale_rate, final_sale_rate,
      discount_pct, is_rate_overridden, override_reason, gst_rate, taxable_value, cgst_amount, sgst_amount, line_total
    )
    VALUES (
      v_invoice_id,
      (v_item->>'item_id')::UUID,
      (v_item->>'batch_id')::UUID,
      v_item->>'batch_no',
      NULLIF(v_item->>'expiry_date', '')::DATE,
      v_item->>'hsn_code',
      COALESCE(v_item->>'drug_schedule', 'OTC'),
      v_qty,
      COALESCE((v_item->>'sold_in_loose')::BOOLEAN, false),
      COALESCE((v_item->>'loose_units_qty')::INTEGER, 0),
      (v_item->>'mrp')::NUMERIC,
      (v_item->>'base_sale_rate')::NUMERIC,
      (v_item->>'final_sale_rate')::NUMERIC,
      COALESCE((v_item->>'discount_pct')::NUMERIC, 0),
      COALESCE((v_item->>'is_rate_overridden')::BOOLEAN, false),
      COALESCE(v_item->>'override_reason', ''),
      (v_item->>'gst_rate')::NUMERIC,
      (v_item->>'taxable_value')::NUMERIC,
      (v_item->>'cgst_amount')::NUMERIC,
      (v_item->>'sgst_amount')::NUMERIC,
      (v_item->>'line_total')::NUMERIC
    );

    INSERT INTO public.stock_ledger (
      location_id, item_id, batch_id, movement_type, qty_delta, balance_after,
      reference_type, reference_id, reference_no, created_by
    )
    VALUES (
      v_location_id,
      (v_item->>'item_id')::UUID,
      (v_item->>'batch_id')::UUID,
      CASE WHEN v_doc_type IN ('return', 'credit_note') THEN 'pos_return' ELSE 'pos_sale' END,
      CASE WHEN v_doc_type IN ('return', 'credit_note') THEN v_qty ELSE -v_qty END,
      v_new_bal,
      'sales_invoice',
      v_invoice_id::TEXT,
      v_invoice_no,
      COALESCE(p_payload->>'cashier_name', 'Counter Staff')
    );

    IF COALESCE((v_item->>'is_rate_overridden')::BOOLEAN, false) THEN
      INSERT INTO public.audit_logs (actor_name, location_id, action, entity_type, entity_id, details)
      VALUES (
        COALESCE(p_payload->>'cashier_name', 'Counter Staff'),
        v_location_id,
        'pos_rate_override',
        'sales_invoice',
        v_invoice_no,
        jsonb_build_object(
          'item_id', v_item->>'item_id',
          'batch_no', v_item->>'batch_no',
          'base_rate', (v_item->>'base_sale_rate')::NUMERIC,
          'final_rate', (v_item->>'final_sale_rate')::NUMERIC,
          'reason', COALESCE(v_item->>'override_reason', 'Counter discount override')
        )
      );
    END IF;
  END LOOP;

  RETURN jsonb_build_object('invoice_id', v_invoice_id, 'invoice_no', v_invoice_no);
END;
$$;

-- Atomic Stock Transfer State Machine
CREATE OR REPLACE FUNCTION public.transition_stock_transfer(
  p_transfer_id UUID,
  p_next_status TEXT,
  p_actor TEXT DEFAULT 'Manager',
  p_received_items JSONB DEFAULT NULL,
  p_discrepancy_notes TEXT DEFAULT ''
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_trf public.stock_transfers%ROWTYPE;
  v_line public.stock_transfer_items%ROWTYPE;
  v_avail NUMERIC(12,3);
  v_bal NUMERIC(12,3);
  v_rec_qty NUMERIC(12,3);
  v_rec_entry JSONB;
BEGIN
  SELECT * INTO v_trf FROM public.stock_transfers WHERE id = p_transfer_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found'; END IF;

  IF p_next_status = 'approved' AND v_trf.status = 'requested' THEN
    UPDATE public.stock_transfers
    SET status = 'approved', approved_by = p_actor, approved_at = now()
    WHERE id = p_transfer_id;

  ELSIF p_next_status = 'dispatched' AND v_trf.status IN ('requested', 'approved') THEN
    FOR v_line IN SELECT * FROM public.stock_transfer_items WHERE transfer_id = p_transfer_id LOOP
      SELECT qty_available INTO v_avail FROM public.location_stock
      WHERE location_id = v_trf.from_location_id AND batch_id = v_line.batch_id FOR UPDATE;

      IF COALESCE(v_avail, 0) < v_line.requested_qty THEN
        RAISE EXCEPTION 'Insufficient source stock for batch %', v_line.batch_id;
      END IF;

      UPDATE public.location_stock
      SET qty_on_hand = qty_on_hand - v_line.requested_qty, updated_at = now()
      WHERE location_id = v_trf.from_location_id AND batch_id = v_line.batch_id
      RETURNING qty_on_hand INTO v_bal;

      UPDATE public.stock_transfer_items
      SET dispatched_qty = v_line.requested_qty
      WHERE id = v_line.id;

      INSERT INTO public.stock_ledger (
        location_id, item_id, batch_id, movement_type, qty_delta, balance_after,
        reference_type, reference_id, reference_no, created_by
      ) VALUES (
        v_trf.from_location_id, v_line.item_id, v_line.batch_id, 'transfer_out',
        -v_line.requested_qty, v_bal, 'stock_transfer', v_trf.id::TEXT, v_trf.transfer_no, p_actor
      );
    END LOOP;

    UPDATE public.stock_transfers
    SET status = 'dispatched', dispatched_by = p_actor, dispatched_at = now()
    WHERE id = p_transfer_id;

  ELSIF p_next_status = 'received' AND v_trf.status = 'dispatched' THEN
    FOR v_line IN SELECT * FROM public.stock_transfer_items WHERE transfer_id = p_transfer_id LOOP
      v_rec_qty := v_line.dispatched_qty;
      IF p_received_items IS NOT NULL THEN
        FOR v_rec_entry IN SELECT * FROM jsonb_array_elements(p_received_items) LOOP
          IF (v_rec_entry->>'id')::UUID = v_line.id THEN
            v_rec_qty := (v_rec_entry->>'received_qty')::NUMERIC;
          END IF;
        END LOOP;
      END IF;

      INSERT INTO public.location_stock (location_id, item_id, batch_id, qty_on_hand)
      VALUES (v_trf.to_location_id, v_line.item_id, v_line.batch_id, v_rec_qty)
      ON CONFLICT (location_id, batch_id)
      DO UPDATE SET qty_on_hand = public.location_stock.qty_on_hand + EXCLUDED.qty_on_hand, updated_at = now()
      RETURNING qty_on_hand INTO v_bal;

      UPDATE public.stock_transfer_items SET received_qty = v_rec_qty WHERE id = v_line.id;

      INSERT INTO public.stock_ledger (
        location_id, item_id, batch_id, movement_type, qty_delta, balance_after,
        reference_type, reference_id, reference_no, notes, created_by
      ) VALUES (
        v_trf.to_location_id, v_line.item_id, v_line.batch_id, 'transfer_in',
        v_rec_qty, v_bal, 'stock_transfer', v_trf.id::TEXT, v_trf.transfer_no, p_discrepancy_notes, p_actor
      );
    END LOOP;

    UPDATE public.stock_transfers
    SET status = 'received', received_by = p_actor, received_at = now(), discrepancy_notes = p_discrepancy_notes
    WHERE id = p_transfer_id;
  ELSE
    UPDATE public.stock_transfers SET status = p_next_status WHERE id = p_transfer_id;
  END IF;

  RETURN jsonb_build_object('transfer_id', p_transfer_id, 'status', p_next_status);
END;
$$;

-- ----------------------------------------------------------------------------
-- 13. ROW-LEVEL SECURITY (RLS) POLICIES
-- ----------------------------------------------------------------------------
ALTER TABLE public.locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.item_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.location_stock ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_transfer_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Authenticated staff read/write policies (scoped by active session; refine per branch in production)
CREATE POLICY "Authenticated read all locations" ON public.locations FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated read items" ON public.items FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated access batches" ON public.item_batches FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated access stock" ON public.location_stock FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated read ledger" ON public.stock_ledger FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated access transfers" ON public.stock_transfers FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated access transfer items" ON public.stock_transfer_items FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated access purchases" ON public.purchase_invoices FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated access purchase items" ON public.purchase_items FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated access sales" ON public.sales_invoices FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated access sales items" ON public.sales_invoice_items FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated access settings" ON public.business_settings FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated access audit" ON public.audit_logs FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Users read own profile" ON public.user_profiles FOR SELECT TO authenticated USING (auth.uid() = id);

-- ----------------------------------------------------------------------------
-- 14. INITIAL SEED DATA (1 CENTRAL GODOWN + 3 SHOPS + SINGLE GSTIN)
-- ----------------------------------------------------------------------------
INSERT INTO public.business_settings (id, legal_name, trade_name, gstin, state_code, state_name, upi_id)
VALUES (1, 'MediStore Pharmacy Pvt. Ltd.', 'MediStore Pharmacy', '27AABCU9603R1ZM', '27', 'Maharashtra', 'medistore@upi')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.locations (code, name, location_type, address, city, state, pincode, phone, drug_license_retail, drug_license_wholesale, invoice_prefix, is_pos_enabled)
VALUES
  ('GDN', 'Central Godown (Hub)', 'godown', 'Plot 14, MIDC Pharma Logistics Park', 'Pune', 'Maharashtra', '411019', '+91 98201 11000', '', 'MH-PZ4-20B-10294 / 21B-10295', 'GDN', false),
  ('S1',  'Shop 1 — MG Road Main', 'shop', '12, Emerald Arcade, MG Road', 'Pune', 'Maharashtra', '411001', '+91 98201 11001', 'MH-PZ4-20-44120 / 21-44121', '', 'S1', true),
  ('S2',  'Shop 2 — Kothrud Clinic', 'shop', 'Shop 4, Paud Road, Near City Hospital', 'Pune', 'Maharashtra', '411038', '+91 98201 11002', 'MH-PZ4-20-44882 / 21-44883', '', 'S2', true),
  ('S3',  'Shop 3 — Wakad Plaza', 'shop', 'G-08, Orion Square, Wakad', 'Pune', 'Maharashtra', '411057', '+91 98201 11003', 'MH-PZ4-20-45310 / 21-45311', '', 'S3', true)
ON CONFLICT (code) DO NOTHING;
