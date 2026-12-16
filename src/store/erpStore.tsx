import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type {
  AdjustmentReason,
  AuditLog,
  BranchExpense,
  BusinessSettings,
  CrossLocationBatchView,
  Customer,
  Item,
  ItemBatch,
  Location,
  LocationCode,
  LocationStock,
  PaymentMode,
  PurchaseInvoice,
  PurchaseItemLine,
  SalesDocType,
  SalesInvoice,
  SalesInvoiceItem,
  StockAdjustment,
  StockLedgerEntry,
  StockTransfer,
  StockTransferItem,
  Supplier,
  TransferStatus,
  TransferType,
} from '../types/erp';
import { round2 } from '../lib/gst';
import {
  getSupabaseClient,
  resolveSupabaseUserProfile,
  type AuthenticatedSessionInfo,
} from '../lib/supabase';
import {
  SEED_ADJUSTMENTS,
  SEED_AUDIT_LOGS,
  SEED_BATCHES,
  SEED_CUSTOMERS,
  SEED_EXPENSES,
  SEED_INVOICES,
  SEED_ITEMS,
  SEED_LEDGER,
  SEED_LOCATIONS,
  SEED_PURCHASES,
  SEED_SETTINGS,
  SEED_STOCK,
  SEED_SUPPLIERS,
  SEED_TRANSFERS,
} from './seedData';

const STORAGE_KEY = 'medistore_erp_state_v1';
const PREVIEW_SESSION_KEY = 'medistore_preview_session_v1';

export interface PersistedErpState {
  settings: BusinessSettings;
  locations: Location[];
  suppliers: Supplier[];
  customers: Customer[];
  items: Item[];
  batches: ItemBatch[];
  stock: LocationStock[];
  purchases: PurchaseInvoice[];
  transfers: StockTransfer[];
  adjustments: StockAdjustment[];
  invoices: SalesInvoice[];
  expenses: BranchExpense[];
  ledger: StockLedgerEntry[];
  auditLogs: AuditLog[];
  counters: Record<string, number>;
}

function defaultState(): PersistedErpState {
  return {
    settings: SEED_SETTINGS,
    locations: SEED_LOCATIONS,
    suppliers: SEED_SUPPLIERS,
    customers: SEED_CUSTOMERS,
    items: SEED_ITEMS,
    batches: SEED_BATCHES,
    stock: SEED_STOCK,
    purchases: SEED_PURCHASES,
    transfers: SEED_TRANSFERS,
    adjustments: SEED_ADJUSTMENTS,
    invoices: SEED_INVOICES,
    expenses: SEED_EXPENSES,
    ledger: SEED_LEDGER,
    auditLogs: SEED_AUDIT_LOGS,
    counters: {
      'loc-s1_POS': 412,
      'loc-s2_POS': 289,
      'loc-s3_POS': 194,
      'loc-s1_RET': 18,
      'loc-s2_RET': 11,
      'loc-s3_RET': 7,
      'loc-gdn_GRN': 105,
      TRF: 42,
      ADJ: 18,
      EXP: 6,
    },
  };
}

function loadState(): PersistedErpState {
  try {
    // Clear any legacy Supabase config override so old project credentials can never persist
    localStorage.removeItem('medistore_supabase_config_v1');
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw) as Partial<PersistedErpState>;
    const def = defaultState();
    return {
      settings: parsed.settings ?? def.settings,
      locations: parsed.locations?.length ? parsed.locations : def.locations,
      suppliers: parsed.suppliers ?? def.suppliers,
      customers: parsed.customers ?? def.customers,
      items: parsed.items ?? def.items,
      batches: parsed.batches ?? def.batches,
      stock: parsed.stock ?? def.stock,
      purchases: parsed.purchases ?? def.purchases,
      transfers: parsed.transfers ?? def.transfers,
      adjustments: parsed.adjustments ?? def.adjustments,
      invoices: parsed.invoices ?? def.invoices,
      expenses: parsed.expenses ?? def.expenses,
      ledger: parsed.ledger ?? def.ledger,
      auditLogs: parsed.auditLogs ?? def.auditLogs,
      counters: parsed.counters ?? def.counters,
    };
  } catch {
    return defaultState();
  }
}

export interface ToastMessage {
  id: string;
  tone: 'success' | 'error' | 'info';
  text: string;
}

export interface CreatePosInvoiceInput {
  location_id: string;
  customer_id?: string;
  customer_name: string;
  customer_phone: string;
  doc_type: SalesDocType;
  original_invoice_id?: string;
  payment_mode: PaymentMode;
  cash_paid: number;
  upi_paid: number;
  card_paid: number;
  doctor_name: string;
  doctor_reg_no: string;
  prescription_no: string;
  patient_address: string;
  notes: string;
  items: Omit<SalesInvoiceItem, 'id'>[];
}

export interface CreatePurchaseInput {
  location_id: string;
  supplier_id: string;
  supplier_invoice_no: string;
  invoice_date: string;
  entry_type: 'purchase' | 'purchase_return';
  scheme_discount: number;
  rate_diff_adjustment: number;
  payment_status: 'paid' | 'partial' | 'credit';
  notes: string;
  lines: Array<{
    item_id: string;
    batch_no: string;
    expiry_date: string | null;
    billed_qty: number;
    free_qty: number;
    mrp: number;
    ptr: number;
    sale_rate: number;
    discount_pct: number;
    rate_diff: number;
  }>;
}

interface ErpContextValue extends PersistedErpState {
  session: AuthenticatedSessionInfo | null;
  authLoading: boolean;
  isAdminSession: boolean;
  isAllBranchesView: boolean;
  activeLocationId: string;
  setActiveLocationId: (id: string) => void;
  signInWithEmail: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  signInBranchPreview: (code: LocationCode | 'ADMIN') => void;
  signOut: () => Promise<void>;
  toasts: ToastMessage[];
  pushToast: (text: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;
  // Lookups
  getLocationById: (id: string) => Location | undefined;
  getItemById: (id: string) => Item | undefined;
  getBatchById: (id: string) => ItemBatch | undefined;
  getCrossLocationStock: (itemId: string) => CrossLocationBatchView[];
  getItemStockAtLocation: (itemId: string, locationId: string) => number;
  // Mutations
  createPosInvoice: (input: CreatePosInvoiceInput) => { ok: boolean; invoice?: SalesInvoice; error?: string };
  createPurchaseInvoice: (input: CreatePurchaseInput) => { ok: boolean; purchase?: PurchaseInvoice; error?: string };
  createTransferRequest: (params: {
    transfer_type: TransferType;
    from_location_id: string;
    to_location_id: string;
    notes: string;
    items: Array<{ item_id: string; batch_id: string; requested_qty: number }>;
  }) => { ok: boolean; transfer?: StockTransfer; error?: string };
  transitionTransfer: (params: {
    transfer_id: string;
    next_status: TransferStatus;
    received_quantities?: Record<string, number>;
    discrepancy_notes?: string;
  }) => { ok: boolean; error?: string };
  createStockAdjustment: (params: {
    location_id: string;
    item_id: string;
    batch_id: string;
    reason: AdjustmentReason;
    qty_delta: number;
    notes: string;
  }) => { ok: boolean; error?: string };
  addItemMaster: (item: Omit<Item, 'id'>) => Item;
  addItemsBulk: (items: Array<Omit<Item, 'id'>>) => Item[];
  addSupplier: (supplier: Omit<Supplier, 'id'>) => Supplier;
  addCustomer: (customer: Omit<Customer, 'id' | 'loyalty_points' | 'outstanding_balance'>) => Customer;
  updateCustomer: (customer: Customer) => void;
  recordCustomerCreditPayment: (customerId: string, amount: number, note?: string) => void;
  markCustomerReminded: (customerId: string) => void;
  addExpense: (
    expense: Omit<BranchExpense, 'id' | 'expense_no' | 'created_by' | 'created_at'>
  ) => BranchExpense;
  updateExpense: (expense: BranchExpense) => void;
  deleteExpense: (id: string) => void;
  updateSettings: (next: BusinessSettings) => void;
  updateLocation: (loc: Location) => void;
  addLocation: (loc: Omit<Location, 'id'>) => { ok: boolean; location?: Location; error?: string };
  resetDemoWorkspace: () => void;
}

const ErpContext = createContext<ErpContextValue | null>(null);

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function normalizePhoneKey(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export const ErpProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<PersistedErpState>(loadState);
  const [session, setSession] = useState<AuthenticatedSessionInfo | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [adminSelectedLocId, setAdminSelectedLocId] = useState<string>('all');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors
    }
  }, [state]);

  // Restore Supabase Auth session or preview session on startup
  useEffect(() => {
    let active = true;
    const sb = getSupabaseClient();

    async function initAuth() {
      try {
        const { data } = await sb.auth.getSession();
        if (data.session?.user && active) {
          const resolved = await resolveSupabaseUserProfile(
            data.session.user.id,
            data.session.user.email ?? '',
            data.session.user.user_metadata
          );
          if (active) {
            setSession(resolved);
            setAuthLoading(false);
          }
          return;
        }
      } catch {
        // Fallback to preview storage check
      }

      try {
        const rawPreview = sessionStorage.getItem(PREVIEW_SESSION_KEY);
        if (rawPreview && active) {
          setSession(JSON.parse(rawPreview) as AuthenticatedSessionInfo);
        }
      } catch {
        // Ignore
      }
      if (active) setAuthLoading(false);
    }

    void initAuth();

    const { data: sub } = sb.auth.onAuthStateChange(async (_event, sbSession) => {
      if (!active) return;
      if (sbSession?.user) {
        const resolved = await resolveSupabaseUserProfile(
          sbSession.user.id,
          sbSession.user.email ?? '',
          sbSession.user.user_metadata
        );
        if (active) {
          sessionStorage.removeItem(PREVIEW_SESSION_KEY);
          setSession(resolved);
        }
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const isAdminSession = session?.role === 'admin' || session?.assignedLocationCode === null;

  const activeLocationId = useMemo(() => {
    if (session?.assignedLocationCode) {
      const assigned = state.locations.find((l) => l.code === session.assignedLocationCode);
      if (assigned) return assigned.id;
    }
    return adminSelectedLocId;
  }, [session, state.locations, adminSelectedLocId]);

  const isAllBranchesView = isAdminSession && activeLocationId === 'all';

  const setActiveLocationId = useCallback(
    (id: string) => {
      if (!isAdminSession) return; // Branch logins cannot switch to other shops or Godown
      setAdminSelectedLocId(id);
    },
    [isAdminSession]
  );

  const actorName = session?.displayName ?? 'MediStore Staff';

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    const sb = getSupabaseClient();
    const { data, error } = await sb.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error || !data.user) {
      return { ok: false, error: error?.message ?? 'Invalid email or password.' };
    }
    const resolved = await resolveSupabaseUserProfile(
      data.user.id,
      data.user.email ?? email.trim(),
      data.user.user_metadata
    );
    sessionStorage.removeItem(PREVIEW_SESSION_KEY);
    setSession(resolved);
    return { ok: true };
  }, []);

  const signInBranchPreview = useCallback(
    (code: LocationCode | 'ADMIN') => {
      if (code === 'ADMIN') {
        const next: AuthenticatedSessionInfo = {
          userId: 'preview-admin',
          email: 'admin@medistore.local',
          displayName: 'Owner (All Branches)',
          role: 'admin',
          assignedLocationCode: null,
          isPreviewSession: true,
        };
        sessionStorage.setItem(PREVIEW_SESSION_KEY, JSON.stringify(next));
        setSession(next);
        return;
      }

      const loc = state.locations.find((l) => l.code === code);
      const isGodown = loc?.location_type === 'godown' || code === 'GDN';
      const next: AuthenticatedSessionInfo = {
        userId: `preview-${code.toLowerCase()}`,
        email: loc?.email || `${code.toLowerCase()}@medistore.local`,
        displayName: loc?.name || code,
        role: isGodown ? 'godown_manager' : 'branch_manager',
        assignedLocationCode: code,
        isPreviewSession: true,
      };
      sessionStorage.setItem(PREVIEW_SESSION_KEY, JSON.stringify(next));
      setSession(next);
    },
    [state.locations]
  );

  const signOut = useCallback(async () => {
    const sb = getSupabaseClient();
    await sb.auth.signOut().catch(() => {});
    sessionStorage.removeItem(PREVIEW_SESSION_KEY);
    setAdminSelectedLocId('all');
    setSession(null);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = makeId('toast');
    setToasts((prev) => [...prev, { id, tone, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const getLocationById = useCallback(
    (id: string) => state.locations.find((l) => l.id === id),
    [state.locations]
  );

  const getItemById = useCallback(
    (id: string) => state.items.find((i) => i.id === id),
    [state.items]
  );

  const getBatchById = useCallback(
    (id: string) => state.batches.find((b) => b.id === id),
    [state.batches]
  );

  const getCrossLocationStock = useCallback(
    (itemId: string): CrossLocationBatchView[] => {
      const results: CrossLocationBatchView[] = [];
      for (const stockRow of state.stock) {
        if (stockRow.item_id !== itemId || stockRow.qty_available <= 0) continue;
        const location = state.locations.find((l) => l.id === stockRow.location_id);
        const batch = state.batches.find((b) => b.id === stockRow.batch_id);
        if (location && batch) {
          results.push({
            location,
            batch,
            qty_on_hand: stockRow.qty_on_hand,
            qty_reserved: stockRow.qty_reserved,
            qty_available: stockRow.qty_available,
          });
        }
      }
      return results.sort((a, b) => {
        if (a.location.location_type !== b.location.location_type) {
          return a.location.location_type === 'godown' ? -1 : 1;
        }
        return (a.batch.expiry_date ?? '9999-12-31').localeCompare(b.batch.expiry_date ?? '9999-12-31');
      });
    },
    [state.stock, state.locations, state.batches]
  );

  const getItemStockAtLocation = useCallback(
    (itemId: string, locationId: string): number => {
      return round2(
        state.stock
          .filter((s) => s.item_id === itemId && s.location_id === locationId)
          .reduce((sum, s) => sum + s.qty_available, 0)
      );
    },
    [state.stock]
  );

  const createPosInvoice = useCallback(
    (input: CreatePosInvoiceInput) => {
      const loc = state.locations.find((l) => l.id === input.location_id);
      if (!loc) return { ok: false, error: 'Selected shop location not found.' };
      if (!input.items.length) return { ok: false, error: 'Add at least one medicine to the bill.' };

      const isReturn = input.doc_type === 'return' || input.doc_type === 'credit_note';

      if (!isReturn) {
        for (const line of input.items) {
          const row = state.stock.find(
            (s) => s.location_id === input.location_id && s.batch_id === line.batch_id
          );
          const avail = row?.qty_available ?? 0;
          if (avail + 0.0001 < line.qty_packs) {
            const itemName = state.items.find((i) => i.id === line.item_id)?.name ?? 'Item';
            return {
              ok: false,
              error: `Insufficient stock for ${itemName} (Batch ${line.batch_no}) at ${loc.name}. Available: ${avail}`,
            };
          }
        }
      }

      const seqCode = isReturn ? 'RET' : 'POS';
      const counterKey = `${input.location_id}_${seqCode}`;
      const nextNum = (state.counters[counterKey] ?? 0) + 1;
      const padded = String(nextNum).padStart(5, '0');
      const invoiceNo = `${loc.invoice_prefix}/${seqCode}/${state.settings.fiscal_year}/${padded}`;

      const subtotalMrp = round2(
        input.items.reduce((acc, l) => acc + l.mrp * l.qty_packs, 0)
      );
      const lineTotalSum = round2(input.items.reduce((acc, l) => acc + l.line_total, 0));
      const taxableTotal = round2(input.items.reduce((acc, l) => acc + l.taxable_value, 0));
      const cgstTotal = round2(input.items.reduce((acc, l) => acc + l.cgst_amount, 0));
      const sgstTotal = round2(input.items.reduce((acc, l) => acc + l.sgst_amount, 0));
      const grandTotal = Math.round(lineTotalSum);
      const roundOff = round2(grandTotal - lineTotalSum);
      const discountTotal = round2(Math.max(0, subtotalMrp - lineTotalSum));

      const hasRateOverride = input.items.some((l) => l.is_rate_overridden);
      const hasSchedule = input.items.some(
        (l) => l.drug_schedule === 'H' || l.drug_schedule === 'H1' || l.drug_schedule === 'X'
      );

      const cleanName = input.customer_name.trim() || 'Walk-in Customer';
      const cleanPhone = input.customer_phone.trim();
      const phoneKey = normalizePhoneKey(cleanPhone);

      let nextCustomers = [...state.customers];
      let resolvedCustomerId = input.customer_id;

      if (resolvedCustomerId || phoneKey.length >= 8) {
        const existingIdx = nextCustomers.findIndex(
          (c) =>
            (resolvedCustomerId && c.id === resolvedCustomerId) ||
            (phoneKey.length >= 8 && normalizePhoneKey(c.phone) === phoneKey)
        );

        const pointsDelta = Math.floor(grandTotal / 100) * (isReturn ? -1 : 1);
        const creditDelta =
          input.payment_mode === 'credit' ? (isReturn ? -grandTotal : grandTotal) : 0;

        if (existingIdx >= 0) {
          const existing = nextCustomers[existingIdx];
          resolvedCustomerId = existing.id;
          nextCustomers[existingIdx] = {
            ...existing,
            name:
              existing.name === 'Walk-in Customer' && cleanName !== 'Walk-in Customer'
                ? cleanName
                : existing.name,
            address:
              !existing.address && input.patient_address.trim()
                ? input.patient_address.trim()
                : existing.address,
            loyalty_points: Math.max(0, existing.loyalty_points + pointsDelta),
            outstanding_balance: round2(
              Math.max(0, existing.outstanding_balance + creditDelta)
            ),
          };
        } else if (phoneKey.length >= 8) {
          const autoCreated: Customer = {
            id: makeId('cust'),
            name: cleanName === 'Walk-in Customer' ? `Patient ${phoneKey.slice(-4)}` : cleanName,
            phone: cleanPhone,
            email: '',
            gstin: '',
            address: input.patient_address.trim(),
            pincode: '',
            loyalty_points: Math.max(0, pointsDelta),
            outstanding_balance: round2(Math.max(0, creditDelta)),
          };
          resolvedCustomerId = autoCreated.id;
          nextCustomers = [autoCreated, ...nextCustomers];
        }
      }

      const newInvoice: SalesInvoice = {
        id: makeId('inv'),
        invoice_no: invoiceNo,
        location_id: input.location_id,
        customer_id: resolvedCustomerId,
        customer_name: cleanName,
        customer_phone: cleanPhone,
        doc_type: input.doc_type,
        original_invoice_id: input.original_invoice_id,
        invoice_date: new Date().toISOString(),
        subtotal_mrp: subtotalMrp,
        discount_total: discountTotal,
        taxable_total: taxableTotal,
        cgst_total: cgstTotal,
        sgst_total: sgstTotal,
        round_off: roundOff,
        grand_total: grandTotal,
        payment_mode: input.payment_mode,
        cash_paid: input.cash_paid,
        upi_paid: input.upi_paid,
        card_paid: input.card_paid,
        has_rate_override: hasRateOverride,
        has_schedule_h_h1: hasSchedule,
        doctor_name: input.doctor_name.trim(),
        doctor_reg_no: input.doctor_reg_no.trim(),
        prescription_no: input.prescription_no.trim(),
        patient_address: input.patient_address.trim(),
        cashier_name: actorName,
        notes: input.notes.trim(),
        items: input.items.map((l) => ({ ...l, id: makeId('si') })),
      };

      const nextStock = [...state.stock];
      const newLedger: StockLedgerEntry[] = [];
      const newAudit: AuditLog[] = [];

      for (const line of newInvoice.items) {
        const delta = isReturn ? line.qty_packs : -line.qty_packs;
        const idx = nextStock.findIndex(
          (s) => s.location_id === input.location_id && s.batch_id === line.batch_id
        );
        let balanceAfter = 0;
        if (idx >= 0) {
          const updatedOnHand = round2(Math.max(0, nextStock[idx].qty_on_hand + delta));
          const avail = round2(Math.max(0, updatedOnHand - nextStock[idx].qty_reserved));
          nextStock[idx] = {
            ...nextStock[idx],
            qty_on_hand: updatedOnHand,
            qty_available: avail,
          };
          balanceAfter = updatedOnHand;
        } else {
          balanceAfter = round2(Math.max(0, delta));
          nextStock.push({
            id: makeId('ls'),
            location_id: input.location_id,
            item_id: line.item_id,
            batch_id: line.batch_id,
            qty_on_hand: balanceAfter,
            qty_reserved: 0,
            qty_available: balanceAfter,
          });
        }

        newLedger.push({
          id: makeId('led'),
          location_id: input.location_id,
          item_id: line.item_id,
          batch_id: line.batch_id,
          movement_type: isReturn ? 'pos_return' : 'pos_sale',
          qty_delta: delta,
          balance_after: balanceAfter,
          reference_no: invoiceNo,
          notes: line.sold_in_loose ? `Loose ${line.loose_units_qty} units` : 'POS billing',
          created_by: actorName,
          created_at: new Date().toISOString(),
        });

        if (line.is_rate_overridden) {
          const itemName = state.items.find((i) => i.id === line.item_id)?.name ?? 'Item';
          newAudit.push({
            id: makeId('aud'),
            actor_name: actorName,
            location_id: input.location_id,
            action: 'pos_rate_override',
            entity_type: 'sales_invoice',
            entity_id: invoiceNo,
            details: {
              item_name: itemName,
              batch_no: line.batch_no,
              base_rate: line.base_sale_rate,
              final_rate: line.final_sale_rate,
              reason: line.override_reason || 'Counter price override',
            },
            created_at: new Date().toISOString(),
          });
        }
      }

      setState((prev) => ({
        ...prev,
        customers: nextCustomers,
        stock: nextStock,
        invoices: [newInvoice, ...prev.invoices],
        ledger: [...newLedger, ...prev.ledger],
        auditLogs: [...newAudit, ...prev.auditLogs],
        counters: { ...prev.counters, [counterKey]: nextNum },
      }));

      return { ok: true, invoice: newInvoice };
    },
    [state, actorName]
  );

  const createPurchaseInvoice = useCallback(
    (input: CreatePurchaseInput) => {
      if (!input.lines.length) return { ok: false, error: 'Add at least one medicine batch to record GRN.' };
      const loc = state.locations.find((l) => l.id === input.location_id);
      if (!loc) return { ok: false, error: 'Godown location missing.' };

      const nextNum = (state.counters['loc-gdn_GRN'] ?? 105) + 1;
      const prefix = input.entry_type === 'purchase_return' ? 'GDN/PR' : 'GDN/GRN';
      const grnNo = `${prefix}/${state.settings.fiscal_year}/${String(nextNum).padStart(5, '0')}`;

      const nextBatches = [...state.batches];
      const nextStock = [...state.stock];
      const newLedger: StockLedgerEntry[] = [];
      const purchaseLines: PurchaseItemLine[] = [];

      let subtotal = 0;
      let cgstTotal = 0;
      let sgstTotal = 0;

      for (const line of input.lines) {
        const item = state.items.find((i) => i.id === line.item_id);
        if (!item) continue;

        let batch = nextBatches.find(
          (b) => b.item_id === line.item_id && b.batch_no.toLowerCase() === line.batch_no.trim().toLowerCase()
        );
        if (!batch) {
          batch = {
            id: makeId('bat'),
            item_id: line.item_id,
            batch_no: line.batch_no.trim().toUpperCase(),
            expiry_date: item.is_batch_tracked ? line.expiry_date : null,
            mrp: line.mrp,
            purchase_rate: line.ptr,
            sale_rate: line.sale_rate,
            supplier_id: input.supplier_id,
          };
          nextBatches.push(batch);
        } else {
          batch = {
            ...batch,
            mrp: line.mrp,
            purchase_rate: line.ptr,
            sale_rate: line.sale_rate,
            expiry_date: line.expiry_date ?? batch.expiry_date,
          };
          const bIdx = nextBatches.findIndex((b) => b.id === batch!.id);
          if (bIdx >= 0) nextBatches[bIdx] = batch;
        }

        const totalQty = round2(line.billed_qty + line.free_qty);
        const delta = input.entry_type === 'purchase_return' ? -totalQty : totalQty;

        const grossLine = line.billed_qty * line.ptr;
        const discounted = grossLine * (1 - line.discount_pct / 100) + line.rate_diff;
        const taxableValue = round2(Math.max(0, discounted));
        const gstAmount = round2((taxableValue * item.gst_rate) / 100);
        const lineTotal = round2(taxableValue + gstAmount);

        subtotal += taxableValue;
        cgstTotal += round2(gstAmount / 2);
        sgstTotal += round2(gstAmount - round2(gstAmount / 2));

        purchaseLines.push({
          id: makeId('pi'),
          item_id: item.id,
          batch_id: batch.id,
          batch_no: batch.batch_no,
          expiry_date: batch.expiry_date,
          billed_qty: line.billed_qty,
          free_qty: line.free_qty,
          mrp: line.mrp,
          ptr: line.ptr,
          sale_rate: line.sale_rate,
          discount_pct: line.discount_pct,
          rate_diff: line.rate_diff,
          gst_rate: item.gst_rate,
          taxable_value: taxableValue,
          gst_amount: gstAmount,
          line_total: lineTotal,
        });

        const sIdx = nextStock.findIndex(
          (s) => s.location_id === input.location_id && s.batch_id === batch!.id
        );
        let balAfter = 0;
        if (sIdx >= 0) {
          const newOnHand = round2(Math.max(0, nextStock[sIdx].qty_on_hand + delta));
          nextStock[sIdx] = {
            ...nextStock[sIdx],
            qty_on_hand: newOnHand,
            qty_available: round2(Math.max(0, newOnHand - nextStock[sIdx].qty_reserved)),
          };
          balAfter = newOnHand;
        } else {
          balAfter = round2(Math.max(0, delta));
          nextStock.push({
            id: makeId('ls'),
            location_id: input.location_id,
            item_id: item.id,
            batch_id: batch.id,
            qty_on_hand: balAfter,
            qty_reserved: 0,
            qty_available: balAfter,
          });
        }

        newLedger.push({
          id: makeId('led'),
          location_id: input.location_id,
          item_id: item.id,
          batch_id: batch.id,
          movement_type: input.entry_type === 'purchase_return' ? 'purchase_return' : 'purchase',
          qty_delta: delta,
          balance_after: balAfter,
          reference_no: grnNo,
          notes:
            line.free_qty > 0
              ? `Billed ${line.billed_qty} + Free ${line.free_qty} (Inv: ${input.supplier_invoice_no})`
              : `Supplier Inv: ${input.supplier_invoice_no}`,
          created_by: actorName,
          created_at: new Date().toISOString(),
        });
      }

      const rawNet = round2(subtotal - input.scheme_discount + input.rate_diff_adjustment + cgstTotal + sgstTotal);
      const netTotal = Math.round(rawNet);
      const roundOff = round2(netTotal - rawNet);

      const purchase: PurchaseInvoice = {
        id: makeId('pur'),
        location_id: input.location_id,
        supplier_id: input.supplier_id,
        grn_no: grnNo,
        supplier_invoice_no: input.supplier_invoice_no.trim() || 'PENDING',
        invoice_date: input.invoice_date,
        entry_type: input.entry_type,
        subtotal: round2(subtotal),
        scheme_discount: input.scheme_discount,
        rate_diff_adjustment: input.rate_diff_adjustment,
        cgst_total: round2(cgstTotal),
        sgst_total: round2(sgstTotal),
        igst_total: 0,
        round_off: roundOff,
        net_total: netTotal,
        payment_status: input.payment_status,
        notes: input.notes,
        created_by: actorName,
        created_at: new Date().toISOString(),
        items: purchaseLines,
      };

      setState((prev) => ({
        ...prev,
        batches: nextBatches,
        stock: nextStock,
        purchases: [purchase, ...prev.purchases],
        ledger: [...newLedger, ...prev.ledger],
        counters: { ...prev.counters, 'loc-gdn_GRN': nextNum },
      }));

      return { ok: true, purchase };
    },
    [state, actorName]
  );

  const createTransferRequest = useCallback(
    (params: {
      transfer_type: TransferType;
      from_location_id: string;
      to_location_id: string;
      notes: string;
      items: Array<{ item_id: string; batch_id: string; requested_qty: number }>;
    }) => {
      if (params.from_location_id === params.to_location_id) {
        return { ok: false, error: 'Source and destination branches must be different.' };
      }
      if (!params.items.length) {
        return { ok: false, error: 'Select at least one batch to transfer.' };
      }

      const nextNum = (state.counters.TRF ?? 42) + 1;
      const transferNo = `TRF/${state.settings.fiscal_year}/${String(nextNum).padStart(5, '0')}`;

      const transfer: StockTransfer = {
        id: makeId('trf'),
        transfer_no: transferNo,
        transfer_type: params.transfer_type,
        from_location_id: params.from_location_id,
        to_location_id: params.to_location_id,
        status: 'requested',
        requested_by: actorName,
        notes: params.notes,
        discrepancy_notes: '',
        requested_at: new Date().toISOString(),
        items: params.items.map<StockTransferItem>((it) => ({
          id: makeId('ti'),
          item_id: it.item_id,
          batch_id: it.batch_id,
          requested_qty: it.requested_qty,
          dispatched_qty: 0,
          received_qty: 0,
        })),
      };

      setState((prev) => ({
        ...prev,
        transfers: [transfer, ...prev.transfers],
        counters: { ...prev.counters, TRF: nextNum },
      }));

      return { ok: true, transfer };
    },
    [state.counters, state.settings.fiscal_year, actorName]
  );

  const transitionTransfer = useCallback(
    (params: {
      transfer_id: string;
      next_status: TransferStatus;
      received_quantities?: Record<string, number>;
      discrepancy_notes?: string;
    }) => {
      const trf = state.transfers.find((t) => t.id === params.transfer_id);
      if (!trf) return { ok: false, error: 'Transfer record not found.' };

      const nextStock = [...state.stock];
      const newLedger: StockLedgerEntry[] = [];
      let updatedItems = trf.items;
      const now = new Date().toISOString();

      if (params.next_status === 'dispatched') {
        for (const line of trf.items) {
          const sIdx = nextStock.findIndex(
            (s) => s.location_id === trf.from_location_id && s.batch_id === line.batch_id
          );
          const avail = sIdx >= 0 ? nextStock[sIdx].qty_available : 0;
          if (avail + 0.0001 < line.requested_qty) {
            const itemName = state.items.find((i) => i.id === line.item_id)?.name ?? 'Item';
            return {
              ok: false,
              error: `Insufficient source stock for ${itemName}. Available: ${avail}, Requested: ${line.requested_qty}`,
            };
          }
          const newOnHand = round2(nextStock[sIdx].qty_on_hand - line.requested_qty);
          nextStock[sIdx] = {
            ...nextStock[sIdx],
            qty_on_hand: newOnHand,
            qty_available: round2(Math.max(0, newOnHand - nextStock[sIdx].qty_reserved)),
          };
          newLedger.push({
            id: makeId('led'),
            location_id: trf.from_location_id,
            item_id: line.item_id,
            batch_id: line.batch_id,
            movement_type: 'transfer_out',
            qty_delta: -line.requested_qty,
            balance_after: newOnHand,
            reference_no: trf.transfer_no,
            notes: `Dispatched to ${state.locations.find((l) => l.id === trf.to_location_id)?.name ?? ''}`,
            created_by: actorName,
            created_at: now,
          });
        }
        updatedItems = trf.items.map((l) => ({ ...l, dispatched_qty: l.requested_qty }));
      } else if (params.next_status === 'received') {
        updatedItems = trf.items.map((line) => {
          const recQty = params.received_quantities?.[line.id] ?? line.dispatched_qty;
          const sIdx = nextStock.findIndex(
            (s) => s.location_id === trf.to_location_id && s.batch_id === line.batch_id
          );
          let balAfter = recQty;
          if (sIdx >= 0) {
            const newOnHand = round2(nextStock[sIdx].qty_on_hand + recQty);
            nextStock[sIdx] = {
              ...nextStock[sIdx],
              qty_on_hand: newOnHand,
              qty_available: round2(Math.max(0, newOnHand - nextStock[sIdx].qty_reserved)),
            };
            balAfter = newOnHand;
          } else {
            nextStock.push({
              id: makeId('ls'),
              location_id: trf.to_location_id,
              item_id: line.item_id,
              batch_id: line.batch_id,
              qty_on_hand: recQty,
              qty_reserved: 0,
              qty_available: recQty,
            });
          }
          newLedger.push({
            id: makeId('led'),
            location_id: trf.to_location_id,
            item_id: line.item_id,
            batch_id: line.batch_id,
            movement_type: 'transfer_in',
            qty_delta: recQty,
            balance_after: balAfter,
            reference_no: trf.transfer_no,
            notes: params.discrepancy_notes || 'Transfer received',
            created_by: actorName,
            created_at: now,
          });
          return { ...line, received_qty: recQty };
        });
      }

      const updatedTransfer: StockTransfer = {
        ...trf,
        status: params.next_status,
        items: updatedItems,
        approved_by: params.next_status === 'approved' ? actorName : trf.approved_by,
        approved_at: params.next_status === 'approved' ? now : trf.approved_at,
        dispatched_by: params.next_status === 'dispatched' ? actorName : trf.dispatched_by,
        dispatched_at: params.next_status === 'dispatched' ? now : trf.dispatched_at,
        received_by: params.next_status === 'received' ? actorName : trf.received_by,
        received_at: params.next_status === 'received' ? now : trf.received_at,
        discrepancy_notes: params.discrepancy_notes ?? trf.discrepancy_notes,
      };

      const audit: AuditLog = {
        id: makeId('aud'),
        actor_name: actorName,
        location_id: trf.from_location_id,
        action: 'transfer_transition',
        entity_type: 'stock_transfer',
        entity_id: trf.transfer_no,
        details: { status: params.next_status },
        created_at: now,
      };

      setState((prev) => ({
        ...prev,
        stock: nextStock,
        transfers: prev.transfers.map((t) => (t.id === trf.id ? updatedTransfer : t)),
        ledger: [...newLedger, ...prev.ledger],
        auditLogs: [audit, ...prev.auditLogs],
      }));

      return { ok: true };
    },
    [state, actorName]
  );

  const createStockAdjustment = useCallback(
    (params: {
      location_id: string;
      item_id: string;
      batch_id: string;
      reason: AdjustmentReason;
      qty_delta: number;
      notes: string;
    }) => {
      const nextStock = [...state.stock];
      const sIdx = nextStock.findIndex(
        (s) => s.location_id === params.location_id && s.batch_id === params.batch_id
      );
      const currQty = sIdx >= 0 ? nextStock[sIdx].qty_on_hand : 0;
      const newQty = round2(currQty + params.qty_delta);
      if (newQty < 0) {
        return { ok: false, error: `Cannot reduce stock below zero (Current: ${currQty}).` };
      }

      if (sIdx >= 0) {
        nextStock[sIdx] = {
          ...nextStock[sIdx],
          qty_on_hand: newQty,
          qty_available: round2(Math.max(0, newQty - nextStock[sIdx].qty_reserved)),
        };
      } else {
        nextStock.push({
          id: makeId('ls'),
          location_id: params.location_id,
          item_id: params.item_id,
          batch_id: params.batch_id,
          qty_on_hand: newQty,
          qty_reserved: 0,
          qty_available: newQty,
        });
      }

      const nextNum = (state.counters.ADJ ?? 18) + 1;
      const adjNo = `ADJ/${state.settings.fiscal_year}/${String(nextNum).padStart(5, '0')}`;
      const now = new Date().toISOString();

      const adjustment: StockAdjustment = {
        id: makeId('adj'),
        adjustment_no: adjNo,
        location_id: params.location_id,
        item_id: params.item_id,
        batch_id: params.batch_id,
        reason: params.reason,
        qty_delta: params.qty_delta,
        notes: params.notes,
        created_by: actorName,
        created_at: now,
      };

      const movMap: Record<AdjustmentReason, StockLedgerEntry['movement_type']> = {
        damage: 'adjustment_damage',
        expiry: 'adjustment_expiry',
        return_to_company: 'adjustment_company_return',
        physical_count: 'adjustment_reconcile',
      };

      const ledgerEntry: StockLedgerEntry = {
        id: makeId('led'),
        location_id: params.location_id,
        item_id: params.item_id,
        batch_id: params.batch_id,
        movement_type: movMap[params.reason],
        qty_delta: params.qty_delta,
        balance_after: newQty,
        reference_no: adjNo,
        notes: params.notes,
        created_by: actorName,
        created_at: now,
      };

      const audit: AuditLog = {
        id: makeId('aud'),
        actor_name: actorName,
        location_id: params.location_id,
        action: 'stock_adjustment',
        entity_type: 'stock_adjustment',
        entity_id: adjNo,
        details: { reason: params.reason, qty_delta: params.qty_delta, notes: params.notes },
        created_at: now,
      };

      setState((prev) => ({
        ...prev,
        stock: nextStock,
        adjustments: [adjustment, ...prev.adjustments],
        ledger: [ledgerEntry, ...prev.ledger],
        auditLogs: [audit, ...prev.auditLogs],
        counters: { ...prev.counters, ADJ: nextNum },
      }));

      return { ok: true };
    },
    [state, actorName]
  );

  const addItemMaster = useCallback((item: Omit<Item, 'id'>): Item => {
    const created: Item = { ...item, id: makeId('item') };
    setState((prev) => ({ ...prev, items: [created, ...prev.items] }));
    return created;
  }, []);

  const addItemsBulk = useCallback((newItems: Array<Omit<Item, 'id'>>): Item[] => {
    if (newItems.length === 0) return [];
    const base = Date.now().toString(36);
    const created = newItems.map<Item>((it, idx) => ({
      ...it,
      id: `item-${base}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
    }));
    setState((prev) => ({ ...prev, items: [...created, ...prev.items] }));
    return created;
  }, []);

  const addSupplier = useCallback((supplier: Omit<Supplier, 'id'>): Supplier => {
    const created: Supplier = { ...supplier, id: makeId('sup') };
    setState((prev) => ({ ...prev, suppliers: [created, ...prev.suppliers] }));
    return created;
  }, []);

  const addCustomer = useCallback(
    (customer: Omit<Customer, 'id' | 'loyalty_points' | 'outstanding_balance'>): Customer => {
      const phoneKey = normalizePhoneKey(customer.phone);
      const existing = phoneKey.length >= 8
        ? state.customers.find((c) => normalizePhoneKey(c.phone) === phoneKey)
        : undefined;
      if (existing) {
        const updated: Customer = {
          ...existing,
          name: customer.name.trim() || existing.name,
          email: customer.email.trim() || existing.email,
          address: customer.address.trim() || existing.address,
          pincode: customer.pincode.trim() || existing.pincode,
          gstin: customer.gstin.trim() || existing.gstin,
        };
        setState((prev) => ({
          ...prev,
          customers: prev.customers.map((c) => (c.id === existing.id ? updated : c)),
        }));
        return updated;
      }

      const created: Customer = {
        ...customer,
        id: makeId('cust'),
        loyalty_points: 0,
        outstanding_balance: 0,
      };
      setState((prev) => ({ ...prev, customers: [created, ...prev.customers] }));
      return created;
    },
    [state.customers]
  );

  const updateCustomer = useCallback((customer: Customer) => {
    setState((prev) => ({
      ...prev,
      customers: prev.customers.map((c) => (c.id === customer.id ? customer : c)),
    }));
  }, []);

  const recordCustomerCreditPayment = useCallback(
    (customerId: string, amount: number, note?: string) => {
      if (amount <= 0) return;
      const now = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        customers: prev.customers.map((c) =>
          c.id === customerId
            ? { ...c, outstanding_balance: round2(Math.max(0, c.outstanding_balance - amount)) }
            : c
        ),
        auditLogs: [
          {
            id: makeId('aud'),
            actor_name: actorName,
            location_id: prev.locations[0]?.id ?? 'loc-s1',
            action: 'CUSTOMER_CREDIT_PAYMENT',
            entity_type: 'customer',
            entity_id: customerId,
            details: { amount_paid: amount, note: note || 'Credit settlement' },
            created_at: now,
          },
          ...prev.auditLogs,
        ],
      }));
    },
    [actorName]
  );

  const markCustomerReminded = useCallback((customerId: string) => {
    const now = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      customers: prev.customers.map((c) =>
        c.id === customerId ? { ...c, last_reminded_at: now } : c
      ),
    }));
  }, []);

  const updateSettings = useCallback((next: BusinessSettings) => {
    setState((prev) => ({ ...prev, settings: next }));
  }, []);

  const updateLocation = useCallback((loc: Location) => {
    setState((prev) => ({
      ...prev,
      locations: prev.locations.map((l) => (l.id === loc.id ? loc : l)),
    }));
  }, []);

  const addLocation = useCallback(
    (locInput: Omit<Location, 'id'>): { ok: boolean; location?: Location; error?: string } => {
      const cleanCode = locInput.code.trim().toUpperCase();
      const cleanName = locInput.name.trim();
      if (!cleanCode || !cleanName) {
        return { ok: false, error: 'Shop code and shop name are required.' };
      }
      if (state.locations.some((l) => l.code.toUpperCase() === cleanCode)) {
        return { ok: false, error: `Branch code "${cleanCode}" already exists.` };
      }
      const id = `loc-${cleanCode.toLowerCase().replace(/[^a-z0-9]/g, '')}-${Date.now().toString(36).slice(-4)}`;
      const created: Location = {
        ...locInput,
        id,
        code: cleanCode,
        name: cleanName,
        invoice_prefix: (locInput.invoice_prefix || cleanCode).trim().toUpperCase(),
      };
      const audit: AuditLog = {
        id: makeId('aud'),
        actor_name: actorName,
        location_id: created.id,
        action: 'OPEN_NEW_BRANCH',
        entity_type: 'location',
        entity_id: created.id,
        details: { code: created.code, name: created.name, city: created.city },
        created_at: new Date().toISOString(),
      };
      setState((prev) => ({
        ...prev,
        locations: [...prev.locations, created],
        counters: {
          ...prev.counters,
          [`${created.id}_POS`]: 0,
          [`${created.id}_RET`]: 0,
        },
        auditLogs: [audit, ...prev.auditLogs],
      }));
      return { ok: true, location: created };
    },
    [state.locations, actorName]
  );

  const addExpense = useCallback(
    (
      expenseInput: Omit<BranchExpense, 'id' | 'expense_no' | 'created_by' | 'created_at'>
    ): BranchExpense => {
      const nextNum = (state.counters.EXP ?? 0) + 1;
      const expenseNo = `EXP/${state.settings.fiscal_year}/${String(nextNum).padStart(5, '0')}`;
      const created: BranchExpense = {
        ...expenseInput,
        id: makeId('exp'),
        expense_no: expenseNo,
        created_by: actorName,
        created_at: new Date().toISOString(),
      };
      const audit: AuditLog = {
        id: makeId('aud'),
        actor_name: actorName,
        location_id: created.location_id,
        action: 'RECORD_EXPENSE',
        entity_type: 'branch_expense',
        entity_id: created.expense_no,
        details: { category: created.category, amount: created.amount, title: created.title },
        created_at: new Date().toISOString(),
      };
      setState((prev) => ({
        ...prev,
        expenses: [created, ...prev.expenses],
        counters: { ...prev.counters, EXP: nextNum },
        auditLogs: [audit, ...prev.auditLogs],
      }));
      return created;
    },
    [state.counters.EXP, state.settings.fiscal_year, actorName]
  );

  const updateExpense = useCallback((expense: BranchExpense) => {
    setState((prev) => ({
      ...prev,
      expenses: prev.expenses.map((e) => (e.id === expense.id ? expense : e)),
    }));
  }, []);

  const deleteExpense = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      expenses: prev.expenses.filter((e) => e.id !== id),
    }));
  }, []);

  const resetDemoWorkspace = useCallback(() => {
    const fresh = defaultState();
    setState(fresh);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
  }, []);

  const value = useMemo<ErpContextValue>(
    () => ({
      ...state,
      session,
      authLoading,
      isAdminSession,
      isAllBranchesView,
      activeLocationId,
      setActiveLocationId,
      signInWithEmail,
      signInBranchPreview,
      signOut,
      toasts,
      pushToast,
      dismissToast,
      getLocationById,
      getItemById,
      getBatchById,
      getCrossLocationStock,
      getItemStockAtLocation,
      createPosInvoice,
      createPurchaseInvoice,
      createTransferRequest,
      transitionTransfer,
      createStockAdjustment,
      addItemMaster,
      addItemsBulk,
      addSupplier,
      addCustomer,
      updateCustomer,
      recordCustomerCreditPayment,
      markCustomerReminded,
      addExpense,
      updateExpense,
      deleteExpense,
      updateSettings,
      updateLocation,
      addLocation,
      resetDemoWorkspace,
    }),
    [
      state,
      session,
      authLoading,
      isAdminSession,
      isAllBranchesView,
      activeLocationId,
      setActiveLocationId,
      signInWithEmail,
      signInBranchPreview,
      signOut,
      toasts,
      pushToast,
      dismissToast,
      getLocationById,
      getItemById,
      getBatchById,
      getCrossLocationStock,
      getItemStockAtLocation,
      createPosInvoice,
      createPurchaseInvoice,
      createTransferRequest,
      transitionTransfer,
      createStockAdjustment,
      addItemMaster,
      addItemsBulk,
      addSupplier,
      addCustomer,
      updateCustomer,
      recordCustomerCreditPayment,
      markCustomerReminded,
      addExpense,
      updateExpense,
      deleteExpense,
      updateSettings,
      updateLocation,
      addLocation,
      resetDemoWorkspace,
    ]
  );

  return <ErpContext.Provider value={value}>{children}</ErpContext.Provider>;
};

export function useErp(): ErpContextValue {
  const ctx = useContext(ErpContext);
  if (!ctx) throw new Error('useErp must be used inside ErpProvider');
  return ctx;
}
