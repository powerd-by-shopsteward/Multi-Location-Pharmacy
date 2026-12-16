import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CreditCard,
  FileText,
  Hourglass,
  Package,
  Phone,
  Plus,
  Search,
  Wallet,
} from 'lucide-react';
import type { AppPage, SalesInvoice } from '../types/erp';
import { useErp } from '../store/erpStore';
import { formatINR, formatQty, getExpiryStatus } from '../lib/gst';
import { ThermalReceiptModal } from '../components/ThermalReceiptModal';

interface DashboardProps {
  onNavigate: (page: AppPage) => void;
  globalSearch: string;
}

export const Dashboard: React.FC<DashboardProps> = ({ onNavigate, globalSearch }) => {
  const {
    session,
    isAdminSession,
    isAllBranchesView,
    activeLocationId,
    locations,
    items,
    batches,
    stock,
    invoices,
    purchases,
    transfers,
    getItemById,
    getLocationById,
  } = useErp();

  const selectedLocation =
    isAllBranchesView || activeLocationId === 'all'
      ? null
      : getLocationById(activeLocationId) ?? locations[0] ?? null;

  const isGodownUser = session?.assignedLocationCode === 'GDN';
  const isGodownView = isGodownUser || selectedLocation?.location_type === 'godown';

  // Scope invoices to active branch unless Admin has selected All Branches
  const scopedInvoices = useMemo(() => {
    if (isAllBranchesView) return invoices;
    return invoices.filter((inv) => inv.location_id === activeLocationId);
  }, [invoices, isAllBranchesView, activeLocationId]);

  const [customerFilter, setCustomerFilter] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | '7d'>('all');
  const [localSearch, setLocalSearch] = useState('');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>('');
  const [printInvoice, setPrintInvoice] = useState<SalesInvoice | null>(null);

  const uniqueCustomerNames = useMemo(
    () => Array.from(new Set(scopedInvoices.map((i) => i.customer_name))),
    [scopedInvoices]
  );

  const effectiveCustomerFilter =
    customerFilter === 'all' || uniqueCustomerNames.includes(customerFilter)
      ? customerFilter
      : 'all';

  const combinedSearch = (localSearch || globalSearch).trim().toLowerCase();

  const filteredInvoices = useMemo(() => {
    const now = Date.now();
    return scopedInvoices.filter((inv) => {
      if (effectiveCustomerFilter !== 'all' && inv.customer_name !== effectiveCustomerFilter)
        return false;
      if (paymentFilter !== 'all' && inv.payment_mode !== paymentFilter) return false;
      if (dateFilter === 'today') {
        const todayStr = new Date().toISOString().slice(0, 10);
        if (inv.invoice_date.slice(0, 10) !== todayStr) return false;
      } else if (dateFilter === '7d') {
        if (now - new Date(inv.invoice_date).getTime() > 7 * 24 * 3600 * 1000) return false;
      }
      if (!combinedSearch) return true;
      return (
        inv.invoice_no.toLowerCase().includes(combinedSearch) ||
        inv.customer_name.toLowerCase().includes(combinedSearch) ||
        inv.customer_phone.toLowerCase().includes(combinedSearch)
      );
    });
  }, [scopedInvoices, effectiveCustomerFilter, paymentFilter, dateFilter, combinedSearch]);

  const selectedInvoice =
    filteredInvoices.find((i) => i.id === selectedInvoiceId) ?? filteredInvoices[0] ?? null;

  // Scoped KPI Calculations
  const kpis = useMemo(() => {
    const scopedStock = isAllBranchesView
      ? stock
      : stock.filter((s) => s.location_id === activeLocationId);

    // Hero KPI: Sales for shops/all-branches, or Godown Stock Value for Godown
    const totalSales = scopedInvoices.reduce((acc, inv) => {
      const sign = inv.doc_type === 'return' || inv.doc_type === 'credit_note' ? -1 : 1;
      return acc + sign * inv.grand_total;
    }, 0);

    const godownLoc = locations.find((l) => l.location_type === 'godown');
    const godownValue = stock
      .filter((s) => s.location_id === godownLoc?.id)
      .reduce((acc, s) => {
        const b = batches.find((bat) => bat.id === s.batch_id);
        return acc + s.qty_on_hand * (b?.purchase_rate ?? 0);
      }, 0);

    const creditDue = scopedInvoices
      .filter((i) => i.payment_mode === 'credit')
      .reduce((acc, i) => acc + i.grand_total, 0);

    // Low stock count in scoped branch(es)
    const targetLocations = isAllBranchesView
      ? locations
      : locations.filter((l) => l.id === activeLocationId);

    let lowStockCount = 0;
    for (const loc of targetLocations) {
      const thresholdKey =
        loc.location_type === 'godown' ? 'reorder_level_godown' : 'reorder_level_shop';
      for (const item of items) {
        const qty = scopedStock
          .filter((s) => s.location_id === loc.id && s.item_id === item.id)
          .reduce((a, b) => a + b.qty_available, 0);
        if (qty <= item[thresholdKey]) lowStockCount += 1;
      }
    }

    // Near-expiry alerts in scoped branch(es)
    const expiryList: Array<{
      itemName: string;
      branchCode: string;
      batchNo: string;
      qty: number;
      status: ReturnType<typeof getExpiryStatus>;
    }> = [];

    for (const row of scopedStock) {
      if (row.qty_on_hand <= 0) continue;
      const b = batches.find((bat) => bat.id === row.batch_id);
      if (!b?.expiry_date) continue;
      const st = getExpiryStatus(b.expiry_date);
      if (st.tone === 'danger' || st.tone === 'warning') {
        expiryList.push({
          itemName: items.find((i) => i.id === row.item_id)?.name ?? 'Item',
          branchCode: locations.find((l) => l.id === row.location_id)?.code ?? '',
          batchNo: b.batch_no,
          qty: row.qty_on_hand,
          status: st,
        });
      }
    }
    expiryList.sort((a, b) => (a.status.days ?? 999) - (b.status.days ?? 999));

    const openTransfers = transfers.filter(
      (t) =>
        (t.status === 'requested' || t.status === 'approved' || t.status === 'dispatched') &&
        (isAllBranchesView || t.from_location_id === activeLocationId || t.to_location_id === activeLocationId)
    ).length;

    return {
      totalSales,
      godownValue,
      creditDue,
      lowStockCount,
      expiryList,
      openTransfers,
    };
  }, [
    isAllBranchesView,
    activeLocationId,
    stock,
    scopedInvoices,
    locations,
    batches,
    items,
    transfers,
  ]);

  const todayFormatted = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  // Top-selling or branch comparison data for bottom left card
  const analyticsRows = useMemo(() => {
    if (isAllBranchesView) {
      return locations
        .filter((l) => l.location_type === 'shop')
        .map((shop) => {
          const amt = invoices
            .filter((i) => i.location_id === shop.id)
            .reduce(
              (a, i) =>
                a + (i.doc_type === 'return' || i.doc_type === 'credit_note' ? -1 : 1) * i.grand_total,
              0
            );
          return {
            label: shop.name,
            sub: `${invoices.filter((i) => i.location_id === shop.id).length} bills`,
            value: amt,
          };
        });
    }
    if (isGodownView) {
      return purchases.slice(0, 4).map((p) => ({
        label: p.grn_no,
        sub: p.invoice_date,
        value: p.net_total,
      }));
    }
    // Shop-specific item revenue breakdown
    const map = new Map<string, number>();
    for (const inv of scopedInvoices) {
      const sign = inv.doc_type === 'return' || inv.doc_type === 'credit_note' ? -1 : 1;
      for (const line of inv.items) {
        const name = getItemById(line.item_id)?.name ?? 'Item';
        map.set(name, (map.get(name) ?? 0) + sign * line.line_total);
      }
    }
    return Array.from(map.entries())
      .filter(([, val]) => val > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([name, val]) => ({
        label: name,
        sub: selectedLocation?.code ?? '',
        value: val,
      }));
  }, [
    isAllBranchesView,
    isGodownView,
    locations,
    invoices,
    purchases,
    scopedInvoices,
    getItemById,
    selectedLocation?.code,
  ]);

  const maxAnalyticsVal = Math.max(1, ...analyticsRows.map((r) => r.value));

  return (
    <div className="space-y-6">
      {/* Page Title Row (Screenshot 3 style) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#111827]">
            {isAllBranchesView
              ? 'Financial Overview'
              : isGodownView
              ? 'Central Godown Overview'
              : `${selectedLocation?.name.split('—')[0].trim() ?? 'Store'} Overview`}
          </h1>
          <p className="text-xs text-[#6B7280] mt-0.5">
            {isAllBranchesView
              ? 'Monitor invoices, branch sales, and stock across your entire network.'
              : isGodownView
              ? 'Manage incoming supplier purchases, central stock, and shop dispatches.'
              : `Counter billing, invoices, and stock for ${selectedLocation?.name ?? ''}.`}
          </p>
        </div>

        <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-[#E9EAF0] text-xs font-medium text-[#374151]">
          <Calendar className="w-3.5 h-3.5 text-[#5B5BD6]" />
          <span className="tabular-nums">{todayFormatted}</span>
        </div>
      </div>

      {/* 4-Card KPI Strip (Hero Indigo + 3 Clean White Cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: Indigo Gradient Hero */}
        <div className="relative overflow-hidden rounded-2xl p-5 bg-gradient-to-br from-[#5B5BD6] to-[#4A4AC4] text-white shadow-sm">
          {/* Subtle decorative bar silhouette */}
          <div className="pointer-events-none absolute right-3 bottom-0 flex items-end gap-2 opacity-15">
            <div className="w-5 h-10 bg-white rounded-t" />
            <div className="w-5 h-16 bg-white rounded-t" />
            <div className="w-5 h-12 bg-white rounded-t" />
            <div className="w-5 h-20 bg-white rounded-t" />
          </div>

          <div className="relative flex items-center justify-between">
            <span className="text-xs font-medium text-white/85">
              {isGodownView
                ? 'Godown Stock Value'
                : isAllBranchesView
                ? 'Total Branch Sales'
                : `${selectedLocation?.code ?? 'Store'} Sales`}
            </span>
            <div className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center">
              <Wallet className="w-4 h-4 text-white" />
            </div>
          </div>

          <div className="relative mt-3 text-[26px] font-bold tracking-tight tabular-nums">
            {formatINR(isGodownView ? kpis.godownValue : kpis.totalSales)}
          </div>
          <div className="relative mt-2 text-[11px] text-white/80 tabular-nums">
            {isGodownView
              ? `${purchases.length} GRNs posted to Godown`
              : `${scopedInvoices.length} invoices recorded`}
          </div>
        </div>

        {/* Card 2 */}
        <div className="bg-white border border-[#E9EAF0] rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#6B7280]">
              {isGodownView ? 'Pending Dispatches' : 'Outstanding Credit'}
            </span>
            <div className="w-8 h-8 rounded-full bg-amber-50 flex items-center justify-center">
              <CreditCard className="w-4 h-4 text-amber-600" />
            </div>
          </div>
          <div className="mt-3 text-[26px] font-bold tracking-tight tabular-nums text-[#111827]">
            {isGodownView ? kpis.openTransfers : formatINR(kpis.creditDue)}
          </div>
          <div className="mt-2 text-[11px] text-[#6B7280] tabular-nums">
            {isGodownView
              ? 'Transfers waiting approval or dispatch'
              : `${kpis.openTransfers} active stock transfers`}
          </div>
        </div>

        {/* Card 3 */}
        <div className="bg-white border border-[#E9EAF0] rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#6B7280]">Low Stock</span>
            <div className="w-8 h-8 rounded-full bg-emerald-50 flex items-center justify-center">
              <Package className="w-4 h-4 text-emerald-600" />
            </div>
          </div>
          <div className="mt-3 text-[26px] font-bold tracking-tight tabular-nums text-[#111827]">
            {kpis.lowStockCount}
          </div>
          <div className="mt-2 text-[11px] text-[#6B7280]">
            Items below reorder threshold
          </div>
        </div>

        {/* Card 4 */}
        <div className="bg-white border border-[#E9EAF0] rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#6B7280]">Near Expiry</span>
            <div className="w-8 h-8 rounded-full bg-[#EEEEFB] flex items-center justify-center">
              <Hourglass className="w-4 h-4 text-[#5B5BD6]" />
            </div>
          </div>
          <div className="mt-3 text-[26px] font-bold tracking-tight tabular-nums text-[#111827]">
            {kpis.expiryList.length}
          </div>
          <div className="mt-2 text-[11px] text-[#6B7280]">
            Batches expired or within 90 days
          </div>
        </div>
      </div>

      {/* Clean Filter Bar (Screenshot 3 style) */}
      {!isGodownView && (
        <div className="bg-white border border-[#E9EAF0] rounded-2xl px-5 py-3.5 grid grid-cols-1 md:grid-cols-4 gap-4 items-center">
          <div className="md:border-r border-[#E9EAF0] md:pr-4">
            <div className="text-[11px] text-[#9CA3AF] font-medium">Customers</div>
            <select
              aria-label="Filter by customer"
              value={effectiveCustomerFilter}
              onChange={(e) => setCustomerFilter(e.target.value)}
              className="w-full text-xs font-semibold text-[#111827] bg-transparent focus:outline-none mt-0.5 cursor-pointer"
            >
              <option value="all">All customers</option>
              {uniqueCustomerNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:border-r border-[#E9EAF0] md:pr-4">
            <div className="text-[11px] text-[#9CA3AF] font-medium">Payment Status</div>
            <select
              aria-label="Filter by payment status"
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value)}
              className="w-full text-xs font-semibold text-[#111827] bg-transparent focus:outline-none mt-0.5 cursor-pointer"
            >
              <option value="all">All statuses</option>
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="card">Card</option>
              <option value="credit">Credit</option>
            </select>
          </div>

          <div className="md:border-r border-[#E9EAF0] md:pr-4">
            <div className="text-[11px] text-[#9CA3AF] font-medium">Date Range</div>
            <select
              aria-label="Filter by date range"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value as 'all' | 'today' | '7d')}
              className="w-full text-xs font-semibold text-[#111827] bg-transparent focus:outline-none mt-0.5 cursor-pointer"
            >
              <option value="all">All Time</option>
              <option value="today">Today</option>
              <option value="7d">Last 7 Days</option>
            </select>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#5B5BD6] absolute left-2 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="Search invoice, customer, or ID..."
              className="w-full pl-8 pr-2 py-1 text-xs text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none"
            />
          </div>
        </div>
      )}

      {/* Dark Navy 3-Column Invoice Showcase (Screenshot 3 Signature Pattern) */}
      {!isGodownView ? (
        <div className="bg-[#1E1E3A] rounded-2xl p-6 text-white space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h2 className="text-base font-bold text-white">Invoices</h2>
              <span className="px-2.5 py-0.5 rounded-md bg-white/10 text-[11px] font-medium text-[#E0E0F5] tabular-nums">
                {filteredInvoices.length} in total
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('pos')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5B5BD6] hover:bg-[#4A4AC4] text-white text-xs font-semibold transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Create Invoice
            </button>
          </div>

          {filteredInvoices.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#A5A6C8]">
              No invoices match your filter. Click <strong>Create Invoice</strong> to open POS.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              {/* Left: Selectable Invoice List */}
              <div className="lg:col-span-4 space-y-2.5 max-h-[360px] overflow-y-auto pr-1">
                {filteredInvoices.slice(0, 8).map((inv) => {
                  const isSel = selectedInvoice?.id === inv.id;
                  const initial = inv.customer_name.charAt(0).toUpperCase();
                  return (
                    <button
                      key={inv.id}
                      type="button"
                      onClick={() => setSelectedInvoiceId(inv.id)}
                      className={`w-full text-left p-3.5 rounded-xl border transition-colors flex items-center justify-between gap-3 ${
                        isSel
                          ? 'bg-white/10 border-[#5B5BD6]'
                          : 'bg-white/4 border-white/10 hover:bg-white/8'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-full bg-[#3A3A6A] text-[#E0E0F5] flex items-center justify-center text-xs font-bold shrink-0">
                          {initial}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-white truncate">
                            {inv.customer_name}
                          </div>
                          <div className="text-[11px] text-[#A5A6C8] truncate tabular-nums">
                            {inv.invoice_no} ·{' '}
                            {new Date(inv.invoice_date).toLocaleDateString('en-GB', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs font-bold tabular-nums text-white">
                          {formatINR(inv.grand_total)}
                        </div>
                        <div
                          className={`text-[10px] font-semibold mt-0.5 ${
                            inv.payment_mode === 'credit' ? 'text-amber-400' : 'text-emerald-400'
                          }`}
                        >
                          {inv.payment_mode === 'credit' ? 'Credit' : 'Paid'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Middle: Crisp Light Paper Invoice Card */}
              {selectedInvoice && (
                <div className="lg:col-span-5 bg-[#EAEAF6] text-[#111827] rounded-xl p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#1E1E3A]/10">
                      <div>
                        <div className="text-sm font-bold text-[#111827]">
                          Invoice {selectedInvoice.invoice_no}
                        </div>
                        <div className="text-[11px] text-[#6B7280] mt-0.5">
                          {new Date(selectedInvoice.invoice_date).toLocaleDateString('en-GB', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                          {isAdminSession && ` · ${getLocationById(selectedInvoice.location_id)?.name}`}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[11px] text-[#6B7280]">Total Amount</div>
                        <div className="text-lg font-bold tabular-nums text-[#111827]">
                          {formatINR(selectedInvoice.grand_total)}
                        </div>
                      </div>
                    </div>

                    <div className="mt-4">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-white/60 text-[#6B7280] text-[10px] uppercase tracking-wider">
                            <th className="py-2 px-2.5 text-left font-semibold rounded-l">
                              Item / Description
                            </th>
                            <th className="py-2 px-2 text-right font-semibold">Qty</th>
                            <th className="py-2 px-2 text-right font-semibold">Rate</th>
                            <th className="py-2 px-2.5 text-right font-semibold rounded-r">
                              Amount
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#1E1E3A]/8">
                          {selectedInvoice.items.map((line) => {
                            const item = getItemById(line.item_id);
                            return (
                              <tr key={line.id}>
                                <td className="py-2.5 px-2.5 font-medium text-[#111827]">
                                  {item?.name ?? 'Medicine'}
                                </td>
                                <td className="py-2.5 px-2 text-right tabular-nums">
                                  {line.sold_in_loose
                                    ? `${line.loose_units_qty}`
                                    : formatQty(line.qty_packs)}
                                </td>
                                <td className="py-2.5 px-2 text-right tabular-nums">
                                  {formatINR(line.final_sale_rate)}
                                </td>
                                <td className="py-2.5 px-2.5 text-right font-semibold tabular-nums">
                                  {formatINR(line.line_total)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="mt-5 pt-3 border-t border-[#1E1E3A]/10 space-y-1.5 text-xs">
                    <div className="flex justify-between text-[#4B5563]">
                      <span>Subtotal (Incl. GST)</span>
                      <span className="tabular-nums font-medium">
                        {formatINR(selectedInvoice.taxable_total + selectedInvoice.cgst_total + selectedInvoice.sgst_total)}
                      </span>
                    </div>
                    <div className="flex justify-between text-sm font-bold text-[#111827]">
                      <span>Total</span>
                      <span className="tabular-nums">{formatINR(selectedInvoice.grand_total)}</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Right: Payment Status & Client Details */}
              {selectedInvoice && (
                <div className="lg:col-span-3 flex flex-col justify-between bg-white/4 border border-white/10 rounded-xl p-5 space-y-5">
                  <div className="space-y-3">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#A5A6C8]">
                      Payment Status
                    </div>
                    <div
                      className={`w-full py-2 px-3 rounded-lg text-center text-xs font-semibold ${
                        selectedInvoice.payment_mode === 'credit'
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                          : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25'
                      }`}
                    >
                      {selectedInvoice.payment_mode === 'credit'
                        ? 'Credit Due'
                        : `Paid · ${selectedInvoice.payment_mode.toUpperCase()}`}
                    </div>
                    <button
                      type="button"
                      onClick={() => setPrintInvoice(selectedInvoice)}
                      className="w-full py-2 px-3 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-medium text-white inline-flex items-center justify-center gap-2 transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      View &amp; Print 80mm / A4
                    </button>
                  </div>

                  <div className="pt-4 border-t border-white/10 space-y-2.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#A5A6C8]">
                      Client Details
                    </div>
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-[#3A3A6A] text-[#E0E0F5] flex items-center justify-center text-xs font-bold shrink-0">
                        {selectedInvoice.customer_name.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">
                          {selectedInvoice.customer_name}
                        </div>
                        <div className="text-[11px] text-[#A5A6C8] flex items-center gap-1 mt-0.5">
                          <Phone className="w-3 h-3" />
                          <span className="tabular-nums">
                            {selectedInvoice.customer_phone || 'Walk-in'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        /* Godown User Dark Dispatch / GRN Panel */
        <div className="bg-[#1E1E3A] rounded-2xl p-6 text-white space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold">Incoming Shop Requests &amp; Dispatches</h2>
              <p className="text-xs text-[#A5A6C8]">
                Approve and dispatch stock from Central Godown to Shop 1, 2, or 3
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('transfers')}
              className="px-4 py-2 rounded-xl bg-[#5B5BD6] hover:bg-[#4A4AC4] text-xs font-semibold text-white"
            >
              Manage Dispatches
            </button>
          </div>
          <div className="divide-y divide-white/10">
            {transfers.slice(0, 5).map((t) => (
              <div key={t.id} className="py-3 flex items-center justify-between text-xs">
                <div>
                  <div className="font-semibold text-white">
                    {t.transfer_no} · {getLocationById(t.from_location_id)?.name} →{' '}
                    {getLocationById(t.to_location_id)?.name}
                  </div>
                  <div className="text-[#A5A6C8] text-[11px] mt-0.5">{t.notes}</div>
                </div>
                <span className="uppercase font-semibold text-[#C7C8FF]">{t.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Bottom 2-Column Row (Revenue Analytics & Near Expiry Products) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-[#E9EAF0] rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-[#111827]">
              {isAllBranchesView
                ? 'Branch Revenue Analytics'
                : isGodownView
                ? 'Recent Godown Purchases'
                : `Top Selling Medicines · ${selectedLocation?.code ?? ''}`}
            </h3>
            <span className="text-xs text-[#6B7280]">Current Period</span>
          </div>
          <div className="space-y-3.5">
            {analyticsRows.map((row) => (
              <div key={row.label} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#111827]">
                    {row.label} <span className="text-[#9CA3AF] font-normal ml-1">· {row.sub}</span>
                  </span>
                  <span className="font-bold tabular-nums text-[#111827]">
                    {formatINR(row.value)}
                  </span>
                </div>
                <div className="h-2 bg-[#F7F7FB] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#5B5BD6] rounded-full"
                    style={{ width: `${Math.max(6, Math.round((row.value / maxAnalyticsVal) * 100))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-[#E9EAF0] rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-[#111827]">Near Expiry Products</h3>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-semibold text-[#5B5BD6] hover:underline"
            >
              Next 90 days
            </button>
          </div>
          {kpis.expiryList.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#6B7280]">
              No near-expiry batches in this location.
            </div>
          ) : (
            <div className="divide-y divide-[#E9EAF0]">
              {kpis.expiryList.slice(0, 5).map((ex, i) => (
                <div key={`${ex.batchNo}-${i}`} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-semibold text-[#111827]">{ex.itemName}</div>
                    <div className="text-[11px] text-[#6B7280] tabular-nums">
                      {isAllBranchesView ? `${ex.branchCode} · ` : ''}Batch {ex.batchNo} · Qty{' '}
                      {formatQty(ex.qty)}
                    </div>
                  </div>
                  <div
                    className={`font-semibold ${
                      ex.status.tone === 'danger' ? 'text-red-600' : 'text-amber-600'
                    }`}
                  >
                    {ex.status.label}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <ThermalReceiptModal invoice={printInvoice} onClose={() => setPrintInvoice(null)} />
    </div>
  );
};
