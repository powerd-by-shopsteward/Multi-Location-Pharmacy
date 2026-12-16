import React, { useMemo, useState } from 'react';
import { Download, ShieldCheck } from 'lucide-react';
import { useErp } from '../store/erpStore';
import {
  buildGstr3BSummary,
  buildHsnSummary,
  exportToCsv,
  formatINR,
  formatQty,
  round2,
} from '../lib/gst';

type ReportTab = 'consolidated' | 'gstr1' | 'gstr3b' | 'hsn' | 'h1_register' | 'audit';

export const ReportsPage: React.FC = () => {
  const {
    isAdminSession,
    isAllBranchesView,
    activeLocationId,
    setActiveLocationId,
    locations,
    invoices,
    purchases,
    batches,
    auditLogs,
    settings,
    getLocationById,
    getItemById,
    pushToast,
  } = useErp();

  const [tab, setTab] = useState<ReportTab>('consolidated');

  const scopedInvoices = useMemo(() => {
    if (isAllBranchesView) return invoices;
    return invoices.filter((inv) => inv.location_id === activeLocationId);
  }, [invoices, isAllBranchesView, activeLocationId]);

  const profitSummary = useMemo(() => {
    let grossSales = 0;
    let estimatedCogs = 0;
    let totalGstOut = 0;

    for (const inv of scopedInvoices) {
      const sign = inv.doc_type === 'return' || inv.doc_type === 'credit_note' ? -1 : 1;
      grossSales += sign * inv.grand_total;
      totalGstOut += sign * (inv.cgst_total + inv.sgst_total);
      for (const line of inv.items) {
        const b = batches.find((bat) => bat.id === line.batch_id);
        estimatedCogs += sign * (b?.purchase_rate ?? line.final_sale_rate * 0.7) * line.qty_packs;
      }
    }

    const totalPurchases = purchases.reduce((acc, p) => {
      const sign = p.entry_type === 'purchase_return' ? -1 : 1;
      return acc + sign * p.net_total;
    }, 0);

    const netTaxableSales = round2(grossSales - totalGstOut);
    const grossProfit = round2(netTaxableSales - estimatedCogs);

    return {
      grossSales: round2(grossSales),
      totalPurchases: round2(totalPurchases),
      estimatedCogs: round2(estimatedCogs),
      grossProfit,
      marginPct: netTaxableSales > 0 ? round2((grossProfit / netTaxableSales) * 100) : 0,
    };
  }, [scopedInvoices, batches, purchases]);

  const hsnRows = useMemo(() => buildHsnSummary(scopedInvoices), [scopedInvoices]);
  const gstr3b = useMemo(() => buildGstr3BSummary(scopedInvoices, purchases), [scopedInvoices, purchases]);

  const scheduleH1Rows = useMemo(() => {
    const rows: Array<{
      invoiceNo: string;
      date: string;
      branchCode: string;
      patientName: string;
      patientAddress: string;
      doctorName: string;
      doctorRegNo: string;
      rxNo: string;
      itemName: string;
      schedule: string;
      batchNo: string;
      qty: string;
    }> = [];

    for (const inv of scopedInvoices) {
      for (const line of inv.items) {
        if (line.drug_schedule === 'H1' || line.drug_schedule === 'X' || line.drug_schedule === 'H') {
          const item = getItemById(line.item_id);
          const loc = getLocationById(inv.location_id);
          rows.push({
            invoiceNo: inv.invoice_no,
            date: new Date(inv.invoice_date).toLocaleDateString('en-IN'),
            branchCode: loc?.code ?? '',
            patientName: inv.customer_name,
            patientAddress: inv.patient_address || '-',
            doctorName: inv.doctor_name || 'Not Recorded',
            doctorRegNo: inv.doctor_reg_no || '-',
            rxNo: inv.prescription_no || '-',
            itemName: item?.name ?? 'Medicine',
            schedule: line.drug_schedule,
            batchNo: line.batch_no,
            qty: line.sold_in_loose
              ? `${line.loose_units_qty} ${item?.loose_unit ?? 'Tabs'}`
              : `${formatQty(line.qty_packs)} ${item?.pack_unit ?? 'Strip'}`,
          });
        }
      }
    }
    return rows;
  }, [scopedInvoices, getItemById, getLocationById]);

  const handleExportCurrent = () => {
    if (tab === 'hsn') {
      exportToCsv(
        `HSN_Summary_${settings.gstin}.csv`,
        ['HSN', 'GST %', 'Qty', 'Taxable Value', 'CGST', 'SGST', 'Total Tax', 'Gross Value'],
        hsnRows.map((r) => [
          r.hsn_code,
          r.gst_rate,
          r.total_qty,
          r.taxable_value,
          r.cgst_amount,
          r.sgst_amount,
          r.total_tax,
          r.gross_value,
        ])
      );
    } else if (tab === 'h1_register') {
      exportToCsv(
        `Schedule_H_H1_Register.csv`,
        ['Date', 'Branch', 'Invoice No', 'Schedule', 'Medicine', 'Batch', 'Qty', 'Patient', 'Doctor', 'Reg No', 'Rx No'],
        scheduleH1Rows.map((r) => [
          r.date,
          r.branchCode,
          r.invoiceNo,
          r.schedule,
          r.itemName,
          r.batchNo,
          r.qty,
          r.patientName,
          r.doctorName,
          r.doctorRegNo,
          r.rxNo,
        ])
      );
    } else {
      exportToCsv(
        `GSTR1_Sales_Register_${settings.gstin}.csv`,
        ['Invoice No', 'Date', 'Branch', 'Doc Type', 'Customer', 'Taxable', 'CGST', 'SGST', 'Grand Total'],
        scopedInvoices.map((inv) => [
          inv.invoice_no,
          inv.invoice_date.slice(0, 10),
          getLocationById(inv.location_id)?.code ?? '',
          inv.doc_type,
          inv.customer_name,
          inv.taxable_total,
          inv.cgst_total,
          inv.sgst_total,
          inv.grand_total,
        ])
      );
    }
    pushToast('Exported CSV report file.', 'success');
  };

  return (
    <div className="space-y-5">
      {/* Report Tabs & Branch Filter */}
      <div className="bg-white border border-[#E9EAF0] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'consolidated', label: 'Consolidated & Profit' },
              { id: 'gstr1', label: 'GSTR-1 Sales Register' },
              { id: 'gstr3b', label: 'GSTR-3B Summary' },
              { id: 'hsn', label: 'HSN Summary' },
              { id: 'h1_register', label: 'Schedule H/H1 Register' },
              { id: 'audit', label: 'Audit Logs' },
            ] as Array<{ id: ReportTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                tab === t.id
                  ? 'bg-[#5B5BD6] text-white'
                  : 'bg-[#F7F7FB] text-[#4B5563] hover:text-[#111827]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5">
          {isAdminSession && (
            <select
              aria-label="Filter Branch"
              value={activeLocationId}
              onChange={(e) => setActiveLocationId(e.target.value)}
              className="px-3 py-1.5 text-xs border border-[#E9EAF0] rounded-lg bg-[#F7F7FB]"
            >
              <option value="all">Consolidated (All Branches)</option>
              {locations
                .filter((l) => l.location_type === 'shop')
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} · {s.name}
                  </option>
                ))}
            </select>
          )}

          <button
            type="button"
            onClick={handleExportCurrent}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1E1E3A] text-white text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
        </div>
      </div>

      {/* CA Compliance Notice for GST */}
      <div className="bg-[#EEEEFB]/60 border border-[#E9EAF0] rounded-xl px-4 py-2.5 flex items-center gap-2.5 text-xs text-[#3F4166]">
        <ShieldCheck className="w-4 h-4 text-[#5B5BD6] shrink-0" />
        <span>
          Single GSTIN Consolidated Reporting (<strong>{settings.gstin}</strong>). Please reconcile GSTR-1 / GSTR-3B exports with your Chartered Accountant before portal filing.
        </span>
      </div>

      {/* Tab 1: Consolidated & Profit */}
      {tab === 'consolidated' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-[#E9EAF0] rounded-xl p-4">
              <div className="text-xs text-[#6B7280]">Net Sales Revenue</div>
              <div className="mt-1 text-xl font-bold tabular-nums tabular-nums">
                {formatINR(profitSummary.grossSales)}
              </div>
            </div>
            <div className="bg-white border border-[#E9EAF0] rounded-xl p-4">
              <div className="text-xs text-[#6B7280]">Godown Purchases (Net)</div>
              <div className="mt-1 text-xl font-bold tabular-nums tabular-nums">
                {formatINR(profitSummary.totalPurchases)}
              </div>
            </div>
            <div className="bg-white border border-[#E9EAF0] rounded-xl p-4">
              <div className="text-xs text-[#6B7280]">Estimated COGS (PTR)</div>
              <div className="mt-1 text-xl font-bold tabular-nums tabular-nums">
                {formatINR(profitSummary.estimatedCogs)}
              </div>
            </div>
            <div className="bg-white border border-[#E9EAF0] rounded-xl p-4">
              <div className="text-xs text-[#6B7280]">Estimated Gross Profit</div>
              <div className="mt-1 text-xl font-bold tabular-nums tabular-nums text-emerald-700">
                {formatINR(profitSummary.grossProfit)}{' '}
                <span className="text-xs font-normal text-[#6B7280]">
                  ({profitSummary.marginPct}%)
                </span>
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#E9EAF0] rounded-xl p-5">
            <h3 className="text-sm font-semibold text-[#111827] mb-3">
              Branch-Wise Sales &amp; Tax Summary
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#E9EAF0] text-[#6B7280] text-left">
                    <th className="py-2.5 font-medium">Shop Branch</th>
                    <th className="py-2.5 font-medium">DL Number</th>
                    <th className="py-2.5 font-medium text-right">Bills</th>
                    <th className="py-2.5 font-medium text-right">Taxable</th>
                    <th className="py-2.5 font-medium text-right">CGST</th>
                    <th className="py-2.5 font-medium text-right">SGST</th>
                    <th className="py-2.5 font-medium text-right">Gross Sales</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E9EAF0]">
                  {locations
                    .filter(
                      (l) =>
                        l.location_type === 'shop' &&
                        (isAllBranchesView || l.id === activeLocationId)
                    )
                    .map((shop) => {
                      const shopInvs = invoices.filter((i) => i.location_id === shop.id);
                      const taxable = shopInvs.reduce(
                        (s, i) =>
                          s +
                          (i.doc_type === 'return' || i.doc_type === 'credit_note' ? -1 : 1) *
                            i.taxable_total,
                        0
                      );
                      const cgst = shopInvs.reduce(
                        (s, i) =>
                          s +
                          (i.doc_type === 'return' || i.doc_type === 'credit_note' ? -1 : 1) *
                            i.cgst_total,
                        0
                      );
                      const sgst = shopInvs.reduce(
                        (s, i) =>
                          s +
                          (i.doc_type === 'return' || i.doc_type === 'credit_note' ? -1 : 1) *
                            i.sgst_total,
                        0
                      );
                      const gross = shopInvs.reduce(
                        (s, i) =>
                          s +
                          (i.doc_type === 'return' || i.doc_type === 'credit_note' ? -1 : 1) *
                            i.grand_total,
                        0
                      );
                      return (
                        <tr key={shop.id}>
                          <td className="py-3 font-semibold text-[#111827]">{shop.name}</td>
                          <td className="py-3 tabular-nums text-[#6B7280]">
                            {shop.drug_license_retail}
                          </td>
                          <td className="py-3 text-right tabular-nums">{shopInvs.length}</td>
                          <td className="py-3 text-right tabular-nums tabular-nums">
                            {formatINR(taxable)}
                          </td>
                          <td className="py-3 text-right tabular-nums tabular-nums">
                            {formatINR(cgst)}
                          </td>
                          <td className="py-3 text-right tabular-nums tabular-nums">
                            {formatINR(sgst)}
                          </td>
                          <td className="py-3 text-right tabular-nums font-bold tabular-nums">
                            {formatINR(gross)}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: GSTR-1 Sales Register */}
      {tab === 'gstr1' && (
        <div className="bg-white border border-[#E9EAF0] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#F7F7FB] border-b border-[#E9EAF0] text-[#6B7280] text-left">
                  <th className="py-3 px-4 font-medium">Invoice No</th>
                  <th className="py-3 px-3 font-medium">Date</th>
                  <th className="py-3 px-3 font-medium">Branch</th>
                  <th className="py-3 px-3 font-medium">Customer</th>
                  <th className="py-3 px-3 font-medium text-right">Taxable</th>
                  <th className="py-3 px-3 font-medium text-right">CGST</th>
                  <th className="py-3 px-3 font-medium text-right">SGST</th>
                  <th className="py-3 px-4 font-medium text-right">Invoice Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EAF0]">
                {scopedInvoices.map((inv) => (
                  <tr key={inv.id}>
                    <td className="py-2.5 px-4 tabular-nums font-semibold">{inv.invoice_no}</td>
                    <td className="py-2.5 px-3 tabular-nums text-[#6B7280]">
                      {inv.invoice_date.slice(0, 10)}
                    </td>
                    <td className="py-2.5 px-3 tabular-nums">
                      {getLocationById(inv.location_id)?.code}
                    </td>
                    <td className="py-2.5 px-3">{inv.customer_name}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums tabular-nums">
                      {formatINR(inv.taxable_total)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums tabular-nums">
                      {formatINR(inv.cgst_total)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums tabular-nums">
                      {formatINR(inv.sgst_total)}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums font-bold tabular-nums">
                      {formatINR(inv.grand_total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: GSTR-3B Summary */}
      {tab === 'gstr3b' && (
        <div className="bg-white border border-[#E9EAF0] rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#111827]">
            GSTR-3B Consolidated Return Working (GSTIN {settings.gstin})
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#F7F7FB] border-b border-[#E9EAF0] text-[#6B7280] text-left">
                  <th className="py-3 px-4 font-medium">Section / Nature of Supply</th>
                  <th className="py-3 px-3 font-medium text-right">Taxable Value</th>
                  <th className="py-3 px-3 font-medium text-right">CGST</th>
                  <th className="py-3 px-3 font-medium text-right">SGST</th>
                  <th className="py-3 px-4 font-medium text-right">IGST</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EAF0]">
                <tr>
                  <td className="py-3 px-4 font-semibold">
                    3.1(a) Outward Taxable Supplies (All 3 Shops)
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums tabular-nums">
                    {formatINR(gstr3b.outwardTaxableSupplies)}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums tabular-nums">
                    {formatINR(gstr3b.outwardCgst)}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums tabular-nums">
                    {formatINR(gstr3b.outwardSgst)}
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums tabular-nums">₹0.00</td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-semibold">
                    4(A) Eligible Input Tax Credit (Godown Purchases)
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums tabular-nums">
                    {formatINR(gstr3b.inwardPurchaseTaxable)}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums tabular-nums text-emerald-700">
                    -{formatINR(gstr3b.itcCgst)}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums tabular-nums text-emerald-700">
                    -{formatINR(gstr3b.itcSgst)}
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums tabular-nums text-emerald-700">
                    -{formatINR(gstr3b.itcIgst)}
                  </td>
                </tr>
                <tr className="bg-[#F7F7FB] font-bold">
                  <td className="py-3 px-4">Net GST Payable / (ITC Carry-Forward)</td>
                  <td className="py-3 px-3 text-right tabular-nums">—</td>
                  <td className="py-3 px-3 text-right tabular-nums tabular-nums">
                    {formatINR(gstr3b.netCgstPayable)}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums tabular-nums">
                    {formatINR(gstr3b.netSgstPayable)}
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums tabular-nums text-[#5B5BD6]">
                    {formatINR(gstr3b.totalNetTaxPayable)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 4: HSN Summary */}
      {tab === 'hsn' && (
        <div className="bg-white border border-[#E9EAF0] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#F7F7FB] border-b border-[#E9EAF0] text-[#6B7280] text-left">
                  <th className="py-3 px-4 font-medium">HSN Code</th>
                  <th className="py-3 px-3 font-medium text-right">GST Rate</th>
                  <th className="py-3 px-3 font-medium text-right">Total Qty</th>
                  <th className="py-3 px-3 font-medium text-right">Taxable Value</th>
                  <th className="py-3 px-3 font-medium text-right">CGST</th>
                  <th className="py-3 px-3 font-medium text-right">SGST</th>
                  <th className="py-3 px-4 font-medium text-right">Gross Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EAF0]">
                {hsnRows.map((row) => (
                  <tr key={`${row.hsn_code}-${row.gst_rate}`}>
                    <td className="py-2.5 px-4 tabular-nums font-semibold">{row.hsn_code}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">{row.gst_rate}%</td>
                    <td className="py-2.5 px-3 text-right tabular-nums tabular-nums">
                      {formatQty(row.total_qty)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums tabular-nums">
                      {formatINR(row.taxable_value)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums tabular-nums">
                      {formatINR(row.cgst_amount)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums tabular-nums">
                      {formatINR(row.sgst_amount)}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums font-bold tabular-nums">
                      {formatINR(row.gross_value)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 5: Schedule H / H1 Register */}
      {tab === 'h1_register' && (
        <div className="bg-white border border-[#E9EAF0] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#F7F7FB] border-b border-[#E9EAF0] text-[#6B7280] text-left">
                  <th className="py-3 px-4 font-medium">Date &amp; Bill</th>
                  <th className="py-3 px-3 font-medium">Sch</th>
                  <th className="py-3 px-3 font-medium">Medicine &amp; Batch</th>
                  <th className="py-3 px-3 font-medium">Qty</th>
                  <th className="py-3 px-3 font-medium">Patient &amp; Address</th>
                  <th className="py-3 px-4 font-medium">Prescribing Doctor &amp; Rx</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EAF0]">
                {scheduleH1Rows.map((r, idx) => (
                  <tr key={`${r.invoiceNo}-${r.batchNo}-${idx}`}>
                    <td className="py-2.5 px-4">
                      <div className="tabular-nums font-semibold">{r.invoiceNo}</div>
                      <div className="text-[11px] text-[#6B7280]">
                        {r.branchCode} · {r.date}
                      </div>
                    </td>
                    <td
                      className={`py-2.5 px-3 tabular-nums font-bold ${
                        r.schedule === 'H1' || r.schedule === 'X' ? 'text-red-600' : 'text-amber-700'
                      }`}
                    >
                      {r.schedule}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-[#111827]">{r.itemName}</div>
                      <div className="text-[11px] tabular-nums text-[#6B7280]">Batch {r.batchNo}</div>
                    </td>
                    <td className="py-2.5 px-3 tabular-nums">{r.qty}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium">{r.patientName}</div>
                      <div className="text-[11px] text-[#6B7280]">{r.patientAddress}</div>
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium">{r.doctorName}</div>
                      <div className="text-[11px] tabular-nums text-[#6B7280]">
                        Reg: {r.doctorRegNo} · Rx: {r.rxNo}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 6: Audit Logs */}
      {tab === 'audit' && (
        <div className="bg-white border border-[#E9EAF0] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#F7F7FB] border-b border-[#E9EAF0] text-[#6B7280] text-left">
                  <th className="py-3 px-4 font-medium">Timestamp</th>
                  <th className="py-3 px-3 font-medium">Actor</th>
                  <th className="py-3 px-3 font-medium">Action</th>
                  <th className="py-3 px-3 font-medium">Entity</th>
                  <th className="py-3 px-4 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EAF0]">
                {auditLogs
                  .filter((log) => isAllBranchesView || log.location_id === activeLocationId)
                  .map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 px-4 tabular-nums text-[11px] text-[#6B7280]">
                      {new Date(log.created_at).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-3 font-medium">{log.actor_name}</td>
                    <td className="py-2.5 px-3 tabular-nums text-[#5B5BD6]">{log.action}</td>
                    <td className="py-2.5 px-3 tabular-nums">{log.entity_id}</td>
                    <td className="py-2.5 px-4 tabular-nums text-[11px] text-[#4B5563]">
                      {JSON.stringify(log.details)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
