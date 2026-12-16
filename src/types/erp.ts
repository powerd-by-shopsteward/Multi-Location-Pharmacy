export type LocationType = 'godown' | 'shop';
export type LocationCode = 'GDN' | 'S1' | 'S2' | 'S3' | (string & {});
export type UserRole = 'admin' | 'godown_manager' | 'branch_manager' | 'cashier';
export type DrugSchedule = 'OTC' | 'H' | 'H1' | 'X';
export type StorageCondition = 'Ambient' | 'Cold Chain (2-8°C)' | 'Cool & Dry' | 'Narcotic Vault';
export type GstRate = 0 | 5 | 12 | 18 | 28;

export type TransferType = 'godown_to_shop' | 'shop_to_shop';
export type TransferStatus = 'requested' | 'approved' | 'dispatched' | 'received' | 'cancelled';
export type AdjustmentReason = 'damage' | 'expiry' | 'return_to_company' | 'physical_count';
export type SalesDocType = 'sale' | 'return' | 'exchange' | 'credit_note' | 'debit_note';
export type PaymentMode = 'cash' | 'upi' | 'card' | 'credit' | 'split';

export interface Location {
  id: string;
  code: LocationCode;
  name: string;
  location_type: LocationType;
  address: string;
  city: string;
  state: string;
  pincode: string;
  phone: string;
  email?: string;
  manager_name?: string;
  pharmacist_name?: string;
  pharmacist_reg_no?: string;
  drug_license_retail: string;
  drug_license_wholesale: string;
  fssai_no?: string;
  invoice_prefix: string;
  is_pos_enabled: boolean;
  is_active: boolean;
  // Branch & POS operational preferences
  opening_hours?: string;
  default_print_format?: '80mm' | 'a4' | 'ask';
  default_payment_mode?: 'cash' | 'upi' | 'card';
  max_discount_pct?: number;
  allow_rate_override?: boolean;
  allow_loose_sale_default?: boolean;
  upi_id_override?: string;
  receipt_footer_note?: string;
  // Central Godown & warehouse operational controls
  near_expiry_days?: number;
  low_stock_alert_qty?: number;
  default_credit_days?: number;
  default_markup_pct?: number;
  cold_chain_temp_range?: string;
  auto_approve_transfers?: boolean;
  require_batch_expiry_on_grn?: boolean;
}

export interface BusinessSettings {
  legal_name: string;
  trade_name: string;
  gstin: string;
  state_code: string;
  state_name: string;
  pan: string;
  upi_id: string;
  upi_payee_name: string;
  default_terms: string;
  fiscal_year: string;
  logo_data_url?: string;
}

export interface Supplier {
  id: string;
  name: string;
  gstin: string;
  drug_license_no: string;
  phone: string;
  email: string;
  address: string;
  state: string;
  credit_days: number;
  opening_balance: number;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string;
  gstin: string;
  address: string;
  pincode: string;
  loyalty_points: number;
  outstanding_balance: number;
  notes?: string;
  last_reminded_at?: string;
}

export interface Item {
  id: string;
  sku: string;
  barcode: string;
  name: string;
  generic_name: string;
  manufacturer: string;
  category: string;
  hsn_code: string;
  gst_rate: GstRate;
  drug_schedule: DrugSchedule;
  storage_condition: StorageCondition;
  pack_unit: string;
  loose_unit: string;
  units_per_pack: number;
  allow_loose_sale: boolean;
  is_batch_tracked: boolean;
  reorder_level_godown: number;
  reorder_level_shop: number;
  is_ecommerce_listed: boolean;
}

export interface ItemBatch {
  id: string;
  item_id: string;
  batch_no: string;
  expiry_date: string | null; // YYYY-MM-DD
  mrp: number;
  purchase_rate: number; // PTR
  sale_rate: number;
  supplier_id?: string;
}

export interface LocationStock {
  id: string;
  location_id: string;
  item_id: string;
  batch_id: string;
  qty_on_hand: number;
  qty_reserved: number;
  qty_available: number;
}

export interface StockLedgerEntry {
  id: string;
  location_id: string;
  item_id: string;
  batch_id: string;
  movement_type:
    | 'purchase'
    | 'purchase_return'
    | 'pos_sale'
    | 'pos_return'
    | 'transfer_out'
    | 'transfer_in'
    | 'adjustment_damage'
    | 'adjustment_expiry'
    | 'adjustment_company_return'
    | 'adjustment_reconcile'
    | 'opening_stock';
  qty_delta: number;
  balance_after: number;
  reference_no: string;
  notes: string;
  created_by: string;
  created_at: string;
}

export interface PurchaseItemLine {
  id: string;
  item_id: string;
  batch_id: string;
  batch_no: string;
  expiry_date: string | null;
  billed_qty: number;
  free_qty: number;
  mrp: number;
  ptr: number;
  sale_rate: number;
  discount_pct: number;
  rate_diff: number;
  gst_rate: GstRate;
  taxable_value: number;
  gst_amount: number;
  line_total: number;
}

export interface PurchaseInvoice {
  id: string;
  location_id: string; // Central Godown
  supplier_id: string;
  grn_no: string;
  supplier_invoice_no: string;
  invoice_date: string;
  entry_type: 'purchase' | 'purchase_return';
  subtotal: number;
  scheme_discount: number;
  rate_diff_adjustment: number;
  cgst_total: number;
  sgst_total: number;
  igst_total: number;
  round_off: number;
  net_total: number;
  payment_status: 'paid' | 'partial' | 'credit';
  notes: string;
  created_by: string;
  created_at: string;
  items: PurchaseItemLine[];
}

export interface StockTransferItem {
  id: string;
  item_id: string;
  batch_id: string;
  requested_qty: number;
  dispatched_qty: number;
  received_qty: number;
}

export interface StockTransfer {
  id: string;
  transfer_no: string;
  transfer_type: TransferType;
  from_location_id: string;
  to_location_id: string;
  status: TransferStatus;
  requested_by: string;
  approved_by?: string;
  dispatched_by?: string;
  received_by?: string;
  notes: string;
  discrepancy_notes: string;
  requested_at: string;
  approved_at?: string;
  dispatched_at?: string;
  received_at?: string;
  items: StockTransferItem[];
}

export interface StockAdjustment {
  id: string;
  adjustment_no: string;
  location_id: string;
  item_id: string;
  batch_id: string;
  reason: AdjustmentReason;
  qty_delta: number;
  notes: string;
  created_by: string;
  created_at: string;
}

export interface SalesInvoiceItem {
  id: string;
  item_id: string;
  batch_id: string;
  batch_no: string;
  expiry_date: string | null;
  hsn_code: string;
  drug_schedule: DrugSchedule;
  qty_packs: number;
  sold_in_loose: boolean;
  loose_units_qty: number;
  mrp: number;
  base_sale_rate: number;
  final_sale_rate: number;
  discount_pct: number;
  is_rate_overridden: boolean;
  override_reason: string;
  gst_rate: GstRate;
  taxable_value: number;
  cgst_amount: number;
  sgst_amount: number;
  line_total: number;
}

export interface SalesInvoice {
  id: string;
  invoice_no: string;
  location_id: string;
  customer_id?: string;
  customer_name: string;
  customer_phone: string;
  doc_type: SalesDocType;
  original_invoice_id?: string;
  invoice_date: string;
  subtotal_mrp: number;
  discount_total: number;
  taxable_total: number;
  cgst_total: number;
  sgst_total: number;
  round_off: number;
  grand_total: number;
  payment_mode: PaymentMode;
  cash_paid: number;
  upi_paid: number;
  card_paid: number;
  has_rate_override: boolean;
  has_schedule_h_h1: boolean;
  doctor_name: string;
  doctor_reg_no: string;
  prescription_no: string;
  patient_address: string;
  cashier_name: string;
  notes: string;
  items: SalesInvoiceItem[];
}

export interface AuditLog {
  id: string;
  actor_name: string;
  location_id: string;
  action: string;
  entity_type: string;
  entity_id: string;
  details: Record<string, string | number | boolean>;
  created_at: string;
}

export interface CrossLocationBatchView {
  location: Location;
  batch: ItemBatch;
  qty_on_hand: number;
  qty_reserved: number;
  qty_available: number;
}

export type ExpenseCategory =
  | 'salary'
  | 'rent'
  | 'electricity_water'
  | 'internet_software'
  | 'maintenance'
  | 'transport_delivery'
  | 'packaging_supplies'
  | 'other';

export interface BranchExpense {
  id: string;
  expense_no: string;
  location_id: string; // location id or 'shared'
  category: ExpenseCategory;
  title: string;
  vendor_or_staff: string;
  expense_date: string; // YYYY-MM-DD
  amount: number;
  payment_mode: 'cash' | 'upi' | 'card' | 'bank_transfer';
  payment_status: 'paid' | 'pending';
  reference_no: string;
  notes: string;
  created_by: string;
  created_at: string;
}

export type AppPage =
  | 'overview'
  | 'pos'
  | 'purchases'
  | 'inventory'
  | 'transfers'
  | 'invoices'
  | 'crm'
  | 'reports'
  | 'profit_loss'
  | 'expenses'
  | 'parties'
  | 'settings';
