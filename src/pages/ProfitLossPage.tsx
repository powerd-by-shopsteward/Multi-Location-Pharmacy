import React, { useMemo, useState } from 'react';
import {
  Building2,
  Calendar,
  Download,
  IndianRupee,
  Layers,
  PackageMinus,
  ShoppingBag,
  Store,
  TrendingDown,
  TrendingUp,
  Truck,
  Wallet,
} from 'lucide-react';
import type { BranchExpense, ExpenseCategory } from '../types/erp';
import { useErp } from '../store/erpStore';
import { exportToCsv, formatINR, round2 } from '../lib/gst';

type DatePreset = 'all' | 'today' | 'this_month' | 'last_30' | 'fy_26_27' | 'custom';
type OverheadMode = 'separate_hq' | 'split_shops';
type ExpenseBasis = 'all' | 'paid';

const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  salary: 'Staff Salaries & Wages',
  rent: 'Shop / Godown Rent',
  electricity_water: 'Electricity & Water Bills',
  internet_software: 'Internet, Phone & Software',
  maintenance: 'Repairs & Cold-Chain Service',
  transport_delivery: 'Transport, Fuel & Dispatch',
  packaging_supplies: 'Carry Bags & Supplies',
  other: 'Miscellaneous',
};

function toDateOnly(isoOrDate: string): string {
  if (!isoOrDate) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)) return isoOrDate;
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return isoOrDate.slice(0, 10);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getLocalToday(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function shiftDays(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

interface BranchPnlMetrics {
  id: string;
  code: string;
  name: string;
  type: 'shop' | 'godown_hq' | 'consolidated';
  isActive: boolean;
  invoiceCount: number;
  grossSalesInclGst: number;
  returnsInclGst: number;
  netSalesInclGst: number;
  outputGst: number;
  netTaxableSales: number;
  cogs: number;
  grossProfit: number;
  grossMarginPct: number;
  writeOffLoss: number;
  directExpenses: number;
  paidExpenses: number;
  pendingExpenses: number;
  allocatedOverhead: number;
  totalExpenses: number;
  netProfit: number;
  netMarginPct: number;
  purchasesTaxable: number;
  purchasesGst: number;
  purchasesNet: number;
  expenseByCategory: Record<ExpenseCategory, number>;
}

function emptyCategoryMap(): Record<ExpenseCategory, number> {
  return {
    salary: 0,
    rent: 0,
    electricity_water: 0,
    internet_software: 0,
    maintenance: 0,
    transport_delivery: 0,
    packaging_supplies: 0,
    other: 0,
  };
}

export const ProfitLossPage: React.FC = () => {
  const {
    locations,
    activeLocationId,
    setActiveLocationId,
    invoices,
    purchases,
    batches,
    adjustments,
    expenses,
    getItemById,
    pushToast,
  } = useErp();

  const today = useMemo(() => getLocalToday(), []);
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [customFrom, setCustomFrom] = useState<string>(() => shiftDays(-30));
  const [customTo, setCustomTo] = useState<string>(() => getLocalToday());
  const [expenseBasis, setExpenseBasis] = useState<ExpenseBasis>('all');
  const [overheadMode, setOverheadMode] = useState<OverheadMode>('separate_hq');
  const [focusedScopeId, setFocusedScopeId] = useState<string>('consolidated');

  // Keep focused waterfall synced if Admin switches top-bar branch dropdown
  const effectiveFocusId = useMemo(() => {
    if (activeLocationId !== 'all') {
      const loc = locations.find((l) => l.id === activeLocationId);
      if (loc?.location_type === 'godown') return 'godown_hq';
      if (loc) return loc.id;
    }
    return focusedScopeId;
  }, [activeLocationId, locations, focusedScopeId]);

  const dateRange = useMemo<{ from: string; to: string } | null>(() => {
    if (datePreset === 'all') return null;
    if (datePreset === 'today') return { from: today, to: today };
    if (datePreset === 'this_month') {
      return { from: `${today.slice(0, 7)}-01`, to: today };
    }
    if (datePreset === 'last_30') {
      return { from: shiftDays(-30), to: today };
    }
    if (datePreset === 'fy_26_27') {
      return { from: '2026-04-01', to: '2027-03-31' };
    }
    return {
      from: customFrom || '2000-01-01',
      to: customTo || '2099-12-31',
    };
  }, [datePreset, today, customFrom, customTo]);

  const inRange = (dateStr: string): boolean => {
    if (!dateRange) return true;
    const d = toDateOnly(dateStr);
    if (!d) return true;
    return d >= dateRange.from && d <= dateRange.to;
  };

  const batchLookup = useMemo(() => {
    const map = new Map<string, (typeof batches)[number]>();
    for (const b of batches) map.set(b.id, b);
    return map;
  }, [batches]);

  const shops = useMemo(
    () => locations.filter((l) => l.location_type === 'shop'),
    [locations]
  );
  const godown = useMemo(
    () => locations.find((l) => l.location_type === 'godown') ?? null,
    [locations]
  );

  // Scoped records in date range
  const filteredInvoices = useMemo(
    () => invoices.filter((inv) => inRange(inv.invoice_date)),
    [invoices, dateRange]
  );
  const filteredPurchases = useMemo(
    () => purchases.filter((p) => inRange(p.invoice_date)),
    [purchases, dateRange]
  );
  const filteredAdjustments = useMemo(
    () => adjustments.filter((a) => inRange(a.created_at)),
    [adjustments, dateRange]
  );
  const filteredExpenses = useMemo(
    () =>
      expenses.filter(
        (e) =>
          inRange(e.expense_date) &&
          (expenseBasis === 'all' ? true : e.payment_status === 'paid')
      ),
    [expenses, dateRange, expenseBasis]
  );

  // Compute P&L for every branch + Godown/HQ + Overall Consolidated
  const { consolidated, shopRows, godownHqRow } = useMemo(() => {
    const shopIdSet = new Set(shops.map((s) => s.id));

    const computeSalesAndCogs = (locIds: Set<string> | null) => {
      let invoiceCount = 0;
      let grossSalesInclGst = 0;
      let returnsInclGst = 0;
      let outputGst = 0;
      let cogs = 0;

      for (const inv of filteredInvoices) {
        if (locIds && !locIds.has(inv.location_id)) continue;
        invoiceCount += 1;
        const isReturn = inv.doc_type === 'return' || inv.doc_type === 'credit_note';
        const sign = isReturn ? -1 : 1;

        if (isReturn) {
          returnsInclGst += inv.grand_total;
        } else {
          grossSalesInclGst += inv.grand_total;
        }
        outputGst += sign * (inv.cgst_total + inv.sgst_total);

        for (const line of inv.items) {
          const b = batchLookup.get(line.batch_id);
          const unitCost = b?.purchase_rate ?? round2(line.final_sale_rate * 0.7);
          cogs += sign * unitCost * line.qty_packs;
        }
      }

      const netSalesInclGst = round2(grossSalesInclGst - returnsInclGst);
      const netTaxableSales = round2(netSalesInclGst - outputGst);
      const roundedCogs = round2(cogs);
      const grossProfit = round2(netTaxableSales - roundedCogs);
      const grossMarginPct =
        netTaxableSales > 0 ? round2((grossProfit / netTaxableSales) * 100) : 0;

      return {
        invoiceCount,
        grossSalesInclGst: round2(grossSalesInclGst),
        returnsInclGst: round2(returnsInclGst),
        netSalesInclGst,
        outputGst: round2(outputGst),
        netTaxableSales,
        cogs: roundedCogs,
        grossProfit,
        grossMarginPct,
      };
    };

    const computeWriteOffs = (locIds: Set<string> | null) => {
      let loss = 0;
      for (const adj of filteredAdjustments) {
        if (locIds && !locIds.has(adj.location_id)) continue;
        if (adj.reason === 'damage' || adj.reason === 'expiry' || adj.reason === 'physical_count') {
          const b = batchLookup.get(adj.batch_id);
          const cost = b?.purchase_rate ?? 0;
          // Negative delta reduces stock => positive financial loss
          loss += -adj.qty_delta * cost;
        }
      }
      return round2(Math.max(0, loss));
    };

    const computeExpenses = (predicate: (e: BranchExpense) => boolean) => {
      let total = 0;
      let paid = 0;
      let pending = 0;
      const byCat = emptyCategoryMap();

      for (const exp of filteredExpenses) {
        if (!predicate(exp)) continue;
        total += exp.amount;
        if (exp.payment_status === 'paid') paid += exp.amount;
        else pending += exp.amount;
        byCat[exp.category] = round2((byCat[exp.category] ?? 0) + exp.amount);
      }
      return {
        total: round2(total),
        paid: round2(paid),
        pending: round2(pending),
        byCat,
      };
    };

    // Total Godown Purchases
    let purchasesTaxable = 0;
    let purchasesGst = 0;
    let purchasesNet = 0;
    for (const pur of filteredPurchases) {
      const sign = pur.entry_type === 'purchase_return' ? -1 : 1;
      const gst = pur.cgst_total + pur.sgst_total + pur.igst_total;
      purchasesGst += sign * gst;
      purchasesNet += sign * pur.net_total;
      purchasesTaxable += sign * (pur.net_total - gst);
    }

    // Godown + Shared HQ expenses & write-offs
    const hqLocIds = new Set<string>(godown ? [godown.id] : []);
    const hqSales = computeSalesAndCogs(hqLocIds);
    const hqWriteOff = computeWriteOffs(hqLocIds);
    const hqExp = computeExpenses(
      (e) => e.location_id === 'shared' || !shopIdSet.has(e.location_id)
    );
    const totalHqNetCost = round2(hqExp.total + hqWriteOff - hqSales.grossProfit);

    const activeShopsForSplit = shops.filter((s) => s.is_active);
    const splitTargets = activeShopsForSplit.length > 0 ? activeShopsForSplit : shops;
    const splitTargetIds = new Set(splitTargets.map((s) => s.id));
    const perShopOverhead =
      overheadMode === 'split_shops' && splitTargets.length > 0
        ? round2(hqExp.total / splitTargets.length)
        : 0;

    // Shop rows
    const computedShops: BranchPnlMetrics[] = shops.map((shop) => {
      const set = new Set([shop.id]);
      const sales = computeSalesAndCogs(set);
      const writeOffLoss = computeWriteOffs(set);
      const exp = computeExpenses((e) => e.location_id === shop.id);
      const allocatedOverhead =
        overheadMode === 'split_shops' && splitTargetIds.has(shop.id) ? perShopOverhead : 0;
      const totalExpenses = round2(exp.total + allocatedOverhead);
      const netProfit = round2(sales.grossProfit - writeOffLoss - totalExpenses);
      const netMarginPct =
        sales.netTaxableSales > 0 ? round2((netProfit / sales.netTaxableSales) * 100) : 0;

      return {
        id: shop.id,
        code: shop.code,
        name: shop.name,
        type: 'shop',
        isActive: shop.is_active,
        ...sales,
        writeOffLoss,
        directExpenses: exp.total,
        paidExpenses: exp.paid,
        pendingExpenses: exp.pending,
        allocatedOverhead,
        totalExpenses,
        netProfit,
        netMarginPct,
        purchasesTaxable: 0,
        purchasesGst: 0,
        purchasesNet: 0,
        expenseByCategory: exp.byCat,
      };
    });

    const godownRow: BranchPnlMetrics = {
      id: 'godown_hq',
      code: godown?.code ?? 'GDN',
      name: godown ? `${godown.name} + HQ Shared` : 'Central Godown + HQ Overhead',
      type: 'godown_hq',
      isActive: godown?.is_active ?? true,
      ...hqSales,
      writeOffLoss: hqWriteOff,
      directExpenses: hqExp.total,
      paidExpenses: hqExp.paid,
      pendingExpenses: hqExp.pending,
      allocatedOverhead: overheadMode === 'split_shops' ? round2(-hqExp.total) : 0,
      totalExpenses: hqExp.total,
      netProfit: round2(-totalHqNetCost),
      netMarginPct: 0,
      purchasesTaxable: round2(purchasesTaxable),
      purchasesGst: round2(purchasesGst),
      purchasesNet: round2(purchasesNet),
      expenseByCategory: hqExp.byCat,
    };

    // Overall Consolidated across ALL branches (shops + godown + shared HQ)
    const allSales = computeSalesAndCogs(null);
    const allWriteOffs = computeWriteOffs(null);
    const allExp = computeExpenses(() => true);
    const overallNetProfit = round2(allSales.grossProfit - allWriteOffs - allExp.total);
    const overallNetMargin =
      allSales.netTaxableSales > 0
        ? round2((overallNetProfit / allSales.netTaxableSales) * 100)
        : 0;

    const allRow: BranchPnlMetrics = {
      id: 'consolidated',
      code: 'ALL',
      name: 'Overall Consolidated (All Branches)',
      type: 'consolidated',
      isActive: true,
      ...allSales,
      writeOffLoss: allWriteOffs,
      directExpenses: allExp.total,
      paidExpenses: allExp.paid,
      pendingExpenses: allExp.pending,
      allocatedOverhead: 0,
      totalExpenses: allExp.total,
      netProfit: overallNetProfit,
      netMarginPct: overallNetMargin,
      purchasesTaxable: round2(purchasesTaxable),
      purchasesGst: round2(purchasesGst),
      purchasesNet: round2(purchasesNet),
      expenseByCategory: allExp.byCat,
    };

    return {
      consolidated: allRow,
      shopRows: computedShops,
      godownHqRow: godownRow,
    };
  }, [
    shops,
    godown,
    filteredInvoices,
    filteredPurchases,
    filteredAdjustments,
    filteredExpenses,
    batchLookup,
    overheadMode,
  ]);

  const focusedMetrics = useMemo<BranchPnlMetrics>(() => {
    if (effectiveFocusId === 'godown_hq') return godownHqRow;
    const foundShop = shopRows.find((s) => s.id === effectiveFocusId);
    if (foundShop) return foundShop;
    return consolidated;
  }, [effectiveFocusId, consolidated, shopRows, godownHqRow]);

  // Top Profitable Medicines for the focused scope (Overall or specific branch)
  const topMedicineMargins = useMemo(() => {
    const map = new Map<
      string,
      { itemId: string; name: string; packsSold: number; netSales: number; cogs: number; profit: number }
    >();
    const isSpecificShop = focusedMetrics.type === 'shop';
    const isGodown = focusedMetrics.type === 'godown_hq';

    for (const inv of filteredInvoices) {
      if (isSpecificShop && inv.location_id !== focusedMetrics.id) continue;
      if (isGodown && inv.location_id !== (godown?.id ?? 'loc-gdn')) continue;

      const sign = inv.doc_type === 'return' || inv.doc_type === 'credit_note' ? -1 : 1;
      for (const line of inv.items) {
        const item = getItemById(line.item_id);
        const batch = batchLookup.get(line.batch_id);
        const lineCogs = sign * (batch?.purchase_rate ?? line.final_sale_rate * 0.7) * line.qty_packs;
        const lineTaxable = sign * line.taxable_value;
        const existing = map.get(line.item_id) ?? {
          itemId: line.item_id,
          name: item?.name ?? 'Medicine',
          packsSold: 0,
          netSales: 0,
          cogs: 0,
          profit: 0,
        };
        existing.packsSold = round2(existing.packsSold + sign * line.qty_packs);
        existing.netSales = round2(existing.netSales + lineTaxable);
        existing.cogs = round2(existing.cogs + lineCogs);
        existing.profit = round2(existing.netSales - existing.cogs);
        map.set(line.item_id, existing);
      }
    }

    return Array.from(map.values())
      .sort((a, b) => b.profit - a.profit)
      .slice(0, 6);
  }, [filteredInvoices, focusedMetrics, godown, getItemById, batchLookup]);

  const handleExportCsv = () => {
    const headers = [
      'Branch Code',
      'Branch Name',
      'Invoices',
      'Gross Sales (Incl GST)',
      'Sales Returns',
      'Net Sales (Ex GST)',
      'Output GST',
      'COGS (Sold Batch PTR)',
      'Gross Profit',
      'Gross Margin %',
      'Damage/Expiry Write-Offs',
      'Direct Expenses',
      'Allocated HQ Overhead',
      'Total Expenses',
      'Net Profit (After Expenses)',
      'Net Margin %',
      'Godown Purchases (Net)',
    ];

    const rows: Array<Array<string | number>> = [...shopRows, godownHqRow, consolidated].map((r) => [
      r.code,
      r.name,
      r.invoiceCount,
      r.grossSalesInclGst,
      r.returnsInclGst,
      r.netTaxableSales,
      r.outputGst,
      r.cogs,
      r.grossProfit,
      `${r.grossMarginPct}%`,
      r.writeOffLoss,
      r.directExpenses,
      r.allocatedOverhead,
      r.totalExpenses,
      r.netProfit,
      `${r.netMarginPct}%`,
      r.purchasesNet,
    ]);

    exportToCsv(`MediStore_Profit_And_Loss_${today}.csv`, headers, rows);
    pushToast('Exported Consolidated & Branch-Wise Profit & Loss CSV.', 'success');
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#111827] tracking-tight">
            Profit &amp; Loss Statement (Overall &amp; Branch-Wise)
          </h1>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Track net sales, distributor purchases, COGS (batch PTR), gross margin, operating expenses, and net profit after expenses.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5B5BD6] hover:bg-[#4A4AC4] text-white text-xs font-semibold transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          Export P&amp;L CSV
        </button>
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white border border-[#E9EAF0] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[#6B7280] font-medium mr-1">
            <Calendar className="w-3.5 h-3.5" /> Period:
          </span>
          {(
            [
              ['all', 'All Time'],
              ['today', 'Today'],
              ['this_month', 'This Month'],
              ['last_30', 'Last 30 Days'],
              ['fy_26_27', 'FY 26-27'],
              ['custom', 'Custom'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setDatePreset(id)}
              className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                datePreset === id
                  ? 'bg-[#5B5BD6] text-white'
                  : 'bg-[#F7F7FB] text-[#4B5563] hover:text-[#111827]'
              }`}
            >
              {label}
            </button>
          ))}

          {datePreset === 'custom' && (
            <div className="flex items-center gap-1.5 ml-1">
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="px-2.5 py-1 border border-[#E9EAF0] rounded-lg text-xs"
              />
              <span className="text-[#9CA3AF]">to</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="px-2.5 py-1 border border-[#E9EAF0] rounded-lg text-xs"
              />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Expense Inclusion Basis"
            value={expenseBasis}
            onChange={(e) => setExpenseBasis(e.target.value as ExpenseBasis)}
            className="px-3 py-1.5 rounded-lg border border-[#E9EAF0] bg-[#F7F7FB] font-medium text-[#111827] focus:outline-none"
          >
            <option value="all">Expenses: Paid + Pending</option>
            <option value="paid">Expenses: Paid Only</option>
          </select>

          <select
            aria-label="Godown and HQ Overhead Allocation"
            value={overheadMode}
            onChange={(e) => setOverheadMode(e.target.value as OverheadMode)}
            className="px-3 py-1.5 rounded-lg border border-[#E9EAF0] bg-[#F7F7FB] font-medium text-[#111827] focus:outline-none"
          >
            <option value="separate_hq">Godown/HQ Overhead: Separate Row</option>
            <option value="split_shops">Godown/HQ Overhead: Split Across Shops</option>
          </select>
        </div>
      </div>

      {/* Overall Consolidated P&L KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        {/* Net Profit Highlight Card */}
        <div
          className={`rounded-2xl p-5 text-white relative overflow-hidden ${
            consolidated.netProfit >= 0
              ? 'bg-gradient-to-br from-[#5B5BD6] to-[#4646B5]'
              : 'bg-gradient-to-br from-[#B91C1C] to-[#991B1B]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-white/85">
              Overall Net Profit
            </span>
            <span className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center">
              {consolidated.netProfit >= 0 ? (
                <TrendingUp className="w-4 h-4 text-white" />
              ) : (
                <TrendingDown className="w-4 h-4 text-white" />
              )}
            </span>
          </div>
          <div className="text-2xl font-bold tabular-nums mt-2.5">
            {formatINR(consolidated.netProfit)}
          </div>
          <div className="text-[11px] text-white/85 mt-1.5">
            After all expenses · Net margin{' '}
            <span className="font-semibold text-white">{consolidated.netMarginPct}%</span>
          </div>
        </div>

        {/* Net Sales (ex-GST) */}
        <div className="bg-white border border-[#E9EAF0] rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#6B7280]">Net Sales (ex-GST)</span>
            <span className="w-8 h-8 rounded-full bg-[#EEEEFB] flex items-center justify-center">
              <IndianRupee className="w-4 h-4 text-[#5B5BD6]" />
            </span>
          </div>
          <div className="text-2xl font-bold text-[#111827] tabular-nums mt-2.5">
            {formatINR(consolidated.netTaxableSales)}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-1.5">
            Gross billed: {formatINR(consolidated.grossSalesInclGst)} · {consolidated.invoiceCount} bills
          </div>
        </div>

        {/* Gross Profit */}
        <div className="bg-white border border-[#E9EAF0] rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#6B7280]">Gross Profit</span>
            <span className="w-8 h-8 rounded-full bg-emerald-50 flex items-center justify-center">
              <Layers className="w-4 h-4 text-emerald-600" />
            </span>
          </div>
          <div className="text-2xl font-bold text-emerald-700 tabular-nums mt-2.5">
            {formatINR(consolidated.grossProfit)}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-1.5">
            Margin: <span className="font-semibold text-[#111827]">{consolidated.grossMarginPct}%</span> · COGS {formatINR(consolidated.cogs)}
          </div>
        </div>

        {/* Godown Purchases */}
        <div className="bg-white border border-[#E9EAF0] rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#6B7280]">Godown Purchases</span>
            <span className="w-8 h-8 rounded-full bg-indigo-50 flex items-center justify-center">
              <Truck className="w-4 h-4 text-indigo-600" />
            </span>
          </div>
          <div className="text-2xl font-bold text-[#111827] tabular-nums mt-2.5">
            {formatINR(consolidated.purchasesNet)}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-1.5">
            Taxable: {formatINR(consolidated.purchasesTaxable)} · Input GST {formatINR(consolidated.purchasesGst)}
          </div>
        </div>

        {/* Operating Expenses + Write-offs */}
        <div className="bg-white border border-[#E9EAF0] rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#6B7280]">Expenses &amp; Write-Offs</span>
            <span className="w-8 h-8 rounded-full bg-amber-50 flex items-center justify-center">
              <Wallet className="w-4 h-4 text-amber-600" />
            </span>
          </div>
          <div className="text-2xl font-bold text-[#111827] tabular-nums mt-2.5">
            {formatINR(round2(consolidated.totalExpenses + consolidated.writeOffLoss))}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-1.5">
            OpEx {formatINR(consolidated.totalExpenses)} · Write-offs {formatINR(consolidated.writeOffLoss)}
          </div>
        </div>
      </div>

      {/* Branch-Wise Profit & Loss Comparison Table */}
      <div className="bg-white border border-[#E9EAF0] rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E9EAF0] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#111827]">
              Branch-Wise Profit &amp; Loss Breakdown
            </h2>
            <p className="text-[11px] text-[#6B7280] mt-0.5">
              Click any branch row to inspect its detailed income, expense categories, and top profitable medicines below.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setFocusedScopeId('consolidated');
              if (activeLocationId !== 'all') setActiveLocationId('all');
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              effectiveFocusId === 'consolidated'
                ? 'border-[#5B5BD6] bg-[#EEEEFB] text-[#5B5BD6]'
                : 'border-[#E9EAF0] text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            View Consolidated Waterfall
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-[#F7F7FB] text-[#6B7280] border-b border-[#E9EAF0]">
                <th className="py-3 px-4 font-semibold">Branch</th>
                <th className="py-3 px-3 font-semibold text-right">Bills</th>
                <th className="py-3 px-3 font-semibold text-right">Gross Sales (incl. GST)</th>
                <th className="py-3 px-3 font-semibold text-right">Net Sales (ex-GST)</th>
                <th className="py-3 px-3 font-semibold text-right">COGS (PTR)</th>
                <th className="py-3 px-3 font-semibold text-right">Gross Profit</th>
                <th className="py-3 px-3 font-semibold text-right">Write-Offs</th>
                <th className="py-3 px-3 font-semibold text-right">Direct Expenses</th>
                {overheadMode === 'split_shops' && (
                  <th className="py-3 px-3 font-semibold text-right">HQ Overhead Split</th>
                )}
                <th className="py-3 px-4 font-semibold text-right">Net Profit (After Exp.)</th>
              </tr>
            </thead>
            <tbody>
              {shopRows.map((row) => {
                const isSelected = effectiveFocusId === row.id;
                return (
                  <tr
                    key={row.id}
                    onClick={() => {
                      setFocusedScopeId(row.id);
                      setActiveLocationId(row.id);
                    }}
                    className={`border-b border-[#E9EAF0] cursor-pointer transition-colors ${
                      isSelected ? 'bg-[#EEEEFB]/60' : 'hover:bg-[#F7F7FB]'
                    }`}
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <span className="w-7 h-7 rounded-lg bg-[#EEEEFB] text-[#5B5BD6] flex items-center justify-center shrink-0">
                          <Store className="w-3.5 h-3.5" />
                        </span>
                        <div>
                          <div className="font-semibold text-[#111827] flex items-center gap-1.5">
                            <span>{row.code}</span>
                            <span>·</span>
                            <span>{row.name}</span>
                            {!row.isActive && (
                              <span className="text-[10px] text-amber-700 font-semibold">(Paused)</span>
                            )}
                          </div>
                          {row.pendingExpenses > 0 && (
                            <div className="text-[10px] text-amber-700">
                              Includes {formatINR(row.pendingExpenses)} pending dues
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-[#4B5563]">
                      {row.invoiceCount}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-[#4B5563]">
                      {formatINR(row.grossSalesInclGst)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums font-medium text-[#111827]">
                      {formatINR(row.netTaxableSales)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-[#6B7280]">
                      {formatINR(row.cogs)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums">
                      <div className="font-semibold text-emerald-700">{formatINR(row.grossProfit)}</div>
                      <div className="text-[10px] text-[#6B7280]">{row.grossMarginPct}%</div>
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-[#6B7280]">
                      {row.writeOffLoss > 0 ? `-${formatINR(row.writeOffLoss)}` : '₹0.00'}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-[#111827]">
                      {formatINR(row.directExpenses)}
                    </td>
                    {overheadMode === 'split_shops' && (
                      <td className="py-3 px-3 text-right tabular-nums text-[#6B7280]">
                        {formatINR(row.allocatedOverhead)}
                      </td>
                    )}
                    <td className="py-3 px-4 text-right tabular-nums">
                      <div
                        className={`font-bold ${
                          row.netProfit >= 0 ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {formatINR(row.netProfit)}
                      </div>
                      <div className="text-[10px] text-[#6B7280]">{row.netMarginPct}% margin</div>
                    </td>
                  </tr>
                );
              })}

              {/* Central Godown & HQ Overhead Row */}
              <tr
                onClick={() => {
                  setFocusedScopeId('godown_hq');
                  if (godown) setActiveLocationId(godown.id);
                }}
                className={`border-b border-[#E9EAF0] cursor-pointer transition-colors ${
                  effectiveFocusId === 'godown_hq' ? 'bg-[#EEEEFB]/60' : 'hover:bg-[#F7F7FB]'
                }`}
              >
                <td className="py-3 px-4">
                  <div className="flex items-center gap-2">
                    <span className="w-7 h-7 rounded-lg bg-slate-100 text-[#1E1E3A] flex items-center justify-center shrink-0">
                      <Building2 className="w-3.5 h-3.5" />
                    </span>
                    <div>
                      <div className="font-semibold text-[#111827]">
                        {godownHqRow.code} · {godownHqRow.name}
                      </div>
                      <div className="text-[10px] text-[#6B7280]">
                        Purchases: {formatINR(godownHqRow.purchasesNet)} (inventory asset, not expensed until sold)
                      </div>
                    </div>
                  </div>
                </td>
                <td className="py-3 px-3 text-right tabular-nums text-[#9CA3AF]">—</td>
                <td className="py-3 px-3 text-right tabular-nums text-[#9CA3AF]">
                  {godownHqRow.grossSalesInclGst > 0 ? formatINR(godownHqRow.grossSalesInclGst) : '—'}
                </td>
                <td className="py-3 px-3 text-right tabular-nums text-[#9CA3AF]">
                  {godownHqRow.netTaxableSales > 0 ? formatINR(godownHqRow.netTaxableSales) : '—'}
                </td>
                <td className="py-3 px-3 text-right tabular-nums text-[#9CA3AF]">
                  {godownHqRow.cogs > 0 ? formatINR(godownHqRow.cogs) : '—'}
                </td>
                <td className="py-3 px-3 text-right tabular-nums text-[#9CA3AF]">
                  {godownHqRow.grossProfit !== 0 ? formatINR(godownHqRow.grossProfit) : '—'}
                </td>
                <td className="py-3 px-3 text-right tabular-nums text-[#6B7280]">
                  {godownHqRow.writeOffLoss > 0 ? `-${formatINR(godownHqRow.writeOffLoss)}` : '₹0.00'}
                </td>
                <td className="py-3 px-3 text-right tabular-nums text-[#111827]">
                  {formatINR(godownHqRow.directExpenses)}
                </td>
                {overheadMode === 'split_shops' && (
                  <td className="py-3 px-3 text-right tabular-nums text-emerald-700">
                    {formatINR(godownHqRow.allocatedOverhead)}
                  </td>
                )}
                <td className="py-3 px-4 text-right tabular-nums">
                  <div
                    className={`font-bold ${
                      overheadMode === 'split_shops'
                        ? 'text-[#6B7280]'
                        : godownHqRow.netProfit >= 0
                          ? 'text-emerald-700'
                          : 'text-red-600'
                    }`}
                  >
                    {overheadMode === 'split_shops'
                      ? formatINR(round2(-godownHqRow.writeOffLoss))
                      : formatINR(godownHqRow.netProfit)}
                  </div>
                  <div className="text-[10px] text-[#6B7280]">
                    {overheadMode === 'split_shops' ? 'Allocated to shops' : 'Hub & HQ overhead'}
                  </div>
                </td>
              </tr>
            </tbody>
            <tfoot>
              <tr className="bg-[#1E1E3A] text-white font-semibold">
                <td className="py-3.5 px-4">
                  ALL · Overall Consolidated Total
                </td>
                <td className="py-3.5 px-3 text-right tabular-nums">
                  {consolidated.invoiceCount}
                </td>
                <td className="py-3.5 px-3 text-right tabular-nums">
                  {formatINR(consolidated.grossSalesInclGst)}
                </td>
                <td className="py-3.5 px-3 text-right tabular-nums">
                  {formatINR(consolidated.netTaxableSales)}
                </td>
                <td className="py-3.5 px-3 text-right tabular-nums">
                  {formatINR(consolidated.cogs)}
                </td>
                <td className="py-3.5 px-3 text-right tabular-nums text-emerald-300">
                  {formatINR(consolidated.grossProfit)} ({consolidated.grossMarginPct}%)
                </td>
                <td className="py-3.5 px-3 text-right tabular-nums">
                  {consolidated.writeOffLoss > 0 ? `-${formatINR(consolidated.writeOffLoss)}` : '₹0.00'}
                </td>
                <td className="py-3.5 px-3 text-right tabular-nums">
                  {formatINR(consolidated.totalExpenses)}
                </td>
                {overheadMode === 'split_shops' && (
                  <td className="py-3.5 px-3 text-right tabular-nums text-white/70">₹0.00</td>
                )}
                <td className="py-3.5 px-4 text-right tabular-nums">
                  <span
                    className={
                      consolidated.netProfit >= 0 ? 'text-emerald-300' : 'text-rose-300'
                    }
                  >
                    {formatINR(consolidated.netProfit)}
                  </span>
                  <span className="block text-[10px] font-normal text-white/75">
                    {consolidated.netMarginPct}% net margin
                  </span>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Detailed P&L Waterfall + Top Profitable Medicines */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Detailed P&L Statement */}
        <div className="lg:col-span-7 bg-white border border-[#E9EAF0] rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E9EAF0]">
            <div>
              <h3 className="text-sm font-bold text-[#111827]">
                Detailed P&amp;L Statement · {focusedMetrics.code} ({focusedMetrics.name})
              </h3>
              <p className="text-[11px] text-[#6B7280] mt-0.5">
                Step-by-step calculation from sales and batch PTR cost to final profit after expenses
              </p>
            </div>
            <select
              aria-label="Inspect Branch P&L Statement"
              value={effectiveFocusId}
              onChange={(e) => {
                const v = e.target.value;
                setFocusedScopeId(v);
                if (v === 'consolidated') setActiveLocationId('all');
                else if (v === 'godown_hq' && godown) setActiveLocationId(godown.id);
                else setActiveLocationId(v);
              }}
              className="px-3 py-1.5 rounded-lg border border-[#E9EAF0] bg-[#F7F7FB] text-xs font-semibold text-[#111827]"
            >
              <option value="consolidated">Overall Consolidated (All Branches)</option>
              {shopRows.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} · {s.name}
                </option>
              ))}
              <option value="godown_hq">{godownHqRow.code} · {godownHqRow.name}</option>
            </select>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex justify-between py-1.5">
              <span className="text-[#4B5563]">Gross Billed Sales (incl. GST)</span>
              <span className="font-medium tabular-nums text-[#111827]">
                {formatINR(focusedMetrics.grossSalesInclGst)}
              </span>
            </div>
            <div className="flex justify-between py-1.5">
              <span className="text-[#4B5563]">Less: Sales Returns / Credit Notes</span>
              <span className="font-medium tabular-nums text-red-600">
                -{formatINR(focusedMetrics.returnsInclGst)}
              </span>
            </div>
            <div className="flex justify-between py-1.5">
              <span className="text-[#4B5563]">Less: Output GST Collected (CGST + SGST)</span>
              <span className="font-medium tabular-nums text-[#6B7280]">
                -{formatINR(focusedMetrics.outputGst)}
              </span>
            </div>
            <div className="flex justify-between py-2 border-t border-b border-[#E9EAF0] bg-[#F7F7FB] px-3 rounded-lg font-semibold">
              <span className="text-[#111827]">Net Taxable Sales Revenue</span>
              <span className="tabular-nums text-[#111827]">
                {formatINR(focusedMetrics.netTaxableSales)}
              </span>
            </div>

            <div className="flex justify-between py-1.5 pt-2">
              <span className="text-[#4B5563]">
                Less: Cost of Goods Sold (COGS at Batch PTR)
              </span>
              <span className="font-medium tabular-nums text-red-600">
                -{formatINR(focusedMetrics.cogs)}
              </span>
            </div>

            <div className="flex justify-between py-2 border-t border-b border-emerald-200 bg-emerald-50/70 px-3 rounded-lg font-bold">
              <span className="text-emerald-900">
                Gross Profit ({focusedMetrics.grossMarginPct}%)
              </span>
              <span className="tabular-nums text-emerald-700">
                {formatINR(focusedMetrics.grossProfit)}
              </span>
            </div>

            <div className="flex justify-between py-1.5 pt-2">
              <span className="text-[#4B5563] inline-flex items-center gap-1.5">
                <PackageMinus className="w-3.5 h-3.5 text-amber-600" />
                Less: Damage, Expiry &amp; Stock Write-Offs
              </span>
              <span className="font-medium tabular-nums text-red-600">
                -{formatINR(focusedMetrics.writeOffLoss)}
              </span>
            </div>

            {/* Operating Expenses itemized */}
            <div className="pt-2 border-t border-[#E9EAF0] space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#6B7280]">
                Operating Expenses Breakdown
              </div>
              {(Object.keys(EXPENSE_CATEGORY_LABELS) as ExpenseCategory[]).map((cat) => {
                const amt = focusedMetrics.expenseByCategory[cat] ?? 0;
                if (amt === 0) return null;
                return (
                  <div key={cat} className="flex justify-between py-1 pl-2 text-[#4B5563]">
                    <span>{EXPENSE_CATEGORY_LABELS[cat]}</span>
                    <span className="tabular-nums text-red-600">-{formatINR(amt)}</span>
                  </div>
                );
              })}
              {focusedMetrics.allocatedOverhead > 0 && (
                <div className="flex justify-between py-1 pl-2 text-[#4B5563]">
                  <span>Allocated Godown &amp; HQ Shared Overhead</span>
                  <span className="tabular-nums text-red-600">
                    -{formatINR(focusedMetrics.allocatedOverhead)}
                  </span>
                </div>
              )}
              {focusedMetrics.totalExpenses === 0 && (
                <div className="text-[11px] text-[#9CA3AF] italic pl-2">
                  No operating expenses recorded in this period.
                </div>
              )}
            </div>

            <div
              className={`flex justify-between items-center py-3 px-4 rounded-xl font-bold text-sm mt-2 ${
                focusedMetrics.netProfit >= 0
                  ? 'bg-[#1E1E3A] text-white'
                  : 'bg-red-700 text-white'
              }`}
            >
              <span>
                Net Profit After Expenses ({focusedMetrics.netMarginPct}% margin)
              </span>
              <span className="tabular-nums text-base">
                {formatINR(focusedMetrics.netProfit)}
              </span>
            </div>
          </div>
        </div>

        {/* Right: Top Profitable Medicines + Purchases Context */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white border border-[#E9EAF0] rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#111827] inline-flex items-center gap-1.5">
                <ShoppingBag className="w-4 h-4 text-[#5B5BD6]" />
                Top Margin Medicines ({focusedMetrics.code})
              </h3>
              <span className="text-[11px] text-[#6B7280]">Net Sales − PTR</span>
            </div>

            {topMedicineMargins.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#9CA3AF]">
                No medicine sales recorded for this selection yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {topMedicineMargins.map((m) => {
                  const pct = m.netSales > 0 ? round2((m.profit / m.netSales) * 100) : 0;
                  return (
                    <div
                      key={m.itemId}
                      className="p-3 rounded-xl bg-[#F7F7FB] border border-[#E9EAF0] flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[#111827] truncate">{m.name}</div>
                        <div className="text-[11px] text-[#6B7280] mt-0.5 tabular-nums">
                          Sold: {m.packsSold} · Sales {formatINR(m.netSales)} · PTR {formatINR(m.cogs)}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div
                          className={`font-bold tabular-nums ${
                            m.profit >= 0 ? 'text-emerald-700' : 'text-red-600'
                          }`}
                        >
                          {formatINR(m.profit)}
                        </div>
                        <div className="text-[10px] text-[#6B7280]">{pct}%</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Purchases vs COGS Accounting Note */}
          <div className="bg-[#EEEEFB]/60 border border-[#5B5BD6]/20 rounded-2xl p-5 text-xs space-y-2">
            <div className="font-bold text-[#111827]">
              Purchases vs. COGS Summary ({dateRange ? `${dateRange.from} to ${dateRange.to}` : 'All Time'})
            </div>
            <div className="flex justify-between text-[#4B5563]">
              <span>Total Godown Purchases (GRNs net of returns):</span>
              <span className="font-semibold text-[#111827] tabular-nums">
                {formatINR(consolidated.purchasesNet)}
              </span>
            </div>
            <div className="flex justify-between text-[#4B5563]">
              <span>Input GST Credit on Purchases:</span>
              <span className="font-semibold text-[#111827] tabular-nums">
                {formatINR(consolidated.purchasesGst)}
              </span>
            </div>
            <div className="flex justify-between text-[#4B5563]">
              <span>COGS of Medicines Actually Sold:</span>
              <span className="font-semibold text-[#111827] tabular-nums">
                {formatINR(consolidated.cogs)}
              </span>
            </div>
            <p className="text-[11px] text-[#6B7280] pt-1 leading-relaxed">
              Unsold medicines in Godown and Shops remain inventory assets until billed, so Gross Profit always reflects true margin on sold stock.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
